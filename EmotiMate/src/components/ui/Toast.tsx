/**
 * 轻量 toast —— 替代 alert()。
 *
 * alert 会阻塞 UI 且样式无法定制，设置面板里有 29 处调用。
 * 这里用一个全局事件 + 单容器渲染，不引入任何依赖。
 */
import { useEffect, useState } from 'react';

type ToastKind = 'success' | 'error' | 'info';

interface ToastItem {
  id: number;
  message: string;
  kind: ToastKind;
}

const EVENT = 'emotimate:toast';
let seq = 0;

/** 显示一条提示。 */
export function toast(message: string, kind: ToastKind = 'success'): void {
  window.dispatchEvent(
    new CustomEvent(EVENT, { detail: { id: ++seq, message, kind } satisfies ToastItem }),
  );
}

export function ToastHost() {
  const [items, setItems] = useState<ToastItem[]>([]);

  useEffect(() => {
    const handler = (e: Event) => {
      const item = (e as CustomEvent<ToastItem>).detail;
      setItems((prev) => [...prev, item]);
      setTimeout(() => {
        setItems((prev) => prev.filter((t) => t.id !== item.id));
      }, 2600);
    };
    window.addEventListener(EVENT, handler);
    return () => window.removeEventListener(EVENT, handler);
  }, []);

  if (items.length === 0) return null;

  return (
    <div
      style={{
        position: 'fixed',
        top: 24,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 10000,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        pointerEvents: 'none',
      }}
    >
      {items.map((t) => (
        <div
          key={t.id}
          style={{
            padding: '10px 20px',
            borderRadius: 10,
            fontSize: 14,
            fontWeight: 500,
            color: '#fff',
            background:
              t.kind === 'error'
                ? '#c0392b'
                : t.kind === 'info'
                  ? '#4a4f57'
                  : 'rgba(46, 125, 91, 0.95)',
            boxShadow: '0 8px 24px rgba(0,0,0,0.15)',
            animation: 'toastIn 0.2s ease',
          }}
        >
          {t.message}
        </div>
      ))}
      <style>{`@keyframes toastIn{from{opacity:0;transform:translateY(-8px)}to{opacity:1;transform:none}}`}</style>
    </div>
  );
}
