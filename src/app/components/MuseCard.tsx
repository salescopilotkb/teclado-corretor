/**
 * O cartão do Muse no Início. Sem ligação: "Conectar" (a folha onde a pessoa permite e vai ao
 * Muse com a frase copiada). Com ligação: o mesmo cartão leva à conversa no WhatsApp; tocar no cartão mostra o que o
 * Muse pode fazer e o Desconectar. É de toda conta (principal, afiliado e grátis): o que o plano não tem, o
 * servidor recusa e o Muse explica. Sem o servidor do Muse, some.
 */
import React, { Fragment, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Alert, Modal, Platform, Pressable, ScrollView, Switch, Text, useWindowDimensions, View } from 'react-native';
import { t } from '../../i18n';
import { brand, makeStyles, onCoralText, spacing, useColors } from '../../keyboard/theme';
import { allowAndOpenMuse, disconnectMuse, installedWhatsApps, MUSE_CONNECT_LINK, openMuse, openMuseChat, useBusy, useMuse } from '../../muse/muse';
import type { WhatsApp } from '../../muse/muse';
import { usePlan } from '../../plans/usePlan';
import { GlowCard } from './GlowCard';
import { MuseBuddy } from './MuseBuddy';
import { Button } from './ui';

/** Abre a conversa com o Muse. Quem tem os dois WhatsApps escolhe em qual. */
const toWhatsApp = async () => {
  const failed = () => Alert.alert(t('Atenção'), t('Não foi possível abrir o WhatsApp neste celular.'));
  const go = (which: WhatsApp) => openMuseChat(which).catch(failed);
  const installed = await installedWhatsApps().catch(() => []);
  if (installed.length < 2) return installed[0] ? go(installed[0]) : failed();
  Alert.alert(t('Em qual WhatsApp?'), t('Escolha aquele em que você usa o Muse.'), [
    { text: 'WhatsApp', onPress: () => go('normal') },
    { text: 'WhatsApp Business', onPress: () => go('business') },
    { text: t('Cancelar'), style: 'cancel' },
  ]);
};
const toMuse = () => {
  openMuse().catch(() => Alert.alert(t('Atenção'), t('Não foi possível abrir o Muse neste celular.')));
};

