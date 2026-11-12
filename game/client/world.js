// ============================================================================================================
// SCENERY — SoCal (R4 dev version). Southern California coast: Pacific Coast Highway with tall skinny palms,
// stucco beach houses with terracotta roofs, lifeguard towers, a warm golden haze over a deep blue sea. The track
// engine draws the underwater reef (kelp, coral) and the power-line rail (poles + wires) itself.
// Generated Meshy props (scripts/gen-socal-props.mjs) replace the procedural fallbacks once listed in PROPS.
// ============================================================================================================

/** Meshy props ready in assets/props/<name>/<name>.glb. Until a name is listed, its procedural fallback is used. */
import { LIB as LIB_ALL } from "./props.lib.js";
/** 11/05: vehicle-like props never dress the roadside at random — at kart scale they read as rivals (a group may still
 *  place one on purpose, e.g. the pickup at the canyon gas stop). */
const VEHICLES = new Set(["bumper_car", "rusty_pickup_truck", "food_truck_burger", "taco_truck", "loudspeaker_van", "scooter_parked", "wooden_wagon", "submarine_toy", "fishing_boat", "rowboat", "pirate_ship_ride", "hot_air_balloon"]);
const LIB = LIB_ALL.filter((p) => !VEHICLES.has(p.name));

/** Hand-picked Meshy props (R4), used besides the R5 library (client/props.lib.js). */
export const PROPS = {
  palm_tree: { slots: "roadside", height: 9 },
  surfboard_rack: { slots: "roadside", height: 2.2 },
  beach_house: { slots: "landmarks", height: 7 },
  lifeguard_tower: { slots: "landmarks", height: 6 },
  taco_truck: { slots: "landmarks", height: 3.6, yaw: 0 },   // serving-window side toward the road
};

/** SoCal sky: clear blue at the top, warm hazy horizon (sunset / night keep their own colors). */
export const SKY = { background: 0x4fb2ef, fog: 0xbfe3f5 };   // R4: a light warm haze washed the frame out (sat 0.32 vs MK8 0.51)

/** Share of the free far decoration kept per quality tier. */
export const DENSITY = { high: 1, medium: 0.6, low: 0.3 };

const has = (n) => Object.prototype.hasOwnProperty.call(PROPS, n);
const share = (list, k, n) => list.filter((_, i) => i % n === k);

