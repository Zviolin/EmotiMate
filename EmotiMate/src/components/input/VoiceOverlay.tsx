'use client';

import { MicOff } from 'lucide-react';

interface VoiceOverlayProps {
  audioLevels: number[];
  onStopClick: () => void;
}

export function VoiceOverlay({ audioLevels, onStopClick }: VoiceOverlayProps) {
  return (
    <div className="ds-voice-overlay" onClick={onStopClick}>
      <div className="ds-voice-central">
        <div className="ds-voice-ring">
          <div className="ds-voice-ring-outer" />
          <div className="ds-voice-ring-middle" />
          <div className="ds-voice-ring-inner" />
          <div className="ds-voice-wave-central">
            <div className="ds-voice-bars">
              {audioLevels.slice(-8).map((level, index) => {
                const normalizedLevel = Math.min(Math.max(level / 128, 0.3), 1);
                const isActive = normalizedLevel > 0.4;
                return (
                  <div
                    key={index}
                    className={`ds-voice-bar ${isActive ? 'active' : ''}`}
                    style={{
                      height: `${12 + normalizedLevel * 20}px`,
                      animationDelay: `${index * 0.08}s`,
                    }}
                  />
                );
              })}
            </div>
          </div>
        </div>
        <div className="ds-voice-hint-text">
          点击任意处停止
        </div>
        <button className="ds-voice-stop-btn" onClick={onStopClick}>
          <MicOff size={28} color="#fff" />
        </button>
      </div>
    </div>
  );
}
