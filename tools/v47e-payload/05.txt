/**
 * GOAL'D IN — Apple Health, iOS only.
 * Explicit, read-only access to selected measurements.
 * No network uploads, background reads, or automatic coaching.
 */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import WearableCoachPicker from '@/components/plus/WearableCoachPicker';
// GOALDIN_V43_PLUS_WEARABLE — optional, explicitly selected readings only.
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getCapacityForDate, upsertCapacity } from '@/lib/capacity';
import {
  isHealthDataAvailable,
  requestAuthorization,
  getMostRecentQuantitySample,
  queryCategorySamples,
} from '@kingstinct/react-native-healthkit';

type Reading = { value: string; detail: string };
type RecordState = {
  sleep: Reading | null;
  restingHeartRate: Reading | null;
  hrv: Reading | null;
  heartRate: Reading | null;
};

const GOLD = '#E9BC56';
const HEALTH_TYPES = [
  'HKCategoryTypeIdentifierSleepAnalysis',
  'HKQuantityTypeIdentifierRestingHeartRate',
  'HKQuantityTypeIdentifierHeartRateVariabilitySDNN',
  'HKQuantityTypeIdentifierHeartRate',
] as const;

function quantityText(sample: { quantity?: number; unit?: string; endDate?: string | Date } | null | undefined, digits = 0): Reading | null {
  if (!sample || typeof sample.quantity !== 'number' || !Number.isFinite(sample.quantity)) return null;
  return {
    value: `${sample.quantity.toFixed(digits)} ${sample.unit || ''}`.trim(),
    detail: sample.endDate ? `Recorded ${new Date(sample.endDate).toLocaleString()}` : 'Latest available record',
  };
}

function Row({ title, value, subtitle }: { title: string; value: string; subtitle: string }) {
  return (
    <View style={styles.dataRow}>
      <Text style={styles.rowLabel}>{title}</Text>
      <Text style={styles.rowValue}>{value}</Text>
      <Text style={styles.rowDetail}>{subtitle}</Text>
    </View>
  );
}

