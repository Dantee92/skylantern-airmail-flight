// main.js — SKYLANTERN AIRMAIL game director: state machine (menu → route map →
// flight → debrief), mission logic (rings, rescue crates, landings, score),
// screenshot poses (?shot=cover|storm|map|debrief) and a scripted self-test
// (?test=1) that flies a whole route on autopilot and reports the numbers.

import { AIRCRAFT, clamp, headingDelta, MODES, PALETTE, rad, WEATHER, wrap360 } from './config.js';
import { generateScenery, ISLANDS, terrainHeight } from './world-archipelago.js';
import { bearingBetween, buildMission, distanceBetween, judgeLanding, objectiveFor, ringCrossing, ROUTES } from './missions-routes.js';
import { createPlane, damagePlane, stepPlane } from './flight-physics.js';
import { drawRain, drawWorld } from './render-sky-terrain.js';
import { drawAircraftChase, drawCockpitNose } from './render-aircraft.js';
import {
  drawCockpit, drawCoverTitle, drawDebrief, drawHud, drawMenu,
  drawPause, drawSelect, drawTutorial,
} from './render-cockpit-hud.js';
import { hitButton, InputController, touchButtons } from './input-touch.js';
import { AudioEngine } from './audio-engine.js';
import { ACHIEVEMENTS, loadLog, recordFlight } from './pilot-log.js';
import {
  drawBursts, drawCoachChips, drawCoverStory, drawDebriefLanterns,
  drawGoldenGrade, spawnRingBurst, stepBursts,
} from './story-polish.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 1);

const game = {
  state: 'menu',            // menu | select | tutorial | flying | paused | debrief
  returnTo: 'menu',
  time: 0,
  scenery: generateScenery(seed),
  log: loadLog(),
  input: new InputController(canvas),
  audio: new AudioEngine(),
  selectedRoute: 0,
  selectedMode: 'campaign',
  selectedAircraft: 0,
  hitRegions: [],
  // Flight state, filled by startFlight().
  mission: null, plane: null, weather: WEATHER.calm, view: 'chase',
  score: 0, elapsed: 0, ringsDone: 0, centres: 0, packages: [],
  cratesCarried: 0, dropCooldown: 0, popups: [],
  objectiveText: '', objectiveCue: '', targetBearing: null,
  lowAltitude: false, gearWarning: false, bannerOffset: 0,
  stats: null, debrief: null, shotMode: params.get('shot'),
  menuOrbit: { angle: 0.6 },
};

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.6);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
}
window.addEventListener('resize', resize);
resize();

// --- flight setup ---------------------------------------------------------------

function startFlight(routeIndex = game.selectedRoute, mode = game.selectedMode, aircraftIndex = game.selectedAircraft) {
  const mission = buildMission(routeIndex, mode, seed);
  game.mission = mission;
  game.weather = WEATHER[mission.weatherKey];
  game.plane = createPlane(AIRCRAFT[aircraftIndex], mission.spawn);
  game.view = 'chase';
  game.score = 0;
  game.elapsed = 0;
  game.ringsDone = 0;
  game.centres = 0;
  game.packages = [];
  game.cratesCarried = mission.cratesNeeded ? mission.cratesNeeded + 2 : 0;
  game.dropCooldown = 0;
  game.popups = [];
  game.debrief = null;
  game.stats = {
    maxAltFt: 0, lowPass: false, touchdown: null, ringScore: 0, centreScore: 0,
    crateScore: 0, bestDrop: null, warnedStall: false,
  };
  game.state = 'flying';
  updateObjective();
}

function popup(text, color = PALETTE.ringNext) {
  game.popups.push({ text, color, age: 0, life: 1.9 });
  if (game.popups.length > 3) game.popups.shift();
}

function currentTarget() {
  const m = game.mission;
  if (!m) return null;
  if (game.ringsDone < m.rings.length) {
    const r = m.rings[game.ringsDone];
    return { x: r.x, y: r.y, z: r.z, kind: 'ring' };
  }
  if (m.mode === 'rescue' && m.cratesDelivered < m.cratesNeeded && m.dropZone) {
    return { x: m.dropZone.x, y: m.dropZone.y + 120, z: m.dropZone.z, kind: 'drop' };
  }
  if (m.mode === 'free') return null;
  return { x: m.endRunway.cx, y: m.endRunway.elev, z: m.endRunway.cz, kind: 'runway' };
}

