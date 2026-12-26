# Informe de Pruebas y Verificaciones Técnicas (`TEST_REPORT.md`)

**Fecha de ejecución:** 15 de diciembre de 2026  
**Rama:** `fix/admob-audit-compliance`  
**Alcance:** Verificación estática, validación de configuración AdMob/Manifest, configuración pública Expo, pruebas unitarias Jest y comprobaciones HTTP en vivo.  
*Nota importante:* No se ha generado ni compilado un nuevo AAB/APK nativo durante esta auditoría (para no consumir builds remotos de pago sin autorización), ni se ha ejecutado tráfico publicitario real.

---

## 1. Resumen de comprobaciones ejecutadas tras los últimos cambios de código

| Comprobación | Comando ejecutado | Resultado | Detalle observado |
|---|---|---|---|
| **TypeScript** | `npm run typecheck` (`tsc --noEmit`) | **PASS** | `0` errores de compilación |
| **ESLint / Expo Lint** | `npm run lint` (`expo lint`) | **PASS** | `0` errores ni advertencias bloqueantes |
| **Guardrails AdMob & Manifest** | `npm run verify:ads` | **PASS** | `development` (`true`, ID prueba), `preview` (`true`, ID prueba), `production (valid)` (`false`, ID producción). **6/6 aserciones negativas** aprobadas |
| **Config efectiva de producción** | `EXPO_PUBLIC_APP_ENV=production EXPO_PUBLIC_ADMOB_TEST_MODE=false EAS_BUILD_PLATFORM=android npx expo config --type public --json` | **PASS** | Package `com.capitalboss.app`, `version: "1.0.1"`, `extra.admob: { appEnv: "production", testMode: false }`, `androidAppId: "ca-app-pub-7268796706023421~5179775990"`, `delayAppMeasurementInit: true` |
| **Suite completa Jest** | `npm test -- --runInBand` | **PASS** | **33/33 suites aprobadas**, **199/199 tests aprobados**, 0 omitidos, 0 fallidos (`36.539 s`) |

---

## 2. Desglose específico de pruebas relacionadas con AdMob, UMP y URLs legales

- **`tests/config/admobConfig.test.ts` (PASS):** Aislamiento entre entornos, bloqueo de IDs de prueba en producción y validación de formato `ca-app-pub-...`.
- **`tests/config/legalConfig.test.ts` (PASS — nuevo):** Verifica que `LEGAL_CONFIG` apunta por defecto a `https://wildmindgames.com` y `https://wildmindgames.com/games/capital-boss/privacy`, sin URLs rotas `github.io`, y rechaza overrides no HTTPS.
- **`tests/services/ads.test.ts` (PASS):**
  - Orden estricto: UMP (`requestInfoUpdate` → `loadAndShowConsentFormIfRequired`) antes de `MobileAds().initialize()`.
  - Bloqueo completo de `MobileAds().initialize()` y anuncios cuando `canRequestAds === false` (`consent_required`).
  - Recuperación de consentimiento en caché offline y apertura de `showAdPrivacyOptionsForm()`.
  - Entrega de recompensa **solo** tras `LOADED` + `EARNED_REWARD` + `CLOSED` + verificación online, limpiando listeners y destruyendo instancia.
  - Rechazo sin recompensa al cerrar antes de `EARNED_REWARD` (`user_dismissed`).
  - Protección single-flight (`ad_in_progress`) y mapeo seguro de `no_fill`.
  - Modo cerrado (`misconfigured_production` / `sdk_unavailable`) en producción.

---

## 3. Verificaciones HTTP externas en vivo (`15 dic 2026`)

| Objetivo | Resultado observado |
|---|---|
| `https://wildmindgames.com/app-ads.txt` | `HTTP/2 200`, `text/plain`, 59 bytes exactos |
| `https://wildmindgames.com/robots.txt` | `HTTP/2 200`, **`User-Agent: * / Disallow: /`** (**FAIL — Bloqueo de rastreo**) |
| `https://wildmindgames.com/games/capital-boss/privacy` | `HTTP/2 200`, `text/html`, 66.513 bytes (accesible por navegador, bloqueado en `robots.txt`) |
| `https://play.google.com/store/apps/details?id=com.capitalboss.app` | **`HTTP/2 404`** (app aún en Prueba cerrada Alpha día 3/14) |
| `https://huguittodev.github.io/privacy.html` | **`HTTP/2 404`** (URL antigua ya eliminada de `src/config/legal.ts`) |

---

## 4. Validación pendiente en binario real (Post-aprobación / Pre-producción)

1. Generar nueva build con el fix de `src/config/legal.ts` cuando proceda.
2. Para probar el AAB/APK de producción **sin generar tráfico inválido**: usar exclusivamente dispositivos de prueba registrados en AdMob (`Test Devices` / `testDeviceIdentifiers`) o el perfil `preview` (`EXPO_PUBLIC_ADMOB_TEST_MODE=true`), nunca hacer clic en anuncios reales propios.
3. Verificar físicamente en Android:
   - Arranque en frío → aparece UMP en región EEE o se inicializa sin bloquear el juego sin conexión.
   - *Perfil → Privacidad de Anuncios* → abre el formulario UMP cuando aplica.
   - *Perfil → Política de Privacidad* → abre `https://wildmindgames.com/games/capital-boss/privacy` (`HTTP 200`).
