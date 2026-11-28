// GOAL'D IN V40 — focused improvement. No DB, billing or native changes.
const fs = require('fs');
const path = require('path');
const marker = 'GOALDIN_V40_DISCOVERY_PACE';
const names = ['app/discover.tsx','app/health-data.android.tsx','app/health-data.ios.tsx','lib/capacity.ts'];
function replaceOne(source, before, after, where) {
  const index = source.indexOf(before);
  if(index < 0 || source.indexOf(before,index+1) >= 0) throw Error('V40 STOP: unrecognized '+where+'; no source overwritten.');
  return source.slice(0,index)+after+source.slice(index+before.length);
}
function discovery(s) {
  s=replaceOne(s, '  const [winSaved, setWinSaved] = useState(false);', `  const [winSaved, setWinSaved] = useState(false);
  // ${marker}: deliberate public search, never background location access.
  const [realOptionsOpen, setRealOptionsOpen] = useState(false);
  const [searchArea, setSearchArea] = useState('');`, 'Discovery state');
  s=replaceOne(s, '  async function recordWin() {', `  async function findRealOptions(kind: 'places' | 'guides') {
    const topic = (aiDiscovery?.title || title || '').trim().slice(0,120);
    const area = searchArea.trim().replace(/[<>]/g,'').slice(0,70);
    const query = encodeURIComponent([topic,area].filter(Boolean).join(' '));
    if(!query) return;
    const url = kind === 'places' ? 'https://www.google.com/maps/search/?api=1&query='+query
      : 'https://www.google.com/search?q='+query+'&safe=active';
    try { await Linking.openURL(url); }
    catch { Alert.alert('Could not open public search','Please try again.'); }
  }
  async function recordWin() {`, 'Discovery external search');
  s=replaceOne(s, '          <Text style={s.body}>{body}</Text>', `          <Text style={s.body}>{body}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Find real options for this discovery"
            style={s.findToggle} onPress={() => setRealOptionsOpen(value=>!value)}>
            <Ionicons name="location-outline" color={GOLD} size={18}/>
            <Text style={s.findToggleText}>FIND A REAL WAY TO DO THIS</Text>
            <Ionicons name={realOptionsOpen ? 'chevron-up':'chevron-down'} color={GOLD} size={18}/>
          </Pressable>
          {realOptionsOpen && <View style={s.findPanel}>
            <Text style={s.findHelp}>Discover actual places, classes, groups or guides. Add an area if you'd like.</Text>
            <TextInput value={searchArea} onChangeText={setSearchArea} maxLength={70}
              placeholder="City or area (optional)" placeholderTextColor="#9B968B"
              accessibilityLabel="Optional city or area" style={s.findInput}/>
            <View style={s.findActions}>
              <Pressable accessibilityRole="button" accessibilityLabel="Look for places"
                style={s.findButton} onPress={() => void findRealOptions('places')}>
                <Text style={s.findButtonText}>PLACES ↗</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Look for classes and guides"
                style={s.findButton} onPress={() => void findRealOptions('guides')}>
                <Text style={s.findButtonText}>CLASSES & GUIDES ↗</Text>
              </Pressable>
            </View>
            <Text style={s.findFoot}>Opens public search using this idea and your optional area. Check the real websites for availability, accessibility and details before making plans.</Text>
          </View>}`, 'Discovery main story');
  s=replaceOne(s,'const s = StyleSheet.create({',`const s = StyleSheet.create({
  findToggle: { marginTop:18, minHeight:51, borderRadius:12, borderWidth:1, borderColor:'#8F6A2F', backgroundColor:'#211B13', paddingHorizontal:12, flexDirection:'row', alignItems:'center', gap:9 },
  findToggleText: { color:GOLD, fontSize:12, fontWeight:'900', flex:1 },
  findPanel: { borderColor:'#66502B', borderWidth:1, borderRadius:13, backgroundColor:'#181510', padding:13, marginTop:9, gap:11 },
  findHelp: { color:'#E8E3DB', fontSize:13, lineHeight:20 },
  findInput: { borderColor:'#6F5729', borderWidth:1, borderRadius:10, paddingHorizontal:12, minHeight:49, fontSize:14, color:'#FFFFFF' },
  findActions: { flexDirection:'row', flexWrap:'wrap', gap:9 },
  findButton: { flexGrow:1, minHeight:48, alignItems:'center', justifyContent:'center', borderWidth:1, borderColor:GOLD, borderRadius:11, paddingHorizontal:8 },
  findButtonText: { color:GOLD, fontWeight:'900', fontSize:11 },
  findFoot: { color:'#B3A99A', fontSize:11, lineHeight:17 },`, 'Discovery styles');
  return s;
}
function capacity(s) {
  const lineEnd = s.includes('\r\n') ? '\r\n' : '\n';
  const old = ['function todayString() {', "  return new Date().toISOString().slice(0, 10);", '}'].join(lineEnd);
  const newer = [
    '// '+marker+' — TODAY follows the local calendar date, not UTC midnight.',
    'function todayString() {',
    '  const date = new Date();',
    "  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');",
    '}',
  ].join(lineEnd);
  return replaceOne(s, old, newer, 'shared TODAY local date');
}
function android(s) {
  s=replaceOne(s, '// Raw wearable observations stay on screen only.', '// '+marker+' — UI parity without automatic health sharing.\n// Raw wearable observations stay on screen only.', 'Android marker');
  s=replaceOne(s, '<Text style={styles.primaryText}>GRANT READ ACCESS →</Text>', '<Text style={styles.primaryText}>{grantsCount > 0 ? "REVIEW READ ACCESS →" : "GRANT READ ACCESS →"}</Text>', 'Android permission button');
  s=replaceOne(s, '<Text style={styles.panelTitle}>YOUR CALL · TODAY\'S PACE</Text>', '<Text style={styles.panelTitle}>YOUR PACE · COACH CAN USE THIS</Text>', 'Android pace heading');
  s=replaceOne(s, '<Text style={styles.paceTitle}>How much have you got today?</Text>', '<Text style={styles.paceTitle}>How would you like to approach today?</Text>', 'Android pace prompt');
  s=replaceOne(s, 'Saving a pace updates your existing TODAY setting. Only your manual choice is saved through the app; no sleep or heart-rate values are transmitted to the Coach by this tool.', 'Coach can use your manually chosen pace in supported TODAY check-ins. Your actual wearable readings remain on this phone and are not shared with Coach by this screen.', 'Android Coach disclosure');
  return s;
}
function ios(s) {
  s=replaceOne(s,"import React, { useState } from 'react';", "import React, { useEffect, useState } from 'react';", 'iOS hooks');
  s=replaceOne(s,"import { router } from 'expo-router';", "import { router } from 'expo-router';\nimport { useSafeAreaInsets } from 'react-native-safe-area-context';\nimport { getCapacityForDate, upsertCapacity } from '@/lib/capacity';", 'iOS capacity imports');
  s=replaceOne(s, '  const [records, setRecords] = useState<RecordState>({ sleep: null, restingHeartRate: null, hrv: null });',
`  const [records, setRecords] = useState<RecordState>({ sleep: null, restingHeartRate: null, hrv: null });
  // ${marker}: same voluntarily chosen TODAY pace on iPhone and Android.
  const insets = useSafeAreaInsets();
  const [selectedPace, setSelectedPace] = useState<'high'|'medium'|'low'|null>(null);
  const [paceBusy, setPaceBusy] = useState(false);
  const [paceMessage, setPaceMessage] = useState('');
  useEffect(() => {
    let mounted=true;
    void getCapacityForDate().then(result => {
      if(mounted && result && ['high','medium','low'].includes(result.level)) setSelectedPace(result.level);
    }).catch(()=>undefined);
    return ()=>{mounted=false;};
  }, []);
  async function savePace(level: 'high'|'medium'|'low') {
    if(paceBusy) return;
    setPaceBusy(true); setPaceMessage('');
    try {
      const now = new Date();
      const date=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
      const result=await upsertCapacity({date,level,source:'manual',metadata:null});
      if(!result) throw new Error('TODAY could not save the pace.');
      setSelectedPace(level);
      setPaceMessage('Saved. Your choice can be used in supported TODAY check-ins.');
    } catch (error) {setPaceMessage(error instanceof Error ? error.message : 'Could not save your choice.');}
    finally {setPaceBusy(false);}
  }`, 'iOS state');
  s=replaceOne(s,'<ScrollView style={styles.root} contentContainerStyle={styles.content}>',
    '<ScrollView style={styles.root} contentContainerStyle={[styles.content,{paddingTop:insets.top+14,paddingBottom:insets.bottom+40}]}>', 'iOS safe area');
  s=replaceOne(s, `      <View style={styles.notice}>
        <Text style={styles.noticeTitle}>YOU DECIDE TODAY'S PACE</Text>
        <Text style={styles.small}>Health measurements provide context, not a readiness score or medical advice. Your daily pace remains your choice.</Text>
      </View>`,
`      <View style={styles.notice}>
        <Text style={styles.noticeTitle}>YOUR PACE · COACH CAN USE THIS</Text>
        <Text style={styles.small}>How would you like to approach today? Optional, never a recovery score. Choose what fits your time, priorities and how you feel.</Text>
        {([
          {level:'high' as const,title:'PUSH',detail:'I have more to give'},
          {level:'medium' as const,title:'STEADY',detail:'Keep me moving'},
          {level:'low' as const,title:'LIGHT',detail:'Small moves still count'},
        ]).map(choice=><Pressable key={choice.level} accessibilityRole="button"
          accessibilityState={{selected:selectedPace===choice.level,disabled:paceBusy}}
          disabled={paceBusy} onPress={()=>void savePace(choice.level)}
          style={[styles.paceChoice,selectedPace===choice.level && styles.paceSelected]}>
            <View style={{flex:1}}><Text style={styles.paceTitle}>{choice.title}</Text><Text style={styles.rowDetail}>{choice.detail}</Text></View>
            <Text style={styles.paceTitle}>{selectedPace===choice.level?'✓':'○'}</Text>
          </Pressable>)}
        {paceBusy && <ActivityIndicator color={GOLD}/>}
        {!!paceMessage && <Text style={styles.note}>{paceMessage}</Text>}
        <Text style={styles.note}>Coach can use your manually chosen pace in supported TODAY check-ins. Apple Health readings stay on this phone, not sent to Coach or Circle by this screen.</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Open TODAY to ask Coach" onPress={()=>router.replace('/today')} style={styles.openToday}><Text style={styles.openTodayText}>OPEN TODAY · ASK COACH →</Text></Pressable>
      </View>`, 'iOS pace section');
  s=replaceOne(s,"  noticeTitle: { color: GOLD, fontSize: 12, fontWeight: '800', letterSpacing: 1 },", `  noticeTitle: { color: GOLD, fontSize: 12, fontWeight: '800', letterSpacing: 1 },
  paceChoice: { flexDirection:'row',alignItems:'center',minHeight:54,padding:12,borderRadius:12,backgroundColor:'#25211B',borderColor:'#4C3F2B',borderWidth:1,gap:10 },
  paceSelected: { borderColor:GOLD,backgroundColor:'#332717' },
  paceTitle: { color:GOLD,fontWeight:'900',fontSize:12,letterSpacing:0.7 },
  openToday: { minHeight:51,borderRadius:12,backgroundColor:GOLD,justifyContent:'center',alignItems:'center',padding:12 },
  openTodayText: { color:'#15110B',fontWeight:'900',fontSize:12 },`, 'iOS styles');
  return s;
}
try {
  const original=Object.fromEntries(names.map(n=>[n,fs.readFileSync(path.resolve(n),'utf8')]));
  const states=names.map(n=>original[n].includes(marker));
  if(states.every(Boolean)){console.log('V40 READY: already installed.');process.exit(0);}
  if(states.some(Boolean)) throw Error('V40 STOP: partially installed; no files changed.');
  const next={'app/discover.tsx':discovery(original['app/discover.tsx']),
    'app/health-data.android.tsx':android(original['app/health-data.android.tsx']),
    'app/health-data.ios.tsx':ios(original['app/health-data.ios.tsx']),
    'lib/capacity.ts':capacity(original['lib/capacity.ts'])};
  for(const n of names) if(fs.existsSync(path.resolve(n+'.before-v40.bak'))) throw Error('V40 STOP: backup already exists for '+n+'; no files changed.');
  for(const n of names){fs.writeFileSync(path.resolve(n+'.before-v40.bak'),original[n]);fs.writeFileSync(path.resolve(n),next[n]);console.log('V40 UPDATED:',n);}
  console.log('V40 READY: Discovery real-options search + same TODAY pace across iOS/Android. No health data sent to AI.');
} catch(err){console.error(err.message||String(err));process.exitCode=1;}
