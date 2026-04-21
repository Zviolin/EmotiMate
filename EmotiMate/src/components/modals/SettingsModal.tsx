'use client';

import { useState } from 'react';
import { LLMConfig, LogType } from '../../features/chat/types';
import { X, BookOpen, Settings, Loader2, Box } from 'lucide-react';
import { KnowledgeTab, ConfigTab, ManageTab, ModelTab, settingsModalStyles } from '../../features/chat/settings';

interface SettingsModalProps {
  onClose: () => void;
  apiBase: string;
  log: (msg: string, type?: LogType) => void;
  ragEnabled?: boolean;
  onRagEnabledChange?: (enabled: boolean) => void;
  configs: Record<string, LLMConfig>;
  activeConfig: string;
  onConfigSave: () => void;
  onConfigUse: (name: string) => void;
  onConfigDelete: () => void;
}

type TabType = 'knowledge' | 'config' | 'manage' | 'model';

const tabs: { id: TabType; label: string; icon: typeof BookOpen }[] = [
  { id: 'knowledge', label: '知识库', icon: BookOpen },
  { id: 'config', label: '配置', icon: Settings },
  { id: 'manage', label: '管理', icon: Loader2 },
  { id: 'model', label: '模型', icon: Box },
];

export function SettingsModal({
  onClose,
  apiBase,
  log,
  ragEnabled,
  onRagEnabledChange,
  configs,
  activeConfig,
  onConfigSave,
  onConfigUse,
  onConfigDelete,
}: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<TabType>('knowledge');

  return (
    <div className="settings-overlay" onClick={onClose}>
      <div className="settings-modal" onClick={(e) => e.stopPropagation()}>
        <style>{settingsModalStyles}</style>

        <div className="settings-sidebar">
          <div className="settings-title">
            <Settings size={20} />
            设置
          </div>

          <nav className="settings-nav">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <div
                  key={tab.id}
                  className={`settings-nav-item ${activeTab === tab.id ? 'active' : ''}`}
                  onClick={() => setActiveTab(tab.id)}
                >
                  <Icon size={18} />
                  {tab.label}
                </div>
              );
            })}
          </nav>

          <div className="settings-close">
            <button className="settings-close-btn" onClick={onClose}>
              <X size={16} />
              关闭
            </button>
          </div>
        </div>

        <div className="settings-content">
          {activeTab === 'knowledge' && (
            <KnowledgeTab
              apiBase={apiBase}
              log={log}
              ragEnabled={ragEnabled}
              onRagEnabledChange={onRagEnabledChange}
            />
          )}
          {activeTab === 'config' && (
            <ConfigTab
              apiBase={apiBase}
              log={log}
              onConfigSave={onConfigSave}
            />
          )}
          {activeTab === 'manage' && (
            <ManageTab
              configs={configs}
              activeConfig={activeConfig}
              onConfigUse={onConfigUse}
              onConfigDelete={onConfigDelete}
              apiBase={apiBase}
              log={log}
            />
          )}
          {activeTab === 'model' && (
            <ModelTab apiBase={apiBase} />
          )}
        </div>
      </div>
    </div>
  );
}