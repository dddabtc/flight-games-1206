/* 星屑航线 — 音效：全部用 WebAudio 现场合成，没有任何音频文件 */
(function (global) {
  'use strict';
  var SR = global.SR || (global.SR = {});

  var ac = null, master = null, muted = false;
  var noiseBuf = null;

  function ensure() {
    if (ac) {
      if (ac.state === 'suspended' && ac.resume) { try { ac.resume(); } catch (e) { /* 忽略 */ } }
      return true;
    }
    var AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return false;
    try {
      ac = new AC();
      master = ac.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(ac.destination);
    } catch (e) {
      ac = null;
      return false;
    }
    return true;
  }

  function tone(freq, dur, type, vol, slideTo, delay) {
    if (!ensure()) return;
    try {
      var t0 = ac.currentTime + (delay || 0);
      var o = ac.createOscillator(), g = ac.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t0);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(master);
      o.start(t0); o.stop(t0 + dur + 0.03);
    } catch (e) { /* 音效失败不影响游戏 */ }
  }

  function noise(dur, vol, cutoff, delay) {
    if (!ensure()) return;
    try {
      if (!noiseBuf) {
        var len = Math.floor(ac.sampleRate * 0.6);
        noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
        var d = noiseBuf.getChannelData(0);
        for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      }
      var t0 = ac.currentTime + (delay || 0);
      var src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
      src.buffer = noiseBuf;
      f.type = 'lowpass';
      f.frequency.setValueAtTime(cutoff, t0);
      f.frequency.exponentialRampToValueAtTime(Math.max(60, cutoff * 0.25), t0 + dur);
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(f); f.connect(g); g.connect(master);
      src.start(t0); src.stop(t0 + dur + 0.03);
    } catch (e) { /* 忽略 */ }
  }

  SR.sfx = {
    unlock: ensure,
    isMuted: function () { return muted; },
    setMuted: function (m) {
      muted = !!m;
      if (master && ac) { try { master.gain.setValueAtTime(muted ? 0 : 0.5, ac.currentTime); } catch (e) { /* 忽略 */ } }
    },
    start: function () {
      tone(220, 0.22, 'triangle', 0.22, 660, 0);
      tone(660, 0.3, 'triangle', 0.16, 990, 0.14);
      noise(0.5, 0.12, 1800, 0);
    },
    pickup: function (chain) {
      var k = Math.min(12, chain || 0);
      var f = 620 * Math.pow(1.059463, k);
      tone(f, 0.11, 'triangle', 0.2, f * 1.5, 0);
    },
    heart: function () {
      tone(523, 0.14, 'sine', 0.25, 0, 0);
      tone(784, 0.24, 'sine', 0.25, 0, 0.1);
    },
    hit: function () {
      noise(0.38, 0.5, 900, 0);
      tone(180, 0.3, 'sawtooth', 0.2, 55, 0);
    },
    levelUp: function () {
      tone(523, 0.12, 'triangle', 0.2, 0, 0);
      tone(659, 0.12, 'triangle', 0.2, 0, 0.1);
      tone(784, 0.12, 'triangle', 0.2, 0, 0.2);
      tone(1047, 0.3, 'triangle', 0.22, 0, 0.3);
    },
    meteor: function () {
      noise(0.3, 0.1, 2400, 0);
      tone(880, 0.12, 'square', 0.05, 660, 0);
    },
    over: function () {
      noise(0.7, 0.55, 1200, 0);
      tone(392, 0.22, 'triangle', 0.22, 330, 0.05);
      tone(294, 0.24, 'triangle', 0.22, 247, 0.27);
      tone(196, 0.55, 'triangle', 0.24, 98, 0.5);
    }
  };
})(typeof window !== 'undefined' ? window : this);
