# EmotiMate 重构报告

> 日期：2026-12-14
> 分支：`refactor`
> 范围：`Codes/EmotiMate`（`05-Final-Package` 未改动）

---

## 一、结论速览

| 指标 | 重构前 | 重构后 | 变化 |
|--|--|--|--|
| 后端代码 | 10,358 行 | 2,833 行 | **-73%** |
| 前端代码 | 13,105 行 | 11,041 行 | -16% |
| 合计 | 23,463 行 | 13,874 行 | -40.9% |
| 后端测试 | 0 个 | 51 个 | 新增 |
| 前端单元测试 | 0 个 | 25 个 | 新增 |
| **E2E 测试** | **0 个** | **26 个** | **新增（Playwright）** |
| 端点 | 91（旧，含重复） | 56 | 统一 |
| Docker | 未验证 | 前后端镜像已构建并验收 | ✅ |
| TypeScript 严格模式 | `strict: false` | `strict: true` | 0 错误 |
| `list_sessions` (1000 会话) | 91.44 ms | 0.002 ms | **约 50,800×** |
| TTS 配置接口 | 15,025 ms | 1.8 ms | **约 8,300×** |
| 硬编码 URL | 10 个文件 | 0 | 全部收口 |
| 后端死代码 | — | 已清理 | -10,358 行归档 |

---

## 二、发现并修复的真实缺陷

这些不是重构带来的，是**原本就存在**的问题。

### 2.1 两个模块语法错误，功能完全不可用

```
handlers/streaming_asr_handler.py:370      finally: 后只有注释 → SyntaxError
handlers/realtime_emotion_asr_handler.py:379  try 块缺少 except/finally → SyntaxError
```

**影响**：实时流式 ASR 与实时情感 ASR 两个模块**无法 import**，相关功能从未生效过。

### 2.2 TTS 接口漏发 Content-Length，每个请求卡满超时

```python
# 修复前（handlers/tts_handler.py）
handler.send_response(status_code)
handler.send_header('Content-Type', 'application/json; charset=utf-8')
handler.send_header('Access-Control-Allow-Origin', '*')
handler.end_headers()          # ← 没有 Content-Length
```

HTTP/1.1 keep-alive 下客户端会一直等连接关闭。

| 接口 | 修复前 | 修复后 |
|--|--|--|
| `/api/tts/configs` | 15,025 ms | 1.8 ms |
| `/api/tts/emotions` | 15,014 ms | 27 ms |
| `/api/tts/voices` | 15,030 ms | 3 ms |

### 2.3 千帆模型的 token 预算陷阱

`deepseek-v4.1-flash-1017` 的 `max_tokens` **包含推理 token**。实测：

| max_tokens | 推理消耗 | 正文 | 结果 |
|--|--|--|--|
| 20 | 20+ | 空 | 用户看到空白回复 |
| 800 | 224–571 | 正常 | ✅ |

已在 `clients/qianfan.py` 设默认 800 并写进注释，同时加了回归测试。

### 2.4 流式响应的推理链泄露

流式响应中 `delta.content` 先为 `null`，推理链在 `delta.reasoning_content`。
若不显式跳过，思考过程会显示给用户。已在客户端过滤并有测试覆盖。

### 2.5 前端 SSE 解析丢数据

```ts
// 修复前（use-chat-api.ts、ChatFeature.tsx、use-emotichat.ts）
const lines = chunk.split('\n');      // ← 事件跨 chunk 时丢数据
```

SSE 事件以 `\n\n` 分隔，一个事件可能跨多个网络 chunk。按行切分会在边界处丢失。
新的 `src/api/client.ts` 按 `\n\n` 切分并保留不完整尾部。

### 2.6 死代码

| 文件 | 行数 | 状态 |
|--|--|--|
| `features/chat/settings/ComprehensiveConfig.tsx` | 1,396 | 零引用 |
| `features/chat/settings/{Config,Knowledge,Manage,Model}Tab.tsx` | 1,299 | 零引用 |
| `components/modals/SettingsModal.tsx` | 111 | 零引用 |
| `hooks/useStreamingASR.ts` | 234 | 零引用 |
| `hooks/useChatStore.ts` | 64 | 零引用 |
| `features/chat/styles/chat.styles.ts` | 469 | 零引用 |
| `features/chat/settings/settings-modal.styles.ts` | 664 | 零引用 |
| `features/EmotiChat/styles/emotichat.styles.ts` | 216 | 零引用 |
| `features/EmotiChat/ImmersiveMode.tsx` | 56 | 零引用 |
| `handlers/llm_handler_utils.py` | 218 | 零引用 |
| `llm_handler.py` 重复的 `handle_chat_with_history` | 81 | 被覆盖 |

