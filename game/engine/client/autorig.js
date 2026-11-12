// Procedural humanoid auto-rig for fused meshes (e.g. a T2 character whose torso+arms or both legs are one piece).
// Builds a biped skeleton from the mesh proportions, computes smooth distance-based skin weights, converts every
// mesh under the hero root into a SkinnedMesh and drives the bones with procedural clips (idle, walk/run, jump,
// aim, hit, death). No external data needed.
//
//   const inst = instantiate(hero);                       // from assets.js
//   const rig = autoRigHumanoid(inst, { height: HERO_HEIGHT, facing: 1 });
//   scene.add(inst.root);
//   rig.update(dt, { moving, speed: 0..1, airborne, aiming, pitch, hit, dead });   // every frame
//   rig.pose("walk", phase)                               // deterministic pose (previews / tests)
import * as THREE from "three";

const J = {}; // joint name constants are plain strings; see buildSkeleton()

/** Estimate humanoid landmarks from vertex positions in root space (feet at y≈0, +Y up). */
export function measureHumanoid(points, bbox, k = 1) {
  const H = bbox.max.y - bbox.min.y, y0 = bbox.min.y;
  const rel = (y) => (y - y0) / H;
  // torso half-width at chest/waist: cluster |x| in the band and split at the biggest gap (arms are a separate cluster)
  const band = [];
  for (let i = 0; i < points.length; i += 3) { const ry = rel(points[i + 1]); if (ry > 0.56 * k && ry < 0.7 * k) band.push(Math.abs(points[i])); }
  band.sort((a, b) => a - b);
  let tw = band.length ? band[Math.floor(band.length * 0.5)] * 1.15 : H * 0.12;
  if (band.length > 20) {
    let bestGap = 0, split = -1;
    for (let i = Math.floor(band.length * 0.3); i < band.length - 1; i++) { const g = band[i + 1] - band[i]; if (g > bestGap) { bestGap = g; split = i; } }
    if (split > 0 && bestGap > H * 0.03) tw = Math.max(tw, band[split] * 1.02);
  }
  tw = Math.max(tw, H * 0.08);
  // hands: outermost vertex per side between 0.25H and 0.9H
  const hand = { L: null, R: null };
  for (let i = 0; i < points.length; i += 3) {
    const x = points[i], y = points[i + 1], z = points[i + 2], ry = rel(y);
    if (ry < 0.25 || ry > 0.92) continue;
    const side = x < 0 ? "L" : "R";
    if (!hand[side] || Math.abs(x) > Math.abs(hand[side].x)) hand[side] = { x, y, z };
  }
  for (const s of ["L", "R"]) {
    const sign = s === "L" ? -1 : 1;
    if (!hand[s] || Math.abs(hand[s].x) < tw * 1.25) hand[s] = { x: sign * tw * 1.0, y: y0 + 0.42 * k * H, z: 0 }; // arms hanging down
  }
  // leg separation: mean |x| of shin-band vertices per side
  let lx = 0, ln = 0;
  for (let i = 0; i < points.length; i += 3) { const ry = rel(points[i + 1]); if (ry > 0.12 * k && ry < 0.3 * k) { lx += Math.abs(points[i]); ln++; } }
  lx = ln ? Math.max(lx / ln, H * 0.05) : H * 0.08;
  lx = Math.min(lx, tw * 0.9);
  // foot forward direction: mean z of the lowest vertices
  let fz = 0, fn = 0;
  for (let i = 0; i < points.length; i += 3) { if (rel(points[i + 1]) < 0.04) { fz += points[i + 2]; fn++; } }
  const facing = fn && fz / fn < 0 ? -1 : 1;
  return { H, y0, tw, hand, lx, facing, k };
}

