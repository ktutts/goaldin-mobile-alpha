/**
 * GOAL'D IN V37 — limited PLUS live zone session insight.
 * Client-side optional tool; permissionless health data NEVER leaves device.
 * A signed-in verified `plus-access` status is required to start.
 * No background operation, persistence, medical interpretation, or voice prompts.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { getVerifiedPlusStatus } from '@/lib/plus/access';
import { classifyHeartRate, type HeartRateTarget } from '@/lib/smartTools/heartRateZones';

type Reading = { bpm: number | null; live: boolean; target: HeartRateTarget | null };
type Zone = 'below' | 'within' | 'above' | 'high';
type Buckets = Record<Zone, number>;
const empty = (): Buckets => ({ below: 0, within: 0, above: 0, high: 0 });
const GOLD = '#F0D06A';
const LABELS: ReadonlyArray<{ key: Zone; label: string }> = [
  { key: 'below', label: 'Below chosen range' },
  { key: 'within', label: 'In chosen range' },
  { key: 'above', label: 'Above chosen range' },
  { key: 'high', label: 'Above optional alert' },
];
export function zoneCue(zone: string): string {
  if (zone === 'below') return 'Below your chosen range. Adjust your pace only if it feels appropriate.';
  if (zone === 'within') return 'Within your chosen range. Keep checking how you feel.';
  if (zone === 'above') return 'Above your chosen range. Ease your pace if that suits your plan.';
  if (zone === 'high') return 'Above your optional alert. Consider easing off; stop if you feel unwell.';
  return 'Connect a live monitor and choose a range to see guidance.';
}
const duration = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

export default function PlusLiveZoneSession({ bpm, live, target, getLastSampleAt }: {
  bpm: number | null;
  live: boolean;
  target: HeartRateTarget | null;
  getLastSampleAt: () => number;
}) {
  const [entitled, setEntitled] = useState(false);
  const [checking, setChecking] = useState(true);
  const [statusMessage, setStatusMessage] = useState('');
  const [running, setRunning] = useState(false);
  const [bucketSeconds, setBucketSeconds] = useState<Buckets>(empty);
  const latest = useRef<Reading>({ bpm, live, target });
  latest.current = { bpm, live, target };
  const timestamp = useRef(getLastSampleAt);
  timestamp.current = getLastSampleAt;

  const verify = useCallback(async (isActive: () => boolean) => {
    setChecking(true);
    const result = await getVerifiedPlusStatus().catch(() => null);
    if (!isActive()) return;
    setEntitled(result?.active === true && result.configured === true);
    setStatusMessage(result?.error || (result?.active ? 'PLUS verified for this account.' : 'This account does not currently have verified PLUS.'));
    setChecking(false);
  }, []);
  useFocusEffect(useCallback(() => {
    let active = true;
    void verify(() => active);
    return () => { active = false; setRunning(false); };
  }, [verify]));

  useEffect(() => {
    if (running && (!entitled || !live || !target)) setRunning(false);
  }, [running, entitled, live, target]);
  useEffect(() => {
    if (!running || !entitled) return;
    const timer = setInterval(() => {
      // One observation per foreground second. Never fabricate missed or stale readings.
      if (AppState.currentState !== 'active') return;
      const current = latest.current;
      const sampleAt = timestamp.current();
      if (!current.live || !current.target || current.bpm == null || !sampleAt || Date.now() - sampleAt > 3000) return;
      const zone = classifyHeartRate(current.bpm, current.target);
      if (zone === 'unavailable') return;
      setBucketSeconds(prev => ({ ...prev, [zone]: prev[zone] + 1 }));
    }, 1000);
    return () => clearInterval(timer);
  }, [running, entitled]);

  const total = Object.values(bucketSeconds).reduce((sum, sec) => sum + sec, 0);
  const currentZone = live && bpm != null && target && Date.now() - getLastSampleAt() <= 3000
    ? classifyHeartRate(bpm, target) : 'unavailable';
  const canStart = entitled && live && !!target && bpm != null && currentZone !== 'unavailable';
  return <View style={s.card}>
    <Text style={s.kicker}>👑 PLUS · LIMITED TEST</Text>
    <Text style={s.title}>Live zone session insights</Text>
    <Text style={s.copy}>Turn a live heart-rate reading into an optional, foreground session summary. Basic BPM, zone display and monitor connection stay FREE.</Text>
    {checking ? <Text style={s.note}>Checking PLUS access…</Text> : !entitled ? <>
      <Text style={s.note}>{statusMessage}</Text>
      <Pressable accessibilityRole="button" style={s.outline} onPress={() => void verify(() => true)}>
        <Text style={s.actionText}>REFRESH PLUS ACCESS</Text>
      </Pressable>
    </> : <>
      <Text style={s.note}>{statusMessage}</Text>
      <Text style={s.cue}>{zoneCue(currentZone)}</Text>
      {running && <Text style={s.live}>RECORDING OBSERVED LIVE ZONES · FOREGROUND ONLY</Text>}
      {!running && !canStart && <Text style={s.note}>Connect your compatible heart-rate monitor and set your personal target to start.</Text>}
      <View style={s.buttons}>
        {!running ? <Pressable accessibilityRole="button" disabled={!canStart} style={[s.primary, !canStart && s.disabled]}
          onPress={() => { setBucketSeconds(empty()); setRunning(true); }}>
          <Text style={s.primaryText}>START ZONE SESSION</Text>
        </Pressable> : <Pressable accessibilityRole="button" style={s.primary} onPress={() => setRunning(false)}>
          <Text style={s.primaryText}>STOP & VIEW SUMMARY</Text>
        </Pressable>}
      </View>
      {total > 0 && <>
        <Text style={s.total}>Observed time: {duration(total)}</Text>
        {LABELS.map(item => <View key={item.key} style={s.statRow}>
          <Text style={s.statLabel}>{item.label}</Text>
          <Text style={s.statValue}>{duration(bucketSeconds[item.key])} · {Math.round((bucketSeconds[item.key] / total) * 100)}%</Text>
        </View>)}
      </>}
      <Text style={s.note}>Your values are only observed while this screen is active. No background tracking, automatic saving, AI upload, or medical assessment. This is a limited test, not a finished coaching experience.</Text>
    </>}
  </View>;
}
const s = StyleSheet.create({
  card: { backgroundColor: '#241B0F', borderColor: '#C89C4B', borderWidth: 1.5, borderRadius: 18, padding: 15, marginBottom: 13, gap: 9 },
  kicker: { color: GOLD, fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  title: { color: '#FFF5E1', fontWeight: '900', fontSize: 19 },
  copy: { color: '#E0D6C8', fontSize: 12, lineHeight: 19 },
  note: { color: '#BEB09B', fontSize: 11, lineHeight: 17 },
  cue: { color: '#FFF1C8', fontSize: 13, lineHeight: 19, fontWeight: '700', borderLeftColor: GOLD, borderLeftWidth: 2, paddingLeft: 10 },
  live: { color: GOLD, fontWeight: '900', fontSize: 10 },
  buttons: { marginTop: 5 },
  primary: { backgroundColor: GOLD, borderRadius: 10, minHeight: 48, alignItems: 'center', justifyContent: 'center', padding: 10 },
  primaryText: { color: '#24180B', fontSize: 12, fontWeight: '900' },
  disabled: { opacity: 0.38 },
  outline: { borderRadius: 10, borderWidth: 1, borderColor: GOLD, padding: 12, alignItems: 'center', minHeight: 44 },
  actionText: { color: GOLD, fontWeight: '800', fontSize: 12 },
  total: { color: '#FFE9B1', fontWeight: '900', fontSize: 13 },
  statRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4, gap: 8 },
  statLabel: { color: '#E0D6C8', fontSize: 11, flex: 1 },
  statValue: { color: GOLD, fontWeight: '800', fontSize: 11 },
});
