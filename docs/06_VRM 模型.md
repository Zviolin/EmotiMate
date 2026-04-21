# VRM 模型和动画文档

## 1. 概述

EmotiMate 使用 VRM 格式作为 3D 虚拟人模型标准。VRM 是基于 glTF 2.0 的 3D 模型格式，专为虚拟人应用设计。

## 2. VRM 模型结构

### 2.1 目录结构

```
python_server/assets/VRM/
├── Donut-Chan.vrm              # VRM 模型文件
├── Summer-Chan.vrm
├── Test-Chan.vrm
├── animations/                  # 待机动画
│   ├── Idle_ArmsCrossed.json
│   ├── Idle_Waving.json
│   └── natural-idle.json
└── Action/                      # 动作动画
    └── Idle.json
```

### 2.2 VRM 文件组成

VRM 文件包含以下关键组件：

1. **Mesh（网格）**: 3D 几何体
2. **Materials（材质）**: 表面材质和纹理
3. **Skeleton（骨骼）**: 人体骨骼结构
4. **BlendShapes（混合形状）**: 面部表情
5. **LookAt（视线）**: 眼球控制
6. **SpringBone（弹簧骨）**: 头发和衣物物理

### 2.3 VRM 表情预设

VRM 标准表情预设：

```typescript
enum VRMExpressionPresetName {
  Neutral = 'neutral',
  Happy = 'happy',
  Angry = 'angry',
  Sad = 'sad',
  Relaxed = 'relaxed',
  Surprise = 'surprise',
  Aa = 'aa',        // 啊
  Ih = 'ih',        // 咿
  Ou = 'ou',        // 哦
  Ee = 'ee',        // 欸
  Oh = 'oh',        // 喔
  Blink = 'blink',  // 眨眼
  BlinkLeft = 'blinkLeft',
  BlinkRight = 'blinkRight',
  LookUp = 'lookUp',
  LookDown = 'lookDown',
  LookLeft = 'lookLeft',
  LookRight = 'lookRight'
}
```

## 3. Three.js VRM 集成

### 3.1 前端 VRM 查看器

```typescript
// features/EmotiChat/EmotiChatViewer.tsx
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader';
import { VRM, VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';

interface EmotiChatViewerProps {
  modelUrl: string;
  onModelLoad?: (vrm: VRM) => void;
}

export const EmotiChatViewer: React.FC<EmotiChatViewerProps> = ({
  modelUrl,
  onModelLoad
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const vrmRef = useRef<VRM | null>(null);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  
  useEffect(() => {
    if (!containerRef.current) return;
    
    // 1. 创建场景
    const scene = new THREE.Scene();
    
    // 2. 创建相机
    const camera = new THREE.PerspectiveCamera(
      30.0,
      containerRef.current.clientWidth / containerRef.current.clientHeight,
      0.1,
      20.0
    );
    camera.position.set(0.0, 1.4, 1.5);
    
    // 3. 创建渲染器
    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true
    });
    renderer.setSize(containerRef.current.clientWidth, containerRef.current.clientHeight);
    renderer.setPixelRatio(window.devicePixelRatio);
    containerRef.current.appendChild(renderer.domElement);
    
    // 4. 添加灯光
    const light = new THREE.DirectionalLight(0xffffff, 1.0);
    light.position.set(1.0, 1.0, 1.0);
    scene.add(light);
    
    // 5. 加载 VRM 模型
    const loader = new GLTFLoader();
    loader.register((parser) => {
      return new VRMLoaderPlugin(parser, {
        autoUpdateHumanBones: true
      });
    });
    
    loader.load(
      modelUrl,
      (gltf) => {
        const vrm = gltf.userData.vrm;
        vrmRef.current = vrm;
        
        // 添加到场景
        scene.add(vrm.scene);
        
        // 设置相机看向模型
        camera.lookAt(vrm.humanoid.getBoneNode('spine')!.position);
        
        // 调用回调
        onModelLoad?.(vrm);
        
        // 6. 动画循环
        const clock = new THREE.Clock();
        
        const animate = () => {
          requestAnimationFrame(animate);
          
          const deltaTime = clock.getDelta();
          
          // 更新 mixer
          if (mixerRef.current) {
            mixerRef.current.update(deltaTime);
          }
          
          // 更新 VRM
          vrm.update(deltaTime);
          
          renderer.render(scene, camera);
        };
        
        animate();
      },
      (progress) => {
        console.log('Loading...', 100.0 * (progress.loaded / progress.total), '%');
      },
      (error) => {
        console.error('Failed to load VRM:', error);
      }
    );
    
    // 7. 清理
    return () => {
      if (vrmRef.current) {
        VRMUtils.deepDispose(vrmRef.current.scene);
      }
      containerRef.current?.removeChild(renderer.domElement);
      renderer.dispose();
    };
  }, [modelUrl]);
  
  return (
    <div
      ref={containerRef}
      style={{ width: '100%', height: '100%' }}
    />
  );
};
```

