import { Pressable, SafeAreaView, Text } from 'react-native';
import { router } from 'expo-router';
import { LegalDocumentView } from '@/components/legal/LegalDocumentView';
export default function PrivacyScreen(){return <SafeAreaView style={{flex:1,backgroundColor:'#0A0908'}}>
 <Pressable accessibilityRole="button" onPress={()=>router.back()} style={{padding:18}}><Text style={{color:'#E8BA58'}}>‹ BACK</Text></Pressable>
 <LegalDocumentView kind="privacy"/>
 </SafeAreaView>}
