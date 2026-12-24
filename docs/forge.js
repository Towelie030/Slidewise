/* Autoforge (V1.12: Bot pro Project, Zeit-Slots, Projects-Startseite; Grundgerüst V1.10): Grundgerüst. Projects, Queue mit Freigabe, Script-Editor, Vorschau fertiger Videos,
   Daily Limit und API-Key-Status. Daten liegen im Repo unter forge/ (projects.json, queue.json, settings.json).
   Gerendert wird noch nichts: Videos und Skripte per KI kommen in den nächsten Paketen. */
"use strict";

const FG = {view: "dash", loaded: false, loading: false, projects: [], queue: [], settings: null, chat: {}, status: {}, secrets: null, filter: "all", deleted: new Set(), acc: {tt: {}, yt: {}, ig: {}}, wmLocal: {}};
const FORGE_FILES = {projects: "forge/projects.json", queue: "forge/queue.json", settings: "forge/settings.json", chat: "forge/chat.json", status: "forge/status.json", styles: "forge/styles.json", looks: "forge/looks.json", refs: "forge/references.json"};
const FORGE_DEFAULT_SETTINGS = {daily_limit: 5, currency: "USD", spent: {}};
const FSTAT = {   // Reihenfolge = Ablauf
  idea: {label: "Idea", cls: "mute"},
  script: {label: "Script", cls: "acc-c"},
  review: {label: "Review", cls: "warn"},
  approved: {label: "Approved", cls: "ok"},
  done: {label: "Done", cls: "ok"},
  rejected: {label: "Rejected", cls: "err"},
};
const FKEYS = [
  {name: "ANTHROPIC_API_KEY", what: "Claude schreibt Ideen und Scripts", need: "Paket A"},
  {name: "HIGGSFIELD_API_KEY", what: "KI-Videos für den Ad mode", need: "später"},
  {name: "ELEVENLABS_API_KEY", what: "Voiceover (ElevenLabs)", need: "Videos"},
];
const fid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const fToday = () => new Date().toLocaleDateString("sv-SE", {timeZone: "Europe/Berlin"});
const fMoney = n => (Math.round((n || 0) * 100) / 100).toLocaleString("de-DE", {minimumFractionDigits: 2, maximumFractionDigits: 2}) + " $";
const fProj = id => FG.projects.find(p => p.id === id);
const fItem = id => FG.queue.find(q => q.id === id);
const fSpentToday = () => (FG.settings?.spent || {})[fToday()] || 0;

async function forgeRead(path, fallback) {
  try { return JSON.parse(b64ToText((await gh(`${R()}/contents/${path}?ref=${ST.branch}`)).content)); }
  catch (e) { if (e.status === 404) return fallback; throw e; }
}
async function forgeLoad() {
  if (FG.loading) return; FG.loading = true; FG.error = null;
  try {
    const repo = await gh(R()); ST.branch = repo.default_branch;
    const [p, q, s, c, st, sty, lks] = await Promise.all([forgeRead(FORGE_FILES.projects, []), forgeRead(FORGE_FILES.queue, []), forgeRead(FORGE_FILES.settings, null), forgeRead(FORGE_FILES.chat, {}), forgeRead(FORGE_FILES.status, {}), forgeRead(FORGE_FILES.styles, {}), forgeRead(FORGE_FILES.looks, [])]);
    FG.projects = Array.isArray(p) ? p : []; FG.queue = Array.isArray(q) ? q : [];
    FG.settings = {...FORGE_DEFAULT_SETTINGS, ...(s || {})}; FG.chat = c || {}; FG.status = st || {}; FG.styles = sty || {}; FG.looks = Array.isArray(lks) ? lks : []; FG.refs = await forgeRead(FORGE_FILES.refs, {groups: []}); if (!Array.isArray(FG.refs.groups)) FG.refs = {groups: []}; FG.loaded = true; fRefPoll();
    forgeSecrets(); forgeAccounts(); fStyleNotify();
  } catch (e) { FG.error = e.message || String(e); }
  FG.loading = false; if (FORGE) render();
  const lp = document.getElementById("fLookPrev"); if (lp) lp.innerHTML = fLookPrevHtml(lp.dataset.p);
}
function fStyleNotify() {   // Bescheid, sobald die Look-Vorschau fertig ist (Toast + Browser-Hinweis)
  const first = !FG.styleSeen; FG.styleSeen = FG.styleSeen || new Set();
  for (const p of FG.projects) {
    const r = p.preview_req?.id, S = FG.styles?.[p.id]; if (!r || S?.preview_req !== r || FG.styleSeen.has(r)) continue;
    FG.styleSeen.add(r); if (first) continue;
    const ok = !S.error, msg = ok ? `Look-Vorschau für „${p.name}“ ist fertig.` : `Look-Vorschau für „${p.name}“ hat nicht geklappt.`;
    toast(msg, !ok);
    try { if (window.Notification && Notification.permission === "granted") new Notification("Slidewise", {body: msg}); } catch (e) {}
  }
}
async function forgeSecrets() {   // nur die Namen; GitHub gibt Werte nie heraus. Braucht Token-Recht "Secrets: read".
  try { FG.secrets = new Set(((await gh(`${R()}/actions/secrets?per_page=100`)).secrets || []).map(s => s.name)); }
  catch { FG.secrets = "unknown"; }
  if (FORGE && FG.view === "settings") render();
}
const fData = k => ({projects: FG.projects, queue: FG.queue, settings: FG.settings, chat: FG.chat, refs: FG.refs})[k];
const fFile = k => ({path: FORGE_FILES[k], b64: textToB64(JSON.stringify(fData(k), null, 2) + "\n")});
/* Vor dem Speichern mit dem neuesten Stand im Repo zusammenführen: AUTO (Workflow) schreibt dieselben Dateien. */
async function forgeMerge(k) {
  const remote = await forgeRead(FORGE_FILES[k], null); if (!remote) return;
  if (k === "queue") {
    const loc = new Map(FG.queue.map(q => [q.id, q]));
    for (const r of remote) { const l = loc.get(r.id); if (FG.deleted.has(r.id)) continue;
      if (!l) FG.queue.push(r); else if ((r.updated || "") > (l.updated || "")) Object.assign(l, r); }
  } else if (k === "chat") {
    for (const [id, msgs] of Object.entries(remote)) { if (FG.deleted.has(id)) continue; const mine = FG.chat[id] || [], seen = new Set(mine.map(m => m.at + m.text));
      FG.chat[id] = [...mine, ...msgs.filter(m => !seen.has(m.at + m.text))].sort((a, b) => (a.at || "").localeCompare(b.at || "")); }
  } else if (k === "refs") {
    for (const rg of (remote.groups || [])) { let lg = FG.refs.groups.find(g => g.id === rg.id); if (!lg) { if (FG.refDeleted?.has(rg.id)) continue; FG.refs.groups.push(lg = {...rg, videos: []}); }
      for (const rv of (rg.videos || [])) { const lv = lg.videos.find(v => v.id === rv.id); if (!lv) { if (!FG.refDeleted?.has(rv.id)) lg.videos.push(rv); } else if (rv.status !== "running" && lv.status === "running" && (rv.updated || "") >= (lv.restarted || "")) Object.assign(lv, rv); } }
  } else if (k === "settings") FG.settings.spent = {...(remote.spent || {}), ...Object.fromEntries(Object.entries(FG.settings.spent || {}).filter(([d, v]) => v > ((remote.spent || {})[d] || 0)))};
}
async function forgeSave(keys, msg, extra = []) { for (const k of keys) await forgeMerge(k); await commit([...keys.map(fFile), ...extra], "Autoforge: " + msg); }

/* ---------- Ansichten ---------- */
function forgeView() {
  if (!FG.loaded && !FG.loading && !FG.error) forgeLoad();
  document.title = "Autoforge";
  const tab = (v, t, n) => `<button data-f="view" data-v="${v}" class="${FG.view === v ? "on" : ""}">${t}${n ? ` <em>${n}</em>` : ""}</button>`;
  const open = FG.queue.filter(q => q.status === "review").length;
  const head = `<div class="fhead"><div class="fnav">${tab("dash", "Dashboard")}${tab("projects", "Projects", FG.projects.length || "")}${tab("review", "Review", open || "")}${tab("queue", "Queue")}${tab("posted", "Posted")}${tab("settings", "Settings")}</div></div>`;
  if (FG.error) return head + `<div class="setup"><h1>Autoforge konnte nicht laden</h1><p class="lead">${esc(FG.error)}</p><button class="btn" data-f="reload">${icon("refresh")}Nochmal</button></div>`;
  if (!FG.loaded) return head + `<div class="grid" style="margin-top:24px">${"<div class='skel'></div>".repeat(3)}</div>`;
  setTimeout(fBell);
  return head + (FG.view === "projects" ? fProjectsView() : FG.view === "review" ? fQueueView(true) : FG.view === "queue" ? fQueueView() : FG.view === "posted" ? fPostedView() : FG.view === "settings" ? fSettingsView() : fDashView());
}

function fLimitBar() {
  const lim = FG.settings.daily_limit, sp = fSpentToday(), pct = lim > 0 ? Math.min(100, sp / lim * 100) : 0;
  return `<div class="flimit"><div class="flimit-bar"><i style="width:${pct}%" class="${pct >= 90 ? "hot" : ""}"></i></div><span>${fMoney(sp)} von ${fMoney(lim)}</span></div>`;
}
function fDashView() {
  const active = FG.projects.filter(p => p.bot_on);
  const cnt = s => FG.queue.filter(q => q.status === s).length;
  const inQueue = FG.queue.filter(q => !["done", "rejected"].includes(q.status)).length;
  const done = FG.queue.filter(q => q.status === "done" && !fHanded(q)).sort((a, b) => (b.updated || "").localeCompare(a.updated || ""));
  const work = FG.queue.filter(q => ["idea", "script", "approved"].includes(q.status)).sort((a, b) => (fProgress(b)?.pct || 0) - (fProgress(a)?.pct || 0));
  return `
  <div class="hero"><div><h1>${greeting()}</h1><p>${active.length ? `Bot läuft in ${active.length} ${active.length === 1 ? "Project" : "Projects"}. Alles stoppt im Review, bis du approvest.` : "Noch kein Project. Leg unter Projects dein erstes an."}</p></div>
    <div class="spacer"></div><button class="btn" data-f="reload">${icon("refresh")}Aktualisieren</button></div>
  <div class="stats">
    <div class="stat feature"><div class="k">${icon("layers")}Bot aktiv</div><div class="v">${active.length}</div><div class="s">${FG.projects.length - active.length ? `${FG.projects.length - active.length} aus` : "alle an"}</div></div>
    <div class="stat c-warn"><div class="k">${icon("inbox")}In der Queue</div><div class="v">${inQueue}</div><div class="s">${cnt("review")} warten auf Review</div></div>
    <div class="stat c-ok"><div class="k">${icon("play")}Fertige Videos</div><div class="v">${done.length}</div><div class="s">${cnt("approved")} approved, warten aufs Rendern</div></div>
    <div class="stat c-pink"><div class="k">${icon("spark")}Kosten heute</div><div class="v">${fMoney(fSpentToday())}</div><div class="s">${fLimitBar()}</div></div>
  </div>
  <div class="section-h"><h2>In Arbeit</h2><span class="count">${work.length}</span></div>
  <div class="panel">${work.map(fRow).join("") || `<div class="empty">Gerade nichts in Arbeit. Alles liegt im Review oder ist fertig.</div>`}</div>
  <div class="section-h"><h2>Fertige Videos</h2><span class="count">${done.length}</span></div>
  ${done.length ? `<div class="fvids">${done.slice(0, 12).map(fVidCard).join("")}</div>` : `<div class="panel empty">Noch keine fertigen Videos. Sobald Autoforge rendert, siehst du sie hier als Vorschau.</div>`}
  <div class="section-h"><h2>Wartet auf dich</h2><span class="count">${cnt("review")}</span><span class="spacer"></span><button class="btn sm ghost" data-f="view" data-v="queue">Zur Queue</button></div>
  <div class="panel">${FG.queue.filter(q => q.status === "review").slice(0, 5).map(fRow).join("") || `<div class="empty">Nichts zu prüfen.</div>`}</div>
  ${fActivityView()}`;
}
const fAsset = q => { try { return decodeURIComponent((q.video_url || "").split("/").pop()) || `forge_${q.id}.mp4`; } catch { return `forge_${q.id}.mp4`; } };
const fCaption = q => `${q.title || ""}${q.hook ? "\n\n" + q.hook : ""}\n\n#fyp #foryou #viral #trending`.trim();   // nur für spätere Plattformen, TikTok-Videos bekommen keine Caption
const fHanded = q => !!(q.status === "done" && q.posted);   // Autoforge endet bei der Übergabe an Slidewise (Queue des Accounts)
const fArchived = q => !!(q.posted && typeof ST !== "undefined" && ST.paths?.has(`docs/${q.posted.acc}/posts/${q.id}/archived.flag`));   // archivierte Videos nur unter Content > Archiv
const fSent = q => !!(q.status === "done" && q.posted && typeof ST !== "undefined" && (ST.posted?.[q.posted.acc] || []).some(e => e.id === q.id && e.status !== "FAILED" && !String(e.status || "").startsWith("PROCESSING")));
function fPostedView() {
  const list = FG.queue.filter(q => fHanded(q) && !fArchived(q)).sort((a, b) => (b.posted?.at || "").localeCompare(a.posted?.at || ""));
  const groups = [...FG.projects.map(p => [p.name || "–", list.filter(q => q.project === p.id)]), ["Ohne Project", list.filter(q => !fProj(q.project))]].filter(g => g[1].length);   // je Project ein Abschnitt, neueste zuerst
  return `<div class="hero"><div><h1>Posted</h1><p>Videos, die Autoforge an Slidewise übergeben hat. Gepostet wird dort, zu den Zeiten des Accounts. Status siehst du in Slidewise.</p></div></div>
  ${list.length ? groups.map(([name, vids]) => `<div class="section-h"><h2>${esc(name)}</h2><span class="count">${vids.length}</span></div>
  <div class="fvids">${vids.map(fVidCard).join("")}</div>`).join("") : `<div class="panel empty">Noch nichts übergeben. Sobald ein Video per Post-Button (oder automatisch) in die Queue eines Accounts gelegt wurde, liegt es hier.</div>`}`;
}
function fVidCard(q) {
  const p = fProj(q.project);
  return `<button class="fvid" data-f="play" data-id="${esc(q.id)}">${q.video_url ? `<video src="${esc(q.video_url)}#t=0.5" poster="forge-thumbs/${esc(q.id)}.jpg" muted preload="metadata" playsinline></video>` : `<div class="fvid-ph">${icon("play")}</div>`}
    <span class="fvid-play">${icon("play")}</span><span class="fvid-t"><b>${esc(q.title || "Ohne Titel")}</b><span>${esc(p?.name || "–")}</span></span></button>`;
}
/* Fortschritt bis Review: Stufen + Schätzung fürs Schreiben (~2 Min.) */
function fProgress(q) {
  const lab = "bis Review";
  if (q.status === "approved") {
    const p = fProj(q.project), r = q.render || {};
    if (p?.mode === "ad") return {pct: 0, label: "bis fertig", txt: "Ad-Rendering kommt mit V1.30", note: "Ad-Rendering kommt mit V1.30"};
    if (r.stage === "error") return {pct: 0, label: "bis fertig", txt: r.error || "Fehler", error: r.error || "Render fehlgeschlagen"};
    const names = {voice: "Stimme wird erzeugt", animation: "Claude Code baut die Animation", video: "Animation wird gerendert", upload: "Video wird abgelegt"};
    /* Stufen dauern unterschiedlich lang: innerhalb der Stufe nach Zeit weiterlaufen (Animation ~10 Min., Video ~4 Min.), nie über die nächste Stufe */
    const span = {animation: [35, 64, 600], video: [65, 93, 240]}[r.stage], el = Math.max(0, (Date.now() - (Date.parse(r.at || "") || Date.now())) / 1000);
    const pct = span ? Math.round(span[0] + Math.min(1, el / span[2]) * (span[1] - span[0])) : (r.pct || 3);
    return {pct, label: "bis fertig", txt: names[r.stage] || "Wartet auf den Render-Lauf (startet nach dem Approve, dauert einige Minuten)"};
  }
  if (!["idea", "script"].includes(q.status)) return null;
  if (q.status === "script") return {pct: 90, label: lab, txt: "Script fertig, bereit fürs Review"};
  if (fItemQuestion(q.id)) return {pct: 30, label: lab, txt: "Claude wartet auf deine Antwort"};
  if (fWaiting(q.id)) { const t = Date.parse(q.updated || "") || Date.now(), e = Math.max(0, (Date.now() - t) / 1000);
    return {pct: Math.round(35 + Math.min(50, e / 120 * 50)), label: lab, txt: "Claude schreibt das Script"}; }
  return {pct: 10, label: lab, txt: "Idea wartet auf den nächsten Slot oder „Schreiben“"};
}
const fProgBar = q => { const g = fProgress(q); if (!g) return "";
  if (g.error) return `<div class="fprog err"><span>Rendern fehlgeschlagen: ${esc(g.error)}</span><button class="btn sm" data-f="rerender" data-id="${esc(q.id)}">${icon("refresh")}Neu rendern</button></div>`;
  if (g.note) return `<div class="fprog"><span>${esc(g.note)}</span></div>`;
  return `<div class="fprog" title="${esc(g.txt)}"><div class="fprog-b"><i style="width:${g.pct}%"></i></div><span>${g.pct} % ${g.label} · ${esc(g.txt)}</span></div>`; };
