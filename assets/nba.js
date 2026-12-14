/* RiskTracker · NBA Premium — "una app dentro de la app"
   - Apartado propio (pestaña "NBA"): Picks · Partidos · Resultados.
   - Inicio: solo un acceso (tarjeta "NBA esta noche"). Sin empezar el bank, la tarjeta va en la bienvenida.
   - Ajustes: plan, código y suscripción.
   - "Apuntar en mi bank": rellena el formulario de Apostar (baloncesto · NBA · equipos · pick · cuota).
   - Plan = el mejor entre Stripe (custom claim stripeRole) y un código vigente (grants/{uid}).
   Se comunica con app.html a través de window.RT_APP, window.nbaAuth y window.nbaRender. */
const APP = window.RT_APP;
const FB_V = "https://www.gstatic.com/firebasejs/11.6.0/";
const CFG = Object.assign({ proPrice: "", mvpPrice: "", proLabel: "4,99 €", mvpLabel: "9,99 €", functionsRegion: "europe-west1" },
  (window.RT_CONFIG || {}).premium || {});
const MESES = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
const DIAS = ["domingo","lunes","martes","miércoles","jueves","viernes","sábado"];
const NOMBRE = { ATL: "Atlanta Hawks", BOS: "Boston Celtics", BKN: "Brooklyn Nets", CHA: "Charlotte Hornets", CHI: "Chicago Bulls",
  CLE: "Cleveland Cavaliers", DAL: "Dallas Mavericks", DEN: "Denver Nuggets", DET: "Detroit Pistons", GSW: "Golden State Warriors",
  HOU: "Houston Rockets", IND: "Indiana Pacers", LAC: "Los Angeles Clippers", LAL: "Los Angeles Lakers", MEM: "Memphis Grizzlies",
  MIA: "Miami Heat", MIL: "Milwaukee Bucks", MIN: "Minnesota Timberwolves", NOP: "New Orleans Pelicans", NYK: "New York Knicks",
  OKC: "Oklahoma City Thunder", ORL: "Orlando Magic", PHI: "Philadelphia 76ers", PHX: "Phoenix Suns", POR: "Portland Trail Blazers",
  SAC: "Sacramento Kings", SAS: "San Antonio Spurs", TOR: "Toronto Raptors", UTA: "Utah Jazz", WAS: "Washington Wizards" };
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

let Fs = null, user = null, role = "", stripeRole = "", grant = null, PRO = null, MVP = null, META = null, HIST = null;
let view = "", sel = -1, st = 0, mem = {}, loading = false, msg = "", msgCfg = "", promoPlans = false;
let slip = [], slipOpen = false, q = "", pSel = "", pStat = 0;

/* ---------- contenedores ---------- */
const promo = document.createElement("section");
promo.id = "nbaPromo"; promo.setAttribute("aria-label", "NBA Premium");
const appEl = $("nbaApp");
const cfg = document.createElement("details");
cfg.className = "acc"; cfg.id = "nbaCfg"; cfg.open = true;
cfg.innerHTML = '<summary>🏀 NBA Premium</summary><div class="acc-body" id="nbaCfgBody"></div>';
$("t-cfg").prepend(cfg);

function place() {
  const started = !!(APP.S && APP.S.started);
  const target = started ? $("t-home") : $("welcomeView");
  if (started) { if (promo.parentNode !== target || target.firstChild !== promo) target.prepend(promo); }
  else if (promo.parentNode !== target) target.append(promo);
}
window.nbaRender = () => { place(); if (APP.tab === "nba") renderApp(); };

/* ---------- utilidades ---------- */
const fechaLarga = f => { const [y, m, d] = f.split("-").map(Number), dt = new Date(y, m - 1, d); return DIAS[dt.getDay()] + " " + d + " de " + MESES[m - 1]; };
const fechaCorta = f => f.split("-").reverse().slice(0, 2).join("/");
const ini = n => n.split(" ").filter(w => /^[A-ZÁÉÍÓÚ]/.test(w)).slice(0, 2).map(w => w[0]).join("");
const planName = r => r === "mvp" ? "MVP" : r === "pro" ? "Pro" : "Sin plan";
const pct = b => b && b.n ? Math.round(b.pct * 100) + "%" : "—";
function loadMem() { try { mem = JSON.parse(localStorage.getItem("rt-nba-" + (PRO?.fecha || "")) || "{}"); } catch (e) { mem = {}; } }
function saveMem() { try { localStorage.setItem("rt-nba-" + PRO.fecha, JSON.stringify(mem)); } catch (e) {} }
function pmfs(mu, phi, k) { const n = Math.max(mu, .1) / (phi - 1), p = 1 / phi; let f = Math.exp(n * Math.log(p)); const a = [f]; for (let x = 0; x < k; x++) { f = f * (x + n) / (x + 1) * (1 - p); a.push(f); } return a; }
function probs(mu, line, s) { const [, , phi, ca, cb] = PRO.stats[s]; const k = Math.floor(line), pm = pmfs(mu, phi, k + 1); let cdf = 0; for (let i = 0; i <= k; i++) cdf += pm[i];
  const raw = Math.min(Math.max(1 - cdf, 1e-4), 1 - 1e-4), push = Math.abs(line - Math.round(line)) < 1e-9 ? pm[Math.round(line)] : 0;
  const over = 1 / (1 + Math.exp(-(ca + cb * Math.log(raw / (1 - raw))))) * (1 - push); return { over, push, under: 1 - over - push }; }
function quant(mu, s, q) { const pm = pmfs(mu, PRO.stats[s][2], 200); let c = 0; for (let i = 0; i < pm.length; i++) { c += pm[i]; if (c >= q) return i; } return 200; }
function grantVigente(g) { if (!g || !g.plan) return ""; if (!g.dias) return g.plan; return Date.now() < g.desde.toDate().getTime() + g.dias * 864e5 ? g.plan : ""; }
function grantHasta(g) { return g && g.dias ? new Date(g.desde.toDate().getTime() + g.dias * 864e5).toLocaleDateString("es-ES") : ""; }
const gameOf = id => PRO.partidos.find(x => x.id === id);
const allPicks = () => MVP ? PRO.partidos.flatMap(p => (MVP.partidos[p.id] || []).map(k => ({ k, p }))) : [];
const findPick = key => { const [gid, pid, sk] = key.split("|"); const ks = (MVP?.partidos[gid] || []); return { k: ks.find(x => String(x.pid) === pid && x.statk === sk), p: gameOf(gid) }; };
const pickKey = (k, p) => p.id + "|" + k.pid + "|" + k.statk;
const statTxt = s => ({ "Puntos": "puntos", "Rebotes": "rebotes", "Asistencias": "asistencias", "Triples": "triples", "P+R+A": "puntos + rebotes + asistencias", "P+R": "puntos + rebotes", "P+A": "puntos + asistencias", "R+A": "rebotes + asistencias" }[s] || s.toLowerCase());

const norm = x => String(x).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const ladoTxt = l => l === "MÁS" ? "Más" : "Menos";
const legTxt = l => l.j + " · " + ladoTxt(l.lado) + " de " + l.linea + " " + statTxt(l.st);
const allPlayers = () => PRO ? PRO.partidos.flatMap(p => p.jugadores.map(r => ({ p, r }))) : [];
const plKey = (p, r) => p.id + "|" + r[0];
const findPl = key => { const i = key.indexOf("|"), gid = key.slice(0, i), name = key.slice(i + 1), p = gameOf(gid); return p ? { p, r: p.jugadores.find(r => r[0] === name) } : {}; };
const pickOf = (gid, name, sk) => (MVP?.partidos[gid] || []).find(k => k.jugador === name && k.statk === sk);
const FIAB_BAJA = { ast: 1, pa: 1 };

