// world-archipelago.js — the twelve islands of the Skylantern archipelago:
// terrain height field, runways, villages, lighthouse, volcano, rice terraces,
// and the deterministic scenery scatter (trees, houses, clouds) drawn over it.

import { clamp, lerp, mulberry32, rad } from './config.js';

// kind drives both the silhouette and the surface painting in the renderer.
export const ISLANDS = [
  { name: 'Pulau Fajar',    x: -8200, z: -6200, radius: 1500, peak: 210, kind: 'village',   runwayHeading: 60,  seed: 11 },
  { name: 'Pulau Senja',    x: -2600, z: -6800, radius: 1750, peak: 320, kind: 'terraces',  runwayHeading: 95,  seed: 22 },
  { name: 'Pulau Api',      x:  3400, z: -6400, radius: 1900, peak: 680, kind: 'volcano',   runwayHeading: 30,  seed: 33 },
  { name: 'Pulau Mercusuar',x:  9200, z: -5600, radius: 1150, peak: 150, kind: 'lighthouse',runwayHeading: 140, seed: 44 },
  { name: 'Pulau Kelapa',   x: -9400, z: -800,  radius: 1350, peak: 170, kind: 'village',   runwayHeading: 80,  seed: 55 },
  { name: 'Pulau Tengah',   x: -3600, z: -1200, radius: 2100, peak: 390, kind: 'terraces',  runwayHeading: 110, seed: 66 },
  { name: 'Pulau Kabut',    x:  2400, z: -600,  radius: 1600, peak: 460, kind: 'forest',    runwayHeading: 45,  seed: 77 },
  { name: 'Pulau Karang',   x:  8600, z:  200,  radius: 1250, peak: 130, kind: 'village',   runwayHeading: 170, seed: 88 },
  { name: 'Pulau Padi',     x: -7800, z:  5200, radius: 1850, peak: 280, kind: 'terraces',  runwayHeading: 70,  seed: 99 },
  { name: 'Pulau Ombak',    x: -1800, z:  4600, radius: 1400, peak: 190, kind: 'lighthouse',runwayHeading: 125, seed: 111 },
  { name: 'Pulau Bintang',  x:  4200, z:  5400, radius: 2000, peak: 520, kind: 'volcano',   runwayHeading: 15,  seed: 122 },
  { name: 'Pulau Terakhir', x:  9800, z:  6200, radius: 1550, peak: 240, kind: 'village',   runwayHeading: 100, seed: 133 },
];

// Each island's airstrip: a flattened plateau near the coast, aligned to runwayHeading.
export function runwayFor(island) {
  const h = rad(island.runwayHeading);
  const cx = island.x + Math.sin(h + 2.2) * island.radius * 0.5;
  const cz = island.z + Math.cos(h + 2.2) * island.radius * 0.5;
  const length = 720;
  const width = 46;
  const elev = 26;
  const dx = Math.sin(h), dz = Math.cos(h);
  return {
    island, heading: island.runwayHeading, length, width, elev,
    cx, cz, dx, dz,
    x1: cx - dx * length / 2, z1: cz - dz * length / 2,   // threshold (approach end)
    x2: cx + dx * length / 2, z2: cz + dz * length / 2,   // far end
  };
}

export const RUNWAYS = ISLANDS.map(runwayFor);

// Smooth island profile: a raised dome with a beach shelf at sea level.
function islandHeight(island, x, z) {
  const dx = x - island.x, dz = z - island.z;
  const d = Math.hypot(dx, dz) / island.radius;
  if (d >= 1.12) return -14;                       // seabed
  if (d >= 1) return lerp(0, -14, (d - 1) / 0.12); // beach shelf into the sea
  const dome = Math.pow(1 - d * d, 1.25);
  // Gentle angular ridges so coastlines are not perfect circles.
  const ang = Math.atan2(dz, dx);
  const ridge = 1 + 0.16 * Math.sin(ang * 3 + island.seed) + 0.09 * Math.sin(ang * 7 + island.seed * 2);
  return Math.max(0, island.peak * dome * ridge);
}

// Distance from a point to a runway centreline segment, and along-track position.
export function runwayDistance(rwy, x, z) {
  const px = x - rwy.x1, pz = z - rwy.z1;
  const along = px * rwy.dx + pz * rwy.dz;
  const clamped = clamp(along, 0, rwy.length);
  const qx = rwy.x1 + rwy.dx * clamped, qz = rwy.z1 + rwy.dz * clamped;
  return { dist: Math.hypot(x - qx, z - qz), along };
}

