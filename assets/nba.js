/* Millie Picks NBA — la portada de la app
   Pestañas: Comunidad (feed) · Ranking · Picks · Partidos · Jugadores · Resultados.
   Planes (de menos a más):
     Gratis   → comunidad: ver el feed y el ranking, publicar picks y combinadas, seguir a gente.
     Premium  → + el bank completo (apuntar apuestas, historial, números…) + Top 3 picks + resultados del modelo.
     Pro      → + análisis de partidos, buscador con % de cada línea y SIN anuncios.
     MVP      → + todos los picks recomendados.
   El plan es el mejor entre Stripe (custom claim stripeRole) y un código vigente (grants/{uid}).
   Habla con app.html por window.RT_APP, window.nbaAuth y window.nbaRender. */
const APP = window.RT_APP;
const FB_V = "https://www.gstatic.com/firebasejs/11.6.0/";
const CFG = Object.assign({ premiumPrice: "", proPrice: "", mvpPrice: "", premiumLabel: "2,99 €", proLabel: "5,99 €", mvpLabel: "9,99 €", functionsRegion: "europe-west1" },
  (window.RT_CONFIG || {}).premium || {});
const MESES = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
const DIAS = ["domingo","lunes","martes","miércoles","jueves","viernes","sábado"];
const NOMBRE = { ATL: "Atlanta Hawks", BOS: "Boston Celtics", BKN: "Brooklyn Nets", CHA: "Charlotte Hornets", CHI: "Chicago Bulls",
  CLE: "Cleveland Cavaliers", DAL: "Dallas Mavericks", DEN: "Denver Nuggets", DET: "Detroit Pistons", GSW: "Golden State Warriors",
  HOU: "Houston Rockets", IND: "Indiana Pacers", LAC: "Los Angeles Clippers", LAL: "Los Angeles Lakers", MEM: "Memphis Grizzlies",
  MIA: "Miami Heat", MIL: "Milwaukee Bucks", MIN: "Minnesota Timberwolves", NOP: "New Orleans Pelicans", NYK: "New York Knicks",
  OKC: "Oklahoma City Thunder", ORL: "Orlando Magic", PHI: "Philadelphia 76ers", PHX: "Phoenix Suns", POR: "Portland Trail Blazers",
  SAC: "Sacramento Kings", SAS: "San Antonio Spurs", TOR: "Toronto Raptors", UTA: "Utah Jazz", WAS: "Washington Wizards" };
const STATS_BASE = [["pts", "Puntos", 19.5], ["reb", "Rebotes", 5.5], ["ast", "Asistencias", 4.5], ["fg3m", "Triples", 1.5],
  ["pra", "P+R+A", 29.5], ["pr", "P+R", 24.5], ["pa", "P+A", 24.5], ["ra", "R+A", 9.5],
  ["stl", "Robos", 0.5], ["blk", "Tapones", 0.5], ["stk", "Robos+Tapones", 1.5]];
/* Líneas que se pueden poner en Bet365: "10 o más" = más de 9,5 (iguales que LINEAS_BET365 en config.py) */
const B365 = (() => { const s = (a, b, p) => Array.from({ length: Math.floor((b - a) / p) + 1 }, (_, i) => a + i * p), c = s(5, 70, 5), u = s(1, 12, 1);
  return { pts: c, pra: c, pr: c, pa: c, reb: [3, 5, 7, 10, 13, 15, 17, 20], ast: [3, 5, 7, 10, 13, 15], ra: s(2, 40, 2), fg3m: u, stl: u, blk: u, stk: u }; })();
const linB = (mu, sk) => (B365[sk] || [1]).reduce((m, n) => Math.abs(n - .5 - mu) < Math.abs(m - .5 - mu) ? n : m) - .5;   // la más cercana a una proyección
const linPaso = (L, sk, d) => { const a = (B365[sk] || []).map(n => n - .5); return (d > 0 ? a.find(x => x > L + .01) : a.filter(x => x < L - .01).pop()) ?? L; };
const enB = k => k.lado === "MÁS" && (B365[k.statk] || []).includes(k.linea + .5) ? '<small class="b365">En Bet365: <b>' + (k.linea + .5) + " o más</b></small>" : "";
const RANK = { "": 0, premium: 1, pro: 2, mvp: 3 };
const BANK_T = ["home", "main", "history", "stats", "roi", "tools", "cal", "ladder"];
const NIVELES = [[0, "Novato", ""], [100, "Aficionado", ""], [300, "Tipster", ""], [750, "Pro", ""], [1500, "Élite", ""], [3000, "Leyenda", ""]];
const MEDALLAS = { racha5: ["🔥", "Racha de 5 aciertos"], pct60: ["🎯", "60 % de acierto en 30 días (mín. 20 picks)"], uds10: ["💰", "+10 unidades"], nba100: ["🏀", "100 picks NBA corregidos"], invita3: ["🤝", "3 amigos suscritos"] };
const nivel = pts => { let n = NIVELES[0], sig = null; for (let i = 0; i < NIVELES.length; i++) if ((pts || 0) >= NIVELES[i][0]) { n = NIVELES[i]; sig = NIVELES[i + 1] || null; } return { n, sig }; };
/* Filtro de contenido: nombres y textos racistas, sexuales o insultos. Lo mismo se revisa cada mañana en el servidor. */
const MALAS_FUERTES = ["puta", "puto", "zorra", "polla", "follar", "mamada", "verga", "chupamela", "chupala", "maricon", "bollera", "sudaca", "panchito", "negrata", "negraco", "mierda", "gilipollas", "subnormal", "retrasad", "hijoputa", "hijodeputa", "cabron", "violar", "violacion", "pedofil", "porno", "chocho", "cipote", "pajiller", "nigger", "nigga", "fuck", "shit", "bitch", "cunt", "pussy", "whore", "slut", "faggot", "retard", "porn", "hitler", "heilhitler", "kkk", "nazi", "sieg", "coño", "tetas", "pollon", "cagar", "culero", "mongolo", "zoofil", "incest", "rape"];
const MALAS_PALABRA = ["sexo", "sex", "fag", "dick", "cock", "anal", "xxx", "nsfw", "pene", "vagina", "moro", "gitano", "judio", "perra", "guarra", "furcia", "ramera", "maricona"];
function malo(txt) {
  const t = String(txt || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[0]/g, "o").replace(/[1!|]/g, "i").replace(/3/g, "e").replace(/[4@]/g, "a").replace(/[5$]/g, "s").replace(/7/g, "t");
  const junto = t.replace(/[^a-zñ]/g, "");
  if (MALAS_FUERTES.some(w => junto.includes(w.normalize("NFD").replace(/[\u0300-\u036f]/g, "")))) return true;
  const pal = t.split(/[^a-zñ]+/);
  return MALAS_PALABRA.some(w => pal.includes(w));
}
const SPORTS_LIBRE = ["⚽ Fútbol", "🎾 Tenis", "🏀 Baloncesto", "🏎️ Motor / F1", "🥊 Combate / MMA", "🎮 eSports", "🏈 Otro"];
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

/* Millie es gratis: sin planes, pagos ni anuncios. Con entrar en la cuenta se ve todo (config.js → gratis). */
const GRATIS = (window.RT_CONFIG || {}).gratis !== false;
let Fs = null, user = null, role = "", stripeRole = "", grant = null, authDone = false;
let MIC = null, MICk = "", miAt = "", rzAt = "";
let PRO = null, MVP = null, T3 = null, META = null, GM = [], HIST = null, RK = null, PERFIL = null;
let view = "hoy", sel = -1, st = 0, mem = {}, loading = false, msg = "", msgCfg = "";
let slip = [], slipOpen = false, q = "", pSel = "", pStat = 0;
let POSTS = null, postsAt = 0, feedMode = "todos", perfilUid = "", perfilPosts = null, rkMode = "d30", busy = false;
let PERF = {}, AFIL = null, otroOpen = false, cola = null, editOpen = false, AN = null, anSel = "", anCargando = false, pistaSt = 0;
let ultNba = "hoy";
let anTab = "resumen", anGrp = "forma", anEq = "", anMas = false;
const IC = (k, c) => '<svg class="ic' + (c ? " " + c : "") + '" aria-hidden="true"><use href="#i-' + k + '"/></svg>';
const rk = () => RANK[role] || 0;
// Cuenta de administrador: solo se guarda su huella (SHA-256), no el email. El permiso de verdad lo dan las reglas de Firebase.
const ADMIN_HASH = "96d03dd9c3f52f035a0595ea101411d25f989efecdc2a5e5f15cbd5e6c917c2b";
let admEmail = "";   // email de la sesión actual cuya huella coincide con ADMIN_HASH
async function checkAdm(u) {
  const e = String(u?.email || "").toLowerCase(); admEmail = "";
  if (!e || !crypto?.subtle) return;
  try { const h = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(e)))].map(b => b.toString(16).padStart(2, "0")).join("");
    if (h === ADMIN_HASH) admEmail = e; } catch (er) {} }
const isAdm = () => !!(user && admEmail && String(user.email || "").toLowerCase() === admEmail && user.emailVerified !== false);
let VERIF = new Set(), adminQ = "", adminList = null;
const vb = uid => VERIF.has(uid) ? '<span class="nx-verif" title="Cuenta verificada" aria-label="verificado">' + IC("check", "sm") + "</span>" : "";

/* ---------- contenedores ---------- */
const appEl = $("nbaApp");
const cfg = document.createElement("details");
cfg.className = "acc"; cfg.id = "nbaCfg"; cfg.open = true;
cfg.innerHTML = '<summary><span style="display:inline-flex;align-items:center;gap:8px">' + IC("user") + ' Tu cuenta</span></summary><div class="acc-body" id="nbaCfgBody"></div>';
$("t-cfg").prepend(cfg);
const lockMain = document.createElement("div"); lockMain.id = "bankLock"; lockMain.className = "nx-banklock";
const lockWel = document.createElement("div"); lockWel.id = "bankLock2"; lockWel.className = "nx-banklock";
$("t-main").prepend(lockMain); $("welcomeView").prepend(lockWel);
window.nbaRender = () => { gate(); navSync(); if (APP.tab === "nba") renderApp(); else if (APP.tab === "hub") renderHub(); };

/* ---------- utilidades ---------- */
const fechaLarga = f => { const [y, m, d] = f.split("-").map(Number), dt = new Date(y, m - 1, d); return DIAS[dt.getDay()] + " " + d + " de " + MESES[m - 1]; };
const fechaCorta = f => f.split("-").reverse().slice(0, 2).join("/");
const ini = n => String(n || "?").split(" ").filter(w => /^[A-Za-zÁÉÍÓÚÑ]/.test(w)).slice(0, 2).map(w => w[0].toUpperCase()).join("") || "?";
const planName = r => isAdm() ? "Admin" : GRATIS ? "" : ({ mvp: "MVP", pro: "Pro", premium: "Premium" })[r] || "Gratis";
const pct = b => b && b.n ? Math.round(b.pct * 100) + "%" : "—";
const fecha = () => PRO?.fecha || META?.fecha || "";
const cuentaK = () => (user ? user.uid + "-" : "");   // líneas y boleto de cada cuenta por separado
function loadMem() { try { mem = JSON.parse(localStorage.getItem("rt-nba-" + cuentaK() + fecha()) || "{}"); } catch (e) { mem = {}; } }
function saveMem() { try { localStorage.setItem("rt-nba-" + cuentaK() + fecha(), JSON.stringify(mem)); } catch (e) {} }
function pmfs(mu, phi, k) { const n = Math.max(mu, .1) / (phi - 1), p = 1 / phi; let f = Math.exp(n * Math.log(p)); const a = [f]; for (let x = 0; x < k; x++) { f = f * (x + n) / (x + 1) * (1 - p); a.push(f); } return a; }
function probs(mu, line, s) { const [, , phi, ca, cb] = PRO.stats[s]; const k = Math.floor(line), pm = pmfs(mu, phi, k + 1); let cdf = 0; for (let i = 0; i <= k; i++) cdf += pm[i];
  const raw = Math.min(Math.max(1 - cdf, 1e-4), 1 - 1e-4), push = Math.abs(line - Math.round(line)) < 1e-9 ? pm[Math.round(line)] : 0;
  const over = 1 / (1 + Math.exp(-(ca + cb * Math.log(raw / (1 - raw))))) * (1 - push); return { over, push, under: 1 - over - push }; }
function quant(mu, s, q) { const pm = pmfs(mu, PRO.stats[s][2], 200); let c = 0; for (let i = 0; i < pm.length; i++) { c += pm[i]; if (c >= q) return i; } return 200; }
function grantFin(g) { if (!g) return null; if (g.hasta) return g.hasta.toDate ? g.hasta.toDate() : new Date(g.hasta); return g.dias ? new Date(g.desde.toDate().getTime() + g.dias * 864e5) : null; }
function grantVigente(g) { if (!g || !g.plan) return ""; const f = grantFin(g); return !f || Date.now() < f.getTime() ? g.plan : ""; }
function grantHasta(g) { const f = grantFin(g); return f ? new Date(f.getTime() - 1).toLocaleDateString("es-ES", { timeZone: "Europe/Madrid", day: "numeric", month: "long", year: "numeric" }) + " incluido" : ""; }
const games = () => PRO ? PRO.partidos : GM;
const gameOf = id => games().find(x => x.id === id);
const empezado = p => !!(p && p.hora && Date.now() >= Date.parse(p.hora));
const pickList = () => MVP ? games().flatMap(p => (MVP.partidos[p.id] || []).map(k => ({ k, p }))) : [];
const findPick = key => { const t0 = key.slice(0, 2); if (["S|", "T|", "R|"].includes(t0)) { const [t, g2, p2, s2] = key.split("|"); return { k: NIVEL[t].lista().find(x => x.partido === g2 && String(x.pid) === p2 && x.statk === s2), p: gameOf(g2) }; }
  const [gid, pid, sk] = key.split("|");
  const ks = MVP ? (MVP.partidos[gid] || []) : (T3?.top3 || []).filter(k => k.partido === gid);
  return { k: ks.find(x => String(x.pid) === pid && x.statk === sk), p: gameOf(gid) }; };
const pickKey = (k, p) => p.id + "|" + k.pid + "|" + k.statk;
const statTxt = s => ({ "Puntos": "puntos", "Rebotes": "rebotes", "Asistencias": "asistencias", "Triples": "triples", "P+R+A": "puntos + rebotes + asistencias", "P+R": "puntos + rebotes", "P+A": "puntos + asistencias", "R+A": "rebotes + asistencias", "Robos": "robos", "Tapones": "tapones", "R+T": "robos + tapones", "Robos+Tapones": "robos + tapones" }[s] || String(s).toLowerCase());
const norm = x => String(x).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const ladoTxt = l => l === "MÁS" ? "Más" : "Menos";
const legTxt = l => l.t === "libre" ? (l.d || "") + (l.ev ? " · " + l.ev : "") : l.j + " · " + ladoTxt(l.lado) + " de " + l.linea + " " + statTxt(l.st);
const verificable = legs => legs.every(l => l.t !== "libre");
const plRows = p => p.jugadores || [];
const allPlayers = () => games().flatMap(p => plRows(p).map(r => ({ p, r })));
const plKey = (p, r) => p.id + "|" + r[0];
const findPl = key => { const i = key.indexOf("|"), gid = key.slice(0, i), name = key.slice(i + 1), p = gameOf(gid); return p ? { p, r: plRows(p).find(r => r[0] === name) } : {}; };
const hasProj = r => !!(PRO && r && r.length > 4);
const pickOf = (gid, name, sk) => (MVP?.partidos[gid] || []).find(k => k.jugador === name && k.statk === sk);
const FIAB_BAJA = { ast: 1, pa: 1, blk: 1 };
const nSt = () => PRO ? Math.min(PRO.stats.length, STATS_BASE.length) : STATS_BASE.length;
const pcol = p => p >= .6 ? "var(--nx-g)" : p >= .5 ? "var(--nx-gold)" : "var(--nx-r)";
function hace(ts) { const t = ts && ts.toDate ? ts.toDate().getTime() : Date.now(), m = Math.max(0, Math.round((Date.now() - t) / 6e4));
  return m < 1 ? "ahora" : m < 60 ? "hace " + m + " min" : m < 1440 ? "hace " + Math.round(m / 60) + " h" : new Date(t).toLocaleDateString("es-ES", { day: "numeric", month: "short" }); }
const FOTO_RE = /^(data:image\/jpeg;base64,[A-Za-z0-9+/=]+|https:\/\/lh[0-9]+\.googleusercontent\.com\/[A-Za-z0-9_=/.:-]+)$/;
const fotoOk = f => typeof f === "string" && FOTO_RE.test(f);
function uav(nombre, foto, cls, uid) {   // foto de perfil (la que suba el usuario o la de Google) o sus iniciales
  const pf = uid && PERF[uid]; if (pf) { nombre = pf.nombre || nombre; foto = pf.foto || foto; }
  return '<span class="nx-uav ' + (cls || "") + '" aria-hidden="true"><i>' + esc(ini(nombre)) + "</i>" + (fotoOk(foto) ? '<img src="' + esc(foto) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">' : "") + "</span>"; }
const nomDe = (uid, n) => (PERF[uid] && PERF[uid].nombre) || n;

/* ---------- datos de partidos sin plan (lista pública) ---------- */
function parseMeta() {
  GM = [];
  try { for (const g of JSON.parse(META?.juegos || "[]")) {
    const p = { id: g.id, local: g.local, visitante: g.visitante, hora: g.hora || "", jugadores: g.js || [] };
    for (const [t, v] of Object.entries(g.eq || {})) p[t] = { nombre: v[0], c1: v[1], c2: v[2], record: "" };
    GM.push(p); } } catch (e) { GM = []; }
}

/* ---------- boleto (combinada) ---------- */
function loadSlip() { try { slip = JSON.parse(localStorage.getItem("rt-nba-slip-" + cuentaK() + fecha()) || "[]"); } catch (e) { slip = []; } }
function saveSlip() { try { localStorage.setItem("rt-nba-slip-" + cuentaK() + fecha(), JSON.stringify(slip)); } catch (e) {} }
const legId = (gid, j, sk, lado) => gid + "|" + j + "|" + sk + "|" + lado;
const legOn = (id, linea) => slip.some(l => l.id === id && (linea === undefined || l.linea === linea));
function toggleLeg(leg, quiet) {
  if (!leg.lad && slip.some(l => l.lad)) { slip = []; msg = ""; }   // el boleto tenía una escalera: se empieza uno nuevo
  const i = slip.findIndex(l => l.id === leg.id);
  if (i >= 0 && slip[i].linea === leg.linea) { if (!quiet) slip.splice(i, 1); }
  else {
    if (empezado(gameOf(leg.gid))) { msg = "Ese partido ya ha empezado: no se puede añadir."; if (!quiet) renderApp(); return false; }
    slip = slip.filter(l => !(l.gid === leg.gid && l.j === leg.j && l.sk === leg.sk));   // una sola línea por jugador y estadística
    if (slip.length >= 10) { msg = "Máximo 10 selecciones por combinada."; if (!quiet) renderApp(); return false; }
    slip.push(leg);
  }
  msg = ""; saveSlip(); if (!quiet) renderApp(); return true;
}
function legFromPick(k, p) { const best = cuotasLinea(k)[0];
  return { id: legId(p.id, k.jugador, k.statk, k.lado), gid: p.id, a: p.local, b: p.visitante, j: k.jugador, eq: k.equipo, sk: k.statk, st: k.stat, lado: k.lado, linea: k.linea, p: k.prob, o: best ? best.cuota.toFixed(2) : "", casa: best ? best.casa : "" }; }
function legFromSearch(key, s, lado) { const { p, r } = findPl(key); if (!r) return null;
  const sk = STATS_BASE[s][0], line = lineOf(p, r, s), pp = hasProj(r) ? probs(r[4][s], line, s) : null;
  return { id: legId(p.id, r[0], sk, lado), gid: p.id, a: p.local, b: p.visitante, j: r[0], eq: r[1], sk, st: STATS_BASE[s][1], lado, linea: line, p: pp ? (lado === "MÁS" ? pp.over : pp.under) : null, o: "", casa: "" }; }
function slipCalc() {
  const known = slip.length > 0 && slip.every(l => typeof l.p === "number");
  let pM = known ? slip.reduce((a, l) => a * l.p, 1) : null;
  if (known && slip.length >= 2 && !slip.some(l => l.lad) && slip.every(l => l.t !== "libre" && l.gid) && slip.every(l => LOGS[String(l.gid)])) { const C = comboCalc(slip); if (C.pc !== undefined && !C.sinDatos) pM = C.pc; }
  const all = slip.length > 0 && slip.every(l => parseFloat(l.o) > 1), oT = all ? slip.reduce((a, l) => a * parseFloat(l.o), 1) : 0;
  const pA = all && known ? slip.reduce((a, l) => a * (0.5 * l.p + 0.5 / (parseFloat(l.o) * 1.05)), 1) : 0;
  return { pM, known, all, oT, pA, ev: all && known ? pA * oT - 1 : null }; }
function slipWarn() {   // solo avisa cuando dos selecciones están ligadas de verdad (mismos números o correlación clara)
  if (slip.some(l => l.lad)) return [];
  const w = [], nba = slip.filter(l => l.t !== "libre" && l.gid && l.sk), tx = l => esc(l.j.split(" ").slice(-1)[0]) + " " + esc(statTxt(l.st || "")).toLowerCase();
  let falta = false;
  for (let i = 0; i < nba.length; i++) for (let k = i + 1; k < nba.length; k++) {
    const a = nba[i], b = nba[k]; if (String(a.gid) !== String(b.gid)) continue;
    const ca = COMB[a.sk] || [a.sk], cb = COMB[b.sk] || [b.sk], mismo = a.j === b.j && a.eq === b.eq;
    if (mismo && (a.sk === b.sk || ca.some(x => cb.includes(x)))) {
      w.push("<b>" + tx(a) + "</b> y <b>" + tx(b) + "</b> cuentan los mismos números" + (a.sk === b.sk ? "" : " (una incluye a la otra)") + ": van casi juntas, así que no multipliques sus probabilidades."); continue; }
    if (!LOGS[a.gid]) { falta = true; continue; }
    const r = rhoPar(a, b).r, ef = r * (a.lado === b.lado ? 1 : -1);
    if (Math.abs(r) < 0.3) continue;   // asistencias + robos, puntos de dos rivales…: casi independientes, sin aviso
    w.push("<b>" + tx(a) + "</b> y <b>" + tx(b) + "</b> suelen ir " + (r > 0 ? "a la par" : "al revés") + " (correlación " + r.toFixed(2).replace(".", ",") + "): " +
      (ef > 0 ? "si sale una, es más fácil que salga la otra. La combinada es algo más probable que multiplicar." : "si sale una, cuesta más que salga la otra. La combinada es menos probable de lo que parece.")); }
  if (falta) { const gs = [...new Set(nba.map(l => String(l.gid)))].filter(g => !LOGS[g]); Promise.all(gs.map(loadLog)).then(() => { if (slipOpen) renderKeep(); }); }
  if (slip.length > 4) w.push("Con más de 4 selecciones la probabilidad cae mucho: cada pata extra multiplica el riesgo.");
  return w; }
function slipBar() { const c = slipCalc();
  const esc_ = slip.some(l => l.lad);
  const vivas = slip.filter(l => l.gid && enJuego(l.gid)).map(evalLive);
  if (vivas.length) { if (Date.now() - liveAt > 35e3) setTimeout(refreshLive, 0);
    const ok = vivas.filter(x => x.est === "ok").length, ko = vivas.filter(x => x.est === "ko").length;
    return '<span class="n">' + slip.length + "</span><b>" + (esc_ ? "Escalera" : slip.length > 1 ? "Combinada" : "Tu pick") + ' en directo</b><span class="m"><em class="pos">' + ok + " entran</em> · <em class=\"neg\">" + ko + " caídas</em> · " + (slip.length - ok - ko) + " por decidir</span>" + '<i aria-hidden="true">' + (slipOpen ? "▼" : "▲") + "</i>"; }
  return '<span class="n">' + slip.length + "</span><b>" + (esc_ ? "Escalera" : slip.length > 1 ? "Combinada" : "Tu pick") + "</b>" + (verificable(slip) ? "" : '<span class="m">sin verificar</span>') + (c.known && !esc_ ? '<span class="m">prob. <em style="color:' + pcol(c.pM) + '">' + (c.pM * 100).toFixed(c.pM < .1 ? 1 : 0) + "%</em></span><span class=\"m\">justa <em>" + (1 / c.pM).toFixed(2) + "</em></span>" : "") +
    (c.all && !esc_ ? '<span class="m">cuota <em>' + c.oT.toFixed(2) + "</em></span>" : "") + '<i aria-hidden="true">' + (slipOpen ? "▼" : "▲") + "</i>"; }
function slipSum() { const c = slipCalc();
  if (slip.some(l => l.lad)) return '<p class="nx-fine" style="margin:0">Cada línea es una apuesta aparte con su importe. Se publica como escalera, sin cuota total.</p>';
  if (!c.known) return '<div class="nx-ssum two"><div><b>' + (c.all ? c.oT.toFixed(2) : "—") + "</b>cuota total</div><div><b>" + slip.length + "</b>selecciones</div></div>" +
    (rk() < 2 ? '<p class="nx-fine" style="margin:8px 0 0">El % del modelo de cada selección está en <button class="nx-link" type="button" data-nxlogin="1">tu cuenta</button>.</p>' : "");
  return '<div class="nx-ssum"><div><b style="color:' + pcol(c.pM) + '">' + (c.pM * 100).toFixed(1) + "%</b>prob. del modelo</div><div><b>" + (1 / c.pM).toFixed(2) + "</b>cuota justa</div><div><b>" + (c.all ? c.oT.toFixed(2) : "—") + "</b>tu cuota total</div>" +
    "<div><b class=\"" + (c.ev === null ? "" : c.ev > 0 ? "pos" : "neg") + '">' + (c.ev === null ? "—" : (c.ev > 0 ? "+" : "") + (c.ev * 100).toFixed(1) + "%") + "</b>valor (ajustado)</div></div>" +
    (c.all ? "" : '<p class="nx-fine" style="margin:8px 0 0">Pon la cuota de tu casa en cada selección y calculo la cuota total y si tiene valor.</p>'); }
function slipHTML() {
  if (!slip.length) return "";
  let h = '<div class="nx-slip' + (slipOpen ? " open" : "") + '"><button type="button" class="nx-slip-bar" data-nxslip="1" aria-expanded="' + slipOpen + '">' + slipBar() + "</button>";
  if (slipOpen) {
    h += '<div class="nx-slip-p"><ul class="nx-legs">' + slip.map((l, i) => { const p = gameOf(l.gid), t = p ? p[l.eq] : null;
      if (l.t === "libre") return '<li class="nx-leg" style="--c1:#64748b"><div class="nx-av" aria-hidden="true">' + esc((l.sp || "🏈").split(" ")[0]) + '</div><div class="t"><b>' + esc(l.d) + "</b>" + (l.lad ? " · " + esc(l.st || "") : "") + "<small>" + esc((l.sp || "") + (l.ev ? " · " + l.ev : "")) + "</small></div>" +
        '<input class="nx-lo" data-li="' + i + '" type="text" inputmode="decimal" placeholder="Cuota" aria-label="Cuota" value="' + esc(l.o) + '"><button type="button" class="nx-x" data-nxrm="' + i + '" aria-label="Quitar">✕</button></li>';
      const lv = p && enJuego(l.gid) ? evalLive(l) : null;
      const lvTxt = lv ? '<span class="lv lv-' + lv.est + '"><b>' + (lv.v === null ? "–" : lv.v) + "</b> de " + String(l.linea).replace(".", ",") + " · " + esc(lv.txt || "") + (lv.g.estado === "in" ? " · " + esc(lv.g.txt || "") : "") + '<i style="width:' + lv.pc.toFixed(0) + '%"></i></span>' : "";
      return '<li class="nx-leg' + (lv ? " lv-" + lv.est : "") + '" style="--c1:' + esc(t ? t.c1 : "#334155") + '"><div class="nx-av" aria-hidden="true">' + avJ(l.j) + "</div><div class=\"t\">" + lvTxt + "<b>" + esc(l.j) + "</b> · " + ladoTxt(l.lado).toLowerCase() + " de " + l.linea + " " + esc(statTxt(l.st)) +
        "<small>" + esc(l.b + " @ " + l.a) + (typeof l.p === "number" ? ' · prob. <b style="color:' + pcol(l.p) + '">' + Math.round(l.p * 100) + "%</b> · rentable desde @" + (1.05 / l.p).toFixed(2) : "") + (l.casa ? " · " + esc(l.casa) : "") + (l.lad && l.stake ? " · meter " + eur(l.stake) : "") + "</small></div>" +
        '<input class="nx-lo" data-li="' + i + '" type="number" min="1.01" step="0.01" inputmode="decimal" placeholder="Cuota" aria-label="Cuota de ' + esc(l.j) + '" value="' + esc(l.o) + '"><button type="button" class="nx-x" data-nxrm="' + i + '" aria-label="Quitar">✕</button></li>'; }).join("") + "</ul>" +
      '<div id="nxSlipSum">' + slipSum() + "</div>" + slipWarn().map(w => '<p class="nx-warn">' + w + "</p>").join("") +
      '<div class="nx-acts" style="margin-top:12px"><button class="nx-btn gold" type="button" data-nxpub="1">Publicar en la comunidad</button><button class="nx-btn" type="button" data-nxcombi="1">Apuntar en mi bank</button><button class="nx-btn ghost" type="button" data-nxfoto="slip">' + IC("camera", "sm") + ' Exportar foto</button><button class="nx-btn ghost sm" type="button" data-nxclear="1">Vaciar</button></div>' + (slip.filter(l => l.t !== "libre").length >= 2 && !slip.some(l => l.lad) ? '<p style="margin:10px 0 0"><button class="nx-btn sm" type="button" data-nxv="combi">' + IC("target", "sm") + " Analizar la combinada con el modelo</button></p>" : "") + '' +
      '<p class="nx-fine" style="margin:10px 0 0">' + (verificable(slip) ? "Los picks NBA se corrigen solos cada mañana y cuentan para el ranking y tus puntos. Si un jugador no juega, la selección es nula." : "Los picks de otros deportes se publican como <b>sin verificar</b>: se ven en la comunidad pero no cuentan para el ranking ni los puntos (solo los NBA se corrigen solos).") + "</p></div>";
  }
  return h + "</div>"; }

/* ---------- jugadores (con % en Pro; sin plan, para montar picks) ---------- */
function lineOf(p, r, s) { const id = "l|" + plKey(p, r) + "|" + s; if (mem[id] !== undefined) return mem[id];
  const k = pickOf(p.id, r[0], STATS_BASE[s][0]); return k ? k.linea : linB(hasProj(r) ? r[4][s] : STATS_BASE[s][2], STATS_BASE[s][0]); }
function searchList() {
  const ps = allPlayers(), qq = norm(q.trim());
  if (!ps.length) return '<p class="nx-mu">Aún no hay partidos cargados para esta noche.</p>';
  const item = ({ p, r }) => { const t = p[r[1]] || {}, riv = r[1] === p.local ? "vs " + p.visitante : "@ " + p.local;
    return '<button type="button" class="nx-pl" data-nxpl="' + esc(plKey(p, r)) + '" style="--c1:' + esc(t.c1) + ";--c2:" + esc(t.c2) + '"><span class="nx-av" aria-hidden="true">' + avJ(r[0], r[1]) + "</span><span><b>" + esc(r[0]) + "</b><small>" + esc(r[1] + " " + riv + (hasProj(r) ? " · " + Math.round(r[2]) + " min · " + r[4][0].toFixed(1) + " pts" : "") + (empezado(p) ? " · empezado" : "")) + "</small></span></button>"; };
  if (qq.length < 2) { const top = hasProj(ps[0]?.r) ? ps.slice().sort((a, b) => b.r[4][4] - a.r[4][4]).slice(0, 12) : ps.slice(0, 12);
    return '<p class="nx-cap" style="margin:4px 0 8px">' + (hasProj(ps[0]?.r) ? "Los más destacados esta noche" : "Algunos jugadores de esta noche") + '</p><div class="nx-pls">' + top.map(item).join("") + "</div>"; }
  const m = ps.filter(({ p, r }) => norm(r[0]).includes(qq) || norm(r[1]) === qq || norm((p[r[1]] || {}).nombre || "").includes(qq)).slice(0, 18);
  return m.length ? '<div class="nx-pls">' + m.map(item).join("") + "</div>" : '<p class="nx-mu">Nadie con ese nombre juega esta noche (o no entra en la rotación).</p>'; }
function ringBig(p, lbl) { const r = 48, c = 2 * Math.PI * r;
  return '<div class="nx-ring big" role="img" aria-label="' + lbl + " " + Math.round(p * 100) + '%"><svg width="116" height="116" viewBox="0 0 116 116"><circle cx="58" cy="58" r="' + r + '" stroke="rgba(255,255,255,.09)" stroke-width="10" fill="none"/><circle cx="58" cy="58" r="' + r + '" stroke="' + pcol(p) + '" stroke-width="10" fill="none" stroke-linecap="round" stroke-dasharray="' + (c * p).toFixed(1) + " " + c.toFixed(1) + '"/></svg><b>' + Math.round(p * 100) + "%</b></div>"; }
function sidesHTML(p, r, s) {
  const [sk, nombre] = STATS_BASE[s], line = lineOf(p, r, s), pr = hasProj(r) ? probs(r[4][s], line, s) : null, key = plKey(p, r) + "|" + s;
  const card = lado => { const pp = pr ? (lado === "MÁS" ? pr.over : pr.under) : null, on = legOn(legId(p.id, r[0], sk, lado), line);
    return '<div class="nx-side-c' + (on ? " on" : "") + (pp !== null && pp >= .5 ? " fav" : "") + (pp === null ? " np" : "") + '">' + (pp !== null ? ringBig(pp, ladoTxt(lado)) : '<div class="nx-ring big nx-lk" aria-hidden="true">'+IC("lock")+'<small>% en Pro</small></div>') +
      '<div class="tx"><span>' + ladoTxt(lado).toUpperCase() + " DE</span><strong>" + line + "</strong><em>" + esc(nombre.toLowerCase()) + "</em>" + (pp !== null ? "<small>rentable desde <b>@" + (1.05 / Math.max(pp, .01)).toFixed(2) + "</b> · justa " + (1 / Math.max(pp, .01)).toFixed(2) + "</small>" : "") + "</div>" +
      '<button type="button" class="nx-btn ' + (on ? "" : "ghost ") + 'sm" data-nxadd="' + esc(key + "|" + lado) + '" aria-pressed="' + on + '">' + (on ? "✓ En tu boleto" : "＋ Añadir al boleto") + "</button></div>"; };
  return card("MÁS") + card("MENOS"); }
function distHTML(p, r, s) {
  if (!hasProj(r)) return "";
  const mu = r[4][s], line = lineOf(p, r, s), lo = quant(mu, s, .02), hi = Math.max(quant(mu, s, .98), Math.ceil(line) + 1), pm = pmfs(mu, PRO.stats[s][2], hi);
  const xs = []; for (let x = lo; x <= hi; x++) xs.push(x); const step = xs.length > 34 ? Math.ceil(xs.length / 34) : 1;
  const bins = []; for (let i = 0; i < xs.length; i += step) { const g = xs.slice(i, i + step); bins.push({ a: g[0], b: g[g.length - 1], v: g.reduce((t, x) => t + pm[x], 0) }); }
  const mx = Math.max(...bins.map(x => x.v));
  return '<p class="nx-cap" style="margin:0 0 8px">Cómo de probable es cada resultado · <span style="color:var(--nx-g)">■</span> supera la línea ' + line + '</p><div class="nx-dist" role="img" aria-label="Distribución de la proyección">' +
    bins.map(x => '<div title="' + (x.a === x.b ? x.a : x.a + "–" + x.b) + ": " + (x.v * 100).toFixed(1) + '%"><u style="height:' + Math.max(x.v / mx * 100, 2) + "%;background:" + (x.a > line ? "var(--nx-g)" : "rgba(255,255,255,.16)") + '"></u><span>' + (x.a % (step > 1 ? step * 2 : (xs.length > 18 ? 2 : 1)) === 0 || x === bins[0] ? x.a : "") + "</span></div>").join("") + "</div>"; }
function allStHTML(p, r) {
  return STATS_BASE.slice(0, nSt()).map((st_, s) => { const line = lineOf(p, r, s), pr = hasProj(r) ? probs(r[4][s], line, s) : null, on = s === pStat;
    return '<button type="button" class="nx-st' + (on ? " on" : "") + '" data-nxps="' + s + '" aria-pressed="' + on + '"><b>' + esc(st_[1]) + "</b><span>" + (pr ? "proy. " + r[4][s].toFixed(1) + " · " : "") + "línea " + line + "</span>" +
      (pr ? '<i style="color:' + pcol(pr.over) + '">Más ' + Math.round(pr.over * 100) + '%</i><i style="color:' + pcol(pr.under) + '">Menos ' + Math.round(pr.under * 100) + "%</i>" : '<i class="nx-mu">Más / Menos</i>') + "</button>"; }).join(""); }
/* volver: al abrir un jugador (o el análisis) se guarda dónde estabas */
const NAV = [];
const NAV_TXT = { partido: "al partido", hoy: "a los partidos", combi: "a la combinada", partidos: "al partido", analisis: "al análisis", picks: "a los picks", feed: "a la comunidad", ranking: "al ranking", directo: "al directo", jugadores: "al jugador anterior", perfil: "al perfil", noticias: "a las noticias", resultados: "a los resultados" };
function navPush() { NAV.push({ view, sel, anSel, anTab, anEq, anGrp, pSel, pStat, perfilUid, y: window.scrollY }); if (NAV.length > 20) NAV.shift();
  try { history.pushState({ nx: NAV.length }, ""); } catch (e) {} }
function navBack(fromPop) { const s_ = NAV.pop(); if (!s_) return false;
  ({ view, sel, anSel, anTab, anEq, anGrp, pSel, pStat, perfilUid } = s_); renderApp(); window.scrollTo(0, s_.y || 0);
  if (!fromPop) { navSkip = true; try { history.back(); } catch (e) { navSkip = false; } } return true; }
let navSkip = false;
window.addEventListener("popstate", () => { if (navSkip) { navSkip = false; return; } if (NAV.length && APP.tab === "nba") navBack(true); });
const volverHTML = () => NAV.length ? '<p style="margin:0 0 12px"><button class="nx-btn ghost sm" type="button" data-nxvolver="1">← Volver ' + (NAV_TXT[NAV[NAV.length - 1].view] || "atrás") + "</button></p>" : "";
function playerHTML() {
  const { p, r } = findPl(pSel); if (!r) return "";
  const t = p[r[1]] || {}, rv = r[1] === p.local ? p.visitante : p.local, home = r[1] === p.local, s = pStat, [sk, nombre] = STATS_BASE[s], pj = hasProj(r), k = MVP ? pickOf(p.id, r[0], sk) : null;
  let h = volverHTML() + '<div class="nx-plh big" style="--c1:' + esc(t.c1) + ";--c2:" + esc(t.c2) + '"><label class="nx-av nx-avf" title="Poner su cara (solo en este dispositivo)">' + avJ(r[0], r[1]) + '<input type="file" accept="image/*" class="sr-only" data-caraj="' + esc(r[0]) + '" aria-label="Poner la cara de ' + esc(r[0]) + '"></label>' + "<div><h3" + (r[0].length > 17 ? ' class="lg"' : "") + ">" + esc(r[0]) + "</h3><p>" + esc(t.nombre || r[1]) + " · " + (home ? "en casa contra " : "fuera contra ") + esc((p[rv] || {}).nombre || rv) + (empezado(p) ? " · ya ha empezado" : "") + "</p></div>" +
    (pj ? '<div class="nx-plf"><div><b>' + Math.round(r[2]) + "</b>min previstos</div><div><b>" + r[3] + "%</b>que juegue</div><div><b>" + r[4][0].toFixed(1) + "</b>puntos</div><div><b>" + r[4][1].toFixed(1) + "</b>rebotes</div><div><b>" + r[4][2].toFixed(1) + "</b>asistencias</div></div>" : "") + "</div>";
  h += '<div class="nx-chips nx-chips-big" role="group" aria-label="Estadística">' + STATS_BASE.slice(0, nSt()).map((x, i) => '<button type="button" data-nxps="' + i + '" aria-pressed="' + (i === s) + '">' + esc(x[1]) + "</button>").join("") + "</div>";
  h += '<div class="nx-big"><div class="nx-big-top">' + (pj ? '<div class="nx-proj"><span>Proyección de ' + esc(nombre.toLowerCase()) + "</span><b>" + r[4][s].toFixed(1) + "</b><small>8 de cada 10 noches, entre " + quant(r[4][s], s, .1) + " y " + quant(r[4][s], s, .9) + "</small>" +
      (k ? '<span class="nx-tag gold">⭐ Pick del modelo: ' + ladoTxt(k.lado).toLowerCase() + " de " + k.linea + "</span>" : "") + (FIAB_BAJA[sk] ? '<span class="nx-tag">el modelo falla más en esta estadística</span>' : "") + "</div>"
      : '<div class="nx-proj"><span>' + esc(nombre) + '</span><b style="font-size:40px">Tu pick</b><small>Elige la línea de tu casa y si crees que hará más o menos.</small><button class="nx-tag gold nx-tagbtn" type="button" data-nxlogin="1">Proyección y % del modelo con tu cuenta</button></div>') +
    '<div class="nx-lnbox"><label for="nxLiBig">Línea de tu casa</label><div class="nx-step"><button type="button" data-nxstep="-1" aria-label="Bajar línea">−</button><input id="nxLiBig" class="nx-li" type="number" step="1" min="0.5" inputmode="decimal" value="' + lineOf(p, r, s) + '"><button type="button" data-nxstep="1" aria-label="Subir línea">+</button></div><small>Pon la línea que ves en tu casa de apuestas</small></div></div>' +
    '<div class="nx-sides" id="nxSides">' + sidesHTML(p, r, s) + '</div><div id="nxDistBox">' + distHTML(p, r, s) + "</div>" + (k ? spark(k) : "") + "</div>";
  h += '<div id="nxLad">' + ladHTML(p, r, s) + "</div>";
  h += '<div id="nxHist">' + histHTML(p, r, s) + "</div>";
  h += '<div class="nx-sec" style="margin-top:22px"><h3>Todas sus estadísticas</h3><small>toca una para verla en grande</small></div><div class="nx-sts" id="nxAllSt">' + allStHTML(p, r) + "</div>";
  return h; }

/* ---------- piezas de picks ---------- */
const COURT = '<svg class="nx-court" viewBox="0 0 420 300" fill="none" stroke="#fff" stroke-width="3" aria-hidden="true"><rect x="10" y="10" width="400" height="280" rx="6"/><line x1="210" y1="10" x2="210" y2="290"/><circle cx="210" cy="150" r="46"/><path d="M10 60h80v180H10M410 60h-80v180h80"/><path d="M90 104a46 46 0 0 1 0 92M330 104a46 46 0 0 0 0 92"/><path d="M10 34c170 0 170 232 0 232M410 34c-170 0 -170 232 0 232"/></svg>';
function ring(p) { const r = 36, c = 2 * Math.PI * r, col = p >= .62 ? "var(--nx-g)" : p >= .56 ? "var(--nx-gold)" : "var(--nx-or2)";
  return '<div class="nx-ring" role="img" aria-label="Probabilidad del modelo ' + Math.round(p * 100) + '%"><svg width="86" height="86" viewBox="0 0 86 86"><circle cx="43" cy="43" r="' + r + '" stroke="rgba(255,255,255,.09)" stroke-width="8" fill="none"/><circle cx="43" cy="43" r="' + r + '" stroke="' + col + '" stroke-width="8" fill="none" stroke-linecap="round" stroke-dasharray="' + (c * p).toFixed(1) + " " + c.toFixed(1) + '"/></svg><b>' + Math.round(p * 100) + "%</b><span>modelo</span></div>"; }
function spark(k) { const mx = Math.max(k.linea * 1.5, ...k.ult5.map(u => u.v), 1);
  return '<div><p class="nx-cap">Últimos 5 partidos · línea ' + k.linea + '</p><div class="nx-spark" role="img" aria-label="Últimos 5 partidos frente a la línea">' + k.ult5.map(u => { const ok = k.lado === "MÁS" ? u.v > k.linea : u.v < k.linea;
    return "<div><em>" + u.v + '</em><span class="bx"><u style="height:' + Math.max(u.v / mx * 100, 4) + "%;background:" + (ok ? "var(--nx-g)" : "var(--nx-r)") + '"></u><s style="bottom:' + (k.linea / mx * 100) + '%"></s></span>' + esc(u.rival) + "</div>"; }).join("") + "</div></div>"; }
const cuotasLinea = k => (k.cuotas || []).filter(c => c.linea === k.linea && c.lado === k.lado).sort((a, b) => b.cuota - a.cuota);
function oddsInfo(k) {   // sin cuotas de casas: la mínima a partir de la cual el pick tiene valor
  return '<p class="nx-min2">Merece la pena si tu casa paga <b>@' + k.minima.toFixed(2) + "</b> o más</p>"; }
function card(k, i, p, showGame) { const t = p[k.equipo] || {}, key = pickKey(k, p), on = legOn(legFromPick(k, p).id, k.linea);
  const ab = WHY.has(key), est = k.estado;
  const estH = est === "confirmado" ? '<p class="nx-est-p ok">' + IC("check", "sm") + " Confirmado " + (k.con_tit ? "con los titulares" : "con el último parte") + (k.prob_def ? " · ahora " + Math.round(k.prob_def * 100) + " %" : "") + "</p>"
    : est === "retirado" ? '<p class="nx-est-p ko">' + IC("lock", "sm") + " Retirado antes del partido: " + esc(k.motivo || "") + ". No cuenta en el histórico.</p>"
    : est === "nuevo" ? '<p class="nx-est-p nw">' + IC("bolt", "sm") + " Nuevo " + (k.con_tit ? "con los titulares" : "con el último parte") + "</p>" : "";
  return '<article class="nx-pick' + (ab ? " open" : "") + (est === "retirado" ? " retirado" : "") + '" style="--c1:' + esc(t.c1) + ";--c2:" + esc(t.c2) + '" data-key="' + esc(key) + '">' +
    '<div class="nx-who"><div class="nx-av" aria-hidden="true">' + avJ(k.jugador, k.equipo) + "</div><div><h4>" + esc(k.jugador) + "</h4><small>" + esc(t.nombre) + " · " + esc(k.pos) + " · " + k.min + " min" + (showGame ? " · " + esc(p.visitante + " @ " + p.local) : "") + "</small></div>" + (i !== null ? '<span class="nx-rank">#' + (i + 1) + "</span>" : "") + "</div>" +
    estH + '<div class="nx-main"><div class="nx-bet"><span class="lado">' + (k.lado === "MÁS" ? "Más de" : "Menos de") + "</span><strong>" + k.linea + '</strong><span class="st">' + esc(k.stat) + "</span>" + enB(k) + "</div>" + ring(k.prob) + "</div>" +
    '<dl class="nx-facts2"><div><dt>Proyección</dt><dd>' + k.proy + "</dd></div><div><dt>Su media</dt><dd>" + k.temp + "</dd></div><div><dt>La casa da</dt><dd>" + Math.round(k.prob_casa * 100) + " %</dd></div></dl>" +
    casasHTML(k) + oddsInfo(k) + riesgoHTML(k, p) +
    '<div class="nx-acts"><button class="nx-btn" type="button" data-nxbet="' + esc(key) + '">Apuntar en mi bank</button><button class="nx-btn ghost sm' + (on ? " on" : "") + '" type="button" data-nxleg="' + esc(key) + '" aria-pressed="' + on + '">' + (on ? "En tu boleto" : "Al boleto") + '</button><button class="nx-btn ghost sm" type="button" data-nxwhy="1" aria-expanded="' + ab + '">' + (ab ? "Ocultar el porqué" : "Ver el porqué") + "</button>" + (showGame && rk() >= 2 ? '<button class="nx-btn ghost sm" type="button" data-nxgo="' + esc(p.id) + '">Partido</button>' : "") + "</div>" +
    '<div class="nx-why">' + (ab ? pickAnalisisHTML(k, p) : "") + "</div></article>"; }
/* análisis de un pick, dentro de su tarjeta: últimos 10, por qué, cara a cara con el rival y motivos */
const WHY = new Set();
const POS_K = { "Base/escolta": "G", "Alero": "F", "Pívot": "C" }, POS_TXT = { G: "bases y escoltas", F: "aleros", C: "pívots" };
function pickAnalisisHTML(k, p) {
  const leg = { gid: p.id, j: k.jugador, eq: k.equipo, sk: k.statk, st: k.stat, lado: k.lado, linea: k.linea }, mas = k.lado === "MÁS";
  const d = ULT ? legDatos(leg, { prob: k.prob, proy: k.proy }) : null, R = k.equipo === p.local ? p.visitante : p.local;
  let h = '<div class="nx-pa">';
  // 1. últimos 10
  if (d && d.vals) { const mx = Math.max(...d.vals, d.L * 1.3, 1);
    h += '<div class="nx-pa-h"><b>Últimos ' + d.n + ' partidos</b><span class="' + (d.hits / d.n >= .6 ? "pos" : d.hits / d.n < .5 ? "neg" : "") + '">' + d.hits + "/" + d.n + " (" + Math.round(d.hits / d.n * 100) + "%)</span></div>" +
      '<div class="nx-pa-bars" role="img" aria-label="Últimos ' + d.n + ' partidos frente a la línea ' + d.L + '">' + d.vals.map((v, i) => '<div><em>' + v + '</em><span><u class="' + (d.ok[i] ? "ok" : "ko") + '" style="height:' + Math.max(4, v / mx * 100) + '%"></u><i style="bottom:' + (d.L / mx * 100) + '%"></i></span><small>' + esc((d.rv || [])[i] || "") + "</small></div>").join("") +
      "</div>"; }
  else if (!ULT) h += '<p class="nx-mu">Cargando sus últimos partidos…</p>' + spark(k);
  else h += spark(k);
  // 2. por qué
  const por = d && d.por ? d.por.slice() : [];
  if (por.length) h += '<h5>Por qué</h5><p class="nx-pa-por">' + esc(por.join(" ")) + "</p>";
  // 3. cara a cara (Pro)
  const A = AN?.partidos?.[p.id];
  if (rk() >= 2 && A) { const eR = A.equipos[R] || {}, it = [], pos = POS_K[k.pos], J = (A.jugadores || []).find(j => j.n === k.jugador);
    const bien = x => (x ? (mas ? "g" : "r") : (mas ? "r" : "g"));
    if (pos && eR.pos && eR.pos[pos]) { const e = eR.pos[pos]; if (e.rk <= 10 || e.rk >= 21) it.push([e.rk <= 10 ? bien(true) : bien(false), R + " es el " + e.rk + "º equipo que más puntos concede a " + POS_TXT[pos] + " (" + n1(e.pts36) + " por 36 min)."]); }
    if (["fg3m"].includes(k.statk) && eR.t3_conc_rk) it.push([eR.t3_conc_rk <= 10 ? bien(true) : eR.t3_conc_rk >= 21 ? bien(false) : "", R + " concede " + n1(eR.t3_conc) + " triples por partido (" + eR.t3_conc_rk + "º que más)" + (eR.t3p_conc ? " y le meten un " + n1(eR.t3p_conc) + " %." : ".")]);
    if (["reb", "pra", "pr", "ra"].includes(k.statk) && eR.o_fgp_rk && (eR.o_fgp_rk <= 10 || eR.o_fgp_rk >= 21)) it.push([eR.o_fgp_rk <= 10 ? bien(true) : bien(false), "Contra " + R + " se tira al " + n1(eR.o_fgp) + " % (" + eR.o_fgp_rk + "ª mejor defensa de tiro): " + (eR.o_fgp_rk <= 10 ? "más fallos, más rebotes que repartir." : "menos fallos, menos rebotes que repartir.")]);
    if (A.pred) { const pr = A.pred, dif = Math.abs(pr.dif); it.push(["", "Partido previsto: " + p.visitante + " " + pr.visit + " – " + pr.local + " " + p.local + " · " + pr.posesiones + " posesiones (" + R + " juega al " + (eR.ritmo_rk || "—") + "º ritmo de la liga)."]);
      if (dif >= 10) it.push([bien(false), "Se espera una diferencia de " + n1(dif) + " puntos: riesgo de que los titulares descansen al final."]); }
    const df = J && (J.defs || []).find(x => x.rival); if (df) it.push(["", df.n + " es quien más le ha defendido esta temporada: " + df.pts + " pts en " + df.pos + " posesiones."]);
    (A.claves || []).filter(c => c.j === k.jugador).slice(0, 2).forEach(c => it.push(["", c.txt.replace(/^[^\wÁÉÍÓÚÑ¡¿]+/u, "")]));
    if (it.length) h += "<h5>Cara a cara con " + esc(R) + '</h5><ul class="nx-pa-cc">' + it.map(([c, t]) => '<li class="' + c + '">' + esc(t) + "</li>").join("") + "</ul>"; }
  else if (rk() < 2) h += '<p class="nx-fine" style="margin:10px 0 0">Con <button class="nx-link" type="button" data-nxlogin="1">tu cuenta</button> ves aquí el cara a cara con ' + esc(R) + ": defensa por posición, ritmo, marcador previsto y quién le defiende.</p>";
  // 4. motivos del modelo
  if (k.a_favor.length) h += '<h5>A favor</h5><ul class="f">' + k.a_favor.map(x => "<li>" + esc(x) + "</li>").join("") + "</ul>";
  if (k.en_contra.length) h += '<h5>En contra</h5><ul class="x">' + k.en_contra.map(x => "<li>" + esc(x) + "</li>").join("") + "</ul>";
  h += '<div class="nx-acts" style="margin-top:12px"><button class="nx-btn ghost sm" type="button" data-nxpl="' + esc(p.id + "|" + k.jugador) + '">' + IC("user", "sm") + " Ver jugador</button>" + (rk() >= 2 ? '<button class="nx-btn ghost sm" type="button" data-nxhan2="' + esc(p.id) + '">' + IC("bars", "sm") + " Análisis del partido</button>" : "") + "</div>";
  return h + "</div>"; }
function row(k, p) { const t = p[k.equipo], on = legOn(legFromPick(k, p).id, k.linea);
  return '<div class="nx-row" style="--c1:' + esc(t.c1) + ";--c2:" + esc(t.c2) + '"><div class="nx-av" aria-hidden="true">' + avJ(k.jugador, k.equipo) + "</div><div><b>" + esc(k.jugador) + "</b> · " + (k.lado === "MÁS" ? "más" : "menos") + " de " + k.linea + " " + esc(statTxt(k.stat)) + enB(k) +
    "<small>" + esc(t.nombre) + " · proyección " + k.proy + " · rentable desde @" + k.minima.toFixed(2) + '</small></div><div class="p">' + Math.round(k.prob * 100) + "%<small> prob.</small></div>" +
    '<div class="nx-rb"><button class="nx-btn sm" type="button" data-nxbet="' + esc(pickKey(k, p)) + '">Apuntar</button><button class="nx-btn ghost sm' + (on ? " on" : "") + '" type="button" data-nxleg="' + esc(pickKey(k, p)) + '" aria-pressed="' + on + '" aria-label="Añadir al boleto">' + (on ? "✓" : "+") + "</button></div></div>"; }
function tile(p, i) { const v = p[p.visitante], l = p[p.local], n = MVP ? (MVP.partidos[p.id] || []).length : 0;
  return '<button class="nx-tile" type="button" data-nxi="' + i + '" aria-label="' + esc(v.nombre + " en " + l.nombre) + '"><span class="t" style="background:linear-gradient(160deg,' + esc(v.c1) + "," + esc(v.c1) + " 70%," + esc(v.c2) + ' 180%)">' + esc(p.visitante) + "<small>" + esc(v.record) + '</small></span><i>@</i><span class="t" style="background:linear-gradient(160deg,' + esc(l.c1) + "," + esc(l.c1) + " 70%," + esc(l.c2) + ' 180%)">' + esc(p.local) + "<small>" + esc(l.record) + "</small></span>" +
    '<span class="np">' + (MVP ? n + " picks · " : "") + (p.jugadores?.length || 0) + " jugadores proyectados</span></button>"; }
function side(t, home) { return '<div class="nx-side" style="background:linear-gradient(160deg,' + esc(t.c1) + " 0," + esc(t.c1) + " 60%," + esc(t.c2) + ' 170%)"><div class="rec">' + (home ? "Local" : "Visitante") + " · " + esc(t.record) + "</div><h3>" + esc(t.nombre) + "</h3>" +
  '<div class="nx-streak" aria-label="Últimos 5 partidos">' + t.racha.map(r => '<b class="' + (r === "V" ? "v" : "") + '">' + esc(r) + "</b>").join("") + "</div>" +
  '<div class="nx-nums"><div><b>' + t.pf5 + "</b>anota (últ. 5)</div><div><b>" + t.pc5 + "</b>recibe (últ. 5)</div><div><b>" + t.pf + "</b>media temporada</div></div>" +
  '<div class="nx-out">' + (t.bajas.length ? "<b>Bajas:</b> " + esc(t.bajas.join(", ")) : "Sin bajas importantes") + (t.dudas.length ? "<br><b>Dudas:</b> " + esc(t.dudas.join(", ")) : "") + "</div></div>"; }
function prow(r) { const s = st, mu = r[4][s], id = "t|" + r[0] + "|" + s, sv = mem[id] || {}, line = sv.l !== undefined ? sv.l : linB(mu, STATS_BASE[s][0]), p = probs(mu, line, s), odd = parseFloat(sv.o);
  let val = ""; if (odd > 1) { const ev = p.over * odd + p.push - 1; val = '<span class="' + (ev > 0 ? "pos" : "neg") + '">' + (ev > 0 ? "+" : "") + (ev * 100).toFixed(1) + "%</span>"; }
  const L = ["Jugador", "Min", "Juega", "Proyección", "Rango 80%", "Línea", "Prob. más", "Justa más", "Justa menos", "Tu cuota", "Valor"];
  const td = (i, h, c) => '<td data-l="' + L[i] + '"' + (c ? ' class="' + c + '"' : "") + ">" + h + "</td>";
  return '<tr data-id="' + esc(id) + '">' + td(0, '<button type="button" class="nx-link" data-nxpl="' + esc(plKey(PRO.partidos[sel], r)) + '"><b>' + esc(r[0]) + "</b></button><small>" + esc(r[1]) + "</small>") + td(1, Math.round(r[2])) + td(2, r[3] + "%") + td(3, mu.toFixed(1), "big") + td(4, quant(mu, s, .1) + "–" + quant(mu, s, .9)) +
    td(5, '<input class="li" type="number" step="1" min="0.5" inputmode="decimal" aria-label="Línea" value="' + line + '">') + td(6, Math.round(p.over * 100) + "%") + td(7, (1 / p.over).toFixed(2)) + td(8, (1 / p.under).toFixed(2)) +
    td(9, '<input class="od" type="number" step="0.01" min="1" inputmode="decimal" aria-label="Tu cuota" placeholder="1.85" value="' + esc(sv.o || "") + '">') + td(10, val) + "</tr>"; }

/* ---------- planes y candados ---------- */
const BIZ = (window.RT_CONFIG || {}).bizum || {};
const bizTel = () => String(BIZ.telefono || "").replace(/\s+/g, "");
const bizOn = () => /^\+?\d{9,12}$/.test(bizTel());
const pagosOn = () => !!(CFG.premiumPrice || CFG.proPrice || CFG.mvpPrice) || bizOn();   // sin price_ ni Bizum en config.js → aún no se cobra
const PAGO_PRONTO = "El pago todavía no está disponible.";
const PLANES = {
  premium: { n: "Premium", precio: () => CFG.premiumLabel, items: ["Tu <b>bank</b> completo: apuntar apuestas, historial, números, calendario…", "Los <b>3 mejores picks</b> de cada noche", "Resultados del modelo, día a día"] },
  pro: { n: "Pro", precio: () => CFG.proLabel, items: ["Todo lo de Premium", "Cada partido: forma, H2H, bajas y proyecciones", "<b>Análisis</b>: ritmo, defensa del triple, efecto estrella y quién defiende a quién", "Buscador con el <b>% de cada línea</b> y la cuota mínima rentable", "<b>Sin anuncios</b>"] },
  mvp: { n: "MVP", precio: () => CFG.mvpLabel, items: ["Todo lo de Pro", "<b>Todos los picks</b> recomendados, con motivos", "Apuntar cualquier pick en tu bank con un toque"] } };
function plansHTML(desde) {
  if (GRATIS) return user ? '<p class="nx-mu">Millie es gratis: con tu cuenta lo tienes todo.</p>' : '<p><button class="nx-btn" type="button" data-nxlogin="1">Entrar con Google</button></p>';
  const min = Math.max(rk() + 1, RANK[desde || "premium"] || 1);
  const pr = pruebaHTML();
  const ks = ["premium", "pro", "mvp"].filter(k => RANK[k] >= min);
  if (!ks.length) return '<p class="nx-mu">Ya tienes el plan más completo.</p>';
  return pr + (BIZPEND ? '<p class="nx-aviso-biz">Tu Bizum para <b>' + esc(PLANES[BIZPEND.plan]?.n || "") + "</b> está pendiente de activar. Te lo activamos en cuanto lo veamos.</p>" : "") + '<div class="nx-plans">' + ks.map(k => { const P = PLANES[k], top = k === "mvp";
    return '<div class="nx-planc' + (top ? " mvp" : k === "pro" ? " pro" : "") + '"><h4>' + P.n + "" + '</h4><div class="pr"><b>' + esc(P.precio()) + "</b> /mes</div><ul>" + P.items.map(x => "<li>" + x + "</li>").join("") +
      "</ul>" + (pagosOn() ? '<button class="nx-btn ' + (top ? "gold" : k === "pro" ? "" : "ghost") + '" type="button" data-nxsub="' + k + '">' + (role ? "Pasar a " : "Hazte ") + P.n + "</button>"
        : k === "premium" && pruebaBtnOk() ? '<button class="nx-btn" type="button" data-nxprueba="1">Probar 7 días gratis</button>'
        : '<span class="nx-pronto">Pago disponible muy pronto</span>') + "</div>"; }).join("") + "</div>" +
    (pagosOn() ? '<p class="nx-fine">' + (CFG.premiumPrice || CFG.proPrice || CFG.mvpPrice ? "Pago seguro con Stripe. Cancela cuando quieras." : "Pago por Bizum: 30 días por pago, no se renueva solo.") + donaLink() + ' Son estimaciones estadísticas: no garantizan ganancias. Solo +18. ¿Tienes un código? <button class="nx-link" type="button" data-nxcfg="1">Canjéalo en Ajustes</button></p>'
      : '<p class="nx-fine">' + donaLink() + PAGO_PRONTO + (pruebaBtnOk() ? " Mientras tanto puedes probar Premium 7 días gratis, sin tarjeta." : "") + " Son estimaciones estadísticas: no garantizan ganancias. Solo +18. ¿Tienes un código? <button class=\"nx-link\" type=\"button\" data-nxcfg=\"1\">Canjéalo en Ajustes</button></p>"); }
function lockHTML(texto, plan, sub) {   // sin tarjetas falsas desenfocadas: se dice qué hay y cuánto cuesta
  if (GRATIS) return '<div class="nx-lock2"><b>Entra para verlo</b><p>' + esc(sub || "Con tu cuenta de Google lo ves todo, gratis.") + '</p><div class="nx-acts"><button class="nx-btn" type="button" data-nxlogin="1">Entrar con Google</button></div></div>';
  return '<div class="nx-lock2"><b>' + esc(texto) + "</b>" + (sub ? "<p>" + esc(sub) + "</p>" : "") + '<div class="nx-acts">' +
    (pruebaBtnOk() && plan === "premium" ? '<button class="nx-btn" type="button" data-nxprueba="1">Probar 7 días gratis</button>' : "") +
    (pagosOn() ? '<button class="nx-btn ' + (pruebaBtnOk() && plan === "premium" ? "ghost" : "gold") + '" type="button" data-nxsub="' + plan + '">' + (role ? "Pasar a " : "Hazte ") + PLANES[plan].n + " · " + esc(PLANES[plan].precio()) + "/mes</button>"
      : '<span class="nx-pronto">' + PLANES[plan].n + " · " + esc(PLANES[plan].precio()) + "/mes · pago disponible muy pronto</span>") + "</div></div>"; }

/* ---------- Pago por Bizum (manual): el usuario avisa y el admin activa 30 días desde Admin ---------- */
let BIZPEND = null;   // solicitud propia pendiente
const bizRef = () => "MP-" + String(user?.uid || "").slice(0, 6).toUpperCase();
const DONA = () => bizOn() && BIZ.donaciones !== false;
function donaLink() { return DONA() ? '<button type="button" class="nx-link" data-nxdona="1">¿Te ayuda Millie? Apóyala con un Bizum.</button> ' : ""; }
async function loadBizPend() {
  if (!user || !bizOn()) { BIZPEND = null; return; }
  try { const F = await fs(), d = await F.getDoc(F.doc(APP.fbDb, "pagos_bizum", user.uid)); BIZPEND = d.exists() && d.data().estado === "pendiente" ? d.data() : null; } catch (e) { BIZPEND = null; } }
function bizBox(titulo, cuerpo, acciones) {
  const old = $("nxBiz"); if (old) old.remove();
  const box = document.createElement("div"); box.id = "nxBiz"; box.className = "nx-fotobox"; box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-labelledby", "nxBizT");
  box.innerHTML = '<div class="in nx-edad"><div class="hd"><b id="nxBizT">' + titulo + "</b></div>" + cuerpo + '<div class="nx-acts">' + acciones + '<button type="button" class="nx-btn ghost" data-biz="no">Cerrar</button></div></div>';
  document.body.appendChild(box);
  const cerrar = () => box.remove();
  box.querySelector("[data-biz=no]").addEventListener("click", cerrar);
  box.addEventListener("keydown", e => { if (e.key === "Escape") cerrar(); });
  box.querySelectorAll("[data-bizcopy]").forEach(b => b.addEventListener("click", () => { try { navigator.clipboard.writeText(b.dataset.bizcopy); b.textContent = "Copiado"; } catch (e) {} }));
  (box.querySelector(".nx-btn") || box).focus();
  return box; }
const bizFila = (et, v) => '<p class="nx-bizrow"><span>' + et + "</span><b>" + esc(v) + '</b><button type="button" class="nx-link" data-bizcopy="' + esc(v) + '">Copiar</button></p>';
async function bizumDialog(plan) {
  await loadBizPend();
  const P = PLANES[plan], ref = bizRef();
  if (BIZPEND) { bizBox("Bizum pendiente de activar", "<p>Ya nos avisaste de un Bizum para <b>" + esc(PLANES[BIZPEND.plan]?.n || BIZPEND.plan) + "</b> (" + esc(BIZPEND.ref) + "). En cuanto lo veamos te activamos el plan 30 días. Normalmente en unas horas.</p>", ""); return; }
  const box = bizBox("Pagar " + P.n + " con Bizum",
    "<p>1. Envía un Bizum de <b>" + esc(P.precio()) + "</b> a este número.</p>" + bizFila("Número", bizTel()) +
    "<p>2. En el concepto escribe tu código, para saber que eres tú.</p>" + bizFila("Concepto", ref) +
    "<p>3. Pulsa <b>Ya lo he enviado</b>. Te activamos " + esc(P.n) + " 30 días en cuanto lo veamos (normalmente en unas horas). No se renueva solo: cuando acabe, si quieres seguir, haces otro Bizum.</p>" +
    '<p class="nx-fine">Son estimaciones estadísticas: no garantizan ganancias. Solo +18.</p>',
    '<button type="button" class="nx-btn gold" data-bizok="1">Ya lo he enviado</button>');
  box.querySelector("[data-bizok]").addEventListener("click", async e => { e.target.disabled = true;
    try { const F = await fs();
      await F.setDoc(F.doc(APP.fbDb, "pagos_bizum", user.uid), { plan, ref, importe: P.precio(), estado: "pendiente", creado: F.serverTimestamp(),
        nombre: (PERFIL?.nombre || user.displayName || "").slice(0, 40), email: String(user.email || "").slice(0, 80) });
      BIZPEND = { plan, ref }; mSumar(["pago_click"]); box.remove();
      toast("Aviso enviado. En cuanto veamos tu Bizum te activamos <b>" + esc(P.n) + "</b> 30 días."); renderAll(); }
    catch (er) { console.error(er); e.target.disabled = false; toast("No se pudo enviar el aviso. ¿Están publicadas las reglas nuevas de Firebase?"); } }); }
function donaDialog() {
  bizBox("Apoya Millie Picks", "<p>Millie es un proyecto pequeño. Si te ayuda y quieres apoyarla, puedes enviar un Bizum de lo que quieras. No desbloquea nada: es solo un gracias.</p>" + bizFila("Número", bizTel()) + bizFila("Concepto", "Apoyo Millie"), ""); }
/* admin: solicitudes pendientes */
let BIZADM = null;
async function loadBizAdm() {
  BIZADM = "cargando";
  try { const F = await fs(), sn = await F.getDocs(F.query(F.collection(APP.fbDb, "pagos_bizum"), F.where("estado", "==", "pendiente"), F.limit(100)));
    BIZADM = sn.docs.map(d => ({ uid: d.id, ...d.data() })); }
  catch (e) { console.error(e); BIZADM = "error"; }
  if (view === "admin") renderApp(); }
function bizAdmHTML() {
  if (!bizOn()) return "";
  if (!BIZADM) loadBizAdm();
  let h = '<div class="nx-sec" style="margin-top:16px"><h3>Pagos por Bizum</h3><small>comprueba el Bizum en tu banco y activa</small></div>';
  if (!BIZADM || BIZADM === "cargando") return h + '<p class="nx-mu">Cargando…</p>';
  if (BIZADM === "error") return h + '<p class="nx-mu">No se pudieron leer. ¿Están publicadas las reglas nuevas de Firebase?</p>';
  if (!BIZADM.length) return h + '<p class="nx-mu">No hay pagos pendientes.</p>';
  return h + '<ul class="nx-adm">' + BIZADM.map(b => "<li><span><b>" + esc(b.nombre || "Usuario") + "</b><small>" + esc(b.ref) + " · " + esc(PLANES[b.plan]?.n || b.plan) + " · <b>debe llegar " + esc(PLANES[b.plan]?.precio() || "?") + "</b>" + (b.importe && b.importe !== PLANES[b.plan]?.precio() ? " (el usuario puso " + esc(b.importe) + ")" : "") + " · " + esc(b.email || "") +
    (b.creado?.toDate ? " · " + b.creado.toDate().toLocaleString("es-ES", { timeZone: "Europe/Madrid", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "") + "</small></span>" +
    '<span class="nx-acts"><button type="button" class="nx-btn gold sm" data-nxbizact="' + esc(b.uid) + '">Activar 30 días</button><button type="button" class="nx-btn ghost sm" data-nxbizno="' + esc(b.uid) + '">Descartar</button></span></li>').join("") + "</ul>"; }
async function bizActivar(uid, ok) {
  if (!isAdm()) return;
  const b = (Array.isArray(BIZADM) ? BIZADM : []).find(x => x.uid === uid); if (!b) return;
  if (!ok && !confirm("¿Descartar el aviso de " + (b.nombre || "este usuario") + "? Hazlo solo si el Bizum no ha llegado.")) return;
  try { const F = await fs(), db = APP.fbDb, wb = F.writeBatch(db);
    if (ok) {   // si ya tenía días por Bizum, se suman
      const g = await F.getDoc(F.doc(db, "grants", uid)), gd = g.exists() ? g.data() : null;
      const finAct = gd && gd.codigo === "BIZUM" && gd.plan === b.plan ? grantFin(gd) : null;
      const base = finAct && finAct.getTime() > Date.now() ? finAct.getTime() : Date.now();
      wb.set(F.doc(db, "grants", uid), { plan: b.plan, codigo: "BIZUM", dias: 30, desde: F.serverTimestamp(), hasta: F.Timestamp.fromMillis(base + 30 * 864e5) }); }
    wb.update(F.doc(db, "pagos_bizum", uid), { estado: ok ? "activado" : "descartado", resuelto: F.serverTimestamp() });
    await wb.commit(); BIZADM = BIZADM.filter(x => x.uid !== uid); msg = ok ? "Plan activado 30 días." : "Aviso descartado."; }
  catch (e) { console.error(e); msg = "No se pudo guardar. ¿Están publicadas las reglas nuevas de Firebase?"; }
  renderApp(); }
/* ---------- prueba gratis de 7 días (una vez por cuenta, sin tarjeta, no se renueva) ---------- */
let pruebaUsada = null;
async function loadPrueba() { if (!user) { pruebaUsada = null; return; }
  try { const F = await fs(), d = await F.getDoc(F.doc(APP.fbDb, "pruebas", user.uid)); pruebaUsada = d.exists(); } catch (e) { pruebaUsada = true; } }
const puedeProbar = () => !!user && rk() === 0 && !grant && pruebaUsada === false && !isAdm();
const pruebaBtnOk = () => !GRATIS && (!user || puedeProbar());   // sin cuenta: el botón lleva a entrar con Google y luego activa la prueba
function pruebaHTML() { if (!pruebaBtnOk()) return "";
  return '<section class="nx-prueba"><div><b>Prueba Premium 7 días gratis</b><p>Top 3 de cada noche, resultados del modelo y tu bank completo. No pide tarjeta y no se renueva: al acabar vuelves a Gratis. Una vez por cuenta.' + (pagosOn() ? "" : " " + PAGO_PRONTO) + "</p></div>" +
    '<button class="nx-btn" type="button" data-nxprueba="1">' + (user ? "Empezar la prueba" : "Entrar y empezar la prueba") + "</button></section>"; }
async function empezarPrueba() {
  if (!user) { try { sessionStorage.setItem("rt-prueba-login", "1"); } catch (e) {} APP.login?.(); return; }
  if (!puedeProbar() || !(await mayorOk())) return;
  try { const F = await fs(), db = APP.fbDb, b = F.writeBatch(db);
    b.set(F.doc(db, "pruebas", user.uid), { desde: F.serverTimestamp() });
    b.set(F.doc(db, "grants", user.uid), { plan: "premium", codigo: "PRUEBA7", dias: 7, desde: F.serverTimestamp() });
    b.update(F.doc(db, "codigos", "PRUEBA7"), { usados: F.increment(1) });
    await b.commit(); pruebaUsada = true; mSumar(["pruebas", "p_" + mOrigen()]);
    await refreshRole(false); await loadData();
    toast("Prueba de Premium activada: 7 días. Al acabar vuelves a Gratis, sin cobros.");
  } catch (e) { console.error(e); toast(String(e?.code || e).includes("permission") ? "No se pudo activar la prueba ahora mismo (faltan las reglas nuevas de Firebase)." : "No se pudo activar la prueba. Inténtalo más tarde."); }
  renderAll(); }

/* ---------- resultados del modelo ---------- */
function resultsHTML() {
  if (!HIST || !HIST.dias) return '<div class="nx-kpi"><b style="font-size:20px">El histórico empieza hoy</b><span>Cada mañana se corrigen los picks de la noche anterior con las estadísticas oficiales. Aciertos y fallos, todos públicos.</span></div>';
  const cr = HIST.cuotas_reales || {}, u = HIST.ultimos || [];
  let h = '<div class="nx-kpis"><div class="nx-kpi g"><b>' + pct(HIST.top3) + "</b><span>Top 3 de la noche · " + HIST.top3.g + " de " + HIST.top3.n + '</span></div><div class="nx-kpi"><b>' + pct(HIST.todos) + "</b><span>todos los picks · " + HIST.todos.g + " de " + HIST.todos.n + "</span></div>" +
    (HIST.seguros && HIST.seguros.n ? '<div class="nx-kpi g"><b>' + pct(HIST.seguros) + "</b><span>picks seguros · " + HIST.seguros.g + " de " + HIST.seguros.n + (HIST.seguros.comb_n ? " · combinada " + HIST.seguros.comb_g + "/" + HIST.seguros.comb_n : "") + "</span></div>" : "") +
    (HIST.p75 && HIST.p75.n ? '<div class="nx-kpi g"><b>' + pct(HIST.p75) + "</b><span>picks del 75 % · " + HIST.p75.g + " de " + HIST.p75.n + "</span></div>" : "") +
    (HIST.regaladas && HIST.regaladas.n ? '<div class="nx-kpi' + (HIST.regaladas.roi > 0 ? " g" : "") + '"><b>' + (HIST.regaladas.roi > 0 ? "+" : "") + Math.round((HIST.regaladas.roi || 0) * 100) + " %</b><span>beneficio en líneas regaladas · " + HIST.regaladas.g + " de " + HIST.regaladas.n + "</span></div>" : "") +
    '<div class="nx-kpi"><b>' + HIST.dias + "</b><span>días corregidos · desde el " + esc(fechaCorta(HIST.desde)) + "</span></div>" + (cr.n ? '<div class="nx-kpi"><b>' + (cr.roi > 0 ? "+" : "") + (cr.roi * 100).toFixed(1) + "%</b><span>ROI con cuota real · " + cr.n + " picks</span></div>" : "") +
    (HIST.clv && HIST.clv.n ? '<div class="nx-kpi' + (HIST.clv.favor >= .5 ? " g" : "") + '"><b>' + Math.round(HIST.clv.favor * 100) + "%</b><span>con la línea de la casa a favor al cierre · " + HIST.clv.n + " picks del Top 3</span></div>" : "") + "</div>";
  const days = u.slice().reverse();
  h += '<div class="nx-sec" style="margin-top:22px"><h3>Últimos días</h3><small>altura = acierto del día</small></div><div class="nx-days" role="img" aria-label="Acierto por día">' + days.map(d => { const p = d.n ? d.g / d.n : 0;
    return '<div><b style="color:var(--nx-ink)">' + d.g + "/" + d.n + '</b><u style="height:' + Math.max(p * 80, 4) + "px;background:" + (p >= .55 ? "var(--nx-g)" : p >= .45 ? "var(--nx-gold)" : "var(--nx-r)") + '"></u>' + esc(fechaCorta(d.fecha)) + "</div>"; }).join("") + "</div>";
  const ps = HIST.por_estadistica || {};
  h += '<div class="nx-sec" style="margin-top:22px"><h3>Por estadística</h3></div><div class="nx-bars">' + Object.entries(ps).filter(([, b]) => b.n).map(([s, b]) => '<div><span>' + esc(s) + '</span><i><u style="width:' + (b.pct * 100) + '%"></u></i><b>' + Math.round(b.pct * 100) + "% <small class=\"nx-mu\">(" + b.n + ")</small></b></div>").join("") + "</div>";
  if (u[0]) { const d = u[0], ic = r => r === "G" ? "✓" : r === "P" ? "✗" : "–", lista = role === "mvp" ? d.picks : d.picks.filter(e => e.t);
    h += '<div class="nx-sec" style="margin-top:22px"><h3>' + esc(fechaLarga(d.fecha)) + "</h3><small>" + (role === "mvp" ? d.g + " de " + d.n + " picks" : "Top 3: " + d.top3.g + " de " + d.top3.n) + '</small></div><ul class="nx-res">' + lista.map(e => "<li><span>" + ic(e.r) + "</span><b>" + (e.t ? "⭐ " : "") + esc(e.j) + "</b> " + (e.l === "MÁS" ? "más" : "menos") + " de " + e.ln + " " + esc(statTxt(e.s)) + '<span class="nx-mu"> · hizo ' + (e.v === null ? "— (no jugó)" : e.v) + "</span>" + (e.r === "P" && e.por ? '<small class="nx-por">' + IC("search", "sm") + " " + esc(e.por) + "</small>" : "") + "</li>").join("") + "</ul>";
    if ((d.seguros || []).length) h += '<div class="nx-sec" style="margin-top:18px"><h3>Seguros, 75 % y regaladas</h3><small>' + d.seguros.filter(e => e.r === "G").length + " de " + d.seguros.filter(e => e.r !== "N").length + '</small></div><ul class="nx-res">' + d.seguros.map(e => "<li><span>" + ic(e.r) + "</span><b>" + esc(e.j) + "</b> " + '<small class="nx-mu">(' + ({ t75: "75 %", reg: "regalada" }[e.tipo] || "seguro") + ")</small> " + (e.l === "MÁS" ? "más" : "menos") + " de " + e.ln + " " + esc(statTxt(e.s)) + '<span class="nx-mu"> · hizo ' + (e.v === null ? "— (no jugó)" : e.v) + "</span>" + (e.r === "P" && e.por ? '<small class="nx-por">' + esc(e.por) + "</small>" : "") + "</li>").join("") + "</ul>"; }
  return h; }

/* ---------- comunidad ---------- */
const sigo = uid => !!(PERFIL && (PERFIL.sigue || []).includes(uid));
function followBtn(uid) { if (!user || uid === user.uid) return "";
  return '<button class="nx-btn ' + (sigo(uid) ? "ghost " : "") + 'sm nx-follow" type="button" data-nxfollow="' + esc(uid) + '" aria-pressed="' + sigo(uid) + '">' + (sigo(uid) ? "Siguiendo" : "＋ Seguir") + "</button>"; }
function modelLeg(l) {   // % del modelo para una selección de esta noche (solo Pro/MVP)
  if (!PRO || l.fecha && l.fecha !== PRO.fecha) return null;
  const p = gameOf(l.gid), r = p ? plRows(p).find(x => x[0] === l.j) : null, s = STATS_BASE.findIndex(x => x[0] === l.sk);
  if (!hasProj(r) || s < 0) return null; const pr = probs(r[4][s], l.linea, s); return l.lado === "MÁS" ? pr.over : pr.under; }
const EST = { pendiente: ["", "En juego", "pend"], G: ["", "Acertada", "g"], P: ["", "Fallada", "p"], N: ["➖", "Nula", "n"], X: ["⛔", "Publicada tarde · no cuenta", "n"], S: ["", "Sin verificar", "n"], B: ["🚫", "Retirada", "n"] };
function postHTML(d) {
  const P = d.data, ver = verificable(P.legs), e = P.estado === "pendiente" && !ver ? ["", "Sin verificar", "n"] : (EST[P.estado] || EST.pendiente), mine = user && P.uid === user.uid, hoy = P.fecha === fecha();
  const ms = P.legs.map(l => l.t === "libre" ? null : modelLeg({ ...l, fecha: P.fecha })), mTot = ms.every(x => x !== null) ? ms.reduce((a, b) => a * b, 1) : null;
  const borrable = mine && P.creado?.toDate && Date.now() - P.creado.toDate().getTime() < 10 * 6e4, pf = PERF[P.uid] || {}, lv = nivel(rkUser(P.uid)?.pts).n;
  const tipo = P.tipo === "escalera" ? "escalera de " + P.legs.length : P.tipo === "combi" ? "combinada de " + P.legs.length : "pick";
  return '<article class="nx-post ' + e[2] + (ver ? " nba" : " libre") + '"><header><button type="button" class="nx-ubtn" data-nxuser="' + esc(P.uid) + '">' + uav(P.nombre, P.foto, "", P.uid) + "<span><b>" + esc(nomDe(P.uid, P.nombre)) + vb(P.uid) + ' <i class="nx-lv" title="' + esc(lv[1]) + '">' + lv[2] + "</i></b><small>" + esc(hace(P.creado)) + " · " + tipo + " · " + esc(fechaCorta(P.fecha)) + (pf.x ? " · @" + esc(pf.x) : "") + "</small></span></button>" +
    followBtn(P.uid) + (ver ? '<span class="nx-vbadge" title="Se corrige solo con las estadísticas oficiales">✓ NBA verificado</span>' : "") + '<span class="nx-est ' + e[2] + '">' + e[0] + " " + e[1] + "</span></header>" +
    '<ul class="nx-plegs">' + P.legs.map((l, i) => { if (l.t === "libre") return '<li style="--c1:#64748b"><span class="nx-av" aria-hidden="true">' + esc((l.sp || "🏈").split(" ")[0]) + "</span><div><b>" + esc(l.d) + "</b>" + (l.lad && l.st ? " · " + esc(l.st) : "") + "<small>" + esc((l.sp || "") + (l.ev ? " · " + l.ev : "")) + (l.o ? " · cuota " + Number(l.o).toFixed(2) : "") + "</small></div></li>";
      const g = gameOf(l.gid), t = g ? g[l.eq] : null, r = l.r ? (l.r === "G" ? "✓" : l.r === "P" ? "✗" : "–") : "";
      return '<li style="--c1:' + esc(t ? t.c1 : "#475569") + '"><span class="nx-av" aria-hidden="true">' + avJ(l.j) + "</span><div><b>" + esc(l.j) + "</b> · " + ladoTxt(l.lado).toLowerCase() + " de <b>" + esc(l.linea) + "</b> " + esc(statTxt(l.st)) +
        "<small>" + esc(l.b + " @ " + l.a) + (l.o ? " · cuota " + Number(l.o).toFixed(2) : "") + (l.r ? " · " + r + " hizo " + (l.v === null || l.v === undefined ? "— (no jugó)" : esc(l.v)) : "") + "</small>" + (l.r === "P" && l.por ? '<span class="nx-por-u">' + esc(l.por) + "</span>" : "") + "</div>" + (ms[i] !== null ? '<span class="nx-mp" style="color:' + pcol(ms[i]) + '">' + Math.round(ms[i] * 100) + "%</span>" : "") + "</li>"; }).join("") + "</ul>" +
    '<footer><div class="nx-pnums">' + (P.cuota ? "<span>Cuota <b>" + Number(P.cuota).toFixed(2) + "</b></span>" : "") + (mTot !== null ? '<span>Modelo <b style="color:' + pcol(mTot) + '">' + (mTot * 100).toFixed(mTot < .1 ? 1 : 0) + "%</b></span>" : "") + "</div>" +
    '<div class="nx-pacts">' + (hoy && P.estado === "pendiente" && ver ? '<button class="nx-btn ghost sm" type="button" data-nxcopy="' + esc(d.id) + '">Copiar al boleto</button>' : "") +
    (P.estado === "pendiente" ? '<button class="nx-btn ghost sm" type="button" data-nxbankp="' + esc(d.id) + '">A mi bank</button>' : "") +
    (mine ? '<button class="nx-btn ghost sm" type="button" data-nxshare="' + esc(d.id) + '" aria-label="Compartir en X">𝕏 Compartir</button>' : "") +
    '<button class="nx-btn ghost sm" type="button" data-nxfoto="' + esc(d.id) + '">' + IC("camera", "sm") + " Foto</button>" +
    (borrable ? '<button class="nx-btn ghost sm" type="button" data-nxdel="' + esc(d.id) + '" aria-label="Borrar publicación">Borrar</button>' : "") +
    (!mine && user ? '<button class="nx-btn ghost sm nx-rep" type="button" data-nxrep="' + esc(d.id) + '" aria-label="Denunciar" title="Denunciar">Denunciar</button>' : "") + "</div></footer></article>"; }
const rkUser = uid => (RK?.usuarios || []).find(u => u.uid === uid);
function feedHTML() {
  if (!user) return introHTML();
  let h = '<div class="nx-me">' + uav(PERFIL?.nombre || user.displayName, PERFIL?.foto || user.photoURL, "lg", user.uid) + '<button type="button" class="nx-compose" data-nxv="jugadores">¿Qué pick ves esta noche, ' + esc((PERFIL?.nombre || user.displayName || "").split(" ")[0]) + "?</button>" +
    '<button type="button" class="nx-btn sm" data-nxv="jugadores">＋ Publicar</button></div>';
  h += otroHTML();
  h += '<div class="nx-seg" role="tablist" aria-label="Qué ver"><button type="button" role="tab" data-nxfeed="todos" aria-selected="' + (feedMode === "todos") + '">Todos</button><button type="button" role="tab" data-nxfeed="siguiendo" aria-selected="' + (feedMode === "siguiendo") + '">Siguiendo' + (PERFIL?.sigue?.length ? " · " + PERFIL.sigue.length : "") + '</button><button type="button" class="nx-link" data-nxuser="' + esc(user.uid) + '" style="margin-left:auto">Mi perfil</button></div>';
  if (!POSTS) return h + '<p class="nx-mu">Cargando publicaciones…</p>';
  let ps = POSTS.filter(d => d.data.estado !== "B");
  if (feedMode === "siguiendo") ps = ps.filter(d => sigo(d.data.uid) || d.data.uid === user.uid);
  if (!ps.length) h += feedMode === "siguiendo" ? '<p class="nx-mu">Aún no sigues a nadie que haya publicado. Mira el <button class="nx-link" type="button" data-nxv="ranking">ranking</button> y sigue a los que más aciertan.</p>' : '<p class="nx-mu">Todavía no hay publicaciones. </p>';
  return h + '<div class="nx-posts">' + ps.map(postHTML).join("") + "</div>"; }
function rankingHTML() {
  if (!RK || !(RK.usuarios || []).length) return '<div class="nx-hello"><h3>Ranking de tipsters</h3><p>Cada mañana se corrigen los picks publicados y aquí sale quién gana más. Publica los tuyos para entrar.</p><button class="nx-btn" type="button" data-nxv="jugadores">＋ Publicar un pick</button></div>';
  const us = RK.usuarios.filter(u => (u[rkMode] || {}).n > 0).slice().sort((a, b) => (b[rkMode].uds - a[rkMode].uds) || ((b[rkMode].pct || 0) - (a[rkMode].pct || 0)));
  let h = '<div class="nx-seg"><button type="button" data-nxrk="d30" aria-selected="' + (rkMode === "d30") + '">Últimos 30 días</button><button type="button" data-nxrk="siempre" aria-selected="' + (rkMode === "siempre") + '">Siempre</button><small class="nx-mu" style="margin-left:auto">ordenado por beneficio (unidades)</small></div>';
  h += '<ol class="nx-rk">' + us.map((u, i) => { const b = u[rkMode], me = user && u.uid === user.uid;
    const lv = nivel(u.pts).n;
    return '<li class="' + (me ? "me" : "") + (i < 3 ? " top" : "") + '"><span class="pos">' + (i + 1) + '</span><button type="button" class="nx-ubtn" data-nxuser="' + esc(u.uid) + '">' + uav(u.nombre, u.foto, "", u.uid) + "<span><b>" + esc(nomDe(u.uid, u.nombre)) + vb(u.uid) + (me ? " (tú)" : "") + ' <i class="nx-lv" title="' + esc(lv[1]) + '">' + lv[2] + "</i></b><small>" + lv[1] + " · " + (u.pts || 0) + " pts · " + b.n + " picks · " + u.seguidores + " seguidores" + (u.racha ? " · racha " + esc(u.racha) : "") + "</small></span></button>" +
      '<span class="nums"><b class="' + (b.uds >= 0 ? "pos" : "neg") + '">' + (b.uds > 0 ? "+" : "") + b.uds.toFixed(1) + " u</b><small>" + pct(b) + " acierto" + (b.roi !== null && b.roi !== undefined ? " · ROI " + (b.roi > 0 ? "+" : "") + Math.round(b.roi * 100) + "%" : "") + "</small></span>" + followBtn(u.uid) + "</li>"; }).join("") + "</ol>";
  return h + '<p class="nx-fine">Solo cuentan los picks NBA verificados. 1 unidad = lo que apuestes normalmente. Un pick acertado suma su cuota − 1; uno fallado resta 1. Los picks sin cuota cuentan para el % de acierto pero no para las unidades.</p>'; }
function perfilHTML() {
  const me = user && perfilUid === user.uid, rr = rkUser(perfilUid), pf = me ? PERFIL || {} : PERF[perfilUid] || {};
  const pp = perfilPosts, first = pp && pp[0] ? pp[0].data : null;
  const nombre = pf.nombre || rr?.nombre || first?.nombre || (me ? user.displayName : "Usuario"), foto = pf.foto || rr?.foto || first?.foto || (me ? user.photoURL : "");
  const b = rr ? rr.siempre : null, pts = rr?.pts || 0, { n: lv, sig } = nivel(pts), meds = rr?.med || [];
  let h = '<p style="margin:0 0 12px"><button class="nx-btn ghost sm" type="button" data-nxv="feed">← Comunidad</button></p><div class="nx-prof">' + uav(nombre, foto, "xl") +
    "<div class=\"nx-prof-t\"><h3>" + esc(nombre) + vb(perfilUid) + ' <i class="nx-lv" title="' + esc(lv[1]) + '">' + lv[2] + "</i></h3><p>" + esc(lv[1]) + " · " + pts + " puntos" + (rr ? " · " + rr.seguidores + " seguidores" : "") + (me ? " · " + (PERFIL?.sigue?.length || 0) + " siguiendo" : "") + "</p>" +
    (pf.x ? '<p><a class="nx-xlink" href="https://x.com/' + esc(pf.x) + '" target="_blank" rel="noopener nofollow">𝕏 @' + esc(pf.x) + "</a></p>" : "") +
    '<div class="nx-lvbar" role="img" aria-label="Progreso al siguiente nivel"><u style="width:' + (sig ? Math.min(100, (pts - lv[0]) / (sig[0] - lv[0]) * 100) : 100) + '%"></u></div><small class="nx-mu">' + (sig ? "Faltan " + (sig[0] - pts) + " puntos para " + sig[2] + " " + sig[1] : "Nivel máximo") + "</small>" +
    (meds.length ? '<div class="nx-meds">' + meds.filter(m => MEDALLAS[m]).map(m => '<span title="' + esc(MEDALLAS[m][1]) + '">' + MEDALLAS[m][0] + " " + esc(MEDALLAS[m][1]) + "</span>").join("") + "</div>" : "") +
    '<div class="nx-acts" style="margin-top:10px">' + followBtn(perfilUid) + (me ? '<button class="nx-btn ghost sm" type="button" data-nxedit="1">Editar perfil</button><button class="nx-btn ghost sm" type="button" data-nxv="temporada">Tu temporada</button>' : user ? '<button class="nx-btn ghost sm" type="button" data-nxrepu="' + esc(perfilUid) + '">Denunciar</button>' : "") +
    (isAdm() ? '<button class="nx-btn ' + (VERIF.has(perfilUid) ? "ghost" : "gold") + ' sm" type="button" data-nxverif="' + esc(perfilUid) + '">' + IC("shield", "sm") + (VERIF.has(perfilUid) ? " Quitar verificado" : " Dar verificado") + "</button>" : "") + "</div></div>" +
    '<div class="nx-plf">' + (b ? "<div><b>" + pct(b) + "</b>acierto</div><div><b class=\"" + (b.uds >= 0 ? "pos" : "neg") + '">' + (b.uds > 0 ? "+" : "") + b.uds.toFixed(1) + "</b>unidades</div><div><b>" + b.n + "</b>picks NBA</div>" : "<div><b>—</b>aún sin picks corregidos</div>") + "</div></div>";
  if (me && editOpen) h += '<form class="nx-name" id="nxPerfForm"><div class="nx-ed-foto">' + uav(nombre, foto, "xl") + '<div><label class="nx-btn sm" for="nxFoto">Cambiar foto</label><input id="nxFoto" type="file" accept="image/*" hidden>' + (PERFIL?.foto ? ' <button class="nx-btn ghost sm" type="button" data-nxfotox="1">Quitar</button>' : "") + "<small>Se revisa automáticamente: nada de desnudos ni contenido sexual.</small></div></div>" +
    '<label for="nxNameIn">Nombre en la comunidad</label><div><input id="nxNameIn" maxlength="30" value="' + esc(nombre) + '"></div>' +
    '<label for="nxXIn" style="margin-top:10px">Tu usuario de X (Twitter)</label><div><input id="nxXIn" maxlength="40" placeholder="@usuario" value="' + esc(pf.x ? "@" + pf.x : "") + '"></div><small>Sale en tu perfil y en tus picks. Con "𝕏 Compartir" publicas tus picks en X con un toque.</small>' +
    '<div class="nx-acts" style="margin-top:12px"><button class="nx-btn" type="submit">Guardar</button><button class="nx-btn ghost" type="button" data-nxedit="0">Cancelar</button></div><small>Nombres ofensivos, racistas o sexuales no están permitidos y se retiran.</small></form>';
  if (me) { const A = AFIL || { invitados: 0, suscritos: 0, meses: 0 };
    h += '<div class="nx-afil"><div><h4>Invita a tus amigos</h4><p>' + (GRATIS ? "Pásales este enlace: entran con Google y lo ven todo gratis." : "Por cada amigo que se suscriba con tu enlace ganas <b>300 puntos</b>, y cada 3 amigos suscritos, <b>1 mes de Premium gratis</b>.") + '</p>' +
      '<div class="nx-invite"><input id="nxInv" readonly value="' + esc(linkInvita()) + '" aria-label="Tu enlace de invitación"><button class="nx-btn sm" type="button" data-nxcopyinv="1">Copiar</button><button class="nx-btn ghost sm" type="button" data-nxxinv="1">𝕏</button></div></div>' +
      '<div class="nx-plf"><div><b>' + (A.invitados || 0) + "</b>invitados</div>" + (GRATIS ? "" : "<div><b>" + (A.suscritos || 0) + "</b>suscritos</div><div><b>" + (A.meses || 0) + "</b>meses ganados</div>") + "</div></div>"; }
  h += '<div class="nx-sec" style="margin-top:20px"><h3>Publicaciones</h3><small>los puntos: +10 por acierto NBA y más cuanto mayor la cuota</small></div>';
  if (!pp) return h + '<p class="nx-mu">Cargando…</p>';
  const vis = pp.filter(d => d.data.estado !== "B");
  return h + (vis.length ? '<div class="nx-posts">' + vis.map(postHTML).join("") + "</div>" : '<p class="nx-mu">Aún no ha publicado nada.</p>'); }

/* ---------- la pista: quinteto probable, camisetas con dorsal y estadísticas (sin fotos ni logos) ---------- */
const PISTA_ST = [[0, "Puntos"], [1, "Rebotes"], [2, "Asistencias"], [3, "Triples"], [4, "P+R+A"], [8, "Robos"], [9, "Tapones"]];
const SLOTS = { PG: [37, 50], SG: [31, 17], SF: [31, 83], PF: [17, 28], C: [11, 62] };   // % de la pista (mitad izquierda)
let pistaAnim = "";
const stF = (r, si) => { const v = Number((r[4] || [])[si]); return isFinite(v) ? v.toFixed(1) : "–"; };
const apellido = n => { const w = String(n || "").split(" ").filter(x => x && !/^(jr\.?|sr\.?|ii|iii|iv|v)$/i.test(x)); return w.length ? w[w.length - 1] : String(n || ""); };
function luz(hex) { const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "")); if (!m) return 0; const n = parseInt(m[1], 16), c = [n >> 16, (n >> 8) & 255, n & 255].map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; }
const colLegible = t => luz(t.c1) > .12 ? t.c1 : luz(t.c2) > .12 ? t.c2 : "#fff";   // sobre el fondo oscuro, el color del equipo que se lea
function quinteto(p, T) {
  const rs = plRows(p).filter(r => r[1] === T && hasProj(r));
  const inf = r => r[5] || { pos: "F", tit: 0 };
  const orden = rs.slice().sort((a, b) => (inf(b).tit - inf(a).tit) || (b[2] - a[2]));
  const cinco = orden.slice(0, 5), banco = orden.slice(5).sort((a, b) => b[2] - a[2]);
  const libres = cinco.slice(), toma = f => { const i = libres.indexOf(f); if (i >= 0) libres.splice(i, 1); return f; };
  const porPos = (pos, k) => libres.filter(r => inf(r).pos === pos).sort((a, b) => (inf(b)[k] || 0) - (inf(a)[k] || 0));
  const slot = {};
  slot.C = toma(porPos("C", "reb")[0] || libres.slice().sort((a, b) => (inf(b).reb || 0) - (inf(a).reb || 0))[0]);
  const gs = porPos("G", "ast"); slot.PG = toma(gs[0] || libres.slice().sort((a, b) => (inf(b).ast || 0) - (inf(a).ast || 0))[0]);
  slot.SG = toma(porPos("G", "ast")[0] || porPos("F", "ast")[0] || libres[0]);
  const fs = porPos("F", "reb"); slot.PF = toma(fs[0] || libres.slice().sort((a, b) => (inf(b).reb || 0) - (inf(a).reb || 0))[0]);
  slot.SF = toma(libres[0]);
  return { slot, banco };
}
function camiseta(t, num, txt) {
  return '<svg viewBox="0 0 64 70" class="nx-jsy" aria-hidden="true"><path d="M18 3h8c1 5 3 8 6 8s5-3 6-8h8l5 3c-2 7-2 13 3 17v44H10V23c5-4 5-10 3-17z" fill="' + esc(t.c1) + '" stroke="' + esc(t.c2) + '" stroke-width="3"/>' +
    '<path d="M26 3c1 5 3 8 6 8s5-3 6-8" fill="none" stroke="' + esc(t.c2) + '" stroke-width="3"/><text x="32" y="' + (num ? 50 : 47) + '" text-anchor="middle" font-size="' + (num ? (String(txt).length > 1 ? 24 : 27) : 17) + '" font-weight="900" fill="#fff" stroke="' + esc(t.c2) + '" stroke-width=".8" paint-order="stroke">' + esc(txt) + "</text></svg>"; }
/* Suelo propio de cada equipo de casa: madera, dibujo y colores salen de su sigla y sus colores (diseño nuestro, no copia el parqué real).
   Si has cargado su logo en "Mis caras y logos", sale en el centro. */
const MADERAS = [["#c58b4e", "#d9a066"], ["#d3a878", "#e4c196"], ["#a8743f", "#bd8950"], ["#b9854f", "#cfa06c"], ["#dcb88a", "#ecd0a8"]];
function pistaSVG(local, visit, vertical) {
  const L = esc(local.c1 || "#1d428a"), L2 = esc(local.c2 || "#ffffff"), n = [...String(local.tri)].reduce((a, c, i) => a + c.charCodeAt(0) * (i * 5 + 3), 0), [m1, m2] = MADERAS[n % MADERAS.length], dib = n % 4;
  const lado = flip => { const X = v => flip ? 940 - v : v, sw = flip ? 0 : 1, x0 = flip ? 750 : 0;
    const arco = 'M' + X(0) + ' 30H' + X(140) + 'A237.5 237.5 0 0 ' + sw + ' ' + X(140) + ' 470H' + X(0);
    return (dib === 1 ? '<path d="' + arco + 'z" fill="' + L + '" fill-opacity=".22" stroke="none"/>' : dib === 2 ? '<path d="' + arco + 'z" fill="#fff" fill-opacity=".16" stroke="none"/>' : "") +
      '<rect x="' + x0 + '" y="170" width="190" height="160" fill="' + L + '" fill-opacity=".88"/><path d="' + arco + '" fill="none"/>' +
      '<circle cx="' + X(190) + '" cy="250" r="60" fill="none"/><path d="M' + X(52.5) + ' 210A40 40 0 0 ' + sw + ' ' + X(52.5) + ' 290" fill="none"/>' +
      '<line x1="' + X(40) + '" y1="220" x2="' + X(40) + '" y2="280" stroke-width="5"/><circle cx="' + X(52.5) + '" cy="250" r="8" fill="none" stroke="#ff7a1a" stroke-width="4"/>'; };
  const lg = CARAS.get("eq:" + local.tri), W = vertical ? 500 : 940, H = vertical ? 940 : 500, nom = esc(String(local.nombre || local.tri).toUpperCase());
  const suelo = '<rect width="940" height="500" fill="url(#nxWood)"/>' + (dib === 3 ? '<rect x="235" width="470" height="500" fill="' + L + '" fill-opacity=".16"/>' : "") + '<rect width="940" height="500" fill="url(#nxTab)"/>' +
    '<g fill="none" stroke="rgba(255,255,255,.85)" stroke-width="3" class="nx-lines"><rect x="1" y="1" width="938" height="498"/><line x1="470" y1="2" x2="470" y2="498"/>' +
    '<circle cx="470" cy="250" r="' + (lg ? 74 : 60) + '" fill="' + L + '" fill-opacity="' + (lg ? ".3" : ".88") + '"/>' + lado(false) + lado(true) + "</g>";
  const g = '<g transform="translate(28,28) scale(.9404,.888)">' + suelo + "</g>";
  const cen = lg ? '<image href="' + lg.i + '" x="' + (W / 2 - 66) + '" y="' + (H / 2 - 66) + '" width="132" height="132" opacity=".92"/>' : '<text x="' + W / 2 + '" y="' + (H / 2 + 12) + '" text-anchor="middle" class="nx-floor-c">' + esc(local.tri) + "</text>";
  const banda = [21, H - 7].map(y => '<text x="' + W / 2 + '" y="' + y + '" text-anchor="middle" class="nx-banda">' + nom + "</text>").join("");
  return '<svg class="nx-court-svg" viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="nxWood" x1="0" x2="1"><stop offset="0" stop-color="' + m1 + '"/><stop offset=".5" stop-color="' + m2 + '"/><stop offset="1" stop-color="' + m1 + '"/></linearGradient>' +
    '<pattern id="nxTab" width="120" height="25" patternUnits="userSpaceOnUse"><path d="M0 .5H120M0 13H120M40 0V13M100 13V25" stroke="rgba(60,30,5,.16)" stroke-width="1" fill="none"/></pattern></defs>' +
    '<rect width="' + W + '" height="' + H + '" fill="' + L + '"/><rect x="3" y="3" width="' + (W - 6) + '" height="' + (H - 6) + '" fill="none" stroke="' + L2 + '" stroke-width="4"/>' +
    (vertical ? '<g transform="translate(500,0) rotate(90)">' + g + "</g>" : g) + cen + banda + "</svg>"; }
/* picks de hoy de un jugador, para marcarlos en la pista */
function picksDe(p, r) { const S = SEG(), v = [...(S?.picks || []), ...(S?.p75?.picks || []), ...(MVP?.partidos?.[p.id] || [])], ya = new Set();
  return v.filter(k => k.jugador === r[0] && k.equipo === r[1] && k.estado !== "retirado" && k.lado === "MÁS" && !ya.has(k.statk) && ya.add(k.statk)); }
function pistaHTML(p) {
  if (!PRO) return "";
  const V = p.visitante, L = p.local, tV = { ...(p[V] || {}), tri: V }, tL = { ...(p[L] || {}), tri: L };
  const vertical = window.matchMedia("(max-width:600px)").matches; if (PISTA_ST[pistaSt][0] >= PRO.stats.length) pistaSt = 0; const si = PISTA_ST[pistaSt][0];
  const chip = (r, t, slot, izq, i) => { if (!r) return ""; const [x, y] = SLOTS[slot], X = izq ? x : 100 - x, inf = r[5] || {}, d = inf.d || "";
    const left = vertical ? 100 - y : X, top = vertical ? X : y, ape = apellido(r[0]);
    const ks = picksDe(p, r), pk = ks.length ? '<span class="nx-pj-k">' + Math.ceil(ks[0].linea) + "+ " + esc(ks[0].stat) + (ks.length > 1 ? " y " + (ks.length - 1) + " más" : "") + "</span>" : "";
    return '<button type="button" class="nx-pj' + (pk ? " pk" : "") + '" style="left:' + left + "%;top:" + top + "%;--i:" + i + '" data-nxpl="' + esc(plKey(p, r)) + '" aria-label="' + esc(r[0] + ", " + slot + ", " + PISTA_ST[pistaSt][1] + " " + stF(r, si)) + '">' +
      '<span class="nx-pj-st">' + stF(r, si) + "</span>" + (caraImgHTML(r[0]) || camiseta(t, !!d, d || ini(r[0]))) + '<span class="nx-pj-n">' + esc(ape) + "<small>" + slot + "</small></span>" + pk + "</button>"; };
  const qV = quinteto(p, V), qL = quinteto(p, L), clave = (p.id || V + L) + (vertical ? "v" : "h"), anim = pistaAnim !== clave; pistaAnim = clave;   // se anima al abrir el partido, no al cambiar de estadística
  let h = '<div class="nx-sec" style="margin-top:6px"><h3>Quinteto probable</h3><small>titulares de los últimos partidos sin las bajas de hoy · en verde, los picks de hoy · toca un jugador para ver sus %</small></div>' +
    '<div class="nx-chips" role="group" aria-label="Estadística en la pista">' + PISTA_ST.filter(x => x[0] < PRO.stats.length).map((x, i) => '<button type="button" data-nxpst="' + i + '" aria-pressed="' + (i === pistaSt) + '">' + x[1] + "</button>").join("") + "</div>" +
    '<div class="nx-pista' + (vertical ? " v" : "") + (anim ? " anim" : "") + '">' + pistaSVG(tL, tV, vertical) +
    Object.keys(SLOTS).map((sl, i) => chip(qV.slot[sl], tV, sl, true, i)).join("") + Object.keys(SLOTS).map((sl, i) => chip(qL.slot[sl], tL, sl, false, i + 5)).join("") +
    '<span class="nx-pista-eq a" style="--c1:' + esc(tV.c1) + '">' + esc(tV.nombre || V) + '</span><span class="nx-pista-eq b" style="--c1:' + esc(tL.c1) + '">' + esc(tL.nombre || L) + "</span></div>";
  const banco = (q, t) => '<div class="nx-banco"><b style="color:' + esc(colLegible(t)) + '">' + esc(t.nombre || t.tri) + " · banquillo</b>" + q.banco.slice(0, 7).map(r => '<button type="button" data-nxpl="' + esc(plKey(p, r)) + '">' + (caraImgHTML(r[0]) || camiseta(t, !!(r[5] || {}).d, (r[5] || {}).d || ini(r[0]))) + "<span>" + esc(r[0]) + "<small>" + Math.round(r[2]) + " min · " + stF(r, si) + " " + PISTA_ST[pistaSt][1].toLowerCase() + "</small></span></button>").join("") + "</div>";
  return h + '<div class="nx-bancos">' + banco(qV, tV) + banco(qL, tL) + "</div>"; }
let pistaVert = window.matchMedia("(max-width:600px)").matches;
window.addEventListener("resize", () => { const v = window.matchMedia("(max-width:600px)").matches; if (v !== pistaVert) { pistaVert = v; if (APP.tab === "nba" && (view === "partido" && anTab === "pista")) renderApp(); } });

/* ---------- Análisis (Pro) ---------- */
async function loadAnalisis() {
  if (AN && AN.fecha === fecha() || anCargando || rk() < 2) return;
  anCargando = true;
  try { const F = await fs(), d = await F.getDoc(F.doc(APP.fbDb, "analisis", fecha())); AN = d.exists() ? JSON.parse(d.data().data) : { fecha: fecha(), partidos: {} }; }
  catch (e) { console.error(e); AN = { fecha: fecha(), partidos: {}, error: true }; }
  anCargando = false; if (APP.tab === "hub") renderHub(); else if (view === "analisis") renderApp(); }
const rkB = (rk, bueno) => '<i class="nx-rkb ' + (rk <= 8 ? (bueno ? "g" : "r") : rk >= 23 ? (bueno ? "r" : "g") : "") + '">' + rk + "º</i>";
const AN_TABS = [["resumen", "bolt", "Resumen"], ["pista", "court", "Pista"], ["equipos", "bars", "Equipos"], ["jugadores", "users", "Jugadores"], ["defensa", "shield", "Defensa"]];
const AN_GRP = [["forma", "Forma"], ["tiro", "Tiro"], ["defensa", "Defensa"], ["estilo", "Estilo"]];
function analisisHTML(solo) {
  if (!solo && rk() < 2) return lockHTML("El apartado Análisis está en Pro", "pro", "Predicción del partido, ritmo, tiro, defensa del triple, defensa por posición, efecto estrella y quién defiende a quién.");
  if (!AN) { loadAnalisis(); return '<p class="nx-mu">Cargando análisis…</p>'; }
  const ids = games().map(p => p.id).filter(id => AN.partidos[id]);
  if (!ids.length) return '<div class="nx-hello"><h3>Análisis</h3><p>' + (AN.error ? "No se pudo cargar el análisis. Prueba a recargar." : "El análisis de esta noche aún no está listo: se genera junto con los picks cada tarde.") + "</p></div>";
  if (solo && !AN.partidos[anSel]) return '<p class="nx-mu">El análisis de este partido aún no está listo: se genera junto con los picks cada tarde.</p>';
  if (!ids.includes(anSel)) anSel = ids[0];
  const p = gameOf(anSel), A = AN.partidos[anSel], V = p.visitante, L = p.local, eV = A.equipos[V] || {}, eL = A.equipos[L] || {}, tV = p[V] || {}, tL = p[L] || {};
  let h = solo ? "" : '<div class="nx-chips nx-an-games" role="group" aria-label="Partido">' + ids.map(id => { const g = gameOf(id); return '<button type="button" data-nxan="' + esc(id) + '" aria-pressed="' + (id === anSel) + '">' + esc(g.visitante + " @ " + g.local) + "</button>"; }).join("") + "</div>";
  if (!solo) h += '<div class="nx-an-head"><div style="--c1:' + esc(tV.c1) + '"><b>' + esc(tV.nombre || V) + "</b><small>" + esc(tV.record || "") + " · visitante</small></div><i>VS</i><div style=\"--c1:" + esc(tL.c1) + '"><b>' + esc(tL.nombre || L) + "</b><small>" + esc(tL.record || "") + " · local</small></div></div>";
  if (!solo) h += '<nav class="nx-subtabs" role="tablist" aria-label="Secciones del análisis">' + AN_TABS.map(([k, i, t]) => '<button type="button" role="tab" data-nxant="' + k + '" aria-selected="' + (anTab === k) + '">' + IC(i) + "<span>" + t + "</span></button>").join("") + "</nav>";
  const racha = t => (t.racha || []).map(r => '<b class="' + (r === "V" ? "v" : "") + '">' + r + "</b>").join("");
  const fila = (lab, a, b) => "<tr><th>" + lab + "</th><td>" + a + "</td><td>" + b + "</td></tr>";
  const val = (e, k, rkk, bueno, suf) => e[k] === undefined || e[k] === null ? "—" : e[k] + (suf || "") + (rkk && e[rkk] ? " " + rkB(e[rkk], bueno) : "");
  const u10 = (e, k) => e[k + "10"] !== undefined ? "<small>últ. 10: " + e[k + "10"] + "</small>" : "";
  const tabla = filas => '<div class="nx-tw"><table class="nx-cmp"><thead><tr><th></th><th>' + esc(V) + "</th><th>" + esc(L) + "</th></tr></thead><tbody>" + filas + "</tbody></table></div>";
  if (anTab === "resumen") {
    if (A.pred) { const pr = A.pred;
      h += '<div class="nx-pred"><div class="sc"><span style="--c1:' + esc(tV.c1) + '">' + esc(V) + " <b>" + pr.visit + '</b></span><i>–</i><span style="--c1:' + esc(tL.c1) + '"><b>' + pr.local + "</b> " + esc(L) + "</span></div>" +
        '<div class="pb" role="img" aria-label="Probabilidad de ganar: ' + esc(L) + " " + pr.p_local + '%"><u style="width:' + (100 - pr.p_local) + "%;background:" + esc(tV.c1) + '"></u><u style="width:' + pr.p_local + "%;background:" + esc(tL.c1) + '"></u></div>' +
        "<small>" + esc(V) + " " + (100 - pr.p_local) + " % · " + esc(L) + " " + pr.p_local + " % · diferencia " + (pr.dif > 0 ? esc(L) + " por " + pr.dif : esc(V) + " por " + Math.abs(pr.dif)) + " · total " + pr.total + " · " + pr.posesiones + " posesiones</small>" +
        (MATCH?.partidos?.[p.id]?.factores?.length ? '<p class="nx-pred-f">' + IC("spark", "sm") + " " + MATCH.partidos[p.id].factores.filter(f => f.pts && f.k !== "nivel" && f.k !== "casa").slice(0, 3).map(f => esc(f.eq + " " + f.txt)).join(" · ") +
          ' <button type="button" class="nx-link" data-nxv="match">Millie Match</button></p>' : "") + "</div>"; }
    if (!MATCH) loadMatch();
    h += '<div class="nx-an-res">';
    if (A.mejor) h += '<div class="nx-best">' + IC("trophy") + '<div><b>Mejor pick del partido</b><span>' + esc(A.mejor.jugador) + " · " + (A.mejor.lado === "MÁS" ? "más" : "menos") + " de " + A.mejor.linea + " " + esc(statTxt(A.mejor.stat)) + "</span><small>" + Math.round(A.mejor.prob * 100) + " % · rentable desde @" + Number(A.mejor.minima).toFixed(2) + (A.mejor.cuota_casa_est ? " · la casa lo pagará sobre @" + Number(A.mejor.cuota_casa_est).toFixed(2) : "") + '</small></div><button type="button" class="nx-btn sm" data-nxpl="' + esc(anSel + "|" + A.mejor.jugador) + '">Ver</button></div>';
    h += '<div class="nx-bajas"><div><b>' + esc(V) + "</b> " + (tV.bajas?.length ? "sin " + esc(tV.bajas.join(", ")) : "sin bajas") + (tV.dudas?.length ? " · duda " + esc(tV.dudas.join(", ")) : "") + "</div><div><b>" + esc(L) + "</b> " + (tL.bajas?.length ? "sin " + esc(tL.bajas.join(", ")) : "sin bajas") + (tL.dudas?.length ? " · duda " + esc(tL.dudas.join(", ")) : "") + "</div></div></div>";
    const cl = A.claves.slice(0, anMas ? 10 : 5);
    if (cl.length) h += '<div class="nx-sec"><h3>Claves del partido</h3><small>lo que más pesa esta noche</small></div><ul class="nx-claves">' + cl.map(c => "<li>" + esc(c.txt) + (c.j ? ' <button type="button" class="nx-link" data-nxpl="' + esc(anSel + "|" + c.j) + '">ver %</button>' : "") + "</li>").join("") + "</ul>" +
      (A.claves.length > 5 ? '<p style="margin:8px 0 0"><button type="button" class="nx-link" data-nxanmas="1">' + (anMas ? "Ver menos" : "Ver las " + A.claves.length + " claves") + "</button></p>" : "");
  } else if (anTab === "pista") h += pistaHTML(p);
  else if (anTab === "equipos") {
    h += '<div class="nx-chips" role="group" aria-label="Grupo de datos">' + AN_GRP.map(([k, t]) => '<button type="button" data-nxgrp="' + k + '" aria-pressed="' + (anGrp === k) + '">' + t + "</button>").join("") + '<small class="nx-mu" style="align-self:center;margin-left:auto">º = puesto en la liga · verde = bueno</small></div>';
    if (anGrp === "forma") h += tabla(fila("Últimos 5", '<span class="nx-streak">' + racha(tV) + "</span>", '<span class="nx-streak">' + racha(tL) + "</span>") +
      fila("Puntos a favor", val(eV, "pf", "pf_rk", true), val(eL, "pf", "pf_rk", true)) + fila("Puntos en contra", val(eV, "pc", "pc_rk", true), val(eL, "pc", "pc_rk", true)) +
      fila("Diferencia", val(eV, "neto", "neto_rk", true), val(eL, "neto", "neto_rk", true)) +
      fila("Ritmo (posesiones)", val(eV, "ritmo", "ritmo_rk", true) + "<small>últ. 5: " + (eV.ritmo5 ?? "—") + "</small>", val(eL, "ritmo", "ritmo_rk", true) + "<small>últ. 5: " + (eL.ritmo5 ?? "—") + "</small>") +
      fila("Pérdidas por 100 jugadas", val(eV, "tovp", "tovp_rk", true), val(eL, "tovp", "tovp_rk", true)) + fila("Rebote ofensivo", val(eV, "orbp", "orbp_rk", true, " %"), val(eL, "orbp", "orbp_rk", true, " %")));
    else if (anGrp === "tiro") h += tabla(fila("% de tiro de campo", val(eV, "fgp", "fgp_rk", true, " %") + u10(eV, "fgp"), val(eL, "fgp", "fgp_rk", true, " %") + u10(eL, "fgp")) +
      fila("% de triple", val(eV, "t3p", "t3p_rk", true, " %") + u10(eV, "t3p"), val(eL, "t3p", "t3p_rk", true, " %") + u10(eL, "t3p")) +
      fila("Triples metidos", val(eV, "t3_pro", "t3_pro_rk", true), val(eL, "t3_pro", "t3_pro_rk", true)) + fila("% de tiro libre", val(eV, "tlp", "tlp_rk", true, " %"), val(eL, "tlp", "tlp_rk", true, " %")) +
      fila("Tiro efectivo (eFG)", val(eV, "efg", "efg_rk", true, " %") + u10(eV, "efg"), val(eL, "efg", "efg_rk", true, " %") + u10(eL, "efg")));
    else if (anGrp === "defensa") h += tabla(fila("Tiro efectivo que deja al rival", val(eV, "o_efg", "o_efg_rk", true, " %"), val(eL, "o_efg", "o_efg_rk", true, " %")) +
      fila("Triples que concede", val(eV, "t3_conc", "t3_conc_rk", false), val(eL, "t3_conc", "t3_conc_rk", false)) +
      (eV.t3p_conc !== undefined ? fila("% de triple del rival", val(eV, "t3p_conc", "t3p_conc_rk", false, " %"), val(eL, "t3p_conc", "t3p_conc_rk", false, " %")) : "") +
      (eV.nba_t3d !== undefined || eL.nba_t3d !== undefined ? fila("Defensa del triple (nba.com)", eV.nba_t3d === undefined ? "—" : (eV.nba_t3d > 0 ? "+" : "") + eV.nba_t3d + " pts de %" + rkB(eV.nba_t3d_rk, false), eL.nba_t3d === undefined ? "—" : (eL.nba_t3d > 0 ? "+" : "") + eL.nba_t3d + " pts de %" + rkB(eL.nba_t3d_rk, false)) : "") +
      ["G", "F", "C"].map(pos => fila("Concede a " + { G: "bases/escoltas", F: "aleros", C: "pívots" }[pos], eV.pos && eV.pos[pos] ? eV.pos[pos].pts36 + " pts/36 " + rkB(eV.pos[pos].rk, false) : "—", eL.pos && eL.pos[pos] ? eL.pos[pos].pts36 + " pts/36 " + rkB(eL.pos[pos].rk, false) : "—")).join("") +
      fila("Pérdidas que provoca", val(eV, "o_tovp", "o_tovp_rk", true), val(eL, "o_tovp", "o_tovp_rk", true)) + fila("Robos por partido", val(eV, "stl", "stl_rk", true), val(eL, "stl", "stl_rk", true)) + fila("Tapones por partido", val(eV, "blk", "blk_rk", true), val(eL, "blk", "blk_rk", true)));
    else h += (eV.juega || eL.juega ? tabla(fila("Cómo ataca", (eV.juega || []).map(x => esc(x.n) + " <b>" + x.frec + " %</b>").join("<br>") || "—", (eL.juega || []).map(x => esc(x.n) + " <b>" + x.frec + " %</b>").join("<br>") || "—") +
      fila("Lo que peor defiende", (eV.sufre || []).map(x => esc(x.n) + " " + rkB(x.rk, false)).join("<br>") || "—", (eL.sufre || []).map(x => esc(x.n) + " " + rkB(x.rk, false)).join("<br>") || "—")) : '<p class="nx-mu">El estilo de juego de nba.com aparecerá cuando tu Mac lo suba.</p>');
  } else if (anTab === "jugadores") {
    const T = anEq === L ? L : V;
    h += '<div class="nx-chips" role="group" aria-label="Equipo">' + [V, L].map(x => '<button type="button" data-nxaneq="' + esc(x) + '" aria-pressed="' + (x === T) + '">' + esc((p[x] || {}).nombre || x) + "</button>").join("") + '<small class="nx-mu" style="align-self:center;margin-left:auto">toca un jugador para ver el % de cada línea</small></div>';
    const js = A.jugadores.filter(j => j.t === T && (j.minp || 0) >= 14);
    h += '<div class="nx-tw"><table class="nx-ptab nx-stack"><thead><tr><th>Jugador</th><th>Min</th><th>Pts</th><th>Reb</th><th>Ast</th><th>Triples</th><th>Rob/Tap</th><th>% tiro</th><th>Uso</th><th>Contexto</th></tr></thead><tbody>' +
      js.map(j => { const sin = (j.sin || []).filter(x => x.n >= 3)[0], d = (j.defs || []).find(x => x.rival), es = (j.estilo || [])[0];
        const ctx = [es ? esc(es.n.split(" (")[0]) + " " + es.frec + " %" + (es.rk_rival ? " · rival " + es.rk_rival + "º" : "") : "", j.cs && j.cs.t3a >= 2 ? "tras recibir " + j.cs.t3a + " T (" + j.cs.t3p + " %)" : "", sin ? "sin " + esc(sin.estrella.split(" ").slice(-1)[0]) + ": " + (sin.pts > 0 ? "+" : "") + sin.pts + " pts" : "", d ? esc(d.n.split(" ").slice(-1)[0]) + " le defiende" : ""].filter(Boolean).join("<br>");
        const td = (l, x) => '<td data-l="' + l + '">' + x + "</td>";
        return "<tr>" + td("Jugador", '<button type="button" class="nx-link" data-nxpl="' + esc(anSel + "|" + j.n) + '"><b>' + esc(j.n) + "</b></button><small>" + esc(j.pos || "") + " · juega " + j.juega + "%</small>") + td("Min", (j.minp ?? "—") + "<small>" + (j.min10 ?? "") + " últ.10</small>") +
          td("Pts", (j.pts ?? "—") + "<small>" + (j.pts10 ?? "") + " últ.10</small>") + td("Reb", (j.reb ?? "—") + "<small>" + (j.reb10 ?? "") + "</small>") + td("Ast", (j.ast ?? "—") + "<small>" + (j.ast10 ?? "") + "</small>") +
          td("Triples", (j.fg3m ?? "—") + (j.fg3a ? "/" + j.fg3a : "") + "<small>" + (j.t3p ? j.t3p + " %" : (j.fg3m10 ?? "") + " últ.10") + "</small>") +
          td("Rob/Tap", (j.stl ?? "—") + " / " + (j.blk ?? "—")) + td("% tiro", (j.fgp ? j.fgp + " %" : "—") + (j.tlp ? "<small>TL " + j.tlp + " %</small>" : "")) + td("Uso", (j.uso ?? "—") + (j.uso ? " %" : "")) + td("Contexto", ctx || '<span class="nx-mu">—</span>') + "</tr>"; }).join("") + "</tbody></table></div>";
  } else {
    if ((eV.defensores || []).length || (eL.defensores || []).length) h += '<div class="nx-sec"><h3>Mejores defensores del triple</h3><small>nba.com · % de triple que dejan al rival frente a lo normal</small></div><div class="nx-defs">' +
      [[V, eV], [L, eL]].map(([T, e]) => "<div><b>" + esc(T) + "</b>" + (e.defensores || []).map(d => "<span>" + esc(d.n) + ' <i class="' + (d.t3d < 0 ? "pos" : "neg") + '">' + (d.t3d > 0 ? "+" : "") + d.t3d + "</i><small>" + d.t3p + " % en " + d.t3a + " triples/partido</small></span>").join("") + "</div>").join("") + "</div>";
    else h += '<p class="nx-mu">La defensa individual de nba.com aparecerá cuando tu Mac la suba (cada día a las 15:30).</p>';
    const emp = A.jugadores.filter(j => (j.defs || []).some(d => d.rival) && (j.pts || 0) >= 12).slice(0, 8);
    if (emp.length) h += '<div class="nx-sec" style="margin-top:18px"><h3>Quién defiende a quién</h3><small>esta temporada, entre estos dos equipos</small></div><ul class="nx-claves">' + emp.map(j => { const d = j.defs.find(x => x.rival); return "<li><b>" + esc(j.n) + "</b> ← " + esc(d.n) + '<span class="nx-mu"> · ' + d.pts + " pts y " + d.t3 + " en triples en " + d.pos + " posesiones</span></li>"; }).join("") + "</ul>";
    const emh = A.jugadores.filter(j => (j.defs_hist || []).length && (j.pts || 0) >= 10).slice(0, 8);
    if (emh.length) h += '<div class="nx-sec" style="margin-top:18px"><h3>Cara a cara de otras temporadas</h3><small>quién de este rival le ha defendido en las 3 anteriores</small></div><ul class="nx-claves">' +
      emh.map(j => { const d = j.defs_hist[0]; return "<li><b>" + esc(j.n) + "</b> ← " + esc(d.n) + '<span class="nx-mu"> · ' + d.pts + " pts en " + Math.round(d.pos) + " posesiones" + (d.p100 != null ? " (" + d.p100 + " por cada 100)" : "") + " · triples " + esc(d.t3) + "</span></li>"; }).join("") + "</ul>";
  }
  return h + '<p class="nx-fine">Datos de ESPN' + (AN.defensa_nba ? " y nba.com" : "") + ". Uso = % de las jugadas de su equipo que acaba él. Ritmo = posesiones por partido.</p>"; }

/* ---------- apartado NBA ---------- */
function renderApp() {
  if (!appEl) return;
  const r = rk(), f = fecha();
  const sub = f ? fechaLarga(f) + (PRO ? " · actualizado a las " + new Date(PRO.actualizado).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }) : "") : "Picks, jugadores y comunidad";
  if (GRATIS && view === "planes") view = "hoy";
  if (view === "analisis" || view === "partidos") view = anSel && gameOf(anSel) ? "partido" : "hoy";
  const COM = grupoDe(view) === "com";
  if (!COM && GRUPOS.some(g => g[0] !== "com" && g[3].includes(view))) ultNba = view;
  const g_ = grupoDe(view); if (COM && user && META) loadGordo(); if (g_ && g_ !== "admin") ULTSUB[g_] = view;
  const TIT = { hoy: ["Esta noche", f ? fechaLarga(f) : ""], planes: ["Planes", role ? "Ahora tienes " + planName(role) : "Elige el que te encaje"], millie: ["Millie", "Sus picks, sus predicciones y cuánto acierta"], an: ["Análisis", "Busca líneas, mira jugadores y arma combinadas"], com: ["Comunidad", "Picks de la gente, corregidos solos cada mañana"] }[g_ || view] || ["NBA", ""];
  let h = '<div class="nx' + (COM ? " nx-com" : "") + '"><header class="nx-bar"><div><h2>' + TIT[0] + "</h2>" + (TIT[1] ? "<p>" + esc(TIT[1]) + "</p>" : "") + "</div>" +
    (isAdm() ? '<button type="button" class="nx-btn ghost sm" data-nxv="admin">Admin</button>' : "") +
    (GRATIS ? (loading ? '<span class="nx-mu">Cargando…</span>' : "") : '<button type="button" class="nx-plan ' + role + '" data-nxv="planes">' + (loading ? "Cargando…" : planName(role)) + "</button>") + "</header>";
  h += '<div class="nx-body">' + (COM ? gordoMini() : "");
  { const x = diasPlan(); if (x && x.d <= 7) h += avisoPlanHTML("nba"); }
  const G_ = GRUPOS.find(x => x[0] === g_);
  if (G_) h += '<nav class="nx-subnav" aria-label="' + G_[1] + '">' + G_[3].concat(COM && user ? ["perfil"] : []).map(v => { const on = view === v || (v === "hoy" && view === "partido") || (v === "perfil" && view === "perfil" && perfilUid === user?.uid) || (v === "feed" && view === "perfil" && perfilUid !== user?.uid);
    return '<button type="button" data-nxv="' + v + '"' + (on ? ' aria-current="page"' : "") + ">" + IC(SUBIC[v], "sm") + "<span>" + SUBTXT[v] + "</span>" + (v === "picks" && r < 1 ? IC("lock", "sm") : "") + "</button>"; }).join("") + "</nav>";
  if (view === "feed") h += feedHTML();
  else if (view === "ranking") h += rankingHTML();
  else if (view === "perfil") h += perfilHTML();
  else if (view === "analisis") h += analisisHTML();
  else if (view === "noticias") h += noticiasHTML();
  else if (view === "admin") h += isAdm() ? adminHTML() : "";
  else if (view === "directo") h += directoHTML();
  else if (view === "match") h += matchHTML();
  else if (view === "buscador") h += buscadorHTML();
  else if (view === "temporada") h += temporadaHTML();
  else if (view === "mimillie") h += miMillieHTML();
  else if (view === "planes") h += (user ? "" : '<p class="nx-mu" style="margin:0 0 14px">Entra con Google para elegir plan.</p>') + plansHTML();
  else if (view === "resultados") h += aciertoHTML() + (r < 1 ? lockHTML("El acierto día a día, en Premium", "premium", "El histórico de aciertos de los picks de Millie, día a día y por estadística.") : resultsHTML());
  else if (view === "jugadores") {
    h += '<div class="nx-search"><span aria-hidden="true">'+IC("search","sm")+'</span><input id="nxQ" type="search" placeholder="Busca un jugador de esta noche: nombre o equipo" autocomplete="off" spellcheck="false" aria-label="Buscar jugador" value="' + esc(q) + '"></div>' +
      (r < 2 && !pSel ? '<p class="nx-fine" style="margin:-4px 0 12px">Elige jugador, estadística, línea y Más/Menos para montar tu pick y publicarlo. Con <button class="nx-link" type="button" data-nxlogin="1">tu cuenta</button> ves el % del modelo en cada línea.</p>' : "") +
      '<div id="nxQres"' + (pSel && !q ? " hidden" : "") + ">" + searchList() + '</div><div id="nxPl">' + playerHTML() + "</div>";
  }
  else if (view === "picks") {
    if (r >= 1) { const falta = games().filter(p => !LOGS[p.id]); if (falta.length && rzAt !== fecha()) { rzAt = fecha(); Promise.all(falta.map(p => loadLog(p.id))).then(() => { if (view === "picks") renderKeep(); }); } }
    if (r < 1) h += lockHTML("Los 3 mejores picks de la noche están en Premium", "premium", "Uno por partido, donde el modelo ve más ventaja, con sus motivos.");
    else if (loading || (!T3 && !MVP)) h += '<p class="nx-mu">Cargando picks…</p>';
    else {
      const top = (MVP || T3).top3;
      h += nivelHTML("S") + nivelHTML("T") + nivelHTML("R");
      h += '<div class="nx-sec"><h3>Picks de valor</h3><small>los que más pagan · 74 % de acierto en la prueba de 35 noches</small></div><div class="nx-grid">' + top.map((k, i) => card(k, i, gameOf(k.partido), true)).join("") + "</div>";
      if (MVP) {
        h += '<div class="nx-sec" style="margin-top:28px"><h3>Todos los picks</h3><small>' + pickList().length + " picks</small></div>";
        for (const p of games()) { const ks = MVP.partidos[p.id] || []; if (!ks.length) continue;
          h += '<div class="nx-game-h"><span class="nx-chip" style="background:' + esc(p[p.visitante].c1) + '">' + logoHTML(p.visitante, "mini") + esc(p.visitante) + '</span><i>@</i><span class="nx-chip" style="background:' + esc(p[p.local].c1) + '">' + logoHTML(p.local, "mini") + esc(p.local) + '</span><button class="nx-link" type="button" data-nxgo="' + esc(p.id) + '" style="margin-left:auto">ver partido</button></div>' + ks.map(k => row(k, p)).join(""); }
      } else h += '<div style="margin-top:24px">' + lockHTML("El resto de picks de la noche están en MVP", "mvp", "Todos los picks recomendados del modelo, partido a partido.") + "</div>";
    }
  }
  else if (view === "hoy") h += hoyHTML();
  else if (view === "partido") h += fichaHTML();
  else if (view === "combi") h += comboHTML();
  h += '<p class="nx-msg" role="status">' + esc(msg) + '</p><p class="nx-fine">Estimaciones estadísticas' + (PRO ? " con " + PRO.n_partidos_temporada + " partidos de la temporada y el parte de lesiones del día" : "") + ". No garantizan ganancias: apuesta solo lo que puedas permitirte perder. Solo +18.</p></div>" + slipHTML() + "</div>";
  appEl.innerHTML = h; nbaNavSync();
}
/* Comunidad va aparte en el menú: es la misma app, pero con su propia entrada */
function nbaNavSync() {
  const nb = APP.tab === "nba", g = grupoDe(view), com = nb && g === "com", mt = nb && g === "millie", an = nb && g === "an", pl = nb && view === "planes";
  const n = document.querySelector('#sideNav [data-t="nba"]'), c = $("navComu");
  if (n) n.classList.toggle("on", nb && !com && !mt && !an && !pl); if (c) c.classList.toggle("on", com);
  $("navMatch")?.classList.toggle("on", mt); $("navAn")?.classList.toggle("on", an); $("navPlanes")?.classList.toggle("on", pl);
  $("navMore")?.classList.toggle("on", com || an || pl || ($("navMore")?.classList.contains("on") && !nb)); }
const irA = fv => () => { NAV.length = 0; msg = ""; view = fv(); if ($("moreSheet")) $("moreSheet").hidden = true; openNba(); if (APP.tab === "nba") renderApp(); window.scrollTo(0, 0); };
for (const [id, fv] of [["navMatch", () => ULTSUB.millie || "picks"], ["navAn", () => ULTSUB.an || "buscador"], ["moreAn", () => ULTSUB.an || "buscador"], ["navPlanes", () => "planes"], ["morePlanes", () => "planes"],
  ["moreComu", () => { const v = ULTSUB.com && !(ULTSUB.com === "perfil" && !user) ? ULTSUB.com : "feed"; if (v === "feed") loadPosts(); return v; }]])
  $(id)?.addEventListener("click", irA(fv));
window.nbaNavSync = nbaNavSync;
if ($("navComu")) $("navComu").addEventListener("click", () => { NAV.length = 0; msg = ""; view = ULTSUB.com || "feed"; if (view === "perfil" && !user) view = "feed"; if (view === "feed") loadPosts(); openNba(); if (APP.tab === "nba") renderApp(); });
{ const n = document.querySelector('#sideNav [data-t="nba"]'); if (n) n.addEventListener("click", () => { if (grupoDe(view) !== "hoy") { NAV.length = 0; msg = ""; view = ULTSUB.hoy && ULTSUB.hoy !== "partido" ? ULTSUB.hoy : "hoy"; renderApp(); } }); }

/* ---------- el bank es Premium; Pro quita los anuncios ---------- */
function bankLockHTML() {
  const started = !!(APP.S && APP.S.started);
  if (GRATIS) return '<div class="nx"><div class="nx-body"><div class="nx-sec"><h3>Entra para usar tu bank</h3><small>' + (started ? "tu historial sigue aquí; para apuntar apuestas entra con tu cuenta" : "cuánto apostar, historial, números, calendario y más") + "</small></div>" + plansHTML() + "</div></div>";
  return '<div class="nx"><div class="nx-body"><div class="nx-sec"><h3>Tu bank es Premium</h3><small>' + (started ? "tu historial sigue aquí: puedes verlo, pero para apuntar apuestas necesitas Premium" : "gestiona tu bank: cuánto apostar, historial, números, calendario y más") + "</small></div>" +
    (user ? "" : '<p><button class="nx-btn" type="button" data-nxlogin="1">Entrar con Google</button></p>') + plansHTML("premium") + "</div></div>"; }
function gate() {
  const lock = authDone && rk() < 1 && !loading;
  document.body.classList.toggle("rt-nobank", lock);
  if (lock) { const h = bankLockHTML(); if (lockMain.innerHTML !== h) lockMain.innerHTML = h; if (lockWel.innerHTML !== h) lockWel.innerHTML = h; }
  const noAds = GRATIS || rk() >= 2;
  document.body.classList.toggle("no-ads", noAds);
  try { localStorage.setItem("rt-noads", noAds ? "1" : "0"); } catch (e) {}
}
let colaAntes = -1;
document.addEventListener("click", e => {   // nadie sin Premium apunta apuestas, aunque llegue al botón
  if (e.target.closest("#add") && authDone && rk() < 1) { e.preventDefault(); e.stopImmediatePropagation(); gate(); APP.showTab("main"); return; }
  if (e.target.closest("#add") && cola) colaAntes = (APP.S.bets || []).length;   // antes de que la app apunte
}, true);

/* ---------- Ajustes ---------- */
function renderCfg() {
  let h = '<div class="nb-acct">';
  if (user) h += '<div class="nb-me">' + uav(PERFIL?.nombre || user.displayName, PERFIL?.foto || user.photoURL, "", user.uid) + "<div><b>" + esc(PERFIL?.nombre || user.displayName || "") + "</b><small>" + esc(user.email || "") + " · una sola cuenta para picks, comunidad y bank</small></div>" +
    '<button class="nx-btn ghost sm" type="button" data-nxuser="' + esc(user.uid) + '">Editar perfil</button><button class="nx-btn ghost sm" type="button" data-nxlogout="1">Cerrar sesión</button></div>';
  if (!user) h += '<p class="tl-note" style="margin:0">Entra con tu cuenta de Google: es la misma para la NBA, la comunidad y tu bank.</p><p style="margin:0"><button class="nx-btn" type="button" data-nxlogin="1">Entrar con Google</button></p>';
  else {
    let txt = "<b>Tu plan:</b> " + planName(role);
    if (role && !stripeRole && grant) txt += " (código " + esc(grant.codigo) + (grant.dias || grant.hasta ? ", hasta el " + grantHasta(grant) + (diasPlan() ? " · quedan " + diasPlan().d + " días" : "") : ", para siempre") + ")";
    if (!GRATIS) h += '<p style="margin:0">' + txt + "</p>";
    if (!GRATIS && role !== "mvp") h += '<form class="nb-code" id="nbCodeForm"><label for="nbCodeIn" style="font-size:13px;color:var(--mu)">¿Tienes un código?</label><input id="nbCodeIn" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="TU-CODIGO" maxlength="40"><button class="nx-btn" type="submit">Canjear</button></form>';
    h += '<p style="margin:0;display:flex;gap:8px;flex-wrap:wrap"><button class="nx-btn" type="button" data-nxopen="1">Abrir NBA</button>' + (stripeRole ? '<button class="nx-btn ghost" type="button" data-nxportal="1">Gestionar suscripción</button>' : "") +
      (GRATIS || role === "mvp" ? "" : '<button class="nx-btn gold" type="button" data-nxshow="1">' + (role ? "Mejorar plan" : "Ver planes") + "</button>") + "</p>";
  }
  h += '<p class="nx-msg" role="status">' + esc(msgCfg) + "</p></div>";
  $("nbaCfgBody").innerHTML = h;
}
function renderAll() { gate(); navSync(); renderCfg(); userBox(); if (APP.tab === "nba") renderApp(); else if (APP.tab === "hub") renderHub(); }
/* la cuenta de Google es la de todo: la caja de la barra lateral enseña tu foto, nombre y plan y abre tu perfil */
function userBox() {
  const n = $("userName"), pl = $("userPlan"), av = $("userAvatar");
  if (!user || !n) return;
  n.textContent = PERFIL?.nombre || user.displayName || user.email || "";
  if (pl) pl.textContent = GRATIS ? (isAdm() ? "Admin" : "Ver mi perfil") : "Plan " + planName(role);
  const f = PERFIL?.foto || user.photoURL || "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" rx="20" fill="#e8620c"/><text x="20" y="26" font-family="Arial,sans-serif" font-size="17" font-weight="700" fill="#fff" text-anchor="middle">' + esc(ini(n.textContent)) + "</text></svg>");
  if (av && av.getAttribute("src") !== f) av.src = f;
}
if ($("userMe")) $("userMe").addEventListener("click", () => { if (user) { if (APP.tab !== "nba") APP.showTab("nba"); loadPerfil(user.uid); } });

/* ---------- datos ---------- */
async function fs() { if (!Fs) Fs = await import(FB_V + "firebase-firestore.js"); return Fs; }
async function loadMeta() {
  try { const F = await fs(); if (!APP.fbDb) return;
    const [m, h, k] = await Promise.all([F.getDoc(F.doc(APP.fbDb, "premium_meta", "ultimo")), F.getDoc(F.doc(APP.fbDb, "historial", "resumen")), F.getDoc(F.doc(APP.fbDb, "ranking", "global")).catch(() => null)]);
    META = m.exists() ? m.data() : null; HIST = h.exists() ? h.data() : null; RK = k && k.exists() ? k.data() : null;
    parseMeta(); if (!PRO) { loadMem(); loadSlip(); }
  } catch (e) { console.error(e); } }
async function refreshRole(force) {
  if (!user) { role = stripeRole = ""; grant = null; return; }
  if (GRATIS) { role = "mvp"; stripeRole = ""; grant = null; return; }   // todo abierto para cualquier cuenta
  try { stripeRole = ((await user.getIdTokenResult(!!force)).claims.stripeRole || "").toLowerCase(); } catch (e) { stripeRole = ""; }
  try { const F = await fs(); const g = await F.getDoc(F.doc(APP.fbDb, "grants", user.uid)); grant = g.exists() ? g.data() : null; } catch (e) { grant = null; }
  await loadPrueba(); await loadBizPend();
  const gp = grantVigente(grant);
  role = (RANK[stripeRole] || 0) >= (RANK[gp] || 0) ? stripeRole : gp;
  if (!(role in RANK)) role = "";
  if (isAdm()) role = "mvp";   // la cuenta de administrador lo tiene todo desbloqueado
  let pl = null; try { pl = sessionStorage.getItem("rt-prueba-login"); sessionStorage.removeItem("rt-prueba-login"); } catch (e) {}
  if (pl && puedeProbar()) setTimeout(empezarPrueba, 400);
}
async function loadData() {
  PRO = MVP = T3 = null;
  if (!rk() || !META) { loadMem(); loadSlip(); return; }
  try {
    const F = await fs(), db = APP.fbDb, get = async (c) => { const s = await F.getDoc(F.doc(db, c, META.fecha)); return s.exists() ? JSON.parse(s.data().data) : null; };
    if (rk() >= 3) MVP = await get("picks"); else T3 = await get("top3");
    if (rk() >= 2) PRO = await get("premium");
    loadMem(); loadSlip();
  } catch (err) { console.error(err); msg = "No se han podido cargar los datos de hoy. Prueba a recargar en unos minutos."; }
}
async function ensurePerfil() {
  if (!user) { PERFIL = null; return; }
  try { const F = await fs(), ref = F.doc(APP.fbDb, "perfiles", user.uid), s = await F.getDoc(ref);
    if (s.exists()) { PERFIL = s.data();
      if (PERFIL.foto && !fotoOk(PERFIL.foto)) { PERFIL.foto = ""; F.updateDoc(ref, { foto: "" }).catch(() => {}); } }   // foto antigua no permitida
    else { let n = (user.displayName || "Usuario").slice(0, 30); if (malo(n)) n = "Usuario";
      PERFIL = { nombre: n, foto: fotoOk(user.photoURL || "") && user.photoURL.length <= 600 ? user.photoURL : "", sigue: [], x: "" };
      let rf = ""; try { rf = localStorage.getItem("rt-ref") || ""; } catch (e) {}
      await F.setDoc(ref, { ...PERFIL, creado: F.serverTimestamp(), ...(rf && rf !== user.uid && rf.length <= 128 ? { ref: rf } : {}) }); }
    PERF[user.uid] = PERFIL;
  } catch (e) { console.error(e); PERFIL = PERFIL || { nombre: user.displayName || "Usuario", foto: user.photoURL || "", sigue: [] }; } }
async function loadPosts(force) {
  if (!user || (!force && POSTS && Date.now() - postsAt < 60e3)) return;
  try { const F = await fs(), s = await F.getDocs(F.query(F.collection(APP.fbDb, "posts"), F.orderBy("creado", "desc"), F.limit(80)));
    POSTS = s.docs.map(d => ({ id: d.id, data: d.data() })); postsAt = Date.now();
    await cargarPerfiles(POSTS.map(d => d.data.uid));
  } catch (e) { console.error(e); POSTS = POSTS || []; msg = "No se pudo cargar la comunidad."; }
  if (APP.tab === "nba" && view === "feed") renderApp(); else if (APP.tab === "hub") renderHub(); }
async function loadPerfil(uid) {
  perfilUid = uid; perfilPosts = null; view = "perfil"; editOpen = false; renderApp(); appEl.scrollIntoView({ block: "start" });
  await cargarPerfiles([uid]); if (user && uid === user.uid) await cargarAfil();
  try { const F = await fs(), s = await F.getDocs(F.query(F.collection(APP.fbDb, "posts"), F.where("uid", "==", uid), F.limit(100)));
    perfilPosts = s.docs.map(d => ({ id: d.id, data: d.data() })).sort((a, b) => (b.data.creado?.seconds || 0) - (a.data.creado?.seconds || 0));
  } catch (e) { console.error(e); perfilPosts = []; }
  if (view === "perfil" && perfilUid === uid) renderApp(); }
window.nbaAuth = async u => {
  const cambio = (user && user.uid) !== (u && u.uid);
  user = u; loading = !!u; authDone = !u;
  await checkAdm(u);
  try { mEnAuth(u); } catch (e) {}
  if (cambio) { loadSlip(); loadMem(); WHY.clear(); cbSim = null; PERFIL = null; VERIF = VERIF || new Set(); POSTS = null; }   // nada de la cuenta anterior
  renderAll();
  await loadMeta(); await refreshRole(false);
  if (u && !role && new URLSearchParams(location.search).get("pago") === "ok") {
    msg = "Pago recibido. Activando tu plan…"; loading = false; renderAll();
    for (let i = 0; i < 15 && !role; i++) { await new Promise(r => setTimeout(r, 2000)); await refreshRole(true); }
    msg = role ? "" : "Tu plan aún no aparece. Recarga la página en un minuto.";
  }
  await Promise.all([loadData(), ensurePerfil(), loadVerif()]); loading = false; authDone = true; renderAll();
  if (u) loadPosts(true).then(() => { if (APP.tab === "hub") renderHub(); });
  if (u && rk() >= 2) loadAnalisis();
  if (u && window.__nxAbrirPerfil) { const id = window.__nxAbrirPerfil; window.__nxAbrirPerfil = ""; if (APP.tab !== "nba") APP.showTab("nba"); loadPerfil(id); }
};

/* ---------- publicar y seguir ---------- */
/* ---------- mayoría de edad: se confirma una vez, antes de publicar, editar el perfil o activar un plan ---------- */
function mayorOk() {
  if (!user || (PERFIL && PERFIL.mayor18)) return Promise.resolve(true);
  try { if (localStorage.getItem("rt-18-" + user.uid) === "1") { PERFIL = PERFIL || {}; PERFIL.mayor18 = true; return Promise.resolve(true); } } catch (e) {}
  return new Promise(res => {
    const old = $("nxEdad"); if (old) old.remove();
    const box = document.createElement("div"); box.id = "nxEdad"; box.className = "nx-fotobox"; box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-labelledby", "nxEdadT");
    box.innerHTML = '<form class="in nx-edad"><div class="hd"><b id="nxEdadT">Solo para mayores de 18 años</b></div><p>Millie Picks trata sobre apuestas deportivas. Para publicar en la comunidad, editar tu perfil o activar un plan tienes que ser mayor de edad.</p>' +
      '<label class="ck"><input type="checkbox" id="nxEdadCk" required><span>Confirmo que tengo <b>18 años o más</b>.</span></label><p class="nx-fine">Si las apuestas te están causando problemas, pide ayuda en <a href="https://www.jugarbien.es" target="_blank" rel="noopener">jugarbien.es</a>.</p>' +
      '<div class="nx-acts"><button type="submit" class="nx-btn" id="nxEdadOk" disabled>Confirmar</button><button type="button" class="nx-btn ghost" data-edad="no">Ahora no</button></div></form>';
    document.body.appendChild(box);
    const ck = $("nxEdadCk"), ok = $("nxEdadOk"); ck.focus();
    ck.addEventListener("change", () => { ok.disabled = !ck.checked; });
    const fin = v => { box.remove(); res(v); };
    box.querySelector("[data-edad=no]").addEventListener("click", () => { msg = msgCfg = "Para eso tienes que confirmar que eres mayor de 18 años."; renderAll(); fin(false); });
    box.addEventListener("keydown", e => { if (e.key === "Escape") box.querySelector("[data-edad=no]").click(); });
    box.querySelector("form").addEventListener("submit", async e => { e.preventDefault(); if (!ck.checked) return; ok.disabled = true;
      // se guarda en tu perfil; si la nube no deja (perfil sin crear o reglas viejas), vale igual en este dispositivo para no dejarte atascado
      try { const F = await fs(), ref = F.doc(APP.fbDb, "perfiles", user.uid), sn = await F.getDoc(ref);
        if (sn.exists()) await F.updateDoc(ref, { mayor18: F.serverTimestamp() });
        else await F.setDoc(ref, { nombre: (user.displayName || "Usuario").slice(0, 30), foto: "", sigue: [], creado: F.serverTimestamp(), mayor18: F.serverTimestamp() }); }
      catch (er) { console.error("mayor18 no guardado en la nube:", er); }
      try { localStorage.setItem("rt-18-" + user.uid, "1"); } catch (er) {}
      PERFIL = PERFIL || {}; PERFIL.mayor18 = true; fin(true); });
  }); }
async function publicar(legs) {
  if (!user) { msg = "Entra con Google para publicar."; renderApp(); APP.login(); return; }
  if (!legs.length || busy) return;
  if (!(await mayorOk())) return;
  if (legs.some(l => l.t === "libre" && (malo(l.d) || malo(l.ev)))) { msg = "Ese texto no está permitido en la comunidad. Cámbialo para publicar."; renderApp(); return; }
  if (legs.some(l => l.t === "libre" && !String(l.d || "").trim())) { msg = "Escribe el pick de cada selección."; renderApp(); return; }
  if (legs.some(l => empezado(gameOf(l.gid)))) { msg = "Hay una selección de un partido que ya ha empezado: quítala para publicar."; renderApp(); return; }
  const mios = (POSTS || []).filter(d => d.data.uid === user.uid && d.data.fecha === fecha()).length;
  if (mios >= 20) { msg = "Máximo 20 publicaciones por noche."; renderApp(); return; }
  busy = true; msg = "Publicando…"; renderApp();
  try {
    const F = await fs(), odds = legs.map(l => parseFloat(l.o) > 1 ? Math.round(parseFloat(l.o) * 100) / 100 : null);
    await F.addDoc(F.collection(APP.fbDb, "posts"), {
      uid: user.uid, nombre: (PERFIL?.nombre || user.displayName || "Usuario").slice(0, 30), foto: [PERFIL?.foto, user.photoURL].find(f => fotoOk(f) && f.length <= 600) || "",
      fecha: fecha() || hoyLocal(), creado: F.serverTimestamp(), tipo: legs.some(l => l.lad) ? "escalera" : legs.length > 1 ? "combi" : "pick", estado: "pendiente",
      cuota: !legs.some(l => l.lad) && odds.every(o => o) ? Math.round(odds.reduce((a, b) => a * b, 1) * 100) / 100 : null,
      legs: legs.map((l, i) => l.t === "libre" ? { t: "libre", sp: l.sp || "", ev: (l.ev || "").slice(0, 80), d: (l.d || "").slice(0, 80), o: odds[i], ...(l.lad ? { lad: 1, st: l.st || "" } : {}) }
        : { gid: l.gid, a: l.a, b: l.b, j: l.j, eq: l.eq, sk: l.sk, st: l.st, lado: l.lado, linea: l.linea, o: odds[i], ...(l.lad ? { lad: 1 } : {}) }) });
    mSumar(["publica"]); slip = []; slipOpen = false; saveSlip(); msg = "Publicado en la comunidad."; view = "feed"; busy = false;
    await loadPosts(true); renderApp();
  } catch (e) { console.error(e); busy = false; msg = "No se pudo publicar. ¿Están puestas las reglas nuevas de Firebase?"; renderApp(); } }
async function seguir(uid) {
  if (!user) { APP.login(); return; }
  if (!PERFIL || uid === user.uid) return;
  const ya = sigo(uid);
  PERFIL.sigue = ya ? PERFIL.sigue.filter(x => x !== uid) : [...(PERFIL.sigue || []), uid]; renderApp();
  try { const F = await fs(); await F.updateDoc(F.doc(APP.fbDb, "perfiles", user.uid), { sigue: ya ? F.arrayRemove(uid) : F.arrayUnion(uid) }); }
  catch (e) { console.error(e); msg = "No se pudo guardar."; PERFIL.sigue = ya ? [...PERFIL.sigue, uid] : PERFIL.sigue.filter(x => x !== uid); renderApp(); } }
async function borrar(id) {
  try { const F = await fs(); await F.deleteDoc(F.doc(APP.fbDb, "posts", id)); POSTS = (POSTS || []).filter(d => d.id !== id); if (perfilPosts) perfilPosts = perfilPosts.filter(d => d.id !== id); renderApp(); }
  catch (e) { msg = "Solo se puede borrar en los 10 primeros minutos."; renderApp(); } }
const postById = id => (POSTS || []).concat(perfilPosts || []).find(d => d.id === id);

/* ---------- apuntar en el bank ---------- */
const setF = (id, v, ev) => { const el = $(id); if (!el) return; el.value = v; el.dispatchEvent(new Event(ev || "input", { bubbles: true })); };
function toast(html) {
  const old = $("nbaToast"); if (old) old.remove();
  const t = document.createElement("div"); t.id = "nbaToast"; t.className = "nx-toast";
  t.innerHTML = "<div>" + html + '</div><button type="button" aria-label="Cerrar">✕</button>';
  t.querySelector("button").onclick = () => t.remove();
  $("t-main").prepend(t); window.scrollTo({ top: 0, behavior: "smooth" });
}
function apuntarLegs(legs) {   // una selección → apuesta simple; varias → combinada
  if (!legs.length) return;
  if (legs.some(l => l.lad)) { colaEscalera(legs); return; }
  if (legs.length === 1 && legs[0].t === "libre") { const l = legs[0], o = parseFloat(l.o) > 1 ? parseFloat(l.o) : null;
    if (rk() < 1) { APP.showTab("main"); return; }
    APP.showTab("main"); setF("nSport", l.sp && (APP.sports ? APP.sports() : []).includes(l.sp) ? l.sp : "⚽ Fútbol", "change");
    setF("nTa", l.ev || ""); setF("nTb", ""); setF("nPick", l.d || ""); setF("nOdds", o ? String(o).replace(".", ",") : "");
    toast("<b>" + esc(l.d) + "</b> cargado en la apuesta. Revisa y pulsa <b>Apuntar apuesta</b>."); return; }
  if (rk() < 1) { APP.showTab("main"); return; }   // enseña el candado del bank
  if (legs.length === 1) { const l = legs[0], o = parseFloat(l.o) > 1 ? parseFloat(l.o) : null;
    APP.showTab("main"); setF("nSport", "🏀 Baloncesto", "change"); setF("nComp", "nba", "change");
    setF("nTa", NOMBRE[l.a] || l.a); setF("nTb", NOMBRE[l.b] || l.b); setF("nPick", legTxt(l)); setF("nOdds", o ? o.toFixed(2) : ""); setF("nBook", l.casa || "");
    if (typeof l.p === "number" && o) setF("nProb", ((0.5 * l.p + 0.5 / (o * 1.05)) * 100).toFixed(1));
    const acc = $("dataAcc"); if (acc) acc.open = true;
    toast("<b>" + esc(l.j) + "</b> cargado en la apuesta. " + (o ? "" : "Pon la cuota de tu casa. ") + "Revisa y pulsa <b>Apuntar apuesta</b>."); return; }
  if (!APP.setLegs) { msg = "Actualiza la app (recarga) para apuntar combinadas."; renderApp(); return; }
  APP.showTab("main"); setF("nSport", "🎲 Combinada / Otro", "change");
  APP.setLegs(legs.map(l => l.t === "libre" ? { sp: (APP.sports ? APP.sports() : []).includes(l.sp) ? l.sp : "⚽ Fútbol", c: "", a: l.ev || "", b: "", d: (l.d || "").slice(0, 60), o: l.o ? String(l.o) : "" }
    : { sp: "🏀 Baloncesto", c: "nba", a: NOMBRE[l.a] || l.a, b: NOMBRE[l.b] || l.b, d: legTxt(l).slice(0, 60), o: l.o ? String(l.o) : "" }));
  const all = legs.every(l => parseFloat(l.o) > 1), known = legs.every(l => typeof l.p === "number");
  if (all && known) setF("nProb", (legs.reduce((a, l) => a * (0.5 * l.p + 0.5 / (parseFloat(l.o) * 1.05)), 1) * 100).toFixed(1));
  setF("nMemo", "Combinada NBA · " + legs.length + " selecciones");
  const acc = $("dataAcc"); if (acc) acc.open = true;
  toast("<b>Combinada de " + legs.length + "</b> cargada. " + (all ? "" : "Pon la cuota de cada selección que falte. ") + "Revisa y pulsa <b>Apuntar apuesta</b>.");
}
function apuntar(key) {
  const { k, p } = findPick(key); if (!k || !p) return;
  if (rk() < 1) { APP.showTab("main"); return; }
  const best = cuotasLinea(k)[0];
  APP.showTab("main");
  setF("nSport", "🏀 Baloncesto", "change"); setF("nComp", "nba", "change");
  setF("nTa", NOMBRE[p.local] || p.local); setF("nTb", NOMBRE[p.visitante] || p.visitante);
  setF("nPick", k.jugador + " · " + (k.lado === "MÁS" ? "Más" : "Menos") + " de " + k.linea + " " + statTxt(k.stat));
  setF("nOdds", (best ? best.cuota : k.minima).toFixed(2));
  setF("nBook", best ? best.casa : "");
  // el modelo sobreestima su ventaja: a tu calculadora le pasamos la probabilidad AJUSTADA
  const cuota = best ? best.cuota : k.minima, pAj = 0.5 * k.prob + 0.5 / (cuota * 1.05);
  setF("nProb", (pAj * 100).toFixed(1));
  setF("nMemo", "Pick NBA · proyección " + k.proy + " · prob. modelo " + Math.round(k.prob * 100) + "% · ajustada " + Math.round(pAj * 100) + "%");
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
  const hb = $("nxHist"); if (hb) hb.innerHTML = histHTML(p, r, pStat);
}

/* ---------- pagos y códigos ---------- */
async function subscribe(plan) {
  if (!user) { msg = msgCfg = "Primero entra con tu cuenta de Google."; renderAll(); await APP.login(); return; }
  if (!(await mayorOk())) return;
  if (stripeRole) return portal();
  mSumar(["pago_click"]);
  const price = { premium: CFG.premiumPrice, pro: CFG.proPrice, mvp: CFG.mvpPrice }[plan];
  if (!price && bizOn()) { bizumDialog(plan); return; }
  if (!price) { msg = msgCfg = PAGO_PRONTO + (puedeProbar() ? " Mientras tanto puedes probar Premium 7 días gratis." : "") + " Si tienes un código, canjéalo en Ajustes."; renderAll(); return; }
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
  if (!(await mayorOk())) return;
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
    if ((RANK[c.plan] || 0) <= rk()) return say("Ya tienes " + planName(role) + ", que incluye todo lo de ese código.");
    const b = F.writeBatch(db);
    b.set(F.doc(db, "grants", user.uid), { plan: c.plan, codigo: code, dias: c.dias, desde: F.serverTimestamp(), ...(c.hasta ? { hasta: c.hasta } : {}) });
    b.update(ref, { usados: F.increment(1) });
    await b.commit();
    await refreshRole(false); await loadData();
    msgCfg = "Código canjeado. Tienes " + planName(c.plan) + (c.hasta ? " hasta el " + new Date(c.hasta.toDate().getTime() - 1).toLocaleDateString("es-ES", { timeZone: "Europe/Madrid", day: "numeric", month: "long" }) + " incluido." : c.dias ? " durante " + c.dias + " días." : " para siempre.");
    msg = ""; renderAll();
  } catch (err) { console.error(err); say(String(err && (err.code || err.message) || "").includes("permission") ? "No se pudo canjear: Firebase no lo permite todavía. Hay que pegar las reglas nuevas en Firebase (reglas-firebase-nuevas.txt)." : "No se pudo canjear el código. Comprueba que está bien escrito."); }
}
function openNba(v) { if (v) view = v; APP.showTab("nba"); }

/* ---------- menú "Mi bank" plegable ---------- */
let navOpen = (() => { try { return localStorage.getItem("rt-navbank") === "1"; } catch (e) { return false; } })(), lastTab = "";
function navSync() {
  const b = $("navBank"), sub = $("navBankSub"); if (!b || !sub) return;
  const inBank = BANK_T.includes(APP.tab);
  if (inBank && APP.tab !== lastTab && !navOpen) navOpen = true;
  lastTab = APP.tab;
  sub.classList.toggle("closed", !navOpen); b.setAttribute("aria-expanded", navOpen); b.classList.toggle("has-on", inBank && !navOpen);
}
if ($("navBank")) $("navBank").addEventListener("click", () => { navOpen = !navOpen; try { localStorage.setItem("rt-navbank", navOpen ? "1" : "0"); } catch (e) {} navSync(); });

/* ---------- escalera → Apostar (línea a línea) o → boleto de la comunidad ---------- */
const hoyLocal = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
function ladLegs() {
  if (!APP.ladder) return null;
  const { L, M } = APP.ladder(); if (!L.ok) { alert(L.warn || "Revisa las cuotas y el presupuesto de la escalera."); return null; }
  return L.steps.map((st, i) => ({ t: "libre", lad: 1, sp: M.sport || "⚽ Fútbol", ev: M.ev || "", d: String(st.label || "Línea " + (i + 1)), st: "importe " + L.stakes[i].toFixed(2).replace(".", ",") + " €",
    o: String(L.odds[i]), stake: L.stakes[i], comp: M.comp || "", book: M.book || "", id: "lad|" + i }));
}
function colaEscalera(legs) {
  if (rk() < 1) { APP.showTab("main"); return; }
  cola = { legs, i: 0, lid: APP.newId ? APP.newId() : String(Date.now()), n0: (APP.S.bets || []).length };
  cargarCola();
}
function cargarCola() {
  if (!cola) return; const l = cola.legs[cola.i];
  APP.showTab("main"); setF("nSport", l.sp, "change"); if (l.comp) setF("nComp", l.comp, "change");
  if (l.gid) { setF("nTa", NOMBRE[l.a] || l.a); setF("nTb", NOMBRE[l.b] || l.b); } else { setF("nTa", l.ev || ""); setF("nTb", ""); } setF("nPick", l.d); setF("nOdds", String(l.o).replace(".", ",")); setF("nBook", l.book || "");
  if (l.stake) setF("nCustomStake", l.stake.toFixed(2));
  const acc = $("dataAcc"); if (acc) acc.open = true;
  toast("<b>Escalera · línea " + (cola.i + 1) + " de " + cola.legs.length + "</b>: " + esc(l.d) + " @ " + esc(String(l.o).replace(".", ",")) + (l.stake ? " · " + l.stake.toFixed(2).replace(".", ",") + " €" : "") +
    ". Revisa y pulsa <b>Apuntar apuesta</b>: después se carga la siguiente. <button type=\"button\" class=\"nx-link\" data-nxcolax=\"1\">Cancelar escalera</button>");
}
document.addEventListener("click", e => {
  if (e.target.closest("#ladNba")) { NAV.length = 0; view = "jugadores"; pSel = ""; msg = "Elige un jugador de esta noche: dentro tienes su escalera con el % de cada peldaño."; openNba(); return; }
  if (e.target.closest("#ladToForm")) { const ls = ladLegs(); if (ls) colaEscalera(ls); }
  else if (e.target.closest("#ladToSlip")) { const ls = ladLegs(); if (!ls) return;
    if (slip.length && !confirm("Tu boleto se vaciará para poner la escalera. ¿Seguir?")) return;
    slip = ls.map(({ stake, comp, book, ...l }) => l); slipOpen = true; saveSlip(); view = "feed"; msg = "Escalera en tu boleto: publícala en la comunidad."; openNba(); }
  else if (e.target.closest("[data-nxcolax]")) { cola = null; const t = $("nbaToast"); if (t) t.remove(); }
  else if (e.target.closest("#add") && cola) {
    const antes = colaAntes;
    setTimeout(() => { if (!cola) return; const bs = APP.S.bets || [];
      if (bs.length > antes) { bs[bs.length - 1].ladder = cola.lid; if (APP.save) APP.save(); cola.i++;
        if (cola.i < cola.legs.length) cargarCola(); else { cola = null; toast("Escalera apuntada entera en tu historial."); } } }, 60);
  }
});

/* ---------- picks de otros deportes ---------- */
function otroHTML() {
  return '<details class="nx-otro"' + (otroOpen ? " open" : "") + '><summary>Pick de otro deporte <small>(fútbol, tenis…: se publica sin verificar)</small></summary><form id="nxOtro" class="nx-otro-f">' +
    '<label>Deporte<select id="oSp">' + SPORTS_LIBRE.map(x => "<option>" + esc(x) + "</option>").join("") + "</select></label>" +
    '<label>Partido / evento<input id="oEv" maxlength="80" placeholder="Ej. Real Madrid – Sevilla" autocomplete="off"></label>' +
    '<label>Tu pick<input id="oD" maxlength="80" placeholder="Ej. Más de 2,5 goles" autocomplete="off" required></label>' +
    '<label>Cuota<input id="oO" inputmode="decimal" placeholder="1,85" autocomplete="off"></label>' +
    '<button class="nx-btn sm" type="submit">＋ Añadir al boleto</button></form></details>'; }
function addOtro(e) {
  e.preventDefault(); otroOpen = true;
  const d = $("oD").value.trim(), ev = $("oEv").value.trim(), o = $("oO").value.trim().replace(",", ".");
  if (!d) return; if (malo(d) || malo(ev)) { msg = "Ese texto no está permitido en la comunidad."; renderApp(); return; }
  if (slip.some(l => l.lad)) slip = [];
  if (slip.length >= 10) { msg = "Máximo 10 selecciones."; renderApp(); return; }
  slip.push({ t: "libre", id: "libre|" + Date.now(), sp: $("oSp").value, ev, d, o: parseFloat(o) > 1 ? o : "" });
  saveSlip(); slipOpen = true; msg = ""; renderApp(); }

/* ---------- perfiles: foto, nombre, X ---------- */
async function cargarPerfiles(uids) {
  const F = await fs(), falta = [...new Set(uids)].filter(u => u && !(u in PERF)).slice(0, 60);
  await Promise.all(falta.map(async u => { try { const d = await F.getDoc(F.doc(APP.fbDb, "perfiles", u)); PERF[u] = d.exists() ? d.data() : {}; } catch (e) { PERF[u] = {}; } }));
}
const cargarScript = (src, sri) => new Promise((ok, ko) => { if (document.querySelector('script[src="' + src + '"]')) return ok(); const t = document.createElement("script"); if (sri) { t.integrity = sri; t.crossOrigin = "anonymous"; } t.src = src; t.onload = ok; t.onerror = ko; document.head.append(t); });
// huellas de los archivos de nsfwjs 4.3.0: si alguien los cambia en el CDN, el navegador no los ejecuta
const NSFW_SRI = { "models/mobilenet_v2/model.min.js": "sha384-VsoJuRePCgpUmSlvPwW/IXzJGJk8PP0RQuAAGfhwKz2sGb7NroFRHBqD/EySC0vU",
  "models/mobilenet_v2/group1-shard1of1.min.js": "sha384-5F6gcz+dyppqYc8BDH0IbKZcRbVl2c+nUSShQMb1AFhdQES+d3bG5hHNOOIE5Yha",
  "browser/nsfwjs.min.js": "sha384-4jJm97An2ci/Rgpi7dIhM1QRZK4rdRGXtdv44IQ57XOaM1wC9u8BUInsLGzi1AEO" };
let NSFW = null;
async function fotoSegura(img) {   // detector de desnudos en el propio navegador (nsfwjs); si no carga, no se acepta la foto
  if (!NSFW) { const B = "https://cdn.jsdelivr.net/npm/nsfwjs@4.3.0/dist/";
    for (const f of Object.keys(NSFW_SRI)) await cargarScript(B + f, NSFW_SRI[f]);
    NSFW = await window.nsfwjs.load("MobileNetV2"); }
  const pr = await NSFW.classify(img), v = k => (pr.find(x => x.className === k) || {}).probability || 0;
  return v("Porn") + v("Hentai") < 0.35 && v("Sexy") < 0.6; }
async function subirFoto(file) {
  if (!(await mayorOk())) return;
  if (!file || !user) return;
  if (!/^image\//.test(file.type)) { msg = "Elige una imagen."; renderApp(); return; }
  msg = "Revisando la foto…"; renderApp();
  try {
    const url = URL.createObjectURL(file), img = new Image(); img.src = url; await img.decode();
    const c = document.createElement("canvas"), S = 192, r = Math.min(img.width, img.height); c.width = c.height = S;
    c.getContext("2d").drawImage(img, (img.width - r) / 2, (img.height - r) / 2, r, r, 0, 0, S, S); URL.revokeObjectURL(url);
    let ok = false; try { ok = await fotoSegura(c); } catch (err) { console.error(err); msg = "No se pudo comprobar la foto ahora. Inténtalo en un rato."; renderApp(); return; }
    if (!ok) { msg = "Esa foto no está permitida en la comunidad."; renderApp(); return; }
    let q = .85, data = c.toDataURL("image/jpeg", q); while (data.length > 85000 && q > .4) { q -= .1; data = c.toDataURL("image/jpeg", q); }
    const F = await fs(); await F.updateDoc(F.doc(APP.fbDb, "perfiles", user.uid), { foto: data });
    PERFIL.foto = data; PERF[user.uid] = { ...PERFIL }; msg = "Foto actualizada."; renderApp();
  } catch (err) { console.error(err); msg = "No se pudo subir la foto."; renderApp(); } }
async function guardarPerfil(e) {
  e.preventDefault(); if (!user) return;
  if (!(await mayorOk())) return;
  const nombre = $("nxNameIn").value.trim().slice(0, 30), x = $("nxXIn").value.trim().replace(/^@/, "").replace(/^https?:\/\/(www\.)?(x|twitter)\.com\//i, "").slice(0, 15);
  if (!nombre) return;
  if (malo(nombre)) { msg = "Ese nombre no está permitido. Elige otro."; renderApp(); return; }
  if (x && !/^[A-Za-z0-9_]{1,15}$/.test(x)) { msg = "Tu usuario de X solo puede tener letras, números y _ (máx. 15)."; renderApp(); return; }
  try { const F = await fs(); await F.updateDoc(F.doc(APP.fbDb, "perfiles", user.uid), { nombre, x }); Object.assign(PERFIL, { nombre, x }); PERF[user.uid] = { ...PERFIL }; msg = "Perfil guardado."; editOpen = false; }
  catch (err) { console.error(err); msg = "No se pudo guardar el perfil."; } renderApp(); }
async function quitarFoto() { try { const F = await fs(); await F.updateDoc(F.doc(APP.fbDb, "perfiles", user.uid), { foto: "" }); PERFIL.foto = ""; PERF[user.uid] = { ...PERFIL }; renderApp(); } catch (e) {} }
async function denunciar(tipo, obj) {
  if (!user) { APP.login(); return; }
  if (!confirm("¿Denunciar " + (tipo === "post" ? "esta publicación" : "este perfil") + " por contenido ofensivo o spam?")) return;
  try { const F = await fs(); await F.addDoc(F.collection(APP.fbDb, "reportes"), { uid: user.uid, tipo, obj, creado: F.serverTimestamp() }); msg = "Gracias. Lo revisaremos."; }
  catch (e) { msg = "No se pudo enviar la denuncia."; } renderApp(); }
function compartirX(P) {
  const t = P.tipo === "escalera" ? "Mi escalera" : P.legs.length > 1 ? "Mi combinada" : "Mi pick";
  const txt = t + (P.cuota ? " @" + Number(P.cuota).toFixed(2) : "") + "\n" + P.legs.map(l => "· " + legTxt(l) + (l.o ? " @" + Number(l.o).toFixed(2) : "")).join("\n") + "\n\nSígueme en Millie Picks:";
  const url = location.origin + location.pathname + "?u=" + encodeURIComponent(P.uid) + (P.uid ? "&ref=" + encodeURIComponent(P.uid) : "") + "&utm_source=x";
  mSumar(["compartir"]);
  window.open("https://twitter.com/intent/tweet?text=" + encodeURIComponent(txt) + "&url=" + encodeURIComponent(url), "_blank", "noopener"); }
async function cargarAfil() { if (!user) return; try { const F = await fs(), d = await F.getDoc(F.doc(APP.fbDb, "afiliados", user.uid)); AFIL = d.exists() ? d.data() : { invitados: 0, suscritos: 0, meses: 0 }; } catch (e) { AFIL = { invitados: 0, suscritos: 0, meses: 0 }; } }
const linkInvita = () => location.origin + location.pathname + "?ref=" + encodeURIComponent(user ? user.uid : "");

/* ---------- presentación (para quien aún no ha entrado) ---------- */
function introHTML() {
  const top = (RK?.usuarios || []).filter(u => (u.d30 || {}).n > 0).slice(0, 5);
  return '<div class="nx-intro"><div class="nx-intro-h"><h3>La comunidad de picks que se corrige sola</h3><p>Publica tus picks, sigue a los que más aciertan y lleva tu bank con cabeza. Los picks NBA se verifican cada mañana con las estadísticas oficiales: aquí nadie puede borrar sus fallos.</p>' +
    '<div class="nx-acts" style="justify-content:center"><button class="nx-btn" type="button" data-nxlogin="1">Entrar con Google</button><button class="nx-btn ghost" type="button" data-nxv="ranking">Ver el ranking</button></div></div>' +
    '<div class="nx-feats"><div><b>Comunidad</b><span>Picks y combinadas de cualquier deporte. Los NBA, verificados.</span></div><div><b>Ranking y niveles</b><span>Gana puntos acertando: de Novato a Leyenda.</span></div>' +
    '<div><b>Picks del modelo</b><span>Un modelo estadístico analiza cada partido NBA: proyección y % de cada línea.</span></div><div><b>Tu bank</b><span>Cuánto apostar en cada pick, tu historial y tus números reales.</span></div></div>' +
    (top.length ? '<div class="nx-sec"><h3>Los mejores de los últimos 30 días</h3></div><ol class="nx-rk">' + top.map((u, i) => '<li class="' + (i < 3 ? "top" : "") + '"><span class="pos">' + (i + 1) + '</span><span class="nx-ubtn">' + uav(u.nombre, u.foto) + "<span><b>" + esc(u.nombre) + "</b><small>" + u.d30.n + " picks · " + pct(u.d30) + ' acierto</small></span></span><span class="nums"><b class="' + (u.d30.uds >= 0 ? "pos" : "neg") + '">' + (u.d30.uds > 0 ? "+" : "") + u.d30.uds.toFixed(1) + " u</b></span></li>").join("") + "</ol>" : "") +
    (GRATIS ? "" : '<div class="nx-sec" style="margin-top:22px"><h3>Planes</h3><small>la comunidad es gratis</small></div>' + plansHTML("premium")) +
    '<div class="nx-sec" style="margin-top:22px"><h3>Preguntas</h3></div><div class="nx-faq">' +
    "<details><summary>¿Es gratis?</summary><p>Sí, todo: los picks de Millie, el análisis, la comunidad y tu bank. Sin planes de pago y sin anuncios.</p></details>" +
    "<details><summary>¿Cómo se verifican los picks?</summary><p>Cada pick NBA se guarda con la hora del servidor y no se puede publicar con el partido empezado. Cada mañana se corrige con las estadísticas oficiales. Pasados 10 minutos ya no se puede borrar.</p></details>" +
    "<details><summary>¿Y los picks de otros deportes?</summary><p>Se pueden publicar, pero salen como <i>sin verificar</i> y no cuentan para el ranking ni para los puntos.</p></details>" +
    "<details><summary>¿Me hacéis ganar dinero?</summary><p>No. Son estimaciones y opiniones; ningún pick es seguro. Millie Picks te ayuda a apostar con un plan y a ver tus números reales. Solo +18.</p></details></div></div>"; }

/* ---------- eventos ---------- */
/* ---------- Métricas propias (sin cookies ni datos personales) ----------
   metricas/{AAAA-MM-DD hora de Madrid}: solo sumas del día. En el navegador se guarda el día de la última visita
   y de dónde llegó la primera vez, para no contar dos veces la misma visita. La cuenta admin no cuenta
   (y el dispositivo donde entra queda marcado con rt-m-off). */
const M_OR = ["x", "tg", "ig", "ref", "dir", "otro"];
const mGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const mPut = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
const mDia = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });
function mOrigenAhora() {
  const q = new URLSearchParams(location.search), ref = document.referrer || "";
  let s = (q.get("utm_source") || "").toLowerCase();
  if (s) return /^(x|twitter|t\.co)$/.test(s) ? "x" : /^(tg|telegram)$/.test(s) ? "tg" : /^(ig|instagram)$/.test(s) ? "ig" : M_OR.includes(s) ? s : "otro";
  if (q.get("ref") || q.get("u")) return "ref";
  if (/(^|\.|\/)(t\.co|x\.com|twitter\.com)/i.test(ref)) return "x";
  if (/(t\.me|telegram)/i.test(ref)) return "tg";
  if (/instagram/i.test(ref)) return "ig";
  try { if (ref && new URL(ref).host !== location.host) return "otro"; } catch (e) {}
  return "dir"; }
const mOrigen = () => { const o = mGet("rt-m-origen"); return M_OR.includes(o) ? o : "dir"; };
async function mSumar(campos) {
  if (mGet("rt-m-off") === "1" || isAdm() || !APP.fbDb) return;
  try { const F = await fs(), d = {}; campos.forEach(k => { d[k] = F.increment(1); });
    await F.setDoc(F.doc(APP.fbDb, "metricas", mDia()), d, { merge: true }); } catch (e) { /* las métricas nunca rompen la app */ } }
let mVisita = false;
function mEnAuth(u) {
  if (u && isAdm()) { mPut("rt-m-off", "1"); return; }
  if (!mVisita) { mVisita = true;
    const o = mOrigenAhora(), antes = mGet("rt-m-origen");
    if (!antes || (antes === "dir" && o !== "dir")) mPut("rt-m-origen", o);   // primer origen conocido: a él se apuntan registros y pruebas
    if (mGet("rt-m-dia") !== mDia()) { const nuevo = !mGet("rt-m-dia"); mPut("rt-m-dia", mDia()); mSumar(["visitas", "o_" + o, nuevo ? "nuevos" : "vuelven"]); } }
  if (u && !mGet("rt-m-reg-" + u.uid)) { mPut("rt-m-reg-" + u.uid, "1");
    const t = Date.parse(u.metadata?.creationTime || ""); if (t && Date.now() - t < 15 * 60e3) mSumar(["registros", "r_" + mOrigen()]); } }
{ const prev = window.rtTrack; window.rtTrack = (n, p) => { if (prev) prev(n, p); if (n === "share") mSumar(["compartir"]); }; }

/* ---------- Administrador: verificados ---------- */
async function loadVerif() {
  try { const F = await fs(), d = await F.getDoc(F.doc(APP.fbDb, "admin", "verificados")); VERIF = new Set(d.exists() ? d.data().uids || [] : []); }
  catch (e) { VERIF = VERIF || new Set(); } }
async function toggleVerif(uid) {
  if (!isAdm() || !uid) return;
  const ya = VERIF.has(uid); ya ? VERIF.delete(uid) : VERIF.add(uid); renderApp();
  try { const F = await fs(); await F.setDoc(F.doc(APP.fbDb, "admin", "verificados"), { uids: ya ? F.arrayRemove(uid) : F.arrayUnion(uid) }, { merge: true });
    msg = ya ? "Verificado retirado." : "Cuenta verificada."; }
  catch (e) { console.error(e); ya ? VERIF.add(uid) : VERIF.delete(uid); msg = "No se pudo guardar. ¿Están puestas las reglas nuevas de Firebase?"; }
  renderApp(); }
async function loadAdminList() {
  try { const F = await fs(), sn = await F.getDocs(F.query(F.collection(APP.fbDb, "perfiles"), F.limit(500)));
    adminList = sn.docs.map(d => ({ uid: d.id, ...d.data() })); adminList.forEach(u => { PERF[u.uid] = PERF[u.uid] || u; }); }
  catch (e) { console.error(e); adminList = []; }
  if (view === "admin") renderApp(); }

let MET = null;
async function loadMet() {
  MET = "cargando"; const F = await fs(), dias = [];
  for (let i = 0; i < 14; i++) dias.push(new Date(Date.now() - i * 864e5).toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" }));
  try { const ds = await Promise.all(dias.map(d => F.getDoc(F.doc(APP.fbDb, "metricas", d))));
    MET = dias.map((d, i) => ({ dia: d, ...(ds[i].exists() ? ds[i].data() : {}) })); }
  catch (e) { console.error(e); MET = "error"; }
  if (view === "admin") renderApp(); }
function metHTML() {
  if (!MET) { loadMet(); return '<p class="nx-mu">Cargando métricas…</p>'; }
  if (MET === "cargando") return '<p class="nx-mu">Cargando métricas…</p>';
  if (MET === "error") return '<p class="nx-mu">No se pudieron leer las métricas. ¿Están publicadas las reglas nuevas de Firebase?</p>';
  const n = (r, k) => r[k] || 0, sum = (k, a) => a.reduce((t, r) => t + n(r, k), 0), sem = MET.slice(0, 7);
  const v7 = sum("visitas", sem), r7 = sum("registros", sem), p7 = sum("pruebas", sem);
  const pc = (a, b) => b ? Math.round(a / b * 100) + " %" : "—";
  let h = '';
  h += '<div class="nx-kpis"><div class="nx-kpi"><b>' + v7 + '</b><span>visitas en 7 días</span></div><div class="nx-kpi"><b>' + r7 + "</b><span>cuentas nuevas · " + pc(r7, v7) + ' de las visitas</span></div><div class="nx-kpi g"><b>' + p7 + "</b><span>pruebas activadas · " + pc(p7, r7) + " de las cuentas</span></div></div>";
  const orig = M_OR.map(o => [o, sum("o_" + o, sem), sum("r_" + o, sem), sum("p_" + o, sem)]).filter(x => x[1] || x[2] || x[3]);
  const NOM = { x: "X", tg: "Telegram", ig: "Instagram", ref: "Invitación", dir: "Directo", otro: "Otras webs" };
  if (orig.length) h += '<div class="nx-sec" style="margin-top:14px"><h3>De dónde llegan</h3><small>últimos 7 días</small></div><div class="nx-tw"><table class="nx-met"><thead><tr><th>Origen</th><th>Visitas</th><th>Cuentas</th><th>Pruebas</th></tr></thead><tbody>' +
    orig.map(x => "<tr><td>" + NOM[x[0]] + "</td><td>" + x[1] + "</td><td>" + x[2] + "</td><td>" + x[3] + "</td></tr>").join("") + "</tbody></table></div>";
  h += '<div class="nx-sec" style="margin-top:14px"><h3>Día a día</h3><small>14 días</small></div><div class="nx-tw"><table class="nx-met"><thead><tr><th>Día</th><th>Visitas</th><th>Nuevas</th><th>Vuelven</th><th>Cuentas</th><th>Pruebas</th><th>Clic en pagar</th><th>Publican</th><th>Comparten</th></tr></thead><tbody>' +
    MET.map(r => "<tr><td>" + r.dia.slice(8) + "/" + r.dia.slice(5, 7) + "</td>" + ["visitas", "nuevos", "vuelven", "registros", "pruebas", "pago_click", "publica", "compartir"].map(k => "<td>" + (n(r, k) || "·") + "</td>").join("") + "</tr>").join("") + "</tbody></table></div>";
  return h + '<p class="nx-fine">Sin cookies: cada dispositivo cuenta una visita al día. Tus visitas con esta cuenta (y las de este dispositivo) no cuentan. Para saber qué tuit funciona, pon <b>?utm_source=x</b> en los enlaces (o <b>telegram</b>, <b>instagram</b>). <button type="button" class="nx-link" data-nxmet="1">Actualizar</button></p>'; }
function adminHTML() {
  if (!adminList) { loadAdminList(); }
  const fila = u => '<li><button type="button" class="nx-ubtn" data-nxuser="' + esc(u.uid) + '">' + uav(u.nombre, u.foto, "", u.uid) + "<span><b>" + esc(u.nombre || "Usuario") + vb(u.uid) + "</b><small>" + (rkUser(u.uid) ? (rkUser(u.uid).pts || 0) + " pts · " + rkUser(u.uid).siempre.n + " picks" : "sin picks corregidos") + (u.x ? " · @" + esc(u.x) : "") + "</small></span></button>" +
    '<button type="button" class="nx-btn ' + (VERIF.has(u.uid) ? "ghost" : "gold") + ' sm" data-nxverif="' + esc(u.uid) + '">' + (VERIF.has(u.uid) ? "Quitar" : "Verificar") + "</button></li>";
  const q_ = normN(adminQ), lista = (adminList || []).filter(u => !q_ || normN(u.nombre).includes(q_) || normN(u.x).includes(q_));
  let h = '<div class="nx-sec"><h3>Modo administrador</h3><small>' + esc(user.email) + " · todo desbloqueado</small></div>";
  h += bizAdmHTML() + '<div class="nx-sec" style="margin-top:16px"><h3>Métricas</h3><small>visitas y embudo</small></div>' + metHTML();
  h += '<div class="nx-sec" style="margin-top:16px"><h3>Cuentas</h3></div><div class="nx-kpis"><div class="nx-kpi g"><b>' + VERIF.size + '</b><span>cuentas verificadas</span></div><div class="nx-kpi"><b>' + (adminList ? adminList.length : "…") + "</b><span>perfiles</span></div><div class=\"nx-kpi\"><b>" + (RK?.usuarios?.length || 0) + "</b><span>en el ranking</span></div></div>";
  if (VERIF.size) h += '<div class="nx-sec" style="margin-top:16px"><h3>Verificados</h3></div><ul class="nx-adm">' + [...VERIF].map(uid => fila({ uid, ...(PERF[uid] || { nombre: rkUser(uid)?.nombre || "Usuario" }) })).join("") + "</ul>";
  h += '<div class="nx-sec" style="margin-top:16px"><h3>Buscar usuarios</h3><small>por nombre o usuario de X</small></div><div class="nx-search"><span aria-hidden="true">' + IC("search") + '</span><input id="nxAdmQ" type="search" placeholder="Nombre o @usuario" autocomplete="off" aria-label="Buscar usuario" value="' + esc(adminQ) + '"></div>';
  h += '<ul class="nx-adm" id="nxAdmRes">' + (adminList ? lista.slice(0, 40).map(fila).join("") || '<li class="nx-mu">Nadie con ese nombre.</li>' : '<li class="nx-mu">Cargando perfiles…</li>') + "</ul>";
  return h + '<p class="nx-fine">La insignia azul sale junto al nombre en la comunidad, el ranking y el perfil. Solo esta cuenta puede darla o quitarla.</p>'; }

/* ---------- Exportar foto de la apuesta ---------- */
let ULT = null;
async function loadUlt() {
  if (ULT && ULT.fecha === fecha()) return ULT;
  try { const F = await fs(), d = await F.getDoc(F.doc(APP.fbDb, "ult10", fecha())); ULT = d.exists() ? JSON.parse(d.data().data) : { fecha: fecha(), j: {} }; }
  catch (e) { console.error(e); ULT = { fecha: fecha(), j: {} }; }
  return ULT; }
const COMB = { pts: ["pts"], reb: ["reb"], ast: ["ast"], fg3m: ["fg3m"], pra: ["pts", "reb", "ast"], pr: ["pts", "reb"], pa: ["pts", "ast"], ra: ["reb", "ast"], stl: ["stl"], blk: ["blk"], stk: ["stl", "blk"] };
const n1 = x => (Math.round(x * 10) / 10).toString().replace(".", ",");
const media = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
function legDatos(l, fijo) {
  if (l.t === "libre") return { libre: true, titulo: l.d || "", sub: [l.sp, l.ev].filter(Boolean).join(" · ") };
  const U = ULT?.j?.[l.j + "|" + l.eq], ks = COMB[l.sk], L = Number(l.linea), mas = l.lado === "MÁS";
  const titulo = l.j + " – " + (mas ? "Más" : "Menos") + " de " + String(L).replace(".", ",") + " " + statTxt(l.st).toLowerCase();
  if (!U || !ks) return { titulo, sinDatos: true };
  const vals = U.min.map((_, i) => ks.reduce((a, k) => a + (U[k][i] || 0), 0));
  const ok = vals.map(v => mas ? v > L : v < L), hits = ok.filter(Boolean).length, n = vals.length;
  // modelo (Pro): probabilidad con la proyección de esta noche
  let pm = null, proy = null; const g = gameOf(l.gid), r = g ? plRows(g).find(x => x[0] === l.j) : null, si = STATS_BASE.findIndex(x => x[0] === l.sk);
  if (fijo) { pm = fijo.prob; proy = fijo.proy; }
  else if (rk() >= 2 && hasProj(r) && si >= 0 && r[4][si] !== undefined && PRO.stats[si]) { const pp = probs(r[4][si], L, si); pm = mas ? pp.over : pp.under; proy = r[4][si]; }
  // por qué (frases a partir de los datos)
  const por = [], m10 = media(vals), m5 = media(vals.slice(-5)), p5 = media(vals.slice(0, -5)), mins = U.min.slice(-5), mm = media(mins);
  por.push((mas ? "La supera en " : "Se queda por debajo en ") + hits + " de sus últimos " + n + " partidos, con " + n1(m10) + " de media (línea " + String(L).replace(".", ",") + ").");
  if (n >= 8 && Math.abs(m5 - p5) >= Math.max(1, L * 0.12)) por.push(m5 > p5 ? "Viene a más: " + n1(m5) + " en los 5 últimos." : "Viene a menos: " + n1(m5) + " en los 5 últimos.");
  const extra = [];
  if (n >= 8 && Math.abs(m5 - p5) >= Math.max(1, L * 0.12)) extra.push(por.pop());
  const sd = Math.sqrt(media(mins.map(x => (x - mm) ** 2)));
  if (mm >= 28 && sd <= 3.5) extra.push("Minutos fijos, unos " + Math.round(mm) + " por partido.");
  else if (sd > 6) extra.push("Ojo: sus minutos cambian mucho de un partido a otro.");
  if (pm !== null) { por.push("El modelo le da un " + Math.round(pm * 100) + " % con una proyección de " + n1(proy) + " para esta noche.");
    const hr = hits / n; if (hr - pm > 0.15) por.push("Su racha reciente es mejor de lo que el modelo espera hoy: no te fíes solo del " + Math.round(hr * 100) + " %.");
    else if (pm - hr > 0.15) por.push("El modelo es más optimista que su racha porque tiene en cuenta el rival, los minutos y las bajas de esta noche."); }
  const bajas = g && g[l.eq] && g[l.eq].bajas; if (rk() >= 2 && bajas && bajas.length) por.push("Su equipo juega sin " + bajas.slice(0, 2).join(" ni ") + ".");
  return { titulo, vals, ok, hits, n, pm, por: por.concat(extra).slice(0, 4), L, rv: U.rv };
}
function wrap(ctx, txt, maxW) { const out = []; let line = ""; for (const w of String(txt).split(" ")) { const t = line ? line + " " + w : w; if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; } if (line) out.push(line); return out; }
function rr_(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function tick(ctx, x, y, s, ok) { ctx.save(); ctx.strokeStyle = "#fff"; ctx.lineWidth = s * 0.16; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.beginPath();
  if (ok) { ctx.moveTo(x - s * .28, y); ctx.lineTo(x - s * .06, y + s * .22); ctx.lineTo(x + s * .3, y - s * .22); } else { ctx.moveTo(x - s * .22, y - s * .22); ctx.lineTo(x + s * .22, y + s * .22); ctx.moveTo(x + s * .22, y - s * .22); ctx.lineTo(x - s * .22, y + s * .22); }
  ctx.stroke(); ctx.restore(); }
function dibujar(D, cuota) {
  const W = 1080, P = 56, F = '"Inter","Segoe UI",system-ui,-apple-system,Arial,sans-serif', c = document.createElement("canvas"), m = c.getContext("2d");
  m.font = "400 28px " + F;
  m.font = "800 36px " + F; const tls = D.map(d => wrap(m, d.titulo, W - 2 * P - 70).slice(0, 2)), ex = tls.map(t => (t.length - 1) * 44);
  m.font = "400 28px " + F;
  const alto = D.map((d, i) => ex[i] + (d.libre || d.sinDatos ? 150 : 280 + wrap(m, d.por.join(" "), W - 2 * P - 68).length * 38));
  const H = 250 + alto.reduce((a, b) => a + b + 22, 0) + 170;
  c.width = W; c.height = H;
  const bg = m.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#141c2e"); bg.addColorStop(1, "#090c13"); m.fillStyle = bg; m.fillRect(0, 0, W, H);
  const gl = m.createRadialGradient(W, 0, 10, W, 0, 700); gl.addColorStop(0, "rgba(255,122,26,.30)"); gl.addColorStop(1, "rgba(255,122,26,0)"); m.fillStyle = gl; m.fillRect(0, 0, W, 700);
  m.fillStyle = "#ff7a1a"; rr_(m, P, 60, 76, 76, 20); m.fill(); m.strokeStyle = "#fff"; m.lineWidth = 4; m.beginPath(); m.arc(P + 38, 98, 22, 0, 7); m.moveTo(P + 16, 98); m.lineTo(P + 60, 98); m.moveTo(P + 38, 76); m.lineTo(P + 38, 120); m.stroke();
  m.fillStyle = "#f3f5fa"; m.font = "800 50px " + F; m.fillText(D.length > 1 ? "MI COMBINADA NBA" : "MI PICK NBA", P + 100, 112);
  m.fillStyle = "#93a0b8"; m.font = "500 28px " + F; m.fillText((fecha() ? fechaLarga(fecha()) : "") + " · " + D.length + " selecci" + (D.length > 1 ? "ones" : "ón") + (cuota ? " · cuota " + cuota.toFixed(2).replace(".", ",") : ""), P, 196);
  let y = 236;
  D.forEach((d, i) => { const h = alto[i], tl = tls[i]; y += ex[i];
    m.fillStyle = "#111723"; rr_(m, P, y - ex[i], W - 2 * P, h, 26); m.fill(); m.strokeStyle = "#26314a"; m.lineWidth = 2; m.stroke();
    m.fillStyle = "#ff7a1a"; rr_(m, P, y - ex[i], 10, h, 5); m.fill();
    m.fillStyle = "#f3f5fa"; m.font = "800 36px " + F; tl.forEach((t, k) => m.fillText(t, P + 34, y - ex[i] + 58 + k * 44));
    if (d.libre || d.sinDatos) { m.fillStyle = "#93a0b8"; m.font = "500 28px " + F; m.fillText(d.libre ? (d.sub || "Otro deporte") + " · sin datos del modelo" : "Sin datos de sus últimos partidos", P + 34, y + 104); y += h - ex[i] + 22; return; }
    const pc = d.hits / d.n, col = pc >= .7 ? "#34d399" : pc >= .5 ? "#fbbf24" : "#f87171";
    m.fillStyle = col; rr_(m, P + 34, y + 84, 44, 44, 12); m.fill(); tick(m, P + 56, y + 106, 34, pc >= .5);
    m.font = "800 34px " + F; m.fillText(d.hits + "/" + d.n + " aciertos (" + Math.round(pc * 100) + "%)", P + 94, y + 118);
    if (d.pm !== null) { const tx = "Modelo " + Math.round(d.pm * 100) + "%"; m.font = "800 28px " + F; const tw = m.measureText(tx).width + 36;
      m.fillStyle = "rgba(255,122,26,.16)"; rr_(m, W - P - 34 - tw, y + 82, tw, 48, 24); m.fill(); m.fillStyle = "#ffb067"; m.fillText(tx, W - P - 34 - tw + 18, y + 116); }
    const bw = (W - 2 * P - 68 - (d.n - 1) * 10) / d.n, mx = Math.max(...d.vals, d.L * 1.3, 1), B = y + 252, HB = 96;
    d.vals.forEach((v, k) => { const x = P + 34 + k * (bw + 10), bh = Math.max(6, v / mx * HB);
      m.fillStyle = d.ok[k] ? "#34d399" : "#f87171"; m.globalAlpha = .9; rr_(m, x, B - bh, bw, bh, 6); m.fill(); m.globalAlpha = 1;
      m.fillStyle = "#c8d0df"; m.font = "700 20px " + F; m.textAlign = "center"; m.fillText(String(v), x + bw / 2, B - bh - 8); m.textAlign = "left"; });
    const ly = B - d.L / mx * HB; m.strokeStyle = "rgba(255,255,255,.6)"; m.setLineDash([8, 7]); m.lineWidth = 2; m.beginPath(); m.moveTo(P + 30, ly); m.lineTo(W - P - 30, ly); m.stroke(); m.setLineDash([]);
    m.fillStyle = "#93a0b8"; m.font = "400 28px " + F; wrap(m, d.por.join(" "), W - 2 * P - 68).forEach((t, k) => m.fillText(t, P + 34, y + 300 + k * 38));
    y += h - ex[i] + 22; });
  m.fillStyle = "#26314a"; m.fillRect(P, H - 130, W - 2 * P, 2);
  m.fillStyle = "#f3f5fa"; m.font = "800 30px " + F; m.fillText("Millie Picks", P, H - 78);
  m.fillStyle = "#93a0b8"; m.font = "500 22px " + F; m.fillText("Barras: últimos 10 partidos · línea discontinua = la línea del pick", P, H - 42);
  m.textAlign = "right"; m.fillText("+18 · Juega con responsabilidad", W - P, H - 78); m.textAlign = "left";
  return c; }
function textoApuesta(D) { return D.map(d => "— " + d.titulo + (d.libre || d.sinDatos ? "" : "\n" + (d.hits / d.n >= .5 ? "✓" : "✗") + " " + d.hits + "/" + d.n + " aciertos (" + Math.round(d.hits / d.n * 100) + "%)" + (d.pm !== null ? " · modelo " + Math.round(d.pm * 100) + "%" : ""))).join("\n"); }
async function exportarFoto(legs, cuota) {
  if (!legs || !legs.length) return;
  msg = "Preparando la foto…"; renderApp(); await loadUlt(); msg = "";
  const D = legs.map(legDatos), c = dibujar(D, cuota), url = c.toDataURL("image/png"), txt = textoApuesta(D);
  renderApp();
  const old = $("nxFotoBox"); if (old) old.remove();
  const box = document.createElement("div"); box.id = "nxFotoBox"; box.className = "nx-fotobox"; box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Foto de tu apuesta");
  box.innerHTML = '<div class="in"><div class="hd"><b>Foto de tu apuesta</b><button type="button" class="nx-btn ghost sm" data-fx="x" aria-label="Cerrar">✕</button></div><img alt="Vista previa de la foto de tu apuesta" src="' + url + '"><div class="nx-acts">' +
    '<a class="nx-btn" download="apuesta-' + (fecha() || "nba") + '.png" href="' + url + '">' + IC("arrow", "sm") + " Descargar</a>" + (navigator.share ? '<button type="button" class="nx-btn gold" data-fx="share">Compartir</button>' : "") +
    '<button type="button" class="nx-btn ghost" data-fx="txt">Copiar texto</button></div><p class="nx-fine">Súbela a X junto a la captura de tu casa de apuestas. Los % son de los últimos 10 partidos' + (rk() >= 2 ? " y del modelo" : "") + ".</p></div>";
  document.body.appendChild(box);
  box.addEventListener("click", async e => { const b = e.target.closest("[data-fx]"); if (e.target === box || (b && b.dataset.fx === "x")) { box.remove(); return; } if (!b) return;
    if (b.dataset.fx === "txt") { try { await navigator.clipboard.writeText(txt); b.textContent = "Copiado"; } catch (er) { prompt("Copia el texto:", txt); } }
    if (b.dataset.fx === "share") { try { const bl = await (await fetch(url)).blob(), f = new File([bl], "apuesta.png", { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [f] })) await navigator.share({ files: [f], text: txt }); else await navigator.share({ text: txt }); } catch (er) {} } });
}

/* ---------- NBA en 4 pestañas: Hoy · Análisis · Comunidad · Resultados ---------- */
const GRUPOS = [["hoy", "Hoy", "court", ["hoy", "directo", "noticias"]], ["millie", "Millie", "spark", ["match", "picks", "mimillie", "resultados"]], ["an", "Análisis", "bars", ["buscador", "jugadores", "combi"]], ["com", "Comunidad", "chat", ["feed", "ranking"]]];
const SUBTXT = { mimillie: "Mi Millie", buscador: "Buscador", match: "Millie Match", perfil: "Mi perfil", hoy: "Partidos", picks: "Picks", directo: "En directo", jugadores: "Jugadores", combi: "Combinada", feed: "Publicaciones", ranking: "Ranking", resultados: "Su acierto", noticias: "Noticias" };
const SUBIC = { mimillie: "spark", buscador: "search", match: "spark", perfil: "user", hoy: "court", picks: "star", directo: "live", jugadores: "search", combi: "target", feed: "chat", ranking: "trophy", resultados: "check", noticias: "news" };
const ULTSUB = {};
const grupoDe = v => v === "partido" ? "hoy" : v === "perfil" || v === "temporada" ? "com" : v === "admin" ? "admin" : (GRUPOS.find(g => g[3].includes(v)) || [""])[0];
function renderKeep() {   // repinta sin perder la posición ni lo que se está escribiendo
  const y = window.scrollY, a = document.activeElement, id = a && a.id, pos = a && a.selectionStart;
  renderApp(); window.scrollTo(0, y);
  if (id && $(id)) { const e = $(id); e.focus(); try { if (pos != null) e.setSelectionRange(pos, pos); } catch (er) {} } }

/* ---------- Hoy: los partidos de la noche ---------- */
function bajasDe(p, t) {   // Pro: parte del modelo; resto: noticias públicas
  const pt = p[t] || {};
  if (pt.bajas || pt.dudas) return { b: pt.bajas || [], d: pt.dudas || [] };
  const B = (NOT?.bajas || []).filter(x => x.eq === t);
  return { b: B.filter(x => x.baja).map(x => x.j), d: B.filter(x => !x.baja).map(x => x.j) }; }
function estadoTxt(p) { const g = LIVE[String(p.id)];
  if (g && g.estado === "in") return '<b class="nx-live-t"><i class="nx-dot"></i>' + esc(g.txt) + "</b>";
  if (g && g.estado === "post") return "<b>Final</b>";
  return esc(horaEs(p.hora)); }
function hoyHTML() {
  const gs = games(), r = rk();
  if (!liveAt) refreshLive();
  if (!NOT) loadNoticias();
  if (r >= 2 && !AN) loadAnalisis();
  if (!gs.length) return '<div class="nx-hello"><h3>Partidos de hoy</h3><p>' + (loading ? "Cargando…" : "Los partidos de esta noche aparecen cada tarde.") + "</p></div>";
  let h = ultimaHoraHTML() + '<div class="nx-games">';
  h += gs.map(p => { const V = p.visitante, L = p.local, a = p[V] || {}, b = p[L] || {}, g = LIVE[String(p.id)], pr = AN?.partidos?.[p.id]?.pred;
    const n = MVP ? (MVP.partidos[p.id] || []).length : 0, t3 = ((MVP || T3)?.top3 || []).some(k => k.partido === p.id), bj = bajasDe(p, V).b.length + bajasDe(p, L).b.length;
    const sc = g && g.estado !== "pre" ? [g.eq[V], g.eq[L]] : null;
    return '<button type="button" class="nx-game" style="--ca:' + esc(a.c1 || "#ff7a1a") + ";--cb:" + esc(b.c1 || "#ff7a1a") + '" data-nxgame="' + esc(p.id) + '" aria-label="' + esc((a.nombre || V) + " en " + (b.nombre || L)) + '">' +
      '<span class="tm" style="--c1:' + esc(a.c1) + '">' + (logoHTML(V, "med") || "<i>" + esc(V) + "</i>") + "<span>" + esc(a.nombre || V) + "<small>" + esc(a.record || "visitante") + "</small></span>" + (sc ? "<b>" + esc(sc[0]) + "</b>" : "") + "</span>" +
      '<span class="tm" style="--c1:' + esc(b.c1) + '">' + (logoHTML(L, "med") || "<i>" + esc(L) + "</i>") + "<span>" + esc(b.nombre || L) + "<small>" + esc(b.record || "local") + "</small></span>" + (sc ? "<b>" + esc(sc[1]) + "</b>" : "") + "</span>" +
      '<span class="ft"><span>' + estadoTxt(p) + "</span>" + (bj ? "<span>" + bj + " baja" + (bj > 1 ? "s" : "") + "</span>" : "") + "</span></button>"; }).join("");
  h += "</div>";
  if (r < 2) h += '<p class="nx-fine" style="margin-top:12px">Con <button class="nx-link" type="button" data-nxlogin="1">tu cuenta</button> cada partido trae marcador previsto, cara a cara, pista y proyecciones de todos los jugadores.</p>';
  return h; }

/* ---------- Tu temporada con Millie: resumen personal para compartir ---------- */
const INI_TEMP = "2026-10-01";
let TEMP = null, tempAt = "";
async function loadTemporada() {
  if (!user || tempAt === user.uid) return; tempAt = user.uid;
  try { const F = await fs(), db = APP.fbDb;
    const [ps, mv] = await Promise.all([F.getDocs(F.query(F.collection(db, "posts"), F.where("uid", "==", user.uid), F.limit(800))),
      F.getDocs(F.query(F.collection(db, "mvt"), F.where("uid", "==", user.uid), F.limit(2000))).catch(() => ({ docs: [] }))]);
    const P = ps.docs.map(d => d.data()).filter(x => (x.fecha || "") >= INI_TEMP);
    const cor = P.filter(x => x.estado === "G" || x.estado === "P").sort((a, b) => (a.fecha || "").localeCompare(b.fecha || ""));
    let racha = 0, rmax = 0; for (const x of cor) { racha = x.estado === "G" ? racha + 1 : 0; rmax = Math.max(rmax, racha); }
    const uds = cor.reduce((a, x) => a + (x.estado === "G" ? (x.cuota_final != null ? Number(x.cuota_final) - 1 : 0) : (x.cuota_final != null || x.cuota ? -1 : 0)), 0);
    const mejor = cor.filter(x => x.estado === "G" && x.cuota_final).sort((a, b) => b.cuota_final - a.cuota_final)[0] || null;
    const cuenta = f => { const m = {}; P.forEach(x => (x.legs || []).forEach(l => { if (l.t !== "libre" && l.j) { const k = f(l); m[k] = (m[k] || 0) + 1; } })); return Object.entries(m).sort((a, b) => b[1] - a[1])[0] || null; };
    const M = mv.docs.map(d => d.data()).filter(x => x.r === "G" || x.r === "P");
    TEMP = { pub: P.length, n: cor.length, g: cor.filter(x => x.estado === "G").length, uds: Math.round(uds * 100) / 100, rmax, mejor,
      jug: cuenta(l => l.j), stat: cuenta(l => l.st), mvt: { n: M.length, g: M.filter(x => x.r === "G").length } };
  } catch (e) { console.error(e); TEMP = { error: true }; }
  if (APP.tab === "nba" && view === "temporada") renderKeep(); }
function temporadaHTML() {
  if (!user) return '<p class="nx-mu">Entra con Google para ver tu temporada.</p>';
  if (!TEMP || tempAt !== user.uid) { loadTemporada(); return '<p class="nx-mu">Calculando tu temporada…</p>'; }
  if (TEMP.error) return '<p class="nx-msg">No se pudo cargar tu temporada. Inténtalo más tarde.</p>';
  const T = TEMP, B = APP.temp ? APP.temp(INI_TEMP) : null, pct = (g, n) => n ? Math.round(g / n * 100) + " %" : "–";
  const filas = [["Picks publicados", T.pub], ["Corregidos", T.n ? T.g + " de " + T.n + " (" + pct(T.g, T.n) + ")" : "todavía ninguno"],
    ["Unidades", (T.uds > 0 ? "+" : "") + String(T.uds).replace(".", ",")], ["Mejor racha", T.rmax ? T.rmax + " aciertos seguidos" : "–"],
    ["Mejor pick", T.mejor ? "@" + Number(T.mejor.cuota_final).toFixed(2) + " · " + T.mejor.fecha : "–"], ["Jugador al que más has ido", T.jug ? T.jug[0] + " (" + T.jug[1] + ")" : "–"],
    ["Estadística favorita", T.stat ? T.stat[0] : "–"], ["Millie vs Tú", T.mvt.n ? T.mvt.g + " de " + T.mvt.n + " (" + pct(T.mvt.g, T.mvt.n) + ")" : "–"]]
    .concat(B && B.started && B.n ? [["Tu bank", B.n + " apuestas cerradas · " + B.txt(B.net)]] : []);
  return '<div class="nx-sec"><h3>Tu temporada 2026-27</h3><small>desde el 1 de octubre</small></div><dl class="tmp-l">' +
    filas.map(([k, v]) => "<div><dt>" + esc(k) + "</dt><dd>" + esc(String(v)) + "</dd></div>").join("") + "</dl>" +
    '<div class="nx-acts" style="margin-top:14px"><button type="button" class="nx-btn" data-nxtemp="img">Crear imagen para compartir</button></div>' +
    '<p class="nx-fine">La imagen lleva tu nombre y estos datos. El dinero del bank solo sale si lo marcas al crearla.</p>' +
    '<label class="bf-c"><input type="checkbox" id="tmpBank"> Incluir el resultado de mi bank en la imagen</label>'; }
function imagenTemporada(conBank) {
  const T = TEMP, B = APP.temp ? APP.temp(INI_TEMP) : null, W = 1080, H = 1350, c = document.createElement("canvas"); c.width = W; c.height = H;
  const x = c.getContext("2d"), nom = (PERFIL?.nombre || user?.displayName || "").slice(0, 28), pct = (g, n) => n ? Math.round(g / n * 100) + " %" : "–";
  x.fillStyle = "#0b0f19"; x.fillRect(0, 0, W, H);
  x.fillStyle = "#e8ecf4"; x.font = "700 30px Inter, system-ui, sans-serif"; x.fillText("Millie Picks", 80, 110);
  x.fillStyle = "#8592ab"; x.font = "500 26px Inter, system-ui, sans-serif"; x.fillText("Temporada NBA 2026-27", 80, 152);
  x.fillStyle = "#ffffff"; x.font = "800 64px 'Barlow Condensed', Inter, sans-serif"; x.fillText(nom.toUpperCase(), 80, 250);
  const filas = [["Picks corregidos", T.n ? T.g + " de " + T.n : "–"], ["Acierto", pct(T.g, T.n)], ["Unidades", (T.uds > 0 ? "+" : "") + String(T.uds).replace(".", ",")],
    ["Mejor racha", T.rmax ? T.rmax + " seguidos" : "–"], ["Mejor pick", T.mejor ? "@" + Number(T.mejor.cuota_final).toFixed(2) : "–"],
    ["Jugador favorito", T.jug ? T.jug[0] : "–"], ["Millie vs Tú", T.mvt.n ? T.mvt.g + " de " + T.mvt.n : "–"]]
    .concat(conBank && B && B.n ? [["Bank", B.txt(B.net)]] : []);
  let y = 350;
  for (const [k, v] of filas) { x.strokeStyle = "#1f2940"; x.lineWidth = 2; x.beginPath(); x.moveTo(80, y + 30); x.lineTo(W - 80, y + 30); x.stroke();
    x.fillStyle = "#8592ab"; x.font = "500 30px Inter, system-ui, sans-serif"; x.fillText(k, 80, y);
    x.fillStyle = "#e8ecf4"; x.font = "700 40px 'Barlow Condensed', Inter, sans-serif"; x.textAlign = "right"; x.fillText(String(v), W - 80, y); x.textAlign = "left"; y += 108; }
  x.fillStyle = "#5f6c86"; x.font = "500 24px Inter, system-ui, sans-serif";
  x.fillText("Picks corregidos solos con las estadísticas oficiales.", 80, H - 110); x.fillText("Solo +18 · Juega con responsabilidad · jugarbien.es", 80, H - 70);
  return c.toDataURL("image/png"); }
function verImagen(url, nombre, texto) {
  const old = $("nxFotoBox"); if (old) old.remove();
  const box = document.createElement("div"); box.id = "nxFotoBox"; box.className = "nx-fotobox"; box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Imagen de tu temporada");
  box.innerHTML = '<div class="in"><div class="hd"><b>Tu temporada</b><button type="button" class="nx-btn ghost sm" data-fx="x" aria-label="Cerrar">✕</button></div><img alt="Resumen de tu temporada" src="' + url + '"><div class="nx-acts">' +
    '<a class="nx-btn" download="' + nombre + '" href="' + url + '">Descargar</a>' + (navigator.share ? '<button type="button" class="nx-btn ghost" data-fx="share">Compartir</button>' : "") + "</div></div>";
  document.body.appendChild(box);
  box.addEventListener("click", async e => { const b = e.target.closest("[data-fx]"); if (e.target === box || (b && b.dataset.fx === "x")) { box.remove(); return; }
    if (b && b.dataset.fx === "share") { try { const bl = await (await fetch(url)).blob(), f = new File([bl], nombre, { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [f] })) await navigator.share({ files: [f], text: texto }); else await navigator.share({ text: texto }); } catch (er) {} } }); }

/* ---------- Niveles de picks: seguros (≥88 %), del 75 % y líneas regaladas ---------- */
const SEG = () => (MVP || T3)?.seguros || null;
const NIVEL = {
  S: { lista: () => SEG()?.picks || [], n: 3, tit: "Picks seguros", sub: "lo más probable de la noche",
       txt: "Millie los ve por encima del 88 % y el jugador ha pasado esa línea en 9 o 10 de sus últimos 10 partidos, en los 5 últimos y en al menos el 85 % de la temporada. Pagan poco, sobre @1.05–1.15.",
       prueba: "En la prueba con 35 noches de esta temporada: 111 de 113 acertados y la combinada de 3 salió 26 de 28 noches.", hk: "seguros", comb: "Combinada segura" },
  T: { lista: () => SEG()?.p75?.picks || [], n: 2, tit: "Picks del 75 % o más", sub: "algo menos seguros, pagan algo más",
       txt: "El % que ves es lo que Millie ha aprendido que acierta de verdad cuando su modelo da esa cifra. Minutos estables, juega seguro, no jugó ayer y ha pasado la línea en 8 de sus últimos 10 partidos. Suelen pagar @1.15–1.30.",
       prueba: "En la prueba con 35 noches: 112 de 129 acertados (87 %) y la doble de los 2 primeros salió 24 de 31 noches.", hk: "p75", comb: "Doble del 75 %" },
  R: { lista: () => (MVP || T3)?.regaladas || [], n: 0, tit: "Líneas regaladas", sub: "la casa paga más de lo que debería",
       txt: "Líneas reales de Bet365 que Millie ve al 75 % o más y que además pagan al menos un 5 % por encima de lo justo. Salen a última hora, con las alineaciones, en los partidos del Top 3.",
       prueba: "", hk: "regaladas" } };
const segKey = (t, k) => t + "|" + k.partido + "|" + k.pid + "|" + k.statk;
function nivelHTML(t) {
  const N = NIVEL[t], ks = N.lista(), vivos = ks.filter(k => k.estado !== "retirado"), hs = HIST?.[N.hk];
  if (t === "R" && !ks.length) return "";
  if (!SEG() && t !== "R") return "";
  let h = '<div class="nx-sec"><h3>' + N.tit + "</h3><small>" + N.sub + '</small></div><p class="nx-mu" style="margin:0 0 10px;max-width:760px">' + N.txt + "</p>" +
    '<p class="nx-fine" style="margin:0 0 14px">' + (hs && hs.n ? "Resultado real hasta hoy: " + hs.g + " de " + hs.n + " (" + Math.round(hs.g / hs.n * 100) + " %)" + (hs.comb_n ? ", combinada " + hs.comb_g + " de " + hs.comb_n + " noches" : "") + (hs.roi != null ? ", " + (hs.roi > 0 ? "+" : "") + Math.round(hs.roi * 100) + " % de beneficio por euro" : "") + ". " : "") + N.prueba + "</p>";
  if (!ks.length) return h + '<p class="nx-mu">Esta noche ninguno pasa todos los filtros. Cuando no hay, no se fuerza.</p>';
  h += '<div class="sgr-l">' + ks.map(k => { const p = gameOf(k.partido), ret = k.estado === "retirado", on = p && !ret && legOn(legId(p.id, k.jugador, k.statk, k.lado), k.linea);
    const pie = t === "R" ? '<span><b>' + esc(k.casa) + " @" + Number(k.cuota).toFixed(2) + "</b> · le saca un " + Math.round(k.valor * 100) + " %</span>"
      : "<span>Merece la pena desde <b>@" + Number(k.minima).toFixed(2) + "</b></span>";
    return '<article class="sgr' + (ret ? " ret" : "") + '"><div class="sgr-h">' + (() => { const q = (p && p[k.equipo]) || {}; return '<div class="nx-av" aria-hidden="true" style="--c1:' + esc(q.c1 || "#334155") + ";--c2:" + esc(q.c2 || "#94a3b8") + '">' + avJ(k.jugador, k.equipo) + "</div>"; })() + '<div><b>' + esc(k.jugador) + "</b><small>" + esc(k.equipo) + (k.rival ? " vs " + esc(k.rival) : "") + (k.estado === "confirmado" ? ", confirmado con alineaciones" : "") + '</small></div><span class="sgr-p">' + Math.round(k.prob * 100) + " %</span></div>" +
      '<div class="sgr-l1">' + (k.lado === "MÁS" ? "Más" : "Menos") + " de " + k.linea + " " + esc(statTxt(k.stat)) + enB(k) + "</div>" +
      (ret ? '<p class="sgr-ret">Retirado: ' + esc(k.motivo || "cambió el parte") + "</p>" : (k.motivos ? "<ul>" + k.motivos.slice(0, 3).map(m => "<li>" + esc(m) + "</li>").join("") + "</ul>" : '<ul><li>Millie le proyecta ' + k.proy + " en " + k.min + " minutos</li></ul>") +
      '<div class="sgr-f">' + pie + (p && !empezado(p) ? '<button type="button" class="nx-btn ghost sm" data-nxleg="' + esc(segKey(t, k)) + '" aria-pressed="' + on + '">' + (on ? "En el boleto" : "Al boleto") + "</button>" : "") + "</div>") + "</article>"; }).join("") + "</div>";
  const c = vivos.slice(0, N.n);
  if (N.n && c.length === N.n && c.every(k => { const p = gameOf(k.partido); return p && !empezado(p); })) {
    const pr = c.reduce((a, k) => a * k.prob, 1), mi = c.reduce((a, k) => a * k.minima, 1);
    h += '<div class="sgr-c"><div><b>' + N.comb + "</b><span>Los " + N.n + " primeros, de partidos distintos. Millie le da un " + Math.round(pr * 100) + " %. Merece la pena desde @" + mi.toFixed(2) + ".</span></div>" +
      '<button type="button" class="nx-btn" data-nxsegc="' + t + '">Añadir los ' + N.n + " al boleto</button></div>"; }
  return h + '<div style="margin-top:28px"></div>'; }
/* ---------- riesgo de minutos: lo que puede dejar un MÁS sin minutos ---------- */
function diasEntre(a, b) { const [y, m, d] = a.split("-").map(Number), [y2, m2, d2] = b.split("-").map(Number); return Math.round((new Date(y2, m2 - 1, d2) - new Date(y, m - 1, d)) / 864e5); }
function fechaLog(mmdd) { const f = fecha(), y = +f.slice(0, 4), mf = +f.slice(5, 7), m = +mmdd.slice(0, 2); return (m > mf ? y - 1 : y) + "-" + mmdd; }
function riesgoMin(gid, jug, eq) {
  const D = LOGS[gid]; if (!D || !fecha()) return null;
  const fs_ = (D.j[jug + "|" + eq] || []).filter(f => f[3] > 0); if (fs_.length < 5) return null;
  const mot = [], hoy = fecha(), ult = fechaLog(fs_[fs_.length - 1][0]);
  // partidos de su equipo después del último que jugó él
  const delEq = new Set(); for (const [k, F] of Object.entries(D.j)) if (k.endsWith("|" + eq)) for (const f of F) if (f[13] !== -1 && f[3] > 0) delEq.add(fechaLog(f[0]));
  const sin = [...delEq].filter(d => d > ult).length;
  if (sin >= 2) mot.push("No jugó en los " + sin + " últimos partidos de su equipo: sus minutos son una incógnita");
  else if (diasEntre(ult, hoy) === 1) mot.push("Jugó ayer: segundo partido en dos días");
  const pr = MATCH?.partidos?.[gid]; if (pr && Math.abs(pr.dif || 0) >= 11) mot.push("Millie ve una diferencia de " + Math.round(Math.abs(pr.dif)) + " puntos: si se rompe, los titulares descansan al final");
  const m10 = fs_.slice(-10).map(f => f[3]), med = m10.reduce((a, b) => a + b, 0) / m10.length, sd = Math.sqrt(m10.reduce((a, b) => a + (b - med) ** 2, 0) / m10.length);
  if (med && sd / med > .22) mot.push("Minutos irregulares: entre " + Math.min(...m10) + " y " + Math.max(...m10) + " en sus últimos 10 partidos");
  if (!mot.length) return null;
  return { nivel: mot.length >= 2 || sin >= 2 ? "alto" : "medio", mot }; }
function riesgoHTML(k, p) {
  if (k.lado !== "MÁS") return "";
  const r = riesgoMin(p.id, k.jugador, k.equipo); if (!r) return "";
  return '<div class="nx-riesgo ' + r.nivel + '"><b>Riesgo de minutos ' + r.nivel + "</b><ul>" + r.mot.map(m => "<li>" + esc(m) + "</li>").join("") + "</ul></div>"; }
/* dónde paga más: las casas que tienen esta misma línea, de mejor a peor */
function casasHTML(k) {
  const cs = cuotasLinea(k); if (!cs.length) return "";
  const vistas = new Set(), lista = cs.filter(c => !vistas.has(c.casa) && vistas.add(c.casa)).slice(0, 5);
  return '<div class="nx-casas"><b>Dónde paga más</b><ul>' + lista.map((c, i) => '<li class="' + (i === 0 ? "top" : "") + '"><span>' + esc(c.casa) + "</span><b>" + Number(c.cuota).toFixed(2) + "</b>" +
    (k.minima && c.cuota >= k.minima ? '<small class="pos">con valor</small>' : '<small class="nx-mu">sin valor</small>') + "</li>").join("") + "</ul></div>"; }

/* ---------- Mi Millie (MVP): tú decides cuánto pesa cada dato ---------- */
const MIW_DEF = { l5: 3, l10: 5, tmp: 4, riv: 2, cf: 2, mod: 6, umbral: 62 };
const MIW_TXT = [["l5", "Últimos 5 partidos"], ["l10", "Últimos 10 partidos"], ["tmp", "Toda la temporada"], ["riv", "Contra este rival"], ["cf", "En casa o fuera"], ["mod", "Proyección del modelo de Millie"]];
let MIW = (() => { try { return Object.assign({}, MIW_DEF, JSON.parse(localStorage.getItem("rt_miw") || "{}")); } catch (e) { return Object.assign({}, MIW_DEF); } })();
const miwSave = () => { try { localStorage.setItem("rt_miw", JSON.stringify(MIW)); } catch (e) {} };
/* % de que pase la línea (MÁS) mezclando cada dato con su peso; los que tienen pocos partidos pesan menos */
function miScore(c, W) {
  let a = 0, w = 0; const add = (o, k, min) => { if (!W[k] || !o || o.n < min) return; const ww = W[k] * Math.min(1, o.n / Math.max(min, 5)); a += ww * o.h / o.n; w += ww; };
  add(c.l5, "l5", 3); add(c.l10, "l10", 5); add(c.tmp, "tmp", 5); add(c.vr, "riv", 1); add(c.cf, "cf", 3);
  if (W.mod && c.pm != null) { a += W.mod * c.pm; w += W.mod; }
  return w ? a / w : null; }
const frac = (xs, L) => ({ n: xs.length, h: xs.filter(v => v > L).length });
function miDatos(fs_, sk, L, riv, casa) { const v = fs_.map(f => vLog(f, sk));
  return { l5: frac(v.slice(-5), L), l10: frac(v.slice(-10), L), tmp: frac(v, L), vr: frac(fs_.filter(f => f[1] === riv).map(f => vLog(f, sk)), L), cf: frac(fs_.filter(f => f[2] === casa).map(f => vLog(f, sk)), L) }; }
function miCands() {
  const out = [], conP = !!PRO;
  for (const p of games()) { if (empezado(p)) continue;
    for (const r of plRows(p)) { const fs_ = logDe(p.id, r[0], r[1]) || []; if (fs_.length < 8) continue;
      const u10 = fs_.slice(-10); if (u10.reduce((a, f) => a + f[3], 0) / u10.length < 18) continue;
      const riv = r[1] === p.local ? p.visitante : p.local, casa = r[1] === p.local ? 1 : 0;
      for (const s of BF_MAIN) { const sk = STATS_BASE[s][0], L = lineOf(p, r, s), media = fs_.reduce((a, f) => a + vLog(f, sk), 0) / fs_.length;
        if (L <= .5 || media < 1) continue;
        const pr = conP && hasProj(r) ? probs(r[4][s], L, s) : null;
        out.push(Object.assign({ p, r, s, sk, L, fs_, riv, casa, pm: pr ? pr.over : null }, miDatos(fs_, sk, L, riv, casa))); } } }
  return out; }
/* cómo habría ido: últimos 10 partidos de cada jugador, con la línea de hoy y solo lo que se sabía antes de cada partido */
function miBacktest(cs, W) { let n = 0, g = 0; const um = W.umbral / 100, Wsin = Object.assign({}, W, { mod: 0 });
  for (const c of cs) { const F = c.fs_;
    for (let i = Math.max(8, F.length - 10); i < F.length; i++) { const prev = F.slice(0, i), f = F[i];
      const sc = miScore(miDatos(prev, c.sk, c.L, f[1], f[2]), Wsin); if (sc == null) continue;
      if (sc < um) continue;
      const v = vLog(f, c.sk); if (v === c.L) continue; n++; if (v > c.L) g++; } }
  return { n, g }; }
function miMillieHTML() {
  if (rk() < 3 && !isAdm()) return lockHTML("Mi Millie es del plan MVP", "mvp", "Decides cuánto cuenta cada dato (racha, rival, casa o fuera, el modelo) y Millie te prepara los picks con tu receta. También ves cómo habría ido tu receta en los últimos partidos.");
  const falta = games().filter(p => !LOGS[p.id]);
  if (falta.length) { if (miAt !== fecha()) { miAt = fecha(); Promise.all(falta.map(p => loadLog(p.id))).then(() => { if (view === "mimillie") renderKeep(); }); } return '<p class="nx-mu">Cargando las temporadas de los jugadores de esta noche…</p>'; }
  const k = fecha() + "|" + games().length; if (MICk !== k) { MIC = miCands(); MICk = k; }
  const um = MIW.umbral / 100, picks = MIC.map(c => { const sc = miScore(c, MIW); if (sc == null) return null; return sc >= um ? { c, mas: true, q: sc } : null; })   /* solo "más de": Millie nunca propone "menos de" */
    .filter(Boolean).sort((a, b) => b.q - a.q);
  const bt = miBacktest(MIC, MIW), btD = miBacktest(MIC, Object.assign({}, MIW_DEF, { umbral: MIW.umbral }));
  const pct = o => o.n ? Math.round(o.g / o.n * 100) + " %" : "–";
  let h = '<div class="nx-sec"><h3>Mi Millie</h3><small>tu receta de picks</small></div>' +
    '<p class="nx-mu" style="margin:0 0 14px">Mueve cada dato según lo que te importe. 0 es que no cuenta. Los picks de abajo se recalculan al momento.</p><div class="miw">' +
    MIW_TXT.map(([k, t]) => '<label><span>' + t + '</span><input type="range" min="0" max="10" step="1" data-miw="' + k + '" value="' + MIW[k] + '" aria-label="' + t + '"><b>' + MIW[k] + "</b></label>").join("") +
    '<label><span>Seguridad mínima del pick</span><input type="range" min="52" max="85" step="1" data-miw="umbral" value="' + MIW.umbral + '" aria-label="Seguridad mínima"><b>' + MIW.umbral + " %</b></label></div>" +
    '<div class="nx-acts" style="margin:8px 0 18px"><button type="button" class="nx-btn ghost sm" data-miwreset="1">Volver a la receta de Millie</button></div>' +
    '<div class="nx-sec"><h3>Cómo habría ido</h3><small>últimos 10 partidos de cada jugador</small></div>' +
    '<dl class="tmp-l"><div><dt>Tu receta</dt><dd>' + (bt.n ? bt.g + " de " + bt.n + " · " + pct(bt) : "sin picks") + "</dd></div><div><dt>Receta de Millie</dt><dd>" + (btD.n ? btD.g + " de " + btD.n + " · " + pct(btD) : "sin picks") + "</dd></div></dl>" +
    '<p class="nx-fine">Se usa la línea de hoy y solo lo que se sabía antes de cada partido. La proyección del modelo no entra en esta prueba porque no se guarda de partidos viejos. Es orientativo: acertar antes no asegura acertar ahora.</p>' +
    '<div class="nx-sec"><h3>Tus picks de esta noche</h3><small>' + picks.length + " con " + MIW.umbral + " % o más</small></div>";
  if (!picks.length) return h + '<p class="nx-mu">Con esta receta no sale ningún pick. Baja la seguridad mínima o reparte más los pesos.</p>';
  return h + '<div class="bf-wrap"><table class="bf"><thead><tr><th scope="col">Jugador</th><th scope="col">Pick</th><th scope="col">Tu %</th><th scope="col">Últ. 10</th><th scope="col">vs rival</th><th scope="col"><span class="sr-only">Boleto</span></th></tr></thead><tbody>' +
    picks.slice(0, 40).map(({ c, mas, q }) => { const lado = mas ? "MÁS" : "MENOS", id = legId(c.p.id, c.r[0], c.sk, lado), on = legOn(id), fl = o => mas ? o : { n: o.n, h: o.n - o.h };
      return "<tr><th scope=\"row\">" + esc(c.r[0]) + '<small class="nx-mu"> · ' + esc(c.r[1]) + " vs " + esc(c.riv) + "</small></th><td>" + lado + " " + String(c.L).replace(".", ",") + " " + esc(STATS_BASE[c.s][1]) + "</td><td><b>" + Math.round(q * 100) + " %</b></td><td>" + bfFrac(fl(c.l10)) + "</td><td>" + bfFrac(fl(c.vr)) + "</td>" +
        '<td><button type="button" class="nx-btn ghost sm bf-add" aria-pressed="' + on + '" data-nxadd="' + esc(plKey(c.p, c.r) + "|" + c.s + "|" + lado) + '" aria-label="' + (on ? "Quitar del boleto" : "Añadir al boleto") + ": " + esc(c.r[0]) + '">' + (on ? "En boleto" : "Añadir") + "</button></td></tr>"; }).join("") +
    "</tbody></table></div>"; }

/* ---------- Buscador de props: todas las líneas de esta noche, con filtros ---------- */
const BF = { st: "main", gid: "", lado: "MÁS", minP: 0, minL10: 0, q: "", orden: "millie", casa: false, h2h: false };
const BF_MAIN = [0, 1, 2, 3, 4];     // puntos, rebotes, asistencias, triples, P+R+A
let bfAt = "";
function bfFilas() {
  const out = [], conP = rk() >= 2 && !!PRO;
  for (const p of games()) {
    if (BF.gid && String(p.id) !== BF.gid) continue;
    if (empezado(p)) continue;
    for (const r of plRows(p)) {
      if (BF.q && !norm(r[0]).includes(norm(BF.q))) continue;
      const fs_ = logDe(p.id, r[0], r[1]) || [];
      if (fs_.length < 5) continue;
      const u10 = fs_.slice(-10), mins = u10.reduce((a, f) => a + f[3], 0) / u10.length;
      if (mins < 15) continue;
      const riv = r[1] === p.local ? p.visitante : p.local, casa = r[1] === p.local ? 1 : 0;
      const ss = BF.st === "main" ? BF_MAIN : BF.st === "all" ? [...Array(nSt()).keys()] : [+BF.st];
      for (const s of ss) {
        const sk = STATS_BASE[s][0], L = lineOf(p, r, s), vals = fs_.map(f => vLog(f, sk));
        const media = vals.reduce((x, y) => x + y, 0) / vals.length;
        if (["stl", "blk", "stk"].includes(sk) ? media < .4 : (L <= .5 || media < 1)) continue;   // líneas sin sentido (menos de 0,5 triples de quien no tira)
        const pr = conP && hasProj(r) ? probs(r[4][s], L, s) : null;
        const hit = n => { const xs = vals.slice(-n); return { n: xs.length, h: xs.filter(v => v > L).length }; };
        const lado = BF.lado || "MÁS";
        const flip = o => lado === "MÁS" ? o : { n: o.n, h: o.n - o.h };
        const vr = fs_.filter(f => f[1] === riv).map(f => vLog(f, sk)), vc = fs_.filter(f => f[2] === casa).map(f => vLog(f, sk));
        const row = { p, r, s, sk, L, lado, pM: pr ? (lado === "MÁS" ? pr.over : pr.under) : null, mu: pr ? r[4][s] : null,
          l5: flip(hit(5)), l10: flip(hit(10)), l20: flip(hit(20)), tmp: flip({ n: vals.length, h: vals.filter(v => v > L).length }),
          h2h: flip({ n: vr.length, h: vr.filter(v => v > L).length }), cf: flip({ n: vc.length, h: vc.filter(v => v > L).length }), casa, riv, mins };
        if (BF.minP && (row.pM === null || row.pM * 100 < BF.minP)) continue;
        if (BF.minL10 && row.l10.h < BF.minL10) continue;
        if (BF.h2h && !(row.h2h.n && row.h2h.h / row.h2h.n >= .6)) continue;
        if (BF.casa && !(row.cf.n && row.cf.h / row.cf.n >= .6)) continue;
        out.push(row);
      }
    }
  }
  const key = { millie: x => x.pM ?? -1, l10: x => x.l10.n ? x.l10.h / x.l10.n : 0, l5: x => x.l5.n ? x.l5.h / x.l5.n : 0, tmp: x => x.tmp.n ? x.tmp.h / x.tmp.n : 0, h2h: x => x.h2h.n ? x.h2h.h / x.h2h.n : -1, min: x => x.mins }[BF.orden] || (x => 0);
  return out.sort((a, b) => key(b) - key(a) || (b.l10.h - a.l10.h));
}
function bfFrac(o) { if (!o.n) return '<span class="nx-mu">–</span>'; const q = o.h / o.n; return '<span class="' + (q >= .7 ? "pos" : q < .4 ? "neg" : "") + '">' + o.h + "/" + o.n + "</span>"; }
function bfListaHTML() {
  const fs_ = bfFilas(), conP = rk() >= 2 && !!PRO, max = 150;
  if (!fs_.length) return '<p class="nx-mu">Ninguna línea cumple estos filtros.</p>';
  return '<p class="nx-fine" style="margin:0 0 8px">' + fs_.length + " línea" + (fs_.length > 1 ? "s" : "") + (fs_.length > max ? " · se muestran las " + max + " primeras" : "") +
    ". La línea es la de la casa si la tenemos y, si no, una de referencia. Las fracciones cuentan las veces que pasó en esos partidos.</p>" +
    '<div class="bf-wrap"><table class="bf"><thead><tr><th scope="col">Jugador</th><th scope="col">Línea</th>' + (conP ? '<th scope="col">Millie</th>' : "") +
    '<th scope="col">Últ. 5</th><th scope="col">Últ. 10</th><th scope="col">Últ. 20</th><th scope="col">Temporada</th><th scope="col">vs rival</th><th scope="col">Casa/fuera</th><th scope="col">Min</th><th scope="col"><span class="sr-only">Boleto</span></th></tr></thead><tbody>' +
    fs_.slice(0, max).map(x => { const key = plKey(x.p, x.r), id = legId(x.p.id, x.r[0], x.sk, x.lado), on = legOn(id);
      return "<tr><th scope=\"row\"><button type=\"button\" class=\"nx-link\" data-nxpl=\"" + esc(key) + "\">" + esc(x.r[0]) + "</button><small>" + esc(x.r[1]) + (x.casa ? " vs " : " @ ") + esc(x.riv) + "</small></th>" +
        "<td><b>" + (x.lado === "MÁS" ? "Más" : "Menos") + " " + String(x.L).replace(".", ",") + "</b><small>" + esc(statTxt(STATS_BASE[x.s][1])) + "</small></td>" +
        (conP ? '<td><b style="color:' + (x.pM === null ? "inherit" : pcol(x.pM)) + '">' + (x.pM === null ? "–" : Math.round(x.pM * 100) + " %") + "</b>" + (x.mu !== null ? "<small>proy. " + String(Math.round(x.mu * 10) / 10).replace(".", ",") + "</small>" : "") + "</td>" : "") +
        "<td>" + bfFrac(x.l5) + "</td><td>" + bfFrac(x.l10) + "</td><td>" + bfFrac(x.l20) + "</td><td>" + bfFrac(x.tmp) + "</td><td>" + bfFrac(x.h2h) + "</td><td>" + bfFrac(x.cf) + "<small>" + (x.casa ? "en casa" : "fuera") + "</small></td>" +
        "<td>" + Math.round(x.mins) + "</td>" +
        '<td><button type="button" class="nx-btn ghost sm bf-add" data-nxadd="' + esc(key + "|" + x.s + "|" + x.lado) + '" aria-pressed="' + on + '" aria-label="' + (on ? "Quitar del boleto" : "Añadir al boleto") + ": " + esc(x.r[0]) + '">' + (on ? "En boleto" : "Añadir") + "</button></td></tr>"; }).join("") +
    "</tbody></table></div>"; }
function buscadorHTML() {
  const gs = games(), falta = gs.filter(p => !LOGS[p.id]);
  if (falta.length) { if (bfAt !== fecha()) { bfAt = fecha(); Promise.all(falta.map(p => loadLog(p.id))).then(() => { if (view === "buscador") renderKeep(); }); } return '<p class="nx-mu">Cargando las temporadas de los jugadores de esta noche…</p>'; }
  const conP = rk() >= 2 && !!PRO, sel = (id, lab, opts, v) => '<label class="bf-f"><span>' + lab + '</span><select id="' + id + '">' + opts.map(([k, t]) => '<option value="' + esc(k) + '"' + (String(v) === String(k) ? " selected" : "") + ">" + esc(t) + "</option>").join("") + "</select></label>";
  let h = '<div class="nx-sec"><h3>Buscador de props</h3><small>todas las líneas de esta noche, con su historial</small></div>';
  h += '<div class="bf-filtros">' +
    '<label class="bf-f bf-q"><span>Jugador</span><input id="bfQ" type="search" value="' + esc(BF.q) + '" placeholder="Buscar" autocomplete="off"></label>' +
    sel("bfSt", "Estadística", [["main", "Principales"], ["all", "Todas"]].concat(STATS_BASE.slice(0, nSt()).map(([, n], i) => [String(i), n])), BF.st) +
    sel("bfGid", "Partido", [["", "Todos"]].concat(gs.filter(p => !empezado(p)).map(p => [String(p.id), p.visitante + " @ " + p.local])), BF.gid) +
    sel("bfLado", "Lado", [["MÁS", "Más de"], ["MENOS", "Menos de"]], BF.lado) +
    sel("bfL10", "Últimos 10", [["0", "Cualquiera"], ["6", "6 de 10 o más"], ["7", "7 de 10 o más"], ["8", "8 de 10 o más"]], BF.minL10) +
    (conP ? sel("bfP", "% de Millie", [["0", "Cualquiera"], ["55", "55 % o más"], ["60", "60 % o más"], ["65", "65 % o más"]], BF.minP) : "") +
    sel("bfOrd", "Ordenar por", (conP ? [["millie", "% de Millie"]] : []).concat([["l10", "Últimos 10"], ["l5", "Últimos 5"], ["tmp", "Temporada"], ["h2h", "Contra este rival"], ["min", "Minutos"]]), BF.orden) +
    '<label class="bf-c"><input type="checkbox" id="bfH2h"' + (BF.h2h ? " checked" : "") + "> Cumple 60 % o más contra este rival</label>" +
    '<label class="bf-c"><input type="checkbox" id="bfCasa"' + (BF.casa ? " checked" : "") + "> Cumple 60 % o más " + "en casa o fuera, según juegue hoy</label></div>";
  if (!conP) h += '<p class="nx-fine">Con tu cuenta, cada línea lleva el % del modelo y su proyección. <button type="button" class="nx-link" data-nxlogin="1">Entrar con Google</button></p>';
  return h + '<div id="bfLista">' + bfListaHTML() + "</div>"; }
function bfPinta() { const b = $("bfLista"); if (b) b.innerHTML = bfListaHTML(); }

/* ---------- Millie Match: cómo va a quedar cada partido, sus factores y "Millie vs Tú" ---------- */
let MATCH = null, MHIST = null, MRANK = null, MVT = {}, mmAt = "", mmMas = new Set();
const mmKey = () => (META?.fecha || fecha()) + (rk() >= 2 ? "|pro" : "");   // con Pro se lee también match_pro
async function loadMatch(force) {
  const f = META?.fecha || fecha(), pro = rk() >= 2, key = mmKey(); if (!force && mmAt === key) return; mmAt = key;
  try { const F = await fs(), [a, b, c] = await Promise.all([F.getDoc(F.doc(APP.fbDb, "match", f)), F.getDoc(F.doc(APP.fbDb, "match", "historial")), F.getDoc(F.doc(APP.fbDb, "mvt_rank", "actual"))]);
    MATCH = a.exists() ? JSON.parse(a.data().data) : { partidos: {} };
    if (pro) try { const ap = await F.getDoc(F.doc(APP.fbDb, "match_pro", f)); if (ap.exists()) MATCH = JSON.parse(ap.data().data); } catch (e) {}   // marcador y factores: solo Pro MHIST = b.exists() ? b.data() : null; MRANK = c.exists() ? c.data() : null;
    MVT = {}; if (user) { const s = await F.getDocs(F.query(F.collection(APP.fbDb, "mvt"), F.where("uid", "==", user.uid), F.where("fecha", "==", f)));
      s.docs.forEach(d => { const x = d.data(); MVT[x.gid] = x; }); }
  } catch (e) { console.error(e); MATCH = MATCH || { partidos: {} }; }
  if (APP.tab === "nba") renderApp(); else if (APP.tab === "hub") renderHub(); }
const MMIC = { b2b: "battery", "3en4": "battery", prorroga: "clock", km: "plane", huso: "clock", altitud: "mountain", descanso: "battery", nivel: "bars", casa: "home", racha: "flame" };
const pctTxt = (g, n) => n ? Math.round(g / n * 100) + " %" : "—";
function mmCard(p, x) {
  const V = p.visitante, L = p.local, a = p[V] || {}, b = p[L] || {}, pl = x.p_local, fav = pl >= 50 ? L : V, pf = Math.max(pl, 100 - pl), r2 = rk() >= 2;
  const res = MATCH.resultado?.[p.id], g = LIVE[String(p.id)], fin = res || (g && g.estado === "post" ? { real: [g.eq[L], g.eq[V]], ok: (Number(g.eq[L]) > Number(g.eq[V])) === (pl >= 50) } : null);
  const emp = empezado(p), mio = MVT[p.id]?.w, miEq = mio ? (mio === "L" ? L : V) : "";
  const fac = (x.factores || []).filter(f => f.k !== "casa" || true), verMas = mmMas.has(p.id), lista = verMas ? fac : fac.slice(0, 4);
  let h = '<article class="mm" style="--ca:' + esc(a.c1 || "#ff7a1a") + ";--cb:" + esc(b.c1 || "#ff7a1a") + '">' +
    '<div class="mm-sb"><div class="t"><i>' + esc(V) + "</i><small>" + esc(a.nombre || V) + '</small></div><div class="s">' +
    (r2 || fin ? "<b>" + (fin ? esc(fin.real[1]) : x.pts_visit) + "</b><span>–</span><b>" + (fin ? esc(fin.real[0]) : x.pts_local) + "</b>" : '<b class="lk">' + IC("lock", "sm") + "</b>") +
    "<em>" + (fin ? "final" : r2 ? "previsto por Millie" : "marcador con Pro") + '</em></div><div class="t"><i>' + esc(L) + "</i><small>" + esc(b.nombre || L) + "</small></div></div>" +
    (fin ? '<p class="mm-stamp ' + (fin.ok ? "ok" : "ko") + '">' + (fin.ok ? "✓ Millie acertó el ganador" : "✗ Millie falló el ganador") + (r2 ? " · había previsto " + x.pts_visit + "–" + x.pts_local : "") + "</p>" : "") +
    '<div class="mm-win"><div class="bar" role="img" aria-label="' + esc(V) + " " + (100 - pl) + " %, " + esc(L) + " " + pl + ' %"><u style="width:' + (100 - pl) + '%"></u><s style="width:' + pl + '%"></s></div>' +
    '<div class="lbl"><span>' + esc(V) + " <b>" + (100 - pl) + ' %</b></span><span class="c ' + esc(x.conf) + '">confianza ' + esc(x.conf) + "</span><span><b>" + pl + " %</b> " + esc(L) + "</span></div></div>" +
    '<p class="mm-say">' + IC("spark", "sm") + "<span>Favorito para Millie: <b>" + esc(NOMBRE[fav] || fav) + "</b> (" + pf + " %)" + (r2 ? " por " + Math.abs(x.dif).toFixed(1).replace(".", ",") + " pts · total " + String(x.total).replace(".", ",") : "") + ".</span></p>";
  if (r2) h += '<ul class="mm-fac">' + lista.map(f => { const tm = p[f.eq] || {};
      return '<li style="--c1:' + esc(tm.c1 || "#ff7a1a") + '"><span class="ic-b">' + IC(MMIC[f.k] || "info", "sm") + '</span><span class="tx"><b>' + esc(f.eq) + "</b> " + esc(f.txt) + "</span>" +
        (f.pts ? '<em class="' + (f.pts > 0 ? "pos" : "neg") + '">' + (f.pts > 0 ? "+" : "−") + Math.abs(f.pts).toFixed(1).replace(".", ",") + "</em>" : '<em class="nt">info</em>') + "</li>"; }).join("") + "</ul>" +
      (fac.length > 4 ? '<button type="button" class="nx-link mm-mas" data-nxmmmas="' + esc(p.id) + '">' + (verMas ? "Ver menos" : "Ver los " + fac.length + " factores") + "</button>" : "");
  else h += '<p class="mm-lock">' + IC("lock", "sm") + '<span>Marcador previsto y los factores (viajes, altitud, cansancio, nivel) con <button type="button" class="nx-link" data-nxlogin="1">tu cuenta</button>.</span></p>';
  h += '<div class="mm-vs"><span class="q">' + (mio ? (emp || fin ? "Elegiste" : "Tu elección") : emp || fin ? "Cerrado" : "¿Quién gana?") + "</span>" +
    [V, L].map((t, i) => { const w = i ? "L" : "V", on = mio === w;
      return '<button type="button" class="mm-b' + (on ? " on" : "") + '" data-nxmvt="' + esc(p.id + "|" + w) + '"' + (emp || fin ? " disabled" : "") + ' aria-pressed="' + on + '">' + esc(t) + "</button>"; }).join("") +
    (mio ? '<span class="v ' + (miEq === fav ? "con" : "contra") + '">' + (miEq === fav ? "vas con Millie" : "vas contra Millie") + "</span>" : "") +
    (mio && MVT[p.id]?.r ? '<span class="r ' + MVT[p.id].r + '">' + (MVT[p.id].r === "G" ? "✓ acertaste" : MVT[p.id].r === "P" ? "✗ fallaste" : "no cuenta") + "</span>" : "") + "</div>";
  return h + "</article>"; }
function matchHTML() {
  if (!MATCH || mmAt !== mmKey()) { loadMatch(); return '<p class="nx-mu">Cargando Millie Match…</p>'; }
  const gs = games(), H = MHIST, pr = H?.prueba, vi = H?.vivo;
  let h = ultimaHoraHTML() + '<header class="mm-hero"><div class="mm-logo" aria-hidden="true">' + IC("spark") + '</div><div><h3>Millie Match</h3><p>Cómo cree Millie que va a quedar cada partido de esta noche: con el nivel de cada equipo, la pista, los viajes, los husos horarios, la altitud y el cansancio.</p></div></header>';
  h += '<div class="mm-kpis">' + (vi && vi.n ? '<div><b>' + pctTxt(vi.g, vi.n) + "</b><span>ganadores acertados en directo · " + vi.g + " de " + vi.n + "</span></div>" : "") +
    (pr && pr.n ? '<div><b>' + pctTxt(pr.g, pr.n) + "</b><span>en la prueba con la temporada · " + pr.g + " de " + pr.n + " sin mirar el futuro</span></div>" : "") +
    (MRANK?.millie?.n ? '<div><b>' + MRANK.millie.g + "/" + MRANK.millie.n + "</b><span>Millie esta semana</span></div>" : "") + "</div>";
  const ps = gs.filter(p => MATCH.partidos?.[p.id]);
  if (!ps.length) h += '<p class="nx-mu">Millie publica sus predicciones cada tarde, cuando salen los picks.</p>';
  else h += '<div class="mm-grid">' + ps.map(p => mmCard(p, MATCH.partidos[p.id])).join("") + "</div>";
  h += '<div class="nx-sec" style="margin-top:24px"><h3>Millie vs Tú</h3><small>elige ganador antes del salto · se corrige solo cada mañana</small></div>';
  const us = MRANK?.usuarios || [];
  if (!user) h += '<p class="nx-mu">Entra con Google para jugar contra Millie.</p>';
  if (us.length) { const m = MRANK.millie || { g: 0, n: 0 };
    h += '<ol class="mm-rank">' + us.slice(0, 10).map((u, i) => '<li class="' + (user && u.uid === user.uid ? "yo" : "") + '"><span class="n">' + (i + 1) + "</span><b>" + esc(u.nombre || "Usuario") + "</b><em>" + u.g + "/" + u.n + "</em>" +
      (m.n && u.n ? '<i class="' + (u.g / u.n > m.g / m.n ? "pos" : "neg") + '">' + (u.g / u.n > m.g / m.n ? "gana a Millie" : "por debajo de Millie") + "</i>" : "") + "</li>").join("") + "</ol>"; }
  else h += '<p class="nx-fine">Aún no hay ranking esta semana: elige ganadores esta noche y mañana aparecerás aquí.</p>';
  return h + '<p class="nx-fine" style="margin-top:14px">Predicciones estadísticas, no garantizan nada. El contexto (viajes, altitud, cansancio) pesa lo que dicen los datos de la temporada, y Millie lo reajusta cada día.</p>'; }
async function mvtElegir(gid, w) {
  if (!user) { msg = "Entra con Google para jugar contra Millie."; renderKeep(); return; }
  const p = gameOf(gid); if (!p || empezado(p)) return;
  const f = META?.fecha || fecha(), prev = MVT[gid]; MVT[gid] = { ...(prev || {}), gid, w, uid: user.uid, fecha: f }; renderKeep();
  try { const F = await fs(); await F.setDoc(F.doc(APP.fbDb, "mvt", f + "_" + gid + "_" + user.uid), { uid: user.uid, fecha: f, gid: String(gid), w, creado: F.serverTimestamp() }); }
  catch (e) { console.error(e); if (prev) MVT[gid] = prev; else delete MVT[gid]; msg = "No se pudo guardar tu elección." + (String(e?.code || e).includes("permission") ? " Faltan las reglas nuevas de Firebase." : ""); renderKeep(); } }
function ultimaHoraHTML() {   // cambios de última hora (bajas nuevas, picks cambiados) de los partidos de esta noche
  if (!MATCH) { loadMatch(); return ""; }
  const cs = (MATCH.cambios || []).filter(c => { const p = gameOf(c.gid); return p && !empezado(p); }).slice(-4).reverse();
  if (!cs.length) return "";
  return '<section class="uh" aria-label="Última hora"><p class="uh-k"><span class="uh-dot" aria-hidden="true"></span>Última hora</p><ul>' +
    cs.map(c => "<li><time>" + esc(horaEs(c.f)) + "</time><span>" + esc(c.t) + "</span>" + (c.picks ? '<button type="button" class="nx-link" data-nxv="picks">ver picks</button>' : "") + "</li>").join("") + "</ul></section>"; }
let APR = null, aprAt = 0;
async function loadApr() { if (aprAt) return; aprAt = 1;
  try { const F = await fs(), d = await F.getDoc(F.doc(APP.fbDb, "millie", "aprendizaje")); APR = d.exists() ? JSON.parse(d.data().data) : {}; } catch (e) { APR = {}; }
  if (APP.tab === "nba" && view === "resultados") renderKeep(); }
const FNOM = { b2b: "2.º día seguido", "3en4": "3.er partido en 4 noches", prorroga: "prórroga la noche antes", km: "viaje (por cada 1.000 km)", huso: "cambio de hora (por huso)",
  huso_este: "…si es hacia el este (extra)", altitud: "visitar Denver o Utah", altitud_b2b: "…y además 2.º día seguido", descanso: "2 o más días de descanso", bajas: "bajas (por cada punto que faltan)", polemica: "polémica en las noticias", rumores: "rumores de traspaso" };
const SNOM = { pts: "Puntos", reb: "Rebotes", ast: "Asistencias", fg3m: "Triples", pra: "P+R+A", pr: "P+R", pa: "P+A", ra: "R+A", stl: "Robos", blk: "Tapones", stk: "Robos+Tapones" };
function aciertoHTML() {   // "Así de lista es Millie": su acierto real y lo que ha aprendido (público)
  if (!APR) loadApr(); if (!MATCH) loadMatch();
  const vi = MHIST?.vivo, pr = MHIST?.prueba, t3 = HIST?.top3, A = APR || {};
  let h = '<header class="mm-hero"><div class="mm-logo" aria-hidden="true">' + IC("spark") + '</div><div><h3>Acierto de Millie</h3><p>Resultados reales y lo que ha aprendido. Cada cambio se prueba antes con partidos pasados y solo se usa si mejora.</p></div></header>';
  h += '<div class="mm-kpis">' + (t3?.n ? "<div><b>" + pctTxt(t3.g, t3.n) + "</b><span>Top 3 de la noche · " + t3.g + " de " + t3.n + "</span></div>" : "") +
    (HIST?.todos?.n ? "<div><b>" + pctTxt(HIST.todos.g, HIST.todos.n) + "</b><span>todos sus picks · " + HIST.todos.g + " de " + HIST.todos.n + "</span></div>" : "") +
    (vi?.n ? "<div><b>" + pctTxt(vi.g, vi.n) + "</b><span>Millie Match en directo · " + vi.g + " de " + vi.n + " ganadores</span></div>" : pr?.n ? "<div><b>" + pctTxt(pr.g, pr.n) + "</b><span>Millie Match en la prueba con la temporada</span></div>" : "") + "</div>";
  if (A.partidos) {
    h += '<div class="nx-sec"><h3>Lo que ha aprendido</h3><small>con ' + A.partidos.toLocaleString("es-ES") + " partidos de " + esc((A.temporadas || []).join(", ")) + " · " + esc(fechaLarga((A.fecha || "").slice(0, 10))) + "</small></div>";
    const cx = A.contexto;
    if (cx?.factores) h += '<p class="nx-fine" style="margin:0 0 8px">Partidos · ' + (cx.adoptado ? '<b class="pos">en uso</b>: mejora el acierto de esta temporada' : "no mejora todavía en esta temporada, así que pesa lo mínimo") + '</p><ul class="apr-list">' +
      Object.entries(cx.factores).filter(([k, v]) => v.casos > 0).map(([k, v]) => "<li><span>" + esc(FNOM[k] || k) + "</span><b class=\"" + (v.pts < 0 ? "neg" : "pos") + "\">" + (v.pts > 0 ? "+" : "−") + Math.abs(v.pts).toFixed(2).replace(".", ",") + " pts</b><small>± " + String(v.se).replace(".", ",") + " · " + v.casos + " casos</small></li>").join("") + "</ul>";
    const jg = A.jugadores?.stats;
    if (jg) h += '<p class="nx-fine" style="margin:14px 0 8px">Jugadores · cómo reparte minutos y tiros cuando falta alguien, cuánto varía cada estadística y lo fiables que son sus %:</p><ul class="apr-list">' +
      Object.entries(jg).map(([s, v]) => "<li><span>" + esc(SNOM[s] || s) + "</span><b class=\"" + (v.adoptado ? "pos" : "") + "\">" + (v.adoptado ? "mejorado" : "igual") + "</b><small>error " + String(v.antes.mae).replace(".", ",") + " → " + String(v.despues.mae).replace(".", ",") + "</small></li>").join("") + "</ul>";
  } else h += '<p class="nx-fine">Millie está descargando temporadas pasadas para aprender reglas generales (cansancio, viajes, bajas). Cuando termine, aquí verás lo que ha aprendido y si mejora.</p>';
  const nt = A.noticias;
  if (nt) h += '<p class="nx-fine" style="margin-top:12px">Noticias · ' + (nt.estado === "recogiendo" ? "lleva " + nt.dias + " días guardando titulares; con 21 medirá si la polémica o los rumores de traspaso cambian los partidos." : nt.estado === "medido" ? ["polemica", "rumores"].map(k => nt[k] ? (FNOM[k] + ": " + (nt[k].adoptado ? "cuenta" : "no se nota todavía")) : "").filter(Boolean).join(" · ") : "aún hay pocos casos para medirlo.") + "</p>";
  return h + '<div class="nx-sec" style="margin-top:22px"><h3>Sus picks, día a día</h3></div>'; }
function mmMini() {   // tarjeta de Inicio
  if (!MATCH) { loadMatch(); return ""; }
  const ps = games().filter(p => MATCH.partidos?.[p.id]); if (!ps.length) return "";
  const igual = ps.slice().sort((a, b) => Math.abs(MATCH.partidos[a.id].p_local - 50) - Math.abs(MATCH.partidos[b.id].p_local - 50))[0], x = MATCH.partidos[igual.id];
  const pend = user ? ps.filter(p => !MVT[p.id] && !empezado(p)).length : 0, vi = MHIST?.vivo;
  return '<section class="hb-card hb-mm"><div class="hb-h"><h3>Millie Match</h3><small>' + (vi?.n ? "acierta " + pctTxt(vi.g, vi.n) : "") + "</small></div>" +
    '<p class="hb-mm-k">Partido más igualado</p><div class="hb-mm-g"><span class="hb-tm" style="--c1:' + esc(igual[igual.visitante]?.c1) + '">' + esc(igual.visitante) + "</span><b>" + (100 - x.p_local) + " % – " + x.p_local + ' %</b><span class="hb-tm" style="--c1:' + esc(igual[igual.local]?.c1) + '">' + esc(igual.local) + "</span></div>" +
    (pend ? '<p class="nx-fine" style="margin:8px 0 0">Te quedan <b>' + pend + "</b> partido" + (pend > 1 ? "s" : "") + " por elegir contra Millie.</p>" : "") +
    '<div class="hb-foot"><button type="button" class="nx-link" data-nxv="match">Elegir ganadores</button></div></section>'; }

/* ---------- Jugador de la noche: el pick con más valor del modelo (nº 1 del Top 3) ---------- */
function jnHTML(donde) {
  const r = rk(), top = (MVP || T3)?.top3 || [];
  let k = r >= 1 ? top[0] : null, p = k ? gameOf(k.partido) : null;
  const tz = !k && META?.jugador_noche?.j ? META.jugador_noche : null;
  if (!k && !tz) return "";
  if (tz) p = gameOf(tz.partido);
  const eq = k ? k.equipo : tz.eq, t = (p && p[eq]) || {}, nom = k ? k.jugador : tz.j, riv = p ? (eq === p.local ? p.visitante : p.local) : "";
  const emp = p && empezado(p);
  let h = '<section class="jn' + (donde === "hub" ? " hub" : "") + '" style="--c1:' + esc(t.c1 || COLOR_EQ[eq] || "#ff7a1a") + ";--c2:" + esc(t.c2 || "#0b0f1a") + '" aria-label="Jugador de la noche">' +
    '<div class="jn-cromo' + (caraImgHTML(nom) ? " foto" : "") + '" aria-hidden="true">' + logoHTML(eq, "fondo") + (caraImgHTML(nom) || (logoHTML(eq, "x") ? "" : '<span class="jn-eq">' + esc(eq) + "</span><b>" + esc(ini(nom)) + "</b>")) + '</div>' +
    '<div class="jn-tx"><span class="jn-tag">' + IC("star", "sm") + " Jugador de la noche</span><h3>" + esc(nom) + "</h3><p>" + esc(t.nombre || eq) + (p ? " · vs " + esc(riv) + " · " + (emp ? estadoTxt(p) : esc(horaEs(p.hora))) : "") + "</p>";
  if (k) {
    h += '<div class="jn-bet"><span>' + (k.lado === "MÁS" ? "Más de" : "Menos de") + "</span><strong>" + k.linea + "</strong><em>" + esc(String(k.stat).toLowerCase()) + '</em><b style="color:' + pcol(k.prob) + '">' + Math.round(k.prob * 100) + " %</b></div>" + enB(k) +
      '<p class="jn-why">Proyección ' + k.proy + " · media " + k.temp + (k.minima ? " · rentable desde @" + Number(k.minima).toFixed(2) : "") + "</p>" +
      '<div class="jn-acts"><button type="button" class="nx-btn" data-nxjn="' + esc(k.partido) + '">Ver el porqué</button>' + (emp ? "" : '<button type="button" class="nx-btn ghost" data-nxleg="' + esc(pickKey(k, p)) + '">Al boleto</button>') + "</div>";
  } else h += '<p class="jn-lock">' + IC("lock", "sm") + " La línea, el % del modelo y el porqué, con tu cuenta.</p>" +
    '<div class="jn-acts"><button type="button" class="nx-btn gold" data-nxlogin="1">Entrar con Google</button></div>';
  return h + "</div></section>"; }

/* ---------- El pick más gordo de la última jornada: animación una vez al día ---------- */
let GORDO = null, gordoAt = "";
const diaAntes = f => { const d = new Date(f + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };
async function loadGordo() {
  if (!user || !APP.fbDb) return; const f = diaAntes(META?.fecha || fecha()); if (gordoAt === f) return; gordoAt = f;
  try { const F = await fs(), s = await F.getDocs(F.query(F.collection(APP.fbDb, "posts"), F.where("fecha", "==", f), F.limit(300)));
    const ok = s.docs.map(d => ({ id: d.id, ...d.data() })).filter(x => x.estado === "G" && x.legs?.length && x.legs.every(l => l.t !== "libre"));
    const val = x => Number(x.cuota_final || x.cuota || 0);
    ok.sort((a, b) => val(b) - val(a) || (b.legs.length - a.legs.length));
    GORDO = ok[0] && val(ok[0]) > 1 ? { ...ok[0], fecha: f, n: ok.length } : null;
  } catch (e) { console.error(e); GORDO = null; }
  if (GORDO) { renderHub(); if (APP.tab === "nba" && grupoDe(view) === "com") renderApp();
    const k = "rt-gordo-" + user.uid + "-" + f; let visto = false; try { visto = !!localStorage.getItem(k); localStorage.setItem(k, "1"); } catch (e) {}
    if (!visto) setTimeout(gordoShow, 900); } }
function gordoMini() {   // franja en Comunidad e Inicio para volver a verlo
  if (!GORDO) return ""; const g = GORDO, nom = (PERF[g.uid]?.nombre || g.nombre || "Alguien");
  return '<button type="button" class="gd-mini" data-nxgordo="1">' + IC("trophy", "sm") + ' <span><b>Pick más gordo de anoche:</b> ' + esc(nom) + " · @" + Number(g.cuota_final || g.cuota).toFixed(2) + "</span><i>ver</i></button>"; }
function gordoShow() {
  if (!GORDO || $("gdBox")) return; const g = GORDO, yo = user && g.uid === user.uid, nom = PERF[g.uid]?.nombre || g.nombre || "Alguien";
  const cu = Number(g.cuota_final || g.cuota), quieto = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const legs = g.legs.map(l => '<li><b>' + esc(l.j) + "</b> " + (l.lado === "MÁS" ? "más" : "menos") + " de " + esc(String(l.linea)) + " " + esc(statTxt(l.st)) + (l.r === "G" ? ' <span class="pos">✓</span>' : "") + "</li>").join("");
  const box = document.createElement("div"); box.id = "gdBox"; box.className = "gd" + (quieto ? " quieto" : "");
  box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-labelledby", "gdT");
  box.innerHTML = '<canvas class="gd-cf" aria-hidden="true"></canvas><div class="gd-card"><div class="gd-rays" aria-hidden="true"></div>' +
    '<p class="gd-k">' + esc(fechaLarga(g.fecha)) + '</p><h2 id="gdT">' + (yo ? "El pick con la cuota más alta de anoche fue el tuyo" : "El pick con la cuota más alta de anoche") + "</h2>" +
    '<div class="gd-av">' + uav(nom, PERF[g.uid]?.foto || g.foto || "", "gd-uav", g.uid) + '<span class="gd-cup" aria-hidden="true">' + IC("trophy") + "</span></div>" +
    '<p class="gd-n">' + esc(nom) + vb(g.uid) + '</p><div class="gd-cu"><span>cuota</span><b data-to="' + cu.toFixed(2) + '">' + (quieto ? cu.toFixed(2) : "1.00") + "</b></div>" +
    '<ul class="gd-legs">' + legs + "</ul><p class=\"gd-s\">" + (g.legs.length > 1 ? (g.tipo === "escalera" ? "Escalera" : "Combinada de " + g.legs.length) + " · " : "") + "acertado entre " + g.n + " pick" + (g.n > 1 ? "s" : "") + " ganadores de la comunidad · se corrigen solos</p>" +
    '<div class="gd-acts"><button type="button" class="nx-btn gold" data-gd="perfil">Ver su perfil</button><button type="button" class="nx-btn ghost" data-gd="x">Cerrar</button></div></div>';
  document.body.appendChild(box); const prevF = document.activeElement;
  const cerrar = () => { box.classList.add("out"); setTimeout(() => box.remove(), 250); if (prevF && prevF.focus) prevF.focus(); };
  box.addEventListener("click", e => { const b = e.target.closest("[data-gd]"); if (e.target === box) return cerrar(); if (!b) return;
    if (b.dataset.gd === "perfil") { cerrar(); NAV.length = 0; openNba(); loadPerfil(g.uid); } else cerrar(); });
  box.addEventListener("keydown", e => { if (e.key === "Escape") cerrar(); });
  setTimeout(() => box.querySelector("[data-gd=x]")?.focus(), 50);
  if (quieto) return;
  const n = box.querySelector(".gd-cu b"), t0 = performance.now();   // la cuota sube de 1.00 hasta la final
  const sube = t => { const x = Math.min(1, (t - t0 - 500) / 1400); if (x > 0) n.textContent = (1 + (cu - 1) * (1 - Math.pow(1 - x, 3))).toFixed(2); if (x < 1 && box.isConnected) requestAnimationFrame(sube); };
  requestAnimationFrame(sube);
  const cv = box.querySelector(".gd-cf"), cx = cv.getContext("2d"), W = cv.width = innerWidth, H = cv.height = innerHeight;   // confeti
  const col = ["#ff7a1a", "#fbbf24", "#34d399", "#ffffff", "#60a5fa"], P = Array.from({ length: 160 }, () => ({ x: W / 2 + (Math.random() - .5) * 80, y: H * .42, vx: (Math.random() - .5) * 14, vy: -6 - Math.random() * 11, r: Math.random() * 6.28, vr: (Math.random() - .5) * .3, w: 6 + Math.random() * 6, c: col[Math.floor(Math.random() * 5)] }));
  const t1 = performance.now(), cae = t => { cx.clearRect(0, 0, W, H);
    for (const q of P) { q.vy += .32; q.vx *= .985; q.x += q.vx; q.y += q.vy; q.r += q.vr; cx.save(); cx.translate(q.x, q.y); cx.rotate(q.r); cx.fillStyle = q.c; cx.fillRect(-q.w / 2, -q.w / 4, q.w, q.w / 2); cx.restore(); }
    if (t - t1 < 4200 && box.isConnected) requestAnimationFrame(cae); else cx.clearRect(0, 0, W, H); };
  requestAnimationFrame(cae); }

/* ---------- Escalera NBA: varias líneas del mismo jugador, cada una es una apuesta aparte ----------
   La 1ª línea cubre todo el presupuesto (si solo sale esa, no pierdes) y el resto se reparte
   en proporción inversa a la cuota, igual que la Escalera del bank. */
const LADS = {}; let ladB = "5";
const ladKey = (p, r, s) => plKey(p, r) + "|" + s;
const numO = v => { const x = parseFloat(String(v ?? "").replace(",", ".")); return x > 1 ? x : null; };
function ladVals(p, r, sk) { const fs_ = logDe(p.id, r[0], r[1]); return fs_ && fs_.length ? fs_.map(f => vLog(f, sk)) : null; }
function ladProb(p, r, s, L) {   // Pro: el modelo de esta noche; si no, su temporada
  if (rk() >= 2 && hasProj(r) && PRO) return { p: probs(r[4][s], L, s).over, src: "modelo" };
  const v = ladVals(p, r, STATS_BASE[s][0]); if (!v) return null;
  const h = v.filter(x => x > L).length; return { p: (h + 1) / (v.length + 2), src: "temporada" }; }
function ladAuto(p, r, s) {   // 4 peldaños: ~80 %, ~60 %, ~40 % y ~22 % de que lleguen
  const sk = STATS_BASE[s][0], v = ladVals(p, r, sk), pj = hasProj(r) && PRO;
  if (!pj && !v) return null;
  const hi = pj ? quant(r[4][s], s, .995) + 1 : Math.max(...v) + 1, out = [];
  let prev = -1;
  for (const t of [.8, .6, .4, .22]) { let best = null, bd = 9;
    for (const x of B365[sk] || []) { const L = x - .5; if (L <= prev || x > hi + 5) continue; const q_ = ladProb(p, r, s, L) || { p: 0 }, d = Math.abs(q_.p - t); if (d < bd) { bd = d; best = L; } }
    if (best === null) break; out.push(best); prev = best; }
  return out; }
function ladState(p, r, s) { const k = ladKey(p, r, s);
  if (!LADS[k]) { const L = ladAuto(p, r, s); if (!L) return null; LADS[k] = { L, o: {} }; }
  return LADS[k]; }
function ladCalcN(p, r, s) {
  const S_ = ladState(p, r, s); if (!S_) return null;
  const B = Math.max(0, parseFloat(String(ladB).replace(",", ".")) || 0), v = ladVals(p, r, STATS_BASE[s][0]) || [], u10 = v.slice(-10);
  const rows = S_.L.map(L => { const q_ = ladProb(p, r, s, L); return { L, p: q_ ? q_.p : null, src: q_ ? q_.src : "", h10: u10.filter(x => x > L).length, n10: u10.length, o: S_.o[L] || "", od: numO(S_.o[L]) }; });
  for (let i = 1; i < rows.length; i++) if (rows[i].p !== null && rows[i - 1].p !== null) rows[i].p = Math.min(rows[i].p, rows[i - 1].p);
  const ok = rows.length > 0 && B > 0 && rows.every(x => x.od);
  if (ok) { const s1 = B / rows[0].od, rem = Math.max(0, B - s1), inv = rows.slice(1).reduce((a, x) => a + 1 / x.od, 0);
    rows.forEach((x, i) => { x.stake = i === 0 ? s1 : rem * (1 / x.od) / inv; });
    let cum = 0; rows.forEach(x => { cum += x.stake * x.od; x.net = cum - B; }); }
  const conP = rows.every(x => x.p !== null);
  const esc_ = ok && conP ? [{ txt: "No llega a " + Math.ceil(rows[0].L), p: 1 - rows[0].p, net: -B }].concat(rows.map((x, i) => ({ txt: i === rows.length - 1 ? "Llega a " + Math.ceil(x.L) + " o más" : "Llega a " + Math.ceil(x.L) + ", no a " + Math.ceil(rows[i + 1].L), p: x.p - (i < rows.length - 1 ? rows[i + 1].p : 0), net: x.net }))) : null;
  const ev = esc_ ? esc_.reduce((a, e) => a + e.p * e.net, 0) : null;
  return { B, rows, ok, esc: esc_, ev, low: ok && rows[0].od * 1 < 1.01 }; }
const eur = x => (x < 0 ? "−" : "") + Math.abs(x).toFixed(2).replace(".", ",") + " €";
function ladHTML(p, r, s) {
  const [sk, nombre] = STATS_BASE[s], C = ladCalcN(p, r, s), emp = empezado(p);
  let h = '<div class="nx-sec" style="margin-top:22px"><h3>Escalera de ' + esc(nombre.toLowerCase()) + "</h3><small>varias líneas suyas, cada una es una apuesta aparte</small></div>";
  if (!C) { if (!LOGS[p.id]) loadLog(p.id).then(() => { const b = $("nxLad"), x = findPl(pSel); if (b && x.r) b.innerHTML = ladHTML(x.p, x.r, pStat); }); return h + '<p class="nx-mu">Cargando su temporada…</p>'; }
  const src = C.rows[0] && C.rows[0].src === "modelo" ? "del modelo para esta noche" : "según su temporada";
  h += '<div class="nx-lad"><p class="nx-fine" style="margin:0 0 10px">Pon la cuota de tu casa en cada peldaño. La 1ª línea cubre todo lo que metes: si solo llega a esa, recuperas tu dinero; cada peldaño más es beneficio. % ' + src + (rk() < 2 ? ' · <button class="nx-link" type="button" data-nxlogin="1">% del modelo con tu cuenta</button>' : "") + ".</p>";
  h += '<div class="nx-ladb"><label for="nxLadB">Presupuesto</label><input id="nxLadB" type="text" inputmode="decimal" value="' + esc(ladB) + '" autocomplete="off"><span>€ en total</span></div>';
  h += '<ol class="nx-ladr">' + C.rows.map((x, i) => '<li class="' + (x.p === null ? "" : x.p >= .6 ? "g" : x.p >= .4 ? "y" : "r") + '">' +
    '<div class="pl"><span class="n">' + (i + 1) + '</span><div class="nx-step sm"><button type="button" data-nxladl="' + i + '|-1" aria-label="Bajar peldaño ' + (i + 1) + '">−</button><b>' + Math.ceil(x.L) + "+</b><button type=\"button\" data-nxladl=\"" + i + '|1" aria-label="Subir peldaño ' + (i + 1) + '">+</button></div><small>más de ' + String(x.L).replace(".", ",") + "</small></div>" +
    '<div class="c"><b style="color:' + (x.p === null ? "inherit" : pcol(x.p)) + '">' + (x.p === null ? "—" : Math.round(x.p * 100) + " %") + "</b><small>llega</small></div>" +
    '<div class="c"><b>' + (x.n10 ? x.h10 + "/" + x.n10 : "—") + "</b><small>últ. 10</small></div>" +
    '<div class="c"><b>' + (x.p ? (1 / Math.max(x.p, .01)).toFixed(2) : "—") + "</b><small>justa</small></div>" +
    '<div class="c od"><input id="nxLadO' + i + '" data-nxlado="' + x.L + '" type="text" inputmode="decimal" placeholder="' + (x.p ? (1 / Math.max(x.p, .01)).toFixed(2) : "cuota") + '" value="' + esc(x.o) + '" aria-label="Tu cuota para ' + Math.ceil(x.L) + ' o más" autocomplete="off"><small>' + (x.od && x.p ? (x.od * x.p > 1.02 ? '<span class="pos">con valor</span>' : x.od * x.p < .97 ? '<span class="neg">sin valor</span>' : "justa") : "tu cuota") + "</small></div>" +
    '<div class="c"><b>' + (C.ok ? eur(x.stake) : "—") + "</b><small>a meter</small></div>" +
    '<div class="c"><b class="' + (C.ok ? (x.net >= 0 ? "pos" : "neg") : "") + '">' + (C.ok ? (x.net >= 0 ? "+" : "") + eur(x.net) : "—") + "</b><small>si llega aquí</small></div>" +
    (C.rows.length > 2 ? '<button type="button" class="nx-x" data-nxladx="' + i + '" aria-label="Quitar peldaño ' + (i + 1) + '">✕</button>' : "") + "</li>").join("") + "</ol>";
  h += '<div class="nx-acts" style="margin:8px 0 0">' + (C.rows.length < 6 ? '<button type="button" class="nx-btn ghost sm" data-nxlad="add">＋ Peldaño</button>' : "") + '<button type="button" class="nx-btn ghost sm" data-nxlad="auto">↺ Peldaños automáticos</button></div>';
  if (!C.ok) h += '<p class="nx-fine" style="margin:10px 0 0">Escribe la cuota de cada peldaño para ver cuánto meter en cada uno y cómo puede acabar.</p>';
  else {
    if (C.low) h += '<p class="nx-warn">La cuota de la 1ª línea es demasiado baja para cubrir el presupuesto.</p>';
    h += '<div class="nx-ladsum"><div><small>Total a meter</small><b>' + eur(C.B) + "</b></div><div><small>Si solo llega a la 1ª</small><b>" + (C.rows[0].net >= 0 ? "+" : "") + eur(C.rows[0].net) + '</b></div><div><small>Si llega a todas</small><b class="pos">+' + eur(C.rows[C.rows.length - 1].net) + "</b></div>" +
      (C.ev !== null ? '<div><small>Valor esperado</small><b class="' + (C.ev > 0 ? "pos" : "neg") + '">' + (C.ev > 0 ? "+" : "") + eur(C.ev) + "</b></div>" : "") + "</div>";
    if (C.esc) h += '<p class="nx-cap" style="margin:14px 0 6px">Cómo puede acabar</p><ul class="nx-ladesc">' + C.esc.map(e => '<li><span>' + esc(e.txt) + '</span><i><u style="width:' + Math.max(1, e.p * 100).toFixed(1) + '%"></u></i><b>' + Math.round(e.p * 100) + ' %</b><em class="' + (e.net >= 0 ? "pos" : "neg") + '">' + (e.net >= 0 ? "+" : "") + eur(e.net) + "</em></li>").join("") + "</ul>";
  }
  h += emp ? '<p class="nx-msg" style="margin-top:12px">El partido ya ha empezado: la escalera no se puede publicar ni apuntar.</p>'
    : '<div class="nx-acts" style="margin-top:14px"><button type="button" class="nx-btn gold" data-nxlad="slip">Al boleto (se corrige sola)</button><button type="button" class="nx-btn" data-nxlad="bank">' + IC("ladder", "sm") + " Pasar a mi Escalera del bank</button></div>";
  return h + '<p class="nx-fine">Cada peldaño es una apuesta independiente a "más de" esa línea. Si no juega, la escalera es nula. No garantiza ganancias.</p></div>'; }
function ladPaint() {   // repinta solo la escalera sin perder el cursor
  const b = $("nxLad"), x = findPl(pSel); if (!b || !x.r) return;
  const a = document.activeElement, id = a && a.id, pos = a && a.selectionStart; b.innerHTML = ladHTML(x.p, x.r, pStat);
  if (id && $(id)) { const e = $(id); e.focus(); try { if (pos != null) e.setSelectionRange(pos, pos); } catch (er) {} } }
function ladLegsNBA(p, r, s) {
  const C = ladCalcN(p, r, s); if (!C) return null; const [sk, nombre] = STATS_BASE[s];
  return C.rows.map((x, i) => ({ id: "lad|" + legId(p.id, r[0], sk, "MÁS") + "|" + x.L, lad: 1, gid: p.id, a: p.local, b: p.visitante, j: r[0], eq: r[1], sk, st: nombre, lado: "MÁS", linea: x.L,
    p: x.p, o: x.od ? x.od.toFixed(2) : "", casa: "", stake: C.ok ? Math.round(x.stake * 100) / 100 : 0, sp: "🏀 Baloncesto", comp: "nba", d: r[0] + " · " + Math.ceil(x.L) + "+ " + statTxt(nombre) })); }
function ladAccion(a) {
  const { p, r } = findPl(pSel); if (!r) return; const s = pStat, k = ladKey(p, r, s), S_ = LADS[k];
  if (a === "auto") { delete LADS[k]; }
  else if (a === "add" && S_) { const last = S_.L[S_.L.length - 1]; const sg = linPaso(last, STATS_BASE[s][0], 1); if (sg > last) S_.L.push(sg); }
  else if (a === "slip" || a === "bank") {
    if (empezado(p)) return;
    const C = ladCalcN(p, r, s), legs = ladLegsNBA(p, r, s); if (!C || !legs) return;
    if (!C.ok) { msg = "Pon la cuota de cada peldaño y un presupuesto para seguir."; renderKeep(); return; }
    if (a === "slip") { if (slip.length && !confirm("Tu boleto se vaciará para poner la escalera. ¿Seguir?")) return;
      slip = legs; slipOpen = true; saveSlip(); msg = "Escalera en tu boleto: publícala en la comunidad (se corrige sola) o apúntala en tu bank."; renderApp(); return; }
    if (rk() < 1) { APP.showTab("main"); return; }
    const A = APP.S; if (!A) return;
    A.ladder = legs.map(l => ({ label: Math.ceil(l.linea) + "+ " + statTxt(l.st), odds: Number(l.o) }));
    A.ladMeta = { sport: "🏀 Baloncesto", comp: "nba", ev: (r[0] + " · " + p.visitante + " @ " + p.local).slice(0, 80), book: "" };
    if (APP.save) APP.save(); const bi = $("ladBudget"); if (bi) bi.value = String(C.B).replace(".", ",");
    APP.showTab("ladder"); return; }
  renderKeep(); }

/* ---------- Ficha de partido: todo en una pantalla ---------- */
const FT = [["resumen", "bolt", "Resumen", 0], ["picks", "star", "Picks", 1], ["directo", "live", "En directo", 0], ["pista", "court", "Pista", 2], ["equipos", "bars", "Equipos", 2], ["jugadores", "users", "Jugadores", 2], ["defensa", "shield", "Defensa", 2]];
const FT_OK = () => FT.map(x => x[0]);
function projHTML(p) {   // proyecciones de todos los jugadores con línea y cuota propias (Pro)
  const i = PRO ? PRO.partidos.findIndex(x => x.id === p.id) : -1; if (i < 0) return ""; sel = i; const P = PRO.partidos[i];
  return '<div class="nx-sec" style="margin-top:22px"><h3>Proyecciones y líneas</h3><small>escribe la línea y tu cuota: si supera la justa, hay valor</small></div>' +
    '<div class="nx-chips" role="group" aria-label="Estadística">' + PRO.stats.map((x, k) => '<button type="button" data-nxs="' + k + '" aria-pressed="' + (k === st) + '">' + esc(x[1]) + "</button>").join("") + "</div>" +
    '<div class="nx-tw"><table class="nx-pt nx-stack"><thead><tr><th>Jugador</th><th>Min</th><th>Juega</th><th>Proyección</th><th>Rango 80%</th><th>Línea</th><th>Prob. más</th><th>Justa más</th><th>Justa menos</th><th>Tu cuota</th><th>Valor</th></tr></thead><tbody>' + P.jugadores.map(prow).join("") + "</tbody></table></div>"; }
function liveGameHTML(p) {
  const g = LIVE[String(p.id)];
  if (!liveAt) { refreshLive(); return '<p class="nx-mu">Conectando con el marcador…</p>'; }
  if (!g) return '<p class="nx-msg">No se pudo conectar con el marcador en directo. Se reintentará solo.</p>';
  if (g.estado === "pre") return '<p class="nx-mu">Empieza a las ' + esc(horaEs(p.hora)) + ". Aquí verás el marcador, tus picks y los números de cada jugador en cuanto arranque.</p>";
  let h = "";
  const legs = []; const src0 = liveSrc;
  for (const s_ of ["mios", "modelo"]) { if (s_ === "modelo" && rk() < 1) continue; liveSrc = s_; liveLegs().filter(l => String(l.gid) === String(p.id)).forEach(l => { if (!legs.some(x => x.j === l.j && x.sk === l.sk && x.lado === l.lado)) legs.push({ ...l, quien: s_ === "modelo" ? "modelo" : l.quien || "tuyo" }); }); }
  liveSrc = src0;
  if (legs.length) h += '<div class="nx-sec"><h3>Picks de este partido</h3><small>tuyos' + (rk() >= 1 ? " y del modelo" : "") + "</small></div><ul class=\"nx-live\">" + legs.map(l => { const o = (l.pid && g.js["id" + l.pid]) || g.js[normN(l.j)], f = STV[l.sk], v = o && f ? f(o) : null, ln = Number(l.linea), mas = l.lado === "MÁS";
    let est = "pend", txt = g.estado === "in" ? "en juego" : "final"; if (v !== null) { if (mas && v > ln) { est = "ok"; txt = "cumplido"; } else if (!mas && v > ln) { est = "ko"; txt = "pasado"; } else if (g.estado === "post") { est = mas ? "ko" : "ok"; txt = mas ? "fallado" : "cumplido"; } }
    const pc = v === null ? 0 : Math.min(100, v / Math.max(ln, .5) * 100);
    return '<li class="nx-lv-' + est + '"><div class="t"><b>' + esc(l.j) + "</b><small>" + (mas ? "más" : "menos") + " de " + ln + " " + esc(statTxt(l.st)) + " · " + esc(l.quien) + '</small></div><div class="v"><b>' + (v === null ? "—" : v) + "</b><small>" + (o ? o.min + " min" : "") + '</small></div><div class="bar" aria-hidden="true"><u style="width:' + pc + '%"></u></div><em>' + txt + "</em></li>"; }).join("") + "</ul>";
  for (const t of [p.visitante, p.local]) { const B = (g.box || []).filter(x => x.t === t && x.min > 0).sort((a, b) => b.pts - a.pts).slice(0, 8); if (!B.length) continue;
    h += '<div class="nx-sec" style="margin-top:16px"><h3>' + esc((p[t] || {}).nombre || t) + " · " + esc(g.eq[t] ?? "") + '</h3></div><div class="nx-tw"><table class="nx-cmp nx-box"><thead><tr><th>Jugador</th><th>Min</th><th>Pts</th><th>Reb</th><th>Ast</th><th>Triples</th></tr></thead><tbody>' +
      B.map(x => '<tr><th><button type="button" class="nx-link" data-nxpl="' + esc(p.id + "|" + x.n) + '">' + esc(x.n) + "</button></th><td>" + x.min + "</td><td><b>" + x.pts + "</b></td><td>" + x.reb + "</td><td>" + x.ast + "</td><td>" + x.fg3m + "</td></tr>").join("") + "</tbody></table></div>"; }
  return h + '<p class="nx-fine">Marcador de ESPN · se actualiza solo cada 30 s.</p>'; }
function fichaHTML() {
  const p = gameOf(anSel); if (!p) { view = "hoy"; return hoyHTML(); }
  const r = rk(), V = p.visitante, L = p.local, a = p[V] || {}, b = p[L] || {}, g = LIVE[String(p.id)], A = AN?.partidos?.[p.id], pr = A?.pred;
  if (!liveAt) refreshLive();
  if (!NOT) loadNoticias();
  if (r >= 2 && !AN) loadAnalisis();
  if (!FT_OK().includes(anTab)) anTab = "resumen";
  const sc = g && g.estado !== "pre";
  let h = volverHTML() + '<div class="nx-chips nx-an-games" role="group" aria-label="Partido">' + games().map(x => '<button type="button" data-nxgame="' + esc(x.id) + '" aria-pressed="' + (x.id === p.id) + '">' + esc(x.visitante + " @ " + x.local) + "</button>").join("") + "</div>";
  h += '<div class="nx-fh"><div class="tm" style="--c1:' + esc(a.c1) + '">' + logoHTML(V, "med") + '<b>' + esc(a.nombre || V) + "</b><small>" + esc(a.record || "") + " · visitante</small></div>" +
    '<div class="mid">' + (sc ? '<div class="sc">' + esc(g.eq[V] ?? "") + "<i>–</i>" + esc(g.eq[L] ?? "") + "</div>" : "") + "<small>" + estadoTxt(p) + "</small>" +
    (pr ? "<small>previsto " + pr.visit + "–" + pr.local + " · " + (pr.p_local >= 50 ? esc(L) + " " + pr.p_local : esc(V) + " " + (100 - pr.p_local)) + " %</small>" : "") + "</div>" +
    '<div class="tm r" style="--c1:' + esc(b.c1) + '">' + logoHTML(L, "med") + '<b>' + esc(b.nombre || L) + "</b><small>" + esc(b.record || "") + " · local</small></div></div>";
  h += '<nav class="nx-subtabs" role="tablist" aria-label="Secciones del partido">' + FT.filter(([k]) => k !== "directo" || sc || r >= 0).map(([k, i, t, need]) => '<button type="button" role="tab" data-nxft="' + k + '" aria-selected="' + (anTab === k) + '">' + IC(i) + "<span>" + t + "</span>" + (r < need ? IC("lock", "sm") : "") + (k === "directo" && g && g.estado === "in" ? '<i class="nx-dot"></i>' : "") + "</button>").join("") + "</nav>";
  const need = (FT.find(x => x[0] === anTab) || [0, 0, 0, 0])[3];
  if (anTab === "directo") h += liveGameHTML(p);
  else if (anTab === "picks") {
    if (r < 1) h += lockHTML("Los picks del partido están en Premium", "premium", "Los mejores picks del modelo con su %, desde qué cuota son rentables y su análisis.");
    else { const ks = MVP ? (MVP.partidos[p.id] || []) : ((T3?.top3 || []).filter(k => k.partido === p.id));
      h += ks.length ? '<div class="nx-grid">' + ks.map((k, i) => card(k, MVP ? i : null, p, false)).join("") + "</div>" : '<p class="nx-mu">' + (MVP ? "Hoy el modelo no ve ventaja clara en este partido. No apostar también es una decisión." : "Ninguno de los 3 mejores picks de la noche es de este partido.") + "</p>";
      if (!MVP) h += '<div style="margin-top:16px">' + lockHTML("Todos los picks de este partido están en MVP", "mvp", "Los picks recomendados del modelo partido a partido.") + "</div>"; } }
  else if (r < need) h += lockHTML("Esta parte del partido está en Pro", "pro", "Marcador previsto, cara a cara, la pista con los quintetos, estilo de juego, defensa y proyecciones de cada jugador.");
  else if (anTab === "pista") h += pistaHTML(p);
  else if (anTab === "resumen" && r < 2) {
    const fila = t => { const x = bajasDe(p, t); return "<div><b>" + esc(t) + "</b> " + (x.b.length ? "sin " + esc(x.b.join(", ")) : "sin bajas") + (x.d.length ? " · duda " + esc(x.d.join(", ")) : "") + "</div>"; };
    h += '<div class="nx-an-res"><div class="nx-bajas">' + fila(V) + fila(L) + '</div><div class="nx-bajas"><div><b>' + (g && g.estado !== "pre" ? "Estado" : "Empieza") + "</b> " + estadoTxt(p) + "</div><div>Toca <b>Picks</b> o <b>En directo</b> arriba.</div></div></div>";
    if (r >= 1) { const ks = (T3?.top3 || []).filter(k => k.partido === p.id); if (ks.length) h += '<div class="nx-sec" style="margin-top:14px"><h3>Top 3 de este partido</h3></div><div class="nx-grid">' + ks.map(k => card(k, null, p, false)).join("") + "</div>"; }
    h += '<div style="margin-top:16px">' + lockHTML("Predicción y claves del partido con Pro", "pro", "Quién gana y por cuánto, cuántos puntos se esperan, el mejor pick del partido y lo que más pesa esta noche.") + "</div>"; }
  else { if (!AN) h += '<p class="nx-mu">Cargando análisis…</p>';
    else h += analisisHTML(true);
    if (anTab === "resumen" && p.h2h) h += '<p class="nx-fine" style="margin-top:10px">' + esc(p.h2h.length ? "Esta temporada: " + p.h2h.map(x => x.fecha + " " + (x.local ? L + " " + x.pts_local + "–" + x.pts_visit + " " + V : V + " " + x.pts_visit + "–" + x.pts_local + " " + L)).join(" · ") : "Primer enfrentamiento de la temporada") + "</p>";
    if (anTab === "jugadores") h += projHTML(p); }
  return h; }

/* ---------- Temporada de cada jugador (ficha de jugador y combinadas) ---------- */
const LOGS = {}, logCarga = {};
async function loadLog(gid) {
  if (LOGS[gid] || logCarga[gid]) return logCarga[gid] || LOGS[gid];
  logCarga[gid] = (async () => { try { const F = await fs(), d = await F.getDoc(F.doc(APP.fbDb, "log", fecha() + "_" + gid)); LOGS[gid] = d.exists() ? JSON.parse(d.data().data) : { j: {}, rot: {} }; }
    catch (e) { console.error(e); LOGS[gid] = { j: {}, rot: {} }; } delete logCarga[gid]; return LOGS[gid]; })();
  return logCarga[gid]; }
const LK = { min: 3, pts: 4, reb: 5, ast: 6, fg3m: 7, stl: 8, blk: 9, fga: 10, fgm: 11, fg3a: 12 };
const vLog = (f, sk) => (COMB[sk] || [sk]).reduce((a, k) => a + (f[LK[k]] || 0), 0);
function logDe(gid, j, eq) { const D = LOGS[gid]; return D ? (D.j[j + "|" + eq] || []).filter(f => f[3] > 0) : null; }
let plN = 10;
function histHTML(p, r, s) {
  const D = LOGS[p.id];
  if (!D) { loadLog(p.id).then(() => { const hb = $("nxHist"), x = findPl(pSel); if (hb && x.r) hb.innerHTML = histHTML(x.p, x.r, pStat); }); return '<p class="nx-mu" style="margin-top:18px">Cargando su temporada…</p>'; }
  const all = logDe(p.id, r[0], r[1]) || [];
  if (!all.length) return '<p class="nx-mu" style="margin-top:18px">Aún no hay partidos suyos esta temporada.</p>';
  const [sk, nombre] = STATS_BASE[s], L = lineOf(p, r, s), rv = r[1] === p.local ? p.visitante : p.local, home = r[1] === p.local;
  const N = plN >= 99 ? all.length : Math.min(plN, all.length), ult = all.slice(-N), vals = ult.map(f => vLog(f, sk)), mx = Math.max(...vals, L * 1.3, 1);
  const hm = vals.filter(v => v > L).length;
  let h = '<div class="nx-sec" style="margin-top:22px"><h3>' + esc(nombre) + " partido a partido</h3><small>línea " + L + " · cámbiala arriba</small></div>";
  h += '<div class="nx-chips" role="group" aria-label="Partidos">' + [[5, "Últimos 5"], [10, "Últimos 10"], [20, "Últimos 20"], [99, "Temporada"]].map(([n, t]) => '<button type="button" data-nxpln="' + n + '" aria-pressed="' + (plN === n) + '">' + t + "</button>").join("") +
    '<span class="nx-hits"><b class="pos">Más ' + hm + "/" + N + "</b> · <b>Menos " + (N - hm - vals.filter(v => v === L).length) + "/" + N + "</b></span></div>";
  h += '<div class="nx-pa-bars nx-hist" style="grid-template-columns:repeat(' + N + ',1fr)" role="img" aria-label="' + N + " partidos frente a la línea " + L + '">' + ult.map((f, i) => '<div title="' + esc(f[0] + " " + (f[2] ? "vs " : "@ ") + f[1] + " · " + f[3] + " min") + '"><em>' + vals[i] + '</em><span><u class="' + (vals[i] > L ? "ok" : "ko") + '" style="height:' + Math.max(4, vals[i] / mx * 100) + '%"></u><i style="bottom:' + (L / mx * 100) + '%"></i></span><small>' + (N <= 20 ? esc((f[2] ? "" : "@") + f[1]) : "") + "</small></div>").join("") + "</div>";
  // cortes: temporada, forma, casa/fuera, rival, sin compañeros
  const cut = (txt, fs_, hoy) => { if (!fs_.length) return ""; const v = fs_.map(f => vLog(f, sk)), m = v.reduce((a, b) => a + b, 0) / v.length, o = v.filter(x => x > L).length / v.length, mn = fs_.reduce((a, f) => a + f[3], 0) / fs_.length;
    return "<tr" + (hoy ? ' class="hoy"' : "") + "><th>" + txt + "</th><td>" + fs_.length + "</td><td><b>" + n1(m) + "</b></td><td>" + Math.round(mn) + '</td><td><span class="' + (o >= .6 ? "pos" : o < .4 ? "neg" : "") + '">' + Math.round(o * 100) + " %</span></td></tr>"; };
  const rot = (D.rot || {})[r[1]] || [], bj = bajasDe(p, r[1]), fuera = bj.b.concat(bj.d), hoyTxt = n => bj.b.includes(n) ? " · hoy no juega" : bj.d.includes(n) ? " · hoy es duda" : "";
  let rows = cut("Temporada", all) + cut("Últimos 10", all.slice(-10)) + cut("Últimos 5", all.slice(-5)) + cut("En casa", all.filter(f => f[2] === 1), home) + cut("Fuera", all.filter(f => f[2] === 0), !home) + cut("Contra " + rv, all.filter(f => f[1] === rv), true);
  rot.forEach((n, i) => { if (n === r[0]) return; const sin = all.filter(f => f[13] >= 0 && (f[13] >> i) & 1); if (sin.length < 2 && !fuera.includes(n)) return;
    rows += cut("Sin " + n.split(" ").slice(-1)[0] + hoyTxt(n), sin, bj.b.includes(n)); });
  h += '<div class="nx-tw"><table class="nx-cmp nx-splits"><thead><tr><th></th><th>PJ</th><th>Media</th><th>Min</th><th>Más de ' + L + "</th></tr></thead><tbody>" + rows + "</tbody></table></div>";
  const mins = all.slice(-10).map(f => f[3]), m10 = mins.reduce((a, b) => a + b, 0) / mins.length, m5 = mins.slice(-5).reduce((a, b) => a + b, 0) / Math.min(5, mins.length), mm = Math.max(...mins, 40);
  h += '<div class="nx-mins"><div><b>Minutos</b><small>media ' + Math.round(m10) + " en los últimos 10 · " + Math.round(m5) + " en los 5 últimos" + (m5 - m10 >= 3 ? " · <span class=\"pos\">juega más</span>" : m10 - m5 >= 3 ? " · <span class=\"neg\">juega menos</span>" : "") + '</small></div><div class="sp" aria-hidden="true">' + mins.map(x => '<u style="height:' + (x / mm * 100) + '%" title="' + x + ' min"></u>').join("") + "</div></div>";
  return h + '<p class="nx-fine">Fila resaltada = lo que se da esta noche. "Sin" = partidos en los que ese compañero no jugó.</p>'; }

/* ---------- Constructor de combinadas con el modelo ---------- */
function normInv(p) { p = Math.min(1 - 1e-9, Math.max(1e-9, p));
  const a = [-39.6968302866538, 220.946098424521, -275.928510446969, 138.357751867269, -30.6647980661472, 2.50662827745924], b = [-54.4760987982241, 161.585836858041, -155.698979859887, 66.8013118877197, -13.2806815528857], c = [-0.00778489400243029, -0.322396458041136, -2.40075827716184, -2.54973253934373, 4.37466414146497, 2.93816398269878], d = [0.00778469570904146, 0.32246712907004, 2.445134137143, 3.75440866190742];
  const pl = 0.02425; let q, r;
  if (p < pl) { q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  if (p > 1 - pl) { q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  q = p - 0.5; r = q * q; return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1); }
function chol(S) { const n = S.length, L = S.map(() => Array(n).fill(0));
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) { let x = S[i][j]; for (let k = 0; k < j; k++) x -= L[i][k] * L[j][k];
    if (i === j) { if (x <= 1e-9) return null; L[i][i] = Math.sqrt(x); } else L[i][j] = x / L[j][j]; }
  return L; }
function simComb(ps, R, n) {   // probabilidad de que salgan todas con cópula normal (semilla fija: no baila al repintar)
  let M = R.map(r => r.slice()), L = chol(M), t = 0; while (!L && t++ < 20) { M = M.map((r, i) => r.map((x, j) => i === j ? 1 : x * 0.9)); L = chol(M); }
  if (!L) return ps.reduce((a, b) => a * b, 1);
  const th = ps.map(normInv), k = ps.length; let s = 2463534242, ok = 0; const rnd = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) + 0.5) / 4294967296; };
  const z = new Array(k);
  for (let it = 0; it < n; it++) { for (let i = 0; i < k; i += 2) { const u = rnd(), v = rnd(), m = Math.sqrt(-2 * Math.log(u)); z[i] = m * Math.cos(6.283185307 * v); if (i + 1 < k) z[i + 1] = m * Math.sin(6.283185307 * v); }
    let all = true; for (let i = 0; i < k && all; i++) { let x = 0; for (let j = 0; j <= i; j++) x += L[i][j] * z[j]; if (x >= th[i]) all = false; } if (all) ok++; }
  return ok / n; }
function pearson(a, b) { const n = a.length; if (n < 3) return null; const ma = a.reduce((x, y) => x + y, 0) / n, mb = b.reduce((x, y) => x + y, 0) / n; let sab = 0, sa = 0, sb = 0;
  for (let i = 0; i < n; i++) { sab += (a[i] - ma) * (b[i] - mb); sa += (a[i] - ma) ** 2; sb += (b[i] - mb) ** 2; } return sa && sb ? sab / Math.sqrt(sa * sb) : null; }
function rhoPar(x, y) {   // correlación entre los números de dos selecciones (de sus partidos compartidos, encogida hacia lo típico)
  const mismo = x.j === y.j && x.eq === y.eq, comp = COMB[x.sk] || [x.sk], comp2 = COMB[y.sk] || [y.sk], solapa = comp.some(k => comp2.includes(k));
  let prior = 0, tipo = "otro";
  if (String(x.gid) !== String(y.gid)) return { r: 0, n: 0, tipo: "otro" };
  if (mismo) { prior = x.sk === y.sk ? 0.95 : solapa ? 0.7 : 0.25; tipo = "mismo"; }
  else if (x.eq === y.eq) { prior = -0.05; tipo = "equipo"; } else { prior = 0.08; tipo = "rivales"; }
  const A = logDe(x.gid, x.j, x.eq) || [], B = logDe(y.gid, y.j, y.eq) || [];
  const mb = new Map(B.map(f => [f[0] + f[1], f])), pa = [], pb = [];
  for (const f of A) { const key = tipo === "rivales" ? f[0] + x.eq : f[0] + f[1]; const g = mismo ? f : mb.get(key); if (g && (mismo || tipo === "equipo" || f[1] === y.eq)) { pa.push(vLog(f, x.sk)); pb.push(vLog(g, y.sk)); } }
  const re = pearson(pa, pb), n = pa.length, k = 8, r = re === null ? prior : (n * re + k * prior) / (n + k);
  return { r: Math.max(-0.9, Math.min(0.95, r)), n, tipo }; }
let cbOdds = "", cbSim = null;
function pLeg(l) {   // probabilidad de cada selección: la del modelo si la hay; si no, su histórico de la temporada
  if (rk() >= 2) { const x = findPl(l.gid + "|" + l.j), si = STATS_BASE.findIndex(z => z[0] === l.sk); if (x.r && hasProj(x.r) && si >= 0 && x.r[4][si] !== undefined) { const pp = probs(x.r[4][si], Number(l.linea), si); return { p: l.lado === "MÁS" ? pp.over : pp.under, src: "modelo" }; } }
  if (typeof l.p === "number" && rk() >= 2) return { p: l.p, src: "modelo" };
  const fs_ = logDe(l.gid, l.j, l.eq); if (!fs_ || !fs_.length) return null;
  const L = Number(l.linea), h = fs_.filter(f => l.lado === "MÁS" ? vLog(f, l.sk) > L : vLog(f, l.sk) < L).length;
  return { p: (h + 1) / (fs_.length + 2), src: "histórico (" + h + "/" + fs_.length + ")" }; }
function comboHTML() {
  const legs = slip.filter(l => l.t !== "libre" && l.gid), libres = slip.length - legs.length;
  let h = '<div class="nx-sec"><h3>Combinada con el modelo</h3><small>la probabilidad real de que salgan todas juntas</small></div>';
  if (legs.length < 2) return h + '<div class="nx-hello"><p>Añade al boleto al menos 2 selecciones NBA (desde <button class="nx-link" type="button" data-nxv="picks">Picks</button>, <button class="nx-link" type="button" data-nxv="jugadores">Jugadores</button> o la ficha de un partido) y aquí verás:</p><ul class="nx-claves"><li>La probabilidad de que salgan todas, teniendo en cuenta si dependen unas de otras.</li><li>Desde qué cuota total es rentable.</li><li>Qué selecciones se ayudan y cuáles se estorban.</li></ul></div>';
  const C = comboCalc(legs);
  if (C.cargando) return h + '<p class="nx-mu">Cargando los partidos de cada jugador…</p>';
  if (C.sinDatos) return h + '<p class="nx-msg">Hay selecciones sin datos de esta temporada: quítalas para calcular la combinada.</p>' + comboLegs(legs, C.P);
  const { P, ps, k, rel, pc, ind } = C;
  const prod = slip.every(l => parseFloat(String(l.o || "").replace(",", ".")) > 1) ? slip.reduce((a, l) => a * parseFloat(String(l.o).replace(",", ".")), 1) : null;
  const od = parseFloat(String(cbOdds || "").replace(",", ".")) || prod, ev = od > 1 ? pc * od - 1 : null;
  h += '<div class="nx-cb"><div class="nx-cb-main">' + ringBig(pc, "Probabilidad de la combinada") + '<div class="tx"><span>Salen las ' + k + "</span><strong>" + (pc * 100).toFixed(1) + " %</strong><small>Si fueran independientes: " + (ind * 100).toFixed(1) + " %" +
    (Math.abs(pc - ind) >= 0.005 ? (pc > ind ? ' · <b class="pos">se ayudan entre sí</b>' : ' · <b class="neg">se estorban entre sí</b>') : "") + "</small></div></div>" +
    '<div class="nx-cb-odds"><div><small>Rentable desde</small><b>@' + (1.05 / Math.max(pc, .001)).toFixed(2) + '</b></div><div><small>Cuota justa</small><b>' + (1 / Math.max(pc, .001)).toFixed(2) + '</b></div><div><label for="nxCbOdds"><small>Cuota de tu casa</small></label><input id="nxCbOdds" type="text" inputmode="decimal" placeholder="' + (prod ? prod.toFixed(2) : "ej. 4.50") + '" value="' + esc(cbOdds) + '"></div>' +
    '<div><small>Valor</small><b class="' + (ev === null ? "" : ev > 0 ? "pos" : "neg") + '">' + (ev === null ? "—" : (ev > 0 ? "+" : "") + (ev * 100).toFixed(1) + " %") + "</b></div></div></div>";
  if (rel.length) h += '<div class="nx-sec" style="margin-top:16px"><h3>Cómo se relacionan</h3><small>de sus partidos de esta temporada</small></div><ul class="nx-pa-cc">' + rel.sort((a, b) => Math.abs(b[2]) - Math.abs(a[2])).map(([i, j, e, q_]) => { const A = legs[i], B = legs[j], nom = l => esc(l.j.split(" ").slice(-1)[0] + " " + (l.lado === "MÁS" ? "más" : "menos") + " " + statTxt(l.st).toLowerCase());
    const por = q_.tipo === "mismo" ? "son números del mismo jugador" : q_.tipo === "equipo" ? "son compañeros y se reparten balones y tiros" : "un partido de más ritmo les sube a los dos";
    return '<li class="' + (e > 0 ? "g" : "r") + '">' + nom(A) + " y " + nom(B) + (e > 0 ? " suelen salir juntas" : " se estorban") + ": " + por + (q_.n >= 5 ? " (" + q_.n + " partidos compartidos)" : "") + ".</li>"; }).join("") + "</ul>";
  const warn = []; if (libres) warn.push(libres + " selección" + (libres > 1 ? "es" : "") + " de otros deportes no entra" + (libres > 1 ? "n" : "") + " en el cálculo.");
  ps.forEach((x, i) => { if (x < 0.5) warn.push(legs[i].j + ": " + Math.round(x * 100) + " % — es más probable que falle que que salga."); });
  if (k >= 4 && pc < 0.15) warn.push("Con " + k + " selecciones la probabilidad baja mucho: piensa en quitar la más floja.");
  h += warn.map(w => '<p class="nx-warn">' + esc(w) + "</p>").join("");
  h += comboLegs(legs, P);
  h += '<div class="nx-acts" style="margin-top:12px"><button class="nx-btn gold" type="button" data-nxpub="1">Publicar</button><button class="nx-btn" type="button" data-nxcombi="1">Apuntar en mi bank</button><button class="nx-btn ghost" type="button" data-nxfoto="slip">' + IC("camera", "sm") + " Exportar foto</button></div>";
  return h + '<p class="nx-fine">' + (rk() >= 2 ? "Probabilidad de cada selección: la del modelo para esta noche." : "Probabilidad de cada selección: su histórico de la temporada. Con tu cuenta se usa la del modelo para esta noche.") + " La relación entre selecciones sale de sus partidos de esta temporada (simulación de 60.000 noches). No garantiza ganancias.</p>"; }
function comboCalc(legs) {   // probabilidad conjunta con correlaciones (se guarda para no recalcular)
  const gids = [...new Set(legs.map(l => String(l.gid)))], falta = gids.filter(g => !LOGS[g]);
  if (falta.length) { Promise.all(falta.map(loadLog)).then(() => { if (APP.tab === "nba") renderKeep(); }); return { cargando: true }; }
  const P = legs.map(pLeg); if (P.some(x => !x)) return { sinDatos: true, P };
  const ps = P.map(x => x.p), k = legs.length, R = [...Array(k)].map(() => Array(k).fill(0)), rel = [];
  for (let i = 0; i < k; i++) { R[i][i] = 1; for (let j = i + 1; j < k; j++) { const q_ = rhoPar(legs[i], legs[j]), sg = (legs[i].lado === "MÁS" ? -1 : 1) * (legs[j].lado === "MÁS" ? -1 : 1), e = q_.r * sg; R[i][j] = R[j][i] = e; if (Math.abs(e) >= 0.15) rel.push([i, j, e, q_]); } }
  const firma = JSON.stringify([ps.map(x => x.toFixed(4)), R]);
  if (!cbSim || cbSim.f !== firma) cbSim = { f: firma, p: simComb(ps, R, 60000) };
  return { P, ps, k, rel, R, pc: cbSim.p, ind: ps.reduce((a, b) => a * b, 1) }; }
function comboLegs(legs, P) {
  return '<ul class="nx-legs nx-cb-legs">' + legs.map((l, i) => { const p = gameOf(l.gid), t = p ? p[l.eq] : null, ix = slip.indexOf(l);
    return '<li class="nx-leg" style="--c1:' + esc(t ? t.c1 : "#334155") + '"><div class="nx-av" aria-hidden="true">' + avJ(l.j) + '</div><div class="t"><b>' + esc(l.j) + "</b> · " + ladoTxt(l.lado).toLowerCase() + " de " + l.linea + " " + esc(statTxt(l.st)) +
      "<small>" + esc(p ? p.visitante + " @ " + p.local : "") + (P[i] ? ' · <b style="color:' + pcol(P[i].p) + '">' + Math.round(P[i].p * 100) + " %</b> " + esc(P[i].src) : " · sin datos") + '</small></div><button type="button" class="nx-x" data-nxrm="' + ix + '" aria-label="Quitar">✕</button></li>'; }).join("") + "</ul>"; }

/* ---------- Noticias (para todos) ---------- */
let NOT = null, notCargando = false, notTab = "hoy";
async function loadNoticias(force) {
  if ((NOT && !force) || notCargando) return; notCargando = true;
  try { const F = await fs(), d = await F.getDoc(F.doc(APP.fbDb, "noticias", "actual")); NOT = d.exists() ? JSON.parse(d.data().data) : {}; }
  catch (e) { console.error(e); NOT = { error: true }; }
  notCargando = false; if (APP.tab === "nba" && view === "noticias") renderApp(); else if (APP.tab === "hub") renderHub(); }
const eqChip = t => { const c = (games().find(p => p[t]) || {})[t]; return '<span class="nx-eqc" style="--c1:' + esc(c?.c1 || "#5b6476") + '">' + esc(t) + "</span>"; };
const haceIso = f => { if (!f) return ""; const m = Math.round((Date.now() - new Date(f + (f.length <= 16 ? "Z" : "")).getTime()) / 6e4); return m < 60 ? "hace " + Math.max(m, 1) + " min" : m < 1440 ? "hace " + Math.round(m / 60) + " h" : "hace " + Math.round(m / 1440) + " d"; };
const NEWS_CAT = [["Lesión", "shield", /injur|out for|sidelined|surgery|sprain|strain|ankle|knee|hamstring|questionable|ruled out|return|day-to-day/i], ["Traspaso", "arrow", /trade|traded|deal|sign|signs|signed|waive|release|free agen|contract|extension/i],
  ["Récord", "trophy", /record|career-high|career high|triple-double|milestone|all-time|historic|franchise/i], ["Partido", "bolt", /beat|beats|win|wins|loss|lose|rout|rally|overtime|score|points/i]];
const COLOR_EQ = { ATL: "#e03a3e", BOS: "#007a33", BKN: "#555", CHA: "#1d1160", CHI: "#ce1141", CLE: "#860038", DAL: "#00538c", DEN: "#0e2240", DET: "#c8102e", GSW: "#1d428a", HOU: "#ce1141", IND: "#002d62", LAC: "#c8102e", LAL: "#552583", MEM: "#5d76a9",
  MIA: "#98002e", MIL: "#00471b", MIN: "#0c2340", NOP: "#0c2340", NYK: "#f58426", OKC: "#007ac1", ORL: "#0077c0", PHI: "#006bb6", PHX: "#e56020", POR: "#e03a3e", SAC: "#5a2d81", SAS: "#c4ced4", TOR: "#ce1141", UTA: "#002b5c", WAS: "#002b5c" };
function eqDeTexto(t) { const x = String(t || "").toLowerCase();
  for (const [k, n] of Object.entries(NOMBRE)) { const apodo = n.split(" ").slice(-1)[0].toLowerCase(); if (new RegExp("\\b" + (apodo === "76ers" ? "76ers|sixers" : apodo === "blazers" ? "blazers|trail blazers" : apodo) + "\\b").test(x)) return k; }
  return ""; }
const NOT_TABS = [["hoy", "shield", "Bajas de hoy"], ["anoche", "check", "Anoche"], ["rachas", "flame", "Rachas"], ["titulares", "news", "Titulares"]];
function noticiasHTML() {
  if (!NOT) { loadNoticias(); return '<p class="nx-mu">Cargando noticias…</p>'; }
  if (NOT.error) return '<div class="nx-hello"><h3>Noticias</h3><p>No se pudieron cargar las noticias. ¿Están puestas las reglas nuevas de Firebase?</p></div>';
  if (!NOT.fecha) return '<div class="nx-hello"><h3>Noticias</h3><p>Las noticias se generan cada mañana y antes de los partidos. Aún no hay ninguna.</p></div>';
  let h = '<div class="nx-sec"><h3>Noticias NBA</h3><small>actualizado ' + esc(haceIso(NOT.actualizado)) + "</small></div>";
  h += '<nav class="nx-subtabs" role="tablist" aria-label="Secciones de noticias">' + NOT_TABS.map(([k, i, t]) => '<button type="button" role="tab" data-nxnt="' + k + '" aria-selected="' + (notTab === k) + '">' + IC(i) + "<span>" + t + "</span></button>").join("") + "</nav>";
  if (notTab === "hoy") {
    const B = NOT.bajas || [], V = NOT.vuelven || [];
    if (V.length) h += '<div class="nx-news-ok">' + IC("check") + "<div><b>Vuelven esta noche</b><span>" + V.map(v => esc(v.j) + " (" + esc(v.eq) + ")").join(" · ") + "</span></div></div>";
    if (!B.length) h += '<p class="nx-mu">Ninguna baja en los equipos que juegan hoy.</p>';
    else { const eqs = [...new Set(B.map(b => b.eq))];
      h += '<div class="nx-news-grid">' + eqs.map(t => '<div class="nx-news-eq"><div class="hd">' + eqChip(t) + "<b>" + esc(NOMBRE[t] || t) + '</b></div><ul>' + B.filter(b => b.eq === t).slice(0, 8).map(b =>
        '<li><span class="nx-est ' + (b.baja ? "out" : "dud") + '">' + esc(b.st) + "</span><b>" + esc(b.j) + "</b><small>" + [b.z, b.min ? b.min + " min/partido" : "", b.vuelta ? "vuelta prevista " + esc(fechaCorta(b.vuelta)) : ""].filter(Boolean).map(esc).join(" · ") + "</small></li>").join("") + "</ul></div>").join("") + "</div>"; }
    h += '<p class="nx-fine">Parte de lesiones de ESPN. Se actualiza por la mañana, a las 18:30, a las 23:15 y a las 00:40 (hora de España).</p>';
  } else if (notTab === "anoche") {
    const A = NOT.anoche || {}, M = NOT.modelo;
    if (M) h += '<div class="nx-news-ok">' + IC("target") + "<div><b>El modelo anoche</b><span>Top 3: " + M.t3g + " de " + M.t3n + " · todos los picks: " + M.g + " de " + M.n + '</span></div><button type="button" class="nx-link" data-nxv="resultados">Ver por qué falló cada uno</button></div>';
    if (!(A.partidos || []).length) h += '<p class="nx-mu">Anoche no hubo partidos.</p>';
    else { h += '<div class="nx-sec"><h3>Resultados</h3><small>' + esc(fechaLarga(A.fecha)) + '</small></div><div class="nx-scores">' + A.partidos.map(p => { const gl = p.pl > p.pv;
      return '<div class="nx-score"><div class="' + (gl ? "" : "w") + '">' + eqChip(p.v) + "<b>" + p.pv + '</b></div><div class="' + (gl ? "w" : "") + '">' + eqChip(p.l) + "<b>" + p.pl + "</b></div><small>" + esc(p.top) + "</small></div>"; }).join("") + "</div>";
      if ((A.destacados || []).length) h += '<div class="nx-sec" style="margin-top:18px"><h3>Lo mejor de la noche</h3></div><ul class="nx-news-list">' + A.destacados.map(d => "<li>" + eqChip(d.eq) + "<b>" + esc(d.j) + "</b> <span>" + esc(d.txt) + "</span></li>").join("") + "</ul>"; }
  } else if (notTab === "rachas") {
    const R = NOT.rachas || [];
    if (!R.length) h += '<p class="nx-mu">No hay rachas destacadas ahora mismo.</p>';
    else h += '<ul class="nx-news-list">' + R.map(r => "<li>" + eqChip(r.eq) + (r.j ? "<b>" + esc(r.j) + "</b> " : "<b>" + esc(NOMBRE[r.eq] || r.eq) + "</b> ") + "<span>" + esc(r.txt) + "</span>" + (r.hoy ? '<em class="nx-hoy">juega hoy</em>' : "") + "</li>").join("") + "</ul>";
  } else {
    const T = NOT.titulares || [];
    if (!T.length) h += '<p class="nx-mu">No hay titulares ahora mismo.</p>';
    else h += '<div class="nx-heads">' + T.map((t, i) => { const eq = eqDeTexto(t.t), c = NEWS_CAT.find(x => x[2].test(t.t)) || ["Noticia", "news"], T_ = (GM.find(g => g[eq]) || {})[eq] || {};
      return '<a class="nx-head' + (i === 0 ? " big" : "") + '" href="' + esc(t.url) + '" target="_blank" rel="noopener noreferrer" style="--c1:' + esc(T_.c1 || COLOR_EQ[eq] || "#ff7a1a") + '">' +
        '<div class="top"><span class="cat">' + IC(c[1], "sm") + esc(c[0]) + "</span>" + (eq ? '<span class="eq">' + esc(NOMBRE[eq] || eq) + "</span>" : "") + "</div><b>" + esc(t.t) + '</b><small><span class="src">' + esc(t.src) + "</span> · " + esc(haceIso(t.f)) + " · leer en ESPN</small></a>"; }).join("") +
      '</div><p class="nx-fine">Titulares en inglés con enlace a la noticia original.</p>';
  }
  return h; }

/* ---------- En directo: cómo van los picks mientras se juega ---------- */
const ESPN = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba";
const AB_ESPN = { GS: "GSW", NY: "NYK", SA: "SAS", NO: "NOP", UTAH: "UTA", WSH: "WAS", PHO: "PHX", BRK: "BKN", CHO: "CHA" };
let LIVE = {}, liveAt = 0, liveErr = false, liveTimer = null, liveSrc = "mios";
const normN = n => String(n || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z]/g, "");
async function liveGame(gid) {
  const r = await fetch(ESPN + "/summary?event=" + encodeURIComponent(gid), { cache: "no-store" }); if (!r.ok) throw new Error(r.status);
  const js = await r.json(), comp = js.header?.competitions?.[0] || {}, stt = comp.status?.type || {};
  const g = { estado: stt.state || "pre", txt: stt.shortDetail || stt.detail || "", eq: {}, js: {}, box: [] };
  for (const c of comp.competitors || []) g.eq[AB_ESPN[c.team?.abbreviation] || c.team?.abbreviation] = c.score ?? "";
  for (const t of js.boxscore?.players || []) for (const b of t.statistics || []) { const eqb = AB_ESPN[t.team?.abbreviation] || t.team?.abbreviation;
    const lab = (b.labels || b.names || []).map(x => String(x).toUpperCase()), ix = k => lab.indexOf(k);
    for (const a of b.athletes || []) { const st = a.stats || []; if (!st.length) continue;
      const n = (k, sec) => { const i = ix(k); if (i < 0) return 0; const v = String(st[i] ?? "0"); return parseFloat(sec ? v.split("-")[0] : v) || 0; };
      const o = { min: n("MIN"), pts: n("PTS"), reb: n("REB"), ast: n("AST"), fg3m: n("3PT", 1), stl: n("STL"), blk: n("BLK"), pf: n("PF") };
      g.js[normN(a.athlete?.displayName)] = o; if (a.athlete?.id) g.js["id" + a.athlete.id] = o; g.box.push({ n: a.athlete?.displayName || "", t: eqb, ...o }); } }
  return g; }
const STV = { pts: o => o.pts, reb: o => o.reb, ast: o => o.ast, fg3m: o => o.fg3m, pra: o => o.pts + o.reb + o.ast, pr: o => o.pts + o.reb, pa: o => o.pts + o.ast, ra: o => o.reb + o.ast, stl: o => o.stl, blk: o => o.blk, stk: o => o.stl + o.blk };
function liveLegs() {   // selecciones NBA a seguir según la fuente elegida
  const f = fecha(), out = [];
  if (liveSrc === "mios" || liveSrc === "sigo") {
    for (const d of POSTS || []) { const P = d.data; if (P.fecha !== f) continue;
      if (liveSrc === "mios" ? !(user && P.uid === user.uid) : !sigo(P.uid)) continue;
      for (const l of P.legs || []) if (l.t !== "libre" && l.gid) out.push({ gid: l.gid, j: l.j, sk: l.sk, st: l.st, lado: l.lado, linea: l.linea, quien: liveSrc === "sigo" ? nomDe(P.uid, P.nombre) : "" }); }
    for (const l of liveSrc === "mios" ? slip : []) if (l.t !== "libre" && l.gid && !out.some(x => x.gid === l.gid && x.j === l.j && x.sk === l.sk)) out.push({ gid: l.gid, j: l.j, sk: l.sk, st: l.st, lado: l.lado, linea: l.linea, quien: "boleto" });
  } else { const src = MVP ? Object.entries(MVP.partidos || {}).flatMap(([gid, ks]) => ks.map(k => ({ ...k, partido: k.partido || gid }))) : (T3?.top3 || []);
    for (const k of src) out.push({ gid: k.partido, pid: k.pid, j: k.jugador, sk: k.statk, st: k.stat, lado: k.lado, linea: k.linea, quien: "" }); }
  return out; }
async function refreshLive() {
  const ids = [...new Set(liveLegs().map(l => String(l.gid)).concat(games().map(p => String(p.id))))].filter(Boolean);
  if (!ids.length) return;
  const res = await Promise.allSettled(ids.map(liveGame));
  let ok = 0; res.forEach((r, i) => { if (r.status === "fulfilled") { LIVE[ids[i]] = r.value; ok++; } });
  liveErr = !ok; liveAt = Date.now();
  avisosLive();
  if (APP.tab === "nba" && (["directo", "hoy", "partido"].includes(view) || slipOpen)) renderKeep(); else if (APP.tab === "hub") renderHub();
  clearTimeout(liveTimer);
  const vivos = Object.values(LIVE).some(g => g.estado === "in") || Object.values(LIVE).some(g => g.estado === "pre");
  if (vivos && ((APP.tab === "nba" && (["directo", "hoy", "partido"].includes(view) || slip.some(l => l.gid))) || APP.tab === "hub")) liveTimer = setTimeout(() => { if (!document.hidden) refreshLive(); else liveTimer = setTimeout(refreshLive, 30e3); }, 30e3); }
const enJuego = gid => { const g = LIVE[String(gid)], p = gameOf(gid); return (g && (g.estado === "in" || g.estado === "post")) || (p && empezado(p)); };
function evalLive(l) {   // cómo va una selección NBA ahora mismo
  const g = LIVE[String(l.gid)] || {}, o = g.js ? (l.pid && g.js["id" + l.pid]) || g.js[normN(l.j)] : null, f = STV[l.sk];
  const v = o && f ? f(o) : null, ln = Number(l.linea), mas = l.lado === "MÁS";
  let est = "pend", txt = g.estado === "in" ? "en juego" : g.estado === "post" ? "final" : "";
  if (v !== null) { if (mas && v > ln) { est = "ok"; txt = "cumplido"; } else if (!mas && v > ln) { est = "ko"; txt = "pasado"; }
    else if (g.estado === "post") { est = mas ? "ko" : "ok"; txt = mas ? "fallado" : "cumplido"; } }
  else if (g.estado === "post") { est = "nulo"; txt = "no jugó"; }
  return { g, o, v, ln, mas, est, txt, pc: v === null ? 0 : Math.min(100, v / Math.max(ln, .5) * 100) }; }
const LVPREV = {};
function avisosLive() {   // aviso (en la app) cuando una selección tuya entra o se cae
  const mias = slip.filter(l => l.t !== "libre" && l.gid).map(l => ({ ...l, quien: "boleto" }))
    .concat((POSTS || []).filter(d => user && d.data.uid === user.uid && d.data.fecha === fecha()).flatMap(d => (d.data.legs || []).filter(l => l.t !== "libre" && l.gid)));
  for (const l of mias) { const k = l.gid + "|" + l.j + "|" + l.sk + "|" + l.lado + "|" + l.linea, e = evalLive(l).est;
    if (LVPREV[k] && LVPREV[k] !== e && (e === "ok" || e === "ko"))
      toast((e === "ok" ? "Entra: " : "Se cae: ") + "<b>" + esc(l.j) + "</b> " + (l.lado === "MÁS" ? "más" : "menos") + " de " + esc(String(l.linea)) + " " + esc(statTxt(l.st)));
    LVPREV[k] = e; } }
function directoHTML() {
  if (!liveAt) { refreshLive(); }
  let h = '<div class="nx-sec"><h3>En directo</h3><small>' + (liveAt ? "actualizado " + new Date(liveAt).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) + " · se refresca solo cada 30 s" : "conectando con el marcador…") + "</small></div>";
  const gs = games();
  if (gs.length) h += '<div class="nx-scores live">' + gs.map(p => { const g = LIVE[String(p.id)] || {}, v = g.eq?.[p.visitante], l = g.eq?.[p.local];
    return '<div class="nx-score ' + (g.estado || "") + '"><div>' + eqChip(p.visitante) + "<b>" + (g.estado && g.estado !== "pre" ? esc(v) : "") + "</b></div><div>" + eqChip(p.local) + "<b>" + (g.estado && g.estado !== "pre" ? esc(l) : "") + "</b></div><small>" + (g.estado === "in" ? '<i class="nx-dot"></i>' : "") + esc(g.estado === "pre" || !g.estado ? horaEs(p.hora) : g.txt) + "</small></div>"; }).join("") + "</div>";
  if (liveErr) h += '<p class="nx-msg">No se pudo conectar con el marcador en directo. Se reintentará solo.</p>';
  const srcs = [["mios", "Mis picks"], ["sigo", "Gente que sigo"], ["modelo", "Picks del modelo"]];
  h += '<div class="nx-chips" role="group" aria-label="Qué picks seguir" style="margin-top:16px">' + srcs.map(([k, t]) => '<button type="button" data-nxlive="' + k + '" aria-pressed="' + (liveSrc === k) + '">' + t + "</button>").join("") + "</div>";
  if (liveSrc === "modelo" && rk() < 1) return h + lockHTML("Sigue en directo los picks del modelo con Premium", "premium", "El Top 3 en Premium y todos los picks en MVP, actualizándose solos durante el partido.");
  if (!user && liveSrc !== "modelo") return h + '<p class="nx-mu">Entra con Google para seguir en directo tus picks y los de la gente que sigues.</p>';
  const legs = liveLegs();
  if (!legs.length) return h + '<p class="nx-mu">' + (liveSrc === "mios" ? "No tienes picks NBA publicados hoy ni en tu boleto. Publica alguno desde Picks o Jugadores." : liveSrc === "sigo" ? "La gente que sigues aún no ha publicado picks NBA hoy." : "Los picks del modelo salen cada tarde.") + "</p>";
  let g_ = 0, p_ = 0;
  const filas = legs.map(l => { const g = LIVE[String(l.gid)] || {}, o = g.js ? (l.pid && g.js["id" + l.pid]) || g.js[normN(l.j)] : null, f = STV[l.sk];
    const v = o && f ? f(o) : null, ln = Number(l.linea), mas = l.lado === "MÁS";
    let est = "pend", txt = g.estado === "in" ? "en juego" : g.estado === "post" ? "final" : "aún no empieza";
    if (v !== null) { if (mas && v > ln) { est = "ok"; txt = "cumplido"; } else if (!mas && v > ln) { est = "ko"; txt = "pasado"; }
      else if (g.estado === "post") { est = mas ? "ko" : "ok"; txt = mas ? "fallado" : "cumplido"; } }
    else if (g.estado === "post") { est = "nulo"; txt = "no jugó"; }
    if (est === "ok") g_++; else if (est === "ko") p_++;
    const pc = v === null ? 0 : Math.min(100, v / Math.max(ln, .5) * 100);
    return '<li class="nx-lv-' + est + '"><div class="t"><b>' + esc(l.j) + "</b><small>" + (mas ? "más" : "menos") + " de " + ln + " " + esc(statTxt(l.st)) + (l.quien ? " · " + esc(l.quien) : "") + '</small></div><div class="v"><b>' + (v === null ? "—" : v) + "</b><small>" + (o ? o.min + " min" + (o.pf >= 4 ? " · " + o.pf + " faltas" : "") : "") + '</small></div><div class="bar" aria-hidden="true"><u style="width:' + pc + '%"></u><i style="left:' + Math.min(100, 100 * ln / Math.max(ln, v || 0, .5)) + '%"></i></div><em>' + txt + "</em></li>"; }).join("");
  h += '<div class="nx-lv-sum"><span class="ok">' + g_ + " cumplidos</span><span class=\"ko\">" + p_ + " fallados</span><span>" + (legs.length - g_ - p_) + " por decidir</span></div><ul class=\"nx-live\">" + filas + "</ul>";
  return h + '<p class="nx-fine">Marcador en directo de ESPN. "Pasado" en un pick a menos significa que ya ha superado la línea.</p>'; }

/* ---------- Inicio: lo de hoy de un vistazo, sin scroll ---------- */
const hubEl = $("hubApp");
const DSEM = ["L", "M", "X", "J", "V", "S", "D"];
function calMini() {
  if (!APP.mes) return "";
  const m = APP.mes(), [y, mo] = m.ym.split("-").map(Number), n = new Date(y, mo, 0).getDate(), off = (new Date(y, mo - 1, 1).getDay() + 6) % 7;
  let g = DSEM.map(d => "<i>" + d + "</i>").join("") + "<span></span>".repeat(off);
  for (let d = 1; d <= n; d++) { const k = m.ym + "-" + String(d).padStart(2, "0"), x = m.by[k];
    const c = !x ? "" : x.closed < x.n && !x.closed ? "o" : x.net > 0 ? "w" : x.net < 0 ? "l" : "e";
    g += '<span class="' + c + (k === m.hoy ? " hoy" : "") + '" title="' + (x ? d + ": " + x.n + " apuesta" + (x.n > 1 ? "s" : "") + (x.closed ? " · " + m.txt(x.net) : " · pendiente") : "") + '">' + d + "</span>"; }
  return '<div class="hb-cal" aria-label="Calendario de ' + MESES[mo - 1] + '">' + g + "</div>" +
    '<div class="hb-calf"><span>' + MESES[mo - 1].replace(/^./, c => c.toUpperCase()) + ": <b class=\"" + (m.tot > 0 ? "pos" : m.tot < 0 ? "neg" : "") + '">' + m.txt(m.tot) + "</b></span><span>" + m.nb + " apuestas" + (m.abiertas ? " · " + m.abiertas + " abiertas" : "") + "</span></div>";
}
/* Aviso de cuántos días le quedan del plan regalado con un código */
function diasPlan() {
  if (!user || !grant || isAdm()) return null; const gp = grantVigente(grant), f = grantFin(grant);
  if (!gp || !f || role !== gp) return null;
  const ult = new Date(f.getTime() - 1), d = Math.max(1, Math.ceil((f.getTime() - Date.now()) / 864e5));
  return { plan: gp, d, ult }; }
function avisoPlanHTML(donde) {
  const x = diasPlan(); if (!x) return "";
  const k = "rt-aviso-" + user.uid + "-" + fecha();
  if (x.d > 7 && donde !== "cfg") { try { if (localStorage.getItem(k)) return ""; } catch (e) {} }
  const fin = x.ult.toLocaleDateString("es-ES", { day: "numeric", month: "long" }), pn = planName(x.plan);
  const txt = x.d <= 1 ? "<b>Hoy es tu último día de " + pn + ".</b> Mañana pasas a Gratis."
    : x.d <= 7 ? "<b>Te quedan " + x.d + " días de " + pn + "</b> (hasta el " + fin + " incluido). Después pasas a Gratis."
    : "<b>" + (grant?.codigo === "PRUEBA7" ? "Prueba de " + pn : pn + " gratis con tu código") + ":</b> te quedan " + x.d + " días (hasta el " + fin + " incluido).";
  return '<div class="nx-aviso' + (x.d <= 7 ? " urg" : "") + '" role="status"><span class="t">' + txt + (x.d <= 7 ? " Tus picks guardados, tu perfil y tu bank se quedan." : "") + "</span>" +
    '<button type="button" class="nx-btn ' + (x.d <= 7 ? "gold" : "ghost") + ' sm" data-nxv="planes">Ver planes</button>' +
    (x.d > 7 && donde !== "cfg" ? '<button type="button" class="nx-x" data-nxaviso="' + k + '" aria-label="Ocultar aviso hasta mañana">✕</button>' : "") + "</div>"; }
function anocheHTML() {   // cómo le fue a Millie la última jornada: Top 3 del modelo y Millie Match
  const d = HIST?.ultimos?.[0], mm = MHIST?.ultimos || [], fm = mm.length ? mm[mm.length - 1].fecha : "", mmd = mm.filter(x => x.fecha === fm);
  if (!d && !mmd.length) return "";
  const ic = r => r === "G" ? '<b class="pos">✓</b>' : r === "P" ? '<b class="neg">✗</b>' : "<b>–</b>";
  let h = '<section class="hb-card hb-anoche"><div class="hb-h"><h3>Anoche</h3><small>' + esc(fechaLarga(d?.fecha || fm)) + "</small></div>";
  if (d) { const t3 = d.picks.filter(e => e.t);
    h += '<p class="hb-mm-k">Top 3 del modelo: <span class="' + (d.top3.g * 2 >= d.top3.n ? "pos" : "neg") + '">' + d.top3.g + " de " + d.top3.n + "</span></p>" +
      '<ul class="hb-an">' + t3.map(e => "<li>" + ic(e.r) + "<span>" + esc(e.j) + " " + (e.l === "MÁS" ? "más" : "menos") + " de " + e.ln + " " + esc(statTxt(e.s)) + "</span><small>" + (e.v === null || e.v === undefined ? "no jugó" : "hizo " + esc(e.v)) + "</small></li>").join("") + "</ul>"; }
  if (mmd.length) h += '<p class="hb-mm-k" style="margin-top:10px">Millie Match: <span class="' + (mmd.filter(x => x.ok).length * 2 >= mmd.length ? "pos" : "neg") + '">' + mmd.filter(x => x.ok).length + " de " + mmd.length + " ganadores</span></p>";
  return h + '<div class="hb-foot"><button type="button" class="nx-link" data-nxv="resultados">Ver resultados</button></div></section>'; }
function hubHTML() {
  const r = rk(), gs = games(), f = fecha(), S = APP.S || {};
  const rr = user ? rkUser(user.uid) : null, lv = nivel(rr?.pts || 0);
  const nom = user ? (PERFIL?.nombre || user.displayName || "").split(" ")[0] : "";
  const hora = new Date().getHours(), saludo = hora < 6 ? "Buenas noches" : hora < 14 ? "Buenos días" : hora < 21 ? "Buenas tardes" : "Buenas noches";
  let h = '<div class="hb">';
  h += '<header class="hb-top"><div class="hb-hi"><h2>' + (user ? saludo + ", " + esc(nom) : "Picks de la NBA, cada noche") + "</h2><p>" + (f ? esc(fechaLarga(f)) + (gs.length ? ", " + gs.length + (gs.length === 1 ? " partido" : " partidos") : "") : "") + "</p></div>" +
    (user ? (planName(role) ? '<span class="nx-plan ' + role + '">' + planName(role) + "</span>" : "") : '<button type="button" class="nx-btn" data-nxlogin="1">Entrar con Google</button>') + "</header>";
  h += avisoPlanHTML("hub") + pruebaHTML() + gordoMini() + jnHTML("hub"); if (user && META) loadGordo();
  if (!user) h += '<p class="hb-note">Con tu cuenta de Google entras a todo: tus picks, los de Millie, la comunidad y tu bank, en cualquier dispositivo.</p>';
  h += '<div class="hb-grid">';
  /* Esta noche */
  h += '<section class="hb-card hb-games"><div class="hb-h"><h3>Partidos de esta noche</h3></div>';
  if (!gs.length) h += '<p class="nx-mu">Los partidos de esta noche aparecen cada tarde.</p>';
  else h += "<ul>" + gs.slice(0, 8).map(p => { const a = p[p.visitante] || {}, b = p[p.local] || {}, pr = AN?.partidos?.[p.id]?.pred;
    return '<li><button type="button" ' + (r >= 2 ? 'data-nxhan="' + esc(p.id) + '"' : 'data-nxv="partidos"') + '><span class="hb-tm" style="--c1:' + esc(a.c1) + '">' + logoHTML(p.visitante, "mini") + esc(p.visitante) + '</span><i>@</i><span class="hb-tm" style="--c1:' + esc(b.c1) + '">' + logoHTML(p.local, "mini") + esc(p.local) + "</span>" +
      "<small>" + (() => { const g = LIVE[String(p.id)]; return g && g.estado !== "pre" ? esc((g.eq?.[p.visitante] ?? "") + "–" + (g.eq?.[p.local] ?? "")) + (g.estado === "post" ? " final" : "") : esc(horaEs(p.hora)); })() + "</small></button></li>"; }).join("") + "</ul>" + (gs.length > 8 ? '<p class="nx-fine">y ' + (gs.length - 8) + " más</p>" : "");
  h += '<div class="hb-foot"><button type="button" class="nx-link" data-nxv="hoy">Todos los partidos</button></div></section>';
  h += mmMini();
  /* Bank: una línea, sin calendario */
  if (S.started) { let mt = null; try { mt = APP.mes(); } catch (e) {}
    h += '<section class="hb-card hb-bank"><div class="hb-h"><h3>Tu bank</h3></div><p class="hb-bank-n"><b>' + esc(eurTxt()) + "</b>" + (mt ? '<span class="' + (mt.tot > 0 ? "pos" : mt.tot < 0 ? "neg" : "") + '">' + esc(mt.txt(mt.tot)) + " este mes</span>" : "") + "</p>" +
      '<div class="hb-foot">' + (r >= 1 ? '<button type="button" class="nx-link" data-nxtab="main">Apuntar apuesta</button>' : "") + '<button type="button" class="nx-link" data-nxtab="cal">Calendario</button></div></section>'; }
  /* Picks */
  const nSeg = ((MVP || T3)?.seguros?.picks || []).concat((MVP || T3)?.seguros?.p75?.picks || []).filter(k => k.estado !== "retirado").length;
  h += '<section class="hb-card"><div class="hb-h"><h3>Picks de Millie</h3>' + (r >= 1 && nSeg ? "<small>y " + nSeg + " del 75 % o más</small>" : "") + "</div>";
  const top = (MVP || T3)?.top3 || [];
  if (r < 1) h += '<p class="nx-mu">Los 3 mejores picks de cada noche, con su % y desde qué cuota son rentables.</p><div class="hb-foot"><button type="button" class="nx-btn gold sm" data-nxlogin="1">Entrar con Google</button></div>';
  else if (!top.length) h += '<p class="nx-mu">' + (loading ? "Cargando…" : "Los picks salen cada tarde.") + "</p>";
  else h += '<ul class="hb-picks">' + top.slice(0, 3).map(k => "<li><b>" + esc(k.jugador) + "</b><span>" + (k.lado === "MÁS" ? "más" : "menos") + " de " + k.linea + " " + esc(statTxt(k.stat)) + "</span><em>" + Math.round(k.prob * 100) + " %</em></li>").join("") + '</ul><div class="hb-foot"><button type="button" class="nx-link" data-nxv="picks">Ver picks</button></div>';
  h += "</section>";
  h += anocheHTML();
  /* Comunidad */
  h += '<section class="hb-card"><div class="hb-h"><h3>Comunidad</h3></div>';
  const ps = (POSTS || []).slice(0, 3);
  if (!user) h += '<p class="nx-mu">Publica tus picks, sigue a otros y sube en el ranking.</p>';
  else if (!ps.length) h += '<p class="nx-mu">' + (POSTS ? "Aún no hay publicaciones hoy. " : "Cargando…") + "</p>";
  else h += '<ul class="hb-posts">' + ps.map(d => { const P = d.data, pf = PERF[P.uid] || {};
    return '<li><button type="button" data-nxuser="' + esc(P.uid) + '">' + uav(nomDe(P.uid, P.nombre), pf.foto || P.foto, "", P.uid) + "<span><b>" + esc(nomDe(P.uid, P.nombre)) + vb(P.uid) + "</b><small>" + esc((P.legs || []).map(legTxt).join(" + ").slice(0, 70)) + "</small></span></button></li>"; }).join("") + "</ul>";
  h += '<div class="hb-foot"><button type="button" class="nx-link" data-nxv="feed">Ir a la comunidad</button><button type="button" class="nx-link" data-nxv="ranking">Ranking</button></div></section>';
  h += "</div>";
  return h + "</div>";
}
const horaEs = h => { const d = new Date(h); return h && !isNaN(d) ? d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Madrid" }) + " h" : ""; };
const eurTxt = () => { try { return APP.mes().eur(APP.mes().bank); } catch (e) { return ""; } };
function renderHub() { if (hubEl) hubEl.innerHTML = hubHTML(); }
function onHub(e) {
  const t = e.target.closest("[data-nxtab],[data-nxhan]");
  if (t) { e.stopImmediatePropagation();
    if (t.dataset.nxtab) APP.showTab(t.dataset.nxtab);
    else { anSel = t.dataset.nxhan; anTab = "resumen"; view = "partido"; openNba(); window.scrollTo(0, 0); }
    return; }
  onClick(e);
}
if (hubEl) hubEl.addEventListener("click", onHub);

const SEL = "[data-nxdona],[data-nxbizact],[data-nxbizno],[data-nxmet],[data-nxsegc],[data-miwreset],[data-nxtemp],[data-nxprueba],[data-nxmvt],[data-nxmmmas],[data-nxgordo],[data-nxjn],[data-nxaviso],[data-nxlad],[data-nxladl],[data-nxladx],[data-nxv],[data-nxi],[data-nxgo],[data-nxback],[data-nxs],[data-nxsub],[data-nxbet],[data-nxwhy],[data-nxcfg],[data-nxopen],[data-nxlogin],[data-nxportal],[data-nxshow],[data-nxleg],[data-nxadd],[data-nxslip],[data-nxrm],[data-nxclear],[data-nxcombi],[data-nxpl],[data-nxps],[data-nxstep],[data-nxpub],[data-nxfeed],[data-nxrk],[data-nxuser],[data-nxfollow],[data-nxcopy],[data-nxbankp],[data-nxdel],[data-nxedit],[data-nxfotox],[data-nxrep],[data-nxrepu],[data-nxshare],[data-nxcopyinv],[data-nxxinv],[data-nxan],[data-nxpst],[data-nxant],[data-nxgrp],[data-nxaneq],[data-nxanmas],[data-nxlogout],[data-nxnt],[data-nxlive],[data-nxfoto],[data-nxverif],[data-nxvolver],[data-nxhan2],[data-nxg],[data-nxgame],[data-nxft],[data-nxpln],[data-nxcbg]";
function onClick(e) {
  const t = e.target.closest(SEL);
  if (!t) return;
  const d = t.dataset;
  if (d.nxg) { NAV.length = 0; const G = GRUPOS.find(x => x[0] === d.nxg); view = ULTSUB[d.nxg] || G[3][0]; msg = ""; renderApp(); return; }
  if (d.nxgame) { if (view !== "partido") navPush(); anSel = d.nxgame; view = "partido"; anEq = ""; anMas = false; if (!FT_OK().includes(anTab)) anTab = "resumen"; renderApp(); appEl.scrollIntoView({ block: "start" }); return; }
  if (d.nxft) { anTab = d.nxft; renderApp(); return; }
  if (d.nxpln) { plN = +d.nxpln; const hb = $("nxHist"), x = findPl(pSel); if (hb && x.r) hb.innerHTML = histHTML(x.p, x.r, pStat); return; }
  if (d.nxcbg) { cbSim = null; renderApp(); return; }
  if (d.nxv === "perfil") { if (user) { NAV.length = 0; loadPerfil(user.uid); } return; }
  if (d.nxv) { NAV.length = 0; view = d.nxv; if (view !== "partidos") sel = -1; msg = ""; if (view === "directo" && Date.now() - liveAt > 20e3) liveAt = 0; if (APP.tab !== "nba") openNba(); else renderApp(); if (view === "feed") loadPosts();
    if (view === "ranking" && user && RK) cargarPerfiles((RK.usuarios || []).slice(0, 50).map(u => u.uid)).then(() => { if (view === "ranking") renderApp(); });
    appEl.scrollIntoView({ block: "start" }); }
  else if (d.nxi !== undefined) { view = "partido"; anSel = games()[+d.nxi]?.id || ""; anTab = "resumen"; renderApp(); appEl.scrollIntoView({ block: "start" }); }
  else if (d.nxgo) { navPush(); view = "partido"; anSel = d.nxgo; anTab = "resumen"; renderApp(); appEl.scrollIntoView({ block: "start" }); }
  else if (d.nxback) { sel = -1; renderApp(); }
  else if (d.nxs !== undefined) { st = +d.nxs; renderApp(); }
  else if (d.nxsub) subscribe(d.nxsub);
  else if (d.nxbet) apuntar(d.nxbet);
  else if (d.nxleg) { const { k, p } = findPick(d.nxleg); if (k) toggleLeg(legFromPick(k, p)); }
  else if (d.nxadd) { const a = d.nxadd.split("|"), lado = a.pop(), s = +a.pop(), leg = legFromSearch(a.join("|"), s, lado); if (leg) toggleLeg(leg); }
  else if (d.nxslip) { slipOpen = !slipOpen; renderApp(); }
  else if (d.nxlad) ladAccion(d.nxlad);
  else if (d.nxgordo) gordoShow();
  else if (d.nxprueba) empezarPrueba();
  else if (d.nxmet) { MET = null; BIZADM = null; renderApp(); }
  else if (d.nxdona) donaDialog();
  else if (d.nxbizact) bizActivar(d.nxbizact, true);
  else if (d.nxbizno) bizActivar(d.nxbizno, false);
  else if (d.nxsegc) { let n = 0; const N = NIVEL[d.nxsegc] || NIVEL.S; for (const k of N.lista().filter(k => k.estado !== "retirado").slice(0, N.n)) { const p = gameOf(k.partido); if (!p) continue; const l = legFromPick(k, p); if (!legOn(l.id, l.linea)) { toggleLeg(l, true); n++; } } renderApp(); toast(n ? N.comb + " en tu boleto" : "Ya la tenías en el boleto"); }
  else if (d.miwreset) { MIW = Object.assign({}, MIW_DEF); miwSave(); renderKeep(); }
  else if (d.nxtemp) { const u = imagenTemporada(!!$("tmpBank")?.checked); verImagen(u, "mi-temporada-millie.png", "Mi temporada NBA con Millie Picks"); }
  else if (d.nxmvt) { const [gid, w] = d.nxmvt.split("|"); mvtElegir(gid, w); }
  else if (d.nxmmmas) { mmMas.has(d.nxmmmas) ? mmMas.delete(d.nxmmmas) : mmMas.add(d.nxmmmas); renderKeep(); }
  else if (d.nxjn) { NAV.length = 0; anSel = d.nxjn; view = "partido"; anEq = ""; anTab = FT_OK().includes("picks") ? "picks" : "resumen"; openNba(); renderApp(); appEl.scrollIntoView({ block: "start" }); }
  else if (d.nxaviso) { try { localStorage.setItem(d.nxaviso, "1"); } catch (er) {} renderHub(); renderApp(); }
  else if (d.nxladl) { const { p, r } = findPl(pSel); const S_ = r ? LADS[ladKey(p, r, pStat)] : null; if (S_) { const [i, dd] = d.nxladl.split("|").map(Number), L = S_.L;
      const nv = linPaso(L[i], STATS_BASE[pStat][0], dd); if ((i === 0 || nv > L[i - 1]) && (i === L.length - 1 || nv < L[i + 1])) { L[i] = nv; renderKeep(); } } }
  else if (d.nxladx !== undefined) { const { p, r } = findPl(pSel); const S_ = r ? LADS[ladKey(p, r, pStat)] : null; if (S_ && S_.L.length > 2) { S_.L.splice(+d.nxladx, 1); renderKeep(); } }
  else if (d.nxrm !== undefined) { slip.splice(+d.nxrm, 1); saveSlip(); renderApp(); }
  else if (d.nxclear) { slip = []; slipOpen = false; saveSlip(); renderApp(); }
  else if (d.nxcombi) apuntarLegs(slip);
  else if (d.nxpub) publicar(slip);
  else if (d.nxps !== undefined) { pStat = +d.nxps; $("nxPl").innerHTML = playerHTML(); if (t.classList.contains("nx-st")) $("nxPl").scrollIntoView({ block: "start", behavior: "smooth" }); }
  else if (d.nxstep) { const { p, r } = findPl(pSel); if (r) setLine(linPaso(lineOf(p, r, pStat), STATS_BASE[pStat][0], +d.nxstep), true); }
  else if (d.nxpl) { navPush(); view = "jugadores"; pSel = d.nxpl; pStat = 0; q = ""; sel = -1; renderApp(); appEl.scrollIntoView({ block: "start" }); }
  else if (d.nxvolver) navBack();
  else if (d.nxwhy) { const a = t.closest(".nx-pick"), key = a.dataset.key; if (WHY.has(key)) WHY.delete(key); else WHY.add(key);
    const y = window.scrollY; renderApp(); window.scrollTo(0, y);
    if (WHY.has(key)) { const need = [!ULT || ULT.fecha !== fecha() ? loadUlt() : null, rk() >= 2 && !AN ? loadAnalisis() : null].filter(Boolean);
      if (need.length) Promise.all(need).then(() => { const yy = window.scrollY; renderApp(); window.scrollTo(0, yy); }); } }
  else if (d.nxhan2) { navPush(); anSel = d.nxhan2; anTab = "resumen"; view = "partido"; renderApp(); appEl.scrollIntoView({ block: "start" }); }
  else if (d.nxfeed) { feedMode = d.nxfeed; renderApp(); }
  else if (d.nxrk) { rkMode = d.nxrk; renderApp(); }
  else if (d.nxuser) { if (APP.tab !== "nba") APP.showTab("nba"); loadPerfil(d.nxuser); }
  else if (d.nxfollow) seguir(d.nxfollow);
  else if (d.nxcopy) { const P = postById(d.nxcopy); if (P) { let n = 0; for (const l of P.data.legs) { const g = gameOf(l.gid), r = g ? plRows(g).find(x => x[0] === l.j) : null, s = STATS_BASE.findIndex(x => x[0] === l.sk);
      const pp = hasProj(r) && s >= 0 ? probs(r[4][s], l.linea, s) : null;
      if (toggleLeg({ id: legId(l.gid, l.j, l.sk, l.lado), gid: l.gid, a: l.a, b: l.b, j: l.j, eq: l.eq, sk: l.sk, st: l.st, lado: l.lado, linea: l.linea, p: pp ? (l.lado === "MÁS" ? pp.over : pp.under) : null, o: l.o ? String(l.o) : "", casa: "" }, true)) n++; }
      slipOpen = true; msg = n ? "Añadido a tu boleto: " + n + " selección" + (n > 1 ? "es" : "") + "." : msg; renderApp(); } }
  else if (d.nxbankp) { const P = postById(d.nxbankp); if (P) apuntarLegs(P.data.legs.map(l => ({ ...l, o: l.o ? String(l.o) : "", p: null }))); }
  else if (d.nxdel) borrar(d.nxdel);
  else if (d.nxan) { anSel = d.nxan; anEq = ""; anMas = false; renderApp(); }
  else if (d.nxant) { anTab = d.nxant; renderApp(); }
  else if (d.nxgrp) { anGrp = d.nxgrp; renderApp(); }
  else if (d.nxaneq) { anEq = d.nxaneq; renderApp(); }
  else if (d.nxanmas) { anMas = !anMas; renderApp(); }
  else if (d.nxnt) { notTab = d.nxnt; renderApp(); }
  else if (d.nxverif) toggleVerif(d.nxverif);
  else if (d.nxfoto) { if (d.nxfoto === "slip") { const odds = slip.map(l => parseFloat(String(l.o || "").replace(",", "."))); exportarFoto(slip, odds.length && odds.every(o => o > 1) ? odds.reduce((a, b) => a * b, 1) : null); }
    else { const P = postById(d.nxfoto); if (P) exportarFoto(P.data.legs, P.data.cuota || null); } }
  else if (d.nxlive) { liveSrc = d.nxlive; renderApp(); }
  else if (d.nxpst !== undefined) { pistaSt = +d.nxpst; const y = window.scrollY; renderApp(); window.scrollTo(0, y); }
  else if (d.nxedit !== undefined) { editOpen = d.nxedit === "1"; renderApp(); }
  else if (d.nxfotox) quitarFoto();
  else if (d.nxrep) denunciar("post", d.nxrep);
  else if (d.nxrepu) denunciar("perfil", d.nxrepu);
  else if (d.nxshare) { const P = postById(d.nxshare); if (P) compartirX(P.data); }
  else if (d.nxcopyinv) { const i = $("nxInv"); i.select(); try { navigator.clipboard.writeText(i.value); } catch (e) { document.execCommand("copy"); } t.textContent = "Copiado"; setTimeout(() => { t.textContent = "Copiar"; }, 1500); }
  else if (d.nxxinv && (mSumar(["compartir"]), 1)) window.open("https://twitter.com/intent/tweet?text=" + encodeURIComponent("Me apunto mis picks en Millie Picks: comunidad de picks NBA verificados, ranking y gestión de bank. Únete:") + "&url=" + encodeURIComponent(linkInvita()), "_blank", "noopener");
  else if (d.nxcfg) { APP.showTab("cfg"); cfg.open = true; cfg.scrollIntoView({ block: "start" }); }
  else if (d.nxopen) openNba();
  else if (d.nxlogin) APP.login();
  else if (d.nxlogout) { const b = $("logoutBtn"); if (b) b.click(); }
  else if (d.nxportal) portal();
  else if (d.nxshow) openNba("planes");
}
for (const el of [appEl, cfg, lockMain, lockWel]) el.addEventListener("click", onClick);
let redraw = false;
appEl.addEventListener("input", e => {
  if (e.target.id === "nxCbOdds") { cbOdds = e.target.value; renderKeep(); return; }
  if (e.target.id === "nxLadB") { ladB = e.target.value; ladPaint(); return; }
  if (e.target.id === "bfQ") { BF.q = e.target.value; bfPinta(); return; }
  if (e.target.dataset.miw) { const b = e.target.nextElementSibling; if (b) b.textContent = e.target.value + (e.target.dataset.miw === "umbral" ? " %" : ""); return; }
  if (e.target.dataset.nxlado !== undefined) { const { p, r } = findPl(pSel); const S_ = r ? LADS[ladKey(p, r, pStat)] : null; if (S_) { S_.o[+e.target.dataset.nxlado] = e.target.value; ladPaint(); } return; }
  if (e.target.id === "nxAdmQ") { adminQ = e.target.value; renderApp(); const i = $("nxAdmQ"); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } return; }
  if (e.target.id === "nxQ") { q = e.target.value; const box = $("nxQres"); box.hidden = false; box.innerHTML = searchList(); }
  else if (e.target.id === "nxLiBig") setLine(parseFloat(e.target.value), false);
  else if (e.target.classList.contains("nx-lo")) { const l = slip[+e.target.dataset.li]; if (!l) return; l.o = e.target.value.replace(",", "."); saveSlip();
    $("nxSlipSum").innerHTML = slipSum(); appEl.querySelector(".nx-slip-bar").innerHTML = slipBar(); }
});
appEl.addEventListener("change", e => {
  if (e.target.dataset && e.target.dataset.miw) { MIW[e.target.dataset.miw] = +e.target.value; miwSave(); renderKeep(); return; }
  const tr = e.target.closest("tr[data-id]"); if (!tr || redraw) return;
  const id = tr.dataset.id; mem[id] = mem[id] || {};
  if (e.target.classList.contains("li")) { const v = parseFloat(e.target.value); if (v >= 0) mem[id].l = v; } else mem[id].o = e.target.value;
  saveMem(); const r = PRO.partidos[sel].jugadores.find(x => "t|" + x[0] + "|" + st === id);
  if (r) { redraw = true; const tb = document.createElement("tbody"); tb.innerHTML = prow(r); tr.replaceWith(tb.firstChild); redraw = false; }
});
appEl.addEventListener("submit", e => { if (e.target.id === "nxPerfForm") guardarPerfil(e); else if (e.target.id === "nxOtro") addOtro(e); });
appEl.addEventListener("change", e => { if (e.target.id === "nxFoto") subirFoto(e.target.files[0]); });
appEl.addEventListener("change", e => {   // filtros del buscador de props
  const m = { bfSt: "st", bfGid: "gid", bfLado: "lado", bfL10: "minL10", bfP: "minP", bfOrd: "orden" }[e.target.id];
  if (m) { BF[m] = ["minL10", "minP"].includes(m) ? +e.target.value : e.target.value; bfPinta(); return; }
  if (e.target.id === "bfH2h") { BF.h2h = e.target.checked; bfPinta(); }
  if (e.target.id === "bfCasa") { BF.casa = e.target.checked; bfPinta(); }
});
appEl.addEventListener("toggle", e => { if (e.target.classList && e.target.classList.contains("nx-otro")) otroOpen = e.target.open; }, true);
cfg.addEventListener("submit", e => { if (e.target.id === "nbCodeForm") redeem(e); });

/* enlaces: ?u=UID abre un perfil; ?ref=UID guarda quién te invitó */
{ const qs = new URLSearchParams(location.search), rf = qs.get("ref"), u = qs.get("u");
  if (rf && /^[A-Za-z0-9_-]{6,128}$/.test(rf)) try { if (!localStorage.getItem("rt-ref")) localStorage.setItem("rt-ref", rf); } catch (e) {}
  if (u && /^[A-Za-z0-9_-]{6,128}$/.test(u)) { view = "perfil"; perfilUid = u; window.__nxAbrirPerfil = u; } }
/* ---------- Mis caras: imágenes que carga cada uno en SU dispositivo ----------
   Se guardan en IndexedDB del navegador. Nunca se suben a Firebase ni a GitHub y no salen en lo que se publica. */
const CARA_RE = /^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]{100,400000}$/;
const caraK = n => String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^a-z]+/).filter(w => w && !/^(jr|sr|ii|iii|iv|webp|png|jpe?g|avif)$/.test(w)).join("");
const caraKey = n => /^eq:[A-Z]{3}$/.test(n) ? n : caraK(n);   // eq:GSW = logo de un equipo (archivo GSW.png)
const CARAS = new Map(); let caraPend = [], caraMsg = "", caraDB = null, caraBusy = false;
function caraAbrir() { return caraDB || (caraDB = new Promise((ok, ko) => { const r = indexedDB.open("millie-caras", 1); r.onupgradeneeded = () => r.result.createObjectStore("c"); r.onsuccess = () => ok(r.result); r.onerror = () => { caraDB = null; ko(r.error); }; })); }
async function caraTx(fn) { const db = await caraAbrir(); return new Promise((ok, ko) => { const x = db.transaction("c", "readwrite"), res = fn(x.objectStore("c")); x.oncomplete = () => ok(res && res.result); x.onerror = x.onabort = () => ko(x.error); }); }
async function caraLeer() { try { const ks = await caraTx(s => s.getAllKeys()), vs = await caraTx(s => s.getAll()); ks.forEach((k, i) => { if (vs[i] && CARA_RE.test(vs[i].i)) CARAS.set(k, vs[i]); }); } catch (e) { console.warn("Mis caras: sin almacenamiento", e); } caraPinta(); if (CARAS.size) renderKeepAll(); }
const caraIds = () => { try { return JSON.parse(localStorage.getItem("rt-caras-id") || "{}"); } catch (e) { return {}; } };
async function caraImg(file, logo) {   // cuadrado de 256 px, centrado y pegado arriba (los retratos llevan la cabeza arriba)
  const u = URL.createObjectURL(file);
  try { const im = await new Promise((ok, ko) => { const x = new Image(); x.onload = () => ok(x); x.onerror = ko; x.src = u; });
    const l = Math[logo ? "max" : "min"](im.naturalWidth, im.naturalHeight), c = document.createElement("canvas"); if (!l) throw new Error("vacía"); c.width = c.height = 256;
    const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(im, (im.naturalWidth - l) / 2, logo ? (im.naturalHeight - l) / 2 : 0, l, l, 0, 0, 256, 256);
    return c.toDataURL("image/webp", .85); } finally { URL.revokeObjectURL(u); } }
const caraJugs = () => { const m = new Map(); for (const p of games()) for (const r of plRows(p)) m.set(caraK(r[0]), r[0]); return m; };
async function caraGuarda(nombre, img) { const k = caraKey(nombre); if (!k || !CARA_RE.test(img)) throw new Error("no válida"); const v = { n: String(nombre).slice(0, 40), i: img }; await caraTx(s => s.put(v, k)); CARAS.set(k, v); }
function caraDeArchivo(f) {   // nombre del archivo → jugador ("" si no se sabe)
  const base = f.name.normalize("NFC").replace(/\.[a-z0-9]+$/i, ""), id = (base.match(/\d{3,}/) || [])[0], k = caraK(base), J = caraJugs(), eq = base.trim().toUpperCase();
  if (COLOR_EQ[eq]) return "eq:" + eq;
  if (J.has(k)) return J.get(k);
  if (k) { const ap = [...J.values()].filter(n => caraK(apellido(n)) === k); if (ap.length === 1) return ap[0]; }
  if (id && caraIds()[id]) return caraIds()[id];
  const w = base.replace(/[^\p{L}'.]+/gu, " ").trim().split(" ").filter(x => x.length > 1);   // nombre y apellido de alguien que hoy no juega
  return !id && w.length >= 2 && w.length <= 4 ? w.map(x => x[0].toUpperCase() + x.slice(1)).join(" ") : ""; }
async function caraCargar(files) {
  const fs_ = [...files].filter(f => /^image\//.test(f.type) || /\.(webp|png|jpe?g|avif)$/i.test(f.name)); if (!fs_.length || caraBusy) return;
  caraBusy = true; let ok = 0, mal = 0;
  for (const [i, f] of fs_.entries()) { if (i % 20 === 0) { caraMsg = "Cargando " + i + " de " + fs_.length + "…"; caraPinta(); }
    try { const n = caraDeArchivo(f), img = await caraImg(f, n.startsWith("eq:")); if (n) { await caraGuarda(n, img); ok++; } else caraPend.push({ f: f.name, i: img }); } catch (e) { mal++; } }
  caraBusy = false; caraMsg = ok + (ok === 1 ? " imagen guardada" : " imágenes guardadas") + (caraPend.length ? ". Di de quién " + (caraPend.length === 1 ? "es la que falta" : "son las " + caraPend.length + " que faltan") : "") + (mal ? ". " + mal + (mal === 1 ? " no se pudo leer" : " no se pudieron leer") : "") + "."; caraPinta(); renderKeepAll(); }
async function caraAsigna(i, nombre) { const x = caraPend[i]; if (!x || !caraK(nombre)) return;
  try { const n = caraJugs().get(caraK(nombre)) || nombre.trim(); await caraGuarda(n, x.i); const id = (x.f.match(/\d{3,}/) || [])[0];
    if (id) { const m = caraIds(); m[id] = n; localStorage.setItem("rt-caras-id", JSON.stringify(m)); }
    caraPend.splice(i, 1); caraMsg = n + ": guardada."; } catch (e) { caraMsg = "No se pudo guardar en este dispositivo."; }
  caraPinta(); renderKeepAll(); }
function caraCopia() { const b = new Blob([JSON.stringify({ tipo: "millie-caras", v: 1, ids: caraIds(), caras: [...CARAS.values()] })], { type: "application/json" }), a = document.createElement("a");
  a.href = URL.createObjectURL(b); a.download = "mis-caras.json"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5e3); }
async function caraRestaura(file) {
  try { if (!file || file.size > 150e6) throw new Error("tamaño"); const d = JSON.parse(await file.text()); if (d.tipo !== "millie-caras" || !Array.isArray(d.caras)) throw new Error("formato");
    let n = 0; for (const c of d.caras.slice(0, 1500)) if (c && typeof c.n === "string" && typeof c.i === "string" && CARA_RE.test(c.i) && caraK(c.n)) { await caraGuarda(c.n, c.i); n++; }
    const ids = {}; for (const [k, v] of Object.entries(d.ids || {}).slice(0, 1500)) if (/^\d{3,12}$/.test(k) && typeof v === "string") ids[k] = v.slice(0, 40); localStorage.setItem("rt-caras-id", JSON.stringify({ ...caraIds(), ...ids }));
    caraMsg = n + " imágenes cargadas de la copia."; } catch (e) { caraMsg = "Ese archivo no es una copia de Mis caras."; }
  caraPinta(); renderKeepAll(); }
/* avatar: la cara cargada; si no hay, camiseta con dorsal en los colores del equipo; si no se sabe el dorsal, iniciales */
const caraImgHTML = n => { const c = CARAS.get(caraK(n)); return c ? '<img class="nx-cara" src="' + c.i + '" alt="">' : ""; };
let dorsRef = null, dorsMap = new Map();
function dorsal(n) { if (dorsRef !== PRO) { dorsRef = PRO; dorsMap = new Map(); for (const p of PRO?.partidos || []) for (const r of p.jugadores || []) if ((r[5] || {}).d) dorsMap.set(caraK(r[0]), String(r[5].d)); } return dorsMap.get(caraK(n)) || ""; }
const logoHTML = (eq, cls) => { const c = CARAS.get("eq:" + eq); return c ? '<img class="nx-lg ' + cls + '" src="' + c.i + '" alt="">' : ""; };
function avJ(n, eq) { const c = caraImgHTML(n); if (c) return logoHTML(eq, "fondo") + c; const d = dorsal(n);
  return !d ? esc(ini(n)) : '<svg class="nx-dib" viewBox="0 0 60 60"><circle cx="30" cy="17" r="9.5" fill="#d7dee8"/><path d="M26 24h8v8h-8z" fill="#c3ccd8"/><path d="M8 60c0-19 7-26 16-29 2 4 4 5 6 5s4-1 6-5c9 3 16 10 16 29z" fill="var(--c1)" stroke="var(--c2,#fff)" stroke-width="2"/><text x="30" y="54" text-anchor="middle" font-size="16" font-weight="900" fill="#fff" stroke="rgba(0,0,0,.55)" stroke-width="2.5" paint-order="stroke">' + esc(d) + "</text></svg>"; }
const caraBox = document.createElement("details"); caraBox.className = "acc"; caraBox.id = "nbaCaras"; cfg.after(caraBox);
caraBox.innerHTML = '<summary><span style="display:inline-flex;align-items:center;gap:8px">' + IC("user") + ' Mis caras y logos</span></summary><div class="acc-body" id="nbaCarasBody"></div>';
function caraPinta() {
  const J = caraJugs(), con = [...J.keys()].filter(k => CARAS.has(k)).length, nl = [...CARAS.keys()].filter(k => k.startsWith("eq:")).length, nc = CARAS.size - nl;
  $("nbaCarasBody").innerHTML = '<p class="tl-note" style="margin:0 0 10px">Pon imagen a los jugadores y a los equipos. Se guardan solo en este dispositivo: no se suben a ningún sitio y nadie más las ve.</p>' +
    '<p style="margin:0 0 10px"><b>' + nc + "</b> " + (nc === 1 ? "cara" : "caras") + " y <b>" + nl + "</b> de 30 logos" + (J.size ? " · " + con + " de los " + J.size + " jugadores de esta noche" : "") + "</p>" +
    '<div class="nx-acts"><label class="nx-btn sm">Elegir imágenes<input type="file" accept="image/*" multiple hidden data-cara="img"></label><label class="nx-btn ghost sm">Elegir carpeta<input type="file" webkitdirectory multiple hidden data-cara="img"></label>' +
    (CARAS.size ? '<button type="button" class="nx-btn ghost sm" data-carab="copia">Guardar copia</button>' : "") + '<label class="nx-btn ghost sm">Cargar copia<input type="file" accept=".json,application/json" hidden data-cara="copia"></label>' +
    (CARAS.size ? '<button type="button" class="nx-btn ghost sm" data-carab="borra">Borrar todas</button>' : "") + "</div>" +
    '<p class="tl-note" style="margin:10px 0 0">Si el archivo se llama como el jugador (nombre apellido) o como el equipo (GSW, BOS, LAL…), se asigna solo. También puedes tocar el avatar en la ficha de un jugador.</p>' +
    (caraMsg ? '<p class="nx-msg" role="status">' + esc(caraMsg) + "</p>" : "") +
    (caraPend.length ? '<datalist id="caraJ">' + [...J.values()].sort().map(n => '<option value="' + esc(n) + '">').join("") + '</datalist><ul class="nx-caras-p">' + caraPend.slice(0, 30).map((x, i) => '<li><img src="' + x.i + '" alt=""><form data-carai="' + i + '"><label>¿Quién es?<small>' + esc(x.f) + '</small><input list="caraJ" maxlength="40" autocomplete="off" required></label><button class="nx-btn sm" type="submit">Guardar</button><button class="nx-btn ghost sm" type="button" data-carab="no' + i + '">Quitar</button></form></li>').join("") + "</ul>" : ""); }
function renderKeepAll() { if (APP.tab === "nba") renderKeep(); else if (APP.tab === "hub") renderHub(); }
caraBox.addEventListener("toggle", () => { if (caraBox.open) caraPinta(); });
caraBox.addEventListener("change", e => { const c = e.target.dataset.cara; if (c === "img") caraCargar(e.target.files); else if (c === "copia") caraRestaura(e.target.files[0]); });
caraBox.addEventListener("submit", e => { e.preventDefault(); caraAsigna(+e.target.dataset.carai, e.target.querySelector("input").value); });
caraBox.addEventListener("click", async e => { const b = e.target.closest("[data-carab]")?.dataset.carab; if (!b) return;
  if (b === "copia") caraCopia();
  else if (b === "borra") { if (!confirm("¿Borrar todas las caras y los logos de este dispositivo?")) return; await caraTx(s => s.clear()); CARAS.clear(); caraMsg = "Borradas."; caraPinta(); renderKeepAll(); }
  else { caraPend.splice(+b.slice(2), 1); caraPinta(); } });
appEl.addEventListener("change", async e => { const n = e.target.dataset && e.target.dataset.caraj; if (!n || !e.target.files[0]) return;
  try { await caraGuarda(n, await caraImg(e.target.files[0])); toast("Cara guardada en este dispositivo."); } catch (er) { toast("No se pudo usar esa imagen."); }
  caraPinta(); renderKeep(); });
caraLeer();
renderAll();
if (APP.user) window.nbaAuth(APP.user);   // por si el login llegó antes de cargar este archivo
else if (APP.fbDb) loadMeta().then(renderAll);
