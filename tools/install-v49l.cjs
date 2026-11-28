const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),payload=path.join(__dirname,'v49l-payload');
const rows=JSON.parse(fs.readFileSync(path.join(payload,'manifest.json'),'utf8'));
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const current=p=>fs.existsSync(p)?hash(fs.readFileSync(p)):null;
for(const row of rows){const dest=path.join(root,row.path);if(![row.before,row.after].includes(current(dest)))throw Error('Source differs; nothing installed: '+row.path);if(current(path.join(payload,row.payload))!==row.after)throw Error('Payload damaged: '+row.path);}
if(current(path.join(root,'app/today.tsx'))!=='c915d85c6ffd9192f63719d32118ddabdf4ae2cf871692315efde9982003eed7')throw Error('Install verified V49K first; nothing installed.');
const backup=path.join(root,'backups','v49l-'+new Date().toISOString().replace(/[:.]/g,'-'));const changed=[];
try{for(const row of rows){const dest=path.join(root,row.path);if(current(dest)===row.after)continue;const existed=fs.existsSync(dest);if(existed){const save=path.join(backup,row.path);fs.mkdirSync(path.dirname(save),{recursive:true});fs.copyFileSync(dest,save);}changed.push({dest,existed,row});fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(path.join(payload,row.payload),dest);if(current(dest)!==row.after)throw Error('Verification failed: '+row.path);}}catch(e){for(const {dest,existed,row} of changed.reverse()){if(existed)fs.copyFileSync(path.join(backup,row.path),dest);else fs.rmSync(dest,{force:true});}throw e;}
console.log(`V49L installed and verified: ${rows.length} files (${changed.length} changed). Backups: ${backup}`);
