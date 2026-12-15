import { useState, useEffect, useRef, useCallback } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { VRMFile, LogEntry, ChatMessage } from './types';
import { useAudioPlayer } from '../../hooks/useAudioPlayer';
import { useEmotionDetection } from '../../hooks/useEmotionDetection';
import { useUIStore } from '../../hooks/useUIStore';
import { BASE_URL, rollbackSession as apiRollbackSession } from '../../api';
import { SSEBuffer, stripThink } from './utils/text';


export interface UseEmotiChatReturn {
  vrmFiles: VRMFile[];
  apiConnected: boolean;
  logs: LogEntry[];
  modelReady: boolean;
  isLoadingVRM: boolean;
  selectedVRM: string | null;
  containerRef: React.RefObject<HTMLDivElement | null>;
  sceneRef: React.MutableRefObject<{ scene: THREE.Scene; camera: THREE.Camera; renderer: THREE.WebGLRenderer } | null>;
  controlsRef: React.MutableRefObject<OrbitControls | null>;
  setSelectedVRM: (path: string | null) => void;
  messages: ChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  isLoadingResponse: boolean;
  streamingStatus: 'idle' | 'receiving_text' | 'playing';
  isPaused: boolean;
  currentAudioDuration: number;
  sendMessage: (text: string) => Promise<void>;
  sendAudioMessage: (audioBlob: Blob, visionImage?: string) => Promise<void>;
  pauseResponse: () => void;
  inputText: string;
  setInputText: (text: string) => void;
  handleSendMessage: () => void;
  applyExpression: (expressionUrl: string) => void;
  stopExpression: () => void;
  stopAllPlayback: () => void;
  /** 重新拉取 VRM 列表（上传新模型后调用） */
  refreshVRMList: () => void;
  /** 本 hook 正在流式生成的会话 id（Viewer 用它跳过重复的历史加载） */
  streamingSessionIdRef: React.MutableRefObject<string | null>;
}

