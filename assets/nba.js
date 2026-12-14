/* RiskTracker · NBA Premium dentro de la app
   - Inicio: bloque "NBA esta noche" (sin plan: anuncio y planes; Pro: partidos y proyecciones;
     MVP: además los picks).
   - Ajustes: plan actual, canjear código y gestionar la suscripción.
   - Plan = el mejor entre la suscripción de Stripe (custom claim stripeRole) y un código vigente
     (grants/{uid}). Las reglas de Firestore impiden leer los datos sin plan.
   Se comunica con app.html a través de window.RT_APP, window.nbaAuth y window.nbaRender. */
const APP = window.RT_APP;
const FB_V = "https://www.gstatic.com/firebasejs/11.6.0/";
const CFG = Object.assign({ proPrice: "", mvpPrice: "", proLabel: "4,99 €", mvpLabel: "9,99 €", functionsRegion: "europe-west1" },
  (window.RT_CONFIG || {}).premium || {});
const CASAS = ["Bet365", "Codere", "Winamax", "Bwin", "Sportium", "Betfair"];
const MESES = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
const DIAS = ["domingo","lunes","martes","miércoles","jueves","viernes","sábado"];
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

let Fs = null, user = null, role = "", stripeRole = "", grant = null, PRO = null, MVP = null, META = null, HIST = null;
let sel = -1, st = 0, mem = {}, plansOpen = false, loading = false, msgHome = "", msgCfg = "";

/* ---------- contenedores ---------- */
const box = document.createElement("section");
box.id = "nbaBox";
box.setAttribute("aria-label", "NBA Premium");
const cfg = document.createElement("details");
cfg.className = "acc"; cfg.id = "nbaCfg"; cfg.open = true;
cfg.innerHTML = '<summary>🏀 NBA Premium</summary><div class="acc-body" id="nbaCfgBody"></div>';
$("t-cfg").prepend(cfg);

function place() {
  const started = !!(APP.S && APP.S.started);
  const target = started ? $("t-home") : $("welcomeView");
  if (started) { if (box.parentNode !== target || target.firstChild !== box) target.prepend(box); }
  else if (box.parentNode !== target) target.append(box);
}
window.nbaRender = () => { place(); };

/* ---------- utilidades ---------- */
const fechaLarga = f => { const [y, m, d] = f.split("-").map(Number), dt = new Date(y, m - 1, d); return DIAS[dt.getDay()] + " " + d + " de " + MESES[m - 1]; };
const ini = n => n.split(" ").filter(w => /^[A-ZÁÉÍÓÚ]/.test(w)).slice(0, 2).map(w => w[0]).join("");
function loadMem() { try { mem = JSON.parse(localStorage.getItem("rt-nba-" + (PRO?.fecha || "")) || "{}"); } catch (e) { mem = {}; } }
function saveMem() { try { localStorage.setItem("rt-nba-" + PRO.fecha, JSON.stringify(mem)); } catch (e) {} }
function pmfs(mu, phi, k) { const n = Math.max(mu, .1) / (phi - 1), p = 1 / phi; let f = Math.exp(n * Math.log(p)); const a = [f]; for (let x = 0; x < k; x++) { f = f * (x + n) / (x + 1) * (1 - p); a.push(f); } return a; }
function probs(mu, line, s) { const [, , phi, ca, cb] = PRO.stats[s]; const k = Math.floor(line), pm = pmfs(mu, phi, k + 1); let cdf = 0; for (let i = 0; i <= k; i++) cdf += pm[i];
  const raw = Math.min(Math.max(1 - cdf, 1e-4), 1 - 1e-4), push = Math.abs(line - Math.round(line)) < 1e-9 ? pm[Math.round(line)] : 0;
  const over = 1 / (1 + Math.exp(-(ca + cb * Math.log(raw / (1 - raw))))) * (1 - push); return { over, push, under: 1 - over - push }; }
