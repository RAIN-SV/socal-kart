// Item Kart — R5o artist VFX atlases (道具特效_首批贴图_v1): six 2×2 sprite sheets in assets/fx/atlas_<name>.webp.
// Each cell is its own sprite (NOT an animation strip): the code scales, spins, fades and moves it. Glows use additive
// blending; smoke, ink and fog use normal alpha blending (never the same additive pass). Sampling stays inside each
// cell (a small inset), so neighbours never bleed in when mip-mapped.
//
//   boost  0 cyan boost flame · 1 orange rush flame · 2 speed arc · 3 Santa-Ana wind swirl
//   hit    0 hit star · 1 smoke puff · 2 shock ring · 3 explosion fireball
//   shield 0 bubble ring · 1 shield shards · 2 sparkle · 3 grow beam
//   ink    0 radial blot · 1 dripping blot · 2 diagonal splash · 3 round blot   (screen overlay, DOM)
//   ghost  0 mist puff · 1 mist wisp · 2 mist swirl · 3 small fading puffs
//   storm  0 main bolt · 1 forked arc · 2 wave splash · 3 water shock ring
const NAMES = ["boost", "hit", "shield", "ink", "ghost", "storm"];
const CELL = [[0, 0.5], [0.5, 0.5], [0, 0], [0.5, 0]];   // TL, TR, BL, BR as uv offsets (flipY textures)
const INSET = 0.006;

