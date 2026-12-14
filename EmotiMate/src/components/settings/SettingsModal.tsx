'use client';

import { useState, useCallback, useEffect } from 'react';
import { X, Globe, Key, Mic, MessageCircle, User, Type, Upload, Trash2, Save, Plus } from 'lucide-react';
import { BubbleTab } from './tabs/BubbleTab';
import { TextTab } from './tabs/TextTab';
import { CameraTab } from './tabs/CameraTab';
import { ApiTab } from './tabs/ApiTab';
import { VoiceTab } from './tabs/VoiceTab';
import { KnowledgeTab } from './tabs/KnowledgeTab';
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
                <KnowledgeTab
                  ragEnabled={ragEnabled}
                  similarityThreshold={similarityThreshold}
                  maxRetrievedChunks={maxRetrievedChunks}
                  ragFiles={ragFiles}
                  onRagEnabledChange={setRagEnabled}
                  onSimilarityThresholdChange={setSimilarityThreshold}
                  onMaxRetrievedChunksChange={setMaxRetrievedChunks}
                  onUploadFile={handleUploadRAGFile}
                  onDeleteFile={handleDeleteRAGFile}
                  onSave={handleSaveRAGConfig}
                />
              )}

              {activeSettingsSub === 'api' && (
                <ApiTab
                  llmConfigs={llmConfigs}
                  llmActiveConfig={llmActiveConfig}
                  isAddingLLM={isAddingLLM}
                  newLLMConfig={newLLMConfig}
                  apiUrl={apiUrl}
                  apiKey={apiKey}
                  connectionStatus={connectionStatus}
                  onIsAddingChange={setIsAddingLLM}
                  onNewConfigChange={setNewLLMConfig}
                  onAdd={handleAddLLM}
                  onDelete={handleDeleteLLM}
                  onSetActive={handleSetActiveLLM}
                  onApiUrlChange={setApiUrl}
                  onApiKeyChange={setApiKey}
                />
              )}

              {activeSettingsSub === 'voice' && (
                <VoiceTab
                  asrInterval={asrInterval}
                  chunksToAccumulate={chunksToAccumulate}
                  asrLanguage={asrLanguage}
                  voiceInputEnabled={voiceInputEnabled}
                  ttsVoice={ttsVoice}
                  ttsSpeed={ttsSpeed}
                  ttsPitch={ttsPitch}
                  volume={volume}
                  autoPlay={autoPlay}
                  emotionEnabled={enabled}
                  emotionInterval={interval}
                  onAsrIntervalChange={setAsrInterval}
                  onChunksChange={setChunksToAccumulate}
                  onAsrLanguageChange={setAsrLanguage}
                  onVoiceInputChange={setVoiceInputEnabledLocal}
                  onTtsVoiceChange={setTtsVoice}
                  onTtsSpeedChange={setTtsSpeed}
                  onTtsPitchChange={setTtsPitch}
                  onVolumeChange={setVolume}
                  onAutoPlayChange={setAutoPlay}
                  onEmotionEnabledChange={setEnabled}
                  onEmotionIntervalChange={setInterval}
                  onSaveVoice={handleSaveVoiceConfig}
                  onSaveTts={handleSaveTTSConfig}
                />
              )}

              {activeSettingsSub === 'bubble' && (
                <BubbleTab
                  showUserBubble={showUserBubble}
                  showAssistantBubble={showAssistantBubble}
                  bubbleDuration={bubbleDuration}
                  maxBubbleDuration={maxBubbleDuration}
                  ttsThreadCount={ttsThreadCount}
                  onShowUserBubbleChange={setShowUserBubble}
                  onShowAssistantBubbleChange={setShowAssistantBubble}
                  onBubbleDurationChange={setBubbleDuration}
                  onMaxBubbleDurationChange={setMaxBubbleDuration}
                  onTtsThreadCountChange={setTtsThreadCount}
                  onSave={handleSaveBubbleConfig}
                />
              )}

              {activeSettingsSub === 'camera' && (
                <CameraTab
                  cameraEnabled={cameraEnabled}
                  voiceInputEnabled={uiVoiceInputEnabled}
                  emotionDetectionEnabled={emotionDetectionEnabled}
                  recognitionInterval={recognitionInterval}
                  fdmThreadCount={fdmThreadCount}
                  onCameraEnabledChange={setCameraEnabled}
                  onVoiceInputEnabledChange={uiSetVoiceInputEnabled}
                  onEmotionDetectionEnabledChange={setEmotionDetectionEnabled}
                  onRecognitionIntervalChange={setRecognitionInterval}
                  onFdmThreadCountChange={setFdmThreadCount}
                  onSave={handleSaveCameraConfig}
                />
              )}

              {activeSettingsSub === 'text' && (
                <TextTab
                  maxResponseLength={maxResponseLength}
                  textOutputSpeed={textOutputSpeed}
                  enableVoice={enableVoice}
                  onMaxResponseLengthChange={setMaxResponseLength}
                  onTextOutputSpeedChange={setTextOutputSpeed}
                  onEnableVoiceChange={setEnableVoice}
                  onSave={handleSaveTextConfig}
                />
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