/* Sperre: pro Project nur ein Video gleichzeitig (Script schreiben, Jetzt erstellen, Render). Gibt den Grund zurück oder "". */
function fLock(pid) {
  const p = fProj(pid); if (!p) return "";
  /* Anfrage zählt nur, solange noch kein Script dazu da ist (sonst bliebe Approve bis zu 5 Min. nach dem Script gesperrt) */
  if (p.gen_req && fWaitingGen(p) && !FG.queue.some(x => x.project === pid && (Date.parse(x.updated || x.created || "") || 0) >= Date.parse(p.gen_req.at))) return "Ein Video wird gerade erstellt";
  const q = FG.queue.find(x => x.project === pid && ((x.status === "idea" && x.go && !x.hook) || (x.status === "approved" && !x.video_url && (x.render || {}).stage !== "error")));
  return q ? (q.status === "approved" ? "Ein Video wird gerade gerendert" : "Ein Script wird gerade geschrieben") : "";
}
const fLk = pid => { const r = fLock(pid); return r ? ` disabled title="${esc(r)}"` : ""; };
function fRow(q) {
  const p = fProj(q.project), st = FSTAT[q.status] || FSTAT.idea;
  const acts = q.status === "review" ? `<button class="btn sm danger" data-f="reject" data-id="${esc(q.id)}">${icon("x")}Reject</button><button class="btn sm accent" data-f="approve" data-id="${esc(q.id)}">${icon("check")}Approve</button>`
    : q.status === "idea" || q.status === "script" ? `${q.status === "idea" && !q.go && !fItemQuestion(q.id) ? `<button class="btn sm" data-f="go" data-id="${esc(q.id)}"${fLk(q.project)} title="Claude schreibt das Script jetzt, ohne auf den nächsten Zeit-Slot zu warten">${icon("spark")}Schreiben</button>` : ""}<button class="btn sm" data-f="script" data-id="${esc(q.id)}">${icon("layers")}Script</button>${q.status === "script" ? `<button class="btn sm accent" data-f="toreview" data-id="${esc(q.id)}">Zum Review</button>` : ""}`
    : q.status === "done" ? `<button class="btn sm" data-f="play" data-id="${esc(q.id)}">${icon("play")}Ansehen</button>`
    : q.status === "rejected" ? `<button class="btn sm ghost" data-f="revive" data-id="${esc(q.id)}">${icon("refresh")}Zurück zu Idea</button>` : "";
  const running = q.status === "approved" && !q.video_url && (q.render || {}).stage !== "error";
  const ctl = (q.status === "idea" || q.status === "script" || running ? (q.hold ? `<button class="btn sm accent" data-f="resume" data-id="${esc(q.id)}">${icon("play")}Fortsetzen</button>` : `<button class="btn sm" data-f="hold" data-id="${esc(q.id)}" title="Bleibt liegen, bis du fortsetzt">Anhalten</button>`) : "")
    + (running ? `<button class="btn sm" data-f="cancel" data-id="${esc(q.id)}" title="Stoppt das Rendern und legt das Video zurück ins Review">Abbrechen</button>` : "")
    + (q.status === "approved" && (q.render || {}).stage === "error" ? `<button class="btn sm accent" data-f="restart" data-id="${esc(q.id)}">${icon("refresh")}Neu starten</button>` : "")
    + `<button class="btn sm ghost danger" data-f="qdel" data-id="${esc(q.id)}">${icon("trash")}Löschen</button>`;
  return `<div class="frow"><span class="fdot" style="background:${esc(p?.color || "var(--accent)")}"></span>
    <div class="frow-t" data-f="script" data-id="${esc(q.id)}"><b>${esc(q.title || "Ohne Titel")}</b><span>${esc(p?.name || "Project gelöscht")} · ${p ? (p.mode === "ad" ? "Ad" : "Content") : ""}${q.hook ? " · " + esc(q.hook.slice(0, 70)) : ""}</span>${fProgBar(q)}</div>
    ${q.handoff ? `<span class="pill ok" title="Ziel-Account. Nach dem Rendern legst du das Video per Post-Button in dessen Queue">→ ${esc(q.handoff)}</span>` : ""}${q.hold ? `<span class="pill mute">Angehalten</span>` : ""}${q.auto ? `<span class="pill acc-c" title="Von Claude geschrieben">AUTO</span>` : ""}${fItemQuestion(q.id) ? `<span class="pill warn"><i></i>Rückfrage</span>` : ""}<span class="pill ${st.cls}">${st.label}</span>
    <button class="btn icon ghost fchat-i ${fItemQuestion(q.id) ? "hot" : ""}" data-f="chat" data-id="${esc(q.id)}" title="Chat mit Claude zu dieser Idea">${icon("chat")}${(FG.chat[q.id] || []).length ? `<em>${FG.chat[q.id].length}</em>` : ""}</button><div class="frow-a">${acts}${ctl}</div></div>`;
}

const fCount = (pid, st) => FG.queue.filter(q => q.project === pid && q.status === st).length;
function fTimeRows(p) {   // gleiche Zeiten zu einer Zeile mit Anzahl zusammenfassen
  const c = {}; (p.times || []).filter(fValidT).forEach(x => c[x] = (c[x] || 0) + 1);
  return Object.keys(c).sort().map(x => fTimeRow(x, c[x])).join("");
}
const fValidT = t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
function fTimeChips(p) {
  const t = (p.times || []).filter(fValidT).slice().sort(), c = {};
  t.forEach(x => c[x] = (c[x] || 0) + 1);
  return Object.entries(c).map(([x, n]) => `<span class="ftime">${x}${n > 1 ? `<em>×${n}</em>` : ""}</span>`).join("");
}
function fNextSlot(p) {   // Berlin-Zeit
  const t = (p.times || []).filter(fValidT).slice().sort(); if (!t.length) return "";
  const parts = new Date().toLocaleString("sv-SE", {timeZone: "Europe/Berlin"}).split(" "), hm = parts[1].slice(0, 5);
  const nxt = t.find(x => x > hm); return nxt ? `heute ${nxt}` : `morgen ${t[0]}`;
}
function fProjectsView() {
  const card = p => {
    const accs = ["tt", "yt", "ig"].filter(k => p.accounts?.[k]).map(k => fAccChip(k, p.accounts[k]));
    const qs = fOpenQuestions(p.id), rev = FG.queue.filter(q => q.project === p.id && q.status === "review");
    const hasT = (p.times || []).some(fValidT), on = !!p.bot_on && hasT, claim = fClaim(p);
    const stat = (k, n, t, cls) => `<button class="fpst ${cls || ""} ${n ? "has" : ""}" data-f="view" data-v="${k === "review" ? "review" : "queue"}" data-p="${esc(p.id)}"><b>${n}</b><span>${t}</span></button>`;
    return `<div class="fproj big ${on ? "live" : ""}" style="--pc:${esc(p.color || "#ff6a1a")}">
      <div class="fproj-h"><span class="fproj-ic">${icon(p.mode === "ad" ? "send" : "layers")}</span><div title="${esc(p.niche || "")}"><b>${esc(p.name)}</b><span>${p.mode === "ad" ? "Ad mode · nur TikTok" : "Content mode"}</span></div>
        <label class="botsw ${hasT ? "" : "dis"}" title="${hasT ? (on ? "Bot ist an: erstellt Videos zu den eingestellten Zeiten" : "Bot einschalten") : "Trag zuerst Zeiten ein (Bearbeiten), dann kannst du den Bot aktivieren"}"><input type="checkbox" data-f="botswitch" data-p="${esc(p.id)}" ${on ? "checked" : ""} ${hasT ? "" : "disabled"}><i></i><span>${on ? "Aktiv" : "Aktivieren"}</span></label></div>
      <div class="fproj-stats">${stat("queue", fCount(p.id, "idea") + fCount(p.id, "script"), "Ideas")}${stat("review", rev.length, "im Review", "warn")}${stat("queue", fCount(p.id, "approved"), "approved", "ok")}${stat("queue", fCount(p.id, "done"), "fertig", "ok")}</div>
      <div class="fproj-sched"><span class="k">${icon("clock")}${hasT ? "Erstellt um" : "Keine Zeiten"}</span>${hasT ? `<div class="ftimes">${fTimeChips(p)}</div>${on ? `<span class="hint">Nächste: ${fNextSlot(p)} Uhr</span>` : `<span class="hint">Bot ist aus</span>`}` : `<span class="hint">Ohne Zeiten erstellst du Videos per Button. Zeiten stellst du unter Bearbeiten ein.</span>`}</div>
      <div class="fproj-acc">${accs.join("") || `<span class="hint">Noch keine Accounts verknüpft</span>`}<button class="btn sm ghost fadd" data-f="addacc" data-p="${esc(p.id)}">${icon("plus")}Account</button></div>
      <div class="fproj-wm">${p.watermark?.file ? fWmImg(p) : ""}<span>Wasserzeichen: ${p.watermark?.file ? "Logo" : ""}${p.watermark?.file && p.watermark.claim !== false && claim ? " + " : ""}${(!p.watermark?.file || p.watermark.claim !== false) ? (claim ? esc(claim) : p.watermark?.file ? "" : "@name, sobald ein Account verknüpft ist") : ""}</span></div>
      ${rev.length ? `<div class="fproj-rev"><div class="k">${icon("inbox")}Wartet auf dich</div>${rev.slice(0, 3).map(q => `<div class="frev"><div class="frev-t" data-f="script" data-id="${esc(q.id)}"><b>${esc(q.title || "Ohne Titel")}</b><span>${esc((q.hook || "").slice(0, 80))}</span></div><button class="btn sm danger" data-f="reject" data-id="${esc(q.id)}" title="Reject">${icon("x")}</button><button class="btn sm accent" data-f="approve" data-id="${esc(q.id)}">${icon("check")}Approve</button></div>`).join("")}${rev.length > 3 ? `<button class="btn sm ghost" data-f="view" data-v="review">+ ${rev.length - 3} weitere im Review</button>` : ""}</div>` : ""}
      <div class="fproj-f">${qs.length ? `<button class="btn sm fchat-b" data-f="chat" data-id="${esc(qs[0].id)}">${icon("chat")}${qs.length} ${qs.length === 1 ? "Rückfrage" : "Rückfragen"}</button>` : ""}<span class="spacer"></span><button class="btn sm ghost" data-f="idea" data-p="${esc(p.id)}">${icon("plus")}Idea</button><button class="btn sm ghost" data-f="pedit" data-p="${esc(p.id)}">${icon("gear")}Bearbeiten</button><button class="btn accent" data-f="gennow" data-p="${esc(p.id)}"${fLk(p.id)}>${icon("spark")}Jetzt erstellen</button></div></div>`;
  };
  return `<div class="hero"><div><h1>Projects</h1><p>Ein Project ist eine Marke: Thema, Style, Zeiten und die Accounts. Der Bot erstellt Videos, du prüfst sie im Review.</p></div><div class="spacer"></div>
    <button class="btn accent" data-f="pedit">${icon("plus")}Neues Project</button></div>
    ${FG.projects.length ? `<div class="fprojs">${FG.projects.map(card).join("")}</div>` : `<div class="panel empty">Noch kein Project. Klick auf „Neues Project“.</div>`}`;
}
const U2 = k => /^S\d+$/.test(k) ? "T" + k.slice(1) : k;

