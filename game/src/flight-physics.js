// flight-physics.js — the mail plane itself: throttle, pitch, banked turns,
// stalls, wind drift, fuel burn, ground roll and damage. Arcade-honest physics:
// every control does what a pilot expects, and mistakes have readable causes.

import { clamp, KT_TO_MS, lerp, MS_TO_KT, rad, wrap360, WORLD } from './config.js';
import { terrainHeight, runwayDistance, RUNWAYS } from './world-archipelago.js';

export function createPlane(aircraft, spawn) {
  return {
    aircraft,
    x: spawn.x, y: spawn.y, z: spawn.z,
    heading: spawn.heading,       // degrees, 0 = north
    pitch: 0,                      // degrees, + = nose up
    roll: 0,                       // degrees, + = banked right
    speedKt: aircraft.cruiseKt * 0.92,
    vspeed: 0,                     // m/s, + = climbing
    throttle: 0.72,                // 0..1
    fuel: 1,                       // 0..1 of tank
    hull: aircraft.hull,
    gearDown: false,
    flaps: false,
    onGround: false,
    stalled: false,
    propAngle: 0,
    distanceFlown: 0,
    prevX: spawn.x, prevY: spawn.y, prevZ: spawn.z,
  };
}

// input: { pitch -1..1 (+ = pull up), roll -1..1 (+ = bank right), rudder -1..1,
//          throttleDelta per second, throttleSet (optional 0..1), brake bool }
// env:   { windKt, windFrom, turbulence, time }
// Returns a list of event strings ('stall', 'touchdown', 'crash-water', ...).
export function stepPlane(plane, input, dt, env) {
  const events = [];
  const ac = plane.aircraft;
  plane.prevX = plane.x; plane.prevY = plane.y; plane.prevZ = plane.z;

  // --- throttle & fuel -------------------------------------------------------
  if (input.throttleSet != null) plane.throttle = clamp(input.throttleSet, 0, 1);
  else plane.throttle = clamp(plane.throttle + (input.throttleDelta || 0) * dt, 0, 1);
  const burn = (0.25 + plane.throttle * 1.15) / (ac.fuelMinutes * 60);
  plane.fuel = clamp(plane.fuel - burn * dt, 0, 1);
  const enginePower = plane.fuel > 0 ? plane.throttle : 0;
  if (plane.fuel <= 0 && !plane._fuelWarned) { plane._fuelWarned = true; events.push('fuel-empty'); }

  // --- attitude --------------------------------------------------------------
  const authority = clamp(plane.speedKt / ac.cruiseKt, 0.35, 1.15) * ac.agility;
  const targetRoll = clamp(input.roll, -1, 1) * 58;
  plane.roll = lerp(plane.roll, targetRoll, clamp(dt * 3.2, 0, 1));
  const pitchRate = clamp(input.pitch, -1, 1) * 26 * authority;
  plane.pitch = clamp(plane.pitch + pitchRate * dt, -38, 32);
  if (Math.abs(input.pitch) < 0.05) plane.pitch = lerp(plane.pitch, 0, dt * 0.55); // gentle self-level

  // Banked turn + rudder yaw. Coordinated turns are the core skill of the game.
  const turnRate = Math.tan(rad(clamp(plane.roll, -60, 60))) * 11.5 * ac.turnRate
    + clamp(input.rudder, -1, 1) * 7;
  if (!plane.onGround) plane.heading = wrap360(plane.heading + turnRate * dt);
  else plane.heading = wrap360(plane.heading + clamp(input.rudder, -1, 1) * 22 * dt * clamp(plane.speedKt / 30, 0, 1));

  // --- speed: thrust vs drag vs gravity along the flight path ----------------
  const flapDrag = plane.flaps ? 9 : 0;
  const gearDrag = plane.gearDown ? 5 : 0;
  const targetSpeed = lerp(28, ac.maxSpeedKt, Math.pow(enginePower, 0.8)) - flapDrag - gearDrag;
  const gravityKt = -Math.sin(rad(plane.pitch)) * 34; // diving gains, climbing bleeds
  const accel = (targetSpeed + gravityKt - plane.speedKt) * 0.32;
  plane.speedKt = clamp(plane.speedKt + accel * dt, 0, ac.maxSpeedKt * 1.22);
  if (input.brake && plane.onGround) plane.speedKt = Math.max(0, plane.speedKt - 26 * dt);
  if (input.brake && !plane.onGround) plane.speedKt = Math.max(30, plane.speedKt - 9 * dt);

  // --- lift, stall, vertical speed -------------------------------------------
  const stallSpeed = ac.stallKt * (plane.flaps ? 0.82 : 1);
  const wasStalled = plane.stalled;
  plane.stalled = !plane.onGround && plane.speedKt < stallSpeed;
  if (plane.stalled && !wasStalled) events.push('stall');
  const liftFactor = clamp(plane.speedKt / (stallSpeed * 1.35), 0, 1);
  let climb = Math.sin(rad(plane.pitch)) * plane.speedKt * KT_TO_MS * liftFactor;
  climb = clamp(climb, -34, ac.climbMs * 1.9);
  if (plane.stalled) climb = Math.min(climb, -6.5 - (stallSpeed - plane.speedKt) * 0.35);
  if (enginePower < 0.08 && !plane.onGround) climb -= 1.6; // power-off glide sink
  // Ground effect cushion in the last metres over a strip.
  const groundHere = terrainHeight(plane.x, plane.z);
  const agl = plane.y - Math.max(groundHere, 0);
  if (agl < 14 && plane.gearDown && plane.speedKt > stallSpeed * 0.8) climb += (14 - agl) * 0.06;
  plane.vspeed = lerp(plane.vspeed, climb, clamp(dt * 2.6, 0, 1));
  // In the last metres the ground cushion caps sink: rolling off a plateau
  // edge at taxi speed is a drop, not a stall plummet.
  if (agl < 8 && plane.vspeed < -3.5) plane.vspeed = -3.5;

  // --- move through the air, plus wind drift ---------------------------------
  const speedMs = plane.speedKt * KT_TO_MS;
  const h = rad(plane.heading);
  let vx = Math.sin(h) * speedMs;
  let vz = Math.cos(h) * speedMs;
  const windMs = env.windKt * KT_TO_MS;
  const windTo = rad(env.windFrom + 180);
  vx += Math.sin(windTo) * windMs;
  vz += Math.cos(windTo) * windMs;
  // Storm turbulence: deterministic wobble so replays and screenshots agree.
  if (env.turbulence > 0 && !plane.onGround) {
    const t = env.time;
    plane.roll += Math.sin(t * 2.7 + plane.x * 0.001) * env.turbulence * 14 * dt * 3;
    plane.pitch += Math.sin(t * 3.9 + plane.z * 0.001) * env.turbulence * 7 * dt * 3;
    plane.vspeed += Math.sin(t * 4.6) * env.turbulence * 3.2 * dt * 3;
  }
  plane.x += vx * dt;
  plane.z += vz * dt;
  plane.y += plane.vspeed * dt;
  plane.y = Math.min(plane.y, WORLD.ceiling);
  plane.distanceFlown += speedMs * dt;
  plane.propAngle = (plane.propAngle + dt * (4 + enginePower * 46)) % (Math.PI * 2);

  // --- ground contact ----------------------------------------------------------
  const ground = terrainHeight(plane.x, plane.z);
  const surface = Math.max(ground, 0);
  // A slow plane a few metres over the strip settles onto it instead of
  // hovering forever in its own ground-effect cushion.
  const settling = plane.onGround && plane.speedKt < 3 && plane.y <= surface + 6;
  if (plane.y <= surface + 1.6 || settling) {
    const overWater = ground < 0;
    const onRunway = RUNWAYS.some((rwy) => {
      const d = runwayDistance(rwy, plane.x, plane.z);
      return d.dist < rwy.width * 0.62 && d.along > -40 && d.along < rwy.length + 40;
    });
    if (!plane.onGround) {
      events.push(overWater ? 'splash' : onRunway ? 'touchdown-runway' : 'touchdown-terrain');
    }
    plane.y = surface + 1.6;
    if (plane.vspeed < 0) plane.vspeed = 0;
    plane.onGround = true;
    plane.pitch = lerp(plane.pitch, 0, dt * 4);
    plane.roll = lerp(plane.roll, 0, dt * 4);
    // Rolling resistance; rough ground and water slow you brutally.
    const friction = overWater ? 30 : onRunway ? 3.5 : 13;
    plane.speedKt = Math.max(0, plane.speedKt - friction * dt);
    if (plane.speedKt < 2) events.push('stopped');
  } else if (plane.y > surface + 4) {
    plane.onGround = false;
  }

  return events;
}

// Apply hull damage with a readable cause; returns true if the plane is wrecked.
export function damagePlane(plane, amount, cause) {
  plane.hull = clamp(plane.hull - amount, 0, plane.aircraft.hull);
  plane.lastDamageCause = cause;
  return plane.hull <= 0;
}

export function altitudeFt(plane) {
  return Math.max(0, plane.y * 3.28084);
}

export function aglFt(plane) {
  return Math.max(0, (plane.y - Math.max(terrainHeight(plane.x, plane.z), 0)) * 3.28084);
}

export { MS_TO_KT };
