// Full source replacements built from the user's exact V45 snapshot; no JSX matching.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=process.cwd(), payload=path.join(__dirname,'v46b-replacements');
const manifest=JSON.parse(fs.readFileSync(path.join(payload,'manifest.json'),'utf8'));
const hash=f=>crypto.createHash('sha256').update(fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n')).digest('hex');
const files=manifest.map(m=>({...m,dest:path.join(root,m.file),src:path.join(payload,m.file),backup:path.join(root,'backups','v46b-original',m.file)}));
try{
 for(const f of files){if(hash(f.src)!==f.replacement)throw Error('Damaged replacement: '+f.file);}
 if(files.every(f=>hash(f.dest)===f.replacement)){console.log('V46B already installed.');process.exit(0);}
 for(const f of files){if(hash(f.dest)!==f.original)throw Error('Installed source differs from uploaded snapshot: '+f.file);if(fs.existsSync(f.backup))throw Error('Backup already exists: '+f.backup);}
}catch(e){console.error('V46B STOP: '+e.message+'; no app files changed.');process.exit(1);}
const backed=[];try{
 for(const f of files){fs.mkdirSync(path.dirname(f.backup),{recursive:true});fs.copyFileSync(f.dest,f.backup,fs.constants.COPYFILE_EXCL);backed.push(f);}
 for(const f of files){fs.copyFileSync(f.src,f.dest);if(hash(f.dest)!==f.replacement)throw Error('Write verification failed: '+f.file);}
 console.log('V46B installed: 3 full replacement files. Originals in backups/v46b-original.');
}catch(e){for(const f of backed)fs.copyFileSync(f.backup,f.dest);console.error('V46B failed; originals restored: '+e.message);process.exitCode=1;}
