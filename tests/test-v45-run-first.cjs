// Verify the V45 workout path and relay updates; no live port 8787 needed.
const fs=require('fs'),assert=require('assert');
const ts=require('typescript');
const app=fs.readFileSync('app/goal/milestone/[milestoneId].tsx','utf8');
const relay=fs.readFileSync('tv-preview/local-relay.mjs','utf8');
const html=fs.readFileSync('tv-preview/index.html','utf8');
for(const s of [app,relay,html])assert(s.includes('GOALDIN_V45_RUN_LAUNCH_TIMER'));
for(const snip of ['launchFiveKRun()','finishFiveKStopwatch()','GO TO CHECKLIST ↓','CHECKLIST · OPTIONAL ↓',
  'START RUN · 5-SECOND COUNTDOWN','saveConfirmed5KResult()','didRunFull5K',
  'elapsedSeconds:currentElapsed','remainingSeconds:currentRemaining',
  "mode:runningRun||d.stopwatchFinishedSeconds!==null?'stopwatch':'countdown'",
  'const fiveKRunMove','!fiveKRunMove && nextMove'])assert(app.includes(snip),snip);
assert(app.includes("AsyncStorage.setItem('goaldin-5k-stopwatch-"));
assert(app.includes('session:ActivitySession') || app.includes('const session:ActivitySession'));
assert(!app.includes('timer:{running:d.endAt!==null,endAt:d.endAt'));
assert(relay.includes("const mode=t.mode==='stopwatch'?'stopwatch':'countdown'"));
assert(relay.includes("mode==='stopwatch'||endAt!==null"));
assert(html.includes("t.mode==='stopwatch'"));
assert(html.includes('t.elapsedSeconds+ageMs/1000'));
assert(html.includes('goaldin-crown.png'));
const parsed=ts.createSourceFile('milestone.tsx',app,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
assert.strictEqual(parsed.parseDiagnostics.length,0,'TSX parsing failed: '+parsed.parseDiagnostics.map(d=>d.messageText).join('; '));
const cp=require('child_process');
const result=cp.spawnSync(process.execPath,['--check','tv-preview/local-relay.mjs'],{encoding:'utf8'});
assert.strictEqual(result.status,0,'relay JS syntax: '+result.stderr);
console.log('V45 PASS: stopwatch, consented finish, launch priority, live display time, branded TV, syntax.');