function updateObjective() {
  const m = game.mission;
  if (!m) return;
  game.objectiveText = objectiveFor(m, game.ringsDone);
  const target = currentTarget();
  if (!target) {
    game.objectiveCue = `${m.fromIsland.name} · land anywhere to log the flight`;
    game.targetBearing = null;
    return;
  }
  const dist = distanceBetween(game.plane.x, game.plane.z, target.x, target.z);
  game.targetBearing = bearingBetween(game.plane.x, game.plane.z, target.x, target.z);
  const turn = headingDelta(game.plane.heading, game.targetBearing);
  const turnText = Math.abs(turn) < 6 ? 'straight ahead'
    : turn > 0 ? `turn right ${Math.round(turn)}°` : `turn left ${Math.round(-turn)}°`;
  const distText = dist >= 1000 ? `${(dist / 1000).toFixed(1)} km` : `${Math.round(dist)} m`;
  game.objectiveCue = `${distText} · ${turnText}`;
}

// --- mission events ---------------------------------------------------------------

function onRingResult(result) {
  const ring = game.mission.rings[game.ringsDone];
  if (result.result === 'through') {
    ring.done = true;
    game.ringsDone += 1;
    game.score += 500;
    game.stats.ringScore += 500;
    if (result.centre) {
      game.centres += 1;
      game.score += 250;
      game.stats.centreScore += 250;
      popup('🎯 CENTRE! +750', PALETTE.good);
    } else {
      popup(`◎ RING ${game.ringsDone}/${game.mission.rings.length} +500`);
    }
    spawnRingBurst(game, result.centre);
    game.audio.ringChime(result.centre);
  } else {
    ring.missed = true;
    game.ringsDone += 1;
    popup('RING MISSED', PALETTE.danger);
    game.audio.ringMiss();
  }
  updateObjective();
}

function dropCrate() {
  const m = game.mission;
  if (!m || m.mode !== 'rescue' || game.cratesCarried <= 0 || game.dropCooldown > 0) return;
  if (game.plane.onGround) return;
  game.cratesCarried -= 1;
  game.dropCooldown = 1.2;
  const h = rad(game.plane.heading);
  game.packages.push({
    x: game.plane.x, y: game.plane.y - 4, z: game.plane.z,
    vx: Math.sin(h) * game.plane.speedKt * 0.514,
    vz: Math.cos(h) * game.plane.speedKt * 0.514,
    vy: game.plane.vspeed,
  });
  game.audio.crateDrop();
  popup(`📦 CRATE AWAY · ${game.cratesCarried} LEFT`, PALETTE.hudText);
}

function updatePackages(dt) {
  const m = game.mission;
  const windTo = rad(game.weather.windFrom + 180);
  const windMs = game.weather.windKt * 0.514;
  for (const pkg of game.packages) {
    pkg.vy = Math.max(pkg.vy - 9.81 * dt, -6.5); // parachute terminal velocity
    pkg.vx += (Math.sin(windTo) * windMs - pkg.vx) * dt * 0.5;
    pkg.vz += (Math.cos(windTo) * windMs - pkg.vz) * dt * 0.5;
    pkg.x += pkg.vx * dt;
    pkg.y += pkg.vy * dt;
    pkg.z += pkg.vz * dt;
    const ground = Math.max(terrainHeight(pkg.x, pkg.z), 0);
    if (pkg.y <= ground + 1 && !pkg.landed) {
      pkg.landed = true;
      pkg.y = ground + 1;
      if (m.dropZone) {
        const dist = distanceBetween(pkg.x, pkg.z, m.dropZone.x, m.dropZone.z);
        game.stats.bestDrop = game.stats.bestDrop == null ? dist : Math.min(game.stats.bestDrop, dist);
        if (dist <= m.dropZone.radius) {
          m.cratesDelivered += 1;
          const points = Math.round(900 - (dist / m.dropZone.radius) * 550);
          game.score += points;
          game.stats.crateScore += points;
          popup(`✚ CRATE DELIVERED +${points}`, PALETTE.good);
          game.audio.crateScore();
        } else {
          popup(`CRATE ${Math.round(dist)} m FROM ZONE`, PALETTE.warn);
          game.audio.ringMiss();
        }
        updateObjective();
      }
    }
  }
  game.packages = game.packages.filter((p) => !p.landed);
}

