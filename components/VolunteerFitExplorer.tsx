import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { CoachDiscovery, DiscoveryExperience } from '@/lib/discoveryCoach';
import { askVolunteerFitCoach } from '@/lib/volunteerFitCoach';
import {
  DEFAULT_VOLUNTEER_PREFERENCES, justServeBrowseUrl, suggestVolunteerPaths,
  volunteerDiscoveryPlan, volunteerFitReason,
  type VolunteerPreferences, type VolunteerPath, type VolunteerPathId,
} from '@/lib/volunteerFit';

const GOLD = '#E8B93A';
const TEXT = '#F2ECE0';
const motivationChoices = [
  ['open', 'Open to ideas'], ['people', 'Help people'], ['skills', 'Use my skills'], ['new', 'Try something new'],
] as const;
const scheduleChoices = [
  ['open', 'Not sure'], ['once', 'One time'], ['flexible', 'Flexible'], ['regular', 'Ongoing'],
] as const;
const settingChoices = [['either', 'Either'], ['local', 'Nearby'], ['remote', 'From home']] as const;
const companyChoices = [['either', 'Either'], ['solo', 'On my own'], ['circle', 'With others']] as const;

type Props = {
  startOpen?: boolean;
  goalBusy?: boolean;
  onMakeGoal: (discovery: CoachDiscovery, experience: DiscoveryExperience) => void;
};

