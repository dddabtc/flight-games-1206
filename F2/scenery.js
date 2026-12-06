"use strict";

const FLIGHT_HEIGHT = 640;
const RANGE_WIDTH = 1960;
const TAU = Math.PI * 2;

function seededRandom(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function pathThrough(context, points) {
  context.beginPath();
  context.moveTo(points[0][0], points[0][1]);
  for (const [x, y] of points.slice(1)) context.lineTo(x, y);
}

function paintShape(context, points, fill) {
  pathThrough(context, points);
  context.closePath();
  context.fillStyle = fill;
  context.fill();
}

function gradient(context, x1, y1, x2, y2, stops) {
  const shade = context.createLinearGradient(x1, y1, x2, y2);
  stops.forEach(([position, color]) => shade.addColorStop(position, color));
  return shade;
}

function surface(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function ridgeProfile(anchors, random, roughness) {
  const profile = [anchors[0]];
  for (let index = 1; index < anchors.length; index++) {
    const [leftX, leftY] = anchors[index - 1];
    const [rightX, rightY] = anchors[index];
    const slope = rightY - leftY;
    const sections = Math.max(2, Math.round((rightX - leftX) / 13));
    for (let part = 1; part < sections; part++) {
      const mix = part / sections;
      const x = leftX + (rightX - leftX) * mix;
      const ridge = Math.sin(mix * Math.PI) * slope * .1;
      const y = leftY + slope * mix + ridge + (random() - .5) * roughness;
      profile.push([x, y]);
    }
    profile.push(anchors[index]);
  }
  return profile;
}

function paintPine(context, x, y, height, color) {
  const reach = height * .21;
  paintShape(context, [
    [x, y - height], [x + reach * .63, y - height * .53],
    [x + reach * .32, y - height * .56], [x + reach, y - height * .18],
    [x + reach * .23, y - height * .25], [x + reach * .12, y + 2],
    [x - reach * .12, y + 2], [x - reach * .23, y - height * .23],
    [x - reach, y - height * .15], [x - reach * .3, y - height * .54],
    [x - reach * .66, y - height * .51]
  ], color);
}

function makeRange(specification) {
  const image = surface(RANGE_WIDTH, FLIGHT_HEIGHT);
  const context = image.getContext("2d");
  const { seed, anchors, colors, roughness, trees } = specification;
  const random = seededRandom(seed);
  const profile = ridgeProfile(anchors, random, roughness);
  const crest = Math.min(...anchors.map(point => point[1]));
  const shade = gradient(context, 0, crest, 0, FLIGHT_HEIGHT, [
    [0, colors[0]], [.42, colors[1]], [1, colors[2]]
  ]);
  context.save();
  pathThrough(context, profile);
  context.lineTo(RANGE_WIDTH, FLIGHT_HEIGHT);
  context.lineTo(0, FLIGHT_HEIGHT);
  context.closePath();
  context.fillStyle = shade;
  context.fill();
  context.clip();

  const light = gradient(context, 0, crest, 0, FLIGHT_HEIGHT, [
    [0, "#ffe1ba68"], [.48, "#f1cc9c25"], [1, "#f4ce9d00"]
  ]);
  const shadow = gradient(context, 0, crest, 0, FLIGHT_HEIGHT, [
    [0, "#1a3d3a49"], [.59, "#19343529"], [1, "#18373307"]
  ]);

  for (let i = 1; i < anchors.length - 1; i++) {
    const [x, y] = anchors[i];
    const [leftX, leftY] = anchors[i - 1];
    const [rightX, rightY] = anchors[i + 1];
    const foot = x + 36 + random() * 65;
    const depth = 80 + random() * 145;
    paintShape(context, [
      [x, y], [x + 15, y + depth * .26], [foot, y + depth],
      [leftX + (x - leftX) * .4, leftY + 42], [leftX - 32, leftY + 60]
    ], shadow);
    paintShape(context, [
      [x, y], [rightX, rightY], [rightX + 58, rightY + 46],
      [foot + 32, y + depth * .74], [x + 31, y + depth * .32]
    ], light);

    const lines = 9 + Math.floor(random() * 13);
    for (let mark = 0; mark < lines; mark++) {
      const length = 6 + random() * 65;
      const startX = leftX + random() * (rightX - leftX);
      const startY = y + 18 + random() * (depth + 80);
      const lean = (startX > x ? .48 : -.45) * length;
      context.beginPath();
      context.moveTo(startX, startY);
      context.lineTo(startX + lean * .42, startY + length * .51);
      context.lineTo(startX + lean, startY + length);
      context.strokeStyle = random() > .45 ? "#f7e4b92a" : "#163a3934";
      context.lineWidth = .55 + random() * 1.1;
      context.stroke();
    }
  }

  for (let mark = 0; mark < 2900; mark++) {
    const x = random() * RANGE_WIDTH;
    const y = crest + random() * (FLIGHT_HEIGHT - crest);
    context.fillStyle = mark % 3 === 0 ? "#f6e4c42a" : "#0a272524";
    context.fillRect(x, y, 1 + random() * 5, .5 + random() * 1.2);
  }
  context.restore();
  pathThrough(context, profile);
  context.lineWidth = .8;
  context.strokeStyle = colors[3];
  context.stroke();

  if (trees) {
    for (const [x, y] of profile.slice(1, -1)) {
      if (random() < .14) continue;
      const height = (7 + random() * random() * 35) * trees;
      paintPine(context, x + 2 + random() * 8, y + 16, height, colors[4]);
      if (random() < .25) paintPine(context, x - 4, y + 26, height * .73, colors[4]);
    }
  }
  return image;
}

const RANGES = [
  {
    seed: 49, roughness: 7, speed: .055,
    anchors: [[0, 393], [155, 361], [274, 373], [426, 325], [494, 357], [615, 282],
      [727, 338], [795, 327], [927, 266], [1049, 331], [1163, 359], [1279, 312],
      [1431, 371], [1571, 286], [1674, 356], [1805, 316], [1909, 373], [1960, 393]],
    colors: ["#817d73", "#ac9880", "#c3ab88", "#f9d7a984"]
  },
  {
    seed: 102, roughness: 11, speed: .12,
    anchors: [[0, 440], [130, 424], [258, 365], [323, 404], [420, 447], [523, 429],
      [647, 384], [752, 448], [835, 423], [944, 369], [1031, 406], [1142, 337],
      [1243, 380], [1376, 457], [1491, 375], [1562, 404], [1710, 365], [1887, 432], [1960, 440]],
    colors: ["#536963", "#728577", "#a5a18a", "#d2bc8f76"]
  },
  {
    seed: 61, roughness: 12, speed: .23, trees: .52,
    anchors: [[0, 477], [91, 450], [194, 470], [293, 529], [404, 550], [512, 549],
      [617, 524], [744, 501], [838, 538], [939, 508], [1088, 448], [1197, 420],
      [1297, 453], [1428, 510], [1529, 477], [1626, 443], [1768, 508], [1895, 492], [1960, 477]],
    colors: ["#335451", "#4e6c5f", "#7f8d74", "#e4cfa054", "#3b6256"]
  },
  {
    seed: 85, roughness: 11, speed: .48, trees: 1.08,
    anchors: [[0, 561], [114, 545], [229, 558], [312, 586], [440, 605], [584, 630],
      [728, 620], [820, 605], [915, 569], [1022, 554], [1119, 543], [1221, 507],
      [1322, 529], [1422, 569], [1548, 549], [1696, 566], [1787, 540], [1886, 545], [1960, 561]],
    colors: ["#1a3b38", "#294f47", "#315950", "#beb3893d", "#21443e"]
  }
];

function grainTile() {
  const image = surface(192, 192);
  const context = image.getContext("2d");
  const random = seededRandom(4820);
  const grain = context.createImageData(image.width, image.height);
  for (let index = 0; index < grain.data.length; index += 4) {
    const tone = random() < .52 ? 18 : 247;
    grain.data[index] = tone;
    grain.data[index + 1] = tone;
    grain.data[index + 2] = tone;
    grain.data[index + 3] = Math.floor(random() * 40);
  }
  context.putImageData(grain, 0, 0);
  return image;
}

const PLANE_PATHS = {
  farStabilizer: new Path2D("M-70 -3 L-78 -24 Q-70 -27 -54 -16 L-34 -4Z"),
  tail: new Path2D("M-66 2 L-75 -30 Q-73 -35 -64 -33 L-52 -26 L-38 -3Z"),
  farWing: new Path2D("M-4 3 L-32 -46 Q-27 -52 -18 -49 L8 -36 L37 -1Z"),
  wingRoot: new Path2D("M-16 9 Q2 12 30 12 L-24 66 Q-29 70 -39 64 L-58 53Z"),
  wing: new Path2D("M-16 7 Q4 12 29 11 L-26 60 Q-33 64 -42 59 L-59 50Z"),
  wingTip: new Path2D("M-59 50 L-53 45 L-27 56 L-31 61 Q-42 63 -59 50Z"),
  body: new Path2D("M-76 0 Q-75 -6 -65 -7 L-26 -15 L1 -27 Q21 -32 40 -19 L50 -11 Q71 -10 76 0 L77 6 Q74 14 63 16 L11 23 Q-15 23 -36 15 L-71 8 Q-77 5 -76 0Z"),
  underside: new Path2D("M-75 4 Q-39 9 -13 14 Q23 21 75 6 Q74 14 63 16 L11 23 Q-15 23 -36 15 L-71 8 Q-74 7 -75 4Z"),
  canopy: new Path2D("M-16 -13 L1 -24 Q22 -29 37 -18 L43 -12 Q22 -7 -16 -13Z"),
  door: new Path2D("M-18 -9 L2 -7 L0 10 Q-6 14 -20 9Z")
};

function drawAirframe(context, x, y, scale, tilt, time) {
  context.save();
  context.translate(x, y);
  context.rotate(tilt);
  context.scale(scale, scale);
  const orange = gradient(context, 0, -20, 0, 58, [
    [0, "#ffd19a"], [.22, "#ffae5b"], [.55, "#e37a40"], [1, "#b6472a"]
  ]);
  const bodyShade = gradient(context, 0, -31, 4, 23, [
    [0, "#fff2d1"], [.28, "#ffd7a1"], [.37, "#ffb464"], [.72, "#f18d49"], [1, "#a65037"]
  ]);
  const glass = gradient(context, 1, -25, 9, -6, [
    [0, "#9eb8a5"], [.28, "#517674"], [.58, "#28555a"], [1, "#163a43"]
  ]);

  context.lineJoin = "round";
  context.lineWidth = 1;
  context.fillStyle = "#ad6a50";
  context.fill(PLANE_PATHS.farStabilizer);
  context.fillStyle = orange;
  context.fill(PLANE_PATHS.farWing);
  context.strokeStyle = "#ffe0a08c";
  context.stroke(PLANE_PATHS.farWing);
  paintShape(context, [[-25, -46], [-19, -48], [-10, -43], [-12, -38], [-22, -42]], "#fce2b4");
  context.fillStyle = orange;
  context.fill(PLANE_PATHS.tail);
  paintShape(context, [[-72, -23], [-65, -22], [-54, -8], [-62, -7]], "#ffe5bc");
  context.fillStyle = bodyShade;
  context.fill(PLANE_PATHS.body);
  context.strokeStyle = "#633c304f";
  context.stroke(PLANE_PATHS.body);
  context.fillStyle = "#8e452e6e";
  context.fill(PLANE_PATHS.underside);
  paintShape(context, [[-67, -1], [-26, 0], [4, 4], [41, 2], [72, -1], [75, 3],
    [44, 7], [5, 10], [-29, 5], [-67, 2]], "#ffe9bc");
  context.fillStyle = glass;
  context.fill(PLANE_PATHS.canopy);
  context.strokeStyle = "#fff2c3ae";
  context.stroke(PLANE_PATHS.canopy);
  pathThrough(context, [[-8, -15], [4, -22], [20, -22], [29, -18]]);
  context.strokeStyle = "#e3f1cb8c";
  context.lineWidth = 1;
  context.stroke();
  pathThrough(context, [[22, -24], [19, -10]]);
  context.strokeStyle = "#ffe8bf";
  context.stroke();
  context.strokeStyle = "#99492570";
  context.lineWidth = .8;
  context.stroke(PLANE_PATHS.door);
  context.fillStyle = "#59352d";
  context.fillRect(-11, -5, 5, 1.1);

  context.fillStyle = "#86412c";
  context.fill(PLANE_PATHS.wingRoot);
  context.fillStyle = orange;
  context.fill(PLANE_PATHS.wing);
  context.strokeStyle = "#ffdba786";
  context.stroke(PLANE_PATHS.wing);
  context.fillStyle = "#f7d3a3";
  context.fill(PLANE_PATHS.wingTip);
  pathThrough(context, [[16, 14], [-23, 48], [-40, 45]]);
  context.strokeStyle = "#9a462e84";
  context.lineWidth = 1.15;
  context.stroke();
  pathThrough(context, [[-9, 13], [-49, 49], [-32, 56]]);
  context.strokeStyle = "#fff0c671";
  context.stroke();

  context.fillStyle = "#56362b";
  for (let vent = 0; vent < 3; vent++) context.fillRect(57 + vent * 3.1, 7 - vent * .32, 1.3, 3.1);
  if (scale > 1) {
    context.font = "bold 4.5px monospace";
    context.fillText("CL–07", -43, 4);
  }

  const propeller = gradient(context, 79, -30, 79, 35, [
    [0, "#fff8d400"], [.31, "#a4ac8c83"], [.56, "#fff5c72c"], [1, "#fff2c300"]
  ]);
  context.fillStyle = propeller;
  context.beginPath();
  context.ellipse(79, 3, 3.6 + Math.sin(time * 20) * 1.6, 33, .08, 0, TAU);
  context.fill();
  context.fillStyle = "#a55439";
  context.beginPath();
  context.ellipse(77, 3, 4, 4, 0, 0, TAU);
  context.fill();

  if (Math.sin(time * 4) > .1) {
    context.fillStyle = "#f3ffd9";
    context.shadowColor = "#f5fab4";
    context.shadowBlur = 5;
    context.fillRect(-49, 53, 2.7, 1.7);
  }
  context.restore();
}

function drawHoop(context, x, y, time, result, large = false) {
  const radius = large ? 56 : 43;
  const bright = result === "collected" ? "#c0f9bf" : "#ffcf85";
  context.save();
  context.translate(x, y);
  if (result === "missed") context.globalAlpha = .29;
  if (result === "collected") context.globalAlpha = .50;

  const halo = context.createRadialGradient(0, 0, 8, 0, 0, radius + 23);
  halo.addColorStop(0, "#ffd29123");
  halo.addColorStop(.62, "#ffc47128");
  halo.addColorStop(1, "#ffc47100");
  context.fillStyle = halo;
  context.fillRect(-radius - 23, -radius - 23, (radius + 23) * 2, (radius + 23) * 2);

  context.strokeStyle = "#503b3261";
  context.lineWidth = 7;
  context.beginPath();
  context.ellipse(0, 0, radius * .54, radius, 0, 0, TAU);
  context.stroke();
  context.strokeStyle = bright;
  context.lineWidth = 3;
  context.setLineDash([14, 7]);
  context.lineDashOffset = -time * 16;
  context.stroke();
  context.setLineDash([]);
  context.lineWidth = 1;
  context.beginPath();
  context.ellipse(0, 0, radius * .77, radius * 1.14, 0, -.62, .62);
  context.stroke();
  context.beginPath();
  context.ellipse(0, 0, radius * .77, radius * 1.14, 0, Math.PI - .62, Math.PI + .62);
  context.stroke();

  const blink = 5 + Math.sin(time * 3.8) * 1.3;
  paintShape(context, [[0, -blink], [blink, 0], [0, blink], [-blink, 0]], "#fff2c6");
  for (const sign of [-1, 1]) {
    pathThrough(context, [[-6, sign * (radius + 10)], [0, sign * (radius + 14)], [6, sign * (radius + 10)]]);
    context.stroke();
  }
  context.restore();
}

class CloudlineScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.context = canvas.getContext("2d", { alpha: false });
    this.ranges = RANGES.map(specification => ({ image: makeRange(specification), speed: specification.speed }));
    this.grain = this.context.createPattern(grainTile(), "repeat");
    const random = seededRandom(511);
    this.drift = Array.from({ length: 36 }, () => ({
      x: random() * 1500,
      y: 94 + random() * 510,
      size: 3 + random() * 19,
      depth: .35 + random() * .46
    }));
    this.trail = [];
    this.resize();
  }

  resize() {
    const { clientWidth, clientHeight } = this.canvas;
    if (!clientWidth || !clientHeight) return;
    const density = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(clientWidth * density);
    this.canvas.height = Math.round(clientHeight * density);
    this.scale = this.canvas.height / FLIGHT_HEIGHT;
    this.width = this.canvas.width / this.scale;
    this.sky = this.makeSky();
  }

  makeSky() {
    const image = surface(Math.ceil(this.width), FLIGHT_HEIGHT);
    const context = image.getContext("2d");
    const { width } = image;
    context.fillStyle = gradient(context, 0, 0, width * .6, 505, [
      [0, "#2a4d49"], [.39, "#72938a"], [.66, "#c5b796"], [.85, "#e3bb96"], [1, "#ca9a76"]
    ]);
    context.fillRect(0, 0, width, FLIGHT_HEIGHT);

    const sunX = width * .775;
    const sunY = width < 720 ? 140 : 186;
    const radius = width < 720 ? 82 : 112;
    const wash = context.createRadialGradient(sunX, sunY, radius * .31, sunX, sunY, radius * 4);
    wash.addColorStop(0, "#ffd0a0ee");
    wash.addColorStop(.27, "#ffc386b0");
    wash.addColorStop(.61, "#ffc7944a");
    wash.addColorStop(1, "#ffcc9b00");
    context.fillStyle = wash;
    context.fillRect(0, 0, width, FLIGHT_HEIGHT);

    context.save();
    context.beginPath();
    context.arc(sunX, sunY, radius, 0, TAU);
    context.fillStyle = gradient(context, sunX, sunY - radius, sunX, sunY + radius, [
      [0, "#fff2ce"], [.47, "#ffe3ac"], [.84, "#ffd095"], [1, "#ffd09c"]
    ]);
    context.fill();
    context.clip();
    const random = seededRandom(42);
    for (let line = 0; line < 170; line++) {
      const y = sunY - radius + random() * radius * 2;
      const x = sunX - radius + random() * radius * 2;
      context.fillStyle = line % 3 ? "#e9986630" : "#fff6d757";
      context.fillRect(x, y, 12 + random() * radius, .4 + random() * 1.8);
    }
    context.restore();

    context.fillStyle = gradient(context, 0, 239, 0, 455, [
      [0, "#ffe1ba00"], [.62, "#ffe1ba38"], [1, "#ffe1ba00"]
    ]);
    context.fillRect(0, 239, width, 216);
    return image;
  }

  drawClouds(time, travel) {
    const context = this.context;
    const strokes = [
      [56, 80, 560, 17, .36], [575, 67, 410, 8, .25], [914, 47, 418, 12, .54],
      [268, 128, 367, 19, .31], [748, 130, 417, 7, .41], [918, 224, 628, 18, .55],
      [34, 259, 471, 10, .37], [519, 249, 475, 13, .45], [487, 291, 807, 6, .35],
      [1120, 321, 525, 12, .44], [52, 346, 513, 13, .37]
    ];
    context.save();
    for (const [start, y, length, thickness, opacity] of strokes) {
      const period = 1650;
      const offset = (start - (time * 3 + travel * .038) % period + period) % period;
      for (let x = offset - period; x < this.width; x += period) {
        if (x + length < 0) continue;
        context.globalAlpha = opacity;
        context.fillStyle = gradient(context, x, y, x + length, y, [
          [0, "#fff4da00"], [.22, "#fff3d8ae"], [.57, "#ffecd3da"], [.83, "#fff1d6a6"], [1, "#fff6e500"]
        ]);
        context.beginPath();
        context.moveTo(x, y + thickness * .62);
        context.bezierCurveTo(x + length * .21, y + thickness * .2, x + length * .35, y - thickness, x + length * .55, y);
        context.bezierCurveTo(x + length * .74, y + thickness * .07, x + length * .85, y - thickness * .3, x + length, y + thickness * .54);
        context.bezierCurveTo(x + length * .62, y + thickness * .63, x + length * .37, y + thickness * 1.48, x, y + thickness * .62);
        context.fill();
      }
    }
    context.restore();
  }

  drawRiver() {
    const context = this.context;
    const width = this.width;
    const bank = FLIGHT_HEIGHT;
    const x = Math.min(width * .72, 875);
    context.fillStyle = gradient(context, 0, 502, 0, bank, [
      [0, "#caa9885c"], [.55, "#bdd3b6a8"], [1, "#5d9488cc"]
    ]);
    context.beginPath();
    context.moveTo(x - 100, 505);
    context.bezierCurveTo(x - 194, 530, x - 31, 549, x - 153, 574);
    context.bezierCurveTo(x - 228, 591, x - 271, 625, x - 249, bank);
    context.lineTo(x - 110, bank);
    context.bezierCurveTo(x - 203, 605, x - 127, 593, x - 82, 567);
    context.bezierCurveTo(x - 32, 538, x - 158, 527, x - 93, 507);
    context.closePath();
    context.fill();
    context.lineWidth = 2;
    context.strokeStyle = "#d9cc9e66";
    context.stroke();
  }

  drawLandscape(time, travel) {
    const context = this.context;
    context.drawImage(this.sky, 0, 0);
    this.drawClouds(time, travel);
    for (const [index, layer] of this.ranges.entries()) {
      if (index === 3) this.drawRiver();
      const shift = (travel * layer.speed) % RANGE_WIDTH;
      for (let x = -shift; x < this.width; x += RANGE_WIDTH) context.drawImage(layer.image, x, 0);
    }
    context.save();
    context.globalAlpha = .33;
    context.fillStyle = this.grain;
    context.fillRect(0, 0, this.width, FLIGHT_HEIGHT);
    context.restore();
  }

  drawWind(travel, time) {
    const context = this.context;
    context.save();
    context.lineWidth = 1;
    for (const streak of this.drift) {
      const shift = (travel * streak.depth + time * 5) % 1500;
      const x = (streak.x + 1500 - shift) % 1500;
      if (x > this.width) continue;
      context.strokeStyle = streak.y > 500 ? "#e7ead850" : "#fff9d760";
      pathThrough(context, [[x, streak.y + 1], [x + streak.size, streak.y]]);
      context.stroke();
    }
    context.restore();
  }

  drawPreview(time) {
    const context = this.context;
    const small = this.width < 690;
    const x = this.width * (small ? .61 : .727);
    const y = (small ? 195 : 337) + Math.sin(time * 1.15) * 5;
    const size = small ? Math.min(1.51, this.width / 250) : Math.min(2.42, this.width / 460);

    context.save();
    context.lineCap = "round";
    for (let trail = 0; trail < 3; trail++) {
      const offset = trail * 10;
      const shade = gradient(context, x - 450, y, x - 97, y, [
        [0, "#ffb77000"], [.62, "#ffe2a877"], [1, "#ffe4b595"]
      ]);
      context.strokeStyle = shade;
      context.lineWidth = 1.2 + (trail === 1 ? 1.2 : 0);
      context.beginPath();
      context.moveTo(x - 450, y + 126 + offset);
      context.bezierCurveTo(x - 329, y + 125 + offset, x - 239, y + 13 + offset, x - 102 * size / 2, y + offset * .54);
      context.stroke();
    }
    context.restore();

    if (!small) {
      const route = gradient(context, x + 125, y, this.width, y, [[0, "#ffe4ab00"], [.48, "#ffe9bfb9"], [1, "#ffe2ab13"]]);
      context.save();
      context.setLineDash([3, 8]);
      context.strokeStyle = route;
      context.lineWidth = 1.4;
      context.beginPath();
      context.moveTo(x + 143, y + 3);
      context.quadraticCurveTo(this.width * .92, y + 25, this.width - 17, y - 1);
      context.stroke();
      context.restore();
      context.save();
      context.globalAlpha = .67;
      drawHoop(context, this.width * .914, y + 10, time, null, true);
      context.restore();
    }

    drawAirframe(context, x, y, size, -.09 + Math.sin(time * 1.15) * .019, time);
  }

  drawTerrainWall(gate, points, side) {
    const context = this.context;
    const top = side === "top";
    const edge = top ? -5 : FLIGHT_HEIGHT + 5;
    const tint = top ? "#5e4a43" : "#705345";
    const midpoint = points[Math.floor(points.length / 2)][1];
    context.save();
    pathThrough(context, points);
    context.lineTo(points.at(-1)[0], edge);
    context.lineTo(points[0][0], edge);
    context.closePath();
    context.fillStyle = gradient(context, 0, edge, 0, midpoint, [[0, "#233734"], [.56, "#41443b"], [1, tint]]);
    context.fill();
    context.clip();

    const random = seededRandom(gate.seed + (top ? 501 : 709));
    for (let face = 0; face < points.length - 1; face++) {
      const [x1, y1] = points[face];
      const [x2, y2] = points[face + 1];
      const drift = 8 + random() * 40;
      paintShape(context, [[x1, y1], [x2, y2], [x2 - drift, edge], [x1 + drift * .12, edge]],
        face % 2 ? "#131d203d" : "#ffc4811c");
      for (let scratch = 0; scratch < 3; scratch++) {
        const x = x1 + random() * (x2 - x1);
        const y = y1 + (edge - y1) * (random() * .6 + .16);
        const length = (edge - y) * (.18 + random() * .48);
        pathThrough(context, [[x, y], [x - length * .10, y + length * .47], [x - length * .06, y + length]]);
        context.strokeStyle = scratch % 2 ? "#f3c29936" : "#182a2a4d";
        context.lineWidth = .7 + random() * 2;
        context.stroke();
      }
    }

    context.fillStyle = this.grain;
    context.globalAlpha = .35;
    context.fillRect(points[0][0], 0, points.at(-1)[0] - points[0][0], FLIGHT_HEIGHT);
    context.restore();
    pathThrough(context, points);
    context.lineWidth = 6;
    context.strokeStyle = "#182e2dab";
    context.stroke();
    context.lineWidth = 2.3;
    context.strokeStyle = "#fab083";
    context.stroke();

    const [tipX, tipY] = points[Math.floor(points.length / 2)];
    const sign = top ? -1 : 1;
    for (let marker = -1; marker <= 1; marker++) {
      const x = tipX + marker * 9;
      const y = tipY + sign * 17;
      pathThrough(context, [[x - 3, y + sign * 5], [x + 2, y - sign * 1]]);
      context.lineWidth = 2;
      context.strokeStyle = "#f4b288a9";
      context.stroke();
    }
  }

  drawGate(gate, screenX, time) {
    const context = this.context;
    context.save();
    context.translate(screenX, 0);
    this.drawTerrainWall(gate, gate.upper, "top");
    this.drawTerrainWall(gate, gate.lower, "bottom");

    if (!gate.result) {
      const guide = gradient(context, -141, gate.center, -37, gate.center, [
        [0, "#fff1b900"], [1, "#ffe6a0ae"]
      ]);
      context.strokeStyle = guide;
      context.lineWidth = 1.4;
      context.setLineDash([4, 6]);
      pathThrough(context, [[-141, gate.center], [-37, gate.center]]);
      context.stroke();
      context.setLineDash([]);
    }
    drawHoop(context, 0, gate.center, time, gate.result);
    context.restore();
  }

  recordTrail(player, travel, time) {
    const latest = this.trail.at(-1);
    if (!latest || time - latest.time >= .042) {
      this.trail.push({ x: player.x + travel - 30, y: player.y, time });
    }
    while (this.trail.length && time - this.trail[0].time > .62) this.trail.shift();
  }

  drawTrail(travel, time) {
    const context = this.context;
    for (let i = 1; i < this.trail.length; i++) {
      const point = this.trail[i];
      const previous = this.trail[i - 1];
      context.save();
      context.globalAlpha = Math.max(0, 1 - (time - point.time) / .62) * .57;
      pathThrough(context, [[previous.x - travel, previous.y], [point.x - travel, point.y]]);
      context.strokeStyle = "#fff0c9";
      context.lineWidth = 2;
      context.stroke();
      context.restore();
    }
  }

  drawEffects(particles) {
    const context = this.context;
    for (const particle of particles) {
      context.save();
      context.globalAlpha = particle.life / particle.duration;
      if (particle.ring) {
        context.beginPath();
        context.arc(particle.x, particle.y, particle.size, 0, TAU);
        context.lineWidth = 2;
        context.strokeStyle = particle.color;
        context.stroke();
      } else {
        context.translate(particle.x, particle.y);
        context.rotate(particle.angle);
        context.fillStyle = particle.color;
        context.fillRect(-particle.size, -1, particle.size * 2, 2);
      }
      context.restore();
    }
  }

  render(flight, clock, animateEffects) {
    const context = this.context;
    if (!this.scale) return;
    context.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    const time = flight.state === "start" ? clock : flight.time;
    this.drawLandscape(time, flight.travel);
    if (flight.state === "start") {
      this.drawPreview(time);
      return;
    }

    this.drawWind(flight.travel, time);
    for (const gate of flight.gates) {
      const x = gate.x - flight.travel;
      if (x + gate.right >= 0 && x + gate.left <= this.width + 150) this.drawGate(gate, x, time);
    }
    this.drawTrail(flight.travel, time);
    const { player } = flight;
    if (flight.state === "playing") {
      context.save();
      if (animateEffects && flight.immunity > 0 && Math.floor(flight.immunity * 9) % 2 === 0) {
        context.globalAlpha = .47;
      }
      drawAirframe(context, player.x, player.y, .60, player.tilt, time);
      context.restore();
    }
    this.drawEffects(flight.particles);
    if (animateEffects && flight.impact > 0) {
      const centerX = this.width / 2;
      const reach = Math.hypot(centerX, FLIGHT_HEIGHT / 2);
      const flash = context.createRadialGradient(centerX, 320, reach * .38, centerX, 320, reach);
      flash.addColorStop(0, "#ff805200");
      flash.addColorStop(1, "#ff8052bc");
      context.save();
      context.globalAlpha = flight.impact / .30;
      context.fillStyle = flash;
      context.fillRect(0, 0, this.width, FLIGHT_HEIGHT);
      context.restore();
    }
  }
}