function finishFlight(success, verdict, reason, landingQuality = 0) {
  const m = game.mission;
  const plane = game.plane;
  const ringsTotal = m.rings.length;
  const ringsHit = m.rings.filter((r) => r.done).length;
  const landingScore = success ? Math.round(landingQuality * 1000) : 0;
  const timeBonus = success ? Math.max(0, Math.round((m.par - game.elapsed) * 10)) : 0;
  const fuelBonus = success ? Math.round(plane.fuel * 500) : 0;
  const total = game.score + landingScore + timeBonus + fuelBonus;

  let stars = 0;
  if (success && m.mode !== 'free') {
    stars = 1;
    const objectivesClear = m.mode === 'rescue'
      ? m.cratesDelivered >= m.cratesNeeded
      : ringsHit === ringsTotal;
    if (objectivesClear) stars += 1;
    if (game.elapsed <= m.par && landingQuality >= 0.8) stars += 1;
  }

  const summary = {
    mode: m.mode, routeIndex: m.routeIndex, success, score: total, stars,
    ringsDone: ringsHit, ringsTotal, centres: game.centres,
    crates: m.cratesDelivered, bestDrop: game.stats.bestDrop,
    time: game.elapsed, par: m.par, fuelLeft: plane.fuel,
    hullLeft: plane.hull / plane.aircraft.hull, landingQuality,
    maxAltFt: game.stats.maxAltFt, lowPass: game.stats.lowPass,
    distanceKm: plane.distanceFlown / 1000,
    islandLanded: success ? m.toIsland.name : null,
  };
  const newBadges = game.shotMode ? [] : recordFlight(game.log, summary);
  game.debrief = {
    success, verdict, reason, stars, total,
    routeName: m.route.name,
    modeName: MODES.find((x) => x.id === m.mode).name,
    ringsDone: ringsHit, ringsTotal, centres: game.centres,
    crates: m.cratesDelivered,
    ringScore: game.stats.ringScore, centreScore: game.stats.centreScore,
    crateScore: game.stats.crateScore,
    landingScore, timeBonus, fuelBonus, newBadges,
  };
  game.state = 'debrief';
  game.audio.updateFlight(0, 0, false);
  if (success) game.audio.fanfare(); else game.audio.crash();
}

function onTouchdown(kind) {
  const plane = game.plane;
  const m = game.mission;
  const sink = -game.stats.lastVspeed;
  game.stats.lastTouchdown = {
    kind, sink: +sink.toFixed(1), speedKt: Math.round(plane.speedKt),
    x: Math.round(plane.x), z: Math.round(plane.z), y: Math.round(plane.y),
    ground: Math.round(terrainHeight(plane.x, plane.z)),
  };
  if (kind === 'splash') {
    if (plane.speedKt < 48 && sink < 3.5) {
      finishFlight(false, 'DITCHED AT SEA', 'A gentle splashdown — the mail got wet, the pilot got a boat ride.');
    } else {
      finishFlight(false, 'CRASHED INTO THE SEA', `Hit the water at ${Math.round(plane.speedKt)} kt. The lanterns went out.`);
    }
    return;
  }
  if (kind === 'touchdown-runway') {
    // Which runway? The destination completes the mission; others are diversions.
    const nearDest = distanceBetween(plane.x, plane.z, m.endRunway.cx, m.endRunway.cz) < 700;
    const judgement = judgeLanding(m.endRunway, { ...plane, vspeed: game.stats.lastVspeed });
    game.stats.touchdown = { ...judgement, nearDest };
    game.audio.touchdown(judgement.quality);
    if (judgement.crash) {
      finishFlight(false, judgement.verdict, judgement.reason, judgement.quality);
    } else if (nearDest && m.mode !== 'free') {
      const objectivesLeft = game.ringsDone < m.rings.length
        || (m.mode === 'rescue' && m.cratesDelivered < m.cratesNeeded);
      if (objectivesLeft) {
        popup('LANDED EARLY — OBJECTIVES REMAIN', PALETTE.warn);
        game.stats.touchdown = null; // take off again and finish the job
      }
      // Otherwise the finish triggers once the plane rolls to a stop.
    } else if (m.mode === 'free') {
      popup('TOUCHDOWN — ROLL TO A STOP TO LOG IT', PALETTE.good);
    } else {
      popup('DIVERSION STRIP — NOT THE DESTINATION', PALETTE.warn);
      game.stats.touchdown = null;
    }
    return;
  }
  // Rough terrain. A slow drop off a plateau edge is damage, not a crash.
  if ((sink > 5.5 && plane.speedKt > 35) || plane.speedKt > 72 || sink > 10) {
    finishFlight(false, 'CRASHED ON THE HILLSIDE',
      `Terrain impact at ${Math.round(plane.speedKt)} kt, sink ${sink.toFixed(1)} m/s.`);
  } else {
    const wrecked = damagePlane(plane, 28, 'rough ground');
    popup('ROUGH GROUND! HULL -28', PALETTE.danger);
    game.audio.touchdown(0.2);
    if (wrecked) finishFlight(false, 'AIRFRAME WRECKED', 'The rough field finished what the hillside started.');
  }
}

// --- per-frame flight update -------------------------------------------------------

