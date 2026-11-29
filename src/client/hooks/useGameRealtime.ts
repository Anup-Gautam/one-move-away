import { connectRealtime, disconnectRealtime } from '@devvit/web/client';
import { useEffect, useRef, useState } from 'react';
import {
  channelForPuzzle,
  type StatsUpdatedEvent,
} from '../../shared/events';

type UseGameRealtimeOptions = {
  puzzleId: string | null;
  onStatsUpdate: (event: StatsUpdatedEvent) => void;
};

export function useGameRealtime({
  puzzleId,
  onStatsUpdate,
}: UseGameRealtimeOptions) {
  const [socketConnected, setSocketConnected] = useState(false);
  const onStatsUpdateRef = useRef(onStatsUpdate);

  useEffect(() => {
    onStatsUpdateRef.current = onStatsUpdate;
  }, [onStatsUpdate]);

  useEffect(() => {
    if (!puzzleId) {
      return;
    }

    const channel = channelForPuzzle(puzzleId);
    let active = true;

    try {
      const connection = connectRealtime<StatsUpdatedEvent>({
        channel,
        onConnect: () => {
          if (active) {
            setSocketConnected(true);
          }
        },
        onDisconnect: () => {
          if (active) {
            setSocketConnected(false);
          }
        },
        onMessage: (data) => {
          if (!data || data.type !== 'STATS_UPDATED') {
            return;
          }
          if (data.puzzleId !== puzzleId) {
            return;
          }
          onStatsUpdateRef.current(data);
        },
      });

      return () => {
        active = false;
        try {
          void connection.disconnect();
          disconnectRealtime(channel);
        } catch (error) {
          console.error('Realtime disconnect failed', error);
        }
        setSocketConnected(false);
      };
    } catch (error) {
      console.error('Realtime connect failed', error);
      return;
    }
  }, [puzzleId]);

  return { connected: Boolean(puzzleId) && socketConnected } as const;
}
