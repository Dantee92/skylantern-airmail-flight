// render-cockpit-hud.js — everything the pilot reads: the giant chase-view HUD
// (altitude / speed / heading / fuel / score / objective / minimap), the lit
// cockpit instrument panel, and the menu, route-map, tutorial and debrief
// screens. Clarity-first: every number is readable at thumbnail size.

import { AIRCRAFT, clamp, GAME_SUBTITLE, GAME_TITLE, headingDelta, MODES, PALETTE, rad, SCALE_LINE, wrap360 } from './config.js';
import { ISLANDS } from './world-archipelago.js';
import { ROUTES } from './missions-routes.js';
import { ACHIEVEMENTS, totalStars } from './pilot-log.js';
import { touchButtons } from './input-touch.js';
import { compassPoint } from './render-sky-terrain.js';

const FONT = 'system-ui, "Segoe UI", Roboto, sans-serif';
const bold = (px) => `900 ${px}px ${FONT}`;
const semi = (px) => `700 ${px}px ${FONT}`;

export function panel(ctx, x, y, w, h, r = 16) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = PALETTE.hudPanel;
  ctx.fill();
  ctx.strokeStyle = PALETTE.hudEdge;
  ctx.lineWidth = 2;
  ctx.stroke();
}

function bar(ctx, x, y, w, h, frac, color) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, h / 2);
  ctx.fillStyle = 'rgba(255,247,230,0.18)';
  ctx.fill();
  if (frac > 0.01) {
    ctx.beginPath();
    ctx.roundRect(x, y, Math.max(h, w * clamp(frac, 0, 1)), h, h / 2);
    ctx.fillStyle = color;
    ctx.fill();
  }
}