function fQueueView(reviewOnly) {
  const order = Object.keys(FSTAT), f = reviewOnly ? "review" : FG.filter;
  const inQ = FG.queue.filter(q => !fHanded(q));   // übergebene Videos liegen im Tab Posted, nicht mehr in der Queue
  const list = inQ.filter(q => f === "all" ? q.status !== "rejected" : q.status === f)
    .sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || (b.updated || "").localeCompare(a.updated || ""));
  const chip = (k, t) => `<button data-f="filter" data-k="${k}" class="${f === k ? "on" : ""}">${t} <em>${k === "all" ? inQ.filter(q => q.status !== "rejected").length : inQ.filter(q => q.status === k).length}</em></button>`;
  if (reviewOnly) return `<div class="hero"><div><h1>Review</h1><p>Hier stoppt alles. Approve startet das Rendern. Das fertige Video legst du per Post-Button in die Queue des verknüpften Accounts, Slidewise lädt zu dessen Zeiten hoch.</p></div><div class="spacer"></div></div>
    <div class="panel">${list.map(fRow).join("") || `<div class="empty">Nichts zu prüfen.</div>`}</div>`;
  return `<div class="hero"><div><h1>Queue</h1><p>Idea → Script → Review → Approved → Done. Nur was du approvest, wird später gerendert und gepostet.</p></div><div class="spacer"></div>
    <button class="btn ghost" data-f="discardall">${icon("trash")}Alles verwerfen</button> <button class="btn accent" data-f="idea" ${FG.projects.length ? "" : "disabled title='Zuerst ein Project anlegen'"}>${icon("plus")}Neue Idea</button></div>
    <div class="seg fseg">${chip("all", "Alle")}${order.map(k => chip(k, FSTAT[k].label)).join("")}</div>
    <div class="panel" style="margin-top:14px">${list.map(fRow).join("") || `<div class="empty">${FG.projects.length ? "Hier ist gerade nichts." : "Leg zuerst ein Project an, dann kannst du Ideas sammeln."}</div>`}</div>`;
}

/* Activity: unten im Dashboard, genau wie im Slidewise-Dashboard (Workflow-Läufe von GitHub Actions, runRow aus app.js) */
function fActivityView() {
  if (FG.act === undefined) {
    FG.act = null;
    gh(`${R()}/actions/runs?per_page=30`).then(r => { FG.act = r.workflow_runs || []; FG.actErr = ""; if (FG.view === "dash") render(); }).catch(err => { FG.act = []; FG.actErr = err.message; if (FG.view === "dash") render(); });
  }
  return `<div class="section-h"><h2>Aktivität</h2><span class="spacer"></span><button class="btn sm ghost" data-f="actreload">${icon("refresh")}Aktualisieren</button><a class="btn sm ghost" href="https://github.com/${esc(SET.owner)}/${esc(SET.repo)}/actions" target="_blank" rel="noopener">Alle auf GitHub ${icon("ext")}</a></div>
  <div class="panel">${FG.act === null ? `<div class="empty">Lade …</div>` : FG.act.length ? FG.act.map(runRow).join("") : `<div class="empty">${FG.actErr ? esc(FG.actErr) : "Noch keine Läufe."}</div>`}</div>`;
}
function fSettingsView() {
  const s = FG.secrets, lim = FG.settings.daily_limit;
  const row = k => {
    const st = s === "unknown" || s == null ? `<span class="pill mute">${s == null ? "prüfe …" : "nicht prüfbar"}</span>` : s.has(k.name) ? `<span class="pill ok"><i></i>Hinterlegt</span>` : `<span class="pill ${k.need === "Paket A" ? "err" : "mute"}"><i></i>Fehlt</span>`;
    return `<div class="frow"><div class="frow-t"><b><code>${k.name}</code></b><span>${esc(k.what)} · ${k.need}</span></div>${st}</div>`;
  };
  return `<div class="hero"><div><h1>Settings</h1><p>Kosten und Zugänge für Autoforge.</p></div></div>
  <div class="fset">
    <div class="panel fcard"><h3>${icon("spark")}Daily Limit</h3>
      <p class="hint">So viel darf Autoforge pro Tag höchstens ausgeben (KI-Videos, Scripts, Voiceover). Ist es erreicht, stoppt alles bis morgen.</p>
      <div class="fbig">${fMoney(lim)}<span>pro Tag</span></div>${fLimitBar()}
      <button class="btn" data-f="limit">${icon("gear")}Limit ändern</button></div>
    <div class="panel fcard"><h3>${icon("link")}API-Keys</h3>
      <p class="hint">Die Keys liegen als Secrets im Repo. Angezeigt wird nur, ob sie da sind, nie der Wert.</p>
      <div class="flist">${FKEYS.map(row).join("")}</div>
      ${s === "unknown" ? `<p class="hint">Dein GitHub-Token darf die Secrets-Liste nicht lesen. Gib ihm das Recht „Secrets: Read-only“ oder schau direkt auf GitHub nach.</p>` : ""}
      <a class="btn sm" href="https://github.com/${esc(SET.owner)}/${esc(SET.repo)}/settings/secrets/actions" target="_blank" rel="noopener">Secrets auf GitHub ${icon("ext")}</a></div>
    ${fRefCard()}
  </div>`;
}

/* ---------- Referenz-Videos (V1.93): Gruppen mit YouTube-Links, Analyse-Dateien im Repo ---------- */
const fRefBase = (g, v) => `https://github.com/${SET.owner}/${SET.repo}/tree/${ST.branch}/forge/references/${g}/${v}`;
const fRing = pc => { const r = 9, c = 2 * Math.PI * r, p = Math.max(0, Math.min(100, +pc || 0)); return `<span class="fring" title="Fortschritt"><svg width="26" height="26" viewBox="0 0 26 26"><circle cx="13" cy="13" r="${r}" fill="none" stroke="currentColor" stroke-opacity=".18" stroke-width="3"/><circle cx="13" cy="13" r="${r}" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${(c * (1 - p / 100)).toFixed(1)}" transform="rotate(-90 13 13)"/></svg><b>${Math.round(p)}%</b></span>`; };
const fRefSt = v => v.status === "running" ? fRing(v.progress) : v.status === "done" ? `<span class="pill ok"><i></i>Fertig</span>` : v.status === "error" ? `<span class="pill err" title="${esc(v.error || "")}"><i></i>Fehler</span>` : `<span class="pill mute"><i></i>Läuft …</span>`;
function fRefHealth(g) {
  const vs = g.videos || [], run = vs.filter(v => v.status === "running").length, er = vs.filter(v => v.status === "error").length;
  if (er) return `<span class="pill err" title="Fehlerhafte Videos mit Nochmal oder Offene starten neu starten"><i></i>${er} fehlerhaft</span>`;
  if (run) return `<span class="pill warn"><i></i>${run} laufen</span>`;
  return `<span class="pill ok"><i></i>${vs.length ? "Alles ok" : "Bereit"}</span>`;
}
function fRefCard() {
  const gs = FG.refs?.groups || [];
  const vid = (g, v) => `<div class="frow"><div class="frow-t"><b>${esc(v.title || v.url)}</b><span>${esc(v.status === "error" ? v.error : v.status === "done" ? `${Math.floor((v.duration || 0) / 60)}:${String((v.duration || 0) % 60).padStart(2, "0")} min · ${v.cuts || 0} Schnitte · ${v.channel || ""}` : "wartet oder wird analysiert, mehrere Videos laufen nacheinander")}</span></div>${fRefSt(v)}
    <div class="frow-a">${v.status === "done" ? `<a class="btn sm" href="${fRefBase(g.id, v.id)}" target="_blank" rel="noopener">${icon("ext")}Datei</a>` : ""}${v.status === "error" ? `<button class="btn sm" data-f="refretry" data-g="${esc(g.id)}" data-v="${esc(v.id)}">${icon("refresh")}Nochmal</button>` : ""}<button class="btn sm ghost" data-f="refdel" data-g="${esc(g.id)}" data-v="${esc(v.id)}">${icon("trash")}</button></div></div>`;
  const grp = g => `<div class="fref-g"><div class="fref-h"><b>${esc(g.name)}</b><span class="hint">${(g.videos || []).length} Videos</span>${fRefHealth(g)}<button class="btn sm" data-f="refrun" data-g="${esc(g.id)}"${(g.videos || []).some(v => v.status === "running" || v.status === "error") ? "" : " disabled"}>${icon("refresh")}Offene starten</button>${(g.videos || []).length ? "" : `<button class="btn sm ghost" data-f="refgdel" data-g="${esc(g.id)}">${icon("trash")}</button>`}</div>
    <div class="flist">${(g.videos || []).map(v => vid(g, v)).join("") || `<div class="hint" style="padding:10px 16px">Noch kein Video. Füg unten einen YouTube-Link ein.</div>`}</div>
    <div class="fref-add"><input class="input" id="fRefU-${esc(g.id)}" placeholder="YouTube-Link (https://www.youtube.com/watch?v=…)"><button class="btn accent" data-f="refadd" data-g="${esc(g.id)}">${icon("plus")}Analysieren</button></div></div>`;
  return `<div class="panel fcard fref"><h3>${icon("spark")}Referenz-Videos</h3>
      <p class="hint">Lege pro Genre eine Gruppe an und füge YouTube-Beispiele hinzu. Pro Link entsteht eine Analyse-Datei (Frames, Transkript mit Zeit, Schnitte, Farben) im Repo unter <code>forge/references/</code>. Claude liest sie in jedem Thread direkt von dort. Nur für Vorlagen zum Verstehen eines Genres, nicht zum Weiterverwenden fremder Videos.</p>
      ${gs.map(grp).join("")}
      <div class="fref-add"><input class="input" id="fRefGName" placeholder="Neue Gruppe, z. B. Drama-Storys"><button class="btn" data-f="refgnew">${icon("plus")}Gruppe</button></div>
    </div>`;
}


let fRefTimer = null;
function fRefPoll() {   // solange eine Analyse läuft: alle 20 s nachsehen
  clearInterval(fRefTimer);
  fRefTimer = setInterval(async () => {
    if (!FORGE || !(FG.refs?.groups || []).some(g => g.videos.some(v => v.status === "running"))) return clearInterval(fRefTimer);
    try { const r = await forgeRead(FORGE_FILES.refs, null); if (!r) return; let ch = false;
      for (const g of FG.refs.groups) for (const v of g.videos) { const rv = (r.groups.find(x => x.id === g.id)?.videos || []).find(x => x.id === v.id); if (rv && ((rv.status !== "running" && v.status === "running") || (rv.status === "running" && (rv.progress || 0) !== (v.progress || 0)))) { Object.assign(v, rv); ch = true; } }
      if (ch && FG.view === "settings") render(); } catch {}
  }, 20000);
}

