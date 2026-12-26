/* Slidewise – Steuerzentrale. Läuft komplett im Browser und spricht direkt mit der GitHub-API.
   Der GitHub-Token bleibt nur in diesem Browser (localStorage). */
"use strict";

/* Plattformen: TikTok (Anzeige T1–T10, intern weiter S1–S10) und YouTube (Y1–Y10) */
const PL = {
  tt: {name: "TikTok", pre: "T", lib: "_library", cfg: "planner/accounts.json", groups: "planner/groups.json"},
  yt: {name: "YouTube", pre: "Y", lib: "_ylibrary", cfg: "planner/youtube_accounts.json", groups: "planner/youtube_groups.json"},
  ig: {name: "Instagram", pre: "I", lib: "_iglibrary", cfg: "planner/instagram_accounts.json", groups: "planner/instagram_groups.json"},
};
const SOON = () => PLAT !== "tt";   // YouTube / Instagram: Oberfläche fertig, Verbindung kommt im nächsten Schritt
let FORGE = false;   // Autoforge (zweites Tool) über das Logo oben links
let PLAT = null, ACCOUNTS = [], LIB = "_library";   // Batch-Bibliothek: docs/<lib>/posts/
const PN = () => PL[PLAT]?.name || "";
const D = a => (PLAT === "tt" && /^T\d+$/.test(a) ? "S" + a.slice(1) : a);   // Anzeige-ID → Ordner/Schlüssel im Repo
const U = k => (PLAT === "tt" && /^S\d+$/.test(k) ? "T" + k.slice(1) : k);   // Schlüssel im Repo → Anzeige-ID
function setPlat(p) { PLAT = p; ACCOUNTS = p ? Array.from({length: 10}, (_, i) => PL[p].pre + (i + 1)) : []; LIB = p ? PL[p].lib : "_library"; }
const YT_DEFAULT = {name: "", enabled: false, post_times: [10, 14, 18], rotation: true, sprache: "Englisch", hashtags: [], default_title: "", default_description: "", privat: true};
const COLORS = ["#5b47ff","#ff5d8f","#12a39a","#f08c2e","#3d7bf0","#9b51e0","#e2445c","#2bb673","#c2861a","#4b5563"];
const READY = /\.(jpe?g|webp)$/i, PENDING = /\.(png|heic|heif)$/i;
const SCOPE = "user.info.basic,user.info.profile,user.info.stats,video.upload,video.list";
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

const I = {
  forge:'<path d="M4 7a3 3 0 0 1 3-3h6a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z"/><path d="M8.5 9.3v5.4l4.2-2.7z" fill="currentColor" stroke-width="1.4"/><path d="M21.5 4.5l-2.3 4.2h3l-2.4 4.3"/>',
  logo:'<path d="M4 7a3 3 0 0 1 3-3h6a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z"/><path d="M19 7v10"/><path d="M22 9v6"/>',
  play:'<path d="M7 5v14l11-7z"/>', gear:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  refresh:'<path d="M21 12a9 9 0 1 1-2.6-6.4L21 8"/><path d="M21 3v5h-5"/>', check:'<path d="M20 6 9 17l-5-5"/>', x:'<path d="M18 6 6 18M6 6l12 12"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', img:'<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
  layers:'<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5"/><path d="m2 12 10 5 10-5"/>', upload:'<path d="M12 16V4"/><path d="m6 10 6-6 6 6"/><path d="M4 20h16"/>',
  link:'<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>', ext:'<path d="M14 4h6v6"/><path d="M20 4 10 14"/><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/>',
  send:'<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>', users:'<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0"/><path d="M17 4a4 4 0 0 1 0 8"/><path d="M22 21a7 7 0 0 0-4-6.3"/>',
  spark:'<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>', loader:'<path d="M21 12a9 9 0 1 1-9-9"/>',
  plus:'<path d="M12 5v14M5 12h14"/>', eye:'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', "eye-off":'<path d="M3 3l18 18"/><path d="M10.6 5.1A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.7 8.4 2 12 2 12s3.5 7 10 7c1.8 0 3.4-.5 4.8-1.3"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>', trash:'<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/>', inbox:'<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5 5h14l3 7v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6z"/>'
};
const icon = (n, cls = "") => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${I[n]}</svg>`;

/* ---------- Einstellungen (lokal) ---------- */
function guessRepo() {
  const h = location.hostname, seg = location.pathname.split("/").filter(Boolean)[0];
  if (h.endsWith(".github.io")) return {owner: h.replace(".github.io", ""), repo: seg || ""};
  return {owner: "", repo: ""};
}
const LS = "cd.settings";
function loadSettings() { try { return {...guessRepo(), ...JSON.parse(localStorage.getItem(LS) || "{}")}; } catch { return guessRepo(); } }
function saveSettings(s) { localStorage.setItem(LS, JSON.stringify(s)); }
let SET = loadSettings();

/* ---------- GitHub API ---------- */
async function gh(path, opt = {}) {
  const r = await fetch("https://api.github.com" + path, {
    cache: "no-store",            // sonst liefert der Browser bis zu 60 s alte Stände → "not a fast forward"
    ...opt,
    headers: {"Accept": "application/vnd.github+json", "Authorization": "Bearer " + SET.token,
              "X-GitHub-Api-Version": "2022-11-28", ...(opt.body ? {"Content-Type": "application/json"} : {})},
  });
  if (r.status === 204) return null;
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.message || ("GitHub-Fehler " + r.status)); e.status = r.status; throw e; }
  return j;
}
const R = () => `/repos/${SET.owner}/${SET.repo}`;
const b64ToText = b => new TextDecoder().decode(Uint8Array.from(atob(b.replace(/\n/g, "")), c => c.charCodeAt(0)));
function bytesToB64(bytes) { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); }
const textToB64 = t => bytesToB64(new TextEncoder().encode(t));
const rawUrl = (path, v) => `https://raw.githubusercontent.com/${SET.owner}/${SET.repo}/${ST.branch}/${path.split("/").map(encodeURIComponent).join("/")}${v ? "?v=" + v : ""}`;

/* Mehrere Dateien in EINEM Commit schreiben/löschen. files: [{path, b64}] oder [{path, del:true}] */
async function commit(files, message) {
  // höchstens 4 Uploads gleichzeitig, sonst bremst GitHub große Batches aus
  const blobs = new Array(files.length); let next = 0;
  await Promise.all([0, 1, 2, 3].map(async () => { while (next < files.length) { const k = next++, f = files[k];
    blobs[k] = f.del ? {path: f.path, mode: "100644", type: "blob", sha: null} : f.sha ? {path: f.path, mode: "100644", type: "blob", sha: f.sha}
      : {path: f.path, mode: "100644", type: "blob", sha: (await gh(R() + "/git/blobs", {method: "POST", body: JSON.stringify({content: f.b64, encoding: "base64"})})).sha}; } }));
  for (let attempt = 0; attempt < 3; attempt++) {
    const ref = await gh(`${R()}/git/ref/heads/${ST.branch}`);
    const base = await gh(`${R()}/git/commits/${ref.object.sha}`);
    const tree = await gh(R() + "/git/trees", {method: "POST", body: JSON.stringify({base_tree: base.tree.sha, tree: blobs})});
    const c = await gh(R() + "/git/commits", {method: "POST", body: JSON.stringify({message, tree: tree.sha, parents: [ref.object.sha]})});
    try { await gh(`${R()}/git/refs/heads/${ST.branch}`, {method: "PATCH", body: JSON.stringify({sha: c.sha})}); return c.sha; }
    catch (e) { if (e.status !== 422 || attempt === 2) throw e; }   // der Planer hat gleichzeitig gespeichert → neu versuchen
  }
}
const dispatch = (wf, inputs) => {
  if (SOON() && /^post/.test(wf)) throw new Error(`${PN()} ist noch nicht angebunden. Die Oberfläche funktioniert schon, das Senden kommt im nächsten Schritt.`);
  if (inputs?.account) inputs = {...inputs, account: D(inputs.account)};
  return gh(`${R()}/actions/workflows/${wf}/dispatches`, {method: "POST", body: JSON.stringify({ref: ST.branch, inputs})});
};

/* ---------- Zustand ---------- */
const ST = {groups: {}, cAcc: null, view: "dash", anaAcc: "all", stats: {}, full: {}, branch: "main", cfg: null, tree: [], paths: new Set(), shas: {}, posted: {}, runs: [], open: null, tab: "posts", loading: true};
const tz = () => (ST.cfg?._einstellungen?.zeitzone) || "Europe/Berlin";

function tzNow(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {timeZone: tz(), year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23"}).formatToParts(d).map(x => [x.type, x.value]));
  return {date: `${p.year}-${p.month}-${p.day}`, hour: +p.hour};
}
function localHours(c) {
  if (Array.isArray(c.post_times)) return [...c.post_times].map(Number).sort((a, b) => a - b);
  const now = new Date();                       // ältere Konfiguration (UTC) für die Anzeige umrechnen
  return (c.post_times_utc || []).map(h => tzNow(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), h))).hour).sort((a, b) => a - b);
}
function relTime(iso) {
  const s = (new Date(iso) - Date.now()) / 1000, rtf = new Intl.RelativeTimeFormat("de", {numeric: "auto"});
  const a = Math.abs(s);
  if (a < 60) return "gerade eben";
  if (a < 3600) return rtf.format(Math.round(s / 60), "minute");
  if (a < 86400) return rtf.format(Math.round(s / 3600), "hour");
  return rtf.format(Math.round(s / 86400), "day");
}

/* Videos laufen in einem eigenen Vorgang ("Videos an TikTok übergeben"), Slides im bisherigen ("TikTok Entwurf hochladen") */
async function dispatchSend(acc, inputs) {
  const ps = postsFor(acc), vids = ps.some(p => p.video), photos = ps.some(p => !p.video) || ps.length === 0 || !!ST.cfg[acc]?.gruppe || !!ST.cfg[acc]?.direkt;
  if (vids) await dispatch("post_video.yml", {account: inputs.account, dry_run: inputs.dry_run, anzahl: inputs.anzahl || "1"});
  if (photos || !vids) await dispatch("post.yml", inputs);
}
function postsFor(acc, arch = false) {
  const pre = `docs/${D(acc)}/posts/`, top = new Map();
  for (const t of ST.tree) {
    if (!t.path.startsWith(pre)) continue;
    const rel = t.path.slice(pre.length), parts = rel.split("/");
    if (parts[0].startsWith(".")) continue;
    if (parts.length === 1) { if (t.type === "tree") top.set(parts[0], {dir: true, files: []}); else if (!top.has(parts[0])) top.set(parts[0], {dir: false}); }
    else if (parts.length === 2 && t.type === "blob") { if (!top.has(parts[0])) top.set(parts[0], {dir: true, files: []}); top.get(parts[0]).files.push(parts[1]); }
  }
  const out = [];
  for (const name of [...top.keys()].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase(), "en"))) {
    const e = top.get(name);
    if (e.dir) {
      const files = e.files.sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase(), "en"));
      const ready = files.filter(f => READY.test(f)).map(f => pre + name + "/" + f);
      const pend = files.filter(f => PENDING.test(f)), vj = files.find(f => /^video(\.\w+)\.json$/i.test(f));
      if (!ready.length && !pend.length && !vj) continue;
      if (files.includes("archived.flag") !== arch) continue;   // archiviert: nur im Archiv sichtbar, wird nicht gepostet
      const video = !ready.length && vj ? `https://github.com/${SET.owner}/${SET.repo}/releases/download/videos/${pre.split("/")[1]}_${name}${vj.match(/^video(\.\w+)\.json$/i)[1]}` : null;
      out.push({id: name, dir: true, images: ready, video, pending: pend.length > 0, txt: pre + name + "/text.txt", all: files.map(f => pre + name + "/" + f)});
    } else if (READY.test(name) || PENDING.test(name)) {
      const base = name.replace(/\.[^.]+$/, "");
      out.push({id: name, dir: false, images: READY.test(name) ? [pre + name] : [], pending: PENDING.test(name), txt: pre + base + ".txt", all: [pre + name, pre + base + ".txt"]});
    }
  }
  return out;
}
/* ---------- Batches = Thema aus dem Ordnernamen (wie planner/insights.py) ---------- */
function themeOf(id) {
  let n = id.replace(/\.[a-z0-9]+$/i, "").replace(/^\d+[\s_\-.]*/, "").replace(/[\s_\-.]*\d+$/, "");
  return n.replace(/[_\-.]+/g, " ").trim().toLowerCase() || "sonstiges";
}
function viewScores(acc) {
  const st = ST.stats[acc]; if (!st?.matches) return null;
  const views = Object.fromEntries((st.videos || []).map(v => [v.id, v.view_count || 0])), out = {};
  Object.entries(st.matches).forEach(([pid, ids]) => { const v = Math.max(0, ...ids.map(i => views[i] || 0)); out[pid] = v; });
  return Object.keys(out).length ? out : null;
}
/* ---------- Gruppen (wie planner/insights.py) ---------- */
const hueOf = k => `hsl(${fnv(k) % 360} 85% 66%)`;   // eigene Farbe pro Batch
function fnv(t) { let h = 0x811c9dc5; for (const b of new TextEncoder().encode(t)) { h ^= b; h = Math.imul(h, 0x01000193) >>> 0; } return h >>> 0; }
function hiddenThemes() {
  const vis = new Set(), hid = new Set();
  Object.values(ST.groups || {}).forEach(g => (g.batches || []).forEach(k => (g.ausgeblendet ? hid : vis).add(k)));
  return new Set([...hid].filter(k => !vis.has(k)));
}
function activeGroup(c) { const g = (ST.groups || {})[c.gruppe || ""]; return g && !g.ausgeblendet ? g : null; }
const byId = (x, y) => x.id.localeCompare(y.id);
function directFor(acc) {   // einzeln zugewiesene Batches (cfg.direkt), wie insights.direct_share
  const c = ST.cfg[acc] || {}, out = [], lp = ST.cfg[LIB]?.batches || {};
  const elsewhere = new Set(ACCOUNTS.filter(a => a !== acc).flatMap(a => (ST.posted[a] || []).filter(p => p.status !== "FAILED").map(p => p.id)));
  for (const k of c.direkt || []) {
    if (lp[k]?.pausiert) continue;
    const members = ACCOUNTS.filter(a => ST.cfg[a] && (ST.cfg[a].direkt || []).includes(k) && (ST.cfg[a].enabled !== false || a === acc));
    if (!members.includes(acc)) continue;
    postsFor(LIB).filter(p => themeOf(p.id) === k).sort(byId).forEach((p, i) => { if (members[(i >> 1) % members.length] === acc && !elsewhere.has(p.id)) out.push({...p, lib: true}); });
  }
  return out;
}
function libFor(acc) {   // Bibliotheks-Posts dieses Accounts: über seine Gruppe + einzeln zugewiesene Batches
  const g = libForGroup(acc), ids = new Set(g.map(p => p.id));
  return [...g, ...directFor(acc).filter(p => !ids.has(p.id))];
}
function libForGroup(acc) {
  const c = ST.cfg[acc] || {}, grp = activeGroup(c); if (!grp) return [];
  const members = ACCOUNTS.filter(a => ST.cfg[a] && ST.cfg[a].gruppe === c.gruppe && (ST.cfg[a].enabled !== false || a === acc));
  if (!members.includes(acc)) return [];
  const want = new Set(grp.batches || []), lp = ST.cfg[LIB]?.batches || {}, by = new Map();
  const elsewhere = new Set(ACCOUNTS.filter(a => a !== acc).flatMap(a => (ST.posted[a] || []).filter(p => p.status !== "FAILED").map(p => p.id)));
  for (const p of postsFor(LIB)) { const k = themeOf(p.id); if (!want.has(k) || lp[k]?.pausiert) continue; if (!by.has(k)) by.set(k, []); by.get(k).push(p); }
  const out = [];
  const seq = !!grp.reihe;   // der Reihe nach: Teil 1 + Teil 2 (zwei aufeinanderfolgende Posts) gehen an denselben Account
  by.forEach((l, k) => (seq ? [...l].sort((x, y) => x.id.localeCompare(y.id)).map(p => [0, p]) : l.map(p => [fnv(`${k}|${p.id}`), p]).sort((x, y) => x[0] - y[0]))
    .forEach(([, p], i) => { if (members[(seq ? i >> 1 : i) % members.length] === acc && !elsewhere.has(p.id)) out.push({...p, lib: true}); }));
  return out;
}
function orderPosts(c, list, scores, seed) {
  const conf = c.batches || {}, groups = new Map(), hidden = hiddenThemes(), grp = activeGroup(c), allowed = grp ? new Set(grp.batches || []) : null;
  for (const p of list) { const k = themeOf(p.id); if (conf[k]?.pausiert || hidden.has(k) || (allowed && !allowed.has(k))) continue; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p); }
  if (grp && grp.reihe) return (grp.batches || []).flatMap(k => [...(groups.get(k) || [])].sort(byId));   // der Reihe nach: Batch für Batch, je 1 … N
  if (grp) {   // Gruppe: alles zusammengewürfelt
    const out = [...groups.values()].flat().map(p => [fnv(`${seed || ""}|${p.id}`), p]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
    if (scores) out.sort((x, y) => ((x.id in scores) ? 0 : 1) - ((y.id in scores) ? 0 : 1) || (scores[y.id] || 0) - (scores[x.id] || 0));
    return out;
  }
  if (scores) groups.forEach(g => g.sort((x, y) => ((x.id in scores) ? 0 : 1) - ((y.id in scores) ? 0 : 1) || (scores[y.id] || 0) - (scores[x.id] || 0)));
  const wish = (c.batch_reihenfolge || []).filter(k => groups.has(k)), order = [...wish, ...[...groups.keys()].filter(k => !wish.includes(k))];
  if (c.batch_modus === "gemischt") { const ls = order.map(k => [...groups.get(k)]), out = []; while (ls.some(l => l.length)) ls.forEach(l => { if (l.length) out.push(l.shift()); }); return out; }
  return order.flatMap(k => groups.get(k));
}
function planItems(c) {   // Reihenfolge des Accounts: einzelne Batches + Gruppe an Position gruppe_pos
  const items = (c.direkt || []).map(k => ({t: "b", k}));
  if (activeGroup(c)) items.splice(Math.max(0, Math.min(+c.gruppe_pos || 0, items.length)), 0, {t: "g", k: c.gruppe});
  return items;
}
function vidOrder(c, list) {   // Videos eines Accounts nach der von Hans gesetzten Reihenfolge (video_reihenfolge), Rest dahinter in bisheriger Reihenfolge
  const o = c.video_reihenfolge || []; if (!o.length) return list;
  const idx = p => { const i = o.indexOf(p.id); return i < 0 ? 1e6 : i; };
  const sorted = list.filter(p => p.video).sort((a, b) => idx(a) - idx(b)); let k = 0;
  return list.map(p => p.video ? sorted[k++] : p);
}
function planPosts(c, list, scores, seed) {   // wie insights.plan_order
  if (!(c.direkt || []).length) return orderPosts(c, list, scores, seed);
  const out = [], used = new Set(), conf = c.batches || {};
  for (const it of planItems(c)) {
    const seg = it.t === "g" ? orderPosts(c, list, scores, seed) : conf[it.k]?.pausiert ? [] : list.filter(p => themeOf(p.id) === it.k).sort(byId);
    seg.forEach(p => { if (!used.has(p.id)) { used.add(p.id); out.push(p); } });
  }
  return out;
}
function batchesOf(acc, withHidden) {   // alle Batches eines Accounts (ohne ausgeblendete) in der gewünschten Reihenfolge
  const c = ST.cfg[acc] || {}, map = new Map(), hidden = withHidden ? new Set() : hiddenThemes();
  for (const p of postsFor(acc)) { const k = themeOf(p.id); if (hidden.has(k)) continue; if (!map.has(k)) map.set(k, []); map.get(k).push(p); }
  const wish = (c.batch_reihenfolge || []).filter(k => map.has(k));
  return [...wish, ...[...map.keys()].filter(k => !wish.includes(k))].map(k => ({key: k, posts: map.get(k), conf: (c.batches || {})[k] || {}}));
}
function accState(acc) {
  const c0 = ST.cfg[acc] || {}, all = acc === LIB ? postsFor(acc) : [...postsFor(acc), ...libFor(acc)];
  const c = acc === LIB ? c0 : {...c0, batches: {...(ST.cfg[LIB]?.batches || {}), ...(c0.batches || {})}};
  const posted = (ST.posted[acc] || []).filter(p => p.status !== "FAILED");
  const runde = Math.max(1, ...posted.map(p => p.runde || 1)), sd = `${acc}-${runde}`;
  const ready = vidOrder(c, planPosts(c, all.filter(p => p.images.length || p.video), null, sd)), ordered = vidOrder(c, planPosts(c, all, null, sd));
  const shown = new Set(ordered.map(p => p.id)), posts = [...ordered, ...all.filter(p => !shown.has(p.id))];
  const done = new Set(posted.filter(p => (p.runde || 1) === runde).map(p => p.id));
  let todo = ready.filter(p => !done.has(p.id)), nextRound = false;
  if (!todo.length && ready.length && c.rotation !== false) { todo = ready; nextRound = true; }
  const rr = nextRound ? runde + 1 : runde, win = rr >= 2 && c.gewinner_zuerst !== false;
  if (win || activeGroup(c) || (c.direkt || []).length) todo = planPosts(c, todo, win ? viewScores(acc) : null, `${acc}-${rr}`);
  todo = vidOrder(c, todo);
  const now = tzNow(), hours = localHours(c);
  const today = posted.filter(p => tzNow(new Date(p.at)).date === now.date).length;
  // wie post.py due(): nur die letzte vergangene Uhrzeit (max. 3 h her), seitdem kein geplanter Post; nichts wird nachgeholt
  const lastH = Math.max(-1, ...hours.filter(h => h <= now.hour)), slotDone = posted.some(p => !p.manuell && tzNow(new Date(p.at)).date === now.date && tzNow(new Date(p.at)).hour >= lastH);
  const dueNow = lastH >= 0 && now.hour - lastH < 3 && !slotDone;
  let nextH = null, nextLabel = "–";
  if (c.enabled && ready.length) {
    if (dueNow) { nextLabel = "in Kürze"; nextH = now.hour; }
    else { const h = hours.find(h => h > now.hour); if (h != null) { nextH = h; nextLabel = `heute ${String(h).padStart(2, "0")}:00`; } else if (hours.length) { nextH = hours[0] + 24; nextLabel = `morgen ${String(hours[0]).padStart(2, "0")}:00`; } }
  }
  const last = (ST.posted[acc] || []).slice(-1)[0];
  return {c, posts, ready, runde: nextRound ? runde + 1 : runde, doneCount: nextRound ? 0 : done.size, next: todo[0], nextH, nextLabel, today, hours,
          connected: ST.paths.has(`state/${D(acc)}/token.enc`), last, done: nextRound ? new Set() : done};
}

