// Visual style presets shared by every game: lighting, sky, material conversion, outlines, palettes.
import * as THREE from "three";

export const STYLE_INFO = {
  lowpoly: { sky: 0x9fd3ff, horizon: 0xf2e9d8, fog: [0xcfe6ff, 60, 220], sun: 2.6, hemi: 1.1, outline: false, flat: true, nearest: false,
    palette: [0xf4a261, 0x2a9d8f, 0xe76f51, 0xe9c46a, 0x8ab17d, 0x6d6875, 0xf6bd60, 0x84a59d, 0xf28482, 0x457b9d] },
  toon: { sky: 0x7cc7ff, horizon: 0xffffff, fog: [0xa8dcff, 80, 260], sun: 2.2, hemi: 1.4, outline: true, flat: false, nearest: false,
    palette: [0xff6b6b, 0x4ecdc4, 0xffe66d, 0x5f6cff, 0xff9f1c, 0x2ec4b6, 0xe71d36, 0x9b5de5, 0x00bbf9, 0xf15bb5] },
  pbr: { sky: 0x6b8fb5, horizon: 0xd9dfe6, fog: [0x9aa8b8, 50, 200], sun: 3.2, hemi: 0.8, outline: false, flat: false, nearest: false,
    palette: [0x8d7b68, 0x5a6b73, 0xa4907c, 0x3c4a52, 0xc8b6a6, 0x6e7f80, 0x9c6644, 0x4f6d7a, 0xb08968, 0x2f3e46] },
  voxel: { sky: 0x82c8ff, horizon: 0xe6f7ff, fog: [0xbfe7ff, 70, 240], sun: 2.4, hemi: 1.2, outline: false, flat: true, nearest: true,
    palette: [0x7cb342, 0x8d6e63, 0x4fc3f7, 0xffb300, 0xef5350, 0xab47bc, 0x26a69a, 0xffee58, 0x5c6bc0, 0xbdbdbd] },
};

export function palette(styleId) { return (STYLE_INFO[styleId] || STYLE_INFO.lowpoly).palette; }

/** Sets up renderer, sky, fog and lights for a style. Returns the preset (with .sun light for shadow tuning). */
export function applyStylePreset(renderer, scene, styleId, { shadows = true } = {}) {
  const info = STYLE_INFO[styleId] || STYLE_INFO.lowpoly;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = styleId === "pbr" ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = shadows;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  scene.background = new THREE.Color(info.sky);
  scene.fog = new THREE.Fog(info.fog[0], info.fog[1], info.fog[2]);
  const hemi = new THREE.HemisphereLight(info.sky, info.horizon, info.hemi);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, info.sun);
  sun.position.set(30, 50, 20);
  sun.castShadow = shadows;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 160;
  sun.shadow.camera.left = -40; sun.shadow.camera.right = 40; sun.shadow.camera.top = 40; sun.shadow.camera.bottom = -40;
  sun.shadow.bias = -0.0005;
  scene.add(sun, sun.target);
  if (styleId === "pbr") {
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironmentLite(), 0.04).texture;
  }
  return { id: styleId, info, sun, hemi, outline: info.outline, flat: info.flat };
}

/** A tiny procedural environment for PBR reflections (no HDR download needed). */
class RoomEnvironmentLite extends THREE.Scene {
  constructor() {
    super();
    const geo = new THREE.BoxGeometry();
    const mat = new THREE.MeshStandardMaterial({ side: THREE.BackSide, color: 0x888888, roughness: 1, metalness: 0 });
    const room = new THREE.Mesh(geo, mat); room.scale.setScalar(20); this.add(room);
    const light = new THREE.PointLight(0xffffff, 400, 30); light.position.set(0, 8, 0); this.add(light);
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(8, 4), new THREE.MeshBasicMaterial({ color: 0xffffff })); panel.position.set(0, 9.5, 0); panel.rotation.x = Math.PI / 2; this.add(panel);
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), new THREE.MeshBasicMaterial({ color: 0x88aaff })); sky.position.set(-9.5, 2, 0); sky.rotation.y = Math.PI / 2; this.add(sky);
  }
}

