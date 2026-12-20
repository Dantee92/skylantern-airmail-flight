// config.js — SKYLANTERN AIRMAIL: shared constants, math helpers, aircraft and mode tables.
// Everything the other modules need to agree on lives here, so tuning the game
// means editing one file. No DOM, no rendering: pure data and small functions.

export const GAME_TITLE = 'SKYLANTERN AIRMAIL';
export const GAME_SUBTITLE = 'Archipelago Flight';
export const SCALE_LINE = '12 ROUTES · 4 MODES · 3 AIRCRAFT · 24 BADGES';

// World units are metres. Heading 0 = north (+z), 90 = east (+x), altitude is +y.
export const WORLD = {
  width: 26000,          // archipelago extent, east-west
  depth: 20000,          // archipelago extent, north-south
  ceiling: 2600,         // soft altitude ceiling in metres
  ringRadius: 58,        // lantern ring radius in metres
  gravity: 9.81,
};

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const rad = (deg) => (deg * Math.PI) / 180;
export const deg = (r) => (r * 180) / Math.PI;
export const KT_TO_MS = 0.514444;
export const MS_TO_KT = 1.94384;
export const M_TO_FT = 3.28084;

// Wrap an angle in degrees to [0, 360).
export function wrap360(a) {
  a %= 360;
  return a < 0 ? a + 360 : a;
}

// Shortest signed turn from one heading to another, in degrees [-180, 180).
export function headingDelta(from, to) {
  let d = wrap360(to - from);
  return d >= 180 ? d - 360 : d;
}

// Deterministic PRNG (mulberry32) so scenery, weather and screenshot poses
// are identical for a given seed on every machine.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The three mail planes. Later aircraft unlock with pilot-log badges.
export const AIRCRAFT = [
  {
    id: 'kancil', name: 'KANCIL-2', role: 'Island Hopper', unlockBadges: 0,
    maxSpeedKt: 118, cruiseKt: 92, stallKt: 46, climbMs: 6.5, turnRate: 1.0,
    fuelMinutes: 14, hull: 100, agility: 1.0,
    paint: { body: '#f4ead2', wing: '#e4572e', accent: '#17616b', trim: '#f2b134' },
    blurb: 'Trusty high-wing mail plane. Forgiving stalls, short island strips.',
  },
  {
    id: 'elang', name: 'ELANG GT', role: 'Storm Runner', unlockBadges: 6,
    maxSpeedKt: 152, cruiseKt: 124, stallKt: 54, climbMs: 9.0, turnRate: 1.18,
    fuelMinutes: 11, hull: 115, agility: 1.15,
    paint: { body: '#dce9f2', wing: '#20538c', accent: '#c73e54', trim: '#ffd166' },
    blurb: 'Faster twin-boom courier. Built to punch through storm fronts.',
  },
  {
    id: 'garuda', name: 'GARUDA X', role: 'Golden Courier', unlockBadges: 14,
    maxSpeedKt: 186, cruiseKt: 150, stallKt: 60, climbMs: 12.5, turnRate: 1.32,
    fuelMinutes: 9, hull: 130, agility: 1.3,
    paint: { body: '#2b2d42', wing: '#f2b134', accent: '#e4572e', trim: '#f4ead2' },
    blurb: 'The golden-hour legend. Blistering speed, thirsty engine.',
  },
];

// The four ways to fly the archipelago.
export const MODES = [
  {
    id: 'campaign', name: 'CAMPAIGN ROUTES', icon: '✉',
    blurb: 'Deliver the mail island to island: thread every lantern ring, then land.',
  },
  {
    id: 'ringrun', name: 'RING RUN', icon: '◎',
    blurb: 'Timed sprint through the lantern rings. Beat par for three stars.',
  },
  {
    id: 'rescue', name: 'STORM RESCUE', icon: '✚',
    blurb: 'Fly into the storm, drop supply crates on the marked village, get home.',
  },
  {
    id: 'free', name: 'FREE FLIGHT', icon: '☁',
    blurb: 'Golden-hour sightseeing. No timer, no score pressure, just the islands.',
  },
];

// Weather presets a route can ask for; wind is in knots, direction = where it blows FROM.
export const WEATHER = {
  calm:   { name: 'CALM',   windKt: 4,  windFrom: 90,  turbulence: 0.0, rain: 0,   cloud: 0.25, storm: 0 },
  breeze: { name: 'BREEZE', windKt: 11, windFrom: 120, turbulence: 0.25, rain: 0,  cloud: 0.45, storm: 0 },
  gusty:  { name: 'GUSTY',  windKt: 18, windFrom: 150, turbulence: 0.55, rain: 0.15, cloud: 0.65, storm: 0.3 },
  storm:  { name: 'STORM',  windKt: 27, windFrom: 200, turbulence: 1.0, rain: 1,   cloud: 0.95, storm: 1 },
};

// Golden-hour palette shared by sky, sea and UI so the whole game feels like one place.
export const PALETTE = {
  skyTop: '#2e4a7a', skyMid: '#7fb2d9', skyHorizon: '#ffd9a0', sun: '#fff3c4',
  seaDeep: '#14607a', seaShallow: '#2fa3a0', sand: '#f2d492',
  grassLow: '#58a65c', grassHigh: '#2f7d4f', forest: '#1e5c3a', rock: '#7a6a5f',
  terraceA: '#7fbf4d', terraceB: '#e8c95a', volcano: '#5a4a52', lava: '#ff7b33',
  hudPanel: 'rgba(10,24,38,0.78)', hudEdge: 'rgba(255,217,160,0.85)',
  hudText: '#fff7e6', hudDim: '#bcd6e8', amber: '#ffb347', good: '#7be495',
  warn: '#ffd166', danger: '#ff6b5e', ring: '#ffb347', ringNext: '#ffe29a',
};
