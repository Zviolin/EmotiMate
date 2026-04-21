import { useEffect, useRef, useState, useCallback } from 'react';
import { X, Camera, Move } from 'lucide-react';

interface CameraWindowProps {
  isActive: boolean;
  onClose: () => void;
}

export function CameraWindow({ isActive, onClose }: CameraWindowProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [position, setPosition] = useState({ 
    x: typeof window !== 'undefined' ? (window.innerWidth - 280) / 2 : 0, 
    y: typeof window !== 'undefined' ? 80 : 0 
  });
  const [isDragging, setIsDragging] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [dragFeedback, setDragFeedback] = useState(false);
  const streamRef = useRef<MediaStream | null>(null);

  // 启动相机
  useEffect(() => {
    if (isActive) {
      startCamera();
    } else {
      stopCamera();
    }

    return () => {
      stopCamera();
    };
  }, [isActive]);

  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480 },
        audio: false
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play();
      }
    } catch (err) {
      console.error('无法访问相机:', err);
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
  };

  // 鼠标拖拽开始
  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setIsDragging(true);
    setDragFeedback(true);
    setDragOffset({
      x: e.clientX - position.x,
      y: e.clientY - position.y
    });
    setTimeout(() => setDragFeedback(false), 200);
  }, [position]);

  // 触摸拖拽开始
  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    // React 的触摸事件默认不是 passive，可以安全调用 preventDefault
    // 但我们已经在 CSS 中设置了 touchAction: 'none'，所以可以不需要 preventDefault
    const touch = e.touches[0];
    setIsDragging(true);
    setDragFeedback(true);
    setDragOffset({
      x: touch.clientX - position.x,
      y: touch.clientY - position.y
    });
    setTimeout(() => setDragFeedback(false), 200);
  }, [position]);

  // 鼠标移动
  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (isDragging) {
      const newX = e.clientX - dragOffset.x;
      const newY = e.clientY - dragOffset.y;
      
      // 边界检查，确保窗口不会超出屏幕
      const maxX = typeof window !== 'undefined' ? window.innerWidth - 280 : 0;
      const maxY = typeof window !== 'undefined' ? window.innerHeight - 250 : 0;
      
      setPosition({
        x: Math.max(0, Math.min(newX, maxX)),
        y: Math.max(0, Math.min(newY, maxY))
      });
    }
  }, [isDragging, dragOffset]);

  // 触摸移动
  const handleTouchMove = useCallback((e: TouchEvent) => {
    if (isDragging && e.touches[0]) {
      const touch = e.touches[0];
      const newX = touch.clientX - dragOffset.x;
      const newY = touch.clientY - dragOffset.y;
      
      // 边界检查
      const maxX = typeof window !== 'undefined' ? window.innerWidth - 280 : 0;
      const maxY = typeof window !== 'undefined' ? window.innerHeight - 250 : 0;
      
      setPosition({
        x: Math.max(0, Math.min(newX, maxX)),
        y: Math.max(0, Math.min(newY, maxY))
      });
    }
  }, [isDragging, dragOffset]);

  // 拖拽结束
  const handleDragEnd = useCallback(() => {
    setIsDragging(false);
    setDragFeedback(true);
    setTimeout(() => setDragFeedback(false), 200);
  }, []);

  useEffect(() => {
    if (isDragging) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleDragEnd);
      window.addEventListener('touchmove', handleTouchMove, { passive: false });
      window.addEventListener('touchend', handleDragEnd);
    } else {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleDragEnd);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleDragEnd);
    }
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleDragEnd);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleDragEnd);
    };
  }, [isDragging, handleMouseMove, handleTouchMove, handleDragEnd]);

  if (!isActive) return null;

  return (
    <div
      style={{
        position: 'fixed',
        left: position.x,
        top: position.y,
        width: '280px',
        maxWidth: '90vw',
        backgroundColor: 'rgba(0,0,0,0.85)',
        borderRadius: '16px',
        boxShadow: isDragging 
          ? '0 12px 40px rgba(230,126,34,0.4)' 
          : '0 8px 32px rgba(0,0,0,0.3)',
        zIndex: 1000,
        overflow: 'hidden',
        transition: 'box-shadow 0.2s ease, transform 0.1s ease',
        transform: isDragging ? 'scale(1.02)' : 'scale(1)',
        cursor: 'default'
      }}
    >
      {/* 专用拖拽区域 */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '10px 14px',
          background: dragFeedback 
            ? 'linear-gradient(135deg, rgba(230,126,34,0.4) 0%, rgba(243,156,18,0.3) 100%)'
            : 'linear-gradient(135deg, rgba(230,126,34,0.25) 0%, rgba(243,156,18,0.15) 100%)',
          borderBottom: '1px solid rgba(230,126,34,0.35)',
          cursor: isDragging ? 'grabbing' : 'grab',
          userSelect: 'none',
          WebkitUserSelect: 'none',
          touchAction: 'none'
        }}
        onMouseDown={handleMouseDown}
        onTouchStart={handleTouchStart}
      >
        {/* 拖拽提示区域 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'white' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', padding: '4px' }}>
            <div style={{ width: '20px', height: '2px', backgroundColor: 'rgba(255,255,255,0.5)', borderRadius: '2px' }} />
            <div style={{ width: '20px', height: '2px', backgroundColor: 'rgba(255,255,255,0.5)', borderRadius: '2px' }} />
            <div style={{ width: '20px', height: '2px', backgroundColor: 'rgba(255,255,255,0.5)', borderRadius: '2px' }} />
          </div>
          <Camera size={16} style={{ color: '#e67e22' }} />
          <span style={{ fontSize: '13px', fontWeight: 600 }}>情感检测</span>
        </div>
        
        <button
          onClick={onClose}
          style={{
            background: 'transparent',
            border: 'none',
            color: 'rgba(255,255,255,0.7)',
            cursor: 'pointer',
            padding: '4px',
            display: 'flex',
            alignItems: 'center',
            transition: 'all 0.2s'
          }}
          onMouseOver={(e) => {
            e.currentTarget.style.color = 'white';
            e.currentTarget.style.background = 'rgba(255,255,255,0.1)';
            e.currentTarget.style.borderRadius = '6px';
          }}
          onMouseOut={(e) => {
            e.currentTarget.style.color = 'rgba(255,255,255,0.7)';
            e.currentTarget.style.background = 'transparent';
          }}
        >
          <X size={16} />
        </button>
      </div>

      {/* 视频区域 */}
      <div style={{ position: 'relative', width: '100%', paddingTop: '75%' }}>
        <video
          ref={videoRef}
          muted
          playsInline
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            transform: 'scaleX(-1)'
          }}
        />
        
        {/* 情感检测提示标记 */}
        <div style={{
          position: 'absolute',
          bottom: '10px',
          left: '10px',
          padding: '6px 12px',
          background: 'rgba(230,126,34,0.9)',
          color: 'white',
          fontSize: '11px',
          borderRadius: '20px',
          fontWeight: 500
        }}>
          表情采集中...
        </div>
      </div>
    </div>
  );
}
