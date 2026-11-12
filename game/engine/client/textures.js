// Tileable PBR material library (CC0, ambientCG) + HDRI skies (CC0, Poly Haven) for realistic worlds.
//   const lib = createTextureLibrary({ style });             // sync
//   const road = lib.material("asphalt", { repeat: [20, 4] }); // MeshStandardMaterial with color/normal/roughness/ao maps
//   await lib.sky(scene, renderer, "sunset");                 // HDRI environment + background (pbr); falls back to the preset sky
// Names: asphalt concrete grass dirt bricks wood metal_plate rock sand tiles roof_tiles rusty_metal paving marble fabric leather lava snow ice
import * as THREE from "three";
import { RGBELoader } from "three/addons/loaders/RGBELoader.js";
import { STYLE_INFO, solidMaterial } from "./style.js";

const MAPS = {"asphalt":["ao","color","normal","roughness"],"concrete":["color","normal","roughness"],"grass":["ao","color","normal","roughness"],"dirt":["ao","color","normal","roughness"],"bricks":["ao","color","normal","roughness"],"wood":["color","normal","roughness"],"metal_plate":["ao","color","metalness","normal","roughness"],"rock":["ao","color","normal","roughness"],"sand":["ao","color","normal","roughness"],"tiles":["color","normal","roughness"],"roof_tiles":["ao","color","normal","roughness"],"rusty_metal":["color","metalness","normal","roughness"],"paving":["ao","color","normal","roughness"],"marble":["color","normal","roughness"],"fabric":["ao","color","normal","roughness"],"leather":["color","normal","roughness"],"lava":["color","normal","roughness"],"snow":["ao","color","normal","roughness"],"ice":["color","normal","roughness"]};
const NAMES = ["asphalt", "concrete", "grass", "dirt", "bricks", "wood", "metal_plate", "rock", "sand", "tiles", "roof_tiles", "rusty_metal", "paving", "marble", "fabric", "leather", "lava", "snow", "ice"];
const FALLBACK_COLOR = { asphalt: 0x3a3a3f, concrete: 0x9a9a95, grass: 0x5d8c3a, dirt: 0x7a5a3a, bricks: 0x9b4f3a, wood: 0x8b6a45, metal_plate: 0x7d8087, rock: 0x6e6a66, sand: 0xd2b98a, tiles: 0xb7b2a6, roof_tiles: 0x8d4a3b, rusty_metal: 0x7a4b36, paving: 0x8e8b86, marble: 0xe0ddd6, fabric: 0x6b5f8f, leather: 0x5b3a2a, lava: 0xff5a1f, snow: 0xf2f5f9, ice: 0xbfe3f2 };

export function createTextureLibrary({ style = "pbr", base = "../textures", hdriBase = "../hdri", anisotropy = 8 } = {}) {
  const loader = new THREE.TextureLoader();
  const cache = new Map();
  const info = STYLE_INFO[style] || STYLE_INFO.lowpoly;
  const tex = (name, map, { srgb = false, repeat = [1, 1] } = {}) => {
    const key = `${name}/${map}/${repeat.join("x")}`;
    if (cache.has(key)) return cache.get(key);
    const t = loader.load(`${base}/${name}/${map}.jpg`, undefined, undefined, () => { /* missing map: material keeps its fallback */ });
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); t.anisotropy = anisotropy;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    if (info.nearest) { t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapLinearFilter; }
    cache.set(key, t);
    return t;
  };
  return {
    names: NAMES,
    /**
     * Full PBR material for a tileable surface. `repeat` = how many tiles across the UV range (set to size/2 for ~2 m tiles).
     * In non-pbr styles this still returns a textured material (useful for voxel/lowpoly ground) unless `flatInStyle` is true.
     */
    material(name, { repeat = [1, 1], color = 0xffffff, roughness = 1, metalness, flatInStyle = false, ...extra } = {}) {
      if (!NAMES.includes(name)) return solidMaterial(style, FALLBACK_COLOR[name] ?? 0x888888, extra);
      if (flatInStyle && style !== "pbr") return solidMaterial(style, FALLBACK_COLOR[name], extra);
      const has = MAPS[name] || ["color", "normal", "roughness"];
      const m = new THREE.MeshStandardMaterial({
        color, map: tex(name, "color", { srgb: true, repeat }), normalMap: tex(name, "normal", { repeat }), roughnessMap: tex(name, "roughness", { repeat }),
        roughness, metalness: metalness ?? (has.includes("metalness") ? 1 : 0), ...extra,
      });
      if (has.includes("ao")) m.aoMap = tex(name, "ao", { repeat });
      if (has.includes("metalness")) m.metalnessMap = tex(name, "metalness", { repeat });
      if (style === "pbr") m.envMapIntensity = 1;
      return m;
    },
    /** HDRI environment + background. names: day | sunset | dusk | night. Resolves when loaded (never rejects). */
    /** Pass `preset` (from createApp) to dim the hemisphere light (the HDRI supplies ambient) and tint the fog to the horizon. */
    async sky(scene, renderer, name = "day", { background = true, blur = 0, intensity = 1, preset = null } = {}) {
      try {
        const hdr = await new RGBELoader().loadAsync(`${hdriBase}/${name}.hdr`);
        hdr.mapping = THREE.EquirectangularReflectionMapping;
        const pmrem = new THREE.PMREMGenerator(renderer);
        scene.environment = pmrem.fromEquirectangular(hdr).texture;
        scene.environmentIntensity = intensity;
        if (background) { scene.background = hdr; scene.backgroundBlurriness = blur; scene.backgroundIntensity = intensity; }
        if (preset?.hemi) preset.hemi.intensity *= 0.4;
        if (scene.fog && hdr.image?.data) {
          // average the horizon row of the HDR for the fog color
          const { width, height, data } = hdr.image; const row = Math.floor(height * 0.5); const stride = data.length / (width * height);
          let r = 0, g = 0, b = 0; for (let x = 0; x < width; x++) { const i = (row * width + x) * stride; r += data[i]; g += data[i + 1]; b += data[i + 2]; }
          const c = new THREE.Color(r / width, g / width, b / width); const mx = Math.max(c.r, c.g, c.b, 1e-3); if (mx > 1) c.multiplyScalar(1 / mx);
          scene.fog.color.copy(c);
        }
        return hdr;
      } catch { return null; }
    },
  };
}
