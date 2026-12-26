# Auditoría de Cuenta de Google AdMob (`pub-7268796706023421`)

**Fecha de inspección:** 15 de diciembre de 2026  
**Cuenta autenticada:** `wildmindgamess@gmail.com` (`Wildmind Games`)  
**ID de editor:** `pub-7268796706023421`  
**Método de inspección:** Sesión persistente de Chromium (Playwright) en modo de solo lectura + comparativa con capturas históricas del 8 de diciembre de 2026.

---

## 1. Clasificación exacta del estado

| Categoría diagnóstica | Estado | Evidencia observada |
|---|---|---|
| **1. Solicitud de cuenta rechazada (onboarding)** | **ACTIVA / CONFIRMADA** | Todas las rutas de `admob.google.com` (`/v2/home`, `/v2/policycenter`, `/v2/settings/account`, `/v2/payments/overview`) y `apps.admob.com` (`/v2/apps/list`) redirigen automáticamente a `https://admob.google.com/signup?sac=true`. |
| **2. Cuenta pendiente de verificación (PIN/identidad)** | Secundario (umbral no alcanzado) | En AdSense (`pub-7268796706023421` → `/payments/verification`), el saldo es `€0,00` y figura el aviso estándar: *"Es posible que tengas que verificar cierta información personal cuando tus ingresos alcancen el umbral de verificación"*. |
| **3. Cuenta suspendida o inhabilitada por infracción grave** | No | No aparece aviso de inhabilitación permanente ni baneo sin recurso; al contrario, el panel habilita explícitamente la casilla y el botón **"Volver a enviar"**. |
| **4. Aplicación rechazada individualmente tras aprobar la cuenta** | No | El bloqueo actual ocurre en el nivel de **aprobación inicial de la cuenta** (`signup?sac=true`), antes de acceder a la consola v2. |
| **5. Publicación de anuncios limitada** | Histórico (previo al rechazo) | En las capturas del **8 de diciembre de 2026**, con la cuenta aún pendiente de aprobación, la app `Capital Boss` mostraba `"Debe revisarse"` y `"Serv. anuncios limit. Añade tien. para más gráf."`. |
| **6. Errores técnicos de integración** | Detectados por separado | Analizados en [`SDK_INTEGRATION_AUDIT.md`](SDK_INTEGRATION_AUDIT.md) y [`APP_ADS_TXT_AUDIT.md`](APP_ADS_TXT_AUDIT.md). |

---

## 2. Transcripción exacta de la pantalla actual de AdMob (`15 dic 2026`)

Ruta observada tras redirección: `https://admob.google.com/signup?sac=true`  
Evidencia visual (sin PII ni datos financieros): [`evidence/admob_account_status_2026-12-15.png`](evidence/admob_account_status_2026-12-15.png)

Texto exacto en interfaz:

- Cabecera: **Google AdMob** · **Ya casi está**
- Alerta roja: **Su cuenta no se ha aprobado**
- Subtítulo: **Debe solucionar varios problemas para poder usar AdMob**
- Bloque informativo: **Cumplir las Políticas del Programa AdMob** — *"Para obtener ingresos con AdMob, debe cumplir las Políticas del Programa AdMob."*
- Control interactivo: Casilla **`[ ] Confirmo que he leído y cumplo las Políticas del Programa AdMob`**
- Acción disponible: Botón **`Volver a enviar`** *(no pulsado durante esta auditoría)*

---

## 3. Comparativa cronológica (`08 dic 2026` vs. `15 dic 2026`)

### Estado previo (`08 dic 2026`, capturas históricas)
- **Tarjeta 1 (`Información sobre los pagos`):** Completada (marca azul de verificación en `admob_home.png`).
- **Tarjeta 2 (`Conectar la aplicación`):** **Pendiente** (`Aplicaciones -> Vincular a tienda de aplicaciones`).
- **Tarjeta 3 (`Revisión de cuenta`):** `"Tu cuenta aún no se ha aprobado"` (*"La verificación suele durar hasta 24 horas..."*).
- **Centro de Políticas (`admob_policy.png`):** `"No hay problemas"` (`Problemas actuales: 0`).
- **Aplicación (`admob_apps.png` / `admob_settings.png`):** `Capital Boss` (Android), `Debe revisarse`, `Tiendas: Añadir tienda`, `Nombre de paquete o ID de App Store: —`, `Verificación de aplicaciones: No es obligatorio`.

### Estado actual (`15 dic 2026`)
- La revisión inicial concluyó con rechazo de la solicitud (`Su cuenta no se ha aprobado`).
- La consola completa de AdMob queda bloqueada detrás de `signup?sac=true` hasta corregir los problemas y pulsar **`Volver a enviar`**.

---

## 4. Cuentas vinculadas: AdSense y Google Payments (`15 dic 2026`)

1. **Google AdSense (`https://adsense.google.com/adsense/u/0/pub-7268796706023421/home`):**
   - Accesible con la misma sesión de `wildmindgamess@gmail.com`.
   - Ingresos estimados / saldo: `€0,00`.
   - Notificación global visible: aviso informativo general sobre actualizaciones de políticas regionales (Ucrania), sin infracciones específicas de Capital Boss ni sanciones propias.
   - `/account/settings/account-info`: responde con **HTTP 403**, coherente con una cuenta AdSense asociada únicamente a una solicitud de AdMob no aprobada todavía.
   - `/payments/verification`: sin requerimientos activos mientras no se alcance el umbral de ingresos.

2. **Google Payments (`https://payments.google.com/gp/w/u/0/home/settings`):**
   - Perfil de pagos activo con contacto principal `wildmindgamess@gmail.com` (`1` usuario asociado).
   - No se observaron bloqueos visibles de pagos ni alertas rojas en la pantalla inspeccionada.

---

## 5. Investigación crítica de cuentas duplicadas (`answer/9905175` / `answer/9686306`)

Google AdMob aplica la regla estricta de **una sola cuenta por editor** (`one account per publisher`), compartida entre AdMob y AdSense, y cotejada por cuenta de Google, nombre legal, dirección postal, teléfono y perfil de pagos.

**Hallazgo verificable en Google Play Console (`manage-account`):**
En el perfil de desarrollador de `Wildmind Games` (`ID 5111210001374264506`) constan **dos direcciones Gmail distintas** vinculadas al mismo titular legal y teléfono:
- **Titular de la cuenta:** `wildmindgamess@gmail.com`
- **Dirección de correo de contacto interno:** `hdelanieta@gmail.com`

**Limitación verificable de esta auditoría:**
Con la sesión autenticada actual (`wildmindgamess@gmail.com`), **es técnicamente imposible consultar si `hdelanieta@gmail.com` o cualquier otra cuenta personal o familiar (en el mismo domicilio o número de teléfono) tuvo o tiene otra cuenta de AdMob, AdSense o Google Ads**, ya sea activa, pendiente, inactiva o rechazada anteriormente.

**Acción obligatoria del propietario:**
Antes de pulsar `Volver a enviar`, el usuario debe comprobar manualmente en sesión privada/incógnito con `hdelanieta@gmail.com` (y cualquier otro correo personal utilizado anteriormente en Android/YouTube/web):
- `https://admob.google.com/`
- `https://adsense.google.com/`
- `https://payments.google.com/`

Si existiera una segunda cuenta de AdMob o AdSense vinculada a la misma persona física o dirección, Google exige cerrarla formalmente antes de reenviar la solicitud actual.
