"use strict";

const SIM_HZ = 120;
const STEP = 1 / SIM_HZ;
const SECTOR_TIME = 12;
const MAX_LEVEL = 12;
const MAX_HULL = 3;
const BEACON_RADIUS = 43;
const DIRECTIONS = ["ArrowLeft", "ArrowUp", "ArrowDown", "ArrowRight"];
const TRAINING_CENTERS = [312, 166, 435, 345, 158, 326, 469, 237];

const stage = document.querySelector(".stage");
const scene = new CloudlineScene(document.querySelector("#flight"));
const intro = document.querySelector("#intro");
const hud = document.querySelector("#hud");
const debrief = document.querySelector("#debrief");
const pauseOverlay = document.querySelector("#pause-overlay");
const scoreDisplay = document.querySelector("#score-display");
const levelDisplay = document.querySelector("#level-display");
const levelProgress = document.querySelector("#level-progress");
const hullDisplay = document.querySelector("#hull-display");
const hullPips = [...hullDisplay.querySelectorAll("i")];
const flightMessage = document.querySelector("#flight-message");
const bestDisplay = document.querySelector("#best-score");
const soundToggle = document.querySelector("#sound-toggle");
const soundLabel = document.querySelector("#sound-label");
const startButton = document.querySelector("#start-button");
const restartButton = document.querySelector("#restart-button");
const resumeButton = document.querySelector("#resume-button");
const movementButtons = [...document.querySelectorAll("[data-direction]")];
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

const storedScoreKey = "cloudline-best-score";
const keys = new Set();
const pointers = new Map();
let bestScore = readBest();
let flight = makeFlight("start");
let needsRender = true;
let previousFrame = null;
let accumulator = 0;
let previewTime = 0;
let audio = null;
let soundEnabled = false;

stage.tabIndex = -1;
bestDisplay.textContent = showNumber(bestScore, 4);

function showNumber(value, places) {
  return String(value).padStart(places, "0");
}

function clamp(value, minimum, maximum) {
  return Math.max(minimum, Math.min(value, maximum));
}

function readBest() {
  try {
    const value = Number(localStorage.getItem(storedScoreKey));
    return Number.isSafeInteger(value) && value >= 0 ? value : 0;
  } catch {
    return 0;
  }
}

function saveBest() {
  try {
    localStorage.setItem(storedScoreKey, String(bestScore));
  } catch {
    // The current page can keep a record when the browser blocks file storage.
  }
}

function makeFlight(state) {
  const x = scene.width * .235;
  return {
    state,
    player: { x, y: 312, vx: 0, vy: 0, tilt: 0 },
    ticks: 0,
    time: 0,
    travel: 0,
    speed: 162,
    level: 1,
    score: 0,
    bonus: 0,
    hull: MAX_HULL,
    immunity: 0,
    impact: 0,
    beacons: 0,
    streak: 0,
    messageUntil: 0,
    paused: false,
    gates: [],
    particles: [],
    nextX: x + 785,
    lastCenter: 312,
    gateNumber: 0,
    random: seededRandom(7107)
  };
}

function makeGate(x, center, gap, seed) {
  const ceiling = center - gap / 2;
  const ground = center + gap / 2;
  const depth = FLIGHT_HEIGHT - ground;
  const random = seededRandom(seed);
  const width = .87 + random() * .24;
  const slope = random() * 10;
  const upper = [
    [-106, 0], [-90, ceiling * .25], [-59, ceiling * .48], [-34, ceiling * .78],
    [-14, ceiling - 7], [3, ceiling], [24, ceiling - 7 - slope],
    [48, ceiling * .66], [71, ceiling * .38], [103, 0]
  ].map(([offset, y]) => [offset * width, y]);
  const lower = [
    [-109, FLIGHT_HEIGHT], [-91, FLIGHT_HEIGHT - depth * .31], [-60, FLIGHT_HEIGHT - depth * .57],
    [-28, ground + 20 + slope], [-10, ground + 5], [3, ground],
    [24, ground + 10], [51, FLIGHT_HEIGHT - depth * .63],
    [80, FLIGHT_HEIGHT - depth * .32], [106, FLIGHT_HEIGHT]
  ].map(([offset, y]) => [offset * width, y]);

  return { x, center, seed, upper, lower, left: -109 * width, right: 106 * width, result: null, hit: false };
}

