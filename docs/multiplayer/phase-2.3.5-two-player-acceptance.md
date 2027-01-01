# Capital Boss — Phase 2.3.5: Real Cloud Two-Player Acceptance & Phase 2.4 Handoff

> **Date:** 2027-01-01  
> **Branch:** `feat/phase-2-multiplayer`  
> **Cloud Staging Project:** `hflwlsbqehbvjwfzzesu` (`https://hflwlsbqehbvjwfzzesu.supabase.co`)  
> **Budget Spent:** `\$0`

## 1. Confirmed Acceptance History

- **`CLOUD_STAGING_SINGLE_DEVICE_HUMAN_ACCEPTANCE = 13/13 PASS`**
  1. Open Capital Boss Dev — `PASS`
  2. Google authentication with an authorized account — `PASS`
  3. Multiplayer profile creation — `PASS`
  4. Cooperative company creation — `PASS`
  5. Session persistence after restarting the application — `PASS`
  6. Completely shut down the development computer — `PASS`
  7. Disable mobile Wi-Fi — `PASS`
  8. Enable mobile cellular data — `PASS`
  9. Open Capital Boss Dev with the computer powered off — `PASS`
  10. Access the existing profile and cooperative company — `PASS`
  11. Execute a new operation requiring a server connection — `PASS`
  12. Refresh and verify that the operation was persisted — `PASS`
  13. Restart the application and verify persisted changes — `PASS`
- **`PC_INDEPENDENT_CLOUD_OPERATION = PASS`**
- **Two-player human acceptance (`PHYSICAL_PLUS_EMULATOR_PASS`):** `NOT_TESTED` / `PENDING`
- **Multi-physical-device acceptance (`PHYSICAL_MULTI_DEVICE_PASS`):** `NOT_TESTED` (developer currently has 1 physical phone)
- **Automated cloud synthetic runner (`npm run test:multiplayer:staging`):** `BLOCKED` (no `.env.test.local` or `STAGING_SUPABASE_SERVICE_ROLE_KEY`; allowlist kept strictly enabled)

## 2. Verified Remote Infrastructure & Security Advisor Audit

- **Database:** `14` migrations applied (`20261230000100`–`20261230001400`), `26/26` public tables with RLS enabled (`0` without RLS), `enforce_allowlist = true`, `allowlisted_count = 2`, `auth_users = 1`, `profiles = 1`, `companies = 1`, `members = 1`, `negative_balances = 0`, `unbalanced_txs = 0`.
- **Schema privileges:** `PUBLIC = false`, `anon = true`, `authenticated = true`, `service_role = true`.
- **Auth settings:** `external.google = true`, `external.email = false`, `anonymous_users = false`, `phone = false`.
- **Live HTTPS probes:** `anon` blocked on `profiles` (`401 / 42501`), `rpc_get_my_wallet` (`401 / 42501`), `rpc_provision_profile` (`401 / 42501`); malformed JWT rejected (`401 / PGRST301`); fake Google ID token rejected (`400 Bad ID token`); email signup rejected (`400 email_provider_disabled`).
- **Deep audit of the 2 security advisor notices:**
  1. `rls_enabled_no_policy` (`5` server-only tables: `content_reports`, `game_config_versions`, `onboarding_funding_claims`, `rate_limit_buckets`, `reserved_handles`) — **0 grants** to `PUBLIC`/`anon`/`authenticated` (`rls_no_policy_grants: null`). Intentionally inaccessible to clients.
  2. `authenticated_security_definer_function_executable` (`48` public `SECURITY DEFINER` RPCs) — **`0` callable by `PUBLIC` or `anon`**, **`0` unsafe `search_path`** (all `SET search_path = ''`), `47/48` check `is_active_account`/`is_staging_access_allowed`/membership, and `rpc_request_account_deletion` acts strictly on `auth.uid()`'s own existing profile.
- **Production release blockers (documented, not skipped):**
  - P0 Fashion Brand Runway Collections exploit (Phase 2.4).
  - Real two-player cooperative acceptance (this checklist).
  - Separate production Supabase project + production Google OAuth / signing certificate + privacy policy / Google Play Data Safety declarations for multiplayer accounts.

## 3. Checklist de Aceptación Humana para 2 Jugadores (15–25 min)

