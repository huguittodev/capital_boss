# Capital Boss — Obsidian Audio Design System

**Source of Truth** for audio identity, architecture, mixing targets, and integration rules in Capital Boss (`feat/obsidian-audio`).

---

## 1. Sonic Philosophy

Capital Boss adopts an **Obsidian executive identity**: dark brushed slate, subtle violet luminance, razor-sharp tabular typography, and deliberate stillness. The audio direction mirrors those exact traits:

- **What it conveys:** Minimalist executive restraint, quiet ambition, institutional wealth, precision engineering, and earned prestige.
- **What it strictly avoids:** Cartoon arcade beeps, harsh square waves, casino coin cascades, noisy button spam during tab/switch browsing, forced background music, and audio ducking over the player's external music apps when BGM is turned off.
- **Role in gameplay:** Audio is strictly a non-blocking polish layer. Gameplay actions, economy math, and persistence must succeed identically even if audio hardware is muted, busy, or unavailable.

---

## 2. Music Direction & Playback Engine

- **Style:** Minimal Ambient Downtempo / Luxury Electronic / Architectural Lounge.
- **Tempo band:** `80–90 BPM` (steady pulse, no vocals, soft low-passed pads, restrained electric-piano / felt harmonics, controlled sub-bass).
- **Playlist rotation (`MUSIC_TRACKS` in `src/services/sound.ts`):**
  1. `obsidian_horizon.wav` — 82 BPM (`Dm9`)
  2. `midnight_capital.wav` — 86 BPM (`Fm9`)
  3. `glass_tower.wav` — 80 BPM (`Cm9`)
  4. `velvet_boardroom.wav` — 90 BPM (`Am9`)
- **Lifecycle rules:**
  - **Disabled by default (`musicEnabled: false`):** New players start in calm minimalism and can opt into ambient music anytime in Profile Settings without disturbing existing Spotify/YouTube playback (`interruptionMode: 'mixWithOthers'` when music is OFF, switching to `'duckOthers'` only when music is ON). Existing persisted player settings are always preserved.
  - Plays automatically once the user enables music (starting on load/toggle, never restarting when switching tabs or routes).
  - Selects next track randomly without repeating the previous track consecutively.
  - Performs an `1800 ms` equal-gain dual-deck crossfade (`MAX 2` music players simultaneously, zero silence gaps).
  - Pauses immediately on `background` / `inactive` AppState transitions (`shouldPlayInBackground: false`, `playsInSilentMode: true` so Android obeys Media Volume) and suspends cleanly during AdMob fullscreen ads (`suspendForAd` / `resumeAfterAd`).

---

## 3. Sound Effects Catalog (`SfxKey`)

### UI (Minimalist — Reserved Strictly for Feedback & Diagnostics)
| Key | Trigger / Intent | Base Gain |
| :--- | :--- | :--- |
| `ui_confirm` | Audio level preview confirmation | `0.76` |
| `ui_cancel` | Cancelled rewarded ad dismissal (`user_dismissed`) | `0.72` |
| `ui_error` | Invalid action / ad error | `0.78` |
| *(legacy UI keys)* | Aliased cleanly to `ui_confirm` / `ui_cancel` so navigation & routine configuration remain silent | — |

### Economy (`assets/audio/sfx/economy/`)
| Key | Trigger / Intent | Base Gain |
| :--- | :--- | :--- |
| `tap_money` | 7 preloaded non-repeating ElevenLabs Pro Obsidian tactile luxury clicks (`tap_money_1..7.wav`, 78–98 ms crisp damped brushed-steel & ceramic ticks) triggered once per accepted `tap`/`tapBatch` | `0.62` |
| `purchase_success` | 3 non-repeating fintech confirmation variants (`purchase_success_1..3.wav`) — general purchases & capital injections | `0.88` |
| `sale_success` | 3 non-repeating discreet mechanical register/bell settlement variants (`sale_success_1..3.wav`) — selling businesses, vehicles, real estate, auction lots, bullion | `0.88` |
| `investment_buy` | Warm banking confirmation chime for stocks & crypto acquisitions | `0.84` |
| `investment_sell` | Crisp tactile snap + warm cash-out bell resolution for stocks & crypto sales | `0.86` |
| `insufficient_funds` | Discreet downward tonal double-thud (`reason === 'insufficient_funds'`) | `0.78` |
| `offline_income_claim` | Realistic coin cascade settling into velvet vault tray | `0.96` |
| `tap_upgrade` | Watch-gear ratchet click + bright metallic coin chime | `0.88` |
| `income_boost` | Controlled surge whoosh + crystalline shimmer | `0.92` |
| `rewarded_ad_success` | 3 non-repeating golden reward chord variants (`rewarded_ad_success_1..3.wav`) for tap 6x & speedup ads | `0.94` |

