// Item Kart — feel tuner (GDD v1.3 task T2). Shift+T toggles a small panel; the ROOM HOST's changes apply to the
// authoritative server physics for everyone in the room (command `tune`, broadcast as event `tune`); "Copy JSON"
// puts the current values on the clipboard to paste into shared/tuning.js. DO NOT EDIT for theming.
import { TUNE_KEYS, TUNE_DEFAULTS, PRESETS, getTune, setTune, tuneOverrides } from "../shared/tune.js";

/** Panel labels (the key stays in the tooltip and in saved / exported files). */
const LABELS = {
  maxSpeed: "极速", accel: "加速度", steerRate: "转向(低速)", steerHighSpeed: "高速转向保留", "driftTiers.0": "漂移1档用时", "driftTiers.1": "漂移2档用时",
  "driftTiers.2": "漂移3档用时", "driftBoost.0": "1档加速秒", "driftBoost.1": "2档加速秒", "driftBoost.2": "3档加速秒", driftChargeOff: "外打蓄力比例",
  driftSlip: "漂移侧滑", driftSpeedMul: "漂移保速", boostMul: "加速倍率", spurtWindow: "小喷窗口", spurtBoost: "小喷秒", spurtPerfectBoost: "完美小喷秒", spurt2Boost: "双喷秒", landPerfectDeg: "完美落地角度", landPerfectBoost: "完美落地加速秒", driftMinSpeed: "起漂最低速度", driftBoostMul: "漂移加速倍率", jumpBoostMul: "落地加速倍率", landBoost: "落地加速秒",
  "cam.back": "跟车距离", "cam.backSpeed": "随速拉远", "cam.backBoost": "加速拉远", "cam.up": "镜头高度", "cam.upSpeed": "随速抬高", "cam.lookAhead": "看向前方",
  "cam.driftSide": "漂移外摆", "cam.follow": "跟随速度", "cam.yawFollow": "转向跟随", "cam.fov": "基础视野", "cam.fovSpeed": "随速视野", "cam.fovBoost": "加速视野",
  "look.exposure": "曝光", "look.env": "环境光", "look.bloom": "泛光", "look.sat": "饱和度", "look.contrast": "对比度", "look.lift": "暗部提亮",
  "look.vignette": "暗角", "look.ao": "接触阴影", "look.fogNear": "雾起始距离", "look.fogFar": "雾完全遮住距离",
};
/** Mario Kart 8 Deluxe reference: mean brightness / saturation of Nintendo's official course screenshots (beach-type
 *  courses: Toad Harbor, Dolphin Shoals, Sunshine Airport, Water Park) — docs/look/mk8-reference.md. */
