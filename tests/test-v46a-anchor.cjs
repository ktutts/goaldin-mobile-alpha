const assert=require('node:assert/strict'),ts=require('typescript');
const {guardSuggestedTimer}=require('../tools/v46a-suggested-timer.cjs');
const button='<Pressable style={s.timerToggle}><Text>{x ? "START" : "SET SUGGESTED TIMER"}</Text></Pressable>';
for(const fixture of ['{old && '+button+'}','{(newCondition || other) &&\n'+button+'}','{ok ? '+button+' : null}',button]){
 const source='const C=()=> <View>'+fixture+'</View>;';
 const output=guardSuggestedTimer(source,ts);
 assert(output.includes('!fiveKRunMove ? '+button+' : null)'));
 assert.equal(ts.createSourceFile('test.tsx',output,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX).parseDiagnostics.length,0);
}
assert.throws(()=>guardSuggestedTimer('const C=()=> <View/>;',ts),/found 0/);
assert.throws(()=>guardSuggestedTimer('const C=()=> <View>'+button+button+'</View>;',ts),/found 2/);
console.log('V46A anchor PASS: condition variations, direct JSX, syntax, missing and ambiguous buttons.');
