// The pirate, built from layers (load after sprites.js).
//
// Three views, all 20 x 24:
//   f_<pose>  front: faces you, two eyes, moustache; hook on his right arm
//             (your left), a normal hand on the other.
//   r_<pose>  walking right: his hook arm is the near arm, the hand is behind.
//   l_<pose>  walking left: drawn separately (not a mirror of r_), so the
//             hand is now the near arm and the hook is behind him.
//
// A pose is stacked as: far arm, then hat + face + coat + legs, then the near
// arm, then expression edits. The hook can be swapped for a stump (after the
// shark) or a fork (the hook he builds on the beach).

var P_W = 20;

// ------------------------------------------------------------ front parts
// He wears the hook on his LEFT arm, so facing you it is on your right.

var F_HAT = [
  "........#####.......",
  "......#########.....",
  ".....####ooo####....",
  ".....###o#o#o###....",
  "..#..###ooooo###..#.",
  "..##.####o#o####.##.",
  "...###############..",
];

// Rows 7-12: two eyes, a nose, a big moustache, a little mouth under it.
// The paper row under the brim keeps the hat off the face.
var F_FACE = [
  "......ooooooooo.....",
  "......#########.....",
  "......##o###o##.....",
  "......####o####.....",
  "......#ooo#ooo#.....",
  ".......###o###......",
];

// Rows 13-18: coat with a collar, buttons and a belt.
var F_COAT = [
  ".....##o#####o##....",
  "....######o######...",
  "....######o######...",
  "....#############...",
  "....#oooo###oooo#...",
  "....#############...",
];

// Rows 19-23.
var F_LEGS = {
  stand: [
    "......####o####.....",
    "......###...###.....",
    "......###...###.....",
    "......###...###.....",
    ".....####...####....",
  ],
  // Sitting facing you: knees apart, boots planted.
  sit: [
    ".....###########....",
    "....####.....####...",
    "....####.....####...",
  ],
};

// Front arms. `left` is the arm on your left (his right: the hand), `right`
// is on your right (his left: the hook). [x, y, rows] then the end [x, y, kind].
var F_ARMS = {
  down: {
    left:  [2, 13, ["..##", ".##o", ".##o", ".##o", ".##o", ".##."]], leftEnd:  [2, 19, "down"],
    right: [16, 13, ["##..", "o##.", "o##.", "o##.", "o##.", ".##."]], rightEnd: [17, 19, "down"],
  },
  // Hands resting on the knees.
  rest: {
    left:  [2, 13, ["..##", ".##o", ".##o", ".##o"]], leftEnd:  [3, 17, "down"],
    right: [16, 13, ["##..", "o##.", "o##.", "o##."]], rightEnd: [16, 17, "down"],
  },
  // Hook raised high (cheering, shaking it at someone).
  hookUp: {
    left:  [2, 13, ["..##", ".##o", ".##o", ".##o", ".##o", ".##."]], leftEnd: [2, 19, "down"],
    right: [16, 4, [".##.", ".##.", ".##.", ".##.", ".##.", ".##.", ".##.", ".##.", ".##.", "##.."]], rightEnd: [16, 1, "up"],
  },
  // Both arms up.
  bothUp: {
    left:  [0, 4, ["##..", "##..", "##..", "##..", "##..", "##..", "##..", "##..", ".##.", "..##"]], leftEnd: [0, 2, "up"],
    right: [16, 4, [".##.", ".##.", ".##.", ".##.", ".##.", ".##.", ".##.", ".##.", ".##.", "##.."]], rightEnd: [16, 1, "up"],
  },
  // Arms flung out (shock, keeping his balance).
  out: {
    left:  [0, 13, ["##...", "#####"]], leftEnd: [0, 11, "up"],
    right: [15, 13, ["...##", "#####"]], rightEnd: [17, 10, "up"],
  },
};

// ------------------------------------------------------------ side parts
// Drawn facing right: a three-quarter view, so both eyes show, the nose and
// moustache stick out in front and the ear is at the back.

var R_HAT = [
  ".......####.........",
  ".....########.......",
  "....###ooo####......",
  "...###o#o#o####.....",
  ".#.###ooooo####.#...",
  ".##.###o#o####.##...",
  "..##############....",
];

var R_FACE = [
  "....oooooooooo......",
  ".....##########.....",
  ".....####o##o##.....",
  ".....###########....",
  ".....######oooo#....",
  "......######o#......",
];

var R_COAT = [
  "......#######o......",
  ".....##########.....",
  ".....######o###.....",
  ".....######o###.....",
  ".....#oooooooo#.....",
  ".....##########.....",
];