function buildSkeleton(m) {
  const { H, y0, tw, lx, hand } = m;
  const k = m.k || 1, nk = 0.85 * k;   // k < 1: a big-headed (chibi) figure — the body below the neck is squeezed by k
  const P = (x, y, z = 0) => new THREE.Vector3(x, y0 + (y <= 0.85 ? y * k : nk + ((y - 0.85) / 0.15) * (1 - nk)) * H, z);
  const joints = {
    hips: P(0, 0.5), spine: P(0, 0.6), chest: P(0, 0.72), neck: P(0, 0.85), head: P(0, 0.9), headTop: P(0, 1.0),
    shoulderL: P(-tw * 0.95 / H, 0.8), shoulderR: P(tw * 0.95 / H, 0.8),
    handL: new THREE.Vector3(hand.L.x, hand.L.y, hand.L.z), handR: new THREE.Vector3(hand.R.x, hand.R.y, hand.R.z),
    hipL: P(-lx / H, 0.5), hipR: P(lx / H, 0.5), kneeL: P(-lx / H, 0.27), kneeR: P(lx / H, 0.27), ankleL: P(-lx / H, 0.06), ankleR: P(lx / H, 0.06),
    toeL: P(-lx / H, 0.0, 0.12 * H * m.facing), toeR: P(lx / H, 0.0, 0.12 * H * m.facing),
  };
  joints.elbowL = joints.shoulderL.clone().lerp(joints.handL, 0.5); joints.elbowL.x -= tw * 0.05;
  joints.elbowR = joints.shoulderR.clone().lerp(joints.handR, 0.5); joints.elbowR.x += tw * 0.05;
  const mk = (name, parent, pos) => { const b = new THREE.Bone(); b.name = name; b.position.copy(parent ? pos.clone().sub(parent.userData.pos) : pos); b.userData.pos = pos.clone(); if (parent) parent.add(b); return b; };
  const bones = {};
  bones.hips = mk("hips", null, joints.hips);
  bones.spine = mk("spine", bones.hips, joints.spine);
  bones.chest = mk("chest", bones.spine, joints.chest);
  bones.neck = mk("neck", bones.chest, joints.neck);
  bones.head = mk("head", bones.neck, joints.head);
  for (const s of ["L", "R"]) {
    bones["shoulder" + s] = mk("shoulder" + s, bones.chest, joints["shoulder" + s]);
    bones["upperArm" + s] = bones["shoulder" + s]; // one bone from shoulder to elbow
    bones["forearm" + s] = mk("forearm" + s, bones["shoulder" + s], joints["elbow" + s]);
    bones["hand" + s] = mk("hand" + s, bones["forearm" + s], joints["hand" + s]);
    bones["thigh" + s] = mk("thigh" + s, bones.hips, joints["hip" + s]);
    bones["shin" + s] = mk("shin" + s, bones["thigh" + s], joints["knee" + s]);
    bones["foot" + s] = mk("foot" + s, bones["shin" + s], joints["ankle" + s]);
  }
  // influence segments: [bone, a, b, radius]
  const seg = (b, a, c, r) => ({ bone: bones[b], a: joints[a], b: joints[c], r: r * H * (b === "head" ? 1 : k) });
  const segments = [
    seg("hips", "hips", "spine", 0.16), seg("spine", "spine", "chest", 0.17), seg("chest", "chest", "neck", 0.18), seg("neck", "neck", "head", 0.07), seg("head", "head", "headTop", Math.max(0.16, 0.42 * (1 - nk))),
  ];
  for (const s of ["L", "R"]) segments.push(
    seg("shoulder" + s, "shoulder" + s, "elbow" + s, 0.07), seg("forearm" + s, "elbow" + s, "hand" + s, 0.06), { bone: bones["hand" + s], a: joints["hand" + s], b: joints["hand" + s].clone().add(joints["hand" + s].clone().sub(joints["elbow" + s]).setLength(0.08 * H)), r: 0.06 * H },
    seg("thigh" + s, "hip" + s, "knee" + s, 0.1), seg("shin" + s, "knee" + s, "ankle" + s, 0.075), seg("foot" + s, "ankle" + s, "toe" + s, 0.06),
  );
  return { bones, joints, segments };
}

const _ab = new THREE.Vector3(), _ap = new THREE.Vector3(), _q = new THREE.Vector3();
function segDist(p, a, b) {
  _ab.subVectors(b, a); _ap.subVectors(p, a);
  const t = THREE.MathUtils.clamp(_ap.dot(_ab) / Math.max(_ab.lengthSq(), 1e-9), 0, 1);
  return _q.copy(a).addScaledVector(_ab, t).distanceTo(p);
}

