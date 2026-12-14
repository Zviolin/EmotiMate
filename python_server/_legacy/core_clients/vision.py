"""视觉情感客户端模块 - 调用 DeepFace 进行情感识别"""
import cv2
import numpy as np
from typing import Optional, Dict, Any, List, Tuple
from dataclasses import dataclass
from pathlib import Path
from collections import deque
import time
import base64
from io import BytesIO
from PIL import Image

try:
    from deepface import DeepFace
    DEEPFACE_AVAILABLE = True
except ImportError:
    DEEPFACE_AVAILABLE = False
    print("警告: DeepFace 未安装，视觉情感功能不可用")

from core.config.vision import VisionConfig, EMOTION_TYPES, get_active_vision_config
from core.utils.logger import logger


@dataclass
class EmotionResult:
    """情感识别结果"""
    success: bool
    dominant_emotion: Optional[str] = None
    emotions: Optional[Dict[str, float]] = None
    region: Optional[Dict[str, int]] = None
    confidence: float = 0.0
    face_detected: bool = False
    error: Optional[str] = None


@dataclass
class VisionAnalysisResult:
    """视觉分析结果"""
    success: bool
    emotions: List[EmotionResult] = None
    face_count: int = 0
    processing_time_ms: float = 0.0
    error: Optional[str] = None


class VisionError(Exception):
    """视觉情感识别错误"""
    pass


