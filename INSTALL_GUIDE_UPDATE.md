# EmotiMate 安装指南更新说明

## 📋 更新内容

本文档说明了 EmotiMate 项目 README.md 的最新更新内容。

## ✅ 已完成的更新

### 1. 模型文件安装说明

详细说明了三个必需的 AI 模型文件的复制方法：

- **Whisper ASR 模型 (large-v3)** - 语音识别
- **LAM Audio2Expression 模型 (lam_audio2exp_flow)** - 面部表情生成
- **wav2vec2 模型** - 音频特征提取

**源位置**:
```
T2600831-这里是 zviolin 的兵-【A22】基于 AI 大语言模型的情感陪护虚拟数字人系统【江苏大学】-项目文件包\
T2600831-这里是 zviolin 的兵-【A22】基于 AI 大语言模型的情感陪护虚拟数字人系统【江苏大学】-企业材料\
├── LAM_Audio2Expression\pretrained_models\
│   ├── lam_audio2exp_flow\
│   └── wav2vec2\
└── T2600831-这里是 zviolin 的兵-【A22】基于 AI 大语言模型的情感陪护虚拟数字人系统【江苏大学】-可执行的语音识别模型工程文件\
    └── ASR\models\large-v3\
```

**目标位置**:
```
EmotiMate\python_server\models\
├── ASR\models\large-v3\
└── FDM\LAM_Audio2Expression-main\pretrained_models\
    ├── lam_audio2exp_flow\
    └── wav2vec2\
```

### 2. 前端依赖安装说明

#### npm 安装方法
```bash
cd EmotiMate
npm install

# 国内镜像加速
npm config set registry https://registry.npmmirror.com
npm install
```

#### pnpm 安装方法（推荐）
```bash
# 安装 pnpm
npm install -g pnpm

# 使用 pnpm 安装
cd EmotiMate
pnpm install

# 国内镜像加速
pnpm install --registry https://registry.npmmirror.com
```

#### npm vs pnpm 对比
| 特性 | npm | pnpm |
|------|-----|------|
| 安装速度 | 较慢 | ⚡ 快 2-3 倍 |
| 磁盘空间 | 占用较多 | 💾 节省 50%+ |
| 兼容性 | 最好 | 很好 |
| 推荐度 | ⭐⭐⭐ | ⭐⭐⭐⭐⭐ |

### 3. 后端依赖安装说明

#### 标准安装
```bash
cd python_server
pip install -r requirements.txt
```

#### 国内镜像加速
```bash
# 清华镜像源
pip install -r requirements.txt -i https://pypi.tuna.tsinghua.edu.cn/simple

# 阿里镜像源
pip install -r requirements.txt -i https://mirrors.aliyun.com/pypi/simple/
```

### 4. 完整的 8 步安装流程

1. ✅ 步骤 1: 克隆项目
2. ✅ 步骤 2: 安装 AI 模型文件（重要！）
3. ✅ 步骤 3: 安装后端依赖
4. ✅ 步骤 4: 安装前端依赖
5. ✅ 步骤 5: 配置后端
6. ✅ 步骤 6: 启动后端服务
7. ✅ 步骤 7: 启动前端开发服务器
8. ✅ 步骤 8: 访问应用

### 5. 安装问题排查

#### npm/pnpm 安装失败
```bash
# 清除缓存
npm cache clean --force
# 或
pnpm store prune

# 删除 node_modules 和锁文件
rm -rf node_modules package-lock.json

# 重新安装
npm install
# 或
pnpm install
```

#### pip 安装失败
```bash
# 使用国内镜像
pip install -r requirements.txt -i https://pypi.tuna.tsinghua.edu.cn/simple
```

### 6. 模型文件验证

提供了模型文件结构验证说明：

```
python_server/
├── models/
│   ├── ASR/
│   │   └── models/
│   │       └── large-v3/
│   │           ├── config.json
│   │           ├── model.bin
│   │           ├── preprocessor_config.json
│   │           ├── tokenizer.json
│   │           └── vocabulary.json
│   │
│   └── FDM/
│       └── LAM_Audio2Expression-main/
│           └── pretrained_models/
│               ├── lam_audio2exp_flow/    # ← 必须存在
│               └── wav2vec2/              # ← 必须存在
```

### 7. 常见问题解答（FAQ）

新增了 15 个常见问题，包括：

#### 安装相关问题（4 个）
- Q1: 模型文件应该放在哪里？
- Q2: 如何确认模型文件复制成功？
- Q3: npm install 或 pnpm install 失败怎么办？
- Q4: pip install 安装依赖很慢或失败？

#### 运行相关问题（6 个）
- Q5: 后端启动失败，提示端口被占用？
- Q6: 前端启动后页面空白或报错？
- Q7: VRM 模型加载失败？
- Q8: 语音识别不工作？
- Q9: TTS 语音合成失败？
- Q10: LLM 响应很慢或超时？

#### 部署相关问题（2 个）
- Q11: 如何使用 Docker 部署？
- Q12: 生产环境如何配置？

#### 其他问题（3 个）
- Q13: 如何查看日志？
- Q14: 如何重置配置？
- Q15: 遇到问题在哪里寻求帮助？

### 8. 验证步骤

#### 后端验证
- 看到日志：`服务器已启动在 http://0.0.0.0:8081`
- 访问：`http://127.0.0.1:8081/api/health` 应返回健康状态

#### 前端验证
- 看到日志：`Local: http://localhost:5173/`
- 浏览器自动打开或手动访问

#### 功能测试
1. ✅ 文字对话 - 发送消息看是否有回复
2. ✅ VRM 模型显示 - 确认 3D 虚拟人正常显示
3. ✅ 语音输入 - 点击麦克风按钮测试录音
4. ✅ 设置页面 - 检查配置是否正确加载

## 📝 文档位置

更新后的 README.md 位于：
```
g:\Codes\Competitions\SOs\Project\Codes\EmotiMate\README.md
```

## 🎯 使用建议

### 对于新用户
1. 按照 8 步安装流程逐步操作
2. 重点关注步骤 2（模型文件复制）
3. 遇到问题查看常见问题解答

### 对于有经验的用户
1. 可以直接查看快速开始部分
2. 使用 pnpm 安装前端依赖（更快）
3. 使用国内镜像源加速安装

## 💡 提示

- 模型文件总大小约 2-3GB，复制需要一定时间
- 确保复制完整，不要遗漏任何文件
- 建议使用环境变量管理 API Key，更安全
- 推荐使用 pnpm 安装前端依赖，节省时间和空间

## 📊 更新统计

- 新增安装步骤说明：8 个详细步骤
- 新增常见问题：15 个
- 新增代码示例：20+ 个
- 新增对比表格：2 个
- 新增验证说明：3 个（后端、前端、功能）

---

**更新时间**: 2024-01-XX  
**更新人员**: EmotiMate Team  
**文档版本**: v2.0
