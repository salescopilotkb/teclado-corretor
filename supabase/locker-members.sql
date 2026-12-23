-- =============================================================================
-- KEYCON Locker — o espaço de cada funcionário dentro do Locker da empresa
-- -----------------------------------------------------------------------------
-- Rode DEPOIS de locker.sql, locker-cover.sql e plans.sql (SQL Editor → Run).
-- Pode rodar de novo.
--
--  - O funcionário (dependente) guarda arquivos e pastas no Locker da EMPRESA
--    (user_id = empresa; o espaço conta no plano dela), marcados com member_id =
--    o funcionário. Só ele e a empresa veem; os outros funcionários, não.
--  - O Locker da empresa (member_id vazio) continua só para ler, para todos.
--  - O funcionário não apaga nada: nem da empresa nem dele. Para tirar um arquivo
--    dele, ele pede (locker_delete_requests) e a empresa aprova ou recusa.
--    Aprovado, o item vai para a lixeira da empresa (some de vez em N dias).
--  - A empresa vê o nome, o e-mail e a foto de cada funcionário (bolinhas no Locker).
-- =============================================================================

-- 1. De qual funcionário é o item (vazio = da empresa) --------------------------
alter table public.locker_folders add column if not exists member_id uuid references auth.users (id) on delete set null;
alter table public.locker_files   add column if not exists member_id uuid references auth.users (id) on delete set null;
create index if not exists locker_folders_member_idx on public.locker_folders (user_id, member_id);
create index if not exists locker_files_member_idx   on public.locker_files (user_id, member_id);

-- 2. Leitura: o funcionário vê o da empresa e o dele (não o dos colegas) ---------
drop policy if exists "pastas da empresa (dependentes leem)" on public.locker_folders;
create policy "pastas da empresa (dependentes leem)" on public.locker_folders
  for select using (
    user_id = public.locker_company_for_me() and trashed_at is null
    and (member_id is null or member_id = auth.uid())
  );
drop policy if exists "arquivos da empresa (dependentes leem)" on public.locker_files;
create policy "arquivos da empresa (dependentes leem)" on public.locker_files
  for select using (
    user_id = public.locker_company_for_me() and trashed_at is null
    and (member_id is null or member_id = auth.uid())
  );

-- 3. O funcionário cria e muda o que é dele (sem apagar nem mandar para a lixeira)
drop policy if exists "funcionario cria no espaco dele (pastas)" on public.locker_folders;
create policy "funcionario cria no espaco dele (pastas)" on public.locker_folders
  for insert with check (user_id = public.locker_company_for_me() and member_id = auth.uid() and trashed_at is null);
drop policy if exists "funcionario muda o que e dele (pastas)" on public.locker_folders;
create policy "funcionario muda o que e dele (pastas)" on public.locker_folders
  for update using (user_id = public.locker_company_for_me() and member_id = auth.uid())
  with check (user_id = public.locker_company_for_me() and member_id = auth.uid() and trashed_at is null);

drop policy if exists "funcionario cria no espaco dele (arquivos)" on public.locker_files;
create policy "funcionario cria no espaco dele (arquivos)" on public.locker_files
  for insert with check (user_id = public.locker_company_for_me() and member_id = auth.uid() and trashed_at is null);
drop policy if exists "funcionario muda o que e dele (arquivos)" on public.locker_files;
create policy "funcionario muda o que e dele (arquivos)" on public.locker_files
  for update using (user_id = public.locker_company_for_me() and member_id = auth.uid())
  with check (user_id = public.locker_company_for_me() and member_id = auth.uid() and trashed_at is null);

-- O que é do funcionário fica nas pastas dele (e o da empresa, nas da empresa)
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
  -- Funcionário removido: company_remove_member (company-sync.sql) arquiva o que era dele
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
drop trigger if exists locker_member_parent_folders on public.locker_folders;
create trigger locker_member_parent_folders before insert or update of parent_id, member_id on public.locker_folders
  for each row execute function public.locker_member_parent_check();
drop trigger if exists locker_member_parent_files on public.locker_files;
create trigger locker_member_parent_files before insert or update of folder_id, member_id on public.locker_files
  for each row execute function public.locker_member_parent_check();

