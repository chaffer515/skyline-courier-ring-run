// Chase-view renderer: pseudo-3D projection over a heightfield, the
// aircraft in frame, lit instruments and the HUD (altitude, speed, heading).
import { VIEW, toFeet, toKnots } from './config.js';
import { terrainHeight } from './world.js';

export const SCREEN = { title: 0, play: 1, pause: 2, over: 3, complete: 4 };

const W = VIEW.width;
const H = VIEW.height;
const F = VIEW.focal;

const PALETTES = [
  { skyTop: '#2e6fd8', skyMid: '#7db8ec', horizon: '#cfe9f7', sun: '#fff3b0', sunY: 0.16, fog: '#bcdcf2', cloud: 'rgba(255,255,255,0.9)' },
  { skyTop: '#3b3f7a', skyMid: '#c65d7b', horizon: '#ffb26b', sun: '#ffd9a0', sunY: 0.34, fog: '#e8a07e', cloud: 'rgba(255,214,190,0.85)' },
  { skyTop: '#101a3d', skyMid: '#274b7a', horizon: '#7d9fc4', sun: '#e8f2ff', sunY: 0.12, fog: '#5d7ea6', cloud: 'rgba(190,210,240,0.7)' },
];

function rgbOf(color) {
  if (color.startsWith('#')) return [parseInt(color.slice(1, 3), 16), parseInt(color.slice(3, 5), 16), parseInt(color.slice(5, 7), 16)];
  return color.match(/\d+/g).slice(0, 3).map(Number);
}

