import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface AudioState {
  volume: number;
  autoPlay: boolean;
  setVolume: (volume: number) => void;
  setAutoPlay: (autoPlay: boolean) => void;
}

export const useAudioStore = create<AudioState>()(
  persist(
    (set) => ({
      volume: 80,
      autoPlay: true,
      setVolume: (volume) => set({ volume }),
      setAutoPlay: (autoPlay) => set({ autoPlay }),
    }),
    {
      name: 'emotimate-audio-settings',
    }
  )
);
