"use strict";
/* PC Pad — interfaccia. Tutto il traffico passa dal ponte Java `Pad` verso il server sul PC. */
const hasBridge = typeof Pad !== "undefined";
const pending = new Map(); let rid = 1;
window.__resp = (id, code, text) => { const p = pending.get(id); if (!p) return; pending.delete(id); let j = null; try { j = JSON.parse(text); } catch (e) {} p({ code, json: j }); };
function api(method, path, body) {
  return new Promise(res => {
    const id = rid++;
    const t = setTimeout(() => { if (pending.delete(id)) res({ code: 0, json: null }); }, 12000);
    pending.set(id, r => { clearTimeout(t); res(r); });
    if (hasBridge) Pad.request(id, method, path, body == null ? "" : JSON.stringify(body));
    else setTimeout(() => window.__resp(id, 0, ""), 50);
  });
}
const rootFs = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 26;
const buzz = ms => { if (hasBridge && S.haptic) Pad.haptic(ms); };

/* ---------- stato e impostazioni */
const S = {
  page: localStorage.page || "media", online: false, state: null, haptic: localStorage.haptic !== "0",
  natural: localStorage.natural !== "0", speed: parseFloat(localStorage.speed || "1.0"), apps: null, pads: null, edit: false,
};
const $ = (s, r = document) => r.querySelector(s);
function h(tag, a, ...kids) {
  const e = document.createElement(tag);
  for (const k in (a || {})) {
    if (k === "class") e.className = a[k]; else if (k === "text") e.textContent = a[k];
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), a[k]); else if (a[k] !== false && a[k] != null) e.setAttribute(k, a[k]);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
}

/* ---------- display LCD in alto */
let msgTimer = 0, msgActive = false;
function say(text, err) {
  const m = $("#msg"); m.textContent = text; m.className = "msg" + (err ? " err" : ""); msgActive = true;
  clearTimeout(msgTimer); msgTimer = setTimeout(() => { msgActive = false; m.textContent = contextLine(); m.className = "msg"; }, 2800);
}
function contextLine() { const via = hasBridge && Pad.via && Pad.via() === "Wi-Fi" ? "Wi-Fi · " : ""; return S.online ? via + (S.state && S.state.active_window ? "In primo piano: " + S.state.active_window : "Pronto") : "PC non raggiunto"; }
function drawLcd() {
  const st = S.state || {};
  const m = (k, v, hot) => h("span", { class: "meter" + (hot ? " hot" : "") }, k + " ", h("b", { text: v == null ? "--" : v + (k === "T" ? "°" : "%") }));
  const box = $("#meters"); box.replaceChildren(m("CPU", st.cpu, st.cpu > 85), m("RAM", st.ram, st.ram > 90), m("T", st.temp, st.temp > 85));
  $("#led").className = S.online ? "on" : "";
  if (!msgActive) $("#msg").textContent = contextLine();
  $("#off").classList.toggle("on", !S.online && S.started);
}
setInterval(() => { const d = new Date(); $("#clock").textContent = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); }, 1000);

/* ---------- azioni */
async function act(action, label, quiet) {
  const r = await api("POST", "/api/do", action);
  if (r.code === 200) { if (!quiet) say("✓ " + (label || "Fatto")); S.online = true; return r.json; }
  if (r.code === 0) { S.online = false; drawLcd(); say("PC non raggiunto", true); return null; }
  say((r.json && r.json.error) || "Errore " + r.code, true); return null;
}
const key = (combo, label, quiet) => act({ type: "key", combo }, label, quiet);

/* ---------- componente pad */
function pad(o) {
  const b = h("button", { class: "pad" + (o.color ? " c-" + o.color : "") + (o.cls ? " " + o.cls : "") + (o.led === undefined ? " noled" : "") + (o.led ? " lit" : "") },
    o.icon ? h("span", { class: "ic", text: o.icon }) : null, o.label ? h("span", { class: "lb", text: o.label }) : null, o.sub ? h("span", { class: "sub", text: o.sub }) : null);
  let t0 = 0, hold = 0, rep = 0, held = false, moved = false, sx = 0, sy = 0;
  const up = () => { b.classList.remove("down"); clearTimeout(hold); clearInterval(rep); };
  b.addEventListener("pointerdown", e => {
    b.setPointerCapture(e.pointerId); b.classList.add("down"); buzz(12); held = false; moved = false; sx = e.clientX; sy = e.clientY; t0 = Date.now();
    if (o.repeat) { o.onTap(); rep = setInterval(o.onTap, 140); }
    if (o.onHold) hold = setTimeout(() => { held = true; buzz(30); o.onHold(); }, 650);
  });
  b.addEventListener("pointermove", e => { if (Math.abs(e.clientX - sx) + Math.abs(e.clientY - sy) > 18) { moved = true; up(); } });
  b.addEventListener("pointerup", () => { const was = b.classList.contains("down"); up(); if (was && !held && !moved && !o.repeat && o.onTap) o.onTap(); });
  b.addEventListener("pointercancel", up);
  b.addEventListener("touchend", e => e.cancelable && e.preventDefault(), { passive: false });  /* niente clic fantasma sugli elementi che compaiono sotto il dito */
  if (o.keepFocus) { b.addEventListener("touchstart", e => e.preventDefault(), { passive: false }); b.addEventListener("mousedown", e => e.preventDefault()); }
  b.update = (p) => { if (p.led !== undefined) b.classList.toggle("lit", !!p.led); if (p.sub !== undefined && b.querySelector(".sub")) b.querySelector(".sub").textContent = p.sub; };
  return b;
}
const keyPad = (label, icon, combo, extra) => pad(Object.assign({ label, icon, onTap: () => key(combo, label) }, extra || {}));

