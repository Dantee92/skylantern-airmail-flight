// render-sky-terrain.js — the golden-hour archipelago in pseudo-3D: sky and sun,
// sea with sun glitter, layered-contour islands (volcano, rice terraces,
// lighthouse, fishing villages), lantern rings, runways, clouds and storm rain.
// Everything is projected from real world coordinates; nothing is a backdrop image.

import { clamp, lerp, PALETTE, rad, wrap360 } from './config.js';
import { ISLANDS, lighthouseFor, terrainHeight } from './world-archipelago.js';

export const SUN_AZIMUTH = 296;   // degrees: low in the west-northwest
export const SUN_ELEVATION = 10;  // degrees above the horizon

// Camera sits behind/above the plane (chase) or at the pilot's eyes (cockpit).
export function createCamera(plane, view) {
  const h = rad(plane.heading);
  const fx = Math.sin(h), fz = Math.cos(h);
  if (view === 'cockpit') {
    return {
      x: plane.x + fx * 5, y: plane.y + 2.4, z: plane.z + fz * 5,
      heading: plane.heading, pitch: rad(plane.pitch * 0.82 - 2), roll: rad(plane.roll * 0.55),
    };
  }
  return {
    x: plane.x - fx * 58, y: plane.y + 17, z: plane.z - fz * 58,
    heading: plane.heading, pitch: rad(plane.pitch * 0.5 - 4.5), roll: rad(plane.roll * 0.32),
  };
}

// Returns project(x, y, z) -> { x, y, depth, scale } in screen pixels, or null
// when the point is behind the camera. scale = pixels per metre at that depth.
export function makeProjector(cam, W, H) {
  const f = H * 1.12;
  const h = rad(cam.heading);
  const sinH = Math.sin(h), cosH = Math.cos(h);
  const sinP = Math.sin(cam.pitch), cosP = Math.cos(cam.pitch);
  const sinR = Math.sin(cam.roll), cosR = Math.cos(cam.roll);
  return function project(x, y, z) {
    const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
    const right = dx * cosH - dz * sinH;
    const fwd = dx * sinH + dz * cosH;
    const y2 = dy * cosP - fwd * sinP;
    const z2 = dy * sinP + fwd * cosP;
    if (z2 < 4) return null;
    let sx = (f * right) / z2;
    let sy = (-f * y2) / z2;
    const rx = sx * cosR - sy * sinR;
    const ry = sx * sinR + sy * cosR;
    return { x: W / 2 + rx, y: H / 2 + ry, depth: z2, scale: f / z2 };
  };
}

function horizonY(cam, H) {
  return H / 2 + H * 1.12 * Math.tan(cam.pitch);
}

// --- sky, sun, sea -----------------------------------------------------------