const MK8_REF = { lumMean: 0.657, p5: 0.27, p50: 0.684, p95: 0.971, sat: 0.507 };
const REF_SHOTS = [
  ["Toad Harbor", "https://www.nintendo.com/ph/switch/aabp/assets/images/course/detail/2-2.jpg"],
  ["Dolphin Shoals", "https://www.nintendo.com/ph/switch/aabp/assets/images/course/detail/3-2.jpg"],
  ["Sunshine Airport", "https://www.nintendo.com/ph/switch/aabp/assets/images/course/detail/3-1.jpg"],
  ["Water Park", "https://www.nintendo.com/ph/switch/aabp/assets/images/course/detail/1-2.jpg"],
  ["Mario Circuit", "https://www.nintendo.com/ph/switch/aabp/assets/images/course/detail/2-1.jpg"],
];
export function mountTuner({ send, isHost, toast, onLook, measure }) {
  let panel = null;
  const inputs = {};
  const build = () => {
    panel = document.createElement("div");
    panel.className = "k-glass";
    Object.assign(panel.style, { position: "fixed", right: "12px", top: "64px", zIndex: 60, width: "290px", maxHeight: "75vh", overflow: "auto", padding: "12px", fontSize: "12px", pointerEvents: "auto" });
    const head = document.createElement("div");
    head.innerHTML = "<b>调参面板</b> <span style='opacity:.7'>(Shift+T)</span>";
    panel.appendChild(head);
    // one-click presets (host): sends every key of the preset; "保存为默认" then keeps it for new rooms
    const pre = document.createElement("div"); Object.assign(pre.style, { display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "8px" });
    for (const [id, p] of Object.entries(PRESETS)) {
      const b = document.createElement("button"); b.className = "k-btn2"; b.textContent = p.label; b.title = id;
      b.addEventListener("click", () => { if (!isHost()) { toast("只有房主能套用预设"); return; } for (const [key, value] of Object.entries(p.values)) send({ t: "tune", key, value }); toast(`已套用「${p.label}」`); });
      pre.appendChild(b);
    }
    panel.appendChild(pre);
    let group = "";
    for (const [key, [min, max, step]] of Object.entries(TUNE_KEYS)) {
      const g = key.startsWith("cam.") ? "镜头" : key.startsWith("look.") ? "画面" : "手感";
      if (g !== group) { group = g; const h = document.createElement("div"); h.textContent = g; Object.assign(h.style, { marginTop: "12px", fontWeight: "700", opacity: ".85", borderTop: "1px solid rgba(255,255,255,.15)", paddingTop: "6px" }); panel.appendChild(h); }
      const row = document.createElement("label");
      Object.assign(row.style, { display: "grid", gridTemplateColumns: "118px 1fr 44px", gap: "6px", alignItems: "center", marginTop: "6px" });
      const name = document.createElement("span"); name.textContent = LABELS[key] || key; name.title = key;
      const input = document.createElement("input"); input.type = "range"; input.min = min; input.max = max; input.step = step; input.value = getTune(key);
      const val = document.createElement("span"); val.textContent = (+getTune(key)).toFixed(2); val.style.textAlign = "right";
      input.addEventListener("input", () => { val.textContent = (+input.value).toFixed(2); });
      input.addEventListener("change", () => { if (!isHost()) { toast("Only the room host can tune"); input.value = getTune(key); val.textContent = (+getTune(key)).toFixed(2); return; } send({ t: "tune", key, value: +input.value }); });
      inputs[key] = { input, val };
      row.append(name, input, val); panel.appendChild(row);
    }
    // ---- look reference (R3): an official MK8 screenshot over the game (only on this screen) + frame statistics ----
    const ref = document.createElement("div"); Object.assign(ref.style, { marginTop: "12px", borderTop: "1px solid rgba(255,255,255,.15)", paddingTop: "6px" });
    ref.innerHTML = "<b style='opacity:.85'>对照马8</b><div style='opacity:.6;font-size:11px;margin-top:2px'>叠一张马8官方截图对齐镜头和色调（只在你屏幕上显示）；「测画面」把当前画面的亮度、饱和度和马8海滨赛道对比</div>";
    const sel = document.createElement("select"); Object.assign(sel.style, { width: "100%", marginTop: "6px" });
    sel.innerHTML = "<option value=''>（不叠参照图）</option>" + REF_SHOTS.map(([n, u]) => `<option value="${u}">${n}</option>`).join("") + "<option value='file'>本地图片…</option>";
    const op = document.createElement("input"); op.type = "range"; op.min = 0; op.max = 1; op.step = 0.05; op.value = 0.5; op.style.width = "100%";
    let overlay = null;
    const showRef = (url) => {
      if (!url) { overlay?.remove(); overlay = null; return; }
      if (!overlay) { overlay = document.createElement("img"); Object.assign(overlay.style, { position: "fixed", inset: "0", width: "100vw", height: "100vh", objectFit: "cover", pointerEvents: "none", zIndex: 55 }); document.body.appendChild(overlay); }
      overlay.src = url; overlay.style.opacity = op.value;
    };
    sel.addEventListener("change", () => {
      if (sel.value !== "file") { showRef(sel.value); return; }
      const f = document.createElement("input"); f.type = "file"; f.accept = "image/*";
      f.addEventListener("change", () => { const file = f.files?.[0]; if (file) showRef(URL.createObjectURL(file)); });
      f.click();
    });
    op.addEventListener("input", () => { if (overlay) overlay.style.opacity = op.value; });
    const out = document.createElement("div"); Object.assign(out.style, { marginTop: "6px", fontSize: "11px", lineHeight: "1.5" });
    const mb = document.createElement("button"); mb.className = "k-btn2"; mb.textContent = "测画面"; mb.style.marginTop = "6px";
    mb.addEventListener("click", () => {
      if (!measure) return;
      const hide = overlay?.style.display; if (overlay) overlay.style.display = "none"; panel.style.visibility = "hidden";
      const m = measure(); panel.style.visibility = ""; if (overlay) overlay.style.display = hide;
      const row = (label, k) => { const d = m[k] - MK8_REF[k]; return `<div>${label}：<b>${m[k].toFixed(2)}</b> · 马8 ${MK8_REF[k].toFixed(2)} <span style="color:${Math.abs(d) < 0.03 ? "#7f7" : "#fc6"}">${d > 0 ? "+" : ""}${d.toFixed(2)}</span></div>`; };
      out.innerHTML = row("平均亮度", "lumMean") + row("暗部(5%)", "p5") + row("中间调", "p50") + row("亮部(95%)", "p95") + row("饱和度", "sat");
    });
    ref.append(sel, op, mb, out); panel.appendChild(ref);
    // save (host: becomes this game's default for every new room) · reset to shared/tuning.js · export a file
    const bar = document.createElement("div"); Object.assign(bar.style, { display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "10px" });
    const btn = (label, fn) => { const b = document.createElement("button"); b.className = "k-btn2"; b.textContent = label; b.addEventListener("click", fn); bar.appendChild(b); return b; };
    btn("保存为默认", () => {
      if (!isHost()) { toast("只有房主能保存"); return; }
      const note = window.prompt("这次调参的说明（会记进历史，可空）", "") ?? null;
      if (note === null) return;
      send({ t: "tune_save", note });
    });
    btn("恢复默认", () => { if (!isHost()) { toast("只有房主能重置"); return; } if (window.confirm("恢复成 shared/tuning.js 里的数值？（已保存的默认值不受影响，直到下次保存）")) send({ t: "tune_reset" }); });
    btn("导出文件", () => {
      const all = {}; for (const k of Object.keys(TUNE_KEYS)) all[k] = +(+getTune(k)).toFixed(3);
      const changed = tuneOverrides();
      const lines = Object.entries(changed).map(([k, v]) => `//   ${k}: ${+(+TUNE_DEFAULTS[k]).toFixed(3)} → ${+(+v).toFixed(3)}`);
      const file = { exportedAt: new Date().toISOString(), changed, all, tuningJsNotes: lines };
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: "application/json" }));
      a.download = `kart-tune-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      toast(`已导出（改动 ${Object.keys(changed).length} 项）`);
    });
    btn("复制 JSON", async () => { const out = tuneOverrides(); try { await navigator.clipboard.writeText(JSON.stringify(out, null, 2)); toast("已复制改动的参数"); } catch { console.log("tune", out); toast("见控制台"); } });
    panel.appendChild(bar);
    document.body.appendChild(panel);
  };
  window.addEventListener("keydown", (ev) => {
    if (ev.key !== "T" || !ev.shiftKey || ev.target?.tagName === "INPUT" || ev.target?.tagName === "TEXTAREA") return;
    if (!panel) build(); else panel.hidden = !panel.hidden;
  });
  /** A `tune` event from the server: mirror it locally (client prediction reads PHYS) and on the slider. */
  return (ev) => {
    if (ev.t === "tune_saved") { toast(`${ev.by} 保存了调参（改动 ${ev.n} 项），之后开的房间都用这套`); return; }
    if (ev.t === "tune_reset") { toast("已恢复默认数值"); return; }
    if (setTune(ev.key, ev.value) && inputs[ev.key]) { inputs[ev.key].input.value = ev.value; inputs[ev.key].val.textContent = (+ev.value).toFixed(2); }
    if (String(ev.key).startsWith("look.")) onLook?.();
  };
}
