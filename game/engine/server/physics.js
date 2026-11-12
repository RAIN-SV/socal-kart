// Physics module: a thin, game-oriented wrapper around Rapier (vendor/@dimforge/rapier3d-compat, WASM inline).
// Isomorphic: imports the same file in Node (room runner, `--permission` sandbox) and in the browser (through the
// workspace `vendor/` symlink). Units: metres, seconds, kilograms, radians, +y up. Positions are CENTRES for bodies and
// colliders, FEET for character controllers (see `characterController`).
//
//   import { createPhysics } from "../engine/server/physics.js";
//   const physics = await createPhysics({ gravity: -20 });          // number = y, or { x, y, z }
//   physics.addStaticBox({ x, y, z, sx, sy, sz, yaw, pitch, roll }, user);
//   physics.addStaticMesh(positions, indices, { position, yaw, scale }, user);
//   physics.addHeightfield(rows, cols, heights, { x: 60, y: 1, z: 60 }, { x, y, z }, user);
//   const ctrl = physics.characterController({ radius: 0.4, height: 1.8, stepHeight: 0.6, slopeLimit: 50, position: { x, y, z } }, user);
//   ctrl.walk({ vx, vz, jump: true }, dt) -> { grounded, vy, position }   (gravity + jumping handled for you)
//   physics.step(dt);                                                 // once per tick, after moving characters
//   physics.raycast(origin, dir, maxDist, { exclude: ctrl.collider }) -> { point, normal, distance, collider, body, user } | null
//
// IMPORTANT timing rule: scene queries (raycast / overlap / character movement) see the world as it was at the LAST
// `physics.step()` (Rapier refits its BVH during the step). New colliders are picked up automatically (the wrapper
// syncs lazily), but a character moved this tick is still at its previous position for raycasts until `step()`. So
// per tick: 1) move characters, 2) `physics.step(dt)`, 3) fire rays / resolve hits. Keep colliders alive across
// ticks (create once, reuse); never rebuild the level per tick.
// The vendored package is imported by its bare name: Node resolves it through templates/_engine/node_modules (a symlink
// to templates/_vendor/node_modules); the browser needs the kit's importmap entry
// "@dimforge/rapier3d-compat": "../vendor/@dimforge/rapier3d-compat/dist/rapier.mjs".
const RAPIER_SPECIFIER = "@dimforge/rapier3d-compat";

let rapierPromise = null;
/** Loads + initialises Rapier once (shared by every world in the process). */
export function loadRapier() {
  if (!rapierPromise) {
    rapierPromise = import(RAPIER_SPECIFIER).then(async (m) => {
      const R = m.default ?? m;
      await R.init();
      return R;
    });
  }
  return rapierPromise;
}

const DEG = Math.PI / 180;
const toVec = (v, dflt = 0) => (typeof v === "number" ? { x: 0, y: v, z: 0 } : { x: v?.x ?? dflt, y: v?.y ?? dflt, z: v?.z ?? dflt });

/** Quaternion {x,y,z,w} from yaw (around y), pitch (around x) and roll (around z), applied in that order (YXZ, like a three.js camera). */
export function quatFromEuler(yaw = 0, pitch = 0, roll = 0) {
  const cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2), cp = Math.cos(pitch / 2), sp = Math.sin(pitch / 2), cr = Math.cos(roll / 2), sr = Math.sin(roll / 2);
  // q = qy * qx * qz
  return {
    x: sy * cp * sr + cy * sp * cr,
    y: sy * cp * cr - cy * sp * sr,
    z: cy * cp * sr - sy * sp * cr,
    w: cy * cp * cr + sy * sp * sr,
  };
}
/** Quaternion for a rotation of `angle` radians around a unit axis {x,y,z}. */
export function quatFromAxisAngle(axis, angle) {
  const s = Math.sin(angle / 2);
  return { x: axis.x * s, y: axis.y * s, z: axis.z * s, w: Math.cos(angle / 2) };
}
/** Rotates vector v by quaternion q (returns a new object). */
export function rotateVec(q, v) {
  const { x, y, z, w } = q;
  const ix = w * v.x + y * v.z - z * v.y, iy = w * v.y + z * v.x - x * v.z, iz = w * v.z + x * v.y - y * v.x, iw = -x * v.x - y * v.y - z * v.z;
  return { x: ix * w + iw * -x + iy * -z - iz * -y, y: iy * w + iw * -y + iz * -x - ix * -z, z: iz * w + iw * -z + ix * -y - iy * -x };
}
/** Accepts a quaternion, `{ yaw, pitch, roll }`, or a plain yaw number; returns a quaternion. */
export function toQuat(rot) {
  if (rot == null) return { x: 0, y: 0, z: 0, w: 1 };
  if (typeof rot === "number") return quatFromEuler(rot, 0, 0);
  if (typeof rot.w === "number") return rot;
  return quatFromEuler(rot.yaw ?? 0, rot.pitch ?? 0, rot.roll ?? 0);
}

