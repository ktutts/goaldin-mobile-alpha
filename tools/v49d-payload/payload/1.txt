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
import { reminderKind, describeReminderTrigger } from '@/lib/reminderReview';

const GOLD = '#E8BA58';
const CREAM = '#F1E2C9';
const MUTED = '#B8A98E';
const EDGE = '#56462E';

type Scheduled = Awaited<ReturnType<typeof Notifications.getAllScheduledNotificationsAsync>>[number];

export default function GoalReminderManager() {
  const [items, setItems] = useState<Scheduled[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState('');
  const reload = useCallback(async () => {
    setLoading(true); setProblem('');
    try {
      const all = await Notifications.getAllScheduledNotificationsAsync();
      setItems(all);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'Could not inspect this device’s reminders.');
    } finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { void reload(); }, [reload]));

  async function removeOne(n: Scheduled) {
    if (busy || reminderKind(n.content.data || {}, n.trigger) === 'other') return;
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
    Alert.alert('Stop this scheduled reminder?',
      `${n.content.title || 'Untitled reminder'}\n${n.content.body || ''}\n\nThis stops only this scheduled reminder on this phone. Unidentified reminders may belong to an older feature.`, [
        { text: 'Keep reminder', style: 'cancel' },
        { text: 'Stop reminder', style: 'destructive', onPress: () => { void removeOne(n); } },
      ]);
  }

  return <View style={{ borderTopWidth: 1, borderColor: EDGE, paddingTop: 18, marginTop: 20, gap: 9 }}>
    <Text style={{ color: GOLD, fontSize: 16, fontWeight: '900' }}>SCHEDULED REMINDERS ON THIS PHONE</Text>
    <Text style={{ color: MUTED, fontSize: 12, lineHeight: 18 }}>
      Review all local scheduled notifications, including older unidentified reminders. Stop only the reminder you recognize. Other tagged features are shown for diagnosis and protected from removal here.
    </Text>
    <Pressable accessibilityRole="button" onPress={() => void reload()}
      style={{ alignSelf: 'flex-start', borderWidth: 1, borderColor: EDGE, borderRadius: 10, padding: 11 }}>
      <Text style={{ color: GOLD, fontWeight: '800' }}>REFRESH REMINDERS</Text>
    </Pressable>
    {loading ? <ActivityIndicator color={GOLD} /> : null}
    {!!problem ? <Text style={{ color: '#F3AA98', fontSize: 12 }}>{problem}</Text> : null}
    {!loading && !problem && !items.length ? <Text style={{ color: CREAM, fontSize: 12 }}>No local scheduled notifications found. If reminders still arrive, check notification history for the sending app; remote push and OS alarms may not appear here.</Text> : null}
    {items.map(n => <View key={n.identifier} style={{ borderWidth: 1, borderColor: EDGE,
      borderRadius: 12, padding: 12, gap: 7, backgroundColor: '#1B1813' }}>
      <Text style={{ color: CREAM, fontWeight: '800', fontSize: 14 }}>{n.content.title || 'GOAL’D IN reminder'}</Text>
      {!!n.content.body && <Text style={{ color: MUTED, fontSize: 12, lineHeight: 17 }}>{n.content.body}</Text>}
      <Text style={{ color: GOLD, fontSize: 11 }}>{reminderKind(n.content.data || {}, n.trigger) === 'goal' ? 'GOAL REMINDER' : reminderKind(n.content.data || {}, n.trigger) === 'unidentified' ? 'UNIDENTIFIED / LEGACY' : 'OTHER FEATURE · PROTECTED'} · {describeReminderTrigger(n.trigger)}</Text>
      {reminderKind(n.content.data || {}, n.trigger) !== 'other' && <Pressable accessibilityRole="button" disabled={!!busy} onPress={() => confirmRemove(n)}
        style={{ borderWidth: 1, borderColor: GOLD, borderRadius: 8, padding: 10, alignSelf: 'flex-start', opacity: busy ? 0.5 : 1 }}>
        <Text style={{ color: GOLD, fontWeight: '800', fontSize: 12 }}>
          {busy === n.identifier ? 'STOPPING…' : 'STOP THIS REMINDER'}
        </Text>
      </Pressable>}
    </View>)}
    <Text style={{ color: MUTED, fontSize: 11, lineHeight: 16 }}>
      Changes affect this device only. To change a current goal’s regular schedule, open that goal and edit WHEN.
    </Text>
  </View>;
}
