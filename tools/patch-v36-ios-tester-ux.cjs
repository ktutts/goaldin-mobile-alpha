// GOAL'D IN V36 — targeted real-iPhone usability corrections.
// Applies exact anchored edits to the installed source without replacing screens.
// Does NOT change RevenueCat, FREE/PLUS access, Supabase, or native configuration.
const fs = require('node:fs');
const path = require('node:path');
const root = process.cwd();
const marker = 'GOALDIN V36 IOS QA';
const targets = ['app/goal-it.tsx', 'app/discover.tsx', 'app/circle.tsx', 'components/SocialCircle.tsx'];
const fail = (s) => { console.error(`V36 STOP: ${s}. No project files were changed.`); process.exit(1); };
const old = new Map(); const edits = new Map();
for (const rel of targets) {
  const file = path.join(root, rel);
  if (!fs.existsSync(file)) fail(`Missing ${rel}; run in the GOAL'D IN project folder`);
  const src=fs.readFileSync(file,'utf8'); old.set(rel, src);
  if(src.includes(marker)) fail(`${rel} already has V36; do not reapply`);
  if(fs.existsSync(`${file}.before-v36-ios-qa.bak`)) fail(`A backup for ${rel} already exists`);
}
function replaceOnce(src, from, to, what) {
  const hits=src.split(from).length-1;
  if(hits!==1) fail(`${what}: expected one code anchor, found ${hits}`);
  return src.replace(from,to);
}
function edit(rel, fn) {
  const src=old.get(rel); const win=src.includes('\r\n');
  let result=fn(src.replace(/\r\n/g,'\n'));
  if(result===src.replace(/\r\n/g,'\n')) fail(`No edit generated: ${rel}`);
  edits.set(rel, win?result.replace(/\n/g,'\r\n'):result);
}
edit('app/goal-it.tsx', (s)=>{
  s=replaceOnce(s,"  // speech\n  const [speechTarget,", "  // speech — "+marker+"\n  const [speechListening, setSpeechListening] = useState(false);\n  const [speechTarget,", 'voice marker');
  const from=`  const startListening = async () => {\n    const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();\n    if (!permission.granted) {\n      Alert.alert('Microphone permission needed', 'Allow microphone access to speak your goal.');\n      return;\n    }\n    ExpoSpeechRecognitionModule.start({\n      lang: 'en-US',\n      interimResults: true,\n      continuous: false,\n    });\n  };`;
  const to=`  // Never fail silently on iOS: display permission, recording, and recognizer errors.\n  useSpeechRecognitionEvent('start', () => setSpeechListening(true));\n  useSpeechRecognitionEvent('end', () => setSpeechListening(false));\n  useSpeechRecognitionEvent('error', (event) => {\n    setSpeechListening(false);\n    Alert.alert('Voice input unavailable', event.message || 'Try again, or type your goal instead.');\n  });\n\n  const startListening = async () => {\n    try {\n      if (speechListening) {\n        ExpoSpeechRecognitionModule.stop();\n        setSpeechListening(false);\n        return;\n      }\n      const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();\n      if (!permission.granted) {\n        Alert.alert('Voice permission needed', 'Allow Speech Recognition and Microphone access in iPhone Settings, or type your goal.');\n        return;\n      }\n      setSpeechListening(true);\n      ExpoSpeechRecognitionModule.start({\n        lang: 'en-US',\n        interimResults: true,\n        continuous: false,\n      });\n    } catch (error: any) {\n      setSpeechListening(false);\n      Alert.alert('Could not start voice input', error?.message || 'Type your goal or try again.');\n    }\n  };`;
  s=replaceOnce(s,from,to,'voice function');
  s=replaceOnce(s,'<Text style={s.speakText}>🎙 SAY IT</Text>','<Text style={s.speakText}>{speechListening ? \'🎙 LISTENING… TAP TO STOP\' : \'🎙 SAY IT\'}</Text>','Say It button');
  return s;
});
edit('app/discover.tsx',(s)=>{
  s=replaceOnce(s,"import { Ionicons } from '@expo/vector-icons';", "import { Ionicons } from '@expo/vector-icons';\nimport { SafeAreaView } from 'react-native-safe-area-context'; // "+marker, 'discovery safe import');
  s=replaceOnce(s,`  const directionsVisible = showDirections || (!fromYou && !selected);\n  return (\n    <View style={s.page}>`, `  const directionsVisible = showDirections || (!fromYou && !selected);\n  // Go back to Discovery's own choices first; never land on an unrelated tab.\n  const returnFromDiscovery = () => {\n    if (selected || expanded || experience || aiDiscovery || !directionsVisible) {\n      setSelected(null); setExpanded(false); setExperience(null); setAiDiscovery(null);\n      setShowDirections(true); setCoachError(''); setCoachTurns([]);\n      scrollRef.current?.scrollTo({ y: 0, animated: true });\n    } else { router.replace('/today'); }\n  };\n  return (\n    <SafeAreaView style={s.page} edges={['top']}>`, 'discovery back behavior');
  s=replaceOnce(s,'<Pressable accessibilityRole="button" onPress={() => router.back()} style={s.back}>','<Pressable accessibilityRole="button" accessibilityLabel="Back to Discovery choices or TODAY" hitSlop={10} onPress={returnFromDiscovery} style={s.back}>','discovery back press');
  s=replaceOnce(s,'<Text style={s.directionKey}>{item.key}</Text>','<Text style={s.directionKey} numberOfLines={1}>{item.key}</Text>','direction key');
  s=replaceOnce(s,'<Pressable style={s.finish} onPress={() => router.back()}>','<Pressable style={s.finish} onPress={() => router.replace(\'/today\')}>','finish button');
  s=replaceOnce(s,'      </ScrollView>\n    </View>\n  );\n}\n\nconst s = StyleSheet.create({','      </ScrollView>\n    </SafeAreaView>\n  );\n}\n\nconst s = StyleSheet.create({','discovery closing safe area');
  s=replaceOnce(s,'scroll: { paddingHorizontal: 20, paddingTop: 52, paddingBottom: 70 }','scroll: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 70 }','discovery content inset');
  s=replaceOnce(s,"back: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 22 }", "back: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 8, minHeight: 48, paddingHorizontal: 9, paddingRight: 17, marginBottom: 12, borderRadius: 12 }",'discovery touch area');
  s=replaceOnce(s,"directionKey: { color: GOLD, fontWeight: '900', fontSize: 12, width: 52 }, directionSubtitle: { color: '#E6E1D8', fontSize: 13, flex: 1 }", "directionKey: { color: GOLD, fontWeight: '900', fontSize: 12, width: 82, flexShrink: 0 }, directionSubtitle: { color: '#E6E1D8', fontSize: 13, lineHeight: 19, flex: 1, flexShrink: 1 }",'directions typography');
  return s;
});
edit('app/circle.tsx',(s)=>{
  s=replaceOnce(s,"import { Ionicons } from '@expo/vector-icons';", "import { Ionicons } from '@expo/vector-icons';\nimport { useSafeAreaInsets } from 'react-native-safe-area-context'; // "+marker, 'circle safe import');
  s=replaceOnce(s,'export default function CircleScreen() {','export default function CircleScreen() {\n  const iosSafeInsets = useSafeAreaInsets();','circle safe hook');
  s=replaceOnce(s,'      <Modal visible={addInnerOpen} transparent animationType="fade" onRequestClose={()=>setAddInnerOpen(false)}>\n        <View style={styles.modalShade}>',
    '      <Modal visible={addInnerOpen} transparent animationType="fade" onRequestClose={()=>setAddInnerOpen(false)}>\n        <View style={[styles.modalShade, { paddingTop: Math.max(iosSafeInsets.top + 12, 56), paddingBottom: Math.max(iosSafeInsets.bottom + 12, 24) }]}>', 'Inner 5 safe modal');
  return s;
});
edit('components/SocialCircle.tsx',(s)=>{
  s=replaceOnce(s,'import { ActivityIndicator, Alert, Modal, Pressable, Share, StyleSheet, Text, TextInput, View } from \'react-native\';',
    "import { ActivityIndicator, Alert, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native'; // "+marker,'push keyboard import');
  s=replaceOnce(s,'<Modal visible={!!pushFor} transparent animationType="slide" onRequestClose={() => setPushFor(null)}>\n        <View style={s.overlay}>\n          <Pressable style={{ flex: 1 }} onPress={() => setPushFor(null)} />',
    `<Modal visible={!!pushFor} transparent animationType="slide" onRequestClose={() => Keyboard.dismiss()}>\n        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>\n        <View style={s.overlay}>\n          <Pressable style={{ flex: 1 }} onPress={() => Keyboard.dismiss()} />`, 'push modal KAV');
  s=replaceOnce(s,'<TextInput value={msg} onChangeText={setMsg} placeholder="One useful sentence" placeholderTextColor={M} style={[s.input, { minHeight: 70, textAlignVertical: \'top\' }]} multiline maxLength={140} />',
    '<TextInput value={msg} onChangeText={setMsg} placeholder="One useful sentence" placeholderTextColor={M} style={[s.input, { minHeight: 70, textAlignVertical: \'top\' }]} multiline maxLength={140} />\n            <Pressable accessibilityRole="button" onPress={() => Keyboard.dismiss()} style={{ alignSelf: \'flex-end\', paddingVertical: 10, paddingHorizontal: 8 }}><Text style={s.link}>DONE TYPING</Text></Pressable>','push done typing');
  s=replaceOnce(s,'            <Pressable style={s.secondary} onPress={() => setPushFor(null)}><Text style={s.secondaryText}>CANCEL</Text></Pressable>\n          </View>\n        </View>\n      </Modal>',
    '            <Pressable style={s.secondary} onPress={() => { Keyboard.dismiss(); setPushFor(null); }}><Text style={s.secondaryText}>CANCEL</Text></Pressable>\n          </View>\n        </View>\n        </KeyboardAvoidingView>\n      </Modal>','push modal closing tag');
  return s;
});
// Preflight all edits and backups, then apply. If a write fails, restore originals.
const backups=[];
try {
 for(const rel of targets){const file=path.join(root,rel);fs.copyFileSync(file,`${file}.before-v36-ios-qa.bak`,fs.constants.COPYFILE_EXCL);backups.push(file);}
 for(const rel of targets){fs.writeFileSync(path.join(root,rel),edits.get(rel));console.log('V36 patched:',rel);}
 console.log('V36 READY: voice feedback, safe-area navigation, Discovery layout, push keyboard handling.');
 console.log('Next: node tests\\test-v36-ios-tester-ux.cjs');
 console.log('Then: npx.cmd tsc --noEmit');
} catch(error) {
 for(const rel of targets) {try {fs.writeFileSync(path.join(root,rel),old.get(rel));}catch{}}
 console.error('V36 patch failed; original files restored where possible:', error.message);
 process.exit(1);
}