Usa **Móvil físico (Jugador 1, cuenta Google #1)** + **Emulador `CapitalBoss_Staging_Player2` (Jugador 2, cuenta Google #2)**.

### A. Autenticación e identidad
- [ ] A1. En el emulador, inicia sesión con la **segunda cuenta Google autorizada** y crea el perfil del Jugador 2.
- [ ] A2. Confirma que ambos tienen `@handle` y perfil distintos.
- [ ] A3. Confirma que los datos del modo individual en ambos clientes siguen intactos y separados.

### B. Funciones sociales
- [ ] B1. Desde Jugador 1, busca al Jugador 2 por `@handle` y envía solicitud de amistad.
- [ ] B2. En Jugador 2, acepta la solicitud y comprueba que ambos aparecen en **Amigos**.
- [ ] B3. Envía invitación a la empresa cooperativa (o genera y canjea un código de invitación) desde Jugador 1.
- [ ] B4. Confirma que no se permiten invitaciones duplicadas y acepta desde Jugador 2.

### C. Ciclo de vida de la empresa cooperativa
- [ ] C1. Ambos jugadores ven la misma empresa y el reparto correcto de propiedad (`50% / 50%` o el ofertado).
- [ ] C2. Asigna departamentos (`CEO`, `Operaciones`, `Marketing`, `Finanzas`) entre ambos jugadores.
- [ ] C3. Ambos confirman el consentimiento y **activan la empresa**.
- [ ] C4. Pulsa **Actualizar** en ambos clientes y verifica estado idéntico.

### D. Gameplay cooperativo real
- [ ] D1. Ejecuta al menos una acción de **CEO**, una de **Operaciones**, una de **Marketing** y una de **Finanzas** desde el socio asignado.
- [ ] D2. Ajusta presupuestos de departamentos y verifica el cambio tras actualizar en el otro jugador.
- [ ] D3. Acepta un contrato comercial y avanza en sus requisitos (o verifica su estado visible en ambos clientes).
- [ ] D4. Verifica caja compartida, ingresos/gastos y el **historial de actividad** en ambos clientes.
- [ ] D5. Si hay propuesta de gobernanza/dividendos elegible, crea propuesta, vota con ambos y ejecútala una sola vez.

### E. Persistencia y resiliencia
- [ ] E1. Cierra por completo la app en ambos dispositivos, vuelve a abrirla y verifica que sesiones y empresa persisten.
- [ ] E2. Simula una pérdida temporal de red en uno de los clientes, verifica el aviso de copia desactualizada y recupera con **Reconectar** / **Actualizar**.
- [ ] E3. Verifica que acciones repetidas no duplican gastos ni recompensas.

### F. Integridad financiera
- [ ] F1. Sin saldos negativos por operaciones inválidas.
- [ ] F2. Sin pagos/recompensas duplicadas.
- [ ] F3. Un socio no puede gastar o actuar fuera de su permiso.

### Puntuación de experiencia (1 a 10)
- **Diversión:** ___ / 10
- **Claridad de interfaz:** ___ / 10
- **Cooperación:** ___ / 10
- **Diferenciación de roles:** ___ / 10
- **Progresión:** ___ / 10
- **Rejugabilidad:** ___ / 10
- **Comentarios / fricciones:** *(anotar aquí)*

## 4. Handoff para Fase 2.4 — Remediación Económica Crítica

- **Rama limpia ya creada (sin tocar):** `fix/critical-economy-exploits` @ `0039d1d41fdd13c535c2dad2513cbc7bfba4270b` (sobre `release/1.0.5`, cero código multijugador inacabado).
- **Prioridad P0 #1:** `src/engine/sectors/fashionHouse.ts` y `src/features/businesses/sectors/FashionHouseSectorView.tsx` — reproducir e implementar ciclo de producción con duración persistente para **Runway Collections** (reporte real: `\$550M → \$850M = \$300M` neto inmediato sin cooldown).
- **Auditoría P0/P1 de los demás sectores (`src/engine/sectors/`):** `streetStand`, `coffee`, `gameStudio`, `saas`, `evAutomaker`, `esports`, `auctionHouse`, `globalAirline`, `neobank`, `propertyDeveloper`, `aiLab`, `holdings`.
- **Requisitos obligatorios:** pruebas de regresión + `npm run test:economy:exploits`, compatibilidad de guardados existentes (sin penalizar dinero histórico), y verificación estricta de aislamiento entre economía individual y multijugador.
- **Fuera de alcance antes de `v1.1.0`:** transferencias entre jugadores, mercados globales, Cloud Save individual, chat de texto libre, nuevos sectores.
