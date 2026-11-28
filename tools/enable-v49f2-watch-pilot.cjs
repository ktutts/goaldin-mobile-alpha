const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');const f=p=>path.join(root,p);const read=p=>JSON.parse(fs.readFileSync(f(p),'utf8'));
if(!process.argv.includes('--separate-pilot'))throw Error('Use only in a separate iOS pilot copy, with --separate-pilot.');
if(fs.existsSync(f('ios')))throw Error('Existing native ios folder: stop and review it; this kit requires Expo-generated iOS.');
const pkg=read('package.json');assert.equal(pkg.dependencies?.['@bacons/apple-targets'],'4.0.7','Install the pinned pilot dependency first (npm install --save-exact @bacons/apple-targets@4.0.7).');
assert.equal(require(require.resolve('@bacons/apple-targets/package.json',{paths:[root]})).version,'4.0.7');
const app=read('app.json'),e=app.expo;assert.equal(e.ios.bundleIdentifier,'com.mygoaldin.app');assert.equal(e.ios.entitlements['com.apple.developer.healthkit'],true);
const version=process.argv.find(x=>x.startsWith('--build='))?.slice(8);
const currentBuild=Number(e.ios.buildNumber);
const buildFloor=Number.isFinite(currentBuild)?currentBuild:0;
assert(version&&/^\d+$/.test(version)&&Number(version)>buildFloor,'Supply --build= with an unused higher iOS build number.');
assert(!fs.existsSync(f('modules/zoned-in-watch-receiver'))&&!fs.existsSync(f('targets/zoned-in-watch')),'Pilot already enabled or target exists. Do not overwrite.');
assert(!e.plugins.some(p=>(Array.isArray(p)?p[0]:p)==='@bacons/apple-targets'),'Apple target plugin already configured. Review manually.');
const backup=f('backups/v49f2-pilot-config-'+new Date().toISOString().replace(/[:.]/g,'-'));fs.mkdirSync(backup,{recursive:true});fs.copyFileSync(f('app.json'),path.join(backup,'app.json'));
try{
 fs.cpSync(f('native-watch-pilot/build-kit/module'),f('modules/zoned-in-watch-receiver'),{recursive:true,errorOnExist:true,force:false});
 fs.cpSync(f('native-watch-pilot/build-kit/target'),f('targets/zoned-in-watch'),{recursive:true,errorOnExist:true,force:false});
 e.ios.buildNumber=version;e.plugins.push('@bacons/apple-targets');
 fs.writeFileSync(f('app.json'),JSON.stringify(app,null,2)+'\n');
}catch(err){fs.rmSync(f('modules/zoned-in-watch-receiver'),{recursive:true,force:true});fs.rmSync(f('targets/zoned-in-watch'),{recursive:true,force:true});fs.copyFileSync(path.join(backup,'app.json'),f('app.json'));throw err;}
console.log('Watch pilot source enabled. Inspect Expo config and target signing before EAS iOS build. Backup: '+backup);
