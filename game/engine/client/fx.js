// Game feel ("juice") for every game: pooled particles, hit flashes, camera shake, screen effects and floating text.
// One instanced mesh for all particles + one for shockwave rings (2 draw calls total), no per-frame allocations.
//
//   import { createFx } from "../engine/client/fx.js";
//   const fx = createFx({ scene, camera, style: STYLE });        // after createApp
//   fx.burst([x, y, z], { count: 24, color: 0xffa23a, speed: 6, shape: "sphere" });
//   fx.sparks(pos); fx.smoke(pos); fx.debris(pos, { color }); fx.confetti(pos, { count: 80 });
//   fx.ring(pos, { radius: 3, color: 0xfff1a8 });                // expanding shockwave on the ground
//   const h = fx.trail(() => kart.position, { every: 0.03, preset: "smoke" }); h.stop();
//   fx.flash(playerRoot, { color: 0xffffff, ms: 90 });            // emissive hit flash, restored after ms
//   fx.shake(0.4);                                               // trauma: accumulates, decays, shake = trauma²
//   fx.screenFlash("#fff", 80); fx.vignette(0.6); fx.hitDirection([x, y, z]); fx.hitMarker({ big: headshot });
//   fx.popup([x, y, z], "-25", { color: "#ff5252" }); fx.popup(null, "OUT!", { size: 48 });
//   app.onFrame((dt) => { view.update(dt, ...); fx.update(dt); });   // fx.update AFTER the game placed the camera
//
// Camera shake is added to camera.position right before the render (scene.onBeforeRender) and removed right after
// it (scene.onAfterRender), so a game that sets camera.position every frame — or never — is never disturbed.
// `fx.cameraOffset` is the offset of the current frame (read-only, e.g. for a viewmodel).
import * as THREE from "three";

const STRIDE = 20;
// slot layout: 0-2 pos, 3-5 vel, 6 life, 7 maxLife, 8 size, 9-11 rgb, 12 gravity, 13 drag, 14 spin, 15 spinSpeed, 16 curve, 17 alpha, 18 stretch, 19 seed
const CSS = `
#pg-fx{position:fixed;inset:0;pointer-events:none;z-index:9;overflow:hidden;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
#pg-fx .pg-fx-flash{position:absolute;inset:0;opacity:0;background:#fff;transition:opacity .12s ease-out}
#pg-fx .pg-fx-vig{position:absolute;inset:0;opacity:0;box-shadow:inset 0 0 160px rgba(255,24,24,.85)}
#pg-fx .pg-fx-dir{position:absolute;left:50%;top:50%;width:150px;height:150px;margin:-75px 0 0 -75px;border-radius:50%;border:6px solid transparent;border-top-color:rgba(255,64,64,.95);opacity:0;box-sizing:border-box}
#pg-fx .pg-fx-hm{position:absolute;left:50%;top:50%;width:0;height:0;opacity:0;transition:opacity .08s}
#pg-fx .pg-fx-hm i{position:absolute;left:-14px;top:-1.5px;width:28px;height:3px;background:#ff5252;box-shadow:0 0 2px #000}
#pg-fx .pg-fx-hm i.a{transform:rotate(45deg)}#pg-fx .pg-fx-hm i.b{transform:rotate(-45deg)}
#pg-fx .pg-fx-pop{position:absolute;left:0;top:0;font-weight:900;color:#fff;white-space:nowrap;text-shadow:0 2px 2px rgba(0,0,0,.8),0 0 6px rgba(0,0,0,.5);opacity:0;will-change:transform,opacity;letter-spacing:.02em}
#pg-fx[data-style=toon] .pg-fx-pop{-webkit-text-stroke:1.5px #101018;paint-order:stroke fill;text-shadow:3px 3px 0 #101018}
#pg-fx[data-style=pbr] .pg-fx-pop{font-weight:700;text-shadow:0 1px 3px rgba(0,0,0,.9)}
`;
const PRESETS = {
  sparks:   { count: 18, color: 0xffd36b, size: 0.09, speed: 7, spread: 0.9, gravity: 14, life: 0.45, shape: "sphere", curve: "shrink", stretch: 2.2, drag: 1.5, vary: 0.5 },
  smoke:    { count: 10, color: 0xb8b8b8, size: 0.6, speed: 1.4, spread: 0.6, gravity: -1.2, life: 1.0, shape: "up", curve: "grow", drag: 2.5, alpha: 0.5, vary: 0.4 },
  debris:   { count: 14, color: 0xa0a0a0, size: 0.16, speed: 5, spread: 0.8, gravity: 18, life: 0.9, shape: "up", curve: "shrink", drag: 0.4, spin: 9, vary: 0.5 },
  confetti: { count: 80, color: null, size: 0.14, speed: 7, spread: 0.7, gravity: 4, life: 2.6, shape: "up", curve: "shrink", drag: 2.0, spin: 12, vary: 0.4, stretch: 1.8 },
  explosion:{ count: 36, color: 0xffa23a, size: 0.32, speed: 6, spread: 1, gravity: 2, life: 0.6, shape: "sphere", curve: "pop", drag: 3, vary: 0.5 },
  puff:     { count: 6, color: 0xfff0c0, size: 0.14, speed: 2.5, spread: 1, gravity: 1, life: 0.25, shape: "sphere", curve: "shrink", drag: 4, vary: 0.4 },
  sparkle:  { count: 16, color: 0xfff6a8, size: 0.1, speed: 2.2, spread: 1, gravity: -2, life: 0.8, shape: "sphere", curve: "pop", drag: 2, vary: 0.5 },
};
const CONFETTI = [0xff5252, 0x448aff, 0x69f0ae, 0xffd740, 0xe040fb, 0x40c4ff, 0xff6e40, 0xffffff];
const CURVE = { shrink: 0, grow: 1, pop: 2, flat: 3 };