/**
 * Triangles of a Rapier heightfield as a soup (local space, before the collider's pose). Layout (verified against
 * Rapier 0.21): heights has (rows + 1) * (cols + 1) samples, index = j * (rows + 1) + i, row i runs along z from
 * -scale.z/2 (i = 0) to +scale.z/2, column j runs along x from -scale.x/2 (j = 0) to +scale.x/2; height = heights * scale.y.
 * Each cell is split along the (x+, z-) -> (x-, z+) diagonal. Winding: counter-clockwise seen from above (normals +y).
 */
export function heightfieldTriangles(rows, cols, heights, scale) {
  const nv = (rows + 1) * (cols + 1);
  const positions = new Float32Array(nv * 3);
  const indices = new Uint32Array(rows * cols * 6);
  for (let j = 0; j <= cols; j++) for (let i = 0; i <= rows; i++) {
    const k = j * (rows + 1) + i;
    positions[k * 3] = -scale.x / 2 + (j / cols) * scale.x;
    positions[k * 3 + 1] = heights[k] * scale.y;
    positions[k * 3 + 2] = -scale.z / 2 + (i / rows) * scale.z;
  }
  let n = 0;
  for (let j = 0; j < cols; j++) for (let i = 0; i < rows; i++) {
    const p00 = j * (rows + 1) + i, p01 = j * (rows + 1) + i + 1, p10 = (j + 1) * (rows + 1) + i, p11 = (j + 1) * (rows + 1) + i + 1; // pXZ: X along x, Z along z
    // triangle A: p00, p01, p10 ; triangle B: p11, p10, p01 — both CCW seen from +y
    indices[n++] = p00; indices[n++] = p01; indices[n++] = p10;
    indices[n++] = p11; indices[n++] = p10; indices[n++] = p01;
  }
  return { positions, indices };
}

/** Samples a height function h(x, z) (coordinates relative to the field centre) into the Rapier layout. */
export function sampleHeightfield(rows, cols, sx, sz, fn) {
  const heights = new Float32Array((rows + 1) * (cols + 1));
  for (let j = 0; j <= cols; j++) for (let i = 0; i <= rows; i++) heights[j * (rows + 1) + i] = fn(-sx / 2 + (j / cols) * sx, -sz / 2 + (i / rows) * sz);
  return heights;
}

/** Triangles of a box (half extents hx, hy, hz) with outward normals, local space. */
export function boxTriangles(hx, hy, hz) {
  const positions = new Float32Array([
    -hx, -hy, -hz, hx, -hy, -hz, hx, hy, -hz, -hx, hy, -hz, // 0..3 back (z-)
    -hx, -hy, hz, hx, -hy, hz, hx, hy, hz, -hx, hy, hz,     // 4..7 front (z+)
  ]);
  const indices = new Uint32Array([
    3, 7, 6, 3, 6, 2, // top (+y)
    0, 1, 5, 0, 5, 4, // bottom (-y)
    4, 5, 6, 4, 6, 7, // front (+z)
    0, 2, 1, 0, 3, 2, // back (-z)
    1, 2, 6, 1, 6, 5, // right (+x)
    0, 7, 3, 0, 4, 7, // left (-x)
  ]);
  return { positions, indices };
}
/** Triangles of a y-axis cylinder (radius r, half height h) with outward normals, `seg` sides. */
export function cylinderTriangles(r, h, seg = 16) {
  const positions = new Float32Array((seg * 2 + 2) * 3);
  const indices = new Uint32Array(seg * 12);
  for (let s = 0; s < seg; s++) {
    const a = (s / seg) * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r;
    positions.set([x, -h, z], s * 3); positions.set([x, h, z], (seg + s) * 3);
  }
  const bc = seg * 2, tc = seg * 2 + 1;
  positions.set([0, -h, 0], bc * 3); positions.set([0, h, 0], tc * 3);
  let k = 0;
  for (let s = 0; s < seg; s++) {
    const n = (s + 1) % seg;
    indices.set([tc, seg + n, seg + s], k); k += 3;          // top cap (+y)
    indices.set([bc, s, n], k); k += 3;                      // bottom cap (-y)
    indices.set([s, seg + n, n, s, seg + s, seg + n], k); k += 6; // side (outward)
  }
  return { positions, indices };
}

/**
 * Creates a physics world.
 * @param {object} [opts]
 * @param {number|{x,y,z}} [opts.gravity=-9.81]  gravity (number = y component)
 * @param {number} [opts.fixedDt=1/60]           internal fixed step; `step(dt)` runs as many of these as dt covers
 * @param {number} [opts.maxSubSteps=4]          cap per `step()` call (a stalled server never spirals)
 */
