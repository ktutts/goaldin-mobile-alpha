import React from 'react';
import {Pressable,StyleSheet,Text,TextInput,View} from 'react-native';
import {exampleProgram,maxProgramStages,stageKinds,stageKindLabels,stagePurposes,validateProgram} from '../packages/zoned-in-engine/core/program';
import type {ProgramStage} from '../packages/zoned-in-engine/core/program';
import {purposeInfo} from '../packages/zoned-in-engine/core/workoutTemplates';
const gold='#E5BD65';
export default function WorkoutStudio({stages,onChange,onClose}:{stages:ProgramStage[];onChange:(s:ProgramStage[])=>void;onClose:()=>void}){
 const update=(i:number,patch:Partial<ProgramStage>)=>onChange(stages.map((s,j)=>i===j?{...s,...patch}:s));
 const move=(i:number,d:number)=>{const a=stages.slice();[a[i],a[i+d]]=[a[i+d],a[i]];onChange(a);};
 const btn=(label:string,fn:()=>void,disabled=false,selected=false)=><Pressable accessibilityRole="button" accessibilityState={{disabled,selected}} disabled={disabled} onPress={fn} style={[s.btn,disabled&&{opacity:.35},selected&&{backgroundColor:'#45351B'}]}><Text style={s.action}>{label}</Text></Pressable>;
 return <View style={s.panel}><Text style={s.title}>WORKOUT STUDIO</Text><Text style={s.caption}>Build a timed program. Choose purpose, exercise, rest and optional spoken cue. Your HR target stays personal.</Text>
 <View style={s.row}>{btn('QUICK TIMER',onClose)}{btn('BLUE RESISTANCE EXAMPLE',()=>onChange(exampleProgram.map(x=>({...x}))))}</View>
 {stages.map((stage,i)=><View key={i} style={s.card}><View style={s.row}><Text style={[s.title,{flex:1}]}>{i+1} · {stageKindLabels[stage.kind]}</Text>{btn('↑',()=>move(i,-1),i===0)}{btn('↓',()=>move(i,1),i===stages.length-1)}{btn('REMOVE',()=>onChange(stages.filter((_,j)=>j!==i)))}</View>
 <View style={s.row}>{stageKinds.map(k=><React.Fragment key={k}>{btn(stageKindLabels[k],()=>update(i,{kind:k}),false,stage.kind===k)}</React.Fragment>)}</View>
 <TextInput accessibilityLabel={'Stage '+(i+1)+' exercise'} style={s.input} value={stage.label} maxLength={28} onChangeText={label=>update(i,{label})} placeholder="Exercise / stage name" placeholderTextColor="#999"/>
 <Text style={s.caption}>Duration (seconds)</Text><TextInput accessibilityLabel={'Stage '+(i+1)+' seconds'} keyboardType="number-pad" style={s.input} value={stage.seconds} maxLength={4} onChangeText={seconds=>update(i,{seconds})}/>
 <View style={s.row}>{stagePurposes.map(p=><Pressable key={p} accessibilityRole="button" accessibilityState={{selected:p===stage.purpose}} onPress={()=>update(i,{purpose:p})} style={[s.btn,p===stage.purpose&&{backgroundColor:'#45351B',borderColor:purposeInfo[p].color}]}><Text style={[s.action,{color:purposeInfo[p].color}]}>{purposeInfo[p].label}</Text></Pressable>)}</View>
 <TextInput accessibilityLabel={'Stage '+(i+1)+' spoken cue'} style={s.input} value={stage.cue} maxLength={40} onChangeText={cue=>update(i,{cue})} placeholder="Optional cue / reps" placeholderTextColor="#999"/>
 </View>)}
 {btn('ADD STAGE',()=>onChange([...stages,{kind:'strength',purpose:'base',label:'New stage',seconds:'60',cue:''}]),stages.length>=maxProgramStages)}
 <Text style={s.caption}>{validateProgram(stages)?`${stages.length} stages · ${Math.floor(stages.reduce((n,x)=>n+Number(x.seconds),0)/60)} min ${stages.reduce((n,x)=>n+Number(x.seconds),0)%60} sec`:'Each stage needs a name and 5–3600 seconds.'} · Save or share under Workouts.</Text></View>;
}
const s=StyleSheet.create({panel:{gap:8,borderWidth:1,borderColor:'#806737',padding:10,borderRadius:12},card:{gap:6,backgroundColor:'#191611',padding:8,borderRadius:8},title:{color:gold,fontWeight:'800',fontSize:13},caption:{color:'#C0B9AB',fontSize:12},row:{flexDirection:'row',flexWrap:'wrap',gap:5,alignItems:'center'},btn:{padding:7,borderRadius:7,borderWidth:1,borderColor:'#806737'},action:{color:gold,fontWeight:'700',fontSize:11},input:{color:'#FFF',borderWidth:1,borderColor:'#665331',borderRadius:8,padding:8}});
