/* Autoforge (V1.10): Grundgerüst. Projects, Queue mit Freigabe, Script-Editor, Vorschau fertiger Videos,
   Daily Limit und API-Key-Status. Daten liegen im Repo unter forge/ (projects.json, queue.json, settings.json).
   Gerendert wird noch nichts: Videos und Skripte per KI kommen in den nächsten Paketen. */
"use strict";

const FG = {view: "dash", loaded: false, loading: false, projects: [], queue: [], settings: null, chat: {}, status: {}, secrets: null, filter: "all", deleted: new Set(), acc: {tt: {}, yt: {}, ig: {}}, wmLocal: {}};
const FORGE_FILES = {projects: "forge/projects.json", queue: "forge/queue.json", settings: "forge/settings.json", chat: "forge/chat.json", status: "forge/status.json"};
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
  {name: "ELEVENLABS_API_KEY", what: "Premium-Voiceover (optional, Kokoro ist kostenlos)", need: "optional"},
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
    const [p, q, s, c, st] = await Promise.all([forgeRead(FORGE_FILES.projects, []), forgeRead(FORGE_FILES.queue, []), forgeRead(FORGE_FILES.settings, null), forgeRead(FORGE_FILES.chat, {}), forgeRead(FORGE_FILES.status, {})]);
    FG.projects = Array.isArray(p) ? p : []; FG.queue = Array.isArray(q) ? q : [];
    FG.settings = {...FORGE_DEFAULT_SETTINGS, ...(s || {})}; FG.chat = c || {}; FG.status = st || {}; FG.loaded = true;
    forgeSecrets(); forgeAccounts();
  } catch (e) { FG.error = e.message || String(e); }
  FG.loading = false; if (FORGE) render();
}
async function forgeSecrets() {   // nur die Namen; GitHub gibt Werte nie heraus. Braucht Token-Recht "Secrets: read".
  try { FG.secrets = new Set(((await gh(`${R()}/actions/secrets?per_page=100`)).secrets || []).map(s => s.name)); }
  catch { FG.secrets = "unknown"; }
  if (FORGE && FG.view === "settings") render();
}
const fData = k => ({projects: FG.projects, queue: FG.queue, settings: FG.settings, chat: FG.chat})[k];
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
  } else if (k === "settings") FG.settings.spent = {...(remote.spent || {}), ...Object.fromEntries(Object.entries(FG.settings.spent || {}).filter(([d, v]) => v > ((remote.spent || {})[d] || 0)))};
}
async function forgeSave(keys, msg, extra = []) { for (const k of keys) await forgeMerge(k); await commit([...keys.map(fFile), ...extra], "Autoforge: " + msg); }

/* ---------- Ansichten ---------- */
function forgeView() {
  if (!FG.loaded && !FG.loading && !FG.error) forgeLoad();
  document.title = "Autoforge";
  const tab = (v, t, n) => `<button data-f="view" data-v="${v}" class="${FG.view === v ? "on" : ""}">${t}${n ? ` <em>${n}</em>` : ""}</button>`;
  const open = FG.queue.filter(q => q.status === "review").length;
  const head = `<div class="fhead"><div class="fnav">${tab("dash", "Dashboard")}${tab("projects", "Projects", FG.projects.length || "")}${tab("queue", "Queue", open || "")}${tab("settings", "Settings")}</div></div>`;
  if (FG.error) return head + `<div class="setup"><h1>Autoforge konnte nicht laden</h1><p class="lead">${esc(FG.error)}</p><button class="btn" data-f="reload">${icon("refresh")}Nochmal</button></div>`;
  if (!FG.loaded) return head + `<div class="grid" style="margin-top:24px">${"<div class='skel'></div>".repeat(3)}</div>`;
  setTimeout(fBell);
  return head + (FG.view === "projects" ? fProjectsView() : FG.view === "queue" ? fQueueView() : FG.view === "settings" ? fSettingsView() : fDashView());
}