/* ---------- modali */
function dialog(content, onClose) {
  const v = $("#veil"); v.replaceChildren(h("div", { class: "dlg" }, content)); v.classList.add("on"); S.closeDlg = () => { v.classList.remove("on"); v.replaceChildren(); S.closeDlg = null; onClose && onClose(); };
}
function confirmDlg(title, text, okLabel, danger, ok) {
  dialog([h("h2", { text: title }), h("p", { text }), h("div", { class: "btns" },
    h("button", { class: "btn", text: "Annulla", onclick: () => S.closeDlg() }),
    h("button", { class: "btn " + (danger ? "dan" : "pri"), text: okLabel, onclick: () => { S.closeDlg(); ok(); } }))]);
}
window.__back = () => { if (S.closeDlg) { S.closeDlg(); return true; } if (S.page !== "media") { go("media"); return true; } return false; };
window.__visible = v => { S.visible = v; if (v) poll(); };

/* ---------- navigazione */
const MODES = [["media", "🎚️", "Multimedia"], ["touch", "🖱️", "Touchpad"], ["keys", "⌘", "Scorciatoie"], ["apps", "🚀", "App"], ["term", "💻", "Terminale"], ["wins", "🪟", "Finestre"], ["mine", "⭐", "Il mio pad"], ["sys", "⚙️", "Sistema"]];
function buildShell() {
  const rail = $("#rail");
  rail.append(h("div", { class: "logo" }, h("i", { id: "led" }), "PC Pad"));
  for (const [id, ic, nm] of MODES) rail.append(h("button", { class: "mode", "data-id": id, onclick: () => { buzz(10); go(id); } }, h("span", { class: "ic", text: ic }), nm));
}
function go(id) {
  if (S.cleanup) { S.cleanup(); S.cleanup = null; }
  S.page = id; localStorage.page = id;
  document.querySelectorAll(".mode").forEach(m => m.classList.toggle("sel", m.dataset.id === id));
  $("#title").textContent = MODES.find(m => m[0] === id)[2];
  const st = $("#page"); st.replaceChildren(); PAGES[id](st);
}

/* ---------- pagina: multimedia */
function pageMedia(root) {
  const fader = h("div", { class: "fader" }), track = h("div", { class: "track" }, h("div", { class: "fill" }), h("div", { class: "ticks" }), h("div", { class: "cap" }));
  const num = h("div", { class: "num", text: "--" }); fader.append(track, num);
  let vol = S.state && S.state.volume != null ? S.state.volume : 0, dragging = false, last = 0, tmr = 0;
  const draw = () => { track.querySelector(".fill").style.height = vol + "%"; track.querySelector(".cap").style.bottom = `calc(${vol}% * 1)`; num.textContent = vol; fader.classList.toggle("muted", !!(S.state && S.state.muted)); };
  const fromY = e => { const r = track.getBoundingClientRect(); return Math.max(0, Math.min(100, Math.round(100 * (r.bottom - e.clientY) / r.height))); };
  const send = () => { last = Date.now(); act({ type: "volume", op: "set", value: vol }, null, true); };
  track.addEventListener("pointerdown", e => { track.setPointerCapture(e.pointerId); dragging = true; buzz(10); vol = fromY(e); draw(); send(); });
  track.addEventListener("pointermove", e => { if (!dragging) return; vol = fromY(e); draw(); if (Date.now() - last > 90) send(); else { clearTimeout(tmr); tmr = setTimeout(send, 100); } });
  const end = () => { if (dragging) { dragging = false; clearTimeout(tmr); send(); } };
  track.addEventListener("pointerup", end); track.addEventListener("pointercancel", end);

  const now = h("div", { class: "panel", style: "flex:1;display:flex;flex-direction:column;justify-content:center;gap:.4rem;min-height:11rem" });
  const mute = pad({ icon: "🔇", label: "Muto", led: false, onTap: async () => { const r = await act({ type: "volume", op: "mute" }, "Muto"); if (r) { if (S.state) S.state.muted = r.muted; mute.update({ led: r.muted }); draw(); } } });
  const mic = pad({ icon: "🎙️", label: "Microfono muto", led: false, onTap: async () => { const r = await act({ type: "volume", op: "mic_mute" }, "Microfono"); if (r) mic.update({ led: r.mic_muted }); } });
  const trans = pad({ icon: "⏯", label: "Play / Pausa", color: "orange", onTap: () => act({ type: "media", op: "play_pause" }, "Play / Pausa") });
  root.append(
    h("div", { class: "col", style: "width:10rem" }, fader),
    h("div", { class: "col grow" }, now,
      h("div", { class: "grid", style: "grid-template-columns:repeat(4,1fr)" },
        pad({ icon: "⏮", label: "Indietro", onTap: () => act({ type: "media", op: "prev" }, "Indietro") }), trans,
        pad({ icon: "⏭", label: "Avanti", onTap: () => act({ type: "media", op: "next" }, "Avanti") }),
        pad({ icon: "⏹", label: "Stop", onTap: () => act({ type: "media", op: "stop" }, "Stop") })),
      h("div", { class: "grid", style: "grid-template-columns:repeat(4,1fr)" }, mute, mic,
        pad({ icon: "🔉", label: "Volume −", repeat: true, onTap: () => step(-4) }), pad({ icon: "🔊", label: "Volume +", repeat: true, onTap: () => step(4) }))));
  async function step(d) { const r = await act({ type: "volume", op: "step", delta: d }, null, true); if (r && r.volume != null) { vol = r.volume; if (S.state) S.state.volume = vol; draw(); } }
  S.refresh = () => {
    const st = S.state; if (!st) return;
    if (!dragging && st.volume != null) vol = st.volume; draw();
    mute.update({ led: st.muted }); mic.update({ led: st.mic_muted });
    const m = st.media;
    now.replaceChildren(m ? h("div", { class: "k", text: (m.status === "Playing" ? "In riproduzione" : m.status === "Paused" ? "In pausa" : m.status) + " · " + m.player }) : h("div", { class: "k", text: "Nessun lettore attivo" }),
      h("div", { class: "v", style: "font-size:2.4rem", text: m ? (m.title || "Senza titolo") : "Apri un lettore sul PC" }),
      m && m.artist ? h("div", { class: "v", style: "font-size:1.5rem;color:var(--lcd-ink);font-weight:500", text: m.artist }) : h("div", { class: "k", text: "I tasti funzionano con qualsiasi lettore" }));
  };
  draw(); S.refresh(); S.cleanup = () => { S.refresh = null; };
}