/** createFx({ scene, camera, style, maxParticles = 2000, maxRings = 32, maxPopups = 24, container }) */
export function createFx({ scene, camera, style = "lowpoly", maxParticles = 2000, maxRings = 32, maxPopups = 24, container = document.body, particles = null } = {}) {
  // particles: "soft" = camera-facing round soft quads whatever the style (a game can opt out of the lowpoly cubes)
  const quads = particles === "soft" || style === "toon" || style === "pbr";
  const soft = particles === "soft" || style === "pbr";

  // ---- particles: one InstancedMesh, per-instance colour + alpha, compacted every frame
  const N = maxParticles;
  const data = new Float32Array(N * STRIDE);
  let head = 0, alive = 0;
  const geo = quads ? new THREE.PlaneGeometry(1, 1) : new THREE.BoxGeometry(1, 1, 1);
  const alphaAttr = new THREE.InstancedBufferAttribute(new Float32Array(N), 1);
  alphaAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute("aAlpha", alphaAttr);
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, fog: false, side: quads ? THREE.DoubleSide : THREE.FrontSide, map: quads ? particleTexture(soft) : null, alphaTest: soft ? 0.02 : quads ? 0.4 : 0 });
  withInstanceAlpha(mat, "pg-fx-particle");
  const mesh = new THREE.InstancedMesh(geo, mat, N);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3);
  mesh.instanceColor.setUsage(THREE.DynamicDrawUsage); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.count = 0; mesh.frustumCulled = false; mesh.renderOrder = 5; mesh.castShadow = false; mesh.receiveShadow = false;
  scene.add(mesh);

  // ---- rings: one InstancedMesh of flat rings (expanding shockwaves)
  const RN = maxRings;
  const rings = new Float32Array(RN * 12); // 0-2 pos, 3 radius, 4 life, 5 maxLife, 6-8 rgb, 9 mode (0 flat, 1 billboard), 10 width, 11 alpha
  let ringHead = 0;
  const ringGeo = new THREE.RingGeometry(0.82, 1, 48); ringGeo.rotateX(-Math.PI / 2);
  const ringAlpha = new THREE.InstancedBufferAttribute(new Float32Array(RN), 1); ringAlpha.setUsage(THREE.DynamicDrawUsage);
  ringGeo.setAttribute("aAlpha", ringAlpha);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
  withInstanceAlpha(ringMat, "pg-fx-ring");
  const ringMesh = new THREE.InstancedMesh(ringGeo, ringMat, RN);
  ringMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(RN * 3), 3);
  ringMesh.instanceColor.setUsage(THREE.DynamicDrawUsage); ringMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  ringMesh.count = 0; ringMesh.frustumCulled = false; ringMesh.renderOrder = 4;
  scene.add(ringMesh);

  // ---- temps
  const v = new THREE.Vector3(), d = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), right = new THREE.Vector3(), fwd = new THREE.Vector3();
  const q = new THREE.Quaternion(), qSpin = new THREE.Quaternion(), e = new THREE.Euler(), m4 = new THREE.Matrix4(), s3 = new THREE.Vector3(), col = new THREE.Color();
  const camPos = new THREE.Vector3(), camQ = new THREE.Quaternion();
  const zAxis = new THREE.Vector3(0, 0, 1);
  const readPos = (p, out) => {
    if (!p) return out.set(0, 0, 0);
    if (p.isVector3 || typeof p.x === "number") return out.set(p.x, p.y || 0, p.z);
    return out.set(p[0] || 0, p[1] || 0, p[2] || 0);
  };
  const rnd = () => Math.random();

  function emitOne(x, y, z, o) {
    const i = head; head = (head + 1) % N;
    const b = i * STRIDE;
    if (data[b + 6] > 0) alive--; // overwrote a live one (oldest-first)
    alive++;
    const sp = o.speed * (1 - o.vary * rnd());
    const shape = o.shape;
    if (shape === "sphere") { d.set(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1).normalize(); }
    else if (shape === "ring") { const a = rnd() * Math.PI * 2; d.set(Math.cos(a), 0.15 * (rnd() - 0.5), Math.sin(a)); }
    else { // cone around dir (up = cone around +y)
      const base = shape === "up" ? up : o.dir;
      const a = rnd() * Math.PI * 2, r = o.spread * rnd();
      right.crossVectors(base, Math.abs(base.y) > 0.9 ? zAxis : up).normalize(); fwd.crossVectors(right, base).normalize();
      d.copy(base).addScaledVector(right, Math.cos(a) * r).addScaledVector(fwd, Math.sin(a) * r).normalize();
    }
    data[b] = x; data[b + 1] = y; data[b + 2] = z;
    data[b + 3] = d.x * sp; data[b + 4] = d.y * sp; data[b + 5] = d.z * sp;
    data[b + 6] = data[b + 7] = o.life * (1 - o.vary * 0.6 * rnd());
    data[b + 8] = o.size * (1 - o.vary * 0.5 * rnd());
    if (o.color == null) col.setHex(CONFETTI[(i * 7) % CONFETTI.length]); else col.set(o.color);
    data[b + 9] = col.r; data[b + 10] = col.g; data[b + 11] = col.b;
    data[b + 12] = o.gravity; data[b + 13] = o.drag; data[b + 14] = rnd() * 6.28; data[b + 15] = o.spin * (rnd() - 0.5) * 2;
    data[b + 16] = CURVE[o.curve] ?? 0; data[b + 17] = o.alpha; data[b + 18] = o.stretch; data[b + 19] = rnd();
  }
  const DEFAULTS = { count: 12, color: 0xffffff, size: 0.15, speed: 4, spread: 0.8, gravity: 8, life: 0.6, shape: "sphere", curve: "shrink", drag: 1, spin: 6, vary: 0.4, alpha: 1, stretch: 1 };
  const opt = { ...DEFAULTS, dir: new THREE.Vector3(0, 1, 0) };
  function resolve(preset, o) {
    const p = PRESETS[preset] || PRESETS.sparks;
    for (const k in DEFAULTS) opt[k] = o && o[k] !== undefined ? o[k] : p[k] !== undefined ? p[k] : DEFAULTS[k];
    if (o && o.dir) readPos(o.dir, opt.dir).normalize(); else opt.dir.set(0, 1, 0);
    if (o && o.shape === undefined && o.dir) opt.shape = "cone";
    return opt;
  }
  function burst(pos, o, preset = "sparks") {
    readPos(pos, v);
    const r = resolve(preset, o);
    const n = Math.min(N, Math.max(1, r.count | 0));
    for (let i = 0; i < n; i++) emitOne(v.x, v.y, v.z, r);
  }

  const trails = []; // { getPos, every, acc, preset, opts, stopped }
  function trail(getPos, o = {}) {
    const h = { getPos, every: o.every ?? 0.04, acc: 0, preset: o.preset || "smoke", opts: { ...o, count: o.count ?? 1 }, stopped: false, stop() { h.stopped = true; } };
    trails.push(h);
    return h;
  }

  function ring(pos, { radius = 3, color = 0xffffff, ms = 450, billboard = false, width = 1, alpha = 0.9 } = {}) {
    const i = ringHead; ringHead = (ringHead + 1) % RN;
    const b = i * 12;
    readPos(pos, v);
    rings[b] = v.x; rings[b + 1] = v.y; rings[b + 2] = v.z; rings[b + 3] = radius; rings[b + 4] = rings[b + 5] = ms / 1000;
    col.set(color); rings[b + 6] = col.r; rings[b + 7] = col.g; rings[b + 8] = col.b; rings[b + 9] = billboard ? 1 : 0; rings[b + 10] = width; rings[b + 11] = alpha;
  }

  // ---- flashes (emissive / colour, restored after ms; materials cached per object)
  const flashes = new Map(); // object -> { mats, saved, t, ms }
  const flashCol = new THREE.Color();
  function materialsOf(obj) {
    if (obj.userData.__fxMats) return obj.userData.__fxMats;
    const mats = [];
    obj.traverse((o) => { if (o.isMesh && !o.userData.outline && !o.isInstancedMesh) for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m && !mats.includes(m)) mats.push(m); });
    obj.userData.__fxMats = mats;
    return mats;
  }
  function flash(obj, { color = 0xffffff, ms = 90, intensity = 1 } = {}) {
    if (!obj) return;
    let f = flashes.get(obj);
    if (f) { f.t = 0; f.ms = ms; return; }
    const mats = materialsOf(obj);
    if (!mats.length) return;
    flashCol.set(color);
    const saved = new Array(mats.length);
    for (let i = 0; i < mats.length; i++) {
      const m = mats[i];
      if (m.emissive) { saved[i] = { e: m.emissive.getHex(), i: m.emissiveIntensity }; m.emissive.copy(flashCol); m.emissiveIntensity = intensity; }
      else if (m.color) { saved[i] = { c: m.color.getHex() }; m.color.lerp(flashCol, 0.75); }
      else saved[i] = null;
    }
    flashes.set(obj, { mats, saved, t: 0, ms });
  }
  function unflash(f) {
    for (let i = 0; i < f.mats.length; i++) {
      const m = f.mats[i], s = f.saved[i]; if (!s) continue;
      if (s.e !== undefined) { m.emissive.setHex(s.e); m.emissiveIntensity = s.i; } else m.color.setHex(s.c);
    }
  }

  // ---- camera shake (trauma model) around the render
  let trauma = 0, shakeT = 0;
  const cameraOffset = new THREE.Vector3();
  const shakeCfg = { max: 0.3, decay: 1.8, freq: 1 };
  const prevBefore = scene.onBeforeRender, prevAfter = scene.onAfterRender;
  let applied = false;
  scene.onBeforeRender = function (...args) {
    if (prevBefore) prevBefore.apply(this, args);
    if (cameraOffset.lengthSq() > 0 && camera) { camera.position.add(cameraOffset); camera.updateMatrixWorld(true); applied = true; }
  };
  scene.onAfterRender = function (...args) {
    if (applied && camera) { camera.position.sub(cameraOffset); camera.updateMatrixWorld(true); applied = false; }
    if (prevAfter) prevAfter.apply(this, args);
  };
  function shake(amount = 0.3, o) {
    if (o && o.max !== undefined) shakeCfg.max = o.max;
    trauma = Math.min(1, trauma + amount);
  }

  // ---- DOM overlay: screen flash, vignette, hit direction, popups
  if (!document.getElementById("pg-fx-style")) { const s = document.createElement("style"); s.id = "pg-fx-style"; s.textContent = CSS; document.head.appendChild(s); }
  const dom = document.createElement("div"); dom.id = "pg-fx"; dom.dataset.style = style;
  dom.innerHTML = `<div class="pg-fx-flash"></div><div class="pg-fx-vig"></div><div class="pg-fx-hm"><i class="a"></i><i class="b"></i></div>`;
  container.appendChild(dom);
  const flashEl = dom.querySelector(".pg-fx-flash"), vigEl = dom.querySelector(".pg-fx-vig"), hmEl = dom.querySelector(".pg-fx-hm");
  let hmT = 0;
  /** Crosshair hit marker (shooters / melee): an X at the screen centre; big = headshot / kill. */
  function hitMarker({ ms = 140, big = false, color } = {}) {
    hmT = ms / 1000;
    hmEl.style.transform = big ? "scale(1.6)" : "scale(1)";
    if (color) for (const i of hmEl.children) i.style.background = color;
    hmEl.style.opacity = "1";
  }
  let flashTimer = 0, vig = 0, vigShown = -1, vigDecay = 1.4;
  function screenFlash(color = "#ffffff", ms = 90, opacity = 0.7) {
    flashEl.style.background = color; flashEl.style.transition = "none"; flashEl.style.opacity = String(opacity);
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => { flashEl.style.transition = `opacity ${ms}ms ease-out`; flashEl.style.opacity = "0"; }, 16);
  }
  function vignette(strength = 0.5, { color, decay } = {}) {
    if (color) vigEl.style.boxShadow = `inset 0 0 160px ${color}`;
    if (decay) vigDecay = decay;
    vig = Math.min(1, vig + strength);
  }
  const dirs = []; // { el, t, ms }
  for (let i = 0; i < 4; i++) { const el = document.createElement("div"); el.className = "pg-fx-dir"; dom.appendChild(el); dirs.push({ el, t: 0, ms: 0, angle: 0 }); }
  let dirHead = 0;
  /** angle: radians clockwise from "ahead" (0 = top of the screen), or a world position (the angle is computed from the camera). */
  function hitDirection(angleOrPos, { ms = 650, color } = {}) {
    let angle = angleOrPos;
    if (typeof angleOrPos !== "number") {
      readPos(angleOrPos, v);
      camera.getWorldPosition(camPos); camera.getWorldDirection(fwd); fwd.y = 0; if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1); fwd.normalize();
      right.crossVectors(fwd, up).normalize();
      v.sub(camPos); v.y = 0;
      angle = Math.atan2(v.dot(right), v.dot(fwd));
    }
    const di = dirs[dirHead]; dirHead = (dirHead + 1) % dirs.length;
    di.t = 0; di.ms = ms; di.angle = angle;
    if (color) di.el.style.borderTopColor = color;
    di.el.style.transform = `rotate(${(angle * 180) / Math.PI}deg)`;
    di.el.style.opacity = "1";
  }
  const pops = []; // { el, pos: Vector3|null, t, ms, up, size, dx, dy, text }
  for (let i = 0; i < maxPopups; i++) { const el = document.createElement("div"); el.className = "pg-fx-pop"; dom.appendChild(el); pops.push({ el, pos: new THREE.Vector3(), world: false, t: -1, ms: 0, up: 60, size: 22, dx: 0, dy: 0, sx: 0, sy: 0 }); }
  let popHead = 0;
  /** Floating text that follows a world point (pos) or sits at a screen point (null = centre; dx/dy in px). */
  function popup(pos, text, { color = "#ffffff", size = 22, ms = 900, up = 70, dx = 0, dy = 0, weight } = {}) {
    const p = pops[popHead]; popHead = (popHead + 1) % pops.length;
    p.world = !!pos; if (pos) readPos(pos, p.pos);
    p.t = 0; p.ms = ms / 1000; p.up = up; p.size = size; p.dx = dx; p.dy = dy;
    p.el.textContent = text; p.el.style.color = color; p.el.style.fontSize = `${size}px`; if (weight) p.el.style.fontWeight = weight;
    p.el.style.opacity = "1";
  }

  // ---- per-frame
  let W = 1, H = 1;
  const resize = () => { W = window.innerWidth; H = window.innerHeight; };
  window.addEventListener("resize", resize); resize();
  function update(dt) {
    dt = Math.min(dt || 0, 0.1);
    // trails
    for (let i = trails.length - 1; i >= 0; i--) {
      const h = trails[i];
      if (h.stopped) { trails.splice(i, 1); continue; }
      h.acc += dt;
      while (h.acc >= h.every) { h.acc -= h.every; const p = h.getPos(); if (!p) break; burst(p, h.opts, h.preset); }
    }
    // particles
    camera.getWorldQuaternion(camQ);
    let n = 0;
    const colors = mesh.instanceColor.array, alphas = alphaAttr.array;
    for (let i = 0; i < N; i++) {
      const b = i * STRIDE;
      let life = data[b + 6];
      if (life <= 0) continue;
      life -= dt; data[b + 6] = life;
      if (life <= 0) { alive--; continue; }
      const drag = Math.max(0, 1 - data[b + 13] * dt);
      data[b + 4] -= data[b + 12] * dt;
      data[b + 3] *= drag; data[b + 4] *= drag; data[b + 5] *= drag;
      data[b] += data[b + 3] * dt; data[b + 1] += data[b + 4] * dt; data[b + 2] += data[b + 5] * dt;
      data[b + 14] += data[b + 15] * dt;
      const k = 1 - life / data[b + 7]; // 0 born .. 1 dead
      const curve = data[b + 16];
      let sc = curve === 0 ? (k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4) : curve === 1 ? 0.4 + k * 1.4 : curve === 2 ? (k < 0.15 ? 0.3 + k / 0.15 * 0.9 : 1.2 - (k - 0.15) / 0.85) : 1;
      sc *= data[b + 8];
      const alpha = data[b + 17] * (curve === 1 ? 1 - k * k : k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1);
      v.set(data[b], data[b + 1], data[b + 2]);
      const stretch = data[b + 18];
      if (quads) {
        q.copy(camQ);
        if (stretch > 1 || data[b + 15] !== 0) { qSpin.setFromAxisAngle(zAxis, data[b + 14]); q.multiply(qSpin); }
        s3.set(sc * stretch, sc, 1);
      } else {
        if (stretch > 1) {
          d.set(data[b + 3], data[b + 4], data[b + 5]);
          const sp = d.length();
          if (sp > 0.01) { d.multiplyScalar(1 / sp); q.setFromUnitVectors(up, d); s3.set(sc, sc * stretch, sc); }
          else { q.identity(); s3.set(sc, sc, sc); }
        } else { e.set(data[b + 14], data[b + 14] * 1.37 + data[b + 19] * 6, data[b + 19] * 3); q.setFromEuler(e); s3.set(sc, sc, sc); }
      }
      m4.compose(v, q, s3);
      mesh.setMatrixAt(n, m4);
      colors[n * 3] = data[b + 9]; colors[n * 3 + 1] = data[b + 10]; colors[n * 3 + 2] = data[b + 11];
      alphas[n] = alpha;
      n++;
    }
    mesh.count = n;
    if (n > 0) { mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; alphaAttr.needsUpdate = true; }
    // rings
    let rn = 0;
    const rcol = ringMesh.instanceColor.array, ralpha = ringAlpha.array;
    for (let i = 0; i < RN; i++) {
      const b = i * 12;
      let life = rings[b + 4];
      if (life <= 0) continue;
      life -= dt; rings[b + 4] = life;
      if (life <= 0) continue;
      const k = 1 - life / rings[b + 5];
      const r = rings[b + 3] * (0.15 + 0.85 * (1 - (1 - k) * (1 - k)));
      v.set(rings[b], rings[b + 1], rings[b + 2]);
      if (rings[b + 9] === 1) { q.copy(camQ); qSpin.setFromAxisAngle(right.set(1, 0, 0), Math.PI / 2); q.multiply(qSpin); } else q.identity();
      s3.set(r, 1, r);
      m4.compose(v, q, s3); ringMesh.setMatrixAt(rn, m4);
      rcol[rn * 3] = rings[b + 6]; rcol[rn * 3 + 1] = rings[b + 7]; rcol[rn * 3 + 2] = rings[b + 8];
      ralpha[rn] = rings[b + 11] * (1 - k) * (1 - k);
      rn++;
    }
    ringMesh.count = rn;
    if (rn > 0) { ringMesh.instanceMatrix.needsUpdate = true; ringMesh.instanceColor.needsUpdate = true; ringAlpha.needsUpdate = true; }
    // flashes
    for (const [obj, f] of flashes) { f.t += dt * 1000; if (f.t >= f.ms) { unflash(f); flashes.delete(obj); } }
    // shake
    if (trauma > 0) {
      trauma = Math.max(0, trauma - shakeCfg.decay * dt);
      shakeT += dt * 60 * shakeCfg.freq;
      const a = trauma * trauma * shakeCfg.max;
      cameraOffset.set(Math.sin(shakeT * 1.31) * Math.cos(shakeT * 0.37) * a, Math.sin(shakeT * 1.07 + 1.7) * a * 0.8, Math.sin(shakeT * 0.83 + 0.6) * a * 0.5);
    } else if (cameraOffset.lengthSq() > 0) cameraOffset.set(0, 0, 0);
    // vignette
    if (vig > 0 || vigShown !== 0) {
      vig = Math.max(0, vig - vigDecay * dt);
      const shown = Math.round(vig * 100) / 100;
      if (shown !== vigShown) { vigShown = shown; vigEl.style.opacity = String(shown); }
    }
    if (hmT > 0) { hmT -= dt; if (hmT <= 0) hmEl.style.opacity = "0"; }
    // hit direction indicators
    for (const di of dirs) {
      if (di.ms <= 0) continue;
      di.t += dt * 1000;
      if (di.t >= di.ms) { di.ms = 0; di.el.style.opacity = "0"; continue; }
      di.el.style.opacity = (1 - di.t / di.ms).toFixed(2);
    }
    // popups
    let anyPop = false;
    for (const p of pops) {
      if (p.t < 0) continue;
      p.t += dt;
      if (p.t >= p.ms) { p.t = -1; p.el.style.opacity = "0"; continue; }
      anyPop = true;
      let sx, sy;
      if (p.world) {
        v.copy(p.pos).project(camera);
        if (v.z > 1) { p.el.style.opacity = "0"; continue; }
        sx = (v.x * 0.5 + 0.5) * W; sy = (-v.y * 0.5 + 0.5) * H;
      } else { sx = W / 2; sy = H / 2; }
      const k = p.t / p.ms;
      const scale = 1 + 0.5 * Math.max(0, 1 - p.t / 0.12);
      p.el.style.transform = `translate(-50%,-50%) translate(${(sx + p.dx).toFixed(1)}px,${(sy + p.dy - p.up * p.t).toFixed(1)}px) scale(${scale.toFixed(3)})`;
      p.el.style.opacity = (1 - k * k * k).toFixed(2);
    }
    void anyPop;
  }

  function dispose() {
    scene.remove(mesh, ringMesh); geo.dispose(); ringGeo.dispose(); mat.dispose(); ringMat.dispose();
    for (const f of flashes.values()) unflash(f); flashes.clear();
    scene.onBeforeRender = prevBefore; scene.onAfterRender = prevAfter;
    dom.remove(); window.removeEventListener("resize", resize);
  }

  return {
    style, mesh, ringMesh, cameraOffset, shakeCfg, presets: PRESETS,
    /** burst(pos, { count, color, size, speed, spread, gravity, life, shape: "sphere"|"cone"|"ring"|"up", dir, curve: "shrink"|"grow"|"pop"|"flat", drag, spin, stretch, alpha }) */
    burst: (pos, o) => burst(pos, o, (o && o.preset) || "sparks"),
    sparks: (pos, o) => burst(pos, o, "sparks"),
    smoke: (pos, o) => burst(pos, o, "smoke"),
    debris: (pos, o) => burst(pos, o, "debris"),
    confetti: (pos, o) => burst(pos, o, "confetti"),
    explosion: (pos, o) => burst(pos, o, "explosion"),
    puff: (pos, o) => burst(pos, o, "puff"),
    sparkle: (pos, o) => burst(pos, o, "sparkle"),
    trail, ring, flash, shake, screenFlash, vignette, hitDirection, hitMarker, popup, update, dispose,
    get alive() { return alive; },
    get trauma() { return trauma; },
  };
}

/** Per-instance alpha (attribute aAlpha) for an InstancedMesh material. */
function withInstanceAlpha(material, key) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aAlpha;\nvarying float vAlpha;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvAlpha = aAlpha;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vAlpha;")
      .replace("#include <dithering_fragment>", "#include <dithering_fragment>\ngl_FragColor.a *= vAlpha;");
  };
  material.customProgramCacheKey = () => key;
  return material;
}

let softTex = null, hardTex = null;
/** Billboard sprite texture: soft radial blob (pbr) or a flat disc with a dark outline (toon). */
function particleTexture(soft) {
  if (soft && softTex) return softTex;
  if (!soft && hardTex) return hardTex;
  const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d");
  if (soft) {
    const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.5, "rgba(255,255,255,.55)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  } else {
    g.fillStyle = "#101018"; g.beginPath(); g.arc(32, 32, 30, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#ffffff"; g.beginPath(); g.arc(32, 32, 24, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  if (soft) softTex = t; else hardTex = t;
  return t;
}
