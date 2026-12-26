# Informe Final de Auditoría Google AdMob — Capital Boss (`FINAL_ADMOB_REPORT.md`)

**Fecha:** 15 de diciembre de 2026  
**ID de editor auditado:** `pub-7268796706023421` (`wildmindgamess@gmail.com`)  
**Aplicación:** Capital Boss: Business Tycoon (`com.capitalboss.app`, v1.0.1)

---

## Doble Veredicto Independiente

| Dimensión | Estado actual | Explicación verificada |
|---|---|---|
| **1. Estado técnico de Capital Boss** | **APTO** *(corregido y desplegado en `wildmindgames.com`; `src/config/legal.ts` listo en rama `fix/admob-audit-compliance` para el siguiente build)* | La separación de entornos (`dev`/`preview`/`prod`), validación fail-closed (`verify:ads`), IDs AdMob en `AndroidManifest`, consentimiento Google UMP previo a `MobileAds().initialize()`, manejo offline/no-fill y lógica idempotente de anuncios recompensados están **correctamente implementados** (`33/33` suites Jest y `199/199` tests en verde). Se corrigieron las URLs `404` en `src/config/legal.ts`, se reforzó la separación visual contra clics accidentales y se desplegó el desbloqueo de `robots.txt` + actualización legal en `https://wildmindgames.com` (`26 dic 2026`). |
| **2. Estado administrativo de AdMob** | **NO APROBADO / BLOQUEADO PARA MONETIZAR EN PRODUCCIÓN** | La solicitud de cuenta de AdMob está rechazada en `https://admob.google.com/signup?sac=true` (*"Su cuenta no se ha aprobado"*). El bloqueo de `wildmindgames.com/robots.txt` ya ha sido resuelto el `26 dic 2026`, pero **NO debe enviarse de nuevo todavía ni lanzarse tráfico comercial real** hasta comprobar inexistencia de cuentas duplicadas en otros correos (`hdelanieta@gmail.com`) y completar los 14 días de prueba cerrada para publicar `com.capitalboss.app` en Producción de Google Play. |

---

## Respuestas Directas a las 9 Preguntas Obligatorias

### 1. ¿Por qué fue rechazada la cuenta o la aplicación en AdMob?
Google rechazó la **solicitud inicial de cuenta** (`signup?sac=true`: *"Su cuenta no se ha aprobado — Debe solucionar varios problemas para poder usar AdMob"*), sin especificar públicamente una sola causa interna. Por evidencia verificada, concurren dos problemas externos graves y una incógnita administrativa crítica:
- `https://wildmindgames.com/robots.txt` bloquea a todos los bots (`User-Agent: * / Disallow: /`), impidiendo a Google rastrear `app-ads.txt` y la Política de Privacidad.
- `Capital Boss` (`com.capitalboss.app`) todavía **no existe públicamente en Google Play** (`HTTP 404`, día 3/14 de Prueba cerrada Alpha), por lo que el 8 de diciembre figuraba en AdMob sin tienda vinculada (`Tiendas: Añadir tienda`, `Debe revisarse`).
- Posibilidad real de **cuenta duplicada de AdMob/AdSense** en otro correo del titular (en Play Console figura `hdelanieta@gmail.com` junto al mismo nombre legal, dirección y teléfono), extremo que Google no detalla automáticamente y solo el propietario puede comprobar.

### 2. ¿Cuál es el estado exacto de la cuenta de AdMob?
**Solicitud de cuenta rechazada (onboarding)** con opción habilitada de reenvío (`Volver a enviar` en `https://admob.google.com/signup?sac=true`). No es una suspensión permanente sin recurso ni un bloqueo de una app ya aprobada; es una cuenta aún no aprobada cuyas pantallas `/v2/*` redirigen a `signup?sac=true`. Su cuenta vinculada de AdSense (`pub-7268796706023421`) tiene saldo `€0,00` y 0 infracciones propias; el perfil de Google Payments aparece activo.

### 3. ¿Existen indicios de cuentas duplicadas o conflictos en AdSense / Payments?
**Sí existe un indicio operativo que requiere verificación manual del usuario:** en Google Play Console (`manage-account`), el propietario de `Wildmind Games` (`wildmindgamess@gmail.com`) tiene configurado otro Gmail personal como contacto (`hdelanieta@gmail.com`) bajo la misma identidad legal, domicilio y teléfono. No podemos inspeccionar `hdelanieta@gmail.com` desde la sesión actual; el usuario debe verificar personalmente si ese u otro correo tiene una cuenta previa de AdMob o AdSense y cerrarla antes de reenviar. En la sesión actual (`wildmindgamess@gmail.com`), Payments y AdSense no muestran conflictos visibles propios.

### 4. ¿Está Capital Boss correctamente publicado y configurado en Google Play?
**Parcialmente:** la cuenta de desarrollador (`5111210001374264506`) y el paquete `com.capitalboss.app` están verificados y limpios de sanciones (`0` problemas en Policy Center), con las 11 declaraciones de contenido completadas. **Sin embargo:**
- Solo está activo en **Prueba cerrada (Alpha)** (`1.0.1`, día `3/14` con `12` testers), por lo que la ficha pública de Play Store devuelve **HTTP 404** y el canal de **Producción está `Inactivo`**.
- El campo `Sitio web` a nivel de perfil de desarrollador (`manage-account`) está vacío (`-`), aunque `store-settings` sí tiene `https://wildmindgames.com/`.
- Falta alinear la edad (`18+` en Play vs `13+` en la web de privacidad) y documentar en la web/Seguridad de datos el feedback opcional anónimo a Google Forms introducido en `1.0.1`.