function fLimitBar() {
  const lim = FG.settings.daily_limit, sp = fSpentToday(), pct = lim > 0 ? Math.min(100, sp / lim * 100) : 0;
  return `<div class="flimit"><div class="flimit-bar"><i style="width:${pct}%" class="${pct >= 90 ? "hot" : ""}"></i></div><span>${fMoney(sp)} von ${fMoney(lim)}</span></div>`;
}
function fDashView() {
  const active = FG.projects.filter(p => p.active !== false);
  const cnt = s => FG.queue.filter(q => q.status === s).length;
  const inQueue = FG.queue.filter(q => !["done", "rejected"].includes(q.status)).length;
  const done = FG.queue.filter(q => q.status === "done").sort((a, b) => (b.updated || "").localeCompare(a.updated || ""));
  return `
  <div class="hero"><div><h1>${greeting()}</h1><p>${active.length ? `${active.length} ${active.length === 1 ? "Project aktiv" : "Projects aktiv"}. In der Testphase geht nichts ohne dein Approve raus.` : "Noch kein Project. Leg unter Projects dein erstes an."}</p></div>
    <div class="spacer"></div><button class="btn" data-f="reload">${icon("refresh")}Aktualisieren</button></div>
  <div class="stats">
    <div class="stat feature"><div class="k">${icon("layers")}Aktive Projects</div><div class="v">${active.length}</div><div class="s">${FG.projects.length - active.length ? `${FG.projects.length - active.length} pausiert` : "alle aktiv"}</div></div>
    <div class="stat c-warn"><div class="k">${icon("inbox")}In der Queue</div><div class="v">${inQueue}</div><div class="s">${cnt("review")} warten auf Review</div></div>
    <div class="stat c-ok"><div class="k">${icon("play")}Fertige Videos</div><div class="v">${done.length}</div><div class="s">${cnt("approved")} approved, warten aufs Rendern</div></div>
    <div class="stat c-pink"><div class="k">${icon("spark")}Kosten heute</div><div class="v">${fMoney(fSpentToday())}</div><div class="s">${fLimitBar()}</div></div>
  </div>
  <div class="section-h"><h2>Fertige Videos</h2><span class="count">${done.length}</span></div>
  ${done.length ? `<div class="fvids">${done.slice(0, 12).map(fVidCard).join("")}</div>` : `<div class="panel empty">Noch keine fertigen Videos. Sobald Autoforge rendert, siehst du sie hier als Vorschau.</div>`}
  <div class="section-h"><h2>Wartet auf dich</h2><span class="count">${cnt("review")}</span><span class="spacer"></span><button class="btn sm ghost" data-f="view" data-v="queue">Zur Queue</button></div>
  <div class="panel">${FG.queue.filter(q => q.status === "review").slice(0, 5).map(fRow).join("") || `<div class="empty">Nichts zu prüfen.</div>`}</div>`;
}
function fVidCard(q) {
  const p = fProj(q.project);
  return `<button class="fvid" data-f="play" data-id="${esc(q.id)}">${q.video_url ? `<video src="${esc(q.video_url)}#t=0.5" muted preload="metadata" playsinline></video>` : `<div class="fvid-ph">${icon("play")}</div>`}
    <span class="fvid-play">${icon("play")}</span><span class="fvid-t"><b>${esc(q.title || "Ohne Titel")}</b><span>${esc(p?.name || "–")}</span></span></button>`;
}
function fRow(q) {
  const p = fProj(q.project), st = FSTAT[q.status] || FSTAT.idea;
  const acts = q.status === "review" ? `<button class="btn sm danger" data-f="reject" data-id="${esc(q.id)}">${icon("x")}Reject</button><button class="btn sm accent" data-f="approve" data-id="${esc(q.id)}">${icon("check")}Approve</button>`
    : q.status === "idea" || q.status === "script" ? `<button class="btn sm" data-f="script" data-id="${esc(q.id)}">${icon("layers")}Script</button>${q.status === "script" ? `<button class="btn sm accent" data-f="toreview" data-id="${esc(q.id)}">Zum Review</button>` : ""}`
    : q.status === "done" ? `<button class="btn sm" data-f="play" data-id="${esc(q.id)}">${icon("play")}Ansehen</button>`
    : q.status === "rejected" ? `<button class="btn sm ghost" data-f="revive" data-id="${esc(q.id)}">${icon("refresh")}Zurück zu Idea</button>` : "";
  return `<div class="frow"><span class="fdot" style="background:${esc(p?.color || "var(--accent)")}"></span>
    <div class="frow-t" data-f="script" data-id="${esc(q.id)}"><b>${esc(q.title || "Ohne Titel")}</b><span>${esc(p?.name || "Project gelöscht")} · ${p ? (p.mode === "ad" ? "Ad" : "Content") : ""}${q.hook ? " · " + esc(q.hook.slice(0, 70)) : ""}</span></div>
    ${q.auto ? `<span class="pill acc-c" title="Von Claude geschrieben">AUTO</span>` : ""}${fItemQuestion(q.id) ? `<span class="pill warn"><i></i>Rückfrage</span>` : ""}<span class="pill ${st.cls}">${st.label}</span>
    <button class="btn icon ghost fchat-i ${fItemQuestion(q.id) ? "hot" : ""}" data-f="chat" data-id="${esc(q.id)}" title="Chat mit Claude zu dieser Idea">${icon("chat")}${(FG.chat[q.id] || []).length ? `<em>${FG.chat[q.id].length}</em>` : ""}</button><div class="frow-a">${acts}</div></div>`;
}

