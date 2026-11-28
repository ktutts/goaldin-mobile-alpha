/* GOAL'D IN V41.1 — keep one FREE daily report usable at night.
 * Requires V41, preserves evening reflection sync and explicit Coach permission.
 * Preflight both files, then make backups before writing. */
const fs=require('fs');
const TODAY='app/today.tsx';
const LIB='lib/freeDailyReport.ts';
const MARK='GOALDIN_V41_EVENING_REPORT';
function replaceOnce(source,before,after,label){
  const start=source.indexOf(before);
  if(start===-1 || source.indexOf(before,start+before.length)!==-1)
    throw new Error('V41.1 STOP: unrecognized '+label+'. No app files changed.');
  return source.slice(0,start)+after+source.slice(start+before.length);
}
function main(){
  if(!fs.existsSync(TODAY)||!fs.existsSync(LIB))throw new Error('V41.1 STOP: run in project root with V41 installed.');
  const originalToday=fs.readFileSync(TODAY,'utf8');
  const originalLib=fs.readFileSync(LIB,'utf8');
  if(originalToday.includes(MARK)&&originalLib.includes(MARK)) {
    console.log('V41.1 already installed — no changes.');return;
  }
  if(originalToday.includes(MARK)||originalLib.includes(MARK))
    throw new Error('V41.1 STOP: partial installation detected; no files changed.');
  if(!originalToday.includes('GOALDIN_V41_FREE_DAILY_REPORT') ||
    !originalToday.includes("const saveEveningNote = async (askCoach = false)") ||
    !originalLib.includes('export function composeDailyCoachNote('))
    throw new Error('V41.1 STOP: install V41 first. No app files changed.');
  const bToday=TODAY+'.before-v41-evening-report.bak';
  const bLib=LIB+'.before-v41-evening-report.bak';
  if(fs.existsSync(bToday)||fs.existsSync(bLib))
    throw new Error('V41.1 STOP: backup already exists; do not overwrite it.');
  let t=originalToday, l=originalLib;
  t=replaceOnce(t,
    "// GOALDIN_V41_FREE_DAILY_REPORT — voluntary, self-reported context",
    "// GOALDIN_V41_FREE_DAILY_REPORT — voluntary, self-reported context\n// GOALDIN_V41_EVENING_REPORT — available at night without an extra check-in",
    'V41 imports marker');
  t=replaceOnce(t,
    "            evening: !cloudReflection.error && cloudReflection.data\n              ? (cloudReflection.data.note ?? '') : (reflection ?? ''),",
    "            evening: composeDailyCoachNote(!cloudReflection.error && cloudReflection.data\n              ? (cloudReflection.data.note ?? '') : (reflection ?? ''), savedFreeReport, 'evening'),",
    'evening Coach cache');
  t=replaceOnce(t,
    "      const note = eveningNote.trim();\n      await AsyncStorage.setItem(`goaldin-evening-${user.id}-${localDayKey()}`, note);",
    "      const note = eveningNote.trim();\n      if (!isValidRecoveryScore(freeDailyReport.recoveryScore)) {\n        Alert.alert('Check recovery score', 'Use a number from 0 to 100, or leave it blank.');\n        return;\n      }\n      await AsyncStorage.setItem(freeDailyReportStorageKey(user.id, localDayKey()), JSON.stringify(freeDailyReport));\n      const coachNote = composeDailyCoachNote(note, freeDailyReport, 'evening');\n      await AsyncStorage.setItem(`goaldin-evening-${user.id}-${localDayKey()}`, note);",
    'evening report save');
  t=replaceOnce(t,
    "      if (askCoach && note) await askCheckinCoach('evening', note);",
    "      if (askCoach && coachNote) await askCheckinCoach('evening', coachNote);",
    'evening explicit Ask Coach request');
  t=replaceOnce(t,
    "      : kind === 'midday' ? composeDailyCoachNote(middayNote, freeDailyReport) : eveningNote;",
    "      : kind === 'midday' ? composeDailyCoachNote(middayNote, freeDailyReport)\n      : composeDailyCoachNote(eveningNote, freeDailyReport, 'evening');",
    'evening follow-up context');
  t=replaceOnce(t,
    "              <TextInput value={eveningNote} onChangeText={value => { setEveningNote(value);",
    "              <FreeDailyReportFields value={freeDailyReport}\n                onChange={report => {\n                  setFreeDailyReport(report);\n                  setMorningSaved(false); setMiddaySaved(false); setEveningSaved(false);\n                  clearCheckinCoach('morning'); clearCheckinCoach('midday'); clearCheckinCoach('evening');\n                }}\n                onOpenWearable={() => { setEveningOpen(false); router.push('/health-data'); }} />\n              <TextInput value={eveningNote} onChangeText={value => { setEveningNote(value);",
    'evening report field display');
  t=replaceOnce(t,
    "disabled={eveningSaving || !!checkinCoachBusy || !eveningNote.trim()}",
    "disabled={eveningSaving || !!checkinCoachBusy || (!eveningNote.trim() && !hasFreeDailyReport(freeDailyReport))}",
    'evening report-only Coach button');
  t=replaceOnce(t,
    "marginTop: 8, opacity: eveningNote.trim() ? 1 : 0.5 }}>",
    "marginTop: 8, opacity: (eveningNote.trim() || hasFreeDailyReport(freeDailyReport)) ? 1 : 0.5 }}>",
    'evening Coach button visual state');
  t=replaceOnce(t,
    "Asking Coach shares this reflection with your private Coach for this reply. Your separate checkbox above controls permission to use account-backed reflections in future coaching.",
    "Your optional sleep/recovery report stays on this device until you tap Ask Coach. Your written evening reflection may sync to your account; the checkbox above controls its use for future coaching. Coach does not change your goals automatically.",
    'evening privacy explanation');
  l=replaceOnce(l,
    " * Private, self-reported daily context. No automatic wearable reads.",
    " * GOALDIN_V41_EVENING_REPORT — private, self-reported daily context.\n * No automatic wearable reads.",
    'daily report library marker');
  l=replaceOnce(l,
    "export function composeDailyCoachNote(note: string, report: FreeDailyReport): string {",
    "export function composeDailyCoachNote(note: string, report: FreeDailyReport, moment: 'today' | 'evening' = 'today'): string {",
    'daily coach note signature');
  l=replaceOnce(l,
    "  return [personal, `Today's optional daily report: ${reportText}.`,\n    'Please suggest one practical way I could support better recovery and one realistic way to make the most of the energy I have for my existing goals or Current Moves today. Give me options; do not change my schedule, workouts, or goals automatically. Do not treat a wearable score as a medical diagnosis.']",
    "  const request = moment === 'evening'\n    ? 'Please suggest one practical thing to support my recovery tonight and one realistic way to approach my goals or Current Moves tomorrow. Ask before changing plans, and do not treat wearable scores as a medical diagnosis.'\n    : 'Please suggest one practical way I could support better recovery and one realistic way to make the most of the energy I have for my existing goals or Current Moves today. Give me options; do not change my schedule, workouts, or goals automatically. Do not treat a wearable score as a medical diagnosis.';\n  return [personal, `Today's optional daily report: ${reportText}.`, request]",
    'evening-oriented Coach request');
  // Validate the transformed text before filesystem writes.
  for(const expected of ["composeDailyCoachNote(eveningNote, freeDailyReport, 'evening')",
    "if (askCoach && coachNote) await askCheckinCoach('evening', coachNote);",
    "onOpenWearable={() => { setEveningOpen(false); router.push('/health-data'); }}"]) {
    if(!t.includes(expected))throw new Error('V41.1 STOP: failed final check '+expected);
  }
  fs.copyFileSync(TODAY,bToday);
  fs.copyFileSync(LIB,bLib);
  try{
    fs.writeFileSync(TODAY,t);fs.writeFileSync(LIB,l);
  }catch(e){
    // Restore the working sources on unexpected disk errors.
    fs.writeFileSync(TODAY,originalToday);fs.writeFileSync(LIB,originalLib);
    throw e;
  }
  console.log('V41.1 INSTALLED: FREE Daily Report available in evening; report-only Ask Coach supported.');
  console.log('Recovery advice is tonight/tomorrow-aware. No automatic wearable sharing or changes to goals.');
}
try{main();}catch(e){console.error(e.message);process.exitCode=1;}
