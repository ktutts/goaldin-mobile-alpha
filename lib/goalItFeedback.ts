import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';

// One small player for the GOAL IT interaction. It survives the route change
// so the sound is not cut off when the goal-creation page opens.
let coinPlayer: AudioPlayer | null = null;

export function playGoalItFeedback(): void {
  // Haptic strength is ultimately controlled by the hardware and OS settings.
  // Native long-press effect provides a more substantial single bump on many Android devices.
  if (Platform.OS === 'android') {
    void Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Long_Press)
      .catch(() => {});
  } else {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy)
      .catch(() => {});
  }

  try {
    if (!coinPlayer) {
      coinPlayer = createAudioPlayer(require('../assets/sounds/goal-it-coin.wav'));
      coinPlayer.play(); // First tap: start as soon as the bundled asset is ready.
    } else {
      const current = coinPlayer;
      void current.seekTo(0).then(() => current.play()).catch(() => {});
    }
  } catch (error) {
    console.warn('GOAL IT sound unavailable:', error);
  }
}