function fProjectsView() {
  const card = p => {
    const n = FG.queue.filter(q => q.project === p.id && !["done", "rejected"].includes(q.status)).length;
    const acc = ["tt", "yt", "ig"].filter(k => p.accounts?.[k]).map(k => fAccChip(k, p.accounts[k]));
    const qs = fOpenQuestions(p.id);
    return `<div class="fproj ${p.active === false ? "off" : ""}" style="--pc:${esc(p.color || "#ff6a1a")}">
      <div class="fproj-h"><span class="fproj-ic">${icon(p.mode === "ad" ? "send" : "layers")}</span><div><b>${esc(p.name)}</b><span>${p.mode === "ad" ? "Ad mode · nur TikTok" : "Content mode"}${p.niche ? " · " + esc(p.niche) : ""}</span></div>
        ${p.auto !== false ? `<span class="pill acc-c" title="Claude schreibt Scripts automatisch">AUTO</span>` : ""}<span class="pill ${p.active === false ? "mute" : "ok"}"><i></i>${p.active === false ? "Pausiert" : "Aktiv"}</span></div>
      <div class="fproj-m"><span>${icon("clock")}${p.per_day || 0} Videos/Tag</span><span>${icon("spark")}${esc(p.style || "Style offen")}</span><span>${icon("inbox")}${n} in der Queue</span></div>
      <div class="fproj-acc">${acc.join("") || `<span class="hint">Noch keine Accounts verknüpft</span>`}<button class="btn sm ghost fadd" data-f="addacc" data-p="${esc(p.id)}">${icon("plus")}Account</button></div>
      ${p.watermark?.file ? `<div class="fproj-wm">${fWmImg(p)}<span>Wasserzeichen ${esc(FWPOS[p.watermark.pos] || "")}${p.watermark.claim !== false && fClaim(p) ? " · " + esc(fClaim(p)) : ""}</span></div>` : ""}
      <div class="fproj-f">${qs.length ? `<button class="btn sm fchat-b" data-f="chat" data-id="${esc(qs[0].id)}">${icon("chat")}${qs.length} ${qs.length === 1 ? "Rückfrage" : "Rückfragen"}</button>` : ""}<span class="spacer"></span><button class="btn sm" data-f="idea" data-p="${esc(p.id)}">${icon("plus")}Idea</button><button class="btn sm ghost" data-f="pedit" data-p="${esc(p.id)}">${icon("gear")}Bearbeiten</button></div></div>`;
  };
  return `<div class="hero"><div><h1>Projects</h1><p>Ein Project ist eine Marke: ein Thema, ein Style und die Accounts, auf die die Videos gehen.</p></div><div class="spacer"></div>
    <button class="btn accent" data-f="pedit">${icon("plus")}Neues Project</button></div>
    ${FG.projects.length ? `<div class="fprojs">${FG.projects.map(card).join("")}</div>` : `<div class="panel empty">Noch kein Project. Klick auf „Neues Project“.</div>`}`;
}
const U2 = k => /^S\d+$/.test(k) ? "T" + k.slice(1) : k;

