/**
 * 实时语音识别 Hook
 * 功能：
 * - 实时录制音频并发送到后端
 * - 从后端读取配置（interval_ms, chunks_to_accumulate）
 * - 实时更新输入框（追加而不是覆盖）
 */
import { useState, useCallback, useRef, useEffect } from 'react';

interface UseStreamingASROptions {
  onInterimResult?: (text: string) => void;
  onFinalResult?: (text: string) => void;
  onError?: (error: string) => void;
  apiBase?: string;
}

interface ASRConfig {
  asr_interval_ms: number;
  chunks_to_accumulate: number;
}

interface UseStreamingASRReturn {
  isRecording: boolean;
  interimText: string;
  finalText: string;
  config: ASRConfig | null;
  startRecording: () => Promise<void>;
  stopRecording: () => void;
  clearText: () => void;
}

export function useStreamingASR(options: UseStreamingASROptions = {}): UseStreamingASRReturn {
  const {
    onInterimResult,
    onFinalResult,
    onError,
    apiBase = 'http://127.0.0.1:8081'
  } = options;

  const [isRecording, setIsRecording] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [finalText, setFinalText] = useState('');
  const [config, setConfig] = useState<ASRConfig | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const sessionIdRef = useRef<string | null>(null);
  const intervalIdRef = useRef<number | null>(null);
  const asrIntervalRef = useRef<number>(5000); // 添加 asrIntervalRef

  const startRecording = useCallback(async () => {
    try {
      // 请求麦克风权限
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

      // 创建 MediaRecorder
      const mediaRecorder = new MediaRecorder(stream, {
        mimeType: 'audio/webm;codecs=opus'
      });

      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      // 开始录制
      mediaRecorder.start();
      setIsRecording(true);

      // 开始流式 ASR 会话 - 从后端读取配置
      const startResponse = await fetch(`${apiBase}/api/asr/stream/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });

      const startData = await startResponse.json();
      if (startData.success) {
        sessionIdRef.current = startData.session_id;
        // 读取后端配置
        const asrInterval = startData.asr_interval_ms || 5000;
        const chunksToAccumulate = startData.chunks_to_accumulate || 1;
        asrIntervalRef.current = asrInterval; // 保存到 ref
        setConfig({
          asr_interval_ms: asrInterval,
          chunks_to_accumulate: chunksToAccumulate
        });
        console.log('流式 ASR 会话已创建:', sessionIdRef.current, '配置:', { asrInterval, chunksToAccumulate });
      } else {
        throw new Error('创建流式会话失败');
      }

      // 收集音频数据
      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      // 设置定时发送 - 使用后端返回的间隔时间
      const sendInterval = asrIntervalRef.current;
      intervalIdRef.current = setInterval(async () => {
        if (audioChunksRef.current.length === 0) return;

        // 合并音频块
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        audioChunksRef.current = [];

        // 转换为 base64
        const reader = new FileReader();
        reader.readAsDataURL(audioBlob);
        reader.onloadend = async () => {
          const base64 = (reader.result as string).split(',')[1];

          try {
            const response = await fetch(`${apiBase}/api/asr/stream/audio`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                session_id: sessionIdRef.current,
                audio: base64,
                is_final: false
              })
            });

            const data = await response.json();

            if (data.success && data.status === 'accumulated_result' && data.accumulated_text) {
              const newText = data.accumulated_text.trim();
              if (newText) {
                setFinalText(prev => {
                  const updated = prev ? `${prev} ${newText}` : newText;
                  onFinalResult?.(updated);
                  return updated;
                });
              }
            }
          } catch (err) {
            console.error('发送音频失败:', err);
            onError?.('发送音频失败');
          }
        };
      }, sendInterval);

    } catch (err) {
      console.error('开始录制失败:', err);
      onError?.('无法访问麦克风');
      setIsRecording(false);
    }
  }, [apiBase, onFinalResult, onError]);

  const stopRecording = useCallback(async () => {
    if (!mediaRecorderRef.current || !sessionIdRef.current) return;

    try {
      // 停止定时器
      if (intervalIdRef.current) {
        clearInterval(intervalIdRef.current);
        intervalIdRef.current = null;
      }

      // 发送最终音频块
      if (audioChunksRef.current.length > 0) {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.readAsDataURL(audioBlob);
        reader.onloadend = async () => {
          const base64 = (reader.result as string).split(',')[1];

          try {
            await fetch('http://127.0.0.1:8081/api/asr/stream/audio', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                session_id: sessionIdRef.current,
                audio: base64,
                is_final: true
              })
            });
          } catch (err) {
            console.error('发送最终音频失败:', err);
          }
        };
      }

      // 结束会话
      await fetch('http://127.0.0.1:8081/api/asr/stream/end', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: sessionIdRef.current })
      });

    } catch (err) {
      console.error('停止录制失败:', err);
    } finally {
      // 停止 MediaRecorder
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }

      // 关闭所有音轨
      mediaRecorderRef.current?.stream.getTracks().forEach(track => track.stop());

      setIsRecording(false);
      sessionIdRef.current = null;
      audioChunksRef.current = [];
    }
  }, []);

  const clearText = useCallback(() => {
    setInterimText('');
    setFinalText('');
  }, []);

  // 清理
  useEffect(() => {
    return () => {
      if (intervalIdRef.current) {
        clearInterval(intervalIdRef.current);
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  return {
    isRecording,
    interimText,
    finalText,
    config,
    startRecording,
    stopRecording,
    clearText
  };
}
