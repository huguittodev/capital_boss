# Auditoría de Preparación de la Aplicación en AdMob (`Capital Boss`)

**ID de editor:** `pub-7268796706023421`  
**App ID de AdMob (Android):** `ca-app-pub-7268796706023421~5179775990`  
**Package Name configurado en el proyecto:** `com.capitalboss.app`

---

## 1. Diferenciación exacta de identificadores

| Concepto | Identificador real observado | Dónde se usa |
|---|---|---|
| **ID de Editor (Publisher ID)** | `pub-7268796706023421` | `app-ads.txt`, AdSense/AdMob cuenta global |
| **App ID de Android (AdMob)** | `ca-app-pub-7268796706023421~5179775990` | `EXPO_PUBLIC_ADMOB_ANDROID_APP_ID` → `AndroidManifest.xml` (`com.google.android.gms.ads.APPLICATION_ID`) |
| **Banner Ad Unit ID (Android)** | `ca-app-pub-7268796706023421/2135965200` (`Anuncio SuperBanner`) | `EXPO_PUBLIC_ADMOB_ANDROID_BANNER` → `AdBannerSlot.tsx` |
| **Rewarded Ad Unit ID (Android)** | `ca-app-pub-7268796706023421/9715072328` (`Anuncio SuperRecompensa`) | `EXPO_PUBLIC_ADMOB_ANDROID_REWARDED` → `src/services/ads.ts` |
| **Package Name (Android)** | `com.capitalboss.app` | `app.json` (`expo.android.package`) y Google Play Console (`ID 4974960460942203713`) |
| **App ID / Units de iOS** | *No creados (pruebas Android)* | En producción iOS se bloquea si no se configuran; en Android solo exige los IDs de Android. |

---

## 2. Estado observado de Capital Boss en AdMob

### En el registro histórico previo al rechazo (`08 dic 2026`)
De las capturas verificadas en sesión (`admob_apps.png`, `admob_app_overview.png`, `admob_settings.png`, `admob_units.png`):

- **Nombre en AdMob:** `Capital Boss` (Plataforma: Android)
- **Estado:** `Debe revisarse`
- **Publicación:** `Serv. anuncios limit. Añade tien. para más gráf.`
- **Tiendas vinculadas:** **`Añadir tienda`** (ninguna tienda vinculada)
- **Nombre de paquete o ID de App Store en AdMob:** **`—`** (sin vincular todavía)
- **Verificación de aplicaciones:** `No es obligatorio` *(antes de la vinculación con tienda)*
- **Bloques creados y coincidentes con EAS Production Env:**
  - `Anuncio SuperBanner` → `ca-app-pub-7268796706023421/2135965200` (**COINCIDE** exactamente con `EXPO_PUBLIC_ADMOB_ANDROID_BANNER`)
  - `Anuncio SuperRecompensa` → `ca-app-pub-7268796706023421/9715072328` (**COINCIDE** exactamente con `EXPO_PUBLIC_ADMOB_ANDROID_REWARDED`)

### En el estado actual (`15 dic 2026`)
- Al encontrarse la cuenta rechazada en `signup?sac=true`, no es posible abrir `/v2/apps/list` ni vincular la tienda dentro de AdMob hasta que se apruebe la cuenta.

---

## 3. Coherencia con la disponibilidad real en Google Play

Verificación externa realizada el `15 dic 2026`:

- **URL pública de Play Store:** `https://play.google.com/store/apps/details?id=com.capitalboss.app`
- **Resultado (`curl -sI` y Playwright anónimo):** **HTTP 404** (*"We're sorry, the requested URL was not found on this server"*).
- **Motivo:** La aplicación solo está publicada en el canal **`Prueba cerrada - Alpha`** (`1.0.1 - Closed Beta`, día **3 de 14** obligatorios con 12 testers para cuentas personales nuevas), con el canal **Producción `Inactivo`**.

### Implicación oficial (`support.google.com/admob/answer/10564477` y `answer/9686306`)
1. Según la documentación oficial de AdMob sobre **preparación de la aplicación** (*App readiness*):
   - Para salir de `"Debe revisarse"` / servicio limitado y ser verificada por AdMob, la aplicación debe estar **publicada y accesible públicamente** en una tienda compatible (Google Play Producción) y **vinculada dentro de AdMob** mediante el nombre de paquete `com.capitalboss.app`.
   - Mientras la app sea solo de **Prueba cerrada** (HTTP 404 en Play Store pública), **AdMob no puede completar la verificación automática de tienda ni verificar `app-ads.txt` a través de la ficha pública de Google Play**.
2. Además, en `EAS Production Env` se verificó mediante `eas env:list --environment production`:
   - `EXPO_PUBLIC_ADMOB_ANDROID_APP_ID`: coincide (`~5179775990`)
   - `EXPO_PUBLIC_ADMOB_ANDROID_BANNER`: coincide (`/2135965200`)
   - `EXPO_PUBLIC_ADMOB_ANDROID_REWARDED`: coincide (`/9715072328`)
   - **Discrepancia detectada:** La app compilada en Alpha `1.0.1` usa `src/config/legal.ts` sin `EXPO_PUBLIC_PRIVACY_POLICY_URL` en EAS, por lo que el enlace in-app de Privacidad abría `https://huguittodev.github.io/privacy.html` (**404**), no la URL real de `wildmindgames.com` *(corregido en código en esta auditoría)*.