/* ---------- combinada ---------- */
function loadSlip() { try { slip = JSON.parse(localStorage.getItem("rt-nba-slip-" + PRO.fecha) || "[]"); } catch (e) { slip = []; } }
function saveSlip() { try { localStorage.setItem("rt-nba-slip-" + PRO.fecha, JSON.stringify(slip)); } catch (e) {} }
const legId = (gid, j, sk, lado) => gid + "|" + j + "|" + sk + "|" + lado;
const legOn = (id, linea) => slip.some(l => l.id === id && (linea === undefined || l.linea === linea));
function toggleLeg(leg) {
  const i = slip.findIndex(l => l.id === leg.id);
  if (i >= 0 && slip[i].linea === leg.linea) slip.splice(i, 1);
  else {
    slip = slip.filter(l => !(l.gid === leg.gid && l.j === leg.j && l.sk === leg.sk));   // una sola línea por jugador y estadística
    if (slip.length >= 10) { msg = "Máximo 10 selecciones por combinada."; renderApp(); return; }
    slip.push(leg); if (slip.length === 1) slipOpen = false;
  }
  msg = ""; saveSlip(); renderApp();
}
function legFromPick(k, p) { const best = cuotasLinea(k)[0];
  return { id: legId(p.id, k.jugador, k.statk, k.lado), gid: p.id, j: k.jugador, eq: k.equipo, sk: k.statk, st: k.stat, lado: k.lado, linea: k.linea, p: k.prob, o: best ? best.cuota.toFixed(2) : "", casa: best ? best.casa : "" }; }
function legFromSearch(key, s, lado) { const { p, r } = findPl(key.split("|").slice(0, 2).join("|")); if (!r) return null;
  const sk = PRO.stats[s][0], line = lineOf(p, r, s), pr = probs(r[4][s], line, s);
  return { id: legId(p.id, r[0], sk, lado), gid: p.id, j: r[0], eq: r[1], sk, st: PRO.stats[s][1], lado, linea: line, p: lado === "MÁS" ? pr.over : pr.under, o: "", casa: "" }; }
function slipCalc() {
  const pM = slip.reduce((a, l) => a * l.p, 1), all = slip.length > 0 && slip.every(l => parseFloat(l.o) > 1);
  const oT = all ? slip.reduce((a, l) => a * parseFloat(l.o), 1) : 0;
  const pA = all ? slip.reduce((a, l) => a * (0.5 * l.p + 0.5 / (parseFloat(l.o) * 1.05)), 1) : 0;
  return { pM, all, oT, pA, ev: all ? pA * oT - 1 : 0 }; }
function slipWarn() {
  const w = [], cnt = f => slip.reduce((m, l) => (m[f(l)] = (m[f(l)] || 0) + 1, m), {});
  if (Object.values(cnt(l => l.gid + l.j)).some(n => n > 1)) w.push("Hay varias selecciones del <b>mismo jugador</b>: van muy ligadas entre sí, así que la probabilidad real no es la multiplicación.");
  else if (Object.values(cnt(l => l.gid)).some(n => n > 1)) w.push("Hay selecciones del <b>mismo partido</b>: pueden estar algo ligadas (ritmo, prórroga, paliza).");
  if (slip.length > 4) w.push("Con más de 4 selecciones la probabilidad cae mucho: cada pata extra multiplica el riesgo.");
  return w; }
const pcol = p => p >= .6 ? "var(--nx-g)" : p >= .5 ? "var(--nx-gold)" : "var(--nx-r)";
function slipBar() { const c = slipCalc();
  return '<span class="n">' + slip.length + '</span><b>Combinada</b><span class="m">prob. <em style="color:' + pcol(c.pM) + '">' + (c.pM * 100).toFixed(c.pM < .1 ? 1 : 0) + "%</em></span><span class=\"m\">justa <em>" + (1 / c.pM).toFixed(2) + "</em></span>" +
    (c.all ? '<span class="m">tu cuota <em>' + c.oT.toFixed(2) + "</em></span>" : "") + '<i aria-hidden="true">' + (slipOpen ? "▼" : "▲") + "</i>"; }
function slipSum() { const c = slipCalc();
  return '<div class="nx-ssum"><div><b style="color:' + pcol(c.pM) + '">' + (c.pM * 100).toFixed(1) + "%</b>prob. del modelo</div><div><b>" + (1 / c.pM).toFixed(2) + "</b>cuota justa</div><div><b>" + (c.all ? c.oT.toFixed(2) : "—") + "</b>tu cuota total</div>" +
    "<div><b class=\"" + (c.all ? (c.ev > 0 ? "pos" : "neg") : "") + '">' + (c.all ? (c.ev > 0 ? "+" : "") + (c.ev * 100).toFixed(1) + "%" : "—") + "</b>valor (ajustado)</div></div>" +
    (c.all ? "" : '<p class="nx-fine" style="margin:8px 0 0">Pon la cuota de tu casa en cada selección y calculo la cuota total y si tiene valor.</p>'); }
function slipHTML() {
  if (!slip.length || !PRO) return "";
  let h = '<div class="nx-slip' + (slipOpen ? " open" : "") + '"><button type="button" class="nx-slip-bar" data-nxslip="1" aria-expanded="' + slipOpen + '">' + slipBar() + "</button>";
  if (slipOpen) {
    h += '<div class="nx-slip-p"><ul class="nx-legs">' + slip.map((l, i) => { const p = gameOf(l.gid), t = p ? p[l.eq] : null;
      return '<li class="nx-leg" style="--c1:' + esc(t ? t.c1 : "#334155") + '"><div class="nx-av" aria-hidden="true">' + esc(ini(l.j)) + "</div><div class=\"t\"><b>" + esc(l.j) + "</b> · " + ladoTxt(l.lado).toLowerCase() + " de " + l.linea + " " + esc(statTxt(l.st)) +
        "<small>" + (p ? esc(p.visitante + " @ " + p.local) : "") + ' · prob. <b style="color:' + pcol(l.p) + '">' + Math.round(l.p * 100) + "%</b> · justa " + (1 / l.p).toFixed(2) + (l.casa ? " · " + esc(l.casa) : "") + "</small></div>" +
        '<input class="nx-lo" data-li="' + i + '" type="number" min="1.01" step="0.01" inputmode="decimal" placeholder="Cuota" aria-label="Cuota de ' + esc(l.j) + '" value="' + esc(l.o) + '"><button type="button" class="nx-x" data-nxrm="' + i + '" aria-label="Quitar">✕</button></li>'; }).join("") + "</ul>" +
      '<div id="nxSlipSum">' + slipSum() + "</div>" + slipWarn().map(w => '<p class="nx-warn">⚠️ ' + w + "</p>").join("") +
      '<div class="nx-acts" style="margin-top:12px"><button class="nx-btn" type="button" data-nxcombi="1">🎲 Apuntar combinada en mi bank</button><button class="nx-btn ghost sm" type="button" data-nxclear="1">Vaciar</button></div>' +
      '<p class="nx-fine" style="margin:10px 0 0">Cada selección se calcula por separado y se multiplican. Si un jugador no juega, la casa suele anular esa selección.</p></div>';
  }
  return h + "</div>"; }

/* ---------- buscador de jugadores ---------- */
function lineOf(p, r, s) { const id = "l|" + plKey(p, r) + "|" + s; if (mem[id] !== undefined) return mem[id];
  const k = pickOf(p.id, r[0], PRO.stats[s][0]); return k ? k.linea : Math.floor(r[4][s]) + 0.5; }
