-- =============================================================================
-- KEYCON — capa das pastas do Locker e foto de perfil
-- -----------------------------------------------------------------------------
-- Como usar: Supabase → SQL Editor → cole tudo → Run. Pode rodar de novo.
-- Depois, publique de novo a função locker-public (a página do link passa a
-- mostrar a capa e a foto):
--   supabase functions deploy locker-public --no-verify-jwt
--
--  - locker_folders.cover_url: imagem de capa da página do link da pasta
--    (locker.keyconapp.com/d/<código>), no formato das capas do Facebook;
--  - profiles.avatar_url: foto de perfil da pessoa (topo do app e, no lugar do
--    ícone do KEYCON, na página do link das pastas que ela compartilha).
-- As duas imagens ficam no bucket público "media" (como as fotos dos produtos).
-- =============================================================================

alter table public.locker_folders add column if not exists cover_url text;
alter table public.profiles add column if not exists avatar_url text;

-- Só endereços http(s) (nada de javascript:, data: etc.)
alter table public.locker_folders drop constraint if exists locker_folders_cover_url_ok;
alter table public.locker_folders add constraint locker_folders_cover_url_ok
  check (cover_url is null or (cover_url ~* '^https://' and length(cover_url) <= 1024));
alter table public.profiles drop constraint if exists profiles_avatar_url_ok;
alter table public.profiles add constraint profiles_avatar_url_ok
  check (avatar_url is null or (avatar_url ~* '^https://' and length(avatar_url) <= 1024));