function populateRoute() {
  while (flight.nextX < flight.travel + scene.width + 410) {
    const ahead = Math.max(0, (flight.nextX - flight.travel - flight.player.x) / flight.speed);
    const futureLevel = clamp(Math.floor((flight.time + ahead) / SECTOR_TIME) + 1, 1, MAX_LEVEL);
    const gap = Math.max(132, 231 - (futureLevel - 1) * 10);
    const index = flight.gateNumber++;
    const random = flight.random;
    let center = TRAINING_CENTERS[index];
    if (center === undefined) {
      const direction = flight.lastCenter < 245 ? 1 : flight.lastCenter > 395 ? -1 : random() < .5 ? 1 : -1;
      center = clamp(flight.lastCenter + direction * (96 + random() * 163), 149, 491);
    }
    flight.gates.push(makeGate(flight.nextX, center, gap, 334 + index * 191));
    flight.lastCenter = center;
    flight.nextX += 478 - (futureLevel - 1) * 8 + (index < 6 ? 0 : random() * 35);
  }
}

function edgeAt(points, x) {
  if (x < points[0][0] || x > points.at(-1)[0]) return null;
  for (let i = 1; i < points.length; i++) {
    const [rightX, rightY] = points[i];
    if (x > rightX) continue;
    const [leftX, leftY] = points[i - 1];
    return leftY + (rightY - leftY) * (x - leftX) / (rightX - leftX);
  }
  return null;
}

function touchesWall(gate, x, y) {
  for (const sample of [x - 11, x, x + 11]) {
    const top = edgeAt(gate.upper, sample);
    const bottom = edgeAt(gate.lower, sample);
    if ((top !== null && y - 13 <= top) || (bottom !== null && y + 13 >= bottom)) return true;
  }
  return false;
}

function setState(state) {
  flight.state = state;
  document.body.dataset.gameState = state;
  intro.hidden = state !== "start";
  hud.hidden = state !== "playing";
  debrief.hidden = state !== "end";
  pauseOverlay.hidden = true;
  needsRender = true;
}

function refreshHud(force = false) {
  const dataset = document.body.dataset;
  const score = String(flight.score);
  const level = String(flight.level);
  if (force || dataset.score !== score) {
    dataset.score = score;
    scoreDisplay.textContent = showNumber(score, 4);
  }
  if (force || dataset.level !== level) {
    dataset.level = level;
    levelDisplay.textContent = showNumber(level, 2);
  }
}

function refreshHull() {
  for (const [index, pip] of hullPips.entries()) pip.classList.toggle("spent", index >= flight.hull);
  hullDisplay.setAttribute("aria-label", "机体剩余 " + flight.hull + " 格");
}

function startFlight() {
  flight = makeFlight("playing");
  scene.trail.length = 0;
  accumulator = 0;
  populateRoute();
  setState("playing");
  refreshHud(true);
  refreshHull();
  announce("");
  levelProgress.style.transform = "scaleX(0)";
  stage.focus({ preventScroll: true });
  playTone(262, .18, 0, "triangle");
  playTone(392, .23, .09, "triangle");
  setEngine();
}

function endFlight() {
  if (flight.state !== "playing") return;
  bestScore = Math.max(bestScore, readBest());
  const newRecord = flight.score > bestScore;
  if (newRecord) {
    bestScore = flight.score;
    saveBest();
  }
  bestDisplay.textContent = showNumber(bestScore, 4);

  document.querySelector("#result-score").textContent = flight.score;
  document.querySelector("#result-beacons").textContent = flight.beacons;
  document.querySelector("#result-level").textContent = flight.level;
  document.querySelector("#debrief-description").textContent = newRecord
    ? "机体受损，巡航终止。本次飞行刷新了纪录。"
    : "机体受损，巡航终止。";
  setState("end");
  announce("");
  refreshHud();
  clearInputs();
  setEngine();
  stage.focus({ preventScroll: true });
}