/* ---------- Fenster ---------- */
const FCOLORS = ["#ff6a1a", "#ffb020", "#ff3d5a", "#12a39a", "#3d7bf0", "#9b51e0", "#2bb673", "#e2445c"];
function fProjectModal(id) {
  const p = id ? fProj(id) : {mode: "content", times: [], bot_on: false, accounts: {}, color: FCOLORS[FG.projects.length % FCOLORS.length]};
  FG.wmEdit = {file: p.watermark?.file || "", claim: p.watermark?.claim !== false, newFile: null, url: null};
  const opts = (pre, keyPre, sel) => `<option value="">–</option>` + Array.from({length: 10}, (_, i) => `<option value="${keyPre}${i + 1}" ${sel === keyPre + (i + 1) ? "selected" : ""}>${pre}${i + 1}</option>`).join("");
  $("#modal").innerHTML = `<div class="box wide"><div class="mh"><b>${id ? `„${esc(p.name)}“ bearbeiten` : "Neues Project"}</b><button class="btn icon ghost" data-a="mclose">${icon("x")}</button></div>
    <form class="mb form" id="fProjForm" data-id="${esc(id || "")}">
      <div class="row2"><div class="field"><label>Name</label><input class="input" name="name" required value="${esc(p.name || "")}" placeholder="z. B. AI Explained"></div>
        <div class="field"><label>Mode</label><div class="seg" id="fMode"><button type="button" data-m="content" class="${p.mode !== "ad" ? "on" : ""}">Content</button><button type="button" data-m="ad" class="${p.mode === "ad" ? "on" : ""}">Ad</button></div>
          <div class="hint">Content: Erklärvideos für TikTok, YouTube, Instagram. Ad: Produkt-Story, nur TikTok.</div></div></div>
      <div class="row2"><div class="field"><label>Thema / Nische</label><input class="input" name="niche" value="${esc(p.niche || "")}" placeholder="z. B. Tech & AI news"></div>
        <div class="field"><label>Animations-Look ${p.look_locked ? "🔒" : ""}</label><select class="input" name="look" id="fLookSel" ${p.look_locked || fLookBusy(p) ? "disabled" : ""}>${(FG.looks || []).map(l => `<option value="${esc(l.id)}" title="${esc(l.desc || "")}" ${(p.look || "flat-motion") === l.id ? "selected" : ""}>${esc(l.name)}</option>`).join("")}</select>
          <div class="hint" id="fLookDesc">${esc((FG.looks || []).find(l => l.id === (p.look || "flat-motion"))?.desc || "")}</div>
          ${id ? "" : `<div class="hint">Die Vorschau gibt es, sobald das Project gespeichert ist.</div>`}
          <div id="fLookPrev" data-p="${esc(id || "")}">${id ? fLookPrevHtml(id) : ""}</div></div></div>
      <div class="row2"><div class="field"><label>Zeiten <span class="hint">(Berlin, Anzahl Videos pro Zeit)</span></label>
          <div id="fTimes">${fTimeRows(p)}</div>
          <button type="button" class="btn sm" data-f="addtime">${icon("plus")}Zeit</button>
          <div class="hint">z. B. 08:00 mit 3 Videos: der Bot schreibt sie nacheinander, gerendert wird ebenfalls eins nach dem anderen. Pro Video nimmt er die älteste Idea von dir, sonst erfindet Claude selbst eine. Ohne Zeiten startest du Videos per Button.</div>
          <label style="display:flex;gap:8px;align-items:flex-start;margin-top:10px"><input type="checkbox" name="auto_approve" ${p.auto_approve ? "checked" : ""}><span><b>Ohne Approval</b> <span class="hint">(Test-Phase vorbei: Videos werden ohne Review gerendert und direkt an Slidewise übergeben, sie landen im Tab Posted)</span></span></label>
          <label style="display:block;margin-top:10px"><b>Hintergrundmusik</b> <span class="hint">(leise unter der Stimme; Soundeffekte kommen aus dem Script)</span><br><select name="music">${[["", "Keine"], ["mystery", "Spannung / Drama"], ["motivation", "Motivation"], ["tech", "Technik"], ["wealth", "Reichtum / dunkel"]].map(([v, t]) => `<option value="${v}" ${(p.music || "") === v ? "selected" : ""}>${t}</option>`).join("")}</select></label>
          <label style="display:flex;gap:8px;align-items:flex-start;margin-top:10px"><input type="checkbox" name="prefill" ${p.prefill ? "checked" : ""}><span><b>Videos vorproduzieren</b> <span class="hint">(aus: ein Klick = genau ein Video. An: der Bot schreibt zusätzlich Ideen im Voraus, bis der Vorrat der Tagesslots gefüllt ist)</span></span></label>
          <label style="display:flex;gap:8px;align-items:flex-start;margin-top:10px"><input type="checkbox" name="auto_next" ${p.auto_next === false ? "" : "checked"}><span><b>Folgethema merken</b> <span class="hint">(das im Outro angekündigte Thema wird als Idee gespeichert; es startet nie von selbst, Vorrat höchstens 3 Videos; Teil 2 einer Story entsteht immer automatisch, auch wenn das aus ist)</span></span></label></div>
        <div class="field"><label>Farbe</label><div class="fcolors">${FCOLORS.map(c => `<label><input type="radio" name="color" value="${c}" ${p.color === c ? "checked" : ""}><i style="background:${c}"></i></label>`).join("")}</div></div></div>
      <div class="row2"><div class="field"><label>Stimme <span class="hint">(▶ zum Anhören)</span></label><div id="fVoiceBox" data-sel="${esc(p.voice_id || "")}" data-old="${esc(p.voice || "")}">${fVoiceHtml(p.lang, p.voice_id, p.voice)}</div></div>
        <div class="field"><label>Sprache</label><div class="seg" id="fLang"><button type="button" data-l="English" class="${!/^(de|ger)/i.test(p.lang || "") ? "on" : ""}">English</button><button type="button" data-l="Deutsch" class="${/^(de|ger)/i.test(p.lang || "") ? "on" : ""}">Deutsch</button></div>
          <div class="hint">Gilt für Script, Stimme und Untertitel dieses Projects.</div></div></div>
      <div class="field fad-only"><label>Produkt</label><input class="input" name="product" value="${esc(p.product || "")}" placeholder="z. B. Magnetic phone holder"><div class="hint">Wofür die Ad-Stories werben. Kann auch später rein.</div></div>
      <div class="field"><label>Verknüpfte Accounts <span class="hint">(geht auch später über „+ Account“)</span></label><div class="row3">
        <div><span class="hint plb pl-tt"><i></i>TikTok</span>${fPicker("tt", p.accounts?.tt)}</div>
        <div class="fad-hide"><span class="hint plb pl-yt"><i></i>YouTube</span>${fPicker("yt", p.accounts?.yt)}</div>
        <div class="fad-hide"><span class="hint plb pl-ig"><i></i>Instagram</span>${fPicker("ig", p.accounts?.ig)}</div></div></div>
      ${fWmEditor(p, id)}
      <div class="mf">${id ? `<button type="button" class="btn danger" data-f="pdel" data-p="${esc(id)}">${icon("trash")}Löschen</button>` : "<span></span>"}
        <div style="display:flex;gap:8px"><button type="button" class="btn" data-a="mclose">Abbrechen</button><button class="btn accent" type="submit">${icon("check")}Speichern</button></div></div>
    </form></div>`;
  $("#modal").classList.add("on"); fModeSync();
}
const fTimeRow = (t, n) => `<div class="ftrow"><input class="input" type="time" name="tm" value="${esc(t || "")}" required><label class="hint" style="display:flex;align-items:center;gap:4px;white-space:nowrap">Videos<input class="input" type="number" name="tn" min="1" max="8" value="${n || 1}" style="width:64px"></label><button type="button" class="btn icon ghost" data-f="deltime" title="Entfernen">${icon("x")}</button></div>`;
function fModeSync() { const ad = $("#fMode .on")?.dataset.m === "ad"; document.querySelectorAll("#fProjForm .fad-hide").forEach(x => x.style.display = ad ? "none" : ""); document.querySelectorAll("#fProjForm .fad-only").forEach(x => x.style.display = ad ? "" : "none"); fWmPreview(); }

function fIdeaModal(pid) {
  $("#modal").innerHTML = `<div class="box"><div class="mh"><b>Neue Idea</b><button class="btn icon ghost" data-a="mclose">${icon("x")}</button></div>
    <form class="mb form" id="fIdeaForm">
      <div class="field"><label>Project</label><select class="select" name="project">${FG.projects.map(p => `<option value="${esc(p.id)}" ${p.id === pid ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></div>
      <div class="field"><label>Titel / Idee</label><input class="input" name="title" required placeholder="z. B. How does ChatGPT actually work?"></div>
      <div class="hint">Die Idea wartet, bis der Bot sie zu einer der Zeiten nimmt (älteste zuerst). Mit „Schreiben“ in der Liste legt Claude sofort los. Alles stoppt im Review.</div>
      <div class="mf"><span></span><div style="display:flex;gap:8px"><button type="button" class="btn" data-a="mclose">Abbrechen</button><button class="btn accent" type="submit">${icon("plus")}Hinzufügen</button></div></div>
    </form></div>`;
  $("#modal").classList.add("on"); setTimeout(() => $("#fIdeaForm [name=title]")?.focus(), 50);
}

function fScriptModal(id) {
  const q = fItem(id); if (!q) return; const p = fProj(q.project), st = FSTAT[q.status] || FSTAT.idea;
  const scenes = (q.scenes && q.scenes.length ? q.scenes : [{visual: "", text: ""}]);
  const ro = ["approved", "done"].includes(q.status);
  $("#modal").innerHTML = `<div class="box wide"><div class="mh"><b>Script · ${esc(q.title || "Ohne Titel")}</b><button class="btn icon ghost" data-a="mclose">${icon("x")}</button></div>
    <form class="mb form" id="fScriptForm" data-id="${esc(id)}">
      <div class="hint"><span class="pill ${st.cls}">${st.label}</span> ${esc(p?.name || "–")} · ${p?.mode === "ad" ? "Ad mode" : "Content mode"}${ro ? " · schon approved, nur noch lesen" : ""}</div>
      <div class="field"><label>Titel</label><input class="input" name="title" value="${esc(q.title || "")}" ${ro ? "readonly" : ""}></div>
      <div class="field"><label>Hook <span class="hint">(die ersten 2 Sekunden)</span></label><input class="input" name="hook" value="${esc(q.hook || "")}" placeholder="z. B. Your phone knows more about you than your best friend." ${ro ? "readonly" : ""}></div>
      <div class="field"><label>Szenen</label><div id="fScenes">${scenes.map((s, i) => fSceneRow(s, i, ro)).join("")}</div>
        ${ro ? "" : `<button type="button" class="btn sm" data-f="addscene">${icon("plus")}Szene</button>`}</div>
      <div class="field"><label>Voiceover-Text</label><textarea class="textarea" name="voiceover" rows="4" ${ro ? "readonly" : ""} placeholder="Was die Stimme sagt (Englisch).">${esc(q.voiceover || "")}</textarea>
        <div class="hint" id="fVoLen"></div></div>
      ${q.video_url ? `<div class="field"><label>Video</label><video class="fplayer sm" src="${esc(q.video_url)}" controls playsinline></video></div>` : ""}
      <div class="mf"><button type="button" class="btn danger" data-f="qdel" data-id="${esc(id)}">${icon("trash")}Löschen</button>
        <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn" data-a="mclose">Schließen</button>
        ${ro ? "" : `<button class="btn" type="submit" name="go" value="save">${icon("check")}Speichern</button>`}
        ${q.status === "idea" || q.status === "script" ? `<button class="btn accent" type="submit" name="go" value="review">Speichern + zum Review</button>` : ""}
        ${q.status === "review" ? `<button type="button" class="btn danger" data-f="reject" data-id="${esc(id)}">${icon("x")}Reject</button><button class="btn accent" type="submit" name="go" value="approve"${fLk(q.project)}>${icon("check")}Approve</button>` : ""}</div></div>
    </form></div>`;
  $("#modal").classList.add("on"); fVoLen();
}
const fSceneRow = (s, i, ro) => `<div class="fscene"><span class="fscene-n">${i + 1}</span><input class="input" name="sv" placeholder="Was man sieht" value="${esc(s.visual || "")}" ${ro ? "readonly" : ""}><input class="input" name="st" placeholder="Text im Bild" value="${esc(s.text || "")}" ${ro ? "readonly" : ""}>${ro ? "" : `<button type="button" class="btn icon ghost" data-f="delscene" title="Szene entfernen">${icon("x")}</button>`}</div>`;
function fVoLen() { const t = $("#fScriptForm [name=voiceover]")?.value || "", w = t.trim() ? t.trim().split(/\s+/).length : 0, el = $("#fVoLen"); if (el) el.textContent = w ? `${w} Wörter · etwa ${Math.round(w / 2.5)} Sekunden gesprochen` : ""; }

function vFallback(vp) {   // Account-Fenster: Direkt-Link spielt nicht → Datei über GitHub-API laden
  if (vp.dataset.fb) return; vp.dataset.fb = 1; const q = fqItem(vp.dataset.pid); if (q) fBlobPlay(q, vp);
}
async function fBlobPlay(q, vp) {   // Fallback, wenn der Direkt-Link nicht abspielt: Datei über die GitHub-API laden
  try {
    const rel = await gh(`${R()}/releases/tags/videos`), a = (rel.assets || []).find(x => x.name === fAsset(q));
    if (!a) throw new Error("Datei nicht im Release gefunden");
    const r = await fetch(`https://api.github.com${R()}/releases/assets/${a.id}`, {headers: {"Accept": "application/octet-stream", "Authorization": "Bearer " + SET.token}});
    if (!r.ok) throw new Error("Download " + r.status);
    vp.src = URL.createObjectURL(await r.blob()); vp.play().catch(() => {});
  } catch (err) { toast("Video lässt sich nicht laden: " + err.message, true); }
}
function fPlayModal(id) {
  const q = fItem(id); if (!q) return; const p = fProj(q.project);
  $("#modal").innerHTML = `<div class="box"><div class="mh"><b>${esc(q.title || "Video")}</b><button class="btn icon ghost" data-a="mclose">${icon("x")}</button></div>
    <div class="mb">${q.video_url ? `<video class="fplayer" src="${esc(q.video_url)}" controls autoplay playsinline></video>` : `<div class="fvid-ph big">${icon("play")}<span>Für dieses Video gibt es noch keine Datei.</span></div>`}
      <p class="hint" style="margin:10px 0 0">${esc(p?.name || "–")}${q.hook ? " · " + esc(q.hook) : ""}</p>
      ${fHanded(q) ? `<div class="section-h" style="margin-top:14px"><h2>Caption &amp; Hashtags</h2><span class="spacer"></span><button class="btn sm" data-f="vcopy" data-id="${esc(q.id)}">${icon("check")}Kopieren</button></div><textarea readonly rows="5" style="width:100%">${esc(fCaption(q))}</textarea><p class="hint" style="margin:6px 0 0">TikTok nimmt bei Video-Entwürfen keine Caption an. Hier kopieren und in der App einfügen.</p>` : ""}
      ${q.status === "done" ? `<div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px">${q.video_url ? (q.posted ? `<span class="pill ok" style="align-self:center">${fSent(q) ? "Gesendet bei" : "Übergeben an"} ${esc(q.posted.label || q.posted.acc)}</span>${fSent(q) ? `<button class="btn" data-f="vrepost" data-id="${esc(q.id)}">${icon("refresh")}Nochmal posten</button>` : ""}<button class="btn" data-f="vback" data-id="${esc(q.id)}">${icon("refresh")}Zurück ins Projekt</button>` : `<button class="btn accent" data-f="vpost" data-id="${esc(q.id)}">${icon("check")}Post</button>`) : ""}<button class="btn danger" data-f="vdel" data-id="${esc(q.id)}">${icon("trash")}Video löschen</button></div>` : ""}</div></div>`;
  $("#modal").classList.add("on"); const vp = $("#modal video.fplayer"); if (vp && q.video_url) vp.addEventListener("error", () => fBlobPlay(q, vp), {once: true});
}

