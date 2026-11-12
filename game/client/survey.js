// 11/10 internal-beta survey: a short questionnaire after a cup (auto, once per version per browser) or from the
// results bar / settings (manual). Posts to the playground server (POST /api/survey, relative to this page so it also
// works through the webapp proxy); the game adds context (device, fps, rank, kart …). No login, no IP, one free-text box.
import { track, clientId } from "./telemetry.js";

const LIKED = ["drift", "items", "gimmicks", "karts", "multiplayer", "audio", "looks"];
const IMPROVE = ["controls", "camera", "ui", "balance", "visuals", "sound", "perf", "track"];
const TXT = {
  zh: { title: "内测问卷", sub: "1 分钟，帮我们把游戏做得更好", fun: "好玩吗？", controls: "操控手感", visuals: "画面好看吗？", smooth: "玩起来流畅吗？",
    smoothO: { smooth: "很流畅", sometimes: "偶尔卡", often: "经常卡" }, liked: "最喜欢的部分（可多选）", improve: "最想我们改进的（可多选）",
    nps: "你会推荐给朋友吗？（0 = 不会，10 = 一定会）", text: "一句话建议（选填）", ph: "哪里好玩、哪里别扭、想要什么……", send: "提交", skip: "以后再说", thanks: "收到，谢谢你！",
    need: "先给「好玩吗」打个分", fail: "没发出去，稍后再试",
    o: { drift: "漂移", items: "道具", gimmicks: "赛道机关", karts: "车型特性", multiplayer: "联机对战", audio: "解说和音乐", looks: "画面风格", controls: "操控", camera: "镜头", ui: "界面和提示", balance: "平衡性", visuals: "画面", sound: "音效", perf: "加载和卡顿", track: "赛道" } },
  en: { title: "Beta survey", sub: "One minute to help us make the game better", fun: "How fun is it?", controls: "Controls", visuals: "Visuals", smooth: "Does it run smoothly?",
    smoothO: { smooth: "Smooth", sometimes: "Sometimes stutters", often: "Often stutters" }, liked: "What you liked most (any)", improve: "What we should improve (any)",
    nps: "Would you recommend it to a friend? (0 = no, 10 = for sure)", text: "One suggestion (optional)", ph: "What was fun, what felt off, what you want…", send: "Send", skip: "Later", thanks: "Got it — thank you!",
    need: "Rate “How fun is it?” first", fail: "Could not send — try again later",
    o: { drift: "Drifting", items: "Items", gimmicks: "Track gimmicks", karts: "Kart signatures", multiplayer: "Multiplayer", audio: "Commentary & music", looks: "Art style", controls: "Controls", camera: "Camera", ui: "UI & hints", balance: "Balance", visuals: "Visuals", sound: "Sound", perf: "Loading & stutter", track: "Track" } },
};
const CSS = `
.sv-veil{position:fixed;inset:0;z-index:2000;background:rgba(10,14,24,.55);display:flex;align-items:center;justify-content:center;padding:14px;box-sizing:border-box;opacity:0;transition:opacity .2s;pointer-events:auto}
.sv-veil.in{opacity:1}
.sv-sheet{width:min(520px,100%);max-height:calc(100vh - 28px);overflow:auto;background:#F4EFDF;color:#1F2E3A;border-radius:24px;padding:20px 20px 16px;box-sizing:border-box;box-shadow:0 20px 60px rgba(0,0,0,.4);font:500 14px -apple-system,"PingFang SC",system-ui,sans-serif;transform:translateY(10px);transition:transform .22s}
.sv-veil.in .sv-sheet{transform:none}
.sv-sheet h3{margin:0;font-size:20px;font-weight:800}.sv-sub{opacity:.65;margin:2px 0 12px;font-size:13px}
.sv-q{margin:12px 0 6px;font-weight:700;font-size:14.5px}
.sv-stars{display:flex;gap:6px}.sv-stars button{width:44px;height:44px;border-radius:12px;border:0;background:rgba(31,46,58,.08);font-size:22px;cursor:pointer;color:#c9c2ad;transition:transform .1s}
.sv-stars button.on{color:#FFB703;background:rgba(255,183,3,.16)}.sv-stars button:active{transform:scale(.92)}
.sv-chips{display:flex;flex-wrap:wrap;gap:7px}.sv-chips button{border:0;border-radius:999px;padding:8px 13px;background:rgba(31,46,58,.08);color:#1F2E3A;font:600 13px inherit;cursor:pointer}
.sv-chips button.on{background:#1F2E3A;color:#F4EFDF}
.sv-nps{display:grid;grid-template-columns:repeat(11,1fr);gap:4px}.sv-nps button{height:36px;border:0;border-radius:9px;background:rgba(31,46,58,.08);font:700 13px inherit;cursor:pointer;color:#1F2E3A;padding:0}
.sv-nps button.on{background:#30D5E0}
.sv-sheet textarea{width:100%;box-sizing:border-box;min-height:64px;border-radius:12px;border:1px solid rgba(31,46,58,.15);background:#fff;padding:9px 11px;font:500 14px inherit;resize:vertical;color:#1F2E3A}
.sv-row{display:flex;gap:10px;justify-content:flex-end;margin-top:14px;align-items:center}.sv-row .sv-msg{flex:1;color:#d9483b;font-weight:700;font-size:13px}
.sv-row button{border:0;border-radius:16px;height:46px;padding:0 20px;font:800 15px inherit;cursor:pointer}
.sv-send{background:#30D5E0;color:#1F2E3A;box-shadow:0 4px 0 #1fa7b0}.sv-send:active{transform:translateY(2px);box-shadow:0 2px 0 #1fa7b0}
.sv-skip{background:rgba(31,46,58,.08);color:#1F2E3A}
.sv-done{text-align:center;padding:26px 6px;font-size:18px;font-weight:800}
`;

