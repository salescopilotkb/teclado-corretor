-- =============================================================================
-- KEYCON — links curtos dos produtos (keyconapp.com/l/<código>)
-- -----------------------------------------------------------------------------
-- Como usar: Supabase → SQL Editor → cole tudo → Run. Pode rodar de novo sem
-- perder nada (cria só o que falta e atualiza as funções).
--
-- Cada produto com link ganha um código curto. A mensagem que vai ao cliente leva
-- keyconapp.com/l/<código>; o keyconapp.com (server/keyconapp/l.php) pergunta
-- aqui para onde o código leva e manda o cliente direto para lá.
--
--  - um código por produto: trocar o link do produto mantém o código (mensagens
--    já enviadas passam a abrir o link novo);
--  - só quem está logado cria, e só para si (no máximo 2000 por conta);
--  - só endereços http/https (nada de javascript:, data: etc.);
--  - a conta excluída leva os links junto (on delete cascade);
--  - qualquer pessoa só consegue descobrir o destino de UM código que já tem
--    (não dá para listar os links de ninguém).
-- =============================================================================

create table if not exists public.short_links (
  code        text primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  product_id  text not null,
  url         text not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, product_id),
  constraint short_links_code_ok check (code ~ '^[A-Za-z0-9]{6,12}$'),
  constraint short_links_url_ok check (url ~* '^https?://[^\s/]+' and length(url) <= 2048)
);

alter table public.short_links enable row level security;

-- A pessoa vê os próprios links; criar e mudar só pela função (que confere tudo)
drop policy if exists "short_links_select_own" on public.short_links;
create policy "short_links_select_own" on public.short_links
  for select to authenticated using (user_id = auth.uid());

revoke insert, update, delete on public.short_links from anon, authenticated;

-- -----------------------------------------------------------------------------
-- Cria (ou atualiza) o link curto de um produto. Devolve o código.
-- -----------------------------------------------------------------------------
create or replace function public.shorten_link(p_product_id text, p_url text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  uid   uuid := auth.uid();
  clean text := btrim(coalesce(p_url, ''));
  existing_code text;
  next_code text;
  alphabet constant text := 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  i int;
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_product_id is null or length(p_product_id) = 0 or length(p_product_id) > 100 then
    raise exception 'invalid_product' using errcode = '22023';
  end if;
  if clean !~* '^https?://[^\s/]+' or length(clean) > 2048 then
    raise exception 'invalid_url' using errcode = '22023';
  end if;

  -- O produto já tem código: só atualiza o destino
  select code into existing_code from short_links where user_id = uid and product_id = p_product_id;
  if existing_code is not null then
    update short_links set url = clean, updated_at = now()
     where code = existing_code and url is distinct from clean;
    return existing_code;
  end if;

  if (select count(*) from short_links where user_id = uid) >= 2000 then
    raise exception 'too_many_links' using errcode = '54000';
  end if;

  -- Código novo de 6 letras/números (sem 0/O, 1/l/I, que se confundem)
  loop
    next_code := '';
    for i in 1..6 loop
      next_code := next_code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    begin
      insert into short_links (code, user_id, product_id, url) values (next_code, uid, p_product_id, clean);
      return next_code;
    exception when unique_violation then
      -- Outro pedido do mesmo produto ao mesmo tempo: usa o código dele
      select code into existing_code from short_links where user_id = uid and product_id = p_product_id;
      if existing_code is not null then
        return existing_code;
      end if;
      -- Senão, o código sorteado já existia: sorteia outro
    end;
  end loop;
end;
$$;

revoke all on function public.shorten_link(text, text) from public, anon;
grant execute on function public.shorten_link(text, text) to authenticated;

-- -----------------------------------------------------------------------------
-- Para onde um código leva (o keyconapp.com/l/<código> pergunta, com a chave anon).
-- -----------------------------------------------------------------------------
create or replace function public.resolve_short_link(p_code text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select url from short_links where code = p_code and p_code ~ '^[A-Za-z0-9]{6,12}$';
$$;

revoke all on function public.resolve_short_link(text) from public;
grant execute on function public.resolve_short_link(text) to anon, authenticated;
