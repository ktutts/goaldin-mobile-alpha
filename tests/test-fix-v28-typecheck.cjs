const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),cp=require('node:child_process');
const src=path.join(__dirname,'../scripts/fix-v28-typecheck.cjs');
const cases=[
 '{"extends":"expo/tsconfig.base","compilerOptions":{"strict":true}}',
 '{\n// Expo\n"extends":"expo/tsconfig.base",\n"exclude": ["node_modules",],\n}',
 '{"compilerOptions":{}, "exclude":["node_modules","supabase/functions"]}',
];
for(const sample of cases){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'goaldin-tsfix-'));
 try{
  fs.mkdirSync(path.join(root,'scripts'),{recursive:true});fs.copyFileSync(src,path.join(root,'scripts/fix-v28-typecheck.cjs'));
  fs.writeFileSync(path.join(root,'package.json'),'{}');fs.writeFileSync(path.join(root,'tsconfig.json'),sample);
  fs.mkdirSync(path.join(root,'supabase/plus-access'),{recursive:true});fs.writeFileSync(path.join(root,'supabase/plus-access/index.ts'),'Deno.serve(()=>{})');
  const env={...process.env,NODE_PATH:require('node:path').dirname(require.resolve('typescript'))};
  const cmd=()=>cp.execFileSync(process.execPath,[path.join(root,'scripts/fix-v28-typecheck.cjs')],{encoding:'utf8',env});
  cmd();const once=fs.readFileSync(path.join(root,'tsconfig.json'),'utf8');
  cmd();assert.equal(fs.readFileSync(path.join(root,'tsconfig.json'),'utf8'),once,'must be idempotent');
  assert(fs.existsSync(path.join(root,'supabase/functions/plus-access/index.ts')));
  assert(fs.existsSync(path.join(root,'tsconfig.json.v28-tsfix.bak')));
  const ts=require('typescript'),json=ts.parseConfigFileTextToJson('tsconfig.json',once);
  assert(!json.error);assert(json.config.exclude.includes('supabase/functions'));assert(json.config.exclude.includes('supabase/plus-access'));
 }finally{fs.rmSync(root,{recursive:true,force:true})}
}
console.log('V28 TS repair PASS: JSONC preservation, safe path copy, existing exclusions, idempotence.');
