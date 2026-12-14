import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { request, ApiError, stream } from './client';

const BASE = 'http://127.0.0.1:8081';

describe('request', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('解包 {code,msg,data} 返回 data', async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ code: 'ok', msg: 'ok', data: { value: 42 } }),
    });
    const result = await request<{ value: number }>('/api/test');
    expect(result).toEqual({ value: 42 });
    expect(fetch).toHaveBeenCalledWith(`${BASE}/api/test`, expect.any(Object));
  });

  it('HTTP 错误抛 ApiError 并带 status/code', async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      status: 404,
      text: async () => JSON.stringify({ code: 'not_found', msg: '会话不存在', data: null }),
    });
    await expect(request('/api/missing')).rejects.toThrow(ApiError);
    try {
      await request('/api/missing');
    } catch (e) {
      expect((e as ApiError).status).toBe(404);
      expect((e as ApiError).code).toBe('not_found');
      expect((e as ApiError).message).toBe('会话不存在');
    }
  });

  it('非 JSON 响应抛 ApiError', async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => '<html>not json</html>',
    });
    await expect(request('/api/bad')).rejects.toThrow(ApiError);
  });
});

describe('stream', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function mockStream(chunks: string[]) {
    const encoder = new TextEncoder();
    let i = 0;
    const reader = {
      read: async () => {
        if (i >= chunks.length) return { done: true, value: undefined };
        return { done: false, value: encoder.encode(chunks[i++]) };
      },
    };
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        body: { getReader: () => reader },
      }),
    );
  }

  it('逐条产出事件', async () => {
    mockStream(['data: {"type":"text_chunk","content":"a"}\n\ndata: {"type":"done"}\n\n']);
    const events: Record<string, unknown>[] = [];
    await stream('/api/chat/stream', { message: 'hi' }, (e) => events.push(e));
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({ type: 'text_chunk', content: 'a' });
  });

  it('事件跨 chunk 时不丢数据', async () => {
    // 关键回归：旧实现按 \n 切分会在这里丢事件
    mockStream(['data: {"type":"text_chunk","con', 'tent":"跨块"}\n\n']);
    const events: Record<string, unknown>[] = [];
    await stream('/api/chat/stream', { message: 'hi' }, (e) => events.push(e));
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ content: '跨块' });
  });

  it('收到 [DONE] 提前结束', async () => {
    mockStream(['data: [DONE]\n\n', 'data: {"type":"never"}\n\n']);
    const events: Record<string, unknown>[] = [];
    await stream('/api/chat/stream', {}, (e) => events.push(e));
    expect(events).toHaveLength(0);
  });
});