function setPause(paused) {
  if (flight.state !== "playing" || flight.paused === paused) return;
  flight.paused = paused;
  accumulator = 0;
  clearInputs();
  pauseOverlay.hidden = !paused;
  (paused ? resumeButton : stage).focus({ preventScroll: true });
  setEngine();
  needsRender = true;
}

function announce(message, duration = 1.4) {
  flight.messageUntil = flight.time + duration;
  flightMessage.textContent = message;
  flightMessage.classList.toggle("visible", message.length > 0);
}

function burst(x, y, color, count, ring = false) {
  if (reducedMotion.matches) count = Math.ceil(count / 3);
  for (let i = 0; i < count; i++) {
    const angle = TAU * i / count + Math.random() * .5;
    const speed = 50 + Math.random() * 160;
    const duration = .27 + Math.random() * .5;
    flight.particles.push({
      x, y, color, angle, duration, life: duration,
      vx: Math.cos(angle) * speed - 90,
      vy: Math.sin(angle) * speed,
      size: 1.3 + Math.random() * 3.1
    });
  }
  if (ring && !reducedMotion.matches) {
    flight.particles.push({ x, y, color, duration: .48, life: .48, size: 21, vx: -108, vy: 0, ring: true });
  }
}

function advanceEffects(delta) {
  flight.impact = Math.max(0, flight.impact - delta);
  if (!flight.particles.length) return;
  for (const particle of flight.particles) {
    particle.x += particle.vx * delta;
    particle.y += particle.vy * delta;
    particle.life -= delta;
    if (particle.ring) particle.size += 125 * delta;
  }
  flight.particles = flight.particles.filter(particle => particle.life > 0);
}

function hitWall(gate) {
  gate.hit = true;
  flight.hull -= 1;
  flight.streak = 0;
  flight.immunity = 1.12;
  flight.impact = .30;
  refreshHull();
  const { x, y } = flight.player;
  const destroyed = flight.hull === 0;
  burst(x, y, "#ff9c62", destroyed ? 47 : 25, true);
  burst(x, y, "#fce0a5", destroyed ? 24 : 7);
  playTone(destroyed ? 96 : 139, destroyed ? .53 : .24, 0, "sawtooth", .069, 47);
  if (destroyed) endFlight();
  else announce("擦撞岩壁 · 机体 −1");
}

function crossGate(gate, y) {
  if (Math.abs(gate.center - y) > BEACON_RADIUS) {
    gate.result = "missed";
    if (flight.streak > 0) announce("信号中断 · 连击归零");
    flight.streak = 0;
    return;
  }
  gate.result = "collected";
  flight.beacons += 1;
  flight.streak += 1;
  const bonus = 100 + 35 * (Math.min(flight.streak, 8) - 1);
  flight.bonus += bonus;
  burst(gate.x - flight.travel, gate.center, "#f7dd9f", 18, true);
  announce(flight.streak > 1
    ? "连击 ×" + flight.streak + " · +" + bonus
    : "信标接通 · +" + bonus);
  playTone(480 + Math.min(flight.streak, 8) * 34, .13, 0, "sine");
  playTone(720 + Math.min(flight.streak, 8) * 51, .23, .085, "sine");
}

function isHeld(direction) {
  if (keys.has(direction)) return true;
  for (const active of pointers.values()) if (active === direction) return true;
  return false;
}

