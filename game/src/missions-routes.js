// missions-routes.js — the 12 campaign mail routes and the mission builder that
// turns a route + mode into a flyable objective chain: lantern rings to thread,
// a rescue drop zone, and the destination runway to land on.

import { clamp, headingDelta, lerp, mulberry32, rad, wrap360, WORLD } from './config.js';
import { ISLANDS, RUNWAYS, terrainHeight } from './world-archipelago.js';

// from/to are island indexes. Weather and ring counts ramp up across the campaign.
export const ROUTES = [
  { name: 'First Letters',      from: 0,  to: 1,  rings: 6,  weather: 'calm',   par: 150, reward: 600,  cargo: 'love letters' },
  { name: 'Terrace Post',       from: 1,  to: 5,  rings: 7,  weather: 'calm',   par: 170, reward: 700,  cargo: 'seed packets' },
  { name: 'Coconut Run',        from: 4,  to: 0,  rings: 7,  weather: 'breeze', par: 175, reward: 750,  cargo: 'coconut candy' },
  { name: 'Volcano Valuables',  from: 5,  to: 2,  rings: 8,  weather: 'breeze', par: 190, reward: 900,  cargo: 'obsidian charms' },
  { name: 'Lighthouse Letters', from: 2,  to: 3,  rings: 8,  weather: 'gusty',  par: 195, reward: 950,  cargo: 'lamp oil & mail' },
  { name: 'Fog Bank Ferry',     from: 6,  to: 7,  rings: 9,  weather: 'gusty',  par: 210, reward: 1050, cargo: 'medicine' },
  { name: 'Rice Harvest Post',  from: 8,  to: 5,  rings: 8,  weather: 'breeze', par: 200, reward: 1000, cargo: 'harvest contracts' },
  { name: 'Wave Rider',         from: 9,  to: 8,  rings: 9,  weather: 'gusty',  par: 215, reward: 1100, cargo: 'fishing charts' },
  { name: 'Star Island Express',from: 7,  to: 10, rings: 10, weather: 'gusty',  par: 230, reward: 1250, cargo: 'star charts' },
  { name: 'The Long Crossing',  from: 3,  to: 11, rings: 11, weather: 'storm',  par: 260, reward: 1500, cargo: 'the governor\'s seal' },
  { name: 'Ember & Ash',        from: 10, to: 6,  rings: 10, weather: 'storm',  par: 240, reward: 1450, cargo: 'fire brigade mail' },
  { name: 'Last Lantern',       from: 11, to: 9,  rings: 12, weather: 'storm',  par: 280, reward: 1800, cargo: 'the festival lantern' },
];

export function bearingBetween(x1, z1, x2, z2) {
  return wrap360((Math.atan2(x2 - x1, z2 - z1) * 180) / Math.PI);
}

export function distanceBetween(x1, z1, x2, z2) {
  return Math.hypot(x2 - x1, z2 - z1);
}

// Lay the lantern rings along a gently weaving path from departure to destination,
// climbing over high ground and swooping low over the sea between islands.
function layRings(route, mode, seed) {
  const rng = mulberry32(seed * 104729 + route.from * 131 + route.to * 17);
  const start = RUNWAYS[route.from];
  const end = RUNWAYS[route.to];
  const count = mode === 'ringrun' ? route.rings + 4 : route.rings;
  const rings = [];
  const weavePhase = rng() * Math.PI * 2;
  const weaveAmp = 420 + rng() * 380;

  for (let i = 0; i < count; i++) {
    const t = (i + 1) / (count + 1);
    let x = lerp(start.cx, end.cx, t);
    let z = lerp(start.cz, end.cz, t);
    // Weave perpendicular to the direct line so the pilot must actually steer.
    const dx = end.cx - start.cx, dz = end.cz - start.cz;
    const len = Math.hypot(dx, dz) || 1;
    const px = -dz / len, pz = dx / len;
    const weave = Math.sin(weavePhase + t * Math.PI * (2.2 + route.rings * 0.12)) * weaveAmp * Math.sin(t * Math.PI);
    x += px * weave; z += pz * weave;
    const ground = Math.max(0, terrainHeight(x, z));
    const cruise = 300 + Math.sin(t * Math.PI) * 260 + (rng() - 0.5) * 90;
    const y = clamp(Math.max(cruise, ground + 170), 150, 1050);
    rings.push({ x, y, z, heading: 0, radius: WORLD.ringRadius, done: false, missed: false, index: i });
  }
  // Each ring faces along the path so threading it means flying the route.
  for (let i = 0; i < rings.length; i++) {
    const prev = i === 0 ? { x: start.cx, z: start.cz } : rings[i - 1];
    const next = i === rings.length - 1 ? { x: end.cx, z: end.cz } : rings[i + 1];
    rings[i].heading = bearingBetween(prev.x, prev.z, next.x, next.z);
  }
  return rings;
}

