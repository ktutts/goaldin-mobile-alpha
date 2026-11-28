const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),ts=require('typescript'),cp=require('node:child_process');
const root=process.cwd(),payload=path.join(__dirname,'v47c-payload');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const manifest=JSON.parse(fs.readFileSync(path.join(payload,'manifest.json'),'utf8'));
const fail=m=>{throw Error('V47C STOP: '+m+'; no source files changed during preflight.');};
const changes=[];
for(const entry of manifest){const file=path.join(root,entry.file),replacement=fs.readFileSync(path.join(payload,entry.payload));if(!fs.existsSync(file))fail('Missing '+entry.file+'; install V47AB first');const original=fs.readFileSync(file);const normalized=b=>sha(Buffer.from(b.toString('utf8').replace(/\r\n/g,'\n')));if(normalized(original)===normalized(replacement))continue;if(normalized(original)!==entry.original)fail('Unexpected source: '+entry.file+' (please send current source)');if(normalized(replacement)!==entry.replacement)fail('Damaged payload '+entry.payload);if(/\.tsx?$/.test(file)){const parsed=ts.createSourceFile(file,replacement.toString('utf8'),ts.ScriptTarget.Latest,true);if(parsed.parseDiagnostics.length)fail('Invalid syntax '+entry.file);}if(file.endsWith('.html')){const html=replacement.toString('utf8'),script=html.match(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/i);if(!script)fail('Missing browser script');new (require('node:vm').Script)(script[1]);}changes.push({file,entry,original,replacement});}
const pkg=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));if(!pkg.dependencies?.['expo-speech'])fail('expo-speech missing; native build may need update');
const backup=path.join(root,'backups','v47c-'+Date.now());
for(const e of changes){const dest=path.join(backup,e.entry.file+'.txt');fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,e.original);}
const written=[];try{for(const e of changes){written.push(e);fs.writeFileSync(e.file,e.replacement);console.log('Installed '+e.entry.file);}}catch(error){for(const e of written)fs.writeFileSync(e.file,e.original);throw error;}
console.log('V47C installed; source backups are .txt. Run tests and full TypeScript check.');
