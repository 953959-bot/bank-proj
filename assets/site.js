/* Millie Picks · código compartido por todas las páginas (también la app)
   - Banner de cookies: anuncios y Analytics SOLO si el visitante acepta.
   - Rellena enlaces de X, donaciones y newsletter desde config.js (o los oculta).
   - Menú móvil, año del pie, botón "Continuar en mi app" para quien ya la usa.
   - window.rtShareX(texto, url): abre X con el texto listo para publicar. */
// Nadie puede meter la web dentro de otra página (para engañar a la gente con clics invisibles)
try { if (window.top !== window.self) window.top.location = window.location.href; } catch (e) { document.documentElement.style.display = "none"; }
(function () {
  "use strict";
  var C = window.RT_CONFIG || {};
  var ADS = C.ads || {};
  var KEY = "rt-consent";
  var adsLoaded = false;

  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function put(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function addScript(src, parent, attrs) {
    var s = document.createElement("script");
    s.async = true; s.src = src; s.setAttribute("data-cfasync", "false");
    if (attrs) for (var k in attrs) s.setAttribute(k, attrs[k]);
    (parent || document.body).appendChild(s);
    return s;
  }

  /* ---------- Google Analytics (consent mode) ---------- */
  var gaOn = /^G-[A-Z0-9]{6,}$/.test(C.gaId || "");
  if (gaOn) {
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    var st = get(KEY) === "yes" ? "granted" : "denied";
    gtag("consent", "default", { ad_storage: st, ad_user_data: st, ad_personalization: st, analytics_storage: st, wait_for_update: 500 });
    gtag("js", new Date()); gtag("config", C.gaId);
    addScript("https://www.googletagmanager.com/gtag/js?id=" + C.gaId, document.head);
  }
  window.rtTrack = function (name, params) { if (gaOn && window.gtag) gtag("event", name, params || {}); };

  /* ---------- Publicidad ---------- */
  function loadAdsterra() {
    $$('[data-ad="native"]').slice(0, 1).forEach(function (el) {
      el.hidden = false;
      el.innerHTML = '<div id="container-2973595b3355575e334d1282404b4ea8"></div>';
      addScript("https://bauval.org/21/2973595b3355575e334d1282404b4ea8", el);
    });
    var banner = $('[data-ad="banner"]');
    if (banner) {
      banner.hidden = false;
      var desk = window.innerWidth >= 820;
      window.atOptions = desk
        ? { key: "fc19e5ee74e98f8760b5a1ea251497f0", format: "iframe", height: 90, width: 728, params: {} }
        : { key: "e3ed11a8bf539ba4e3e5e76dc676a0b4", format: "iframe", height: 50, width: 320, params: {} };
      addScript(desk ? "https://bauval.org/22/fc19e5ee74e98f8760b5a1ea251497f0" : "https://bauval.org/22/e3ed11a8bf539ba4e3e5e76dc676a0b4", banner);
    }
    if (ADS.adsterraSocialBar) addScript("https://bauval.org/14/2b63c5d87dcaee28c9c7b339bfe414da");
  }
  function loadAdsense() {
    if (!/^ca-pub-\d{10,}$/.test(ADS.adsenseClient || "")) return;
    addScript("https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" + ADS.adsenseClient, document.head, { crossorigin: "anonymous" });
    if (!/^\d{6,}$/.test(ADS.adsenseSlot || "")) return; /* sin bloque: anuncios automáticos */
    $$("[data-ad]").forEach(function (el) {
      el.hidden = false;
      el.innerHTML = '<ins class="adsbygoogle" style="display:block" data-ad-client="' + ADS.adsenseClient + '" data-ad-slot="' + ADS.adsenseSlot + '" data-ad-format="auto" data-full-width-responsive="true"></ins>';
      try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) {}
    });
  }
  function loadAds() {
    if (adsLoaded) return;
    if (get("rt-noads") === "1") return;   /* plan Pro o MVP: sin anuncios */
    adsLoaded = true;
    if (ADS.provider === "adsterra") loadAdsterra();
    else if (ADS.provider === "adsense") loadAdsense();
  }

  /* ---------- Banner de cookies ---------- */
  function consentBar() {
    var bar = document.getElementById("consentBar");
    if (bar) return bar;
    bar = document.createElement("div");
    bar.className = "consent"; bar.id = "consentBar"; bar.hidden = true;
    bar.setAttribute("role", "dialog"); bar.setAttribute("aria-label", "Cookies");
    bar.innerHTML = '<p>Usamos cookies de publicidad y de estadísticas solo si aceptas. Si las rechazas, todo funciona igual. <a href="legal.html#cookies">Más información</a></p>' +
      '<div class="consent-b"><button type="button" class="btn ghost sm" data-consent="no">Rechazar</button><button type="button" class="btn sm" data-consent="yes">Aceptar</button></div>';
    document.body.appendChild(bar);
    return bar;
  }
  function decide(yes) {
    var was = get(KEY);
    put(KEY, yes ? "yes" : "no");
    consentBar().hidden = true;
    var st = yes ? "granted" : "denied";
    if (gaOn && window.gtag) gtag("consent", "update", { ad_storage: st, ad_user_data: st, ad_personalization: st, analytics_storage: st });
    if (yes) loadAds();
    else if (was === "yes" || adsLoaded) location.reload();
  }

  function init() {
    var bar = consentBar();
    var c = get(KEY);
    if (ADS.provider || gaOn) {
      if (c === "yes") loadAds();
      else if (c !== "no") bar.hidden = false;
    }
    document.addEventListener("click", function (e) {
      var t = e.target.closest ? e.target.closest("[data-consent],[data-cookies],[data-share-x],[data-nav-toggle]") : null;
      if (!t) return;
      if (t.hasAttribute("data-consent")) decide(t.getAttribute("data-consent") === "yes");
      else if (t.hasAttribute("data-cookies")) { e.preventDefault(); bar.hidden = false; }
      else if (t.hasAttribute("data-share-x")) { e.preventDefault(); window.rtShareX(t.getAttribute("data-share-x"), t.getAttribute("data-share-url")); }
      else if (t.hasAttribute("data-nav-toggle")) {
        var open = document.body.classList.toggle("nav-open");
        t.setAttribute("aria-expanded", open ? "true" : "false");
      }
    });

    /* Enlaces que dependen de config.js */
    var xUrl = C.xHandle ? "https://x.com/" + String(C.xHandle).replace(/^@/, "") : "";
    var links = { x: xUrl, donate: C.donateUrl, newsletter: C.newsletterUrl };
    $$("[data-link]").forEach(function (a) {
      var u = links[a.getAttribute("data-link")];
      if (u) { a.href = u; a.target = "_blank"; a.rel = "noopener"; } else a.hidden = true;
    });
    $$("[data-needs]").forEach(function (el) {
      var keys = el.getAttribute("data-needs").split(" ");
      if (!keys.some(function (k) { return !!links[k]; })) el.hidden = true;
    });
    if (C.xHandle) $$("[data-x-handle]").forEach(function (el) { el.textContent = "@" + String(C.xHandle).replace(/^@/, ""); });
    if (C.contactEmail) $$("[data-email]").forEach(function (el) { el.textContent = C.contactEmail; if (el.tagName === "A") el.href = "mailto:" + C.contactEmail; });
    $$("[data-year]").forEach(function (el) { el.textContent = new Date().getFullYear(); });

    /* Quien ya usa la app ve "Continuar en mi app" */
    var data = null;
    try { data = JSON.parse(get("risktracker-v1") || "null"); } catch (e) {}
    if (data && (data.started || (data.bets && data.bets.length))) {
      $$("[data-app-cta]").forEach(function (a) { a.textContent = a.getAttribute("data-app-cta"); });
    }
  }

  window.rtShareX = function (text, url) {
    var u = "https://x.com/intent/post?text=" + encodeURIComponent(text || "") + "&url=" + encodeURIComponent(url || C.siteUrl || location.href);
    if (C.xHandle) u += "&via=" + encodeURIComponent(String(C.xHandle).replace(/^@/, ""));
    window.rtTrack("share", { method: "x" });
    var w = window.open(u, "_blank", "noopener");
    if (!w) location.href = u;
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