function fmtTime(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

// --- chase / cockpit HUD -------------------------------------------------------

export function drawHud(ctx, game, W, H) {
  const { plane, mission, score, elapsed, weather } = game;
  const u = H / 720; // scale unit so the HUD works at any window size
  ctx.textBaseline = 'middle';

  // Top-left: the three numbers a pilot never stops reading.
  panel(ctx, 14 * u, 14 * u, 308 * u, 168 * u);
  const rows = [
    ['ALT', `${Math.round(plane.y * 3.28084).toLocaleString('en-US')}`, 'ft'],
    ['SPEED', `${Math.round(plane.speedKt)}`, 'kt'],
    ['HDG', `${String(Math.round(wrap360(plane.heading))).padStart(3, '0')}°`, compassPoint(plane.heading)],
  ];
  rows.forEach(([label, value, unit], i) => {
    const y = (44 + i * 54) * u;
    ctx.textAlign = 'left';
    ctx.font = bold(21 * u);
    ctx.fillStyle = PALETTE.amber;
    ctx.fillText(label, 32 * u, y);
    ctx.textAlign = 'right';
    ctx.font = bold(46 * u);
    ctx.fillStyle = PALETTE.hudText;
    ctx.fillText(value, 252 * u, y);
    ctx.textAlign = 'left';
    ctx.font = semi(19 * u);
    ctx.fillStyle = PALETTE.hudDim;
    ctx.fillText(unit, 260 * u, y + 8 * u);
  });

  // Top-right: score, clock against par, fuel.
  panel(ctx, W - 322 * u, 14 * u, 308 * u, 168 * u);
  ctx.textAlign = 'left';
  ctx.font = bold(21 * u);
  ctx.fillStyle = PALETTE.amber;
  ctx.fillText('SCORE', W - 304 * u, 44 * u);
  ctx.textAlign = 'right';
  ctx.font = bold(46 * u);
  ctx.fillStyle = PALETTE.hudText;
  ctx.fillText(score.toLocaleString('en-US'), W - 34 * u, 44 * u);
  ctx.textAlign = 'left';
  ctx.font = bold(21 * u);
  ctx.fillStyle = PALETTE.amber;
  ctx.fillText('TIME', W - 304 * u, 98 * u);
  ctx.textAlign = 'right';
  ctx.font = bold(38 * u);
  ctx.fillStyle = mission && elapsed > mission.par ? PALETTE.warn : PALETTE.hudText;
  ctx.fillText(mission ? `${fmtTime(elapsed)} / ${fmtTime(mission.par)}` : fmtTime(elapsed), W - 34 * u, 98 * u);
  ctx.textAlign = 'left';
  ctx.font = bold(21 * u);
  ctx.fillStyle = PALETTE.amber;
  ctx.fillText('FUEL', W - 304 * u, 148 * u);
  const fuelColor = plane.fuel < 0.18 ? PALETTE.danger : plane.fuel < 0.38 ? PALETTE.warn : PALETTE.good;
  bar(ctx, W - 228 * u, 136 * u, 128 * u, 24 * u, plane.fuel, fuelColor);
  ctx.textAlign = 'right';
  ctx.font = bold(30 * u);
  ctx.fillStyle = fuelColor;
  ctx.fillText(`${Math.round(plane.fuel * 100)}%`, W - 34 * u, 149 * u);

  // Top-centre: objective banner + distance/turn cue + compass strip.
  const bw = Math.min(620 * u, W - 680 * u);
  if (bw > 300 * u && mission) {
    const bx = (W - bw) / 2;
    const by = (14 + (game.bannerOffset || 0)) * u;
    panel(ctx, bx, by, bw, 92 * u);
    ctx.textAlign = 'center';
    ctx.font = bold(31 * u);
    ctx.fillStyle = PALETTE.ringNext;
    ctx.fillText(game.objectiveText, W / 2, by + 28 * u, bw - 24 * u);
    ctx.font = semi(22 * u);
    ctx.fillStyle = PALETTE.hudDim;
    ctx.fillText(game.objectiveCue, W / 2, by + 64 * u, bw - 24 * u);
    if (!game.hideCompass) drawCompassStrip(ctx, game, bx, by + 102 * u, bw, 40 * u);
  }

  // Bottom-left: hull, wind, throttle, gear/flaps state.
  // (Cockpit view shows these on the dashboard instead.)
  if (game.view !== 'cockpit') {
  panel(ctx, 14 * u, H - 178 * u, 308 * u, 164 * u);
  ctx.textAlign = 'left';
  ctx.font = bold(20 * u);
  ctx.fillStyle = PALETTE.amber;
  ctx.fillText('HULL', 32 * u, H - 148 * u);
  const hullFrac = plane.hull / plane.aircraft.hull;
  bar(ctx, 104 * u, H - 160 * u, 132 * u, 24 * u, hullFrac,
    hullFrac < 0.3 ? PALETTE.danger : hullFrac < 0.6 ? PALETTE.warn : PALETTE.good);
  ctx.textAlign = 'right';
  ctx.font = bold(28 * u);
  ctx.fillStyle = PALETTE.hudText;
  ctx.fillText(`${Math.round(hullFrac * 100)}%`, 306 * u, H - 147 * u);

  ctx.textAlign = 'left';
  ctx.font = bold(20 * u);
  ctx.fillStyle = PALETTE.amber;
  ctx.fillText('WIND', 32 * u, H - 106 * u);
  ctx.font = bold(28 * u);
  ctx.fillStyle = PALETTE.hudText;
  ctx.fillText(`${weather.windKt} kt ${compassPoint(weather.windFrom)}`, 118 * u, H - 105 * u);
  // Wind arrow: points where the wind pushes you, relative to your nose.
  const windRel = rad(headingDelta(plane.heading, weather.windFrom + 180));
  ctx.save();
  ctx.translate(282 * u, H - 106 * u);
  ctx.rotate(windRel);
  ctx.beginPath();
  ctx.moveTo(0, -17 * u); ctx.lineTo(10 * u, 12 * u); ctx.lineTo(0, 5 * u); ctx.lineTo(-10 * u, 12 * u);
  ctx.closePath();
  ctx.fillStyle = PALETTE.warn;
  ctx.fill();
  ctx.restore();

  ctx.textAlign = 'left';
  ctx.font = bold(20 * u);
  ctx.fillStyle = PALETTE.amber;
  ctx.fillText('THR', 32 * u, H - 64 * u);
  bar(ctx, 104 * u, H - 76 * u, 132 * u, 24 * u, plane.throttle, PALETTE.amber);
  ctx.textAlign = 'right';
  ctx.font = bold(28 * u);
  ctx.fillStyle = PALETTE.hudText;
  ctx.fillText(`${Math.round(plane.throttle * 100)}%`, 306 * u, H - 63 * u);

  // Gear / flaps lamps.
  const lamp = (x, label, on, color) => {
    ctx.beginPath();
    ctx.roundRect(x, H - 44 * u, 128 * u, 30 * u, 8 * u);
    ctx.fillStyle = on ? color : 'rgba(255,247,230,0.14)';
    ctx.fill();
    ctx.font = bold(19 * u);
    ctx.textAlign = 'center';
    ctx.fillStyle = on ? '#14202e' : PALETTE.hudDim;
    ctx.fillText(label, x + 64 * u, H - 28 * u);
  };
  lamp(32 * u, plane.gearDown ? 'GEAR ▼' : 'GEAR ▲', plane.gearDown, PALETTE.good);
  lamp(172 * u, plane.flaps ? 'FLAPS ▼' : 'FLAPS ▲', plane.flaps, PALETTE.warn);

  drawMinimap(ctx, game, W - 122 * u, H - 122 * u, 104 * u);
  }
  drawWarnings(ctx, game, W, H);
  drawPopups(ctx, game, W, H);
  if (game.input.touchMode) drawTouchControls(ctx, game, W, H);
}

function drawCompassStrip(ctx, game, x, y, w, h) {
  const u = h / 40;
  panel(ctx, x, y, w, h, 10 * u);
  const heading = game.plane.heading;
  const pxPerDeg = w / 110;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 4, y + 4, w - 8, h - 8, 8 * u);
  ctx.clip();
  ctx.textAlign = 'center';
  for (let d = -60; d <= 60; d += 5) {
    const hdg = wrap360(Math.round((heading + d) / 5) * 5);
    const sx = x + w / 2 + headingDelta(heading, hdg) * pxPerDeg;
    if (hdg % 45 === 0) {
      ctx.font = bold(24 * u);
      ctx.fillStyle = hdg === 0 ? PALETTE.danger : PALETTE.hudText;
      ctx.fillText(compassPoint(hdg), sx, y + h / 2 + 1);
    } else if (hdg % 15 === 0) {
      ctx.fillStyle = PALETTE.hudDim;
      ctx.fillRect(sx - 1.5 * u, y + h * 0.3, 3 * u, h * 0.4);
    }
  }
  // Objective marker on the strip.
  if (game.targetBearing != null) {
    const delta = headingDelta(heading, game.targetBearing);
    const sx = x + w / 2 + clamp(delta, -54, 54) * pxPerDeg;
    ctx.beginPath();
    ctx.moveTo(sx, y + 5 * u);
    ctx.lineTo(sx - 10 * u, y + 20 * u);
    ctx.lineTo(sx + 10 * u, y + 20 * u);
    ctx.closePath();
    ctx.fillStyle = PALETTE.good;
    ctx.fill();
  }
  ctx.restore();
  // Fixed lubber line.
  ctx.beginPath();
  ctx.moveTo(x + w / 2, y + 2);
  ctx.lineTo(x + w / 2 - 9 * u, y - 8 * u);
  ctx.lineTo(x + w / 2 + 9 * u, y - 8 * u);
  ctx.closePath();
  ctx.fillStyle = PALETTE.amber;
  ctx.fill();
}

