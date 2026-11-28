import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, Text, View } from 'react-native';
export function KeyboardModalBody({ children, typingBar = false }: { children: ReactNode; typingBar?: boolean }) {
 const [keyboardVisible, setKeyboardVisible] = useState(false);
 useEffect(() => {
   if (!typingBar) return;
   const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
   const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
   return () => { show.remove(); hide.remove(); };
 }, [typingBar]);
 return <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
   {typingBar ? <View style={{flex:1}}>{children}</View> : children}
   {typingBar && keyboardVisible && <View style={{backgroundColor:'#17140D',borderTopWidth:1,borderTopColor:'#5C4C2F',paddingHorizontal:14}}><DoneTyping/></View>}
 </KeyboardAvoidingView>;
}
export function DoneTyping() {
 return <Pressable accessibilityRole="button" accessibilityLabel="Dismiss keyboard without closing" onPress={Keyboard.dismiss} style={{alignSelf:'flex-end',paddingVertical:9,paddingHorizontal:6}}><Text style={{color:'#E8BA58',fontWeight:'800',fontSize:11}}>DONE TYPING</Text></Pressable>;
}
