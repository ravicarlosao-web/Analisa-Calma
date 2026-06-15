import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { StreamSessionStatus } from '@workspace/api-client-react/src/generated/api.schemas';

type StreamStatus = StreamSessionStatus | 'idle';

export interface StreamStore {
  sessionId: string | null;
  status: StreamStatus;
  title: string | null;
  channel: string | null;
  viewers: number | null;
  streamUrl: string | null;
  error: string | null;
  setSession: (data: Partial<StreamStore>) => void;
  reset: () => void;
}

export const useStreamStore = create<StreamStore>()(
  persist(
    (set) => ({
      sessionId: null,
      status: 'idle',
      title: null,
      channel: null,
      viewers: null,
      streamUrl: null,
      error: null,
      setSession: (data) => set((state) => ({ ...state, ...data })),
      reset: () =>
        set({
          sessionId: null,
          status: 'idle',
          title: null,
          channel: null,
          viewers: null,
          streamUrl: null,
          error: null,
        }),
    }),
    {
      name: 'streambr_session_id',
      partialize: (state) => ({ sessionId: state.sessionId }),
    }
  )
);
