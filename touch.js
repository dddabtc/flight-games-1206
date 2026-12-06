// Shared touch controls added after the benchmark (not written by the competing models).
// On touch screens it shows a direction pad and action buttons, and turns touches into the
// same keyboard events the games already listen for. Games' own code is unchanged.
(function () {
  var touch = ("ontouchstart" in window) || (navigator.maxTouchPoints > 0) ||
    (window.matchMedia && matchMedia("(pointer: coarse)").matches);
  if (!touch) return;

  var KEYS = {
    ArrowUp: { key: "ArrowUp", code: "ArrowUp", keyCode: 38 },
    ArrowDown: { key: "ArrowDown", code: "ArrowDown", keyCode: 40 },
    ArrowLeft: { key: "ArrowLeft", code: "ArrowLeft", keyCode: 37 },
    ArrowRight: { key: "ArrowRight", code: "ArrowRight", keyCode: 39 },
    Space: { key: " ", code: "Space", keyCode: 32 },
    Enter: { key: "Enter", code: "Enter", keyCode: 13 },
    ShiftLeft: { key: "Shift", code: "ShiftLeft", keyCode: 16 }
  };

  function send(type, name) {
    var k = KEYS[name];
    var ev = new KeyboardEvent(type, { key: k.key, code: k.code, bubbles: true, cancelable: true, shiftKey: name === "ShiftLeft" && type === "keydown" });
    try {
      Object.defineProperty(ev, "keyCode", { get: function () { return k.keyCode; } });
      Object.defineProperty(ev, "which", { get: function () { return k.keyCode; } });
    } catch (e) {}
    document.dispatchEvent(ev);
  }

  // Styles live in touch.css (an external file) so pages with a strict
  // Content-Security-Policy that blocks inline styles still show the controls.
  var me = document.currentScript;
  var css = document.createElement("link");
  css.rel = "stylesheet";
  css.href = me ? me.src.replace(/touch\.js(\?.*)?$/, "touch.css") : "../touch.css";
  document.head.appendChild(css);

  var root = document.createElement("div");
  root.id = "tc-root";
  root.innerHTML =
    '<div id="tc-pad"><i class="tc-u">▲</i><i class="tc-d">▼</i>' +
    '<i class="tc-l">◀</i><i class="tc-r">▶</i><div id="tc-knob"></div></div>' +
    '<div class="tc-btn" id="tc-act">开始</div>' +
    (me && me.dataset.boost ? '<div class="tc-btn" id="tc-boost">加速</div>' : "");
  document.body.appendChild(root);

  // Direction pad: works like a joystick, diagonals allowed, finger can slide.
  var pad = document.getElementById("tc-pad"), knob = document.getElementById("tc-knob");
  var held = {}, padId = null;
  function setDirs(want) {
    ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].forEach(function (n) {
      if (want[n] && !held[n]) { held[n] = true; send("keydown", n); }
      else if (!want[n] && held[n]) { held[n] = false; send("keyup", n); }
    });
  }
  function padMove(e) {
    var r = pad.getBoundingClientRect();
    var dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    var t = r.width * 0.14, max = r.width / 2 - 28, d = Math.hypot(dx, dy) || 1, s = Math.min(1, max / d);
    knob.style.transform = "translate(" + dx * s + "px," + dy * s + "px)";
    setDirs({ ArrowLeft: dx < -t, ArrowRight: dx > t, ArrowUp: dy < -t, ArrowDown: dy > t });
  }
  function padEnd(e) {
    e.stopPropagation();
    if (e.pointerId !== padId) return;
    padId = null; knob.style.transform = ""; setDirs({});
  }
  pad.addEventListener("pointerdown", function (e) {
    e.preventDefault(); e.stopPropagation(); padId = e.pointerId;
    try { pad.setPointerCapture(e.pointerId); } catch (x) {}
    padMove(e);
  });
  pad.addEventListener("pointermove", function (e) { if (e.pointerId === padId) { e.preventDefault(); e.stopPropagation(); padMove(e); } });
  pad.addEventListener("pointerup", padEnd);
  pad.addEventListener("pointercancel", padEnd);

  function holdButton(el, names) {
    if (!el) return;
    el.addEventListener("pointerdown", function (e) {
      e.preventDefault(); e.stopPropagation(); el.classList.add("on");
      try { el.setPointerCapture(e.pointerId); } catch (x) {}
      names.forEach(function (n) { send("keydown", n); });
    });
    function up(e) {
      if (e) e.stopPropagation();
      if (!el.classList.contains("on")) return;
      el.classList.remove("on");
      names.forEach(function (n) { send("keyup", n); });
    }
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  }
  holdButton(document.getElementById("tc-act"), ["Space"]);
  holdButton(document.getElementById("tc-boost"), ["ShiftLeft"]);

  // Stop page scrolling, pinch zoom and long-press menus while playing.
  document.addEventListener("touchmove", function (e) { e.preventDefault(); }, { passive: false });
  document.addEventListener("contextmenu", function (e) { e.preventDefault(); });
  document.documentElement.style.touchAction = "none";
  document.documentElement.style.overscrollBehavior = "none";
})();
