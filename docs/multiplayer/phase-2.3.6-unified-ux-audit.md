# Capital Boss — Phase 2.3.6: Unified Solo & Cooperative UX Audit

**Branch:** `feat/phase-2.3.6-unified-coop-ux` (branched from `feat/phase-2-multiplayer` @ `1e4cf8a879db5faee44a8cc1e019f6ab637d4d6a`)

**Cloud Staging:** `hflwlsbqehbvjwfzzesu` (16/16 migrations live — zero DB changes required)

**Cost Incurred:** `$0`

---

## 1. Confirmed Technical Human Acceptance (Baseline)
- Cloud Staging individual acceptance: **13/13 PASS**
- Physical Android device + emulator two-player acceptance: **33/33 PASS**
- Company activation: **PASS**
- Bidirectional automatic synchronization (Realtime private broadcast): **PASS** (`< 1s` observed latency)
- Cooperative gameplay, department actions, commercial contracts, governance/voting, dividend distribution: **PASS**
- Session persistence, network interruption & recovery, observable financial integrity: **PASS**

## 2. Subjective Developer Evaluation (Baseline — Before Phase 2.3.6)

| Dimension | Baseline Score | Phase 2.3.6 Target |
| :--- | :---: | :---: |
| Fun | 2 / 10 | >= 7 / 10 |
| Interface clarity | 1 / 10 | >= 8 / 10 |
| Cooperation | 5 / 10 | Improved visibility |
| Role differentiation | 5 / 10 | Improved icons & lead ownership |
| Progression | 4 / 10 | Progress bars & visual feedback |
| Replayability | 4 / 10 | Portfolio capacity & multi-company clarity |
| Visual consistency with Solo | Not yet scored | >= 9 / 10 |

**Average baseline:** 3.5 / 10.

Developer quote:
> "La idea está bien, pero quiero que sea el mismo formato que en modo individual, que tenga el saldo que generan las empresas y luego que pueda añadir distintas empresas cooperativas pero que sea el mismo formato y la misma interfaz y con iconos y el mismo estilo."

## 3. 10-Point Comparative Audit (Solo vs. Previous Co-op)

1. **Header balance mismatch:** `BusinessesScreen.tsx` showed Solo cash (`$10.00`) in the top-right pill even while viewing `Co-op`.
2. **Admin-card header bloat:** `MultiplayerFoundationView.tsx` stacked profile name, `STAGING · Cloud`, `Live`, `Sign out`, and `Home / Friends / Discover` inside a bordered card taking ~35% of the viewport above the business list.
3. **Zero icons in multiplayer:** Solo uses circular gradient `SectorBadgeIcon`, `Plus`, `Layers`, `Users`, `BarChart3`, `ChevronRight`, `Wallet`, `Clock`, `CheckCircle2`; Co-op rendered plain text everywhere.
4. **Double horizontal margins:** `coopStyles.card` added `marginHorizontal: spacing.md` inside `ScreenContainer`'s padding, narrowing cards compared to Solo.
5. **No portfolio income hero:** Co-op lacked Solo's Obsidian `incomeHeroCard` showing estimated hourly profitability across active companies (with explicit separation from spendable personal cash).
6. **Weak company cards:** Co-op rows showed only name, `%`, and a single text line — missing sector icon, company level, hourly net profit, actionable badge, and `X/3` slot counter.
7. **Cramped inline detail screen:** Opening a company injected `CoopCompanyDashboard` below the admin card with wrapped 2-line tabs instead of pushing a native full-screen route matching Solo's `BusinessDetailScreen.tsx` (`/business/[id]`).
8. **Basic company creation flow:** Creating a business used a plain text modal instead of Solo's `NewBusinessScreen.tsx` (`/business/new`) visual sector card grid + confirmation modal.
9. **Flat department & governance UI:** No desk icons, no `ProgressBar` for upgrade levels/contracts/votes, no haptic feedback, and no inline action confirmation.
10. **Unclear money boundaries:** Users could easily confuse personal online wallet cash, company operating cash, locked growth reserve, safety reserve, and estimated ownership-adjusted profit.

## 4. Unified Information Architecture
- **Main `Business` tab (`Solo | Co-op` toggle preserved):**
  - Header top-right pill switches cleanly to `CoopHeaderBalancePill` (Online Wallet) while in `Co-op` mode; Solo mode remains 100% untouched.
  - **Co-op Portfolio View** mirrors Solo `BusinessesScreen.tsx`:
    1. Obsidian Income Hero Card (est. ownership share `/h`, companies output `/h`, company cash total, handle + live sync status + compact refresh/sign-out controls).
    2. Dual 50/50 Action Row (`+ Start Co-op` -> `/business/coop/new` | `Partners` button with notification badge opening BottomSheet for Friends & Invites).
    3. Contextual single-line ticker (offline/reconnecting banner or incoming invitation alert).
    4. `My cooperative companies` header + `X/3` slot counter.
    5. Solo-style company cards with `CoopSectorBadgeIcon`, actionable corner badge, level, ownership %, operating cash, and hourly net profit.
- **Native Full-Screen Routes (`withSlideFromRight`):**
  - `/business/coop/new` — Visual 2-column sector card grid (`Create`) + `Join & Match` tab + pinned Online Wallet footer.
  - `/business/coop/[id]` — Edge-to-edge sector gradient hero, floating overlapping income card, 2-column KPI tiles, advisor tip / activation panel, single-line 4-tab `SegmentedControl` (`Overview | Desks | Contracts | Finance`), and pinned `Company cash` footer.

## 5. Financial Semantics (Server-Authoritative, Zero Float Drift)
- **Personal multiplayer wallet:** spendable cash from `rpc_get_my_wallet` (top-right header pill + `/business/coop/new` footer).
- **Company operating balance:** cash owned by the company (company cards, detail footer, treasury card).
- **Restricted growth capital:** locked capital not spendable outside permitted rules.
- **Estimated share / hour:** `hourlyNet * ownershipBps / 10000` via `decimal.js` — explicitly labeled as estimated and paid via dividends, never summed into personal cash.
- **Distributed dividends:** only actual executed dividend proposals transfer funds to personal wallets.
- **Solo vs. Co-op isolation:** strictly separated; zero reads from `useGameStore` inside multiplayer components.

## 6. Documented Security Note (Tracked for Phase 2.5)
- **Connected-subscriber revocation:** Supabase evaluates `realtime.messages` RLS policies at channel join time. A user revoked after joining may continue receiving minimal invalidation hints (`{ scope, event, company_id, ts }`, ~119 B, zero PII/balances) until reconnect/JWT refresh, but cannot access any protected data because every authoritative read/write RPC checks allowlist and active membership on every request. Full active WebSocket disconnect automation remains tracked for **Phase 2.5**.
