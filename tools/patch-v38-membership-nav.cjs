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
const stop = message => { console.error(`V38 STOP: ${message} No existing code changed.`); process.exit(1); };
const original = new Map();
for (const rel of rels) {
  const abs = path.join(root, rel);
  if (!fs.existsSync(abs)) stop(`Missing ${rel}; run from the GOAL'D IN project root.`);
  const code = fs.readFileSync(abs, 'utf8');
  if (code.includes(marker)) stop(`V38 is already installed in ${rel}.`);
  if (fs.existsSync(abs + '.before-v38-membership-nav.bak')) stop(`An earlier V38 backup exists for ${rel}; inspect before rerunning.`);
  original.set(rel, code);
}
const knownComparisonHashes = new Set([
  '86b2d761b9194c7f1761d8ba1fc8961880745055cf36de2e6abf95cad5176fd6', // V32
  'bdc6ebeae11cffc196aab504921571d93a972873c8a071abbd3d90dce03c3ced', // V33
  'cfa62cc1acd985cceb02f2173acb82e67e5b8ef6ad0232f204cef8e376f21538', // V34
  'dfcdd59f341f70e8bf89ad3a0a6277bbcf3eaa932ff7c925ce43e350b54ec1c9', // V35
]);
const knownStatusHash = 'f36dc142bd0722f700e797c3151b6be21484d5905d0c24754dea763a3f03cb0c';
if (!knownComparisonHashes.has(hash(original.get('components/plus/FreePlusComparison.tsx'))))
  stop('FREE/PLUS comparison is not a known V32–V35 version. Please provide the current file before replacing it.');
if (hash(original.get('components/plus/PlusMembershipStatus.tsx')) !== knownStatusHash)
  stop('Membership status is not the verified V28/V30 version. Please provide the current file before overwriting it.');
const replacement = new Map();
for (const [rel, filename] of [
  ['components/plus/PlusMembershipStatus.tsx', 'tools/v38/PlusMembershipStatus.tsx.txt'],
  ['components/plus/FreePlusComparison.tsx', 'tools/v38/FreePlusComparison.tsx.txt'],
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
    fs.copyFileSync(file, file + '.before-v38-membership-nav.bak', fs.constants.COPYFILE_EXCL);
    backed.push(file);
  }
  for (const rel of rels) {
    const old = original.get(rel);
    const code = replacement.get(rel);
    fs.writeFileSync(path.join(root,rel), old.includes('\r\n') ? normalize(code).replace(/\n/g,'\r\n') : normalize(code));
    console.log('V38 UPDATED:',rel);
  }
  console.log('V38 READY: visible FREE/PLUS matrix, compact verified status, optional feedback, honest PLANS badge.');
} catch (e) {
  for (const rel of rels) {
    try { fs.writeFileSync(path.join(root, rel), original.get(rel)); } catch {}
  }
  console.error('V38 patch failed; restored original source wherever possible:',e.message);
  process.exit(1);
}
