import * as THREE from "three";

const STICK_RADIUS = 40; // px the knob can travel from center

/** Keyboard (WASD/arrows) + touch joystick, merged into one -1..1 direction (x right, y down-screen = +Z). */
export class Input {
  private readonly keys = new Set<string>();
  private readonly stickDir = new THREE.Vector2();

  constructor(stick: HTMLElement, knob: HTMLElement) {
    addEventListener("keydown", (e) => this.keys.add(e.key.toLowerCase()));
    addEventListener("keyup", (e) => this.keys.delete(e.key.toLowerCase()));
    // Lost focus = keyup never arrives; clear so the player doesn't keep walking.
    addEventListener("blur", () => this.keys.clear());
    this.bindStick(stick, knob);
  }

  direction(): THREE.Vector2 {
    const k = (a: string, b: string) => (this.keys.has(a) || this.keys.has(b) ? 1 : 0);
    const kb = new THREE.Vector2(k("d", "arrowright") - k("a", "arrowleft"), k("s", "arrowdown") - k("w", "arrowup"));
    return kb.lengthSq() > 0 ? kb : this.stickDir.clone();
  }

  /** Pointer capture keeps the drag alive when the finger leaves the joystick circle. */
  private bindStick(stick: HTMLElement, knob: HTMLElement): void {
    const center = () => {
      const r = stick.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    };
    const reset = () => {
      this.stickDir.set(0, 0);
      knob.style.transform = "";
    };
    stick.addEventListener("pointerdown", (e) => stick.setPointerCapture(e.pointerId));
    stick.addEventListener("pointermove", (e) => {
      if (!stick.hasPointerCapture(e.pointerId)) return;
      const c = center();
      const v = new THREE.Vector2(e.clientX - c.x, e.clientY - c.y);
      if (v.length() > STICK_RADIUS) v.setLength(STICK_RADIUS);
      knob.style.transform = `translate(${v.x}px, ${v.y}px)`;
      this.stickDir.copy(v.divideScalar(STICK_RADIUS));
    });
    stick.addEventListener("lostpointercapture", reset);
  }
}
