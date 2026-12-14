/* RiskTracker · Premium (Pro y MVP)
   - Login con Google (el mismo proyecto de Firebase que la app).
   - Pago con Stripe a través de la extensión "Run Payments with Stripe" de Firebase:
     crea customers/{uid}/checkout_sessions y la extensión devuelve la URL de pago.
   - El plan llega como custom claim `stripeRole` ("pro" o "mvp"), que la extensión pone
     según el metadato firebaseRole de cada producto en Stripe.
   - Los datos están en Firestore y las reglas solo dejan leerlos a quien tiene el plan:
       premium/{fecha} → Pro y MVP · picks/{fecha} → solo MVP · premium_meta/ultimo → todos */
const FB_V = "https://www.gstatic.com/firebasejs/11.6.0/";
const FB_CONFIG = {
  apiKey: "AIzaSyCmcoESdJdhOnx7mzV3SmLP0I-hF8cH7sY",
  authDomain: "bank-proj-c4170.firebaseapp.com",
  projectId: "bank-proj-c4170",
  storageBucket: "bank-proj-c4170.firebasestorage.app",
  messagingSenderId: "78675146480",
  appId: "1:78675146480:web:37a7577d9579c23f637435"
};
const CFG = Object.assign({ proPrice: "", mvpPrice: "", proLabel: "4,99 €", mvpLabel: "9,99 €",
  functionsRegion: "europe-west1" }, (window.RT_CONFIG || {}).premium || {});
const CASAS = ["Bet365", "Codere", "Winamax", "Bwin", "Sportium", "Betfair"];
const MESES = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
const DIAS = ["domingo","lunes","martes","miércoles","jueves","viernes","sábado"];

const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const msg = t => { $("msg").textContent = t || ""; };

let F = {}, auth = null, db = null, user = null, role = "", stripeRole = "", grant = null, PRO = null, MVP = null, META = null;
let sel = -1, st = 0, mem = {};

/* ---------- etiquetas de tabla en móvil ---------- */
new MutationObserver(() => { for (const c of document.querySelectorAll(".stack td:not([data-l])")) { let i = 0, p = c; while ((p = p.previousElementSibling)) i += p.colSpan; c.dataset.l = c.closest("table").rows[0].cells[i]?.textContent || ""; } })
  .observe(document.body, { childList: true, subtree: true });

for (const [k, v] of [["pro", CFG.proLabel], ["mvp", CFG.mvpLabel]])
  for (const el of document.querySelectorAll(`[data-price="${k}"]`)) el.textContent = v;

function fechaLarga(f) { const [y, m, d] = f.split("-").map(Number), dt = new Date(y, m - 1, d); return DIAS[dt.getDay()] + " " + d + " de " + MESES[m - 1]; }
function loadMem() { try { mem = JSON.parse(localStorage.getItem("rt-premium-" + (PRO?.fecha || "")) || "{}"); } catch (e) { mem = {}; } }
function saveMem() { try { localStorage.setItem("rt-premium-" + PRO.fecha, JSON.stringify(mem)); } catch (e) {} }

/* ---------- probabilidades (binomial negativa + recalibración, igual que el modelo) ---------- */
function pmfs(mu, phi, k) { const n = Math.max(mu, .1) / (phi - 1), p = 1 / phi; let f = Math.exp(n * Math.log(p)); const a = [f]; for (let x = 0; x < k; x++) { f = f * (x + n) / (x + 1) * (1 - p); a.push(f); } return a; }
function probs(mu, line, s) { const [, , phi, ca, cb] = PRO.stats[s]; const k = Math.floor(line), pm = pmfs(mu, phi, k + 1); let cdf = 0; for (let i = 0; i <= k; i++) cdf += pm[i];
  const raw = Math.min(Math.max(1 - cdf, 1e-4), 1 - 1e-4), push = Math.abs(line - Math.round(line)) < 1e-9 ? pm[Math.round(line)] : 0;
  const over = 1 / (1 + Math.exp(-(ca + cb * Math.log(raw / (1 - raw))))) * (1 - push); return { over, push, under: 1 - over - push }; }