function searchList() {
  const ps = allPlayers(), qq = norm(q.trim());
  const item = ({ p, r }) => { const t = p[r[1]], riv = r[1] === p.local ? "vs " + p.visitante : "@ " + p.local;
    return '<button type="button" class="nx-pl" data-nxpl="' + esc(plKey(p, r)) + '" style="--c1:' + esc(t.c1) + ";--c2:" + esc(t.c2) + '"><span class="nx-av" aria-hidden="true">' + esc(ini(r[0])) + "</span><span><b>" + esc(r[0]) + "</b><small>" + esc(r[1] + " " + riv + " · " + Math.round(r[2]) + " min · " + r[4][0].toFixed(1) + " pts") + "</small></span></button>"; };
  if (qq.length < 2) { const top = ps.slice().sort((a, b) => b.r[4][4] - a.r[4][4]).slice(0, 12);
    return '<p class="nx-cap" style="margin:4px 0 8px">Los más destacados esta noche</p><div class="nx-pls">' + top.map(item).join("") + "</div>"; }
  const m = ps.filter(({ p, r }) => norm(r[0]).includes(qq) || norm(r[1]) === qq || norm(p[r[1]].nombre).includes(qq)).slice(0, 18);
  return m.length ? '<div class="nx-pls">' + m.map(item).join("") + "</div>" : '<p class="nx-mu">Nadie con ese nombre juega esta noche (o no entra en la rotación).</p>'; }
function ringBig(p, lbl) { const r = 48, c = 2 * Math.PI * r;
  return '<div class="nx-ring big" role="img" aria-label="' + lbl + " " + Math.round(p * 100) + '%"><svg width="116" height="116" viewBox="0 0 116 116"><circle cx="58" cy="58" r="' + r + '" stroke="rgba(255,255,255,.09)" stroke-width="10" fill="none"/><circle cx="58" cy="58" r="' + r + '" stroke="' + pcol(p) + '" stroke-width="10" fill="none" stroke-linecap="round" stroke-dasharray="' + (c * p).toFixed(1) + " " + c.toFixed(1) + '"/></svg><b>' + Math.round(p * 100) + "%</b></div>"; }
function sidesHTML(p, r, s) {
  const [sk, nombre] = PRO.stats[s], line = lineOf(p, r, s), pr = probs(r[4][s], line, s), key = plKey(p, r) + "|" + s;
  const card = lado => { const pp = lado === "MÁS" ? pr.over : pr.under, on = legOn(legId(p.id, r[0], sk, lado), line);
    return '<div class="nx-side-c' + (on ? " on" : "") + (pp >= .5 ? " fav" : "") + '">' + ringBig(pp, ladoTxt(lado)) + '<div class="tx"><span>' + ladoTxt(lado).toUpperCase() + " DE</span><strong>" + line + "</strong><em>" + esc(nombre.toLowerCase()) + "</em><small>cuota justa <b>" + (1 / Math.max(pp, .01)).toFixed(2) + "</b></small></div>" +
      '<button type="button" class="nx-btn ' + (on ? "" : "ghost ") + 'sm" data-nxadd="' + esc(key + "|" + lado) + '" aria-pressed="' + on + '">' + (on ? "✓ En combinada" : "🎲 Añadir a combinada") + "</button></div>"; };
  return card("MÁS") + card("MENOS"); }
function distHTML(p, r, s) {
  const mu = r[4][s], line = lineOf(p, r, s), lo = quant(mu, s, .02), hi = Math.max(quant(mu, s, .98), Math.ceil(line) + 1), pm = pmfs(mu, PRO.stats[s][2], hi);
  const xs = []; for (let x = lo; x <= hi; x++) xs.push(x); const step = xs.length > 34 ? Math.ceil(xs.length / 34) : 1;
  const bins = []; for (let i = 0; i < xs.length; i += step) { const g = xs.slice(i, i + step); bins.push({ a: g[0], b: g[g.length - 1], v: g.reduce((t, x) => t + pm[x], 0) }); }
  const mx = Math.max(...bins.map(x => x.v));
  return '<p class="nx-cap" style="margin:0 0 8px">Cómo de probable es cada resultado · <span style="color:var(--nx-g)">■</span> supera la línea ' + line + '</p><div class="nx-dist" role="img" aria-label="Distribución de la proyección">' +
    bins.map(x => '<div title="' + (x.a === x.b ? x.a : x.a + "–" + x.b) + ": " + (x.v * 100).toFixed(1) + '%"><u style="height:' + Math.max(x.v / mx * 100, 2) + "%;background:" + (x.a > line ? "var(--nx-g)" : "rgba(255,255,255,.16)") + '"></u><span>' + (x.a % (step > 1 ? step * 2 : (xs.length > 18 ? 2 : 1)) === 0 || x === bins[0] ? x.a : "") + "</span></div>").join("") + "</div>"; }
function allStHTML(p, r) {
  return PRO.stats.map((st_, s) => { const line = lineOf(p, r, s), pr = probs(r[4][s], line, s), on = s === pStat;
    return '<button type="button" class="nx-st' + (on ? " on" : "") + '" data-nxps="' + s + '" aria-pressed="' + on + '"><b>' + esc(st_[1]) + "</b><span>proy. " + r[4][s].toFixed(1) + " · línea " + line + '</span><i style="color:' + pcol(pr.over) + '">Más ' + Math.round(pr.over * 100) + '%</i><i style="color:' + pcol(pr.under) + '">Menos ' + Math.round(pr.under * 100) + "%</i></button>"; }).join(""); }
function playerHTML() {
  const { p, r } = findPl(pSel); if (!r) return "";
  const t = p[r[1]], rv = r[1] === p.local ? p.visitante : p.local, home = r[1] === p.local, s = pStat, [sk, nombre] = PRO.stats[s], mu = r[4][s], k = MVP ? pickOf(p.id, r[0], sk) : null;
  let h = '<div class="nx-plh big" style="--c1:' + esc(t.c1) + ";--c2:" + esc(t.c2) + '"><div class="nx-av" aria-hidden="true">' + esc(ini(r[0])) + "</div><div><h3>" + esc(r[0]) + "</h3><p>" + esc(t.nombre) + " · " + (home ? "en casa contra " : "fuera contra ") + esc(p[rv].nombre) + "</p></div>" +
    '<div class="nx-plf"><div><b>' + Math.round(r[2]) + "</b>min previstos</div><div><b>" + r[3] + "%</b>que juegue</div><div><b>" + r[4][0].toFixed(1) + "</b>puntos</div><div><b>" + r[4][1].toFixed(1) + "</b>rebotes</div><div><b>" + r[4][2].toFixed(1) + "</b>asistencias</div></div></div>";
  h += '<div class="nx-chips nx-chips-big" role="group" aria-label="Estadística">' + PRO.stats.map((x, i) => '<button type="button" data-nxps="' + i + '" aria-pressed="' + (i === s) + '">' + esc(x[1]) + "</button>").join("") + "</div>";
  h += '<div class="nx-big"><div class="nx-big-top"><div class="nx-proj"><span>Proyección de ' + esc(nombre.toLowerCase()) + "</span><b>" + mu.toFixed(1) + "</b><small>8 de cada 10 noches, entre " + quant(mu, s, .1) + " y " + quant(mu, s, .9) + "</small>" +
    (k ? '<span class="nx-tag gold">⭐ Pick del modelo: ' + ladoTxt(k.lado).toLowerCase() + " de " + k.linea + "</span>" : "") + (FIAB_BAJA[sk] ? '<span class="nx-tag">el modelo falla más en esta estadística</span>' : "") + "</div>" +
    '<div class="nx-lnbox"><label for="nxLiBig">Línea de tu casa</label><div class="nx-step"><button type="button" data-nxstep="-1" aria-label="Bajar línea">−</button><input id="nxLiBig" class="nx-li" type="number" step="1" min="0.5" inputmode="decimal" value="' + lineOf(p, r, s) + '"><button type="button" data-nxstep="1" aria-label="Subir línea">+</button></div><small>Pon la línea que ves en tu casa de apuestas</small></div></div>' +
    '<div class="nx-sides" id="nxSides">' + sidesHTML(p, r, s) + '</div><div id="nxDistBox">' + distHTML(p, r, s) + "</div>" + (k ? spark(k) : "") + "</div>";
  h += '<div class="nx-sec" style="margin-top:22px"><h3>Todas sus estadísticas</h3><small>toca una para verla en grande</small></div><div class="nx-sts" id="nxAllSt">' + allStHTML(p, r) + "</div>";
  return h; }