### Business & Sectors (`assets/audio/sfx/business/`)
| Key | Trigger / Intent | Base Gain |
| :--- | :--- | :--- |
| `business_open` | Executive latch into ascending financial chord for founding any business or facility | `0.94` |
| `business_upgrade` | 3 non-repeating sleek technological progression variants (`business_upgrade_1..3.wav`) | `0.88` |
| `employee_hire` | Barista, developer/artist, engineer, executive, pilot director, CRO, esports pro | `0.80` |
| `project_started` | Timed upgrade construction, game project, property build, AI training, tournament, conglomerate op | `0.82` |
| `project_completed` | Warm marimba-and-pad resolution for completed business projects & maintenance | `0.94` |
| `product_launch` | Shimmering holographic digital celebration for games, DLCs, SaaS, EVs, Neobank, fashion, AI models | `0.96` |
| `auction_won` | Authentic wooden auctioneer gavel two-strike hit for winning / closing auction house acquisitions | `0.94` |
| `tournament_win` | Esports arena brass-synth triumph sting for 1st-place tournament victories | `0.96` |
| `contract_signed` | Embossed brass seal stamp onto heavy parchment for SaaS SLA & airline route contracts | `0.86` |
| `holding_created` | Monumental deep cinematic metallic impact + dark luxury chord for Holdings & Mergers | `0.98` |
| `ecosystem_link_created` | Cross-business synergy link activation | `0.88` |

### Assets & Vault (`assets/audio/sfx/assets/`)
| Key | Trigger / Intent | Base Gain |
| :--- | :--- | :--- |
| `vehicle_purchase` | Cars, private jets, yachts, airline aircraft batches | `0.78` |
| `luxury_purchase` | Executive bank cards & prestige tiers | `0.76` |
| `residence_purchase` | Luxury estates, real estate properties, property hold retention | `0.84` |
| `vault_open` | Residence security upgrades & vault chamber expansions | `0.88` |
| `metal_purchase` | Physical bullion reserves (`gold`, `silver`, `diamond`) | `0.88` |
| `collectible_obtained` | Rare gallery collectibles & curated auction lots | `0.92` |

### Progression & Events (`assets/audio/sfx/progression/`)
| Key | Trigger / Intent | Base Gain |
| :--- | :--- | :--- |
| `rank_up` | Empire Rank advancement (store action or foreground settlement) | `1.00` |
| `milestone_completed` | Podium/intermediate achievement milestone | `0.92` |
| `crisis_warning` | New Executive CEO Crisis dilemma spawned | `0.88` |
| `crisis_resolved` | Executive dilemma resolved | `0.90` |

### Corporate Brand Signature (`assets/audio/brand/`)
| Asset | Usage | Spec |
| :--- | :--- | :--- |
| `wildmind_intro.wav` | Smooth sleek cinematic air whoosh played once on `#000000` Wildmind Games logo intro without delaying load flow | 1.05s mono, `masterVolume * 0.85` |

---

## 4. Architecture, Priorities & Mixing

