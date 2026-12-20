// render-aircraft.js — the mail plane itself, drawn big and readable from the
// chase camera: high wing with struts, spinning prop, nav lights, mail sacks,
// registration on the wing, and banking that matches the flight model exactly.

import { clamp, rad } from './config.js';

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

// Chase view: we look at the plane from behind-above, so the tail is nearest,
// the wing spans the frame, and the prop disc shimmers ahead of the nose.
export function drawAircraftChase(ctx, plane, W, H, time) {
  const paint = plane.aircraft.paint;
  const cx = W / 2;
  const cy = H * 0.6 - plane.pitch * H * 0.004;
  const span = W * 0.4;                 // wingspan on screen
  const u = span / 100;                 // one unit = 1% of wingspan

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rad(plane.roll * 0.88));

  // --- propeller disc at the nose (far end, top centre) ----------------------
  const noseY = -34 * u;
  const propR = 15.5 * u;
  ctx.beginPath();
  ctx.ellipse(0, noseY, propR, propR * 0.94, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(240,240,235,${0.1 + plane.throttle * 0.13})`;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,247,230,0.35)';
  ctx.lineWidth = 1.6 * u;
  ctx.stroke();
  for (let b = 0; b < 2; b++) {
    const a = plane.propAngle + b * Math.PI;
    ctx.beginPath();
    ctx.ellipse(Math.cos(a) * propR * 0.52, noseY + Math.sin(a) * propR * 0.49,
      propR * 0.52, 2.1 * u, a, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(46,38,34,0.82)';
    ctx.fill();
  }
  // Spinner + engine cowling.
  ctx.beginPath();
  ctx.ellipse(0, noseY + 2.5 * u, 6.4 * u, 5.4 * u, 0, 0, Math.PI * 2);
  ctx.fillStyle = paint.accent;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, noseY, 2.6 * u, 0, Math.PI * 2);
  ctx.fillStyle = paint.trim;
  ctx.fill();

  // --- main wing (high-wing, slight dihedral, striped tips) ------------------
  const wingY = -13 * u;
  const halfSpan = span / 2;
  const chord = 13.5 * u;
  const dihedral = 4.5 * u;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 3 * u, wingY - chord * 0.42);
    ctx.lineTo(side * halfSpan, wingY - chord * 0.3 - dihedral);
    ctx.lineTo(side * halfSpan, wingY + chord * 0.34 - dihedral);
    ctx.lineTo(side * 3 * u, wingY + chord * 0.58);
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, wingY - chord, 0, wingY + chord);
    grad.addColorStop(0, paint.wing);
    grad.addColorStop(1, shade(paint.wing, -38));
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,26,34,0.55)';
    ctx.lineWidth = 1.4 * u;
    ctx.stroke();
    // Tip stripe + aileron hinge line.
    ctx.beginPath();
    ctx.moveTo(side * halfSpan * 0.84, wingY - chord * 0.33 - dihedral * 0.84);
    ctx.lineTo(side * halfSpan * 0.84, wingY + chord * 0.37 - dihedral * 0.84);
    ctx.lineTo(side * halfSpan, wingY + chord * 0.34 - dihedral);
    ctx.lineTo(side * halfSpan, wingY - chord * 0.3 - dihedral);
    ctx.closePath();
    ctx.fillStyle = paint.trim;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(side * halfSpan * 0.3, wingY + chord * 0.3);
    ctx.lineTo(side * halfSpan * 0.96, wingY + chord * 0.16 - dihedral * 0.96);
    ctx.strokeStyle = 'rgba(20,26,34,0.4)';
    ctx.lineWidth = 1.1 * u;
    ctx.stroke();
    // Wing strut down to the fuselage.
    ctx.beginPath();
    ctx.moveTo(side * halfSpan * 0.42, wingY + chord * 0.42 - dihedral * 0.42);
    ctx.lineTo(side * 5.5 * u, 9 * u);
    ctx.strokeStyle = paint.accent;
    ctx.lineWidth = 2 * u;
    ctx.stroke();
  }
  // Registration across the right wing, readable in screenshots.
  ctx.save();
  ctx.translate(halfSpan * 0.52, wingY + chord * 0.02);
  ctx.rotate(-0.045);
  ctx.font = `900 ${8.6 * u}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,247,230,0.92)';
  ctx.fillText('PK-SKY', 0, 3 * u);
  ctx.restore();

  // --- fuselage: nose to tail, tapering, with cabin windows ------------------
  ctx.beginPath();
  ctx.moveTo(-6.2 * u, noseY + 3 * u);
  ctx.bezierCurveTo(-8.6 * u, -14 * u, -8.2 * u, 2 * u, -5.4 * u, 16 * u);
  ctx.bezierCurveTo(-3.4 * u, 26 * u, -1.8 * u, 32 * u, 0, 34 * u);
  ctx.bezierCurveTo(1.8 * u, 32 * u, 3.4 * u, 26 * u, 5.4 * u, 16 * u);
  ctx.bezierCurveTo(8.2 * u, 2 * u, 8.6 * u, -14 * u, 6.2 * u, noseY + 3 * u);
  ctx.closePath();
  const bodyGrad = ctx.createLinearGradient(-9 * u, 0, 9 * u, 0);
  bodyGrad.addColorStop(0, shade(paint.body, -46));
  bodyGrad.addColorStop(0.42, paint.body);
  bodyGrad.addColorStop(0.58, shade(paint.body, 18));
  bodyGrad.addColorStop(1, shade(paint.body, -58));
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(20,26,34,0.5)';
  ctx.lineWidth = 1.4 * u;
  ctx.stroke();
  // Cheatline stripe.
  ctx.beginPath();
  ctx.moveTo(-7.6 * u, 4 * u);
  ctx.bezierCurveTo(-6 * u, 16 * u, -3.6 * u, 26 * u, 0, 33 * u);
  ctx.bezierCurveTo(3.6 * u, 26 * u, 6 * u, 16 * u, 7.6 * u, 4 * u);
  ctx.strokeStyle = paint.accent;
  ctx.lineWidth = 2.6 * u;
  ctx.stroke();
  // Cabin glass with a warm interior glow.
  roundedRect(ctx, -6.4 * u, -16 * u, 12.8 * u, 13 * u, 4 * u);
  const glass = ctx.createLinearGradient(0, -16 * u, 0, -3 * u);
  glass.addColorStop(0, '#bfe3f2');
  glass.addColorStop(0.55, '#5d8aa8');
  glass.addColorStop(1, '#33566e');
  ctx.fillStyle = glass;
  ctx.fill();
  ctx.strokeStyle = 'rgba(20,26,34,0.65)';
  ctx.lineWidth = 1.5 * u;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, -16 * u); ctx.lineTo(0, -3 * u);
  ctx.stroke();
  // Mail sacks visible behind the cabin.
  for (const [sx, sy] of [[-3.6, 7.5], [3.4, 8.6]]) {
    ctx.beginPath();
    ctx.ellipse(sx * u, sy * u, 3.3 * u, 4.1 * u, sx * 0.06, 0, Math.PI * 2);
    ctx.fillStyle = '#c9a86a';
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,64,32,0.7)';
    ctx.lineWidth = 1.1 * u;
    ctx.stroke();
    ctx.font = `900 ${3.4 * u}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#6b4a2f';
    ctx.fillText('✉', sx * u, (sy + 1.2) * u);
  }

  // --- tail: fin, rudder, stabiliser -----------------------------------------
  const tailY = 31 * u;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 2 * u, tailY - 3 * u);
    ctx.lineTo(side * 17 * u, tailY - 5.5 * u);
    ctx.lineTo(side * 17 * u, tailY + 1.5 * u);
    ctx.lineTo(side * 2 * u, tailY + 4 * u);
    ctx.closePath();
    ctx.fillStyle = paint.wing;
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,26,34,0.5)';
    ctx.lineWidth = 1.2 * u;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(-1.7 * u, tailY + 5 * u);
  ctx.lineTo(-1.7 * u, tailY - 13 * u);
  ctx.quadraticCurveTo(0, tailY - 16.5 * u, 2.6 * u, tailY - 12 * u);
  ctx.lineTo(2.6 * u, tailY + 5 * u);
  ctx.closePath();
  ctx.fillStyle = paint.accent;
  ctx.fill();
  ctx.stroke();
  // Lantern emblem on the fin.
  ctx.beginPath();
  ctx.arc(0.4 * u, tailY - 7.5 * u, 3 * u, 0, Math.PI * 2);
  ctx.fillStyle = paint.trim;
  ctx.fill();
  ctx.font = `900 ${4.4 * u}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillStyle = paint.accent;
  ctx.fillText('✦', 0.4 * u, tailY - 5.9 * u);

  // --- landing gear (visible when down) ---------------------------------------
  if (plane.gearDown) {
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 5 * u, 10 * u);
      ctx.lineTo(side * 10.5 * u, 21 * u);
      ctx.strokeStyle = '#39424e';
      ctx.lineWidth = 2.4 * u;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(side * 11 * u, 23.5 * u, 3.1 * u, 4.4 * u, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#22262d';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(side * 11 * u, 23.5 * u, 1.5 * u, 0, Math.PI * 2);
      ctx.fillStyle = '#cfd8e0';
      ctx.fill();
    }
  }

  // --- navigation lights: red left, green right, strobing beacon -------------
  const blink = (time * 1.4) % 1 < 0.14;
  navLight(ctx, -halfSpan, wingY - dihedral, '#ff4d4d', 3.4 * u, true);
  navLight(ctx, halfSpan, wingY - dihedral, '#3dff7a', 3.4 * u, true);
  navLight(ctx, 0, tailY + 5 * u, '#ffffff', 2.6 * u, blink);
  navLight(ctx, 0.4 * u, tailY - 15.5 * u, '#ff4d4d', 2.8 * u, blink);

  // Exhaust shimmer / damage smoke.
  if (plane.hull < plane.aircraft.hull * 0.45) {
    for (let i = 0; i < 6; i++) {
      const phase = (time * 0.9 + i / 6) % 1;
      ctx.beginPath();
      ctx.arc(Math.sin(phase * 9) * 3 * u, noseY + phase * 46 * u, (2 + phase * 7) * u, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(60,58,60,${0.4 * (1 - phase)})`;
      ctx.fill();
    }
  }
  ctx.restore();
}

function navLight(ctx, x, y, color, r, on) {
  if (!on) return;
  const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 3.2);
  glow.addColorStop(0, color);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = 0.85;
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(x, y, r * 3.2, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
  ctx.beginPath(); ctx.arc(x, y, r * 0.55, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
}

// Cockpit nose + prop blur, drawn over the world and under the dashboard.
export function drawCockpitNose(ctx, plane, W, H) {
  const paint = plane.aircraft.paint;
  const cx = W / 2;
  const baseY = H * 0.86;
  // Prop disc ahead of the windscreen: a faint blur, never a solid shape.
  const propR = H * 0.3;
  const propY = H * 0.58;
  ctx.beginPath();
  ctx.ellipse(cx, propY, propR * 0.3, propR, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(240,240,235,${0.04 + plane.throttle * 0.05})`;
  ctx.fill();
  ctx.strokeStyle = 'rgba(240,240,235,0.18)';
  ctx.lineWidth = 2;
  ctx.stroke();
  for (let b = 0; b < 2; b++) {
    const a = plane.propAngle + b * Math.PI;
    ctx.beginPath();
    ctx.ellipse(cx + Math.cos(a) * propR * 0.15, propY + Math.sin(a) * propR * 0.48,
      H * 0.013, propR * 0.48, a + Math.PI / 2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(46,38,34,0.32)';
    ctx.fill();
  }
  // Engine cowling sweeping down to the dashboard, low in the frame.
  ctx.beginPath();
  ctx.moveTo(cx - W * 0.07, baseY);
  ctx.bezierCurveTo(cx - W * 0.062, H * 0.7, cx - W * 0.026, H * 0.635, cx, H * 0.63);
  ctx.bezierCurveTo(cx + W * 0.026, H * 0.635, cx + W * 0.062, H * 0.7, cx + W * 0.07, baseY);
  ctx.closePath();
  const grad = ctx.createLinearGradient(cx - W * 0.09, 0, cx + W * 0.09, 0);
  grad.addColorStop(0, shade(paint.accent, -40));
  grad.addColorStop(0.5, paint.accent);
  grad.addColorStop(1, shade(paint.accent, -52));
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, H * 0.64, H * 0.017, 0, Math.PI * 2);
  ctx.fillStyle = paint.trim;
  ctx.fill();
}

// Lighten/darken a #rrggbb colour by an amount in [-255, 255].
export function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp((n >> 16) + amount, 0, 255);
  const g = clamp(((n >> 8) & 0xff) + amount, 0, 255);
  const b = clamp((n & 0xff) + amount, 0, 255);
  return `rgb(${r},${g},${b})`;
}
