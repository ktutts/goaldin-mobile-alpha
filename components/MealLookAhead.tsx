import { useState } from 'react';
import { Pressable, StyleSheet, Text, View, TextInput, Share, Alert } from 'react-native';
import { compareMealWindow, grocerySnapshot, mealDaySnapshot } from '@/lib/mealLookAhead';
import { SupportPlan, Meal, fmt12, mealsForDay, dayLabel } from '@/lib/smartPlan';
const G='#D8B24A', T='#F4F1E8', M='#9C9A92';
function Action({label,onPress}:{label:string;onPress:()=>void}){return <Pressable accessibilityRole="button" onPress={onPress} style={s.action}><Text style={s.actionText}>{label}</Text></Pressable>}
function Choice({label,selected,onPress}:{label:string;selected:boolean;onPress:()=>void}){return <Pressable accessibilityRole="button" accessibilityState={{selected}} onPress={onPress} style={[s.choice,selected&&s.selected]}><Text style={[s.choiceText,selected&&s.selectedText]}>{label}</Text></Pressable>}
async function shareText(message:string){if(!message)return;try{await Share.share({message});}catch{Alert.alert('Could not open sharing','Your plan is unchanged. Please try again.');}}
export function MealSnapshotShare({plan,day,kind}:{plan:SupportPlan;day:number;kind:'grocery'|'menu'}){
 const [open,setOpen]=useState(false);
 const content=kind==='grocery'?grocerySnapshot(plan):mealDaySnapshot(plan.meals,day,dayLabel(plan.startDate,day));
 if(!content)return null;
 return <View style={s.panel}><Action label={open?'CLOSE PREVIEW':kind==='grocery'?'SHARE / COPY GROCERY LIST':'SHARE THIS DAY’S MENU'} onPress={()=>setOpen(v=>!v)}/>{open&&<><Text style={s.muted}>Only the text below is sent to your chosen recipient or app. This is a snapshot, not a live shared plan. Print through a compatible app if available.</Text><Text selectable style={s.body}>{content}</Text><Action label="OPEN SHARE OPTIONS" onPress={()=>void shareText(content)}/></>}</View>;
}
export function MealLookAhead({plan,day,onSwap,onPrep,onBrowse}:{plan:SupportPlan;day:number;onSwap:(meal:Meal)=>void;onPrep:(text:string)=>void;onBrowse:()=>void}){
 const [open,setOpen]=useState(false);
 const [mealId,setMealId]=useState<string|null>(null);
 const [available,setAvailable]=useState<number|null>(null);
 const [estimated,setEstimated]=useState<number|null>(null);
 const [prep,setPrep]=useState('');
 const meals=mealsForDay(plan,day);
 const meal=meals.find(m=>m.id===mealId);
 const result=compareMealWindow(available,estimated);
 const tomorrow=mealsForDay(plan,day%7+1);
 return <View style={s.panel}>
   <Action label={open?'LOOK AHEAD · CLOSE':'LOOK AHEAD · FIT MEALS TO YOUR DAY'} onPress={()=>setOpen(v=>!v)}/>
   {open&&<>
    <Text style={s.body}>Have a busy evening? Check a meal against the time you actually have.</Text>
    <Text style={s.muted}>Choose a meal. Include prep, cooking and cleanup in your estimate. Calendar is not connected.</Text>
    {meals.map(m=><Choice key={m.id} label={`${fmt12(m.time)} · ${m.title}`} selected={m.id===mealId} onPress={()=>{setMealId(m.id);setEstimated(null);}}/>)}
    {meal&&<><Text style={s.body}>Time available</Text><View style={s.row}>{[5,15,30,45,60,90].map(n=><Choice key={n} label={`${n} min`} selected={available===n} onPress={()=>setAvailable(n)}/>)}</View>
    <Text style={s.body}>Your estimated total time</Text><View style={s.row}>{[5,15,30,45,60,90,120].map(n=><Choice key={n} label={`${n} min`} selected={estimated===n} onPress={()=>setEstimated(n)}/>)}</View>
    {result==='conflict'&&<><Text style={s.body}>This meal may not fit. Prepare ahead, choose another meal or use safe, available leftovers. Nothing changes until you choose.</Text><Action label="REVIEW MEAL SWAPS" onPress={()=>onSwap(meal)}/></>}
    {result==='fits'&&<Text style={s.body}>Fits the time you entered. Allow a buffer if you need one.</Text>}</>}
    <Text style={s.body}>Need a quick backup?</Text><Text style={s.muted}>Check ready-to-eat food or safely stored leftovers you know suit your dietary needs. Browse meals if you need an alternative.</Text><Action label="BROWSE MEALS" onPress={onBrowse}/>
    <Text style={s.body}>Prepare for the next plan day</Text>
    {tomorrow.length?tomorrow.map(m=><Text key={m.id} style={s.muted}>{fmt12(m.time)} · {m.title}</Text>):<Text style={s.muted}>No meals planned.</Text>}
    <Text style={s.muted}>Need to thaw something? Allow adequate time in the refrigerator. Add a prep task only if needed.</Text>
    <TextInput accessibilityLabel="Preparation task" placeholder="e.g. Pack lunch or check freezer" placeholderTextColor={M} maxLength={160} value={prep} onChangeText={setPrep} style={s.input}/>
    {!!prep.trim()&&<Action label="ADD TO MY PREP CHECKLIST" onPress={()=>{onPrep(prep.trim());setPrep('');}}/>}
   </>}
 </View>;
}
const s=StyleSheet.create({panel:{backgroundColor:'#151515',borderColor:'#3D3420',borderWidth:1,borderRadius:12,padding:12,gap:9,marginVertical:6},action:{borderColor:G,borderWidth:1,borderRadius:9,padding:11,alignItems:'center'},actionText:{color:G,fontWeight:'700',fontSize:12,textAlign:'center'},choice:{padding:9,borderColor:'#54492C',borderWidth:1,borderRadius:8},selected:{backgroundColor:G},choiceText:{color:T,fontSize:13},selectedText:{color:'#101010'},body:{color:T,fontSize:14,lineHeight:20},muted:{color:M,fontSize:12,lineHeight:18},row:{flexDirection:'row',flexWrap:'wrap',gap:6},input:{color:T,borderColor:'#54492C',borderWidth:1,borderRadius:8,padding:10}});