### 3.2 表情应用

```typescript
// hooks/useVRMExpression.ts
export function useVRMExpression(vrm: VRM | null) {
  const applyExpression = useCallback((
    preset: VRMExpressionPresetName,
    weight: number
  ) => {
    if (!vrm) return;
    
    const expressionManager = vrm.expressionManager;
    if (!expressionManager) return;
    
    expressionManager.setValue(preset, weight);
  }, [vrm]);
  
  const applyBlendShape = useCallback((
    blendShapeName: string,
    weight: number
  ) => {
    if (!vrm) return;
    
    const expressionManager = vrm.expressionManager;
    if (!expressionManager) return;
    
    // 尝试应用自定义 blendshape
    try {
      expressionManager.setValue(blendShapeName, weight);
    } catch (error) {
      console.warn(`BlendShape ${blendShapeName} not found`);
    }
  }, [vrm]);
  
  const applyFDMExpression = useCallback((
    expressionData: {
      frames: Array<{
        blendShapes: Record<string, number>;
        time: number;
      }>;
      metadata: {
        fps: number;
        frame_count: number;
      };
    }
  ) => {
    if (!vrm || !expressionData) return;
    
    const { frames, metadata } = expressionData;
    let currentFrame = 0;
    
    const animate = () => {
      if (currentFrame >= frames.length) return;
      
      const frame = frames[currentFrame];
      
      // 应用所有 blendshapes
      Object.entries(frame.blendShapes).forEach(([name, value]) => {
        applyBlendShape(name, value);
      });
      
      currentFrame++;
      
      // 下一帧
      setTimeout(animate, 1000 / metadata.fps);
    };
    
    animate();
  }, [vrm, applyBlendShape]);
  
  const resetExpression = useCallback(() => {
    if (!vrm) return;
    
    const expressionManager = vrm.expressionManager;
    if (!expressionManager) return;
    
    // 重置所有表情到 neutral
    Object.values(VRMExpressionPresetName).forEach((preset) => {
      expressionManager.setValue(preset, 0.0);
    });
  }, [vrm]);
  
  return {
    applyExpression,
    applyBlendShape,
    applyFDMExpression,
    resetExpression
  };
}
```

### 3.3 视线控制

```typescript
// hooks/useVRMLookAt.ts
export function useVRMLookAt(vrm: VRM | null, targetPosition: THREE.Vector3) {
  useEffect(() => {
    if (!vrm || !targetPosition) return;
    
    const lookAt = vrm.lookAt;
    if (!lookAt) return;
    
    // 设置视线目标
    lookAt.target = new THREE.Object3D();
    lookAt.target.position.copy(targetPosition);
    
    // 更新
    vrm.scene.add(lookAt.target);
    
    return () => {
      if (lookAt.target) {
        vrm.scene.remove(lookAt.target);
      }
    };
  }, [vrm, targetPosition]);
}
```

## 4. 动画系统

### 4.1 加载和播放动画

```typescript
// hooks/useVRMAnimation.ts
export function useVRMAnimation(vrm: VRM | null) {
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const actionsRef = useRef<Map<string, THREE.AnimationAction>>(new Map());
  
  useEffect(() => {
    if (vrm) {
      mixerRef.current = new THREE.AnimationMixer(vrm.scene);
    }
    
    return () => {
      if (mixerRef.current) {
        mixerRef.current.stopAllAction();
      }
    };
  }, [vrm]);
  
  const loadAnimation = useCallback(async (
    name: string,
    url: string
  ) => {
    if (!vrm || !mixerRef.current) return;
    
    try {
      const response = await fetch(url);
      const animationData = await response.json();
      
      // 解析动画剪辑
      const clip = THREE.AnimationClip.parse(animationData);
      
      // 创建动作
      const action = mixerRef.current.clipAction(clip);
      actionsRef.current.set(name, action);
      
      console.log(`Animation "${name}" loaded`);
    } catch (error) {
      console.error(`Failed to load animation "${name}":`, error);
    }
  }, [vrm]);
  
  const playAnimation = useCallback((
    name: string,
    options: {
      fadeIn?: number;
      loop?: boolean;
      weight?: number;
    } = {}
  ) => {
    const action = actionsRef.current.get(name);
    if (!action) return;
    
    const { fadeIn = 0.5, loop = true, weight = 1.0 } = options;
    
    // 停止其他动作
    actionsRef.current.forEach((a) => {
      if (a !== action) {
        a.fadeOut(0.5);
      }
    });
    
    // 播放新动作
    action.reset();
    action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, 1);
    action.setEffectiveWeight(weight);
    action.fadeIn(fadeIn);
    action.play();
  }, []);
  
  const stopAnimation = useCallback((name: string, fadeOut = 0.5) => {
    const action = actionsRef.current.get(name);
    if (!action) return;
    
    action.fadeOut(fadeOut);
  }, []);
  
  return {
    loadAnimation,
    playAnimation,
    stopAnimation
  };
}
```

