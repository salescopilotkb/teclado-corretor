/**
 * "Deixar o Muse salvar no seu KEYCON?" — o Muse abriu keycon://muse?... e a pessoa já está
 * logada: um toque em Permitir e volta para o Muse. A mesma tela existe no site, para quem não
 * tem o app neste aparelho (keyconapp.com/conectar-muse).
 */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Switch, Text, View } from 'react-native';
import { t } from '../../i18n';
import { brand, makeStyles, spacing, useColors } from '../../keyboard/theme';
import { useAppBack } from '../../navigation/back';
import { supabase } from '../../services/supabase';
import { allowMuse, checkRequest, MuseError, refreshMuse, refuseMuse, useBusy } from '../../muse/muse';
import type { MuseRequest } from '../../muse/muse';
import { MuseBuddy } from '../components/MuseBuddy';
import { Button, Card, Page } from '../components/ui';

type Item = { title: string; text: string; choice?: { testID: string; label: string; value: boolean; onChange: (v: boolean) => void } };
type Step = 'checking' | 'ask' | 'expired' | 'team' | 'offline' | 'back';

export function MuseAllowScreen({ request, onDone }: { request: MuseRequest; onDone: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  const [step, setStep] = useState<Step>('checking');
  const [email, setEmail] = useState('');
  const [create, setCreate] = useState(true);
  const [clients, setClients] = useState(false);
  const [error, setError] = useState('');
  const [returnTo, setReturnTo] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [busy, run] = useBusy();
  useAppBack(onDone, true);

  useEffect(() => {
    let alive = true;
    setStep('checking');
    supabase.auth
      .getSession()
      .then(({ data }) => alive && setEmail(data.session?.user.email ?? ''))
      .catch(() => {});
    checkRequest(request)
      .then(() => alive && setStep('ask'))
      .catch(e => alive && setStep(e instanceof MuseError && e.status === 400 ? 'expired' : 'offline'));
    return () => {
      alive = false;
    };
  }, [request, attempt]);

  const goBack = (url: string) => Linking.openURL(url).then(onDone).catch(() => setStep('back'));
  const answer = (allow: boolean) =>
    run(async () => {
      setError('');
      try {
        const url = allow ? await allowMuse(request, create, clients) : await refuseMuse(request);
        setReturnTo(url);
        if (allow) refreshMuse();
        await goBack(url);
      } catch (e) {
        if (e instanceof MuseError && e.code === 'dependent') setStep('team');
        else if (e instanceof MuseError && e.status === 400) setStep('expired');
        else setError(t('Não funcionou agora. Nada foi conectado. Tente de novo.'));
      }
    });

  if (step === 'checking')
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );

  if (step !== 'ask') {
    const [title, text] = {
      expired: [t('Este pedido não vale mais'), t('Volte ao Muse e toque em Conectar de novo.')],
      team: [t('Use a conta principal'), t('Por enquanto, o Muse funciona só com a conta principal da empresa, não com a de funcionário.')],
      offline: [t('Não funcionou agora'), t('Verifique a internet e tente de novo.')],
      back: [t('Falta voltar ao Muse'), t('Toque no botão para terminar a conexão.')],
    }[step];
    return (
      <Page>
        <View style={styles.head}>
          <MuseBuddy size={72} />
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.sub}>{text}</Text>
        </View>
        {step === 'offline' && <Button testID="muse-retry" label={t('Tentar de novo')} onPress={() => setAttempt(n => n + 1)} />}
        {step === 'back' && <Button testID="muse-return" label={t('Voltar ao Muse')} onPress={() => goBack(returnTo)} />}
        <Button testID="muse-close" label={t('Ir para o Início')} variant="secondary" onPress={onDone} />
      </Page>
    );
  }

  // Cada linha diz sempre o que está marcado; as duas que a pessoa escolhe têm a chave ao lado
  const items: Item[] = [
    {
      title: create ? t('Ele cria itens novos') : t('Ele só consulta'),
      text: create ? t('Locker, produtos, atalhos, agenda e CRM') : t('Não cria nem muda nada'),
      choice: { testID: 'muse-create', label: t('Criar itens novos'), value: create, onChange: setCreate },
    },
    {
      title: clients ? t('Ele vê e atualiza seus clientes') : t('Ele não vê seus clientes'),
      text: clients ? t('Nome, telefone, etapa e observações') : create ? t('Só cadastra os novos que você pedir') : t('O seu CRM fica fechado para ele'),
      choice: { testID: 'muse-clients', label: t('Ver e atualizar os meus clientes'), value: clients, onChange: setClients },
    },
    { title: t('Ele vê os nomes do que você tem'), text: t('Para achar a pasta ou o produto certo e responder às suas perguntas') },
    { title: t('Ele não apaga nada'), text: t('O que você já tem fica guardado') },
  ];
  return (
    <Page>
      <View style={styles.head}>
        <MuseBuddy size={64} />
        <Text style={styles.title}>{t('Deixar o Muse salvar no seu KEYCON?')}</Text>
        {!!email && <Text style={styles.sub}>{t('Conta: {email}', { email })}</Text>}
      </View>
      <Card>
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
      </Card>
      {!!error && <Text style={styles.error}>{error}</Text>}
      <Button testID="muse-allow" label={t('Permitir')} loading={busy} onPress={() => answer(true)} />
      <Button testID="muse-refuse" label={t('Agora não')} variant="secondary" disabled={busy} onPress={() => answer(false)} />
    </Page>
  );
}

const useStyles = makeStyles(colors => ({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  head: { alignItems: 'center', gap: spacing.sm, paddingTop: spacing.lg },
  title: { fontSize: 24, lineHeight: 30, fontWeight: '700', letterSpacing: -0.4, textAlign: 'center', color: colors.text },
  sub: { fontSize: 15, lineHeight: 21, textAlign: 'center', color: colors.textSecondary },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 4 },
  itemBody: { flex: 1, gap: 2 },
  line: { borderTopWidth: 1, borderTopColor: colors.scheme === 'dark' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(36, 40, 51, 0.08)', paddingTop: 12 },
  itemTitle: { fontSize: 15.5, lineHeight: 20, fontWeight: '600', color: colors.text },
  itemText: { fontSize: 13.5, lineHeight: 18, color: colors.textSecondary },
  // O iOS 26 desenha a chave mais larga do que o espaço que ela reserva
  choice: { marginRight: Platform.OS === 'ios' ? 12 : 0 },
  error: { fontSize: 14, lineHeight: 19, textAlign: 'center', color: colors.danger },
}));