function drawMinimap(ctx, game, cx, cy, r) {
  const { plane, mission } = game;
  ctx.beginPath();
  ctx.arc(cx, cy, r + 8, 0, Math.PI * 2);
  ctx.fillStyle = PALETTE.hudPanel;
  ctx.fill();
  ctx.strokeStyle = PALETTE.hudEdge;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = '#175d78';
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  const scale = r / 15000; // whole archipelago, north up
  const mx = (x) => cx + x * scale;
  const my = (z) => cy - z * scale;
  for (const island of ISLANDS) {
    ctx.beginPath();
    ctx.ellipse(mx(island.x), my(island.z), Math.max(3, island.radius * scale),
      Math.max(2.4, island.radius * scale * 0.82), 0, 0, Math.PI * 2);
    ctx.fillStyle = island.kind === 'volcano' ? '#8a6a5a' : '#58a65c';
    ctx.fill();
  }
  if (mission) {
    // Route line + remaining rings + destination star.
    ctx.beginPath();
    ctx.moveTo(mx(mission.startRunway.cx), my(mission.startRunway.cz));
    for (const ring of mission.rings) ctx.lineTo(mx(ring.x), my(ring.z));
    ctx.lineTo(mx(mission.endRunway.cx), my(mission.endRunway.cz));
    ctx.strokeStyle = 'rgba(255,217,160,0.65)';
    ctx.lineWidth = 2;
    ctx.stroke();
    mission.rings.forEach((ring, i) => {
      ctx.beginPath();
      ctx.arc(mx(ring.x), my(ring.z), i === game.ringsDone ? 5 : 3.4, 0, Math.PI * 2);
      ctx.fillStyle = ring.done ? PALETTE.good : i === game.ringsDone ? PALETTE.ringNext : 'rgba(255,197,109,0.8)';
      ctx.fill();
    });
    ctx.font = bold(r * 0.24);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.good;
    ctx.fillText('★', mx(mission.endRunway.cx), my(mission.endRunway.cz));
  }
  // The plane, rotated to heading.
  ctx.save();
  ctx.translate(mx(plane.x), my(plane.z));
  ctx.rotate(rad(plane.heading));
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.13); ctx.lineTo(r * 0.09, r * 0.1); ctx.lineTo(0, r * 0.04); ctx.lineTo(-r * 0.09, r * 0.1);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#14202e';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();
  ctx.restore();
  ctx.font = bold(r * 0.2);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.hudText;
  ctx.fillText('N', cx, cy - r - 2);
}

function drawWarnings(ctx, game, W, H) {
  const u = H / 720;
  const warnings = [];
  const { plane } = game;
  if (plane.stalled) warnings.push(['⚠ STALL — NOSE DOWN, ADD POWER', PALETTE.danger]);
  else if (game.lowAltitude) warnings.push(['⚠ PULL UP', PALETTE.danger]);
  if (plane.fuel <= 0) warnings.push(['⛽ FUEL EMPTY — GLIDE TO A STRIP', PALETTE.danger]);
  else if (plane.fuel < 0.15) warnings.push(['⛽ LOW FUEL', PALETTE.warn]);
  if (game.gearWarning) warnings.push(['GEAR UP — PRESS G TO LAND', PALETTE.warn]);
  warnings.slice(0, 2).forEach(([text, color], i) => {
    if (Math.floor(game.time * 2.4) % 2 === 1 && i === 0 && color === PALETTE.danger) return; // flash
    const y = H * 0.24 + i * 52 * u;
    ctx.font = bold(32 * u);
    const w = ctx.measureText(text).width + 44 * u;
    ctx.beginPath();
    ctx.roundRect((W - w) / 2, y - 26 * u, w, 52 * u, 12 * u);
    ctx.fillStyle = 'rgba(40,10,8,0.82)';
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = color;
    ctx.fillText(text, W / 2, y + 1);
  });
}

// Floating score popups ("RING +500", "CENTRE +250") that rise and fade.
function drawPopups(ctx, game, W, H) {
  const u = H / 720;
  ctx.textAlign = 'center';
  for (const pop of game.popups) {
    const t = pop.age / pop.life;
    ctx.globalAlpha = clamp(1 - t * t, 0, 1);
    ctx.font = bold(40 * u);
    ctx.fillStyle = pop.color || PALETTE.ringNext;
    ctx.strokeStyle = 'rgba(10,24,38,0.85)';
    ctx.lineWidth = 6 * u;
    const y = H * 0.38 - t * 90 * u;
    ctx.strokeText(pop.text, W / 2, y);
    ctx.fillText(pop.text, W / 2, y);
  }
  ctx.globalAlpha = 1;
}

function drawTouchControls(ctx, game, W, H) {
  const u = H / 720;
  const input = game.input;
  // Steering joystick, bottom-left above the hull panel.
  const jx = W * 0.13, jy = H * 0.66, jr = 86 * u;
  ctx.beginPath();
  ctx.arc(jx, jy, jr, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(10,24,38,0.4)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,160,0.6)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(jx + input.joy.dx * jr * 0.62, jy + input.joy.dy * jr * 0.62, jr * 0.42, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,179,71,0.75)';
  ctx.fill();
  ctx.font = bold(17 * u);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.hudText;
  ctx.fillText('STEER', jx, jy + jr + 20 * u);

  // Throttle slider, right edge.
  const sx = W * 0.935, top = H * 0.34, bottom = H * 0.88;
  ctx.beginPath();
  ctx.roundRect(sx - 26 * u, top - 14 * u, 52 * u, bottom - top + 28 * u, 16 * u);
  ctx.fillStyle = 'rgba(10,24,38,0.55)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,160,0.6)';
  ctx.stroke();
  const ty = bottom - game.plane.throttle * (bottom - top);
  ctx.beginPath();
  ctx.roundRect(sx - 34 * u, ty - 20 * u, 68 * u, 40 * u, 10 * u);
  ctx.fillStyle = PALETTE.amber;
  ctx.fill();
  ctx.font = bold(19 * u);
  ctx.fillStyle = '#14202e';
  ctx.fillText('THR', sx, ty + 1);
  ctx.fillStyle = PALETTE.hudText;
  ctx.fillText(`${Math.round(game.plane.throttle * 100)}%`, sx, top - 34 * u);

  for (const b of touchButtons(W, H)) {
    const on = (b.id === 'gear' && game.plane.gearDown) || (b.id === 'flaps' && game.plane.flaps);
    ctx.beginPath();
    ctx.roundRect(b.x, b.y, b.w, b.h, 14 * u);
    ctx.fillStyle = on ? 'rgba(123,228,149,0.85)' : 'rgba(10,24,38,0.62)';
    ctx.fill();
    ctx.strokeStyle = PALETTE.hudEdge;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.font = bold(21 * u);
    ctx.fillStyle = on ? '#14202e' : PALETTE.hudText;
    ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2);
  }
}

