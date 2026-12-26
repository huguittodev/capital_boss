# Análisis de Causa Raíz del Rechazo de AdMob (`pub-7268796706023421`)

**Veredicto honesto basado en hechos verificados:**  
El mensaje exacto de Google AdMob (`"Su cuenta no se ha aprobado — Debe solucionar varios problemas para poder usar AdMob"`) **no expone públicamente en UI ni en el correo qué regla interna disparó exactamente el rechazo automático/manual**. Por tanto, es obligatorio diferenciar **hechos verificados** de **hipótesis probables** y **incógnitas que solo el propietario puede comprobar**.

---

## 1. Naturaleza del rechazo (Hecho confirmado)

- **Qué ocurrió:** Se rechazó la **solicitud de alta de la cuenta de AdMob** (`signup?sac=true`), **no** se produjo un rechazo posterior de la app por infracción dentro de la consola ni una suspensión definitiva.
- **Evidencia directa:** El 8 de diciembre de 2026 la cuenta ya mostraba `"Tu cuenta aún no se ha aprobado"` sin ninguna tienda conectada; el 15 de diciembre pasó al estado `"Su cuenta no se ha aprobado"` con botón **`Volver a enviar`**.

---

## 2. Causas raíz verificadas e hipótesis ordenadas por probabilidad

### A. Factores verificables directamente en los sistemas auditados

1. **`robots.txt` de `wildmindgames.com` bloqueando todos los rastreadores (CONFIRMADO — Bloqueante técnico externo):**
   - `https://wildmindgames.com/robots.txt` devuelve `User-Agent: *` / `Disallow: /` porque `NEXT_PUBLIC_ALLOW_INDEXING=false` está activo en el proyecto web.
   - Esto bloquea el acceso automatizado de Google a `https://wildmindgames.com/app-ads.txt` (`answer/9363762`) y a `https://wildmindgames.com/games/capital-boss/privacy`.

2. **Aplicación todavía no publicada en Producción de Google Play (CONFIRMADO — Bloqueante de preparación / tienda):**
   - `Capital Boss: Business Tycoon` está en **Prueba cerrada (Alpha)**, día **3 de 14** requeridos para cuentas personales nuevas.
   - `https://play.google.com/store/apps/details?id=com.capitalboss.app` devuelve **HTTP 404**.
   - El 8 de diciembre, dentro de AdMob, la app `Capital Boss` figuraba sin tienda vinculada (`Tiendas: Añadir tienda`, `Nombre de paquete: —`, `Debe revisarse`, `Serv. anuncios limit.`). Solicitar AdMob sin la ficha pública en Google Play ni dominio rastreable debilita gravemente la revisión inicial.

3. **URL de Política de Privacidad in-app rota en v1.0.1 Alpha (CONFIRMADO — Bug en app):**
   - `src/config/legal.ts` sin variable en EAS apuntaba a `https://huguittodev.github.io/privacy.html` (**HTTP 404**), distinto a lo declarado en Play Console (`https://wildmindgames.com/games/capital-boss/privacy`). *(Ya corregido en la rama `fix/admob-audit-compliance`.)*

4. **Campo `Sitio web` vacío (`-`) en el Perfil de Desarrollador global de Play Console (`manage-account`) (CONFIRMADO — Menor):**
   - Aunque la ficha de la app (`store-settings`) sí tiene `https://wildmindgames.com/`, el perfil de cuenta global lo deja en `-`.

### B. Posible causa administrativa clásica que solo el usuario puede verificar (ALTA PROBABILIDAD en onboarding de AdMob)

5. **Posible cuenta duplicada de AdMob / AdSense (`answer/9905175` y `answer/9686306`) — SIN VERIFICAR:**
   - Google Play Console (`manage-account`) muestra que el titular `wildmindgamess@gmail.com` también utiliza el correo personal **`hdelanieta@gmail.com`** como correo de contacto, bajo el mismo nombre legal, dirección postal y teléfono.
   - **Si `hdelanieta@gmail.com` u otra cuenta anterior del titular o de alguien en el mismo domicilio tuvo alguna vez un alta iniciada o cuenta abierta de AdSense / AdMob / YouTube AdSense**, los sistemas automáticos de Google rechazan el nuevo registro (`wildmindgamess@gmail.com`) con el mensaje genérico *"Su cuenta no se ha aprobado"* hasta que se cierre el duplicado o se use la cuenta original.
   - *Nota:* Esta comprobación no puede hacerse con la sesión actual de `wildmindgamess@gmail.com`.

---

## 3. Qué NO causó el rechazo (descartado por evidencia)

- **No fue un fallo de AdSense por infracción en web:** `pub-7268796706023421` en AdSense tiene 0 infracciones propias (solo el banner informativo global de política de Ucrania).
- **No fue por los IDs de bloques ni `AndroidManifest.xml`:** `ca-app-pub-7268796706023421~5179775990`, `/2135965200` y `/9715072328` coinciden 100% con AdMob y EAS Production, y `verify:ads` valida el manifiesto.
- **No fue por infracción en Google Play:** Tanto el Centro de Políticas de la cuenta como el de `Capital Boss` muestran `0` problemas.
- **No fue por anuncios recompensados prohibidos ni simulación financiera:** Los premios son virtuales y voluntarios, y Play Console declara correctamente ausencia de funciones financieras reales.