/* ---------- Laden ---------- */
async function load(quiet) {
  if (!quiet) { ST.loading = true; render(); }
  try {
    const repo = await gh(R());
    ST.branch = repo.default_branch;
    const [tree, cfg, runs] = await Promise.all([
      gh(`${R()}/git/trees/${ST.branch}?recursive=1`),
      gh(`${R()}/contents/${PL[PLAT].cfg}?ref=${ST.branch}`).catch(e => { if (e.status === 404 && SOON()) return {content: textToB64("{}")}; throw e; }),
      gh(`${R()}/actions/runs?per_page=8`).catch(() => ({workflow_runs: []})),
    ]);
    ST.tree = tree.tree; ST.paths = new Set(tree.tree.map(t => t.path)); ST.shas = Object.fromEntries(tree.tree.map(t => [t.path, t.sha]));
    ST.cfg = Object.fromEntries(Object.entries(JSON.parse(b64ToText(cfg.content))).map(([k, v]) => [U(k), v]));
    if (SOON()) ACCOUNTS.forEach(a => { ST.cfg[a] = {...YT_DEFAULT, ...(ST.cfg[a] || {})}; }); ST.runs = runs.workflow_runs || [];
    ST.cfg[LIB] = ST.cfg[LIB] || {}; ST.presets = {}; ST.groups = {};
    if (ST.paths.has(PL[PLAT].groups)) { try { ST.groups = JSON.parse(b64ToText((await gh(`${R()}/contents/${PL[PLAT].groups}?ref=${ST.branch}`)).content)); } catch { ST.groups = {}; } }
    if (ST.paths.has("planner/presets.json")) { try { ST.presets = JSON.parse(b64ToText((await gh(`${R()}/contents/planner/presets.json?ref=${ST.branch}`)).content)); } catch { ST.presets = {}; } }
    await Promise.all(ACCOUNTS.filter(a => ST.paths.has(`state/${D(a)}/stats.json`)).map(async a => {
      try { ST.stats[a] = JSON.parse(b64ToText((await gh(`${R()}/contents/state/${D(a)}/stats.json?ref=${ST.branch}`)).content)); } catch { delete ST.stats[a]; }
    }));
    ST.full = {}; ACCOUNTS.forEach(a => { if (ST.paths.has(`state/${D(a)}/inbox_full.json`)) ST.full[a] = true; });
    await Promise.all(ACCOUNTS.filter(a => ST.paths.has(`state/${D(a)}/posted.json`)).map(async a => {
      try { ST.posted[a] = JSON.parse(b64ToText((await gh(`${R()}/contents/state/${D(a)}/posted.json?ref=${ST.branch}`)).content)); } catch { ST.posted[a] = []; }
    }));
    ST.loading = false; ST.error = null;
  } catch (e) {
    ST.loading = false; ST.error = e.status === 401 ? "Der GitHub-Token ist ungültig oder abgelaufen." : e.status === 404 ? "Repo nicht gefunden oder der Token hat keinen Zugriff darauf." : e.message;
  }
  render();
}
const groupsFile = () => ({path: PL[PLAT].groups, b64: textToB64(JSON.stringify(ST.groups, null, 2) + "\n")});
const cfgText = () => JSON.stringify(Object.fromEntries(Object.entries(ST.cfg).map(([k, v]) => [D(k), v])), null, 2) + "\n";
const cfgFile = () => ({path: PL[PLAT].cfg, b64: textToB64(cfgText())});
function reBM() { if (ST.view === "content") render(); else if (ST.open) renderDrawer(); }
async function moveVideo(acc, id, d, beforeId) {
  const s = accState(acc), ids = s.posts.filter(p => p.video).map(p => p.id), i = ids.indexOf(id); if (i < 0) return;
  ids.splice(i, 1);
  if (beforeId) ids.splice(Math.max(0, ids.indexOf(beforeId)), 0, id);
  else ids.splice(d === "first" ? 0 : Math.max(0, Math.min(ids.length, i + +d)), 0, id);
  ST.cfg[acc].video_reihenfolge = ids;
  await saveCfg(`Steuerzentrale: Video-Reihenfolge ${acc}`); toast("Reihenfolge gespeichert."); render(); if (ST.open === acc) renderDrawer();
}
let VDRAG = null;   // Videos per Ziehen umsortieren
document.addEventListener("dragstart", e => { const t = e.target.closest?.("[data-vdrag]"); VDRAG = t ? t.dataset.vdrag : null; }, true);
document.addEventListener("dragover", e => { if (VDRAG && e.target.closest?.("[data-vdrag]")) e.preventDefault(); });
document.addEventListener("drop", e => { const t = VDRAG && e.target.closest?.("[data-vdrag]"); if (!t || t.dataset.vdrag === VDRAG) { VDRAG = null; return; } e.preventDefault(); const id = VDRAG; VDRAG = null; moveVideo(ST.open, id, 0, t.dataset.vdrag).catch(err => toast(err.message, true)); });
async function saveCfg(msg) {
  await commit([cfgFile()], msg);
}

/* ---------- Oberfläche ---------- */
function toast(msg, err) {
  const t = document.createElement("div"); t.className = "toast" + (err ? " err" : ""); t.innerHTML = icon(err ? "x" : "check") + esc(msg);
  $("#toasts").appendChild(t); setTimeout(() => t.remove(), 4200);
}
async function busy(btn, fn) {
  const html = btn?.innerHTML; if (btn) { btn.disabled = true; btn.innerHTML = icon("loader", "spin") + "<span>Moment …</span>"; }
  try { return await fn(); } catch (e) { toast(e.message || String(e), true); } finally { if (btn) { btn.disabled = false; btn.innerHTML = html; } }
}

function render() {
  const app = $("#app");
  if (!SET.token || !SET.owner || !SET.repo) { app.innerHTML = setupView(); return; }
  $("#repo").textContent = `${SET.owner}/${SET.repo}`;
  try { localStorage.setItem("cd.ui", JSON.stringify({forge: FORGE, plat: PLAT, view: ST.view, acc: ST.cAcc, fview: typeof FG !== "undefined" ? FG.view : "dash"})); } catch {}   // Reload bleibt auf derselben Oberfläche
  document.body.classList.toggle("forge", FORGE);
  document.title = FORGE ? "Autoforge" : "Slidewise – Steuerzentrale";
  const bt = $(".brand"); if (bt) bt.title = FORGE ? "Zurück zu Slidewise" : "Zu Autoforge wechseln";
  const cn = $("footer .cname"); if (cn) cn.textContent = FORGE ? "Autoforge" : "Slidewise";
  if (FORGE) { document.body.dataset.plat = ""; const sw0 = $("#platSw"); if (sw0) sw0.hidden = true; $(".nav") && ($(".nav").style.visibility = "hidden"); $(".refresh-all") && ($(".refresh-all").style.visibility = "hidden"); app.innerHTML = forgeView(); return; }
  document.body.dataset.plat = PLAT || "";
  const sw = $("#platSw"); if (sw) { sw.hidden = !PLAT; sw.innerHTML = PLAT ? `${{tt: LOGO_TT, yt: LOGO_YT, ig: LOGO_IG}[PLAT]}<span>${PN()}</span><em>wechseln</em>` : ""; }
  $(".nav") && ($(".nav").style.visibility = PLAT ? "" : "hidden"); $(".refresh-all") && ($(".refresh-all").style.visibility = PLAT ? "" : "hidden");
  if (!PLAT) { app.innerHTML = choiceView(); return; }
  if (ST.loading && !ST.cfg) { app.innerHTML = `<div class="hero"><div><h1>Lade …</h1></div></div><div class="grid">${"<div class='skel'></div>".repeat(3)}</div>`; return; }
  if (ST.error) { app.innerHTML = `<div class="setup"><h1>Verbindung fehlgeschlagen</h1><p class="lead">${esc(ST.error)}</p><div><button class="btn primary" data-a="settings">${icon("gear")}Einstellungen öffnen</button> <button class="btn" data-a="reload">${icon("refresh")}Nochmal</button></div></div>`; return; }
  document.querySelectorAll("[data-a=view]").forEach(b => b.classList.toggle("on", b.dataset.v === ST.view));
  if (ST.view !== ST.lastView) { ST.lastView = ST.view; app.classList.remove("enter"); void app.offsetWidth; app.classList.add("enter"); clearTimeout(ST.enterT); ST.enterT = setTimeout(() => app.classList.remove("enter"), 900); }
  app.innerHTML = ST.view === "analytics" ? analyticsView() : ST.view === "content" ? contentView() : dashView();
  if (ST.view === "analytics") bindCharts();
  if (ST.open) renderDrawer();
  syncStatsBtn();
}

const LOGO_TT = `<svg class="plogo" viewBox="0 0 24 24" fill="currentColor"><path d="M16.6 3c.4 2.2 1.8 3.7 4 3.9v3.2a7.4 7.4 0 0 1-4-1.2v6.2a6 6 0 1 1-6-6h.4v3.3h-.4a2.7 2.7 0 1 0 2.7 2.7V3z"/></svg>`;
const LOGO_YT = `<svg class="plogo" viewBox="0 0 24 24" fill="currentColor"><path d="M23 7.2a3 3 0 0 0-2.1-2.1C19 4.6 12 4.6 12 4.6s-7 0-8.9.5A3 3 0 0 0 1 7.2 31 31 0 0 0 .5 12a31 31 0 0 0 .5 4.8 3 3 0 0 0 2.1 2.1c1.9.5 8.9.5 8.9.5s7 0 8.9-.5a3 3 0 0 0 2.1-2.1 31 31 0 0 0 .5-4.8 31 31 0 0 0-.5-4.8zM9.7 15.1V8.9l5.8 3.1z"/></svg>`;
const LOGO_IG = `<svg class="plogo" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4.2"/><circle cx="17.4" cy="6.6" r="1.1" fill="currentColor" stroke="none"/></svg>`;
// Refresh Statistics: gesperrt, solange ein Statistik-Lauf wartet/läuft oder seit dem Klick < 3 Minuten vergangen sind
const statsBusy = () => Date.now() - (ST.statsAt || 0) < 180000 || (ST.runs || []).some(r => /statist/i.test(r.name || "") && r.status !== "completed");
function syncStatsBtn() { const b = statsBusy(); document.querySelectorAll("[data-a=statsnow]").forEach(x => { x.disabled = b; x.classList.toggle("pulse", b); x.title = b ? "Wird gerade aktualisiert …" : "Stats, Profilbilder und Namen aller Accounts neu abrufen"; }); if (b) { clearTimeout(ST.statsT); ST.statsT = setTimeout(syncStatsBtn, 15000); } }
function choiceView() {   // Startseite: jedes Mal TikTok, YouTube oder Instagram wählen
  if (!ST.choice) loadChoice();
  const info = p => { const c = ST.choice?.[p]; return c ? `<span class="cact"><i></i>${c.active} ${c.active === 1 ? "aktiver Account" : "aktive Accounts"}</span>` : `<span class="cact sk"></span>`; };
  const card = (p, logo, title) => `<button class="cbig ${p}" data-a="plat" data-p="${p}"><span class="shine"></span>${logo}<b>${title}</b>${info(p)}</button>`;
  return `<div class="choose">
    <div class="chero"><div class="mark big">${icon("logo")}</div><h1>${greeting()}, wohin heute?</h1><p class="lead">Wähle die Plattform. Jede hat ihr eigenes Dashboard, eigene Accounts und eigene Zeitpläne.</p></div>
    <div class="cgrid">
      ${card("tt", LOGO_TT, "TikTok")}
      ${card("yt", LOGO_YT, "YouTube")}
      ${card("ig", LOGO_IG, "Instagram")}
    </div>
    <p class="cfoot">Tipp: Über „wechseln“ oben kommst du jederzeit zurück zur Auswahl, ein Klick aufs Logo öffnet Autoforge.</p></div>`;
}
// forgeView(): siehe forge.js
let forgeBusy = false;
function toggleForge() {   // sauberer Übergang: Kreis-Wipe ab dem Logo, Logo dreht sich ins andere
  if (forgeBusy) return; forgeBusy = true;
  const m = $(".brand .mark")?.getBoundingClientRect(), x = m ? m.left + m.width / 2 : 40, y = m ? m.top + m.height / 2 : 32;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const swap = () => { FORGE = !FORGE; $("#drawer")?.classList.remove("on"); $("#scrim")?.classList.remove("on"); render(); window.scrollTo(0, 0); };
  if (reduce) { swap(); forgeBusy = false; return; }
  const w = document.createElement("div"); w.className = "fwipe " + (FORGE ? "to-sw" : "to-af");
  w.style.setProperty("--x", x + "px"); w.style.setProperty("--y", y + "px");
  document.body.appendChild(w); document.body.classList.add("fswitch");
  requestAnimationFrame(() => w.classList.add("grow"));
  setTimeout(() => { swap(); w.classList.add("fade"); $("#app").classList.add("fin"); }, 480);
  setTimeout(() => { w.remove(); document.body.classList.remove("fswitch"); $("#app").classList.remove("fin"); forgeBusy = false; }, 1050);
}
async function loadChoice() {   // kleine Live-Infos für die Startseite (Accounts aktiv / verbunden)
  ST.choice = {};
  try {
    const repo = await gh(R()), tree = (await gh(`${R()}/git/trees/${repo.default_branch}?recursive=1`)).tree.map(t => t.path);
    const out = {};
    for (const p of Object.keys(PL)) {
      let cfg = {}; try { if (tree.includes(PL[p].cfg)) cfg = JSON.parse(b64ToText((await gh(`${R()}/contents/${PL[p].cfg}?ref=${repo.default_branch}`)).content)); } catch {}
      const keys = Object.keys(cfg).filter(k => /^[SYI]\d+$/.test(k));
      const posts = new Set(tree.filter(t => keys.some(k => t.startsWith(`docs/${k}/posts/`)) || t.startsWith(`docs/${PL[p].lib}/posts/`)).map(t => t.split("/").slice(0, 4).join("/")).filter(t => t.split("/").length === 4));
      out[p] = {active: keys.filter(k => cfg[k]?.enabled).length, connected: keys.filter(k => tree.includes(`state/${k}/token.enc`)).length, posts: posts.size};
    }
    ST.choice = out;
  } catch { ST.choice = {tt: {active: 0, connected: 0}, yt: {active: 0, connected: 0}, ig: {active: 0, connected: 0}}; }
  if (!PLAT) render();
}
function setupView() {
  return `<div class="setup">
    <div class="mark" style="width:46px;height:46px;border-radius:14px">${icon("logo")}</div>
    <h1>Willkommen in deiner Steuerzentrale</h1>
    <p class="lead">Einmal verbinden, dann steuerst du alle Accounts von hier: Bilder hochladen, Captions ändern, Zeiten einstellen und Posts sofort senden.</p>
    <div class="card"><h4>GitHub-Zugang erstellen (einmalig, 2 Minuten)</h4>
      <ol class="steps">
        <li>Öffne <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">github.com → Fine-grained token erstellen</a>.</li>
        <li>Name: <code>Steuerzentrale</code>, Ablauf: z. B. 1 Jahr.</li>
        <li>Bei <b>Repository access</b> „Only select repositories“ → <code>${esc(SET.repo || "slidewise")}</code> wählen.</li>
        <li>Bei <b>Permissions → Repository permissions</b>: <b>Contents</b> = Read and write, <b>Actions</b> = Read and write.</li>
        <li>Unten <b>Generate token</b> klicken und den Token hier einfügen.</li>
      </ol></div>
    <form class="card form" id="setupForm">
      <div class="row2">
        <div class="field"><label>GitHub-Benutzername</label><input class="input" name="owner" value="${esc(SET.owner)}" required></div>
        <div class="field"><label>Repo-Name</label><input class="input" name="repo" value="${esc(SET.repo || "slidewise")}" required></div>
      </div>
      <div class="field"><label>GitHub-Token</label><input class="input" name="token" type="password" placeholder="github_pat_…" required>
        <div class="hint">Wird nur in diesem Browser gespeichert, nirgendwo sonst.</div></div>
      <div class="field"><label>TikTok Client Key <span style="font-weight:400;color:var(--muted)">(optional, zum Verbinden der Accounts)</span></label><input class="input" name="clientKey" value="${esc(SET.clientKey || "")}" placeholder="aus deiner TikTok-Developer-App">
      </div>
      <div><button class="btn accent" type="submit">${icon("check")}Verbinden</button></div>
    </form></div>`;
}

const idBadge = (a, big) => `<div class="badge-id" style="background:${COLORS[ACCOUNTS.indexOf(a)]}${big ? ";width:48px;height:48px;font-size:16px" : ""}">${a}</div>`;
const profileOf = a => ST.stats[a]?.profile || {};
/* Profilbild von TikTok, mit kleinem S1-Abzeichen; ohne Bild das farbige Abzeichen */
function avatar(a, big) {
  const url = profileOf(a).avatar_url;
  if (!url) return idBadge(a, big);
  return `<div class="avatar${big ? " big" : ""}" style="--c:${accColor(a)}"><img src="${esc(url)}" alt="" referrerpolicy="no-referrer" onerror="this.parentNode.classList.add('noimg')"><span class="fb">${a}</span><i>${a}</i></div>`;
}
/* Anzeigename: eigener Name, sonst TikTok-Name; bei eigenem Namen TikTok-Name klein in Klammern dahinter */
function tiktokName(a) { const p = profileOf(a); return p.display_name || (p.username ? "@" + p.username : ""); }
function nameHtml(a) {
  const own = (ST.cfg[a]?.name || "").trim(), tt = tiktokName(a);
  if (own && tt && own !== tt) return `${esc(own)} <span class="ttn">(${esc(tt)})</span>`;
  return esc(own || tt || "Account " + a);
}
function nameText(a) { return (ST.cfg[a]?.name || "").trim() || tiktokName(a) || "Account " + a; }
/* Tagesaufrufe aus dem Verlauf (TikTok liefert nur Gesamtzahlen pro Post) */
function dailyViews(a) {
  const h = (ST.stats[a]?.history || []).filter(x => x.views != null).sort((x, y) => x.date.localeCompare(y.date));
  const out = [];
  for (let i = 1; i < h.length; i++) out.push({date: h[i].date, v: Math.max(0, h[i].views - h[i - 1].views)});
  return out;
}
function todayViews(a) {
  const d = dailyViews(a), today = tzNow().date, last = d[d.length - 1];
  const best = Math.max(0, ...d.slice(-14).map(x => x.v));
  return {today: last && last.date === today ? last.v : (d.length ? 0 : null), best};
}
const sentLast24h = a => (ST.posted[a] || []).filter(p => p.status !== "FAILED" && Date.now() - new Date(p.at).getTime() < 864e5).length;

