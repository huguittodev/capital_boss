# Auditoría de Google Play Console (`com.capitalboss.app`)

**Fecha de inspección:** 15 de diciembre de 2026  
**Cuenta de desarrollador:** `Wildmind Games` (`Cuenta personal`, ID `5111210001374264506`)  
**Aplicación:** `Capital Boss: Business Tycoon` (`com.capitalboss.app`, Console ID `4974960460942203713`)

---

## 1. Estado de cuenta y publicación

| Elemento | Valor observado en Play Console | Valoración |
|---|---|---|
| **Estado según políticas (Cuenta)** | *"No se han detectado errores con tu cuenta de desarrollador."* | Limpio |
| **Estado según políticas (App)** | *"No se han encontrado problemas"* (`policy-center`) | Limpio |
| **Verificación de identidad (Cuenta)** | Completada (`07 dic 2026`: *"Se ha verificado tu identidad correctamente"*) | PASS |
| **Verificación de nombre de paquete** | `com.capitalboss.app` registrado en Verificación de desarrolladores Android | PASS |
| **Canal de Producción** | **`Inactivo`** — *"12 testers han participado durante 3 días sin interrupciones"* (requisito: 14 días continuos antes de solicitar acceso a Producción) | Bloqueante para publicación pública y vinculación en AdMob |
| **Canal de Prueba cerrada (Alpha)** | `Versión: 1.0.1 - Closed Beta` (`11 dic 2026`, 178 países, 35 adquisiciones, 18 primeros accesos) | Activo |
| **URL pública de Play Store** | `https://play.google.com/store/apps/details?id=com.capitalboss.app` → **HTTP 404** | No publicada aún |

---

## 2. Perfil de desarrollador y configuración de tienda

- **Sitio web en ficha de aplicación (`store-settings`):** `https://wildmindgames.com/` (**CORRECTO**, coincide con dominio de `app-ads.txt`).
- **Correo público de desarrollador (`store-settings` y `manage-account`):** `support@wildmindgames.com` (verificado).
- **Sitio web en perfil general de cuenta (`manage-account`):** **`-`** (campo vacío en el perfil del desarrollador). *Recomendable rellenarlo con `https://wildmindgames.com/` para coherencia global.*
- **Correo privado de contacto (`manage-account`):** `hdelanieta@gmail.com` mientras el titular de la cuenta es `wildmindgamess@gmail.com` *(dato clave para revisar posibles duplicidades en AdMob/AdSense)*.

---

## 3. Auditoría de declaraciones de contenido (`app-content/overview`)

Las 11 declaraciones requeridas aparecen en estado **`Completadas`** (fecha `10 dic 2026`, `Requiere atención: 0`):

| Declaración | Estado observado en formulario | Coherencia con la app real | Hallazgo |
|---|---|---|---|
| **Política de Privacidad** | URL declarada: `https://wildmindgames.com/games/capital-boss/privacy` (HTTP 200) | La web existe y responde 200; sin embargo, la v1.0.1 Alpha in-app apuntaba a `huguittodev.github.io/privacy.html` (404). | **Corregido en `src/config/legal.ts`**; actualizar también texto web sobre feedback opcional (ver abajo). |
| **Anuncios** | **`Sí, mi aplicación contiene anuncios`** (`checked: true`) | La app integra AdMob Banner + Rewarded Ad (`react-native-google-mobile-ads`). | **PASS** |
| **ID de publicidad (`AD_ID`)** | **`Sí`** (`checked: true`) para publicidad/analítica y prevención de fraude | El plugin de AdMob añade `com.google.android.gms.permission.AD_ID` en el manifiesto Android. | **PASS** |
| **Público objetivo (`target-audience-content`)** | **`A partir de 18 años`** únicamente (`checked: true`), sin restricción adicional opcional marcada | Evita políticas estrictas de Familias/COPPA en Play y coincide con `tagForChildDirectedTreatment: false`. | **Inconsistencia menor con Política de Privacidad web**, que dice *"13 años o más (Teen / 13+)"*. Conviene alinear texto web/consola. |
| **Funciones financieras (`finance`)** | **`Mi aplicación no proporciona funciones financieras`** (`checked: true`) | Todos los bancos, bolsa, cripto y préstamos dentro de Capital Boss son **100% simulados con dinero ficticio** sin dinero real ni compraventa financiera. | **PASS** (correctamente declarado). |
| **Seguridad de datos / IARC / Acceso / Salud / Gobierno** | Completados en resumen (`Completadas` el `10 dic 2026`) | Debe contemplar el SDK de AdMob (`AD_ID`, IP aproximada, interacciones publicitarias, diagnósticos) **y** el formulario opcional de feedback anónimo a Google Forms introducido en v1.0.1. | Revisar manualmente Seguridad de Datos si aún no declara los datos opcionales enviados al pulsar *"Enviar feedback"*. |

---

## 4. Discrepancias detectadas en Google Play

1. **Feedback anónimo a Google Forms (`src/services/feedback.ts`):**
   - Capital Boss v1.0.1 envía voluntariamente cuando el usuario lo remite: puntuación `1–5`, texto opcional libre, y metadatos técnicos anónimos (`version`, `os`, `idioma`, `businessesCount`, `tapLevel`, `rankId`, `source`) a `docs.google.com/forms/.../formResponse`.
   - Aunque no envía nombre, correo ni ID de dispositivo, **ni la Política de Privacidad en `wildmindgames.com` ni posiblemente el formulario de Seguridad de Datos mencionan explícitamente este envío opcional de feedback**. Debe añadirse por transparencia total.
2. **Coherencia de edad (`18+` en Play Console vs. `13+` en la web de Privacidad).**
3. **Campo `Sitio web` vacío (`-`) en `manage-account` a nivel de desarrollador** (aunque `store-settings` sí tiene `https://wildmindgames.com/`).
4. **Bloqueo temporal para AdMob:** Faltan **11 días** de prueba cerrada (`3/14`) antes de poder solicitar Producción y publicar la ficha en Play Store.
