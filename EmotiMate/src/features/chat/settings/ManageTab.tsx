'use client';

import { LLMConfig, LogType } from '../types';
import { Loader2, Check, Trash2 } from 'lucide-react';

interface ManageTabProps {
  configs: Record<string, LLMConfig>;
  activeConfig: string;
  onConfigUse: (name: string) => void;
  onConfigDelete: () => void;
  apiBase: string;
  log: (msg: string, type?: LogType) => void;
}

export function ManageTab({
  configs,
  activeConfig,
  onConfigUse,
  onConfigDelete,
  apiBase,
  log,
}: ManageTabProps) {
  const handleDeleteConfig = async (name: string) => {
    if (!confirm(`确定要删除配置 "${name}" 吗？`)) return;

    try {
      const res = await fetch(`${apiBase}/api/llm/configs/delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();

      if (data.success) {
        log(`配置已删除: ${name}`, 'success');
        onConfigDelete();
      } else {
        log(`删除失败: ${data.error}`, 'error');
      }
    } catch (err) {
      log(`删除失败: ${err}`, 'error');
    }
  };

  const configList = Object.entries(configs);

  return (
    <>
      <div className="settings-header">
        <h3 className="settings-header-title">
          <Loader2 size={20} />
          管理配置
        </h3>
      </div>

      <div className="settings-body">
        {configList.length === 0 ? (
          <div className="manage-empty">
            <p>暂无配置，请先创建配置</p>
          </div>
        ) : (
          <div className="manage-list">
            {configList.map(([name, config]) => (
              <div
                key={name}
                className={`manage-item ${activeConfig === name ? 'active' : ''}`}
              >
                <div className="manage-item-info">
                  <div className="manage-item-name">
                    {name}
                    {activeConfig === name && (
                      <span className="manage-item-badge">使用中</span>
                    )}
                  </div>
                  <div className="manage-item-model">{config.model}</div>
                </div>
                <div className="manage-item-actions">
                  {activeConfig !== name && (
                    <button
                      className="manage-btn use"
                      onClick={() => onConfigUse(name)}
                    >
                      <Check size={14} />
                      使用
                    </button>
                  )}
                  <button
                    className="manage-btn delete"
                    onClick={() => handleDeleteConfig(name)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
