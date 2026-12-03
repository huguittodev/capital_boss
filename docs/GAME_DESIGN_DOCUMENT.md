# Game Design Document — Capital Boss

## 1. Core Gameplay Loop
1. **Generate Active Seed Capital:** Tap the executive action card in Overview to earn initial virtual USD.
2. **Acquire Starter Businesses:** Invest seed cash into initial ventures (e.g., Street Food Cart / Local Bistro, Neighborhood Market, Boutique Delivery).
3. **Earn Passive Net Profit:** Businesses generate hourly revenue minus operating expenses (staff, upkeep, debt service).
4. **Reinvest & Optimize:** Upgrade business levels, hire staff, adjust growth strategy (`conservative`, `balanced`, `aggressive`), and manage reputation.
5. **Read the Living Economy:** Track the Financial Newspaper, economic cycle phases (`expansion`, `peak`, `contraction`, `recovery`), and sector trends.
6. **Diversify Capital:** Trade fictional equities, crypto, bonds, commodities, and acquire income-producing real estate.
7. **Build a Holding & Synergize:** Combine complementary sectors for vertical margin bonuses.
8. **Expand Prestige & Wealth:** Unlock luxury assets, complete milestone contracts, and scale into global conglomerates.

---

## 2. MVP vs. Full Catalog Scoping

### Phase 1 — Functional Prototype (Core Loop — Redesigned & Implemented ✅)
- Starts strictly from `$0.00` balance, `$1.00/click` at Level 1, progressing through tap levels (`Base`, `Silver`, `Gold`, `Platinum`, `Diamond` bank cards unlockable by Fortune).
- **4 genuinely distinct business mechanics** (up to 10 active company slots):
  - **Shop** (`local_shop`, `small_chain`, `large_chain`): stage upgrades + pricing strategy (`low`, `balanced`, `high`).
  - **Taxi Company:** starts at `$0/hr`, buy/sell fleet vehicles, expand garage slots, and set fare tariffs (`economy`, `standard`, `premium`).
  - **IT Company:** hire Developers & Designers (hourly salaries run even when idle) to complete timed software contracts for lump-sum payouts.
  - **Charter Aviation:** gated by owning a **Hangar** in Items; generates hourly charter income directly from aircraft owned in the player's Hangar.
- **Functional Items & Collections:** `Garage`, `Hangar`, and `Harbor` facilities; parody luxury cars/aircraft/yachts (*Lamborini*, *DMW*, *Bugati*, *Cesna*, *Gulfstreamo*) with **85% resale**; and tiered collectibles (`Coins`, `Paintings`, `Retro Cars`, `Jewelry`, `Islands`) from `$500` to `$2.5B`.
- **Forbs Billionaires Ranking:** dynamic leaderboard comparing player Fortune against 15 fictional tycoons.
- Real-time 1s foreground settlement + analytical offline income modal (8h cap) + SQLite persistence + temporary SFX & haptics (`SoundService`).

### Phase 2 — Launchable MVP (Feedback-Ready)
- **6 to 10 businesses** across early and mid-tier sectors (`restaurant`, `supermarket`, `ecommerce`, `transport`, `construction`, `real_estate`, `marketing_agency`, `logistics`).
- Basic fictional **Investments** (equities, crypto, dividend-paying real estate).
- **Living Economy v1 + Financial Newspaper** (deterministic macro cycles & sector events).
- **Signature Differentiator #1: Executive Crisis Decisions** (binary/ternary strategic choices triggered by newspaper headlines).
- **Luxury Assets v1** (starter cars, residences, collectibles).
- Full `en` / `es` i18n, interactive onboarding tutorial, Firebase Analytics + Sentry, and opt-in Rewarded AdMob placements.

### Phase 3 — Post-MVP Expansion (Driven by Player Feedback)
- Advanced sectors (`banking`, `investment_fund`, `insurance`, `hospitality`, `airline`, `game_studio`, `saas`, `ai_lab`, `social_network`, `automotive`, `energy`, `sports_club`, `tech_hardware`).
- **Signature Differentiator #2: Vertical Holding Synergies** (e.g., `ecommerce` + `logistics` + `marketing_agency` unlocks shared margin and CAC bonuses).
- **Signature Differentiator #3: Market Foresight Signals** (investigative analyst briefs hinting at upcoming cycle shifts for attentive players).
- Simulated AI/deterministic competitors, custom product R&D, M&A, IPOs, and optional Supabase cloud saves / seasonal leaderboards.

---

## 3. Navigation & UX Direction
**Theme:** Clean Airy Light Fintech (`#FFFFFF` canvas, `#F3F6FA` soft surfaces, `#0D9488 → #1E293B` Capital Boss hero gradient, `#2563EB` primary blue, `#10B981` emerald tap/profit juice, tabular typography).

**5 Primary Tabs (Business Empire Ergonomics — Center-Home):**
1. **Investing:** Sub-tabs for Shares (dividends & portfolio), Real Estate, and Cryptocurrency (Phase 2 active trading).
2. **Business:** Hourly income summary, `Start a business` step-by-step category flow, `Business mergers` progress blueprints, and `My companies (X/10)` tapping into per-sector management screens.
3. **Earnings (Center Default):** Hero gradient with tappable Bank Card (`My cards`), clicker level progress bar & level-up button, and dedicated white tap zone with green edge glow vignette and floating coin particles.
4. **Items:** Top facility cards (`Garage`, `Hangar`, `Harbor`), 3-column showroom strip (`Car Showroom`, `Aircraft Shop`, `Yacht Shop`), and 2-column `Collections` grid (`Coins`, `Paintings`, `Retro Cars`, `Jewelry`, `Islands`).
5. **Profile:** Fortune total, multicolor segmented bar, 2-column pastel breakdown grid, `Forbs List` live rank, `Statistics` gradient card, language/audio settings, and optional `Connect` (Phase 2 Google Sign-In).

Bottom `AdBannerSlot` architectural placeholder sits cleanly below the tab bar (returns `null` until Phase 2 AdMob integration).

---

## 4. Monetization Ethics
- Core game is 100% playable without paying.
- No forced interstitials after every tap or screen transition.
- **Rewarded Opt-In Placements:**
  - `income_boost_2x`: Temporary global revenue boost (e.g., 2x for 2 hours).
  - `offline_bonus_2x`: Double accumulated offline profit on return.
  - `construction_speedup`: Skip upgrade/expansion wait timers (Phase 2+).
  - `emergency_capital_grant`: Optional liquidity rescue during contractions.