-- 4. Pedidos de exclusão (o funcionário pede, a empresa decide) ------------------
create table if not exists public.locker_delete_requests (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references auth.users (id) on delete cascade,
  member_id   uuid not null references auth.users (id) on delete cascade,
  file_id     text references public.locker_files (id) on delete cascade,
  folder_id   text references public.locker_folders (id) on delete cascade,
  name        text not null default '',
  status      text not null default 'pending' check (status in ('pending', 'approved', 'denied')),
  created_at  timestamptz not null default now(),
  decided_at  timestamptz,
  constraint locker_delete_requests_one_item check ((file_id is null) <> (folder_id is null))
);
create index if not exists locker_delete_requests_company_idx on public.locker_delete_requests (company_id, status);
-- Um pedido aberto por item
create unique index if not exists locker_delete_requests_open_file on public.locker_delete_requests (file_id) where status = 'pending';
create unique index if not exists locker_delete_requests_open_folder on public.locker_delete_requests (folder_id) where status = 'pending';

alter table public.locker_delete_requests enable row level security;
drop policy if exists "pedidos: empresa e funcionario veem" on public.locker_delete_requests;
create policy "pedidos: empresa e funcionario veem" on public.locker_delete_requests
  for select using (company_id = auth.uid() or member_id = auth.uid());
drop policy if exists "pedidos: funcionario pede" on public.locker_delete_requests;
create policy "pedidos: funcionario pede" on public.locker_delete_requests
  for insert with check (member_id = auth.uid() and company_id = public.locker_company_for_me() and status = 'pending');
drop policy if exists "pedidos: empresa decide" on public.locker_delete_requests;
create policy "pedidos: empresa decide" on public.locker_delete_requests
  for update using (company_id = auth.uid()) with check (company_id = auth.uid());

-- O pedido é de um item do próprio funcionário, no Locker da empresa dele
create or replace function public.locker_delete_request_check()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  owner_member uuid;
  owner_user uuid;
begin
  if new.file_id is not null then
    select f.member_id, f.user_id into owner_member, owner_user from public.locker_files f where f.id = new.file_id;
  else
    select f.member_id, f.user_id into owner_member, owner_user from public.locker_folders f where f.id = new.folder_id;
  end if;
  if owner_member is distinct from new.member_id or owner_user is distinct from new.company_id then
    raise exception 'locker_delete_request_not_yours' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
drop trigger if exists locker_delete_request_check on public.locker_delete_requests;
create trigger locker_delete_request_check before insert on public.locker_delete_requests
  for each row execute function public.locker_delete_request_check();

-- Aprovado: o item vai para a lixeira da empresa (como "Mover para a lixeira")
create or replace function public.locker_delete_request_decided()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = old.status then return new; end if;
  if old.status <> 'pending' then
    raise exception 'locker_delete_request_closed' using errcode = 'P0001';
  end if;
  new.decided_at := now();
  if new.status = 'approved' then
    if new.file_id is not null then
      update public.locker_files set trashed_at = now() where id = new.file_id and user_id = new.company_id;
    else
      update public.locker_folders set trashed_at = now() where id = new.folder_id and user_id = new.company_id;
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists locker_delete_request_decided on public.locker_delete_requests;
create trigger locker_delete_request_decided before update on public.locker_delete_requests
  for each row execute function public.locker_delete_request_decided();

-- 5. A empresa vê quem é quem (as bolinhas com a foto no Locker) -----------------
create or replace function public.company_member_profiles()
returns table (member_id uuid, name text, email text, avatar_url text)
language sql
stable
security definer
set search_path = public
as $$
  select m.member_id,
         coalesce(nullif(p.name, ''), m.name) as name,
         m.email,
         p.avatar_url
    from public.company_members m
    left join public.profiles p on p.id = m.member_id
   where m.company_id = auth.uid()
   order by m.created_at;
$$;
revoke all on function public.company_member_profiles() from public, anon;
grant execute on function public.company_member_profiles() to authenticated;

-- Mudanças ao vivo nos pedidos (o sino e o Locker da empresa atualizam sozinhos)
do $$
begin
  alter publication supabase_realtime add table public.locker_delete_requests;
exception when duplicate_object or undefined_object then null;
end $$;