function quant(mu, s, q) { const pm = pmfs(mu, PRO.stats[s][2], 200); let c = 0; for (let i = 0; i < pm.length; i++) { c += pm[i]; if (c >= q) return i; } return 200; }
function grantVigente(g) { if (!g || !g.plan) return ""; if (!g.dias) return g.plan; return Date.now() < g.desde.toDate().getTime() + g.dias * 864e5 ? g.plan : ""; }
function grantHasta(g) { return g && g.dias ? new Date(g.desde.toDate().getTime() + g.dias * 864e5).toLocaleDateString("es-ES") : ""; }
const planName = r => r === "mvp" ? "MVP" : r === "pro" ? "Pro" : "Sin plan";

/* ---------- piezas de la vista ---------- */
function tile(p, i) { const v = p[p.visitante], l = p[p.local], n = MVP ? (MVP.partidos[p.id] || []).length : 0;
  return '<button class="nb-tile" type="button" data-nbi="' + i + '" aria-label="' + esc(p.visitante + " en " + p.local) + '"><span class="t" style="background:' + esc(v.c1) + '">' + esc(p.visitante) + "<small>" + esc(v.record) + '</small></span><i>@</i><span class="t" style="background:' + esc(l.c1) + '">' + esc(p.local) + "<small>" + esc(l.record) + "</small></span>" + (MVP ? '<span class="np">' + n + " picks</span>" : "") + "</button>"; }
function side(t, home) { return '<div class="nb-side" style="background:linear-gradient(160deg,' + esc(t.c1) + " 0," + esc(t.c1) + " 60%," + esc(t.c2) + ' 160%)"><div class="rec">' + (home ? "Local" : "Visitante") + " · " + esc(t.record) + "</div><h3>" + esc(t.nombre) + "</h3>" +
  '<div class="nb-streak" aria-label="Últimos 5 partidos">' + t.racha.map(r => '<b class="' + (r === "V" ? "v" : "") + '">' + esc(r) + "</b>").join("") + "</div>" +
  '<div class="nb-nums"><div><b>' + t.pf5 + "</b>anota (últ. 5)</div><div><b>" + t.pc5 + "</b>recibe (últ. 5)</div><div><b>" + t.pf + "</b>media temporada</div></div>" +
  '<div class="nb-out">' + (t.bajas.length ? "<b>Bajas:</b> " + esc(t.bajas.join(", ")) : "Sin bajas importantes") + (t.dudas.length ? "<br><b>Dudas:</b> " + esc(t.dudas.join(", ")) : "") + "</div></div>"; }
function spark(k) { const mx = Math.max(k.linea * 1.5, ...k.ult5.map(u => u.v), 1);
  return '<div><p class="nb-cap">Últimos 5 partidos · línea ' + k.linea + '</p><div class="nb-spark" role="img" aria-label="Últimos 5 partidos frente a la línea">' + k.ult5.map(u => { const ok = k.lado === "MÁS" ? u.v > k.linea : u.v < k.linea;
    return "<div><em>" + u.v + '</em><span class="bx"><u style="height:' + Math.max(u.v / mx * 100, 3) + "%;background:" + (ok ? "var(--g)" : "var(--r)") + '"></u><s style="bottom:' + (k.linea / mx * 100) + '%"></s></span>' + esc(u.rival) + "</div>"; }).join("") + "</div></div>"; }
function bestBook(id) { const o = mem[id] || {}; let b = null; for (const c of CASAS) { const v = parseFloat(o[c]); if (v > 1 && (!b || v > b[1])) b = [c, v]; } return b; }
function verdict(k, id) { const b = bestBook(id); if (!b) return '<span class="nb-mu">Escribe las cuotas de tus casas: se marca la mejor.</span>';
  const ev = k.prob * b[1] - 1; return ev > 0.05 ? "Apuesta en <b>" + esc(b[0]) + "</b> a " + b[1].toFixed(2) + ": valor <b>+" + (ev * 100).toFixed(1) + "%</b>" : '<span class="no">Ninguna casa llega a la cuota mínima (' + k.minima.toFixed(2) + "). Mejor: " + esc(b[0]) + " " + b[1].toFixed(2) + "</span>"; }