export default function HealthDataIOS() {
  const [loading, setLoading] = useState(false);
  const [hasRequested, setHasRequested] = useState(false);
  const [lastChecked, setLastChecked] = useState<string | null>(null);
  const [records, setRecords] = useState<RecordState>({ sleep: null, restingHeartRate: null, hrv: null, heartRate: null });
  // GOALDIN_V40_DISCOVERY_PACE: same voluntarily chosen TODAY pace on iPhone and Android.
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
  }

  const [accessMessage,setAccessMessage]=useState('');
  const requestAccess = async () => {
    if (loading) return;
    setLoading(true);setAccessMessage('');setHasRequested(false);
    setRecords({sleep:null,restingHeartRate:null,hrv:null,heartRate:null});setLastChecked(null);
    try {
      if (!(await isHealthDataAvailable())) throw new Error('HealthKit is unavailable on this device. Use a physical iPhone with the native app installed.');
      await requestAuthorization({toRead:[...HEALTH_TYPES]});
      setHasRequested(true);
      setAccessMessage('Authorization request finished. Apple does not tell us which read permissions were granted. Tap Read Recent Data to check available records.');
    } catch(error) {
      setAccessMessage('Authorization failed: '+(error instanceof Error?error.message:String(error))+'. If GOAL’D IN is absent from Health → profile → Apps, report this message and your installed build number.');
    } finally {setLoading(false);}
  };
  const readHealth = async () => {
    if (loading || !hasRequested) return;
    setLoading(true);
    setRecords({sleep:null,restingHeartRate:null,hrv:null,heartRate:null});setLastChecked(null);
    try {
      const available = await isHealthDataAvailable();
      if (!available) {
        Alert.alert('Apple Health unavailable', 'HealthKit is not available on this device. Use a physical, supported iPhone to test.');
        return;
      }
      // Only read after the explicit authorization action in this visit.

      // Independent reads: absent or restricted types must not hide other measurements.
      const [sleepResult, heartResult, hrvResult, liveHistoryResult] = await Promise.allSettled([
        queryCategorySamples('HKCategoryTypeIdentifierSleepAnalysis', { limit: 100 }),
        getMostRecentQuantitySample('HKQuantityTypeIdentifierRestingHeartRate'),
        getMostRecentQuantitySample('HKQuantityTypeIdentifierHeartRateVariabilitySDNN'),
        getMostRecentQuantitySample('HKQuantityTypeIdentifierHeartRate'),
      ]);

      let sleep: Reading | null = null;
      if (sleepResult.status === 'fulfilled') {
        const samples = Array.isArray(sleepResult.value) ? sleepResult.value : [];
        const pastWeek = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
        // Category entries are fragments (awake/asleep/in-bed), NOT whole sleep sessions.
        const recent = samples.filter((s) => {
          const date = new Date(s.endDate);
          return Number.isFinite(date.getTime()) && date >= pastWeek;
        });
        if (recent.length > 0) {
          sleep = {
            value: `${recent.length} record${recent.length === 1 ? '' : 's'}`,
            detail: 'Sleep-stage/in-bed records in the last 7 days (not total sleep hours)',
          };
        }
      }

      setRecords({
        sleep,
        restingHeartRate: heartResult.status === 'fulfilled' ? quantityText(heartResult.value) : null,
        hrv: hrvResult.status === 'fulfilled' ? quantityText(hrvResult.value, 1) : null,
        heartRate: liveHistoryResult.status === 'fulfilled' ? quantityText(liveHistoryResult.value) : null,
      });
      setLastChecked(new Date().toLocaleString());
      const failed=[sleepResult,heartResult,hrvResult,liveHistoryResult].filter(result=>result.status==='rejected').length;
      setAccessMessage(failed?`Read finished with ${failed} unavailable queries. Review Apple Health access; an empty record does not prove permission was denied.`:'Read finished. Empty results can mean no matching data or unavailable access. Recorded HR is not live.');
    } catch (error) {
      Alert.alert('Could not read Apple Health', error instanceof Error ? error.message : 'Please check Apple Health permissions and try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={[styles.content,{paddingTop:insets.top+14,paddingBottom:insets.bottom+40}]}>
      <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.back}>
        <Text style={styles.goldText}>← BACK</Text>
      </Pressable>
      <Text style={styles.eyebrow}>GOAL'D IN · APPLE HEALTH</Text>
      <Text style={styles.title}>Better context.\nYour call.</Text>
      <Text style={styles.description}>
        Choose whether GOAL'D IN can read sleep records, resting heart rate, heart-rate variability and recorded heart rate from Apple Health.
        Nothing is read until you tap below.
      </Text>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>CONNECT APPLE HEALTH</Text>
        <Text style={styles.small}>
          Read-only access. Your measurements stay on this phone in this test feature. They are not uploaded,
          shared with Circle, or sent to the Coach unless you explicitly select PLUS readings and ask Coach on TODAY.
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Request Apple Health read access" onPress={requestAccess} disabled={loading} style={[styles.primary, loading && styles.dim]}>
          {loading ? <ActivityIndicator color="#101010" /> : <Text style={styles.primaryText}>{hasRequested ? 'REVIEW READ ACCESS' : 'GRANT READ ACCESS'}</Text>}
        </Pressable>
        <Pressable accessibilityRole="button" disabled={!hasRequested||loading} onPress={readHealth} style={[styles.primary,(!hasRequested||loading)&&styles.dim]}><Text style={styles.primaryText}>READ RECENT DATA</Text></Pressable>
        {!!accessMessage&&<Text style={styles.small}>{accessMessage}</Text>}
        <Text style={styles.note}>Apple Health → profile picture → Apps / Apps and Services → GOAL’D IN. If absent after requesting access, report the message above. Bluetooth permission alone does not grant Health access.</Text>
        <Text style={styles.note}>You can deny individual categories or change access later in iPhone Settings / Health.</Text>
      </View>

      {lastChecked ? <Text style={styles.checked}>Checked {lastChecked}</Text> : null}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>LATEST PERMITTED RECORDS</Text>
        <Row title="Sleep" value={records.sleep?.value ?? 'No records found'} subtitle={records.sleep?.detail ?? 'No matching data available, or read access was not granted'} />
        <Row title="Resting heart rate" value={records.restingHeartRate?.value ?? 'No records found'} subtitle={records.restingHeartRate?.detail ?? 'No matching data available, or read access was not granted'} />
        <Row title="Recorded heart rate · not live" value={records.heartRate?.value ?? 'No records found'} subtitle={records.heartRate?.detail ?? 'No matching record or read access unavailable'} />
        <Row title="Heart-rate variability (SDNN)" value={records.hrv?.value ?? 'No records found'} subtitle={records.hrv?.detail ?? 'No matching data available, or read access was not granted'} />
      </View>

      {lastChecked && <WearableCoachPicker readings={[
        ...(records.sleep ? [{id:'sleep' as const,label:'Sleep records',value:records.sleep.value,
          source:'Apple Health',recordedAt:records.sleep.detail}] : []),
        ...(records.restingHeartRate ? [{id:'rhr' as const,label:'Resting heart rate',value:records.restingHeartRate.value,
          source:'Apple Health',recordedAt:records.restingHeartRate.detail}] : []),
        ...(records.hrv ? [{id:'hrv' as const,label:'Heart-rate variability (SDNN)',value:records.hrv.value,
          source:'Apple Health',recordedAt:records.hrv.detail}] : []),
      ]}/>}
      <View style={styles.notice}>
        <Text style={styles.noticeTitle}>YOUR ENERGY TODAY</Text>
        <Text style={styles.small}>How much energy do you have? Optional, never a recovery score. Choose what fits your time, priorities and how you feel.</Text>
        {([
          {level:'high' as const,title:'HIGH ENERGY',detail:'I have more to give'},
          {level:'medium' as const,title:'OKAY ENERGY',detail:'Keep me moving'},
          {level:'low' as const,title:'LOW ENERGY',detail:'Small moves still count'},
        ]).map(choice=><Pressable key={choice.level} accessibilityRole="button"
          accessibilityState={{selected:selectedPace===choice.level,disabled:paceBusy}}
          disabled={paceBusy} onPress={()=>void savePace(choice.level)}
          style={[styles.paceChoice,selectedPace===choice.level && styles.paceSelected]}>
            <View style={{flex:1}}><Text style={styles.paceTitle}>{choice.title}</Text><Text style={styles.rowDetail}>{choice.detail}</Text></View>
            <Text style={styles.paceTitle}>{selectedPace===choice.level?'✓':'○'}</Text>
          </Pressable>)}
        {paceBusy && <ActivityIndicator color={GOLD}/>}
        {!!paceMessage && <Text style={styles.note}>{paceMessage}</Text>}
        <Text style={styles.note}>Coach can use your chosen energy level in supported TODAY check-ins. Apple Health readings stay on this phone, not sent to Coach or Circle by this screen.</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Open TODAY to ask Coach" onPress={()=>router.replace('/today')} style={styles.openToday}><Text style={styles.openTodayText}>OPEN TODAY · ASK COACH →</Text></Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#080808' },
  content: { paddingHorizontal: 22, paddingTop: 66, paddingBottom: 44, gap: 18 },
  back: { alignSelf: 'flex-start', marginBottom: 17 },
  goldText: { color: GOLD, fontSize: 13, fontWeight: '800', letterSpacing: 1 },
  eyebrow: { color: GOLD, fontSize: 12, fontWeight: '800', letterSpacing: 1.6 },
  title: { color: '#FFFFFF', fontSize: 37, fontWeight: '800', lineHeight: 43 },
  description: { color: '#C7C0B5', fontSize: 15, lineHeight: 23 },
  card: { backgroundColor: '#1E1B16', borderWidth: 1, borderColor: '#64502E', borderRadius: 20, padding: 20, gap: 14 },
  cardTitle: { color: GOLD, fontSize: 13, fontWeight: '800', letterSpacing: 1 },
  small: { color: '#C8C0B3', lineHeight: 21, fontSize: 14 },
  primary: { backgroundColor: GOLD, minHeight: 54, borderRadius: 12, alignItems: 'center', justifyContent: 'center', padding: 10 },
  dim: { opacity: 0.7 },
  primaryText: { color: '#15110B', fontSize: 13, fontWeight: '900', letterSpacing: 0.7 },
  note: { color: '#9B9489', fontSize: 12, lineHeight: 18 },
  checked: { color: '#AE9865', fontSize: 12 },
  dataRow: { borderTopWidth: 1, borderTopColor: '#4B4132', paddingTop: 14, gap: 6 },
  rowLabel: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  rowValue: { color: GOLD, fontSize: 20, fontWeight: '800' },
  rowDetail: { color: '#BDB6AC', fontSize: 12, lineHeight: 18 },
  notice: { padding: 18, borderRadius: 16, backgroundColor: '#161616', gap: 7 },
  noticeTitle: { color: GOLD, fontSize: 12, fontWeight: '800', letterSpacing: 1 },
  paceChoice: { flexDirection:'row',alignItems:'center',minHeight:54,padding:12,borderRadius:12,backgroundColor:'#25211B',borderColor:'#4C3F2B',borderWidth:1,gap:10 },
  paceSelected: { borderColor:GOLD,backgroundColor:'#332717' },
  paceTitle: { color:GOLD,fontWeight:'900',fontSize:12,letterSpacing:0.7 },
  openToday: { minHeight:51,borderRadius:12,backgroundColor:GOLD,justifyContent:'center',alignItems:'center',padding:12 },
  openTodayText: { color:'#15110B',fontWeight:'900',fontSize:12 },
});
