import { useCallback, useRef, useEffect, useState } from 'react';
import { useAudioStore } from './useAudioStore';

export interface AudioPlaybackState {
  isPlaying: boolean;
  isPaused: boolean;
  currentTime: number;
  duration: number;
  error: string | null;
  lastPlayedUrl: string | null;
}

export function useAudioPlayer() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioQueueRef = useRef<string[]>([]);
  const isCurrentlyPlayingRef = useRef(false);
  const objectUrlRef = useRef<string | null>(null);

  const { volume, autoPlay } = useAudioStore();
  const [playbackState, setPlaybackState] = useState<AudioPlaybackState>({
    isPlaying: false,
    isPaused: false,
    currentTime: 0,
    duration: 0,
    error: null,
    lastPlayedUrl: null
  });

  // 清理之前的 ObjectURL 防止内存泄漏
  const cleanupCurrentUrl = useCallback(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }, []);

  // 初始化音频对象
  const getOrCreateAudio = useCallback(() => {
    if (!audioRef.current) {
      audioRef.current = new Audio();
      audioRef.current.volume = volume / 100;
      audioRef.current.preload = 'auto';

      // 添加播放事件监听
      audioRef.current.addEventListener('playing', () => {
        setPlaybackState(prev => ({
          ...prev,
          isPlaying: true,
          isPaused: false,
          error: null
        }));
      });

      audioRef.current.addEventListener('pause', () => {
        setPlaybackState(prev => ({
          ...prev,
          isPlaying: false,
          isPaused: true
        }));
      });

      audioRef.current.addEventListener('ended', () => {
        setPlaybackState(prev => ({
          ...prev,
          isPlaying: false,
          isPaused: false,
          currentTime: 0
        }));
        // 播放队列中的下一个音频
        processAudioQueue();
      });

      audioRef.current.addEventListener('timeupdate', () => {
        if (audioRef.current) {
          setPlaybackState(prev => ({
            ...prev,
            currentTime: audioRef.current!.currentTime,
            duration: audioRef.current!.duration || prev.duration
          }));
        }
      });

      audioRef.current.addEventListener('loadedmetadata', () => {
        if (audioRef.current) {
          setPlaybackState(prev => ({
            ...prev,
            duration: audioRef.current!.duration
          }));
        }
      });

      audioRef.current.addEventListener('error', (e) => {
        const error = audioRef.current?.error;
        let errorMessage = '音频加载失败';
        
        if (error) {
          switch (error.code) {
            case 1:
              errorMessage = '音频加载被用户中断';
              break;
            case 2:
              errorMessage = '网络错误导致音频加载失败';
              break;
            case 3:
              errorMessage = '音频解码失败';
              break;
            case 4:
              errorMessage = '不支持的音频格式';
              break;
          }
        }

        console.warn('音频播放失败:', e, error);
        setPlaybackState(prev => ({
          ...prev,
          isPlaying: false,
          error: errorMessage
        }));
        // 错误发生时也尝试播放下一个
        processAudioQueue();
      });
    }
    return audioRef.current;
  }, [volume]);

  // 处理音频队列
  const processAudioQueue = useCallback(() => {
    if (audioQueueRef.current.length > 0 && !isCurrentlyPlayingRef.current) {
      const nextUrl = audioQueueRef.current.shift();
      if (nextUrl) {
        play(nextUrl);
      }
    }
  }, []);

  // 播放音频函数
  const play = useCallback((url: string, enqueue: boolean = false) => {
    if (!autoPlay && !enqueue) {
      return;
    }

    // 如果请求排队且正在播放，则加入队列
    if (enqueue && isCurrentlyPlayingRef.current && playbackState.isPlaying) {
      audioQueueRef.current.push(url);
      return;
    }

    // 清理之前的音频
    cleanupCurrentUrl();

    const audio = getOrCreateAudio();
    
    // 如果是 Blob URL，保存引用以便后续清理
    if (url.startsWith('blob:')) {
      objectUrlRef.current = url;
    }

    audio.src = url;
    audio.volume = volume / 100;

    isCurrentlyPlayingRef.current = true;
    setPlaybackState(prev => ({
      ...prev,
      isPlaying: true,
      isPaused: false,
      error: null,
      lastPlayedUrl: url
    }));

    // 播放音频，同时处理自动播放策略限制
    audio.play()
      .then(() => {
        console.log('音频播放成功');
      })
      .catch((err) => {
        console.warn('音频播放失败（可能受浏览器自动播放策略限制）:', err);
        setPlaybackState(prev => ({
          ...prev,
          isPlaying: false,
          error: '需要用户交互才能播放音频'
        }));
        isCurrentlyPlayingRef.current = false;
      });
  }, [autoPlay, volume, getOrCreateAudio, cleanupCurrentUrl, playbackState.isPlaying]);

  // 播放队列函数
  const enqueue = useCallback((url: string) => {
    play(url, true);
  }, [play]);

  // 暂停函数
  const pause = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
    }
  }, []);

  // 恢复函数
  const resume = useCallback(() => {
    if (audioRef.current && playbackState.isPaused) {
      audioRef.current.play().catch((err) => {
        console.warn('恢复播放失败:', err);
      });
    }
  }, [playbackState.isPaused]);

  // 停止函数
  const stop = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    isCurrentlyPlayingRef.current = false;
    audioQueueRef.current = [];
    cleanupCurrentUrl();
  }, [cleanupCurrentUrl]);

  // 跳转到指定时间
  const seekTo = useCallback((time: number) => {
    if (audioRef.current) {
      audioRef.current.currentTime = time;
    }
  }, []);

  // 清理函数
  const destroy = useCallback(() => {
    stop();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
      audioRef.current.load();
      audioRef.current = null;
    }
  }, [stop]);

  // 音量变更
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = volume / 100;
    }
  }, [volume]);

  // 组件卸载时清理
  useEffect(() => {
    return () => {
      destroy();
    };
  }, [destroy]);

  return { 
    play, 
    pause, 
    resume, 
    stop, 
    enqueue,
    seekTo,
    destroy,
    ...playbackState 
  };
}