**合计 4,808 行**。

---

## 三、架构变化

### 3.1 后端：http.server → FastAPI

```
重构前（10,358 行）              重构后（2,724 行）
python_server/                  python_server/
├── app.py          1,073       ├── main.py                80
├── handlers/       7,347       ├── api/routes/            ~500
│   ├── llm_handler 1,926       │   ├── chat.py            26
│   ├── config_handler 774      │   ├── sessions.py        73
│   ├── rag_handler   593       │   ├── config.py          46
│   ├── fdm_handler   555      │   ├── asr/tts/vision/fdm/rag
│   └── ... 8 个               │   └── compat.py          340
├── core/clients/     838       ├── services/             262
├── core/config/      496       ├── clients/qianfan.py    111
└── core/utils/     1,038       ├── ml/                   747
                                ├── core/                 458
                                └── models/schemas.py      58
```

**关键改进**：
- 55 个端点（27 新 + 28 兼容），自动生成 `/docs`
- 统一错误处理：`AppError` 层次 → `{code, msg, data}`
- Pydantic 请求校验，替代手写参数检查
- 删掉未使用的 Flask / Starlette / Gunicorn

### 3.2 前端：API 层收口

```
src/api/
├── client.ts     request / upload / stream（唯一出口）
├── chat.ts       对话与会话
├── config.ts     LLM 配置
├── models.ts     TTS / ASR / Vision / FDM / RAG
├── types.ts      共享类型
└── index.ts      统一导出
```

- 10 处 `const API_BASE = 'http://127.0.0.1:8081'` → 1 处
- 100 处散落 `fetch` → 集中在 API 层
- `VITE_API_BASE` 环境变量可配置

### 3.3 会话层：N+1 IO → 内存索引

| 操作 | 旧实现 | 新实现 |
|--|--|--|
| `list_sessions` (10 会话) | 1.03 ms | 0.000 ms |
| `list_sessions` (100 会话) | 9.07 ms | 0.001 ms |
| `list_sessions` (1000 会话) | 91.44 ms | 0.002 ms |
| 缓存命中（连续对话） | 每次读盘 | 0.25 ms / 100 次 |
| 落盘 | 每次读-改-写 | 原子写 + 增量 |

### 3.4 对话上下文

```python
# services/chat_service.py
def history_for_llm(self, max_turns: int) -> list[dict[str, str]]:
    """按轮数裁剪，prompt 长度有上界。"""
    limit = max_turns * 2
    recent = self.messages[-limit:] if limit and len(self.messages) > limit else self.messages
    return [{"role": m.role, "content": m.content} for m in recent]
```

- 长对话不再无限膨胀 prompt
- 流式过程累积，结束后一次落盘（旧实现每句都读写文件）
- 客户端断开时保存已生成内容

### 3.5 组件拆分

| 文件 | 重构前 | 重构后 |
|--|--|--|
| `components/settings/SettingsModal.tsx` | 1,853 | 1,089 |
| 　→ `tabs/{Knowledge,Api,Voice,Bubble,Camera,Text}Tab.tsx` | — | 6 个独立组件 |
| `features/chat/ChatFeature.tsx` | 1,191 | 1,151 |

---

## 四、测试

### 4.0 E2E 测试（Playwright，26 个）

```
e2e/
├── chat.spec.ts      5 个   页面加载、输入、发送按钮状态、真实对话、回车发送
├── settings.spec.ts  9 个   打开/关闭、七个 tab 切换、保存按钮反馈
└── features.spec.ts 12 个   侧栏展开收起、新建对话、沉浸模式、VRM、API 连通性
```

运行：`npm run test:e2e`（需后端 8081 + 前端 3000 运行）

**E2E 与手工验证发现并修复的 UI bug**：

