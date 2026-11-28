const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=process.cwd(),payload=path.join(__dirname,'v47e-payload');
const manifest=JSON.parse(fs.readFileSync(path.join(payload,'manifest.json'),'utf8'));
const hash=b=>crypto.createHash('sha256').update(b.toString('utf8').replace(/\r\n/g,'\n')).digest('hex');
const stop=m=>{throw Error('V47E STOP: '+m+'; no application files changed during preflight.');};
const planned=[];
for(const e of manifest){const file=path.join(root,e.path),data=fs.readFileSync(path.join(payload,e.payload));if(hash(data)!==e.after)stop('Invalid payload '+e.path);const before=fs.existsSync(file)?fs.readFileSync(file):null;const h=before?hash(before):null;if(h===e.after)continue;if(h!==e.before)stop('Source differs: '+e.path);planned.push({file,before,data,relative:e.path});}
const backup=path.join(root,'backups','v47e-'+Date.now());
for(const e of planned){if(!e.before)continue;const file=path.join(backup,e.relative+'.bak');fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,e.before);}
const written=[];try{for(const e of planned){fs.mkdirSync(path.dirname(e.file),{recursive:true});written.push(e);fs.writeFileSync(e.file,e.data);}}catch(err){for(const e of written.reverse()){if(e.before)fs.writeFileSync(e.file,e.before);else fs.rmSync(e.file,{force:true});}throw err;}
console.log(`V47E installed: ${planned.length} file(s) updated. Backups are .bak files; no backup TSX is compiled.`);console.log('Native health permission changes require a new testing build. Run tests and TypeScript first.');
