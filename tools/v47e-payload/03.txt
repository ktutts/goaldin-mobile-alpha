import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getBluetoothManager } from '@/lib/smartTools/bluetooth';
import { scanHeartRateMonitors as scanForBluetoothDevices } from '@/lib/smartTools/scanHeartRateMonitors'; // GOALDIN_V47AB_FILTERED_HR
import { connectHeartRateDevice, type HRConnection } from '@/lib/smartTools/heartRateBLE';
import { classifyHeartRate, HR_ZONE_COLORS, HR_ZONE_LABELS, validateHeartRateTarget, type HeartRateTarget, type HeartRateZone } from '@/lib/smartTools/heartRateZones';
import type { ConnectedDevice } from '@/lib/smartTools/types';
import PlusLiveZoneSession from '@/components/plus/PlusLiveZoneSession'; // GOALDIN V37 CIRCLE PLUS

// Independent access to the existing live BLE zone visualizer.
// No workout is started, no health metrics are stored, and no readings go to Coach or Circle.
const GOLD = '#F0D06A';
const BG = '#08090B';
const CARD = '#181612';
const EXAMPLE: HeartRateTarget = { low: 110, high: 140, alert: 160 };
const ZONES: { id: Exclude<HeartRateZone, 'unavailable'>; name: string }[] = [
  { id: 'below', name: 'BLUE · BELOW' },
  { id: 'within', name: 'GREEN · IN' },
  { id: 'above', name: 'ORANGE · ABOVE' },
  { id: 'high', name: 'RED · ALERT' },
];