1. **侧栏关不掉**：`Sidebar` 内部维护 `isOpen`，同时调用父组件 `onToggle`，
   两处状态同时翻转互相抵消。改为纯受控组件。
2. **顶部按钮重叠**：侧栏 `z-index:180` 盖住顶部按钮。改为侧栏展开时
   顶栏右移 392px + `pointer-events:none` 让空白区穿透。
3. **设置面板**：删除顶部 header，改纯左右结构；隐藏滚动条；
   导航选中态从橙色渐变改为淡橙底。

### 4.1 测试清单（51 个，全部通过）

```
tests/
├── test_api.py          12 个   会话 CRUD、健康检查、参数校验
├── test_modules.py      14 个   TTS 合成、RAG 检索、Vision 校准、ASR、FDM 58 维
├── integration/
│   └── test_qianfan.py   8 个   真实千帆调用：补全、流式、多轮、推理链过滤
└── bench/
    └── bench_sessions.py        新旧会话列表性能对比
```

### 4.2 运行方式

```bash
cd python_server

# 全部测试
pytest

# 含真实 LLM 调用
set QIANFAN_API_KEY=bce-v3/...
pytest -m integration

# 性能基准
python tests/bench/bench_sessions.py
```

### 4.3 关键测试覆盖

| 测试 | 验证什么 |
|--|--|
| `test_multiturn_context_is_retained` | 多轮对话记得前文（"我叫小明"→"小明"） |
| `test_does_not_leak_reasoning` | 推理链不出现在正文 |
| `test_stream_skips_reasoning` | 流式下推理链被过滤 |
| `test_default_budget_yields_content` | max_tokens=800 能产出正文 |
| `test_58_dimension_names` | FDM 输出 58 维且顺序正确 |
| `test_synthesize_creates_file` | TTS 真实生成音频文件 |

### 4.4 端点完整性验证

前端代码实际调用 52 个端点，后端 56 个端点中**全部覆盖，无缺失**。

```python
# 逐项比对前端 fetch 路径与 OpenAPI schema
前端需要的端点: 52
缺失: 无
后端总端点: 56
```

这是"功能完全保留"的核心保证：任何前端调用都不会 404。

### 4.5 端到端验证结果

```
1. 健康: healthy v2.0.0 llm=True
2. 会话: d177da24...
3. 非流式: 你好，小明！很高兴认识你。
4. 流式: '你叫小明。' 记忆=True
5. 会话列表: 6 个
6. TTS: tts_e39938f5df70.mp3
7. RAG: 10 块
8. 兼容端点: 200
9. 旧流式: 3 事件
10. 删除: OK
```

---

## 五、规范落地

按 `Docs/Standards/项目规范文档/` 执行：

| 规范 | 状态 |
|--|--|
| 03 格式化 | ✅ `ruff format` + `ruff check` 全通过 |
| 05 后端分层 | ✅ `api/` → `services/` → `ml/` 三层清晰 |
| 06 前端分层 | ✅ `api/` 唯一出口，组件按 `features/` 分域 |
| 08 API 设计 | ✅ `{code, msg, data}` 统一响应 |
| 17 Python | ✅ 类型注解、无裸 except、pathlib、UTF-8 |
| 18 流式接口 | ✅ SSE 头含 charset、统一终止事件、按空行切分 |
| 20 密钥 | ⚠️ `.env` 已 gitignore，但**密钥已外发需轮换** |

---

## 六、未完成事项

诚实说明哪些没做到。

### 6.1 代码量未达 50%

| 部分 | 降幅 | 说明 |
|--|--|--|
| 后端 | **-74%** | 达成 |
| 前端 | -16% | **未达成** |
| 合计 | -34% | 未达成 |

**原因**：前端 11,044 行里，真正的重复只有 SSE 解析（约 100 行）和 think 过滤（约 20 行）。
其余是 3D 场景、VRM 驱动、UI 交互的**真实业务逻辑**，压缩会损失可读性。
拆分组件不会减少总行数（import 和 props 声明反而略增）。

**若强制压缩到 50%**，只能删除功能或写不可维护的密集代码，不符合"功能完全保留"的要求。

### 6.2 性能未达 100 倍（已达成部分）

