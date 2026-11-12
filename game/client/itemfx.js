// Item Kart — R5 item effects that match the HUD icons (assets/hud/*): the icon itself rides the projectile / sits
// on the trap as a soft billboard, the held item floats behind each kart (Mario Kart style), using an item pops the
// icon out of the kart, and every item has its own particle signature in the icon's palette. Pooled sprites + the
// engine's instanced particles (fx.js) — no per-frame allocation. Techniques after three.quarks / three-nebula
// (billboard emitters, trails, sprite pops) without adding a library.
export function createItemFx({ THREE, scene, fx, ICON, SKIN, MODEL = {}, loadModel = null }) {
  // R5e: an item skin may carry a 3D `model` (assets/items/*.glb, artist/Meshy): it then replaces the icon billboard on the
  // projectile / trap / held item (the icon stays for the HUD and the use-pop). Normalized to unit size, centred, pooled.
  const tpl = {}, mpool = {};
  for (const [k, url] of Object.entries(MODEL)) if (loadModel) loadModel(url).then((src) => {
    src.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(src), c = b.getCenter(new THREE.Vector3()), sz = b.getSize(new THREE.Vector3());
    const s = 1 / Math.max(sz.x, sz.y, sz.z, 1e-3); src.scale.multiplyScalar(s); src.position.sub(c.multiplyScalar(s));
    const g = new THREE.Group(); g.add(src); g.traverse((o) => { o.userData.noOcclude = true; if (o.isMesh) o.castShadow = false; }); tpl[k] = g;
  }).catch((e) => console.warn("item model", url, e));
  const mUsed = [];
  function takeModel(kind, x, y, z, size) {
    const t = tpl[kind]; if (!t) return null;
    const P = mpool[kind] || (mpool[kind] = []);
    let m = P.find((o) => !o.userData.busy);
    if (!m) { m = t.clone(true); m.userData.noOcclude = true; scene.add(m); P.push(m); }
    m.userData.busy = true; m.visible = true; m.position.set(x, y, z); m.scale.setScalar(size); m.rotation.set(0, 0, 0); mUsed.push(m); return m;
  }
  const lastPos = new Map();   // shot id → previous position (heading of the homing gull)
  const loader = new THREE.TextureLoader(), tex = {};
  const texOf = (k) => { if (!ICON[k]) return null; if (!tex[k]) { const t = loader.load(ICON[k]); t.colorSpace = THREE.SRGBColorSpace; tex[k] = t; } return tex[k]; };
  const pool = [];
  function sprite() {
    let s = pool.find((x) => !x.userData.busy);
    if (!s) { s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false })); s.renderOrder = 6; s.userData.noOcclude = true; scene.add(s); pool.push(s); }
    s.userData.busy = true; s.visible = true; return s;
  }
  const frameUsed = [];
  function take(kind, x, y, z, size, rot = 0, opacity = 1) {
    const t = texOf(kind); if (!t) return null;
    const s = sprite(); s.material.map !== t && ((s.material.map = t), (s.material.needsUpdate = true));
    s.material.rotation = rot; s.material.opacity = opacity; s.position.set(x, y, z); s.scale.setScalar(size); frameUsed.push(s); return s;
  }
  const pops = [];   // { kind, x, y, z, t }
  const bolts = [];  // { line, t }
  /** Every frame: projectiles, traps, held items. shots / traps = snapshot rows; karts = [{ x, y, z, yaw, item, roll, mine, size }] */
  function frame(now, dt, shots, traps, karts, quality = 1) {
    for (const s of frameUsed) { s.userData.busy = false; s.visible = false; } frameUsed.length = 0;
    for (const m of mUsed) { m.userData.busy = false; m.visible = false; } mUsed.length = 0;
    const seenShots = new Set();
    for (const r of shots) {
      const kind = r[5] ? "homing" : "shot";
      const m = takeModel(kind, r[1], r[2] + 0.5, r[3], kind === "homing" ? 1.9 : 1.5);
      let s = null;
      if (m) {
        const lp = lastPos.get(r[0]); seenShots.add(r[0]);
        const yaw = lp && (Math.abs(r[1] - lp[0]) + Math.abs(r[3] - lp[1]) > 1e-3) ? Math.atan2(r[1] - lp[0], r[3] - lp[1]) : (lp ? lp[2] : 0);
        lastPos.set(r[0], [r[1], r[3], yaw]);
        if (kind === "homing") { m.rotation.set(0, yaw, Math.sin(now * 10 + r[0]) * 0.35); m.position.y += Math.sin(now * 8 + r[0]) * 0.15; }   // the gull banks and flaps along its path
        else m.rotation.set(0.3, now * 11 + r[0], 0);   // the taco spins like a frisbee
        s = m;
      } else s = take(kind, r[1], r[2] + 0.2, r[3], 1.5, now * (kind === "shot" ? 9 : 0) + r[0]);
      if (s && Math.random() < 0.7 * quality) fx.sparks([r[1], r[2] + 0.2, r[3]], { count: 1, color: kind === "homing" ? 0xff5a7a : 0xffb347, speed: 1.2, size: 0.12, life: 0.35, gravity: 0, stretch: 2 });
    }
    for (const r of traps) {
      const bomb = !!r[5], pulse = bomb ? 1 + 0.18 * Math.abs(Math.sin(now * 12 + r[0])) : 1 + 0.06 * Math.sin(now * 4 + r[0]);
      const m = takeModel(bomb ? "bomb" : "trap", r[1], r[2] + 0.7 + (bomb ? 0 : 0.12 * Math.sin(now * 3 + r[0])), r[3], 1.45 * pulse);
      if (m) m.rotation.set(0, (bomb ? now * 1.5 : Math.sin(now * 1.3 + r[0]) * 0.5) + r[0], bomb ? 0 : Math.sin(now * 2 + r[0]) * 0.12);   // the jellyfish sways, the beach-ball bomb rolls on the spot
      else take(bomb ? "bomb" : "trap", r[1], r[2] + 0.75, r[3], 1.6 * pulse, Math.sin(now * 2 + r[0]) * 0.15);
      if (bomb && Math.random() < 0.6 * quality) fx.sparks([r[1], r[2] + 1.5, r[3]], { count: 1, color: 0xffd34d, speed: 2.5, size: 0.08, life: 0.3, gravity: 4 });   // the fuse
    }
    for (const k of karts) {
      if (!k.item || k.roll) continue;
      const b = 0.08 * Math.sin(now * 3 + k.x), back = 1.5 * k.size, fx0 = Math.sin(k.yaw), fz0 = Math.cos(k.yaw);
      const hx = k.x - fx0 * back, hy = k.y + 1.6 * k.size + b, hz = k.z - fz0 * back;
      const m = takeModel(k.item, hx, hy, hz, k.mine ? 0.7 : 0.9);
      if (m) m.rotation.set(0, k.yaw + now * 1.2, 0);
      else take(k.item, hx, hy, hz, k.mine ? 0.75 : 1.0, 0, k.mine ? 0.55 : 0.95);   // the held item (MK: behind the kart)
    }
    if (lastPos.size > seenShots.size + 16) for (const id of lastPos.keys()) if (!seenShots.has(id)) lastPos.delete(id);
    for (let i = pops.length - 1; i >= 0; i--) {
      const p = pops[i]; p.t += dt; const u = p.t / 0.55;
      if (u >= 1) { pops.splice(i, 1); continue; }
      take(p.kind, p.x, p.y + 1.2 + u * 1.6, p.z, 1.2 + u * 1.6, 0, 1 - u * u);
    }
    for (let i = bolts.length - 1; i >= 0; i--) { const b = bolts[i]; b.t += dt; b.line.material.opacity = Math.max(0, 1 - b.t / 0.35); if (b.t > 0.35) { scene.remove(b.line); b.line.geometry.dispose(); bolts.splice(i, 1); } }
  }
  /** An item was used at p by a kart. */
  function use(kind, p) {
    if (!p) return;
    const [x, y, z] = p; pops.push({ kind, x, y, z, t: 0 });
    const C = SKIN(kind);
    switch (kind) {
      case "boost": case "tri": case "duo":
        fx.burst([x, y + 0.6, z], { count: 18, color: C, size: 0.14, speed: 6, spread: 0.7, gravity: 9, life: 0.6 });   // splash of juice
        fx.burst([x, y + 0.6, z], { count: 8, color: 0xffb347, size: 0.12, speed: 5, gravity: 9, life: 0.55 });
        fx.ring([x, y + 0.1, z], { radius: 3.2, color: C, ms: 380 }); break;
      case "shot": case "homing": fx.burst([x, y + 0.8, z], { count: 10, color: kind === "homing" ? 0xffffff : 0xffb347, size: 0.14, speed: 4, life: 0.4 }); break;
      case "trap": fx.burst([x, y + 0.4, z], { count: 12, color: 0xff8ad8, size: 0.16, speed: 3, gravity: 4, life: 0.6 }); break;
      case "bomb": fx.burst([x, y + 0.8, z], { count: 10, color: 0x444455, size: 0.2, speed: 3, life: 0.5 }); break;
      case "shield": fx.ring([x, y + 0.6, z], { radius: 2.6, color: C, ms: 420 }); fx.burst([x, y + 0.8, z], { count: 16, color: 0xd8fbff, size: 0.12, speed: 3, gravity: -2, life: 0.8 }); break;   // bubbles rising
      case "mega": fx.ring([x, y + 0.2, z], { radius: 5, color: C, ms: 520 }); fx.confetti?.([x, y + 1.5, z], { count: 50 }); break;
      case "ink": fx.smoke([x, y + 1, z], { count: 10, color: 0x2a1a44, size: 1.4, speed: 4, life: 1.0, alpha: 0.75 }); break;
      case "ghost": fx.smoke([x, y + 0.8, z], { count: 14, color: 0xc9b6ff, size: 1.6, speed: 2, life: 1.2, alpha: 0.5 }); break;
      case "zap": fx.ring([x, y + 0.2, z], { radius: 6, color: 0xffe14d, ms: 400 }); break;
      case "rush": fx.burst([x, y + 0.8, z], { count: 24, color: 0xff9a3c, size: 0.1, speed: 9, spread: 0.3, gravity: 0, life: 0.5, stretch: 4 }); break;
    }
  }
  /** Lightning from the sky onto a kart (zap), jagged, fades in 0.35 s. */
  function bolt(p) {
    const [x, y, z] = p, pts = [], n = 9;
    for (let i = 0; i <= n; i++) { const u = i / n; pts.push(new THREE.Vector3(x + (i && i < n ? (Math.random() - 0.5) * 2.2 : 0), y + 26 * (1 - u) + 0.6, z + (i && i < n ? (Math.random() - 0.5) * 2.2 : 0))); }
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xfff6a8, transparent: true, depthWrite: false }));
    line.renderOrder = 7; scene.add(line); bolts.push({ line, t: 0 });
    fx.burst([x, y + 0.8, z], { count: 20, color: 0xffe14d, size: 0.12, speed: 7, life: 0.4 });
  }
  /** Per kart per frame: lingering looks (ghost mist, mega ring sparkle, rush wind). */
  function aura(e, x, y, z, quality) {
    if (e.ghost && Math.random() < 0.35 * quality) fx.smoke([x + (Math.random() - 0.5) * 1.5, y + 0.6, z + (Math.random() - 0.5) * 1.5], { count: 1, color: 0xd9ccff, size: 1.1, speed: 0.6, life: 0.9, alpha: 0.35 });
    if (e.mega && Math.random() < 0.4 * quality) fx.sparks([x, y + 2.2, z], { count: 1, color: 0xffd34d, speed: 3, size: 0.12, life: 0.4, gravity: 3 });
    if (e.ink && Math.random() < 0.2 * quality) fx.smoke([x, y + 1.6, z], { count: 1, color: 0x2a1a44, size: 0.7, speed: 0.6, life: 0.6, alpha: 0.5 });
  }
  return { frame, use, bolt, aura, texOf };
}