/** ctx() → { game, version, name, lang, meta: {...} } at the moment the survey opens. */
export function createSurvey(ctx) {
  const lang = (ctx().lang === "zh" ? "zh" : "en"), L = TXT[lang];
  if (!document.getElementById("sv-css")) { const s = document.createElement("style"); s.id = "sv-css"; s.textContent = CSS; document.head.appendChild(s); }
  const keyDone = () => `pg.survey.done.${ctx().version || "?"}`, keySkip = () => `pg.survey.skip.${ctx().version || "?"}`;
  const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private */ } };
  let open = false;
  let onClose = null;
  function show(trigger = "manual", done = null) {
    if (open) return false; open = true; onClose = done;
    const a = { liked: [], improve: [] }, c = ctx();
    const veil = document.createElement("div"); veil.className = "sv-veil";
    const stars = (k) => `<div class="sv-stars" data-q="${k}">${[1, 2, 3, 4, 5].map((v) => `<button data-v="${v}" aria-label="${v}">★</button>`).join("")}</div>`;
    const chips = (k, list, multi) => `<div class="sv-chips" data-q="${k}" data-multi="${multi ? 1 : 0}">${list.map((v) => `<button data-v="${v}">${multi ? L.o[v] : L.smoothO[v]}</button>`).join("")}</div>`;
    veil.innerHTML = `<div class="sv-sheet" role="dialog" aria-label="${L.title}"><h3>${L.title}</h3><div class="sv-sub">${L.sub}</div>
      <div class="sv-q">${L.fun}</div>${stars("fun")}<div class="sv-q">${L.controls}</div>${stars("controls")}<div class="sv-q">${L.visuals}</div>${stars("visuals")}
      <div class="sv-q">${L.smooth}</div>${chips("smooth", ["smooth", "sometimes", "often"], false)}
      <div class="sv-q">${L.liked}</div>${chips("liked", LIKED, true)}<div class="sv-q">${L.improve}</div>${chips("improve", IMPROVE, true)}
      <div class="sv-q">${L.nps}</div><div class="sv-nps" data-q="nps">${Array.from({ length: 11 }, (_, v) => `<button data-v="${v}">${v}</button>`).join("")}</div>
      <div class="sv-q">${L.text}</div><textarea maxlength="500" placeholder="${L.ph}"></textarea>
      <div class="sv-row"><span class="sv-msg"></span><button class="sv-skip">${L.skip}</button><button class="sv-send">${L.send}</button></div></div>`;
    document.body.appendChild(veil); requestAnimationFrame(() => veil.classList.add("in"));
    track("survey_shown", { trigger });
    const stop = (e) => e.stopPropagation();
    for (const ev of ["keydown", "keyup", "keypress"]) veil.addEventListener(ev, stop);   // typing must not drive the kart
    veil.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-v]"), g = b?.parentElement;
      if (b && g?.dataset.q) {
        const q = g.dataset.q, v = b.dataset.v;
        if (g.classList.contains("sv-stars")) { a[q] = +v; for (const x of g.children) x.classList.toggle("on", +x.dataset.v <= +v); }
        else if (q === "nps") { a.nps = +v; for (const x of g.children) x.classList.toggle("on", x === b); }
        else if (g.dataset.multi === "1") { const arr = a[q]; const i = arr.indexOf(v); if (i >= 0) arr.splice(i, 1); else arr.push(v); b.classList.toggle("on", i < 0); }
        else { a[q] = v; for (const x of g.children) x.classList.toggle("on", x === b); }
      }
    });
    const close = () => { veil.classList.remove("in"); setTimeout(() => veil.remove(), 220); open = false; const f = onClose; onClose = null; f?.(); };
    veil.querySelector(".sv-skip").onclick = () => { set(keySkip(), String(+(get(keySkip()) || 0) + 1)); track("survey_skipped", { trigger }); close(); };
    veil.querySelector(".sv-send").onclick = async () => {
      const msg = veil.querySelector(".sv-msg");
      if (!a.fun) { msg.textContent = L.need; return; }
      const text = veil.querySelector("textarea").value.trim().slice(0, 500);
      const body = { game: c.game, version: c.version, client: clientId(), name: c.name, trigger, answers: { ...a, ...(text ? { text } : {}) }, meta: c.meta };
      try {
        const r = await fetch(new URL("../../../api/survey", location.href).href, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
        if (!r.ok) throw new Error(String(r.status));
        set(keyDone(), "1"); track("survey_submitted", { trigger, fun: a.fun, nps: a.nps ?? -1 });
        veil.querySelector(".sv-sheet").innerHTML = `<div class="sv-done">${L.thanks}</div>`; setTimeout(close, 1200);
      } catch { msg.textContent = L.fail; }
    };
  }
  return {
    show: (trigger, done) => show(trigger, done),
    /** after a cup: once per version per browser, never after two "later"s, never in the smoke test */
    maybeAuto(done) { return false; if (get(keyDone()) || +(get(keySkip()) || 0) >= 2) return false; show("auto", done); return true; },
    get open() { return open; },
  };
}
