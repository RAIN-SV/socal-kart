// Item Kart — the visual side: terrain, road, jump, pads, item boxes, karts, items, camera, HUD, minimap, sounds.
// DO NOT EDIT for theming: colors / names come from shared/theme.js, scenery from client/world.js, texts from text.js.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { lerp, lerpAngle } from "../engine/client/interp.js";
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
import { loadHero as loadHeroRaw, loadGLB as loadGLBRaw, instantiate, tintMaterials, makeNameTag, fetchJsonIfExists } from "../engine/client/assets.js";
// 11/12 phone crash ("a problem repeatedly occurred" in iOS): the props carried ~200 textures of 1024² + 2048² ≈ 1.3 GB
// of GPU memory, far over an iPhone web view. Every loaded model's textures are scaled down BEFORE the first upload:
// phones / tablets 384 px (low tier 256), desktops 1024 px. The look barely changes at kart-game distances.
const TEX_MAX = (() => { try { const coarse = matchMedia("(pointer: coarse)").matches || "ontouchstart" in window; const low = /quality=low/.test(location.search); return coarse ? (low ? 256 : 384) : 1024; } catch { return 1024; } })();
const _shrunk = new WeakSet();
function shrinkTextures(root) {
  root?.traverse?.((o) => { for (const m of [].concat(o.material || [])) for (const k in m) { const t = m[k]; if (!t || !t.isTexture || _shrunk.has(t)) continue; _shrunk.add(t);
    const im = t.image, w = im?.width || 0, h = im?.height || 0; if (!w || !h || Math.max(w, h) <= TEX_MAX) continue;
    const sc = TEX_MAX / Math.max(w, h), c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w * sc)); c.height = Math.max(1, Math.round(h * sc));
    try { c.getContext("2d").drawImage(im, 0, 0, c.width, c.height); t.image = c; t.needsUpdate = true; im.close?.(); } catch { /* keep the original */ } } });
  return root;
}
const loadGLB = (url) => loadGLBRaw(url).then((g) => { shrinkTextures(g.scene); return g; });
const loadHero = (url, o) => loadHeroRaw(url, o).then((h) => { shrinkTextures(h?.root); return h; });
import { solidMaterial, createOutlineMaterial, styleObject, STYLE_INFO } from "../engine/client/style.js";
import { createTextureLibrary } from "../engine/client/textures.js";
import { TRACK, trackPoint, propSlots, groundY, clearOfRoads, locate, underArch, rampAt, fmtTime, PAD_SIZE, useTrack, SERIES_RACES, maxCurvatureAhead, setTrack, TRACK_COUNT, progressDelta, railAt, underwaterAt, inSpan, hazardPos, curvatureAt } from "../shared/track.js";
import { wishDef } from "../shared/wish.js";
import { PHYS, RACE, KART, KART_CLASSES, ITEMS as TUNE_ITEMS } from "../shared/tuning.js";
import { ROSTER, ITEM_SKINS, COLORS, TRACKS, CUP } from "../shared/theme.js";
import * as THEME_ALL from "../shared/theme.js";
const HERO_DIR = THEME_ALL.HERO_DIR || "hero";
import { DRIVERS, driver } from "../shared/roster.js";
import { t, has, lang, ordText, itemName, trackName, pitch, slogan, persName, kartClass, line, VOICE } from "./text.js";
import { track, saveSettings, setTrackContext } from "./telemetry.js";
import { buildWorld } from "./world.js";
import { createMusic } from "./music.js";
import { createBgm } from "./bgm.js";
import { mountRenderPanel } from "./renderpanel.js";
import { createSurvey } from "./survey.js";
import { BUILD } from "./version.js";
import { RENDER_PRESETS, STYLE_DEFAULT } from "../shared/render-presets.js";
import { createPolish } from "./polish.js";
import { applySkin } from "./skin.js";
import { mountTuner } from "./tune.js";
import { createVfx } from "./vfx.js";
import { createItemFx } from "./itemfx.js";
import { createDriftFx } from "./driftfx.js";
import { createAtlasFx } from "./atlasfx.js";
import { createVfx2 } from "./vfx2.js";
import { ICON as UI_ICON, installIconButtons, installDesignSystem, installButtons, installIOS, createArtUi, dashHtml, setDrift, ART, THUMB, CLASS_ICON as ART_CLASS, installB5 } from "./artui.js";
import { autoRigHumanoid } from "../engine/client/autorig.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { createSynth } from "./synth.js";
import { CAM, LOOK_T } from "../shared/tune.js";
import { createWeather } from "./weather.js";
import { createDirector } from "./director.js";

export { t };
/** Rotate the hero so its nose points along +z. Set to Math.PI if the model faces −z (check with render_preview). */
export const HERO_YAW_OFFSET = 0;   // hero model faces +z: 0 · −z: Math.PI · ±x: ±Math.PI / 2 (wheels follow)
/** Merge every non-wheel hero part into one mesh per material (draw-call budget with 8 karts). */
export const HERO_MERGE_PARTS = true;
const HERO_HEIGHT = KART.height;
const DRIFT_COLORS = [0xe8e2d0, 0x5ec8ff, 0xffa33a, 0xc77dff];
/** 11/10 g: limits that keep the chase camera readable (see shot()): no timed shots or top-down cuts while racing, a
 *  level horizon (≤ 1.7° lean), small FOV kicks, little drama from slopes / rails, a faint rumble only. */
/** 11/10 beta: dev-only hooks (photo camera, forced time of day / giant kart, the __kartDev handle) work on this machine
 *  (localhost) or with ?dev=1 — colleagues' links (the LAN IP) never see them. */
const DEV = (() => { try { const q = location.search + (window.top !== window ? window.top.location.search : ""); return /[?&]dev=1/.test(q); } catch { return false; } })();
const devFlag = (k) => (DEV ? window[k] : undefined);
const CAM_RULES = { noShotsWhileRacing: true, noTopView: true, grade: 4, railSide: 1.2, roll: 0.03, fovBoostMax: 7, fovPunchMax: 3, shake: 0.4 };
const ITEM_GLYPH = { boost: "»", shot: "●", trap: "◆", shield: "◎", rush: "▲", tri: "»³", duo: "»²", homing: "◉", bomb: "✹", mega: "⬆", ink: "✒", ghost: "☁", zap: "ϟ" };
const hex = (c) => "#" + new THREE.Color(c).getHexString();

export function createGameView({ app, hud, net, style, input, params, fx, ui, settings, touch }) {
  void input;
  const { scene, camera, preset } = app;
  if (!scene.background) scene.background = new THREE.Color(0x8fd3f4);   // before a track loads / while disconnected the frame is sky, never black
  const FXA = THEME_ALL.FX || {};   // R5h artist FX textures (shared/theme.js FX), optional
  const info = STYLE_INFO[style] || STYLE_INFO.lowpoly;
  // GDD v1.3 art direction: toon / lowpoly games render "polished stylized" (soft image-based light, PBR materials,
  // bloom, no outlines) — see client/polish.js. pbr and voxel keep their own look.
  const polish = createPolish({ app, style });
  applySkin(COLORS.box);   // UI accents follow the game's theme
  // Shift+T: feel / camera / look tuner (host); look keys re-apply the time of day; 测画面 measures the frame
  const onTune = mountTuner({ send: (cmd) => net.sendCommand(cmd), isHost: () => net.isHost(), toast: (m) => ui.toast(m, { ms: 1600 }),
    onLook: () => applyTimeOfDay(todName), measure: () => measureFrame() });
  const weather = createWeather({ scene, camera });   // one-sentence weather (wish tracks, or a track's `weather`)
  const stylized = polish.stylized;
  let rpanel = null;
  app.setRender?.(() => { try { rpanel?.frame(); } catch { /* panel */ } polish.render(); });
  const toon = !!info.outline && !stylized, pbr = style === "pbr";
  const glbStyle = stylized ? "pbr" : style;   // generated models keep their PBR textures, lit by the HDRI
  const mat = (color, extra) => (stylized ? polish.material(color, extra) : solidMaterial(style, color, extra));
  /** Stylized look for loaded models: soft gloss, little metal (Meshy PBR maps stay). */
  function polishModel(root) {
    if (!stylized) return root;
    root.traverse((o) => {
      if (!o.isMesh || o.userData.outline) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (!m || !m.isMeshStandardMaterial) continue;
        m.envMapIntensity = 0.8; if (!m.roughnessMap) m.roughness = Math.max(m.roughness, 0.45); if (!m.metalnessMap) m.metalness = Math.min(m.metalness, 0.3);
      }
    });
    return root;
  }
  /** R5 Pop Mart look for scenery props: glossy vinyl-toy plastic (smoother, brighter reflections, no metal). */
  /** 11/10 c: START arch built in code, in the kit's vinyl-toy look: two chunky sky-blue pillars with pink / cream
   *  bands and butter-yellow ball caps, a mint beam, a cream sign with START and a checker strip. No lamps. */
  /** 11/10 c: the word START on both faces of the Meshy gate's blank sign. */
  function startSign(root, G) {
    const P = trackPoint(0, {}), g = new THREE.Group(); g.position.set(P.x, P.y, P.z); g.rotation.y = Math.atan2(P.tx, P.tz) + (G.yaw || 0);
    const cv = document.createElement("canvas"); cv.width = 1024; cv.height = 256; const x = cv.getContext("2d");
    x.fillStyle = "#1f2e3a"; x.font = "900 170px -apple-system, system-ui, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("START", 512, 136);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const L = G.label, m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false });
    for (const sz of [1, -1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(L.w, L.h), m); p.position.set(0, L.y, sz * L.z); p.rotation.y = sz > 0 ? 0 : Math.PI; p.renderOrder = 3; p.userData.noOcclude = true; g.add(p); }
    root.add(g);
  }
  function buildStartArch(root) {
    const P = trackPoint(0, {}), hw = P.w / 2 + 2.2, g = new THREE.Group(); g.position.set(P.x, P.y, P.z); g.rotation.y = Math.atan2(P.tx, P.tz);
    const M = (c) => (stylized || pbr ? polish.paint(c, 0) : mat(c));
    const add = (geo, m, x, y, z = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.z = rz; o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };
    for (const sx of [-1, 1]) {
      add(new THREE.CapsuleGeometry(0.95, 7.2, 8, 20), M(0x7cc8f0), sx * hw, 4.55);
      for (const [y, c] of [[1.6, 0xff8fb6], [3.6, 0xfff1d6], [5.6, 0xff8fb6]]) add(new THREE.TorusGeometry(1.0, 0.24, 10, 28), M(c), sx * hw, y, 0).rotation.x = Math.PI / 2;
      add(new THREE.SphereGeometry(0.85, 20, 14), M(0xffd76a), sx * hw, 9.4);
    }
    add(new THREE.CapsuleGeometry(0.62, hw * 2 - 1.2, 8, 20), M(0x8fe3c8), 0, 8.4, 0, Math.PI / 2);
    const cv = document.createElement("canvas"); cv.width = 1024; cv.height = 256; const x = cv.getContext("2d");
    x.fillStyle = "#fff4dc"; x.fillRect(0, 0, 1024, 256);
    for (let i = 0; i < 32; i++) { x.fillStyle = i % 2 ? "#1f2e3a" : "#fff4dc"; x.fillRect(i * 32, 0, 32, 22); x.fillStyle = i % 2 ? "#fff4dc" : "#1f2e3a"; x.fillRect(i * 32, 234, 32, 22); }
    x.fillStyle = "#1f2e3a"; x.font = "900 150px system-ui, -apple-system, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("START", 512, 132);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const sign = new THREE.Mesh(new THREE.BoxGeometry(9, 2.3, 0.45), [M(0xfff1d6), M(0xfff1d6), M(0xfff1d6), M(0xfff1d6), new THREE.MeshBasicMaterial({ map: tex }), new THREE.MeshBasicMaterial({ map: tex })]);
    sign.position.set(0, 9.6, 0); sign.castShadow = true; g.add(sign);
    g.traverse((o) => { if (o.isMesh) o.userData.noOcclude = true; });
    root.add(g);
  }
  // 11/10 c: not everything is glossy vinyl any more (the whole scene glared in the sun) — each prop gets the sheen of
  // what it is made of: nature / cloth / stone / wood are matte, painted toys satin, metal bits shiny; very pale
  // surfaces are kept rougher so they never flash white
  const SHEEN = [
    [/palm|tree|bush|kelp|coral|cactus|saguaro|grass|flower|rock|stone|sand|cliff|island|hill|dune|hut|tiki|straw|wood|plank|crate|barrel|rope|towel|umbrella|net|bench|fence|house|cottage|adobe|skull|shell|seaweed|anemone|clam|urchin|snail/, { r: 0.85, env: 0.45, metal: 0 }],
    [/anchor|pump|can|helmet|lamp|pole|tower|rail|bike|rack|grill|sign_post|antenna/, { r: 0.38, env: 0.85, metal: 0.35 }],
    [/car|truck|van|cart|kiosk|stand|boombox|speaker|cabinet|ball|float|flamingo|carousel|swing|ship|boat|cup|drink|soda|toy|statue|chair|cooler|sign|gate|arch|whale|lighthouse|windmill/, { r: 0.5, env: 0.75, metal: 0 }],
  ];
  function vinyl(root, name = "") {
    const hit = SHEEN.findIndex(([re]) => re.test(name)), S = (SHEEN[hit] || [null, { r: 0.6, env: 0.65, metal: 0 }])[1];
    const LM = new Set([...(TRACK.def?.heroes || []).map((h) => h.name), ...(TRACK.def?.arches || []).flatMap((a) => a.parts.map((p) => p.name)), THEME_ALL.START_GANTRY?.name].filter(Boolean));
    const rg = LM.has(name) ? "landmark" : hit === 0 ? "soft" : hit === 1 ? "metal" : "plastic";
    root.traverse((o) => { if (o.isMesh) o.userData.rg = rg; });
    root.traverse((o) => { if (!o.isMesh) return; for (const m of Array.isArray(o.material) ? o.material : [o.material]) { if (!m?.isMeshStandardMaterial) continue;
      const c = m.color, lum = c ? 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b : 0.5;
      m.roughness = Math.max(S.r, lum > 0.85 && !m.map ? 0.7 : 0) * (m.roughnessMap ? 1.1 : 1); m.metalness = m.metalnessMap ? Math.min(0.5, S.metal + 0.1) : S.metal; m.envMapIntensity = S.env; } });
    return root;
  }
  /** R5c "black screen at the start" fix: three compiles a shader / uploads a texture the first time an object comes
   *  into view — with ~40 prop types and 8 skinned drivers that all happened in the frame the intro camera swung round,
   *  stalling it for seconds. Pre-compile everything (and push every texture to the GPU) as soon as it is loaded. */
  let warmTimer = 0;
  function warmGPU() {
    clearTimeout(warmTimer);
    warmTimer = setTimeout(() => {
      const r = app.renderer;
      try {
        const seen = new Set();
        scene.traverse((o) => { if (!o.material) return; for (const m of Array.isArray(o.material) ? o.material : [o.material]) for (const k of ["map", "normalMap", "roughnessMap", "metalnessMap", "emissiveMap", "aoMap"]) { const t = m[k]; if (t && !seen.has(t)) { seen.add(t); r.initTexture?.(t); } } });
        (r.compileAsync ? r.compileAsync(scene, camera) : Promise.resolve(r.compile(scene, camera))).catch(() => {});
      } catch (e) { console.warn("gpu warm-up", e); }
    }, 250);
  }
  const smoke = !!(params && params.smoke);
  const lib = createTextureLibrary({ style });
  const texMat = makeTexMat(lib, info);
  if (pbr) {
    preset.hemi.intensity *= 0.4;
    app.renderer.toneMappingExposure = 0.88;
    lib.sky(scene, app.renderer, "sunset").then((ok) => { if (ok) fogFromSky(scene); });
  }

  // ---- outlines (toon only) ----
  const outlineMats = {};
  const outlineMat = (th) => outlineMats[th] || (outlineMats[th] = createOutlineMaterial(th));
  function addOutlines(root, thickness = 0.02) {
    if (!toon) return root;
    const hulls = [], meshes = [];
    root.traverse((o) => { if (o.isMesh) (o.userData.outline ? hulls : meshes).push(o); });
    for (const h of hulls) h.parent?.remove(h);
    for (const o of meshes) { const hull = new THREE.Mesh(o.geometry, outlineMat(thickness)); hull.userData.outline = true; hull.castShadow = hull.receiveShadow = false; o.add(hull); }
    return root;
  }
  function stripOutlines(root) { const hulls = []; root.traverse((o) => { if (o.isMesh && o.userData.outline) hulls.push(o); }); for (const h of hulls) h.parent?.remove(h); return root; }
  function outlineInstanced(inst, thickness = 0.03) {
    const twin = new THREE.InstancedMesh(inst.geometry, outlineMat(thickness), inst.count);
    twin.instanceMatrix = inst.instanceMatrix; twin.count = inst.count; twin.frustumCulled = inst.frustumCulled; twin.userData.outline = true;
    return twin;
  }

  // ---- camera / lights / fog ----
  camera.fov = 64; camera.near = 0.3; camera.far = 800; camera.updateProjectionMatrix();
  if (scene.fog) { scene.fog.near *= 2.2; scene.fog.far *= 2.2; }
  const sun = preset.sun;
  Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 240 }); sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0008;

  // ---- shots + traps (instanced pools, interpolated by id) ----
  const SKIN = (k) => ITEM_SKINS[k]?.color ?? 0xffffff;
  const shotMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.45, 1), mat(SKIN("shot"), { emissive: new THREE.Color(SKIN("shot")), emissiveIntensity: 0.7 }), 32);
  const trapGeo = new THREE.SphereGeometry(0.7, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2); trapGeo.scale(1, 0.6, 1);
  const trapMesh = new THREE.InstancedMesh(trapGeo, mat(SKIN("trap"), { emissive: new THREE.Color(SKIN("trap")), emissiveIntensity: 0.25 }), 16);
  shotMesh.count = 0; trapMesh.count = 0; shotMesh.frustumCulled = trapMesh.frustumCulled = false; scene.add(shotMesh, trapMesh);
  if (toon) { scene.add(outlineInstanced(trapMesh, 0.04)); }

  // ---- the track scene: rebuilt when the cup moves to another track (GDD v1.2: 3 tracks + a mirrored night race) ----
  // ---- scenery the camera must see past (GDD v1.3 polish): a generated prop between the chase camera and your kart, or
  // one the camera swings into in a corner, would fill the screen as a dark silhouette — such an instance is hidden
  // while it blocks the view (per-instance world boxes, slightly slimmed so roadside trees next to the line stay) ----
  const occluders = new Set();
  const ZERO_M4 = new THREE.Matrix4().makeScale(0, 0, 0);
  function occluderEntry(root, ims, list, local) {
    const m4 = new THREE.Matrix4(), boxes = [], mats = [];
    for (let i = 0; i < list.length; i++) {
      ims[0].getMatrixAt(i, m4); mats.push(m4.clone());
      const b = local.clone().applyMatrix4(m4), sx = (b.max.x - b.min.x) * 0.12, sz = (b.max.z - b.min.z) * 0.12;
      b.min.x += sx; b.max.x -= sx; b.min.z += sz; b.max.z -= sz; boxes.push(b);
    }
    return { root, ims, boxes, mats, hid: new Float64Array(list.length) };
  }
  const occRay = new THREE.Ray(), occFrom = new THREE.Vector3(), occHit = new THREE.Vector3();
  // Everything else on the track (world.js buildings / landmarks / trees, Kenney models, wish props …) is picked up by a
  // scan of the track root: any mesh or instance smaller than 150 m becomes an occluder too (a mesh hides whole, an
  // instance by a zero matrix). Boxes are grown by 0.5 m so a toon outline hull (drawn black, back faces) never ends up
  // around the camera — that is the "black screen" in tight corners. Re-scanned while props are still loading.
  const occScanned = new WeakSet(); let occScanAt = 0, occScanRoot = null, occScanN = -1;
  function scanOccluders(root) {
    let n = 0; root.traverse(() => n++);
    if (root === occScanRoot && n === occScanN) return;
    occScanRoot = root; occScanN = n;
    const taken = new Set(); for (const e of occluders) for (const im of e.ims || []) taken.add(im);
    root.updateMatrixWorld(true);
    const m4 = new THREE.Matrix4(), size = new THREE.Vector3();
    root.traverse((o) => {
      if (!o.isMesh || occScanned.has(o) || o.userData.outline || o.userData.noOcclude || o.userData.arch || taken.has(o)) return;   // 11/10 i: the whale is a tunnel, never an occluder (its box held the camera at your kart's head)
      occScanned.add(o);
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      if (o.isInstancedMesh) {
        const boxes = [], mats = [];
        for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m4); mats.push(m4.clone()); const b = o.geometry.boundingBox.clone().applyMatrix4(m4.clone().premultiply(o.matrixWorld)); boxes.push(b.expandByScalar(0.5)); }
        const keep = boxes.map((b) => b.getSize(size).length() < 150);
        if (keep.some(Boolean)) occluders.add({ root, ims: [o], boxes: boxes.map((b, i) => (keep[i] ? b : new THREE.Box3())), mats, hid: new Float64Array(o.count) });
      } else {
        const b = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
        if (b.getSize(size).length() < 150 && size.y > 1.2) occluders.add({ root, mesh: o, boxes: [b.expandByScalar(0.5)], hid: new Float64Array(1) });
      }
    });
  }
  let podiumClear = false, podId = null, musicRk = 0;
  /** 11/10 c: the champion of the podium shot, decided ONCE — standings come only in some snapshots, and the camera
   *  flipped between the podium orbit and the chase camera (the results screen flashed). */
  function podiumKart() {
    if (raceState !== "final") { podId = null; return null; }
    if (!podId) { const rc = [...resCache.entries()].reverse().find(([k]) => k.startsWith("final"))?.[1]; podId = lastRace?.standings?.[0]?.id || rc?.standings?.[0]?.id || null; }
    return podId ? karts.get(podId) || null : null;
  }
  function restoreOccluders() {
    for (const e of occluders) { let dirty = false; for (let i = 0; i < e.boxes.length; i++) if (e.hid[i]) { if (e.mesh) e.mesh.visible = true; else for (const im of e.ims) im.setMatrixAt(i, e.mats[i]); e.hid[i] = 0; dirty = true; } if (dirty && !e.mesh) for (const im of e.ims) im.instanceMatrix.needsUpdate = true; }
  }
  function clearView(me) {
    const now = performance.now() / 1000;
    if (trackRoot && now - occScanAt > 1.5) { occScanAt = now; scanOccluders(trackRoot); }
    if (!occluders.size) return;
    const cam = camera.position;
    occFrom.set(me.x, me.y + 1.1, me.z);
    const len = occFrom.distanceTo(cam);
    occRay.origin.copy(occFrom); occRay.direction.subVectors(cam, occFrom).normalize();
    for (const e of occluders) {
      if (e.root !== trackRoot) { occluders.delete(e); continue; }
      let dirty = false;
      for (let i = 0; i < e.boxes.length; i++) {
        const b = e.boxes[i];
        let block = false;
        if (b.distanceToPoint(cam) < len + 2) {
          block = b.containsPoint(cam) || (!b.containsPoint(occFrom) && !!occRay.intersectBox(b, occHit) && occHit.distanceTo(occFrom) < len + 0.4);
        }
        if (block) { if (!e.hid[i]) { if (e.mesh) e.mesh.visible = false; else for (const im of e.ims) im.setMatrixAt(i, ZERO_M4); dirty = true; } e.hid[i] = now; }
        else if (e.hid[i] && now - e.hid[i] > 0.35) { if (e.mesh) e.mesh.visible = true; else for (const im of e.ims) im.setMatrixAt(i, e.mats[i]); e.hid[i] = 0; dirty = true; }
      }
      if (dirty && !e.mesh) for (const im of e.ims) im.instanceMatrix.needsUpdate = true;
    }
  }
  let trackRoot = null, padMat = null, boxMesh = null, boxScale = [], world = null, trackKey = "", sectionMarks = [];
  const propCache = new Map();
  const propGLB = (name) => { if (!propCache.has(name)) propCache.set(name, loadGLB(name.includes("/") ? name : `../assets/props/${name}/${name}.glb`)); return propCache.get(name); };   // a name, or a URL (garage wish props)
  /** Shared CC0 models (../models/kenney = templates/_models, credits in its CREDITS.md): one merged geometry + texture. */
  const kenneyCache = new Map();
  function kenney(name) {
    if (!kenneyCache.has(name)) kenneyCache.set(name, loadGLB(`../models/kenney/${name}.glb`).then((gltf) => {
      const geos = []; let map = null; gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse((o) => {
        if (!o.isMesh) return;
        let g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld);
        for (const a of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(a)) g.deleteAttribute(a);
        if (g.index) g = g.toNonIndexed();
        geos.push(g); map = map || o.material?.map || null;
      });
      if (map) map.colorSpace = THREE.SRGBColorSpace;
      return { geometry: mergeGeometries(geos, false), map };
    }).catch(() => null));
    return kenneyCache.get(name);
  }
  function disposeTree(o) { o.traverse((m) => { if (m.geometry && !m.userData.shared) m.geometry.dispose(); if (m.material && m.material.map && m.material.map.isCanvasTexture) m.material.map.dispose(); }); }
  function buildTrackScene() {
    if (trackRoot) { scene.remove(trackRoot); disposeTree(trackRoot); }
    vfx?.clear(); setTimeout(() => warmGPU(), 0);   // the synchronous build ends before this runs
    const root = new THREE.Group(); root.name = "track"; trackRoot = root; scene.add(root);
    skyOverride = null;   // a sky tint belongs to one track (world.js / a wish track sets it again)
    const C = { ...COLORS, ...(TRACK.def.colors || {}) };
    // ---- terrain: follows the road heights, off-road zones tinted (sand / dirt) ----
    {
      const bb = TRACK.bbox, margin = 200, cell = 5;
      const cx = (bb.minX + bb.maxX) / 2, cz = (bb.minZ + bb.maxZ) / 2, W = bb.maxX - bb.minX + margin * 2, H = bb.maxZ - bb.minZ + margin * 2;
      const geo = new THREE.PlaneGeometry(W, H, Math.ceil(W / cell), Math.ceil(H / cell)); geo.rotateX(-Math.PI / 2); geo.translate(cx, 0, cz);
      const pos = geo.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color(), Lc = {}, SEABED = new THREE.Color(C.seabedTint ?? 0x3f9f9a);
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), z = pos.getZ(i);
        locate(x, z, Lc);
        let y = Lc.onRoad && !Lc.onShortcut ? Lc.y - rampAt(Lc.s) : Lc.y;
        if (TRACK.rail && inSpan(TRACK.rail, Lc.s)) y = Math.min(y, TRACK.rail.ground);   // R4: a valley under the power lines
        pos.setY(i, y - 0.08);
        const kind = Lc.onShortcut ? TRACK.shortcut.kind : Lc.onRoad ? "grass" : Lc.surface;
        const n = (Math.sin(x * 0.11) + Math.sin(z * 0.13 + 1.7) + Math.sin((x + z) * 0.05)) / 3;
        if (kind === "sand") c.setHex(C.sand); else if (kind === "dirt") c.setHex(C.dirt); else c.setHex(n > 0.1 ? C.grass2 : C.grass);
        if (pbr) c.lerp(new THREE.Color(0xffffff), 0.35);
        if (TRACK.waterY != null && y < TRACK.waterY - 0.3) c.lerp(SEABED, Math.min(0.75, 0.35 + (TRACK.waterY - y) * 0.05));   // R4: the sea floor reads wet
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      }
      geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
      geo.computeVertexNormals();
      const tm = pbr ? texMat("grass", { repeat: [W / 2.5, H / 2.5], vertexColors: true }) : stylized ? polish.surface("grass", [W / 5, H / 5], { vertexColors: true }) : mat(0xffffff, { vertexColors: true });
      const terrain = new THREE.Mesh(geo, tm); terrain.receiveShadow = true; terrain.userData.rg = "ground"; root.add(terrain);
      const far = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2600), mat(C.grass2)); far.rotation.x = -Math.PI / 2; far.position.set(cx, -0.5, cz); far.receiveShadow = true; root.add(far);
    }

    // ---- road strips (main + shortcut): vertex colors + UVs in metres ----
    const bucket = () => ({ pos: [], col: [], uv: [], idx: [], v: 0 });
    function quad(B, A, i, j, l0, l1, y0, y1, color) {
      const ax = A.x[i] + A.tz[i] * l0, az = A.z[i] - A.tx[i] * l0, bx = A.x[i] + A.tz[i] * l1, bz = A.z[i] - A.tx[i] * l1;
      const cx = A.x[j] + A.tz[j] * l0, cz = A.z[j] - A.tx[j] * l0, dx = A.x[j] + A.tz[j] * l1, dz = A.z[j] - A.tx[j] * l1;
      B.pos.push(ax, y0, az, bx, y0, bz, cx, y1, cz, dx, y1, dz);
      B.uv.push(l0 / 2, i, l1 / 2, i, l0 / 2, i + 1, l1 / 2, i + 1);
      for (let k = 0; k < 4; k++) B.col.push(color.r, color.g, color.b);
      B.idx.push(B.v, B.v + 1, B.v + 2, B.v + 1, B.v + 3, B.v + 2); B.v += 4;
    }
    function buildGeo(B) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(B.pos, 3));
      geo.setAttribute("color", new THREE.Float32BufferAttribute(B.col, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(B.uv, 2));
      geo.setIndex(B.idx); geo.computeVertexNormals();
      return geo;
    }
    {
      const A = TRACK.main, n = A.n, asphalt = bucket(), trim = bucket(), cA = new THREE.Color(), cT = new THREE.Color(), _wetC = new THREE.Color(), kw = PHYS.kerbWidth;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, hw = A.w[i] / 2, y0 = A.y[i] + 0.02, y1 = A.y[j] + 0.02;
        if (TRACK.rail && inSpan(TRACK.rail, i / n)) continue;   // R4: the power lines carry the karts here (buildRail)
        const wet = TRACK.underwater.length && underwaterAt(i / n);
        // 11/10 f: asphalt → seabed sand over ~24 m (the hard sand band at the whale's mouth)
        let wf = 0; if (TRACK.underwater.length && !pbr) { const R = Math.max(1, Math.round(12 / (A.step || 1))); for (let d = -R; d <= R; d++) wf += underwaterAt((((i + d) % n) + n) % n / n) ? 1 : 0; wf /= 2 * R + 1; }
        if (pbr) cA.setHex(0xffffff); else { cA.setHex((i >> 2) % 2 ? C.road : C.road2); if (wf > 0) cA.lerp(_wetC.setHex((i >> 2) % 2 ? C.seabed ?? 0xc9b48a : C.seabed2 ?? 0xbba67c), wf); }
        quad(asphalt, A, i, j, hw - kw, -(hw - kw), y0, y1, cA);
        cT.setHex(wet ? ((i >> 1) % 2 ? 0x2ad4c4 : 0xff7a59) : (i >> 1) % 2 ? C.kerbA : C.kerbB);
        quad(trim, A, i, j, hw + 0.35, hw - kw, y0 + 0.01, y1 + 0.01, cT);
        quad(trim, A, i, j, -(hw - kw), -(hw + 0.35), y0 + 0.01, y1 + 0.01, cT);
        if (i % 6 < 2) { cT.setHex(C.dash); quad(trim, A, i, j, 0.18, -0.18, y0 + 0.01, y1 + 0.01, cT); }
      }
      const roadMat = pbr ? texMat("asphalt", { repeat: [1, 1], vertexColors: true }) : stylized ? polish.surface("road", [1.6, 1.6], { vertexColors: true }) : mat(0xffffff, { vertexColors: true });
      const trimMat = pbr ? texMat("concrete", { repeat: [1, 1], vertexColors: true }) : stylized ? polish.material(0xffffff, { vertexColors: true, roughness: 0.45 }) : roadMat;
      const road = new THREE.Mesh(buildGeo(asphalt), roadMat); road.receiveShadow = true; road.userData.rg = "road"; root.add(road);
      const kerbs = new THREE.Mesh(buildGeo(trim), trimMat); kerbs.receiveShadow = true; root.add(kerbs);
      if (TRACK.shortcut) {
        const S = TRACK.shortcut, sc = bucket(), base = new THREE.Color(S.kind === "road" ? C.road : S.kind === "dirt" ? C.dirt : C.sand), edge = base.clone().multiplyScalar(0.78);
        for (let i = 0; i < S.n - 1; i++) {
          const hw = S.w[i] / 2, y0 = S.y[i] + 0.03, y1 = S.y[i + 1] + 0.03;
          quad(sc, S, i, i + 1, hw - 0.6, -(hw - 0.6), y0, y1, base);
          quad(sc, S, i, i + 1, hw, hw - 0.6, y0, y1, edge);
          quad(sc, S, i, i + 1, -(hw - 0.6), -hw, y0, y1, edge);
        }
        const m = new THREE.Mesh(buildGeo(sc), pbr ? texMat(S.kind === "road" ? "asphalt" : "dirt", { repeat: [1, 1], vertexColors: true }) : mat(0xffffff, { vertexColors: true }));
        m.receiveShadow = true; root.add(m);
      }
    }

    if (TRACK.rail) buildRail(root, C);
    buildSetPieces(root, C);
    waterMesh = null;
    if (TRACK.waterY != null && TRACK.underwater.length) { waterMesh = addWater(root, { y: TRACK.waterY, color: C.sea ?? 0x2aa7d8 }); }   // 11/05: program reef (cone kelp / polyhedron coral) removed — world.js lays the library's underwater props
    // ---- jump ramp (wedge across the road, vertical front face at the lip) ----
    if (TRACK.jump) {
      const J = TRACK.jump, B = bucket(), P0 = {}, P1 = {}, c1 = new THREE.Color(C.ramp), c2 = c1.clone().multiplyScalar(0.75), side = c1.clone().multiplyScalar(0.6);
      const steps = Math.max(4, Math.round(J.length));
      const A = { x: [], z: [], tx: [], tz: [], y: [], w: [] };
      for (let k = 0; k <= steps; k++) { const s = J.s + ((k / steps) * J.length) / TRACK.L; trackPoint(s, P0); A.x.push(P0.x); A.z.push(P0.z); A.tx.push(P0.tx); A.tz.push(P0.tz); A.y.push(P0.y + rampAt(s - 1e-6) + 0.03); A.w.push(P0.w); }
      for (let k = 0; k < steps; k++) {
        const hw = A.w[k] / 2;
        quad(B, A, k, k + 1, hw, -hw, A.y[k], A.y[k + 1], k % 2 ? c1 : c2);
        // side walls
        for (const sg of [1, -1]) {
          const l = sg * hw, ax = A.x[k] + A.tz[k] * l, az = A.z[k] - A.tx[k] * l, bx = A.x[k + 1] + A.tz[k + 1] * l, bz = A.z[k + 1] - A.tx[k + 1] * l;
          trackPoint(J.s + ((k / steps) * J.length) / TRACK.L, P1); const g0 = P1.y; trackPoint(J.s + (((k + 1) / steps) * J.length) / TRACK.L, P1); const g1 = P1.y;
          B.pos.push(ax, g0, az, bx, g1, bz, ax, A.y[k], az, bx, A.y[k + 1], bz); B.uv.push(0, 0, 1, 0, 0, 1, 1, 1);
          for (let q = 0; q < 4; q++) B.col.push(side.r, side.g, side.b);
          B.idx.push(B.v, B.v + 1, B.v + 2, B.v + 1, B.v + 3, B.v + 2, B.v + 2, B.v + 1, B.v, B.v + 2, B.v + 3, B.v + 1); B.v += 4;
        }
      }
      { // front face at the lip
        const k = steps, hw = A.w[k] / 2;
        trackPoint(J.s + J.length / TRACK.L, P1);
        const lx = A.x[k] + A.tz[k] * hw, lz = A.z[k] - A.tx[k] * hw, rx = A.x[k] - A.tz[k] * hw, rz = A.z[k] + A.tx[k] * hw;
        B.pos.push(lx, P1.y, lz, rx, P1.y, rz, lx, A.y[k], lz, rx, A.y[k], rz); B.uv.push(0, 0, 1, 0, 0, 1, 1, 1);
        for (let q = 0; q < 4; q++) B.col.push(side.r, side.g, side.b);
        B.idx.push(B.v, B.v + 1, B.v + 2, B.v + 1, B.v + 3, B.v + 2, B.v + 2, B.v + 1, B.v, B.v + 2, B.v + 3, B.v + 1); B.v += 4;
      }
      // 11/05: the flat orange wedge read as a placeholder — a painted wooden ramp: planks + a yellow chevron every metre
      const rampTex = (() => {
        const c = document.createElement("canvas"); c.width = 256; c.height = 128; const g = c.getContext("2d");
        g.fillStyle = "#e9b071"; g.fillRect(0, 0, 256, 128);
        for (let y = 0; y < 128; y += 32) { g.fillStyle = y % 64 ? "#dea263" : "#efbb80"; g.fillRect(0, y, 256, 30); g.fillStyle = "#b9773f"; g.fillRect(0, y + 30, 256, 2); }
        g.lineJoin = "round"; g.lineWidth = 10; g.strokeStyle = "#1F2E3A"; g.fillStyle = "#FFD23F";
        g.beginPath(); g.moveTo(78, 98); g.lineTo(128, 32); g.lineTo(178, 98); g.lineTo(150, 98); g.lineTo(128, 68); g.lineTo(106, 98); g.closePath(); g.stroke(); g.fill();   // tip at the canvas TOP = the far (forward) end of each tile (v grows along the drive)
        const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
      })();
      for (let q = 0; q < B.col.length; q += 3) { const v = B.col[q] === side.r && B.col[q + 1] === side.g ? 0.72 : 1; B.col[q] = B.col[q + 1] = B.col[q + 2] = v; }
      const ramp = new THREE.Mesh(buildGeo(B), mat(0xffffff, { vertexColors: true, side: THREE.DoubleSide, map: rampTex })); ramp.castShadow = true; ramp.receiveShadow = true; root.add(ramp);
      addOutlines(ramp, 0.03);
    }

    // ---- start / finish gate + checkered line ----
    const checker = (() => {
      const c = document.createElement("canvas"); c.width = 64; c.height = 16; const g = c.getContext("2d");
      for (let y = 0; y < 2; y++) for (let x = 0; x < 8; x++) { g.fillStyle = (x + y) % 2 ? "#111" : "#f5f5f5"; g.fillRect(x * 8, y * 8, 8, 8); }
      const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.magFilter = tx.minFilter = THREE.NearestFilter; tx.wrapS = tx.wrapT = THREE.RepeatWrapping; return tx;
    })();
    {
      const p = trackPoint(0, {}), yaw = Math.atan2(p.tx, p.tz), hw = p.w / 2;
      const gate = new THREE.Group(); gate.position.set(p.x, p.y, p.z); gate.rotation.y = yaw;
      const pillarGeo = new THREE.CylinderGeometry(0.32, 0.4, 6.2, 8), pillarMat = pbr ? texMat("concrete", { repeat: [1, 3] }) : mat(C.gate);
      const artGate = !!THEME_ALL.START_GANTRY;   // 11/05: the artist's START gantry replaces the program pillars + checker beam
      if (!artGate) {
        for (const sgn of [-1, 1]) { const pl = new THREE.Mesh(pillarGeo, pillarMat); pl.position.set(sgn * (hw + 1.2), 3.1, 0); pl.castShadow = true; gate.add(pl); }
        const beam = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 + 3.4, 1.0, 0.5), new THREE.MeshBasicMaterial({ map: checker })); checker.repeat.set(4, 1);
        beam.position.y = 5.9; beam.castShadow = true; gate.add(beam);
      }
      const line = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2, 1.6), new THREE.MeshBasicMaterial({ map: checker.clone() }));
      line.material.map.repeat.set((hw * 2) / 0.8 / 8, 1); line.material.map.needsUpdate = true;
      line.rotation.x = -Math.PI / 2; line.position.y = 0.04; gate.add(line);
      addOutlines(gate, 0.03); root.add(gate);
    }

    // ---- boost pads ----
    padMat = mat(C.pad, { emissive: new THREE.Color(C.pad), emissiveIntensity: 0.6 });
    if (FXA.pad) {   // R5h artist pad face (glowing chevrons), scrolling forward
      const pads = TRACK.pads, t = new THREE.TextureLoader().load(`../assets/${FXA.pad}`);
      t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, (PAD_SIZE.length / PAD_SIZE.width) * (1024 / 1536)); t.anisotropy = 8;
      padMat = new THREE.MeshBasicMaterial({ map: t, color: 0xffffff, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      padMat.emissiveIntensity = 0; padMat.userData.scroll = t;
      const g = new THREE.PlaneGeometry(PAD_SIZE.width, PAD_SIZE.length).rotateX(-Math.PI / 2).rotateY(Math.PI);   // image up = driving direction (+z)
      const padMesh = new THREE.InstancedMesh(g, padMat, Math.max(1, pads.length));
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
      pads.forEach((pad, i) => { q.setFromAxisAngle(up, pad.yaw); p.set(pad.x, pad.y + 0.05, pad.z); m4.compose(p, q, sc); padMesh.setMatrixAt(i, m4); });
      padMesh.count = pads.length; padMesh.instanceMatrix.needsUpdate = true; padMesh.receiveShadow = false; root.add(padMesh);
    } else {
      const pads = TRACK.pads;
      const padMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(PAD_SIZE.width, 0.08, PAD_SIZE.length), padMat, Math.max(1, pads.length));
      const stripe = new THREE.InstancedMesh(new THREE.ConeGeometry(0.9, 1.6, 3).rotateX(Math.PI / 2).scale(1, 0.08, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), Math.max(1, pads.length * 2));
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
      pads.forEach((pad, i) => {
        q.setFromAxisAngle(up, pad.yaw); p.set(pad.x, pad.y + 0.06, pad.z); m4.compose(p, q, sc); padMesh.setMatrixAt(i, m4);
        for (let k = 0; k < 2; k++) { p.set(pad.x + Math.sin(pad.yaw) * (k - 0.5) * 2, pad.y + 0.12, pad.z + Math.cos(pad.yaw) * (k - 0.5) * 2); m4.compose(p, q, sc); stripe.setMatrixAt(i * 2 + k, m4); }
      });
      padMesh.count = pads.length; stripe.count = pads.length * 2;
      padMesh.instanceMatrix.needsUpdate = stripe.instanceMatrix.needsUpdate = true; root.add(padMesh, stripe);
    }

    // ---- item boxes (rotating "?" cubes; hidden while respawning) ----
    const boxTex = (() => {
      const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d");
      g.fillStyle = hex(C.box); g.fillRect(0, 0, 64, 64); g.strokeStyle = "rgba(255,255,255,.9)"; g.lineWidth = 6; g.strokeRect(4, 4, 56, 56);
      g.fillStyle = "#fff"; g.font = "bold 44px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("?", 32, 35);
      const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; return tx;
    })();
    boxMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1.1, 1.1, 1.1), mat(0xffffff, { map: boxTex, emissive: new THREE.Color(C.box), emissiveIntensity: 0.25 }), TRACK.boxes.length);
    boxMesh.castShadow = true; boxMesh.userData.noOcclude = true; root.add(boxMesh);   // animated every frame: never an occluder
    boxScale = TRACK.boxes.map(() => 1);

    // ---- scenery (client/world.js) ----
    const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3();
    /** Instances a generated prop (assets/props/<name>/<name>.glb) on slot positions: one draw call per material. */
    async function placeProp(name, list, { height = 3, yaw = 0, occlude = true, arch = false } = {}) {
      if (!list || !list.length) return null;
      const root = trackRoot;   // the track being built (a rebuild may replace it while the GLB loads)
      try {
        const gltf = await propGLB(name);
        if (root !== trackRoot) return null;
        const src = gltf.scene; styleObject(src, glbStyle, { outline: false }); polishModel(src); vinyl(src, name); src.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(src), size = box.getSize(_v1), center = box.getCenter(_v2);
        const s = height / Math.max(size.y, 1e-3);
        const norm = new THREE.Matrix4().makeRotationY(yaw).multiply(new THREE.Matrix4().makeScale(s, s, s)).multiply(new THREE.Matrix4().makeTranslation(-center.x, -box.min.y, -center.z));
        const byMat = new Map();
        src.traverse((o) => {
          if (!o.isMesh || o.userData.outline) return;
          let g = o.geometry.clone(); g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(norm, o.matrixWorld));
          for (const a of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(a)) g.deleteAttribute(a);
          if (!g.attributes.normal) g.computeVertexNormals();
          if (g.index) g = g.toNonIndexed();
          const m = Array.isArray(o.material) ? o.material[0] : o.material;
          (byMat.get(m) || byMat.set(m, []).get(m)).push(g);
        });
        const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
        const mergedBy = [], local = new THREE.Box3();
        for (const [m, geos] of byMat) {
          if (!geos.every((g) => !!g.attributes.uv)) for (const g of geos) g.deleteAttribute("uv");
          const merged = geos.length > 1 ? mergeGeometries(geos, false) : geos[0];
          if (!merged) continue;
          merged.computeBoundingBox(); local.union(merged.boundingBox); mergedBy.push([m, merged]);
        }
        // 11/12 f: one InstancedMesh per 80 m cell (not one for the whole track) — an InstancedMesh is culled as a whole, so a
        // prop type spread round the lap was drawn everywhere, in the view AND the shadow pass (~800 k triangles every frame on
        // an M4 → 40-50 fps and 80-130 ms spikes); per cell, the frustum / shadow camera skip what is not near
        const cells = new Map();
        if (!arch && list.length > 3) for (const sl of list) { const k = `${Math.floor(sl.x / 80)},${Math.floor(sl.z / 80)}`; (cells.get(k) || cells.set(k, []).get(k)).push(sl); }
        else cells.set("all", list);
        let any = false;
        for (const sub of cells.values()) {
          const ims = [];
          for (const [m, merged] of mergedBy) {
            const im = new THREE.InstancedMesh(merged, m, sub.length);
            sub.forEach((sl, i) => { q.setFromAxisAngle(up, sl.rot ?? 0); p.set(sl.x, sl.y, sl.z); sc.setScalar(sl.scale ?? 1); if (sl.sx) sc.x *= sl.sx; m4.compose(p, q, sc); im.setMatrixAt(i, m4); });
            im.castShadow = true; im.receiveShadow = true; im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); root.add(im); ims.push(im);
            if (toon) root.add(outlineInstanced(im, 0.03));
          }
          if (!ims.length) continue; any = true;
          if (!occlude) for (const im of ims) im.userData.noOcclude = true;
          if (arch) for (const im of ims) { im.userData.arch = true; im.material.side = THREE.DoubleSide; (root.userData.archMeshes ||= []).push(im); }   // 11/10 h: a real tunnel inside + the camera's spring arm stops at its shell   // 11/10: else scanOccluders
          if (occlude) occluders.add(occluderEntry(root, ims, sub, local));   // occlude: false = the camera drives through it (arch tunnels)
        }
        if (any) warmGPU();
        return true;
      } catch (e) { console.warn(`prop ${name} could not be placed`, e); return null; }
    }
    root.userData.placeProp = placeProp;
    if (THEME_ALL.START_GANTRY?.procedural) buildStartArch(root);   // 11/10 c: the new START arch (no traffic lights)
    else if (THEME_ALL.START_GANTRY?.label) startSign(root, THEME_ALL.START_GANTRY);
    if (THEME_ALL.START_GANTRY && !THEME_ALL.START_GANTRY.procedural) { const G = THEME_ALL.START_GANTRY, P0 = trackPoint(0, {}); placeProp(G.name, [{ x: P0.x, y: P0.y - G.h * (G.sink || 0), z: P0.z, rot: Math.atan2(P0.tx, P0.tz) + (G.yaw || 0), sx: G.sx || 1 }], { height: G.h || 12, occlude: false }); }
    // arch tunnels (TRACK.arches): artist pieces in a row along the road — part: { name, height, len, flip } (len = the
    // piece's length along the road; flip = its face looks back at the oncoming karts). Not camera occluders.
    for (const a of TRACK.arches || []) {
      const span = (((a.s1 - a.s0) % 1) + 1) % 1, total = a.parts.reduce((t, p) => t + (p.len || 10), 0), gap = Math.max(0, (span * TRACK.L - total) / Math.max(1, a.parts.length - 1));
      let d = 0; const P = {};
      for (const part of a.parts) {
        const mid = d + (part.len || 10) / 2; d += (part.len || 10) + gap;
        trackPoint((a.s0 + mid / TRACK.L) % 1, P);
        placeProp(part.name, [{ x: P.x, y: P.y - 0.3 + (part.dy || 0), z: P.z, rot: Math.atan2(P.tx, P.tz) + (part.flip ? Math.PI : 0) }], { height: part.height || 15, occlude: false, arch: true });
      }
    }
    for (const o of occluders) if (o.root !== root) occluders.delete(o);   // a rebuilt track drops the old props
    const W = TRACK.def.wish;
    // a wish track with its own scenery: no world.js — the wish's props (placeWishProps) and its sky dress it
    if (W && W.scenery === "own") { world = null; if (W.sky != null) setSky(W.sky, null); }
    else world = buildWorld({ THREE, scene: root, sky: setSky, water: (o) => addWater(root, o), track: { index: TRACK.def.base ?? TRACK.index, mirror: TRACK.mirror, name: TRACK.def.name, time: TRACK.def.time || "day", wish: TRACK.def.wish || null }, style, toon, pbr, stylized, mat, texMat, addOutlines, outlineInstanced, placeProp, slots: propSlots(), groundY, clearOfRoads, trackPoint, TRACK, colors: C,
      quality: (settings && settings.quality !== "auto" ? settings.quality : touch ? "medium" : "high"), mobile: !!touch });

    decorateTrack(root, C);
    placeWishProps(root);
    placeLabProp(root);
    buildMinimap();
    sectionMarks = (TRACK.def.sections || []).map((x) => ({ s: TRACK.posS(x.at), name: x.name }));
    let wtier = "high"; try { wtier = tier; } catch { /* first build */ }
    weather.set(TRACK.def.wish?.weather || TRACK.def.weather || "clear", wtier);
    return root;
  }

  // ---- sky dome, time of day, track-side details (GDD v1.2 §13: rendering details) ----
  const TOD = {
    day:    { top: null, horizon: null, sun: 0.9, sunColor: 0xfff4e6, hemi: 1, fog: null, fogMul: 1, exposure: 1, sunPos: [55, 48, 30], stars: false, lamps: false, beams: false },
    sunset: { top: 0x3b4a8c, horizon: 0xffa25e, sun: 0.85, sunColor: 0xffb070, hemi: 0.7, fog: 0xf2a77d, fogMul: 0.9, exposure: 0.85, sunPos: [70, 22, 10], stars: false, lamps: true, beams: false },
    night:  { top: 0x050b1f, horizon: 0x1c2b55, sun: 0.28, sunColor: 0x9db8ff, hemi: 0.32, fog: 0x101a38, fogMul: 0.7, exposure: 0.75, sunPos: [-30, 60, 40], stars: true, lamps: true, beams: true },
  };
  setTimeout(() => { try { rpanel = mountRenderPanel({ THREE, scene, renderer: app.renderer, sun, hemi: preset.hemi, polish, refreshTod: () => applyTimeOfDay(todName), sunBase: () => base.sun * tod.sun, presets: RENDER_PRESETS, defaults: STYLE_DEFAULT, getTod: () => todName }); } catch (e) { console.warn("render panel", e); } }, 0);
  const base = { sun: sun.intensity, hemi: preset.hemi.intensity, hemiSky: preset.hemi.color.getHex(), hemiGround: preset.hemi.groundColor.getHex(), bg: scene.background && scene.background.isColor ? scene.background.getHex() : null, fog: scene.fog ? scene.fog.color.getHex() : null, near: scene.fog?.near, far: scene.fog?.far, exposure: app.renderer.toneMappingExposure };
  let tod = TOD.day, todName = "day", skyOverride = null;
  const skyDome = (() => {
    if (pbr) return null;
    const g = new THREE.SphereGeometry(700, 48, 48), col = new Float32Array(g.attributes.position.count * 3);
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
    m.renderOrder = -10; m.frustumCulled = false; scene.add(m);
    // the dome rides with the camera: a track far from the origin (R4 SoCal) otherwise clips it at camera.far → a hole of plain background
    m.onBeforeRender = (r, sc, cam) => { m.position.copy(cam.position); m.updateMatrixWorld(); };
    return m;
  })();
  const stars = (() => {
    const n = 500, p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const u = Math.random() * Math.PI * 2, v = 0.15 + Math.random() * 0.85; p[i * 3] = Math.cos(u) * Math.sqrt(1 - v * v) * 650; p[i * 3 + 1] = v * 650; p[i * 3 + 2] = Math.sin(u) * Math.sqrt(1 - v * v) * 650; }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    const s = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.85 }));
    s.visible = false; s.frustumCulled = false; scene.add(s); return s;
  })();
  function paintSky(topHex, horizonHex) {
    if (!skyDome) return;
    const top = new THREE.Color(topHex), hor = new THREE.Color(horizonHex), c = new THREE.Color(), pos = skyDome.geometry.attributes.position, col = skyDome.geometry.attributes.color;
    for (let i = 0; i < pos.count; i++) { const y = pos.getY(i) / 700; c.copy(hor).lerp(top, Math.pow(Math.max(0, y), 0.6)); if (y < 0) c.copy(hor).multiplyScalar(0.9); col.setXYZ(i, c.r, c.g, c.b); }
    col.needsUpdate = true;
  }
  /** The frame's brightness / saturation statistics (the tuner's 测画面 compares them with the MK8 reference):
   *  luma mean and 5 / 50 / 95 % percentiles, mean HSL saturation; drawn right after a render (no preserveDrawingBuffer). */
  function measureFrame() {
    polish.render();
    const W = 320, H = 180, c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(app.renderer.domElement, 0, 0, W, H);
    const d = g.getImageData(0, 0, W, H).data, L = []; let S = 0;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i] / 255, gg = d[i + 1] / 255, b = d[i + 2] / 255, mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), l = (mx + mn) / 2;
      S += mx === mn ? 0 : l > 0.5 ? (mx - mn) / (2 - mx - mn) : (mx - mn) / (mx + mn); L.push(0.2126 * r + 0.7152 * gg + 0.0722 * b);
    }
    L.sort((a, b) => a - b); const q = (p) => +L[Math.floor(p * (L.length - 1))].toFixed(3), n = L.length;
    return { lumMean: +(L.reduce((a, b) => a + b, 0) / n).toFixed(3), p5: q(0.05), p50: q(0.5), p95: q(0.95), sat: +(S / n).toFixed(3) };
  }
  if (DEV) window.__kartLook = { renderer: app.renderer, cam: () => ({ top: +camTop.toFixed(2), blockT: +camBlockT.toFixed(2), arm: +camArm.toFixed(2), shot: camShot?.kind ?? null, why: camWhy, air: +camAir.toFixed(2), rail: +camRail.toFixed(2), grade: +camGrade.toFixed(2) }), scene, camera, THREE, measure: measureFrame, tune: (key, value) => net.sendCommand({ t: "tune", key, value }) };   // dev: a test page can read the numbers and (as host) tune
  /** world.js: w.sky(background, fog) tints the sky for this track (null keeps the time-of-day colors). */
  function setSky(bg, fog) { skyOverride = { bg, fog }; applyTimeOfDay(todName); }
  /** R4: the camera dives below the water surface → blue fog, short view, a teal tint over the frame. */
  let underwater = false, uwVeil = null;
  function setUnderwater(on) {
    if (on === underwater) return;
    underwater = on;
    if (!uwVeil) { uwVeil = document.createElement("div"); uwVeil.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2;background:radial-gradient(ellipse at 50% 25%,rgba(70,200,235,.22),rgba(0,70,130,.55));mix-blend-mode:multiply;transition:opacity .25s;opacity:0"; document.body.appendChild(uwVeil); }
    uwVeil.style.opacity = on ? "1" : "0";
    if (on && scene.fog) { scene.fog.color.setHex(0x1b7fb0); scene.fog.near = 3; scene.fog.far = 70; if (scene.background?.isColor) scene.background.setHex(0x1f86b8); }
    else applyTimeOfDay(todName);
  }
  function applyTimeOfDay(name) {
    todName = TOD[name] ? name : "day"; tod = TOD[todName];
    const night = todName === "night";
    sun.intensity = base.sun * tod.sun; sun.color.setHex(tod.sunColor);
    preset.hemi.intensity = base.hemi * tod.hemi;
    preset.hemi.color.setHex(night ? 0x34436e : todName === "sunset" ? 0xffc39a : base.hemiSky);
    preset.hemi.groundColor.setHex(night ? 0x141a2a : todName === "sunset" ? 0x6a4a3a : base.hemiGround);
    const ov = todName === "day" ? skyOverride : null;   // a world.js sky tint applies to day tracks; sunset / night keep their colors
    const sky = ov?.bg ?? tod.horizon ?? base.bg, fogC = ov?.fog ?? tod.fog ?? base.fog;
    if (scene.background && scene.background.isColor && sky != null) scene.background.setHex(sky);
    const wf = weather.fogMul;
    if (scene.fog && fogC != null) scene.fog.color.setHex(fogC);
    if (scene.fog && base.near != null) { scene.fog.near = base.near * tod.fogMul * wf * LOOK_T.fogNear; scene.fog.far = Math.max(scene.fog.near + 20, base.far * tod.fogMul * wf * LOOK_T.fogFar); }
    if (todName === "day") paintSky(new THREE.Color(ov?.bg ?? base.bg ?? 0x7cc7ff).multiplyScalar(0.78).getHex(), ov?.fog ?? base.fog ?? 0xffffff);
    else paintSky(tod.top, tod.horizon);
    stars.visible = tod.stars;
    if (trackRoot?.userData.cloudMat) trackRoot.userData.cloudMat.color.setHex(todName === "night" ? 0x2a3456 : todName === "sunset" ? 0xffc7a8 : 0xffffff);
    if (pbr) app.renderer.toneMappingExposure = base.exposure * tod.exposure;
    polish.setTimeOfDay(todName);
    if (trackRoot) for (const o of trackRoot.userData.nightOnly || []) o.visible = tod.lamps;
    for (const k of karts.values()) { if (k.beam) k.beam.visible = tod.beams; if (k.lamps) k.lamps.visible = tod.beams; if (k.pool) k.pool.visible = tod.beams; }
  }

  /** world.js helper: w.water({ y, color, size }) — a sea / lake plane with moving ripples (below the road edges). */
  let waterMesh = null;
  /** Black-screen guard (meeting 11/3: "2 of 10 loads start black"): the starting-lineup camera sits 13 m in front of
   *  YOUR kart — from a back-row slot that is in the middle of the karts ahead, and inside a kart's black outline hull
   *  (or a giant driver head) the whole frame is black. Push the camera out of every kart's bounding sphere. */
  const _kb = new THREE.Box3(), _ks = new THREE.Sphere(), _kd = new THREE.Vector3();
  /** View guard: any other kart close to the lens and between it and the target (a big head filling the frame at the
   *  start, a kart overtaking under the chase camera) is hidden until it is out of the way (0.3 s hysteresis). */
  const _ca = new THREE.Vector3(), _cv = new THREE.Vector3();
  function clearKarts(cam, target, self = target) {
    const now = performance.now(); _cv.set(target.x - cam.x, target.y + 0.8 - cam.y, target.z - cam.z); const len = _cv.length(); if (len < 1e-3) return; _cv.multiplyScalar(1 / len);
    for (const k of karts.values()) {
      if (!k.root || k === self) continue;
      const r = (k.bs?.r ?? 1.6), c = k.root.position; _ca.set(c.x + (k.bs?.dx ?? 0) - cam.x, c.y + (k.bs?.dy ?? 0.8) - cam.y, c.z + (k.bs?.dz ?? 0) - cam.z);
      const along = _ca.dot(_cv), perp = Math.sqrt(Math.max(0, _ca.lengthSq() - along * along));
      const block = (along > -r && along < len - 0.5 && perp < r * 0.9 && along < 14) || _ca.length() < r + camera.near;
      if (block) { k.camHid = now; if (k.root.visible) k.root.visible = false; }
      else if (!k.root.visible && now - (k.camHid || 0) > 300) k.root.visible = true;
    }
  }
  // 11/11: only YOUR kart pushes the camera out. Rivals used to shove the camera's spring state around every time one
  // drove close past the lens — the judder next to other karts. A rival that blocks or swallows the lens is hidden by
  // clearKarts instead (hysteresis 300 ms), the camera path never notices it.
  function pushOutOfKarts(p, only) {
    const now = performance.now();
    for (const k of only ? [only] : []) {
      if (!k.root || !k.root.visible) continue;
      if (!k.bs || now - k.bsAt > 2000) { k.root.updateMatrixWorld(true); _kb.setFromObject(k.root); _kb.getBoundingSphere(_ks); k.bs = { dx: _ks.center.x - k.root.position.x, dy: _ks.center.y - k.root.position.y, dz: _ks.center.z - k.root.position.z, r: _ks.radius }; k.bsAt = now; }
      const R = k.bs.r * 1.08 + camera.near; _kd.set(p.x - (k.root.position.x + k.bs.dx), p.y - (k.root.position.y + k.bs.dy), p.z - (k.root.position.z + k.bs.dz));
      const d = _kd.length(); if (d >= R || !Number.isFinite(d)) continue;
      if (d < 1e-3) _kd.set(0, 1, 0); else _kd.multiplyScalar(1 / d);
      if (_kd.y < 0.35) { _kd.y = 0.35; _kd.normalize(); }   // prefer stepping up and out, never into the road
      p.set(k.root.position.x + k.bs.dx + _kd.x * R, k.root.position.y + k.bs.dy + _kd.y * R, k.root.position.z + k.bs.dz + _kd.z * R);
    }
  }
  /** Black/blue-screen guard for the dive: the kart under the surface and the camera above it = a near-opaque water sheet
   *  between them. Take the camera under with the kart; where the ground is too shallow for that, thin the surface. */
  function diveCamera(target) {
    if (!waterMesh || TRACK.waterY == null) return;
    const wy = TRACK.waterY, under = target.y < wy - 0.4;
    let thin = false;
    if (under && camPos.y > wy - 0.3) { const g = groundY(camPos.x, camPos.z) + 0.8; if (g < wy - 0.45) camPos.y = Math.max(g, wy - 0.45); else thin = true; }
    const want = thin ? 0.4 : 0.92; if (Math.abs(waterMesh.material.opacity - want) > 0.01) waterMesh.material.opacity += (want - waterMesh.material.opacity) * 0.25;
  }
  function addWater(root, { y = -0.8, color = 0x2f9be0, size = 2400 } = {}) {
    const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d");
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, 128, 128);
    for (let n = 0; n < 70; n++) { g.strokeStyle = `rgba(160,200,230,${0.25 + Math.random() * 0.35})`; g.lineWidth = 1 + Math.random() * 2; const x = Math.random() * 128, yy = Math.random() * 128, l = 6 + Math.random() * 16; g.beginPath(); g.moveTo(x, yy); g.quadraticCurveTo(x + l / 2, yy - 3, x + l, yy); g.stroke(); }
    // 11/05: + white wave crests (the sea read as one flat cyan sheet from the glide)
    for (let n = 0; n < 26; n++) { g.strokeStyle = `rgba(255,255,255,${0.35 + Math.random() * 0.4})`; g.lineWidth = 1.5 + Math.random() * 1.5; const x = Math.random() * 128, yy = Math.random() * 128, l = 5 + Math.random() * 10; g.beginPath(); g.moveTo(x, yy); g.quadraticCurveTo(x + l / 2, yy - 2.5, x + l, yy); g.stroke(); }
    const tex = new THREE.CanvasTexture(c); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(size / 18, size / 18); tex.colorSpace = THREE.SRGBColorSpace;
    const bb = TRACK.bbox, m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshPhongMaterial({ color, map: tex, shininess: 90, specular: 0x99bbdd, transparent: true, opacity: 0.92, side: THREE.DoubleSide }));
    m.userData.rg = "water";
    m.rotation.x = -Math.PI / 2; m.position.set((bb.minX + bb.maxX) / 2, y, (bb.minZ + bb.maxZ) / 2); m.receiveShadow = true; root.add(m);
    root.userData.water = tex; return m;
  }
  const free0 = (m) => { m.userData.noOcclude = true; return m; };
  /** R4 power-line rail: wooden poles with cross-arms every rail.poleEvery m, one sagging wire per lane (+ a glow
   *  strip on top so the lanes read at speed), guard poles where the karts hop on and off. */
  function buildRail(root, C) {
    const R = TRACK.rail, t = TRACK.main, n = t.n, P = {}, lanes = R.lanes, span = ((R.s1 - R.s0 + 1) % 1) * TRACK.L;
    const half = Math.max(...lanes.map(Math.abs)) + 1.6;
    const wood = mat(C.pole ?? 0xc98a52, { roughness: 0.7 }), metal = mat(0x2fe0e6, { roughness: 0.3 }), band = mat(0xf4efdf, { roughness: 0.5 });   // 11/05 art pass: warm painted poles, cream bands, teal insulators
    const poles = Math.max(2, Math.round(span / R.poleEvery) + 1), poleGeo = new THREE.CylinderGeometry(0.42, 0.55, 1, 12), armGeo = new THREE.BoxGeometry(half * 2 + 1.6, 0.42, 0.42), capGeo = new THREE.CylinderGeometry(0.26, 0.32, 0.6, 12), bandGeo = new THREE.CylinderGeometry(0.6, 0.6, 0.5, 12);
    const pm = new THREE.InstancedMesh(poleGeo, wood, poles * 2), am = new THREE.InstancedMesh(armGeo, wood, poles), cm = new THREE.InstancedMesh(capGeo, metal, poles * lanes.length), bm = new THREE.InstancedMesh(bandGeo, band, poles * 2);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), sc = new THREE.Vector3();
    for (let i = 0; i < poles; i++) {
      trackPoint((R.s0 + ((i / (poles - 1)) * span) / TRACK.L) % 1, P);
      const yaw = Math.atan2(P.tx, P.tz), top = P.y - 0.35, h = Math.max(2, top - R.ground + 2);
      q.setFromAxisAngle(up, yaw);
      for (const [k, sd] of [[0, 1], [1, -1]]) { v.set(P.x + P.tz * sd * half, top - h / 2, P.z - P.tx * sd * half); m4.compose(v, q, sc.set(1, h, 1)); pm.setMatrixAt(i * 2 + k, m4); v.y = Math.max(R.ground + 0.3, (TRACK.waterY ?? -99) + 0.25); m4.compose(v, q, sc.set(1, 1, 1)); bm.setMatrixAt(i * 2 + k, m4); }   // a cream band where the pole meets the water
      v.set(P.x, top - 0.1, P.z); m4.compose(v, q, sc.set(1, 1, 1)); am.setMatrixAt(i, m4);
      lanes.forEach((lat, li) => { v.set(P.x + P.tz * lat, top + 0.15, P.z - P.tx * lat); m4.compose(v, q, sc.set(1, 1, 1)); cm.setMatrixAt(i * lanes.length + li, m4); });
    }
    for (const m of [pm, am, cm, bm]) { m.castShadow = true; m.userData.noOcclude = true; root.add(m); }   // thin poles never trigger the top-down fallback
    addOutlines(pm, 0.02);
    // wires: a sagging catenary between poles, sampled every 2 m
    const wireMat = mat(0x22262c, { roughness: 0.4, metalness: 0.5 }), glowMat = new THREE.MeshBasicMaterial({ color: C.railGlow ?? 0x7af0ff, transparent: true, opacity: 0.55, depthWrite: false });
    for (const lat of lanes) {
      const pts = [], segs = Math.ceil(span / 2);
      for (let k = 0; k <= segs; k++) {
        const d = (k / segs) * span; trackPoint((R.s0 + d / TRACK.L) % 1, P);
        const u = (d % R.poleEvery) / R.poleEvery, sag = Math.sin(Math.PI * u) * 0.35;
        pts.push(new THREE.Vector3(P.x + P.tz * lat, P.y - 0.05 - sag, P.z - P.tx * lat));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      root.add(free0(new THREE.Mesh(new THREE.TubeGeometry(curve, segs, 0.13, 6, false), wireMat)));
      const glow = free0(new THREE.Mesh(new THREE.TubeGeometry(curve, segs, 0.2, 6, false), glowMat)); glow.position.y = 0.06; root.add(glow);
    }
  }
  /** R5 ink item: blots over your screen while it lasts (only yours). */
  let inkVeil = null, inked = false;
  function setInk(on) {
    if (on === inked) return; inked = on;
    v2.ink(on); return;   // v2: ONE blot on your screen (DOM, above the 3D view, under the HUD)
    if (!inkVeil) { inkVeil = document.createElement("div"); inkVeil.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:3;transition:opacity .35s;opacity:0;background:radial-gradient(circle at 30% 40%,rgba(20,10,40,.92) 0 14%,transparent 15%),radial-gradient(circle at 65% 55%,rgba(20,10,40,.9) 0 18%,transparent 19%),radial-gradient(circle at 48% 25%,rgba(20,10,40,.85) 0 9%,transparent 10%),radial-gradient(circle at 75% 30%,rgba(20,10,40,.8) 0 7%,transparent 8%)"; document.body.appendChild(inkVeil); }
    inkVeil.style.opacity = on ? "1" : "0";
  }
  /** R5 set pieces: cannon / geyser pads, boost rings, rolling beach-ball hazards (moved every frame from race.ht). */
  let _softDisc = null;
  const softDiscTex = () => _softDisc || (_softDisc = (() => { const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d"); const gr = g.createRadialGradient(64, 64, 8, 64, 64, 64); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.65, "rgba(255,255,255,.7)"); gr.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })());
  function buildSetPieces(root, C) {
    const u = root.userData; u.rings = []; u.hz = []; u.cannons = [];
    const free = (o) => { o.traverse((m) => { m.userData.noOcclude = true; }); return o; };   // set pieces never push the camera around
    for (const c of TRACK.cannons) {
      const g = new THREE.Group(); g.position.set(c.x, c.y + 0.04, c.z); g.rotation.y = c.yaw; root.add(g); setTimeout(() => free(g));
      const geyser = c.kind === "geyser", col = geyser ? 0x7fe8ff : 0xff7a3d;
      const disc = new THREE.Mesh(new THREE.CircleGeometry(c.w * 0.42, 40), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.32, depthWrite: false, map: softDiscTex() })); disc.rotation.x = -Math.PI / 2; g.add(disc);   // 11/05: soft-edged pool, not a hard white disc
      const ring = new THREE.Mesh(new THREE.RingGeometry(c.w * 0.38, c.w * 0.47, 48), new THREE.MeshBasicMaterial({ color: 0xff3b3b, transparent: true, opacity: 0.9, depthWrite: false }));   /* 11/10 e: the red target ring — launch from here and the arc threads the boost rings */ ring.rotation.x = -Math.PI / 2; ring.position.y = 0.01; g.add(ring);
      const col3 = new THREE.Mesh(new THREE.CylinderGeometry(c.w * 0.3, c.w * 0.42, 9, 24, 1, true), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); col3.position.y = 4.5; g.add(col3);
      u.cannons.push({ col: col3, disc });
    }
    if (TRACK.rings.length) {
      const geo = new THREE.TorusGeometry(1, 0.16, 10, 40), m = new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0xffb300, emissiveIntensity: 1.6, roughness: 0.25, metalness: 0.4 });
      for (const r of TRACK.rings) { const t = new THREE.Mesh(geo, m); t.scale.setScalar(r.r); t.position.set(r.x, r.y, r.z); t.rotation.y = r.yaw; free(t); root.add(t); u.rings.push(t); }
    }
    for (const h of TRACK.hazards) {
      const g = new THREE.Group(); root.add(g);
      const ball = new THREE.Group(), cols = [0xff4d6d, 0xffffff, 0x3a86ff, 0xffd23f, 0xffffff, 0x2ec4b6];
      cols.forEach((c, i) => { const sg = new THREE.SphereGeometry(h.r, 18, 12, (i / 6) * Math.PI * 2, Math.PI / 3); const mm = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ color: c, roughness: 0.28, envMapIntensity: 1.3 })); mm.castShadow = true; ball.add(mm); });
      ball.position.y = h.r; g.add(ball); free(g); u.hz.push({ h, g, ball, last: null });
    }
  }
  let hzBase = 0, hzAt = 0, hzSeen = -1;
  function updateSetPieces(now, dt, myLap) {
    const u = trackRoot?.userData; if (!u) return;
    for (const t of u.rings || []) t.rotation.z += dt * 1.6;
    for (const c of u.cannons || []) { c.col.material.opacity = 0.14 + 0.08 * Math.sin(now * 5); c.disc.material.opacity = 0.45 + 0.2 * Math.sin(now * 7); }
    if (!(u.hz || []).length) return;
    const rr = net.lastSnapshot?.state?.race;
    if (rr?.ht != null && rr.ht !== hzSeen) { hzSeen = rr.ht; hzBase = rr.ht; hzAt = now; }
    const ht = hzBase + (now - hzAt), Q = {};
    for (const z of u.hz) {
      z.g.visible = (myLap || 1) >= z.h.fromLap;
      hazardPos(z.h, ht, Q); z.g.position.set(Q.x, Q.y, Q.z);
      if (z.last) { const dx = Q.x - z.last.x, dz = Q.z - z.last.z; z.ball.rotation.z -= (dx * z.h.nx + dz * z.h.nz) / z.h.r; z.ball.rotation.y = Math.atan2(z.h.nx, z.h.nz); }
      z.last = { x: Q.x, z: Q.z };
    }
  }
  /** R4 underwater stretch: kelp, coral clumps and rocks on the sea floor beside the road (instanced, no colliders). */
  function buildReef(root, C) {
    const t = TRACK.main, P = {}, list = [];
    for (let d = 0; d < TRACK.L; d += 3) {
      const s = d / TRACK.L; if (!underwaterAt(s)) continue;
      trackPoint(s, P); if (P.y > TRACK.waterY - 1) continue;
      for (const sd of [-1, 1]) { const h = Math.sin(d * 12.9898 + sd * 78.233) * 43758.5453, r = h - Math.floor(h); const off = P.w / 2 + 2 + r * 12; list.push({ x: P.x + P.tz * sd * off, z: P.z - P.tx * sd * off, r }); }
    }
    if (!list.length) return;
    const kelpGeo = new THREE.ConeGeometry(0.35, 1, 5); kelpGeo.translate(0, 0.5, 0);
    const coralGeo = new THREE.IcosahedronGeometry(0.9, 0);
    const kelp = new THREE.InstancedMesh(kelpGeo, mat(0x2f9a5a, { roughness: 0.7 }), list.length), coral = new THREE.InstancedMesh(coralGeo, mat(0xffffff, { roughness: 0.6 }), list.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color(), CORAL = [0xff6f91, 0xffa94d, 0xb197fc, 0x4dd4c6];
    list.forEach((p, i) => {
      const y = groundY(p.x, p.z);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.r * 6.28);
      v.set(p.x, y, p.z); m4.compose(v, q, sc.set(1, 2.5 + p.r * 4, 1)); kelp.setMatrixAt(i, m4);
      v.set(p.x + 1.5, y + 0.3, p.z - 1); m4.compose(v, q, sc.setScalar(0.6 + p.r * 1.2)); coral.setMatrixAt(i, m4); coral.setColorAt(i, col.setHex(CORAL[i % 4]));
    });
    kelp.userData.noOcclude = coral.userData.noOcclude = true; root.add(kelp, coral);
  }
  /** Track-side details every track gets (no server colliders: they stay outside the tire-stack line). */
  function decorateTrack(root, C) {
    const t = TRACK.main, m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1), col = new THREE.Color();
    root.userData.nightOnly = [];
    // guardrails on the outside of tight corners (red / white blocks)
    const rails = [];
    for (let i = 0; i < t.n; i += 2) {
      if (Math.abs(t.k[i]) < 0.03 || (TRACK.jump && ((i / t.n - TRACK.jump.s + 1) % 1) * TRACK.L < TRACK.jump.length + 25)) continue;
      const side = t.k[i] > 0 ? -1 : 1, off = t.w[i] / 2 + 4.4, x = t.x[i] + t.tz[i] * side * off, z = t.z[i] - t.tx[i] * side * off;
      if (!clearOfRoads(x, z, 2.5)) continue;
      rails.push({ x, z, y: groundY(x, z), yaw: Math.atan2(t.tx[i], t.tz[i]), i });
    }
    if (rails.length) {
      const g = new THREE.BoxGeometry(0.35, 0.7, t.step * 2 + 0.15); g.translate(0, 0.35, 0);
      const im = new THREE.InstancedMesh(g, mat(0xffffff), rails.length);
      rails.forEach((r, n) => { q.setFromAxisAngle(up, r.yaw); p.set(r.x, r.y, r.z); m4.compose(p, q, sc); im.setMatrixAt(n, m4); im.setColorAt(n, col.setHex((r.i >> 1) % 2 ? C.barrier : C.barrier2)); });
      im.castShadow = quality() !== "low"; im.receiveShadow = true; root.add(im);
      if (toon) root.add(outlineInstanced(im, 0.03));
    }
    // flags along the start straight
    const flags = [];
    for (let d = -60; d <= 80; d += 12) for (const side of [-1, 1]) {
      const P = trackPoint(((d / TRACK.L) % 1 + 1) % 1, {}), off = P.w / 2 + 3.2, x = P.x + P.tz * side * off, z = P.z - P.tx * side * off;
      if (clearOfRoads(x, z, 2)) flags.push({ x, z, y: groundY(x, z), yaw: Math.atan2(P.tx, P.tz), c: [C.kerbA, 0xffd23f, 0x3a86ff, 0x7bd389][((d + 60) / 12 + (side > 0 ? 1 : 0)) % 4] });
    }
    if (flags.length && THEME_ALL.FLAG_PROP && root.userData.placeProp) {   // 11/05: the artist's chequered flag pole, every other slot (the tinted Kenney flags read as dark boards)
      root.userData.placeProp?.(THEME_ALL.FLAG_PROP, flags.filter((f, n) => n % 4 < 2).map((f) => ({ x: f.x, y: f.y, z: f.z, rot: f.yaw + Math.PI / 2 })), { height: 4.2, occlude: false });
    } else if (flags.length) {
      const pole = new THREE.CylinderGeometry(0.06, 0.06, 4, 5); pole.translate(0, 2, 0);
      const cloth = new THREE.PlaneGeometry(1.4, 0.9); cloth.translate(0.7, 3.4, 0);
      const ip = new THREE.InstancedMesh(pole, mat(0xdddddd), flags.length), ic = new THREE.InstancedMesh(cloth, mat(0xffffff, { side: THREE.DoubleSide }), flags.length);
      flags.forEach((f, n) => { q.setFromAxisAngle(up, f.yaw + Math.PI / 2); p.set(f.x, f.y, f.z); m4.compose(p, q, sc); ip.setMatrixAt(n, m4); ic.setMatrixAt(n, m4); ic.setColorAt(n, col.setHex(f.c)); });
      root.add(ip, ic); ic.userData.flags = true; root.userData.flagMesh = ic; root.userData.flagList = flags;
      kenney("flag").then((k) => {   // Kenney's flag (CC0) replaces the pole + plane once it has loaded
        if (!k?.geometry) return;
        const g = k.geometry.clone(); g.scale(2.5, 2.5, 2.5);
        ic.geometry = g; ic.material = new THREE.MeshStandardMaterial({ map: k.map, roughness: 0.7, metalness: 0, side: THREE.DoubleSide }); ic.castShadow = true; ip.visible = false;
      });
    }
    // clouds (R5 art guide): rounded cumulus — a wide flat-bottomed body + 3-5 puffs of different sizes, 5 base shapes;
    // white tops, a soft light blue-grey underside (vertex colors, no lighting noise), unevenly spread, slow drift
    if (!pbr) {
      const bb = TRACK.bbox, cx = (bb.minX + bb.maxX) / 2, cz = (bb.minZ + bb.maxZ) / 2;
      const top = new THREE.Color(0xffffff), side = new THREE.Color(0xf1f6fb), bottom = new THREE.Color(0xc9d9ea);
      const puff = (r, x, y, z, sx = 1) => { const g = new THREE.SphereGeometry(r, 18, 12); g.scale(sx, 0.82, 1); g.translate(x, y, z); return g; };
      const SHAPES = [
        [[1.6, 0, 0, 0, 1.5], [1.05, -1.5, 0.15, 0.2], [1.2, 1.4, 0.35, -0.1], [0.85, 0.3, 0.95, 0.25]],            // long flat
        [[1.3, 0, 0, 0, 1.1], [1.0, -0.9, 0.5, 0.1], [0.95, 0.9, 0.45, 0], [0.8, 0.1, 1.15, 0], [0.6, 1.5, 0.1, 0.3]],   // compact
        [[1.4, -0.9, 0, 0, 1.2], [1.4, 1.1, 0.1, 0, 1.1], [1.1, -0.8, 0.95, 0.1], [1.0, 1.2, 1.05, -0.1]],          // twin peaks
        [[1.5, 0, 0, 0, 1.4], [1.2, -0.3, 1.0, 0.1], [0.75, 0.9, 1.7, 0], [0.9, -1.6, 0.2, 0.2], [0.7, 1.7, 0.25, -0.2]], // towering
        [[1.2, 0, 0, 0, 1.8], [0.8, -1.7, 0.1, 0], [0.85, 1.6, 0.15, 0.1], [0.7, 0.4, 0.75, 0]],                 // stretched
      ].map((pf) => {
        const g = mergeGeometries(pf.map(([r, x, y, z, sx]) => puff(r, x, y, z, sx)));
        const pos = g.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color();
        g.computeBoundingBox(); const y0 = g.boundingBox.min.y, y1 = g.boundingBox.max.y;
        for (let i = 0; i < pos.count; i++) { let y = pos.getY(i); if (y < y0 + (y1 - y0) * 0.22) { y = y0 + (y1 - y0) * 0.22; pos.setY(i, y); } const h = (y - y0) / (y1 - y0); c.copy(bottom).lerp(side, Math.min(1, h * 2.2)).lerp(top, Math.max(0, h - 0.45) * 1.8); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
        g.setAttribute("color", new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
        return g;
      });
      const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, fog: false });
      root.userData.cloudMat = cloudMat;
      const group = new THREE.Group(); group.position.set(cx, 0, cz);
      const N = 30, per = SHAPES.map(() => []);
      for (let n = 0; n < N; n++) {
        const h1 = Math.abs(Math.sin(n * 12.9898) * 43758.5453) % 1, h2 = Math.abs(Math.sin(n * 78.233) * 12543.21) % 1, h3 = Math.abs(Math.sin(n * 39.42) * 9187.33) % 1;
        const a = h1 * Math.PI * 2, far = h2 > 0.55, r = far ? 420 + h3 * 220 : 190 + h3 * 170;
        per[n % SHAPES.length].push({ x: Math.cos(a) * r, y: (far ? 70 : 60) + h2 * 70, z: Math.sin(a) * r, s: (far ? 14 : 8) + h3 * 9, yaw: h1 * 6.28, w: 0.85 + h2 * 0.4 });
      }
      SHAPES.forEach((g, k) => {
        const list = per[k]; if (!list.length) return;
        const ic = new THREE.InstancedMesh(g, cloudMat, list.length); ic.frustumCulled = false;
        list.forEach((c, i) => { p.set(c.x, c.y, c.z); q.setFromAxisAngle(up, c.yaw); sc.set(c.s * c.w, c.s, c.s); m4.compose(p, q, sc); ic.setMatrixAt(i, m4); });
        group.add(ic);
      });
      sc.set(1, 1, 1); root.add(group); root.userData.clouds = group;
    }
    // street lamps (sunset / night): poles + glowing heads + light pools on the road
    const lamps = [];
    for (let d = 0; d < TRACK.L; d += 38) {
      const s = d / TRACK.L, P = trackPoint(s, {}), side = (Math.round(d / 38) % 2) ? 1 : -1, off = P.w / 2 + 2.2, x = P.x + P.tz * side * off, z = P.z - P.tx * side * off;
      if (!clearOfRoads(x, z, 1.5) || (TRACK.rail && inSpan(TRACK.rail, s)) || (TRACK.jump && ((s - TRACK.jump.s + 1) % 1) * TRACK.L < TRACK.jump.length + 20)) continue;
      lamps.push({ x, z, y: groundY(x, z), yaw: Math.atan2(P.tx, P.tz), side, px: P.x + P.tz * side * (P.w / 4), pz: P.z - P.tx * side * (P.w / 4), py: P.y });
    }
    if (lamps.length) {
      const pole = new THREE.CylinderGeometry(0.1, 0.14, 6, 6); pole.translate(0, 3, 0);
      const head = new THREE.SphereGeometry(0.35, 10, 6); head.translate(0, 6.1, 0);
      const pool = new THREE.CircleGeometry(4.5, 20); pool.rotateX(-Math.PI / 2);
      const ip = new THREE.InstancedMesh(pole, mat(0x3a3f4a), lamps.length);
      const ih = new THREE.InstancedMesh(head, new THREE.MeshBasicMaterial({ color: 0xfff1c4 }), lamps.length);
      const il = new THREE.InstancedMesh(pool, new THREE.MeshBasicMaterial({ color: 0xffdf9a, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }), lamps.length);
      lamps.forEach((l, n) => {
        q.setFromAxisAngle(up, l.yaw); p.set(l.x, l.y, l.z); m4.compose(p, q, sc); ip.setMatrixAt(n, m4); ih.setMatrixAt(n, m4);
        p.set(l.px, l.py + 0.06, l.pz); m4.compose(p, q, sc); il.setMatrixAt(n, m4);
      });
      // 11/10 e: a soft additive halo around every lamp head (one draw call) — the night glow without a bloom pass
      const hp = new Float32Array(lamps.length * 3); lamps.forEach((l, n) => { hp[n * 3] = l.x; hp[n * 3 + 1] = l.y + 6.1; hp[n * 3 + 2] = l.z; });
      const hg = new THREE.BufferGeometry(); hg.setAttribute("position", new THREE.BufferAttribute(hp, 3));
      const halo = new THREE.Points(hg, new THREE.PointsMaterial({ map: softDiscTex(), color: 0xffe2a8, size: 3.6, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }));
      halo.userData.noOcclude = true; halo.frustumCulled = false;
      root.add(ip, ih, halo); root.userData.nightOnly.push(ip, ih, halo); void il;   // 11/10 d: no additive light pools on the road (the round glows under the wires) and no lamps along the rail   // 11/10: the bare dark poles read as stray black sticks by day — lamps only at sunset / night
    }
    // start lights: red one by one during the countdown, all green at GO. With the artist's START gantry the light discs sit
    // ON its own three lamps (no extra bar — user 11/05: keep the red → green countdown, no duplicate lamps)
    {
      const SG = THEME_ALL.START_GANTRY, P = trackPoint(0, {}), yaw = Math.atan2(P.tx, P.tz), g = new THREE.Group(); g.rotation.y = yaw;
      const bulbs = [];
      if (SG && SG.lamps === false) { /* 11/10: no 3D countdown lamps — the screen's start lights carry the countdown */ }
      else if (SG) {
        const L = SG.lamps || { y: 0.655, dx: 0.12, z: 0.11, r: 0.05 }, W = (SG.h / 1.87) * 2 * (SG.sx || 1);   // lamp spots as fractions of the model (height / width)
        g.position.set(P.x, P.y + SG.h * (L.y - (SG.sink || 0)), P.z);
        // front-only discs: seen from behind (the grid shot) nothing floats in the sky
        for (const k of [-1, 0, 1]) { const b = new THREE.Mesh(new THREE.CircleGeometry(SG.h * L.r, 24), new THREE.MeshBasicMaterial({ color: 0x331111, side: THREE.FrontSide })); b.position.set(k * W * L.dx, 0, -SG.h * L.z); b.rotation.y = Math.PI; g.add(b); bulbs.push(b); }
      } else {
        g.position.set(P.x, P.y + 6.65, P.z);
        for (let n = 0; n < 5; n++) { const b = new THREE.Mesh(new THREE.CircleGeometry(0.32, 16), new THREE.MeshBasicMaterial({ color: 0x331111, side: THREE.DoubleSide })); b.position.set((n - 2) * 0.9, 0, -0.3); b.rotation.y = Math.PI; g.add(b); bulbs.push(b); }
        const box = new THREE.Mesh(new THREE.BoxGeometry(5, 0.9, 0.3), mat(0x15171d)); box.position.z = -0.12; g.add(box);
      }
      root.add(g); root.userData.bulbs = bulbs;
    }
    applyTimeOfDay(todName);
  }
  /** Makes sure the scene shows track `trk` (mirrored?) with time of day `tod`. */
  function ensureTrack(trk = 0, mir = 0, todIn) {
    const key = `${trk}|${mir ? 1 : 0}|${TRACKS[trk]?.wish?.kid || ""}`;
    if (key !== trackKey) { trackKey = key; useTrack(trk, !!mir); buildTrackScene(); skid.reset(); applyTimeOfDay(todName); }
    const want = devFlag("__forceTod") || todIn || TRACK.def.time || "day";   // __forceTod: dev look checks
    if (want !== todName) applyTimeOfDay(want);
  }
  const quality = () => tier;

  // ---- skid marks (drift / hard braking): one buffer per track, ring of quads ----
  const skid = (() => {
    const MAX = 900, pos = new Float32Array(MAX * 4 * 3), idx = new Uint32Array(MAX * 6);
    for (let i = 0; i < MAX; i++) { const v = i * 4; idx.set([v, v + 1, v + 2, v + 1, v + 3, v + 2], i * 6); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x15151a, transparent: true, opacity: 0.38, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    mesh.frustumCulled = false; mesh.renderOrder = 1; mesh.userData.shared = true; g.setDrawRange(0, 0); scene.add(mesh);
    let head = 0, used = 0;
    return {
      reset() { head = 0; used = 0; g.setDrawRange(0, 0); },
      add(ax, ay, az, bx, by, bz, w) {
        const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz); if (l < 0.05 || l > 3) return;
        const nx = (-dz / l) * w, nz = (dx / l) * w, o = head * 12;
        pos.set([ax + nx, ay, az + nz, ax - nx, ay, az - nz, bx + nx, by, bz + nz, bx - nx, by, bz - nz], o);
        head = (head + 1) % MAX; used = Math.min(MAX, used + 1);
        g.attributes.position.needsUpdate = true; g.setDrawRange(0, used * 6);
      },
    };
  })();

  // ---- speed lines (screen edges): CSS only, composited on the GPU ----
  const speedLines = (() => {
    const d = document.createElement("div");
    d.style.cssText = "position:fixed;inset:-20%;pointer-events:none;z-index:5;opacity:0;background:repeating-conic-gradient(from 0deg at 50% 50%, rgba(255,255,255,0) 0deg 3.2deg, rgba(255,255,255,.55) 3.2deg 3.6deg);-webkit-mask-image:radial-gradient(circle at 50% 50%, transparent 0 34%, #000 62%);mask-image:radial-gradient(circle at 50% 50%, transparent 0 34%, #000 62%);transition:opacity .12s";
    document.body.appendChild(d);
    let rot = 0;
    return { set(v, dt) { d.style.opacity = v.toFixed(2); if (v > 0.01) { rot = (rot + dt * 40) % 360; d.style.transform = `rotate(${rot.toFixed(1)}deg)`; } } };
  })();

  // ---- karts: hero (players), rival props (bots), placeholder until assets arrive ----
  const WHEEL_R = 0.3;
  const kartGeo = buildKartGeometry(), wheelGeo = buildWheelGeometry();
  const paintExtra = pbr ? { roughness: 0.35, metalness: 0.3 } : undefined;
  const darkMat = mat(0xffffff, { vertexColors: true, ...(paintExtra || {}) }), wheelMat = mat(0xffffff, { vertexColors: true });
  const flameGeo = new THREE.ConeGeometry(0.2, 0.9, 8); flameGeo.rotateX(-Math.PI / 2);
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffb13b, transparent: true, opacity: 0.9 });
  const flameRushMat = new THREE.MeshBasicMaterial({ color: SKIN("rush"), transparent: true, opacity: 0.95 });
  const beamGeo = new THREE.ConeGeometry(2.4, 10, 16, 1, true); beamGeo.rotateX(-Math.PI / 2); beamGeo.translate(0, 0, 5);
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xfff1b8, transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  // 11/10 e: night headlights — two lamp heads, a soft pool of light on the road ahead (every kart, additive, cheap) and
  // one real spot light on YOUR kart that lights the scenery (not on the low tier)
  const lampGeo = (() => { const a = new THREE.SphereGeometry(0.13, 12, 8), b = a.clone(); a.translate(0.36, 0.55, 1.0); b.translate(-0.36, 0.55, 1.0); return mergeGeometries([a, b]); })();
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff6d8 });
  const lampHaloGeo = new THREE.BufferGeometry(); lampHaloGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array([0.36, 0.55, 1.05, -0.36, 0.55, 1.05]), 3));
  const lampHaloMat = new THREE.PointsMaterial({ map: softDiscTex(), color: 0xfff0c8, size: 1.6, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
  const poolTex = (() => { const c = document.createElement("canvas"); c.width = 64; c.height = 128; const g = c.getContext("2d");
    const gr = g.createRadialGradient(32, 18, 2, 32, 40, 70); gr.addColorStop(0, "rgba(255,244,210,1)"); gr.addColorStop(0.45, "rgba(255,236,190,0.45)"); gr.addColorStop(1, "rgba(255,230,180,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 64, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const poolGeo = new THREE.PlaneGeometry(7, 16); poolGeo.rotateX(-Math.PI / 2); poolGeo.rotateY(Math.PI); poolGeo.translate(0, 0.08, 9.2);
  const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const tailGeo = (() => { const a = new THREE.BoxGeometry(0.18, 0.1, 0.05), b = a.clone(); a.translate(0.38, 0.52, -1.02); b.translate(-0.38, 0.52, -1.02); return mergeGeometries([a, b]); })();
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xff2a2a });
  const bubbleGeo = new THREE.SphereGeometry(1.35, 18, 12);
  // R5 shield = the HUD "bubble": a soap-bubble shader — clear in the middle, an iridescent fresnel rim that swirls
  const bubbleMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uTint: { value: new THREE.Color(SKIN("shield")) } },
    vertexShader: "varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vP = position; gl_Position = projectionMatrix * mv; }",
    fragmentShader: "uniform float uTime; uniform vec3 uTint; varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2); float h = vP.y * 2.0 + vP.x * 1.3 + uTime * 0.8; vec3 iri = 0.5 + 0.5 * cos(6.2831 * (h + vec3(0.0, 0.33, 0.67))); vec3 col = mix(uTint, iri, 0.55) * f * 1.4 + vec3(0.9) * pow(f, 6.0) * 0.6; gl_FragColor = vec4(col, f * 0.9 + 0.04); }" });
  const megaRingGeo = new THREE.TorusGeometry(1.25, 0.32, 14, 36); megaRingGeo.rotateX(Math.PI / 2);
  const megaRingMat = new THREE.MeshStandardMaterial({ color: SKIN("mega"), roughness: 0.25, emissive: new THREE.Color(SKIN("mega")), emissiveIntensity: 0.25 });
  const heldTrapMat = mat(SKIN("trap"));
  const karts = new Map();
  const rimLight = new THREE.DirectionalLight(0xd6ecff, 1.1); scene.add(rimLight); scene.add(rimLight.target);
  const vfx = createVfx({ THREE, scene });   // R5: shader exhaust flames + tyre marks
  // R5h artist FX textures (optional, THEME FX in shared/theme.js): drift-charge sparks per tier + the boost-pad face
  const afx = createAtlasFx({ THREE, scene });   // v1 atlases: archived — v2 (below) replaces every binding, never both
  const v2 = createVfx2({ THREE, scene, url: (f) => `../assets/fx2/${f}` });   // the artist VFX atlases (assets/fx/atlas_*.webp): boost, hit, shield, ink, ghost, storm
  const driftFx = FXA.drift ? createDriftFx({ THREE, scene, camera, urls: FXA.drift.map((d) => `../assets/${d.file}`), meta: FXA.drift }) : null;
  const blobGeo = new THREE.PlaneGeometry(2.3, 3.0), blobMat = (() => {
    const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d"), gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
    gr.addColorStop(0, "rgba(0,0,0,0.55)"); gr.addColorStop(0.55, "rgba(0,0,0,0.3)"); gr.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c); return new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  })();
  let hero = null;
  const rivals = {};
  const rebuildAll = () => { for (const [id, k] of karts) { scene.remove(k.root); karts.delete(id); } prewarmKarts(); };
  // 11/12 b: the kart picker showed its first kart late — the models arrive one by one and every arrival rebuilt the karts,
  // then the first frame compiled their shaders. Now one copy of EVERY roster kart (with its driver) is built off-camera
  // and compiled as soon as the models are in, and the loading screen waits for that (main.js reads __kartWarm)
  let warmKartT = 0; globalThis.__kartWarm = false;
  function prewarmKarts() {
    clearTimeout(warmKartT);
    warmKartT = setTimeout(() => {
      try {
        const tmp = [];
        DRIVERS.forEach((dv, i) => { if (tmp.some((x) => x.k === dv.kart)) return; const k = makeKart({ drv: i, name: "", x: 0, y: -500, z: 0 }, "__warm" + i); k.root.position.set(0, -500, 0); tmp.push({ k: dv.kart, obj: k }); });
        warmGPU();
        setTimeout(() => { for (const t of tmp) scene.remove(t.obj.root); if (hero) globalThis.__kartWarm = true; }, 700);   // ready only once the real hero + driver are in (else the picker shows the placeholder box kart)
      } catch (e) { console.warn("kart warm-up", e); globalThis.__kartWarm = true; }
    }, 200);
  }
  (async () => {
    const manifest = await fetchJsonIfExists(`../assets/${HERO_DIR}/manifest.json`);
    if (!manifest) { globalThis.__kartWarm = true; return; }
    try {
      hero = await loadHero(`../assets/${HERO_DIR}/hero.glb`, { targetHeight: HERO_HEIGHT, style: glbStyle, manifestUrl: `../assets/${HERO_DIR}/manifest.json` });
      polishModel(hero.root);
      stripOutlines(hero.root);
      // which way the hero's nose points: manifest.yaw (set when the model is imported / checked) beats the constant
      hero.yaw = Number.isFinite(hero.manifest?.yaw) ? hero.manifest.yaw : HERO_YAW_OFFSET;
      hero.wheels = findWheels(hero, Math.abs(Math.sin(hero.yaw)) > 0.5);
      if (HERO_MERGE_PARTS) mergeHeroParts(hero, new Set(hero.wheels.map((w) => w.name)));
      for (const m of hero.bodyMeshes || []) addOutlines(m, 0.012);
      rebuildAll();
    } catch (e) { console.warn("hero load failed, keeping the placeholder kart", e); globalThis.__kartWarm = true; }
  })();
  // R5 driver: one character (assets/driver, a big-head bust) seated in every kart — the seat is found by casting rays
  // down into the kart's cockpit (lowest floor in the middle of the kart), cached per kart model
  let driverSrc = null; const seatCache = new Map();
  (async () => {
    const man = await fetchJsonIfExists("../assets/driver/manifest.json").catch(() => null); if (!man) return;
    const gltf = await loadGLB(`../assets/driver/${man.file}`).catch(() => (man.fallback ? loadGLB(`../assets/driver/${man.fallback}`) : null)); if (!gltf) return; const src = gltf.scene;
    styleObject(src, glbStyle, { outline: false }); polishModel(src); src.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(src), sz = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3()), s = 1 / sz.y;   // unit height; seated per kart
    src.scale.setScalar(s); src.position.set(-c.x * s, -box.min.y * s, -c.z * s);
    src.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.userData.noOcclude = true; } });
    driverSrc = new THREE.Group(); driverSrc.add(src); Object.assign(driverSrc.userData, { neckFrac: man.neckFrac ?? 0.21, width: sz.x * s, rig: !!man.rig, headScale: man.headScale ?? 1.6 }); rebuildAll();
  })().catch((e) => console.warn("driver model could not be loaded", e));
  const _ray = new THREE.Raycaster(), _down = new THREE.Vector3(0, -1, 0), _o = new THREE.Vector3();
  /** R5c: rig one driver instance with the engine's procedural auto-rig and pose it seated: thighs forward, shins down,
   *  hands forward on the wheel, head bone enlarged (big-head look without touching the mesh). Returns the rig + the
   *  numbers to seat it ({ seatY, hipZ, neckAboveSeat } in the driver's unit-height frame). */
  /** R5g: the auto-rig's generic proportions put the head bone at 0.9 H — in a chibi figure that is the hair, so scaling it
   *  grew only the hair (the face stayed on the chest/neck bones). Find the real neck (the narrowest point, front to back,
   *  between the hips and the top), move the neck bone there, re-bind, and give every vertex above it to the neck bone. */
  function bigHeadRig(rig, root) {
    const B = rig.bones, H = rig.measure.H || 1, sk = rig.skeleton; if (!B.neck || !sk) return;
    const keep = { p: root.position.clone(), q: root.quaternion.clone(), s: root.scale.clone() };
    root.position.set(0, 0, 0); root.quaternion.identity(); root.scale.set(1, 1, 1); root.updateMatrixWorld(true);
    const loc = (b) => b.getWorldPosition(new THREE.Vector3()), hips = loc(B.hips), cx = hips.x;
    const meshes = rig.meshes || []; let top = -1e9, bot = 1e9;
    for (const m of meshes) { const a = m.geometry.getAttribute("position"); for (let i = 0; i < a.count; i++) { top = Math.max(top, a.getY(i)); bot = Math.min(bot, a.getY(i)); } }
    // a chibi head can be half the figure: search 30-85 % of the height
    const Hm = top - bot, lo = bot + 0.3 * Hm, hi = top - 0.15 * Hm, NB = 48, zmin = new Array(NB).fill(1e9), zmax = new Array(NB).fill(-1e9);
    for (const m of meshes) { if (m.userData.outline) continue; const a = m.geometry.getAttribute("position");
      for (let i = 0; i < a.count; i++) { const y = a.getY(i); if (y < lo || y > hi || Math.abs(a.getX(i) - cx) > 0.3 * Hm) continue; const k = Math.min(NB - 1, Math.floor(((y - lo) / (hi - lo)) * NB)); zmin[k] = Math.min(zmin[k], a.getZ(i)); zmax[k] = Math.max(zmax[k], a.getZ(i)); } }
    let best = -1, bw = 1e9; for (let k = 0; k < NB; k++) { const wdt = zmax[k] - zmin[k]; if (wdt > 0 && wdt < bw) { bw = wdt; best = k; } }
    if (best < 0) { root.position.copy(keep.p); root.quaternion.copy(keep.q); root.scale.copy(keep.s); return; }
    const neckY = lo + ((best + 0.5) / NB) * (hi - lo), d = neckY - loc(B.neck).y;
    B.neck.position.y += d; if (B.head) B.head.position.y -= d;
    root.updateMatrixWorld(true); sk.calculateInverses();
    const ni = sk.bones.indexOf(B.neck);
    for (const m of meshes) {
      const a = m.geometry.getAttribute("position"), si = m.geometry.getAttribute("skinIndex"), sw = m.geometry.getAttribute("skinWeight");
      for (let i = 0; i < a.count; i++) if (a.getY(i) > neckY && Math.abs(a.getX(i) - cx) < 0.5 * Hm) { si.setXYZW(i, ni, 0, 0, 0); sw.setXYZW(i, 1, 0, 0, 0); }
      si.needsUpdate = true; sw.needsUpdate = true;
    }
    rig.neckFrac = (neckY - bot) / Hm; console.info("driver neck at", rig.neckFrac.toFixed(2), "of the height");
    root.position.copy(keep.p); root.quaternion.copy(keep.q); root.scale.copy(keep.s); root.updateMatrixWorld(true);
  }
  function seatDriver(root, U) {
    const inst = { root, parts: {} };
    let rig = null; try { rig = autoRigHumanoid(inst, { facing: 1, neck: "auto" }); } catch (e) { console.warn("driver auto-rig failed", e); }
    if (!rig) return null;
    const B = rig.bones, f = rig.measure.facing || 1;
    bigHeadRig(rig, root);   // the WHOLE head (face + hair) on one bone pivoting at the real neck, so it can be scaled
    const dirOf = (b) => (b.children[0] ? b.children[0].position.clone().normalize() : new THREE.Vector3(0, -1, 0));
    const aim = (b, dir) => b.quaternion.copy(new THREE.Quaternion().setFromUnitVectors(dirOf(b), dir.clone().normalize()));
    for (const sd of ["L", "R"]) {
      B["thigh" + sd].rotation.set(-Math.PI / 2 * f * 0.92, 0, 0);       // sitting: thighs forward …
      B["shin" + sd].rotation.set(Math.PI / 2 * f * 0.85, 0, 0);         // … shins down
      const sx = sd === "L" ? -1 : 1;
      aim(B["shoulder" + sd], new THREE.Vector3(-sx * 0.3, -0.75, 0.65 * f));   // arms forward-down, hands in front of the lap (the wheel); tested in a headless render
    }
    B.chest.rotation.set(0.08 * f, 0, 0);
    B.neck.scale.setScalar(U.headScale || 1.6);
    root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), wp = (b) => b.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
    const hips = wp(B.hips), neck = wp(B.neck), H = rig.measure.H || 1;
    const seatY = hips.y - 0.07 * H;   // the seat touches the bottom of the pelvis
    const sh = wp(B.shoulderL), hand = wp(B.handL || B.forearmL);
    // the head's real size: neck → top of the skinned mesh, per unit of head scale (the GLB's own head, not a guess)
    const top = new THREE.Box3().setFromObject(root, true).applyMatrix4(inv).max.y, headUnit = Math.max(0.05, (top - neck.y) / (U.headScale || 1.6));
    return { root, rig, B, f, seatY, headUnit, hipZ: hips.z, hipsY: hips.y, shoulderY: sh.y, shoulderX: Math.abs(sh.x), neckAboveSeat: neck.y - seatY, lean: 0, look: 0, bob: 0, bobV: 0, rest: { chest: B.chest.rotation.x } };
  }
  let seatedTpl = null;
  function seatedClone(U) {
    if (seatedTpl === null) seatedTpl = seatDriver(driverSrc.clone(true), U) || false;   // rig ONCE (~0.2 s for this mesh)
    if (!seatedTpl) return null;
    const root = cloneSkinned(seatedTpl.root), B = {};
    root.traverse((o) => { if (o.isBone) B[o.name] = o; if (o.isMesh) { o.material = o.material.clone(); o.material.emissive?.setHex(0); } });   // own material: fx.flash on a shared one stuck it white (the invisible driver)
    return { ...seatedTpl, root, B, lean: 0, look: 0, bob: 0, bobV: 0, hp: 0, hpV: 0, hr: 0, hrV: 0, hy: 0, hyV: 0, wheel: 0 };
  }
  /** R5c per frame: lean into the turn, look where you steer, a bounce on landing, a head wobble when spun out. */
  function driveDriver(R, e, k, dt, now) {
    if (!R) return;
    const B = R.B, steer = e.steer || 0;
    R.lean += (clamp(-steer * 0.22 - (e.drift || 0) * 0.12, -0.35, 0.35) - R.lean) * Math.min(1, dt * 8);
    R.look += (clamp(steer * 0.45 + (e.drift || 0) * 0.25, -0.6, 0.6) - R.look) * Math.min(1, dt * 6);
    if (k.wasAir && !e.air) R.bobV -= 1.6;   // landing
    R.bobV += (-R.bob * 60 - R.bobV * 9) * dt; R.bob += R.bobV * dt;
    B.chest.rotation.set(R.rest.chest + (e.boost ? -0.12 : 0) * R.f + R.bob * 0.4, 0, R.lean);
    // the big head is heavy: a soft spring (secondary motion) driven by the kart — it nods back on acceleration, forward
    // on braking, sways out in corners, bounces on landings and bumps, and jiggles with the road at speed
    const sp = Math.abs(e.speed || 0), acc = clamp((k.accel || 0) * 0.012, -0.5, 0.5), lat = clamp(steer * sp * 0.012, -0.45, 0.45);
    const rough = (e.surf ? 0.05 : 0.018) * Math.min(1, sp / 20);
    const tp = -acc + rough * Math.sin(now * 23 + k.x) + R.bob * 0.8, tr = lat + rough * Math.sin(now * 19 + k.z);
    if (k.wasAir && !e.air) { R.hpV += 5; R.hyV -= 1.2; }
    R.hpV += ((tp - R.hp) * 70 - R.hpV * 5) * dt; R.hp += R.hpV * dt;   // stiffness 70, low damping → wobble
    R.hrV += ((tr - R.hr) * 60 - R.hrV * 5) * dt; R.hr += R.hrV * dt;
    R.hyV += ((-R.hy) * 90 - R.hyV * 6) * dt; R.hy += R.hyV * dt;
    // the whole big head hangs on the neck bone (bigHeadRig): look + lean + the spring, squash on landings
    B.neck.rotation.set(R.hp, R.look, R.hr - R.lean * 0.5 + (e.spin ? Math.sin(now * 18) * 0.35 : 0)); B.neck.scale.set(R.headScale ?? 2, (R.headScale ?? 2) * (1 + R.hy * 0.25), R.headScale ?? 2);
    // hands on the wheel: the wheel turns with the steering (±70°), two-bone IK per arm
    R.wheel += (steer * 1.2 - R.wheel) * Math.min(1, dt * 10);
    if (R.wheelC) { solveArm(R, "L", R.wheel); solveArm(R, "R", R.wheel); }
  }
  const _S = new THREE.Vector3(), _E = new THREE.Vector3(), _T = new THREE.Vector3(), _F = new THREE.Vector3(), _H = new THREE.Vector3(), _P = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion(), _qp = new THREE.Quaternion();
  function solveArm(R, side, ang) {
    const B = R.B, up = B["shoulder" + side], fo = B["forearm" + side], ha = B["hand" + side];
    if (!up || !fo || !ha) return;
    R.root.updateMatrixWorld(true);
    const sx = side === "L" ? -1 : 1, a = ang * -1;   // grip at 9 and 3 o'clock, rotated with the wheel
    _T.set(R.wheelC.x + sx * R.wheelR * Math.cos(a), R.wheelC.y + sx * R.wheelR * Math.sin(a), R.wheelC.z);
    R.root.localToWorld(_T);
    up.getWorldPosition(_S); fo.getWorldPosition(_F); ha.getWorldPosition(_H);
    const L1 = _S.distanceTo(_F), L2 = _F.distanceTo(_H); if (L1 < 1e-5 || L2 < 1e-5) return;
    _d.subVectors(_T, _S); let dist = _d.length(); dist = Math.min(Math.max(dist, Math.abs(L1 - L2) + 1e-4), L1 + L2 - 1e-4); _d.normalize();
    const along = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, L1 * L1 - along * along));
    _P.set(sx * 0.6, -1, -0.3 * R.f).transformDirection(R.root.matrixWorld); _P.addScaledVector(_d, -_P.dot(_d)).normalize();   // elbows down and out
    _E.copy(_S).addScaledVector(_d, along).addScaledVector(_P, h);
    // upper arm: rest direction (to the forearm joint) → S→E, expressed in the parent's frame
    up.parent.getWorldQuaternion(_qp).invert();
    _q.setFromUnitVectors(fo.position.clone().normalize(), _E.clone().sub(_S).normalize().applyQuaternion(_qp)); up.quaternion.copy(_q); up.updateMatrixWorld(true);
    fo.parent.getWorldQuaternion(_qp).invert();
    _q.setFromUnitVectors(ha.position.clone().normalize(), _H.copy(_T).sub(_E).normalize().applyQuaternion(_qp)); fo.quaternion.copy(_q);
  }

  function seatOf(key, model) {
    if (seatCache.has(key)) return seatCache.get(key);
    model.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(model), W = bb.max.x - bb.min.x, Lz = bb.max.z - bb.min.z, hits = [];
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 10; j++) {
      const x = bb.min.x + W * (0.32 + 0.36 * (i / 8)), z = bb.min.z + Lz * (0.25 + 0.4 * (j / 10));   // middle of the kart, a bit behind the centre
      _ray.set(_o.set(x, bb.max.y + 1, z), _down); const h = _ray.intersectObject(model, true)[0];
      if (h) hits.push(h.point.clone());
    }
    let seat = new THREE.Vector3(0, bb.min.y + (bb.max.y - bb.min.y) * 0.35, bb.min.z + Lz * 0.42), rimY = bb.min.y + (bb.max.y - bb.min.y) * 0.7, pitW = W * 0.35;
    const mark = model.getObjectByName("__seat");
    if (mark) { seat = mark.getWorldPosition(new THREE.Vector3()); rimY = seat.y + (bb.max.y - bb.min.y) * 0.2; pitW = W * 0.45; }   // R5i: a seat set by a person (Asset Lab) beats the search
    else if (hits.length) {
      const ys = hits.map((p) => p.y).sort((a, b) => a - b), lo = ys[0], pit = hits.filter((p) => p.y < lo + 0.07);
      seat = pit.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / pit.length); seat.x = 0;
      rimY = Math.max(seat.y + 0.15, ys[Math.floor(ys.length * 0.8)]);   // the cockpit edge / steering-wheel height ≈ 80th percentile of the tops around the seat
      pitW = Math.max(0.3, Math.max(...pit.map((p) => p.x)) - Math.min(...pit.map((p) => p.x)));
    }
    const top = new THREE.Vector3(0, rimY, 0); model.worldToLocal(top); model.worldToLocal(seat);   // the kart body may be scaled (class size): keep it in the model's own frame
    const lo3 = new THREE.Vector3(0, bb.min.y, 0), hi3 = new THREE.Vector3(0, bb.max.y, 0); model.worldToLocal(lo3); model.worldToLocal(hi3);
    const ws = model.getWorldScale(new THREE.Vector3()).x;
    const out = { seat, rim: top.y, pitW: pitW / ws, minY: lo3.y, hk: hi3.y - lo3.y, wk: W / ws };
    seatCache.set(key, out); return out;
  }
  ROSTER.forEach((r, i) => {
    if (i === 0 || !r.prop) return;
    // a part-split copy (manifest.json + <prop>.parts.glb, R3-C5) lets the wheels spin; else the single mesh
    (async () => {
      const dir = `../assets/props/${r.prop}`, man = await fetchJsonIfExists(`${dir}/manifest.json`).catch(() => null);
      const gltf = await loadGLB(man?.file ? `${dir}/${man.file}` : `${dir}/${r.prop}.glb`);
      const src = gltf.scene; styleObject(src, glbStyle, { outline: false }); polishModel(src); src.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(src), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
      const s = Math.min(2.1 / Math.max(size.x, size.z, 1e-3), 1.5 / Math.max(size.y, 1e-3));
      src.scale.setScalar(s); src.position.set(-c.x * s, -box.min.y * s, -c.z * s);
      const yaw0 = r.yaw ?? man?.yaw ?? 0;   // 11/11: ROSTER.yaw beats the nose the pipeline found (manifest.yaw)
      const g = new THREE.Group(); const inner = new THREE.Group(); inner.rotation.y = yaw0; inner.add(src); g.add(inner);
      const parts = {}; src.traverse((o) => { if (/^part_\d+$/.test(o.name)) parts[o.name] = o; });
      const rv = { root: g, parts, manifest: man, yaw: yaw0 };
      rv.wheels = man ? findWheels(rv, Math.abs(Math.sin(rv.yaw)) > 0.5) : [];
      addOutlines(g, 0.012);
      rivals[i] = rv; rebuildAll();
    })().catch((e) => console.warn(`rival kart ${r.prop} could not be loaded`, e));
  });
  // ---- Wish Cup: garage karts (GDD v1.3) — card + model from ../garage/<kid>/ (playground-server garage) ----
  const cards = new Map();   // kid → { card, model, tries }
  function cardOf(kid) {
    if (!kid) return null;
    let c = cards.get(kid);
    if (!c) { c = { card: null, model: null, tries: 0, loading: false }; cards.set(kid, c); fetchCard(kid, c); }
    return c.card;
  }
  async function fetchCard(kid, c) {
    try {
      const r = await fetch(`../garage/${kid}/card.json`, { cache: "no-store" });
      if (!r.ok) throw new Error(String(r.status));
      c.card = await r.json();
      if (c.card.model?.status === "ready") loadCardModel(kid, c);
      loadItemModel(kid, c);
      if (TRACK.def.wish?.kid === kid) placeWishProps(trackRoot);
      if (c.card.model?.concept && !c.img) { c.img = new Image(); c.img.src = `../garage/${kid}/concept.png`; }   // for the share card
      else if (c.card.status === "working" || c.card.model?.status === "working" || c.card.model?.status === "pending") setTimeout(() => fetchCard(kid, c), 8000);   // still painting
      pickKey = ""; wishKey = "";
    } catch { if (++c.tries < 5) setTimeout(() => fetchCard(kid, c), 2500); }
  }
  /** Garage karts face any way (Meshy): long axis → z, and the nose is the lower end (the seat / engine stand taller). */
  function orientKart(src) {
    src.updateMatrixWorld(true);
    const v = new THREE.Vector3(), xs = [], ys = [], zs = [];
    src.traverse((o) => { if (!o.isMesh) return; const pa = o.geometry.attributes.position, step = Math.max(1, Math.floor(pa.count / 1500)); for (let i = 0; i < pa.count; i += step) { v.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld); xs.push(v.x); ys.push(v.y); zs.push(v.z); } });
    if (!xs.length) return 0;
    const span = (a) => [Math.min(...a), Math.max(...a)], [x0, x1] = span(xs), [z0, z1] = span(zs), [y0, y1] = span(ys);
    const alongX = x1 - x0 > (z1 - z0) * 1.08, A = alongX ? xs : zs, mid = alongX ? (x0 + x1) / 2 : (z0 + z1) / 2;
    const top = (sign) => { const h = ys.filter((_, i) => (A[i] - mid) * sign > 0).sort((a, b) => a - b); return h.length ? h[Math.floor(h.length * 0.92)] : y0; };
    const posTaller = top(1) > top(-1) + 0.02 * (y1 - y0);
    return alongX ? (posTaller ? Math.PI / 2 : -Math.PI / 2) : posTaller ? Math.PI : 0;
  }
  /** Garage bolt-on parts (J): small Meshy objects on the roof / rear / front of the normalised kart (nose = +z). */
  function attachParts(kid, c, g, h) {
    for (const part of (c.card?.parts || []).slice(0, 3)) {
      loadGLB(`../garage/${kid}/${part.file}`).then((gltf) => {
        const src = gltf.scene; styleObject(src, glbStyle, { outline: false }); polishModel(src);
        const box = new THREE.Box3().setFromObject(src), size = box.getSize(new THREE.Vector3()), ctr = box.getCenter(new THREE.Vector3());
        const sc = 0.65 / Math.max(size.x, size.y, size.z, 1e-3), holder = new THREE.Group();
        src.scale.setScalar(sc); src.position.set(-ctr.x * sc, -box.min.y * sc, -ctr.z * sc); holder.add(src);
        if (part.slot === "rear") holder.position.set(0, h * 0.7, -1.0); else if (part.slot === "front") holder.position.set(0, h * 0.25, 1.05); else holder.position.set(0, h * 0.92, -0.15);
        holder.traverse((o) => { if (o.isMesh) o.castShadow = true; });
        g.add(holder);
      }).catch((e) => console.warn(`garage part ${part.file} could not be loaded`, e));
    }
  }
  function loadCardModel(kid, c) {
    if (c.loading || c.model) return;
    c.loading = true;
    loadGLB(`../garage/${kid}/kart.glb${c.card?.ver ? `?v=${c.card.ver}` : ""}`).then((gltf) => {
      const src = gltf.scene; styleObject(src, glbStyle, { outline: false }); polishModel(src);
      // R5i a seat picked in the Asset Lab (GLB scene coordinates) rides along as a marker; seatOf() uses it
      const st = c.card?.model?.seat; if (Array.isArray(st) && st.length === 3 && st.every(Number.isFinite)) { const mk = new THREE.Object3D(); mk.name = "__seat"; mk.position.fromArray(st); src.add(mk); }
      // a yaw set by a person (Asset Lab "车头方向": radians that turn the model's nose to +z) beats the guess
      const set = Number(c.card?.model?.yaw), yaw = c.card?.model?.yaw != null && Number.isFinite(set) ? set : orientKart(src), inner = new THREE.Group(); inner.add(src); inner.rotation.y = yaw; inner.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(inner), size = box.getSize(new THREE.Vector3()), ctr = box.getCenter(new THREE.Vector3());
      const sc = Math.min(2.2 / Math.max(size.z, 1e-3), 1.5 / Math.max(size.x, 1e-3), 1.55 / Math.max(size.y, 1e-3));
      const g = new THREE.Group(); inner.scale.setScalar(sc); inner.position.set(-ctr.x * sc, -box.min.y * sc, -ctr.z * sc); g.add(inner);
      g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      addOutlines(g, 0.012);
      attachParts(kid, c, g, size.y * sc);
      c.model = g; pickKey = "";
      if (lastEnts[myId]?.ck === kid && !c.revealed) {   // kart reveal: your wish kart rolls onto the stage
        c.revealed = true; const p = posOf(myId);
        if (p) { fx.ring([p[0], p[1] - 0.4, p[2]], { radius: 4, color: 0xffe34d, ms: 700 }); fx.sparkle?.(p, { color: 0xffe34d, count: 30, speed: 5 }); }
        ui.banner(t("reveal"), { sub: c.card?.kart?.name?.[lang] || c.card?.kart?.name?.en || "", kind: "gold", ms: 2600 }); sfx("ui_confirm", { volume: 0.7 });
      }
    }).catch((e) => console.warn(`garage kart ${kid} could not be loaded`, e)).finally(() => { c.loading = false; });
  }
  const cardItem = (ck, kind) => { const it = ck ? cards.get(ck)?.card?.item : null; return it && it.base === kind ? it : null; };
  /** A wish track's own props (garage card track.spec.props: one landmark, one roadside thing, Meshy). Placed when the
   *  track is built, or as soon as they finish if the race already started. */
  const wishPlaced = new WeakMap();
  /** Asset Lab preview (?labprop=<run id>&labwhere=roadside|landmark&labh=<m>): a lab model placed on the real track,
   *  in the game's light, outline and scale, so the artist judges it in context. */
  function placeLabProp(root = trackRoot) {
    const q = new URLSearchParams(location.search), id = q.get("labprop"), place = root?.userData.placeProp;
    if (!id || !/^lr_[a-z0-9]+$/.test(id) || !place) return;
    const where = q.get("labwhere") === "landmark" ? "landmark" : "roadside", sl = propSlots();
    const list = where === "landmark" ? sl.landmarks : sl.roadside.filter((_, i) => i % 3 === 0);
    place(`../../../lab-files/${id}/game.glb`, list, { height: Math.max(0.3, Math.min(40, Number(q.get("labh")) || (where === "landmark" ? 12 : 3))) });
  }
  function placeWishProps(root = trackRoot) {
    const W = TRACK.def.wish, place = root?.userData.placeProp;
    if (!W?.kid || !place) return;
    const props = (cards.get(W.kid)?.card?.track?.spec?.props || []).filter((q) => q.file);
    let done = wishPlaced.get(root); if (!done) wishPlaced.set(root, (done = new Set()));
    const sl = propSlots(), own = W.scenery === "own";
    for (const q of props) {
      if (done.has(q.name)) continue;
      done.add(q.name);
      const list = q.where === "landmark" ? (own ? sl.landmarks : sl.landmarks.filter((_, i) => i % 2 === 1)) : sl.roadside.filter((_, i) => i % (own ? 2 : 5) === (own ? 0 : 2));
      place(`../garage/${W.kid}/${q.file}`, list, { height: q.size || (q.where === "landmark" ? 12 : 3) });
    }
  }
  /** A garage item's own 3D model (card.item.model), drawn instead of the shot / trap it stands for. */
  function loadItemModel(kid, c) {
    if (c.itemGeo || c.itemLoading || !c.card.item?.model) return;
    c.itemLoading = true;
    loadGLB(`../garage/${kid}/${c.card.item.model}`).then((gltf) => {
      const src = gltf.scene; polishModel(src); src.updateMatrixWorld(true);
      const geos = []; let material = null;
      src.traverse((o) => { if (!o.isMesh) return; let g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld); for (const a of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(a)) g.deleteAttribute(a); if (g.index) g = g.toNonIndexed(); geos.push(g); material = material || o.material; });
      const geometry = mergeGeometries(geos, false); geometry.computeBoundingBox();
      const b = geometry.boundingBox, size = b.getSize(new THREE.Vector3()), ctr = b.getCenter(new THREE.Vector3()), k = 1.4 / Math.max(size.x, size.y, size.z, 1e-3);
      geometry.translate(-ctr.x, -ctr.y, -ctr.z); geometry.scale(k, k, k);
      c.itemGeo = { geometry, material };
    }).catch((e) => console.warn(`garage item ${kid}`, e)).finally(() => { c.itemLoading = false; });
  }
  const _up = new THREE.Vector3(0, 1, 0);
  const itemPools = new Map();   // kid → InstancedMesh of that garage item's model (≤ 12 in flight)
  function itemPool(owner, kind) {
    const ck = lastEnts[owner]?.ck, c = ck && cardItem(ck, kind) ? cards.get(ck) : null;
    if (!c?.itemGeo) return null;
    let im = itemPools.get(ck);
    if (!im) { im = new THREE.InstancedMesh(c.itemGeo.geometry, c.itemGeo.material, 12); im.count = 0; im.frustumCulled = false; im.castShadow = true; scene.add(im); itemPools.set(ck, im); }
    return im.count < 12 ? im : null;
  }
  const kartName = (e) => { const K = e.ck ? cards.get(e.ck)?.card?.kart : null; return K ? (K.name[lang] || K.name.en) : ""; };
  // wish tracks: the card ids in race.wk are registered at race.wb + j, exactly like the server did
  let wishKey = "";
  function syncWishes(r) {
    const wk = r.wk || [], key = wk.join(",");
    if (key === wishKey) return;
    let ready = true;
    wk.forEach((kid, j) => {
      const card = cardOf(kid), idx = (r.wb ?? TRACK_COUNT) + j;
      if (!card?.track?.spec) { ready = false; return; }
      if (TRACKS[idx]?.wish?.kid !== kid) { try { setTrack(idx, wishDef(card.track.spec)); } catch (err) { console.warn("wish track", kid, err); } }
    });
    if (ready) wishKey = key;
  }
  const wishReady = (r, trk) => { const kid = (r.wk || [])[trk - (r.wb ?? TRACK_COUNT)]; return !!kid && TRACKS[trk]?.wish?.kid === kid; };
  function buildKartGeometry() {
    const colored = [], dark = [];
    const paint = (g, shade) => { const n = g.attributes.position.count, c = new Float32Array(n * 3).fill(shade); g.setAttribute("color", new THREE.BufferAttribute(c, 3)); };
    const box = (list, w, h, d, x, y, z, shade) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); paint(g, shade); list.push(g); };
    box(colored, 1.1, 0.26, 1.9, 0, 0.33, 0, 1); box(colored, 0.72, 0.18, 0.55, 0, 0.42, 0.78, 1); box(colored, 1.3, 0.07, 0.36, 0, 0.86, -0.92, 1);
    box(colored, 0.2, 0.22, 0.8, 0.62, 0.34, -0.1, 1); box(colored, 0.2, 0.22, 0.8, -0.62, 0.34, -0.1, 1); box(colored, 0.5, 0.42, 0.36, 0, 0.72, -0.18, 1);
    box(dark, 1.2, 0.12, 0.16, 0, 0.26, 1.0, 0.12); box(dark, 0.62, 0.5, 0.42, 0, 0.56, -0.5, 0.14); box(dark, 0.08, 0.08, 0.5, 0.5, 0.75, -0.92, 0.14);
    box(dark, 0.08, 0.08, 0.5, -0.5, 0.75, -0.92, 0.14); box(dark, 0.42, 0.05, 0.12, 0, 0.66, 0.35, 0.2); box(dark, 0.16, 0.16, 0.5, 0.42, 0.5, -1.0, 0.3);
    const helmet = new THREE.SphereGeometry(0.21, 10, 8); helmet.translate(0, 1.08, -0.18); paint(helmet, 0.95); dark.push(helmet);
    const visor = new THREE.BoxGeometry(0.3, 0.1, 0.12); visor.translate(0, 1.07, 0.02); paint(visor, 0.1); dark.push(visor);
    const strip = (g) => { g.deleteAttribute("uv"); return g; };
    return { colored: mergeGeometries(colored.map(strip)), dark: mergeGeometries(dark.map((g) => (g.attributes.uv ? strip(g) : g))) };
  }
  function buildWheelGeometry() {
    const tire = new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.26, 12); tire.rotateZ(Math.PI / 2);
    const rim = new THREE.CylinderGeometry(WHEEL_R * 0.55, WHEEL_R * 0.55, 0.28, 6); rim.rotateZ(Math.PI / 2);
    const paint = (g, shade) => { const n = g.attributes.position.count; g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 3).fill(shade), 3)); };
    paint(tire, 0.13); paint(rim, 0.7);
    return mergeGeometries([tire, rim]);
  }
  /** Wheels among the split parts: low, round pieces. side = the model lies along ±X, so an axle runs along Z. */
  /** 11/05: a "wheel" part that is a wheel fused with a rod / axle (the loco's front-left wheel + coupling rod): cut the
   *  tyre out by geometry — the triangles within the tyre radius around the matching wheel's centre on the same axle (a
   *  clean round wheel of the same size) become their own spinning part; the rod stays on the body. */
  function cutWheel(h, p, obj, parts) {
    const W = new THREE.Box3(), pc = new THREE.Vector3(), ps = new THREE.Vector3(), oc = new THREE.Box3().setFromObject(obj);
    let mate = null;
    for (const q of parts) {
      if (q === p || !h.parts[q.name] || !/near the bottom/.test((q.hints || []).join(" "))) continue;
      W.setFromObject(h.parts[q.name]); W.getSize(ps); W.getCenter(pc);
      const dims = [ps.x, ps.y, ps.z].sort((u, v) => u - v);
      if (Math.abs(dims[1] - dims[2]) > 0.12 * dims[2]) continue;   // the mate must itself be round
      if (Math.abs(ps.y - (oc.max.y - oc.min.y)) > 0.12 * ps.y) continue;   // same tyre size
      const ax = ps.x < ps.z ? "x" : "z", along = ax === "x" ? "z" : "x";   // axle axis = its thinnest horizontal side
      if (pc[along] < oc.min[along] || pc[along] > oc.max[along]) continue;   // on the same axle (its centre lies within our span)
      mate = { c: pc.clone(), r: ps.y / 2, ax, along }; break;
    }
    if (!mate) return null;
    const cy = (oc.min.y + oc.max.y) / 2, r2 = (mate.r * 1.06) ** 2, wv = new THREE.Vector3(), meshes = [];
    obj.traverse((o) => { if (o.isMesh && !o.userData.outline) meshes.push(o); });
    const wheelObj = new THREE.Group(); wheelObj.name = "part_" + (900 + +p.name.replace(/\D/g, ""));   // part_<n> so instantiate() finds it
    obj.parent.add(wheelObj); wheelObj.position.copy(obj.position); wheelObj.quaternion.copy(obj.quaternion); wheelObj.scale.copy(obj.scale);
    let n = 0;
    for (const m of meshes) {
      const g = m.geometry, pos = g.attributes.position, idx = g.index ? g.index.array : [...Array(pos.count).keys()], keep = [], take = [];
      for (let t = 0; t < idx.length; t += 3) {
        let sa = 0, sy = 0;
        for (let k = 0; k < 3; k++) { wv.fromBufferAttribute(pos, idx[t + k]).applyMatrix4(m.matrixWorld); sa += wv[mate.along]; sy += wv.y; }
        const d2 = (sa / 3 - mate.c[mate.along]) ** 2 + (sy / 3 - cy) ** 2;
        (d2 < r2 ? take : keep).push(idx[t], idx[t + 1], idx[t + 2]);
      }
      if (!take.length) continue;
      const g2 = g.clone(); g2.setIndex(take); g.setIndex(keep); n += take.length;
      const m2 = new THREE.Mesh(g2, m.material); m2.name = "tyre";
      if (m !== obj) { const rel = new THREE.Matrix4().copy(obj.matrixWorld).invert().multiply(m.matrixWorld); rel.decompose(m2.position, m2.quaternion, m2.scale); }   // wheelObj already carries obj's own transform
      wheelObj.add(m2);
    }
    if (!n) { wheelObj.removeFromParent(); return null; }
    h.parts[wheelObj.name] = wheelObj;
    const wc = new THREE.Vector3(); wc[mate.along] = mate.c[mate.along]; wc.y = cy; wc[mate.ax] = (oc.min[mate.ax] + oc.max[mate.ax]) / 2;
    obj.parent.worldToLocal(wc);
    return { name: wheelObj.name, center: wc, radius: Math.max(0.08, mate.r) };
  }
  function findWheels(h, side = false) {
    const parts = h.manifest?.parts || [], out = [];
    const box = new THREE.Box3(), center = new THREE.Vector3(), size = new THREE.Vector3();
    h.root.updateMatrixWorld(true);
    for (const p of parts) {
      const obj = h.parts[p.name], hints = (p.hints || []).join(" ");
      if (!obj || !/near the bottom/.test(hints)) continue;
      const [a, b, axle] = side ? [p.size[0], p.size[1], p.size[2]] : [p.size[1], p.size[2], p.size[0]];
      // only a CLEAN wheel spins: a piece much wider than a tyre is a wheel fused with its axle / strut / mudguard
      // (connected in the mesh), and spinning it turns the axle too — those stay still
      const round = Math.abs(a - b) < 0.12 * Math.max(a, b) && axle < Math.max(a, b) * 0.8;   // 11/05: 0.3 let the loco's wheel + coupling rod through (the rod spun with it)
      if (!round) { const cut = cutWheel(h, p, obj, parts); if (cut) out.push(cut); continue; }
      box.setFromObject(obj); box.getCenter(center); box.getSize(size); obj.parent.worldToLocal(center);
      out.push({ name: p.name, center: center.clone(), radius: Math.max(0.08, size.y / 2) });
      if (out.length >= 8) break;   // 4 wheels, some split into tyre + rim
    }
    return out;
  }
  function mergeHeroParts(h, keep) {
    const src = h.root.children[0]; src.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(src.matrixWorld).invert(), byMat = new Map(), remove = [];
    for (const name in h.parts) {
      if (keep.has(name)) continue;
      h.parts[name].traverse((o) => {
        if (!o.isMesh || o.userData.outline) return;
        const m = Array.isArray(o.material) ? o.material[0] : o.material;
        let g = o.geometry.clone(); g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
        for (const a of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(a)) g.deleteAttribute(a);
        if (!g.attributes.normal) g.computeVertexNormals();
        if (g.index) g = g.toNonIndexed();
        g.clearGroups();
        const key = `${m.type}|${m.map?.uuid || ""}|${m.color ? m.color.getHex() : ""}|${m.transparent ? m.opacity : 1}|${m.side}`;
        (byMat.get(key) || byMat.set(key, { m, geos: [] }).get(key)).geos.push(g);
      });
      remove.push(h.parts[name]);
    }
    if (!byMat.size) return;
    const meshes = [];
    for (const { m, geos } of byMat.values()) {
      if (!geos.every((g) => !!g.attributes.uv)) for (const g of geos) g.deleteAttribute("uv");
      const merged = mergeGeometries(geos, false);
      if (!merged) { console.warn("hero parts could not be merged; keeping separate parts"); return; }
      const mesh = new THREE.Mesh(merged, m); mesh.name = "hero_body"; mesh.castShadow = true; mesh.receiveShadow = true; meshes.push(mesh);
    }
    for (const part of remove) { part.parent?.remove(part); delete h.parts[part.name]; }
    for (const mesh of meshes) src.add(mesh);
    h.bodyMeshes = meshes;
  }
  // ---- compact snapshot → readable kart state (server/game.js entity(); flags F.*) ----
  const ITEM_KIND = [null, "boost", "shot", "trap", "shield", "rush", "tri", "duo", "homing", "bomb", "mega", "ink", "ghost", "zap"];
  const decodedStates = new WeakMap();
  function ents(state) {
    if (!state || !state.entities) return {};
    let out = decodedStates.get(state);
    if (out) return out;
    out = {};
    for (const id in state.entities) {
      const e = state.entities[id], f = e.f | 0;
      out[id] = {
        name: e.n, drv: e.d | 0, isBot: !!e.isBot, x: e.x, y: e.y ?? 0, z: e.z, yaw: e.yaw, vx: e.vx ?? 0, vz: e.vz ?? 0, speed: e.sp ?? 0, steer: e.st ?? 0,
        drift: f & 1 ? 1 : f & 2 ? -1 : 0, boost: !!(f & 4), air: !!(f & 8), fin: !!(f & 16), roll: !!(f & 32), sh: !!(f & 64), spin: !!(f & 128), sc: !!(f & 256),
        rush: !!(f & 512), trick: !!(f & 1024), slip: !!(f & 2048), draft: !!(f & 4096), away: !!(f & 8192), rail: !!(f & 16384), wet: !!(f & 32768), mega: !!(f & 65536), ink: !!(f & 131072), ghost: !!(f & 262144), small: !!(f & 524288),
        dt: e.dt | 0, dc: e.dc ?? 0, surf: e.sf | 0, item: ITEM_KIND[e.it | 0] || null, dr: e.dr ?? 0, rank: e.rk | 0, lap: e.lap | 0, cp: e.cp | 0,
        lapStart: e.ls ?? 0, lastLap: e.ll ?? null, bestLap: e.bl ?? null, pts: e.pt | 0, ck: e.ck || null,
      };
    }
    decodedStates.set(state, out);
    return out;
  }
  const colorOf = (drv, ck) => (ck && cards.get(ck)?.card?.kart?.color) ?? driver(drv).color ?? 0xffffff;

  /** Each found wheel part goes on a pivot at its centre so it can spin (and the front ones steer). yaw: how the
   *  model is turned to face +z — a model along ±X (yaw ±π/2) has its axles along local Z. */
  function addWheelPivots(inst, found, yaw, wheels) {
    const facing = Math.cos(yaw) >= 0 ? 1 : -1, side = Math.abs(Math.sin(yaw)) > 0.5, fwd = side ? -Math.sign(Math.sin(yaw)) : 0;   // fwd: local X of the nose
    for (const w of found || []) {
      const part = inst.parts[w.name]; if (!part) continue;
      const pivot = new THREE.Group(); pivot.position.copy(w.center); part.parent.add(pivot); pivot.add(part); part.position.sub(w.center);
      part.traverse((o) => { if (o.isMesh) o.castShadow = false; });
      wheels.push({ pivot, radius: w.radius, steerable: side ? w.center.x * fwd > 0 : w.center.z * facing > 0, sign: side ? 1 : facing, axisZ: side ? -fwd : 0 });
    }
  }
  function makeKart(e, id = e.id) {
    const cc = e.ck ? cards.get(e.ck) : null, custom = cc?.model || null;
    const d = driver(e.drv), color = cc?.card?.kart?.color ?? d.color ?? 0xffffff;
    const root = new THREE.Group(), body = new THREE.Group(), model = new THREE.Group();
    root.add(body); body.add(model); root.userData.isKart = true;
    // R5: exaggerated kart sizes per class (shared/tuning.js KART_CLASSES[class].size — also the collision radius)
    const size = custom ? 1 : KART_CLASSES[ROSTER[d.kart]?.class]?.size ?? 1;
    body.scale.setScalar(size);
    const wheels = []; let driverRig = null;
    const rival = !e.ck && d.kart > 0 ? rivals[d.kart] : null;   // rival kart prop (ROSTER[kart].prop); else the hero model in the driver's paint
    if (custom) {   // a garage kart (Wish Cup): painted by Meshy already
      const g = custom.clone(true);
      g.traverse((o) => { if (o.isMesh && !o.userData.outline) o.material = o.material.clone(); });
      model.add(g);
    } else if (rival) {
      const inst = instantiate(rival);
      tintMaterials(inst.root, color, 0.18); model.add(inst.root);
      addWheelPivots(inst, rival.wheels, rival.yaw, wheels);
    } else if (hero) {
      const inst = instantiate(hero);
      inst.root.rotation.y = hero.yaw ?? HERO_YAW_OFFSET;
      tintMaterials(inst.root, color, 0.3);
      model.add(inst.root);
      addWheelPivots(inst, hero.wheels, hero.yaw ?? HERO_YAW_OFFSET, wheels);
    } else {
      const colored = new THREE.Mesh(kartGeo.colored, stylized || pbr ? polish.paint(color, paintExtra) : mat(color, paintExtra)); colored.castShadow = true; model.add(colored);
      const dark = new THREE.Mesh(kartGeo.dark, darkMat); dark.castShadow = true; model.add(dark);
      for (const [x, z] of [[0.62, 0.6], [-0.62, 0.6], [0.62, -0.62], [-0.62, -0.62]]) {
        const pivot = new THREE.Group(); pivot.position.set(x, WHEEL_R, z);
        const m = new THREE.Mesh(wheelGeo, wheelMat); pivot.add(m); model.add(pivot);   // no shadow: the body shadow covers it (draw calls)
        wheels.push({ pivot, radius: WHEEL_R, steerable: z > 0, sign: 1 });
      }
      addOutlines(colored, 0.018); addOutlines(dark, 0.018);
    }
    if (driverSrc && !custom && (rival || hero)) {   // R5: the character in the seat
      // sized to THIS kart: the neck sits just above the cockpit rim, so the big head clears the steering wheel;
      // never so small that the head is narrower than half the cockpit
      const S = seatOf(rival ? `r${d.kart}` : "hero", model), U = driverSrc.userData;
      const seated = U.rig ? seatedClone(U) : null;   // R5c: engine auto-rig (once) → seated pose, cloned per kart
      if (seated) {
        // R5d: the driver is sized FROM THE KART (body ≈ 0.7 × kart width tall) and the big head (neck → sprout tip) ≈ 0.3 × kart width,
        // then lifted so the head's lower half clears the kart's top — a vinyl-toy bobblehead that always reads from the chase cam
        const sc = clamp(0.7 * S.wk, 0.6, 3.2);
        seated.root.scale.setScalar(sc); seated.root.position.set(S.seat.x, S.seat.y - seated.seatY * sc, S.seat.z - seated.hipZ * sc);
        model.updateMatrixWorld(true);
        // what the chase camera has to look over: the highest part of the kart from the seat BACKWARDS (a steering wheel,
        // a horn or a roll bar in front does not count), the visible body only (not the hidden shield / mega ring)
        const invM = new THREE.Matrix4().copy(model.matrixWorld).invert(), bodyMeshes = [];
        model.traverseVisible((o) => { if (o.isMesh && !o.isSkinnedMesh) bodyMeshes.push(o); });
        const kartBox = new THREE.Box3(); for (const o of bodyMeshes) kartBox.expandByObject(o, true); kartBox.applyMatrix4(invM);
        { let top = S.seat.y; const sw = model.localToWorld(S.seat.clone()), wb = new THREE.Box3(); for (const o of bodyMeshes) wb.expandByObject(o, true);
          const fw = new THREE.Vector3(0, 0, 1).transformDirection(model.matrixWorld), rt = new THREE.Vector3(1, 0, 0).transformDirection(model.matrixWorld), Lw = wb.getSize(new THREE.Vector3()), Ww = Math.max(Lw.x, Lw.z);
          for (let i = -4; i <= 4; i++) for (let j = 0; j <= 8; j++) { _o.copy(sw).addScaledVector(rt, (i / 4) * 0.45 * Ww * 0.6).addScaledVector(fw, -(j / 8) * Ww); _o.y = wb.max.y + 1; _ray.set(_o, _down);
            const h = _ray.intersectObjects(bodyMeshes, false)[0]; if (h) top = Math.max(top, h.point.clone().applyMatrix4(invM).y); }
          kartBox.max.y = top; }
        model.add(seated.root);
        // measure the REAL skinned head in the kart's frame (neck → top of hair/sprout), size it, then lift it clear of the body
        const inv = new THREE.Matrix4(), _n = new THREE.Vector3();
        const meas = () => { model.updateMatrixWorld(true); inv.copy(model.matrixWorld).invert(); seated.root.traverse((o) => o.isSkinnedMesh && o.skeleton.update());   // bone matrices are only refreshed at render time
          const b = new THREE.Box3().setFromObject(seated.root, true).applyMatrix4(inv), n = seated.B.neck.getWorldPosition(_n).applyMatrix4(inv);
          return { top: b.max.y, neck: n.y, h: Math.max(0.02, b.max.y - n.y) }; };
        let hs = seated.B.neck.scale.x;
        {
          for (let it = 0; it < 2; it++) { const m = meas(); hs = clamp(hs * (0.6 * S.wk) / m.h, 1.3, 6); seated.B.neck.scale.setScalar(hs); }
          const m = meas(), kTop = kartBox.max.y;
          const rimTop = Math.max(S.rim, S.seat.y + 0.05), adj = ROSTER[d.kart]?.seatAdj || {};
          seated.root.position.y += Math.max(0, Math.min(kTop, rimTop + 0.12 * S.hk) - 0.3 * m.h - m.neck) + (adj.dy || 0) * S.hk;   // 11/10: the neck sits just above the cockpit rim — tall speakers / funnels behind the seat no longer lift the driver into the air
          if (adj.dz) seated.root.position.z += adj.dz * S.hk;
          if (adj.lift) seated.root.position.y += adj.lift; if (adj.back) seated.root.position.z -= adj.back;   // kart-frame metres
        }
        seated.headScale = hs;
        // steering wheel: in front of the chest, a little below the shoulders (driver-unit frame) — the hands are put on
        // it every frame by two-bone IK and turn with the steering
        seated.wheelC = new THREE.Vector3(0, seated.hipsY + (seated.shoulderY - seated.hipsY) * 0.45, seated.hipZ + 0.3 * seated.f);
        seated.wheelR = Math.min(0.13, seated.shoulderX * 0.9);
        { const wa = ROSTER[d.kart]?.seatAdj?.wheel;   // 11/10: karts with a modelled steering wheel — the hands go on IT (kart-frame metres)
          if (wa) { model.updateMatrixWorld(true); const v = model.localToWorld(new THREE.Vector3(0, wa.y, wa.z)); seated.root.worldToLocal(v); seated.wheelC.copy(v); seated.wheelR = (wa.r ?? 0.1) / seated.root.scale.x; } }
        driverRig = seated; warmGPU();
      } else {
        const drv = driverSrc.clone(true), nf = U.neckFrac;
        let sc = Math.max(0.35, (S.rim + 0.05 - (S.seat.y - 0.06)) / nf);
        sc = Math.min(Math.max(sc, (S.pitW * 0.5) / Math.max(0.1, U.width)), 1.7);
        drv.scale.setScalar(sc); drv.position.set(S.seat.x, S.seat.y - 0.06, S.seat.z); model.add(drv);
      }
    }
    model.traverse((o) => { if (o.isMesh && !o.userData.outline) o.userData.rg = o.isSkinnedMesh ? "driver" : "kart"; });   // 11/10 d: render panel groups
    const flame = new THREE.Mesh(flameGeo, flameMat); flame.position.set(0, 0.4, -1.3); flame.visible = false; body.add(flame);
    const exhaust = vfx.exhaust(body, size);
    const blob = new THREE.Mesh(blobGeo, blobMat); blob.rotation.x = -Math.PI / 2; blob.scale.setScalar(size); blob.renderOrder = 2; root.add(blob);   // R5 contact shadow (art guide: karts sit on the road)
    // R3 dynamic light: the boost flame lights the road behind your own kart (one light, not on the low tier)
    let boostLight = null;
    if (id != null && id === myId) { boostLight = new THREE.PointLight(0xffa040, 0, 9, 2); boostLight.position.set(0, 0.5, -1.6); body.add(boostLight); }
    const beam = new THREE.Mesh(beamGeo, beamMat); beam.position.set(0, 0.55, 1.0); beam.visible = tod.beams; body.add(beam);   // headlights (night)
    const lamps = new THREE.Mesh(lampGeo, lampMat); lamps.visible = tod.beams; body.add(lamps);
    { const halo = new THREE.Points(lampHaloGeo, lampHaloMat); halo.userData.noOcclude = true; lamps.add(halo); }   // glow around the lamp heads (rides with `lamps`)
    const pool = new THREE.Mesh(poolGeo, poolMat); pool.visible = tod.beams; pool.renderOrder = 3; pool.userData.noOcclude = true; body.add(pool);
    let spot = null;
    if (id != null && id === myId) { spot = new THREE.SpotLight(0xfff0d0, 0, 55, 0.55, 0.6, 1.2); spot.position.set(0, 1.3, 0.6); spot.target.position.set(0, 0, 18); body.add(spot, spot.target); }
    // 11/11: no generic tail-light boxes — at fixed spots they float beside any kart that is not the reference shape (white /
    // red blocks behind the ice-cream truck); a model brings its own lights
    const bubble = new THREE.Mesh(bubbleGeo, bubbleMat); bubble.position.y = 0.6; bubble.visible = false; body.add(bubble);
    const megaRing = new THREE.Mesh(megaRingGeo, megaRingMat); megaRing.position.y = 0.45; megaRing.visible = false; body.add(megaRing);   // R5 mega = the HUD swim ring
    const held = new THREE.Mesh(trapGeo, heldTrapMat); held.scale.setScalar(0.6); held.position.set(0, 0.05, -1.45); held.visible = false; body.add(held);
    scene.add(root);
    return { lamps, pool, spot, megaRing, driverRig, blob, exhaust, size, root, body, model, wheels, flame, boostLight, beam, bubble, held, tag: null, tagText: "", color, name: e.name, drv: e.drv, ck: e.ck || null, mk: !!custom, x: e.x, y: e.y || 0, z: e.z, yaw: e.yaw,
      spin: 0, spinA: 0, roll: 0, pitch: 0, lastSpeed: e.speed || 0, accel: 0, init: false, sparkT: 0, hopT: 0, flipT: 0, wasDrift: false };
  }
  const PLV = new THREE.Vector3(), plateList = []; let rivalSeen = false; const _archRay = new THREE.Raycaster(), _archDir = new THREE.Vector3(); const _pkR = new THREE.Vector3(), _pkC = new THREE.Vector3();
  /** 11/10 f: name plates never overlap — nearest kart keeps its spot, the others are nudged up until clear (same
   *  screen row, overlapping width → one plate height higher); a plate pushed too far is dropped. */
  function declutterPlates(list) {
    const H = 24, out = [];
    for (const p of [...list].sort((a, b) => (b.s || 0) - (a.s || 0))) {
      const w = Math.max(60, (p.name || "").length * 9 + 24);
      let y = p.y, moved = 0;
      while (out.some((q) => Math.abs(q.x - p.x) < (w + q.w) / 2 && Math.abs(q.y - y) < H) && moved < 4) { y -= H; moved++; }
      if (moved >= 4) continue;
      out.push({ ...p, y, w });
    }
    return out;
  }
  function setTag(k, text) {
    if (k.tagText === text) return;
    if (k.tag) { k.root.remove(k.tag); k.tag.material.map?.dispose(); k.tag.material.dispose(); }
    k.tag = makeNameTag(text, { color: hex(k.color) }); k.tag.position.y = HERO_HEIGHT + 0.6; k.root.add(k.tag); k.tagText = text;
  }

  // ---- settings, quality tiers (T26 / T31 / T35) ----
  const cfg = settings || { quality: "auto", assist: false, steer: "auto" };
  const QUALITY = { high: { pr: 1.25, shadows: true, fx: 0.85 }, medium: { pr: 1.0, shadows: true, fx: 0.7 }, low: { pr: 0.75, shadows: false, fx: 0.4 } };
  const autoStart = touch ? "medium" : "high";
  let tier = cfg.quality === "auto" ? autoStart : cfg.quality in QUALITY ? cfg.quality : autoStart;
  let perfAcc = 0, perfN = 0, perfDown = -99;
  function applyQuality(name) {
    tier = name in QUALITY ? name : autoStart;
    const Q = QUALITY[tier], c = app.renderer.domElement;
    app.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Q.pr));
    app.renderer.setSize(c.clientWidth || window.innerWidth, c.clientHeight || window.innerHeight, false);
    sun.castShadow = Q.shadows;
    polish.setQuality(tier);     // post FX + shadow resolution (client/polish.js)
    world?.setQuality?.(tier);   // scenery density (client/world.js)
    if (weather.kind !== "clear") weather.set(weather.kind, tier);
  }
  applyQuality(tier);
  // black-screen fallbacks (engine guard, main.js blackGuard): 1 = safe camera for 4 s, 3 = lowest quality; level 2
  // (post-processing off) and 4 (HTML stand-in + one reload) are the engine's own
  let safeCamT = 0;
  app.onBlack?.((level) => {
    if (level === 1) { safeCamT = 4; introT = 0; camShot = null; camInit = false; camTop = 0; }
    if (level === 3) { applyQuality("low"); safeCamT = 4; }
  });
  const portrait = () => window.innerHeight > window.innerWidth * 1.05;

  // ---- HUD: corners, item slot, dash (speed + drift charge bar), minimap ----
  let myId = null, helpShown = false, hudT = 0, overlayKey = null, boostVig = 0, wrongT = 0, lastDt = -1, raceState = "lobby";
  const css = (el, s) => { el.style.cssText = s; return el; };
  const div = (s, parent = hud.root) => { const d = css(document.createElement("div"), s); parent.appendChild(d); return d; };
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const itemBox = div("position:absolute;left:14px;top:118px;width:92px;height:92px;display:flex;flex-direction:column;align-items:center;justify-content:center;font-weight:800;text-align:center;line-height:1.1");
  itemBox.className = "k-glass k-item";
  // 11/10 g: what the item you just got does — fades in under the item slot, stays ~2.6 s, fades out
  const itemHint = div(`position:absolute;left:14px;top:${touch ? 118 : 218}px;max-width:min(300px,70vw);padding:8px 14px;border-radius:14px;font:700 13.5px/1.35 system-ui;color:#F4EFDF;background:rgba(28,40,52,.72);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);border:0.5px solid rgba(255,255,255,.22);opacity:0;transform:translateY(-6px);transition:opacity .28s ease,transform .28s ease;pointer-events:none;z-index:5`);
  let itemHintT = 0;
  function showItemHint(kind, name) {
    const desc = t("idesc_" + kind); if (!desc || desc === "idesc_" + kind) return;
    itemHint.innerHTML = `<b style="color:#30D5E0">${esc(name)}</b><br>${esc(desc)}`;
    itemHint.style.opacity = "1"; itemHint.style.transform = "translateY(0)";
    clearTimeout(itemHintT); itemHintT = setTimeout(() => { itemHint.style.opacity = "0"; itemHint.style.transform = "translateY(-6px)"; }, 2600);
  }
  let itemKey = "";
  function drawItemSlot(me, now) {
    let key = "", html = "", small = "";
    if (!me) key = "none";
    else if (me.roll) { const kinds = ["boost", "shot", "trap", "shield", "tri", "homing", "bomb", "mega", "ink", "ghost"], k = kinds[Math.floor(now * 14) % kinds.length]; key = "roll" + k; html = glyph(k, 0.6); small = html; }
    else if (me.item) { const ov = cardItem(me.ck, me.item); key = "item" + me.item + (ov ? "c" : ""); small = ov ? orb(ov.color, esc(ov.emoji)) : glyph(me.item, 1); html = `${small}<div style="font-size:12px;margin-top:4px">${esc(ov ? ov.name[lang] || ov.name.en : itemName(me.item))}</div><div class="k-chip" style="margin-top:3px;font-size:10px">E</div>`; }
    else key = "empty";
    if (raceState === "lobby" || raceState === "between" || raceState === "final") key += ":" + raceState;
    if (key === itemKey) return;
    itemKey = key;
    const ovc = me && me.item && !me.roll ? cardItem(me.ck, me.item) : null;
    const border = me && me.item && !me.roll ? hex(ovc ? ovc.color : SKIN(me.item)) : "rgba(255,255,255,.25)";
    itemBox.innerHTML = html; itemBox.style.borderColor = border; itemBox.style.display = key === "none" || touch || raceState === "lobby" || raceState === "between" || raceState === "final" ? "none" : "flex"; itemBox.style.opacity = key === "empty" ? "0.45" : "1";
    touch?.setItem(small, me && me.item ? border : null, me?.roll ? "roll" : me?.item ? "item" : null);
  }
  const orb = (color, inner, alpha = 1) => `<div class="k-orb" style="background:radial-gradient(circle at 35% 30%,#fff 0,${hex(color)} 38%,${hex(new THREE.Color(color).multiplyScalar(0.72))} 100%);opacity:${alpha}">${inner}</div>`;
  // R5 HUD icons: an item skin may carry `icon` (assets/<icon>, square transparent image); else the glyph orb
  const ICON = Object.fromEntries(Object.entries(ITEM_SKINS).filter(([, v]) => v?.icon).map(([k, v]) => [k, `../assets/${v.icon}`]));
  for (const u of new Set(Object.values(ICON))) { const im = new Image(); im.src = u; }   // preload: no flicker in the roulette
  let itemFx = null; const heldList = [];
  const MODEL = Object.fromEntries(Object.entries(ITEM_SKINS).filter(([, v]) => v?.model).map(([k, v]) => [k, `../assets/${v.model}`]));
  const itemModelCache = new Map();
  const loadItemModel3D = (url) => { if (!itemModelCache.has(url)) itemModelCache.set(url, loadGLB(url).then((g) => { const src = g.scene; styleObject(src, glbStyle, { outline: false }); polishModel(src); vinyl(src); addOutlines(src, 0.012); warmGPU(); return src; })); return itemModelCache.get(url).then((src) => src.clone(true)); };
  for (const u of new Set(Object.values(MODEL))) loadItemModel3D(u).catch(() => {});   // preload with the track, not at the first throw
  const IFX = () => itemFx || (itemFx = createItemFx({ THREE, scene, fx, ICON, SKIN, MODEL, loadModel: loadItemModel3D }));
  const glyph = (k, alpha) => (ICON[k] ? `<div class="k-orb" style="background:none;box-shadow:none;opacity:${alpha};position:relative"><img src="${ICON[k]}" style="width:118%;height:118%;margin:-9%;object-fit:contain;filter:drop-shadow(0 2px 4px rgba(0,0,0,.45))"></div>` : orb(SKIN(k), ITEM_GLYPH[k] || "?", alpha));
  const CHARGE_FULL = PHYS.driftTiers[2] + PHYS.autoRelease;
  const dash = div("position:absolute;left:50%;bottom:16px;transform:translateX(-50%);text-align:center;min-width:230px"); dash.classList.add("m-dash");
  dash.innerHTML = dashHtml(PHYS.driftTiers.map((v) => v / CHARGE_FULL));
  // 11/10 d: the results are OUR paper sheet (system UI): a small podium (2-1-3), then plain rows — the engine's card
  // (dark slabs inside a cream card, white names on cream) is no longer used; nothing else stays on screen with it
  const resEl = document.createElement("div"); resEl.className = "sys-res"; resEl.style.display = "none"; document.body.appendChild(resEl);
  ui.results = (data) => {
    if (!data) { resEl.style.display = "none"; resEl.innerHTML = ""; return; }
    art.hideAll?.(); MSG.busy = performance.now() + 4000; capEl.style.opacity = "0";
    const rows = data.rows || [], by = (r) => rows.find((x) => x.rank === r), me = data.highlightId;
    const tile = (x, cls) => x ? `<div class="pd ${cls}${x.id === me ? " me" : ""}"><i>${x.rank}</i><b>${esc(x.name)}</b><span>${esc(x.value)}</span>${x.pts != null ? `<em>+${x.pts}</em>` : ""}</div>` : `<div class="pd ${cls} empty"></div>`;
    resEl.innerHTML = `<div class="sys-sheet"><p class="kick">${esc(data.subtitle || "")}</p><h2>${esc(data.title || "")}</h2>` +
      `<div class="podium">${tile(by(2), "p2")}${tile(by(1), "p1")}${tile(by(3), "p3")}</div>` +
      `<ol>${rows.filter((x) => x.rank > 3).map((x) => `<li class="${x.id === me ? "me" : ""}"><i>${x.rank}</i><span class="dot" style="background:${x.color || "#999"}"></span><b>${esc(x.name)}${x.id === me ? ` <small>${esc(data.youLabel || "")}</small>` : ""}</b><span class="v">${esc(x.value)}</span>${x.pts != null ? `<em>+${x.pts}</em>` : ""}</li>`).join("")}</ol>` +
      `<p class="note">${esc(data.note || "")}</p></div>`;
    resEl.style.display = "flex";
  };
  const art = createArtUi({ lang }); installB5(); installIOS(); installIconButtons(); installDesignSystem(); installButtons();   // artist UI batches 2-4 (11/05)
  { const _ct = ui.countdownTick.bind(ui), _bn = ui.banner.bind(ui);
    ui.countdownTick = (n, o) => { if (typeof n === "number" || o?.go) return art.count(o?.go ? "go" : n, { lightsOnly: true }); _ct(n, o); };   // 11/10 c: the start lights alone count down — no 3-2-1 numbers
    ui.banner = (text, o = {}) => { if (o.kind === "warn") return art.lastLap(text); if (o.kind === "gold" && text === t("reveal")) return _bn(text, o); art.banner(o.kind === "bad" ? "bad" : o.kind === "gold" || o.kind === "good" ? "finish" : "good", text, o.ms || 1800); }; }
  const dashTag = dash.querySelector('[data-r="tag"]'), dashSpd = dash.querySelector('[data-r="spd"]'), dashBar = dash.querySelector('[data-r="bar"]');
  function drawCharge(me) {
    const on = !!(me && me.drift && !me.air);
    dashBar.style.opacity = on ? "1" : "0"; dashBar.style.transition = "opacity .12s";
    const dc = on ? me.dc : 0; setDrift(dashBar, dc, on ? me.dt : 0);
    touch?.setCharge(dc, on ? me.dt : 0);
  }
  const mm = document.createElement("canvas"); mm.width = mm.height = 220;
  hud.root.appendChild(mm);
  function layoutHud() {
    const P = portrait(), small = P || !!touch, box = "box-sizing:border-box;padding:4px";
    mm.className = "k-glass k-mm";
    // phones: portrait → top right under the clock; landscape → top left under the position (the right side holds the buttons)
    mm.style.cssText = P ? `position:absolute;right:12px;top:104px;width:104px;height:104px;${box}`
      : touch ? `position:absolute;left:12px;top:100px;width:104px;height:104px;${box}`
      : `position:absolute;right:14px;bottom:14px;width:176px;height:176px;${box}`;
    dash.style.bottom = touch ? (P ? "128px" : "18px") : "16px";
    dash.style.transform = `translateX(-50%) scale(${P ? 0.74 : 1})`;
    dash.style.transformOrigin = "50% 100%";
    gear.style.top = P ? "104px" : "108px";
    gear.style.right = P ? "124px" : "14px"; { const fb = document.querySelector(".au-btn.fs"); if (fb) { fb.style.top = (P ? 152 : 156) + "px"; fb.style.right = gear.style.right; } }
    setEl.style.top = gear.style.top; setEl.style.right = (parseInt(gear.style.right) + 52) + "px"; void small;
  }
  const mmCtx = mm.getContext("2d");
  let mmMap = null;
  function buildMinimap() { mmMap = (() => {
    const pad = 18, bw = TRACK.bbox.maxX - TRACK.bbox.minX, bh = TRACK.bbox.maxZ - TRACK.bbox.minZ;
    const sc = Math.min((mm.width - pad * 2) / bw, (mm.height - pad * 2) / bh);
    const ox = (mm.width - bw * sc) / 2 - TRACK.bbox.minX * sc, oz = (mm.height - bh * sc) / 2 - TRACK.bbox.minZ * sc;
    const c = document.createElement("canvas"); c.width = mm.width; c.height = mm.height; const g = c.getContext("2d");
    const path = (A, closed) => { g.beginPath(); for (let i = 0; i < A.n + (closed ? 1 : 0); i++) { const j = i % A.n, px = A.x[j] * sc + ox, pz = A.z[j] * sc + oz; i ? g.lineTo(px, pz) : g.moveTo(px, pz); } if (closed) g.closePath(); };
    g.lineJoin = g.lineCap = "round";
    if (TRACK.shortcut) { path(TRACK.shortcut, false); g.setLineDash([5, 4]); g.strokeStyle = hex(COLORS.sand); g.lineWidth = 4; g.stroke(); g.setLineDash([]); }
    path(TRACK.main, true); g.strokeStyle = "rgba(0,0,0,.55)"; g.lineWidth = 11; g.stroke();
    path(TRACK.main, true); g.strokeStyle = "#9aa0ad"; g.lineWidth = 7; g.stroke();
    const p0 = trackPoint(0, {}); g.strokeStyle = "#fff"; g.lineWidth = 3; g.beginPath(); g.moveTo((p0.x + p0.tz * 6) * sc + ox, (p0.z - p0.tx * 6) * sc + oz); g.lineTo((p0.x - p0.tz * 6) * sc + ox, (p0.z + p0.tx * 6) * sc + oz); g.stroke();
    return { img: c, sc, ox, oz };
  })(); }
  const MMI = Object.fromEntries(Object.entries({ bg: "hud/ui_hud_minimap_normal.svg", rim: "layers/ui_layers_minimap_border_mask.svg", self: "hud/ui_hud_minimap_marker_self.svg", opp: "hud/ui_hud_minimap_marker_opponent.svg", lead: "hud/ui_hud_minimap_marker_leader.svg" }).map(([k, f]) => { const im = new Image(); im.src = ART.b2(f); return [k, im]; }));
  function drawMinimap(eb) {
    if (!mmMap) return;
    // artist plate (b2 minimap, 160 → 220 px): map into mapRect [29,29,102,102] → [40,40,140,140], border on top, image markers
    const R0 = 40, RS = 140 / mm.width, MX = (x) => R0 + (x * mmMap.sc + mmMap.ox) * RS, MZ = (z) => R0 + (z * mmMap.sc + mmMap.oz) * RS;
    mmCtx.clearRect(0, 0, mm.width, mm.height);
    if (MMI.bg.complete) mmCtx.drawImage(MMI.bg, 0, 0, mm.width, mm.height);
    mmCtx.drawImage(mmMap.img, R0, R0, 140, 140);
    if (MMI.rim.complete) mmCtx.drawImage(MMI.rim, 0, 0, mm.width, mm.height);
    let lead = null; for (const id in eb) if (eb[id].rank === 1) lead = id;
    const mark = (img, x, z, s) => { if (img.complete) mmCtx.drawImage(img, x - s / 2, z - s / 2, s, s); };
    for (const id in eb) { const e = eb[id]; if (id === myId) continue; mark(id === lead ? MMI.lead : MMI.opp, MX(e.x), MZ(e.z), id === lead ? 20 : 16); }
    const me = eb[myId];
    if (me) mark(MMI.self, MX(me.x), MZ(me.z), 22);
  }

  // ---- Wish Cup: the wish reveal (race start of a wish track), its chip during the race, section callouts ----
  const wishEl = div("position:absolute;left:50%;top:13%;transform:translate(-50%,-8px);opacity:0;transition:opacity .35s,transform .35s;text-align:center;padding:14px 26px 12px;pointer-events:none;max-width:86vw;box-sizing:border-box");
  wishEl.className = "k-glass";
  const wishChip = div("position:absolute;left:50%;top:58px;transform:translateX(-50%);display:none;pointer-events:none;font-size:12px;padding:3px 10px;white-space:nowrap");
  wishChip.className = "k-chip";
  const secEl = div("position:absolute;left:50%;top:86px;transform:translateX(-50%);opacity:0;transition:opacity .25s;pointer-events:none;font-size:20px;letter-spacing:.02em;white-space:nowrap;color:#fff");
  secEl.className = "k-title";
  let wishTimer = 0, secTimer = 0, lastSecS = null;
  function wishReveal(w) {
    clearTimeout(wishTimer);
    if (!w) { wishEl.style.opacity = "0"; wishChip.style.display = "none"; return; }
    const sp = cards.get(w.kid)?.card?.track?.spec, name = sp ? sp.name[lang] || sp.name.en : trackName();
    wishEl.innerHTML = `<div style="font-size:11px;letter-spacing:.16em;opacity:.8;font-weight:800">✨ ${esc(t("wish_kicker"))}</div><div class="k-title" style="font-size:32px;line-height:1.15;margin:4px 0 2px">${esc(name)}</div>` +
      (w.text ? `<div style="font-size:15px;opacity:.92">「${esc(w.text)}」</div>` : "") + `<div style="font-size:12px;opacity:.7;margin-top:4px">${esc(t("wish_by", { by: w.by }))}</div>`;
    wishEl.style.opacity = "1"; wishEl.style.transform = "translate(-50%,0)";
    wishChip.textContent = `✨ ${t("wish_chip", { by: w.by })}`; wishChip.style.display = "inline-flex";
    wishTimer = setTimeout(() => { wishEl.style.opacity = "0"; wishEl.style.transform = "translate(-50%,-8px)"; }, 4200);
  }
  function showSection(name) {
    secEl.textContent = `◆ ${name[lang] || name.en}`; secEl.style.opacity = "1";
    clearTimeout(secTimer); secTimer = setTimeout(() => { secEl.style.opacity = "0"; }, 1800);
  }

  // ---- the commentator (caption + optional voice) and rivals ("宿敌": a kart that hit you twice) ----
  const capEl = div("position:absolute;left:50%;bottom:24%;transform:translateX(-50%);max-width:min(640px,88vw);padding:7px 16px;font-size:14px;font-weight:800;opacity:0;transition:opacity .25s;pointer-events:none;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis");
  capEl.className = "au-speech";
  let myRankPrev = 0, rankSaidAt = 0, wasWet = false;
  let capNext = 0, capHide = 0, leaderId = null, finalSaid = 0, winTime = null, rivalId = null;
  const rivalHits = {};
  /** Garage karts bring their own commentator lines (card.lines.lead / hit / win, with {name}). */
  const cardLine = (ck, kind, vars) => { const L = ck ? cards.get(ck)?.card?.lines?.[kind] : null, s = L ? L[lang] || L.en : ""; return s ? s.split("{name}").join(vars.name ?? "") : ""; };
  /** 11/10 one message lane at the bottom: a toast or the commentator, never both, never stacked */
  const MSG = { busy: 0 };
  { const _toast = ui.toast.bind(ui); ui.toast = (text, o = {}) => { const now = performance.now(); if (now < MSG.busy && !o.force) return; MSG.busy = now + (o.ms || 1500) + 200; capEl.style.opacity = "0"; return _toast(text, o); }; }
  // 11/10 c: the voice — pre-recorded clips when scripts/gen-voice.mjs made them (assets/audio/voice/manifest.json),
  // else the best FEMALE voice the browser has, fast and bright like a race caller
  let voiceClips = null, voicePick = null;
  // 11/11: the ElevenLabs set (voice_en_eleven, licensed through the company gateway) wins over the edge-tts set (voice_en)
  let voiceDir = "voice_en_eleven";
  fetch(`../assets/audio/${voiceDir}/manifest.json`).then((r) => (r.ok ? r : (voiceDir = "voice_en", fetch("../assets/audio/voice_en/manifest.json")))).then((r) => (r.ok ? r.json() : null)).then((m) => { voiceClips = m; }).catch(() => {});
  function femaleVoice() {
    if (voicePick || typeof speechSynthesis === "undefined") return voicePick;
    const vs = speechSynthesis.getVoices().filter((v) => /^en/i.test(v.lang));   // 11/10 g: English commentary in every UI language
    const score = (v) => (/(premium|enhanced|natural|neural)/i.test(v.name) ? 4 : 0) + (/(Tingting|Ting-Ting|Meijia|Mei-Jia|Lili|Xiaoxiao|Xiaoyi|Yu-shu|Sinji|Samantha|Ava|Zoe|Female|女)/i.test(v.name) ? 3 : 0) + (/Google/i.test(v.name) ? 2 : 0) - (/(Yunxi|Yunjian|Kangkang|Male|男)/i.test(v.name) ? 5 : 0) + (/CN|cmn/i.test(v.lang) ? 1 : 0);
    voicePick = vs.sort((a, b) => score(b) - score(a))[0] || null; return voicePick;
  }
  let voiceEl = null;
  function speak(kind, fallback) {
    if (cfg.voice === false || (audio && audio.muted)) return;
    const clips = voiceClips?.en?.[kind];
    if (clips?.length) { try { voiceEl?.pause(); voiceEl = new Audio(`../assets/audio/${voiceDir}/${clips[Math.floor(Math.random() * clips.length)]}`); voiceEl.volume = 0.95; voiceEl.play().catch(() => {}); music?.duck(1600); } catch { /* no clip */ } return; }
    if (typeof speechSynthesis === "undefined") return;
    const pool = VOICE[kind], text = pool?.length ? pool[Math.floor(Math.random() * pool.length)] : fallback;
    try { const u = new SpeechSynthesisUtterance(text); const v = femaleVoice(); if (v) u.voice = v; u.lang = v?.lang || "en-US"; u.rate = 1.22; u.pitch = 1.18; u.volume = 1; speechSynthesis.cancel(); speechSynthesis.speak(u); music?.duck(1600); } catch { /* no voice */ }
  }
  /** kind = the moment (start, lead, overtake, final, win …): the caption shows `text`, the voice says a VOICE line. */
  const CAPTION_KINDS = new Set(["start", "lead", "close", "rival", "revenge", "wish", "item"]);
  function say(text, pri = 1, kind = "") {
    const now = performance.now();
    if (!text || smoke || pri < 2) return;
    if (pri < 3 && (now < capNext || now < MSG.busy)) return;
    if (pri >= 3 && now < capNext - 6500) return;   // even key moments keep 1.5 s apart
    if (kind && !CAPTION_KINDS.has(kind)) { capNext = now + 6000; speak(kind, text); return; }   // 11/10 d: voice only — the HUD already shows it
    capEl.textContent = text; capEl.style.opacity = "1";
    capNext = now + 8000; MSG.busy = now + 2600;
    clearTimeout(capHide); capHide = setTimeout(() => { capEl.style.opacity = "0"; }, 2600);
    if (kind) speak(kind, text);
  }


  // ---- lobby: driver select (T16 / T22) ----
  const BTN = "", BTN2 = "";   // styles live in client/skin.js (.k-btn / .k-btn2)
  const pickEl = css(document.createElement("div"), "position:fixed;left:0;right:0;margin:0 auto;width:max-content;bottom:22px;z-index:40;pointer-events:auto;padding:0;display:none;max-width:96vw;box-sizing:border-box");
  pickEl.className = "k-glass k-pick ios-host";
  document.body.appendChild(pickEl);
  let pickKey = "", lastEnts = {}, lastRace = null;
  const takenByOther = (eb, drv) => { for (const id in eb) if (id !== myId && eb[id].drv === drv && !eb[id].isBot) return true; return false; };
  function pickDriver(drv) {
    if (raceState !== "lobby" && raceState !== "final") return;
    if (!DRIVERS[drv] || takenByOther(lastEnts, drv) || lastEnts[myId]?.drv === drv) return;
    net.sendCommand({ t: "pick", drv }); sfx("ui_click", { volume: 0.6 }); track("driver_picked", { drv, name: DRIVERS[drv].name });
  }
  pickEl.addEventListener("click", (ev) => { const c = ev.target.closest("[data-drv]"); if (c) pickDriver(+c.dataset.drv); if (ev.target.closest("[data-go]")) hostStart(); app.renderer.domElement.focus(); });
  /** 11/10 g: the host starts the race from the kart picker (the platform's room command, with this player's token). */
  async function hostStart() {
    sfx("ui_confirm", { volume: 0.7 });
    try {
      const wsU = new URL(new URLSearchParams(location.search).get("ws") || ""), room = wsU.pathname.split("/").filter(Boolean).pop(), tok = wsU.searchParams.get("token");
      const r = await fetch(`${location.origin}/api/rooms/${room}/cmd`, { method: "POST", headers: { "content-type": "application/json", "x-player-token": tok || "" }, body: JSON.stringify({ cmd: { type: "start" } }) });
      if (r.ok) return;
    } catch { /* fall through */ }
    try { window.top.document.getElementById("start")?.click(); } catch { ui.toast(t("start_failed"), { ms: 1800 }); }   // the LAN page's own start button
  }
  window.addEventListener("keydown", (ev) => {
    if (raceState !== "lobby" || !lastEnts[myId] || /INPUT|TEXTAREA/.test(ev.target?.tagName || "")) return;
    const dir = ev.code === "KeyA" || ev.code === "ArrowLeft" ? -1 : ev.code === "KeyD" || ev.code === "ArrowRight" ? 1 : 0;
    if (!dir) return;
    const n = DRIVERS.length;
    for (let i = 1, cur = lastEnts[myId].drv; i < n; i++) { const d = (((cur + dir * i) % n) + n) % n; if (!takenByOther(lastEnts, d)) { pickDriver(d); break; } }
  });
  /** 4 tiny bars: speed / accel / handling / weight of a kart class (relative, 0.9–1.1 → 20–100 %). */
  const CLASS_ICON = { sport: "🏎️", bike: "🛵", truck: "🚚", offroad: "🚙", light: "🏎️", medium: "🏎️", heavy: "🚙" };
  // bars are relative to the karts in THIS roster (the real differences are a few %, absolute bars would all look equal)
  const STAT = { speed: (C) => C.maxSpeed, accel: (C) => C.accel, handling: (C) => C.steer, weight: (C) => C.weight };
  const statRange = Object.fromEntries(Object.entries(STAT).map(([k, f]) => { const v = ROSTER.map((r) => f(KART_CLASSES[r.class] || KART_CLASSES.medium)); return [k, [Math.min(...v), Math.max(...v)]]; }));
  function statBars(cls) {
    const C = KART_CLASSES[cls] || KART_CLASSES.medium;
    const bar = (k, label) => { const [lo, hi] = statRange[k], v = STAT[k](C), w = hi - lo < 1e-6 ? 60 : 25 + 75 * (v - lo) / (hi - lo); const ic = { speed: "speed", accel: "acceleration", handling: "handling", weight: "weight" }[k]; return `<div class="au-stat" title="${label}"><img src="${ART.b4(`lobby/ui_lobby_stat_icon_${ic}.svg`)}" alt="${label}"><div class="tr"><div class="fl" style="width:${Math.round(w)}%"></div></div></div>`; };
    return `${bar("speed", t("st_speed"))}${bar("accel", t("st_accel"))}${bar("handling", t("st_handling"))}${bar("weight", t("st_weight"))}`;
  }
  const cupLine = () => {
    const list = CUP.map((c) => `${pick2(TRACKS[c.track]?.name)}${c.mirror ? "·" + t("mirror") : ""}${c.time && c.time !== (TRACKS[c.track]?.time || "day") ? "·" + t("tod_" + c.time) : ""}`);
    const slots = [0, 2, 1, 3].filter((i) => i < list.length);
    (lastRace?.wk || []).forEach((kid, j) => { const sp = cards.get(kid)?.card?.track?.spec; if (slots[j] != null) list[slots[j]] = `✨${sp ? pick2(sp.name) : t("wish_track")}`; });
    return list.join(" → ");
  };
  const bars5 = (st) => `<div style="margin-top:6px">${[["st_speed", st.speed], ["st_accel", st.accel], ["st_handling", st.handling], ["st_weight", st.weight]].map(([k, v]) => `<div style="display:flex;align-items:center;gap:6px;font-size:10px;opacity:.9;margin-top:2px"><span style="width:34px">${t(k)}</span><span style="flex:1;height:5px;border-radius:3px;background:rgba(255,255,255,.15)"><i style="display:block;height:100%;border-radius:3px;background:linear-gradient(90deg,#ffe57a,#ffb13b);width:${Math.max(1, Math.min(5, v | 0)) * 20}%"></i></span></div>`).join("")}</div>`;
  /** A player who built a kart in the garage drives it: their card instead of the driver grid. */
  function garagePanel(me) {
    const c = cards.get(me.ck)?.card, K = c?.kart;
    if (!K) return `<div class="k-title" style="font-size:16px;padding:6px 4px">${t("garage_loading")}</div>`;
    const col = hex(K.color), img = c.model?.concept ? `<img src="../garage/${me.ck}/concept.png" alt="" style="width:108px;height:108px;object-fit:contain;border-radius:14px;background:radial-gradient(circle at 50% 40%,${col}55,rgba(255,255,255,.06));flex:none">` : `<span style="width:108px;height:108px;border-radius:14px;background:radial-gradient(circle at 50% 40%,${col},${col}44);flex:none"></span>`;
    const wk = lastRace?.wk || [], wi = wk.indexOf(me.ck), slot = [0, 2, 1, 3].filter((i) => i < SERIES_RACES)[wi];
    const sp = c.track?.spec;
    return `<div style="display:flex;justify-content:space-between;gap:12px;align-items:baseline;margin:0 2px 8px"><b class="k-title" style="font-size:18px">${t("garage_title")}</b><span style="font-size:12px;opacity:.7">${t("garage_hint")}</span></div>` +
      `<div style="font-size:11px;opacity:.75;margin:-4px 2px 8px">${esc(t("cup_tracks", { list: cupLine() }))}</div>` +
      `<div style="display:flex;gap:14px;align-items:stretch;width:${portrait() ? 300 : 520}px;max-width:90vw">${img}<div style="flex:1;min-width:0">` +
      `<div style="display:flex;align-items:center;gap:8px"><span style="width:12px;height:12px;border-radius:50%;background:${col};flex:none"></span><b class="k-title" style="font-size:22px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(K.name[lang] || K.name.en)}</b><span class="k-chip" style="margin-left:auto">${t("cls_" + K.class)}</span></div>` +
      `<div style="font-size:12px;opacity:.85;margin-top:3px">${esc(K.why?.[lang] || K.why?.en || "")}</div>` + bars5(K.stats || {}) +
      (c.item ? `<div style="display:flex;gap:6px;align-items:center;margin-top:7px;font-size:12px"><span style="font-size:16px">${esc(c.item.emoji)}</span><b>${esc(c.item.name[lang] || c.item.name.en)}</b><span style="opacity:.7;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(c.item.blurb?.[lang] || "")}</span></div>` : "") +
      ((c.parts || []).length ? `<div style="margin-top:6px;font-size:12px;display:flex;flex-direction:column;gap:2px">${c.parts.slice(0, 3).map((q) => `<span>🔧 ${esc(q.name)}${q.mod?.label ? ` · <b>${esc(q.mod.label[lang] || q.mod.label.en)}</b>` : ""}</span>`).join("")}</div>` : "") +
      (sp ? `<div style="margin-top:6px;font-size:12px">✨ ${esc(t("wish_slot", { name: sp.name[lang] || sp.name.en, n: slot != null ? slot + 1 : "?" }))}</div>` : "") +
      `</div></div>`;
  }
  const pick2 = (o) => (o ? o[lang] || o.en : "");
  // race mode toggle (host, lobby): items on = Item Cup, off = Race Cup — pure driving, laps go to the leaderboard
  const modeEl = document.createElement("button"); let modeKey = "";
  modeEl.className = "ios-seg"; document.body.appendChild(modeEl);
  modeEl.addEventListener("click", () => { net.sendCommand({ t: "mode", noItems: !lastRace?.ni }); app.renderer.domElement.focus(); });
  function drawMode(show) {
    const host = show && net.isHost(), ni = !!lastRace?.ni;
    const k = `${show && (host || ni)}|${host}|${ni}`; if (k === modeKey) return; modeKey = k;   // 11/10 b: iOS segmented control, touched only on change
    modeEl.style.display = show && (host || ni) ? "block" : "none";
    modeEl.disabled = !host;
    modeEl.innerHTML = `<span class="${ni ? "" : "on"}">${t("mode_items_short")}</span><span class="${ni ? "on" : ""}">${t("mode_race_short")}</span>`;
  }
  function drawPick(eb) {
    const me = eb[myId], show = !smoke && !helpOpen && raceState === "lobby" && !!me;
    drawMode(show);
    pickEl.style.display = show ? "block" : "none";
    if (!show) { pickKey = ""; return; }
    const P = portrait(), cols = P ? 2 : Math.min(5, ROSTER.length);
    const key = JSON.stringify([me.drv, me.ck, P, DRIVERS.map((d) => (takenByOther(eb, d.id) ? 1 : 0)), lastRace?.wk || null, net.isHost()]);
    if (key === pickKey) return;
    pickKey = key;
    if (me.ck) { pickEl.innerHTML = garagePanel(me); return; }
    // 11/10 c: no cards, no drivers — the kart itself stands on the road; ‹ › step to the next kart (its first free driver)
    const myK = DRIVERS[me.drv]?.kart ?? 0, n = ROSTER.length;
    const stepTo = (dir) => { for (let i = 1; i <= n; i++) { const k = (myK + dir * i + n * 4) % n, d = DRIVERS.find((x) => x.kart === k && !takenByOther(eb, x.id)); if (d) return d.id; } return me.drv; };
    const kart = ROSTER[myK] || ROSTER[0], cls = kart.class || "medium";
    // 11/10 g: ‹ › stand on both sides of the kart, the kart's name + signature sit under it, START (host) to their right
    const host = net.isHost();
    const h = `<button class="ios-arr pk-l" data-drv="${stepTo(-1)}" aria-label="prev">${UI_ICON.left}</button>` +
      `<button class="ios-arr pk-r" data-drv="${stepTo(1)}" aria-label="next">${UI_ICON.right}</button>` +
      `<div class="pk-row"><div class="nm"><b>${esc(kart.label?.[lang] || kart.label?.en || t("cls_" + cls))}</b><span>${esc(t("sig_" + cls))}</span></div>` +
      (host ? `<button class="k-btn au-primary pk-go" data-go="1">${t("start_race")}</button>` : `<div class="pk-wait">${t("wait_host")}</div>`) + `</div>`;
    pickEl.innerHTML = h;
  }

  // ---- series end: race card (T20) + play again (T23) ----
  const endBar = css(document.createElement("div"), "position:fixed;left:0;right:0;margin:0 auto;width:max-content;bottom:18px;z-index:1000;display:none;gap:10px;align-items:center;pointer-events:auto;font-family:system-ui,sans-serif");
  // inside the webapp (…/api/game-playground/games/<id>/client/): a link to the game page's "change it in one sentence" box
  const webGame = /^(.*)\/api\/game-playground\/games\/(g_[a-z0-9]+)\//.exec(location.pathname);
  endBar.innerHTML = `<button data-a="card" class="k-btn au-primary">${t("card_btn")}</button><button data-a="rematch" class="k-btn2 au-choice">${t("rematch")}</button>` +
    (webGame ? `<button data-a="change" class="k-btn2 au-choice">💬 ${t("change_game")}</button>` : "") + `<span data-r="votes" class="k-title" style="color:#fff;font-size:13px;text-shadow:0 1px 3px #000"></span>`;
  document.body.appendChild(endBar);
  const votesEl = endBar.querySelector('[data-r="votes"]'), rematchBtn = endBar.querySelector('[data-a="rematch"]');
  let rematchSent = false;
  const llcSent = new Set(), resCache = new Map();
  const series = { races: new Set(), drifts: 0, purples: 0, tricks: 0, hits: 0, items: 0, best: null, rank: 0, points: 0, n: 0 };
  // 11/10 beta: the survey + what it attaches (device, frame rate, quality, result, kart, minutes played, GPU)
  const fpsLog = [], sessionT0 = performance.now();
  const gpuName = (() => { try { const gl = app.renderer.getContext(), x = gl.getExtension("WEBGL_debug_renderer_info"); return String(x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)).replace(/ANGLE \(|\)$/g, "").slice(0, 70); } catch { return ""; } })();
  const medianFps = () => { if (!fpsLog.length) return null; const s = [...fpsLog].sort((a, b) => a - b); return s[s.length >> 1]; };
  const survey = createSurvey(() => {
    const me = lastEnts[myId], d = me ? driver(me.drv) : null;
    return { game: (/\/games\/(g_[a-z0-9]+)\//.exec(location.pathname) || [])[1], version: BUILD, name: me?.name || "", lang,
      meta: { device: touch ? "mobile" : "pc", fps: medianFps(), quality: tier, rank: series.rank || null, races: series.races.size, kart: d ? ROSTER[d.kart]?.class || "" : "", minutes: Math.round((performance.now() - sessionT0) / 6e4), lang, gpu: gpuName, w: innerWidth, h: innerHeight } };
  });
  let surveyArmed = 0;
  function addRace(r) {
    if (series.races.has(r.number)) return;
    series.races.add(r.number);
    const mine = (r.results || []).find((x) => x.id === myId);
    if (!mine) return;
    const s = mine.st || {};
    for (const k of ["drifts", "purples", "tricks", "hits", "items"]) series[k] += s[k] || 0;
    if (mine.bestLap != null && (series.best == null || mine.bestLap < series.best)) series.best = mine.bestLap;
    track("race_result", { race: r.number, rank: mine.rank, finished: mine.finished, time: mine.time, best_lap: mine.bestLap, points: mine.points, drifts: s.drifts || 0, purples: s.purples || 0, tricks: s.tricks || 0, hits: s.hits || 0, items: s.items || 0, stun: +(s.stun || 0).toFixed(2), players: (r.results || []).length });
  }
  endBar.addEventListener("click", (ev) => {
    const a = ev.target.closest("[data-a]")?.dataset.a;
    if (a === "card") { showCard(); sfx("ui_confirm", { volume: 0.6 }); }
    else if (a === "survey") survey.show("manual");
    else if (a === "change" && webGame) { window.open(`${webGame[1]}/game-playground/g/${webGame[2]}#feedback`, "_blank"); track("change_game_clicked", {}); }
    else if (a === "rematch" && !rematchSent) { rematchSent = true; net.sendCommand({ t: "rematch" }); ui.toast(t("rematch_sent"), { ms: 1600 }); sfx("ui_confirm", { volume: 0.6 }); track("rematch_clicked", { rank: series.rank }); rematchBtn.style.opacity = "0.55"; }
  });
  function drawCard() {
    const me = lastEnts[myId], d = driver(me ? me.drv : 0), gc = me?.ck ? cards.get(me.ck) : null, K = gc?.card?.kart, col = hex(K ? K.color : d.color ?? 0x5ec8ff);
    const c = document.createElement("canvas"); c.width = 720; c.height = 960; const g = c.getContext("2d");
    const grd = g.createLinearGradient(0, 0, 0, 960); grd.addColorStop(0, col); grd.addColorStop(0.55, "#1b2033"); grd.addColorStop(1, "#0e111b"); g.fillStyle = grd; g.fillRect(0, 0, 720, 960);
    const F = (w, s) => `${w} ${s}px system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif`;
    g.fillStyle = "#fff"; g.textAlign = "center"; g.shadowColor = "rgba(0,0,0,.35)"; g.shadowBlur = 12;
    g.font = F(800, 38); g.fillText(trackName(), 360, 78);
    g.font = F(900, 150); g.fillText(series.rank ? ordText(series.rank) : "-", 360, 250);
    g.font = F(600, 26); g.fillText(`${t("card_rank")} ${series.rank || "-"} / ${series.n || "-"}`, 360, 296);
    g.shadowBlur = 0;
    if (gc?.img?.complete && gc.img.naturalWidth) { g.save(); g.beginPath(); g.arc(130, 190, 95, 0, Math.PI * 2); g.fillStyle = "rgba(255,255,255,.14)"; g.fill(); g.clip(); g.drawImage(gc.img, 35, 95, 190, 190); g.restore(); }
    g.fillStyle = "rgba(0,0,0,.28)"; g.fillRect(40, 330, 640, 560);
    g.fillStyle = "#fff"; g.font = F(800, 46); g.fillText(K ? K.name[lang] || K.name.en : d.name || "", 360, 400);
    g.font = F(500, 24); g.fillStyle = "rgba(255,255,255,.8)"; g.fillText(K ? `${t("cls_" + K.class)} · ${K.slogan[lang] || K.slogan.en}` : slogan(d.id) || "", 360, 440);
    const ws = gc?.card?.track?.spec;
    if (ws) { g.font = F(700, 22); g.fillStyle = "#ffe57a"; g.fillText(`✨ ${t("wish_track")}「${ws.name[lang] || ws.name.en}」`, 360, 906); }
    // 11/10 f: your numbers in one row of four, then the whole field (rank · driver · points), your row highlighted
    const stats = [[t("card_best"), fmtTime(series.best)], [t("card_purple"), series.purples], [t("card_tricks"), series.tricks], [t("card_hits"), series.hits]];
    stats.forEach(([l, v], i) => {
      const x = 120 + i * 160; g.textAlign = "center";
      g.font = F(800, 30); g.fillStyle = "#fff"; g.fillText(String(v), x, 492);
      g.font = F(600, 18); g.fillStyle = "rgba(255,255,255,.62)"; g.fillText(l, x, 518);
    });
    g.fillStyle = "rgba(255,255,255,.12)"; g.fillRect(70, 540, 580, 1.5);
    const field = (series.standings || []).slice(0, 8), rh = Math.min(40, 320 / Math.max(1, field.length));
    field.forEach((x, i) => {
      const y = 576 + i * rh, mine = x.id === myId;
      if (mine) { g.fillStyle = "rgba(255,255,255,.14)"; g.fillRect(64, y - rh * 0.68, 592, rh - 4); }
      g.textAlign = "left"; g.font = F(800, 24); g.fillStyle = mine ? "#fff" : "rgba(255,255,255,.7)"; g.fillText(String(x.rank), 84, y);
      g.fillStyle = hex(colorOf(x.drv) ?? 0xffffff); g.beginPath(); g.arc(134, y - 8, 8, 0, Math.PI * 2); g.fill();
      g.font = F(mine ? 800 : 600, 24); g.fillStyle = mine ? "#fff" : "rgba(255,255,255,.88)"; const dn = driver(x.drv)?.name || "", nm = x.name || dn; g.fillText(nm, 156, y); let nx = 156 + g.measureText(nm).width + 10;
      g.font = F(500, 18); g.fillStyle = "rgba(255,255,255,.55)"; if (dn && dn !== nm) { g.fillText(dn, nx, y); nx += g.measureText(dn).width + 10; } if (mine) { g.fillStyle = "#ffe57a"; g.font = F(700, 18); g.fillText(t("you"), nx, y); }
      g.textAlign = "right"; g.font = F(700, 24); g.fillStyle = mine ? "#fff" : "rgba(255,255,255,.75)"; g.fillText(t("pts_n", { n: x.points }), 636, y);
    });
    g.textAlign = "center"; g.font = F(600, 22); g.fillStyle = "rgba(255,255,255,.55)"; g.fillText(new Date().toLocaleDateString(), 360, 930);
    try { return c.toDataURL("image/png"); } catch { return null; }
  }
  function showCard() {
    const url = drawCard(); if (!url) return;
    const m = css(document.createElement("div"), "position:fixed;inset:0;z-index:1001;background:rgba(5,6,12,.82);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;pointer-events:auto;font-family:system-ui,sans-serif");
    m.innerHTML = `<img alt="" src="${url}" style="max-width:86vw;max-height:70vh;border-radius:14px;box-shadow:0 8px 30px rgba(0,0,0,.5)">${touch ? `<div style="color:#fff;font:600 13px system-ui">${t("card_hold")}</div>` : ""}<div style="display:flex;gap:10px"><a download="race-card.png" href="${url}" class="k-btn" style="text-decoration:none">${t("card_save")}</a><button class="k-btn2" style="">${t("close")}</button></div>`;
    m.querySelector("a").addEventListener("click", () => track("share_card_saved", { rank: series.rank, method: "download" }));
    m.querySelector("img").addEventListener("contextmenu", () => track("share_card_saved", { rank: series.rank, method: "longpress" }));
    const resEl2 = resEl, endEl = endBar; resEl2.style.visibility = "hidden"; endEl.style.visibility = "hidden";   // 11/10 c: one card at a time
    const close = () => { m.remove(); resEl2.style.visibility = ""; endEl.style.visibility = ""; };
    m.querySelector("button").addEventListener("click", close);
    m.addEventListener("click", (e) => { if (e.target === m) close(); });
    document.body.appendChild(m);
  }

  // ---- settings panel (T26) ----
  const gear = css(document.createElement("button"), "position:fixed;right:14px;top:108px;z-index:45;width:42px;height:42px;font-size:20px;line-height:1;padding:0;border-radius:14px");
  gear.className = "ios-btn m-gear";
  gear.innerHTML = UI_ICON.gear; gear.title = t("settings"); gear.setAttribute("aria-label", t("settings"));
  const setEl = css(document.createElement("div"), "position:fixed;right:64px;top:104px;z-index:46;display:none;pointer-events:auto;padding:14px 16px;font-size:14px;border-radius:20px;min-width:236px;max-width:86vw;max-height:calc(100vh - 170px);overflow:auto;box-sizing:border-box");
  setEl.className = "au-set";
  const fsBtn = css(document.createElement("button"), "position:fixed;right:14px;top:156px;z-index:45;width:42px;height:42px;padding:0");
  fsBtn.className = "ios-btn m-fs"; fsBtn.innerHTML = UI_ICON.expand; fsBtn.title = fsBtn.ariaLabel = "fullscreen";
  fsBtn.addEventListener("click", () => { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch?.(() => {}); });
  document.addEventListener("fullscreenchange", () => { fsBtn.innerHTML = document.fullscreenElement ? UI_ICON.shrink : UI_ICON.expand; });
  // one fullscreen control only: inside the LAN / webapp page the host page already has its own (⤢) — merge, don't duplicate
  let framed = false; try { framed = window.top !== window; } catch { framed = true; }
  if (framed) fsBtn.style.display = "none";
  const helpBtn = css(document.createElement("button"), "position:fixed;right:14px;top:108px;z-index:45");
  helpBtn.className = "ios-btn m-help"; helpBtn.innerHTML = UI_ICON.help; helpBtn.title = t("set_controls"); helpBtn.setAttribute("aria-label", t("set_controls"));
  helpBtn.addEventListener("click", () => showHelp());
  document.body.append(gear, helpBtn, fsBtn, setEl);
  let pendingReset = false;
  { const tr = document.getElementById("pg-touch"); if (tr) { const rb = document.createElement("div"); rb.className = "tb au-reset"; rb.setAttribute("role", "button"); rb.setAttribute("aria-label", t("reset_btn")); tr.appendChild(rb);
    rb.addEventListener("pointerdown", (e) => { e.preventDefault(); rb.classList.add("on"); pendingReset = true; }); for (const ev of ["pointerup", "pointercancel", "pointerleave"]) rb.addEventListener(ev, () => rb.classList.remove("on")); } }   // batch-5 reset key (top right, away from the item key)
  function drawSettings() {   // batch-5 skin: panel, switches (role=switch), native selects in the dropdown skin, close button
    const cur = { quality: cfg.quality || "auto", assist: !!cfg.assist, steer: cfg.steer || "auto", sound: audio ? !audio.muted : true, music: cfg.music !== false, voice: cfg.voice !== false };
    const sw = (label, key) => `<div class="row"><span>${label}</span><button class="au-sw${cur[key] ? " on" : ""}" role="switch" aria-checked="${cur[key]}" aria-label="${esc(label)}" data-k="${key}" data-v="${!cur[key]}"></button></div>`;
    const dd = (label, key, opts) => `<div class="row"><span>${label}</span><select class="au-dd" data-k="${key}" aria-label="${esc(label)}">${opts.map(([v, l]) => `<option value="${v}"${String(cur[key]) === String(v) ? " selected" : ""}>${l}</option>`).join("")}</select></div>`;
    let h = `<div class="in"><div class="row" style="margin-top:0"><b class="k-title" style="font-size:18px">${t("settings")}</b><button data-a="x" class="au-x" aria-label="close"></button></div>`;
    h += dd(t("set_quality"), "quality", [["auto", t("q_auto") + (cur.quality === "auto" ? ` (${t("q_" + tier)})` : "")], ["high", t("q_high")], ["medium", t("q_medium")], ["low", t("q_low")]]);
    if (touch) h += dd(t("set_steer"), "steer", [["auto", t("q_auto")], ["stick", t("steer_stick")], ["buttons", t("steer_buttons")]]);
    h += sw(t("set_assist"), "assist") + sw(t("set_sound"), "sound") + sw(t("music"), "music") + sw(t("set_voice"), "voice");
    h += `<div style="display:flex;gap:8px;margin-top:12px"><button data-a="controls" class="au-choice" style="width:auto;flex:1;height:44px;font-size:13px">${t("set_controls")}</button><button data-a="reset" class="au-choice" style="width:auto;flex:1;height:44px;font-size:13px">${t("reset_btn")}</button></div></div>`;
    h += `<div style="margin-top:10px;font-size:11.5px;opacity:.55;text-align:center">${t("version")} ${esc(BUILD)}</div>`;   // 11/10 beta: the version for bug reports (the survey is only offered after a cup)
    setEl.innerHTML = h;
  }
  gear.addEventListener("click", () => { const open = setEl.style.display !== "block"; if (open) drawSettings(); setEl.style.display = open ? "block" : "none"; sfx("ui_toggle", { volume: 0.5 }); app.renderer.domElement.focus(); });
  function applySetting(key, raw) {
    const v = raw === "true" ? true : raw === "false" ? false : raw;
    if (key === "sound") { if (audio) audio.muted = !v; }
    else { cfg[key] = v; saveSettings(cfg); }
    if (key === "quality") applyQuality(v === "auto" ? autoStart : v);
    if (key === "steer") touch?.relayout();
    track("settings_changed", { key, value: v });
    drawSettings();
  }
  setEl.addEventListener("change", (ev) => { const sel = ev.target.closest("select"); if (!sel) return; applySetting(sel.dataset.k, sel.value); });
  setEl.addEventListener("click", (ev) => {
    const b = ev.target.closest("button"); if (!b) return;
    const a = b.dataset.a, key = b.dataset.k;
    if (a === "x") setEl.style.display = "none";
    else if (a === "controls") { setEl.style.display = "none"; showHelp(); }
    else if (a === "reset") { pendingReset = true; setEl.style.display = "none"; }
    else if (a === "survey") { setEl.style.display = "none"; survey.show("manual"); }
    else if (key) applySetting(key, b.dataset.v);
    sfx("ui_toggle", { volume: 0.5 }); app.renderer.domElement.focus();
  });
  layoutHud();
  window.addEventListener("resize", () => { layoutHud(); pickKey = ""; });

  /** podium numbers count up from 0 (0.6 s, after the podium has risen) — the eye lands on the winner first */
  function countUp() {
    if (matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    for (const v of document.querySelectorAll(".pg-ui-podium .val")) {
      const m = /(\d+(?:\.\d+)?)/.exec(v.textContent); if (!m || /:/.test(v.textContent)) continue;
      const end = +m[1], pre = v.textContent.slice(0, m.index), post = v.textContent.slice(m.index + m[1].length), t0 = performance.now() + 450;
      const step = (now) => { const k = Math.max(0, Math.min(1, (now - t0) / 600)); v.textContent = pre + Math.round(end * (1 - (1 - k) ** 3)) + post; if (k < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    }
  }
  function updateHud(st, me, now) {
    let r = st.race; const total = Object.keys(st.entities).length, P = portrait(), fs = P ? 0.78 : 1, px = (n) => Math.round(n * fs) + "px";
    const lobbyNow = r.state === "lobby" || r.state === "between" || r.state === "final";   // lobby + results: no race HUD behind the cards
    mm.style.visibility = lobbyNow ? "hidden" : "";
    const racingNow = r.state === "racing" || r.state === "countdown";
    gear.style.display = racingNow ? "" : "none"; helpBtn.style.display = racingNow ? "none" : "";
    if (!racingNow && setEl.style.display !== "none") setEl.style.display = "none";   // waiting room: no race HUD (rank / lap / timer / item box) — the title, mode and picker say it all
    if (me && lobbyNow) { hud.set("tl", ""); hud.set("tr", ""); dashTag.innerHTML = ""; dashSpd.innerHTML = ""; art.edge("boost", false); }
    else if (me) {
      const lap = Math.min(Math.max(me.lap, 1), r.laps);
      hud.set("tl", `<div class="k-num" style="font-size:${px(48)};line-height:.9;letter-spacing:-.01em">${me.rank ? ordText(me.rank) : "-"}<span style="font-size:${px(17)};font-weight:700;opacity:.75"> / ${total}</span></div><div class="au-lap" title="${t("race_of", { n: Math.max(1, r.number), total: r.total })}">${t("lap", { lap, total: r.laps })}</div>`);
      const lapT = r.state === "racing" && me.lap >= 1 && !me.fin ? r.t - me.lapStart : me.fin ? me.lastLap : 0;
      hud.set("tr", `<div class="au-timer"><div class="a k-num">${me.fin ? t("finished", { rank: ordText(me.rank) }) : fmtTime(lapT)}</div><div class="b">${t("best", { time: fmtTime(me.bestLap) })}</div></div><div style="opacity:.6;font-size:${px(12)};text-align:right;margin-right:16px">${net.latencyMs} ms</div>`); art.edge("boost", !!(me.boost || me.rush));
      const kmh = Math.round(Math.abs(me.speed) * 3.6);
      const tag = me.rush ? `<span style="color:#ff9a3c">${t("rushing")}</span>` : me.boost ? `<span style="color:#5ef1ff">${t("boost")}</span>`
        : me.drift ? `<span style="color:${hex(DRIFT_COLORS[me.dt] ?? 0xffffff)}">${t("drift")}${me.dt ? " " + "▮".repeat(me.dt) : ""}</span>`
        : me.air ? `<span>${t("airborne")}</span>` : me.draft ? `<span style="color:#d8f3ff">${t("slipstream")} ${Math.round(Math.min(1, me.dr) * 100)}%</span>`
        : me.surf ? `<span style="color:#ffb36b">${t("off_track")}</span>` : "&nbsp;";
      dashTag.innerHTML = tag;
      dashSpd.innerHTML = `${kmh}<small>${t("kmh")}</small>`;
    } else {
      hud.set("tl", `<div style="font-size:18px;font-weight:700">${r.state !== "lobby" && net.playerId ? t("spectating") : t("joining")}</div>`); hud.set("tr", ""); dashTag.innerHTML = ""; dashSpd.innerHTML = "";
    }
    hud.set("bl", "");
    const driving = r.state === "racing" || r.state === "countdown";
    const doneMe = !!(me && me.fin && r.state === "racing") || (DEV && !!devFlag("__waitDemo") && r.state === "racing");   // __waitDemo (dev): show the card now   // 11/12 e: past the line — no dash / buttons, the waiting card instead
    dash.style.display = driving && !doneMe ? "block" : "none";
    touch?.setVisible((driving && !doneMe) || r.state === "lobby" && !lastEnts[myId]);
    waitCard(doneMe, r, me);
    drawItemSlot(me, now);
    let top = "";
    if (r.state === "lobby") top = t("waiting");
    else if (r.state === "countdown") top = t("race_of", { n: r.number, total: r.total });
    else if (r.state === "racing" && me && !me.fin && r.cutoff != null) top = t("finish_within", { t: Math.max(0, Math.ceil(r.cutoff)) });
    // between / final: the results card carries the note itself — not twice on screen
    hud.set("top", top);
    art.wrongWay(wrongT > 1.2 && r.state === "racing" && me && !me.fin); hud.set("center", "");
    // results between races / series podium at the end
    const key = r.state === "between" || r.state === "final" ? `${r.state}:${r.number}` : null;
    if (key && r.results) resCache.set(key, { results: r.results, standings: r.standings });   // the server sends them now and then
    const rc = key ? resCache.get(key) : null;
    if (key && rc && overlayKey !== key) {
      overlayKey = key;
      r = { ...r, results: rc.results, standings: rc.standings };
      addRace(r);
      if (r.state === "between") {
        const res = r.results || [];
        const rows = res.map((x) => ({ id: x.id, rank: x.rank, name: x.name, color: colorOf(x.drv), value: x.finished ? fmtTime(x.time) : t("dnf"), pts: x.pts }));
        ui.results({ title: res[0] ? t("wins", { name: res[0].name }) : t("race_over"), subtitle: t("results_title", { n: r.number, total: r.total }), rows, podium: true, note: t("next_race", { t: RACE.between }), highlightId: myId, youLabel: t("you") });
        countUp();
        // 11/12 beta: the survey comes after the FIRST race (most players left before the cup ended); the server holds the
        // next race while it is open and starts it as soon as it is sent or skipped
        if (r.number === 1 && !smoke && surveyArmed !== "r1") { surveyArmed = "r1"; setTimeout(() => { if (raceState === "between" && survey.maybeAuto(() => net.sendCommand({ t: "hold", on: false }))) net.sendCommand({ t: "hold", on: true }); }, 2200); }
      } else {
        const res = r.standings || [];
        const rows = res.map((x) => ({ id: x.id, rank: x.rank, name: x.name, color: colorOf(x.drv), value: t("pts_n", { n: x.points }) }));
        ui.results({ title: res[0] ? t("series_champion", { name: res[0].name }) : t("race_over"), subtitle: t("standings_title"), rows, podium: true, note: t("series_over_wait"), highlightId: myId, youLabel: t("you") });
        countUp();
        const mine = res.find((x) => x.id === myId);
        series.rank = mine?.rank || 0; series.points = mine?.points || 0; series.n = res.length; series.standings = res;
        if (mine && !smoke && surveyArmed !== r.number && surveyArmed !== "r1") { surveyArmed = r.number; setTimeout(() => { if (raceState === "final") survey.maybeAuto(); }, 5000); }   // a cup that skipped race-1 asking (joined late) still asks at the end   // 11/10 beta: ask once the podium has played   // 11/10 f: the race card lists everyone
        if (mine) { sfx(mine.rank === 1 ? "win" : mine.rank <= 3 ? "draw" : "lose", { volume: 0.8 }); track("match_ended", { rank: mine.rank, points: mine.points, players: res.length, races: r.number, total: r.total, complete: r.number >= r.total, purples: series.purples, tricks: series.tricks, hits: series.hits }); }
      }
      const w = karts.get(r.state === "final" ? r.standings?.[0]?.id : r.results?.[0]?.id);
      if (w) { fx.confetti([w.x, w.y + 2, w.z], { count: 120 }); fx.ring([w.x, w.y + 0.1, w.z], { radius: 5, color: 0xffd740, ms: 800 }); }
      audio?.duck(1500, 0.35);
    } else if (!key && overlayKey !== null) { overlayKey = null; ui.results(null); }
    const showEnd = r.state === "final" && !smoke && !!series.rank;
    endBar.style.display = showEnd ? "flex" : "none";
    { let framed = false; try { framed = window.top !== window; } catch { framed = true; } rematchBtn.style.display = framed && net.isHost() ? "none" : ""; }   // the host page's own 「再来一局」 restarts for the host: one button, not two
    if (showEnd) votesEl.textContent = r.rv ? t("rematch_votes", { n: r.rv }) : "";
    if (r.state !== "final") rematchSent = false, rematchBtn.style.opacity = "1";
  }

  // ---- sound ----
  const MAX_ENGINES = 6;
  let synth = null;   // procedural variant layer (client/synth.js)
  let audio = null, music = null, driftLoop = null, lastCp = -1, lastLapSeen = -1;
  const engines = new Map(), engineOrder = [];
  // 11/10 c: a tiny mixer — every sound has a priority; a lower one played while a higher one is still ringing is
  // turned down (or dropped), the same sound repeated fast fades instead of stacking, and many sounds at once share the
  // loudness (1/√n) — no wall of noise when boosts, hits and pickups land together
  const SFX_PRI = { finish: 5, countdown_go: 5, countdown_tick: 5, lap: 4, win: 5, lose: 5, draw: 5, round_start: 4, explosion: 4, hit_player: 4, kill_confirm: 4, hit: 3, shoot_heavy: 3, boost: 3, powerup: 3, shoot: 2, shield: 2, bomb_place: 2, jump: 2, land: 1, kick: 2, coin: 2, pickup: 1, checkpoint: 1, heal: 1, break_block: 1, break_stone: 1, ui_click: 1, ui_confirm: 1, ui_toggle: 1, ui_error: 1 };
  const SFX_RING = { finish: 1100, countdown_go: 600, lap: 700, win: 1500, explosion: 700, hit_player: 500, boost: 600, powerup: 450 };
  const mix = { hold: [], last: new Map() };
  const sfx = (ev, opts = {}) => { try {
    if (!audio) return null;
    const now = performance.now(), pri = SFX_PRI[ev] ?? 1;
    mix.hold = mix.hold.filter((h) => h.until > now);
    const top = mix.hold.reduce((m, h) => Math.max(m, h.pri), 0);
    let vol = opts.volume ?? 1;
    if (top > pri) { if (top - pri >= 2 && !opts.pos) return null; vol *= top - pri >= 2 ? 0.25 : 0.5; }   // under a more important sound: quieter, or not at all
    const prev = mix.last.get(ev) || 0, gap = now - prev; mix.last.set(ev, now);
    if (gap < 90) return null; if (gap < 400) vol *= 0.35 + 0.65 * (gap / 400);   // the same sound in quick succession ramps instead of stacking
    vol /= Math.sqrt(Math.max(1, mix.hold.length));
    if (!opts.pos) mix.hold.push({ pri, until: now + (SFX_RING[ev] ?? 250) });
    return audio.play(ev, opts.rate != null ? { ...opts, volume: vol } : { ...opts, rate: 0.95 + Math.random() * 0.1, volume: vol * (0.92 + Math.random() * 0.16) });
  } catch { return null; } };
  const jitter = (lo = 0.92, hi = 1.08) => lo + Math.random() * (hi - lo);
  function updateEngines(eb, meE) {
    if (!audio) return;
    if (THEME_ALL.AUDIO?.engine === false) { for (const [, h] of engines) h.stop(); engines.clear(); return; }   // R5h: a theme can switch the constant engine hum off
    engineOrder.length = 0;
    const mx = meE ? meE.x : camera.position.x, mz = meE ? meE.z : camera.position.z;
    for (const id in eb) engineOrder.push(id);
    engineOrder.sort((a, b) => (a === myId ? -1 : b === myId ? 1 : (eb[a].x - mx) ** 2 + (eb[a].z - mz) ** 2 - ((eb[b].x - mx) ** 2 + (eb[b].z - mz) ** 2)));
    for (let i = 0; i < engineOrder.length; i++) {
      const id = engineOrder[i], e = eb[id];
      let h = engines.get(id);
      if (i >= MAX_ENGINES) { if (h) { h.stop(); engines.delete(id); } continue; }
      const local = id === myId;
      if (!h || h.ended) { h = audio.loop("engine_loop", local ? { volume: 0.3 } : { volume: 0.22, pos: [e.x, e.y + 0.4, e.z], maxDist: 45 }); if (!h) continue; engines.set(id, h); }
      const ratio = Math.min(1.4, Math.abs(e.speed) / PHYS.maxSpeed);
      h.setRate(0.7 + 0.8 * ratio + (e.rush ? 0.15 : 0));
      const k = karts.get(id), thr = Math.max(0, Math.min(1, 0.5 + (k ? k.accel : 0) * 0.08));
      if (local) h.setVolume(0.18 + 0.14 * ratio + 0.1 * thr); else h.setPosition([e.x, e.y + 0.4, e.z]);
    }
    for (const [id, h] of engines) if (!eb[id]) { h.stop(); engines.delete(id); }
  }
  let wasDraft = false;
  function localSounds(meE) {
    if (!audio || !meE) { if (driftLoop) { driftLoop.stop(); driftLoop = null; } return; }
    if (meE.drift && Math.abs(meE.speed) > 4) { if (!driftLoop || driftLoop.ended) driftLoop = audio.loop("drift", { volume: 0.35 }); }
    else if (driftLoop) { driftLoop.stop(); driftLoop = null; }
    if (meE.dt > lastDt && meE.dt > 0) sfx("coin", { volume: 0.4, rate: 0.9 + meE.dt * 0.18 });   // charge tier reached
    lastDt = meE.dt;
    if (meE.draft && !wasDraft) sfx("heal", { volume: 0.3, rate: 1.4 });                       // slipstream caught
    wasDraft = meE.draft;
    if (meE.cp !== lastCp) { if (lastCp >= 0 && meE.lap === lastLapSeen) sfx("checkpoint", { volume: 0.4, rate: jitter() }); lastCp = meE.cp; }
    lastLapSeen = meE.lap;
  }
  function stopLoops() { for (const h of engines.values()) h.stop(); engines.clear(); if (driftLoop) { driftLoop.stop(); driftLoop = null; } }

  // ---- help + tips (first race only; touch texts on phones) ----
  const tipsShown = new Set();
  const T = (key) => t(touch && has(key + "_touch") ? key + "_touch" : key);
  // 11/10 message diet: only two tips survive (drift, items); everything else the HUD already shows (item box, plume,
  // speed tag) or the race teaches by itself
  const TIPS_KEEP = new Set(["tip_drift", "tip_item"]);
  const tip = (key) => { if (!TIPS_KEEP.has(key) || tipsShown.has(key) || smoke || onboard?.active) return; tipsShown.add(key); ui.toast(T(key), { ms: 3000, lane: 1 }); };
  let helpOpen = false;
  /** 11/10 help card: one line per control, the cup computed from CUP (it used to promise 3 tracks / a night race) */
  function helpHtml() {
    const zh = lang === "zh", K = (k) => `<kbd>${k}</kbd>`;
    const cupList = CUP.slice(0, SERIES_RACES).map((c) => `${pick2(TRACKS[c.track]?.name)}${c.mirror ? (zh ? "·镜像" : " · mirror") : ""}${c.time && c.time !== "day" ? "·" + t("tod_" + c.time) : ""}`).join(" → ");
    if (touch) return `<h1>${esc(trackName())}</h1><p>${esc(pitch())}</p><dl class="au-help"><dt>${zh ? "驾驶" : "Drive"}</dt><dd>${T("help_drive")}</dd><dt>${zh ? "漂移" : "Drift"}</dt><dd>${T("help_drift")}</dd><dt>${zh ? "道具" : "Items"}</dt><dd>${T("help_items")}</dd><dt>${zh ? "本杯赛" : "Cup"}</dt><dd>${esc(cupList)}</dd></dl>`;
    const rows = zh ? [
      ["驾驶", `${K("W")}${K("↑")} 油门　${K("S")}${K("↓")} 刹车　${K("A")}${K("D")} 转向　${K("R")} 回到赛道`],
      ["漂移", `弯道按住 ${K("Space")}，加速条 <span class="c" style="background:#5ec8ff"></span>蓝 → <span class="c" style="background:#ffa33a"></span>橙 → <span class="c" style="background:#c77dff"></span>紫，松开就加速`],
      ["连喷", `松开后马上再点 ${K("Space")}：小喷；连点两次：双喷`],
      ["特技", `跳台腾空时点 ${K("Space")}，落地加速更长`],
      ["道具", `穿过道具箱拿道具，按 ${K("E")} 使用`],
      ["起步", `倒数到 1 时按油门：火箭起步（太早会打滑）`],
      ["本杯赛", `${esc(cupList)}　积分 10-8-6-5-4-3-2-1`],
    ] : [
      ["Drive", `${K("W")}${K("↑")} throttle　${K("S")}${K("↓")} brake　${K("A")}${K("D")} steer　${K("R")} back on track`],
      ["Drift", `hold ${K("Space")} in a turn — blue → orange → purple, release to boost`],
      ["Spurt", `tap ${K("Space")} right after the boost (twice: double spurt)`],
      ["Tricks", `tap ${K("Space")} in the air off a ramp`],
      ["Items", `drive through item boxes, ${K("E")} to use`],
      ["Start", `throttle on “1” for a rocket start`],
      ["Cup", `${esc(cupList)} · points 10-8-6-5-4-3-2-1`],
    ];
    return `<h1>${esc(trackName())}</h1><p>${esc(pitch())}</p><dl class="au-help">${rows.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("")}</dl>`;
  }
  // 11/10 d: the help is a SYSTEM sheet (paper): five lines, closed by the player (× or the button), never on a timer
  function showHelp() {
    if (document.querySelector(".sys-veil.help")) return;
    helpOpen = true;
    const zh = lang === "zh", K = (k) => `<kbd>${k}</kbd>`;
    const rows = touch ? [[zh ? "驾驶" : "Drive", zh ? "自动加速 · 左侧转向" : "auto throttle · steer left"], [zh ? "漂移" : "Drift", zh ? "弯道按住漂移键" : "hold the drift key in turns"], [zh ? "道具" : "Items", zh ? "点道具键" : "tap the item key"]]
      : [[zh ? "驾驶" : "Drive", `${K("W")}${K("A")}${K("S")}${K("D")}`], [zh ? "漂移" : "Drift", `${zh ? "弯道按住" : "hold"} ${K("Space")} <span class="dot" style="background:#5ec8ff"></span><span class="dot" style="background:#ffa33a"></span><span class="dot" style="background:#c77dff"></span>`],
        [zh ? "特技" : "Trick", `${zh ? "空中点" : "in the air"} ${K("Space")}`], [zh ? "道具" : "Items", K("E")], [zh ? "复位" : "Reset", K("R")]];
    const v = document.createElement("div"); v.className = "sys-veil help";
    v.innerHTML = `<div class="sys-sheet" role="dialog" aria-modal="true"><button class="x" aria-label="close">${UI_ICON.close}</button><h2>${esc(trackName())}</h2><p class="sub">${zh ? "操作" : "Controls"}</p><dl>${rows.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("")}</dl><div class="act"><button class="sys-btn primary">${zh ? "好的" : "Got it"}</button></div></div>`;
    const close = () => { v.remove(); helpOpen = false; sfx("ui_click", { volume: 0.5 }); app.renderer.domElement.focus(); };
    v.querySelector(".x").addEventListener("click", close); v.querySelector(".sys-btn").addEventListener("click", close);
    v.addEventListener("click", (e) => { if (e.target === v) close(); });
    document.body.appendChild(v);
  }


  // ---- telemetry (T36) ----
  let firstAction = false, perfT = 0, perfFrames = 0, perfSec = 0, perfSecFrames = 0, perfWin = [], badWindows = 0, sinceLoad = 0;
  const firstCore = (action) => { if (firstAction) return; firstAction = true; track("first_core_action", { action, race: raceNumber, t_since_go: goAt >= 0 ? +(clock - goAt).toFixed(1) : null }); };
  window.addEventListener("error", (e) => track("error_occurred", { msg: String(e.message || "").slice(0, 200), src: String(e.filename || "").split("/").pop(), line: e.lineno }));
  window.addEventListener("unhandledrejection", (e) => track("error_occurred", { msg: String(e.reason?.message || e.reason || "").slice(0, 200), src: "promise" }));
  // 11/12: WHERE things go wrong — the track position (metres from the start) rides on every perf sample, a reset and a
  // frame hitch (a single frame over 80 ms while racing, at most one report per 3 s), so the data page can mark the spots
  const atM = () => { const me = karts.get(myId); if (!me || !TRACK?.L) return null; locate(me.x, me.z, _atL); return Math.round(_atL.s * TRACK.L); };
  const _atL = {}; let hitchAt = 0;
  // 11/12 e: WHY a frame hitched — what changed since the frame before: new shader programs (a compile), new textures /
  // geometries (GPU uploads), the JS heap shrinking (a garbage collection), a long task the browser saw, the frame's draw calls
  const HP = { prog: 0, tex: 0, geo: 0, heap: 0, lt: 0 }; let longT = 0;
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) longT = Math.max(longT, e.duration); }).observe({ type: "longtask", buffered: false }); } catch { /* Safari: no longtask */ }
  // 11/12 f: Chrome's long-animation-frame entries name the script that held the frame (function + file:position), and
  // split the frame into script / style+layout / render time — the 11/12 hitches were ~90 ms long tasks with no compile / GC
  const loafs = [];
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) { const sc = (e.scripts || []).slice().sort((a, b) => b.duration - a.duration)[0], end = e.startTime + e.duration;
      loafs.push({ start: e.startTime, duration: e.duration, block: e.blockingDuration, render: e.renderStart ? Math.round(end - e.renderStart) : null, layout: e.styleAndLayoutStart ? Math.round(end - e.styleAndLayoutStart) : null,
        script: sc ? `${sc.invoker || sc.invokerType || ""} ${sc.sourceFunctionName || ""} ${(sc.sourceURL || "").split("/").pop()}:${sc.sourceCharPosition ?? ""}`.trim().slice(0, 140) : null, script_ms: sc ? Math.round(sc.duration) : null, forced_layout_ms: sc ? Math.round(sc.forcedStyleAndLayoutDuration || 0) : null }); if (loafs.length > 24) loafs.shift(); } }).observe({ type: "long-animation-frame", buffered: false }); } catch { /* not Chrome */ }
  function hitchNow() { const i = app.renderer.info; return { prog: i.programs?.length ?? 0, tex: i.memory?.textures ?? 0, geo: i.memory?.geometries ?? 0, heap: performance.memory ? performance.memory.usedJSHeapSize / 1048576 : 0 }; }
  function hitchPrev() { const n = hitchNow(); HP.prog = n.prog; HP.tex = n.tex; HP.geo = n.geo; HP.heap = n.heap; longT = 0; }
  function hitchWhy() { const n = hitchNow(), i = app.renderer.info; return { d_prog: n.prog - HP.prog, d_tex: n.tex - HP.tex, d_geo: n.geo - HP.geo, gc_mb: HP.heap && n.heap ? Math.max(0, Math.round(HP.heap - n.heap)) : null, heap_mb: n.heap ? Math.round(n.heap) : null, long_ms: longT ? Math.round(longT) : null, calls: i.render?.calls ?? null }; }
  function samplePerf(dt) {
    if (dt > 0.08 && raceState === "racing" && sinceLoad > 10 && clock - hitchAt > 3) { hitchAt = clock; const me = karts.get(myId); let near = 0; if (me) for (const k of karts.values()) if (k !== me && Math.hypot(k.x - me.x, k.z - me.z) < 30) near++;
      const rec = { ms: Math.round(dt * 1000), at_m: atM(), race: raceNumber, tod: todName, mirror: !!TRACK.mirror, near, quality: tier, ...hitchWhy() }, t1 = performance.now(), from = t1 - dt * 1000 - 120;
      // the long-animation-frame entry of that frame arrives a moment later: report after 0.4 s with the longest one in the window
      setTimeout(() => { let L = null; for (const e of loafs) if (e.start >= from && e.start <= t1 + 20 && (!L || e.duration > L.duration)) L = e;
        if (L) Object.assign(rec, { loaf_ms: Math.round(L.duration), loaf_render: L.render, loaf_layout: L.layout, loaf_script: L.script, loaf_script_ms: L.script_ms, loaf_forced_layout: L.forced_layout_ms });
        track("frame_hitch", rec); }, 400); }
    hitchPrev();
    sinceLoad += dt; perfT += dt; perfFrames++; perfSec += dt; perfSecFrames++;
    if (perfSec >= 1) { perfWin.push(perfSecFrames / perfSec); perfSec = 0; perfSecFrames = 0; }
    if (perfWin.length >= 5) {
      const avg = perfWin.reduce((a, b) => a + b, 0) / perfWin.length;
      // auto quality: two slow 5-second windows in a row → one tier down (never up by itself)
      if (cfg.quality === "auto" && sinceLoad > 8 && raceState === "racing" && goAt >= 0 && clock - goAt > 8 && finishCam <= 0 && tier !== "low" && avg < (touch ? 27 : 48)) {   // 11/12 f: only while racing (the 11/12 test dropped high → medium in the kart picker, before the race)
        if (++badWindows >= 2) { const from = tier; applyQuality(tier === "high" ? "medium" : "low"); badWindows = 0; track("quality_changed", { from, to: tier, fps: Math.round(avg), auto: true }); }
      } else badWindows = 0;
      perfWin = [];
    }
    if (perfT >= 10) {
      const info = app.renderer.info.render;
      fpsLog.push(Math.round(perfFrames / perfT)); if (fpsLog.length > 120) fpsLog.shift();
      track("perf_sampled", { fps: Math.round(perfFrames / perfT), quality: tier, calls: info.calls, tris: info.triangles, ping: net.latencyMs, karts: karts.size, portrait: portrait(), at_m: raceState === "racing" ? atM() : null, tod: todName });
      perfT = 0; perfFrames = 0;
    }
  }

  // ---- per-frame state ----
  let camYawV = 0, camRoll = 0, camRollV = 0, camWhy = "", camGrade = 0, camAir = 0, camRail = 0, camTop = 0, camTopHold = 0, camBlockT = 0, camArm = 1, camShot = null, fovShot = 0;
  const _shotCam = new THREE.Vector3(), _shotLook = new THREE.Vector3(), camPosV = new THREE.Vector3(), camLookV = new THREE.Vector3(), _nz = new THREE.Vector3();
  /** Critically damped spring (Game Programming Gems 4 ch. 1.10 — the same as Unity's SmoothDamp): frame-rate
   *  independent, no overshoot. Returns { x, v } for scalars; damp3 does it per axis in place for vectors. */
  function smoothDamp(x, target, v, smoothTime, dt) {
    const o = 2 / Math.max(1e-4, smoothTime), k = o * dt, e = 1 / (1 + k + 0.48 * k * k + 0.235 * k * k * k), c = x - target, t = (v + o * c) * dt;
    return { v: (v - o * t) * e, x: target + (c + t) * e };
  }
  function damp3(cur, target, vel, smoothTime, dt) { for (const a of ["x", "y", "z"]) { const r = smoothDamp(cur[a], target[a], vel[a], smoothTime, dt); cur[a] = r.x; vel[a] = r.v; } }
  /** R5 camera director: one timed shot at a time; a higher priority replaces a lower one (0.3 s cooldown between). */
  let shotEndAt = -9, bigShotEnd = -9;
  function shot(kind, dur, prio = 1, dir) {
    // 11/10 g camera rules (racing-game practice — Mario Kart / Forza / Cinemachine chase cams): while the player is in
    // control the camera only FOLLOWS — no timed shots, no orbit, no cut to a top-down view; framing, horizon and
    // distance change slowly and within small limits. Cinematic shots belong to moments without control (grid intro,
    // finish orbit, podium).
    if (CAM_RULES.noShotsWhileRacing && raceState === "racing") return;
    const now = performance.now() / 1000;
    if (camShot && camShot.prio > prio) return;
    if (!camShot && now - shotEndAt < 0.3) return;
    if (prio <= 1 && now - bigShotEnd < 1.5) return;   // shot budget: let a big shot breathe before small ones again
    // 180° rule: side shots stay on the OUTSIDE of the coming bend, so screen direction never flips mid-move
    if (dir == null) { const me = lastEnts[myId]; let k = 0; if (me) { const L0 = locate(me.x, me.z, {}); for (let m = 10; m <= 60; m += 10) k += curvatureAt(L0.s + m / TRACK.L); } dir = k ? -Math.sign(k) : camShot?.dir ?? 1; }
    camShot = { kind, dur, prio, dir, t: 0 }; shotEndAt = now + dur; if (prio >= 2) bigShotEnd = now + dur;
  }
  const _topCam = new THREE.Vector3(), _topLook = new THREE.Vector3(), _cb = new THREE.Vector3();
  /** R5: is the chase camera's line to the kart cut by the terrain or a building (occluder boxes)? Samples every 1.5 m. */
  function chaseBlocked(me, target) {
    const x0 = me.x, y0 = me.y + 1.1, z0 = me.z, dx = target.x - x0, dy = target.y - y0, dz = target.z - z0, len = Math.hypot(dx, dy, dz), n = Math.max(2, Math.ceil(len / 1.5));
    for (let i = 1; i <= n; i++) {
      const f = i / n; _cb.set(x0 + dx * f, y0 + dy * f, z0 + dz * f);
      const gy = groundY(_cb.x, _cb.z); if (gy > _cb.y - 0.4) { camWhy = `ground ${gy.toFixed(1)}>${_cb.y.toFixed(1)} at ${_cb.x.toFixed(0)},${_cb.z.toFixed(0)}`; return (i - 1) / n; }
      for (const e of occluders) for (const b of e.boxes) if (b.containsPoint(_cb) && b.max.y - b.min.y > 2.5 && b.max.y - b.min.y < 40) { camWhy = `box ${(e.mesh || e.ims?.[0])?.geometry?.type} h${(b.max.y - b.min.y).toFixed(1)}`; return (i - 1) / n; }
    }
    return 1;
  }
  // 11/12 d: the intro / finish moves fly round the kart — a pillar, a wall or a palm on that circle pulls the camera in
  // towards the kart (smoothly; out again slowly), the same spring-arm idea as the chase camera
  let cinArm = 1, cinN = 0, cinFree = 1, cinKey = "", cinUse = -9; const cinList = [], _cinHits = []; const _cinRay = new THREE.Raycaster(), _cinO = new THREE.Vector3(), _cinD = new THREE.Vector3();
  // the real meshes of the whole scene (not karts), not the occluder boxes (the START gantry's pillars are not occluders): a ray from the helmet to the
  // lens, every 2nd frame, only while a move is on; effects (transparent / points / lines / sprites) never block
  function cinRay(me, target) {
    _cinO.set(me.x, me.y + 1.1, me.z); _cinD.subVectors(target, _cinO); const len = _cinD.length(); if (len < 0.6) return 1;
    _cinRay.set(_cinO, _cinD.multiplyScalar(1 / len)); _cinRay.far = len + 0.8;
    // 11/12 e: the whole-scene ray cost ~20 fps in the finish move (2 M triangles) — now a list built once per track
    // (solid meshes, not karts / effects / the ground), each tested against its world box first, triangles only on a box hit
    if (cinKey !== trackKey || clock - cinUse > 1) { cinKey = trackKey; cinList.length = 0; scene.updateMatrixWorld(); scene.traverse((o) => { if (!o.isMesh || o.isSprite) return; const m = Array.isArray(o.material) ? o.material[0] : o.material; if (m?.transparent) return; for (let p = o; p; p = p.parent) if (p.userData.isKart) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); const b = new THREE.Box3(); if (o.isInstancedMesh) { o.computeBoundingBox?.(); b.copy(o.boundingBox || o.geometry.boundingBox); } else b.copy(o.geometry.boundingBox); b.applyMatrix4(o.matrixWorld);
      const sx = b.max.x - b.min.x, sz = b.max.z - b.min.z; if (!o.isInstancedMesh && (sx > 160 || sz > 160)) return; cinList.push({ o, b }); }); }
    cinUse = clock; let best = Infinity; _cinHits.length = 0;
    for (const c of cinList) { if (!_cinRay.ray.intersectsBox(c.b)) continue; let v = true; for (let p = c.o; p; p = p.parent) if (!p.visible) { v = false; break; } if (!v) continue;
      c.o.raycast(_cinRay, _cinHits); }
    for (const h of _cinHits) if (h.distance >= 0.5 && h.distance < best) best = h.distance;
    return best === Infinity ? 1 : Math.max(0, (best - 0.8) / len);
  }
  function cinFit(me, target, dt) {
    if ((cinN++ & 1) === 0) cinFree = cinRay(me, target);
    const free = Math.min(chaseBlocked(me, target), cinFree), full = Math.max(0.1, Math.hypot(target.x - me.x, target.y - me.y - 1.1, target.z - me.z)), want = free < 1 ? Math.max(Math.min(1, 2.4 / full), free * 0.85) : 1;
    cinArm += (want - cinArm) * Math.min(1, dt * (want < cinArm ? 14 : 2));
    if (cinArm < 0.999) { const x0 = me.x, y0 = me.y + 1.1, z0 = me.z; target.set(x0 + (target.x - x0) * cinArm, y0 + (target.y - y0) * cinArm, z0 + (target.z - z0) * cinArm); }
  }
  const director = createDirector({ rules: CAM_RULES, cam: CAM, enabled: DEV });   // 11/11 导演台 (Shift+C, this machine / ?dev=1)
  let camTunnelWas = false, camTunnelT = 0;
  const _TL = {}, camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), camTarget = new THREE.Vector3(), lookTarget = new THREE.Vector3(), specPos = {}, LW = {};
  // ---- ghost (Race Cup): your best lap on this track, replayed as a see-through kart (kept in this browser) ----
  const ghost = { rec: [], t0: 0, lap: -1, best: null, key: "", mesh: null, lastAt: 0 };
  const ghostKey = () => `kart-ghost-v1110-${location.pathname.split("/games/")[1]?.split("/")[0] || "game"}-${lastRace?.trk ?? 0}-${lastRace?.mir ? "m" : "n"}`;
  function ghostLoad() { const k = ghostKey(); if (k === ghost.key) return; ghost.key = k; try { ghost.best = JSON.parse(localStorage.getItem(k) || "null"); } catch { ghost.best = null; } }
  function ghostMesh() {
    if (ghost.mesh) return ghost.mesh;
    const g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ color: 0x7fe3ff, transparent: true, opacity: 0.35, depthWrite: false });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.6, 2.3), m); body.position.y = 0.55; g.add(body);
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 0.9), m); top.position.set(0, 1.05, -0.2); g.add(top);
    g.visible = false; scene.add(g); return (ghost.mesh = g);
  }
  function ghostFrame(meE, now) {
    const on = !!lastRace?.ni && raceState === "racing" && meE && !meE.fin;
    if (!on) { if (ghost.mesh) ghost.mesh.visible = false; return; }
    ghostLoad();
    if (meE.lap !== ghost.lap) { ghost.lap = meE.lap; ghost.prev = ghost.rec; ghost.rec = []; ghost.t0 = now; }   // a new lap starts: record afresh, replay from 0
    const t = now - ghost.t0;
    if (now - ghost.lastAt > 0.1) { ghost.lastAt = now; const k = karts.get(myId); if (k) ghost.rec.push([+t.toFixed(2), +k.x.toFixed(2), +k.y.toFixed(2), +k.z.toFixed(2), +k.yaw.toFixed(3)]); }
    const P = ghost.best?.pts, g = ghostMesh();
    if (!P || P.length < 2 || meE.lap < 1) { g.visible = false; return; }
    let i = 0; while (i < P.length - 2 && P[i + 1][0] < t) i++;
    const a = P[i], b = P[i + 1], u = Math.max(0, Math.min(1, (t - a[0]) / Math.max(0.001, b[0] - a[0])));
    g.visible = t <= P[P.length - 1][0];
    g.position.set(a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, a[3] + (b[3] - a[3]) * u); g.rotation.y = lerpAngle(a[4], b[4], u);
  }
  /** A finished lap in Race Cup: becomes the ghost if it beats the stored best (per track, in this browser). */
  function ghostLap(time) {
    const rec = ghost.rec.length >= 20 ? ghost.rec : ghost.prev || [];   // the lap event may land just after the lap counter moved
    if (!lastRace?.ni || rec.length < 20) return;
    ghostLoad();
    if (ghost.best && ghost.best.time <= time) return;
    ghost.best = { time, at: Date.now(), pts: rec.slice() };
    try { localStorage.setItem(ghost.key, JSON.stringify(ghost.best)); } catch { /* storage full / private mode */ }
    ui.toast(t("ghost_new", { time: fmtTime(time) }), { ms: 1800, kind: "good" });
  }
  let podFx = 0;
  let rushAmt = 0, boostKick = 0; let camYaw = 0, camInit = false, fov = 64, raceNumber = 0, goAt = -1, clock = 0, finishCam = 0, finYaw = 0, lobbyTagKey = "", introT = 0;
  // starting lineup (countdown): a strip of every driver on the grid, front row first
  const lineupEl = css(document.createElement("div"), "position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:39;display:none;gap:6px;flex-wrap:wrap;justify-content:center;max-width:94vw;pointer-events:none");
  document.body.appendChild(lineupEl);
  function showLineup(on) {
    if (!on) { lineupEl.style.display = "none"; return; }
    const rows = [...karts.entries()].map(([id, k]) => ({ id, k, e: lastEnts[id] })).filter((r) => r.e).sort((a, b) => (a.e.rk || 99) - (b.e.rk || 99));
    lineupEl.innerHTML = rows.map(({ id, k }, i) => `<div class="au-grid${id === myId ? " me" : ""}" style="gap:6px;animation:kIn .35s ${i * 0.08}s both"><b style="opacity:.7">${i + 1}</b><span style="width:9px;height:9px;flex:none;border-radius:50%;background:${hex(k.color ?? 0xffffff)}"></span>${esc(nameOf(id))}</div>`).join("");
    lineupEl.style.display = "flex";
  }
  { const st2 = document.createElement("style"); st2.textContent = "@keyframes kIn{from{opacity:0;transform:translateY(14px) scale(.9)}to{opacity:1;transform:none}}"; document.head.appendChild(st2); }
  // finish slow motion (GDD §11): 0.5 s of the world at 30 % speed, then the render clock catches up (snapshot buffer ≈ 1.3 s)
  const SLOW = { dur: 500, rate: 0.3, catchUp: 0.6 };
  const FIN_T = 30;
  // 11/12 e: the WAITING card — once you are past the line (the kart coasts, nothing to drive): your place and time, the
  // time the others have left, and the finish order filling in live; it goes when the results come
  const finList = []; let waitEl = null, waitKey = "";
  function waitCard(show, r, me) {
    if (!show) { if (waitEl && waitEl.style.display !== "none") waitEl.style.display = "none"; waitKey = ""; return; }
    if (!waitEl) { waitEl = document.createElement("div"); waitEl.style.cssText = "position:fixed;left:50%;bottom:calc(9vh + 18px);transform:translateX(-50%);z-index:12;pointer-events:none;min-width:260px;max-width:min(92vw,380px);padding:14px 18px 12px;border-radius:16px;background:rgba(14,20,32,.82);backdrop-filter:blur(6px);color:#fff;font:600 14px/1.35 system-ui,sans-serif;box-shadow:0 8px 28px rgba(0,0,0,.35);text-align:left"; document.body.appendChild(waitEl); }
    if (DEV && devFlag("__waitDemo") && !finList.length) finList.push({ id: "x1", name: "Chuggs", rank: 1, time: 123.17 }, { id: myId, name: "", rank: 2, time: 124.34 }, { id: "x3", name: "Aladdin", rank: 3, time: 126.13 });
    const mine = finList.find((f) => f.id === myId), left = r.cutoff != null ? Math.max(0, Math.ceil(r.cutoff)) : null, on = Object.values(lastEnts).filter((e) => !e.fin).length;
    const key = `${finList.length}|${left}|${on}`; waitEl.style.display = "block"; if (key === waitKey) return; waitKey = key;
    const rows = finList.slice().sort((a, b) => a.rank - b.rank).slice(0, 8).map((f) => `<div style="display:flex;gap:10px;padding:3px 0;${f.id === myId ? "color:#ffd23f" : "opacity:.92"}"><b style="width:22px">${f.rank}</b><span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${f.id === myId ? t("wait_you") : esc(f.name || "")}</span><span style="font-variant-numeric:tabular-nums">${fmtTime(f.time)}</span></div>`).join("");
    waitEl.innerHTML = `<div style="font-size:18px;font-weight:800;margin-bottom:2px">${t("wait_title", { rank: mine ? ordText(mine.rank) : "" })}${mine ? ` <span style="font-weight:600;opacity:.8;font-size:14px">${fmtTime(mine.time)}</span>` : ""}</div>`
      + `<div style="opacity:.8;margin-bottom:8px">${[left != null ? t("wait_left", { t: left }) : "", on ? t("wait_racing", { n: on }) : ""].filter(Boolean).join(" · ")}</div>`
      + `<div style="border-top:1px solid rgba(255,255,255,.14);padding-top:6px">${rows}</div>`;
  }
  // 11/12 d: cinematic bars (letterbox) over the intro and the finish move; they slide off at GO / when the results come
  let cineEl = null, cineOn = false;
  function cine(on) { if (on === cineOn) return; cineOn = on; if (!cineEl) { cineEl = document.createElement("div"); cineEl.innerHTML = '<i style="top:0"></i><i style="bottom:0"></i>'; cineEl.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:3"; for (const b of cineEl.children) b.style.cssText += ";position:absolute;left:0;right:0;height:9vh;background:#000;transition:transform .45s cubic-bezier(.3,.7,.2,1)"; document.body.appendChild(cineEl); }
    const [t0, b0] = cineEl.children; t0.style.transform = on ? "none" : "translateY(-100%)"; b0.style.transform = on ? "none" : "translateY(100%)"; }
  let slowLeft = 0, slowLag = 0, lastReal = 0, fovPunch = 0, slowRate = SLOW.rate;
  /** Hit stop: the world freezes for a few frames on a hit you give or take (impact). */
  let combo = 0, comboAt = 0;   // perfect moves in a row (rocket start, perfect / double spurt, trick, purple drift)
  const hitStop = (ms) => { if (smoke || slowLeft > 0) return; slowRate = 0.05; slowLeft = ms; };
  const posOf = (id) => { const k = karts.get(id); return k ? [k.x, k.y + 0.6, k.z] : null; };
  const nameOf = (id) => karts.get(id)?.name || "";
  let rouletteT = 0, driftSeen = false, coachShown = false;
  const coach = (() => {
    const d = document.createElement("div");
    d.style.cssText = "position:fixed;left:50%;top:66%;transform:translate(-50%,-50%) scale(.8);z-index:20;pointer-events:none;opacity:0;transition:opacity .2s, transform .2s;text-align:center;color:#fff;font:800 22px system-ui,sans-serif;text-shadow:0 2px 8px rgba(0,0,0,.6)";
    d.innerHTML = touch ? `<div style="display:inline-block;padding:14px 26px;border-radius:999px;border:3px solid #5ec8ff;background:rgba(10,12,20,.55);font-size:26px">${t("coach_touch")}</div>`
      : `<div><kbd style="min-width:150px;height:48px;font-size:20px !important">Space</kbd></div><div class="au-toastline" style="margin-top:10px">${t("coach")}</div>`;
    document.body.appendChild(d); return d;
  })();
  // 11/10 h: first races — an interactive walk-through in the first ~10 s after GO: ONE action at a time ("press W"),
  // the keycap lights up while you hold it, a tick + sound when you did it, then the next one. Each step gives up after
  // a few seconds so the whole thing never takes longer than ~12 s. First race of a player's first 3 visits.
  const onboard = (() => {
    const zh = lang === "zh";
    const KC = (k, id) => `<kbd data-k="${id || k}" style="min-width:52px;height:46px;font-size:17px !important;transition:transform .08s,filter .08s">${k}</kbd>`;
    const BT = (x) => `<span data-k="btn" style="display:inline-block;padding:9px 18px;border-radius:999px;background:#30D5E0;color:#1F2E3A;font-weight:900;font-size:17px">${x}</span>`;
    // [keys html, prompt, done(meE, keys) → bool, timeout s, key codes that light the caps]
    const steps = touch ? [
      [BT("◀ ▶"), zh ? "按住左右键转个弯" : "Hold ◀ or ▶ to steer", (e) => Math.abs(e.steer || 0) > 0.3, 3.5],
      [BT(zh ? "漂移" : "DRIFT"), zh ? "按住「漂移」，松开就加速" : "Hold DRIFT, release to boost", (e) => !!e.drift, 4],
      [BT(zh ? "道具" : "ITEM"), zh ? "拿到道具了！点「道具」用掉它" : "Got an item! Tap ITEM to use it", (e, k, used) => used, 6, [], (e) => !!e.item],
      [BT("⟳"), zh ? "开出赛道了？点 ⟳ 回到赛道" : "Off the road? Tap ⟳ to get back", (e, k, used, reset) => reset, 6, [], (e) => !!e.surf && !e.air],
    ] : [
      [KC("W", "KeyW") + KC("↑", "ArrowUp"), zh ? "按住 W 加速" : "Hold W to accelerate", (e, k) => k.has("KeyW") || k.has("ArrowUp"), 3, ["KeyW", "ArrowUp"]],
      [KC("A", "KeyA") + KC("D", "KeyD"), zh ? "按 A / D 转向" : "Press A / D to steer", (e, k) => k.has("KeyA") || k.has("KeyD") || k.has("ArrowLeft") || k.has("ArrowRight"), 3, ["KeyA", "KeyD", "ArrowLeft", "ArrowRight"]],
      [KC("Space", "Space"), zh ? "转弯时按住 Space 漂移，松开加速" : "Hold Space in a turn to drift, release to boost", (e) => !!e.drift, 4, ["Space"]],
      // 11/12 playtest: these two waited ~5 s at the start (no item yet, never off the road) and nobody did them — now each
      // waits for its moment: the first item in hand, the first time off the road (≤ 90 s), then gives 6 s to try it
      [KC("E", "KeyE"), zh ? "拿到道具了！按 E 用掉它" : "Got an item! Press E to use it", (e, k, used) => used, 6, ["KeyE"], (e) => !!e.item],
      [KC("R", "KeyR"), zh ? "开出赛道了？按 R 回到赛道" : "Off the road? Press R to get back", (e, k) => k.has("KeyR"), 6, ["KeyR"], (e) => !!e.surf && !e.air],
    ];
    const d = document.createElement("div");
    d.style.cssText = "position:fixed;left:50%;top:24%;transform:translate(-50%,-50%) scale(.92);z-index:21;pointer-events:none;opacity:0;transition:opacity .2s,transform .2s;text-align:center;color:#fff;font:800 20px system-ui,sans-serif;text-shadow:0 2px 8px rgba(0,0,0,.6)";
    document.body.appendChild(d);
    const held = new Set(), ever = new Set();
    addEventListener("keydown", (e) => { held.add(e.code); ever.add(e.code); }, true);
    addEventListener("keyup", (e) => held.delete(e.code), true);
    let armed = false, running = false, i = -1, stepT = 0, doneT = 0, used = false, doneHit = false, waitT = 0, waitDone = false, resetHit = false;
    const render = () => {
      const [keys, txt] = steps[i];
      d.innerHTML = `<div style="display:inline-flex;flex-direction:column;align-items:center;gap:10px"><div>${keys}</div><div data-t="1" style="padding:7px 16px;border-radius:999px;background:rgba(12,18,28,.55);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)">${txt}</div><div style="display:flex;gap:6px">${steps.map((_, j) => `<i style="width:7px;height:7px;border-radius:50%;background:${j < i ? "#7CE38B" : j === i ? "#30D5E0" : "rgba(255,255,255,.35)"}"></i>`).join("")}</div></div>`;
      d.style.opacity = "1"; d.style.transform = "translate(-50%,-50%) scale(1)";
    };
    const next = () => { if (i >= 0 && i < steps.length) track("onboarding_step", { step: i, done: doneHit, t: +stepT.toFixed(1), touch: !!touch }); doneHit = false; i++; stepT = 0; doneT = 0; ever.clear(); for (const k of held) ever.add(k); used = false; waitT = 0; waitDone = false; resetHit = false; if (i >= steps.length) { running = false; d.style.opacity = "0"; return; } if (steps[i][5]) d.style.opacity = "0"; else render(); };
    return {
      get active() { return running; },
      start() {   // on the countdown: arm (the walk-through itself starts at GO)
        if (armed || smoke) return; let n = 0; try { n = +(localStorage.getItem("kart.onboard.n") || 0); } catch { /* private */ }
        if (n >= 3) return; armed = true; try { localStorage.setItem("kart.onboard.n", String(n + 1)); } catch { /* private */ }
      },
      go() { if (!armed || running || i >= 0) return; running = true; next(); },
      used() { used = true; },
      reset() { resetHit = true; },
      frame(meE, dt) {
        if (!running || !meE) return;
        const st = steps[i], lit = st[4] || [];
        if (st[5] && !waitDone) {   // a step that waits for its moment (hidden until then, gives up after 90 s)
          waitT += dt; if (st[5](meE)) { waitDone = true; render(); ever.clear(); for (const k of held) ever.add(k); used = false; }
          else { d.style.opacity = "0"; if (waitT > 90) next(); return; }
        }
        stepT += dt;
        for (const el of d.querySelectorAll("kbd[data-k]")) { const on = held.has(el.dataset.k); el.style.transform = on ? "translateY(2px) scale(.94)" : ""; el.style.filter = on ? "brightness(1.15) drop-shadow(0 0 8px #30D5E0)" : ""; }
        if (doneT > 0) { doneT -= dt; if (doneT <= 0) next(); return; }
        if (st[2](meE, ever, used, resetHit)) {   // done: green tick + sound, a short beat, then the next action
          const tl = d.querySelector("[data-t]"); if (tl) tl.innerHTML = `<span style="color:#7CE38B">✓</span> ${tl.textContent}`;
          for (const el of d.querySelectorAll("kbd,[data-k=btn]")) el.style.filter = "hue-rotate(80deg) brightness(1.1)";
          sfx("ui_confirm", { volume: 0.6 }); doneT = 0.55; doneHit = true; return;
        }
        if (stepT > st[3]) next();   // not done in time: move on (never block the race)
        void lit;
      },
    };
  })();
  const POPK = (c) => /^#(ff5|ff6|f44|e5|ff3|ff4)/i.test(c) || /ff5a5a|ff6b6b|ff4d4d/i.test(c) ? "coral" : /ffd|ffe|ffc|fd/i.test(c) ? "yellow" : "cyan";
  const popup = (text, color = "#ffffff", size = 28) => art.pop(text, POPK(String(color)), size);
  // "PERFECT" (optimization plan B): every timed move done right gets the same stamp and feeds the combo counter
  const PERFECT = new Set(["rocket", "spurt_p", "spurt2", "trick", "drift3", "land_p"]);
  const stamp = () => art.pop(t("perfect"), "yellow", 22);

  return {
    setAudio(a) { audio = a; try { synth = createSynth(a); } catch { synth = null; } try { if (!smoke) music = createBgm(a.ctx) || createMusic(a.ctx); } catch (e) { console.warn("music unavailable", e); } },
    get slowMo() { return slowLeft > 0 || slowLag > 0; },
    /** Render clock for the snapshot buffer: runs slow during the finish slow motion, then catches up. */
    renderTime(now) {
      const d = lastReal ? Math.min(100, now - lastReal) : 0; lastReal = now;
      if (slowLeft > 0) { slowLeft -= d; slowLag += d * (1 - slowRate); }
      else if (slowLag > 0) slowLag = Math.max(0, slowLag - d * SLOW.catchUp);
      return now - slowLag;
    },
    dispose: stopLoops,
    /** Smoke mode / lobby cover: steering (axes.x, right = +1) that follows the road, so the cover shows the race. */
    autoSteer() {
      const k = net.lastSnapshot?.state?.entities?.[myId]; if (!k) return 0; // newest server state: independent of the frame rate
      locate(k.x, k.z, LW);
      const P = trackPoint(LW.s + 14 / TRACK.L, specPos);
      let err = Math.atan2(P.x - k.x, P.z - k.z) - k.yaw; err = Math.atan2(Math.sin(err), Math.cos(err));
      return Math.max(-1, Math.min(1, -err * 2));
    },
    /** Steering assist (settings): a gentle pull along the road, weaker while the player steers hard. */
    assist(raw = 0) {
      if (!cfg.assist || raceState !== "racing") return 0;
      const me = net.lastSnapshot?.state?.entities?.[myId];
      if (!me || (me.f & 3) || (me.f & 512)) return 0;   // not while drifting or rushing
      const a = this.autoSteer() * 0.35;
      return Math.abs(raw) > 0.5 ? a * 0.3 : a;
    },
    /** Countdown: touch throttle only while DRIFT is held (rocket start), see touch.apply. */
    get countdown() { return raceState === "countdown"; },
    /** Extra inputs from the HUD (settings → reset). */
    extraInput(s) { if (pendingReset) { pendingReset = false; s.pressed = [...(s.pressed || []), "KeyR"]; } return s; },
    onWelcome(msg) {
      myId = msg.playerId;
      setTrackContext({ player: myId, device: touch ? "mobile" : "pc" });
      { let visits = 0; try { visits = +(localStorage.getItem("pg.visits") || 0) + 1; localStorage.setItem("pg.visits", String(visits)); } catch { /* private */ }
        setTrackContext({ version: BUILD });
        track("game_loaded", { load_ms: Math.round(performance.now()), device: touch ? "mobile" : "pc", quality: tier, style, lang, portrait: portrait(), w: window.innerWidth, h: window.innerHeight, dpr: devicePixelRatio, gpu: gpuName, visit: visits, build: BUILD }); }
      addEventListener("pagehide", () => track("session_end", { minutes: +((performance.now() - sessionT0) / 6e4).toFixed(1), races: series.races.size, rank: series.rank || null, fps: medianFps() }), { once: true });
      let seen = true; try { seen = localStorage.getItem("kart-help-seen") === "1"; localStorage.setItem("kart-help-seen", "1"); } catch { seen = helpShown; }
      if (!seen && !helpShown && !smoke) showHelp();
      helpShown = true;
    },
    onEvent(ev) {
      const mine = ev.id === myId;
      switch (ev.t) {
        case "mode": ui.toast(t(ev.noItems ? "mode_on_race" : "mode_on_items"), { ms: 2200 }); pickKey = ""; break;
        case "tune": onTune(ev); break;
        case "tune_saved": case "tune_reset": onTune(ev); break;
        case "go": { fovPunch = Math.max(fovPunch, 10); fx.shake?.(0.12); const me = lastEnts[myId], d = me ? driver(me.drv) : null, ents = Object.values(lastEnts); track("race_started", { race: raceNumber, kart: d ? ROSTER[d.kart]?.class || "" : "", humans: ents.filter((x) => !x.isBot).length, bots: ents.filter((x) => x.isBot).length, no_items: !!lastRace?.ni, mirror: !!TRACK.mirror, tod: todName }); } onboard.go(); showLineup(false); introT = 0; camInit = false; ui.countdownTick(t("go"), { go: true }); fx.screenFlash("#6dff8a", 160, 0.18); sfx("countdown_go", { volume: 0.9 }); goAt = clock; break;   // camInit = false: a CUT from the grid shot to the chase camera (blending swept the lens over / into the karts)
        case "countdown": ui.countdownTick(ev.n); sfx("countdown_tick", { volume: 0.8 }); if (raceNumber <= 1) onboard.start();
          if (ev.n === 1 && !smoke) ui.toast(t(touch ? "rocket_now_touch" : "rocket_now"), { ms: 1000, kind: "good" });   // the rocket-start window opens
          else if (raceNumber <= 1 && ev.n === 2) tip("tip_rocket");
          break;
        case "slip": if (mine) { popup(t("too_early"), "#ffb36b", 26); sfx("ui_error", { volume: 0.6 }); const p = posOf(ev.id); if (p) fx.smoke(p, { count: 10, color: 0xdddddd, size: 0.7, speed: 2, life: 0.8, alpha: 0.5 }); } break;
        case "lap": if (mine) track("lap_completed", { race: raceNumber, lap: ev.lap, time: ev.time, best: ev.best }); if (mine && ev.lap === RACE.laps - 1) shot("whip", 0.6, 1);   // 甩 into the final lap
          if (ev.lap === RACE.laps - 1 && finalSaid !== raceNumber) { finalSaid = raceNumber; say(line("final"), 3, "final"); }
          if (mine) ghostLap(ev.time);
          if (mine && ev.lap < RACE.laps) {
          const final = ev.lap === RACE.laps - 1;
          if (final) ui.banner(t("final_lap"), { sub: final ? t("final_lap_time", { time: fmtTime(ev.time) }) : t("lap_time", { lap: ev.lap, time: fmtTime(ev.time) }), kind: final ? "warn" : "", ms: 1800 });
          const p = posOf(myId); if (p) fx.sparkle(p, { color: 0xffd740, count: 24, speed: 4 });
          sfx("lap", { volume: 0.8 });
        } break;
        case "finish": { finList.push({ id: ev.id, name: ev.name, rank: ev.rank, time: ev.time });
          const p = posOf(ev.id);
          if (ev.rank === 1) { winTime = ev.time; say(cardLine(lastEnts[ev.id]?.ck, "win", { name: ev.name }) || line("win", { name: ev.name }), 3, ev.id === myId ? "win_you" : "win"); }
          else if (ev.rank === 2 && winTime != null && ev.time - winTime < 0.4) say(line("close"), 3, "close");
          if (p) { fx.confetti(p, { count: ev.rank === 1 ? 90 : 40 }); fx.ring(p, { radius: 4, color: ev.rank === 1 ? 0xffd740 : 0xffffff, ms: 600 }); }
          if (mine) { finishCam = FIN_T; finYaw = karts.get(myId)?.yaw ?? 0; if (ev.rank <= 3) { const me0 = karts.get(myId); if (me0) for (let q = 0; q < 3; q++) setTimeout(() => fx.burst([me0.x, me0.y + 2, me0.z], { count: 40, color: [0xffd23f, 0xff5a8a, 0x5ec8ff][q], size: 0.17, speed: 8, spread: 1, gravity: 7, life: 1.5, shape: "up" }), q * 280); } if (!smoke) { slowRate = SLOW.rate; slowLeft = SLOW.dur; fx.vignette(0.6, { color: "rgba(255,255,255,.35)", decay: 1.5 }); } ui.banner(ev.rank === 1 ? t("winner") : t("finished", { rank: ordText(ev.rank) }), { sub: t("you_finished", { rank: ordText(ev.rank), time: fmtTime(ev.time) }), kind: ev.rank === 1 ? "gold" : "good", ms: 3200 }); audio?.duck(1000, 0.4); music?.duck(2500); sfx("finish", { volume: 0.9 }); }
          /* others finishing: the board shows it */
        } break;
        case "ram": {
          if (ev.a === myId || ev.b === myId) { fx.shake(0.55); fx.screenFlash("#ffffff", 90, 0.18); hitStop(90); }
          /* ram: the bump + shake say it */
          fx.sparks([ev.x, 0.8, ev.z], { count: 26, speed: 9, color: 0xffb36b });
          break;
        }
        case "bump": {
          if (ev.a === myId || ev.b === myId) { fx.shake(Math.min(0.6, 0.2 + ev.v * 0.03)); fx.screenFlash("#ffffff", 80, 0.12); }
          const y = karts.get(ev.a)?.y ?? 0;
          fx.sparks([ev.x, y + 0.5, ev.z], { count: 14, speed: 6 });
          const a = karts.get(ev.a); if (a) fx.flash(a.root, { color: 0xffffff, ms: 80 });
          audio?.layer(["bump", { event: "hit", volume: 0.35 }], { pos: [ev.x, y + 0.5, ev.z], volume: Math.min(1, 0.4 + ev.v * 0.05), rate: jitter(0.85, 1.1), maxDist: 50, throttleMs: 60 });
        } break;
        case "boost": {
          const p = posOf(ev.id), tierN = /drift(\d)/.exec(ev.kind)?.[1];
          if (ev.id === myId) synth?.whoosh(ev.kind === "rush_end" ? 0.6 : tierN === "3" || ev.kind === "rocket" ? 1.2 : 0.9);
          if (ev.id === myId) boostKick = Math.max(boostKick, ev.kind === "rocket" || ev.kind === "spurt2" || ev.kind === "spurt_p" || tierN === "3" ? 0.55 : 0.3);
          const color = tierN ? DRIFT_COLORS[+tierN] : ev.kind === "spurt2" || ev.kind === "spurt_p" ? 0xffd740 : ev.kind === "trick" ? 0xffd740 : ev.kind === "draft" ? 0xd8f3ff : ev.kind === "rush_end" ? 0xff9a3c : 0x5ef1ff;
          if (p) fx.sparks(p, { count: 16, color, speed: 5, gravity: 2 });
          /* v2: the boost plume follows the boost state per kart (kart loop) — no one-shot image on the event */
          if (mine && (tierN === "3" || ev.kind === "spurt2" || ev.kind === "trick" || ev.kind === "ring" || ev.kind === "rocket")) shot("push", 0.6, 1);   // 推
          if (mine) {
            const label = { rocket: t("rocket_perfect"), rocket2: t("rocket"), land: t("land_boost"), land_p: t("land_perfect"), trick: t("trick_boost"), draft: t("draft_boost"), spurt: t("spurt"), spurt_p: t("spurt_perfect"), spurt2: t("spurt2"), wheelie: t("wheelie"), ring: t("ring_boost") }[ev.kind] || (tierN ? t("drift_boost_" + tierN) : t("boost_pop"));
            if (tierN === "3" || ["rocket", "spurt2", "trick", "ring", "land_p", "spurt_p"].includes(ev.kind)) popup(label, hex(color), 30); const big = tierN === "3" || ev.kind === "trick" || ev.kind === "spurt2"; fx.shake(big ? 0.32 : 0.2); fovPunch = big ? 14 : 9;
            if (PERFECT.has(ev.kind)) { stamp(); const tNow = performance.now(); combo = tNow - comboAt < 6000 ? combo + 1 : 1; comboAt = tNow; synth?.zing(combo); if (combo >= 2) { const n = combo; setTimeout(() => art.combo(n, t("combo")), 380); } }
            if (tierN === "3") fx.screenFlash("#c77dff", 120, 0.18);
            sfx("boost", { volume: 0.8, rate: tierN ? 1 + tierN * 0.06 : ev.kind === "trick" ? 1.15 : 1 }); if (tierN >= 3) say(t("drift_boost_3"), 2, "purple");
            if (tierN) { track("drift_boost", { tier: +tierN, race: raceNumber }); firstCore("drift"); }
          } else sfx("boost", { pos: [ev.x, 0.5, ev.z], volume: 0.5, rate: jitter(), maxDist: 45, throttleMs: 60 });
        } break;
        case "trick": { const k = karts.get(ev.id); if (k) k.flipT = 0.45; if (mine) { sfx("kick", { volume: 0.7, rate: 1.25 }); } else { const p = posOf(ev.id); if (p) sfx("kick", { pos: p, volume: 0.4, rate: 1.25, maxDist: 40 }); } } break;
        case "boom": { const p = [ev.x, (ev.y ?? 0) + 0.8, ev.z]; v2.explosion([ev.x, ev.y ?? 0, ev.z], ev.r || 6); fx.ring([ev.x, (ev.y ?? 0) + 0.15, ev.z], { radius: ev.r || 6, color: 0xffb347, ms: 380 }); fx.burst(p, { count: 14, color: 0xffa040, size: 0.25, speed: 8, gravity: 6, life: 0.5 }); fx.smoke(p, { count: 8, color: 0x555555, size: 2.2, speed: 3, life: 1.4, alpha: 0.5 }); fx.ring(p, { radius: 7, color: 0xffd080, ms: 450 }); const d2 = camera.position.distanceToSquared(new THREE.Vector3(...p)); if (d2 < 900) fx.shake(0.45); sfx("explosion", { pos: p, volume: 0.9, maxDist: 70 }); } break;
        case "steal": if (mine) popup(t("steal", { item: itemName(ev.kind) }), "#c9b6ff", 26); else if (ev.from === myId) popup(t("stolen"), "#ff8a8a", 26); break;
        case "cannon": if (mine) shot("pull", 0.9, 2);   // launch: 拉 (11/05: no 俯视 — the kart shrank to a dot over the glide)
        // falls through to the effects
        case "cannon_fx": { if (ev.id === myId) say(t("air_time"), 2, "air"); const p = posOf(ev.id); if (p) { fx.burst(p, { count: 30, color: ev.kind === "geyser" ? 0xe6f7ff : 0xffb070, size: 0.18, speed: 9, spread: 0.6, gravity: 10, life: 0.9, shape: "up" }); fx.ring(p, { radius: 4, color: 0xffffff, ms: 450 }); } if (mine) { popup(t("cannon"), "#7af0ff", 30); fx.shake(0.3); fovPunch = 12; } sfx("jump", mine ? { volume: 0.8 } : { pos: [ev.x, 1, ev.z], volume: 0.4, maxDist: 50, throttleMs: 80 }); } break;
        case "hazard": { const p = posOf(ev.id); if (p) fx.sparks(p, { count: 14, color: 0xffffff, speed: 5, gravity: 4 }); if (p) v2.impact(p); if (mine) { popup(t("hazard_hit"), "#ff8a8a", 24); fx.shake(0.35); } sfx("land", mine ? { volume: 0.8 } : { pos: [ev.x, 0.5, ev.z], volume: 0.4, maxDist: 40, throttleMs: 80 }); } break;
        case "rail_on": if (mine) say(t("rail_ride"), 2, "rail"); break;   // 11/05: no 远景 crane on the wires (the kart was lost in the frame)
        if (mine && raceNumber <= 1) tip("tip_rail"); sfx("land", mine ? { volume: 0.6 } : { pos: [ev.x, 1, ev.z], volume: 0.3, maxDist: 40, throttleMs: 80 }); break;
        case "rail_off": sfx("jump", mine ? { volume: 0.6 } : { pos: [ev.x, 1, ev.z], volume: 0.3, maxDist: 40, throttleMs: 80 }); break;
        case "jump": if (mine) shot("pull", 0.9, 2); sfx("jump", mine ? { volume: 0.7 } : { pos: [ev.x, 1, ev.z], volume: 0.4, maxDist: 40, throttleMs: 80 }); break;
        case "land": { const p = posOf(ev.id); if (p) fx.puff(p, { count: 8 }); if (mine) fx.shake(Math.min(0.4, ev.v * 0.03)); sfx("land", mine ? { volume: 0.7 } : { pos: [ev.x, 0.5, ev.z], volume: 0.4, maxDist: 40, throttleMs: 80 }); } break;
        case "reset": if (mine) { onboard.reset(); track("reset_used", { race: raceNumber, at_m: atM(), auto: !!ev.auto, tod: todName }); fx.screenFlash("#ffffff", 150, 0.3); sfx("ui_toggle", { volume: 0.5 }); } break;
        case "box": {
          const b = TRACK.boxes[ev.i];
          if (b) { fx.burst([b.x, b.y, b.z], { count: 18, color: COLORS.box, speed: 6, preset: "debris" }); boxScale[ev.i] = 0; }
          if (mine) sfx("pickup", { volume: 0.75 }); else if (b) sfx("pickup", { pos: [b.x, b.y, b.z], volume: 0.35, maxDist: 35, throttleMs: 80 });
        } break;
        case "item": if (mine) { const ov = cardItem(lastEnts[myId]?.ck, ev.kind); sfx("powerup", { volume: 0.8 }); showItemHint(ev.kind, ov ? `${ov.emoji} ${ov.name[lang] || ov.name.en}` : itemName(ev.kind)); void (t("item_got", { item: ov ? `${ov.emoji} ${ov.name[lang] || ov.name.en}` : itemName(ev.kind) }), { ms: 1000, kind: "good" }); if (raceNumber <= 1) tip("tip_item"); } break;
        case "use": { if (ev.id === myId) onboard.used();
          { const ov = cardItem(lastEnts[ev.id]?.ck, ev.kind); if (ov) say(line("item", { name: nameOf(ev.id), item: `${ov.emoji} ${ov.name[lang] || ov.name.en}` }), 2); }
          const p = posOf(ev.id);
          IFX().use(ev.kind, p);
          { const uk = karts.get(ev.id); if (ev.kind === "mega" && p) fx.ring([p[0], p[1] - 0.5, p[2]], { radius: 4, color: 0xffd23f, ms: 350 }); else if (ev.kind === "ghost" && p) v2.ghostPuff(p); }   // v2: shield = the bubble mesh, rush = the plume (no swirl), mega = a gold ground ring
          if (mine) { track("item_used", { kind: ev.kind, race: raceNumber }); firstCore("item"); }
          if (ev.kind === "shot") sfx("shoot", p ? { pos: p, volume: mine ? 0.8 : 0.5, maxDist: 50 } : { volume: 0.6 });
          else if (ev.kind === "trap") sfx("bomb_place", p ? { pos: p, volume: 0.6, maxDist: 40 } : { volume: 0.5 });
          else if (ev.kind === "shield") { sfx("shield", p ? { pos: p, volume: 0.7, maxDist: 40 } : { volume: 0.6 }); if (p) fx.ring(p, { radius: 2.5, color: SKIN("shield"), ms: 400 }); }
          else if (ev.kind === "rush") {
            sfx("shoot_heavy", p ? { pos: p, volume: mine ? 0.9 : 0.6, maxDist: 60 } : { volume: 0.7 });
            if (p) fx.ring(p, { radius: 3.5, color: SKIN("rush"), ms: 500 });
            if (mine) { fx.vignette(0.7, { color: "rgba(255,140,40,.5)" }); fx.shake(0.3); }
          }
        } break;
        case "hit": if (ev.kind === "zap") { const zp = posOf(ev.id); if (zp) { IFX().bolt(zp); fx.ring([zp[0], zp[1] - 0.5, zp[2]], { radius: 2.6, color: 0x7af0ff, ms: 250 }); } } else { const hp = posOf(ev.id); if (hp) v2.impact(hp); }
          if (mine && ev.dur > 0.5) shot("close", Math.min(1.1, ev.dur), 2);   // 特写 while you spin (no control anyway)
        {
          const p = posOf(ev.id), k = karts.get(ev.id);
          if (p) { fx.burst(p, { count: 20, color: SKIN(ev.kind), speed: 7, preset: "sparks" }); fx.ring([p[0], p[1] - 0.5, p[2]], { radius: 3, color: SKIN(ev.kind), ms: 500 }); }
          if (k) fx.flash(k.root, { color: 0xffffff, ms: 120 });
          if (mine && ev.dur > 0) synth?.thump();
          if (mine || ev.by === myId) hitStop(mine ? 110 : 80);
          if (mine) {
            const byItem = ev.by ? cardItem(lastEnts[ev.by]?.ck, ev.kind) : null;
            if (ev.by && ev.by !== myId && ev.dur > 0) { rivalHits[ev.by] = (rivalHits[ev.by] || 0) + 1; if (rivalHits[ev.by] === 2 && rivalId !== ev.by) { rivalId = ev.by; track("rival_created", { race: raceNumber }); say(line("rival", { name: nameOf(ev.by) }), 3, "rival"); } }
            if (ev.dur > 0) { art.edge("hit"); ui.banner(t("spun_out"), { kind: "bad", ms: 1100, sub: byItem ? t("hit_by_item", { name: nameOf(ev.by), item: `${byItem.emoji} ${byItem.name[lang] || byItem.name.en}` }) : undefined }); fx.shake(0.45); fx.vignette(0.8, { color: "rgba(255,60,60,.5)" }); sfx("hit_player", { volume: 0.9 }); }
            else { fx.shake(0.2); sfx("hit", { volume: 0.6 }); }
            track("hit_taken", { kind: ev.kind, dur: ev.dur ?? null, by_bot: !!(ev.by && lastEnts[ev.by]?.isBot), race: raceNumber });
          } else { audio?.layer(["hit", { event: "explosion", volume: 0.3 }], { pos: p || [ev.x, 0.5, ev.z], volume: 0.7, maxDist: 55 }); }
          if (ev.by && !mine && ev.by !== myId && Math.random() < 0.3) say(cardLine(lastEnts[ev.by]?.ck, "hit", { name: nameOf(ev.by) }) || line("hit", { by: nameOf(ev.by), name: nameOf(ev.id) }));
          if (ev.by === myId && !mine && ev.id === rivalId) { say(line("revenge", { name: nameOf(ev.id) }), 3, "revenge"); popup("⚔", "#ff6b6b", 40); }
          else if (ev.by === myId && !mine) say(cardLine(lastEnts[myId]?.ck, "hit", { name: nameOf(myId) }) || line("hit", { by: nameOf(myId), name: nameOf(ev.id) }), 2, "hit");
          if (ev.by === myId && !mine) { popup(t("hit_big"), "#ffe34d", 36); sfx("kill_confirm", { volume: 0.7 }); fx.shake(0.2); }
        } break;
        case "shieldpop": { const p = posOf(ev.id); if (p) fx.ring(p, { radius: 3, color: SKIN("shield"), ms: 500 }); if (mine) void ({ ms: 1100, kind: "good" }); sfx("break_block", p ? { pos: p, volume: 0.7, maxDist: 45 } : { volume: 0.6 }); } break;
        case "block": { const p = posOf(ev.id); if (p) fx.sparks(p, { count: 18, color: SKIN("trap"), speed: 6 }); if (mine) void ({ ms: 1000, kind: "good" }); sfx("break_stone", p ? { pos: p, volume: 0.7, maxDist: 45 } : { volume: 0.6 }); } break;
        case "pop": { const y = groundY(ev.x, ev.z) + 0.5; fx.puff([ev.x, y, ev.z], { count: 6 }); sfx("break_block", { pos: [ev.x, y, ev.z], volume: 0.3, maxDist: 35, throttleMs: 80 }); } break;
        case "pick": if (mine) sfx("ui_confirm", { volume: 0.5 }); pickKey = ""; break;
        case "rematch": if (!mine) ui.toast(t("rematch_votes", { n: ev.n }), { ms: 1400 }); sfx("ui_click", { volume: 0.4 }); break;
        case "rematch_go": ui.banner(t("rematch_go"), { kind: "gold", ms: 1500 }); sfx("round_start", { volume: 0.6 }); rematchSent = false; break;
        case "race":
          if (ev.state === "countdown") {
            raceNumber = ev.number; ui.results(null); overlayKey = null; finishCam = 0; finList.length = 0; slowLeft = 0; slowLag = 0; introT = RACE.countdown;
            if (ev.number === 1) { series.races.clear(); llcSent.clear(); resCache.clear(); Object.assign(series, { drifts: 0, purples: 0, tricks: 0, hits: 0, items: 0, best: null, rank: 0, points: 0, n: 0 }); }
            const nm = ev.wish ? cards.get(ev.wish.kid)?.card?.track?.spec?.name : TRACKS[ev.trk ?? 0]?.name;   // the scene may still show the last track
            void nm; sfx("round_start", { volume: 0.6 });   // 11/10 c: the race number stays in the small top line only
            wishReveal(ev.wish || null);
            leaderId = null; finalSaid = 0; winTime = null;
            if (ev.number === 1) { for (const k in rivalHits) delete rivalHits[k]; rivalId = null; }
            say(ev.wish ? line("wish", { by: ev.wish.by, name: nm ? pick2(nm) : trackName() }) : line("start"), 3, ev.wish ? "wish" : "start");
            driftSeen = driftSeen || ev.number > 1;
          } else if (ev.state === "between" || ev.state === "final") {
            if (ev.llc != null && !llcSent.has(ev.number)) { llcSent.add(ev.number); track("last_lap_change", { race: ev.number, changes: ev.llc }); }   // once per race (a series ended by the host repeats it)
          }
          break;
      }
    },
    update(dt, now, s) {
      clock = now;
      const st = s.b.state, ea = ents(s.a.state), eb = ents(st);
      lastEnts = eb; raceState = st.race.state;
      lastRace = st.race;
      syncWishes(st.race);
      { const trk = st.race.trk ?? 0; if (trk < TRACK_COUNT || wishReady(st.race, trk)) ensureTrack(trk, st.race.mir ?? 0, st.race.tod); }
      weather.update(dt);
      const lobby = raceState === "lobby";
      // ---- karts ----
      for (const id in eb) {
        const e = eb[id], a = ea?.[id];
        let k = karts.get(id);
        if (e.ck) cardOf(e.ck);
        if (k && (k.name !== e.name || k.drv !== e.drv || k.ck !== e.ck || (e.ck && k.mk !== !!cards.get(e.ck)?.model))) { scene.remove(k.root); karts.delete(id); k = null; }
        if (!k) { k = makeKart(e, id); karts.set(id, k); }
        setTag(k, lobby ? e.name : e.away ? `${e.name} · ${t("away")}` : id === rivalId ? `⚔ ${e.name}` : e.name);
        if (id === myId && raceState === "racing" && e.rank && !e.fin) {   // 11/10 c: the commentator follows YOUR race
          if (myRankPrev && st.race.t > 6 && e.rank !== myRankPrev && performance.now() > rankSaidAt) { rankSaidAt = performance.now() + 9000; say(ordText(e.rank), 2, e.rank < myRankPrev ? "overtake" : "drop"); }
          myRankPrev = e.rank;
          { const wet = TRACK.waterY != null && (e.y ?? 0) < TRACK.waterY - 1; if (wet && !wasWet) say(t("dive_in"), 2, "dive"); wasWet = wet; }
        }
        if (raceState === "racing" && e.rank === 1 && leaderId !== id) { if (leaderId && st.race.t > 4) say(cardLine(e.ck, "lead", { name: e.name }) || line("lead", { name: e.name }), 2, "lead"); leaderId = id; }
        let x, y, z, yaw;
        const ls = net.lastSnapshot;
        // 11/11 one clock for every kart (the stutter next to rivals): before, YOUR kart was drawn at "now" (extrapolated)
        // and the others ~1 snapshot in the past (interpolated) — side by side the two ran at different speeds and the
        // chase camera showed it as a judder. Now every kart is dead-reckoned to the present from the newest snapshot:
        // a smoothed velocity carries it between snapshots (C1-continuous, no 30 Hz steps) and the error to the
        // extrapolated server position decays softly (Glenn Fiedler "Networked Physics" / Valve entity smoothing)
        const le = !slowLag && ls?.state?.entities?.[id], oldI = devFlag("__interpOld");   // __interpOld (dev): the pre-11/11 path, for A/B
        if (oldI && le && id === myId) {
          const age = Math.max(0, Math.min(0.07, (Date.now() + net.serverTimeOffset - ls.time) / 1000)), tx = le.x + le.vx * age, tz = le.z + le.vz * age;
          if (!k.init || Math.hypot(tx - k.x, tz - k.z) > 4) { k.x = tx; k.z = tz; k.y = le.y; k.yaw = le.yaw; k.init = true; }
          const f = Math.min(1, dt * 22); k.x += (tx - k.x) * f; k.z += (tz - k.z) * f; k.y += (le.y - k.y) * Math.min(1, dt * 18); k.yaw = lerpAngle(k.yaw, le.yaw, Math.min(1, dt * 18));
          k.vxr = undefined; k.vzr = undefined; x = k.x; y = k.y; z = k.z; yaw = k.yaw;
        } else if (!oldI && le && Number.isFinite(le.vx)) {
          const age = Math.max(0, Math.min(0.1, (Date.now() + net.serverTimeOffset - ls.time) / 1000));
          const tx = le.x + le.vx * age, tz = le.z + le.vz * age;
          if (!k.init || Math.hypot(tx - k.x, tz - k.z) > 4 || e.air !== k.wasAirR) { if (!k.init || Math.hypot(tx - k.x, tz - k.z) > 4) { k.x = tx; k.z = tz; k.y = le.y; k.yaw = le.yaw; } k.vxr = le.vx; k.vzr = le.vz; k.init = true; }
          k.wasAirR = e.air;
          const fv = Math.min(1, dt * 14), fp = Math.min(1, dt * 9);
          k.vxr += (le.vx - (k.vxr ?? le.vx)) * fv; k.vzr += (le.vz - (k.vzr ?? le.vz)) * fv;
          k.x += k.vxr * dt; k.z += k.vzr * dt;
          k.x += (tx - k.x) * fp; k.z += (tz - k.z) * fp;
          k.y += (le.y - k.y) * Math.min(1, dt * 16); k.yaw = lerpAngle(k.yaw, le.yaw, Math.min(1, dt * 16));
          x = k.x; y = k.y; z = k.z; yaw = k.yaw;
        } else {
          x = a ? lerp(a.x, e.x, s.t) : e.x; z = a ? lerp(a.z, e.z, s.t) : e.z; y = a ? lerp(a.y, e.y, s.t) : e.y; yaw = a ? lerpAngle(a.yaw, e.yaw, s.t) : e.yaw;
          k.x = x; k.y = y; k.z = z; k.yaw = yaw; k.init = true;
        }
        // hop when a drift starts, flip on a trick
        if (e.drift && !k.wasDrift && !e.air) k.hopT = PHYS.hopTime;
        k.wasDrift = !!e.drift;
        k.hopT = Math.max(0, k.hopT - dt); k.flipT = Math.max(0, k.flipT - dt);
        const hop = k.hopT > 0 ? Math.sin((1 - k.hopT / PHYS.hopTime) * Math.PI) * 0.35 : 0;
        k.root.position.set(x, y + hop, z); k.root.rotation.y = yaw;
        const accel = (e.speed - k.lastSpeed) / Math.max(dt, 1e-3); k.lastSpeed = e.speed; k.accel = accel;
        k.roll = lerp(k.roll, e.steer * 0.07 + e.drift * 0.13, Math.min(1, dt * 8));
        const flip = k.flipT > 0 ? (1 - k.flipT / 0.45) * Math.PI * 2 : 0;
        k.pitch = lerp(k.pitch, e.air ? -0.12 : Math.max(-0.08, Math.min(0.08, -accel * 0.01)), Math.min(1, dt * 6));
        if (e.spin) k.spinA += dt * 13; else { const target = Math.round(k.spinA / (Math.PI * 2)) * Math.PI * 2; k.spinA = lerp(k.spinA, target, Math.min(1, dt * 8)); }
        k.slide = lerp(k.slide || 0, e.drift && !e.air ? e.drift * 0.42 : 0, Math.min(1, dt * 7));   // the kart visibly slides sideways in a drift
        k.body.rotation.set(k.pitch - flip, k.spinA + k.slide, k.roll);
        k.body.position.y = (e.surf || e.slip) && !e.air && Math.abs(e.speed) > 1 ? Math.abs(Math.sin(now * 37 + id.length * 3)) * 0.04 : 0;
        k.spin += ((e.slip ? 30 : e.speed) / WHEEL_R) * dt;
        for (const w of k.wheels) { if (w.axisZ) w.pivot.rotation.z = k.spin * (WHEEL_R / w.radius) * w.axisZ; else w.pivot.rotation.x = k.spin * (WHEEL_R / w.radius) * w.sign; if (w.steerable) w.pivot.rotation.y = e.steer * 0.45 * w.sign; }
        const fl = e.boost || e.rush;
        k.flame.visible = false;   // R5: replaced by the shader exhaust (vfx.js)
        k.exhaust.update(0, now);   // 11/11: the two exhaust flame planes read as flickering white lines behind every kart — off (boost keeps the v2 plume)
        v2.plume(k, !!(e.boost || e.rush) && !e.wet, !!e.rush, now, dt);   // v2: one plume per kart, rooted at the tail, along −forward
        // R5 tyre marks: drifting, hard braking, wheelspin, landing scrub — rear wheels, on the ground only
        const brakeHard = accel < -16 && e.speed > 8, scrub = k.wasAir && !e.air;
        if (!e.air && !e.rail && !e.wet && (e.drift || e.slip || brakeHard || scrub) && camera.position.distanceToSquared(k.root.position) < 8100) {
          const ks = k.size || 1, fx0 = Math.sin(yaw), fz0 = Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
          for (const sd of [-0.55, 0.55]) { const wx = x - fx0 * 0.62 * ks + rx * sd * ks, wz = z - fz0 * 0.62 * ks + rz * sd * ks; vfx.skid(id + (sd < 0 ? "L" : "R"), wx, y + 0.035, wz, yaw, 0.32 * ks, e.drift ? 0.55 + 0.15 * (e.dt || 0) : 0.8); }
        }
        // R5 splash entering / leaving the sea
        // 11/05: no 摇 down into the dive (it tipped the camera to a top view at the water line)
        if (TRACK.waterY != null && !!e.wet !== !!k.wasWet) { const wy = TRACK.waterY; fx.burst([x, wy, z], { count: 26, color: 0xe6f7ff, size: 0.16, speed: 7, spread: 0.8, gravity: 12, life: 0.8, shape: "up", curve: "shrink" }); fx.ring([x, wy + 0.05, z], { radius: 3.5, color: 0xe6f7ff, ms: 500 }); }
        k.wasWet = !!e.wet;
        if (k.boostLight) k.boostLight.intensity = fl && tier !== "low" ? (e.rush ? 9 : 6) * (0.85 + 0.15 * Math.sin(now * 40)) : 0;
        k.bubble.visible = e.sh; if (e.sh) { k.bubble.scale.setScalar(1 + 0.05 * Math.sin(now * 8)); bubbleMat.uniforms.uTime.value = now; }
        k.megaRing.visible = !!e.mega || devFlag("__forceMega") === k.name; if (k.megaRing.visible) k.megaRing.rotation.y = now * 1.5;
        k.held.visible = e.item === "trap" && !e.roll;
        k.model.visible = true;
        driveDriver(k.driverRig, e, k, dt, now);
        IFX().aura(e, x, y, z, QUALITY[tier].fx); heldList.push({ x, y, z, yaw, item: e.item, roll: e.roll, mine: id === myId, size: k.size || 1 });
        { const gy = e.air || e.rail ? groundY(x, z) : y, hgt = y - gy; k.blob.position.y = gy - y + 0.04; k.blob.visible = hgt < 8; k.blob.scale.setScalar((k.size || 1) * (1 + Math.min(1.5, hgt * 0.15))); }
        // R5 item states: mega (giant), zap (shrunk), ghost (see-through)
        const megaOn = e.mega || devFlag("__forceMega") === k.name;   // __forceMega: dev look check by driver name
        const wantScale = (k.size || 1) * (megaOn ? TUNE_ITEMS.megaSize ?? 1.6 : e.small ? 0.7 : 1); k.curScale = lerp(k.curScale ?? wantScale, wantScale, Math.min(1, dt * 6)); k.body.scale.setScalar(k.curScale);
        if (!!e.ghost !== !!k.ghosted) { k.ghosted = !!e.ghost; k.model.traverse((o) => { if (o.isMesh && o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms) { if (k.ghosted) { m.userData.op ??= m.opacity; m.userData.tr ??= m.transparent; m.transparent = true; m.opacity = id === myId ? 0.45 : 0.12; } else { m.opacity = m.userData.op ?? 1; m.transparent = m.userData.tr ?? false; } m.needsUpdate = true; } } }); }
        if (id === myId) setInk(!!e.ink);
        k.beam.visible = tod.beams && id !== myId;   // your own headlight cone would sit in front of the chase camera
        if (k.spot) { const on = tod.beams && tier !== "low"; k.spot.intensity = on ? 90 : 0; k.spot.visible = on; }
        const cd2 = camera.position.distanceToSquared(k.root.position);
        const rivalNear = id === rivalId && raceState === "racing" && cd2 < 75 * 75;   // 11/10 g: the rival always shows its (red) plate when close
        const tagOn = (lobby && id !== myId) || rivalNear || (id !== myId && cd2 > 49 && cd2 < 4900);   // 11/10 h: no plate over your own kart in the picker (the info row names it)   // not right next to the camera, not far away // a kart right next to the camera would fill the screen with its tag
        k.tag.visible = false;   // the artist's 2D nameplate (b3) replaces the 3D sprite
        if (tagOn) { PLV.copy(k.root.position); PLV.y += (HERO_HEIGHT + 0.9) * (k.curScale || 1); PLV.project(camera);
          const onScr = PLV.z < 1 && Math.abs(PLV.x) < 0.95 && Math.abs(PLV.y) < 0.95;
          if (rivalNear) { rivalSeen = true; if (onScr) art.rivalArrow(null); else {   // off screen or behind: arrow at the edge, pointing at it
            let ax = PLV.x, ay = PLV.y; if (PLV.z >= 1) { ax = -ax; ay = -Math.abs(ay) - 0.5; } const m = Math.max(Math.abs(ax), Math.abs(ay)) || 1; ax /= m; ay /= m;
            art.rivalArrow({ x: (ax * 0.86 + 1) / 2 * innerWidth, y: (1 - ay * 0.8) / 2 * innerHeight, ang: Math.atan2(ax, ay), name: `${t("rival_tag")} ${e.name} · ${Math.round(Math.sqrt(cd2))}m` }); } }
          if (rivalNear && onScr) plateList.push({ key: id, name: `${t("rival_tag")} ${e.name}`, rival: true, x: (PLV.x + 1) / 2 * innerWidth, y: (1 - PLV.y) / 2 * innerHeight, s: 1 });
          else if (PLV.z < 1 && Math.abs(PLV.x) < 1.1 && Math.abs(PLV.y) < 1.1) plateList.push({ key: id, name: k.tagText, self: id === myId, x: (PLV.x + 1) / 2 * innerWidth, y: (1 - PLV.y) / 2 * innerHeight, s: Math.max(0.55, Math.min(1, 16 / Math.sqrt(cd2))) }); }
        const sy = Math.sin(yaw), cy = Math.cos(yaw);
        // skid marks from the rear wheels while drifting / sliding / braking hard (only near the camera)
        const marking = false && !e.air;   // 11/10 e: vfx.skid already marks the road — two systems doubled every mark (dark stripes all over the straights)
        if (marking) {
          const rx = x - sy * 0.7, rz = z - cy * 0.7, gy = y + 0.04;
          for (const [sd, key] of [[-0.55, "skL"], [0.55, "skR"]]) {
            const wx = rx + cy * sd, wz = rz - sy * sd, prev = k[key];
            if (prev) skid.add(prev[0], prev[1], prev[2], wx, gy, wz, 0.13);
            k[key] = [wx, gy, wz];
          }
        } else { k.skL = null; k.skR = null; }
        if (e.spin && Math.random() < 0.6) { const a = now * 9 + id.length; fx.sparks([x + Math.cos(a) * 0.7, y + 1.7, z + Math.sin(a) * 0.7], { count: 1, color: 0xffe34d, speed: 0.6, size: 0.14, life: 0.35, gravity: 0 }); }   // dizzy stars
        // juice: landing dust puff, drift-tier step-up burst
        if (k.wasAir && !e.air && cd2 < 3600) { for (const sd of [-0.6, 0.6]) fx.smoke([x + cy * sd, y + 0.1, z - sy * sd], { count: 3, color: e.surf === 2 ? COLORS.sand : e.surf === 3 ? COLORS.dirt : 0xd8d2c0, size: 0.7, speed: 2.6, life: 0.55, alpha: 0.45 }); if (id === myId) fx.shake(0.08); }
        k.wasAir = !!e.air;
        if (id === myId && e.drift && (e.dt || 0) > (k.prevDt || 0)) { synth?.shift(e.dt || 1); boostKick = 0.35 + 0.15 * (e.dt || 0); fovPunch += 2 + e.dt; }   // gear-shift punch
        if (e.drift && (e.dt || 0) > (k.prevDt || 0) && cd2 < 3600) { const col = DRIFT_COLORS[e.dt] ?? 0xffffff; fx.sparks([x - sy * 0.8, y + 0.3, z - cy * 0.8], { count: 14, color: col, speed: 5, size: 0.11, life: 0.35, gravity: 3 }); if (id === myId) fx.ring([x, y + 0.1, z], { radius: 1.8, color: col, ms: 300 }); }
        k.prevDt = e.drift ? e.dt || 0 : 0;
        if (driftFx && e.drift && e.dt && !e.air && cd2 < 6400) { const ks = k.size || 1, rb = 1.0 * ks, hw = 0.42 * ks; driftFx.emit(k, dt, e.dt, [-1, 1].map((sd) => ({ x: x - sy * rb + cy * hw * sd, y, z: z - cy * rb - sy * hw * sd, ox: cy * sd * 0.2, oz: -sy * sd * 0.2 })), [-sy, -cy], ks * 0.75, QUALITY[tier].fx); }   // 11/10 drift sparks: behind the rear wheels, streaming back (it read as a blue blade off the kart's side)
        k.sparkT -= dt;
        if (k.sparkT <= 0 && (Math.abs(e.speed) > 4 || e.slip)) {
          k.sparkT = 0.035 / QUALITY[tier].fx;
          if (e.drift) for (const sd of [-0.55, 0.55]) fx.sparks([x - sy * 0.8 + cy * sd, y + 0.15, z - cy * 0.8 - sy * sd], { count: e.dt && driftFx ? 1 : e.dt ? 2 : 1, color: DRIFT_COLORS[e.dt] ?? 0xffffff, speed: e.dt ? 3.5 : 1.5, size: e.dt ? 0.1 : 0.06, life: 0.3, gravity: 6, stretch: 3.2 });
          if (e.drift && (e.dt || 0) >= 2 && !e.air) fx.smoke([x - sy * 0.9, y + 0.2, z - cy * 0.9], { count: 1, color: 0xf2f2f2, size: 0.9, speed: 1.2, life: 0.9, alpha: 0.32 });   // R5 tyre smoke
          if ((e.surf && !e.air) || e.slip) fx.smoke([x - sy * 0.8, y + 0.15, z - cy * 0.8], { count: 1, color: e.slip ? 0xdddddd : e.surf === 2 ? COLORS.sand : e.surf === 3 ? COLORS.dirt : 0xb8c4a0, size: 0.45, speed: 1.6, life: 0.6, alpha: 0.35 });
          if (e.rail) fx.sparks([x, y - 0.05, z], { count: 2, color: 0x9ff6ff, speed: 4, size: 0.07, life: 0.25, gravity: 8 });   // R4 grinding the wire
          if (e.wet && Math.random() < 0.5) fx.burst([x - sy * 1.0, y + 0.5, z - cy * 1.0], { count: 1, color: 0xe6f8ff, size: 0.12, speed: 0.8, gravity: -4, life: 0.9, preset: "puff" });   // R4 bubbles
          if (e.boost || e.rush) fx.sparks([x - sy * 1.3, y + 0.4, z - cy * 1.3], { count: e.rush ? 3 : 2, color: e.rush ? 0xff9a3c : 0x5ef1ff, speed: 3, size: 0.08, life: 0.3, gravity: 0 });
          if (e.draft && id === myId) for (const sd of [-1.4, 1.4]) fx.sparks([x + sy * 2.5 + cy * sd, y + 0.7, z + cy * 2.5 - sy * sd], { count: 1, color: 0xffffff, speed: 9, size: 0.05, life: 0.18, gravity: 0 });
        }
      }
      for (const [id, k] of karts) if (!eb[id]) { scene.remove(k.root); karts.delete(id); }
      vfx.update(dt);
      updateSetPieces(now, dt, eb[myId]?.lap);
      if (padMat?.userData.scroll) { padMat.userData.scroll.offset.y = -(now * 1.6) % 1; padMat.color.setScalar(0.9 + 0.25 * Math.sin(now * 6)); } else if (padMat) padMat.emissiveIntensity = 0.45 + 0.35 * Math.sin(now * 6);
      if (trackRoot) {
        const u = trackRoot.userData;
        if (u.water) { u.water.offset.x = (now * 0.012) % 1; u.water.offset.y = (now * 0.007) % 1; }
        if (u.clouds) u.clouds.rotation.y = now * 0.0025;   // slow drift, far slower than the karts
        if (u.bulbs) {   // start lights: red one by one in the countdown, all green for 1.5 s after GO
          const r = st.race, lit = r.state === "countdown" ? Math.min(u.bulbs.length, Math.floor(((RACE.countdown - r.t) / RACE.countdown) * u.bulbs.length) + 1) : 0, green = r.state === "racing" && r.t < 1.5;
          u.bulbs.forEach((b, n) => b.material.color.setHex(green ? 0x39ff6a : n < lit ? 0xff2d2d : 0x331111));
        }
      }

      // ---- item boxes, shots, traps ----
      {
        const it = st.race?.ni ? { ...(st.items || { s: [], t: [] }), b: 0 } : st.items || { b: 0, s: [], t: [] }, m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e3 = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3();
        TRACK.boxes.forEach((b, i) => {
          const on = (it.b >> i) & 1;
          boxScale[i] = on ? Math.min(1, boxScale[i] + dt * 3) : 0;
          const sz = boxScale[i] < 1 ? boxScale[i] * (1.25 - 0.25 * boxScale[i]) : 1;
          e3.set(0.45, now * 1.6 + i, 0.3); q.setFromEuler(e3); p.set(b.x, b.y + Math.sin(now * 2 + i) * 0.15, b.z); sc.setScalar(Math.max(0.0001, sz)); m4.compose(p, q, sc); boxMesh.setMatrixAt(i, m4);
        });
        boxMesh.instanceMatrix.needsUpdate = true;
        const prevShots = new Map(((s.a.state.items && s.a.state.items.s) || []).map((r) => [r[0], r]));
        for (const im of itemPools.values()) im.count = 0;
        let n = 0; const shotRows = [], trapRows = [];
        for (const r of it.s || []) {
          if (n >= 32) break;
          const o = prevShots.get(r[0]);
          p.set(o ? lerp(o[1], r[1], s.t) : r[1], o ? lerp(o[2], r[2], s.t) : r[2], o ? lerp(o[3], r[3], s.t) : r[3]);
          const pool = itemPool(r[4], "shot");
          if (pool) { q.setFromAxisAngle(_up, now * 7 + r[0]); sc.setScalar(1); m4.compose(p, q, sc); pool.setMatrixAt(pool.count++, m4); continue; }   // a garage kart's invented shot
          if (ICON.shot) { shotRows.push([r[0], p.x, p.y, p.z, r[4], r[5]]); continue; }   // R5: the HUD icon rides the projectile (itemfx.js)
          q.identity(); sc.setScalar(1 + 0.15 * Math.sin(now * 20 + r[0])); m4.compose(p, q, sc); shotMesh.setMatrixAt(n++, m4);
          if (Math.random() < 0.5 * QUALITY[tier].fx) fx.sparks([p.x, p.y, p.z], { count: 1, color: SKIN("shot"), speed: 1, size: 0.08, life: 0.25, gravity: 0 });
        }
        shotMesh.count = n; shotMesh.instanceMatrix.needsUpdate = true;
        if (ICON.trap) for (const r of it.t || []) if (!itemPool(r[4], "trap")) trapRows.push(r);
        n = 0;
        for (const r of it.t || []) { if (n >= 16) break; p.set(r[1], r[2] + 0.02, r[3]); const pool = itemPool(r[4], "trap"); if (pool) { p.y += 0.5; q.setFromAxisAngle(_up, now * 1.5 + r[0]); sc.setScalar(1); m4.compose(p, q, sc); pool.setMatrixAt(pool.count++, m4); continue; } q.identity(); sc.setScalar(r[5] ? 1.5 + 0.35 * Math.abs(Math.sin(now * 14 + r[0])) : 1 + 0.06 * Math.sin(now * 5 + r[0])); m4.compose(p, q, sc); trapMesh.setMatrixAt(n++, m4); }
        trapMesh.count = ICON.trap ? 0 : n; trapMesh.instanceMatrix.needsUpdate = true;
        IFX().frame(now, dt, shotRows, trapRows, heldList, QUALITY[tier].fx); afx.frame(dt); v2.frame(dt);
        // 11/10 quick lag fix: on "auto" quality, 4 s of slow frames (avg > 26 ms ≈ < 38 fps) step the tier down once per 8 s
        if (cfg.quality === "auto" && raceState === "racing" && goAt >= 0 && clock - goAt > 8 && finishCam <= 0) { perfAcc += dt;   /* 11/12 e: not in the first 8 s (8 karts + the start in view + shaders warming) nor in the finish move — the data showed every M4 session dropped high → low at the start and never came back */ perfN++; if (perfAcc > 4) { const avg = perfAcc / perfN; perfAcc = 0; perfN = 0; if (avg > 0.026 && tier !== "low" && now - perfDown > 8) { perfDown = now; applyQuality(tier === "high" ? "medium" : "low"); console.info("[kart] slow frames", (avg * 1000).toFixed(0), "ms → quality", tier); } } } plateList.sort((a, b) => (a.rival ? -1 : b.rival ? 1 : a.self ? -1 : b.self ? 1 : b.s - a.s)); art.plates(declutterPlates(plateList.slice(0, raceState === "lobby" ? 8 : 3))); plateList.length = 0; if (!rivalSeen) art.rivalArrow(null); rivalSeen = false; driftFx?.frame(dt); heldList.length = 0;
        for (const im of itemPools.values()) im.instanceMatrix.needsUpdate = true;
      }

      // ---- camera: lobby orbit · finish orbit · chase (portrait: wider + further back) ----
      const fw = devFlag("__kartFollow"), camId = fw === "bot" ? Object.keys(eb).find((i) => eb[i].isBot) ?? myId : fw && eb[fw] ? fw : myId;   // dev: __kartFollow = an entity id → the camera rides that kart
      const me = karts.get(camId), meE = eb[camId], P = portrait();
      if (!(me && meE) || lobby || finishCam > 0) speedLines.set(0, dt);
      cine((introT > 0 && raceState === "countdown") || (finishCam > 0 && finishCam < FIN_T - 0.15 && raceState === "racing"));
      if (me && meE && lobby) {
        // 11/10 h: the orbit scales with the kart (a bus no longer fills the screen); the ‹ › buttons hug the kart's
        // projected outline and the info row sits below it
        const ks = Math.max(1, me.size ?? 1), ang = now * 0.35, r = 6.5 * ks;
        camera.position.set(me.x + Math.sin(ang) * r, me.y + 2.4 * ks, me.z + Math.cos(ang) * r); camera.lookAt(me.x, me.y + 0.7 * ks, me.z);
        if (Math.abs(camera.fov - 55) > 0.05) { camera.fov = fov = 55; camera.updateProjectionMatrix(); }
        camera.updateMatrixWorld();
        { const L = pickEl.querySelector(".pk-l"), R = pickEl.querySelector(".pk-r");
          if (L && R) { PLV.set(me.x, me.y + 0.7 * ks, me.z).project(camera); const cx = (PLV.x + 1) / 2 * innerWidth, cy = (1 - PLV.y) / 2 * innerHeight;
            _pkR.setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(1.6 * ks).add(_pkC.set(me.x, me.y + 0.7 * ks, me.z)).project(camera);
            const rpx = Math.abs((_pkR.x + 1) / 2 * innerWidth - cx), half = 29, gap = 18;
            const lx = Math.max(12, cx - rpx - gap - half * 2), rx = Math.min(innerWidth - 12 - half * 2, cx + rpx + gap);
            L.style.left = lx.toFixed(0) + "px"; R.style.left = rx.toFixed(0) + "px"; R.style.right = "auto"; L.style.top = R.style.top = (cy - half).toFixed(0) + "px"; } }
        sun.position.set(me.x + 40, me.y + 75, me.z + 25); sun.target.position.set(me.x, me.y, me.z); sun.target.updateMatrixWorld();
        camInit = false;
      } else if (me && meE) {
        const champ = podiumKart();
        // 11/12 b cinematics (playtest: "the opening and the ending don't look good"): eased camera MOVES instead of a
        // static wide shot + a hard cut — the language of kart-racer intros (MK8: crane over the grid, then a move round
        // your kart that lands exactly on the chase camera, no cut), a crane-up hero shot at the finish, a low hero orbit
        // with confetti on the podium. ease = smoothstep; every shot ends where the next one starts.
        const ease = (u) => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); };
        if (champ) {   // podium: low hero orbit around the champion, breathing crane, bursts of confetti
          const ang = now * 0.28, r = 5.6 + Math.sin(now * 0.5) * 0.6, h = 1.0 + (Math.sin(now * 0.33) + 1) * 0.7;
          camTarget.set(champ.x + Math.sin(ang) * r, champ.y + h, champ.z + Math.cos(ang) * r); lookTarget.set(champ.x, champ.y + 0.9, champ.z);
          camPos.lerp(camTarget, Math.min(1, dt * 2.5)); camLook.lerp(lookTarget, Math.min(1, dt * 5)); fov = lerp(fov, 42, Math.min(1, dt * 2)); camInit = false;
          if (now - (podFx || 0) > 1.3) { podFx = now; const c = [0xffd23f, 0xff5a8a, 0x5ec8ff, 0x7ce38b][Math.floor(now) % 4]; fx.burst([champ.x + (Math.random() - 0.5) * 3, champ.y + 2.5, champ.z + (Math.random() - 0.5) * 3], { count: 34, color: c, size: 0.16, speed: 7, spread: 1, gravity: 6, life: 1.6, shape: "up" }); }
        } else if (introT > 0 && raceState === "countdown") {
          introT -= dt;
          const T0 = RACE.countdown, srvT = net.lastSnapshot?.state?.race?.state === "countdown" ? net.lastSnapshot.state.race.t : null, u = 1 - Math.max(0, srvT ?? introT) / T0, fx0 = Math.sin(me.yaw), fz0 = Math.cos(me.yaw), rx0 = Math.cos(me.yaw), rz0 = -Math.sin(me.yaw);
          const G = TRACK.grid?.[0] || me, ahead = Math.max(0, (G.x - me.x) * fx0 + (G.z - me.z) * fz0);
          const at = (f, sd, up) => _shotCam.set(me.x + fx0 * f + rx0 * sd, me.y + up, me.z + fz0 * f + rz0 * sd);
          const backD = CAM.back, upD = CAM.up;
          // 11/12 c: every shot stays BEHIND the kart (f ≤ 0) — the first try swung beside the grid and parked inside a start-arch pillar
          if (u < 0.45) {   // A: a high wide over the whole grid towards the gate, craning down to a low rear 3/4 of your kart
            const k = ease(u / 0.45); at(lerp(-20, -3.5, k), lerp(2, 4.5, k), lerp(13, 1.8, k));
            const la = lerp(Math.min(ahead, 25) + 6, 0, k); lookTarget.set(me.x + fx0 * la, me.y + 0.8, me.z + fz0 * la);
          } else {          // B: a move round your kart (rear 3/4 → right behind it) that ends ON the chase camera
            const k = ease((u - 0.45) / 0.55), a = lerp(Math.atan2(4.5, -3.5), Math.PI, k), r = lerp(Math.hypot(3.5, 4.5), backD, k);
            at(Math.cos(a) * r, Math.sin(a) * r, lerp(1.8, upD, k));
            lookTarget.set(me.x + fx0 * lerp(0, CAM.lookAhead, k), me.y + 0.7, me.z + fz0 * lerp(0, CAM.lookAhead, k));
          }
          camTarget.copy(_shotCam); cinFit(me, camTarget, dt);
          if (!camInit) { camPos.copy(camTarget); camLook.copy(lookTarget); camInit = true; }
          camPos.lerp(camTarget, Math.min(1, dt * 8)); camLook.lerp(lookTarget, Math.min(1, dt * 8)); fov = lerp(fov, lerp(52, CAM.fov, ease(u)), Math.min(1, dt * 4)); camYaw = me.yaw; camYawV = 0;
          if (introT <= 0) { camYaw = me.yaw; camYawV = 0; }   // hand-off: the chase camera starts exactly here (camInit stays true — no cut)
        } else if (finishCam > 0) {   // finish: from behind, a slow swing to a low front 3/4 hero shot that cranes up
          finishCam -= dt;
          // 11/12 d: the kart coasts to a stop on its own (server) — the swing (2.4 s) flows into a slow circling move round
          // it that lasts until the results; the orbit is anchored on the yaw AT the line, so the coast's steering never jerks it
          const ft = FIN_T - finishCam, k = ease(ft / 2.4), a = finYaw + lerp(Math.PI, Math.PI * 0.22, k) - Math.max(0, ft - 2.4) * 0.3, r = lerp(5.5, 4.4, k) + Math.max(0, Math.min(1, (ft - 2.4) / 2)) * (0.8 + Math.sin(ft * 0.6) * 0.5);
          camTarget.set(me.x + Math.sin(a) * r, me.y + lerp(1.3, 2.7, k) + Math.max(0, Math.min(1, (ft - 2.4) / 2)) * Math.sin(ft * 0.45) * 0.7, me.z + Math.cos(a) * r); cinFit(me, camTarget, dt);
          lookTarget.set(me.x, me.y + 0.7, me.z);
          camPos.lerp(camTarget, Math.min(1, dt * 5)); camLook.lerp(lookTarget, Math.min(1, dt * 8));
          fov = lerp(fov, lerp(56, 44, k), Math.min(1, dt * 3));
          camYaw = me.yaw;
        } else {
          // R5b: aim along where the kart is GOING (velocity) blended with where it points — in a drift the camera
          // follows the slide instead of the nose (SuperTuxKart / Stunt Rally chase cams); dead zone ≈ 2°, then a
          // critically damped angular spring (no lerp stiffness, no overshoot)
          const mvx = me.vxr ?? meE.vx, mvz = me.vzr ?? meE.vz;   // 11/11: the smoothed render velocity, not the raw 30 Hz snapshot
          const vyaw = Math.hypot(mvx, mvz) > 3 ? Math.atan2(mvx, mvz) : me.yaw;
          // 11/11 tunnel lock: inside an arch tunnel the camera sits RIGHT behind the kart — aims along the tunnel (the road),
          // no dead zone, fast springs — so weaving or a drift never swings the lens into the shell
          // 11/11 b: the lock starts 18 m BEFORE the mouth (the camera is already behind the kart when it drives in) and
          // snaps on the first frame — no swing-in from the side
          locate(me.x, me.z, _TL); const inTunnel = !!(TRACK.arches?.length) && TRACK.arches.some((a) => inSpan({ s0: (a.s0 - 18 / TRACK.L + 1) % 1, s1: (a.s1 + 6 / TRACK.L) % 1 }, _TL.s));
          if (inTunnel && !camTunnelWas) camTunnelT = 0; camTunnelWas = inTunnel; if (inTunnel) camTunnelT += dt;
          const road = Math.atan2(_TL.tx, _TL.tz);
          const aim = inTunnel ? (Math.cos(road - me.yaw) > 0 ? road : me.yaw) : me.yaw + Math.atan2(Math.sin(vyaw - me.yaw), Math.cos(vyaw - me.yaw)) * (meE.drift ? 0.65 : 0.4);
          { const err = Math.atan2(Math.sin(aim - camYaw), Math.cos(aim - camYaw)), dz = inTunnel ? 0 : 0.035, ex = Math.sign(err) * Math.max(0, Math.abs(err) - dz);
            if (!camInit || (inTunnel && camTunnelT < 0.05)) { camYaw = aim; camYawV = 0; } else { const r = smoothDamp(0, ex, camYawV, inTunnel ? 0.09 : meE.drift ? 0.32 : 0.2, dt); camYaw += r.x; camYawV = r.v; } }
          me.spdS = (me.spdS ?? Math.abs(meE.speed)) + (Math.abs(meE.speed) - (me.spdS ?? 0)) * Math.min(1, dt * 6);
          const sy = Math.sin(camYaw), cy = Math.cos(camYaw), spd = me.spdS;
          // low, close chase camera (speed feel); pulls back on boosts, swings a little to the outside of a drift
          const ks = Math.sqrt(me.curScale ?? me.size ?? 1), back = ks * CAM.back + spd * CAM.backSpeed + (meE.boost || meE.rush ? CAM.backBoost : 0) + (P ? 1.5 : 0), up = ks * CAM.up + spd * CAM.upSpeed + (P ? 0.6 : 0);
          let side = meE.drift ? -meE.drift * CAM.driftSide : 0;
          // 11/10 tunnels (TRACK.arches, the whale): no camera moves inside — a plain, tight chase right behind the kart
          const tunnel = inTunnel;
          if (tunnel) { camShot = null; side = 0; }
          // R5 dramatic angles: the camera rises before a drop (shows the plunge) and dips on a climb; low and wide in
          // the air; on the power lines it swings out to the side of the wire for a cinematic tracking shot
          const yAhead = groundY(me.x + sy * 22, me.z + cy * 22), grade = clamp((me.y - yAhead) / 22, -0.5, 0.5);
          camGrade += (grade - camGrade) * Math.min(1, dt * 2.5);
          camAir += ((meE.air ? 1 : 0) - camAir) * Math.min(1, dt * 3);
          camRail += ((meE.rail ? 1 : 0) - camRail) * Math.min(1, dt * 1.8);
          const upD = tunnel ? up * 0.8 : up + camGrade * CAM_RULES.grade - camAir * up * 0.45 + camRail * 1.2, backD = tunnel ? Math.min(back * 0.85, 5.2) : back + camAir * 1.6 + camRail * 1.5;
          side += camRail * CAM_RULES.railSide;
          camTarget.set(me.x - sy * backD + cy * side, me.y + upD, me.z - cy * backD - sy * side);
          lookTarget.set(me.x + sy * CAM.lookAhead, me.y + 0.7 - camGrade * 6 + camAir * 0.8, me.z + cy * CAM.lookAhead);
          // R5 camera director: timed shots on key moments, blended over the chase camera (shot sizes 远全中近特, moves
          // 推拉摇移甩); never longer than the moment, never while the player needs the usual view in a corner
          if (camShot) {
            camShot.t += dt;
            const S = camShot, u = S.t / S.dur;
            if (u >= 1) camShot = null;
            else {
              const w = Math.min(1, S.t / 0.25, (S.dur - S.t) / 0.35), k = w * w * (3 - 2 * w);
              const fx0 = Math.sin(camYaw), fz0 = Math.cos(camYaw), rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
              let bk = back, hu = up, sd = 0, lk = CAM.lookAhead, ly = 0.7, fv = 0;
              switch (S.kind) {
                case "push": bk = back * 0.55; hu = up * 0.75; fv = -4; break;                                   // 推 → 近景
                case "pull": bk = back * 2.1; hu = up * 2.2; ly = 0.4; fv = 6; break;                            // 拉 → 全景
                case "pan": bk = back * 1.1; hu = up * 1.6; lk = CAM.lookAhead + 10; ly = -3; break;               // 摇 → down the dive
                case "whip": { const a = Math.sin(u * Math.PI) * 0.45 * S.dir; sd = Math.sin(a) * back; bk = Math.cos(a) * back; fv = 8 * Math.sin(u * Math.PI); break; }   // 甩: a short swing + whip-zoom, the road stays in view
                case "close": { const orbit = (u - 0.5) * 0.9 * S.dir; bk = -3.2 * Math.cos(orbit); sd = 2.2 * S.dir + 3.2 * Math.sin(orbit); hu = 0.9; lk = -0.5; ly = 0.6; fv = -10; break; }   // 特写 with a slow arc (moving shot, motivated by the spin)
                case "wide": { const e = u * u * (3 - 2 * u); bk = back * (3.4 - 1.6 * e); hu = up * (4.5 - 2.6 * e); sd = (9 - 4 * e) * S.dir; ly = 0; fv = 4 * (1 - e); break; }   // 远景 crane-down that settles toward the chase
                case "top": bk = 9; hu = 17; sd = 9 * S.dir; lk = 6; ly = 0; break;                              // 俯视 from the upper left / right (key moments only)
              }
              const hh = S.kind === "close" || S.kind === "wide" ? 0.12 : 0;   // a breath of handheld drift on the cinematic shots only
              _shotCam.set(me.x - fx0 * bk + rx * sd + hh * Math.sin(now * 1.7), me.y + hu + hh * Math.sin(now * 2.3 + 1), me.z - fz0 * bk + rz * sd + hh * Math.sin(now * 1.3 + 2));
              _shotLook.set(me.x + fx0 * lk, me.y + ly, me.z + fz0 * lk);
              camTarget.lerp(_shotCam, k); lookTarget.lerp(_shotLook, k); fovShot = fv * k;
            }
          } else fovShot = 0;
          // R5: a building or a hill between the kart and the chase camera → glide up to a top-down view until it clears
          // spring arm first (pull the camera in front of the obstacle, like a boom); only when even a short arm is
          // blocked does it rise to the top-down view
          const free = chaseBlocked(me, camTarget), armLen = camTarget.distanceTo(_cb.set(me.x, me.y + 1.1, me.z));
          camArm += ((free < 1 ? free : 1) - camArm) * Math.min(1, dt * (free < camArm ? 12 : 2.5));
          if (camArm < 0.999) camTarget.lerp(_cb.set(me.x - sy * 2.4 * ks, me.y + 2.4 * ks, me.z - cy * 2.4 * ks), 1 - Math.max(camArm - 0.06, 0));   // 11/12 d: shortest arm = right behind + above the helmet, never INTO the head (the face showed through the back of it at the whale exit)
          camBlockT = free * armLen < 3.5 ? camBlockT + dt : 0;
          const blocked = camBlockT > 0.12;   // a pole or a post flicking past does not count
          camTopHold = blocked && !tunnel && !CAM_RULES.noTopView ? 0.45 : tunnel || CAM_RULES.noTopView ? 0 : Math.max(0, camTopHold - dt); if (tunnel) camTop = 0;   // rules: the spring arm + hidden occluders handle a blocked view
          camTop += ((camTopHold > 0 ? 1 : 0) - camTop) * Math.min(1, dt * (camTopHold > 0 ? 5 : 1.6));
          if (camTop > 0.001) {
            const k = camTop * camTop * (3 - 2 * camTop);
            { const sdir = camShot?.dir ?? 1, rxl = Math.cos(camYaw), rzl = -Math.sin(camYaw); camTarget.lerp(_topCam.set(me.x - sy * 9 + rxl * 9 * sdir, me.y + 9 + spd * 0.05, me.z - cy * 9 + rzl * 9 * sdir), k); }   // high three-quarter view from the upper left / right (not straight down)
            lookTarget.lerp(_topLook.set(me.x + sy * 5, me.y, me.z + cy * 5), k);
          }
          // 11/10 h: in / near the whale the camera's arm stops just inside its shell (ray from the kart to the camera spot),
          // so the shell never ends up between the lens and your kart
          if (tunnel && trackRoot?.userData.archMeshes?.length) {
            _cb.set(me.x, me.y + 1.1, me.z); _archDir.subVectors(camTarget, _cb); const len = _archDir.length();
            if (len > 0.5) { _archRay.set(_cb, _archDir.multiplyScalar(1 / len)); _archRay.far = len + 0.6; const hit = _archRay.intersectObjects(trackRoot.userData.archMeshes, false)[0];
              if (hit) { const d = Math.max(1.2, hit.distance - 0.6); camTarget.copy(_cb).addScaledVector(_archDir, d); camPos.lerp(camTarget, 0.5); } }
          }
          if (!camInit) { camPos.copy(camTarget); camLook.copy(lookTarget); camPosV.set(0, 0, 0); camLookV.set(0, 0, 0); camInit = true; }
          // R5b: critically damped springs — position lags a touch more sideways than up/down, the aim point is quicker;
          // on accel the camera falls back by itself (speed feel), and it settles without the rubber-band of a lerp
          damp3(camPos, camTarget, camPosV, camTop > 0.2 || camShot ? 0.22 : inTunnel ? (camTunnelT < 0.35 ? 0.03 : 0.07) : 0.14, dt);
          damp3(camLook, lookTarget, camLookV, 0.07, dt);
          // steering lean: roll a few degrees into the turn (STK cam_roll_angle), springy
          { const want = clamp(-meE.steer * 0.045 - (meE.drift || 0) * 0.03, -CAM_RULES.roll, CAM_RULES.roll) * (camShot || camTop > 0.2 || tunnel ? 0 : 1), r = smoothDamp(camRoll, want, camRollV, 0.18, dt); camRoll = r.x; camRollV = r.v; }
          const wantFov = fovShot + CAM.fov + (P ? 10 : 0) + Math.min(1, spd / PHYS.maxSpeed) * CAM.fovSpeed + (meE.boost || meE.rush ? Math.min(CAM.fovBoost, CAM_RULES.fovBoostMax) : 0) + Math.min(fovPunch, CAM_RULES.fovPunchMax);
          fov = lerp(fov, wantFov, Math.min(1, dt * 6));
          fovPunch = Math.max(0, fovPunch - dt * 30);
          // speed rush: radial blur + chromatic split eases in while boosting, plus a short punch on each boost start / tier-up
          const rushWant = (meE.rush ? 1 : meE.boost ? 0.6 : 0) + boostKick;
          rushAmt += (rushWant - rushAmt) * Math.min(1, dt * (rushWant > rushAmt ? 10 : 4)); boostKick = Math.max(0, boostKick - dt * 2.5);
          polish.setBoost?.(QUALITY[tier].fx >= 0.7 ? rushAmt : 0);
          speedLines.set(Math.min(0.7, (meE.rush ? 0.6 : meE.boost ? 0.45 : 0) + (meE.draft ? 0.15 : 0)), dt);   // 11/05: only boost / rush / slipstream — at plain top speed the screen stays clean
        }
        // 11/12 d: head guard (every shot but the podium) — the lens never comes within 2.2 m of your driver's head: closer,
        // the 0.3 m near plane cuts the head open and the face shows through the back of it (seen at the whale exit)
        if (me && meE && !lobby && !podiumKart()) { const ks = Math.sqrt(me.curScale ?? me.size ?? 1), hx = camPos.x - me.x, hz = camPos.z - me.z, hy = me.y + 1.15 * ks, minD = 2.2 * ks, h2 = hx * hx + hz * hz;
          if (h2 + (camPos.y - hy) ** 2 < minD * minD) camPos.y = Math.max(camPos.y, hy + Math.sqrt(Math.max(0, minD * minD - h2))); }
        // black-screen guard: a NaN anywhere in the camera chain (a spring, a shot, a bad snapshot) blanks the frame for good
        if (!Number.isFinite(camPos.x + camPos.y + camPos.z) || !Number.isFinite(camLook.x + camLook.y + camLook.z) || camPos.distanceToSquared(camLook) < 1e-6) {
          const yy = Number.isFinite(me.yaw) ? me.yaw : 0; camPos.set(me.x - Math.sin(yy) * 7, me.y + 3.2, me.z - Math.cos(yy) * 7); camLook.set(me.x, me.y + 0.8, me.z);
          if (!Number.isFinite(fov)) fov = 64; camRoll = 0; camShot = null; console.warn("[kart] camera reset (non-finite)");
        }
        if (safeCamT > 0) { safeCamT -= dt; const yy = Number.isFinite(me.yaw) ? me.yaw : 0; camPos.set(me.x - Math.sin(yy) * 8, me.y + 4.5, me.z - Math.cos(yy) * 8); camLook.set(me.x, me.y + 1, me.z); camRoll = 0; }
        diveCamera(me); pushOutOfKarts(camPos, karts.get(myId)); clearKarts(camPos, me, karts.get(myId));
        const gy = groundY(camPos.x, camPos.z) + 0.8; if (Number.isFinite(gy) && camPos.y < gy) camPos.y = gy;
        camera.position.copy(camPos);
        // R5b procedural noise (Cinemachine noise profile): a faint high-frequency rumble at top speed / on rough ground
        { const sp = Math.min(1, Math.abs(meE.speed) / PHYS.maxSpeed), amp = (sp * sp * 0.025 + (meE.surf ? 0.03 : 0) + (meE.boost ? 0.02 : 0)) * (camShot ? 0.3 : 1) * CAM_RULES.shake;
          if (amp > 0.002) camera.position.add(_nz.set(amp * (Math.sin(now * 23.1) + 0.5 * Math.sin(now * 37.7 + 1.3)), amp * (Math.sin(now * 29.3 + 0.7) + 0.5 * Math.sin(now * 41.9)), 0)); }
        camera.lookAt(camLook);
        if (Math.abs(camRoll) > 1e-4) camera.rotateZ(camRoll);
        director.frame(me.root?.position ?? me, camera.position, dt, { mode: camShot?.kind ?? (camTop > 0.2 ? "俯视" : "跟车"), arm: camArm, speed: Math.abs(meE.speed) });
        { const W = TRACK.waterY, podK = podiumKart(), kartWet = W != null && (podK || me).y < W - 0.3;   // 11/10 b: on the podium the CHAMPION decides above / under the sea (it flickered when your own kart sat in the sea)
          if (W != null && kartWet && podK && camPos.y > W - 0.3) { camPos.y = W - 0.3; camera.position.y = Math.min(camera.position.y, W - 0.3); camera.lookAt(camLook); }
          if (W != null && !kartWet && camPos.y < W + 0.35) { camPos.y = W + 0.35; camera.position.y = Math.max(camera.position.y, W + 0.35); camera.lookAt(camLook); }   // a kart above the sea keeps the lens above the surface
          setUnderwater(W != null && TRACK.underwater.length > 0 && kartWet && camPos.y < W - 0.15); }
        if (raceState === "final" || raceState === "between") { if (!podiumClear) { podiumClear = true; restoreOccluders(); } }   // 11/10 results: the camera orbits the champion — props popping in and out made the screen flash
        else { podiumClear = false; clearView(me); }
        if (meE.boost || meE.rush) { if (boostVig <= 0) { boostVig = 1; fx.vignette(0.5, { color: meE.rush ? "rgba(255,140,40,.55)" : "rgba(94,241,255,.55)", decay: 1.2 }); } else fx.vignette(1.2 * dt); } else boostVig = 0;
        if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = fov; camera.updateProjectionMatrix(); }
        { const sp = tod.sunPos || [40, 75, 25]; sun.position.set(me.x + sp[0], me.y + sp[1], me.z + sp[2]); } sun.target.position.set(me.x, me.y, me.z); sun.target.updateMatrixWorld();
        // R5 rim light: from behind the karts toward the camera, so their silhouettes catch a bright edge (MK8 / toy look)
        { const dx = me.x - camera.position.x, dz = me.z - camera.position.z, d = Math.hypot(dx, dz) || 1; rimLight.position.set(me.x + (dx / d) * 30, me.y + 14, me.z + (dz / d) * 30); rimLight.target.position.set(me.x, me.y + 0.5, me.z); rimLight.target.updateMatrixWorld(); rimLight.intensity = todName === "night" ? 0.5 : 1.1; }
        // wrong way: driving against the road direction for a while
        locate(me.x, me.z, LW);
        if (raceState === "racing" && sectionMarks.length) {   // named sections of a wish track: a callout when you enter one
          if (lastSecS != null) for (const m of sectionMarks) { const a = progressDelta(lastSecS, m.s), b = progressDelta(LW.s, m.s); if (a > 0 && b <= 0 && a < 0.05) showSection(m.name); }
          lastSecS = LW.s;
        } else lastSecS = null;
        const along = meE.vx * LW.tx + meE.vz * LW.tz;
        wrongT = raceState === "racing" && along < -3 && !meE.spin ? wrongT + dt : 0;
        if (wrongT > 1.2 && wrongT - dt <= 1.2) sfx("ui_error", { volume: 0.5 });
        // tips in the first race
        if (raceNumber <= 1 && TRACK.shortcut && raceState === "racing") { const d = ((TRACK.shortcut.sA - LW.s + 1) % 1) * TRACK.L; if (d < 70 && d > 20) tip("tip_shortcut"); }
      } else if ((raceState === "racing" || raceState === "countdown" || raceState === "final" || raceState === "between") && karts.size) {
        // spectator / big screen: chase the leader (the champion on the podium), swapping smoothly when the lead changes
        let lid = null, best = 1e9; for (const [id] of karts) { const r = eb[id]?.rank || eb[id]?.rk || 999; if (r < best) { best = r; lid = id; } }   // the field is rank (rk never existed: the spectator camera never moved)
        const L0 = karts.get(lid);
        if (L0) {
          const sy = Math.sin(L0.yaw), cy = Math.cos(L0.yaw), orbit = raceState === "racing" ? 0 : now * 0.4;
          if (orbit) camTarget.set(L0.x + Math.sin(orbit) * 7, L0.y + 2.5, L0.z + Math.cos(orbit) * 7);
          else camTarget.set(L0.x - sy * 9, L0.y + 4.5, L0.z - cy * 9);
          lookTarget.set(L0.x + sy * 4, L0.y + 0.8, L0.z + cy * 4);
          if (!camInit) { camPos.copy(camTarget); camLook.copy(lookTarget); camInit = true; }
          camPos.lerp(camTarget, Math.min(1, dt * 3)); camLook.lerp(lookTarget, Math.min(1, dt * 5));
          if (!Number.isFinite(camPos.x + camPos.y + camPos.z + camLook.x + camLook.y + camLook.z)) { camPos.copy(camTarget); camLook.copy(lookTarget); }   // black-screen guard
          diveCamera(L0); pushOutOfKarts(camPos);
          const gy = groundY(camPos.x, camPos.z) + 0.8; if (Number.isFinite(gy) && camPos.y < gy) camPos.y = gy;
          camera.position.copy(camPos); camera.lookAt(camLook);
          // spectators get the same underwater look and see-through props as racers (else: the water's underside / a wall)
          setUnderwater(TRACK.waterY != null && TRACK.underwater.length > 0 && camPos.y < TRACK.waterY - 0.15); clearView(L0);
          if (Math.abs(camera.fov - 62) > 0.05) { camera.fov = fov = 62; camera.updateProjectionMatrix(); }
          sun.position.set(L0.x + 40, L0.y + 75, L0.z + 25); sun.target.position.set(L0.x, L0.y, L0.z); sun.target.updateMatrixWorld();
        }
      } else {
        const p0 = trackPoint(0, specPos), ang = now * 0.15;
        camera.position.set(p0.x + Math.sin(ang) * 26, p0.y + 12, p0.z + Math.cos(ang) * 26); camera.lookAt(p0.x, p0.y + 1, p0.z);
        sun.position.set(p0.x + 40, p0.y + 75, p0.z + 25); sun.target.position.set(p0.x, p0.y, p0.z); sun.target.updateMatrixWorld();
      }
      // dev photo camera (scenery checks, never used by players): window.__photoCam = { p: [x, y, z], l: [x, y, z] }
      if (devFlag("__photoCam")?.follow) {   // dev: side shot that rides along with one kart (by driver name) — wheel / rig checks
        const PC = devFlag("__photoCam"); let fk = null; for (const [, k] of karts) if (k.name === PC.follow) fk = k;
        if (fk) { const r = fk.root, yw = r.rotation.y, d = PC.dist ?? 4.5; camera.position.set(r.position.x + Math.cos(yw) * d, r.position.y + (PC.h ?? 1.2), r.position.z - Math.sin(yw) * d); camera.lookAt(r.position.x, r.position.y + 0.6, r.position.z); }
      } else if (devFlag("__photoCam")) { const PC = devFlag("__photoCam"); camera.position.set(...PC.p); camera.lookAt(...PC.l); if (PC.fov && camera.fov !== PC.fov) { camera.fov = PC.fov; camera.updateProjectionMatrix(); } sun.position.set(PC.l[0] + 40, PC.l[1] + 75, PC.l[2] + 25); sun.target.position.set(...PC.l); sun.target.updateMatrixWorld(); }
      if (DEV) window.__kartDev ||= { TRACK, trackPoint, karts, camera, myId: () => myId, get music() { return music; }, renderer: app.renderer, scene, get tier() { return tier; }, lockQuality: (n) => { cfg.quality = n; applyQuality(n); }, polish, setTod: (n) => applyTimeOfDay(n), get series() { return series; }, showCard, finCam: () => { finishCam = FIN_T; finYaw = karts.get(myId)?.yaw ?? 0; } };   // dev: profiling hooks (fixed tier, GPU timer queries)
      world?.update?.(dt, now);
      ghostFrame(meE, now);
      updateEngines(eb, meE);
      localSounds(meE);
      if (music) {   // procedural music: calm off the track, full band in the race, faster on the final lap
        const r = st.race, racing = r.state === "racing" && meE && !meE.fin;
        let rk = 0; if (!racing && (meE?.fin || r.state === "between" || r.state === "final")) { const rc = resCache.get(`${r.state}:${r.number}`), L = (r.state === "final" ? r.standings || rc?.standings : r.results || rc?.results) || []; const i = L.findIndex((x) => x.id === myId); rk = i >= 0 ? i + 1 : meE?.rank || musicRk || 0; }
        if (rk) musicRk = rk; else if (r.state === "racing" || r.state === "lobby" || r.state === "countdown") musicRk = 0; if (!racing && (r.state === "between" || r.state === "final" || meE?.fin) && musicRk) rk = musicRk;   // 11/10 c: sticky — the result music no longer restarts when a snapshot lacks the standings
        music.set({ mode: racing ? (meE.lap >= r.laps ? "final" : "race") : r.state === "countdown" ? "intro" : rk ? (rk === 1 ? "best" : rk <= 3 ? "good" : "bad") : "calm", key: TRACK.index || 0, night: todName === "night" });
        music.enabled = cfg.music !== false && !(audio && audio.muted);
      }
      // item roulette ticks
      if (meE && meE.roll) { rouletteT -= dt; if (rouletteT <= 0) { rouletteT = 0.075; sfx("ui_click", { volume: 0.25, rate: 1.4 + Math.random() * 0.3 }); } } else rouletteT = 0;
      onboard.frame(meE, dt);
      // drift coach (race 1): a big "hold SPACE" hint before the first corners until the player has drifted once
      if (meE && meE.drift) driftSeen = true;
      let coachOn = false;
      if (!smoke && !driftSeen && !onboard.active && raceNumber <= 1 && raceState === "racing" && meE && !meE.fin && Math.abs(meE.speed) > 10) { const a = maxCurvatureAhead(LW.s ?? 0, 5, 55); coachOn = a.k > 0.028; }
      if (coachOn !== coachShown) { coachShown = coachOn; coach.style.opacity = coachOn ? "1" : "0"; coach.style.transform = `translate(-50%, -50%) scale(${coachOn ? 1 : 0.8})`; }
      drawCharge(meE);
      samplePerf(dt);
      hudT -= dt;
      if (hudT <= 0) { hudT = 1 / 12; updateHud(st, meE, now); drawMinimap(eb); drawPick(eb); }
    },
  };
}


// ---- helpers for the realistic style ----
function fogFromSky(scene) {
  const img = scene.background && scene.background.image;
  if (!img || !img.data || !scene.fog) return;
  const { width, height, data } = img, ch = data.length / (width * height);
  const toF = data instanceof Uint16Array ? (v) => THREE.DataUtils.fromHalfFloat(v) : (v) => v;
  let r = 0, g = 0, b = 0, n = 0;
  for (let y = Math.floor(height * 0.5); y < Math.floor(height * 0.54); y++) for (let x = 0; x < width; x += 4) { const i = (y * width + x) * ch; r += toF(data[i]); g += toF(data[i + 1]); b += toF(data[i + 2]); n++; }
  const tm = (v) => { v /= n; return v / (1 + v); };
  scene.fog.color.setRGB(tm(r), tm(g), tm(b), THREE.LinearSRGBColorSpace);
}
/** Textured material via the engine library (a few CC0 sets ship without an AO map: built here from the maps they have). */
function makeTexMat(lib, info) {
  const NO_AO = new Set(["concrete", "wood", "rusty_metal", "tiles", "marble", "leather", "ice", "lava"]);
  const loader = new THREE.TextureLoader();
  return (name, { repeat = [1, 1], color = 0xffffff, roughness = 1, metalness, ...extra } = {}) => {
    if (!NO_AO.has(name)) return lib.material(name, { repeat, color, roughness, metalness, ...extra });
    const load = (map, srgb) => {
      const tx = loader.load(`../textures/${name}/${map}.jpg`);
      tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(repeat[0], repeat[1]); tx.anisotropy = 8;
      if (srgb) tx.colorSpace = THREE.SRGBColorSpace;
      if (info.nearest) { tx.magFilter = THREE.NearestFilter; tx.minFilter = THREE.NearestMipmapLinearFilter; }
      return tx;
    };
    const metal = /metal/.test(name);
    const m = new THREE.MeshStandardMaterial({ color, map: load("color", true), normalMap: load("normal"), roughnessMap: load("roughness"), roughness, metalness: metalness ?? (metal ? 1 : 0), ...extra });
    if (metal) m.metalnessMap = load("metalness");
    return m;
  };
}
