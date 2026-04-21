import React, { memo } from 'react';
import { User } from 'lucide-react';

interface CanvasContainerProps {
  modelReady: boolean;
  isLoadingVRM: boolean;
  containerRef: React.RefObject<HTMLDivElement | null>;
}

function CanvasContainerComponent({ modelReady, isLoadingVRM, containerRef }: CanvasContainerProps) {
  const isInitializing = !modelReady && !isLoadingVRM;
  const isModelSwitching = isLoadingVRM;

  return (
    <div className="vrm-canvas-wrapper">
      <div className="vrm-canvas-container" ref={containerRef} />

      {isInitializing && (
        <div className="vrm-model-transition-overlay active">
          <div className="vrm-placeholder-icon"><User size={48} /></div>
          <div style={{ fontSize: '18px', fontFamily: "'Ma Shan Zheng', cursive", color: '#999' }}>VRM 模型查看器</div>
        </div>
      )}

      {isModelSwitching && (
        <div className="vrm-model-transition-overlay active">
          <div className="vrm-transition-spinner"></div>
          <div className="vrm-transition-text">
            正在加载 VRM 模型...
          </div>
        </div>
      )}
    </div>
  );
}

export const CanvasContainer = memo(CanvasContainerComponent);
