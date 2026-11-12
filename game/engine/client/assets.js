// GLB loading helpers: hero (pre-split parts), props, cloning, tinting, name tags.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import * as BufferGeometryUtils from "three/addons/utils/BufferGeometryUtils.js";
import { styleObject } from "./style.js";

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

export function loadGLB(url) {
  return new Promise((resolve, reject) => loader.load(url, resolve, undefined, (e) => reject(new Error(`failed to load ${url}: ${e?.message || e}`))));
}
export async function fetchJsonIfExists(url) {
  try { const r = await fetch(url, { cache: "no-cache" }); return r.ok ? await r.json() : null; } catch { return null; }
}

/**
 * Loads a hero GLB produced by the pipeline (root node "hero" with children part_00..).
 * Returns { root, parts, manifest, size, scale }. The root is scaled so its height == targetHeight
 * and positioned with its feet (bbox min y) at y=0, centered in x/z. Materials are converted to the style.
 */
export async function loadHero(url, { targetHeight = 1.8, style = "lowpoly", manifestUrl } = {}) {
  const gltf = await loadGLB(url);
  const root = new THREE.Group();
  root.name = "heroRoot";
  const src = gltf.scene;
  styleObject(src, style);
  const box = new THREE.Box3().setFromObject(src);
  const size = box.getSize(new THREE.Vector3());
  const scale = targetHeight / Math.max(size.y, 1e-4);
  src.scale.setScalar(scale);
  const center = box.getCenter(new THREE.Vector3());
  src.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
  root.add(src);
  const parts = {};
  src.traverse((o) => { if (/^part_\d+$/.test(o.name)) parts[o.name] = o; });
  const manifest = manifestUrl ? await fetchJsonIfExists(manifestUrl) : null;
  return { root, parts, manifest, size: size.multiplyScalar(scale), scale, gltf };
}

/** Deep clone of an object with per-clone materials (geometry shared). Parts are re-collected by name. */
export function instantiate(obj) {
  const root = obj.root ? obj.root.clone(true) : obj.clone(true);
  const parts = {};
  root.traverse((o) => {
    if (o.isMesh && !o.userData.outline) o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone();
    if (/^part_\d+$/.test(o.name)) parts[o.name] = o;
  });
  return { root, parts };
}

/**
 * Draw-call saver: merges every part of an instantiated hero EXCEPT the ones in `keep` into one static mesh
 * (one draw call, plus one outline hull in toon). Call it right after instantiate(), before adding to the scene.
 * Returns the same instance; its `parts` now holds only the kept parts plus `merged`.
 */
export function mergeParts(inst, { keep = [] } = {}) {
  const keepSet = new Set(keep);
  inst.root.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(inst.root.matrixWorld).invert();
  const geos = [], mats = [], toRemove = [];
  let hullMat = null;
  for (const [name, obj] of Object.entries(inst.parts)) {
    if (keepSet.has(name) || name === "merged") continue;
    obj.traverse((m) => {
      if (!m.isMesh) return;
      if (m.userData.outline) { hullMat ||= m.material; return; }
      const g = m.geometry.clone();
      m.updateWorldMatrix(true, false);
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(rootInv, m.matrixWorld));
      geos.push(g); mats.push(Array.isArray(m.material) ? m.material[0] : m.material);
    });
    toRemove.push(obj);
  }
  if (geos.length === 0) return inst;
  const unique = [...new Set(mats)];
  const merged = BufferGeometryUtils.mergeGeometries(geos, true);
  if (!merged) return inst; // attribute sets differ; keep parts separate
  for (let i = 0; i < merged.groups.length; i++) merged.groups[i].materialIndex = unique.indexOf(mats[i]);
  const mesh = new THREE.Mesh(merged, unique.length === 1 ? unique[0] : unique);
  mesh.name = "merged"; mesh.castShadow = mesh.receiveShadow = true;
  if (hullMat) { const hull = new THREE.Mesh(merged, hullMat); hull.userData.outline = true; mesh.add(hull); }
  for (const o of toRemove) { o.parent?.remove(o); delete inst.parts[o.name]; }
  inst.root.add(mesh);
  inst.parts.merged = mesh;
  return inst;
}

/** Mixes `color` into every (non-outline) material under `object`. amount 0..1. */
export function tintMaterials(object, color, amount = 0.35) {
  const c = new THREE.Color(color);
  object.traverse((o) => {
    if (!o.isMesh || o.userData.outline) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!m.color) continue;
      if (!m.userData.baseColor) m.userData.baseColor = m.color.clone();
      m.color.copy(m.userData.baseColor).lerp(c, amount);
    }
  });
}

/** Simple placeholder hero (capsule + visor) used until the real asset arrives. */
export function makePlaceholderHero(color = 0xffaa33, height = 1.8) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(height * 0.22, height * 0.5, 4, 8), new THREE.MeshStandardMaterial({ color, roughness: 0.8 }));
  body.position.y = height * 0.5; body.castShadow = true; g.add(body);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(height * 0.3, height * 0.08, height * 0.1), new THREE.MeshStandardMaterial({ color: 0x222233 }));
  visor.position.set(0, height * 0.72, height * 0.2); g.add(visor);
  g.userData.placeholder = true;
  return g;
}

/** Canvas-based floating name tag. Scale is in world units; call tag.position.y = height above feet. */
export function makeNameTag(text, { color = "#ffffff", bg = "rgba(0,0,0,0.45)", worldHeight = 0.35 } = {}) {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  ctx.font = "bold 40px system-ui, sans-serif";
  const w = Math.ceil(ctx.measureText(text).width) + 36;
  canvas.width = Math.max(64, w); canvas.height = 64;
  ctx.font = "bold 40px system-ui, sans-serif";
  ctx.fillStyle = bg; roundRect(ctx, 0, 4, canvas.width, 56, 14); ctx.fill();
  ctx.fillStyle = color; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(text, canvas.width / 2, 34);
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: true, transparent: true }));
  sprite.scale.set((canvas.width / canvas.height) * worldHeight, worldHeight, 1);
  sprite.center.set(0.5, 0);
  return sprite;
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

/** Player color by index (consistent across clients). */
export const PLAYER_COLORS = [0xff5252, 0x448aff, 0x69f0ae, 0xffd740, 0xe040fb, 0x40c4ff, 0xff6e40, 0xb2ff59];
export function playerColor(i) { return PLAYER_COLORS[i % PLAYER_COLORS.length]; }
