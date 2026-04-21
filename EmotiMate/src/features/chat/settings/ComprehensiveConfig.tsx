'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  Save,
  RefreshCw,
  Trash2,
  Play,
  Plus,
  Check,
  AlertCircle,
  Settings,
  Server,
  Cpu,
  Mic,
  Eye,
  BookOpen,
  Database,
  Download,
  Upload,
  Clock,
  Zap
} from 'lucide-react';

interface LLMConfig {
  name: string;
  api_key: string;
  base_url: string;
  model: string;
  temperature: number;
  max_tokens: number;
  timeout?: number;
  is_active?: boolean;
}

interface TTSConfig {
  name: string;
  voice: string;
  rate: string;
  pitch: string;
  volume: string;
  emotion: string;
  output_dir: string;
  is_active?: boolean;
}

interface ServerConfig {
  host: string;
  port: number;
  debug: boolean;
  fdm_api: {
    base_url: string;
    audio2expression_endpoint: string;
    timeout: number;
  };
  security: {
    enable_input_validation: boolean;
    mask_sensitive_logs: boolean;
    max_text_length: number;
  };
  temporary_files: {
    cleanup_interval: number;
    max_age_seconds: number;
  };
}

interface RAGConfig {
  enabled: boolean;
  similarity_threshold: number;
  max_retrieved_chunks: number;
  chunk_size: number;
  chunk_overlap: number;
  sources: any[];
}

interface BackupInfo {
  name: string;
  created_at: string;
  size: number;
}

interface ConfigTabProps {
  apiBase: string;
  onClose: () => void;
}

type ActiveTab = 'server' | 'llm' | 'tts' | 'vision' | 'rag' | 'backup';