let toonGradient = null;
function gradientMap() {
  if (toonGradient) return toonGradient;
  const data = new Uint8Array([60, 130, 220, 255]);
  toonGradient = new THREE.DataTexture(data, 4, 1, THREE.RedFormat);
  toonGradient.minFilter = toonGradient.magFilter = THREE.NearestFilter;
  toonGradient.needsUpdate = true;
  return toonGradient;
}

/** Converts a material (typically MeshStandardMaterial from a GLB) to fit the style. */
export function convertMaterial(mat, styleId) {
  const info = STYLE_INFO[styleId] || STYLE_INFO.lowpoly;
  const map = mat.map || null;
  if (map && info.nearest) { map.magFilter = THREE.NearestFilter; map.minFilter = THREE.NearestMipmapNearestFilter; map.needsUpdate = true; }
  if (styleId === "toon") {
    const m = new THREE.MeshToonMaterial({ color: mat.color ? mat.color.clone() : 0xffffff, map, gradientMap: gradientMap(), emissive: mat.emissive ? mat.emissive.clone() : 0x000000, emissiveMap: mat.emissiveMap || null, transparent: !!mat.transparent, opacity: mat.opacity ?? 1, alphaTest: mat.alphaTest ?? 0, side: mat.side, vertexColors: !!mat.vertexColors });
    m.name = mat.name; return m;
  }
  if (styleId === "pbr") { mat.envMapIntensity = 0.8; return mat; }
  // lowpoly / voxel: flat shaded, no metalness.
  const m = new THREE.MeshStandardMaterial({ color: mat.color ? mat.color.clone() : 0xffffff, map, roughness: 0.9, metalness: 0, flatShading: info.flat, emissive: mat.emissive ? mat.emissive.clone() : 0x000000, emissiveMap: mat.emissiveMap || null, transparent: !!mat.transparent, opacity: mat.opacity ?? 1, alphaTest: mat.alphaTest ?? 0, side: mat.side, vertexColors: !!mat.vertexColors });
  m.name = mat.name; return m;
}

/** Material for inverted-hull outlines (pushes vertices along their normals). */
export function createOutlineMaterial(thickness = 0.02, color = 0x101018) {
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uOutline = { value: thickness };
    shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>\n transformed += normalize(normal) * uOutline;`).replace("void main() {", "uniform float uOutline;\nvoid main() {");
  };
  m.customProgramCacheKey = () => `outline-${thickness}`;
  return m;
}

/** Applies style materials (+ outlines, shadows) to every mesh under `root`. Safe to call once per loaded object. */
export function styleObject(root, styleId, { outline = STYLE_INFO[styleId]?.outline, outlineThickness = 0.02, shadows = true } = {}) {
  const outlineMat = outline ? createOutlineMaterial(outlineThickness) : null;
  const toAdd = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = shadows; o.receiveShadow = shadows;
    o.material = Array.isArray(o.material) ? o.material.map((m) => convertMaterial(m, styleId)) : convertMaterial(o.material, styleId);
    if (outlineMat && !o.isInstancedMesh && !o.userData.outline) {
      const hull = new THREE.Mesh(o.geometry, outlineMat);
      hull.userData.outline = true; hull.castShadow = false; hull.receiveShadow = false;
      toAdd.push([o, hull]);
    }
  });
  for (const [o, hull] of toAdd) o.add(hull);
  return root;
}

/** Outline twin for an InstancedMesh: shares the instanceMatrix attribute so it follows instances for free. */
export function makeOutlineInstanced(inst, thickness = 0.03) {
  const twin = new THREE.InstancedMesh(inst.geometry, createOutlineMaterial(thickness), inst.count);
  twin.instanceMatrix = inst.instanceMatrix;
  twin.frustumCulled = inst.frustumCulled;
  twin.userData.outline = true;
  return twin;
}

/** Simple material for procedural geometry in the current style. */
export function solidMaterial(styleId, color, extra = {}) {
  const info = STYLE_INFO[styleId] || STYLE_INFO.lowpoly;
  if (styleId === "toon") return new THREE.MeshToonMaterial({ color, gradientMap: gradientMap(), ...extra });
  return new THREE.MeshStandardMaterial({ color, roughness: styleId === "pbr" ? 0.6 : 0.95, metalness: styleId === "pbr" ? 0.1 : 0, flatShading: info.flat, ...extra });
}
