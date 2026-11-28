// V42 safe, source-matched patch. Targeted changes only.
const fs=require('fs');
const MARK='GOALDIN_V42_ALL_CHECKINS_COACH';
const edits=JSON.parse(fs.readFileSync(require('path').join(__dirname,'v42-checkin-edits.json'),'utf8'));
const tFile='app/today.tsx',lFile='lib/freeDailyReport.ts';
function run(){
 if(!fs.existsSync(tFile)||!fs.existsSync(lFile))throw Error('V42 STOP: run from GOAL\'D IN project root with V41 installed.');
 let today=fs.readFileSync(tFile,'utf8'),lib=fs.readFileSync(lFile,'utf8');
 if(today.includes(MARK)&&lib.includes(MARK)){console.log('V42 already installed — no changes.');return;}
 if(today.includes(MARK)||lib.includes(MARK))throw Error('V42 STOP: partial installation, no files changed.');
 if(!today.includes('GOALDIN_V41_FREE_DAILY_REPORT'))throw Error('V42 STOP: V41 is required first.');
 if(!today.includes('GOALDIN_V41_EVENING_REPORT')||!lib.includes('GOALDIN_V41_EVENING_REPORT')){
  console.log('Applying included V41.1 evening fix first.');
  const origExit=process.exitCode;
  require('./patch-v41-evening-report.cjs');
  if(process.exitCode && process.exitCode!==origExit)throw Error('V42 STOP: V41.1 could not be installed.');
  today=fs.readFileSync(tFile,'utf8');lib=fs.readFileSync(lFile,'utf8');
  if(!today.includes('GOALDIN_V41_EVENING_REPORT')||!lib.includes('GOALDIN_V41_EVENING_REPORT'))throw Error('V42 STOP: evening fix incomplete.');
 }
 const original={[tFile]:today,[lFile]:lib};const output={...original};
 // Verify ALL source matches first, so an unexpected file never gets partially rewritten.
 for(const [file,list] of Object.entries(edits)){
  let s=output[file];
  for(const [i,{before,after}] of list.entries()){
   const idx=s.indexOf(before);
   if(idx===-1||s.indexOf(before,idx+before.length)!==-1)throw Error(`V42 STOP: unmatched ${file} change ${i+1}; existing code unchanged.`);
   s=s.slice(0,idx)+after+s.slice(idx+before.length);
  }
  output[file]=s;
 }
 for(const file of [tFile,lFile])if(fs.existsSync(file+'.before-v42-checkins.bak'))throw Error('V42 STOP: backup already exists for '+file);
 for(const file of [tFile,lFile])fs.copyFileSync(file,file+'.before-v42-checkins.bak');
 try{for(const file of [tFile,lFile])fs.writeFileSync(file,output[file]);}
 catch(err){for(const file of [tFile,lFile])fs.writeFileSync(file,original[file]);throw err;}
 console.log('V42 INSTALLED: Morning, Midday, Evening can all Ask Coach, even without a typed note.');
 console.log('Midday suggestions fit remaining day; OTHER CHECK-INS makes each available anytime.');
 console.log('No automatic wearable sharing, goal changes, billing updates or SQL.');
}
try{run();}catch(err){console.error(String(err.message||err));process.exitCode=1;}