function quant(mu, s, q) { const pm = pmfs(mu, PRO.stats[s][2], 200); let c = 0; for (let i = 0; i < pm.length; i++) { c += pm[i]; if (c >= q) return i; } return 200; }

/* ---------- vistas ---------- */
function showPlans(on) { $("planes").hidden = !on; $("app").hidden = on && !PRO; }
function tile(p, i) { const v = p[p.visitante], l = p[p.local], n = MVP ? (MVP.partidos[p.id] || []).length : 0;
  return '<button class="tile" type="button" data-i="' + i + '" aria-label="' + esc(p.visitante + " en " + p.local) + '"><span class="t" style="background:' + esc(v.c1) + '">' + esc(p.visitante) + '<small>' + esc(v.record) + '</small></span><i>@</i><span class="t" style="background:' + esc(l.c1) + '">' + esc(p.local) + '<small>' + esc(l.record) + '</small></span>' + (MVP ? '<span class="np">' + n + ' picks</span>' : "") + '</button>'; }
function side(t, home) { return '<div class="side" style="background:linear-gradient(160deg,' + esc(t.c1) + ' 0,' + esc(t.c1) + ' 60%,' + esc(t.c2) + ' 160%)"><div class="rec">' + (home ? "Local" : "Visitante") + " · " + esc(t.record) + "</div><h3>" + esc(t.nombre) + "</h3>" +
  '<div class="streak" aria-label="Últimos 5 partidos">' + t.racha.map(r => '<b class="' + (r === "V" ? "v" : "") + '">' + esc(r) + "</b>").join("") + "</div>" +
  '<div class="nums"><div><b>' + t.pf5 + "</b>anota (últ. 5)</div><div><b>" + t.pc5 + "</b>recibe (últ. 5)</div><div><b>" + t.pf + "</b>anota temporada</div></div>" +
  '<div class="out">' + (t.bajas.length ? "<b>Bajas:</b> " + esc(t.bajas.join(", ")) : "Sin bajas importantes") + (t.dudas.length ? "<br><b>Dudas:</b> " + esc(t.dudas.join(", ")) : "") + "</div></div>"; }
const ini = n => n.split(" ").filter(w => /^[A-ZÁÉÍÓÚ]/.test(w)).slice(0, 2).map(w => w[0]).join("");
function spark(k) { const mx = Math.max(k.linea * 1.5, ...k.ult5.map(u => u.v), 1);
  return '<div><p class="cap">Últimos 5 partidos · línea ' + k.linea + '</p><div class="spark" role="img" aria-label="Últimos 5 partidos frente a la línea">' + k.ult5.map(u => { const ok = k.lado === "MÁS" ? u.v > k.linea : u.v < k.linea;
    return "<div><em>" + u.v + '</em><span class="bx"><u style="height:' + Math.max(u.v / mx * 100, 3) + "%;background:" + (ok ? "var(--g)" : "var(--r)") + '"></u><s style="bottom:' + (k.linea / mx * 100) + '%"></s></span>' + esc(u.rival) + "</div>"; }).join("") + "</div></div>"; }
function bestBook(id) { const o = mem[id] || {}; let b = null; for (const c of CASAS) { const v = parseFloat(o[c]); if (v > 1 && (!b || v > b[1])) b = [c, v]; } return b; }
function verdict(k, id) { const b = bestBook(id); if (!b) return '<span style="color:var(--mu)">Escribe las cuotas de tus casas: se marca la mejor.</span>';
  const ev = k.prob * b[1] - 1; return ev > 0.05 ? "Apuesta en <b>" + esc(b[0]) + "</b> a " + b[1].toFixed(2) + ": valor <b>+" + (ev * 100).toFixed(1) + "%</b>" : '<span class="no">Ninguna casa llega a la cuota mínima (' + k.minima.toFixed(2) + "). Mejor: " + esc(b[0]) + " " + b[1].toFixed(2) + "</span>"; }
