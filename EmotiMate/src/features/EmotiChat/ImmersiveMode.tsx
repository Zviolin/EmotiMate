'use client';

import { useState, useEffect, useRef, useCallback } from 'react';

interface ImmersiveModeProps {
  children: React.ReactNode;
  isImmersive?: boolean;
  onToggleImmersive?: (isImmersive: boolean) => void;
  containerRef: React.RefObject<HTMLDivElement>;
}

export function ImmersiveMode({ 
  children, 
  isImmersive = false, 
  onToggleImmersive, 
  containerRef 
}: ImmersiveModeProps) {
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });

  // 鼠标移动追踪
  useEffect(() => {
    if (!isImmersive) return;

    const handleMouseMove = (e: MouseEvent) => {
      setMousePos({
        x: (e.clientX / window.innerWidth) * 2 - 1,
        y: -(e.clientY / window.innerHeight) * 2 + 1
      });
    };

    window.addEventListener('mousemove', handleMouseMove);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
    };
  }, [isImmersive]);

  return (
    <div className={`immersive-mode-wrapper ${isImmersive ? 'immersive-active' : ''}`}>
      {children}

      {/* 沉浸式样式 */}
      <style>{`
        .immersive-mode-wrapper {
          position: relative;
          width: 100%;
          height: 100%;
        }
        
        .immersive-active {
          background: radial-gradient(ellipse at bottom, #1a1a2e 0%, #0d0d15 100%);
        }
      `}</style>
    </div>
  );
}