function dashView() {
  const states = Object.fromEntries(ACCOUNTS.filter(a => ST.cfg[a]).map(a => [a, accState(a)]));
  const active = ACCOUNTS.filter(a => ST.cfg[a]?.enabled);
  const paused = ACCOUNTS.filter(a => ST.cfg[a] && !ST.cfg[a].enabled && states[a].connected);
  const inactive = ACCOUNTS.filter(a => ST.cfg[a] && !ST.cfg[a].enabled && !states[a].connected);
  const today = active.reduce((n, a) => n + states[a].today, 0);
  const stock = active.reduce((n, a) => n + states[a].ready.length, 0);
  const nxt = active.map(a => [a, states[a]]).filter(([, s]) => s.nextH != null).sort((x, y) => x[1].nextH - y[1].nextH)[0];
  const running = ST.runs.some(r => r.status !== "completed");
  return `
  <div class="hero"><div><h1>${greeting()}</h1><p>${active.length ? `${active.length} ${active.length === 1 ? "Account läuft" : "Accounts laufen"}. ${PLAT === "yt" ? "Videos landen privat auf deinem Kanal, du veröffentlichst selbst." : PLAT === "ig" ? "Posts gehen zur geplanten Zeit direkt online (Instagram kennt keine Entwürfe über die Schnittstelle)." : "Entwürfe landen in der TikTok-Inbox, du wählst nur noch den Sound und postest."}` : "Noch kein Account aktiv. Schalte unten einen ein."}</p></div>
    <div class="spacer"></div>
    ${running ? `<span class="pill acc-c">${icon("loader", "spin")} Planer arbeitet gerade</span>` : ""}
    <button class="btn" data-a="reload">${icon("refresh")}Aktualisieren</button></div>
  <div class="stats">
    <div class="stat feature"><div class="k">${icon("clock")}Nächster Entwurf</div><div class="v">${nxt ? esc(nxt[1].nextLabel) : "–"}</div><div class="s">${nxt ? `${nxt[0]}${nxt[1].c.name ? " · " + esc(nxt[1].c.name) : ""}` : "nichts geplant"}</div></div>
    <div class="stat c-ok"><div class="k">${icon("send")}Heute gesendet</div><div class="v">${today}</div><div class="s">${PLAT === "tt" ? "Entwürfe an TikTok" : `Posts zu ${PN()}`}</div></div>
    <div class="stat c-warn"><div class="k">${icon("layers")}Posts im Speicher</div><div class="v">${stock}</div><div class="s">über alle aktiven Accounts</div></div>
    <div class="stat c-pink"><div class="k">${icon("users")}Aktive Accounts</div><div class="v">${active.length}<span style="font-size:15px;color:var(--muted);font-weight:600"> / 10</span></div><div class="s">${active.filter(a => !states[a].connected).length ? `${active.filter(a => !states[a].connected).length} noch nicht verbunden` : "alle verbunden"}</div></div>
  </div>
  <div class="section-h"><h2>Aktive Accounts</h2><span class="count">${active.length}</span></div>
  <div class="grid">${active.map(a => accCard(a, states[a])).join("") || `<div class="panel empty">Noch kein aktiver Account.${paused.length ? " Aktiviere unten einen verbundenen Account." : ""}</div>`}</div>
  ${paused.length ? `<div class="section-h"><h2>Verbunden, pausiert</h2><span class="count">${paused.length}</span></div>
    <div class="grid">${paused.map(a => pausedCard(a, states[a])).join("")}</div>` : ""}
  ${inactive.length ? `<div class="section-h"><h2>Freie Plätze</h2><span class="count">${inactive.length}</span></div>
    <div class="slots">${inactive.map(a => `<div class="slot" data-a="open" data-acc="${a}">${idBadge(a)}${esc(nameText(a) === "Account " + a ? a : nameText(a))}<span style="color:var(--muted);font-weight:500">${icon("plus").replace("<svg", '<svg style="width:15px;height:15px;vertical-align:-3px"')}</span></div>`).join("")}</div>` : ""}
  <div class="section-h"><h2>Aktivität</h2><span class="spacer"></span><a class="btn sm ghost" href="https://github.com/${esc(SET.owner)}/${esc(SET.repo)}/actions" target="_blank" rel="noopener">Alle auf GitHub ${icon("ext")}</a></div>
  <div class="panel">${ST.runs.length ? ST.runs.map(runRow).join("") : `<div class="empty">Noch keine Läufe.</div>`}</div>`;
}
const ACC_COLORS = {S1: "#ff9e85", S2: "#00d2ef", S3: "#e63322", S4: "#7cd66b", S5: "#ffc83d", S6: "#b07cff", S7: "#ff6bb5", S8: "#3d9bff", S9: "#2fc4a5", S10: "#ff8a3d"};
const accColor = a => (PLAT === "ig" ? ["#f58529","#dd2a7b","#8134af","#515bd4","#feda77","#ff6b9a","#b07cff","#3d9bff","#2fc4a5","#ff8a3d"] : PLAT === "yt" ? ["#ff3d3d","#ffb02e","#ff6b9a","#b07cff","#3d9bff","#2fc4a5","#7cd66b","#ff8a3d","#00d2ef","#ffc83d"] : Object.values(ACC_COLORS))[ACCOUNTS.indexOf(a)] || "var(--accent)";
const fqOf = id => { const m = /q_[0-9a-f]{6,}/.exec(id || ""); return m ? m[0] : ""; };   // Forge-Queue-ID aus Post-Ordnernamen
const fqItem = id => { try { const k = fqOf(id); return k && typeof FG !== "undefined" ? (FG.queue || []).find(x => x.id === k) : null; } catch { return null; } };
const postName = p => { const q = fqItem(p.id); return q?.title || p.id.replace(/\.[^.]+$/, ""); };
const vidUrl = p => fqItem(p.id)?.video_url || p.video;
const vidThumb = p => { const k = fqOf(p.id); return k ? `forge-thumbs/${k}.jpg` : ""; };
function greeting() { const h = new Date().getHours(); return h < 11 ? "Guten Morgen" : h < 18 ? "Hallo" : "Guten Abend"; }

function accCard(a, s) {
  const tv = todayViews(a), vpct = tv.today ? Math.max(3, Math.round(100 * tv.today / Math.max(tv.best, tv.today, 1))) : 0;
  const vhint = !s.connected ? "nach dem Verbinden" : tv.today == null ? "Tageswert ab morgen" : tv.best ? `Bester Tag: ${fmt(tv.best)}` : "noch keine Aufrufe";
  const status = !s.connected ? `<span class="pill warn"><i></i>Nicht verbunden</span>`
    : ST.full[a] ? `<span class="pill warn" title="TikTok lehnt neue Entwürfe ab: zu viele unveröffentlichte. Ein paar veröffentlichen, dann erneut senden."><i></i>Inbox voll</span>`
    : !s.ready.length ? `<span class="pill mute"><i></i>Keine Posts</span>` : `<span class="pill ok"><i></i>Aktiv</span>`;
  const last = s.last ? `${s.last.status === "FAILED" ? "Fehler · " : ""}${relTime(s.last.at)}` : "noch keiner";
  return `<div class="acc tinted" style="--ac:${accColor(a)}">
    <div class="acc-h">${avatar(a)}<div class="t"><b>${nameHtml(a)}</b><span>${s.doneCount} / ${s.ready.length} Posts · Runde ${s.runde}</span></div>${status}</div>
    <div class="prog"><div class="row"><span>${icon("play")}Aufrufe heute</span><b>${tv.today == null ? "–" : fmt(tv.today)}</b></div><div class="bar vbar"><div style="width:${vpct}%"></div></div><small class="phint">${esc(vhint)}</small></div>
    ${goalMini(a)}
    <div class="times">${s.hours.map(h => `<span class="time${s.nextH === h || (s.nextH === h + 24) ? " next" : ""}">${String(h).padStart(2, "0")}:00</span>`).join("") || `<span class="time">keine Uhrzeit</span>`}</div>
    <div class="meta"><div><small>Als Nächstes</small><span title="${esc(s.next?.id || "")}">${esc(s.next ? postName(s.next) : "–")}</span></div><div><small>Letzter Entwurf</small><span>${esc(last)}</span></div></div>
    <div class="acc-f">
      ${s.connected ? `<button class="btn sm" data-a="send" data-acc="${a}" ${s.ready.length ? "" : "disabled"}>${icon("send")}Jetzt senden</button>
        <button class="btn sm" data-a="rapid" data-acc="${a}" ${s.ready.length ? "" : "disabled"} title="Mehrere Entwürfe am Stück">${icon("spark")}Rapid Fire</button>` : `<button class="btn sm accent" data-a="connect" data-acc="${a}">${icon("link")}Verbinden</button>`}
      <button class="btn sm icon" data-a="open" data-acc="${a}" data-tab="posts" title="Posts">${icon("img")}</button>
      <button class="btn sm icon" data-a="open" data-acc="${a}" data-tab="settings" title="Einstellungen">${icon("gear")}</button>
    </div></div>`;
}
function pausedCard(a, s) {
  const pr = profileOf(a);
  const who = pr.username ? "@" + pr.username : `Mit ${PN()} verbunden`;
  return `<div class="acc paused">
    <div class="acc-h">${avatar(a)}<div class="t"><b>${nameHtml(a)}</b><span>${esc(who)} · ${s.ready.length} Posts</span></div><span class="pill mute"><i></i>Pausiert</span></div>
    <div class="meta"><div><small>Status</small><span>Verbunden, sendet aber nichts</span></div><div><small>Uhrzeiten</small><span>${s.hours.map(h => String(h).padStart(2, "0") + ":00").join(", ") || "keine"}</span></div></div>
    <div class="acc-f">
      <button class="btn sm accent" data-a="activate" data-acc="${a}">${icon("check")}Aktivieren</button>
      <button class="btn sm" data-a="open" data-acc="${a}" data-tab="posts">${icon("img")}Posts</button>
      <button class="btn sm icon" data-a="open" data-acc="${a}" data-tab="settings" title="Einstellungen">${icon("gear")}</button>
    </div></div>`;
}
function runRow(r) {
  const busyR = r.status !== "completed", ok = r.conclusion === "success";
  const cls = busyR ? "busy" : ok ? "ok" : r.conclusion === "skipped" || r.conclusion === "cancelled" ? "mute" : "err";
  const ic = busyR ? icon("loader", "spin") : ok ? icon("check") : icon("x");
  const ev = {schedule: "automatisch", workflow_dispatch: "manuell gestartet", push: "nach Upload"}[r.event] || r.event;
  return `<a class="run" href="${esc(r.html_url)}" target="_blank" rel="noopener" style="color:inherit;text-decoration:none"><div class="ico ${cls}">${ic}</div>
    <div class="n"><b>${esc(r.name)}</b><span>${esc(ev)}${!busyR && !ok ? " · fehlgeschlagen, klicken für Details" : ""}</span></div><time>${relTime(r.created_at)}</time></a>`;
}