function updateFlying(dt, inputOverride = null) {
  const plane = game.plane;
  const input = inputOverride || game.input.flightInput();
  game.elapsed += dt;
  game.dropCooldown = Math.max(0, game.dropCooldown - dt);
  game.stats.lastVspeed = plane.vspeed;

  // Sub-step the physics so fast flight cannot tunnel through rings or terrain.
  const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
  const sub = dt / steps;
  for (let i = 0; i < steps; i++) {
    const prev = { x: plane.x, y: plane.y, z: plane.z };
    const events = stepPlane(plane, input, sub, {
      windKt: game.weather.windKt, windFrom: game.weather.windFrom,
      turbulence: game.weather.turbulence, time: game.time,
    });
    // Ring threading for the current objective ring.
    if (game.ringsDone < game.mission.rings.length && !plane.onGround) {
      const ring = game.mission.rings[game.ringsDone];
      const result = ringCrossing(ring, prev, plane);
      if (result) onRingResult(result);
      else {
        // Flew well past it without crossing near: count it missed, keep moving.
        const h = rad(ring.heading);
        const past = (plane.x - ring.x) * Math.sin(h) + (plane.z - ring.z) * Math.cos(h);
        if (past > 1400) onRingResult({ result: 'missed' });
      }
    }
    for (const ev of events) {
      if (ev === 'touchdown-runway' || ev === 'touchdown-terrain' || ev === 'splash') onTouchdown(ev);
      else if (ev === 'stall' && !game.stats.warnedStall) {
        game.stats.warnedStall = true;
        game.audio.warning();
      } else if (ev === 'fuel-empty') {
        popup('⛽ FUEL EMPTY — GLIDE!', PALETTE.danger);
        game.audio.warning();
      } else if (ev === 'stopped' && game.state === 'flying') {
        if (game.stats.touchdown && game.stats.touchdown.nearDest) {
          const j = game.stats.touchdown;
          finishFlight(true, j.verdict, j.reason, j.quality);
        } else if (plane.onGround && game.ringsDone >= game.mission.rings.length
          && game.mission.mode !== 'free'
          && distanceBetween(plane.x, plane.z, game.mission.endRunway.cx, game.mission.endRunway.cz) < 950) {
          // Rolled off the strip but stopped at the destination: mail delivered.
          finishFlight(true, 'ROUGH ARRIVAL', 'Off the strip and into the grass — but the mail made it.', 0.3);
        } else if (game.mission.mode === 'free' && plane.onGround) {
          finishFlight(true, 'FREE FLIGHT LOGGED', 'Golden hour well spent over the archipelago.', 0.7);
        }
      }
      if (game.state !== 'flying') return;
    }
  }

  updatePackages(dt);
  for (const pop of game.popups) pop.age += dt;
  game.popups = game.popups.filter((p) => p.age < p.life);
  stepBursts(game, dt);

  // Bookkeeping for badges and warnings.
  const altFt = plane.y * 3.28084;
  game.stats.maxAltFt = Math.max(game.stats.maxAltFt, altFt);
  const ground = terrainHeight(plane.x, plane.z);
  const aglM = plane.y - Math.max(ground, 0);
  if (ground < 0 && aglM * 3.28084 < 60 && plane.speedKt > 55 && !plane.onGround) {
    game.stats.lowPass = true;
  }
  game.lowAltitude = !plane.onGround && aglM < 55 && plane.vspeed < -3.5 && game.ringsDone >= game.mission.rings.length;
  const target = currentTarget();
  game.gearWarning = !!target && target.kind === 'runway' && !plane.gearDown
    && distanceBetween(plane.x, plane.z, target.x, target.z) < 2600 && aglM < 420;
  updateObjective();
  game.audio.updateFlight(plane.throttle, plane.speedKt, true);
}

// --- menu scenic flight --------------------------------------------------------------

function updateMenuScene(dt) {
  const island = ISLANDS[1]; // Pulau Senja terraces at golden hour
  game.menuOrbit.angle += dt * 0.055;
  const a = game.menuOrbit.angle;
  const radius = 2600;
  if (!game.plane || game.state === 'menu') {
    game.mission = null;
    game.weather = WEATHER.calm;
    game.plane = game.plane && game.plane._menu ? game.plane : createPlane(AIRCRAFT[0], { x: 0, y: 420, z: 0, heading: 0 });
    game.plane._menu = true;
  }
  const p = game.plane;
  p.x = island.x + Math.cos(a) * radius;
  p.z = island.z + Math.sin(a) * radius;
  p.y = 430 + Math.sin(game.time * 0.4) * 26;
  p.heading = wrap360((Math.atan2(-Math.sin(a), Math.cos(a)) * 180) / Math.PI + 90);
  p.roll = 14;
  p.pitch = 1.5;
  p.speedKt = 94;
  p.throttle = 0.74;
  p.gearDown = false;
  p.propAngle = (p.propAngle + dt * 38) % (Math.PI * 2);
  p.fuel = 0.86;
}

