/**
 * Barra de baixo do app: uma barra de vidro escura com cantos bem arredondados e os
 * 7 itens lado a lado (Início, Locker, Produtos, Atalhos, Agenda, CRM, Ajustes). O item
 * aberto fica coral, com um tracinho coral embaixo do nome.
 */
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Icon } from '../../keyboard/components/Icon';
import type { IconName } from '../../keyboard/components/Icon';
import { brand, glassBorder, makeStyles, spacing, useColors } from '../../keyboard/theme';
import type { Palette } from '../../keyboard/theme';
import { GlassPane } from '../glass/GlassPane';

export interface TabBarItem {
  key: string;
  label: string;
  icon: IconName;
  tint: (colors: Palette) => string;
  active: boolean;
  onPress: () => void;
  onLongPress?: () => void;
  testID?: string;
}

/** Cantos da barra (um retângulo bem arredondado, como no layout). */
export const TAB_BAR_RADIUS = 30;
/** Folga entre a borda da barra e os botões. */
const BAR_PADDING = 6;
/** Altura de cada botão: ícone, nome e o tracinho do item aberto. */
const SLOT_HEIGHT = 56;
/** Distância da barra até a borda de baixo da tela. */
const BAR_BOTTOM = spacing.sm;
/**
 * Quanto as telas precisam de espaço livre no fim da rolagem para o último item
 * parar acima da barra (a barra flutua por cima das telas).
 */
export const TAB_BAR_SPACE = SLOT_HEIGHT + BAR_PADDING * 2 + BAR_BOTTOM + spacing.lg;

/**
 * A barra flutua por cima das telas (GlassScene `overlay`). Com o vidro nativo
 * (Android 13+), a GPU deforma o que rola por trás dela a cada quadro.
 */
export function LiquidTabBar({ items }: { items: TabBarItem[] }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <GlassPane
      radius={TAB_BAR_RADIUS}
      tint={colors.scheme === 'dark' ? '#14161D' : '#FFFFFF'}
      tintStrength={colors.scheme === 'dark' ? 0.55 : 0.3}
      depth={1.2}
      chroma={0.012}
      floating
      style={styles.bar}
      fallbackStyle={styles.barFallback}>
      {items.map(item => {
        const color = item.active ? colors.primary : colors.textSecondary;
        return (
          <Pressable
            key={item.key}
            testID={item.testID}
            accessibilityRole="button"
            accessibilityLabel={item.label}
            accessibilityState={{ selected: item.active }}
            onPress={item.onPress}
            onLongPress={item.onLongPress}
            delayLongPress={400}
            style={({ pressed }) => [styles.slot, pressed && styles.slotPressed]}>
            <Icon name={item.icon} size={22} color={color} strokeWidth={1.8} />
            <Text
              style={[styles.label, item.active && styles.labelActive]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}>
              {item.label}
            </Text>
            <View style={[styles.indicator, item.active && styles.indicatorActive]} />
          </Pressable>
        );
      })}
    </GlassPane>
  );
}

const useStyles = makeStyles(colors => ({
  bar: {
    flexDirection: 'row',
    marginHorizontal: spacing.md,
    marginBottom: BAR_BOTTOM,
    paddingHorizontal: BAR_PADDING,
    paddingVertical: BAR_PADDING,
    borderRadius: TAB_BAR_RADIUS,
  },
  /** Sem o vidro do Skia: fundo escuro translúcido, borda clara fina e sombra. */
  barFallback: {
    backgroundColor: colors.scheme === 'dark' ? 'rgba(24, 26, 33, 0.92)' : 'rgba(255, 255, 255, 0.9)',
    ...glassBorder(colors),
    borderWidth: 1,
    borderColor: colors.scheme === 'dark' ? 'rgba(255, 255, 255, 0.09)' : 'rgba(36, 40, 51, 0.08)',
    borderTopColor: colors.scheme === 'dark' ? 'rgba(255, 255, 255, 0.16)' : 'rgba(255, 255, 255, 1)',
    shadowColor: '#000',
    shadowOpacity: colors.scheme === 'dark' ? 0.5 : 0.12,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  slot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 3,
    height: SLOT_HEIGHT,
    paddingHorizontal: 1,
    paddingBottom: 2,
  },
  slotPressed: { transform: [{ scale: 0.94 }] },
  label: { fontSize: 10.5, lineHeight: 13, fontWeight: '500', color: colors.textSecondary },
  labelActive: { color: colors.primaryText, fontWeight: '700' },
  /** Tracinho embaixo do item aberto (os outros guardam o espaço, sem cor). */
  indicator: { width: 24, height: 3, borderRadius: 2, marginTop: 2, backgroundColor: 'transparent' },
  indicatorActive: {
    backgroundColor: brand.coral,
    shadowColor: brand.coral,
    shadowOpacity: 0.8,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 },
  },
}));
