-- =============================================================================
-- KEYCON Teams — o que a empresa põe chega sozinho aos funcionários
-- -----------------------------------------------------------------------------
-- Rode DEPOIS de locker.sql, plans.sql e locker-members.sql (SQL Editor → Run).
-- Pode rodar de novo.
--
--  1. "Compartilhar com a equipe": cada pasta e arquivo da empresa tem team_hidden.
--     false (padrão) = todos os funcionários veem; true = só o dono vê. Uma pasta
--     escondida esconde tudo o que tem dentro.
--  2. company_sync: uma linha por empresa que muda quando o Locker ou os produtos
--     da empresa mudam. O app do funcionário acompanha só essa linha (tempo real) e
--     busca de novo o Locker e os produtos (src/company/companySync.ts).
--  3. Remover funcionário (função "company"): o que ele pôs no espaço dele vai para
--     uma pasta só do dono ("Arquivos de <nome>"), para revisão; ele sai da empresa
--     e é desconectado (sessões apagadas). A conta dele não é apagada.
-- =============================================================================

-- 1. Compartilhar com a equipe ---------------------------------------------------
alter table public.locker_folders add column if not exists team_hidden boolean not null default false;
alter table public.locker_files   add column if not exists team_hidden boolean not null default false;

-- Pastas da empresa do funcionário escondidas da equipe, e tudo o que tem dentro delas
create or replace function public.locker_team_hidden_folder_ids()
returns setof text
language sql
stable
security definer
set search_path = public
as $$
  with recursive tree as (
    select f.id from public.locker_folders f
     where f.user_id = public.locker_company_for_me() and f.member_id is null and f.team_hidden
    union
    select c.id from public.locker_folders c join tree t on c.parent_id = t.id
  )
  select id from tree;
$$;
revoke all on function public.locker_team_hidden_folder_ids() from public, anon;
grant execute on function public.locker_team_hidden_folder_ids() to authenticated;

-- O funcionário lê o da empresa (menos o escondido da equipe) e o dele (não o dos colegas)
drop policy if exists "pastas da empresa (dependentes leem)" on public.locker_folders;
create policy "pastas da empresa (dependentes leem)" on public.locker_folders
  for select using (
    user_id = public.locker_company_for_me() and trashed_at is null
    and (member_id = auth.uid()
         or (member_id is null and id not in (select public.locker_team_hidden_folder_ids())))
  );
drop policy if exists "arquivos da empresa (dependentes leem)" on public.locker_files;
create policy "arquivos da empresa (dependentes leem)" on public.locker_files
  for select using (
    user_id = public.locker_company_for_me() and trashed_at is null
    and (member_id = auth.uid()
         or (member_id is null and not team_hidden
             and (folder_id is null or folder_id not in (select public.locker_team_hidden_folder_ids()))))
  );

-- 2. Aviso de mudança da empresa -------------------------------------------------
create table if not exists public.company_sync (
  company_id  uuid primary key references auth.users (id) on delete cascade,
  locker_at   timestamptz not null default now(),
  products_at timestamptz not null default now()
);
alter table public.company_sync enable row level security;
drop policy if exists "sync: empresa e funcionarios leem" on public.company_sync;
create policy "sync: empresa e funcionarios leem" on public.company_sync
  for select using (company_id = auth.uid() or company_id = public.locker_company_for_me());

-- Mudou o Locker de uma empresa com funcionários: avisa (uma vez por comando, não por linha)
create or replace function public.company_sync_locker()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.company_sync as s (company_id, locker_at)
  select distinct c.user_id, now() from changed c
   where exists (select 1 from public.company_members m where m.company_id = c.user_id)
     and exists (select 1 from auth.users u where u.id = c.user_id) -- conta sendo apagada: nada a avisar
  on conflict (company_id) do update set locker_at = excluded.locker_at;
  return null;
end;
$$;

drop trigger if exists company_sync_folders_ins on public.locker_folders;
create trigger company_sync_folders_ins after insert on public.locker_folders
  referencing new table as changed for each statement execute function public.company_sync_locker();
