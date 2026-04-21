# EmotiMate 前端

EmotiMate 是一个基于 React 19 + TypeScript + Vite 构建的现代化虚拟人对话前端应用。

## 技术栈

- **React 19**: 最新的 React 版本
- **TypeScript 5.6**: 类型安全的 JavaScript 超集
- **Vite 6.0**: 快速的开发构建工具
- **Three.js 0.183**: 3D 图形库
- **@pixiv/three-vrm 3.5**: VRM 模型加载和渲染
- **Zustand 5.0**: 轻量级状态管理
- **Framer Motion 12**: 动画库
- **NextUI 2.6**: UI 组件库
- **Lucide React**: 图标库

## 目录结构

```
EmotiMate/
├── src/
│   ├── components/          # UI 组件
│   │   ├── input/          # 输入组件
│   │   │   ├── ChatInput.tsx       # 聊天输入框
│   │   │   ├── VoiceOverlay.tsx    # 语音输入覆盖层
│   │   │   └── index.ts
│   │   ├── layout/         # 布局组件
│   │   ├── modals/         # 模态框
│   │   │   ├── SettingsModal.tsx   # 设置模态框
│   │   │   └── index.ts
│   │   ├── sidebar/        # 侧边栏
│   │   │   ├── Sidebar.tsx
│   │   │   └── index.ts
│   │   ├── CameraWindow.tsx        # 摄像头窗口
│   │   ├── ErrorBoundary.tsx       # 错误边界
│   │   └── index.ts
│   │
│   ├── features/           # 功能模块
│   │   ├── EmotiChat/      # VRM 虚拟人聊天
│   │   │   ├── ImmersiveMode.tsx   # 沉浸式模式
│   │   │   ├── types.ts
│   │   │   ├── use-emotichat.ts
│   │   │   └── index.ts
│   │   └── chat/          # 聊天功能
│   │       ├── components/
│   │       │   └── ChatMessages.tsx  # 消息列表
│   │       ├── hooks/
│   │       │   ├── use-chat-api.ts   # 聊天 API Hook
│   │       │   └── index.ts
│   │       ├── settings/
│   │       │   ├── ConfigTab.tsx     # 配置标签页
│   │       │   ├── KnowledgeTab.tsx  # 知识库标签页
│   │       │   ├── ManageTab.tsx     # 管理标签页
│   │       │   ├── ModelTab.tsx      # 模型标签页
│   │       │   └── index.ts
│   │       ├── styles/
│   │       │   └── chat.styles.ts    # 聊天样式
│   │       ├── ChatFeature.tsx       # 聊天功能主组件
│   │       ├── types.ts
│   │       └── index.ts
│   │
│   ├── hooks/              # 自定义 Hooks
│   │   ├── useAudioPlayer.ts       # 音频播放器
│   │   ├── useAudioStore.ts        # 音频状态管理
│   │   ├── useChatStore.ts         # 聊天状态管理
│   │   ├── useEmotionDetection.ts  # 情感检测
│   │   ├── useEmotionStore.ts      # 情感状态管理
│   │   ├── useRealtimeEmotionASR.ts # 实时情感 ASR
│   │   ├── useStreamingASR.ts      # 流式 ASR
│   │   └── useUIStore.ts           # UI 状态管理
│   │
│   ├── pages/              # 页面组件
│   │   ├── SplashScreen.tsx        # 启动页
│   │   └── index.ts
│   │
│   ├── styles/             # 全局样式
│   │   └── unified.styles.ts
│   │
│   ├── utils/              # 工具函数
│   │   └── utils.ts
│   │
│   ├── App.tsx             # 应用主组件
│   ├── main.tsx            # 应用入口
│   └── index.css           # 全局样式
│
├── public/                 # 静态资源
│   └── favicon.png
├── dist/                   # 构建输出
├── index.html              # HTML 模板
├── package.json            # 依赖配置
├── tsconfig.json           # TypeScript 配置
├── vite.config.ts          # Vite 配置
└── nginx.conf              # Nginx 配置
```

## 核心功能

### 1. 虚拟人聊天 (EmotiChat)

- VRM 3D 模型加载和渲染
- 实时面部表情驱动
- 视线追踪
- 待机动画
- 沉浸式模式

