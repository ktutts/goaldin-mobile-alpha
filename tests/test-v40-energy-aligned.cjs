const fs=require('fs'),assert=require('assert');
const path=require('path');
const android=fs.readFileSync('app/health-data.android.tsx','utf8');
const ios=fs.readFileSync('app/health-data.ios.tsx','utf8');
const discover=fs.readFileSync('app/discover.tsx','utf8');
for(const source of [android,ios]) {
 assert(source.includes('YOUR ENERGY TODAY'));
 assert(source.includes('How much energy do you have?'));
 for(const label of ['HIGH ENERGY','OKAY ENERGY','LOW ENERGY'])assert(source.includes(label),label);
 for(const label of ["title: 'PUSH'","title: 'STEADY'","title: 'LIGHT'","title:'PUSH'","title:'STEADY'","title:'LIGHT'"])assert(!source.includes(label),label);
 assert(!source.includes('supabase.functions.invoke'));
}
assert(discover.includes('FIND A REAL WAY TO DO THIS'));
assert(ios.includes('upsertCapacity'));
assert(android.includes("level: 'high' as const")&&android.includes("level: 'medium' as const")&&android.includes("level: 'low' as const"));
assert(ios.includes("level:'high' as const")&&ios.includes("level:'medium' as const")&&ios.includes("level:'low' as const"));
console.log('V40 ENERGY PASS: consistent energy labels, internal values preserved, Discovery present; no new health upload.');
