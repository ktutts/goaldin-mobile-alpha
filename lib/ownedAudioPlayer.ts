import { useEffect, useRef } from 'react';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';

/**
 * expo-audio's useAudioPlayer releases the native player in its effect
 * cleanup. A later cleanup that calls pause() or play() then throws
 * "Cannot use shared object that was already released" and takes the app down.
 * These helpers ignore that call. Screens that still need pause, volume, and
 * seek during a session keep useAudioPlayer and route those calls here.
 */
export function pauseIfAlive(player: { pause: () => void } | null | undefined): void {
  if (!player) return;
  try { player.pause(); } catch { /* already released */ }
}

export function playIfAlive(player: { play: () => void } | null | undefined): void {
  if (!player) return;
  try { player.play(); } catch { /* already released */ }
}

/**
 * Owns one short clip for its whole life: pause and release happen in the
 * same cleanup, and seek/play after that cleanup is ignored.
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