/* ---------- pagina: touchpad e tastiera */
function pageTouch(root) {
  const tp = h("div", { id: "tp" }, h("div", { class: "hint" }, h("div", {}, "Un dito muove il puntatore", h("br"), "Tocca per fare clic · tocca due volte e trascina per trascinare", h("br"), "Due dita scorrono · tocco con due dita = clic destro")));
  const strip = h("div", { id: "strip" }, h("span", { text: "▲" }), h("span", { text: "▼" }));
  /* invio eventi con una sola richiesta in volo; i movimenti si sommano */
  let accX = 0, accY = 0, accS = 0, queue = [], busy = false;
  async function flush() {
    if (busy) return; const evs = queue.splice(0, 30);
    if (accX || accY) { evs.unshift({ k: "rel", dx: Math.max(-2000, Math.min(2000, accX)), dy: Math.max(-2000, Math.min(2000, accY)) }); accX = accY = 0; }
    if (accS) { evs.push({ k: "scroll", dy: Math.max(-50, Math.min(50, accS)), dx: 0 }); accS = 0; }
    if (!evs.length) return; busy = true;
    const r = await api("POST", "/api/input", { events: evs.slice(0, 40) }); busy = false;
    if (r.code === 0) { S.online = false; drawLcd(); } else if (!S.online) { S.online = true; drawLcd(); }
    if (accX || accY || accS || queue.length) flush();
  }
  const ev = e => { queue.push(e); flush(); };
  const sub = { x: 0, y: 0 }; const ptrs = new Map(); let tapT = 0, dragMode = false, lastTapEnd = 0, longTimer = 0, moveTotal = 0, twoMoved = 0, twoStart = 0, scrollRest = 0, maxPtrs = 0;
  const gain = d => { const s = Math.abs(d); return d * S.speed * (1 + Math.min(s / 12, 1.6)); };
  tp.addEventListener("pointerdown", e => {
    tp.setPointerCapture(e.pointerId); tp.classList.add("used"); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 1) {
      tapT = Date.now(); moveTotal = 0; maxPtrs = 1; twoMoved = 0;
      if (Date.now() - lastTapEnd < 320) { dragMode = true; ev({ k: "down", b: 1 }); buzz(15); }
      longTimer = setTimeout(() => { if (ptrs.size === 1 && moveTotal < 10 && !dragMode) { ev({ k: "click", b: 3 }); buzz(35); tapT = 0; } }, 650);
    } else { clearTimeout(longTimer); maxPtrs = Math.max(maxPtrs, ptrs.size); twoStart = Date.now(); twoMoved = 0; }
  });
  tp.addEventListener("pointermove", e => {
    const p = ptrs.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    const fs = rootFs();  /* tutto in rem: indipendente dalla densità dello schermo */
    if (ptrs.size === 1) { moveTotal += Math.abs(dx) + Math.abs(dy); sub.x += gain(dx / fs * 18); sub.y += gain(dy / fs * 18); const ix = Math.trunc(sub.x), iy = Math.trunc(sub.y); sub.x -= ix; sub.y -= iy; accX += ix; accY += iy; flush(); }
    else if (ptrs.size >= 2) { twoMoved += Math.abs(dx) + Math.abs(dy); scrollRest += (S.natural ? -dy : dy) / fs / 1.1; const n = Math.trunc(scrollRest); if (n) { scrollRest -= n; accS += n; flush(); } }
  });
  const upH = e => {
    if (!ptrs.has(e.pointerId)) return; ptrs.delete(e.pointerId); clearTimeout(longTimer);
    if (dragMode && ptrs.size === 0) { ev({ k: "up", b: 1 }); dragMode = false; lastTapEnd = 0; return; }
    if (maxPtrs >= 2 && ptrs.size === 0) { if (twoMoved < 14 && Date.now() - twoStart < 400) { ev({ k: "click", b: 3 }); buzz(25); } maxPtrs = 0; return; }
    if (ptrs.size === 0 && maxPtrs === 1 && tapT && moveTotal < 10 && Date.now() - tapT < 280) { ev({ k: "click", b: 1 }); lastTapEnd = Date.now(); buzz(10); }
    else if (ptrs.size === 0) lastTapEnd = 0;
  };
  tp.addEventListener("pointerup", upH); tp.addEventListener("pointercancel", upH);
  /* barra di scorrimento */
  let sy = null, srest = 0;
  strip.addEventListener("pointerdown", e => { strip.setPointerCapture(e.pointerId); sy = e.clientY; srest = 0; buzz(8); });
  strip.addEventListener("pointermove", e => { if (sy == null) return; srest += (e.clientY - sy) / rootFs() / 0.9 * (S.natural ? -1 : 1); sy = e.clientY; const n = Math.trunc(srest); if (n) { srest -= n; accS += n; flush(); } });
  strip.addEventListener("pointerup", () => sy = null); strip.addEventListener("pointercancel", () => sy = null);
  /* tasti mouse */
  const mbtn = (label, b) => { const p = pad({ label, cls: "sm" }); p.addEventListener("pointerdown", () => ev({ k: "down", b })); const r = () => { if (p.classList.contains("down") || true) ev({ k: "up", b }); }; p.addEventListener("pointerup", r); p.addEventListener("pointercancel", r); return p; };
  const mods = { ctrl: false, alt: false, shift: false, super: false }, modPads = {};
  const mod = (id, label) => { const p = pad({ label, keepFocus: true, cls: "flat", led: false, onTap: () => { mods[id] = !mods[id]; p.update({ led: mods[id] }); p.classList.toggle("flat", !mods[id]); } }); modPads[id] = p; return p; };
  const send = combo => { const m = Object.keys(mods).filter(k => mods[k]); const c = m.concat(combo).join("+"); for (const k in mods) { mods[k] = false; modPads[k].update({ led: false }); modPads[k].classList.add("flat"); } return key(c, c); };
  const kin = h("input", { id: "kin", type: "text", autocomplete: "off", autocapitalize: "off", autocorrect: "off", spellcheck: "false", placeholder: "Scrivi qui: va dritto sul PC" });
  const SENT = "​​​​"; kin.value = SENT;
  const reset = () => { kin.value = SENT; try { kin.setSelectionRange(SENT.length, SENT.length); } catch (e) {} };
  let comp = false;
  const commit = () => {
    const v = kin.value; if (v.length < SENT.length) { const n = SENT.length - v.length; for (let i = 0; i < n; i++) key("BackSpace", null, true); reset(); return; }
    const txt = v.replace(/​/g, ""); reset(); if (!txt) return;
    if (Object.values(mods).some(Boolean) && txt.length === 1 && /[A-Za-z0-9]/.test(txt)) send(txt.toLowerCase());
    else act({ type: "type", text: txt.replace(/[\u0000-\u0009\u000b-\u001f]/g, "") }, null, true);
  };
  kin.addEventListener("input", () => { if (!comp) commit(); });
  kin.addEventListener("compositionstart", () => comp = true);
  kin.addEventListener("compositionend", () => { comp = false; setTimeout(commit, 0); });
  kin.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); key("Return", "Invio", true); } });
  kin.addEventListener("focus", () => reset());
  const k2 = (label, combo, icon) => pad({ label, icon, cls: "sm", keepFocus: true, onTap: () => send(combo) });
  const kbd = h("div", { id: "kbd" },
    h("div", { class: "row" }, kin, k2("⌫", "BackSpace"), k2("Invio", "Return"), k2("Esc", "Escape"), k2("Tab", "Tab")),
    h("div", { class: "row" }, mod("ctrl", "Ctrl"), mod("alt", "Alt"), mod("shift", "Shift"), mod("super", "Super"), k2("←", "Left"), k2("↑", "Up"), k2("↓", "Down"), k2("→", "Right"), k2("Canc", "Delete"), k2("Home", "Home"), k2("Fine", "End")));
  kbd.style.display = "none";
  const kb = pad({ icon: "⌨️", label: "Tastiera", cls: "sm", led: false, onTap: () => { const on = kbd.style.display === "none"; kbd.style.display = on ? "" : "none"; kb.update({ led: on }); if (on) setTimeout(() => kin.focus(), 50); else kin.blur(); } });
  root.append(h("div", { class: "col grow" }, h("div", { class: "page", style: "gap:1rem" }, tp, strip), kbd),
    h("div", { class: "col", style: "width:11rem" }, mbtn("Clic sinistro", 1), mbtn("Clic centrale", 2), mbtn("Clic destro", 3), kb));
  S.cleanup = () => { };
}