function card(k, i, p, showGame) { const t = p[k.equipo], id = k.pid + "|" + k.statk, b = bestBook(id), o = mem[id] || {};
  return '<article class="nb-pick" style="--c1:' + esc(t.c1) + ";--c2:" + esc(t.c2) + '" data-id="' + esc(id) + '" data-gid="' + esc(p.id) + '">' +
    (showGame ? '<div class="nb-gl"><span>' + esc(p.visitante + " @ " + p.local) + '</span><button class="nb-link" type="button" data-nbgo="' + esc(p.id) + '">Ver partido →</button></div>' : "") +
    '<div class="nb-who"><div class="nb-av" aria-hidden="true">' + esc(ini(k.jugador)) + "</div><div><h4>" + esc(k.jugador) + "</h4><small>" + esc(t.nombre) + " · " + esc(k.pos) + " · " + k.min + ' min</small></div><div class="nb-rank">#' + (i + 1) + "</div></div>" +
    '<div class="nb-bet"><strong>' + esc(k.lado) + " " + (k.mejor ? k.mejor.linea : k.linea) + "</strong><span>" + esc(k.stat) + "</span></div>" +
    (k.mejor ? '<div class="nb-real"><span>Mejor cuota real</span><b>' + k.mejor.cuota.toFixed(2) + "</b><span>en <b>" + esc(k.mejor.casa) + "</b>" +
      (k.mejor.ev > 0 ? ' · valor <b class="pos">+' + (k.mejor.ev * 100).toFixed(1) + "%</b>" : ' · <span class="neg">sin valor a esta cuota</span>') + "</span>" +
      (k.cuotas && k.cuotas.length > 1 ? '<small>' + k.cuotas.slice(1, 5).map(c => esc(c.casa) + " " + (c.lado === "MÁS" ? "+" : "−") + c.linea + " a " + c.cuota.toFixed(2)).join(" · ") + "</small>" : "") + "</div>" : "") +
    '<div class="nb-meter"><div class="nb-row"><span>Modelo</span><b>' + Math.round(k.prob * 100) + '%</b></div><div class="nb-bar"><i style="width:' + k.prob * 100 + '%"></i></div>' +
    '<div class="nb-row"><span>Casa (estimada)</span><span>' + Math.round(k.prob_casa * 100) + '%</span></div><div class="nb-bar c"><i style="width:' + k.prob_casa * 100 + '%"></i></div></div>' +
    '<div class="nb-kv"><div><b>' + k.proy + "</b>proyección</div><div><b>" + k.temp + "</b>media temp.</div><div><b>" + k.minima.toFixed(2) + "</b>cuota mínima</div></div>" +
    (showGame ? '<details class="nb-more"><summary>Ver motivos' + (k.mejor ? "" : " y comparar casas") + "</summary>" : "") + spark(k) +
    '<div class="nb-why">' + (k.a_favor.length ? '<h5>A favor</h5><ul class="f">' + k.a_favor.map(x => "<li>" + esc(x) + "</li>").join("") + "</ul>" : "") + (k.en_contra.length ? '<h5>En contra</h5><ul class="x">' + k.en_contra.map(x => "<li>" + esc(x) + "</li>").join("") + "</ul>" : "") + "</div>" +
    '<div class="nb-books">' + CASAS.map(c => '<label class="' + (b && b[0] === c ? "best" : "") + '">' + c + '<input type="number" step="0.01" min="1" inputmode="decimal" placeholder="—" data-c="' + c + '" value="' + esc(o[c] || "") + '" aria-label="Cuota ' + c + '"></label>').join("") + "</div>" +
    '<div class="nb-verdict">' + verdict(k, id) + "</div>" + (showGame ? "</details>" : "") + "</article>"; }