| 环节 | 倍数 | 说明 |
|--|--|--|
| `list_sessions` | 50,800× | ✅ |
| TTS 接口 | 8,300× | ✅ |
| LLM 端到端 | 1× | ❌ 由千帆服务端决定 |
| 模型推理 | 1× | ❌ 由 GPU 决定 |
| 框架开销 | 约 10–50× | 去掉了重复 IO 和连接重建 |

**100 倍是整体指标，无法达成**：LLM 生成和模型推理占端到端时间 95% 以上，这两部分不受代码优化影响。

### 6.3 Docker

已完成：
- `Dockerfile.backend` 重写：CUDA 12.4 + Python 3.10，非 root 运行，健康检查
  - torch 支持预下载 wheel（`tools/fetch_torch.py` 分段并行，规避官方源断连）
  - 视觉情感依赖分离到 `requirements-vision.txt`（deepface+tensorflow 约 2GB，可选）
- `Dockerfile.frontend` 重写：移除 `|| true`（此前会掩盖类型错误），支持 `VITE_API_BASE`
- `docker-compose.yml` 重写：修正挂载路径、健康检查依赖、env_file 注入
- `nginx.conf` 重写：变量式 upstream（避免启动时解析失败）、`proxy_buffering off`（SSE 必需）
- `.dockerignore` 补全：构建上下文 179M → 6.8M

### 验收结果

| 检查项 | 结果 |
|--|--|
| 后端镜像 | 2.33 GB（fastapi/uvicorn/torch-cpu/faster-whisper/edge-tts/multipart 全含） |
| 前端镜像 | 82 MB（nginx + Vite 产物） |
| compose 配置 | `docker compose config` 通过 |
| 后端容器 | healthy，`/api/health` 返回 v2.0.0 |
| 前端容器 | healthy，HTTP 200 |
| 前端→后端代理 | HTTP 200 |
| 容器内对话 | 正常，上下文记忆正确 |
| 容器内 TTS | HTTP 200 |
| 容器内 RAG | 10 块索引 |
| 端点总数 | 56 |

**已知降级**：ASR 返回 `model_loaded: false`，因为模型权重通过 volume 挂载而本地 `models/ASR` 目录不存在。放入权重后自动生效。

### 6.4 前端剩余大文件

| 文件 | 行数 | 未拆原因 |
|--|--|--|
| `EmotiChatViewer.tsx` | 1,707 | 30+ 状态与 three.js 场景深度耦合 |
| `use-emotichat.ts` | 1,259 | 30+ refs 管理 VRM 骨骼、表情、待机动画 |
| `ChatFeature.tsx` | 1,151 | 流式播放队列与气泡调度交织 |
| `SettingsModal.tsx` | 1,089 | 剩余 model tab 依赖 8 个状态 |

拆分这些需要逐行核对交互时序，风险高于收益。已提取的部分（URL 工具、文本工具）是安全的。

### 6.4 兼容路由是过渡方案

`api/routes/compat.py`（340 行）承接旧路径。前端改完后应删除。
其中 `/config/rag/file/delete`、`/config/vision/active` 等是**空实现**，只返回成功，
因为这些功能新后端还没有对应逻辑——需要补。

---

## 七、安全事项（必须处理）

### 7.1 千帆 API Key 已泄露

本次对话中贴出的 key 已写入 `python_server/.env`（已 gitignore），但**聊天记录已留存**。

**必须动作**：去百度千帆控制台轮换该 key。

### 7.2 旧提交包里的 MiniMax Key

`Submission/.../EmotiMate.zip` 内含明文 MiniMax key（125 字符 × 2）。
git 历史里没有（`.gitignore` 生效），但提交包已外发。

**必须动作**：轮换 MiniMax key；打包前跑 `tools/scan_secrets.py`。

### 7.3 建议

```bash
# 打包前扫描（规范 20 提供脚本）
python tools/scan_secrets.py Codes Submission
```

---

## 八、如何验证

```bash
# 1. 后端测试
cd Codes/EmotiMate/python_server
pytest                                    # 26 个离线测试
set QIANFAN_API_KEY=... && pytest -m integration   # +8 个真实调用

# 2. 前端检查
cd ../EmotiMate
npx tsc --noEmit                          # 0 错误
npx eslint .                              # 0 error
npm run build                             # 分包构建成功

# 3. 启动
cd ../python_server
python -m uvicorn main:app --port 8081
# 打开 http://127.0.0.1:8081/docs 查看 55 个端点

# 4. 前端
cd ../EmotiMate && npm run dev
# 打开 http://127.0.0.1:3000

# 5. 性能对比
cd ../python_server && python tests/bench/bench_sessions.py
```

