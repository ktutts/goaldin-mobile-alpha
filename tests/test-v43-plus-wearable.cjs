const fs=require('fs'),assert=require('assert');
let ts;try{ts=require('typescript')}catch{ts=require('/opt/nvm/versions/node/v22.16.0/lib/node_modules/typescript')}
const files=['app/today.tsx','app/health-data.android.tsx','app/health-data.ios.tsx','lib/plus/wearableCoachBridge.ts','components/plus/WearableCoachPicker.tsx'];
for(const f of files){const s=fs.readFileSync(f,'utf8');assert(s.includes('GOALDIN_V43_PLUS_WEARABLE'),f+' missing V43');
 const sf=ts.createSourceFile(f,s,ts.ScriptTarget.Latest,true,f.endsWith('tsx')?ts.ScriptKind.TSX:ts.ScriptKind.TS);
 assert.strictEqual(sf.parseDiagnostics.length,0,f+' syntax: '+sf.parseDiagnostics.map(x=>x.messageText).join('; '));}
const today=fs.readFileSync('app/today.tsx','utf8');
const picker=fs.readFileSync('components/plus/WearableCoachPicker.tsx','utf8');
const bridge=fs.readFileSync('lib/plus/wearableCoachBridge.ts','utf8');
assert.strictEqual((today.match(/\{wearableCoachSelection\}/g)||[]).length,3);
assert(today.includes("if (!plus.active) throw new Error('PLUS could not be verified. No wearable readings were sent.')"));
assert(today.includes("note: requestNote"));
assert(today.includes('clearWearableCoach(); setWearablePending(null)'));
assert(today.includes('JSON.stringify({ note: note.trim(), result: response, turns })'));
assert(!today.includes('JSON.stringify({ note: requestNote'));
assert(picker.includes('getVerifiedPlusStatus')&&picker.includes('accessibilityRole="checkbox"'));
assert(picker.includes('Apple Health or Health Connect'));
assert(picker.includes('Apple Health or Health Connect'));
assert(bridge.includes('15 * 60 * 1000')&&bridge.includes('let pending: PendingWearableCoach | null = null;'));
assert(!bridge.includes('AsyncStorage')&&!bridge.includes('supabase.functions.invoke'));
assert(today.includes("https://pubmed.ncbi.nlm.nih.gov/26891166/"));
console.log('V43 PASS: 5 TS/TSX files parse; PLUS checks, 3 check-ins, explicit share, ephemeral context, no raw-reading cache.');
