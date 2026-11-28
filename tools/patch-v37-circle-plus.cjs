/** V37: safe exact-anchor edits, backed up and rolled back on failure. */
const fs = require('node:fs');
const path = require('node:path');
const root = process.cwd();
const targets = [
  'app/circle.tsx', 'components/CircleNetworkHub.tsx',
  'app/heart-rate-zones.tsx', 'components/plus/FreePlusComparison.tsx',
];
const addition = 'components/plus/PlusLiveZoneSession.tsx';
const marker = 'GOALDIN V37 CIRCLE PLUS';
const stop = message => { console.error('STOP:',message,'No existing source changed.'); process.exit(1); };
for (const rel of [...targets,addition]) {
  if (!fs.existsSync(path.join(root,rel))) stop(`Missing ${rel}. Install V31–V36 and extract the full V37 ZIP first.`);
}
const normalized = s => s.replace(/\r\n/g,'\n');
const src = new Map(targets.map(rel => [rel,normalized(fs.readFileSync(path.join(root,rel),'utf8'))]));
if (src.get('app/circle.tsx').includes(marker)) {
  if (src.get('components/CircleNetworkHub.tsx').includes(marker) &&
      src.get('app/heart-rate-zones.tsx').includes(marker) &&
      src.get('components/plus/FreePlusComparison.tsx').includes(marker)) {
    console.log('V37 already installed; no changes.'); process.exit(0);
  }
  stop('V37 appears partially installed. Inspect your previous backups.');
}
function replace(rel, from, to, description) {
  const old = src.get(rel);
  if (old.split(from).length !== 2) stop(`${description}: exact source anchor not found once in ${rel}.`);
  src.set(rel,old.replace(from,to));
}
// 1. A one-tap OPEN-in-app link pre-fills a Network invitation. Recipient still
//    presses CONNECT, sender still accepts. Never auto-accept or share goals.
replace('app/circle.tsx',
  "import * as ImagePicker from 'expo-image-picker';",
  "import * as ImagePicker from 'expo-image-picker';\nimport * as ExpoLinking from 'expo-linking'; // "+marker,
  'Expo Linking import');
replace('app/circle.tsx',
  'shareGoalId?: string; shareKind?: string; shareMove?: string; shareMilestone?: string;',
  'shareGoalId?: string; shareKind?: string; shareMove?: string; shareMilestone?: string; invite?: string;',
  'circle invite route parameter');
replace('app/circle.tsx',
  '  const shareEntryHandled = useRef<string | null>(null);',
  `  const inviteFromLink = Array.isArray(shareParams.invite) ? shareParams.invite[0] : shareParams.invite;\n  const safeInviteCode = typeof inviteFromLink === 'string' && /^[A-Za-z0-9]{12}$/.test(inviteFromLink)\n    ? inviteFromLink.toUpperCase() : '';\n  const shareEntryHandled = useRef<string | null>(null);`,
  'sanitize link code');
replace('app/circle.tsx',
  "message: `Let's connect on GOAL'D IN! Open Circle of Strength → MY NETWORK → INVITE PEOPLE, and enter my code: ${myCode}. Tap CONNECT, and I'll approve your request. A Network connection doesn't share private goals or add anyone to the Inner 5.`,",
  "message: `Let's connect on GOAL'D IN! Open this link on your phone with the app installed: ${ExpoLinking.createURL('circle', { queryParams: { invite: myCode } })}\\n\\nIf the link doesn't open, enter code ${myCode} in Circle → MY NETWORK → INVITE PEOPLE. Tap CONNECT; I'll approve your request. Nothing private is shared, and Inner 5 requires its own approval.`,",
  'share app link with manual fallback');
replace('app/circle.tsx',
  '        <CircleNetworkHub\n',
  '        <CircleNetworkHub\n          initialInviteCode={safeInviteCode}\n',
  'prefill Hub from route');

// 2. Open Invite panel when a valid link arrives and prefill; accepting
//    requires an explicit CONNECT tap. No Supabase policies modified.
replace('components/CircleNetworkHub.tsx',
  "import { useState } from 'react';",
  "import { useEffect, useState } from 'react'; // "+marker,
  'Hub hook import');
replace('components/CircleNetworkHub.tsx',
  '  people: Person[];\n  innerCount: number;',
  '  people: Person[];\n  initialInviteCode?: string;\n  innerCount: number;',
  'Hub prop type');
