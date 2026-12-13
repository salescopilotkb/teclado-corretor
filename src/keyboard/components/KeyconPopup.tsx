/**
 * Janela do KEYCON: abre ao tocar no K do menu do teclado.
 *  - idioma de digitação (corretor e sugestões): English, Português, Español;
 *  - Traduzir (o painel de tradução);
 *  - Ditar por voz.
 *
 * Fundo cinza sólido (sem transparência) e uma borda fina em degradê cinza e laranja que
 * fica girando em volta da janela. Tocar fora fecha.
 */
import React, { memo, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { LANGUAGES, getTypingLanguage, onTypingLanguageChange, t } from '../../i18n';
import type { Lang } from '../../i18n';
import { chooseTypingLanguage } from '../keyboardSettings';
import { brand, makeStyles, useColors } from '../theme';
import type { IconName } from './Icon';
import { Icon } from './Icon';
import { KeyconMark } from './KeyconLogo';

/** Uma volta da borda. */
const SPIN_MS = 3200;
/** Espessura da borda. */
const BORDER = 1.5;
const RADIUS = 20;

interface Props {
  /** Distância do topo do teclado (logo abaixo do menu). */
  top: number;
  onClose: () => void;
  /** Sem tradutor ou ditado no aparelho, o botão não aparece. */
  onTranslate?: () => void;
  onDictate?: () => void;
}

export const KeyconPopup = memo(({ top, onClose, onTranslate, onDictate }: Props) => {
  const colors = useColors();
  const styles = useStyles();
  const dark = colors.scheme === 'dark';
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [lang, setLang] = useState<Lang>(getTypingLanguage);
  useEffect(() => onTypingLanguageChange(setLang), []);

  // A borda girando: um quadrado com o degradê, maior que a janela, gira atrás dela
  const spin = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(spin, { toValue: 1, duration: SPIN_MS, easing: Easing.linear, useNativeDriver: Platform.OS !== 'web' }),
    );
    loop.start();
    return () => loop.stop();
  }, [spin]);
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const side = size.w + size.h;
  const gray = dark ? '#5B606C' : '#B4B9C3';

  return (
    <View style={StyleSheet.absoluteFill} testID="keycon-popup-layer">
      {/* Tocar fora fecha */}
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t('Fechar')} />
      <View
        testID="keycon-popup"
        style={[styles.frame, { top }]}
        onLayout={e => {
          const { width: w, height: h } = e.nativeEvent.layout;
          setSize(s => (s.w === w && s.h === h ? s : { w, h }));
        }}>
        {side > 0 && (
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute',
              width: side,
              height: side,
              left: (size.w - side) / 2,
              top: (size.h - side) / 2,
              transform: [{ rotate }],
            }}>
            <Svg width={side} height={side}>
              <Defs>
                <LinearGradient id="keycon-popup-border" x1="0" y1="0" x2="1" y2="0">
                  <Stop offset={0} stopColor={gray} />
                  <Stop offset={0.3} stopColor={gray} />
                  <Stop offset={0.5} stopColor={brand.coral} />
                  <Stop offset={0.7} stopColor={gray} />
                  <Stop offset={1} stopColor={gray} />
                </LinearGradient>
              </Defs>
              <Rect x={0} y={0} width={side} height={side} fill="url(#keycon-popup-border)" />
            </Svg>
          </Animated.View>
        )}
        <View style={styles.body}>
          <View style={styles.header}>
            <KeyconMark size={18} />
            <Text style={styles.title}>KEYCON</Text>
            <Pressable hitSlop={10} onPress={onClose} accessibilityRole="button" accessibilityLabel={t('Fechar')} style={styles.close}>
              <View>
                <Icon name="fechar" size={18} color={colors.textSecondary} />
              </View>
            </Pressable>
          </View>

          <Text style={styles.section}>{t('Idioma de digitação')}</Text>
          <View style={styles.langRow}>
            {LANGUAGES.map(l => {
              const on = l.id === lang;
              return (
                <Pressable
                  key={l.id}
                  testID={`popup-lang-${l.id}`}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  onPress={() => chooseTypingLanguage(l.id)}
                  style={({ pressed }) => [styles.lang, on && styles.langOn, pressed && styles.pressed]}>
                  <Text style={[styles.langText, on && styles.langTextOn]} numberOfLines={1}>
                    {l.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {(onTranslate || onDictate) && (
            <View style={styles.actions}>
              {onTranslate && <Action icon="traduzir" label={t('Traduzir')} testID="popup-translate" onPress={onTranslate} />}
              {onDictate && <Action icon="audio" label={t('Ditar por voz')} testID="popup-dictate" onPress={onDictate} />}
            </View>
          )}
        </View>
      </View>
    </View>
  );
});

function Action({ icon, label, onPress, testID }: { icon: IconName; label: string; onPress: () => void; testID: string }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable testID={testID} accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
      <View style={styles.actionIcon}>
        <Icon name={icon} size={20} color="#FFFFFF" />
      </View>
      <Text style={[styles.actionText, { color: colors.text }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const useStyles = makeStyles(colors => {
  const dark = colors.scheme === 'dark';
  // Cinza sólido, sem transparência
  const solid = dark ? '#2B2E36' : '#E7E9ED';
  const text = dark ? '#F5F6F8' : '#1B1E26';
  return {
    frame: {
      position: 'absolute',
      left: 8,
      right: 8,
      maxWidth: 380,
      borderRadius: RADIUS,
      padding: BORDER,
      overflow: 'hidden',
      backgroundColor: solid,
      shadowColor: '#000',
      shadowOpacity: 0.45,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 6 },
      elevation: 12,
    },
    body: {
      borderRadius: RADIUS - BORDER,
      backgroundColor: solid,
      paddingHorizontal: 14,
      paddingTop: 10,
      paddingBottom: 14,
      gap: 8,
    },
    header: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 2 },
    title: { flex: 1, color: text, fontSize: 15, fontWeight: '700', letterSpacing: 1 },
    close: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
    section: { color: dark ? '#B9BFCC' : '#4A5160', fontSize: 12, fontWeight: '600' },
    langRow: { flexDirection: 'row', gap: 6 },
    lang: {
      flex: 1,
      height: 36,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      borderWidth: 1,
      borderColor: dark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(27, 30, 38, 0.14)',
      backgroundColor: dark ? '#363A44' : '#F6F7F9',
    },
    langOn: { backgroundColor: brand.coral, borderColor: 'rgba(255, 200, 185, 0.9)' },
    langText: { color: text, fontSize: 13, fontWeight: '600' },
    langTextOn: { color: '#FFFFFF' },
    actions: { flexDirection: 'row', gap: 8, marginTop: 4 },
    action: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      height: 48,
      paddingHorizontal: 10,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: dark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(27, 30, 38, 0.14)',
      backgroundColor: dark ? '#363A44' : '#F6F7F9',
    },
    actionIcon: {
      width: 30,
      height: 30,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: brand.coral,
    },
    actionText: { flex: 1, fontSize: 14, fontWeight: '600' },
    pressed: { opacity: 0.7 },
  };
});
