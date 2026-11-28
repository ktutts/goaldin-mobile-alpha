import type { ReactNode } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, Text } from 'react-native';
export function KeyboardModalBody({ children }: { children: ReactNode }) {
 return <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>{children}</KeyboardAvoidingView>;
}
export function DoneTyping() {
 return <Pressable accessibilityRole="button" accessibilityLabel="Dismiss keyboard without closing" onPress={Keyboard.dismiss} style={{alignSelf:'flex-end',paddingVertical:9,paddingHorizontal:6}}><Text style={{color:'#E8BA58',fontWeight:'800',fontSize:11}}>DONE TYPING</Text></Pressable>;
}