/* ---------- pagina: scorciatoie */
const SHORTCUTS = [
  ["Modifica", [["Copia", "📋", "ctrl+c"], ["Incolla", "📌", "ctrl+v"], ["Taglia", "✂️", "ctrl+x"], ["Annulla", "↩️", "ctrl+z"], ["Ripeti", "↪️", "ctrl+shift+z"], ["Seleziona tutto", "🔲", "ctrl+a"]]],
  ["Documento e pagina", [["Salva", "💾", "ctrl+s"], ["Trova", "🔍", "ctrl+f"], ["Stampa", "🖨️", "ctrl+p"], ["Aggiorna", "🔄", "F5"], ["Schermo intero", "⛶", "F11"], ["Zoom +", "➕", "ctrl+plus"], ["Zoom −", "➖", "ctrl+minus"], ["Zoom 100%", "🔎", "ctrl+0"]]],
  ["Browser", [["Nuova scheda", "🆕", "ctrl+t"], ["Chiudi scheda", "❎", "ctrl+w"], ["Riapri scheda", "♻️", "ctrl+shift+t"], ["Scheda dopo", "⏭", "ctrl+Page_Down"], ["Scheda prima", "⏮", "ctrl+Page_Up"], ["Barra indirizzi", "🌐", "ctrl+l"], ["Indietro", "◀️", "alt+Left"], ["Avanti", "▶️", "alt+Right"]]],
  ["Finestre e desktop", [["Cambia finestra", "🔁", "alt+Tab"], ["Chiudi finestra", "✖️", "alt+F4"], ["Desktop successivo", "➡️", "ctrl+alt+Right"], ["Desktop precedente", "⬅️", "ctrl+alt+Left"], ["Menu applicazioni", "☰", "super"], ["Stampa schermo", "📸", "Print"]]],
  ["Testo", [["Inizio riga", "⇤", "Home"], ["Fine riga", "⇥", "End"], ["Parola prima", "⏪", "ctrl+Left"], ["Parola dopo", "⏩", "ctrl+Right"], ["Cancella", "⌫", "BackSpace"], ["Invio", "↵", "Return"], ["Esc", "⎋", "Escape"], ["Tab", "⭾", "Tab"]]],
];
function pageKeys(root) {
  const sc = h("div", { class: "scroll grow" });
  for (const [t, items] of SHORTCUTS) sc.append(h("div", { class: "sec", text: t }), h("div", { class: "grid", style: "grid-template-columns:repeat(auto-fill,minmax(11.5rem,1fr))" }, items.map(([l, i, c]) => keyPad(l, i, c))));
  root.append(sc);
}