export function ComprehensiveConfig({ apiBase, onClose }: ConfigTabProps) {
  const [activeTab, setActiveTab] = useState<ActiveTab>('llm');
  const [isLoading, setIsLoading] = useState(false);

  // LLM State
  const [llmConfigs, setLlmConfigs] = useState<LLMConfig[]>([]);
  const [llmActiveConfig, setLlmActiveConfig] = useState<string>('');
  const [llmSupportedModels, setLlmSupportedModels] = useState<[string, string][]>([]);
  const [isAddingLLM, setIsAddingLLM] = useState(false);
  const [editingLLM, setEditingLLM] = useState<LLMConfig | null>(null);

  // TTS State
  const [ttsConfigs, setTtsConfigs] = useState<TTSConfig[]>([]);
  const [ttsActiveConfig, setTtsActiveConfig] = useState<string>('');
  const [ttsVoices, setTtsVoices] = useState<string[]>([]);
  const [ttsEmotions, setTtsEmotions] = useState<any>({});
  const [isAddingTTS, setIsAddingTTS] = useState(false);

  // Server State
  const [serverConfig, setServerConfig] = useState<ServerConfig | null>(null);
  const [serverChanges, setServerChanges] = useState(false);

  // RAG State
  const [ragConfig, setRagConfig] = useState<RAGConfig | null>(null);
  const [ragFiles, setRagFiles] = useState<any[]>([]);
  const [ragChanges, setRagChanges] = useState(false);

  // Backup State
  const [backups, setBackups] = useState<BackupInfo[]>([]);

  // Notification State
  const [notification, setNotification] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  const showNotification = useCallback((type: 'success' | 'error' | 'info', message: string) => {
    setNotification({ type, message });
    setTimeout(() => setNotification(null), 3000);
  }, []);

  // Load all configs
  const loadConfigs = useCallback(async () => {
    setIsLoading(true);
    try {
      // Load LLM
      const llmRes = await fetch(`${apiBase}/api/config/llm`);
      if (llmRes.ok) {
        const llmData = await llmRes.json();
        if (llmData.success) {
          setLlmConfigs(llmData.configs || []);
          setLlmActiveConfig(llmData.active_config || '');
          setLlmSupportedModels(llmData.supported_models || []);
        }
      }

      // Load TTS
      const ttsRes = await fetch(`${apiBase}/api/config/tts`);
      if (ttsRes.ok) {
        const ttsData = await ttsRes.json();
        if (ttsData.success) {
          setTtsConfigs(ttsData.configs || []);
          setTtsActiveConfig(ttsData.active_config || '');
          setTtsVoices(ttsData.available_voices || []);
          setTtsEmotions(ttsData.emotion_presets || {});
        }
      }

      // Load Server
      const serverRes = await fetch(`${apiBase}/api/config/server`);
      if (serverRes.ok) {
        const serverData = await serverRes.json();
        if (serverData.success) {
          setServerConfig(serverData.config);
        }
      }

      // Load RAG
      const ragRes = await fetch(`${apiBase}/api/config/rag`);
      if (ragRes.ok) {
        const ragData = await ragRes.json();
        if (ragData.success) {
          setRagConfig(ragData.config);
          setRagFiles(ragData.files || []);
        }
      }

      // Load Backups
      const backupRes = await fetch(`${apiBase}/api/config/backups`);
      if (backupRes.ok) {
        const backupData = await backupRes.json();
        if (backupData.success) {
          setBackups(backupData.backups || []);
        }
      }
    } catch (err) {
      showNotification('error', '加载配置失败');
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  }, [apiBase, showNotification]);

  useEffect(() => {
    loadConfigs();
  }, [loadConfigs]);

  // LLM Handlers
  const handleSetActiveLLM = async (name: string) => {
    try {
      const res = await fetch(`${apiBase}/api/config/llm/active`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (data.success) {
        setLlmActiveConfig(name);
        showNotification('success', `已切换到配置: ${name}`);
      } else {
        showNotification('error', data.error || '切换配置失败');
      }
    } catch (err) {
      showNotification('error', '切换配置失败');
    }
  };

  const handleAddLLM = async (config: LLMConfig) => {
    try {
      const res = await fetch(`${apiBase}/api/config/llm/add`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config),
      });
      const data = await res.json();
      if (data.success) {
        showNotification('success', '配置已添加');
        await loadConfigs();
        setIsAddingLLM(false);
      } else {
        showNotification('error', data.error || '添加配置失败');
      }
    } catch (err) {
      showNotification('error', '添加配置失败');
    }
  };

  const handleDeleteLLM = async (name: string) => {
    if (!confirm(`确定要删除配置 "${name}" 吗？`)) return;
    try {
      const res = await fetch(`${apiBase}/api/config/llm/delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (data.success) {
        showNotification('success', '配置已删除');
        await loadConfigs();
      } else {
        showNotification('error', data.error || '删除配置失败');
      }
    } catch (err) {
      showNotification('error', '删除配置失败');
    }
  };

  // TTS Handlers
  const handleSetActiveTTS = async (name: string) => {
    try {
      const res = await fetch(`${apiBase}/api/config/tts/active`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (data.success) {
        setTtsActiveConfig(name);
        showNotification('success', `已切换到配置: ${name}`);
      } else {
        showNotification('error', data.error || '切换配置失败');
      }
    } catch (err) {
      showNotification('error', '切换配置失败');
    }
  };

  const handleAddTTS = async (config: TTSConfig) => {
    try {
      const res = await fetch(`${apiBase}/api/config/tts/add`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config),
      });
      const data = await res.json();
      if (data.success) {
        showNotification('success', '配置已添加');
        await loadConfigs();
        setIsAddingTTS(false);
      } else {
        showNotification('error', data.error || '添加配置失败');
      }
    } catch (err) {
      showNotification('error', '添加配置失败');
    }
  };

  const handleDeleteTTS = async (name: string) => {
    if (!confirm(`确定要删除配置 "${name}" 吗？`)) return;
    try {
      const res = await fetch(`${apiBase}/api/config/tts/delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (data.success) {
        showNotification('success', '配置已删除');
        await loadConfigs();
      } else {
        showNotification('error', data.error || '删除配置失败');
      }
    } catch (err) {
      showNotification('error', '删除配置失败');
    }
  };

  // Server Handlers
  const handleSaveServerConfig = async () => {
    if (!serverConfig) return;
    try {
      const res = await fetch(`${apiBase}/api/config/server/update`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config: serverConfig }),
      });
      const data = await res.json();
      if (data.success) {
        showNotification('success', '服务器配置已保存');
        setServerChanges(false);
      } else {
        showNotification('error', data.error || '保存配置失败');
      }
    } catch (err) {
      showNotification('error', '保存配置失败');
    }
  };

  // RAG Handlers
  const handleSaveRAGConfig = async () => {
    if (!ragConfig) return;
    try {
      const res = await fetch(`${apiBase}/api/config/rag/update`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config: ragConfig }),
      });
      const data = await res.json();
      if (data.success) {
        showNotification('success', 'RAG配置已保存');
        setRagChanges(false);
      } else {
        showNotification('error', data.error || '保存配置失败');
      }
    } catch (err) {
      showNotification('error', '保存配置失败');
    }
  };

  const handleDeleteRAGFile = async (filename: string) => {
    if (!confirm(`确定要删除文件 "${filename}" 吗？`)) return;
    try {
      const res = await fetch(`${apiBase}/api/config/rag/file/delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename }),
      });
      const data = await res.json();
      if (data.success) {
        showNotification('success', '文件已删除');
        await loadConfigs();
      } else {
        showNotification('error', data.error || '删除文件失败');
      }
    } catch (err) {
      showNotification('error', '删除文件失败');
    }
  };

  const handleUploadRAGFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const formData = new FormData();
    formData.append('file', file);

    try {
      const res = await fetch(`${apiBase}/api/config/rag/file/upload`, {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (data.success) {
        showNotification('success', '文件上传成功');
        await loadConfigs();
      } else {
        showNotification('error', data.error || '上传文件失败');
      }
    } catch (err) {
      showNotification('error', '上传文件失败');
    }
    event.target.value = '';
  };

  // Backup Handlers
  const handleCreateBackup = async () => {
    try {
      const res = await fetch(`${apiBase}/api/config/backup/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json();
      if (data.success) {
        showNotification('success', '备份已创建');
        await loadConfigs();
      } else {
        showNotification('error', data.error || '创建备份失败');
      }
    } catch (err) {
      showNotification('error', '创建备份失败');
    }
  };

  const handleRestoreBackup = async (backupName: string) => {
    if (!confirm(`确定要从备份 "${backupName}" 恢复配置吗？`)) return;
    try {
      const res = await fetch(`${apiBase}/api/config/backup/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ backup_name: backupName }),
      });
      const data = await res.json();
      if (data.success) {
        showNotification('success', '配置已恢复');
        await loadConfigs();
      } else {
        showNotification('error', data.error || '恢复备份失败');
      }
    } catch (err) {
      showNotification('error', '恢复备份失败');
    }
  };

  const handleDeleteBackup = async (backupName: string) => {
    if (!confirm(`确定要删除备份 "${backupName}" 吗？`)) return;
    try {
      const res = await fetch(`${apiBase}/api/config/backup/delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ backup_name: backupName }),
      });
      const data = await res.json();
      if (data.success) {
        showNotification('success', '备份已删除');
        await loadConfigs();
      } else {
        showNotification('error', data.error || '删除备份失败');
      }
    } catch (err) {
      showNotification('error', '删除备份失败');
    }
  };

  const renderServerTab = () => {
    if (!serverConfig) return <div className="text-center py-8 text-gray-500">加载中...</div>;
    return (
      <div className="space-y-6">
        <div className="settings-header">
          <h3 className="settings-header-title">
            <Server size={20} />
            服务器配置
          </h3>
          {serverChanges && (
            <button className="text-sm text-amber-600 hover:text-amber-800" onClick={() => loadConfigs()}>
              取消更改
            </button>
          )}
        </div>
        <div className="settings-body space-y-6">
          <div className="settings-modal-section">
            <h4 className="text-sm font-semibold text-gray-700 mb-4">基础设置</h4>
            <div className="space-y-4">
              <div className="settings-form-group">
                <label className="settings-form-label">主机地址</label>
                <input
                  type="text"
                  className="settings-form-input"
                  value={serverConfig.host}
                  onChange={(e) => {
                    setServerConfig({ ...serverConfig, host: e.target.value });
                    setServerChanges(true);
                  }}
                />
              </div>
              <div className="settings-form-group">
                <label className="settings-form-label">端口</label>
                <input
                  type="number"
                  className="settings-form-input"
                  value={serverConfig.port}
                  onChange={(e) => {
                    setServerConfig({ ...serverConfig, port: parseInt(e.target.value) });
                    setServerChanges(true);
                  }}
                />
              </div>
              <div className="settings-option">
                <label className="settings-option-label">
                  <input
                    type="checkbox"
                    checked={serverConfig.debug}
                    onChange={(e) => {
                      setServerConfig({ ...serverConfig, debug: e.target.checked });
                      setServerChanges(true);
                    }}
                  />
                  调试模式
                </label>
              </div>
            </div>
          </div>
          <div className="settings-modal-section">
            <h4 className="text-sm font-semibold text-gray-700 mb-4">FDM API</h4>
            <div className="space-y-4">
              <div className="settings-form-group">
                <label className="settings-form-label">Base URL</label>
                <input
                  type="text"
                  className="settings-form-input"
                  value={serverConfig.fdm_api.base_url}
                  onChange={(e) => {
                    setServerConfig({
                      ...serverConfig,
                      fdm_api: { ...serverConfig.fdm_api, base_url: e.target.value }
                    });
                    setServerChanges(true);
                  }}
                />
              </div>
              <div className="settings-form-group">
                <label className="settings-form-label">超时时间 (秒)</label>
                <input
                  type="number"
                  className="settings-form-input"
                  value={serverConfig.fdm_api.timeout}
                  onChange={(e) => {
                    setServerConfig({
                      ...serverConfig,
                      fdm_api: { ...serverConfig.fdm_api, timeout: parseInt(e.target.value) }
                    });
                    setServerChanges(true);
                  }}
                />
              </div>
            </div>
          </div>
          <div className="settings-modal-section">
            <h4 className="text-sm font-semibold text-gray-700 mb-4">安全设置</h4>
            <div className="space-y-2">
              <div className="settings-option">
                <label className="settings-option-label">
                  <input
                    type="checkbox"
                    checked={serverConfig.security.enable_input_validation}
                    onChange={(e) => {
                      setServerConfig({
                        ...serverConfig,
                        security: { ...serverConfig.security, enable_input_validation: e.target.checked }
                      });
                      setServerChanges(true);
                    }}
                  />
                  启用输入验证
                </label>
              </div>
              <div className="settings-option">
                <label className="settings-option-label">
                  <input
                    type="checkbox"
                    checked={serverConfig.security.mask_sensitive_logs}
                    onChange={(e) => {
                      setServerConfig({
                        ...serverConfig,
                        security: { ...serverConfig.security, mask_sensitive_logs: e.target.checked }
                      });
                      setServerChanges(true);
                    }}
                  />
                  隐藏敏感日志
                </label>
              </div>
              <div className="settings-form-group">
                <label className="settings-form-label">最大文本长度</label>
                <input
                  type="number"
                  className="settings-form-input"
                  value={serverConfig.security.max_text_length}
                  onChange={(e) => {
                    setServerConfig({
                      ...serverConfig,
                      security: { ...serverConfig.security, max_text_length: parseInt(e.target.value) }
                    });
                    setServerChanges(true);
                  }}
                />
              </div>
            </div>
          </div>
          {serverChanges && (
            <div className="flex justify-end">
              <button
                className="px-4 py-2 bg-gradient-to-r from-amber-500 to-orange-500 text-white rounded-lg hover:opacity-90 transition flex items-center gap-2"
                onClick={handleSaveServerConfig}
              >
                <Save size={16} />
                保存配置
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderLLMTab = () => {
    if (isAddingLLM) {
      return (
        <div className="space-y-6">
          <div className="settings-header">
            <h3 className="settings-header-title">
              <Cpu size={20} />
              添加 LLM 配置
            </h3>
            <button className="text-sm text-gray-500 hover:text-gray-700" onClick={() => setIsAddingLLM(false)}>
              返回
            </button>
          </div>
          <LLMConfigForm
            apiBase={apiBase}
            supportedModels={llmSupportedModels}
            onSubmit={handleAddLLM}
            onCancel={() => setIsAddingLLM(false)}
          />
        </div>
      );
    }
    if (editingLLM) {
      return (
        <div className="space-y-6">
          <div className="settings-header">
            <h3 className="settings-header-title">
              <Cpu size={20} />
              编辑 LLM 配置
            </h3>
            <button className="text-sm text-gray-500 hover:text-gray-700" onClick={() => setEditingLLM(null)}>
              返回
            </button>
          </div>
          <LLMConfigForm
            apiBase={apiBase}
            supportedModels={llmSupportedModels}
            initialConfig={editingLLM}
            onSubmit={async (config) => {
              try {
                const res = await fetch(`${apiBase}/api/config/llm/update`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(config),
                });
                const data = await res.json();
                if (data.success) {
                  showNotification('success', '配置已更新');
                  await loadConfigs();
                  setEditingLLM(null);
                } else {
                  showNotification('error', data.error || '更新配置失败');
                }
              } catch (err) {
                showNotification('error', '更新配置失败');
              }
            }}
            onCancel={() => setEditingLLM(null)}
          />
        </div>
      );
    }
    return (
      <div className="space-y-6">
        <div className="settings-header flex justify-between items-center">
          <h3 className="settings-header-title">
            <Cpu size={20} />
            LLM 配置
          </h3>
          <button
            className="px-4 py-2 bg-gradient-to-r from-amber-500 to-orange-500 text-white rounded-lg hover:opacity-90 transition flex items-center gap-2 text-sm"
            onClick={() => setIsAddingLLM(true)}
          >
            <Plus size={16} />
            添加配置
          </button>
        </div>
        <div className="settings-body space-y-4">
          {llmConfigs.length === 0 ? (
            <div className="text-center py-8 text-gray-500">暂无配置</div>
          ) : (
            <div className="space-y-3">
              {llmConfigs.map((config) => (
                <div
                  key={config.name}
                  className={`p-4 rounded-xl border transition ${config.is_active ? 'border-amber-500 bg-amber-50' : 'border-gray-200 bg-white'}`}
                >
                  <div className="flex justify-between items-start">
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-gray-800">{config.name}</span>
                        {config.is_active && <span className="text-xs bg-amber-500 text-white px-2 py-1 rounded-full">当前</span>}
                      </div>
                      <div className="text-sm text-gray-500 mt-1">
                        {config.model} · {config.base_url}
                      </div>
                      <div className="text-xs text-gray-400 mt-1">
                        Temperature: {config.temperature} · Max Tokens: {config.max_tokens}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      {!config.is_active && (
                        <button
                          className="p-2 text-green-600 hover:bg-green-50 rounded-lg transition"
                          onClick={() => handleSetActiveLLM(config.name)}
                          title="设为当前"
                        >
                          <Check size={16} />
                        </button>
                      )}
                      <button
                        className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition"
                        onClick={() => setEditingLLM(config)}
                        title="编辑"
                      >
                        <Settings size={16} />
                      </button>
                      <button
                        className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition"
                        onClick={() => handleDeleteLLM(config.name)}
                        title="删除"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderTTSTab = () => {
    if (isAddingTTS) {
      return (
        <div className="space-y-6">
          <div className="settings-header">
            <h3 className="settings-header-title">
              <Mic size={20} />
              添加 TTS 配置
            </h3>
            <button className="text-sm text-gray-500 hover:text-gray-700" onClick={() => setIsAddingTTS(false)}>
              返回
            </button>
          </div>
          <TTSConfigForm
            apiBase={apiBase}
            voices={ttsVoices}
            emotions={ttsEmotions}
            onSubmit={handleAddTTS}
            onCancel={() => setIsAddingTTS(false)}
          />
        </div>
      );
    }
    return (
      <div className="space-y-6">
        <div className="settings-header flex justify-between items-center">
          <h3 className="settings-header-title">
            <Mic size={20} />
            TTS 配置
          </h3>
          <button
            className="px-4 py-2 bg-gradient-to-r from-amber-500 to-orange-500 text-white rounded-lg hover:opacity-90 transition flex items-center gap-2 text-sm"
            onClick={() => setIsAddingTTS(true)}
          >
            <Plus size={16} />
            添加配置
          </button>
        </div>
        <div className="settings-body space-y-4">
          {ttsConfigs.length === 0 ? (
            <div className="text-center py-8 text-gray-500">暂无配置</div>
          ) : (
            <div className="space-y-3">
              {ttsConfigs.map((config) => (
                <div
                  key={config.name}
                  className={`p-4 rounded-xl border transition ${config.is_active ? 'border-amber-500 bg-amber-50' : 'border-gray-200 bg-white'}`}
                >
                  <div className="flex justify-between items-start">
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-gray-800">{config.name}</span>
                        {config.is_active && <span className="text-xs bg-amber-500 text-white px-2 py-1 rounded-full">当前</span>}
                      </div>
                      <div className="text-sm text-gray-500 mt-1">
                        {config.voice} · {config.emotion}
                      </div>
                      <div className="text-xs text-gray-400 mt-1">
                        Rate: {config.rate} · Pitch: {config.pitch} · Volume: {config.volume}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      {!config.is_active && (
                        <button
                          className="p-2 text-green-600 hover:bg-green-50 rounded-lg transition"
                          onClick={() => handleSetActiveTTS(config.name)}
                          title="设为当前"
                        >
                          <Check size={16} />
                        </button>
                      )}
                      <button
                        className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition"
                        onClick={() => handleDeleteTTS(config.name)}
                        title="删除"
                        disabled={config.name === 'default'}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderRAGTab = () => {
    if (!ragConfig) return <div className="text-center py-8 text-gray-500">加载中...</div>;
    return (
      <div className="space-y-6">
        <div className="settings-header">
          <h3 className="settings-header-title">
            <BookOpen size={20} />
            知识库设置
          </h3>
          {ragChanges && (
            <button className="text-sm text-amber-600 hover:text-amber-800" onClick={() => loadConfigs()}>
              取消更改
            </button>
          )}
        </div>
        <div className="settings-body space-y-6">
          <div className="settings-modal-section">
            <h4 className="text-sm font-semibold text-gray-700 mb-4">RAG 配置</h4>
            <div className="space-y-4">
              <div className="settings-option">
                <label className="settings-option-label">
                  <input
                    type="checkbox"
                    checked={ragConfig.enabled}
                    onChange={(e) => {
                      setRagConfig({ ...ragConfig, enabled: e.target.checked });
                      setRagChanges(true);
                    }}
                  />
                  启用 RAG
                </label>
              </div>
              <div className="settings-form-group">
                <label className="settings-form-label">相似度阈值 ({ragConfig.similarity_threshold})</label>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={ragConfig.similarity_threshold}
                  onChange={(e) => {
                    setRagConfig({ ...ragConfig, similarity_threshold: parseFloat(e.target.value) });
                    setRagChanges(true);
                  }}
                />
              </div>
              <div className="settings-form-group">
                <label className="settings-form-label">最大检索块数</label>
                <input
                  type="number"
                  className="settings-form-input"
                  value={ragConfig.max_retrieved_chunks}
                  onChange={(e) => {
                    setRagConfig({ ...ragConfig, max_retrieved_chunks: parseInt(e.target.value) });
                    setRagChanges(true);
                  }}
                />
              </div>
              <div className="settings-form-group">
                <label className="settings-form-label">块大小</label>
                <input
                  type="number"
                  className="settings-form-input"
                  value={ragConfig.chunk_size}
                  onChange={(e) => {
                    setRagConfig({ ...ragConfig, chunk_size: parseInt(e.target.value) });
                    setRagChanges(true);
                  }}
                />
              </div>
              <div className="settings-form-group">
                <label className="settings-form-label">块重叠</label>
                <input
                  type="number"
                  className="settings-form-input"
                  value={ragConfig.chunk_overlap}
                  onChange={(e) => {
                    setRagConfig({ ...ragConfig, chunk_overlap: parseInt(e.target.value) });
                    setRagChanges(true);
                  }}
                />
              </div>
            </div>
          </div>
          <div className="settings-modal-section">
            <div className="flex justify-between items-center mb-4">
              <h4 className="text-sm font-semibold text-gray-700">知识库文件</h4>
              <label className="px-3 py-1.5 bg-gradient-to-r from-amber-500 to-orange-500 text-white rounded-lg hover:opacity-90 transition flex items-center gap-2 text-sm cursor-pointer">
                <Upload size={14} />
                上传文档
                <input
                  type="file"
                  accept=".md"
                  onChange={handleUploadRAGFile}
                  style={{ display: 'none' }}
                />
              </label>
            </div>
            <p className="text-xs text-gray-500 mb-3">支持上传Markdown(.md)格式文档</p>
            {ragFiles.length === 0 ? (
              <div className="text-center py-4 text-gray-500">暂无文件</div>
            ) : (
              <div className="space-y-2">
                {ragFiles.map((file) => (
                  <div key={file.name} className="flex justify-between items-center p-3 bg-gray-50 rounded-lg">
                    <div>
                      <div className="text-sm font-medium text-gray-800">{file.name}</div>
                      <div className="text-xs text-gray-500">{file.type} · {(file.size / 1024).toFixed(2)} KB</div>
                    </div>
                    <button
                      className="p-1 text-red-600 hover:bg-red-50 rounded transition"
                      onClick={() => handleDeleteRAGFile(file.name)}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
          {ragChanges && (
            <div className="flex justify-end">
              <button
                className="px-4 py-2 bg-gradient-to-r from-amber-500 to-orange-500 text-white rounded-lg hover:opacity-90 transition flex items-center gap-2"
                onClick={handleSaveRAGConfig}
              >
                <Save size={16} />
                保存配置
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderBackupTab = () => {
    return (
      <div className="space-y-6">
        <div className="settings-header flex justify-between items-center">
          <h3 className="settings-header-title">
            <Database size={20} />
            配置备份
          </h3>
          <button
            className="px-4 py-2 bg-gradient-to-r from-amber-500 to-orange-500 text-white rounded-lg hover:opacity-90 transition flex items-center gap-2 text-sm"
            onClick={handleCreateBackup}
          >
            <Plus size={16} />
            创建备份
          </button>
        </div>
        <div className="settings-body space-y-4">
          {backups.length === 0 ? (
            <div className="text-center py-8 text-gray-500">暂无备份</div>
          ) : (
            <div className="space-y-3">
              {backups.map((backup) => (
                <div key={backup.name} className="p-4 rounded-xl border border-gray-200 bg-white">
                  <div className="flex justify-between items-center">
                    <div>
                      <div className="font-medium text-gray-800">{backup.name}</div>
                      <div className="text-sm text-gray-500 mt-1">
                        创建于: {new Date(backup.created_at).toLocaleString()}
                      </div>
                      <div className="text-xs text-gray-400 mt-1">
                        大小: {(backup.size / 1024).toFixed(2)} KB
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        className="px-3 py-2 text-green-600 hover:bg-green-50 rounded-lg transition flex items-center gap-2 text-sm"
                        onClick={() => handleRestoreBackup(backup.name)}
                      >
                        <Download size={14} />
                        恢复
                      </button>
                      <button
                        className="px-3 py-2 text-red-600 hover:bg-red-50 rounded-lg transition flex items-center gap-2 text-sm"
                        onClick={() => handleDeleteBackup(backup.name)}
                      >
                        <Trash2 size={14} />
                        删除
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderVisionTab = () => {
    return (
      <div className="space-y-6">
        <div className="settings-header">
          <h3 className="settings-header-title">
            <Eye size={20} />
            视觉配置
          </h3>
        </div>
        <div className="settings-body">
          <div className="text-center py-8 text-gray-500">
            <p>视觉配置功能即将上线...</p>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-gray-100 bg-gradient-to-r from-amber-500 to-orange-500 text-white rounded-t-2xl">
          <h2 className="text-xl font-bold">系统设置</h2>
          <button
            onClick={onClose}
            className="p-2 hover:bg-white/20 rounded-lg transition"
          >
            <Trash2 size={20} />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-gray-100 bg-gray-50">
          {[
            { id: 'llm', label: 'LLM', icon: Cpu },
            { id: 'server', label: '服务器', icon: Server },
            { id: 'tts', label: 'TTS', icon: Mic },
            { id: 'vision', label: '视觉', icon: Eye },
            { id: 'rag', label: '知识库', icon: BookOpen },
            { id: 'backup', label: '备份', icon: Database },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as ActiveTab)}
              className={`flex items-center gap-2 px-6 py-4 font-medium text-sm transition border-b-2 ${
                activeTab === tab.id
                  ? 'text-amber-600 border-amber-500 bg-white'
                  : 'text-gray-500 border-transparent hover:text-gray-700 hover:bg-gray-100'
              }`}
            >
              <tab.icon size={18} />
              {tab.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-auto bg-gray-50">
          {isLoading && (
            <div className="flex items-center justify-center py-12">
              <RefreshCw size={32} className="animate-spin text-amber-500" />
            </div>
          )}
          {!isLoading && (
            <div className="p-6">
              {activeTab === 'server' && renderServerTab()}
              {activeTab === 'llm' && renderLLMTab()}
              {activeTab === 'tts' && renderTTSTab()}
              {activeTab === 'vision' && renderVisionTab()}
              {activeTab === 'rag' && renderRAGTab()}
              {activeTab === 'backup' && renderBackupTab()}
            </div>
          )}
        </div>

        {/* Notification */}
        {notification && (
          <div className={`fixed bottom-4 right-4 px-4 py-3 rounded-lg shadow-lg flex items-center gap-3 animate-slide-up ${
            notification.type === 'success' ? 'bg-green-500 text-white' :
            notification.type === 'error' ? 'bg-red-500 text-white' :
            'bg-blue-500 text-white'
          }`}>
            {notification.type === 'success' && <Check size={20} />}
            {notification.type === 'error' && <AlertCircle size={20} />}
            {notification.type === 'info' && <Clock size={20} />}
            <span>{notification.message}</span>
          </div>
        )}
      </div>
    </div>
  );
}

// Sub-Components
function LLMConfigForm({
  apiBase,
  supportedModels,
  initialConfig,
  onSubmit,
  onCancel
}: {
  apiBase: string;
  supportedModels: [string, string][];
  initialConfig?: LLMConfig;
  onSubmit: (config: LLMConfig) => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState<LLMConfig>({
    name: initialConfig?.name || '',
    api_key: initialConfig?.api_key || '',
    base_url: initialConfig?.base_url || 'https://api.minimax.chat/v1',
    model: initialConfig?.model || 'MiniMax-M2.7',
    temperature: initialConfig?.temperature || 0.7,
    max_tokens: initialConfig?.max_tokens || 1000,
    timeout: initialConfig?.timeout || 30
  });
  const [isTesting, setIsTesting] = useState(false);

  const handleTest = async () => {
    setIsTesting(true);
    try {
      const res = await fetch(`${apiBase}/api/llm/test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      alert(data.success ? '测试成功！' : `测试失败: ${data.error}`);
    } catch (err) {
      alert(`测试失败: ${err}`);
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <div className="settings-body">
      <div className="space-y-4">
        <div className="settings-form-group">
          <label className="settings-form-label">配置名称</label>
          <input
            type="text"
            className="settings-form-input"
            placeholder="例如：MiniMax-1"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            disabled={!!initialConfig}
          />
        </div>
        <div className="settings-form-group">
          <label className="settings-form-label">API Key</label>
          <input
            type="password"
            className="settings-form-input"
            placeholder="输入 API Key"
            value={form.api_key}
            onChange={(e) => setForm({ ...form, api_key: e.target.value })}
          />
        </div>
        <div className="settings-form-group">
          <label className="settings-form-label">Base URL</label>
          <input
            type="text"
            className="settings-form-input"
            placeholder="https://api.minimax.chat/v1"
            value={form.base_url}
            onChange={(e) => setForm({ ...form, base_url: e.target.value })}
          />
        </div>
        <div className="settings-form-row">
          <div className="settings-form-group flex-1">
            <label className="settings-form-label">模型</label>
            <select
              className="settings-form-select"
              value={form.model}
              onChange={(e) => setForm({ ...form, model: e.target.value })}
            >
              {supportedModels.map(([model, desc]) => (
                <option key={model} value={model}>{model} - {desc}</option>
              ))}
            </select>
          </div>
          <div className="settings-form-group flex-1">
            <label className="settings-form-label">Temperature</label>
            <input
              type="number"
              step="0.1"
              className="settings-form-input"
              value={form.temperature}
              onChange={(e) => setForm({ ...form, temperature: parseFloat(e.target.value) })}
            />
          </div>
        </div>
        <div className="settings-form-row">
          <div className="settings-form-group flex-1">
            <label className="settings-form-label">Max Tokens</label>
            <input
              type="number"
              className="settings-form-input"
              value={form.max_tokens}
              onChange={(e) => setForm({ ...form, max_tokens: parseInt(e.target.value) })}
            />
          </div>
          <div className="settings-form-group flex-1">
            <label className="settings-form-label">超时 (秒)</label>
            <input
              type="number"
              className="settings-form-input"
              value={form.timeout}
              onChange={(e) => setForm({ ...form, timeout: parseInt(e.target.value) })}
            />
          </div>
        </div>
        <div className="flex gap-3 pt-4">
          <button
            className="flex-1 px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition"
            onClick={onCancel}
          >
            取消
          </button>
          <button
            className="px-4 py-2 bg-gray-600 text-white rounded-lg hover:bg-gray-700 transition flex items-center justify-center gap-2"
            onClick={handleTest}
            disabled={isTesting}
          >
            {isTesting ? '测试中...' : '测试连接'}
          </button>
          <button
            className="flex-1 px-4 py-2 bg-gradient-to-r from-amber-500 to-orange-500 text-white rounded-lg hover:opacity-90 transition"
            onClick={() => onSubmit(form)}
          >
            保存
          </button>
        </div>
      </div>
    </div>
  );
}

function TTSConfigForm({
  apiBase,
  voices,
  emotions,
  onSubmit,
  onCancel
}: {
  apiBase: string;
  voices: string[];
  emotions: any;
  onSubmit: (config: TTSConfig) => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState<TTSConfig>({
    name: '',
    voice: voices[0] || 'zh-CN-XiaoxiaoNeural',
    rate: '+0%',
    pitch: '+0Hz',
    volume: '+0%',
    emotion: 'neutral',
    output_dir: ''
  });

  return (
    <div className="settings-body">
      <div className="space-y-4">
        <div className="settings-form-group">
          <label className="settings-form-label">配置名称</label>
          <input
            type="text"
            className="settings-form-input"
            placeholder="例如：温柔女声"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </div>
        <div className="settings-form-group">
          <label className="settings-form-label">语音</label>
          <select
            className="settings-form-select"
            value={form.voice}
            onChange={(e) => setForm({ ...form, voice: e.target.value })}
          >
            {voices.map((voice) => (
              <option key={voice} value={voice}>{voice}</option>
            ))}
          </select>
        </div>
        <div className="settings-form-group">
          <label className="settings-form-label">情感预设</label>
          <select
            className="settings-form-select"
            value={form.emotion}
            onChange={(e) => {
              const emotionKey = e.target.value;
              const emotionData = emotions[emotionKey];
              setForm({
                ...form,
                emotion: emotionKey,
                rate: emotionData?.params?.rate || '+0%',
                pitch: emotionData?.params?.pitch || '+0Hz',
                volume: emotionData?.params?.volume || '+0%',
              });
            }}
          >
            {Object.entries(emotions).map(([key, val]: any) => (
              <option key={key} value={key}>{val.name} - {val.desc}</option>
            ))}
          </select>
        </div>
        <div className="settings-form-row">
          <div className="settings-form-group flex-1">
            <label className="settings-form-label">Rate</label>
            <input
              type="text"
              className="settings-form-input"
              value={form.rate}
              onChange={(e) => setForm({ ...form, rate: e.target.value })}
            />
          </div>
          <div className="settings-form-group flex-1">
            <label className="settings-form-label">Pitch</label>
            <input
              type="text"
              className="settings-form-input"
              value={form.pitch}
              onChange={(e) => setForm({ ...form, pitch: e.target.value })}
            />
          </div>
          <div className="settings-form-group flex-1">
            <label className="settings-form-label">Volume</label>
            <input
              type="text"
              className="settings-form-input"
              value={form.volume}
              onChange={(e) => setForm({ ...form, volume: e.target.value })}
            />
          </div>
        </div>
        <div className="flex gap-3 pt-4">
          <button
            className="flex-1 px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition"
            onClick={onCancel}
          >
            取消
          </button>
          <button
            className="flex-1 px-4 py-2 bg-gradient-to-r from-amber-500 to-orange-500 text-white rounded-lg hover:opacity-90 transition"
            onClick={() => onSubmit(form)}
          >
            保存
          </button>
        </div>
      </div>
    </div>
  );
}
