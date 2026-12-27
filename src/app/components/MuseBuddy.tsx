/** O personagem do convite do Muse: um balão de conversa de vidro coral, nosso (o boneco do Muse é da Meta). */
import React, { memo, useState } from 'react';
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';

const BALLOON = 'M50 12c23 0 39 14 39 33S73 78 50 78c-4 0-8-.4-11-1.2L23 86l3.500-14.500C17 66 11 56.500 11 45c0-19 16-33 39-33z';
let seq = 0;

export const MuseBuddy = memo(({ size = 64 }: { size?: number }) => {
  const [id] = useState(() => `muse-${++seq}`);
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Defs>
        <LinearGradient id={`${id}-v`} x1="0" y1="0" x2="0.7" y2="1">
          <Stop offset="0" stopColor="#FFC9BB" />
          <Stop offset="0.45" stopColor="#F17860" />
          <Stop offset="1" stopColor="#B9573F" />
        </LinearGradient>
        <RadialGradient id={`${id}-l`} cx="0.3" cy="0.2" rx="0.7" ry="0.7">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.65} />
          <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Ellipse cx="50" cy="91" rx="26" ry="4" fill="#000000" opacity={0.3} />
      <Path d={BALLOON} fill={`url(#${id}-v)`} />
      <Path d={BALLOON} fill={`url(#${id}-l)`} stroke="#FFE1D8" strokeWidth={1.5} />
      <Ellipse cx="37" cy="44" rx="4.6" ry="6" fill="#241512" />
      <Ellipse cx="63" cy="44" rx="4.6" ry="6" fill="#241512" />
      <Circle cx="38.6" cy="41.6" r="1.6" fill="#FFFFFF" />
      <Circle cx="64.6" cy="41.6" r="1.6" fill="#FFFFFF" />
      <Path d="M42 56q8 7 16 0" fill="none" stroke="#241512" strokeWidth={3} strokeLinecap="round" />
    </Svg>
  );
});