/** Computes 4-influence skin weights for a baked (root-space) geometry. */
function skinGeometry(geom, segments, boneIndex) {
  const pos = geom.getAttribute("position"), n = pos.count;
  const idx = new Uint16Array(n * 4), wgt = new Float32Array(n * 4);
  const p = new THREE.Vector3(), cand = [];
  for (let i = 0; i < n; i++) {
    p.fromBufferAttribute(pos, i);
    cand.length = 0;
    let best = null;
    for (const s of segments) {
      const d = segDist(p, s.a, s.b);
      const w = Math.max(0, 1 - d / (s.r * 2.2));
      if (!best || d < best.d) best = { s, d };
      if (w > 0) cand.push({ s, w: w * w });
    }
    if (cand.length === 0) cand.push({ s: best.s, w: 1 });
    cand.sort((a, b) => b.w - a.w);
    let sum = 0;
    for (let k = 0; k < 4; k++) { const c = cand[k]; if (!c) break; sum += c.w; }
    for (let k = 0; k < 4; k++) { const c = cand[k]; idx[i * 4 + k] = c ? boneIndex.get(c.s.bone) : 0; wgt[i * 4 + k] = c ? c.w / sum : 0; }
  }
  geom.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(idx, 4));
  geom.setAttribute("skinWeight", new THREE.Float32BufferAttribute(wgt, 4));
}

/**
 * Rigs `inst` ({ root, parts }) in place. The root keeps its transform; every mesh under it becomes a SkinnedMesh.
 * `facing`: +1 if the model faces +Z (default), -1 for -Z. `height` is the model height in root units (auto-measured if omitted).
 */
/** Neck height (fraction of H) of a big-headed figure: the narrowest point front-to-back between 30 % and 85 %. */
function findNeck(points, bbox) {
  const H = bbox.max.y - bbox.min.y, y0 = bbox.min.y, NB = 48, zmin = new Array(NB).fill(1e9), zmax = new Array(NB).fill(-1e9), cx = (bbox.min.x + bbox.max.x) / 2;
  for (let i = 0; i < points.length; i += 3) { const r = (points[i + 1] - y0) / H; if (r < 0.3 || r > 0.85 || Math.abs(points[i] - cx) > 0.3 * H) continue; const b = Math.min(NB - 1, Math.floor(((r - 0.3) / 0.55) * NB)); zmin[b] = Math.min(zmin[b], points[i + 2]); zmax[b] = Math.max(zmax[b], points[i + 2]); }
  let best = -1, bw = 1e9; for (let b = 0; b < NB; b++) { const w = zmax[b] - zmin[b]; if (w > 0 && w < bw) { bw = w; best = b; } }
  return best < 0 ? 0.85 : 0.3 + ((best + 0.5) / NB) * 0.55;
}

