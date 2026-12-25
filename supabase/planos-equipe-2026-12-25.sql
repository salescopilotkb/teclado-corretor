-- =============================================================================
-- KEYCON — planos de 25/12/2026 (já incluído no supabase/plans.sql)
-- -----------------------------------------------------------------------------
--   Basic: individual, sem compartilhar com outras pessoas.
--   Plus:  1 conta principal + 2 pessoas na equipe.
--   Pro:   1 conta principal + 5 pessoas na equipe (como já era).
-- Free e preços não mudam. Quem já compartilhou no Basic não perde nada: a regra vale
-- para compartilhamentos novos. Pode rodar de novo sem perder nada.
-- =============================================================================
update public.plan_limits set max_share_people = 0, max_teams = 0, max_dependents = 0, updated_at = now() where plan = 'basic';
update public.plan_limits set max_teams = 1, max_dependents = 2, updated_at = now() where plan = 'plus';
