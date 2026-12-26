# Auditoría Técnica de Integración del SDK de AdMob y UMP (`Capital Boss`)

**Repositorio auditado:** `/home/huguitto/capital_boss` (rama `fix/admob-audit-compliance`, derivada de `421fc2c`)  
**Módulo nativo:** `react-native-google-mobile-ads@^17.5.0` (Expo SDK `~58.1.2`, React Native `0.88.2`)

---

## 1. Configuración de `app.json`, `app.config.js`, `eas.json` y `scripts/admobConfig.js`

| Aspecto auditado | Implementación observada | Resultado |
|---|---|---|
| **Separación de entornos (`development` / `preview` / `production`)** | `eas.json` fuerza explícitamente `EXPO_PUBLIC_APP_ENV` y `EXPO_PUBLIC_ADMOB_TEST_MODE` (`true` en dev/preview, `false` en production). | **PASS** |
| **Validación fail-closed en compilación** | `scripts/admobConfig.js` impide compilar `production` si `EXPO_PUBLIC_ADMOB_TEST_MODE !== 'false'`, si faltan IDs reales o si detecta IDs de prueba (`3940256099942544`). Verificado con `npm run verify:ads` (6/6 aserciones negativas). | **PASS** |
| **Plugin en `app.config.js` y `AndroidManifest.xml`** | Inyecta dinámicamente `androidAppId`, `delayAppMeasurementInit: true`, `optimizeInitialization: true`, `optimizeAdLoading: true`. Verificado con `EXPO_PUBLIC_APP_ENV=production EXPO_PUBLIC_ADMOB_TEST_MODE=false EAS_BUILD_PLATFORM=android npx expo config --type public --json`: inyecta `ca-app-pub-7268796706023421~5179775990`. | **PASS** |
| **Bloqueo de permisos innecesarios** | `app.json` + `app.config.js` bloquean `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE`, `RECORD_AUDIO`, y en no-desarrollo también `SYSTEM_ALERT_WINDOW`. | **PASS** |
| **Reglas ProGuard / R8 (`expo-build-properties`)** | `app.json` conserva reglas `-keep` explícitas para `io.invertase.googlemobileads.**`, `com.google.android.gms.ads.**`, `com.google.android.ump.**` y `com.google.ads.mediation.**` (`enableMinifyInReleaseBuilds: false`). | **PASS** |
| **Identificadores en runtime (`src/config/ads.ts`)** | `resolveRuntimeAdConfig()` usa `TestIds` cuando `isTestMode` es `true`, y en producción con `!isTestMode` exige IDs reales válidos o falla en modo cerrado (`misconfigured_production`). | **PASS** |

---

## 2. Consentimiento Google UMP (`src/services/adConsent.ts`) y ciclo de vida (`src/services/ads.ts`)

1. **Orden de inicialización (`bootstrapAdsAndConsent` en `src/app/_layout.tsx`):**
   - Ejecuta `gatherAdConsent()` (`requestInfoUpdate` + `loadAndShowConsentFormIfRequired`) **antes** de `MobileAds().setRequestConfiguration()` y `MobileAds().initialize()`.
   - Incluye timeout de `12000 ms` en actualización UMP y throttle de refresco de `30000 ms` al volver a primer plano (`AppState`).
   - En pruebas unitarias (`tests/services/ads.test.ts`), si `canRequestAds === false`, `MobileAds().initialize()` **no se llama** y las solicitudes de anuncio devuelven `consent_required`.
2. **Clasificación y tratamiento de audiencia:**
   - `setRequestConfiguration` aplica `maxAdContentRating: 'T'`, `tagForChildDirectedTreatment: false`, `tagForUnderAgeOfConsent: false`.
   - `debugGeography` solo puede activarse cuando `EXPO_PUBLIC_ADMOB_TEST_MODE === 'true'` (nunca en producción).
3. **Acceso a preferencias de privacidad:**
   - `ProfileScreen.tsx` expone el botón **"Privacidad de Anuncios" / "Ad Privacy Preferences"** conectado a `showAdPrivacyOptionsForm()`, seguido de `refreshAdsIfNeeded()`.
4. **Anuncios recompensados (`ExpoGoSafeAdsService.showRewardedAd`):**
   - Comprobación de conectividad antes y después del anuncio.
   - Bloqueo single-flight (`activePresentation` en servicio y `adWatchingPlacement` en `useGameStore.ts`) que impide aperturas duplicadas o solapadas.
   - Limpieza explícita de listeners (`removeAllListeners` + `destroy`) al cerrar/fallar.
   - La recompensa solo se concede tras `LOADED` + `EARNED_REWARD` + `CLOSED` + comprobación de conexión, usando `rewardId` idempotente en `PlayerProfile.claimedRewardIds`.
   - **Audio del juego:** `showRewardedAd` pausa la música de fondo antes de mostrar y reanuda al cerrar/fallar.
   - **Fallos de red/no-fill/SDK ausente:** Nunca bloquea el arranque del juego ni congela la app; en producción sin SDK falla cerrado (`sdk_unavailable`), y el fallback simulado solo existe si `__DEV__ && adCfg.isTestMode`.

---

## 3. Banner persistente (`src/components/AdBannerSlot.tsx`)

- Espera a `canRequestAds && sdkInitialized` antes de renderizar `<BannerAd />`.
- Envuelto en `<BannerErrorBoundary>` para capturar fallos nativos sin cerrar la app.
- Reintenta carga tras volver a primer plano (`AppState === 'active'`) respetando un enfriamiento de `60 s` y un máximo de `3` reintentos.
- En compilaciones de producción (`!__DEV__`), si el banner no puede renderizarse, falla o aún no hay consentimiento/inicialización, devuelve `null` (**colapsa sin dejar huecos ni placeholders**).
- **Mejora aplicada en esta auditoría:** Aumentado el acolchado superior (`paddingTop: 8`) y el borde superior (`colors.border`) para reforzar la separación respecto a la barra de pestañas inferior.

---

## 4. Defecto técnico grave encontrado y corregido (`src/config/legal.ts`)

- **Defecto en `1.0.1` Alpha actual:** `DEFAULT_DEVELOPER_WEBSITE_URL` y `DEFAULT_PRIVACY_POLICY_URL` seguían apuntando a `https://huguittodev.github.io` y `https://huguittodev.github.io/privacy.html`, URLs que devuelven **HTTP 404**. Como EAS `production` no definía `EXPO_PUBLIC_PRIVACY_POLICY_URL`, el botón **Política de Privacidad** dentro de `Perfil` en el APK Alpha abría una página rota 404.
- **Corrección aplicada:** Actualizado a `https://wildmindgames.com` y `https://wildmindgames.com/games/capital-boss/privacy`, con soporte opcional de `EXPO_PUBLIC_DEVELOPER_WEBSITE_URL` validado por HTTPS y cubierto por `tests/config/legalConfig.test.ts`.