export function buildWorld(w) {
  if (SKY.background != null || SKY.fog != null) w.sky(SKY.background, SKY.fog);
  const idx = w.track.index, time = w.track.time;
  const seaColor = time === "night" ? 0x1f4e8a : time === "sunset" ? 0x2f6fb0 : 0x1f9fd6;
  if (w.TRACK.waterY == null) { w.water({ y: -0.35, color: seaColor }); buildBay(w, seaColor); }   // the R4 track floods its own sea (TRACK.waterY)
  const extra = [];
  const rnd = seeded(11 + idx * 31 + (w.track.mirror ? 7 : 0));
  const inArch = (s) => (w.TRACK.arches || []).some((a) => { const m = 8 / w.TRACK.L, s0 = (a.s0 - m + 1) % 1, s1 = (a.s1 + m) % 1; return s0 <= s1 ? s >= s0 && s <= s1 : s >= s0 || s <= s1; });
  const keep = (list) => (list || []).filter((p) => p.s == null || !inArch(p.s));   // nothing inside the whale arch
  // themed groups (TRACKS[i].groups, 11/05): little scenes of 3–5 props that belong together (a drinks stand with its
  // cooler and umbrella, a lifeguard post, a shipwreck with its chest and anchor …) instead of one random prop per slot;
  // the plain roadside slots next to a group stay empty so the scene reads
  const GROUPS = placeGroups(w);
  seaFloor(w, rnd);
  const nearGroup = (p) => GROUPS.some((g) => Math.hypot(p.x - g.x, p.z - g.z) < g.r);
  const keep2 = (list) => keep(list).filter((p) => !nearGroup(p));
  const road = keep2(w.slots.roadside), bar = keep(w.slots.barriers), land = keep2(w.slots.landmarks);
  road.forEach((s) => { s.big = BIG.road; }); land.forEach((s) => { s.big = BIG.land; });
  const wY = w.TRACK.waterY, dry = (list) => list.filter((s) => wY == null || s.y > wY + 0.3), wet = (list) => list.filter((s) => wY != null && s.y < wY - 1);
  barrierPosts(w, bar);
  const terrain = LIB.filter((p) => p.slots === "terrain");
  if (wY != null) { if (terrain.length) artistIslands(w, terrain, rnd); else islands(w, rnd); }
  // artist gate (surfboard arch) over the road at TRACKS[i].gates
  if (LIB.some((p) => p.name === "surfboard_arch")) { const T = w.TRACK, list = (T.def?.gates || []).map((at) => { const P = w.trackPoint(T.posS(at), {}); return { x: P.x, y: P.y, z: P.z, rot: Math.atan2(P.tx, P.tz) }; }); /* the arch spans its local X = across the road */ if (list.length) w.placeProp("surfboard_arch", list, { height: 9 }); }   // R5 art guide: 2-3 layers of distant islands / headlands give the fog something to recede
  // R5 prop library (client/props.lib.js, Pop Mart vinyl toys): every track draws from its themes; palms stay the
  // backbone of the roadside, the rest rotates so no two neighbours repeat; under the sea only underwater props
  const themes = w.TRACK.def?.themes || ["beach", "pier", "track", "nature"];
  // load budget: a track uses a SELECTION of the library (each prop type = one GLB + its textures on the GPU; 100+
  // types at once stalled the first frames — the black screen at the start). Fixed per track, varied between tracks.
  const CAP = { roadside: 16, landmarks: 8, wet: 6, far: 5 };
  const choose = (list, n, salt) => list.map((p, i) => ({ p, k: hash(i * 3.17 + salt + idx * 11.3) })).sort((a, b) => a.k - b.k).slice(0, n).map((x) => x.p);
  const pick = (kind, wetOnly) => choose(LIB.filter((p) => p.slots === kind && p.theme !== "terrain" && p.theme !== "gate" && (wetOnly ? p.theme === "underwater" : p.theme !== "underwater" && themes.includes(p.theme))), wetOnly ? CAP.wet : CAP[kind] ?? 8, kind.length + (wetOnly ? 7 : 0));
  const dressed = new Map();
  const assign = (slots, pool, mainEvery, main) => slots.forEach((s, i) => { const name = main && i % mainEvery === 0 ? main : pool.length ? pool[Math.floor(hash(i * 13.7 + idx * 5.1) * pool.length)].name : null; if (!name) return; (dressed.get(name) || dressed.set(name, []).get(name)).push(s); });
  // R5f: scenery BY SECTION — TRACKS[i].zones split the lap into themed stretches (each zone runs to the next one);
  // every stretch draws only its own theme, with a backbone prop every other slot, and TRACKS[i].heroes put the big
  // landmarks where the camera looks (corner apexes, the end of straights)
  const ZONES = (w.TRACK.def?.zones || []).map((z) => ({ s0: w.TRACK.posS(z.at), theme: z.theme })).sort((a, b) => a.s0 - b.s0);
  if (ZONES.length) {
    const themeAt = (s) => { let t = ZONES[ZONES.length - 1].theme; for (const z of ZONES) if (s >= z.s0) t = z.theme; return t; };
    const BACKBONE = { beach: "palm_tree", pier: "pier_lamp_post", city: "street_lamp", desert: "saguaro_cactus", nature: "oak_tree_round", track: "tire_stack" };
    const used = [...new Set(ZONES.map((z) => z.theme))], per = Math.max(3, Math.floor(18 / used.length));
    const byTheme = {};
    for (const th of used) {
      const rs = choose(LIB.filter((p) => p.slots === "roadside" && p.theme === th && p.name !== BACKBONE[th]), per, th.length * 3.1);
      const ls = choose(LIB.filter((p) => p.slots === "landmarks" && p.theme === th && !(w.TRACK.def?.heroes || []).some((h) => h.name === p.name)), 3, th.length * 5.3);
      if (th === "beach") ls.push(...["beach_house", "lifeguard_tower"].filter(has).map((n) => ({ name: n })));
      const bb = th === "beach" ? (has("palm_tree") ? "palm_tree" : null) : LIB.some((p) => p.name === BACKBONE[th]) ? BACKBONE[th] : null;
      byTheme[th] = { road: rs, land: ls.length ? ls : rs.slice(0, 3), bb };
    }
    const groups = (list) => { const g = {}; for (const s of list) (g[themeAt(s.s ?? 0)] ||= []).push(s); return g; };
    for (const [th, list] of Object.entries(groups(dry(road)))) { const P = byTheme[th]; if (P) assign(list, P.road, 2, P.bb); }
    for (const [th, list] of Object.entries(groups(dry(land)))) { const P = byTheme[th]; if (P) assign(list, P.land, 0, null); }
    const under = pick("roadside", true); if (under.length) assign(wet([...road, ...land]), under, 0, null);
    const farAll = [...new Set(Object.values(byTheme).flatMap((P) => [P.bb, ...P.land.map((p) => p.name)]).filter(Boolean))];
    const far = dry(scatter(w, 40, 26, rnd)); far.forEach((s) => { s.big = BIG.far; });
    far.forEach((s, i) => { const P = byTheme[themeAt(road.reduce((b, r) => (Math.hypot(r.x - s.x, r.z - s.z) < b.d ? { d: Math.hypot(r.x - s.x, r.z - s.z), s: r.s } : b), { d: 1e9, s: 0 }).s)]; const name = P ? (i % 2 && P.bb ? P.bb : P.land[i % P.land.length]?.name || P.bb) : farAll[i % farAll.length]; if (name) (dressed.get(name) || dressed.set(name, []).get(name)).push(s); });
    heroes(w, rnd);
  } else {
  const roadPool = pick("roadside", false), landPool = [...pick("landmarks", false), ...["beach_house", "lifeguard_tower"].filter(has).map((n) => ({ name: n }))];
  if (roadPool.length) assign(dry(road), roadPool.filter((p) => !/^palm/.test(p.name)), 2, has("palm_tree") ? "palm_tree" : null);
  else put(w, "palm_tree", dry(road), 9, palms, rnd);
  if (landPool.length) assign(dry(land), landPool, 0, null); else { put(w, "beach_house", dry(land), 7, houses, rnd); }
  const under = pick("roadside", true); if (under.length) assign(wet([...road, ...land]), under, 0, null);
  const farPool = [...new Set([...landPool, ...roadPool.filter((p) => /palm|tree/.test(p.name))])].slice(0, CAP.far);   // far dressing reuses types already loaded
  if (farPool.length) assign(dry(scatter(w, 40, 26, rnd)), farPool, 0, null); else extra.push(...[put(w, "palm_tree", dry(scatter(w, 70, 22, rnd)), 10, palms, rnd)].flat().filter(Boolean));
  }
  for (const [name, list0] of dressed) {
    const meta = LIB.find((p) => p.name === name) || { h: PROPS[name]?.height ?? 4 };
    const hh = meta.h ?? meta.height ?? 3, list = list0.filter((s) => { const e = hh * (s.big || 1); return e < 5 || w.clearOfRoads(s.x, s.z, Math.min(14, e * 0.6)); });
    if (!list.length) continue;
    w.placeProp(name, list.map((s) => ({ ...s, rot: s.rot ?? rnd() * 6.28, scale: (s.scale ?? 1) * (s.big || 1) * (0.85 + hash(s.x * 0.37 + s.z) * 0.35) })), { height: meta.h ?? meta.height ?? 3, yaw: PROPS[name]?.yaw ?? 0 });
  }
  const setQuality = (q) => {
    for (const im of extra) { if (!im?.isInstancedMesh) continue; const n = Math.round(im.userData.total * (DENSITY[q] ?? 1)); im.count = n; if (im.userData.outline) im.userData.outline.count = n; im.castShadow = q !== "low"; }
  };
  setQuality(w.quality);
  return { update() {}, setQuality };
}
/** 11/10 exaggerated scale (视觉冲击): the karts stay toy-sized, the world around them is blown up — heroes and
 *  set-piece groups tower over the road, far landmarks and the sea islands read from across the bay. */
