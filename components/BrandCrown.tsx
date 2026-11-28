// GOALDIN_V44_BRANDED_CROWNS — one official GOAL’D IN crown asset everywhere.
import React from 'react';
import { Image, type ImageStyle, type StyleProp } from 'react-native';

type Props = { size?: number; style?: StyleProp<ImageStyle> };
export default function BrandCrown({ size = 22, style }: Props) {
  return <Image
    source={require('../assets/images/goaldin-crown-transparent.png')}
    resizeMode="contain"
    accessible={false}
    style={[{ width: size, height: size }, style]}
  />;
}
