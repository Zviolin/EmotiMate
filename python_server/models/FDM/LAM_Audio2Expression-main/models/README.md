# models 目录

## 说明
模型核心代码目录，包含网络架构、编码器和损失函数。

## 文件列表

| 文件 | 说明 |
|------|------|
| `network.py` | 主网络架构（编码器-解码器） |
| `encoder/wav2vec.py` | Wav2Vec音频编码器 |
| `encoder/wavlm.py` | WavLM音频编码器 |
| `losses/` | 损失函数实现 |
| `builder.py` | 模型构建器 |
| `utils.py` | 模型工具函数 |

## 模型架构

### 编码器-解码器结构
```
音频输入 → Wav2Vec编码器 → 特征融合 → 解码器 → ARKit Blendshape (52维)
```

### 核心组件
1. **Wav2Vec编码器**：提取音频特征
2. **Style特征**：个性化风格向量
3. **解码器**：生成blendshape系数
