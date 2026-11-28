import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import BrandCrown from '../BrandCrown'; // GOALDIN_V44_LOCAL_CLOCK_BRAND

/**
 * GOAL'D IN V38 — compact, honest FREE vs PLUS feature matrix.
 * Only server-verified entitlements grant PLUS; this view never gates features.
 */
const GOLD = '#E8BA58';
const CREAM = '#F1E2C9';
const MUTED = '#C8BCA9';
const EDGE = '#66502D';
const TICK = '✓';
const CROSS = '✕';

type Feature = { name: string; free: boolean; plus: boolean; note?: string };
const INCLUDED_TODAY: ReadonlyArray<Feature> = [
  { name: 'Create goals, Paths & milestones', free: true, plus: true },
  { name: 'Current Moves, checklists & progress', free: true, plus: true },
  { name: 'Everyday Coach guidance', free: true, plus: true },
  { name: 'Discovery, resources & saved links', free: true, plus: true },
  { name: 'Inner 5, Network & private sharing', free: true, plus: true },
  { name: 'Timers & activity tracking', free: true, plus: true },
  { name: 'Existing basic HR tools', free: true, plus: true, note: 'Compatible devices; testing continues' },
  { name: 'Compare 2–3 chosen public resources', free: false, plus: true, note: 'PLUS TESTING · usage limits apply' },
  { name: 'Live HR zone session summary', free: false, plus: true, note: 'PLUS TESTING · foreground & compatible BLE monitor only' }, // Preserve user V37 comparison row
];
const NOT_YET_AVAILABLE: ReadonlyArray<string> = [
  'Deeper proactive cross-goal Coach',
  'Advanced heart-rate zone coaching',
  'Advanced screen-off workout coaching & insights',
  'Expanded Smart Tools & connected insights',
  'Coach-assisted Circle coordination',
];
function Mark({ included }: { included: boolean }) {
  return <Text accessibilityLabel={included ? 'Included today' : 'Not included today'}
    style={{ color: included ? GOLD : '#999189', fontSize: 20, fontWeight: '900', textAlign: 'center' }}>
    {included ? TICK : CROSS}
  </Text>;
}
function ComparisonRow({ name, free, plus, note, index }: Feature & { index: number }) {
  return <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: index % 2 ? '#14120F' : '#1B1813', borderTopWidth: 1, borderTopColor: '#3E3425', paddingHorizontal: 8, paddingVertical: 9 }}>
    <View style={{ flex: 1, minWidth: 0, paddingRight: 7 }}>
      <Text style={{ color: CREAM, fontSize: 12, lineHeight: 17, fontWeight: '700' }}>{name}</Text>
      {note ? <Text style={{ color: note.startsWith('PLUS') ? GOLD : MUTED, fontSize: 10, lineHeight: 14, marginTop: 2 }}>{note}</Text> : null}
    </View>
    <View style={{ width: 50, alignItems: 'center', justifyContent: 'center', borderLeftWidth: 1, borderLeftColor: '#3E3425' }}><Mark included={free}/></View>
    <View style={{ width: 56, alignItems: 'center', justifyContent: 'center', borderLeftWidth: 1, borderLeftColor: '#3E3425' }}><Mark included={plus}/></View>
  </View>;
}
export default function FreePlusComparison() {
  const [showPlanned, setShowPlanned] = useState(false);
  return <View style={{ gap: 10 }}>
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <View style={{ flex: 1, borderWidth: 1, borderColor: EDGE, backgroundColor: '#171510', borderRadius: 12, padding: 10, gap: 3 }}>
        <Text style={{ color: CREAM, fontWeight: '900', fontSize: 14 }}>FREE · $0</Text>
        <Text style={{ color: MUTED, fontSize: 11.5, lineHeight: 16 }}>Make progress. Keep going.</Text>
      </View>
      <View style={{ flex: 1, borderWidth: 1, borderColor: GOLD, backgroundColor: '#29200F', borderRadius: 12, padding: 10, gap: 3 }}>
        <View style={{flexDirection:'row',alignItems:'center',gap:5}}><BrandCrown size={18}/><Text style={{ color: GOLD, fontWeight: '900', fontSize: 14 }}>PLUS</Text></View>
        <Text style={{ color: CREAM, fontWeight: '800', fontSize: 12 }}>$7.99/mo · proposed</Text>
        <Text style={{ color: MUTED, fontSize: 11.5, lineHeight: 16 }}>Deeper help being developed.</Text>
      </View>
    </View>
    <View style={{ borderWidth: 1, borderColor: EDGE, borderRadius: 13, overflow: 'hidden' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 11, backgroundColor: '#2A200F' }}>
        <Text style={{ flex: 1, color: CREAM, fontSize: 11, fontWeight: '900' }}>AVAILABLE NOW</Text>
        <Text style={{ width: 50, textAlign: 'center', color: CREAM, fontSize: 11, fontWeight: '900' }}>FREE</Text>
        <Text style={{ width: 56, textAlign: 'center', color: GOLD, fontSize: 11, fontWeight: '900' }}>PLUS</Text>
      </View>
      {INCLUDED_TODAY.map((item, index) => <ComparisonRow key={item.name} {...item} index={index}/>)}
    </View>
    <Text style={{ color: MUTED, fontSize: 11, lineHeight: 16 }}>
      PLUS includes everything in FREE. The resource comparison and foreground HR zone session summary are labeled limited PLUS testing. Other advanced PLUS experiences are not available yet.
    </Text>
    <Pressable accessibilityRole="button" accessibilityLabel={showPlanned ? 'Hide planned PLUS features' : 'Show planned PLUS features'} onPress={() => setShowPlanned(value => !value)}
      style={{ borderWidth: 1, borderColor: EDGE, backgroundColor: '#1B1813', borderRadius: 11, paddingHorizontal: 13, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: GOLD, fontSize: 12, fontWeight: '900' }}>COMING TO PLUS · NOT AVAILABLE YET</Text>
        <Text style={{ color: MUTED, fontSize: 10.5 }}>5 proposed advanced experiences</Text>
      </View>
      <Text style={{ color: GOLD, fontSize: 16 }}>{showPlanned ? '▲' : '▼'}</Text>
    </Pressable>
    {showPlanned && <View style={{ borderWidth: 1, borderColor: EDGE, borderRadius: 11, padding: 12, gap: 9 }}>
      {NOT_YET_AVAILABLE.map(name => <View key={name} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={{ color: CREAM, fontSize: 12, lineHeight: 18, flex: 1 }}>{name}</Text>
        <Text accessibilityLabel="Planned; not available yet" style={{ color: GOLD, fontSize: 10, fontWeight: '900' }}>PLANNED</Text>
      </View>)}
      <Text style={{ color: MUTED, fontSize: 11, lineHeight: 16 }}>
        These capabilities are being developed and tested. Availability may change before launch. They are not part of a paid subscription today.
      </Text>
    </View>}
    <Text style={{ color: MUTED, fontSize: 10.5, lineHeight: 16 }}>
      $7.99/month is a proposed future price. No checkout or subscription is active on this screen. Complimentary PLUS does not charge you.
    </Text>
  </View>;
}
