'use client';

import { useEffect, useRef, useState } from 'react';

interface VoiceInputOverlayProps {
  audioLevels: number[];
  isRecording: boolean;
  onStop: () => void;
}

export function VoiceInputOverlay({ audioLevels, isRecording, onStop }: VoiceInputOverlayProps) {
  const [shouldRender, setShouldRender] = useState(false);
  const [animationState, setAnimationState] = useState<'idle' | 'entering' | 'active' | 'exiting'>('idle');
  const animatingRef = useRef(false);

  useEffect(() => {
    if (isRecording && !animatingRef.current) {
      animatingRef.current = true;
      setShouldRender(true);
      setAnimationState('entering');
      setTimeout(() => {
        setAnimationState('active');
        animatingRef.current = false;
      }, 300);
    } else if (!isRecording && shouldRender && !animatingRef.current) {
      animatingRef.current = true;
      setAnimationState('exiting');
      setTimeout(() => {
        setShouldRender(false);
        setAnimationState('idle');
        animatingRef.current = false;
      }, 300);
    }
  }, [isRecording, shouldRender]);

  if (!shouldRender) return null;

  return (
    <>
      <style>{`
        @keyframes slideUp {
          from {
            opacity: 0;
            transform: translateX(-50%) translateY(30px) scale(0.9);
          }
          to {
            opacity: 1;
            transform: translateX(-50%) translateY(0) scale(1);
          }
        }

        @keyframes slideDown {
          from {
            opacity: 1;
            transform: translateX(-50%) translateY(0) scale(1);
          }
          to {
            opacity: 0;
            transform: translateX(-50%) translateY(30px) scale(0.9);
          }
        }

        @keyframes barsEnter {
          from {
            transform: scaleY(0);
            opacity: 0;
          }
          to {
            transform: scaleY(1);
            opacity: 1;
          }
        }

        @keyframes barsExit {
          from {
            transform: scaleY(1);
            opacity: 1;
          }
          to {
            transform: scaleY(0);
            opacity: 0;
          }
        }

        @keyframes hintEnter {
          from {
            opacity: 0;
            transform: translateY(10px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        @keyframes hintExit {
          from {
            opacity: 1;
            transform: translateY(0);
          }
          to {
            opacity: 0;
            transform: translateY(10px);
          }
        }

        .voice-overlay-container {
          position: absolute;
          bottom: 100%;
          left: 50%;
          transform: translateX(-50%);
          padding-bottom: 16px;
          pointer-events: auto;
          cursor: pointer;
        }

        .voice-overlay-container.entering {
          animation: slideUp 0.3s cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
        }

        .voice-overlay-container.active {
          opacity: 1;
          transform: translateX(-50%) translateY(0) scale(1);
        }

        .voice-overlay-container.exiting {
          animation: slideDown 0.3s cubic-bezier(0.4, 0, 1, 1) forwards;
        }

        .voice-overlay-container.idle {
          display: none;
        }

        .voice-overlay-bars {
          display: flex;
          align-items: flex-end;
          justify-content: center;
          gap: 4px;
          height: 60px;
          margin-bottom: 12px;
        }

        .voice-overlay-container.entering .voice-overlay-bars {
          animation: barsEnter 0.3s cubic-bezier(0.34, 1.56, 0.64, 1) 0.1s both;
        }

        .voice-overlay-container.active .voice-overlay-bars {
          transform: scaleY(1);
          opacity: 1;
        }

        .voice-overlay-container.exiting .voice-overlay-bars {
          animation: barsExit 0.2s cubic-bezier(0.4, 0, 1, 1) forwards;
        }

        .voice-overlay-bar {
          width: 6px;
          background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
          border-radius: 3px;
          transition: height 0.08s ease-out;
          transform-origin: bottom;
        }

        .voice-overlay-hint {
          font-size: 12px;
          color: #fff;
          background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
          padding: 6px 12px;
          border-radius: 20px;
          box-shadow: 0 4px 16px rgba(230, 126, 34, 0.3);
          text-align: center;
          white-space: nowrap;
        }

        .voice-overlay-container.entering .voice-overlay-hint {
          animation: hintEnter 0.3s ease 0.15s both;
        }

        .voice-overlay-container.active .voice-overlay-hint {
          opacity: 1;
          transform: translateY(0);
        }

        .voice-overlay-container.exiting .voice-overlay-hint {
          animation: hintExit 0.2s ease forwards;
        }
      `}</style>

      <div
        className={`voice-overlay-container ${animationState}`}
        onClick={onStop}
      >
        <div className="voice-overlay-bars">
          {audioLevels.map((level, i) => (
            <div
              key={i}
              className="voice-overlay-bar"
              style={{ height: `${12 + level * 40}px` }}
            />
          ))}
        </div>
        <div className="voice-overlay-hint">点击停止录音</div>
      </div>
    </>
  );
}
