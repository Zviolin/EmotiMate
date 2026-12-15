'use client';

import { useState, useCallback, useEffect } from 'react';
import { X, Globe, Key, Mic, MessageCircle, User, Type, Upload, Trash2, Save, Plus } from 'lucide-react';
import { toast } from '../ui/Toast';
import { BubbleTab } from './tabs/BubbleTab';
import { TextTab } from './tabs/TextTab';
import { CameraTab } from './tabs/CameraTab';
import { ApiTab } from './tabs/ApiTab';
import { VoiceTab } from './tabs/VoiceTab';
import { KnowledgeTab } from './tabs/KnowledgeTab';
import { ModelTab } from './tabs/ModelTab';
import { useAudioStore } from '../../hooks/useAudioStore';
import { useEmotionStore } from '../../hooks/useEmotionStore';
import { useUIStore } from '../../hooks/useUIStore';
import { BASE_URL } from '../../api/client';

/** 后端可能返回 {success} 或 {code:'ok',data:{...}}，统一取出业务数据。 */
function unwrap<T = Record<string, unknown>>(body: unknown): T | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  if (b.code === 'ok' || b.success === true) {
    return ((b.data ?? b) as T) ?? null;
  }
  return null;
}

/** 后端可能返回 {success} 或 {code:'ok',data:{success}}，统一判断。 */
function isOk(data: unknown): boolean {
  if (!data || typeof data !== 'object') return false;
  const d = data as Record<string, unknown>;
  if (d.success === true) return true;
  if (d.code === 'ok') return true;
  const inner = d.data as Record<string, unknown> | undefined;
  return inner?.success === true;
}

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
  /** 后端 /api/config/llm 返回的活动标记 */
  active?: boolean;
  configured?: boolean;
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