export function MuseCard() {
  const colors = useColors();
  const styles = useStyles();
  const status = useMuse();
  const narrow = useWindowDimensions().width < 380;
  const [open, setOpen] = useState(false);
  // Foi ao Muse conectar e voltou conectado: a folha abre sozinha, com o botão da conversa
  const connecting = useRef(false);
  const connected = !!status?.conectado;
  useEffect(() => {
    if (!connected || !connecting.current) return;
    connecting.current = false;
    setOpen(true);
  }, [connected]);
  if (!status) return null;

  const on = connected;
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
              {on ? (
                <Connected status={status.conexoes} onClose={() => setOpen(false)} />
              ) : (
                <Connect
                  onClose={() => {
                    connecting.current = true;
                    setOpen(false);
                  }}
                />
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

type Item = { title: string; text: string; choice?: { testID: string; label: string; value: boolean; onChange: (v: boolean) => void } };

/** Android: a folha muda de largura ao abrir e o brilho do botão não acompanha; com a largura final, ele é refeito. */
function Buttons({ children }: { children: ReactNode }) {
  const styles = useStyles();
  const [width, setWidth] = useState(0);
  return (
    <View style={styles.wide} onLayout={e => setWidth(Math.round(e.nativeEvent.layout.width))}>
      <Fragment key={width}>{children}</Fragment>
    </View>
  );
}

/** No primeiro pedido o Muse pergunta se pode falar com o KEYCON; "Permitir uma vez" não chega a salvar. */
function AlwaysAllow() {
  const styles = useStyles();
  return (
    <Text style={styles.sheetText}>
      {t('Se o Muse pedir permissão para o KEYCON, toque em:')} <Text style={styles.itemTitle}>{t('Sempre permitir este site')}</Text>
    </Text>
  );
}

/** A pessoa escolhe o que o Muse pode fazer e, num toque só, permite e abre o Muse com a frase copiada. */
function Connect({ onClose }: { onClose: () => void }) {
  const styles = useStyles();
  const [create, setCreate] = useState(true);
  const [clients, setClients] = useState(false);
  const [busy, run] = useBusy();
  const { agenda, crm } = usePlan().limits;
  const allow = () =>
    run(() =>
      allowAndOpenMuse(create, crm && clients)
        .then(onClose)
        .catch(() => Alert.alert(t('Não funcionou agora'), t('Verifique a internet e tente de novo.'))),
    );
  // Cada linha diz sempre o que está marcado; as duas que a pessoa escolhe têm a chave ao lado
  const items: Item[] = [
    {
      title: create ? t('Ele cria itens novos') : t('Ele só consulta'),
      text: create ? (agenda && crm ? t('Locker, produtos, atalhos, agenda e CRM') : t('Locker, produtos e atalhos, até o limite do seu plano')) : t('Não cria nem muda nada'),
      choice: { testID: 'muse-create', label: t('Criar itens novos'), value: create, onChange: setCreate },
    },
    crm
      ? {
          title: clients ? t('Ele vê e atualiza seus clientes') : t('Ele não vê seus clientes'),
          text: clients ? t('Nome, telefone, etapa e observações') : create ? t('Só cadastra os novos que você pedir') : t('O seu CRM fica fechado para ele'),
          choice: { testID: 'muse-clients', label: t('Ver e atualizar os meus clientes'), value: clients, onChange: setClients },
        }
      : { title: t('Agenda e CRM são dos planos pagos'), text: t('Assinou um plano, o Muse já passa a usar') },
    { title: t('Ele não apaga nada'), text: t('Só olha o que você tem para achar e responder') },
  ];
  return (
    <>
      <Text style={styles.sheetTitle}>{t('Deixar o Muse salvar no seu KEYCON?')}</Text>
      <View style={styles.items}>
        {items.map(({ title, text, choice }, i) => (
          <View key={i} style={[styles.item, i > 0 && styles.line]}>
            <View style={styles.itemBody}>
              <Text style={styles.itemTitle}>{title}</Text>
              <Text style={styles.itemText}>{text}</Text>
            </View>
            {choice && (
              <Switch
                testID={choice.testID}
                accessibilityLabel={choice.label}
                value={choice.value}
                onValueChange={choice.onChange}
                style={styles.choice}
                trackColor={{ true: brand.coral, false: '#6B6F78' }}
                thumbColor="#FFFFFF"
              />
            )}
          </View>
        ))}
      </View>
      <Text style={styles.sheetText}>{t('No Muse, é só colar, enviar e tocar no botão que ele mostrar. A frase já vai copiada.')}</Text>
      {/* O app do Muse para Android não se cadastra sozinho: pergunta este ID, igual para todo mundo */}
      {Platform.OS === 'android' && (
        <Text style={styles.sheetText}>
          {t('Se ele pedir o ID do cliente, digite:')} <Text style={styles.itemTitle}>keycon</Text>
        </Text>
      )}
      <AlwaysAllow />
      <Buttons>
        <Button testID="muse-allow" label={t('Permitir e abrir o Muse')} loading={busy} onPress={allow} />
      </Buttons>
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
      <AlwaysAllow />
      <Text style={styles.sheetText}>{t('Se a conversa com o Muse não abrir, ligue o WhatsApp dentro do app do Muse, uma vez só.')}</Text>
      <Buttons>
        <Button testID="muse-whatsapp" label={t('Conversar no WhatsApp')} onPress={toWhatsApp} />
        <Button testID="muse-disconnect" label={t('Desconectar')} variant="danger" loading={busy} onPress={confirm} />
      </Buttons>
    </>
  );
}

/** Android: a folha vai até o fim da tela, atrás da barra de três botões (48 dp). */
const NAV_BAR = 48;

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
  sheetContent: { alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.xl, paddingTop: spacing.xl, paddingBottom: Platform.OS === 'android' ? NAV_BAR + spacing.xl : 40 },
  sheetTitle: { fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.3, textAlign: 'center', color: colors.text },
  sheetText: { fontSize: 15, lineHeight: 21, textAlign: 'center', color: colors.textSecondary },
  items: { width: '100%', gap: spacing.sm },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 4 },
  itemBody: { flex: 1, gap: 2 },
  line: { borderTopWidth: 1, borderTopColor: colors.scheme === 'dark' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(36, 40, 51, 0.08)', paddingTop: 12 },
  itemTitle: { fontSize: 15.5, lineHeight: 20, fontWeight: '600', color: colors.text },
  itemText: { fontSize: 13.5, lineHeight: 18, color: colors.textSecondary },
  // O iOS 26 desenha a chave mais larga do que o espaço que ela reserva
  choice: { marginRight: Platform.OS === 'ios' ? 12 : 0 },
  wide: { width: '100%', gap: spacing.sm, marginTop: spacing.xs },
}));
