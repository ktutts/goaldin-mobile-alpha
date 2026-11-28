// GOAL'D IN V27 surgical integrations; no blind overwrite of modern local screens.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),dry=process.argv.includes('--dry-run');
function patch(rel,fn){
 const file=path.join(root,rel);const old=fs.readFileSync(file,'utf8');const result=fn(old);
 if(result===old){console.log(`${rel}: already installed`);return;}
 if(dry){console.log(`${rel}: dry run OK`);return;}
 const backup=file+'.v27.bak'; if(!fs.existsSync(backup))fs.writeFileSync(backup,old);
 fs.writeFileSync(file,result);console.log(`${rel}: patched; backup ${path.basename(backup)}`);
}
function exactlyOnce(hay,needle,where){assert.equal(hay.split(needle).length-1,1,`Expected one ${where}; your file differs. STOP and merge manually.`);}
patch('app/_layout.tsx',s=>{
 if(s.includes('<LegalAcceptanceGate />'))return s;
 const importAnchor="import { supabase } from '@/lib/supabase';";
 exactlyOnce(s,importAnchor,'Supabase layout import');
 s=s.replace(importAnchor,importAnchor+"\nimport { LegalAcceptanceGate } from '@/components/legal/LegalAcceptanceGate';");
 const anchor=`      ) : null}\n    </View>\n  );`;
 exactlyOnce(s,anchor,'root View after opening cinematic');
 return s.replace(anchor,`      ) : null}\n      <LegalAcceptanceGate />\n    </View>\n  );`);
});
patch('app/you.tsx',s=>{
 if(s.includes('GOALDIN_V27_PROFILE_LINK'))return s;
 const anchor='<Text style={s.brand}>YOU</Text>';
 exactlyOnce(s,anchor,'YOU top brand header');
 s=s.replace(anchor,anchor+`\n          {/* GOALDIN_V27_PROFILE_LINK: voluntary membership preview, never a checkout */}\n          <Pressable accessibilityRole="button" accessibilityLabel="Explore GOAL'D IN Free and Plus"\n            onPress={() => router.push('/plus-preview' as any)}\n            style={{borderWidth:1,borderColor:'#A5813B',borderRadius:18,paddingHorizontal:9,paddingVertical:6}}><Text style={{color:G,fontWeight:'900',fontSize:10}}>♛ PLUS</Text></Pressable>`);
 const acct='<Text style={s.cap}>ACCOUNT</Text>';
 exactlyOnce(s,acct,'YOU Settings account heading');
 s=s.replace(acct,acct+`\n            <Pressable style={s.secondary} onPress={() => { setMenu(false); router.push('/plus-preview' as any); }}><Text style={s.secondaryText}>GOAL'D IN FREE / PLUS</Text></Pressable>\n            <Pressable style={s.secondary} onPress={() => { setMenu(false); router.push('/legal/terms' as any); }}><Text style={s.secondaryText}>TERMS OF SERVICE</Text></Pressable>\n            <Pressable style={s.secondary} onPress={() => { setMenu(false); router.push('/legal/privacy' as any); }}><Text style={s.secondaryText}>PRIVACY POLICY</Text></Pressable>`);
 return s;
});
