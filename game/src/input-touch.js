// input-touch.js — keyboard, mouse-drag steering and phone touch controls
// (left joystick, right throttle slider, big action buttons). Produces one
// clean input snapshot per frame for the flight model, plus UI tap events.

import { clamp } from './config.js';

export class InputController {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set();       // one-shot keys, consumed each frame
    this.mouseSteer = null;         // { x, y } normalised -1..1 while dragging
    this.joy = { active: false, id: null, dx: 0, dy: 0 };
    this.throttleTouch = { active: false, id: null, value: null };
    this.taps = [];                 // { x, y } in canvas pixels, for menus/buttons
    this.touchMode = false;         // becomes true on first touch: shows controls
    this.bindKeyboard();
    this.bindPointer();
  }

  bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (!e.repeat) this.pressed.add(k);
      this.keys.add(k);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
  }

  canvasPoint(e) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * this.canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * this.canvas.height,
    };
  }

  bindPointer() {
    const el = this.canvas;
    el.addEventListener('pointerdown', (e) => {
      const p = this.canvasPoint(e);
      if (e.pointerType === 'touch') this.touchMode = true;
      this.taps.push(p);
      const W = this.canvas.width, H = this.canvas.height;
      // Left half = steering joystick, right edge strip = throttle slider.
      if (p.x < W * 0.42 && p.y > H * 0.42 && !this.joy.active) {
        this.joy = { active: true, id: e.pointerId, dx: 0, dy: 0, ox: p.x, oy: p.y };
      } else if (p.x > W * 0.86 && p.y > H * 0.3 && p.y < H * 0.92 && !this.throttleTouch.active) {
        this.throttleTouch = { active: true, id: e.pointerId, value: this.sliderValue(p.y) };
      } else if (e.pointerType === 'mouse') {
        this.mouseSteer = { x: 0, y: 0, ox: p.x, oy: p.y };
      }
      el.setPointerCapture?.(e.pointerId);
    });
    el.addEventListener('pointermove', (e) => {
      const p = this.canvasPoint(e);
      if (this.joy.active && e.pointerId === this.joy.id) {
        const R = Math.min(this.canvas.width, this.canvas.height) * 0.16;
        this.joy.dx = clamp((p.x - this.joy.ox) / R, -1, 1);
        this.joy.dy = clamp((p.y - this.joy.oy) / R, -1, 1);
      } else if (this.throttleTouch.active && e.pointerId === this.throttleTouch.id) {
        this.throttleTouch.value = this.sliderValue(p.y);
      } else if (this.mouseSteer) {
        this.mouseSteer.x = clamp((p.x - this.mouseSteer.ox) / 220, -1, 1);
        this.mouseSteer.y = clamp((p.y - this.mouseSteer.oy) / 220, -1, 1);
      }
    });
    const release = (e) => {
      if (this.joy.id === e.pointerId) this.joy = { active: false, id: null, dx: 0, dy: 0 };
      if (this.throttleTouch.id === e.pointerId) this.throttleTouch.active = false;
      this.mouseSteer = null;
    };
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
  }

  sliderValue(y) {
    const H = this.canvas.height;
    const top = H * 0.34, bottom = H * 0.88;
    return clamp(1 - (y - top) / (bottom - top), 0, 1);
  }

  // One-shot key check: true once per physical press.
  wasPressed(key) {
    return this.pressed.has(key);
  }

  // Flight input snapshot for stepPlane. Pitch up = pull (ArrowDown / S-stick back),
  // the way a real yoke works; ArrowUp pushes the nose down.
  flightInput() {
    const k = this.keys;
    let pitch = 0, roll = 0, rudder = 0, throttleDelta = 0;
    if (k.has('arrowdown')) pitch += 1;
    if (k.has('arrowup')) pitch -= 1;
    if (k.has('arrowleft') || k.has('a')) roll -= 1;
    if (k.has('arrowright') || k.has('d')) roll += 1;
    if (k.has('q')) rudder -= 1;
    if (k.has('e')) rudder += 1;
    if (k.has('w') || k.has('shift')) throttleDelta += 0.55;
    if (k.has('s') || k.has('control')) throttleDelta -= 0.55;
    if (this.joy.active) {
      roll = this.joy.dx;
      pitch = this.joy.dy; // pull stick toward you = climb
    } else if (this.mouseSteer) {
      roll = this.mouseSteer.x;
      pitch = this.mouseSteer.y;
    }
    return {
      pitch, roll, rudder, throttleDelta,
      throttleSet: this.throttleTouch.active ? this.throttleTouch.value : null,
      brake: k.has('b') || k.has('f'),
    };
  }

  // Drain one-shot events at the end of a frame.
  endFrame() {
    this.pressed.clear();
    this.taps.length = 0;
  }
}

// Touch button layout shared by the HUD renderer and the tap hit-testing.
// Returns [{ id, label, x, y, w, h }] in canvas pixels.
export function touchButtons(W, H) {
  const s = Math.min(W, H);
  const bw = s * 0.135, bh = s * 0.105, gap = s * 0.022;
  const x0 = W * 0.845 - bw * 2 - gap;
  const y0 = H - bh * 2 - gap * 2.2;
  return [
    { id: 'gear',  label: 'GEAR',  x: x0, y: y0, w: bw, h: bh },
    { id: 'flaps', label: 'FLAPS', x: x0 + bw + gap, y: y0, w: bw, h: bh },
    { id: 'drop',  label: 'DROP',  x: x0, y: y0 + bh + gap, w: bw, h: bh },
    { id: 'cam',   label: 'CAM',   x: x0 + bw + gap, y: y0 + bh + gap, w: bw, h: bh },
  ];
}

export function hitButton(buttons, tap) {
  return buttons.find((b) => tap.x >= b.x && tap.x <= b.x + b.w && tap.y >= b.y && tap.y <= b.y + b.h) || null;
}
