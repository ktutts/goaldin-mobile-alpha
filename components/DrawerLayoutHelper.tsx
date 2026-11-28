import React, {useState} from 'react';
import {View,Text,TextInput,Pressable} from 'react-native';
const gold='#D8B24A';
export default function DrawerLayoutHelper(){
 const [open,setOpen]=useState(false);
 const [width,setWidth]=useState(''); const [depth,setDepth]=useState('');
 const [thick,setThick]=useState('0.25'); const [cols,setCols]=useState(3); const [rows,setRows]=useState(2);
 const [unit,setUnit]=useState<'in'|'cm'>('in');
 const w=Number(width),d=Number(depth),t=Number(thick);
 const valid=width.trim()!==''&&depth.trim()!==''&&thick.trim()!==''&&[w,d,t].every(n=>Number.isFinite(n)&&n>0&&n<10000)&&w>(cols-1)*t&&d>(rows-1)*t;
 const fmt=(n:number)=>String(Math.round(n*100)/100);
 const field=(label:string,value:string,change:(v:string)=>void)=><View style={{flexBasis:'45%',flexGrow:1}}><Text style={{color:'#C9C2B2',fontSize:12,marginBottom:5}}>{label} ({unit})</Text><TextInput accessibilityLabel={label} keyboardType="decimal-pad" value={value} onChangeText={change} placeholder="0" placeholderTextColor="#777" style={{color:'#FFF',borderColor:'#68542B',borderWidth:1,borderRadius:8,padding:10,marginBottom:10}}/></View>;
 const step=(label:string,value:number,change:(v:number)=>void)=><View style={{flex:1}}><Text style={{color:'#CCC',fontSize:12,marginBottom:7}}>{label}</Text><View style={{flexDirection:'row',alignItems:'center',gap:12}}><Pressable accessibilityRole="button" onPress={()=>change(Math.max(1,value-1))}><Text style={{color:gold,fontSize:24}}>−</Text></Pressable><Text style={{color:'#FFF',fontSize:17}}>{value}</Text><Pressable accessibilityRole="button" onPress={()=>change(Math.min(8,value+1))}><Text style={{color:gold,fontSize:24}}>+</Text></Pressable></View></View>;
 return <View style={{backgroundColor:'#171510',borderColor:'#6E592E',borderWidth:1,borderRadius:14,padding:14,marginBottom:15}}>
 <Pressable accessibilityRole="button" onPress={()=>setOpen(v=>!v)}><Text style={{color:gold,fontSize:13,fontWeight:'900'}}>{open?'−':'+'} DRAWER LAYOUT HELPER</Text><Text style={{color:'#BBB',fontSize:12,marginTop:6}}>Measure, divide and sketch compartments inside GOAL'D IN.</Text></Pressable>
 {open&&<View style={{marginTop:14}}><View style={{flexDirection:'row',gap:12,marginBottom:14}}>{(['in','cm'] as const).map(v=><Pressable key={v} onPress={()=>{if(unit!==v){setUnit(v);setWidth('');setDepth('');setThick('');}}} style={{borderWidth:1,borderColor:gold,borderRadius:8,padding:9,backgroundColor:unit===v?'#51411F':'transparent'}}><Text style={{color:'#FFF'}}>{v==='in'?'Inches':'Centimeters'}</Text></Pressable>)}</View>
 <Text style={{color:'#CCC',fontSize:12,marginBottom:10}}>Measure clear interior width (left to right) and depth (front to back).</Text>
 <View style={{flexDirection:'row',flexWrap:'wrap',gap:10}}>{field('Inside width',width,setWidth)}{field('Inside depth',depth,setDepth)}{field('Divider thickness',thick,setThick)}</View>
 <View style={{flexDirection:'row',gap:15,marginVertical:12}}>{step('Across',cols,setCols)}{step('Front to back',rows,setRows)}</View>
 {valid?<><Text style={{color:gold,fontWeight:'800',marginBottom:10}}>{cols*rows} compartments · {fmt((w-(cols-1)*t)/cols)} × {fmt((d-(rows-1)*t)/rows)} {unit} each</Text>
 <View style={{height:160,borderWidth:2,borderColor:gold,padding:3,gap:3,marginBottom:12}}>{Array.from({length:rows},(_,r)=><View key={r} style={{flex:1,flexDirection:'row',gap:3}}>{Array.from({length:cols},(_,c)=><View key={c} style={{flex:1,backgroundColor:'#2C261B',borderWidth:1,borderColor:'#9A7D3A',justifyContent:'center',alignItems:'center'}}><Text style={{color:'#DDD',fontSize:10}}>{r+1}.{c+1}</Text></View>)}</View>)}</View>
 <Text style={{color:'#DDD',fontSize:12,lineHeight:19}}>Approximate divider runs: {cols-1} at {fmt(d)} {unit} front-to-back; {rows-1} at {fmt(w)} {unit} side-to-side. Nominal combined length: {fmt((cols-1)*d+(rows-1)*w)} {unit}.</Text>
 <Text style={{color:'#AFA69A',fontSize:11,lineHeight:17,marginTop:10}}>Concept sketch, not a cut list. Allow for wall clearance, joints, saw kerf and material overlap. Verify actual fit before cutting.</Text></>:<Text style={{color:'#CBBE9B',fontSize:12}}>Enter positive dimensions and thickness. Dividers must fit inside the drawer.</Text>}
 <Text style={{color:'#8D887F',fontSize:11,marginTop:12}}>Measurements are temporary and are not saved to your Path.</Text></View>}
 </View>;
}