import { BIG } from "../shared/theme.js";
import { FOOT } from "../shared/propfoot.js";
const hash = (n) => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };
/** 11/05 sea floor: the library's underwater props (kelp, shell rocks, coral, anemones …) on both sides of every
 *  underwater stretch — replaces the program reef (cone kelp, polyhedron coral). Kelp stays a metre under the surface
 *  so nothing pokes out of the sea at the shore. */
function seaFloor(w, rnd) {
  const T = w.TRACK, wY = T.waterY; if (wY == null) return;
  const POOL = ["kelp_tall", "kelp_tall", "rock_with_shells", "coral_branch_pink", "sea_anemone", "coral_brain", "bubble_rock", "sea_urchin", "giant_clam", "sea_snail_giant"].filter((n) => LIB.some((p) => p.name === n));
  if (!POOL.length) return;
  const by = new Map(), P = {};
  for (let s = 0; s < 1; s += 9 / T.L) {
    w.trackPoint(s, P); if (P.y > wY - 2.5) continue;
    for (const side of [-1, 1]) {
      const off = P.w / 2 + 3 + rnd() * 7, x = P.x + P.tz * side * off, z = P.z - P.tx * side * off;
      if (!w.clearOfRoads(x, z, 1.8)) continue;
      const y = w.groundY(x, z); if (y > wY - 2) continue;
      const name = POOL[Math.floor(rnd() * POOL.length)];
      (by.get(name) || by.set(name, []).get(name)).push({ x, y, z, rot: rnd() * 6.28, scale: 0.8 + rnd() * 0.5 });
    }
  }
  for (const [name, list] of by) {
    const meta = LIB.find((p) => p.name === name) || {}, h = name === "kelp_tall" ? Math.min(6, Math.max(2.5, (wY - 1 - Math.max(...list.map((q) => q.y))) / 1.3)) : (meta.h || 2.2);
    w.placeProp(name, list, { height: h, occlude: false });
  }
}
/** TRACKS[i].groups = [{ at, side (+1 left / −1 right), off (m beyond the road edge), items: [[name, along, out, h?]] }]
 *  — every item stands `along` m down the road and `out` m further from it than the group centre, facing the road;
 *  an item that would touch a road is dropped. Returns the centres (with a clearance radius) for the slot filter. */
function placeGroups(w) {
  const T = w.TRACK, out = [];
  for (const G of T.def?.groups || []) {
    const P = w.trackPoint(T.posS(G.at), {}), side = G.side || 1, lx = P.tz * side, lz = -P.tx * side, base = P.w / 2 + (G.off ?? 7);
    const cx = P.x + lx * base, cz = P.z + lz * base; let r = 6;
    for (const [name, along = 0, o = 0, h] of G.items || []) {
      const meta = LIB_ALL.find((p) => p.name === name); if (!meta && !has(name)) continue;
      const x = cx + (P.tx * along + lx * o) * BIG.group, z = cz + (P.tz * along + lz * o) * BIG.group;
      if (!w.clearOfRoads(x, z, Math.max(1.5, (h || meta?.h || 3) * BIG.group * (FOOT[name] ?? 0.45) + 0.5))) continue;
      r = Math.max(r, Math.hypot(along, o) * BIG.group + 5);
      w.placeProp(name, [{ x, y: w.groundY(x, z), z, rot: Math.atan2(-lx, -lz) + (hash(x + z) - 0.5) * 0.5 }], { height: (h || meta?.h || PROPS[name]?.height || 3) * BIG.group, yaw: PROPS[name]?.yaw ?? 0 });
    }
    out.push({ x: cx, z: cz, r });
  }
  return out;
}
/** R5f hero landmarks: TRACKS[i].heroes = [{ name, at, side (+1 left / −1 right), off (m beyond the road edge), h }],
 *  turned to face the road; pushed further out until clear of every road. */
function heroes(w, rnd) {
  const T = w.TRACK, list = T.def?.heroes || [];
  for (const H of list) {
    if (!LIB.some((p) => p.name === H.name) && !has(H.name)) continue;
    const P = w.trackPoint(T.posS(H.at), {}), lx = P.tz * (H.side || 1), lz = -P.tx * (H.side || 1);
    let spot = null;
    for (let k = 0; k < 6 && !spot; k++) { const d = P.w / 2 + (H.off || 8) + (H.h || 8) * BIG.hero * (FOOT[H.name] ?? 0.6) + k * 4, x = P.x + lx * d, z = P.z + lz * d; if (w.clearOfRoads(x, z, Math.max(3, (H.h || 8) * BIG.hero * (FOOT[H.name] ?? 0.55) + 1))) spot = { x, z }; }
    if (!spot) continue;
    w.placeProp(H.name, [{ x: spot.x, y: w.groundY(spot.x, spot.z), z: spot.z, rot: Math.atan2(-lx, -lz) }], { height: (H.h || LIB.find((p) => p.name === H.name)?.h || 8) * BIG.hero, yaw: PROPS[H.name]?.yaw ?? 0 });
  }
}

