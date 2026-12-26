# Auditoría de `app-ads.txt`, Dominio del Desarrollador y Rastreo (`robots.txt`)

**Fecha de verificación en vivo:** 15 de diciembre de 2026  
**Dominio configurado en Google Play (`store-settings`):** `https://wildmindgames.com/`  
**ID de editor esperado:** `pub-7268796706023421`

---

## 1. Pruebas HTTP reales realizadas

| URL probada | Resultado HTTP | Contenido / Cabecera clave | Estado |
|---|---|---|---|
| `https://wildmindgames.com/app-ads.txt` | `HTTP/2 200` | `content-type: text/plain; charset=utf-8` · 59 bytes exactos: `google.com, pub-7268796706023421, DIRECT, f08c47fec0942fa0` | **ARCHIVO VÁLIDO** |
| `https://wildmindgames.com/robots.txt` | `HTTP/2 200` | `User-Agent: *` / **`Disallow: /`** | **BLOQUEO CRÍTICO** |
| `https://wildmindgames.com/games/capital-boss/privacy` | `HTTP/2 200` | Política oficial bilingüe (redirección/rewrite Next.js a `/en/games/capital-boss/privacy`, 66.513 bytes) | **ACCESIBLE POR HTTP, PERO BLOQUEADO EN `robots.txt`** |
| `https://huguittodev.github.io/app-ads.txt` | **`HTTP/2 404`** | GitHub Pages inexistente | **URL OBSOLETA** (usada anteriormente) |
| `https://huguittodev.github.io/privacy.html` | **`HTTP/2 404`** | GitHub Pages inexistente | **BUG EN v1.0.1** (código interno de la app apuntaba aquí; corregido en `src/config/legal.ts`) |

---

## 2. Hallazgo crítico: `robots.txt` está bloqueando a Google

Al inspeccionar el repositorio del sitio web corporativo (`/home/huguitto/wildmindgames`), se verificó la causa exacta:

- `/home/huguitto/wildmindgames/.env` establece `NEXT_PUBLIC_ALLOW_INDEXING=false`.
- `/home/huguitto/wildmindgames/src/app/robots.ts` genera:
  ```txt
  User-Agent: *
  Disallow: /
  ```
  siempre que `!isProductionIndexingEnabled()`.

### Consecuencia según la documentación oficial de Google AdMob (`answer/9363762`)
Google advierte expresamente en su guía oficial de resolución de problemas de `app-ads.txt` que **`Disallow: /` en `robots.txt` impide que el rastreador de Google (`Google-adstxt` / `Googlebot`) lea `app-ads.txt`**. Además, bloquea también a los rastreadores automáticos de verificación de sitio web y Política de Privacidad (`https://wildmindgames.com/games/capital-boss/privacy`).

---

## 3. Verificación de línea `app-ads.txt`

Contenido observado en `https://wildmindgames.com/app-ads.txt` y en [`docs/app-ads.txt`](../app-ads.txt):
```txt
google.com, pub-7268796706023421, DIRECT, f08c47fec0942fa0
```
- Dominio autorizado: `google.com` ✔
- ID de editor: `pub-7268796706023421` ✔
- Tipo de relación: `DIRECT` ✔
- ID de autoridad certificadora de Google (TAG ID): `f08c47fec0942fa0` ✔

---

## 4. Resolución aplicada en `wildmindgames` (`26 dic 2026`)

Tras autorización expresa del propietario, los cambios se aplicaron en `/home/huguitto/wildmindgames` (commit `f2eca38` en `main`) y se desplegaron a producción en Vercel (`https://wildmindgames.com`):

1. **`NEXT_PUBLIC_ALLOW_INDEXING` en Vercel Production:** actualizado a `true` únicamente para `Production` (conservando `false` en `Preview`).
2. **`src/app/robots.ts`:** permite explícitamente `/app-ads.txt`, `/games/capital-boss/privacy` y `/es/games/capital-boss/privacy` para `Google-adstxt`, `Googlebot` y `*`, incluso en entornos sin indexado SEO.
3. **Verificación HTTP en vivo (`26 dic 2026`):**
   - `https://wildmindgames.com/robots.txt` → `Allow: /app-ads.txt`, `Allow: /games/capital-boss/privacy`, `Sitemap: https://wildmindgames.com/sitemap.xml` (**RESUELTO**).
   - `https://wildmindgames.com/app-ads.txt` → `HTTP/2 200` con `google.com, pub-7268796706023421, DIRECT, f08c47fec0942fa0`.
   - `https://wildmindgames.com/games/capital-boss/privacy` y `/es/games/capital-boss/privacy` → `<meta name="robots" content="index, follow"/>`.

AdMob puede tardar de unos días a varias semanas tras la publicación en Play Store y la apertura de `robots.txt` en completar la verificación automática.