export async function createPhysics(opts = {}) {
  const RAPIER = await loadRapier();
  const gravity = toVec(opts.gravity ?? -9.81);
  const fixedDt = opts.fixedDt ?? 1 / 60;
  const maxSubSteps = opts.maxSubSteps ?? 4;
  const world = new RAPIER.World(gravity);
  world.timestep = fixedDt;
  const eventQueue = new RAPIER.EventQueue(true);
  const collisionListeners = [];
  const userByCollider = new Map(); // collider handle -> user data
  const userByBody = new Map();     // body handle -> user data
  const navExcluded = new Set();    // collider handles left out of staticTriangles()
  const characters = new Set();     // collider handles of character controllers (skipped by other controllers)
  const wrappers = new Map();       // body handle -> wrapper (dynamic/kinematic bodies, controllers)
  let dirty = true;                 // colliders added/removed/moved by hand since the last step -> queries need a sync
  let accumulator = 0;
  const stats = { bodies: 0, colliders: 0, lastStepMs: 0, substeps: 0 };

  const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
  const ballShape = new RAPIER.Ball(1);
  const IDENT = { x: 0, y: 0, z: 0, w: 1 };

  const userOf = (collider) => {
    if (!collider) return undefined;
    const u = userByCollider.get(collider.handle);
    if (u !== undefined) return u;
    const b = collider.parent();
    return b ? userByBody.get(b.handle) : undefined;
  };
  const colliderOf = (target) => (target?.collider ? target.collider : target && typeof target.shapeType === "function" ? target : null);
  const bodyOf = (target) => (target?.body ? target.body : target && typeof target.bodyType === "function" ? target : null);

  /** Runs a zero-time step so queries see colliders created / moved since the last step. */
  function sync() {
    const ts = world.timestep;
    world.timestep = 0;
    world.step();
    world.timestep = ts;
    dirty = false;
  }
  const ensureSynced = () => { if (dirty) sync(); };

  function applyCommon(desc, o = {}) {
    if (o.friction != null) desc.setFriction(o.friction);
    if (o.restitution != null) desc.setRestitution(o.restitution);
    if (o.density != null) desc.setDensity(o.density);
    if (o.mass != null) desc.setMass(o.mass);
    if (o.sensor) desc.setSensor(true);
    if (o.events || collisionListeners.length) desc.setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
    return desc;
  }
  function registerCollider(collider, user, o = {}) {
    if (user !== undefined) userByCollider.set(collider.handle, user);
    if (o.nav === false || o.sensor) navExcluded.add(collider.handle);
    stats.colliders++;
    dirty = true;
    return collider;
  }

  // ---------------------------------------------------------------- static colliders
  /** Axis-aligned or rotated box: centre (x, y, z), full size (sx, sy, sz), rotation as yaw/pitch/roll or `rotation` quaternion. */
  function addStaticBox(b, user, o = {}) {
    const desc = RAPIER.ColliderDesc.cuboid(b.sx / 2, b.sy / 2, b.sz / 2).setTranslation(b.x, b.y, b.z);
    const q = b.rotation ? toQuat(b.rotation) : b.yaw || b.pitch || b.roll ? quatFromEuler(b.yaw ?? 0, b.pitch ?? 0, b.roll ?? 0) : null;
    if (q) desc.setRotation(q);
    return registerCollider(world.createCollider(applyCommon(desc, o)), user, o);
  }
  /**
   * Triangle mesh collider from a soup (`positions` xyz triples, `indices` triangle vertex indices). Optional pose
   * `{ position:{x,y,z}, rotation|yaw, scale: number|{x,y,z} }` is baked into the vertices (trimeshes cannot be
   * scaled by Rapier). Wind triangles counter-clockwise seen from outside (normals pointing out / up): collision
   * works either way but the navmesh build only walks on up-facing triangles.
   */
  function addStaticMesh(positions, indices, pose = {}, user, o = {}) {
    let pos = positions instanceof Float32Array ? positions : Float32Array.from(positions);
    const idx = indices instanceof Uint32Array ? indices : Uint32Array.from(indices);
    if (pose.position || pose.rotation != null || pose.yaw != null || pose.scale != null) {
      pos = new Float32Array(pos);
      const s = pose.scale == null ? { x: 1, y: 1, z: 1 } : typeof pose.scale === "number" ? { x: pose.scale, y: pose.scale, z: pose.scale } : pose.scale;
      const q = toQuat(pose.rotation ?? pose.yaw);
      const t = pose.position || { x: 0, y: 0, z: 0 };
      const v = { x: 0, y: 0, z: 0 };
      for (let k = 0; k < pos.length; k += 3) {
        v.x = pos[k] * s.x; v.y = pos[k + 1] * s.y; v.z = pos[k + 2] * s.z;
        const r = rotateVec(q, v);
        pos[k] = r.x + (t.x || 0); pos[k + 1] = r.y + (t.y || 0); pos[k + 2] = r.z + (t.z || 0);
      }
    }
    const desc = RAPIER.ColliderDesc.trimesh(pos, idx);
    return registerCollider(world.createCollider(applyCommon(desc, o)), user, o);
  }
  /**
   * Heightfield terrain. `heights`: Float32Array of (rows+1)*(cols+1) samples in Rapier's layout (see
   * `heightfieldTriangles`), or a function h(x, z) (relative to the centre) sampled for you, or a 2-D array
   * `heights[i][j]` (i along z, j along x). `scale = { x: width, y: heightMultiplier, z: depth }`; `position` is the
   * centre of the field (its y is added to every height).
   */
  function addHeightfield(rows, cols, heights, scale, position = { x: 0, y: 0, z: 0 }, user, o = {}) {
    let h;
    if (typeof heights === "function") h = sampleHeightfield(rows, cols, scale.x, scale.z, heights);
    else if (Array.isArray(heights) && Array.isArray(heights[0])) {
      h = new Float32Array((rows + 1) * (cols + 1));
      for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) h[j * (rows + 1) + i] = heights[i][j];
    } else h = heights instanceof Float32Array ? heights : Float32Array.from(heights);
    if (h.length !== (rows + 1) * (cols + 1)) throw new Error(`heightfield needs (rows+1)*(cols+1) = ${(rows + 1) * (cols + 1)} samples, got ${h.length}`);
    const desc = RAPIER.ColliderDesc.heightfield(rows, cols, h, { x: scale.x, y: scale.y ?? 1, z: scale.z }).setTranslation(position.x || 0, position.y || 0, position.z || 0);
    return registerCollider(world.createCollider(applyCommon(desc, o)), user, o);
  }
  /** Static y-axis cylinder (centre, radius, full height) — pillars, tree trunks, barrels. */
  function addStaticCylinder(c, user, o = {}) {
    const desc = RAPIER.ColliderDesc.cylinder(c.height / 2, c.radius).setTranslation(c.x, c.y, c.z);
    if (c.rotation != null || c.yaw || c.pitch || c.roll) desc.setRotation(toQuat(c.rotation ?? { yaw: c.yaw, pitch: c.pitch, roll: c.roll }));
    return registerCollider(world.createCollider(applyCommon(desc, o)), user, o);
  }
  /** Static sphere (centre, radius). */
  function addStaticBall(c, user, o = {}) {
    return registerCollider(world.createCollider(applyCommon(RAPIER.ColliderDesc.ball(c.radius).setTranslation(c.x, c.y, c.z), o)), user, o);
  }
  /** Any ColliderDesc you built yourself (`physics.RAPIER.ColliderDesc.*`), registered like the others. */
  function addStaticCollider(desc, user, o = {}) { return registerCollider(world.createCollider(applyCommon(desc, o)), user, o); }

  // ---------------------------------------------------------------- bodies
  function wrapBody(body, collider, user, kind) {
    const w = {
      kind, body, collider, user,
      /** Centre position {x,y,z} (live object; copy if you keep it). */
      position() { return body.translation(); },
      rotation() { return body.rotation(); },
      velocity() { return body.linvel(); },
      angularVelocity() { return body.angvel(); },
      setPosition(p, rot) { body.setTranslation(p, true); if (rot) body.setRotation(toQuat(rot), true); dirty = true; },
      setVelocity(v) { body.setLinvel(v, true); },
      applyImpulse(v) { body.applyImpulse(v, true); },
      applyForce(v) { body.addForce(v, true); },
      isSleeping() { return body.isSleeping(); },
      remove() { removeBody(w); },
    };
    if (user !== undefined) userByBody.set(body.handle, user);
    wrappers.set(body.handle, w);
    stats.bodies++;
    return w;
  }
  function bodyDesc(kind, b) {
    const d = kind === "dynamic" ? RAPIER.RigidBodyDesc.dynamic() : kind === "kinematicVelocity" ? RAPIER.RigidBodyDesc.kinematicVelocityBased() : kind === "kinematic" ? RAPIER.RigidBodyDesc.kinematicPositionBased() : RAPIER.RigidBodyDesc.fixed();
    d.setTranslation(b.x, b.y, b.z);
    if (b.rotation != null || b.yaw || b.pitch || b.roll) d.setRotation(toQuat(b.rotation ?? { yaw: b.yaw, pitch: b.pitch, roll: b.roll }));
    if (b.linearDamping != null) d.setLinearDamping(b.linearDamping);
    if (b.angularDamping != null) d.setAngularDamping(b.angularDamping);
    if (b.ccd) d.setCcdEnabled(true);
    if (b.gravityScale != null) d.setGravityScale(b.gravityScale);
    if (b.velocity) d.setLinvel(b.velocity.x, b.velocity.y, b.velocity.z);
    if (b.lockRotations) d.lockRotations();
    if (b.canSleep === false) d.setCanSleep(false);
    return d;
  }
  /** Dynamic box: centre, full size, optional mass|density, friction, restitution, damping, ccd, velocity, lockRotations. */
  function addDynamicBox(b, user) {
    const body = world.createRigidBody(bodyDesc("dynamic", b));
    const collider = world.createCollider(applyCommon(RAPIER.ColliderDesc.cuboid(b.sx / 2, b.sy / 2, b.sz / 2), b), body);
    registerCollider(collider, undefined, { nav: false, events: b.events });
    return wrapBody(body, collider, user, "dynamic");
  }
  /** Dynamic sphere: centre, radius (+ the options of addDynamicBox). Projectiles: `ccd: true`, `events: true`. */
  function addDynamicBall(b, user) {
    const body = world.createRigidBody(bodyDesc("dynamic", b));
    const collider = world.createCollider(applyCommon(RAPIER.ColliderDesc.ball(b.radius), b), body);
    registerCollider(collider, undefined, { nav: false, events: b.events });
    return wrapBody(body, collider, user, "dynamic");
  }
  /** Dynamic capsule (y axis): centre, radius, height (total). Ragdoll-ish props, barrels on their side with `roll`. */
  function addDynamicCapsule(b, user) {
    const body = world.createRigidBody(bodyDesc("dynamic", b));
    const collider = world.createCollider(applyCommon(RAPIER.ColliderDesc.capsule(Math.max(0, b.height / 2 - b.radius), b.radius), b), body);
    registerCollider(collider, undefined, { nav: false, events: b.events });
    return wrapBody(body, collider, user, "dynamic");
  }
  /**
   * Kinematic box (moving platforms, doors, elevators): you drive it with `setTarget(p, rot)` every tick and the
   * physics moves it there during `step()`, pushing dynamic bodies and (with the controller's default) carrying
   * characters standing on it only if you move them yourself. Excluded from the navmesh by default (`nav: true` to include its rest pose).
   */
  function addKinematicBox(b, user) {
    const body = world.createRigidBody(bodyDesc("kinematic", b));
    const collider = world.createCollider(applyCommon(RAPIER.ColliderDesc.cuboid(b.sx / 2, b.sy / 2, b.sz / 2), b), body);
    registerCollider(collider, undefined, { nav: b.nav === true ? true : false, events: b.events });
    const w = wrapBody(body, collider, user, "kinematic");
    w.setTarget = (p, rot) => { body.setNextKinematicTranslation(p); if (rot) body.setNextKinematicRotation(toQuat(rot)); };
    return w;
  }
  /** Removes a body wrapper, a RigidBody, or a static Collider (and its user data). */
  function removeBody(target) {
    if (!target) return;
    const body = bodyOf(target);
    if (body) {
      for (let i = 0; i < body.numColliders(); i++) { const c = body.collider(i); userByCollider.delete(c.handle); navExcluded.delete(c.handle); characters.delete(c.handle); stats.colliders--; }
      userByBody.delete(body.handle);
      wrappers.delete(body.handle);
      world.removeRigidBody(body);
      stats.bodies--;
    } else {
      const c = colliderOf(target);
      if (!c) return;
      userByCollider.delete(c.handle); navExcluded.delete(c.handle); characters.delete(c.handle);
      world.removeCollider(c, false);
      stats.colliders--;
    }
    dirty = true;
  }

  // ---------------------------------------------------------------- character controller
  /**
   * Kinematic capsule driven by Rapier's KinematicCharacterController (slides along walls, climbs slopes up to
   * `slopeLimit` degrees, auto-steps ledges up to `stepHeight`, snaps to the ground when walking down stairs).
   * `position` and `.position` are the FEET (bottom of the capsule). Characters pass through each other by default
   * (`collideWithCharacters: true` to block); dynamic bodies are pushed (`pushMass` = character mass for impulses).
   */
  function characterController(c = {}, user) {
    const radius = c.radius ?? 0.4, height = Math.max(c.height ?? 1.8, radius * 2 + 0.01);
    const halfHeight = height / 2 - radius, feet = height / 2;
    const p = c.position || { x: 0, y: 0, z: 0 };
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(p.x, p.y + feet, p.z));
    const collider = world.createCollider(RAPIER.ColliderDesc.capsule(halfHeight, radius).setFriction(0), body);
    if (c.sensor) collider.setSensor(true);
    registerCollider(collider, undefined, { nav: false });
    characters.add(collider.handle);
    const cc = world.createCharacterController(c.skin ?? 0.03);
    cc.setUp({ x: 0, y: 1, z: 0 });
    cc.setSlideEnabled(true);
    cc.setMaxSlopeClimbAngle((c.slopeLimit ?? 50) * DEG);
    cc.setMinSlopeSlideAngle((c.slideAngle ?? (c.slopeLimit ?? 50) + 5) * DEG);
    const stepHeight = c.stepHeight ?? 0.5;
    if (stepHeight > 0) cc.enableAutostep(stepHeight, c.stepWidth ?? Math.min(0.3, radius * 0.75), true); else cc.disableAutostep();
    cc.enableSnapToGround(c.snapDistance ?? Math.max(0.2, stepHeight));
    cc.setApplyImpulsesToDynamicBodies(true);
    cc.setCharacterMass(c.pushMass ?? 70);
    const collideWithCharacters = !!c.collideWithCharacters;
    const predicate = (other) => (collideWithCharacters || !characters.has(other.handle)) && !(ctrl.ignore && ctrl.ignore(other, userOf(other)));
    const g = c.gravity ?? gravity.y;
    const maxFall = c.maxFallSpeed ?? 50;
    const pos = { x: p.x, y: p.y, z: p.z }; // feet
    const actual = { x: 0, y: 0, z: 0 };
    const ctrl = {
      kind: "character", body, collider, user, raw: cc,
      radius, height, stepHeight,
      /** Feet position (live object, updated by move/walk/setPosition). */
      position: pos,
      velocity: { x: 0, y: 0, z: 0 },
      grounded: false,
      /** Set to a function (collider, user) => true to ignore extra colliders (e.g. your own projectiles). */
      ignore: null,
      /** Moves by the desired displacement, sliding/stepping against the world; returns the actual displacement. */
      move(disp) {
        ensureSynced();
        cc.computeColliderMovement(collider, disp, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, predicate);
        const mv = cc.computedMovement();
        actual.x = mv.x; actual.y = mv.y; actual.z = mv.z;
        pos.x += mv.x; pos.y += mv.y; pos.z += mv.z;
        body.setTranslation({ x: pos.x, y: pos.y + feet, z: pos.z }, false);
        body.setNextKinematicTranslation({ x: pos.x, y: pos.y + feet, z: pos.z });
        world.propagateModifiedBodyPositionsToColliders();
        ctrl.grounded = cc.computedGrounded();
        return actual;
      },
      /**
       * Walks with horizontal velocity (vx, vz) m/s for dt seconds, applying gravity and an optional jump
       * (`jump: true` uses `jumpSpeed`, a number is the take-off speed). Returns { grounded, vy, position, blocked }.
       */
      walk(input, dt) {
        const v = ctrl.velocity;
        v.x = input.vx ?? 0; v.z = input.vz ?? 0;
        const wasGrounded = ctrl.grounded;
        if (input.jump && wasGrounded) { v.y = typeof input.jump === "number" ? input.jump : c.jumpSpeed ?? 7; ctrl.grounded = false; }
        else v.y = Math.max(-maxFall, v.y + g * dt);
        const wantY = v.y * dt;
        ctrl.move({ x: v.x * dt, y: wantY, z: v.z * dt });
        if (ctrl.grounded && v.y < 0) v.y = 0;
        if (v.y > 0 && actual.y < wantY - 1e-4) v.y = 0;           // bumped a ceiling
        const hx = v.x * dt, hz = v.z * dt;
        const blocked = hx * hx + hz * hz > 1e-8 && (actual.x * hx + actual.z * hz) < 0.25 * (hx * hx + hz * hz);
        return { grounded: ctrl.grounded, vy: v.y, position: pos, blocked };
      },
      /** Teleports the feet to p (and resets the velocity). */
      setPosition(p2) {
        pos.x = p2.x; pos.y = p2.y; pos.z = p2.z;
        ctrl.velocity.x = ctrl.velocity.y = ctrl.velocity.z = 0;
        body.setTranslation({ x: pos.x, y: pos.y + feet, z: pos.z }, false);
        body.setNextKinematicTranslation({ x: pos.x, y: pos.y + feet, z: pos.z });
        world.propagateModifiedBodyPositionsToColliders();
        dirty = true;
      },
      /** Enables/disables the capsule for raycasts and other characters (dead players): takes effect at the next step. */
      setEnabled(on) { collider.setEnabled(on); dirty = true; },
      remove() { world.removeCharacterController(cc); removeBody(ctrl); },
    };
    if (user !== undefined) userByBody.set(body.handle, user);
    wrappers.set(body.handle, ctrl);
    stats.bodies++;
    return ctrl;
  }

  // ---------------------------------------------------------------- queries
  function filterArgs(f) {
    let flags = 0;
    if (!f) return [flags, undefined, undefined, undefined, undefined];
    if (f.excludeSensors) flags |= RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
    if (f.onlyStatic) flags |= RAPIER.QueryFilterFlags.ONLY_FIXED;
    if (f.onlyDynamic) flags |= RAPIER.QueryFilterFlags.ONLY_DYNAMIC;
    if (f.excludeDynamic) flags |= RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC;
    let exCol, exBody, predicate = null;
    const ex = f.exclude;
    if (ex) {
      const list = Array.isArray(ex) ? ex : [ex];
      if (list.length === 1) { const b = bodyOf(list[0]); if (b) exBody = b; else exCol = colliderOf(list[0]); }
      else {
        const set = new Set();
        for (const t of list) { const b = bodyOf(t); if (b) { for (let i = 0; i < b.numColliders(); i++) set.add(b.collider(i).handle); } else { const cl = colliderOf(t); if (cl) set.add(cl.handle); } }
        predicate = (col) => !set.has(col.handle);
      }
    }
    if (f.predicate) { const up = f.predicate, prev = predicate; predicate = (col) => (!prev || prev(col)) && up(col, userOf(col)); }
    return [flags, undefined, exCol, exBody, predicate || undefined];
  }
  const hitOut = { point: { x: 0, y: 0, z: 0 }, normal: { x: 0, y: 0, z: 0 }, distance: 0, collider: null, body: null, user: undefined };
  /**
   * Closest hit along a ray. `dir` need not be normalised; `maxDist` in metres. filter: { exclude: collider|body|wrapper|[...],
   * excludeSensors, onlyStatic, onlyDynamic, predicate(collider, user) }. Returns a REUSED hit object (copy what you keep) or null.
   */
  function raycast(origin, dir, maxDist = 100, filter) {
    ensureSynced();
    const len = Math.hypot(dir.x, dir.y, dir.z) || 1;
    ray.origin.x = origin.x; ray.origin.y = origin.y; ray.origin.z = origin.z;
    ray.dir.x = dir.x / len; ray.dir.y = dir.y / len; ray.dir.z = dir.z / len;
    const [flags, groups, exCol, exBody, pred] = filterArgs(filter);
    const h = world.castRayAndGetNormal(ray, maxDist, filter?.solid ?? true, flags, groups, exCol, exBody, pred);
    if (!h) return null;
    const t = h.timeOfImpact;
    hitOut.point.x = ray.origin.x + ray.dir.x * t; hitOut.point.y = ray.origin.y + ray.dir.y * t; hitOut.point.z = ray.origin.z + ray.dir.z * t;
    hitOut.normal.x = h.normal.x; hitOut.normal.y = h.normal.y; hitOut.normal.z = h.normal.z;
    hitOut.distance = t; hitOut.collider = h.collider; hitOut.body = h.collider.parent(); hitOut.user = userOf(h.collider);
    return hitOut;
  }
  /** Ground height under (x, z) searching down from `fromY` — null when nothing below. */
  function groundHeight(x, z, fromY = 500, maxDepth = 1000, filter) {
    const h = raycast({ x, y: fromY, z }, { x: 0, y: -1, z: 0 }, maxDepth, filter);
    return h ? h.point.y : null;
  }
  /** Every collider intersecting a sphere → [{ collider, body, user }] (allocates; call it on events, not per tick per entity). */
  function overlapSphere(center, radius, filter) {
    ensureSynced();
    ballShape.radius = radius;
    const [flags, groups, exCol, exBody, pred] = filterArgs(filter);
    const out = [];
    world.intersectionsWithShape(center, IDENT, ballShape, (col) => { out.push({ collider: col, body: col.parent(), user: userOf(col) }); return true; }, flags, groups, exCol, exBody, pred);
    return out;
  }
  /** Sweeps a sphere from `origin` along `dir` (metres) → first hit { point, normal, distance, collider, body, user } | null. */
  function sphereCast(origin, dir, radius, maxDist = 100, filter) {
    ensureSynced();
    const len = Math.hypot(dir.x, dir.y, dir.z) || 1;
    ballShape.radius = radius;
    const vel = { x: dir.x / len, y: dir.y / len, z: dir.z / len };
    const [flags, groups, exCol, exBody, pred] = filterArgs(filter);
    const h = world.castShape(origin, IDENT, vel, ballShape, 0, maxDist, true, flags, groups, exCol, exBody, pred);
    if (!h) return null;
    const t = h.time_of_impact ?? h.timeOfImpact;
    hitOut.point.x = h.witness1.x; hitOut.point.y = h.witness1.y; hitOut.point.z = h.witness1.z;
    hitOut.normal.x = h.normal1.x; hitOut.normal.y = h.normal1.y; hitOut.normal.z = h.normal1.z;
    hitOut.distance = t; hitOut.collider = h.collider; hitOut.body = h.collider.parent(); hitOut.user = userOf(h.collider);
    return hitOut;
  }

  // ---------------------------------------------------------------- stepping
  /**
   * Advances the simulation by dt seconds using fixed sub-steps (deterministic for a given sequence of dt values).
   * Returns the number of sub-steps run. Also fires collision listeners.
   */
  function step(dt) {
    const t0 = (typeof performance !== "undefined" ? performance : Date).now();
    accumulator += Math.max(0, dt || 0);
    let n = 0;
    while (accumulator >= fixedDt - 1e-9 && n < maxSubSteps) { world.step(eventQueue); accumulator -= fixedDt; n++; drainEvents(); }
    if (n === maxSubSteps) accumulator = 0;
    if (n === 0) sync();
    dirty = false;
    stats.substeps = n;
    stats.lastStepMs = (typeof performance !== "undefined" ? performance : Date).now() - t0;
    return n;
  }
  function drainEvents() {
    if (!collisionListeners.length) return;
    eventQueue.drainCollisionEvents((h1, h2, started) => {
      const c1 = world.getCollider(h1), c2 = world.getCollider(h2);
      const u1 = userOf(c1), u2 = userOf(c2);
      for (const fn of collisionListeners) fn(u1, u2, started, c1, c2);
    });
  }
  /** Registers fn(userA, userB, started, colliderA, colliderB). Only colliders created with `events: true` (and the ones after the first listener) report. */
  function onCollision(fn) { collisionListeners.push(fn); return () => { const i = collisionListeners.indexOf(fn); if (i >= 0) collisionListeners.splice(i, 1); }; }

  // ---------------------------------------------------------------- user data + geometry export
  function setUserData(target, data) {
    const b = bodyOf(target);
    if (b) userByBody.set(b.handle, data); else { const c = colliderOf(target); if (c) userByCollider.set(c.handle, data); }
    if (target && typeof target === "object" && "user" in target) target.user = data;
  }
  function getUserData(target) {
    const b = bodyOf(target);
    if (b) return userByBody.get(b.handle);
    return userOf(colliderOf(target));
  }

  /**
   * All static (fixed, non-sensor, not `nav: false`) colliders as one triangle soup in world space, boxes/cylinders/
   * balls/capsules tessellated, trimeshes and heightfields copied — ready for `buildNavMesh`. Winding: outward /
   * counter-clockwise from above for generated shapes; trimeshes keep yours.
   */
  function staticTriangles(opts = {}) {
    const posChunks = [], idxChunks = [];
    let total = 0, nTri = 0;
    const push = (tri, t, q) => {
      const p = new Float32Array(tri.positions.length);
      const v = { x: 0, y: 0, z: 0 };
      for (let k = 0; k < p.length; k += 3) {
        v.x = tri.positions[k]; v.y = tri.positions[k + 1]; v.z = tri.positions[k + 2];
        const r = q.w === 1 && q.x === 0 && q.y === 0 && q.z === 0 ? v : rotateVec(q, v);
        p[k] = r.x + t.x; p[k + 1] = r.y + t.y; p[k + 2] = r.z + t.z;
      }
      const idx = new Uint32Array(tri.indices.length);
      for (let k = 0; k < idx.length; k++) idx[k] = tri.indices[k] + total;
      posChunks.push(p); idxChunks.push(idx); total += p.length / 3; nTri += idx.length / 3;
    };
    world.forEachCollider((col) => {
      const parent = col.parent();
      if (parent && !parent.isFixed() && !(opts.includeKinematic && parent.isKinematic())) return;
      if (col.isSensor() || navExcluded.has(col.handle)) return;
      if (opts.include && !opts.include(col, userOf(col))) return;
      const t = col.translation(), q = col.rotation(), st = col.shapeType(), ST = RAPIER.ShapeType;
      if (st === ST.Cuboid) { const he = col.halfExtents(); push(boxTriangles(he.x, he.y, he.z), t, q); }
      else if (st === ST.TriMesh) push({ positions: col.vertices(), indices: col.indices() }, t, q);
      else if (st === ST.HeightField) push(heightfieldTriangles(col.heightfieldNRows(), col.heightfieldNCols(), col.heightfieldHeights(), col.heightfieldScale()), t, q);
      else if (st === ST.Cylinder) push(cylinderTriangles(col.radius(), col.halfHeight(), 16), t, q);
      else if (st === ST.Capsule) push(cylinderTriangles(col.radius(), col.halfHeight() + col.radius(), 12), t, q);
      else if (st === ST.Ball) { const r = col.radius(); push(cylinderTriangles(r, r * 0.9, 12), t, q); }
      // other shapes (cones, convex hulls, compounds) are ignored: use trimeshes for anything bots must walk on
    });
    const positions = new Float32Array(total * 3), indices = new Uint32Array(nTri * 3);
    let po = 0, io = 0;
    for (const p of posChunks) { positions.set(p, po); po += p.length; }
    for (const i of idxChunks) { indices.set(i, io); io += i.length; }
    return { positions, indices };
  }

  /** Line segments for a debug overlay: Float32Array of xyz pairs (Rapier's debug render), colors RGBA per vertex. */
  function debugLines() { const d = world.debugRender(); return { vertices: d.vertices, colors: d.colors }; }

  return {
    RAPIER, world, gravity, fixedDt, stats,
    step, sync, onCollision,
    addStaticBox, addStaticMesh, addHeightfield, addStaticCylinder, addStaticBall, addStaticCollider,
    addDynamicBox, addDynamicBall, addDynamicCapsule, addKinematicBox, removeBody,
    characterController,
    raycast, sphereCast, overlapSphere, groundHeight,
    setUserData, getUserData, userOf,
    staticTriangles, debugLines,
    /** Iterates every dynamic/kinematic wrapper and controller: fn(wrapper). */
    forEachBody(fn) { for (const w of wrappers.values()) fn(w); },
    dispose() { eventQueue.free(); world.free(); },
  };
}
