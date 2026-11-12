// Item Kart — the polish layer (GDD v1.3 art direction: "精致风格化", polished stylized — soft image-based light,
// clean saturated colors, a little bloom, soft shadows, crisp edges). DO NOT EDIT for theming.
//   • image-based light: the time of day's HDRI (templates/_hdri, Poly Haven CC0) as scene.environment, the painted
//     gradient sky stays the background
//   • tone mapping (Khronos PBR Neutral keeps the theme colors; ACES for the pbr style), soft shadows
//   • post FX by quality tier: high = MSAA ×4 + GTAO (contact shadows) + bloom + grade; medium = SMAA + bloom + grade;
//     low = none. Kart paint is a clear-coated physical material (car-paint gloss) on high / medium, plain on low
//   • stylized PBR materials with procedural micro-detail (no texture downloads)
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { SMAAPass } from "three/addons/postprocessing/SMAAPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { LOOK_T } from "../shared/tune.js";

// 11/10 perf: the bloom pass (5 blurred mips, half-float) costs 2-5 ms of GPU per frame — the biggest single item on
// the desktop profile. Daytime strength (~0.02, threshold 2) changes no visible pixel (mean diff 0.003/255), so the pass
// only runs when it is strong enough to see (sunset / night, or turned up in the render panel).
const BLOOM_MIN = 0.04;
/** Per time of day: HDRI, how much light it gives, exposure, bloom, grade. */
const LOOK = {
  day:    { hdri: "day",    env: 0.5,  exposure: 0.78, bloom: 0.06, threshold: 1.3, sat: 1.07, contrast: 1.07, tint: [1.0, 1.0, 1.0],   vignette: 0.22 },
  sunset: { hdri: "sunset", env: 0.5,  exposure: 0.85, bloom: 0.22, threshold: 0.9,  sat: 1.1,  contrast: 1.06, tint: [1.04, 0.99, 0.95], vignette: 0.3 },
  night:  { hdri: "night",  env: 0.35, exposure: 1.0,  bloom: 0,   /* 11/10 e: no bloom pass at night (2-4 ms, fixed cost) — lamps + headlights carry their own glow halos (client/game.js) */ threshold: 0.75, sat: 1.06, contrast: 1.08, tint: [0.95, 0.98, 1.06], vignette: 0.38 },
};

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uSat: { value: 1.1 }, uContrast: { value: 1.05 }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uVignette: { value: 0.25 }, uLift: { value: 0 }, uSplit: { value: 0.6 } },
  vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uSat; uniform float uContrast; uniform vec3 uTint; uniform float uVignette; uniform float uLift; uniform float uSplit; varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv); vec3 col = c.rgb;
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, uSat);
      col = (col - 0.5) * uContrast + 0.5;
      col *= uTint;
      // R5 split toning (MK8 look): cool, airy shadows and warm sunlit highlights
      col *= mix(vec3(1.0), mix(vec3(0.95, 0.985, 1.06), vec3(1.0), smoothstep(0.15, 0.6, l)), uSplit);   // art guide: cool shade only, no orange cast on the highlights
      col = uLift + col * (1.0 - uLift);   // lift: airy shadows (the darkest tones never go black)
      vec2 d = vUv - 0.5; col *= 1.0 - uVignette * dot(d, d) * 1.6;
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), c.a);
    }`,
};

/** Tileable value noise → height → normal map (Sobel) + roughness map, as DataTextures. Cheap, deterministic. */
function detailMaps(size, { scale = 8, octaves = 4, strength = 1.5, roughBase = 0.75, roughVar = 0.15, seed = 1 } = {}) {
  const rnd = (i) => { let h = Math.imul(i ^ seed * 0x9e3779b1, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const H = new Float32Array(size * size);
  for (let o = 0; o < octaves; o++) {
    const cells = scale << o, amp = 1 / (1 << o);
    const g = (x, y) => rnd(((x % cells + cells) % cells) * 7919 + ((y % cells + cells) % cells) * 104729 + o * 1299709);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const fx = (x / size) * cells, fy = (y / size) * cells, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      const a = g(x0, y0), b = g(x0 + 1, y0), c = g(x0, y0 + 1), d = g(x0 + 1, y0 + 1);
      H[y * size + x] += amp * ((a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy);
    }
  }
  const nrm = new Uint8Array(size * size * 4), rough = new Uint8Array(size * size * 4);
  const at = (x, y) => H[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength;
    const l = Math.hypot(dx, dy, 1), i = (y * size + x) * 4;
    nrm[i] = (-dx / l * 0.5 + 0.5) * 255; nrm[i + 1] = (-dy / l * 0.5 + 0.5) * 255; nrm[i + 2] = (1 / l * 0.5 + 0.5) * 255; nrm[i + 3] = 255;
    const r = Math.max(0, Math.min(1, roughBase + (at(x, y) / 1.9 - 0.5) * roughVar * 2)) * 255;
    rough[i] = rough[i + 1] = rough[i + 2] = r; rough[i + 3] = 255;
  }
  const tex = (data) => { const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t; };
  return { normal: tex(nrm), roughness: tex(rough) };
}

/**
 * createPolish({ app, style }) → { stylized, material(color, extra), surface(kind, repeat, extra), setTimeOfDay(name),
 *   setQuality(tier), render() }. `stylized` = the game's style is toon / lowpoly (they render polished stylized here).
 */
export function createPolish({ app, style, hdriBase = "../hdri" }) {
  const { renderer, scene, camera } = app;
  const stylized = style === "toon" || style === "lowpoly";
  const pbr = style === "pbr";
  renderer.toneMapping = pbr ? THREE.ACESFilmicToneMapping : THREE.NeutralToneMapping;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  if (app.preset?.sun) { app.preset.sun.shadow.radius = 3; app.preset.sun.shadow.blurSamples = 12; }

  // ---- image-based light ----
  const envCache = new Map();
  const pmrem = new THREE.PMREMGenerator(renderer);
  let todName = "day", look = LOOK.day, hemiBase = null;
  function loadEnv(name) {
    if (!envCache.has(name)) envCache.set(name, new HDRLoader().loadAsync(`${hdriBase}/${name}.hdr`).then((hdr) => { const t = pmrem.fromEquirectangular(hdr).texture; hdr.dispose(); return t; }).catch(() => null));
    return envCache.get(name);
  }
  let aoPass = null;
  /** Applies the time of day's look × the live look tune (shared/tune.js LOOK_T, the panel's 画面 group). */
  function applyLook() {
    const L = LOOK_T;
    renderer.toneMappingExposure = look.exposure * L.exposure;
    if (scene.environment) scene.environmentIntensity = look.env * L.env;
    if (bloom) { bloom.strength = look.bloom * L.bloom; bloom.threshold = L.threshold ?? look.threshold; bloom.enabled = bloom.strength >= BLOOM_MIN; }   // 11/10 d: the render panel may set the threshold
    grade.uniforms.uSat.value = look.sat * L.sat; grade.uniforms.uContrast.value = look.contrast * L.contrast; { const w = L.warm || 0; grade.uniforms.uTint.value.set(look.tint[0] * (1 + w), look.tint[1] * (1 + w * 0.3), look.tint[2] * (1 - w)); }
    grade.uniforms.uVignette.value = look.vignette * L.vignette; grade.uniforms.uLift.value = L.lift;
    if (aoPass) aoPass.blendIntensity = Math.min(1, 0.7 * L.ao);
  }
  function setTimeOfDay(name) {
    todName = LOOK[name] ? name : "day"; look = LOOK[todName];
    renderer.toneMappingExposure = look.exposure * LOOK_T.exposure;
    const want = todName;
    loadEnv(look.hdri).then((tex) => {
      if (!tex || want !== todName) return;
      scene.environment = tex; scene.environmentIntensity = look.env * LOOK_T.env;
      // the HDRI now supplies ambient light: dim the flat hemisphere fill so shapes keep their form
      const hemi = app.preset?.hemi; if (hemi) { if (hemiBase === null) hemiBase = hemi.intensity; hemi.intensity = Math.min(hemi.intensity, hemiBase * 0.5); }
    });
    applyLook();
  }

  // ---- post FX ----
  let composer = null, bloom = null, tier = "high";
  // speed rush (optimization plan B): radial blur + chromatic split toward the screen edges while boosting
  const boostPass = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uAmount: { value: 0 } },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uAmount; varying vec2 vUv;
      void main(){
        vec2 d = vUv - 0.5; float r = length(d); float k = uAmount * smoothstep(0.18, 0.75, r);
        vec3 c = vec3(0.0);
        for (int i = 0; i < 6; i++) { float t = float(i) / 5.0 * 0.045 * k; vec2 uv = vUv - d * t;
          c += vec3(texture2D(tDiffuse, uv + d * 0.012 * k).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - d * 0.012 * k).b); }
        gl_FragColor = vec4(c / 6.0, 1.0);
      }`,
  });
  boostPass.enabled = false;
  const sanitize = new ShaderPass({
    uniforms: { tDiffuse: { value: null } },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
      bool bad(float v){ return !(v == v) || abs(v) > 6.0e4; }
      void main(){ vec4 c = texture2D(tDiffuse, vUv);
        if (bad(c.r) || bad(c.g) || bad(c.b) || bad(c.a)) c = vec4(0.5, 0.75, 0.95, 1.0);
        gl_FragColor = vec4(min(c.rgb, vec3(32.0)), c.a); }`,
  });
  const grade = new ShaderPass(GradeShader);
  function buildComposer() {
    composer?.dispose?.(); composer = null; bloom = null; aoPass = null;
    if (tier === "low") return;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: tier === "high" && renderer.capabilities.isWebGL2 ? 4 : 0 });
    composer = new EffectComposer(renderer, rt);
    // 11/12 f: only the scene pass draws into renderTarget1 — the post ping-pong target needs no MSAA. 4x on both cost the
    // high tier 10-20 fps on an M4 (picker 47 → 60, racing 40-51 → 54-56, spikes 233 → 67 ms), the image is the same
    composer.renderTarget2.samples = 0;
    composer.setPixelRatio(1);   // the target is already in drawing-buffer pixels
    composer.addPass(new RenderPass(scene, camera));
    // black / sky-frame guard: one NaN / Inf pixel (a degenerate normal, pow(0,…)) is smeared over the WHOLE frame by the
    // bloom blur. Scrub them (and clamp extreme HDR values) before any blur.
    composer.addPass(sanitize);
    // GTAO is opt-in (?gtao=1): at GO and when diving it washed the whole frame to the sky colour for ~3 s (play-test 11/05)
    if (tier === "high" && /[?&]gtao=1/.test(location.search)) {   // ground-truth AO: karts and props sit on the ground instead of floating
      try { const ao = new GTAOPass(scene, camera, size.x, size.y); ao.blendIntensity = Math.min(1, 0.7 * LOOK_T.ao); ao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.5, thickness: 1, scale: 1 }); composer.addPass(ao); aoPass = ao; } catch (e) { console.warn("GTAO unavailable", e); }
    }
    bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), look.bloom * LOOK_T.bloom, 0.45, look.threshold);
    bloom.enabled = bloom.strength >= BLOOM_MIN;
    // 11/10 e: the blur runs at a quarter of the frame (three.js uses half): a wide soft glow looks the same, ~4x fewer pixels
    { const ss = bloom.setSize.bind(bloom); bloom.setSize = (w, h) => ss(Math.max(2, w / 2), Math.max(2, h / 2)); }
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    composer.addPass(grade);
    composer.addPass(boostPass);
    if (tier === "medium") composer.addPass(new SMAAPass());
    composer.setSize(size.x, size.y);
  }
  const lastSize = new THREE.Vector2();
  function render() {
    if (!composer) { renderer.render(scene, camera); return; }
    const s = renderer.getDrawingBufferSize(new THREE.Vector2());
    if (!s.equals(lastSize)) { lastSize.copy(s); composer.setSize(s.x, s.y); }
    composer.render();
  }
  /** 0 = off … 1 = full rush blur (the game eases it; skipped on the low tier, which has no composer). */
  function setBoost(v) { const a = Math.max(0, Math.min(1, v)); boostPass.uniforms.uAmount.value = a; boostPass.enabled = a > 0.01; }
  function setQuality(name) {
    const next = name === "low" || name === "medium" ? name : "high";
    if (next === tier && (composer || next === "low")) return;
    tier = next; buildComposer();
    for (const m of paints) { m.clearcoat = tier === "low" ? 0 : 1; m.needsUpdate = true; }
    const sun = app.preset?.sun;
    if (sun) { const m = tier === "high" ? 2048 : 1024; if (sun.shadow.mapSize.x !== m) { sun.shadow.mapSize.set(m, m); sun.shadow.map?.dispose(); sun.shadow.map = null; } }
  }

  // ---- materials ----
  const detail = new Map();
  const maps = (kind) => {
    if (!detail.has(kind)) detail.set(kind, kind === "road" ? detailMaps(256, { scale: 16, octaves: 4, strength: 2.2, roughBase: 0.82, roughVar: 0.1, seed: 3 })
      : kind === "grass" ? detailMaps(256, { scale: 6, octaves: 5, strength: 3.0, roughBase: 0.9, roughVar: 0.08, seed: 7 })
      : detailMaps(128, { scale: 8, octaves: 3, strength: 1.2, roughBase: 0.6, roughVar: 0.1, seed: 11 }));
    return detail.get(kind);
  };
  /** A stylized PBR material: soft, slightly glossy, lit by the HDRI. */
  function material(color, extra = {}) {
    return new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0, envMapIntensity: 1, ...extra });
  }
  /** Car paint: physical material with a clear coat (gloss over the color), off on the low tier. */
  const paints = new Set();
  function paint(color, extra = {}) {
    const m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.5, metalness: 0.05, clearcoat: tier === "low" ? 0 : 1, clearcoatRoughness: 0.12, envMapIntensity: 1, ...extra });
    paints.add(m);
    return m;
  }
  /** Road / grass / sand with procedural micro-detail; `repeat` = tiles across the geometry's UV range. */
  function surface(kind, repeat = [1, 1], extra = {}) {
    const m = maps(kind), normalMap = m.normal.clone(), roughnessMap = m.roughness.clone();
    for (const t of [normalMap, roughnessMap]) { t.repeat.set(repeat[0], repeat[1]); t.needsUpdate = true; }
    return new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, normalMap, roughnessMap, normalScale: new THREE.Vector2(kind === "road" ? 0.22 : 0.45, kind === "road" ? 0.22 : 0.45), envMapIntensity: kind === "road" ? 0.8 : 0.6, ...extra });
  }

  buildComposer();
  setTimeOfDay("day");
  return { stylized, material, paint, setBoost, surface, setTimeOfDay, setQuality, render, applyLook, get tier() { return tier; }, get composer() { return composer; } };   // composer: dev profiling only
}
