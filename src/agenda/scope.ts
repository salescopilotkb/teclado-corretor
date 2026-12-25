/**
 * As duas agendas: a privada (só de quem marcou) e a da equipe. Conta principal: "Da
 * equipe" é o que ela marcou para a equipe ver, e a aba aberta decide onde o compromisso
 * novo entra. Funcionário: "Da equipe" é o que a conta principal mostra (só para ver).
 * Sem equipe no plano não há abas: uma agenda só. Usado pelo app e pelo teclado.
 */
import { hasCompany } from '../plans/plan';
import { usePlan } from '../plans/usePlan';
import type { ScheduleItem } from '../types';

export type AgendaScope = 'mine' | 'team';
export const AGENDA_SCOPES: readonly AgendaScope[] = ['mine', 'team'];

/** Texto das abas (passar por t()). */
export const SCOPE_LABEL: Record<AgendaScope, string> = { mine: 'Privada', team: 'Da equipe' };
export const SCOPE_HINT: Record<AgendaScope, string> = {
  mine: 'Só você vê.',
  team: 'A equipe vê título, dia, hora, assunto e nome do cliente. O telefone do cliente só aparece se ele também estiver visível para a equipe.',
};

export const scopeOf = (item: ScheduleItem): AgendaScope => (item.team || item.fromCompany ? 'team' : 'mine');

/** Quem vê as abas: a conta principal, quem é da equipe ou ninguém (conta sem equipe). */
export function useAgendaRole(): 'owner' | 'member' | null {
  const plan = usePlan();
  return hasCompany(plan) ? 'owner' : plan.role === 'dependent' ? 'member' : null;
}
