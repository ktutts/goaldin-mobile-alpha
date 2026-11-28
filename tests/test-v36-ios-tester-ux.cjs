// Regression probes for the specific 2026-11-23 TestFlight feedback.
const fs=require('node:fs');const assert=require('node:assert/strict');
const read=f=>fs.readFileSync(f,'utf8');
const goal=read('app/goal-it.tsx');const discovery=read('app/discover.tsx');
const circle=read('app/circle.tsx');const social=read('components/SocialCircle.tsx');
assert.match(goal,/useSpeechRecognitionEvent\('error'/);
assert.match(goal,/LISTENING… TAP TO STOP/);
assert.match(goal,/Could not start voice input/);
assert.match(discovery,/returnFromDiscovery/);
assert.match(discovery,/setShowDirections\(true\)/);
assert.match(discovery,/<SafeAreaView style=\{s\.page\} edges=\{\['top'\]\}>/);
assert.doesNotMatch(discovery,/router\.back\(\)/);
assert.match(discovery,/directionKey: \{[^\n]*width: 82/);
assert.match(circle,/iosSafeInsets\.top \+ 12/);
assert.match(circle,/addInnerOpen[^\n]*onRequestClose/);
assert.match(social,/<KeyboardAvoidingView behavior=\{Platform\.OS === 'ios'/);
assert.match(social,/onRequestClose=\{\(\) => Keyboard\.dismiss\(\)\}/);
assert.match(social,/DONE TYPING/);
assert.match(social,/supabase\.rpc\('send_note'/);
console.log('V36 PASS: voice-state feedback, safe-area Inner 5 & Discovery, predictable Discovery back, legible categories, push keyboard/explicit send, privacy and RPC preserved.');
const ts=require('typescript');let count=0;
for (const f of ['app/goal-it.tsx','app/discover.tsx','app/circle.tsx','components/SocialCircle.tsx']){
 const txt=read(f);const sf=ts.createSourceFile(f,txt,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 if(sf.parseDiagnostics.length){for(const d of sf.parseDiagnostics)console.error(f,ts.flattenDiagnosticMessageText(d.messageText,'\n'));count+=sf.parseDiagnostics.length;}
}
assert.equal(count,0,'TSX syntax should be clean');
console.log('V36 PASS: four edited TSX files parse without syntax errors.');
