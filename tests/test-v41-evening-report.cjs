const fs=require('fs'), assert=require('assert'),ts=require('typescript');
const today=fs.readFileSync('app/today.tsx','utf8'),lib=fs.readFileSync('lib/freeDailyReport.ts','utf8');
assert(today.includes('GOALDIN_V41_EVENING_REPORT'));
assert(lib.includes('GOALDIN_V41_EVENING_REPORT'));
for(const snippet of [
 "composeDailyCoachNote(eveningNote, freeDailyReport, 'evening')",
 "composeDailyCoachNote(!cloudReflection.error",
 "await AsyncStorage.setItem(freeDailyReportStorageKey(user.id, localDayKey()), JSON.stringify(freeDailyReport))",
 "if (askCoach && coachNote) await askCheckinCoach('evening', coachNote);",
 "disabled={eveningSaving || !!checkinCoachBusy || (!eveningNote.trim() && !hasFreeDailyReport(freeDailyReport))}",
 "onOpenWearable={() => { setEveningOpen(false); router.push('/health-data'); }}",
 "Your optional sleep/recovery report stays on this device until you tap Ask Coach.",
 "askCheckinCoach('morning', coachNote)","askCheckinCoach('midday', coachNote)",
]) assert(today.includes(snippet),snippet);
assert(lib.includes("moment: 'today' | 'evening' = 'today'"));
assert(lib.includes('recovery tonight'));
assert(!today.includes("if (askCoach && note) await askCheckinCoach('evening', note)"));
for(const [file,code,kind] of [
 ['app/today.tsx',today,ts.ScriptKind.TSX],
 ['lib/freeDailyReport.ts',lib,ts.ScriptKind.TS],
]){
  const result=ts.createSourceFile(file,code,ts.ScriptTarget.Latest,true,kind);
  assert.strictEqual(result.parseDiagnostics.length,0,file+' syntax '+result.parseDiagnostics.map(x=>x.messageText).join('; '));
}
console.log('V41.1 PASS: all check-in times share FREE report, evening privacy and Coach context preserved, TS syntax valid.');
