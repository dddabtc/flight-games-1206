/* 星屑航线 — 通用工具：数学、噪声、随机数、颜色 */
(function (global) {
  'use strict';
  var SR = global.SR || (global.SR = {});

  SR.clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  SR.lerp = function (a, b, t) { return a + (b - a) * t; };
  SR.smooth = function (t) { t = t < 0 ? 0 : (t > 1 ? 1 : t); return t * t * (3 - 2 * t); };
  /* 与帧率无关的指数趋近 */
  SR.damp = function (cur, target, rate, dt) { return target + (cur - target) * Math.exp(-rate * dt); };

  /* 整数哈希 -> [0,1) */
  SR.hash = function (i, seed) {
    var h = (Math.imul(i | 0, 374761393) + Math.imul(seed | 0, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };

  /* 一维平滑值噪声 -> [0,1] */
  SR.noise = function (x, seed) {
    var i = Math.floor(x), f = x - i;
    var u = f * f * (3 - 2 * f);
    return SR.hash(i, seed) * (1 - u) + SR.hash(i + 1, seed) * u;
  };

  /* 可播种的伪随机数发生器 (mulberry32) */
  SR.rng = function (seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  SR.mix = function (a, b, t) {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  };

  SR.rgb = function (c) {
    return 'rgb(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ')';
  };

  SR.rgba = function (c, a) {
    return 'rgba(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ',' + a + ')';
  };

  SR.sweep = function (arr, keep) {
    var n = 0;
    for (var i = 0; i < arr.length; i++) {
      var o = arr[i];
      if (keep(o)) arr[n++] = o;
    }
    arr.length = n;
  };
})(typeof window !== 'undefined' ? window : this);