/* ---------- piezas ---------- */
const COURT = '<svg class="nx-court" viewBox="0 0 420 300" fill="none" stroke="#fff" stroke-width="3" aria-hidden="true"><rect x="10" y="10" width="400" height="280" rx="6"/><line x1="210" y1="10" x2="210" y2="290"/><circle cx="210" cy="150" r="46"/><path d="M10 60h80v180H10M410 60h-80v180h80"/><path d="M90 104a46 46 0 0 1 0 92M330 104a46 46 0 0 0 0 92"/><path d="M10 34c170 0 170 232 0 232M410 34c-170 0 -170 232 0 232"/></svg>';
function ring(p) { const r = 36, c = 2 * Math.PI * r, col = p >= .62 ? "var(--nx-g)" : p >= .56 ? "var(--nx-gold)" : "var(--nx-or2)";
  return '<div class="nx-ring" role="img" aria-label="Probabilidad del modelo ' + Math.round(p * 100) + '%"><svg width="86" height="86" viewBox="0 0 86 86"><circle cx="43" cy="43" r="' + r + '" stroke="rgba(255,255,255,.09)" stroke-width="8" fill="none"/><circle cx="43" cy="43" r="' + r + '" stroke="' + col + '" stroke-width="8" fill="none" stroke-linecap="round" stroke-dasharray="' + (c * p).toFixed(1) + " " + c.toFixed(1) + '"/></svg><b>' + Math.round(p * 100) + "%</b><span>modelo</span></div>"; }
function spark(k) { const mx = Math.max(k.linea * 1.5, ...k.ult5.map(u => u.v), 1);
  return '<div><p class="nx-cap">Últimos 5 partidos · línea ' + k.linea + '</p><div class="nx-spark" role="img" aria-label="Últimos 5 partidos frente a la línea">' + k.ult5.map(u => { const ok = k.lado === "MÁS" ? u.v > k.linea : u.v < k.linea;
    return "<div><em>" + u.v + '</em><span class="bx"><u style="height:' + Math.max(u.v / mx * 100, 4) + "%;background:" + (ok ? "var(--nx-g)" : "var(--nx-r)") + '"></u><s style="bottom:' + (k.linea / mx * 100) + '%"></s></span>' + esc(u.rival) + "</div>"; }).join("") + "</div></div>"; }
const cuotasLinea = k => (k.cuotas || []).filter(c => c.linea === k.linea && c.lado === k.lado).sort((a, b) => b.cuota - a.cuota);
function oddsInfo(k) {
  const cs = cuotasLinea(k);
  return '<div class="nx-odds"><span>Cuotas (info):</span>' + (cs.length ? cs.map(c => '<span class="c">' + esc(c.casa) + " <b>" + c.cuota.toFixed(2) + "</b></span>").join("") : '<span>sin cuota de Bet365 / Winamax para esta línea</span>') +
    '<span>· cuota mínima ' + k.minima.toFixed(2) + "</span></div>"; }
function card(k, i, p, showGame) { const t = p[k.equipo], key = pickKey(k, p);
  return '<article class="nx-pick" style="--c1:' + esc(t.c1) + ";--c2:" + esc(t.c2) + '" data-key="' + esc(key) + '">' +
    '<div class="nx-who"><div class="nx-av" aria-hidden="true">' + esc(ini(k.jugador)) + "</div><div><h4>" + esc(k.jugador) + "</h4><small>" + esc(t.nombre) + " · " + esc(k.pos) + " · " + k.min + " min" + (showGame ? " · " + esc(p.visitante + " @ " + p.local) : "") + "</small></div>" + (i !== null ? '<span class="nx-rank">#' + (i + 1) + "</span>" : "") + "</div>" +
    '<div class="nx-main"><div class="nx-bet"><span class="lado">' + (k.lado === "MÁS" ? "MÁS DE" : "MENOS DE") + "</span><strong>" + k.linea + '</strong><span class="st">' + esc(k.stat) + "</span></div>" + ring(k.prob) + "</div>" +
    '<div class="nx-facts"><div><b>' + k.proy + "</b>proyección</div><div><b>" + k.temp + "</b>media temporada</div><div><b>" + Math.round(k.prob_casa * 100) + "%</b>casa (estimada)</div></div>" +
    oddsInfo(k) +
    '<div class="nx-acts"><button class="nx-btn" type="button" data-nxbet="' + esc(key) + '">➕ Apuntar en mi bank</button><button class="nx-btn ghost sm' + (legOn(legFromPick(k, p).id, k.linea) ? " on" : "") + '" type="button" data-nxleg="' + esc(key) + '" aria-pressed="' + legOn(legFromPick(k, p).id, k.linea) + '">' + (legOn(legFromPick(k, p).id, k.linea) ? "✓ En combinada" : "🎲 Combinada") + '</button><button class="nx-btn ghost sm" type="button" data-nxwhy="1" aria-expanded="false">Motivos</button>' + (showGame ? '<button class="nx-btn ghost sm" type="button" data-nxgo="' + esc(p.id) + '">Partido →</button>' : "") + "</div>" +
    '<div class="nx-why">' + spark(k) + (k.a_favor.length ? '<h5 style="margin-top:12px">A favor</h5><ul class="f">' + k.a_favor.map(x => "<li>" + esc(x) + "</li>").join("") + "</ul>" : "") + (k.en_contra.length ? '<h5>En contra</h5><ul class="x">' + k.en_contra.map(x => "<li>" + esc(x) + "</li>").join("") + "</ul>" : "") + "</div></article>"; }
function row(k, p) { const t = p[k.equipo];
  return '<div class="nx-row" style="--c1:' + esc(t.c1) + ";--c2:" + esc(t.c2) + '"><div class="nx-av" aria-hidden="true">' + esc(ini(k.jugador)) + "</div><div><b>" + esc(k.jugador) + "</b> · " + (k.lado === "MÁS" ? "más" : "menos") + " de " + k.linea + " " + esc(statTxt(k.stat)) +
    "<small>" + esc(t.nombre) + " · proyección " + k.proy + (cuotasLinea(k).length ? " · " + esc(cuotasLinea(k)[0].casa) + " " + cuotasLinea(k)[0].cuota.toFixed(2) : "") + '</small></div><div class="p">' + Math.round(k.prob * 100) + "%<small> prob.</small></div>" +
    '<div class="nx-rb"><button class="nx-btn sm" type="button" data-nxbet="' + esc(pickKey(k, p)) + '">➕ Apuntar</button><button class="nx-btn ghost sm' + (legOn(legFromPick(k, p).id, k.linea) ? " on" : "") + '" type="button" data-nxleg="' + esc(pickKey(k, p)) + '" aria-pressed="' + legOn(legFromPick(k, p).id, k.linea) + '" aria-label="Añadir a la combinada">' + (legOn(legFromPick(k, p).id, k.linea) ? "✓" : "🎲") + '</button></div></div>'; }
