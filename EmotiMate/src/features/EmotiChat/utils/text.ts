/** 文本与流式解析工具。 */

const THINK_PATTERN = /<think>[\s\S]*?<\/think>/gi;

/** 移除 <think>...</think> 推理内容（大小写不敏感）。 */
export function stripThink(text: string): string {
  return text.replace(THINK_PATTERN, '');
}

/**
 * 增量 SSE 解析器。
 *
 * 按空行（`\n\n`）切分事件，并保留不完整尾部。
 * 旧实现按 `\n` 切分，事件跨 chunk 时会丢数据。
 */
export class SSEBuffer {
  private buffer = '';

  /** 喂入一个 chunk，返回本次可解析的完整事件载荷（已 JSON.parse）。 */
  feed(chunk: string): Record<string, unknown>[] {
    this.buffer += chunk;
    const parts = this.buffer.split('\n\n');
    this.buffer = parts.pop() ?? '';

    const events: Record<string, unknown>[] = [];
    for (const part of parts) {
      const line = part.split('\n').find((l) => l.startsWith('data: '));
      if (!line) continue;
      const payload = line.slice(6).trim();
      if (payload === '[DONE]') continue;
      try {
        events.push(JSON.parse(payload) as Record<string, unknown>);
      } catch {
        // 单条解析失败不影响后续
      }
    }
    return events;
  }
}
