# Capital Boss — Obsidian Design System

**Capital Boss — Obsidian Design System** defines the visual identity, tokens, typography, component primitives, charting grammar, and UI rules for Capital Boss (Wildmind Games).

Its aesthetic combines deep obsidian dark surfaces, 1px architectural hairline framing, tabular financial typography (`Inter`), restrained glassmorphism, and electric purple brand accents reserved strictly for primary actions, selected states, and key progression indicators.

---

## 1. Visual Philosophy

1. **Executive Financial Clarity**: Every screen is structured like a high-craft financial terminal tailored for mobile gameplay — clear balance hierarchy, tabular numerals, and crisp negative/positive delta cues.
2. **Obsidian Depth Through Value, Not Drop-Shadow Noise**: Separation between screen background (`#0A0A0C`), primary cards (`#121216`), and elevated interactive controls (`#1C1C21`, `#242429`) relies on tonal contrast and 1px hairline borders (`#29292E`, `rgba(255,255,255,0.06)`, `rgba(255,255,255,0.12)`).
3. **Reserved Electric Purple**: Purple (`#7C3AED` / `#BF7AFB`) signals primary CTAs, active tabs/pills, focal gauges, and core progression. Never flood full cards or dashboards with purple fills.
4. **Pure Domain Separation**: Styling changes belong strictly in `src/theme/`, `src/components/`, `src/features/`, `src/app/`, and visual config arrays (`SECTOR_GRADIENTS`, `BANK_CARDS`, vault swatch properties). Never alter `src/engine/` or `src/database/` for presentation.

---

## 2. Semantic Color Tokens (`src/theme/tokens.ts`)

### Surfaces & Borders
| Token | Value | Usage |
| :--- | :--- | :--- |
| `colors.backgroundDeep` | `#030303` | Splash screen, deep obsidian framing |
| `colors.background` | `#0A0A0C` | Default screen canvas (`ScreenContainer` / `AppScreen`) |
| `colors.surface` | `#121216` | Default card surface, chart background |
| `colors.surfaceElevated` | `#1C1C21` | Elevated cards, filter pills, modals, sub-panels |
| `colors.surfaceInteractive` | `#242429` | Pressed controls, progress tracks, active segments, disabled buttons |
| `colors.border` | `#29292E` | Standard 1px hairline card/control border |
| `colors.borderSubtle` | `rgba(255, 255, 255, 0.06)` | Hairline dividers, list separators, inner wells |
| `colors.borderStrong` | `rgba(255, 255, 255, 0.12)` | High-emphasis containers, elevated modals, hero framing |
| `colors.glassSurface` | `rgba(18, 18, 22, 0.90)` | Bottom tab bar & overlay bar surface |
| `colors.glassElevated` | `rgba(28, 28, 33, 0.94)` | Elevated modal/bottom-sheet containers |
| `colors.scrim` | `rgba(3, 3, 3, 0.78)` | Modal & drawer dimmed backdrop |

### Brand Identity (Electric Purple — Reserved)
| Token | Value | Usage |
| :--- | :--- | :--- |
| `colors.primary` | `#7C3AED` | Solid primary CTA buttons, progress fills |
| `colors.primaryHover` | `#9333EA` | Highlight accent hover/emphasis |
| `colors.primaryPressed` | `#6D28D9` | Active pressed state of primary CTA |
| `colors.primaryGlow` | `#A855F7` | Subtle primary outline / focus halo |
| `colors.primaryAccent` | `#BF7AFB` | High-contrast purple text/icons on dark surfaces |
| `colors.primarySubtle` | `rgba(168, 85, 247, 0.10)` | Active pill tint, player highlight row |
| `colors.primaryBorder` | `rgba(168, 85, 247, 0.25)` | Selected card/pill hairline border |