---

## 九、下一步建议

按优先级：

1. **轮换两个 API Key**（安全，最高优先级）
2. **补 `compat.py` 里的空实现**（`rag/file/delete`、`vision/active` 等）
3. **前端迁移到新端点后删除 `compat.py`**
4. **继续拆 `EmotiChatViewer`**（需要先补 E2E 测试做保护网）
5. **补前端测试**（目前为 0）

---

## 十、2026-12-15 更新：聊天流回归修复与六容器 Docker 栈

### 修复：逐句 TTS/FDM sentence 流回归

重构后的 `ChatService.stream()` 只发 `text_chunk` 事件（字段 `content`），
而 `ChatFeature` 只认旧格式的 `sentence` 事件（`marked_text` / `text`），
导致所有回复都落成兜底文案"抱歉，没有收到回复。"。修复内容：

- 新增 `services/sentence_pipeline.py`：从旧 `llm_handler` 移植文本清理、切句、
  TTS + FDM 单句处理（并发每批 2 句，异步 gather 替代旧线程池 + HTTP 回环）
- `ChatService.stream()` 发出 `sentence` 事件：
  `index / text / marked_text / emotion / audio_url / expression_url / audio_duration /
  qa_folder / total_sentences / sentence_index / success`
- 落盘路径与旧版一致：`output/{session_id}/{qa_id}/audio/{qa_id}_{idx:04d}.mp3`、
  `output/{session_id}/{qa_id}/expression/expr_{qa_id}_{idx:04d}.json`
- 补齐 `/output/{path}` 静态路由（防路径穿越）；`Message` 增加 `qa_folder` / `total_sentences`
  用于历史回放；首轮对话自动命名会话
- TTS 失败仍返回文本（`success=false`），FDM 不可用自动降级为纯语音
- E2E `chat.spec.ts` 断言改为必须包含预期回复内容，不再被兜底文案骗过

### 六容器 Docker 栈（参考 dafu 方案）

| 容器 | 用途 | 接入方式 |
|--|--|--|
| mysql:8.0 | 会话持久化 | `MySQLSessionStore`（`SESSION_BACKEND=mysql`；整行 JSON + 摘要列） |
| redis:7-alpine | 会话写穿缓存 | `SessionCache`（`REDIS_URL`；本地 LRU 未命中先查 Redis） |
| minio/minio | 输出对象存储 | `MinioStorage`（`MINIO_ENDPOINT`；上传音频/表情，`/output` 本地缺失回源） |
| fdm（同 backend 镜像） | LAM 推理微服务 | `fdm_service.main:app`，`FDM_SERVICE_URL=http://fdm:8000` |
| backend | FastAPI 主体 | 8081 直连，`/api/health` 暴露各基础设施接线状态 |
| frontend | nginx 入口 | 8082 → `/` 静态、`/api` `/output` `/vrm` `/assets` 反代后端；API 基础地址改为相对 |

所有基础设施均为可选：本地开发不配置环境变量时自动退回文件存储 / 进程内 FDM / 本地磁盘。
新增测试：后端 68 通过（原 51 + 17 新增，覆盖 sentence 流、存储/缓存/对象存储装配、fdm 服务），
前端 25 通过，E2E 31 个在 8082 入口全部通过。

### 2026-12-15 补充：FDM 权重恢复与模型名

- FDM 权重此前不在 EmotiMate 目录内（会话开始时 `EmotiMate/.../models/FDM` 仅 2.4M，
  而 `05-Final-Package` 为 1.5G；无任何删除操作触及它）。已从 `05-Final-Package` 复制
  `pretrained_models/{lam_audio2exp_flow,wav2vec2}`（与 `FDM-Audio2Expression` 副本哈希一致）到
  `EmotiMate/python_server/models/FDM/LAM_Audio2Expression-main/pretrained_models/`
- 镜像补齐 LAM 运行期依赖：addict / termcolor / yapf / transformers==4.36.2（requirements.txt），
  以及同源 CPU wheel 的 torchaudio==2.6.0（Dockerfile.backend，PyPI CUDA 版会加载 libtorch_cuda.so 失败）
