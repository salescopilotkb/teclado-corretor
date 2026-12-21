/** Web: as teclas nativas do iPhone (teclado novo, teste) não existem; o teclado é o clássico. */
import type { StyleProp, ViewStyle } from 'react-native';

export type NativeKeysConfig = Record<string, unknown>;

export const nativeKeysAvailable = () => false;

export function NativeKeys(_props: { style?: StyleProp<ViewStyle>; config: NativeKeysConfig }) {
  return null;
}