// Terrain height anywhere: highest island wins, runway plateaus flatten their strip.
export function terrainHeight(x, z) {
  let h = -14;
  for (const island of ISLANDS) {
    const dx = x - island.x, dz = z - island.z;
    if (Math.abs(dx) > island.radius * 1.2 || Math.abs(dz) > island.radius * 1.2) continue;
    h = Math.max(h, islandHeight(island, x, z));
  }
  for (const rwy of RUNWAYS) {
    const { dist, along } = runwayDistance(rwy, x, z);
    const blend = rwy.width * 2.6;
    if (dist < blend) {
      const t = clamp(1 - dist / blend, 0, 1);
      h = lerp(h, rwy.elev, t * t * (3 - 2 * t));
    }
    // Approach/departure corridor: cap terrain under the glidepath so a
    // well-flown final never spears a hillside the strip was carved from.
    const lateral = Math.abs((x - rwy.x1) * rwy.dz - (z - rwy.z1) * rwy.dx);
    if (lateral < 320 && along > -1800 && along < rwy.length + 1000) {
      const beyond = along < 0 ? -along : Math.max(0, along - rwy.length);
      const cap = rwy.elev + beyond * 0.052 + 5;
      if (h > cap) {
        const t = clamp(1 - lateral / 320, 0, 1);
        h = lerp(h, cap, t * t * (3 - 2 * t));
      }
    }
  }
  return h;
}

export function nearestIsland(x, z) {
  let best = null, bestD = Infinity;
  for (const island of ISLANDS) {
    const d = Math.hypot(x - island.x, z - island.z) - island.radius;
    if (d < bestD) { bestD = d; best = island; }
  }
  return { island: best, shoreDistance: bestD };
}

// Deterministic scenery: palm/forest trees, village houses, the two lighthouses,
// and a deck of golden-hour clouds. Generated once per seed, drawn every frame.
export function generateScenery(seed = 1) {
  const rng = mulberry32(seed * 7919 + 13);
  const trees = [], houses = [], clouds = [], boats = [];

  for (const island of ISLANDS) {
    const treeCount = island.kind === 'forest' ? 260 : 150;
    for (let i = 0; i < treeCount; i++) {
      const ang = rng() * Math.PI * 2;
      const rr = Math.sqrt(rng()) * island.radius * 0.92;
      const x = island.x + Math.cos(ang) * rr;
      const z = island.z + Math.sin(ang) * rr;
      const h = terrainHeight(x, z);
      if (h < 6 || h > island.peak * 0.72) continue;
      const rwy = RUNWAYS[ISLANDS.indexOf(island)];
      if (runwayDistance(rwy, x, z).dist < 90) continue;
      trees.push({ x, z, h, size: 14 + rng() * 16, palm: h < 60 && rng() < 0.6, shade: rng() });
    }
    if (island.kind === 'village' || island.kind === 'terraces') {
      const clusters = island.kind === 'village' ? 3 : 2;
      for (let c = 0; c < clusters; c++) {
        const cAng = rng() * Math.PI * 2;
        const cR = island.radius * (0.55 + rng() * 0.3);
        const cx = island.x + Math.cos(cAng) * cR;
        const cz = island.z + Math.sin(cAng) * cR;
        const n = 7 + Math.floor(rng() * 8);
        for (let i = 0; i < n; i++) {
          const x = cx + (rng() - 0.5) * 320;
          const z = cz + (rng() - 0.5) * 320;
          const h = terrainHeight(x, z);
          if (h < 4 || h > 130) continue;
          houses.push({ x, z, h, size: 16 + rng() * 12, roof: rng(), lit: rng() < 0.75 });
        }
      }
    }
    // A couple of fishing boats anchored off every island.
    for (let i = 0; i < 2; i++) {
      const ang = rng() * Math.PI * 2;
      boats.push({
        x: island.x + Math.cos(ang) * island.radius * 1.25,
        z: island.z + Math.sin(ang) * island.radius * 1.25,
        heading: rng() * 360, phase: rng() * 6.28,
      });
    }
  }

  for (let i = 0; i < 90; i++) {
    clouds.push({
      x: (rng() - 0.5) * 30000, z: (rng() - 0.5) * 24000,
      y: 620 + rng() * 900, size: 260 + rng() * 520, puffs: 4 + Math.floor(rng() * 4),
      seed: rng() * 100,
    });
  }
  return { trees, houses, clouds, boats };
}

// Lighthouse positions sit on the highest coastal point of their islands.
export function lighthouseFor(island) {
  const ang = rad(island.runwayHeading + 150);
  const x = island.x + Math.sin(ang) * island.radius * 0.78;
  const z = island.z + Math.cos(ang) * island.radius * 0.78;
  return { x, z, h: Math.max(10, terrainHeight(x, z)), height: 64 };
}
