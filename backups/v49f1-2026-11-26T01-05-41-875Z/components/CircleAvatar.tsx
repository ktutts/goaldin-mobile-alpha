import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { AppState, Image, StyleSheet, Text, View } from 'react-native';
import BrandCrown from './BrandCrown'; // GOALDIN_V44_LOCAL_CLOCK_BRAND
import { supabase } from '@/lib/supabase';

type Props = { memberId: string; name: string; size?: number; fallback?: 'crown'; refreshKey?: number };

export default function CircleAvatar({ memberId, name, size = 48, fallback, refreshKey = 0 }: Props) {
  const [uri, setUri] = useState<string | null>(null);
  useFocusEffect(useCallback(() => {
    let active = true;
    let generation = 0;
    async function loadAvatar() {
      const request = ++generation;
      setUri(null);
      if (!memberId) return;
      try {
        const { data, error } = await supabase.rpc('circle_member_avatar', { p_member_id: memberId });
        if (error || typeof data !== 'string' || !data || !active || request !== generation) return;
        const { data: signed, error: signError } = await supabase.storage.from('circle-avatars').createSignedUrl(data, 300);
        if (!signError && signed?.signedUrl && active && request === generation) setUri(signed.signedUrl);
      } catch { /* Keep initials when offline or access is unavailable. */ }
    }
    void loadAvatar();
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') void loadAvatar(); });
    return () => { active = false; generation++; subscription.remove(); };
  }, [memberId, refreshKey]));
  const initials = (name || '?').trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase() || '').join('');
  return <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}>
    {uri ? <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size / 2 }} onError={() => setUri(null)} />
      : fallback === 'crown' ? <BrandCrown size={size * 0.60}/> : <Text style={[styles.initials, { fontSize: size * 0.34 }]}>{initials}</Text>}
  </View>;
}
const styles = StyleSheet.create({
  avatar: { backgroundColor: '#1A1608', borderWidth: 1, borderColor: '#E8B93A', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  initials: { color: '#E8B93A', fontWeight: '900' },
});
