export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set();
    this.mouse = new Set();
    this.mousePressed = new Set();
    this.lookX = 0;
    this.lookY = 0;
    this.locked = false;
    this.onLockChange = null;

    window.addEventListener('keydown', (event) => {
      if (event.repeat) return;
      this.keys.add(event.code);
      this.pressed.add(event.code);
      if (['Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) {
        event.preventDefault();
      }
    });

    window.addEventListener('keyup', (event) => {
      this.keys.delete(event.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouse.clear();
    });

    canvas.addEventListener('mousedown', (event) => {
      event.preventDefault();
      this.mouse.add(event.button);
      this.mousePressed.add(event.button);
      if (!this.locked && event.button === 0 && this.onCanvasClick) {
        this.onCanvasClick();
      }
    });

    window.addEventListener('mouseup', (event) => {
      this.mouse.delete(event.button);
    });

    canvas.addEventListener('contextmenu', (event) => event.preventDefault());

    document.addEventListener('mousemove', (event) => {
      if (!this.locked) return;
      this.lookX += event.movementX || 0;
      this.lookY += event.movementY || 0;
    });

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas;
      if (this.onLockChange) this.onLockChange(this.locked);
    });

    document.addEventListener('pointerlockerror', () => {
      // The browser can refuse a lock request (for example during its brief
      // cooldown after Esc). Keep playing unlocked; the next canvas click
      // simply asks for the lock again instead of forcing another pause.
      this.locked = false;
    });
  }

  requestLock() {
    if (this.locked) return;
    try {
      const result = this.canvas.requestPointerLock?.();
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch {
      // Pointer lock can fail in embedded previews; the game still works with the mouse.
    }
  }

  exitLock() {
    if (document.pointerLockElement === this.canvas) {
      document.exitPointerLock?.();
    }
  }

  isDown(code) {
    return this.keys.has(code);
  }

  wasPressed(code) {
    return this.pressed.has(code);
  }

  isMouseDown(button) {
    return this.mouse.has(button);
  }

  wasMousePressed(button) {
    return this.mousePressed.has(button);
  }

  consumeLook() {
    const look = { x: this.lookX, y: this.lookY };
    this.lookX = 0;
    this.lookY = 0;
    return look;
  }

  endFrame() {
    this.pressed.clear();
    this.mousePressed.clear();
  }
}
