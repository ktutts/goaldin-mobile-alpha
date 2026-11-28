const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const ts=require('typescript');
const file=path.resolve(__dirname,'../lib/plus/revenuecatClient.tsx');
const source=fs.readFileSync(file,'utf8');
const ast=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
assert.equal(ast.parseDiagnostics.length,0, 'Bridge must parse as TypeScript/TSX');
assert.match(source,/process\.env\.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY/);
assert.match(source,/Purchases\.configure\(\{ apiKey: iosKey, appUserID: nextId \}\)/);
assert.match(source,/Purchases\.configure\(\{ apiKey: androidKey, appUserID: nextId \}\)/);
assert.doesNotMatch(source,/purchasePackage\(|purchaseProduct\(|purchaseStoreProduct\(/);
const compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
const flush=async()=>{for(let i=0;i<8;i++)await new Promise(r=>setImmediate(r));};
async function scenario(os, ios, android, expectedKey){
 const calls=[],effects=[];let listener;
 const purchases={
  configure:(arg)=>{calls.push(['configure',arg]);},
  getCustomerInfo:async()=>{calls.push(['customerInfo']);return {};},
  logIn:async(id)=>{calls.push(['logIn',id]);return {};},
  logOut:async()=>{calls.push(['logOut']);return {};},
 };
 const auth={getUser:async()=>({data:{user:{id:'test-user-123'}},error:null}),
  onAuthStateChange:(cb)=>{listener=cb;return {data:{subscription:{unsubscribe:()=>{}}}};}};
 const module={exports:{}};
 const context={module,exports:module.exports,require:(id)=>{
  if(id==='react')return {useEffect:(fn)=>effects.push(fn)};
  if(id==='react-native')return {Platform:{OS:os}};
  if(id==='react-native-purchases')return {__esModule:true,default:purchases};
  if(id==='@/lib/supabase')return {supabase:{auth}};
  throw new Error('Unexpected dependency: '+id);
 },setTimeout:(fn)=>fn(),console,process:{env:{EXPO_PUBLIC_REVENUECAT_IOS_API_KEY:ios,EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY:android}}};
 vm.runInNewContext(compiled,context,{filename:'revenuecatClient.tsx'});
 module.exports.RevenueCatIdentityBridge(); assert.equal(effects.length,1);
 const cleanup=effects[0]();await flush();
 const configs=calls.filter(x=>x[0]==='configure');
 assert.equal(configs.length,expectedKey?1:0,os+' config count');
 if(expectedKey){assert.equal(configs[0][1].apiKey,expectedKey);assert.equal(configs[0][1].appUserID,'test-user-123');}
 if(listener && expectedKey){
  listener('SIGNED_IN',{user:{id:'second-user'}});await flush();
  assert(calls.some(c=>c[0]==='logIn'&&c[1]==='second-user'));
  listener('SIGNED_OUT',{user:null});await flush();
  assert(calls.some(c=>c[0]==='logOut'));
 }
 cleanup();await flush();
}
(async()=>{
 await scenario('ios','appl_ios_test','goog_android_test','appl_ios_test');
 await scenario('android','appl_ios_test','goog_android_test','goog_android_test');
 await scenario('web','appl_ios_test','goog_android_test',null);
 await scenario('ios','','goog_android_test',null);
 console.log('V30 PASS: iOS public key, Android unchanged, web guard, signed-in identity sync, sign-out, TS syntax, no checkout.');
})().catch(e=>{console.error(e);process.exitCode=1;});
