export const emotichatStyles = `
  .ec-layout {
    width: 100%;
    height: 100%;
    display: flex;
    background: transparent;
    position: relative;
    overflow: hidden;
  }

  .ec-vrm-area {
    flex: 1;
    display: flex;
    flex-direction: column;
    position: relative;
    min-width: 0;
  }

  .ec-vrm-container {
    flex: 1;
    position: relative;
    min-height: 0;
    overflow: hidden;
  }

  .ec-placeholder {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 16px;
  }

  .ec-placeholder-icon {
    color: rgba(230, 126, 34, 0.3);
  }

  .ec-placeholder-text {
    font-size: 14px;
    color: rgba(0, 0, 0, 0.3);
    font-family: 'Noto Sans SC', sans-serif;
  }

  .ec-spinner {
    width: 40px;
    height: 40px;
    border: 3px solid rgba(230, 126, 34, 0.1);
    border-top-color: #e67e22;
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
  }

  @keyframes spin {
    to { transform: rotate(360deg); }
  }

  .ec-loading-text {
    font-size: 14px;
    color: rgba(0, 0, 0, 0.4);
    font-family: 'Noto Sans SC', sans-serif;
  }

  .ec-bubbles-area {
    position: absolute;
    bottom: 120px;
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    max-width: 600px;
    width: 90%;
    pointer-events: none;
    z-index: 5;
  }

  .ec-bubble {
    background: rgba(255, 255, 255, 0.95);
    backdrop-filter: blur(20px);
    border-radius: 18px;
    padding: 12px 18px;
    box-shadow: 0 4px 20px rgba(0, 0, 0, 0.1);
    opacity: 0;
    transform: translateY(20px) scale(0.9);
    transition: all 0.5s cubic-bezier(0.34, 1.56, 0.64, 1);
    pointer-events: auto;
  }

  .ec-bubble.visible {
    opacity: 1;
    transform: translateY(0) scale(1);
  }

  .ec-bubble.fading-out {
    opacity: 0;
    transform: translateY(-10px) scale(0.95);
  }

  .ec-bubble-content {
    font-size: 15px;
    color: #333;
    line-height: 1.6;
    font-family: 'Noto Sans SC', sans-serif;
  }

  .ec-bottom-area {
    flex-shrink: 0;
    background: transparent;
  }

  .ec-top-right {
    position: absolute;
    right: 16px;
    top: 16px;
    z-index: 20;
  }

  .ec-history-toggle {
    width: 40px;
    height: 40px;
    border-radius: 12px;
    background: rgba(255, 255, 255, 0.9);
    backdrop-filter: blur(10px);
    border: 1px solid rgba(230, 126, 34, 0.15);
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transition: all 0.25s ease;
    color: #666;
  }

  .ec-history-toggle:hover {
    background: rgba(255, 255, 255, 1);
    border-color: rgba(230, 126, 34, 0.3);
    color: #e67e22;
  }

  .ec-history-toggle.active {
    background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
    border-color: transparent;
    color: #fff;
  }

  .ec-history-panel {
    position: absolute;
    right: 0;
    top: 0;
    bottom: 0;
    width: 320px;
    background: rgba(255, 255, 255, 0.98);
    backdrop-filter: blur(24px);
    border-left: 1px solid rgba(230, 126, 34, 0.08);
    transform: translateX(100%);
    transition: transform 0.35s cubic-bezier(0.4, 0, 0.2, 1);
    z-index: 30;
    display: flex;
    flex-direction: column;
    box-shadow: -8px 0 32px rgba(0, 0, 0, 0.1);
    border-radius: 16px 0 0 16px;
  }

  .ec-history-panel.open {
    transform: translateX(0);
  }

  .ec-panel-header {
    padding: 20px;
    border-bottom: 1px solid rgba(230, 126, 34, 0.08);
    font-size: 15px;
    font-weight: 600;
    color: #333;
    font-family: 'Noto Sans SC', sans-serif;
  }

  .ec-history-content {
    flex: 1;
    overflow-y: auto;
    padding: 16px;
  }

  .ec-history-empty {
    text-align: center;
    padding: 40px 20px;
    color: rgba(0, 0, 0, 0.35);
    font-size: 13px;
    font-family: 'Noto Sans SC', sans-serif;
  }

  .ec-history-item {
    margin-bottom: 12px;
  }

  .ec-history-item.user .ec-history-bubble {
    background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
    color: #fff;
    margin-left: auto;
  }

  .ec-history-item.assistant .ec-history-bubble {
    background: rgba(240, 236, 228, 0.9);
    color: #333;
  }

  .ec-history-bubble {
    padding: 10px 14px;
    border-radius: 14px;
    font-size: 13px;
    line-height: 1.5;
    font-family: 'Noto Sans SC', sans-serif;
  }
`;