/** `neck`: "auto" detects a big-headed (chibi / vinyl-toy) figure's real neck and fits the skeleton to it; a number sets it. */
export function autoRigHumanoid(inst, { facing = 0, debug = false, neck = 0 } = {}) {
  const root = inst.root;
  const savedPos = root.position.clone(), savedQ = root.quaternion.clone(), savedS = root.scale.clone();
  root.position.set(0, 0, 0); root.quaternion.identity(); root.scale.set(1, 1, 1);
  root.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const meshes = [];
  root.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh) meshes.push(o); });
  if (meshes.length === 0) return null;
  // bake every mesh into root space
  const baked = meshes.map((m) => {
    const g = m.geometry.clone();
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(rootInv, m.matrixWorld));
    return { g, material: m.material, outline: !!m.userData.outline };
  });
  const all = [];
  const bbox = new THREE.Box3();
  for (const b of baked) { if (b.outline) continue; const a = b.g.getAttribute("position"); for (let i = 0; i < a.count; i++) all.push(a.getX(i), a.getY(i), a.getZ(i)); bbox.expandByObject(new THREE.Mesh(b.g)); }
  const nf = neck === "auto" ? findNeck(all, bbox) : +neck || 0.85;
  const m = measureHumanoid(all, bbox, Math.min(1, nf / 0.85));
  if (facing) m.facing = facing;
  const { bones, joints, segments } = buildSkeleton(m);
  const boneList = Object.values(bones).filter((b, i, arr) => arr.indexOf(b) === i);
  const boneIndex = new Map(boneList.map((b, i) => [b, i]));
  // remove old meshes/part nodes, mount rig + skinned meshes directly under root
  for (const c of [...root.children]) root.remove(c);
  const rigGroup = new THREE.Group(); rigGroup.name = "rig"; rigGroup.add(bones.hips); root.add(rigGroup);
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(boneList);
  const skinned = [];
  for (const b of baked) {
    if (!b.g.getAttribute("skinIndex")) skinGeometry(b.g, segments, boneIndex);
    const sm = new THREE.SkinnedMesh(b.g, b.material);
    sm.castShadow = !b.outline; sm.receiveShadow = !b.outline; sm.userData.outline = b.outline; sm.frustumCulled = false;
    root.add(sm); sm.updateMatrixWorld(true); sm.bind(skeleton, sm.matrixWorld.clone());
    skinned.push(sm);
  }
  root.position.copy(savedPos); root.quaternion.copy(savedQ); root.scale.copy(savedS);
  inst.parts = {};

  // ---- procedural animation ----
  const rest = {}; for (const b of boneList) rest[b.name] = b.position.clone();
  const f = m.facing; // forward-swing sign
  const cur = {}; for (const b of boneList) cur[b.name] = new THREE.Euler();
  let phase = 0, hitT = 0, deadT = 0;
  const target = {};
  const setT = (name, x = 0, y = 0, z = 0) => { (target[name] ||= new THREE.Euler()).set(x, y, z); };
  const _e = new THREE.Euler(), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _v = new THREE.Vector3(), _w = new THREE.Vector3();
  const restDir = (b) => b.children[0] ? b.children[0].position.clone().normalize() : new THREE.Vector3(0, -1, 0);
  /** Point an arm (upper + forearm) along world-ish directions (root space, parents assumed near rest). */
  const aimArm = (side, upperDir, foreDir) => {
    const up = bones["shoulder" + side], fo = bones["forearm" + side];
    _qa.setFromUnitVectors(restDir(up), _v.copy(upperDir).normalize());
    _e.setFromQuaternion(_qa); setT("shoulder" + side, _e.x, _e.y, _e.z);
    _w.copy(foreDir).normalize().applyQuaternion(_qb.copy(_qa).invert());
    _qb.setFromUnitVectors(restDir(fo), _w);
    _e.setFromQuaternion(_qb); setT("forearm" + side, _e.x, _e.y, _e.z);
  };
  function computeTargets(st) {
    for (const b of boneList) setT(b.name, 0, 0, 0);
    const t = st.time;
    if (st.dead) {
      // fall backwards onto the ground, limbs limp
      const k = Math.min(1, deadT / 0.6), e = k * k * (3 - 2 * k);
      setT("hips", -Math.PI / 2 * e * f, 0, 0);
      bones.hips.position.y = rest.hips.y * (1 - e) + 0.12 * m.H * e;
      setT("shoulderL", 0.2, 0, 0.35); setT("shoulderR", 0.2, 0, -0.35); setT("shinL", 0.25 * f, 0, 0); setT("shinR", 0.1 * f, 0, 0); setT("head", -0.3 * f, 0, 0);
      return;
    }
    if (st.airborne) {
      setT("thighL", -0.5 * f, 0, 0); setT("thighR", -0.3 * f, 0, 0); setT("shinL", 0.9 * f, 0, 0); setT("shinR", 0.7 * f, 0, 0);
      setT("shoulderL", -0.6 * f, 0, 0.3); setT("shoulderR", -0.6 * f, 0, -0.3);
    } else if (st.moving) {
      const s = THREE.MathUtils.clamp(st.speed ?? 0.5, 0, 1);
      const A = 0.45 + 0.4 * s, Ak = 0.9 + 0.5 * s, Aa = 0.35 + 0.35 * s;
      const sw = Math.sin(phase);
      setT("thighL", -A * sw * f, 0, 0); setT("thighR", A * sw * f, 0, 0);
      setT("shinL", Math.max(0, Math.sin(phase - 0.9)) * Ak * f, 0, 0); setT("shinR", Math.max(0, Math.sin(phase + Math.PI - 0.9)) * Ak * f, 0, 0);
      setT("footL", 0.2 * Math.max(0, -sw) * f, 0, 0); setT("footR", 0.2 * Math.max(0, sw) * f, 0, 0);
      if (!st.aiming) { setT("shoulderL", A * sw * f * 0.9, 0, 0.12); setT("shoulderR", -A * sw * f * 0.9, 0, -0.12); setT("forearmL", -Aa * Math.max(0, -sw) * f, 0, 0); setT("forearmR", -Aa * Math.max(0, sw) * f, 0, 0); }
      setT("spine", 0.05 * f, 0.12 * sw, 0); setT("chest", 0.04 * f, 0.08 * sw, 0);
      bones.hips.position.y = rest.hips.y + Math.abs(Math.sin(phase)) * 0.015 * m.H;
    } else {
      // idle breathing + sway
      setT("chest", 0.03 * Math.sin(t * 1.8) * f, 0, 0); setT("head", 0.03 * Math.sin(t * 1.3) * f, 0.08 * Math.sin(t * 0.7), 0);
      if (!st.aiming) { setT("shoulderL", 0.03 * Math.sin(t * 1.8), 0, 0.05); setT("shoulderR", 0.03 * Math.sin(t * 1.8), 0, -0.05); }
      bones.hips.position.y = rest.hips.y;
    }
    if (st.aiming && !st.dead) {
      // both arms forward holding a weapon: upper arms forward-down-inward, forearms forward, chest follows the pitch
      const pitch = st.pitch ?? 0;
      const fz = f, cp = Math.cos(pitch), sp = Math.sin(pitch);
      aimArm("L", new THREE.Vector3(0.35, -0.35 + sp * 0.5, fz * cp), new THREE.Vector3(0.25, sp * 0.8, fz * cp));
      aimArm("R", new THREE.Vector3(-0.15, -0.45 + sp * 0.5, fz * cp), new THREE.Vector3(-0.3, sp * 0.8, fz * cp));
      setT("chest", -pitch * 0.5 * f, 0, 0); setT("head", -pitch * 0.4 * f, 0, 0);
    }
    if (hitT > 0) { const k = hitT / 0.3; const c = target.chest; c.x += -0.35 * k * f; c.z += 0.15 * k * Math.sin(hitT * 40); }
  }
  const api = {
    skeleton, bones, joints, measure: m, meshes: skinned, root,
    /** Drive the rig: st = { moving, speed(0..1), airborne, aiming, pitch, hit (true for one frame), dead } */
    update(dt, st = {}) {
      st.time = (st.time ?? 0) || performance.now() / 1000;
      if (st.moving) phase += dt * (5.5 + 6.5 * THREE.MathUtils.clamp(st.speed ?? 0.5, 0, 1));
      if (st.hit) hitT = 0.3; hitT = Math.max(0, hitT - dt);
      deadT = st.dead ? deadT + dt : 0;
      computeTargets(st);
      const k = 1 - Math.exp(-dt * (st.dead ? 4 : 14));
      for (const b of boneList) { const c = cur[b.name], tg = target[b.name]; c.x += (tg.x - c.x) * k; c.y += (tg.y - c.y) * k; c.z += (tg.z - c.z) * k; b.rotation.copy(c); }
      return api;
    },
    /** Deterministic pose for previews: name = idle | walk | run | jump | aim | dead, t = phase/time. */
    pose(name, t = 0) {
      phase = t;
      const st = { time: t, moving: name === "walk" || name === "run" || name === "aimwalk", speed: name === "run" ? 1 : 0.4, airborne: name === "jump", aiming: name === "aim" || name === "aimwalk", dead: name === "dead", pitch: 0 };
      deadT = st.dead ? 1 : 0;
      computeTargets(st);
      for (const b of boneList) { const tg = target[b.name]; cur[b.name].copy(tg); b.rotation.copy(tg); }
      return api;
    },
    helper() { return new THREE.SkeletonHelper(bones.hips); },
    get phase() { return phase; },
  };
  if (debug) root.add(api.helper());
  inst.rig = api;
  return api;
}
