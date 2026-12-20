// Screenshot scenes behind ?shot=start|play|approach|end. Each scene flies
// the real world forward with a simple autopilot (PD steering toward the
// next ring, mine and terrain avoidance, a landing flare), so every frame
// is genuine gameplay and the same seed always gives the same frame.
import { STEP } from './config.js';
import { EVENT, terrainHeight } from './world.js';
import { SCREEN } from './render.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Autopilot input for the current world state. */
export function autopilot(world) {
  const p = world.plane;
  const info = world.targetInfo();
  let bank = clamp(info.bearing * 1.5, -1, 1);
  let pitch = clamp(info.altDiff * 0.028, -1, 1);
  let brake = false;
  let throttleDelta = 0;

  // Terrain avoidance.
  const clearance = p.alt - terrainHeight(p.x, p.z);
  if (clearance < 30) pitch = Math.max(pitch, 0.75);

  // Mine avoidance: sidestep in altitude when one is close ahead.
  const fx = Math.sin(p.heading);
  const fz = Math.cos(p.heading);
  for (const mine of world.course.mines) {
    if (!mine.alive) continue;
    const rx = mine.x - p.x;
    const rz = mine.z - p.z;
    const ahead = rx * fx + rz * fz;
    const side = rx * Math.cos(p.heading) - rz * Math.sin(p.heading);
    if (ahead > 0 && ahead < 190 && Math.abs(side) < 46 && Math.abs(mine.alt - p.alt) < 34) {
      pitch = clamp(pitch + (p.alt <= mine.alt ? -0.85 : 0.85), -1, 1);
      bank = clamp(bank + (side > 0 ? -0.4 : 0.4), -1, 1);
    }
  }

  if (info.isRunway) {
    // Landing flare: descend onto the strip, slow down late.
    const az = world.course.arrivalZ;
    const distToStrip = az - 190 - p.z;
    const altTarget = distToStrip > 700 ? 64 : distToStrip > 320 ? 32 : 9;
    pitch = clamp((altTarget - p.alt) * 0.05, -1, 1);
    if (clearance < 18 && distToStrip > 60) pitch = Math.max(pitch, 0.4);
    bank = clamp(info.bearing * 1.8 + clamp(-p.x * 0.004, -0.4, 0.4), -1, 1);
    brake = distToStrip < 650;
    throttleDelta = p.speed > 96 ? -1 : 0;
  } else if (info.dist < 300) {
    // Final ring approach: centre up precisely.
    pitch = clamp(info.altDiff * 0.05, -1, 1);
    bank = clamp(info.bearing * 2.0, -1, 1);
  }
  return { bank, pitch, throttleDelta, brake };
}

function fly(world, seconds, stopWhen) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    const events = world.step(STEP, autopilot(world));
    if (events & (EVENT.over | EVENT.complete)) break;
    if (stopWhen && stopWhen(world)) break;
  }
}

/** Stage a named scene; returns the screen to draw. */
export function stageShot(name, world) {
  if (name === 'play') {
    world.reset(1);
    fly(world, 60, (w) => w.ringIndex >= 2 && w.targetInfo().dist < 430 && w.targetInfo().dist > 190);
    return SCREEN.play;
  }
  if (name === 'approach') {
    world.reset(2); // sunset palette
    fly(world, 150, (w) => !w.target && w.targetInfo().dist < 380 && w.plane.alt < 42);
    return world.finished ? SCREEN.complete : SCREEN.play;
  }
  if (name === 'end') {
    world.reset(1);
    fly(world, 240, null);
    return world.landed ? SCREEN.complete : SCREEN.over;
  }
  // start: title over the climb toward the first ring.
  world.reset(1);
  fly(world, 25, (w) => w.targetInfo().dist < 780);
  return SCREEN.title;
}