function tile(p, i) { const v = p[p.visitante], l = p[p.local], n = MVP ? (MVP.partidos[p.id] || []).length : 0;
  return '<button class="nx-tile" type="button" data-nxi="' + i + '" aria-label="' + esc(v.nombre + " en " + l.nombre) + '"><span class="t" style="background:linear-gradient(160deg,' + esc(v.c1) + "," + esc(v.c1) + " 70%," + esc(v.c2) + ' 180%)">' + esc(p.visitante) + "<small>" + esc(v.record) + '</small></span><i>@</i><span class="t" style="background:linear-gradient(160deg,' + esc(l.c1) + "," + esc(l.c1) + " 70%," + esc(l.c2) + ' 180%)">' + esc(p.local) + "<small>" + esc(l.record) + "</small></span>" +
    '<span class="np">' + (MVP ? n + " picks · " : "") + (p.jugadores?.length || 0) + " jugadores proyectados</span></button>"; }
function side(t, home) { return '<div class="nx-side" style="background:linear-gradient(160deg,' + esc(t.c1) + " 0," + esc(t.c1) + " 60%," + esc(t.c2) + ' 170%)"><div class="rec">' + (home ? "Local" : "Visitante") + " · " + esc(t.record) + "</div><h3>" + esc(t.nombre) + "</h3>" +
  '<div class="nx-streak" aria-label="Últimos 5 partidos">' + t.racha.map(r => '<b class="' + (r === "V" ? "v" : "") + '">' + esc(r) + "</b>").join("") + "</div>" +
  '<div class="nx-nums"><div><b>' + t.pf5 + "</b>anota (últ. 5)</div><div><b>" + t.pc5 + "</b>recibe (últ. 5)</div><div><b>" + t.pf + "</b>media temporada</div></div>" +
  '<div class="nx-out">' + (t.bajas.length ? "<b>Bajas:</b> " + esc(t.bajas.join(", ")) : "Sin bajas importantes") + (t.dudas.length ? "<br><b>Dudas:</b> " + esc(t.dudas.join(", ")) : "") + "</div></div>"; }
function prow(r) { const s = st, mu = r[4][s], id = "t|" + r[0] + "|" + s, sv = mem[id] || {}, line = sv.l !== undefined ? sv.l : Math.floor(mu) + 0.5, p = probs(mu, line, s), odd = parseFloat(sv.o);
  let val = ""; if (odd > 1) { const ev = p.over * odd + p.push - 1; val = '<span class="' + (ev > 0 ? "pos" : "neg") + '">' + (ev > 0 ? "+" : "") + (ev * 100).toFixed(1) + "%</span>"; }
  const L = ["Jugador", "Min", "Juega", "Proyección", "Rango 80%", "Línea", "Prob. más", "Justa más", "Justa menos", "Tu cuota", "Valor"];
  const td = (i, h, c) => '<td data-l="' + L[i] + '"' + (c ? ' class="' + c + '"' : "") + ">" + h + "</td>";
  return '<tr data-id="' + esc(id) + '">' + td(0, '<button type="button" class="nx-link" data-nxpl="' + esc(plKey(PRO.partidos[sel], r)) + '"><b>' + esc(r[0]) + "</b></button><small>" + esc(r[1]) + "</small>") + td(1, Math.round(r[2])) + td(2, r[3] + "%") + td(3, mu.toFixed(1), "big") + td(4, quant(mu, s, .1) + "–" + quant(mu, s, .9)) +
    td(5, '<input class="li" type="number" step="1" min="0.5" inputmode="decimal" aria-label="Línea" value="' + line + '">') + td(6, Math.round(p.over * 100) + "%") + td(7, (1 / p.over).toFixed(2)) + td(8, (1 / p.under).toFixed(2)) +
    td(9, '<input class="od" type="number" step="0.01" min="1" inputmode="decimal" aria-label="Tu cuota" placeholder="1.85" value="' + esc(sv.o || "") + '">') + td(10, val) + "</tr>"; }
function plansHTML() {
  const plan = (k, nombre, precio, items, mvp) => '<div class="nx-planc' + (mvp ? " mvp" : "") + '"><h4>' + nombre + (mvp ? " <span>EL DEFINITIVO</span>" : "") + '</h4><div class="pr"><b>' + esc(precio) + "</b> /mes</div><ul>" + items.map(x => "<li>" + x + "</li>").join("") + '</ul><button class="nx-btn ' + (mvp ? "gold" : "ghost") + '" type="button" data-nxsub="' + k + '">' + (role === "pro" && k === "mvp" ? "Pasar a MVP" : "Suscribirme a " + nombre) + "</button></div>";
  return '<div class="nx-plans">' + (role === "pro" ? "" : plan("pro", "Pro", CFG.proLabel, ["Análisis de cada partido: forma, H2H y bajas", "Proyección de cada jugador en 8 estadísticas", "Cuota justa de cualquier línea"], false)) +
    plan("mvp", "MVP", CFG.mvpLabel, ["Todo lo de Pro", "Los 3 mejores picks de la noche", "Todos los picks recomendados, con motivos", "Apuntar el pick en tu bank con un toque"], true) + "</div>" +
    '<p class="nx-fine">Pago seguro con Stripe. Cancela cuando quieras. Son estimaciones estadísticas: no garantizan ganancias. Solo +18. ¿Tienes un código? <button class="nx-link" type="button" data-nxcfg="1">Canjéalo en Ajustes</button></p>'; }
function lockHTML(texto) {
  const fake = '<div class="nx-grid">' + [0, 1, 2].map(() => '<div class="nx-pick" style="--c1:#334155;--c2:#64748b;min-height:260px"><div class="nx-who"><div class="nx-av">··</div><div><h4>Jugador</h4><small>Equipo</small></div></div><div class="nx-main"><div class="nx-bet"><strong>00.5</strong></div>' + ring(.6) + "</div></div>").join("") + "</div>";
  return '<div class="nx-lock"><div class="blur" aria-hidden="true">' + fake + '</div><div class="over"><div><b>🔒 ' + esc(texto) + '</b><p class="nx-mu" style="margin:0 0 14px">Los picks recomendados del modelo, con sus motivos y el botón para apuntarlos en tu bank.</p><button class="nx-btn gold" type="button" data-nxsub="mvp">' + (role === "pro" ? "Pasar a MVP" : "Ver MVP") + "</button></div></div></div>"; }

/* ---------- resultados ---------- */
function resultsHTML(compact) {
  if (!HIST || !HIST.dias) return '<div class="nx-kpi"><b style="font-size:20px">El histórico empieza hoy</b><span>Cada mañana se corrigen los picks de la noche anterior con las estadísticas oficiales. Aciertos y fallos, todos públicos.</span></div>';
  const cr = HIST.cuotas_reales || {}, u = HIST.ultimos || [];
  let h = '<div class="nx-kpis"><div class="nx-kpi g"><b>' + pct(HIST.top3) + "</b><span>Top 3 de la noche · " + HIST.top3.g + " de " + HIST.top3.n + '</span></div><div class="nx-kpi"><b>' + pct(HIST.todos) + "</b><span>todos los picks · " + HIST.todos.g + " de " + HIST.todos.n + "</span></div>" +
    '<div class="nx-kpi"><b>' + HIST.dias + "</b><span>días corregidos · desde el " + esc(fechaCorta(HIST.desde)) + "</span></div>" + (cr.n ? '<div class="nx-kpi"><b>' + (cr.roi > 0 ? "+" : "") + (cr.roi * 100).toFixed(1) + "%</b><span>ROI con cuota real · " + cr.n + " picks</span></div>" : "") + "</div>";
  if (compact) return h;
  const days = u.slice().reverse();
  h += '<div class="nx-sec" style="margin-top:22px"><h3>Últimos días</h3><small>altura = acierto del día</small></div><div class="nx-days" role="img" aria-label="Acierto por día">' + days.map(d => { const p = d.n ? d.g / d.n : 0;
    return '<div><b style="color:var(--nx-ink)">' + d.g + "/" + d.n + '</b><u style="height:' + Math.max(p * 80, 4) + "px;background:" + (p >= .55 ? "var(--nx-g)" : p >= .45 ? "var(--nx-gold)" : "var(--nx-r)") + '"></u>' + esc(fechaCorta(d.fecha)) + "</div>"; }).join("") + "</div>";
  const ps = HIST.por_estadistica || {};
  h += '<div class="nx-sec" style="margin-top:22px"><h3>Por estadística</h3></div><div class="nx-bars">' + Object.entries(ps).filter(([, b]) => b.n).map(([s, b]) => '<div><span>' + esc(s) + '</span><i><u style="width:' + (b.pct * 100) + '%"></u></i><b>' + Math.round(b.pct * 100) + "% <small class=\"nx-mu\">(" + b.n + ")</small></b></div>").join("") + "</div>";
  if (u[0]) { const d = u[0], ic = r => r === "G" ? "✅" : r === "P" ? "❌" : "➖", lista = role === "mvp" ? d.picks : d.picks.filter(e => e.t);
    h += '<div class="nx-sec" style="margin-top:22px"><h3>' + esc(fechaLarga(d.fecha)) + "</h3><small>" + (role === "mvp" ? d.g + " de " + d.n + " picks" : "Top 3: " + d.top3.g + " de " + d.top3.n) + '</small></div><ul class="nx-res">' + lista.map(e => "<li><span>" + ic(e.r) + "</span><b>" + (e.t ? "⭐ " : "") + esc(e.j) + "</b> " + (e.l === "MÁS" ? "más" : "menos") + " de " + e.ln + " " + esc(statTxt(e.s)) + '<span class="nx-mu"> · hizo ' + (e.v === null ? "— (no jugó)" : e.v) + "</span></li>").join("") + "</ul>"; }
  return h; }

