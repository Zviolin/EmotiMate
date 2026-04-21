/**
 * 通用工具函数
 */

/**
 * 移除思考内容（<think>...</think> 标签）
 */
export function removeThinkContent(text: string): string {
  return text
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<THINK>[\s\S]*?<\/THINK>/gi, '')
    .replace(/<Think>[\s\S]*?<\/Think>/gi, '')
    .replace(/<think>[\s\S]*?<\/THINK>/gi, '')
    .replace(/<think>[\s\S]*?<\/Think>/gi, '')
    .replace(/<THINK>[\s\S]*?<\/think>/gi, '')
    .replace(/<Think>[\s\S]*?<\/think>/gi, '')
    .replace(/（[^）]+）/g, '');
}

/**
 * 创建唯一 ID
 */
export function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).substr(2);
}

/**
 * 格式化时间显示
 */
export function formatTime(date: Date = new Date()): string {
  return date.toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit'
  });
}

/**
 * 防抖函数
 */
export function debounce<T extends (...args: any[]) => any>(
  func: T,
  wait: number
): (...args: Parameters<T>) => void {
  let timeout: ReturnType<typeof setTimeout> | null = null;
  
  return (...args: Parameters<T>) => {
    if (timeout) clearTimeout(timeout);
    timeout = setTimeout(() => func(...args), wait);
  };
}

/**
 * 节流函数
 */
export function throttle<T extends (...args: any[]) => any>(
  func: T,
  limit: number
): (...args: Parameters<T>) => void {
  let inThrottle: boolean = false;
  
  return (...args: Parameters<T>) => {
    if (!inThrottle) {
      func(...args);
      inThrottle = true;
      setTimeout(() => inThrottle = false, limit);
    }
  };
}
