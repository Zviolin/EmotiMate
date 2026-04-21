/**
 * 实时 Vision + ASR 统一 Hook
 * 功能：
 * - 整合视觉情感和语音识别
 * - 使用统一配置，检测时间同步
 * - 实时输出情感和语音到输入框
 */
import { useState, useCallback, useRef, useEffect } from 'react';

interface RealtimeConfig {
  asr_interval_ms: number;
  skip_frames: number;
  emotion_summary_interval_ms: number;
}

interface UseRealtimeEmotionASROptions {
  onTextResult?: (text: string, isFinal: boolean) => void;
  onError?: (error: string) => void;
}

interface UseRealtimeEmotionASRReturn {
  isRecording: boolean;
  sessionId: string | null;
  config: RealtimeConfig | null;
  startRecording: () => Promise<void>;
  stopRecording: () => Promise<string>;
  clearSession: () => void;
}

export function useRealtimeEmotionASR(options: UseRealtimeEmotionASROptions = {}): UseRealtimeEmotionASRReturn {
  const { onTextResult, onError } = options;

  const [isRecording, setIsRecording] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [config, setConfig] = useState<RealtimeConfig | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const sendIntervalRef = useRef<number | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const startRecording = useCallback(async () => {
    // 防止重复启动
    if (isRecording || sessionId) {
      console.log('已经在录音中，跳过启动');
      return;
    }

    try {
      // 1. 创建会话
      const startResponse = await fetch('http://127.0.0.1:8081/api/realtime/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });

      const startData = await startResponse.json();
      if (!startData.success) {
        throw new Error(startData.error || '创建会话失败');
      }

      setSessionId(startData.session_id);
      setConfig({
        asr_interval_ms: startData.config.asr_interval_ms,
        skip_frames: startData.config.skip_frames,
        emotion_summary_interval_ms: startData.config.emotion_summary_interval_ms
      });

      console.log('实时会话已创建:', startData.session_id, '配置:', startData.config);

      // 2. 开始录音
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });
      streamRef.current = stream;

      const recorder = new MediaRecorder(stream, {
        mimeType: 'audio/webm;codecs=opus'
      });
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];

      // 3. 设置音频分析
      const ctx = new AudioContext();
      audioContextRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      analyserRef.current = analyser;

      // 4. 收集音频数据
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      // 5. 启动定时发送
      const intervalMs = startData.config.asr_interval_ms;
      sendIntervalRef.current = setInterval(async () => {
        if (audioChunksRef.current.length === 0) return;

        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        audioChunksRef.current = [];

        const reader = new FileReader();
        reader.readAsDataURL(audioBlob);
        reader.onloadend = async () => {
          const base64 = (reader.result as string).split(',')[1];

          try {
            const response = await fetch('http://127.0.0.1:8081/api/realtime/audio', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                session_id: startData.session_id,
                audio: base64,
                is_final: false
              })
            });

            const data = await response.json();
            if (data.success && data.asr_result && data.asr_result.text) {
              const text = data.asr_result.text.trim();
              if (text) {
                onTextResult?.(text, false);
              }
            }
          } catch (err) {
            console.error('发送音频失败:', err);
            onError?.('发送音频失败');
          }
        };
      }, intervalMs);

      // 6. 开始录音
      recorder.start(100); // 每 100ms 触发一次 ondataavailable
      setIsRecording(true);

    } catch (err) {
      console.error('开始录制失败:', err);
      onError?.(err instanceof Error ? err.message : '无法访问麦克风');
      setIsRecording(false);
    }
  }, [onTextResult, onError]);

  const stopRecording = useCallback(async (): Promise<string> => {
    return new Promise(async (resolve, reject) => {
      try {
        // 1. 停止定时发送
        if (sendIntervalRef.current) {
          clearInterval(sendIntervalRef.current);
          sendIntervalRef.current = null;
        }

        // 2. 停止录音
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }

        // 3. 发送最终音频
        if (sessionId && audioChunksRef.current.length > 0) {
          const finalBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
          const reader = new FileReader();
          reader.readAsDataURL(finalBlob);
          reader.onloadend = async () => {
            const base64 = (reader.result as string).split(',')[1];

            await fetch('http://127.0.0.1:8081/api/realtime/audio', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                session_id: sessionId,
                audio: base64,
                is_final: true
              })
            });

            // 获取最终历史
            const historyResponse = await fetch('http://127.0.0.1:8081/api/realtime/history', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ session_id: sessionId })
            });

            const historyData = await historyResponse.json();
            const fullText = historyData.text_history?.join(' ') || '';

            // 结束会话
            await fetch('http://127.0.0.1:8081/api/realtime/end', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ session_id: sessionId })
            });

            onTextResult?.(fullText, true);
            resolve(fullText);
          };
        } else {
          resolve('');
        }

        // 4. 清理资源
        if (streamRef.current) {
          streamRef.current.getTracks().forEach(track => track.stop());
          streamRef.current = null;
        }

        if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
          await audioContextRef.current.close();
          audioContextRef.current = null;
        }

        setIsRecording(false);
        setSessionId(null);

      } catch (err) {
        console.error('停止录制失败:', err);
        reject(err);
      }
    });
  }, [sessionId, onTextResult]);

  const clearSession = useCallback(() => {
    if (sessionId) {
      fetch('http://127.0.0.1:8081/api/realtime/end', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: sessionId })
      }).catch(() => {});
    }

    if (sendIntervalRef.current) {
      clearInterval(sendIntervalRef.current);
      sendIntervalRef.current = null;
    }

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }

    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      audioContextRef.current.close();
      audioContextRef.current = null;
    }

    setIsRecording(false);
    setSessionId(null);
    setConfig(null);
    audioChunksRef.current = [];
  }, [sessionId]);

  // 清理
  useEffect(() => {
    return () => {
      clearSession();
    };
  }, [clearSession]);

  return {
    isRecording,
    sessionId,
    config,
    startRecording,
    stopRecording,
    clearSession
  };
}
