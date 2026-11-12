// Small helpers for server-side game code.
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const wrapAngle = (a) => ((a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
export const dist2 = (ax, az, bx, bz) => (ax - bx) ** 2 + (az - bz) ** 2;
export const pick = (arr, rng = Math.random) => arr[Math.floor(rng() * arr.length)];
export function shuffle(arr, rng = Math.random) { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; }
export function rngFromSeed(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** Axis-aligned box overlap test in XZ (boxes given as center + half extents). */
export const aabbOverlapXZ = (ax, az, ahx, ahz, bx, bz, bhx, bhz) => Math.abs(ax - bx) < ahx + bhx && Math.abs(az - bz) < ahz + bhz;
/** Breadth-first search on a grid; passable(x,y) -> bool. Returns the first step [x,y] toward the nearest goal (goal(x,y) -> bool) or null. */
export function bfsStep(sx, sy, w, h, passable, goal, maxNodes = 4000) {
  const key = (x, y) => y * w + x;
  const prev = new Int32Array(w * h).fill(-1);
  const seen = new Uint8Array(w * h);
  const q = [[sx, sy]]; seen[key(sx, sy)] = 1;
  let n = 0;
  while (q.length && n++ < maxNodes) {
    const [x, y] = q.shift();
    if ((x !== sx || y !== sy) && goal(x, y)) {
      let cx = x, cy = y;
      while (prev[key(cx, cy)] !== key(sx, sy) && prev[key(cx, cy)] !== -1) { const p = prev[key(cx, cy)]; cx = p % w; cy = (p - cx) / w; }
      return [cx, cy];
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || seen[key(nx, ny)] || !passable(nx, ny)) continue;
      seen[key(nx, ny)] = 1; prev[key(nx, ny)] = key(x, y); q.push([nx, ny]);
    }
  }
  return null;
}
