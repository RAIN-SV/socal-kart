// Item Kart — item VFX v2 (artist package 道具特效_v2, 11/05): four single RGBA shapes, whole-image UV, no atlas cells.
//   boost_plume_mask  ONE persistent plume per kart while boost / rush is on (rush = same plume, orange + longer),
//                     rooted at the kart's tail, streaming along −forward, two crossed narrow planes (no camera sprite)
//   impact_burst_mask one short flash per confirmed hit (warm yellow) / per explosion (warm orange, bigger)
//   puff_mask         ≤3 puffs after an explosion, ≤2 pale puffs when ghost mode starts / ends
//   ink_screen_single ONE ink blot on YOUR screen (DOM, above the 3D view, under the HUD), refreshed not stacked
// World VFX: depthTest on, depthWrite off, normal alpha (no additive washing). Pooled; nothing allocated per frame.
export function createVfx2({ THREE, scene, url }) {
  const L = new THREE.TextureLoader(), tex = {};
  const T = (k) => tex[k] || (tex[k] = (() => { const t = L.load(url(`${k}.png`)); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t; })());
  const KART_L = 2.1, KART_W = 1.4;
  // ---- A. plume: geometry in kart-local space, root at the origin, tail along −Z (the kart's back) ----
  // image: root at v_img 0.235, tail at 0.81 (manifest), visible width 0.31 of the image
  function plumeGeo(axis) {
    const g = new THREE.PlaneGeometry(1, 1);   // x ∈ [−.5,.5], y ∈ [−.5,.5]; uv v=1 at the top (= image top)
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = (y - 0.5) + 0.235;   // top edge → +0.235 (above the root, transparent), bottom → −0.765
      if (axis === "v") p.setXYZ(i, 0, x, z); else p.setXYZ(i, x, 0, z);
    }
    p.needsUpdate = true; g.computeBoundingSphere(); return g;
  }
  const PG = { v: plumeGeo("v"), h: plumeGeo("h") };
  function plume(k, on, rush, now, dt) {
    let P = k.v2plume;
    if (!P && !on) return;
    if (!P) {
      const mat = new THREE.MeshBasicMaterial({ map: T("boost_plume_mask"), color: 0x5ef1ff, transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0 });
      const g = new THREE.Group(); g.add(new THREE.Mesh(PG.v, mat), new THREE.Mesh(PG.h, mat));
      g.position.set(0, 0.42, -KART_L * 0.5); g.traverse((o) => { o.userData.noOcclude = true; o.renderOrder = 4; });
      k.root.add(g); P = k.v2plume = { g, mat, a: 0, len: 0, col: new THREE.Color(0x5ef1ff) };
    }
    P.a += ((on ? 1 : 0) - P.a) * Math.min(1, dt / (on ? 0.08 : 0.14));
    if (P.a < 0.01 && !on) { P.g.visible = false; P.a = 0; return; }
    P.g.visible = true;
    const wantLen = (rush ? 0.7 : 0.55) * KART_L, wantW = (rush ? 0.2 : 0.17) * KART_W;   // the upper end of the spec ranges (a kart is short)
    P.len += (wantLen - P.len) * Math.min(1, dt * 10);
    const vis = P.len * (1 + 0.08 * Math.sin(now * Math.PI * 2 * 5)), H = vis / 0.575, sx = wantW / (0.31 * H);
    P.g.scale.set(H * sx, H * sx, H);   // x (width) / y (height of the vertical sheet) narrow, z along the plume
    P.mat.color.lerp(P.col.setHex(rush ? 0xff9a3c : 0x5ef1ff), Math.min(1, dt * 12));
    P.mat.opacity = 0.85 * P.a;
  }
  // ---- C/D/G. one-shot sprites (impact flash, puffs) from a small pool ----
  const pool = [], live = [];
  function sprite(key, pos, { color = 0xffffff, size = 1, grow = 1.4, ms = 180, opacity = 0.9, vel = [0, 0, 0] } = {}) {
    let s = pool.pop();
    if (!s) { s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, depthTest: true })); s.userData.noOcclude = true; s.renderOrder = 5; scene.add(s); }
    s.material.map = T(key); s.material.color.setHex(color); s.material.opacity = opacity; s.material.needsUpdate = true; s.visible = true;
    s.position.set(pos[0], pos[1], pos[2]); s.scale.setScalar(size);
    live.push({ s, t: 0, ms, size, grow, opacity, vel }); return s;
  }
  const impact = (p, { color = 0xffd23f, diam = 0.35 * KART_W, ms = 180 } = {}) => sprite("impact_burst_mask", p, { color, size: diam / 0.55, grow: 1.35, ms, opacity: 0.95 });   // 0.55 = visible share of the image
  function explosion(p, r = 6) {
    impact([p[0], p[1] + 0.8, p[2]], { color: 0xff9a3c, diam: Math.min(4.5, r * 0.6), ms: 240 });
    for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + Math.random(); sprite("puff_mask", [p[0], p[1] + 0.9, p[2]], { color: i ? 0xe8e4dc : 0xf4efdf, size: 1.6, grow: 1.8, ms: 550, opacity: 0.7, vel: [Math.cos(a) * 1.8, 1.2, Math.sin(a) * 1.8] }); }
  }
  function ghostPuff(p) { for (let i = 0; i < 2; i++) sprite("puff_mask", [p[0] + (i ? 0.4 : -0.4), p[1] + 0.35, p[2]], { color: 0xc9d8ff, size: 1.7, grow: 1.6, ms: 450, opacity: 0.3, vel: [(i ? 0.6 : -0.6), 0.4, 0] }); }
  function frame(dt) {
    for (let i = live.length - 1; i >= 0; i--) {
      const L0 = live[i]; L0.t += dt * 1000; const k = Math.min(1, L0.t / L0.ms);
      L0.s.scale.setScalar(L0.size * (1 + (L0.grow - 1) * (1 - (1 - Math.min(1, L0.t / 80)) ** 2) * (k < 1 ? 1 : 1)));
      L0.s.material.opacity = L0.opacity * (k < 0.45 ? 1 : 1 - (k - 0.45) / 0.55);
      L0.s.position.x += L0.vel[0] * dt; L0.s.position.y += L0.vel[1] * dt; L0.s.position.z += L0.vel[2] * dt;
      if (k >= 1) { L0.s.visible = false; pool.push(L0.s); live.splice(i, 1); }
    }
  }
  // ---- B. ink: one blot on this screen ----
  let inkEl = null, inkOn = false, inkT = 0;
  function layoutInk() {
    if (!inkEl) return;
    const vw = innerWidth, vh = innerHeight, bw = 0.9238, bh = 0.5645;   // visible bbox share of the 1024² image (manifest)
    const s = Math.min((0.58 * vw) / bw, (0.48 * vh) / bh);   // contain: the visible blot ≤ 58 % wide, ≤ 48 % high
    const cx = 0.037 + bw / 2, cy = 0.243 + bh / 2;   // visible centre inside the image
    inkEl.style.width = inkEl.style.height = s + "px";
    inkEl.style.left = (0.5 * vw - cx * s) + "px"; inkEl.style.top = (0.47 * vh - cy * s) + "px";
  }
  function ink(on) {
    if (on === inkOn) return; inkOn = on;
    if (!inkEl) { inkEl = document.createElement("img"); inkEl.src = url("ink_screen_single.png"); inkEl.alt = ""; inkEl.style.cssText = "position:fixed;z-index:3;pointer-events:none;opacity:0;transform:scale(.9);transition:opacity .1s,transform .1s"; document.body.appendChild(inkEl); addEventListener("resize", layoutInk); }
    layoutInk(); clearTimeout(inkT);
    if (on) { inkEl.style.transition = "opacity .1s, transform .1s"; inkEl.style.opacity = "1"; inkEl.style.transform = "scale(1)"; }
    else { inkEl.style.transition = "opacity .35s, transform .35s"; inkEl.style.opacity = "0"; inkEl.style.transform = `translateY(${(0.02 * innerHeight).toFixed(0)}px)`; inkT = setTimeout(() => { if (!inkOn) inkEl.style.transform = "scale(.9)"; }, 400); }
  }
  for (const k of ["boost_plume_mask", "impact_burst_mask", "puff_mask"]) T(k);   // preload
  return { plume, impact, explosion, ghostPuff, ink, frame };
}