### 5. ¿Funciona `app-ads.txt` desde el dominio público?
**Parcialmente (FALLO CRÍTICO de rastreo):** `https://wildmindgames.com/app-ads.txt` responde `HTTP/2 200` con la línea exacta `google.com, pub-7268796706023421, DIRECT, f08c47fec0942fa0`. **Pero** `https://wildmindgames.com/robots.txt` responde `User-Agent: *` / `Disallow: /`, lo que según `support.google.com/admob/answer/9363762` **bloquea el rastreador `Google-adstxt` de Google**. Además, la app `1.0.1` en Alpha aún apuntaba internamente en `src/config/legal.ts` a `huguittodev.github.io` (`HTTP 404`), ya corregido en código hacia `wildmindgames.com`.

### 6. ¿Es correcta y conforme a políticas la integración de AdMob y UMP en el código fuente?
**Sí, es técnicamente sólida en la rama `fix/admob-audit-compliance`:**
- `app.config.js` + `scripts/admobConfig.js` bloquean por construcción cualquier build de producción sin IDs reales o con modo test activo.
- `AndroidManifest` en producción inyecta `ca-app-pub-7268796706023421~5179775990` y `delayAppMeasurementInit: true`.
- `adConsent.ts` + `ads.ts` ejecutan Google UMP **antes** de `MobileAds().initialize()`, aplican `maxAdContentRating: 'T'` sin tratamiento infantil, protegen recompensas con eventos exactos (`EARNED_REWARD` + `CLOSED`) e idempotencia (`rewardId`), colapsan el banner en producción si falla, y el fix aplicado en `src/config/legal.ts` + márgenes de `EarningsScreen.tsx` / `AdBannerSlot.tsx` corrige el enlace roto de privacidad y refuerza la separación táctil.

### 7. ¿Qué correcciones se han aplicado ya en esta auditoría?
En la rama **`fix/admob-audit-compliance`** (sin `commit` ni `push` automáticos):
1. [`src/config/legal.ts`](../../src/config/legal.ts): corregidas las URLs por defecto de `https://huguittodev.github.io` (404) a `https://wildmindgames.com` y `https://wildmindgames.com/games/capital-boss/privacy`.
2. [`tests/config/legalConfig.test.ts`](../../tests/config/legalConfig.test.ts): añadidas pruebas automatizadas de validación HTTPS y URLs oficiales.
3. [`src/features/earnings/EarningsScreen.tsx`](../../src/features/earnings/EarningsScreen.tsx) y [`src/components/AdBannerSlot.tsx`](../../src/components/AdBannerSlot.tsx): mayor separación vertical y divisor visual para evitar toques accidentales en anuncios durante pulsaciones multitáctil rápidas o junto a la barra de navegación.
4. Suite completa de 11 informes en `docs/admob-audit/`.

### 8. ¿Qué acciones requieren intervención manual del usuario antes de volver a solicitar revisión?
1. Comprobar con `hdelanieta@gmail.com` (y cualquier otra cuenta Google personal o familiar del mismo domicilio) que **no existe ninguna otra cuenta AdMob o AdSense**; si existe, cerrarla antes de continuar.
2. *(Completado el `26 dic 2026`)* Desbloqueado `robots.txt`, actualizado `legal.ts` y desplegado `wildmindgames.com` (`f2eca38`).
3. En Google Play Console: añadir `https://wildmindgames.com/` en `Sitio web` de `manage-account`, revisar Seguridad de los datos respecto al feedback opcional, completar los `14 días` de prueba cerrada (`3/14` registrados el `15 dic`), y publicar la app (con una compilación que incluya el fix de `src/config/legal.ts`) en **Producción** hasta que `play.google.com/store/apps/details?id=com.capitalboss.app` responda `HTTP 200`.
4. **Solo entonces**, pulsar **`Volver a enviar`** en AdMob, y tras la aprobación de cuenta vincular `com.capitalboss.app` a Google Play dentro de AdMob.

### 9. ¿Está Capital Boss listo para monetizar en producción o qué falta?
**NO está listo para monetizar en producción todavía.**  
Falta: (a) descartar/cerrar duplicidad de cuentas AdMob/AdSense, (b) llevar `Capital Boss` de Prueba cerrada a Producción pública en Google Play, (c) obtener la aprobación de la cuenta AdMob tras reenviar, y (d) vincular la app en AdMob hasta alcanzar el estado **`Listo`** con `app-ads.txt` verificado.

---

## Índice de informes generados en `docs/admob-audit/`
- [`ACCOUNT_AUDIT.md`](ACCOUNT_AUDIT.md)
- [`APP_READINESS_AUDIT.md`](APP_READINESS_AUDIT.md)
- [`GOOGLE_PLAY_AUDIT.md`](GOOGLE_PLAY_AUDIT.md)
- [`APP_ADS_TXT_AUDIT.md`](APP_ADS_TXT_AUDIT.md)
- [`SDK_INTEGRATION_AUDIT.md`](SDK_INTEGRATION_AUDIT.md)
- [`POLICY_COMPLIANCE_AUDIT.md`](POLICY_COMPLIANCE_AUDIT.md)
- [`ROOT_CAUSE_ANALYSIS.md`](ROOT_CAUSE_ANALYSIS.md)
- [`FIXES_CHANGELOG.md`](FIXES_CHANGELOG.md)
- [`TEST_REPORT.md`](TEST_REPORT.md)
- [`RESUBMISSION_PLAN.md`](RESUBMISSION_PLAN.md)
- [`FINAL_ADMOB_REPORT.md`](FINAL_ADMOB_REPORT.md) *(este documento)*