/* ---------- pagina: app */
async function pageApps(root) {
  const q = h("input", { type: "text", placeholder: "Cerca un'app installata sul PC", autocomplete: "off", spellcheck: "false" });
  let grp = "app";
  const GROUPS = [["app", "App"], ["settings", "Impostazioni"], ["kali", "Strumenti Kali"]];
  const seg = h("div", { class: "seg" }, GROUPS.map(([g, n]) => h("button", { class: g === grp ? "on" : "", text: n, onclick: ev => { grp = g; seg.querySelectorAll("button").forEach(b => b.classList.toggle("on", b === ev.currentTarget)); draw(); } })));
  const list = h("div", { class: "grid scroll", style: "grid-template-columns:repeat(auto-fill,minmax(14rem,1fr));flex:1;align-content:start" });
  root.append(h("div", { class: "col grow" }, h("div", { class: "search" }, q, seg), list));
  const FAV = ["firefox-esr", "firefox", "chromium", "thunar", "qterminal", "code", "mate-calc", "xfce4-terminal", "vlc"];
  const draw = () => {
    const f = q.value.trim().toLowerCase(); let a = S.apps || [];
    if (f) a = a.filter(x => x.name.toLowerCase().includes(f) || x.id.toLowerCase().includes(f));
    else { const g = a.filter(x => x.grp === grp); a = grp === "app" ? g.filter(x => FAV.includes(x.id)).sort((x, y) => FAV.indexOf(x.id) - FAV.indexOf(y.id)).concat(g.filter(x => !FAV.includes(x.id))) : g; }
    if (!a.length) { list.replaceChildren(h("div", { class: "empty", text: S.apps ? "Nessuna app trovata" : "Carico l'elenco delle app…" })); return; }
    list.replaceChildren(...a.slice(0, 200).map(x => { const p = pad({ cls: "wide sm", label: x.name, onTap: () => act({ type: "launch", id: x.id }, "Avvio " + x.name) }); p.prepend(h("span", { class: "chip", text: x.name[0].toUpperCase() })); return p; }));
  };
  q.addEventListener("input", draw); draw();
  if (!S.apps) { const r = await api("GET", "/api/apps"); if (r.code === 200) { S.apps = r.json.apps; if (S.page === "apps") draw(); } }
}

/* ---------- pagina: terminale e CLI */
function pageTerm(root) {
  const grid = h("div", { class: "grid scroll", style: "grid-template-columns:repeat(auto-fill,minmax(11.5rem,1fr));flex:1;align-content:start" }, h("div", { class: "empty", text: "Cerco le CLI sul PC…" }));
  const k = (label, combo) => pad({ label, cls: "sm", onTap: () => key(combo, label) });
  root.append(h("div", { class: "col grow" }, h("div", { class: "sec", text: "Apri sul PC" }), grid),
    h("div", { class: "col", style: "width:17rem" }, h("div", { class: "sec", text: "Tasti per il terminale" }),
      h("div", { class: "grid", style: "grid-template-columns:1fr 1fr" },
        k("↑", "Up"), k("↓", "Down"), k("Invio", "Return"), k("Esc", "Escape"), k("1", "1"), k("2", "2"), k("3", "3"), k("Tab", "Tab"),
        k("Maiusc+Tab", "shift+Tab"), k("Ctrl+C", "ctrl+c"), k("Incolla", "ctrl+shift+v"), k("Copia", "ctrl+shift+c")),
      pad({ icon: "⌨️", label: "Scrivi (touchpad)", cls: "sm wide", onTap: () => go("touch") })));
  let alive = true;
  async function load() {
    const r = await api("GET", "/api/cli"); if (!alive) return;
    if (r.code !== 200) { setTimeout(() => alive && load(), 2000); return; }
    grid.replaceChildren(...r.json.cli.map(c => pad({ icon: c.icon, label: c.name, onTap: () => act({ type: "cli", id: c.id }, "Apro " + c.name) })));
  }
  load(); S.cleanup = () => { alive = false; };
}

