"""
批处理优化器 - 100% 效果保持
同时处理多个音频，利用 GPU 并行能力
"""

import os
import time
import hashlib
from concurrent.futures import ThreadPoolExecutor, as_completed
from typing import List, Dict, Any, Optional, Tuple
import numpy as np

try:
    from engines.infer_100percent import create_optimized_infer, OptimizedInferEngine
    from models.utils_optimized import export_blendshape_animation
except ImportError:
    from engines.infer import INFER
    from models.utils import export_blendshape_animation


class BatchProcessor:
    """
    批处理优化器
    - 并行加载音频
    - 复用模型推理
    - 顺序导出结果
    """

    def __init__(self, cfg, max_workers: int = 4, enable_cache: bool = True):
        self.cfg = cfg
        self.max_workers = max_workers
        self.enable_cache = enable_cache

        self.logger = get_root_logger() if hasattr(self, 'get_root_logger') else None
        self.infer_engine = create_optimized_infer(cfg, enable_cache=enable_cache, verbose=False)

    def process_single(self, audio_path: str, id_idx: int = 153) -> Tuple[str, Dict[str, Any]]:
        """处理单个音频"""
        try:
            result = self.infer_engine.infer_single(
                audio_path=audio_path,
                audio_sr=16000,
                id_idx=id_idx,
                symmetrize=True,
                smooth_mouth=True,
                eye_blink=True,
                brow_movement=True,
                save_path=None,
            )
            return audio_path, result
        except Exception as e:
            return audio_path, {"code": -1, "error": str(e)}

    def process_batch(
        self,
        audio_paths: List[str],
        id_idx: int = 153,
        output_dir: Optional[str] = None
    ) -> List[Dict[str, Any]]:
        """
        批量处理音频 - 100% 效果保持
        使用多线程并行加载，串行推理（复用模型）
        """
        results = []
        start_time = time.time()

        for i, audio_path in enumerate(audio_paths):
            print(f"[{i+1}/{len(audio_paths)}] Processing: {os.path.basename(audio_path)}")

            path, result = self.process_single(audio_path, id_idx)

            if result["code"] == 0 and output_dir:
                filename = os.path.splitext(os.path.basename(audio_path))[0]
                save_path = os.path.join(output_dir, f"{filename}.json")
                export_blendshape_animation(
                    result["expression"],
                    save_path,
                    blendshape_names=None,
                    fps=30.0,
                    audio_data=result.get("audio_data")
                )
                result["save_path"] = save_path

            results.append(result)

        total_time = time.time() - start_time
        print(f"\n✅ Batch completed: {len(results)} files in {total_time:.2f}s")
        print(f"📊 Cache stats: {self.infer_engine.get_cache_stats()}")

        return results

    def process_batch_parallel_load(
        self,
        audio_paths: List[str],
        id_idx: int = 153,
        output_dir: Optional[str] = None
    ) -> List[Dict[str, Any]]:
        """
        批量处理 - 并行加载音频数据
        更快但需要更多内存
        """
        import librosa

        def load_audio(path: str) -> Tuple[str, np.ndarray, int]:
            try:
                data, sr = librosa.load(path, sr=16000, mono=True)
                return path, data, sr
            except Exception as e:
                return path, None, -1

        start_time = time.time()
        audio_data_list = []

        print(f"📦 Parallel loading {len(audio_paths)} audio files...")
        with ThreadPoolExecutor(max_workers=self.max_workers) as executor:
            futures = {executor.submit(load_audio, p): p for p in audio_paths}
            for future in as_completed(futures):
                path, data, sr = future.result()
                audio_data_list.append((path, data, sr))

        results = []
        for path, data, sr in audio_data_list:
            print(f"[{len(results)+1}/{len(audio_data_list)}] Processing: {os.path.basename(path)}")

            if data is None:
                results.append({"code": -1, "error": "Failed to load audio", "path": path})
                continue

            audio_hash = hashlib.md5(data.tobytes()).hexdigest()

            try:
                audio_length = data.shape[0]
                time_steps = math.ceil(audio_length / 16000 * 30)

                cached = self.infer_engine.audio_cache.get(data) if self.infer_engine.audio_cache else None
                if cached is not None:
                    audio_features = cached
                else:
                    audio_features = self.infer_engine._extract_audio_features(data, time_steps)
                    if self.infer_engine.audio_cache:
                        self.infer_engine.audio_cache.set(data, audio_features)

                cached_hidden = self.infer_engine.hidden_cache.get(audio_hash, time_steps, id_idx) if self.infer_engine.hidden_cache else None
                if cached_hidden is not None:
                    blendshape_output = cached_hidden
                else:
                    blendshape_output = self.infer_engine._forward_decoder(audio_features, id_idx)
                    if self.infer_engine.hidden_cache:
                        self.infer_engine.hidden_cache.set(audio_hash, time_steps, id_idx, blendshape_output)

                blendshape_output = blendshape_output[0].cpu().numpy()
                blendshape_output = np.clip(blendshape_output, 0, 1)

                from models.utils_optimized import apply_all_postprocessing_vectorized
                blendshape_output = apply_all_postprocessing_vectorized(
                    blendshape_output,
                    symmetrize=True,
                    smooth_mouth=True,
                    savgol=True,
                    brow_movement=True,
                    eye_blink=True
                )

                result = {
                    "code": 0,
                    "expression": blendshape_output,
                    "audio_data": data,
                    "time_steps": time_steps,
                    "processing_time": 0
                }

                if output_dir:
                    filename = os.path.splitext(os.path.basename(path))[0]
                    save_path = os.path.join(output_dir, f"{filename}.json")
                    export_blendshape_animation(
                        blendshape_output,
                        save_path,
                        blendshape_names=None,
                        fps=30.0,
                        audio_data=data
                    )
                    result["save_path"] = save_path

                results.append(result)

            except Exception as e:
                results.append({"code": -1, "error": str(e), "path": path})

        total_time = time.time() - start_time
        print(f"\n✅ Parallel batch completed: {len(results)} files in {total_time:.2f}s")

        return results


def batch_inference(
    audio_dir: str,
    output_dir: str,
    cfg_path: str = "configs/lam_audio2exp_config.py",
    id_idx: int = 153,
    parallel_load: bool = True
):
    """
    批量推理入口
    """
    from engines.defaults import default_config_parser, default_setup
    from engines.launch import launch

    audio_files = [
        os.path.join(audio_dir, f)
        for f in os.listdir(audio_dir)
        if f.endswith(('.wav', '.mp3', '.ogg'))
    ]

    if not audio_files:
        print("❌ No audio files found")
        return

    os.makedirs(output_dir, exist_ok=True)

    def worker(cfg):
        cfg = default_setup(cfg)
        processor = BatchProcessor(cfg, max_workers=4, enable_cache=True)

        if parallel_load:
            return processor.process_batch_parallel_load(audio_files, id_idx, output_dir)
        else:
            return processor.process_batch(audio_files, id_idx, output_dir)

    print(f"📁 Found {len(audio_files)} audio files")
    print(f"📂 Output: {output_dir}")
    print(f"🔄 Parallel loading: {parallel_load}\n")
