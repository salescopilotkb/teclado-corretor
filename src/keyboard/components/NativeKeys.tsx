/**
 * TECLADO NOVO DO iPHONE (TESTE) — Configurações do teclado › "Teclado novo (teste)".
 *
 * As teclas de letras desenhadas e tocadas pelo próprio iPhone (UIKit:
 * ios/CorretorKeyboardExtension/NativeKeys/KeyconKeysView.swift). O balão, a vibração e a
 * letra no campo saem no mesmo quadro do toque, sem esperar o JavaScript. O JS continua
 * sendo o cérebro (corretor, barra, atalhos): ver o protocolo no TypingKeyboard
 * (onNativeKey / sendHint) e no KeyconKeysView.swift.
 *
 * Só existe na extensão de teclado do iPhone; no app, no Android e na web o teclado é o clássico.
 */
import React from 'react';
import { Platform, UIManager, requireNativeComponent } from 'react-native';
import type { HostComponent, StyleProp, ViewStyle } from 'react-native';

export interface NativeKeyDef {
  id: string;
  label: string;
  icon?: string;
  kind: 'char' | 'func' | 'space' | 'enter';
  flex: number;
  action: { t: string; v?: string; to?: string };
  letter?: string;
}

/** Tudo o que as teclas nativas precisam para ficarem iguais às do teclado clássico. */
export interface NativeKeysConfig {
  lang: string;
  layers: Record<'alpha' | 'numeric' | 'symbols', NativeKeyDef[][]>;
  accents: Record<string, string[]>;
  icons: Record<string, unknown>;
  style: Record<string, unknown>;
  feedback: { level: number; sound: boolean };
  timing: Record<string, number>;
  cursor: Record<string, number>;
  snap: string;
  sampleEvery: number;
}

interface Props {
  style?: StyleProp<ViewStyle>;
  config: NativeKeysConfig;
}

const NAME = 'KeyconKeysView';

let available: boolean | null = null;
/** As teclas nativas existem aqui? (só na extensão de teclado do iPhone) */
export function nativeKeysAvailable(): boolean {
  if (available === null) {
    try {
      available = Platform.OS === 'ios' && !!UIManager.getViewManagerConfig?.(NAME);
    } catch {
      available = false;
    }
  }
  return available;
}

let Native: HostComponent<Props> | null = null;

export function NativeKeys(props: Props) {
  if (!Native) Native = requireNativeComponent<Props>(NAME);
  return <Native {...props} />;
}
