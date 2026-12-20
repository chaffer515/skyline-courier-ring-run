// Skyline Courier — shared tuning constants.
export const VIEW = { width: 1280, height: 720, focal: 640 };
export const STEP = 1 / 120; // fixed simulation step (s)

export const PLANE = {
  minSpeed: 48,
  cruiseSpeed: 86,
  maxSpeed: 168,
  accel: 46, // speed units per second toward throttle target
  turnRate: 1.05, // rad/s at full bank, scaled by cruise/speed
  climbRate: 46, // altitude units per second at full pitch
  minAlt: 4,
  maxAlt: 300,
  startAlt: 64,
};

export const COURSE = {
  ringsPerLevel: 10,
  ringSpacing: [760, 1180],
  ringAlt: [42, 168],
  ringRadius: 34,
  startTime: 80,
  ringTimeBonus: 5,
  hull: 3,
};

export const SCORE = { ring: 120, perfect: 80, star: 25, landing: 300, timePerSecond: 4 };

// Display conversions for the instruments.
export const toFeet = (alt) => Math.round(alt * 12);
export const toKnots = (speed) => Math.round(speed * 2.2);