### 4.2 待机动画

```typescript
// components/IdleAnimation.tsx
export const IdleAnimation: React.FC = () => {
  const { vrm } = useVRMStore();
  const { loadAnimation, playAnimation } = useVRMAnimation(vrm);
  
  useEffect(() => {
    if (vrm) {
      // 加载待机动画
      loadAnimation('idle', '/assets/VRM/animations/natural-idle.json');
      
      // 播放
      setTimeout(() => {
        playAnimation('idle', {
          fadeIn: 1.0,
          loop: true,
          weight: 0.8
        });
      }, 1000);
    }
  }, [vrm]);
  
  return null;
};
```

## 5. FDM 表情集成

### 5.1 应用 FDM 表情数据

```typescript
// utils/applyFDMExpression.ts
export function applyFDMExpression(
  vrm: VRM,
  expressionData: {
    frames: Array<{
      weights: number[];
      pose: [number, number, number];
      trans: [number, number, number];
      blendShapes: Record<string, number>;
      time: number;
    }>;
    metadata: {
      fps: number;
      frame_count: number;
      names: string[];
    };
  }
) {
  if (!vrm || !expressionData) return;
  
  const { frames, metadata } = expressionData;
  let currentFrame = 0;
  let isPlaying = true;
  
  const animate = () => {
    if (!isPlaying || currentFrame >= frames.length) return;
    
    const frame = frames[currentFrame];
    
    // 应用 blendshapes
    Object.entries(frame.blendShapes).forEach(([name, value]) => {
      // 映射 FDM 名称到 VRM 名称
      const vrmName = mapFDMToVRM(name);
      if (vrmName) {
        vrm.expressionManager?.setValue(vrmName, value);
      }
    });
    
    // 应用头部姿态
    if (frame.pose) {
      const headBone = vrm.humanoid.getNormalizedBoneNode('head');
      if (headBone) {
        const quaternion = new THREE.Quaternion();
        quaternion.setFromEuler(
          new THREE.Euler(
            frame.pose[0], // pitch
            frame.pose[1], // yaw
            frame.pose[2]  // roll
          )
        );
        headBone.setRotationFromQuaternion(quaternion);
      }
    }
    
    currentFrame++;
    
    // 下一帧
    setTimeout(animate, 1000 / metadata.fps);
  };
  
  animate();
  
  // 返回停止函数
  return () => {
    isPlaying = false;
  };
}

function mapFDMToVRM(fdmName: string): string | null {
  // FDM 到 VRM 的名称映射
  const mapping: Record<string, string> = {
    // 眉毛
    'browDownLeft': 'browDownLeft',
    'browDownRight': 'browDownRight',
    'browInnerUp': 'browInnerUp',
    'browOuterUpLeft': 'browOuterUpLeft',
    'browOuterUpRight': 'browOuterUpRight',
    
    // 眼睛
    'eyeBlinkLeft': 'blinkLeft',
    'eyeBlinkRight': 'blinkRight',
    'eyeLookUpLeft': 'lookUpLeft',
    'eyeLookUpRight': 'lookUpRight',
    'eyeLookDownLeft': 'lookDownLeft',
    'eyeLookDownRight': 'lookDownRight',
    'eyeLookInLeft': 'lookInLeft',
    'eyeLookInRight': 'lookInRight',
    'eyeLookOutLeft': 'lookOutLeft',
    'eyeLookOutRight': 'lookOutRight',
    
    // 嘴巴
    'mouthSmileLeft': 'mouthSmileLeft',
    'mouthSmileRight': 'mouthSmileRight',
    'mouthFrownLeft': 'mouthFrownLeft',
    'mouthFrownRight': 'mouthFrownRight',
    'mouthFunnel': 'mouthFunnel',
    'mouthPucker': 'mouthPucker',
    'mouthDimpleLeft': 'mouthDimpleLeft',
    'mouthDimpleRight': 'mouthDimpleRight',
    'mouthStretchLeft': 'mouthStretchLeft',
    'mouthStretchRight': 'mouthStretchRight',
    'mouthPressLeft': 'mouthPressLeft',
    'mouthPressRight': 'mouthPressRight',
    'mouthRollLower': 'mouthRollLower',
    'mouthRollUpper': 'mouthRollUpper',
    'mouthShrugLower': 'mouthShrugLower',
    'mouthShrugUpper': 'mouthShrugUpper',
    'mouthLeft': 'mouthLeft',
    'mouthRight': 'mouthRight',
    'mouthUpperUpLeft': 'mouthUpperUpLeft',
    'mouthUpperUpRight': 'mouthUpperUpRight',
    'mouthLowerDownLeft': 'mouthLowerDownLeft',
    'mouthLowerDownRight': 'mouthLowerDownRight',
    
    // 下巴
    'jawOpen': 'jawOpen',
    'jawForward': 'jawForward',
    'jawLeft': 'jawLeft',
    'jawRight': 'jawRight',
    
    // 脸颊
    'cheekPuff': 'cheekPuff',
    'cheekSquintLeft': 'cheekSquintLeft',
    'cheekSquintRight': 'cheekSquintRight',
    
    // 鼻子
    'noseSneerLeft': 'noseSneerLeft',
    'noseSneerRight': 'noseSneerRight'
  };
  
  return mapping[fdmName] || null;
}
```