export function drawSkyAndSea(ctx, cam, W, H, weather, time) {
  const storm = weather.storm;
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, storm > 0.5 ? '#33415e' : PALETTE.skyTop);
  sky.addColorStop(0.42, storm > 0.5 ? '#5d6f8c' : PALETTE.skyMid);
  sky.addColorStop(0.62, storm > 0.5 ? '#93a3b5' : PALETTE.skyHorizon);
  sky.addColorStop(1, storm > 0.5 ? '#6d7f92' : '#ffb37a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  const project = makeProjector(cam, W, H);
  // Sun disc + halo, placed by azimuth/elevation so it moves as you turn.
  const sunDir = {
    x: cam.x + Math.sin(rad(SUN_AZIMUTH)) * 60000,
    y: cam.y + Math.tan(rad(SUN_ELEVATION)) * 60000,
    z: cam.z + Math.cos(rad(SUN_AZIMUTH)) * 60000,
  };
  const sun = project(sunDir.x, sunDir.y, sunDir.z);
  if (sun && storm < 0.9) {
    const glow = ctx.createRadialGradient(sun.x, sun.y, 0, sun.x, sun.y, H * 0.55);
    glow.addColorStop(0, 'rgba(255,243,196,0.95)');
    glow.addColorStop(0.12, 'rgba(255,205,130,0.55)');
    glow.addColorStop(1, 'rgba(255,180,110,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    ctx.beginPath();
    ctx.arc(sun.x, sun.y, H * 0.045, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.sun;
    ctx.fill();
  }

  // Sea below the horizon, deep teal warming toward the sun glitter path.
  const hy = clamp(horizonY(cam, H), -H * 0.2, H * 1.1);
  const sea = ctx.createLinearGradient(0, hy, 0, H);
  sea.addColorStop(0, storm > 0.5 ? '#3c5a6e' : '#7fb8c9');
  sea.addColorStop(0.25, storm > 0.5 ? '#2c4a5e' : PALETTE.seaShallow);
  sea.addColorStop(1, storm > 0.5 ? '#1d3547' : PALETTE.seaDeep);
  ctx.fillStyle = sea;
  ctx.fillRect(0, hy, W, H - hy);

  // Wave sparkle: deterministic dashes scattered on the water around the camera.
  ctx.lineCap = 'round';
  for (let i = 0; i < 240; i++) {
    const a = (i * 137.5) % 360;
    const dist = 260 + ((i * 733) % 5200);
    const wx = cam.x + Math.sin(rad(a + cam.heading)) * dist + Math.sin(time * 0.7 + i) * 14;
    const wz = cam.z + Math.cos(rad(a + cam.heading)) * dist;
    const p = project(wx, 0, wz);
    if (!p || p.x < -40 || p.x > W + 40 || p.y < hy || p.y > H) continue;
    const w = clamp(p.scale * 26, 2, 46);
    ctx.strokeStyle = `rgba(255,240,210,${clamp(0.5 - dist / 9000, 0.06, 0.45)})`;
    ctx.lineWidth = clamp(p.scale * 2.4, 1, 3.4);
    ctx.beginPath();
    ctx.moveTo(p.x - w / 2, p.y);
    ctx.lineTo(p.x + w / 2, p.y);
    ctx.stroke();
  }
  return project;
}

// --- islands -----------------------------------------------------------------

const CONTOURS = [0.015, 0.12, 0.26, 0.42, 0.58, 0.74, 0.88, 0.97];

function contourColor(island, level, storm) {
  if (level <= 0.015) return PALETTE.sand;
  if (island.kind === 'volcano') {
    if (level > 0.88) return '#3d3238';
    if (level > 0.58) return PALETTE.volcano;
    if (level > 0.26) return '#4a5d43';
    return PALETTE.grassLow;
  }
  if (island.kind === 'terraces') {
    const band = Math.round(level * 10) % 2 === 0;
    if (level > 0.74) return PALETTE.forest;
    return band ? PALETTE.terraceA : PALETTE.terraceB;
  }
  if (level > 0.74) return island.peak > 420 ? PALETTE.rock : PALETTE.forest;
  if (level > 0.42) return PALETTE.grassHigh;
  return PALETTE.grassLow;
}

function drawIsland(ctx, project, island, cam, weather, time) {
  const centre = project(island.x, island.peak * 0.4, island.z);
  const distToCam = Math.hypot(island.x - cam.x, island.z - cam.z);
  if (distToCam > 34000) return;
  if (!centre && distToCam > island.radius) return;

  // Shallow-water turquoise halo around the shore.
  const halo = [];
  for (let i = 0; i <= 30; i++) {
    const a = (i / 30) * Math.PI * 2;
    const r = island.radius * 1.14 * (1 + 0.1 * Math.sin(a * 3 + island.seed));
    const p = project(island.x + Math.cos(a) * r, 0, island.z + Math.sin(a) * r);
    if (p) halo.push(p);
  }
  if (halo.length > 8) {
    ctx.beginPath();
    halo.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = 'rgba(64,196,190,0.4)';
    ctx.fill();
  }

  for (const level of CONTOURS) {
    const rBase = island.radius * Math.sqrt(Math.max(0.001, 1 - Math.pow(level, 0.8)));
    const y = level * island.peak;
    const pts = [];
    let behind = 0;
    for (let i = 0; i <= 30; i++) {
      const a = (i / 30) * Math.PI * 2;
      const r = rBase * (1 + 0.13 * Math.sin(a * 3 + island.seed) + 0.07 * Math.sin(a * 7 + island.seed * 2));
      const p = project(island.x + Math.cos(a) * r, y, island.z + Math.sin(a) * r);
      if (p) pts.push(p); else behind++;
    }
    if (pts.length < 10 || behind > 12) continue;
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = contourColor(island, level, weather.storm);
    ctx.fill();
    // Sunlit rim on the upper contours sells the golden hour.
    if (level > 0.2 && weather.storm < 0.6) {
      ctx.strokeStyle = 'rgba(255,205,140,0.35)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  }

  if (island.kind === 'volcano') drawVolcanoTop(ctx, project, island, time);
  if (island.kind === 'lighthouse') drawLighthouse(ctx, project, island, time);
}

function drawVolcanoTop(ctx, project, island, time) {
  const crater = project(island.x, island.peak * 0.99, island.z);
  if (!crater) return;
  const r = clamp(island.radius * 0.1 * crater.scale, 2, 90);
  ctx.beginPath();
  ctx.ellipse(crater.x, crater.y, r, r * 0.36, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#2c2226';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(crater.x, crater.y, r * 0.55, r * 0.2, 0, 0, Math.PI * 2);
  ctx.fillStyle = PALETTE.lava;
  ctx.fill();
  // Smoke puffs drifting downwind, looping deterministically.
  for (let i = 0; i < 12; i++) {
    const phase = (time * 0.045 + i / 12) % 1;
    const p = project(
      island.x + phase * 620, island.peak + 40 + phase * 460, island.z + phase * 180,
    );
    if (!p) continue;
    const pr = clamp((26 + phase * 120) * p.scale, 2, 130);
    ctx.beginPath();
    ctx.arc(p.x, p.y, pr, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(240,235,230,${0.34 * (1 - phase)})`;
    ctx.fill();
  }
}

function drawLighthouse(ctx, project, island, time) {
  const lh = lighthouseFor(island);
  const base = project(lh.x, lh.h, lh.z);
  const top = project(lh.x, lh.h + lh.height, lh.z);
  if (!base || !top) return;
  const w = clamp(9 * base.scale, 2, 34);
  const stripes = 5;
  for (let i = 0; i < stripes; i++) {
    const y1 = lerp(base.y, top.y, i / stripes);
    const y2 = lerp(base.y, top.y, (i + 1) / stripes);
    const w1 = w * (1 - i / stripes * 0.45), w2 = w * (1 - (i + 1) / stripes * 0.45);
    ctx.beginPath();
    ctx.moveTo(base.x - w1 / 2, y1); ctx.lineTo(base.x + w1 / 2, y1);
    ctx.lineTo(base.x + w2 / 2, y2); ctx.lineTo(base.x - w2 / 2, y2);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? '#e4572e' : '#fff7e6';
    ctx.fill();
  }
  // Rotating lamp beam.
  const beamAng = time * 0.7 + island.seed;
  const beamLen = clamp(900 * top.scale, 30, 420);
  ctx.save();
  ctx.translate(top.x, top.y);
  ctx.rotate(Math.sin(beamAng) * 0.9);
  const grad = ctx.createLinearGradient(0, 0, beamLen, 0);
  grad.addColorStop(0, 'rgba(255,240,180,0.55)');
  grad.addColorStop(1, 'rgba(255,240,180,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(beamLen, -beamLen * 0.07); ctx.lineTo(beamLen, beamLen * 0.07);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(top.x, top.y, clamp(5 * top.scale, 2, 12), 0, Math.PI * 2);
  ctx.fillStyle = '#fff3c4';
  ctx.fill();
}

// --- scenery detail: trees, houses, boats ------------------------------------

function drawScenery(ctx, project, scenery, cam, W, H, time) {
  const items = [];
  for (const t of scenery.trees) {
    const p = project(t.x, t.h, t.z);
    if (p && p.depth < 7500 && p.x > -30 && p.x < W + 30 && p.y > -30 && p.y < H + 30) {
      items.push({ p, kind: 'tree', obj: t });
    }
  }
  for (const hs of scenery.houses) {
    const p = project(hs.x, hs.h, hs.z);
    if (p && p.depth < 9000 && p.x > -40 && p.x < W + 40 && p.y > -40 && p.y < H + 40) {
      items.push({ p, kind: 'house', obj: hs });
    }
  }
  for (const b of scenery.boats) {
    const p = project(b.x, Math.sin(time * 1.3 + b.phase) * 0.8, b.z);
    if (p && p.depth < 9000 && p.x > -40 && p.x < W + 40 && p.y < H + 20) {
      items.push({ p, kind: 'boat', obj: b });
    }
  }
  items.sort((a, b) => b.p.depth - a.p.depth);
  for (const { p, kind, obj } of items.slice(-650)) {
    const s = p.scale;
    if (kind === 'tree') {
      const th = clamp(obj.size * s, 2, 64);
      ctx.strokeStyle = '#6b4a2f';
      ctx.lineWidth = clamp(1.6 * s, 1, 5);
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - th * 0.45); ctx.stroke();
      ctx.fillStyle = obj.palm ? '#2e9e5b' : (obj.shade < 0.5 ? '#1e6b3c' : '#2f8f4e');
      if (obj.palm) {
        for (let f = -2; f <= 2; f++) {
          ctx.beginPath();
          ctx.ellipse(p.x + f * th * 0.22, p.y - th * (0.62 - Math.abs(f) * 0.07), th * 0.3, th * 0.1, f * 0.5, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - th);
        ctx.lineTo(p.x - th * 0.34, p.y - th * 0.3);
        ctx.lineTo(p.x + th * 0.34, p.y - th * 0.3);
        ctx.closePath(); ctx.fill();
      }
    } else if (kind === 'house') {
      const hw = clamp(obj.size * s, 2, 72);
      const hh = hw * 0.62;
      ctx.fillStyle = '#fff3dd';
      ctx.fillRect(p.x - hw / 2, p.y - hh, hw, hh);
      ctx.beginPath();
      ctx.moveTo(p.x - hw * 0.62, p.y - hh);
      ctx.lineTo(p.x, p.y - hh * 1.7);
      ctx.lineTo(p.x + hw * 0.62, p.y - hh);
      ctx.closePath();
      ctx.fillStyle = obj.roof < 0.5 ? '#c75146' : '#8a5a3b';
      ctx.fill();
      if (obj.lit && hw > 7) {
        ctx.fillStyle = '#ffd166';
        ctx.fillRect(p.x - hw * 0.12, p.y - hh * 0.62, hw * 0.24, hh * 0.34);
      }
    } else {
      const bw = clamp(34 * s, 3, 90);
      ctx.fillStyle = '#7a4a2f';
      ctx.beginPath();
      ctx.moveTo(p.x - bw / 2, p.y); ctx.lineTo(p.x + bw / 2, p.y);
      ctx.lineTo(p.x + bw * 0.34, p.y + bw * 0.2); ctx.lineTo(p.x - bw * 0.34, p.y + bw * 0.2);
      ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - bw * 0.95); ctx.lineTo(p.x + bw * 0.44, p.y - bw * 0.08);
      ctx.closePath();
      ctx.fillStyle = '#fff7e6';
      ctx.fill();
    }
  }
}

// --- runway, rings, drop zone --------------------------------------------------

export function drawRunway(ctx, project, rwy, isTarget, time) {
  const h = rad(rwy.heading);
  const rx = Math.cos(h), rz = -Math.sin(h); // right vector
  const hw = rwy.width / 2;
  const corner = (along, side) => project(
    rwy.x1 + rwy.dx * along + rx * side, rwy.elev + 1, rwy.z1 + rwy.dz * along + rz * side,
  );
  const c = [corner(0, -hw), corner(0, hw), corner(rwy.length, hw), corner(rwy.length, -hw)];
  if (c.some((p) => !p)) return;
  ctx.beginPath();
  c.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  ctx.fillStyle = '#3a3f47';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,247,230,0.9)';
  ctx.lineWidth = clamp(1.1 * c[0].scale, 1, 5);
  ctx.stroke();

  // Centreline dashes + threshold bars.
  ctx.fillStyle = '#fff7e6';
  for (let a = 60; a < rwy.length - 40; a += 90) {
    const p1 = corner(a, -1.6), p2 = corner(a, 1.6), p3 = corner(a + 42, 1.6), p4 = corner(a + 42, -1.6);
    if (!p1 || !p2 || !p3 || !p4) continue;
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.lineTo(p3.x, p3.y); ctx.lineTo(p4.x, p4.y);
    ctx.closePath(); ctx.fill();
  }
  for (let s = -3; s <= 3; s++) {
    if (s === 0) continue;
    const p1 = corner(14, s * 5.4 - 1.7), p2 = corner(14, s * 5.4 + 1.7);
    const p3 = corner(62, s * 5.4 + 1.7), p4 = corner(62, s * 5.4 - 1.7);
    if (!p1 || !p2 || !p3 || !p4) continue;
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.lineTo(p3.x, p3.y); ctx.lineTo(p4.x, p4.y);
    ctx.closePath(); ctx.fill();
  }
  // Edge lights + approach lights, amber and unmistakable at dusk.
  const pulse = 0.72 + 0.28 * Math.sin(time * 4);
  for (let a = 0; a <= rwy.length; a += 80) {
    for (const side of [-hw - 3, hw + 3]) {
      const p = corner(a, side);
      if (!p) continue;
      ctx.beginPath();
      ctx.arc(p.x, p.y, clamp(1.5 * p.scale, 1.2, 6), 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255,179,71,${pulse})`;
      ctx.fill();
    }
  }
  for (let a = -90; a >= -450; a -= 90) {
    const p = corner(a, 0);
    if (!p) continue;
    ctx.beginPath();
    ctx.arc(p.x, p.y, clamp(1.8 * p.scale, 1.4, 7), 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,240,200,${pulse})`;
    ctx.fill();
  }
  if (isTarget) {
    // Beacon pillar + island name so the destination reads from kilometres out.
    const top = project(rwy.cx, rwy.elev + 620, rwy.cz);
    const base = project(rwy.cx, rwy.elev, rwy.cz);
    if (top && base) {
      const grad = ctx.createLinearGradient(0, top.y, 0, base.y);
      grad.addColorStop(0, 'rgba(123,228,149,0)');
      grad.addColorStop(1, 'rgba(123,228,149,0.4)');
      ctx.fillStyle = grad;
      const w = clamp(26 * base.scale, 3, 60);
      ctx.fillRect(base.x - w / 2, top.y, w, base.y - top.y);
    }
  }
}

export function drawRing(ctx, project, ring, state, time, showLabel = true) {
  const h = rad(ring.heading);
  const rx = Math.cos(h), rz = -Math.sin(h);
  const pts = [];
  for (let i = 0; i <= 44; i++) {
    const a = (i / 44) * Math.PI * 2;
    const p = project(
      ring.x + rx * Math.cos(a) * ring.radius,
      ring.y + Math.sin(a) * ring.radius,
      ring.z + rz * Math.cos(a) * ring.radius,
    );
    if (p) pts.push(p);
  }
  if (pts.length < 12) return;
  const centre = project(ring.x, ring.y, ring.z);
  const scale = centre ? centre.scale : 0.1;
  const isNext = state === 'next';
  const pulse = isNext ? 1 + 0.1 * Math.sin(time * 5) : 1;

  // Light pillar to the sea for the next ring: findable at a glance.
  if (isNext && centre) {
    const base = project(ring.x, Math.max(0, terrainHeight(ring.x, ring.z)), ring.z);
    if (base) {
      const grad = ctx.createLinearGradient(0, centre.y, 0, base.y);
      grad.addColorStop(0, 'rgba(255,179,71,0.5)');
      grad.addColorStop(1, 'rgba(255,179,71,0.02)');
      ctx.fillStyle = grad;
      const w = clamp(18 * scale, 2, 44);
      ctx.fillRect(centre.x - w / 2, centre.y, w, base.y - centre.y);
    }
  }

  const strokeRing = (width, style) => {
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  if (state === 'done') strokeRing(clamp(2.2 * scale, 1, 7), 'rgba(123,228,149,0.55)');
  else if (state === 'missed') strokeRing(clamp(2.2 * scale, 1, 7), 'rgba(255,107,94,0.5)');
  else if (isNext) {
    strokeRing(clamp(9 * scale * pulse, 3, 30), 'rgba(255,150,50,0.4)');
    strokeRing(clamp(4.6 * scale * pulse, 2, 16), PALETTE.ringNext);
    strokeRing(clamp(1.8 * scale, 1, 6), '#fff7e6');
  } else {
    strokeRing(clamp(5 * scale, 2, 16), 'rgba(255,150,50,0.35)');
    strokeRing(clamp(2.6 * scale, 1.4, 9), 'rgba(255,197,109,0.9)');
  }

  // Twelve paper lanterns strung around the ring, lit against the dusk.
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + time * (isNext ? 0.35 : 0.08);
    const p = project(
      ring.x + rx * Math.cos(a) * ring.radius,
      ring.y + Math.sin(a) * ring.radius,
      ring.z + rz * Math.cos(a) * ring.radius,
    );
    if (!p) continue;
    const r = clamp(3.4 * p.scale, 1.4, 13);
    const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 2.6);
    const col = state === 'done' ? '123,228,149' : '255,190,90';
    glow.addColorStop(0, `rgba(${col},0.95)`);
    glow.addColorStop(1, `rgba(${col},0)`);
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(p.x, p.y, r * 2.6, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.62, 0, Math.PI * 2);
    ctx.fillStyle = '#fff3d6'; ctx.fill();
  }

  if (isNext && centre && centre.depth < 6500 && showLabel) {
    ctx.font = `900 ${clamp(30 * scale, 15, 44)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(10,24,38,0.72)';
    const label = `RING ${ring.index + 1}`;
    const w = ctx.measureText(label).width + 22;
    const ly = centre.y - ring.radius * scale - 34;
    ctx.beginPath();
    ctx.roundRect(centre.x - w / 2, ly - 26, w, 36, 9);
    ctx.fill();
    ctx.fillStyle = PALETTE.ringNext;
    ctx.fillText(label, centre.x, ly);
  }
}

export function drawDropZone(ctx, project, zone, time) {
  const pts = [];
  for (let i = 0; i <= 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const p = project(zone.x + Math.cos(a) * zone.radius, zone.y + 2, zone.z + Math.sin(a) * zone.radius);
    if (p) pts.push(p);
  }
  if (pts.length < 10) return;
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  ctx.fillStyle = `rgba(123,228,149,${0.2 + 0.1 * Math.sin(time * 4)})`;
  ctx.fill();
  ctx.strokeStyle = PALETTE.good;
  ctx.lineWidth = 3;
  ctx.stroke();
  const c = project(zone.x, zone.y + 130, zone.z);
  const base = project(zone.x, zone.y, zone.z);
  if (c && base) {
    ctx.strokeStyle = 'rgba(255,107,94,0.8)';
    ctx.lineWidth = clamp(6 * base.scale, 2, 14);
    ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(c.x, c.y); ctx.stroke();
    ctx.font = `900 ${clamp(34 * base.scale, 16, 46)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff7e6';
    ctx.fillText('DROP ZONE', c.x, c.y - 14);
  }
}

// --- clouds, rain, packages, shadow ---------------------------------------------

function drawClouds(ctx, project, scenery, cam, W, H, weather, time) {
  const sorted = scenery.clouds
    .map((c) => ({ c, d: Math.hypot(c.x - cam.x, c.z - cam.z) }))
    .sort((a, b) => b.d - a.d);
  for (const { c } of sorted) {
    const drift = (time * (4 + weather.windKt * 0.55)) % 32000;
    const p = project(c.x + drift * 0.4 - 6400, c.y, c.z + drift * 0.18 - 2880);
    if (!p || p.depth > 30000) continue;
    const w = clamp(c.size * p.scale, 8, 900);
    if (p.x < -w || p.x > W + w || p.y < -w * 0.5 || p.y > H + w * 0.5) continue;
    const alpha = clamp(0.32 + weather.cloud * 0.5, 0, 0.92) * clamp(p.depth / 1400, 0.25, 1);
    for (let i = 0; i < c.puffs; i++) {
      const off = (i - c.puffs / 2) * w * 0.24;
      const lift = Math.sin(c.seed + i * 1.7) * w * 0.07;
      const r = w * (0.3 - Math.abs(i - c.puffs / 2) * 0.035);
      const grad = ctx.createRadialGradient(p.x + off, p.y + lift - r * 0.3, 0, p.x + off, p.y + lift, r);
      if (weather.storm > 0.5) {
        grad.addColorStop(0, `rgba(120,130,150,${alpha})`);
        grad.addColorStop(1, 'rgba(90,100,120,0)');
      } else {
        grad.addColorStop(0, `rgba(255,238,220,${alpha})`);
        grad.addColorStop(0.7, `rgba(255,205,170,${alpha * 0.55})`);
        grad.addColorStop(1, 'rgba(255,190,160,0)');
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(p.x + off, p.y + lift, r, r * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export function drawRain(ctx, W, H, weather, time) {
  if (weather.rain <= 0) return;
  const count = Math.floor(240 * weather.rain);
  ctx.strokeStyle = 'rgba(200,225,245,0.5)';
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const speed = 900 + (i % 7) * 130;
    const x = ((i * 173.3 + time * weather.windKt * 14) % (W + 120)) - 60;
    const y = ((i * 291.7 + time * speed) % (H + 80)) - 40;
    ctx.moveTo(x, y);
    ctx.lineTo(x - weather.windKt * 0.55, y + 26);
  }
  ctx.stroke();
  // Occasional lightning wash inside the storm.
  const slot = Math.floor(time * 0.6);
  const hash = Math.abs(Math.sin(slot * 127.1) * 43758.5) % 1;
  if (weather.storm > 0.7 && hash > 0.9) {
    const phase = (time * 0.6) % 1;
    ctx.fillStyle = `rgba(230,240,255,${0.34 * Math.max(0, 1 - phase * 5)})`;
    ctx.fillRect(0, 0, W, H);
  }
}

export function drawPackages(ctx, project, packages) {
  for (const pkg of packages) {
    const p = project(pkg.x, pkg.y, pkg.z);
    if (!p) continue;
    const s = clamp(4.5 * p.scale, 3, 30);
    // Parachute canopy + lines + crate.
    ctx.beginPath();
    ctx.arc(p.x, p.y - s * 1.5, s * 1.15, Math.PI, 0);
    ctx.closePath();
    ctx.fillStyle = '#e4572e';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,247,230,0.85)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(p.x - s * 1.15, p.y - s * 1.5); ctx.lineTo(p.x, p.y);
    ctx.moveTo(p.x + s * 1.15, p.y - s * 1.5); ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ctx.fillStyle = '#a9743f';
    ctx.fillRect(p.x - s * 0.55, p.y, s * 1.1, s * 0.95);
    ctx.strokeStyle = '#6b4a2f';
    ctx.strokeRect(p.x - s * 0.55, p.y, s * 1.1, s * 0.95);
  }
}

export function drawPlaneShadow(ctx, project, plane) {
  const ground = Math.max(terrainHeight(plane.x, plane.z), 0);
  const agl = plane.y - ground;
  if (agl > 900) return;
  const p = project(plane.x, ground + 1.5, plane.z);
  if (!p) return;
  const w = clamp(15 * p.scale, 4, 220);
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, w, w * 0.3, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(8,30,40,${clamp(0.42 - agl / 2200, 0.05, 0.42)})`;
  ctx.fill();
}

// --- the whole world, painter-ordered -------------------------------------------

export function drawWorld(ctx, game, W, H) {
  const { plane, mission, scenery, weather, time, view, packages } = game;
  const cam = createCamera(plane, view);
  const project = drawSkyAndSea(ctx, cam, W, H, weather, time);

  const islandsByDepth = [...ISLANDS].sort(
    (a, b) => Math.hypot(b.x - cam.x, b.z - cam.z) - Math.hypot(a.x - cam.x, a.z - cam.z),
  );
  for (const island of islandsByDepth) drawIsland(ctx, project, island, cam, weather, time);

  drawScenery(ctx, project, scenery, cam, W, H, time);

  if (mission) {
    drawRunway(ctx, project, mission.startRunway, false, time);
    drawRunway(ctx, project, mission.endRunway, game.ringsDone >= mission.rings.length, time);
    if (mission.dropZone && mission.cratesDelivered < mission.cratesNeeded) {
      drawDropZone(ctx, project, mission.dropZone, time);
    }
    const ringsByDepth = mission.rings
      .map((ring, i) => ({ ring, i, d: Math.hypot(ring.x - cam.x, ring.z - cam.z) }))
      .sort((a, b) => b.d - a.d);
    for (const { ring, i } of ringsByDepth) {
      const state = ring.done ? 'done' : ring.missed ? 'missed' : i === game.ringsDone ? 'next' : 'upcoming';
      drawRing(ctx, project, ring, state, time, !game.hideRingLabels);
    }
  }

  drawPackages(ctx, project, packages || []);
  if (view === 'chase') drawPlaneShadow(ctx, project, plane);
  drawClouds(ctx, project, scenery, cam, W, H, weather, time);
  return { cam, project };
}

export function compassPoint(heading) {
  const pts = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return pts[Math.round(wrap360(heading) / 45) % 8];
}