function fLimitModal(step, val) {
  const cur = FG.settings.daily_limit;
  $("#modal").innerHTML = step === 2
    ? `<div class="box"><div class="mh"><b>Daily Limit ändern?</b><button class="btn icon ghost" data-a="mclose">${icon("x")}</button></div>
      <div class="mb"><p style="margin:0 0 6px">Von <b>${fMoney(cur)}</b> auf <b>${fMoney(val)}</b> pro Tag.</p>
      <p class="hint" style="margin:0 0 14px">${val > cur ? `Autoforge darf dann bis zu ${fMoney(val * 30)} im Monat ausgeben.` : "Ist das neue Limit heute schon erreicht, stoppt Autoforge bis morgen."}</p>
      <div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn" data-f="limit">Zurück</button><button class="btn accent" data-f="limitgo" data-v="${val}">${icon("check")}Ja, ändern</button></div></div></div>`
    : `<div class="box"><div class="mh"><b>Daily Limit</b><button class="btn icon ghost" data-a="mclose">${icon("x")}</button></div>
      <form class="mb form" id="fLimitForm"><div class="field"><label>Neues Limit in $ pro Tag</label>
        <div class="flimit-q">${[3, 5, 10].map(n => `<button type="button" class="btn ${n === cur ? "accent" : ""}" data-f="limitq" data-v="${n}">${n} $</button>`).join("")}</div>
        <input class="input" name="limit" type="number" min="0" max="500" step="0.5" value="${esc(cur)}"><div class="hint">0 = Autoforge gibt nichts aus.</div></div>
      <div class="mf"><span></span><div style="display:flex;gap:8px"><button type="button" class="btn" data-a="mclose">Abbrechen</button><button class="btn accent" type="submit">Weiter</button></div></div></form></div>`;
  $("#modal").classList.add("on");
}

/* ---------- Aktionen ---------- */
const fNow = () => new Date().toISOString();
async function fCancelRuns() {   // laufenden Render-Workflow stoppen (best effort)
  try {
    const r = await gh(`${R()}/actions/workflows/render.yml/runs?status=in_progress&per_page=5`);
    for (const run of r.workflow_runs || []) await gh(`${R()}/actions/runs/${run.id}/cancel`, {method: "POST"}).catch(() => {});
  } catch (err) { /* ohne Actions-Recht bleibt es beim Statuswechsel */ }
}
function fRefKey(url) {   // gleiches YouTube-Video = gleicher Schlüssel (watch?v=, shorts/, youtu.be/, embed/, live/)
  try { const u = new URL(String(url).trim()); if (u.hostname.toLowerCase() === "youtu.be") return u.pathname.split("/")[1] || url;
    return u.searchParams.get("v") || (u.pathname.match(/\/(?:shorts|embed|live|v)\/([\w-]{6,})/) || [])[1] || String(url).trim().toLowerCase(); } catch { return String(url).trim().toLowerCase(); }
}
async function fDiscardAll(el) {   // alles in der Queue abbrechen und verwerfen (nicht Gepostetes)
  const list = FG.queue.filter(q => !fHanded(q) && q.status !== "rejected");
  if (!list.length) return toast("Die Queue ist schon leer.");
  if (!el.classList.contains("sure")) { el.classList.add("sure"); el.innerHTML = icon("trash") + `Sicher? ${list.length} verwerfen`; setTimeout(() => { el.classList.remove("sure"); el.innerHTML = icon("trash") + "Alles verwerfen"; }, 4000); return; }
  const old = JSON.stringify(FG.queue);
  const ok = await busy(el, async () => {
    for (const q of list) { q.status = "rejected"; delete q.hold; delete q.render; delete q.handoff; q.updated = fNow(); }
    await fCancelRuns();
    await forgeSave(["queue"], `Queue verworfen (${list.length})`);
    return true;
  });
  if (!ok) { FG.queue.splice(0, FG.queue.length, ...JSON.parse(old)); return; }
  toast(`${list.length} verworfen, laufende Renders gestoppt.`); render();
}
async function fCtl(f, id, btn) {   // Queue-Steuerung: anhalten, fortsetzen, abbrechen, neu starten
  const q = fItem(id); if (!q) return; const old = JSON.stringify(q);
  const ok = await busy(btn, async () => {
    if (f === "hold") q.hold = true;
    else if (f === "resume") delete q.hold;
    else if (f === "cancel") { q.status = "review"; delete q.hold; delete q.render; delete q.handoff; }
    else { delete q.render; delete q.hold; }
    q.updated = fNow();
    if (f === "hold" || f === "cancel") await fCancelRuns();
    await forgeSave(["queue"], `${q.title} → ${({hold: "angehalten", resume: "fortgesetzt", cancel: "abgebrochen", restart: "neu gestartet"})[f]}`);
    return true;
  });
  if (!ok) { Object.keys(q).forEach(k => delete q[k]); Object.assign(q, JSON.parse(old)); return; }
  toast(({hold: "Angehalten.", resume: "Läuft weiter.", cancel: "Abgebrochen, liegt wieder im Review.", restart: "Wird neu gestartet."})[f]); render();
}
function fHandoff(q) {   // Ziel-Account für die Slidewise-Queue (TikTok); das Hochladen übernimmt Slidewise zu den Zeiten des Accounts
  const acc = fProj(q.project)?.accounts?.tt; return acc ? fAcc("tt", acc).label : "";
}
async function fSetStatus(id, status, btn, msg) {
  const q = fItem(id); if (!q) return; const old = q.status, oldH = q.handoff;
  q.status = status; q.updated = fNow(); if (status === "approved") q.handoff = fHandoff(q) || ""; else delete q.handoff;
  const ok = await busy(btn, async () => { await forgeSave(["queue"], `${q.title} → ${status}`); return true; });
  if (!ok) { q.status = old; q.handoff = oldH; return; }
  if (msg) toast(msg); closeModal(); render();
}