### Financial & Semantic Colors
| Token | Value | Usage |
| :--- | :--- | :--- |
| `colors.success` / `colors.successAccent` | `#22C55E` / `#4ADE80` | Profits, positive market returns, active multipliers |
| `colors.successSubtle` / `colors.successBorder` | `rgba(34, 197, 94, 0.10)` / `0.24` | Positive pills, owned badges |
| `colors.danger` / `colors.dangerAccent` | `#EF4444` / `#F87171` | Losses, debt alerts, high risk, destructive actions |
| `colors.dangerSubtle` / `colors.dangerBorder` | `rgba(239, 68, 68, 0.10)` / `0.25` | Negative deltas, danger pills |
| `colors.warning` / `colors.warningSubtle` / `colors.warningBorder` | `#F59E0B` / `0.12` / `0.28` | Caution states, upgrade timers |
| `colors.information` / `colors.infoSubtle` / `colors.infoBorder` | `#38BDF8` / `0.10` / `0.24` | Informational telemetry, aviation routes, diamond vault accents |
| `colors.prestige` / `colors.prestigeSubtle` / `colors.prestigeBorder` | `#D4AF37` / `0.12` / `0.30` | **Strictly reserved** for luxury prestige ranks (#1 podium), gold bullion, executive crisis banners |

### Typography Colors
| Token | Value | Usage |
| :--- | :--- | :--- |
| `colors.textPrimary` | `#FAFAFA` | Primary values, headings, card titles |
| `colors.textSecondary` | `#A1A1AA` | Descriptions, subtitles, table labels |
| `colors.textMuted` | `#71717A` | Timestamps, axis labels, tertiary hints |
| `colors.textDisabled` | `#52525B` | Disabled labels/icons |
| `colors.textOnPrimary` | `#FAFAFA` | Labels on solid `#7C3AED` CTAs |

> **Accessibility rule**: Never indicate profit/loss or unlock status by color alone — always pair semantic color with `+`/`−` signs, directional icons (`TrendingUp`, `TrendingDown`), or explicit badge copy.

---

## 3. Typography (`Inter`) & Tabular Numerals

Bundled natively in `app.json` via the `expo-font` config plugin (XML font definitions on Android for synchronous `ReactFontManager` registration + iOS plist registration) and loaded in `src/app/_layout.tsx` via `@expo-google-fonts/inter` (`Inter_400Regular`, `Inter_500Medium`, `Inter_600SemiBold`, `Inter_700Bold`). `<Stack>` mounting is gated on `fontsReady` in `src/app/_layout.tsx` so Android Fabric never measures initial `<Text>` bounds against fallback system metrics before Inter is active.

> **Android Clipping Safety Rule**: Static `Inter_*` faces must **never** be paired with React Native `fontWeight` style properties (which trigger synthetic faux-bold glyph stretching and horizontal clipping on Samsung, OnePlus, Xiaomi, and Android 15+ devices). Always select weights solely via `typography.*` presets or `fontFamilies.regular | medium | semibold | bold`, and ensure every text style with `fontSize` specifies a typography preset or explicit `fontFamily`.

| Preset | Font Family | Size / Line Height | Notes |
| :--- | :--- | :--- | :--- |
| `typography.display` | `Inter_700Bold` | `32 / 38` (`-0.6` tracking) | Primary wealth/balance hero displays |
| `typography.h1` | `Inter_700Bold` | `24 / 30` (`-0.4` tracking) | Screen headers & modal titles |
| `typography.h2` | `Inter_600SemiBold` | `19 / 25` (`-0.2` tracking) | Section titles |
| `typography.h3` | `Inter_600SemiBold` | `17 / 22` | Sub-section headers |
| `typography.metric` | `Inter_700Bold` | `22 / 28` | Enforces `fontVariant: ['tabular-nums']` |
| `typography.cardTitle` | `Inter_600SemiBold` | `16 / 21` | Row & card headers |
| `typography.body` / `bodyMedium` | `Inter_400Regular` / `500` | `15 / 21` | Standard prose and controls |
| `typography.secondary` | `Inter_400Regular` | `13 / 18` | Secondary metadata |
| `typography.caption` | `Inter_500Medium` | `12 / 16` | Axis labels, helper annotations |
| `typography.micro` | `Inter_600SemiBold` | `11 / 14` (`0.4` tracking) | Compact status pills & badges |

Use `financialStyles.tabularValue`, `financialStyles.positiveText`, `financialStyles.negativeText`, or `financialStyles.prestigeText` on dynamic monetary counters so digits never jitter horizontally during foreground ticks.

---

## 4. Layout Scales (`spacing`, `radii`, `borderWidths`, `shadows`, `durations`)

- **Spacing** (`spacing`): `none: 0`, `xxs: 2`, `xs: 4`, `sm: 8`, `md: 12`, `lg: 16`, `xl: 24`, `xxl: 32`, `xxxl: 40`.
- **Border Radii** (`radii`): `xs: 4`, `sm: 8`, `md: 10`, `lg: 12`, `xl: 14`, `xxl: 18`, `full: 9999`. Avoid cartoonish oversized card radii (`>= 24`) outside modal bottom sheets.
- **Border Widths** (`borderWidths`): `hairline: 1`, `medium: 1.5`, `thick: 2`.
- **Opacities** (`opacities`): `pressed: 0.84`, `disabled: 0.46`, `subtle: 0.72`, `overlay: 0.78`.
- **Durations** (`durations`): `immediate: 120`, `normal: 180`, `transition: 240`, `celebration: 420`.
- **Icon Sizes** (`iconSizes`): `xs: 14`, `sm: 16`, `md: 18`, `lg: 22`, `xl: 26`, `hero: 48`.

---

## 5. Core Reusable Primitives

### Screen & Navigation Chrome
- `ScreenContainer` (`AppScreen` alias) — `src/components/ScreenContainer.tsx`: SafeArea obsidian canvas (`#0A0A0C`) with consistent horizontal (`spacing.lg`) padding, optional `contentStyle` density override, and scroll behavior.
- `PageHeader` (`AppHeader` alias) — `src/components/PageHeader.tsx`: Back navigation button (`44x44` hit ergonomics), `h1` title, and optional right slot.
- `SlideFromRightOverlay` — `src/components/SlideFromRightOverlay.tsx`: Respects `useReducedMotion()` (`react-native-reanimated`) while fading `colors.scrim` and sliding pushed detail overlays.
- `AdBannerSlot` — `src/components/AdBannerSlot.tsx`: Renders native AdMob `BannerAd` inside dark bottom framing and auto-collapses (`null`) in release builds or if an ad fails to fill (showing a slim preview bar only in `__DEV__`).
- Tab Chrome (`src/app/(tabs)/_layout.tsx`): `navTheme` glass bar (`colors.glassSurface`) with top active purple accent (`navTheme.indicator`), high-contrast inactive icons/labels (`navTheme.inactive: '#8E8E99'`), subtle hairline separator, and center circular Earn emblem.
- Inline Alert Surfaces: Priority executive/crisis banners use `colors.surface` with a `3px` left semantic border (`colors.warning`) instead of flooding large amber fills across cards.

### `src/components/ui/ObsidianPrimitives.tsx` (re-exported via `@/components/ui`)
| Component | Purpose |
| :--- | :--- |
| `Surface` | Tonal obsidian container (`tone`: `'deep' \| 'base' \| 'surface' \| 'elevated' \| 'interactive' \| 'glass'`, `borderAccent`: `'default' \| 'subtle' \| 'strong' \| 'primary' \| 'prestige'`) |
| `Card` | Pressable or static `1px`-bordered card (`elevated`, `selected`, `prestige` states) |
| `FinancialCard` | Elevated financial block card with standardized vertical rhythm |
| `MetricCard` | Compact KPI tile (`label`, `value` with `tabular-nums`, optional `hint`, `tone`, `icon`) |
| `BalanceDisplay` | Monetary hero readout (`display \| h1 \| metric`, semantic `tone`) |
| `SectionHeader` | Consistent section header with optional tabular `meta` count and right `action` |
| `PrimaryButton` / `SecondaryButton` / `GhostButton` | 48dp minimum touch targets (`minHeight: 48`), single-line autoscaling labels, subtle `0.985` press feedback |
| `IconButton` | `44x44` square surface icon trigger with `hitSlop={6}` & `accessibilityRole="button"` |
| `StatusBadge` | Semantic chip (`neutral \| primary \| success \| danger \| warning \| info \| prestige`) pairing tint + hairline border |
| `ProgressBar` | Track in `colors.surfaceInteractive` with `primary \| success \| warning \| prestige` fill |
| `SegmentedControl` | Horizontal switch with crisp active border highlight |
| `ListRow` / `TransactionRow` | `minHeight: 52` rows with optional divider, icon leading slot, and tabular amount trailing slot |
| `AssetCard` / `BusinessCard` | Domain aliases over `Card` |
| `EmptyState` / `LoadingState` | Standardized dark empty/spinner views |
| `ChartContainer` | Standardized Obsidian chart wrapper using `chartTheme.background` |
| `ObsidianModal` / `BottomSheet` | Scrim-backed dialogs and bottom sheets on `colors.glassElevated` |

### Usage Example
```tsx
import { BalanceDisplay, Card, PrimaryButton, StatusBadge } from '@/components/ui';
import { spacing } from '@/theme';

<Card elevated selected style={{ gap: spacing.md }}>
  <StatusBadge label="ACTIVE +6x" tone="primary" />
  <BalanceDisplay label="Hourly Profit" amount="$128,450.00" tone="positive" />
  <PrimaryButton label="Upgrade Facility" onPress={handleUpgrade} />
</Card>;
```

---

## 6. Charts, Maps & Iconography

- **Charts (`chartTheme` & `DetailedPriceChart.tsx`, `GameSalesCurveChart.tsx`)**:
  - Subtle `chartTheme.gridLine` (`rgba(255,255,255,0.06)`), bottom baseline in `colors.borderStrong`, muted tabular axis labels (`colors.textMuted`), and vertical gradient area fills fading from `0.22` opacity to `0.01`.
- **Aviation Map (`AirlineRouteMap.tsx`)**: Deep obsidian `#0B0B0F` radar background, subtle coordinate rings, neutral `#1B1B22` landmasses, `colors.information` (`#38BDF8`) active routes.
- **Iconography**: Exclusive vector icons via `lucide-react-native` (`strokeWidth` 1.75–2) and vector `BrandLogo` / `SectorGlyph` SVGs. Emojis must never be used as primary navigation or UI icons.

---

## 7. Visual Anti-Patterns (Forbidden)

1. **No Light-Theme Leaks**: Never hardcode `#FFFFFF`, `#F8FAFC`, `#F1F5F9`, `#E2E8F0`, or `#F3F6FA` as card, input, track, or screen backgrounds; never use dark slate text (`#0F172A`, `#1E293B`) on obsidian containers.
2. **No Legacy Flat Blues (`#2B7FFF`, `#2E7CF6`)**: Use `colors.primary` / `colors.primaryAccent` (`#7C3AED` / `#BF7AFB`) for active controls and CTAs.
3. **No Purple Flooding**: Keep card canvases `#121216` / `#1C1C21` and apply purple selectively.
4. **No Un-Localized Copy**: Every visible UI label belongs in `src/locales/en.json` and `src/locales/es.json`.

---

## 8. Guidelines for New Business Sectors

When implementing any future business sector view in `src/features/businesses/sectors/`:
1. Import shared containers, typography, and buttons from `src/features/businesses/components/businessDetailStyles.ts` (`styles.elevatedCard`, `styles.statsStrip`, `styles.primaryBtn`, `styles.secondaryBtn`, `styles.sectorTabBar`).
2. Add any sector-specific local styles using only `colors`, `borderWidths`, `radii`, `spacing`, and `typography` from `@/theme`.
3. Add a dark gradient pair to `SECTOR_GRADIENTS` in `src/config/businesses.ts` keeping luminance low enough so `#FAFAFA` header typography maintains >= 7:1 contrast.
4. Ensure every numeric metric uses `fontVariant: ['tabular-nums']` and every pressable control maintains >= 44dp hit height.
