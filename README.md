# Millie Picks

Web y app gratuita de gestión de bankroll para apuestas deportivas: calculadora de stake, simulador de rachas, registro de apuestas y estadísticas. Solo +18.

## Qué hay en cada archivo

| Archivo | Qué es |
|---|---|
| `index.html` | Portada: calculadora rápida, simulador de rachas, funciones, FAQ |
| `app.html` | La app (antes era `index.html`). Los datos de los usuarios siguen funcionando igual |
| `calculadoras.html` | Stake, margen de la casa, Kelly, combinadas y freebets |
| `guia.html` | Guía larga de gestión de bankroll (trae tráfico de Google) |
| `firestore.rules` | Reglas de seguridad de Firestore |
| `legal.html` | Aviso legal, privacidad, cookies y condiciones de uso |
| `404.html` | Página de error |
| `assets/config.js` | **Lo único que tienes que editar**: tu X, donaciones, newsletter, email y Analytics |
| `assets/site.js` | Banner de cookies y botones de compartir en X |
| `assets/site.css` | Estilos de la web |
| `assets/logo.svg`, `favicon.svg`, `icon-*.png`, `apple-touch-icon.png` | Logo e iconos |
| `og-image.png` | Imagen que sale al compartir el enlace en X, WhatsApp, etc. |
| `manifest.json`, `sw.js` | Para instalarla como app y que funcione sin conexión |
| `sitemap.xml`, `robots.txt` | Para Google |

## Cómo publicarla (GitHub Pages)

1. En tu repositorio `bank-proj`, pulsa **Add file → Upload files**.
2. Arrastra **todo el contenido** de esta carpeta (incluida la carpeta `assets`). GitHub reemplaza los archivos que ya existían.
3. Haz commit. En un par de minutos estará en `https://953959-bot.github.io/bank-proj/`.

Los usuarios que tenían la app instalada siguen teniendo sus datos: la app ahora vive en `app.html`, en el mismo sitio, y la app instalada se abre directamente ahí.

## Configuración (assets/config.js)

- `xHandle`: tu usuario de X sin @. Activa "Síguenos en X" y añade `via @tuusuario` a todo lo que se comparte.
- `donateUrl`: enlace de Ko-fi o Buy Me a Coffee.
- `newsletterUrl`: página de tu newsletter (Substack, Beehiiv...).
- `contactEmail`: email que sale en el aviso legal.
- `gaId`: tu ID de Google Analytics 4 (`G-...`).

Si un campo está vacío, el bloque que depende de él no aparece.

**Rellena también los datos del titular en `legal.html`** (marcados en amarillo).

## Muy recomendable: un dominio propio

Con `github.io/bank-proj` tienes tres problemas: Google AdSense no aprueba subcarpetas de github.io, `robots.txt` y `sitemap.xml` solo cuentan en la raíz de un dominio, y en X un enlace propio genera más confianza.

1. Compra un dominio (por ejemplo `risktracker.es`, unos 10 € al año).
2. En GitHub: **Settings → Pages → Custom domain** y sigue los pasos (registros DNS en tu proveedor).
3. Busca y reemplaza `https://953959-bot.github.io/bank-proj/` por tu dominio en todos los archivos (`.html`, `sitemap.xml`, `robots.txt`, `assets/config.js`).
4. En `404.html` cambia `/bank-proj/` por `/`.
5. En Firebase: **Authentication → Settings → Authorized domains** y añade tu dominio, o el login con Google dejará de funcionar.
6. Da de alta el dominio en Google Search Console y envía `sitemap.xml`.

## Seguridad de los datos

Copia `firestore.rules` (está en el proyecto) en Firebase → Firestore → Reglas. Así cada usuario solo puede leer y escribir sus propios datos.

## Si cambias archivos más adelante

Sube el número de `VERSION` en `sw.js` (ahora va por `risktracker-v4`) para que los usuarios que tienen la app instalada reciban los cambios.

## Todo gratis

Desde el 25/12/2026 no hay planes, pagos ni anuncios: quien entra con Google lo ve todo (`gratis: true` en `assets/config.js` y `isMvp()` en las reglas de Firestore).
