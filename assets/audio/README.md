# Capital Boss Audio Assets

This folder holds sound effects (`sfx/`) and background music (`music/`).
Current `.wav` files in `sfx/` are clean temporary placeholders generated for Phase 1 testing. Replace them with final licensed `.mp3`/`.wav` assets using the exact filenames expected by `src/services/sound.ts`.

## Expected Files

| Path | Usage | Recommended Length / Style |
| :--- | :--- | :--- |
| `assets/audio/sfx/tap_money.wav` | Main executive card tap | 50–120 ms, soft crisp tick/pop |
| `assets/audio/sfx/upgrade.wav` | Tap upgrade or business level up | 200–450 ms, clean ascending fintech chime |
| `assets/audio/sfx/buy_business.wav` | Opening a new business or buying an asset | 400–800 ms, rich deal-closed chime |
| `assets/audio/sfx/offline_claim.wav` | Claiming offline income / bonus | 500–900 ms, warm vault reward chime |
| `assets/audio/sfx/error.wav` | Insufficient funds / blocked action | 150–250 ms, soft muted low tone |
| `assets/audio/sfx/news_alert.mp3` | *(Phase 2)* Financial Newspaper / Executive Decision | 300–500 ms, subtle newsroom alert |
| `assets/audio/music/bgm_main.mp3` | *(Phase 2)* Background ambient loop | 60–120 s seamless corporate lo-fi / lounge loop |
