import { useCallback, useRef, useEffect } from 'react';
import { useEmotionStore } from './useEmotionStore';

const API_BASE = 'http://127.0.0.1:8081';

interface UseEmotionDetectionReturn {
  startDetection: () => void;
  stopDetection: () => void;
  captureFrame: () => Promise<string | null>;
  currentEmotion: string | null;
}

export function useEmotionDetection(): UseEmotionDetectionReturn {
  const { enabled, interval, currentEmotion, setCurrentEmotion } = useEmotionStore();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const captureFrame = useCallback(async (): Promise<string | null> => {
    if (!videoRef.current || !canvasRef.current) return null;

    const video = videoRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');

    if (!ctx || video.readyState !== video.HAVE_ENOUGH_DATA) return null;

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    ctx.drawImage(video, 0, 0);

    const base64 = canvas.toDataURL('image/jpeg', 0.8).split(',')[1];
    return base64 || null;
  }, []);

  const analyzeEmotion = useCallback(async (base64Image: string) => {
    try {
      const response = await fetch(`${API_BASE}/api/vision/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: base64Image }),
      });

      if (!response.ok) return;

      const data = await response.json();
      if (data.emotions && data.emotions.length > 0) {
        setCurrentEmotion(data.emotions[0].dominant_emotion);
      }
    } catch (error) {
      console.warn('情感检测失败:', error);
    }
  }, [setCurrentEmotion]);

  const startDetection = useCallback(async () => {
    if (!enabled) return;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 320, height: 240, facingMode: 'user' }
      });
      streamRef.current = stream;

      const video = document.createElement('video');
      video.srcObject = stream;
      video.playsInline = true;
      video.muted = true;
      await video.play();
      videoRef.current = video;

      const canvas = document.createElement('canvas');
      canvasRef.current = canvas;

      timerRef.current = setInterval(async () => {
        const frame = await captureFrame();
        if (frame) {
          await analyzeEmotion(frame);
        }
      }, interval * 1000);

    } catch (error) {
      console.warn('无法启动摄像头:', error);
    }
  }, [enabled, interval, captureFrame, analyzeEmotion]);

  const stopDetection = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }

    videoRef.current = null;
    setCurrentEmotion(null);
  }, [setCurrentEmotion]);

  useEffect(() => {
    return () => {
      stopDetection();
    };
  }, [stopDetection]);

  return {
    startDetection,
    stopDetection,
    captureFrame,
    currentEmotion,
  };
}
