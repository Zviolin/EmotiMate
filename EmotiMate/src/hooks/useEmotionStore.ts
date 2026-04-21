import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface EmotionState {
  enabled: boolean;
  interval: number;
  currentEmotion: string | null;
  setEnabled: (enabled: boolean) => void;
  setInterval: (interval: number) => void;
  setCurrentEmotion: (emotion: string | null) => void;
}

export const useEmotionStore = create<EmotionState>()(
  persist(
    (set) => ({
      enabled: true,
      interval: 2,
      currentEmotion: null,
      setEnabled: (enabled) => set({ enabled }),
      setInterval: (interval) => set({ interval }),
      setCurrentEmotion: (currentEmotion) => set({ currentEmotion }),
    }),
    {
      name: 'emotimate-emotion-settings',
    }
  )
);