function prow(r) { const s = st, mu = r[4][s], id = "t|" + r[0] + "|" + s, sv = mem[id] || {}, line = sv.l !== undefined ? sv.l : Math.floor(mu) + 0.5, p = probs(mu, line, s), odd = parseFloat(sv.o);
  let val = ""; if (odd > 1) { const ev = p.over * odd + p.push - 1; val = '<span class="' + (ev > 0 ? "pos" : "neg") + '">' + (ev > 0 ? "+" : "") + (ev * 100).toFixed(1) + "%</span>"; }
  const L = ["Jugador", "Min", "Juega", "Proyección", "Rango 80%", "Línea", "Prob. más", "Justa más", "Justa menos", "Cuota casa", "Valor"];
  const td = (i, h, c) => '<td data-l="' + L[i] + '"' + (c ? ' class="' + c + '"' : "") + ">" + h + "</td>";
  return '<tr data-id="' + esc(id) + '">' + td(0, "<b>" + esc(r[0]) + "</b><small>" + esc(r[1]) + "</small>") + td(1, Math.round(r[2])) + td(2, r[3] + "%") + td(3, mu.toFixed(1), "big") + td(4, quant(mu, s, .1) + "–" + quant(mu, s, .9)) +
    td(5, '<input class="li" type="number" step="1" min="0.5" inputmode="decimal" aria-label="Línea" value="' + line + '">') + td(6, Math.round(p.over * 100) + "%") + td(7, (1 / p.over).toFixed(2)) + td(8, (1 / p.under).toFixed(2)) +
    td(9, '<input class="od" type="number" step="0.01" min="1" inputmode="decimal" aria-label="Cuota casa" placeholder="1.85" value="' + esc(sv.o || "") + '">') + td(10, val) + "</tr>"; }
function plansHTML() {
  const plan = (k, nombre, precio, items, cls) => '<div class="nb-plan ' + cls + '"><h4>' + nombre + (cls ? " <span>El definitivo</span>" : "") + '</h4><div><b class="p">' + esc(precio) + '</b> /mes</div><ul>' + items.map(x => "<li>" + x + "</li>").join("") + '</ul><button class="nb-btn ' + (cls ? "gold" : "ghost") + '" type="button" data-nbsub="' + k + '">' + (role === "pro" && k === "mvp" ? "Pasar a MVP" : "Suscribirme") + "</button></div>";
  return '<div class="nb-plans">' +
    (role === "pro" ? "" : plan("pro", "Pro", CFG.proLabel, ["Análisis de cada partido: forma, H2H y bajas", "Proyección de cada jugador en 8 estadísticas", "Cuota justa de cualquier línea", "Comparador de casas"], "")) +
    plan("mvp", "MVP", CFG.mvpLabel, ["Todo lo de Pro", "Los 3 mejores picks de la noche", "3 picks por partido, con motivos", "Cuota mínima y mejor casa"], "mvp") + "</div>" +
    '<p class="nb-mu" style="color:inherit;opacity:.8;margin:10px 0 0">Pago seguro con Stripe. Cancela cuando quieras. Son estimaciones estadísticas: no garantizan ganancias. Solo +18. ' +
    '¿Tienes un código? <button class="nb-link" type="button" data-nbcfg="1">Canjéalo en Ajustes</button></p>';
}

function pct(b) { return b && b.n ? Math.round(b.pct * 100) + "%" : "—"; }
function histHTML() {
  if (!HIST || !HIST.dias) return '<div class="nb-hist"><h4 class="nb-sec">📈 Resultados de los picks</h4><p class="nb-mu" style="margin:0">El histórico empieza con los picks de hoy: mañana verás aquí el primer resultado, acierte o falle.</p></div>';
  const cr = HIST.cuotas_reales || {}, u = HIST.ultimos && HIST.ultimos[0];
  const ic = r => r === "G" ? "✅" : r === "P" ? "❌" : "➖";
  const fila = e => '<li><span>' + ic(e.r) + "</span><b>" + (e.t ? "⭐ " : "") + esc(e.j) + "</b> " + esc(e.l === "MÁS" ? "más" : "menos") + " de " + e.ln + " " + esc(e.s.toLowerCase()) +
    '<span class="nb-mu"> · hizo ' + (e.v === null ? "no jugó" : e.v) + (e.c ? " · " + e.c.toFixed(2) + (e.casa ? " " + esc(e.casa) : "") : "") + "</span></li>";
  const dia = u ? (role === "mvp" || u.picks.length <= 3 ? u.picks : u.picks.filter(e => e.t)) : [];
  return '<div class="nb-hist"><h4 class="nb-sec">📈 Resultados de los picks <small>corregidos cada mañana con las estadísticas oficiales · desde el ' + esc(HIST.desde.split("-").reverse().join("/")) + "</small></h4>" +
    '<div class="nb-kv nb-hk"><div><b>' + pct(HIST.top3) + "</b>Top 3 · " + HIST.top3.g + "/" + HIST.top3.n + "</div><div><b>" + pct(HIST.todos) + "</b>todos · " + HIST.todos.g + "/" + HIST.todos.n + "</div>" +
    "<div><b>" + (cr.n ? (cr.roi > 0 ? "+" : "") + (cr.roi * 100).toFixed(1) + "%" : "—") + "</b>" + (cr.n ? "ROI con cuota real · " + cr.n : "ROI: sin cuotas aún") + "</div></div>" +
    (u ? '<details class="nb-more"><summary>' + esc(u.fecha.split("-").reverse().join("/")) + ": " + (role === "mvp" ? u.g + " de " + u.n + " picks" : "Top 3 " + u.top3.g + " de " + u.top3.n) + "</summary><ul class=\"nb-res\">" + dia.map(fila).join("") + "</ul></details>" : "") + "</div>";
}

