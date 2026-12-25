/**
 * KEYCON Teams — página que só abre pelo card do carrossel do Início: mostra o que
 * os planos com equipe (Plus e Pro) fazem por uma empresa. Quem já assina um deles
 * vai direto para a equipe; os outros, para os planos.
 */
import React from 'react';
import { Text, View } from 'react-native';
import { t } from '../../i18n';
import { Icon } from '../../keyboard/components/Icon';
import type { IconName } from '../../keyboard/components/Icon';
import { makeStyles, radius, spacing, useColors } from '../../keyboard/theme';
import { usePlan } from '../../plans/usePlan';
import { isTeamsOwner } from '../../plans/plan';
import { Button, Page, SubHeader } from '../components/ui';
import { GlowCard } from '../components/GlowCard';
import { CoralTile } from '../components/HomeArt';

interface Perk {
  icon: IconName;
  title: string;
  text: string;
}

const PERKS: Perk[] = [
  {
    icon: 'clientes',
    title: 'Toda a equipe no mesmo teclado',
    text: '1 conta principal com 2 pessoas na equipe no Plus, ou 5 no Pro. Cada vendedor entra com a própria conta e já encontra o material da empresa no teclado.',
  },
  {
    icon: 'atalhos',
    title: 'Você escolhe o que a equipe vê',
    text: 'Grave um áudio, escreva um texto ou salve um link para todos usarem. Mostre a sua agenda e os seus clientes, ou deixe privado: só a conta principal decide.',
  },
  {
    icon: 'pasta',
    title: 'Locker da empresa',
    text: 'Fotos, vídeos e arquivos oficiais num lugar só, prontos para qualquer pessoa da equipe enviar na conversa.',
  },
  {
    icon: 'arquivos',
    title: 'Um Locker para cada vendedor',
    text: 'O que o funcionário adiciona fica na área dele: só ele e a empresa veem. Nada se mistura com o material oficial.',
  },
  {
    icon: 'escudo',
    title: 'Nada some sem você aprovar',
    text: 'O funcionário não apaga o que é da empresa. Quando ele quer excluir um arquivo dele, o pedido chega para você aprovar ou recusar.',
  },
  {
    icon: 'nuvem',
    title: 'Espaço para tudo',
    text: '500 GB no Plus e 1 TB no Pro, que também tem suporte prioritário.',
  },
];

export function TeamsInfoScreen({ onBack, onManage, onPlans }: { onBack: () => void; onManage: () => void; onPlans: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  const owner = isTeamsOwner(usePlan());
  return (
    <Page>
      <SubHeader title="KEYCON Teams" onBack={onBack} />

      <GlowCard variant="coral" radius={20} glow={1.2} contentStyle={styles.hero}>
        <CoralTile icon="clientes" width={56} height={56} iconSize={30} />
        <Text style={styles.overline}>{t('PLANOS PLUS E PRO')}</Text>
        <Text style={styles.title}>{t('Sua equipe vendendo junto')}</Text>
        <Text style={styles.sub}>
          {t('O mesmo material, as mesmas respostas e o controle na mão da empresa, em qualquer conversa.')}
        </Text>
      </GlowCard>

      {PERKS.map(perk => (
        <GlowCard key={perk.title} radius={radius.lg} glow={0.6} contentStyle={styles.perk}>
          <View style={styles.perkIcon}>
            <Icon name={perk.icon} size={20} color={colors.primary} strokeWidth={1.9} />
          </View>
          <View style={styles.perkText}>
            <Text style={styles.perkTitle}>{t(perk.title)}</Text>
            <Text style={styles.perkBody}>{t(perk.text)}</Text>
          </View>
        </GlowCard>
      ))}

      {owner ? (
        <Button testID="teams-manage" label={t('Gerenciar minha equipe')} onPress={onManage} />
      ) : (
        <Button testID="teams-plans" label={t('Conhecer os planos com equipe')} onPress={onPlans} />
      )}
    </Page>
  );
}

const useStyles = makeStyles(colors => ({
  hero: { padding: spacing.lg, gap: spacing.sm, alignItems: 'flex-start' },
  overline: { marginTop: spacing.xs, fontSize: 11.5, fontWeight: '700', letterSpacing: 1.2, color: colors.primaryText },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '800', color: colors.text },
  sub: { fontSize: 14, lineHeight: 20, color: colors.textSecondary },
  perk: { flexDirection: 'row', gap: spacing.md, padding: spacing.lg, alignItems: 'flex-start' },
  perkIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  perkText: { flex: 1, gap: 4 },
  perkTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  perkBody: { fontSize: 13, lineHeight: 19, color: colors.textSecondary },
}));
