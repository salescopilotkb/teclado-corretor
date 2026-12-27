/**
 * O cartão do Muse no Início. Sem ligação: "Conectar" (abre a folha com a frase e leva ao app do
 * Muse). Com ligação: o mesmo cartão leva à conversa no WhatsApp; tocar no cartão mostra o que o
 * Muse pode fazer e o Desconectar. Sem o servidor do Muse, ou na conta de quem é da equipe, some.
 */
import React, { useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { t } from '../../i18n';
import { brand, makeStyles, onCoralText, radius, spacing, useColors } from '../../keyboard/theme';
import { disconnectMuse, MUSE_CONNECT_LINK, museSentence, openMuseToConnect, openWhatsApp, useBusy, useMuse } from '../../muse/muse';
import { usePlan } from '../../plans/usePlan';
import { GlowCard } from './GlowCard';
import { MuseBuddy } from './MuseBuddy';
import { Button } from './ui';

const toWhatsApp = () => {
  openWhatsApp().catch(() => Alert.alert(t('Atenção'), t('Não foi possível abrir o WhatsApp neste celular.')));
};
const toMuse = () => {
  openMuseToConnect().catch(() => Alert.alert(t('Atenção'), t('Não foi possível abrir o Muse neste celular.')));
};

export function MuseCard() {
  const colors = useColors();
  const styles = useStyles();
  const status = useMuse();
  const plan = usePlan();
  const narrow = useWindowDimensions().width < 380;
  const [open, setOpen] = useState(false);
  if (!status || plan.role === 'dependent') return null;

  const on = status.conectado;
  const title = on ? t('Muse conectado') : t('Fale e o KEYCON salva');
  const text = t('Por áudio, texto ou foto');
  // Aprovado pela Meta: o botão vai direto ao Muse, sem a folha da frase
  const connect = MUSE_CONNECT_LINK ? toMuse : () => setOpen(true);
  return (
    <>
      <GlowCard variant="hero" radius={20} glow={0.9} contentStyle={[styles.card, narrow && styles.cardNarrow]}>
        <Pressable
          testID="home-muse-card"
          accessibilityRole="button"
          accessibilityLabel={`${title}. ${text}`}
          onPress={() => setOpen(true)}
          style={({ pressed }) => [styles.info, pressed && styles.pressed]}>
          <MuseBuddy size={narrow ? 46 : 58} />
          <View style={styles.copy}>
            <View style={styles.titleRow}>
              {on && <View style={styles.dot} />}
              <Text style={styles.title} numberOfLines={2}>
                {title}
              </Text>
            </View>
            <Text style={styles.text} numberOfLines={2}>
              {text}
            </Text>
          </View>
        </Pressable>
        <Pressable
          testID={on ? 'home-muse-whatsapp' : 'home-muse-connect'}
          accessibilityRole="button"
          onPress={on ? toWhatsApp : connect}
          style={({ pressed }) => [styles.cta, narrow && styles.ctaNarrow, pressed && styles.pressed]}>
          <Text style={styles.ctaText} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8}>
            {on ? t('Conversar no WhatsApp') : t('Conectar com o Muse')}
          </Text>
        </Pressable>
      </GlowCard>
      <Modal transparent animationType="slide" visible={open} onRequestClose={() => setOpen(false)} statusBarTranslucent>
        <View style={styles.back}>
          <Pressable style={styles.fill} accessibilityLabel={t('Fechar')} onPress={() => setOpen(false)} />
          <View style={[styles.sheet, { backgroundColor: colors.canvas }]}>
            <ScrollView contentContainerStyle={styles.sheetContent} bounces={false}>
              <MuseBuddy size={72} />
              {on ? <Connected status={status.conexoes} onClose={() => setOpen(false)} /> : <Connect />}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

/** Enquanto o KEYCON não está na lista do Muse: a frase vai copiada, a pessoa cola e envia. */
function Connect() {
  const styles = useStyles();
  return (
    <>
      <Text style={styles.sheetTitle}>{t('Cole a frase no Muse e envie')}</Text>
      <Text style={styles.sheetText}>{t('Ela já vai copiada. Depois toque em Conectar no Muse e em Permitir no KEYCON.')}</Text>
      <Text style={styles.sentence}>{museSentence()}</Text>
      <View style={styles.wide}>
        <Button testID="muse-open" label={t('Copiar e abrir o Muse')} onPress={toMuse} />
      </View>
    </>
  );
}

function Connected({ status, onClose }: { status: Array<{ cria_itens: boolean; ve_clientes: boolean }>; onClose: () => void }) {
  const styles = useStyles();
  const [busy, run] = useBusy();
  const creates = status.some(c => c.cria_itens);
  const clients = status.some(c => c.ve_clientes);
  const confirm = () =>
    Alert.alert(t('Desconectar o Muse?'), t('Ele para de ver e salvar no seu KEYCON agora. O que ele já salvou continua aqui.'), [
      { text: t('Cancelar'), style: 'cancel' },
      {
        text: t('Desconectar'),
        style: 'destructive',
        onPress: () => {
          run(disconnectMuse)
            .then(onClose)
            .catch(() => Alert.alert(t('Atenção'), t('Não desconectou. Verifique a internet e tente de novo.')));
        },
      },
    ]);
  return (
    <>
      <Text style={styles.sheetTitle}>{t('Muse conectado')}</Text>
      <Text style={styles.sheetText}>
        {creates ? t('Ele salva no KEYCON o que você pedir e responde sobre o que já está lá.') : t('Ele responde sobre o que está no KEYCON, mas não salva nada.')}{' '}
        {clients ? t('Ele vê os seus clientes.') : t('Ele não vê os seus clientes.')}
      </Text>
      <Text style={styles.sheetText}>{t('No WhatsApp, toque na conversa do Muse. Se ela não aparecer, ligue o WhatsApp dentro do app do Muse, uma vez só.')}</Text>
      <View style={styles.wide}>
        <Button testID="muse-whatsapp" label={t('Conversar no WhatsApp')} onPress={toWhatsApp} />
        <Button testID="muse-disconnect" label={t('Desconectar')} variant="danger" loading={busy} onPress={confirm} />
      </View>
    </>
  );
}

const useStyles = makeStyles(colors => ({
  pressed: { opacity: 0.8 },
  fill: { flex: 1 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 84, paddingVertical: 10, paddingLeft: 10, paddingRight: 12 },
  cardNarrow: { gap: 8, paddingLeft: 8, paddingRight: 10 },
  info: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  copy: { flex: 1, gap: 2 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.success },
  title: { flexShrink: 1, fontSize: 16, lineHeight: 20, fontWeight: '700', letterSpacing: -0.2, color: colors.text },
  text: { fontSize: 12.5, lineHeight: 17, color: colors.textSecondary },
  cta: {
    width: 122,
    minHeight: 48,
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
    backgroundColor: brand.coral,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.35)',
  },
  ctaNarrow: { width: 104 },
  ctaText: { ...onCoralText, textAlign: 'center', fontSize: 13.5, lineHeight: 17, fontWeight: '700', color: '#FFFFFF' },
  back: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.6)' },
  sheet: { maxHeight: '88%', borderTopLeftRadius: 28, borderTopRightRadius: 28, borderTopWidth: 1, borderColor: brand.coral, overflow: 'hidden' },
  sheetContent: { alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.xl, paddingTop: spacing.xl, paddingBottom: 40 },
  sheetTitle: { fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.3, textAlign: 'center', color: colors.text },
  sheetText: { fontSize: 15, lineHeight: 21, textAlign: 'center', color: colors.textSecondary },
  sentence: { width: '100%', padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.primary, fontSize: 14, lineHeight: 20, color: colors.text },
  wide: { width: '100%', gap: spacing.sm, marginTop: spacing.xs },
}));
