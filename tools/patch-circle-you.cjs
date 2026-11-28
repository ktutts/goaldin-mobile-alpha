// GOAL'D IN V30 — targeted Circle "YOU" navigation repair.
// Changes only verified fragments in app/circle.tsx; preserves all other edits.
const fs = require('node:fs');
const path = require('node:path');

const project = process.cwd();
const file = path.join(project, 'app', 'circle.tsx');
if (!fs.existsSync(file)) {
  console.error('ERROR: Run this from the GOAL\'D IN project folder; app\\circle.tsx was not found.');
  process.exit(1);
}
const source = fs.readFileSync(file, 'utf8');
const newline = source.includes('\r\n') ? '\r\n' : '\n';
const normalized = source.replace(/\r\n/g, '\n');
const changes = [
  {
    label: 'Safe-area import',
    from: "import { Ionicons } from '@expo/vector-icons';",
    to: "import { Ionicons } from '@expo/vector-icons';\nimport { SafeAreaView } from 'react-native-safe-area-context';",
  },
  {
    label: 'Safe-area outer screen',
    from: '    <View style={styles.page}>\n      <ScrollView',
    to: "    <SafeAreaView style={styles.page} edges={['top']}>\n      <ScrollView",
  },
  {
    label: 'YOU navigation target and accessible hit area',
    from: '<Pressable style={styles.back} onPress={() => router.back()}><Ionicons name="arrow-back" size={19} color={GOLD}/><Text style={styles.backText}>YOU</Text></Pressable>',
    to: '<Pressable accessibilityRole="button" accessibilityLabel="Return to YOU" hitSlop={{ top: 10, bottom: 10, left: 8, right: 12 }} style={styles.back} onPress={() => router.replace(\'/you\')}><Ionicons name="arrow-back" size={19} color={GOLD}/><Text style={styles.backText}>YOU</Text></Pressable>',
  },
  {
    label: 'Safe-area closing tag',
    from: '      </Modal>\n    </View>\n  );\n}\n\nconst styles = StyleSheet.create({',
    to: '      </Modal>\n    </SafeAreaView>\n  );\n}\n\nconst styles = StyleSheet.create({',
  },
  {
    label: 'Reduced inset-safe content padding',
    from: '  content: { paddingHorizontal: 16, paddingTop: 38, paddingBottom: 60 },',
    to: '  content: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 60 },',
  },
  {
    label: 'Larger back touch target',
    from: "  back: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 5 },",
    to: "  back: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 7, minHeight: 48, paddingHorizontal: 8, paddingRight: 16, marginBottom: 5, borderRadius: 12 },",
  },
];
// Treat a fully applied version as a no-op, even though some original
// fragments are substrings of their replacements (e.g. the Ionicons import).
if (changes.every(({to}) => normalized.includes(to))) {
  console.log('V30 CIRCLE YOU FIX: already installed. No file changed.');
  process.exit(0);
}
let edited = normalized;
let alreadyPatched = 0;
for (const change of changes) {
  const occurrences = edited.split(change.from).length - 1;
  if (occurrences === 0 && edited.includes(change.to)) {
    alreadyPatched++;
    continue;
  }
  if (occurrences !== 1) {
    console.error(`STOP: ${change.label} did not match the expected source exactly. No files changed.`);
    console.error('Your local Circle file may differ; do not overwrite it with an older version.');
    process.exit(1);
  }
  edited = edited.replace(change.from, change.to);
}
if (alreadyPatched === changes.length) {
  console.log('V30 CIRCLE YOU FIX: already installed. No file changed.');
  process.exit(0);
}
if (alreadyPatched > 0) {
  console.error('STOP: Circle has a partial or different patch. No file changed.');
  process.exit(1);
}
const backup = file + '.before-you-fix.bak';
if (fs.existsSync(backup)) {
  console.error(`STOP: Backup already exists (${backup}); no file changed.`);
  process.exit(1);
}
fs.copyFileSync(file, backup, fs.constants.COPYFILE_EXCL);
fs.writeFileSync(file, edited.replace(/\n/g, newline), 'utf8');
console.log('V30 CIRCLE YOU FIX: installed successfully.');
console.log('  Safe-area top inset added, 48-point touch area, YOU navigates directly to /you.');
console.log('  Backup saved: app\\circle.tsx.before-you-fix.bak');
console.log('  Next: npx.cmd tsc --noEmit');
