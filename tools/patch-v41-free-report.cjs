/* V41 — source-conscious, additive patch for FREE daily reporting on TODAY.
   No change to existing Coach API, billing, health permissions, or goal data.
   Refuses unexpected screens rather than guessing. */
const fs = require('fs');
const path = require('path');
const todayFile = 'app/today.tsx';
const marker = 'GOALDIN_V41_FREE_DAILY_REPORT';
const componentSource = path.join(__dirname, '../components/reporting/FreeDailyReportFields.tsx');
const libSource = path.join(__dirname, '../lib/freeDailyReport.ts');
function requireOne(str, oldText, newText, label) {
  const start = str.indexOf(oldText);
  if (start < 0 || str.indexOf(oldText, start + oldText.length) >= 0)
    throw new Error('V41 STOP: could not find exactly one ' + label + '. No app code changed.');
  return str.slice(0,start)+newText+str.slice(start+oldText.length);
}
function install(){
  if(!fs.existsSync(todayFile)) throw new Error('V41 STOP: run from the GOAL\'D IN project root.');
  const before = fs.readFileSync(todayFile,'utf8');
  if(before.includes(marker)){console.log('V41 already installed — no changes.');return;}
  const checks = [
    "const [morningNote, setMorningNote] = useState('');",
    "const previousMorning = await AsyncStorage.getItem(`goaldin-morning-${user.id}-${dateKey}`).catch(() => null);",
    "const visibleNotes: Record<CheckinKind, string> = {",
    "const note = morningNote.trim();",
    "const note = middayNote.trim();",
    "if (askCoach && note) await askCheckinCoach('morning', note);",
    "if (askCoach && note) await askCheckinCoach('midday', note);",
    "const currentNote = kind === 'morning' ? morningNote : kind === 'midday' ? middayNote : eveningNote;",
    "{checkinPacePicker}",
    "<Text style={n.middayWriteTitle}>WHAT HAVE YOU DONE SO FAR?</Text>",
    "{checkinCoachCard('morning')}",
    "{checkinCoachCard('midday')}",
    "const checkinPacePicker = (",
  ];
  for(const c of checks) if(!before.includes(c))throw new Error('V41 STOP: unrecognized TODAY screen shape near '+c.slice(0,64)+'. No app code changed.');
  let out = before;
  out=requireOne(out,"import { supabase } from '@/lib/supabase';",
    "import { supabase } from '@/lib/supabase';\n// GOALDIN_V41_FREE_DAILY_REPORT — voluntary, self-reported context\nimport FreeDailyReportFields from '@/components/reporting/FreeDailyReportFields';\nimport { emptyFreeDailyReport, hasFreeDailyReport, isValidRecoveryScore, parseFreeDailyReport, composeDailyCoachNote, freeDailyReportStorageKey, type FreeDailyReport } from '@/lib/freeDailyReport';",
    'imports');
  out=requireOne(out,"  const [morningNote, setMorningNote] = useState('');",
    "  const [morningNote, setMorningNote] = useState('');\n  const [freeDailyReport, setFreeDailyReport] = useState<FreeDailyReport>(emptyFreeDailyReport());",
    'report state');
  out=requireOne(out,
    "         const previousMorning = await AsyncStorage.getItem(`goaldin-morning-${user.id}-${dateKey}`).catch(() => null);",
    "         const rawFreeReport = await AsyncStorage.getItem(freeDailyReportStorageKey(user.id, dateKey)).catch(() => null);\n         const savedFreeReport = parseFreeDailyReport(rawFreeReport);\n         setFreeDailyReport(savedFreeReport);\n         const previousMorning = await AsyncStorage.getItem(`goaldin-morning-${user.id}-${dateKey}`).catch(() => null);",
    'daily report loading');
  out=requireOne(out,
    "            morning: previousMorning ?? '', midday: priorMiddayNote ?? '',",
    "            morning: composeDailyCoachNote(previousMorning ?? '', savedFreeReport),\n            midday: composeDailyCoachNote(priorMiddayNote ?? '', savedFreeReport),",
    'cached coaching matching');
  // local-only and voluntary; prevent malformed scores from leaking to a request.
  out=requireOne(out,
    "      const note = morningNote.trim();\n      const key = `goaldin-morning-${user.id}-${localDayKey()}`;",
    "      const note = morningNote.trim();\n      if (!isValidRecoveryScore(freeDailyReport.recoveryScore)) { Alert.alert('Check recovery score', 'Use a number from 0 to 100, or leave it blank.'); return; }\n      await AsyncStorage.setItem(freeDailyReportStorageKey(user.id, localDayKey()), JSON.stringify(freeDailyReport));\n      const coachNote = composeDailyCoachNote(note, freeDailyReport);\n      const key = `goaldin-morning-${user.id}-${localDayKey()}`;",
    'morning save');
  out=requireOne(out,
    "      setMorningSaved(!!note);\n      if (askCoach && note) await askCheckinCoach('morning', note);",
    "      setMorningSaved(!!note || hasFreeDailyReport(freeDailyReport));\n      if (askCoach && coachNote) await askCheckinCoach('morning', coachNote);",
    'morning coaching request');
  out=requireOne(out,
    "      const note = middayNote.trim();\n      if (note) await AsyncStorage.setItem(key, note);",
    "      const note = middayNote.trim();\n      if (!isValidRecoveryScore(freeDailyReport.recoveryScore)) { Alert.alert('Check recovery score', 'Use a number from 0 to 100, or leave it blank.'); return; }\n      await AsyncStorage.setItem(freeDailyReportStorageKey(user.id, localDayKey()), JSON.stringify(freeDailyReport));\n      const coachNote = composeDailyCoachNote(note, freeDailyReport);\n      if (note) await AsyncStorage.setItem(key, note);",
    'midday save');
  out=requireOne(out,
    "      setMiddaySaved(!!note);\n      if (askCoach && note) await askCheckinCoach('midday', note);",
    "      setMiddaySaved(!!note || hasFreeDailyReport(freeDailyReport));\n      if (askCoach && coachNote) await askCheckinCoach('midday', coachNote);",
    'midday coaching request');
  out=requireOne(out,
    "    const currentNote = kind === 'morning' ? morningNote : kind === 'midday' ? middayNote : eveningNote;",
    "    const currentNote = kind === 'morning' ? composeDailyCoachNote(morningNote, freeDailyReport)\n      : kind === 'midday' ? composeDailyCoachNote(middayNote, freeDailyReport) : eveningNote;",
    'checkin follow-up context');
  const component = `\n              <FreeDailyReportFields value={freeDailyReport}\n                onChange={report => { setFreeDailyReport(report); setMorningSaved(false); setMiddaySaved(false); clearCheckinCoach('morning'); clearCheckinCoach('midday'); }}\n                onOpenWearable={() => { setMorningOpen(false); router.push('/health-data'); }} />`;
  out=requireOne(out,
    "              {checkinPacePicker}\n              <Text style={{ color: GOLD_BRIGHT, fontWeight: '900', fontSize: 11, letterSpacing: 0.7, marginTop: 17 }}>WHAT'S ON YOUR MIND TODAY?</Text>",
    "              {checkinPacePicker}"+component+"\n              <Text style={{ color: GOLD_BRIGHT, fontWeight: '900', fontSize: 11, letterSpacing: 0.7, marginTop: 17 }}>WHAT'S ON YOUR MIND TODAY?</Text>",
    'morning report display');
  out=requireOne(out,
    "            <Text style={n.middayWriteTitle}>WHAT HAVE YOU DONE SO FAR?</Text>",
    "            <FreeDailyReportFields value={freeDailyReport}\n              onChange={report => { setFreeDailyReport(report); setMorningSaved(false); setMiddaySaved(false); clearCheckinCoach('morning'); clearCheckinCoach('midday'); }}\n              onOpenWearable={() => { setMiddayOpen(false); router.push('/health-data'); }} />\n            <Text style={n.middayWriteTitle}>WHAT HAVE YOU DONE SO FAR?</Text>",
    'midday report display');
  out=requireOne(out,
    "disabled={morningSaving || !!checkinCoachBusy || !morningNote.trim()}",
    "disabled={morningSaving || !!checkinCoachBusy || (!morningNote.trim() && !hasFreeDailyReport(freeDailyReport))}",
    'morning Ask Coach availability');
  out=requireOne(out,
    "style={[n.checkinPrimaryButton, !morningNote.trim() && {opacity:0.5}]}>",
    "style={[n.checkinPrimaryButton, !morningNote.trim() && !hasFreeDailyReport(freeDailyReport) && {opacity:0.5}]}>",
    'morning Ask Coach style');
  out=requireOne(out,
    "disabled={middaySaving || !!checkinCoachBusy || !middayNote.trim()}",
    "disabled={middaySaving || !!checkinCoachBusy || (!middayNote.trim() && !hasFreeDailyReport(freeDailyReport))}",
    'midday Ask Coach availability');
  out=requireOne(out,
    "style={[n.checkinPrimaryButton, !middayNote.trim() && {opacity:0.5}]}>",
    "style={[n.checkinPrimaryButton, !middayNote.trim() && !hasFreeDailyReport(freeDailyReport) && {opacity:0.5}]}>",
    'midday Ask Coach style');
  out=requireOne(out,
    "<Text style={n.middayPrivacy}>Private on this device unless you choose Ask Coach. Never shared with Circle.</Text>",
    "<Text style={n.middayPrivacy}>Your self-reported sleep and recovery stay on this device until you choose Ask Coach. Coach can suggest recovery habits and how to approach your goals today. Nothing changes automatically. Never shared with Circle.</Text>",
    'morning privacy description');
  out=requireOne(out,
    "<Text style={n.middayPrivacy}>Your check-in is saved on this device. Asking Coach sends only this update, your follow-up conversation, and relevant active Path details. Never shared with Circle. Your Path stays unchanged unless you approve a change.</Text>",
    "<Text style={n.middayPrivacy}>Your daily report and note stay on this device until you choose Ask Coach. That sends the report, your message, relevant active Path details and energy choice for suggestions about recovery and today's goals. Nothing changes automatically; never shared with Circle.</Text>",
    'midday privacy description');
  if (!fs.existsSync(componentSource) || !fs.existsSync(libSource))
    throw new Error('V41 STOP: patch library/component files missing; extract ZIP first.');
  // Files are not installed until ALL screen checks succeed. Back up first.
  const backup = todayFile+'.before-v41-free-report.bak';
  if(fs.existsSync(backup))throw new Error('V41 STOP: previous backup already exists; avoid overwriting it.');
  fs.mkdirSync('components/reporting',{recursive:true});fs.mkdirSync('lib',{recursive:true});
  const files = [[libSource,'lib/freeDailyReport.ts'],[componentSource,'components/reporting/FreeDailyReportFields.tsx']];
  for(const [,target] of files)if(fs.existsSync(target) && fs.readFileSync(target,'utf8')!==fs.readFileSync(files.find(x=>x[1]===target)[0],'utf8'))
    throw new Error('V41 STOP: existing '+target+' differs; no app code changed.');
  fs.copyFileSync(todayFile, backup);
  fs.writeFileSync(todayFile, out);
  for(const [source,target] of files)fs.copyFileSync(source,target);
  console.log('V41 INSTALLED: FREE report on TODAY morning/midday; only explicit Ask Coach transmits report.');
  console.log('No new dependencies, no SQL, no RevenueCat/billing changes.');
}
try {install();}catch(e){console.error(e.message);process.exitCode=1;}
