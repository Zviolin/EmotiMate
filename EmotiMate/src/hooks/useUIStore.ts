import { create } from 'zustand';

export type PageMode = 'chat' | 'immersive';
export type SidebarTab = 'settings' | 'model';
export type SettingsTab = 'knowledge' | 'config' | 'manage' | 'model';

interface UIState {
  sidebarOpen: boolean;
  sidebarTab: SidebarTab;
  pageMode: PageMode;
  settingsTab: SettingsTab;
  immersionMode: boolean;
  showSettingsModal: boolean;
  backgroundStyle: 'paper' | 'gradient' | 'solid';
  backgroundColor: string;
  windowZIndex: number;
  bubbleDuration: number;
  maxBubbleDuration: number;
  showUserBubble: boolean;
  showAssistantBubble: boolean;
  ttsThreadCount: number;
  fdmThreadCount: number;
  idleActionFile: string;
  idleAnimationFile: string;
  idleActionFiles: { name: string; path: string }[];
  idleAnimationFiles: { name: string; path: string }[];
  vrmScrollLocked: boolean;
  currentSessionId: string | null;
  cameraEnabled: boolean;
  voiceInputEnabled: boolean;
  emotionDetectionEnabled: boolean;
  recognitionInterval: number;
  maxResponseLength: number;
  textOutputSpeed: number;
  enableVoice: boolean;

  toggleSidebar: () => void;
  setSidebarOpen: (open: boolean) => void;
  setSidebarTab: (tab: SidebarTab) => void;
  setPageMode: (mode: PageMode) => void;
  setImmersionMode: (immersed: boolean) => void;
  setSettingsTab: (tab: SettingsTab) => void;
  setShowSettingsModal: (show: boolean) => void;
  setBackgroundStyle: (style: 'paper' | 'gradient' | 'solid') => void;
  setBackgroundColor: (color: string) => void;
  setBubbleDuration: (duration: number) => void;
  setMaxBubbleDuration: (duration: number) => void;
  setShowUserBubble: (show: boolean) => void;
  setShowAssistantBubble: (show: boolean) => void;
  setTtsThreadCount: (count: number) => void;
  setIdleActionFile: (file: string) => void;
  setIdleAnimationFile: (file: string) => void;
  setIdleActionFiles: (files: { name: string; path: string }[]) => void;
  setIdleAnimationFiles: (files: { name: string; path: string }[]) => void;
  setVrmScrollLocked: (locked: boolean) => void;
  setCurrentSessionId: (sessionId: string | null) => void;
  setCameraEnabled: (enabled: boolean) => void;
  setVoiceInputEnabled: (enabled: boolean) => void;
  setEmotionDetectionEnabled: (enabled: boolean) => void;
  setRecognitionInterval: (seconds: number) => void;
  setFdmThreadCount: (count: number) => void;
  setMaxResponseLength: (length: number) => void;
  setTextOutputSpeed: (speed: number) => void;
  setEnableVoice: (enabled: boolean) => void;
}

export const useUIStore = create<UIState>((set) => ({
  sidebarOpen: false,
  sidebarTab: 'settings',
  pageMode: 'chat',
  settingsTab: 'knowledge',
  immersionMode: false,
  showSettingsModal: false,
  backgroundStyle: 'paper',
  backgroundColor: '#f4f1ea',
  windowZIndex: 999,
  bubbleDuration: 3,
  maxBubbleDuration: 10,
  showUserBubble: true,
  showAssistantBubble: true,
  ttsThreadCount: 1,
  fdmThreadCount: 1,
  idleActionFile: 'Idle.json',
  idleAnimationFile: 'natural-idle.json',
  idleActionFiles: [],
  idleAnimationFiles: [],
  vrmScrollLocked: false,
  currentSessionId: null,
  cameraEnabled: true,
  voiceInputEnabled: true,
  emotionDetectionEnabled: true,
  recognitionInterval: 2,
  maxResponseLength: 150,
  textOutputSpeed: 150,
  enableVoice: true,

  toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),
  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  setSidebarTab: (tab) => set({ sidebarTab: tab }),
  setPageMode: (mode) => set({ pageMode: mode }),
  setImmersionMode: (immersed) => set({ immersionMode: immersed, pageMode: immersed ? 'immersive' : 'chat' }),
  setSettingsTab: (tab) => set({ settingsTab: tab }),
  setShowSettingsModal: (show) => set({ showSettingsModal: show }),
  setBackgroundStyle: (style) => set({ backgroundStyle: style }),
  setBackgroundColor: (color) => set({ backgroundColor: color }),
  setBubbleDuration: (duration) => set({ bubbleDuration: duration }),
  setMaxBubbleDuration: (duration) => set({ maxBubbleDuration: duration }),
  setShowUserBubble: (show) => set({ showUserBubble: show }),
  setShowAssistantBubble: (show) => set({ showAssistantBubble: show }),
  setTtsThreadCount: (count) => set({ ttsThreadCount: count }),
  setIdleActionFile: (file) => set({ idleActionFile: file }),
  setIdleAnimationFile: (file) => set({ idleAnimationFile: file }),
  setIdleActionFiles: (files) => set({ idleActionFiles: files }),
  setIdleAnimationFiles: (files) => set({ idleAnimationFiles: files }),
  setVrmScrollLocked: (locked) => set({ vrmScrollLocked: locked }),
  setCurrentSessionId: (sessionId) => set({ currentSessionId: sessionId }),
  setCameraEnabled: (enabled) => set({ cameraEnabled: enabled }),
  setVoiceInputEnabled: (enabled) => set({ voiceInputEnabled: enabled }),
  setEmotionDetectionEnabled: (enabled) => set({ emotionDetectionEnabled: enabled }),
  setRecognitionInterval: (seconds) => set({ recognitionInterval: seconds }),
  setFdmThreadCount: (count) => set({ fdmThreadCount: count }),
  setMaxResponseLength: (length) => set({ maxResponseLength: length }),
  setTextOutputSpeed: (speed) => set({ textOutputSpeed: speed }),
  setEnableVoice: (enabled) => set({ enableVoice: enabled }),
}))