// --- input actions ---------------------------------------------------------------------

function handleActions() {
  const input = game.input;
  const tap = input.taps[0];
  const hit = tap ? hitButton(game.hitRegions, tap) : null;

  if (game.state === 'menu') {
    if (hit?.id === 'play' || input.wasPressed('enter') || input.wasPressed(' ')) {
      game.audio.init(); game.audio.click();
      game.state = 'select';
    } else if (hit?.id === 'howto' || input.wasPressed('h')) {
      game.returnTo = 'menu';
      game.state = 'tutorial';
    }
  } else if (game.state === 'tutorial') {
    if (hit?.id === 'back' || input.wasPressed('escape') || input.wasPressed('enter')) {
      game.state = game.returnTo;
    }
  } else if (game.state === 'select') {
    if (hit) {
      game.audio.init(); game.audio.click();
      if (hit.id === 'back') game.state = 'menu';
      else if (hit.id === 'fly') startFlight();
      else if (hit.id.startsWith('route:')) game.selectedRoute = Number(hit.id.slice(6));
      else if (hit.id.startsWith('mode:')) game.selectedMode = hit.id.slice(5);
      else if (hit.id.startsWith('aircraft:')) {
        const idx = Number(hit.id.slice(9));
        if (game.log.badges.length >= AIRCRAFT[idx].unlockBadges) game.selectedAircraft = idx;
      }
    } else if (input.wasPressed('enter')) startFlight();
    else if (input.wasPressed('escape')) game.state = 'menu';
  } else if (game.state === 'flying') {
    const plane = game.plane;
    if (input.wasPressed('g')) { plane.gearDown = !plane.gearDown; game.audio.click(); }
    if (input.wasPressed('f')) { plane.flaps = !plane.flaps; game.audio.click(); }
    if (input.wasPressed('c')) { game.view = game.view === 'chase' ? 'cockpit' : 'chase'; game.audio.click(); }
    if (input.wasPressed(' ')) dropCrate();
    if (input.wasPressed('m')) game.audio.setMuted(!game.audio.muted);
    if (input.wasPressed('p') || input.wasPressed('escape')) game.state = 'paused';
    if (tap && input.touchMode) {
      const btn = hitButton(touchButtons(canvas.width, canvas.height), tap);
      if (btn?.id === 'gear') plane.gearDown = !plane.gearDown;
      else if (btn?.id === 'flaps') plane.flaps = !plane.flaps;
      else if (btn?.id === 'drop') dropCrate();
      else if (btn?.id === 'cam') game.view = game.view === 'chase' ? 'cockpit' : 'chase';
    }
  } else if (game.state === 'paused') {
    if (hit?.id === 'resume' || input.wasPressed('p') || input.wasPressed('escape')) game.state = 'flying';
    else if (hit?.id === 'restart') startFlight(game.mission.routeIndex, game.mission.mode);
    else if (hit?.id === 'routes') game.state = 'select';
  } else if (game.state === 'debrief') {
    if (hit?.id === 'again' || input.wasPressed('enter')) {
      startFlight(game.mission.routeIndex, game.mission.mode);
    } else if (hit?.id === 'routes') game.state = 'select';
    else if (hit?.id === 'menu') { game.plane = null; game.state = 'menu'; }
  }
  if (input.taps.length) game.audio.init();
}

// --- rendering ---------------------------------------------------------------------------

function render() {
  const W = canvas.width, H = canvas.height;
  ctx.textBaseline = 'middle';
  if (game.state === 'select') {
    drawSelect(ctx, game, W, H);
    return;
  }
  if (game.state === 'tutorial' && game.returnTo === 'menu') {
    drawWorld(ctx, game, W, H);
    drawAircraftChase(ctx, game.plane, W, H, game.time);
    drawTutorial(ctx, game, W, H);
    return;
  }
  drawWorld(ctx, game, W, H);
  drawGoldenGrade(ctx, W, H, game.shotMode === 'cover' ? 1.25 : 1);
  if (game.view === 'cockpit' && (game.state === 'flying' || game.state === 'paused')) {
    drawCockpitNose(ctx, game.plane, W, H);
    drawRain(ctx, W, H, game.weather, game.time);
    drawCockpit(ctx, game, W, H);
  } else {
    drawRain(ctx, W, H, game.weather, game.time);
    drawAircraftChase(ctx, game.plane, W, H, game.time);
  }
  drawBursts(ctx, game, W, H);
  if (game.state === 'menu') drawMenu(ctx, game, W, H);
  else if (game.state === 'flying' || game.state === 'paused') {
    drawHud(ctx, game, W, H);
    drawCoachChips(ctx, game, W, H);
    if (game.shotMode === 'cover') {
      drawCoverTitle(ctx, W, H);
      drawCoverStory(ctx, W, H);
    }
    if (game.state === 'paused') drawPause(ctx, game, W, H);
  } else if (game.state === 'debrief') {
    drawDebrief(ctx, game, W, H);
    drawDebriefLanterns(ctx, game, W, H);
  }
  else if (game.state === 'tutorial') drawTutorial(ctx, game, W, H);
}

