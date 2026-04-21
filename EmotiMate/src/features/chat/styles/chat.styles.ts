export const chatStyles = `
  @import url('https://fonts.googleapis.com/css2?family=Ma+Shan+Zheng&family=Noto+Sans+SC:wght@300;400;500;600;700&display=swap');

  @keyframes titleFloat {
    0%, 100% { transform: translateY(0) scale(1); }
    50% { transform: translateY(-4px) scale(1.02); }
  }

  @keyframes sparkle {
    0%, 100% { opacity: 0.6; transform: scale(0.9); }
    50% { opacity: 1; transform: scale(1.1); }
  }

  .ds-chat-layout {
    width: 100%;
    height: 100%;
    display: flex;
    background: transparent;
    position: relative;
    overflow: hidden;
  }

  .ds-sidebar {
    width: 300px;
    min-width: 300px;
    height: 100%;
    background: rgba(255, 255, 255, 0.98);
    backdrop-filter: blur(24px);
    border-right: 1px solid rgba(230, 126, 34, 0.06);
    display: flex;
    flex-direction: column;
    z-index: 50;
    box-shadow: 6px 0 32px rgba(0, 0, 0, 0.08);
    flex-shrink: 0;
    transition: width 0.4s cubic-bezier(0.4, 0, 0.2, 1), min-width 0.4s cubic-bezier(0.4, 0, 0.2, 1), box-shadow 0.4s ease;
    overflow: hidden;
  }

  .ds-sidebar.collapsed {
    width: 0;
    min-width: 0;
    box-shadow: none;
  }

  .ds-sidebar-inner {
    width: 300px;
    min-width: 300px;
    height: 100%;
    overflow: hidden;
  }

  .ds-sidebar-toggle {
    position: fixed;
    left: 316px;
    top: 16px;
    width: 40px;
    height: 40px;
    background: rgba(255, 255, 255, 0.98);
    backdrop-filter: blur(16px);
    border: 1px solid rgba(230, 126, 34, 0.12);
    border-radius: 12px;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: 0 2px 16px rgba(0, 0, 0, 0.06);
    transition: left 0.4s cubic-bezier(0.4, 0, 0.2, 1), background 0.25s ease, transform 0.25s ease, box-shadow 0.25s ease;
    z-index: 100;
  }

  .ds-sidebar.collapsed ~ .ds-sidebar-toggle {
    left: 16px;
  }

  .ds-sidebar-toggle.active {
    background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
    border-color: transparent;
    box-shadow: 0 4px 20px rgba(230, 126, 34, 0.35);
  }

  .ds-sidebar-toggle.active svg {
    color: #fff;
  }

  .ds-sidebar-toggle:hover {
    background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
    border-color: transparent;
    box-shadow: 0 4px 20px rgba(230, 126, 34, 0.35);
    transform: scale(1.05);
  }

  .ds-sidebar-toggle:hover svg {
    color: #fff;
  }

  .ds-sidebar-toggle:active {
    transform: scale(0.98);
  }

  .ds-sidebar-toggle svg {
    color: #e67e22;
    transition: all 0.25s ease;
  }

  .ds-main {
    flex: 1;
    display: flex;
    flex-direction: column;
    height: 100%;
    overflow: hidden;
    position: relative;
  }

  .ds-messages {
    flex: 1;
    overflow-y: auto;
    padding: 24px;
    display: flex;
    flex-direction: column;
    gap: 24px;
  }

  .ds-welcome {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    padding: 60px;
    min-height: 400px;
  }

  .ds-welcome-title {
    font-family: 'Ma Shan Zheng', cursive;
    font-size: 42px;
    color: #e67e22;
    margin-bottom: 20px;
    letter-spacing: 2px;
  }

  .ds-welcome-emoji {
    font-size: 48px;
    margin-bottom: 16px;
    animation: titleFloat 3s ease-in-out infinite;
  }

  .ds-welcome-invite {
    font-size: 16px;
    color: #888;
    line-height: 1.8;
    max-width: 500px;
    padding: 24px 32px;
    background: rgba(255,255,255,0.7);
    border-radius: 16px;
    border: 1px dashed rgba(230,126,34,0.2);
  }

  .ds-message {
    display: flex;
    gap: 16px;
    max-width: 70%;
    animation: dsMessageIn 0.4s cubic-bezier(0.4, 0, 0.2, 1);
  }

  @keyframes dsMessageIn {
    from { opacity: 0; transform: translateY(12px); }
    to { opacity: 1; transform: translateY(0); }
  }

  .ds-message.user {
    align-self: flex-end;
    flex-direction: row-reverse;
    max-width: 40%;
  }

  .ds-message.assistant {
    align-self: flex-start;
    max-width: 70%;
  }

  .ds-avatar {
    width: 40px;
    height: 40px;
    border-radius: 12px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    font-size: 18px;
    font-weight: 600;
  }

  .ds-message.user .ds-avatar {
    background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
    color: #fff;
  }

  .ds-message.assistant .ds-avatar {
    background: rgba(255, 255, 255, 0.9);
    border: 1px solid rgba(230, 126, 34, 0.15);
    color: #e67e22;
  }

  .ds-bubble {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .ds-bubble-content {
    padding: 14px 18px;
    border-radius: 16px;
    font-size: 14px;
    line-height: 1.7;
    font-family: 'Noto Sans SC', sans-serif;
    max-width: 100%;
    word-wrap: break-word;
    overflow-wrap: break-word;
  }

  .ds-message.user .ds-bubble {
    align-items: flex-end;
  }

  .ds-message.assistant .ds-bubble {
    align-items: flex-start;
  }

  .ds-message.user .ds-bubble-content {
    background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
    color: #fff;
    border-bottom-right-radius: 6px;
  }

  .ds-message.assistant .ds-bubble-content {
    background: rgba(255, 255, 255, 0.95);
    color: #333;
    border-bottom-left-radius: 6px;
    box-shadow: 0 2px 12px rgba(0, 0, 0, 0.06);
  }

  .ds-bubble-time {
    font-size: 11px;
    color: rgba(0, 0, 0, 0.4);
    padding: 0 4px;
  }

  .ds-message.user .ds-bubble-time {
    text-align: right;
  }

  .ds-input-area {
    padding: 0 20px 20px;
    background: transparent;
  }

  .ds-input-container {
    max-width: 900px;
    width: 100%;
    margin: 0 auto;
    display: flex;
    gap: 12px;
    align-items: flex-end;
    background: rgba(255, 255, 255, 0.95);
    backdrop-filter: blur(20px);
    border: 1px solid rgba(230, 126, 34, 0.12);
    border-radius: 24px;
    padding: 8px 8px 8px 20px;
    box-shadow: 0 8px 32px rgba(0, 0, 0, 0.08);
    transition: all 0.3s ease;
    box-sizing: border-box;
  }

  .ds-textarea {
    flex: 1;
    border: none;
    background: transparent;
    font-size: 14px;
    font-family: 'Noto Sans SC', sans-serif;
    color: #333;
    resize: none;
    outline: none;
    min-height: 40px;
    max-height: 120px;
    padding: 8px 0;
    line-height: 1.5;
  }

  .ds-textarea::placeholder {
    color: rgba(0, 0, 0, 0.35);
  }

  .ds-actions {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  .ds-voice-btn {
    width: 44px;
    height: 44px;
    border-radius: 50%;
    background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
    border: none;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transition: all 0.25s ease;
    flex-shrink: 0;
    box-shadow: 0 4px 16px rgba(230, 126, 34, 0.3);
    color: #fff;
  }

  .ds-voice-btn:hover {
    transform: scale(1.05);
    box-shadow: 0 6px 20px rgba(230, 126, 34, 0.4);
  }

  .ds-voice-btn.recording {
    background: linear-gradient(135deg, #e74c3c 0%, #c0392b 100%);
    animation: dsPulse 1.5s ease-in-out infinite;
  }

  @keyframes dsPulse {
    0%, 100% { transform: scale(1); }
    50% { transform: scale(1.1); }
  }

  .ds-send-btn {
    width: 40px;
    height: 40px;
    border-radius: 50%;
    background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
    border: none;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transition: all 0.25s ease;
    flex-shrink: 0;
    box-shadow: 0 4px 16px rgba(230, 126, 34, 0.3);
    color: #fff;
  }

  .ds-send-btn:hover:not(:disabled) {
    transform: scale(1.05);
    box-shadow: 0 6px 20px rgba(230, 126, 34, 0.4);
  }

  .ds-send-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .ds-voice-overlay {
    position: absolute;
    bottom: 100%;
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 16px;
    padding-bottom: 16px;
    pointer-events: auto;
    cursor: pointer;
  }

  .ds-voice-bars {
    display: flex;
    align-items: flex-end;
    justify-content: center;
    gap: 4px;
    height: 60px;
  }

  .ds-voice-bar {
    width: 6px;
    background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
    border-radius: 3px;
    transition: height 0.1s ease;
  }

  .ds-voice-hint {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.7);
    background: rgba(0, 0, 0, 0.5);
    padding: 6px 12px;
    border-radius: 20px;
  }

  .ds-loading {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 14px 18px;
    background: rgba(255, 255, 255, 0.95);
    border-radius: 16px;
    box-shadow: 0 2px 12px rgba(0, 0, 0, 0.06);
  }

  .ds-loading-dots {
    display: flex;
    gap: 4px;
  }

  .ds-loading-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #e67e22;
    animation: dsLoadingBounce 1.4s ease-in-out infinite;
  }

  .ds-loading-dot:nth-child(1) { animation-delay: 0s; }
  .ds-loading-dot:nth-child(2) { animation-delay: 0.2s; }
  .ds-loading-dot:nth-child(3) { animation-delay: 0.4s; }

  @keyframes dsLoadingBounce {
    0%, 80%, 100% { transform: scale(0.8); opacity: 0.5; }
    40% { transform: scale(1); opacity: 1; }
  }

  .ds-config-btn {
    position: fixed;
    right: 24px;
    bottom: 24px;
    width: 48px;
    height: 48px;
    border-radius: 14px;
    background: rgba(255, 255, 255, 0.95);
    backdrop-filter: blur(16px);
    border: 1px solid rgba(230, 126, 34, 0.12);
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: 0 4px 20px rgba(230, 126, 34, 0.15);
    transition: all 0.3s ease;
    z-index: 100;
  }

  .ds-config-btn:hover {
    transform: scale(1.05);
    background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
    border-color: transparent;
    box-shadow: 0 8px 24px rgba(230, 126, 34, 0.35);
  }

  .ds-config-btn:hover svg {
    color: #fff;
  }

  .ds-config-btn svg {
    color: #e67e22;
    transition: all 0.3s ease;
  }

  .ds-voice-btn:disabled,
  .ds-send-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
    transform: none;
  }
`;