var R_LEGS = {
  stand: [
    ".....#########......",
    ".....###...###......",
    ".....###...###......",
    ".....###...###......",
    ".....####..####.....",
  ],
  walk1: [
    ".....#########......",
    "....###.....###.....",
    "...###.......###....",
    "..###.........###...",
    "..####........####..",
  ],
  walk2: [
    ".....#########......",
    "......###.###.......",
    "......###o##........",
    "......#####.........",
    "......#######.......",
  ],
  run1: [
    ".....#########......",
    "....###......###....",
    "...###........###...",
    ".###...........###..",
    ".##.............###.",
  ],
  run2: [
    ".....#########......",
    ".....###o.###.......",
    "......###..###......",
    ".....###....##......",
    ".....##.....####....",
  ],
  crouch: [
    "....###########.....",
    "...####.....####....",
    "...#####....#####...",
  ],
  sit: [
    ".....###########....",
    ".....############...",
    "............####....",
  ],
};

// Side arms, facing right. `near` is drawn over the coat (his left arm: the
// hook when facing right), `far` before the coat so only what sticks out
// shows (his right arm: the hand). Ends: [x, y, kind].
var R_ARMS = {
  down: {
    near: [12, 13, ["##.", "o##", "o##", "o##", "o##", ".##"]], nearEnd: [13, 19, "down"],
    far:  [4, 16, ["#"]],                                         farEnd: [3, 17, "back"],
  },
  // Walking: near arm swings forward, far arm back.
  swing: {
    near: [11, 13, ["##...", "o##..", ".o##.", "..o##", "...##"]], nearEnd: [15, 18, "down"],
    far:  [1, 13, ["...##", "..##.", ".##..", "##..."]],          farEnd: [0, 17, "back"],
  },
  // Both arms forward, holding something in front (sack, shovel, cracker).
  hold: {
    near: [11, 13, ["##....", "o#####", ".o####"]],                nearEnd: [17, 12, "fwd"],
    far:  [14, 16, ["####"]],                                       farEnd: [18, 15, "fwd"],
  },
  // Near arm raised forward-up (cheer, wave the hook, shake it at someone).
  up: {
    near: [12, 6, [".....##", "....##.", "...##..", "...##..", "..##...", ".##....", ".##....", "##....."]], nearEnd: [17, 2, "up"],
    far:  [4, 16, ["#"]],                                           farEnd: [3, 17, "back"],
  },
  // Near arm bent up in front of his face: a swig from a bottle. Only for
  // facing left, where the near arm is his hand (facing right it's the hook).
  swig: {
    near: [11, 9, ["......##", "......##", "......##", "......##", "##....##", "o#######", ".o#####."]], nearEnd: [17, 7, "up"],
    far:  [4, 16, ["#"]],                                           farEnd: [3, 17, "back"],
  },
  // Arms flung out front and back (shock, surfing).
  out: {
    near: [12, 13, ["#####", "o####"]],                            nearEnd: [17, 10, "up"],
    far:  [1, 13, ["####", "###."]],                                farEnd: [0, 11, "up"],
  },
};

// What goes on the end of an arm, by the way the arm points.
var ENDS = {
  hook: {
    down: ["#..", "#.#", ".#."],          // a J hanging below the cuff
    fwd:  [".#", "..", ".#", "#."],       // held out in front, curling up
    up:   [".#.", "#.#", "..#"],          // raised: an upside-down J
    back: ["..#", "#.#", ".#."],          // on an arm swung back
  },
  hand: {
    down: ["##", "##"], fwd: ["##", "##"], up: ["##", "##"], back: ["##", "##"],
  },
  // After the shark: just the cuff.
  stump: { down: [], fwd: [], up: [], back: [] },
};

// ------------------------------------------------------------ expressions
// Pixel edits [x, y, ink] on the normal face ('o' = dark, '#' = light).

