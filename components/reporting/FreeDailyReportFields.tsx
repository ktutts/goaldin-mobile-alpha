import { Pressable, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { FreeDailyReport, SleepQuality, RecoveryFeeling } from '@/lib/freeDailyReport';

const GOLD = '#ECC46A';
const BORDER = '#7B6438';
const choices = {
  sleep: [
    { value:'great', label:'GOOD' }, { value:'okay', label:'OKAY' }, { value:'poor', label:'NOT GREAT' },
  ] as const,
  recovery: [
    { value:'ready', label:'READY' }, { value:'okay', label:'A LITTLE TIRED' }, { value:'worn', label:'WORN DOWN' },
  ] as const,
};

type Props = {
  value: FreeDailyReport;
  onChange: (value: FreeDailyReport) => void;
  onOpenWearable?: () => void;
};

export default function FreeDailyReportFields({ value, onChange, onOpenWearable }: Props) {
  const row = (key: 'sleep' | 'recovery', title: string) => (
    <View style={{ marginTop: 12 }}>
      <Text style={{ color: GOLD, fontWeight: '800', fontSize: 11, marginBottom: 8 }}>{title}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
        {choices[key].map(({value: option, label}) => {
          const selected = value[key] === option;
          return <Pressable key={option} accessibilityRole="button" accessibilityState={{ selected }}
            onPress={() => onChange({ ...value, [key]: selected ? null : option } as FreeDailyReport)}
            style={{ paddingVertical: 10, paddingHorizontal: 12, borderRadius: 20, borderWidth: 1,
              backgroundColor: selected ? GOLD : '#25211B', borderColor: selected ? GOLD : BORDER,
              minHeight: 42, justifyContent: 'center' }}>
            <Text style={{ color: selected ? '#1A150D' : '#E7D7B9', fontWeight: '800', fontSize: 11 }}>{label}</Text>
          </Pressable>;
        })}
      </View>
    </View>
  );
  return (
    <View style={{ backgroundColor:'#1F1B16', borderRadius: 15, borderWidth: 1, borderColor:BORDER,
      padding: 12, marginTop: 15 }}>
      <View style={{flexDirection:'row',alignItems:'center',gap:7}}>
        <Ionicons name="heart-outline" color={GOLD} size={18}/>
        <Text style={{color:GOLD,fontSize:12,fontWeight:'900',letterSpacing:0.4}}>DAILY REPORT · FREE</Text>
      </View>
      <Text style={{color:'#D4C7B5',fontSize:12,lineHeight:18,marginTop:6}}>
        Just what you know. Skip anything you don't want to answer.
      </Text>
      {row('sleep', 'HOW DID YOU SLEEP?')}
      {row('recovery', 'HOW RECOVERED DO YOU FEEL?')}
      <Text style={{color:GOLD,fontWeight:'800',fontSize:11,marginTop:14,marginBottom:7}}>
        RECOVERY SCORE FROM A WEARABLE? · OPTIONAL
      </Text>
      <TextInput accessibilityLabel="Optional manually reported wearable recovery score, zero to one hundred"
        keyboardType="number-pad" maxLength={3} value={value.recoveryScore}
        onChangeText={input => onChange({...value,recoveryScore:input.replace(/\D/g,'').slice(0,3)})}
        placeholder="0–100, if your wearable provides one" placeholderTextColor="#9C907C"
        style={{borderWidth:1,borderColor:BORDER,borderRadius:10,padding:11,color:'#FFF0D1',fontSize:13,minHeight:44}}/>
      <Text style={{color:'#B8AC9D',fontSize:11,lineHeight:16,marginTop:8}}>
        This is your report, not a medical readiness score. It stays on this device when saved (local storage is not encrypted). Only SEND TO COACH shares the report for a reply.
      </Text>
      {onOpenWearable ? <Pressable accessibilityRole="button" accessibilityLabel="View connected wearable readings"
        onPress={onOpenWearable} style={{paddingVertical:11,flexDirection:'row',alignItems:'center',gap:7,minHeight:44}}>
        <Ionicons name="watch-outline" size={16} color={GOLD}/>
        <Text style={{color:GOLD,fontSize:12,fontWeight:'800'}}>VIEW MY WEARABLE READINGS</Text>
        <Ionicons name="arrow-forward" size={14} color={GOLD}/>
      </Pressable> : null}
    </View>
  );
}
