// GOAL'D IN V43. Source-matched, all-files preflight + backup installer.
const fs=require('fs'), path=require('path');
const marker='GOALDIN_V43_PLUS_WEARABLE';
const edits=JSON.parse(fs.readFileSync(path.join(__dirname,'v43-edits.json'),'utf8'));
const replacements=[
 ['lib/plus/wearableCoachBridge.ts','tools/v43-files/lib/plus/wearableCoachBridge.ts.txt'],
 ['components/plus/WearableCoachPicker.tsx','tools/v43-files/components/plus/WearableCoachPicker.tsx.txt'],
];
function replaceExactly(s,before,after,desc){let i=s.indexOf(before);if(i<0||s.indexOf(before,i+before.length)>=0)throw Error('V43 STOP: unmatched '+desc+'; no changes made.');return s.slice(0,i)+after+s.slice(i+before.length)}
function run(){
 const files=Object.keys(edits);
 const contents={};for(const f of files){if(!fs.existsSync(f))throw Error('V43 STOP: missing '+f);contents[f]=fs.readFileSync(f,'utf8');}
 const existing=files.map(f=>contents[f].includes(marker));
 if(existing.every(Boolean)&&replacements.every(([f])=>fs.existsSync(f)&&fs.readFileSync(f,'utf8').includes(marker))){console.log('V43 already installed.');return;}
 if(existing.some(Boolean)||replacements.some(([f])=>fs.existsSync(f)))throw Error('V43 STOP: partial installation or new-file collision; no changes made.');
 if(!contents['app/today.tsx'].includes('GOALDIN_V42_ALL_CHECKINS_COACH'))throw Error('V43 STOP: install V42 first.');
 for(const f of ['app/health-data.android.tsx','app/health-data.ios.tsx']){
  if(!contents[f].includes('GOALDIN_V40_DISCOVERY_PACE')||!contents[f].includes('YOUR ENERGY TODAY'))throw Error('V43 STOP: install V40 energy correction first: '+f);
 }
 const updated={};
 for(const f of files){let s=contents[f];for(const [i,x] of edits[f].entries())s=replaceExactly(s,x.before,x.after,`${f} #${i+1}`);updated[f]=s;}
 // Insert just after each FREE Daily Report in morning, midday, evening.
 const t='app/today.tsx';
 let count=0;
 updated[t]=updated[t].replace(/(<FreeDailyReportFields\b[\s\S]*?\/>)/g,(whole)=>{count++;return whole+'\n              {wearableCoachSelection}';});
 if(count!==3)throw Error('V43 STOP: expected exactly three FREE reports in TODAY; found '+count);
 for(const f of files)if(fs.existsSync(f+'.before-v43-plus-wearable.bak'))throw Error('V43 STOP: existing backup for '+f);
 // New files must be present inside expanded archive; verify before changing app.
 for(const [f,staged] of replacements)if(!fs.existsSync(staged)||!fs.readFileSync(staged,'utf8').includes(marker))throw Error('V43 STOP: missing packaged '+staged);
 // Write backups first, with rollback on any write failure.
 const created=[];try{
   for(const f of files){fs.copyFileSync(f,f+'.before-v43-plus-wearable.bak');created.push(f+'.before-v43-plus-wearable.bak');}
   for(const f of files){fs.writeFileSync(f,updated[f]);}
   for(const [f,staged] of replacements){fs.mkdirSync(path.dirname(f),{recursive:true});fs.copyFileSync(staged,f);created.push(f);}
 }catch(e){for(const f of files)fs.writeFileSync(f,contents[f]);for(const f of created)try{fs.unlinkSync(f)}catch{};throw e}
 console.log('V43 READY: verified PLUS wearable readings selected on device; TODAY Coach gets them only on Ask Coach.');
 console.log('WHOOP direct OAuth not included. No new native packages, SQL, or auto-sharing.');
}
try{run()}catch(e){console.error(e.message||e);process.exitCode=1}
