// GOAL'D IN V38: compact membership navigation; public plan pill clarity.
// Source-anchored edits only. No billing/entitlement, subscription, or database changes.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = process.cwd();
const rels = [
  'app/plus-preview.tsx',
  'components/plus/PlusMembershipStatus.tsx',
  'components/plus/FreePlusComparison.tsx',
  'app/you.tsx',
];
const marker = 'GOALDIN_V38_COMPACT_MEMBERSHIP';
const normalize = s => s.replace(/\r\n/g, '\n');
const hash = s => crypto.createHash('sha256').update(normalize(s)).digest('hex');
const stop = message => { console.error(`V38 SOURCE FIX STOP: ${message} No existing code changed.`); process.exit(1); };
const original = new Map();
for (const rel of rels) {
  const abs = path.join(root, rel);
  if (!fs.existsSync(abs)) stop(`Missing ${rel}; run from the GOAL'D IN project root.`);
  const code = fs.readFileSync(abs, 'utf8');
  if (code.includes(marker)) stop(`V38 compact membership is already installed in ${rel}.`);
  if (fs.existsSync(abs + '.before-v38-source-fix.bak')) stop(`An earlier V38 backup exists for ${rel}; inspect before rerunning.`);
  original.set(rel, code);
}
// Exact source snapshot received from the user for compatibility repair.
// If any source differs, do NOT patch or overwrite it; request a fresh source ZIP.
const expectedHashes = new Map([
  ['app/plus-preview.tsx', '7ac2098e1f00dbf73874283a624ef56230113ab9ae9b6a845e03ac469dcf7f1d'],
  ['app/you.tsx', '9f4a4d2518520812b095f81354dc82295b6b28488e7635ab80b70550914d78db'],
  ['components/plus/FreePlusComparison.tsx', 'fc3f5a723864761cee33601eb122aa5111b3c0ec0e05bb213e9ef549891255d0'],
  ['components/plus/PlusMembershipStatus.tsx', '24cee735714243fd7414f624bd7f61f96612442a0db5cacafd77f5c548295bb8'],

]);
for (const [rel, expected] of expectedHashes) {
  if (hash(original.get(rel)) !== expected)
    stop(`Source changed since GOALDIN_V38_SOURCE_CHECK.zip: ${rel}. Make a fresh source ZIP rather than forcing this patch.`);
}
const replacement = new Map();
for (const [rel, filename] of [
  ['components/plus/PlusMembershipStatus.tsx', 'tools/v38-source-fix/PlusMembershipStatus.tsx.txt'],
  ['components/plus/FreePlusComparison.tsx', 'tools/v38-source-fix/FreePlusComparison.tsx.txt'],
]) {
  const abs = path.join(root, filename);
  if (!fs.existsSync(abs)) stop(`The replacement file ${filename} is missing. Extract the entire ZIP.`);
  const content = fs.readFileSync(abs, 'utf8');
  for (const term of rel.includes('PlusMembershipStatus')
    ? ['getVerifiedPlusStatus()', 'COMPLIMENTARY PLUS · VERIFIED', 'ACCOUNT DETAILS', 'TestFlight and Google Play testing do not grant PLUS automatically']
    : ['AVAILABLE NOW', 'COMING TO PLUS · NOT AVAILABLE YET', 'PLUS TESTING', 'PLANNED']) {
    if (!content.includes(term)) stop(`Missing ${term} in ${filename}`);
  }
  replacement.set(rel, content);
}
function once(s, before, after, name) {
  if (s.split(before).length !== 2) stop(`${name}: expected one anchor, found ${s.split(before).length - 1}.`);
  return s.replace(before, after);
}
let app = normalize(original.get('app/plus-preview.tsx'));
if (!app.includes("import FreePlusComparison from '@/components/plus/FreePlusComparison';"))
  stop('The membership page needs the V32–V35 comparison import.');
app = once(app, '  const [selected,setSelected]=useState<PlusBenefit[]>([]);',
  '  const [selected,setSelected]=useState<PlusBenefit[]>([]);\n  const [feedbackOpen,setFeedbackOpen]=useState(false); // ' + marker,
  'feedback section state');
const v37 = `  return <SafeAreaView edges={['top','left','right']} style={{flex:1,backgroundColor:BG}}>
    <View style={{paddingHorizontal:19,paddingTop:5,paddingBottom:4,minHeight:54,justifyContent:'center'}}>
      <Pressable accessibilityRole="button" accessibilityLabel="Return to YOU" onPress={()=>router.replace('/you')} hitSlop={10} style={{alignSelf:'flex-start',minWidth:96,minHeight:48,justifyContent:'center',paddingHorizontal:4}}><Text style={{color:GOLD,fontSize:13,fontWeight:'800'}}>‹ YOU</Text></Pressable>
    </View>
    <ScrollView style={{flex:1}} contentContainerStyle={{padding:19,paddingTop:10,paddingBottom:52,gap:14}}>`;
const earlier = `  return <SafeAreaView edges={['top','left','right']} style={{flex:1,backgroundColor:BG}}><ScrollView style={{flex:1}} contentContainerStyle={{padding:19,paddingBottom:52,gap:14}}>
    <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={()=>router.back()} hitSlop={10}
      style={{alignSelf:'flex-start',minWidth:96,minHeight:48,justifyContent:'center',paddingHorizontal:4}}><Text style={{color:GOLD,fontSize:13,fontWeight:'800'}}>‹ BACK</Text></Pressable>`;