/* ---------- Drawer ---------- */
const DR = {queue: [], mode: "single", confirmDel: false, batch: null};
const newBatch = () => ({slides: 2, theme: "", pairing: "name", preset: "", marks: {}, posts: [], rest: [], sel: null, save: false});
function openDrawer(acc, tab) { const cu = $("#cUp"); if (cu) cu.innerHTML = `<div class="hint">Upload ist gerade im Account-Fenster offen.</div>`; ST.open = acc; ST.tab = tab || (ST.cfg[acc].enabled ? "posts" : "settings"); DR.queue = []; renderDrawer(); $("#drawer").classList.add("on"); $("#scrim").classList.add("on"); }
function closeDrawer() { ST.open = null; $("#drawer").classList.remove("on"); $("#scrim").classList.remove("on"); if (ST.view === "content") { DR.queue = []; DR.batch = null; render(); } }
function renderDrawer() {
  const a = ST.open, s = accState(a);
  $("#drawer").innerHTML = `
    <div class="drawer-h">${avatar(a, true)}<div class="t" style="flex:1;min-width:0"><b>${nameHtml(a)}</b><span>${s.connected ? `Mit ${PN()} verbunden` : `Noch nicht mit ${PN()} verbunden`} · ${s.ready.length} Posts</span></div>
      <button class="btn icon ghost" data-a="close" title="Schließen">${icon("x")}</button></div>
    <div class="tabs"><button class="tab ${ST.tab === "posts" ? "on" : ""}" data-a="tab" data-tab="posts">Posts</button><button class="tab ${ST.tab === "settings" ? "on" : ""}" data-a="tab" data-tab="settings">Einstellungen</button></div>
    <div class="drawer-b">${ST.tab === "posts" ? postsTab(a, s) : settingsTab(a, s)}</div>`;
  if (ST.tab === "posts") loadCaptions(a, s);
}
function uploadBox() {
  const names = [];
  return `${names.length ? `<div class="prebar"><label for="prePreset">Batch-Vorlage für die nächsten Bilder</label><select class="input" id="prePreset"><option value="">Keine, selbst entscheiden</option>${names.map(n => `<option ${n === DR.prePreset ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></div>` : ""}
    <label class="drop" id="drop"><input type="file" id="files" accept="image/*,.heic,.heif,video/*,.mp4,.mov,.webm" multiple hidden>
      ${icon("upload")}<b>Bilder oder Videos hierher ziehen oder klicken</b><span>JPG, PNG, WEBP, iPhone-Fotos oder Videos (MP4, MOV, bis 95 MB). Videos werden sofort hochgeladen und als eigener Post geplant.</span></label>
    <div class="queue ${DR.queue.length ? "on" : ""}" id="queue">${queueView()}</div>`;
}
function postsTab(a, s) {
  return `${uploadBox()}
    <div class="toolbar"><h3>Reihenfolge</h3><span class="muted">${s.ready.length ? `Runde ${s.runde} · ${s.doneCount} von ${s.ready.length} gesendet` : "Noch keine Posts"}</span>
      ${s.posts.length ? `<span class="spacer"></span><button class="btn sm ghost" data-a="archall">${icon("layers")}Alle archivieren</button><button class="btn sm ghost danger" data-a="delall">${icon("trash")}Alle löschen</button>` : ""}</div>
    <div class="posts">${s.posts.filter(p => !(p.video && s.done.has(p.id))).map((p, i) => postTile(p, i, s)).join("") || `<div class="empty" style="grid-column:1/-1">Lade oben die ersten Bilder hoch.</div>`}</div>
    ${s.posts.some(p => p.video && s.done.has(p.id)) ? `<div class="toolbar" style="margin-top:22px"><h3>Gepostet</h3><span class="muted">${s.posts.filter(p => p.video && s.done.has(p.id)).length} Videos, getrennt von der Reihenfolge oben</span></div>
    <div class="posts">${s.posts.filter(p => p.video && s.done.has(p.id)).map((p, i) => postTile(p, i, s)).join("")}</div>` : ""}`;
}
function queueView() {
  if (!DR.queue.length) return "";
  return `<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px"><b style="flex:1">${DR.queue.length} ${DR.queue.length === 1 ? "Bild" : "Bilder"} bereit</b>
      ${DR.queue.length > 1 ? `<div class="seg"><button class="${DR.mode === "single" ? "on" : ""}" data-a="mode" data-m="single">Jedes Bild ein Post</button><button class="${DR.mode === "carousel" ? "on" : ""}" data-a="mode" data-m="carousel">Alle als Slides</button><button class="${DR.mode === "batch" ? "on" : ""}" data-a="mode" data-m="batch">Batch</button></div>` : ""}</div>
    ${DR.mode === "batch" && DR.queue.length > 1 ? batchView() : `<div class="thumbs">${DR.queue.map((f, i) => `<div style="background-image:url('${f.url}')" data-qt="${i}" draggable="true" title="Ziehen zum Verschieben">${DR.mode === "carousel" ? i + 1 : ""}<button class="qx" data-a="qdel" data-i="${i}" title="Entfernen">${icon("x")}</button></div>`).join("")}</div>`}
    <div class="field" style="margin-top:12px"><label>Eigene Caption <span style="font-weight:400;color:var(--muted)">(optional, sonst schreibt der Planer sie)</span></label>
      <input class="input" id="qTitle" placeholder="Titel / Hook"><textarea class="textarea" id="qDesc" style="margin-top:8px;min-height:70px" placeholder="Beschreibung mit #hashtags"></textarea>
      ${DR.mode !== "carousel" && DR.queue.length > 1 ? `<div class="hint">Gilt für alle ${DR.queue.length} Posts. Leer lassen für automatische, abwechslungsreiche Captions.</div>` : ""}</div>
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px"><button class="btn" data-a="qclear">Abbrechen</button><button class="btn accent" data-a="upload">${icon("upload")}Hochladen</button></div>`;
}
/* ---------- Batch: viele Bilder → viele Karussells ---------- */
/* Zwei Fingerabdrücke pro Bild:
   lay = Aufbau (wo sind Kanten/Text/Kästen), unabhängig von der Farbe → erkennt, welche Slide es ist
   col = Farben (12×12) → erkennt, welche Slides zusammengehören (gleiches Motiv/Hintergrund) */
function featureOf(url) {
  return new Promise(res => {
    const img = new Image();
    img.onload = () => { try {
      const c = document.createElement("canvas"), x = c.getContext("2d", {willReadFrequently: true});
      const px = (W, H) => { c.width = W; c.height = H; x.drawImage(img, 0, 0, W, H); return x.getImageData(0, 0, W, H).data; };
      const z = v => { const m = v.reduce((s, a) => s + a, 0) / v.length, sd = Math.sqrt(v.reduce((s, a) => s + (a - m) ** 2, 0) / v.length) || 1; return v.map(a => Math.round(100 * (a - m) / sd) / 100); };
      const gray = (d, n) => { const g = new Float32Array(n); for (let i = 0; i < n; i++) g[i] = 0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2]; return g; };
      let d = px(12, 12); const col = []; for (let i = 0; i < d.length; i += 4) col.push(d[i], d[i + 1], d[i + 2]);
      const CW = 6, CH = 8;
      // 1) Kanten (Text, Kästen, Ränder) in 6×8 Feldern
      let W = 72, H = 128; d = px(W, H); let g = gray(d, W * H); const edge = new Array(CW * CH).fill(0);
      for (let y = 1; y < H - 1; y++) for (let xx = 1; xx < W - 1; xx++) { const gx = g[y * W + xx + 1] - g[y * W + xx - 1], gy = g[(y + 1) * W + xx] - g[(y - 1) * W + xx];
        edge[Math.floor(y * CH / H) * CW + Math.floor(xx * CW / W)] += Math.sqrt(gx * gx + gy * gy); }
      // 2) Unruhe (Streuung der Helligkeit) pro Feld
      W = 36; H = 64; d = px(W, H); g = gray(d, W * H); const sum = new Array(CW * CH).fill(0), sq = new Array(CW * CH).fill(0), cnt = new Array(CW * CH).fill(0);
      for (let y = 0; y < H; y++) for (let xx = 0; xx < W; xx++) { const k = Math.floor(y * CH / H) * CW + Math.floor(xx * CW / W), v = g[y * W + xx]; sum[k] += v; sq[k] += v * v; cnt[k]++; }
      const vari = sum.map((s, k) => Math.sqrt(Math.max(0, sq[k] / cnt[k] - (s / cnt[k]) ** 2)));
      // 3) Farbigkeit pro Feld (weiße/schwarze Kästen sind farblos)
      d = px(CW, CH); const sat = []; for (let i = 0; i < d.length; i += 4) sat.push(Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]));
      res({col, lay: [...z(edge), ...z(vari), ...z(sat)]});
    } catch { res(null); } };
    img.onerror = () => res(null); img.src = url;
  });
}
const dist = (a, b) => { if (!a || !b || a.length !== b.length) return Infinity; let s = 0; for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; s += d * d; } return s; };
/* Muster pro Slide-Position: markierte Bilder, sonst die der Vorlage */
function batchProtos() {
  const B = DR.batch, P = {};
  for (let k = 1; k <= B.slides; k++) {
    const marked = DR.queue.filter((q, i) => B.marks[i] === k).map(q => q.feat?.lay).filter(Boolean);
    P[k] = marked.length ? marked : (ST.presets[B.preset]?.beispiele?.[k] || []);
  }
  return P;
}
function batchSort() {
  const B = DR.batch, P = batchProtos(), fname = q => q.file.webkitRelativePath || q.file.name, byName = (x, y) => fname(DR.queue[x]).localeCompare(fname(DR.queue[y]), "de", {numeric: true});
  const groups = {}; for (let k = 1; k <= B.slides; k++) groups[k] = [];
  const ready = Object.values(P).every(p => p.length);
  if (!ready) {   // keine Beispiele markiert: Reihenfolge wie reingezogen, je B.slides Bilder = ein Post
    const seq = [...(B.order || []).filter(i => i < DR.queue.length), ...DR.queue.map((_, i) => i).filter(i => !(B.order || []).includes(i))];
    B.posts = []; for (let i = 0; i + B.slides <= seq.length; i += B.slides) B.posts.push(seq.slice(i, i + B.slides));
    B.rest = seq.slice(B.posts.length * B.slides); B.ready = false; return;
  }
  const idx = DR.queue.map((_, i) => i).sort(byName);
  if (ready) {
    // Start: Mittelwert der Beispiele; dann 8 Runden verfeinern. Jede Slide-Position bekommt gleich viele Bilder.
    const K = B.slides, mean = vs => vs[0].map((_, j) => vs.reduce((s, v) => s + v[j], 0) / vs.length);
    let cent = {}; for (let k = 1; k <= K; k++) cent[k] = mean(P[k]);
    const cap = Math.ceil(idx.length / K);
    for (let it = 0; it < 8; it++) {
      for (let k = 1; k <= K; k++) groups[k] = [];
      idx.forEach(i => { if (B.marks[i]) groups[B.marks[i]].push(i); });
      const pairs = [];
      idx.forEach(i => { if (B.marks[i]) return; for (let k = 1; k <= K; k++) pairs.push([dist(DR.queue[i].feat?.lay, cent[k]), i, k]); });
      pairs.sort((x, y) => x[0] - y[0]);
      const done = new Set();
      for (const [, i, k] of pairs) if (!done.has(i) && groups[k].length < cap) { groups[k].push(i); done.add(i); }
      idx.forEach(i => { if (!B.marks[i] && !done.has(i)) groups[1].push(i); });   // ohne Fingerabdruck (z. B. HEIC)
      for (let k = 1; k <= K; k++) { const vs = groups[k].map(i => DR.queue[i].feat?.lay).filter(Boolean); if (vs.length) cent[k] = mean(vs); }
    }
    for (let k = 1; k <= K; k++) groups[k].sort(byName);
  } else {   // noch keine Beispiele: einfach der Reihe nach (1, 2, 1, 2, …)
    idx.forEach((i, n) => groups[(n % B.slides) + 1].push(i));
  }
  const n = Math.min(...Object.values(groups).map(g => g.length));
  const posts = groups[1].slice(0, n).map(i => [i]), used = new Set(posts.map(p => p[0]));
  for (let k = 2; k <= B.slides; k++) {
    let cand = groups[k].slice();
    if (B.pairing === "motiv" && ready) {   // zusammengehörige Slides: jeweils das ähnlichste Bild dazu
      const pairs = [];
      posts.forEach((p, pi) => cand.forEach(c => pairs.push([dist(DR.queue[p[0]].feat?.col, DR.queue[c].feat?.col), pi, c])));
      pairs.sort((x, y) => x[0] - y[0]);
      const taken = new Set();
      for (const [, pi, c] of pairs) { if (posts[pi].length === k - 1 && !taken.has(c)) { posts[pi].push(c); taken.add(c); } }
      cand = cand.filter(c => !taken.has(c));
    } else {
      posts.forEach(p => { if (cand.length) p.push(cand.shift()); });
    }
  }
  B.posts = posts.filter(p => p.length === B.slides);
  B.posts.flat().forEach(i => used.add(i));
  B.rest = DR.queue.map((_, i) => i).filter(i => !used.has(i));
  B.ready = ready;
}
function batchView() {
  const B = DR.batch, names = Object.keys(ST.presets || {});
  if (!B.frozen) batchSort();
  const missing = []; for (let k = 1; k <= B.slides; k++) if (!batchProtos()[k].length) missing.push(k);
  const th = i => `<div class="bt ${B.sel === i ? "sel" : ""}" data-a="bsel" data-i="${i}" data-bt="${i}" draggable="true" style="background-image:url('${DR.queue[i].url}')">${B.marks[i] ? `<b class="mk">★ ${B.marks[i]}</b>` : ""}<button class="qx" data-a="qdel" data-i="${i}" title="Entfernen">${icon("x")}</button></div>`;
  return `<div class="batch">
    <div class="bgrid">
      <div class="field"><label>Slides pro Post</label><select class="input" id="bSlides">${[2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => `<option ${n === B.slides ? "selected" : ""}>${n}</option>`).join("")}</select></div>
      <div class="field"><label>Thema</label><input class="input" id="bTheme" value="${esc(B.theme)}" placeholder="z. B. luftpolsterfolie"></div>
      <div class="field"><label>Zusammenstellen</label><select class="input" id="bPair"><option value="name" ${B.pairing === "name" ? "selected" : ""}>Nach Dateinamen</option><option value="motiv" ${B.pairing === "motiv" ? "selected" : ""}>Nach Farben (Test)</option></select></div>
    </div>
    <div class="hint" style="margin:2px 0 10px">${missing.length
      ? `${icon("check")} <b>${B.posts.length} Posts</b> mit je ${B.slides} Slides, in der Reihenfolge wie reingezogen (Bild 1–${B.slides} = Post 1 usw.)${B.rest.length ? `, ${B.rest.length} übrig` : ""}. Bilder ziehen oder zwei nacheinander anklicken zum Tauschen. Durcheinander? Ein Bild anklicken und als Beispiel für jede Slide markieren, dann sortiert Slidewise automatisch.`
      : `${icon("check")} Sortiert: <b>${B.posts.length} Posts</b> mit je ${B.slides} Slides${B.rest.length ? `, <b>${B.rest.length}</b> ${B.rest.length === 1 ? "Bild passt" : "Bilder passen"} nicht auf (unten)` : ""}. Zum Tauschen zwei Bilder nacheinander anklicken.`}</div>
    ${B.sel != null ? `<div class="bmark">Ausgewähltes Bild ist ${[...Array(B.slides)].map((_, k) => `<button class="btn sm ${B.marks[B.sel] === k + 1 ? "accent" : ""}" data-a="bmark" data-k="${k + 1}">Slide ${k + 1}</button>`).join("")}<button class="btn sm ghost" data-a="bmark" data-k="0">kein Beispiel</button></div>` : ""}
    <div class="bposts">${B.posts.map((p, n) => `<div class="bpost"><span>${n + 1}</span>${p.map(th).join("")}</div>`).join("")}</div>
    ${B.rest.length ? `<div class="toolbar" style="margin-top:12px"><h3>Übrig</h3><span class="muted">werden nicht hochgeladen</span></div><div class="bposts"><div class="bpost rest">${B.rest.map(th).join("")}</div></div>` : ""}
  </div>`;
}
const presetName = () => { const B = DR.batch; return B.preset || `${B.theme || "Batch"} · ${B.slides} Slides`; };
function batchClick(i) {
  const B = DR.batch;
  if (B.sel == null) { B.sel = i; }
  else if (B.sel === i) { B.sel = null; }
  else {   // zwei Bilder angeklickt → Plätze tauschen, danach bleibt die Aufteilung so
    const lists = [...B.posts, B.rest], find = x => { for (const l of lists) { const j = l.indexOf(x); if (j >= 0) return [l, j]; } };
    const [la, ja] = find(B.sel), [lb, jb] = find(i); la[ja] = i; lb[jb] = B.sel;
    B.frozen = true; B.sel = null; B.order = [...B.posts.flat(), ...B.rest];
  }
  $("#queue").innerHTML = queueView();
}
/* ---------- Content-Seite: Gruppen + Batches ---------- */
const groupsOf = k => Object.entries(ST.groups || {}).filter(([, g]) => !g.ausgeblendet && (g.batches || []).includes(k)).map(([n]) => n);
function allThemes() {   // Batch -> {Bibliothek: Anzahl Posts}
  const m = new Map();
  batchesOf(LIB, true).forEach(b => m.set(b.key, {Bibliothek: b.posts.length}));
  return m;
}
function groupCard(n, g, th) {
  const posts = (g.batches || []).reduce((t, k) => t + Object.values(th.get(k) || {}).reduce((x, y) => x + y, 0), 0);
  const accs = ACCOUNTS.filter(a => ST.cfg[a]?.enabled || ST.paths.has(`state/${D(a)}/token.enc`) || ST.cfg[a]?.gruppe === n);
  return `<div class="gcard" data-gdrop="${esc(n)}" data-gdrag="${esc(n)}" draggable="true">
    <div class="gh"><span class="bgrip" title="Gruppe auf einen Account ziehen">⋮⋮</span><div><b>${esc(n)}</b><span>${(g.batches || []).length} Batches · ${posts} Posts</span></div><span class="spacer"></span>
      <button class="btn sm icon ghost" data-a="gedit" data-n="${esc(n)}" title="Bearbeiten">✎</button>
      <button class="btn sm icon ghost" data-a="ghide" data-n="${esc(n)}" title="Ausblenden">${icon("eye-off")}</button>
      <button class="btn sm icon ghost danger" data-a="gdel" data-n="${esc(n)}" title="Gruppe löschen (Batches bleiben, zweimal klicken)">${icon("trash")}</button></div>
    <div class="gbat">${(g.batches || []).map(k => `<span class="gchip" style="--hc:${hueOf(k)}" draggable="true" data-gchip="${esc(k)}" data-from="${esc(n)}">${esc(k)}<em>${Object.values(th.get(k) || {}).reduce((x, y) => x + y, 0)}</em><button data-a="gout" data-n="${esc(n)}" data-k="${esc(k)}" title="Aus der Gruppe nehmen">×</button></span>`).join("") || `<span class="muted">Batch hierher ziehen oder über ✎ hinzufügen.</span>`}</div>
    <div class="gacc"><span class="muted">Postet auf:</span>${accs.map(a => `<button class="gaccb ${ST.cfg[a]?.gruppe === n ? "on" : ""}" data-a="gacc" data-n="${esc(n)}" data-acc="${a}" title="${esc(nameText(a))}">${avatar(a)}${a}</button>`).join("") || `<span class="muted">noch kein Account aktiv</span>`}<span class="spacer"></span><button class="gmode ${g.reihe ? "seq" : ""}" data-a="gseq" data-n="${esc(n)}" title="${g.reihe ? "Posts gehen nach Ordnernummer raus, Teil 1 immer vor Teil 2. Klicken für zufällig." : "Posts gehen zufällig gemischt raus. Klicken für der Reihe nach (Teil 1 vor Teil 2)."}">${g.reihe ? "1→2 Der Reihe nach" : "⤨ Zufällig"}</button></div>
  </div>`;
}
function contentView() {
  ST.cAcc = LIB;
  const th = allThemes(), gs = Object.entries(ST.groups || {}), vis = gs.filter(([, g]) => !g.ausgeblendet), hid = gs.filter(([, g]) => g.ausgeblendet);
  const s = accState(LIB), accs = ACCOUNTS.filter(a => ST.cfg[a] && (ST.cfg[a].enabled || ST.paths.has(`state/${D(a)}/token.enc`) || ST.cfg[a].gruppe));
  const old = ACCOUNTS.map(a => [a, batchesOf(a, true)]).filter(([, l]) => l.length);
  return `<div class="hero"><div><h1>Content</h1><p>Batches liegen in der Bibliothek. Pack sie in Gruppen und zieh eine Gruppe auf einen Account: Die Posts werden auf alle Accounts der Gruppe aufgeteilt, jeder Post geht nur an einen Account. Pro Gruppe wählst du „Zufällig“ oder „Der Reihe nach“ (Teil 1 vor Teil 2).</p></div><div class="spacer"></div>
      <button class="btn accent" data-a="gedit">${icon("plus")}Neue Gruppe</button></div>
    <div class="section-h"><h2>Gruppen</h2><span class="count">${vis.length}</span></div>
    ${vis.length ? `<div class="ggrid">${vis.map(([n, g]) => groupCard(n, g, th)).join("")}</div>` : `<div class="panel empty">Noch keine Gruppen. Leg eine an und zieh Batches aus der Bibliothek hinein.</div>`}
    ${hid.length ? `<details class="ghid"><summary>Ausgeblendet (${hid.length})</summary>${hid.map(([n, g]) => `<div class="prow"><b>${esc(n)}</b><span>${(g.batches || []).length} Batches · nicht sichtbar und werden nicht gepostet</span><span class="spacer"></span>
        <button class="btn sm" data-a="ghide" data-n="${esc(n)}">${icon("eye")}Einblenden</button><button class="btn sm icon ghost danger" data-a="gdel" data-n="${esc(n)}" title="Gruppe löschen (zweimal klicken)">${icon("trash")}</button></div>`).join("")}</details>` : ""}
    <div class="section-h"><h2>Accounts</h2><span class="count">${accs.length}</span><span class="muted" style="font-size:13px">Gruppe oder einzelnen Batch mit ⋮⋮ auf einen Account ziehen · Reihenfolge per Ziehen ändern</span></div>
    <div class="agrid">${accs.map(planCard).join("") || `<div class="panel empty">Noch kein Account aktiv.</div>`}</div>
    <div class="section-h"><h2>Batches</h2><span class="count">${batchesOf(LIB).length}</span><span class="muted" style="font-size:13px">Bibliothek · mit ⋮⋮ in eine Gruppe oder auf einen Account ziehen</span></div>
    <div class="cwide">${batchesOf(LIB, true).length ? batchesTab(LIB, s) : `<div class="panel empty">Noch keine Batches in der Bibliothek. Lade unten welche hoch${old.length ? " oder hol deine bisherigen Batches aus den Accounts (ganz unten)" : ""}.</div>`}</div>
    <div class="section-h"><h2>Neue Batches hochladen</h2><span class="count">in die Bibliothek</span></div>
    <div class="cup" id="cUp">${ST.open ? `<div class="hint">Upload ist gerade im Account-Fenster offen.</div>` : uploadBox()}</div>
    ${archiveSection()}
    ${old.length ? `<details class="ghid" style="margin-top:22px" ${old.length ? "open" : ""}><summary>Batches direkt in den Accounts (${old.reduce((t, [, l]) => t + l.length, 0)})</summary>
      <div class="hint" style="margin:8px 0">Diese Batches liegen noch fest in einem Account und posten nur dort. In die Bibliothek holen, um sie über Gruppen zu verteilen.</div>
      ${old.map(([a, l]) => l.map(b => `<div class="prow">${avatar(a)}<span class="othumbs">${b.posts.slice(0, 3).map(p => `<i style="${p.images[0] ? `background-image:url('${rawUrl(p.images[0], ST.shas[p.images[0]])}')` : ""}"></i>`).join("")}</span><b>${esc(b.key)}</b><span>${b.posts.length} Posts</span><span class="spacer"></span>
        <button class="btn sm" data-a="tolib" data-acc="${a}" data-k="${esc(b.key)}">In die Bibliothek</button></div>`).join("")).join("")}</details>` : ""}`;
}
function archiveSection() {
  const list = ACCOUNTS.flatMap(a => postsFor(a, true).map(p => ({a, p})));
  return `<div class="section-h"><h2>Archiv</h2><span class="count">${list.length}</span><span class="muted" style="font-size:13px">Archivierte Clips werden nicht gepostet. Zurückholen oder endgültig löschen.</span></div>
    ${list.length ? `<div class="panel">${list.map(({a, p}) => `<div class="prow">${avatar(a)}<span class="othumbs"><i style="${p.images[0] ? `background-image:url('${rawUrl(p.images[0], ST.shas[p.images[0]])}')` : p.video && vidThumb(p) ? `background-image:url('${vidThumb(p)}')` : ""}"></i></span><b>${esc(p.id)}</b><span>${esc(nameText(a))}${p.video ? " · Video" : ""}</span><span class="spacer"></span>
      <button class="btn sm" data-a="unarch" data-acc="${a}" data-id="${esc(p.id)}">${icon("refresh")}Zurückholen</button><button class="btn sm ghost danger" data-a="archdel" data-acc="${a}" data-id="${esc(p.id)}">${icon("trash")}Löschen</button></div>`).join("")}</div>` : `<div class="panel empty">Noch nichts archiviert. Im Post-Fenster eines Clips auf „Archivieren“ klicken.</div>`}`;
}
function planCard(a) {   // Account mit seiner Reihenfolge: Gruppe + einzelne Batches, von oben nach unten
  const c = ST.cfg[a], items = planItems(c), n = libFor(a).length, th = allThemes();
  const cnt = k => Object.values(th.get(k) || {}).reduce((x, y) => x + y, 0);
  return `<div class="acard plan tinted" style="--ac:${accColor(a)}" data-adrop="${a}">
    <div class="ph">${avatar(a)}<div><b>${nameHtml(a)}</b><span>${items.length ? `${n} ${n === 1 ? "Post" : "Posts"} zugeteilt` : "noch nichts zugewiesen"}${c.enabled ? "" : " · pausiert"}</span></div></div>
    ${items.length ? `<ol class="plist">${items.map((it, i) => `<li class="pitem ${it.t}" draggable="true" data-pitem="${a}|${i}"><span class="bgrip">⋮⋮</span><em>${i + 1}</em>
      ${it.t === "g" ? `<b>${icon("layers")}${esc(it.k)}</b><small>Gruppe · ${ST.groups[it.k]?.reihe ? "der Reihe nach" : "zufällig"}</small><button data-a="gacc" data-n="${esc(it.k)}" data-acc="${a}" title="Gruppe entfernen">×</button>`
        : `<b>${esc(it.k)}</b><small>Batch · 1→${cnt(it.k)}</small><button data-a="pdel" data-k="${esc(it.k)}" data-acc="${a}" title="Batch entfernen">×</button>`}</li>`).join("")}</ol>`
      : `<div class="pempty">Gruppe oder Batch hierher ziehen</div>`}
  </div>`;
}
async function savePlan(a, items, msg) {   // Reihenfolge → cfg.direkt + cfg.gruppe_pos
  const c = ST.cfg[a], gi = items.findIndex(it => it.t === "g");
  c.direkt = items.filter(it => it.t === "b").map(it => it.k); if (!c.direkt.length) delete c.direkt;
  if (gi > 0) c.gruppe_pos = gi; else delete c.gruppe_pos;
  await saveCfg(msg); render();
}
function groupModal(n) {
  const g = n ? ST.groups[n] : {batches: []}, th = allThemes(), hidden = hiddenThemes();
  const keys = [...th.keys()].sort();
  $("#modal").innerHTML = `<div class="box wide"><div class="mh"><b>${n ? `Gruppe „${esc(n)}“ bearbeiten` : "Neue Gruppe"}</b><button class="btn icon ghost" data-a="mclose">${icon("x")}</button></div>
    <form class="mb" id="gForm" data-old="${esc(n || "")}">
      <div class="field"><label>Name</label><input class="input" name="gname" value="${esc(n || "")}" placeholder="z. B. Quiz-Mix, Satisfying" required></div>
      <label class="gpi" style="margin-bottom:14px"><input type="checkbox" name="greihe" ${g.reihe ? "checked" : ""}><span><b>Der Reihe nach</b><em>Posts nach Ordnernummer statt zufällig. Teil 1 kommt immer vor Teil 2, beide Teile landen auf demselben Account.</em></span></label>
      <div class="field"><label>Batches <span style="font-weight:400;color:var(--muted)">(alle Accounts)</span></label>
        <div class="gpick">${keys.map(k => `<label class="gpi"><input type="checkbox" name="gb" value="${esc(k)}" ${(g.batches || []).includes(k) ? "checked" : ""}><span><b>${esc(k)}</b><em>${Object.entries(th.get(k)).map(([a, c]) => `${a}: ${c}`).join(" · ")}${hidden.has(k) ? " · ausgeblendet" : ""}</em></span></label>`).join("") || `<span class="muted">Noch keine Batches hochgeladen.</span>`}</div></div>
      <div style="display:flex;gap:8px;justify-content:flex-end"><button type="button" class="btn" data-a="mclose">Abbrechen</button><button class="btn accent" type="submit">${icon("check")}Speichern</button></div>
    </form></div>`;
  $("#modal").classList.add("on"); $("#gForm [name=gname]").focus();
}
async function moveBatch(from, to, key) {
  if (from === to) return;
  const b = batchesOf(from, true).find(x => x.key === key); if (!b) return;
  let n = nextPrefix(to); const files = [], pre = `docs/${D(from)}/posts/`, npre = `docs/${D(to)}/posts/`;
  for (const p of b.posts) {
    const nid = String(n++).padStart(3, "0") + stemOf(p.id).replace(/^\d+/, "");
    for (const path of p.all.filter(x => ST.paths.has(x))) files.push({path: npre + nid + path.slice((pre + stemOf(p.id)).length), sha: ST.shas[path]}, {path, del: true});
  }
  const cf = ST.cfg[from], ct = ST.cfg[to] || (ST.cfg[to] = {});
  if (cf.batches?.[key]) { ct.batches = ct.batches || {}; ct.batches[key] = {...cf.batches[key], ...(ct.batches[key] || {})}; delete cf.batches[key]; }
  files.push(cfgFile());
  await commit(files, `Steuerzentrale: Batch ${key} von ${from} nach ${to} verschoben`);
  toast(to === LIB ? `„${key}“ liegt jetzt in der Bibliothek.` : `„${key}“ ist jetzt bei ${to}.`); BM.open = null; await load(true);
}
/* ---------- Batch-Manager ---------- */
const BM = {open: null, sel: null, ren: null, pren: null};
function batchesTab(a, s) {
  const c = s.c, list = batchesOf(a), themes = Object.fromEntries((ST.stats[a]?.themes || []).map(r => [r.theme, r]));
  if (BM.open && list.some(b => b.key === BM.open)) return batchDetail(a, s, list.find(b => b.key === BM.open));
  return `
    <div class="blist">${list.map((b, i) => {
      const sent = b.posts.filter(p => s.done.has(p.id)).length, slides = Math.max(...b.posts.map(p => p.images.length || 1)), th = themes[b.key];
      const outside = activeGroup(c) && !(activeGroup(c).batches || []).includes(b.key);
      return `<div style="--hc:${hueOf(b.key)}" class="bcard ${b.conf.pausiert || outside ? "off" : ""}" draggable="true" data-drag="${esc(b.key)}" ${outside ? `title="Nicht in der Gruppe dieses Accounts"` : ""}>
        <span class="bgrip" title="Ziehen: auf eine Gruppe oder einen Account">⋮⋮</span>
        <div class="bthumbs" data-a="bopen" data-k="${esc(b.key)}">${b.posts.slice(0, 5).map(p => `<span style="${p.images[0] ? `background-image:url('${rawUrl(p.images[0], ST.shas[p.images[0]])}')` : ""}"></span>`).join("")}${b.posts.length > 5 ? `<em>+${b.posts.length - 5}</em>` : ""}</div>
        <div class="binfo">
          ${BM.ren === b.key ? `<div class="bren"><input class="input" id="bRenIn" value="${esc(b.key)}"><button class="btn sm accent" data-a="brengo" data-k="${esc(b.key)}">${icon("check")}</button><button class="btn sm ghost" data-a="brenx">${icon("x")}</button></div>`
            : `<b data-a="bopen" data-k="${esc(b.key)}">${esc(b.key)}</b>`}
          ${groupsOf(b.key).length ? `<span class="bgr">${groupsOf(b.key).map(n => `<i>${esc(n)}</i>`).join("")}</span>` : ""}
          <span>${b.posts.length} Posts · ${slides} ${slides === 1 ? "Slide" : "Slides"} · ${sent} gesendet${th ? ` · Ø ${fmt(th.avg_views)} Aufrufe · ${String(th.er).replace(".", ",")} %` : ""}</span></div>
        <div class="bact">
          <label class="switch" title="${b.conf.pausiert ? "Pausiert" : "Aktiv"}"><input type="checkbox" data-bpause="${esc(b.key)}" ${b.conf.pausiert ? "" : "checked"}><span></span></label>
          <button class="btn sm icon ghost" data-a="bren" data-k="${esc(b.key)}" title="Umbenennen">✎</button>

          <button class="btn sm icon ghost danger" data-a="bdel" data-k="${esc(b.key)}" title="Batch löschen">${icon("trash")}</button>
        </div></div>`;
    }).join("") || `<div class="panel empty">Noch keine Batches. Lade im Tab „Posts“ Bilder hoch.</div>`}</div>
    <div class="hint" style="margin-top:6px">Ein Batch entsteht aus dem Ordnernamen, z. B. „001_luftpolsterfolie_01“ gehört zum Batch „luftpolsterfolie“. Schalter aus = pausiert. Neue Batches lädst du unten hoch.</div>
`;
}
function batchDetail(a, s, b) {
  const tags = (b.conf.hashtags || []).map(t => "#" + t).join(" ");
  return `<div class="toolbar" style="margin-top:0"><button class="btn sm ghost" data-a="bback">← Alle Batches</button><span class="spacer"></span><b>${esc(b.key)}</b><span class="muted">${b.posts.length} Posts</span></div>
    <div class="hint" style="margin:8px 0 12px">Zum Tauschen zwei Slides im selben Post nacheinander anklicken.</div>
    <div class="bdet">${b.posts.map((p, n) => `<div class="bdrow"><span class="bdn">${n + 1}${s.done.has(p.id) ? `<i title="gesendet">✓</i>` : ""}</span>
      ${p.images.map(img => `<div class="bdimg ${BM.sel === img ? "sel" : ""}" data-a="bslide" data-p="${esc(p.id)}" data-img="${esc(img)}" style="background-image:url('${rawUrl(img, ST.shas[img])}')"></div>`).join("")}
      <span class="spacer"></span><button class="btn sm icon ghost danger" data-a="bpdel" data-id="${esc(p.id)}" title="Post löschen (zweimal klicken)">${icon("trash")}</button></div>`).join("")}</div>
    <div class="card" style="margin-top:16px;display:flex;flex-direction:column;gap:10px">
      <b>Für den ganzen Batch</b>
      <div class="field"><label>Zusätzliche Hashtags</label><input class="input" id="bTags" value="${esc(tags)}" placeholder="#bubblewrap #asmr"><div class="hint">Kommen beim Senden zu jedem Post dieses Batches dazu.</div></div>
      <div class="field"><label>Caption für alle Posts <span style="font-weight:400;color:var(--muted)">(optional, ersetzt die bisherigen)</span></label><input class="input" id="bCapT" placeholder="Hook / Titel"><textarea class="textarea" id="bCapD" style="margin-top:8px;min-height:60px" placeholder="Beschreibung"></textarea></div>
      <div style="display:flex;justify-content:flex-end"><button class="btn accent" data-a="bsave" data-k="${esc(b.key)}">${icon("check")}Speichern</button></div>
    </div>`;
}
const newStem = (id, slugName) => { const m = id.match(/^(\d+[\s_\-.]*)?(.*?)([\s_\-.]*\d+)?(\.[a-z0-9]+)?$/i); return (m[1] || "") + slugName + (m[3] || "") + (m[4] || ""); };
const stemOf = id => id.replace(/\.[a-z0-9]+$/i, "");
function postTile(p, i, s) {
  const isNext = s.next && s.next.id === p.id, sent = s.done.has(p.id);
  const paused = (s.c.batches || {})[themeOf(p.id)]?.pausiert || hiddenThemes().has(themeOf(p.id)) || (activeGroup(s.c) && !(activeGroup(s.c).batches || []).includes(themeOf(p.id)));
  const st = paused ? `<span class="pill" style="background:rgba(12,11,18,.78);color:#cfcbe0">Pausiert</span>` : p.pending ? `<span class="pill warn">Wird vorbereitet</span>` : isNext ? `<span class="pill" style="background:rgba(12,11,18,.78);color:#b9adff;backdrop-filter:blur(4px)">Als Nächstes</span>` : sent ? `<span class="pill" style="background:rgba(12,11,18,.78);color:#5fe3ad;backdrop-filter:blur(4px)">${icon("check").replace("<svg", '<svg style="width:12px;height:12px"')} Gesendet</span>` : "";
  const img = p.images[0] ? `background-image:url('${rawUrl(p.images[0], ST.shas[p.images[0]])}')` : "";
  return `<div class="post ${paused ? "paused" : ""}" data-a="edit" data-id="${esc(p.id)}" ${p.video && !sent ? `draggable="true" data-vdrag="${esc(p.id)}"` : ""}><div class="img" style="${img || (p.video && vidThumb(p) ? `background-image:url('${vidThumb(p)}')` : "")}">${p.video ? `<video src="${esc(vidUrl(p))}#t=0.01" poster="${esc(vidThumb(p))}" muted playsinline preload="metadata"></video><div class="vbadge">${icon("play")}Video</div>` : ""}${st ? `<div class="st">${st}</div>` : ""}${p.video && !sent ? `<div class="vmv"><button data-a="vmove" data-id="${esc(p.id)}" data-d="first" title="An den Anfang">⇤</button><button data-a="vmove" data-id="${esc(p.id)}" data-d="-1" title="Früher posten">◀</button><button data-a="vmove" data-id="${esc(p.id)}" data-d="1" title="Später posten">▶</button></div>` : ""}
    ${p.images.length > 1 ? `<div class="n">${icon("layers")}${p.images.length}</div>` : ""}<div class="num">${i + 1}</div>
    ${p.lib ? `<span class="libtag" title="Aus der Bibliothek über die Gruppe">Gruppe</span>` : `<button class="tdel" data-a="tdel" data-id="${esc(p.id)}" title="Löschen (zweimal klicken)">${icon("trash")}</button>`}</div>
    ${p.video ? "" : `<div class="cap ${ST.paths.has(p.txt) ? "" : "none"}" data-cap="${esc(p.txt)}">${ST.paths.has(p.txt) ? "…" : "Caption wird automatisch erstellt"}</div>`}</div>`;
}
const capCache = {};
async function loadCaptions(a, s) {
  for (const p of s.posts) {
    if (!ST.paths.has(p.txt)) continue;
    const key = p.txt + ST.shas[p.txt];
    const set = t => { const el = document.querySelector(`[data-cap="${CSS.escape(p.txt)}"]`); if (el) el.textContent = t || "(leer)"; };
    if (capCache[key] != null) { set(capCache[key]); continue; }
    fetch(rawUrl(p.txt, ST.shas[p.txt])).then(r => r.ok ? r.text() : "").then(t => { const ls = t.replace(/^\ufeff/, "").trim().split("\n").map(x => x.trim()).filter(Boolean); capCache[key] = ls[0] || ls[1] || ""; set(capCache[key]); }).catch(() => {});
  }
}