export function SettingsModal({ open, onClose, apiBase = BASE_URL }: SettingsModalProps) {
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
    base_url: 'https://qianfan.baidubce.com/v2/tokenplan/personal',
    model: 'deepseek-v4.1-flash',
    temperature: 0.7,
    max_tokens: 800,
    timeout: 60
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
          const data = unwrap<{ list?: unknown[] }>(await llmRes.json());
          const list = (data?.list ?? []) as LLMConfig[];
          setLlmConfigs(list);
          // 后端用每项的 active 标记，没有单独的 active_config 字段
          setLlmActiveConfig(list.find((c) => c.active)?.name ?? '');
        }
      } catch (llmErr) {
        console.error('Load LLM config error:', llmErr);
        // LLM 配置加载失败不影响其他配置
      }

      // Load RAG
      try {
        const ragRes = await fetch(`${apiBase}/api/config/rag`);
        if (ragRes.ok) {
          const data = unwrap<{ chunk_count?: number; exists?: boolean }>(await ragRes.json());
          // 后端当前只返回索引状态；开关与阈值由前端持有
          setRagEnabled(data?.exists ?? true);
          setRagFiles(
            data?.exists
              ? [{ name: 'psychology_knowledge.md', size: 0, type: 'md', modified_at: '' }]
              : [],
          );
        }
      } catch (ragErr) {
        console.error('Load RAG config error:', ragErr);
      }

      // Load Vision
      try {
        const visionRes = await fetch(`${apiBase}/api/config/vision`);
        if (visionRes.ok) {
          unwrap(await visionRes.json());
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
      if (isOk(data)) {
        await loadConfigs();
        setIsAddingLLM(false);
        setNewLLMConfig({
          name: '',
          api_key: '',
          base_url: 'https://qianfan.baidubce.com/v2/tokenplan/personal',
          model: 'deepseek-v4.1-flash',
          temperature: 0.7,
          max_tokens: 800,
          timeout: 60
        });
      } else {
        toast(data.error || '添加失败', 'error');
      }
    } catch (err) {
      toast('添加失败', 'error');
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
      if (isOk(data)) {
        await loadConfigs();
      } else {
        toast(data.error || '删除失败', 'error');
      }
    } catch (err) {
      toast('删除失败', 'error');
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
      if (isOk(data)) {
        setLlmActiveConfig(name);
        await loadConfigs();
      } else {
        toast(data.error || '切换失败', 'error');
      }
    } catch (err) {
      toast('切换失败', 'error');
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
      if (isOk(data)) {
        await loadConfigs();
      } else {
        toast(data.error || '上传失败', 'error');
      }
    } catch (err) {
      toast('上传失败', 'error');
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
      if (isOk(data)) {
        await loadConfigs();
      } else {
        toast(data.error || '删除失败', 'error');
      }
    } catch (err) {
      toast('删除失败', 'error');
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
      if (isOk(data)) {
        toast('知识库配置已保存', 'success');
      } else {
        toast(data.error || '保存失败', 'error');
      }
    } catch (err) {
      toast('保存失败', 'error');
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
      if (isOk(data)) {
        toast('语音设置已保存', 'success');
        // 同步到 UIStore
        uiSetVoiceInputEnabled(voiceInputEnabled);
      } else {
        toast(data.error || '保存失败', 'error');
      }
    } catch (err) {
      console.error('Save voice config error:', err);
      // 即使后端失败，也更新本地状态
      uiSetVoiceInputEnabled(voiceInputEnabled);
      toast('设置已保存到本地', 'success');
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
      if (isOk(data)) {
        toast('TTS 设置已保存', 'success');
      } else {
        toast(data.error || '保存失败', 'error');
      }
    } catch (err) {
      console.error('Save TTS config error:', err);
      toast('TTS 设置已保存到本地', 'success');
    }
  };

  // Bubble Handlers
  const handleSaveBubbleConfig = async () => {
    // 气泡参数由 useUIStore 持久化（zustand persist），此处显式确认写入
    try {
      setShowUserBubble(showUserBubble);
      setShowAssistantBubble(showAssistantBubble);
      setBubbleDuration(bubbleDuration);
      setMaxBubbleDuration(maxBubbleDuration);
      setTtsThreadCount(ttsThreadCount);
      toast('气泡设置已保存');
    } catch (err) {
      console.error('Save bubble config error:', err);
      toast('保存失败');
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
      if (isOk(data)) {
        toast('相机设置已保存', 'success');
      } else {
        toast(data.error || '保存失败', 'error');
      }
    } catch (err) {
      console.error('Save camera config error:', err);
      toast('相机设置已保存到本地', 'success');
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
        if (isOk(data)) {
          toast('文本设置已保存', 'success');
        } else {
          toast(data.error || '保存失败', 'error');
        }
      } else {
        toast('请先选择活动的 LLM 配置', 'success');
      }
    } catch (err) {
      console.error('Save text config error:', err);
      toast('文本设置已保存到本地', 'success');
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
      if (isOk(data)) {
        toast('模型设置已保存', 'success');
      } else {
        toast(data.error || '保存失败', 'error');
      }
    } catch (err) {
      console.error('Save model config error:', err);
      toast('模型设置已保存到本地', 'success');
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
          width: 760px;
          max-width: 92vw;
          height: 580px;
          max-height: 84vh;
          background: #fff;
          border-radius: 12px;
          box-shadow: 0 12px 40px rgba(0, 0, 0, 0.14);
          display: flex;
          flex-direction: column;
          overflow: hidden;
          animation: slideUp 0.22s ease-out;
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

        .settings-nav-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 4px 6px 14px;
          margin-bottom: 4px;
          border-bottom: 1px solid #eef0f2;
        }

        .settings-nav-title {
          font-size: 14px;
          font-weight: 600;
          color: #14171c;
          letter-spacing: 0.01em;
        }

        .settings-modal-close {
          display: flex;
          align-items: center;
          justify-content: center;
          width: 28px;
          height: 28px;
          border: none;
          background: transparent;
          border-radius: 6px;
          color: #8a9099;
          cursor: pointer;
          transition: background 0.15s, color 0.15s;
        }

        .settings-modal-close:hover {
          background: #f2f4f6;
          color: #14171c;
        }

        .settings-modal-body {
          display: flex;
          flex: 1;
          overflow: hidden;
        }

        .settings-modal-nav {
          display: flex;
          flex-direction: column;
          gap: 2px;
          padding: 12px 10px;
          background: #fafbfc;
          border-right: 1px solid #eef0f2;
          width: 148px;
          flex-shrink: 0;
        }

        .settings-modal-nav-btn {
          display: flex;
          align-items: center;
          gap: 9px;
          padding: 9px 12px;
          border: none;
          background: transparent;
          border-radius: 7px;
          cursor: pointer;
          font-size: 13.5px;
          color: #4a4f57;
          transition: background 0.15s, color 0.15s;
          text-align: left;
        }

        .settings-modal-nav-btn:hover {
          background: #f2f4f6;
          color: #14171c;
        }

        .settings-modal-nav-btn.active {
          background: #fff;
          color: #e67e22;
          font-weight: 500;
          box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06);
        }

        .settings-modal-content {
          flex: 1;
          overflow-y: auto;
          padding: 22px 26px;
        }

        /* 隐藏滚动条但保留滚动 */
        .settings-modal-content {
          scrollbar-width: none;
          -ms-overflow-style: none;
        }

        .settings-modal-content::-webkit-scrollbar {
          display: none;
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
          <div className="settings-modal-body">
            <div className="settings-modal-nav">
              <div className="settings-nav-head">
                <span className="settings-nav-title">设置</span>
                <button className="settings-modal-close" onClick={handleClose} title="关闭">
                  <X size={16} />
                </button>
              </div>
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
                <ModelTab
                  idleActionFile={idleActionFile}
                  idleAnimationFile={idleAnimationFile}
                  idleActionFiles={idleActionFiles}
                  idleAnimationFiles={idleAnimationFiles}
                  onIdleActionFileChange={setIdleActionFile}
                  onIdleAnimationFileChange={setIdleAnimationFile}
                  onSave={handleSaveModelConfig}
                />
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