/* ---------- apartado NBA ---------- */
function renderApp() {
  if (!appEl) return;
  const isMvp = role === "mvp", fecha = PRO?.fecha || META?.fecha;
  if (!view) view = isMvp ? "picks" : role ? "partidos" : "picks";
  const sub = fecha ? fechaLarga(fecha) + (PRO ? " · actualizado a las " + new Date(PRO.actualizado).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }) : "") : "Análisis y picks de cada partido";
  let h = '<div class="nx"><header class="nx-hero">' + COURT + '<div class="nx-top"><div class="nx-logo" aria-hidden="true">🏀</div><div class="nx-title"><h2>NBA esta noche</h2><p>' + esc(sub) + '</p></div><span class="nx-plan ' + role + '">' + (loading ? "Cargando…" : planName(role)) + "</span></div>" +
    '<div class="nx-stats"><div class="nx-stat"><b>' + (META?.partidos ?? "—") + '</b><span>partidos</span></div><div class="nx-stat"><b>' + (META?.picks ?? "—") + '</b><span>picks del modelo</span></div>' +
    (HIST && HIST.dias ? '<div class="nx-stat hot"><b>' + pct(HIST.top3) + '</b><span>acierto Top 3</span></div><div class="nx-stat"><b>' + pct(HIST.todos) + "</b><span>acierto total</span></div>" : '<div class="nx-stat"><b>Día 1</b><span>del histórico público</span></div>') + "</div></header>";
  const tab = (k, txt, lock) => '<button type="button" role="tab" data-nxv="' + k + '" aria-selected="' + (view === k) + '">' + txt + (lock ? ' <span class="lk">🔒</span>' : "") + "</button>";
  h += '<nav class="nx-tabs" role="tablist" aria-label="Secciones NBA">' + tab("picks", "⭐ Picks", !isMvp) + tab("partidos", "🏟️ Partidos", !role) + tab("jugadores", "🔎 Jugadores", !role) + tab("resultados", "📈 Resultados", false) + "</nav><div class=\"nx-body\">";
  if (view === "resultados") h += resultsHTML(false);
  else if (!role || !PRO) h += (loading ? '<p class="nx-mu">Cargando…</p>' : '<div class="nx-sec"><h3>Desbloquea la NBA</h3><small>' + (user ? "elige tu plan" : "entra con Google desde la barra lateral y elige tu plan") + "</small></div>" + plansHTML());
  else if (view === "jugadores") {
    h += '<div class="nx-search"><span aria-hidden="true">🔎</span><input id="nxQ" type="search" placeholder="Busca un jugador de esta noche: nombre o equipo" autocomplete="off" spellcheck="false" aria-label="Buscar jugador" value="' + esc(q) + '"></div>' +
      '<div id="nxQres"' + (pSel && !q ? " hidden" : "") + ">" + searchList() + '</div><div id="nxPl">' + playerHTML() + "</div>";
  }
  else if (view === "picks") {
    if (!isMvp) h += lockHTML("Los picks están en MVP");
    else {
      h += '<div class="nx-sec"><h3>⭐ Top 3 de la noche</h3><small>uno por partido, donde el modelo ve más ventaja</small></div><div class="nx-grid">' + MVP.top3.map((k, i) => card(k, i, gameOf(k.partido), true)).join("") + "</div>";
      h += '<div class="nx-sec" style="margin-top:28px"><h3>Todos los picks</h3><small>' + allPicks().length + " picks · toca ➕ para pasarlo a tu bank</small></div>";
      for (const p of PRO.partidos) { const ks = MVP.partidos[p.id] || []; if (!ks.length) continue;
        h += '<div class="nx-game-h"><span class="nx-chip" style="background:' + esc(p[p.visitante].c1) + '">' + esc(p.visitante) + '</span><i>@</i><span class="nx-chip" style="background:' + esc(p[p.local].c1) + '">' + esc(p.local) + '</span><button class="nx-link" type="button" data-nxgo="' + esc(p.id) + '" style="margin-left:auto">ver partido</button></div>' + ks.map(k => row(k, p)).join(""); }
    }
  } else {
    const p = PRO.partidos[sel];
    if (!p) h += '<div class="nx-sec"><h3>Partidos de hoy</h3><small>toca uno para ver el enfrentamiento' + (isMvp ? ", sus picks" : "") + " y las proyecciones</small></div><div class=\"nx-tiles\">" + PRO.partidos.map(tile).join("") + "</div>";
    else {
      const hh = p.h2h.length ? "Esta temporada: " + p.h2h.map(x => x.fecha + " " + (x.local ? p.local + " " + x.pts_local + "–" + x.pts_visit + " " + p.visitante : p.visitante + " " + x.pts_visit + "–" + x.pts_local + " " + p.local)).join(" · ") : "Primer enfrentamiento de la temporada";
      h += '<p style="margin:0 0 14px"><button class="nx-btn ghost sm" type="button" data-nxback="1">← Todos los partidos</button></p><div class="nx-match">' + side(p[p.visitante], false) + side(p[p.local], true) + '<div class="nx-h2h">' + esc(hh) + "</div></div>";
      if (isMvp) { const ks = MVP.partidos[p.id] || []; h += '<div class="nx-sec"><h3>⭐ Picks del partido</h3></div>' + (ks.length ? '<div class="nx-grid">' + ks.map((k, i) => card(k, i, p, false)).join("") + "</div>" : '<p class="nx-mu">Hoy el modelo no ve ventaja clara en este partido. No apostar también es una decisión.</p>'); }
      else h += lockHTML("Los picks de este partido están en MVP");
      h += '<div class="nx-sec" style="margin-top:28px"><h3>📊 Proyecciones de los jugadores</h3><small>escribe una línea y tu cuota: si supera la justa, hay valor</small></div>' +
        '<div class="nx-chips" role="group" aria-label="Estadística">' + PRO.stats.map((s, i) => '<button type="button" data-nxs="' + i + '" aria-pressed="' + (i === st) + '">' + esc(s[1]) + "</button>").join("") + "</div>" +
        '<div class="nx-tw"><table class="nx-pt nx-stack"><thead><tr><th>Jugador</th><th>Min</th><th>Juega</th><th>Proyección</th><th>Rango 80%</th><th>Línea</th><th>Prob. más</th><th>Justa más</th><th>Justa menos</th><th>Tu cuota</th><th>Valor</th></tr></thead><tbody>' + p.jugadores.map(prow).join("") + "</tbody></table></div>";
    }
  }
  h += '<p class="nx-msg" role="status">' + esc(msg) + '</p><p class="nx-fine">Estimaciones estadísticas' + (PRO ? " con " + PRO.n_partidos_temporada + " partidos de la temporada y el parte de lesiones del día" : "") + ". No garantizan ganancias: apuesta solo lo que puedas permitirte perder.</p></div>" + (role ? slipHTML() : "") + "</div>";
  appEl.innerHTML = h;
}

