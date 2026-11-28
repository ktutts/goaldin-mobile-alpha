import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import type { CircleNotification } from '@/lib/circleNotifications';
import GoalReminderManager from '@/components/GoalReminderManager';

const GOLD = '#E8B93A';
export default function CircleNotificationsScreen() {
  const [items, setItems] = useState<CircleNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setLoading(false); return; }
    const result = await supabase.from('circle_notifications')
      .select('id,kind,title,body,route,created_at,read_at')
      .eq('recipient_id', user.id).order('created_at', { ascending: false }).limit(100);
    setError(result.error?.message || '');
    if (!result.error) setItems((result.data || []) as CircleNotification[]);
    setLoading(false);
  }, []);
  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));
  async function open(item: CircleNotification) {
    if (!item.read_at) {
      const { error: updateError } = await supabase.from('circle_notifications')
        .update({ read_at: new Date().toISOString() }).eq('id', item.id);
      if (!updateError) setItems(old => old.map(x => x.id === item.id ? { ...x, read_at: new Date().toISOString() } : x));
    }
    // Only navigate to known, existing safe routes; do not trust arbitrary DB paths.
    router.push('/circle');
  }
  return <View style={s.page}>
    <View style={s.header}>
      <Pressable onPress={() => router.back()}><Ionicons name="arrow-back" color={GOLD} size={23}/></Pressable>
      <Text style={s.heading}>NOTIFICATIONS</Text>
      <Pressable onPress={() => void refresh()}><Ionicons name="refresh" color={GOLD} size={22}/></Pressable>
    </View>
    {loading ? <ActivityIndicator color={GOLD}/> : <ScrollView contentContainerStyle={s.list}>
      {!!error && <Text style={s.dim}>Could not load notifications: {error}</Text>}
      {!error && !items.length && <Text style={s.dim}>You're all caught up. Circle invitations, shares and requests will appear here when notification delivery is connected.</Text>}
      {items.map(item => <Pressable key={item.id} style={[s.card, !item.read_at && s.unread]} onPress={() => void open(item)}>
        <View style={s.line}><Ionicons name={item.read_at ? 'notifications-outline' : 'notifications'} size={19} color={GOLD}/>
          <Text style={s.title}>{item.title}</Text></View>
        {!!item.body && <Text style={s.body}>{item.body}</Text>}
        <Text style={s.dim}>{new Date(item.created_at).toLocaleString()}</Text>
      </Pressable>)}
      {/* V32: review and stop stale on-device GOAL'D IN goal reminders only */}
      <GoalReminderManager />
    </ScrollView>}
  </View>;
}
const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#070707', paddingTop: 54 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingBottom: 20 },
  heading: { color: GOLD, fontWeight: '900', letterSpacing: 1.5, fontSize: 17 },
  list: { padding: 18, paddingBottom: 60 },
  card: { backgroundColor: '#151411', borderRadius: 17, padding: 16, marginBottom: 10, borderWidth: 1, borderColor: '#39332A' },
  unread: { borderColor: GOLD },
  line: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  title: { color: '#F4F1E8', fontSize: 16, fontWeight: '800', flex: 1 },
  body: { color: '#D0C9BC', fontSize: 13, marginTop: 9, lineHeight: 19 },
  dim: { color: '#9C9A92', fontSize: 12, marginTop: 10 },
});