function settingsTab(a, s) {
  const c = s.c, hours = new Set(s.hours);
  return `<form class="form" id="setForm">
    <div class="card togg"><div><b>Account aktiv</b><span>Wenn aus, sendet der Planer für diesen Account nichts.</span></div><label class="switch"><input type="checkbox" name="enabled" ${c.enabled ? "checked" : ""}><span></span></label></div>
    <div class="card">
      <div class="togg"><div><b>TikTok-Verbindung</b><span>${s.connected ? "Verbunden. Neu verbinden, falls du das Konto wechseln willst." : `Melde dich einmal mit dem ${PN()}-Konto für diesen Account an.`}</span></div>
      <button type="button" class="btn sm ${s.connected ? "" : "accent"}" data-a="connect" data-acc="${a}">${icon("link")}${s.connected ? "Neu verbinden" : "Verbinden"}</button></div></div>
    <div class="field"><label>Name</label><input class="input" name="name" value="${esc(c.name || "")}" placeholder="z. B. Satisfying, Kurzgeschichten, Hauptaccount"><div class="hint">Nur für dich, damit du die Accounts auseinanderhältst.</div></div>
    <div class="field"><label>Uhrzeiten <span id="hcount" style="font-weight:500;color:var(--muted)"></span></label>
      <div class="hours" id="hours">${Array.from({length: 24}, (_, h) => `<button type="button" class="hour ${hours.has(h) ? "on" : ""}" data-a="hour" data-h="${h}">${String(h).padStart(2, "0")}</button>`).join("")}</div>
      <div class="hint">Deutsche Zeit, Sommer- und Winterzeit werden automatisch beachtet. Empfehlung: höchstens 4 pro Tag.</div></div>
    <div class="card togg"><div><b>Beste Uhrzeit automatisch</b><span>${bestHint(a)} Sobald du oben selbst Uhrzeiten anklickst, schaltet sich das aus.</span></div><label class="switch"><input type="checkbox" name="zeiten_auto" id="zAuto" ${c.zeiten_auto !== false ? "checked" : ""}><span></span></label></div>
    <div class="field"><label>Gruppe</label><select class="select" name="gruppe"><option value="">Keine Gruppe (alle Batches dieses Accounts)</option>${Object.entries(ST.groups || {}).filter(([, g]) => !g.ausgeblendet).map(([n]) => `<option ${n === c.gruppe ? "selected" : ""}>${esc(n)}</option>`).join("")}</select><div class="hint">Mit Gruppe postet der Account nur deren Batches, zufällig gemischt oder der Reihe nach (an der Gruppe einstellbar). Gruppen verwaltest du oben unter „Content“.${c.gruppe && !activeGroup(c) ? ` <b>Die Gruppe „${esc(c.gruppe)}“ ist ausgeblendet oder gelöscht, deshalb gelten gerade alle Batches.</b>` : ""}</div></div>
    <div class="card togg"><div><b>Gewinner zuerst</b><span>Ab Runde 2 kommen die Posts mit den meisten Aufrufen zuerst dran.</span></div><label class="switch"><input type="checkbox" name="gewinner_zuerst" ${c.gewinner_zuerst !== false ? "checked" : ""}><span></span></label></div>
    <div class="field"><label>Follower-Ziel</label><input class="input" name="follower_ziel" type="number" min="100" step="100" value="${esc(c.follower_ziel || 1000)}"><div class="hint">Wird in Analytics als Ziel mit Meilensteinen angezeigt.</div></div>
    <div class="card togg"><div><b>Rotation</b><span>Wenn alle Posts durch sind, wieder von vorne anfangen.</span></div><label class="switch"><input type="checkbox" name="rotation" ${c.rotation !== false ? "checked" : ""}><span></span></label></div>
    <div class="card togg"><div><b>Als KI-Inhalt kennzeichnen</b><span>Für Bilder, die mit KI erstellt wurden.</span></div><label class="switch"><input type="checkbox" name="is_aigc" ${c.is_aigc ? "checked" : ""}><span></span></label></div>
    <div class="section-h" style="margin:8px 0 -4px"><h2>Captions</h2></div>
    <div class="card togg"><div><b>Zum Folgen aufrufen</b><span>Hängt an jede Caption einen kurzen Folgen-Aufruf an, falls keiner drinsteht.</span></div><label class="switch"><input type="checkbox" name="follow_cta" ${c.follow_cta !== false ? "checked" : ""}><span></span></label></div>
    <div class="card togg"><div><b>Virale Hashtags</b><span>Ergänzt #fyp #foryou #viral #trending zu den Themen-Hashtags.</span></div><label class="switch"><input type="checkbox" name="viral_hashtags" ${c.viral_hashtags !== false ? "checked" : ""}><span></span></label></div>
    <div class="field"><label>Stil</label><textarea class="textarea" name="stil" style="min-height:70px">${esc(c.stil || "")}</textarea><div class="hint">So soll die automatische Caption klingen, z. B. „spannend, endet mit einer Frage an die Zuschauer“.</div></div>
    <div class="row2">
      <div class="field"><label>Sprache</label><select class="select" name="sprache">${["Deutsch", "Englisch", "Spanisch", "Französisch", "Italienisch", "Türkisch", "Polnisch", "Niederländisch"].map(l => `<option ${l === (c.sprache || "Englisch") ? "selected" : ""}>${l}</option>`).join("")}</select></div>
      <div class="field"><label>Feste Hashtags</label><div class="chips" id="chips">${(c.hashtags || []).map(t => chip(t)).join("")}<input id="chipIn" placeholder="tippen + Enter"></div></div>
    </div>
    <div class="field"><label>Ersatz-Text <span style="font-weight:400;color:var(--muted)">(nur wenn keine automatische Caption möglich ist)</span></label>
      <input class="input" name="default_title" value="${esc(c.default_title || "")}" placeholder="Titel"><textarea class="textarea" name="default_description" style="margin-top:8px;min-height:60px" placeholder="Beschreibung">${esc(c.default_description || "")}</textarea></div>
    <div class="savebar"><button type="submit" class="btn accent">${icon("check")}Speichern</button></div>
  </form>`;
}
const chip = t => `<span class="chip" data-tag="${esc(t)}">#${esc(t)}<button type="button" data-a="untag">×</button></span>`;
function bestHint(a) {
  const bh = ST.stats[a]?.best_hours;
  return bh && bh.length ? `Laut Analytics laufen deine Posts am besten um ${bh.map(h => String(h).padStart(2, "0") + ":00").join(", ")}.` : "Braucht mindestens 8 veröffentlichte Posts mit Daten, bis dahin gelten deine Uhrzeiten.";
}
function updateHourCount() { const n = document.querySelectorAll("#hours .hour.on").length; const el = $("#hcount"); if (el) el.innerHTML = `· ${n} pro Tag${n > 4 ? ' <span style="color:var(--warn)">(mehr als 4 kann die Reichweite drücken)</span>' : ""}`; }

/* ---------- Modal: Post bearbeiten ---------- */
async function openEdit(id) {
  const a = ST.open, p = postsFor(a).find(x => x.id === id); if (!p) return;
  DR.confirmDel = false;
  let title = "", desc = "", sha = null;
  if (ST.paths.has(p.txt)) { try { const f = await gh(`${R()}/contents/${p.txt.split("/").map(encodeURIComponent).join("/")}?ref=${ST.branch}`); sha = f.sha; const lines = b64ToText(f.content).replace(/^﻿/, "").replace(/\s+$/, "").split("\n"); title = lines[0] || ""; desc = lines.slice(1).join("\n").trim(); } catch {} }
  $("#modal").innerHTML = `<div class="box"><div class="mh"><b>${esc(p.id.replace(/\.[^.]+$/, ""))}</b><button class="btn icon ghost" data-a="mclose">${icon("x")}</button></div>
    <div class="mb">
      <div class="strip">${p.video ? `<video src="${esc(vidUrl(p))}" poster="${esc(vidThumb(p))}" controls playsinline preload="metadata" style="max-height:420px;border-radius:12px" onerror="vFallback(this)" data-pid="${esc(p.id)}"></video>` : p.images.map(i => `<img src="${rawUrl(i, ST.shas[i])}" alt="">`).join("") || '<div class="empty">Bild wird gerade vorbereitet …</div>'}</div>${p.video && PLAT === "tt" ? `<div class="hint">TikTok nimmt bei Video-Entwürfen keine Caption an. Die schreibst du in der TikTok-App.</div>` : ""}
      ${p.video && PLAT === "tt" ? "" : `<div class="field"><label>Titel / Hook</label><input class="input" id="eTitle" value="${esc(title)}" maxlength="90" placeholder="${ST.paths.has(p.txt) ? "" : "leer lassen = automatisch"}"></div>
      <div class="field"><label>Beschreibung mit Hashtags</label><textarea class="textarea" id="eDesc" style="min-height:120px" placeholder="${ST.paths.has(p.txt) ? "" : "leer lassen = automatisch"}">${esc(desc)}</textarea>
        <div class="hint">${ST.paths.has(p.txt) ? "Beide Felder leeren und speichern, damit der Planer die Caption neu schreibt." : "Noch keine Caption. Der Planer schreibt sie automatisch, oder du trägst hier selbst eine ein."}</div></div>`}
      <div class="mf"><span style="display:flex;gap:8px"><button class="btn danger" data-a="del" data-id="${esc(p.id)}">${icon("trash")}Post löschen</button>${p.dir ? `<button class="btn" data-a="arch" data-id="${esc(p.id)}">${icon("layers")}Archivieren</button>` : ""}</span>
        <div style="display:flex;gap:8px"><button class="btn" data-a="mclose">Abbrechen</button>${p.video && PLAT === "tt" ? "" : `<button class="btn accent" data-a="savecap" data-id="${esc(p.id)}">${icon("check")}Speichern</button>`}</div></div>
    </div></div>`;
  $("#modal").classList.add("on");
}
function rapidModal(acc) {
  const sent = sentLast24h(acc);
  $("#modal").innerHTML = `<div class="box"><div class="mh"><b>Rapid Fire · ${esc(nameText(acc))}</b><button class="btn icon ghost" data-a="mclose">${icon("x")}</button></div>
    <div class="mb"><p style="margin:0 0 6px">Wie viele Entwürfe sollen jetzt direkt hintereinander in deine TikTok-Inbox?</p>
    <p class="hint" style="margin:0 0 14px">TikTok erlaubt höchstens 5 <b>noch nicht veröffentlichte</b> Entwürfe. Veröffentlichst du welche, ist wieder Platz. Ist die Inbox voll, lehnt TikTok ab und Slidewise versucht es später erneut. In den letzten 24 Stunden gesendet: <b>${sent}</b>.</p>
    <div class="rapid">${[1, 2, 3, 4, 5].map(n => `<button class="btn ${n === 3 ? "accent" : ""}" data-a="rapidgo" data-acc="${acc}" data-n="${n}">${n}</button>`).join("")}</div></div></div>`;
  $("#modal").classList.add("on");
}
const closeModal = () => $("#modal").classList.remove("on");

/* ---------- Aktionen ---------- */
function nextPrefix(a) {
  const nums = postsFor(a).map(p => parseInt(p.id, 10)).filter(n => !isNaN(n));
  return (nums.length ? Math.max(...nums) : 0) + 1;
}
const slug = n => n.replace(/\.[^.]+$/, "").normalize("NFKD").replace(/[^\w-]+/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "").slice(0, 40) || "bild";
function readFile(f) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(bytesToB64(new Uint8Array(r.result))); r.onerror = rej; r.readAsArrayBuffer(f); }); }

async function doUpload(btn) {
  const a = ST.open || ST.cAcc, title = $("#qTitle").value.trim(), desc = $("#qDesc").value.trim();
  const capText = (title || desc) ? `${title}\n${desc}\n` : null;
  let n = nextPrefix(a); const files = [];
  const ext = f => (f.name.match(/\.[^.]+$/)?.[0] || ".jpg").toLowerCase();
  if (DR.mode === "batch" && DR.queue.length > 1) {
    const B = DR.batch; if (!B.frozen) batchSort(); const pname = presetName();
    if (!B.posts.length) throw new Error("Noch keine vollständigen Posts. Markiere ein Beispiel pro Slide.");
    const theme = slug(B.theme || "batch").toLowerCase();
    B.posts.forEach((p, k) => {
      const dir = `docs/${D(a)}/posts/${String(n++).padStart(3, "0")}_${theme}_${String(k + 1).padStart(2, "0")}`;
      p.forEach((i, j) => files.push({path: `${dir}/${j + 1}${ext(DR.queue[i].file)}`, file: DR.queue[i].file}));
      if (capText) files.push({path: `${dir}/text.txt`, b64: textToB64(capText)});
    });
    for (const f of files) if (f.file) { f.b64 = await readFile(f.file); delete f.file; }
    if (B.save) {   // Vorlage mit den Beispielbildern (verkleinert) speichern
      const P = batchProtos(), beispiele = {};
      for (let k = 1; k <= B.slides; k++) beispiele[k] = P[k].slice(0, 4);
      ST.presets = {...ST.presets, [pname]: {slides: B.slides, thema: B.theme, zuordnung: B.pairing, beispiele, aktualisiert: new Date().toISOString().slice(0, 10)}};
      files.push({path: "planner/presets.json", b64: textToB64(JSON.stringify(ST.presets) + "\n")});
    }
    await commit(files, `Steuerzentrale: Batch ${B.posts.length} Posts für ${a}`);
    DR.queue.forEach(q => URL.revokeObjectURL(q.url)); DR.queue = []; DR.batch = null;
    toast(`${B.posts.length} Posts hochgeladen${B.save ? `, Vorlage „${pname}“ gespeichert` : ""}. In 1–3 Minuten bereit.`);
    await load(true); setTimeout(() => load(true), 90000);
    return;
  }
  if (DR.mode === "carousel" && DR.queue.length > 1) {
    const dir = `docs/${D(a)}/posts/${String(n).padStart(3, "0")}_karussell`;
    for (let i = 0; i < DR.queue.length; i++) files.push({path: `${dir}/${String(i + 1).padStart(2, "0")}${ext(DR.queue[i].file)}`, b64: await readFile(DR.queue[i].file)});
    if (capText) files.push({path: `${dir}/text.txt`, b64: textToB64(capText)});
  } else {
    for (const q of DR.queue) {
      const base = `docs/${D(a)}/posts/${String(n++).padStart(3, "0")}_${slug(q.file.name)}`;
      files.push({path: base + ext(q.file), b64: await readFile(q.file)});
      if (capText) files.push({path: base + ".txt", b64: textToB64(capText)});
    }
  }
  await commit(files, `Steuerzentrale: ${DR.queue.length} Bild(er) für ${a}`);
  DR.queue.forEach(q => URL.revokeObjectURL(q.url)); DR.queue = [];
  toast("Hochgeladen. Bilder und Captions werden in 1–3 Minuten vorbereitet.");
  await load(true);
  setTimeout(() => load(true), 90000);
}

