# Registro de Correcciones Aplicadas (`FIXES_CHANGELOG.md`)

**Rama de trabajo:** `fix/admob-audit-compliance` (creada sobre `feat/obsidian-audio` @ `421fc2c`)  
**Estado Git:** Cambios sin confirmar (`commit`/`push` pendientes de revisión y autorización explícita del usuario).

---

## 1. Cambios implementados en `capital_boss`

### 1.1. Corrección de URLs legales públicas rotas (`404`) en la app
- **Archivo:** [`src/config/legal.ts`](../../src/config/legal.ts)
- **Problema:** `DEFAULT_DEVELOPER_WEBSITE_URL` (`https://huguittodev.github.io`) y `DEFAULT_PRIVACY_POLICY_URL` (`https://huguittodev.github.io/privacy.html`) devolvían **HTTP 404**. Como EAS Production no definía `EXPO_PUBLIC_PRIVACY_POLICY_URL`, la app Alpha v1.0.1 abría un enlace muerto al pulsar *Política de Privacidad* en Perfil.
- **Cambio:**
  - `DEFAULT_DEVELOPER_WEBSITE_URL` actualizado a `'https://wildmindgames.com'`.
  - `DEFAULT_PRIVACY_POLICY_URL` actualizado a `'https://wildmindgames.com/games/capital-boss/privacy'`.
  - Añadido soporte opcional validado por HTTPS para `EXPO_PUBLIC_DEVELOPER_WEBSITE_URL` junto a `EXPO_PUBLIC_PRIVACY_POLICY_URL`.

### 1.2. Pruebas unitarias de URLs legales
- **Archivo:** [`tests/config/legalConfig.test.ts`](../../tests/config/legalConfig.test.ts)
- **Cambio:** Nuevos tests automatizados que verifican las URLs oficiales por defecto, la ausencia de referencias `github.io` y el rechazo seguro (`fail-closed` al fallback HTTPS) si se inyectan URLs inseguras o vacías.

### 1.3. Refuerzo espacial contra toques accidentales en anuncios
- **Archivo:** [`src/features/earnings/EarningsScreen.tsx`](../../src/features/earnings/EarningsScreen.tsx)
- **Cambio:** En `styles.tapZone`, aumentado `marginTop` de `spacing.xs` a `spacing.md` y añadida línea divisoria sutil (`borderTopWidth: borderWidths.hairline`, `borderTopColor: colors.borderSubtle`) para separar físicamente la superficie multitáctil rápida de 4 dedos del botón superior de anuncio recompensado cuando la tarjeta de contratos diarios está oculta.
- **Archivo:** [`src/components/AdBannerSlot.tsx`](../../src/components/AdBannerSlot.tsx)
- **Cambio:** En `styles.container`, aumentada la separación superior respecto a la barra de pestañas (`paddingTop` de `6` a `8`) y reforzado el borde superior (`colors.borderSubtle` → `colors.border`).

### 1.4. Documentación de auditoría y evidencia
- **Directorio:** `docs/admob-audit/` (11 informes completos + captura limpia `evidence/admob_account_status_2026-12-15.png`).

---

## 2. Cambios aplicados en `wildmindgames` (`26 dic 2026`, commit `f2eca38` en `main`)

Tras autorización expresa del propietario, se aplicaron y desplegaron en Vercel Production (`https://wildmindgames.com`):

1. **`/home/huguitto/wildmindgames/src/app/robots.ts` + Vercel `Production` (`NEXT_PUBLIC_ALLOW_INDEXING=true`):**
   - Eliminado el bloqueo global `User-Agent: * / Disallow: /` en producción y garantizado el acceso a `/app-ads.txt`, `/games/capital-boss/privacy` y `/es/games/capital-boss/privacy` para `Google-adstxt`, `Googlebot` y `*` en cualquier entorno.
2. **`/home/huguitto/wildmindgames/src/lib/i18n/legal.ts`:**
   - Añadido el aviso bilingüe (ES/EN) sobre el envío voluntario y anónimo de feedback a Google Forms (`FeedbackModal`, v1.0.1).
   - Alineada la sección 7 de edad con la ficha de Google Play Console (`18+` en público objetivo y `T` / no dirigido a menores de 13 años).