var F_MOODS = {
  normal: [],
  blink:  [[8, 9, "#"], [12, 9, "#"], [7, 9, "o"], [9, 9, "o"], [11, 9, "o"], [13, 9, "o"]],
  up:     [[8, 9, "#"], [12, 9, "#"], [8, 8, "o"], [12, 8, "o"]],
  shock:  [[8, 8, "o"], [12, 8, "o"], [10, 12, "#"], [9, 12, "o"], [11, 12, "o"], [10, 13, "o"]],
  happy:  [[8, 8, "o"], [12, 8, "o"], [8, 9, "#"], [12, 9, "#"], [9, 12, "o"], [11, 12, "o"], [10, 13, "o"]],
  angry:  [[7, 8, "o"], [8, 8, "o"], [12, 8, "o"], [13, 8, "o"]],
  sad:    [[7, 11, "#"], [13, 11, "#"], [7, 12, "o"], [13, 12, "o"]],
  sleep:  [[8, 9, "#"], [12, 9, "#"], [7, 9, "o"], [8, 9, "o"], [9, 9, "o"], [11, 9, "o"], [12, 9, "o"], [13, 9, "o"]],
  yawn:   [[7, 9, "o"], [9, 9, "o"], [11, 9, "o"], [13, 9, "o"], [9, 12, "o"], [11, 12, "o"], [9, 13, "o"], [10, 13, "o"], [11, 13, "o"]],
  // after the rum: eyes half shut, a big daft grin
  tipsy:  [[8, 9, "#"], [12, 9, "#"], [7, 9, "o"], [8, 9, "o"], [9, 9, "o"], [11, 9, "o"], [12, 9, "o"], [13, 9, "o"], [9, 12, "o"], [11, 12, "o"], [10, 13, "o"]],
};
var R_MOODS = {
  normal: [],
  blink:  [[8, 9, "o"], [11, 9, "o"]],
  up:     [[9, 9, "#"], [12, 9, "#"], [9, 8, "o"], [12, 8, "o"]],
  shock:  [[9, 8, "o"], [12, 8, "o"], [11, 12, "o"], [13, 12, "o"]],
  happy:  [[9, 9, "#"], [12, 9, "#"], [9, 8, "o"], [12, 8, "o"], [11, 12, "o"], [13, 12, "o"]],
  angry:  [[8, 8, "o"], [9, 8, "o"], [11, 8, "o"], [12, 8, "o"]],
  sad:    [[9, 9, "#"], [12, 9, "#"], [9, 10, "o"], [12, 10, "o"]],
  sleep:  [[8, 9, "o"], [11, 9, "o"]],
  tipsy:  [[8, 9, "o"], [11, 9, "o"], [11, 12, "o"], [13, 12, "o"]],
};

// ------------------------------------------------------------ assembling

function blankRows(w, h) {
  var line = new Array(w + 1).join("."), out = [];
  for (var i = 0; i < h; i++) out.push(line);
  return out;
}

// Draw `top` over `rows` at (x, y); '.' in `top` leaves what is underneath.
function overlay(rows, top, x, y) {
  var out = rows.slice();
  for (var r = 0; r < top.length; r++) {
    var yy = y + r;
    if (yy < 0 || yy >= out.length) continue;
    var line = out[yy].split("");
    for (var c = 0; c < top[r].length; c++) {
      var xx = x + c;
      if (top[r][c] !== "." && xx >= 0 && xx < line.length) line[xx] = top[r][c];
    }
    out[yy] = line.join("");
  }
  return out;
}

function edit(rows, edits) {
  var out = rows.slice();
  for (var i = 0; i < edits.length; i++) {
    var e = edits[i];
    if (e[1] < 0 || e[1] >= out.length) continue;
    var line = out[e[1]].split("");
    line[e[0]] = e[2];
    out[e[1]] = line.join("");
  }
  return out;
}

function mirrorRows(rows) {
  return rows.map(function (r) { return r.split("").reverse().join(""); });
}