export default function VolunteerFitExplorer({ startOpen = false, goalBusy = false, onMakeGoal }: Props) {
  const [open, setOpen] = useState(startOpen);
  const [preferences, setPreferences] = useState<VolunteerPreferences>(DEFAULT_VOLUNTEER_PREFERENCES);
  const [place, setPlace] = useState('');
  const [selectedId, setSelectedId] = useState<VolunteerPathId | null>(null);
  const [coachBusy, setCoachBusy] = useState(false);
  const [coachReply, setCoachReply] = useState<{ guidance: string; nextStep: string; question: string } | null>(null);
  const [coachError, setCoachError] = useState('');
  const matches = useMemo(() => suggestVolunteerPaths(preferences, 3), [preferences]);
  const selected = matches.find(item => item.id === selectedId) ?? null;
  useEffect(() => { if (startOpen) setOpen(true); }, [startOpen]);

  function choose<K extends keyof VolunteerPreferences>(key: K, value: VolunteerPreferences[K]) {
    setPreferences(p => ({ ...p, [key]: value }));
    setSelectedId(null); setCoachReply(null); setCoachError('');
  }
  function select(path: VolunteerPath) {
    setSelectedId(path.id); setCoachReply(null); setCoachError('');
  }
  async function openDirectory() {
    try { await Linking.openURL(justServeBrowseUrl(preferences.setting === 'remote' ? '' : place)); }
    catch { Alert.alert('Could not open JustServe', 'Visit justserve.org and search by city or ZIP.'); }
  }
  async function askCoach() {
    if (!selected || coachBusy) return;
    setCoachBusy(true); setCoachError(''); setCoachReply(null);
    try { setCoachReply(await askVolunteerFitCoach(selected, preferences)); }
    catch (error: any) { setCoachError(error?.message || 'Coach is unavailable. You can still explore JustServe.'); }
    finally { setCoachBusy(false); }
  }
  function makeGoal() {
    if (!selected || goalBusy) return;
    const { discovery, experience } = volunteerDiscoveryPlan(selected);
    // An explicit tap is required: never commit a goal or register for service automatically.
    onMakeGoal(discovery as CoachDiscovery, experience as DiscoveryExperience);
  }
  function chips<K extends keyof VolunteerPreferences>(
    key: K, choices: ReadonlyArray<readonly [VolunteerPreferences[K], string]>,
  ) {
    return <View style={s.chips}>{choices.map(([value, label]) => (
      <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: preferences[key] === value }}
        onPress={() => choose(key, value)} style={[s.chip, preferences[key] === value && s.chipActive]}>
        <Text style={[s.chipText, preferences[key] === value && s.chipActiveText]}>{label}</Text>
      </Pressable>
    ))}</View>;
  }

  return (
    <View style={s.panel}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(x => !x)} style={s.header}>
        <View style={{ flex: 1 }}>
          <Text style={s.eyebrow}>DISCOVERY · GIVE BACK</Text>
          <Text style={s.heading}>Find a way to help that fits.</Text>
          <Text style={s.muted}>Compare ways to volunteer, then check real projects on JustServe.</Text>
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} color={GOLD} size={21}/>
      </Pressable>
      {open && <View style={s.content}>
        <Text style={s.note}>A few choices help Coach narrow the possibilities. Skip anything you're unsure about.</Text>
        <Text style={s.prompt}>What appeals to you?</Text>
        {chips('motivation', motivationChoices)}
        <Text style={s.prompt}>What kind of commitment works?</Text>
        {chips('schedule', scheduleChoices)}
        <Text style={s.prompt}>Where would you prefer to help?</Text>
        {chips('setting', settingChoices)}
        <Text style={s.prompt}>By yourself or with someone?</Text>
        {chips('company', companyChoices)}
        <Text style={s.section}>THREE WAYS TO START</Text>
        <Text style={s.note}>These are types of service, not currently available projects, confirmed schedules or eligibility decisions.</Text>
        {matches.map((path, index) => <View key={path.id} style={[s.match, selectedId === path.id && s.matchSelected]}>
          <Pressable accessibilityRole="button" accessibilityState={{ selected: selectedId === path.id }} onPress={() => select(path)}>
            <Text style={s.matchTitle}>{index + 1}. {path.title}  {selectedId === path.id ? '✓' : '⌄'}</Text>
            <Text style={s.matchDesc}>{path.description}</Text>
            <Text style={s.fitLabel}>WHY CONSIDER IT</Text>
            <Text style={s.matchDesc}>{volunteerFitReason(path, preferences)}</Text>
            <Text style={s.fitLabel}>BEFORE COMMITTING</Text>
            <Text style={s.check}>{path.checks}</Text>
          </Pressable>
          {selectedId === path.id && <View style={s.selectedActions}>
            <Pressable accessibilityRole="button" disabled={coachBusy} onPress={() => void askCoach()} style={s.secondary}>
              {coachBusy ? <ActivityIndicator size="small" color={GOLD}/> : <Ionicons name="sparkles-outline" color={GOLD} size={16}/>}
              <Text style={s.secondaryText}>{coachBusy ? 'COACH IS COMPARING...' : 'ASK COACH WHY THIS FITS'}</Text>
            </Pressable>
            {!!coachReply && <View style={s.coachPanel}>
              <Text style={s.coachHeading}>YOUR COACH</Text>
              <Text style={s.matchDesc}>{coachReply.guidance}</Text>
              {!!coachReply.nextStep && <Text style={s.matchDesc}>Next: {coachReply.nextStep}</Text>}
              {!!coachReply.question && <Text style={s.muted}>{coachReply.question}</Text>}
            </View>}
            {!!coachError && <Text style={s.error}>{coachError}</Text>}
            <Pressable accessibilityRole="button" disabled={goalBusy} onPress={makeGoal} style={s.secondary}>
              <Ionicons name="flag-outline" color={GOLD} size={16}/>
              <Text style={s.secondaryText}>{goalBusy ? 'SAVING YOUR PATH...' : 'MAKE EXPLORING THIS A GOAL'}</Text>
            </Pressable>
            <Text style={s.note}>Making this a goal does not sign you up or claim you've volunteered.
              {preferences.company === 'circle' ? ' Later, you can privately invite chosen Circle members from the Path; nothing is shared now.' : ''}</Text>
          </View>}
        </View>)}
        <Text style={s.section}>SEE REAL OPPORTUNITIES</Text>
        <TextInput value={place} onChangeText={setPlace} maxLength={80} autoCapitalize="words"
          placeholder="City or ZIP (optional)" placeholderTextColor="#8E867A" style={s.field}
          accessibilityLabel="City or ZIP for JustServe search"/>
        <Text style={s.note}>Your location isn't guessed, saved, or sent to Coach. If entered, it's included only when you open JustServe for nearby opportunities.
          {preferences.setting === 'remote' ? ' Choose “Volunteer Remotely” on JustServe to browse remote projects.' : ''}</Text>
        <Pressable accessibilityRole="button" onPress={() => void openDirectory()} style={s.primary}>
          <Text style={s.primaryText}>SEARCH JUSTSERVE FOR REAL PROJECTS  ↗</Text>
        </Pressable>
        <Text style={s.attribution}>JustServe is an external volunteer directory. GOAL'D IN is not affiliated with JustServe and does not verify or reserve listings. Check all details with the organizer.</Text>
      </View>}
    </View>
  );
}

