// Source-matched V46F installer. Text payloads and .bak files are not TypeScript inputs.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=process.cwd(),payload=path.join(__dirname,'v46f-payload');
const manifest=JSON.parse(fs.readFileSync(path.join(payload,'manifest.json'),'utf8'));
const hash=f=>crypto.createHash('sha256').update(fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n')).digest('hex');
const files=manifest.map(m=>({...m,dest:path.join(root,m.file),src:path.join(payload,m.payload),backup:path.join(root,'backups','v46f-original',m.file+'.bak')}));
try{
 for(const f of files)if(hash(f.src)!==f.replacement)throw Error('Damaged replacement: '+f.file);
 if(files.every(f=>hash(f.dest)===f.replacement)){console.log('V46F already installed.');process.exit(0);}
 for(const f of files){if(hash(f.dest)!==f.original)throw Error('Installed source differs from V46E: '+f.file);if(fs.existsSync(f.backup))throw Error('Backup already exists: '+f.backup);}
}catch(e){console.error('V46F STOP: '+e.message+'; no app files changed.');process.exit(1);}
const cueDir=path.join(root,'assets','sounds','goaldin-cues'),cueFile=path.join(cueDir,'starter-sequence.wav');
let cue;try{if(fs.existsSync(cueFile))throw Error('Starter asset already exists; verify before overwriting');cue=require('./v46f-payload/make-starter.cjs').buildStarter(cueDir);}catch(e){console.error('V46F STOP: '+e.message+'; no app files changed.');process.exit(1);}
const backed=[];let cueWritten=false;try{
 for(const f of files){fs.mkdirSync(path.dirname(f.backup),{recursive:true});fs.copyFileSync(f.dest,f.backup,fs.constants.COPYFILE_EXCL);backed.push(f);}
 fs.writeFileSync(cueFile,cue,{flag:'wx'});cueWritten=true;
 for(const f of files){fs.copyFileSync(f.src,f.dest);if(hash(f.dest)!==f.replacement)throw Error('Write verification failed: '+f.file);}
 console.log('V46F installed. Original V46E files preserved as .bak under backups/v46f-original.');
}catch(e){if(cueWritten)fs.rmSync(cueFile,{force:true});for(const f of backed)fs.copyFileSync(f.backup,f.dest);console.error('V46F failed; originals restored: '+e.message);process.exitCode=1;}