// ---------------------------------------------------------------------------------------------------------
function seeded(seed) { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }
/** Places a generated prop when it is listed in PROPS, else the procedural fallback. */
function put(w, name, list, height, fallback, rnd) {
  if (!list || !list.length) return;
  if (has(name)) w.placeProp(name, list.map((s) => ({ ...s, rot: s.rot ?? rnd() * 6.28 })), { height, yaw: PROPS[name].yaw ?? 0 });
  else if (fallback) return fallback(w, list);
}
function instanced(w, geo, material, list, place, outline = 0.04) {
  const { THREE } = w;
  const im = new THREE.InstancedMesh(geo, material, Math.max(1, list.length));
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  list.forEach((s, i) => { const r = place(s, i); q.setFromAxisAngle(up, r.rot ?? 0); p.set(s.x + (r.dx ?? 0), s.y + (r.dy ?? 0), s.z + (r.dz ?? 0)); sc.setScalar(r.scale ?? 1); m4.compose(p, q, sc); im.setMatrixAt(i, m4); if (r.color != null && im.setColorAt) im.setColorAt(i, new THREE.Color(r.color)); });
  im.count = list.length; im.userData.total = list.length; im.castShadow = w.quality !== "low"; im.receiveShadow = true; im.instanceMatrix.needsUpdate = true;
  if (im.instanceColor) im.instanceColor.needsUpdate = true;
  w.scene.add(im);
  if (w.toon && outline) { const o = w.outlineInstanced(im, outline); w.scene.add(o); im.userData.outline = o; }
  return im;
}

