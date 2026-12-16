# Millie Picks

Web y app gratuita de gestión de bankroll para apuestas deportivas: calculadora de stake, simulador de rachas, registro de apuestas y estadísticas. Solo +18.

## Qué hay en cada archivo

| Archivo | Qué es |
|---|---|
| `index.html` | Portada: calculadora rápida, simulador de rachas, funciones, FAQ |
| `app.html` | La app (antes era `index.html`). Los datos de los usuarios siguen funcionando igual |
| `calculadoras.html` | Stake, margen de la casa, Kelly, combinadas y freebets |
| `guia.html` | Guía larga de gestión de bankroll (trae tráfico de Google) |
| `premium.html` | Planes de pago **Pro** y **MVP** (análisis y picks de la NBA) |
| `assets/premium.js`, `assets/premium.css` | Lógica y estilos de Premium: login, pago con Stripe, vistas por plan |
| `firestore.rules` | Reglas de seguridad de Firestore (app gratis + Premium + Stripe) |
| `legal.html` | Aviso legal, privacidad, cookies y condiciones de Premium |
| `404.html` | Página de error |
| `assets/config.js` | **Lo único que tienes que editar**: tu X, donaciones, newsletter, email, anuncios y Analytics |
| `assets/site.js` | Banner de cookies, anuncios, botones de compartir en X |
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
- `ads.provider`: `"adsterra"`, `"adsense"` o `""`.
- `gaId`: tu ID de Google Analytics 4 (`G-...`).

Si un campo está vacío, el bloque que depende de él no aparece.

**Rellena también los datos del titular en `legal.html`** (marcados en amarillo). La LSSI obliga a mostrarlos en una web con publicidad.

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

## Premium: Pro y MVP

- **Pro** (4,99 €/mes): análisis de cada partido de la NBA, proyecciones de los jugadores, cuota justa y comparador de casas.
- **MVP** (9,99 €/mes): todo lo de Pro, más los 3 mejores picks de la noche y 3 picks por partido.

Cómo funciona: el pago lo hace Stripe con la extensión de Firebase **Run Payments with Stripe**. La extensión pone a cada usuario un "custom claim" `stripeRole` (`pro` o `mvp`) según el metadato `firebaseRole` del producto en Stripe. Los datos de cada día los sube el proyecto `road_to_milli` a Firestore (`premium/{fecha}`, `picks/{fecha}`, `premium_meta/ultimo`), y `firestore.rules` solo deja leerlos a quien tiene el plan. **Los picks nunca están en GitHub**: la web es pública, pero los datos no.

Puesta en marcha (una sola vez):
1. Firebase → plan **Blaze** (pago por uso; con poco tráfico sale gratis). Pon una alerta de presupuesto de 5 €.
2. Stripe: crea la cuenta y dos productos con precio mensual recurrente: "Millie Picks Pro" (metadato `firebaseRole` = `pro`) y "Millie Picks MVP" (metadato `firebaseRole` = `mvp`).
3. Firebase → Extensions → instala **Run Payments with Stripe** (Invertase). Región `europe-west1`, colección de clientes `customers`, colección de productos `products`, "Sync new users to Stripe customers": No. Pega tu clave restringida de Stripe.
4. Copia el webhook que te da la extensión en Stripe → Developers → Webhooks, con los eventos que indica la extensión, y pega el secreto del webhook en la configuración de la extensión.
5. Stripe → Settings → Billing → Customer portal: activa cancelar y **cambiar de plan** entre Pro y MVP.
6. `assets/config.js` → `premium.proPrice` y `premium.mvpPrice`: pega los ID de precio (`price_...`).
7. Firestore → Reglas: pega `firestore.rules` y publica.
8. Códigos de acceso: créalos con `python3 -m roadtomilli codigo crear ...` (ver el README de road_to_milli). Los usuarios los canjean en la página Premium.
9. Prueba en modo test de Stripe (tarjeta 4242 4242 4242 4242) antes de activar el modo real.