function mix(a, b, t) {
  const pa = rgbOf(a);
  const pb = rgbOf(b);
  const c = pa.map((v, i) => Math.round(v + (pb[i] - v) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

function terrainColor(h, cellParity, fogT, pal, slope = 0) {
  let base;
  if (h > 105) base = '#e8edf2';
  else if (h > 68) base = '#8a7a63';
  else if (h > 40) base = cellParity ? '#74a354' : '#7cab58';
  else base = cellParity ? '#8ab862' : '#93bf68';
  // Slope shading: faces tilted toward the camera read lighter.
  const shaded = slope >= 0 ? mix(base, '#ffffff', Math.min(0.22, slope * 0.012)) : mix(base, '#1d3312', Math.min(0.3, -slope * 0.014));
  return mix(shaded, pal.fog, Math.min(1, fogT));
}

export class Renderer {
  constructor(ctx) {
    this.ctx = ctx;
    this.particles = [];
    this.shake = 0;
    this.time = 0;
  }

  burst(x, y, color, n = 22, speed = 160) {
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
      this.particles.push({
        x, y,
        vx: Math.cos(a) * speed * (0.4 + Math.random() * 0.8),
        vy: Math.sin(a) * speed * (0.4 + Math.random() * 0.8),
        life: 0.9, max: 0.9, color, r: 2 + Math.random() * 3,
      });
    }
  }

  project(cam, x, z, alt) {
    const rx = x - cam.x;
    const rz = z - cam.z;
    const dz = rx * cam.fx + rz * cam.fz;
    if (dz < 6) return null;
    const dx = rx * cam.rx + rz * cam.rz;
    const dy = alt - cam.alt;
    return {
      x: W / 2 + (dx * F) / dz,
      y: cam.cy - (dy * F) / dz,
      dz,
      scale: F / dz,
    };
  }

  draw(world, dt, screen) {
    const ctx = this.ctx;
    this.time += dt;
    const p = world.plane;
    const pal = PALETTES[(world.level - 1) % PALETTES.length];
    const fx = Math.sin(p.heading);
    const fz = Math.cos(p.heading);
    const cam = {
      x: p.x - fx * 30,
      z: p.z - fz * 30,
      alt: p.alt + 8.5,
      fx, fz,
      rx: Math.cos(p.heading),
      rz: -Math.sin(p.heading),
      cy: H * 0.46 - p.pitch * 26,
    };

    ctx.save();
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 2.2);
      ctx.translate((Math.random() - 0.5) * this.shake * 22, (Math.random() - 0.5) * this.shake * 22);
    }

    this.drawSky(pal, p.heading);
    this.drawTerrain(world, cam, pal);
    this.drawRunway(world, cam, -595);
    this.drawRunway(world, cam, world.course.arrivalZ);
    this.drawObjects(world, cam, pal);
    this.drawPlane(world, dt);
    this.drawParticles(dt);
    ctx.restore();

    this.drawHud(world, cam);
    if (screen === SCREEN.title) this.drawTitle(world);
    else if (screen === SCREEN.pause) this.drawCenterPanel('PAUSED', ['P — resume', 'R — restart course']);
    else if (screen === SCREEN.over) this.drawEnd(world, false);
    else if (screen === SCREEN.complete) this.drawEnd(world, true);
  }

  drawSky(pal, heading) {
    const ctx = this.ctx;
    const g = ctx.createLinearGradient(0, 0, 0, H * 0.62);
    g.addColorStop(0, pal.skyTop);
    g.addColorStop(0.55, pal.skyMid);
    g.addColorStop(1, pal.horizon);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // Sun drifts with heading so turns feel real.
    const sunX = W / 2 - Math.sin(heading - 0.6) * W * 0.55;
    const sunY = H * pal.sunY;
    const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 150);
    glow.addColorStop(0, pal.sun);
    glow.addColorStop(0.25, 'rgba(255,240,190,0.55)');
    glow.addColorStop(1, 'rgba(255,240,190,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sunX - 160, sunY - 160, 320, 320);
    ctx.fillStyle = pal.sun;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 26, 0, Math.PI * 2);
    ctx.fill();
  }

  drawTerrain(world, cam, pal) {
    const ctx = this.ctx;
    const rows = [];
    let dz = 2600;
    while (dz > 22) {
      rows.push(dz);
      dz *= 0.86;
    }
    rows.push(22);
    const cols = 30;
    const grid = [];
    for (let r = 0; r < rows.length; r += 1) {
      const d = rows[r];
      const row = [];
      for (let c = 0; c <= cols; c += 1) {
        const dx = -d * 1.3 + (c / cols) * d * 2.6;
        const wx = cam.x + cam.fx * d + cam.rx * dx;
        const wz = cam.z + cam.fz * d + cam.rz * dx;
        const h = terrainHeight(wx, wz);
        row.push({ x: W / 2 + (dx * F) / d, y: cam.cy - ((h - cam.alt) * F) / d, h, wx, wz });
      }
      grid.push(row);
    }
    for (let r = 0; r < grid.length - 1; r += 1) {
      const fogT = Math.pow(rows[r] / 2600, 1.4) * 0.92;
      for (let c = 0; c < cols; c += 1) {
        const a = grid[r][c];
        const b = grid[r][c + 1];
        const d2 = grid[r + 1][c + 1];
        const e = grid[r + 1][c];
        const parity = (Math.floor(a.wx / 190) + Math.floor(a.wz / 190)) & 1;
        ctx.fillStyle = terrainColor((a.h + d2.h) / 2, parity, fogT, pal, e.h - a.h);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.lineTo(d2.x, d2.y);
        ctx.lineTo(e.x, e.y);
        ctx.closePath();
        ctx.fill();
      }
    }
    void world;
  }

  drawRunway(world, cam, zc) {
    const ctx = this.ctx;
    const corners = [
      this.project(cam, -30, zc - 190, 2),
      this.project(cam, 30, zc - 190, 2),
      this.project(cam, 30, zc + 190, 2),
      this.project(cam, -30, zc + 190, 2),
    ];
    if (corners.some((c) => c === null)) return;
    ctx.fillStyle = '#2c3038';
    ctx.beginPath();
    ctx.moveTo(corners[0].x, corners[0].y);
    for (let i = 1; i < 4; i += 1) ctx.lineTo(corners[i].x, corners[i].y);
    ctx.closePath();
    ctx.fill();
    // Threshold stripes + centreline dashes, drawn as ground quads.
    ctx.fillStyle = '#e8ecf2';
    const quad = (x1, z1, x2, z2) => {
      const pts = [
        this.project(cam, x1, z1, 2),
        this.project(cam, x2, z1, 2),
        this.project(cam, x2, z2, 2),
        this.project(cam, x1, z2, 2),
      ];
      if (pts.some((pt) => pt === null)) return;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < 4; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
      ctx.fill();
    };
    for (let i = -2; i <= 2; i += 1) quad(i * 11 - 3, zc - 178, i * 11 + 3, zc - 150);
    for (let z = zc - 120; z < zc + 180; z += 42) quad(-1.6, z, 1.6, z + 20);
    // Edge lights.
    const blink = Math.sin(this.time * 4) > 0;
    for (let z = zc - 190; z <= zc + 190; z += 38) {
      for (const sx of [-33, 33]) {
        const pt = this.project(cam, sx, z, 3);
        if (pt) {
          ctx.fillStyle = blink ? '#ffe98a' : '#c9a83c';
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, Math.max(1.2, pt.scale * 1.6), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    void world;
  }

  drawObjects(world, cam, pal) {
    const ctx = this.ctx;
    const items = [];
    const add = (x, z, alt, kind, ref) => {
      const pr = this.project(cam, x, z, alt);
      if (pr && pr.dz < 3200) items.push({ sx: pr.x, sy: pr.y, dz: pr.dz, scale: pr.scale, kind, ref, wx: x, wz: z, alt });
    };
    for (const c of world.course.clouds) add(c.x + Math.sin(this.time * 0.05 + c.z) * 6, c.z, c.alt, 'cloud', c);
    for (const t of world.course.trees) add(t.x, t.z, terrainHeight(t.x, t.z), 'tree', t);
    for (const s of world.course.stars) if (!s.taken) add(s.x, s.z, s.alt, 'star', s);
    for (const m of world.course.mines) if (m.alive) add(m.x, m.z, m.alt, 'mine', m);
    world.course.rings.forEach((r, i) => add(r.x, r.z, r.alt, 'ring', { ...r, index: i }));
    items.sort((a, b) => b.dz - a.dz);

    for (const it of items) {
      if (it.kind === 'cloud') {
        ctx.fillStyle = pal.cloud;
        const r = it.ref.s * it.scale;
        for (const [ox, oy, rr] of [[0, 0, 1], [-0.7, 0.12, 0.65], [0.7, 0.1, 0.7], [0.2, -0.25, 0.6]]) {
          ctx.beginPath();
          ctx.ellipse(it.sx + ox * r, it.sy + oy * r, r * rr, r * rr * 0.42, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (it.kind === 'tree') {
        if (it.dz > 1500 || it.dz < 70) continue;
        const hgt = 9.5 * it.ref.s * it.scale;
        ctx.fillStyle = '#5a4632';
        ctx.fillRect(it.sx - it.scale, it.sy - hgt * 0.3, Math.max(1, it.scale * 2), hgt * 0.3);
        ctx.fillStyle = '#2f6b34';
        ctx.beginPath();
        ctx.moveTo(it.sx, it.sy - hgt);
        ctx.lineTo(it.sx - hgt * 0.34, it.sy - hgt * 0.22);
        ctx.lineTo(it.sx + hgt * 0.34, it.sy - hgt * 0.22);
        ctx.closePath();
        ctx.fill();
      } else if (it.kind === 'star') {
        const r = Math.max(3, 7 * it.scale);
        ctx.save();
        ctx.translate(it.sx, it.sy);
        ctx.rotate(this.time * 2.4);
        ctx.fillStyle = '#ffd94d';
        ctx.strokeStyle = '#b8860b';
        ctx.beginPath();
        for (let i = 0; i < 10; i += 1) {
          const rr = i % 2 === 0 ? r : r * 0.45;
          const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
          ctx[i === 0 ? 'moveTo' : 'lineTo'](Math.cos(a) * rr, Math.sin(a) * rr);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else if (it.kind === 'mine') {
        const r = Math.max(3, 9 * it.scale);
        ctx.strokeStyle = '#3a3f4a';
        ctx.lineWidth = Math.max(1, it.scale * 1.6);
        for (let i = 0; i < 8; i += 1) {
          const a = it.ref.spin + (i / 8) * Math.PI * 2 + this.time * 0.6;
          ctx.beginPath();
          ctx.moveTo(it.sx, it.sy);
          ctx.lineTo(it.sx + Math.cos(a) * r * 1.5, it.sy + Math.sin(a) * r * 1.5);
          ctx.stroke();
        }
        ctx.fillStyle = '#22262f';
        ctx.beginPath();
        ctx.arc(it.sx, it.sy, r, 0, Math.PI * 2);
        ctx.fill();
        if (Math.sin(this.time * 5 + it.ref.spin) > 0.2) {
          ctx.fillStyle = '#ff4d4d';
          ctx.beginPath();
          ctx.arc(it.sx, it.sy, Math.max(1.5, r * 0.28), 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (it.kind === 'ring') {
        const ring = it.ref;
        const isTarget = ring.index === world.ringIndex;
        const rPx = ring.radius * it.scale;
        if (rPx < 2) continue;
        const dist3d = Math.hypot(it.sx - W / 2, it.sy - cam.cy, F);
        const squash = Math.max(0.16, Math.min(1, F / dist3d + 0.35));
        if (isTarget) {
          // Light beacon from the ground to the target ring.
          const ground = this.project(cam, ring.x, ring.z, terrainHeight(ring.x, ring.z));
          if (ground) {
            const grad = ctx.createLinearGradient(it.sx, it.sy, ground.x, ground.y);
            grad.addColorStop(0, 'rgba(255,217,77,0.35)');
            grad.addColorStop(1, 'rgba(255,217,77,0)');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.moveTo(it.sx - rPx * 0.24, it.sy);
            ctx.lineTo(it.sx + rPx * 0.24, it.sy);
            ctx.lineTo(ground.x + rPx * 0.5, ground.y);
            ctx.lineTo(ground.x - rPx * 0.5, ground.y);
            ctx.closePath();
            ctx.fill();
          }
        }
        const pulse = isTarget ? 1 + Math.sin(this.time * 5) * 0.04 : 1;
        ctx.save();
        ctx.translate(it.sx, it.sy);
        ctx.scale(squash * pulse, pulse);
        ctx.fillStyle = ring.done ? 'rgba(160,170,180,0.10)' : isTarget ? 'rgba(255,217,77,0.13)' : 'rgba(64,224,208,0.10)';
        ctx.beginPath();
        ctx.arc(0, 0, rPx, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = ring.done ? '#9aa5b1' : isTarget ? '#ffd94d' : '#40e0d0';
        ctx.lineWidth = Math.max(2, rPx * 0.09);
        ctx.shadowColor = ctx.strokeStyle;
        ctx.shadowBlur = isTarget ? 18 : 8;
        ctx.beginPath();
        ctx.arc(0, 0, rPx, 0, Math.PI * 2);
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.fillStyle = ctx.strokeStyle;
        for (let i = 0; i < 4; i += 1) {
          const a = (i / 4) * Math.PI * 2 + this.time * (isTarget ? 1.6 : 0.5);
          ctx.beginPath();
          ctx.arc(Math.cos(a) * rPx, Math.sin(a) * rPx, Math.max(1.5, rPx * 0.055), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }
  }

  drawPlane(world, dt) {
    const ctx = this.ctx;
    const p = world.plane;
    const cx = W / 2;
    const cy = H * 0.66 - p.pitch * 22 + Math.sin(this.time * 2.1) * 2.5;
    // Wingtip contrails.
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 3;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(cx + side * 92, cy + 6);
      ctx.quadraticCurveTo(cx + side * 120, cy + 60, cx + side * 150, cy + 150);
      ctx.stroke();
    }
    if (world.hull < 3 && Math.random() < 0.5) {
      this.particles.push({ x: cx, y: cy, vx: (Math.random() - 0.5) * 30, vy: 60 + Math.random() * 40, life: 1.1, max: 1.1, color: 'rgba(60,60,66,0.55)', r: 5 + Math.random() * 6 });
    }
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-p.bank * 0.52);
    const blink = Math.sin(this.time * 6) > 0;
    // Main wing.
    ctx.fillStyle = '#e8ecf2';
    ctx.strokeStyle = '#8a93a3';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-104, 8);
    ctx.lineTo(-30, -6);
    ctx.lineTo(30, -6);
    ctx.lineTo(104, 8);
    ctx.lineTo(96, 20);
    ctx.lineTo(-96, 20);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Wing stripes + nav lights.
    ctx.fillStyle = '#d23b3b';
    ctx.fillRect(-104, 8, 26, 12);
    ctx.fillRect(78, 8, 26, 12);
    ctx.fillStyle = blink ? '#ff5252' : '#7a1f1f';
    ctx.beginPath(); ctx.arc(-102, 12, 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = blink ? '#52ff7a' : '#1f7a34';
    ctx.beginPath(); ctx.arc(102, 12, 4, 0, Math.PI * 2); ctx.fill();
    // Fuselage (rear chase view).
    const body = ctx.createLinearGradient(0, -34, 0, 30);
    body.addColorStop(0, '#f4f7fb');
    body.addColorStop(1, '#aeb8c6');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.ellipse(0, 2, 21, 30, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Canopy.
    ctx.fillStyle = '#2b4a6b';
    ctx.beginPath();
    ctx.ellipse(0, -13, 11, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(180,220,255,0.65)';
    ctx.beginPath();
    ctx.ellipse(-3, -18, 4, 6, -0.4, 0, Math.PI * 2);
    ctx.fill();
    // Vertical tail + stabilisers.
    ctx.fillStyle = '#d23b3b';
    ctx.beginPath();
    ctx.moveTo(-4, -26);
    ctx.lineTo(0, -48);
    ctx.lineTo(5, -26);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e8ecf2';
    ctx.beginPath();
    ctx.moveTo(-38, 24);
    ctx.lineTo(38, 24);
    ctx.lineTo(30, 32);
    ctx.lineTo(-30, 32);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Propeller blur at the nose.
    ctx.fillStyle = 'rgba(220,230,240,0.18)';
    ctx.beginPath();
    ctx.ellipse(0, -4, 46, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    // Exhaust glow when boosting.
    if (p.throttle > 0.8) {
      ctx.fillStyle = 'rgba(255,170,60,0.7)';
      ctx.beginPath();
      ctx.ellipse(0, 34, 7, 12 + Math.sin(this.time * 30) * 3, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    void dt;
  }

  drawParticles(dt) {
    const ctx = this.ctx;
    this.particles = this.particles.filter((pt) => pt.life > 0);
    for (const pt of this.particles) {
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 60 * dt;
      ctx.globalAlpha = Math.max(0, pt.life / pt.max);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  panel(x, y, w, h) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(8,16,30,0.72)';
    ctx.strokeStyle = 'rgba(96,200,255,0.75)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 8);
    ctx.fill();
    ctx.stroke();
  }

  text(str, x, y, size, color = '#dff3ff', align = 'left', weight = '700') {
    const ctx = this.ctx;
    ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = align;
    ctx.fillStyle = color;
    ctx.shadowColor = 'rgba(96,200,255,0.8)';
    ctx.shadowBlur = 6;
    ctx.fillText(str, x, y);
    ctx.shadowBlur = 0;
  }

  drawHud(world, cam) {
    const ctx = this.ctx;
    const p = world.plane;
    const headingDeg = ((p.heading * 180) / Math.PI % 360 + 360) % 360;

    // Compass strip (top centre).
    this.panel(W / 2 - 230, 12, 460, 54);
    ctx.save();
    ctx.beginPath();
    ctx.rect(W / 2 - 222, 16, 444, 46);
    ctx.clip();
    for (let d = -60; d <= 60; d += 5) {
      const hd = ((Math.round(headingDeg / 5) * 5 + d) % 360 + 360) % 360;
      const x = W / 2 + (hd - headingDeg > 180 ? hd - headingDeg - 360 : hd - headingDeg < -180 ? hd - headingDeg + 360 : hd - headingDeg) * 3.6;
      const major = hd % 30 === 0;
      ctx.strokeStyle = major ? '#dff3ff' : 'rgba(190,225,255,0.55)';
      ctx.lineWidth = major ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(x, 44);
      ctx.lineTo(x, major ? 56 : 50);
      ctx.stroke();
      if (major) {
        const label = hd === 0 ? 'N' : hd === 90 ? 'E' : hd === 180 ? 'S' : hd === 270 ? 'W' : String(hd / 10).padStart(2, '0');
        this.text(label, x, 38, 15, '#dff3ff', 'center');
      }
    }
    ctx.restore();
    ctx.fillStyle = '#ffd94d';
    ctx.beginPath();
    ctx.moveTo(W / 2 - 7, 58);
    ctx.lineTo(W / 2 + 7, 58);
    ctx.lineTo(W / 2, 48);
    ctx.closePath();
    ctx.fill();
    this.text(`HDG ${String(Math.round(headingDeg)).padStart(3, '0')}°`, W / 2, 84, 16, '#ffd94d', 'center');

    // Speed tape (left).
    const spd = toKnots(p.speed);
    this.panel(14, 150, 104, 300);
    this.text('SPD kt', 66, 176, 14, '#8fd0ff', 'center');
    ctx.save();
    ctx.beginPath(); ctx.rect(20, 186, 92, 210); ctx.clip();
    for (let v = Math.floor((spd - 60) / 20) * 20; v <= spd + 60; v += 20) {
      if (v < 0) continue;
      const y = 291 - (v - spd) * 1.7;
      ctx.strokeStyle = 'rgba(190,225,255,0.6)';
      ctx.beginPath(); ctx.moveTo(76, y); ctx.lineTo(104, y); ctx.stroke();
      this.text(String(v), 70, y + 5, 13, '#cfeaff', 'right', '600');
    }
    ctx.restore();
    ctx.fillStyle = '#ffd94d';
    ctx.beginPath(); ctx.moveTo(106, 285); ctx.lineTo(118, 291); ctx.lineTo(106, 297); ctx.closePath(); ctx.fill();
    this.text(String(spd), 66, 430, 30, '#ffffff', 'center');
    this.text('THR', 66, 452, 11, '#8fd0ff', 'center');
    ctx.fillStyle = 'rgba(120,180,230,0.35)';
    ctx.fillRect(30, 458, 72, 7);
    ctx.fillStyle = '#ffd94d';
    ctx.fillRect(30, 458, 72 * p.throttle, 7);

    // Altitude tape (right).
    const altFt = toFeet(p.alt);
    const clearance = toFeet(p.alt - terrainHeight(p.x, p.z));
    this.panel(W - 118, 150, 104, 300);
    this.text('ALT ft', W - 66, 176, 14, '#8fd0ff', 'center');
    ctx.save();
    ctx.beginPath(); ctx.rect(W - 112, 186, 92, 210); ctx.clip();
    for (let v = Math.floor((altFt - 600) / 200) * 200; v <= altFt + 600; v += 200) {
      if (v < 0) continue;
      const y = 291 - (v - altFt) * 0.17;
      ctx.strokeStyle = 'rgba(190,225,255,0.6)';
      ctx.beginPath(); ctx.moveTo(W - 104, y); ctx.lineTo(W - 76, y); ctx.stroke();
      this.text(String(v), W - 70, y + 5, 13, '#cfeaff', 'left', '600');
    }
    ctx.restore();
    ctx.fillStyle = '#ffd94d';
    ctx.beginPath(); ctx.moveTo(W - 106, 285); ctx.lineTo(W - 118, 291); ctx.lineTo(W - 106, 297); ctx.closePath(); ctx.fill();
    this.text(String(altFt), W - 66, 430, 30, '#ffffff', 'center');
    this.text(`RDR ${Math.max(0, clearance)}`, W - 66, 452, 13, clearance < 200 ? '#ff6b6b' : '#8fd0ff', 'center');
    if (clearance < 200 && Math.sin(this.time * 7) > 0) this.text('TERRAIN!', W - 66, 472, 14, '#ff5252', 'center');

    // Attitude indicator + hull (bottom left).
    this.panel(14, H - 158, 150, 144);
    const ax = 89;
    const ay = H - 96;
    ctx.save();
    ctx.beginPath(); ctx.arc(ax, ay, 44, 0, Math.PI * 2); ctx.clip();
    ctx.translate(ax, ay);
    ctx.rotate(-p.bank * 0.52);
    ctx.translate(0, p.pitch * 16);
    ctx.fillStyle = '#3d7ac2';
    ctx.fillRect(-60, -60, 120, 60);
    ctx.fillStyle = '#7a5a38';
    ctx.fillRect(-60, 0, 120, 60);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-60, 0); ctx.lineTo(60, 0); ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = '#ffd94d';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(ax - 26, ay); ctx.lineTo(ax - 8, ay); ctx.lineTo(ax, ay + 5); ctx.lineTo(ax + 8, ay); ctx.lineTo(ax + 26, ay);
    ctx.stroke();
    this.text('HULL', 30, H - 24, 12, '#8fd0ff');
    for (let i = 0; i < 3; i += 1) {
      ctx.fillStyle = i < world.hull ? '#52ff7a' : 'rgba(120,130,140,0.4)';
      ctx.beginPath();
      ctx.moveTo(78 + i * 26, H - 30);
      ctx.lineTo(86 + i * 26, H - 18);
      ctx.lineTo(70 + i * 26, H - 18);
      ctx.closePath();
      ctx.fill();
    }

    // Score block (top right).
    this.panel(W - 246, 12, 232, 118);
    this.text(`SCORE ${Math.floor(world.score)}`, W - 30, 42, 22, '#ffffff', 'right');
    const timeColor = world.timeLeft < 10 ? '#ff6b6b' : '#dff3ff';
    this.text(`TIME ${Math.max(0, Math.ceil(world.timeLeft))}s`, W - 30, 70, 19, timeColor, 'right');
    this.text(`COMBO x${world.combo}`, W - 30, 96, 17, '#ffd94d', 'right');
    this.text(world.target ? `RING ${world.ringIndex + 1}/${world.course.rings.length}` : 'LAND ON RUNWAY', W - 30, 120, 15, '#8fd0ff', 'right');
    this.text(`LEVEL ${world.level}`, 30, 42, 17, '#8fd0ff');

    // Target marker / edge arrow.
    const info = world.targetInfo();
    const t = world.target ?? { x: 0, z: world.course.arrivalZ - 190, alt: 10 };
    const pr = this.project(cam, t.x, t.z, t.alt);
    ctx.strokeStyle = '#ffd94d';
    ctx.lineWidth = 2.5;
    if (pr && pr.x > 30 && pr.x < W - 30 && pr.y > 30 && pr.y < H - 30) {
      ctx.beginPath();
      ctx.moveTo(pr.x, pr.y - 16); ctx.lineTo(pr.x + 16, pr.y); ctx.lineTo(pr.x, pr.y + 16); ctx.lineTo(pr.x - 16, pr.y);
      ctx.closePath(); ctx.stroke();
      this.text(`${Math.round(info.dist)}m`, pr.x, pr.y - 24, 15, '#ffd94d', 'center');
    } else {
      const ang = Math.atan2((pr ? pr.y : H / 2) - H / 2, (pr ? pr.x : W / 2 + Math.sin(info.bearing) * 400) - W / 2);
      const ex = W / 2 + Math.cos(ang) * 300;
      const ey = H / 2 + Math.sin(ang) * 210;
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(ang);
      ctx.fillStyle = '#ffd94d';
      ctx.beginPath();
      ctx.moveTo(18, 0); ctx.lineTo(-10, -10); ctx.lineTo(-4, 0); ctx.lineTo(-10, 10);
      ctx.closePath(); ctx.fill();
      ctx.restore();
      this.text(`${Math.round(info.dist)}m`, ex, ey - 18, 15, '#ffd94d', 'center');
    }

    // Event message.
    if (world.messageT > 0) {
      ctx.globalAlpha = Math.min(1, world.messageT);
      this.text(world.message, W / 2, H - 56, 30, '#ffd94d', 'center');
      ctx.globalAlpha = 1;
    }
    // Low-hull / invulnerability flash.
    if (world.invuln > 0) {
      ctx.fillStyle = `rgba(255,60,60,${0.10 * Math.min(1, world.invuln)})`;
      ctx.fillRect(0, 0, W, H);
    }
    // Vignette.
    const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,10,0.28)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
  }

  drawTitle(world) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(6,12,26,0.42)';
    ctx.fillRect(0, 0, W, H);
    this.text('SKYLINE COURIER', W / 2, 196, 74, '#ffffff', 'center');
    this.text('— RING RUN —', W / 2, 240, 30, '#ffd94d', 'center');
    this.text('Thread every glowing ring, dodge the mines, then land on the runway.', W / 2, 282, 20, '#cfeaff', 'center', '600');
    const lines = [
      '← → / A D — bank and turn      ↑ ↓ / W S — climb and descend',
      'Mouse or touch drag — steer      SHIFT — throttle up      SPACE — brake',
      'P — pause      R — restart      M — mute',
    ];
    lines.forEach((line, i) => this.text(line, W / 2, 330 + i * 30, 18, '#a9d4f5', 'center', '600'));
    if (Math.sin(this.time * 3.4) > -0.2) this.text('PRESS ENTER OR CLICK TO FLY', W / 2, 470, 28, '#ffd94d', 'center');
    const best = Number(localStorage.getItem('skyline-best') ?? 0);
    if (best > 0) this.text(`BEST ${best}`, W / 2, 512, 18, '#8fd0ff', 'center');
    void world;
  }

  drawCenterPanel(title, lines) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(6,12,26,0.55)';
    ctx.fillRect(0, 0, W, H);
    this.panel(W / 2 - 240, H / 2 - 120, 480, 240);
    this.text(title, W / 2, H / 2 - 56, 44, '#ffffff', 'center');
    lines.forEach((line, i) => this.text(line, W / 2, H / 2 + 6 + i * 34, 20, '#cfeaff', 'center', '600'));
  }

  drawEnd(world, complete) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(6,12,26,0.5)';
    ctx.fillRect(0, 0, W, H);
    this.panel(W / 2 - 280, H / 2 - 190, 560, 380);
    this.text(complete ? 'COURSE COMPLETE!' : 'FLIGHT OVER', W / 2, H / 2 - 128, 42, complete ? '#ffd94d' : '#ff8a8a', 'center');
    const rows = [
      ['Score', String(Math.floor(world.score))],
      ['Rings', `${world.stats.ringsHit} / ${world.course.rings.length}  (perfect ${world.stats.perfect})`],
      ['Stars', String(world.stats.stars)],
      ['Best combo', `x${world.bestCombo}`],
      ['Hull left', String(Math.max(0, world.hull))],
      ['Time', `${world.elapsed.toFixed(1)}s`],
    ];
    rows.forEach(([k, v], i) => {
      this.text(k, W / 2 - 220, H / 2 - 70 + i * 36, 20, '#8fd0ff');
      this.text(v, W / 2 + 220, H / 2 - 70 + i * 36, 20, '#ffffff', 'right');
    });
    this.text(complete ? 'ENTER — next level      R — fly again' : 'ENTER / R — fly again', W / 2, H / 2 + 162, 21, '#ffd94d', 'center');
  }
}
