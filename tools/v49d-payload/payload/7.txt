import { Text, View } from 'react-native';
import BrandCrown from '@/components/BrandCrown';
export default function CheckinReceipt({ savedAt }: { savedAt?: string }) {
 const date = savedAt ? new Date(savedAt) : null;
 return <View accessibilityLiveRegion="polite" accessible accessibilityLabel="Check-in complete, saved" style={{marginTop:12,padding:12,borderWidth:1,borderColor:'#B28C46',borderRadius:13,backgroundColor:'#282015',flexDirection:'row',gap:10,alignItems:'center'}}><BrandCrown size={30}/><View style={{flex:1}}><Text style={{color:'#F4D18A',fontWeight:'900',fontSize:13}}>CHECK-IN COMPLETE ✓</Text><Text style={{color:'#EFE3CF',fontSize:12,marginTop:4}}>{savedAt ? 'Saved on this device' : 'Check-in saved'}{date && !isNaN(date.getTime()) ? ` · ${date.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})}` : ''}. Keep going.</Text></View></View>;
}
