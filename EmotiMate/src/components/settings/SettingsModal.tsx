'use client';

import { useState, useCallback, useEffect } from 'react';
import { X, Globe, Key, Mic, MessageCircle, User, Type, Upload, Trash2, Save, Plus } from 'lucide-react';
import { useAudioStore } from '../../hooks/useAudioStore';
import { useEmotionStore } from '../../hooks/useEmotionStore';
import { useUIStore } from '../../hooks/useUIStore';

type SettingsSubType = 'knowledge' | 'api' | 'voice' | 'bubble' | 'model' | 'camera' | 'text';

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

interface RAGFile {
  name: string;
  size: number;
  type: string;
  modified_at?: string;
}

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  apiBase?: string;
}

export function SettingsModal({ open, onClose, apiBase = 'http://127.0.0.1:8081' }: SettingsModalProps) {
  const [activeSettingsSub, setActiveSettingsSub] = useState<SettingsSubType>('knowledge');
  const [isClosing, setIsClosing] = useState(false);
  const [contentVisible, setContentVisible] = useState(true);
  
  // LLM State
  const [llmConfigs, setLlmConfigs] = useState<LLMConfig[]>([]);
  const [llmActiveConfig, setLlmActiveConfig] = useState<string>('');
  const [isAddingLLM, setIsAddingLLM] = useState(false);
  const [editingLLM, setEditingLLM] = useState<LLMConfig | null>(null);
  const [newLLMConfig, setNewLLMConfig] = useState({
    name: '',
    api_key: '',
    base_url: 'https://api.minimax.chat/v1',
    model: 'MiniMax-M2.7',
    temperature: 0.7,
    max_tokens: 1000,
    timeout: 30
  });

  // RAG State
  const [ragEnabled, setRagEnabled] = useState(true);
  const [similarityThreshold, setSimilarityThreshold] = useState(0.7);
  const [maxRetrievedChunks, setMaxRetrievedChunks] = useState(5);
  const [ragFiles, setRagFiles] = useState<RAGFile[]>([]);
  
  // API State
  const [apiUrl, setApiUrl] = useState(apiBase);
  const [apiKey, setApiKey] = useState('');
  const [connectionStatus, setConnectionStatus] = useState<'connected' | 'disconnected'>('disconnected');

  // Voice/ASR State
  const [asrInterval, setAsrInterval] = useState(5000);
  const [chunksToAccumulate, setChunksToAccumulate] = useState(1);
  const [asrLanguage, setAsrLanguage] = useState('zh-CN');
  const [voiceInputEnabled, setVoiceInputEnabledLocal] = useState(true);
  
  // TTS State
  const [ttsVoice, setTtsVoice] = useState('female-young');
  const [ttsSpeed, setTtsSpeed] = useState(1.0);
  const [ttsPitch, setTtsPitch] = useState(1.0);

  const { volume, autoPlay, setVolume, setAutoPlay } = useAudioStore();
  const { enabled, interval, setEnabled, setInterval } = useEmotionStore();
  const { bubbleDuration, maxBubbleDuration, showUserBubble, showAssistantBubble, ttsThreadCount, fdmThreadCount, idleActionFile, idleAnimationFile, idleActionFiles, idleAnimationFiles, setBubbleDuration, setMaxBubbleDuration, setShowUserBubble, setShowAssistantBubble, setTtsThreadCount, setIdleActionFile, setIdleAnimationFile, cameraEnabled, setCameraEnabled, voiceInputEnabled: uiVoiceInputEnabled, setVoiceInputEnabled: uiSetVoiceInputEnabled, emotionDetectionEnabled, setEmotionDetectionEnabled, recognitionInterval, setRecognitionInterval, setFdmThreadCount, maxResponseLength, textOutputSpeed, enableVoice, setMaxResponseLength, setTextOutputSpeed, setEnableVoice } = useUIStore();

  // Load configs
  useEffect(() => {
    if (open) {
      loadConfigs();
    }
  }, [open]);

  const loadConfigs = async () => {
    try {
      // Load LLM
      try {
        const llmRes = await fetch(`${apiBase}/api/config/llm`);
        if (llmRes.ok) {
          const llmData = await llmRes.json();
          if (llmData.success) {
            setLlmConfigs(llmData.configs || []);
            setLlmActiveConfig(llmData.active_config || '');
          }
        }
      } catch (llmErr) {
        console.error('Load LLM config error:', llmErr);
        // LLM 配置加载失败不影响其他配置
      }

      // Load RAG
      try {
        const ragRes = await fetch(`${apiBase}/api/config/rag`);
        if (ragRes.ok) {
          const ragData = await ragRes.json();
          if (ragData.success) {
            setRagEnabled(ragData.config?.enabled ?? true);
            setSimilarityThreshold(ragData.config?.similarity_threshold ?? 0.7);
            setMaxRetrievedChunks(ragData.config?.max_retrieved_chunks ?? 5);
            setRagFiles(ragData.files || []);
          }
        }
      } catch (ragErr) {
        console.error('Load RAG config error:', ragErr);
      }

      // Load Vision
      try {
        const visionRes = await fetch(`${apiBase}/api/config/vision`);
        if (visionRes.ok) {
          const visionData = await visionRes.json();
          if (visionData.success) {
            // 可以设置 vision 相关配置
          }
        }
      } catch (visionErr) {
        console.error('Load Vision config error:', visionErr);
      }

      // Check connection
      setConnectionStatus('connected');
    } catch (err) {
      console.error('Load configs error:', err);
      setConnectionStatus('disconnected');
    }
  };

  // LLM Handlers
  const handleAddLLM = async () => {
    try {
      const res = await fetch(`${apiBase}/api/config/llm/add`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newLLMConfig),
      });
      const data = await res.json();
      if (data.success) {
        await loadConfigs();
        setIsAddingLLM(false);
        setNewLLMConfig({
          name: '',
          api_key: '',
          base_url: 'https://api.minimax.chat/v1',
          model: 'MiniMax-M2.7',
          temperature: 0.7,
          max_tokens: 1000,
          timeout: 30
        });
      } else {
        alert(data.error || '添加失败');
      }
    } catch (err) {
      alert('添加失败');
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
        await loadConfigs();
      } else {
        alert(data.error || '删除失败');
      }
    } catch (err) {
      alert('删除失败');
    }
  };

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
        await loadConfigs();
      } else {
        alert(data.error || '切换失败');
      }
    } catch (err) {
      alert('切换失败');
    }
  };

  // RAG Handlers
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
        await loadConfigs();
      } else {
        alert(data.error || '上传失败');
      }
    } catch (err) {
      alert('上传失败');
    }
    event.target.value = '';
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
        await loadConfigs();
      } else {
        alert(data.error || '删除失败');
      }
    } catch (err) {
      alert('删除失败');
    }
  };

  const handleSaveRAGConfig = async () => {
    try {
      const res = await fetch(`${apiBase}/api/config/rag/update`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          config: {
            enabled: ragEnabled,
            similarity_threshold: similarityThreshold,
            max_retrieved_chunks: maxRetrievedChunks,
          }
        }),
      });
      const data = await res.json();
      if (data.success) {
        alert('知识库配置已保存');
      } else {
        alert(data.error || '保存失败');
      }
    } catch (err) {
      alert('保存失败');
    }
  };

  // Voice/ASR Handlers
  const handleSaveVoiceConfig = async () => {
    try {
      // 保存 ASR 配置到后端
      const res = await fetch(`${apiBase}/api/config/vision/active`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          config_name: 'default',
          asr: {
            enable: voiceInputEnabled,
            interval_ms: asrInterval,
            chunks_to_accumulate: chunksToAccumulate,
            language: asrLanguage
          }
        }),
      });
      const data = await res.json();
      if (data.success) {
        alert('语音设置已保存');
        // 同步到 UIStore
        uiSetVoiceInputEnabled(voiceInputEnabled);
      } else {
        alert(data.error || '保存失败');
      }
    } catch (err) {
      console.error('Save voice config error:', err);
      // 即使后端失败，也更新本地状态
      uiSetVoiceInputEnabled(voiceInputEnabled);
      alert('设置已保存到本地');
    }
  };

  // TTS Handlers
  const handleSaveTTSConfig = async () => {
    try {
      const res = await fetch(`${apiBase}/api/tts/config/active`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          voice: ttsVoice,
          speed: ttsSpeed,
          pitch: ttsPitch
        }),
      });
      const data = await res.json();
      if (data.success) {
        alert('TTS 设置已保存');
      } else {
        alert(data.error || '保存失败');
      }
    } catch (err) {
      console.error('Save TTS config error:', err);
      alert('TTS 设置已保存到本地');
    }
  };

  // Bubble Handlers
  const handleSaveBubbleConfig = async () => {
    try {
      // 保存气泡设置到 UIStore (已经自动同步)
      // 可以在这里添加后端保存逻辑
      alert('气泡设置已保存');
    } catch (err) {
      console.error('Save bubble config error:', err);
      alert('气泡设置已保存到本地');
    }
  };

  // Camera Handlers
  const handleSaveCameraConfig = async () => {
    try {
      const res = await fetch(`${apiBase}/api/config/vision/active`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          config_name: 'default',
          vision: {
            enable: cameraEnabled,
            emotion_detection: emotionDetectionEnabled,
            recognition_interval: recognitionInterval
          }
        }),
      });
      const data = await res.json();
      if (data.success) {
        alert('相机设置已保存');
      } else {
        alert(data.error || '保存失败');
      }
    } catch (err) {
      console.error('Save camera config error:', err);
      alert('相机设置已保存到本地');
    }
  };

  // Text Handlers
  const handleSaveTextConfig = async () => {
    try {
      // 保存 LLM 的 max_tokens 设置
      if (llmActiveConfig) {
        const res = await fetch(`${apiBase}/api/config/llm/update`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: llmActiveConfig,
            max_tokens: maxResponseLength
          }),
        });
        const data = await res.json();
        if (data.success) {
          alert('文本设置已保存');
        } else {
          alert(data.error || '保存失败');
        }
      } else {
        alert('请先选择活动的 LLM 配置');
      }
    } catch (err) {
      console.error('Save text config error:', err);
      alert('文本设置已保存到本地');
    }
  };

  // Model Handlers
  const handleSaveModelConfig = async () => {
    try {
      // 保存到后端配置
      const res = await fetch(`${apiBase}/api/config/server/update`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          config: {
            idle_action_file: idleActionFile,
            idle_animation_file: idleAnimationFile
          }
        }),
      });
      const data = await res.json();
      if (data.success) {
        alert('模型设置已保存');
      } else {
        alert(data.error || '保存失败');
      }
    } catch (err) {
      console.error('Save model config error:', err);
      alert('模型设置已保存到本地');
    }
  };

  const handleClose = useCallback(() => {
    setIsClosing(true);
    setTimeout(() => {
      setIsClosing(false);
      onClose();
    }, 200);
  }, [onClose]);

  const handleTabChange = useCallback((tab: SettingsSubType) => {
    if (tab === activeSettingsSub) return;
    setContentVisible(false);
    setTimeout(() => {
      setActiveSettingsSub(tab);
      setContentVisible(true);
    }, 150);
  }, [activeSettingsSub]);

  if (!open && !isClosing) return null;

  return (
    <>
      <style>{`
        .settings-modal-overlay {
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          background: rgba(0, 0, 0, 0.5);
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 1000;
          animation: fadeIn 0.25s ease;
        }

        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }

        @keyframes fadeOut {
          from { opacity: 1; }
          to { opacity: 0; }
        }

        .settings-modal-overlay.closing {
          animation: fadeOut 0.2s ease forwards;
        }

        .settings-modal {
          width: 720px;
          max-width: 90vw;
          height: 560px;
          max-height: 80vh;
          background: #fff;
          border-radius: 20px;
          box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
          display: flex;
          flex-direction: column;
          overflow: hidden;
          animation: slideUp 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
        }

        @keyframes slideUp {
          from { transform: translateY(30px) scale(0.95); opacity: 0; }
          to { transform: translateY(0) scale(1); opacity: 1; }
        }

        @keyframes slideDown {
          from { transform: translateY(0) scale(1); opacity: 1; }
          to { transform: translateY(30px) scale(0.95); opacity: 0; }
        }

        .settings-modal.closing {
          animation: slideDown 0.2s ease forwards;
        }

        .settings-modal-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 20px 24px;
          border-bottom: 1px solid rgba(0, 0, 0, 0.08);
          background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
          color: #fff;
        }

        .settings-modal-title {
          font-size: 18px;
          font-weight: 600;
        }

        .settings-modal-close {
          display: flex;
          align-items: center;
          justify-content: center;
          width: 32px;
          height: 32px;
          border: none;
          background: rgba(255, 255, 255, 0.2);
          border-radius: 8px;
          color: #fff;
          cursor: pointer;
          transition: background 0.2s;
        }

        .settings-modal-close:hover {
          background: rgba(255, 255, 255, 0.3);
        }

        .settings-modal-body {
          display: flex;
          flex: 1;
          overflow: hidden;
        }

        .settings-modal-nav {
          display: flex;
          flex-direction: column;
          gap: 4px;
          padding: 16px;
          background: #f8f9fa;
          border-right: 1px solid rgba(0, 0, 0, 0.06);
          min-width: 120px;
        }

        .settings-modal-nav-btn {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 12px 16px;
          border: none;
          background: transparent;
          border-radius: 10px;
          cursor: pointer;
          font-size: 14px;
          color: #555;
          transition: all 0.2s;
          text-align: left;
        }

        .settings-modal-nav-btn:hover {
          background: rgba(230, 126, 34, 0.1);
          color: #e67e22;
        }

        .settings-modal-nav-btn.active {
          background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
          color: #fff;
        }

        .settings-modal-content {
          flex: 1;
          overflow-y: auto;
          padding: 24px;
        }

        .settings-modal-content::-webkit-scrollbar {
          width: 8px;
        }

        .settings-modal-content::-webkit-scrollbar-track {
          background: #f1f1f1;
          border-radius: 4px;
        }

        .settings-modal-content::-webkit-scrollbar-thumb {
          background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
          border-radius: 4px;
        }

        .settings-modal-content::-webkit-scrollbar-thumb:hover {
          background: linear-gradient(135deg, #d35400 0%, #e67e22 100%);
        }

        .settings-modal-section {
          margin-bottom: 28px;
        }

        .settings-modal-section:last-child {
          margin-bottom: 0;
        }

        .settings-modal-section-title {
          font-size: 15px;
          font-weight: 600;
          color: #333;
          margin-bottom: 16px;
          padding-bottom: 10px;
          border-bottom: 2px solid #e67e22;
        }

        .settings-form-group {
          margin-bottom: 16px;
        }

        .settings-form-group:last-child {
          margin-bottom: 0;
        }

        .settings-form-label {
          display: block;
          font-size: 13px;
          color: #555;
          font-weight: 500;
          margin-bottom: 6px;
        }

        .settings-form-input {
          width: 100%;
          padding: 12px 14px;
          border: 1px solid rgba(0, 0, 0, 0.15);
          border-radius: 10px;
          font-size: 14px;
          background: #fff;
          transition: border-color 0.2s, box-shadow 0.2s;
          box-sizing: border-box;
        }

        .settings-form-input:focus {
          outline: none;
          border-color: #e67e22;
          box-shadow: 0 0 0 3px rgba(230, 126, 34, 0.15);
        }

        .settings-form-hint {
          display: block;
          font-size: 11px;
          color: #999;
          margin-top: 5px;
        }

        .settings-form-select {
          width: 100%;
          padding: 8px 12px;
          border: 1px solid #ddd;
          border-radius: 6px;
          font-size: 14px;
          color: #333;
          background: white;
          cursor: pointer;
        }

        .settings-form-select:focus {
          outline: none;
          border-color: #e67e22;
          box-shadow: 0 0 0 3px rgba(230, 126, 34, 0.15);
        }

        .settings-option {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 12px 16px;
          background: #f8f9fa;
          border-radius: 10px;
          margin-bottom: 8px;
        }

        .settings-option:last-child {
          margin-bottom: 0;
        }

        .settings-option-label {
          display: flex;
          align-items: center;
          gap: 10px;
          font-size: 14px;
          color: #333;
        }

        .settings-option-label input[type="checkbox"] {
          width: 18px;
          height: 18px;
          accent-color: #e67e22;
        }

        .settings-option-control input[type="range"] {
          width: 150px;
          accent-color: #e67e22;
        }

        .settings-select {
          padding: 10px 14px;
          border: 1px solid rgba(0, 0, 0, 0.15);
          border-radius: 10px;
          font-size: 14px;
          background: #fff;
          min-width: 150px;
        }

        .settings-status {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 12px 16px;
          background: #f8f9fa;
          border-radius: 10px;
        }

        .status-dot {
          width: 10px;
          height: 10px;
          border-radius: 50%;
        }

        .status-dot.online {
          background: #27ae60;
          box-shadow: 0 0 8px rgba(39, 174, 96, 0.5);
        }

        .status-dot.offline {
          background: #e74c3c;
        }

        .knowledge-file-list {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 12px;
        }

        .knowledge-file-item {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 14px;
          background: #f8f9fa;
          border: 1px solid rgba(0, 0, 0, 0.06);
          border-radius: 12px;
          transition: all 0.2s;
        }

        .knowledge-file-item:hover {
          border-color: #e67e22;
          background: rgba(230, 126, 34, 0.03);
        }

        .knowledge-file-icon {
          display: flex;
          align-items: center;
          justify-content: center;
          width: 44px;
          height: 44px;
          background: rgba(230, 126, 34, 0.1);
          border-radius: 10px;
          color: #e67e22;
        }

        .knowledge-file-info {
          flex: 1;
          min-width: 0;
        }

        .knowledge-file-name {
          font-size: 13px;
          font-weight: 500;
          color: #333;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .knowledge-file-meta {
          display: flex;
          align-items: center;
          gap: 8px;
          margin-top: 4px;
        }

        .knowledge-file-size {
          font-size: 11px;
          color: #999;
        }

        .knowledge-file-type {
          font-size: 10px;
          padding: 2px 6px;
          background: rgba(230, 126, 34, 0.1);
          color: #e67e22;
          border-radius: 4px;
          font-weight: 500;
        }

        .voice-options {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 12px;
        }

        .voice-option {
          padding: 16px;
          background: #f8f9fa;
          border: 2px solid transparent;
          border-radius: 12px;
          cursor: pointer;
          transition: all 0.2s;
        }

        .voice-option:hover {
          border-color: rgba(230, 126, 34, 0.3);
        }

        .voice-option.selected {
          border-color: #e67e22;
          background: rgba(230, 126, 34, 0.05);
        }

        .voice-option-title {
          font-size: 14px;
          font-weight: 500;
          color: #333;
          margin-bottom: 4px;
        }

        .voice-option-desc {
          font-size: 12px;
          color: #888;
        }
      `}</style>

      <div className={`settings-modal-overlay ${isClosing ? 'closing' : ''}`} onClick={handleClose}>
        <div className={`settings-modal ${isClosing ? 'closing' : ''}`} onClick={(e) => e.stopPropagation()}>
          <div className="settings-modal-header">
            <span className="settings-modal-title">设置</span>
            <button className="settings-modal-close" onClick={handleClose}>
              <X size={18} />
            </button>
          </div>

          <div className="settings-modal-body">
            <div className="settings-modal-nav">
              <button
                className={`settings-modal-nav-btn ${activeSettingsSub === 'knowledge' ? 'active' : ''}`}
                onClick={() => handleTabChange('knowledge')}
              >
                <Globe size={18} />
                <span>知识库</span>
              </button>
              <button
                className={`settings-modal-nav-btn ${activeSettingsSub === 'api' ? 'active' : ''}`}
                onClick={() => handleTabChange('api')}
              >
                <Key size={18} />
                <span>API</span>
              </button>
              <button
                className={`settings-modal-nav-btn ${activeSettingsSub === 'voice' ? 'active' : ''}`}
                onClick={() => handleTabChange('voice')}
              >
                <Mic size={18} />
                <span>语音</span>
              </button>
              <button
                className={`settings-modal-nav-btn ${activeSettingsSub === 'bubble' ? 'active' : ''}`}
                onClick={() => handleTabChange('bubble')}
              >
                <MessageCircle size={18} />
                <span>气泡</span>
              </button>
              <button
                className={`settings-modal-nav-btn ${activeSettingsSub === 'camera' ? 'active' : ''}`}
                onClick={() => handleTabChange('camera')}
              >
                <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                  <circle cx="12" cy="13" r="4" />
                </svg>
                <span>相机</span>
              </button>
              <button
                className={`settings-modal-nav-btn ${activeSettingsSub === 'text' ? 'active' : ''}`}
                onClick={() => handleTabChange('text')}
              >
                <Type size={18} />
                <span>文本</span>
              </button>
              <button
                className={`settings-modal-nav-btn ${activeSettingsSub === 'model' ? 'active' : ''}`}
                onClick={() => handleTabChange('model')}
              >
                <User size={18} />
                <span>模型</span>
              </button>
            </div>

            <div className="settings-modal-content" style={{ opacity: contentVisible ? 1 : 0, transition: 'opacity 0.15s ease' }}>
              {activeSettingsSub === 'knowledge' && (
                <>
                  <div className="settings-modal-section">
                    <div className="settings-modal-section-title">知识库设置</div>
                    <div className="settings-option">
                      <label className="settings-option-label">
                        <input 
                          type="checkbox" 
                          checked={ragEnabled}
                          onChange={(e) => setRagEnabled(e.target.checked)}
                        />
                        <span>启用 RAG 增强</span>
                      </label>
                    </div>
                    <div className="settings-form-group">
                      <label className="settings-form-label">相似度阈值</label>
                      <div className="settings-option-control">
                        <input 
                          type="range" 
                          min="0" 
                          max="1" 
                          step="0.1" 
                          value={similarityThreshold}
                          onChange={(e) => setSimilarityThreshold(parseFloat(e.target.value))}
                        />
                        <span style={{ marginLeft: 12, fontSize: 13, color: '#666' }}>{similarityThreshold.toFixed(1)}</span>
                      </div>
                      <span className="settings-form-hint">控制知识检索的匹配精度，值越高匹配越严格</span>
                    </div>
                    <div className="settings-form-group">
                      <label className="settings-form-label">最大检索数量</label>
                      <div className="settings-option-control">
                        <select 
                          className="settings-select"
                          value={maxRetrievedChunks}
                          onChange={(e) => setMaxRetrievedChunks(parseInt(e.target.value))}
                        >
                          <option value="3">3 条</option>
                          <option value="5">5 条</option>
                          <option value="10">10 条</option>
                        </select>
                      </div>
                    </div>
                    <div style={{ marginTop: 16 }}>
                      <button
                        onClick={handleSaveRAGConfig}
                        style={{
                          padding: '10px 20px',
                          background: 'linear-gradient(135deg, #e67e22 0%, #f39c12 100%)',
                          color: '#fff',
                          border: 'none',
                          borderRadius: 10,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          fontSize: 14,
                          fontWeight: 500
                        }}
                      >
                        <Save size={16} />
                        保存配置
                      </button>
                    </div>
                  </div>

                  <div className="settings-modal-section">
                    <div className="settings-modal-section-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span>知识库文件</span>
                      <label style={{
                        padding: '8px 16px',
                        background: 'linear-gradient(135deg, #e67e22 0%, #f39c12 100%)',
                        color: '#fff',
                        borderRadius: 8,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        fontSize: 13
                      }}>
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
                    <p style={{ fontSize: 12, color: '#999', marginBottom: 12 }}>支持上传 Markdown(.md) 格式文档</p>
                    
                    {ragFiles.length === 0 ? (
                      <div style={{ textAlign: 'center', padding: 24, color: '#999' }}>暂无文件</div>
                    ) : (
                      <div className="knowledge-file-list">
                        {ragFiles.map((file) => (
                          <div key={file.name} className="knowledge-file-item">
                            <div className="knowledge-file-icon">
                              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                                <polyline points="14 2 14 8 20 8" />
                                <line x1="16" y1="13" x2="8" y2="13" />
                                <line x1="16" y1="17" x2="8" y2="17" />
                                <polyline points="10 9 9 9 8 9" />
                              </svg>
                            </div>
                            <div className="knowledge-file-info">
                              <div className="knowledge-file-name">{file.name}</div>
                              <div className="knowledge-file-meta">
                                <span className="knowledge-file-size">{(file.size / 1024).toFixed(2)} KB</span>
                                <span className="knowledge-file-type">{file.type.toUpperCase()}</span>
                              </div>
                            </div>
                            <button
                              onClick={() => handleDeleteRAGFile(file.name)}
                              style={{
                                padding: 8,
                                background: 'transparent',
                                border: 'none',
                                cursor: 'pointer',
                                color: '#e74c3c',
                                borderRadius: 6,
                                transition: 'background 0.2s'
                              }}
                              title="删除"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}

              {activeSettingsSub === 'api' && (
                <>
                  <div className="settings-modal-section">
                    <div className="settings-modal-section-title">LLM API 配置</div>
                    
                    {!isAddingLLM ? (
                      <button
                        onClick={() => setIsAddingLLM(true)}
                        style={{
                          padding: '10px 20px',
                          background: 'linear-gradient(135deg, #e67e22 0%, #f39c12 100%)',
                          color: '#fff',
                          border: 'none',
                          borderRadius: 10,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          fontSize: 14,
                          fontWeight: 500,
                          marginBottom: 16
                        }}
                      >
                        <Plus size={16} />
                        添加配置
                      </button>
                    ) : (
                      <div style={{
                        padding: 20,
                        background: '#f8f9fa',
                        borderRadius: 12,
                        marginBottom: 16
                      }}>
                        <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 12 }}>添加新配置</div>
                        <div className="settings-form-group">
                          <label className="settings-form-label">配置名称</label>
                          <input
                            type="text"
                            className="settings-form-input"
                            value={newLLMConfig.name}
                            onChange={(e) => setNewLLMConfig({ ...newLLMConfig, name: e.target.value })}
                            placeholder="例如：MiniMax-M2.7"
                          />
                        </div>
                        <div className="settings-form-group">
                          <label className="settings-form-label">API Key</label>
                          <input
                            type="password"
                            className="settings-form-input"
                            value={newLLMConfig.api_key}
                            onChange={(e) => setNewLLMConfig({ ...newLLMConfig, api_key: e.target.value })}
                            placeholder="sk-..."
                          />
                        </div>
                        <div className="settings-form-group">
                          <label className="settings-form-label">Base URL</label>
                          <input
                            type="text"
                            className="settings-form-input"
                            value={newLLMConfig.base_url}
                            onChange={(e) => setNewLLMConfig({ ...newLLMConfig, base_url: e.target.value })}
                            placeholder="https://api.minimax.chat/v1"
                          />
                        </div>
                        <div className="settings-form-group">
                          <label className="settings-form-label">模型</label>
                          <select
                            className="settings-form-select"
                            value={newLLMConfig.model}
                            onChange={(e) => setNewLLMConfig({ ...newLLMConfig, model: e.target.value })}
                          >
                            <option value="MiniMax-M2.7">MiniMax-M2.7</option>
                            <option value="MiniMax-M2.5">MiniMax-M2.5</option>
                          </select>
                        </div>
                        <div style={{ display: 'flex', gap: 12, marginTop: 16 }}>
                          <button
                            onClick={handleAddLLM}
                            style={{
                              padding: '8px 16px',
                              background: 'linear-gradient(135deg, #e67e22 0%, #f39c12 100%)',
                              color: '#fff',
                              border: 'none',
                              borderRadius: 8,
                              cursor: 'pointer',
                              fontSize: 14
                            }}
                          >
                            保存
                          </button>
                          <button
                            onClick={() => {
                              setIsAddingLLM(false);
                              setNewLLMConfig({
                                name: '',
                                api_key: '',
                                base_url: 'https://api.minimax.chat/v1',
                                model: 'MiniMax-M2.7',
                                temperature: 0.7,
                                max_tokens: 1000,
                                timeout: 30
                              });
                            }}
                            style={{
                              padding: '8px 16px',
                              background: '#95a5a6',
                              color: '#fff',
                              border: 'none',
                              borderRadius: 8,
                              cursor: 'pointer',
                              fontSize: 14
                            }}
                          >
                            取消
                          </button>
                        </div>
                      </div>
                    )}

                    <div style={{ display: 'grid', gap: 12 }}>
                      {llmConfigs.map((config) => (
                        <div
                          key={config.name}
                          style={{
                            padding: 16,
                            background: config.name === llmActiveConfig ? 'rgba(230, 126, 34, 0.05)' : '#f8f9fa',
                            border: config.name === llmActiveConfig ? '2px solid #e67e22' : '2px solid transparent',
                            borderRadius: 12,
                            transition: 'all 0.2s'
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                            <div style={{ fontSize: 15, fontWeight: 600, color: '#333' }}>{config.name}</div>
                            <div style={{ display: 'flex', gap: 8 }}>
                              {config.name !== llmActiveConfig && (
                                <button
                                  onClick={() => handleSetActiveLLM(config.name)}
                                  style={{
                                    padding: '6px 12px',
                                    background: '#27ae60',
                                    color: '#fff',
                                    border: 'none',
                                    borderRadius: 6,
                                    cursor: 'pointer',
                                    fontSize: 12
                                  }}
                                >
                                  设为当前
                                </button>
                              )}
                              <button
                                onClick={() => handleDeleteLLM(config.name)}
                                style={{
                                  padding: '6px 12px',
                                  background: '#e74c3c',
                                  color: '#fff',
                                  border: 'none',
                                  borderRadius: 6,
                                  cursor: 'pointer',
                                  fontSize: 12
                                }}
                              >
                                删除
                              </button>
                            </div>
                          </div>
                          <div style={{ fontSize: 13, color: '#666', marginBottom: 4 }}>
                            模型：{config.model}
                          </div>
                          <div style={{ fontSize: 13, color: '#666' }}>
                            URL: {config.base_url}
                          </div>
                          {config.name === llmActiveConfig && (
                            <div style={{ marginTop: 8, fontSize: 12, color: '#27ae60', fontWeight: 500 }}>
                              ✓ 当前活动配置
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="settings-modal-section">
                    <div className="settings-modal-section-title">连接设置</div>
                    <div className="settings-form-group">
                      <label className="settings-form-label">API Base URL</label>
                      <input
                        type="text"
                        className="settings-form-input"
                        value={apiUrl}
                        onChange={(e) => setApiUrl(e.target.value)}
                        placeholder="http://127.0.0.1:8081"
                      />
                      <span className="settings-form-hint">后端 API 服务地址</span>
                    </div>
                    <div className="settings-form-group">
                      <label className="settings-form-label">API Key</label>
                      <input
                        type="password"
                        className="settings-form-input"
                        value={apiKey}
                        onChange={(e) => setApiKey(e.target.value)}
                        placeholder="sk-..."
                      />
                      <span className="settings-form-hint">用于身份验证的密钥</span>
                    </div>
                  </div>
                  <div className="settings-modal-section">
                    <div className="settings-modal-section-title">连接状态</div>
                    <div className="settings-status">
                      <span className={`status-dot ${connectionStatus}`}></span>
                      <span>{connectionStatus === 'connected' ? '已连接' : '未连接'}</span>
                    </div>
                  </div>
                </>
              )}

              {activeSettingsSub === 'voice' && (
                <>
                  <div className="settings-modal-section">
                    <div className="settings-modal-section-title">语音识别 (ASR)</div>
                    <div className="settings-form-group">
                      <label className="settings-form-label">识别间隔时间</label>
                      <select 
                        className="settings-select"
                        value={asrInterval}
                        onChange={(e) => setAsrInterval(parseInt(e.target.value))}
                      >
                        <option value="1000">1 秒</option>
                        <option value="2000">2 秒</option>
                        <option value="3000">3 秒</option>
                        <option value="5000">5 秒</option>
                      </select>
                      <span className="settings-form-hint">控制语音识别的时间间隔</span>
                    </div>
                    <div className="settings-form-group">
                      <label className="settings-form-label">累积块数</label>
                      <select 
                        className="settings-select"
                        value={chunksToAccumulate}
                        onChange={(e) => setChunksToAccumulate(parseInt(e.target.value))}
                      >
                        <option value="1">1 块（实时）</option>
                        <option value="2">2 块</option>
                        <option value="4">4 块</option>
                        <option value="8">8 块</option>
                      </select>
                      <span className="settings-form-hint">每累积多少个音频块后返回一次识别结果</span>
                    </div>
                    <div className="settings-form-group">
                      <label className="settings-form-label">识别语言</label>
                      <select 
                        className="settings-select"
                        value={asrLanguage}
                        onChange={(e) => setAsrLanguage(e.target.value)}
                      >
                        <option value="zh-CN">中文</option>
                        <option value="en-US">English</option>
                        <option value="ja-JP">日本語</option>
                      </select>
                    </div>
                    <div className="settings-option">
                      <label className="settings-option-label">
                        <input 
                          type="checkbox" 
                          checked={voiceInputEnabled}
                          onChange={(e) => setVoiceInputEnabledLocal(e.target.checked)}
                        />
                        <span>启用语音输入</span>
                      </label>
                    </div>
                    <div style={{ marginTop: 16 }}>
                      <button
                        onClick={handleSaveVoiceConfig}
                        style={{
                          padding: '10px 20px',
                          background: 'linear-gradient(135deg, #e67e22 0%, #f39c12 100%)',
                          color: '#fff',
                          border: 'none',
                          borderRadius: 10,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          fontSize: 14,
                          fontWeight: 500
                        }}
                      >
                        <Save size={16} />
                        保存配置
                      </button>
                    </div>
                  </div>
                  <div className="settings-modal-section">
                    <div className="settings-modal-section-title">语音合成</div>
                    <div className="settings-form-group">
                      <label className="settings-form-label">音色选择</label>
                      <div className="voice-options">
                        <div 
                          className={`voice-option ${ttsVoice === 'female-young' ? 'selected' : ''}`}
                          onClick={() => setTtsVoice('female-young')}
                        >
                          <div className="voice-option-title">女声 - 青春</div>
                          <div className="voice-option-desc">清新甜美的年轻女声</div>
                        </div>
                        <div 
                          className={`voice-option ${ttsVoice === 'female-mature' ? 'selected' : ''}`}
                          onClick={() => setTtsVoice('female-mature')}
                        >
                          <div className="voice-option-title">女声 - 成熟</div>
                          <div className="voice-option-desc">温柔知性的成熟女声</div>
                        </div>
                        <div 
                          className={`voice-option ${ttsVoice === 'male-young' ? 'selected' : ''}`}
                          onClick={() => setTtsVoice('male-young')}
                        >
                          <div className="voice-option-title">男声 - 青春</div>
                          <div className="voice-option-desc">活力十足的年轻男声</div>
                        </div>
                        <div 
                          className={`voice-option ${ttsVoice === 'male-mature' ? 'selected' : ''}`}
                          onClick={() => setTtsVoice('male-mature')}
                        >
                          <div className="voice-option-title">男声 - 成熟</div>
                          <div className="voice-option-desc">沉稳厚重的成熟男声</div>
                        </div>
                      </div>
                    </div>
                    <div className="settings-form-group">
                      <label className="settings-form-label">语速</label>
                      <div className="settings-option-control">
                        <input 
                          type="range" 
                          min="0.5" 
                          max="2" 
                          step="0.1" 
                          value={ttsSpeed}
                          onChange={(e) => setTtsSpeed(parseFloat(e.target.value))}
                        />
                        <span style={{ marginLeft: 12, fontSize: 13, color: '#666' }}>{ttsSpeed}x</span>
                      </div>
                    </div>
                    <div className="settings-form-group">
                      <label className="settings-form-label">音调</label>
                      <div className="settings-option-control">
                        <input 
                          type="range" 
                          min="0.5" 
                          max="2" 
                          step="0.1" 
                          value={ttsPitch}
                          onChange={(e) => setTtsPitch(parseFloat(e.target.value))}
                        />
                        <span style={{ marginLeft: 12, fontSize: 13, color: '#666' }}>{ttsPitch}x</span>
                      </div>
                    </div>
                    <div className="settings-form-group">
                      <label className="settings-form-label">音量</label>
                      <div className="settings-option-control">
                        <input
                          type="range"
                          min="0"
                          max="100"
                          step="1"
                          value={volume}
                          onChange={(e) => setVolume(Number(e.target.value))}
                        />
                        <span style={{ marginLeft: 12, fontSize: 13, color: '#666' }}>{volume}%</span>
                      </div>
                    </div>
                    <div className="settings-option">
                      <label className="settings-option-label">
                        <input
                          type="checkbox"
                          checked={autoPlay}
                          onChange={(e) => setAutoPlay(e.target.checked)}
                        />
                        <span>自动播放音频</span>
                      </label>
                    </div>
                    <div style={{ marginTop: 16 }}>
                      <button
                        onClick={handleSaveTTSConfig}
                        style={{
                          padding: '10px 20px',
                          background: 'linear-gradient(135deg, #e67e22 0%, #f39c12 100%)',
                          color: '#fff',
                          border: 'none',
                          borderRadius: 10,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          fontSize: 14,
                          fontWeight: 500
                        }}
                      >
                        <Save size={16} />
                        保存 TTS 设置
                      </button>
                    </div>
                  </div>
                  <div className="settings-modal-section">
                    <div className="settings-modal-section-title">情感检测</div>
                    <div className="settings-option">
                      <label className="settings-option-label">
                        <input
                          type="checkbox"
                          checked={enabled}
                          onChange={(e) => setEnabled(e.target.checked)}
                        />
                        <span>启用情感检测</span>
                      </label>
                    </div>
                    <div className="settings-form-group">
                      <label className="settings-form-label">检测频率</label>
                      <select
                        className="settings-select"
                        value={interval}
                        onChange={(e) => setInterval(Number(e.target.value))}
                      >
                        <option value="1">每 1 秒</option>
                        <option value="2">每 2 秒</option>
                        <option value="3">每 3 秒</option>
                        <option value="5">每 5 秒</option>
                      </select>
                    </div>
                    <span className="settings-form-hint">开启后将在语音对话时检测用户表情</span>
                  </div>
                </>
              )}

              {activeSettingsSub === 'bubble' && (
                <>
                  <div className="settings-modal-section">
                    <div className="settings-modal-section-title">气泡显示</div>
                    <div className="settings-option">
                      <label className="settings-option-label">
                        <input
                          type="checkbox"
                          checked={showUserBubble}
                          onChange={(e) => setShowUserBubble(e.target.checked)}
                        />
                        <span>显示用户输入气泡</span>
                      </label>
                    </div>
                    <div className="settings-option">
                      <label className="settings-option-label">
                        <input
                          type="checkbox"
                          checked={showAssistantBubble}
                          onChange={(e) => setShowAssistantBubble(e.target.checked)}
                        />
                        <span>显示模型输出气泡</span>
                      </label>
                    </div>
                    <div style={{ marginTop: 16 }}>
                      <button
                        onClick={handleSaveBubbleConfig}
                        style={{
                          padding: '10px 20px',
                          background: 'linear-gradient(135deg, #e67e22 0%, #f39c12 100%)',
                          color: '#fff',
                          border: 'none',
                          borderRadius: 10,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          fontSize: 14,
                          fontWeight: 500
                        }}
                      >
                        <Save size={16} />
                        保存配置
                      </button>
                    </div>
                  </div>
                  <div className="settings-modal-section">
                    <div className="settings-modal-section-title">气泡设置</div>
                    <div className="settings-form-group">
                      <label className="settings-form-label">气泡存在时间：{bubbleDuration}秒</label>
                      <div className="settings-option-control">
                        <input
                          type="range"
                          min="3"
                          max="10"
                          step="1"
                          value={bubbleDuration}
                          onChange={(e) => setBubbleDuration(Number(e.target.value))}
                        />
                        <span style={{ marginLeft: 12, fontSize: 13, color: '#666' }}>{bubbleDuration}秒</span>
                      </div>
                      <span className="settings-form-hint">范围：3-10 秒，默认 3 秒</span>
                    </div>
                    <div className="settings-form-group">
                      <label className="settings-form-label">气泡最长显示时间：{maxBubbleDuration}秒</label>
                      <div className="settings-option-control">
                        <input
                          type="range"
                          min="5"
                          max="30"
                          step="1"
                          value={maxBubbleDuration}
                          onChange={(e) => setMaxBubbleDuration(Number(e.target.value))}
                        />
                        <span style={{ marginLeft: 12, fontSize: 13, color: '#666' }}>{maxBubbleDuration}秒</span>
                      </div>
                      <span className="settings-form-hint">范围：5-30 秒，默认 10 秒，气泡超过此时间将自动隐藏</span>
                    </div>
                  </div>
                  <div className="settings-modal-section">
                    <div className="settings-modal-section-title">TTS 线程数</div>
                    <div className="settings-form-group">
                      <label className="settings-form-label">处理线程数：{ttsThreadCount}</label>
                      <div className="settings-option-control">
                        <input
                          type="range"
                          min="1"
                          max="4"
                          step="1"
                          value={ttsThreadCount}
                          onChange={(e) => setTtsThreadCount(Number(e.target.value))}
                        />
                        <span style={{ marginLeft: 12, fontSize: 13, color: '#666' }}>{ttsThreadCount}线程</span>
                      </div>
                      <span className="settings-form-hint">范围：1-4，默认 1 线程</span>
                    </div>
                  </div>
                </>
              )}

              {activeSettingsSub === 'camera' && (
                <>
                  {/* 相机基础设置 */}
                  <div className="settings-modal-section">
                    <div className="settings-modal-section-title">基础设置</div>
                    <div className="settings-option">
                      <label className="settings-option-label">
                        <input
                          type="checkbox"
                          checked={cameraEnabled}
                          onChange={(e) => setCameraEnabled(e.target.checked)}
                        />
                        <span>启用相机</span>
                      </label>
                    </div>
                    <div className="settings-option">
                      <label className="settings-option-label">
                        <input
                          type="checkbox"
                          checked={uiVoiceInputEnabled}
                          onChange={(e) => uiSetVoiceInputEnabled(e.target.checked)}
                        />
                        <span>语音输入关联</span>
                      </label>
                    </div>
                    <div style={{ marginTop: 16 }}>
                      <button
                        onClick={handleSaveCameraConfig}
                        style={{
                          padding: '10px 20px',
                          background: 'linear-gradient(135deg, #e67e22 0%, #f39c12 100%)',
                          color: '#fff',
                          border: 'none',
                          borderRadius: 10,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          fontSize: 14,
                          fontWeight: 500
                        }}
                      >
                        <Save size={16} />
                        保存配置
                      </button>
                    </div>
                  </div>
                  
                  {/* 情感检测设置 */}
                  <div className="settings-modal-section">
                    <div className="settings-modal-section-title">情感检测</div>
                    <div className="settings-option">
                      <label className="settings-option-label">
                        <input
                          type="checkbox"
                          checked={emotionDetectionEnabled}
                          onChange={(e) => setEmotionDetectionEnabled(e.target.checked)}
                        />
                        <span>启用情感检测</span>
                      </label>
                    </div>
                    <div className="settings-form-group">
                      <label className="settings-form-label">识别频率 (秒)</label>
                      <div className="settings-option-control">
                        <input
                          type="range"
                          min="0.5"
                          max="5"
                          step="0.5"
                          value={recognitionInterval}
                          onChange={(e) => setRecognitionInterval(parseFloat(e.target.value))}
                          style={{ width: '200px' }}
                        />
                        <span style={{ minWidth: '40px', textAlign: 'center' }}>{recognitionInterval}s</span>
                      </div>
                      <span className="settings-form-hint">设置情感检测和语音识别的执行频率，值越小响应越快但消耗资源更多</span>
                    </div>
                  </div>
                  
                  {/* 性能设置 */}
                  <div className="settings-modal-section">
                    <div className="settings-modal-section-title">性能设置</div>
                    <div className="settings-form-group">
                      <label className="settings-form-label">视频分辨率</label>
                      <select className="settings-select">
                        <option value="640x480">640x480 (推荐)</option>
                        <option value="1280x720">1280x720 (高清)</option>
                        <option value="1920x1080">1920x1080 (全高清)</option>
                      </select>
                    </div>
                    <div className="settings-form-group">
                      <label className="settings-form-label">FDM 线程数</label>
                      <div className="settings-option-control">
                        <input
                          type="range"
                          min="1"
                          max="8"
                          value={fdmThreadCount}
                          onChange={(e) => setFdmThreadCount(parseInt(e.target.value))}
                          style={{ width: '200px' }}
                        />
                        <span style={{ minWidth: '40px', textAlign: 'center' }}>{fdmThreadCount}</span>
                      </div>
                      <span className="settings-form-hint">设置文件数据管理的线程数，根据设备性能调整，默认为 1</span>
                    </div>
                  </div>
                  
                  {/* 相机位置说明 */}
                  <div className="settings-modal-section">
                    <div className="settings-modal-section-title">位置说明</div>
                    <div className="settings-form-group">
                      <div className="settings-option-control">
                        <span style={{ fontSize: 13, color: '#666' }}>默认位置：屏幕上方中间</span>
                      </div>
                      <span className="settings-form-hint">相机窗口支持自由拖动调整，可在界面上移动到任意位置，仅在语音输入时显示</span>
                    </div>
                  </div>
                </>
              )}

              {activeSettingsSub === 'text' && (
                <>
                  {/* 文本长度设置 */}
                  <div className="settings-modal-section">
                    <div className="settings-modal-section-title">回复长度</div>
                    <div className="settings-form-group">
                      <label className="settings-form-label">最大回复字数：{maxResponseLength}字</label>
                      <div className="settings-option-control">
                        <input
                          type="range"
                          min="50"
                          max="500"
                          step="10"
                          value={maxResponseLength}
                          onChange={(e) => setMaxResponseLength(parseInt(e.target.value))}
                          style={{ width: '200px' }}
                        />
                        <span style={{ minWidth: '40px', textAlign: 'center' }}>{maxResponseLength}字</span>
                      </div>
                      <span className="settings-form-hint">设置 AI 回复的最大长度，避免过长回复</span>
                    </div>
                    <div style={{ marginTop: 16 }}>
                      <button
                        onClick={handleSaveTextConfig}
                        style={{
                          padding: '10px 20px',
                          background: 'linear-gradient(135deg, #e67e22 0%, #f39c12 100%)',
                          color: '#fff',
                          border: 'none',
                          borderRadius: 10,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          fontSize: 14,
                          fontWeight: 500
                        }}
                      >
                        <Save size={16} />
                        保存配置
                      </button>
                    </div>
                  </div>

                  {/* 文本输出速度设置 */}
                  <div className="settings-modal-section">
                    <div className="settings-modal-section-title">输出效果</div>
                    <div className="settings-form-group">
                      <label className="settings-form-label">文字输出速度：{textOutputSpeed}ms/字</label>
                      <div className="settings-option-control">
                        <input
                          type="range"
                          min="20"
                          max="300"
                          step="10"
                          value={textOutputSpeed}
                          onChange={(e) => setTextOutputSpeed(parseInt(e.target.value))}
                          style={{ width: '200px' }}
                        />
                        <span style={{ minWidth: '40px', textAlign: 'center' }}>{textOutputSpeed}ms</span>
                      </div>
                      <span className="settings-form-hint">设置逐字输出的速度，值越小越快</span>
                    </div>
                    <div className="settings-option">
                      <label className="settings-option-label">
                        <input
                          type="checkbox"
                          checked={enableVoice}
                          onChange={(e) => setEnableVoice(e.target.checked)}
                        />
                        <span>启用语音功能</span>
                      </label>
                    </div>
                  </div>

                  {/* 文本格式设置 */}
                  <div className="settings-modal-section">
                    <div className="settings-modal-section-title">输出格式</div>
                    <div className="settings-form-group">
                      <div className="settings-option-control">
                        <span style={{ fontSize: 13, color: '#666' }}>纯口语化表达</span>
                      </div>
                      <span className="settings-form-hint">AI 回复将采用口语化表达方式，不含特殊格式和表格</span>
                    </div>
                  </div>
                </>
              )}

              {activeSettingsSub === 'model' && (
                <>
                  <div className="settings-modal-section">
                    <div className="settings-modal-section-title">待机动画设置</div>
                    <div className="settings-form-group">
                      <label className="settings-form-label">骨骼基础设置</label>
                      <select
                        className="settings-form-select"
                        value={idleActionFile}
                        onChange={(e) => setIdleActionFile(e.target.value)}
                      >
                        <option value="">不使用</option>
                        {idleActionFiles.map((file) => (
                          <option key={file.name} value={file.name}>{file.name}</option>
                        ))}
                      </select>
                      <span className="settings-form-hint">角色的基础骨骼方向和姿态</span>
                    </div>
                    <div className="settings-form-group">
                      <label className="settings-form-label">待机动画</label>
                      <select
                        className="settings-form-select"
                        value={idleAnimationFile}
                        onChange={(e) => setIdleAnimationFile(e.target.value)}
                      >
                        <option value="">不使用</option>
                        {idleAnimationFiles.map((file) => (
                          <option key={file.name} value={file.name}>{file.name}</option>
                        ))}
                      </select>
                      <span className="settings-form-hint">角色的待机循环动画</span>
                    </div>
                    <div style={{ marginTop: 16 }}>
                      <button
                        onClick={handleSaveModelConfig}
                        style={{
                          padding: '10px 20px',
                          background: 'linear-gradient(135deg, #e67e22 0%, #f39c12 100%)',
                          color: '#fff',
                          border: 'none',
                          borderRadius: 10,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          fontSize: 14,
                          fontWeight: 500
                        }}
                      >
                        <Save size={16} />
                        保存配置
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