// --- cockpit instrument panel ----------------------------------------------------

function gauge(ctx, cx, cy, r, label, valueText, frac, color, ticks = 10) {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#101c28';
  ctx.fill();
  ctx.strokeStyle = '#c8a86a';
  ctx.lineWidth = r * 0.07;
  ctx.stroke();
  // Lit amber arc showing the value.
  const start = Math.PI * 0.75, sweep = Math.PI * 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.84, start, start + sweep);
  ctx.strokeStyle = 'rgba(255,217,160,0.25)';
  ctx.lineWidth = r * 0.1;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.84, start, start + sweep * clamp(frac, 0, 1));
  ctx.strokeStyle = color;
  ctx.stroke();
  for (let i = 0; i <= ticks; i++) {
    const a = start + (i / ticks) * sweep;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.68, cy + Math.sin(a) * r * 0.68);
    ctx.lineTo(cx + Math.cos(a) * r * 0.78, cy + Math.sin(a) * r * 0.78);
    ctx.strokeStyle = 'rgba(255,247,230,0.8)';
    ctx.lineWidth = r * 0.035;
    ctx.stroke();
  }
  const na = start + sweep * clamp(frac, 0, 1);
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(na) * r * 0.18, cy - Math.sin(na) * r * 0.18);
  ctx.lineTo(cx + Math.cos(na) * r * 0.72, cy + Math.sin(na) * r * 0.72);
  ctx.strokeStyle = '#fff7e6';
  ctx.lineWidth = r * 0.07;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.13, 0, Math.PI * 2);
  ctx.fillStyle = '#c8a86a';
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.font = bold(r * 0.3);
  ctx.fillStyle = PALETTE.amber;
  ctx.fillText(label, cx, cy + r * 0.52);
  ctx.font = bold(r * 0.42);
  ctx.fillStyle = PALETTE.hudText;
  ctx.fillText(valueText, cx, cy - r * 0.38);
}

export function drawCockpit(ctx, game, W, H) {
  const { plane } = game;
  const u = H / 720;
  // Windscreen pillars.
  ctx.fillStyle = '#1b2735';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    const x0 = side < 0 ? 0 : W;
    ctx.moveTo(x0, 0);
    ctx.lineTo(x0 + side * -W * 0.055, 0);
    ctx.lineTo(x0 + side * -W * 0.16, H * 0.72);
    ctx.lineTo(x0, H * 0.78);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillRect(0, 0, W, H * 0.045);
  // Dashboard shelf.
  ctx.beginPath();
  ctx.moveTo(0, H);
  ctx.lineTo(0, H * 0.78);
  ctx.quadraticCurveTo(W / 2, H * 0.66, W, H * 0.78);
  ctx.lineTo(W, H);
  ctx.closePath();
  const dash = ctx.createLinearGradient(0, H * 0.66, 0, H);
  dash.addColorStop(0, '#2c3e52');
  dash.addColorStop(0.18, '#1e2c3e');
  dash.addColorStop(1, '#121e2c');
  ctx.fillStyle = dash;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,160,0.5)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(0, H * 0.78);
  ctx.quadraticCurveTo(W / 2, H * 0.66, W, H * 0.78);
  ctx.stroke();

  const gy = H * 0.865;
  const gr = H * 0.093;
  const altFt = plane.y * 3.28084;
  gauge(ctx, W * 0.16, gy, gr, 'SPEED kt', `${Math.round(plane.speedKt)}`,
    plane.speedKt / 200, plane.stalled ? PALETTE.danger : PALETTE.amber);
  gauge(ctx, W * 0.325, gy, gr, 'ALT ft', `${Math.round(altFt).toLocaleString('en-US')}`,
    altFt / 8000, PALETTE.good);
  // Heading compass card in the middle.
  drawCompassCard(ctx, W / 2, gy, gr * 1.08, plane.heading);
  gauge(ctx, W * 0.675, gy, gr, 'VERT m/s', `${plane.vspeed >= 0 ? '+' : ''}${plane.vspeed.toFixed(1)}`,
    0.5 + plane.vspeed / 24, Math.abs(plane.vspeed) > 6 ? PALETTE.danger : PALETTE.good);
  gauge(ctx, W * 0.84, gy, gr, 'FUEL %', `${Math.round(plane.fuel * 100)}`,
    plane.fuel, plane.fuel < 0.18 ? PALETTE.danger : PALETTE.amber);

  // Yoke that turns with your roll input.
  ctx.save();
  ctx.translate(W / 2, H * 1.02);
  ctx.rotate(rad(plane.roll * 0.9));
  ctx.strokeStyle = '#0d1620';
  ctx.lineWidth = 17 * u;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 0, 92 * u, Math.PI * 1.12, Math.PI * 1.88);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, -30 * u); ctx.lineTo(0, -92 * u);
  ctx.stroke();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(W / 2, H * 0.94, 21 * u, 0, Math.PI * 2);
  ctx.fillStyle = '#c8a86a';
  ctx.fill();
  ctx.font = bold(20 * u);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#14202e';
  ctx.fillText('✉', W / 2, H * 0.94 + 1);
}