/* ---------- Inicio ---------- */
function renderHome() {
  place();
  if (!role || !PRO) {
    const teaser = META ? META.partidos + " partidos analizados y " + META.picks + " picks · " + fechaLarga(META.fecha) : "Análisis y picks de cada partido de la NBA";
    box.innerHTML = '<div class="nb-card nb-promo"><div class="nb-head"><span class="nb-ball" aria-hidden="true">🏀</span><div><h3>NBA esta noche</h3><small>' + esc(teaser) + "</small></div>" +
      (loading ? '<span class="nb-badge">Cargando…</span>' : '<button class="nb-btn gold" type="button" data-nbplans="1" aria-expanded="' + plansOpen + '" style="margin-left:auto">' + (plansOpen ? "Cerrar" : "Ver planes") + "</button>") + "</div>" +
      (plansOpen ? plansHTML() : "") + '<p class="nb-msg" role="status">' + esc(msgHome) + "</p></div>" +
      (HIST ? '<div class="nb-card">' + histHTML() + "</div>" : "");
    return;
  }
  const isMvp = role === "mvp", p = PRO.partidos[sel];
  let h = '<div class="nb-card"><div class="nb-head"><span class="nb-ball" aria-hidden="true">🏀</span><div><h3>NBA esta noche</h3><small>' + esc(fechaLarga(PRO.fecha)) + " · " + PRO.partidos.length + " partidos · actualizado " + new Date(PRO.actualizado).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }) + '</small></div><span class="nb-badge ' + role + '">' + planName(role) + "</span></div>";
  if (!p) {
    if (isMvp) h += '<h4 class="nb-sec">⭐ Los 3 mejores picks de la noche <small>uno por partido, donde el modelo ve más ventaja</small></h4><div class="nb-picks">' + MVP.top3.map((k, i) => card(k, i, PRO.partidos.find(x => x.id === k.partido), true)).join("") + "</div>";
    h += '<h4 class="nb-sec">Partidos <small>toca uno para ver el enfrentamiento' + (isMvp ? ", sus picks" : "") + " y las proyecciones</small></h4>" + '<div class="nb-tiles">' + PRO.partidos.map(tile).join("") + "</div>";
    if (!isMvp) h += '<div class="nb-lock" style="margin-top:12px"><span aria-hidden="true">🔒</span><div><b>Los picks recomendados están en MVP.</b> Con Pro tienes el análisis y las proyecciones de cada partido. <button class="nb-link" type="button" data-nbsub="mvp">Pasar a MVP</button></div></div>';
    h += histHTML();
  } else {
    const hh = p.h2h.length ? "Esta temporada: " + p.h2h.map(x => x.fecha + " " + (x.local ? p.local + " " + x.pts_local + "–" + x.pts_visit + " " + p.visitante : p.visitante + " " + x.pts_visit + "–" + x.pts_local + " " + p.local)).join(" · ") : "Primer enfrentamiento de la temporada";
    h += '<p style="margin:12px 0"><button class="nb-btn ghost" type="button" data-nbback="1">← Todos los partidos</button></p>' +
      '<div class="nb-match">' + side(p[p.visitante], false) + side(p[p.local], true) + '<div class="nb-h2h">' + esc(hh) + "</div></div>";
    if (isMvp) { const ks = MVP.partidos[p.id] || []; h += '<h4 class="nb-sec">⭐ Picks del partido</h4>' + (ks.length ? '<div class="nb-picks">' + ks.map((k, i) => card(k, i, p, false)).join("") + "</div>" : '<p class="nb-mu">Hoy el modelo no ve ventaja clara en este partido. No apostar también es una decisión.</p>'); }
    else h += '<div class="nb-lock"><span aria-hidden="true">🔒</span><div><b>Los 3 picks de este partido están en MVP.</b> Con Pro tienes todo lo de abajo. <button class="nb-link" type="button" data-nbsub="mvp">Pasar a MVP</button></div></div>';
    h += '<h4 class="nb-sec">📊 Proyecciones de los jugadores <small>escribe la línea y la cuota de tu casa: si supera la justa, hay valor</small></h4>' +
      '<div class="nb-chips" role="group" aria-label="Estadística">' + PRO.stats.map((s, i) => '<button type="button" data-nbs="' + i + '" aria-pressed="' + (i === st) + '">' + esc(s[1]) + "</button>").join("") + "</div>" +
      '<div class="nb-tw"><table class="nb-pt nb-stack"><thead><tr><th>Jugador</th><th>Min</th><th>Juega</th><th>Proyección</th><th>Rango 80%</th><th>Línea</th><th>Prob. más</th><th>Justa más</th><th>Justa menos</th><th>Cuota casa</th><th>Valor</th></tr></thead><tbody>' + p.jugadores.map(prow).join("") + "</tbody></table></div>";
  }
  h += '<p class="nb-mu" style="margin:12px 0 0">Estimaciones estadísticas con ' + PRO.n_partidos_temporada + " partidos de la temporada y el parte de lesiones del día. No garantizan ganancias.</p></div>";
  box.innerHTML = h;
}

