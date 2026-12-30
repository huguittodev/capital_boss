-- Phase 2.3.1.4: Fix HTTP 403 / SQLSTATE 42501 on authenticated getOwnProfile query.
-- Migration 20261230000200 granted column-level SELECT on the 8 original columns of
-- public.profiles. Migration 20261230000400 added play_style and preferred_desk
-- without extending the column-level SELECT grant.
--
-- Least privilege preserved: normalized_handle, updated_at, and deleted_at remain denied,
-- and direct INSERT/UPDATE/DELETE on public.profiles remain blocked.

GRANT SELECT (play_style, preferred_desk) ON public.profiles TO authenticated;

NOTIFY pgrst, 'reload schema';
