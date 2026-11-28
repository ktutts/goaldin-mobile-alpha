import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import type { TimerStage } from './types';

/**
 * The Android sound of a notification is owned by its channel, and channels
 * cannot change sound after creation. Keep versioned channel IDs.
 * Files listed here are already used by the milestone workspace's expo-audio
 * cues, and must also be bundled by expo-notifications in app.json.
 */
const TIMER_CHANNEL = 'goaldin-timers-v2';
const QUIET_CHANNEL = 'goaldin-timers-quiet-v2';
const CUE_NAMES = [
  'warmup', 'run', 'walk', 'cooldown', 'rest', 'work', 'practice',
  'stretch', 'focus', 'break', 'breathe', 'lift', 'hold', 'prepare',
  'next', 'finish',
] as const;
type CueName = typeof CUE_NAMES[number];
const cueChannel = (cue: CueName) => `goaldin-workout-${cue}-v2`;

/** Map user-authored stage names only to cue assets we actually bundle. */
export function cueForGuidedStage(label: string): CueName {
  const lower = String(label || '').toLowerCase();
  if (/warm[ -]?up/.test(lower)) return 'warmup';
  if (/cool[ -]?down/.test(lower)) return 'cooldown';
  if (/\b(run|running|jog|jogging|sprint|sprinting)\b/.test(lower)) return 'run';
  if (/\b(walk|walking)\b/.test(lower)) return 'walk';
  if (/\b(rest|recover|recovery|recharge)\b/.test(lower)) return 'rest';
  if (/\b(stretch|stretching|mobility|yoga)\b/.test(lower)) return 'stretch';
  if (/\b(breathe|breathing|meditate|meditation)\b/.test(lower)) return 'breathe';
  if (/\b(break|intermission)\b/.test(lower)) return 'break';
  if (/\b(lift|lifting|squat|squats|reps|strength)\b/.test(lower)) return 'lift';
  if (/\b(hold|holding|plank)\b/.test(lower)) return 'hold';
  if (/\b(practice|rehearse|guitar|piano|strum|music|chord)\b/.test(lower)) return 'practice';
  if (/\b(focus|study|read|reading|write|writing|learn|learning)\b/.test(lower)) return 'focus';
  if (/\b(prepare|prep|set up)\b/.test(lower)) return 'prepare';
  if (/\b(work|working|exercise|activity|active|clean|cleaning)\b/.test(lower)) return 'work';
  return 'next';
}

const cueLabel: Record<CueName, string> = {
  warmup:'WARM UP', run:'RUN', walk:'WALK', cooldown:'COOL DOWN',
  rest:'REST', work:'WORK', practice:'PRACTICE', stretch:'STRETCH',
  focus:'FOCUS', break:'BREAK', breathe:'BREATHE', lift:'LIFT',
  hold:'HOLD', prepare:'PREPARE', next:'NEXT STAGE', finish:'FINISHED',
};

/**
 * Notification sounds work with a locked screen without needing a JS timer.
 * Android/iOS notification permission, sound settings, Do Not Disturb and OS
 * scheduling restrictions still apply. This is NOT a continuous BLE/HR service.
 */
export async function prepareTimerNotifications(): Promise<boolean> {
  const existing = await Notifications.getPermissionsAsync();
  let granted = existing.granted;
  if (!granted && existing.canAskAgain) {
    granted = (await Notifications.requestPermissionsAsync()).granted;
  }
  if (!granted) return false;
  if (Platform.OS === 'android') {
    // A silent channel supports a user-disabled audio preference. Important:
    // setting sound:false on an audible Android channel is insufficient.
    await Notifications.setNotificationChannelAsync(QUIET_CHANNEL, {
      name: 'GOAL’D IN Quiet Timer Updates',
      importance: Notifications.AndroidImportance.LOW,
      sound: null,
      enableVibrate: false,
    });
    await Notifications.setNotificationChannelAsync(TIMER_CHANNEL, {
      name: 'GOAL’D IN Timer Complete',
      importance: Notifications.AndroidImportance.HIGH,
      sound: 'finish.wav',
      vibrationPattern: [0, 250, 150, 250],
    });
    // Distinct sound channels are necessary on Android 8+.
    for (const cue of CUE_NAMES) {
      await Notifications.setNotificationChannelAsync(cueChannel(cue), {
        name: `GOAL’D IN · ${cueLabel[cue]}`,
        importance: Notifications.AndroidImportance.HIGH,
        sound: `${cue}.wav`,
        vibrationPattern: [0, 100],
      });
    }
  }
  return true;
}