/* ---------- Ajustes ---------- */
function renderCfg() {
  const b = $("nbaCfgBody");
  let h = '<div class="nb-acct">';
  if (!user) h += '<p class="tl-note" style="margin:0">Entra con tu cuenta de Google para ver tu plan o canjear un código.</p><p style="margin:0"><button class="nb-btn" type="button" data-nblogin="1">Entrar con Google</button></p>';
  else {
    let txt = "<b>Tu plan:</b> " + planName(role);
    if (role && !stripeRole && grant) txt += " (código " + esc(grant.codigo) + (grant.dias ? ", hasta el " + grantHasta(grant) : ", para siempre") + ")";
    h += '<p style="margin:0">' + txt + "</p>";
    if (role !== "mvp") h += '<form class="nb-code" id="nbCodeForm"><label for="nbCodeIn" style="font-size:13px;color:var(--mu)">¿Tienes un código?</label><input id="nbCodeIn" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="TU-CODIGO" maxlength="40"><button class="nb-btn" type="submit">Canjear</button></form>';
    h += '<p style="margin:0;display:flex;gap:8px;flex-wrap:wrap">' + (stripeRole ? '<button class="nb-btn ghost" type="button" data-nbportal="1">Gestionar suscripción</button>' : "") +
      (role === "mvp" ? "" : '<button class="nb-btn gold" type="button" data-nbshow="1">' + (role ? "Pasar a MVP" : "Ver planes") + "</button>") + "</p>";
  }
  h += '<p class="nb-msg" role="status">' + esc(msgCfg) + "</p></div>";
  b.innerHTML = h;
}
function renderAll() { renderHome(); renderCfg(); }

/* ---------- datos y plan ---------- */
async function fs() { if (!Fs) Fs = await import(FB_V + "firebase-firestore.js"); return Fs; }
async function loadMeta() {
  try { const F = await fs(); if (!APP.fbDb) return;
    const m = await F.getDoc(F.doc(APP.fbDb, "premium_meta", "ultimo")); META = m.exists() ? m.data() : null;
    const h = await F.getDoc(F.doc(APP.fbDb, "historial", "resumen")); HIST = h.exists() ? h.data() : null;
  } catch (e) {} }