/** Beach + sea along the bounding-box edge nearest to the start line, following the terrain. */
function buildBay(w, seaColor) {
  const { THREE } = w, bb = w.TRACK.bbox, p0 = w.trackPoint(0, {});
  const d = [p0.z - bb.minZ, bb.maxZ - p0.z, p0.x - bb.minX, bb.maxX - p0.x];
  let side = 0; for (let i = 1; i < 4; i++) if (d[i] < d[side]) side = i;
  const along = side < 2 ? [bb.minX - 260, bb.maxX + 260] : [bb.minZ - 260, bb.maxZ + 260];
  const edge = [bb.minZ, bb.maxZ, bb.minX, bb.maxX][side], out = side % 2 === 0 ? -1 : 1;
  const beach0 = 16, sea0 = 30, depth = 320, cell = 8;
  const nA = Math.ceil((along[1] - along[0]) / cell), nD = Math.ceil((depth - beach0) / cell) + 1;
  const pos = [], col = [], idx = [], cSand = new THREE.Color(0xffe08a), cFoam = new THREE.Color(0xffffff), cSea = new THREE.Color(seaColor), c = new THREE.Color();
  const dists = [beach0, sea0 - 2, sea0, sea0 + 3]; for (let k = 0; k < nD; k++) dists.push(sea0 + 6 + k * cell * 1.5);
  const P = (a, dd) => side < 2 ? [a, edge + out * dd] : [edge + out * dd, a];
  for (let i = 0; i <= nA; i++) {
    const a = along[0] + i * cell;
    for (let j = 0; j < dists.length; j++) {
      const [x, z] = P(a, dists[j]);
      const gy = w.groundY(x, z);
      const sea = dists[j] >= sea0;
      pos.push(x, (sea ? Math.max(gy, -0.25) : gy) + (sea ? 0.14 : 0.07), z);
      c.copy(j === 2 ? cFoam : sea ? cSea : cSand); col.push(c.r, c.g, c.b);
    }
  }
  const nJ = dists.length;
  for (let i = 0; i < nA; i++) for (let j = 0; j < nJ - 1; j++) { const a = i * nJ + j, b = a + nJ; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  // make normals face up regardless of winding
  const n = g.attributes.normal; for (let i = 0; i < n.count; i++) if (n.getY(i) < 0) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  const m = new THREE.Mesh(g, w.mat(0xffffff, { vertexColors: true, side: THREE.DoubleSide }));
  m.receiveShadow = true; w.scene.add(m);
  // boat moorings in the bay
  const boats = []; const r = seeded(5);
  for (let k = 0; k < 9; k++) { const a = along[0] + 220 + r() * (along[1] - along[0] - 440), dd = sea0 + 14 + r() * 60; const [x, z] = P(a, dd); boats.push({ x, y: Math.max(w.groundY(x, z), -0.25) - 0.3, z, rot: r() * 6.28 }); }
  return { mesh: m, boats };
}

/** Pocket inside the lighthouse hairpin: TRACKS[0].lighthouse = { entry, exit } (track positions). */
function lighthousePoint(w) {
  const L = w.TRACK.def?.lighthouse, T = w.TRACK; if (!L || !T.posS) return null;
  const sIn = T.posS(L.entry), sOut = T.posS(L.exit);
  const a = w.trackPoint(sIn, {}), b = w.trackPoint(sOut, {}), m = w.trackPoint((sIn + (((sOut - sIn) % 1) + 1) % 1 / 2) % 1, {});
  const cx = (a.x + b.x) / 2, cz = (a.z + b.z) / 2;
  // from the apex through the centre, into the pocket between the two straights
  const dx = cx - m.x, dz = cz - m.z, d = Math.hypot(dx, dz) || 1;
  for (const k of [14, 8, 20, 4]) {
    const x = cx + dx / d * k, z = cz + dz / d * k;
    if (w.clearOfRoads(x, z, 5)) return { x, y: w.groundY(x, z), z, rot: 0 };
  }
  return null;
}
/** Canal + moored boats on both sides of the road just after the jump lip. */
function jumpCanal(w, seaColor, rnd) {
  const { THREE } = w, J = w.TRACK.jump; if (!J) return;
  const p = w.trackPoint((J.s + (J.length + 14) / w.TRACK.L) % 1, {});
  const yaw = Math.atan2(p.tx, p.tz);
  const g = new THREE.Group(); g.position.set(p.x, p.y, p.z); g.rotation.y = yaw; w.scene.add(g);
  const hw = p.w / 2;
  g.updateMatrixWorld(true);
  const v = new THREE.Vector3(), boats = [], ARM = 26, em = w.mat(0xd8c9a8), edgeGeo = new THREE.BoxGeometry(ARM, 0.6, 1);
  const clear = (lx) => { v.set(lx, 0, 0); g.localToWorld(v); return w.clearOfRoads(v.x, v.z, 6.5); };
  for (const sx of [1, -1]) {
    // an arm of the canal only where every sample point keeps clear of all roads (the hairpin straights run close)
    if (![hw + 4, hw + 12, hw + 20, hw + ARM].every((d) => clear(sx * d))) continue;
    const c = sx * (hw + 1.5 + ARM / 2);
    const wm = new THREE.Mesh(new THREE.PlaneGeometry(ARM, 12), w.mat(seaColor)); wm.rotation.x = -Math.PI / 2; wm.position.set(c, 0.05, 0); g.add(wm);
    if (w.toon) w.addOutlines(wm, 0.02);
    for (const sz of [6.3, -6.3]) { const e = new THREE.Mesh(edgeGeo, em); e.position.set(c, 0.2, sz); g.add(e); if (w.toon) w.addOutlines(e, 0.03); }
    for (const lx of [hw + 8, hw + 19]) { v.set(sx * lx, -0.2, (rnd() - 0.5) * 3); g.localToWorld(v); boats.push({ x: v.x, y: v.y, z: v.z, rot: yaw + Math.PI / 2 + (rnd() - 0.5) * 0.3 }); }
  }
  put(w, "boat", boats, 3.6, null, rnd);
}

function trees(w, slots) {
  const { THREE } = w;
  const trunk = new THREE.CylinderGeometry(0.22, 0.34, 5, 6); trunk.translate(0, 2.5, 0);
  const crown = new THREE.ConeGeometry(2.6, 1.4, 7); crown.translate(0, 5.4, 0);
  const place = (s) => ({ rot: s.rot, scale: s.scale });
  instanced(w, trunk, w.mat(0x9a6a3a), slots, place);
  instanced(w, crown, w.mat(0x2fc45a), slots, place);
}
function towers(w, slots) {
  const { THREE } = w;
  const base = new THREE.CylinderGeometry(1.6, 2.2, 14, 10); base.translate(0, 7, 0);
  const top = new THREE.ConeGeometry(2.6, 3, 10); top.translate(0, 15.5, 0);
  instanced(w, base, w.mat(0xffffff), slots, (s) => ({ rot: s.rot }));
  instanced(w, top, w.mat(0xff4d4d), slots, (s) => ({ rot: s.rot }));
}
/** Red / white buoy stacks on the corner barriers. */
function buoys(w, slots) {
  if (!slots.length) return;
  const { THREE } = w;
  const ring = new THREE.TorusGeometry(0.55, 0.22, 8, 14); ring.rotateX(Math.PI / 2);
  const a = ring.clone(); a.translate(0, 0.22, 0); const b = ring.clone(); b.translate(0, 0.66, 0);
  instanced(w, a, w.mat(0xff4d4d), slots, (s) => ({ rot: s.rot }), 0.03);
  instanced(w, b, w.mat(0xffffff), slots, (s) => ({ rot: s.rot }), 0.03);
  const post = new THREE.CylinderGeometry(0.12, 0.12, 1.4, 6); post.translate(0, 0.7, 0);
  instanced(w, post, w.mat(0x2ec4b6), slots, (s) => ({ rot: s.rot }), 0.02);
}
function sandcastles(w, slots) {
  if (!slots.length) return;
  const { THREE } = w;
  const keep = new THREE.BoxGeometry(6, 4, 6); keep.translate(0, 2, 0);
  const tw = new THREE.CylinderGeometry(1.3, 1.5, 6, 8); const towersG = [];
  for (const [x, z] of [[3, 3], [-3, 3], [3, -3], [-3, -3]]) { const t = tw.clone(); t.translate(x, 3, z); towersG.push(t); }
  const roofs = new THREE.ConeGeometry(1.6, 2.2, 8);
  const merge = (arr) => { const pos = []; for (const gg of arr) { const ng = gg.index ? gg.toNonIndexed() : gg; pos.push(ng); } return mergeSimple(THREE, pos); };
  const towerGeo = merge(towersG);
  const roofArr = []; for (const [x, z] of [[3, 3], [-3, 3], [3, -3], [-3, -3]]) { const r = roofs.clone(); r.translate(x, 7.1, z); roofArr.push(r); }
  instanced(w, keep, w.mat(0xf5cf7a), slots, (s) => ({ rot: s.rot }));
  instanced(w, towerGeo, w.mat(0xe9bd62), slots, (s) => ({ rot: s.rot }));
  instanced(w, merge(roofArr), w.mat(0xff6b6b), slots, (s) => ({ rot: s.rot }));
  const flag = new THREE.BoxGeometry(0.1, 3, 0.1); flag.translate(0, 5.5, 0);
  instanced(w, flag, w.mat(0x444444), slots, (s) => ({ rot: s.rot }), 0.02);
}
function beachBalls(w, slots, anim) {
  if (!slots.length) return;
  const { THREE } = w;
  const cols = [0xff4d4d, 0xffd23f, 0x3a86ff, 0xffffff];
  const ims = cols.map((c, k) => {
    const g = new THREE.SphereGeometry(3.2, 16, 10, k * Math.PI / 2, Math.PI / 2); g.translate(0, 3.2, 0);
    return instanced(w, g, w.mat(c, { side: THREE.DoubleSide }), slots, (s) => ({ rot: s.rot }), k === 0 ? 0 : 0);
  });
  const outline = new THREE.SphereGeometry(3.2, 16, 10); outline.translate(0, 3.2, 0);
  if (w.toon) instanced(w, outline, w.mat(0xffffff), slots, () => ({ scale: 0.98 }), 0.05);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
  anim.push((dt, t) => {
    slots.forEach((s, i) => { q.setFromAxisAngle(up, (s.rot ?? 0) + t * 0.4); p.set(s.x, s.y, s.z); m4.compose(p, q, sc); for (const im of ims) im.setMatrixAt(i, m4); });
    for (const im of ims) im.instanceMatrix.needsUpdate = true;
  });
}
function huts(w, pts, extra) {
  if (!pts.length) return;
  const { THREE } = w;
  const body = new THREE.BoxGeometry(3, 3, 3); body.translate(0, 1.5, 0);
  const roof = new THREE.ConeGeometry(2.6, 1.8, 4); roof.rotateY(Math.PI / 4); roof.translate(0, 3.9, 0);
  const cols = [0xff6b6b, 0x2ec4b6, 0xffd23f, 0x9b5de5, 0x3a86ff];
  extra.push(instanced(w, body, w.mat(0xffffff), pts, (s, i) => ({ rot: s.rot, color: cols[i % cols.length] })));
  extra.push(instanced(w, roof, w.mat(0xffffff), pts, (s) => ({ rot: s.rot })));
}
function containers(w, pts, extra) {
  if (!pts.length) return;
  const { THREE } = w;
  const box = new THREE.BoxGeometry(2.6, 2.6, 6); box.translate(0, 1.3, 0);
  const cols = [0xff4d4d, 0x2ec4b6, 0xffd23f, 0x3a86ff, 0xff9f1c, 0x7bd389];
  const stacked = []; pts.forEach((p, i) => { stacked.push({ ...p, lvl: 0, c: cols[i % 6] }); if (i % 2 === 0) stacked.push({ ...p, lvl: 1, c: cols[(i + 3) % 6] }); });
  extra.push(instanced(w, box, w.mat(0xffffff), stacked, (s) => ({ rot: s.rot, dy: s.lvl * 2.6, color: s.c })));
}
/** Free points far from the road (no collider). */
function scatter(w, count, margin, rnd) {
  const bb = w.TRACK.bbox, pts = [];
  for (let i = 0; i < count * 8 && pts.length < count; i++) {
    const x = bb.minX - 50 + rnd() * (bb.maxX - bb.minX + 100), z = bb.minZ - 50 + rnd() * (bb.maxZ - bb.minZ + 100);
    if (w.clearOfRoads(x, z, margin)) pts.push({ x, y: w.groundY(x, z), z, rot: rnd() * 6.28, scale: 0.7 + rnd() * 0.6 });
  }
  return pts;
}
/** Bushes, rocks and flowers far from the road. */
function scatter3(w, count, rnd, idx) {
  const { THREE } = w, pts = scatter(w, count, 14, rnd);
  pts.forEach((p) => { p.kind = rnd() < (idx === 2 ? 0.55 : 0.4) ? 0 : rnd() < 0.6 ? 1 : 2; p.scale = 0.6 + rnd() * 1.1; });
  const bush = new THREE.IcosahedronGeometry(1.2, 0); bush.translate(0, 0.8, 0);
  const rock = new THREE.DodecahedronGeometry(1, 0); rock.scale(1.4, 0.8, 1.1); rock.translate(0, 0.35, 0);
  const flower = new THREE.ConeGeometry(0.5, 1.2, 5); flower.translate(0, 0.6, 0);
  return [instanced(w, bush, w.mat(idx === 1 ? 0x58b94a : 0x3ec95a), pts.filter((p) => p.kind === 0), (p) => ({ rot: p.rot, scale: p.scale })),
    instanced(w, rock, w.mat(idx === 2 ? 0xb9a58c : 0xc9c3b6), pts.filter((p) => p.kind === 1), (p) => ({ rot: p.rot, scale: p.scale * (idx === 2 ? 1.8 : 1) })),
    instanced(w, flower, w.mat(0xffffff), pts.filter((p) => p.kind === 2), (p, i) => ({ rot: p.rot, scale: p.scale, color: [0xff6bb5, 0xffd23f, 0xff8c42][i % 3] }), 0.02)];
}
/** Flocks of toon seagulls circling over the track (one instanced mesh, wings flap in update). */
function seagulls(w, anim, rnd) {
  const { THREE } = w, bb = w.TRACK.bbox, n = 24;
  const g = new THREE.BufferGeometry();
  // body + two wings as a flat "M" shape, wings will be flapped by scaling Y per instance
  const v = [0, 0, 0.5, -1.4, 0.35, -0.1, 0, 0, -0.3,   0, 0, 0.5, 0, 0, -0.3, 1.4, 0.35, -0.1,   0, 0.05, 0.6, -0.12, 0, -0.5, 0.12, 0, -0.5];
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals();
  const im = new THREE.InstancedMesh(g, w.mat(0xffffff, { side: THREE.DoubleSide }), n);
  im.frustumCulled = false; w.scene.add(im);
  const birds = []; for (let i = 0; i < n; i++) { const c = Math.floor(i / 6); birds.push({ cx: bb.minX + rnd() * (bb.maxX - bb.minX), cz: bb.minZ + rnd() * (bb.maxZ - bb.minZ), r: 12 + rnd() * 25, h: 22 + c * 4 + rnd() * 6, sp: (0.25 + rnd() * 0.2) * (c % 2 ? 1 : -1), ph: rnd() * 6.28, s: 2.4 + rnd() * 1.0 }); }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), e = new THREE.Euler();
  anim.push((dt, t) => {
    for (let i = 0; i < n; i++) {
      const b = birds[i], a = b.ph + t * b.sp;
      p.set(b.cx + Math.cos(a) * b.r, b.h + Math.sin(t * 0.7 + i) * 1.5, b.cz + Math.sin(a) * b.r);
      e.set(0, -a + (b.sp > 0 ? Math.PI : 0), (b.sp > 0 ? 0.25 : -0.25)); q.setFromEuler(e);
      sc.set(b.s, b.s * (0.4 + Math.abs(Math.sin(t * 6 + i * 1.3)) * 1.6), b.s); m4.compose(p, q, sc); im.setMatrixAt(i, m4);
    }
    im.instanceMatrix.needsUpdate = true;
  });
}
/** Striped swim rings bobbing in the bay. */
function swimRings(w, bay, anim, rnd) {
  const { THREE } = w;
  const list = bay.boats.flatMap((b) => [0, 1].map(() => ({ x: b.x + (rnd() - 0.5) * 30, y: b.y + 0.35, z: b.z + (rnd() - 0.5) * 30, rot: rnd() * 6.28 })));
  const ring = new THREE.TorusGeometry(0.9, 0.35, 8, 16); ring.rotateX(Math.PI / 2);
  const cols = [0xff4d4d, 0xffd23f, 0xff8ad8, 0x7bd389];
  const im = instanced(w, ring, w.mat(0xffffff), list, (s, i) => ({ rot: s.rot, color: cols[i % 4], scale: 1.4 }), 0.05);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(1.4, 1.4, 1.4), up = new THREE.Vector3(0, 1, 0);
  anim.push((dt, t) => {
    list.forEach((s, i) => { q.setFromAxisAngle(up, s.rot + t * 0.2); p.set(s.x, s.y + Math.sin(t * 1.5 + i) * 0.15, s.z); m4.compose(p, q, sc); im.setMatrixAt(i, m4); const o = im.userData.outline; if (o && o.isInstancedMesh && o.instanceMatrix !== im.instanceMatrix) o.setMatrixAt(i, m4); });
    im.instanceMatrix.needsUpdate = true; if (im.userData.outline?.instanceMatrix) im.userData.outline.instanceMatrix.needsUpdate = true;
  });
}
function mergeSimple(THREE, geos) {
  let n = 0; for (const g of geos) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3); let o = 0;
  for (const g of geos) { pos.set(g.attributes.position.array, o * 3); if (g.attributes.normal) nor.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; }
  const out = new THREE.BufferGeometry(); out.setAttribute("position", new THREE.BufferAttribute(pos, 3)); out.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); return out;
}
/** A small grandstand with a crowd on the inside of the start straight (away from the sea). */
function grandstand(w) {
  const { THREE } = w;
  const p = w.trackPoint(0.985, {}), yaw = Math.atan2(p.tx, p.tz);
  const off = p.w / 2 + 7;
  const g = new THREE.Group(); g.position.set(p.x - p.tz * off, p.y, p.z + p.tx * off); g.rotation.y = yaw; w.scene.add(g);
  const tiers = new THREE.InstancedMesh(new THREE.BoxGeometry(2.4, 1, 30), w.mat(0x2ec4b6), 4);
  const crowd = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.9, 0.5), w.mat(0xffffff), 4 * 18);
  const m4 = new THREE.Matrix4(), col = new THREE.Color();
  for (let i = 0; i < 4; i++) { m4.makeTranslation(-i * 2.2, 0.5 + i * 0.95, 0); tiers.setMatrixAt(i, m4); }
  for (let i = 0; i < 72; i++) { const tier = i % 4, k = Math.floor(i / 4); m4.makeTranslation(-tier * 2.2 - 0.3, 1.45 + tier * 0.95, -14 + k * 1.6); crowd.setMatrixAt(i, m4); crowd.setColorAt(i, col.setHSL((i * 0.618) % 1, 0.7, 0.55)); }
  // heads + sun hats on the crowd so it reads as beach fans, not boxes
  const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.3, 8, 6), w.mat(0xffd2a8), 72);
  const hats = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.45, 0.45, 0.08, 10), w.mat(0xffffff), 72);
  for (let i = 0; i < 72; i++) { const tier = i % 4, k = Math.floor(i / 4), x = -tier * 2.2 - 0.3, y = 1.45 + tier * 0.95, z = -14 + k * 1.6;
    m4.makeTranslation(x, y + 0.72, z); heads.setMatrixAt(i, m4); m4.makeTranslation(x, y + 1.02, z); hats.setMatrixAt(i, m4); hats.setColorAt(i, col.setHSL((i * 0.37) % 1, 0.85, 0.6)); }
  g.add(heads, hats);
  tiers.castShadow = true; tiers.receiveShadow = true; g.add(tiers, crowd);
  if (w.toon) { g.add(w.outlineInstanced(tiers, 0.03)); g.add(w.outlineInstanced(crowd, 0.03)); }
}

