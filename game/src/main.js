// Skyline Courier — Ring Run. Entry point: fixed-step loop, screen state
// machine, event wiring (sound + particles), and the ?shot= scene hook the
// screenshot scenes use.
import { STEP, VIEW } from './config.js';
import { EVENT, World } from './world.js';
import { Renderer, SCREEN } from './render.js';
import { Input } from './input.js';
import { AudioFx } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
canvas.width = VIEW.width;
canvas.height = VIEW.height;
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');

function fitCanvas() {
  const scale = Math.min(window.innerWidth / VIEW.width, window.innerHeight / VIEW.height);
  canvas.style.width = `${Math.floor(VIEW.width * scale)}px`;
  canvas.style.height = `${Math.floor(VIEW.height * scale)}px`;
  canvas.style.left = `${Math.floor((window.innerWidth - VIEW.width * scale) / 2)}px`;
  canvas.style.top = `${Math.floor((window.innerHeight - VIEW.height * scale) / 2)}px`;
  canvas.style.position = 'fixed';
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') ?? (Date.now() % 100000));
const world = new World(seed);
const renderer = new Renderer(ctx);
const input = new Input(canvas);
const audio = new AudioFx();

let screen = SCREEN.title;
let best = Number(localStorage.getItem('skyline-best') ?? 0);

function announce(text) {
  status.textContent = text;
}

function startRun(level = 1) {
  world.reset(level);
  screen = SCREEN.play;
  audio.ensure();
  audio.ui();
  announce(`Level ${level}. Fly through the rings.`);
}

function finishRun(complete) {
  screen = complete ? SCREEN.complete : SCREEN.over;
  best = Math.max(best, Math.floor(world.score));
  localStorage.setItem('skyline-best', String(best));
  announce(complete ? 'Course complete.' : 'Flight over.');
}

function handleEvents(events) {
  if (!events) return;
  if (events & EVENT.ring) {
    audio.ring(world.stats.perfect > 0 && world.message.startsWith('PERFECT'));
    renderer.burst(VIEW.width / 2, VIEW.height * 0.42, '#ffd94d', 26, 190);
  }
  if (events & EVENT.star) audio.star();
  if (events & EVENT.miss) audio.miss();
  if (events & EVENT.hit || events & EVENT.ground) {
    audio.hit();
    renderer.shake = 1;
    renderer.burst(VIEW.width / 2, VIEW.height * 0.6, '#ff8a5c', 18, 150);
  }
  if (events & EVENT.land) {
    audio.land();
    renderer.burst(VIEW.width / 2, VIEW.height * 0.78, '#d8c9a3', 30, 120);
  }
  if (events & EVENT.complete) finishRun(true);
  else if (events & EVENT.over) {
    audio.over();
    finishRun(false);
  }
}

// Screenshot mode: stage one deterministic frame and stop.
if (params.has('shot')) {
  const staged = stageShot(params.get('shot'), world);
  renderer.draw(world, 1 / 60, staged);
  renderer.draw(world, 1 / 60, staged); // second pass settles particle-free glow
  window.__shotReady = true;
} else {
  let last = performance.now();
  let acc = 0;
  const frame = (now) => {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;

    if (input.wasPressed('KeyM')) {
      audio.ensure();
      audio.muted = !audio.muted;
    }

    if (screen === SCREEN.title) {
      // Idle autopilot-free drift: hold the opening view.
      if (input.wasPressed('Enter') || input.wasPressed('Space')) startRun(1);
      canvas.onclick = () => { if (screen === SCREEN.title) startRun(1); };
    } else if (screen === SCREEN.play) {
      canvas.onclick = null;
      if (input.wasPressed('KeyP') || input.wasPressed('Escape')) screen = SCREEN.pause;
      else if (input.wasPressed('KeyR')) startRun(world.level);
      else {
        acc += dt;
        const ctl = input.read(VIEW);
        while (acc >= STEP) {
          handleEvents(world.step(STEP, ctl));
          acc -= STEP;
          if (screen !== SCREEN.play) break;
        }
      }
    } else if (screen === SCREEN.pause) {
      if (input.wasPressed('KeyP') || input.wasPressed('Escape')) screen = SCREEN.play;
      else if (input.wasPressed('KeyR')) startRun(world.level);
    } else if (screen === SCREEN.over || screen === SCREEN.complete) {
      if (input.wasPressed('Enter')) startRun(screen === SCREEN.complete ? world.level + 1 : world.level);
      else if (input.wasPressed('KeyR')) startRun(world.level);
    }
    input.clearPressed();
    audio.setEngine(world.plane.speed, screen === SCREEN.play);
    renderer.draw(world, dt, screen);
  };
  requestAnimationFrame(frame);
}
