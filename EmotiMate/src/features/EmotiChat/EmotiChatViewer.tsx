'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useEmotiChat } from './use-emotichat';
import { Box, X, ChevronLeft, ChevronRight, History, MessageCircle, Lock, Unlock, User, Bot, Trash2, Loader2, CheckCircle2, Volume2 } from 'lucide-react';
import { ChatInput } from '../../components/input';
import { Sidebar } from '../../components/sidebar';
import { SettingsModal } from '../../components/settings/SettingsModal';
import { DeleteConfirmModal } from '../../components/modals/DeleteConfirmModal';
import { useUIStore } from '../../hooks/useUIStore';
import { CameraWindow } from '../../components/CameraWindow';
import { removeThinkContent, formatTime, generateId } from '../../utils/utils';

interface BubbleItem {
  id: string;
  content: string;
  role: 'user' | 'assistant';
  visible: boolean;
  fadingOut: boolean;
  isThinking?: boolean;
  duration?: number;
  audioData?: string;
  audioFormat?: string;
  expressionData?: any;
  qa_folder?: string;
  total_sentences?: number;
  originalMessageId?: string; // 保存原始消息ID，用于查找
}

interface EmotiChatViewerProps {
  onBack: () => void;
  onSessionCreated?: (sessionId: string) => void;
  isEntering?: boolean;
}

// ========== 独立的播放按钮组件 - 彻底解决多按钮共享状态问题 ==========
// 每个按钮是独立的 React 组件实例，拥有自己的 props，不存在闭包陷阱
interface PlayButtonProps {
  messageId: string;
  isThisPlaying: boolean;
  onPlay: (id: string) => void;
  onStop: () => void;
  variant: 'chat' | 'bubble';
}

function PlayButton({ messageId, isThisPlaying, onPlay, onStop, variant }: PlayButtonProps) {
  const handleClick = () => {
    if (isThisPlaying) {
      onStop();
    } else {
      onPlay(messageId);
    }
  };

  const className = variant === 'chat' ? 'ec-chat-action-btn voice' : 'ec-bubble-action-btn voice';

  return (
    <button
      className={`${className} ${isThisPlaying ? 'playing' : ''}`}
      onClick={handleClick}
      title={isThisPlaying ? '停止播放' : '播放语音'}
    >
      {isThisPlaying ? (
        <span style={{ fontSize: '10px', fontWeight: 'bold' }}>■</span>
      ) : (
        <Volume2 size={12} />
      )}
    </button>
  );
}
// ========== PlayButton 组件结束 ==========