document.addEventListener("click", e => {
  const el = e.target.closest("[data-f]"); if (!el || !FORGE) return;
  const f = el.dataset.f, id = el.dataset.id;
  if (f === "view") { FG.view = el.dataset.v; render(); window.scrollTo(0, 0); return; }
  if (f === "reload") { FG.loaded = false; FG.secrets = null; render(); return forgeLoad(); }
  if (f === "actreload") { FG.act = undefined; return render(); }
  if (f === "filter") { FG.filter = el.dataset.k; return render(); }
  if (f === "pedit") return fProjectModal(el.dataset.p);
  if (f === "idea") return fIdeaModal(el.dataset.p);
  if (f === "discardall") return fDiscardAll(el);
  if (f === "script") return fScriptModal(id);
  if (f === "play") return fPlayModal(id);
  if (f === "refgnew") { const n = ($("#fRefGName")?.value || "").trim(); if (!n) return toast("Gib der Gruppe einen Namen.", true);
    return busy(el, async () => { FG.refs.groups.push({id: fid("g"), name: n, videos: []}); await forgeSave(["refs"], `Referenz-Gruppe ${n}`); render(); }); }
  if (f === "refgdel") return busy(el, async () => { const g = FG.refs.groups.find(x => x.id === el.dataset.g); FG.refDeleted = (FG.refDeleted || new Set()).add(el.dataset.g); FG.refs.groups = FG.refs.groups.filter(x => x !== g); await forgeSave(["refs"], `Referenz-Gruppe ${g?.name} gelöscht`); render(); });
  if (f === "refadd" || f === "refretry") return busy(el, async () => {
    const g = FG.refs.groups.find(x => x.id === el.dataset.g); if (!g) return; let v;
    if (f === "refadd") { const u = ($(`#fRefU-${g.id}`)?.value || "").trim(); let h = ""; try { h = new URL(u).hostname.toLowerCase(); } catch {}
      if (!/^https:\/\//.test(u) || !(h.endsWith("youtube.com") || h === "youtu.be")) return toast("Das ist kein YouTube-Link (https://…).", true);
      const k = fRefKey(u), dup = FG.refs.groups.some(x => x.videos.some(y => y.status !== "error" && fRefKey(y.url) === k));
      if (dup) return toast("Dieses Video ist schon in einer Gruppe, es wird nicht doppelt analysiert.", true);
      g.videos.push(v = {id: fid("v"), url: u, status: "running", added: new Date().toISOString()}); }
    else { v = g.videos.find(x => x.id === el.dataset.v); if (!v) return; v.status = "running"; v.error = ""; v.restarted = new Date().toISOString(); }
    await forgeSave(["refs"], `Referenz ${v.url}`); render();   // Link sofort sichtbar, auch wenn der Start gleich scheitert
    try { await dispatch("reference.yml", {group: g.id}); toast("Analyse gestartet. Mehrere Links werden nacheinander abgearbeitet."); fRefPoll(); }
    catch (err) { toast(`Link gespeichert, aber der Workflow-Start ging nicht: ${err.message}. Über „Offene starten“ nochmal versuchen.`, true); }
  });
  if (f === "refrun") return busy(el, async () => { const g = FG.refs.groups.find(x => x.id === el.dataset.g); let n = 0; for (const v of g?.videos || []) if (v.status === "error") { v.status = "running"; v.error = ""; v.progress = 0; v.restarted = new Date().toISOString(); n++; }
    if (n) { await forgeSave(["refs"], `Referenzen neu gestartet (${n})`); render(); }
    await dispatch("reference.yml", {group: el.dataset.g}); toast("Alle offenen Videos der Gruppe werden nacheinander analysiert."); fRefPoll(); });
  if (f === "refdel") return busy(el, async () => {
    const g = FG.refs.groups.find(x => x.id === el.dataset.g), v = g?.videos.find(x => x.id === el.dataset.v); if (!v) return;
    g.videos = g.videos.filter(x => x !== v); (FG.refDeleted = FG.refDeleted || new Set()).add(v.id);
    const pre = `forge/references/${g.id}/${v.id}/`; let del = [];
    try { del = (await gh(`${R()}/git/trees/${ST.branch}?recursive=1`)).tree.filter(t => t.type === "blob" && t.path.startsWith(pre)).map(t => ({path: t.path, del: true})); } catch {}
    await forgeSave(["refs"], `Referenz gelöscht`, del); render(); });
  if (f === "limit") return fLimitModal(1);
  if (f === "limitq") { const i = $("#fLimitForm [name=limit]"); if (i) i.value = el.dataset.v; document.querySelectorAll(".flimit-q .btn").forEach(b => b.classList.toggle("accent", b === el)); return; }
  if (f === "limitgo") return busy(el, async () => {
    const v = parseFloat(el.dataset.v), old = FG.settings.daily_limit; FG.settings.daily_limit = v;
    try { await forgeSave(["settings"], `Daily Limit ${old} → ${v} $`); } catch (err) { FG.settings.daily_limit = old; throw err; }
    closeModal(); toast(`Daily Limit ist jetzt ${fMoney(v)} pro Tag.`); render();
  });
  if (f === "approve") return fSetStatus(id, "approved", el, fHandoff(fItem(id) || {}) ? `Approved. Wird jetzt gerendert und geht danach in die Queue von ${fHandoff(fItem(id))}.` : "Approved. Wird jetzt gerendert. Verknüpf noch einen TikTok-Account, damit es danach in dessen Queue geht.");
  if (f === "hold" || f === "resume" || f === "cancel" || f === "restart") return fCtl(f, id, el);
  if (f === "reject") return fSetStatus(id, "rejected", el, "Rejected.");
  if (f === "toreview") return fSetStatus(id, "review", el, "Liegt jetzt im Review.");
  if (f === "revive") return fSetStatus(id, "idea", el, "Wieder bei den Ideas.");
  if (f === "addscene") { const box = $("#fScenes"); box.insertAdjacentHTML("beforeend", fSceneRow({}, box.children.length, false)); box.lastElementChild.querySelector("input").focus(); return; }
  if (f === "delscene") { const box = $("#fScenes"); if (box.children.length > 1) el.closest(".fscene").remove(); [...box.children].forEach((r, i) => r.querySelector(".fscene-n").textContent = i + 1); return; }
  if (f === "vpost") {   // fertiges Video in die Slidewise-Queue des verbundenen Accounts legen (mit Bestätigung)
    const q = fItem(id), acc = fProj(q?.project)?.accounts?.tt || "", lab = fHandoff(q) || acc;
    if (!/^S\d+$/.test(acc)) { toast("Dieses Project hat keinen verbundenen TikTok-Account.", true); return; }
    if (!el.classList.contains("sure")) { el.classList.add("sure"); el.innerHTML = icon("check") + `Sicher? In Queue von ${esc(lab)}`; setTimeout(() => { el.classList.remove("sure"); el.innerHTML = icon("check") + "Post"; }, 4000); return; }
    return busy(el, async () => {
      const asset = fAsset(q), url = q.video_url, d = `docs/${acc}/posts/${id}`;
      const files = [{path: `${d}/video.mp4.json`, b64: textToB64(JSON.stringify({url, asset, type: "video/mp4", at: fNow()}))}];   // keine Caption: TikTok nimmt bei Video-Entwürfen keine an
      q.posted = {acc, label: lab, at: fNow()}; q.handoff = acc; q.updated = fNow();
      await forgeSave(["queue"], `Post: ${q.title} → ${acc}`, files); toast(`In der Queue von ${lab}. Slidewise lädt zu den Zeiten des Accounts hoch.`); closeModal(); render();
    });
  }
  if (f === "vcopy") { const q = fItem(id); if (!q) return; navigator.clipboard.writeText(fCaption(q)).then(() => toast("Caption und Hashtags kopiert. In TikTok einfügen."), () => toast("Kopieren nicht möglich.", true)); return; }
  if (f === "vrepost") {   // erneut posten: Eintrag aus posted.json nehmen, dann geht es zum nächsten Zeitpunkt wieder raus
    const q = fItem(id), acc = q?.posted?.acc; if (!q || !/^S\d+$/.test(acc || "")) return;
    if (!el.classList.contains("sure")) { el.classList.add("sure"); el.textContent = "Sicher? Nochmal klicken"; setTimeout(() => { el.classList.remove("sure"); el.innerHTML = icon("refresh") + "Nochmal posten"; }, 4000); return; }
    return busy(el, async () => {
      ST.posted[acc] = (ST.posted[acc] || []).filter(e => e.id !== id);
      q.posted = {acc, label: q.posted.label, at: fNow()}; q.updated = fNow();
      await forgeSave(["queue"], `Nochmal posten: ${q.title} → ${acc}`, [{path: `state/${D(acc)}/posted.json`, b64: textToB64(JSON.stringify(ST.posted[acc], null, 1) + "\n")}]);
      toast(`Wieder in der Queue von ${q.posted.label || acc}. Es geht zum nächsten Zeitpunkt raus.`); closeModal(); render();
    });
  }
  if (f === "vback") {   // versehentlich übergeben: aus Slidewise-Queue nehmen, Video liegt wieder im Project (Post-Button wieder da)
    const q = fItem(id), acc = q?.posted?.acc; if (!q || !/^S\d+$/.test(acc || "")) return;
    if (!el.classList.contains("sure")) { el.classList.add("sure"); el.textContent = "Sicher? Nochmal klicken"; setTimeout(() => { el.classList.remove("sure"); el.innerHTML = icon("refresh") + "Zurück ins Projekt"; }, 4000); return; }
    return busy(el, async () => {
      let files = [];
      try { files = (await gh(`${R()}/contents/docs/${acc}/posts/${id}?ref=${ST.branch}`)).map(x => ({path: x.path, del: true})); } catch (err) { if (err.status !== 404) throw err; }
      const lab = q.posted.label || acc; delete q.posted; q.updated = fNow();
      await forgeSave(["queue"], `Zurück ins Projekt: ${q.title}`, files);
      toast(`Zurück im Project. Aus der Queue von ${lab} genommen, mit Post kannst du es neu übergeben.`); closeModal(); render();
    });
  }
  if (f === "vdel") {   // fertiges Video löschen: Datei im Release, ggf. Post-Ordner im Account und der Eintrag
    if (!el.classList.contains("sure")) { el.classList.add("sure"); el.innerHTML = icon("trash") + "Nochmal klicken"; setTimeout(() => { el.classList.remove("sure"); el.innerHTML = icon("trash") + "Video löschen"; }, 3000); return; }
    return busy(el, async () => {
      const q = fItem(id); if (!q) return;
      try { const rel = await gh(`${R()}/releases/tags/videos`), a = (rel.assets || []).find(x => x.name === fAsset(q)); if (a) await gh(`${R()}/releases/assets/${a.id}`, {method: "DELETE"}); }
      catch (err) { if (err.status !== 404) throw err; }
      let files = [];
      const hacc = q.posted?.acc || q.handoff || ""; if (/^S\d+$/.test(hacc)) { try { files = (await gh(`${R()}/contents/docs/${hacc}/posts/${id}?ref=${ST.branch}`)).map(x => ({path: x.path, del: true})); } catch (err) { if (err.status !== 404) throw err; } }
      FG.deleted.add(id); delete FG.chat[id]; FG.queue = FG.queue.filter(x => x.id !== id);
      await forgeSave(["queue"], `Video gelöscht: ${q.title}`, files); toast("Video gelöscht."); closeModal(); render();
    });
  }
  if (f === "qdel" || f === "pdel") {
    if (!el.classList.contains("sure")) { el.classList.add("sure"); el.innerHTML = icon("trash") + "Nochmal klicken"; setTimeout(() => { el.classList.remove("sure"); el.innerHTML = icon("trash") + "Löschen"; }, 3000); return; }
    return busy(el, async () => {
      if (f === "qdel") { const q = fItem(id); FG.deleted.add(id); delete FG.chat[id]; FG.queue = FG.queue.filter(x => x.id !== id); await forgeSave(["queue"], `${q?.title} gelöscht`); toast("Gelöscht."); }
      else { const p = fProj(el.dataset.p); FG.projects = FG.projects.filter(x => x.id !== p.id); const n = FG.queue.length; FG.queue.filter(q => q.project === p.id && q.status !== "done").forEach(q => FG.deleted.add(q.id)); FG.queue = FG.queue.filter(q => q.project !== p.id || q.status === "done");
        await forgeSave(n !== FG.queue.length ? ["projects", "queue"] : ["projects"], `Project ${p.name} gelöscht`); toast(`„${p.name}“ gelöscht.`); }
      closeModal(); render();
    });
  }
});

function stopSounds() { if (FV.audio) { FV.audio.pause(); FV.audio = null; } document.querySelectorAll("audio,video").forEach(m => { try { m.pause(); } catch {} }); }
document.addEventListener("click", e => { if (e.target.closest('[data-f="view"],[data-a="view"],[data-a="tab"],[data-a="forge"],[data-a="mclose"],.fnav button,.tabs button')) stopSounds(); }, true);
document.addEventListener("visibilitychange", () => { if (document.hidden) stopSounds(); });
window.addEventListener("pagehide", stopSounds);
const FV = {list: null, audio: null};   // Stimmen-Katalog (voices.json) und laufende Hörprobe
fetch("voices.json", {cache: "no-store"}).then(r => r.json()).then(j => { FV.list = j.voices; const bx = $("#fVoiceBox"); if (bx) bx.innerHTML = fVoiceHtml($("#fLang .on")?.dataset.l, bx.dataset.sel, bx.dataset.old); }).catch(() => {});
function fVoiceHtml(lang, sel, old) {
  if (!FV.list) return '<div class="hint">Stimmen werden geladen …</div>';
  const l = /^(de|ger)/i.test(lang || "") ? "de" : "en", list = FV.list.filter(v => v.lang === l);
  const cur = list.some(v => v.id === sel) ? sel : (list.find(v => v.gender === (old === "m" ? "m" : "f")) || list[0]).id;
  return `<div class="fvoices">${list.map(v => `<label class="fv"><input type="radio" name="vid" value="${esc(v.id)}" data-g="${v.gender}" ${v.id === cur ? "checked" : ""}><span class="fvn">${esc(v.label)} <i>${v.gender === "m" ? "♂" : "♀"}</i></span><span class="fvd">${esc(v.note || "")}</span><button type="button" class="btn sm" data-vplay="${esc(v.id)}" title="Anhören">▶</button></label>`).join("")}</div>`;
}
document.addEventListener("click", e => {   // Sprache im Project-Fenster
  const b = e.target.closest("#fLang button"); if (!b) return;
  b.parentElement.querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b));
  const bx = $("#fVoiceBox"); if (bx) bx.innerHTML = fVoiceHtml($("#fLang .on")?.dataset.l, "", bx.dataset.old);
});
document.addEventListener("click", e => {   // Hörprobe abspielen
  const b = e.target.closest("[data-vplay]"); if (!b) return; e.preventDefault(); e.stopPropagation();
  if (FV.audio) { FV.audio.pause(); FV.audio = null; }
  const a = new Audio(`voices/${b.dataset.vplay}.mp3`); FV.audio = a;
  a.onerror = () => toast("Hörprobe noch nicht vorhanden. Starte einmal auf GitHub unter Actions den Workflow „Voice samples“ (Run workflow), danach sind alle Stimmen hörbar.", true);
  a.play().catch(() => {});
});
document.addEventListener("click", e => {   // Mode-Umschalter im Project-Fenster
  const b = e.target.closest("#fMode button"); if (!b) return;
  document.querySelectorAll("#fMode button").forEach(x => x.classList.toggle("on", x === b)); fModeSync();
});
document.addEventListener("input", e => { if (e.target.name === "voiceover" && e.target.closest("#fScriptForm")) fVoLen(); });
document.addEventListener("submit", async e => {
  const form = e.target; if (!["fProjForm", "fIdeaForm", "fScriptForm", "fLimitForm"].includes(form.id)) return;
  e.preventDefault(); e.stopImmediatePropagation();
  const fd = new FormData(form), btn = e.submitter || form.querySelector("[type=submit]");
  if (form.id === "fLimitForm") { const v = Math.max(0, Math.min(500, Math.round((parseFloat(fd.get("limit")) || 0) * 100) / 100)); if (v === FG.settings.daily_limit) return closeModal(); return fLimitModal(2, v); }
  await busy(btn, async () => {
    if (form.id === "fProjForm") {
      const id = form.dataset.id, mode = $("#fMode .on")?.dataset.m || "content";
      const data = {name: String(fd.get("name")).trim(), mode, niche: String(fd.get("niche")).trim(), look: (id && fProj(id)?.look_locked) ? fProj(id).look : String(fd.get("look") || fProj(id)?.look || "flat-motion"), style: "",
        times: fd.getAll("tm").flatMap((x, i) => Array(Math.max(1, Math.min(8, parseInt(fd.getAll("tn")[i]) || 1))).fill(String(x))).filter(fValidT).sort().slice(0, 24), color: fd.get("color") || FCOLORS[0],
        accounts: mode === "ad" ? {tt: fPick("tt")} : {tt: fPick("tt"), yt: fPick("yt"), ig: fPick("ig")}, lang: $("#fLang .on")?.dataset.l || "English", voice: ($("#fVoiceBox [name=vid]:checked")?.dataset.g) || "f", voice_id: $("#fVoiceBox [name=vid]:checked")?.value || "",
        product: String(fd.get("product") || "").trim(), auto_approve: !!fd.get("auto_approve"), auto_next: !!fd.get("auto_next"), prefill: !!fd.get("prefill"), music: String(fd.get("music") || "")};
      if (!id) data.bot_on = false; if (!data.times.length) data.bot_on = false;
      const pid = id || fid("p_"), W = FG.wmEdit, extra = [];
      if (W.newFile) { const ext = (W.newFile.name.match(/\.(png|jpe?g|webp|svg)$/i)?.[1] || "png").toLowerCase(); W.file = `forge/watermarks/${pid}.${ext}`; extra.push({path: W.file, b64: await readFile(W.newFile)}); FG.wmLocal[pid] = W.url; }
      if (!W.file && fProj(pid)?.watermark?.file) extra.push({path: fProj(pid).watermark.file, del: true});
      data.watermark = W.file ? {file: W.file, pos: FWM_POS, claim: W.claim} : null;
      if (id) Object.assign(fProj(id), data, {updated: fNow()}); else FG.projects.push({id: pid, ...data, created: fNow()});
      if (data.watermark) data.watermark.claim_text = fClaim(fProj(pid));
      await forgeSave(["projects"], `Project ${data.name} ${id ? "geändert" : "angelegt"}`, extra);
      toast(id ? "Gespeichert." : `„${data.name}“ angelegt.`); closeModal(); FG.view = "projects"; render();
    }
    if (form.id === "fIdeaForm") {
      FG.queue.push({id: fid("q_"), project: fd.get("project"), title: String(fd.get("title")).trim(), status: "idea", hook: "", scenes: [], voiceover: "", created: fNow(), updated: fNow()});
      await forgeSave(["queue"], `Idea „${fd.get("title")}“`);
      toast("Idea gespeichert. Der Bot nimmt sie beim nächsten Slot, oder klick auf „Schreiben“."); closeModal(); render();
    }
    if (form.id === "fScriptForm") {
      const q = fItem(form.dataset.id), go = btn?.value || "save";
      const sv = fd.getAll("sv"), stx = fd.getAll("st");
      Object.assign(q, {title: String(fd.get("title") ?? q.title).trim(), hook: String(fd.get("hook") ?? "").trim(), voiceover: String(fd.get("voiceover") ?? "").trim(),
        scenes: sv.map((v, i) => ({visual: v.trim(), text: (stx[i] || "").trim()})).filter(s => s.visual || s.text), updated: fNow()});
      if (q.status === "idea" && (q.hook || q.scenes.length || q.voiceover)) q.status = "script";
      if (go === "review") q.status = "review"; if (go === "approve") { q.status = "approved"; q.handoff = fHandoff(q) || ""; }
      await forgeSave(["queue"], `Script „${q.title}“${go !== "save" ? " → " + q.status : ""}`);
      toast(go === "approve" ? "Approved." : go === "review" ? "Liegt jetzt im Review." : "Script gespeichert."); closeModal(); render();
    }
  });
}, true);

/* ---------- V1.11: Accounts mit Profilbild, Wasserzeichen, AUTO-Chat, Meldungen ---------- */
I.chat = '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/><path d="M8.5 11h.01M12 11h.01M15.5 11h.01"/>';
I.bell = '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>';
const FPL = {tt: {pre: "T", key: "S", cfg: "planner/accounts.json", name: "TikTok"}, yt: {pre: "Y", key: "Y", cfg: "planner/youtube_accounts.json", name: "YouTube"}, ig: {pre: "I", key: "I", cfg: "planner/instagram_accounts.json", name: "Instagram"}};
async function forgeAccounts() {   // Namen + Profilbilder aller Accounts für die Auswahl
  try {
    const tree = (await gh(`${R()}/git/trees/${ST.branch}?recursive=1`)).tree.map(t => t.path), have = new Set(tree);
    for (const [pl, d] of Object.entries(FPL)) {
      const cfg = have.has(d.cfg) ? await forgeRead(d.cfg, {}) : {}, out = {};
      for (let i = 1; i <= 10; i++) {
        const k = d.key + i, c = cfg[k] || {}; let pr = {};
        if (have.has(`state/${k}/stats.json`)) { try { pr = (await forgeRead(`state/${k}/stats.json`, {})).profile || {}; } catch {} }
        out[k] = {label: d.pre + i, name: (c.name || "").trim() || pr.display_name || "", user: pr.username || "", avatar: pr.avatar_url || "", on: !!c.enabled || !!pr.username};
      }
      FG.acc[pl] = out;
    }
  } catch {}
  if (FORGE && $("#modal.on .fpick") == null) render();
}
const fAcc = (pl, k) => FG.acc[pl]?.[k] || {label: (FPL[pl].pre) + (k || "").replace(/\D/g, ""), name: "", avatar: ""};
function fAccLabel(pl, k) {
  const a = fAcc(pl, k), img = a.avatar ? `<img src="${esc(a.avatar)}" alt="" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('i'),{textContent:'${esc(a.label)}'}))">` : `<i>${esc(a.label.slice(0, 1))}</i>`;
  return `<b class="fpk-id">[${esc(a.label)}]</b><span class="fpk-av">${img}</span><span class="fpk-n">${esc(a.name || (a.user ? "@" + a.user : "Noch nicht verbunden"))}</span>`;
}
const fAccChip = (pl, k) => `<span class="fachip pl-${pl}" title="${FPL[pl].name}">${fAccLabel(pl, k)}</span>`;
function fPicker(pl, sel) {
  return `<div class="fpick" data-pl="${pl}" data-v="${esc(sel || "")}"><button type="button" class="fpk-btn" data-fp="open">${sel ? fAccLabel(pl, sel) : `<span class="fpk-n hint">– keiner –</span>`}<span class="fpk-car">▾</span></button>
    <div class="fpk-list"><button type="button" data-fp="pick" data-k=""><span class="fpk-n hint">– keiner –</span></button>${Array.from({length: 10}, (_, i) => FPL[pl].key + (i + 1)).map(k => `<button type="button" data-fp="pick" data-k="${k}" class="${k === sel ? "on" : ""} ${fAcc(pl, k).on ? "" : "dim"}">${fAccLabel(pl, k)}</button>`).join("")}</div></div>`;
}
const fPick = pl => $(`#modal .fpick[data-pl=${pl}]`)?.dataset.v || "";
document.addEventListener("click", e => {
  const b = e.target.closest("[data-fp]"), open = document.querySelector(".fpick.open");
  if (!b) { if (open && !e.target.closest(".fpick")) open.classList.remove("open"); return; }
  const pk = b.closest(".fpick");
  if (b.dataset.fp === "open") { document.querySelectorAll(".fpick.open").forEach(x => x !== pk && x.classList.remove("open")); pk.classList.toggle("open"); return; }
  pk.dataset.v = b.dataset.k; pk.classList.remove("open");
  pk.querySelector(".fpk-btn").innerHTML = (b.dataset.k ? fAccLabel(pk.dataset.pl, b.dataset.k) : `<span class="fpk-n hint">– keiner –</span>`) + `<span class="fpk-car">▾</span>`;
  pk.querySelectorAll(".fpk-list button").forEach(x => x.classList.toggle("on", x === b)); fWmPreview();
});

