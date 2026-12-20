// Keyboard, mouse and touch steering. Produces {bank, pitch, throttleDelta,
// brake} each frame: bank/pitch in -1..1 (pitch up is positive).
export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.mouse = { x: 0, y: 0, active: false, lastMove: -1e9 };
    this.touch = { id: null, startX: 0, startY: 0, dx: 0, dy: 0 };
    this.pressed = new Set();
    canvas.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
    window.addEventListener('mousemove', (e) => {
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
      this.mouse.lastMove = performance.now();
    });
    canvas.addEventListener('touchstart', (e) => {
      const t = e.changedTouches[0];
      this.touch = { id: t.identifier, startX: t.clientX, startY: t.clientY, dx: 0, dy: 0 };
      e.preventDefault();
    }, { passive: false });
    canvas.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.touch.id) {
          this.touch.dx = t.clientX - this.touch.startX;
          this.touch.dy = t.clientY - this.touch.startY;
        }
      }
      e.preventDefault();
    }, { passive: false });
    canvas.addEventListener('touchend', () => { this.touch.id = null; this.touch.dx = 0; this.touch.dy = 0; });
  }

  onKey(e, down) {
    const code = e.code;
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(code)) e.preventDefault();
    if (down) {
      if (!this.keys.has(code)) this.pressed.add(code);
      this.keys.add(code);
    } else {
      this.keys.delete(code);
    }
  }

  /** True once per physical press. */
  wasPressed(code) {
    if (this.pressed.has(code)) {
      this.pressed.delete(code);
      return true;
    }
    return false;
  }

  clearPressed() {
    this.pressed.clear();
  }

  read(view) {
    const k = this.keys;
    let bank = 0;
    let pitch = 0;
    if (k.has('ArrowLeft') || k.has('KeyA')) bank -= 1;
    if (k.has('ArrowRight') || k.has('KeyD')) bank += 1;
    if (k.has('ArrowUp') || k.has('KeyW')) pitch += 1;
    if (k.has('ArrowDown') || k.has('KeyS')) pitch -= 1;
    if (bank === 0 && pitch === 0) {
      if (this.touch.id !== null) {
        bank = Math.max(-1, Math.min(1, this.touch.dx / 130));
        pitch = Math.max(-1, Math.min(1, -this.touch.dy / 110));
      } else if (performance.now() - this.mouse.lastMove < 2600) {
        const cx = view.width / 2;
        const cy = view.height / 2;
        bank = Math.max(-1, Math.min(1, (this.mouse.x - cx) / 320));
        pitch = Math.max(-1, Math.min(1, (cy - this.mouse.y) / 240));
        if (Math.abs(bank) < 0.08) bank = 0;
        if (Math.abs(pitch) < 0.08) pitch = 0;
      }
    }
    const throttleDelta = (k.has('ShiftLeft') || k.has('ShiftRight') ? 1 : 0) + (k.has('KeyQ') ? -1 : 0) + (k.has('KeyE') ? 1 : 0);
    return { bank, pitch, throttleDelta, brake: k.has('Space') };
  }
}