function drawCompassCard(ctx, cx, cy, r, heading) {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#101c28';
  ctx.fill();
  ctx.strokeStyle = '#c8a86a';
  ctx.lineWidth = r * 0.07;
  ctx.stroke();
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.92, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(rad(-heading));
  ctx.textAlign = 'center';
  for (let d = 0; d < 360; d += 15) {
    const a = rad(d);
    const x = Math.sin(a) * r * 0.72, y = -Math.cos(a) * r * 0.72;
    if (d % 45 === 0) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a);
      ctx.font = bold(r * 0.34);
      ctx.fillStyle = d === 0 ? PALETTE.danger : PALETTE.hudText;
      ctx.fillText(compassPoint(d), 0, 0);
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(x, y, r * 0.035, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,247,230,0.7)';
      ctx.fill();
    }
  }
  ctx.restore();
  // Fixed lubber + digital heading.
  ctx.beginPath();
  ctx.moveTo(cx, cy - r * 0.98);
  ctx.lineTo(cx - r * 0.11, cy - r * 0.78);
  ctx.lineTo(cx + r * 0.11, cy - r * 0.78);
  ctx.closePath();
  ctx.fillStyle = PALETTE.amber;
  ctx.fill();
  ctx.font = bold(r * 0.4);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.hudText;
  ctx.fillText(`${String(Math.round(wrap360(heading))).padStart(3, '0')}°`, cx, cy + r * 0.08);
  ctx.font = bold(r * 0.26);
  ctx.fillStyle = PALETTE.amber;
  ctx.fillText('HDG', cx, cy + r * 0.52);
}

// --- title / cover overlay ---------------------------------------------------------

export function drawCoverTitle(ctx, W, H) {
  const u = H / 720;
  const grad = ctx.createLinearGradient(0, 0, 0, H * 0.3);
  grad.addColorStop(0, 'rgba(8,20,34,0.78)');
  grad.addColorStop(1, 'rgba(8,20,34,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H * 0.3);
  ctx.textAlign = 'center';
  // Fit the title between the HUD panels so nothing is ever covered.
  let titlePx = 58 * u;
  ctx.font = bold(titlePx);
  const maxW = W * 0.52;
  const measured = ctx.measureText(GAME_TITLE).width;
  if (measured > maxW) {
    titlePx *= maxW / measured;
    ctx.font = bold(titlePx);
  }
  ctx.fillStyle = '#fff7e6';
  ctx.strokeStyle = 'rgba(10,24,38,0.9)';
  ctx.lineWidth = 8 * u;
  ctx.strokeText(GAME_TITLE, W / 2, 42 * u);
  ctx.fillText(GAME_TITLE, W / 2, 42 * u);
  let subPx = 24 * u;
  ctx.font = bold(subPx);
  const subText = `${GAME_SUBTITLE} · ${SCALE_LINE}`;
  const subMeasured = ctx.measureText(subText).width;
  if (subMeasured > maxW) {
    subPx *= maxW / subMeasured;
    ctx.font = bold(subPx);
  }
  ctx.fillStyle = PALETTE.ringNext;
  ctx.strokeText(subText, W / 2, 82 * u);
  ctx.fillText(subText, W / 2, 82 * u);
}

// --- menu screen -------------------------------------------------------------------

function button(ctx, game, id, x, y, w, h, label, primary = false) {
  const u = h / 64;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14 * u);
  ctx.fillStyle = primary ? '#e4572e' : 'rgba(10,24,38,0.82)';
  ctx.fill();
  ctx.strokeStyle = primary ? '#ffd9a0' : PALETTE.hudEdge;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.font = bold(27 * u);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff7e6';
  ctx.fillText(label, x + w / 2, y + h / 2 + 1);
  game.hitRegions.push({ id, x, y, w, h });
}