export function createAtlasFx({ THREE, scene, base = "../assets/fx" }) {
  const loader = new THREE.TextureLoader(), atlas = {}, cellTex = {};
  for (const n of NAMES) {
    atlas[n] = null;
    loader.load(`${base}/atlas_${n}.webp`, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; atlas[n] = t; }, undefined, () => { atlas[n] = false; });
  }
  const url = (n) => `${base}/atlas_${n}.webp`;
  function tex(n, c) {
    const key = n + c; if (cellTex[key]) return cellTex[key];
    const a = atlas[n]; if (!a) return null;
    const t = a.clone(); t.repeat.set(0.5 - 2 * INSET, 0.5 - 2 * INSET); t.offset.set(CELL[c][0] + INSET, CELL[c][1] + INSET); t.needsUpdate = true;
    return (cellTex[key] = t);
  }
  const live = [], pool = [], MAX = 160, _v = new THREE.Vector3();
  /** One sprite from atlas n, cell c at p ([x, y, z] or Vector3). size m, grow = end size ×, life s, spin rad/s, rise
   *  m/s, add = additive glow, flat = lies on the ground (a ring), follow = an Object3D it rides with, rot = start angle. */
  function spawn(n, c, p, { size = 2, grow = 1.4, life = 0.5, spin = 0, rise = 0, add = true, opacity = 1, flat = false, follow = null, rot = 0, fadeIn = 0.06, vel = null } = {}) {
    const map = tex(n, c); if (!map || live.length >= MAX) return null;
    let s = pool.pop();
    if (!s || s.userData.flat !== flat) {
      if (flat) { s = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })); s.rotation.x = -Math.PI / 2; }
      else s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }));
      s.userData.flat = flat; s.userData.noParty = true; s.userData.noOcclude = true; s.renderOrder = 6; s.frustumCulled = false;
    }
    const m = s.material; m.map = map; m.blending = add ? THREE.AdditiveBlending : THREE.NormalBlending; m.opacity = 0; m.needsUpdate = true; m.fog = !add;
    if (p.isVector3) s.position.copy(p); else s.position.set(p[0], p[1], p[2]);
    if (flat) s.rotation.z = rot; else m.rotation = rot;
    s.scale.setScalar(size); s.visible = true; scene.add(s);
    live.push({ s, t: 0, life, size, grow, spin, rise, opacity, fadeIn, follow, off: follow ? s.position.clone().sub(follow.getWorldPosition(_v)) : null, vel: vel ? new THREE.Vector3(...vel) : null, flat });
    return s;
  }
  function frame(dt) {
    for (let i = live.length - 1; i >= 0; i--) {
      const L = live[i]; L.t += dt; const u = Math.min(1, L.t / L.life), s = L.s;
      if (u >= 1) { s.visible = false; scene.remove(s); live.splice(i, 1); pool.push(s); continue; }
      const e = 1 - (1 - u) * (1 - u);   // ease-out growth
      s.scale.setScalar(L.size * (1 + (L.grow - 1) * e));
      s.material.opacity = L.opacity * Math.min(1, L.t / L.fadeIn) * (1 - u * u);
      if (L.flat) s.rotation.z += L.spin * dt; else s.material.rotation += L.spin * dt;
      if (L.follow) s.position.copy(L.follow.getWorldPosition(_v)).add(L.off);
      if (L.vel) s.position.addScaledVector(L.vel, dt);
      s.position.y += L.rise * dt;
    }
  }
  const P = (p, dy = 0) => (p.isVector3 ? [p.x, p.y + dy, p.z] : [p[0], p[1] + dy, p[2]]);
  // ---- composed effects (the art notes: one shared kit, combined per item) ----
  const api = {
    spawn, frame, ready: (n) => !!atlas[n],
    /** an item hit: star + shock ring + a little smoke */
    hit(p, k = 1) { spawn("hit", 0, P(p, 0.6), { size: 1.6 * k, grow: 1.6, life: 0.32, spin: 4 }); spawn("hit", 2, P(p, 0.15), { size: 1.4 * k, grow: 3, life: 0.4, flat: true }); spawn("hit", 1, P(p, 0.5), { size: 1.6 * k, grow: 1.8, life: 0.7, add: false, rise: 0.8, opacity: 0.85 }); },
    /** a bomb / beach-ball blast: fireball, star, wide ring, smoke */
    explosion(p, r = 6) { spawn("hit", 3, P(p, 1.2), { size: r * 0.7, grow: 1.6, life: 0.45, spin: 1.5 }); spawn("hit", 0, P(p, 1.4), { size: r * 0.45, grow: 1.8, life: 0.25 }); spawn("hit", 2, P(p, 0.1), { size: r * 0.5, grow: 2.4, life: 0.5, flat: true }); for (let i = 0; i < 3; i++) spawn("hit", 1, [P(p)[0] + (Math.random() - 0.5) * 2, P(p)[1] + 1, P(p)[2] + (Math.random() - 0.5) * 2], { size: r * 0.35, grow: 2, life: 1.1, add: false, rise: 1.2, opacity: 0.8, rot: Math.random() * 6 }); },
    /** boost: a flame tongue + a speed arc behind the kart (tint: 0 cyan boost, 1 orange rush) */
    boost(root, kind = 0) { if (!root) return; root.updateMatrixWorld(); const b = new THREE.Vector3(0, 0.5, -1.4).applyMatrix4(root.matrixWorld); spawn("boost", kind ? 1 : 0, b, { size: 1.6, grow: 1.3, life: 0.35, follow: root }); spawn("boost", 2, new THREE.Vector3(1.2, 1, -0.6).applyMatrix4(root.matrixWorld), { size: 1.8, grow: 1.2, life: 0.3, follow: root }); },
    /** rush (Santa-Ana wind): a swirl around the kart */
    wind(root) { if (!root) return; spawn("boost", 3, root.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 1, 0)), { size: 3.2, grow: 1.3, life: 0.6, spin: 6, follow: root, opacity: 0.85 }); },
    /** shield up / popped */
    shieldOn(root) { if (!root) return; spawn("shield", 0, root.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 1, 0)), { size: 3.2, grow: 1.1, life: 0.5, follow: root, opacity: 0.9 }); spawn("shield", 2, root.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0.8, 2, 0)), { size: 1, grow: 1.6, life: 0.4, spin: 3 }); },
    shieldPop(p) { spawn("shield", 1, P(p, 1), { size: 3, grow: 1.8, life: 0.45, spin: 2 }); spawn("shield", 2, P(p, 1.2), { size: 1.6, grow: 2, life: 0.3 }); },
    /** mega: a rising beam + sparkles */
    grow(root) { if (!root) return; spawn("shield", 3, root.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 1.8, 0)), { size: 4, grow: 1.4, life: 0.7, follow: root }); },
    /** ghost: in / out puffs, and a wisp now and then while it lasts */
    ghostPuff(p, out = false) { spawn("ghost", out ? 3 : 0, P(p, 1), { size: 3, grow: 1.6, life: 0.8, add: false, opacity: 0.8 }); spawn("ghost", 2, P(p, 1.1), { size: 2.6, grow: 1.4, life: 0.7, spin: 3, add: false, opacity: 0.7 }); },
    ghostWisp(p) { spawn("ghost", 1, [P(p)[0] + (Math.random() - 0.5) * 1.5, P(p)[1] + 1, P(p)[2] + (Math.random() - 0.5) * 1.5], { size: 1.3, grow: 1.5, life: 0.9, add: false, rise: 0.6, opacity: 0.55, rot: Math.random() * 6 }); },
    /** zap / storm: bolt from the sky + forked arcs + a water shock ring */
    storm(p) { spawn("storm", 0, P(p, 3.2), { size: 5, grow: 1.05, life: 0.28 }); spawn("storm", 1, P(p, 1.2), { size: 2.6, grow: 1.3, life: 0.3, rot: Math.random() * 6 }); spawn("storm", 3, P(p, 0.15), { size: 2.5, grow: 2.6, life: 0.5, flat: true, spin: 1 }); spawn("storm", 2, P(p, 0.8), { size: 2, grow: 1.4, life: 0.5, add: false }); },
    /** a bumper / generic splash of water */
    splash(p) { spawn("storm", 2, P(p, 0.7), { size: 2.2, grow: 1.5, life: 0.5, add: false }); spawn("storm", 3, P(p, 0.1), { size: 2, grow: 2.4, life: 0.45, flat: true }); },
  };
  // ---- ink on YOUR screen: DOM blots cut from the ink atlas (normal blending), keep the centre readable ----
  let inkEl = null;
  api.inkScreen = (sec = 3) => {
    if (atlas.ink === false) return false;
    if (!inkEl) { inkEl = document.createElement("div"); inkEl.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:9;overflow:hidden"; document.body.appendChild(inkEl); }
    inkEl.innerHTML = ""; const spots = [[8, 12, 34], [64, 6, 30], [4, 58, 30], [70, 60, 32], [36, 72, 22]];
    spots.forEach(([x, y, w], i) => {
      const c = i % 4, d = document.createElement("div");
      d.style.cssText = `position:absolute;left:${x}%;top:${y}%;width:${w}vmin;height:${w}vmin;background:url(${url("ink")}) ${CELL[c][0] ? "100%" : "0"} ${CELL[c][1] ? "0" : "100%"}/200% 200% no-repeat;transform:scale(.2) rotate(${i * 67}deg);opacity:0;transition:transform .18s cubic-bezier(.2,1.6,.4,1) ${i * 0.05}s,opacity .15s ${i * 0.05}s`;
      inkEl.appendChild(d); requestAnimationFrame(() => { d.style.transform = `scale(1) rotate(${i * 67}deg)`; d.style.opacity = "0.92"; });
    });
    clearTimeout(api._inkT); api._inkT = setTimeout(() => { for (const d of inkEl.children) { d.style.transition = "opacity .6s"; d.style.opacity = "0"; } }, sec * 1000);
    return true;
  };
  return api;
}