function fQueueView() {
  const order = Object.keys(FSTAT), f = FG.filter;
  const list = FG.queue.filter(q => f === "all" ? q.status !== "rejected" : q.status === f)
    .sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || (b.updated || "").localeCompare(a.updated || ""));
  const chip = (k, t) => `<button data-f="filter" data-k="${k}" class="${f === k ? "on" : ""}">${t} <em>${k === "all" ? FG.queue.filter(q => q.status !== "rejected").length : FG.queue.filter(q => q.status === k).length}</em></button>`;
  return `<div class="hero"><div><h1>Queue</h1><p>Idea → Script → Review → Approved → Done. Nur was du approvest, wird später gerendert und gepostet.</p></div><div class="spacer"></div>
    <button class="btn accent" data-f="idea" ${FG.projects.length ? "" : "disabled title='Zuerst ein Project anlegen'"}>${icon("plus")}Neue Idea</button></div>
    <div class="seg fseg">${chip("all", "Alle")}${order.map(k => chip(k, FSTAT[k].label)).join("")}</div>
    <div class="panel" style="margin-top:14px">${list.map(fRow).join("") || `<div class="empty">${FG.projects.length ? "Hier ist gerade nichts." : "Leg zuerst ein Project an, dann kannst du Ideas sammeln."}</div>`}</div>`;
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
  </div>`;
}

/* ---------- Fenster ---------- */
const FCOLORS = ["#ff6a1a", "#ffb020", "#ff3d5a", "#12a39a", "#3d7bf0", "#9b51e0", "#2bb673", "#e2445c"];
function fProjectModal(id) {
  const p = id ? fProj(id) : {mode: "content", per_day: 3, active: true, auto: true, accounts: {}, color: FCOLORS[FG.projects.length % FCOLORS.length]};
  FG.wmEdit = {file: p.watermark?.file || "", pos: p.watermark?.pos || "tr", claim: p.watermark?.claim !== false, newFile: null, url: null};
  const opts = (pre, keyPre, sel) => `<option value="">–</option>` + Array.from({length: 10}, (_, i) => `<option value="${keyPre}${i + 1}" ${sel === keyPre + (i + 1) ? "selected" : ""}>${pre}${i + 1}</option>`).join("");
  $("#modal").innerHTML = `<div class="box wide"><div class="mh"><b>${id ? `„${esc(p.name)}“ bearbeiten` : "Neues Project"}</b><button class="btn icon ghost" data-a="mclose">${icon("x")}</button></div>
    <form class="mb form" id="fProjForm" data-id="${esc(id || "")}">
      <div class="row2"><div class="field"><label>Name</label><input class="input" name="name" required value="${esc(p.name || "")}" placeholder="z. B. AI Explained"></div>
        <div class="field"><label>Mode</label><div class="seg" id="fMode"><button type="button" data-m="content" class="${p.mode !== "ad" ? "on" : ""}">Content</button><button type="button" data-m="ad" class="${p.mode === "ad" ? "on" : ""}">Ad</button></div>
          <div class="hint">Content: Erklärvideos für TikTok, YouTube, Instagram. Ad: Produkt-Story, nur TikTok.</div></div></div>
      <div class="row2"><div class="field"><label>Thema / Nische</label><input class="input" name="niche" value="${esc(p.niche || "")}" placeholder="z. B. Tech & AI news"></div>
        <div class="field"><label>Style</label><input class="input" name="style" value="${esc(p.style || "")}" placeholder="z. B. Clean motion graphics, dark"></div></div>
      <div class="row2"><div class="field"><label>Videos pro Tag</label><input class="input" name="per_day" type="number" min="0" max="10" value="${esc(p.per_day ?? 3)}"></div>
        <div class="field"><label>Farbe</label><div class="fcolors">${FCOLORS.map(c => `<label><input type="radio" name="color" value="${c}" ${p.color === c ? "checked" : ""}><i style="background:${c}"></i></label>`).join("")}</div></div></div>
      <div class="field fad-only"><label>Produkt</label><input class="input" name="product" value="${esc(p.product || "")}" placeholder="z. B. Magnetic phone holder"><div class="hint">Wofür die Ad-Stories werben. Kann auch später rein.</div></div>
      <div class="field"><label>Verknüpfte Accounts <span class="hint">(geht auch später über „+ Account“)</span></label><div class="row3">
        <div><span class="hint">TikTok</span>${fPicker("tt", p.accounts?.tt)}</div>
        <div class="fad-hide"><span class="hint">YouTube</span>${fPicker("yt", p.accounts?.yt)}</div>
        <div class="fad-hide"><span class="hint">Instagram</span>${fPicker("ig", p.accounts?.ig)}</div></div></div>
      ${fWmEditor(p, id)}
      <label class="fcheck"><input type="checkbox" name="auto" ${p.auto !== false ? "checked" : ""}> <b>AUTO</b> <span class="hint" style="margin:0">Claude schreibt Scripts für neue Ideas selbst und fragt nur nach, wenn etwas unklar ist. Alles landet im Review.</span></label>
      <label class="fcheck"><input type="checkbox" name="active" ${p.active !== false ? "checked" : ""}> Aktiv</label>
      <div class="mf">${id ? `<button type="button" class="btn danger" data-f="pdel" data-p="${esc(id)}">${icon("trash")}Löschen</button>` : "<span></span>"}
        <div style="display:flex;gap:8px"><button type="button" class="btn" data-a="mclose">Abbrechen</button><button class="btn accent" type="submit">${icon("check")}Speichern</button></div></div>
    </form></div>`;
  $("#modal").classList.add("on"); fModeSync();
}
function fModeSync() { const ad = $("#fMode .on")?.dataset.m === "ad"; document.querySelectorAll("#fProjForm .fad-hide").forEach(x => x.style.display = ad ? "none" : ""); document.querySelectorAll("#fProjForm .fad-only").forEach(x => x.style.display = ad ? "" : "none"); fWmPreview(); }

function fIdeaModal(pid) {
  $("#modal").innerHTML = `<div class="box"><div class="mh"><b>Neue Idea</b><button class="btn icon ghost" data-a="mclose">${icon("x")}</button></div>
    <form class="mb form" id="fIdeaForm">
      <div class="field"><label>Project</label><select class="select" name="project">${FG.projects.map(p => `<option value="${esc(p.id)}" ${p.id === pid ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></div>
      <div class="field"><label>Titel / Idee</label><input class="input" name="title" required placeholder="z. B. How does ChatGPT actually work?"></div>
      <div class="hint">Bei Projects mit AUTO schreibt Claude danach das Script selbst und meldet sich nur, wenn etwas unklar ist.</div>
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
        ${q.status === "review" ? `<button type="button" class="btn danger" data-f="reject" data-id="${esc(id)}">${icon("x")}Reject</button><button class="btn accent" type="submit" name="go" value="approve">${icon("check")}Approve</button>` : ""}</div></div>
    </form></div>`;
  $("#modal").classList.add("on"); fVoLen();
}
const fSceneRow = (s, i, ro) => `<div class="fscene"><span class="fscene-n">${i + 1}</span><input class="input" name="sv" placeholder="Was man sieht" value="${esc(s.visual || "")}" ${ro ? "readonly" : ""}><input class="input" name="st" placeholder="Text im Bild" value="${esc(s.text || "")}" ${ro ? "readonly" : ""}>${ro ? "" : `<button type="button" class="btn icon ghost" data-f="delscene" title="Szene entfernen">${icon("x")}</button>`}</div>`;
function fVoLen() { const t = $("#fScriptForm [name=voiceover]")?.value || "", w = t.trim() ? t.trim().split(/\s+/).length : 0, el = $("#fVoLen"); if (el) el.textContent = w ? `${w} Wörter · etwa ${Math.round(w / 2.5)} Sekunden gesprochen` : ""; }

function fPlayModal(id) {
  const q = fItem(id); if (!q) return; const p = fProj(q.project);
  $("#modal").innerHTML = `<div class="box"><div class="mh"><b>${esc(q.title || "Video")}</b><button class="btn icon ghost" data-a="mclose">${icon("x")}</button></div>
    <div class="mb">${q.video_url ? `<video class="fplayer" src="${esc(q.video_url)}" controls autoplay playsinline></video>` : `<div class="fvid-ph big">${icon("play")}<span>Für dieses Video gibt es noch keine Datei.</span></div>`}
      <p class="hint" style="margin:10px 0 0">${esc(p?.name || "–")}${q.hook ? " · " + esc(q.hook) : ""}</p></div></div>`;
  $("#modal").classList.add("on");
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
async function fSetStatus(id, status, btn, msg) {
  const q = fItem(id); if (!q) return; const old = q.status;
  q.status = status; q.updated = fNow();
  const ok = await busy(btn, async () => { await forgeSave(["queue"], `${q.title} → ${status}`); return true; });
  if (!ok) { q.status = old; return; }
  if (msg) toast(msg); closeModal(); render();
}

document.addEventListener("click", e => {
  const el = e.target.closest("[data-f]"); if (!el || !FORGE) return;
  const f = el.dataset.f, id = el.dataset.id;
  if (f === "view") { FG.view = el.dataset.v; render(); window.scrollTo(0, 0); return; }
  if (f === "reload") { FG.loaded = false; FG.secrets = null; render(); return forgeLoad(); }
  if (f === "filter") { FG.filter = el.dataset.k; return render(); }
  if (f === "pedit") return fProjectModal(el.dataset.p);
  if (f === "idea") return fIdeaModal(el.dataset.p);
  if (f === "script") return fScriptModal(id);
  if (f === "play") return fPlayModal(id);
  if (f === "limit") return fLimitModal(1);
  if (f === "limitq") { const i = $("#fLimitForm [name=limit]"); if (i) i.value = el.dataset.v; document.querySelectorAll(".flimit-q .btn").forEach(b => b.classList.toggle("accent", b === el)); return; }
  if (f === "limitgo") return busy(el, async () => {
    const v = parseFloat(el.dataset.v), old = FG.settings.daily_limit; FG.settings.daily_limit = v;
    try { await forgeSave(["settings"], `Daily Limit ${old} → ${v} $`); } catch (err) { FG.settings.daily_limit = old; throw err; }
    closeModal(); toast(`Daily Limit ist jetzt ${fMoney(v)} pro Tag.`); render();
  });
  if (f === "approve") return fSetStatus(id, "approved", el, "Approved. Wird gerendert, sobald das Rendern eingebaut ist.");
  if (f === "reject") return fSetStatus(id, "rejected", el, "Rejected.");
  if (f === "toreview") return fSetStatus(id, "review", el, "Liegt jetzt im Review.");
  if (f === "revive") return fSetStatus(id, "idea", el, "Wieder bei den Ideas.");
  if (f === "addscene") { const box = $("#fScenes"); box.insertAdjacentHTML("beforeend", fSceneRow({}, box.children.length, false)); box.lastElementChild.querySelector("input").focus(); return; }
  if (f === "delscene") { const box = $("#fScenes"); if (box.children.length > 1) el.closest(".fscene").remove(); [...box.children].forEach((r, i) => r.querySelector(".fscene-n").textContent = i + 1); return; }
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
      const data = {name: String(fd.get("name")).trim(), mode, niche: String(fd.get("niche")).trim(), style: String(fd.get("style")).trim(),
        per_day: Math.max(0, Math.min(10, parseInt(fd.get("per_day"), 10) || 0)), color: fd.get("color") || FCOLORS[0], active: fd.get("active") === "on",
        accounts: mode === "ad" ? {tt: fPick("tt")} : {tt: fPick("tt"), yt: fPick("yt"), ig: fPick("ig")}, lang: "English",
        product: String(fd.get("product") || "").trim(), auto: fd.get("auto") === "on"};
      const pid = id || fid("p_"), W = FG.wmEdit, extra = [];
      if (W.newFile) { const ext = (W.newFile.name.match(/\.(png|jpe?g|webp|svg)$/i)?.[1] || "png").toLowerCase(); W.file = `forge/watermarks/${pid}.${ext}`; extra.push({path: W.file, b64: await readFile(W.newFile)}); FG.wmLocal[pid] = W.url; }
      if (!W.file && fProj(pid)?.watermark?.file) extra.push({path: fProj(pid).watermark.file, del: true});
      data.watermark = W.file ? {file: W.file, pos: W.pos, claim: W.claim} : null;
      if (id) Object.assign(fProj(id), data, {updated: fNow()}); else FG.projects.push({id: pid, ...data, created: fNow()});
      if (data.watermark) data.watermark.claim_text = fClaim(fProj(pid));
      await forgeSave(["projects"], `Project ${data.name} ${id ? "geändert" : "angelegt"}`, extra);
      toast(id ? "Gespeichert." : `„${data.name}“ angelegt.`); closeModal(); FG.view = "projects"; render();
    }
    if (form.id === "fIdeaForm") {
      FG.queue.push({id: fid("q_"), project: fd.get("project"), title: String(fd.get("title")).trim(), status: "idea", hook: "", scenes: [], voiceover: "", created: fNow(), updated: fNow()});
      await forgeSave(["queue"], `Idea „${fd.get("title")}“`); const au = fProj(fd.get("project"))?.auto !== false;
      toast(au ? "Idea gespeichert. Claude schreibt das Script, dauert etwa 1–2 Minuten." : "Idea gespeichert."); closeModal(); render(); if (au) forgeSoon();
    }
    if (form.id === "fScriptForm") {
      const q = fItem(form.dataset.id), go = btn?.value || "save";
      const sv = fd.getAll("sv"), stx = fd.getAll("st");
      Object.assign(q, {title: String(fd.get("title") ?? q.title).trim(), hook: String(fd.get("hook") ?? "").trim(), voiceover: String(fd.get("voiceover") ?? "").trim(),
        scenes: sv.map((v, i) => ({visual: v.trim(), text: (stx[i] || "").trim()})).filter(s => s.visual || s.text), updated: fNow()});
      if (q.status === "idea" && (q.hook || q.scenes.length || q.voiceover)) q.status = "script";
      if (go === "review") q.status = "review"; if (go === "approve") q.status = "approved";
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
const fAccChip = (pl, k) => `<span class="fachip" title="${FPL[pl].name}">${fAccLabel(pl, k)}</span>`;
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
      <div class="field"><span class="hint">TikTok</span>${fPicker("tt", p.accounts?.tt)}</div>
      ${p.mode === "ad" ? `<div class="hint">Ad mode geht nur auf TikTok.</div>` : `<div class="field"><span class="hint">YouTube</span>${fPicker("yt", p.accounts?.yt)}</div><div class="field"><span class="hint">Instagram</span>${fPicker("ig", p.accounts?.ig)}</div>`}
      <div class="mf"><span></span><div style="display:flex;gap:8px"><button type="button" class="btn" data-a="mclose">Abbrechen</button><button class="btn accent" type="submit">${icon("check")}Speichern</button></div></div>
    </form></div>`;
  $("#modal").classList.add("on");
}

/* Wasserzeichen: Logo per Drag & Drop, @-Name automatisch dazu, Position frei wählbar */
const FWPOS = {tl: "oben links", tc: "oben mittig", tr: "oben rechts", ml: "Mitte links", mc: "Mitte", mr: "Mitte rechts", bl: "unten links", bc: "unten mittig", br: "unten rechts"};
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
      <label class="fcheck"><input type="checkbox" id="fWmClaim" ${W.claim ? "checked" : ""}> @-Name automatisch dazu <span class="hint" id="fWmClaimTxt" style="margin:0"></span></label>
      <div><span class="hint">Position</span><div class="fwm-pos">${Object.keys(FWPOS).map(k => `<button type="button" data-f="wmpos" data-k="${k}" class="${W.pos === k ? "on" : ""}" title="${FWPOS[k]}"></button>`).join("")}</div></div>
    </div>
    <div class="fwm-prev" id="fWmPrev"></div></div></div>`;
}
function fWmPreview() {
  const box = $("#fWmPrev"); if (!box || !FG.wmEdit) return;
  const W = FG.wmEdit, id = $("#fProjForm")?.dataset.id, src = W.url || (W.file ? fWmSrc(id, W.file) : ""), claim = W.claim ? fClaimLive() : "";
  const c = $("#fProjForm input[name=color]:checked")?.value || "#ff6a1a";
  const t = $("#fWmClaimTxt"); if (t) t.textContent = claim ? `(${claim})` : "(noch kein Account verknüpft)";
  box.style.setProperty("--pc", c);
  box.innerHTML = `<div class="fwm-bg"></div>${src || claim ? `<div class="fwm-mark p-${W.pos}">${src ? `<img src="${esc(src)}" alt="">` : ""}${claim ? `<span>${esc(claim)}</span>` : ""}</div>` : `<div class="fwm-empty">Vorschau 9:16</div>`}`;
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
const fWaiting = id => { const c = FG.chat[id] || [], l = c[c.length - 1]; return !!(l && l.role === "user") || (fItem(id)?.status === "idea" && fProj(fItem(id)?.project)?.auto !== false && !fItemQuestion(id)); };
function fChatModal(id) {
  const q = fItem(id); if (!q) return; const p = fProj(q.project), msgs = FG.chat[id] || [];
  FG.chatOpen = id; localStorage.setItem("af.seen." + id, String(msgs.length));
  const bubble = m => `<div class="fmsg ${m.role === "user" ? "me" : "ai"}${m.question ? " q" : ""}"><div>${esc(m.text)}</div><span>${m.role === "user" ? "Du" : "Claude"} · ${esc(relTime(m.at))}</span></div>`;
  $("#modal").innerHTML = `<div class="box fchat"><div class="mh"><b>${icon("chat")} ${esc(q.title || "Idea")}</b><button class="btn icon ghost" data-a="mclose">${icon("x")}</button></div>
    <div class="mb"><div class="hint" style="margin:0 0 8px">${esc(p?.name || "–")}${p?.auto === false ? " · AUTO ist für dieses Project aus" : ""}</div>
      <div class="fmsgs" id="fMsgs">${msgs.map(bubble).join("") || `<div class="empty">Noch kein Gespräch. ${p?.auto !== false ? "Claude meldet sich hier, wenn etwas unklar ist." : ""} Du kannst auch selbst Korrekturen schreiben, z. B. „Hook kürzer“ oder „mehr Fakten“.</div>`}
        ${fWaiting(id) && p?.auto !== false ? `<div class="fmsg ai typing"><div><i></i><i></i><i></i></div><span>Claude arbeitet, dauert 1–2 Minuten</span></div>` : ""}</div>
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
  if (f === "wmpos") { FG.wmEdit.pos = el.dataset.k; document.querySelectorAll(".fwm-pos button").forEach(b => b.classList.toggle("on", b === el)); return fWmPreview(); }
  if (f === "wmdel") { const W = FG.wmEdit; W.file = ""; W.newFile = null; W.url = null; const host = $("#fWmDrop").closest(".field"); host.outerHTML = fWmEditor({}, $("#fProjForm").dataset.id); return fWmPreview(); }
});
document.addEventListener("visibilitychange", () => { if (!document.hidden) forgePoll(); });
setInterval(forgePoll, 60000); setTimeout(forgePoll, 2500);
