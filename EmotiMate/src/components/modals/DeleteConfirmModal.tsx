'use client';

import { Trash2 } from 'lucide-react';

interface DeleteConfirmModalProps {
  open: boolean;
  title?: string;
  message?: string;
  onConfirm: () => void;
  onCancel: () => void;
  isLoading?: boolean;
}

export function DeleteConfirmModal({
  open,
  title = '确认删除',
  message = '确定要删除吗？此操作无法撤销。',
  onConfirm,
  onCancel,
  isLoading = false,
}: DeleteConfirmModalProps) {
  if (!open) return null;

  return (
    <div className="delete-confirm-overlay" onClick={onCancel}>
      <div className="delete-confirm-modal" onClick={(e) => e.stopPropagation()}>
        <div className="delete-confirm-icon">
          <Trash2 size={28} />
        </div>
        <h3 className="delete-confirm-title">{title}</h3>
        <p className="delete-confirm-message">{message}</p>
        <div className="delete-confirm-actions">
          <button className="delete-confirm-btn cancel" onClick={onCancel} disabled={isLoading}>
            取消
          </button>
          <button className="delete-confirm-btn confirm" onClick={onConfirm} disabled={isLoading}>
            {isLoading ? '删除中...' : '删除'}
          </button>
        </div>
      </div>
      <style>{`
        .delete-confirm-overlay {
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
          animation: deleteConfirmFadeIn 0.2s ease;
        }

        @keyframes deleteConfirmFadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }

        .delete-confirm-modal {
          background: rgba(255, 255, 255, 0.98);
          backdrop-filter: blur(24px);
          border-radius: 20px;
          padding: 32px;
          width: 90%;
          max-width: 360px;
          text-align: center;
          box-shadow: 0 20px 60px rgba(0, 0, 0, 0.2);
          border: 1px solid rgba(230, 126, 34, 0.1);
          animation: deleteConfirmSlideIn 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
        }

        @keyframes deleteConfirmSlideIn {
          from {
            opacity: 0;
            transform: scale(0.9) translateY(20px);
          }
          to {
            opacity: 1;
            transform: scale(1) translateY(0);
          }
        }

        .delete-confirm-icon {
          width: 64px;
          height: 64px;
          border-radius: 50%;
          background: linear-gradient(135deg, rgba(229, 57, 53, 0.1) 0%, rgba(211, 47, 47, 0.1) 100%);
          display: flex;
          align-items: center;
          justify-content: center;
          margin: 0 auto 20px;
          color: #e53935;
        }

        .delete-confirm-title {
          font-size: 20px;
          font-weight: 600;
          color: #1a1a1a;
          margin: 0 0 12px;
          font-family: 'Noto Sans SC', sans-serif;
        }

        .delete-confirm-message {
          font-size: 14px;
          color: #666;
          margin: 0 0 28px;
          line-height: 1.6;
          font-family: 'Noto Sans SC', sans-serif;
        }

        .delete-confirm-actions {
          display: flex;
          gap: 12px;
        }

        .delete-confirm-btn {
          flex: 1;
          padding: 14px 20px;
          border-radius: 12px;
          font-size: 15px;
          font-weight: 500;
          cursor: pointer;
          transition: all 0.25s ease;
          border: none;
          font-family: 'Noto Sans SC', sans-serif;
        }

        .delete-confirm-btn.cancel {
          background: #f5f5f5;
          color: #666;
        }

        .delete-confirm-btn.cancel:hover {
          background: #eee;
          color: #333;
        }

        .delete-confirm-btn.confirm {
          background: linear-gradient(135deg, #e53935 0%, #c62828 100%);
          color: #fff;
          box-shadow: 0 4px 16px rgba(229, 57, 53, 0.3);
        }

        .delete-confirm-btn.confirm:hover {
          transform: translateY(-2px);
          box-shadow: 0 6px 20px rgba(229, 57, 53, 0.4);
        }

        .delete-confirm-btn.confirm:active {
          transform: translateY(0);
        }
      `}</style>
    </div>
  );
}