// ---- SoCal procedural fallbacks (used until the Meshy props are generated) ----
function palms(w, slots) {
  if (!slots.length) return [];
  const { THREE } = w;
  const trunk = new THREE.CylinderGeometry(0.16, 0.3, 9, 7, 6); trunk.translate(0, 4.5, 0);
  const p = trunk.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) + Math.pow(y / 9, 2) * 0.9); }   // the coastal lean
  trunk.computeVertexNormals();
  const fronds = []; for (let k = 0; k < 7; k++) { const f = new THREE.ConeGeometry(0.45, 3.6, 4); f.rotateZ(-Math.PI / 2 - 0.45); f.translate(1.7, 0, 0); f.scale(1, 0.35, 1); f.rotateY((k / 7) * Math.PI * 2); f.translate(0.9, 9, 0); fronds.push(f.index ? f.toNonIndexed() : f); }
  const crown = mergeSimple(THREE, fronds);
  const place = (s, i) => ({ rot: s.rot ?? i, scale: 0.85 + ((i * 37) % 10) / 25 });
  return [instanced(w, trunk, w.mat(0x9b7653), slots, place, 0.03), instanced(w, crown, w.mat(0x3f9b3a), slots, place, 0.03)];
}
function houses(w, slots) {
  if (!slots.length) return [];
  const { THREE } = w;
  const body = new THREE.BoxGeometry(9, 4.5, 7); body.translate(0, 2.25, 0);
  const roof = new THREE.ConeGeometry(6.6, 2.4, 4); roof.rotateY(Math.PI / 4); roof.scale(1, 1, 0.8); roof.translate(0, 5.7, 0);
  const STUCCO = [0xfff3e0, 0xffe0c2, 0xf6f1e9, 0xffd6d6, 0xd9f2ec];
  return [instanced(w, body, w.mat(0xffffff), slots, (s, i) => ({ rot: s.rot, color: STUCCO[i % STUCCO.length] })), instanced(w, roof, w.mat(0xd7653b), slots, (s) => ({ rot: s.rot }))];
}
function lifeguards(w, slots) {
  if (!slots.length) return [];
  const { THREE } = w;
  const legs = []; for (const [x, z] of [[1.3, 1.3], [-1.3, 1.3], [1.3, -1.3], [-1.3, -1.3]]) { const l = new THREE.CylinderGeometry(0.12, 0.12, 3, 5); l.translate(x, 1.5, z); legs.push(l.toNonIndexed()); }
  const hut = new THREE.BoxGeometry(3.4, 2.2, 3.4); hut.translate(0, 4.1, 0);
  const roof = new THREE.BoxGeometry(4, 0.3, 4); roof.translate(0, 5.35, 0);
  return [instanced(w, mergeSimple(THREE, legs), w.mat(0xf2f2f2), slots, (s) => ({ rot: s.rot })), instanced(w, hut, w.mat(0x3ab7e0), slots, (s) => ({ rot: s.rot })), instanced(w, roof, w.mat(0xff5a4e), slots, (s) => ({ rot: s.rot }))];
}
function tacoTrucks(w, slots) {
  if (!slots.length) return [];
  const { THREE } = w;
  const box = new THREE.BoxGeometry(2.6, 2.6, 6); box.translate(0, 1.7, 0);
  const awn = new THREE.BoxGeometry(0.2, 0.1, 4); awn.translate(1.6, 2.6, 0);
  return [instanced(w, box, w.mat(0xffffff), slots, (s, i) => ({ rot: s.rot, color: [0xffcf3f, 0xff7aa2, 0x63d2ff][i % 3] })), instanced(w, awn, w.mat(0xff5a4e), slots, (s) => ({ rot: s.rot }))];
}
function surfRacks(w, slots) {
  if (!slots.length) return [];
  const { THREE } = w;
  const boards = []; for (let k = 0; k < 4; k++) { const b = new THREE.CapsuleGeometry(0.28, 1.8, 3, 6); b.scale(1, 1, 0.25); b.translate((k - 1.5) * 0.65, 1.3, 0); boards.push(b.toNonIndexed()); }
  return [instanced(w, mergeSimple(THREE, boards), w.mat(0xffffff), slots, (s, i) => ({ rot: s.rot, color: [0xff6b4a, 0x2ad4c4, 0xffd23f, 0xb197fc][i % 4] }), 0.02)];
}
function barrierPosts(w, slots) {
  if (!slots.length) return;
  const { THREE } = w;
  const post = new THREE.CylinderGeometry(0.35, 0.35, 1.1, 10); post.translate(0, 0.55, 0);
  const band = new THREE.CylinderGeometry(0.37, 0.37, 0.3, 10); band.translate(0, 0.7, 0);
  instanced(w, post, w.mat(0xfff4e0), slots, (s) => ({ rot: s.rot }), 0.03);
  instanced(w, band, w.mat(0xff6b4a), slots, (s) => ({ rot: s.rot }), 0.02);
}

