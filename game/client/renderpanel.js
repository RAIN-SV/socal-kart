// 11/10 d: RENDER PANEL — a private tool for tuning the look by eye (Shift+L, or ?render=1). Everything is live, kept in
// this browser (localStorage) and exportable as a JSON style preset — the seed of a template "style file".
// Global: sun / sky light, exposure + tone mapping, shadows, post (bloom, grade, vignette, AO), fog.
// Per material group (tagged where objects are built, mesh.userData.rg): kart, driver, soft (plants / cloth / wood /
// stone), plastic (painted toys), metal, road, ground (sand / grass / seabed), water, landmark.
import { LOOK_T } from "../shared/tune.js";
const KEY = "pg.render.v2";   // v2 (11/10 e): the stored values are only YOUR changes on top of STYLE_DEFAULT
export const GROUPS = { kart: "赛车", driver: "车手", soft: "软质道具(植物/布/木/石)", plastic: "塑料道具", metal: "金属件", road: "路面", ground: "沙地/草地/海底", water: "水面", landmark: "地标" };
const MAT = { rough: ["粗糙度", 0, 1, 0.01], metal: ["金属度", 0, 1, 0.01], env: ["环境反射", 0, 3, 0.05], bright: ["亮度", 0.3, 1.8, 0.01], sat: ["饱和度(纯色)", 0, 2, 0.01], emit: ["自发光", 0, 1, 0.01] };
const GLOBAL = {
  "光照": { sunMul: ["太阳强度 ×", 0, 3, 0.02, 1], sunColor: ["太阳颜色", "color", "#fff4e6"], sunElev: ["太阳高度角°", 5, 85, 1, null], hemiMul: ["天空光 ×", 0, 3, 0.02, 1], hemiSky: ["天空光颜色", "color", null], hemiGround: ["地面反光颜色", "color", null] },
  "曝光与色调": { exposure: ["曝光 ×", 0.4, 2, 0.01, null, "look"], tone: ["色调映射", ["Neutral", "ACES", "AgX", "Reinhard", "Linear"], null], sat: ["饱和度 ×", 0.4, 1.8, 0.01, null, "look"], contrast: ["对比度 ×", 0.6, 1.5, 0.01, null, "look"], lift: ["暗部提亮", 0, 0.25, 0.005, null, "look"], warm: ["冷暖(−冷 +暖)", -0.2, 0.2, 0.005, 0] },
  "阴影": { shadowOn: ["阴影开", "bool", true], shadowI: ["阴影浓度", 0, 1, 0.01, 1], shadowR: ["阴影柔和", 0, 8, 0.1, null], shadowMap: ["阴影清晰度", [512, 1024, 2048, 4096], null] },
  "后处理": { bloom: ["泛光 ×", 0, 4, 0.05, null, "look"], threshold: ["泛光阈值", 0.3, 2, 0.01, null], vignette: ["暗角 ×", 0, 2, 0.05, null, "look"], ao: ["接触阴影(AO) ×", 0, 2, 0.05, null, "look"], env: ["环境光(HDRI) ×", 0, 2.5, 0.05, null, "look"] },
  "雾": { fogNear: ["雾起点 ×", 0.2, 3, 0.05, null, "look"], fogFar: ["雾终点 ×", 0.3, 3, 0.05, null, "look"], fogColor: ["雾颜色", "color", null] },
};
export function mountRenderPanel({ THREE, scene, renderer, sun, hemi, polish, refreshTod, sunBase, presets = {}, defaults = {}, getTod = () => "day" }) {
  let hemiRef = hemi ? hemi.intensity : 1;
  // U = this browser's own changes; S = what is applied = the time of day's default look + U
  let U = {}; try { U = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { U = {}; }
  U.mat ||= {};
  let S = {}, curTod = null;
  const recompute = () => { curTod = getTod(); const d = defaults[curTod] || {}; const mat = {};
    for (const g of new Set([...Object.keys(d.mat || {}), ...Object.keys(U.mat || {})])) mat[g] = { ...(d.mat?.[g] || {}), ...(U.mat?.[g] || {}) };
    S = { ...d, ...U, mat }; };
  recompute();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(U)); } catch { /* private mode */ } recompute(); };
  const lookKeys = Object.values(GLOBAL).flatMap((g) => Object.entries(g)).filter(([, d]) => d[5] === "look").map(([k]) => k);
  const LOOK0 = Object.fromEntries(lookKeys.map((k) => [k, LOOK_T[k]]));
  const TONE = { Neutral: THREE.NeutralToneMapping, ACES: THREE.ACESFilmicToneMapping, AgX: THREE.AgXToneMapping, Reinhard: THREE.ReinhardToneMapping, Linear: THREE.LinearToneMapping };
  const TONE0 = renderer.toneMapping;
  function applyLook() {
    for (const k of lookKeys) LOOK_T[k] = S[k] ?? LOOK0[k];
    LOOK_T.threshold = S.threshold ?? null; LOOK_T.warm = S.warm ?? 0;
    renderer.toneMapping = S.tone ? TONE[S.tone] : TONE0;
    polish?.applyLook?.(); refreshTod?.(); if (hemi) hemiRef = hemi.intensity;
  }
  // per frame (time of day / camera code reset these every frame or on change)
  const _d = new THREE.Vector3(), _c = new THREE.Color();
  function frame() {
    if (getTod() !== curTod) { recompute(); applyAll(); }   // day ↔ night: swap the default look
    if (S.sunMul != null) sun.intensity = (sunBase ? sunBase() : sun.intensity) * S.sunMul;
    if (S.sunColor) sun.color.set(S.sunColor);
    if (S.sunElev != null) { _d.subVectors(sun.position, sun.target.position); const L = _d.length() || 100, az = Math.atan2(_d.z, _d.x), e = (S.sunElev * Math.PI) / 180; sun.position.set(sun.target.position.x + Math.cos(e) * Math.cos(az) * L, sun.target.position.y + Math.sin(e) * L, sun.target.position.z + Math.cos(e) * Math.sin(az) * L); }
    if (hemi) { if (S.hemiMul != null) hemi.intensity = hemiRef * S.hemiMul; if (S.hemiSky) hemi.color.set(S.hemiSky); if (S.hemiGround) hemi.groundColor.set(S.hemiGround); }
    renderer.shadowMap.enabled = S.shadowOn !== false;
    if (sun.shadow) { if (S.shadowI != null && "intensity" in sun.shadow) sun.shadow.intensity = S.shadowI; if (S.shadowR != null) sun.shadow.radius = S.shadowR;
      if (S.shadowMap && sun.shadow.mapSize.x !== +S.shadowMap) { sun.shadow.mapSize.set(+S.shadowMap, +S.shadowMap); sun.shadow.map?.dispose(); sun.shadow.map = null; } }
    if (S.fogColor && scene.fog) scene.fog.color.set(S.fogColor);
  }
  // material groups: originals kept on the material, the panel values replace them (absolute)
  function applyMats() {
    scene.traverse((o) => {
      const g = o.userData?.rg; if (!g || !o.material) return;
      const P = S.mat[g]; if (!P && !o.userData.rgTouched) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (!m) continue;
        const b = (m.userData.rgBase ||= { r: m.roughness, mt: m.metalness, e: m.envMapIntensity, c: m.color ? m.color.clone() : null, em: m.emissiveIntensity, emc: m.emissive ? m.emissive.clone() : null });
        const p = P || {};
        if (m.roughness != null) m.roughness = p.rough ?? b.r;
        if (m.isMeshPhongMaterial) { b.sh ??= m.shininess; m.shininess = p.rough != null ? (1 - p.rough) * 150 : b.sh; }
        if (m.metalness != null) m.metalness = p.metal ?? b.mt;
        if (m.envMapIntensity != null) m.envMapIntensity = p.env ?? b.e;
        if (m.color && b.c) { m.color.copy(b.c); if (p.sat != null) { const hsl = {}; m.color.getHSL(hsl); m.color.setHSL(hsl.h, Math.min(1, hsl.s * p.sat), hsl.l); } if (p.bright != null) m.color.multiplyScalar(p.bright); }
        if (m.emissive) { if (p.emit) { m.emissive.copy(b.c || _c.set(0xffffff)); m.emissiveIntensity = p.emit; } else if (b.emc) { m.emissive.copy(b.emc); m.emissiveIntensity = b.em; } }
        m.needsUpdate = false;
      }
      o.userData.rgTouched = true;
    });
  }
  function groupBase(g) {   // averages of the original values (slider start points)
    const acc = { rough: [], metal: [], env: [] };
    scene.traverse((o) => { if (o.userData?.rg !== g || !o.material) return; for (const m of [].concat(o.material)) { const b = m.userData.rgBase || { r: m.roughness, mt: m.metalness, e: m.envMapIntensity }; if (b.r != null) acc.rough.push(b.r); if (b.mt != null) acc.metal.push(b.mt); if (b.e != null) acc.env.push(b.e); } });
    const avg = (a, d) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : d);
    return { rough: avg(acc.rough, 0.6), metal: avg(acc.metal, 0), env: avg(acc.env, 1), bright: 1, sat: 1, emit: 0 };
  }
  // ---- the panel ----
  const el = document.createElement("div"); el.id = "rpanel";
  el.style.cssText = "position:fixed;right:12px;top:12px;bottom:12px;width:330px;z-index:5000;display:none;overflow:auto;padding:12px 14px;border-radius:16px;background:rgba(248,243,231,.97);color:#1F2E3A;font:13px/1.35 -apple-system,'PingFang SC',system-ui,sans-serif;box-shadow:0 20px 50px rgba(0,0,0,.35);pointer-events:auto";
  document.body.appendChild(el);
  const fmt = (v) => (typeof v === "number" ? (Math.abs(v) >= 10 ? v.toFixed(0) : v.toFixed(2)) : String(v));
  function row(label, def, get, set) {
    const [lab, a, b, step] = def, r = document.createElement("label"); r.style.cssText = "display:grid;grid-template-columns:118px 1fr 44px;gap:6px;align-items:center;margin:4px 0";
    let inp;
    if (a === "color") { inp = document.createElement("input"); inp.type = "color"; inp.value = get() || def[2] || "#ffffff"; inp.oninput = () => set(inp.value); }
    else if (a === "bool") { inp = document.createElement("input"); inp.type = "checkbox"; inp.checked = get() ?? def[2]; inp.onchange = () => set(inp.checked); }
    else if (Array.isArray(a)) { inp = document.createElement("select"); for (const o of a) { const op = document.createElement("option"); op.value = op.textContent = o; inp.appendChild(op); } inp.value = get() ?? a[0]; inp.onchange = () => set(inp.value); }
    else { inp = document.createElement("input"); inp.type = "range"; inp.min = a; inp.max = b; inp.step = step; inp.value = get(); inp.oninput = () => { set(+inp.value); out.textContent = fmt(+inp.value); }; }
    const out = document.createElement("span"); out.style.cssText = "text-align:right;font-variant-numeric:tabular-nums;opacity:.7"; out.textContent = typeof a === "number" ? fmt(+inp.value) : "";
    r.append(Object.assign(document.createElement("span"), { textContent: lab }), inp, out); return r;
  }
  function section(title, open) { const d = document.createElement("details"); d.open = !!open; d.style.cssText = "border-top:1px solid rgba(31,46,58,.1);padding:6px 0"; const s = document.createElement("summary"); s.textContent = title; s.style.cssText = "font-weight:700;cursor:pointer;margin:2px 0"; d.appendChild(s); return d; }
  function build() {
    el.innerHTML = "";
    const head = document.createElement("div"); head.style.cssText = "display:flex;justify-content:space-between;align-items:center;margin-bottom:6px";
    head.innerHTML = `<b style="font-size:15px">渲染参数</b><span style="opacity:.55">Shift+L 开关</span>`; el.appendChild(head);
    const bar = document.createElement("div"); bar.style.cssText = "display:flex;flex-wrap:wrap;gap:6px;margin-bottom:6px";
    const btn = (t, f) => { const b = document.createElement("button"); b.textContent = t; b.style.cssText = "border:0;border-radius:999px;padding:5px 11px;background:rgba(31,46,58,.08);color:#1F2E3A;cursor:pointer;font:600 12px inherit"; b.onclick = f; bar.appendChild(b); };
    btn("导出 JSON", () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(S, null, 1)], { type: "application/json" })); a.download = "render-style.json"; a.click(); });
    btn("导入", () => { const i = document.createElement("input"); i.type = "file"; i.accept = ".json"; i.onchange = async () => { try { U = JSON.parse(await i.files[0].text()); U.mat ||= {}; save(); applyAll(); build(); } catch { /* bad file */ } }; i.click(); });
    btn("复制", () => navigator.clipboard?.writeText(JSON.stringify(S)));
    btn("全部重置", () => { U = { mat: {} }; save(); applyAll(); build(); });   // back to the default look
    for (const [id, p] of Object.entries(presets)) btn(p.label, () => { U = JSON.parse(JSON.stringify(p.values)); U.mat ||= {}; save(); applyAll(); build(); });
    el.appendChild(bar);
    for (const [title, defs] of Object.entries(GLOBAL)) {
      const sec = section(title, title === "光照");
      for (const [k, def] of Object.entries(defs)) sec.appendChild(row(k, def, () => S[k] ?? (def[5] === "look" ? LOOK0[k] : def[4] ?? def[2] ?? null) ?? (sun && k === "sunElev" ? 45 : 0), (v) => { U[k] = v; save(); applyLook(); }));
      el.appendChild(sec);
    }
    const mh = document.createElement("div"); mh.style.cssText = "font-weight:800;margin:10px 0 2px"; mh.textContent = "材质分组"; el.appendChild(mh);
    for (const [g, name] of Object.entries(GROUPS)) {
      const sec = section(name, false), base = groupBase(g);
      for (const [k, def] of Object.entries(MAT)) sec.appendChild(row(k, def, () => S.mat[g]?.[k] ?? base[k], (v) => { ((U.mat ||= {})[g] ||= {})[k] = v; save(); applyMats(); }));
      const rs = document.createElement("button"); rs.textContent = "恢复本组"; rs.style.cssText = "border:0;border-radius:8px;padding:3px 9px;margin-top:4px;background:rgba(31,46,58,.08);cursor:pointer"; rs.onclick = () => { delete U.mat?.[g]; save(); applyMats(); build(); }; sec.appendChild(rs);
      el.appendChild(sec);
    }
  }
  function applyAll() { applyLook(); applyMats(); }
  const toggle = () => { const on = el.style.display === "none"; if (on) build(); el.style.display = on ? "block" : "none"; };
  const isShiftL = (e) => e.shiftKey && (e.code === "KeyL" || e.keyCode === 76 || e.key === "L" || e.key === "l");   // IME / odd layouts: accept any of the three
  window.addEventListener("keydown", (e) => { if (isShiftL(e) && !/INPUT|SELECT|TEXTAREA/.test(e.target?.tagName || "")) { e.preventDefault(); e.stopPropagation(); toggle(); } }, true);
  window.__renderPanel = { toggle };   // the LAN host page forwards its own Shift+L here (see playground-server/src/lan.ts)
  let topQ = ""; try { topQ = window.top.location.search; } catch { /* cross-origin host page */ }
  let pending = false; try { pending = localStorage.getItem("pg.render.pending") === "1"; localStorage.removeItem("pg.render.pending"); } catch { /* private mode */ }
  if (pending || /[?&]render=1/.test(location.search + topQ)) setTimeout(() => { if (el.style.display === "none") toggle(); }, 1500);   // Shift+L pressed on the lobby page, or …&render=1 in the link
  setTimeout(applyAll, 1200); setInterval(applyMats, 2500);   // props keep loading for a while: new meshes pick the group values up
  return { frame, applyAll };
}