function updateFlight() {
  const { player } = flight;
  const previousX = flight.travel + player.x;
  const previousY = player.y;
  flight.ticks += 1;
  flight.time = flight.ticks / SIM_HZ;
  const level = Math.min(MAX_LEVEL, 1 + Math.floor(flight.time / SECTOR_TIME));
  if (level !== flight.level) {
    flight.level = level;
    announce("进入难度 " + level + " · 航速提高");
    playTone(392, .16);
    playTone(587, .24, .10);
  }

  flight.speed = 162 + (flight.level - 1) * 13 + Math.min(flight.time, 144) * .20;
  flight.travel += flight.speed * STEP;
  flight.immunity = Math.max(0, flight.immunity - STEP);
  advanceEffects(STEP);

  const horizontal = Number(isHeld("ArrowRight")) - Number(isHeld("ArrowLeft"));
  const vertical = Number(isHeld("ArrowDown")) - Number(isHeld("ArrowUp"));
  const diagonal = horizontal && vertical ? Math.SQRT1_2 : 1;
  const response = 1 - Math.exp(-STEP * 11);
  player.vx += (horizontal * diagonal * 332 - player.vx) * response;
  player.vy += (vertical * diagonal * 309 - player.vy) * response;
  player.tilt += (player.vy / 309 * .24 - player.tilt) * response;
  player.x = clamp(player.x + player.vx * STEP, 54, scene.width - 52);
  player.y = clamp(player.y + player.vy * STEP, 47, FLIGHT_HEIGHT - 47);

  flight.score = Math.floor(flight.time * 10) + flight.bonus;
  populateRoute();
  const playerWorldX = flight.travel + player.x;
  for (const gate of flight.gates) {
    const x = playerWorldX - gate.x;
    if (!gate.hit && flight.immunity === 0 && x >= gate.left - 11 && x <= gate.right + 11
      && touchesWall(gate, x, player.y)) {
      hitWall(gate);
      if (flight.state === "end") return;
    }
    if (!gate.result && previousX < gate.x && playerWorldX >= gate.x) {
      const portion = (gate.x - previousX) / (playerWorldX - previousX);
      crossGate(gate, previousY + (player.y - previousY) * portion);
    }
  }
  flight.score = Math.floor(flight.time * 10) + flight.bonus;
  flight.gates = flight.gates.filter(gate => gate.x + gate.right >= flight.travel - 125);
  scene.recordTrail(player, flight.travel, flight.time);
}

function refreshFrame() {
  refreshHud();
  const fraction = flight.level === MAX_LEVEL ? 1 : (flight.time % SECTOR_TIME) / SECTOR_TIME;
  levelProgress.style.transform = "scaleX(" + fraction + ")";
  if (flight.time >= flight.messageUntil) flightMessage.classList.remove("visible");
}

function frame(now) {
  const delta = previousFrame === null ? 0 : Math.min(.15, (now - previousFrame) / 1000);
  previousFrame = now;

  if (flight.state === "playing" && !flight.paused) {
    accumulator += delta;
    while (accumulator >= STEP && flight.state === "playing") {
      accumulator -= STEP;
      updateFlight();
    }
    refreshFrame();
    needsRender = true;
  } else if (flight.state === "start" && !reducedMotion.matches) {
    previewTime += delta;
    needsRender = true;
  } else if (flight.state === "end" && (flight.particles.length || flight.impact > 0)) {
    advanceEffects(delta);
    needsRender = true;
  }

  if (needsRender) {
    needsRender = false;
    scene.render(flight, previewTime, !reducedMotion.matches);
  }
  requestAnimationFrame(frame);
}

function initAudio() {
  if (audio) return;
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  const context = new Audio();
  const motor = context.createOscillator();
  const motorGain = context.createGain();
  const filter = context.createBiquadFilter();
  motor.type = "triangle";
  motor.frequency.value = 54;
  motorGain.gain.value = 0;
  filter.type = "lowpass";
  filter.frequency.value = 142;
  motor.connect(filter).connect(motorGain).connect(context.destination);
  motor.start();
  audio = { context, motorGain };
}

function setEngine() {
  if (!audio) return;
  const volume = soundEnabled && flight.state === "playing" && !flight.paused ? .027 : 0;
  audio.motorGain.gain.setTargetAtTime(volume, audio.context.currentTime, .095);
}

