// Minimal DOM HUD: four corners, a center overlay, toasts and bars. All text is plain HTML.
const CSS = `
#pg-hud{position:fixed;inset:0;pointer-events:none;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#fff;text-shadow:0 1px 2px rgba(0,0,0,.7);z-index:10}
#pg-hud .pg-corner{position:absolute;padding:12px 14px;font-size:15px;line-height:1.35}
#pg-hud #pg-tl{top:0;left:0}#pg-hud #pg-tr{top:0;right:0;text-align:right}#pg-hud #pg-bl{bottom:0;left:0}#pg-hud #pg-br{bottom:0;right:0;text-align:right}
#pg-hud #pg-top{position:absolute;top:10px;left:50%;transform:translateX(-50%);font-size:22px;font-weight:700}
#pg-hud #pg-center{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);text-align:center;font-size:26px;font-weight:700}
#pg-hud #pg-overlay{position:absolute;inset:0;display:none;align-items:center;justify-content:center;background:rgba(10,12,20,.55);pointer-events:auto}
#pg-hud #pg-overlay .pg-card{background:rgba(20,24,36,.92);border:1px solid rgba(255,255,255,.15);border-radius:14px;padding:22px 28px;max-width:520px;font-size:16px;line-height:1.5;text-shadow:none}
#pg-hud .pg-card h1{margin:0 0 8px;font-size:24px}#pg-hud .pg-card h2{margin:12px 0 4px;font-size:15px;opacity:.8;text-transform:uppercase;letter-spacing:.06em}
#pg-hud .pg-card kbd{display:inline-block;padding:1px 7px;border:1px solid rgba(255,255,255,.35);border-radius:5px;background:rgba(255,255,255,.08);font-family:inherit;font-size:14px}
#pg-hud .pg-card button{pointer-events:auto;margin-top:14px;padding:9px 18px;border:0;border-radius:8px;background:#5b8cff;color:#fff;font-size:15px;font-weight:600;cursor:pointer}
#pg-hud #pg-toast{position:absolute;bottom:18%;left:50%;transform:translateX(-50%);font-size:18px;font-weight:600;opacity:0;transition:opacity .25s}
#pg-hud .pg-bar{display:inline-block;width:160px;height:12px;background:rgba(0,0,0,.45);border-radius:6px;overflow:hidden;vertical-align:middle}
#pg-hud .pg-bar>i{display:block;height:100%;background:#5f5;transition:width .1s}
#pg-hud table{border-collapse:collapse}#pg-hud td{padding:1px 6px}
`;
export function createHud() {
  if (!document.getElementById("pg-hud-style")) { const s = document.createElement("style"); s.id = "pg-hud-style"; s.textContent = CSS; document.head.appendChild(s); }
  let root = document.getElementById("pg-hud");
  if (!root) {
    root = document.createElement("div"); root.id = "pg-hud";
    root.innerHTML = `<div id="pg-tl" class="pg-corner"></div><div id="pg-tr" class="pg-corner"></div><div id="pg-bl" class="pg-corner"></div><div id="pg-br" class="pg-corner"></div><div id="pg-top"></div><div id="pg-center"></div><div id="pg-toast"></div><div id="pg-overlay"><div class="pg-card"></div></div>`;
    document.body.appendChild(root);
  }
  const el = (id) => root.querySelector(`#pg-${id}`);
  let toastTimer = 0;
  return {
    root,
    /** slot: tl | tr | bl | br | top | center */
    set(slot, html) { const e = el(slot); if (e && e.innerHTML !== html) e.innerHTML = html; },
    /** Shows a centered card (html) with an optional button; onClose called when dismissed. */
    overlay(html, { button = "Play", onClose } = {}) {
      const ov = el("overlay"); const card = ov.querySelector(".pg-card");
      if (html == null) { ov.style.display = "none"; return; }
      card.innerHTML = html + (button ? `<div><button id="pg-ov-btn">${button}</button></div>` : "");
      ov.style.display = "flex";
      const btn = card.querySelector("#pg-ov-btn");
      const close = () => { ov.style.display = "none"; onClose?.(); };
      if (btn) btn.onclick = close;
      ov.onclick = (e) => { if (e.target === ov) close(); };
      return close;
    },
    toast(text, ms = 1800) { const t = el("toast"); t.textContent = text; t.style.opacity = 1; clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.style.opacity = 0), ms); },
    bar(frac, color = "#5f5", width = 160) { return `<span class="pg-bar" style="width:${width}px"><i style="width:${Math.max(0, Math.min(1, frac)) * 100}%;background:${color}"></i></span>`; },
  };
}