/** Distant rounded islands and headlands (3 rings of distance), colors lean to the horizon haze with distance. */
function islands(w, rnd) {
  const { THREE } = w, bb = w.TRACK.bbox, cx = (bb.minX + bb.maxX) / 2, cz = (bb.minZ + bb.maxZ) / 2, wy = w.TRACK.waterY;
  const rings = [{ r: 330, n: 3, s: [40, 70], h: [16, 30], col: 0x6fae5e }, { r: 520, n: 4, s: [70, 120], h: [30, 55], col: 0x7fae8a }, { r: 760, n: 5, s: [120, 200], h: [45, 80], col: 0x9cbfc0 }];
  for (const R of rings) for (let i = 0; i < R.n; i++) {
    const a = rnd() * Math.PI * 2, d = R.r + rnd() * 80, s = R.s[0] + rnd() * (R.s[1] - R.s[0]), h = R.h[0] + rnd() * (R.h[1] - R.h[0]);
    const g = new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2); g.scale(s, h, s * (0.55 + rnd() * 0.5));
    const pos = g.attributes.position; for (let k = 0; k < pos.count; k++) { const x = pos.getX(k), z = pos.getZ(k); pos.setY(k, pos.getY(k) * (0.85 + 0.15 * Math.sin(x * 0.07 + z * 0.05))); }
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, w.mat(R.col, { roughness: 0.9 })); m.position.set(cx + Math.cos(a) * d, wy - 1, cz + Math.sin(a) * d); m.rotation.y = rnd() * 6.28;
    const beach = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 28), w.mat(0xeadcb8, { roughness: 1 })); beach.scale.set(s * 1.06, 1.2, s * (0.6 + 0.0)); beach.position.copy(m.position); beach.rotation.y = m.rotation.y;
    w.scene.add(m, beach);
  }
}

