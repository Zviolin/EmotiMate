'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
import { ChatFeature } from './features/chat/ChatFeature';
import { EmotiChatViewer } from './features/EmotiChat';
import { SplashScreen } from './pages';
import { unifiedStyles } from './styles/unified.styles';
import { useUIStore } from './hooks/useUIStore';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastHost } from './components/ui/Toast';

type PageType = 'chat' | 'immersive';
type TransitionState = 'idle' | 'exiting' | 'entering';

function App() {
  const [activePage, setActivePage] = useState<PageType>('chat');
  const [showSplash, setShowSplash] = useState(true);
  const [transitionState, setTransitionState] = useState<TransitionState>('idle');
  const [displayedPage, setDisplayedPage] = useState<PageType>('chat');
  const transitionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleSplashComplete = useCallback(() => {
    setShowSplash(false);
  }, []);

  const clearTransitionTimer = useCallback(() => {
    if (transitionTimerRef.current) {
      clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearTransitionTimer();
  }, [clearTransitionTimer]);

  const handlePageChange = useCallback((page: PageType) => {
    if (transitionState !== 'idle' || page === activePage) return;
    clearTransitionTimer();

    setTransitionState('exiting');

    transitionTimerRef.current = setTimeout(() => {
      setDisplayedPage(page);
      setActivePage(page);
      setTransitionState('entering');

      transitionTimerRef.current = setTimeout(() => {
        setTransitionState('idle');
      }, 400);
    }, 350);
  }, [activePage, transitionState, clearTransitionTimer]);

  const handleImmersiveMode = useCallback(() => {
    handlePageChange('immersive');
  }, [handlePageChange]);

  const handleBackToChat = useCallback(() => {
    handlePageChange('chat');
  }, [handlePageChange]);

  useEffect(() => {
    const handleResize = () => {
      document.documentElement.style.setProperty('--vh', `${window.innerHeight * 0.01}px`);
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  return (
    <>
      <style>{unifiedStyles}</style>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Ma+Shan+Zheng&family=Zhi+Mang+Xing&family=Indie+Flower&family=Noto+Sans+SC:wght@300;400;500;600;700&display=swap');

        * {
          margin: 0;
          padding: 0;
          box-sizing: border-box;
        }

        html, body {
          width: 100%;
          height: 100%;
          overflow: hidden;
          background: #f4f1ea;
        }

        body {
          background-attachment: fixed;
        }

        #root {
          width: 100%;
          height: 100%;
        }

        ::-webkit-scrollbar {
          width: 6px;
          height: 6px;
        }
        ::-webkit-scrollbar-track {
          background: transparent;
        }
        ::-webkit-scrollbar-thumb {
          background: rgba(230, 126, 34, 0.3);
          border-radius: 3px;
        }
        ::-webkit-scrollbar-thumb:hover {
          background: rgba(230, 126, 34, 0.5);
        }

        @keyframes fadeSlideIn {
          from { opacity: 0; transform: translateY(12px); }
          to { opacity: 1; transform: translateY(0); }
        }

        @keyframes pageExit {
          0% { opacity: 1; }
          100% { opacity: 0; }
        }

        @keyframes pageEnter {
          0% { opacity: 0; }
          100% { opacity: 1; }
        }

        @keyframes overlayFade {
          0% { opacity: 0; }
          50% { opacity: 1; }
          100% { opacity: 0; }
        }

        .app-layout {
          width: 100vw;
          height: 100vh;
          height: calc(var(--vh, 1vh) * 100);
          display: flex;
          flex-direction: column;
          overflow: hidden;
          background: #f4f1ea;
          position: relative;
        }

        .app-page-container {
          flex: 1;
          display: flex;
          flex-direction: column;
          min-height: 0;
          position: relative;
        }

        .app-page {
          position: absolute;
          top: 0;
          left: 0;
          width: 100%;
          height: 100%;
          display: flex;
          flex-direction: column;
        }

        .app-page.exiting {
          animation: pageExit 0.25s ease-out forwards;
          pointer-events: none;
        }

        .app-page.entering {
          animation: pageEnter 0.3s ease-out forwards;
        }

        .app-page.hidden {
          display: none;
        }

        .app-transition-overlay {
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          background: rgba(230, 126, 34, 0.08);
          pointer-events: none;
          opacity: 0;
          z-index: 100;
        }

        .app-transition-overlay.active {
          animation: overlayFade 0.5s ease-out forwards;
        }

        .app-background {
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          background: #f4f1ea;
          background-image: radial-gradient(circle, #d1d1d1 1px, transparent 1px);
          background-size: 20px 20px;
          z-index: -1;
          transition: background 0.3s ease;
        }

        .app-background.immersive {
          background-image: none;
          background: linear-gradient(180deg, #f4f1ea 0%, #e8e4db 100%);
        }

        .back-btn {
          position: fixed;
          top: 20px;
          left: 24px;
          width: 48px;
          height: 48px;
          border-radius: 14px;
          background: rgba(255, 255, 255, 0.95);
          backdrop-filter: blur(16px);
          border: 1px solid rgba(230, 126, 34, 0.15);
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
          color: #e67e22;
          z-index: 500;
          box-shadow: 0 4px 20px rgba(0, 0, 0, 0.1);
        }

        .back-btn:hover {
          transform: scale(1.05);
          background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
          border-color: transparent;
          color: #fff;
          box-shadow: 0 8px 30px rgba(230, 126, 34, 0.3);
        }

        @media (max-width: 768px) {
          .back-btn {
            top: 12px;
            left: 12px;
            width: 44px;
            height: 44px;
            border-radius: 12px;
          }
        }
      `}</style>

      {showSplash && <SplashScreen onComplete={handleSplashComplete} />}

      <div className="app-layout">
        <div className={`app-background ${activePage === 'immersive' ? 'immersive' : ''}`} />
        <div className={`app-transition-overlay ${transitionState !== 'idle' ? 'active' : ''}`} />

        <div className="app-page-container">
          <div className={`app-page ${transitionState === 'exiting' ? 'exiting' : ''} ${transitionState === 'entering' ? 'entering' : ''} ${transitionState === 'idle' && displayedPage !== 'chat' ? 'hidden' : ''}`}>
            {displayedPage === 'chat' && (
              <ErrorBoundary>
                <ChatFeature onImmersiveMode={handleImmersiveMode} isEntering={transitionState === 'entering'} />
              </ErrorBoundary>
            )}
          </div>
          <div className={`app-page ${transitionState === 'exiting' ? 'exiting' : ''} ${transitionState === 'entering' ? 'entering' : ''} ${transitionState === 'idle' && displayedPage !== 'immersive' ? 'hidden' : ''}`}>
            {displayedPage === 'immersive' && (
              <ErrorBoundary>
                <EmotiChatViewer onBack={handleBackToChat} onSessionCreated={(id) => useUIStore.getState().setCurrentSessionId(id)} isEntering={transitionState === 'entering'} />
              </ErrorBoundary>
            )}
          </div>
        </div>
      </div>
      <ToastHost />
    </>
  );
}

export default App;