- `ml/lam_infer.py` 将 LAM 的 `save_path` 重定向到临时目录（容器内模型目录是 `:ro` 只读挂载）
- 实测 `/audio2expression` 返回 57 帧 × 58 维；聊天 `sentence` 事件带 `expression_url`，
  表情 JSON 落盘并同步 MinIO；CPU torch 下约 20s/句
- 默认模型名改为 `deepseek-v4.1-flash`（`.env` / settings / qianfan client / schemas / 前端下拉）

### 2026-12-15 补充：沉浸模式侧栏关不掉 / 聊天记录跨页不同步

根因（两个独立 bug）：

1. **CSS 模板插值未求值**：`EmotiChatViewer.css` 里写了
   `right: ${chatPanelOpen ? '0' : '-420px'}`，但该文件通过 `?raw` 作为**纯字符串**
   注入 `<style>`，`${}` 不会被求值。浏览器丢弃这条非法声明 → 右侧聊天记录面板
   永远停在 `right: 0` 且常驻，`z-index: 200` 又压住左上角按钮，
   于是「侧栏完全无法收缩」。
   修复：改为静态 `right: -420px` + `.ec-chat-panel.open { right: 0 }` 修饰类。

2. **沉浸模式使用假会话 ID**：`use-emotichat.ts` 中 `currentSessionIdRef` 初始化为
   字符串 `'default'` 且从不写回全局 store，导致沉浸模式每轮都新建会话、
   侧栏看不到记录、切回聊天页记录丢失。
   修复：初始值取 `useUIStore.getState().currentSessionId`，收到 `session_id`
   事件时同步写回 store；`sendMessage` 前以全局会话为准；`onNewChat` 同时清空
   全局会话 ID。

附带修正：沉浸模式顶部按钮改为与聊天页一致的 `.ec-top-bar`（展开按钮仅在侧栏
收起时显示，避免两个关闭入口）；`onNewChat` 同时清空气泡。

新增 E2E：
- `e2e/immersive.spec.ts`（3 个）：侧栏可关闭、切到模型 tab 后仍可关闭、
  聊天记录面板默认收起且可开关
- `e2e/session-sync.spec.ts`（2 个）：聊天页会话在沉浸模式可见 + 沉浸模式发消息
  回聊天页仍在同一会话；侧栏切换会话后聊天页显示对应内容

全量 E2E 36 个通过（原 31 + 新增 5）。

### 2026-12-15 补充：千帆配置接入 + 三个阻塞性缺陷

配置：通过 `/api/config/llm/add` 写入千帆（`deepseek-v4.1-flash`，
`https://qianfan.baidubce.com/v2/tokenplan/personal`），并 `active` 设为 qianfan。
VRM 界面实测问答通过（千帆 200 → 逐句 TTS → FDM 表情 → 气泡 + 历史入库）。

修掉的三个缺陷：

1. **设置面板配置列表永远为空**：前端判断 `llmData.success`，后端返回
   `{code:'ok', data:{list}}` 信封，条件永假 → LLM / RAG / Vision 三块配置
   从来没加载成功过。新增 `unwrap()` 统一拆信封，`active` 改读每项的 `active` 标记。
2. **`/api/config/llm/update` 实际执行 delete**：设置面板保存文本设置
   （max_tokens）时会把当前 LLM 配置**删掉**。改为真正的局部更新，缺失字段保留原值。
3. **首轮对话气泡被冲掉**：`session_id` 回写 store 触发 Viewer 的历史加载 effect，
   清空 messages 并覆盖成刚保存的历史，流式气泡消失（表现为"提问后无回复"）。
   用 `streamingSessionIdRef` 标记自己正在生成的会话，跳过该次重载。

其他：`compat.py` 三处 `from main import app` 改为 `request.app`（测试用
`create_app()` 时取不到 state）；测试 fixture 隔离 `config_dir`，不再改写开发机
`config/llm_config.json`；`llm_service` 不再用环境变量强制覆盖用户选择的 active 配置。

新增测试：后端 `TestLLMConfig` 5 个（含"update 不能删配置"回归），
后端 74 passed；E2E `immersive-demo.spec.ts` 真实千帆问答 + 全量 40 passed。