async function refreshRole(force) {
  if (!user) { role = stripeRole = ""; grant = null; return; }
  try { stripeRole = ((await user.getIdTokenResult(!!force)).claims.stripeRole || "").toLowerCase(); } catch (e) { stripeRole = ""; }
  try { const F = await fs(); const g = await F.getDoc(F.doc(APP.fbDb, "grants", user.uid)); grant = g.exists() ? g.data() : null; } catch (e) { grant = null; }
  const gp = grantVigente(grant);
  role = stripeRole === "mvp" || gp === "mvp" ? "mvp" : (stripeRole || gp);
}
async function loadData() {
  if (!role) { PRO = MVP = null; return; }
  try {
    const F = await fs(), db = APP.fbDb;
    if (!META) await loadMeta();
    PRO = JSON.parse((await F.getDoc(F.doc(db, "premium", META.fecha))).data().data);
    MVP = role === "mvp" ? JSON.parse((await F.getDoc(F.doc(db, "picks", META.fecha))).data().data) : null;
    loadMem();
  } catch (err) { console.error(err); PRO = MVP = null; msgHome = "No se han podido cargar los datos de hoy. Prueba a recargar en unos minutos."; }
}
window.nbaAuth = async u => {
  user = u; loading = true; renderAll();
  await loadMeta(); await refreshRole(false);
  if (u && !role && new URLSearchParams(location.search).get("pago") === "ok") {
    msgHome = "Pago recibido. Activando tu plan…"; loading = false; renderAll();
    for (let i = 0; i < 15 && !role; i++) { await new Promise(r => setTimeout(r, 2000)); await refreshRole(true); }
    msgHome = role ? "" : "Tu plan aún no aparece. Recarga la página en un minuto.";
  }
  await loadData(); loading = false; renderAll();
};

/* ---------- acciones ---------- */
async function subscribe(plan) {
  if (!user) { msgHome = msgCfg = "Primero entra con tu cuenta de Google."; renderAll(); await APP.login(); return; }
  if (stripeRole) return portal();
  const price = plan === "mvp" ? CFG.mvpPrice : CFG.proPrice;
  if (!price) { msgHome = "Los pagos aún no están activos. Si tienes un código, canjéalo en Ajustes."; plansOpen = true; renderHome(); return; }
  msgHome = "Preparando el pago seguro…"; renderHome();
  try {
    const F = await fs();
    const ref = await F.addDoc(F.collection(APP.fbDb, "customers", user.uid, "checkout_sessions"), {
      price, success_url: location.origin + location.pathname + "?pago=ok", cancel_url: location.origin + location.pathname, allow_promotion_codes: true });
    const off = F.onSnapshot(ref, s => { const d = s.data() || {}; if (d.error) { off(); msgHome = "Error en el pago: " + d.error.message; renderHome(); } if (d.url) { off(); location.assign(d.url); } });
  } catch (err) { console.error(err); msgHome = "No se pudo iniciar el pago."; renderHome(); }
}
async function portal() {
  msgCfg = "Abriendo tu suscripción…"; renderCfg();
  try {
    const Fn = await import(FB_V + "firebase-functions.js");
    const fn = Fn.httpsCallable(Fn.getFunctions(APP.fbAuth.app, CFG.functionsRegion), "ext-firestore-stripe-payments-createPortalLink");
    const { data } = await fn({ returnUrl: location.origin + location.pathname });
    location.assign(data.url);
  } catch (err) { console.error(err); msgCfg = "No se pudo abrir la gestión de la suscripción."; renderCfg(); }
}
async function redeem(e) {
  e.preventDefault();
  const code = $("nbCodeIn").value.trim().toUpperCase().replace(/\s+/g, "");
  const say = t => { msgCfg = t; renderCfg(); };
  if (!code) return;
  if (!/^[A-Z0-9_-]{3,40}$/.test(code)) return say("Ese código no es válido.");
  say("Comprobando el código…");
  try {
    const F = await fs(), db = APP.fbDb, ref = F.doc(db, "codigos", code), snap = await F.getDoc(ref);
    if (!snap.exists()) return say("Ese código no existe.");
    const c = snap.data();
    if (!c.activo) return say("Ese código ya no está activo.");
    if (c.usados >= c.usos_max) return say("Ese código ya se ha usado todas las veces permitidas.");
    if (c.caduca && c.caduca.toDate() < new Date()) return say("Ese código ha caducado.");
    if (c.plan === "pro" && role === "mvp") return say("Ya tienes MVP, que incluye todo lo de Pro.");
    const b = F.writeBatch(db);
    b.set(F.doc(db, "grants", user.uid), { plan: c.plan, codigo: code, dias: c.dias, desde: F.serverTimestamp() });
    b.update(ref, { usados: F.increment(1) });
    await b.commit();
    await refreshRole(false); await loadData();
    msgCfg = "¡Código canjeado! Ya tienes " + planName(c.plan) + (c.dias ? " durante " + c.dias + " días." : " para siempre.") + " Lo tienes en Inicio.";
    msgHome = ""; renderAll();
  } catch (err) { console.error(err); say("No se pudo canjear el código. Comprueba que está bien escrito."); }
}
function goGame(id) { sel = PRO ? PRO.partidos.findIndex(p => p.id === id) : -1; renderHome(); box.scrollIntoView({ block: "start", behavior: "smooth" }); }

