// Item Kart — weather (GDD v1.3 "one-sentence weather": a wish track's spec.weather, or a track's `weather` in
// shared/theme.js): rain, snow, petals, leaves, fireflies, fog. One draw call, particles live in a box that follows
// the camera, counts scale with the quality tier. DO NOT EDIT for theming.
import * as THREE from "three";

const KINDS = {
  clear: null,
  fog: { fog: 0.45 },
  rain: { n: 1500, fall: 24, drift: 1.5, size: 0, color: 0xb8c8e8, opacity: 0.42, fog: 0.72, lines: true },
  snow: { n: 1100, fall: 1.7, drift: 1.1, size: 0.2, color: 0xffffff, opacity: 0.95, fog: 0.75 },
  petals: { n: 700, fall: 1.2, drift: 1.8, size: 0.24, color: 0xffb3d1, opacity: 0.95, fog: 1, colors: [0xffb3d1, 0xffd6e6, 0xff8fbd] },
  leaves: { n: 650, fall: 1.5, drift: 2.0, size: 0.28, color: 0xe08a2e, opacity: 0.95, fog: 1, colors: [0xe08a2e, 0xc8501e, 0xf2c14e, 0x9c5a2a] },
  fireflies: { n: 420, fall: 0, drift: 0.6, size: 0.26, color: 0xdcff7a, opacity: 1, fog: 1, glow: true },
};
export const WEATHER_KINDS = Object.keys(KINDS);
const BOX = { x: 44, y: 20, z: 44 };

function dot() {
  const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d");
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.45, "rgba(255,255,255,.85)"); r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** createWeather({ scene, camera }) → { set(kind, tier), update(dt), kind, fogMul } */
export function createWeather({ scene, camera }) {
  let kind = "clear", obj = null, P = null, V = null, C = null, base = null, n = 0, cfg = null, t = 0;
  const tex = dot();
  function clear() { if (obj) { scene.remove(obj); obj.geometry.dispose(); obj.material.dispose(); obj = null; } }
  function set(next = "clear", tier = "high") {
    next = KINDS[next] !== undefined ? next : "clear";
    clear(); kind = next; cfg = KINDS[next];
    if (!cfg || !cfg.n) return;
    n = Math.round(cfg.n * (tier === "low" ? 0.3 : tier === "medium" ? 0.6 : 1));
    const per = cfg.lines ? 2 : 1;
    P = new Float32Array(n * per * 3); V = new Float32Array(n * 3); base = new Float32Array(n);
    const cam = camera.position, col = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const x = cam.x + (Math.random() - 0.5) * BOX.x, y = cfg.glow ? 0.4 + Math.random() * 4 : cam.y + (Math.random() - 0.3) * BOX.y, z = cam.z + (Math.random() - 0.5) * BOX.z;
      for (let k = 0; k < per; k++) { P[(i * per + k) * 3] = x; P[(i * per + k) * 3 + 1] = y - k * 0.7; P[(i * per + k) * 3 + 2] = z; }
      V[i * 3] = (Math.random() - 0.5) * cfg.drift; V[i * 3 + 1] = -cfg.fall * (0.75 + Math.random() * 0.5); V[i * 3 + 2] = (Math.random() - 0.5) * cfg.drift;
      base[i] = Math.random() * 6.283;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(P, 3));
    if (cfg.colors || cfg.glow) {
      C = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { col.setHex(cfg.colors ? cfg.colors[i % cfg.colors.length] : cfg.color); C[i * 3] = col.r; C[i * 3 + 1] = col.g; C[i * 3 + 2] = col.b; }
      g.setAttribute("color", new THREE.BufferAttribute(C, 3));
    } else C = null;
    if (cfg.lines) obj = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: cfg.color, transparent: true, opacity: cfg.opacity, depthWrite: false, fog: true }));
    else obj = new THREE.Points(g, new THREE.PointsMaterial({ size: cfg.size, map: tex, color: C ? 0xffffff : cfg.color, vertexColors: !!C, transparent: true, opacity: cfg.opacity, depthWrite: false, sizeAttenuation: true, blending: cfg.glow ? THREE.AdditiveBlending : THREE.NormalBlending, fog: !cfg.glow }));
    obj.frustumCulled = false; obj.renderOrder = 5; scene.add(obj);
  }
  function update(dt) {
    if (!obj) return;
    t += dt;
    const cam = camera.position, per = cfg.lines ? 2 : 1, hx = BOX.x / 2, hz = BOX.z / 2, wind = Math.sin(t * 0.3) * 0.6;
    for (let i = 0; i < n; i++) {
      const o = i * per * 3;
      let x = P[o] + (V[i * 3] + (cfg.lines ? 0 : Math.sin(t * 1.3 + base[i]) * cfg.drift * 0.6) + wind) * dt;
      let y = P[o + 1] + (cfg.glow ? Math.sin(t * 0.9 + base[i]) * 0.35 : V[i * 3 + 1]) * dt;
      let z = P[o + 2] + (V[i * 3 + 2] + (cfg.lines ? 0 : Math.cos(t * 1.1 + base[i]) * cfg.drift * 0.6)) * dt;
      // wrap around the camera (the box follows it)
      if (x - cam.x > hx) x -= BOX.x; else if (cam.x - x > hx) x += BOX.x;
      if (z - cam.z > hz) z -= BOX.z; else if (cam.z - z > hz) z += BOX.z;
      if (!cfg.glow) { if (y < cam.y - BOX.y * 0.35) y += BOX.y; else if (y > cam.y + BOX.y * 0.65) y -= BOX.y; }
      P[o] = x; P[o + 1] = y; P[o + 2] = z;
      if (per === 2) { P[o + 3] = x - V[i * 3] * 0.03; P[o + 4] = y + 0.7; P[o + 5] = z - V[i * 3 + 2] * 0.03; }
      if (cfg.glow && C) { const b = 0.5 + 0.5 * Math.sin(t * 2.2 + base[i] * 3); C[i * 3] = 0.86 * b; C[i * 3 + 1] = b; C[i * 3 + 2] = 0.48 * b; }
    }
    obj.geometry.attributes.position.needsUpdate = true;
    if (cfg.glow && C) obj.geometry.attributes.color.needsUpdate = true;
  }
  return { set, update, get kind() { return kind; }, get fogMul() { return KINDS[kind]?.fog ?? 1; } };
}