export function drawMenu(ctx, game, W, H) {
  const u = H / 720;
  game.hitRegions = [];
  const grad = ctx.createLinearGradient(0, H * 0.3, 0, H);
  grad.addColorStop(0, 'rgba(8,20,34,0)');
  grad.addColorStop(0.55, 'rgba(8,20,34,0.55)');
  grad.addColorStop(1, 'rgba(8,20,34,0.88)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  ctx.textAlign = 'center';
  ctx.font = bold(92 * u);
  ctx.fillStyle = '#fff7e6';
  ctx.strokeStyle = 'rgba(10,24,38,0.9)';
  ctx.lineWidth = 11 * u;
  ctx.strokeText(GAME_TITLE, W / 2, H * 0.2);
  ctx.fillText(GAME_TITLE, W / 2, H * 0.2);
  ctx.font = bold(38 * u);
  ctx.fillStyle = PALETTE.ringNext;
  ctx.strokeText(GAME_SUBTITLE.toUpperCase(), W / 2, H * 0.2 + 58 * u);
  ctx.fillText(GAME_SUBTITLE.toUpperCase(), W / 2, H * 0.2 + 58 * u);

  // Scale counter pill — the whole game in one line.
  ctx.font = bold(29 * u);
  const pillW = ctx.measureText(SCALE_LINE).width + 56 * u;
  ctx.beginPath();
  ctx.roundRect((W - pillW) / 2, H * 0.2 + 92 * u, pillW, 52 * u, 26 * u);
  ctx.fillStyle = 'rgba(10,24,38,0.82)';
  ctx.fill();
  ctx.strokeStyle = PALETTE.amber;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = '#fff7e6';
  ctx.fillText(SCALE_LINE, W / 2, H * 0.2 + 119 * u);

  ctx.font = semi(25 * u);
  ctx.fillStyle = PALETTE.hudDim;
  ctx.fillText('Deliver the mail across a golden-hour archipelago: thread the lantern rings,', W / 2, H * 0.585);
  ctx.fillText('drop rescue crates in the storm, and grease the landing on the island strip.', W / 2, H * 0.585 + 34 * u);

  const bw = 400 * u, bh = 72 * u;
  button(ctx, game, 'play', (W - bw) / 2, H * 0.7, bw, bh, '✈  FLY THE POST', true);
  button(ctx, game, 'howto', (W - bw) / 2, H * 0.7 + bh + 18 * u, bw, bh * 0.86, 'HOW TO FLY');

  const log = game.log;
  ctx.font = bold(23 * u);
  ctx.fillStyle = PALETTE.hudDim;
  ctx.fillText(
    `★ ${totalStars(log)}/36 stars   ·   ✦ ${log.badges.length}/24 badges   ·   ${log.stats.flights} flights logged`,
    W / 2, H - 34 * u,
  );
}

// --- route map / selection screen ----------------------------------------------------

export function drawSelect(ctx, game, W, H) {
  const u = H / 720;
  game.hitRegions = [];
  ctx.fillStyle = '#0d2233';
  ctx.fillRect(0, 0, W, H);
  const seaGrad = ctx.createLinearGradient(0, 0, W, H);
  seaGrad.addColorStop(0, '#175d78');
  seaGrad.addColorStop(1, '#0e3d55');
  ctx.fillStyle = seaGrad;
  ctx.fillRect(0, 0, W, H);

  // Header with the scale counters.
  ctx.textAlign = 'left';
  ctx.font = bold(40 * u);
  ctx.fillStyle = '#fff7e6';
  ctx.fillText('✉ ROUTE MAP', 28 * u, 44 * u);
  ctx.textAlign = 'right';
  ctx.font = bold(27 * u);
  ctx.fillStyle = PALETTE.ringNext;
  ctx.fillText(SCALE_LINE, W - 28 * u, 44 * u);

  const mapX = 24 * u, mapY = 78 * u, mapW = W * 0.545, mapH = H - 108 * u;
  ctx.beginPath();
  ctx.roundRect(mapX, mapY, mapW, mapH, 18 * u);
  ctx.fillStyle = 'rgba(23,93,120,0.55)';
  ctx.fill();
  ctx.strokeStyle = PALETTE.hudEdge;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(mapX, mapY, mapW, mapH, 18 * u);
  ctx.clip();
  const sx = (x) => mapX + mapW / 2 + (x / 27000) * mapW;
  const sy = (z) => mapY + mapH / 2 - (z / 21000) * mapH;
  // Selected route path with ring dots.
  const route = ROUTES[game.selectedRoute];
  const from = ISLANDS[route.from], to = ISLANDS[route.to];
  ctx.beginPath();
  ctx.moveTo(sx(from.x), sy(from.z));
  ctx.quadraticCurveTo(
    sx((from.x + to.x) / 2), sy((from.z + to.z) / 2) - 46 * u,
    sx(to.x), sy(to.z),
  );
  ctx.strokeStyle = PALETTE.amber;
  ctx.lineWidth = 4 * u;
  ctx.setLineDash([12 * u, 9 * u]);
  ctx.stroke();
  ctx.setLineDash([]);
  for (let i = 1; i <= route.rings; i++) {
    const t = i / (route.rings + 1);
    const x = (1 - t) * (1 - t) * from.x + 2 * (1 - t) * t * ((from.x + to.x) / 2)
      + t * t * to.x;
    const z = (1 - t) * (1 - t) * from.z + 2 * (1 - t) * t * ((from.z + to.z) / 2 + 1900)
      + t * t * to.z;
    ctx.beginPath();
    ctx.arc(sx(x), sy(z), 6.5 * u, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.ringNext;
    ctx.fill();
    ctx.strokeStyle = '#b45f16';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  // Islands with names; volcanoes get a peak marker, lighthouses a beam dot.
  for (const island of ISLANDS) {
    const ix = sx(island.x), iy = sy(island.z);
    const ir = Math.max(13 * u, (island.radius / 27000) * mapW);
    ctx.beginPath();
    ctx.ellipse(ix, iy + 3 * u, ir * 1.18, ir * 0.94, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(64,196,190,0.45)';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(ix, iy, ir, ir * 0.8, 0, 0, Math.PI * 2);
    ctx.fillStyle = island.kind === 'volcano' ? '#7a5a4a'
      : island.kind === 'terraces' ? '#7fbf4d' : '#58a65c';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,240,200,0.8)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(ix, iy - ir * 0.08, ir * 0.6, ir * 0.46, 0, 0, Math.PI * 2);
    ctx.fillStyle = island.kind === 'volcano' ? '#5a4a52'
      : island.kind === 'terraces' ? '#58a65c' : '#2f7d4f';
    ctx.fill();
    if (island.kind === 'volcano') {
      ctx.font = `${19 * u}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('🌋', ix, iy + 2 * u);
    } else if (island.kind === 'lighthouse') {
      ctx.font = `${18 * u}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('🗼', ix, iy + 2 * u);
    }
    const isEndpoint = island === from || island === to;
    ctx.font = bold((isEndpoint ? 19 : 15.5) * u);
    ctx.textAlign = 'center';
    ctx.fillStyle = isEndpoint ? '#fff7e6' : 'rgba(230,242,250,0.88)';
    ctx.strokeStyle = 'rgba(8,24,38,0.85)';
    ctx.lineWidth = 4 * u;
    const label = island.name.replace('Pulau ', '');
    ctx.strokeText(label, ix, iy + ir * 0.8 + 15 * u);
    ctx.fillText(label, ix, iy + ir * 0.8 + 15 * u);
  }
  // Departure / destination flags.
  ctx.font = bold(24 * u);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff7e6';
  ctx.fillText('✈', sx(from.x), sy(from.z) - 26 * u);
  ctx.fillStyle = PALETTE.good;
  ctx.fillText('★', sx(to.x), sy(to.z) - 26 * u);
  ctx.restore();

  // Right column: modes, routes, aircraft, fly button.
  const rx = mapX + mapW + 20 * u;
  const rw = W - rx - 24 * u;
  ctx.textAlign = 'left';
  ctx.font = bold(22 * u);
  ctx.fillStyle = PALETTE.amber;
  ctx.fillText('MODE', rx, 94 * u);
  const modeW = (rw - 12 * u) / 2, modeH = 46 * u;
  MODES.forEach((mode, i) => {
    const x = rx + (i % 2) * (modeW + 12 * u);
    const y = 106 * u + Math.floor(i / 2) * (modeH + 8 * u);
    const active = game.selectedMode === mode.id;
    ctx.beginPath();
    ctx.roundRect(x, y, modeW, modeH, 12 * u);
    ctx.fillStyle = active ? '#e4572e' : 'rgba(10,24,38,0.78)';
    ctx.fill();
    ctx.strokeStyle = active ? '#ffd9a0' : PALETTE.hudEdge;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.font = bold(21 * u);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff7e6';
    ctx.fillText(`${mode.icon} ${mode.name}`, x + modeW / 2, y + modeH / 2 + 1);
    game.hitRegions.push({ id: `mode:${mode.id}`, x, y, w: modeW, h: modeH });
  });

  const routeY0 = 238 * u;
  ctx.textAlign = 'left';
  ctx.font = bold(22 * u);
  ctx.fillStyle = PALETTE.amber;
  ctx.fillText('ROUTES — tap one', rx, routeY0 - 12 * u);
  const rowH = 28.5 * u;
  ROUTES.forEach((r, i) => {
    const y = routeY0 + i * rowH;
    const active = i === game.selectedRoute;
    ctx.beginPath();
    ctx.roundRect(rx, y, rw, rowH - 4 * u, 8 * u);
    ctx.fillStyle = active ? 'rgba(228,87,46,0.92)' : 'rgba(10,24,38,0.66)';
    ctx.fill();
    if (active) { ctx.strokeStyle = '#ffd9a0'; ctx.lineWidth = 2; ctx.stroke(); }
    ctx.textAlign = 'left';
    ctx.font = bold(18.5 * u);
    ctx.fillStyle = '#fff7e6';
    ctx.fillText(`${i + 1}. ${r.name}`, rx + 12 * u, y + rowH / 2 - 1);
    ctx.textAlign = 'right';
    ctx.font = semi(16.5 * u);
    ctx.fillStyle = active ? '#ffe9c9' : PALETTE.hudDim;
    const stars = game.log.stars[i] || 0;
    ctx.fillText(`${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}  ${r.rings}◎ ${r.weather.toUpperCase()}`,
      rx + rw - 10 * u, y + rowH / 2 - 1);
    game.hitRegions.push({ id: `route:${i}`, x: rx, y, w: rw, h: rowH - 4 * u });
  });

  // Aircraft cards + fly.
  const acY = routeY0 + 12 * rowH + 6 * u;
  const acW = (rw - 16 * u) / 3;
  AIRCRAFT.forEach((ac, i) => {
    const x = rx + i * (acW + 8 * u);
    const locked = game.log.badges.length < ac.unlockBadges;
    const active = game.selectedAircraft === i;
    ctx.beginPath();
    ctx.roundRect(x, acY, acW, 56 * u, 11 * u);
    ctx.fillStyle = active ? 'rgba(23,97,107,0.95)' : 'rgba(10,24,38,0.78)';
    ctx.fill();
    ctx.strokeStyle = active ? '#ffd9a0' : PALETTE.hudEdge;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    // Paint chip.
    ctx.beginPath();
    ctx.roundRect(x + 9 * u, acY + 9 * u, acW - 18 * u, 13 * u, 6 * u);
    ctx.fillStyle = ac.paint.wing;
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.font = bold(17.5 * u);
    ctx.fillStyle = locked ? PALETTE.hudDim : '#fff7e6';
    ctx.fillText(locked ? `🔒 ${ac.name}` : ac.name, x + acW / 2, acY + 35 * u);
    ctx.font = semi(14.5 * u);
    ctx.fillStyle = PALETTE.hudDim;
    ctx.fillText(locked ? `${ac.unlockBadges} badges` : `${ac.maxSpeedKt} kt`, x + acW / 2, acY + 50 * u);
    game.hitRegions.push({ id: `aircraft:${i}`, x, y: acY, w: acW, h: 56 * u });
  });

  const selMode = MODES.find((m) => m.id === game.selectedMode);
  ctx.textAlign = 'left';
  ctx.font = semi(18 * u);
  ctx.fillStyle = PALETTE.hudDim;
  ctx.fillText(`${route.name}: ${ISLANDS[route.from].name} → ${ISLANDS[route.to].name} · cargo: ${route.cargo}`,
    mapX + 6 * u, H - 16 * u, mapW);
  button(ctx, game, 'fly', rx, H - 68 * u, rw * 0.68, 52 * u,
    `✈ FLY · ${selMode.name}`, true);
  button(ctx, game, 'back', rx + rw * 0.71, H - 68 * u, rw * 0.29, 52 * u, 'BACK');
}

// --- debrief / tutorial / pause -------------------------------------------------------

export function drawDebrief(ctx, game, W, H) {
  const u = H / 720;
  const d = game.debrief;
  game.hitRegions = [];
  ctx.fillStyle = 'rgba(8,20,34,0.45)';
  ctx.fillRect(0, 0, W, H);
  const pw = 640 * u, ph = 612 * u;
  const px = (W - pw) / 2, py = (H - ph) / 2;
  panel(ctx, px, py, pw, ph, 22 * u);

  ctx.textAlign = 'center';
  ctx.font = bold(25 * u);
  ctx.fillStyle = PALETTE.amber;
  ctx.fillText(`${d.routeName.toUpperCase()} · ${d.modeName}`, W / 2, py + 44 * u);
  ctx.font = bold(56 * u);
  ctx.fillStyle = d.success ? PALETTE.good : PALETTE.danger;
  ctx.fillText(d.verdict, W / 2, py + 102 * u, pw - 40 * u);
  ctx.font = semi(22 * u);
  ctx.fillStyle = PALETTE.hudDim;
  ctx.fillText(d.reason, W / 2, py + 142 * u, pw - 60 * u);

  // Stars.
  ctx.font = `${64 * u}px ${FONT}`;
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i < d.stars ? '#ffd166' : 'rgba(255,247,230,0.22)';
    ctx.fillText('★', W / 2 + (i - 1) * 92 * u, py + 208 * u);
  }

  // Score breakdown.
  const lines = [
    [`Lantern rings ${d.ringsDone}/${d.ringsTotal}`, d.ringScore],
    [`Ring centres ×${d.centres}`, d.centreScore],
    ...(d.crateScore ? [[`Rescue crates ×${d.crates}`, d.crateScore]] : []),
    ['Landing', d.landingScore],
    ['Time bonus', d.timeBonus],
    ['Fuel bonus', d.fuelBonus],
  ];
  let ly = py + 262 * u;
  ctx.font = semi(25 * u);
  for (const [label, value] of lines) {
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.hudDim;
    ctx.fillText(label, px + 56 * u, ly);
    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.hudText;
    ctx.fillText(value.toLocaleString('en-US'), px + pw - 56 * u, ly);
    ly += 38 * u;
  }
  ctx.strokeStyle = PALETTE.hudEdge;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(px + 48 * u, ly - 24 * u);
  ctx.lineTo(px + pw - 48 * u, ly - 24 * u);
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.font = bold(32 * u);
  ctx.fillStyle = PALETTE.amber;
  ctx.fillText('TOTAL', px + 56 * u, ly + 12 * u);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#fff7e6';
  ctx.fillText(d.total.toLocaleString('en-US'), px + pw - 56 * u, ly + 12 * u);

  if (d.newBadges.length) {
    ctx.textAlign = 'center';
    ctx.font = bold(23 * u);
    ctx.fillStyle = PALETTE.ringNext;
    const text = d.newBadges.map((b) => `${b.icon} ${b.name}`).join('   ');
    ctx.fillText(`NEW BADGE${d.newBadges.length > 1 ? 'S' : ''}: ${text}`, W / 2, ly + 56 * u, pw - 40 * u);
  }

  const bw = 196 * u, bh = 58 * u, by = py + ph - bh - 22 * u;
  button(ctx, game, 'again', px + 36 * u, by, bw, bh, '↻ FLY AGAIN', true);
  button(ctx, game, 'routes', px + (pw - bw) / 2, by, bw, bh, 'ROUTE MAP');
  button(ctx, game, 'menu', px + pw - bw - 36 * u, by, bw, bh, 'MENU');
}

export function drawTutorial(ctx, game, W, H) {
  const u = H / 720;
  game.hitRegions = [];
  ctx.fillStyle = 'rgba(8,20,34,0.72)';
  ctx.fillRect(0, 0, W, H);
  const pw = 760 * u, ph = 620 * u;
  const px = (W - pw) / 2, py = (H - ph) / 2;
  panel(ctx, px, py, pw, ph, 22 * u);
  ctx.textAlign = 'center';
  ctx.font = bold(44 * u);
  ctx.fillStyle = '#fff7e6';
  ctx.fillText('HOW TO FLY THE POST', W / 2, py + 58 * u);
  const lines = [
    ['W / S or SHIFT / CTRL', 'Throttle up / down'],
    ['◀ ▶ or A / D', 'Bank and turn (bank = turn!)'],
    ['▼ pull up · ▲ push down', 'Pitch — like a real yoke'],
    ['Q / E', 'Rudder for fine alignment'],
    ['G', 'Landing gear — down before you land!'],
    ['F', 'Flaps — slower, safer approaches'],
    ['SPACE', 'Drop a rescue crate'],
    ['C', 'Chase ⇄ cockpit camera'],
    ['P pause · M mute · B brake', ''],
    ['📱 Touch', 'Left joystick steers, right slider is throttle'],
  ];
  let ly = py + 122 * u;
  for (const [key, desc] of lines) {
    ctx.textAlign = 'right';
    ctx.font = bold(24 * u);
    ctx.fillStyle = PALETTE.ringNext;
    ctx.fillText(key, px + pw * 0.46, ly);
    ctx.textAlign = 'left';
    ctx.font = semi(24 * u);
    ctx.fillStyle = PALETTE.hudText;
    ctx.fillText(desc, px + pw * 0.5, ly);
    ly += 42 * u;
  }
  ctx.textAlign = 'center';
  ctx.font = semi(23 * u);
  ctx.fillStyle = PALETTE.hudDim;
  ctx.fillText('Thread every lantern ring, watch the fuel, land slow and straight.', W / 2, ly + 12 * u);
  button(ctx, game, 'back', (W - 280 * u) / 2, py + ph - 88 * u, 280 * u, 62 * u, 'GOT IT', true);
}

export function drawPause(ctx, game, W, H) {
  const u = H / 720;
  game.hitRegions = [];
  ctx.fillStyle = 'rgba(8,20,34,0.62)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.font = bold(64 * u);
  ctx.fillStyle = '#fff7e6';
  ctx.fillText('⏸ PAUSED', W / 2, H * 0.34);
  ctx.font = semi(25 * u);
  ctx.fillStyle = PALETTE.hudDim;
  ctx.fillText(game.objectiveText, W / 2, H * 0.34 + 52 * u);
  const bw = 340 * u, bh = 66 * u;
  button(ctx, game, 'resume', (W - bw) / 2, H * 0.48, bw, bh, '▶ RESUME', true);
  button(ctx, game, 'restart', (W - bw) / 2, H * 0.48 + bh + 16 * u, bw, bh, '↻ RESTART FLIGHT');
  button(ctx, game, 'routes', (W - bw) / 2, H * 0.48 + (bh + 16 * u) * 2, bw, bh, 'ROUTE MAP');
}

export { ACHIEVEMENTS };