function playTone(frequency, duration, delay = 0, type = "sine", volume = .10, glide = frequency * .98) {
  if (!soundEnabled || !audio) return;
  const { context } = audio;
  const start = context.currentTime + delay;
  const oscillator = context.createOscillator();
  const envelope = context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);
  oscillator.frequency.exponentialRampToValueAtTime(glide, start + duration);
  envelope.gain.setValueAtTime(.001, start);
  envelope.gain.exponentialRampToValueAtTime(volume, start + .025);
  envelope.gain.exponentialRampToValueAtTime(.001, start + duration);
  oscillator.connect(envelope).connect(context.destination);
  oscillator.addEventListener("ended", () => {
    oscillator.disconnect();
    envelope.disconnect();
  }, { once: true });
  oscillator.start(start);
  oscillator.stop(start + duration + .01);
}

function syncMovementButtons() {
  for (const button of movementButtons) button.classList.toggle("pressed", isHeld(button.dataset.direction));
}

function clearInputs() {
  keys.clear();
  pointers.clear();
  syncMovementButtons();
}

document.addEventListener("keydown", event => {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if (DIRECTIONS.includes(event.key)) {
    event.preventDefault();
    keys.add(event.key);
    syncMovementButtons();
    return;
  }
  if (event.key.toLowerCase() === "p" && flight.state === "playing") {
    event.preventDefault();
    if (!event.repeat) setPause(!flight.paused);
    return;
  }
  const activate = event.key === "Enter" || event.key === " " || event.code === "Space";
  if (!activate || event.target === soundToggle) return;
  event.preventDefault();
  if (event.repeat) return;
  if (flight.state !== "playing") startFlight();
  else if (flight.paused) setPause(false);
});

document.addEventListener("keyup", event => {
  if (!DIRECTIONS.includes(event.key)) return;
  keys.delete(event.key);
  syncMovementButtons();
});

for (const button of movementButtons) {
  const hold = event => {
    if (event.button !== 0 || flight.state !== "playing" || flight.paused) return;
    const id = event.pointerId ?? "mouse";
    if (id === "mouse" && pointers.size) return;
    event.preventDefault();
    if (id !== "mouse") button.setPointerCapture(id);
    pointers.set(id, button.dataset.direction);
    syncMovementButtons();
  };
  const release = event => {
    pointers.delete(event.pointerId);
    syncMovementButtons();
  };
  button.addEventListener("pointerdown", hold);
  button.addEventListener("mousedown", hold);
  button.addEventListener("pointerup", release);
  button.addEventListener("pointercancel", release);
  button.addEventListener("lostpointercapture", release);
}

window.addEventListener("mouseup", () => {
  if (pointers.delete("mouse")) syncMovementButtons();
});

startButton.addEventListener("click", startFlight);
restartButton.addEventListener("click", startFlight);
resumeButton.addEventListener("click", () => setPause(false));
soundToggle.addEventListener("click", event => {
  try {
    initAudio();
    if (!audio) return;
    soundEnabled = !soundEnabled;
    if (soundEnabled) audio.context.resume().catch(() => {});
    soundToggle.setAttribute("aria-pressed", String(soundEnabled));
    soundLabel.textContent = soundEnabled ? "声音开启" : "声音关闭";
    setEngine();
    if (soundEnabled) playTone(523, .16);
    else audio.context.suspend().catch(() => {});
    if (event.detail > 0) stage.focus({ preventScroll: true });
  } catch {
    soundEnabled = false;
    soundToggle.setAttribute("aria-pressed", "false");
    soundLabel.textContent = "声音关闭";
  }
});

window.addEventListener("blur", clearInputs);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) setPause(true);
  previousFrame = null;
});

const resize = () => {
  scene.resize();
  if (flight.state === "playing") flight.player.x = clamp(flight.player.x, 54, scene.width - 52);
  needsRender = true;
};
if ("ResizeObserver" in window) new ResizeObserver(resize).observe(stage);
else window.addEventListener("resize", resize);

requestAnimationFrame(frame);
