# Changelog

All notable changes to **Capital Boss** (`com.capitalboss.app`) are documented in this file.

---

## [1.0.1] - 2026-12-11

### Performance & App Size Optimizations
- **Image Optimization (`assets/images/`):**
  - Removed 15 unused Expo starter/source files (`logo-emblem.png`, `logo-glow.png`, `tutorial-web.png`, `react-logo*.png`, `expo-badge*.png`, `expo-logo.png`, `tabIcons/`).
  - Converted branding screens (`loading-screen.webp`, `studio-logo.webp` preserving alpha channel) and all 51 item/property photos to WebP.
  - Compressed required Android/Expo PNG icons (`icon.png`, `android-icon-foreground.png`, `android-icon-background.png`, `android-icon-monochrome.png`, `favicon.png`) while preserving exact dimensions and PNG alpha transparency.
- **Audio Optimization (`assets/audio/`):**
  - Converted the 4 ambient background music tracks from uncompressed PCM `.wav` to `.m4a` (AAC-LC 96 kbps stereo, `+faststart`), smoothly crossfaded via the dual-deck audio engine.
  - Converted `wildmind_intro` and 41 non-tap SFX to `.m4a` (AAC-LC 64–80 kbps mono, `+faststart`).
  - Kept the 7 rapid-fire money tap effects (`tap_money_1..7.wav`) as compact 22.05 kHz mono 16-bit WAV (~3.4–4.3 KB each) for zero codec priming latency during 10 CPS multitouch sessions.
- **Font & Icon Bundle Trimming:**
  - Replaced the `@expo-google-fonts/inter` barrel import in `src/app/_layout.tsx` with direct subpath imports for the 4 active weights (`400Regular`, `500Medium`, `600SemiBold`, `700Bold`), removing 14 unused Inter `.ttf` weights from the Android bundle.
  - Added `src/components/icons.ts` using official `lucide-react-native/icons/*` subpath exports for the 93 icons actually used in the app, halving Metro module count (`3,862 → 1,918`) and reducing Hermes bytecode size.
- **Unused Native Dependencies Removed:**
  - Removed 6 unused native dependencies: `@expo/ui`, `react-native-reanimated`, `react-native-worklets`, `react-native-gesture-handler`, `expo-device`, and `expo-symbols`.
  - Replaced `SlideFromRightOverlay` with React Native's built-in `Animated` (`useNativeDriver: true`, respecting `AccessibilityInfo.isReduceMotionEnabled`) and replaced `GestureHandlerRootView` with `View`.
- **EAS Build Hygiene:**
  - Added `.easignore` preserving all `.gitignore` security exclusions (`.env`, `.env.*`, `credentials/`, `credentials.json`, `*.jks`, `*.keystore`, `*.p12`, `*.key`, `*.pem`) while excluding non-runtime folders (`marketing/`, `docs/`, `tests/`, Python scripts) and preserving `scripts/admobConfig.js`.
  - Pinned Android `compileSdkVersion: 37` (with `targetSdkVersion: 36`, `minSdkVersion: 24`) and EAS Build image `sdk-58`.

### Measured Storage Impact
- **Repository assets (`assets/`):** `17.86 MB → 3.42 MB` (`-14.44 MB`, `-80.8%`)
  - `assets/images/`: `6.53 MB → 1.82 MB`
  - `assets/audio/`: `11.32 MB → 1.60 MB`
- **Inter font assets in bundle:** `6.25 MB (18 TTFs) → 1.37 MB (4 TTFs)` (`-4.88 MB`)
- **Android Hermes bytecode (`entry.hbc`):** `7.5 MB → 4.9 MB` (`-2.6 MB`)
- **Full Android Metro export (`npx expo export --platform android`, JS + assets + fonts):** `~31.6 MB → 9.5 MB` (`-22.1 MB`, `-70%`)
- **Final `.aab` size, per-device Google Play download size, and installed size:** *Pending generation of the v1.0.1 production `.aab` via EAS Build and inspection with `bundletool` / Google Play Console.*

### Save & Upgrade Compatibility (from 1.0.0)
- **100% backward-compatible with v1.0.0 installations:** Zero changes to SQLite schema (`src/database/`), engine state contracts (`src/engine/`), migration versions, economy rules, package name (`com.capitalboss.app`), or signing credentials.
- Existing balances, net worth, businesses, holdings, investments, real estate, collections, achievements, daily contracts, streaks, audio preferences, and language settings persist seamlessly on in-place update.

### Verification & Pending Checks
- **Executed & Passed (CI/Local):** `npx expo-doctor` (20/20), `CI=1 npx expo install --check`, `npm run typecheck`, `npm run lint`, `npm run verify:ads`, `npm test -- --runInBand` (30 suites, 181 tests), `npx expo export --platform android` (9.5 MB), `.easignore` security archive simulation (292 files, 0 leaked secrets).
- **Pending (Requires Android Device / EAS AAB):** Remote production `.aab` build (`versionCode` auto-incremented on EAS), `bundletool` per-device size check, 16 KB ELF alignment verification on final `.aab`, and real-device update testing over v1.0.0 (cold boot, `.m4a` playback & music crossfade, `SlideFromRightOverlay` smoothness, SQLite save preservation, offline income, and AdMob test ads).

---

## [1.0.0] - 2026-12-11

### Initial Closed Alpha Release (Google Play)
- Complete Obsidian UI, 11 specialized business sectors, non-destructive holdings & ecosystem links, stock/crypto/real-estate markets, luxury vault & residences, daily contracts, 60 permanent achievements & exclusive bank cards, Obsidian Audio System, SQLite persistence, and AdMob + Google UMP privacy integration.