export function useEmotiChat(): UseEmotiChatReturn {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<{ scene: THREE.Scene; camera: THREE.Camera; renderer: THREE.WebGLRenderer } | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const vrmModelRef = useRef<THREE.Object3D | null>(null);
  const sceneInitializedRef = useRef(false);
  const initTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadVRMRef = useRef<((vrmPath: string) => void) | null>(null);
  const gltfLoaderRef = useRef<GLTFLoader | null>(null);
  const currentVrmPathRef = useRef<string | null>(null);

  const idleActionDataRef = useRef<any>(null);
  const idleAnimationDataRef = useRef<any>(null);
  const idleActionCacheRef = useRef<Map<string, any>>(new Map());
  const idleAnimationCacheRef = useRef<Map<string, any>>(new Map());
  const idleAnimationIdRef = useRef<number | null>(null);
  const idleTimeRef = useRef<number>(0);
  const idleDurationRef = useRef<number>(30);
  const idleLastTimeRef = useRef<number>(0);
  const boneAnimationDataRef = useRef<any[]>([]);
  const boneMapRef = useRef<Map<string, THREE.Object3D>>(new Map());
  const boneDefaultRotationsRef = useRef<Map<string, THREE.Euler>>(new Map());
  const boneOverridesRef = useRef<Map<string, THREE.Euler>>(new Map());
  const isIdlePlayingRef = useRef<boolean>(false);
  const expressionAnimationIdRef = useRef<number | null>(null);
  const expressionLastTimeRef = useRef<number>(0);
  const expressionTimeRef = useRef<number>(0);
  const expressionDataRef = useRef<any>(null);
  const isPlayingExpressionRef = useRef<boolean>(false);
  const blendShapeNamesRef = useRef<string[]>([]);

  const [vrmFiles, setVrmFiles] = useState<VRMFile[]>([]);
  const [apiConnected, setApiConnected] = useState(false);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [modelReady, setModelReady] = useState(false);
  const [isLoadingVRM, setIsLoadingVRM] = useState(false);
  const [selectedVRM, setSelectedVRM] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isLoadingResponse, setIsLoadingResponse] = useState(false);
  const [streamingStatus, setStreamingStatus] = useState<'idle' | 'receiving_text' | 'playing'>('idle');
  const [inputText, setInputText] = useState('');
  const [isPaused, setIsPaused] = useState(false);
  const [currentAudioDuration, setCurrentAudioDuration] = useState<number>(0);
  /** 本 hook 正在流式生成、且已经属于 currentSessionId 的会话（用于避免历史加载把气泡冲掉） */
  const streamingSessionIdRef = useRef<string | null>(null);

  const streamReaderRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);
  // 会话 ID 与全局 store 共享：聊天页 / 沉浸页看到的是同一份记录。
  // 之前固定为 'default'，导致沉浸模式每轮都新建会话，侧栏也看不到。
  const currentSessionIdRef = useRef<string | null>(useUIStore.getState().currentSessionId);
  const pausedInputTextRef = useRef<string>('');
  
  // 流式播放队列
  const playbackQueueRef = useRef<Array<{ audioUrl: string; expressionUrl: string; audioData?: string; audioFormat?: string }>>([]);
  const isPlayingFromQueueRef = useRef<boolean>(false);
  const currentPlayingAudioRef = useRef<HTMLAudioElement | null>(null);

  const log = useCallback((message: string, type: 'info' | 'success' | 'error' | 'warn' = 'info') => {
    const entry: LogEntry = {
      time: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
      message,
      type
    };
    setLogs(prev => [...prev.slice(-99), entry]);
    console.log(`[${entry.time}] [${type.toUpperCase()}] ${message}`);
  }, []);

  // ========== 表情相关函数必须先定义，供后面使用 ==========
  
  // 播放 expression 动画
  const animateExpression = () => {
    if (!isPlayingExpressionRef.current || !expressionDataRef.current || !vrmModelRef.current) return;

    const now = performance.now();
    const delta = (now - expressionLastTimeRef.current) / 1000;
    expressionLastTimeRef.current = now;

    expressionTimeRef.current += delta;

    const exprData = expressionDataRef.current;
    const duration = exprData.metadata?.duration || 1;
    const fps = exprData.metadata?.fps || 30;

    if (expressionTimeRef.current >= duration) {
      isPlayingExpressionRef.current = false;
      return;
    }

    const currentFrame = Math.floor(expressionTimeRef.current * fps);
    const frames = exprData.frames || [];
    
    if (currentFrame < frames.length) {
      const frame = frames[currentFrame];
      const blendShapes = frame.blendShapes || {};

      if (blendShapeNamesRef.current.length > 0 && vrmModelRef.current) {
        vrmModelRef.current.traverse((child: THREE.Object3D) => {
          const mesh = child as THREE.Mesh;
          if (!mesh.isMesh || !mesh.morphTargetDictionary) return;

          blendShapeNamesRef.current.forEach((bsName: string) => {
            const value = blendShapes[bsName] || 0;
            const morphTargetIndex = mesh.morphTargetDictionary?.[bsName];
            if (morphTargetIndex !== undefined && mesh.morphTargetInfluences) {
              mesh.morphTargetInfluences[morphTargetIndex] = value;
            }
          });
        });
      }
    }

    expressionAnimationIdRef.current = requestAnimationFrame(animateExpression);
  };
  
  // 应用 expression 到 VRM 模型
  const applyExpression = useCallback((expressionUrl: string) => {
    if (!vrmModelRef.current || !expressionUrl) return;

    let urlToFetch = expressionUrl;
    if (!expressionUrl.startsWith('http://') && !expressionUrl.startsWith('https://')) {
      urlToFetch = `${BASE_URL}${expressionUrl}`;
    }

    fetch(urlToFetch)
      .then(res => res.json())
      .then(exprData => {
        expressionDataRef.current = exprData;
        blendShapeNamesRef.current = exprData.metadata?.blendshape_names || [];
        
        isPlayingExpressionRef.current = true;
        expressionTimeRef.current = 0;
        expressionLastTimeRef.current = performance.now();
        animateExpression();
      })
      .catch(err => {
        console.error('加载 expression 失败:', err);
      });
  }, []);
  
  // 停止所有播放 - expression 和音频
  const stopAllPlayback = useCallback(() => {
    isPlayingExpressionRef.current = false;
    if (expressionAnimationIdRef.current) {
      cancelAnimationFrame(expressionAnimationIdRef.current);
      expressionAnimationIdRef.current = null;
    }
    
    if (vrmModelRef.current) {
      vrmModelRef.current.traverse((child: THREE.Object3D) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh || !mesh.morphTargetInfluences) return;
        for (let i = 0; i < mesh.morphTargetInfluences.length; i++) {
          mesh.morphTargetInfluences[i] = 0;
        }
      });
    }
    
    if (currentPlayingAudioRef.current) {
      try {
        currentPlayingAudioRef.current.pause();
        currentPlayingAudioRef.current.currentTime = 0;
      } catch (e) {
        console.error('停止音频失败:', e);
      }
      currentPlayingAudioRef.current = null;
    }
    playbackQueueRef.current = [];
    isPlayingFromQueueRef.current = false;
    setStreamingStatus('idle');
  }, []);
  
  // 停止 expression 播放（保留向后兼容）
  const stopExpression = useCallback(() => {
    stopAllPlayback();
  }, [stopAllPlayback]);
  
  // ========== 处理播放队列 - 流式播放每个句子 ==========
  // 处理播放队列 - 流式播放每个句子
  const processPlaybackQueue = useCallback(() => {
    if (playbackQueueRef.current.length === 0 || isPlayingFromQueueRef.current) {
      return;
    }

    isPlayingFromQueueRef.current = true;
    const nextItem = playbackQueueRef.current.shift();
    if (!nextItem) {
      isPlayingFromQueueRef.current = false;
      return;
    }

    console.log('流式播放:', { hasAudio: !!nextItem.audioUrl || !!nextItem.audioData, hasExpression: !!nextItem.expressionUrl });

    // 应用表情
    if (nextItem.expressionUrl) {
      applyExpression(nextItem.expressionUrl);
    }

    // 播放音频
    if (nextItem.audioUrl || nextItem.audioData) {
      let audioElement: HTMLAudioElement;
      
      if (nextItem.audioData) {
        // 使用 base64 数据
        audioElement = new Audio(`data:audio/${nextItem.audioFormat || 'mp3'};base64,${nextItem.audioData}`);
      } else {
        // 使用 URL
        audioElement = new Audio(nextItem.audioUrl!);
      }

      currentPlayingAudioRef.current = audioElement;

      audioElement.onended = () => {
        // 音频播放完成，继续下一个
        currentPlayingAudioRef.current = null;
        isPlayingFromQueueRef.current = false;
        setStreamingStatus(playbackQueueRef.current.length > 0 ? 'playing' : 'idle');
        processPlaybackQueue();
      };

      audioElement.onerror = (err) => {
        console.error('音频播放失败:', err);
        currentPlayingAudioRef.current = null;
        isPlayingFromQueueRef.current = false;
        setStreamingStatus(playbackQueueRef.current.length > 0 ? 'playing' : 'idle');
        processPlaybackQueue();
      };

      audioElement.play().catch(err => {
        console.error('播放音频失败:', err);
        currentPlayingAudioRef.current = null;
        isPlayingFromQueueRef.current = false;
        setStreamingStatus(playbackQueueRef.current.length > 0 ? 'playing' : 'idle');
        processPlaybackQueue();
      });

      setStreamingStatus('playing');
    } else {
      // 只有表情，没有音频，短暂等待后继续
      setTimeout(() => {
        isPlayingFromQueueRef.current = false;
        setStreamingStatus(playbackQueueRef.current.length > 0 ? 'playing' : 'idle');
        processPlaybackQueue();
      }, 1000);
    }
  }, [applyExpression]);

  const { play } = useAudioPlayer();
  const { currentEmotion } = useEmotionDetection();

  const checkApiConnection = useCallback(() => {
    fetch(`${BASE_URL}/api/health`)
      .then((res) => res.json())
      .then(() => {
        setApiConnected(true);
      })
      .catch(() => {
        setApiConnected(false);
      });
  }, [log]);

  const loadVRMList = useCallback((force = false) => {
    // force=true 用于上传后刷新（否则列表一直用首次加载的结果，新模型看不到）
    if (!force && vrmFiles.length > 0) return;

    fetch(`${BASE_URL}/api/vrm/list`)
      .then((res) => res.json())
      .then((data) => {
        const files = data.files || [];
        setVrmFiles(files);
        if (files.length > 0) {
          // 保持当前选择；没有选择时默认第一个
          setSelectedVRM((prev) => prev ?? files[0].path);
        }
      })
      .catch((err) => {
        console.error(`[ERROR] 加载模型列表失败: ${err.message}`);
      });
  }, [vrmFiles.length]);

  const loadAnimationList = useCallback(() => {
    const currentFiles = useUIStore.getState().idleActionFiles;
    if (currentFiles.length > 0) return;

    fetch(`${BASE_URL}/api/vrm/animations/list`)
      .then((res) => res.json())
      .then((data) => {
        if (data.actions?.files) {
          useUIStore.getState().setIdleActionFiles(data.actions.files);
        }
        if (data.animations?.files) {
          useUIStore.getState().setIdleAnimationFiles(data.animations.files);
        }
      })
      .catch((err) => {
        console.error(`[ERROR] 加载动画列表失败: ${err.message}`);
      });
  }, [log]);

  const initThreeScene = useCallback(() => {
    if (!containerRef.current || sceneRef.current) return;

    const container = containerRef.current;
    const scene = new THREE.Scene();
    scene.background = null;

    const camera = new THREE.PerspectiveCamera(45, container.clientWidth / container.clientHeight, 0.01, 1000);
    camera.position.set(0, 1.2, 3);
    camera.lookAt(0, 1.2, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    container.appendChild(renderer.domElement);

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.8);
    scene.add(ambientLight);

    const directionalLight = new THREE.DirectionalLight(0xffffff, 1.2);
    directionalLight.position.set(5, 10, 7);
    directionalLight.castShadow = true;
    scene.add(directionalLight);

    const fillLight = new THREE.DirectionalLight(0xffeedd, 0.4);
    fillLight.position.set(-5, 3, -5);
    scene.add(fillLight);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.minDistance = 1.5;
    controls.maxDistance = 5;
    controls.minPolarAngle = Math.PI * 0.2;
    controls.maxPolarAngle = Math.PI * 0.8;
    controls.enablePan = true;
    controls.panSpeed = 0.5;
    controls.rotateSpeed = 0.8;
    controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN
    };
    controlsRef.current = controls;

    sceneRef.current = { scene, camera, renderer };

    const animate = () => {
      if (!sceneRef.current) return;
      requestAnimationFrame(animate);
      if (document.hidden) return;
      controls.update();
      renderer.render(scene, camera);
    };
    animate();
  }, []);

  const buildBoneMap = useCallback((model: THREE.Object3D) => {
    const boneMap = new Map<string, THREE.Object3D>();
    const defaultRotations = new Map<string, THREE.Euler>();

    model.traverse((child: THREE.Object3D) => {
      if ((child as THREE.Bone).isBone) {
        const boneName = child.name;
        child.rotation.order = 'XYZ';

        if (boneName.startsWith('J_Bip_') || boneName.startsWith('J_Adj_') || boneName.startsWith('J_Sec_') || boneName === 'Root') {
          boneMap.set(boneName, child);
          defaultRotations.set(boneName, child.rotation.clone());
        }
      }
    });

    boneMapRef.current = boneMap;
    boneDefaultRotationsRef.current = defaultRotations;

    if (boneMap.size === 0) {
      console.warn('[WARN] 未识别到任何 VRM 骨骼，请检查模型');
    }
  }, [log]);

  const easeInOutCubic = (t: number): number => {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  };

  const interpolateBoneKeyframes = (keyframes: any[], currentTime: number): number[] => {
    if (keyframes.length === 0) return [0, 0, 0];
    if (keyframes.length === 1) {
      const value = keyframes[0].value;
      if (Array.isArray(value) && value.length === 3) {
        return [
          Number(value[0]) || 0,
          Number(value[1]) || 0,
          Number(value[2]) || 0
        ];
      }
      return [0, 0, 0];
    }

    const duration = keyframes[keyframes.length - 1].t || 30;
    const time = currentTime % duration;
    let prevFrame = keyframes[0];
    let nextFrame = keyframes[keyframes.length - 1];

    for (let i = 0; i < keyframes.length - 1; i++) {
      if (time >= keyframes[i].t && time < keyframes[i + 1].t) {
        prevFrame = keyframes[i];
        nextFrame = keyframes[i + 1];
        break;
      }
    }

    const frameDuration = nextFrame.t - prevFrame.t;
    const t = frameDuration > 0 ? (time - prevFrame.t) / frameDuration : 0;
    const eased = easeInOutCubic(t);

    const prevValue = prevFrame.value || [0, 0, 0];
    const nextValue = nextFrame.value || [0, 0, 0];

    return [
      (Number(prevValue[0]) || 0) + ((Number(nextValue[0]) || 0) - (Number(prevValue[0]) || 0)) * eased,
      (Number(prevValue[1]) || 0) + ((Number(nextValue[1]) || 0) - (Number(prevValue[1]) || 0)) * eased,
      (Number(prevValue[2]) || 0) + ((Number(nextValue[2]) || 0) - (Number(prevValue[2]) || 0)) * eased,
    ];
  };

  const interpolateIdleActionKeyframes = (keyframes: any[], currentTime: number): number[] => {
    if (keyframes.length === 0) return [0, 0, 0];
    const getPose = (kf: any) => kf.pose || kf.value || [0, 0, 0];
    if (keyframes.length === 1) return getPose(keyframes[0]);

    const duration = keyframes[keyframes.length - 1].t || 30;
    const time = currentTime % duration;
    let prevFrame = keyframes[0];
    let nextFrame = keyframes[keyframes.length - 1];

    for (let i = 0; i < keyframes.length - 1; i++) {
      if (time >= keyframes[i].t && time < keyframes[i + 1].t) {
        prevFrame = keyframes[i];
        nextFrame = keyframes[i + 1];
        break;
      }
    }

    const frameDuration = nextFrame.t - prevFrame.t;
    const t = frameDuration > 0 ? (time - prevFrame.t) / frameDuration : 0;
    const eased = easeInOutCubic(t);
    const prevPose = getPose(prevFrame);
    const nextPose = getPose(nextFrame);

    return [
      prevPose[0] + (nextPose[0] - prevPose[0]) * eased,
      prevPose[1] + (nextPose[1] - prevPose[1]) * eased,
      prevPose[2] + (nextPose[2] - prevPose[2]) * eased,
    ];
  };

  const applyIdleAction = useCallback(() => {
    const baseRotations = idleActionDataRef.current?.baseRotations || {};
    if (Object.keys(baseRotations).length === 0) return;

    Object.entries(baseRotations).forEach(([boneName, rotation]) => {
      const bone = boneMapRef.current.get(boneName);
      const r = rotation as { x?: number; y?: number; z?: number } | undefined;
      if (bone && r) {
        bone.rotation.set(r.x || 0, r.y || 0, r.z || 0);
        boneOverridesRef.current.set(boneName, new THREE.Euler(r.x || 0, r.y || 0, r.z || 0));
      }
    });
  }, []);

  const applyBoneAnimations = (time: number) => {
    if (boneAnimationDataRef.current.length === 0) return;

    for (const boneAnim of boneAnimationDataRef.current) {
      const bone = boneMapRef.current.get(boneAnim.name);
      if (!bone || !boneAnim.keyframes || boneAnim.keyframes.length === 0) continue;

      let baseRot: THREE.Euler;

      const overrideRot = boneOverridesRef.current.get(boneAnim.name);
      if (overrideRot) {
        baseRot = overrideRot;
      } else {
        const baseRotation = idleActionDataRef.current?.baseRotations?.[boneAnim.name] || idleAnimationDataRef.current?.baseRotations?.[boneAnim.name];
        if (baseRotation) {
          baseRot = new THREE.Euler(baseRotation.x || 0, baseRotation.y || 0, baseRotation.z || 0);
        } else {
          baseRot = boneDefaultRotationsRef.current.get(boneAnim.name) || new THREE.Euler(0, 0, 0);
        }
      }

      const offset = interpolateBoneKeyframes(boneAnim.keyframes, time);
      const ox = offset[0] || 0;
      const oy = offset[1] || 0;
      const oz = offset[2] || 0;
      bone.rotation.set(
        baseRot.x + ox,
        baseRot.y + oy,
        baseRot.z + oz
      );
    }
  };
  applyBoneAnimations.logged = false;

  const animateIdle = () => {
    if (!isIdlePlayingRef.current || !idleAnimationDataRef.current) return;

    const now = performance.now();
    const delta = (now - idleLastTimeRef.current) / 1000;
    idleLastTimeRef.current = now;

    idleTimeRef.current += delta;

    if (idleTimeRef.current >= idleDurationRef.current) {
      idleTimeRef.current = idleTimeRef.current % idleDurationRef.current;
    }

    applyBoneAnimations(idleTimeRef.current);
    idleAnimationIdRef.current = requestAnimationFrame(animateIdle);
  };

  const stopIdleAnimation = () => {
    isIdlePlayingRef.current = false;
    if (idleAnimationIdRef.current) {
      cancelAnimationFrame(idleAnimationIdRef.current);
      idleAnimationIdRef.current = null;
    }
  };

  const restoreBoneDefaults = () => {
    boneDefaultRotationsRef.current.forEach((rotation, boneName) => {
      const bone = boneMapRef.current.get(boneName);
      if (bone) {
        bone.rotation.copy(rotation);
      }
    });
  };

  const startIdleAnimation = useCallback(() => {
    if (!vrmModelRef.current || isIdlePlayingRef.current || !idleAnimationDataRef.current) return;
    isIdlePlayingRef.current = true;
    idleTimeRef.current = 0;
    idleLastTimeRef.current = performance.now();
    animateIdle();
  }, []);

  const ensureIdleAnimationReady = useCallback(() => {
    if (!vrmModelRef.current || isIdlePlayingRef.current || !idleAnimationDataRef.current) return;
    applyIdleAction();
    startIdleAnimation();
  }, [applyIdleAction, startIdleAnimation]);

  const loadIdleAction = useCallback(() => {
    const idleActionFile = useUIStore.getState().idleActionFile;

    if (!idleActionFile) return;

    const actionList = useUIStore.getState().idleActionFiles;
    const selectedFile = actionList.find(file => file.name === idleActionFile);

    const actionPath = selectedFile?.path || '/assets/VRM/Action/Idle.json';
    const cached = idleActionCacheRef.current.get(actionPath);
    if (cached) {
      idleActionDataRef.current = cached;
      idleDurationRef.current = cached.metadata?.duration || idleDurationRef.current;
      if (vrmModelRef.current) {
        applyIdleAction();
        ensureIdleAnimationReady();
      }
      return Promise.resolve(cached);
    }

    return fetch(`${BASE_URL}${actionPath}`)
      .then(res => {
        if (!res.ok) throw new Error('骨骼基础设置加载失败');
        return res.json();
      })
      .then(actionData => {
        idleActionCacheRef.current.set(actionPath, actionData);
        idleActionDataRef.current = actionData;
        idleDurationRef.current = actionData.metadata?.duration || idleDurationRef.current;

        if (vrmModelRef.current) {
          applyIdleAction();
          ensureIdleAnimationReady();
        }

        return actionData;
      })
      .catch(err => {
        console.error(`[ERROR] 待机动画加载失败: ${err.message}`);
      });
  }, [applyIdleAction, ensureIdleAnimationReady]);

  const loadIdleAnimation = useCallback(() => {
    const idleAnimationFile = useUIStore.getState().idleAnimationFile;

    if (!idleAnimationFile) return;

    const animationList = useUIStore.getState().idleAnimationFiles;
    const selectedFile = animationList.find(file => file.name === idleAnimationFile);

    const animationPath = selectedFile?.path || '/assets/VRM/animations/natural-idle.json';
    const cached = idleAnimationCacheRef.current.get(animationPath);
    if (cached) {
      idleAnimationDataRef.current = cached;
      idleDurationRef.current = cached.metadata?.duration || idleDurationRef.current;
      boneAnimationDataRef.current = cached.bones || [];
      if (vrmModelRef.current) {
        ensureIdleAnimationReady();
      }
      return Promise.resolve(cached);
    }

    return fetch(`${BASE_URL}${animationPath}`)
      .then(res => {
        if (!res.ok) throw new Error('待机动画加载失败');
        return res.json();
      })
      .then(animationData => {
        idleAnimationCacheRef.current.set(animationPath, animationData);
        idleAnimationDataRef.current = animationData;
        idleDurationRef.current = animationData.metadata?.duration || idleDurationRef.current;
        boneAnimationDataRef.current = animationData.bones || [];

        if (vrmModelRef.current) {
          ensureIdleAnimationReady();
        }

        return animationData;
      })
      .catch(err => {
        console.error(`[ERROR] 待机动画加载失败: ${err.message}`);
      });
  }, [ensureIdleAnimationReady]);

  useEffect(() => {
    if (vrmModelRef.current && modelReady) {
      stopIdleAnimation();
      loadIdleAction();
    }
  }, [modelReady, loadIdleAction]);

  useEffect(() => {
    const unsubscribe = useUIStore.subscribe((state, prevState) => {
      if (state.idleActionFile !== prevState.idleActionFile) {
        if (vrmModelRef.current && modelReady) {
          stopIdleAnimation();
          if (state.idleActionFile) {
            loadIdleAction();
          } else {
            boneOverridesRef.current.clear();
            restoreBoneDefaults();
          }
        }
      }
      if (state.idleAnimationFile !== prevState.idleAnimationFile) {
        if (vrmModelRef.current && modelReady) {
          stopIdleAnimation();
          if (state.idleAnimationFile) {
            loadIdleAnimation();
          }
        }
      }
    });
    return unsubscribe;
  }, [modelReady, loadIdleAction, loadIdleAnimation]);

  const loadVRM = useCallback((vrmPath: string) => {
    if (!sceneRef.current) {
      console.error('[ERROR] 场景未初始化');
      return;
    }

    if (vrmModelRef.current) {
      sceneRef.current.scene.remove(vrmModelRef.current);
      vrmModelRef.current = null;
    }

    stopIdleAnimation();
    boneOverridesRef.current.clear();
    setModelReady(false);

    setIsLoadingVRM(true);

    if (!gltfLoaderRef.current) {
      gltfLoaderRef.current = new GLTFLoader();
    }

    currentVrmPathRef.current = vrmPath;

    gltfLoaderRef.current.load(
      `${BASE_URL}${vrmPath}`,
      (gltf) => {
        if (currentVrmPathRef.current !== vrmPath) return;
        const model = gltf.scene;

        model.rotation.y = Math.PI;

        const box = new THREE.Box3().setFromObject(model);
        const size = box.getSize(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z);
        const scale = 3.5 / maxDim;
        model.scale.setScalar(scale);

        model.position.set(0, 0, 0);

        buildBoneMap(model);

        const baseRotations = idleActionDataRef.current?.baseRotations || idleAnimationDataRef.current?.baseRotations || {};
        if (Object.keys(baseRotations).length > 0) {
          Object.entries(baseRotations).forEach(([boneName, rotation]) => {
            const bone = boneMapRef.current.get(boneName);
            const r = rotation as { x?: number; y?: number; z?: number } | undefined;
            if (bone && r) {
              bone.rotation.set(r.x || 0, r.y || 0, r.z || 0);
              boneOverridesRef.current.set(boneName, new THREE.Euler(r.x || 0, r.y || 0, r.z || 0));
            }
          });
        }

        sceneRef.current?.scene.add(model);
        vrmModelRef.current = model;

        const camera = sceneRef.current?.camera as THREE.PerspectiveCamera;
        camera.position.set(0, 2.3, 3);
        camera.lookAt(0, 2.3, 0);

        if (controlsRef.current) {
          controlsRef.current.target.set(0, 2.3, 0);
          controlsRef.current.update();
        }

        setModelReady(true);
        setIsLoadingVRM(false);
      },
      (progress) => {
      },
      (err) => {
        if (currentVrmPathRef.current !== vrmPath) return;
        console.error(`[ERROR] VRM 加载失败: ${err instanceof Error ? err.message : String(err)}`);
        setIsLoadingVRM(false);
      }
    );
  }, [buildBoneMap]);

  useEffect(() => {
    loadVRMRef.current = loadVRM;
  }, [loadVRM]);

  useEffect(() => {
    checkApiConnection();
    loadVRMList();
    loadAnimationList();

    initTimeoutRef.current = setTimeout(() => {
      initThreeScene();
    }, 100);

    return () => {
      if (initTimeoutRef.current) clearTimeout(initTimeoutRef.current);
    };
  }, [checkApiConnection, loadVRMList, loadAnimationList, initThreeScene]);

  useEffect(() => {
    if (selectedVRM) {
      const timer = setTimeout(() => {
        if (sceneRef.current && selectedVRM) {
          sceneInitializedRef.current = true;
          stopIdleAnimation();

          const preloadIdleAction = () => {
            const idleActionFile = useUIStore.getState().idleActionFile;
            const actionList = useUIStore.getState().idleActionFiles;
            const selectedFile = actionList.find(file => file.name === idleActionFile);
            const actionPath = selectedFile?.path || '/assets/VRM/Action/Idle.json';

            return fetch(`${BASE_URL}${actionPath}`)
              .then(res => res.json())
              .then(actionData => {
                idleActionDataRef.current = actionData;
                idleDurationRef.current = actionData.metadata?.duration || 30;
              });
          };

          preloadIdleAction().then(() => {
            loadVRMRef.current?.(selectedVRM);
          });
        }
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [selectedVRM]);

  useEffect(() => {
    const handleResize = () => {
      if (!containerRef.current || !sceneRef.current) return;
      const { clientWidth, clientHeight } = containerRef.current;
      const camera = sceneRef.current.camera as THREE.PerspectiveCamera;
      camera.aspect = clientWidth / clientHeight;
      camera.updateProjectionMatrix();
      sceneRef.current.renderer.setSize(clientWidth, clientHeight);
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (modelReady) {
      stopIdleAnimation();
      loadIdleAnimation();
    }
  }, [modelReady, loadIdleAnimation]);

  const sendMessage = useCallback(async (text: string) => {
    if (!text.trim()) return;

    // 以全局会话为唯一来源（从聊天页切过来时沿用同一会话）
    const globalSessionId = useUIStore.getState().currentSessionId;
    if (globalSessionId !== currentSessionIdRef.current) {
      currentSessionIdRef.current = globalSessionId;
    }

    const userMessage: ChatMessage = {
      id: Date.now().toString(),
      role: 'user',
      content: text,
      time: new Date().toLocaleTimeString('zh-CN', { hour12: false })
    };

    setMessages(prev => [...prev, userMessage]);
    setIsLoadingResponse(true);
    setStreamingStatus('receiving_text');
    setIsPaused(false);
    setCurrentAudioDuration(0);

    const emotion = currentEmotion;
    const sessionId = currentSessionIdRef.current;
    pausedInputTextRef.current = text;

    // 用于保存最后收到的音频和表情数据
    let lastAudioData: string | null = null;
    let lastAudioFormat: string = 'mp3';
    let lastExpressionUrl: string | null = null;
    let qaFolder: string | null = null;
    let totalSentences: number = 0;

    try {
      const response = await fetch(`${BASE_URL}/api/chat/stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          emotion: emotion || 'neutral',
          session_id: sessionId
        })
      });

      if (!response.ok) throw new Error('请求失败');

      const reader = response.body?.getReader();
      if (!reader) throw new Error('无法读取响应流');

      streamReaderRef.current = reader;

      let assistantMessage: ChatMessage = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: '',
        time: new Date().toLocaleTimeString('zh-CN', { hour12: false })
      };

      setMessages(prev => [...prev, assistantMessage]);

      // 清空播放队列，准备新的播放
      playbackQueueRef.current = [];
      isPlayingFromQueueRef.current = false;
      if (currentPlayingAudioRef.current) {
        try {
          currentPlayingAudioRef.current.pause();
          currentPlayingAudioRef.current.currentTime = 0;
        } catch (e) {
          console.error('停止之前的音频失败:', e);
        }
        currentPlayingAudioRef.current = null;
      }

      const decoder = new TextDecoder();
      const sseBuffer = new SSEBuffer();

      while (true) {
        const { done, value } = await reader.read();
        if (done || streamReaderRef.current === null) break;

        for (const parsed of sseBuffer.feed(decoder.decode(value, { stream: true }))) {
          {
            try {
              if (parsed.type === 'sentence') {
                const text = parsed.marked_text || parsed.text;
                if (text) {
                  // 清理文本，移除思考内容
                  const cleanText = stripThink(text);
                  
                  // 防止重复追加相同文本
                  if (cleanText && !assistantMessage.content.endsWith(cleanText)) {
                    assistantMessage.content += cleanText;
                    // 保存 expression_url 和 audio 相关数据
                    if (parsed.expression_url) {
                      (assistantMessage as any).expressionUrl = parsed.expression_url;
                      lastExpressionUrl = parsed.expression_url;
                    }
                    if (parsed.audio_url) {
                      (assistantMessage as any).audioUrl = parsed.audio_url;
                    }
                    if (parsed.audio_data) {
                      (assistantMessage as any).audioData = parsed.audio_data;
                      (assistantMessage as any).audioFormat = parsed.audio_format || 'mp3';
                      lastAudioData = parsed.audio_data;
                      lastAudioFormat = parsed.audio_format || 'mp3';
                    }
                    // 保存 qa_folder 和 total_sentences
                    if (parsed.qa_folder) {
                      (assistantMessage as any).qa_folder = parsed.qa_folder;
                      qaFolder = parsed.qa_folder;
                    }
                    if (parsed.total_sentences) {
                      (assistantMessage as any).total_sentences = parsed.total_sentences;
                      totalSentences = parsed.total_sentences;
                    }
                    
                    // ========== 关键：流式播放！立即把这个句子加入播放队列 ==========
                    if (parsed.expression_url || parsed.audio_url || parsed.audio_data) {
                      playbackQueueRef.current.push({
                        audioUrl: parsed.audio_url || '',
                        expressionUrl: parsed.expression_url || '',
                        audioData: parsed.audio_data,
                        audioFormat: parsed.audio_format
                      });
                      console.log('加入播放队列:', { index: playbackQueueRef.current.length - 1, hasAudio: !!parsed.audio_url || !!parsed.audio_data, hasExpression: !!parsed.expression_url });
                    }
                    
                    // 创建新对象确保重新渲染
                    const newMessage = { ...assistantMessage };
                    setMessages(prev => {
                      const updated = [...prev];
                      if (updated.length > 0 && updated[updated.length - 1].role === 'assistant') {
                        updated[updated.length - 1] = newMessage;
                      }
                      return updated;
                    });
                    
                    // ========== 关键：立即尝试处理播放队列 ==========
                    processPlaybackQueue();
                  }
                }

                if (parsed.audio_duration) {
                  setCurrentAudioDuration(parsed.audio_duration);
                }
              }

              if (parsed.type === 'session_id' && parsed.session_id) {
                currentSessionIdRef.current = parsed.session_id;
                // 标记「这个会话的消息由本 hook 正在生成」：
                // 回写 store 会触发 Viewer 的历史加载 effect，若不清空会把流式气泡冲掉
                streamingSessionIdRef.current = parsed.session_id;
                useUIStore.getState().setCurrentSessionId(parsed.session_id);
              }
            } catch (e) {
              console.error('解析 SSE 数据失败:', e);
            }
          }
        }
      }

      // 播放队列会自动处理剩下的内容

    } catch (error) {
      console.error('发送消息失败:', error);
    } finally {
      setIsLoadingResponse(false);
      // 不要在这里设置 streamingStatus 为 idle！
      // 因为 processPlaybackQueue 可能还在播放音频
      // streamingStatus 应该由 processPlaybackQueue 自己管理
      setCurrentAudioDuration(0);
      streamReaderRef.current = null;
    }
  }, [play, currentEmotion, applyExpression]);

  const pauseResponse = useCallback(async () => {
    if (streamReaderRef.current) {
      streamReaderRef.current.cancel();
      streamReaderRef.current = null;
    }

    setIsPaused(true);
    setIsLoadingResponse(false);
    // 暂停时清空播放队列并停止播放
    if (currentPlayingAudioRef.current) {
      try {
        currentPlayingAudioRef.current.pause();
        currentPlayingAudioRef.current.currentTime = 0;
      } catch (e) {
        console.error('停止音频失败:', e);
      }
      currentPlayingAudioRef.current = null;
    }
    playbackQueueRef.current = [];
    isPlayingFromQueueRef.current = false;
    setStreamingStatus('idle');

    const lastMessageId = (Date.now() + 1).toString();
    const inputText = pausedInputTextRef.current;

    setMessages(prev => {
      const filtered = prev.filter(msg => {
        if (msg.role === 'user' && msg.content === inputText) {
          return false;
        }
        if (msg.id === lastMessageId || (msg.role === 'assistant' && !msg.time)) {
          return false;
        }
        return true;
      });
      return filtered;
    });

    setInputText(inputText);

    try {
      if (currentSessionIdRef.current) {
        await apiRollbackSession(currentSessionIdRef.current);
      }
    } catch (error) {
      console.error('暂停响应失败:', error);
    }

    setIsPaused(false);
  }, []);

  const sendAudioMessage = useCallback(async (audioBlob: Blob, visionImage?: string) => {
    setIsLoadingResponse(true);
    setStreamingStatus('receiving_text');

    const reader = new FileReader();
    const audioBase64Promise = new Promise<string>((resolve, reject) => {
      reader.onload = () => {
        const result = reader.result as string;
        const base64 = result.split(',')[1];
        resolve(base64 || '');
      };
      reader.onerror = reject;
    });
    reader.readAsDataURL(audioBlob);

    try {
      const audioBase64 = await audioBase64Promise;
      const sessionId = currentSessionIdRef.current;

      const response = await fetch(`${BASE_URL}/api/llm/audio-chat-stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audio: audioBase64,
          session_id: sessionId,
          emotion: currentEmotion || 'happy',
          vision: visionImage
        })
      });

      if (!response.ok) throw new Error('语音消息发送失败');

      const responseReader = response.body?.getReader();
      if (!responseReader) throw new Error('无法读取响应流');

      const decoder = new TextDecoder();
      const sseBuffer = new SSEBuffer();
      let assistantMessage: ChatMessage = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: '',
        time: new Date().toLocaleTimeString('zh-CN', { hour12: false })
      };

      setMessages(prev => [...prev, assistantMessage]);
      
      // 清空播放队列，准备新的播放
      playbackQueueRef.current = [];
      isPlayingFromQueueRef.current = false;
      if (currentPlayingAudioRef.current) {
        try {
          currentPlayingAudioRef.current.pause();
          currentPlayingAudioRef.current.currentTime = 0;
        } catch (e) {
          console.error('停止之前的音频失败:', e);
        }
        currentPlayingAudioRef.current = null;
      }

      while (true) {
        const { done, value } = await responseReader.read();
        if (done) break;

        for (const parsed of sseBuffer.feed(decoder.decode(value, { stream: true }))) {
          {
            try {
              if (parsed.type === 'sentence') {
                const text = parsed.marked_text || parsed.text;
                if (text) {
                  // 清理文本，移除思考内容
                  const cleanText = stripThink(text);
                  
                  // 防止重复追加相同文本
                  if (cleanText && !assistantMessage.content.endsWith(cleanText)) {
                    assistantMessage.content += cleanText;
                    // 保存 expression_url 和 audio 相关数据
                    if (parsed.expression_url) {
                      (assistantMessage as any).expressionUrl = parsed.expression_url;
                    }
                    if (parsed.audio_url) {
                      (assistantMessage as any).audioUrl = parsed.audio_url;
                    }
                    if (parsed.audio_data) {
                      (assistantMessage as any).audioData = parsed.audio_data;
                      (assistantMessage as any).audioFormat = parsed.audio_format || 'mp3';
                    }
                    
                    // ========== 关键：流式播放！立即把这个句子加入播放队列 ==========
                    if (parsed.expression_url || parsed.audio_url || parsed.audio_data) {
                      playbackQueueRef.current.push({
                        audioUrl: parsed.audio_url || '',
                        expressionUrl: parsed.expression_url || '',
                        audioData: parsed.audio_data,
                        audioFormat: parsed.audio_format
                      });
                      console.log('加入播放队列 (语音消息):', { index: playbackQueueRef.current.length - 1, hasAudio: !!parsed.audio_url || !!parsed.audio_data, hasExpression: !!parsed.expression_url });
                    }
                    
                    // 创建新对象确保重新渲染
                    const newMessage = { ...assistantMessage };
                    setMessages(prev => {
                      const updated = [...prev];
                      if (updated.length > 0 && updated[updated.length - 1].role === 'assistant') {
                        updated[updated.length - 1] = newMessage;
                      }
                      return updated;
                    });
                    
                    // ========== 关键：立即尝试处理播放队列 ==========
                    processPlaybackQueue();
                  }
                }

                if (parsed.audio_data) {
                  // 保存到消息对象中
                  (assistantMessage as any).audioData = parsed.audio_data;
                  (assistantMessage as any).audioFormat = parsed.audio_format || 'mp3';
                }
              }

              if (parsed.type === 'session_id' && parsed.session_id) {
                currentSessionIdRef.current = parsed.session_id;
                useUIStore.getState().setCurrentSessionId(parsed.session_id);
              }
            } catch (e) {
              console.error('解析 SSE 数据失败:', e);
            }
          }
        }
      }
    } catch (error) {
      console.error('发送语音消息失败:', error);
    } finally {
      setIsLoadingResponse(false);
    }
  }, [play, currentEmotion]);

  const handleSendMessage = useCallback(() => {
    if (inputText.trim() && !isLoadingResponse) {
      sendMessage(inputText);
      setInputText('');
    }
  }, [inputText, isLoadingResponse, sendMessage]);

  return {
    vrmFiles,
    apiConnected,
    logs,
    modelReady,
    isLoadingVRM,
    selectedVRM,
    containerRef,
    sceneRef,
    controlsRef,
    setSelectedVRM,
    messages,
    setMessages,
    isLoadingResponse,
    streamingStatus,
    isPaused,
    currentAudioDuration,
    sendMessage,
    sendAudioMessage,
    pauseResponse,
    inputText,
    setInputText,
    handleSendMessage,
    applyExpression,
    stopExpression,
    stopAllPlayback,
    refreshVRMList: () => loadVRMList(true),
    streamingSessionIdRef,
  };
}
