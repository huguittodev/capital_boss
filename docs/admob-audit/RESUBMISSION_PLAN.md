# Plan de Corrección Externa y Reenvío de Solicitud AdMob (`RESUBMISSION_PLAN.md`)

> **REGLA CRÍTICA:** **NO** pulsar **`Volver a enviar`** en `https://admob.google.com/signup?sac=true` todavía. Reenviar inmediatamente sin resolver primero la posible duplicidad de cuentas, el bloqueo `robots.txt` y la salida a Producción en Google Play provocará casi con seguridad un segundo rechazo automático.

---

## Paso 1 — Verificación personal obligatoria de cuentas duplicadas (HOY)

1. En una ventana privada/incógnito, inicia sesión con **`hdelanieta@gmail.com`** (y con cualquier otro correo personal, secundario o familiar del mismo domicilio que haya usado servicios de Google) y comprueba:
   - `https://admob.google.com/`
   - `https://adsense.google.com/`
   - `https://payments.google.com/`
2. **Si encuentras CUALQUIER otra cuenta de AdMob o AdSense** (activa, pendiente de verificación o rechazada en el pasado) asociada a tu nombre legal, dirección postal o teléfono:
   - Ciérrala formalmente desde su configuración de cuenta antes de reenviar la cuenta `wildmindgamess@gmail.com`, **o** evalúa usar esa cuenta principal aprobada si ya estuviera activa.
   - Conserva una única cuenta de editor AdMob/AdSense bajo tu identidad real.

---

## Paso 2 — Desbloquear `robots.txt` y actualizar texto legal en `wildmindgames.com` (**COMPLETADO el `26 dic 2026`**)

Ejecutado en `/home/huguitto/wildmindgames` (commit `f2eca38`) y desplegado en `https://wildmindgames.com`:

- `NEXT_PUBLIC_ALLOW_INDEXING=true` activo en Vercel Production (`Preview` mantiene `false`).
- `robots.ts` permite `Google-adstxt`, `Googlebot` y `*` sobre `/app-ads.txt` y las rutas de privacidad.
- `legal.ts` (ES/EN) divulga el feedback opcional anónimo a Google Forms y alinea la redacción `18+` con Play Console.
- Verificado en vivo con `curl`: `robots.txt` desbloqueado, `app-ads.txt` `HTTP/2 200` y meta `index, follow` en `/games/capital-boss/privacy`.

---

## Paso 3 — Completar Play Console y sacar Capital Boss a Producción (~11+ días)

1. En **Google Play Console → Gestionar cuenta (`manage-account`)**, rellenar el campo **`Sitio web`** con `https://wildmindgames.com/`.
2. En **Google Play Console → Contenido de la aplicación → Seguridad de los datos**, verificar si procede añadir la mención del envío opcional de texto/puntuación de feedback anónimo introducido en v1.0.1.
3. Cuando el usuario autorice, confirmar y publicar la nueva build de `capital_boss` con la corrección de [`src/config/legal.ts`](../../src/config/legal.ts) (Política de Privacidad real `wildmindgames.com` en lugar de `huguittodev.github.io`) dentro de la prueba cerrada o lista para Producción.
4. Completar los **14 días continuos con ≥12 testers activos** (actualmente `3/14 días`) y solicitar acceso a **Producción**.
5. Publicar Capital Boss en **Producción** y esperar a que `https://play.google.com/store/apps/details?id=com.capitalboss.app` responda **HTTP 200** públicamente.

---

## Paso 4 — Reenvío en AdMob y verificación final de la app

1. Con la cuenta única confirmada, `wildmindgames.com/robots.txt` abierto y Capital Boss ya **público en Google Play (`HTTP 200`)**:
   - Accede a `https://admob.google.com/signup?sac=true` con `wildmindgamess@gmail.com`.
   - Marca **`Confirmo que he leído y cumplo las Políticas del Programa AdMob`**.
   - Pulsa **`Volver a enviar`**.
2. Una vez aprobada la cuenta AdMob:
   - Entra en **Aplicaciones → Capital Boss → Configuración de la aplicación → Tiendas → Añadir tienda**.
   - Busca **`com.capitalboss.app`** (`Capital Boss: Business Tycoon`) y vincúlala.
   - Espera a que Google Play y `app-ads.txt` completen la verificación automática en AdMob y la app pase a estado **`Listo`**.
3. **Solo cuando la app aparezca como `Listo` en AdMob:** compila / distribuye en Producción verificando antes con anuncios de prueba y sin generar clics propios en anuncios reales.
