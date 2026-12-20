// pilot-log.js — the pilot's logbook: 24 achievement badges, per-route stars,
// best scores and lifetime totals, persisted in localStorage between visits.

const STORAGE_KEY = 'skylantern-airmail-log-v1';

// Each badge: id, display name, how to earn it, and the stat check that unlocks it.
// Checks receive the lifetime stats object plus the just-finished flight summary.
export const ACHIEVEMENTS = [
  { id: 'first-flight',  icon: '✉', name: 'First Letters',     desc: 'Finish any flight',                 check: (s) => s.flights >= 1 },
  { id: 'first-landing', icon: '🛬', name: 'Down Safely',      desc: 'Land on a runway',                  check: (s) => s.landings >= 1 },
  { id: 'greased',       icon: '★', name: 'Greased It',        desc: 'Earn a perfect-landing verdict',    check: (s, f) => f && f.landingQuality >= 1 },
  { id: 'ring-10',       icon: '◎', name: 'Lantern Threader',  desc: 'Thread 10 lantern rings total',     check: (s) => s.rings >= 10 },
  { id: 'ring-50',       icon: '✦', name: 'Lantern Master',    desc: 'Thread 50 lantern rings total',     check: (s) => s.rings >= 50 },
  { id: 'centre-5',      icon: '🎯', name: 'Dead Centre',      desc: 'Hit 5 ring centres total',          check: (s) => s.centres >= 5 },
  { id: 'perfect-route', icon: '💯', name: 'Not One Missed',   desc: 'Finish a route with every ring',    check: (s, f) => f && f.ringsTotal > 0 && f.ringsDone === f.ringsTotal },
  { id: 'three-stars',   icon: '★★★', name: 'Three-Star Post', desc: 'Earn 3 stars on any route',         check: (s, f) => f && f.stars >= 3 },
  { id: 'storm-rider',   icon: '⛈', name: 'Storm Rider',       desc: 'Complete a storm rescue',           check: (s, f) => f && f.mode === 'rescue' && f.success },
  { id: 'crate-ace',     icon: '✚', name: 'Crate Ace',         desc: 'Land 3 crates in one rescue',       check: (s, f) => f && f.crates >= 3 },
  { id: 'bullseye',      icon: '🧲', name: 'Bullseye Drop',    desc: 'Drop a crate within 40 m',          check: (s, f) => f && f.bestDrop != null && f.bestDrop <= 40 },
  { id: 'speed-demon',   icon: '⚡', name: 'Speed Demon',      desc: 'Beat par time on a Ring Run',       check: (s, f) => f && f.mode === 'ringrun' && f.success && f.time <= f.par },
  { id: 'fuel-miser',    icon: '⛽', name: 'Fuel Miser',       desc: 'Land with 60% fuel remaining',       check: (s, f) => f && f.success && f.fuelLeft >= 0.6 },
  { id: 'on-fumes',      icon: '🪫', name: 'On Fumes',         desc: 'Land with under 8% fuel',           check: (s, f) => f && f.success && f.fuelLeft < 0.08 },
  { id: 'high-flyer',    icon: '🏔', name: 'High Flyer',       desc: 'Climb above 6,000 ft',              check: (s, f) => f && f.maxAltFt >= 6000 },
  { id: 'low-pass',      icon: '🌊', name: 'Wave Topper',      desc: 'Fly below 60 ft over the sea',      check: (s, f) => f && f.lowPass },
  { id: 'long-haul',     icon: '🧭', name: 'Long Haul',        desc: 'Fly 25 km in one flight',           check: (s, f) => f && f.distanceKm >= 25 },
  { id: 'night-owl',     icon: '🦉', name: 'Dusk Patrol',      desc: 'Finish 5 flights',                  check: (s) => s.flights >= 5 },
  { id: 'veteran',       icon: '🎖', name: 'Archipelago Veteran', desc: 'Finish 15 flights',               check: (s) => s.flights >= 15 },
  { id: 'island-hopper', icon: '🏝', name: 'Island Hopper',    desc: 'Land on 6 different islands',       check: (s) => s.islandsLanded.length >= 6 },
  { id: 'every-island',  icon: '🗺', name: 'Every Shore',      desc: 'Land on all 12 islands',            check: (s) => s.islandsLanded.length >= 12 },
  { id: 'campaign-6',    icon: '📬', name: 'Half the Post',    desc: 'Complete 6 campaign routes',        check: (s) => s.routesDone.length >= 6 },
  { id: 'campaign-12',   icon: '👑', name: 'Postmaster General', desc: 'Complete all 12 campaign routes', check: (s) => s.routesDone.length >= 12 },
  { id: 'untouched',     icon: '🛡', name: 'Untouched',        desc: 'Finish with a pristine hull',       check: (s, f) => f && f.success && f.hullLeft >= 0.99 },
];

export function freshLog() {
  return {
    badges: [],                 // unlocked achievement ids
    stars: {},                  // routeIndex -> best stars (0..3)
    bestScore: {},              // routeIndex+mode -> best score
    stats: {
      flights: 0, landings: 0, rings: 0, centres: 0, crashes: 0,
      islandsLanded: [], routesDone: [], totalScore: 0,
    },
  };
}

export function loadLog() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return freshLog();
    const parsed = JSON.parse(raw);
    const log = freshLog();
    return {
      badges: Array.isArray(parsed.badges) ? parsed.badges : log.badges,
      stars: parsed.stars || log.stars,
      bestScore: parsed.bestScore || log.bestScore,
      stats: { ...log.stats, ...(parsed.stats || {}) },
    };
  } catch {
    return freshLog();
  }
}

export function saveLog(log) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(log));
  } catch {
    // Private-mode storage failure: the flight still counts, it just is not kept.
  }
}

// Record a finished flight, unlock any newly earned badges, and persist.
// summary: { mode, routeIndex, success, score, stars, ringsDone, ringsTotal,
//   centres, crates, bestDrop, time, par, fuelLeft, hullLeft, landingQuality,
//   maxAltFt, lowPass, distanceKm, islandLanded }
export function recordFlight(log, summary) {
  const s = log.stats;
  s.flights += 1;
  s.rings += summary.ringsDone || 0;
  s.centres += summary.centres || 0;
  s.totalScore += summary.score || 0;
  if (summary.success) {
    s.landings += 1;
    if (summary.islandLanded && !s.islandsLanded.includes(summary.islandLanded)) {
      s.islandsLanded.push(summary.islandLanded);
    }
    if (summary.mode === 'campaign' && !s.routesDone.includes(summary.routeIndex)) {
      s.routesDone.push(summary.routeIndex);
    }
  } else {
    s.crashes += 1;
  }
  if (summary.stars > 0) {
    log.stars[summary.routeIndex] = Math.max(log.stars[summary.routeIndex] || 0, summary.stars);
  }
  const key = `${summary.routeIndex}:${summary.mode}`;
  log.bestScore[key] = Math.max(log.bestScore[key] || 0, summary.score || 0);

  const newlyUnlocked = [];
  for (const badge of ACHIEVEMENTS) {
    if (log.badges.includes(badge.id)) continue;
    let earned = false;
    try { earned = !!badge.check(s, summary); } catch { earned = false; }
    if (earned) {
      log.badges.push(badge.id);
      newlyUnlocked.push(badge);
    }
  }
  saveLog(log);
  return newlyUnlocked;
}

export function totalStars(log) {
  return Object.values(log.stars).reduce((a, b) => a + b, 0);
}