/* ---------- acceso desde Inicio / bienvenida ---------- */
function renderPromo() {
  place();
  const started = !!(APP.S && APP.S.started);
  const t1 = META ? META.partidos + " partidos · " + META.picks + " picks" + (META.fecha ? " · " + fechaLarga(META.fecha) : "") : "Análisis y picks de cada partido";
  const t2 = HIST && HIST.dias ? " · Top 3: " + pct(HIST.top3) + " de acierto" : "";
  let h = '<div class="nx-promo"><div class="nx-logo" aria-hidden="true">🏀</div><div><b>NBA esta noche' + (role ? ' <span class="nx-plan ' + role + '" style="font-size:11px;padding:3px 9px;margin-left:6px">' + planName(role) + "</span>" : "") + "</b><small>" + esc(t1 + t2) + "</small></div>" +
    (started ? '<button class="nx-btn" type="button" data-nxopen="1">Abrir NBA →</button>' : '<button class="nx-btn" type="button" data-nxplans="1" aria-expanded="' + promoPlans + '">' + (promoPlans ? "Cerrar" : "Ver planes") + "</button>") + "</div>";
  if (!started && promoPlans) h += '<div class="nx-promo-plans">' + plansHTML() + '<p class="nx-fine">Empieza tu bank arriba para abrir el apartado NBA.</p></div>';
  promo.innerHTML = h;
}

/* ---------- Ajustes ---------- */
function renderCfg() {
  let h = '<div class="nb-acct">';
  if (!user) h += '<p class="tl-note" style="margin:0">Entra con tu cuenta de Google para ver tu plan o canjear un código.</p><p style="margin:0"><button class="nx-btn" type="button" data-nxlogin="1">Entrar con Google</button></p>';
  else {
    let txt = "<b>Tu plan:</b> " + planName(role);
    if (role && !stripeRole && grant) txt += " (código " + esc(grant.codigo) + (grant.dias ? ", hasta el " + grantHasta(grant) : ", para siempre") + ")";
    h += '<p style="margin:0">' + txt + "</p>";
    if (role !== "mvp") h += '<form class="nb-code" id="nbCodeForm"><label for="nbCodeIn" style="font-size:13px;color:var(--mu)">¿Tienes un código?</label><input id="nbCodeIn" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="TU-CODIGO" maxlength="40"><button class="nx-btn" type="submit">Canjear</button></form>';
    h += '<p style="margin:0;display:flex;gap:8px;flex-wrap:wrap">' + (role ? '<button class="nx-btn" type="button" data-nxopen="1">Abrir NBA</button>' : "") + (stripeRole ? '<button class="nx-btn ghost" type="button" data-nxportal="1">Gestionar suscripción</button>' : "") +
      (role === "mvp" ? "" : '<button class="nx-btn gold" type="button" data-nxshow="1">' + (role ? "Pasar a MVP" : "Ver planes") + "</button>") + "</p>";
  }
  h += '<p class="nx-msg" role="status">' + esc(msgCfg) + "</p></div>";
  $("nbaCfgBody").innerHTML = h;
}
function renderAll() { renderPromo(); renderCfg(); if (APP.tab === "nba") renderApp(); }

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
    loadMem(); loadSlip();
  } catch (err) { console.error(err); PRO = MVP = null; msg = "No se han podido cargar los datos de hoy. Prueba a recargar en unos minutos."; }
}
window.nbaAuth = async u => {
  user = u; loading = true; renderAll();
  await loadMeta(); await refreshRole(false);
  if (u && !role && new URLSearchParams(location.search).get("pago") === "ok") {
    msg = "Pago recibido. Activando tu plan…"; loading = false; renderAll();
    for (let i = 0; i < 15 && !role; i++) { await new Promise(r => setTimeout(r, 2000)); await refreshRole(true); }
    msg = role ? "" : "Tu plan aún no aparece. Recarga la página en un minuto.";
  }
  await loadData(); loading = false; view = ""; renderAll();
};

/* ---------- apuntar en el bank ---------- */
const setF = (id, v, ev) => { const el = $(id); if (!el) return; el.value = v; el.dispatchEvent(new Event(ev || "input", { bubbles: true })); };
function toast(html) {
  const old = $("nbaToast"); if (old) old.remove();
  const t = document.createElement("div"); t.id = "nbaToast"; t.className = "nx-toast";
  t.innerHTML = "<span>🏀</span><div>" + html + '</div><button type="button" aria-label="Cerrar">✕</button>';
  t.querySelector("button").onclick = () => t.remove();
  $("t-main").prepend(t); window.scrollTo({ top: 0, behavior: "smooth" });
}
function apuntarCombi() {
  if (!slip.length) return;
  if (!APP.setLegs) { msg = "Actualiza la app (recarga) para apuntar combinadas."; renderApp(); return; }
  const c = slipCalc();
  APP.showTab("main");
  setF("nSport", "🎲 Combinada / Otro", "change");
  APP.setLegs(slip.map(l => { const p = gameOf(l.gid);
    return { sp: "🏀 Baloncesto", c: "nba", a: NOMBRE[p.local] || p.local, b: NOMBRE[p.visitante] || p.visitante, d: legTxt(l).slice(0, 60), o: l.o || "" }; }));
  if (c.all) setF("nProb", (c.pA * 100).toFixed(1));
  setF("nMemo", "Combinada NBA Premium · " + slip.length + " selecciones · prob. modelo " + (c.pM * 100).toFixed(1) + "%" + (c.all ? " · ajustada " + (c.pA * 100).toFixed(1) + "%" : ""));
  const acc = $("dataAcc"); if (acc) acc.open = true;
  toast("<b>Combinada de " + slip.length + "</b> cargada. " + (c.all ? "Cuota total " + c.oT.toFixed(2) + ". El importe ya está calculado con tu gestión: revisa y pulsa <b>Apuntar apuesta</b>." :
    "Pon la cuota de cada selección (las que faltan) y calculo la total. Luego pulsa <b>Apuntar apuesta</b>."));
}
function apuntar(key) {
  const { k, p } = findPick(key); if (!k || !p) return;
  const best = cuotasLinea(k)[0];
  const set = setF;
  APP.showTab("main");
  set("nSport", "🏀 Baloncesto", "change");
  set("nComp", "nba", "change");
  set("nTa", NOMBRE[p.local] || p.local); set("nTb", NOMBRE[p.visitante] || p.visitante);
  set("nPick", k.jugador + " · " + (k.lado === "MÁS" ? "Más" : "Menos") + " de " + k.linea + " " + statTxt(k.stat));
  set("nOdds", (best ? best.cuota : k.minima).toFixed(2));   // sin cuota real: la mínima como referencia
  set("nBook", best ? best.casa : "");
  // el modelo sobreestima su ventaja: a tu calculadora le pasamos la probabilidad AJUSTADA
  // (mitad modelo, mitad lo que implica la cuota quitando ~5 % de margen de la casa)
  const cuota = best ? best.cuota : k.minima, pAj = 0.5 * k.prob + 0.5 / (cuota * 1.05);
  set("nProb", (pAj * 100).toFixed(1));
  set("nMemo", "Pick NBA Premium · proyección " + k.proy + " · prob. modelo " + Math.round(k.prob * 100) + "% · ajustada " + Math.round(pAj * 100) + "%");
  const acc = $("dataAcc"); if (acc) acc.open = true;
  toast("<b>" + esc(k.jugador) + "</b> cargado en la apuesta. " + (best ? "Cuota de " + esc(best.casa) + ": " + best.cuota.toFixed(2) + "." : "Pon la cuota de tu casa (con menos de " + k.minima.toFixed(2) + " no tiene valor).") +
    " El importe ya está calculado con tu gestión: revisa y pulsa <b>Apuntar apuesta</b>.");
}