box.addEventListener("click", e => {
  const t = e.target.closest("[data-nbi],[data-nbgo],[data-nbs],[data-nbsub],[data-nbplans],[data-nbback],[data-nbcfg]");
  if (!t) return;
  const d = t.dataset;
  if (d.nbplans) { plansOpen = !plansOpen; renderHome(); }
  else if (d.nbi !== undefined) goGame(PRO.partidos[+d.nbi].id);
  else if (d.nbgo) goGame(d.nbgo);
  else if (d.nbback) goGame("");
  else if (d.nbs !== undefined) { st = +d.nbs; renderHome(); }
  else if (d.nbsub) subscribe(d.nbsub);
  else if (d.nbcfg) { APP.showTab("cfg"); cfg.open = true; cfg.scrollIntoView({ block: "start" }); }
});
box.addEventListener("input", e => {
  const inp = e.target, art = inp.closest(".nb-pick");
  if (!art || !inp.dataset.c) return;
  const id = art.dataset.id; (mem[id] = mem[id] || {})[inp.dataset.c] = inp.value; saveMem();
  const k = (MVP.partidos[art.dataset.gid] || []).find(x => x.pid + "|" + x.statk === id) || MVP.top3.find(x => x.pid + "|" + x.statk === id);
  art.querySelector(".nb-verdict").innerHTML = verdict(k, id);
  const b = bestBook(id); for (const lb of art.querySelectorAll(".nb-books label")) lb.classList.toggle("best", !!b && lb.textContent.startsWith(b[0]));
});
let redraw = false;
box.addEventListener("change", e => {
  const tr = e.target.closest("tr[data-id]"); if (!tr || redraw) return;
  const id = tr.dataset.id; mem[id] = mem[id] || {};
  if (e.target.classList.contains("li")) { const v = parseFloat(e.target.value); if (v >= 0) mem[id].l = v; } else mem[id].o = e.target.value;
  saveMem(); const r = PRO.partidos[sel].jugadores.find(x => "t|" + x[0] + "|" + st === id);
  if (r) { redraw = true; const tb = document.createElement("tbody"); tb.innerHTML = prow(r); tr.replaceWith(tb.firstChild); redraw = false; }
});
cfg.addEventListener("click", e => {
  const t = e.target.closest("[data-nblogin],[data-nbportal],[data-nbshow]"); if (!t) return;
  if (t.dataset.nblogin) APP.login();
  else if (t.dataset.nbportal) portal();
  else if (t.dataset.nbshow) { plansOpen = true; if (APP.S.started) APP.showTab("home"); renderHome(); box.scrollIntoView({ block: "start" }); }
});
cfg.addEventListener("submit", e => { if (e.target.id === "nbCodeForm") redeem(e); });
$("nbaSideBtn")?.addEventListener("click", () => { if (APP.S.started) APP.showTab("home"); place(); box.scrollIntoView({ block: "start", behavior: "smooth" }); });

renderAll();
if (APP.user) window.nbaAuth(APP.user);   // por si el login llegó antes de cargar este archivo
else if (APP.fbDb) loadMeta().then(renderHome);
