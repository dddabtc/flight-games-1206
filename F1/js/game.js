/* 星屑航线 — 主逻辑与渲染（纯 Canvas 2D，无任何外部素材） */
(function (global) {
  'use strict';

  var SR = global.SR;
  var clamp = SR.clamp, lerp = SR.lerp, smooth = SR.smooth, damp = SR.damp;
  var noise = SR.noise, hash = SR.hash, rgb = SR.rgb, rgba = SR.rgba;
  var TAU = Math.PI * 2;

  /* ------------------------------------------------------------------ 配置 */
  var CFG = {
    LEVEL_LEN: 4500,      // 每飞过这么多距离升一级
    VIEW_H: 600,          // 玩法区域的逻辑高度
    MIN_W: 800,           // 最小逻辑宽度
    START_HEARTS: 3,
    BASE_SPEED: 300,      // 第 1 级基准速度（像素/秒）
    SPEED_STEP: 26,       // 每级增加的基准速度
    MAX_BASE_SPEED: 980,  // 速度上限（约第 27 级），之后障碍密度仍会继续上升
    CEIL: 46,             // 升限（距玩法区顶部）
    FLOOR: 72,            // 地面基线（距底部）
    CLIMB: 340,
    DIVE: 420,
    SINK: 58,             // 不操作时缓慢下沉
    HIT_INVULN: 1.6,      // 受击后的无敌时间
    DUST_R: 28,           // 星屑拾取半径
    BEST_KEY: 'stardust-route-best'
  };

  /* ------------------------------------------------------------------ 调色板（随等级变化的昼夜） */
  var PAL = [
    { name: '暮色', top: [24, 26, 74], mid: [98, 62, 128], bot: [255, 154, 98],
      m: [[92, 70, 130], [66, 50, 104], [44, 33, 78]], g: [26, 18, 48], g2: [10, 7, 20], ridge: [255, 214, 170],
      cloud: [214, 160, 170], cloudA: 0.55, star: 0.45, aur: 0, sun: 1, moon: 0.35 },
    { name: '夜', top: [5, 8, 32], mid: [14, 26, 66], bot: [34, 62, 110],
      m: [[28, 40, 84], [20, 29, 66], [13, 19, 48]], g: [9, 12, 30], g2: [3, 5, 14], ridge: [150, 180, 230],
      cloud: [70, 86, 130], cloudA: 0.35, star: 1, aur: 0, sun: 0, moon: 1 },
    { name: '极光', top: [3, 14, 30], mid: [10, 40, 60], bot: [28, 96, 96],
      m: [[18, 58, 74], [12, 40, 56], [8, 26, 40]], g: [5, 16, 26], g2: [2, 7, 12], ridge: [140, 240, 210],
      cloud: [60, 120, 120], cloudA: 0.3, star: 0.9, aur: 1, sun: 0, moon: 0.9 },
    { name: '黎明', top: [38, 58, 110], mid: [199, 110, 140], bot: [255, 210, 122],
      m: [[150, 104, 140], [112, 76, 120], [74, 52, 96]], g: [40, 28, 60], g2: [16, 11, 28], ridge: [255, 232, 190],
      cloud: [255, 200, 190], cloudA: 0.6, star: 0.12, aur: 0, sun: 1, moon: 0.1 },
    { name: '白昼', top: [52, 132, 206], mid: [138, 196, 240], bot: [226, 244, 255],
      m: [[150, 190, 220], [110, 160, 200], [78, 128, 170]], g: [52, 104, 96], g2: [24, 58, 60], ridge: [190, 240, 200],
      cloud: [255, 255, 255], cloudA: 0.85, star: 0, aur: 0, sun: 0.8, moon: 0 }
  ];

  function blendPal(a, b, f) {
    return {
      name: f < 0.5 ? a.name : b.name,
      top: SR.mix(a.top, b.top, f), mid: SR.mix(a.mid, b.mid, f), bot: SR.mix(a.bot, b.bot, f),
      m: [SR.mix(a.m[0], b.m[0], f), SR.mix(a.m[1], b.m[1], f), SR.mix(a.m[2], b.m[2], f)],
      g: SR.mix(a.g, b.g, f), g2: SR.mix(a.g2, b.g2, f), ridge: SR.mix(a.ridge, b.ridge, f),
      cloud: SR.mix(a.cloud, b.cloud, f), cloudA: lerp(a.cloudA, b.cloudA, f),
      star: lerp(a.star, b.star, f), aur: lerp(a.aur, b.aur, f),
      sun: lerp(a.sun, b.sun, f), moon: lerp(a.moon, b.moon, f)
    };
  }

  /* ------------------------------------------------------------------ DOM */
  var doc = global.document;
  var body = doc.body;
  var canvas = doc.getElementById('sky');
  var ctx = canvas.getContext('2d');
  var el = {
    score: doc.getElementById('hud-score'),
    level: doc.getElementById('hud-level'),
    bar: doc.getElementById('hud-levelbar'),
    hearts: doc.getElementById('hud-hearts'),
    speed: doc.getElementById('hud-speed'),
    chain: doc.getElementById('hud-chain'),
    banner: doc.getElementById('banner'),
    startBest: doc.getElementById('start-best'),
    endScore: doc.getElementById('end-score'),
    endDist: doc.getElementById('end-dist'),
    endLevel: doc.getElementById('end-level'),
    endBest: doc.getElementById('end-best'),
    endRecord: doc.getElementById('end-record'),
    mute: doc.getElementById('hud-mute')
  };

  function setText(node, text) { if (node) node.textContent = text; }
  function setClass(node, name, on) {
    if (!node) return;
    var cur = node.className || '';
    var has = (' ' + cur + ' ').indexOf(' ' + name + ' ') >= 0;
    if (on && !has) node.className = (cur + ' ' + name).replace(/^\s+/, '');
    if (!on && has) node.className = cur.replace(new RegExp('(^|\\s)' + name + '(\\s|$)', 'g'), ' ').replace(/^\s+|\s+$/g, '');
  }

  /* ------------------------------------------------------------------ 状态 */
  var W = 960, H = 600, top = 0, scale = 1, dpr = 1, planeSX = 250;
  var px = 0;                       // 飞机所在的“世界 x”，画面随它滚动
  var keys = { up: false, down: false, left: false, right: false };
  var dust = [], storms = [], meteors = [], hearts = [], parts = [], pops = [];
  var rnd = SR.rng(20241206);
  var gen = { x: 520, band: 0.5 };
  var P = blendPal(PAL[0], PAL[0], 0);

  var S = {
    mode: 'start', paused: false, t: 0,
    score: 0, level: 1, hearts: CFG.START_HEARTS, dist: 0, time: 0, bonus: 0, picked: 0,
    py: 300, vy: 0, speed: 220, throttle: 0.5, ang: 0,
    invuln: 0, stun: 0, shake: 0, flash: 0, fade: 0,
    chain: 0, chainT: 0, mult: 1,
    meteorT: 9, heartT: 30, best: 0, newBest: false, cause: ''
  };

  var ui = { state: '', score: -1, level: -1, hearts: -1, speed: -1, chain: -1, bar: -1, mute: null };

  /* ------------------------------------------------------------------ 地形与难度 */
  function levelAt(x) { return 1 + Math.floor(x / CFG.LEVEL_LEN); }
  function diffAt(x) { return clamp((levelAt(x) - 1) / 11, 0, 1); }
  function tierAt(x) { return Math.max(0, (levelAt(x) - 1) / 11); }   /* 不封顶的难度层级 */
  function rough(x) { return smooth(x / (CFG.LEVEL_LEN * 9)); }

  function groundAt(x) {
    /* 山势随距离变陡；第 10 级之后继续小幅加高，但始终给升限下方留出通道 */
    var a = 64 + 150 * rough(x) + Math.min(70, 14 * Math.max(0, x / CFG.LEVEL_LEN - 10));
    var n = noise(x / 860, 11) * 0.6 + noise(x / 330, 23) * 0.28 + noise(x / 130, 37) * 0.12;
    return H - CFG.FLOOR - a * n - 46 * noise(x / 2600, 5);
  }

  function inStorm(x, y, pad) {
    for (var i = 0; i < storms.length; i++) {
      var c = storms[i];
      var ex = (x - c.x) / (c.rx + pad), ey = (y - c.y) / (c.ry + pad);
      if (ex * ex + ey * ey < 1) return true;
    }
    return false;
  }

  /* 往前生成障碍与星屑，直到 untilX */
  function generate(untilX) {
    while (gen.x < untilX) {
      var d = diffAt(gen.x), u = tierAt(gen.x);
      var gap = Math.max(250, lerp(560, 330, d) - 22 * Math.max(0, u - 1)) + rnd() * lerp(260, 120, d);
      var roll = rnd();
      var pCloud = clamp(0.2 + 0.022 * (levelAt(gen.x) - 1), 0.2, 0.6);
      var lo = top + CFG.CEIL + 44;      /* 雷云可以压到升限附近，贴着天花板飞并不安全 */
      var hi = groundAt(gen.x + 120) - 120;
      if (hi < lo + 40) hi = lo + 40;
      if (rnd() < 0.4) gen.band = rnd() * 0.12;          /* 四成的雷云压在高空 */
      else gen.band = clamp(gen.band + (rnd() - 0.5) * 0.7, 0.08, 0.92);
      var cy = lerp(lo, hi, gen.band);
      if (roll < pCloud) {
        addStorm(gen.x, cy, d);
        gen.x += gap * 0.75;
      } else if (roll < pCloud + 0.52) {
        gen.x += addDust(gen.x, cy) + gap * 0.45;
      } else {
        gen.x += gap * 0.5;
      }
    }
  }

  function addStorm(x, y, d) {
    var rx = 62 + rnd() * 40 + 18 * d, ry = rx * 0.44;
    var gy = groundAt(x);
    var minY = top + 34 + ry, maxY = gy - 46 - ry;
    if (maxY < minY) {
      ry = Math.max(16, (gy - 46 - (top + 34)) / 2);
      rx = ry / 0.44;
      minY = top + 34 + ry; maxY = minY;
    }
    y = clamp(y, minY, maxY);
    storms.push({ x: x, y: y, rx: rx, ry: ry, seed: Math.floor(rnd() * 100000), zap: 0.6 + rnd() * 2, zapOn: 0 });
    /* 不让星屑被雷云盖住 */
    SR.sweep(dust, function (o) {
      var ex = (o.x - x) / (rx + 16), ey = (o.y - y) / (ry + 16);
      return ex * ex + ey * ey >= 1;
    });
  }

  function addDust(x, y) {
    var r = rnd();
    var type = r < 0.4 ? 'wave' : (r < 0.75 ? 'arc' : 'slope');
    var n = 6 + Math.floor(rnd() * 5);
    var step = 44;
    var amp = type === 'wave' ? 36 + rnd() * 30 : (type === 'arc' ? 56 + rnd() * 44 : (rnd() - 0.5) * 150);
    for (var i = 0; i < n; i++) {
      var dx = x + i * step, dy;
      if (type === 'wave') dy = y + Math.sin(i * 0.7) * amp;
      else if (type === 'arc') dy = y - Math.sin(Math.PI * i / (n - 1)) * amp;
      else dy = y + (i - (n - 1) / 2) * amp * 0.4;
      dy = clamp(dy, top + CFG.CEIL + 26, groundAt(dx) - 46);
      if (inStorm(dx, dy, 14)) continue;
      dust.push({ x: dx, y: dy, ph: rnd() * TAU });
    }
    return n * step;
  }

  /* ------------------------------------------------------------------ 粒子与飘字 */
  var glowWarm, glowFire, glowPink, glowLamp;

  function makeGlow(size, inner, outer) {
    try {
      var c = doc.createElement('canvas');
      c.width = c.height = size;
      var g = c.getContext('2d');
      var gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      gr.addColorStop(0, 'rgba(' + inner + ',1)');
      gr.addColorStop(0.35, 'rgba(' + inner + ',0.45)');
      gr.addColorStop(1, 'rgba(' + outer + ',0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, size, size);
      return c;
    } catch (e) { return null; }
  }

  function emit(type, x, y, vx, vy, life, size, color) {
    if (parts.length > 460) parts.shift();
    parts.push({ type: type, x: x, y: y, vx: vx, vy: vy, life: life, max: life, size: size, color: color });
  }

  function burst(type, n, x, y, vmin, vmax, life, size, color) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * TAU, v = vmin + Math.random() * (vmax - vmin);
      emit(type, x, y, Math.cos(a) * v, Math.sin(a) * v, life * (0.6 + Math.random() * 0.6), size, color);
    }
  }

  function popup(x, y, text, color) {
    if (pops.length > 30) pops.shift();
    pops.push({ x: x, y: y, text: text, color: color || '#fff', life: 0.9, max: 0.9 });
  }

  /* ------------------------------------------------------------------ 流程 */
  function loadBest() {
    try {
      var v = parseInt(global.localStorage.getItem(CFG.BEST_KEY), 10);
      if (isFinite(v) && v > 0) S.best = v;
    } catch (e) { /* file:// 下可能不可用，忽略 */ }
  }

  function saveBest() {
    try { global.localStorage.setItem(CFG.BEST_KEY, String(S.best)); } catch (e) { /* 忽略 */ }
  }

  function resetRun() {
    dust.length = 0; storms.length = 0; meteors.length = 0; hearts.length = 0;
    parts.length = 0; pops.length = 0;
    rnd = SR.rng((Date.now() ^ (Math.random() * 0x7fffffff)) >>> 0);
    px = 0;
    gen.x = 520; gen.band = 0.5;
    S.score = 0; S.level = 1; S.hearts = CFG.START_HEARTS;
    S.dist = 0; S.time = 0; S.bonus = 0; S.picked = 0;
    S.py = top + 250; S.vy = 0; S.speed = 240; S.throttle = 0.5; S.ang = 0;
    S.invuln = 0; S.stun = 0; S.shake = 0; S.flash = 0;
    S.chain = 0; S.chainT = 0; S.mult = 1;
    S.meteorT = 9; S.heartT = 30; S.newBest = false; S.cause = '';
    S.paused = false;
    setClass(body, 'paused', false);
  }

  function startGame() {
    resetRun();
    S.mode = 'playing';
    S.fade = 1;
    SR.sfx.start();
    syncUI(true);
  }

  function endGame(cause) {
    S.mode = 'end';
    S.cause = cause || '';
    S.hearts = 0;
    S.score = Math.floor(S.dist / 10) + S.bonus;
    S.newBest = S.score > S.best;
    if (S.newBest) { S.best = S.score; saveBest(); }
    burst(2, 42, px, S.py, 60, 380, 0.9, 26, null);
    burst(1, 18, px, S.py, 20, 160, 1.3, 20, '#3a3550');
    burst(0, 24, px, S.py, 120, 460, 0.7, 12, null);
    S.shake = 0.9; S.flash = 0.7;
    SR.sfx.over();
    setText(el.endScore, String(S.score));
    setText(el.endDist, (S.dist / 1000).toFixed(1));
    setText(el.endLevel, String(S.level));
    setText(el.endBest, String(S.best));
    setClass(el.endRecord, 'show', S.newBest);
    syncUI(true);
  }

  function togglePause() {
    if (S.mode !== 'playing') return;
    S.paused = !S.paused;
    setClass(body, 'paused', S.paused);
  }

  function hit(cause) {
    if (S.invuln > 0 || S.mode !== 'playing') return false;
    S.hearts--;
    S.invuln = CFG.HIT_INVULN;
    S.stun = 0.6; S.shake = 0.5; S.flash = 0.55;
    S.chain = 0; S.chainT = 0; S.mult = 1;
    burst(2, 14, px, S.py, 60, 300, 0.5, 18, null);
    burst(1, 8, px, S.py, 20, 120, 0.8, 14, '#4a4560');
    SR.sfx.hit();
    if (S.hearts <= 0) endGame(cause);
    return true;
  }

  function showBanner(text) {
    var b = el.banner;
    if (!b) return;
    b.textContent = text;
    b.className = 'banner';
    void b.offsetWidth;              /* 重新触发动画 */
    b.className = 'banner show';
  }

  /* ------------------------------------------------------------------ 每帧更新 */
  function updatePlaying(dt) {
    var iy = (keys.up ? 1 : 0) - (keys.down ? 1 : 0);
    var ith = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    S.throttle = clamp(S.throttle + ith * 0.9 * dt, 0, 1);

    var base = Math.min(CFG.MAX_BASE_SPEED, CFG.BASE_SPEED + CFG.SPEED_STEP * (S.level - 1));
    var target = base * (0.62 + 0.76 * S.throttle) * (S.stun > 0 ? 0.72 : 1);
    S.speed = damp(S.speed, target, 3.2, dt);

    var climb = CFG.CLIMB * (0.72 + 0.28 * S.throttle);
    var want = iy > 0 ? -climb : (iy < 0 ? CFG.DIVE : CFG.SINK);
    S.vy = damp(S.vy, want, 6, dt);
    S.py += S.vy * dt;
    var minY = top + CFG.CEIL;
    if (S.py < minY) { S.py = minY; if (S.vy < 0) S.vy = 0; }

    var dx = S.speed * dt;
    px += dx; S.dist += dx; S.time += dt;
    S.ang = damp(S.ang, clamp(Math.atan2(S.vy, Math.max(140, S.speed)) * 1.7, -0.62, 0.62), 10, dt);

    if (S.invuln > 0) S.invuln -= dt;
    if (S.stun > 0) S.stun -= dt;
    if (S.chainT > 0) { S.chainT -= dt; if (S.chainT <= 0) { S.chain = 0; S.mult = 1; } }

    generate(px + W + 500);

    var lv = levelAt(S.dist);
    if (lv > S.level) {
      S.level = lv;
      S.bonus += 50 * lv;
      showBanner('第 ' + lv + ' 级 · ' + paletteAt(lv).name);
      SR.sfx.levelUp();
    }

    /* 陨星 */
    if (S.level >= 3) {
      S.meteorT -= dt;
      if (S.meteorT <= 0) {
        var dd = clamp((S.level - 1) / 11, 0, 1), uu = Math.max(0, (S.level - 1) / 11 - 1);
        S.meteorT = Math.max(0.9, lerp(7.5, 2.4, dd) - 0.5 * uu) * (0.7 + rnd() * 0.6);
        spawnMeteor();
      }
    }
    /* 修理补给 */
    if (S.hearts < CFG.START_HEARTS) {
      S.heartT -= dt;
      if (S.heartT <= 0) {
        S.heartT = 26 + rnd() * 12;
        var hy = clamp(lerp(top + 90, groundAt(px + W) - 110, rnd()), top + 80, H - 200);
        hearts.push({ x: px + W + 60, y: hy, ph: rnd() * TAU });
      }
    }

    var i, o;
    /* 星屑 */
    for (i = 0; i < dust.length; i++) {
      o = dust[i];
      var ddx = o.x - px, ddy = o.y - S.py;
      if (ddx * ddx + ddy * ddy < CFG.DUST_R * CFG.DUST_R) {
        S.chain++; S.chainT = 2.4; S.picked++;
        S.mult = Math.min(5, 1 + Math.floor(S.chain / 4));
        var val = 10 * S.mult;
        S.bonus += val;
        burst(0, 7, o.x, o.y, 40, 170, 0.45, 9, null);
        popup(o.x, o.y - 12, '+' + val, S.mult > 1 ? '#ffd76a' : '#fff6c8');
        SR.sfx.pickup(S.chain);
        o.got = true;
      }
    }
    SR.sweep(dust, function (o2) { return !o2.got && o2.x > px - 260; });

    /* 补给 */
    for (i = 0; i < hearts.length; i++) {
      o = hearts[i];
      var hx = o.x - px, hy2 = o.y - S.py;
      if (hx * hx + hy2 * hy2 < 34 * 34) {
        if (S.hearts < CFG.START_HEARTS) { S.hearts++; popup(o.x, o.y - 14, '机体 +1', '#ff9fc0'); }
        else { S.bonus += 80; popup(o.x, o.y - 14, '+80', '#ff9fc0'); }
        burst(0, 12, o.x, o.y, 50, 220, 0.6, 12, null);
        SR.sfx.heart();
        o.got = true;
      }
    }
    SR.sweep(hearts, function (o2) { return !o2.got && o2.x > px - 200; });

    /* 陨星 */
    for (i = 0; i < meteors.length; i++) {
      o = meteors[i];
      if (o.warn > 0) continue;
      o.x += o.vx * dt; o.y += o.vy * dt;
      emit(2, o.x, o.y, (Math.random() - 0.5) * 40, (Math.random() - 0.5) * 40, 0.32, 15, null);
      if (S.mode === 'playing') {
        var mx = o.x - px, my = o.y - S.py;
        if (mx * mx + my * my < (o.r + 14) * (o.r + 14)) hit('meteor');
      }
      if (o.y > groundAt(o.x) - 4) {
        burst(2, 10, o.x, o.y - 6, 40, 220, 0.5, 16, null);
        o.dead = true;
      }
    }
    SR.sweep(meteors, function (o2) { return !o2.dead && o2.x > px - 320 && o2.y < H + 120; });

    /* 雷云 */
    if (S.mode === 'playing') {
      for (i = 0; i < storms.length; i++) {
        o = storms[i];
        var ex = (px - o.x) / (o.rx - 4), ey = (S.py - o.y) / (o.ry + 6);
        if (ex * ex + ey * ey < 1) { hit('storm'); break; }
      }
    }
    SR.sweep(storms, function (o2) { return o2.x > px - 320; });

    /* 地面 */
    if (S.mode === 'playing') {
      var gC = groundAt(px), gN = groundAt(px + 22);
      if (S.py + 9 > gC || S.py + 4 > gN) {
        if (hit('ground')) { S.py = Math.min(S.py, gC - 26); S.vy = -430; }
      }
    }

    S.score = Math.floor(S.dist / 10) + S.bonus;
    syncUI(false);
  }

  function spawnMeteor() {
    var warn = 0.75;
    var sx = W * (0.5 + rnd() * 0.65);
    var vx = -(S.speed * 0.25 + 150);
    var vy = 190 + rnd() * 140;
    var aim = clamp(0.5 + 0.06 * (S.level - 3), 0.5, 0.85);
    if (rnd() < aim) {
      /* 多数陨星会瞄准飞机将要到达的高度 */
      var t = Math.max(0.35, (sx - planeSX) / (S.speed - vx));
      vy = clamp((S.py + S.vy * 0.25 - (top - 30)) / t + (rnd() - 0.5) * 60, 150, 620);
    }
    /* 预警期间飞机还在往前飞，所以把预警时间算进初始位置 */
    meteors.push({ x: px + sx - planeSX + S.speed * warn, y: top - 30, vx: vx, vy: vy, warn: warn, r: 15, sx: sx });
    SR.sfx.meteor();
  }

  function updateAttract(dt) {
    /* 开始页：飞机自动巡航 */
    S.speed = damp(S.speed, 230, 2, dt);
    px += S.speed * dt;
    var want = clamp(groundAt(px + 260) - 170 + Math.sin(S.t * 0.9) * 36, top + CFG.CEIL + 20, H - 200);
    var prev = S.py;
    S.py = damp(S.py, want, 2.4, dt);
    S.vy = (S.py - prev) / Math.max(dt, 0.0001);
    S.ang = damp(S.ang, clamp(Math.atan2(S.vy, S.speed) * 1.7, -0.5, 0.5), 8, dt);
    trail();
  }

  function updateEnd(dt) {
    S.speed = damp(S.speed, 0, 2.2, dt);
    px += S.speed * dt;
  }

  function trail() {
    var tx = px - Math.cos(S.ang) * 30, ty = S.py - Math.sin(S.ang) * 30 + 2;
    emit(1, tx, ty, -30 + (Math.random() - 0.5) * 20, (Math.random() - 0.5) * 24, 0.5, 7, '#ffffff');
  }

  function update(dt) {
    S.t += dt;
    if (S.paused) return;
    if (S.shake > 0) S.shake = Math.max(0, S.shake - dt);
    if (S.flash > 0) S.flash = Math.max(0, S.flash - dt * 1.6);
    if (S.fade > 0) S.fade = Math.max(0, S.fade - dt * 2.4);

    if (S.mode === 'playing') { updatePlaying(dt); if (S.mode === 'playing') trail(); }
    else if (S.mode === 'start') updateAttract(dt);
    else updateEnd(dt);

    var i, p;
    for (i = parts.length - 1; i >= 0; i--) {
      p = parts[i];
      p.life -= dt;
      if (p.life <= 0) { parts.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.type === 1) { p.vx *= 1 - 1.5 * dt; p.vy *= 1 - 1.5 * dt; }
    }
    for (i = pops.length - 1; i >= 0; i--) {
      p = pops[i];
      p.life -= dt;
      if (p.life <= 0) { pops.splice(i, 1); continue; }
      p.y -= 42 * dt;
    }
  }

  /* ------------------------------------------------------------------ UI 同步 */
  function syncUI(force) {
    if (force || ui.state !== S.mode) {
      ui.state = S.mode;
      body.setAttribute('data-game-state', S.mode);
    }
    if (force || ui.score !== S.score) {
      ui.score = S.score;
      body.setAttribute('data-score', String(S.score));
      setText(el.score, String(S.score));
    }
    if (force || ui.level !== S.level) {
      ui.level = S.level;
      body.setAttribute('data-level', String(S.level));
      setText(el.level, String(S.level));
    }
    if (force || ui.hearts !== S.hearts) {
      ui.hearts = S.hearts;
      var s = '';
      for (var i = 0; i < CFG.START_HEARTS; i++) s += i < S.hearts ? '♥' : '♡';
      setText(el.hearts, s);
    }
    var spd = S.mode === 'start' ? 0 : Math.round(S.speed * 1.2);
    if (force || ui.speed !== spd) { ui.speed = spd; setText(el.speed, String(spd)); }
    if (force || ui.chain !== S.mult) { ui.chain = S.mult; setText(el.chain, '×' + S.mult); }
    var bar = S.mode === 'playing' ? Math.round((S.dist % CFG.LEVEL_LEN) / CFG.LEVEL_LEN * 100) : 0;
    if (force || ui.bar !== bar) { ui.bar = bar; if (el.bar) el.bar.style.width = bar + '%'; }
    if (force || ui.mute !== SR.sfx.isMuted()) {
      ui.mute = SR.sfx.isMuted();
      setText(el.mute, ui.mute ? '静音' : '音效');
    }
  }

  /* ------------------------------------------------------------------ 渲染 */
  var stars = [];
  (function () {
    var r = SR.rng(777);
    for (var i = 0; i < 170; i++) {
      stars.push({ x: r(), y: r(), s: 0.6 + r() * 1.5, ph: r() * TAU, sp: 0.8 + r() * 2.4 });
    }
  })();

  function paletteAt(level) {
    var tod = (level - 1) * 0.5;
    var i = Math.floor(tod) % PAL.length, j = (i + 1) % PAL.length;
    return blendPal(PAL[i], PAL[j], smooth(tod - Math.floor(tod)));
  }

  function drawSky() {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, rgb(P.top));
    g.addColorStop(0.52, rgb(P.mid));
    g.addColorStop(0.84, rgb(P.bot));
    ctx.fillStyle = g;
    ctx.fillRect(-24, -24, W + 48, H + 48);
  }

  function drawStars(t) {
    if (P.star < 0.02) return;
    var span = W + 60;
    ctx.fillStyle = '#ffffff';
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i];
      var sx = ((s.x * span - px * 0.015) % span + span) % span - 30;
      var sy = top + s.y * (H * 0.62);
      ctx.globalAlpha = P.star * (0.45 + 0.55 * Math.sin(t * s.sp + s.ph));
      ctx.fillRect(sx, sy, s.s, s.s);
    }
    ctx.globalAlpha = 1;
  }

  function drawSunMoon() {
    if (P.sun > 0.02) {
      var sx = W * 0.72, sy = H - 330;
      var g = ctx.createRadialGradient(sx, sy, 0, sx, sy, 210);
      g.addColorStop(0, 'rgba(255,236,190,' + (0.75 * P.sun) + ')');
      g.addColorStop(0.25, 'rgba(255,196,130,' + (0.38 * P.sun) + ')');
      g.addColorStop(1, 'rgba(255,150,90,0)');
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = g;
      ctx.fillRect(sx - 210, sy - 210, 420, 420);
      ctx.restore();
      ctx.fillStyle = 'rgba(255,246,214,' + P.sun + ')';
      ctx.beginPath(); ctx.arc(sx, sy, 42, 0, TAU); ctx.fill();
    }
    if (P.moon > 0.02) {
      var mx = W * 0.16, my = top + 112;
      var mg = ctx.createRadialGradient(mx, my, 0, mx, my, 130);
      mg.addColorStop(0, 'rgba(200,220,255,' + (0.32 * P.moon) + ')');
      mg.addColorStop(1, 'rgba(200,220,255,0)');
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = mg;
      ctx.fillRect(mx - 130, my - 130, 260, 260);
      ctx.restore();
      ctx.fillStyle = 'rgba(244,246,255,' + P.moon + ')';
      ctx.beginPath(); ctx.arc(mx, my, 28, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(198,206,232,' + (0.75 * P.moon) + ')';
      ctx.beginPath(); ctx.arc(mx - 8, my - 6, 6, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(mx + 9, my + 8, 4, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(mx + 4, my - 12, 3, 0, TAU); ctx.fill();
    }
  }

  function drawAurora(t) {
    if (P.aur < 0.02) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (var k = 0; k < 3; k++) {
      var hue = k === 0 ? '90,255,170' : (k === 1 ? '110,200,255' : '190,130,255');
      var grad = ctx.createLinearGradient(0, 0, 0, 170);
      grad.addColorStop(0, 'rgba(' + hue + ',0)');
      grad.addColorStop(0.5, 'rgba(' + hue + ',' + (0.13 * P.aur) + ')');
      grad.addColorStop(0.88, 'rgba(' + hue + ',' + (0.42 * P.aur) + ')');
      grad.addColorStop(1, 'rgba(' + hue + ',0)');
      ctx.fillStyle = grad;
      var baseY = top + 40 + k * 52;
      for (var x = -6; x < W + 6; x += 6) {
        var wx = x + px * 0.05;
        var y = baseY + Math.sin(wx * 0.0045 + t * 0.35 + k * 1.7) * 44 + Math.sin(wx * 0.011 - t * 0.22 + k) * 18;
        ctx.globalAlpha = 0.4 + 0.6 * noise(wx * 0.02 + t * 0.4, 70 + k);
        ctx.save();
        ctx.translate(0, y);
        ctx.fillRect(x, 0, 6, 150 + 40 * Math.sin(wx * 0.006 + t * 0.5));
        ctx.restore();
      }
    }
    ctx.restore();
  }

  function drawRange(k) {
    var par = [0.06, 0.14, 0.3][k];
    var base = H - CFG.FLOOR - [50, 16, -26][k];
    var amp = [170, 130, 96][k];
    var sd = 40 + k * 7, sc = [900, 620, 420][k];
    var off = px * par;
    ctx.fillStyle = rgb(P.m[k]);
    ctx.beginPath();
    ctx.moveTo(-24, H + 24);
    for (var sx = -24; sx <= W + 28; sx += 14) {
      var wx = sx + off;
      var r = 1 - Math.abs(2 * noise(wx / sc, sd) - 1);
      var n = r * 0.7 + noise(wx / (sc * 0.31), sd + 3) * 0.3;
      ctx.lineTo(sx, base - amp * n);
    }
    ctx.lineTo(W + 28, H + 24);
    ctx.closePath();
    ctx.fill();
  }

  function drawClouds() {
    var par = 0.4, step = 380, off = px * par;
    var i0 = Math.floor((off - 320) / step), i1 = Math.floor((off + W + 320) / step);
    ctx.fillStyle = rgba(P.cloud, P.cloudA);
    for (var i = i0; i <= i1; i++) {
      if (hash(i, 97) < 0.3) continue;
      var x = i * step + hash(i, 91) * 260 - off;
      var y = top + 36 + hash(i, 92) * (H * 0.4);
      var s = 0.7 + hash(i, 93) * 0.9;
      ctx.beginPath();
      ctx.moveTo(x - 44 * s + 24 * s, y + 6 * s); ctx.arc(x - 44 * s, y + 6 * s, 24 * s, 0, TAU);
      ctx.moveTo(x - 14 * s + 32 * s, y - 8 * s); ctx.arc(x - 14 * s, y - 8 * s, 32 * s, 0, TAU);
      ctx.moveTo(x + 22 * s + 28 * s, y - 2 * s); ctx.arc(x + 22 * s, y - 2 * s, 28 * s, 0, TAU);
      ctx.moveTo(x + 50 * s + 20 * s, y + 8 * s); ctx.arc(x + 50 * s, y + 8 * s, 20 * s, 0, TAU);
      ctx.rect(x - 60 * s, y + 6 * s, 124 * s, 22 * s);
      ctx.fill();
    }
  }

  function drawGround() {
    var sx, y, first = true;
    var g = ctx.createLinearGradient(0, H - 340, 0, H);
    g.addColorStop(0, rgb(P.g));
    g.addColorStop(1, rgb(P.g2));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-24, H + 24);
    for (sx = -24; sx <= W + 24; sx += 8) ctx.lineTo(sx, groundAt(px + sx - planeSX));
    ctx.lineTo(W + 24, H + 24);
    ctx.closePath();
    ctx.fill();

    /* 山脊高光 */
    ctx.strokeStyle = rgba(P.ridge, 0.85);
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (sx = -24; sx <= W + 24; sx += 8) {
      y = groundAt(px + sx - planeSX);
      if (first) { ctx.moveTo(sx, y); first = false; } else ctx.lineTo(sx, y);
    }
    ctx.stroke();

    /* 小树 */
    ctx.fillStyle = rgb(P.g2);
    var step = 46;
    var wx0 = px - planeSX;
    var i0 = Math.floor((wx0 - 40) / step), i1 = Math.floor((wx0 + W + 40) / step);
    ctx.beginPath();
    for (var i = i0; i <= i1; i++) {
      if (hash(i, 55) < 0.45) continue;
      var tx = i * step + hash(i, 56) * 30;
      var ty = groundAt(tx);
      var h = 10 + hash(i, 57) * 14;
      var x = tx - wx0;
      ctx.moveTo(x, ty - h);
      ctx.lineTo(x + h * 0.36, ty + 2);
      ctx.lineTo(x - h * 0.36, ty + 2);
      ctx.closePath();
      ctx.moveTo(x, ty - h * 1.45);
      ctx.lineTo(x + h * 0.26, ty - h * 0.5);
      ctx.lineTo(x - h * 0.26, ty - h * 0.5);
      ctx.closePath();
    }
    ctx.fill();
  }

  function drawStreaks() {
    if (S.speed < 360) return;
    var a = clamp((S.speed - 360) / 320, 0, 1) * 0.32;
    ctx.strokeStyle = 'rgba(255,255,255,' + a + ')';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    var span = W + 300;
    for (var j = 0; j < 14; j++) {
      var y = top + 30 + hash(j, 81) * (H - 240);
      var len = 40 + hash(j, 82) * 90;
      var x = W + 100 - ((px * (1.3 + hash(j, 83) * 0.6) + hash(j, 84) * 3000) % span);
      ctx.moveTo(x, y); ctx.lineTo(x + len, y);
    }
    ctx.stroke();
  }

  function starPath(x, y, R, r, rot) {
    ctx.beginPath();
    for (var i = 0; i < 8; i++) {
      var a = rot + i * Math.PI / 4, rad = (i % 2) ? r : R;
      var qx = x + Math.cos(a) * rad, qy = y + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(qx, qy); else ctx.lineTo(qx, qy);
    }
    ctx.closePath();
  }

  function heartPath(x, y, s) {
    ctx.beginPath();
    ctx.moveTo(x, y + s * 0.9);
    ctx.bezierCurveTo(x - s * 1.6, y - s * 0.2, x - s * 0.8, y - s * 1.3, x, y - s * 0.45);
    ctx.bezierCurveTo(x + s * 0.8, y - s * 1.3, x + s * 1.6, y - s * 0.2, x, y + s * 0.9);
    ctx.closePath();
  }

  function drawItems(t) {
    var i, o, sx;
    for (i = 0; i < dust.length; i++) {
      o = dust[i];
      sx = o.x - px + planeSX;
      if (sx < -30 || sx > W + 30) continue;
      var pulse = 1 + 0.16 * Math.sin(t * 5 + o.ph);
      if (glowWarm) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.6;
        ctx.drawImage(glowWarm, sx - 22, o.y - 22, 44, 44);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = '#fff6c8';
      starPath(sx, o.y, 8 * pulse, 3.2 * pulse, t * 1.6 + o.ph);
      ctx.fill();
    }
    for (i = 0; i < hearts.length; i++) {
      o = hearts[i];
      sx = o.x - px + planeSX;
      if (sx < -40 || sx > W + 40) continue;
      var bob = Math.sin(t * 3 + o.ph) * 5;
      if (glowPink) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.7;
        ctx.drawImage(glowPink, sx - 30, o.y + bob - 30, 60, 60);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = '#ff7fa8';
      heartPath(sx, o.y + bob, 11);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath(); ctx.arc(sx - 5, o.y + bob - 5, 2.6, 0, TAU); ctx.fill();
    }
  }

  function drawMeteors(t) {
    for (var i = 0; i < meteors.length; i++) {
      var o = meteors[i], sx = o.x - px + planeSX;
      if (o.warn > 0) {
        sx = o.sx;
        /* 落点预警 */
        var a = 0.45 + 0.55 * Math.abs(Math.sin(t * 16));
        ctx.fillStyle = 'rgba(255,96,72,' + a + ')';
        ctx.beginPath();
        ctx.moveTo(sx, top + 10);
        ctx.lineTo(sx + 13, top + 32);
        ctx.lineTo(sx - 13, top + 32);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,' + a + ')';
        ctx.fillRect(sx - 1.5, top + 17, 3, 8);
        ctx.fillRect(sx - 1.5, top + 27, 3, 3);
        continue;
      }
      if (glowFire) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.9;
        ctx.drawImage(glowFire, sx - 34, o.y - 34, 68, 68);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = '#ffe9c2';
      ctx.beginPath(); ctx.arc(sx, o.y, o.r * 0.62, 0, TAU); ctx.fill();
      ctx.fillStyle = '#8a4a3a';
      ctx.beginPath(); ctx.arc(sx + 2, o.y + 2, o.r * 0.4, 0, TAU); ctx.fill();
    }
  }

  function drawStorms(t) {
    var puff = [[-0.62, 0.2, 0.36], [-0.28, -0.18, 0.5], [0.14, -0.26, 0.56], [0.52, 0.08, 0.42], [0, 0.26, 0.5]];
    for (var i = 0; i < storms.length; i++) {
      var c = storms[i], sx = c.x - px + planeSX, sy = c.y;
      if (sx < -c.rx - 90 || sx > W + c.rx + 90) continue;

      /* 雨 */
      ctx.strokeStyle = 'rgba(170,190,255,0.3)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (var r = 0; r < 7; r++) {
        var rx = sx + (hash(r, c.seed) - 0.5) * c.rx * 1.3;
        var ph = (t * 1.6 + hash(r, c.seed + 1)) % 1;
        var ry = sy + c.ry * 0.7 + ph * 60;
        ctx.moveTo(rx, ry); ctx.lineTo(rx - 5, ry + 12);
      }
      ctx.stroke();

      /* 云体 */
      ctx.fillStyle = '#5b5f86';
      ctx.beginPath();
      for (var k = 0; k < puff.length; k++) {
        var p = puff[k];
        var qx = sx + p[0] * c.rx, qy = sy + p[1] * c.ry * 1.5, qr = p[2] * c.ry * 1.7;
        ctx.moveTo(qx + qr, qy);
        ctx.arc(qx, qy, qr, 0, TAU);
      }
      ctx.fill();
      ctx.fillStyle = 'rgba(34,34,58,0.62)';
      ctx.beginPath();
      ctx.ellipse(sx, sy + c.ry * 0.46, c.rx * 0.92, c.ry * 0.5, 0, 0, TAU);
      ctx.fill();

      /* 危险轮廓 */
      ctx.save();
      ctx.setLineDash([7, 7]);
      ctx.lineDashOffset = -t * 30;
      ctx.strokeStyle = 'rgba(255,130,110,' + (0.42 + 0.2 * Math.sin(t * 4 + c.seed)) + ')';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(sx, sy + 2, c.rx, c.ry + 4, 0, 0, TAU);
      ctx.stroke();
      ctx.restore();

      /* 闪电（纯装饰） */
      c.zap -= 1 / 60;
      if (c.zap <= 0) { c.zap = 1.3 + Math.random() * 3; c.zapOn = 0.14; c.zx = (Math.random() - 0.5) * c.rx; }
      if (c.zapOn > 0) {
        c.zapOn -= 1 / 60;
        var bx = sx + (c.zx || 0), by = sy + c.ry * 0.5;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        for (var s = 1; s <= 5; s++) ctx.lineTo(bx + (hash(s, c.seed + (c.zx || 0) * 10) - 0.5) * 34, by + s * 20);
        ctx.strokeStyle = 'rgba(255,240,150,0.35)';
        ctx.lineWidth = 7;
        ctx.stroke();
        ctx.strokeStyle = '#fffbe0';
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }
    }
  }

  function drawParts(layer) {
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      var isSmoke = p.type === 1;
      if ((layer === 0) !== isSmoke) continue;
      var a = p.life / p.max;
      var sx = p.x - px + planeSX;
      if (isSmoke) {
        ctx.globalAlpha = a * (p.color === '#ffffff' ? 0.34 : 0.5);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(sx, p.y, p.size * (1.7 - a * 0.7), 0, TAU);
        ctx.fill();
      } else {
        var img = p.type === 2 ? glowFire : glowWarm;
        if (!img) continue;
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = a;
        var sz = p.size * (0.5 + a);
        ctx.drawImage(img, sx - sz, p.y - sz, sz * 2, sz * 2);
        ctx.globalCompositeOperation = 'source-over';
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawPlane(t) {
    if (S.mode === 'end') return;
    if (S.invuln > 0 && Math.floor(t * 14) % 2 === 0) return;
    var x = planeSX, y = S.py;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(S.ang);
    ctx.scale(1.15, 1.15);

    if (glowLamp) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.55;
      ctx.drawImage(glowLamp, 18, -26, 56, 56);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }

    /* 远侧机翼 */
    ctx.fillStyle = '#c9b48f';
    ctx.beginPath();
    ctx.moveTo(8, -6); ctx.lineTo(-6, -19); ctx.lineTo(-15, -19); ctx.lineTo(-4, -6);
    ctx.closePath(); ctx.fill();

    /* 尾翼 */
    ctx.fillStyle = '#e2574c';
    ctx.beginPath();
    ctx.moveTo(-20, -5); ctx.lineTo(-36, -21); ctx.lineTo(-27, -21); ctx.lineTo(-10, -7);
    ctx.closePath(); ctx.fill();

    /* 机身 */
    ctx.fillStyle = '#f6ecd9';
    ctx.beginPath();
    ctx.moveTo(31, 2);
    ctx.quadraticCurveTo(18, -10, -6, -9);
    ctx.lineTo(-27, -5);
    ctx.quadraticCurveTo(-33, 0, -27, 5);
    ctx.lineTo(4, 9);
    ctx.quadraticCurveTo(22, 9, 31, 2);
    ctx.closePath(); ctx.fill();

    /* 机腹阴影 */
    ctx.fillStyle = 'rgba(120,96,70,0.35)';
    ctx.beginPath();
    ctx.moveTo(30, 3);
    ctx.quadraticCurveTo(20, 9, 4, 9);
    ctx.lineTo(-27, 5);
    ctx.quadraticCurveTo(-30, 2, -27, 2);
    ctx.lineTo(4, 5);
    ctx.quadraticCurveTo(20, 5, 30, 3);
    ctx.closePath(); ctx.fill();

    /* 红色腰线 */
    ctx.strokeStyle = '#e2574c';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-26, -1); ctx.lineTo(22, -1);
    ctx.stroke();

    /* 座舱 */
    ctx.fillStyle = '#8fdcff';
    ctx.beginPath();
    ctx.ellipse(8, -8, 8.5, 4.2, -0.08, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath();
    ctx.ellipse(10, -9.5, 3, 1.3, -0.08, 0, TAU);
    ctx.fill();

    /* 近侧机翼 */
    ctx.fillStyle = '#e9dcc0';
    ctx.beginPath();
    ctx.moveTo(9, 1); ctx.lineTo(-7, 21); ctx.lineTo(-18, 21); ctx.lineTo(-5, 1);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e2574c';
    ctx.beginPath();
    ctx.moveTo(-5, 17); ctx.lineTo(-7, 21); ctx.lineTo(-18, 21); ctx.lineTo(-15, 17);
    ctx.closePath(); ctx.fill();

    /* 螺旋桨 */
    ctx.fillStyle = '#3b3350';
    ctx.beginPath(); ctx.ellipse(31, 2, 2.6, 11 * Math.abs(Math.sin(t * 46)) + 1.5, 0, 0, TAU); ctx.fill();

    ctx.restore();

    /* 护盾圈 */
    if (S.invuln > 0) {
      ctx.strokeStyle = 'rgba(255,220,150,' + (0.35 + 0.25 * Math.sin(t * 20)) + ')';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, 40, 0, TAU); ctx.stroke();
    }
  }

  function drawPops() {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 17px "PingFang SC","Microsoft YaHei",system-ui,sans-serif';
    for (var i = 0; i < pops.length; i++) {
      var p = pops[i];
      var a = clamp(p.life / p.max * 1.4, 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillText(p.text, p.x - px + planeSX + 1, p.y + 1);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, p.x - px + planeSX, p.y);
    }
    ctx.globalAlpha = 1;
  }

  function render() {
    var base = scale * dpr;
    var sh = S.shake > 0 ? S.shake * 16 : 0;
    var ox = sh ? (Math.random() - 0.5) * sh : 0, oy = sh ? (Math.random() - 0.5) * sh : 0;
    ctx.setTransform(base, 0, 0, base, ox * base, oy * base);

    drawSky();
    drawStars(S.t);
    drawSunMoon();
    drawAurora(S.t);
    drawRange(0); drawRange(1); drawRange(2);
    drawClouds();
    drawGround();
    drawStreaks();
    drawItems(S.t);
    drawMeteors(S.t);
    drawStorms(S.t);
    drawParts(0);
    drawPlane(S.t);
    drawParts(1);
    drawPops();

    /* 暗角 */
    var vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.38, W / 2, H / 2, Math.max(W, H) * 0.78);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.42)');
    ctx.fillStyle = vg;
    ctx.fillRect(-24, -24, W + 48, H + 48);

    if (S.flash > 0) {
      ctx.fillStyle = 'rgba(255,70,60,' + (S.flash * 0.5) + ')';
      ctx.fillRect(-24, -24, W + 48, H + 48);
    }
    if (S.fade > 0) {
      ctx.fillStyle = 'rgba(255,250,235,' + (S.fade * 0.9) + ')';
      ctx.fillRect(-24, -24, W + 48, H + 48);
    }
  }

  /* ------------------------------------------------------------------ 输入 */
  function keyName(e) {
    var k = e.key || '', c = e.code || '';
    if (k === ' ' || k === 'Spacebar' || c === 'Space') return 'space';
    if (k === 'Enter' || c === 'Enter' || c === 'NumpadEnter') return 'enter';
    if (k === 'ArrowUp' || k === 'Up' || c === 'ArrowUp' || k === 'w' || k === 'W' || c === 'KeyW') return 'up';
    if (k === 'ArrowDown' || k === 'Down' || c === 'ArrowDown' || k === 's' || k === 'S' || c === 'KeyS') return 'down';
    if (k === 'ArrowLeft' || k === 'Left' || c === 'ArrowLeft' || k === 'a' || k === 'A' || c === 'KeyA') return 'left';
    if (k === 'ArrowRight' || k === 'Right' || c === 'ArrowRight' || k === 'd' || k === 'D' || c === 'KeyD') return 'right';
    if (k === 'p' || k === 'P' || c === 'KeyP' || k === 'Escape' || c === 'Escape') return 'pause';
    if (k === 'm' || k === 'M' || c === 'KeyM') return 'mute';
    return '';
  }

  function onKeyDown(e) {
    var k = keyName(e);
    if (!k) return;
    if (k === 'up' || k === 'down' || k === 'left' || k === 'right' || k === 'space') {
      if (e.preventDefault) e.preventDefault();
    }
    SR.sfx.unlock();
    if (k === 'space' || k === 'enter') {
      if (!e.repeat && (S.mode === 'start' || S.mode === 'end')) startGame();
      return;
    }
    if (k === 'pause') { if (!e.repeat) togglePause(); return; }
    if (k === 'mute') {
      if (!e.repeat) { SR.sfx.setMuted(!SR.sfx.isMuted()); showBanner(SR.sfx.isMuted() ? '已静音' : '音效开启'); syncUI(false); }
      return;
    }
    keys[k] = true;
  }

  function onKeyUp(e) {
    var k = keyName(e);
    if (k === 'up' || k === 'down' || k === 'left' || k === 'right') keys[k] = false;
  }

  function clearKeys() { keys.up = keys.down = keys.left = keys.right = false; }

  /* 触屏 / 鼠标：点上半屏爬升，下半屏俯冲；点击开始/结束面板直接起飞 */
  function onPointerDown(e) {
    SR.sfx.unlock();
    if (S.mode === 'start' || S.mode === 'end') { startGame(); return; }
    if (S.mode !== 'playing' || S.paused) return;
    var y = (e.clientY || 0) / (global.innerHeight || 1);
    if (y < 0.5) { keys.up = true; keys.down = false; } else { keys.down = true; keys.up = false; }
  }
  function onPointerUp() { keys.up = false; keys.down = false; }

  /* ------------------------------------------------------------------ 尺寸 */
  function resize() {
    var iw = global.innerWidth || 960, ih = global.innerHeight || 540;
    dpr = Math.min(2, global.devicePixelRatio || 1);
    scale = ih / CFG.VIEW_H;
    W = iw / scale;
    if (W < CFG.MIN_W) { W = CFG.MIN_W; scale = iw / CFG.MIN_W; }
    H = ih / scale;
    var oldTop = top;
    top = H - CFG.VIEW_H;
    S.py += top - oldTop;
    planeSX = Math.round(Math.min(W * 0.26, 300));
    canvas.width = Math.max(1, Math.floor(iw * dpr));
    canvas.height = Math.max(1, Math.floor(ih * dpr));
  }

  /* ------------------------------------------------------------------ 启动 */
  function boot() {
    glowWarm = makeGlow(64, '255,232,150', '255,170,60');
    glowFire = makeGlow(64, '255,190,110', '255,70,20');
    glowPink = makeGlow(64, '255,150,190', '255,60,120');
    glowLamp = makeGlow(64, '255,244,210', '255,220,150');

    loadBest();
    setText(el.startBest, String(S.best));
    resize();
    S.py = clamp(groundAt(300) - 170, top + 120, H - 220);
    P = paletteAt(1);
    syncUI(true);

    global.addEventListener('keydown', onKeyDown, false);
    global.addEventListener('keyup', onKeyUp, false);
    global.addEventListener('blur', clearKeys, false);
    global.addEventListener('resize', resize, false);
    global.addEventListener('pointerdown', onPointerDown, false);
    global.addEventListener('pointerup', onPointerUp, false);
    global.addEventListener('pointercancel', onPointerUp, false);

    var last = 0;
    var raf = global.requestAnimationFrame || function (cb) {
      return global.setTimeout(function () { cb(global.performance.now()); }, 16);
    };
    function frame(now) {
      raf(frame);
      if (!last) last = now;
      var dt = (now - last) / 1000;
      last = now;
      if (!(dt > 0)) dt = 0;
      if (dt > 0.1) dt = 0.1;         /* 切回标签页时不要一步跳太远 */
      update(dt);
      render();
    }
    raf(frame);
  }

  /* 调试 / 自动化检查入口 */
  SR.game = {
    state: S, keys: keys, config: CFG,
    start: startGame, pause: togglePause,
    groundAt: groundAt,
    view: function () { return { W: W, H: H, top: top, scale: scale, planeSX: planeSX, px: px }; },
    counts: function () { return { dust: dust.length, storms: storms.length, meteors: meteors.length, hearts: hearts.length, parts: parts.length }; },
    world: function () { return { dust: dust, storms: storms, meteors: meteors, hearts: hearts }; },
    step: function (dt) { update(dt); render(); }
  };

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot, false);
  else boot();
})(typeof window !== 'undefined' ? window : this);
