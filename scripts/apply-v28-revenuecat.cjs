// Patch V27 legal gate so the RevenueCat SDK ONLY initializes after agreement acceptance.
// No change to app/_layout.tsx, current navigation, TODAY, YOU, or Coach.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),dry=process.argv.includes('--dry-run');
const rel='components/legal/LegalAcceptanceGate.tsx',file=path.join(root,rel);
const original=fs.readFileSync(file,'utf8');
if(original.includes('<RevenueCatIdentityBridge />')){
 console.log('V28 RevenueCat identity bridge already installed after legal acceptance');process.exit(0);
}
const anchor="import { LegalDocumentView, type DocumentKind } from './LegalDocumentView';";
const target="if(status==='accepted'||status==='signedOut')return null;";
assert.equal(original.split(anchor).length-1,1,'V27 LegalAcceptanceGate import missing. Stop and merge manually.');
assert.equal(original.split(target).length-1,1,'V27 LegalAcceptanceGate accepted branch missing. Stop and merge manually.');
const result=original.replace(anchor,anchor+"\nimport { RevenueCatIdentityBridge } from '@/lib/plus/revenuecatClient';")
.replace(target,"if(status==='accepted')return <RevenueCatIdentityBridge />;\n if(status==='signedOut')return null;");
if(dry){console.log('V28 consent-gated patch dry run passed');process.exit(0);}
if(!fs.existsSync(file+'.v28.bak'))fs.writeFileSync(file+'.v28.bak',original);
fs.writeFileSync(file,result);console.log('V28 bridge installed AFTER acceptance; backup LegalAcceptanceGate.tsx.v28.bak saved.');
