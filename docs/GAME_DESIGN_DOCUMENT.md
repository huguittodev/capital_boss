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
- **Original Business Roster (5 Unique Sectors + Vertical Holding Synergies, up to 10 slots):**
  - **Coffee Roastery (`coffee_chain`):** expand cafes (`1–12`), balance barista headcount to maintain 100% Service Quality, unlock artisan menu lines (`pastries`, `cold_brew`, `specialty_roast`), and grow organic Brand Reputation (`+5` per cafe, `+10` per menu unlock). No paid temporary boosts (temporary income multipliers are reserved strictly for rewarded ads).
  - **Game Studio (`game_studio`):** hire Developers/Artists, upgrade Proprietary Engine (`Lv. 1–5`), create timed games choosing Genre/Scope/Creative Focus (with genre↔focus synergy bonuses), ship titles for seeded Critic Scores (`4.5★–9.8★`), launch payouts, fanbase growth, and hourly royalties.
  - **Cloud SaaS (`saas_startup`):** expand Server Racks (`2,500` users/rack; >85% load triggers `-50%` outage penalty), ship Feature updates, run User Acquisition sprints, hire Engineers, and pick Starter/Pro/Enterprise tiers governed by Product Quality thresholds.
  - **EV Automaker (`ev_automaker`):** build assembly lines (`1–12`), research Battery & Safety R&D (`+3%` sale price, `-2.5%` manufacturing cost per level), and unlock/produce 4 electric models (`ev_compact` through `ev_hyper`).
  - **Esports Franchise (`esports_club`):** scout & sign up to 5 pro players (`rookie`, `star`, `champion`), expand Arena capacity, and enter seeded championship tournaments for trophies, prize money, and fans.
  - **Vertical Holding Synergies & Mergers:** owning paired sectors (`saas_startup + game_studio`, `coffee_chain + esports_club`, `saas_startup + ev_automaker`) unlocks `+15%` revenue bonuses on both companies; qualifying empires merge into 4-stage holdings (`entertainment_holding`, `tech_holding`, `mobility_holding`), and any company can be liquidated at 70% valuation.
- **Functional Items & Collections:** `Garage`, `Hangar`, and `Harbor` facilities; parody luxury cars/aircraft/yachts (*Lamborini*, *DMW*, *Bugati*, *Cesna*, *Gulfstreamo*) with **85% resale**; and tiered collectibles (`Coins`, `Paintings`, `Retro Cars`, `Jewelry`, `Islands`) from `$500` to `$2.5B`.
- **Forbs Billionaires Ranking:** dynamic leaderboard comparing player Fortune against 15 fictional tycoons.
- Real-time 1s foreground settlement + analytical offline income modal (8h cap) + SQLite persistence + temporary SFX & haptics (`SoundService`).

### Phase 2 — Launchable MVP (In Progress)
- **Bloque 2A (Implemented ✅):** Real fictional **Investments** — 18 parody stocks with custom SVG brand logos, detailed intraday price charts, sorting pills, numeric quantity + Max trading, hourly dividends & company buyout tracking; 10 global rental properties with architectural SVG cards, sorting, renovations & 90% resale; and 8 volatile cryptocurrencies with SVG logos, detailed charts, and numeric quantity + Max trading.
- **Bloque 2B (Implemented ✅):** Complete replacement of Business Empire clones with 5 original, interconnected businesses (Coffee Roastery, Game Studio, Cloud SaaS, EV Automaker, Esports Franchise), +15% Vertical Holding Synergies, 3 Active Holding Mergers, 70% Company Liquidation, and safe 100% valuation refund migration for legacy saves.
- **Bloque 2C (Implemented ✅):** Living Economy (`recovery`, `expansion`, `peak`, `contraction`), timed sector shock events integrated into analytical offline settlement, **Capital Chronicle** (`/newspaper`) wire, **CEO Crisis Decisions** modal (`ExecutiveCrisisModal`) from Businesses & Newspaper, and **Residence Vault** (`/residence`) with 4 luxury estates, security upgrades, and 95% liquid bullion/diamond reserves feeding live Fortune.
- **Remaining Phase 2 Blocks:** Tutorial + Google Sign-In/Supabase + Rewarded AdMob + EAS Build APK (`2D`).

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
