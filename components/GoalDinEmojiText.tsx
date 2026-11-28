import { Fragment } from 'react';
import { Image, Text, View } from 'react-native';
import type { StyleProp, TextStyle } from 'react-native';
import { GOALDIN_TRUCK, GOALDIN_TRUCK_IMAGE } from '@/components/GoalDinEmojiKeyboard';

// Portable 🛻 fallback becomes the exclusive gold/black GOAL'D IN art inside
// the app. Other devices and older builds still see the standard pickup emoji.
export default function GoalDinEmojiText({ value, style, size = 34 }: {
  value: string; style?: StyleProp<TextStyle>; size?: number;
}) {
  if (!value.includes(GOALDIN_TRUCK)) return <Text style={style}>{value}</Text>;
  const parts=value.split(GOALDIN_TRUCK);
  return <View style={{flexDirection:'row',flexWrap:'wrap',alignItems:'center'}}>
    {parts.map((part,index)=><Fragment key={index}>
      {!!part && <Text style={style}>{part}</Text>}
      {index<parts.length-1 && <Image
        accessibilityLabel="GOAL’D IN black pickup — getting work done"
        source={GOALDIN_TRUCK_IMAGE} resizeMode="contain"
        style={{width:size*1.65,height:size*1.12,marginHorizontal:4}}/>}
    </Fragment>)}
  </View>;
}
