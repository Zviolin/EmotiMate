# configs 目录

## 说明
配置文件目录，包含模型推理和训练的配置参数。

## 文件列表

| 文件 | 说明 |
|------|------|
| `lam_audio2exp_config.py` | 基础推理配置文件 |
| `lam_audio2exp_config_streaming.py` | 流式推理配置文件 |
| `wav2vec2_config.json` | Wav2Vec音频编码器配置 |

## 配置说明

### lam_audio2exp_config_streaming.py（推荐使用）
```python
weight = 'pretrained_models/lam_audio2exp_streaming.tar'  # 模型权重路径
ex_vol = True  # 人声提取
audio_input = './assets/sample_audio/BarackObama.wav'    # 输入音频
save_json_path = 'bsData.json'                           # 输出JSON
audio_sr = 16000    # 音频采样率
fps = 30.0          # 输出帧率
movement_smooth = False
brow_movement = False
id_idx = 0          # 身份索引
```

### 使用方法
```bash
python inference.py --config-file configs/lam_audio2exp_config_streaming.py \
    --options save_path=exp/audio2exp weight=pretrained_models/lam_audio2exp_streaming.tar \
    audio_input=./assets/sample_audio/test.wav
```
