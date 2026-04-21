import { useState, useEffect } from 'react';

type SplashPhase = 'entering' | 'holding' | 'exiting';

interface SplashScreenProps {
  onComplete: () => void;
}

export function SplashScreen({ onComplete }: SplashScreenProps) {
  const [phase, setPhase] = useState<SplashPhase>('entering');

  useEffect(() => {
    const enterTimer = setTimeout(() => setPhase('holding'), 800);
    const exitTimer = setTimeout(() => setPhase('exiting'), 2500);
    const completeTimer = setTimeout(() => onComplete(), 3200);

    return () => {
      clearTimeout(enterTimer);
      clearTimeout(exitTimer);
      clearTimeout(completeTimer);
    };
  }, [onComplete]);

  return (
    <>
      <style>{`
        @keyframes splashFadeIn {
          0% { opacity: 0; transform: scale(0.8); }
          100% { opacity: 1; transform: scale(1); }
        }
        @keyframes splashHold {
          0%, 100% { transform: scale(1); }
          50% { transform: scale(1.02); }
        }
        @keyframes splashFadeOut {
          0% { opacity: 1; transform: scale(1); }
          100% { opacity: 0; transform: scale(1.1); }
        }
        @keyframes titleFloat {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-6px); }
        }
        @keyframes subtitleFade {
          0% { opacity: 0; transform: translateY(10px); }
          100% { opacity: 1; transform: translateY(0); }
        }
        @keyframes ringPulse {
          0%, 100% { transform: scale(1); opacity: 0.6; }
          50% { transform: scale(1.15); opacity: 0.3; }
        }
        @keyframes sparkle1 {
          0%, 100% { opacity: 0.3; transform: scale(0.8) rotate(0deg); }
          50% { opacity: 1; transform: scale(1.2) rotate(180deg); }
        }
        @keyframes sparkle2 {
          0%, 100% { opacity: 0.5; transform: scale(0.9) rotate(0deg); }
          50% { opacity: 1; transform: scale(1.1) rotate(-120deg); }
        }
        @keyframes sparkle3 {
          0%, 100% { opacity: 0.4; transform: scale(1) rotate(0deg); }
          50% { opacity: 1; transform: scale(1.3) rotate(90deg); }
        }
        @keyframes particleFloat1 {
          0% { transform: translate(0, 0) rotate(0deg); opacity: 0.7; }
          33% { transform: translate(15px, -20px) rotate(120deg); opacity: 1; }
          66% { transform: translate(-10px, -15px) rotate(240deg); opacity: 0.8; }
          100% { transform: translate(5px, -25px) rotate(360deg); opacity: 0.7; }
        }
        @keyframes particleFloat2 {
          0% { transform: translate(0, 0) rotate(0deg); opacity: 0.6; }
          33% { transform: translate(-20px, -15px) rotate(-100deg); opacity: 0.9; }
          66% { transform: translate(15px, -25px) rotate(-200deg); opacity: 0.7; }
          100% { transform: translate(-5px, -10px) rotate(-300deg); opacity: 0.6; }
        }
        @keyframes particleFloat3 {
          0% { transform: translate(0, 0) rotate(0deg); opacity: 0.5; }
          50% { transform: translate(20px, -18px) rotate(150deg); opacity: 1; }
          100% { transform: translate(-10px, -30px) rotate(300deg); opacity: 0.5; }
        }
        @keyframes shimmer {
          0% { background-position: -200% center; }
          100% { background-position: 200% center; }
        }
        .splash-overlay {
          position: fixed;
          top: 0;
          left: 0;
          width: 100vw;
          height: 100vh;
          background: linear-gradient(145deg, #f4f1ea 0%, #ebe6dc 50%, #e8e3d9 100%);
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 9999;
        }
        .splash-overlay.exiting {
          animation: splashFadeOut 0.7s ease-out forwards;
        }
        .splash-content {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 24px;
        }
        .splash-content.entering {
          animation: splashFadeIn 0.8s cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
        }
        .splash-content.holding {
          animation: splashHold 1.5s ease-in-out forwards;
        }
        .splash-logo-ring {
          position: absolute;
          inset: 0;
          border-radius: 50%;
          background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
          animation: ringPulse 2s ease-in-out infinite;
        }
        .splash-logo-inner {
          position: absolute;
          inset: 8px;
          border-radius: 50%;
          background: linear-gradient(145deg, #f4f1ea 0%, #e8e3d9 100%);
          display: flex;
          align-items: center;
          justify-content: center;
          box-shadow: inset 0 2px 8px rgba(0,0,0,0.1);
        }
        .splash-logo-emoji {
          font-size: 72px;
          animation: titleFloat 3s ease-in-out infinite;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .splash-sparkle-1 {
          position: absolute;
          top: 10px;
          right: 20px;
          width: 12px;
          height: 12px;
          background: linear-gradient(135deg, #f39c12, #e67e22);
          border-radius: 2px;
          animation: sparkle1 2s ease-in-out infinite;
          box-shadow: 0 0 8px rgba(230, 126, 34, 0.6);
        }
        .splash-sparkle-2 {
          position: absolute;
          top: 25px;
          left: 15px;
          width: 8px;
          height: 8px;
          background: linear-gradient(135deg, #764ba2, #667eea);
          border-radius: 50%;
          animation: sparkle2 2.5s ease-in-out infinite;
          box-shadow: 0 0 6px rgba(102, 126, 234, 0.6);
        }
        .splash-sparkle-3 {
          position: absolute;
          bottom: 30px;
          right: 15px;
          width: 10px;
          height: 10px;
          background: linear-gradient(135deg, #e67e22, #f39c12);
          border-radius: 50%;
          animation: sparkle3 3s ease-in-out infinite;
          box-shadow: 0 0 8px rgba(230, 126, 34, 0.5);
        }
        .splash-title-wrapper {
          text-align: center;
        }
        .splash-title-wrapper.show {
          animation: subtitleFade 0.6s ease-out forwards;
        }
        .splash-title-wrapper.hidden {
          opacity: 0;
        }
        .splash-title {
          font-family: 'Ma Shan Zheng', cursive;
          font-size: 48px;
          color: #333;
          margin: 0;
          letter-spacing: 4px;
          background: linear-gradient(90deg, #667eea, #764ba2, #e67e22, #764ba2, #667eea);
          background-size: 200% auto;
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
          background-clip: text;
          animation: shimmer 4s linear infinite;
        }
        .splash-subtitle {
          font-family: 'Indie Flower', cursive;
          font-size: 18px;
          color: #888;
          margin: 8px 0 0 0;
          letter-spacing: 2px;
        }
        .splash-particles {
          position: absolute;
          width: 300px;
          height: 300px;
          pointer-events: none;
        }
        .splash-particle-1 {
          position: absolute;
          top: 20%;
          left: 5%;
          width: 6px;
          height: 6px;
          background: #667eea;
          border-radius: 50%;
          animation: particleFloat1 4s ease-in-out infinite;
          box-shadow: 0 0 6px rgba(102, 126, 234, 0.5);
        }
        .splash-particle-2 {
          position: absolute;
          top: 60%;
          right: 5%;
          width: 8px;
          height: 8px;
          background: #e67e22;
          border-radius: 50%;
          animation: particleFloat2 5s ease-in-out infinite;
          box-shadow: 0 0 8px rgba(230, 126, 34, 0.5);
        }
        .splash-particle-3 {
          position: absolute;
          bottom: 25%;
          left: 15%;
          width: 5px;
          height: 5px;
          background: #764ba2;
          border-radius: 50%;
          animation: particleFloat3 4.5s ease-in-out infinite;
          box-shadow: 0 0 6px rgba(118, 75, 162, 0.5);
        }
      `}</style>
      <div className={`splash-overlay ${phase === 'exiting' ? 'exiting' : ''}`}>
        <div className={`splash-content ${phase}`}>
          <div style={{ position: 'relative', width: '160px', height: '160px' }}>
            <div className="splash-logo-ring" />
            <div className="splash-logo-inner">
              <span className="splash-logo-emoji"><img src="/favicon.png" alt="EmotiMate" style={{ width: 88, height: 88, objectFit: 'contain' }} /></span>
            </div>
            <div className="splash-sparkle-1" />
            <div className="splash-sparkle-2" />
            <div className="splash-sparkle-3" />
          </div>

          <div className={`splash-title-wrapper ${phase !== 'entering' ? 'show' : 'hidden'}`}>
            <h1 className="splash-title">EmotiMate</h1>
            <p className="splash-subtitle">智能情感交互平台</p>
          </div>

          <div className="splash-particles">
            <div className="splash-particle-1" />
            <div className="splash-particle-2" />
            <div className="splash-particle-3" />
          </div>
        </div>
      </div>
    </>
  );
}