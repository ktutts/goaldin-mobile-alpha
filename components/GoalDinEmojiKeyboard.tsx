import { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

// This is an exclusive IN-APP picker, not a replacement for the phone's keyboard.
// We use the standard pickup character as a portable fallback; GOAL'D IN renders
// it with our exclusive black/gold truck artwork in supported message views.
export const GOALDIN_TRUCK = '🛻';
export const GOALDIN_TRUCK_IMAGE = require('../assets/images/goaldin-black-truck-emoji.png');
const GOLD = '#F1C55E';
const ITEMS = [
  { emoji: '🔥', label: 'Showing up' },
  { emoji: '🏆', label: 'Milestone' },
  { emoji: '👣', label: 'Progress' },
  { emoji: '📣', label: 'Need help' },
  { emoji: '🤝', label: 'Teamwork' },
  { emoji: '👥', label: 'Group' },
  { emoji: '⭐', label: 'Win' },
];

export default function GoalDinEmojiKeyboard({ value, onChange, maxLength = 280 }: {
  value: string; onChange: (next: string) => void; maxLength?: number;
}) {
  const [expanded,setExpanded] = useState(false);
  const insert = (emoji: string) => {
    const separator = value.length && !/\s$/.test(value) ? ' ' : '';
    const candidate = value + separator + emoji;
    if (candidate.length > maxLength) return;
    onChange(candidate);
  };
  return <View style={s.wrap}>
    <Pressable onPress={()=>setExpanded(v=>!v)} accessibilityRole="button"
      accessibilityLabel={expanded?'Hide GOAL’D IN emoji keyboard':'Open GOAL’D IN emoji keyboard'}
      accessibilityState={{expanded}} style={s.toggle}>
      <Image source={GOALDIN_TRUCK_IMAGE} style={s.miniTruck} resizeMode="contain" />
      <Text style={s.toggleText}>GOAL'D IN EMOJIS</Text>
      <Ionicons name={expanded?'chevron-up':'chevron-down'} size={16} color={GOLD}/>
    </Pressable>
    {expanded && <ScrollView horizontal showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="always" contentContainerStyle={s.items}>
      <Pressable onPress={()=>insert(GOALDIN_TRUCK)} accessibilityRole="button"
        accessibilityLabel="Insert GOAL’D IN exclusive black pickup truck, getting work done" style={s.truckButton}>
        <Image source={GOALDIN_TRUCK_IMAGE} style={s.truck} resizeMode="contain" />
        <Text style={s.truckLabel}>WORK</Text>
      </Pressable>
      {ITEMS.map(item=><Pressable key={item.emoji} onPress={()=>insert(item.emoji)}
        accessibilityRole="button" accessibilityLabel={`Insert ${item.label} emoji`} style={s.item}>
        <Text style={s.emoji}>{item.emoji}</Text>
      </Pressable>)}
    </ScrollView>}
    {value.includes(GOALDIN_TRUCK) && <View style={s.attached}>
      <View style={s.workEmblem}>
        <Image source={GOALDIN_TRUCK_IMAGE} style={s.preview} resizeMode="contain" />
      </View>
      <View style={{flex:1}}>
        <Text style={s.attachedText}>GETTING WORK DONE</Text>
        <Text style={s.attachedSub}>GOAL'D IN exclusive emoji</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Remove pickup emoji" onPress={()=>onChange(value.replace(GOALDIN_TRUCK,'').replace(/ +$/,''))}>
        <Ionicons name="close-circle-outline" size={19} color={GOLD}/>
      </Pressable>
    </View>}
  </View>;
}
const s=StyleSheet.create({
  wrap:{marginTop:8,marginBottom:7},
  toggle:{flexDirection:'row',alignItems:'center',alignSelf:'flex-start',gap:5,borderColor:'#685329',borderWidth:1,borderRadius:20,paddingVertical:5,paddingHorizontal:10},
  miniTruck:{width:34,height:26}, toggleText:{color:GOLD,fontSize:10,fontWeight:'800',letterSpacing:.35},
  items:{paddingVertical:9,alignItems:'center',gap:7},
  truckButton:{width:82,height:73,borderWidth:1.5,borderColor:GOLD,backgroundColor:'#282012',borderRadius:13,alignItems:'center',justifyContent:'center'},
  truck:{height:48,width:72},truckLabel:{color:GOLD,fontSize:10,fontWeight:'900',marginTop:-2},
  item:{width:46,height:50,backgroundColor:'#211D17',borderWidth:1,borderColor:'#574729',borderRadius:13,alignItems:'center',justifyContent:'center'},
  emoji:{fontSize:26},
  attached:{marginTop:8,flexDirection:'row',alignItems:'center',gap:9,backgroundColor:'#211A10',borderColor:'#927239',borderWidth:1,borderRadius:12,paddingHorizontal:10,paddingVertical:7,width:'100%'},
  workEmblem:{width:73,height:58,borderRadius:10,backgroundColor:'#3B2C13',borderColor:'#C99A38',borderWidth:1,alignItems:'center',justifyContent:'center'},
  preview:{width:70,height:54},attachedText:{fontSize:11,color:'#F6D986',fontWeight:'900'},
  attachedSub:{color:'#C0AB80',fontSize:10,marginTop:2},
});