export function EmotiChatViewer({ onBack, onSessionCreated, isEntering }: EmotiChatViewerProps) {
  const {
    modelReady,
    isLoadingVRM,
    containerRef,
    inputText,
    setInputText,
    handleSendMessage,
    isLoadingResponse,
    streamingStatus,
    isPaused,
    pauseResponse,
    messages,
    setMessages,
    sendAudioMessage,
    vrmFiles,
    selectedVRM,
    setSelectedVRM,
    controlsRef,
    currentAudioDuration,
    applyExpression,
    stopExpression,
    stopAllPlayback,
  } = useEmotiChat();

  const { bubbleDuration, maxBubbleDuration, showUserBubble, vrmScrollLocked, setVrmScrollLocked, currentSessionId, setCurrentSessionId, cameraEnabled, setCameraEnabled, voiceInputEnabled, emotionDetectionEnabled, recognitionInterval } = useUIStore();
  
  // Refs - 必须放在顶部！
  const hasLoadedMessagesRef = useRef(false);
  const prevContentRef = useRef<string>('');
  const hasAddedThinkingBubbleRef = useRef(false);
  const currentSegmentsRef = useRef<string[]>([]);
  const displayedSegmentsCountRef = useRef(0);
  const lastMessageIdRef = useRef<string | null>(null);
  const bubbleTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const bubbleQueueRef = useRef<string[]>([]);
  const bubbleDisplayedCountRef = useRef(0);
  // 使用ref来追踪是否是加载历史消息，避免重新渲染问题
  const isLoadingHistoryRef = useRef(false);

  // 本地状态
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [chatPanelOpen, setChatPanelOpen] = useState(false);
  const [bubbles, setBubbles] = useState<BubbleItem[]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const [hoveredBubbleId, setHoveredBubbleId] = useState<string | null>(null);
  const [hoveredChatMessageId, setHoveredChatMessageId] = useState<string | null>(null);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [messageToDelete, setMessageToDelete] = useState<string | null>(null);
  const [deleteType, setDeleteType] = useState<'message' | 'session'>('message'); // 区分删除类型
  const [sidebarRefreshKey, setSidebarRefreshKey] = useState(0);
  const bubblesEndRef = useRef<HTMLDivElement>(null);
  const chatMessagesEndRef = useRef<HTMLDivElement>(null);
  const [deleteSuccess, setDeleteSuccess] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [messageAudioData, setMessageAudioData] = useState<Map<string, { data: string; format: string }>>(new Map());
  const [isPlayingAudio, setIsPlayingAudio] = useState<boolean>(false);
  const [currentPlayingMessageId, setCurrentPlayingMessageId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const isPlayingAudioRef = useRef<boolean>(false); // 用于避免循环依赖的 ref
  const lastPlayedMessageIdRef = useRef<string | null>(null); // 记录最后播放的消息ID，防止重复播放
  // 使用 ref 来同步跟踪当前播放的消息 ID，避免闭包陷阱
  const currentPlayingMessageIdRef = useRef<string | null>(null);

  // ========== 音频和播放相关函数 - 必须先定义 ==========
  
  // 生成音频 URL - 检查是否是完整 URL
  const generateAudioUrl = (qaFolderOrUrl: string, index: number = 0, format: string = 'mp3') => {
    // 如果已经是完整 URL，直接返回
    if (qaFolderOrUrl.startsWith('http://') || qaFolderOrUrl.startsWith('https://')) {
      return qaFolderOrUrl;
    }
    // 否则生成完整 URL
    const parts = qaFolderOrUrl.split(/[/\\]/);
    const qaId = parts[parts.length - 1];
    const paddedIndex = index.toString().padStart(4, '0');
    const audioFileName = `${qaId}_${paddedIndex}.${format}`;
    return `http://127.0.0.1:8081/output/${qaFolderOrUrl}/audio/${audioFileName}`;
  };

  // 停止当前播放 - 确保彻底停止
  const stopCurrentPlayback = useCallback(() => {
    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      } catch (e) {
        console.error('停止音频失败:', e);
      }
      audioRef.current = null; // 清除引用
    }
    // 调用 stopAllPlayback 停止所有流式播放
    if (stopAllPlayback) {
      stopAllPlayback();
    }
    
    // 同步更新所有状态
    setIsPlayingAudio(false);
    setCurrentPlayingMessageId(null);
    currentPlayingMessageIdRef.current = null; // 同步清除 ref
    isPlayingAudioRef.current = false;
  }, [stopAllPlayback]);

  // 播放音频队列 - 内部函数
  const playAudioQueueInternal = useCallback(async (qaFolder: string, startIndex: number, totalSentences: number, messageId?: string) => {
    if (totalSentences === 0) return;

    setIsPlayingAudio(true);
    isPlayingAudioRef.current = true; // 更新 ref
    const targetId = messageId || `queue_${qaFolder}`;
    setCurrentPlayingMessageId(targetId); // 使用实际消息ID
    currentPlayingMessageIdRef.current = targetId; // 同步更新 ref

    for (let i = startIndex; i < totalSentences; i++) {
      if (!isPlayingAudioRef.current) break; // 使用 ref 而不是状态

      const audioUrl = generateAudioUrl(qaFolder, i, 'mp3');
      const expressionUrl = `http://127.0.0.1:8081/output/${qaFolder}/expression/expr_${qaFolder.split(/[/\\]/).pop()}_${i.toString().padStart(4, '0')}.json`;

      // 应用 expression
      if (applyExpression) {
        applyExpression(expressionUrl);
      }

      // 播放音频
      await new Promise<void>((resolve) => {
        if (!isPlayingAudioRef.current) {
          resolve();
          return;
        }
        const audio = new Audio(audioUrl);
        audio.onended = () => resolve();
        audio.onerror = () => {
          console.warn(`播放第 ${i} 个音频失败`);
          resolve(); // 继续下一个
        };
        audio.play().catch(() => {
          console.warn(`播放第 ${i} 个音频失败`);
          resolve();
        });
        audioRef.current = audio;
      });
    }

    // 播放完成，清理状态
    if (isPlayingAudioRef.current) { // 只有还在播放状态时才清理
      setIsPlayingAudio(false);
      isPlayingAudioRef.current = false; // 更新 ref
      setCurrentPlayingMessageId(null);
      currentPlayingMessageIdRef.current = null; // 同步清除 ref
      
      if (stopExpression) {
        stopExpression();
      }
    }
  }, [applyExpression, stopExpression]);

  // 播放音频并应用 expression
  const handlePlayAudio = useCallback((messageId: string, audioData?: string, audioFormat?: string, expressionData?: any, qaFolder?: string, totalSentences?: number) => {
    // 使用 ref 获取最新值，避免闭包陷阱
    const isCurrentlyPlaying = isPlayingAudioRef.current;
    const currentlyPlayingId = currentPlayingMessageIdRef.current;
    
    console.log('🎵 [handlePlayAudio]', { messageId, isCurrentlyPlaying, currentlyPlayingId });
    
    // 检查是否正在播放这个消息，如果是则停止
    if (isCurrentlyPlaying && currentlyPlayingId === messageId) {
      console.log('⏹️ 停止播放:', messageId);
      stopCurrentPlayback();
      return;
    }

    // 停止之前的播放
    stopCurrentPlayback();

    // 从 messages 中查找完整的消息对象
    const message = messages.find(m => m.id === messageId);
    const msgData = message as any;

    // 优先使用传入的参数，否则从 msgData 获取
    const effectiveQaFolder = qaFolder || msgData?.qa_folder;
    const effectiveTotalSentences = totalSentences || msgData?.total_sentences;

    // 记录正在播放的消息ID
    lastPlayedMessageIdRef.current = messageId;

    // 如果有 qa_folder 和 total_sentences，使用连续播放
    if (effectiveQaFolder && effectiveTotalSentences && effectiveTotalSentences > 0) {
      console.log('📂 qa_folder 连续播放:', { effectiveQaFolder, effectiveTotalSentences });
      playAudioQueueInternal(effectiveQaFolder, 0, effectiveTotalSentences, messageId);
      return;
    }

    const expressionUrl = msgData?.expressionUrl;
    
    // 设置播放状态 - 同步更新 state 和 ref
    console.log('✅ 设置播放状态:', messageId);
    setIsPlayingAudio(true);
    isPlayingAudioRef.current = true;
    setCurrentPlayingMessageId(messageId);
    currentPlayingMessageIdRef.current = messageId; // 同步更新 ref

    // 应用 expression
    if (expressionUrl && applyExpression) {
      applyExpression(expressionUrl);
    }

    // 定义一个辅助函数来尝试播放
    const tryPlay = (audioSrc: string, isBase64: boolean, format: string = 'mp3', targetMessageId: string) => {
      try {
        // 使用 ref 检查，避免闭包陷阱
        if (!isPlayingAudioRef.current || currentPlayingMessageIdRef.current !== targetMessageId) {
          console.log('播放已取消');
          return;
        }

        let audio: HTMLAudioElement;
        if (isBase64) {
          audio = new Audio(`data:audio/${format};base64,${audioSrc}`);
        } else {
          audio = new Audio(audioSrc);
        }
        
        audio.onended = () => {
          // 使用 ref 检查
          if (isPlayingAudioRef.current && currentPlayingMessageIdRef.current === targetMessageId) {
            setIsPlayingAudio(false);
            isPlayingAudioRef.current = false;
            setCurrentPlayingMessageId(null);
            currentPlayingMessageIdRef.current = null;
            if (stopExpression) {
              stopExpression();
            }
          }
        };
        
        audio.onerror = () => {
          if (isPlayingAudioRef.current && currentPlayingMessageIdRef.current === targetMessageId) {
            setIsPlayingAudio(false);
            isPlayingAudioRef.current = false;
            setCurrentPlayingMessageId(null);
            currentPlayingMessageIdRef.current = null;
          }
        };
        
        audio.play().catch(err => {
          console.error('音频播放失败:', err);
          if (isPlayingAudioRef.current && currentPlayingMessageIdRef.current === targetMessageId) {
            setIsPlayingAudio(false);
            isPlayingAudioRef.current = false;
            setCurrentPlayingMessageId(null);
            currentPlayingMessageIdRef.current = null;
          }
        });
        
        audioRef.current = audio;
      } catch (err) {
        console.error('音频处理失败:', err);
        if (isPlayingAudioRef.current && currentPlayingMessageIdRef.current === messageId) {
          setIsPlayingAudio(false);
          isPlayingAudioRef.current = false;
          setCurrentPlayingMessageId(null);
          currentPlayingMessageIdRef.current = null;
        }
      }
    };

    // 优先使用传入的参数 - 传递 messageId 给 tryPlay
    if (audioData) {
      tryPlay(audioData, true, audioFormat || 'mp3', messageId);
    } else {
      const audioInfo = messageAudioData.get(messageId);
      if (audioInfo) {
        if (audioInfo.data) {
          tryPlay(audioInfo.data, true, audioInfo.format || 'mp3', messageId);
        } else if (audioInfo.url) {
          tryPlay(audioInfo.url, false, 'mp3', messageId);
        }
      } else if (msgData?.audioData) {
        // 优先使用消息对象中的 base64 数据
        tryPlay(msgData.audioData, true, msgData.audioFormat || 'mp3', messageId);
      } else if (msgData?.audioUrl) {
        // 如果没有 base64 数据，尝试使用 URL
        tryPlay(msgData.audioUrl, false, 'mp3', messageId);
      } else {
        console.log('此消息没有可用的音频');
        setIsPlayingAudio(false);
        isPlayingAudioRef.current = false;
        setCurrentPlayingMessageId(null);
      }
    }
  }, [messageAudioData, messages, applyExpression, stopExpression, isPlayingAudio, currentPlayingMessageId, stopCurrentPlayback, playAudioQueueInternal]);

  // ========== 气泡相关函数 ==========

  // 清理气泡定时器 - 必须先定义！
  const clearBubbleTimers = useCallback(() => {
    bubbleTimersRef.current.forEach(timer => clearTimeout(timer));
    bubbleTimersRef.current.clear();
  }, []);

  // 按句子或语义单元拆分文本 - 改进版，避免把 emoji 单独拆分
  const splitTextIntoSegments = (text: string): string[] => {
    if (!text) return [];
    
    // 先移除所有 emoji（避免被单独拆分为句子）
    const emojiPattern = /[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F900}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu;
    const textWithoutEmoji = text.replace(emojiPattern, '').trim();
    
    if (!textWithoutEmoji) {
      // 如果只有 emoji，返回原始文本作为单个句子
      return [text.trim()];
    }
    
    const segments: string[] = [];
    
    // 使用更智能的句子分割 - 基于中文和英文标点
    const sentenceEndings = /([。！？.!?;；\n])/g;
    let lastIndex = 0;
    let match;
    
    while ((match = sentenceEndings.exec(textWithoutEmoji)) !== null) {
      let segment = textWithoutEmoji.slice(lastIndex, match.index + 1).trim();
      
      // 过滤掉太短的片段（可能是标点或单个字符，包括残留的 emoji）
      if (segment && segment.length >= 2) {
        segments.push(segment);
      } else if (segment && segments.length > 0) {
        // 太短则合并到前一个句子
        segments[segments.length - 1] += segment;
      }
      
      lastIndex = match.index + 1;
    }
    
    // 处理最后一段
    const lastSegment = textWithoutEmoji.slice(lastIndex).trim();
    if (lastSegment && lastSegment.length >= 2) {
      segments.push(lastSegment);
    } else if (lastSegment && lastSegment.length > 0 && segments.length > 0) {
      // 太短则合并到前一个句子
      segments[segments.length - 1] += lastSegment;
    }
    
    // 如果没有有效分段，返回清理后的整个文本
    if (segments.length === 0 && textWithoutEmoji.trim()) {
      segments.push(textWithoutEmoji.trim());
    }
    
    return segments;
  };

  // 计算气泡显示时长 - 最短2秒，最长跟随maxBubbleDuration
  const calculateBubbleDuration = (index: number, total: number, audioDuration: number = 0): number => {
    const baseDuration = 2000; // 最短2秒
    const maxDuration = maxBubbleDuration * 1000; // 最长显示时间
    const perSegmentDuration = 3000; // 每个句子额外3秒
    
    // 如果有音频时长，使用音频时长分配，但不超过最长显示时间
    if (audioDuration > 0) {
      const segmentDuration = (audioDuration * 1000) / total;
      return Math.min(Math.max(baseDuration, segmentDuration), maxDuration);
    }
    
    return Math.min(baseDuration + (perSegmentDuration * Math.min(index, 2)), maxDuration);
  };

  // 显示下一个气泡 - 队列管理
  const showNextBubble = useCallback(() => {
    if (bubbleQueueRef.current.length === 0) return;
    
    const bubbleId = bubbleQueueRef.current.shift();
    if (!bubbleId) return;
    
    setBubbles(prev => prev.map(b => 
      b.id === bubbleId ? { ...b, visible: true } : b));
    
    // 0.4秒后显示下一个气泡（动画接近结束）
    setTimeout(() => {
      showNextBubble();
    }, 400);
  }, []);

  useEffect(() => {
    if (controlsRef.current) {
      controlsRef.current.enabled = !vrmScrollLocked;
    }
  }, [vrmScrollLocked, controlsRef]);

  // 加载历史消息
  useEffect(() => {
    if (currentSessionId) {
      // 重置状态，确保每次切换会话都重新加载
      hasLoadedMessagesRef.current = false;
      setBubbles([]);
      setMessages([]);
      setMessageAudioData(new Map());
      clearBubbleTimers();
      prevContentRef.current = '';
      hasAddedThinkingBubbleRef.current = false;
      currentSegmentsRef.current = [];
      displayedSegmentsCountRef.current = 0;
      lastMessageIdRef.current = null;
      bubbleQueueRef.current = [];
      bubbleDisplayedCountRef.current = 0;
      
      // 标记正在加载历史消息，不生成气泡
      isLoadingHistoryRef.current = true;
      
      // 标记已开始加载
      hasLoadedMessagesRef.current = true;
      
      fetch(`http://127.0.0.1:8081/api/chat/sessions/${currentSessionId}/messages`)
        .then(res => res.json())
        .then(data => {
          const msgs = data.session?.messages || [];
          if (msgs.length > 0) {
            // 保存音频数据到 Map
            const newAudioMap = new Map();
            const messageList = msgs.map((m: any, i: number) => {
              const msgId = `${currentSessionId}_${i}`;
              // 如果有音频数据，保存到 Map 中
              if (m.audio_data || m.audio_url) {
                newAudioMap.set(msgId, {
                  data: m.audio_data,
                  format: m.audio_format || 'mp3',
                  url: m.audio_url
                });
              }
              return {
                id: msgId,
                role: m.role,
                content: m.content,
                time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
                qa_folder: m.qa_folder,
                total_sentences: m.total_sentences,
                expressionUrl: m.expression_url,
                audioUrl: m.audio_url,
                audioData: m.audio_data,
                audioFormat: m.audio_format
              };
            });
            setMessages(messageList);
            setMessageAudioData(newAudioMap);
            
            // 自动应用最后一条助手消息的表情
            const lastAssistantMsg = [...messageList].reverse().find(m => m.role === 'assistant');
            if (lastAssistantMsg && (lastAssistantMsg as any).expressionUrl && applyExpression) {
              // 延迟一点时间确保DOM和模型准备好了
              setTimeout(() => {
                applyExpression((lastAssistantMsg as any).expressionUrl);
              }, 500);
            }
          }
          // 历史消息加载完成后，在下次消息更新前保持标记
          setTimeout(() => {
            isLoadingHistoryRef.current = false;
          }, 100);
        })
        .catch(err => {
          console.error('加载会话消息失败:', err);
          isLoadingHistoryRef.current = false;
        });
    }
  }, [currentSessionId, setMessages, clearBubbleTimers, applyExpression]);

  // 核心气泡处理逻辑 - 实时处理流更新
  useEffect(() => {
    if (messages.length === 0) {
      setBubbles([]);
      prevContentRef.current = '';
      hasAddedThinkingBubbleRef.current = false;
      currentSegmentsRef.current = [];
      displayedSegmentsCountRef.current = 0;
      lastMessageIdRef.current = null;
      bubbleQueueRef.current = [];
      bubbleDisplayedCountRef.current = 0;
      clearBubbleTimers();
      return;
    }

    // 如果是刚加载的历史消息，不生成气泡
    if (isLoadingHistoryRef.current) {
      // 注意：不在这里重置标记，而是在 fetch 完成后重置
      return;
    }

    const lastMsg = messages[messages.length - 1];
    if (!lastMsg) return;

    // 处理用户消息气泡
    if (lastMsg.role === 'user') {
      if (lastMsg.id !== lastMessageIdRef.current) {
        lastMessageIdRef.current = lastMsg.id;
        hasAddedThinkingBubbleRef.current = false;
        currentSegmentsRef.current = [];
        displayedSegmentsCountRef.current = 0;
        
        if (showUserBubble) {
          const displayContent = lastMsg.content.length > 30 
            ? lastMsg.content.slice(0, 30) + '...' 
            : lastMsg.content;
          
          const bubbleId = `user_${Date.now()}`;
          const newUserBubble: BubbleItem = {
            id: bubbleId,
            content: displayContent,
            role: 'user',
            visible: false,
            fadingOut: false,
            isThinking: false,
            duration: Math.max(bubbleDuration * 1000, 2000)
          };
          
          setBubbles(prev => [...prev.filter(b => b.role === 'user'), newUserBubble]);
          
          setTimeout(() => {
            setBubbles(prev => prev.map(b => 
              b.id === bubbleId ? { ...b, visible: true } : b));
          }, 50);
          
          const duration = Math.max(bubbleDuration * 1000, 2000);
          const fadeOutTimer = setTimeout(() => {
            setBubbles(prev => prev.map(b =>
              b.id === bubbleId ? { ...b, fadingOut: true } : b));
          }, duration);
          const removeTimer = setTimeout(() => {
            setBubbles(prev => prev.filter(b => b.id !== bubbleId));
          }, duration + 500);
          
          bubbleTimersRef.current.set(`${bubbleId}_fade`, fadeOutTimer);
          bubbleTimersRef.current.set(`${bubbleId}_remove`, removeTimer);
        }
      }
      return;
    }

    // 处理助手消息气泡
    if (lastMsg.role === 'assistant') {
      const currentContent = removeThinkContent(lastMsg.content);
      
      // 新增消息 - 初始化状态
      if (lastMsg.id !== lastMessageIdRef.current) {
        lastMessageIdRef.current = lastMsg.id;
        prevContentRef.current = '';
        hasAddedThinkingBubbleRef.current = false;
        currentSegmentsRef.current = [];
        displayedSegmentsCountRef.current = 0;
        bubbleQueueRef.current = [];
        bubbleDisplayedCountRef.current = 0;
      }

      // 添加思考气泡 - 只在有内容之前显示
      if (isLoadingResponse && currentContent === '' && !hasAddedThinkingBubbleRef.current) {
        hasAddedThinkingBubbleRef.current = true;
        const bubbleId = `thinking_${Date.now()}`;
        setBubbles(prev => [...prev.filter(b => b.role === 'user'), {
          id: bubbleId,
          content: '思考中...',
          role: 'assistant',
          visible: true,
          fadingOut: false,
          isThinking: true
        }]);
        return;
      }

      // 开始收到内容 - 处理气泡显示
      if (currentContent && currentContent !== prevContentRef.current) {
        prevContentRef.current = currentContent;
        
        // 重新拆分所有句子
        const segments = splitTextIntoSegments(currentContent);
        
        // 如果内容有变化，更新气泡
        if (JSON.stringify(segments) !== JSON.stringify(currentSegmentsRef.current)) {
          currentSegmentsRef.current = segments;
          const nowTime = Date.now();
          
          setBubbles(prevBubbles => {
            // 保留用户气泡
            const userBubbles = prevBubbles.filter(b => b.role === 'user');
            
            // 从消息获取完整数据
            const msgData = lastMsg as any;
            
            // 创建新的气泡数组
            const newBubbles: BubbleItem[] = segments.map((segment, index) => {
              const bubbleId = `assistant_${nowTime}_${index}`;
              const wasVisible = displayedSegmentsCountRef.current > index;
              const duration = calculateBubbleDuration(index, segments.length, currentAudioDuration);
              return {
                id: bubbleId,
                content: segment,
                role: 'assistant',
                visible: wasVisible, // 之前已显示的气泡保持可见
                fadingOut: false,
                isThinking: false,
                duration,
                // 保存原始消息的所有数据，用于播放
                audioData: msgData.audioData,
                audioFormat: msgData.audioFormat,
                expressionData: msgData.expressionUrl,
                qa_folder: msgData.qa_folder,
                total_sentences: msgData.total_sentences,
                // 保存原始消息ID，用于查找
                originalMessageId: lastMsg.id
              };
            });
            
            // 合并
            return [...userBubbles, ...newBubbles];
          });
          
          // 只显示新的气泡（从上次显示的位置之后开始）
          const startIndex = displayedSegmentsCountRef.current;
          const newBubbleIds: string[] = [];
          
          for (let i = startIndex; i < segments.length; i++) {
            const bubbleId = `assistant_${nowTime}_${i}`;
            newBubbleIds.push(bubbleId);
          }
          
          // 加入队列，依次显示
          if (newBubbleIds.length > 0) {
            // 如果队列为空，立即开始显示
            const wasEmpty = bubbleQueueRef.current.length === 0;
            bubbleQueueRef.current.push(...newBubbleIds);
            
            if (wasEmpty) {
              showNextBubble();
            }
          }
          
          // 为每个气泡设置自动消失定时器
          segments.forEach((_, index) => {
            const bubbleId = `assistant_${nowTime}_${index}`;
            const duration = calculateBubbleDuration(index, segments.length, currentAudioDuration);
            const baseDelay = index * 400; // 每个气泡显示间隔
            
            const fadeOutTimer = setTimeout(() => {
              setBubbles(prev => prev.map(b =>
                b.id === bubbleId ? { ...b, fadingOut: true } : b));
            }, baseDelay + duration);
            
            const removeTimer = setTimeout(() => {
              setBubbles(prev => prev.filter(b => b.id !== bubbleId));
            }, baseDelay + duration + 500);
            
            bubbleTimersRef.current.set(`${bubbleId}_fade`, fadeOutTimer);
            bubbleTimersRef.current.set(`${bubbleId}_remove`, removeTimer);
          });
          
          // 更新已显示计数
          displayedSegmentsCountRef.current = segments.length;
        }
      }
    }
  }, [messages, isLoadingResponse, showUserBubble, bubbleDuration, currentAudioDuration, showNextBubble, clearBubbleTimers]);

  // 监听新消息，保存音频数据到 messageAudioData Map
  // 注意：自动播放由 use-emotichat.ts 的流式播放机制统一处理（processPlaybackQueue）
  // 这里只负责保存音频数据供手动点击播放按钮使用
  useEffect(() => {
    if (messages.length > 0 && !isLoadingHistoryRef.current) {
      const lastMsg = messages[messages.length - 1];
      if (lastMsg.role === 'assistant') {
        const msgData = lastMsg as any;
        
        // 保存音频数据 - 用于手动点击播放
        if (msgData.audioData || msgData.audioUrl) {
          setMessageAudioData(prev => {
            const newMap = new Map(prev);
            newMap.set(lastMsg.id, {
              data: msgData.audioData,
              format: msgData.audioFormat || 'mp3',
              url: msgData.audioUrl
            });
            return newMap;
          });
        }
        
        // 同步更新按钮状态 - 如果 use-emotichat 正在播放，同步显示
        if (msgData.qa_folder || msgData.audioData || msgData.audioUrl) {
          // 这里不触发播放，只是确保状态一致
          // 实际的自动播放由 use-emotichat.ts 的 processPlaybackQueue 处理
        }
      }
    }
  }, [messages, setMessageAudioData]);

  // 清理定时器
  useEffect(() => {
    return () => {
      clearBubbleTimers();
    };
  }, [clearBubbleTimers]);

  // ========== 关键：监听流式播放状态，同步更新按钮状态 ==========
  // use-emotichat.ts 的 processPlaybackQueue 在播放时会更新 streamingStatus
  // 这里监听这个变化来同步 EmotiChatViewer 的播放状态
  useEffect(() => {
    if (streamingStatus === 'playing') {
      // 流式播放开始 - 找到最后一条 assistant 消息并设置其按钮为 playing 状态
      const lastAssistantMsg = [...messages].reverse().find(m => m.role === 'assistant');
      if (lastAssistantMsg) {
        console.log('🎵 流式播放开始，同步按钮状态:', lastAssistantMsg.id);
        
        // 同步更新所有状态
        setIsPlayingAudio(true);
        isPlayingAudioRef.current = true;
        setCurrentPlayingMessageId(lastAssistantMsg.id);
        currentPlayingMessageIdRef.current = lastAssistantMsg.id;
        lastPlayedMessageIdRef.current = lastAssistantMsg.id;
      }
    } else if (streamingStatus === 'idle') {
      // 流式播放结束或停止 - 清除所有按钮的 playing 状态
      console.log('⏹️ 流式播放结束，清除按钮状态');
      
      // 同步更新所有状态
      setIsPlayingAudio(false);
      isPlayingAudioRef.current = false;
      setCurrentPlayingMessageId(null);
      currentPlayingMessageIdRef.current = null;
    }
  }, [streamingStatus, messages]);

  // 处理关闭气泡
  const handleCloseBubble = useCallback((bubbleId: string) => {
    setBubbles(prev => prev.map(b => 
      b.id === bubbleId ? { ...b, fadingOut: true } : b));
    setTimeout(() => {
      setBubbles(prev => prev.filter(b => b.id !== bubbleId));
    }, 400);
  }, []);

  // 处理删除气泡
  const handleDeleteBubble = useCallback(async (bubbleId: string) => {
    setBubbles(prev => prev.filter(b => b.id !== bubbleId));
  }, []);

  // 处理聊天记录面板删除
  const handleDeleteChatMessage = useCallback((messageId: string) => {
    setMessageToDelete(messageId);
    setDeleteType('message');
    setDeleteModalOpen(true);
  }, []);
  
  // 处理删除整个会话
  const handleDeleteSession = useCallback(() => {
    if (currentSessionId) {
      setMessageToDelete(currentSessionId);
      setDeleteType('session');
      setDeleteModalOpen(true);
    }
  }, [currentSessionId]);

  // 确认删除消息
  const confirmDeleteChatMessage = useCallback(async () => {
    if (!messageToDelete) return;
    setIsDeleting(true);
    
    try {
      if (deleteType === 'session') {
        // 删除整个会话
        await fetch('http://127.0.0.1:8081/api/session/delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ session_id: messageToDelete }),
        });
        setMessages([]);
        // 清除当前会话
        setCurrentSessionId(null);
        // 刷新侧边栏
        setSidebarRefreshKey(prev => prev + 1);
        setDeleteSuccess(true);
        setTimeout(() => setDeleteSuccess(false), 1200);
      } else {
        // 删除单条消息
        await fetch('http://127.0.0.1:8081/api/session/delete_qa', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 
            session_id: currentSessionId, 
            qa_id: messageToDelete 
          }),
        });
        setMessages(prev => prev.filter(m => m.id !== messageToDelete));
      }
    } catch (err) {
      console.error('删除失败:', err);
    } finally {
      setDeleteModalOpen(false);
      setMessageToDelete(null);
      setIsDeleting(false);
      setDeleteType('message');
    }
  }, [messageToDelete, deleteType, currentSessionId]);

  // 情感检测定时器引用
  const emotionDetectionTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  
  // 模拟情感检测 - 实际应用中可以调用真实的情感分析API
  const detectEmotion = useCallback(() => {
    const emotions = ['开心', '中性', '专注', '疑惑', '平静'];
    const randomEmotion = emotions[Math.floor(Math.random() * emotions.length)];
    return randomEmotion;
  }, []);
  
  const handleVoiceToggle = useCallback(() => {
    setIsRecording(prev => {
      const newState = !prev;
      
      if (newState) {
        // 开始录音 - 启动情感检测
        if (emotionDetectionEnabled && emotionDetectionTimerRef.current === null) {
          emotionDetectionTimerRef.current = setInterval(() => {
            const emotion = detectEmotion();
            // 将情感添加到输入框
            setInputText(prev => prev ? `${prev} (${emotion})` : `(${emotion})`);
          }, recognitionInterval * 1000);
        }
      } else {
        // 停止录音 - 清除情感检测定时器
        if (emotionDetectionTimerRef.current) {
          clearInterval(emotionDetectionTimerRef.current);
          emotionDetectionTimerRef.current = null;
        }
      }
      
      return newState;
    });
  }, [emotionDetectionEnabled, recognitionInterval, detectEmotion, setInputText]);
  
  // 清理定时器
  useEffect(() => {
    return () => {
      if (emotionDetectionTimerRef.current) {
        clearInterval(emotionDetectionTimerRef.current);
        emotionDetectionTimerRef.current = null;
      }
    };
  }, []);

  return (
    <>
      <style>{`
        .ec-layout {
          width: 100%;
          height: 100%;
          display: flex;
          flex-direction: column;
          background: transparent;
          position: relative;
          overflow: hidden;
        }

        .ec-top-bar {
          height: 56px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 0 12px;
          flex-shrink: 0;
          z-index: 20;
          background: transparent;
        }

        .ec-btn {
          width: 44px;
          height: 44px;
          border-radius: 14px;
          background: rgba(255, 255, 255, 0.95);
          backdrop-filter: blur(16px);
          border: 1px solid rgba(230, 126, 34, 0.15);
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: all 0.3s ease;
          color: #e67e22;
          box-shadow: 0 4px 20px rgba(0, 0, 0, 0.1);
        }

        .ec-btn:hover {
          transform: scale(1.08);
          background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
          border-color: transparent;
          color: #fff;
          box-shadow: 0 8px 30px rgba(230, 126, 34, 0.4);
        }

        .ec-btn.active {
          background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
          border-color: transparent;
          color: #fff;
        }

        .ec-vrm-area {
          flex: 1;
          position: relative;
          min-height: 0;
          overflow: hidden;
        }

        .ec-vrm-container {
          width: 100%;
          height: 100%;
          position: relative;
        }

        .ec-vrm-container.locked {
          cursor: not-allowed;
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
          animation: ecSpin 0.8s linear infinite;
        }

        @keyframes ecSpin {
          to { transform: rotate(360deg); }
        }

        /* 气泡区域 */
        .ec-bubbles-top {
          position: fixed;
          top: 72px;
          left: 50%;
          transform: translateX(-50%);
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 12px;
          max-width: 40%;
          width: 40%;
          pointer-events: auto;
          z-index: 50;
        }

        .ec-bubbles-bottom {
          position: fixed;
          bottom: 120px;
          left: 50%;
          transform: translateX(-50%);
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 12px;
          max-width: 70%;
          width: 70%;
          pointer-events: auto;
          z-index: 50;
        }

        .ec-bubble {
          background: rgba(255, 255, 255, 0.95);
          backdrop-filter: blur(24px);
          border-radius: 20px;
          padding: 14px 20px;
          box-shadow: 0 6px 24px rgba(0, 0, 0, 0.12);
          max-width: 100%;
          min-width: 80px;
          width: fit-content;
          display: inline-block;
          opacity: 0;
          transform: translateY(-30px) scale(0.85);
          transition: opacity 0.4s cubic-bezier(0.16, 1, 0.3, 1), 
                     transform 0.5s cubic-bezier(0.16, 1, 0.3, 1);
          will-change: opacity, transform;
        }

        .ec-bubble.visible {
          opacity: 1;
          transform: translateY(0) scale(1);
        }

        .ec-bubble.fading-out {
          opacity: 0;
          transform: translateY(-20px) scale(0.95);
          transition: opacity 0.4s ease-in, transform 0.4s ease-in;
        }

        .ec-bubble.user {
          background: linear-gradient(135deg, rgba(230, 126, 34, 0.95) 0%, rgba(243, 156, 18, 0.95) 100%);
          color: #fff;
          border-top-right-radius: 20px;
          border-bottom-left-radius: 6px;
          box-shadow: 0 6px 24px rgba(230, 126, 34, 0.25);
        }

        .ec-bubble.assistant {
          background: rgba(255, 255, 255, 0.95);
          backdrop-filter: blur(24px);
          color: #2d2d2d;
          border-top-left-radius: 20px;
          border-bottom-right-radius: 6px;
          border: 1px solid rgba(230, 126, 34, 0.18);
        }

        .ec-bubble.thinking {
          background: linear-gradient(135deg, rgba(255, 255, 255, 0.98) 0%, rgba(255, 248, 240, 0.98) 100%);
          border: 1px solid rgba(230, 126, 34, 0.25);
          display: flex;
          align-items: center;
          gap: 10px;
          white-space: nowrap;
        }

        .ec-bubble-content {
          font-size: 16px;
          line-height: 1.6;
          font-family: 'Noto Sans SC', sans-serif;
          word-break: break-word;
          white-space: pre-wrap;
          text-align: left;
        }

        .ec-bubble-wrapper {
          position: relative;
          display: inline-block;
        }

        .ec-bubble-bottom-actions {
          display: flex;
          gap: 6px;
          justify-content: flex-end;
          padding: 6px 0 0 0;
        }

        .ec-bubble-actions {
          position: absolute;
          top: -8px;
          right: -8px;
          display: flex;
          gap: 6px;
          z-index: 10;
        }

        .ec-bubble-close {
          position: absolute;
          top: -8px;
          left: -8px;
          background: rgba(255, 255, 255, 0.95);
          border: 1px solid rgba(230, 126, 34, 0.2);
          border-radius: 50%;
          width: 26px;
          height: 26px;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: background 0.2s, transform 0.2s;
          z-index: 10;
          box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
          color: #999;
        }

        .ec-bubble-action-btn {
          background: rgba(255, 255, 255, 0.95);
          border: 1px solid rgba(230, 126, 34, 0.2);
          border-radius: 50%;
          width: 26px;
          height: 26px;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: background 0.2s, transform 0.2s;
          box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
          color: #999;
        }

        .ec-bubble-close:hover, .ec-bubble-action-btn:hover {
          background: #fee2e2;
          border-color: #ef4444;
          color: #ef4444;
          transform: scale(1.1);
        }

        .ec-bubble-action-btn.voice {
          color: #e67e22;
          border-color: rgba(230, 126, 34, 0.3);
          background: rgba(255, 255, 255, 0.95);
        }

        .ec-bubble-action-btn.voice:hover {
          background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
          border-color: transparent;
          color: #fff;
          box-shadow: 0 4px 15px rgba(230, 126, 34, 0.4);
        }

        .ec-bubble-action-btn.voice.playing {
          background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
          border-color: transparent;
          color: #fff;
          animation: pulse 1.5s ease-in-out infinite;
          box-shadow: 0 4px 15px rgba(230, 126, 34, 0.5);
        }

        @keyframes pulse {
          0%, 100% {
            transform: scale(1);
            box-shadow: 0 2px 8px rgba(230, 126, 34, 0.3);
          }
          50% {
            transform: scale(1.15);
            box-shadow: 0 4px 20px rgba(230, 126, 34, 0.5);
          }
        }

        /* 聊天记录面板 */
        .ec-chat-panel {
          position: fixed;
          right: ${chatPanelOpen ? '0' : '-420px'};
          top: 50%;
          transform: translateY(-50%);
          width: 420px;
          height: 100vh;
          background: rgba(255, 255, 255, 0.98);
          backdrop-filter: blur(24px);
          border: 1px solid rgba(230, 126, 34, 0.08);
          border-radius: 20px 0 0 20px;
          transition: right 0.4s cubic-bezier(0.4, 0, 0.2, 1);
          z-index: 200;
          display: flex;
          flex-direction: column;
          box-shadow: -8px 0 40px rgba(0, 0, 0, 0.15);
        }

        .ec-chat-header {
          padding: 16px 20px;
          border-bottom: 1px solid rgba(230, 126, 34, 0.08);
          display: flex;
          align-items: center;
          justify-content: space-between;
          background: rgba(255, 255, 255, 0.95);
        }

        .ec-chat-delete-session {
          width: 36px;
          height: 36px;
          border-radius: 10px;
          background: transparent;
          border: none;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          color: #999;
          transition: all 0.2s;
        }

        .ec-chat-delete-session:hover {
          background: rgba(239, 68, 68, 0.1);
          color: #ef4444;
        }

        .ec-chat-close {
          width: 36px;
          height: 36px;
          border-radius: 10px;
          background: transparent;
          border: none;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          color: #999;
          transition: all 0.2s;
        }

        .ec-chat-close:hover {
          background: rgba(230, 126, 34, 0.1);
          color: #e67e22;
        }

        .ec-chat-messages {
          flex: 1;
          overflow-y: auto;
          padding: 20px;
          display: flex;
          flex-direction: column;
          gap: 16px;
        }

        .ec-chat-empty {
          text-align: center;
          padding: 60px 20px;
          color: rgba(0, 0, 0, 0.35);
          font-size: 14px;
          font-family: 'Noto Sans SC', sans-serif;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 12px;
        }

        .ec-chat-message {
          display: flex;
          gap: 10px;
          animation: ecChatSlideIn 0.3s ease;
        }

        @keyframes ecChatSlideIn {
          from { opacity: 0; transform: translateY(10px); }
          to { opacity: 1; transform: translateY(0); }
        }

        .ec-chat-message.user {
          flex-direction: row-reverse;
        }

        .ec-chat-avatar {
          width: 32px;
          height: 32px;
          border-radius: 10px;
          background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
          display: flex;
          align-items: center;
          justify-content: center;
          color: #fff;
          flex-shrink: 0;
        }

        .ec-chat-message-content {
          max-width: 75%;
          padding: 12px 16px;
          border-radius: 16px;
          font-size: 14px;
          line-height: 1.6;
        }

        .ec-chat-message.assistant .ec-chat-message-content {
          background: #fff;
          color: #333;
          border: 1px solid rgba(230, 126, 34, 0.1);
          border-bottom-left-radius: 4px;
        }

        .ec-chat-message.user .ec-chat-message-content {
          background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
          color: #fff;
          border-bottom-right-radius: 4px;
        }

        .ec-chat-message-actions {
          position: absolute;
          top: -6px;
          right: -6px;
          display: flex;
          gap: 6px;
          z-index: 5;
        }

        .ec-chat-message.user .ec-chat-message-actions {
          left: -6px;
          right: auto;
        }

        .ec-chat-action-btn {
          width: 24px;
          height: 24px;
          border-radius: 50%;
          background: rgba(255, 255, 255, 0.95);
          border: 1px solid rgba(230, 126, 34, 0.2);
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: all 0.2s ease;
          box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
          color: #999;
        }

        .ec-chat-action-btn:hover {
          transform: scale(1.15);
        }

        .ec-chat-action-btn.delete:hover {
          background: #fee2e2;
          border-color: #ef4444;
          color: #ef4444;
        }

        .ec-chat-action-btn.voice {
          color: #e67e22;
          border-color: rgba(230, 126, 34, 0.3);
          background: rgba(255, 255, 255, 0.95);
        }

        .ec-chat-action-btn.voice:hover {
          background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
          border-color: transparent;
          color: #fff;
          box-shadow: 0 4px 15px rgba(230, 126, 34, 0.4);
        }

        .ec-chat-action-btn.voice.playing {
          background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
          border-color: transparent;
          color: #fff;
          animation: pulse 1.5s ease-in-out infinite;
          box-shadow: 0 4px 15px rgba(230, 126, 34, 0.5);
        }

        /* 删除成功提示 */
        .delete-success-toast {
          position: fixed;
          top: 100px;
          left: 50%;
          transform: translateX(-50%) translateY(-10px);
          background: #10b981;
          color: white;
          padding: 12px 20px;
          border-radius: 10px;
          display: flex;
          align-items: center;
          gap: 8px;
          box-shadow: 0 4px 20px rgba(16, 185, 129, 0.3);
          z-index: 300;
          opacity: 0;
          animation: fadeInUp 0.3s ease forwards;
        }

        @keyframes fadeInUp {
          to {
            opacity: 1;
            transform: translateX(-50%) translateY(0);
          }
        }

        /* 移动端优化 */
        @media (max-width: 768px) {
          .ec-chat-panel {
            width: 100%;
            right: ${chatPanelOpen ? '0' : '-100%'};
          }

          .ec-session-item {
            padding: 14px 12px;
            gap: 10px;
          }

          .ec-nav {
            width: 64px;
          }

          .ec-nav-btn {
            width: 52px;
            height: 52px;
          }
        }
      `}</style>

      {/* 删除成功提示 */}
      {deleteSuccess && (
        <div className="delete-success-toast">
          <CheckCircle2 size={18} />
          <span>会话已删除</span>
        </div>
      )}

      <div className={`ec-layout ${isEntering ? 'ec-entering' : ''}`}>
        {/* 左侧按钮 */}
        <button
          className={`ec-btn ${sidebarOpen ? 'active' : ''}`}
          title={sidebarOpen ? '收起侧边栏' : '展开侧边栏'}
          onClick={() => setSidebarOpen(!sidebarOpen)}
          style={{ position: 'fixed', top: 16, left: 12, zIndex: 100 }}
        >
          {sidebarOpen ? <ChevronLeft size={18} /> : <ChevronRight size={18} />}
        </button>
        <button
          className="ec-btn"
          title="切换到聊天模式"
          onClick={onBack}
          style={{ position: 'fixed', top: 16, left: 68, zIndex: 100 }}
        >
          <MessageCircle size={18} />
        </button>

        {/* 右侧按钮 */}
        <button
          className={`ec-btn ${vrmScrollLocked ? 'active' : ''}`}
          title={vrmScrollLocked ? '解锁视角' : '锁定视角'}
          onClick={() => setVrmScrollLocked(!vrmScrollLocked)}
          style={{ position: 'fixed', top: 16, right: 68, zIndex: 100 }}
        >
          {vrmScrollLocked ? <Lock size={18} /> : <Unlock size={18} />}
        </button>
        <button
          className="ec-btn"
          title="聊天记录"
          onClick={() => setChatPanelOpen(!chatPanelOpen)}
          style={{ position: 'fixed', top: 16, right: 12, zIndex: 100 }}
        >
          <History size={18} />
        </button>

        {/* VRM区域 */}
        <div className="ec-vrm-area">
          <div className={`ec-vrm-container ${vrmScrollLocked ? 'locked' : ''}`} ref={containerRef}>
            {!modelReady && !isLoadingVRM && (
              <div className="ec-placeholder">
                <Box size={48} strokeWidth={1} className="ec-placeholder-icon" />
                <div className="ec-placeholder-text">VRM 模型</div>
              </div>
            )}
            {isLoadingVRM && (
              <div className="ec-placeholder">
                <div className="ec-spinner" />
                <div className="ec-placeholder-text">加载中...</div>
              </div>
            )}
          </div>
        </div>

        {/* AI气泡 - 顶部显示 */}
        <div className="ec-bubbles-top">
          {bubbles.filter(b => b.role === 'assistant').map((bubble) => (
            <div
              key={bubble.id}
              className="ec-bubble-wrapper"
              onMouseEnter={() => setHoveredBubbleId(bubble.id)}
              onMouseLeave={() => setHoveredBubbleId(null)}
            >
              <div
                className={`ec-bubble assistant ${bubble.visible ? 'visible' : ''} ${bubble.fadingOut ? 'fading-out' : ''} ${bubble.isThinking ? 'thinking' : ''}`}
              >
                {bubble.isThinking && (
                  <Loader2 size={16} style={{ animation: 'ecSpin 0.8s linear infinite', color: '#e67e22', flexShrink: 0 }} />
                )}
                <div className="ec-bubble-content">{bubble.content}</div>
              </div>
              {!bubble.isThinking && (
                <button
                  className="ec-bubble-close"
                  onClick={() => handleCloseBubble(bubble.id)}
                  title="关闭"
                  style={{ top: '-8px', right: '-8px', left: 'auto' }}
                >
                  <X size={12} />
                </button>
              )}
              {/* 气泡下方的操作按钮 - 仅显示播放按钮 */}
        {!bubble.isThinking && bubble.visible && (
          <div className="ec-bubble-bottom-actions">
            <PlayButton
              messageId={bubble.originalMessageId || ''}
              isThisPlaying={isPlayingAudio && currentPlayingMessageId === bubble.originalMessageId}
              onPlay={handlePlayAudio}
              onStop={stopCurrentPlayback}
              variant="bubble"
            />
          </div>
        )}
            </div>
          ))}
        </div>

        {/* 用户气泡 - 底部显示 */}
        <div className="ec-bubbles-bottom">
          {bubbles.filter(b => b.role === 'user').map((bubble) => (
            <div
              key={bubble.id}
              className="ec-bubble-wrapper"
              onMouseEnter={() => setHoveredBubbleId(bubble.id)}
              onMouseLeave={() => setHoveredBubbleId(null)}
            >
              <div
                className={`ec-bubble user ${bubble.visible ? 'visible' : ''} ${bubble.fadingOut ? 'fading-out' : ''}`}
              >
                <div className="ec-bubble-content">{bubble.content}</div>
              </div>
              {/* 关闭按钮放到右上角，和AI气泡一致 */}
              <button
                className="ec-bubble-close"
                onClick={() => handleCloseBubble(bubble.id)}
                title="关闭"
                style={{ top: '-8px', right: '-8px', left: 'auto' }}
              >
                <X size={12} />
              </button>
            </div>
          ))}
        </div>

        {/* 输入区域 */}
        <ChatInput
          value={inputText}
          onChange={setInputText}
          onSend={handleSendMessage}
          disabled={isLoadingResponse}
          isLoading={streamingStatus !== 'idle'}
          isRecording={isRecording}
          onVoiceToggle={handleVoiceToggle}
          onPause={pauseResponse}
        />

        {/* 侧边栏 */}
        {!isEntering && (
          <Sidebar
            key={`sidebar-${sidebarRefreshKey}`}
            collapsed={!sidebarOpen}
            onToggle={() => setSidebarOpen(!sidebarOpen)}
            onOpenSettings={() => setSettingsOpen(true)}
            onNewChat={() => setMessages([])}
            onSelectSession={setCurrentSessionId}
            onSessionCreated={onSessionCreated}
            onDeleteSession={(sessionId) => {
              // 处理Sidebar中的删除会话事件
              if (sessionId === currentSessionId) {
                setCurrentSessionId(null);
                setMessages([]);
              }
              setSidebarRefreshKey(prev => prev + 1);
            }}
          vrmFiles={vrmFiles}
            selectedVRM={selectedVRM}
            onVRMSelect={setSelectedVRM}
          />
        )}

        {/* 聊天记录面板 */}
        {!isEntering && (
          <div className="ec-chat-panel">
            <div className="ec-chat-header">
              <button className="ec-chat-delete-session" onClick={handleDeleteSession} title="删除会话">
                <Trash2 size={18} />
              </button>
              <button className="ec-chat-close" onClick={() => setChatPanelOpen(false)}>
                <X size={18} />
              </button>
            </div>
            <div className="ec-chat-messages">
              {messages.length === 0 ? (
                <div className="ec-chat-empty">
                  <MessageCircle size={48} strokeWidth={1} style={{ color: 'rgba(230,126,34,0.5)' }} />
                  <p>暂无聊天记录</p>
                </div>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`ec-chat-message ${msg.role}`}
                    style={{ position: 'relative' }}
                    onMouseEnter={() => setHoveredChatMessageId(msg.id)}
                    onMouseLeave={() => setHoveredChatMessageId(null)}
                  >
                    <div className="ec-chat-avatar">
                      {msg.role === 'user' ? <User size={16} /> : <Bot size={16} />}
                    </div>
                    <div className="ec-chat-message-content">
                      {/* 思考状态时不显示完整内容 */}
                      {(isLoadingResponse && msg.role === 'assistant') 
                        ? (removeThinkContent(msg.content) || '思考中...')
                        : removeThinkContent(msg.content)
                      }
                    </div>
                    <div className="ec-chat-message-actions">
                    {msg.role === 'assistant' && (
                      <PlayButton
                        messageId={msg.id}
                        isThisPlaying={isPlayingAudio && currentPlayingMessageId === msg.id}
                        onPlay={handlePlayAudio}
                        onStop={stopCurrentPlayback}
                        variant="chat"
                      />
                    )}
                      <button
                        className="ec-chat-action-btn delete"
                        onClick={() => handleDeleteChatMessage(msg.id)}
                        title="删除消息"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))
              )}
              <div ref={chatMessagesEndRef} />
            </div>
          </div>
        )}

        {/* 相机窗口 - 仅在录音时显示 */}
        <CameraWindow 
          isActive={cameraEnabled && isRecording} 
          onClose={() => setCameraEnabled(false)} 
        />

        {/* 设置弹窗 */}
        <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />

        {/* 删除确认弹窗 */}
        <DeleteConfirmModal
          open={deleteModalOpen}
          title={deleteType === 'session' ? '删除会话' : '删除消息'}
          message={deleteType === 'session' ? '确定要删除这个会话吗？此操作不可撤销。' : '确定要删除这条消息吗？'}
          onConfirm={confirmDeleteChatMessage}
          onCancel={() => {
            setDeleteModalOpen(false);
            setMessageToDelete(null);
            setDeleteType('message');
          }}
          isLoading={isDeleting}
        />
      </div>
    </>
  );
}