// --- screenshot poses -----------------------------------------------------------------------

function poseShot(kind) {
  game.time = 12.3;
  if (kind === 'cover') {
    // Route 4 "Volcano Valuables": ring 6 ahead, Pulau Api looming beyond it.
    startFlight(3, 'campaign', 0);
    const ring = game.mission.rings[5];
    for (let i = 0; i < 5; i++) game.mission.rings[i].done = true;
    game.ringsDone = 5;
    game.centres = 2;
    const h = rad(ring.heading);
    // Offset left of the ring axis so the lantern ring frames beside the nose,
    // not hidden behind the fuselage and objective banner.
    game.plane.x = ring.x - Math.sin(h) * 430 - Math.cos(h) * 215;
    game.plane.z = ring.z - Math.cos(h) * 430 + Math.sin(h) * 215;
    game.plane.y = ring.y - 30;
    game.plane.heading = ring.heading;
    game.plane.roll = -16;
    game.plane.pitch = 2;
    game.plane.speedKt = 96;
    game.plane.throttle = 0.78;
    game.plane.fuel = 0.82;
    game.score = 2900;
    game.elapsed = 118;
    game.bannerOffset = 92;
    game.hideCompass = true;
    game.hideRingLabels = true;
    updateObjective();
  } else if (kind === 'storm') {
    // Storm rescue from the cockpit: rain, lit gauges, drop zone ahead.
    startFlight(9, 'rescue', 1);
    const m = game.mission;
    m.rings.forEach((r) => { r.done = true; });
    game.ringsDone = m.rings.length;
    m.cratesDelivered = 1;
    game.cratesCarried = 3;
    const zone = m.dropZone;
    const heading = bearingBetween(zone.x - 1500, zone.z - 900, zone.x, zone.z);
    game.plane.x = zone.x - Math.sin(rad(heading)) * 1450;
    game.plane.z = zone.z - Math.cos(rad(heading)) * 1450;
    game.plane.y = zone.y + 360;
    game.plane.heading = heading;
    game.plane.roll = 7;
    game.plane.pitch = -1;
    game.plane.speedKt = 88;
    game.plane.throttle = 0.84;
    game.plane.fuel = 0.46;
    game.plane.hull = Math.round(game.plane.aircraft.hull * 0.78);
    game.view = 'cockpit';
    game.score = 2400;
    game.elapsed = 168;
    game.packages = [{
      x: game.plane.x + Math.sin(rad(heading)) * 300 + Math.cos(rad(heading)) * 85,
      y: game.plane.y - 70,
      z: game.plane.z + Math.cos(rad(heading)) * 300 - Math.sin(rad(heading)) * 85,
      vx: 0, vy: -6, vz: 0,
    }];
    updateObjective();
  } else if (kind === 'map') {
    game.state = 'select';
    game.selectedRoute = 3;
    game.selectedMode = 'campaign';
    game.selectedAircraft = 1;
    // A believable mid-campaign logbook so stars/badges show on the map.
    game.log = {
      badges: ACHIEVEMENTS.slice(0, 8).map((a) => a.id),
      stars: { 0: 3, 1: 3, 2: 2, 4: 2, 6: 1 },
      bestScore: {},
      stats: { flights: 14, landings: 11, rings: 68, centres: 9, crashes: 3, islandsLanded: [], routesDone: [0, 1, 2], totalScore: 24100 },
    };
  } else if (kind === 'debrief') {
    startFlight(0, 'campaign', 0);
    const m = game.mission;
    m.rings.forEach((r) => { r.done = true; });
    game.ringsDone = m.rings.length;
    game.centres = 2;
    game.score = 3500;
    game.elapsed = 132;
    game.plane.x = m.endRunway.cx - m.endRunway.dx * 120;
    game.plane.z = m.endRunway.cz - m.endRunway.dz * 120;
    game.plane.y = m.endRunway.elev + 1.6;
    game.plane.heading = m.endRunway.heading + 16;
    game.plane.pitch = 5;
    game.plane.speedKt = 0;
    game.plane.throttle = 0;
    game.plane.gearDown = true;
    game.plane.fuel = 0.64;
    game.stats.ringScore = 3000;
    game.stats.centreScore = 500;
    finishFlight(true, 'GREASED IT! ★', 'A landing the lantern-keepers will talk about.', 1);
    game.debrief.newBadges = [ACHIEVEMENTS[2], ACHIEVEMENTS[7]];
  }
}

