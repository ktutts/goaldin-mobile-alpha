/**
 * Device-only management of scheduled GOAL'D IN goal reminders.
 * Shows reminder details before users stop anything. Does NOT touch timer,
 * nutrition, check-in or Circle notifications.
 */
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';

const GOLD = '#E8BA58';
const CREAM = '#F1E2C9';
const MUTED = '#B8A98E';
const EDGE = '#56462E';

type Scheduled = Awaited<ReturnType<typeof Notifications.getAllScheduledNotificationsAsync>>[number];

function isReviewableGoalReminder(n: Scheduled): boolean {
  const data = (n.content.data || {}) as Record<string, unknown>;
  if (data.goaldinTimer || data.timerId || data.actionId || data.milestoneId) return false;
  if (data.source != null && data.source !== 'goal-schedule') return false;
  if (data.source === 'goal-schedule' && typeof data.goalId === 'string' && !!data.goalId) return true;
  if (typeof data.goalId === 'string' && !!data.goalId) return true; // Older goal reminders
  // Earlier releases sometimes had no structured goal ID. Such items are
  // ONLY offered for deliberate, one-at-a-time removal, never auto-cancelled.
  const title = n.content.title || '';
  const body = n.content.body || '';
  return /^GOAL['’]D IN\s*[—–-]\s*/i.test(title) &&
    /(current move|next step|your goal|goal is ready|prepare your tools)/i.test(body);
}

export default function GoalReminderManager() {
  const [items, setItems] = useState<Scheduled[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState('');
  const reload = useCallback(async () => {
    setLoading(true); setProblem('');
    try {
      const all = await Notifications.getAllScheduledNotificationsAsync();
      setItems(all.filter(isReviewableGoalReminder));
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'Could not inspect this device’s reminders.');
    } finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { void reload(); }, [reload]));

  async function removeOne(n: Scheduled) {
    if (busy) return;
    setBusy(n.identifier);
    try {
      await Notifications.cancelScheduledNotificationAsync(n.identifier);
      const id = (n.content.data as Record<string, unknown> | undefined)?.goalId;
      if (typeof id === 'string' && id) {
        const key = `goal-schedule-${id}`;
        try {
          const raw = await AsyncStorage.getItem(key);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object' && Array.isArray(parsed.notificationIds)) {
              await AsyncStorage.setItem(key, JSON.stringify({ ...parsed,
                notificationIds: parsed.notificationIds.filter((x: unknown) => x !== n.identifier) }));
            }
          }
        } catch (e) { console.warn('Reminder removed; could not update local ID cache:', e); }
      }
      try { await Notifications.dismissNotificationAsync(n.identifier); } catch { /* Banner may not be displayed. */ }
      setItems(old => old.filter(x => x.identifier !== n.identifier));
    } catch (e) {
      Alert.alert('Could not stop reminder', e instanceof Error ? e.message : 'Please try again.');
    } finally { setBusy(null); }
  }

  function confirmRemove(n: Scheduled) {
    Alert.alert('Stop this goal reminder?',
      `${n.content.title || 'GOAL\'D IN goal reminder'}\n\nThis stops only this scheduled reminder on this phone.`, [
        { text: 'Keep reminder', style: 'cancel' },
        { text: 'Stop reminder', style: 'destructive', onPress: () => { void removeOne(n); } },
      ]);
  }

  return <View style={{ borderTopWidth: 1, borderColor: EDGE, paddingTop: 18, marginTop: 20, gap: 9 }}>
    <Text style={{ color: GOLD, fontSize: 16, fontWeight: '900' }}>GOAL REMINDERS ON THIS PHONE</Text>
    <Text style={{ color: MUTED, fontSize: 12, lineHeight: 18 }}>
      Old reminders for goals you no longer follow? Stop only the ones you choose. Active goals, workout timers and Circle notifications are not automatically disabled.
    </Text>
    <Pressable accessibilityRole="button" onPress={() => void reload()}
      style={{ alignSelf: 'flex-start', borderWidth: 1, borderColor: EDGE, borderRadius: 10, padding: 11 }}>
      <Text style={{ color: GOLD, fontWeight: '800' }}>REFRESH REMINDERS</Text>
    </Pressable>
    {loading ? <ActivityIndicator color={GOLD} /> : null}
    {!!problem ? <Text style={{ color: '#F3AA98', fontSize: 12 }}>{problem}</Text> : null}
    {!loading && !problem && !items.length ? <Text style={{ color: CREAM, fontSize: 12 }}>No scheduled goal reminders found on this phone.</Text> : null}
    {items.map(n => <View key={n.identifier} style={{ borderWidth: 1, borderColor: EDGE,
      borderRadius: 12, padding: 12, gap: 7, backgroundColor: '#1B1813' }}>
      <Text style={{ color: CREAM, fontWeight: '800', fontSize: 14 }}>{n.content.title || 'GOAL’D IN reminder'}</Text>
      {!!n.content.body && <Text style={{ color: MUTED, fontSize: 12, lineHeight: 17 }}>{n.content.body}</Text>}
      <Pressable accessibilityRole="button" disabled={!!busy} onPress={() => confirmRemove(n)}
        style={{ borderWidth: 1, borderColor: GOLD, borderRadius: 8, padding: 10, alignSelf: 'flex-start', opacity: busy ? 0.5 : 1 }}>
        <Text style={{ color: GOLD, fontWeight: '800', fontSize: 12 }}>
          {busy === n.identifier ? 'STOPPING…' : 'STOP THIS REMINDER'}
        </Text>
      </Pressable>
    </View>)}
    <Text style={{ color: MUTED, fontSize: 11, lineHeight: 16 }}>
      Changes affect this device only. To change a current goal’s regular schedule, open that goal and edit WHEN.
    </Text>
  </View>;
}
