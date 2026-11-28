import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { supabase } from '@/lib/supabase';

type Row = Record<string, any>;
type Story = { id: string; title: string; detail: string; date: string | null; kind: 'milestone' | 'win' | 'goal'; goalId?: string };
const GOLD = '#E8B93A';
const done = (status: unknown) => ['complete', 'completed', 'done', 'achieved'].includes(String(status || '').toLowerCase());
const dateValue = (row: Row, fields: string[]) => {
  for (const field of fields) {
    if (typeof row[field] === 'string' && !Number.isNaN(new Date(row[field]).getTime())) return row[field] as string;
  }
  return null;
};
const displayDate = (date: string | null) => date ? new Date(date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : 'Date not recorded';

export default function MyPath() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [stories, setStories] = useState<Story[]>([]);
  const [activeGoals, setActiveGoals] = useState<Row[]>([]);
  const [totalGoals, setTotalGoals] = useState(0);
  const datedStories = stories.filter(item => !!item.date);
  const earliest = datedStories.length ? datedStories[datedStories.length - 1] : null;
  const latest = datedStories.length ? datedStories[0] : null;
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!user) { setError('Sign in to see your path.'); return; }
      const [g, m, w] = await Promise.all([
        supabase.from('goals').select('*').eq('user_id', user.id),
        supabase.from('milestones').select('*').eq('user_id', user.id),
        supabase.from('wins').select('*').eq('user_id', user.id),
      ]);
      if (g.error || m.error || w.error) throw new Error(g.error?.message || m.error?.message || w.error?.message);
      const goals = (g.data || []) as Row[];
      const milestones = (m.data || []) as Row[];
      const wins = (w.data || []) as Row[];
      const byId = new Map(goals.map(goal => [String(goal.id), goal]));
      setTotalGoals(goals.length);
      setActiveGoals(goals.filter(goal => String(goal.status).toLowerCase() === 'active' && !goal.completed_at && !goal.archived_at));
      const entries: Story[] = [];
      for (const milestone of milestones) {
        if (!done(milestone.status) && !milestone.completed_at) continue;
        const goal = byId.get(String(milestone.goal_id));
        entries.push({ id: `m-${milestone.id}`, title: String(milestone.title || 'Milestone reached'), detail: goal ? `On your path: ${goal.title || goal.name || 'Untitled goal'}` : 'Milestone reached', date: dateValue(milestone, ['completed_at', 'updated_at']), kind: 'milestone', goalId: goal ? String(goal.id) : undefined });
      }
      for (const win of wins) {
        entries.push({ id: `w-${win.id}`, title: String(win.title || win.summary || 'Recorded Win'), detail: 'A moment you chose to record', date: dateValue(win, ['created_at']), kind: 'win' });
      }
      for (const goal of goals) {
        if (!done(goal.status) && !goal.completed_at) continue;
        entries.push({ id: `g-${goal.id}`, title: String(goal.title || goal.name || 'Goal completed'), detail: 'Goal completion recorded', date: dateValue(goal, ['completed_at']), kind: 'goal', goalId: String(goal.id) });
      }
      entries.sort((a, b) => (b.date ? new Date(b.date).getTime() : 0) - (a.date ? new Date(a.date).getTime() : 0));
      setStories(entries);
    } catch (e: any) { setError(e?.message || 'Could not load your path.'); }
    finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  return <View style={s.page}>
    <View style={s.header}><Pressable accessibilityRole="button" onPress={() => router.back()} style={s.back}><Ionicons name="arrow-back" color={GOLD} size={24}/><Text style={s.backText}>YOU</Text></Pressable><Text style={s.brand}>GOAL'D IN</Text></View>
    <ScrollView contentContainerStyle={s.content}>
      <Text style={s.eyebrow}>YOUR LIFE IN MOTION</Text><Text style={s.heading}>MY PATH</Text>
      <Text style={s.sub}>Not just what you planned. What you've actually done, learned, and changed.</Text>
      {loading ? <ActivityIndicator color={GOLD} style={{ marginTop: 35 }}/> : error ? <View style={s.card}><Text style={s.body}>{error}</Text><Pressable onPress={() => void load()}><Text style={s.link}>TRY AGAIN</Text></Pressable></View> : <>
        <View style={s.summary}>
          <Text style={s.eyebrow}>THE PATH YOU'VE JOURNEYED</Text>
          <Text style={s.reflectionTitle}>{earliest && latest && earliest.id !== latest.id ? 'From where you started to where you are.' : 'Your story is still unfolding.'}</Text>
          {earliest && latest && earliest.id !== latest.id ? <>
            <View style={s.moment}>
              <Text style={s.momentLabel}>AN EARLIER RECORDED MOMENT · {displayDate(earliest.date)}</Text>
              <Text style={s.momentTitle}>{earliest.title}</Text>
            </View>
            <View style={s.journeyLine}><Ionicons name="arrow-down" size={19} color={GOLD}/><Text style={s.journeyLineText}>YOUR JOURNEY CONTINUES</Text></View>
            <View style={s.moment}>
              <Text style={s.momentLabel}>A RECENT RECORDED MOMENT · {displayDate(latest.date)}</Text>
              <Text style={s.momentTitle}>{latest.title}</Text>
            </View>
            <Text style={s.body}>These are two moments you recorded along the way. The experiences between them are part of your story, too.</Text>
          </> : <Text style={s.body}>{latest ? `One recorded moment: ${latest.title}. As you record more, you can look back at how your path has unfolded.` : 'Record a Win or reach a milestone to begin seeing the path you have traveled.'}</Text>}
          <View style={s.summaryDivider}/>
          <Text style={s.fine}>{stories.length} recorded milestones, Wins and completed goals · {totalGoals} goals created · {activeGoals.length} active</Text>
        </View>
        <Text style={s.section}>THE MOMENTS THAT MATTER</Text>
        {stories.length === 0 ? <View style={s.card}><Text style={s.cardTitle}>Your story is taking shape.</Text><Text style={s.body}>When you record Wins or complete meaningful milestones, you'll see them here. No progress will be invented.</Text></View> : stories.map(story => <Pressable key={story.id} style={s.card} disabled={!story.goalId} onPress={() => story.goalId && router.push({ pathname: '/goal/[id]', params: { id: story.goalId } })}>
          <View style={s.storyTop}><Ionicons name={story.kind === 'milestone' ? 'flag-outline' : story.kind === 'win' ? 'trophy-outline' : 'checkmark-circle-outline'} size={21} color={GOLD}/><Text style={s.kind}>{story.kind.toUpperCase()}</Text><Text style={s.date}>{displayDate(story.date)}</Text></View>
          <Text style={s.cardTitle}>{story.title}</Text><Text style={s.body}>{story.detail}</Text>
          {story.goalId ? <Text style={s.link}>VIEW GOAL  →</Text> : null}
        </Pressable>)}
        <Text style={s.section}>STILL IN MOTION</Text>
        {activeGoals.length === 0 ? <Text style={s.body}>No active goals right now. Your past achievements remain part of your story.</Text> : activeGoals.map(goal => <Pressable key={String(goal.id)} style={s.card} onPress={() => router.push({ pathname: '/goal/[id]', params: { id: String(goal.id) } })}><Text style={s.cardTitle}>{String(goal.title || goal.name || 'Your goal')}</Text><Text style={s.body}>An ongoing path. Open it to see your next move.</Text><Text style={s.link}>OPEN PATH  →</Text></Pressable>)}
        <Text style={s.fine}>This first version reflects saved records. Measured changes, before-and-after comparisons, and Coach reflections will come when their source data is verified.</Text>
      </>}
    </ScrollView>
  </View>;
}
const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#050505' }, header: { paddingTop: 52, paddingHorizontal: 22, paddingBottom: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  back: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 8 }, backText: { color: GOLD, fontWeight: '800', letterSpacing: 1.5 }, brand: { color: GOLD, fontSize: 12, fontWeight: '900', letterSpacing: 2 },
  content: { paddingHorizontal: 22, paddingTop: 26, paddingBottom: 90 }, eyebrow: { color: GOLD, fontSize: 12, letterSpacing: 2, fontWeight: '800' }, heading: { color: '#F5F1E9', fontSize: 43, fontWeight: '900', marginTop: 10 }, sub: { color: '#B7B3AC', fontSize: 16, lineHeight: 24, marginTop: 10, marginBottom: 24 },
  reflectionTitle: { color: '#F5F1E9', fontSize: 24, lineHeight: 31, fontWeight: '800', marginTop: 13, marginBottom: 16 },
  moment: { backgroundColor: '#242017', borderRadius: 13, padding: 15 },
  momentLabel: { color: GOLD, fontSize: 10, fontWeight: '800', letterSpacing: 1.1, lineHeight: 16 },
  momentTitle: { color: '#F5F1E9', fontSize: 17, fontWeight: '700', marginTop: 7, lineHeight: 24 },
  journeyLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 13, gap: 9 },
  journeyLineText: { color: '#A8A095', fontSize: 10, letterSpacing: 1.2, fontWeight: '800' },
  summaryDivider: { height: 1, backgroundColor: '#514126', marginTop: 20 },
  summary: { backgroundColor: '#19150D', borderColor: '#6B5325', borderWidth: 1, borderRadius: 20, padding: 22, marginBottom: 26 }, big: { color: '#F5F1E9', fontSize: 50, fontWeight: '900', marginTop: 12 }, body: { color: '#B7B3AC', fontSize: 14, lineHeight: 21, marginTop: 8 }, fine: { color: '#8E8B85', fontSize: 12, lineHeight: 19, marginTop: 15 }, section: { color: GOLD, fontSize: 13, fontWeight: '900', letterSpacing: 1.5, marginTop: 12, marginBottom: 14 }, card: { backgroundColor: '#111111', borderColor: '#292723', borderWidth: 1, borderRadius: 17, padding: 19, marginBottom: 13 }, storyTop: { flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 10 }, kind: { color: GOLD, fontSize: 11, fontWeight: '900', letterSpacing: 1 }, date: { color: '#8E8B85', fontSize: 11, marginLeft: 'auto' }, cardTitle: { color: '#F5F1E9', fontSize: 19, fontWeight: '800' }, link: { color: GOLD, fontSize: 12, fontWeight: '900', marginTop: 16, letterSpacing: 1 },
});