// --- scripted self-test (?test=1) --------------------------------------------------------------

function autopilotInput() {
  const plane = game.plane;
  const m = game.mission;
  if (plane.onGround) {
    const turn = headingDelta(plane.heading, m.endRunway.heading);
    return {
      pitch: 0, roll: 0, rudder: clamp(turn * 0.05, -1, 1),
      throttleDelta: 0, throttleSet: 0, brake: true,
    };
  }
  let target = currentTarget();
  let targetSpeed = 96;
  let targetAlt = target ? target.y : plane.y;
  let desiredHeading = null;
  if (target && target.kind === 'runway') {
    const rwy = m.endRunway;
    const distToThreshold = distanceBetween(plane.x, plane.z, rwy.x1, rwy.z1);
    const approach = { x: rwy.x1 - rwy.dx * 2300, z: rwy.z1 - rwy.dz * 2300 };
    const distToApproach = distanceBetween(plane.x, plane.z, approach.x, approach.z);
    const along = (plane.x - rwy.x1) * rwy.dx + (plane.z - rwy.z1) * rwy.dz;
    const goAround = along > 400 && plane.y > rwy.elev + 45;
    if (goAround) game.stats.finalPhase = false;
    if (distToApproach <= 500) game.stats.finalPhase = true;
    if (!game.stats.finalPhase) {
      target = { ...approach, y: rwy.elev + 205, kind: 'approach' };
      targetAlt = rwy.elev + 205;
      targetSpeed = 86;
    } else {
      // Final: track the extended centreline down the glide to the aiming point.
      const rx = Math.cos(rad(rwy.heading)), rz = -Math.sin(rad(rwy.heading));
      const crossTrack = (plane.x - rwy.x1) * rx + (plane.z - rwy.z1) * rz;
      desiredHeading = rwy.heading - clamp(crossTrack * 0.07, -35, 35);
      targetAlt = rwy.elev + Math.max(0, -along - 60) * 0.088 - 1;
      if (Math.abs(crossTrack) > 200) {
        targetAlt = Math.max(targetAlt, terrainHeight(plane.x, plane.z) + 75);
      }
      targetSpeed = distToThreshold > 1100 ? 76 : 60;
      plane.gearDown = true;
      plane.flaps = true;
      target = { x: rwy.cx, y: targetAlt, z: rwy.cz, kind: 'final' };
    }
  }
  // Terrain avoidance outside the final approach.
  if (!target || target.kind !== 'final') {
    const aheadX = plane.x + Math.sin(rad(plane.heading)) * 700;
    const aheadZ = plane.z + Math.cos(rad(plane.heading)) * 700;
    targetAlt = Math.max(targetAlt, terrainHeight(aheadX, aheadZ) + 110);
  }
  const bearing = desiredHeading ?? bearingBetween(plane.x, plane.z, target.x, target.z);
  const turn = headingDelta(plane.heading, bearing);
  const roll = clamp(turn * 0.05, -1, 1);
  let desiredVspeed = clamp((targetAlt - plane.y) * (target && target.kind === 'final' ? 0.13 : 0.09),
    target && target.kind === 'final' ? -7 : -4.2, 4.5);
  const agl = plane.y - Math.max(terrainHeight(plane.x, plane.z), 0);
  if (target && target.kind === 'final' && agl < 7) desiredVspeed = Math.max(desiredVspeed, -1.8); // flare
  const pitch = clamp((desiredVspeed - plane.vspeed) * 0.3, -1, 1);
  const throttleSet = clamp(0.58 + (targetSpeed - plane.speedKt) * 0.022, 0.05, 1);
  return { pitch, roll, rudder: clamp(turn * 0.01, -0.4, 0.4), throttleDelta: 0, throttleSet, brake: false };
}

