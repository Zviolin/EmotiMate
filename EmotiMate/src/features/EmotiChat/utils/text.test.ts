import { describe, it, expect } from 'vitest';
import { SSEBuffer, stripThink } from '../utils/text';

describe('SSEBuffer', () => {
  it('解析单条完整事件', () => {
    const buf = new SSEBuffer();
    const events = buf.feed('data: {"type":"text_chunk","content":"你好"}\n\n');
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: 'text_chunk', content: '你好' });
  });

  it('保留不完整尾部，下次拼接后解析', () => {
    const buf = new SSEBuffer();
    // 第一个 chunk 事件被截断
    expect(buf.feed('data: {"type":"text_chunk","con')).toHaveLength(0);
    // 第二个 chunk 补齐
    const events = buf.feed('tent":"你好"}\n\n');
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ content: '你好' });
  });

  it('一个 chunk 含多条事件', () => {
    const buf = new SSEBuffer();
    const events = buf.feed(
      'data: {"type":"session_id","session_id":"abc"}\n\ndata: {"type":"text_chunk","content":"a"}\n\n',
    );
    expect(events).toHaveLength(2);
  });

  it('跳过 [DONE]', () => {
    const buf = new SSEBuffer();
    expect(buf.feed('data: [DONE]\n\n')).toHaveLength(0);
  });

  it('忽略非法 JSON 而不中断后续', () => {
    const buf = new SSEBuffer();
    const events = buf.feed('data: not-json\n\ndata: {"type":"done"}\n\n');
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: 'done' });
  });

  it('跨多个 chunk 的中文不截断', () => {
    const buf = new SSEBuffer();
    const payload = 'data: {"type":"text_chunk","content":"中文内容测试"}\n\n';
    const mid = Math.floor(payload.length / 2);
    expect(buf.feed(payload.slice(0, mid))).toHaveLength(0);
    const events = buf.feed(payload.slice(mid));
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ content: '中文内容测试' });
  });
});

describe('stripThink', () => {
  it('移除 think 标签', () => {
    expect(stripThink('<think>推理</think>正文')).toBe('正文');
  });

  it('大小写不敏感', () => {
    expect(stripThink('<THINK>推理</THINK>正文')).toBe('正文');
    expect(stripThink('<Think>推理</Think>正文')).toBe('正文');
  });

  it('多段 think', () => {
    expect(stripThink('<think>a</think>中间<think>b</think>末尾')).toBe('中间末尾');
  });

  it('无 think 标签时原样返回', () => {
    expect(stripThink('普通文本')).toBe('普通文本');
  });
});