// view: "f" | "r" | "l"; mood: a key of the view's moods; arms: a key of the
// view's arms; legs: a key of the view's legs; hook: "hook" | "stump";
// hat: true (default) | false (hair) | "zapped" (hair on end).
function buildPirate(view, mood, arms, legs, hook, hat) {
  hook = hook || "hook";
  var rows = blankRows(P_W, 24);
  if (view === "f") {
    var A = F_ARMS[arms] || F_ARMS.down;
    rows = overlay(rows, hat === false ? F_HAIR : hat === "zapped" ? F_ZAPPED : F_HAT, 0, 0);
    rows = overlay(rows, F_FACE, 0, 7);
    rows = overlay(rows, F_COAT, 0, 13);
    rows = overlay(rows, F_LEGS[legs] || F_LEGS.stand, 0, 19);
    rows = overlay(rows, A.left[2], A.left[0], A.left[1]);
    rows = overlay(rows, A.right[2], A.right[0], A.right[1]);
    rows = overlay(rows, ENDS.hand[A.leftEnd[2]], A.leftEnd[0], A.leftEnd[1]);
    var hookEnd = ENDS[hook][A.rightEnd[2]];
    rows = overlay(rows, hookEnd, A.rightEnd[0], A.rightEnd[1]);
    return edit(rows, F_MOODS[mood] || []);
  }
  // Side views are assembled facing right and mirrored for "l". Facing right
  // the near arm is his left (the hook); facing left it is his right (the
  // hand), so only the ends swap and the hook never changes arms.
  var B = R_ARMS[arms] || R_ARMS.down;
  var nearKind = view === "r" ? hook : "hand", farKind = view === "r" ? "hand" : hook;
  rows = overlay(rows, B.far[2], B.far[0], B.far[1]);
  rows = overlay(rows, ENDS[farKind][B.farEnd[2]] || [], B.farEnd[0], B.farEnd[1]);
  rows = overlay(rows, hat === false ? R_HAIR : hat === "zapped" ? R_ZAPPED : R_HAT, 0, 0);
  rows = overlay(rows, R_FACE, 0, 7);
  rows = overlay(rows, R_COAT, 0, 13);
  rows = overlay(rows, R_LEGS[legs] || R_LEGS.stand, 0, 19);
  rows = overlay(rows, B.near[2], B.near[0], B.near[1]);
  rows = overlay(rows, ENDS[nearKind][B.nearEnd[2]] || [], B.nearEnd[0], B.nearEnd[1]);
  rows = edit(rows, R_MOODS[mood] || []);
  return view === "l" ? mirrorRows(rows) : rows;
}

// Hair for when the hat is off, and standing on end after lightning.
var F_HAIR = ["", "", "", "", "", ".......#######......", "......#########....."];
var R_HAIR = ["", "", "", "", "", "......#######.......", ".....#########......"];
var F_ZAPPED = ["", "", "", "......#..#..#..#....", ".......#.#..#.#.....", "......#.##..##.#....", "......#########....."];
var R_ZAPPED = ["", "", "", ".....#..#..#..#.....", "......#.#..#.#......", ".....#.##..##.#.....", ".....#########......"];

// Rotate a sprite a quarter turn clockwise (dir 1) or anticlockwise (-1).
function rotate90(rows, dir) {
  var h = rows.length, w = rows[0].length, out = [];
  for (var i = 0; i < w; i++) {
    var line = "";
    for (var j = 0; j < h; j++) line += dir > 0 ? rows[h - 1 - j][i] : rows[j][w - 1 - i];
    out.push(line);
  }
  return out;
}
function flipVertical(rows) { return rows.slice().reverse(); }

// ------------------------------------------------------------ the poses
// Each entry: name -> [mood, arms, legs]. Front poses are for standing or
// sitting still and facing you; side poses are for moving and handling things.

var FRONT_POSES = {
  stand:    ["normal", "down", "stand"],
  blink:    ["blink", "down", "stand"],
  lookUp:   ["up", "down", "stand"],
  happy:    ["happy", "down", "stand"],
  sad:      ["sad", "down", "stand"],
  yawn:     ["yawn", "bothUp", "stand"],
  shock:    ["shock", "out", "stand"],
  dazed:    ["sleep", "down", "stand"],
  cheer:    ["happy", "hookUp", "stand"],
  cheer2:   ["happy", "bothUp", "stand"],
  angry:    ["angry", "hookUp", "stand"],
  sit:      ["normal", "rest", "sit"],
  sitBlink: ["blink", "rest", "sit"],
  sitSad:   ["sad", "rest", "sit"],
  sitUp:    ["up", "rest", "sit"],
  sitHappy: ["happy", "rest", "sit"],
  sleep:    ["sleep", "rest", "sit"],
  tipsy:       ["tipsy", "down", "stand"],
  tipsyCheer:  ["tipsy", "hookUp", "stand"],
  tipsyCheer2: ["tipsy", "bothUp", "stand"],
};

