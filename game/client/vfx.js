// Item Kart — R5 "realistic, flashy" effects layer: shader exhaust flames (two pipes per kart, flickering noise,
// idle / boost / drift-tier / rush colors) and persistent tyre marks on the road (drift, hard braking, rocket-start
// wheelspin, landings) that fade out. Everything is pooled: one flame material, one skid-mark mesh for all karts.
//   const vfx = createVfx({ THREE, scene });
//   k.exhaust = vfx.exhaust(body, size)  → k.exhaust.update(state, now)   state: 0 off · 1 idle · 2 boost · 3 rush · 4..6 drift tier glow
//   vfx.skid(key, x, y, z, yaw, width, strength)  — call every frame for a wheel that should mark the road; vfx.update(dt)

const FLAME_VS = `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FLAME_FS = `
uniform float uTime; uniform vec3 uCore; uniform vec3 uOuter; uniform float uPower; uniform float uSeed;
varying vec2 vUv;
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() {
  float along = vUv.y;                       // 0 at the pipe, 1 at the tip
  float t = uTime * 14.0 + uSeed * 7.0;
  float n = n2(vec2(vUv.x * 4.0, along * 5.0 - t)) * 0.65 + n2(vec2(vUv.x * 9.0, along * 11.0 - t * 1.7)) * 0.35;
  float width = mix(0.5, 0.08, pow(along, 0.8)) * (0.75 + 0.5 * n);
  float d = abs(vUv.x - 0.5);
  float body = smoothstep(width, width * 0.25, d);
  float fade = pow(1.0 - along, 1.4);
  float a = body * fade * (0.55 + 0.75 * n) * uPower;
  vec3 col = mix(uCore, uOuter, clamp(along * 1.6 + d * 2.0 - 0.2 + n * 0.25, 0.0, 1.0));
  col += vec3(1.0) * smoothstep(0.12, 0.0, d) * (1.0 - along) * 0.6;   // white-hot core
  gl_FragColor = vec4(col * a * 2.2, a);
}`;
const PALETTE = {
  1: [0x9fd8ff, 0x2a6dff, 0.35, 0.45],   // idle: small blue
  2: [0xe9fbff, 0x2fb8ff, 1.0, 1.25],    // boost: long cyan-white
  3: [0xfff1c4, 0xff6a1a, 1.15, 1.6],    // rush: big orange
  4: [0xe6f6ff, 0x4aa8ff, 0.7, 0.8],     // drift tier 1 blue
  5: [0xfff1d6, 0xff9a2e, 0.85, 0.95],   // tier 2 orange
  6: [0xfde6ff, 0xc455ff, 1.0, 1.1],     // tier 3 purple
};

export function createVfx({ THREE, scene, maxMarks = 3200 }) {
  // ---- exhaust flames ----
  const planeGeo = (() => {
    const g = new THREE.PlaneGeometry(0.42, 1.4, 1, 6); g.translate(0, -0.7, 0); g.rotateX(Math.PI / 2);   // base at the pipe, extends to −z
    const g2 = g.clone(); g2.rotateZ(Math.PI / 2);
    const pos = [...g.attributes.position.array, ...g2.attributes.position.array], uv = [...g.attributes.uv.array, ...g2.attributes.uv.array];
    const idx = [...g.index.array, ...g2.index.array.map((i) => i + g.attributes.position.count)];
    const m = new THREE.BufferGeometry(); m.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); m.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); m.setIndex(idx);
    // uv.y runs 1 → 0 from the base to the tip in PlaneGeometry: flip so 0 = pipe
    const u = m.attributes.uv; for (let i = 0; i < u.count; i++) u.setY(i, 1 - u.getY(i));
    return m;
  })();
  const flames = [];
  function exhaust(body, size = 1) {
    const mats = [], meshes = [];
    for (const sx of [-0.32, 0.32]) {
      const mat = new THREE.ShaderMaterial({ vertexShader: FLAME_VS, fragmentShader: FLAME_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: { uTime: { value: 0 }, uCore: { value: new THREE.Color() }, uOuter: { value: new THREE.Color() }, uPower: { value: 0 }, uSeed: { value: Math.random() } } });
      const m = new THREE.Mesh(planeGeo, mat); m.position.set(sx, 0.42, -0.98); m.visible = false; m.renderOrder = 5; m.frustumCulled = false;
      body.add(m); mats.push(mat); meshes.push(m);
    }
    let shown = 0, len = 0;
    const api = {
      update(state, now) {
        const P = PALETTE[state];
        const want = P ? P[3] : 0;
        len += (want - len) * 0.25;
        if (len < 0.03) { if (shown) { for (const m of meshes) m.visible = false; shown = 0; } return; }
        shown = 1;
        for (let i = 0; i < 2; i++) {
          const m = meshes[i], u = mats[i].uniforms; m.visible = true;
          const fl = 0.85 + 0.15 * Math.sin(now * 53 + i * 2.1) + 0.08 * Math.sin(now * 91 + i);
          m.scale.set(1, len * fl, 1);
          u.uTime.value = now; if (P) { u.uCore.value.setHex(P[0]); u.uOuter.value.setHex(P[1]); u.uPower.value = P[2]; }
        }
      },
      dispose() { for (const m of meshes) { m.parent?.remove(m); m.material.dispose(); } },
    };
    flames.push(api);
    return api;
  }

  // ---- tyre marks: one quad strip pool ----
  const pos = new Float32Array(maxMarks * 4 * 3), col = new Float32Array(maxMarks * 4 * 4), born = new Float32Array(maxMarks), strength = new Float32Array(maxMarks);
  const idx = new Uint32Array(maxMarks * 6);
  for (let q = 0; q < maxMarks; q++) { const v = q * 4, o = q * 6; idx[o] = v; idx[o + 1] = v + 2; idx[o + 2] = v + 1; idx[o + 3] = v + 1; idx[o + 4] = v + 2; idx[o + 5] = v + 3; }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  const skidMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, fog: true });
  const skidMesh = new THREE.Mesh(geo, skidMat); skidMesh.frustumCulled = false; skidMesh.renderOrder = 1; scene.add(skidMesh);
  let head = 0, clock = 0, fadeT = 0;
  const last = new Map();   // key → { x, y, z, lx, lz, t }
  const LIFE = 7;
  function skid(key, x, y, z, yaw, width, s) {
    const L = last.get(key);
    const lx = Math.cos(yaw) * width / 2, lz = -Math.sin(yaw) * width / 2;   // kart-right vector × half width
    if (!L || clock - L.t > 0.12) { last.set(key, { x, y, z, lx, lz, t: clock }); return; }
    const d = Math.hypot(x - L.x, z - L.z);
    if (d < 0.35) { L.t = clock; return; }
    if (d > 4) { last.set(key, { x, y, z, lx, lz, t: clock }); return; }
    const q = head; head = (head + 1) % maxMarks;
    const p = q * 12;
    pos[p] = L.x - L.lx; pos[p + 1] = L.y; pos[p + 2] = L.z - L.lz;
    pos[p + 3] = L.x + L.lx; pos[p + 4] = L.y; pos[p + 5] = L.z + L.lz;
    pos[p + 6] = x - lx; pos[p + 7] = y; pos[p + 8] = z - lz;
    pos[p + 9] = x + lx; pos[p + 10] = y; pos[p + 11] = z + lz;
    born[q] = clock; strength[q] = s;
    paint(q, 1);
    L.x = x; L.y = y; L.z = z; L.lx = lx; L.lz = lz; L.t = clock;
    geo.attributes.position.needsUpdate = true;
  }
  function paint(q, life) {
    const a = strength[q] * 0.6 * life, c = q * 16;
    for (let v = 0; v < 4; v++) { col[c + v * 4] = 0.05; col[c + v * 4 + 1] = 0.05; col[c + v * 4 + 2] = 0.06; col[c + v * 4 + 3] = a; }
    geo.attributes.color.needsUpdate = true;
  }
  function update(dt) {
    clock += dt; fadeT += dt;
    if (fadeT > 0.25) {   // fade old marks 4×/s (cheap: alpha only)
      fadeT = 0;
      for (let q = 0; q < maxMarks; q++) { if (!strength[q]) continue; const age = clock - born[q]; if (age > LIFE) { strength[q] = 0; paint(q, 0); } else if (age > LIFE * 0.6) paint(q, 1 - (age - LIFE * 0.6) / (LIFE * 0.4)); }
    }
  }
  function clear() { strength.fill(0); col.fill(0); geo.attributes.color.needsUpdate = true; last.clear(); }
  return { exhaust, skid, update, clear };
}
