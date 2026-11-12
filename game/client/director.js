// 11/11 导演台 (camera director desk, dev only: Shift+C). One place that shows what the chase camera is doing and
// lets you change its rules live. Built on racing-camera practice: one smooth chase rig, no cuts while the player
// races (Mario Kart / Forza), critically damped springs instead of lerps (Unity Cinemachine "damping", Daniel Holden
// "spring-roll-call"), a dead zone before the camera turns, look-ahead along the travel, and every kart drawn on ONE
// clock (Valve entity interpolation / Glenn Fiedler "Networked Physics") so nothing judders next to you.
// The meter "镜头抖动" is the 90th percentile of how hard your kart jumps around on screen (m/s², from the second
// difference of kart − camera): < 150 calm, > 400 visibly shaky.
const KEY = "pg.director.v1";
const RULES = [
  ["noShotsWhileRacing", "比赛中不切运镜", "bool"], ["noTopView", "被挡时不切俯视", "bool"],
  ["roll", "转弯侧倾", [0, 0.08, 0.005]], ["shake", "高速震动", [0, 1, 0.05]], ["grade", "坡道抬镜", [0, 8, 0.5]],
  ["fovBoostMax", "加速拉广角", [0, 14, 1]], ["fovPunchMax", "冲击变焦", [0, 8, 0.5]], ["railSide", "电线侧机位", [0, 3, 0.1]],
];
const RIG = [["back", "车后距离", [2.5, 8, 0.1]], ["up", "镜头高度", [0.8, 4, 0.05]], ["lookAhead", "看向前方", [0, 10, 0.5]], ["driftSide", "漂移外摆", [0, 2.5, 0.1]], ["fov", "视野角", [50, 85, 1]]];

export function createDirector({ rules, cam, enabled }) {
  if (!enabled) return { frame() {} };
  try { const s = JSON.parse(localStorage.getItem(KEY) || "null"); if (s) { Object.assign(rules, s.rules || {}); Object.assign(cam, s.cam || {}); } } catch { /* first run */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ rules: pick(rules, RULES), cam: pick(cam, RIG) })); } catch { /* private */ } };
  const pick = (o, list) => Object.fromEntries(list.map(([k]) => [k, o[k]]));
  const el = document.createElement("div");
  el.style.cssText = "position:fixed;right:12px;top:64px;z-index:60;width:270px;max-height:80vh;overflow:auto;background:rgba(18,22,30,.92);color:#e8eaed;font:12px/1.5 -apple-system,'PingFang SC',sans-serif;border-radius:12px;padding:12px;display:none;box-shadow:0 8px 30px rgba(0,0,0,.4)";
  document.body.appendChild(el);
  const live = document.createElement("div"), form = document.createElement("div");
  el.innerHTML = '<b style="font-size:14px">导演台</b> <span style="opacity:.6">Shift+C 关闭</span>'; el.append(live, form);
  const row = (o, [k, label, spec]) => {
    const d = document.createElement("label"); d.style.cssText = "display:flex;align-items:center;gap:6px;margin:4px 0";
    if (spec === "bool") { d.innerHTML = `<input type="checkbox" ${o[k] ? "checked" : ""}> ${label}`; d.querySelector("input").onchange = (e) => { o[k] = e.target.checked; save(); }; }
    else { const [a, b, st] = spec; d.innerHTML = `<span style="width:72px">${label}</span><input type="range" min="${a}" max="${b}" step="${st}" value="${o[k]}" style="flex:1"><span style="width:38px;text-align:right">${o[k]}</span>`;
      const [r, v] = [d.querySelector("input"), d.querySelector("span:last-child")]; r.oninput = () => { o[k] = +r.value; v.textContent = r.value; save(); }; }
    return d;
  };
  const h = (t) => { const x = document.createElement("div"); x.style.cssText = "margin-top:10px;opacity:.7"; x.textContent = t; return x; };
  form.append(h("运镜规则"), ...RULES.map((r) => row(rules, r)), h("机位（本机生效）"), ...RIG.map((r) => row(cam, r)));
  const btn = document.createElement("button"); btn.textContent = "复制当前设置"; btn.style.cssText = "margin-top:10px;width:100%;padding:6px;border-radius:8px;border:0;background:#3b82f6;color:#fff";
  btn.onclick = () => navigator.clipboard?.writeText(JSON.stringify({ rules: pick(rules, RULES), cam: pick(cam, RIG) }, null, 1)); form.append(btn);
  addEventListener("keydown", (e) => { if (e.shiftKey && (e.code === "KeyC" || e.key === "C") && !/INPUT|TEXTAREA/.test(e.target?.tagName || "")) el.style.display = el.style.display === "none" ? "block" : "none"; }, true);
  // jitter meter: second difference of (kart − camera) per frame
  let p1 = null, p2 = null; const acc = []; let shown = 0;
  return {
    frame(kartPos, camPos, dt, info) {
      const r = [kartPos.x - camPos.x, kartPos.y - camPos.y, kartPos.z - camPos.z];
      if (p1 && p2 && dt > 0) { const a = Math.hypot(r[0] - 2 * p1[0] + p2[0], r[1] - 2 * p1[1] + p2[1], r[2] - 2 * p1[2] + p2[2]) / (dt * dt); acc.push(a); if (acc.length > 120) acc.shift(); }
      p2 = p1; p1 = r;
      if (el.style.display === "none" || (shown += dt) < 0.25) return; shown = 0;
      const s = [...acc].sort((x, y) => x - y), p90 = s.length ? Math.round(s[Math.floor(s.length * 0.9)]) : 0;
      const col = p90 < 150 ? "#4ade80" : p90 < 400 ? "#fbbf24" : "#f87171";
      live.innerHTML = `<div style="margin-top:6px">镜头抖动 <b style="color:${col}">${p90}</b> <span style="opacity:.6">(&lt;150 稳 · &gt;400 抖)</span></div>
<div>机位 <b>${info.mode}</b> · 镜头臂 ${info.arm.toFixed(2)} · 速度 ${Math.round(info.speed * 3.6)} km/h</div>`;
    },
  };
}
