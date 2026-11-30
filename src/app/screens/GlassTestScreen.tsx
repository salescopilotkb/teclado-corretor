/**
 * Tela de teste do liquid glass (só para o teste automático no emulador, ver
 * .github/workflows/glass-test.yml): abre com keycon://glass-test, sem login.
 *
 * Mostra o plano de fundo, cards coloridos que passam por baixo da barra e a barra de
 * baixo com o VIDRO NATIVO ligado (mesmo que ele esteja desligado no app), e uma linha
 * com o estado do vidro nativo. O emulador tira prints desta tela.
 */
import React from 'react';
import { SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LiquidTabBar } from '../components/LiquidTabBar';
import { GlassScene } from '../glass/GlassScene';
import { nativeGlassAvailable } from '../glass/nativeGlass';
import { useColors } from '../../keyboard/theme';

const CARD_COLORS = ['#F17860', '#4A5F8A', '#2E8B57', '#C9A227', '#8E44AD', '#F17860', '#4A5F8A', '#2E8B57'];

export function GlassTestScreen() {
  const colors = useColors();
  const items = ['casa', 'galeria', 'atalhos', 'calendario', 'configuracoes'].map((icon, i) => ({
    key: `t${i}`,
    label: ['Início', 'Locker', 'Produtos', 'Agenda', 'Ajustes'][i],
    icon: icon as never,
    tint: (c: typeof colors) => c.primary,
    active: i === 1,
    onPress: () => {},
  }));
  return (
    <GlassScene
      style={styles.root}
      forceNativeGlass
      overlay={
        <SafeAreaView style={styles.overlay} pointerEvents="box-none">
          <LiquidTabBar items={items} />
        </SafeAreaView>
      }>
      <SafeAreaView style={styles.root}>
        <ScrollView contentContainerStyle={styles.list}>
          <Text testID="glass-test-status" style={[styles.status, { color: colors.text }]}>
            {`glass-test · vidro nativo disponível: ${nativeGlassAvailable ? 'sim' : 'não'}`}
          </Text>
          {CARD_COLORS.map((c, i) => (
            <View key={i} style={[styles.card, { backgroundColor: c }]}>
              <View style={styles.square} />
              <View style={styles.lines}>
                <View style={[styles.line, { width: '80%' }]} />
                <View style={[styles.line, { width: '55%', opacity: 0.7 }]} />
              </View>
            </View>
          ))}
        </ScrollView>
      </SafeAreaView>
    </GlassScene>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  overlay: { flex: 1, justifyContent: 'flex-end' },
  list: { padding: 16, gap: 14, paddingBottom: 40 },
  status: { fontSize: 14, fontWeight: '600', marginBottom: 8 },
  card: { height: 92, borderRadius: 20, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 14 },
  square: { width: 56, height: 56, borderRadius: 12, backgroundColor: '#FFFFFF' },
  lines: { flex: 1, gap: 10 },
  line: { height: 10, borderRadius: 5, backgroundColor: '#FFFFFF' },
});
