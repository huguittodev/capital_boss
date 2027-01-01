-- Phase 2.3.5.1 (P0): Ensure mandatory system counterpart financial accounts exist in ALL environments.
--
-- Root cause fixed:
--   Migrations 000100..001400 referenced the 3 system counterpart UUIDs in financial RPCs
--   (rpc_activate_company, passive settlement, executive actions, contract rewards, dividends,
--   and expansion proposals), but those rows were previously inserted only in `supabase/seed.sql`.
--   When Cloud Staging deployed schema migrations without seed.sql, `rpc_activate_company` failed
--   with HTTP 400 / SQLSTATE P0001 / `account_not_found`.
--
-- Guarantees:
--   - Forward-only, idempotent (`ON CONFLICT (id) DO NOTHING`).
--   - Never modifies existing balances or existing player/company accounts.
--   - Asserts all 3 system accounts exist with exact `account_kind` and NULL owner/company.

INSERT INTO public.financial_accounts (id, owner_user_id, company_id, account_kind, balance)
VALUES
  ('00000000-0000-4000-a000-000000000001', NULL, NULL, 'system_funding', 0.00),
  ('00000000-0000-4000-a000-000000000002', NULL, NULL, 'system_revenue', 0.00),
  ('00000000-0000-4000-a000-000000000003', NULL, NULL, 'system_expense', 0.00)
ON CONFLICT (id) DO NOTHING;

DO $$
DECLARE
  v_valid_count INTEGER;
BEGIN
  SELECT count(*)
    INTO v_valid_count
  FROM public.financial_accounts fa
  WHERE fa.owner_user_id IS NULL
    AND fa.company_id IS NULL
    AND (
      (fa.id = '00000000-0000-4000-a000-000000000001' AND fa.account_kind = 'system_funding')
      OR (fa.id = '00000000-0000-4000-a000-000000000002' AND fa.account_kind = 'system_revenue')
      OR (fa.id = '00000000-0000-4000-a000-000000000003' AND fa.account_kind = 'system_expense')
    );

  IF v_valid_count <> 3 THEN
    RAISE EXCEPTION 'system_financial_accounts_invariant_failed: expected 3, found %', v_valid_count;
  END IF;
END;
$$;

NOTIFY pgrst, 'reload schema';