## 6. VRM 模型管理

### 6.1 模型列表

```typescript
// hooks/useVRMModels.ts
export function useVRMModels() {
  const [models, setModels] = useState<Array<{
    name: string;
    url: string;
    thumbnail?: string;
  }>>([]);
  const [loading, setLoading] = useState(true);
  
  useEffect(() => {
    const fetchModels = async () => {
      try {
        const response = await fetch('/api/vrm/list');
        const data = await response.json();
        
        if (data.success) {
          setModels(data.models);
        }
      } catch (error) {
        console.error('Failed to fetch VRM models:', error);
      } finally {
        setLoading(false);
      }
    };
    
    fetchModels();
  }, []);
  
  return { models, loading };
}
```

### 6.2 模型切换

```typescript
// components/ModelSelector.tsx
export const ModelSelector: React.FC = () => {
  const { models } = useVRMModels();
  const { currentModel, setModel } = useVRMStore();
  
  const handleModelChange = async (modelUrl: string) => {
    await setModel(modelUrl);
  };
  
  return (
    <select
      value={currentModel}
      onChange={(e) => handleModelChange(e.target.value)}
    >
      {models.map((model) => (
        <option key={model.name} value={model.url}>
          {model.name}
        </option>
      ))}
    </select>
  );
};
```

## 7. 性能优化

### 7.1 模型优化

```typescript
// 使用 Draco 压缩
const loader = new GLTFLoader();
loader.setDRACOLoader(new DRACOLoader());
loader.register((parser) => {
  return new VRMLoaderPlugin(parser);
});
```

### 7.2 渲染优化

```typescript
// 使用 LOD（Level of Detail）
const lod = new THREE.LOD();
lod.addLevel(highDetailMesh, 0);
lod.addLevel(mediumDetailMesh, 5);
lod.addLevel(lowDetailMesh, 10);
scene.add(lod);
```

### 7.3 动画优化

```typescript
// 减少不必要的更新
useFrame((state, delta) => {
  // 只在需要时更新
  if (needsUpdate) {
    vrm.update(delta);
  }
});
```

## 8. 常见问题

### 8.1 模型加载失败

**原因**:
- VRM 文件损坏
- 网络问题
- 版本不兼容

**解决**:
- 验证 VRM 文件完整性
- 检查网络请求
- 更新 @pixiv/three-vrm 版本

### 8.2 表情不显示

**原因**:
- BlendShape 名称不匹配
- 权重值为 0
- expressionManager 未初始化

**解决**:
- 检查名称映射
- 确认权重值 > 0
- 等待 vrm 完全加载

### 8.3 性能问题

**原因**:
- 模型面数过多
- 材质过于复杂
- 动画更新频繁

**解决**:
- 使用简化版模型
- 优化材质
- 减少更新频率

---

以上是 EmotiMate VRM 模型和动画系统的完整文档。