drop trigger if exists company_sync_folders_upd on public.locker_folders;
create trigger company_sync_folders_upd after update on public.locker_folders
  referencing new table as changed for each statement execute function public.company_sync_locker();
drop trigger if exists company_sync_folders_del on public.locker_folders;
create trigger company_sync_folders_del after delete on public.locker_folders
  referencing old table as changed for each statement execute function public.company_sync_locker();
drop trigger if exists company_sync_files_ins on public.locker_files;
create trigger company_sync_files_ins after insert on public.locker_files
  referencing new table as changed for each statement execute function public.company_sync_locker();
drop trigger if exists company_sync_files_upd on public.locker_files;
create trigger company_sync_files_upd after update on public.locker_files
  referencing new table as changed for each statement execute function public.company_sync_locker();
drop trigger if exists company_sync_files_del on public.locker_files;
create trigger company_sync_files_del after delete on public.locker_files
  referencing old table as changed for each statement execute function public.company_sync_locker();

-- Os produtos ficam na cópia da nuvem (R2): o app do dono avisa depois de subir
create or replace function public.company_products_changed()
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.company_sync as s (company_id, products_at)
  select auth.uid(), now()
   where exists (select 1 from public.company_members m where m.company_id = auth.uid())
  on conflict (company_id) do update set products_at = excluded.products_at;
$$;
revoke all on function public.company_products_changed() from public, anon;
grant execute on function public.company_products_changed() to authenticated;

do $$
begin
  alter publication supabase_realtime add table public.company_sync;
exception when duplicate_object or undefined_object then null;
end $$;

-- 3. Remover funcionário guardando os arquivos dele ------------------------------
-- O item do funcionário fica nas pastas dele (locker-members.sql). Só esta função,
-- ao arquivar, passa por cima dessa regra (keycon.member_archive, nesta transação).
create or replace function public.locker_member_parent_check()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  parent uuid;
  parent_text text;
begin
  if current_setting('keycon.member_archive', true) = 'on' then return new; end if;
  if tg_table_name = 'locker_folders' then parent_text := new.parent_id; else parent_text := new.folder_id; end if;
  if parent_text is null then return new; end if;
  select f.member_id into parent from public.locker_folders f where f.id = parent_text;
  if not found then return new; end if; -- a chave estrangeira cuida
  if parent is distinct from new.member_id then
    raise exception 'locker_member_folder' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- Devolve o id da pasta de revisão (null = o funcionário não tinha arquivos)
create or replace function public.company_remove_member(p_company uuid, p_member uuid, p_folder_name text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  review text := 'review-' || replace(gen_random_uuid()::text, '-', '');
begin
  if not exists (select 1 from public.company_members where member_id = p_member and company_id = p_company) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.locker_folders where user_id = p_company and member_id = p_member)
     or exists (select 1 from public.locker_files where user_id = p_company and member_id = p_member) then
    perform set_config('keycon.member_archive', 'on', true);
    -- Pasta só do dono (fora do teclado e escondida da equipe)
    insert into public.locker_folders (id, user_id, name, in_keyboard, team_hidden)
    values (review, p_company, left(coalesce(nullif(trim(p_folder_name), ''), 'Arquivos'), 200), false, true);
    update public.locker_folders set parent_id = review
     where user_id = p_company and member_id = p_member and parent_id is null;
    update public.locker_files set folder_id = review
     where user_id = p_company and member_id = p_member and folder_id is null;
    update public.locker_folders set member_id = null where user_id = p_company and member_id = p_member;
    update public.locker_files set member_id = null where user_id = p_company and member_id = p_member;
    perform set_config('keycon.member_archive', 'off', true);
  else
    review := null;
  end if;
  delete from public.locker_delete_requests where member_id = p_member and status = 'pending';
  -- Sai da empresa (e das equipes: company_member_sync_team) e é desconectado
  delete from public.company_members where member_id = p_member;
  begin
    delete from auth.sessions where user_id = p_member;
  exception when insufficient_privilege then null; -- sem a sessão apagada, o app dele sai ao ver o plano
  end;
  return review;
end;
$$;
revoke all on function public.company_remove_member(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.company_remove_member(uuid, uuid, text) to service_role;