/* ---------- pagina: finestre */
function pageWins(root) {
  const wl = h("div", { class: "wlist scroll grow" }), ws = h("div", { class: "grid", style: "grid-template-columns:repeat(4,1fr)" });
  root.append(h("div", { class: "col grow" }, h("div", { class: "sec", text: "Finestre aperte (tocca per portarla in primo piano)" }), wl),
    h("div", { class: "col", style: "width:26rem" },
      h("div", { class: "sec", text: "Finestra attiva" }),
      h("div", { class: "grid", style: "grid-template-columns:1fr 1fr" },
        pad({ icon: "⬜", label: "Ingrandisci", cls: "sm", onTap: () => act({ type: "window", op: "maximize" }, "Ingrandisci") }),
        pad({ icon: "➖", label: "Riduci", cls: "sm", onTap: () => act({ type: "window", op: "minimize" }, "Riduci") }),
        pad({ icon: "🔁", label: "Cambia", cls: "sm", onTap: () => act({ type: "window", op: "next" }, "Cambia finestra") }),
        pad({ icon: "✖️", label: "Chiudi", cls: "sm", color: "red", onTap: () => act({ type: "window", op: "close" }, "Chiudi") })),
      pad({ icon: "🖥️", label: "Mostra / nascondi desktop", cls: "sm wide", onTap: () => act({ type: "window", op: "show_desktop" }, "Desktop") }),
      h("div", { class: "sec", text: "Desktop virtuali" }), ws));
  let alive = true;
  async function load() {
    const r = await api("GET", "/api/windows"); if (!alive || r.code !== 200) return;
    const act0 = S.state ? S.state.active_window : "";
    wl.replaceChildren(...(r.json.windows.length ? r.json.windows.map(w => h("div", { class: "win" + (w.title && w.title === act0 ? " act" : "") },
      h("div", { class: "t", text: w.title || "(senza titolo)", onclick: () => { buzz(10); act({ type: "window", op: "activate", id: w.id }, "In primo piano"); } }),
      h("span", { class: "d", text: "D" + (w.desk + 1) }),
      h("button", { class: "x", text: "✕", onclick: () => confirmDlg("Chiudere la finestra?", w.title || "Finestra senza titolo", "Chiudi", true, async () => { await act({ type: "window", op: "close_id", id: w.id }, "Finestra chiusa"); load(); }) }))) : [h("div", { class: "empty", text: "Nessuna finestra aperta" })]));
  }
  S.refresh = () => { ws.replaceChildren(...((S.state && S.state.workspaces) || []).map(d => pad({ label: String(d.n + 1), cls: "sm", led: d.active, onTap: async () => { await act({ type: "window", op: "workspace", n: d.n }, "Desktop " + (d.n + 1)); poll(); } }))); };
  load(); S.refresh(); const iv = setInterval(load, 2500); S.cleanup = () => { alive = false; clearInterval(iv); S.refresh = null; };
}

