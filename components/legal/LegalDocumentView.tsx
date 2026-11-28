import { ScrollView, Text, View } from 'react-native';
import { LEGAL_CONTACT, LEGAL_EFFECTIVE, LEGAL_ENTITY, PRIVACY, TERMS, type LegalSection } from '@/lib/legal/legalCopy';
const GOLD='#EDBC58',TEXT='#EFE5D5',MUTED='#B7A890';
export type DocumentKind='terms'|'privacy';
export function LegalDocumentView({kind}:{kind:DocumentKind}){
  const sections: LegalSection[]=kind==='terms'?TERMS:PRIVACY;
  return <ScrollView accessibilityLabel={kind==='terms'?'Terms of Service':'Privacy Policy'}
    style={{flex:1}} contentContainerStyle={{paddingHorizontal:18,paddingBottom:40,gap:15}}>
    <Text style={{color:GOLD,fontSize:12,fontWeight:'900'}}>GOAL'D IN · {LEGAL_ENTITY}</Text>
    <Text style={{color:TEXT,fontSize:25,fontWeight:'900'}}>{kind==='terms'?'Terms of Service':'Privacy Policy'}</Text>
    <Text style={{color:MUTED,fontSize:12}}>Effective {LEGAL_EFFECTIVE} · DRAFT FOR LEGAL REVIEW</Text>
    {sections.map((s,i)=><View key={i} style={{gap:5}}>
      <Text style={{color:GOLD,fontWeight:'800',fontSize:14}}>{s.heading}</Text>
      <Text style={{color:TEXT,lineHeight:22,fontSize:13}}>{s.body}</Text>
    </View>)}
    <Text style={{color:MUTED,fontSize:12}}>Questions? {LEGAL_CONTACT}</Text>
  </ScrollView>;
}
