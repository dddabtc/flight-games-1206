/* 纸飞机 · 墨水航线 —— 原创离线浏览器飞行游戏（无外部素材，无网络请求） */
(function () {
  'use strict';

  // ============================================================ DOM
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const body = document.body;
  const $ = (id) => document.getElementById(id);
  const ui = {
    start: $('start-screen'), end: $('end-screen'), pause: $('pause-screen'),
    finalScore: $('final-score'), finalLevel: $('final-level'), finalTime: $('final-time'),
    best: $('best-score'), startBest: $('start-best'), newRecord: $('new-record')
  };

  // ============================================================ 常量
  const FONT = '"PingFang SC","Microsoft YaHei","Noto Sans SC","Hiragino Sans GB",Helvetica,Arial,sans-serif';
  const INK = '#23213a';
  const LEVEL_DURATION = 20;       // 每关持续秒数
  const MAX_LIVES = 3;
  const LEVEL_NOTES = ['', '起飞！', '墨水开始变浓', '墨线出现了', '墨渍开始漂浮', '风越来越急', '墨渍成群', '笔尖在颤抖', '纸都快透了', '你还在飞？！'];

  // ============================================================ 工具
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const TAU = Math.PI * 2;
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function roundRect(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // ============================================================ 画布尺寸 / 纸张纹理
  let W = 0, H = 0, DPR = 1, paperPattern = null;
  function buildPaper() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const img = g.createImageData(128, 128);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 150 + Math.random() * 90;
      img.data[i] = v; img.data[i + 1] = v - 6; img.data[i + 2] = v - 20;
      img.data[i + 3] = Math.random() < 0.55 ? 0 : 26;
    }
    g.putImageData(img, 0, 0);
    paperPattern = ctx.createPattern(c, 'repeat');
  }
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.floor(W * DPR); canvas.height = Math.floor(H * DPR);
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    buildPaper();
  }
  window.addEventListener('resize', resize);
  resize();

  // ============================================================ 程序化音效
  const Sound = {
    ac: null, muted: false,
    ensure() {
      if (!this.ac) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) { try { this.ac = new AC(); } catch (e) { this.ac = null; } }
      }
      if (this.ac && this.ac.state === 'suspended') this.ac.resume().catch(() => {});
    },
    tone(freq, dur, type, vol, slideTo, delay) {
      if (!this.ac || this.muted) return;
      const t = this.ac.currentTime + (delay || 0);
      const o = this.ac.createOscillator(), g = this.ac.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol || 0.08, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.ac.destination);
      o.start(t); o.stop(t + dur + 0.05);
    },
    noise(dur, vol) {
      if (!this.ac || this.muted) return;
      const n = Math.floor(this.ac.sampleRate * dur);
      const buf = this.ac.createBuffer(1, n, this.ac.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
      const s = this.ac.createBufferSource(); s.buffer = buf;
      const f = this.ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
      const g = this.ac.createGain(); g.gain.value = vol || 0.15;
      s.connect(f); f.connect(g); g.connect(this.ac.destination);
      s.start();
    },
    star() { this.tone(880, 0.1, 'triangle', 0.07, 1320); this.tone(1320, 0.16, 'sine', 0.05, 1760, 0.06); },
    gold() { [880, 1108, 1318, 1760].forEach((f, i) => this.tone(f, 0.14, 'triangle', 0.06, null, i * 0.07)); },
    hit() { this.noise(0.3, 0.25); this.tone(180, 0.35, 'sawtooth', 0.09, 50); },
    crash() { this.noise(0.6, 0.3); this.tone(300, 0.9, 'sawtooth', 0.08, 40); },
    life() { this.tone(523, 0.1, 'sine', 0.08, 784); this.tone(784, 0.18, 'sine', 0.06, 1046, 0.09); },
    levelUp() { [523, 659, 784].forEach((f, i) => this.tone(f, 0.14, 'square', 0.045, null, i * 0.1)); },
    start() { this.tone(440, 0.12, 'triangle', 0.06, 880); },
    near() { this.tone(1200, 0.05, 'sine', 0.03, 1500); }
  };

  // ============================================================ 游戏状态
  const G = {
    mode: 'start',            // start | playing | end
    paused: false,
    t: 0, levelT: 0, score: 0, level: 1, lives: MAX_LIVES,
    best: 0, speed: 60, energy: 100, boosting: false,
    shake: 0, invuln: 0, dying: 0, endAt: 0,
    banner: null,
    obstacles: [], stars: [], items: [], particles: [], texts: [], trail: [], streaks: [],
    spawnT: 1.4, starT: 0.9, itemT: 12, lastSpawnAt: 0, safeY: 300,
    scroll: 0, trailTick: 0,
    plane: { x: 0, y: 0, vx: 0, vy: 0, angle: 0, r: 15 }
  };
  try { G.best = parseInt(localStorage.getItem('paperplane.best') || '0', 10) || 0; } catch (e) { /* ignore */ }

  const keys = { up: false, down: false, left: false, right: false, boost: false };

  // ============================================================ 背景
  const bg = { clouds: [], birds: [], sunPts: null };
  function initBg() {
    bg.clouds = []; bg.birds = [];
    for (let i = 0; i < 7; i++) {
      bg.clouds.push({ x: rand(0, W), y: rand(40, H * 0.5), s: rand(0.7, 1.5), seed: (Math.random() * 1e9) | 0, pts: null });
    }
    for (let i = 0; i < 4; i++) bg.birds.push({ x: rand(0, W), y: rand(50, H * 0.4), s: rand(0.8, 1.3), ph: rand(0, TAU) });
    bg.sunPts = makeBlob(34, 99, 14, 0.1);
  }
  function resetCloud(c) {
    c.x = W + 160; c.y = rand(40, H * 0.5); c.s = rand(0.7, 1.5);
    c.seed = (Math.random() * 1e9) | 0; c.pts = null;
  }

  // 有机 blob 形状（墨渍 / 云 / 太阳）
  function makeBlob(r, seed, n, irr, sx, sy) {
    const rng = mulberry32(seed); const pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const rr = r * (1 - irr / 2 + rng() * irr);
      pts.push([Math.cos(a) * rr * (sx || 1), Math.sin(a) * rr * (sy || 1)]);
    }
    return pts;
  }
  function blobPath(pts, cx, cy, rot) {
    const n = pts.length, c = Math.cos(rot || 0), s = Math.sin(rot || 0);
    const P = (i) => { const p = pts[(i + n) % n]; return [cx + p[0] * c - p[1] * s, cy + p[0] * s + p[1] * c]; };
    ctx.beginPath();
    const m = P(-1), p0 = P(0);
    ctx.moveTo((m[0] + p0[0]) / 2, (m[1] + p0[1]) / 2);
    for (let i = 0; i < n; i++) {
      const p = P(i), q = P(i + 1);
      ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
    }
    ctx.closePath();
  }

  // ============================================================ 流程控制
  function show(el, on) { el.classList.toggle('hidden', !on); }

  function startGame() {
    Object.assign(G, {
      mode: 'playing', paused: false, t: 0, levelT: 0, score: 0, level: 1, lives: MAX_LIVES,
      speed: 240, energy: 100, boosting: false, shake: 0, invuln: 0, dying: 0,
      obstacles: [], stars: [], items: [], particles: [], texts: [], trail: [], streaks: [],
      spawnT: 1.5, starT: 0.9, itemT: 12, lastSpawnAt: 0, safeY: H / 2, trailTick: 0
    });
    const p = G.plane;
    p.x = W * 0.25; p.y = H / 2; p.vx = 0; p.vy = 0; p.angle = 0;
    G.trail.push(planeTail(p));
    show(ui.start, false); show(ui.end, false); show(ui.pause, false);
    G.banner = { text: '第 1 关', sub: LEVEL_NOTES[1], t: 2, max: 2 };
    Sound.ensure(); Sound.start();
  }

  function endGame() {
    G.mode = 'end';
    G.endAt = performance.now();
    G.boosting = false;
    const sc = Math.floor(G.score);
    const isRecord = sc > G.best;
    if (isRecord) {
      G.best = sc;
      try { localStorage.setItem('paperplane.best', String(sc)); } catch (e) { /* ignore */ }
    }
    ui.finalScore.textContent = String(sc);
    ui.finalLevel.textContent = String(G.level);
    ui.finalTime.textContent = String(Math.floor(G.t));
    ui.best.textContent = String(G.best);
    ui.newRecord.classList.toggle('gone', !isRecord);
    show(ui.end, true);
  }

  function togglePause() {
    if (G.mode !== 'playing') return;
    G.paused = !G.paused;
    show(ui.pause, G.paused);
  }

  function levelUp() {
    G.level++;
    G.score += 30;
    G.banner = { text: '第 ' + G.level + ' 关', sub: LEVEL_NOTES[Math.min(G.level, LEVEL_NOTES.length - 1)], t: 2.2, max: 2.2 };
    addText(G.plane.x, G.plane.y - 50, '过关 +30', '#2e7d32', 18);
    Sound.levelUp();
  }

  // ============================================================ 生成
  function makeDrops(r) {
    const drops = []; const n = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), d = r * rand(1.15, 1.6);
      drops.push([Math.cos(a) * d, Math.sin(a) * d * 0.9, rand(2, 5)]);
    }
    return drops;
  }
  function makeBlot(x, y, r) {
    return {
      type: 'blot', x, y, baseY: y, r,
      pts: makeBlob(r, (Math.random() * 1e9) | 0, 11, 0.45),
      drops: makeDrops(r), rot: rand(0, TAU), spin: rand(-0.4, 0.4),
      bob: 0, ph: rand(0, TAU), passed: false, minD: 1e9
    };
  }
  function spawnObstacle() {
    const elapsed = Math.max(0.3, G.t - G.lastSpawnAt);
    G.lastSpawnAt = G.t;
    const reach = 470 * elapsed * 0.75;                 // 保证新的安全位置在可达范围内
    let ny = clamp(G.safeY + rand(-reach, reach), 70, H - 70);
    const x = W + 80;
    const wallChance = G.level >= 3 ? Math.min(0.35, 0.08 + G.level * 0.04) : 0;
    if (Math.random() < wallChance) {
      const gap = Math.max(150, 300 - G.level * 12);
      ny = clamp(ny, gap / 2 + 30, H - gap / 2 - 30);
      G.obstacles.push({ type: 'wall', x, y: ny, gapY: ny, gap, th: rand(26, 36), seed: rand(0, 100), passed: true, minD: 1e9 });
    } else {
      const r = rand(17, 26 + Math.min(G.level, 10) * 1.5);
      const side = Math.random() < 0.5 ? -1 : 1;
      let y = ny + side * (r + 60 + rand(0, 150));
      if (y < 40 || y > H - 40) y = ny - side * (r + 60 + rand(0, 150));
      y = clamp(y, 40, H - 40);
      if (Math.abs(y - ny) < r + 45) {
        y = ny < H / 2 ? ny + r + 60 : ny - r - 60;
        y = clamp(y, 40, H - 40);
      }
      const o = makeBlot(x, y, r);
      if (G.level >= 4 && Math.random() < 0.35) o.bob = rand(12, 22);
      G.obstacles.push(o);
      // 高关卡：安全航道另一侧再来一颗
      if (G.level >= 5 && Math.random() < 0.35) {
        const r2 = rand(15, 24);
        let y2 = ny - Math.sign(y - ny || 1) * (r2 + 60 + rand(0, 90));
        if (y2 > 40 && y2 < H - 40 && Math.abs(y2 - ny) > r2 + 45) {
          const o2 = makeBlot(x + rand(-10, 10), y2, r2);
          if (G.level >= 6 && Math.random() < 0.4) o2.bob = rand(10, 18);
          G.obstacles.push(o2);
        }
      }
    }
    G.safeY = ny;
  }
  function spawnStar() {
    const onLane = Math.random() < 0.55;
    let y = onLane ? G.safeY + rand(-30, 30) : rand(60, H - 60);
    for (const o of G.obstacles) {
      if (o.x > W - 40 && Math.abs(o.y - y) < o.r + 40) {
        y = o.y < H / 2 ? o.y + o.r + 70 : o.y - o.r - 70;
      }
    }
    y = clamp(y, 50, H - 50);
    G.stars.push({ x: W + 60, y, r: 13, rot: rand(0, TAU), ph: rand(0, TAU), gold: Math.random() < 0.12, got: false });
  }
  function spawnItem() {
    G.items.push({ x: W + 60, y: rand(70, H - 70), ph: rand(0, TAU), got: false });
  }
  function spawnTimers(dt) {
    G.spawnT -= dt; G.starT -= dt; G.itemT -= dt;
    if (G.spawnT <= 0) {
      const interval = Math.max(0.45, 1.2 - (G.level - 1) * 0.1);
      G.spawnT = interval * rand(0.75, 1.25);
      spawnObstacle();
    }
    if (G.starT <= 0) { G.starT = rand(1.4, 2.4); spawnStar(); }
    if (G.itemT <= 0) { G.itemT = rand(10, 16); if (G.lives < MAX_LIVES) spawnItem(); }
  }

  // ============================================================ 粒子 / 飘字
  function splash(x, y, n, color, g) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), sp = rand(60, 320);
      G.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, life: rand(0.4, 0.9), max: 0.9, r: rand(2, 6), color: color || INK, g: g == null ? 500 : g, follow: 0.5 });
    }
  }
  function sparkle(x, y, n, color) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), sp = rand(40, 180);
      G.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(0.3, 0.7), max: 0.7, r: rand(1.5, 3.5), color, g: 0, follow: 0.3 });
    }
  }
  function addText(x, y, text, color, size) {
    G.texts.push({ x, y, text, color, size, life: 0.9, max: 0.9 });
  }

  // ============================================================ 事件
  function onHit() {
    const p = G.plane;
    G.lives--; G.invuln = 1.8; G.shake = 1;
    splash(p.x, p.y, 28, INK);
    if (G.lives <= 0) {
      G.dying = 1.1; G.invuln = 0;
      splash(p.x, p.y, 20, '#f4f1ea', 200);
      addText(p.x, p.y - 40, '湿透了…', INK, 22);
      Sound.crash();
    } else {
      addText(p.x, p.y - 40, G.lives === 1 ? '最后一架了！' : '溅到墨水！剩余 ' + G.lives, INK, 18);
      Sound.hit();
    }
  }
  function collectStar(s) {
    s.got = true;
    const pts = s.gold ? 50 : 20;
    G.score += pts;
    sparkle(s.x, s.y, s.gold ? 18 : 12, s.gold ? '#f59e0b' : '#f7c948');
    addText(s.x, s.y - 20, '+' + pts, s.gold ? '#d97706' : '#b8860b', s.gold ? 24 : 20);
    if (s.gold) Sound.gold(); else Sound.star();
  }
  function collectItem(it) {
    it.got = true;
    G.lives = Math.min(MAX_LIVES, G.lives + 1);
    sparkle(it.x, it.y, 16, '#f5a3b5');
    addText(it.x, it.y - 24, '+1 纸飞机', '#d1557a', 18);
    Sound.life();
  }

  // ============================================================ 碰撞
  function circleRect(cx, cy, r, rx, ry, rw, rh) {
    const nx = clamp(cx, rx, rx + rw), ny = clamp(cy, ry, ry + rh);
    return (cx - nx) * (cx - nx) + (cy - ny) * (cy - ny) < r * r;
  }
  function hitsObstacle(o, p) {
    if (o.type === 'blot') {
      const dx = o.x - p.x, dy = o.y - p.y, rr = o.r * 0.85 + p.r;
      return dx * dx + dy * dy < rr * rr;
    }
    const half = o.th * 0.4;
    if (circleRect(p.x, p.y, p.r, o.x - half, -10, half * 2, o.gapY - o.gap / 2 + 10)) return true;
    return circleRect(p.x, p.y, p.r, o.x - half, o.gapY + o.gap / 2, half * 2, H - o.gapY);
  }

  // ============================================================ 更新
  function planeTail(p) {
    const c = Math.cos(p.angle), s = Math.sin(p.angle);
    return [p.x - 2.2 * 22 * c + 0.3 * 22 * s, p.y - 2.2 * 22 * s - 0.3 * 22 * c];
  }

  function stepWorld(dt, speed, gameplay) {
    const p = G.plane;
    G.scroll += speed * dt;
    for (const c of bg.clouds) { c.x -= speed * 0.22 * dt * c.s; if (c.x < -170) resetCloud(c); }
    for (const b of bg.birds) { b.x -= speed * 0.45 * dt; if (b.x < -40) { b.x = W + 40; b.y = rand(50, H * 0.4); } }

    for (const o of G.obstacles) {
      o.x -= speed * dt;
      if (o.bob) { o.ph += dt * 2.2; o.y = o.baseY + Math.sin(o.ph) * o.bob; }
      if (o.spin) o.rot += o.spin * dt;
      if (gameplay && G.dying <= 0) {
        const d = Math.hypot(o.x - p.x, o.y - p.y);
        if (d < o.minD) o.minD = d;
        if (G.invuln <= 0 && hitsObstacle(o, p)) onHit();
        const half = o.type === 'wall' ? o.th / 2 : o.r;
        if (!o.passed && o.x + half < p.x - p.r) {
          o.passed = true;
          if (o.minD < o.r + p.r + 40 && G.lives > 0) {
            G.score += 5;
            addText(p.x, p.y - 34, '惊险 +5', '#4a6fa5', 15);
            Sound.near();
          }
        }
      }
    }
    G.obstacles = G.obstacles.filter((o) => o.x > -120);

    for (const s of G.stars) {
      s.x -= speed * dt; s.rot += dt * 1.5; s.ph += dt * 3;
      if (gameplay && G.dying <= 0 && Math.hypot(s.x - p.x, s.y - p.y) < s.r + p.r + 8) collectStar(s);
    }
    G.stars = G.stars.filter((s) => s.x > -40 && !s.got);

    for (const it of G.items) {
      it.x -= speed * dt * 0.9; it.ph += dt * 3;
      if (gameplay && G.dying <= 0 && Math.hypot(it.x - p.x, it.y - p.y) < 20 + p.r) collectItem(it);
    }
    G.items = G.items.filter((it) => it.x > -60 && !it.got);

    for (const q of G.trail) q[0] -= speed * dt;
    for (const k of G.streaks) k.x -= speed * 2.2 * dt;
    G.streaks = G.streaks.filter((k) => k.x + k.len > -10);

    for (const q of G.particles) {
      q.life -= dt;
      q.x += (q.vx - speed * q.follow) * dt; q.y += q.vy * dt; q.vy += q.g * dt;
    }
    G.particles = G.particles.filter((q) => q.life > 0);
    for (const t of G.texts) { t.life -= dt; t.y -= 38 * dt; t.x -= speed * 0.3 * dt; }
    G.texts = G.texts.filter((t) => t.life > 0);
  }

  function updatePlaying(dt) {
    G.levelT += dt;
    if (G.levelT >= LEVEL_DURATION) { G.levelT -= LEVEL_DURATION; levelUp(); }

    const base = Math.min(250 + (G.level - 1) * 28, 600);
    const canBoost = keys.boost && G.energy > 0.5 && G.dying <= 0;
    G.boosting = canBoost;
    if (canBoost) G.energy = Math.max(0, G.energy - 38 * dt);
    else G.energy = Math.min(100, G.energy + 20 * dt);
    const target = base * (canBoost ? 1.7 : 1) * (G.dying > 0 ? 0.35 : 1);
    G.speed = lerp(G.speed, target, 1 - Math.pow(0.01, dt));

    const p = G.plane;
    if (G.dying > 0) {
      G.dying -= dt;
      p.vy += 1100 * dt; p.x -= 80 * dt; p.y += p.vy * dt; p.angle += 5 * dt;
      if (Math.random() < 0.4) {
        G.particles.push({ x: p.x, y: p.y, vx: rand(-40, 40), vy: rand(-60, 20), life: 0.6, max: 0.6, r: rand(2, 5), color: '#9aa0b4', g: -80, follow: 0.5 });
      }
      if (G.dying <= 0) { endGame(); return; }
    } else {
      const ax = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
      const ay = (keys.down ? 1 : 0) - (keys.up ? 1 : 0);
      const ACC = 2800, MAXV = 470;
      p.vx += ax * ACC * dt; p.vy += ay * ACC * dt;
      if (!ax) p.vx *= Math.pow(0.004, dt);
      if (!ay) p.vy *= Math.pow(0.004, dt);
      p.vx = clamp(p.vx, -MAXV, MAXV); p.vy = clamp(p.vy, -MAXV, MAXV);
      p.x = clamp(p.x + p.vx * dt, 60, W * 0.72);
      p.y = clamp(p.y + p.vy * dt, 44, H - 44);
      if (p.y <= 44 || p.y >= H - 44) p.vy = 0;
      p.angle = lerp(p.angle, clamp(p.vy * 0.0011, -0.5, 0.5), 1 - Math.pow(0.0005, dt));
      G.invuln = Math.max(0, G.invuln - dt);
    }

    G.score += (12 + (G.level - 1) * 3) * (canBoost ? 2 : 1) * dt;

    G.trail.push(planeTail(p));
    if (G.trail.length > 26) G.trail.shift();
    if (canBoost && Math.random() < 0.7) G.streaks.push({ x: W + 10, y: rand(0, H), len: rand(60, 180) });

    if (G.dying <= 0) spawnTimers(dt);
    stepWorld(dt, G.speed, true);
  }

  function updateAmbient(dt) {
    G.speed = lerp(G.speed, 60, 1 - Math.pow(0.1, dt));
    if (G.mode === 'start') {
      const p = G.plane;
      p.x = lerp(p.x, W * 0.22, 1 - Math.pow(0.1, dt));
      p.y = H * 0.5 + Math.sin(G.t * 1.6) * 14;
      p.angle = Math.cos(G.t * 1.6) * 0.1;
      // 只记录轨迹点，不随世界滚动（形成一条波浪线）
      G.trailTick += dt;
      if (G.trailTick > 0.05) { G.trailTick = 0; G.trail.push(planeTail(p)); if (G.trail.length > 40) G.trail.shift(); }
      stepWorld(dt, 0, false);
      return;
    }
    stepWorld(dt, G.speed, false);
  }

  function update(dt) {
    G.t += dt;
    if (G.mode === 'playing') { if (!G.paused) updatePlaying(dt); }
    else updateAmbient(dt);
    if (G.banner) { G.banner.t -= dt; if (G.banner.t <= 0) G.banner = null; }
    G.shake = Math.max(0, G.shake - dt * 2.5);
  }

  // ============================================================ 绘制
  function drawSun(x, y, t) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(t * 0.5) * 0.05);
    ctx.strokeStyle = '#d1a52b'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6 + t * 0.15, r2 = 56 + (i % 2) * 6;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * 44, Math.sin(a) * 44); ctx.lineTo(Math.cos(a) * r2, Math.sin(a) * r2); ctx.stroke();
    }
    blobPath(bg.sunPts, 0, 0, 0); ctx.fillStyle = '#fbe08a'; ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#b5871f';
    ctx.beginPath(); ctx.arc(-10, -6, 3, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(10, -6, 3, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(0, 2, 12, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    ctx.restore();
  }

  function drawHills(baseY, par, fill, stroke, amp) {
    const off = G.scroll * par;
    ctx.beginPath(); ctx.moveTo(-10, H + 10);
    for (let x = -10; x <= W + 30; x += 18) {
      const wx = x + off;
      const y = baseY - amp * (Math.sin(wx * 0.0045) + 0.5 * Math.sin(wx * 0.011 + 1.7)) - 4 * Math.sin(wx * 0.03 + 0.4);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W + 10, H + 10); ctx.closePath();
    ctx.fillStyle = fill; ctx.fill();
    ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.stroke();
  }

  function drawBackground() {
    ctx.fillStyle = '#f8f4e8'; ctx.fillRect(0, 0, W, H);
    if (paperPattern) { ctx.fillStyle = paperPattern; ctx.fillRect(0, 0, W, H); }
    ctx.strokeStyle = 'rgba(96,130,200,0.22)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let y = 48; y < H; y += 44) { ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(220,90,90,0.45)'; ctx.beginPath(); ctx.moveTo(36.5, 0); ctx.lineTo(36.5, H); ctx.stroke();

    drawSun(W - 96, 92, G.t);

    ctx.strokeStyle = '#5a5870'; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
    for (const b of bg.birds) {
      const f = Math.sin(G.t * 7 + b.ph) * 4 * b.s;
      ctx.beginPath();
      ctx.moveTo(b.x - 11 * b.s, b.y + f);
      ctx.quadraticCurveTo(b.x - 5 * b.s, b.y - 3 * b.s, b.x, b.y);
      ctx.quadraticCurveTo(b.x + 5 * b.s, b.y - 3 * b.s, b.x + 11 * b.s, b.y + f);
      ctx.stroke();
    }

    for (const c of bg.clouds) {
      if (!c.pts) c.pts = makeBlob(34, c.seed, 10, 0.4, 1.9, 1);
      ctx.save(); ctx.translate(c.x, c.y); ctx.scale(c.s, c.s);
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.strokeStyle = 'rgba(120,125,150,0.55)'; ctx.lineWidth = 1.5;
      blobPath(c.pts, 0, 0, 0); ctx.fill(); ctx.stroke();
      ctx.save(); ctx.translate(-28, 8); ctx.scale(0.6, 0.6); blobPath(c.pts, 0, 0, 0); ctx.fill(); ctx.stroke(); ctx.restore();
      ctx.save(); ctx.translate(28, 10); ctx.scale(0.65, 0.65); blobPath(c.pts, 0, 0, 0); ctx.fill(); ctx.stroke(); ctx.restore();
      ctx.restore();
    }

    drawHills(H - 72, 0.35, 'rgba(170,195,165,0.45)', '#8aa58a', 28);
    drawHills(H - 42, 0.55, 'rgba(130,165,125,0.5)', '#6f946c', 22);
  }

  function strokePoly(cx, y0, y1, th, seed) {
    const n = Math.max(2, Math.ceil(Math.abs(y1 - y0) / 18));
    const left = [], right = [];
    for (let i = 0; i <= n; i++) {
      const y = lerp(y0, y1, i / n);
      const w = th * (0.85 + 0.3 * Math.sin(y * 0.07 + seed));
      const off = 4 * Math.sin(y * 0.045 + seed * 1.3) + 2 * Math.sin(y * 0.17 + seed);
      left.push([cx + off - w / 2, y]); right.push([cx + off + w / 2, y]);
    }
    ctx.beginPath();
    ctx.moveTo(left[0][0], left[0][1]);
    for (const q of left) ctx.lineTo(q[0], q[1]);
    const endL = left[left.length - 1], endR = right[right.length - 1];
    const dir = y1 > y0 ? 1 : -1;
    ctx.quadraticCurveTo((endL[0] + endR[0]) / 2 - 2, y1 + 6 * dir, endR[0], endR[1]);
    for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i][0], right[i][1]);
    ctx.closePath(); ctx.fill();
    const tipX = (endL[0] + endR[0]) / 2;
    ctx.beginPath(); ctx.arc(tipX + 3, y1 + 14 * dir, 4, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(cx - th * 0.2, lerp(y0, y1, 0.1)); ctx.lineTo(cx - th * 0.2, lerp(y0, y1, 0.9)); ctx.stroke();
  }

  function drawObstacle(o) {
    ctx.fillStyle = INK;
    if (o.type === 'blot') {
      blobPath(o.pts, o.x, o.y, o.rot); ctx.fill();
      for (const d of o.drops) { ctx.beginPath(); ctx.arc(o.x + d[0], o.y + d[1], d[2], 0, TAU); ctx.fill(); }
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.ellipse(o.x - o.r * 0.3, o.y - o.r * 0.35, o.r * 0.22, o.r * 0.12, -0.6, 0, TAU); ctx.fill();
    } else {
      strokePoly(o.x, 0, o.gapY - o.gap / 2, o.th, o.seed);
      strokePoly(o.x, H, o.gapY + o.gap / 2, o.th, o.seed + 1);
    }
  }

  function starPath(x, y, r, rot) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = rot + i * Math.PI / 5 - Math.PI / 2, rr = i % 2 ? r * 0.45 : r;
      ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    ctx.closePath();
  }
  function drawStar(s) {
    const y = s.y + Math.sin(s.ph) * 5;
    const pulse = 1 + Math.sin(s.ph * 2) * 0.06;
    ctx.strokeStyle = s.gold ? '#d97706' : '#c9a227'; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      const a = s.ph * 0.7 + i * Math.PI / 2, d1 = s.r * 1.6, d2 = s.r * 2.1;
      ctx.globalAlpha = 0.5 + Math.sin(s.ph * 3 + i) * 0.3;
      ctx.beginPath(); ctx.moveTo(s.x + Math.cos(a) * d1, y + Math.sin(a) * d1); ctx.lineTo(s.x + Math.cos(a) * d2, y + Math.sin(a) * d2); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    starPath(s.x + 2, y + 2, s.r * pulse, s.rot); ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fill();
    starPath(s.x, y, s.r * pulse, s.rot);
    ctx.fillStyle = s.gold ? '#f59e0b' : '#f7c948'; ctx.fill();
    ctx.strokeStyle = s.gold ? '#9a4f00' : '#7a5a14'; ctx.lineWidth = 1.5; ctx.lineJoin = 'round'; ctx.stroke();
  }
  function drawEraser(it) {
    const y = it.y + Math.sin(it.ph) * 5;
    ctx.save(); ctx.translate(it.x, y); ctx.rotate(Math.sin(it.ph) * 0.15);
    roundRect(-20, -11, 40, 22, 5); ctx.fillStyle = '#f5a3b5'; ctx.fill();
    ctx.save(); roundRect(-20, -11, 40, 22, 5); ctx.clip(); ctx.fillStyle = '#f7f4ee'; ctx.fillRect(-20, 1, 40, 11); ctx.restore();
    ctx.strokeStyle = '#9c6b78'; ctx.lineWidth = 1.5; roundRect(-20, -11, 40, 22, 5); ctx.stroke();
    ctx.fillStyle = '#a14b63'; ctx.font = '800 9px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('橡皮', 0, -3.5);
    ctx.restore();
  }

  function poly(pts, fill, stroke, s) {
    ctx.beginPath();
    pts.forEach((q, i) => (i ? ctx.lineTo(q[0] * s, q[1] * s) : ctx.moveTo(q[0] * s, q[1] * s)));
    ctx.closePath();
    ctx.fillStyle = fill; ctx.fill();
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.5; ctx.lineJoin = 'round'; ctx.stroke(); }
  }
  function drawPlane(p, alpha) {
    ctx.save(); ctx.globalAlpha = alpha; ctx.translate(p.x, p.y); ctx.rotate(p.angle);
    const s = 22;
    poly([[0, 0], [-2.2, 0.8], [-1.15, -0.1]], '#d7dde8', '#4b4a5a', s);          // 下侧机身
    poly([[-1.15, -0.1], [-2.2, 0.8], [-1.75, 0.15]], '#b9c2d4', null, s);           // 阴影
    poly([[0, 0], [-2.6, -1.45], [-1.15, -0.1]], '#ffffff', '#4b4a5a', s);           // 上侧机翼
    ctx.strokeStyle = '#9aa0b4'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-2.3, -1.28); ctx.stroke();        // 折痕
    ctx.restore();
  }
  function drawTrail() {
    if (G.trail.length < 2) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(90,90,120,0.45)'; ctx.lineWidth = 1.5; ctx.setLineDash([6, 6]);
    ctx.beginPath(); ctx.moveTo(G.trail[0][0], G.trail[0][1]);
    for (const q of G.trail) ctx.lineTo(q[0], q[1]);
    ctx.stroke();
    ctx.restore();
  }

  function drawLifeIcon(x, y, alive) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(-0.2);
    const s = 9;
    poly([[0, 0], [-2.4, -1.4], [-1.1, -0.1]], alive ? '#23213a' : 'rgba(0,0,0,0.1)', null, s);
    poly([[0, 0], [-1.1, -0.1], [-2.1, 0.75]], alive ? '#5a5870' : 'rgba(0,0,0,0.06)', null, s);
    ctx.restore();
  }

  function drawHud() {
    ctx.textBaseline = 'alphabetic';
    // 分数
    ctx.textAlign = 'left';
    ctx.fillStyle = '#8a8699'; ctx.font = '600 13px ' + FONT; ctx.fillText('分数', 60, 40);
    ctx.fillStyle = INK; ctx.font = '800 36px ' + FONT; ctx.fillText(String(Math.floor(G.score)), 60, 76);
    // 关卡徽章 + 进度
    roundRect(60, 90, 92, 28, 14); ctx.fillStyle = INK; ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = '700 14px ' + FONT; ctx.textAlign = 'center'; ctx.fillText('第 ' + G.level + ' 关', 106, 109);
    ctx.fillStyle = 'rgba(0,0,0,0.1)'; ctx.fillRect(60, 124, 92, 4);
    ctx.fillStyle = '#d9534f'; ctx.fillRect(60, 124, 92 * clamp(G.levelT / LEVEL_DURATION, 0, 1), 4);
    // 生命
    ctx.textAlign = 'right'; ctx.fillStyle = '#8a8699'; ctx.font = '600 13px ' + FONT; ctx.fillText('纸飞机', W - 150, 44);
    for (let i = 0; i < MAX_LIVES; i++) drawLifeIcon(W - 130 + i * 36, 40, i < G.lives);
    // 能量
    const bx = 60, by = H - 44, bw = 200, bh = 12;
    ctx.textAlign = 'left'; ctx.fillStyle = '#5b5870'; ctx.font = '600 13px ' + FONT;
    ctx.fillText(G.boosting ? '冲刺中 · 得分 ×2' : '能量 · 按住 Shift 冲刺', bx, by - 8);
    ctx.fillStyle = 'rgba(0,0,0,0.08)'; roundRect(bx, by, bw, bh, 6); ctx.fill();
    const ratio = G.energy / 100;
    if (ratio > 0.01) {
      ctx.fillStyle = G.boosting ? '#f2762e' : ratio < 0.2 ? '#e0b040' : '#3b9be0';
      roundRect(bx, by, Math.max(6, bw * ratio), bh, 6); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1; roundRect(bx, by, bw, bh, 6); ctx.stroke();
    // 顶部提示
    ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.font = '12px ' + FONT;
    ctx.fillText(Sound.muted ? '静音中 · 按 M 恢复声音 · P 暂停' : 'P 暂停 · M 静音', W / 2, 24);
  }

  function drawBanner() {
    if (!G.banner) return;
    const b = G.banner, k = 1 - b.t / b.max;
    const alpha = b.t > 0.4 ? 1 : b.t / 0.4;
    const scale = k < 0.12 ? lerp(0.6, 1.08, k / 0.12) : k < 0.25 ? lerp(1.08, 1, (k - 0.12) / 0.13) : 1;
    ctx.save();
    ctx.globalAlpha = alpha; ctx.translate(W / 2, H * 0.3); ctx.scale(scale, scale); ctx.rotate(-0.03);
    ctx.fillStyle = INK; ctx.font = '800 44px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(b.text, 0, 0);
    ctx.font = '600 18px ' + FONT; ctx.fillStyle = '#5b5870'; ctx.fillText(b.sub, 0, 36);
    ctx.restore();
  }

  function draw() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    drawBackground();

    ctx.save();
    if (G.shake > 0) { const m = G.shake * G.shake * 10; ctx.translate(rand(-m, m), rand(-m, m)); }

    for (const o of G.obstacles) drawObstacle(o);
    for (const s of G.stars) drawStar(s);
    for (const it of G.items) drawEraser(it);
    drawTrail();
    ctx.strokeStyle = 'rgba(80,80,130,0.3)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
    for (const k of G.streaks) { ctx.beginPath(); ctx.moveTo(k.x, k.y); ctx.lineTo(k.x + k.len, k.y); ctx.stroke(); }

    if (G.mode !== 'end') {
      const blink = G.invuln > 0 && Math.floor(G.t * 14) % 2 === 0;
      drawPlane(G.plane, blink ? 0.3 : 1);
    }
    for (const q of G.particles) {
      const a = clamp(q.life / q.max, 0, 1);
      ctx.globalAlpha = a; ctx.fillStyle = q.color;
      ctx.beginPath(); ctx.arc(q.x, q.y, q.r * (0.5 + 0.5 * a), 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const t of G.texts) {
      ctx.globalAlpha = clamp(t.life / 0.4, 0, 1);
      ctx.font = '800 ' + t.size + 'px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.strokeText(t.text, t.x, t.y); ctx.fillStyle = t.color; ctx.fillText(t.text, t.x, t.y);
    }
    ctx.globalAlpha = 1;
    if (G.shake > 0.5) { ctx.fillStyle = 'rgba(35,33,58,' + ((G.shake - 0.5) * 0.25).toFixed(3) + ')'; ctx.fillRect(-20, -20, W + 40, H + 40); }
    ctx.restore();

    if (G.mode === 'playing') drawHud();
    drawBanner();
  }

  // ============================================================ body 属性同步
  const sync = { state: '', score: -1, level: -1 };
  function syncBody() {
    if (G.mode !== sync.state) { sync.state = G.mode; body.dataset.gameState = G.mode; }
    const sc = Math.floor(G.score);
    if (sc !== sync.score) { sync.score = sc; body.dataset.score = String(sc); }
    if (G.level !== sync.level) { sync.level = G.level; body.dataset.level = String(G.level); }
  }

  // ============================================================ 输入
  function isStartKey(e) {
    return e.key === ' ' || e.key === 'Enter' || e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter';
  }
  window.addEventListener('keydown', (e) => {
    const k = e.key, code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ', 'Enter', 'Shift'].indexOf(k) >= 0 || code === 'Space') e.preventDefault();
    Sound.ensure();
    if (isStartKey(e)) {
      if (e.repeat) return;
      if (G.mode === 'start') { startGame(); return; }
      if (G.mode === 'end') { if (performance.now() - G.endAt > 500) startGame(); return; }
      if (G.paused) togglePause();
      return;
    }
    if (k === 'ArrowUp' || k === 'w' || k === 'W' || code === 'KeyW') keys.up = true;
    else if (k === 'ArrowDown' || k === 's' || k === 'S' || code === 'KeyS') keys.down = true;
    else if (k === 'ArrowLeft' || k === 'a' || k === 'A' || code === 'KeyA') keys.left = true;
    else if (k === 'ArrowRight' || k === 'd' || k === 'D' || code === 'KeyD') keys.right = true;
    else if (k === 'Shift' || code === 'ShiftLeft' || code === 'ShiftRight') keys.boost = true;
    else if (k === 'p' || k === 'P' || k === 'Escape') togglePause();
    else if (k === 'm' || k === 'M') Sound.muted = !Sound.muted;
  });
  window.addEventListener('keyup', (e) => {
    const k = e.key, code = e.code;
    if (k === 'ArrowUp' || k === 'w' || k === 'W' || code === 'KeyW') keys.up = false;
    else if (k === 'ArrowDown' || k === 's' || k === 'S' || code === 'KeyS') keys.down = false;
    else if (k === 'ArrowLeft' || k === 'a' || k === 'A' || code === 'KeyA') keys.left = false;
    else if (k === 'ArrowRight' || k === 'd' || k === 'D' || code === 'KeyD') keys.right = false;
    else if (k === 'Shift' || code === 'ShiftLeft' || code === 'ShiftRight') keys.boost = false;
  });
  window.addEventListener('blur', () => {
    keys.up = keys.down = keys.left = keys.right = keys.boost = false;
    if (G.mode === 'playing' && !G.paused) togglePause();
  });
  // 鼠标 / 触屏点击也可开始或重开（可选的便利操作）
  window.addEventListener('pointerdown', () => {
    Sound.ensure();
    if (G.mode === 'start') startGame();
    else if (G.mode === 'end' && performance.now() - G.endAt > 500) startGame();
  });

  // ============================================================ 主循环
  ui.startBest.textContent = String(G.best);
  initBg();
  G.plane.x = W * 0.22; G.plane.y = H / 2;
  G.safeY = H / 2;

  let last = performance.now();
  function frame(now) {
    let dt = (now - last) / 1000; last = now;
    if (dt > 0.05) dt = 0.05;         // 切换标签页后回来不要“瞬移”
    update(dt);
    draw();
    syncBody();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