function card(k, i, p, showGame) { const t = p[k.equipo], id = k.pid + "|" + k.statk, b = bestBook(id), o = mem[id] || {};
  return '<article class="pick" style="--c1:' + esc(t.c1) + ";--c2:" + esc(t.c2) + '" data-id="' + esc(id) + '" data-gid="' + esc(p.id) + '">' +
    (showGame ? '<div class="gl"><span>' + esc(p.visitante + " @ " + p.local) + '</span><button class="linkbtn" type="button" data-go="' + esc(p.id) + '">Ver partido →</button></div>' : "") +
    '<div class="who"><div class="av" aria-hidden="true">' + esc(ini(k.jugador)) + "</div><div><h3>" + esc(k.jugador) + "</h3><small>" + esc(t.nombre) + " · " + esc(k.pos) + " · " + k.min + ' min</small></div><div class="rank">#' + (i + 1) + "</div></div>" +
    '<div class="bet"><strong>' + esc(k.lado) + " " + k.linea + "</strong><span>" + esc(k.stat) + "</span></div>" +
    '<div class="meter"><div class="row"><span>Modelo</span><b>' + Math.round(k.prob * 100) + '%</b></div><div class="bar"><i style="width:' + k.prob * 100 + '%"></i></div>' +
    '<div class="row"><span>Casa (estimada)</span><span>' + Math.round(k.prob_casa * 100) + '%</span></div><div class="bar c"><i style="width:' + k.prob_casa * 100 + '%"></i></div></div>' +
    '<div class="kv"><div><b>' + k.proy + "</b>proyección</div><div><b>" + k.temp + "</b>media temp.</div><div><b>" + k.minima.toFixed(2) + "</b>cuota mínima</div></div>" + spark(k) +
    '<div class="why">' + (k.a_favor.length ? '<h4>A favor</h4><ul class="f">' + k.a_favor.map(x => "<li>" + esc(x) + "</li>").join("") + "</ul>" : "") + (k.en_contra.length ? '<h4>En contra</h4><ul class="x">' + k.en_contra.map(x => "<li>" + esc(x) + "</li>").join("") + "</ul>" : "") + "</div>" +
    '<div class="books">' + CASAS.map(c => '<label class="' + (b && b[0] === c ? "best" : "") + '">' + c + '<input type="number" step="0.01" min="1" inputmode="decimal" placeholder="—" data-c="' + c + '" value="' + esc(o[c] || "") + '" aria-label="Cuota ' + c + '"></label>').join("") + "</div>" +
    '<div class="verdict">' + verdict(k, id) + "</div></article>"; }
function prow(r) { const s = st, mu = r[4][s], id = "t|" + r[0] + "|" + s, sv = mem[id] || {}, line = sv.l !== undefined ? sv.l : Math.floor(mu) + 0.5, p = probs(mu, line, s), odd = parseFloat(sv.o);
  let val = ""; if (odd > 1) { const ev = p.over * odd + p.push - 1; val = '<span class="' + (ev > 0 ? "pos" : "neg") + '">' + (ev > 0 ? "+" : "") + (ev * 100).toFixed(1) + "%</span>"; }
  return '<tr data-id="' + esc(id) + '"><td><b>' + esc(r[0]) + "</b><small>" + esc(r[1]) + "</small></td><td>" + Math.round(r[2]) + "</td><td>" + r[3] + '%</td><td class="big">' + mu.toFixed(1) + "</td><td>" + quant(mu, s, .1) + "–" + quant(mu, s, .9) + "</td>" +
    '<td><input class="li" type="number" step="1" min="0.5" inputmode="decimal" aria-label="Línea" value="' + line + '"></td><td>' + Math.round(p.over * 100) + "%</td><td>" + (1 / p.over).toFixed(2) + "</td><td>" + (1 / p.under).toFixed(2) + "</td>" +
    '<td><input class="od" type="number" step="0.01" min="1" inputmode="decimal" aria-label="Cuota casa" placeholder="1.85" value="' + esc(sv.o || "") + '"></td><td>' + val + "</td></tr>"; }

