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
import { BASE_URL, getSession as apiGetSession, deleteSession as apiDeleteSession, deleteMessage as apiDeleteMessage } from '../../api';
import { buildAudioUrl, buildExpressionUrl } from './utils/media';
import viewerCss from './EmotiChatViewer.css?raw';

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
  useEffect(() => {
    inputTextRef.current = inputText;
  }, [inputText]);
  const chatMessagesEndRef = useRef<HTMLDivElement>(null);
  const [deleteSuccess, setDeleteSuccess] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [messageAudioData, setMessageAudioData] = useState<
    Map<string, { data?: string; format?: string; url?: string }>
  >(new Map());
  const [isPlayingAudio, setIsPlayingAudio] = useState<boolean>(false);
  const [currentPlayingMessageId, setCurrentPlayingMessageId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const isPlayingAudioRef = useRef<boolean>(false); // 用于避免循环依赖的 ref
  const inputTextRef = useRef<string>(inputText);
  const lastPlayedMessageIdRef = useRef<string | null>(null); // 记录最后播放的消息ID，防止重复播放
  // 使用 ref 来同步跟踪当前播放的消息 ID，避免闭包陷阱
  const currentPlayingMessageIdRef = useRef<string | null>(null);

  // ========== 音频和播放相关函数 - 必须先定义 ==========
  
  const generateAudioUrl = buildAudioUrl;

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
      const expressionUrl = buildExpressionUrl(qaFolder, i);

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
      
      apiGetSession(currentSessionId)
        .then(data => {
          const msgs = data.messages || [];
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
        await apiDeleteSession(messageToDelete);
        setMessages([]);
        // 清除当前会话
        setCurrentSessionId(null);
        // 刷新侧边栏
        setSidebarRefreshKey(prev => prev + 1);
        setDeleteSuccess(true);
        setTimeout(() => setDeleteSuccess(false), 1200);
      } else {
        // 删除单条消息
        if (currentSessionId) await apiDeleteMessage(currentSessionId, messageToDelete);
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
            setInputText(`${inputTextRef.current} (${emotion})`);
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
      <style>{viewerCss}</style>

      {/* 删除成功提示 */}
      {deleteSuccess && (
        <div className="delete-success-toast">
          <CheckCircle2 size={18} />
          <span>会话已删除</span>
        </div>
      )}

      <div className={`ec-layout ${isEntering ? 'ec-entering' : ''}`}>
        {/* 顶部按钮栏 */}
        <div className="ec-top-bar">
          <div className="ec-top-left-btns">
            {/* 侧栏展开后由面板内的 X 关闭，这里只保留展开入口（与聊天页一致，避免两个关闭按钮） */}
            {!sidebarOpen && (
              <button
                className="ec-btn ec-sidebar-toggle"
                title="展开侧边栏"
                onClick={() => setSidebarOpen(true)}
              >
                <ChevronRight size={18} />
              </button>
            )}
            <button className="ec-btn" title="切换到聊天模式" onClick={onBack}>
              <MessageCircle size={18} />
            </button>
          </div>
          <div className="ec-top-right-btns">
            <button
              className={`ec-btn ${vrmScrollLocked ? 'active' : ''}`}
              title={vrmScrollLocked ? '解锁视角' : '锁定视角'}
              onClick={() => setVrmScrollLocked(!vrmScrollLocked)}
            >
              {vrmScrollLocked ? <Lock size={18} /> : <Unlock size={18} />}
            </button>
            <button
              className={`ec-btn ${chatPanelOpen ? 'active' : ''}`}
              title={chatPanelOpen ? '收起聊天记录' : '聊天记录'}
              onClick={() => setChatPanelOpen(!chatPanelOpen)}
            >
              <History size={18} />
            </button>
          </div>
        </div>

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
            onNewChat={() => {
              setMessages([]);
              setBubbles([]);
              setCurrentSessionId(null);
            }}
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
          <div className={`ec-chat-panel ${chatPanelOpen ? 'open' : ''}`}>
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
