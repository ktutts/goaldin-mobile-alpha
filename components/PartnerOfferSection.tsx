import { useMemo } from 'react';
import { Alert, Linking, Platform, Pressable, Text, View } from 'react-native';
import { AFFILIATE_DISCLOSURE, eligiblePartnerOffers, sensitiveCommercialContext, type ResourceTheme, type ClientPlatform } from '@/lib/monetization/partnerOffers';
const GOLD='#E8BA58',CREAM='#F1E2C9',MUTED='#BAA98D',EDGE='#5E4B2E';
/** Appears only if at least one program-approved partner offer exists for this topic.
 * Never share the person's goal, WHY, health, or Circle context with a merchant.
 * No click tracking, redirects, or auto-open; user initiates the external visit.
 */
export default function PartnerOfferSection({theme,subject}:{theme:ResourceTheme;subject:string}){
  const platform:ClientPlatform=Platform.OS==='android'?'android':Platform.OS==='ios'?'ios':'web';
  const offers=useMemo(()=>sensitiveCommercialContext(subject)?[]:eligiblePartnerOffers(theme,platform,new Date().toISOString()),[theme,platform,subject]);
  if(!offers.length)return null;
  return <View style={{gap:9,marginTop:5}}>
    <Text style={{color:GOLD,fontWeight:'900',fontSize:12}}>OPTIONAL PARTNER OPTIONS</Text>
    <Text style={{color:MUTED,fontSize:11}}>These never outrank regular resources because of a commission. Only choose what fits.</Text>
    {offers.map(offer=><View key={offer.id} style={{backgroundColor:'#191610',borderColor:EDGE,borderWidth:1,borderRadius:12,padding:11,gap:7}}>
      <Text style={{color:CREAM,fontWeight:'800',fontSize:13}}>{offer.title}</Text>
      <Text style={{color:MUTED,fontSize:11}}>{offer.merchant} · Why it may fit: {offer.why}</Text>
      <Text style={{color:CREAM,fontSize:12}}>{offer.summary}</Text>
      <Text style={{color:GOLD,fontSize:11,fontWeight:'700'}}>{AFFILIATE_DISCLOSURE}</Text>
      <Pressable accessibilityRole="link" onPress={()=>{
        Alert.alert('Opening a partner website',AFFILIATE_DISCLOSURE,[{text:'Cancel',style:'cancel'},{text:'Open',onPress:()=>{void Linking.openURL(offer.destinationUrl).catch(()=>Alert.alert('Could not open link','Please check again later.'));}}]);
      }} style={{borderWidth:1,borderColor:GOLD,padding:10,borderRadius:8}}>
        <Text style={{color:GOLD,textAlign:'center',fontWeight:'900',fontSize:11}}>VISIT PARTNER WEBSITE ↗</Text>
      </Pressable>
    </View>)}
  </View>;
}
