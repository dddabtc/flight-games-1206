(() => {
  "use strict";

  const W = 1280;
  const H = 720;
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");
  const DPR = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = W * DPR;
  canvas.height = H * DPR;

  const $ = id => document.getElementById(id);
  const ui = {
    start: $("start-screen"), hud: $("hud"), pause: $("pause-screen"), end: $("end-screen"),
    score: $("score-value"), level: $("level-value"), distance: $("distance-value"), hull: $("hull"),
    combo: $("combo"), comboValue: $("combo-value"), message: $("message"),
    finalScore: $("final-score"), finalDistance: $("final-distance"), finalRings: $("final-rings"),
    finalStars: $("final-stars"), best: $("best-score"), newBest: $("new-best"), endReason: $("end-reason"),
    mute: $("mute-button"), soundOn: document.querySelector(".sound-on"), soundOff: document.querySelector(".sound-off")
  };

  const keys = new Set();
  const TAU = Math.PI * 2;
  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (min, max) => min + Math.random() * (max - min);
  const pad = (n, size = 4) => String(Math.max(0, Math.floor(n))).padStart(size, "0");

  let state = "start";
  let paused = false;
  let visualTime = 0;
  let travel = 0;
  let lastTime = performance.now();
  let messageTimer = 0;
  let shake = 0;
  let flash = 0;
  let bestScore = 0;
  try { bestScore = Number(localStorage.getItem("twilight-drift-best")) || 0; } catch (_) {}

  let plane;
  let stars = [];
  let rocks = [];
  let rings = [];
  let particles = [];
  let wisps = [];
  let elapsed = 0;
  let distance = 0;
  let bonus = 0;
  let score = 0;
  let level = 1;
  let lives = 3;
  let combo = 1;
  let ringsFlown = 0;
  let starsFound = 0;
  let speed = 260;
  let rockTimer = 0;
  let starTimer = 0;
  let ringTimer = 0;
  let trailTimer = 0;

  const skyStars = Array.from({ length: 90 }, (_, i) => ({
    x: (i * 149.7 + 37) % W,
    y: (i * i * 7.31 + 23) % 310,
    r: .45 + (i % 5) * .22,
    a: .16 + (i % 7) * .065
  }));
  const cloudSeeds = Array.from({ length: 14 }, (_, i) => ({
    x: i * 123 + (i % 3) * 41,
    y: 100 + (i * 67) % 430,
    w: 100 + (i % 5) * 44,
    a: .025 + (i % 4) * .014
  }));

  let audio = null;
  let master = null;
  let windGain = null;
  let muted = false;

  function initAudio() {
    if (audio) {
      if (audio.state === "suspended") audio.resume().catch(() => {});
      return;
    }
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    try {
      audio = new AudioContext();
      master = audio.createGain();
      master.gain.value = muted ? 0 : .32;
      master.connect(audio.destination);

      const length = audio.sampleRate * 2;
      const buffer = audio.createBuffer(1, length, audio.sampleRate);
      const data = buffer.getChannelData(0);
      let last = 0;
      for (let i = 0; i < length; i++) {
        last = last * .985 + (Math.random() * 2 - 1) * .015;
        data[i] = last;
      }
      const source = audio.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const filter = audio.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 650;
      windGain = audio.createGain();
      windGain.gain.value = 0;
      source.connect(filter).connect(windGain).connect(master);
      source.start();
    } catch (_) { audio = null; }
  }

  function tone(freq, duration, volume = .16, type = "sine", delay = 0, endFreq = null) {
    if (!audio || !master || muted) return;
    const now = audio.currentTime + delay;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
    gain.gain.setValueAtTime(.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + .018);
    gain.gain.exponentialRampToValueAtTime(.0001, now + duration);
    osc.connect(gain).connect(master);
    osc.start(now);
    osc.stop(now + duration + .03);
  }

  function sound(name) {
    if (name === "star") {
      tone(660, .14, .12, "sine");
      tone(990, .18, .08, "sine", .055);
    } else if (name === "ring") {
      tone(392, .3, .15, "sine");
      tone(523.25, .34, .13, "sine", .08);
      tone(783.99, .45, .1, "sine", .16);
    } else if (name === "hit") {
      tone(150, .32, .24, "sawtooth", 0, 55);
    } else if (name === "start") {
      tone(261.63, .35, .1, "triangle");
      tone(392, .45, .1, "triangle", .12);
      tone(523.25, .5, .08, "triangle", .24);
    } else if (name === "end") {
      tone(329.63, .45, .1, "triangle");
      tone(261.63, .55, .09, "triangle", .18);
      tone(196, .8, .08, "triangle", .38);
    } else if (name === "level") {
      tone(440, .2, .1, "sine");
      tone(659.25, .35, .1, "sine", .12);
    }
  }

  function toggleMute() {
    muted = !muted;
    initAudio();
    if (master) master.gain.setTargetAtTime(muted ? 0 : .32, audio.currentTime, .03);
    ui.soundOn.toggleAttribute("hidden", muted);
    ui.soundOff.toggleAttribute("hidden", !muted);
    ui.mute.setAttribute("aria-label", muted ? "打开声音" : "关闭声音");
  }

  function syncData() {
    document.body.dataset.gameState = state;
    document.body.dataset.score = String(score);
    document.body.dataset.level = String(level);
  }

  function updateHull() {
    [...ui.hull.children].forEach((pip, i) => pip.classList.toggle("lost", i >= lives));
    ui.hull.setAttribute("aria-label", `机体完整度 ${lives}`);
  }

  function showMessage(text, seconds = 1.8) {
    ui.message.textContent = text;
    ui.message.classList.add("show");
    messageTimer = seconds;
  }

  function burst(x, y, color, count = 16, force = 150) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * TAU;
      const velocity = rand(force * .35, force);
      particles.push({
        x, y, vx: Math.cos(angle) * velocity, vy: Math.sin(angle) * velocity,
        life: rand(.45, 1), maxLife: 1, size: rand(1.5, 4.5), color,
        shape: i % 3 === 0 ? "diamond" : "dot"
      });
    }
  }

  function spawnStars(x = W + 80, y = rand(140, H - 160)) {
    const count = 5;
    const arc = rand(-1, 1);
    for (let i = 0; i < count; i++) {
      stars.push({
        x: x + i * 48,
        y: clamp(y + Math.sin(i / (count - 1) * Math.PI) * 75 * arc, 100, H - 115),
        phase: rand(0, TAU), collected: false
      });
    }
  }

  function spawnRock() {
    const storm = level >= 3 && Math.random() < Math.min(.12 + level * .025, .3);
    if (storm) {
      wisps.push({
        kind: "storm", x: W + 120, y: rand(140, H - 150), r: rand(39, 52),
        phase: rand(0, TAU), hit: false, near: false
      });
      return;
    }
    const radiusX = rand(45, 72) * (Math.random() < .12 ? 1.25 : 1);
    rocks.push({
      x: W + 120, y: rand(140, H - 155), rx: radiusX, ry: rand(35, 58),
      seed: rand(0, 100), hit: false, near: false,
      trees: Math.random() < .68 ? Math.floor(rand(1, 4)) : 0
    });
  }

  function spawnRing() {
    rings.push({ x: W + 120, y: rand(145, H - 155), r: 46, phase: rand(0, TAU), passed: false, success: false });
  }

  function resetGame() {
    plane = { x: 285, y: 340, vx: 0, vy: 0, angle: 0, invincible: 0 };
    stars = [];
    rocks = [];
    rings = [];
    particles = [];
    wisps = [];
    elapsed = 0;
    distance = 0;
    bonus = 0;
    score = 0;
    level = 1;
    lives = 3;
    combo = 1;
    ringsFlown = 0;
    starsFound = 0;
    speed = 260;
    travel = 0;
    rockTimer = 3.2;
    starTimer = .25;
    ringTimer = 2.2;
    trailTimer = 0;
    shake = 0;
    flash = 0;
    spawnStars(790, 330);
    updateHull();
    ui.combo.hidden = true;
    ui.message.classList.remove("show");
    messageTimer = 0;
    syncData();
  }

  function startGame() {
    initAudio();
    resetGame();
    state = "playing";
    paused = false;
    ui.start.hidden = true;
    ui.end.hidden = true;
    ui.pause.hidden = true;
    ui.hud.hidden = false;
    syncData();
    updateHUD();
    sound("start");
    showMessage("顺着风，出发。", 2.2);
  }

  function endGame(reason = "机体受损，滑翔机安全返航。") {
    if (state !== "playing") return;
    state = "end";
    paused = false;
    keys.clear();
    if (windGain && audio) windGain.gain.setTargetAtTime(0, audio.currentTime, .15);
    const isBest = score > bestScore;
    if (isBest) {
      bestScore = score;
      try { localStorage.setItem("twilight-drift-best", String(bestScore)); } catch (_) {}
    }
    ui.hud.hidden = true;
    ui.pause.hidden = true;
    ui.end.hidden = false;
    ui.finalScore.textContent = score.toLocaleString("zh-CN");
    ui.finalDistance.innerHTML = `${Math.floor(distance)}<small>m</small>`;
    ui.finalRings.textContent = ringsFlown;
    ui.finalStars.textContent = starsFound;
    ui.best.textContent = `${bestScore.toLocaleString("zh-CN")} PTS`;
    ui.newBest.hidden = !isBest;
    ui.endReason.textContent = reason;
    syncData();
    sound("end");
  }

  function setPaused(value) {
    if (state !== "playing") return;
    paused = value;
    keys.clear();
    ui.pause.hidden = !paused;
    if (windGain && audio) windGain.gain.setTargetAtTime(paused || muted ? 0 : .1, audio.currentTime, .1);
    if (!paused) lastTime = performance.now();
  }

  function updateHUD() {
    ui.score.textContent = pad(score);
    ui.level.textContent = pad(level, 2);
    ui.distance.textContent = Math.floor(distance);
    ui.combo.hidden = combo <= 1;
    ui.comboValue.textContent = `×${combo}`;
  }

  function hitPlane(obstacle) {
    if (plane.invincible > 0 || state !== "playing") return;
    lives--;
    plane.invincible = 1.75;
    combo = 1;
    shake = 12;
    flash = .5;
    if (obstacle) {
      obstacle.hit = true;
      plane.vy = plane.y < obstacle.y ? -280 : 280;
      burst(plane.x + 20, plane.y, "#f0806c", 24, 240);
    } else {
      plane.vy = -300;
      burst(plane.x, H - 75, "#f4d6ba", 18, 180);
    }
    updateHull();
    sound("hit");
    if (lives <= 0) {
      endGame(obstacle && obstacle.kind === "storm" ? "风暴折断了机翼，下次绕开雷云吧。" : "机体受损，滑翔机安全返航。");
    } else {
      showMessage(`机体受损 · 还剩 ${lives} 格`, 1.7);
    }
  }

  function collectRing(ring) {
    ring.passed = true;
    ring.success = true;
    ringsFlown++;
    const award = 100 * combo;
    bonus += award;
    burst(plane.x + 15, plane.y, "#f6cd83", 28, 210);
    sound("ring");
    showMessage(combo > 1 ? `风环连击 ×${combo}  +${award}` : `穿越风环  +${award}`, 1.6);
    combo = Math.min(5, combo + 1);
  }

  function updateGame(dt) {
    elapsed += dt;
    const nextLevel = Math.min(9, 1 + Math.floor(elapsed / 18));
    if (nextLevel !== level) {
      level = nextLevel;
      sound("level");
      showMessage(`气流等级 ${level} · 风速提升`, 2.2);
    }
    speed = 260 + (level - 1) * 25;
    travel += speed * dt;
    distance += speed * dt * .1;
    score = Math.floor(distance) + bonus;

    const vertical = (keys.has("ArrowDown") ? 1 : 0) - (keys.has("ArrowUp") ? 1 : 0);
    const horizontal = (keys.has("ArrowRight") ? 1 : 0) - (keys.has("ArrowLeft") ? 1 : 0);
    plane.vy += (vertical * 890 + 32) * dt;
    plane.vy *= Math.exp(-3.25 * dt);
    plane.vy = clamp(plane.vy, -350, 370);
    plane.vx += horizontal * 760 * dt;
    plane.vx *= Math.exp(-4 * dt);
    plane.vx = clamp(plane.vx, -220, 220);
    plane.y += plane.vy * dt;
    plane.x += plane.vx * dt;
    if (plane.x < 145 || plane.x > 525) {
      plane.x = clamp(plane.x, 145, 525);
      plane.vx *= -.2;
    }
    if (plane.y < 72) {
      plane.y = 72;
      plane.vy = Math.max(45, -plane.vy * .25);
    }
    if (plane.y > H - 75) {
      plane.y = H - 75;
      hitPlane(null);
    }
    plane.angle = lerp(plane.angle, clamp(plane.vy / 520, -.48, .52), 1 - Math.exp(-7 * dt));
    plane.invincible = Math.max(0, plane.invincible - dt);

    trailTimer -= dt;
    if (trailTimer <= 0) {
      trailTimer = .035;
      particles.push({
        x: plane.x - 38, y: plane.y + rand(-3, 3), vx: -35, vy: rand(-4, 4),
        life: .6, maxLife: .6, size: rand(1, 2.6), color: "#f8dfb3", shape: "dot", trail: true
      });
    }

    rockTimer -= dt;
    if (rockTimer <= 0) {
      spawnRock();
      rockTimer = rand(2.15, 2.85) * Math.max(.58, 1 - (level - 1) * .052);
    }
    starTimer -= dt;
    if (starTimer <= 0) {
      spawnStars();
      starTimer = rand(2.6, 3.6);
    }
    ringTimer -= dt;
    if (ringTimer <= 0) {
      spawnRing();
      ringTimer = rand(6.2, 7.8) * Math.max(.82, 1 - (level - 1) * .025);
    }

    for (const star of stars) {
      star.x -= speed * dt;
      star.phase += dt * 3;
      if (!star.collected && Math.hypot(star.x - plane.x, star.y - plane.y) < 34) {
        star.collected = true;
        starsFound++;
        bonus += 25;
        burst(star.x, star.y, "#ffe5a8", 10, 110);
        sound("star");
      }
    }
    stars = stars.filter(star => star.x > -60 && !star.collected);

    for (const ring of rings) {
      const previousX = ring.x;
      ring.x -= speed * dt;
      ring.phase += dt;
      if (!ring.passed && previousX >= plane.x && ring.x < plane.x) {
        if (Math.abs(ring.y - plane.y) < ring.r - 7) {
          collectRing(ring);
        } else {
          ring.passed = true;
          if (combo > 1) showMessage("错过风环 · 连击重置", 1.5);
          combo = 1;
        }
      }
    }
    rings = rings.filter(ring => ring.x > -100);

    for (const rock of rocks) {
      rock.x -= speed * dt;
      if (!rock.hit && plane.invincible <= 0) {
        const dx = (rock.x - plane.x) / (rock.rx + 20);
        const dy = (rock.y - plane.y) / (rock.ry + 14);
        if (dx * dx + dy * dy < 1) hitPlane(rock);
      }
      if (!rock.near && rock.x < plane.x) {
        rock.near = true;
        if (!rock.hit && Math.abs(rock.y - plane.y) < rock.ry + 72) {
          bonus += 15;
          showMessage("惊险掠过  +15", 1.1);
        }
      }
    }
    rocks = rocks.filter(rock => rock.x > -160 && !rock.hit);

    for (const storm of wisps) {
      storm.x -= speed * 1.04 * dt;
      storm.phase += dt * 2;
      storm.y += Math.sin(storm.phase) * 8 * dt;
      if (!storm.hit && plane.invincible <= 0 && Math.hypot(storm.x - plane.x, storm.y - plane.y) < storm.r + 17) {
        hitPlane(storm);
      }
    }
    wisps = wisps.filter(storm => storm.x > -120 && !storm.hit);

    for (const p of particles) {
      p.life -= dt;
      p.x += (p.vx - (p.trail ? speed * .18 : speed * .08)) * dt;
      p.y += p.vy * dt;
      p.vx *= Math.exp(-1.4 * dt);
      p.vy *= Math.exp(-1.4 * dt);
      if (!p.trail) p.vy += 25 * dt;
    }
    particles = particles.filter(p => p.life > 0);

    if (messageTimer > 0) {
      messageTimer -= dt;
      if (messageTimer <= 0) ui.message.classList.remove("show");
    }
    shake = Math.max(0, shake - 35 * dt);
    flash = Math.max(0, flash - 1.6 * dt);
    if (windGain && audio) windGain.gain.setTargetAtTime(muted ? 0 : .09 + level * .008, audio.currentTime, .2);
    updateHUD();
    syncData();
  }

  function drawBackground(t, offset) {
    const gradient = ctx.createLinearGradient(0, 0, 0, H);
    gradient.addColorStop(0, "#14213b");
    gradient.addColorStop(.43, "#574e6b");
    gradient.addColorStop(.76, "#ba7c79");
    gradient.addColorStop(1, "#e8ae87");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, W, H);

    const glow = ctx.createRadialGradient(970, 220, 20, 970, 220, 450);
    glow.addColorStop(0, "rgba(255,214,159,.18)");
    glow.addColorStop(1, "rgba(255,190,144,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(500, 0, 780, 650);

    for (const star of skyStars) {
      const x = (star.x - offset * .009 + W * 2) % W;
      const alpha = star.a * (.7 + Math.sin(t * .7 + star.x) * .3);
      ctx.fillStyle = `rgba(255,239,207,${alpha})`;
      ctx.beginPath();
      ctx.arc(x, star.y, star.r, 0, TAU);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(1015, 142);
    const moonGlow = ctx.createRadialGradient(0, 0, 20, 0, 0, 105);
    moonGlow.addColorStop(0, "rgba(255,236,192,.15)");
    moonGlow.addColorStop(1, "rgba(255,236,192,0)");
    ctx.fillStyle = moonGlow;
    ctx.fillRect(-110, -110, 220, 220);
    ctx.fillStyle = "#f6dfb7";
    ctx.beginPath();
    ctx.arc(0, 0, 41, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "rgba(153,128,128,.12)";
    ctx.beginPath(); ctx.arc(-12, -8, 8, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(13, 12, 11, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(15, -16, 5, 0, TAU); ctx.fill();
    ctx.restore();

    for (const cloud of cloudSeeds) {
      const x = ((cloud.x - offset * .035 + 200) % (W + 400) + W + 400) % (W + 400) - 200;
      ctx.fillStyle = `rgba(255,221,202,${cloud.a})`;
      ctx.beginPath();
      ctx.ellipse(x, cloud.y, cloud.w, 10, -.05, 0, TAU);
      ctx.ellipse(x + cloud.w * .35, cloud.y - 9, cloud.w * .5, 12, 0, 0, TAU);
      ctx.fill();
    }

    drawMountainLayer(offset * .06, 465, 78, "#55516a", .013);
    drawMountainLayer(offset * .12, 530, 112, "#41455d", .018);
    drawMountainLayer(offset * .22, 602, 128, "#303a50", .025);

    const haze = ctx.createLinearGradient(0, 420, 0, 650);
    haze.addColorStop(0, "rgba(242,180,151,0)");
    haze.addColorStop(.5, "rgba(242,180,151,.09)");
    haze.addColorStop(1, "rgba(242,180,151,0)");
    ctx.fillStyle = haze;
    ctx.fillRect(0, 420, W, 230);
    drawCloudSea(offset, t);
  }

  function drawMountainLayer(offset, base, amplitude, color, frequency) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W + 20; x += 20) {
      const n = Math.sin((x + offset) * frequency) * .48
        + Math.sin((x + offset) * frequency * .43 + 2) * .32
        + Math.sin((x + offset) * frequency * 1.9 + 5) * .2;
      const y = base - (n + 1) * amplitude;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
  }

  function drawCloudSea(offset, t) {
    const layers = [
      { y: 660, color: "rgba(195,157,160,.5)", speed: .32, size: 130 },
      { y: 700, color: "#d5aaa5", speed: .55, size: 170 }
    ];
    for (const layer of layers) {
      ctx.fillStyle = layer.color;
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (let x = -40; x <= W + 40; x += 30) {
        const y = layer.y + Math.sin((x + offset * layer.speed) * .012) * 20
          + Math.sin((x + offset * layer.speed) * .025 + t * .1) * 8;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawStar(star) {
    const pulse = 1 + Math.sin(star.phase) * .12;
    ctx.save();
    ctx.translate(star.x, star.y);
    ctx.scale(pulse, pulse);
    ctx.rotate(star.phase * .12);
    ctx.shadowColor = "#ffdda0";
    ctx.shadowBlur = 15;
    ctx.fillStyle = "#ffe6aa";
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const angle = -Math.PI / 2 + i * Math.PI / 4;
      const radius = i % 2 === 0 ? 10 : 3.2;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(255,255,240,.9)";
    ctx.beginPath(); ctx.arc(0, 0, 2, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function drawRing(ring, demo = false) {
    const fade = ring.passed && !ring.success ? .22 : 1;
    const pulse = Math.sin(ring.phase * 2) * 2;
    ctx.save();
    ctx.translate(ring.x, ring.y);
    ctx.globalAlpha = fade;
    ctx.shadowColor = "#f8cf84";
    ctx.shadowBlur = demo ? 25 : 16;
    ctx.strokeStyle = ring.success ? "rgba(255,240,185,.5)" : "#f4cf8c";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 0, 19 + pulse * .15, ring.r + pulse, 0, 0, TAU);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "rgba(255,239,196,.32)";
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(5, 0, 23, ring.r + 7 + pulse, 0, 0, TAU); ctx.stroke();
    for (let i = 0; i < 4; i++) {
      const a = ring.phase * .35 + i * Math.PI / 2;
      ctx.fillStyle = "#fff0c7";
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 20, Math.sin(a) * (ring.r + 1), 2.2, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawRock(rock) {
    ctx.save();
    ctx.translate(rock.x, rock.y);
    const s = rock.seed;
    ctx.fillStyle = "#273449";
    ctx.beginPath();
    ctx.moveTo(-rock.rx, -8);
    ctx.quadraticCurveTo(-rock.rx * .8, -rock.ry, -rock.rx * .25, -rock.ry * .88);
    ctx.quadraticCurveTo(rock.rx * .35, -rock.ry * 1.08, rock.rx, -8);
    ctx.lineTo(rock.rx * .65, rock.ry * .25);
    ctx.lineTo(rock.rx * .3, rock.ry * .62);
    ctx.lineTo(rock.rx * .08, rock.ry * 1.3);
    ctx.lineTo(-rock.rx * .22, rock.ry * .68);
    ctx.lineTo(-rock.rx * .63, rock.ry * .38);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#394457";
    ctx.beginPath();
    ctx.moveTo(-rock.rx * .82, -12);
    ctx.lineTo(-rock.rx * .2, -rock.ry * .65);
    ctx.lineTo(rock.rx * .12, rock.ry * .82);
    ctx.lineTo(-rock.rx * .25, rock.ry * .65);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#7a7a72";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-rock.rx * .82, -13);
    ctx.quadraticCurveTo(0, -rock.ry - 5, rock.rx * .82, -12);
    ctx.stroke();
    ctx.strokeStyle = "#a09a7e";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-rock.rx * .75, -17);
    ctx.quadraticCurveTo(0, -rock.ry - 8, rock.rx * .68, -16);
    ctx.stroke();

    for (let i = 0; i < rock.trees; i++) {
      const tx = (i - (rock.trees - 1) / 2) * 24 + Math.sin(s + i) * 5;
      const ty = -rock.ry * .83 - Math.abs(tx) * .12;
      ctx.strokeStyle = "#172b35";
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx, ty - 21); ctx.stroke();
      ctx.fillStyle = "#29464a";
      ctx.beginPath();
      ctx.moveTo(tx, ty - 40); ctx.lineTo(tx - 12, ty - 14); ctx.lineTo(tx + 12, ty - 14); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#3e5b54";
      ctx.beginPath();
      ctx.moveTo(tx - 1, ty - 38); ctx.lineTo(tx - 10, ty - 17); ctx.lineTo(tx + 2, ty - 17); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  function drawStorm(storm) {
    ctx.save();
    ctx.translate(storm.x, storm.y);
    const pulse = Math.sin(storm.phase * 2) * 2;
    ctx.shadowColor = "rgba(153,175,224,.4)";
    ctx.shadowBlur = 20;
    ctx.fillStyle = "#394258";
    ctx.beginPath();
    ctx.arc(-28, 4, 25 + pulse, 0, TAU);
    ctx.arc(-5, -13, 34, 0, TAU);
    ctx.arc(27, 1, 27 - pulse, 0, TAU);
    ctx.arc(2, 14, 34, 0, TAU);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "#f5ce83";
    ctx.lineWidth = 3;
    ctx.lineJoin = "round";
    const flicker = Math.sin(storm.phase * 8) > -.45 ? 1 : .25;
    ctx.globalAlpha = flicker;
    ctx.beginPath();
    ctx.moveTo(5, 22); ctx.lineTo(-5, 43); ctx.lineTo(6, 40); ctx.lineTo(-3, 62);
    ctx.stroke();
    ctx.restore();
  }

  function drawParticles() {
    for (const p of particles) {
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha * (p.trail ? .55 : 1);
      ctx.fillStyle = p.color;
      ctx.translate(p.x, p.y);
      if (p.shape === "diamond") {
        ctx.rotate(Math.PI / 4);
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
      } else {
        ctx.beginPath(); ctx.arc(0, 0, p.size * alpha, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawPlane(p, demo = false) {
    if (!p) return;
    if (p.invincible > 0 && Math.floor(p.invincible * 12) % 2 === 0) ctx.globalAlpha = .4;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle || 0);
    if (demo) ctx.scale(1.22, 1.22);

    ctx.strokeStyle = "rgba(248,222,179,.22)";
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(-47, 3); ctx.bezierCurveTo(-80, 8, -105, -4, -138, 3); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-44, 9); ctx.bezierCurveTo(-75, 16, -92, 7, -119, 13); ctx.stroke();

    ctx.fillStyle = "#d9695e";
    ctx.beginPath();
    ctx.moveTo(-37, -3); ctx.lineTo(-53, -23); ctx.lineTo(-42, -25); ctx.lineTo(-20, -7); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#f2d6ae";
    ctx.beginPath();
    ctx.moveTo(-38, 0); ctx.lineTo(-53, 14); ctx.lineTo(-39, 13); ctx.lineTo(-17, 3); ctx.closePath(); ctx.fill();

    ctx.fillStyle = "#f5e5c7";
    ctx.strokeStyle = "rgba(32,42,57,.45)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-43, 2);
    ctx.bezierCurveTo(-22, -9, 20, -10, 44, -1);
    ctx.quadraticCurveTo(51, 3, 41, 8);
    ctx.bezierCurveTo(12, 15, -24, 13, -43, 2);
    ctx.closePath(); ctx.fill(); ctx.stroke();

    ctx.fillStyle = "#df7163";
    ctx.beginPath();
    ctx.moveTo(-24, 1); ctx.quadraticCurveTo(13, -5, 43, 1); ctx.quadraticCurveTo(47, 4, 40, 7);
    ctx.quadraticCurveTo(4, 10, -24, 5); ctx.closePath(); ctx.fill();

    ctx.fillStyle = "#fff0d2";
    ctx.strokeStyle = "rgba(36,45,61,.38)";
    ctx.beginPath();
    ctx.moveTo(-24, -4); ctx.lineTo(-2, -25); ctx.lineTo(19, -24); ctx.lineTo(9, -4); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#d4bda6";
    ctx.beginPath(); ctx.moveTo(-7, 7); ctx.lineTo(10, 24); ctx.lineTo(27, 22); ctx.lineTo(13, 5); ctx.closePath(); ctx.fill();

    ctx.fillStyle = "#263c50";
    ctx.beginPath();
    ctx.moveTo(3, -7); ctx.quadraticCurveTo(12, -23, 25, -8); ctx.lineTo(27, -4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#80a8ae";
    ctx.beginPath();
    ctx.moveTo(8, -9); ctx.quadraticCurveTo(14, -18, 20, -10); ctx.lineTo(21, -7); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(255,244,218,.65)";
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(12, -14); ctx.lineTo(16, -10); ctx.stroke();

    ctx.strokeStyle = "#2a3446";
    ctx.lineWidth = 2;
    const prop = visualTime * 35;
    ctx.beginPath();
    ctx.moveTo(46, -10 * Math.sin(prop)); ctx.lineTo(46, 14 * Math.sin(prop)); ctx.stroke();
    ctx.fillStyle = "#f3cd84";
    ctx.beginPath(); ctx.arc(44, 2, 3, 0, TAU); ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function drawVignette() {
    const vignette = ctx.createRadialGradient(W / 2, H / 2, 220, W / 2, H / 2, 760);
    vignette.addColorStop(.5, "rgba(7,15,29,0)");
    vignette.addColorStop(1, "rgba(7,15,29,.28)");
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, W, H);
    if (flash > 0) {
      ctx.fillStyle = `rgba(240,108,94,${flash * .28})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  function render() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    if (shake > 0) ctx.translate(rand(-shake, shake), rand(-shake, shake));
    drawBackground(visualTime, travel);

    if (state === "start") {
      const demoPlane = { x: 845 + Math.sin(visualTime * .65) * 18, y: 330 + Math.sin(visualTime * 1.05) * 22, angle: Math.sin(visualTime * 1.05) * .06 };
      drawRing({ x: 1065, y: 323, r: 65, phase: visualTime, passed: false, success: false }, true);
      drawStar({ x: 730, y: 255 + Math.sin(visualTime) * 8, phase: visualTime * 2 });
      drawStar({ x: 795, y: 220 + Math.sin(visualTime + 1) * 7, phase: visualTime * 2 + 2 });
      drawStar({ x: 875, y: 245 + Math.sin(visualTime + 2) * 6, phase: visualTime * 2 + 4 });
      drawPlane(demoPlane, true);
      ctx.fillStyle = "rgba(255,238,205,.5)";
      ctx.font = "11px Georgia, serif";
      ctx.letterSpacing = "3px";
      ctx.fillText("THE SKY IS CALLING", 760, 465);
    } else {
      for (const ring of rings) drawRing(ring);
      for (const star of stars) drawStar(star);
      for (const rock of rocks) drawRock(rock);
      for (const storm of wisps) drawStorm(storm);
      drawParticles();
      drawPlane(plane);
    }
    drawVignette();
    ctx.restore();
  }

  function frame(now) {
    const dt = Math.min((now - lastTime) / 1000, .045);
    lastTime = now;
    if (!paused) {
      visualTime += dt;
      if (state === "playing") updateGame(dt);
      else if (state === "start") travel += 18 * dt;
      else {
        for (const p of particles) {
          p.life -= dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
        }
        particles = particles.filter(p => p.life > 0);
      }
    }
    render();
    requestAnimationFrame(frame);
  }

  function handleKeyDown(event) {
    const controlled = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "Enter"];
    if (controlled.includes(event.code)) event.preventDefault();
    if (event.code === "KeyM" && !event.repeat) {
      toggleMute();
      return;
    }
    if ((event.code === "KeyP" || event.code === "Escape") && state === "playing" && !event.repeat) {
      event.preventDefault();
      setPaused(!paused);
      return;
    }
    if (paused) return;
    if ((event.code === "Space" || event.code === "Enter") && !event.repeat) {
      if (state === "start" || state === "end") startGame();
      return;
    }
    if (state === "playing") keys.add(event.code);
  }

  document.addEventListener("keydown", handleKeyDown, { passive: false });
  document.addEventListener("keyup", event => keys.delete(event.code));
  window.addEventListener("blur", () => { if (state === "playing" && !paused) setPaused(true); });
  document.addEventListener("visibilitychange", () => { if (document.hidden && state === "playing") setPaused(true); });
  $("start-button").addEventListener("click", startGame);
  $("restart-button").addEventListener("click", startGame);
  $("resume-button").addEventListener("click", () => setPaused(false));
  ui.mute.addEventListener("click", toggleMute);

  syncData();
  requestAnimationFrame(frame);
})();
