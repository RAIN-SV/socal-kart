// 11/10 b: solid props through Rapier (vendor @dimforge/rapier3d-compat via engine/server/physics.js). The props a
// player SEES (palms, stands, the set pieces, the big landmarks …) are baked by scripts/bake-solids.mjs into
// shared/solids.json as oriented boxes; here they become static Rapier cuboids, and every kart's move of the tick is
// SWEPT against them (shape cast of the kart's ball) — no tunnelling at boost speed, the kart stops on the surface
// it hit and slides along it, losing speed like a wall hit.
import { loadRapier } from "../engine/server/physics.js";
import SOLIDS from "../shared/solids.json" with { type: "json" };
import { KART, KART_CLASSES } from "../shared/tuning.js";
import { resetKart } from "./physics.js";
const MED = KART_CLASSES.medium;
let R = null;
try { R = await loadRapier(); } catch (e) { console.warn("[solids] rapier unavailable — props are not solid", e?.message); }
let world = null, worldKey = "", ball = null, ballR = 0;

/** (Re)builds the static colliders for a track (index, mirror). Cheap: ~100 cuboids, once per race. */
export function useSolids(index, mirror) {
  if (!R) return;
  const key = `${index}${mirror ? "m" : "n"}`; if (key === worldKey) return;
  worldKey = key; if (world) { try { world.free(); } catch { /* gone */ } }
  world = new R.World({ x: 0, y: -20, z: 0 });
  for (const [x, z, y, hx, hz, h, yaw] of SOLIDS[key] || []) {
    const d = R.ColliderDesc.cuboid(Math.max(0.2, hx), Math.max(0.5, h / 2), Math.max(0.2, hz)).setTranslation(x, y + h / 2, z).setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
    world.createCollider(d);
  }
  world.step();   // builds the query BVH
}

const _p = { x: 0, y: 0, z: 0 }, _v = { x: 0, y: 0, z: 0 }, _q = { x: 0, y: 0, z: 0, w: 1 };
/** Sweeps kart k from (px, pz) to its new (x, z); on a hit it stops at the surface, slides the rest along it and
 *  loses speed. Returns the hit speed (m/s into the surface) or 0. */
export function sweepKart(k, px, pz, env) {
  if (!world || px == null) return 0;
  const r = KART.radius * ((k.cls || MED).size ?? 1) * 0.9;
  if (!ball || Math.abs(ballR - r) > 1e-3) { ball = new R.Ball(r); ballR = r; }
  const y = (k.y ?? 0) + r + 0.15;
  let dx = k.x - px, dz = k.z - pz, x = px, z = pz, into = 0, hitAny = false;
  // depenetrate first (spawned / respawned / squeezed into a prop): out to the nearest surface + the ball radius
  { _p.x = x; _p.y = y; _p.z = z; const pr = world.projectPoint(_p, false);
    if (pr) { const qx = pr.point.x - x, qz = pr.point.z - z, d = Math.hypot(qx, qz), d3 = Math.hypot(qx, pr.point.y - y, qz);
      if ((pr.isInside || d3 < r) && d > 1e-4) { let nx = pr.isInside ? qx : -qx, nz = pr.isInside ? qz : -qz; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
        const push = pr.isInside ? d + r + 0.02 : r - d + 0.02; x += nx * push; z += nz * push; hitAny = true; } } }
  for (let it = 0; it < 2; it++) {
    const len = Math.hypot(dx, dz); if (len < 1e-4) break;
    _p.x = x; _p.y = y; _p.z = z; _v.x = dx; _v.y = 0; _v.z = dz;
    const hit = world.castShape(_p, _q, _v, ball, 0.02, 1, false);
    if (!hit) { x += dx; z += dz; break; }
    hitAny = true;
    const toi = Math.max(0, hit.time_of_impact ?? hit.toi ?? 0);
    let nx = hit.normal1?.x ?? 0, nz = hit.normal1?.z ?? 0; const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
    if (nx * dx + nz * dz > 0) { nx = -nx; nz = -nz; }   // normal points back at the kart
    x += dx * toi; z += dz * toi;
    const rx = dx * (1 - toi), rz = dz * (1 - toi), dn = rx * nx + rz * nz;
    dx = rx - dn * nx; dz = rz - dn * nz;                    // slide the rest along the surface
    into = Math.max(into, -((k.vx || 0) * nx + (k.vz || 0) * nz));
    if (into > 0) { const vn = (k.vx || 0) * nx + (k.vz || 0) * nz; if (vn < 0) { k.vx -= vn * nx; k.vz -= vn * nz; } }
  }
  if (!hitAny) { k._stuck = 0; return 0; }
  k._stuck = Math.abs(k.speed) < 2 ? (k._stuck || 0) + 1 : 0;
  if (k._stuck > 240) { k._stuck = 0; resetKart(k, env); return 0; }   // wedged against a prop for ~2 s: back on the road
  k.x = x; k.z = z;
  if (into <= 0) return 0;
  if (process.env.SOLIDS_LOG) console.error(`[solids] ${k.name || k.id} ${x.toFixed(0)},${z.toFixed(0)} v${into.toFixed(1)}`);
  k.speed *= (k.cls || MED).armor ? 0.88 : into > 6 ? 0.35 : 0.6;   // 犀牛 armour
  if (into > 3 && !(k.bumpT > 0)) { k.bumpT = 0.3; env?.event?.({ t: "bump", a: k.id, b: null, x: +k.x.toFixed(1), z: +k.z.toFixed(1), v: +into.toFixed(1) }); }
  return into;
}
export const solidsReady = () => !!world;