export default function HeartRateZonesTool() {
  const insets=useSafeAreaInsets();
  const [target, setTarget] = useState<HeartRateTarget | null>(null);
  const [low, setLow] = useState('');
  const [high, setHigh] = useState('');
  const [alert, setAlert] = useState('');
  const [editTarget, setEditTarget] = useState(false);
  const [bpm, setBpm] = useState<number | null>(null);
  const [status, setStatus] = useState<'idle' | 'connecting' | 'connected' | 'error'>('idle');
  const [devices, setDevices] = useState<ConnectedDevice[]>([]);
  const [scanning, setScanning] = useState(false);
  const [scanned, setScanned] = useState(false);
  const [error, setError] = useState('');
  const [deviceName, setDeviceName] = useState('');
  const [demo, setDemo] = useState(false);
  const [demoBpm, setDemoBpm] = useState(118);
  const connection = useRef<HRConnection | null>(null);
  const connectionToken = useRef(0);
  const mounted = useRef(true);
  const lastSample = useRef(0);

  useEffect(() => {
    mounted.current = true;
    void AsyncStorage.getItem('goaldin-hr-target-v1').then(raw => {
      if (!mounted.current || !raw) return;
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return;
      const data = parsed as Partial<HeartRateTarget>;
      const valid = validateHeartRateTarget(Number(data.low), Number(data.high), data.alert == null ? null : Number(data.alert));
      if (!valid) return;
      setTarget(valid);
      setLow(String(valid.low));
      setHigh(String(valid.high));
      setAlert(valid.alert === null ? '' : String(valid.alert));
    }).catch(() => {});
    return () => {
      mounted.current = false;
      connectionToken.current += 1;
      const active = connection.current;
      connection.current = null;
      if (active) void active.disconnect().catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (!__DEV__ || !demo) return;
    let step = 0;
    const id = setInterval(() => {
      step += 1;
      setDemoBpm(Math.round(125 + 42 * Math.sin(step / 6)));
    }, 1200);
    return () => clearInterval(id);
  }, [demo]);

  useEffect(() => {
    if (status !== 'connected') return;
    const id = setInterval(() => {
      if (lastSample.current && Date.now() - lastSample.current > 15000) setBpm(null);
    }, 4000);
    return () => clearInterval(id);
  }, [status]);

  const isDemo = __DEV__ && demo && status !== 'connected';
  const visibleBpm = status === 'connected' ? bpm : isDemo ? demoBpm : null;
  const visibleTarget = target ?? (isDemo ? EXAMPLE : null);
  const zone = classifyHeartRate(visibleBpm, visibleTarget);
  const zoneColor = HR_ZONE_COLORS[zone];

  const saveTarget = async () => {
    const valid = low.trim() && high.trim()
      ? validateHeartRateTarget(Number(low), Number(high), alert.trim() ? Number(alert) : null)
      : null;
    if (!valid) {
      Alert.alert('Check your target', 'Enter a low and high BPM at least 5 BPM apart. An optional red alert must be at least 5 BPM above the high target.');
      return;
    }
    try {
      await AsyncStorage.setItem('goaldin-hr-target-v1', JSON.stringify(valid));
      setTarget(valid);
      setEditTarget(false);
    } catch {
      Alert.alert('Not saved', 'Could not save your personal heart-rate range on this device.');
    }
  };

  const disconnect = async () => {
    connectionToken.current += 1;
    const active = connection.current;
    connection.current = null;
    setStatus('idle');
    setBpm(null);
    setDeviceName('');
    lastSample.current = 0;
    if (active) await active.disconnect().catch(() => {});
  };

  const connect = async (device: ConnectedDevice) => {
    if (status === 'connecting') return;
    const token = ++connectionToken.current;
    setDemo(false);
    setStatus('connecting');
    setError('');
    setBpm(null);
    const old = connection.current;
    connection.current = null;
    if (old) await old.disconnect().catch(() => {});
    try {
      const active = await connectHeartRateDevice(
        getBluetoothManager(), device.id,
        next => {
          if (!mounted.current || connectionToken.current !== token) return;
          lastSample.current = Date.now();
          setBpm(next);
        },
        message => {
          if (!mounted.current || connectionToken.current !== token) return;
          const old = connection.current;
          connection.current = null;
          if (old) void old.disconnect().catch(() => {});
          setStatus('error');
          setError(`Heart-rate connection lost: ${message}`);
          setBpm(null);
          setDeviceName('');
        },
      );
      if (!mounted.current || connectionToken.current !== token) {
        await active.disconnect();
        return;
      }
      connection.current = active;
      setStatus('connected');
      setDeviceName(device.name);
      setDevices([]);setScanned(false);
      void AsyncStorage.setItem('goaldin-preferred-heart-rate-id-v1', device.id).catch(() => {});
    } catch (e: any) {
      if (!mounted.current || connectionToken.current !== token) return;
      setStatus('error');
      setError(e?.message || 'Could not connect to this heart-rate monitor.');
    }
  };

  const scan = async () => {
    if (scanning || status === 'connecting') return;
    setScanning(true);
    setError('');
    try {
      const found = await scanForBluetoothDevices();
      if (mounted.current) { setDevices(found); setScanned(true); }
    } catch (e: any) {
      if (mounted.current) { setDevices([]); setScanned(true); setError(e?.message || 'Bluetooth scan unavailable.'); }
    } finally { if (mounted.current) setScanning(false); }
  };

  return (
    <View style={s.page}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.content,{paddingTop:insets.top+12,paddingBottom:insets.bottom+24}]}>
        <Pressable accessibilityRole="button" onPress={() => router.back()} style={s.back}>
          <Ionicons name="arrow-back" size={18} color={GOLD} /><Text style={s.backText}>MORE TOOLS</Text>
        </Pressable>
        <Text style={s.eyebrow}>GOAL'D IN · SMART TOOLS</Text>
        <Text style={s.title}>Heart-rate zones</Text>
        <Text style={s.intro}>See where your live heart rate falls within a range you choose. Connect a compatible Bluetooth monitor when you're ready.</Text>

        <View style={[s.readingCard, { borderColor: zone === 'unavailable' ? '#69542F' : zoneColor }]}>
          <View style={s.readingHeader}>
            <Ionicons name="heart" size={19} color={zone === 'unavailable' ? GOLD : zoneColor} />
            <Text style={s.readingHeaderText}>{isDemo ? 'SIMULATED · NOT LIVE DATA' : status === 'connected' ? 'CONNECTED · LIVE BLE' : 'WAITING FOR SENSOR'}</Text>
          </View>
          <Text style={[s.bpm, { color: visibleBpm === null ? '#FFF2CE' : zoneColor }]}>{visibleBpm ?? '—'} <Text style={s.bpmUnit}>BPM</Text></Text>
          <Text style={[s.zoneTitle, { color: zoneColor }]}>{visibleBpm === null ? 'NO CURRENT HEART-RATE READING' : HR_ZONE_LABELS[zone]}</Text>
          <Text style={s.muted}>{target ? `Your saved range · ${target.low}–${target.high} BPM${target.alert !== null ? ` · red at ${target.alert} BPM` : ''}` : isDemo ? 'Example range for display preview only · 110–140 BPM' : 'Set your personal target below to activate the color zones.'}</Text>
          {status === 'connected' ? <Text style={s.muted}>Device: {deviceName || 'Compatible BLE monitor'}</Text> : null}
          <View style={s.zones}>
            {ZONES.map(item => <View key={item.id} style={[s.zonePill, { backgroundColor: HR_ZONE_COLORS[item.id], opacity: zone === 'unavailable' || item.id === zone ? 1 : 0.45 }]}>
              <Text style={s.zonePillText}>{item.name}</Text>
            </View>)}
          </View>
          <Text style={s.disclaimer}>These are visual comparisons to your chosen range, not medical advice or age-based prescriptions.</Text>
        </View>

        <PlusLiveZoneSession bpm={bpm} live={status === 'connected'} target={target}
          getLastSampleAt={() => lastSample.current} />
        <View style={s.card}>
          <Text style={s.cardTitle}>PERSONAL TARGET</Text>
          <Text style={s.muted}>{target ? `${target.low}–${target.high} BPM${target.alert !== null ? ` · high alert ${target.alert} BPM` : ''}` : 'No personal target set yet.'}</Text>
          <Pressable accessibilityRole="button" onPress={() => setEditTarget(v => !v)} style={s.outlineButton}>
            <Text style={s.outlineText}>{editTarget ? 'CLOSE SETTINGS' : 'SET / EDIT MY ZONES'}</Text>
          </Pressable>
          {editTarget && <View style={s.editor}>
            <Text style={s.muted}>Use a range you've chosen yourself or with a qualified professional. Your values are saved on this device and used in your Workout Live screen too.</Text>
            <View style={s.inputs}>
              <View style={s.inputWrap}><Text style={s.inputLabel}>LOW BPM</Text><TextInput value={low} onChangeText={setLow} keyboardType="number-pad" placeholder="110" placeholderTextColor="#8D8375" style={s.input}/></View>
              <View style={s.inputWrap}><Text style={s.inputLabel}>HIGH BPM</Text><TextInput value={high} onChangeText={setHigh} keyboardType="number-pad" placeholder="140" placeholderTextColor="#8D8375" style={s.input}/></View>
              <View style={s.inputWrap}><Text style={s.inputLabel}>RED ALERT</Text><TextInput value={alert} onChangeText={setAlert} keyboardType="number-pad" placeholder="Optional" placeholderTextColor="#8D8375" style={s.input}/></View>
            </View>
            <Pressable accessibilityRole="button" onPress={() => void saveTarget()} style={s.primaryButton}><Text style={s.primaryText}>SAVE MY TARGET</Text></Pressable>
          </View>}
        </View>

        <View style={s.card}>
          <Text style={s.cardTitle}>CONNECT A HEART-RATE MONITOR</Text>
          <Text style={s.muted}>Live BPM needs a Bluetooth LE sensor that broadcasts the standard Heart Rate Service. Bluetooth discovery alone doesn't guarantee compatibility.</Text>
          <Pressable accessibilityRole="button" disabled={scanning || status === 'connecting' || status === 'connected'} onPress={() => void scan()} style={s.outlineButton}>
            {scanning ? <ActivityIndicator color={GOLD} /> : <Ionicons name="bluetooth-outline" size={17} color={GOLD} />}
            <Text style={s.outlineText}>{scanning ? 'SCANNING…' : 'FIND MONITORS'}</Text>
          </Pressable>
          {status === 'connecting' ? <Text style={s.muted}>Connecting and checking heart-rate support…</Text> : null}
          {status === 'connected' ? <Pressable accessibilityRole="button" onPress={() => void disconnect()} style={s.outlineButton}><Text style={s.outlineText}>DISCONNECT</Text></Pressable> : null}
          {!!error && <Text style={s.error}>{error}</Text>}
          {scanned && !scanning && devices.length === 0 ? <Text style={s.muted}>No likely monitor found. Enable heart-rate broadcasting on the device and scan again.</Text> : null}
          {devices.map(item => <Pressable key={item.id} accessibilityRole="button" disabled={status === 'connecting'} onPress={() => void connect(item)} style={s.deviceRow}>
            <View style={{flex:1}}><Text style={s.deviceName}>{item.name}</Text><Text style={s.deviceSub}>{item.type === 'heart_rate' ? 'HR service advertised' : 'HR support unverified'}</Text></View>
            <Text style={s.connectText}>CONNECT</Text>
          </Pressable>)}
          <Pressable style={s.outlineButton} disabled={scanning||status==='connecting'||status==='connected'} onPress={()=>router.push('/connected-devices' as any)}><Text style={s.outlineText}>WATCH / RING / HEALTH ACCESS</Text></Pressable>
          <Text style={s.disclaimer}>Disconnected when you leave this tool. No background tracking, history saving, or automatic Coach sharing.</Text>
        </View>

        {__DEV__ && <View style={s.card}>
          <Text style={s.cardTitle}>EMULATOR DISPLAY PREVIEW</Text>
          <Text style={s.muted}>Optional simulated BPM for visual testing. This is NOT live data and is never saved as activity or health information.</Text>
          <Pressable accessibilityRole="button" onPress={() => setDemo(v => !v)} style={s.outlineButton}><Text style={s.outlineText}>{demo ? 'STOP SIMULATION' : 'PREVIEW COLOR ZONES'}</Text></Pressable>
        </View>}
        <Text style={s.footer}>For guided workout timers, optional zone voice cues, and recording you choose to start, open a Current Move's Workout Live panel.</Text>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  page:{flex:1,backgroundColor:BG},content:{paddingTop:57,paddingBottom:55,paddingHorizontal:19},
  back:{flexDirection:'row',alignItems:'center',gap:8,paddingVertical:11,alignSelf:'flex-start'},
  backText:{color:GOLD,fontSize:12,fontWeight:'900',letterSpacing:0.8},
  eyebrow:{color:'#D7B061',fontWeight:'900',fontSize:11,letterSpacing:1.5,marginTop:15},
  title:{color:'#FFF5E0',fontWeight:'900',fontSize:31,marginTop:10},
  intro:{color:'#D0C6B8',fontSize:13,lineHeight:21,marginTop:11,marginBottom:18},
  readingCard:{borderWidth:1.5,borderRadius:22,backgroundColor:'#17140F',padding:16,marginBottom:13},
  readingHeader:{flexDirection:'row',alignItems:'center',gap:8},readingHeaderText:{color:'#DFC99C',fontWeight:'900',fontSize:11,letterSpacing:0.5},
  bpm:{fontSize:65,fontWeight:'900',marginTop:9,letterSpacing:-2},bpmUnit:{fontSize:16,fontWeight:'800',letterSpacing:0},
  zoneTitle:{fontWeight:'900',fontSize:13,marginBottom:5},muted:{color:'#C4BBAB',fontSize:12,lineHeight:19,marginTop:7},
  zones:{flexDirection:'row',gap:4,marginTop:17},zonePill:{flex:1,minWidth:0,paddingVertical:12,paddingHorizontal:2,borderRadius:8,alignItems:'center',justifyContent:'center'},
  zonePillText:{fontSize:8,color:'#141314',fontWeight:'900',textAlign:'center'},
  disclaimer:{fontSize:10,lineHeight:15,color:'#AAA195',marginTop:13},
  card:{backgroundColor:CARD,borderWidth:1,borderColor:'#53432B',borderRadius:17,padding:15,marginBottom:13},
  cardTitle:{color:GOLD,fontWeight:'900',fontSize:12,letterSpacing:0.6},
  outlineButton:{minHeight:44,borderRadius:12,borderWidth:1,borderColor:'#9C773C',marginTop:13,paddingHorizontal:10,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:7},
  outlineText:{color:'#F4D58A',fontSize:12,fontWeight:'900'},
  editor:{marginTop:12},inputs:{flexDirection:'row',gap:7,marginTop:12},
  inputWrap:{flex:1},inputLabel:{color:'#D5B977',fontWeight:'900',fontSize:9,marginBottom:6},
  input:{color:'#FFF0CD',fontWeight:'800',padding:9,borderColor:'#806337',borderWidth:1,borderRadius:9,fontSize:12,minHeight:42},
  primaryButton:{backgroundColor:GOLD,borderRadius:12,minHeight:44,alignItems:'center',justifyContent:'center',marginTop:12},
  primaryText:{fontSize:12,color:'#23170C',fontWeight:'900'},
  error:{color:'#FFAD9F',fontSize:12,lineHeight:18,marginTop:12},
  deviceRow:{flexDirection:'row',alignItems:'center',paddingVertical:12,borderBottomWidth:1,borderBottomColor:'#453B2A',gap:10},
  deviceName:{color:'#FFF0CE',fontWeight:'900',fontSize:13},deviceSub:{color:'#B4AC9A',fontSize:10,marginTop:4},
  connectText:{color:GOLD,fontWeight:'900',fontSize:11},footer:{color:'#AFA28F',textAlign:'center',fontSize:11,lineHeight:17,marginTop:15},
});