replace('components/CircleNetworkHub.tsx',
  '  people, innerCount, incomingInner, outgoingInner, incomingNetwork,',
  '  people, initialInviteCode = \'\', innerCount, incomingInner, outgoingInner, incomingNetwork,',
  'Hub prop unpack');
replace('components/CircleNetworkHub.tsx',
  '  const [inviteCode, setInviteCode] = useState(\'\');',
  `  const [inviteCode, setInviteCode] = useState('');\n  useEffect(() => {\n    if (!/^[A-Z0-9]{12}$/.test(initialInviteCode)) return;\n    setInviteCode(initialInviteCode);\n    setInviteOpen(true);\n  }, [initialInviteCode]);`,
  'Hub link prefill effect');
replace('components/CircleNetworkHub.tsx',
  '<Text style={s.inviteTitle}>Invite someone you know.</Text>',
  '<Text style={s.inviteTitle}>{initialInviteCode ? \'Finish your invitation\' : \'Invite someone you know.\'}</Text>',
  'Hub invite title');

// 3. Live PLUS-only optional *foreground* session based on actual BLE readings;
//    basic heart-rate display, connection and targets remain FREE.
replace('app/heart-rate-zones.tsx',
  "import type { ConnectedDevice } from '@/lib/smartTools/types';",
  "import type { ConnectedDevice } from '@/lib/smartTools/types';\nimport PlusLiveZoneSession from '@/components/plus/PlusLiveZoneSession'; // "+marker,
  'HR premium import');
replace('app/heart-rate-zones.tsx',
  '        <View style={s.card}>\n          <Text style={s.cardTitle}>PERSONAL TARGET</Text>',
  `        <PlusLiveZoneSession bpm={bpm} live={status === 'connected'} target={target}\n          getLastSampleAt={() => lastSample.current} />\n        <View style={s.card}>\n          <Text style={s.cardTitle}>PERSONAL TARGET</Text>`,
  'HR premium card');

// 4. Accurate field-test membership matrix: limited session summary available
//    for verified PLUS, full coached workouts/voice in background not promised.
replace('components/plus/FreePlusComparison.tsx',
  "  { name: 'Compare 2–3 chosen public resources', free: false, plus: true, note: 'PLUS TESTING · usage limits apply' },",
  `  { name: 'Compare 2–3 chosen public resources', free: false, plus: true, note: 'PLUS TESTING · usage limits apply' },\n  { name: 'Live HR zone session summary', free: false, plus: true, note: 'PLUS TESTING · foreground & compatible BLE monitor only' }, // ${marker}`,
  'membership list entry');
replace('components/plus/FreePlusComparison.tsx',
  "  'Live workout voice cues & session insights',",
  "  'Background workout voice cues & deeper insights',",
  'do not oversell voice guidance');
replace('components/plus/FreePlusComparison.tsx',
  'Today, the PLUS-only resource comparison is in limited testing for verified accounts. Advanced HR coaching, connected insights and other listed extras are still planned.',
  'Today, resource comparisons and optional foreground HR zone session summaries are in limited PLUS testing for verified accounts. Background voice coaching, deeper connected insights and other extras remain planned.',
  'membership summary truthfulness');

for (const rel of targets) {
  if (fs.existsSync(path.join(root,rel+'.before-v37.bak'))) stop(`Backup already exists for ${rel}.`);
}
const originals = new Map(targets.map(rel => [rel,fs.readFileSync(path.join(root,rel))]));
const backed=[];
try {
  for (const rel of targets) {
    const file=path.join(root,rel);
    fs.copyFileSync(file,file+'.before-v37.bak',fs.constants.COPYFILE_EXCL);
    backed.push(rel);
  }
  for (const rel of targets) {
    const orig=originals.get(rel).toString('utf8');
    const text=orig.includes('\r\n') ? src.get(rel).replace(/\n/g,'\r\n') : src.get(rel);
    fs.writeFileSync(path.join(root,rel),text);
    console.log('V37 updated:',rel);
  }
  console.log('V37 READY: Circle invite link + explicit acceptance; verified PLUS local live HR session beta.');
  console.log('No database, secret, payment, or existing FREE HR tools changed.');
} catch(error) {
  for(const rel of targets) { try { fs.writeFileSync(path.join(root,rel),originals.get(rel)); } catch {} }
  console.error('Patch failed; existing source restored:',error.message);
  process.exit(1);
}
