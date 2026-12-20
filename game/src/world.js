// Flight model, course generation and terrain for Skyline Courier.
// The world is a flat 2.5D space: x east, z north, alt up. Heading 0 faces
// north (+z) and grows clockwise (east is PI/2), like a compass.
import { COURSE, PLANE, SCORE } from './config.js';
import { makeRng, range } from './random.js';

export const EVENT = { ring: 1, star: 2, hit: 4, miss: 8, land: 16, over: 32, complete: 64, ground: 128 };

/** Smooth rolling terrain with a mountain ridge; flattened near the runways. */
export function terrainHeight(x, z) {
  let h =
    16 * Math.sin(x * 0.0042 + 1.7) * Math.cos(z * 0.0031 - 0.6) +
    24 * Math.sin(x * 0.0016 - 0.4) * Math.sin(z * 0.0021 + 2.0) +
    9 * Math.sin(x * 0.011 + z * 0.007);
  const ridge = Math.sin(x * 0.00085 + 3.1) * Math.cos(z * 0.00105 - 1.2);
  if (ridge > 0.35) h += (ridge - 0.35) * 190;
  h += 26;
  // Flatten around the departure runway (z -760..-430) and the arrival
  // runway, whose z range is stamped onto the world at reset time.
  const flat = (zc, half) => {
    const d = Math.abs(z - zc);
    if (d < half + 260 && Math.abs(x) < 420) {
      const t = Math.max(0, Math.min(1, (d - half) / 260));
      h = h * t + 2 * (1 - t);
    }
  };
  flat(-595, 165);
  if (terrainHeight.arrivalZ !== undefined) flat(terrainHeight.arrivalZ, 190);
  return Math.max(0, h);
}

function buildCourse(rng, level) {
  const rings = [];
  let z = 300;
  let x = 0;
  for (let i = 0; i < COURSE.ringsPerLevel; i += 1) {
    z += range(rng, COURSE.ringSpacing[0], COURSE.ringSpacing[1]);
    x = Math.max(-620, Math.min(620, x + range(rng, -460, 460)));
    rings.push({
      x,
      z,
      alt: range(rng, COURSE.ringAlt[0], COURSE.ringAlt[1]),
      radius: Math.max(20, COURSE.ringRadius - (level - 1) * 3 - i * 0.6),
      done: false,
      hit: false,
    });
  }
  const arrivalZ = z + 1500;
  const mines = [];
  const mineCount = 7 + level * 3;
  for (let i = 0; i < mineCount; i += 1) {
    const ring = rings[Math.floor(rng() * rings.length)];
    mines.push({
      x: ring.x + range(rng, -180, 180),
      z: ring.z + range(rng, -420, 420),
      alt: Math.max(24, Math.min(210, ring.alt + range(rng, -46, 46))),
      spin: rng() * Math.PI * 2,
      alive: true,
    });
  }
  const stars = [];
  for (let i = 0; i < 16; i += 1) {
    const ring = rings[Math.floor(rng() * rings.length)];
    stars.push({
      x: ring.x + range(rng, -90, 90),
      z: ring.z - range(rng, 120, 520),
      alt: Math.max(20, Math.min(200, ring.alt + range(rng, -30, 30))),
      taken: false,
    });
  }
  const trees = [];
  for (let i = 0; i < 260; i += 1) {
    const tx = range(rng, -2400, 2400);
    const tz = range(rng, -900, arrivalZ + 900);
    trees.push({ x: tx, z: tz, s: range(rng, 0.7, 1.5) });
  }
  const clouds = [];
  for (let i = 0; i < 46; i += 1) {
    clouds.push({
      x: range(rng, -2600, 2600),
      z: range(rng, -900, arrivalZ + 1200),
      alt: range(rng, 190, 290),
      s: range(rng, 60, 170),
      drift: range(rng, 1.5, 4),
    });
  }
  return { rings, mines, stars, trees, clouds, arrivalZ };
}

export class World {
  constructor(seed = 1) {
    this.seed = seed;
    this.level = 1;
    this.reset();
  }

  reset(level = this.level) {
    this.level = level;
    const rng = makeRng(this.seed * 7919 + level * 104729);
    this.course = buildCourse(rng, level);
    terrainHeight.arrivalZ = this.course.arrivalZ;
    this.plane = {
      x: 0,
      z: -560,
      alt: PLANE.startAlt,
      heading: 0,
      speed: PLANE.cruiseSpeed,
      bank: 0,
      pitch: 0,
      throttle: 0.55,
    };
    this.ringIndex = 0;
    this.score = 0;
    this.combo = 1;
    this.bestCombo = 1;
    this.hull = COURSE.hull;
    this.timeLeft = COURSE.startTime;
    this.elapsed = 0;
    this.invuln = 0;
    this.finished = false;
    this.landed = false;
    this.message = '';
    this.messageT = 0;
    this.wind = 0;
    this.windT = 0;
    this.rng = rng;
    this.stats = { ringsHit: 0, perfect: 0, stars: 0, misses: 0 };
  }

  get target() {
    return this.ringIndex < this.course.rings.length ? this.course.rings[this.ringIndex] : null;
  }

  say(text) {
    this.message = text;
    this.messageT = 2.4;
  }