document.addEventListener("input", e => { if (e.target.id === "bTheme" && DR.batch) { DR.batch.theme = e.target.value; const l = document.querySelector(".bsave b"); if (l) l.textContent = presetName(); } });
document.addEventListener("click", async e => {
  const el = e.target.closest("[data-a]"); if (!el) return;
  const a = el.dataset.a, acc = el.dataset.acc;
  if (a === "forge") return toggleForge();
  if (a === "reload") return load();
  if (a === "plat") { setPlat(el.dataset.p); Object.assign(ST, {cfg: null, posted: {}, stats: {}, groups: {}, tree: [], paths: new Set(), view: "dash", open: null, lastView: null}); $("#drawer")?.classList.remove("on"); $("#scrim")?.classList.remove("on"); return load(); }
  if (a === "platsw") { setPlat(null); Object.assign(ST, {cfg: null, open: null, choice: null}); $("#drawer")?.classList.remove("on"); $("#scrim")?.classList.remove("on"); return render(); }
  if (a === "view") { ST.view = el.dataset.v; return render(); }
  if (a === "ana") { ST.anaAcc = el.dataset.acc; return render(); }
  if (a === "theme") return toggleTheme();
  if (a === "statsnow") {   // alles neu: Stats, Profilbilder, Namen aller verbundenen Accounts – nur einmal gleichzeitig
    if (statsBusy()) return toast("Die Statistiken werden schon aktualisiert. Bitte kurz warten.");
    ST.statsAt = Date.now(); syncStatsBtn();
    return busy(el, async () => {
    try { await dispatch("stats.yml", {account: ""}); } catch (e) { ST.statsAt = 0; syncStatsBtn(); throw e; }
    await load(true);
    toast("Alles wird aktualisiert: Stats, Profilbilder und Namen aller Accounts. Dauert etwa 1 Minute, die Seite lädt dann von selbst neu.");
    document.querySelectorAll("[data-a=statsnow]").forEach(b => b.classList.add("pulse"));
    [50000, 90000, 150000].forEach((t, i, l) => setTimeout(() => { load(true); if (i === l.length - 1) document.querySelectorAll("[data-a=statsnow]").forEach(b => b.classList.remove("pulse")); }, t));
    });
  }
  if (a === "reset1") { const t = $("#resetAcc")?.value || "all"; return resetModal(t, 1); }
  if (a === "reset2") return resetModal(el.dataset.t, 2);
  if (a === "resetgo") return busy(el, () => resetRounds(el.dataset.t));
  if (a === "settings") return openSettings();
  if (a === "open") return openDrawer(acc, el.dataset.tab);
  if (a === "close") return closeDrawer();
  if (a === "tab") { ST.tab = el.dataset.tab; BM.open = null; BM.sel = null; return renderDrawer(); }
  if (a === "tolib") return busy(el, () => moveBatch(acc, LIB, el.dataset.k));
  if (a === "gout") return busy(null, async () => {
    const g = ST.groups[el.dataset.n]; g.batches = (g.batches || []).filter(k => k !== el.dataset.k);
    await commit([groupsFile()], `Steuerzentrale: ${el.dataset.k} aus Gruppe ${el.dataset.n}`); toast(`„${el.dataset.k}“ aus „${el.dataset.n}“ genommen.`); render();
  });
  if (a === "bmovacc") {
    const k = el.dataset.k, targets = ACCOUNTS.filter(x => x !== ST.cAcc && ST.cfg[x]);
    $("#modal").innerHTML = `<div class="box"><div class="mh"><b>„${esc(k)}“ verschieben</b><button class="btn icon ghost" data-a="mclose">${icon("x")}</button></div>
      <div class="mb"><p style="margin:0">Alle Posts dieses Batches ziehen von ${ST.cAcc} in den gewählten Account um. Kopieren geht nicht, weil jeder Account eigene Bilder braucht.</p>
      <div class="ggrid" style="grid-template-columns:repeat(auto-fill,minmax(150px,1fr))">${targets.map(x => `<button class="btn" data-a="bmovgo" data-k="${esc(k)}" data-acc="${x}">${x} · ${esc(nameText(x))}</button>`).join("")}</div></div></div>`;
    $("#modal").classList.add("on"); return;
  }
  if (a === "bmovgo") return busy(el, async () => { await moveBatch(ST.cAcc, acc, el.dataset.k); closeModal(); });
  if (a === "cacc") { ST.cAcc = acc; BM.open = null; BM.sel = null; BM.ren = null; return render(); }
  if (a === "gedit") return groupModal(el.dataset.n);
  if (a === "gseq") return busy(el, async () => {
    const g = ST.groups[el.dataset.n]; g.reihe = !g.reihe; if (!g.reihe) delete g.reihe;
    await commit([groupsFile()], `Steuerzentrale: Gruppe ${el.dataset.n} ${g.reihe ? "der Reihe nach" : "zufällig"}`);
    toast(g.reihe ? `„${el.dataset.n}“ postet jetzt der Reihe nach: Teil 1 vor Teil 2.` : `„${el.dataset.n}“ postet wieder zufällig gemischt.`); render();
  });
  if (a === "ghide") return busy(el, async () => {
    const g = ST.groups[el.dataset.n]; g.ausgeblendet = !g.ausgeblendet; if (!g.ausgeblendet) delete g.ausgeblendet;
    await commit([groupsFile()], `Steuerzentrale: Gruppe ${el.dataset.n} ${g.ausgeblendet ? "ausgeblendet" : "eingeblendet"}`);
    toast(g.ausgeblendet ? `„${el.dataset.n}“ ausgeblendet. Die Batches darin werden nicht mehr gepostet.` : `„${el.dataset.n}“ ist wieder da.`); render();
  });
  if (a === "gdel") {
    if (!el.classList.contains("sure")) { el.classList.add("sure"); el.title = "Nochmal klicken: nur die Gruppe wird gelöscht, die Batches bleiben"; setTimeout(() => el.classList.remove("sure"), 3000); return; }
    return busy(el, async () => {
      const n = el.dataset.n; delete ST.groups[n]; const files = [groupsFile()];
      if (ACCOUNTS.some(x => ST.cfg[x]?.gruppe === n)) { ACCOUNTS.forEach(x => { if (ST.cfg[x]?.gruppe === n) delete ST.cfg[x].gruppe; }); files.push(cfgFile()); }
      await commit(files, `Steuerzentrale: Gruppe ${n} gelöscht`); toast(`Gruppe „${n}“ gelöscht, die Batches sind noch da.`); render();
    });
  }
  if (a === "pdel") return busy(el, async () => {
    const items = planItems(ST.cfg[acc]).filter(it => !(it.t === "b" && it.k === el.dataset.k));
    await savePlan(acc, items, `Steuerzentrale: ${acc} ohne ${el.dataset.k}`); toast(`„${el.dataset.k}“ von ${acc} entfernt.`);
  });
  if (a === "gacc") return busy(el, async () => {
    const c = ST.cfg[acc], n = el.dataset.n; if (c.gruppe === n) delete c.gruppe; else c.gruppe = n;
    await saveCfg(`Steuerzentrale: ${acc} Gruppe ${c.gruppe || "keine"}`); toast(c.gruppe ? `${acc} postet jetzt aus „${n}“.` : `${acc} postet wieder aus allen Batches.`); render();
  });
  if (a === "bopen") { BM.open = el.dataset.k; BM.sel = null; return reBM(); }
  if (a === "bback") { BM.open = null; BM.sel = null; return reBM(); }
  if (a === "bren") { BM.ren = el.dataset.k; reBM(); $("#bRenIn")?.select(); return; }
  if (a === "brenx") { BM.ren = null; return reBM(); }
  if (a === "pren") { BM.pren = el.dataset.n; return reBM(); }
  if (a === "prenx") { BM.pren = null; return reBM(); }
  if (a === "bmode") return busy(el, async () => { ST.cfg[ST.cAcc].batch_modus = el.dataset.m; await saveCfg(`Steuerzentrale: Batch-Reihenfolge ${ST.cAcc}`); reBM(); });
  if (a === "bmove") return busy(el, async () => {
    const acc = ST.cAcc, keys = batchesOf(acc).map(b => b.key), i = keys.indexOf(el.dataset.k), j = i + +el.dataset.d;
    [keys[i], keys[j]] = [keys[j], keys[i]]; ST.cfg[acc].batch_reihenfolge = keys;
    await saveCfg(`Steuerzentrale: Batch-Reihenfolge ${acc}`); reBM();
  });
  if (a === "brengo") return busy(el, async () => {
    const acc = ST.cAcc, old = el.dataset.k, name = $("#bRenIn").value.trim();
    const sl = slug(name).toLowerCase(), key = themeOf("000_" + sl + "_00");
    if (!sl || key === old) { BM.ren = null; return reBM(); }
    if (batchesOf(acc).some(b => b.key === key)) throw new Error(`Einen Batch „${key}“ gibt es schon.`);
    const pre = `docs/${D(acc)}/posts/`, files = [], ren = {};
    for (const p of batchesOf(acc).find(b => b.key === old).posts) {
      const nid = newStem(p.id, sl); ren[p.id] = nid;
      for (const path of p.all.filter(x => ST.paths.has(x))) {
        const np = pre + stemOf(nid) + path.slice((pre + stemOf(p.id)).length);
        files.push({path: np, sha: ST.shas[path]}, {path, del: true});
      }
    }
    const c = ST.cfg[acc];   // Einstellungen und Fortschritt mitnehmen
    if (c.batches?.[old]) { c.batches[key] = c.batches[old]; delete c.batches[old]; }
    if (c.batch_reihenfolge) c.batch_reihenfolge = c.batch_reihenfolge.map(k => k === old ? key : k);
    files.push(cfgFile());
    const stillOld = ACCOUNTS.some(x => x !== acc && batchesOf(x, true).some(b => b.key === old)); let gch = false;
    Object.values(ST.groups).forEach(g => { if ((g.batches || []).includes(old)) { g.batches = [...new Set([...g.batches.filter(k => stillOld || k !== old), key])]; gch = true; } });
    if (gch) files.push(groupsFile());
    if (ST.posted[acc]?.length) files.push({path: `state/${D(acc)}/posted.json`, b64: textToB64(JSON.stringify(ST.posted[acc].map(e => ren[e.id] ? {...e, id: ren[e.id]} : e), null, 1) + "\n")});
    await commit(files, `Steuerzentrale: Batch ${old} → ${key} (${acc})`);
    BM.ren = null; toast(`Batch heißt jetzt „${key}“.`); await load(true); reBM();
  });
  if (a === "bdel") {
    const acc = ST.cAcc, b = batchesOf(acc).find(x => x.key === el.dataset.k);
    $("#modal").innerHTML = `<div class="box"><div class="mh"><b>Batch „${esc(b.key)}“ löschen?</b><button class="btn icon ghost" data-a="mclose">${icon("x")}</button></div>
      <div class="mb"><p style="margin:0">Alle <b>${b.posts.length} Posts</b> dieses Batches werden gelöscht. Schon gesendete Entwürfe in TikTok bleiben erhalten.</p>
      <div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn" data-a="mclose">Abbrechen</button><button class="btn danger-solid" data-a="bdelgo" data-k="${esc(b.key)}">${icon("trash")}Ja, löschen</button></div></div></div>`;
    $("#modal").classList.add("on"); return;
  }
  if (a === "bdelgo") return busy(el, async () => {
    const acc = ST.cAcc, k = el.dataset.k, b = batchesOf(acc).find(x => x.key === k), c = ST.cfg[acc];
    const files = b.posts.flatMap(p => p.all).filter(x => ST.paths.has(x)).map(path => ({path, del: true}));
    if (c.batches?.[k]) delete c.batches[k]; if (c.batch_reihenfolge) c.batch_reihenfolge = c.batch_reihenfolge.filter(x => x !== k);
    files.push(cfgFile());
    await commit(files, `Steuerzentrale: Batch ${k} gelöscht (${acc})`);
    closeModal(); BM.open = null; toast("Batch gelöscht."); await load(true); reBM();
  });
  if (a === "bslide") {
    if (!BM.sel) { BM.sel = el.dataset.img; BM.selP = el.dataset.p; return reBM(); }
    if (BM.sel === el.dataset.img) { BM.sel = null; return reBM(); }
    if (BM.selP !== el.dataset.p) { BM.sel = el.dataset.img; BM.selP = el.dataset.p; return reBM(); }
    const x = BM.sel, y = el.dataset.img; BM.sel = null;
    return busy(null, async () => { await commit([{path: x, sha: ST.shas[y]}, {path: y, sha: ST.shas[x]}], `Steuerzentrale: Slides getauscht`); toast("Slides getauscht."); await load(true); reBM(); });
  }
  if (a === "bpdel") {
    if (!el.classList.contains("sure")) { el.classList.add("sure"); el.title = "Nochmal klicken zum Löschen"; setTimeout(() => el.classList.remove("sure"), 3000); return; }
    return busy(el, async () => { const p = postsFor(ST.cAcc).find(x => x.id === el.dataset.id);
      await commit(p.all.filter(x => ST.paths.has(x)).map(path => ({path, del: true})), `Steuerzentrale: ${p.id} gelöscht`); toast("Post gelöscht."); await load(true); reBM(); });
  }
  if (a === "bsave") return busy(el, async () => {
    const acc = ST.cAcc, k = el.dataset.k, c = ST.cfg[acc], files = [];
    c.batches = c.batches || {}; c.batches[k] = {...(c.batches[k] || {}), hashtags: $("#bTags").value.split(/[\s,]+/).map(t => t.replace(/^#/, "")).filter(Boolean)};
    files.push(cfgFile());
    const ti = $("#bCapT").value.trim(), de = $("#bCapD").value.trim();
    if (ti || de) batchesOf(acc).find(b => b.key === k).posts.forEach(p => files.push({path: p.txt, b64: textToB64(`${ti}\n${de}\n`)}));
    await commit(files, `Steuerzentrale: Batch ${k} angepasst (${acc})`); toast("Gespeichert."); await load(true); reBM();
  });
  if (a === "prengo") return busy(el, async () => {
    const old = el.dataset.n, name = $("#pRenIn").value.trim(); if (!name || name === old) { BM.pren = null; return reBM(); }
    if (ST.presets[name]) throw new Error("Diesen Namen gibt es schon.");
    const np = {}; Object.entries(ST.presets).forEach(([n, v]) => { np[n === old ? name : n] = v; }); ST.presets = np;
    await commit([{path: "planner/presets.json", b64: textToB64(JSON.stringify(ST.presets) + "\n")}], `Steuerzentrale: Vorlage umbenannt`);
    BM.pren = null; toast("Vorlage umbenannt."); await load(true); reBM();
  });
  if (a === "pdel") {
    if (!el.classList.contains("sure")) { el.classList.add("sure"); el.title = "Nochmal klicken zum Löschen"; setTimeout(() => el.classList.remove("sure"), 3000); return; }
    return busy(el, async () => { const np = {...ST.presets}; delete np[el.dataset.n]; ST.presets = np;
      await commit([{path: "planner/presets.json", b64: textToB64(JSON.stringify(ST.presets) + "\n")}], `Steuerzentrale: Vorlage gelöscht`); toast("Vorlage gelöscht."); await load(true); reBM(); });
  }
  if (a === "hour") { el.classList.toggle("on"); const z = $("#zAuto"); if (z) z.checked = false; return updateHourCount(); }
  if (a === "untag") return el.closest(".chip").remove();
  if (a === "mode") { DR.mode = el.dataset.m; DR.touched = true; if (DR.mode === "batch" && !DR.batch) DR.batch = newBatch(); $("#queue").innerHTML = queueView(); return; }
  if (a === "bsel") return batchClick(+el.dataset.i);
  if (a === "qdel") {   // ein Bild aus der Warteschlange nehmen
    const i = +el.dataset.i, q = DR.queue.splice(i, 1)[0]; if (q) URL.revokeObjectURL(q.url);
    if (DR.batch) { const m = {}; Object.entries(DR.batch.marks).forEach(([k, v]) => { k = +k; if (k < i) m[k] = v; else if (k > i) m[k - 1] = v; }); DR.batch.marks = m;
      const ord = DR.batch.frozen ? [...DR.batch.posts.flat(), ...DR.batch.rest] : (DR.batch.order || []); DR.batch.order = ord.filter(x => x !== i).map(x => x > i ? x - 1 : x); DR.batch.frozen = false; DR.batch.sel = null; }
    if (DR.queue.length < 2) DR.mode = "single";
    const qq = $("#queue"); qq.innerHTML = queueView(); qq.classList.toggle("on", DR.queue.length > 0); return;
  }
  if (a === "arch") return busy(el, async () => {
    const p = postsFor(ST.open).find(x => x.id === el.dataset.id); if (!p) return;
    await commit([{path: p.txt.replace(/text\.txt$/, "archived.flag"), b64: textToB64("archived\n")}], `Steuerzentrale: ${p.id} archiviert`);
    closeModal(); toast("Archiviert. Du findest den Clip im Content unter Archiv."); await load(true);
  });
  if (a === "archall") return busy(el, async () => {
    const files = postsFor(ST.open).filter(p => p.dir && !p.lib).map(p => ({path: p.txt.replace(/text\.txt$/, "archived.flag"), b64: textToB64("archived\n")}));
    if (!files.length) throw new Error("Nichts zum Archivieren.");
    await commit(files, `Steuerzentrale: alle Posts von ${ST.open} archiviert`); toast(`${files.length} Posts archiviert.`); await load(true);
  });
  if (a === "unarch") return busy(el, async () => {
    const p = postsFor(el.dataset.acc, true).find(x => x.id === el.dataset.id); if (!p) return;
    await commit([{path: p.txt.replace(/text\.txt$/, "archived.flag"), del: true}], `Steuerzentrale: ${p.id} wiederhergestellt`); toast("Wiederhergestellt."); await load(true);
  });
  if (a === "archdel") {
    if (!el.classList.contains("sure")) { el.classList.add("sure"); el.innerHTML = icon("trash") + "Wirklich löschen?"; setTimeout(() => { el.classList.remove("sure"); el.innerHTML = icon("trash") + "Löschen"; }, 3000); return; }
    return busy(el, async () => {
      const p = postsFor(el.dataset.acc, true).find(x => x.id === el.dataset.id); if (!p) return;
      await commit(p.all.filter(x => ST.paths.has(x)).map(path => ({path, del: true})), `Steuerzentrale: ${p.id} gelöscht`); toast("Endgültig gelöscht."); await load(true);
    });
  }
  if (a === "tdel") {
    if (!el.classList.contains("sure")) { el.classList.add("sure"); el.title = "Nochmal klicken zum Löschen"; setTimeout(() => el.classList.remove("sure"), 3000); return; }
    return busy(el, async () => {
      const p = postsFor(ST.open).find(x => x.id === el.dataset.id);
      await commit(p.all.filter(x => ST.paths.has(x)).map(path => ({path, del: true})), `Steuerzentrale: ${p.id} gelöscht`);
      toast("Post gelöscht."); await load(true);
    });
  }
  if (a === "delall") {
    const n = postsFor(ST.open).length;
    $("#modal").innerHTML = `<div class="box"><div class="mh"><b>Alle Posts löschen?</b><button class="btn icon ghost" data-a="mclose">${icon("x")}</button></div>
      <div class="mb"><p style="margin:0">Alle <b>${n} Posts</b> von ${esc(nameText(ST.open))} samt Captions werden gelöscht. Das lässt sich nicht rückgängig machen. Schon gesendete Entwürfe in TikTok bleiben erhalten.</p>
      <div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn" data-a="mclose">Abbrechen</button><button class="btn danger-solid" data-a="delallgo">${icon("trash")}Ja, alle ${n} löschen</button></div></div></div>`;
    $("#modal").classList.add("on"); return;
  }
  if (a === "delallgo") return busy(el, async () => {
    const files = postsFor(ST.open).flatMap(p => p.all).filter(x => ST.paths.has(x)).map(path => ({path, del: true}));
    await commit(files, `Steuerzentrale: alle Posts von ${ST.open} gelöscht`);
    closeModal(); toast("Alle Posts gelöscht."); await load(true);
  });
  if (a === "bmark") { const B = DR.batch, k = +el.dataset.k; if (k) B.marks[B.sel] = k; else delete B.marks[B.sel]; B.sel = null; B.frozen = false; $("#queue").innerHTML = queueView(); return; }
  if (a === "qclear") { DR.queue = []; DR.batch = null; DR.touched = false; $("#queue").classList.remove("on"); $("#queue").innerHTML = ""; return; }
  if (a === "upload") return busy(el, () => doUpload(el));
  if (a === "vmove") return busy(el, async () => {   // Reihenfolge der Videos: ganz nach vorn, eins früher, eins später
    await moveVideo(ST.open, el.dataset.id, el.dataset.d);
  });
  if (a === "edit") return openEdit(el.dataset.id);
  if (a === "mclose") return closeModal();
  if (a === "rapid") return rapidModal(acc);
  if (a === "rapidgo") { const n = +el.dataset.n; return busy(el, async () => { await dispatchSend(acc, {account: acc, dry_run: "false", theme: "", anzahl: String(n)}); closeModal(); toast(`${acc}: ${n} ${n === 1 ? "Entwurf wird" : "Entwürfe werden"} gesendet. Dauert etwa ${n * 1}–${n * 2} Minuten.`); setTimeout(() => load(true), 5000); }); }
  if (a === "activate") return busy(el, async () => { ST.cfg[acc].enabled = true; try { await saveCfg(`${acc} aktiviert`); } catch (e) { ST.cfg[acc].enabled = false; throw e; } toast(`${acc} ist jetzt aktiv.`); render(); });
  if (a === "send") return busy(el, async () => { await dispatchSend(acc, {account: acc, dry_run: "false", theme: ""}); toast(`${acc}: Entwurf wird gesendet. In 1–2 Minuten in der TikTok-Inbox.`); setTimeout(() => load(true), 4000); });
  if (a === "connect") return startConnect(acc);
  if (a === "savecap") return busy(el, async () => {
    const p = postsFor(ST.open).find(x => x.id === el.dataset.id), t = $("#eTitle").value.trim(), d = $("#eDesc").value.trim();
    if (!t && !d) { if (ST.paths.has(p.txt)) await commit([{path: p.txt, del: true}], `Steuerzentrale: Caption ${p.id} neu erstellen`); }
    else await commit([{path: p.txt, b64: textToB64(`${t}\n${d}\n`)}], `Steuerzentrale: Caption ${p.id}`);
    closeModal(); toast("Gespeichert."); await load(true);
  });
  if (a === "del") {
    if (!DR.confirmDel) { DR.confirmDel = true; el.classList.add("sure"); el.innerHTML = icon("trash") + "Wirklich löschen?"; return; }
    return busy(el, async () => {
      const p = postsFor(ST.open).find(x => x.id === el.dataset.id);
      await commit(p.all.filter(x => ST.paths.has(x)).map(path => ({path, del: true})), `Steuerzentrale: ${p.id} gelöscht`);
      closeModal(); toast("Post gelöscht."); await load(true);
    });
  }
  if (a === "sigup") return busy(el, async () => {
    const f = $("#sigFile").files[0]; if (!f) throw new Error("Bitte zuerst die Signaturdatei auswählen.");
    const name = f.name.replace(/[^\w.\-]/g, "");
    await commit([{path: "docs/" + name, b64: await readFile(f)}], "Steuerzentrale: TikTok-Signaturdatei");
    const url = new URL(name, location.href.split("?")[0].replace(/[^/]*$/, "")).href;
    $("#sigHint").innerHTML = `Hochgeladen ✓ In 1–2 Minuten erreichbar unter <a href="${esc(url)}" target="_blank" rel="noopener">${esc(url)}</a>. Dann bei TikTok auf „Verify“ klicken.`;
    toast("Signaturdatei hochgeladen."); load(true);
  });
  if (a === "logout") { localStorage.removeItem(LS); SET = guessRepo(); closeModal(); ST.cfg = null; render(); }
});

/* Account-Einstellungen speichern */
document.addEventListener("submit", async e => {
  e.preventDefault();
  if (e.target.id === "setupForm" || e.target.id === "settingsForm") {
    const f = new FormData(e.target);
    SET = {...SET, owner: f.get("owner").trim(), repo: f.get("repo").trim(), clientKey: (f.get("clientKey") || "").trim(), token: (f.get("token") || "").trim() || SET.token};
    saveSettings(SET); closeModal(); ST.cfg = null; return load();
  }
  if (e.target.id === "gForm") {
    const f = new FormData(e.target), old = e.target.dataset.old, name = f.get("gname").trim(), batches = f.getAll("gb"), reihe = f.get("greihe") === "on";
    if (!name) return;
    if (name !== old && ST.groups[name]) return toast(`Eine Gruppe „${name}“ gibt es schon.`, true);
    const btn = e.target.querySelector("[type=submit]");
    return busy(btn, async () => {
      const ng = {}, files = [];
      Object.entries(ST.groups).forEach(([n, g]) => { ng[n === old ? name : n] = n === old ? {...g, batches, reihe} : g; });
      if (!old) ng[name] = {batches, reihe};
      Object.values(ng).forEach(g => { if (!g.reihe) delete g.reihe; });
      ST.groups = ng; files.push(groupsFile());
      if (old && old !== name && ACCOUNTS.some(x => ST.cfg[x]?.gruppe === old)) { ACCOUNTS.forEach(x => { if (ST.cfg[x]?.gruppe === old) ST.cfg[x].gruppe = name; }); files.push(cfgFile()); }
      await commit(files, `Steuerzentrale: Gruppe ${name} gespeichert`); closeModal(); toast(`Gruppe „${name}“ gespeichert.`); render();
    });
  }
  if (e.target.id === "setForm") {
    const a = ST.open, f = new FormData(e.target), c = {...ST.cfg[a]};
    c.name = f.get("name").trim(); c.enabled = f.has("enabled"); c.rotation = f.has("rotation"); c.is_aigc = f.has("is_aigc");
    c.zeiten_auto = f.has("zeiten_auto"); c.gewinner_zuerst = f.has("gewinner_zuerst"); c.follow_cta = f.has("follow_cta"); c.viral_hashtags = f.has("viral_hashtags");
    c.post_times = [...document.querySelectorAll("#hours .hour.on")].map(b => +b.dataset.h); delete c.post_times_utc;
    c.stil = f.get("stil").trim(); c.sprache = f.get("sprache"); if (f.get("gruppe")) c.gruppe = f.get("gruppe"); else delete c.gruppe;
    c.hashtags = [...document.querySelectorAll("#chips .chip")].map(x => x.dataset.tag);
    const pend = $("#chipIn").value.trim(); if (pend) c.hashtags.push(...pend.split(/[\s,]+/).map(t => t.replace(/^#/, "")).filter(Boolean));
    c.follower_ziel = Math.max(100, parseInt(f.get("follower_ziel"), 10) || 1000);
    c.default_title = f.get("default_title").trim(); c.default_description = f.get("default_description").trim();
    const btn = e.target.querySelector("[type=submit]");
    return busy(btn, async () => {
      const prev = ST.cfg[a]; ST.cfg[a] = c;
      try { await saveCfg(`Steuerzentrale: Einstellungen ${a}`); } catch (err) { ST.cfg[a] = prev; throw err; }
      toast(`${a} gespeichert.`); await load(true);
    });
  }
});
document.addEventListener("keydown", e => {
  if (e.key === "Escape") { if ($("#modal").classList.contains("on")) closeModal(); else if (ST.open) closeDrawer(); }
  if (e.target.id === "chipIn" && (e.key === "Enter" || e.key === "," || e.key === " ")) {
    e.preventDefault(); const v = e.target.value.trim().replace(/^#/, "").replace(/,$/, "");
    if (v) { e.target.insertAdjacentHTML("beforebegin", chip(v)); e.target.value = ""; }
  }
});
document.addEventListener("change", e => {
  if (e.target.id === "prePreset") { DR.prePreset = e.target.value; return; }
  if (e.target.dataset?.bpause) {
    const acc = ST.cAcc, k = e.target.dataset.bpause, c = ST.cfg[acc]; c.batches = c.batches || {};
    c.batches[k] = {...(c.batches[k] || {}), pausiert: !e.target.checked};
    saveCfg(`Steuerzentrale: Batch ${k} ${e.target.checked ? "aktiviert" : "pausiert"} (${acc})`).then(() => { toast(`Batch „${k}“ ${e.target.checked ? "aktiv" : "pausiert"}.`); reBM(); }).catch(err => toast(err.message, true));
    return;
  }
  const B = DR.batch;
  if (B && ["bPreset", "bSlides", "bPair", "bSave"].includes(e.target.id)) {
    if (e.target.id === "bPreset") { B.preset = e.target.value; const pr = ST.presets[B.preset]; if (pr) { B.slides = pr.slides; B.theme = pr.thema || ""; B.pairing = pr.zuordnung || "name"; } }
    if (e.target.id === "bSlides") { B.slides = +e.target.value; Object.keys(B.marks).forEach(i => { if (B.marks[i] > B.slides) delete B.marks[i]; }); }
    if (e.target.id === "bPair") B.pairing = e.target.value;
    if (e.target.id === "bSave") { B.save = e.target.checked; return; }
    B.frozen = false; B.sel = null;
    $("#queue").innerHTML = queueView(); return;
  }
  if (e.target.id === "files") addFiles(e.target.files);
});
const isVideo = f => /^video\//.test(f.type) || /\.(mp4|mov|webm|m4v)$/i.test(f.name);
async function uploadVideos(list) {   // Video → kurzlebiger Zweig video-inbox/… → Workflow legt es als Release-Datei ab
  const a = ST.open || ST.cAcc; if (!a) return;
  if (SOON()) toast(`Hinweis: ${PN()} ist noch nicht angebunden. Das Video wird schon abgelegt und geplant, gesendet wird nach dem Verbinden.`);
  let n = nextPrefix(a);
  for (const f of list) {
    if (f.size > 95e6) { toast(`${f.name}: zu groß (höchstens 95 MB pro Video).`, true); continue; }
    const id = `${String(n++).padStart(3, "0")}_${slug(f.name).toLowerCase()}`, ext = (f.name.match(/\.[^.]+$/)?.[0] || ".mp4").toLowerCase();
    toast(`${f.name}: wird hochgeladen …`);
    try {
      const blob = await gh(R() + "/git/blobs", {method: "POST", body: JSON.stringify({content: await readFile(f), encoding: "base64"})});
      const meta = {account: D(a), id, ext, type: f.type || "video/mp4", caption: ""};
      const tree = await gh(R() + "/git/trees", {method: "POST", body: JSON.stringify({tree: [{path: "video" + ext, mode: "100644", type: "blob", sha: blob.sha}, {path: "meta.json", mode: "100644", type: "blob", content: JSON.stringify(meta)}]})});
      const c = await gh(R() + "/git/commits", {method: "POST", body: JSON.stringify({message: `Video ${id} für ${a}`, tree: tree.sha, parents: []})});
      await gh(R() + "/git/refs", {method: "POST", body: JSON.stringify({ref: `refs/heads/video-inbox/${Date.now()}-${n}`, sha: c.sha})});
      toast(`${f.name}: hochgeladen. In 1–2 Minuten erscheint es als Post bei ${a}.`);
    } catch (e) { toast(`${f.name}: ${e.message}`, true); }
  }
  [70000, 130000].forEach(t => setTimeout(() => load(true), t));
}
function addFiles(list) {
  const vids = [...list].filter(isVideo); if (vids.length) uploadVideos(vids);
  const added = [];
  for (const f of list) if (/^image\//.test(f.type) || /\.(heic|heif)$/i.test(f.name)) added.push({file: f, url: URL.createObjectURL(f), feat: null});
  // innerhalb eines Reinziehens nach Dateiname, aber hinten anhängen: frühere Bilder bleiben, wo sie sind
  added.sort((x, y) => (x.file.webkitRelativePath || x.file.name).localeCompare(y.file.webkitRelativePath || y.file.name, "de", {numeric: true}));
  if (DR.batch && DR.batch.frozen) DR.batch.order = [...DR.batch.posts.flat(), ...DR.batch.rest];
  DR.queue.push(...added);
  if (DR.batch) { DR.batch.frozen = false; DR.batch.sel = null; }
  DR.mode = DR.queue.length > 1 ? (DR.queue.length >= 6 && DR.mode === "single" && !DR.touched ? "batch" : DR.mode) : "single";
  if (DR.mode === "batch" && !DR.batch) DR.batch = newBatch();
  const pr = DR.prePreset && ST.presets?.[DR.prePreset];
  if (pr && DR.queue.length > 1) {   // vorher gewählte Vorlage: direkt als Batch danach sortieren
    DR.mode = "batch"; DR.touched = true; DR.batch = DR.batch || newBatch();
    Object.assign(DR.batch, {preset: DR.prePreset, slides: pr.slides, theme: pr.thema || "", pairing: pr.zuordnung || "name"});
  }
  Promise.all(added.map(async q => { q.feat = await featureOf(q.url); })).then(() => { if (DR.mode === "batch" && DR.queue.length) $("#queue").innerHTML = queueView(); });
  const q = $("#queue"); q.innerHTML = queueView(); q.classList.toggle("on", DR.queue.length > 0);
}
/* Vorschaubilder in der Warteschlange ziehen: im Batch tauschen, sonst an die Stelle schieben */
let TDRAG = null;
document.addEventListener("dragstart", e => { const t = e.target.closest?.("[data-bt],[data-qt]"); if (!t) return; TDRAG = {bt: t.dataset.bt != null ? +t.dataset.bt : null, qt: t.dataset.qt != null ? +t.dataset.qt : null}; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", "thumb"); t.classList.add("dragging"); e.stopPropagation(); }, true);
document.addEventListener("dragend", () => { if (TDRAG) { TDRAG = null; document.querySelectorAll(".dragging,.thover").forEach(x => x.classList.remove("dragging", "thover")); } }, true);
document.addEventListener("dragover", e => { if (!TDRAG) return; const t = e.target.closest?.(TDRAG.bt != null ? "[data-bt]" : "[data-qt]"); if (!t) return; e.preventDefault(); document.querySelectorAll(".thover").forEach(x => x !== t && x.classList.remove("thover")); t.classList.add("thover"); });
document.addEventListener("drop", e => {
  if (!TDRAG) return; const d = TDRAG; e.preventDefault(); e.stopPropagation();
  if (d.bt != null) { const t = e.target.closest?.("[data-bt]"); if (t && +t.dataset.bt !== d.bt) { DR.batch.sel = d.bt; batchClick(+t.dataset.bt); } return; }
  const t = e.target.closest?.("[data-qt]"); if (!t) return; const to = +t.dataset.qt; if (to === d.qt) return;
  const [q] = DR.queue.splice(d.qt, 1); DR.queue.splice(to, 0, q); $("#queue").innerHTML = queueView();
}, true);
/* Batches ziehen: Karte → Gruppe (hinzufügen) oder Account (verschieben); Chip aus der Gruppe ziehen = entfernen */
let DRAG = null;
document.addEventListener("dragstart", e => {
  const c = e.target.closest?.("[data-drag]"), ch = e.target.closest?.("[data-gchip]");
  const gc = e.target.closest?.("[data-gdrag]"), pi = e.target.closest?.("[data-pitem]");
  if (pi) { const [acc, i] = pi.dataset.pitem.split("|"); DRAG = {plan: acc, idx: +i, key: pi.dataset.pitem, dropped: false}; pi.classList.add("dragging"); }
  else if (ch) { DRAG = {key: ch.dataset.gchip, from: ch.dataset.from, chip: true, dropped: false}; }
  else if (c) { DRAG = {key: c.dataset.drag, acc: ST.cAcc, dropped: false}; c.classList.add("dragging"); }
  else if (gc) { DRAG = {group: gc.dataset.gdrag, key: gc.dataset.gdrag, dropped: false}; gc.classList.add("dragging"); }
  else return;
  e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", DRAG.key); document.body.classList.add("dragmode");
});
document.addEventListener("dragend", e => {
  document.body.classList.remove("dragmode"); document.querySelectorAll(".dragging,.dhover").forEach(x => x.classList.remove("dragging", "dhover"));
  const d = DRAG; DRAG = null;
  if (d?.chip && !d.dropped && ST.groups[d.from]) {   // Chip ins Leere gezogen → raus aus der Gruppe
    const g = ST.groups[d.from]; g.batches = (g.batches || []).filter(k => k !== d.key);
    busy(null, async () => { await commit([groupsFile()], `Steuerzentrale: ${d.key} aus Gruppe ${d.from}`); toast(`„${d.key}“ aus „${d.from}“ genommen.`); render(); });
  }
});
["dragenter", "dragover"].forEach(ev => document.addEventListener(ev, e => {
  if (!DRAG) return;
  const pt = DRAG.plan && e.target.closest?.("[data-pitem]");
  if (DRAG.plan) { if (pt && pt.dataset.pitem.startsWith(DRAG.plan + "|")) { e.preventDefault(); pt.classList.add("dhover"); } return; }
  const t = e.target.closest?.("[data-gdrop],[data-adrop]"); if (!t) return;
  if (t.dataset.adrop ? !(DRAG.group || DRAG.chip || DRAG.acc === LIB) : DRAG.group) return;
  e.preventDefault(); e.dataTransfer.dropEffect = "move"; t.classList.add("dhover");
}));
document.addEventListener("dragleave", e => { const t = e.target.closest?.("[data-gdrop],[data-adrop],[data-pitem]"); if (t && !t.contains(e.relatedTarget)) t.classList.remove("dhover"); });
document.addEventListener("drop", e => {
  if (!DRAG) return;
  if (DRAG.plan) {   // Reihenfolge im Account ändern
    const pt = e.target.closest?.("[data-pitem]"); if (!pt) return; e.preventDefault();
    const [a, to] = pt.dataset.pitem.split("|"), d = DRAG; d.dropped = true; if (a !== d.plan || +to === d.idx) return;
    const items = planItems(ST.cfg[a]); items.splice(+to, 0, items.splice(d.idx, 1)[0]);
    return busy(null, async () => { await savePlan(a, items, `Steuerzentrale: ${a} Reihenfolge`); toast(`${a}: Reihenfolge gespeichert.`); });
  }
  const t = e.target.closest?.("[data-gdrop],[data-adrop]"); if (!t) return;
  e.preventDefault(); const d = DRAG; d.dropped = true; t.classList.remove("dhover");
  if (t.dataset.adrop && !d.group) {   // einzelner Batch → Account (kommt ans Ende der Reihenfolge)
    const a = t.dataset.adrop, items = planItems(ST.cfg[a]); if (items.some(it => it.t === "b" && it.k === d.key)) return toast(`„${d.key}“ ist bei ${a} schon drin.`);
    items.push({t: "b", k: d.key}); d.chip = false;
    return busy(null, async () => { await savePlan(a, items, `Steuerzentrale: ${d.key} an ${a}`); toast(`„${d.key}“ ist jetzt bei ${a}, der Reihe nach 1 → Ende.`); });
  }
  if (t.dataset.adrop && d.group) {
    const a = t.dataset.adrop, c = ST.cfg[a]; if (c.gruppe === d.group) return;
    c.gruppe = d.group; delete c.gruppe_pos;
    return busy(null, async () => { await saveCfg(`Steuerzentrale: ${a} Gruppe ${d.group}`); toast(`${a} postet jetzt aus „${d.group}“.`); render(); });
  }
  if (t.dataset.gdrop && !d.group) {
    const n = t.dataset.gdrop, g = ST.groups[n]; if (!g || (d.chip && d.from === n)) return;
    g.batches = [...new Set([...(g.batches || []), d.key])];
    if (d.chip && ST.groups[d.from]) ST.groups[d.from].batches = ST.groups[d.from].batches.filter(k => k !== d.key);
    busy(null, async () => { await commit([groupsFile()], `Steuerzentrale: ${d.key} in Gruppe ${n}`); toast(`„${d.key}“ ist jetzt in „${n}“.`); render(); });
  }
});
["dragenter", "dragover"].forEach(ev => document.addEventListener(ev, e => { const d = e.target.closest?.("#drop"); if (d) { e.preventDefault(); d.classList.add("hover"); } }));
["dragleave", "drop"].forEach(ev => document.addEventListener(ev, e => { const d = e.target.closest?.("#drop"); if (d) { e.preventDefault(); d.classList.remove("hover"); if (ev === "drop") addFiles(e.dataTransfer.files); } }));

/* ---------- Einstellungen (Header) ---------- */
function openSettings() {
  $("#modal").innerHTML = `<div class="box"><div class="mh"><b>Einstellungen</b><button class="btn icon ghost" data-a="mclose">${icon("x")}</button></div>
    <form class="mb form" id="settingsForm">
      <div class="row2"><div class="field"><label>GitHub-Benutzername</label><input class="input" name="owner" value="${esc(SET.owner)}" required></div>
        <div class="field"><label>Repo-Name</label><input class="input" name="repo" value="${esc(SET.repo)}" required></div></div>
      <div class="field"><label>GitHub-Token</label><input class="input" name="token" type="password" placeholder="${SET.token ? "gespeichert, leer lassen zum Behalten" : "github_pat_…"}"></div>
      <div class="field"><label>TikTok Client Key</label><input class="input" name="clientKey" value="${esc(SET.clientKey || "")}"><div class="hint">Aus deiner TikTok-Developer-App. Wird zum Verbinden der Accounts gebraucht.</div></div>
      <div class="card"><h4>TikTok-Signaturdatei</h4><p>Für die URL-Verifizierung in der TikTok-Developer-App: die heruntergeladene Datei hier auswählen. Sie wird direkt auf deine Seite gelegt.</p>
        <div style="display:flex;gap:8px;align-items:center;margin-top:10px;flex-wrap:wrap"><input type="file" id="sigFile" accept=".txt,text/plain"><button type="button" class="btn sm accent" data-a="sigup">${icon("upload")}Hochladen</button></div>
        <div class="hint" id="sigHint">${(ST.tree || []).filter(t => /^docs\/tiktok[^/]*\.txt$/i.test(t.path)).map(t => "Vorhanden: " + esc(t.path.slice(5))).join(" · ")}</div></div>
      <details class="dzone"><summary>Erweitert</summary>
        <div class="card"><h4>Post-Runden zurücksetzen</h4><p>Setzt die Runden und „Heute gesendet“ auf 0, alle Posts kommen wieder von vorne dran. Statistiken, Aufrufe, Follower und deine Posts bleiben erhalten.</p>
          <div style="display:flex;gap:8px;align-items:center;margin-top:10px;flex-wrap:wrap"><select class="select" id="resetAcc" style="width:auto"><option value="all">Alle Accounts</option>${ACCOUNTS.filter(a => (ST.posted[a] || []).length).map(a => `<option value="${a}">${a} · ${esc(nameText(a))}</option>`).join("")}</select>
          <button type="button" class="btn sm danger" data-a="reset1">${icon("refresh")}Zurücksetzen …</button></div></div>
      </details>
      <div class="mf"><button type="button" class="btn danger" data-a="logout">Abmelden</button><button class="btn accent" type="submit">${icon("check")}Speichern</button></div>
    </form></div>`;
  $("#modal").classList.add("on");
}

/* ---------- Post-Runden zurücksetzen (doppelte Bestätigung) ---------- */
function resetModal(t, step) {
  const accs = t === "all" ? ACCOUNTS.filter(a => (ST.posted[a] || []).length) : [t];
  const who = t === "all" ? `alle Accounts (${accs.join(", ") || "keine Daten"})` : `${t} · ${esc(nameText(t))}`;
  $("#modal").innerHTML = `<div class="box"><div class="mh"><b>${step === 1 ? "Post-Runden zurücksetzen?" : "Letzte Bestätigung"}</b><button class="btn icon ghost" data-a="mclose">${icon("x")}</button></div>
    <div class="mb"><p style="margin:0 0 10px">${step === 1 ? `Für <b>${who}</b> werden Runde und „Heute gesendet“ auf 0 gesetzt. Alle Posts kommen wieder von vorne dran.`
      : `Bist du ganz sicher? <b>${who}</b> startet danach wieder bei Runde 1. Stats und Posts bleiben, der bisherige Verlauf wird im Archiv aufgehoben.`}</p>
      <div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn" data-a="mclose">Abbrechen</button>
      ${step === 1 ? `<button class="btn danger" data-a="reset2" data-t="${t}">Ja, weiter</button>` : `<button class="btn danger-solid" data-a="resetgo" data-t="${t}">${icon("refresh")}Endgültig zurücksetzen</button>`}</div></div></div>`;
  $("#modal").classList.add("on");
}
async function resetRounds(t) {
  const accs = (t === "all" ? ACCOUNTS : [t]).filter(a => (ST.posted[a] || []).length);
  if (!accs.length) { closeModal(); return toast("Da gibt es nichts zurückzusetzen."); }
  const files = [];
  for (const a of accs) {   // Verlauf ins Archiv, posted.json leeren
    let arch = []; const ap = `state/${D(a)}/posted_archiv.json`;
    if (ST.paths.has(ap)) { try { arch = JSON.parse(b64ToText((await gh(`${R()}/contents/${ap}?ref=${ST.branch}`)).content)); } catch { arch = []; } }
    const stamp = new Date().toISOString();
    files.push({path: ap, b64: textToB64(JSON.stringify([...arch, ...ST.posted[a].map(e => ({...e, zurueckgesetzt: stamp}))], null, 1) + "\n")},
               {path: `state/${D(a)}/posted.json`, b64: textToB64("[]\n")});
  }
  await commit(files, `Steuerzentrale: Post-Runden zurückgesetzt (${accs.join(", ")})`);
  accs.forEach(a => { ST.posted[a] = []; });
  closeModal(); toast(`Zurückgesetzt: ${accs.join(", ")}. Runde 1, heute gesendet 0.`); load(true);
}

/* ---------- TikTok verbinden ---------- */
function startConnect(acc) {
  if (SOON()) return toast(PLAT === "yt" ? "YouTube verbinden kommt im nächsten Schritt (Google-Cloud-Projekt einrichten)." : "Instagram verbinden kommt im nächsten Schritt (Meta-Entwickler-App einrichten).", true);
  acc = D(acc);
  if (!SET.clientKey) { toast("Bitte zuerst in den Einstellungen (Zahnrad oben) den TikTok Client Key eintragen.", true); return openSettings(); }
  const state = acc + "." + Math.random().toString(36).slice(2);
  sessionStorage.setItem("tt_state", state); sessionStorage.setItem("tt_account", acc);
  const redirect = new URL("callback.html", location.href).href.split("?")[0];
  const p = new URLSearchParams({client_key: SET.clientKey, response_type: "code", scope: SCOPE, redirect_uri: redirect, state, disable_auto_auth: "1"});
  location.href = "https://www.tiktok.com/v2/auth/authorize/?" + p;
}

/* ---------- Start ---------- */
document.addEventListener("DOMContentLoaded", () => {
  let u = {}; try { u = JSON.parse(localStorage.getItem("cd.ui") || "{}"); } catch {}
  if (u.forge && SET.token) { FORGE = true; if (typeof FG !== "undefined" && u.fview) FG.view = u.fview; }
  render();
  // Neuladen: gleiche Plattform, Tab und Account wie vorher (nur mit Token); sonst Startseite
  if (!FORGE && u.plat && PL[u.plat] && SET.token && SET.owner && SET.repo) {
    setPlat(u.plat); Object.assign(ST, {cfg: null, posted: {}, stats: {}, groups: {}, tree: [], paths: new Set(), view: u.view || "dash", cAcc: u.acc || null, open: null, lastView: null}); load();
  }
  setInterval(() => { if (document.visibilityState === "visible" && SET.token && ST.cfg && !$("#modal").classList.contains("on") && !DR.queue.length && !(ST.open && ST.tab === "settings") && !(ST.view === "content" && (BM.ren || BM.pren || BM.sel))) load(true); }, 60000);
});
window.__CD = {ST, postsFor, accState, tzNow};   // für Tests
document.addEventListener("mousedown", e => { if (e.target.id === "modal") closeModal(); });

/* ---------- Theme ---------- */
function toggleTheme() {
  const light = document.documentElement.dataset.theme !== "light";
  if (light) document.documentElement.dataset.theme = "light"; else delete document.documentElement.dataset.theme;
  localStorage.setItem("cd.theme", light ? "light" : "dark");
}

/* ---------- Analytics ---------- */
const nf = new Intl.NumberFormat("de-DE"), nfc = new Intl.NumberFormat("de-DE", {notation: "compact", maximumFractionDigits: 1});
const fmt = n => n == null ? "–" : Math.abs(n) >= 100000 ? nfc.format(n) : nf.format(n);
const goalOf = a => (ST.cfg[a] && ST.cfg[a].follower_ziel) || 1000;
const followersOf = a => ST.stats[a]?.profile?.follower_count ?? (ST.stats[a]?.history || []).slice(-1)[0]?.followers;

function growth(hist, days = 7) {
  if (!hist || hist.length < 2) return null;
  const last = hist[hist.length - 1], lastD = new Date(last.date);
  const base = [...hist].reverse().find(h => (lastD - new Date(h.date)) / 864e5 >= days) || hist[0];
  const d = (lastD - new Date(base.date)) / 864e5;
  if (d <= 0) return null;
  return {delta: last.followers - base.followers, days: d, perDay: (last.followers - base.followers) / d};
}
function eta(a) {
  const f = followersOf(a), goal = goalOf(a), g = growth(ST.stats[a]?.history, 14);
  if (f == null) return "";
  if (f >= goal) return "Ziel erreicht 🎉";
  if (!g || g.perDay <= 0) return "Tempo wird ab ein paar Tagen Daten berechnet";
  const days = Math.ceil((goal - f) / g.perDay);
  const when = new Date(Date.now() + days * 864e5).toLocaleDateString("de-DE", {month: "long", year: "numeric"});
  const span = days < 14 ? `${days} Tagen` : days < 90 ? `${Math.round(days / 7)} Wochen` : `${Math.round(days / 30)} Monaten`;
  return `Bei aktuellem Tempo in ca. ${span} (${when})`;
}
function milestones(goal) { return [...new Set([.1, .25, .5, .75].map(x => Math.round(goal * x)).filter(m => m > 0 && m < goal).concat(goal))]; }

function goalBar(a, big) {
  const f = followersOf(a) || 0, goal = goalOf(a), pct = Math.min(100, 100 * f / goal);
  const ms = milestones(goal);
  return `<div class="goalbar${big ? " big" : ""}"><div class="fill" style="width:${pct}%"></div>
    ${ms.map(m => `<span class="tick ${f >= m ? "hit" : ""}" style="left:${100 * m / goal}%"><i></i><b>${m >= 1000 ? m / 1000 + "k" : m}</b></span>`).join("")}</div>`;
}
function goalMini(a) {
  const st = ST.stats[a]; if (!st || followersOf(a) == null) return "";
  const f = followersOf(a), goal = goalOf(a);
  return `<div class="prog"><div class="row"><span>Follower-Ziel</span><b>${fmt(f)} / ${fmt(goal)}</b></div><div class="bar gbar"><div style="width:${Math.min(100, 100 * f / goal)}%"></div></div></div>`;
}

function analyticsView() {
  const accs = ACCOUNTS.filter(a => ST.cfg[a]?.enabled || ST.stats[a]);
  if (ST.anaAcc !== "all" && !accs.includes(ST.anaAcc)) ST.anaAcc = "all";
  const sel = ST.anaAcc === "all" ? accs : [ST.anaAcc];
  const withData = sel.filter(a => ST.stats[a]?.profile && Object.keys(ST.stats[a].profile).length);
  const upd = withData.map(a => ST.stats[a].updated).sort().pop();
  const head = `<div class="hero"><div><h1>Analytics</h1><p>${upd ? `Stand: ${relTime(upd)} · aktualisiert sich alle paar Stunden automatisch` : "Statistiken deiner verbundenen Accounts"}</p></div><div class="spacer"></div>
    <button class="btn" data-a="statsnow">${icon("refresh")}Refresh Statistics</button></div>
    <div class="seg ana-seg"><button class="${ST.anaAcc === "all" ? "on" : ""}" data-a="ana" data-acc="all">Alle Accounts</button>${accs.map(a => `<button class="${ST.anaAcc === a ? "on" : ""}" data-a="ana" data-acc="${a}">${a} · ${esc(nameText(a))}</button>`).join("")}</div>`;
  const problems = sel.map(a => {
    const st = ST.stats[a];
    if (!ST.paths.has(`state/${D(a)}/token.enc`)) return `<div class="note">${idBadge(a)}<div><b>${a} ist noch nicht mit ${PN()} verbunden.</b><span>Ohne Verbindung keine Statistiken.</span></div><button class="btn sm accent" data-a="connect" data-acc="${a}">${icon("link")}Verbinden</button></div>`;
    if (st?.error === "scope") return `<div class="note">${idBadge(a)}<div><b>${a}: Analytics-Rechte fehlen.</b><span>In deiner TikTok-Developer-App unter <b>Scopes</b> „user.info.stats“, „user.info.profile“ und „video.list“ hinzufügen, dann neu verbinden.</span></div><button class="btn sm accent" data-a="connect" data-acc="${a}">${icon("link")}Neu verbinden</button></div>`;
    if (!st) return `<div class="note">${idBadge(a)}<div><b>${a}: Noch keine Daten.</b><span>Kommen mit dem nächsten Lauf des Planers, oder klick oben auf „Jetzt aktualisieren“.</span></div></div>`;
    return "";
  }).join("");
  if (!withData.length) return head + `<div style="margin-top:18px;display:flex;flex-direction:column;gap:10px">${problems || '<div class="panel empty">Noch kein Account aktiv.</div>'}</div>`;

  // Kennzahlen
  const followers = withData.reduce((n, a) => n + (followersOf(a) || 0), 0);
  const likes = withData.reduce((n, a) => n + (ST.stats[a].profile.likes_count || 0), 0);
  const vids = withData.flatMap(a => (ST.stats[a].videos || []).map(v => ({...v, acc: a})));
  const views = vids.reduce((n, v) => n + (v.view_count || 0), 0);
  const inter = vids.reduce((n, v) => n + (v.like_count || 0) + (v.comment_count || 0) + (v.share_count || 0), 0);
  const er = views ? (100 * inter / views) : null;
  const delta = withData.reduce((n, a) => { const g = growth(ST.stats[a].history, 7); return g ? n + g.delta : n; }, 0);
  const hasDelta = withData.some(a => growth(ST.stats[a].history, 7));

  // Verlauf (Summe pro Tag)
  const byDate = {};
  withData.forEach(a => (ST.stats[a].history || []).forEach(h => { byDate[h.date] = (byDate[h.date] || 0) + h.followers; }));
  const series = Object.entries(byDate).sort().map(([date, v]) => ({label: new Date(date).toLocaleDateString("de-DE", {day: "numeric", month: "short"}), v}));
  const recent = [...vids].sort((x, y) => (y.create_time || 0) - (x.create_time || 0));
  const bars = recent.slice(0, 20).reverse().map(v => ({label: v.create_time ? new Date(v.create_time * 1000).toLocaleDateString("de-DE", {day: "numeric", month: "short"}) : "", v: v.view_count || 0, title: v.title || v.video_description || ""}));
  const top = [...vids].sort((x, y) => (y.view_count || 0) - (x.view_count || 0)).slice(0, 8);

  const goals = withData.map(a => {
    const f = followersOf(a), goal = goalOf(a), pct = Math.min(100, 100 * f / goal), g = growth(ST.stats[a].history, 7);
    const nextM = milestones(goal).find(m => m > f);
    return `<div class="goal">
      <div class="goal-h">${avatar(a)}<div class="t"><b>${nameHtml(a)}</b><span>${ST.stats[a].profile.username ? "@" + esc(ST.stats[a].profile.username) : a}</span></div>
        <div class="goal-n"><b>${fmt(f)}</b><span>von ${fmt(goal)} · ${pct < 10 ? pct.toFixed(1) : Math.round(pct)} %</span></div></div>
      ${goalBar(a, ST.anaAcc !== "all")}
      <div class="goal-f"><span>${g ? `<b class="${g.delta >= 0 ? "up" : "down"}">${g.delta >= 0 ? "+" : ""}${fmt(g.delta)}</b> in ${Math.round(g.days)} Tagen` : "Wachstum ab dem 2. Tag"}</span>
        <span>${nextM && f < goal ? `Nächster Meilenstein: <b>${fmt(nextM)}</b> (noch ${fmt(nextM - f)})` : ""}</span></div>
      <div class="goal-eta">${icon("clock")}${esc(eta(a))}</div></div>`;
  }).join("");

  return head + (problems ? `<div style="margin-top:18px;display:flex;flex-direction:column;gap:10px">${problems}</div>` : "") + `
  <div class="section-h"><h2>Ziel: ${ST.anaAcc === "all" ? "1.000 Follower pro Account" : fmt(goalOf(ST.anaAcc)) + " Follower"}</h2></div>
  <div class="goals ${ST.anaAcc === "all" ? "" : "single"}">${goals}</div>
  <div class="stats" style="margin-top:16px">
    <div class="stat feature"><div class="k">${icon("users")}Follower</div><div class="v">${fmt(followers)}</div><div class="s">${hasDelta ? `<span class="${delta >= 0 ? "up" : "down"}">${delta >= 0 ? "+" : ""}${fmt(delta)}</span> in 7 Tagen` : "Veränderung ab dem 2. Tag"}</div></div>
    <div class="stat c-pink"><div class="k">${icon("spark")}Likes gesamt</div><div class="v">${fmt(likes)}</div><div class="s">auf allen Posts</div></div>
    <div class="stat c-ok"><div class="k">${icon("play")}Aufrufe</div><div class="v">${fmt(views)}</div><div class="s">letzte ${vids.length} Posts</div></div>
    <div class="stat c-warn"><div class="k">${icon("send")}Engagement-Rate</div><div class="v">${er == null ? "–" : er.toFixed(1).replace(".", ",") + " %"}</div><div class="s">Likes + Kommentare + Shares pro Aufruf</div></div>
  </div>
  <div class="charts">
    <div class="panel chart-p"><div class="chart-h"><b>Follower-Verlauf</b><span>${ST.anaAcc === "all" ? "alle Accounts zusammen" : ST.anaAcc}</span></div>
      ${series.length >= 2 ? `<div class="chart" data-chart="line" data-series='${esc(JSON.stringify(series))}'></div>` : `<div class="empty">Der Verlauf erscheint ab dem zweiten Tag mit Daten.</div>`}</div>
    <div class="panel chart-p"><div class="chart-h"><b>Aufrufe der letzten Posts</b><span>${bars.length} Posts</span></div>
      ${bars.length ? `<div class="chart" data-chart="bar" data-series='${esc(JSON.stringify(bars))}'></div>` : `<div class="empty">Noch keine veröffentlichten Posts gefunden.</div>`}</div>
  </div>
  ${themesPanel(withData)}
  <div class="section-h"><h2>Top-Posts</h2><span class="count">nach Aufrufen</span></div>
  <div class="panel">${top.length ? `<div class="toprow head"><span></span><span>Post</span><span>Aufrufe</span><span>Likes</span><span>Kommentare</span><span>Shares</span><span>Rate</span></div>` + top.map(v => {
    const r = v.view_count ? 100 * ((v.like_count || 0) + (v.comment_count || 0) + (v.share_count || 0)) / v.view_count : 0;
    return `<a class="toprow" href="${esc(v.share_url || "#")}" target="_blank" rel="noopener"><span class="cover" style="${v.cover_image_url ? `background-image:url('${esc(v.cover_image_url)}')` : ""}"></span>
      <span class="ttl"><b>${esc(v.title || v.video_description || "Ohne Titel")}</b><small>${ST.anaAcc === "all" ? v.acc + " · " : ""}${v.create_time ? new Date(v.create_time * 1000).toLocaleDateString("de-DE") : ""}</small></span>
      <span>${fmt(v.view_count)}</span><span>${fmt(v.like_count)}</span><span>${fmt(v.comment_count)}</span><span>${fmt(v.share_count)}</span><span>${r.toFixed(1).replace(".", ",")} %</span></a>`;
  }).join("") : `<div class="empty">Noch keine Posts.</div>`}</div>`;
}

/* Top-Hook-Analyse: welches Thema holt im Schnitt die meisten Aufrufe */
function themesPanel(accs) {
  const rows = accs.flatMap(a => (ST.stats[a].themes || []).map(r => ({...r, acc: a})));
  const hours = accs.map(a => [a, ST.stats[a].best_hours]).filter(([, h]) => h && h.length);
  const head = `<div class="section-h"><h2>Top-Themen</h2><span class="count">Ø Aufrufe pro Post</span></div>`;
  if (!rows.length) return head + `<div class="panel empty">Erscheint, sobald veröffentlichte Posts aus Slidewise Aufrufe haben. Das Thema kommt aus dem Ordnernamen, z. B. „001_luftpolsterfolie_01“ = luftpolsterfolie.</div>`;
  rows.sort((x, y) => y.avg_views - x.avg_views);
  const max = Math.max(1, ...rows.map(r => r.avg_views));
  return head + `<div class="panel themes">${rows.slice(0, 12).map((r, i) => `<div class="th-row">
      <span class="th-rank">${i === 0 ? "🏆" : i + 1}</span>
      <span class="th-name"><b>${esc(r.theme)}</b><small>${accs.length > 1 ? esc(nameText(r.acc)) + " · " : ""}${r.posts} ${r.posts === 1 ? "Post" : "Posts"} · ${String(r.er).replace(".", ",")} % Rate</small></span>
      <span class="th-bar"><span style="width:${Math.max(3, Math.round(100 * r.avg_views / max))}%"></span></span>
      <span class="th-v">${fmt(r.avg_views)}</span></div>`).join("")}</div>
    ${hours.length ? `<div class="note" style="margin-top:12px"><span class="nicon">${icon("clock")}</span><div><b>Beste Uhrzeiten</b><span>${hours.map(([a, h]) => `${esc(nameText(a))}: ${h.map(x => String(x).padStart(2, "0") + ":00").join(", ")}${ST.cfg[a]?.zeiten_auto === false ? " (nicht automatisch übernommen)" : ""}`).join(" · ")}</span></div></div>` : ""}`;
}

/* einfache SVG-Diagramme mit Hover */
function bindCharts() {
  document.querySelectorAll("[data-chart]").forEach(el => {
    const data = JSON.parse(el.dataset.series), type = el.dataset.chart;
    const W = el.clientWidth || 520, H = 220, P = {l: 44, r: 12, t: 14, b: 26};
    const max = Math.max(1, ...data.map(d => d.v)), min = type === "line" ? Math.min(...data.map(d => d.v)) : 0;
    const lo = type === "line" ? Math.max(0, min - (max - min) * 0.15) : 0, hi = max + (max - lo) * 0.08 || 1;
    const y = v => P.t + (H - P.t - P.b) * (1 - (v - lo) / (hi - lo));
    const iw = W - P.l - P.r, step = iw / Math.max(1, type === "line" ? data.length - 1 : data.length);
    const x = i => type === "line" ? P.l + i * step : P.l + i * step + step / 2;
    const ticks = [0, 1, 2, 3].map(i => lo + (hi - lo) * i / 3);
    let g = ticks.map(t => `<line x1="${P.l}" x2="${W - P.r}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${P.l - 8}" y="${y(t) + 4}" text-anchor="end" class="ax">${fmt(Math.round(t))}</text>`).join("");
    const every = Math.ceil(data.length / 6);
    g += data.map((d, i) => i % every === 0 || i === data.length - 1 ? `<text x="${x(i)}" y="${H - 6}" text-anchor="middle" class="ax">${esc(d.label)}</text>` : "").join("");
    if (type === "line") {
      const pts = data.map((d, i) => `${x(i)},${y(d.v)}`).join(" ");
      g += `<polygon points="${P.l},${y(lo)} ${pts} ${x(data.length - 1)},${y(lo)}" class="area"/><polyline points="${pts}" class="line"/>`;
      g += `<circle cx="${x(data.length - 1)}" cy="${y(data[data.length - 1].v)}" r="4.5" class="dot"/>`;
    } else {
      const bw = Math.max(3, Math.min(28, step - 4));
      g += data.map((d, i) => { const top = y(d.v), h = Math.max(1, y(0) - top); return `<path class="barr" d="M${x(i) - bw / 2},${y(0)} v${-(h - Math.min(4, h))} q0,-${Math.min(4, h)} ${Math.min(4, bw / 2)},-${Math.min(4, h)} h${bw - 2 * Math.min(4, bw / 2)} q${Math.min(4, bw / 2)},0 ${Math.min(4, bw / 2)},${Math.min(4, h)} v${h - Math.min(4, h)} z"/>`; }).join("");
    }
    g += `<line class="cross" x1="0" x2="0" y1="${P.t}" y2="${H - P.b}" style="display:none"/>`;
    g += data.map((d, i) => `<rect class="hit" data-i="${i}" x="${x(i) - step / 2}" y="${P.t}" width="${step}" height="${H - P.t - P.b}"/>`).join("");
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img">${g}</svg><div class="tip" hidden></div>`;
    const tip = el.querySelector(".tip"), cross = el.querySelector(".cross");
    el.querySelectorAll(".hit").forEach(r => {
      r.addEventListener("mouseenter", () => {
        const i = +r.dataset.i, d = data[i];
        tip.hidden = false; tip.innerHTML = `<b>${fmt(d.v)}</b> ${type === "line" ? "Follower" : "Aufrufe"}<span>${esc(d.label)}${d.title ? " · " + esc(d.title.slice(0, 40)) : ""}</span>`;
        tip.style.left = Math.min(W - 170, Math.max(0, x(i) - 80)) + "px"; tip.style.top = Math.max(0, y(d.v) - 58) + "px";
        cross.setAttribute("x1", x(i)); cross.setAttribute("x2", x(i)); cross.style.display = "";
      });
      r.addEventListener("mouseleave", () => { tip.hidden = true; cross.style.display = "none"; });
    });
  });
}
window.addEventListener("resize", () => { if (ST.view === "analytics") bindCharts(); });