var SIDE_POSES = {
  stand:      ["normal", "down", "stand"],
  blink:      ["blink", "down", "stand"],
  lookUp:     ["up", "down", "stand"],
  sad:        ["sad", "down", "stand"],
  shock:      ["shock", "out", "stand"],
  cheer:      ["happy", "up", "stand"],
  angry:      ["angry", "up", "stand"],
  walk1:      ["normal", "swing", "walk1"],
  walk2:      ["normal", "down", "walk2"],
  happyWalk1: ["happy", "swing", "walk1"],
  happyWalk2: ["happy", "down", "walk2"],
  angryWalk1: ["angry", "swing", "walk1"],
  angryWalk2: ["angry", "down", "walk2"],
  sadWalk1:   ["sad", "swing", "walk1"],
  sadWalk2:   ["sad", "down", "walk2"],
  run1:       ["normal", "swing", "run1"],
  run2:       ["normal", "down", "run2"],
  shockRun1:  ["shock", "out", "run1"],
  shockRun2:  ["shock", "out", "run2"],
  happyRun1:  ["happy", "hold", "run1"],
  happyRun2:  ["happy", "hold", "run2"],
  hold:       ["normal", "hold", "stand"],
  holdHappy:  ["happy", "hold", "stand"],
  holdAngry:  ["angry", "hold", "stand"],
  holdUp:     ["up", "hold", "stand"],
  sneak1:     ["normal", "hold", "walk1"],
  sneak2:     ["blink", "hold", "walk2"],
  carry1:     ["happy", "hold", "walk1"],
  carry2:     ["happy", "hold", "walk2"],
  dig:        ["normal", "hold", "crouch"],
  surf:       ["happy", "out", "crouch"],
  surfWobble: ["shock", "out", "crouch"],
  sit:        ["normal", "hold", "sit"],
  sitWork:    ["angry", "up", "sit"],
  tipsyWalk1: ["tipsy", "swing", "walk1"],
  tipsyWalk2: ["tipsy", "down", "walk2"],
  swig:       ["blink", "swig", "stand"],
};

// Every pose in its default look goes into SPRITES (so the demo's sprite
// sheet shows them): f_<pose>, r_<pose> and l_<pose>.
for (var pn in FRONT_POSES) { var fp = FRONT_POSES[pn]; SPRITES["f_" + pn] = buildPirate("f", fp[0], fp[1], fp[2]); }
for (pn in SIDE_POSES) {
  var sp = SIDE_POSES[pn];
  SPRITES["r_" + pn] = buildPirate("r", sp[0], sp[1], sp[2]);
  SPRITES["l_" + pn] = buildPirate("l", sp[0], sp[1], sp[2]);
}

// The same poses without the hat, with hair on end, or with a stump instead
// of the hook are made when a scene first asks for them, then kept.
var POSE_CACHE = {};
function pirateSprite(view, name, hook, hat) {
  hook = hook || "hook";
  if (hat === undefined) hat = true;
  var spec = view === "f" ? FRONT_POSES[name] : SIDE_POSES[name];
  if (!spec) return null;
  if (hook === "hook" && hat === true) return SPRITES[view + "_" + name];
  var key = view + "_" + name + "_" + hook + "_" + hat;
  if (!POSE_CACHE[key]) POSE_CACHE[key] = buildPirate(view, spec[0], spec[1], spec[2], hook, hat);
  return POSE_CACHE[key];
}

// Where the near hand (or hook) of a pose ends, in sprite pixels from the
// top-left. Props held in front are drawn there.
function poseHand(view, name) {
  if (view === "f") {
    var A = F_ARMS[(FRONT_POSES[name] || FRONT_POSES.stand)[1]];
    return { x: A.leftEnd[0] + 1, y: A.leftEnd[1] + 1 };
  }
  var B = R_ARMS[(SIDE_POSES[name] || SIDE_POSES.stand)[1]];
  var x = B.nearEnd[0] + 1, y = B.nearEnd[1] + 1;
  return { x: view === "l" ? P_W - 1 - x : x, y: y };
}

// Lying down is the front view turned on its side (head on the left), as if
// seen from above: the most readable way to show a body lying flat at this size.
SPRITES.lie      = rotate90(buildPirate("f", "sleep", "down", "stand", "hook", false), -1);
SPRITES.lieAwake = rotate90(buildPirate("f", "blink", "down", "stand", "hook", false), -1);
SPRITES.lieStump = rotate90(buildPirate("f", "sleep", "down", "stand", "stump", false), -1);
SPRITES.lieHat   = rotate90(buildPirate("f", "sleep", "out", "stand"), -1);
SPRITES.tumble1  = rotate90(SPRITES.r_shock, 1);
SPRITES.tumble2  = flipVertical(mirrorRows(SPRITES.r_shock));
SPRITES.tumble3  = rotate90(SPRITES.r_shock, -1);
// Tumbling without the hat (it has already flown off).
var BARE_SHOCK = buildPirate("r", "shock", "out", "stand", "hook", false);
SPRITES.tumbleBare1 = rotate90(BARE_SHOCK, 1);
SPRITES.tumbleBare2 = flipVertical(mirrorRows(BARE_SHOCK));
SPRITES.tumbleBare3 = rotate90(BARE_SHOCK, -1);
SPRITES.hat = F_HAT;
SPRITES.hatSide = R_HAT;
