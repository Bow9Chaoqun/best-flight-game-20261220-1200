// Aurora Thermal — keyboard, mouse and touch steering in one small state.

export class PilotInput {
  constructor(canvas, hooks) {
    this.canvas = canvas;
    this.hooks = hooks;
    this.keys = new Set();
    this.pointer = null;      // {x, y} in canvas pixels while steering
    this.pointerSteer = false;
    this.touchId = null;
    this.bind();
  }

  bind() {
    window.addEventListener("keydown", (e) => {
      const k = e.key.toLowerCase();
      if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
      if (!e.repeat) this.hooks.onKey(k, e);
      this.keys.add(k);
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener("blur", () => { this.keys.clear(); this.pointerSteer = false; });

    const pos = (e) => {
      const r = this.canvas.getBoundingClientRect();
      return { x: (e.clientX - r.left) * (this.canvas.width / r.width),
               y: (e.clientY - r.top) * (this.canvas.height / r.height) };
    };
    this.canvas.addEventListener("pointerdown", (e) => {
      this.canvas.setPointerCapture(e.pointerId);
      this.pointer = pos(e);
      this.touchId = e.pointerId;
      this.hooks.onPointerDown(this.pointer, e.pointerType);
      if (e.pointerType !== "mouse") this.pointerSteer = true;
    });
    this.canvas.addEventListener("pointermove", (e) => {
      if (e.pointerType === "mouse") {
        this.pointer = pos(e);
        this.pointerSteer = true; // mouse position steers like a stick
      } else if (this.touchId === e.pointerId) {
        this.pointer = pos(e);
      }
    });
    const release = (e) => {
      if (e.pointerType !== "mouse" && this.touchId === e.pointerId) {
        this.pointerSteer = false;
        this.touchId = null;
      }
    };
    this.canvas.addEventListener("pointerup", release);
    this.canvas.addEventListener("pointercancel", release);
    this.canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  // Returns {bank, pitch, brake} each in [-1, 1] (brake 0..1).
  axes(width, height) {
    let bank = 0;
    let pitch = 0;
    if (this.keys.has("a") || this.keys.has("arrowleft")) bank -= 1;
    if (this.keys.has("d") || this.keys.has("arrowright")) bank += 1;
    if (this.keys.has("w") || this.keys.has("arrowup")) pitch += 1;   // nose up
    if (this.keys.has("s") || this.keys.has("arrowdown")) pitch -= 1; // nose down
    if (bank === 0 && pitch === 0 && this.pointerSteer && this.pointer) {
      const nx = (this.pointer.x / width - 0.5) * 2;
      const ny = (this.pointer.y / height - 0.52) * 2;
      if (Math.abs(nx) > 0.08) bank = Math.max(-1, Math.min(1, nx * 1.5));
      if (Math.abs(ny) > 0.1) pitch = Math.max(-1, Math.min(1, -ny * 1.35));
    }
    const brake = (this.keys.has("b") || this.keys.has("shift")) ? 1 : 0;
    return { bank, pitch, brake };
  }
}