const fixed = `  return <SafeAreaView edges={['top','left','right']} style={{flex:1,backgroundColor:BG}}>
    {/* ${marker}: persistent, safe-area-aware navigation. */}
    <View style={{paddingHorizontal:16,paddingTop:2,paddingBottom:2,minHeight:52,justifyContent:'center'}}>
      <Pressable accessibilityRole="button" accessibilityLabel="Return to YOU" onPress={()=>router.replace('/you')} hitSlop={10}
        style={{alignSelf:'flex-start',minWidth:92,minHeight:48,justifyContent:'center',paddingHorizontal:4}}><Text style={{color:GOLD,fontSize:13,fontWeight:'900'}}>‹ YOU</Text></Pressable>
    </View>
    <ScrollView style={{flex:1}} showsVerticalScrollIndicator={false}
      contentContainerStyle={{paddingHorizontal:16,paddingTop:5,paddingBottom:35,gap:12}}>`;
if (app.includes(v37)) app = once(app, v37, fixed, 'fixed membership header V37');
else if (app.includes(earlier)) app = once(app, earlier, fixed, 'membership header V29');
else stop('Membership navigation is not the expected V29 or V37 header.');
app = once(app, `    <Text style={{color:GOLD,fontSize:12,fontWeight:'900',letterSpacing:1.2}}>♛ GOAL'D IN · MEMBERSHIPS</Text>
    <Text style={{color:CREAM,fontWeight:'900',fontSize:26,lineHeight:32}}>Free to begin. More help when you want it.</Text>`,
  `    <Text style={{color:GOLD,fontSize:11,fontWeight:'900',letterSpacing:1}}>♛ GOAL'D IN · MEMBERSHIPS</Text>
    <Text style={{color:CREAM,fontWeight:'900',fontSize:21,lineHeight:27}}>Free gets you moving. PLUS goes deeper.</Text>`, 'membership title');
const feedbackStart = `    <View style={{gap:7}}>
      <Text style={{color:CREAM,fontSize:17,fontWeight:'900'}}>What would make PLUS worth it?</Text>`;
const privacy = `    <Text style={{color:MUTED,fontSize:11,lineHeight:17}}>Only your account ID, selected categories, optional price-interest response and submission time are saved.`;
if (!app.includes(feedbackStart) || !app.includes(privacy)) stop('Feedback section anchors differ from V32.');
app = once(app, feedbackStart,
  `    <Pressable accessibilityRole="button" accessibilityLabel={feedbackOpen?'Hide optional PLUS feedback survey':'Open optional PLUS feedback survey'}
      onPress={()=>setFeedbackOpen(v=>!v)}
      style={{borderWidth:1,borderColor:EDGE,borderRadius:12,padding:13,minHeight:54,flexDirection:'row',alignItems:'center',gap:10}}>
      <View style={{flex:1,gap:3}}>
        <Text style={{color:GOLD,fontSize:13,fontWeight:'900'}}>HELP SHAPE PLUS · OPTIONAL</Text>
        <Text style={{color:MUTED,fontSize:11}}>Which future features would be worth paying for?</Text>
      </View>
      <Text style={{color:GOLD,fontSize:17}}>{feedbackOpen?'▲':'▼'}</Text>
    </Pressable>
    {feedbackOpen && <View style={{gap:12}}>
    <View style={{gap:7}}>
      <Text style={{color:CREAM,fontSize:17,fontWeight:'900'}}>What would make PLUS worth it?</Text>`, 'feedback expander start');
app = once(app, privacy,
  `    </View>}
` + privacy, 'feedback expander end');
replacement.set('app/plus-preview.tsx', app);
let you = normalize(original.get('app/you.tsx'));
you = once(you, `style={{borderWidth:1,borderColor:'#A5813B',borderRadius:18,paddingHorizontal:9,paddingVertical:6}}><Text style={{color:G,fontWeight:'900',fontSize:10}}>♛ PLUS</Text></Pressable>`,
  `style={{borderWidth:1,borderColor:'#A5813B',borderRadius:18,paddingHorizontal:9,paddingVertical:6,minHeight:42,justifyContent:'center'}}><Text style={{color:G,fontWeight:'900',fontSize:10}}>♛ PLANS</Text></Pressable>`, 'YOU entry badge not entitlement');
replacement.set('app/you.tsx', you);
// Verify before writing any source changes.
if (!app.includes('<FreePlusComparison />') || !app.includes('<PlusMembershipStatus />') || !app.includes('feedbackOpen &&'))
  stop('Final membership source was not assembled safely.');
for (const [rel, code] of replacement) {
  if (normalize(original.get(rel)) === normalize(code)) stop(`No change produced for ${rel}`);
}
const backed = [];
try {
  for (const rel of rels) {
    const file = path.join(root,rel);
    fs.copyFileSync(file, file + '.before-v38-source-fix.bak', fs.constants.COPYFILE_EXCL);
    backed.push(file);
  }
  for (const rel of rels) {
    const old = original.get(rel);
    const code = replacement.get(rel);
    fs.writeFileSync(path.join(root,rel), old.includes('\r\n') ? normalize(code).replace(/\n/g,'\r\n') : normalize(code));
    console.log('V38 SOURCE FIX UPDATED:',rel);
  }
  console.log('V38 SOURCE FIX READY: visible FREE/PLUS matrix, compact verified status, optional feedback, honest PLANS badge.');
} catch (e) {
  for (const rel of rels) {
    try { fs.writeFileSync(path.join(root, rel), original.get(rel)); } catch {}
  }
  console.error('V38 source fix failed; restored original source wherever possible:',e.message);
  process.exit(1);
}