function render() {
  if (!PRO) return;
  $("app").hidden = false;
  const isMvp = role === "mvp";
  $("pmTitle").textContent = "NBA · " + fechaLarga(PRO.fecha);
  $("pmLead").textContent = isMvp ? "Los mejores picks de la noche, el análisis de cada partido y las proyecciones de todos los jugadores."
    : "El análisis de cada partido y las proyecciones de todos los jugadores. Elige un partido.";
  $("dataNote").textContent = "Datos: " + PRO.n_partidos_temporada + " partidos de la temporada 2026-27 hasta el " + PRO.hasta + " y parte de lesiones del día. Actualizado: " + new Date(PRO.actualizado).toLocaleString("es-ES") + ".";
  const p = PRO.partidos[sel];
  $("home").hidden = !!p; $("game").hidden = !p;
  if (!p) {
    $("topWrap").hidden = !isMvp;
    if (isMvp) $("top").innerHTML = MVP.top3.map((k, i) => card(k, i, PRO.partidos.find(x => x.id === k.partido), true)).join("");
    $("gamesSub").textContent = PRO.partidos.length + " partidos. Elige uno para ver el enfrentamiento" + (isMvp ? ", sus picks" : "") + " y las proyecciones.";
    $("tiles").innerHTML = PRO.partidos.map(tile).join("");
    return;
  }
  const h = p.h2h.length ? "Esta temporada: " + p.h2h.map(x => x.fecha + " " + (x.local ? p.local + " " + x.pts_local + "–" + x.pts_visit + " " + p.visitante : p.visitante + " " + x.pts_visit + "–" + x.pts_local + " " + p.local)).join(" · ") : "Primer enfrentamiento de la temporada";
  $("match").innerHTML = '<div class="match">' + side(p[p.visitante], false) + side(p[p.local], true) + '<div class="h2h">' + esc(h) + "</div></div>";
  $("gamePicksWrap").hidden = !isMvp; $("lockWrap").hidden = isMvp;
  if (isMvp) { const ks = MVP.partidos[p.id] || []; $("gamePicks").innerHTML = ks.length ? ks.map((k, i) => card(k, i, p, false)).join("") : '<p class="lead sm">Hoy el modelo no ve ventaja clara en este partido. No apostar también es una decisión.</p>'; }
  $("chips").innerHTML = PRO.stats.map((s, i) => '<button type="button" data-s="' + i + '" aria-pressed="' + (i === st) + '">' + esc(s[1]) + "</button>").join("");
  $("ptb").innerHTML = p.jugadores.map(prow).join("");
}
function route() { const id = location.hash.replace(/^#p-/, ""); sel = PRO ? PRO.partidos.findIndex(p => p.id === id) : -1; render(); }
function go(id) { location.hash = id ? "p-" + id : ""; route(); (id ? $("game") : $("app")).scrollIntoView({ block: "start" }); }

document.addEventListener("click", e => {
  const t = e.target.closest("[data-i],[data-go],[data-s],[data-sub],#back");
  if (!t) return;
  if (t.id === "back") return go("");
  if (t.dataset.i !== undefined) return go(PRO.partidos[+t.dataset.i].id);
  if (t.dataset.go) return go(t.dataset.go);
  if (t.dataset.s !== undefined) { st = +t.dataset.s; render(); return; }
  if (t.dataset.sub) subscribe(t.dataset.sub);
});
document.addEventListener("input", e => {
  const inp = e.target, art = inp.closest(".pick"), tr = inp.closest("tr[data-id]");
  if (art && inp.dataset.c) { const id = art.dataset.id; (mem[id] = mem[id] || {})[inp.dataset.c] = inp.value; saveMem();
    const k = (MVP.partidos[art.dataset.gid] || []).find(x => x.pid + "|" + x.statk === id) || MVP.top3.find(x => x.pid + "|" + x.statk === id);
    art.querySelector(".verdict").innerHTML = verdict(k, id); const b = bestBook(id);
    for (const lb of art.querySelectorAll(".books label")) lb.classList.toggle("best", !!b && lb.textContent.startsWith(b[0])); }
});
let redraw = false;
document.addEventListener("change", e => {
  const tr = e.target.closest("tr[data-id]"); if (!tr || redraw) return;
  const id = tr.dataset.id; mem[id] = mem[id] || {};
  if (e.target.classList.contains("li")) { const v = parseFloat(e.target.value); if (v >= 0) mem[id].l = v; } else mem[id].o = e.target.value;
  saveMem(); const p = PRO.partidos[sel], r = p.jugadores.find(x => "t|" + x[0] + "|" + st === id);
  if (r) { redraw = true; const tb = document.createElement("tbody"); tb.innerHTML = prow(r); tr.replaceWith(tb.firstChild); redraw = false; }
});
window.addEventListener("hashchange", route);

/* ---------- Firebase: login, plan, pago ---------- */
async function loadData() {
  if (!role) { PRO = MVP = null; $("app").hidden = true; return; }
  try {
    const meta = (await F.getDoc(F.doc(db, "premium_meta", "ultimo"))).data();
    const pro = await F.getDoc(F.doc(db, "premium", meta.fecha));
    PRO = JSON.parse(pro.data().data);
    MVP = role === "mvp" ? JSON.parse((await F.getDoc(F.doc(db, "picks", meta.fecha))).data().data) : null;
    loadMem(); route();
  } catch (err) { console.error(err); msg("No se han podido cargar los datos de hoy. Prueba a recargar en unos minutos."); }
}
/* Plan = el mejor entre la suscripción de Stripe y un código canjeado que siga vigente */
function grantVigente(g) {
  if (!g || !g.plan) return "";
  if (!g.dias) return g.plan;
  const fin = g.desde.toDate().getTime() + g.dias * 864e5;
  return Date.now() < fin ? g.plan : "";
}
async function refreshRole(force) {
  if (!user) { role = stripeRole = ""; grant = null; return; }
  await F.getIdToken(user, !!force);
  stripeRole = ((await F.getIdTokenResult(user)).claims.stripeRole || "").toLowerCase();
  try { const g = await F.getDoc(F.doc(db, "grants", user.uid)); grant = g.exists() ? g.data() : null; } catch (e) { grant = null; }
  const gp = grantVigente(grant);
  role = stripeRole === "mvp" || gp === "mvp" ? "mvp" : (stripeRole || gp);
}
async function redeem(e) {
  e.preventDefault();
  const code = $("codeIn").value.trim().toUpperCase().replace(/\s+/g, "");
  if (!code) return;
  if (!/^[A-Z0-9_-]{3,40}$/.test(code)) return msg("Ese código no es válido.");
  msg("Comprobando el código…");
  try {
    const ref = F.doc(db, "codigos", code), snap = await F.getDoc(ref);
    if (!snap.exists()) return msg("Ese código no existe.");
    const c = snap.data();
    if (!c.activo) return msg("Ese código ya no está activo.");
    if (c.usados >= c.usos_max) return msg("Ese código ya se ha usado todas las veces permitidas.");
    if (c.caduca && c.caduca.toDate() < new Date()) return msg("Ese código ha caducado.");
    if (c.plan === "pro" && role === "mvp") return msg("Ya tienes MVP, que incluye todo lo de Pro.");
    const b = F.writeBatch(db);
    b.set(F.doc(db, "grants", user.uid), { plan: c.plan, codigo: code, dias: c.dias, desde: F.serverTimestamp() });
    b.update(ref, { usados: F.increment(1) });
    await b.commit();
    $("codeIn").value = "";
    await refreshRole(false); paintAccount(); await loadData();
    msg("¡Código canjeado! Ya tienes " + (c.plan === "mvp" ? "MVP" : "Pro") + (c.dias ? " durante " + c.dias + " días." : " para siempre."));
  } catch (err) { console.error(err); msg("No se pudo canjear el código. Comprueba que está bien escrito."); }
}
function paintAccount() {
  $("loginBtn").hidden = !!user; $("userChip").hidden = !user;
  $("codeForm").hidden = !user || role === "mvp";
  if (user) { $("userName").textContent = user.displayName || user.email; const b = $("planBadge");
    let txt = role ? (role === "mvp" ? "MVP" : "Pro") : "Sin plan";
    if (role && !stripeRole && grant) { txt += " · código"; if (grant.dias) txt += " hasta el " + new Date(grant.desde.toDate().getTime() + grant.dias * 864e5).toLocaleDateString("es-ES"); }
    b.textContent = txt; b.className = "plan " + role; $("portalBtn").hidden = !stripeRole; }
  showPlans(role !== "mvp");
  for (const b of document.querySelectorAll('[data-sub="pro"]')) b.hidden = role === "pro";
}
async function subscribe(plan) {
  if (!auth) return msg("No se ha podido conectar. Revisa tu conexión o el bloqueador de anuncios y recarga.");
  if (!user) { await login(); if (!user) return; }
  if (stripeRole) return portal();    // cambiar de plan de pago se hace desde el portal de Stripe
  const price = plan === "mvp" ? CFG.mvpPrice : CFG.proPrice;
  if (!price) return msg("Los pagos aún no están configurados.");
  msg("Preparando el pago seguro…");
  try {
    const ref = await F.addDoc(F.collection(db, "customers", user.uid, "checkout_sessions"), {
      price, success_url: location.origin + location.pathname + "?pago=ok", cancel_url: location.origin + location.pathname,
      allow_promotion_codes: true });
    const off = F.onSnapshot(ref, s => { const d = s.data() || {}; if (d.error) { off(); msg("Error en el pago: " + d.error.message); } if (d.url) { off(); location.assign(d.url); } });
  } catch (err) { console.error(err); msg("No se pudo iniciar el pago: " + err.message); }
}
async function portal() {
  msg("Abriendo tu suscripción…");
  try {
    const fn = F.httpsCallable(F.getFunctions(F.app, CFG.functionsRegion), "ext-firestore-stripe-payments-createPortalLink");
    const { data } = await fn({ returnUrl: location.origin + location.pathname });
    location.assign(data.url);
  } catch (err) { console.error(err); msg("No se pudo abrir la gestión de la suscripción: " + err.message); }
}
async function login() {
  if (location.protocol === "file:") return msg("Abre la web desde internet para iniciar sesión.");
  try { await F.signInWithPopup(auth, new F.GoogleAuthProvider()); } catch (err) { msg("No se pudo iniciar sesión: " + err.message); }
}
async function init() {
  const demo = window.RT_PREMIUM_DEMO;
  if (demo && (location.protocol === "file:" || location.hostname === "localhost")) {   // solo para probar en local
    user = { displayName: "Demo" }; role = demo.role; stripeRole = demo.role; PRO = role ? demo.pro : null; MVP = role === "mvp" ? demo.mvp : null;
    loadMem(); paintAccount(); route(); return;
  }
  try {
    const [A, U, S, Fn] = await Promise.all([import(FB_V + "firebase-app.js"), import(FB_V + "firebase-auth.js"), import(FB_V + "firebase-firestore.js"), import(FB_V + "firebase-functions.js")]);
    F = { ...A, ...U, ...S, ...Fn };
    F.app = A.getApps().find(a => a.name === "premium") || A.initializeApp(FB_CONFIG, "premium");
    auth = U.getAuth(F.app); auth.useDeviceLanguage(); db = S.getFirestore(F.app);
    $("loginBtn").hidden = false;
    $("loginBtn").onclick = login;
    $("logoutBtn").onclick = () => U.signOut(auth);
    $("portalBtn").onclick = portal;
    $("codeForm").onsubmit = redeem;
    try { const m = (await S.getDoc(S.doc(db, "premium_meta", "ultimo"))).data(); if (m) $("teaser").textContent = "Hoy: " + m.partidos + " partidos analizados y " + m.picks + " picks recomendados (" + fechaLarga(m.fecha) + ")."; } catch (e) {}
    U.onAuthStateChanged(auth, async u => {
      user = u; await refreshRole(false);
      if (u && !role && new URLSearchParams(location.search).get("pago") === "ok") {   // recién pagado: el plan tarda unos segundos
        msg("Pago recibido. Activando tu plan…");
        for (let i = 0; i < 15 && !role; i++) { await new Promise(r => setTimeout(r, 2000)); await refreshRole(true); }
        msg(role ? "" : "Tu plan aún no aparece. Recarga la página en un minuto.");
      }
      paintAccount(); await loadData();
    });
  } catch (err) { console.error(err); msg("No se ha podido conectar con el servidor. Revisa tu conexión o el bloqueador de anuncios."); }
}
init();
