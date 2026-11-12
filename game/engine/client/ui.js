// Animated DOM UI for game moments: toasts, banners, countdown, kill feed, live scoreboard, result screen with a
// podium, HUD panels and progress bars. Language-neutral: every string comes from the game (through its t()).
//
//   import { createUi } from "../engine/client/ui.js";
//   const ui = createUi({ style: STYLE, net });               // net (optional): results auto-hide when the room leaves "ended"
//   ui.toast(t("pickup_bomb"), { kind: "good" });             // queued, stacked, fades
//   ui.banner(t("round_n", { n }), { sub: t("fight"), ms: 1800, kind: "good" });
//   ui.countdownTick(3); ui.countdownTick(t("go"));           // one pop per server countdown step
//   ui.countdown(3, (n) => sfx(n ? "countdown_tick" : "countdown_go"), { go: t("go") });   // client-timed 3-2-1-GO
//   ui.killFeed.push(`<b>${killer}</b> › ${victim}`);
//   ui.scoreboard({ title, columns: ["#", t("col_player"), t("col_kills")], rows: [{ id, color, cells: [1, name, 7] }], highlightId: myId });  ui.scoreboard(null)
//   ui.results({ title: t("wins", { name }), rows: [{ id, name, color, value: "7", sub: "3 deaths" }], podium: true, note: t("waiting_host"), highlightId: myId });
//   ui.panel("quad", `<b>${t("quad")}</b>`, { pos: "bottom" }); ui.panel("quad", null);
//   ui.progress("reload", 0.4, { label: t("reloading"), pos: "bottom", color: "#ffd740" });
//
// Layers: fx overlay (9) < platform HUD (10) < ui toasts/feed/panels (11) < banner/countdown (12) < scoreboard (13) < results (15).
const CSS = `
#pg-ui{position:fixed;inset:0;pointer-events:none;z-index:11;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#fff;text-shadow:0 1px 2px rgba(0,0,0,.7)}
#pg-ui *{box-sizing:border-box}
#pg-ui .pg-ui-toasts{position:absolute;left:50%;bottom:24%;transform:translateX(-50%);display:flex;flex-direction:column-reverse;align-items:center;gap:6px}
#pg-ui .pg-ui-toast{padding:6px 16px;border-radius:999px;background:rgba(12,14,22,.62);font-size:17px;font-weight:700;white-space:nowrap;animation:pgToastIn .22s cubic-bezier(.2,1.4,.4,1);transition:opacity .3s,transform .3s}
#pg-ui .pg-ui-toast.out{opacity:0;transform:translateY(-10px)}
#pg-ui .pg-ui-toast.good{background:rgba(32,120,70,.78)}#pg-ui .pg-ui-toast.bad{background:rgba(150,36,36,.8)}#pg-ui .pg-ui-toast.warn{background:rgba(160,110,20,.82)}
#pg-ui .pg-ui-banner{position:absolute;left:50%;top:26%;transform:translate(-50%,-50%);text-align:center;z-index:12;opacity:0}
#pg-ui .pg-ui-banner.in{animation:pgPop .36s cubic-bezier(.2,1.5,.4,1) forwards}#pg-ui .pg-ui-banner.out{animation:pgPopOut .28s ease-in forwards}
#pg-ui .pg-ui-banner .main{font-size:54px;font-weight:900;line-height:1.05;letter-spacing:.01em;text-shadow:0 3px 0 rgba(0,0,0,.35),0 6px 18px rgba(0,0,0,.5)}
#pg-ui .pg-ui-banner .sub{font-size:20px;font-weight:600;opacity:.9;margin-top:6px}
#pg-ui .pg-ui-banner.good .main{color:#8dff9c}#pg-ui .pg-ui-banner.bad .main{color:#ff6b6b}#pg-ui .pg-ui-banner.warn .main{color:#ffd34d}#pg-ui .pg-ui-banner.gold .main{color:#ffd740}
#pg-ui .pg-ui-count{position:absolute;left:50%;top:45%;transform:translate(-50%,-50%);font-size:120px;font-weight:900;color:#ffd34d;opacity:0;z-index:12;text-shadow:0 4px 0 rgba(0,0,0,.35),0 8px 24px rgba(0,0,0,.5)}
#pg-ui .pg-ui-count.in{animation:pgCount .9s ease-out forwards}#pg-ui .pg-ui-count.go{color:#6dff8a}
#pg-ui .pg-ui-feed{position:absolute;top:64px;right:14px;display:flex;flex-direction:column;align-items:flex-end;gap:3px;max-width:46vw}
#pg-ui .pg-ui-feed div{font-size:14px;padding:3px 10px;border-radius:7px;background:rgba(12,14,22,.5);animation:pgSlideR .25s ease-out;transition:opacity .5s;white-space:nowrap}
#pg-ui .pg-ui-feed div.out{opacity:0}
#pg-ui .pg-ui-score{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%) scale(.96);opacity:0;transition:opacity .18s,transform .18s;z-index:13;min-width:340px;background:rgba(16,20,32,.88);border:1px solid rgba(255,255,255,.14);border-radius:14px;padding:16px 22px;text-shadow:none}
#pg-ui .pg-ui-score.show{opacity:1;transform:translate(-50%,-50%) scale(1)}
#pg-ui .pg-ui-score h2{margin:0 0 8px;font-size:20px}
#pg-ui table.pg-ui-table{border-collapse:collapse;width:100%}#pg-ui table.pg-ui-table th{opacity:.65;font-size:12px;text-transform:uppercase;letter-spacing:.06em;text-align:left;padding:2px 10px}
#pg-ui table.pg-ui-table td{padding:3px 10px;text-align:left;white-space:nowrap}#pg-ui table.pg-ui-table tr.hl{font-weight:800;background:rgba(255,255,255,.08)}#pg-ui table.pg-ui-table tr.dim{opacity:.5}
#pg-ui .pg-ui-sq{display:inline-block;width:11px;height:11px;border-radius:3px;margin-right:6px;vertical-align:-1px;border:1px solid rgba(255,255,255,.35)}
#pg-ui .pg-ui-results{position:absolute;inset:0;display:none;align-items:center;justify-content:center;background:rgba(8,10,18,.45);z-index:15;opacity:0;transition:opacity .35s}
#pg-ui .pg-ui-results.show{display:flex;opacity:1}
#pg-ui .pg-ui-results .card{background:rgba(16,20,32,.9);border:1px solid rgba(255,255,255,.15);border-radius:18px;padding:22px 30px 18px;min-width:400px;max-width:620px;text-align:center;text-shadow:none;animation:pgPop .45s cubic-bezier(.2,1.4,.4,1)}
#pg-ui .pg-ui-results h1{margin:0 0 4px;font-size:30px;line-height:1.15}#pg-ui .pg-ui-results .subtitle{opacity:.75;font-size:15px;margin-bottom:10px}
#pg-ui .pg-ui-podium{display:flex;align-items:flex-end;justify-content:center;gap:10px;margin:14px 0 12px;height:150px}
#pg-ui .pg-ui-podium .p{display:flex;flex-direction:column;align-items:center;width:118px;animation:pgRise .6s cubic-bezier(.2,1.3,.4,1) both}
#pg-ui .pg-ui-podium .p .name{font-weight:800;font-size:15px;max-width:118px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#pg-ui .pg-ui-podium .p .val{font-size:13px;opacity:.8}
#pg-ui .pg-ui-podium .p .blk{width:100%;margin-top:6px;border-radius:8px 8px 0 0;background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.18);display:flex;align-items:flex-start;justify-content:center;font-weight:900;font-size:26px;padding-top:6px}
#pg-ui .pg-ui-podium .p.r1 .blk{height:88px;background:linear-gradient(rgba(255,215,64,.55),rgba(255,215,64,.2));border-color:#ffd740;animation:pgGlow 1.4s ease-in-out infinite}
#pg-ui .pg-ui-podium .p.r2 .blk{height:62px;background:linear-gradient(rgba(220,220,230,.45),rgba(220,220,230,.15))}#pg-ui .pg-ui-podium .p.r3 .blk{height:44px;background:linear-gradient(rgba(205,127,50,.5),rgba(205,127,50,.15))}
#pg-ui .pg-ui-podium .p.r1{animation-delay:.25s}#pg-ui .pg-ui-podium .p.r2{animation-delay:.1s}#pg-ui .pg-ui-podium .p.r3{animation-delay:.4s}
#pg-ui .pg-ui-rows{text-align:left;margin:0 auto;max-height:40vh;overflow:hidden}
#pg-ui .pg-ui-rows .row{display:flex;align-items:center;gap:10px;padding:4px 10px;border-radius:8px;animation:pgSlideL .4s ease-out both;font-size:15px}
#pg-ui .pg-ui-rows .row.hl{background:rgba(255,255,255,.1);font-weight:800}#pg-ui .pg-ui-rows .row.w{color:#ffd740}
#pg-ui .pg-ui-rows .rank{width:24px;opacity:.7;text-align:right}#pg-ui .pg-ui-rows .nm{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#pg-ui .pg-ui-rows .vl{font-weight:800}#pg-ui .pg-ui-rows .sb{opacity:.6;font-size:13px}
#pg-ui .pg-ui-results .note{opacity:.7;font-size:14px;margin-top:12px}
#pg-ui .pg-ui-panel{position:absolute;padding:8px 14px;border-radius:10px;background:rgba(12,14,22,.55);font-size:15px;line-height:1.4;opacity:0;transform:translateY(6px);transition:opacity .25s,transform .25s}
#pg-ui .pg-ui-panel.show{opacity:1;transform:none}
#pg-ui .pg-ui-panel.top{top:54px;left:50%;transform:translate(-50%,6px)}#pg-ui .pg-ui-panel.top.show{transform:translate(-50%,0)}
#pg-ui .pg-ui-panel.bottom{bottom:16%;left:50%;transform:translate(-50%,6px)}#pg-ui .pg-ui-panel.bottom.show{transform:translate(-50%,0)}
#pg-ui .pg-ui-panel.center{top:50%;left:50%;transform:translate(-50%,-50%) scale(.96)}#pg-ui .pg-ui-panel.center.show{transform:translate(-50%,-50%)}
#pg-ui .pg-ui-panel.tl{top:110px;left:14px}#pg-ui .pg-ui-panel.tr{top:110px;right:14px}#pg-ui .pg-ui-panel.bl{bottom:110px;left:14px}#pg-ui .pg-ui-panel.br{bottom:110px;right:14px}
#pg-ui .pg-ui-prog{width:220px}#pg-ui .pg-ui-prog .lbl{font-size:12px;font-weight:700;letter-spacing:.06em;opacity:.85;margin-bottom:4px;text-align:center}
#pg-ui .pg-ui-prog .bar{height:10px;border-radius:5px;background:rgba(0,0,0,.45);overflow:hidden}#pg-ui .pg-ui-prog .bar i{display:block;height:100%;background:#5f5;transition:width .08s linear}
#pg-ui[data-style=toon]{font-weight:800}#pg-ui[data-style=toon] .pg-ui-banner .main,#pg-ui[data-style=toon] .pg-ui-count{-webkit-text-stroke:2px #101018;paint-order:stroke fill;text-shadow:4px 4px 0 #101018}
#pg-ui[data-style=toon] .pg-ui-toast,#pg-ui[data-style=toon] .pg-ui-score,#pg-ui[data-style=toon] .pg-ui-results .card,#pg-ui[data-style=toon] .pg-ui-panel{border:2px solid #101018;box-shadow:4px 4px 0 rgba(16,16,24,.6)}
#pg-ui[data-style=pbr] .pg-ui-toast,#pg-ui[data-style=pbr] .pg-ui-panel,#pg-ui[data-style=pbr] .pg-ui-feed div{background:rgba(10,12,18,.42);backdrop-filter:blur(6px)}
#pg-ui[data-style=pbr] .pg-ui-banner .main{font-weight:700;letter-spacing:.08em;text-transform:uppercase;font-size:44px}#pg-ui[data-style=pbr] .pg-ui-count{font-weight:700}
@keyframes pgPop{from{opacity:0;transform:translate(-50%,-50%) scale(.5)}60%{opacity:1;transform:translate(-50%,-50%) scale(1.08)}to{opacity:1;transform:translate(-50%,-50%) scale(1)}}
@keyframes pgPopOut{from{opacity:1;transform:translate(-50%,-50%) scale(1)}to{opacity:0;transform:translate(-50%,-50%) scale(1.25)}}
@keyframes pgCount{0%{opacity:0;transform:translate(-50%,-50%) scale(2)}15%{opacity:1;transform:translate(-50%,-50%) scale(1)}80%{opacity:1}100%{opacity:0;transform:translate(-50%,-50%) scale(.8)}}
@keyframes pgToastIn{from{opacity:0;transform:translateY(12px) scale(.9)}to{opacity:1;transform:none}}
@keyframes pgSlideR{from{opacity:0;transform:translateX(30px)}to{opacity:1;transform:none}}
@keyframes pgSlideL{from{opacity:0;transform:translateX(-30px)}to{opacity:1;transform:none}}
@keyframes pgRise{from{opacity:0;transform:translateY(40px)}to{opacity:1;transform:none}}
@keyframes pgGlow{0%,100%{box-shadow:0 0 10px rgba(255,215,64,.5)}50%{box-shadow:0 0 26px rgba(255,215,64,.95)}}
#pg-ui .pg-ui-results .card{animation-name:pgPopCard}
@keyframes pgPopCard{from{opacity:0;transform:scale(.6)}60%{opacity:1;transform:scale(1.04)}to{opacity:1;transform:scale(1)}}
`;
const esc = (s) => String(s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const cssColor = (c) => (typeof c === "number" ? "#" + c.toString(16).padStart(6, "0") : c || "#fff");

/** createUi({ style, net, container }) */
export function createUi({ style = "lowpoly", net = null, container = document.body } = {}) {
  if (!document.getElementById("pg-ui-style")) { const s = document.createElement("style"); s.id = "pg-ui-style"; s.textContent = CSS; document.head.appendChild(s); }
  let root = document.getElementById("pg-ui");
  if (!root) {
    root = document.createElement("div"); root.id = "pg-ui";
    root.innerHTML = `<div class="pg-ui-toasts"></div><div class="pg-ui-feed"></div><div class="pg-ui-banner"><div class="main"></div><div class="sub"></div></div><div class="pg-ui-count"></div><div class="pg-ui-score"></div><div class="pg-ui-results"><div class="card"></div></div>`;
    container.appendChild(root);
  }
  root.dataset.style = style;
  const el = (cls) => root.querySelector("." + cls);
  const toastsEl = el("pg-ui-toasts"), feedEl = el("pg-ui-feed"), bannerEl = el("pg-ui-banner"), countEl = el("pg-ui-count"), scoreEl = el("pg-ui-score"), resultsEl = el("pg-ui-results"), resultsCard = resultsEl.querySelector(".card");

  // ---- toasts (max 3 visible, newest at the bottom)
  const toastQ = [];
  function toast(text, { ms = 1800, kind = "", html = false } = {}) {
    const d = document.createElement("div"); d.className = `pg-ui-toast ${kind}`;
    if (html) d.innerHTML = text; else d.textContent = text;
    toastsEl.appendChild(d); toastQ.push(d);
    while (toastQ.length > 3) removeToast(toastQ[0]);
    setTimeout(() => removeToast(d), ms);
    return d;
  }
  function removeToast(d) { const i = toastQ.indexOf(d); if (i < 0) return; toastQ.splice(i, 1); d.classList.add("out"); setTimeout(() => d.remove(), 320); }

  // ---- banner
  let bannerTimer = 0, bannerGen = 0;
  function banner(text, { sub = "", ms = 1800, kind = "", color, html = false } = {}) {
    const gen = ++bannerGen;
    clearTimeout(bannerTimer);
    const main = bannerEl.querySelector(".main"), subEl = bannerEl.querySelector(".sub");
    if (html) main.innerHTML = text; else main.textContent = text;
    subEl.textContent = sub; subEl.style.display = sub ? "" : "none";
    main.style.color = color || "";
    bannerEl.className = `pg-ui-banner ${kind}`;
    void bannerEl.offsetWidth; // restart the animation
    bannerEl.classList.add("in");
    const close = () => { if (gen !== bannerGen) return; bannerEl.classList.remove("in"); bannerEl.classList.add("out"); };
    if (ms > 0) bannerTimer = setTimeout(close, ms);
    return close;
  }

  // ---- countdown
  function countdownTick(label, { go = false } = {}) {
    countEl.textContent = String(label);
    countEl.className = `pg-ui-count${go || typeof label !== "number" ? " go" : ""}`;
    void countEl.offsetWidth;
    countEl.classList.add("in");
    // R5n: never leave a giant number / GO! on screen — a throttled or paused CSS animation (background tab, a busy
    // frame) could freeze it at full opacity over the race. A timer clears it regardless of the animation.
    clearTimeout(countdownTick.t); countdownTick.t = setTimeout(() => { countEl.className = "pg-ui-count"; }, 950);
  }
  function countdown(n, onTick, { go = "GO!", stepMs = 1000 } = {}) {
    let k = n, timer = 0, cancelled = false;
    const step = () => {
      if (cancelled) return;
      if (k > 0) { countdownTick(k); onTick?.(k); k--; timer = setTimeout(step, stepMs); }
      else { countdownTick(go, { go: true }); onTick?.(0); }
    };
    step();
    return () => { cancelled = true; clearTimeout(timer); countEl.classList.remove("in"); };
  }

  // ---- kill feed
  const feedItems = [];
  const killFeed = {
    push(html, { ms = 6000 } = {}) {
      const d = document.createElement("div"); d.innerHTML = html; feedEl.appendChild(d); feedItems.push(d);
      while (feedItems.length > 6) { const old = feedItems.shift(); old.remove(); }
      setTimeout(() => { d.classList.add("out"); setTimeout(() => { const i = feedItems.indexOf(d); if (i >= 0) feedItems.splice(i, 1); d.remove(); }, 520); }, ms);
    },
    clear() { for (const d of feedItems) d.remove(); feedItems.length = 0; },
    el: feedEl,
  };

  // ---- scoreboard (live table)
  let scoreHtml = "";
  function table(columns, rows, highlightId) {
    let h = `<table class="pg-ui-table">`;
    if (columns && columns.length) h += `<tr>${columns.map((c) => `<th>${c}</th>`).join("")}</tr>`;
    for (const r of rows || []) {
      const cells = r.cells || [r.name, r.value];
      h += `<tr class="${r.id != null && r.id === highlightId ? "hl" : ""}${r.dim ? " dim" : ""}">${cells.map((c, i) => `<td>${i === (r.colorCell ?? 1) && r.color != null ? `<span class="pg-ui-sq" style="background:${cssColor(r.color)}"></span>` : ""}${c}</td>`).join("")}</tr>`;
    }
    return h + `</table>`;
  }
  function scoreboard(data) {
    if (!data) { scoreEl.classList.remove("show"); scoreHtml = ""; return; }
    const h = `${data.title ? `<h2>${data.title}</h2>` : ""}${table(data.columns, data.rows, data.highlightId)}`;
    if (h !== scoreHtml) { scoreHtml = h; scoreEl.innerHTML = h; }
    scoreEl.classList.add("show");
  }

  // ---- results screen (podium + rows); sticky while the platform phase is "ended"
  let resultsShown = false;
  function results(data) {
    if (!data) { if (resultsShown) { resultsShown = false; resultsEl.classList.remove("show"); } return;}
    const rows = (data.rows || []).map((r, i) => ({ ...r, rank: r.rank ?? i + 1 }));
    let h = `<h1 style="color:${cssColor(data.color || (rows[0] && data.winnerColor !== false ? rows[0].color : "#fff"))}">${data.title ?? ""}</h1>`;
    if (data.subtitle) h += `<div class="subtitle">${data.subtitle}</div>`;
    if (data.podium !== false && rows.length >= 2) {
      const top = [rows[1], rows[0], rows[2]].filter(Boolean);
      h += `<div class="pg-ui-podium">${top.map((r) => `<div class="p r${r.rank}"><div class="name" style="color:${cssColor(r.color)}">${esc(r.name)}${r.id != null && r.id === data.highlightId ? ` ${data.youLabel || ""}` : ""}</div><div class="val">${r.value ?? ""}</div><div class="blk">${r.rank}</div></div>`).join("")}</div>`;
    }
    const rest = data.podium !== false && rows.length >= 2 ? rows.slice(3) : rows;
    if (rest.length || data.podium === false) h += `<div class="pg-ui-rows">${rest.map((r, i) => `<div class="row${r.id != null && r.id === data.highlightId ? " hl" : ""}${r.rank === 1 ? " w" : ""}" style="animation-delay:${0.35 + i * 0.07}s"><span class="rank">${r.rank}</span><span class="pg-ui-sq" style="background:${cssColor(r.color)}"></span><span class="nm">${esc(r.name)}${r.id != null && r.id === data.highlightId ? ` ${data.youLabel || ""}` : ""}</span><span class="vl">${r.value ?? ""}</span>${r.sub ? `<span class="sb">${r.sub}</span>` : ""}</div>`).join("")}</div>`;
    if (data.note) h += `<div class="note">${data.note}</div>`;
    resultsCard.innerHTML = h;
    resultsEl.classList.add("show"); resultsShown = true;
    return () => results(null);
  }
  if (net && typeof net.on === "function") net.on("room", (state) => { if (state && state.phase && state.phase !== "ended" && resultsShown) results(null); });

  // ---- panels + progress
  const panels = new Map();
  function panel(id, html, { pos = "top", cls = "" } = {}) {
    let p = panels.get(id);
    if (html == null) { if (p) { p.classList.remove("show"); p.dataset.html = ""; } return; }
    if (!p) { p = document.createElement("div"); p.className = `pg-ui-panel ${pos} ${cls}`; root.appendChild(p); panels.set(id, p); }
    if (p.dataset.html !== html) { p.dataset.html = html; p.innerHTML = html; }
    p.classList.add("show");
    return p;
  }
  function progress(id, value, { label = "", color = "#5f5", pos = "bottom" } = {}) {
    if (value == null) return panel(id, null);
    let p = panels.get(id);
    if (!p || !p.querySelector(".pg-ui-prog")) { panel(id, `<div class="pg-ui-prog"><div class="lbl"></div><div class="bar"><i></i></div></div>`, { pos }); p = panels.get(id); p.dataset.html = "prog"; }
    const lbl = p.querySelector(".lbl"); if (lbl.textContent !== label) lbl.textContent = label;
    const bar = p.querySelector(".bar i"); bar.style.width = `${Math.max(0, Math.min(1, value)) * 100}%`; bar.style.background = color;
    p.classList.add("show");
    return p;
  }

  function hideAll() { scoreboard(null); results(null); bannerEl.className = "pg-ui-banner"; countEl.className = "pg-ui-count"; for (const [id] of panels) panel(id, null); killFeed.clear(); }
  function dispose() { hideAll(); root.remove(); }

  return { root, style, esc, cssColor, toast, banner, countdown, countdownTick, killFeed, scoreboard, results, panel, progress, hideAll, dispose, get resultsShown() { return resultsShown; } };
}
