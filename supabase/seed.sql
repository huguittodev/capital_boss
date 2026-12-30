-- Development-only seed configuration for Capital Boss local multiplayer tests.
-- Zero real user emails, zero secrets, zero production credentials.
INSERT INTO public.game_config_versions (version_id, is_active, params)
VALUES (
  1,
  NOT EXISTS (SELECT 1 FROM public.game_config_versions WHERE is_active = TRUE),
  '{
    "settlement_cap_hours": 72,
    "routine_spend_cap_ratio": 0.40,
    "starter_funding_locked": "5000.00",
    "company_creation_fee": "0.00",
    "max_company_members": 4,
    "max_active_companies_per_player": 3,
    "invitation_expiry_hours": 72,
    "invite_code_expiry_hours": 72,
    "matchmaking_expiry_hours": 48,
    "sectors": {
      "tech_studio": { "base_rev": "140.00", "base_opex": "45.00" },
      "artisan_roastery": { "base_rev": "120.00", "base_opex": "40.00" },
      "clean_manufacturing": { "base_rev": "160.00", "base_opex": "60.00" }
    },
    "actions": {
      "capacity_upgrade_lv2": { "cost": "500.00", "rev_mult": 1.30, "opex_mult": 1.18 },
      "test_spend_7000": { "cost": "7000.00", "rev_mult": 1.00, "opex_mult": 1.00 },
      "test_spend_6000": { "cost": "6000.00", "rev_mult": 1.00, "opex_mult": 1.00 },
      "test_spend_10000": { "cost": "10000.00", "rev_mult": 1.00, "opex_mult": 1.00 },
      "test_spend_1500": { "cost": "1500.00", "rev_mult": 1.00, "opex_mult": 1.00 },
      "test_spend_2000": { "cost": "2000.00", "rev_mult": 1.00, "opex_mult": 1.00 }
    }
  }'::jsonb
)
ON CONFLICT (version_id) DO NOTHING;

-- Ensure core system counterpart accounts exist (never spendable by ordinary users).
INSERT INTO public.financial_accounts (id, owner_user_id, company_id, account_kind, balance)
VALUES
  ('00000000-0000-4000-a000-000000000001', NULL, NULL, 'system_funding', 0.00),
  ('00000000-0000-4000-a000-000000000002', NULL, NULL, 'system_revenue', 0.00),
  ('00000000-0000-4000-a000-000000000003', NULL, NULL, 'system_expense', 0.00)
ON CONFLICT (id) DO NOTHING;
