/* =====================================================================
   RiskTracker · CONFIGURACIÓN
   Este es el ÚNICO archivo que tienes que tocar para personalizar la web.
   Deja un campo vacío ("") y lo que depende de él se oculta solo.
   ===================================================================== */
window.RT_CONFIG = {
  /* Dirección pública de la web, con barra al final.
     Si compras un dominio (p. ej. https://risktracker.es/), cámbialo aquí
     y busca-reemplaza también la dirección en los <head> de los .html, sitemap.xml y robots.txt */
  siteUrl: "https://953959-bot.github.io/bank-proj/",

  /* Tu usuario de X SIN la @ (ej. "risktracker_es"). Activa los botones "Síguenos en X". */
  xHandle: "DRoseBets",

  /* Enlace de donaciones: Ko-fi, Buy Me a Coffee, PayPal.me... Activa el bloque "Apoya el proyecto". */
  donateUrl: "",

  /* Página de tu newsletter (Substack, Beehiiv, Brevo...). Activa el bloque de suscripción. */
  newsletterUrl: "",

  /* Email de contacto (aparece en el aviso legal y en el pie). */
  contactEmail: "dinosauriosyt888@gmail.com",

  /* PUBLICIDAD. Solo se carga si el visitante acepta las cookies.
     provider: "adsterra" | "adsense" | "" (sin anuncios) */
  ads: {
    provider: "adsterra",
    adsenseClient: "",      // ca-pub-XXXXXXXXXXXXXXXX
    adsenseSlot: "",        // ID del bloque de anuncios
    adsterraSocialBar: false // barra flotante de Adsterra: muy intrusiva, por defecto apagada
  },

  /* Proyecto de Firebase (perfiles públicos verificados). No lo cambies salvo que cambies de proyecto. */
  firebaseProject: "bank-proj-c4170",

  /* Google Analytics 4 (empieza por G-). Vacío = sin analítica. */
  gaId: "G-K8J8BX27M2"
};
