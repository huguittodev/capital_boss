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

### Phase 1 — Functional Prototype (Core Loop)
- Balance, net worth, lifetime earnings, and tap clicker.
- **3 starter businesses** (`restaurant`, `supermarket`, `ecommerce`) with buy + upgrade + passive hourly net profit.
- Real-time foreground settlement + analytical offline income modal on return.
- Local SQLite persistence + basic Overview financial dashboard.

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
**Theme:** Dark Premium Fintech (deep obsidian `#0B0F17`, elevated cards `#131A26`, emerald profit `#10B981`, gold prestige `#F59E0B`, crisp tabular typography).

**5 Primary Tabs (Portrait Mobile-First):**
1. **Overview:** Liquid balance, net worth, net cashflow/hr, primary active tap card, latest Financial Newspaper ticker, and pending Executive Decision alerts.
2. **Businesses:** Owned companies list, quick upgrade/hire controls, sector catalog, and holding synergy badges.
3. **Investments:** Fictional stock exchange, crypto tracker, bonds/commodities, and rental property portfolio.
4. **Assets:** Luxury cars, mansions, jets, yachts, private islands, and unlockable prestige collections.
5. **Profile:** Boss stats, achievements, transaction ledger, language switcher (`EN`/`ES`), feedback link, and diagnostics.

---

## 4. Monetization Ethics
- Core game is 100% playable without paying.
- No forced interstitials after every tap or screen transition.
- **Rewarded Opt-In Placements:**
  - `income_boost_2x`: Temporary global revenue boost (e.g., 2x for 2 hours).
  - `offline_bonus_2x`: Double accumulated offline profit on return.
  - `construction_speedup`: Skip upgrade/expansion wait timers (Phase 2+).
  - `emergency_capital_grant`: Optional liquidity rescue during contractions.
