// Item Kart — UI skin (GDD v1.3 art direction "精致风格化"): glassy rounded panels, a chunky display face for numbers
// (Baloo 2, SIL OFL — client/fonts/OFL.txt), warm gold accents, soft shadows. Overrides the engine HUD / UI looks
// and gives the kart HUD its classes. DO NOT EDIT for theming (theme colors come from shared/theme.js).
const FONT = `"KartDisplay", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, -apple-system, "Segoe UI", sans-serif`;
const CSS = `
@font-face{font-family:"KartDisplay";src:url("./fonts/kart-display.woff2") format("woff2");font-weight:400 800;font-display:swap}
:root{--k-gold:#ffd54a;--k-gold2:#ffb13b;--k-ink:#141826;--k-glass:rgba(18,22,36,.42);--k-glass2:rgba(255,255,255,.10);--k-line:rgba(255,255,255,.26);--k-shadow:0 10px 30px rgba(8,10,22,.28),0 2px 6px rgba(8,10,22,.18)}
#pg-hud,#pg-ui{font-family:${FONT};text-shadow:0 1px 1px rgba(0,0,0,.35),0 2px 10px rgba(0,0,0,.25)}
#pg-hud .pg-corner{font-weight:700}
#pg-hud #pg-tl b,#pg-hud #pg-tr b{font-family:"KartDisplay",${FONT}}
.k-glass{background:linear-gradient(180deg,rgba(255,255,255,.16),rgba(255,255,255,.05)),var(--k-glass);-webkit-backdrop-filter:blur(12px) saturate(1.4);backdrop-filter:blur(12px) saturate(1.4);border:1px solid var(--k-line);box-shadow:var(--k-shadow),inset 0 1px 0 rgba(255,255,255,.32);border-radius:18px;color:#fff}
.k-num{font-family:"KartDisplay",${FONT};font-weight:800;letter-spacing:.01em;font-variant-numeric:tabular-nums}
.k-btn{padding:11px 20px;border-radius:14px;border:0;font:800 16px ${FONT};color:var(--k-ink);background:linear-gradient(180deg,var(--k-gold-hi),var(--k-gold) 45%,var(--k-gold2));box-shadow:0 6px 16px var(--k-glow),inset 0 1px 0 rgba(255,255,255,.7),inset 0 -2px 0 rgba(160,90,0,.25);cursor:pointer;pointer-events:auto;transition:transform .08s,filter .15s}
.k-btn:hover{filter:brightness(1.06)}.k-btn:active{transform:translateY(1px) scale(.98)}
.k-btn2{padding:11px 18px;border-radius:14px;border:1px solid var(--k-line);font:700 15px ${FONT};color:#fff;background:linear-gradient(180deg,rgba(255,255,255,.18),rgba(255,255,255,.06)),rgba(18,22,36,.55);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);box-shadow:var(--k-shadow);cursor:pointer;pointer-events:auto}
.k-chip{display:inline-flex;align-items:center;gap:4px;white-space:nowrap;flex:none;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.2)}
.k-item{border-radius:22px!important;border-width:2px!important}
.k-item .k-orb{width:46px;height:46px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:24px;color:#10121a;box-shadow:inset 0 -4px 8px rgba(0,0,0,.18),inset 0 3px 6px rgba(255,255,255,.55),0 4px 10px rgba(0,0,0,.25)}
.k-speed{font-size:42px;line-height:.95;text-shadow:0 2px 0 rgba(0,0,0,.25),0 6px 18px rgba(0,0,0,.35)}
.k-speed small{font-size:15px;opacity:.75;margin-left:3px;font-weight:700}
.k-bar{position:relative;width:240px;height:14px;margin:7px auto 0;border-radius:999px;background:rgba(12,14,24,.5);border:2px solid rgba(255,255,255,.6);overflow:hidden;box-shadow:0 4px 12px rgba(0,0,0,.25)}
.k-bar i{position:absolute;left:0;top:0;bottom:0;border-radius:999px;box-shadow:0 0 12px currentColor}
.k-mm{border-radius:20px!important}
.k-pick .k-card{border-radius:14px;transition:transform .12s,border-color .12s,background .12s}
.k-pick .k-card:hover{transform:translateY(-2px)}
.k-title{font-family:"KartDisplay",${FONT};font-weight:800;letter-spacing:.01em}
#pg-hud #pg-overlay{background:radial-gradient(ellipse at center,rgba(10,12,24,.35),rgba(10,12,24,.7))}
#pg-hud #pg-overlay .pg-card{background:linear-gradient(180deg,rgba(255,255,255,.14),rgba(255,255,255,.04)),rgba(18,22,36,.82);-webkit-backdrop-filter:blur(14px) saturate(1.3);backdrop-filter:blur(14px) saturate(1.3);border:1px solid var(--k-line);border-radius:22px;box-shadow:var(--k-shadow),inset 0 1px 0 rgba(255,255,255,.3);padding:24px 30px}
#pg-hud .pg-card h1{font-family:"KartDisplay",${FONT};font-size:28px;font-weight:800}
#pg-hud .pg-card button{padding:11px 22px;border-radius:14px;font:800 16px ${FONT};color:var(--k-ink);background:linear-gradient(180deg,var(--k-gold-hi),var(--k-gold) 45%,var(--k-gold2));box-shadow:0 6px 16px var(--k-glow),inset 0 1px 0 rgba(255,255,255,.7)}
#pg-hud .pg-card kbd{border-radius:7px;background:rgba(255,255,255,.14);border-color:rgba(255,255,255,.35);box-shadow:inset 0 -2px 0 rgba(0,0,0,.25)}
#pg-ui .pg-ui-toast{background:linear-gradient(180deg,rgba(255,255,255,.16),rgba(255,255,255,.04)),rgba(18,22,36,.6);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);border:1px solid var(--k-line);box-shadow:var(--k-shadow);font-weight:800}
#pg-ui .pg-ui-banner .main{font-family:"KartDisplay",${FONT};font-weight:800;font-size:60px;color:#fff;-webkit-text-stroke:2px rgba(20,24,40,.55);paint-order:stroke fill;text-shadow:0 4px 0 rgba(0,0,0,.25),0 10px 28px rgba(0,0,0,.35)}
#pg-ui .pg-ui-banner.gold .main{color:var(--k-gold)}
#pg-ui .pg-ui-count{font-family:"KartDisplay",${FONT};font-weight:800;font-size:150px;color:var(--k-gold);-webkit-text-stroke:4px rgba(20,24,40,.5);paint-order:stroke fill}
#pg-ui .pg-ui-feed div{background:linear-gradient(180deg,rgba(255,255,255,.14),rgba(255,255,255,.04)),rgba(18,22,36,.5);border:1px solid rgba(255,255,255,.18);border-radius:10px;font-weight:700}
#pg-ui .pg-ui-score,#pg-ui .pg-ui-results .card{background:linear-gradient(180deg,rgba(255,255,255,.14),rgba(255,255,255,.04)),rgba(18,22,36,.84)!important;-webkit-backdrop-filter:blur(14px) saturate(1.3);backdrop-filter:blur(14px) saturate(1.3);border:1px solid var(--k-line)!important;border-radius:22px!important;box-shadow:var(--k-shadow),inset 0 1px 0 rgba(255,255,255,.3)}
#pg-ui .pg-ui-results h1{font-family:"KartDisplay",${FONT};font-weight:800;font-size:34px}
#pg-ui table.pg-ui-table tr.hl{background:linear-gradient(90deg,var(--k-hl),var(--k-hl2))}
@media (prefers-reduced-motion: reduce){.k-btn,.k-pick .k-card{transition:none}}
`;

