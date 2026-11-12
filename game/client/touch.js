// Item Kart — touch controls for phones / tablets (PRD 5.8, GDD v1.1 §5.1). DO NOT EDIT for theming.
// Left: virtual stick (landscape) or ◀ ▶ buttons (portrait, or chosen in settings). Right: big DRIFT button (its ring
// shows the drift charge), item button, small brake. The kart accelerates by itself. Touch produces exactly the same
// input commands as the keyboard (axes / keys / pressed), so the server cannot tell them apart.
const CSS = `
#pg-touch{position:fixed;inset:0;pointer-events:none;z-index:30;user-select:none;-webkit-user-select:none;touch-action:none}
#pg-touch .tb{position:absolute;pointer-events:auto;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#fff;font:800 15px system-ui,sans-serif;background:rgba(12,14,24,.42);border:2px solid rgba(255,255,255,.55);box-shadow:0 2px 10px rgba(0,0,0,.25);touch-action:none}
#pg-touch .tb.on{background:rgba(255,255,255,.28)}
#pg-touch .stick{left:calc(env(safe-area-inset-left,0px) + 26px);bottom:calc(env(safe-area-inset-bottom,0px) + 26px);width:150px;height:150px;border-radius:50%;background:rgba(12,14,24,.3);border:2px solid rgba(255,255,255,.4)}
#pg-touch .knob{position:absolute;left:50%;top:50%;width:64px;height:64px;margin:-32px 0 0 -32px;border-radius:50%;background:rgba(255,255,255,.75)}
#pg-touch .left{left:calc(env(safe-area-inset-left,0px) + 20px);bottom:calc(env(safe-area-inset-bottom,0px) + 28px);width:84px;height:84px;font-size:30px}
#pg-touch .right{left:calc(env(safe-area-inset-left,0px) + 118px);bottom:calc(env(safe-area-inset-bottom,0px) + 28px);width:84px;height:84px;font-size:30px}
#pg-touch .drift{right:calc(env(safe-area-inset-right,0px) + 24px);bottom:calc(env(safe-area-inset-bottom,0px) + 24px);width:108px;height:108px}
#pg-touch .drift svg{position:absolute;inset:-6px;width:120px;height:120px;transform:rotate(-90deg)}
#pg-touch .item{right:calc(env(safe-area-inset-right,0px) + 44px);bottom:calc(env(safe-area-inset-bottom,0px) + 150px);width:76px;height:76px;font-size:26px}
#pg-touch .brake{right:calc(env(safe-area-inset-right,0px) + 150px);bottom:calc(env(safe-area-inset-bottom,0px) + 30px);width:62px;height:62px;font-size:13px}
#pg-touch .hint{position:absolute;left:50%;top:calc(env(safe-area-inset-top,0px) + 8px);transform:translateX(-50%);pointer-events:auto;background:rgba(10,12,20,.75);color:#fff;font:600 13px system-ui,sans-serif;padding:8px 12px;border-radius:10px;max-width:86vw}

/* 11/12 phone HUD (touch only): one clean layout per orientation, nothing overlaps. Pattern of mobile kart games (MK Tour):
   the race state small in the top corners, the map top-right, steering bottom-left, DRIFT + ITEM bottom-right under the
   thumb, rarely used buttons small and out of the way; speedometer / help / fullscreen dropped (the item shows on its button) */
html.m-touch .m-help, html.m-touch .m-fs, html.m-touch .au-btn.fs{display:none!important}
html.m-touch .au-timer .b{display:none!important}
html.m-touch #pg-tl{transform:scale(.74);transform-origin:0 0}
html.m-touch #pg-tr .au-timer{transform:scale(.74);transform-origin:100% 0}
html.m-touch .m-dash{transform:translateX(-50%) scale(.55)!important}
html.m-touch .k-mm{left:auto!important;right:calc(env(safe-area-inset-right,0px) + 12px)!important;width:84px!important;height:84px!important}
html.m-touch .m-gear{width:36px!important;height:36px!important;font-size:17px!important;border-radius:12px!important}
html.m-touch #pg-touch .au-reset{left:auto!important;bottom:auto!important;width:44px!important;height:44px!important;right:calc(env(safe-area-inset-right,0px) + 32px)!important}
/* landscape: map + R under the clock on the right, gear left of the clock; controls along the bottom edge */
html.m-land .k-mm{top:60px!important}
html.m-land .m-gear{top:10px!important;right:calc(env(safe-area-inset-right,0px) + 184px)!important}
html.m-land #pg-touch .au-reset{top:152px!important}
html.m-land #pg-touch .stick{left:calc(env(safe-area-inset-left,0px) + 18px)!important;bottom:calc(env(safe-area-inset-bottom,0px) + 16px)!important;width:132px!important;height:132px!important}
html.m-land #pg-touch .drift{right:calc(env(safe-area-inset-right,0px) + 18px)!important;bottom:calc(env(safe-area-inset-bottom,0px) + 16px)!important}
html.m-land #pg-touch .item{right:calc(env(safe-area-inset-right,0px) + 140px)!important;bottom:calc(env(safe-area-inset-bottom,0px) + 26px)!important;width:70px!important;height:70px!important}
html.m-land #pg-touch .brake{right:calc(env(safe-area-inset-right,0px) + 224px)!important;bottom:calc(env(safe-area-inset-bottom,0px) + 26px)!important;width:50px!important;height:50px!important;font-size:12px!important}
html.m-land .m-dash{bottom:4px!important}
/* portrait: map + gear + R stacked on the right under the clock; controls at the bottom (thumb zone) */
html.m-port .k-mm{top:64px!important}
html.m-port .m-gear{top:156px!important;right:calc(env(safe-area-inset-right,0px) + 36px)!important}
html.m-port #pg-touch .au-reset{top:200px!important}
html.m-port .m-dash{bottom:calc(env(safe-area-inset-bottom,0px) + 150px)!important}

/* 11/12 b phone fixes: brake = a clean "back" arrow (it reused the ◀ art + a ◼ glyph on top); the ITEM button drops its
   box drawing while an item (or the roulette) sits on it; landscape steers with ◀ ▶ like portrait (the stick was hard to use) */
html.m-touch #pg-touch .brake{background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><circle cx='32' cy='32' r='25.6' fill='none' stroke='%23182D3A' stroke-width='2'/><circle cx='32' cy='32' r='23.6' fill='none' stroke='%23FFFFFF' stroke-width='4'/><circle cx='32' cy='32' r='21.6' fill='%231F2E3A' fill-opacity='.78'/><path d='M32 19 V43 M23 35 L32 44 L41 35' fill='none' stroke='%23F4EFDF' stroke-width='3.4' stroke-linecap='round' stroke-linejoin='round'/></svg>")!important;font-size:0!important;color:transparent!important}
html.m-touch #pg-touch .brake.on{filter:brightness(1.25)}
html.m-touch #pg-touch .item.has, html.m-touch #pg-touch .item.rolling{background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 88 88'><circle cx='44' cy='44' r='35.2' fill='none' stroke='%23182D3A' stroke-width='2'/><circle cx='44' cy='44' r='33.2' fill='none' stroke='%23FFFFFF' stroke-width='4'/><circle cx='44' cy='44' r='31.2' fill='%231F2E3A' fill-opacity='.78'/></svg>")!important}
html.m-touch #pg-touch .item.rolling .k-orb{opacity:.55!important;animation:pgroll .18s linear infinite}
@keyframes pgroll{0%{transform:scale(.92)}50%{transform:scale(1)}100%{transform:scale(.92)}}
html.m-touch #pg-touch .item .k-orb{width:62%!important;height:62%!important}
html.m-land #pg-touch .left{left:calc(env(safe-area-inset-left,0px) + 18px)!important;bottom:calc(env(safe-area-inset-bottom,0px) + 20px)!important;width:78px!important;height:78px!important}
html.m-land #pg-touch .right{left:calc(env(safe-area-inset-left,0px) + 112px)!important;bottom:calc(env(safe-area-inset-bottom,0px) + 20px)!important;width:78px!important;height:78px!important}
@media (orientation:portrait){
 #pg-touch .drift{width:96px;height:96px;bottom:calc(env(safe-area-inset-bottom,0px) + 40px)} #pg-touch .drift svg{width:108px;height:108px}
 #pg-touch .item{bottom:calc(env(safe-area-inset-bottom,0px) + 152px);right:calc(env(safe-area-inset-right,0px) + 34px)}
 #pg-touch .brake{right:calc(env(safe-area-inset-right,0px) + 128px);bottom:calc(env(safe-area-inset-bottom,0px) + 48px);width:58px;height:58px}
 #pg-touch .left,#pg-touch .right{bottom:calc(env(safe-area-inset-bottom,0px) + 40px);width:76px;height:76px}
 #pg-touch .left{left:calc(env(safe-area-inset-left,0px) + 14px)} #pg-touch .right{left:calc(env(safe-area-inset-left,0px) + 98px)}
}`;