// Build a complete mission for a route + mode. Free flight has no objectives;
// rescue replaces the last rings with a supply-drop zone over a coastal village.
export function buildMission(routeIndex, mode, seed = 1) {
  const route = ROUTES[routeIndex];
  const fromIsland = ISLANDS[route.from];
  const toIsland = ISLANDS[route.to];
  const startRunway = RUNWAYS[route.from];
  const endRunway = RUNWAYS[route.to];
  const rng = mulberry32(seed * 31 + routeIndex * 7);

  const mission = {
    routeIndex, route, mode, seed,
    fromIsland, toIsland, startRunway, endRunway,
    rings: mode === 'free' ? [] : layRings(route, mode, seed),
    weatherKey: mode === 'rescue' ? 'storm' : mode === 'free' ? 'breeze' : route.weather,
    par: mode === 'ringrun' ? Math.round(route.par * 0.82) : route.par,
    reward: route.reward,
    // Spawn airborne, lined up behind the first ring (or facing the destination).
    spawn: null,
    dropZone: null,
    cratesNeeded: mode === 'rescue' ? 3 : 0,
    cratesDelivered: 0,
    objectiveText: '',
  };

  if (mode === 'rescue') {
    // Drop zone: a village clearing on the destination island's coast.
    const ang = rad(toIsland.runwayHeading + 200 + rng() * 60);
    const zx = toIsland.x + Math.sin(ang) * toIsland.radius * 0.62;
    const zz = toIsland.z + Math.cos(ang) * toIsland.radius * 0.62;
    mission.dropZone = { x: zx, z: zz, y: Math.max(4, terrainHeight(zx, zz)), radius: 190 };
    mission.rings = mission.rings.slice(0, Math.max(4, mission.rings.length - 3));
  }

  const first = mission.rings[0];
  const aimX = first ? first.x : endRunway.cx;
  const aimZ = first ? first.z : endRunway.cz;
  const heading = bearingBetween(startRunway.cx, startRunway.cz, aimX, aimZ);
  const back = 1500;
  mission.spawn = {
    x: startRunway.cx - Math.sin(rad(heading)) * back,
    z: startRunway.cz - Math.cos(rad(heading)) * back,
    y: first ? clamp(first.y + 30, 260, 900) : 420,
    heading,
  };
  mission.objectiveText = objectiveFor(mission, 0);
  return mission;
}

// The big banner line the pilot flies by. Always names the next job and the island.
export function objectiveFor(mission, ringsDone) {
  const dest = mission.toIsland.name.toUpperCase();
  if (mission.mode === 'free') return `FREE FLIGHT · ${mission.fromIsland.name.toUpperCase()} → ANYWHERE`;
  if (ringsDone < mission.rings.length) {
    const verb = mission.mode === 'ringrun' ? 'RING' : 'LANTERN RING';
    return `${verb} ${ringsDone + 1}/${mission.rings.length} → ${dest}`;
  }
  if (mission.mode === 'rescue' && mission.cratesDelivered < mission.cratesNeeded) {
    return `DROP CRATES ${mission.cratesDelivered}/${mission.cratesNeeded} OVER ${dest} [SPACE]`;
  }
  return `LAND AT ${dest} · GEAR DOWN [G]`;
}

// Did the plane just thread this ring? Checks the crossing of the ring's plane
// between the previous and current position, then the radial distance.
export function ringCrossing(ring, prev, now) {
  const h = rad(ring.heading);
  const nx = Math.sin(h), nz = Math.cos(h);
  const dPrev = (prev.x - ring.x) * nx + (prev.z - ring.z) * nz;
  const dNow = (now.x - ring.x) * nx + (now.z - ring.z) * nz;
  if (dPrev === 0 || Math.sign(dPrev) === Math.sign(dNow)) return null;
  const t = Math.abs(dPrev) / (Math.abs(dPrev) + Math.abs(dNow));
  const cx = lerp(prev.x, now.x, t), cy = lerp(prev.y, now.y, t), cz = lerp(prev.z, now.z, t);
  const radial = Math.hypot(cx - ring.x, cy - ring.y, cz - ring.z);
  if (radial <= ring.radius) return { result: 'through', radial, centre: radial <= ring.radius * 0.38 };
  if (radial <= ring.radius * 2.6) return { result: 'missed', radial, centre: false };
  return null;
}

// Score a landing touchdown: alignment, sink rate, speed and gear decide the verdict.
export function judgeLanding(runway, plane) {
  const align = Math.abs(headingDelta(plane.heading, runway.heading));
  const alignBack = Math.abs(headingDelta(plane.heading, runway.heading + 180));
  const bestAlign = Math.min(align, alignBack);
  const sink = -plane.vspeed; // positive = descending, m/s
  if (!plane.gearDown) return { verdict: 'BELLY LANDING!', quality: 0.25, crash: false, reason: 'Gear was up — the mail survived, the paint did not.' };
  if (bestAlign > 38) return { verdict: 'RUNWAY EXCURSION', quality: 0.1, crash: true, reason: `Touched down ${Math.round(bestAlign)}° off the strip heading.` };
  if (sink > 7.5) return { verdict: 'HARD IMPACT', quality: 0.05, crash: true, reason: `Sink rate ${sink.toFixed(1)} m/s broke the gear.` };
  if (plane.speedKt > 105) return { verdict: 'TOO FAST — OVERRAN', quality: 0.2, crash: true, reason: `${Math.round(plane.speedKt)} kt at touchdown left no strip to stop.` };
  if (sink <= 1.6 && bestAlign <= 8 && plane.speedKt <= 78) {
    return { verdict: 'GREASED IT! ★', quality: 1, crash: false, reason: 'A landing the lantern-keepers will talk about.' };
  }
  if (sink <= 3.2 && bestAlign <= 16) {
    return { verdict: 'SMOOTH LANDING', quality: 0.8, crash: false, reason: 'Firm, straight, and right on the centreline.' };
  }
  return { verdict: 'FIRM ARRIVAL', quality: 0.55, crash: false, reason: 'Down safely — the cargo only rattled a little.' };
}
