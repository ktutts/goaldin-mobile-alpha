/** Safe additive insertion into an existing TODAY. Refuses unknown source shape.
 * Keeps the user's current Today layout rather than replacing with an older copy.
 * Run from GOAL'D IN project root. Make a git/zip backup first. */
const fs=require('node:fs');
const p='app/today.tsx';
if(!fs.existsSync(p))throw new Error(`Missing ${p}. Run from project root.`);
let source=fs.readFileSync(p,'utf8');
const unique=(needle)=>source.split(needle).length-1;
const component="<WhatCanHelp contextKind=\"todo\" allowQuickEntry />";
if(source.includes(component)){
  console.log('V24 TODAY doorway already installed; nothing changed.');process.exit(0);
}
const importAnchor="import { Ionicons } from '@expo/vector-icons';";
const destination="        {/* A real, saved next meal at a glance. Never pretend a sample meal was planned. */}";
if(unique(importAnchor)!==1||unique(destination)!==1){
  throw new Error('Your TODAY has a different layout. Nothing was changed; merge the V24 doorway manually using INSTALL_V24.txt.');
}
source=source.replace(importAnchor,importAnchor+"\nimport WhatCanHelp from '@/components/WhatCanHelp';");
source=source.replace(destination,`        {/* V24: small, optional resource doorway for priorities and tasks. */}
        <View style={{ marginHorizontal: 16, marginBottom: 12 }}>
          <WhatCanHelp contextKind="todo" allowQuickEntry />
        </View>

`+destination);
fs.writeFileSync(p,source);
console.log('V24 TODAY doorway added. Run npx.cmd tsc --noEmit.');
