import React, { useCallback, useState, useRef, useEffect } from 'react';
import { Send, Mic, MicOff, Square } from 'lucide-react';
import { VoiceInputOverlay } from './VoiceInputOverlay';

const API_BASE = 'http://127.0.0.1:8081';

interface ChatInputProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  disabled?: boolean;
  isRecording?: boolean;
  isLoading?: boolean;
  onVoiceToggle?: () => void;
  onAudioRecorded?: (audioBlob: Blob) => void;
  onPause?: () => void;
  onError?: (error: string) => void;
  // 实时语音识别相关
  enableStreamingASR?: boolean;
  onInterimResult?: (text: string) => void;
  // 实时情感+语音统一模式
  useRealtimeEmotionASR?: boolean;
  // 情感同步回调（每5秒调用一次，传入当前语音文本）
  onEmotionSync?: (asrText: string, emotion: string) => void;
  // 情感检测间隔（秒）
  emotionInterval?: number;
}

export function ChatInput({
  value,
  onChange,
  onSend,
  disabled = false,
  isRecording = false,
  isLoading = false,
  onVoiceToggle,
  onAudioRecorded,
  onPause,
  onError,
  enableStreamingASR = false,
  onInterimResult,
  useRealtimeEmotionASR = false,
  onEmotionSync,
  emotionInterval = 5,
}: ChatInputProps) {
  const [audioLevels, setAudioLevels] = useState<number[]>([]);
  const [streamingFinalText, setStreamingFinalText] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const sessionIdRef = useRef<string | null>(null);
  const streamingIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const prevFinalTextRef = useRef<string>('');
  // 实时情感+语音统一模式相关
  const realtimeSessionIdRef = useRef<string | null>(null);
  const realtimeIntervalRef = useRef<NodeJS.Timeout | null>(null);
  // 情感+语音同步定时器（每5秒触发一次，结合语音和情感）
  const emotionSyncIntervalRef = useRef<NodeJS.Timeout | null>(null);
  // 情感检测函数引用
  const detectEmotionRef = useRef<(() => string) | null>(null);
  // 累积的语音文本引用（用于情感同步）
  const streamingFinalTextRef = useRef<string>('');

  const adjustHeight = useCallback(() => {
    const textarea = textareaRef.current;
    if (textarea) {
      textarea.style.height = 'auto';
      textarea.style.height = `${Math.min(textarea.scrollHeight, 120)}px`;
    }
  }, []);

  useEffect(() => {
    adjustHeight();
  }, [value, adjustHeight]);

  // 清理定时器和会话
  useEffect(() => {
    return () => {
      if (streamingIntervalRef.current) {
        clearInterval(streamingIntervalRef.current);
      }
      if (realtimeIntervalRef.current) {
        clearInterval(realtimeIntervalRef.current);
      }
      if (emotionSyncIntervalRef.current) {
        clearInterval(emotionSyncIntervalRef.current);
      }
      if (sessionIdRef.current) {
        fetch('http://127.0.0.1:8081/api/asr/stream/end', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ session_id: sessionIdRef.current })
        }).catch(() => {});
      }
      if (realtimeSessionIdRef.current) {
        fetch('http://127.0.0.1:8081/api/realtime/end', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ session_id: realtimeSessionIdRef.current })
        }).catch(() => {});
      }
    };
  }, []);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!disabled && value.trim()) {
        onSend();
      }
    }
  }, [disabled, value, onSend]);

  const startRecording = useCallback(async () => {
    if (!onVoiceToggle) return;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      console.log('已经在录音中');
      return;
    }

    console.log('startRecording called, useRealtimeEmotionASR:', useRealtimeEmotionASR, 'enableStreamingASR:', enableStreamingASR);

    try {
      // 1. 先创建会话获取配置（使用配置中的 interval）
      let asrIntervalMs = 4000; // 默认值
      if (useRealtimeEmotionASR) {
        console.log('使用实时情感+ASR模式，开始创建会话...');
        try {
          const startResponse = await fetch('http://127.0.0.1:8081/api/realtime/start', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({})
          });
          const startData = await startResponse.json();
          if (startData.success) {
            realtimeSessionIdRef.current = startData.session_id;
            asrIntervalMs = startData.config.asr_interval_ms || 4000;
            console.log('实时会话已创建:', realtimeSessionIdRef.current, 'ASR间隔:', asrIntervalMs);
          }
        } catch (err) {
          console.error('创建实时会话失败:', err);
        }
      } else if (enableStreamingASR) {
        console.log('使用流式ASR模式...');
        try {
          const startResponse = await fetch('http://127.0.0.1:8081/api/asr/stream/start', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({})
          });
          const startData = await startResponse.json();
          if (startData.success) {
            sessionIdRef.current = startData.session_id;
            console.log('流式会话已创建:', sessionIdRef.current);
          }
        } catch (err) {
          console.error('创建流式会话失败:', err);
        }
      } else {
        console.log('未启用任何ASR模式!');
      }

      // 2. 开始录音（使用配置中的 interval 作为 timeslice）
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];

      const ctx = new AudioContext();
      const source = ctx.createMediaStreamSource(stream);
      const analyz = ctx.createAnalyser();
      analyz.fftSize = 256;
      source.connect(analyz);

      setAudioLevels([]);
      const levels: number[] = [];
      let animating = true;

      const updateLevels = () => {
        if (!animating) return;
        const dataArray = new Uint8Array(analyz.frequencyBinCount);
        analyz.getByteFrequencyData(dataArray);
        const avg = dataArray.reduce((a, b) => a + b, 0) / dataArray.length / 255;
        levels.push(avg);
        if (levels.length > 20) levels.shift();
        setAudioLevels([...levels]);
        requestAnimationFrame(updateLevels);
      };

      recorder.ondataavailable = (e) => {
        console.log('ondataavailable called, size:', e.data.size);
        if (e.data.size > 0) {
          audioChunksRef.current.push(e.data);
          console.log('audioChunksRef now has', audioChunksRef.current.length, 'chunks');
        }
      };

      // 实时情感+语音统一模式处理
      const sendAudioForRealtime = async (isFinal: boolean = false) => {
        console.log('sendAudioForRealtime called, audioChunksRef.length:', audioChunksRef.current.length, 'isFinal:', isFinal);
        if (audioChunksRef.current.length === 0) return;

        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.readAsDataURL(audioBlob);
        reader.onloadend = async () => {
          const base64 = (reader.result as string).split(',')[1];

          try {
            // 实时情感 + 语音统一模式
            if (useRealtimeEmotionASR) {
              if (!realtimeSessionIdRef.current) {
                // 开始新的实时会话
                const startResponse = await fetch('http://127.0.0.1:8081/api/realtime/start', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({})
                });
                const startData = await startResponse.json();
                if (startData.success) {
                  realtimeSessionIdRef.current = startData.session_id;
                  console.log('实时会话已创建:', realtimeSessionIdRef.current);
                }
              }

              // 发送音频块
              const response = await fetch('http://127.0.0.1:8081/api/realtime/audio', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  session_id: realtimeSessionIdRef.current,
                  audio: base64,
                  is_final: isFinal
                })
              });
              const data = await response.json();

              if (data.success && data.asr_result && data.asr_result.text) {
                const newText = data.asr_result.text.trim();
                if (newText) {
                  streamingFinalTextRef.current = streamingFinalTextRef.current
                    ? `${streamingFinalTextRef.current} ${newText}`
                    : newText;
                  setStreamingFinalText(streamingFinalTextRef.current);
                  onInterimResult?.(streamingFinalTextRef.current);
                }
              }
            }
          } catch (err) {
            console.error('实时处理失败:', err);
          } finally {
            // 清空音频块缓冲区，避免重复发送
            audioChunksRef.current = [];
          }
        };
      };

      // 实时 ASR 处理
      const sendAudioForASR = async (isFinal: boolean = false) => {
        if (audioChunksRef.current.length === 0) return;

        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.readAsDataURL(audioBlob);
        reader.onloadend = async () => {
          const base64 = (reader.result as string).split(',')[1];

          try {
            if (enableStreamingASR) {
              // 流式 ASR 模式
              if (!sessionIdRef.current) {
                // 开始新的流式会话
                const startResponse = await fetch('http://127.0.0.1:8081/api/asr/stream/start', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({})
                });
                const startData = await startResponse.json();
                if (startData.success) {
                  sessionIdRef.current = startData.session_id;
                }
              }

              // 发送音频块
              const response = await fetch('http://127.0.0.1:8081/api/asr/stream/audio', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  session_id: sessionIdRef.current,
                  audio: base64,
                  is_final: isFinal
                })
              });
              const data = await response.json();

              if (data.success && data.text) {
                const newText = data.text.trim();
                if (newText) {
                  setStreamingFinalText(prev => {
                    const updated = prev ? `${prev} ${newText}` : newText;
                    // 通知外部（用于更新输入框）
                    onInterimResult?.(updated);
                    return updated;
                  });
                }
              }
            } else {
              // 普通 ASR 模式
              const formData = new FormData();
              formData.append('audio', audioBlob, 'recording.webm');

              const response = await fetch(`${API_BASE}/api/audio/transcribe`, {
                method: 'POST',
                body: formData,
              });

              if (!response.ok) {
                throw new Error(`请求失败: ${response.status}`);
              }

              const data = await response.json();
              if (data.text) {
                onChange(data.text);
              } else if (data.error) {
                throw new Error(data.error);
              }
            }
          } catch (err) {
            console.error('ASR 识别失败:', err);
          }
        };
      };

      recorder.onstop = async () => {
        animating = false;

        // 停止定时器
        if (streamingIntervalRef.current) {
          clearInterval(streamingIntervalRef.current);
          streamingIntervalRef.current = null;
        }
        if (realtimeIntervalRef.current) {
          clearInterval(realtimeIntervalRef.current);
          realtimeIntervalRef.current = null;
        }

        // 发送最终音频 - 根据模式选择
        if (useRealtimeEmotionASR) {
          // 实时情感+语音统一模式
          await sendAudioForRealtime(true);

          // 获取完整历史并结束会话
          if (realtimeSessionIdRef.current) {
            try {
              const historyResponse = await fetch('http://127.0.0.1:8081/api/realtime/history', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ session_id: realtimeSessionIdRef.current })
              });
              const historyData = await historyResponse.json();
              if (historyData.text_history) {
                const fullText = historyData.text_history.join(' ');
                onInterimResult?.(fullText);
              }
            } catch (err) {
              console.error('获取实时历史失败:', err);
            }

            await fetch('http://127.0.0.1:8081/api/realtime/end', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ session_id: realtimeSessionIdRef.current })
            });
            realtimeSessionIdRef.current = null;
          }
        } else if (enableStreamingASR) {
          // 普通流式 ASR 模式
          await sendAudioForASR(true);

          // 结束流式会话
          if (sessionIdRef.current) {
            await fetch('http://127.0.0.1:8081/api/asr/stream/end', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ session_id: sessionIdRef.current })
            });
            sessionIdRef.current = null;
          }
        }

        stream.getTracks().forEach((track) => track.stop());
        if (ctx.state !== 'closed') {
          ctx.close();
        }
        audioContextRef.current = null;
      };

      recorder.start(asrIntervalMs);
      mediaRecorderRef.current = recorder;
      audioContextRef.current = ctx;
      analyserRef.current = analyz;
      onVoiceToggle();
      updateLevels();

      // 启动定时发送音频（使用配置的间隔）
      if (useRealtimeEmotionASR) {
        // 启动定时发送音频
        realtimeIntervalRef.current = setInterval(() => {
          sendAudioForRealtime(false);
        }, asrIntervalMs);
        // 每 5 秒结合情感和语音文本输出到输入框
        emotionSyncIntervalRef.current = setInterval(() => {
          const currentText = streamingFinalTextRef.current;
          if (currentText && onEmotionSync) {
            onEmotionSync(currentText, '');
          }
        }, emotionInterval * 1000);
      } else if (enableStreamingASR) {
        // 启动定时发送音频
        streamingIntervalRef.current = setInterval(() => {
          sendAudioForASR(false);
        }, asrIntervalMs);
      }
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : '无法启动录音，请检查麦克风权限';
      console.error('Failed to start recording:', err);
      if (onError) {
        onError(errorMsg);
      }
    }
  }, [onVoiceToggle, onChange, onError, enableStreamingASR, useRealtimeEmotionASR, onInterimResult, onEmotionSync, emotionInterval]);

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      audioContextRef.current.close();
      audioContextRef.current = null;
    }
    if (streamingIntervalRef.current) {
      clearInterval(streamingIntervalRef.current);
      streamingIntervalRef.current = null;
    }
    if (realtimeIntervalRef.current) {
      clearInterval(realtimeIntervalRef.current);
      realtimeIntervalRef.current = null;
    }
    if (emotionSyncIntervalRef.current) {
      clearInterval(emotionSyncIntervalRef.current);
      emotionSyncIntervalRef.current = null;
    }
    if (realtimeSessionIdRef.current) {
      fetch('http://127.0.0.1:8081/api/realtime/end', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: realtimeSessionIdRef.current })
      }).catch(() => {});
      realtimeSessionIdRef.current = null;
    }
    setAudioLevels([]);
    if (onVoiceToggle) {
      onVoiceToggle();
    }
  }, [onVoiceToggle]);

  const handleVoiceToggle = useCallback(() => {
    if (isRecording) {
      stopRecording();
    } else {
      startRecording();
    }
  }, [isRecording, startRecording, stopRecording]);

  return (
    <>
      <style>{`
        .chat-input-wrapper {
          position: fixed;
          bottom: 24px;
          left: 50%;
          transform: translateX(-50%);
          padding: 0;
          width: 90%;
          max-width: 900px;
          z-index: 100;
        }

        .chat-input-container {
          max-width: 900px;
          width: 100%;
          margin: 0 auto;
          display: flex;
          gap: 12px;
          align-items: flex-end;
          background: transparent;
          backdrop-filter: none;
          border: 1px solid rgba(230, 126, 34, 0.12);
          border-radius: 24px;
          padding: 8px 8px 8px 20px;
          box-shadow: 0 8px 32px rgba(0, 0, 0, 0.08);
          transition: all 0.3s ease;
          box-sizing: border-box;
        }

        .chat-input-container:focus-within {
          border-color: rgba(230, 126, 34, 0.3);
          box-shadow: 0 12px 40px rgba(230, 126, 34, 0.15);
        }

        .chat-input-textarea {
          flex: 1;
          border: none;
          background: transparent;
          font-size: 14px;
          font-family: 'Noto Sans SC', sans-serif;
          color: #333;
          resize: none;
          outline: none;
          min-height: 40px;
          max-height: 120px;
          padding: 8px 0;
          line-height: 1.5;
        }

        .chat-input-textarea::placeholder {
          color: rgba(0, 0, 0, 0.35);
        }

        .chat-input-actions {
          display: flex;
          gap: 8px;
          align-items: center;
        }

        .chat-input-voice-btn {
          width: 44px;
          height: 44px;
          border-radius: 50%;
          background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
          border: none;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: all 0.25s ease;
          flex-shrink: 0;
          box-shadow: 0 4px 16px rgba(230, 126, 34, 0.3);
          color: #fff;
        }

        .chat-input-voice-btn:hover {
          transform: scale(1.05);
          box-shadow: 0 6px 20px rgba(230, 126, 34, 0.4);
        }

        .chat-input-voice-btn.recording {
          background: linear-gradient(135deg, #e74c3c 0%, #c0392b 100%);
          animation: inputPulse 1.5s ease-in-out infinite;
        }

        @keyframes inputPulse {
          0%, 100% { transform: scale(1); }
          50% { transform: scale(1.1); }
        }

        .chat-input-send-btn {
          width: 40px;
          height: 40px;
          border-radius: 50%;
          background: linear-gradient(135deg, #e67e22 0%, #f39c12 100%);
          border: none;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: all 0.25s ease;
          flex-shrink: 0;
          box-shadow: 0 4px 16px rgba(230, 126, 34, 0.3);
          color: #fff;
        }

        .chat-input-send-btn:hover:not(:disabled) {
          transform: scale(1.05);
          box-shadow: 0 6px 20px rgba(230, 126, 34, 0.4);
        }

        .chat-input-send-btn:active:not(:disabled) {
          transform: scale(0.95);
        }

        .chat-input-send-btn:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }

        .chat-input-pause-btn {
          width: 40px;
          height: 40px;
          border-radius: 50%;
          background: linear-gradient(135deg, #e74c3c 0%, #c0392b 100%);
          border: none;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: all 0.25s ease;
          flex-shrink: 0;
          box-shadow: 0 4px 16px rgba(231, 76, 60, 0.3);
          color: #fff;
        }

        .chat-input-pause-btn:hover {
          transform: scale(1.05);
          box-shadow: 0 6px 20px rgba(231, 76, 60, 0.4);
        }

        .chat-input-pause-btn:active {
          transform: scale(0.95);
        }
      `}</style>

      <div className="chat-input-wrapper">
        <VoiceInputOverlay
          audioLevels={audioLevels}
          isRecording={isRecording}
          onStop={stopRecording}
        />

        <div className="chat-input-container">
          <textarea
            ref={textareaRef}
            className="chat-input-textarea"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="输入消息..."
            disabled={disabled}
            rows={1}
          />
          <div className="chat-input-actions">
            <button
              className={`chat-input-voice-btn ${isRecording ? 'recording' : ''}`}
              onClick={handleVoiceToggle}
              title={isRecording ? '停止录音' : '开始录音'}
              type="button"
            >
              {isRecording ? <MicOff size={18} /> : <Mic size={18} />}
            </button>
            {isLoading ? (
              <button
                className="chat-input-pause-btn"
                onClick={onPause}
                title="暂停生成"
                type="button"
              >
                <Square size={16} />
              </button>
            ) : (
              <button
                className="chat-input-send-btn"
                onClick={onSend}
                disabled={disabled || !value.trim()}
                title="发送消息"
                type="button"
              >
                <Send size={16} />
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