/** Artist terrain pieces (islands, cliffs, hills, dunes, a rock arch) on 3 rings of distance around the track. */
function artistIslands(w, terrain, rnd) {
  const bb = w.TRACK.bbox, cx = (bb.minX + bb.maxX) / 2, cz = (bb.minZ + bb.maxZ) / 2, wy = w.TRACK.waterY;
  const rings = [{ r: 300, n: 4, k: 1 }, { r: 480, n: 5, k: 1.6 }, { r: 720, n: 6, k: 2.4 }];
  const by = new Map();
  let i = 0;
  for (const R of rings) for (let j = 0; j < R.n; j++, i++) {
    const p = terrain[(i * 7 + j) % terrain.length], a = (j / R.n) * Math.PI * 2 + rnd() * 0.8, d = R.r + rnd() * 90;
    (by.get(p.name) || by.set(p.name, []).get(p.name)).push({ x: cx + Math.cos(a) * d, y: wy - 0.8, z: cz + Math.sin(a) * d, rot: rnd() * 6.28, scale: R.k * BIG.terrain * (0.8 + rnd() * 0.5), h: p.h });
  }
  for (const [name, list] of by) w.placeProp(name, list, { height: list[0].h, occlude: false });   // 11/10 e: far islands / cliffs never push the chase camera up
}
