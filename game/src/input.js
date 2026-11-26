// Keyboard and mouse input for Langit Nusantara. Keyboard is the primary
// control (arrows/WASD for pitch and bank, Shift/Ctrl for throttle); the
// mouse is used for menus and an optional gentle steer.

export class Input {
  constructor() {
    this.keys = new Set();
    this.mouseX = 0;
    this.mouseActive = false;
    this.onPause = null;
    this.onRestart = null;
    this.onCamera = null;
    this.onMute = null;
    this.onTimeOfDay = null;
    this.onAnyKey = null;
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
        e.preventDefault();
      }
      if (!e.repeat) {
        if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') this.onPause?.();
        if (e.key === 'r' || e.key === 'R') this.onRestart?.();
        if (e.key === 'c' || e.key === 'C') this.onCamera?.();
        if (e.key === 'm' || e.key === 'M') this.onMute?.();
        if (e.key === 't' || e.key === 'T') this.onTimeOfDay?.();
        this.onAnyKey?.();
      }
      this.keys.add(e.key.toLowerCase());
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
    window.addEventListener('mousemove', (e) => {
      this.mouseX = (e.clientX / window.innerWidth) * 2 - 1;
      this.mouseActive = true;
    });
  }

  get pitch() {
    // ArrowUp / W pitches the nose up; ArrowDown / S pitches down.
    let v = 0;
    if (this.keys.has('arrowup') || this.keys.has('w')) v += 1;
    if (this.keys.has('arrowdown') || this.keys.has('s')) v -= 1;
    return v;
  }

  get roll() {
    // ArrowLeft / A banks left; ArrowRight / D banks right.
    let v = 0;
    if (this.keys.has('arrowleft') || this.keys.has('a')) v += 1;
    if (this.keys.has('arrowright') || this.keys.has('d')) v -= 1;
    return v;
  }

  get throttleDelta() {
    let v = 0;
    if (this.keys.has('shift')) v += 1;
    if (this.keys.has('control')) v -= 1;
    if (this.keys.has('+') || this.keys.has('=')) v += 1;
    if (this.keys.has('-') || this.keys.has('_')) v -= 1;
    return v;
  }
}
