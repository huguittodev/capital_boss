# Auditoría de Cumplimiento de Políticas de AdMob y Google Play

**Referencia oficial consultada:**
- `https://support.google.com/admob/answer/6128543` (Políticas y restricciones del programa AdMob)
- `https://support.google.com/admob/answer/7313578` (Políticas para bloques de anuncios recompensados)
- `https://support.google.com/admob/answer/9363762` (`app-ads.txt` y `robots.txt`)
- `https://support.google.com/admob/answer/9905175` / `answer/9686306` / `answer/10564477`

---

## 1. Anuncios recompensados (`answer/7313578`)

| Requisito oficial | Estado en Capital Boss | Evidencia en código |
|---|---|---|
| **Sin recompensas monetarias reales ni transferibles** | **PASS** | Todos los premios son virtuales dentro del juego (x6 por toque 30 s, +40% ingresos/h 4 h, -50% tiempo de mejora, 2x capital offline). |
| **Opt-in voluntario ("pull strategy")** | **PASS** | Ningún anuncio recompensado se lanza automáticamente; todos requieren pulsación explícita del usuario (`tap_boost_30s`, `income_boost_30pct_4h`, `upgrade_speedup`, `offline_bonus_2x`). |
| **Divulgación clara antes de ver el anuncio** | **PASS** | Cada botón muestra la etiqueta `Anuncio` / `Ad` + icono `PlaySquare` y describe la recompensa exacta (ej. `x6 durante 30 seg.`, `+40% durante 4 h.`, `-50% espera`, `2x Capital`). |
| **Sin lenguaje engañoso ni coacción ("Apóyanos")** | **PASS** | Revisadas `src/locales/es.json` y `src/locales/en.json`: no existen mensajes de caridad/apoyo al desarrollador ni penalizaciones por declinar (`OfflineEarningsModal` ofrece botón limpio de reclamo normal). |
| **Sin entrega si el usuario cierra antes de tiempo** | **PASS** | Si se cierra antes de `EARNED_REWARD`, devuelve `user_dismissed` y muestra alerta localizada sin acreditar recompensa. |

---

## 2. Prevención de clics accidentales y ubicación de anuncios

| Punto crítico | Análisis | Estado / Acción |
|---|---|---|
| **Zona multi-toque (`EarningsScreen.tsx`) vs. píldora de anuncio (`adBoostPill`)** | En sesiones rápidas con hasta 4 dedos simultáneos, cuando los contratos diarios están completos/ocultos solo había un margen de `spacing.xs` (`4 px`) sobre `tapZone`. | **MEJORADO** en `EarningsScreen.tsx`: elevado a `marginTop: spacing.md` + borde divisor `colors.borderSubtle` separando físicamente `tapZone` del botón `adBoostPill`. |
| **Banner inferior (`AdBannerSlot.tsx`) vs. barra de pestañas (`(tabs)/_layout.tsx`)** | El banner anclado se sitúa debajo de la barra inferior de `62 px` (no encima de contenido desplazable ni entre botones flotantes). | **MEJORADO** en `AdBannerSlot.tsx`: aumentada separación superior (`paddingTop: 8`, `borderTopColor: colors.border`). |
| **Sin anuncios intersticiales agresivos ni solapados** | No existen intersticiales automáticos ni banners flotando sobre botones. | **PASS** |

---

## 3. Política de Privacidad, UMP, menores y mecánicas simuladas

| Área normativa | Hallazgo real | Severidad | Acción requerida |
|---|---|---|---|
| **URL de Política de Privacidad dentro del APK (`1.0.1`)** | `src/config/legal.ts` apuntaba a `huguittodev.github.io/privacy.html` (**HTTP 404**) sin override en EAS Production. | **ALTA** | **Corregido** en `src/config/legal.ts` hacia `https://wildmindgames.com/games/capital-boss/privacy`. Requiere nueva compilación antes de producción. |
| **Rastreo web (`wildmindgames.com/robots.txt`)** | `Disallow: /` bloquea a `Google-adstxt` y `Googlebot` sobre `app-ads.txt` y Política de Privacidad. | **CRÍTICA** | Habilitar `Allow` en `wildmindgames/src/app/robots.ts` / `NEXT_PUBLIC_ALLOW_INDEXING=true` y desplegar web. |
| **Transparencia sobre feedback anónimo v1.0.1** | `FeedbackModal` envía puntuación, mensaje opcional y metadatos técnicos anónimos (`v1.0.1 | android | lang | biz | tapLv | rank | src`) a Google Forms, pero `wildmindgames.com/games/capital-boss/privacy` aún afirma que no se transmiten datos fuera de AdMob/conectividad. | **MEDIA** | Actualizar `wildmindgames/src/lib/i18n/legal.ts` y revisar Seguridad de Datos en Play Console si procede declarar mensajes voluntarios en la app. |
| **Público objetivo (`18+` en Play Console vs. `13+` en web)** | Play Console declara únicamente `A partir de 18 años`; la web de Privacidad indica `13+ (Teen)`. Mientras `maxAdContentRating: 'T'` y `tagForChildDirectedTreatment: false` son compatibles con ambos para no-niños, conviene unificar la redacción. | **BAJA** | Alinear texto de la sección 7 en `wildmindgames/src/lib/i18n/legal.ts` con la ficha de Play Console. |
| **Simulación financiera y subastas** | Todos los sistemas (banco, bolsa, cripto, casa de subastas) usan dinero 100% virtual sin apuestas reales ni servicios financieros regulados. Play Console declara correctamente *"Mi aplicación no proporciona funciones financieras"*. | **PASS** | Sin cambios en el motor. |
| **Herramientas de desarrollo / Debug** | Sin botones DEV visibles (`Sound Lab` eliminado previamente; fallback de anuncio solo bajo `__DEV__ && isTestMode`). | **PASS** | Verificado en código fuente. |