export function createTouch({ t, settings, track }) {
  if (!document.getElementById("pg-touch-style")) { const s = document.createElement("style"); s.id = "pg-touch-style"; s.textContent = CSS; document.head.appendChild(s); }
  const root = document.createElement("div"); root.id = "pg-touch"; document.body.appendChild(root);
  const st = { steer: 0, drift: false, brake: false, itemTaps: 0, left: false, right: false, stickId: null };
  const el = (cls, html = "") => { const d = document.createElement("div"); d.className = "tb " + cls; d.innerHTML = html; root.appendChild(d); return d; };
  const portrait = () => window.innerHeight > window.innerWidth;
  // steering: stick or buttons
  const stick = document.createElement("div"); stick.className = "stick"; stick.style.position = "absolute"; stick.style.pointerEvents = "auto"; stick.style.touchAction = "none";
  const knob = document.createElement("div"); knob.className = "knob"; stick.appendChild(knob); root.appendChild(stick);
  const bl = el("left", "◀"), br = el("right", "▶");
  const drift = el("drift", `<svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="54" fill="none" stroke="rgba(255,255,255,.18)" stroke-width="8"/><circle class="ring" cx="60" cy="60" r="54" fill="none" stroke="#5ec8ff" stroke-width="8" stroke-linecap="round" stroke-dasharray="0 340"/></svg><span>${t("drift")}</span>`);
  const ring = drift.querySelector(".ring");
  const item = el("item", "");
  const brake = el("brake", "◼");
  function layout() {
    const useStick = settings.steer === "stick";   // 11/12 b: ◀ ▶ in both orientations (players found the stick hard); the stick stays a setting
    stick.style.display = useStick ? "block" : "none";
    bl.style.display = br.style.display = useStick ? "none" : "flex";
  }
  // 11/12: orientation class for the phone HUD (CSS above)
  const orient = () => { const h = document.documentElement; h.classList.add("m-touch"); h.classList.toggle("m-port", portrait()); h.classList.toggle("m-land", !portrait()); };
  orient(); window.addEventListener("resize", orient);
  layout();
  window.addEventListener("resize", layout);
  const hold = (node, on, off) => {
    node.addEventListener("pointerdown", (e) => { e.preventDefault(); node.setPointerCapture?.(e.pointerId); node.classList.add("on"); on(e); firstTouch(); });
    const up = (e) => { node.classList.remove("on"); off(e); };
    node.addEventListener("pointerup", up); node.addEventListener("pointercancel", up); node.addEventListener("lostpointercapture", up);
  };
  hold(drift, () => { st.drift = true; }, () => { st.drift = false; });
  hold(brake, () => { st.brake = true; }, () => { st.brake = false; });
  hold(item, () => { st.itemTaps++; }, () => {});
  hold(bl, () => { st.left = true; }, () => { st.left = false; });
  hold(br, () => { st.right = true; }, () => { st.right = false; });
  const moveStick = (e) => {
    const r = stick.getBoundingClientRect(), cx = r.left + r.width / 2, dx = Math.max(-60, Math.min(60, e.clientX - cx));
    st.steer = Math.abs(dx) < 6 ? 0 : dx / 60; knob.style.transform = `translateX(${dx}px)`;
  };
  stick.addEventListener("pointerdown", (e) => { e.preventDefault(); st.stickId = e.pointerId; stick.setPointerCapture?.(e.pointerId); moveStick(e); firstTouch(); });
  stick.addEventListener("pointermove", (e) => { if (e.pointerId === st.stickId) moveStick(e); });
  const endStick = (e) => { if (e.pointerId !== st.stickId) return; st.stickId = null; st.steer = 0; knob.style.transform = ""; };
  stick.addEventListener("pointerup", endStick); stick.addEventListener("pointercancel", endStick);
  root.addEventListener("contextmenu", (e) => e.preventDefault());

  // phone niceties: keep the screen awake during a race, Android landscape full screen, iPhone home-screen hint
  let wake = null, touched = false;
  const wantWake = async () => { try { if (navigator.wakeLock && !wake && document.visibilityState === "visible") { wake = await navigator.wakeLock.request("screen"); wake.addEventListener?.("release", () => { wake = null; }); } } catch { /* not allowed */ } };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && touched) wantWake(); });
  function firstTouch() {
    if (touched) return; touched = true; wantWake();
    try { if (/Android/i.test(navigator.userAgent) && !portrait() && document.documentElement.requestFullscreen && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {}); } catch { /* ignore */ }
  }
  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent) && !window.navigator.standalone;
  let hintShown = false; try { hintShown = localStorage.getItem("pg.kart.ioshint") === "1"; } catch { /* ignore */ }
  if (ios && !hintShown) {
    const h = document.createElement("div"); h.className = "hint"; h.textContent = t("ios_hint") + "  ✕"; root.appendChild(h);
    h.addEventListener("click", () => { h.remove(); try { localStorage.setItem("pg.kart.ioshint", "1"); } catch { /* ignore */ } });
    setTimeout(() => h.remove(), 9000);
  }
  let lastOrient = portrait();
  window.addEventListener("resize", () => { const p = portrait(); if (p !== lastOrient) { lastOrient = p; track?.("orientation_changed", { orientation: p ? "portrait" : "landscape" }); } });

  return {
    active: true,
    /** Writes the touch state into an engine input sample (same fields the keyboard fills). */
    apply(s, assist = 0, countdown = false) {
      const steer = st.stickId != null ? st.steer : (st.right ? 1 : 0) - (st.left ? 1 : 0);
      const x = Math.max(-1, Math.min(1, steer + assist));
      // auto throttle; during the countdown the throttle is DRIFT held (rocket start: hold it on the last count)
      const gas = countdown ? st.drift : !st.brake;
      s.keys.forward = gas; s.keys.back = st.brake; s.axes.y = st.brake ? -1 : gas ? 1 : 0;
      if (x !== 0) { s.axes.x = x; s.keys.left = x < -0.15; s.keys.right = x > 0.15; }
      s.keys.jump = s.keys.jump || (st.drift && !countdown);
      if (st.itemTaps > 0) { st.itemTaps = 0; s.pressed = [...(s.pressed || []), "KeyE"]; }
      return s;
    },
    /** Drift charge 0..1 and tier 0..3 → the ring around the DRIFT button. */
    setCharge(dc, tier) {
      const len = Math.max(0, Math.min(1, dc)) * 339;
      ring.setAttribute("stroke-dasharray", `${len.toFixed(0)} 340`);
      ring.setAttribute("stroke", ["#e8e2d0", "#5ec8ff", "#ffa33a", "#c77dff"][tier] || "#5ec8ff");
    },
    setItem(html, color, state) { item.innerHTML = html || ""; item.style.borderColor = color || "rgba(255,255,255,.55)"; item.classList.toggle("has", state === "item"); item.classList.toggle("rolling", state === "roll"); },
    setVisible(v) { root.style.display = v ? "block" : "none"; },
    relayout: layout,
    get steerRaw() { return st.stickId != null ? st.steer : (st.right ? 1 : 0) - (st.left ? 1 : 0); },
  };
}
