'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import { Sparkles, ChevronLeft, ChevronRight, User, Bot, Trash2, Volume2 } from 'lucide-react';
import { ChatInput } from '../../components/input';
import { Sidebar } from '../../components/sidebar';
import { SettingsModal } from '../../components/settings/SettingsModal';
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
  const bubbleTimerRefs = useRef<Map<string, number>>(new Map());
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
    return `http://127.0.0.1:8081/output/${qaFolder}/audio/${audioFileName}`;
  }, []);

  // 生成表情 JSON URL
  // 表情文件路径: /output/{qa_folder}/expression/expr_{qa_id}_0000.json
  const generateExpressionUrl = useCallback((qaFolder: string, index: number) => {
    const parts = qaFolder.split(/[/\\]/);
    const qaId = parts[parts.length - 1]; // qa_20260420_222312_31f958df
    const paddedIndex = index.toString().padStart(4, '0');
    const exprFileName = `expr_${qaId}_${paddedIndex}.json`;
    return `http://127.0.0.1:8081/output/${qaFolder}/expression/${exprFileName}`;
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

        const response = await fetch('http://127.0.0.1:8081/api/session/delete_qa', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ 
            session_id: currentSessionId, 
            qa_id: qaIdToDelete 
          }),
        });

        if (response.ok) {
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
      const res = await fetch(`http://127.0.0.1:8081/api/chat/sessions/${sessionId}/messages`);
      const data = await res.json();
      const msgs = data.session?.messages || [];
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
    setMessages([]);
  }, []);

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
      const res = await fetch(`http://127.0.0.1:8081/api/chat/sessions/${sessionId}/messages`);
      const data = await res.json();
      console.log('加载会话响应:', JSON.stringify(data, null, 2));
      const msgs = data.session?.messages || [];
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
              : `http://127.0.0.1:8081${item.expressionUrl}`;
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
              : `http://127.0.0.1:8081${item.audioUrl}`;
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
      const response = await fetch('http://127.0.0.1:8081/api/llm/chat/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          message: inputText.trim(), 
          session_id: currentSessionId,
          max_length: maxResponseLength
        })
      });

      if (!response.ok) throw new Error('请求失败');

      const reader = response.body?.getReader();
      if (!reader) throw new Error('无法读取响应流');

      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const data = line.slice(6);
            if (data === '[DONE]') {
              continue;
            }

            try {
              const parsed = JSON.parse(data);
              if (parsed.type === 'session_id' && parsed.session_id) {
                setCurrentSessionId(parsed.session_id);
                setGlobalSessionId(parsed.session_id);
                onSessionCreated?.(parsed.session_id);
                continue;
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
                
                break;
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
                  audioUrl = parsed.audio_url;
                  const fullAudioUrl = audioUrl.startsWith('http')
                    ? audioUrl
                    : `http://127.0.0.1:8081${audioUrl}`;
                  audioUrls.push(fullAudioUrl);

                  // 流式播放：收到音频URL立即加入播放队列
                  if (enableVoice) {
                    streamPlaybackQueueRef.current.push({
                      audioUrl: fullAudioUrl,
                      expressionUrl: parsed.expression_url
                        ? (parsed.expression_url.startsWith('http')
                          ? parsed.expression_url
                          : `http://127.0.0.1:8081${parsed.expression_url}`)
                        : ''
                    });
                    playStreamQueue();
                  }
                }
                if (parsed.expression_url) {
                  expressionUrl = parsed.expression_url;
                }
              }
            } catch (e) {
              // ignore parse errors
            }
          }
        }
      }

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
      <style>{`
        .cf-layout {
          width: 100%;
          height: 100%;
          display: flex;
          flex-direction: column;
          position: relative;
          overflow: hidden;
          background: transparent;
        }

        /* 顶部按钮栏 */
        .cf-top-bar {
          height: 56px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 0 12px;
          flex-shrink: 0;
          z-index: 10;
          position: relative;
        }

        .cf-top-left-btns {
          display: flex;
          gap: 8px;
        }

        .cf-top-right-btns {
          display: flex;
          gap: 8px;
        }

        .cf-btn {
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
          transition: all 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
          color: #e67e22;
          box-shadow: 0 4px 20px rgba(0, 0, 0, 0.1);
        }

        .cf-btn:hover {
          transform: scale(1.08);
          background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
          border-color: transparent;
          color: #fff;
          box-shadow: 0 8px 30px rgba(230, 126, 34, 0.4);
        }

        .cf-btn:active {
          transform: scale(0.95);
        }

        .cf-btn.active {
          background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
          border-color: transparent;
          color: #fff;
        }

        /* 中间聊天区域 */
        .cf-messages {
          flex: 1;
          overflow-y: auto;
          padding: 0 24px;
          display: flex;
          flex-direction: column;
          gap: 20px;
          min-height: 0;
        }

        .cf-message {
          display: flex;
          gap: 12px;
          max-width: 70%;
          animation: fadeSlideIn 0.3s ease;
        }

        .cf-message.user {
          align-self: flex-end;
          flex-direction: row-reverse;
          max-width: 40%;
        }

        .cf-message.assistant {
          align-self: flex-start;
          max-width: 70%;
        }

        @keyframes fadeSlideIn {
          from { opacity: 0; transform: translateY(8px); }
          to { opacity: 1; transform: translateY(0); }
        }

        .cf-avatar {
          width: 36px;
          height: 36px;
          border-radius: 10px;
          background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
          display: flex;
          align-items: center;
          justify-content: center;
          color: #fff;
          flex-shrink: 0;
        }

        .cf-message.assistant .cf-avatar {
          background: rgba(255, 255, 255, 0.9);
          border: 1px solid rgba(230, 126, 34, 0.15);
          color: #e67e22;
        }

        .cf-bubble {
          flex: 1;
          min-width: 0;
          display: flex;
          flex-direction: column;
          gap: 4px;
        }

        .cf-message.user .cf-bubble {
          align-items: flex-end;
        }

        .cf-message.assistant .cf-bubble {
          align-items: flex-start;
        }

        .cf-message-content {
          padding: 12px 16px;
          border-radius: 14px;
          font-size: 14px;
          line-height: 1.6;
          color: #333;
          word-wrap: break-word;
          overflow-wrap: break-word;
          max-width: 100%;
        }

        .cf-message.user .cf-message-content {
          background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
          color: #fff;
          border-bottom-right-radius: 4px;
        }

        .cf-message.assistant .cf-message-content {
          background: #fff;
          border: 1px solid rgba(230, 126, 34, 0.1);
          border-bottom-left-radius: 4px;
        }

        .cf-message-actions {
          display: flex;
          gap: 8px;
          align-items: center;
          padding: 4px 0;
        }

        .cf-message.user .cf-message-actions {
          justify-content: flex-end;
        }

        .cf-message-action-btn {
          width: 28px;
          height: 28px;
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

        .cf-message-action-btn:hover {
          background: #fee2e2;
          border-color: #ef4444;
          color: #ef4444;
          transform: scale(1.1);
        }

        .cf-message-action-btn.audio-btn {
          color: #0ea5e9;
          border-color: #0ea5e9;
        }

        .cf-message-action-btn.audio-btn:hover {
          background: #e0f2fe;
          border-color: #0ea5e9;
          color: #0ea5e9;
        }

        .cf-message-action-btn.audio-btn.playing {
          background: #0ea5e9;
          color: #fff;
          animation: pulse 1.5s ease-in-out infinite;
        }

        @keyframes pulse {
          0%, 100% {
            transform: scale(1);
            box-shadow: 0 2px 8px rgba(14, 165, 233, 0.3);
          }
          50% {
            transform: scale(1.15);
            box-shadow: 0 4px 16px rgba(14, 165, 233, 0.5);
          }
        }

        .cf-message {
          position: relative;
        }

        /* 底部输入框 - 高图层 */
        .cf-input-area {
          padding: 0 24px 24px;
          background: transparent;
          flex-shrink: 0;
          z-index: 10;
        }

        /* 欢迎界面 */
        .cf-welcome {
          flex: 1;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          min-height: 0;
        }

        .cf-welcome-title {
          font-family: 'Ma Shan Zheng', cursive;
          font-size: 32px;
          color: #e67e22;
          margin: 0 0 16px;
          text-align: center;
        }

        .cf-welcome-icon {
          color: #e67e22;
          margin-bottom: 24px;
          animation: bounce 2s ease-in-out infinite;
        }

        @keyframes bounce {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-10px); }
        }

        .cf-entering .cf-top-bar {
          animation: cfFadeIn 0.3s ease-out 0.05s both;
        }

        .cf-entering .cf-welcome,
        .cf-entering .cf-messages {
          animation: cfFadeIn 0.3s ease-out 0.1s both;
        }

        .cf-entering .cf-input-area {
          animation: cfFadeIn 0.3s ease-out 0.15s both;
        }

        @keyframes cfFadeIn {
          0% { opacity: 0; }
          100% { opacity: 1; }
        }

        .cf-welcome-invite {
          font-size: 16px;
          color: #666;
          text-align: center;
          line-height: 1.8;
          margin: 0;
        }

        @media (max-width: 768px) {
          .cf-messages {
            padding: 0 16px;
          }

          .cf-message {
            max-width: 70%;
          }

          .cf-message.user {
            max-width: 40%;
          }

          .cf-message.assistant {
            max-width: 70%;
          }

          .cf-welcome-title {
            font-size: 24px;
          }

          .cf-welcome-icon {
            font-size: 48px;
          }

          .cf-input-area {
            padding: 0 16px 16px;
          }
        }
      `}</style>

      <div className={`cf-layout ${isEntering ? 'cf-entering' : ''}`}>
        {/* 顶部按钮栏 */}
        <div className="cf-top-bar">
          <div className="cf-top-left-btns">
            <button
              className={`cf-btn ${sidebarOpen ? 'active' : ''}`}
              title={sidebarOpen ? '收起侧边栏' : '展开侧边栏'}
              onClick={() => setSidebarOpen(!sidebarOpen)}
            >
              {sidebarOpen ? <ChevronLeft size={18} /> : <ChevronRight size={18} />}
            </button>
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
