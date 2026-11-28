const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),payload=path.join(__dirname,'v49c1-payload'),manifest=JSON.parse(fs.readFileSync(path.join(payload,'manifest.json'),'utf8'));
const hash=b=>crypto.createHash('sha256').update(b.toString('utf8').replace(/\r\n/g,'\n')).digest('hex');
const backup=path.join(root,'backups','v49c1-'+new Date().toISOString().replace(/[:.]/g,'-'));
try{
 const planned=[];
 for(const e of manifest){const dest=path.join(root,e.path),blob=fs.readFileSync(path.join(payload,e.blob));if(hash(blob)!==e.after)throw Error('Patch payload damaged: '+e.path);const prior=fs.existsSync(dest)?fs.readFileSync(dest):null;const h=prior===null?null:hash(prior);if(h===e.after)continue;if(h!==e.before)throw Error('Source mismatch: '+e.path+'; no files modified. Send a fresh source ZIP.');planned.push({e,dest,blob,prior});}
 if(!planned.length){console.log('V49C1 already installed.');process.exit(0);}
 for(const x of planned){if(x.prior!==null){const b=path.join(backup,x.e.path);fs.mkdirSync(path.dirname(b),{recursive:true});fs.writeFileSync(b,x.prior);}}
 fs.mkdirSync(backup,{recursive:true});fs.writeFileSync(path.join(backup,'manifest.json'),JSON.stringify(planned.map(x=>({path:x.e.path,created:x.prior===null})),null,2));
 const attempted=[];
 try{for(const x of planned){attempted.push(x);fs.mkdirSync(path.dirname(x.dest),{recursive:true});fs.writeFileSync(x.dest,x.blob);if(hash(fs.readFileSync(x.dest))!==x.e.after)throw Error('Write verification failed: '+x.e.path);}}
 catch(e){for(const x of attempted.reverse()){if(x.prior===null)fs.rmSync(x.dest,{force:true});else fs.writeFileSync(x.dest,x.prior);}throw e;}
 console.log('V49C1 installed and verified: '+planned.length+' files. Backups: '+backup);
}catch(e){console.error('V49C1 installer: '+e.message);process.exitCode=1;}