function fAddAccModal(pid) {
  const p = fProj(pid); if (!p) return;
  $("#modal").innerHTML = `<div class="box"><div class="mh"><b>Accounts für „${esc(p.name)}“</b><button class="btn icon ghost" data-a="mclose">${icon("x")}</button></div>
    <form class="mb form" id="fAccForm" data-id="${esc(pid)}">
      <div class="field"><span class="hint plb pl-tt"><i></i>TikTok</span>${fPicker("tt", p.accounts?.tt)}</div>
      ${p.mode === "ad" ? `<div class="hint">Ad mode geht nur auf TikTok.</div>` : `<div class="field"><span class="hint plb pl-yt"><i></i>YouTube</span>${fPicker("yt", p.accounts?.yt)}</div><div class="field"><span class="hint plb pl-ig"><i></i>Instagram</span>${fPicker("ig", p.accounts?.ig)}</div>`}
      <div class="mf"><span></span><div style="display:flex;gap:8px"><button type="button" class="btn" data-a="mclose">Abbrechen</button><button class="btn accent" type="submit">${icon("check")}Speichern</button></div></div>
    </form></div>`;
  $("#modal").classList.add("on");
}

/* Wasserzeichen: Logo per Drag & Drop, @-Name automatisch dazu, Position frei wählbar */
/* V1.12: feste Stelle, keine Auswahl mehr. Oben links am Rand (3,5 % vom linken, 4,5 % vom oberen Rand), klein, ca. 55 % deckend.
   Logo-Höhe ≈ 2,6 % der Bildhöhe, @name ≈ 1,9 %. Ohne Logo steht nur der @name da. Gilt für alle Videos gleich. */
