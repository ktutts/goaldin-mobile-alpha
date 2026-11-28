const fs=require('fs'),assert=require('assert'),cp=require('child_process');
let ts; try { ts=require('typescript'); } catch { ts=require('/opt/nvm/versions/node/v22.16.0/lib/node_modules/typescript'); }
const today=fs.readFileSync('app/today.tsx','utf8');
const lib=fs.readFileSync('lib/freeDailyReport.ts','utf8');
assert(today.includes('GOALDIN_V42_ALL_CHECKINS_COACH'));
assert(lib.includes('GOALDIN_V42_ALL_CHECKINS_COACH'));
for(const [file,source,kind] of [['app/today.tsx',today,ts.ScriptKind.TSX],['lib/freeDailyReport.ts',lib,ts.ScriptKind.TS]]){
 const parsed=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true,kind);
 assert.deepStrictEqual(parsed.parseDiagnostics.map(d=>ts.flattenDiagnosticMessageText(d.messageText,' ')),[],file+' has syntax errors');
}
for(const kind of ['morning','midday','evening']) {
 assert(today.includes(`askCheckinCoach('${kind}', coachNote)`),kind+' Coach request missing');
 assert(today.includes(`checkinCoachCard('${kind}')`),kind+' visible reply panel missing');
 assert(today.includes(`save${kind[0].toUpperCase()+kind.slice(1)}Note(true)`),kind+' Coach button missing');
}
for(const name of ['morning','midday','evening']){
 assert(!today.includes(`disabled={${name}Saving || !!checkinCoachBusy || (!${name}Note.trim()`),name+' button wrongly disabled when report blank');
}
assert(today.includes('OTHER CHECK-INS'));
assert(today.includes('setMiddayOpen(kind === \'midday\')'));
assert(today.includes("composeDailyCoachNote(note, freeDailyReport, 'midday')"));
assert(today.includes("composeDailyCoachNote(eveningNote, freeDailyReport, 'evening')"));
assert(today.includes("energy: capacity ? energyLabels[capacity.level] : null"));
assert(today.includes('completedMovesToday: middayCompletedCount'));
assert(today.includes('activeGoals: candidates'));
assert(today.includes('GOALDIN_V41_EVENING_REPORT'));
// Test real TS helper behavior as CommonJS, including blank opt-in reports.
const code=ts.transpileModule(lib,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
const out={exports:{}};
new Function('module','exports',code)(out,out.exports);
const fn=out.exports.composeDailyCoachNote;
const empty=out.exports.emptyFreeDailyReport();
const morning=fn('',empty,'today'),midday=fn('',empty,'midday'),evening=fn('',empty,'evening');
assert(morning.includes('support better recovery')&&morning.includes('Current Moves today'));
assert(midday.includes('It is midday')&&midday.includes('remainder of today')&&midday.includes('recorded progress'));
assert(evening.includes('recovery tonight')&&evening.includes('tomorrow'));
for(const s of [morning,midday,evening])assert(!s.includes("Today's optional daily report:"),'blank report must not be represented as data');
const withScore=fn('I feel okay',{sleep:'okay',recovery:'ready',recoveryScore:'64'},'midday');
assert(withScore.includes('manually entered, not verified')&&withScore.includes('64 out of 100'));
assert(withScore.includes('I feel okay'));
assert(!lib.includes('supabase.functions.invoke')&&!lib.includes('HealthConnect'));
console.log('V42 PASS: all three coaching paths, no-note requests, privacy prompts, time-aware replies, TS/TSX syntax.');