### 2. 文字聊天

- 流式消息显示
- 会话管理
- 消息历史
- 情感化回复

### 3. 语音输入

- 流式语音识别
- 实时转录显示
- 语音波形可视化

### 4. 设置管理

- LLM 模型配置
- TTS 语音配置
- VRM 模型选择
- RAG 知识库管理

## 安装和运行

### 依赖安装

```bash
npm install
```

### 开发模式

```bash
npm run dev
```

访问：`http://localhost:5173`

### 构建生产版本

```bash
npm run build
```

### 预览生产构建

```bash
npm run preview
```

## 主要组件说明

### ChatFeature

聊天功能主组件，包含：
- 消息列表
- 输入区域
- 设置模态框
- 会话管理

```typescript
// 使用示例
import { ChatFeature } from './features/chat';

function App() {
  return <ChatFeature />;
}
```

### EmotiChatViewer

VRM 虚拟人查看器组件：
- 加载 VRM 模型
- 渲染 3D 场景
- 应用表情和动画

```typescript
import { EmotiChatViewer } from './features/EmotiChat';

<EmotiChatViewer
  modelUrl="/vrm/Donut-Chan.vrm"
  onModelLoad={(vrm) => console.log('VRM loaded', vrm)}
/>
```

### useChatApi

聊天 API Hook，提供：
- 发送消息
- 流式响应处理
- 会话管理

```typescript
import { useChatApi } from './features/chat/hooks';

const {
  messages,
  isLoading,
  sendMessage
} = useChatApi({
  sessionId,
  activeConfig,
  ragEnabled,
  log
});
```

## 状态管理

使用 Zustand 进行全局状态管理：

### ChatStore

```typescript
import { useChatStore } from './hooks/useChatStore';

const {
  sessions,
  activeSessionId,
  createSession,
  loadSession,
  deleteSession,
  addMessage
} = useChatStore();
```

### AudioStore

```typescript
import { useAudioStore } from './hooks/useAudioStore';

const {
  audioQueue,
  isPlaying,
  play,
  pause,
  stop
} = useAudioStore();
```

## API 通信

所有 API 请求都发送到后端服务器 `http://127.0.0.1:8081`

### 主要 API 端点

- `POST /api/chat/stream` - 流式对话
- `GET /api/chat/sessions` - 获取会话列表
- `POST /api/chat/sessions` - 创建会话
- `GET /api/vrm/list` - VRM 模型列表
- `GET /api/llm/configs` - LLM 配置列表

## 样式系统

使用统一样式系统：

```typescript
// unified.styles.ts
export const styles = {
  container: {
    display: 'flex',
    flexDirection: 'column',
    height: '100vh'
  },
  chatArea: {
    flex: 1,
    overflow: 'auto'
  }
};
```

## 构建和部署

### Docker 部署

```bash
# 构建镜像
docker build -f Dockerfile.frontend -t emotimate-frontend .

# 运行容器
docker run -p 80:80 emotimate-frontend
```

### Nginx 部署

使用提供的 `nginx.conf` 配置：

```nginx
server {
    listen 80;
    server_name localhost;
    root /usr/share/nginx/html;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location /api/ {
        proxy_pass http://backend:8081;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

## 开发规范

### 代码风格

- 使用 4 空格缩进
- 函数名使用 camelCase
- 组件名使用 PascalCase
- 类型定义使用 TypeScript

### 提交规范

```
feat: 新功能
fix: 修复 bug
docs: 文档更新
style: 代码格式调整
refactor: 重构代码
test: 测试相关
chore: 构建/工具链相关
```

## 常见问题

### Q: VRM 模型加载失败？

A: 检查：
1. VRM 文件路径是否正确
2. 后端服务是否启动
3. 浏览器控制台是否有错误信息

### Q: 语音识别不工作？

A: 确保：
1. 浏览器支持 Web Audio API
2. 已授予麦克风权限
3. 后端 ASR 服务正常运行

### Q: 流式响应中断？

A: 检查：
1. 网络连接是否稳定
2. 后端服务是否正常
3. 查看浏览器开发者工具的网络请求

## 许可证

MIT License

## 贡献

欢迎提交 Issue 和 Pull Request！