const FWM_POS = "bl";
function fClaim(p) {
  const k = ["tt", "yt", "ig"].find(x => p?.accounts?.[x]); if (!k) return "";
  const a = fAcc(k, p.accounts[k]); return a.user ? "@" + a.user : a.name ? "@" + a.name.replace(/\s+/g, "").toLowerCase() : "";
}
function fClaimLive() {   // im offenen Fenster: aus den gerade gewählten Accounts
  const accounts = {tt: fPick("tt"), yt: fPick("yt"), ig: fPick("ig")};
  return fClaim({accounts});
}
const fWmSrc = (pid, file) => FG.wmLocal[pid] || (file ? rawUrl(file, (fProj(pid)?.updated || "").replace(/\D/g, "")) : "");
const fWmImg = p => `<img src="${esc(fWmSrc(p.id, p.watermark.file))}" alt="">`;
function fWmEditor(p, id) {
  const W = FG.wmEdit, src = W.url || (W.file ? fWmSrc(id, W.file) : "");
  return `<div class="field"><label>Wasserzeichen</label><div class="fwm">
    <div class="fwm-l">
      <label class="fwm-drop ${src ? "has" : ""}" id="fWmDrop"><input type="file" id="fWmFile" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden>
        ${src ? `<img src="${esc(src)}" alt="">` : icon("upload")}<span>${src ? "Neues Bild hierher ziehen oder klicken" : "Logo hierher ziehen oder klicken (PNG mit transparentem Hintergrund ist ideal)"}</span></label>
      ${src ? `<button type="button" class="btn sm ghost danger" data-f="wmdel">${icon("trash")}Entfernen</button>` : ""}
      <label class="fcheck"><input type="checkbox" id="fWmClaim" ${W.claim ? "checked" : ""}> ${W.file || W.url ? "@-Name zusätzlich zum Logo" : "@-Name als Wasserzeichen"} <span class="hint" id="fWmClaimTxt" style="margin:0"></span></label>
      <div class="hint">Sitzt immer klein und fast unsichtbar unten links am Rand, bei allen Videos gleich. Ohne Logo steht nur der @name da.</div>
    </div>
    <div class="fwm-prev" id="fWmPrev"></div></div></div>`;
}
function fWmPreview() {
  const box = $("#fWmPrev"); if (!box || !FG.wmEdit) return;
  const W = FG.wmEdit, id = $("#fProjForm")?.dataset.id, src = W.url || (W.file ? fWmSrc(id, W.file) : ""), claim = (W.claim || !src) ? fClaimLive() : "";
  const c = $("#fProjForm input[name=color]:checked")?.value || "#ff6a1a";
  const t = $("#fWmClaimTxt"); if (t) t.textContent = claim ? `(${claim})` : "(noch kein Account verknüpft)";
  box.style.setProperty("--pc", c);
  box.innerHTML = `<div class="fwm-bg"></div>${src || claim ? `<div class="fwm-mark">${src ? `<img src="${esc(src)}" alt="">` : ""}${claim ? `<span>${esc(claim)}</span>` : ""}</div>` : `<div class="fwm-empty">Vorschau 9:16</div>`}`;
}
function fWmSet(file) {
  if (!file || !/^image\//.test(file.type)) return toast("Bitte ein Bild (PNG, JPG, WebP oder SVG).", true);
  if (file.size > 3e6) return toast("Das Bild ist größer als 3 MB. Bitte kleiner speichern.", true);
  const W = FG.wmEdit; if (W.url) URL.revokeObjectURL(W.url); W.newFile = file; W.url = URL.createObjectURL(file);
  const host = $("#fWmDrop").closest(".field"), p = {...(fProj($("#fProjForm").dataset.id) || {})};
  host.outerHTML = fWmEditor(p, $("#fProjForm").dataset.id); fWmPreview();
}
document.addEventListener("change", e => { if (e.target.id === "fWmFile") fWmSet(e.target.files[0]); if (e.target.id === "fWmClaim") { FG.wmEdit.claim = e.target.checked; fWmPreview(); } if (e.target.name === "color" && e.target.closest("#fProjForm")) fWmPreview(); });
["dragenter", "dragover"].forEach(ev => document.addEventListener(ev, e => { const d = e.target.closest?.("#fWmDrop"); if (!d) return; e.preventDefault(); d.classList.add("hover"); }));
document.addEventListener("dragleave", e => { const d = e.target.closest?.("#fWmDrop"); if (d && !d.contains(e.relatedTarget)) d.classList.remove("hover"); });
document.addEventListener("drop", e => { const d = e.target.closest?.("#fWmDrop"); if (!d) return; e.preventDefault(); e.stopPropagation(); fWmSet(e.dataTransfer.files[0]); }, true);

/* Chat mit Claude pro Idea: Rückfragen beantworten, Korrekturen geben */
const fItemQuestion = id => { const c = FG.chat[id] || [], l = c[c.length - 1]; return !!(l && l.role === "ai" && l.question && fItem(id)?.status === "idea"); };
const fOpenQuestions = pid => FG.queue.filter(q => (!pid || q.project === pid) && fItemQuestion(q.id));
const fWaiting = id => { const c = FG.chat[id] || [], l = c[c.length - 1]; return !!(l && l.role === "user") || (fItem(id)?.status === "idea" && !!fItem(id)?.go && !fItemQuestion(id)); };
function fChatModal(id) {
  const q = fItem(id); if (!q) return; const p = fProj(q.project), msgs = FG.chat[id] || [];
  FG.chatOpen = id; localStorage.setItem("af.seen." + id, String(msgs.length));
  const bubble = m => `<div class="fmsg ${m.role === "user" ? "me" : "ai"}${m.question ? " q" : ""}"><div>${esc(m.text)}</div><span>${m.role === "user" ? "Du" : "Claude"} · ${esc(relTime(m.at))}</span></div>`;
  $("#modal").innerHTML = `<div class="box fchat"><div class="mh"><b>${icon("chat")} ${esc(q.title || "Idea")}</b><button class="btn icon ghost" data-a="mclose">${icon("x")}</button></div>
    <div class="mb"><div class="hint" style="margin:0 0 8px">${esc(p?.name || "–")}</div>
      <div class="fmsgs" id="fMsgs">${msgs.map(bubble).join("") || `<div class="empty">Noch kein Gespräch. Claude meldet sich hier, wenn etwas unklar ist. Du kannst auch selbst Korrekturen schreiben, z. B. „Hook kürzer“ oder „mehr Fakten“.</div>`}
        ${fWaiting(id) ? `<div class="fmsg ai typing"><div><i></i><i></i><i></i></div><span>Claude arbeitet, dauert 1–2 Minuten</span></div>` : ""}</div>
      <form id="fChatForm" data-id="${esc(id)}" class="fchat-in"><input class="input" name="msg" autocomplete="off" placeholder="${fItemQuestion(id) ? "Antwort an Claude …" : "Korrektur oder Wunsch an Claude …"}" required><button class="btn accent" type="submit">${icon("send")}</button></form>
      ${q.status !== "idea" ? `<div style="margin-top:10px"><button class="btn sm" data-f="script" data-id="${esc(id)}">${icon("layers")}Script ansehen</button></div>` : ""}</div></div>`;
  $("#modal").classList.add("on"); fBell(); const m = $("#fMsgs"); m.scrollTop = m.scrollHeight; setTimeout(() => $("#fChatForm [name=msg]")?.focus(), 50);
}
document.addEventListener("submit", async e => {
  const form = e.target; if (!["fChatForm", "fAccForm"].includes(form.id)) return;
  e.preventDefault(); e.stopImmediatePropagation(); const btn = e.submitter || form.querySelector("[type=submit]");
  if (form.id === "fAccForm") return busy(btn, async () => {
    const p = fProj(form.dataset.id); p.accounts = p.mode === "ad" ? {tt: fPick("tt")} : {tt: fPick("tt"), yt: fPick("yt"), ig: fPick("ig")};
    if (p.watermark) p.watermark.claim_text = fClaim(p); p.updated = fNow();
    await forgeSave(["projects"], `Accounts für ${p.name}`); toast("Accounts gespeichert."); closeModal(); render();
  });
  const id = form.dataset.id, text = String(new FormData(form).get("msg") || "").trim(); if (!text) return;
  await busy(btn, async () => {
    (FG.chat[id] = FG.chat[id] || []).push({role: "user", text, at: fNow()});
    const q = fItem(id); if (q) q.updated = fNow();
    await forgeSave(["chat", "queue"], `Chat zu „${q?.title}“`); fChatModal(id); forgeSoon();
  });
}, true);

/* Meldungen: kleines Pop-up oben links (auch in Slidewise) + Glocke im Header mit Liste beim Drüberfahren */
function fProblems() {
  const out = [];
  for (const q of fOpenQuestions()) { const c = FG.chat[q.id]; out.push({kind: "q", id: q.id, title: `Rückfrage zu „${q.title}“`, text: c[c.length - 1].text, n: c.length}); }
  for (const x of FG.status?.problems || []) if (x.type !== "question") out.push({kind: x.type, id: x.item || "", title: x.type === "limit" ? "Daily Limit erreicht" : x.type === "key" ? "API-Key fehlt" : "Fehler bei AUTO", text: x.text});
  const rev = FG.queue.filter(q => q.status === "review").length; if (rev) out.push({kind: "review", title: `${rev} ${rev === 1 ? "Script wartet" : "Scripts warten"} auf dein Approve`, text: "In der Queue unter Review."});
  return out;
}
function fBell() {
  const b = $("#fBell"); if (!b) return; const list = fProblems(), urgent = list.filter(x => x.kind !== "review");
  b.hidden = !SET.token || !FG.loaded; b.classList.toggle("hot", urgent.length > 0);
  b.querySelector("em").textContent = list.length || ""; b.querySelector("em").hidden = !list.length;
  $("#fBellPop").innerHTML = `<b class="fbp-h">Autoforge</b>${list.map(x => `<button class="fbp-i k-${x.kind}" data-fb="${x.kind}" data-id="${esc(x.id || "")}"><b>${esc(x.title)}</b><span>${esc(x.text || "")}</span></button>`).join("") || `<div class="fbp-e">Alles in Ordnung.</div>`}`;
}
function fNotify(x) {
  const box = $("#fNotes") || document.body.appendChild(Object.assign(document.createElement("div"), {id: "fNotes"}));
  const n = document.createElement("button"); n.className = "fnote"; n.dataset.fb = x.kind; n.dataset.id = x.id || "";
  n.innerHTML = `${icon(x.kind === "q" ? "chat" : "bell")}<div><b>${esc(x.title)}</b><span>${esc((x.text || "").slice(0, 110))}</span></div>`;
  box.appendChild(n); setTimeout(() => n.classList.add("out"), 9000); setTimeout(() => n.remove(), 9600);
}
function fCheckNew() {
  for (const x of fProblems()) {
    if (x.kind === "review") continue;
    const key = "af.note." + x.kind + "." + (x.id || "") + "." + (x.n || x.text);
    if (localStorage.getItem(key)) continue; localStorage.setItem(key, "1");
    if (!(FORGE && FG.chatOpen === x.id && $("#modal.on"))) fNotify(x);
  }
}
async function forgePoll() {   // jede Minute leise nachsehen, auch während Slidewise offen ist
  if (!SET.token || !SET.owner || !SET.repo || document.hidden) return;
  try {
    if (!FG.loaded) { await forgeLoad(); }
    else {
      const [q, c, st, s] = await Promise.all([forgeRead(FORGE_FILES.queue, []), forgeRead(FORGE_FILES.chat, {}), forgeRead(FORGE_FILES.status, {}), forgeRead(FORGE_FILES.settings, null)]);
      const changed = JSON.stringify([q, c, st, s?.spent]) !== JSON.stringify([FG.queue, FG.chat, FG.status, FG.settings?.spent]);
      if (changed) { FG.queue = q.filter(x => !FG.deleted.has(x.id)); FG.chat = c; FG.status = st; if (s) FG.settings = {...FORGE_DEFAULT_SETTINGS, ...s};
        if (FORGE && !$("#modal.on")) render(); else if (FORGE && FG.chatOpen && $("#modal.on .fchat")) fChatModal(FG.chatOpen); }
    }
    const sty = await forgeRead(FORGE_FILES.styles, {});   // Look-Vorschauen
    if (JSON.stringify(sty) !== JSON.stringify(FG.styles)) { FG.styles = sty; fStyleNotify(); const lp = document.getElementById("fLookPrev"); if (lp) lp.innerHTML = fLookPrevHtml(lp.dataset.p); }
    fBell(); fCheckNew();
  } catch {}
}
let fSoonT = []; function forgeSoon() { fSoonT.forEach(clearTimeout); fSoonT = [30000, 60000, 100000, 150000].map(t => setTimeout(forgePoll, t)); }
document.addEventListener("click", e => {
  const el = e.target.closest("[data-fb]"); if (!el) return;
  const k = el.dataset.fb, id = el.dataset.id; el.classList.contains("fnote") && el.remove();
  const go = () => { if (k === "q" && id) return fChatModal(id); if (k === "key" || k === "limit") { FG.view = "settings"; return render(); } if (id && fItem(id)) return fScriptModal(id); FG.view = "queue"; FG.filter = k === "review" ? "review" : "all"; render(); };
  if (!FORGE) { toggleForge(); setTimeout(go, 1100); } else go();
});
document.addEventListener("click", e => {
  const el = e.target.closest("[data-f]"); if (!el || !FORGE) return;
  const f = el.dataset.f;
  if (f === "addacc") return fAddAccModal(el.dataset.p);
  if (f === "chat") return fChatModal(el.dataset.id);
  if (f === "addtime") { const b = $("#fTimes"); if (b.children.length >= 12) return; b.insertAdjacentHTML("beforeend", fTimeRow(b.lastElementChild?.querySelector("input")?.value || "10:00")); return; }
  if (f === "deltime") return el.closest(".ftrow").remove();
  if (f === "rerender") { const q = fItem(el.dataset.id); if (!q) return; const old = q.render; delete q.render; q.updated = fNow();
    return busy(el, async () => { try { await forgeSave(["queue"], `Neu rendern: ${q.title}`); } catch (err) { q.render = old; throw err; } toast("Rendern startet neu."); render(); }); }
  if (f === "go") { const q = fItem(el.dataset.id); if (!q) return; { const r = fLock(q.project); if (r) return toast(r + ". Bitte warten, bis es fertig ist.", true); } q.go = true; q.updated = fNow();
    return busy(el, async () => { try { await forgeSave(["queue"], `Schreiben: ${q.title}`); } catch (err) { delete q.go; throw err; } toast("Claude schreibt das Script, dauert etwa 1–2 Minuten."); render(); forgeSoon(); }); }
  if (f === "gennow") { const r = fLock(el.dataset.p); if (r) return toast(r + ". Bitte warten, bis es fertig ist.", true); return fGenModal(el.dataset.p); }
  if (f === "gengo") return fGenGo(el);
  if (f === "lookprev") return fLookPrev(el);
  if (f === "lookok") return fLookDecide(el, true);
  if (f === "lookno") return fLookDecide(el, false);
  if (f === "lookunlock") return fLookUnlock(el.dataset.p, +el.dataset.s || 1);
  if (f === "lookunlockgo") return fLookUnlockGo(el);
  if (f === "wmdel") { const W = FG.wmEdit; W.file = ""; W.newFile = null; W.url = null; const host = $("#fWmDrop").closest(".field"); host.outerHTML = fWmEditor({}, $("#fProjForm").dataset.id); return fWmPreview(); }
});
document.addEventListener("visibilitychange", () => { if (!document.hidden) forgePoll(); });
setInterval(forgePoll, 60000); setTimeout(forgePoll, 2500);

/* ---------- V1.12: Bot pro Project: Aktivieren, Jetzt erstellen ---------- */
document.addEventListener("change", async e => {
  const el = e.target.closest?.("[data-f=botswitch]"); if (!el || !FORGE) return;
  const p = fProj(el.dataset.p); if (!p) return; const old = !!p.bot_on; p.bot_on = el.checked; p.updated = fNow();
  try { await forgeSave(["projects"], `Bot ${p.bot_on ? "an" : "aus"}: ${p.name}`); toast(p.bot_on ? `Bot für „${p.name}“ ist an. Nächste Generierung: ${fNextSlot(p)} Uhr.` : `Bot für „${p.name}“ ist aus.`); }
  catch (err) { p.bot_on = old; toast(err.message || "Konnte nicht speichern.", true); }
  render();
});
const fNextManual = pid => FG.queue.filter(q => q.project === pid && q.status === "idea" && !q.hook && !(q.scenes || []).length && !fItemQuestion(q.id)).sort((a, b) => (a.created || "").localeCompare(b.created || ""))[0];
function fGenModal(pid) {
  const p = fProj(pid); if (!p) return; const idea = fNextManual(pid), pend = p.gen_req && fWaitingGen(p);
  $("#modal").innerHTML = `<div class="box"><div class="mh"><b>Jetzt erstellen</b><button class="btn icon ghost" data-a="mclose">${icon("x")}</button></div>
    <div class="mb"><p style="margin:0 0 8px">Soll <b>${esc(p.name)}</b> jetzt <b>1 Video</b> erstellen?</p>
      <div class="fgen-idea">${idea ? `<span class="k">${icon("layers")}Nimmt deine Idea</span><b>${esc(idea.title)}</b>` : `<span class="k">${icon("spark")}Keine eigene Idea da</span><b>Claude erfindet eine Idee und schreibt alles dazu</b>`}</div>
      <p class="hint" style="margin:10px 0 14px">Kostet etwa 0,02 bis 0,05 $ und zählt ins Daily Limit. Dauert 1–2 Minuten. Das Ergebnis landet im Review, nichts geht ohne dein Approve raus.${pend ? " Eine frühere Anfrage läuft noch." : ""}</p>
      <div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn" data-a="mclose">Abbrechen</button><button class="btn accent" data-f="gengo" data-p="${esc(pid)}">${icon("check")}Ja, erstellen</button></div></div></div>`;
  $("#modal").classList.add("on");
}
const fLookWaiting = p => p.preview_req && Date.now() - new Date(p.preview_req.at).getTime() < 8 * 60 * 1000 && FG.styles?.[p.id]?.preview_req !== p.preview_req.id;
const fLookBusy = p => !!p.preview_req && !p.look_locked && (fLookWaiting(p) || (FG.styles?.[p.id]?.preview_req === p.preview_req.id && !FG.styles[p.id].error));   // Vorschau läuft oder liegt zur Entscheidung vor
function fLookPrevHtml(pid) {
  const p = fProj(pid), S = FG.styles?.[pid] || {}; if (!p) return "";
  const lkName = id => (FG.looks || []).find(l => l.id === id)?.name || id;
  if (p.look_locked) return `<div class="hint" style="margin-top:8px">🔒 Gewählter Look: <b>${esc(lkName(p.look))}</b>. Gilt für alle Videos.</div>
    <button type="button" class="btn sm" style="margin-top:6px" data-f="lookunlock" data-p="${esc(pid)}" data-s="1">Look entsperren …</button>`;
  const btn = `<button type="button" class="btn sm" style="margin-top:6px" data-f="lookprev" data-p="${esc(pid)}" ${fLookBusy(p) ? "disabled" : ""}>${icon("spark")}Vorschau erzeugen</button>`;
  if (!p.preview_req) return btn;
  if (fLookWaiting(p)) return btn + `<div class="hint" style="margin-top:8px">Vorschau wird erzeugt … etwa 1 Minute. Du bekommst einen Hinweis.</div>`;
  if (S.preview_req === p.preview_req.id) {
    if (S.error) return `<div class="hint" style="margin:8px 0;color:#ff8a8a">${esc(S.error)}</div><button type="button" class="btn sm" data-f="lookno" data-p="${esc(pid)}">Nochmal versuchen</button>`;
    return btn + `<div class="fsty" style="margin-top:8px;max-width:210px"><img class="fsty-i" src="${esc(S.img)}" alt=""><b>${esc(lkName(S.look))}</b>
      <div style="display:flex;gap:6px"><button type="button" class="btn accent sm" data-f="lookok" data-p="${esc(pid)}">${icon("check")}Nehmen</button><button type="button" class="btn sm" data-f="lookno" data-p="${esc(pid)}">Ablehnen</button></div></div>`;
  }
  return btn + `<div class="hint" style="margin-top:8px">Die Vorschau hängt noch. Sie erscheint hier, sobald sie fertig ist.</div>`;
}
function fLookDecide(btn, ok) {
  const p = fProj(btn.dataset.p); if (!p) return;
  return busy(btn, async () => {
    const old = [p.preview_req, p.look, p.look_locked], S = FG.styles?.[p.id] || {};
    if (ok) { p.look = S.look || p.look; p.look_locked = true; } else p.preview_req = null;
    p.updated = fNow();
    try { await forgeSave(["projects"], `${ok ? "Look gewählt" : "Look abgelehnt"}: ${p.name}`); } catch (err) { [p.preview_req, p.look, p.look_locked] = old; throw err; }
    toast(ok ? "Look ist gewählt und gesperrt." : "Abgelehnt. Du kannst eine neue Vorschau erzeugen.");
    const lp = $("#fLookPrev"); if (lp) lp.innerHTML = fLookPrevHtml(p.id); const sel = $("#fLookSel"); if (sel) { sel.disabled = !!p.look_locked; sel.value = p.look || "flat-motion"; }
  });
}
function fLookUnlock(pid, step) {
  const p = fProj(pid); if (!p) return;
  $("#modal").innerHTML = `<div class="box"><div class="mh"><b>Look entsperren (${step}/2)</b><button class="btn icon ghost" data-a="mclose">${icon("x")}</button></div>
    <div class="mb"><p style="margin:0 0 6px">${step === 1 ? `Soll der Look von <b>${esc(p.name)}</b> wirklich wieder geändert werden können?` : `Letzte Bestätigung: Bereits fertige Videos bleiben, neue Videos bekommen dann den nächsten Look.`}</p>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px"><button class="btn" data-a="mclose">Abbrechen</button>${step === 1
        ? `<button class="btn accent" data-f="lookunlock" data-p="${esc(pid)}" data-s="2">Weiter</button>`
        : `<button class="btn danger" data-f="lookunlockgo" data-p="${esc(pid)}">${icon("check")}Ja, entsperren</button>`}</div></div></div>`;
  $("#modal").classList.add("on");
}
function fLookUnlockGo(btn) {
  const p = fProj(btn.dataset.p); if (!p) return;
  return busy(btn, async () => {
    const old = [p.look_locked, p.preview_req]; p.look_locked = false; p.preview_req = null; p.updated = fNow();
    try { await forgeSave(["projects"], `Look entsperrt: ${p.name}`); } catch (err) { [p.look_locked, p.preview_req] = old; throw err; }
    toast("Look ist entsperrt."); closeModal(); render();
  });
}
function fLookPrev(btn) {
  const p = fProj(btn.dataset.p); if (!p) return;
  if (fLookBusy(p) || p.look_locked) return;
  const look = $("#fLookSel")?.value || p.look || "flat-motion";
  return busy(btn, async () => {
    try { if (window.Notification && Notification.permission === "default") Notification.requestPermission(); } catch (e) {}
    const old = [p.preview_req, p.look]; p.look = look; p.preview_req = {id: fid("s_"), at: fNow(), look}; p.updated = fNow();
    try { await forgeSave(["projects"], `Look-Vorschau: ${p.name}, ${look}`); } catch (err) { [p.preview_req, p.look] = old; throw err; }
    const lp = $("#fLookPrev"); if (lp) lp.innerHTML = fLookPrevHtml(p.id); const sel = $("#fLookSel"); if (sel) sel.disabled = true; forgeSoon();
  });
}
const fWaitingGen = p => p.gen_req && Date.now() - new Date(p.gen_req.at).getTime() < 5 * 60 * 1000;
function fGenGo(btn) {
  const p = fProj(btn.dataset.p); if (!p) return;
  return busy(btn, async () => {
    const old = p.gen_req; p.gen_req = {id: fid("g_"), at: fNow()}; p.updated = fNow();
    try { await forgeSave(["projects"], `Jetzt erstellen: ${p.name}`); } catch (err) { p.gen_req = old; throw err; }
    closeModal(); toast("Läuft. Claude schreibt das Video, in 1–2 Minuten liegt es im Review."); render(); forgeSoon();
  });
}

document.addEventListener("change", e => {   // Kurzbeschreibung des gewählten Looks unter dem Dropdown
  if (e.target.id !== "fLookSel") return;
  const d = $("#fLookDesc"); if (d) d.textContent = (FG.looks || []).find(l => l.id === e.target.value)?.desc || "";
});
