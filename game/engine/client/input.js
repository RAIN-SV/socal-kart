// Keyboard/mouse/pointer-lock sampling into a plain input object the server understands.
//   input = { keys:{forward,back,left,right,jump,sprint,action1,action2,use,slot}, axes:{x,y}, look:{yaw,pitch} }
const KEYMAP = {
  KeyW: "forward", ArrowUp: "forward", KeyS: "back", ArrowDown: "back", KeyA: "left", ArrowLeft: "left", KeyD: "right", ArrowRight: "right",
  Space: "jump", ShiftLeft: "sprint", ShiftRight: "sprint", KeyE: "use", KeyF: "use", KeyQ: "action2", ControlLeft: "action2",
  Digit1: "slot1", Digit2: "slot2", Digit3: "slot3", Digit4: "slot4", Digit5: "slot5", Digit6: "slot6",
};
export function createInput({ mouseLook = false, sensitivity = 0.0022, invertY = false, element = document } = {}) {
  const down = new Set();
  const once = new Set(); // keys pressed since last sample (edge-triggered)
  const keyHandlers = [];
  let yaw = 0, pitch = 0, buttons = 0;
  const onKey = (e, isDown) => {
    if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
    const name = KEYMAP[e.code];
    if (isDown && !e.repeat) { once.add(e.code); for (const h of keyHandlers) if (h.code === e.code) h.fn(e); }
    if (name) { isDown ? down.add(name) : down.delete(name); if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault(); }
  };
  element.addEventListener("keydown", (e) => onKey(e, true));
  element.addEventListener("keyup", (e) => onKey(e, false));
  window.addEventListener("blur", () => down.clear());
  element.addEventListener("mousedown", (e) => { buttons |= 1 << e.button; if (e.button === 0) once.add("Mouse0"); if (e.button === 2) once.add("Mouse2"); });
  element.addEventListener("mouseup", (e) => { buttons &= ~(1 << e.button); });
  element.addEventListener("contextmenu", (e) => e.preventDefault());
  element.addEventListener("mousemove", (e) => {
    if (!mouseLook || document.pointerLockElement == null) return;
    yaw -= e.movementX * sensitivity;
    pitch += (invertY ? 1 : -1) * e.movementY * sensitivity;
    pitch = Math.max(-1.45, Math.min(1.45, pitch));
  });
  let seq = 0;
  return {
    get yaw() { return yaw; }, get pitch() { return pitch; },
    set yaw(v) { yaw = v; }, set pitch(v) { pitch = v; },
    pressed: (name) => down.has(name),
    /** Register a one-shot handler for a key code (e.g. "KeyR"). */
    onKey(code, fn) { keyHandlers.push({ code, fn }); },
    requestPointerLock(canvas) { canvas.requestPointerLock?.(); },
    get pointerLocked() { return document.pointerLockElement != null; },
    sample() {
      seq++;
      const k = (n) => down.has(n);
      const slot = ["slot1", "slot2", "slot3", "slot4", "slot5", "slot6"].findIndex(k);
      const keys = {
        forward: k("forward"), back: k("back"), left: k("left"), right: k("right"), jump: k("jump"), sprint: k("sprint"),
        action1: !!(buttons & 1) || once.has("Mouse0") || once.has("Space") && false, action2: !!(buttons & 4) || k("action2"), use: k("use"),
        slot: slot >= 0 ? slot + 1 : null,
      };
      const pressedOnce = [...once];
      once.clear();
      return { seq, keys, axes: { x: (k("right") ? 1 : 0) - (k("left") ? 1 : 0), y: (k("forward") ? 1 : 0) - (k("back") ? 1 : 0) }, look: { yaw, pitch }, pressed: pressedOnce };
    },
  };
}