/* ---------- pagina: il mio pad (pulsanti personalizzabili) */
const EMOJI = "⭐🔥🎵🎬🎮📺💡🔔📁📄🧮🧰🔧🌐📧💬📷🖼️🔒🔑🏠☕🎧🔊🔇⏰📅🚀💻🖥️⌨️🖱️🧲🎯✅❌➕📝📌📋🔍🧪🧠".match(/\p{Extended_Pictographic}(?:️)?/gu);
const COLORS = ["ink", "orange", "blue", "green", "red", "violet"], COLOR_HEX = { ink: "#33332f", orange: "#ff5b14", blue: "#2b5fff", green: "#1f9d55", red: "#d92d20", violet: "#7a4fd6" };
const NAMED = ["Return", "Escape", "Tab", "BackSpace", "Delete", "Up", "Down", "Left", "Right", "Home", "End", "Page_Up", "Page_Down", "space", "Print", "F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12"];
const MEDIA = [["play_pause", "Play / Pausa"], ["next", "Traccia successiva"], ["prev", "Traccia precedente"], ["stop", "Stop"]];
async function savePads() { const r = await api("PUT", "/api/layout", { pads: S.pads }); if (r.code === 200) say("✓ Salvato"); else say((r.json && r.json.error) || "Salvataggio non riuscito", true); return r.code === 200; }
function describe(a) { return a.type === "key" ? a.combo : ({ type: "Scrive testo", launch: "Apre un'app", cli: "Apre una CLI", url: "Apre un sito", media: "Multimedia" })[a.type] || ""; }
async function pageMine(root) {
  const grid = h("div", { class: "grid scroll", style: "grid-template-columns:repeat(auto-fill,minmax(12.5rem,1fr));flex:1;align-content:start" });
  const editBtn = h("button", { class: "btn", text: "Modifica pulsanti", onclick: () => { S.edit = !S.edit; editBtn.textContent = S.edit ? "Fine modifica" : "Modifica pulsanti"; editBtn.className = "btn" + (S.edit ? " pri" : ""); draw(); } });
  root.append(h("div", { class: "col grow" }, h("div", { class: "search", style: "justify-content:space-between" }, h("div", { class: "sec", style: "margin:0;flex:1", text: "I tuoi pulsanti: tocca per usarli" }), editBtn), grid));
  const draw = () => {
    if (!S.pads) { grid.replaceChildren(h("div", { class: "empty", text: "Carico i tuoi pulsanti…" })); return; }
    const tiles = S.pads.map(p => { const b = pad({ icon: p.icon, label: p.label, sub: S.edit ? "tocca per modificare" : describe(p.action), color: p.color === "ink" ? "" : p.color, cls: S.edit ? "" : "", onTap: () => S.edit ? editor(p) : act(p.action, p.label), onHold: S.edit ? null : () => editor(p) }); if (p.color === "ink") b.classList.add("c-ink"); return b; });
    tiles.push(pad({ icon: "＋", label: "Aggiungi", cls: "flat", onTap: () => editor(null) }));
    grid.replaceChildren(...tiles);
  };
  function editor(p) {
    const isNew = !p; const d = p ? JSON.parse(JSON.stringify(p)) : { id: "p" + Date.now().toString(36), label: "", icon: "⭐", color: "ink", action: { type: "key", combo: "ctrl+c" } };
    const lab = h("input", { type: "text", maxlength: 24, value: d.label, placeholder: "Nome del pulsante" });
    const emo = h("div", { class: "emojis" }, EMOJI.map(e => h("button", { text: e, class: e === d.icon ? "on" : "", onclick: ev => { d.icon = e; emo.querySelectorAll("button").forEach(x => x.classList.toggle("on", x === ev.currentTarget)); } })));
    const sw = h("div", { class: "row" }, COLORS.map(c => h("button", { class: "sw" + (c === d.color ? " on" : ""), style: "background:" + COLOR_HEX[c], onclick: ev => { d.color = c; sw.querySelectorAll(".sw").forEach(x => x.classList.toggle("on", x === ev.currentTarget)); } })));
    const types = [["key", "Scorciatoia"], ["type", "Testo"], ["launch", "App"], ["url", "Sito"], ["media", "Multimedia"]];
    const seg = h("div", { class: "seg" }); const param = h("div", { class: "col", style: "gap:.8rem" });
    const setType = t => {
      const a = d.action; if (a.type !== t) d.action = ({ key: { type: "key", combo: "ctrl+c" }, type: { type: "type", text: "" }, launch: { type: "launch", id: "" }, url: { type: "url", url: "https://" }, media: { type: "media", op: "play_pause" } })[t];
      seg.querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.t === t)); param.replaceChildren(paramUi(t));
    };
    function paramUi(t) {
      const a = d.action;
      if (t === "key") {
        const parts = a.combo.split("+"), keyName = parts.pop(), ms = new Set(parts); const out = h("div", { class: "k", style: "font-family:Lcd,monospace;font-size:1.2rem" });
        const kin = h("input", { type: "text", maxlength: 1, value: /^[A-Za-z0-9]$/.test(keyName) ? keyName : "", style: "flex:0 0 5rem;min-width:5rem;text-align:center", placeholder: "a" });
        const sel = h("select", {}, h("option", { value: "", text: "oppure tasto speciale…" }), NAMED.map(n => h("option", { value: n, text: n, selected: n === keyName ? "selected" : null })));
        const upd = () => { const k = sel.value || kin.value.trim(); const m = ["ctrl", "alt", "shift", "super"].filter(x => ms.has(x)); a.combo = m.concat(k || "a").join("+"); out.textContent = "Invierà: " + a.combo; };
        const mp = ["ctrl", "alt", "shift", "super"].map(m => h("button", { class: ms.has(m) ? "on" : "", text: m === "shift" ? "Maiusc" : m[0].toUpperCase() + m.slice(1), onclick: ev => { ms.has(m) ? ms.delete(m) : ms.add(m); ev.currentTarget.classList.toggle("on"); upd(); } }));
        kin.addEventListener("input", () => { if (kin.value) sel.value = ""; upd(); }); sel.addEventListener("change", () => { if (sel.value) kin.value = ""; upd(); }); upd();
        return h("div", { class: "col", style: "gap:.8rem" }, h("div", { class: "seg" }, mp), h("div", { class: "row" }, h("label", { text: "Tasto" }), kin, sel), out);
      }
      if (t === "type") { const ta = h("textarea", { maxlength: 500, placeholder: "Il testo che vuoi far scrivere al PC" }); ta.value = a.text; ta.addEventListener("input", () => a.text = ta.value); return h("div", { class: "row" }, h("label", { text: "Testo" }), ta); }
      if (t === "launch") { const s = h("select", {}, h("option", { value: "", text: S.apps ? "Scegli un'app…" : "Carico…" }), (S.apps || []).map(x => h("option", { value: x.id, text: x.name, selected: x.id === a.id ? "selected" : null }))); s.addEventListener("change", () => { a.id = s.value; if (s.value && !lab.value) lab.value = s.selectedOptions[0].text.slice(0, 24); }); return h("div", { class: "row" }, h("label", { text: "App" }), s); }
      if (t === "url") { const i = h("input", { type: "text", value: a.url, placeholder: "https://…" }); i.addEventListener("input", () => a.url = i.value.trim()); return h("div", { class: "row" }, h("label", { text: "Indirizzo" }), i); }
      const s = h("select", {}, MEDIA.map(([v, n]) => h("option", { value: v, text: n, selected: v === a.op ? "selected" : null }))); s.addEventListener("change", () => a.op = s.value); return h("div", { class: "row" }, h("label", { text: "Comando" }), s);
    }
    for (const [t, n] of types) seg.append(h("button", { "data-t": t, text: n, onclick: () => setType(t) }));
    const err = h("p", { style: "color:var(--red);min-height:1.5rem" });
    dialog([h("h2", { text: isNew ? "Nuovo pulsante" : "Modifica pulsante" }), h("div", { class: "row" }, h("label", { text: "Nome" }), lab), h("div", { class: "row" }, h("label", { text: "Icona" }), emo), h("div", { class: "row" }, h("label", { text: "Colore" }), sw),
      h("div", { class: "row" }, h("label", { text: "Azione" }), seg), param, err,
      h("div", { class: "btns" }, !isNew ? h("button", { class: "btn dan", text: "Elimina", onclick: async () => { S.pads = S.pads.filter(x => x.id !== d.id); S.closeDlg(); await savePads(); draw(); } }) : null,
        h("button", { class: "btn", text: "Prova", onclick: async () => { const r = await api("POST", "/api/do", d.action); err.textContent = r.code === 200 ? "" : (r.json && r.json.error) || "Il PC non risponde"; if (r.code === 200) say("✓ Provato"); } }),
        h("button", { class: "btn", text: "Annulla", onclick: () => S.closeDlg() }),
        h("button", { class: "btn pri", text: "Salva", onclick: async () => {
          d.label = lab.value.trim(); if (!d.label) { err.textContent = "Dai un nome al pulsante."; return; }
          const old = JSON.stringify(S.pads); const i = S.pads.findIndex(x => x.id === d.id); if (i >= 0) S.pads[i] = d; else S.pads.push(d);
          const r = await api("PUT", "/api/layout", { pads: S.pads });
          if (r.code === 200) { S.closeDlg(); say("✓ Salvato"); draw(); } else { S.pads = JSON.parse(old); err.textContent = (r.json && r.json.error) || "Salvataggio non riuscito"; } } }))]);
    setType(d.action.type);
  }
  draw();
  if (!S.apps) api("GET", "/api/apps").then(r => { if (r.code === 200) S.apps = r.json.apps; });
  if (!S.pads) { const r = await api("GET", "/api/layout"); if (r.code === 200) { S.pads = r.json.pads; if (S.page === "mine") draw(); } }
}