class VisionClient:
    """视觉情感识别客户端"""
    
    def __init__(self, config: Optional[VisionConfig] = None):
        self.config = config or get_active_vision_config()
        self.emotion_buffer: deque = deque(maxlen=self.config.buffer_size)
        self.clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
        
        # 防跳变状态
        self.last_stable_emotion: Optional[str] = None
        self.candidate_emotion: Optional[str] = None
        self.persistence_counter: int = 0
        
        if not DEEPFACE_AVAILABLE:
            logger.warning("DeepFace 未安装，视觉情感功能不可用")
    
    def _enhance_image(self, image: np.ndarray) -> np.ndarray:
        """光照自适应增强"""
        if not self.config.enable_enhancement:
            return image
        
        yuv = cv2.cvtColor(image, cv2.COLOR_BGR2YUV)
        yuv[:, :, 0] = self.clahe.apply(yuv[:, :, 0])
        return cv2.cvtColor(yuv, cv2.COLOR_YUV2BGR)
    
    def _calibrate_emotions(self, raw_emotions: Dict[str, float]) -> Dict[str, float]:
        """情绪专家决策系统 - 校准情感分数"""
        adjusted = raw_emotions.copy()
        
        # 1. 中立优先 (防假悲伤)
        if adjusted.get('neutral', 0) > 15:
            if adjusted.get('sad', 0) < adjusted['neutral'] * 3:
                adjusted['sad'] = adjusted.get('sad', 0) * 0.3
                adjusted['neutral'] = adjusted['neutral'] * 1.2
        
        # 2. 愤怒保护 (防咬牙切齿变开心)
        if adjusted.get('happy', 0) > 40 and adjusted.get('angry', 0) > 10:
            adjusted['happy'] = adjusted['happy'] * 0.4
            adjusted['angry'] = adjusted.get('angry', 0) * 1.5
        
        # 3. 皱眉校准 (防皱眉变害怕)
        if adjusted.get('fear', 0) > 30 and adjusted.get('angry', 0) > 5:
            adjusted['fear'] = adjusted['fear'] * 0.2
            adjusted['angry'] = adjusted.get('angry', 0) * 1.8
        
        # 4. 惊讶保护 (防张嘴变悲伤)
        if adjusted.get('surprise', 0) > 10 and adjusted.get('sad', 0) > adjusted.get('surprise', 0):
            adjusted['sad'] = adjusted.get('sad', 0) * 0.2
            adjusted['surprise'] = adjusted['surprise'] * 1.3
        
        # 5. 厌恶平衡
        if adjusted.get('disgust', 0) < 25:
            adjusted['disgust'] = adjusted.get('disgust', 0) * 0.1
        else:
            adjusted['disgust'] = adjusted.get('disgust', 0) * 1.1
        
        return adjusted
    
    def _apply_smoothing(self, emotions: Dict[str, float]) -> Dict[str, float]:
        """应用平滑滤波"""
        self.emotion_buffer.append(emotions)
        
        if len(self.emotion_buffer) == 0:
            return emotions
        
        # 计算平均值
        smoothed = {}
        for emotion in EMOTION_TYPES:
            values = [frame.get(emotion, 0) for frame in self.emotion_buffer]
            smoothed[emotion] = float(np.mean(values))
        
        return smoothed
    
    def _check_persistence(self, current_emotion: str, confidence: float) -> Tuple[str, float]:
        """防跳变逻辑 - 检查情感持续性"""
        if confidence < self.config.confidence_threshold:
            return self.last_stable_emotion or "neutral", 0.0
        
        if current_emotion == self.last_stable_emotion:
            self.persistence_counter = 0
            return current_emotion, confidence
        
        if current_emotion == self.candidate_emotion:
            self.persistence_counter += 1
        else:
            self.candidate_emotion = current_emotion
            self.persistence_counter = 1
        
        if self.persistence_counter >= self.config.required_persistence:
            self.last_stable_emotion = current_emotion
            self.persistence_counter = 0
            return current_emotion, confidence
        
        return self.last_stable_emotion or "neutral", confidence
    
    def analyze_image(
        self,
        image: np.ndarray,
        enforce_detection: bool = False
    ) -> VisionAnalysisResult:
        """
        分析图像中的情感
        
        Args:
            image: OpenCV 图像 (BGR 格式)
            enforce_detection: 是否强制检测到人脸
            
        Returns:
            VisionAnalysisResult: 分析结果
        """
        if not DEEPFACE_AVAILABLE:
            return VisionAnalysisResult(
                success=False,
                error="DeepFace 未安装",
                face_count=0
            )
        
        start_time = time.time()
        
        try:
            # 缩放图像以提升性能
            h, w = image.shape[:2]
            if w > 640:
                scale = 640 / w
                new_w = 640
                new_h = int(h * scale)
                image = cv2.resize(image, (new_w, new_h))
            
            # 图像增强
            enhanced = self._enhance_image(image)
            
            # 情感分析
            results = DeepFace.analyze(
                enhanced,
                actions=['emotion'],
                enforce_detection=enforce_detection,
                detector_backend=self.config.detector_backend,
                silent=True
            )
            
            if not results:
                return VisionAnalysisResult(
                    success=True,
                    emotions=[],
                    face_count=0,
                    processing_time_ms=(time.time() - start_time) * 1000
                )
            
            # 确保结果是列表
            if not isinstance(results, list):
                results = [results]
            
            emotion_results = []
            for result in results:
                raw_emotions = result.get("emotion", {})
                region = result.get("region", {})
                
                # 校准情感分数
                calibrated = self._calibrate_emotions(raw_emotions)
                
                # 平滑处理
                smoothed = self._apply_smoothing(calibrated)
                
                # 获取主导情感
                dominant = max(smoothed, key=smoothed.get)
                confidence = smoothed[dominant]
                
                # 防跳变检查
                stable_emotion, stable_confidence = self._check_persistence(dominant, confidence)
                
                emotion_result = EmotionResult(
                    success=True,
                    dominant_emotion=stable_emotion,
                    emotions={k: round(v, 2) for k, v in smoothed.items()},
                    region=region,
                    confidence=round(stable_confidence, 2),
                    face_detected=True
                )
                emotion_results.append(emotion_result)
            
            processing_time = (time.time() - start_time) * 1000
            
            return VisionAnalysisResult(
                success=True,
                emotions=emotion_results,
                face_count=len(emotion_results),
                processing_time_ms=round(processing_time, 2)
            )
            
        except Exception as e:
            logger.error(f"情感分析失败: {e}")
            return VisionAnalysisResult(
                success=False,
                error=str(e),
                face_count=0,
                processing_time_ms=(time.time() - start_time) * 1000
            )
    
    def analyze_file(self, image_path: str) -> VisionAnalysisResult:
        """
        分析图像文件
        
        Args:
            image_path: 图像文件路径
            
        Returns:
            VisionAnalysisResult: 分析结果
        """
        try:
            image = cv2.imread(image_path)
            if image is None:
                return VisionAnalysisResult(
                    success=False,
                    error=f"无法读取图像: {image_path}",
                    face_count=0
                )
            return self.analyze_image(image)
        except Exception as e:
            logger.error(f"读取图像失败: {e}")
            return VisionAnalysisResult(
                success=False,
                error=str(e),
                face_count=0
            )
    
    def analyze_base64(self, base64_string: str) -> VisionAnalysisResult:
        """
        分析 Base64 编码的图像
        
        Args:
            base64_string: Base64 编码的图像字符串
            
        Returns:
            VisionAnalysisResult: 分析结果
        """
        try:
            # 移除可能的 data URI 前缀
            if ',' in base64_string:
                base64_string = base64_string.split(',')[1]
            
            # 解码 Base64
            image_data = base64.b64decode(base64_string)
            image = Image.open(BytesIO(image_data))
            
            # 转换为 OpenCV 格式
            image = cv2.cvtColor(np.array(image), cv2.COLOR_RGB2BGR)
            
            return self.analyze_image(image)
        except Exception as e:
            logger.error(f"解码 Base64 图像失败: {e}")
            return VisionAnalysisResult(
                success=False,
                error=str(e),
                face_count=0
            )
    
    def reset_state(self):
        """重置状态（用于重新开始识别）"""
        self.emotion_buffer.clear()
        self.last_stable_emotion = None
        self.candidate_emotion = None
        self.persistence_counter = 0


# 便捷函数
def analyze_image(image: np.ndarray, config: Optional[VisionConfig] = None) -> VisionAnalysisResult:
    """
    便捷函数：分析图像情感
    
    Args:
        image: OpenCV 图像
        config: 视觉配置
        
    Returns:
        VisionAnalysisResult: 分析结果
    """
    client = VisionClient(config)
    return client.analyze_image(image)


def analyze_image_file(image_path: str, config: Optional[VisionConfig] = None) -> VisionAnalysisResult:
    """
    便捷函数：分析图像文件情感
    
    Args:
        image_path: 图像文件路径
        config: 视觉配置
        
    Returns:
        VisionAnalysisResult: 分析结果
    """
    client = VisionClient(config)
    return client.analyze_file(image_path)


def analyze_base64_image(base64_string: str, config: Optional[VisionConfig] = None) -> VisionAnalysisResult:
    """
    便捷函数：分析 Base64 图像情感
    
    Args:
        base64_string: Base64 编码的图像
        config: 视觉配置
        
    Returns:
        VisionAnalysisResult: 分析结果
    """
    client = VisionClient(config)
    return client.analyze_base64(base64_string)
