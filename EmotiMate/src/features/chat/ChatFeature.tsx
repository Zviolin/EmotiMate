'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import { Sparkles, ChevronLeft, ChevronRight, User, Bot, Trash2, Volume2 } from 'lucide-react';
import { ChatInput } from '../../components/input';
import { Sidebar } from '../../components/sidebar';
import { SettingsModal } from '../../components/settings/SettingsModal';
import chatFeatureCss from './ChatFeature.css?raw';
import { BASE_URL, deleteMessage as apiDeleteMessage, getSession as apiGetSession, stream as apiStream } from '../../api';
import { DeleteConfirmModal } from '../../components/modals/DeleteConfirmModal';
import { CameraWindow } from '../../components/CameraWindow';
import { useUIStore } from '../../hooks/useUIStore';
import { removeThinkContent, generateId } from '../../utils/utils';

interface ChatFeatureProps {
  onImmersiveMode: () => void;
  onSessionCreated?: (sessionId: string) => void;
  isEntering?: boolean;
}

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  time: string;
  qa_id?: string;
  qa_folder?: string;
  total_sentences?: number;
  createdAt?: number;
}

export function ChatFeature({ onImmersiveMode, onSessionCreated, isEntering }: ChatFeatureProps) {
  const globalSessionId = useUIStore(state => state.currentSessionId);
  const setGlobalSessionId = useUIStore(state => state.setCurrentSessionId);
  const { cameraEnabled, setCameraEnabled, voiceInputEnabled, emotionDetectionEnabled, recognitionInterval, maxResponseLength, enableVoice, maxBubbleDuration } = useUIStore();

  const [inputText, setInputText] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [visibleMessages, setVisibleMessages] = useState<Set<string>>(new Set());
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [messageToDelete, setMessageToDelete] = useState<string | null>(null);
  const [sidebarRefreshKey, setSidebarRefreshKey] = useState(0);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [currentPlayingIndex, setCurrentPlayingIndex] = useState(0);
  const bubbleTimerRefs = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const audioQueueRef = useRef<Array<{url: string, format: string}>>([]);
  const currentAudioPlayingRef = useRef<boolean>(false);
  const currentMessageRef = useRef<string | null>(null);
  const qaFolderRef = useRef<string | undefined>(undefined);
  const totalSentencesRef = useRef<number>(0);
  const streamPlaybackQueueRef = useRef<Array<{ audioUrl: string; expressionUrl: string }>>([]);
  const isStreamPlayingRef = useRef<boolean>(false);

  // 模拟情感检测
  const detectEmotion = useCallback(() => {
    const emotions = ['开心', '中性', '专注', '疑惑', '平静'];
    return emotions[Math.floor(Math.random() * emotions.length)];
  }, []);

  // 处理气泡自动消失
  const scheduleBubbleRemoval = useCallback((messageId: string) => {
    if (bubbleTimerRefs.current.has(messageId)) {
      return;
    }
    
    // Chat 模式下禁用气泡自动消失，避免无规律清屏
    // 如果需要消失，可以设置一个很长的时间（如 300 秒 = 5 分钟）
    const timeout = 300 * 1000; // 5 分钟
    
    const timer = setTimeout(() => {
      setVisibleMessages(prev => {
        const newSet = new Set(prev);
        newSet.delete(messageId);
        return newSet;
      });
      bubbleTimerRefs.current.delete(messageId);
    }, timeout);
    
    bubbleTimerRefs.current.set(messageId, timer);
  }, []);

  // 清除气泡计时器
  const clearBubbleTimer = useCallback((messageId: string) => {
    const timer = bubbleTimerRefs.current.get(messageId);
    if (timer) {
      clearTimeout(timer);
      bubbleTimerRefs.current.delete(messageId);
    }
  }, []);

  // 播放单个音频 URL
  const playSingleAudio = useCallback((url: string) => {
    return new Promise<void>((resolve, reject) => {
      const audio = new Audio(url);
      audio.preload = 'auto';

      audio.onended = () => {
        resolve();
      };

      audio.onerror = (err) => {
        console.error('音频播放失败:', err);
        resolve(); // 错误时也继续播放下一个
      };

      const playPromise = audio.play();
      if (playPromise) {
        playPromise.catch((err) => {
          console.error('音频播放启动失败:', err);
          resolve(); // 启动失败时继续下一个
        });
      } else {
        resolve(); // 如果 play() 不返回 Promise，继续下一个
      }
    });
  }, []);

  // 播放音频队列
  const playAudioQueue = useCallback(async (audioUrls: string[]) => {
    if (audioUrls.length === 0) return;
    
    currentAudioPlayingRef.current = true;
    setIsPlayingAudio(true);
    
    // 暂停当前所有气泡的消失定时器
    const pausedTimers = new Set<string>();
    messages.forEach(msg => {
      if (msg.role === 'assistant' && bubbleTimerRefs.current.has(msg.id)) {
        clearBubbleTimer(msg.id);
        pausedTimers.add(msg.id);
      }
    });
    
    try {
      for (const url of audioUrls) {
        if (!currentAudioPlayingRef.current) {
          break; // 如果收到停止信号，退出播放
        }
        await playSingleAudio(url);
      }
    } finally {
      currentAudioPlayingRef.current = false;
      setIsPlayingAudio(false);
      
      // 音频播放完成后，恢复气泡消失定时器
      pausedTimers.forEach(messageId => {
        scheduleBubbleRemoval(messageId);
      });
    }
  }, [playSingleAudio, messages, clearBubbleTimer, scheduleBubbleRemoval]);

  // 停止当前音频播放
  const stopAudioPlayback = useCallback(() => {
    currentAudioPlayingRef.current = false;
    currentMessageRef.current = null;
    setIsPlayingAudio(false);
    setCurrentPlayingIndex(-1);
  }, []);

  // 生成音频 URL
  // qaFolder: 相对路径格式 {session_id}/{qa_id}，例如 "22252635-.../qa_20260420_222312_31f958df"
  // 音频文件路径: /output/{qa_folder}/audio/{qa_id}_0000.mp3
  const generateAudioUrl = useCallback((qaFolder: string, index: number, format: string = 'mp3') => {
    const parts = qaFolder.split(/[/\\]/);
    const qaId = parts[parts.length - 1]; // qa_20260420_222312_31f958df
    const paddedIndex = index.toString().padStart(4, '0');
    const audioFileName = `${qaId}_${paddedIndex}.${format}`;
    return `${BASE_URL}/output/${qaFolder}/audio/${audioFileName}`;
  }, []);

  // 生成表情 JSON URL
  // 表情文件路径: /output/{qa_folder}/expression/expr_{qa_id}_0000.json
  const generateExpressionUrl = useCallback((qaFolder: string, index: number) => {
    const parts = qaFolder.split(/[/\\]/);
    const qaId = parts[parts.length - 1]; // qa_20260420_222312_31f958df
    const paddedIndex = index.toString().padStart(4, '0');
    const exprFileName = `expr_${qaId}_${paddedIndex}.json`;
    return `${BASE_URL}/output/${qaFolder}/expression/${exprFileName}`;
  }, []);

  // 播放音频（根据文件夹路径和序号，按顺序播放）
  const playAudioQueueFromIndex = useCallback(async (qaFolder: string, startIndex: number, totalSentences: number, currentMsgId: string) => {
    if (totalSentences === 0) return;

    currentAudioPlayingRef.current = true;
    currentMessageRef.current = currentMsgId;
    setIsPlayingAudio(true);
    setCurrentPlayingIndex(startIndex);

    // 暂停当前所有气泡的消失定时器
    const pausedTimers = new Set<string>();
    messages.forEach(msg => {
      if (msg.id === currentMsgId && bubbleTimerRefs.current.has(msg.id)) {
        clearBubbleTimer(msg.id);
        pausedTimers.add(msg.id);
      }
    });

    try {
      for (let i = startIndex; i < totalSentences; i++) {
        // 检查是否被中断
        if (!currentAudioPlayingRef.current || currentMessageRef.current !== currentMsgId) {
          break;
        }

        const audioUrl = generateAudioUrl(qaFolder, i, 'mp3');
        const expressionUrl = generateExpressionUrl(qaFolder, i);
        setCurrentPlayingIndex(i);

        // 加载 expression JSON（表情）
        try {
          const exprResponse = await fetch(expressionUrl);
          if (exprResponse.ok) {
            const exprData = await exprResponse.json();
            console.log(`第 ${i} 个表情:`, exprData);
            // 可以在这里应用表情到对应的元素
          }
        } catch (exprErr) {
          console.warn(`加载第 ${i} 个表情失败:`, exprErr);
        }

        // 播放音频
        try {
          console.log(`[播放] 开始播放第 ${i} 个音频:`, audioUrl);
          await playSingleAudio(audioUrl);
          console.log(`[播放] 第 ${i} 个音频播放完成`);
        } catch (err) {
          console.warn(`播放第 ${i} 个音频失败，继续下一个`);
        }
      }
    } finally {
      if (currentMessageRef.current === currentMsgId) {
        currentAudioPlayingRef.current = false;
        setIsPlayingAudio(false);
        setCurrentPlayingIndex(-1);
        currentMessageRef.current = null;

        // 音频播放完成后，恢复气泡消失定时器
        pausedTimers.forEach(messageId => {
          scheduleBubbleRemoval(messageId);
        });
      }
    }
  }, [generateAudioUrl, generateExpressionUrl, playSingleAudio, messages, clearBubbleTimer, scheduleBubbleRemoval]);

  // 播放音频
  const handlePlayAudio = useCallback((message: Message, e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }

    // 如果正在播放这个消息，点击则停止
    if (isPlayingAudio && currentMessageRef.current === message.id) {
      stopAudioPlayback();
      return;
    }

    // 停止之前的播放
    stopAudioPlayback();

    // 检查消息是否有文件夹路径信息
    console.log('播放音频消息:', {
      id: message.id,
      role: message.role,
      qa_folder: message.qa_folder,
      total_sentences: message.total_sentences
    });
    const qaFolder = message.qa_folder;
    const totalSentences = message.total_sentences;

    if (qaFolder && totalSentences) {
      // 使用文件夹路径和序号播放
      playAudioQueueFromIndex(qaFolder, 0, totalSentences, message.id);
    } else {
      console.log('此消息没有可用的音频信息（缺少 qa_folder 或 total_sentences）');
    }
  }, [isPlayingAudio, stopAudioPlayback, playAudioQueueFromIndex]);

  const handleDeleteMessage = useCallback((messageId: string) => {
    setMessageToDelete(messageId);
    setDeleteModalOpen(true);
  }, []);

  const confirmDeleteMessage = useCallback(async () => {
    if (messageToDelete && currentSessionId) {
      try {
        // 清除该消息的计时器
        clearBubbleTimer(messageToDelete);
        
        // 找到要删除的消息对应的qa_id
        const msgToDelete = messages.find(m => m.id === messageToDelete);
        const qaIdToDelete = msgToDelete?.qa_id || messageToDelete;

        try {
          if (currentSessionId) await apiDeleteMessage(currentSessionId, qaIdToDelete);
        } catch (e) {
          console.warn('删除消息失败:', e);
        }
        {
          // 从可见消息中移除
          setVisibleMessages(prev => {
            const newSet = new Set(prev);
            // 如果有qa_id，删除所有具有相同qa_id的消息
            if (qaIdToDelete) {
              messages.forEach(m => {
                if (m.qa_id === qaIdToDelete) {
                  newSet.delete(m.id);
                  clearBubbleTimer(m.id);
                }
              });
            } else {
              newSet.delete(messageToDelete);
            }
            return newSet;
          });
          
          // 从消息列表中移除
          if (qaIdToDelete) {
            setMessages(prev => prev.filter(m => m.qa_id !== qaIdToDelete));
          } else {
            setMessages(prev => prev.filter(m => m.id !== messageToDelete));
          }
        }
      } catch (err) {
        console.error('删除消息失败:', err);
      }
    }
    setDeleteModalOpen(false);
    setMessageToDelete(null);
  }, [messageToDelete, currentSessionId, messages, clearBubbleTimer]);

  useEffect(() => {
    if (globalSessionId && globalSessionId !== currentSessionId) {
      setCurrentSessionId(globalSessionId);
      loadSessionMessages(globalSessionId);
    }
  }, [globalSessionId]);

  const loadSessionMessages = async (sessionId: string) => {
    try {
      const session = await apiGetSession(sessionId);
      const msgs = session.messages || [];
      if (msgs.length > 0) {
        const loadedMessages = msgs.map((m: any, i: number) => ({
          id: `${sessionId}_${i}`,
          role: m.role,
          content: removeThinkContent(m.content),
          time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
          qa_id: m.qa_id,
          qa_folder: m.qa_folder,
          total_sentences: m.total_sentences,
          createdAt: Date.now()
        }));
        setMessages(loadedMessages);
        // 将所有消息设为可见
        setVisibleMessages(new Set(loadedMessages.map((m: Message) => m.id)));
        // 为每条消息设置自动消失计时器
        loadedMessages.forEach((m: Message) => {
          scheduleBubbleRemoval(m.id);
        });
      }
    } catch (err) {
      console.error('加载会话失败:', err);
    }
  };

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  const handleNewChat = useCallback(() => {
    setCurrentSessionId(null);
    setGlobalSessionId(null);
    setMessages([]);
    setVisibleMessages(new Set());
  }, [setGlobalSessionId]);

  const handleDeleteSession = useCallback((sessionId: string) => {
    // 如果删除的是当前会话，清除当前会话
    if (sessionId === currentSessionId) {
      setCurrentSessionId(null);
      setMessages([]);
      setVisibleMessages(new Set());
      setGlobalSessionId(null);
    }
    // 增加刷新键，强制Sidebar重新挂载并刷新会话列表
    setSidebarRefreshKey(prev => prev + 1);
  }, [currentSessionId, setGlobalSessionId]);

  const handleSelectSession = useCallback(async (sessionId: string) => {
    try {
      const session = await apiGetSession(sessionId);
      const msgs = session.messages || [];
      if (msgs.length > 0) {
        setCurrentSessionId(sessionId);
        setGlobalSessionId(sessionId);
        const loadedMessages = msgs.map((m: any, i: number) => ({
          id: `${sessionId}_${i}`,
          role: m.role,
          content: removeThinkContent(m.content),
          time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
          qa_id: m.qa_id,
          qa_folder: m.qa_folder,
          total_sentences: m.total_sentences,
          createdAt: Date.now()
        }));
        setMessages(loadedMessages);
        setVisibleMessages(new Set(loadedMessages.map((m: Message) => m.id)));
        loadedMessages.forEach((m: Message) => {
          scheduleBubbleRemoval(m.id);
        });
      } else {
        console.log('会话消息为空:', messages);
      }
    } catch (err) {
      console.error('加载会话失败:', err);
    }
  }, [setGlobalSessionId, scheduleBubbleRemoval]);

  const handleSendMessage = useCallback(async () => {
    if (!inputText.trim() || isLoading) return;

    // 发送新消息前停止当前音频播放
    if (isPlayingAudio) {
      stopAudioPlayback();
    }

    const userMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: inputText.trim(),
      time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
      createdAt: Date.now()
    };

    setMessages(prev => [...prev, userMessage]);
    setInputText('');
    setIsLoading(true);
    setVisibleMessages(prev => {
      const newSet = new Set(prev);
      newSet.add(userMessage.id);
      return newSet;
    });
    scheduleBubbleRemoval(userMessage.id);

    const assistantMessageId = (Date.now() + 1).toString();
    const assistantMessage: Message = {
      id: assistantMessageId,
      role: 'assistant',
      content: '',
      time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
      createdAt: Date.now()
    };
    setMessages(prev => [...prev, assistantMessage]);
    setVisibleMessages(prev => {
      const newSet = new Set(prev);
      newSet.add(assistantMessageId);
      return newSet;
    });
    scheduleBubbleRemoval(assistantMessageId);

    // 用于累积文本和音频数据
    let fullResponse = '';
    const audioUrls: string[] = [];
    let audioData: string | undefined;
    let audioFormat: string | undefined;
    let audioUrl: string | undefined;
    let expressionUrl: string | undefined;
    let relativeQaFolder: string | undefined;
    let totalSentences: number = 0;
    let isFirstChunk = true;

    // 使用组件顶层的流式播放 refs（streamPlaybackQueueRef, isStreamPlayingRef）
    const playStreamQueue = async () => {
      if (isStreamPlayingRef.current) return;
      isStreamPlayingRef.current = true;

      while (streamPlaybackQueueRef.current.length > 0) {
        const item = streamPlaybackQueueRef.current.shift();
        if (!item) break;

        if (item.expressionUrl) {
          try {
            const fullExprUrl = item.expressionUrl.startsWith('http')
              ? item.expressionUrl
              : `${BASE_URL}${item.expressionUrl}`;
            const exprResponse = await fetch(fullExprUrl);
            if (exprResponse.ok) {
              const exprData = await exprResponse.json();
              console.log('[流式播放] 表情数据:', exprData);
            }
          } catch (exprErr) {
            console.warn('[流式播放] 加载表情失败:', exprErr);
          }
        }

        if (item.audioUrl) {
          try {
            const fullAudioUrl = item.audioUrl.startsWith('http')
              ? item.audioUrl
              : `${BASE_URL}${item.audioUrl}`;
            console.log('[流式播放] 播放音频:', fullAudioUrl);
            await playSingleAudio(fullAudioUrl);
          } catch (err) {
            console.warn('[流式播放] 音频播放失败:', err);
          }
        }
      }

      isStreamPlayingRef.current = false;
    };

    try {
      // 统一 SSE 消费器：按空行切分事件并保留不完整尾部
      await apiStream(
        '/api/chat/stream',
        { message: inputText.trim(), session_id: currentSessionId, max_length: maxResponseLength },
        (parsed: Record<string, any>) => {
              if (parsed.type === 'session_id' && parsed.session_id) {
                setCurrentSessionId(parsed.session_id);
                setGlobalSessionId(parsed.session_id);
                onSessionCreated?.(parsed.session_id);
                return;
              }

              if (parsed.type === 'error' || parsed.error) {
                const errorMsg = parsed.error || '请求失败';
                console.error('LLM 错误:', errorMsg);
                
                setMessages(prev => prev.map(msg => 
                  msg.id === assistantMessageId ? { 
                    ...msg, 
                    content: `错误：${errorMsg}`
                  } : msg
                ));
                
                return;
              }

              if (parsed.marked_text !== undefined || parsed.text) {
                const text = parsed.marked_text || parsed.text;
                const cleanText = removeThinkContent(text);

                fullResponse += cleanText;

                setMessages(prev => prev.map(msg =>
                  msg.id === assistantMessageId ? {
                    ...msg,
                    content: fullResponse
                  } : msg
                ));

                if (parsed.qa_folder) {
                  relativeQaFolder = parsed.qa_folder;
                  qaFolderRef.current = parsed.qa_folder;
                }
                if (parsed.total_sentences) {
                  totalSentences = parsed.total_sentences;
                  totalSentencesRef.current = parsed.total_sentences;
                }

                if (parsed.qa_folder || parsed.total_sentences) {
                  setMessages(prev => prev.map(msg =>
                    msg.id === assistantMessageId ? {
                      ...msg,
                      qa_folder: parsed.qa_folder || relativeQaFolder || msg.qa_folder,
                      total_sentences: parsed.total_sentences || totalSentences || msg.total_sentences
                    } : msg
                  ));
                }

                if (parsed.audio_data) {
                  audioData = parsed.audio_data;
                  audioFormat = parsed.audio_format || 'mp3';
                }
                if (parsed.audio_url) {
                  audioUrl = parsed.audio_url as string;
                  const fullAudioUrl = audioUrl.startsWith('http')
                    ? audioUrl
                    : `${BASE_URL}${audioUrl}`;
                  audioUrls.push(fullAudioUrl);

                  // 流式播放：收到音频URL立即加入播放队列
                  if (enableVoice) {
                    streamPlaybackQueueRef.current.push({
                      audioUrl: fullAudioUrl,
                      expressionUrl: parsed.expression_url
                        ? (parsed.expression_url.startsWith('http')
                          ? parsed.expression_url
                          : `${BASE_URL}${parsed.expression_url}`)
                        : ''
                    });
                    playStreamQueue();
                  }
                }
                if (parsed.expression_url) {
                  expressionUrl = parsed.expression_url;
                }
              }
        },
      );

      // SSE流结束，更新消息最终数据
      const finalQaFolder = qaFolderRef.current || relativeQaFolder;
      const finalTotalSentences = totalSentencesRef.current || totalSentences;
      console.log('[SSE完成] 更新消息:', {
        assistantMessageId,
        fullResponse,
        finalQaFolder,
        finalTotalSentences,
        audioUrlsCount: audioUrls.length
      });
      setMessages(prev => prev.map(msg =>
        msg.id === assistantMessageId ? {
          ...msg,
          content: fullResponse,
          qa_folder: finalQaFolder,
          total_sentences: finalTotalSentences,
          audioData,
          audioFormat,
          audioUrl,
          expressionUrl
        } : msg
      ));

      // 如果流式播放未启动且有qa_folder，使用序号播放作为兜底
      if (!isStreamPlayingRef.current && streamPlaybackQueueRef.current.length === 0) {
        if (enableVoice && finalQaFolder && finalTotalSentences > 0) {
          playAudioQueueFromIndex(finalQaFolder, 0, finalTotalSentences, assistantMessageId);
        } else if (enableVoice && audioUrls.length > 0) {
          playAudioQueue(audioUrls);
        }
      }

      if (!fullResponse) {
        setMessages(prev => prev.map(msg =>
          msg.id === assistantMessageId ? { ...msg, content: '抱歉，没有收到回复。' } : msg
        ));
      }
    } catch (error) {
      setMessages(prev => {
        const updated = [...prev];
        const lastMsg = updated[updated.length - 1];
        if (lastMsg && lastMsg.role === 'assistant') {
          return updated.map(msg => 
            msg.id === lastMsg.id ? { ...msg, content: '抱歉，发生了错误，请稍后重试。' } : msg
          );
        }
        return updated;
      });
    } finally {
      setIsLoading(false);
    }
  }, [inputText, currentSessionId, onSessionCreated, maxResponseLength, enableVoice, playSingleAudio, playAudioQueue, playAudioQueueFromIndex, stopAudioPlayback, setGlobalSessionId]);

  const handleVoiceToggle = useCallback(() => {
    setIsRecording(prev => {
      const newState = !prev;

      if (newState) {
        // 开始录音 - 不再启动情感检测（由 ChatInput 的 emotionSyncIntervalRef 处理）
      } else {
        // 停止录音 - 不需要清除情感检测定时器（由 ChatInput 处理）
      }

      return newState;
    });
  }, [setIsRecording]);

  return (
    <>
      <style>{chatFeatureCss}</style>

      <div className={`cf-layout ${isEntering ? 'cf-entering' : ''}`}>
        {/* 顶部按钮栏 */}
        <div className="cf-top-bar">
          <div className="cf-top-left-btns">
            {/* 侧栏展开后由面板内的 X 关闭，这里只保留展开入口，避免两个关闭按钮重复 */}
            {!sidebarOpen && (
              <button
                className="cf-btn cf-sidebar-toggle"
                title="展开侧边栏"
                onClick={() => setSidebarOpen(true)}
              >
                <ChevronRight size={18} />
              </button>
            )}
          </div>
          <div className="cf-top-right-btns">
            <button
              className="cf-btn"
              title="进入沉浸模式"
              onClick={onImmersiveMode}
            >
              <Sparkles size={18} />
            </button>
          </div>
        </div>

        {!isEntering && (
          <Sidebar
            key={`sidebar-${sidebarRefreshKey}`}
            collapsed={!sidebarOpen}
            onToggle={() => setSidebarOpen(!sidebarOpen)}
            onOpenSettings={() => setSettingsOpen(true)}
            onNewChat={handleNewChat}
            onSelectSession={handleSelectSession}
            onSessionCreated={onSessionCreated}
            onDeleteSession={handleDeleteSession}
          />
        )}

        {/* 中间聊天区域 */}
        {messages.length === 0 && !isLoading ? (
          <div className="cf-welcome">
            <h1 className="cf-welcome-title">我是你的 EmotiMate</h1>
            <div className="cf-welcome-icon">
              <span style={{ fontSize: '48px', lineHeight: 1 }}>٩(๑´Ι`๑)۶</span>
            </div>
            <p className="cf-welcome-invite">
              邀请你对话~<br/>
              有什么想聊的吗？
            </p>
          </div>
        ) : (
          <div className="cf-messages">
            {messages.map((msg) => (
              visibleMessages.has(msg.id) && (
                <div
                  key={msg.id}
                  className={`cf-message ${msg.role}`}
                  style={{
                    animation: 'fadeSlideIn 0.3s ease',
                    transition: 'opacity 0.3s ease, transform 0.3s ease'
                  }}
                >
                  <div className="cf-avatar">
                    {msg.role === 'user' ? <User size={18} /> : <Bot size={18} />}
                  </div>
                  <div className="cf-bubble">
                    <div className="cf-message-content">
                      {msg.content || (isLoading && msg.role === 'assistant' && !msg.content ? '思考中...' : msg.content)}
                    </div>
                    <div className="cf-message-actions">
                      {msg.role === 'assistant' && (
                        <button
                          type="button"
                          className={`cf-message-action-btn audio-btn${isPlayingAudio && currentMessageRef.current === msg.id ? ' playing' : ''}`}
                          onClick={(e) => handlePlayAudio(msg, e)}
                          title={isPlayingAudio && currentMessageRef.current === msg.id ? '停止播放' : '播放语音'}
                        >
                          {isPlayingAudio && currentMessageRef.current === msg.id ? (
                            <span style={{ fontSize: '12px', fontWeight: 'bold' }}>■</span>
                          ) : (
                            <Volume2 size={14} />
                          )}
                        </button>
                      )}
                      <button
                        className="cf-message-action-btn"
                        onClick={() => handleDeleteMessage(msg.id)}
                        title="删除消息"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              )
            ))}
            
            <div ref={messagesEndRef} />
          </div>
        )}

        {/* 底部输入框 */}
        <div className="cf-input-area">
          <ChatInput
            value={inputText}
            onChange={setInputText}
            onSend={handleSendMessage}
            disabled={isLoading}
            isLoading={isLoading}
            isRecording={isRecording}
            onVoiceToggle={handleVoiceToggle}
            onPause={() => {
              stopAudioPlayback();
              setIsLoading(false);
            }}
            enableStreamingASR={voiceInputEnabled}
            useRealtimeEmotionASR={voiceInputEnabled}
            emotionInterval={recognitionInterval}
            onInterimResult={(text) => {
              if (text) {
                setInputText(text);
              }
            }}
            onEmotionSync={(asrText, emotion) => {
              if (asrText && asrText.trim()) {
                const currentEmotion = emotion || detectEmotion();
                const combined = `(${currentEmotion})${asrText}`;
                setInputText(combined);
              }
            }}
          />
        </div>

        {/* 设置弹窗 */}
        <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />

        {/* 删除确认弹窗 */}
        <DeleteConfirmModal
          open={deleteModalOpen}
          title="删除消息"
          message="确定要删除这条消息吗？"
          onConfirm={confirmDeleteMessage}
          onCancel={() => {
            setDeleteModalOpen(false);
            setMessageToDelete(null);
          }}
        />
        
        {/* 相机窗口 - 仅在录音时显示 */}
        <CameraWindow 
          isActive={cameraEnabled && isRecording} 
          onClose={() => setCameraEnabled(false)} 
        />
      </div>
    </>
  );
}
