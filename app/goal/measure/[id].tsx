/**
 * GOAL'D IN · Number Tracker (V5)
 *
 * A user-owned quantitative progress record. Measurements are intentionally
 * separate from Circle messages, journal entries and milestone confirmations.
 * SQL migration in this ZIP is required before this screen is used.
 * Logging an entry NEVER completes a Move, milestone, or goal.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet,
  Text, TextInput, View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '@/lib/supabase';
import { getGoalCoachResponse } from '@/lib/goalCoach';

type Kind = 'weight' | 'savings' | 'distance' | 'count' | 'custom';
type Direction = 'increase' | 'decrease';
type GoalMetric = {
  id: string; goal_id: string; metric_key: Kind; name: string; unit: string;
  direction: Direction; start_value: number; target_value: number;
};
type Reading = {
  id: string; metric_id: string; entry_date: string;
  value: number; note: string | null;
};
const G = '#EAC367';
const INK = '#080808';
const FRAME = '#4E4028';
const SOFT = '#C9BEAB';
const OPTIONS: { key: Kind; label: string; name: string; unit: string; direction: Direction }[] = [
  { key: 'weight', label: 'Body weight', name: 'Weight', unit: 'lb', direction: 'decrease' },
  { key: 'savings', label: 'Money saved', name: 'Savings', unit: '$', direction: 'increase' },
  { key: 'distance', label: 'Distance', name: 'Distance', unit: 'mi', direction: 'increase' },
  { key: 'count', label: 'Repetitions / count', name: 'Count', unit: 'reps', direction: 'increase' },
  { key: 'custom', label: 'Something else', name: '', unit: '', direction: 'increase' },
];
const fmt = (value: number) => Number(value.toFixed(2)).toLocaleString(undefined, { maximumFractionDigits: 2 });
const localDay = (date = new Date()) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const numeric = (text: string) => {
  const cleaned = text.trim().replace(',', '.');
  return cleaned !== '' && /^-?\d+(?:\.\d+)?$/.test(cleaned) && Number.isFinite(Number(cleaned))
    ? Number(cleaned) : null;
};
const isDay = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const actual = new Date(y, m - 1, d);
  return actual.getFullYear() === y && actual.getMonth() === m - 1 && actual.getDate() === d;
};
const suffix = (unit: string) => unit === '$' ? '' : ` ${unit}`;
const labelValue = (value: number, unit: string) => unit === '$' ? `$${fmt(value)}` : `${fmt(value)}${suffix(unit)}`;
function avg(entries: Reading[], afterInclusive: string, beforeExclusive: string): number | null {
  const eligible = entries.filter((entry) => entry.entry_date >= afterInclusive && entry.entry_date < beforeExclusive);
  return eligible.length >= 2 ? eligible.reduce((sum, entry) => sum + Number(entry.value), 0) / eligible.length : null;
}
function minusDays(n: number): string {
  const date = new Date(); date.setDate(date.getDate() - n); return localDay(date);
}
function sparkline(entries: Reading[]): string {
  const values = [...entries].reverse().slice(-14).map((r) => Number(r.value));
  if (values.length < 2) return '';
  const low = Math.min(...values); const high = Math.max(...values);
  const marks = '▁▂▃▄▅▆▇█';
  return values.map((v) => marks[high === low ? 3 : Math.round(((v - low) / (high - low)) * 7)]).join(' ');
}

export default function GoalNumberTracker() {
  const { id, metric: preferredMetric } = useLocalSearchParams<{ id?: string; metric?: string }>();
  const goalId = Array.isArray(id) ? id[0] : id;
  const [title, setTitle] = useState('');
  const [metrics, setMetrics] = useState<GoalMetric[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [readings, setReadings] = useState<Reading[]>([]);
  const [kind, setKind] = useState<Kind>('weight');
  const [name, setName] = useState('Weight');
  const [unit, setUnit] = useState('lb');
  const [direction, setDirection] = useState<Direction>('decrease');
  const [startText, setStartText] = useState('');
  const [targetText, setTargetText] = useState('');
  const [newMetricOpen, setNewMetricOpen] = useState(false);
  const [editTargetOpen, setEditTargetOpen] = useState(false);
  const [editTargetText, setEditTargetText] = useState('');
  const [updatingTarget, setUpdatingTarget] = useState(false);
  const [savingMetric, setSavingMetric] = useState(false);
  const [logging, setLogging] = useState(false);
  const [coachBusy, setCoachBusy] = useState(false);
  const [coachText, setCoachText] = useState('');
  const [logText, setLogText] = useState('');
  const [logNote, setLogNote] = useState('');
  const [logDate, setLogDate] = useState(localDay);
  const [changeDate, setChangeDate] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const active = useMemo(() => metrics.find((m) => m.id === selectedId) ?? null, [metrics, selectedId]);
  const today = localDay();
  const todayReading = readings.find((r) => r.entry_date === today);
  const latest = readings[0] ?? null;
  const previousSeven = avg(readings, minusDays(13), minusDays(6));
  const recentSeven = avg(readings, minusDays(6), minusDays(-1));
  const completed = active && latest ?
    (active.direction === 'decrease' ? Number(latest.value) <= Number(active.target_value) : Number(latest.value) >= Number(active.target_value)) : false;
  const progress = active && latest && active.target_value !== active.start_value
    ? Math.max(0, Math.min(100, Math.round(
      100 * ((Number(latest.value) - Number(active.start_value)) / (Number(active.target_value) - Number(active.start_value)))
    ))) : 0;

  const refreshReadings = useCallback(async (metricId: string) => {
    const { data, error: readError } = await supabase.from('goal_measurements')
      .select('id,metric_id,entry_date,value,note').eq('metric_id', metricId)
      .order('entry_date', { ascending: false }).limit(90);
    if (readError) throw readError;
    setReadings((data ?? []) as Reading[]);
  }, []);

  const load = useCallback(async () => {
    if (!goalId) { setError('No goal selected.'); setLoading(false); return; }
    setLoading(true); setError('');
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) throw new Error('Sign in to use your private tracker.');
      const { data: goal, error: goalError } = await supabase.from('goals')
        .select('title').eq('id', goalId).eq('user_id', auth.user.id).single();
      if (goalError || !goal) throw goalError ?? new Error('Goal not found.');
      setTitle(goal.title);
      const shouldDefaultWeight = /\b(weight|weigh|pounds|lbs?|kilograms?|kg)\b|lose.*(lb|pound|weight)/i.test(goal.title);
      const defaultKind: Kind = preferredMetric === 'weight' || shouldDefaultWeight ? 'weight'
        : /\b(save|saving|savings|money|budget|debt|dollars?|fund)\b/i.test(goal.title) ? 'savings'
        : /\b(run|walk|bike|cycling|distance|mile|miles|5k|10k|marathon)\b/i.test(goal.title) ? 'distance'
        : 'count';
      const preset = OPTIONS.find((option) => option.key === defaultKind)!;
      setKind(preset.key); setName(preset.name); setUnit(preset.unit); setDirection(preset.direction);
      const { data: saved, error: metricsError } = await supabase.from('goal_metrics')
        .select('id,goal_id,metric_key,name,unit,direction,start_value,target_value')
        .eq('goal_id', goalId).order('created_at', { ascending: true });
      if (metricsError) throw new Error('Number tracking is not installed yet. Run the included Supabase SQL, then reopen this screen.');
      const list = (saved ?? []) as GoalMetric[];
      setMetrics(list);
      const selected = list.find((m) => m.metric_key === preferredMetric) ??
        list.find((m) => m.metric_key === 'weight' && shouldDefaultWeight) ?? list[0];
      setSelectedId(selected?.id ?? null);
      setNewMetricOpen(list.length === 0);
      if (selected) await refreshReadings(selected.id);
      else setReadings([]);
    } catch (err: any) { setError(err?.message ?? 'Could not open the tracker.'); }
    finally { setLoading(false); }
  }, [goalId, preferredMetric, refreshReadings]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (active) { void refreshReadings(active.id).catch(() => setError('Could not load measurements.')); } }, [active?.id, refreshReadings]);
  useEffect(() => {
    const editing = readings.find((r) => r.entry_date === logDate);
    setLogText(editing ? String(editing.value) : '');
    setLogNote(editing?.note ?? '');
  }, [readings, logDate, selectedId]);

  function selectTemplate(next: Kind) {
    const preset = OPTIONS.find((option) => option.key === next)!;
    setKind(next); setName(preset.name); setUnit(preset.unit); setDirection(preset.direction);
    setStartText(''); setTargetText('');
  }
  const createMetric = async () => {
    if (!goalId || savingMetric) return;
    const start = numeric(startText); const target = numeric(targetText);
    if (start === null || target === null || !Number.isFinite(start) || !Number.isFinite(target) ||
        Math.abs(start) > 1000000000 || Math.abs(target) > 1000000000 ||
        (kind === 'weight' && (start <= 0 || target <= 0))) {
      Alert.alert('Check the numbers', 'Enter a valid starting number and target number.'); return;
    }
    if (start === target || (direction === 'decrease' && target >= start) || (direction === 'increase' && target <= start)) { Alert.alert('Check target direction', 'Aim lower needs a lower target, and aim higher needs a higher target.'); return; }
    if (!name.trim() || !unit.trim()) { Alert.alert('Add a name and unit', 'For example: Books read and books.'); return; }
    if (metrics.some((m) => m.metric_key === kind)) {
      Alert.alert('Tracker already exists', `A ${kind} tracker is already saved for this goal.`); return;
    }
    setSavingMetric(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) throw new Error('Sign in first.');
      const { data, error: saveError } = await supabase.from('goal_metrics').insert({
        user_id: auth.user.id, goal_id: goalId, metric_key: kind,
        name: name.trim(), unit: unit.trim(), direction,
        start_value: start, target_value: target,
      }).select('id,goal_id,metric_key,name,unit,direction,start_value,target_value').single();
      if (saveError || !data) throw saveError ?? new Error('Could not save tracker.');
      const added = data as GoalMetric;
      setMetrics((current) => [...current, added]); setSelectedId(added.id);
      setNewMetricOpen(false); setReadings([]); setLogText(''); setEditTargetOpen(false);
    } catch (err: any) { Alert.alert('Could not save target', err?.message ?? 'Try again.'); }
    finally { setSavingMetric(false); }
  };
  const saveReading = async () => {
    if (!active || !goalId || logging) return;
    const value = numeric(logText);
    if (value === null || Math.abs(value) > 1000000000 || (active.metric_key === 'weight' && value <= 0)) {
      Alert.alert('Check your reading', 'Enter the actual number you want to record.'); return;
    }
    if (!isDay(logDate) || logDate > today || logDate < '2000-01-01') {
      Alert.alert('Check the date', 'Use a real date in YYYY-MM-DD format, no later than today.'); return;
    }
    setLogging(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) throw new Error('Sign in first.');
      const { error: saveError } = await supabase.from('goal_measurements').upsert({
        user_id: auth.user.id, goal_id: goalId, metric_id: active.id,
        entry_date: logDate, value, note: logNote.trim() || null,
      }, { onConflict: 'metric_id,entry_date' });
      if (saveError) throw saveError;
      await refreshReadings(active.id);
      setCoachText(''); // Prior feedback doesn't describe the newly saved reading.
      Alert.alert('Reading saved', `Your ${active.name.toLowerCase()} is recorded privately for ${logDate}.`);
    } catch (err: any) { Alert.alert('Could not save reading', err?.message ?? 'Try again.'); }
    finally { setLogging(false); }
  };
  const reviewWithCoach = async () => {
    if (!active || coachBusy || !goalId) return;
    if (!readings.length) { Alert.alert('Log a reading first', 'Coach can use real progress once you record it.'); return; }
    setCoachBusy(true); setCoachText('');
    try {
      // Only executed after the user approves sharing the selected metric's
      // exact recent readings. Never writes Coach proposals or shares Circle data.
      const selected = readings.slice(0, 21);
      const response = await getGoalCoachResponse({
        goalTitle: title,
        nextMoveTitle: `Review my ${active.name.toLowerCase()} progress`,
        nextMoveMinutes: null,
        nextMoveSteps: [], completedSteps: [], milestones: [],
        progressEntries: selected.map((entry) => ({ entry_type:'result',
          content:`${active.name}: ${labelValue(Number(entry.value),active.unit)} on ${entry.entry_date}`,
          created_at:`${entry.entry_date}T12:00:00` })),
        userMessage: [
          'I explicitly chose to share these number measurements with Coach to ask for useful support.',
          `My chosen target is ${labelValue(Number(active.target_value),active.unit)}.`,
          `I started at ${labelValue(Number(active.start_value),active.unit)} and want to ${active.direction} this number.`,
          'Help me understand the pattern and suggest one realistic next action I can choose to take.',
          'Do not diagnose, shame, promise outcomes, invent readings, or change my goal, Move, schedule, or target.',
          'If this is a body-weight goal, recognize ordinary short-term fluctuation and avoid extreme diets or unsafe targets.',
        ].join(' '),
      });
      setCoachText(response?.message?.trim() || 'Coach could not provide a useful suggestion right now. Your readings remain saved.');
    } catch (error) {
      console.warn('Private number review failed:',error);
      setCoachText('Coach is unavailable right now. Your measurements are saved.');
    } finally { setCoachBusy(false); }
  };
  const askCoachConsent = () => {
    if (!active) return;
    Alert.alert('Review this tracker with Coach?',
      `Send your last ${Math.min(readings.length,21)} ${active.name.toLowerCase()} readings and your chosen target to Coach for a suggestion? This does not share them with Circle or automatically change your Path.`, [
        { text:'Cancel', style:'cancel' },
        { text:'Ask Coach', onPress:() => { void reviewWithCoach(); } },
      ]);
  };
  const updateTarget = async () => {
    if (!active || updatingTarget) return;
    const target = numeric(editTargetText);
    const start = Number(active.start_value);
    if (target === null || Math.abs(target) > 1000000000 ||
      (active.metric_key === 'weight' && target <= 0) ||
      (active.direction === 'decrease' && target >= start) ||
      (active.direction === 'increase' && target <= start)) {
      Alert.alert('Check the target', 'Choose a valid target in the direction you selected.'); return;
    }
    setUpdatingTarget(true);
    try {
      const { error: updateError } = await supabase.from('goal_metrics')
        .update({ target_value:target }).eq('id',active.id);
      if (updateError) throw updateError;
      setMetrics((current) => current.map((m) => m.id === active.id ? { ...m, target_value:target } : m));
      setEditTargetOpen(false); setCoachText('');
    } catch (err:any) { Alert.alert('Could not update target',err?.message ?? 'Try again.'); }
    finally { setUpdatingTarget(false); }
  };
  const showWeight = active?.metric_key === 'weight';

  return (
    <SafeAreaView style={s.page}>
      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
        <Pressable onPress={() => router.back()} accessibilityRole="button" style={s.back}><Text style={s.backText}>← YOUR PATH</Text></Pressable>
        <Text style={s.eyebrow}>GOAL'D IN · YOUR NUMBERS</Text>
        <Text style={s.title}>{title || 'Your number tracker'}</Text>
        <Text style={s.copy}>A real measurement toward a target you chose. No deadline required.</Text>
        {loading ? <ActivityIndicator color={G} style={{ marginTop: 24 }} /> : error ? (
          <View style={s.card}><Text style={s.subhead}>Tracker unavailable</Text><Text style={s.copy}>{error}</Text><Pressable onPress={() => void load()} style={s.outline}><Text style={s.outlineText}>RETRY</Text></Pressable></View>
        ) : <>
          {metrics.length > 0 && <View style={s.metricChips}>
            {metrics.map((metric) => <Pressable key={metric.id} accessibilityRole="button"
              accessibilityState={{ selected: selectedId === metric.id }}
              onPress={() => { setReadings([]); setCoachText(''); setEditTargetOpen(false); setSelectedId(metric.id); setNewMetricOpen(false); setLogDate(today); }}
              style={[s.chip, selectedId === metric.id && s.chipOn]}>
              <Text style={[s.chipText, selectedId === metric.id && s.chipTextOn]}>{metric.name}</Text>
            </Pressable>)}
            {!newMetricOpen && metrics.length < 5 && <Pressable onPress={() => setNewMetricOpen(true)} style={s.chip}><Text style={s.chipText}>+ OTHER NUMBER</Text></Pressable>}
          </View>}
          {newMetricOpen ? (
            <View style={s.card}>
              <Text style={s.subhead}>Set a number target</Text>
              <Text style={s.copy}>What would you like to measure? You choose your own target and whether you're aiming higher or lower.</Text>
              <View style={s.metricChips}>{OPTIONS.map((option) => <Pressable key={option.key}
                onPress={() => selectTemplate(option.key)} accessibilityRole="button"
                style={[s.chip, kind === option.key && s.chipOn]}><Text style={[s.chipText,kind===option.key&&s.chipTextOn]}>{option.label}</Text></Pressable>)}</View>
              {kind === 'custom' && <Field title="What are you tracking?" value={name} onChangeText={setName} placeholder="e.g., Pages written" />}
              <Text style={s.label}>UNIT</Text>
              {kind === 'weight' || kind === 'distance' ? (
                <View style={s.metricChips}>{(kind === 'weight' ? ['lb','kg'] : ['mi','km']).map((u) => <Pressable key={u} onPress={() => setUnit(u)} style={[s.chip, unit === u && s.chipOn]}><Text style={[s.chipText,unit===u&&s.chipTextOn]}>{u}</Text></Pressable>)}</View>
              ) : <TextInput style={s.input} value={unit} onChangeText={setUnit} maxLength={14} placeholder="Units" placeholderTextColor="#867D71" />}
              <View style={s.metricChips}><Pressable onPress={() => setDirection('decrease')} style={[s.chip,direction==='decrease'&&s.chipOn]}><Text style={[s.chipText,direction==='decrease'&&s.chipTextOn]}>Aim lower ↓</Text></Pressable><Pressable onPress={() => setDirection('increase')} style={[s.chip,direction==='increase'&&s.chipOn]}><Text style={[s.chipText,direction==='increase'&&s.chipTextOn]}>Aim higher ↑</Text></Pressable></View>
              <Field title="STARTING NUMBER" value={startText} onChangeText={setStartText} placeholder={kind === 'weight' ? 'e.g., 210' : 'Where are you starting?'} keyboardType="decimal-pad" />
              <Field title="TARGET NUMBER" value={targetText} onChangeText={setTargetText} placeholder={kind === 'weight' ? 'e.g., 185' : 'What number are you aiming for?'} keyboardType="decimal-pad" />
              <Text style={s.hint}>Your starting number and target are yours to set. Health-related targets should be appropriate for your circumstances.</Text>
              <Pressable disabled={savingMetric} style={[s.primary,savingMetric&&s.disabled]} onPress={() => void createMetric()}><Text style={s.primaryText}>{savingMetric ? 'SAVING…' : 'SAVE MY TARGET'}</Text></Pressable>
              {metrics.length > 0 && <Pressable style={s.outline} onPress={() => setNewMetricOpen(false)}><Text style={s.outlineText}>CANCEL</Text></Pressable>}
            </View>
          ) : active ? <>
            <View style={s.card}>
              <Text style={s.eyebrow}>{active.name.toUpperCase()} · YOUR TARGET</Text>
              <View style={s.numbers}>
                <View style={{ flex: 1 }}><Text style={s.miniLabel}>LATEST RECORDED</Text><Text style={s.bigNumber}>{latest ? labelValue(Number(latest.value), active.unit) : '—'}</Text><Text style={s.tiny}>{latest?.entry_date ?? 'No readings recorded yet'}</Text></View>
                <View style={{ alignItems: 'flex-end' }}><Text style={s.miniLabel}>YOUR TARGET</Text><Text style={s.targetNumber}>{labelValue(Number(active.target_value), active.unit)}</Text><Text style={s.tiny}>Start: {labelValue(Number(active.start_value), active.unit)}</Text></View>
              </View>
              <Pressable onPress={() => { setEditTargetText(String(active.target_value)); setEditTargetOpen((v) => !v); }}>
                <Text style={s.link}>{editTargetOpen ? 'CLOSE TARGET EDITOR ↑' : 'ADJUST MY TARGET ↓'}</Text>
              </Pressable>
              {editTargetOpen && <View style={{ gap:8 }}>
                <Field title={`NEW TARGET (${active.unit})`} value={editTargetText} onChangeText={setEditTargetText} placeholder="Enter your updated target" keyboardType="decimal-pad" />
                <Pressable disabled={updatingTarget} style={[s.outline,updatingTarget&&s.disabled]} onPress={() => void updateTarget()}><Text style={s.outlineText}>{updatingTarget ? 'SAVING…' : 'SAVE UPDATED TARGET'}</Text></Pressable>
                <Text style={s.hint}>Your previous readings and original starting number remain unchanged.</Text>
              </View>}
              {latest && <>
                <View style={s.track}><View style={[s.fill, { width: `${progress}%` }]} /></View>
                <Text style={s.hint}>{progress}% of the numeric change from your starting number to your chosen target. This is not overall goal completion.</Text>
              </>}
              {completed ? <Text style={s.celebrate}>Your latest reading meets your chosen number. Review your actual goal outcome whenever you're ready; nothing is completed automatically.</Text> :
                latest ? <Text style={s.copy}>From your starting number: {labelValue(Math.abs(Number(latest.value) - Number(active.start_value)), active.unit)} {Number(latest.value) < Number(active.start_value) ? 'lower' : Number(latest.value) > Number(active.start_value) ? 'higher' : 'unchanged'}.</Text> :
                  <Text style={s.copy}>Record your first real measurement below to see your progress.</Text>}
            </View>
            <View style={s.card}>
              <Text style={s.subhead}>{logDate === today ? `Log today's ${active.name.toLowerCase()}` : `Record ${active.name.toLowerCase()} for ${logDate}`}</Text>
              <Text style={s.copy}>{todayReading && logDate === today ? 'You already recorded today. You can update that same entry.' : 'One real reading per day. It is okay to skip a day.'}</Text>
              <Field title={`YOUR READING (${active.unit})`} value={logText} onChangeText={setLogText} placeholder="Enter your actual number" keyboardType="decimal-pad" />
              <Pressable onPress={() => { if (changeDate) setLogDate(today); setChangeDate((old) => !old); }} style={{ paddingVertical: 5 }}><Text style={s.link}>{changeDate ? 'CLOSE DATE OPTIONS ↑' : 'RECORD AN EARLIER DATE ↓'}</Text></Pressable>
              {changeDate && <Field title="DATE · YYYY-MM-DD" value={logDate} onChangeText={setLogDate} placeholder={today} />}
              <Field title="OPTIONAL PRIVATE NOTE" value={logNote} onChangeText={setLogNote} placeholder="How did it go? (optional)" />
              <Pressable disabled={logging} onPress={() => void saveReading()} style={[s.primary,logging&&s.disabled]}><Text style={s.primaryText}>{logging ? 'SAVING…' : todayReading && logDate===today ? 'UPDATE TODAY’S READING ✓' : 'SAVE READING ✓'}</Text></Pressable>
              <Text style={s.hint}>Private to you. A measurement is not shared with Circle or automatically sent to Coach.</Text>
            </View>
            <View style={s.card}>
              <Text style={s.subhead}>Your Coach is here when you want help</Text>
              <Text style={s.copy}>You don't have to figure out what these numbers mean alone. Ask Coach to review your real readings and suggest a useful next step.</Text>
              <Pressable onPress={askCoachConsent} disabled={coachBusy || readings.length === 0}
                style={[s.outline,(coachBusy || readings.length === 0) && s.disabled]}>
                <Text style={s.outlineText}>{coachBusy ? 'COACH IS REVIEWING…' : 'ASK COACH ABOUT MY PROGRESS'}</Text>
              </Pressable>
              {!!coachText && <View style={s.coachNote}><Text style={s.eyebrow}>COACH'S RESPONSE</Text><Text style={s.copy}>{coachText}</Text></View>}
              {showWeight && <Pressable onPress={() => router.push('/nutrition-plan-v2' as any)} style={s.outline}><Text style={s.outlineText}>OPEN MY MEAL PLAN →</Text></Pressable>}
              <Text style={s.hint}>Coach receives the measurements only after you approve. No automatic changes, completion, or Circle sharing.</Text>
            </View>
            <View style={s.card}>
              <Text style={s.subhead}>Your trend</Text>
              {readings.length >= 2 ? <>
                <Text style={s.spark}>{sparkline(readings)}</Text>
                <Text style={s.hint}>Relative shape of your last {Math.min(14,readings.length)} recorded values, oldest to newest. Exact readings below.</Text>
                {recentSeven !== null && previousSeven !== null ? <>
                  <Text style={s.trend}>Recent 7-day average: {labelValue(recentSeven,active.unit)}</Text>
                  <Text style={s.copy}>Previous 7-day average: {labelValue(previousSeven,active.unit)} · Change: {fmt(Math.abs(recentSeven - previousSeven))}{suffix(active.unit)} {recentSeven > previousSeven ? 'higher' : recentSeven < previousSeven ? 'lower' : 'unchanged'}.</Text>
                </> : <Text style={s.copy}>Keep recording when it works for you. A trend comparison appears when there are at least two measurements in each seven-day period.</Text>}
                {showWeight && <Text style={s.hint}>Daily weight can vary for reasons unrelated to long-term change. Look at the trend, not one day's reading.</Text>}
              </> : <Text style={s.copy}>Your real measurements will appear here. No invented values or predicted dates.</Text>}
              {readings.slice(0,14).map((reading) => <View key={reading.id} style={s.historyRow}><Text style={s.historyDate}>{reading.entry_date}</Text><Text style={s.historyValue}>{labelValue(Number(reading.value),active.unit)}</Text></View>)}
            </View>
          </> : null}
        </>}
      </ScrollView>
    </SafeAreaView>
  );
}
function Field({ title, value, onChangeText, placeholder, keyboardType = 'default' }: {
  title: string; value: string; onChangeText: (v:string)=>void; placeholder: string;
  keyboardType?: 'default' | 'decimal-pad';
}) {
  return <View style={{ marginTop: 6 }}><Text style={s.label}>{title}</Text><TextInput style={s.input} value={value} onChangeText={onChangeText} keyboardType={keyboardType} placeholder={placeholder} placeholderTextColor="#867D71" /></View>;
}
const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: INK },
  scroll: { padding: 20, paddingBottom: 90, gap: 15 },
  back: { alignSelf: 'flex-start', paddingVertical: 8 },
  backText: { color: G, fontSize: 13, fontWeight: '900' },
  eyebrow: { color: G, fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  title: { color: '#F7F2E7', fontSize: 25, fontWeight: '900', lineHeight: 31 },
  copy: { color: SOFT, fontSize: 13, lineHeight: 20 },
  card: { padding: 16, borderRadius: 16, borderWidth: 1, borderColor: FRAME, backgroundColor: '#181611', gap: 12 },
  subhead: { color: '#F7F2E7', fontSize: 17, fontWeight: '900' },
  metricChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderRadius: 10, borderWidth: 1, borderColor: FRAME, paddingVertical: 10, paddingHorizontal: 12, backgroundColor: '#201C14' },
  chipOn: { backgroundColor: G, borderColor: G },
  chipText: { color: '#EED8A8', fontSize: 12, fontWeight: '700' },
  chipTextOn: { color: INK },
  label: { color: '#E0BE75', fontWeight: '900', fontSize: 11, letterSpacing: 0.8, marginBottom: 7 },
  input: { borderRadius: 10, borderWidth: 1, borderColor: '#756040', paddingHorizontal: 14, paddingVertical: 12, color: '#FFF7E5', backgroundColor: '#0E0D0B', fontSize: 17 },
  hint: { color: '#AAA08E', fontSize: 11, lineHeight: 17 },
  primary: { backgroundColor: G, borderRadius: 10, padding: 14, alignItems: 'center', marginTop: 3 },
  disabled: { opacity: 0.55 },
  primaryText: { color: INK, fontWeight: '900', fontSize: 13 },
  outline: { borderColor: '#A17D42', borderWidth: 1, borderRadius: 10, padding: 12, alignItems: 'center' },
  outlineText: { color: G, fontSize: 12, fontWeight: '900' },
  numbers: { flexDirection: 'row', justifyContent: 'space-between', gap: 14, alignItems: 'baseline' },
  miniLabel: { color: '#BDAE91', fontSize: 10, fontWeight: '800' },
  bigNumber: { fontSize: 29, color: '#FFE1A0', fontWeight: '900', marginTop: 5 },
  targetNumber: { fontSize: 20, color: '#F7F2E7', fontWeight: '800', marginTop: 5 },
  tiny: { fontSize: 10, color: '#B2A590', marginTop: 4 },
  track: { height: 7, backgroundColor: '#473C2A', borderRadius: 5, overflow: 'hidden' },
  fill: { height: 7, backgroundColor: G, borderRadius: 5 },
  celebrate: { color: '#FFE2A3', fontWeight: '700', fontSize: 13, lineHeight: 20 },
  link: { color: G, fontSize: 12, fontWeight: '900' },
  spark: { color: G, fontSize: 23, letterSpacing: 1, lineHeight: 31 },
  trend: { color: '#FAE3AE', fontSize: 15, fontWeight: '800' },
  coachNote: { backgroundColor:'#252117',borderRadius:10,padding:12,gap:8 },
  historyRow: { borderTopWidth: 1, borderColor: '#413725', flexDirection: 'row', justifyContent: 'space-between', paddingTop: 10 },
  historyDate: { color: SOFT, fontSize: 12 },
  historyValue: { color: '#FFF4DE', fontSize: 13, fontWeight: '900' },
});