function runSelfTest() {
  const results = {
    viewport: {
      inner: [window.innerWidth, window.innerHeight],
      canvas: [canvas.width, canvas.height],
      rect: [Math.round(canvas.getBoundingClientRect().width), Math.round(canvas.getBoundingClientRect().height)],
    },
  };
  startFlight(0, 'campaign', 0);
  let steps = 0;
  while (game.state === 'flying' && steps < 60 * 300) {
    game.time += 1 / 60;
    updateFlying(1 / 60, autopilotInput());
    steps += 1;
  }
  results.route0 = {
    state: game.state,
    ringsHit: game.mission.rings.filter((r) => r.done).length,
    ringsMissed: game.mission.rings.filter((r) => r.missed).length,
    ringsTotal: game.mission.rings.length,
    centres: game.centres,
    verdict: game.debrief?.verdict || null,
    success: game.debrief?.success ?? null,
    stars: game.debrief?.stars ?? null,
    score: game.debrief?.total ?? game.score,
    seconds: Math.round(game.elapsed),
    fuelLeft: Math.round(game.plane.fuel * 100),
    hull: Math.round(game.plane.hull),
    debug: {
      x: Math.round(game.plane.x), z: Math.round(game.plane.z), y: Math.round(game.plane.y),
      heading: Math.round(game.plane.heading), speedKt: Math.round(game.plane.speedKt),
      rwyCx: Math.round(game.mission.endRunway.cx), rwyCz: Math.round(game.mission.endRunway.cz),
      rwyHeading: game.mission.endRunway.heading,
      lastTouchdown: game.stats.lastTouchdown || null,
      onGround: game.plane.onGround, vspeed: +game.plane.vspeed.toFixed(2),
      touchdownNearDest: game.stats.touchdown ? game.stats.touchdown.nearDest : null,
    },
  };
  // Camera + pause toggles.
  startFlight(4, 'ringrun', 0);
  game.view = 'cockpit';
  results.cockpitView = game.view;
  game.state = 'paused';
  results.pausedState = game.state;
  game.state = 'flying';
  // Crash test: dive into the sea.
  game.plane.x = 0; game.plane.z = -3500; game.plane.y = 120;
  game.plane.pitch = -24; game.plane.speedKt = 110; game.plane.throttle = 1;
  steps = 0;
  while (game.state === 'flying' && steps < 60 * 30) {
    game.time += 1 / 60;
    updateFlying(1 / 60, { pitch: -1, roll: 0, rudder: 0, throttleDelta: 0, throttleSet: 1, brake: false });
    steps += 1;
  }
  results.crashTest = { state: game.state, verdict: game.debrief?.verdict || null, success: game.debrief?.success ?? null };
  // Rescue drop test: teleport over the zone, drop, let the crate land.
  startFlight(9, 'rescue', 1);
  game.mission.rings.forEach((r) => { r.done = true; });
  game.ringsDone = game.mission.rings.length;
  const zone = game.mission.dropZone;
  game.plane.x = zone.x - 190; game.plane.z = zone.z - 320; game.plane.y = zone.y + 110;
  game.plane.heading = 90; game.plane.speedKt = 70;
  dropCrate();
  const packagesAfterDrop = game.packages.length;
  steps = 0;
  while (steps < 60 * 60 && game.packages.length) {
    game.time += 1 / 60;
    updatePackages(1 / 60);
    steps += 1;
  }
  results.rescueDrop = {
    packagesAfterDrop,
    cratesDelivered: game.mission.cratesDelivered,
    bestDropM: game.stats.bestDrop == null ? null : Math.round(game.stats.bestDrop),
    seconds: Math.round(steps / 60),
    debugPkg: game.packages[0]
      ? { y: Math.round(game.packages[0].y), vy: +game.packages[0].vy.toFixed(2), zoneY: Math.round(zone.y) }
      : null,
  };
  const el = document.getElementById('test-results');
  el.textContent = JSON.stringify(results);
  document.title = `TEST ${JSON.stringify(results)}`;
  window.__testResults = results;
}

// --- boot + main loop ----------------------------------------------------------------------------

if (game.shotMode) {
  poseShot(game.shotMode);
  render();
  // Keep redrawing the identical posed frame so headless screenshots are stable.
  const loop = () => { render(); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
} else if (params.get('test') === '1') {
  runSelfTest();
  render();
} else {
  updateMenuScene(0);
  let last = performance.now();
  const loop = (now) => {
    const dt = clamp((now - last) / 1000, 0, 0.05);
    last = now;
    game.time += dt;
    handleActions();
    if (game.state === 'menu' || (game.state === 'tutorial' && game.returnTo === 'menu')) {
      updateMenuScene(dt);
    } else if (game.state === 'flying') {
      updateFlying(dt);
    } else {
      game.audio.updateFlight(0, 0, false);
    }
    render();
    game.input.endFrame();
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

// Debug/testing surface: lets a headless harness fly the game deterministically.
window.__game = {
  game, startFlight, updateFlying, dropCrate, autopilotInput,
  get state() { return game.state; },
  get plane() { return game.plane; },
  get mission() { return game.mission; },
};
