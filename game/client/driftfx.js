// Item Kart — R5h drift-charge sparks from artist textures (assets/fx/drift1..3.webp: blue short → orange strong →
// purple arcs). Each spark is a short-lived additive billboard born at a rear wheel's contact point, pivoting on the
// texture's bright core (sprite.center) and rotated on screen so the spray points back along the slide; it drifts
// back, grows a little and fades fast (never one big glow locked to the kart). Tier 1 few & short, 2 more & longer,
// 3 wider with arcs. Pooled; no allocation per frame.
export function createDriftFx({ THREE, scene, camera, urls, meta }) {
  const loader = new THREE.TextureLoader(), mats = [], pool = [], live = [];
  urls.forEach((u, i) => { const t = loader.load(u); t.colorSpace = THREE.SRGBColorSpace; mats[i] = t; });
  const REACH = [0.95, 1.35, 1.8], RATE = [0.07, 0.05, 0.04], LIFE = [0.16, 0.2, 0.24];
  const _a = new THREE.Vector3(), _b = new THREE.Vector3();
  function sprite(tier) {
    let s = pool.pop();
    if (!s) { s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); s.renderOrder = 5; s.userData.noOcclude = true; scene.add(s); }
    const M = meta[tier - 1]; s.material.map = mats[tier - 1]; s.material.needsUpdate = true; s.center.set(M.core[0], M.core[1]); s.visible = true; return s;
  }
  /** Per kart per frame. w = [{ x, y, z, ox, oz }] rear-wheel contact points + outward unit vector; back = [bx, bz]. */
  function emit(k, dt, tier, wheels, back, size, quality = 1) {
    if (!tier || !mats[tier - 1]) return;
    k.dfxT = (k.dfxT ?? 0) - dt;
    if (k.dfxT > 0) return;
    k.dfxT = RATE[tier - 1] / Math.max(0.3, quality);
    for (const w of wheels) {
      const s = sprite(tier), M = meta[tier - 1], sp = 2.5 + Math.random() * 2 + tier;
      const P = { s, t: 0, life: LIFE[tier - 1] * (0.8 + Math.random() * 0.4), x: w.x, y: w.y + 0.05, z: w.z,
        vx: back[0] * sp + w.ox * (0.8 + Math.random()), vy: 0.6 + Math.random() * 0.8, vz: back[1] * sp + w.oz * (0.8 + Math.random()),
        dx: back[0] + w.ox * 0.15, dz: back[1] + w.oz * 0.15, scale: (REACH[tier - 1] * size) / M.reach * (0.85 + Math.random() * 0.3), spin: (Math.random() - 0.5) * 0.5, dir: M.dir };
      live.push(P);
    }
  }
  function frame(dt) {
    const aspect = camera.aspect || 1;
    for (let i = live.length - 1; i >= 0; i--) {
      const P = live[i]; P.t += dt; const u = P.t / P.life;
      if (u >= 1) { P.s.visible = false; pool.push(P.s); live.splice(i, 1); continue; }
      P.x += P.vx * dt; P.y += P.vy * dt; P.z += P.vz * dt; P.vx *= 0.9; P.vz *= 0.9;
      const s = P.s; s.position.set(P.x, P.y, P.z); s.scale.setScalar(P.scale * (0.6 + 0.5 * Math.sqrt(u)));
      s.material.opacity = u < 0.15 ? u / 0.15 : (1 - u) * (1 - u) / 0.72;
      _a.set(P.x, P.y, P.z).project(camera); _b.set(P.x + P.dx, P.y + 0.55, P.z + P.dz).project(camera);
      s.material.rotation = Math.atan2(_b.y - _a.y, (_b.x - _a.x) * aspect) - P.dir + P.spin;
    }
  }
  return { emit, frame };
}