- **Single Centralized Service:** `soundService` in [src/services/sound.ts](file:///home/huguitto/capital_boss/src/services/sound.ts) built on `expo-audio`. Zero audio logic inside `src/engine/`.
- **Default Preferences (`DEFAULT_AUDIO_PREFERENCES` in `src/config/audio.ts`):**
  - `audioEnabled: true`
  - `musicEnabled: false` (opt-in ambient music)
  - `sfxEnabled: true`
  - `introSoundEnabled: true`
  - `hapticsEnabled: true`
  - `masterVolume: 0.80` (80%)
  - `musicVolume: 0.20` (20%)
  - `sfxVolume: 0.40` (40%)
- **Effective Gain Formulas:**
  - `effectiveMusic = audioEnabled && musicEnabled && !appBackgrounded && adSuspensionDepth === 0 ? clamp(masterVolume * musicVolume) : 0`
  - `effectiveSfx = audioEnabled && sfxEnabled && !appBackgrounded && adSuspensionDepth === 0 ? clamp(masterVolume * sfxVolume * sfxBaseGain) : 0`
- **Android Hardware Reliability Fixes & Prioritization:**
  - `playsInSilentMode: true` prevents Android `RINGER_MODE_VIBRATE` / silent ringer mode from muting game SFX/music (Android `AudioModule.kt` blocks all playback when `false`).
  - `Asset.fromModule(...).downloadAsync()` warms local `file://` URIs before creating `AudioPlayer`s so ExoPlayer has zero first-play buffering failure, and first play calls `play()` directly without a premature `seekTo(0)` race.
  - `tap_money`: `85 ms` audio cooldown, **7 preloaded non-repeating Obsidian tactile click `AudioPlayer`s** (`baseGain: 0.62`, `78–98 ms` damped luxury watch-crown tick with `5.8 kHz` mobile-speaker warmth filter), driven strictly after `useGameStore.tap()` / `tapBatch()` accepts `>= 1` token from the monotonic rate limiter (`MAX_TAPS_PER_SECOND: 10`, `TAP_BURST_CAPACITY: 4`). Multi-variant non-tap families (`purchase_success`, `sale_success`, `business_upgrade`, `rewarded_ad_success`) likewise pick non-repeating takes inside a bounded `16`-entry LRU `AudioPlayer` cache.
  - **Priority Masking (`350 ms`):** High-priority milestones (`rank_up`, `holding_created`, `product_launch`, `offline_income_claim`, `rewarded_ad_success`, `crisis_warning`, `residence_purchase`, `auction_won`, `tournament_win`) temporarily mute low-priority clicks (`tap_money`) for `350 ms` so routine taps never drown out major rewards.
  - Awaited native session restoration (`configureAudioMode()` + `setIsAudioActiveAsync(true)` before `player.play()`) plus a 350 ms post-ad AudioFocus recovery verification prevent `AudioModule.audioEnabled` races and lingering fullscreen AdMob focus from silently dropping resumed background music on Android.

---

## 5. Rules for Future Sectors (e.g., Aerospace Corporation)

When adding a new sector (such as the planned Aerospace Corporation):
1. Connect engine actions in `src/stores/useGameStore.ts` to existing semantic keys (`project_started` for mission prep / R&D, `product_launch` for rocket launch, `project_completed` or `achievement_unlocked` for mission completion, `business_open` / `business_upgrade` for opening and scaling).
2. Add custom `.wav` assets only if a sonic signature is genuinely missing and cannot be served cleanly by an existing semantic key.
3. Keep all audio assets normalized below `-0.5 dB` (`peak <= 0.94`), trimmed cleanly without trailing silence, and within the APK audio budget (`10–15 MB`).
4. Document any added or replaced audio files in `docs/AUDIO_ASSETS_LICENSES.md` and regenerate via `scripts/generate-obsidian-audio.py` if procedural.

---

## 6. Budget & Performance Targets

- **Current bundle footprint (`assets/audio/`):** `11.32 MB` total on disk (`~9.8 MB` BGM, `~1.44 MB` active SFX across `48` files, `~90.8 KB` Wildmind intro), requiring zero network calls and zero background permissions.
- **Latency targets:** Preloaded 7-coin `tap_money` pool avoids native decoder initialization and `< 2 ms` onset trimming eliminates lag on click; single-batch `tapBatch()` keeps Android 4-finger multitouch bursts at 60 fps.
