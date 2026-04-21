export const settingsModalStyles = `
  .settings-overlay {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background: rgba(0, 0, 0, 0.5);
    backdrop-filter: blur(8px);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 1000;
    animation: settingsFadeIn 0.2s ease-out forwards;
  }

  @keyframes settingsFadeIn {
    from { opacity: 0; }
    to { opacity: 1; }
  }

  .settings-modal {
    width: 90%;
    max-width: 900px;
    height: 85vh;
    max-height: 700px;
    background: #fff;
    border-radius: 20px;
    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.2);
    display: flex;
    overflow: hidden;
    animation: settingsSlideIn 0.25s cubic-bezier(0.4, 0, 0.2, 1) forwards;
  }

  @keyframes settingsSlideIn {
    from {
      transform: scale(0.95) translateY(10px);
      opacity: 0;
    }
    to {
      transform: scale(1) translateY(0);
      opacity: 1;
    }
  }

  .settings-sidebar {
    width: 200px;
    background: linear-gradient(180deg, #fafafa 0%, #f5f5f5 100%);
    border-right: 1px solid #eee;
    padding: 24px 0;
    display: flex;
    flex-direction: column;
  }

  .settings-title {
    font-family: 'Ma Shan Zheng', cursive;
    font-size: 22px;
    color: #e67e22;
    padding: 0 24px 20px;
    border-bottom: 2px dashed rgba(230, 126, 34, 0.2);
    margin-bottom: 16px;
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .settings-nav {
    flex: 1;
    padding: 0 12px;
  }

  .settings-nav-item {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 14px 16px;
    border-radius: 12px;
    cursor: pointer;
    color: #666;
    font-size: 15px;
    transition: all 0.2s ease;
    margin-bottom: 4px;
  }

  .settings-nav-item:hover {
    background: rgba(230, 126, 34, 0.08);
    color: #e67e22;
  }

  .settings-nav-item.active {
    background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
    color: #fff;
    box-shadow: 0 4px 12px rgba(230, 126, 34, 0.3);
  }

  .settings-close {
    padding: 16px 24px;
    border-top: 1px solid #eee;
  }

  .settings-close-btn {
    width: 100%;
    padding: 12px;
    border: 1px solid #ddd;
    background: #fff;
    border-radius: 10px;
    cursor: pointer;
    font-size: 14px;
    color: #666;
    transition: all 0.2s;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
  }

  .settings-close-btn:hover {
    border-color: #e67e22;
    color: #e67e22;
  }

  .settings-content {
    flex: 1;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }

  .settings-header {
    padding: 20px 28px;
    border-bottom: 1px solid #eee;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .settings-header-title {
    font-size: 18px;
    font-weight: 600;
    color: #333;
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .settings-body {
    flex: 1;
    overflow-y: auto;
    padding: 24px 28px;
  }

  .settings-body::-webkit-scrollbar {
    width: 6px;
  }

  .settings-body::-webkit-scrollbar-track {
    background: transparent;
  }

  .settings-body::-webkit-scrollbar-thumb {
    background: rgba(230, 126, 34, 0.2);
    border-radius: 3px;
  }

  .kb-toggle {
    display: flex;
    align-items: center;
    gap: 12px;
    cursor: pointer;
    padding: 12px 16px;
    background: #f9f9f9;
    border-radius: 10px;
    margin-bottom: 20px;
  }

  .kb-toggle input {
    width: 18px;
    height: 18px;
    accent-color: #e67e22;
  }

  .kb-toggle-slider {
    width: 44px;
    height: 24px;
    background: #ddd;
    border-radius: 12px;
    position: relative;
    transition: background 0.3s;
  }

  .kb-toggle input:checked + .kb-toggle-slider {
    background: #e67e22;
  }

  .kb-toggle-slider::after {
    content: '';
    position: absolute;
    width: 20px;
    height: 20px;
    background: #fff;
    border-radius: 50%;
    top: 2px;
    left: 2px;
    transition: transform 0.3s;
  }

  .kb-toggle input:checked + .kb-toggle-slider::after {
    transform: translateX(20px);
  }

  .kb-toggle-label {
    font-size: 14px;
    color: #333;
    font-weight: 500;
  }

  .kb-stats-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 12px;
    margin-bottom: 20px;
  }

  .kb-stat-card {
    background: #f9f9f9;
    border-radius: 12px;
    padding: 16px;
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .kb-stat-icon {
    width: 36px;
    height: 36px;
    background: rgba(230, 126, 34, 0.1);
    border-radius: 10px;
    display: flex;
    align-items: center;
    justify-content: center;
    color: #e67e22;
  }

  .kb-stat-icon.active {
    background: rgba(16, 185, 129, 0.1);
    color: #10b981;
  }

  .kb-stat-value {
    font-size: 20px;
    font-weight: 600;
    color: #333;
  }

  .kb-stat-label {
    font-size: 12px;
    color: #888;
  }

  .kb-rebuild-btn {
    width: 100%;
    padding: 14px;
    background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
    color: #fff;
    border: none;
    border-radius: 12px;
    cursor: pointer;
    font-size: 15px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    transition: all 0.3s;
    margin-bottom: 20px;
  }

  .kb-rebuild-btn:hover {
    transform: translateY(-2px);
    box-shadow: 0 6px 20px rgba(230, 126, 34, 0.3);
  }

  .kb-rebuild-btn:disabled {
    opacity: 0.6;
    cursor: not-allowed;
    transform: none;
  }

  .kb-search {
    display: flex;
    gap: 12px;
    margin-bottom: 16px;
  }

  .kb-search-input {
    flex: 1;
    padding: 10px 16px;
    border: 1px solid #ddd;
    border-radius: 10px;
    font-size: 14px;
    outline: none;
    transition: border-color 0.2s;
  }

  .kb-search-input:focus {
    border-color: #e67e22;
  }

  .kb-file-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .kb-file-item {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 14px 16px;
    background: #f9f9f9;
    border-radius: 10px;
    cursor: pointer;
    transition: all 0.2s;
  }

  .kb-file-item:hover {
    background: #f0f0f0;
  }

  .kb-file-item.selected {
    background: rgba(230, 126, 34, 0.1);
    border: 1px solid rgba(230, 126, 34, 0.3);
  }

  .kb-file-icon {
    width: 40px;
    height: 40px;
    background: rgba(230, 126, 34, 0.1);
    border-radius: 10px;
    display: flex;
    align-items: center;
    justify-content: center;
    color: #e67e22;
  }

  .kb-file-info {
    flex: 1;
    min-width: 0;
  }

  .kb-file-name {
    font-size: 14px;
    font-weight: 500;
    color: #333;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .kb-file-size {
    font-size: 12px;
    color: #888;
  }

  .kb-file-delete {
    padding: 8px;
    background: transparent;
    border: none;
    border-radius: 8px;
    cursor: pointer;
    color: #999;
    transition: all 0.2s;
  }

  .kb-file-delete:hover {
    background: rgba(231, 76, 60, 0.1);
    color: #e74c3c;
  }

  .kb-upload-area {
    border: 2px dashed rgba(230, 126, 34, 0.3);
    border-radius: 12px;
    padding: 32px;
    text-align: center;
    cursor: pointer;
    transition: all 0.2s;
    margin-bottom: 16px;
  }

  .kb-upload-area:hover {
    border-color: #e67e22;
    background: rgba(230, 126, 34, 0.05);
  }

  .kb-upload-area.dragover {
    border-color: #e67e22;
    background: rgba(230, 126, 34, 0.1);
  }

  .kb-upload-icon {
    width: 48px;
    height: 48px;
    background: rgba(230, 126, 34, 0.1);
    border-radius: 12px;
    display: flex;
    align-items: center;
    justify-content: center;
    color: #e67e22;
    margin: 0 auto 12px;
  }

  .kb-upload-text {
    font-size: 14px;
    color: #666;
    margin-bottom: 4px;
  }

  .kb-upload-hint {
    font-size: 12px;
    color: #999;
  }

  .kb-empty {
    text-align: center;
    padding: 40px;
    color: #999;
  }

  .kb-empty-icon {
    width: 64px;
    height: 64px;
    background: #f5f5f5;
    border-radius: 16px;
    display: flex;
    align-items: center;
    justify-content: center;
    color: #ccc;
    margin: 0 auto 16px;
  }

  .kb-empty-text {
    font-size: 14px;
    color: #888;
  }

  .config-form {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .config-form-row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 16px;
  }

  .config-form-group {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .config-form-label {
    font-size: 13px;
    font-weight: 500;
    color: #555;
  }

  .config-form-input {
    padding: 10px 14px;
    border: 1px solid #ddd;
    border-radius: 10px;
    font-size: 14px;
    outline: none;
    transition: border-color 0.2s;
  }

  .config-form-input:focus {
    border-color: #e67e22;
  }

  .config-form-select {
    padding: 10px 14px;
    border: 1px solid #ddd;
    border-radius: 10px;
    font-size: 14px;
    outline: none;
    background: #fff;
    cursor: pointer;
  }

  .config-form-actions {
    display: flex;
    gap: 12px;
    margin-top: 8px;
  }

  .config-test-btn {
    flex: 1;
    padding: 12px;
    border: 1px solid #e67e22;
    background: #fff;
    color: #e67e22;
    border-radius: 10px;
    cursor: pointer;
    font-size: 14px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    transition: all 0.2s;
  }

  .config-test-btn:hover {
    background: rgba(230, 126, 34, 0.05);
  }

  .config-test-btn:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  .config-save-btn {
    flex: 1;
    padding: 12px;
    border: none;
    background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
    color: #fff;
    border-radius: 10px;
    cursor: pointer;
    font-size: 14px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    transition: all 0.2s;
  }

  .config-save-btn:hover {
    transform: translateY(-1px);
    box-shadow: 0 4px 12px rgba(230, 126, 34, 0.3);
  }

  .config-save-btn:disabled {
    opacity: 0.6;
    cursor: not-allowed;
    transform: none;
  }

  .config-status {
    padding: 12px 16px;
    border-radius: 10px;
    font-size: 14px;
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .config-status.success {
    background: rgba(16, 185, 129, 0.1);
    color: #10b981;
  }

  .config-status.error {
    background: rgba(231, 76, 60, 0.1);
    color: #e74c3c;
  }

  .config-status.testing {
    background: rgba(230, 126, 34, 0.1);
    color: #e67e22;
  }

  .manage-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .manage-item {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 14px 16px;
    background: #f9f9f9;
    border-radius: 10px;
  }

  .manage-item.active {
    background: rgba(230, 126, 34, 0.1);
    border: 1px solid rgba(230, 126, 34, 0.3);
  }

  .manage-item-info {
    flex: 1;
  }

  .manage-item-name {
    font-size: 14px;
    font-weight: 500;
    color: #333;
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .manage-item-badge {
    font-size: 11px;
    padding: 2px 8px;
    background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
    color: #fff;
    border-radius: 20px;
  }

  .manage-item-model {
    font-size: 12px;
    color: #888;
  }

  .manage-item-actions {
    display: flex;
    gap: 8px;
  }

  .manage-btn {
    padding: 8px 12px;
    border: none;
    border-radius: 8px;
    cursor: pointer;
    font-size: 13px;
    display: flex;
    align-items: center;
    gap: 6px;
    transition: all 0.2s;
  }

  .manage-btn.use {
    background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
    color: #fff;
  }

  .manage-btn.use:hover {
    transform: translateY(-1px);
    box-shadow: 0 4px 12px rgba(230, 126, 34, 0.3);
  }

  .manage-btn.delete {
    background: transparent;
    border: 1px solid #ddd;
    color: #666;
  }

  .manage-btn.delete:hover {
    border-color: #e74c3c;
    color: #e74c3c;
    background: rgba(231, 76, 60, 0.05);
  }

  .manage-empty {
    text-align: center;
    padding: 40px;
    color: #999;
  }
`;