const s = StyleSheet.create({
  panel: { backgroundColor: '#15120E', borderWidth: 1, borderColor: '#957133', borderRadius: 19, marginTop: 20, overflow: 'hidden' },
  header: { flexDirection: 'row', gap: 14, alignItems: 'center', padding: 17 },
  eyebrow: { color: GOLD, fontSize: 10, fontWeight: '900', letterSpacing: 1.2, marginBottom: 5 },
  heading: { color: TEXT, fontSize: 18, fontWeight: '900', lineHeight: 23, marginBottom: 4 },
  muted: { color: '#BBB0A0', fontSize: 12, lineHeight: 18, marginTop: 3 },
  content: { paddingHorizontal: 16, paddingBottom: 18, gap: 7 },
  prompt: { fontSize: 13, color: TEXT, fontWeight: '800', marginTop: 9 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 3 },
  chip: { borderWidth: 1, borderColor: '#625437', borderRadius: 30, paddingHorizontal: 11, paddingVertical: 9 },
  chipActive: { borderColor: GOLD, backgroundColor: '#E8B93A' },
  chipText: { color: '#DDCFB0', fontSize: 11, fontWeight: '800' },
  chipActiveText: { color: '#120E08' },
  section: { fontSize: 11, color: GOLD, fontWeight: '900', letterSpacing: 1.1, marginTop: 15 },
  note: { fontSize: 11, lineHeight: 16, color: '#ACA293' },
  match: { borderWidth: 1, borderColor: '#5D5037', backgroundColor: '#0E0E0E', borderRadius: 14, padding: 13, marginTop: 8 },
  matchSelected: { borderColor: GOLD },
  matchTitle: { fontSize: 15, fontWeight: '900', color: TEXT, marginBottom: 7 },
  matchDesc: { fontSize: 13, color: '#E4DDD0', lineHeight: 19, marginTop: 3 },
  fitLabel: { fontSize: 9, color: GOLD, fontWeight: '900', marginTop: 10 },
  check: { color: '#ACA293', fontSize: 11, lineHeight: 16, marginTop: 2 },
  selectedActions: { borderTopWidth: 1, borderTopColor: '#544629', marginTop: 11, paddingTop: 10, gap: 8 },
  secondary: { borderWidth: 1, borderColor: '#A47F3D', borderRadius: 10, padding: 11, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  secondaryText: { color: GOLD, fontWeight: '900', fontSize: 11 },
  coachPanel: { backgroundColor: '#201A0E', padding: 12, borderRadius: 10, gap: 5 },
  coachHeading: { color: GOLD, fontSize: 11, fontWeight: '900' },
  field: { borderWidth: 1, borderColor: '#6D5832', borderRadius: 11, padding: 12, fontSize: 14, color: TEXT, marginTop: 3 },
  primary: { backgroundColor: GOLD, borderRadius: 11, padding: 15, marginTop: 5, alignItems: 'center' },
  primaryText: { color: '#0D0A05', fontWeight: '900', fontSize: 11, textAlign: 'center' },
  attribution: { color: '#9E9687', fontSize: 10, lineHeight: 15, marginTop: 6 },
  error: { color: '#F7B5A0', fontSize: 12, lineHeight: 17 },
});
