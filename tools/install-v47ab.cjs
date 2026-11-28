const fs=require('fs'),path=require('path'),ts=require('typescript');
const root=process.cwd(),payload=path.join(__dirname,'v47ab-payload');
const at=p=>path.join(root,p);const get=p=>fs.readFileSync(at(p),'utf8');
const fail=m=>{throw Error('V47AB STOP: '+m+' (no source files written during preflight)');};
const need=['package.json','app/goal/milestone/[milestoneId].tsx','lib/smartTools/bluetooth.ts','lib/smartTools/heartRateBLE.ts','lib/smartTools/types.ts','lib/smartTools/heartRateZones.ts','components/BrandCrown.tsx','assets/sounds/goaldin-cues/starter-sequence.wav','assets/sounds/goaldin-cues/finish.wav','assets/sounds/goaldin-cues/next.wav','tv-preview/local-relay.mjs'];
for(const f of need)if(!fs.existsSync(at(f)))fail('Missing '+f);
const goal=need[1],source=get(goal);if(!source.includes('GOALDIN_V47_PURPOSE_ROUTING'))fail('Install V47 Purpose Workouts first.');
if(!get(need[2]).includes('getBluetoothManager'))fail('Bluetooth manager not found.');
const walk=p=>fs.readdirSync(at(p),{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(p+'/'+e.name):[p+'/'+e.name]);
const app=walk('app'),today=app.filter(p=>/\/today(?:\.android|\.ios)?\.tsx$/.test(p)&&(get(p).includes('/heart-rate-zones')||get(p).includes('/workout-live')));
if(!today.length)fail('Cannot locate TODAY HR tool; use source check.');
const changes=new Map();
function put(file,content,allowExisting=false){if(fs.existsSync(at(file))&&!allowExisting&&get(file)!==content)fail('File already exists: '+file);changes.set(file,content);}
for(const [name,file] of [['clock.ts.txt','lib/smartTools/standaloneClock.ts'],['scan.ts.txt','lib/smartTools/scanHeartRateMonitors.ts'],['live.tsx.txt','app/workout-live.tsx']])put(file,fs.readFileSync(path.join(payload,name),'utf8'));
function changeScanner(text,file){if(text.includes('GOALDIN_V47AB_FILTERED_HR'))return text;
 const re=/import\s*\{([^{}]*\bscanForBluetoothDevices\b[^{}]*)\}\s*from\s*(['"])([^'"\n]*\/bluetooth)\2\s*;?/g;
 const matches=[...text.matchAll(re)];if(matches.length!==1)return null;
 const [match,names,q,mod]=matches[0];const rest=names.split(',').map(x=>x.trim()).filter(x=>x&&x!=='scanForBluetoothDevices');
 const replacement=(rest.length?`import { ${rest.join(', ')} } from ${q}${mod}${q};\n`:'')+`import { scanHeartRateMonitors as scanForBluetoothDevices } from '@/lib/smartTools/scanHeartRateMonitors'; // GOALDIN_V47AB_FILTERED_HR`;
 return text.replace(match,replacement);
}
const updated=changeScanner(source,goal);if(updated===null)fail('Cannot locate goal HR scanner import.');put(goal,updated,true);
for(const f of app.filter(f=>/\/heart-rate-zones(?:\.android|\.ios)?\.tsx$/.test(f))){const original=get(f);if(!original.includes('scanForBluetoothDevices'))continue;const u=changeScanner(original,f);if(u===null){console.warn('Old HR screen scanner not modified: '+f);continue;}put(f,u,true);}
for(const f of today){let x=get(f);x=x.replace(/(['"])\/heart-rate-zones\1/g,'$1/workout-live$1');x=x.replace(/(quickToolLabel\s*\}>\s*)HR(\s*<)/g,'$1LIVE$2').replace(/>HR Zones</g,'>Workout Live<').replace(/Live BLE heart rate · personal color zones/g,'Timer · live HR · color zones').replace(/accessibilityLabel="Open heart rate zones"/g,'accessibilityLabel="Open standalone Workout Live"');put(f,x,true);}
// Source files are backed up as .txt outside the TypeScript source glob.
for(const [f,x] of changes){const parsed=ts.createSourceFile(f,x,ts.ScriptTarget.Latest,true,f.endsWith('.tsx')?ts.ScriptKind.TSX:ts.ScriptKind.TS);if(parsed.parseDiagnostics.length)fail('Syntax error in '+f+': '+parsed.parseDiagnostics.map(d=>ts.flattenDiagnosticMessageText(d.messageText,' ')).join('; '));}
const backup=at('backups/v47ab-'+Date.now());for(const [f,x] of changes){if(fs.existsSync(at(f))&&get(f)!==x){const b=path.join(backup,f+'.txt');fs.mkdirSync(path.dirname(b),{recursive:true});fs.copyFileSync(at(f),b);}}
for(const [f,x] of changes){fs.mkdirSync(path.dirname(at(f)),{recursive:true});fs.writeFileSync(at(f),x);console.log('Installed '+f);}
console.log('V47AB installed. Run tests and full TypeScript check.');