  /**
   * Advance the world. input: {bank -1..1, pitch -1..1 (up positive),
   * throttleDelta -1..1, brake bool}. Returns an EVENT bitmask.
   */
  step(dt, input) {
    if (this.finished) return 0;
    let events = 0;
    const p = this.plane;
    this.elapsed += dt;
    this.timeLeft -= dt;
    if (this.invuln > 0) this.invuln -= dt;
    if (this.messageT > 0) this.messageT -= dt;

    // Wind gusts grow with the level; they nudge the heading.
    this.windT -= dt;
    if (this.windT <= 0) {
      this.windT = range(this.rng, 3, 7);
      this.wind = range(this.rng, -1, 1) * 0.05 * this.level;
    }

    p.bank += (input.bank - p.bank) * Math.min(1, dt * 7);
    p.pitch += (input.pitch - p.pitch) * Math.min(1, dt * 6);
    p.heading += (p.bank * PLANE.turnRate * (PLANE.cruiseSpeed / p.speed) + this.wind) * dt;
    p.throttle = Math.max(0, Math.min(1, p.throttle + input.throttleDelta * dt * 0.7));
    const targetSpeed = input.brake
      ? PLANE.minSpeed
      : PLANE.minSpeed + p.throttle * (PLANE.maxSpeed - PLANE.minSpeed);
    p.speed += Math.sign(targetSpeed - p.speed) * Math.min(Math.abs(targetSpeed - p.speed), PLANE.accel * dt);
    p.alt += p.pitch * PLANE.climbRate * dt * (p.speed / PLANE.cruiseSpeed);
    p.alt = Math.max(PLANE.minAlt, Math.min(PLANE.maxAlt, p.alt));

    const prevX = p.x;
    const prevZ = p.z;
    p.x += Math.sin(p.heading) * p.speed * dt;
    p.z += Math.cos(p.heading) * p.speed * dt;
    this.score += p.speed * dt * 0.06;

    // Terrain collision: scrape the ground, lose hull, bounce up.
    const ground = terrainHeight(p.x, p.z);
    if (p.alt < ground + 3) {
      p.alt = ground + 3;
      if (this.invuln <= 0 && p.pitch < 0.1) {
        events |= this.damage('TERRAIN STRIKE');
        events |= EVENT.ground;
      }
      p.pitch = Math.max(p.pitch, 0.35);
    }

    // Ring check: crossing the ring's z-plane near its centre.
    const ring = this.target;
    if (ring) {
      const crossed = (prevZ - ring.z) * (p.z - ring.z) <= 0 && Math.abs(p.z - ring.z) < 40;
      const dx = p.x - ring.x;
      const dy = p.alt - ring.alt;
      const dist = Math.hypot(dx, dy);
      if (crossed && dist <= ring.radius) {
        ring.done = true;
        ring.hit = true;
        this.ringIndex += 1;
        this.stats.ringsHit += 1;
        const perfect = dist <= ring.radius * 0.38;
        if (perfect) this.stats.perfect += 1;
        const gained = (SCORE.ring + (perfect ? SCORE.perfect : 0)) * this.combo;
        this.score += gained;
        this.timeLeft += COURSE.ringTimeBonus;
        this.combo = Math.min(8, this.combo + 1);
        this.bestCombo = Math.max(this.bestCombo, this.combo);
        this.say(perfect ? `PERFECT RING +${gained}` : `RING +${gained}`);
        events |= EVENT.ring;
      } else if (p.z > ring.z + 130 && Math.cos(p.heading) > 0.3) {
        ring.done = true;
        this.ringIndex += 1;
        this.stats.misses += 1;
        this.combo = 1;
        this.say('RING MISSED');
        events |= EVENT.miss;
      }
    }

    // Stars.
    for (const star of this.course.stars) {
      if (star.taken) continue;
      if (Math.abs(star.z - p.z) < 16 && Math.hypot(star.x - p.x, star.alt - p.alt) < 22) {
        star.taken = true;
        this.stats.stars += 1;
        this.score += SCORE.star * this.combo;
        events |= EVENT.star;
      }
    }

    // Mines.
    for (const mine of this.course.mines) {
      if (!mine.alive) continue;
      if (Math.abs(mine.z - p.z) < 15 && Math.hypot(mine.x - p.x, mine.alt - p.alt) < 20) {
        mine.alive = false;
        if (this.invuln <= 0) events |= this.damage('MINE HIT');
      }
    }

    // Landing: all rings done, low and slow over the arrival runway.
    if (!this.target) {
      const az = this.course.arrivalZ;
      const overStrip = Math.abs(p.x) < 46 && p.z > az - 190 && p.z < az + 190;
      if (overStrip && p.alt <= 16 && p.speed <= 108) {
        this.landed = true;
        this.finished = true;
        this.score += SCORE.landing + Math.max(0, Math.floor(this.timeLeft)) * SCORE.timePerSecond;
        this.say('TOUCHDOWN!');
        events |= EVENT.land | EVENT.complete;
      } else if (p.z > az + 2600) {
        this.finished = true;
        events |= EVENT.over;
      }
    }

    if (this.timeLeft <= 0 && !this.finished) {
      this.finished = true;
      this.say('OUT OF TIME');
      events |= EVENT.over;
    }
    if (this.hull <= 0 && !this.finished) {
      this.finished = true;
      events |= EVENT.over;
    }
    void prevX;
    return events;
  }

  damage(why) {
    this.hull -= 1;
    this.combo = 1;
    this.invuln = 2;
    this.say(`${why} — HULL ${Math.max(0, this.hull)}`);
    return EVENT.hit;
  }

  /** Distance and bearing to the current target (ring or runway threshold). */
  targetInfo() {
    const p = this.plane;
    const t = this.target ?? { x: 0, z: this.course.arrivalZ - 190, alt: 10 };
    const dx = t.x - p.x;
    const dz = t.z - p.z;
    const dist = Math.hypot(dx, dz);
    let bearing = Math.atan2(dx, dz) - p.heading;
    while (bearing > Math.PI) bearing -= Math.PI * 2;
    while (bearing < -Math.PI) bearing += Math.PI * 2;
    return { dist, bearing, altDiff: t.alt - p.alt, isRunway: !this.target };
  }
}
