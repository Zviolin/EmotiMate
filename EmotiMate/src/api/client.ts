/**
 * API 客户端 —— 所有请求的唯一出口。
 *
 * 替代原来散落在 10 个文件里的 `const API_BASE = 'http://127.0.0.1:8081'`
 * 和 100 处直接 fetch。
 */
const BASE_URL = (import.meta.env.VITE_API_BASE as string | undefined) ?? 'http://127.0.0.1:8081';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code = 'error') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

interface Envelope<T> {
  code: string;
  msg: string;
  data: T;
}

/** 普通 JSON 请求，自动解包 {code,msg,data}。 */
export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });

  const text = await res.text();
  let body: Envelope<T> | { detail?: string } | null = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    throw new ApiError(`响应不是 JSON (HTTP ${res.status})`, res.status);
  }

  if (!res.ok) {
    const detail = (body as { detail?: string })?.detail;
    const msg = (body as Envelope<T>)?.msg ?? detail ?? `请求失败 (HTTP ${res.status})`;
    const code = (body as Envelope<T>)?.code ?? 'http_error';
    throw new ApiError(msg, res.status, code);
  }

  return (body as Envelope<T>).data;
}

/** 上传文件（multipart）。 */
export async function upload<T>(path: string, file: File, field = 'audio'): Promise<T> {
  const form = new FormData();
  form.append(field, file);
  const res = await fetch(`${BASE_URL}${path}`, { method: 'POST', body: form });
  const body = (await res.json()) as Envelope<T>;
  if (!res.ok) throw new ApiError(body.msg ?? '上传失败', res.status, body.code);
  return body.data;
}

export interface SSEEvent {
  type: string;
  [key: string]: unknown;
}

/**
 * 消费 SSE 流。
 *
 * 按 `\n\n` 切分事件并保留不完整的尾部 —— 这是关键：
 * 按行切分会在事件跨 chunk 时丢数据（旧实现就有这个 bug）。
 */
export async function stream(
  path: string,
  body: unknown,
  onEvent: (event: SSEEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetch(`${BASE_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });

  if (!res.ok || !res.body) {
    const err = await res.json().catch(() => ({}));
    throw new ApiError((err as { msg?: string }).msg ?? '请求失败', res.status);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const parts = buffer.split('\n\n');
    buffer = parts.pop() ?? '';
    for (const part of parts) {
      const line = part.split('\n').find((l) => l.startsWith('data: '));
      if (!line) continue;
      const payload = line.slice(6).trim();
      if (payload === '[DONE]') return;
      try {
        onEvent(JSON.parse(payload) as SSEEvent);
      } catch {
        // 单条事件解析失败不影响后续
      }
    }
  }
}

export { BASE_URL };
