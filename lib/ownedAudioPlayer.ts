import { useEffect, useRef } from 'react';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';

/**
 * expo-audio's useAudioPlayer releases the native player in the first effect
 * cleanup. A later cleanup that calls pause() or play() then throws
 * "Cannot use shared object that was already released" and takes the app down
 * on Android. This hook pauses and releases in one cleanup, and ignores calls
 * that arrive after that.
 */
export function useOwnedAudioPlayer(source: number) {
  const playerRef = useRef<AudioPlayer | null>(null);
  const releasedRef = useRef(false);

  useEffect(() => {
    const player = createAudioPlayer(source);
    playerRef.current = player;
    releasedRef.current = false;
    return () => {
      releasedRef.current = true;
      playerRef.current = null;
      try { player.pause(); } catch { /* already released */ }
      try { player.release(); } catch { /* already released */ }
    };
  }, [source]);

  const seekAndPlay = () => {
    const player = playerRef.current;
    if (!player || releasedRef.current) return;
    try {
      void Promise.resolve(player.seekTo(0)).then(() => {
        if (releasedRef.current || playerRef.current !== player) return;
        try { player.play(); } catch { /* released while seeking */ }
      }).catch(() => { /* released while seeking */ });
    } catch { /* released */ }
  };

  return { seekAndPlay };
}