/* ---------- pagina: sistema */
function pageSys(root) {
  const lcd = h("div", { class: "panel", style: "width:27rem;flex:none" });
  const clip = h("textarea", { placeholder: "Scrivi o incolla qui il testo da mettere negli appunti del PC", style: "width:100%;min-height:6rem;border:0;border-radius:.8rem;background:var(--key);padding:.8rem 1rem;font-size:1.25rem;resize:none;box-shadow:inset 0 .12rem .3rem #0003;font-family:inherit" });
  const tog = (label, key, get, set) => { const t = h("div", { class: "toggle" + (get() ? " on" : ""), onclick: () => { set(!get()); t.classList.toggle("on", get()); buzz(10); } }, label, h("span", { class: "sw2" })); return t; };
  const fmtUp = s => s == null ? "--" : (s >= 86400 ? Math.floor(s / 86400) + " g " : "") + Math.floor(s % 86400 / 3600) + " h " + Math.floor(s % 3600 / 60) + " min";
  const row = (k, v, pct) => h("div", {}, h("div", { class: "k", text: k }), h("div", { class: "v", text: v }), pct != null ? h("div", { class: "bar" }, h("i", { class: pct > 85 ? "hot" : "", style: "width:" + pct + "%" })) : h("div", { style: "height:1rem" }));
  S.refresh = () => { const s = S.state || {}; lcd.replaceChildren(row("Processore", s.cpu == null ? "--" : s.cpu + "%", s.cpu), row("Memoria", s.ram == null ? "--" : s.ram + "%", s.ram), row("Disco di sistema", s.disk == null ? "--" : s.disk + "%", s.disk), row("Temperatura massima", s.temp == null ? "--" : s.temp + " °C", s.temp), row("Acceso da", fmtUp(s.uptime)), h("div", { class: "k", text: "Server PC " + (s.version || "--") + " · app " + (hasBridge ? Pad.version() : "anteprima") })); };
  root.append(lcd, h("div", { class: "col grow scroll" },
    h("div", { class: "grid", style: "grid-template-columns:repeat(3,minmax(0,1fr))" },
      pad({ icon: "🔒", label: "Blocca schermo", onTap: () => confirmDlg("Bloccare lo schermo?", "Servirà la password per tornare al desktop.", "Blocca", false, () => act({ type: "system", op: "lock" }, "Schermo bloccato")) }),
      pad({ icon: "🌙", label: "Spegni schermo", onTap: () => act({ type: "system", op: "screen_off" }, "Schermo spento") }),
      pad({ icon: "📸", label: "Schermata", onTap: async () => { const r = await act({ type: "system", op: "screenshot" }, null, true); if (r && r.file) say("✓ Salvata in " + r.file.replace(/^.*\/Immagini\//, "Immagini/")); } })),
    h("div", { class: "sec", text: "Appunti del PC" }), clip,
    h("div", { class: "row", style: "display:flex;gap:.8rem" },
      h("button", { class: "btn pri", text: "Invia agli appunti", onclick: () => clip.value && act({ type: "clipboard_set", text: clip.value }, "Appunti aggiornati") }),
      h("button", { class: "btn", text: "Leggi appunti del PC", onclick: async () => { const r = await api("GET", "/api/clipboard"); if (r.code === 200) { clip.value = r.json.text; say(r.json.truncated ? "Letti i primi 4000 caratteri" : "✓ Letti"); } } }),
      h("button", { class: "btn", text: "Incolla sul PC", onclick: () => key("ctrl+v", "Incolla") })),
    h("div", { class: "sec", text: "Preferenze" }),
    tog("Vibrazione al tocco", "haptic", () => S.haptic, v => { S.haptic = v; localStorage.haptic = v ? "1" : "0"; }),
    tog("Scorrimento naturale (il contenuto segue le dita)", "natural", () => S.natural, v => { S.natural = v; localStorage.natural = v ? "1" : "0"; }),
    h("div", { class: "toggle" }, "Velocità del puntatore", h("input", { type: "range", min: "0.6", max: "3", step: "0.1", value: S.speed, style: "flex:1;margin-left:1rem", oninput: e => { S.speed = parseFloat(e.target.value); localStorage.speed = S.speed; } }))));
  S.refresh(); S.cleanup = () => { S.refresh = null; };
}

const PAGES = { media: pageMedia, touch: pageTouch, keys: pageKeys, apps: pageApps, term: pageTerm, wins: pageWins, mine: pageMine, sys: pageSys };

/* ---------- ciclo di aggiornamento */
let polling = false;
async function poll() {
  if (polling) return; polling = true;
  const r = await api("GET", "/api/state");
  if (r.code === 200) { S.state = r.json; S.online = true; } else if (r.code === 0) { S.online = false; }
  S.started = true; polling = false; drawLcd(); if (S.refresh) S.refresh();
}
setInterval(() => { if (S.visible !== false) poll(); }, 2000);
document.addEventListener("contextmenu", e => e.preventDefault());
document.addEventListener("DOMContentLoaded", () => { buildShell(); go(PAGES[S.page] ? S.page : "media"); poll(); });