function setLine(v, full) {
  if (!(v >= 0) || Math.abs(v * 2 - Math.round(v * 2)) > 1e-9) return;
  const { p, r } = findPl(pSel); if (!r) return;
  mem["l|" + plKey(p, r) + "|" + pStat] = v; saveMem();
  if (full) { $("nxPl").innerHTML = playerHTML(); return; }
  $("nxSides").innerHTML = sidesHTML(p, r, pStat); $("nxDistBox").innerHTML = distHTML(p, r, pStat); $("nxAllSt").innerHTML = allStHTML(p, r);
}

/* ---------- acciones ---------- */
async function subscribe(plan) {
  if (!user) { msg = msgCfg = "Primero entra con tu cuenta de Google."; renderAll(); await APP.login(); return; }
  if (stripeRole) return portal();
  const price = plan === "mvp" ? CFG.mvpPrice : CFG.proPrice;
  if (!price) { msg = "Los pagos aún no están activos. Si tienes un código, canjéalo en Ajustes."; promoPlans = true; renderAll(); return; }
  msg = "Preparando el pago seguro…"; renderAll();
  try {
    const F = await fs();
    const ref = await F.addDoc(F.collection(APP.fbDb, "customers", user.uid, "checkout_sessions"), {
      price, success_url: location.origin + location.pathname + "?pago=ok", cancel_url: location.origin + location.pathname, allow_promotion_codes: true });
    const off = F.onSnapshot(ref, s => { const d = s.data() || {}; if (d.error) { off(); msg = "Error en el pago: " + d.error.message; renderAll(); } if (d.url) { off(); location.assign(d.url); } });
  } catch (err) { console.error(err); msg = "No se pudo iniciar el pago."; renderAll(); }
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
    await refreshRole(false); await loadData(); view = "";
    msgCfg = "¡Código canjeado! Ya tienes " + planName(c.plan) + (c.dias ? " durante " + c.dias + " días." : " para siempre.") + " Ábrelo en el apartado NBA.";
    msg = ""; renderAll();
  } catch (err) { console.error(err); say("No se pudo canjear el código. Comprueba que está bien escrito."); }
}
function openNba() { if (APP.S && APP.S.started) { APP.showTab("nba"); renderApp(); } }

function onClick(e) {
  const t = e.target.closest("[data-nxv],[data-nxi],[data-nxgo],[data-nxback],[data-nxs],[data-nxsub],[data-nxbet],[data-nxwhy],[data-nxcfg],[data-nxopen],[data-nxplans],[data-nxlogin],[data-nxportal],[data-nxshow],[data-nxleg],[data-nxadd],[data-nxslip],[data-nxrm],[data-nxclear],[data-nxcombi],[data-nxpl],[data-nxps],[data-nxstep]");
  if (!t) return;
  const d = t.dataset;
  if (d.nxv) { view = d.nxv; if (view !== "partidos") sel = -1; renderApp(); }
  else if (d.nxi !== undefined) { view = "partidos"; sel = +d.nxi; renderApp(); appEl.scrollIntoView({ block: "start" }); }
  else if (d.nxgo) { view = "partidos"; sel = PRO.partidos.findIndex(p => p.id === d.nxgo); renderApp(); appEl.scrollIntoView({ block: "start" }); }
  else if (d.nxback) { sel = -1; renderApp(); }
  else if (d.nxs !== undefined) { st = +d.nxs; renderApp(); }
  else if (d.nxsub) subscribe(d.nxsub);
  else if (d.nxbet) apuntar(d.nxbet);
  else if (d.nxleg) { const { k, p } = findPick(d.nxleg); if (k) toggleLeg(legFromPick(k, p)); }
  else if (d.nxadd) { const a = d.nxadd.split("|"), lado = a.pop(), s = +a.pop(), leg = legFromSearch(a.join("|"), s, lado); if (leg) toggleLeg(leg); }
  else if (d.nxslip) { slipOpen = !slipOpen; renderApp(); }
  else if (d.nxrm !== undefined) { slip.splice(+d.nxrm, 1); saveSlip(); renderApp(); }
  else if (d.nxclear) { slip = []; slipOpen = false; saveSlip(); renderApp(); }
  else if (d.nxcombi) apuntarCombi();
  else if (d.nxps !== undefined) { pStat = +d.nxps; $("nxPl").innerHTML = playerHTML(); if (t.classList.contains("nx-st")) $("nxPl").scrollIntoView({ block: "start", behavior: "smooth" }); }
  else if (d.nxstep) { const { p, r } = findPl(pSel); if (r) setLine(Math.max(0.5, lineOf(p, r, pStat) + +d.nxstep), true); }
  else if (d.nxpl) { view = "jugadores"; pSel = d.nxpl; pStat = 0; q = ""; sel = -1; renderApp(); appEl.scrollIntoView({ block: "start" }); }
  else if (d.nxwhy) { const a = t.closest(".nx-pick"); a.classList.toggle("open"); t.setAttribute("aria-expanded", a.classList.contains("open")); t.textContent = a.classList.contains("open") ? "Ocultar" : "Motivos"; }
  else if (d.nxcfg) { APP.showTab("cfg"); cfg.open = true; cfg.scrollIntoView({ block: "start" }); }
  else if (d.nxopen) openNba();
  else if (d.nxplans) { promoPlans = !promoPlans; renderPromo(); }
  else if (d.nxlogin) APP.login();
  else if (d.nxportal) portal();
  else if (d.nxshow) { if (APP.S && APP.S.started) { view = "picks"; openNba(); } else { promoPlans = true; renderPromo(); } }
}
for (const el of [appEl, promo, cfg]) el.addEventListener("click", onClick);
let redraw = false;
appEl.addEventListener("input", e => {
  if (e.target.id === "nxQ") { q = e.target.value; const box = $("nxQres"); box.hidden = false; box.innerHTML = searchList(); }
  else if (e.target.id === "nxLiBig") setLine(parseFloat(e.target.value), false);
  else if (e.target.classList.contains("nx-lo")) { const l = slip[+e.target.dataset.li]; if (!l) return; l.o = e.target.value; saveSlip();
    $("nxSlipSum").innerHTML = slipSum(); appEl.querySelector(".nx-slip-bar").innerHTML = slipBar(); }
});
appEl.addEventListener("change", e => {
  const tr = e.target.closest("tr[data-id]"); if (!tr || redraw) return;
  const id = tr.dataset.id; mem[id] = mem[id] || {};
  if (e.target.classList.contains("li")) { const v = parseFloat(e.target.value); if (v >= 0) mem[id].l = v; } else mem[id].o = e.target.value;
  saveMem(); const r = PRO.partidos[sel].jugadores.find(x => "t|" + x[0] + "|" + st === id);
  if (r) { redraw = true; const tb = document.createElement("tbody"); tb.innerHTML = prow(r); tr.replaceWith(tb.firstChild); redraw = false; }
});
cfg.addEventListener("submit", e => { if (e.target.id === "nbCodeForm") redeem(e); });

renderAll();
if (APP.user) window.nbaAuth(APP.user);   // por si el login llegó antes de cargar este archivo
else if (APP.fbDb) loadMeta().then(renderAll);