/** Injects the skin once and tints its accents with the game's own theme color (GDD v1.3: the UI follows the
 *  game's look — shared/theme.js COLORS.box by default; gold when none is given). Returns the class names the HUD uses. */
export function applySkin(accent = 0xffd54a) {
  if (!document.getElementById("k-skin")) {
    const s = document.createElement("style"); s.id = "k-skin"; s.textContent = CSS; document.head.appendChild(s);
  }
  const c = typeof accent === "number" && accent >= 0 ? accent : 0xffd54a;
  const ch = (k) => (c >> k) & 255, mix = (k, t, f) => Math.round(ch(k) + (t - ch(k)) * f);
  const rgb = (f, t) => `${mix(16, t, f)},${mix(8, t, f)},${mix(0, t, f)}`;
  const lum = (0.2126 * ch(16) + 0.7152 * ch(8) + 0.0722 * ch(0)) / 255;
  const r = document.documentElement.style;
  r.setProperty("--k-gold", `rgb(${rgb(0, 0)})`);
  r.setProperty("--k-gold2", `rgb(${rgb(0.22, 0)})`);       // a little darker
  r.setProperty("--k-gold-hi", `rgb(${rgb(0.35, 255)})`);   // a little lighter
  r.setProperty("--k-glow", `rgba(${rgb(0, 0)},.35)`);
  r.setProperty("--k-hl", `rgba(${rgb(0, 0)},.28)`);
  r.setProperty("--k-hl2", `rgba(${rgb(0, 0)},.06)`);
  r.setProperty("--k-ink", lum < 0.45 ? "#ffffff" : "#141826");   // dark accents get white button text
  return { FONT };
}
