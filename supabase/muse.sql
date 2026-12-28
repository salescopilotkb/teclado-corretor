-- =============================================================================
-- KEYCON — conexão com o Muse (função "muse")
-- -----------------------------------------------------------------------------
-- Rode DEPOIS do supabase/plans.sql. Pode rodar de novo sem perder nada. Só cria
-- coisas novas: não muda nenhuma tabela, regra ou função que o app já usa.
-- =============================================================================

-- Cada conexão que a pessoa permitiu. Das chaves de acesso fica só o resumo (sha256).
create table if not exists public.muse_conexoes (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  cliente       text not null,
  -- O que a pessoa escolheu na tela Permitir
  pode_gravar   boolean not null default false,
  ver_clientes  boolean not null default false,
  fuso          text not null default 'America/New_York',
  -- Código de uso único que o Muse troca pelo acesso
  codigo        text not null unique,
  codigo_ate    timestamptz not null,
  codigo_usado  boolean not null default false,
  desafio       text not null,
  destino       text not null,
  acesso        text unique,
  acesso_ate    timestamptz,
  renovacao     text unique,
  renovacao_antes text unique,
  renovacao_ate timestamptz,
  trocada_em    timestamptz,
  criada_em     timestamptz not null default now(),
  usada_em      timestamptz
);
create index if not exists muse_conexoes_user_idx on public.muse_conexoes (user_id);

-- Arquivos a caminho (ficam 1 hora em muse/<conta>/ no R2). Sem chave estrangeira de
-- propósito: se a conta for apagada, a limpeza ainda sabe o que tirar do R2.
create table if not exists public.muse_envios (
  id          text primary key,
  user_id     uuid not null,
  nome        text not null,
  ext         text not null,
  tipo        text not null,
  mime        text not null,
  tamanho     bigint not null,
  envio_r2    text,
  partes      integer not null default 0,
  marcas      jsonb not null default '[]',
  recebido    boolean not null default false,
  usos        jsonb not null default '{}',
  ocupado_ate timestamptz not null default 'epoch',
  ate         timestamptz not null
);
create index if not exists muse_envios_ate_idx on public.muse_envios (ate);
create index if not exists muse_envios_user_idx on public.muse_envios (user_id);

-- Ninguém lê nem grava pelo app: só o servidor
alter table public.muse_conexoes enable row level security;
alter table public.muse_envios enable row level security;
revoke all on public.muse_conexoes, public.muse_envios from public, anon, authenticated;
grant all on public.muse_conexoes, public.muse_envios to service_role;

-- O plano da pessoa, pela MESMA regra que o app usa (my_plan). Só o servidor chama.
create or replace function public.muse_plano(uid uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  antes text := current_setting('request.jwt.claims', true);
  antes_sub text := current_setting('request.jwt.claim.sub', true);
  plano jsonb;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', uid::text, true);
  plano := public.my_plan();
  perform set_config('request.jwt.claims', coalesce(antes, ''), true);
  perform set_config('request.jwt.claim.sub', coalesce(antes_sub, ''), true);
  return plano;
end;
$$;

-- Avisa os aparelhos da equipe que os produtos mudaram (como company_products_changed)
create or replace function public.muse_avisar_equipe(uid uuid)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.company_sync as s (company_id, products_at)
  select uid, now() where exists (select 1 from public.company_members m where m.company_id = uid)
  on conflict (company_id) do update set products_at = excluded.products_at;
$$;
revoke all on function public.muse_plano(uuid), public.muse_avisar_equipe(uuid) from public, anon, authenticated;
grant execute on function public.muse_plano(uuid), public.muse_avisar_equipe(uuid) to service_role;
