import { create } from 'zustand';

export interface Message {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: Date;
  emotion?: string;
  audioUrl?: string;
  expressionUrl?: string;
}

interface ChatState {
  messages: Message[];
  isLoading: boolean;
  error: string | null;
  currentResponse: string;
  sessionId: string;

  addMessage: (message: Omit<Message, 'id' | 'timestamp'>) => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
  appendResponse: (chunk: string) => void;
  clearResponse: () => void;
  clearMessages: () => void;
  setSessionId: (id: string) => void;
}

let messageIdCounter = 0;

export const useChatStore = create<ChatState>((set) => ({
  messages: [],
  isLoading: false,
  error: null,
  currentResponse: '',
  sessionId: '',

  addMessage: (message) =>
    set((state) => ({
      messages: [
        ...state.messages,
        {
          ...message,
          id: `msg_${++messageIdCounter}`,
          timestamp: new Date(),
        },
      ],
    })),

  setLoading: (loading) => set({ isLoading: loading }),

  setError: (error) => set({ error }),

  appendResponse: (chunk) =>
    set((state) => ({
      currentResponse: state.currentResponse + chunk,
    })),

  clearResponse: () => set({ currentResponse: '' }),

  clearMessages: () => set({ messages: [], currentResponse: '' }),

  setSessionId: (id) => set({ sessionId: id }),
}));