export async function scheduleTimerNotification(
  finishTime: number,
  audible = true,
): Promise<string | null> {
  if (!(await prepareTimerNotifications())) return null;
  const seconds = Math.max(1, Math.ceil((finishTime - Date.now()) / 1000));
  return Notifications.scheduleNotificationAsync({
    content: {
      title: 'GOAL’D IN — Timer Finished',
      body: 'Your timer is up. Open the workout to review what you accomplished.',
      sound: audible ? 'finish.wav' : false,
      data: { goaldinTimer: true, type: 'finish' },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds,
      channelId: audible ? TIMER_CHANNEL : QUIET_CHANNEL,
    },
  });
}

export async function cancelTimerNotifications(): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const timerNotifications = scheduled.filter(item =>
    item.content.data?.goaldinTimer === true ||
    item.content.title?.includes('Timer Finished'),
  );
  await Promise.all(timerNotifications.map(item =>
    Notifications.cancelScheduledNotificationAsync(item.identifier),
  ));
}

/**
 * Schedule OS-native stage announcements at the precise saved stage boundaries.
 * The filename is the SHORT spoken sound bundled in app.json (e.g. run.wav).
 * First stage is announced by GO in the UI; the notification at that stage's
 * finish uses the NEXT stage's audio, not the previous stage's sound.
 * Returns the number of scheduled notices; zero also means no permission.
 */
export async function scheduleGuidedTimerNotifications(
  stages: TimerStage[],
  firstStageEndAt: number,
  audible = true,
): Promise<number> {
  if (!stages.length || !(await prepareTimerNotifications())) return 0;
  // iOS limits the number of outstanding local notifications to 64; leave room
  // for check-in reminders and always include the final workout notification.
  const MAX_TRANSITIONS = 45;
  let count = 0;
  let boundary = firstStageEndAt;
  const transitions = stages.length - 1;
  for (let i = 0; i < transitions && i < MAX_TRANSITIONS; i++) {
    const next = stages[i + 1];
    if (boundary > Date.now()) {
      const cue = cueForGuidedStage(next.label);
      await Notifications.scheduleNotificationAsync({
        content: {
          title: `GOAL’D IN · ${cueLabel[cue]}`,
          body: `Now: ${next.label}`,
          sound: audible ? `${cue}.wav` : false,
          data: { goaldinTimer: true, type: 'stage', stageIndex: i + 1 },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
          seconds: Math.max(1, Math.ceil((boundary - Date.now()) / 1000)),
          channelId: audible ? cueChannel(cue) : QUIET_CHANNEL,
        },
      });
      count++;
    }
    boundary += next.seconds * 1000;
  }
  // If there's a longer guided timer, still schedule its true final end time.
  if (transitions > MAX_TRANSITIONS) {
    for (let i = MAX_TRANSITIONS + 1; i < stages.length; i++) {
      boundary += stages[i].seconds * 1000;
    }
  }
  if (boundary > Date.now()) {
    const finalCue: CueName = 'finish';
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'GOAL’D IN · WORKOUT FINISHED',
        body: 'Your guided timer finished. Open GOAL’D IN to review the session.',
        sound: audible ? `${finalCue}.wav` : false,
        data: { goaldinTimer: true, type: 'finish' },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: Math.max(1, Math.ceil((boundary - Date.now()) / 1000)),
        channelId: audible ? cueChannel(finalCue) : QUIET_CHANNEL,
      },
    });
    count++;
  }
  return count;
}
