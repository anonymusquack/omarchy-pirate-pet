// Pirate pet scenes. Each scene is { id, name, group, about, dur, draw(sc, t) }:
// a pure function of time, so a scene looks the same every time it plays and
// the demo can scrub and step through it. Uses engine.js, sprites.js and
// pirate.js.
//
// The world a scene lays itself out in is sc.W wide and sc.H = 39 tall. On the
// bar (sc.wide) a camera follows him, showing columns sc.L up to sc.R, which can
// start before 0 and end after sc.W: land and sea that reach the edge of the
// scene go on to the edge of the picture, and nothing may just vanish there.
// A scene also runs once on a "dry" screen that draws nothing, to find out
// where he is (sc.him), so it mustn't depend on sc.L and sc.R for that.
// Full screen, that
// strip is the middle of a bigger picture, with sc.sky rows above it (0 on
// the bar) that things can reach up into; src/world.js draws what's there.

var GROUND = 35;  // the sand line
var GY = 34;      // feet stand on this row
var SEA = 35;     // calm sea surface

// ------------------------------------------------------------------ pirate
// face: 1 = facing right, -1 = facing left, 0 = facing you. Standing still he
// faces you; walking he turns side-on. o.hook: "hook" | "stump"; o.hat: false
// for hatless, "zapped" for hair on end.

function pirateRows(pose, face, o) {
  if (typeof pose !== "string") return pose;
  o = o || {};
  if (!FRONT_POSES[pose] && !SIDE_POSES[pose]) return SPRITES[pose];   // lie, tumble1, ...
  var view = face > 0 ? "r" : face < 0 ? "l" : "f";
  var rows = pirateSprite(view, pose, o.hook, o.hat);
  if (!rows && view === "f") rows = pirateSprite("r", pose, o.hook, o.hat);   // a side-only pose
  if (!rows) rows = pirateSprite("f", pose, o.hook, o.hat);                  // a front-only pose
  return rows;
}

function pirate(sc, pose, x, gy, face, o) {
  o = o || {};
  sc.stand(pirateRows(pose, face, o), Math.round(x), Math.round(gy), { inv: o.inv, clipY: o.clipY, lean: o.lean });
  sc.focus = { x: x, y: gy - 12 };
  sc.him = x;
}

// Where the top of the sprite is, and where his near hand (or hook) is, so
// props can be drawn in his hand or emotes above his head.
function pirateTop(pose, gy, face) {
  return Math.round(gy) - spriteGrid(pirateRows(pose, face || 0)).bottom;
}
function pirateHand(pose, x, gy, face) {
  var view = face > 0 ? "r" : face < 0 ? "l" : "f";
  if (view === "f" && !FRONT_POSES[pose]) view = "r";
  if (view !== "f" && !SIDE_POSES[pose]) view = "f";
  var h = poseHand(view, pose);
  return { x: Math.round(x) - 10 + h.x, y: pirateTop(pose, gy, face) + h.y };
}

function emote(sc, name, x, y) {
  var g = spriteGrid(SPRITES[name]);
  sc.spr(SPRITES[name], Math.round(x - g.w / 2), Math.round(y - g.h));
}

function walkPose(t, mood) {
  var f = Math.floor(t * 6) % 2 ? 2 : 1;
  return mood ? mood + "Walk" + f : "walk" + f;
}
function runPose(t, mood) {
  var f = Math.floor(t * 10) % 2 ? 2 : 1;
  return mood ? mood + "Run" + f : "run" + f;
}
function sneakPose(t) { return Math.floor(t * 4) % 2 ? "sneak2" : "sneak1"; }
function carryPose(t) { return Math.floor(t * 6) % 2 ? "carry2" : "carry1"; }
function idlePose(t) { return (t % 3.1) < 0.15 ? "blink" : "stand"; }

// Piecewise-linear motion: keys are [[time, value], ...].
function path(t, keys) {
  if (t <= keys[0][0]) return keys[0][1];
  for (var i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) {
      var a = keys[i - 1], b = keys[i];
      return lerp(a[1], b[1], (t - a[0]) / ((b[0] - a[0]) || 1));
    }
  }
  return keys[keys.length - 1][1];
}
// Which way a path is heading at time t: 1, -1 or 0 when standing still.
// The same for someone running off: on the bar, where the end of the scene is
// in plain view, they keep going at the pace of the last stretch.
function runOff(sc, t, keys) {
  var b = keys[keys.length - 1], a = keys[keys.length - 2];
  if (!sc.wide || t <= b[0]) return path(t, keys);
  return b[1] + (b[1] - a[1]) / (b[0] - a[0]) * (t - b[0]);
}

function moving(t, keys) {
  for (var i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) return Math.sign(keys[i][1] - keys[i - 1][1]);
  }
  return 0;
}
// A hop: 0 at both ends, -height in the middle.
function hop(k, height) { return -Math.sin(Math.PI * clamp(k, 0, 1)) * height; }
// Is t inside [a, b)?
function during(t, a, b) { return t >= a && t < b; }

// ------------------------------------------------------------------- world

// The sand line, with a scatter of dots under it. The dots never change, so
// they're worked out once, for a stretch of 8192 columns that then repeats.
var DOTS = null;
function landDots() {
  DOTS = [new Int32Array(256), new Int32Array(256)];
  for (var i = 0; i < 8192; i++) {
    var x = i < 4096 ? i : i - 8192;
    if (hash(x * 13) < 0.16) DOTS[0][i >> 5] |= 1 << i;
    if (hash(x * 31 + 7) < 0.07) DOTS[1][i >> 5] |= 1 << i;
  }
}
function land(sc, x0, x1) {
  if (sc.dry) return;
  var W = sc.W, a = x0 <= 0 ? sc.L : Math.max(sc.L, Math.floor(x0)), b = x1 === W ? sc.R : Math.min(sc.R, Math.ceil(x1));
  if (sc.floor) sc.floor.fill(ON_LAND, Math.max(0, Math.floor(x0)), Math.max(0, Math.min(W, Math.ceil(x1))));
  if (!DOTS) landDots();
  a = (a - sc.cam) | 0; b = (b - sc.cam) | 0;
  var bits = sc.bits, top = (sc.sky + GROUND) * sc.S;
  if (a < b) for (var i = a >> 5; i <= (b - 1) >> 5; i++) {
    // the 32 dots from this column of the world on, which fall across two numbers
    var x = sc.cam + (i << 5), k = (x >> 5) & 255, by = x & 31, m = span(i, a, b);
    bits[top + i] |= m;
    for (var r = 0; r < 2; r++) {
      var d = DOTS[r];
      bits[top + (2 + r) * sc.S + i] |= m & (by ? (d[k] >>> by) | (d[(k + 1) & 255] << 32 - by) : d[k]);
    }
  }
  if (sc.wide) {
    if (x0 <= 0) shoreLife(sc, 0, -1);
    if (x1 === W) shoreLife(sc, x0 > 0 ? Math.round(x0) + 40 : W, 1);
  }
}

// The height of the sea at x. The waves run on the slow clock (amb), and so
// does everything that floats on them, since it all asks seaY.
function seaY(x, t, amp, level) {
  t = amb(t);
  return (level === undefined ? SEA : level) +
    Math.round(Math.sin(x * 0.19 + t * 2.4) * amp * 0.6 + Math.sin(x * 0.067 - t * 1.1) * amp * 0.4);
}

// Draw the sea between x0 and x1. Everything below the surface is wiped, so
// hulls and tentacles look like they sit in the water. o.drift scrolls the
// waves (the world moving past a ship that stays put).
//
// It's put together 32 columns at a time: `at[r]` gathers which of them have
// their surface r rows down from the highest there could be, `crest[r]` which
// of those have foam on top, and the rows of the picture are made from those.
var SEA_AT = new Int32Array(80), SEA_CREST = new Int32Array(80);
// The glints: 3 columns in every 13. The one starting p columns into that, as bits.
var GLINTS = [];
for (var gp = 0; gp < 13; gp++) for (var gc = 0; gc < 32; gc++) GLINTS[gp] |= (gp + gc) % 13 < 3 ? 1 << gc : 0;

function sea(sc, t, x0, x1, amp, o) {
  if (sc.dry) return;
  o = o || {};
  var drift = o.drift || 0, level = Math.round(o.level === undefined ? SEA : o.level) | 0, W = sc.W, H = sc.H, S = sc.S, bits = sc.bits, cam = sc.cam;
  var a = x0 <= 0 ? sc.L : Math.max(sc.L, Math.floor(x0)), b = x1 === W ? sc.R : Math.min(sc.R, Math.ceil(x1));
  if (sc.floor) { sc.floor.fill(ON_SEA, a, Math.max(a, b)); sc.drift = drift; }
  // (from here on a and b are columns of the picture)
  a = Math.max(a - cam, sc.clipA & ~31) | 0; b = Math.min(b - cam, sc.clipB) | 0;
  if (a >= b) return;
  t = amb(t);
  var at = SEA_AT, crest = SEA_CREST, high = Math.min(38, Math.ceil(Math.abs(amp)) + 1) | 0, top = level - high, deep = 2 * high + 1;
  var y0 = sc.sky * S, foam = amp >= 1.5, sin = Math.sin, g1 = Math.floor(drift + t * 6) | 0, g2 = Math.floor(drift - t * 9) + 17 | 0;
  // How high column c stands: high + round(sin(c * 0.19 + p1) * a1 + sin(c * 0.067 + p2) * a2)
  var p1 = (cam + drift) * 0.19 + t * 2.4, p2 = (cam + drift) * 0.067 - t * 1.1, a1 = amp * 0.6, a2 = amp * 0.4;
  function height(c) { return high + Math.round(sin(c * 0.19 + p1) * a1 + sin(c * 0.067 + p2) * a2) | 0; }
  // The waves are so gentle that when two columns stand equally high, so does
  // the one between them: only the even ones are always worked out.
  var was = height(a - 1), j = height(a), after = height(a + 1), next, r;
  for (var i = a >> 5, c = a; c < b; i++) {
    var end = Math.min(b, (i + 1) << 5) | 0, from = c;   // these columns, and where this level stretch began
    while (c < end) {
      if (c & 1) next = after;
      else {
        after = high + Math.round(sin((c + 2) * 0.19 + p1) * a1 + sin((c + 2) * 0.067 + p2) * a2) | 0;
        if (after === j && was === j) { c += 2; continue; }   // level all along: on to the next two (they never straddle `end`...
        next = after === j ? j : height(c + 1);
      }
      if (foam && j < was && j <= next) crest[j] |= 1 << c;
      c++;
      if (next !== j) { at[j] |= span(i, from, c); from = c; }
      was = j; j = next;
    }
    if (c > b) c = b;                                         // ...unless that's where the sea stops)
    at[j] |= span(i, from, end);
    // that's 32 of them: down the rows
    var all = span(i, a, b), base = cam + (i << 5), under = 0, w = y0 + i, y = top - 1;
    var glint1 = GLINTS[wrap(base + g1, 13)] & all, glint2 = GLINTS[wrap(base + g2, 13)] & all;
    for (r = -1; y < H; r++, y++) {
      var up = r >= 0 && r < deep ? at[r] : 0;
      if (y >= 0) {
        var glints = (r >= 2 && r < deep + 2 ? at[r - 2] & glint1 : 0) | (r >= 4 && r < deep + 4 ? at[r - 4] & glint2 : 0);
        bits[w + y * S] = (bits[w + y * S] & ~under) | up | glints | (r + 1 < deep ? crest[r + 1] : 0);
      }
      under |= up;
    }
    for (r = 0; r < deep; r++) at[r] = crest[r] = 0;
  }
}

// Foam running up the sand from the sea (x0 = how far up it reaches).
function swash(sc, x0, x1, t) {
  if (sc.dry) return;
  for (var x = Math.max(0, Math.round(x0)); x < Math.min(sc.W, x1); x++) {
    sc.px(x, GROUND - 1, 0);
    if (hash(x * 7 + Math.floor(amb(t) * 6)) < 0.55 || x < x0 + 2) sc.px(x, GROUND - 1, 1);
  }
}

// A palm. On a bar too low for the whole picture its trunk is shorter, or all
// that showed would be a pole without leaves.
function palm(sc, x, flip) {
  if (sc.dry) return;
  var cut = Math.max(0, Math.min(16, sc.top - (GROUND - 34))), p = PALMS[cut] || (PALMS[cut] = shortPalm(cut));
  sc.spr(p.rows, Math.round(x) - 12 + (flip ? p.lean : -p.lean), GROUND - p.rows.length, { flip: !!flip });
}
var PALMS = {};   // by how many rows shorter they are
// The trunk leans, so without its top rows it has to move over to meet the leaves again.
function shortPalm(cut) {
  var LEAVES = 11, all = SPRITES.palm, trunk = all.slice(LEAVES + cut);
  if (!cut || all.length !== 34) return { lean: 0, rows: all };   // (a palm of your own stays as you drew it)
  var lean = all[LEAVES].indexOf("#") - trunk[0].indexOf("#");
  return { lean: lean, rows: all.slice(0, LEAVES).concat(trunk.map(function (r) { return "....".slice(0, lean) + r.slice(0, r.length - lean); })) };
}

// A ship. x = left end of the hull. Facing right unless o.flip.
//   o.sail 0..1 furled..full   o.rock tilt   o.lift raise (riding a wave)
//   o.enemy  navy sail and flag instead of the skull
//   o.holes  [[x, row], ...] holes blown in the hull
//   o.mast   "down": shot away, lying across the deck
//   o.sink   0..1 going down (the sea drawn afterwards hides what is under)
//   o.onDeck(deckY, X) draws what stands on deck so it rocks with the ship;
//            X(localX) turns a position along the hull into a screen x.
function ship(sc, x, t, o) {
  o = o || {};
  x = Math.round(x);
  var flip = !!o.flip, sink = o.sink || 0;
  var deck = Math.round((o.level !== undefined ? o.level : SEA) - 5 + (o.lift || 0) + sink * 38);
  var rock = (o.rock || 0) + sink * 0.22 * (flip ? -1 : 1);
  sc.shear = rock ? { cx: x + 23, k: rock } : null;
  if (!sc.dry) {
    var flap = Math.floor(amb(t) * AMBIENT_FPS / 2) % 2;   // the flag, every other tick of the slow clock
    var sail = o.sail === undefined ? 1 : o.sail;
    if (sail > 0 && sail < 1) shipBody(sc, x, deck, o, flap, sail);   // hoisting it: different every frame
    else {
      var key = [flip, flap, sail, o.enemy, o.mast, o.holes].join(), rows = SHIPS[key];
      if (!rows) rows = SHIPS[key] = baked(80, 48, function (tmp) { shipBody(tmp, 14, 34, o, flap, sail); });
      sc.spr(rows, x - 14, deck - 34);
    }
  }
  if (o.onDeck) o.onDeck(deck, function (lx) { return flip ? x + 46 - lx : x + lx; });
  sc.shear = null;
  return deck;
}
var SHIPS = {};

// The ship herself, her hull's left end at x and her deck on row `deck`.
function shipBody(sc, x, deck, o, flap, sail) {
  var flip = !!o.flip;
  function X(lx) { return flip ? x + 46 - lx : x + lx; }
  function P(lx, y, v) { sc.px(X(lx), y, v); }
  function L(ax, ay, bx, by, v) { sc.line(X(ax), ay, X(bx), by, v); }
  function R(lx, y, w, h, v) { for (var i = 0; i < w; i++) for (var j = 0; j < h; j++) P(lx + i, y + j, v); }
  // o.mast: unset = standing, "down" = shot down over the bow, "none" = not built yet
  var mx = 27, top = deck - 25, mastUp = !o.mast;
  if (mastUp) {   // rigging first, so the sail covers it
    L(mx, top, 51, deck - 4, 1);
    L(mx, top, 2, deck - 4, 1);
  }
  // hull: stern on the left (local), bow sloping on the right
  var LS = [0, 0, 1, 2, 3, 5, 7, 10], RS = [0, 1, 2, 4, 6, 8, 11, 15];
  for (var k = 0; k < 8; k++) {
    var a = LS[k], b = 46 - RS[k];
    for (var i = a; i <= b; i++) P(i, deck + k, 1);
    if (k === 2) for (i = a + 2; i <= b - 3; i++) P(i, deck + k, 0);
    if (k === 4) for (i = a + 6; i < b - 4; i += 7) { P(i, deck + k, 0); P(i + 1, deck + k, 0); }
  }
  (o.holes || []).forEach(function (h) { R(h[0], deck + h[1], 3, 2, 0); });
  R(0, deck - 4, 9, 4, 1);            // stern castle
  R(3, deck - 3, 2, 2, 0);            // its window
  for (i = 11; i < 45; i += 4) P(i, deck - 1, 1);   // rail posts
  L(46, deck, 53, deck - 5, 1);       // bowsprit
  if (mastUp) {
    L(mx, deck - 1, mx, top - 2, 1);
    var yardY = top + 3;
    L(mx - 8, yardY, mx + 8, yardY, 1);
    var sh = Math.round(14 * sail);
    for (var r = 1; r <= sh; r++) {
      var bulge = Math.round(Math.sin(Math.PI * r / 14) * 2 * sail);
      for (i = mx - 7; i <= mx + 7 + bulge; i++) P(i, yardY + r, 1);
    }
    if (sail < 0.2) R(mx - 7, yardY + 1, 15, 2, 1);   // furled
    if (sail > 0.85) {
      if (o.enemy) {   // a plain cross on the navy sail
        for (i = mx - 7; i <= mx + 8; i++) P(i, yardY + 7, 0);
        for (r = 2; r <= 13; r++) P(mx + 1, yardY + r, 0);
      } else sc.spr(SPRITES.skull, Math.min(X(mx - 1), X(mx + 3)), yardY + 5);
    }
    var flag = o.enemy ? (flap ? SPRITES.navy1 : SPRITES.navy2) : (flap ? SPRITES.flag1 : SPRITES.flag2);
    sc.spr(flag, flip ? X(mx - 1) : X(mx - 7), top - 2, { flip: flip });
  } else if (o.mast === "down") {
    L(mx, deck - 1, mx, deck - 7, 1);             // the stump of the mast
    L(mx + 2, deck - 6, mx + 24, deck - 1, 1);    // the rest of it, fallen over the bow
    R(mx + 6, deck - 5, 9, 2, 1);                 // the sail in a heap
  }
}

// Foam trailing behind a moving ship.
function wake(sc, x, t, speed, flip) {
  if (sc.dry) return;
  t = amb(t);   // background: the slow clock
  for (var i = 0; i < 14; i++) {
    var k = ((t * speed * 0.15 + i / 14) % 1);
    var wx = flip ? x + 50 + k * 26 : x - 4 - k * 26, wy = SEA - 1 + (hash(i * 5) < 0.5 ? 0 : -1);
    if (hash(i + Math.floor(t * 8)) < 0.6) sc.px(wx, wy, 1);
  }
}

// A cloud. Storm clouds hang low with lumpy undersides and are dithered (1-bit
// grey); fair clouds are an outline. (Their shapes are in src/world.js.)
function cloud(sc, cx, cy, w, dark, seed) {
  if (sc.dry || !(dark || sc.clouds)) return;
  if (sc.wide) barCloud(sc, cx, cy, w, dark, seed);
  else if (dark && !sc.sky) hangingCloud(sc, Math.round(cx), Math.round(cy), w, seed);
  else bakedCloud(sc, cx, cy, w, dark, seed);
}

// How hard it rains (0..1) in a storm of strength s. Full screen the clouds
// have further to come, so the rain waits until they're overhead.
function rainfall(sc, s) { return sc.sky && !sc.wide ? Math.max(0, s * 2 - 1) : s; }

// Rain: short slanted streaks in the same ink as everything else. Each drop
// is drawn as one unbroken line so it doesn't break into loose dots.
// floorAt(x) gives the row where drops stop, which is never above row `high`.
function rain(sc, t, n, wind, high, floorAt) {
  if (sc.dry) return;
  var bits = sc.bits, S = sc.S, V = sc.V, rows = sc.rows, wide = V + 40, from = sc.cam + sc.clipA - 6, to = sc.cam + sc.clipB + 6, splash = Math.floor(t * 20);
  n = Math.round(n * sc.V / sc.W);   // as thick along the whole bar as in the scene
  for (var i = DROPS.length; i < n; i++) DROPS.push([70 + hash(i * 5) * 30, hash(i * 3 + 1) * 56, hash(i * 7 + 2)]);
  for (i = 0; i < n; i++) {
    var d = DROPS[i], sp = d[0];
    var x = wrap(d[2] * wide - t * sp * wind, wide) - 20 + sc.cam;
    if (x < from || x > to) continue;
    var x0 = Math.round(x) | 0, y0 = Math.round((d[1] + t * sp) % 56 - 12) | 0;
    if (y0 >= high) {
      var fl = floorAt(x0);
      if (y0 >= fl) { if (hash(i + splash) < 0.3) sc.px(x0 + 1, fl - 1, 1); continue; }
    }
    // four pixels, one above the other, leaning with the wind
    var lean = STREAK[x0 - Math.round(x - 3 * wind)];
    for (var k = 0, row = y0 + sc.sky, c = x0 - sc.cam; k < 4; k++, row--) {
      var at = c - lean[k];
      if (at >= 0 && at < V && row >= 0 && row < rows) bits[row * S + (at >> 5)] |= 1 << at;
    }
  }
}
var STREAK = [[0, 0, 0, 0], [0, 0, 1, 1], [0, 1, 1, 2]];   // how far left each pixel of a drop is, by how much it leans
var DROPS = [];   // each drop's speed, height and column: they never change

// A lightning bolt from (x, y0) down to y1, two pixels thick, with forks.
function bolt(sc, x, y0, y1, seed) {
  var px = x, py = y0;
  while (py < y1) {
    var ny = Math.min(y1, py + 3 + Math.floor(hash(seed + py) * 3));
    var nx = px + Math.round((hash(seed * 3 + py) - 0.5) * 7);
    sc.line(px, py, nx, ny, 1);
    sc.line(px + 1, py, nx + 1, ny, 1);
    if (hash(seed * 11 + py) < 0.3) sc.line(nx, ny, nx + (hash(seed + py * 2) < 0.5 ? -5 : 5), ny + 4, 1);
    px = nx; py = ny;
  }
}

// A strike at time `at`: the bolt flickers twice and the screen flashes once.
function strike(sc, t, at, x, y1, seed) {
  var d = t - at;
  if (d < 0 || d > 0.35) return false;
  if (d < 0.07 || (d > 0.13 && d < 0.24)) {
    bolt(sc, x, 0, y1, seed);
    // full screen it comes from higher up: more of it, drawn upwards from there
    for (var up = 0, ux = x; up > -sc.sky * 0.6; up -= 4) {
      var nx = ux + Math.round((hash(seed * 5 + up) - 0.5) * 9);
      sc.line(ux, up, nx, up - 4, 1); sc.line(ux + 1, up, nx + 1, up - 4, 1);
      ux = nx;
    }
  }
  if (d < 0.06) sc.flash = true;
  return true;
}

// A kraken tentacle rising out of the sea at (bx, by), h pixels tall.
function tentacle(sc, bx, by, h, t, phase, side) {
  if (sc.dry) return;
  h = Math.round(h);
  var lastX = bx;
  for (var s = 0; s <= h; s++) {
    var k = s / Math.max(1, h);
    var x = Math.round(bx + Math.sin(s * 0.22 + t * 2.6 + phase) * 3 * k + side * k * k * 4);
    var th = Math.max(1, Math.round(6 * (1 - k * 0.85)));
    for (var j = 0; j < th; j++) sc.px(x + j - Math.floor(th / 2), by - s, 1);
    if (s % 3 === 1 && th >= 3) sc.px(x + (side > 0 ? -Math.floor(th / 2) + 1 : Math.ceil(th / 2) - 2), by - s, 0);
    lastX = x;
  }
  if (h > 8) {   // the tip curls over
    var tx = lastX, ty = by - h, c = side;
    var curl = [[c, -1], [2 * c, -1], [3 * c, 0], [3 * c, 1], [2 * c, 2], [c, 2]];
    for (var i = 0; i < curl.length; i++) sc.px(tx + curl[i][0], ty + curl[i][1], 1);
  }
}

// A tentacle reaching from (bx, by) in the sea to a point (tx, ty): a curve
// that bulges sideways and thins towards the tip. Used to grab things.
function tentacleTo(sc, bx, by, tx, ty, t, bend) {
  if (sc.dry) return;
  var n = Math.ceil(Math.hypot(tx - bx, ty - by) * 1.3);
  var mx = (bx + tx) / 2 + bend, my = Math.min(by, ty) - 6;
  for (var s = 0; s <= n; s++) {
    var k = s / n, a = (1 - k) * (1 - k), b = 2 * k * (1 - k), c = k * k;
    var x = a * bx + b * mx + c * tx + Math.sin(k * 6 + t * 4) * 1.2 * k;
    var y = a * by + b * my + c * ty;
    var th = Math.max(2, Math.round(6 * (1 - k * 0.7)));
    for (var j = 0; j < th; j++) sc.px(x + j - th / 2, y, 1);
    if (s % 4 === 2 && th >= 3) sc.px(x - th / 2 + 1, y, 0);
  }
}

// The kraken's head: a big dome with two eyes, rising out of the sea.
function krakenHead(sc, cx, top, t, blink) {
  if (sc.dry) return;
  var rw = 17, rh = 14;
  for (var y = top; y < top + rh * 2; y++) for (var x = cx - rw; x <= cx + rw; x++) {
    var ex = (x - cx) / rw, ey = (y - (top + rh)) / rh;
    if (ex * ex + ey * ey > 1) continue;
    var edge = ex * ex + ey * ey > 0.8;
    sc.px(x, y, edge || ((x + y) % 4 !== 0) ? 1 : 0);
  }
  for (var e = -1; e <= 1; e += 2) {
    var ex0 = cx + e * 7, ey0 = top + 9;
    sc.rect(ex0 - 3, ey0 - 2, 7, 5, 0);
    if (!blink) { sc.rect(ex0 - 1, ey0 - 1, 3, 3, 1); sc.px(ex0, ey0, 0); }
    else sc.line(ex0 - 3, ey0, ex0 + 3, ey0, 1);
  }
}

function bubbles(sc, t, x, from, n, seed) {
  if (sc.dry) return;
  t = amb(t);   // background: the slow clock
  for (var i = 0; i < n; i++) {
    var k = (t * 0.8 + hash(seed + i)) % 1;
    var bx = x + Math.round((hash(seed * 3 + i) - 0.5) * 16 + Math.sin(t * 4 + i) * 1.5);
    var by = Math.round(from - k * 12);
    if (k < 0.85) { if (hash(seed + i * 9) < 0.4) sc.spr(SPRITES.bubble, bx - 2, by - 2); else sc.px(bx, by, 1); }
  }
}

// A 1-bit rainbow: three concentric arcs, the middle one dotted, growing
// from the left as `k` goes 0..1.
function rainbow(sc, cx, cy, k) {
  if (sc.dry) return;
  var radii = [30, 27, 24];
  for (var r = 0; r < radii.length; r++) {
    for (var a = Math.PI; a <= Math.PI + Math.PI * k; a += 0.012) {
      var x = Math.round(cx + Math.cos(a) * radii[r] * 1.5), y = Math.round(cy + Math.sin(a) * radii[r]);
      if (r === 1 && (x + y) % 2) continue;
      sc.px(x, y, 1);
    }
  }
}

// ------------------------------------------------------------- big waves
// A breaking wave, drawn from a simple shape rather than any painting: a long
// gentle back, a steep scooped face, and a thick lip curling forward over it.
//   front  x where the face meets the sea      dir  +1 rolls right, -1 left
//   h      height in pixels                    o.curl 0..1 how far the lip has thrown
//   o.crash 0..1 the lip has landed and the wave is falling apart into foam
// Everything is worked out in wave space: u along the travel direction (0 at
// the foot of the face, negative behind it) and v up from the base.
function breaker(sc, front, base, h, dir, t, o) {
  o = o || {};
  if (h < 3 || sc.dry) return;
  var curl = o.curl === undefined ? 1 : clamp(o.curl, 0, 1), crash = clamp(o.crash || 0, 0, 1);
  var back = h * 2.6, crestU = -0.25 * h, crestV = 0.78 * h;
  var cu = -0.05 * h, cv = 0.6 * h, R = 0.38 * h, T = Math.max(3, 0.22 * h);
  var startA = 150 * Math.PI / 180, endA = (90 - curl * 150) * Math.PI / 180;
  var fall = crash * h * 0.45;   // how far the lip has dropped while crashing
  function surface(u) {          // height of the swell (without the lip)
    if (u < -back || u > 0) return -1;
    var hs = u <= crestU ? crestV * ease((u + back) / (back + crestU)) : crestV * Math.pow(u / crestU, 2);
    return hs * (1 - crash * 0.55);
  }
  function lip(u, v) {
    if (crash >= 1) return false;
    var du = u - cu, dv = v + fall - cv;
    if (du > R || du < -R || dv > R || dv < -R) return false;   // nowhere near the lip
    var r = Math.sqrt(du * du + dv * dv);
    if (r > R || r < R - T) return false;
    var a = Math.atan2(dv, du);
    return a <= startA && a >= endA;
  }
  base = Math.round(base) | 0;
  var x0 = Math.round(front - dir * (back + 1)), x1 = Math.round(front + dir * (R + 3));
  var xa = Math.min(x0, x1), xb = Math.max(x0, x1), lo = Math.max(sc.L, xa) | 0, hi = Math.min(sc.R - 1, xb) | 0;
  if (lo > hi) return;
  // Which pixels are in the wave, and which in its lip, worked out once (with
  // one more all round): every pixel looks at itself and its four neighbours.
  var top = Math.max(-sc.sky, Math.floor(base - h - 2)) | 0, high = base - top + 3, surf = [], IN = 1, LIP = 2;
  var cells = new Uint8Array((hi - lo + 3) * high);   // column by column, from one below the base up
  for (var i = 0; i < hi - lo + 3; i++) {
    var u = (i + lo - 1 - front) * dir, s = surface(u), near = Math.abs(u - cu) <= R;
    surf.push(s);
    for (var v = 0; v < high - 1; v++) {
      var foam = near && lip(u, v);
      cells[i * high + v + 1] = (foam || v <= s ? IN : 0) | (foam ? LIP : 0);
    }
  }
  var bits = sc.bits, foamT = Math.floor(t * 12) | 0, lipT = Math.floor(t * 8) | 0;
  for (var x = lo; x <= hi; x++) {
    u = (x - front) * dir;
    var c = (x - sc.cam) | 0, bit = 1 << c, word = (top + sc.sky) * sc.S + (c >> 5) | 0;
    for (var y = top; y <= base; y++, word += sc.S) {
      v = base - y;
      var at = (x - lo + 1) * high + v + 1;
      if (!cells[at]) continue;
      // While crashing, pixels drop out so the wave breaks up into foam.
      if (crash > 0 && hash(x * 73 + y * 31 + foamT) < crash * 0.55) continue;
      var edge = !cells[at - high] || !cells[at + high] || !cells[at + 1] || (v > 0 && !cells[at - 1]);
      var ink;
      if (edge) ink = 1;
      else if (cells[at] & LIP) ink = hash(x * 13 + y * 7 + lipT) < 0.12 ? 0 : 1;   // the lip is foam
      else {
        var depth = surf[x - lo + 1] - v;
        if (depth < 2 && u > -h * 0.9) ink = 1;                       // foam along the crest
        else ink = hash(Math.round(x * dir + t * 10) * 31 + y * 17) < 0.03 ? 1 : 0;   // glints in the water
      }
      if (y + sc.sky >= sc.rows) break;
      if (ink) bits[word] |= bit; else bits[word] &= ~bit;
      sc.px(x, y, ink);
    }
  }
  // Spray falling off the tip of the lip, and mist blowing off the crest.
  var tipU = cu + R * Math.cos(endA), tipV = cv - fall + R * Math.sin(endA);
  for (i = 0; i < 10 && curl > 0.4 && crash < 0.8; i++) {
    var k = (t * 1.6 + hash(i * 7)) % 1;
    sc.px(front + dir * (tipU + k * 2 + (hash(i * 3) - 0.5) * 3), base - tipV + k * k * Math.max(2, tipV), 1);
  }
  for (i = 0; i < (o.spray || 0); i++) {
    var k2 = (t * 0.9 + hash(i * 17)) % 1;
    var sx = front + dir * (-0.4 * h - hash(i * 3) * h * 0.8 - k2 * 6);
    if (hash(i + Math.floor(t * 10)) < 0.7) sc.px(sx, base - h * (1 - crash * 0.6) - 1 - k2 * 5, 1);
  }
}

// Churning white water: a band of foam hh tall from x0 to x1.
function whitewater(sc, x0, x1, base, hh, t) {
  if (sc.dry) return;
  var a = Math.max(sc.L, Math.round(Math.min(x0, x1))), b = Math.min(sc.R, Math.round(Math.max(x0, x1)));
  for (var x = a; x < b; x++) {
    var taper = Math.min(1, (x - a) / 6, (b - x) / 6);
    var ch = Math.round(hh * taper * (0.6 + 0.4 * hash(x * 5 + Math.floor(t * 5))));
    for (var y = base - ch; y <= base; y++) {
      var top = y === base - ch;
      sc.px(x, y, top || hash(x * 17 + y * 31 + Math.floor(t * 10)) < 0.5 ? 1 : 0);
    }
  }
}

// ------------------------------------------------------------- fire & smoke

// Flames standing on `base` over [x, x + w): tongues with an ink outline, a
// dark middle and a small bright core, flickering. k 0..1 is how big they are.
function fire(sc, x, base, w, h, t, k, seed) {
  if (sc.dry) return;
  t = amb(t);   // background: the slow clock
  if (k <= 0) return;
  x = Math.round(x);
  var H = [];
  for (var i = 0; i < w; i++) {
    var env = Math.sin(Math.PI * (i + 0.5) / w);
    // a few broad tongues that rise and fall, rather than column noise
    var tongue = 0.55 + 0.45 * Math.sin(i * 0.9 + t * 7 + seed) * Math.sin(i * 0.37 - t * 5 + seed * 2);
    H.push(Math.round(h * k * env * (0.45 + tongue * 0.75)));
  }
  for (i = 0; i < w; i++) {
    for (var v = 0; v < H[i]; v++) {
      var edge = v >= H[i] - 1 || i === 0 || i === w - 1 || v >= (H[i - 1] || 0) || v >= (H[i + 1] || 0);
      var core = v < H[i] * 0.4 && v < 5;
      sc.px(x + i, base - v, edge || core ? 1 : 0);
    }
    if (H[i] > 3 && hash(i * 13 + Math.floor(t * 7) + seed) < 0.2) {   // sparks
      var s = (t * 3 + hash(i + seed)) % 1;
      sc.px(x + i + Math.round(Math.sin(t * 5 + i) * 2), base - H[i] - 2 - s * 8, 1);
    }
  }
}

// Smoke rising from (x, y): puffs that grow and drift with the wind.
function smoke(sc, x, y, t, n, seed, wind) {
  if (sc.dry) return;
  t = amb(t);   // background: the slow clock
  for (var i = 0; i < n; i++) {
    var k = (t * 0.45 + i / n + hash(seed + i) * 0.2) % 1;
    var px = x + (wind || 4) * k * 6 + Math.sin(t * 2 + i) * 2, py = y - k * 26;
    sc.spr(k < 0.35 ? SPRITES.puff : SPRITES.smoke, Math.round(px) - (k < 0.35 ? 2 : 5), Math.round(py));
  }
}

// ----------------------------------------------------------------- brawls
// A cartoon fight: a dust ball with fists, boots, a hook and a pitchfork
// poking out of it, and stars flying off.
var FLYING = null;   // what flies out of a brawl
function fightCloud(sc, cx, cy, r, t) {
  FLYING = FLYING || [SPRITES.boot, SPRITES.star, ["#..", "#.#", ".#."], ["##", "##"], SPRITES.pitchfork.slice(0, 5), SPRITES.star];
  cx += Math.round(Math.sin(t * 13) * 2); cy += Math.round(Math.cos(t * 17));
  sc.focus = { x: cx, y: cy };
  sc.him = cx;
  if (sc.dry) return;
  for (var y = Math.floor(cy - r); y <= cy + r; y++) for (var x = Math.floor(cx - r * 1.5); x <= cx + r * 1.5; x++) {
    var a = Math.atan2(y - cy, (x - cx) / 1.5), rr = r * (0.85 + 0.15 * Math.sin(a * 6 + t * 20));
    var d = Math.hypot((x - cx) / 1.5, y - cy);
    if (d > rr) continue;
    sc.px(x, y, d > rr - 1 ? 1 : (((x + y + Math.floor(t * 12)) % 3) === 0 ? 1 : 0));
  }
  for (var i = 0; i < 3; i++) {
    var slot = Math.floor(t * 4) + i * 7;
    var ang = hash(slot) * Math.PI * 2, b = FLYING[Math.floor(hash(slot * 3) * FLYING.length)];
    sc.spr(b, cx + Math.cos(ang) * r * 1.5 - 1, cy + Math.sin(ang) * r - 1);
  }
  for (i = 0; i < 4; i++) {
    var k = (t * 1.5 + i / 4) % 1, a2 = hash(i * 11 + Math.floor(t * 1.5 + i / 4)) * Math.PI * 2;
    sc.spr(SPRITES.star, cx + Math.cos(a2) * (r * 1.5 + k * 12), cy + Math.sin(a2) * (r + k * 6) - k * 4);
  }
}

// Stars circling over a dazed head at (x, y).
function dizzy(sc, x, y, t) {
  for (var i = 0; i < 3; i++) {
    var a = t * 5 + i * Math.PI * 2 / 3;
    sc.spr(SPRITES.star, Math.round(x + Math.cos(a) * 7) - 1, Math.round(y + Math.sin(a) * 2) - 1);
  }
}

// The burly villager. face 1 = right, -1 = left. pose: "stand" | "run" |
// "shake" | "flat". With a pitchfork unless o.fork === false.
var PITCHFORK_H = rotate90(SPRITES.pitchfork, 1);
var FARMER_FLAT = rotate90(SPRITES.farmer, -1);
function farmer(sc, x, gy, pose, face, t, o) {
  o = o || {};
  x = Math.round(x); gy = Math.round(gy);
  var flip = face < 0, rows = pose === "run" ? SPRITES.farmerRun : pose === "shake" ? SPRITES.farmerShake : pose === "flat" ? FARMER_FLAT : SPRITES.farmer;
  var g = spriteGrid(rows), left = x - Math.floor(g.w / 2), top = gy - g.bottom;
  if (o.fork !== false && pose === "stand") sc.spr(SPRITES.pitchfork, flip ? left + 1 : left + g.w - 6, top - 4);
  sc.spr(rows, left, top, { flip: flip });
  if (o.fork !== false && pose === "run") sc.spr(PITCHFORK_H, flip ? left - 9 : left + g.w - 6, top + 9, { flip: flip });
  if (o.fork !== false && pose === "shake") sc.spr(SPRITES.pitchfork, flip ? left + 3 : left + g.w - 7, top - 12 + (Math.floor(t * 6) % 2));
  if (o.hat) sc.spr(SPRITES.hatSide, left - 1 + (flip ? 1 : 0), top - 5, { flip: flip });
  if (o.bicorne) sc.spr(SPRITES.bicorne, left + 3, top - 2, { flip: flip });
  return top;
}

// ----------------------------------------------------------------- cannons
// A cannonball fired at `at` from (x0, y0), landing at (x1, y1) after `dur`
// seconds. Draws the muzzle smoke and the ball; returns how long ago it
// landed (negative while still flying).
function cannon(sc, t, at, x0, y0, x1, y1, dur) {
  var d = t - at;
  if (d < 0) return -1;
  if (d < 0.5) sc.spr(d < 0.2 ? SPRITES.burst : SPRITES.puff, x0 - (d < 0.2 ? 4 : 2), y0 - 3);
  if (d < dur) {
    var k = d / dur;
    sc.spr(SPRITES.ball, lerp(x0, x1, k) - 2, lerp(y0, y1, k) + hop(k, 16) - 2);
  }
  return d - dur;
}
// What happens where a ball lands, `since` seconds after: "splash" in the
// sea, "hit" on wood or a house.
function impact(sc, since, x, y, kind, seed) {
  if (since < 0 || since > 1.6) return;
  if (kind === "splash") {
    if (since < 0.8) {
      var hh = Math.round(hop(since / 0.8, 10));
      sc.spr(SPRITES.splash, x - 6, y - 4 + hh);
      sc.line(x - 1, y, x - 1, y + hh, 1); sc.line(x + 1, y, x + 1, y + hh * 0.7, 1);
    }
    return;
  }
  if (since < 0.25) sc.spr(SPRITES.burst, x - 4, y - 3);
  for (var i = 0; i < 6; i++) {
    var k = since / 1.2, ang = -Math.PI * (0.15 + hash(seed + i) * 0.7);
    if (k < 1) sc.spr(SPRITES.chunk, x + Math.cos(ang) * k * 20, y + Math.sin(ang) * k * 18 + k * k * 22);
  }
  if (since > 0.15) smoke(sc, x - 2, y - 2, since, 2, seed, 2);
}

// ----------------------------------------------------------- transitions
// A wall of foam sweeping across the bar: drawOld until `at`, then the foam
// covers it from left to right, then uncovers drawNew(localTime) the same
// way. Returns true while the new place is showing.
// (On the bar it crosses the whole picture, so there the Player draws it: the
// scene only says how long ago the place changed.)
var SWEEP = 1.6;
function sweep(sc, t, at, drawOld, drawNew) {
  var W = sc.W, d = t - at, span = W + 24;
  if (d < 0) { drawOld(t); return false; }
  if (sc.wide) { sc.cut = d; drawNew(Math.max(0, d - 0.8)); return true; }
  if (sc.sky && !sc.wide && d < 1.6) return sweepTall(sc, t, d, drawOld, drawNew);
  var edge, newPart = d >= 0.8;
  if (!newPart) {
    drawOld(t);
    edge = -12 + span * ease(d / 0.8);
    for (var x = 0; x < Math.min(W, edge); x++) for (var y = 0; y < sc.H; y++) sc.px(x, y, 0);
  } else {
    drawNew(d - 0.8);
    edge = -12 + span * ease((d - 0.8) / 0.8);
    for (x = Math.max(0, Math.round(edge)); x < W; x++) for (y = 0; y < sc.H; y++) sc.px(x, y, 0);
    if (d >= 1.6) return true;
  }
  for (y = 0; y < sc.H; y++) for (var j = -6; j <= 6; j++) {   // the foam front itself
    var xx = Math.round(edge + j + Math.sin(y * 0.5 + t * 9) * 2);
    sc.px(xx, y, hash(xx * 7 + y * 13 + Math.floor(t * 12)) < 0.45 - Math.abs(j) * 0.05 ? 1 : 0);
  }
  sc.focus = { x: edge, y: 20 };
  return newPart;
}

// The same, full screen: one wave of foam rolls across under the sky, the old
// place ahead of it and the new one already there behind it.
function sweepTall(sc, t, d, drawOld, drawNew) {
  var W = sc.W, sky = sc.bits.slice();
  drawOld(t);
  depths(sc, t);
  var old = sc.bits.slice(), edge = Math.round(-12 + (W + 24) * ease(d / 1.6));
  sc.bits.set(sky);
  drawNew(Math.max(0, d - 0.8));
  depths(sc, Math.max(0, d - 0.8));
  sc.copy(old, edge, W, 0, sc.rows);
  for (var y = -6; y < sc.H + sc.deep; y++) {
    var thick = Math.min(9, (y + 8) * 0.8), mid = edge + Math.sin(y * 0.22 + t * 6) * 3 + y * 0.12;
    for (var j = -Math.ceil(thick); j <= thick; j++) {
      var x = Math.round(mid + j);
      sc.px(x, y, hash(x * 7 + y * 13 + Math.floor(t * 12)) < 0.75 - Math.abs(j) / thick * 0.45 ? 1 : 0);
    }
  }
  return d >= 0.8;
}

// ------------------------------------------------------------- washed up
// The shared ending after losing at sea: he lies on the sand, comes round,
// and then, depending on o.end:
//   "hat"   his hat floats in; he fetches it and walks off
//   "crab"  a crab walks off wearing his hat; he chases it
//   "build" (no hook: o.hook "stump") he finds a fork and builds a new hook
var WASHED_DUR = { hat: 14, crab: 12, build: 18 };
function washedUp(sc, t, o) {
  o = o || {};
  var W = sc.W, shore = Math.round(W * 0.62), lieX = shore - 20, end = o.end || "hat";
  land(sc, 0, shore + 1);
  palm(sc, W * 0.1);
  sc.spr(SPRITES.barrel, Math.round(W * 0.3), GROUND - 8);
  sc.spr(SPRITES.plank, shore - 56, GROUND - 3);
  sea(sc, t, shore, W, 1);
  swash(sc, shore - Math.max(0, Math.sin(t * 1.1 - 0.4)) * 16, shore + 3, t);
  var hook = end === "build" && t < 12.8 ? "stump" : (o.hook || "hook");
  var pose = "lie", face = 0, x = lieX, hat = false, gy = GY;
  if (t < 2.6) pose = hook === "stump" ? "lieStump" : "lie";
  else if (t < 3.4) pose = "lieAwake";
  else if (t < 5.4) { pose = "sit"; face = 1; }
  else if (t < 6.2) { pose = "blink"; x = lieX + (Math.floor(t * 12) % 2); }
  // where the hat is (when it matters)
  var hatX = null, hatY = 0;
  if (end === "hat") {
    if (t < 7.4) { hatX = lerp(W * 0.92, shore + 4, clamp(t / 7.4, 0, 1)); hatY = seaY(hatX, t, 1) - 5; }
    else if (t < 8.4) { hatX = shore + 4; hatY = GROUND - 6; }
    if (t >= 6.2) {
      var keys = [[6.2, lieX], [6.8, lieX], [8.2, shore - 6], [8.9, shore - 6], [10.5, shore - 6], [14, -16]];
      x = path(t, keys);
      var dir = moving(t, keys);
      hat = t >= 8.9;
      if (dir) { pose = walkPose(t, hat ? "happy" : null); face = dir; }
      else if (t < 6.8) { pose = "stand"; face = 1; }
      else if (t < 8.9) { pose = "hold"; face = 1; hatX = null; }
      else pose = t % 0.6 < 0.3 ? "cheer" : "happy";
      if (t >= 8.2 && t < 8.9) { var hd = pirateHand("hold", x, GY, 1); sc.spr(SPRITES.hatSide, hd.x - 6, hd.y - 6); }
    }
    if (hatX !== null) sc.spr(SPRITES.hatSide, hatX - 8, hatY);
    if (during(t, 6.2, 6.8)) emote(sc, "exclaim", x, GY - 27);
  } else if (end === "crab") {
    var cx = path(t, [[6.2, shore + 12], [7.6, shore - 2], [9.4, lieX - 30], [12, -40]]);
    if (t >= 6.2) {
      sc.spr(Math.floor(t * 8) % 2 ? SPRITES.crab1 : SPRITES.crab2, cx - 3, GROUND - 5);
      sc.spr(SPRITES.hatSide, cx - 8, GROUND - 11, { flip: true });
    }
    if (during(t, 6.2, 7)) { pose = "stand"; face = 0; }
    else if (during(t, 7, 7.6)) { pose = "shock"; emote(sc, "exclaim", x, GY - 27); }
    else if (during(t, 7.6, 9)) pose = "angry";
    else if (t >= 9) { x = path(t, [[9, lieX], [12, -30]]); pose = runPose(t); face = -1; }
  } else if (end === "build") {
    var forkX = lieX - 30;
    if (t < 8.8) sc.spr(SPRITES.fork, forkX - 2, GROUND - 5);
    if (during(t, 7.2, 8.8) && t % 0.5 < 0.3) sc.spr(SPRITES.sparkle, forkX - 3, GROUND - 12);
    if (during(t, 6.2, 7.2)) pose = "sad";
    else if (during(t, 7.2, 7.8)) { pose = "stand"; face = -1; emote(sc, "exclaim", x, GY - 27); }
    else if (during(t, 7.8, 8.8)) { x = path(t, [[7.8, lieX], [8.8, forkX + 8]]); pose = walkPose(t); face = -1; }
    else if (during(t, 8.8, 12.8)) {
      x = forkX + 8; face = -1;
      var up = (t * 3) % 1 < 0.5;
      pose = up ? "sitWork" : "sit";
      var hand = pirateHand(pose, x, GY, -1);
      sc.spr(SPRITES.hammer, hand.x - 2, hand.y - 5);
      if (!up && (t * 3) % 1 < 0.62) { sc.spr(SPRITES.star, hand.x - 6, GY - 9); sc.px(hand.x - 9, GY - 12, 1); sc.px(hand.x - 3, GY - 13, 1); }
    } else if (t >= 12.8) {
      x = path(t, [[12.8, forkX + 8], [15.6, forkX + 8], [18, W * 0.5]]);
      if (t < 13.4) pose = "stand";
      else if (t < 15.6) {
        pose = t % 0.6 < 0.3 ? "cheer" : "happy";
        if (pose === "cheer" && t % 0.3 < 0.2) sc.spr(SPRITES.sparkle, x + 7, GY - 28);
      } else { pose = walkPose(t, "happy"); face = 1; }
    }
  }
  if (pose === "lie" || pose === "lieStump" || pose === "lieAwake") gy = GY;
  pirate(sc, pose, x, gy, face, { hat: hat, hook: hook });
  if (during(t, 3.4, 5.8)) dizzy(sc, x + 1, pirateTop("sit", GY, 1) + 5, t);
  if (during(t, 5.4, 6.2)) {   // shaking the water off
    for (var i = 0; i < 6; i++) {
      var k = ((t - 5.4) * 2 + i / 6) % 1;
      sc.px(x + (i % 2 ? 1 : -1) * (8 + k * 6), GY - 18 + hop(k, 5) + k * 10, 1);
    }
  }
}

// ---------------------------------------------------------------- hammock
// Strung between two palms. When he is in it: the hat tipped over his face
// at one end, boots at the other, his hook hanging over the side.
function hammock(sc, x0, x1, t, o) {
  if (sc.dry) return;
  o = o || {};
  var y = 24, sag = 6, a = x0 + 6, b = x1 - 6, sway = o.sway || 0;
  sc.line(x0, 20, a, y, 1);
  sc.line(x1, 20, b, y, 1);
  function curve(u) { return { x: lerp(a, b, u) + Math.sin(Math.PI * u) * sway, y: y + Math.sin(Math.PI * u) * sag }; }
  if (o.full) {   // the body inside, a bulge above the cloth
    for (var u = 0.12; u <= 0.9; u += 0.01) {
      var p = curve(u), bulge = Math.round(4 * Math.sin(Math.PI * (u - 0.12) / 0.78));
      for (var j = 1; j <= bulge; j++) sc.px(p.x, p.y - j, j === bulge ? 1 : 1);
    }
    var hd = curve(0.13);
    sc.spr(SPRITES.napHead, Math.round(hd.x) - 7, Math.round(hd.y) - 9);
    var ft = curve(0.88);
    sc.spr(SPRITES.boot, Math.round(ft.x) - 1, Math.round(ft.y) - 7);
    sc.spr(SPRITES.boot, Math.round(ft.x) + 2, Math.round(ft.y) - 6);
    var hk = curve(0.55);   // the hook hanging over the edge
    sc.line(hk.x, hk.y + 1, hk.x, hk.y + 3, 1);
    sc.spr(["#..", "#.#", ".#."], Math.round(hk.x), Math.round(hk.y) + 4);
  }
  for (var s = 0, lastX, lastY; s <= 1.0001; s += 0.005) {   // the cloth: a thick curve with a net pattern
    var q = curve(s), qx = Math.round(q.x), qy = Math.round(q.y);
    if (qx === lastX && qy === lastY) continue;
    lastX = qx; lastY = qy;
    sc.px(qx, qy, 1); sc.px(qx, qy + 1, 1);
    if (qx % 3 === 0) sc.px(qx, qy - 1, 1);
  }
}

// ------------------------------------------------------------------ scenes

var SCENES = [];

// ===================================================================== beach

SCENES.push({
  id: "stroll", name: "Beach stroll", group: "Beach", dur: 26,
  about: "Walks, looks around, stretches, naps under the palm until a coconut lands on his hat.",
  draw: function (sc, t) {
    var W = sc.W, palmX = Math.round(W * 0.72);
    land(sc, 0, W);
    palm(sc, palmX);
    var keys = [[0, W * 0.1], [5, W * 0.36], [10.5, W * 0.36], [15, palmX - 20]];
    var x = path(t, keys), dir = moving(t, keys), pose, face = 0;
    if (dir) { pose = walkPose(t); face = dir; }
    else if (t < 7) pose = idlePose(t);
    else if (t < 7.8) { pose = "stand"; face = -1; }
    else if (t < 8.6) { pose = "stand"; face = 1; }
    else if (t < 10.5) pose = (t % 0.9 < 0.6) ? "yawn" : "stand";
    else if (t < 16.2) pose = t % 3 < 0.15 ? "sitBlink" : "sit";
    else if (t < 21.2) pose = "sleep";
    else if (t < 22.4) pose = "shock";
    else if (t < 24) pose = "angry";
    else pose = idlePose(t);
    var gy = GY;
    if (t >= 21.2 && t < 21.6) gy -= Math.round(hop((t - 21.2) / 0.4, 4));
    pirate(sc, pose, x, gy, face);
    var top = pirateTop("sleep", GY);
    if (t > 16.4 && t < 21.2) {
      for (var i = 0; i < 3; i++) {
        var k = ((t - 16.4) * 0.45 + i / 3) % 1;
        if (k < 0.85) sc.spr(SPRITES.zz, x + 6 + k * 8, top - 2 - k * 12);
      }
    }
    // The coconut: falls from the crown, bonks the hat, rolls away.
    var hx = x + 1, hy = top - 3;
    if (t > 20.3 && t < 21.2) {
      var kk = (t - 20.3) / 0.9;
      sc.spr(SPRITES.coconut, lerp(palmX - 2, hx, kk), lerp(GROUND - 24, hy, kk * kk));
    } else if (t >= 21.2 && t < 23) {
      var k2 = (t - 21.2) / 1.8;
      sc.spr(SPRITES.coconut, hx + k2 * 40, Math.min(GROUND - 4, hy + hop(k2 * 1.6, 8) + k2 * 30));
    } else if (t >= 23) sc.spr(SPRITES.coconut, hx + 40, GROUND - 4);
    if (t > 21.2 && t < 22.4) emote(sc, "exclaim", x, pirateTop("shock", GY) - 2);
  }
});

SCENES.push({
  id: "hammock", name: "Hammock nap", group: "Beach", dur: 26,
  about: "Yawns, climbs into his hammock and dozes off. A crab pinches his toe; he goes flying. Grumbles, climbs back in.",
  draw: function (sc, t) {
    var W = sc.W, pA = Math.round(W * 0.4), pB = pA + 64, mid = (pA + pB) / 2;
    land(sc, 0, W);
    palm(sc, pA, true);
    palm(sc, pB);
    var inside = during(t, 7, 14.4) || t >= 21;
    var sway = inside ? Math.sin(t * 1.7) * 1.5 : t >= 14.4 && t < 21 ? Math.sin(t * 6) * 4 * Math.max(0, 1 - (t - 14.4) / 4) : 0;
    hammock(sc, pA, pB, t, { full: inside, sway: sway });
    if (inside) {
      for (var i = 0; i < 3; i++) {
        var k = (t * 0.45 + i / 3) % 1;
        if (k < 0.85) sc.spr(SPRITES.zz, pA + 10 + k * 8, 12 - k * 12);
      }
      sc.focus = { x: mid, y: 20 };
    }
    // the crab: walks in, hops onto his boot, pinches, falls, runs away
    var boot = { x: pB - 12, y: 23 };
    if (t >= 10 && t < 19) {
      var cx, cy = GROUND - 5;
      if (t < 13.6) cx = lerp(W + 8, boot.x + 4, (t - 10) / 3.6);
      else if (t < 14.2) { var hk = (t - 13.6) / 0.6; cx = lerp(boot.x + 4, boot.x, hk); cy = lerp(GROUND - 5, boot.y - 4, hk) + hop(hk, 6); }
      else if (t < 14.8) { cx = boot.x; cy = boot.y - 4; }
      else if (t < 15.3) { cx = boot.x; cy = lerp(boot.y - 4, GROUND - 5, (t - 14.8) / 0.5); }
      else if (t < 16.6) cx = boot.x;
      else cx = lerp(boot.x, W + 10, (t - 16.6) / 2.4);
      var pinch = during(t, 14.2, 14.8) && t % 0.2 < 0.1;
      // on the bar he digs himself out of the sand, and back in
      if (sc.wide) cy += 6 * Math.max(0, 1 - (t - 10) / 0.4, 1 - (19 - t) / 0.4);
      sc.spr(pinch || Math.floor(t * 8) % 2 ? SPRITES.crab1 : SPRITES.crab2, cx - 3, cy, { clipY: GROUND });
    }
    if (inside) return;
    var pose = "stand", face = 0, x = mid, gy = GY;
    if (t < 5) { x = path(t, [[0, -14], [5, mid]]); pose = walkPose(t); face = 1; }
    else if (t < 6.4) pose = (t % 0.9 < 0.6) ? "yawn" : "blink";
    else if (t < 7) { var j = (t - 6.4) / 0.6; gy = lerp(GY, 26, j) + hop(j, 6); pose = "cheer2"; }
    else if (t < 15.4) {   // flung out of the hammock, tumbling onto the sand
      var f = (t - 14.4) / 1;
      x = lerp(mid, pA + 4, f); gy = lerp(24, GY, f) + hop(f, 14);
      pose = ["tumble1", "tumble2", "tumble3"][Math.floor(t * 10) % 3];
    } else if (t < 16.6) { x = pA + 4; pose = "lieHat"; }
    else if (t < 18.4) { x = pA + 4; pose = "angry"; face = 0; }
    else if (t < 19.4) { x = path(t, [[18.4, pA + 4], [19.4, mid]]); pose = walkPose(t, "angry"); face = 1; }
    else if (t < 20.4) { x = mid; pose = (t % 0.9 < 0.6) ? "yawn" : "stand"; }
    else { x = mid; var j2 = (t - 20.4) / 0.6; gy = lerp(GY, 26, j2) + hop(j2, 6); pose = "cheer2"; }
    pirate(sc, pose, x, gy, face);
    if (during(t, 14.4, 15)) emote(sc, "exclaim", x, gy - 28);
  }
});

SCENES.push({
  id: "dig", name: "Treasure dig", group: "Beach", dur: 24,
  about: "Checks his map, finds the X, digs, pulls up a chest and dances in the gold.",
  draw: function (sc, t) {
    var W = sc.W, palmX = Math.round(W * 0.16), stopX = Math.round(W * 0.46), xMark = stopX + 17;
    land(sc, 0, W);
    palm(sc, palmX);
    var digging = t >= 8.2 && t < 15, dug = clamp((t - 8.2) / 6.8, 0, 1);
    if (t >= 8.2) {   // the hole, and the pile of sand growing behind him
      var hw = 6 + Math.round(dug * 4), depth = 1 + Math.round(dug * 2);
      sc.rect(xMark - hw / 2, GROUND, hw, depth + 1, 0);
      sc.line(xMark - hw / 2 - 1, GROUND, xMark - hw / 2 - 1, GROUND + depth, 1);
      sc.line(xMark + hw / 2, GROUND, xMark + hw / 2, GROUND + depth, 1);
      var ph = Math.round(dug * 5), pc = stopX - 14;
      for (var dx = -ph * 2; dx <= ph * 2; dx++) {
        var hgt = Math.round(ph * (1 - (dx * dx) / (ph * ph * 4 + 0.01)));
        for (var yy = 0; yy < hgt; yy++) sc.px(pc + dx, GROUND - 1 - yy, yy === hgt - 1 || ((pc + dx + yy) & 1) ? 1 : 0);
      }
    } else if (t >= 6.5 && (t * 4 % 1) < 0.7) sc.spr(SPRITES.xmark, xMark - 2, GROUND - 5);
    var keys = [[0, -12], [5, stopX], [7.2, stopX], [8.2, xMark - 11]];
    var x = path(t, keys), pose, face = 1, prop = null;
    if (t < 5) { pose = sneakPose(t); prop = "map"; }
    else if (t < 6.5) { pose = "holdUp"; prop = "map"; }
    else if (t < 7.2) { pose = "shock"; face = 0; }
    else if (t < 8.2) pose = walkPose(t);
    else if (digging) pose = ((t - 8.2) % 1.1) < 0.55 ? "hold" : "dig";
    else if (t < 15.6) { pose = "shock"; face = 0; }
    else if (t < 17.5) pose = "hold";
    else { pose = (t % 0.8 < 0.4) ? "cheer" : "happy"; face = 0; }
    var gy = GY;
    if (t > 18 && pose === "cheer") gy -= 2;
    pirate(sc, pose, x, gy, face);
    var hand = pirateHand(pose, x, gy, face);
    if (prop === "map") sc.spr(SPRITES.map, hand.x - 4, hand.y - (pose === "holdUp" ? 9 : 6));
    if (t >= 6.5 && t < 7.2) emote(sc, "exclaim", x, pirateTop("shock", GY) - 2);
    if (digging) {
      var up = ((t - 8.2) % 1.1) < 0.55;
      sc.spr(SPRITES.shovel, hand.x - 1, up ? hand.y - 9 : GROUND - 8);
      var since = ((t - 8.2) % 1.1) - 0.55;
      if (since > 0 && since < 0.5) {
        for (var i = 0; i < 4; i++) {
          var k = since / 0.5;
          sc.px(xMark - k * (16 + i * 4), GROUND - 2 + hop(k, 6 + i * 2), 1);
        }
      }
    }
    if (t >= 15) {   // the chest comes up, then opens in a burst of coins
      var cy = t < 15.6 ? GROUND - 2 : lerp(GROUND - 2, GROUND - 7, clamp((t - 15.6) / 1.5, 0, 1));
      if (t < 17.5) sc.spr(SPRITES.chest, xMark - 6, Math.round(cy), { clipY: GROUND + 1 });
      else {
        sc.spr(SPRITES.chestOpen, xMark - 6, GROUND - 9);
        for (var c = 0; c < 6; c++) {
          var kk = ((t - 17.5) * 0.9 + c / 6) % 1;
          sc.spr(SPRITES.coin, xMark - 2 + (c - 2.5) * kk * 7, GROUND - 12 + hop(kk, 12) + kk * 4);
        }
        if (t % 0.5 < 0.3) sc.spr(SPRITES.sparkle, xMark + 6, GROUND - 16);
        if ((t + 0.25) % 0.5 < 0.3) sc.spr(SPRITES.sparkle, xMark - 9, GROUND - 14);
      }
      if (t < 15.6 && t % 0.2 < 0.12) sc.spr(SPRITES.sparkle, xMark - 2, GROUND - 6);
    }
  }
});

SCENES.push({
  id: "tame", name: "New parrot", group: "Beach", dur: 24,
  about: "A wild parrot circles; he holds out a cracker; it lands on his hand, eats, hops on his shoulder and they stroll off singing.",
  draw: function (sc, t) {
    var W = sc.W, palmX = Math.round(W * 0.84), px0 = Math.round(W * 0.42);
    land(sc, 0, W);
    palm(sc, palmX);
    var keys = [[0, px0], [13.2, px0], [21, W * 0.7]];
    var x = path(t, keys), dir = moving(t, keys), pose, face = 0;
    if (dir) { pose = walkPose(t, "happy"); face = 1; }
    else if (t < 2.5) pose = idlePose(t);
    else if (t < 5) pose = "lookUp";
    else if (t < 12) { pose = "holdUp"; face = -1; }       // facing left: his hand is the near one
    else if (t < 13.2) { pose = "holdHappy"; face = -1; }
    else pose = t % 1 < 0.5 ? "happy" : "stand";
    var hand = pirateHand("holdUp", px0, GY, -1), top = pirateTop("stand", GY);
    // the parrot: fly in, circle, land on the hand, peck, hop to the shoulder
    var bx, by, perched = false, flipB = false;
    if (t < 3) {   // (on the bar, down from above)
      bx = lerp(-12, W * 0.62, t / 3); by = 4 + Math.sin(t * 3) * 2 - (sc.wide ? 18 * Math.max(0, 1 - t) : 0);
    }
    else if (t < 8) { var a = (t - 3) * 1.4; bx = px0 + Math.cos(a) * 46; by = 6 + Math.sin(a) * 3; flipB = Math.sin(a) > 0; }
    else if (t < 9.5) { var k = (t - 8) / 1.5; bx = lerp(px0 - 52, hand.x - 2, k); by = lerp(6, hand.y - 12, k); }
    else if (t < 12.5) { bx = hand.x - 2; by = hand.y - 12 + (Math.floor(t * 5) % 2); perched = true; }
    else if (t < 13.2) { var k2 = (t - 12.5) / 0.7; bx = lerp(hand.x - 2, x - 11, k2); by = lerp(hand.y - 12, top + 3, k2) + hop(k2, 6); perched = true; }
    else { bx = x - 11; by = top + 3 + (Math.floor(t * 6) % 2 && dir ? 1 : 0); perched = true; }
    var onShoulder = t >= 13.2;
    if (onShoulder) sc.spr(SPRITES.parrot, Math.round(x - 16), Math.round(by));
    pirate(sc, pose, x, GY, face);
    if (t >= 5 && t < 11.5) sc.spr(SPRITES.cracker, hand.x - 3, hand.y - 3);
    if (perched && !onShoulder) sc.spr(SPRITES.parrot, Math.round(bx - 5), Math.round(by), { flip: flipB });
    else if (!perched) sc.spr(Math.floor(t * 8) % 2 ? SPRITES.parrotFly1 : SPRITES.parrotFly2, Math.round(bx - 6), Math.round(by), { flip: flipB });
    if (t > 2.5 && t < 4) emote(sc, "question", x, top - 2);
    if (t > 11.6 && t < 13) emote(sc, "heart", x + 4, top - 2);
    if (t > 17 && t < 21) {
      for (var n = 0; n < 2; n++) {
        var kk = ((t - 17) * 0.6 + n / 2) % 1;
        sc.spr(SPRITES.note, bx - 6 - kk * 6, by - 3 - kk * 10);
      }
    }
  }
});

SCENES.push({
  id: "lose", name: "Lost parrot", group: "Beach", dur: 24,
  about: "Out walking together until a pretty parrot flies by. His parrot follows her. He chases, jumps, misses; a feather drifts down onto his hat.",
  draw: function (sc, t) {
    var W = sc.W;
    land(sc, 0, W);
    palm(sc, W * 0.12);
    var keys = [[0, W * 0.5], [5, W * 0.78], [7.4, W * 0.78], [10.5, W * 0.48], [11.3, W * 0.44], [24, W * 0.44]];
    var x = path(t, keys), dir = moving(t, keys), pose, face = dir, gy = GY;
    if (t < 5) pose = walkPose(t, "happy");
    else if (t < 6.6) pose = idlePose(t);
    else if (t < 7.4) { pose = "shock"; face = 0; }
    else if (t < 10.5) pose = runPose(t, "shock");
    else if (t < 11.3) { pose = "cheer"; face = -1; gy = GY + Math.round(hop((t - 10.5) / 0.8, 10)); }
    else if (t < 14) { pose = "sad"; face = 0; }
    else pose = t % 3 < 0.15 ? "sitBlink" : "sitSad";
    var top = pirateTop(pose, gy, face);
    if (t < 6.4) sc.spr(SPRITES.parrot, Math.round(x - 16), pirateTop("stand", gy) + 3 + (dir && Math.floor(t * 6) % 2 ? 1 : 0));
    pirate(sc, pose, x, gy, face);
    if (t > 4.6 && t < 9.5) {   // the other parrot flies past, right to left
      var k = (t - 4.6) / 4.9, ox = lerp(W + 10, -20, k), oy = 6 + Math.sin(t * 4) * 2;
      if (sc.wide) oy -= 20 * Math.max(0, 1 - k * 6, 1 - (1 - k) * 6);   // in from above, and out again
      sc.spr(Math.floor(t * 8) % 2 ? SPRITES.parrotFly1 : SPRITES.parrotFly2, ox, oy, { flip: true });
      if (k < 0.5 && t % 0.6 < 0.4) emote(sc, "heart", ox + 6, oy - 1);
    }
    if (t < 6.4) {
      if (t > 5.6) emote(sc, "exclaim", x - 11, pirateTop("stand", gy) + 2);
    } else if (t < 10.5) {
      var k2 = (t - 6.4) / 4.1, bx = lerp(x - 16, -24, k2), by = lerp(pirateTop("stand", GY) + 3, 3, Math.sqrt(k2));
      if (sc.wide) by -= 20 * Math.max(0, 1 - (1 - k2) * 5);
      sc.spr(Math.floor(t * 8) % 2 ? SPRITES.parrotFly1 : SPRITES.parrotFly2, bx, by, { flip: true });
    }
    if (t > 6.6 && t < 7.4) emote(sc, "exclaim", x, pirateTop("shock", GY) - 2);
    if (t > 14.5) {   // a single feather drifts down and settles on his hat
      var k3 = clamp((t - 14.5) / 6, 0, 1), fx = x + 2 + Math.sin(k3 * 12) * 6 * (1 - k3), fy = lerp(-6, top - 4, k3);
      sc.spr(SPRITES.feather, fx, fy, { flip: Math.sin(k3 * 12) > 0 });
    }
  }
});

// A crescent moon: a disc with a bite out of its right side.
function moon(sc, cx, cy, r) {
  if (sc.dry) return;
  for (var y = -r; y <= r; y++) for (var x = -r; x <= r; x++) {
    var bx = x - r * 0.6, by = y + r * 0.3;
    if (x * x + y * y <= r * r && bx * bx + by * by > r * r * 0.8) sc.px(cx + x, cy + y, 1);
  }
}

// Stars in the top rows; now and then one blinks out.
function stars(sc, t, W, n, seed) {
  if (sc.dry) return;
  t = amb(t);   // background: the slow clock
  for (var i = 0; i < n; i++) {
    if (hash(i * 11 + seed + Math.floor(t * 1.5 + hash(i) * 3)) < 0.15) continue;
    sc.px(Math.round(hash(i * 3 + seed) * W), 1 + Math.round(hash(i * 7 + seed) * 13), 1);
  }
}

// His far hand (the one behind him) in a side view. Facing right that is
// his real hand, so that's where a bottle goes.
function pirateFarHand(pose, x, gy, face) {
  var e = R_ARMS[SIDE_POSES[pose][1]].farEnd, ex = e[0] + 1;
  if (face < 0) ex = P_W - 1 - ex;
  return { x: Math.round(x) - 10 + ex, y: pirateTop(pose, gy, face) + e[1] + 1 };
}

// The bottle once the cork is out: the same sprite without its top row.
function openBottle() {
  var b = SPRITES.bottle;
  if (!b.__open) Object.defineProperty(b, "__open", { value: b.slice(1) });
  return b.__open;
}

SCENES.push({
  id: "rum", name: "Rum and a jig", group: "Beach", dur: 26,
  about: "Night on the beach: a campfire and a bottle of rum. A swig, another, another. Then a wobbly jig round the fire, hat thrown to the stars, until he keels over and snores.",
  draw: function (sc, t) {
    var W = sc.W, fx = Math.round(W * 0.42), stop = fx + 26;
    land(sc, 0, W);
    palm(sc, W * 0.1, true);
    if (!sc.sky && !sc.wide) {   // otherwise the whole sky is a night sky already (see SKIES)
      moon(sc, Math.round(W * 0.86), 8, 5);
      stars(sc, t, W, 18, 5);
    }
    // the campfire: two crossed logs, flames that burn low once he's asleep
    function campfire() {
      for (var l = 0; l < 2; l++) {
        sc.line(fx - 6, GROUND - l, fx + 5, GROUND - 3 - l, 1);
        sc.line(fx - 5, GROUND - 3 - l, fx + 6, GROUND - l, 1);
      }
      fire(sc, fx - 6, GROUND - 3, 13, 15, t, 1 - clamp((t - 21) / 5, 0, 0.6), 7);
    }
    // dancing round it: on the way out he goes behind the fire, back in front
    var behindFire = t >= 14 && t < 15.2;
    if (!behindFire) campfire();

    var drunk = clamp((t - 6) / 5, 0, 1);
    var lean = Math.sin(t * 2.6) * 0.12 * drunk;   // the sway grows with every swig
    var x = stop, gy = GY, face = 0, pose = "tipsy", hat = true, bottle = "hand";
    if (t < 4.5) { x = path(t, [[0, W + 14], [4.5, stop]]); pose = walkPose(t, "happy"); face = -1; }
    else if (t < 5.3) pose = "happy";
    else if (t < 6) { pose = "hold"; face = -1; }                       // the cork
    else if (t < 11) {                                                  // three swigs
      var k = (t - 6) % (5 / 3);
      if (k < 1.15) { pose = "swig"; face = -1; bottle = "swig"; lean *= 0.3; }
    } else if (t < 14) {                                                // a jig on the spot
      var beat = Math.floor((t - 11) / 0.35);
      pose = beat % 2 ? "tipsyCheer" : "tipsyCheer2";
      bottle = beat % 2 ? "hand" : "up";
      gy = GY + Math.round(hop(((t - 11) / 0.35) % 1, 3));
    } else if (t < 16.5) {                                              // staggers round the fire
      var keys = [[14, stop], [15.2, fx - 24], [16.5, stop - 8]];
      x = path(t, keys); face = moving(t, keys) || -1; pose = walkPose(t, "tipsy"); lean *= 1.6;
      bottle = face > 0 ? "far" : "hand";
    } else if (t < 18.4) {                                              // hat to the stars, and a spin
      x = stop - 8; lean *= 0.3;
      if (t < 16.7) { pose = "tipsyCheer2"; bottle = "up"; }
      else if (t < 18.2) {
        hat = t >= 17.7;
        face = [0, 1, 0, -1][Math.floor(t / 0.12) % 4];
        pose = face ? "tipsyWalk1" : "tipsy";
        bottle = face > 0 ? "far" : "hand";
      }
    } else if (t < 20) {                                                // tottering
      x = stop - 8 + Math.round(Math.sin(t * 2) * 3);
      lean = Math.sin(t * 4) * 0.22;
    } else if (t < 20.7) {                                              // ...and over he goes
      x = stop - 8; lean = lerp(0.15, 0.9, (t - 20) / 0.7); bottle = "fly";
    } else { x = stop + 2; pose = "lieHat"; bottle = "ground"; }

    // the bottle: where it is, and whether it's behind him
    var rows = t >= 5.6 ? openBottle() : SPRITES.bottle, bx = null, by = 0, ang = 0;
    if (bottle === "far") {
      var fh = pirateFarHand(pose, x, gy, face);
      sc.sprRot(rows, fh.x + Math.round((gy - fh.y) * lean), fh.y - 2, 0);
    } else if (bottle === "hand" || bottle === "up" || bottle === "swig") {
      var h = pirateHand(pose, x, gy, face);
      h.x += Math.round((gy - h.y) * lean);
      if (bottle === "hand") { bx = h.x + (face ? 0 : -2); by = h.y - 2; }
      else if (bottle === "up") { bx = h.x; by = h.y - 4; }
      else { rows = SPRITES.bottleSwig; bx = x - 6.5; by = pirateTop(pose, gy, face) + 7.5; }   // tipped to his lips
    } else if (bottle === "fly") {
      var fk = (t - 20) / 0.7; bx = lerp(x - 6, stop + 18, fk); by = lerp(GY - 18, GROUND - 2, fk) + hop(fk, 8); ang = fk * 5;
    } else if (bottle === "ground") {   // rolls away and stops
      // one full turn over the 14 px it rolls, so it ends up lying flat
      bx = path(t, [[20.7, stop + 18], [23, stop + 32]]); by = GROUND - 2; ang = Math.PI / 2 + (bx - stop - 18) / 14 * 2 * Math.PI;
    }

    pirate(sc, pose, x, gy, face, { hat: hat, lean: lean });
    if (bx !== null) sc.sprRot(rows, bx, by, ang, bottle === "swig");
    if (behindFire) campfire();
    var top = pirateTop(pose, gy, face);

    if (t >= 5.55 && t < 6.2) {   // pop! the cork flies off
      var ck = (t - 5.55) / 0.65, h2 = pirateHand("hold", stop, GY, -1);
      sc.px(h2.x - 2 - ck * 10, h2.y - 7 + hop(ck, 10) + ck * 8, 1);
      if (ck < 0.25) sc.spr(SPRITES.star, h2.x - 4, h2.y - 11);
    }
    if (!hat) {   // the hat, up among the stars and back down onto his head
      var hk = clamp((t - 16.7) / 1, 0, 1);
      sc.spr(SPRITES.hat, x - 10, Math.round(pirateTop("tipsy", GY) + hop(hk, 10)), { flip: Math.floor(t * 8) % 2 === 0 });
    }
    // hic!
    [7.2, 8.85, 10.5, 19.1].forEach(function (at) {
      if (t >= at && t < at + 0.7) sc.spr(SPRITES.hic, x + 8, top - 4 - Math.round((t - at) * 8));
    });
    if (t >= 23.6 && t < 24.3) sc.spr(SPRITES.hic, x - 14, top - 6 - Math.round((t - 23.6) * 8));
    if (t >= 11 && t < 16.5) for (var n = 0; n < 2; n++) {   // singing
      var nk = ((t - 11) * 0.7 + n / 2) % 1;
      sc.spr(SPRITES.note, x - 12 - nk * 6 + n * 22, top - 2 - nk * 10);
    }
    if (t >= 21.5) for (var z = 0; z < 3; z++) {   // snoring
      var zk = ((t - 21.5) * 0.45 + z / 3) % 1;
      if (zk < 0.85) sc.spr(SPRITES.zz, x - 8 + zk * 8, top - 3 - zk * 12);
    }
  }
});

// ======================================================================= sea

// The wooden pier his ship ties up at: planks on row PIER, posts down into the sea.
var PIER = 31;
function pier(sc, x0, x1) {
  if (sc.dry) return;
  for (var x = x0; x <= x1; x++) { sc.px(x, PIER, 1); if (x % 3) sc.px(x, PIER + 1, 1); }
  for (x = x0 + 2; x <= x1; x += 9) sc.line(x, PIER + 2, x, 38, 1);
}

SCENES.push({
  id: "sail", name: "Set sail", group: "Ship", dur: 22,
  about: "Strolls down the pier, leaps aboard, hoists the sail and sails off.",
  draw: function (sc, t) {
    var W = sc.W, shore = Math.round(W * 0.3), pier0 = Math.round(W * 0.24), pier1 = Math.round(W * 0.46);
    var shipX0 = pier1 + 2;
    land(sc, 0, shore + 4);
    pier(sc, pier0, pier1);
    var shipX = shipX0;
    if (t > 11) { var d = t - 11; shipX = shipX0 + Math.min(d, 3) * Math.min(d, 3) * 2 + Math.max(0, d - 3) * 14; }
    var sail = clamp((t - 8.6) / 1.6, 0, 1), deckX = 15;
    var pose, px, pgy = GY, onShip = t >= 8.2;
    if (t < 4) { px = path(t, [[0, W * 0.04], [4, pier0 - 4]]); pose = walkPose(t); }
    else if (t < 4.5) { px = lerp(pier0 - 4, pier0 + 2, (t - 4) / 0.5); pgy = lerp(GY, PIER - 1, (t - 4) / 0.5) + hop((t - 4) / 0.5, 4); pose = "walk1"; }
    else if (t < 7.4) { px = path(t, [[4.5, pier0 + 2], [7.4, pier1 - 6]]); pgy = PIER - 1; pose = walkPose(t); }
    else if (t < 8.2) { var k = (t - 7.4) / 0.8; px = lerp(pier1 - 6, shipX0 + deckX, k); pgy = lerp(PIER - 1, SEA - 6, k) + hop(k, 9); pose = "cheer"; }
    if (!onShip) pirate(sc, pose, px, pgy, 1);
    ship(sc, shipX, t, {
      sail: sail, lift: Math.round(Math.sin(t * 2) * 0.6), rock: Math.sin(t * 1.4) * 0.02,
      onDeck: function (deck) {
        if (!onShip) return;
        var p = "stand", f = 0;
        if (t >= 8.6 && t < 10.2) { p = t % 0.5 < 0.25 ? "hold" : "holdUp"; f = 1; }
        else if (t >= 10.2 && t < 11) p = "cheer";
        else if (t >= 11) p = t % 1.2 < 0.6 ? "cheer" : "happy";
        pirate(sc, p, shipX + deckX, deck - 1, f);
      }
    });
    if (t > 11) wake(sc, shipX, t, 14);
    sea(sc, t, shore, W, 1);
  }
});

SCENES.push({
  id: "landfall", name: "Landfall", group: "Ship", dur: 22,
  about: "Sails home to the pier, furls the sail, drops anchor, hops ashore and looks back at his ship, pleased.",
  draw: function (sc, t) {
    var W = sc.W, shore = Math.round(W * 0.3), pier0 = Math.round(W * 0.24), pier1 = Math.round(W * 0.46);
    land(sc, 0, shore + 4);
    pier(sc, pier0, pier1);
    // the ship comes in from the right bow first (flipped) and slows to a stop
    // with its bowsprit (7 px past the hull) just short of the pier
    var parkX = pier1 + 9, arrive = easeOut(t / 7), shipX = Math.round(lerp(W + 12, parkX, arrive));
    var sail = 1 - clamp((t - 6) / 1.4, 0, 1), onShip = t < 8.6, deckY = SEA - 6;
    // the anchor: held out over the stern for a moment, then dropped
    var anchor = t < 7.4 ? null : t < 7.9 ? SEA - 14 : Math.min(SEA + 6, lerp(SEA - 14, SEA + 6, (t - 7.9) / 0.5));
    ship(sc, shipX, t, {
      flip: true, sail: sail, lift: Math.round(Math.sin(t * 2) * 0.6), rock: Math.sin(t * 1.4) * 0.02,
      onDeck: function (deck, X) {
        if (anchor !== null) {   // over the stern, on a line
          sc.line(X(1), deck, X(-2), anchor, 1);
          sc.spr(["..#..", ".###.", "..#..", "#.#.#", ".###."], X(-2) - 2, anchor, { clipY: SEA });
        }
        if (!onShip) return;
        var p = "stand", f = 0;
        if (t < 2) p = idlePose(t);
        else if (t < 3) { p = "stand"; f = -1; }
        else if (t < 6) p = t % 1 < 0.5 ? "happy" : "stand";
        else if (t < 7.4) { p = t % 0.5 < 0.25 ? "hold" : "holdUp"; f = -1; }   // furling, at the mast
        else { p = "hold"; f = 1; }                                             // the anchor
        pirate(sc, p, X(15), deck - 1, f);
        if (t >= 3 && t < 6) for (var n = 0; n < 2; n++) {   // whistling
          var kk = (t * 0.6 + n / 2) % 1;
          sc.spr(SPRITES.note, X(15) - 10 - kk * 6, deck - 26 - kk * 8);
        }
      }
    });
    if (t < 6.5) wake(sc, shipX, t, 14 * (1 - arrive), true);
    sea(sc, t, shore, W, 1);
    impact(sc, t - 8.25, parkX + 48, SEA, "splash", 2);
    // ashore: off the deck onto the pier, along it, down onto the sand
    if (!onShip) {
      var px, gy = GY, pose, face = -1;
      if (t < 9.4) { var j = (t - 8.6) / 0.8; px = lerp(parkX + 31, pier1 - 6, j); gy = lerp(deckY, PIER - 1, j) + hop(j, 9); pose = "cheer"; }
      else if (t < 12.4) { px = path(t, [[9.4, pier1 - 6], [12.4, pier0 + 2]]); gy = PIER - 1; pose = walkPose(t, "happy"); }
      else if (t < 12.9) { var j2 = (t - 12.4) / 0.5; px = lerp(pier0 + 2, pier0 - 6, j2); gy = lerp(PIER - 1, GY, j2) + hop(j2, 4); pose = "walk1"; }
      else if (t < 15.4) { px = path(t, [[12.9, pier0 - 6], [15.4, W * 0.12]]); pose = walkPose(t, "happy"); }
      else if (t < 16.8) { px = W * 0.12; pose = "stand"; face = 1; }       // a look back at her
      else if (t < 19) { px = W * 0.12; pose = t % 0.8 < 0.4 ? "cheer" : "happy"; face = 0; }
      else { px = path(t, [[19, W * 0.12], [22, W * 0.12 - 52]]); pose = walkPose(t, "happy"); }
      pirate(sc, pose, px, gy, face);
      if (t >= 17 && t < 18.4) emote(sc, "heart", px, pirateTop("happy", GY) - 2);
    }
  }
});

SCENES.push({
  id: "build", name: "New ship", group: "Ship", dur: 26,
  wipes: true,   // hides what isn't built yet, so it needs to know what's behind
  about: "Stranded without a ship, he builds one out of driftwood: hammers the hull together plank by plank, raises the mast, shoves her into the sea, jumps aboard and sails off.",
  draw: function (sc, t) {
    var W = sc.W, shore = Math.round(W * 0.62), x0 = shore - 58, pileX = x0 - 40;
    var onSand = 28, afloat = SEA - 5;   // the deck row with the keel on the sand / in the water
    land(sc, 0, shore + 1);
    palm(sc, W * 0.05);
    // the driftwood pile shrinks as the hull grows
    var used = clamp((t - 6.8) / 6, 0, 1);
    sc.spr(SPRITES.barrel, pileX - 4, GROUND - 8);
    for (var i = 0; i < 3 - Math.floor(used * 3); i++) sc.spr(SPRITES.plank, pileX - 16 + (i % 2) * 3, GROUND - 3 - i * 3);
    // the ship: hull first (revealed left to right as he hammers along it),
    // then the mast rising out of the deck, then shoved into the sea
    var push = ease((t - 17.2) / 3), shipX = Math.round(x0 + 46 * push);
    var wet = clamp((shipX + 40 - shore) / 24, 0, 1), sailing = Math.max(0, t - 22.6);
    shipX += Math.round(Math.min(sailing, 3) * Math.min(sailing, 3) * 2 + Math.max(0, sailing - 3) * 14);
    var level = lerp(onSand, afloat, wet) + 5, onShip = t >= 21;
    var hullTo = x0 - 1 + Math.round(clamp((t - 8.4) / 6, 0, 1) * 57);   // columns built so far
    var mastUp = clamp((t - 14.4) / 2, 0, 1);
    var deck = ship(sc, shipX, t, {
      mast: t < 14.4 ? "none" : null, sail: clamp((t - 21) / 1.6, 0, 1),
      level: level, lift: wet ? Math.round(Math.sin(t * 2) * 0.6 * wet) : 0, rock: wet * Math.sin(t * 1.4) * 0.02,
      onDeck: function (deck, X) {
        if (!onShip) return;
        var p = "stand", f = 1;
        if (t < 22.6) p = t % 0.5 < 0.25 ? "hold" : "holdUp";        // hoisting the sail
        else { p = t % 1.2 < 0.6 ? "cheer" : "happy"; f = 0; }
        pirate(sc, p, X(12), deck - 1, f);
      }
    });
    if (t < 14.4) sc.wipe(hullTo, 0, x0 + 56 - hullTo, GROUND);
    else if (t < 16.4) sc.wipe(x0 - 2, 0, 60, Math.round(lerp(onSand - 4, -1, mastUp)));
    if (sailing > 0) wake(sc, shipX, t, 14);
    sea(sc, t, shore, W, 1);
    impact(sc, t - 18.6, shore + 6, SEA, "splash", 4);
    if (onShip) return;
    // him
    var keys = [[0, -14], [5, pileX + 12], [7.4, pileX + 12], [8.4, x0 + 4], [10.4, x0 + 4], [10.7, x0 + 22], [12.4, x0 + 22], [12.7, x0 + 40], [14.4, x0 + 40], [14.8, x0 - 6]];
    var x = path(t, keys), dir = moving(t, keys), pose, face = dir || 1, gy = GY, prop = null;
    if (t < 5) pose = walkPose(t, "sad");
    else if (t < 6) { pose = "sad"; face = 0; }
    else if (t < 6.8) { pose = "happy"; face = 0; }
    else if (t < 7.4) { pose = "hold"; face = -1; }
    else if (t < 8.4) { pose = walkPose(t); prop = "plank"; }
    else if (t < 14.4 && !dir) { pose = (t * 3) % 1 < 0.5 ? "holdUp" : "hold"; face = 1; prop = "hammer"; }
    else if (t < 14.4) pose = walkPose(t);
    else if (t < 16.4) { pose = "hold"; face = 1; prop = "rope"; }
    else if (t < 17.2) { pose = t % 0.4 < 0.2 ? "cheer2" : "happy"; face = 0; }
    else if (t < 20.2) { x = Math.min(shipX - 5, shore - 6); pose = carryPose(t); face = 1; }
    else { var j = (t - 20.2) / 0.8; x = lerp(shore - 6, shipX + 12, j); gy = lerp(GY, deck - 1, j) + hop(j, 8); pose = "cheer"; face = 1; }
    pirate(sc, pose, x, gy, face);
    var hand = pirateHand(pose, x, gy, face);
    if (prop === "plank") sc.spr(SPRITES.plank, hand.x - 4, hand.y - 1);
    if (prop === "hammer") {
      sc.spr(SPRITES.hammer, hand.x - 2, hand.y - 5);
      if ((t * 3) % 1 >= 0.5 && (t * 3) % 1 < 0.62) sc.spr(SPRITES.star, hand.x + 3, hand.y - 2);
    }
    if (prop === "rope") sc.line(hand.x, hand.y, x0 + 27, Math.round(lerp(onSand - 4, onSand - 25, mastUp)), 1);
    if (t >= 6 && t < 6.8) emote(sc, "exclaim", x, pirateTop("happy", GY) - 2);
  }
});

SCENES.push({
  id: "storm", name: "Into the storm", group: "Sea", dur: 24,
  about: "Clouds roll in, rain, lightning flashes the whole bar, the ship pitches. Then a rainbow.",
  draw: function (sc, t) {
    var W = sc.W, shipX = Math.round(W * 0.36);
    var s = clamp((t - 3) / 3.5, 0, 1) * (1 - clamp((t - 15.5) / 3.5, 0, 1));
    var amp = 1 + s * 2.3, drift = amb(t) * 14;
    if (t > 19) rainbow(sc, W * 0.78, SEA + 6, clamp((t - 19) / 2.5, 0, 1));
    stormBanks(sc, t, s, 10);
    for (var i = 0; i < 7; i++) {
      var cx = ((i * 97 + 600 - t * 10) % (W + 120)) - 60, cy = lerp(-14 - sc.sky, 6, s) + (i % 2) * 2;
      if (s > 0.02) cloud(sc, cx, cy, 44 + (i % 3) * 10, true, i);
    }
    if (s < 0.3) cloud(sc, ((W * 0.7 - t * 6) % (W + 60)), 7, 30, false, 42);
    var shocked = strike(sc, t, 8.3, W * 0.72, SEA - 1, 3) | strike(sc, t, 11.2, W * 0.16, SEA - 1, 9) |
                  strike(sc, t, 13.7, shipX + 62, SEA - 1, 17);
    var rock = Math.sin(t * 2.3) * (0.02 + s * 0.11), bob = seaY(shipX + 23 + drift, t, amp) - SEA;
    ship(sc, shipX, t, {
      rock: rock, lift: bob,
      onDeck: function (deck) {
        var p, f = 0;
        if (t < 3) p = idlePose(t);
        else if (shocked || (t > 8.3 && t < 9.2) || (t > 13.7 && t < 14.6)) p = "shock";
        else if (s > 0.5) { p = t % 1.6 < 0.8 ? "hold" : "surfWobble"; f = 1; }
        else if (t > 19) p = t % 1 < 0.5 ? "cheer" : "happy";
        else p = "lookUp";
        pirate(sc, p, shipX + 15, deck - 1, f);
      }
    });
    if (s > 0.6 && (t % 2.3) < 0.5) sc.spr(SPRITES.splash, shipX + 44, SEA - 9 - Math.round(hop((t % 2.3) / 0.5, 4)));
    sea(sc, t, 0, W, amp, { drift: drift });
    rain(sc, t, Math.floor(rainfall(sc, s) * 110), 0.35, SEA - Math.round(amp), function (x) { return seaY(x + drift, t, amp); });
  }
});

// Slashing at tentacles: he swings the cutlass one way, then the other.
function cutlassFight(sc, t, x, deck) {
  var face = Math.floor(t / 1.2) % 2 ? -1 : 1, sw = Math.floor(t * 5) % 2;
  pirate(sc, sw ? "holdAngry" : "angry", x, deck - 1, face);
  var hand = pirateHand(sw ? "holdAngry" : "angry", x, deck - 1, face);
  sc.spr(SPRITES.cutlass, face < 0 ? hand.x - 8 : hand.x, sw ? hand.y - 2 : hand.y - 8, { flip: face < 0 });
  if (sw) for (var a = 0; a < 6; a++) sc.px(hand.x + face * (9 + a), hand.y - 10 + a * 2, 1);
}

SCENES.push({
  id: "kraken", name: "Sea monster", group: "Sea", dur: 24,
  about: "Bubbles, then tentacles all round the ship. He fights them off with his cutlass and the kraken slinks away.",
  draw: function (sc, t) {
    var W = sc.W, shipX = Math.round(W * 0.34), drift = amb(t) * 6;
    var amp = 1 + clamp((t - 5) / 2, 0, 1) * (1 - clamp((t - 17) / 2, 0, 1)) * 1.2;
    if (t > 14 && t < 18.5) {
      var rise = t < 16.5 ? clamp((t - 14) / 1.2, 0, 1) : 1 - clamp((t - 16.5) / 2, 0, 1);
      krakenHead(sc, shipX + 84, SEA + 2 - Math.round(rise * 16), t, t > 15.6 && t < 15.8);
    }
    var T = [[shipX - 10, 26, 0, 1, 10.2], [shipX + 66, 30, 1.7, -1, 11.4], [shipX + 80, 22, 3.1, -1, 12.6]];
    for (var i = 0; i < T.length; i++) {
      var hit = T[i][4], up = clamp((t - 5 - i * 0.6) / 2, 0, 1), down = clamp((t - hit) / 0.8, 0, 1);
      var h = T[i][1] * ease(up) * (1 - ease(down));
      if (t > hit && t < hit + 0.3) h += 3;
      if (h > 0.5) tentacle(sc, T[i][0], SEA, h, t, T[i][2], T[i][3]);
    }
    ship(sc, shipX, t, {
      rock: Math.sin(t * 1.8) * (0.02 + (t > 5 && t < 17 ? 0.05 : 0)), lift: seaY(shipX + 23 + drift, t, amp) - SEA,
      onDeck: function (deck) {
        var x = shipX + 17;
        if (t >= 8 && t < 13.2) { cutlassFight(sc, t, x, deck); return; }
        var p;
        if (t < 3) p = idlePose(t);
        else if (t < 5) p = "lookUp";
        else if (t < 8) p = "shock";
        else if (t < 14.5) p = "stand";
        else if (t < 17) p = "shock";
        else p = t % 0.8 < 0.4 ? "cheer" : "happy";
        pirate(sc, p, x, deck - 1, 0);
      }
    });
    if (t > 3 && t < 6) bubbles(sc, t, shipX + 60, SEA - 1, 6, 4);
    if (t > 16.5 && t < 19) bubbles(sc, t, shipX + 78, SEA - 1, 5, 8);
    sea(sc, t, 0, W, amp, { drift: drift });
    if (t > 5.5 && t < 8) emote(sc, "exclaim", shipX + 17, SEA - 31);
    if (t > 3 && t < 5) emote(sc, "question", shipX + 17, SEA - 31);
  }
});

SCENES.push({
  id: "kraken-loss", name: "Kraken wins", group: "Sea", dur: 16.6 + WASHED_DUR.hat,
  about: "The kraken is too big this time: a tentacle plucks him off the deck and flings him away, the ship is dragged under. He wakes up washed up on a beach.",
  draw: function (sc, t) {
    var W = sc.W;
    sweep(sc, t, 15.8, function (t) {
      var shipX = Math.round(W * 0.34), drift = amb(t) * 6, amp = 1 + clamp((t - 4) / 2, 0, 1) * 1.4;
      var sink = clamp((t - 12.6) / 3, 0, 1), px = shipX + 17;
      if (t > 11.5) {   // the head comes up behind, eyes on the ship
        var rise = clamp((t - 11.5) / 1.5, 0, 1) * (1 - clamp((t - 14.6) / 1.2, 0, 1));
        krakenHead(sc, shipX + 30, SEA + 2 - Math.round(rise * 22), t, false);
      }
      var T = [[shipX - 12, 30, 0, 1], [shipX + 64, 34, 1.7, -1], [shipX + 78, 26, 3.1, -1], [shipX + 6, 22, 2.2, 1]];
      for (var i = 0; i < T.length; i++) {
        var up = clamp((t - 4.5 - i * 0.5) / 2, 0, 1), down = clamp((t - 13.5) / 2, 0, 1);
        var h = T[i][1] * ease(up) * (1 - ease(down)) * (1 - sink * 0.3);
        if (h > 0.5) tentacle(sc, T[i][0], SEA, h, t, T[i][2], T[i][3]);
      }
      var grabbed = t >= 10 && t < 12.6, flying = t >= 12 && t < 13.4;
      var gx = px, gyy = SEA - 6;
      if (grabbed) { var g = clamp((t - 10) / 1.4, 0, 1); gx = px - 4 * g; gyy = lerp(SEA - 6, 12, ease(g)) + Math.sin(t * 7) * (g > 0.9 ? 2 : 0); }
      ship(sc, shipX, t, {
        sink: sink, rock: Math.sin(t * 1.8) * (0.03 + clamp((t - 9) / 1, 0, 1) * 0.1), lift: seaY(shipX + 23 + drift, t, amp) - SEA,
        onDeck: function (deck) {
          if (grabbed || flying || t >= 13.4) return;
          if (t >= 6.5 && t < 9.6) { cutlassFight(sc, t, px, deck); return; }
          var p = t < 2.5 ? idlePose(t) : t < 4.5 ? "lookUp" : "shock";
          pirate(sc, p, px, deck - 1, 0);
        }
      });
      if (t > 2.5 && t < 5) bubbles(sc, t, shipX + 60, SEA - 1, 6, 4);
      if (sink > 0) bubbles(sc, t, shipX + 23, SEA - 1, 10, 9);
      sea(sc, t, 0, W, amp, { drift: drift });
      if (grabbed && t < 12) {   // the tentacle reaching for him and wrapped round his middle
        tentacleTo(sc, shipX - 14, SEA, gx - 1, gyy - 9, t, -10);
        pirate(sc, "shock", gx, gyy, 0);
        sc.rect(gx - 7, gyy - 9, 14, 2, 1); sc.rect(gx - 7, gyy - 6, 14, 1, 1);
      }
      if (t >= 12 && t < 13.6) {   // flung away, tumbling off the left edge
        var f = (t - 12) / 1.6;
        pirate(sc, ["tumble1", "tumble2", "tumble3"][Math.floor(t * 10) % 3], lerp(gx, -30, f), lerp(12, 10, f) + hop(f, 10), 0);
        tentacleTo(sc, shipX - 14, SEA, lerp(gx, shipX - 30, f), lerp(gyy - 9, 4, f), t, -10);
      }
      if (t >= 13.6) sc.focus = { x: shipX + 23, y: 24 };
      if (t > 3 && t < 4.5) emote(sc, "question", px, SEA - 31);
      if (t > 4.5 && t < 6.5) emote(sc, "exclaim", px, SEA - 31);
    }, function (lt) { washedUp(sc, lt, { end: "hat" }); });
  }
});

// ===================================================================== waves

SCENES.push({
  id: "wipeout", name: "Wave wipeout", group: "Waves", dur: 22,
  about: "Admires the sea a bit too close. A breaker taller than the bar rears up, knocks him flat and steals his hat. Grumpy walk home.",
  draw: function (sc, t) {
    var W = sc.W, shore = Math.round(W * 0.6);
    land(sc, 0, shore + 2);
    var keys = [[0, W * 0.08], [5.5, shore - 16], [7.6, shore - 16], [9.3, W * 0.42], [10.6, W * 0.28], [14.6, W * 0.28], [16.4, W * 0.36], [17.4, W * 0.36], [22, -14]];
    var x = path(t, keys), dir = moving(t, keys), pose, face = dir, gy = GY, hat = true;
    if (t < 5.5) pose = walkPose(t);
    else if (t < 7) pose = idlePose(t);
    else if (t < 7.6) pose = "shock";
    else if (t < 9.3) pose = runPose(t, "shock");
    else if (t < 10.8) { pose = "tumbleBare" + (1 + Math.floor(t * 8) % 3); gy = GY - 2 + Math.round(hop(((t - 9.3) * 2) % 1, 3)); }
    else if (t < 13.4) pose = "lie";
    else if (t < 14.6) { pose = "blink"; face = 0; x += Math.floor(t * 10) % 2; }
    else if (t < 16.4) pose = walkPose(t, "angry");
    else if (t < 17.4) pose = "stand";
    else pose = walkPose(t, "angry");
    if (t >= 9.3 && t < 16.4) hat = false;
    if (t > 9.3 && t < 16.4) {   // the hat sails off and lands on the sand
      var hk = clamp((t - 9.3) / 1.9, 0, 1), hatX = lerp(W * 0.44, W * 0.36, hk);
      sc.spr(SPRITES.hat, hatX - 10, Math.round(GROUND - 7 + hop(hk, 12)), { flip: hk < 1 && Math.floor(t * 6) % 2 === 0 });
    }
    pirate(sc, pose, x, gy, face, { hat: hat });
    if (t >= 7 && t < 7.6) emote(sc, "exclaim", x, pirateTop("shock", GY) - 2);
    if (t >= 13.4 && t < 15.5) {   // dripping
      for (var d = 0; d < 6; d++) {
        var k = ((t - 13.4) * 1.6 + d / 6) % 1;
        sc.px(x - 8 + d * 3 + Math.sin(d) * 2, GY - 18 + k * 18, 1);
      }
    }
    sea(sc, t, shore, W, 1.2);
    // the breaker: rises out of the sea, rolls in, curls, crashes on the beach
    if (t >= 4.5 && t < 9.4) {
      var grow = ease((t - 4.5) / 3), wh = lerp(6, 37, grow);
      var front = path(t, [[4.5, W + 20], [8.2, shore + 14], [9.4, shore - 6]]);
      breaker(sc, front, SEA, wh, -1, t, { curl: clamp((t - 6.2) / 1.8, 0, 1), crash: clamp((t - 8.4) / 1, 0, 1), spray: 12 });
    }
    // white water racing up the beach, then sliding back
    if (t >= 8.4 && t < 13.5) {
      var reach = path(t, [[8.4, shore], [9.4, W * 0.42], [10.6, W * 0.24], [13.5, shore + 4]]);
      whitewater(sc, reach, shore + 40, GROUND, t < 10 ? 9 : 4, t);
    }
  }
});

// The rogue wave: shared by "Rogue wave" (it wrecks him) and "Ride it out"
// (he jumps ship and surfs it). Returns the wave's front x at time t.
function rogueFront(t, W) { return path(t, [[4, -80], [10.2, W * 0.5 + 6]]); }
function rogueHeight(t) { return lerp(8, 38, ease((t - 4) / 5)) * clamp((t - 4) / 0.8, 0, 1); }

SCENES.push({
  id: "rogue", name: "Rogue wave", group: "Waves", dur: 12.8 + WASHED_DUR.hat,
  about: "Sailing along whistling until he hears a roar behind him: a wave twice the ship's size lifts it, curls over and smashes it. He wakes up washed up on a beach.",
  draw: function (sc, t) {
    var W = sc.W;
    sweep(sc, t, 12.2, function (t) {
      var shipX = Math.round(W * 0.5) - 23, drift = amb(t) * 14, front = rogueFront(t, W), h = rogueHeight(t);
      var crash = clamp((t - 10.2) / 1, 0, 1);
      // how high the wave is at the ship: it lifts and tips the ship as it arrives
      // as the face reaches the ship it is sucked up and tipped bow-down
      var near = clamp(1 - (shipX + 23 - front) / 40, 0, 1) * (1 - crash), lift = -near * 9;
      if (crash < 0.6) ship(sc, shipX, t, {
        lift: Math.round(lift) + seaY(shipX + 23 + drift, t, 1) - SEA, rock: near ? 0.16 * near : Math.sin(t * 1.4) * 0.02,
        onDeck: function (deck) {
          var p = idlePose(t), f = 0;
          if (t >= 5 && t < 5.8) { p = "stand"; f = -1; }
          else if (t >= 5.8) { p = runPose(t, "shock"); f = Math.floor(t / 0.7) % 2 ? 1 : -1; }
          var px = shipX + 15 + (t >= 5.8 ? Math.round(Math.sin(t * 4.5) * 8) : 0);
          pirate(sc, p, px, deck - 1, f);
          if (t >= 5 && t < 5.8) emote(sc, "exclaim", px, deck - 27);
          if (t < 4.5) {
            for (var n = 0; n < 2; n++) {
              var kk = (t * 0.6 + n / 2) % 1;
              sc.spr(SPRITES.note, px + 6 + kk * 6, deck - 26 - kk * 8);
            }
          }
        }
      });
      sea(sc, t, 0, W, 1 + clamp((t - 4) / 4, 0, 1), { drift: drift });
      if (t >= 4 && crash < 1) breaker(sc, front, SEA, h, 1, t, { curl: clamp((t - 8.4) / 1.6, 0, 1), crash: crash, spray: 16 });
      if (t >= 10.2) {
        var wf = front + (t - 10.2) * 30;
        whitewater(sc, wf - 120, wf + 6, SEA, lerp(16, 6, clamp((t - 10.2) / 2, 0, 1)), t);
        var k = clamp((t - 10.4) / 1.8, 0, 1);   // bits of ship (and him) tumbling in the foam
        var bits = [[SPRITES.plank, -20, 12], [SPRITES.barrel, 14, 16], [SPRITES.chunk, -4, 20], [SPRITES.hat, 26, 18]];
        for (var i = 0; i < bits.length; i++) sc.spr(bits[i][0], shipX + 23 + bits[i][1] + k * 30, SEA - 6 + hop(k, bits[i][2]));
        pirate(sc, "tumbleBare" + (1 + Math.floor(t * 10) % 3), shipX + 30 + k * 40, SEA - 4 + hop(k, 14), 0);
      }
      if (!(t >= 10.2)) sc.focus = { x: Math.max(front - 20, shipX + 10), y: 20 };
    }, function (lt) { washedUp(sc, lt, { end: "crab" }); });
  }
});

SCENES.push({
  id: "ditch", name: "Ride it out", group: "Waves", dur: 26,
  about: "The same monster wave, but this time he grabs a plank, jumps ship and surfs it. The wave flattens his ship; he rides all the way to the beach and plants the plank in the sand.",
  draw: function (sc, t) {
    var W = sc.W, shipX = Math.round(W * 0.5) - 23, drift = amb(t) * 14;
    var front = rogueFront(t, W), h = rogueHeight(t), crash = clamp((t - 10.2) / 1, 0, 1);
    // after the crash the leftover wave carries him to a beach sliding in from the right
    var shore = t < 12 ? W + 40 : lerp(W + 40, W * 0.72, ease((t - 12) / 5));
    if (sc.wide) shore = lerp(W + 1200, W * 0.72, ease((t - 3) / 14));   // from beyond the end of the bar
    if (t >= (sc.wide ? 3 : 12)) land(sc, shore - 2, W);
    var near = clamp(1 - (shipX + 23 - front) / 40, 0, 1) * (1 - crash), lift = -near * 9;
    var onShip = t < 8.4;
    if (crash < 0.6) ship(sc, shipX, t, {
      lift: Math.round(lift) + seaY(shipX + 23 + drift, t, 1) - SEA, rock: near ? 0.16 * near : Math.sin(t * 1.4) * 0.02,
      onDeck: function (deck) {
        if (!onShip) return;
        var p = idlePose(t), f = 0, px = shipX + 15;
        if (t >= 5 && t < 5.8) { p = "stand"; f = -1; }
        else if (t >= 5.8 && t < 6.6) { p = "shock"; }
        else if (t >= 6.6 && t < 7.4) { p = "happy"; }
        else if (t >= 7.4) { p = "hold"; f = -1; px = shipX + 15 - Math.round((t - 7.4) * 8); }
        pirate(sc, p, px, deck - 1, f);
        if (t >= 7.4) { var hd = pirateHand("hold", px, deck - 1, -1); sc.spr(SPRITES.plank, hd.x - 14, hd.y - 1); }
        if (t >= 5 && t < 5.8) emote(sc, "exclaim", px, deck - 27);
        if (t >= 6.6 && t < 7.4) emote(sc, "heart", px, deck - 27);
      }
    });
    var shoreSea = sc.wide ? shore : Math.min(W, shore);
    sea(sc, t, 0, shoreSea, 1 + clamp((t - 4) / 4, 0, 1), { drift: drift });
    // the wave: the big one until it breaks on the ship, then a smaller
    // rideable one that carries him in
    var rideH = lerp(h, 20, clamp((t - 10.2) / 1.5, 0, 1)), rideFront = t < 10.2 ? front : front + (t - 10.2) * 10;
    if (t >= 17) rideH = lerp(20, 4, clamp((t - 17) / 1.5, 0, 1));
    if (t >= 4 && t < 18.5) breaker(sc, Math.min(rideFront, shore + 6), SEA, rideH, 1, t, { curl: clamp((t - 8.4) / 1.6, 0, 1), spray: 10 });
    if (t >= 10.2 && t < 13) {
      var k = clamp((t - 10.2) / 2.5, 0, 1);
      whitewater(sc, shipX - 10 + k * 20, shipX + 60 + k * 30, SEA, lerp(14, 3, k), t);
      var bits = [[SPRITES.plank, -10, 10], [SPRITES.barrel, 18, 14], [SPRITES.chunk, 4, 18], [SPRITES.chunk, 30, 12]];
      for (var i = 0; i < bits.length; i++) sc.spr(bits[i][0], shipX + 23 + bits[i][1] + k * 30, SEA - 6 + hop(k, bits[i][2]));
    }
    // him: jump off the stern, drop onto the face, ride, air over the wreck, ride in
    var px, gy, pose = "surf", face = 1, board = true;
    if (t >= 8.4 && t < 9.2) {
      var j = (t - 8.4) / 0.8;
      px = lerp(shipX + 4, front + 4, j); gy = lerp(SEA - 6, SEA - 10, j) + hop(j, 8); pose = "cheer"; face = -1;
    } else if (t >= 9.2 && t < 18.2) {
      var hh = Math.min(rideH, 30), carve = Math.sin(t * 1.6);
      px = Math.min(rideFront, shore + 6) + 6 + carve * 3;
      gy = SEA - 2 - Math.round(hh * 0.18 * (carve + 1));
      if (t >= 10.4 && t < 11.6) { var a = (t - 10.4) / 1.2; gy += hop(a, 14); pose = "cheer"; }   // air over the wreck
      else if (t >= 13 && t < 15) pose = t % 0.6 < 0.3 ? "cheer" : "surf";
      else if (t >= 15.5 && t < 16.3) pose = "surfWobble";
    } else if (t >= 18.2) {
      board = false;
      var keys = [[18.2, shore + 6], [19.2, shore - 10]];
      px = path(t, keys); gy = GY;
      if (t < 19.2) { pose = "hold"; face = 1; }
      else if (t < 21.4) { pose = t % 0.6 < 0.3 ? "cheer2" : "happy"; face = 0; }
      else if (t < 23.2) { pose = "stand"; face = -1; }
      else { pose = t % 0.8 < 0.4 ? "cheer" : "happy"; face = 0; }
      if (t >= 19.2) sc.spr(SPRITES.plank, shore - 10 + 14, GROUND - 16 + 1, {});
    }
    if (px !== undefined) {
      if (board) sc.spr(SPRITES.plank, px - 8, gy + 1, { shear: -0.12 });
      pirate(sc, pose, px, gy, face);
      if (t >= 18.2 && t < 19.2) { var hd2 = pirateHand("hold", px, gy, 1); sc.spr(SPRITES.plank, hd2.x - 4, hd2.y - 1); }
      if (t >= 21.4 && t < 23.2) {   // looking back at bits of his ship bobbing out at sea
        sc.spr(SPRITES.barrel, W * 0.3, seaY(W * 0.3, t, 1) - 6, { clipY: SEA + 2 });
        sc.spr(SPRITES.plank, W * 0.18, seaY(W * 0.18, t, 1) - 2);
      }
    }
    if (t >= 19.2) {   // the plank stuck upright in the sand
      var stake = ["###", "#o#", "###", "#o#", "###", "#o#", "###", "#o#", "###", "#o#", "###", "#o#", "###", "#o#", "###", "###"];
      sc.spr(stake, shore + 6, GROUND - 15);
    }
  }
});

SCENES.push({
  id: "surf", name: "Surf's up", group: "Waves", dur: 22,
  about: "Rides a curling breaker on a plank: carves, jumps, wobbles, gets swallowed, pops back up.",
  draw: function (sc, t) {
    var W = sc.W, front = Math.round(W * 0.56), h = t < 2.5 ? lerp(10, 36, ease(t / 2.5)) : 36;
    var crash = clamp((t - 18.5) / 1.5, 0, 1), drift = amb(t) * 30;
    sc.focus = { x: W * 0.5, y: 20 };
    sea(sc, t, 0, W, 1.5, { drift: drift });
    breaker(sc, front, SEA + 1, h, 1, t, { curl: 1, crash: crash, spray: 10 });
    var carve = Math.sin(t * 1.3), px = front + 5 + carve * 4, py = SEA - 2 - Math.round((carve + 1) * 2);
    var air = 0, face = 1, pose = "surf";
    if (t >= 8 && t < 9.4) { var k = (t - 8) / 1.4; air = hop(k, 16); face = k > 0.25 && k < 0.75 ? -1 : 1; pose = "cheer"; }
    if (t >= 9.4 && t < 10.6) pose = "surfWobble";
    if (t >= 14 && t < 16.5) pose = t % 0.5 < 0.25 ? "cheer" : "surf";
    if (t < 18.8) {
      var gy = Math.round(py + air);
      sc.spr(SPRITES.plank, px - 8, gy + 1, { shear: -0.12 });
      pirate(sc, pose, px, gy, face);
      if (t > 1 && t < 18) for (var s = 0; s < 6; s++) {
        var kk = (t * 3 + s / 6) % 1;
        sc.px(px + 9 + kk * 8, gy + 2 - hop(kk, 3), 1);
      }
    } else if (t > 19.8) {   // pops back up: head and hat above the water, plank bobbing by
      var by = SEA + 11 - Math.round(clamp((t - 19.8) / 0.6, 0, 1) * 4) + Math.round(Math.sin(t * 3));
      pirate(sc, "happy", W * 0.5, by, 0, { clipY: SEA });
      sc.spr(SPRITES.plank, W * 0.5 + 14, SEA - 2 + Math.round(Math.sin(t * 2.6)));
      if (t > 20.4 && t % 0.8 < 0.5) emote(sc, "heart", W * 0.5, by - 26);
      sea(sc, t, W * 0.5 - 12, W * 0.5 + 12, 1.5, { drift: drift });
    }
    if (crash > 0) whitewater(sc, front - 50, front + 20, SEA, 10 * crash * (1 - clamp((t - 20.5) / 1.5, 0, 1)), t);
  }
});

// =================================================================== weather

SCENES.push({
  id: "thunder", name: "Thunderstorm", group: "Weather", dur: 22,
  about: "Raises his hook to feel for rain. Lightning finds it: inverted pirate, hair on end, hat in orbit.",
  draw: function (sc, t) {
    var W = sc.W, palmX = Math.round(W * 0.82);
    var s = clamp((t - 1.5) / 3, 0, 1);
    land(sc, 0, W);
    palm(sc, palmX);
    stormBanks(sc, t, s, 5);
    for (var i = 0; i < 7; i++) {
      var cx = ((i * 89 + 500 - t * 5) % (W + 120)) - 60;
      if (s > 0.02) cloud(sc, cx, lerp(-14 - sc.sky, 6, s) + (i % 2) * 2, 46 + (i % 3) * 9, true, i + 20);
    }
    var keys = [[0, W * 0.08], [4.5, W * 0.42], [13, W * 0.42], [16.5, palmX - 16]];
    var x = path(t, keys), dir = moving(t, keys), pose, face = dir, inv = false, hat = true;
    var zap = t >= 7.6 && t < 8.4;
    if (t < 4.5) pose = walkPose(t);
    else if (t < 6) pose = "lookUp";
    else if (t < 7.6) pose = "cheer";
    else if (t < 11.6) { pose = t < 9.4 ? "shock" : "dazed"; hat = "zapped"; inv = zap && Math.floor(t * 14) % 2 === 0; }
    else if (t < 13) { pose = "blink"; face = Math.floor(t * 6) % 2 ? 1 : -1; hat = false; }
    else if (t < 16.5) { pose = runPose(t, "shock"); hat = false; }
    else { pose = t % 3 < 0.15 ? "sitBlink" : "sit"; hat = true; }
    strike(sc, t, 7.6, x + 7, pirateTop("cheer", GY) + 1, 5);   // straight onto the raised hook
    strike(sc, t, 15.2, W * 0.15, GROUND - 1, 31);
    strike(sc, t, 19.4, W * 0.55, GROUND - 1, 44);
    if (inv) {   // a glow behind him so the inverted pirate shows on the dark bar
      for (var gy2 = GY - 27; gy2 <= GY; gy2++) for (var gx = x - 14; gx <= x + 14; gx++) {
        var ex = (gx - x) / 14, ey = (gy2 - (GY - 12)) / 15;
        if (ex * ex + ey * ey <= 1) sc.px(gx, gy2, 1);
      }
    }
    pirate(sc, pose, x, GY, face, { inv: inv, hat: hat });
    if (t >= 7.6 && t < 16.5) {   // the hat goes up... and comes back down
      var k = clamp((t - 7.6) / 4, 0, 1), top = pirateTop("stand", GY);
      var hy = top + hop(k, 40) - 2;
      if (k < 1) sc.spr(SPRITES.hat, x - 10, Math.round(hy), { flip: Math.floor(t * 5) % 2 === 0 });
      else if (t < 13) sc.spr(SPRITES.hat, x - 10, top);
      else sc.spr(SPRITES.hat, x - 10 + (t - 13) * 0, GROUND - 7);
    }
    if (t > 8.4 && t < 12) {
      for (var p = 0; p < 3; p++) {
        var kk = ((t - 8.4) * 0.7 + p / 3) % 1;
        if (kk < 0.8) sc.spr(SPRITES.puff, x - 6 + p * 5 + kk * 3, GY - 22 - kk * 14);
      }
    }
    if (t > 4.6 && t < 6) emote(sc, "question", x, pirateTop("lookUp", GY) - 2);
    rain(sc, t, Math.floor(rainfall(sc, s) * 100), 0.3, GROUND - 18, function (xx) {
      if (xx > palmX - 9 && xx < palmX + 8) return GROUND - 18;   // the palm keeps the rain off
      return GROUND;
    });
  }
});

// =================================================================== village

// The village: two houses on the beach. Returns their x positions.
function village(sc, W, burnt, rubble) {
  var h1 = Math.round(W * 0.56), h2 = Math.round(W * 0.8);
  land(sc, 0, W);
  [h1, h2].forEach(function (hx, i) {
    var s = (rubble && rubble[i]) ? SPRITES.hutRubble : (burnt && burnt[i]) ? SPRITES.hutBurnt : SPRITES.hut;
    sc.spr(s, hx - 12, GROUND - spriteGrid(s).h);
  });
  return [h1, h2];
}

SCENES.push({
  id: "raid", name: "Village raid", group: "Village", dur: 26,
  about: "Tiptoes into the village, swipes a sack of gold, gets chased off by a villager with a pitchfork.",
  draw: function (sc, t) {
    var W = sc.W, H = village(sc, W), door = H[0] + 3, sackX = H[0] - 16;
    var hasSack = t >= 8;
    if (!hasSack) sc.spr(SPRITES.sack, sackX - 4, GROUND - 8);
    // the villager: out of the door, chases, gives up, goes home
    var vKeys = [[9.6, door], [10.8, door], [15, W * 0.22], [17, W * 0.22], [21, door]];
    if (t >= 9.6 && t < 21) {
      var vx = path(t, vKeys), vdir = moving(t, vKeys);
      farmer(sc, vx, GY, vdir ? "run" : t > 15 && t < 17 ? "shake" : "stand", vdir || -1, t);
      if (t < 10.6) emote(sc, "exclaim", vx, GY - 24);
    }
    var keys = [[0, -12], [3, W * 0.25], [4.2, W * 0.25], [8, sackX - 10], [9.6, sackX - 10], [10.4, sackX - 10], [13.5, -20], [21, -20], [22.5, 12], [26, 12]];
    // on the bar there's no edge to hide behind: he runs on a bit, looks back, and that's that
    if (sc.wide) keys.splice(7, 3, [15.5, -130], [26, -130]);
    var x = path(t, keys), dir = moving(t, keys), pose, face = dir, safe = sc.wide && t >= 15.5;
    if (t < 3 || (t > 4.2 && t < 8)) pose = sneakPose(t);
    else if (t < 4.2) { pose = "stand"; face = (t % 0.8) < 0.4 ? -1 : 1; }
    else if (t < 9.6) { pose = "holdHappy"; face = 1; }
    else if (t < 10.4) { pose = "shock"; face = 0; }
    else if (t < (sc.wide ? 15.5 : 13.5)) pose = runPose(t, "happy");
    else if (safe && t < 22.5) { pose = t < 19 ? "stand" : "holdHappy"; face = 1; }
    else if (t < 22.5) pose = carryPose(t);
    else { pose = t % 0.6 < 0.3 ? "cheer" : "happy"; face = 0; }
    pirate(sc, pose, x, GY, face);
    if (hasSack && face !== 0) {
      var hand = pirateHand(pose, x, GY, face);
      sc.spr(SPRITES.sack, hand.x - 4, hand.y - 6 + (t > 10.4 && t < 13.5 ? (Math.floor(t * 10) % 2) : 0));
    } else if (hasSack) sc.spr(SPRITES.sack, x - 14, GROUND - 8);
    if (t > 10 && t < 10.4) emote(sc, "exclaim", x, pirateTop("shock", GY) - 2);
    if (t > 23 && t % 0.5 < 0.3) sc.spr(SPRITES.sparkle, x + 12, GY - 26);
  }
});

// The start both brawls share: he sneaks up, grabs the gold, the villager
// bursts out, they square up and charge. Returns true once they are fighting.
function brawlStart(sc, t, W, H) {
  var door = H[0] + 3, sackX = H[0] - 22, meet = Math.round(W * 0.44);
  if (t < 5) sc.spr(SPRITES.sack, sackX - 4, GROUND - 8);
  if (t >= 8.2) return meet;
  var px, pose, face = 1;
  if (t < 5) { px = path(t, [[0, -12], [5, sackX - 10]]); pose = sneakPose(t); }
  else if (t < 6) { px = sackX - 10; pose = "holdHappy"; }
  else if (t < 6.6) { px = sackX - 10; pose = "shock"; face = 0; }
  else if (t < 7.6) { px = sackX - 10; pose = "angry"; face = 1; }
  else { px = lerp(sackX - 10, meet, (t - 7.6) / 0.6); pose = runPose(t); }
  pirate(sc, pose, px, GY, face);
  if (t >= 5 && t < 7.6 && face) { var hand = pirateHand(pose, px, GY, face); sc.spr(SPRITES.sack, hand.x - 4, hand.y - 6); }
  if (t >= 6) {
    var fx = t < 7.6 ? door : lerp(door, meet, (t - 7.6) / 0.6);
    farmer(sc, fx, GY, t < 6.6 ? "stand" : t < 7.6 ? "shake" : "run", -1, t);
    if (t < 6.6) emote(sc, "exclaim", fx, GY - 24);
  }
  if (t >= 6 && t < 6.6) emote(sc, "exclaim", px, GY - 27);
  return null;
}

SCENES.push({
  id: "brawl-win", name: "Raid: brawl (wins)", group: "Village", dur: 24,
  about: "Caught red-handed, he squares up to the villager. A dust-up of fists, boots and hook. He walks out of it with the gold, whistling.",
  draw: function (sc, t) {
    var W = sc.W, H = village(sc, W), meet = brawlStart(sc, t, W, H);
    if (meet === null) return;
    if (t < 12.5) { fightCloud(sc, meet, GY - 12, 12, t); return; }
    farmer(sc, meet + 14, GY, "flat", 1, t, { fork: false });
    if (t < 20) dizzy(sc, meet + 4, GY - 10, t);
    sc.spr(SPRITES.pitchfork, meet + 26, GROUND - 15);
    if (t < 13.2) smoke(sc, meet, GY - 6, t, 3, 5, 1);
    var x = path(t, [[12.5, meet - 6], [15.5, meet - 6], [24, W + 20]]), pose, face = 0;
    if (t < 15.5) pose = t % 0.6 < 0.3 ? "cheer" : "happy";
    else { pose = carryPose(t); face = 1; }
    pirate(sc, pose, x, GY, face);
    if (face) { var hand = pirateHand(pose, x, GY, face); sc.spr(SPRITES.sack, hand.x - 4, hand.y - 6); }
    else sc.spr(SPRITES.sack, x - 16, GROUND - 8);
    if (t > 16) for (var n = 0; n < 2; n++) {
      var kk = ((t - 16) * 0.6 + n / 2) % 1;
      sc.spr(SPRITES.note, x + 4 + kk * 6, GY - 28 - kk * 8);
    }
  }
});

SCENES.push({
  id: "brawl-lose", name: "Raid: brawl (loses)", group: "Village", dur: 24,
  about: "Same dust-up, other ending: he's left flat on the sand while the villager marches home with the gold and his hat. The hat comes flying back out of the door.",
  draw: function (sc, t) {
    var W = sc.W, H = village(sc, W), meet = brawlStart(sc, t, W, H), door = H[0] + 3;
    if (meet === null) return;
    if (t < 12.5) { fightCloud(sc, meet, GY - 12, 12, t); return; }
    if (t < 13.2) smoke(sc, meet, GY - 6, t, 3, 5, 1);
    // the villager wins: cheers in the pirate's hat, then goes home with the gold
    if (t < 17.5) {
      var fx = path(t, [[12.5, meet + 14], [15, meet + 14], [17.5, door]]), going = t >= 15;
      farmer(sc, fx, GY, going ? (Math.floor(t * 6) % 2 ? "run" : "stand") : "shake", 1, t, { hat: true, fork: !going });
      sc.spr(SPRITES.sack, fx + (going ? 6 : -14), GROUND - 8);
    }
    var x = meet - 8, pose = "lie", face = 0, gy = GY, hatOn = t >= 20.4;
    if (t >= 16.5 && t < 17.5) { pose = "sit"; face = 1; }
    else if (t >= 17.5 && t < 18.5) pose = "blink";
    else if (t >= 18.5 && t < 19.4) pose = "angry";
    else if (t >= 19.4 && t < 20.4) pose = "lookUp";
    else if (t >= 20.4 && t < 21) pose = "blink";
    else if (t >= 21) { x = path(t, [[21, meet - 8], [24, meet - 68]]); pose = walkPose(t, "sad"); face = -1; }
    pirate(sc, pose, x, gy, face, { hat: hatOn });
    if (t >= 12.5 && t < 17.5) dizzy(sc, x - 6, GY - 12, t);
    // ...and his hat sails back out of the door: no use to a farmer
    if (t >= 19.4 && t < 20.4) {
      var hk = (t - 19.4) / 1, top = pirateTop("stand", GY);
      sc.spr(SPRITES.hat, lerp(door, x, hk) - 10, lerp(GROUND - 14, top, hk) + hop(hk, 16), { flip: Math.floor(t * 6) % 2 === 0 });
    }
  }
});

SCENES.push({
  id: "burn", name: "Raid: burn it down", group: "Village", dur: 26,
  about: "Turns up with a torch. The houses go up, the villagers run, he scoops up the gold they dropped... until an ember lands on his hat.",
  draw: function (sc, t) {
    var W = sc.W, burnt = [t >= 16, t >= 18.5];
    var H = village(sc, W, burnt);
    // fire: house 1 from 5.6, house 2 from 9; both burn down
    var f1 = clamp((t - 5.6) / 2, 0, 1) * (1 - clamp((t - 16) / 4, 0, 0.85));
    var f2 = clamp((t - 9) / 2, 0, 1) * (1 - clamp((t - 18.5) / 4, 0, 0.85));
    if (t >= 5.6) { fire(sc, H[0] - 11, GROUND - 1, 22, 26, t, f1, 3); smoke(sc, H[0], GROUND - 26, t, 3, 7, 3); }
    if (t >= 9) { fire(sc, H[1] - 11, GROUND - 1, 22, 26, t, f2, 9); smoke(sc, H[1], GROUND - 26, t, 3, 11, 3); }
    if (t >= 8 && t < 9) {   // an ember jumps to the second house
      var e = (t - 8) / 1;
      sc.spr(SPRITES.star, lerp(H[0], H[1], e) - 1, GROUND - 22 + hop(e, 10));
    }
    // villagers run out and flee left; the second drops the gold
    var v1 = runOff(sc, t, [[6.6, H[0] + 3], [10.6, -20]]), v2 = runOff(sc, t, [[10, H[1] + 3], [15, -20]]);
    if (t >= 6.6 && (t < 10.6 || sc.wide)) { sc.stand(Math.floor(t * 8) % 2 ? SPRITES.villagerRun : SPRITES.villager, v1, GY, { flip: true }); if (t < 7.4) emote(sc, "exclaim", v1, GY - 14); }
    if (t >= 10 && (t < 15 || sc.wide)) { sc.stand(Math.floor(t * 8) % 2 ? SPRITES.villagerRun : SPRITES.villager, v2, GY, { flip: true }); if (t < 10.8) emote(sc, "exclaim", v2, GY - 14); }
    var sackX = Math.round(W * 0.66), hasSack = t >= 13.6;
    if (t >= 11 && !hasSack) sc.spr(SPRITES.sack, sackX - 4, GROUND - 8);
    // him
    var keys = [[0, -14], [4.6, H[0] - 22], [11.6, H[0] - 22], [13, sackX - 8], [13.6, sackX - 8], [16, W * 0.4], [20.3, W * 0.4], [26, -30]];
    var x = path(t, keys), dir = moving(t, keys), pose, face = dir, torch = t < 7;
    if (t < 4.6) pose = carryPose(t);
    else if (t < 5.6) { pose = "cheer"; face = 1; }
    else if (t < 7) { pose = "holdHappy"; face = 1; }
    else if (t < 11.6) { pose = t % 0.7 < 0.35 ? "happy" : "stand"; face = 0; }
    else if (t < 13) pose = walkPose(t, "happy");
    else if (t < 13.6) { pose = "hold"; face = 1; }
    else if (t < 16) pose = carryPose(t);
    else if (t < 19.6) { pose = t % 0.8 < 0.4 ? "cheer" : "happy"; face = 0; }
    else if (t < 20.3) { pose = "shock"; face = 0; }
    else pose = runPose(t, "shock");
    pirate(sc, pose, x, GY, face);
    var hand = pirateHand(pose, x, GY, face);
    if (torch && face) {
      sc.spr(SPRITES.torch, hand.x - 1, hand.y - 6);
      fire(sc, hand.x - 1, hand.y - 6, 3, 5, t, 1, 1);
    }
    if (hasSack) {
      if (face) sc.spr(SPRITES.sack, hand.x - 4, hand.y - 6);
      else sc.spr(SPRITES.sack, x - 16, GROUND - 8);
    }
    // the ember that lands on his hat
    var top = pirateTop("stand", GY);
    if (t >= 18.6 && t < 19.6) { var ek = (t - 18.6) / 1; sc.spr(SPRITES.star, lerp(H[1], x, ek) - 1, lerp(GROUND - 20, top - 1, ek) + hop(ek, 14)); }
    if (t >= 19.6) {
      fire(sc, x - 3 + (face ? -face * 2 : 0), top, 5, 5, t, 1, 4);
      smoke(sc, x, top - 3, t, 2, 13, -face * 2 || 1);
    }
    if (t >= 19.6 && t < 20.3) emote(sc, "exclaim", x + 8, top - 2);
  }
});

SCENES.push({
  id: "cannon", name: "Raid: cannons", group: "Village", dur: 26,
  about: "Anchors offshore and opens fire. Cannonballs flatten the huts, the villagers scatter, he has himself fired onto the beach and digs the gold out of the rubble.",
  draw: function (sc, t) {
    var W = sc.W, h1 = Math.round(W * 0.14), h2 = Math.round(W * 0.34), shore = Math.round(W * 0.48);
    var shipX = path(t, [[0, W + 20], [3, Math.round(W * 0.62)]]), shipSet = Math.round(W * 0.62);
    var hit1 = 6.6, hit2 = 9.4;   // when each house is hit
    land(sc, 0, shore + 2);
    [[h1, hit1], [h2, hit2]].forEach(function (h) {
      var s = t >= h[1] + 0.1 ? SPRITES.hutRubble : SPRITES.hut;
      sc.spr(s, h[0] - 12, GROUND - spriteGrid(s).h);
    });
    // villagers going about their day, then running for it
    var v1 = t < hit1 ? h1 + 16 + Math.sin(t) * 8 : runOff(sc, t, [[hit1, h1 + 16], [hit1 + 2, -20]]);
    var v2 = t < hit1 ? h2 + 16 + Math.sin(t * 0.8 + 1) * 8 : runOff(sc, t, [[hit1, h2 + 16], [hit1 + 3, -20]]);
    [v1, v2].forEach(function (vx, i) {
      if (vx < -15 && !sc.wide) return;
      var run = t >= hit1;
      sc.stand(run && Math.floor(t * 8) % 2 ? SPRITES.villagerRun : SPRITES.villager, vx, GY, { flip: run || Math.cos(t * (i ? 0.8 : 1)) < 0 });
      if (run && t < hit1 + 0.6) emote(sc, "exclaim", vx, GY - 14);
    });
    var deckY = SEA - 5, gun = shipSet + 6;
    var shots = [[4.6, h1 + 30, "splash"], [5.8, h1, "hit"], [8.6, h2, "hit"], [10.6, h2 - 20, "hit"]];
    var onDeck = t < 15;
    ship(sc, shipX, t, {
      flip: true, sail: t < 3 ? 1 : clamp(1 - (t - 3) / 1.5, 0.1, 1), lift: seaY(shipX + 23, t, 1) - SEA, rock: Math.sin(t * 1.3) * 0.02,
      onDeck: function (deck) {
        if (!onDeck) return;
        var p = "stand", px = shipX + 30;
        if (t >= 3 && t < 4.4) p = "angry";
        else if (t >= 4.4 && t < 12) p = Math.floor(t * 2) % 2 ? "cheer" : "angry";
        else if (t >= 12) p = t % 0.6 < 0.3 ? "cheer2" : "happy";
        if (t >= 14) { p = "hold"; }
        pirate(sc, p, px, deck - 1, t >= 14 ? -1 : 0);
        if (t >= 14 && t < 15) emote(sc, "heart", px, deck - 27);
      }
    });
    sea(sc, t, shore, W, 1);
    for (var i = 0; i < shots.length; i++) {
      var s = shots[i], since = cannon(sc, t, s[0], gun, deckY + 3, s[1], s[2] === "hit" ? GROUND - 10 : SEA, 1.0);
      impact(sc, since, s[1], s[2] === "hit" ? GROUND - 10 : SEA, s[2], i * 5);
      if (s[2] === "hit" && since > 0 && since < 6) smoke(sc, s[1], GROUND - 8, t, 2, i * 9, 2);
    }
    // he climbs into the cannon and has himself fired onto the beach
    if (t >= 15 && t < 16.4) {
      var k = (t - 15) / 1.4;
      if (k < 0.12) sc.spr(SPRITES.burst, gun - 4, deckY);
      pirate(sc, "tumble" + (1 + Math.floor(t * 12) % 3), lerp(gun, shore - 14, k), lerp(deckY + 14, GY, k) + hop(k, 26), 0);
    } else if (t >= 16.4) {
      if (t < 17) for (var d = 0; d < 6; d++) sc.px(shore - 14 + (d - 2.5) * 5 * (t - 16.4) * 3, GROUND - 1 + hop((t - 16.4) / 0.6, 4 + d), 1);
      var keys = [[17, shore - 14], [18.4, h2 + 14], [20.6, h2 + 14], [26, W * 0.4]];
      var x = path(t, keys), dir = moving(t, keys), pose, face = dir;
      if (t < 17) { pose = "blink"; face = 0; x += Math.floor(t * 12) % 2; }
      else if (dir < 0) pose = walkPose(t);
      else if (t < 19.6) { pose = t % 0.5 < 0.25 ? "dig" : "hold"; face = -1; }
      else if (t < 20.6) { pose = "cheer2"; face = 0; }
      else pose = carryPose(t);
      pirate(sc, pose, x, GY, face);
      if (t >= 19.6) {
        if (face) { var hd = pirateHand(pose, x, GY, face); sc.spr(SPRITES.sack, hd.x - 4, hd.y - 6); }
        else sc.spr(SPRITES.sack, x + 8, GROUND - 8);
      }
      if (t >= 18.4 && t < 19.6 && t % 0.3 < 0.15) sc.spr(SPRITES.sparkle, h2 - 2, GROUND - 10);
    }
  }
});

// ==================================================================== battle
// Two ships trade cannon fire. The first ~10 seconds are the same for every
// outcome; `win` decides who gets hit.
function battle(sc, t, win, after) {
  var W = sc.W, myX = Math.round(W * 0.1), enX = Math.round(W * 0.6), drift = amb(t) * 4;
  var myDeck = SEA - 5, enDeck = SEA - 5;
  // shots: [time, from me?, hits?]
  var shots = [[4, true, false], [5, false, false], [6, true, true], [7, false, !win], [8, true, win], [9, false, !win]];
  var myHits = 0, enHits = 0;
  shots.forEach(function (s) { if (s[2] && t >= s[0] + 1) { if (s[1]) enHits++; else myHits++; } });
  var mySink = win ? 0 : clamp((t - 10.4) / 3.2, 0, 1), enSink = win ? clamp((t - 10.4) / 3.2, 0, 1) : 0;
  var enAway = win ? 0 : Math.max(0, t - 13) * 10;   // the winner sails off
  var myHoles = [[14, 3], [30, 4], [22, 1]].slice(0, myHits), enHoles = [[16, 3], [28, 4], [8, 2]].slice(0, enHits);
  var myAmp = 1 + (t > 3 ? 0.5 : 0);
  var me = ship(sc, myX, t, {
    holes: myHoles, mast: !win && myHits >= 2 ? "down" : null, sink: mySink,
    lift: seaY(myX + 23 + drift, t, myAmp) - SEA, rock: Math.sin(t * 1.5) * 0.03,
    onDeck: function (deck, X) {
      if (after && after.hideMe) return;
      var p = idlePose(t), f = 0, px = X(12);
      if (t >= 2.5 && t < 3.2) p = "shock";
      else if (t >= 3.2 && t < 10) p = Math.floor(t * 1.6) % 2 ? "angry" : "stand";
      else if (t >= 10 && !win && t < 12.4) { p = runPose(t, "shock"); f = Math.floor(t / 0.6) % 2 ? 1 : -1; px += Math.round(Math.sin(t * 5) * 6); }
      else if (t >= 10 && win) p = t % 0.6 < 0.3 ? "cheer2" : "cheer";
      pirate(sc, p, px, deck - 1, f);
      if (t >= 2.5 && t < 3.2) emote(sc, "exclaim", px, deck - 27);
      if (!win && myHits >= 1) fire(sc, X(30), deck - 1, 6, 8, t, 1, 2);
    }
  });
  var en = ship(sc, enX + enAway, t, {
    flip: true, enemy: true, holes: enHoles, mast: win && enHits >= 2 ? "down" : null, sink: enSink,
    lift: seaY(enX + 23 + drift, t, myAmp) - SEA, rock: Math.sin(t * 1.5 + 1) * 0.03,
    onDeck: function (deck, X) {
      var sh = t >= 3.2 && t < 10 && Math.floor(t * 1.6 + 1) % 2;
      var top = farmer(sc, X(18), deck - 1, sh ? "shake" : "stand", -1, t, { fork: false, bicorne: true });
      if (win && enHits >= 1) fire(sc, X(32), deck - 1, 6, 8, t, 1, 5);
      if (!win && t > 11 && t % 0.6 < 0.3) emote(sc, "note", X(18) - 6, top - 2);
    }
  });
  sea(sc, t, 0, W, myAmp, { drift: drift });
  // the shots themselves: from the bow-side gun ports, across the gap
  shots.forEach(function (s, i) {
    var fromX = s[1] ? myX + 44 : enX + 2, toX = s[1] ? enX + (s[2] ? 22 : -12) : myX + (s[2] ? 26 : 62);
    var toY = s[2] ? SEA - 3 : SEA, since = cannon(sc, t, s[0], fromX, SEA - 1, toX, toY, 0.9);
    impact(sc, since, toX, toY, s[2] ? "hit" : "splash", i * 7);
  });
  if (mySink > 0) bubbles(sc, t, myX + 23, SEA - 1, 10, 3);
  if (enSink > 0) bubbles(sc, t, enX + 23, SEA - 1, 10, 6);
  if (t < 10) sc.focus = { x: W * 0.4, y: 22 };
  return { myX: myX, enX: enX, me: me, en: en };
}

SCENES.push({
  id: "battle-win", name: "Sea battle (wins)", group: "Battle", dur: 24,
  about: "A navy ship blocks his way. Cannons! His third shot takes their mast down and they sink. A chest bobs up from the wreck; he hooks it and sails on.",
  draw: function (sc, t) {
    var W = sc.W;
    if (t < 15) { battle(sc, t, true); return; }
    // afterwards: the chest floats up, he sails over and hooks it
    var myX = Math.round(lerp(W * 0.1, W * 0.5, ease((t - 15) / 4))) + Math.max(0, t - 20) * 20;
    var chestX = Math.round(W * 0.6) + 40, got = t >= 19.4;
    var drift = amb(t) * 4;
    if (!got) sc.spr(SPRITES.chest, chestX - 6, seaY(chestX + drift, t, 1.5) - 5 + Math.round(clamp(1 - (t - 15) / 1.5, 0, 1) * 8), { clipY: SEA + 2 });
    if (t < 17) bubbles(sc, t, chestX, SEA - 1, 6, 2);
    ship(sc, myX, t, {
      lift: seaY(myX + 23 + drift, t, 1.5) - SEA, rock: Math.sin(t * 1.5) * 0.03,
      onDeck: function (deck, X) {
        var p, f = 1, px = X(36);
        if (t < 18.6) p = "stand";
        else if (t < 19.4) p = "hold";
        else { p = t % 0.6 < 0.3 ? "cheer" : "happy"; f = 0; }
        pirate(sc, p, px, deck - 1, f);
        if (got) sc.spr(SPRITES.chestOpen, X(36) - 18, deck - 9);
      }
    });
    if (t > 20) wake(sc, myX, t, 20);
    sea(sc, t, 0, W, 1.5, { drift: drift });
    sc.spr(SPRITES.plank, W * 0.62, seaY(W * 0.62 + drift, t, 1.5) - 2);
  }
});

// Clinging to a plank after his ship goes down: just his head above water.
function adrift(sc, t, x, o) {
  o = o || {};
  var by = SEA + 13 + Math.round(Math.sin(t * 2.2));
  sc.spr(SPRITES.plank, x - 4, SEA - 2 + Math.round(Math.sin(t * 2.2 + 0.5)));
  pirate(sc, o.pose || "blink", x, by, o.face || 0, { clipY: SEA, hook: o.hook, hat: o.hat });
}

SCENES.push({
  id: "battle-lose", name: "Sea battle (loses)", group: "Battle", dur: 16.8 + WASHED_DUR.crab,
  about: "The navy outguns him: hits, fire on deck, the mast comes down and the ship sinks. He floats off on a plank and wakes up on a beach.",
  draw: function (sc, t) {
    var W = sc.W;
    sweep(sc, t, 16, function (t) {
      var b = battle(sc, t, false, { hideMe: t >= 12.4 });
      if (t >= 12.4) {
        var x = t < 13 ? lerp(b.myX + 12, b.myX + 34, (t - 12.4) / 0.6) : b.myX + 34 + (t - 13) * 3;
        if (t < 13) pirate(sc, "cheer", x, SEA - 8 + hop((t - 12.4) / 0.6, 10), -1);
        else adrift(sc, t, x, { pose: t % 2 < 1 ? "sad" : "blink" });
      }
    }, function (lt) { washedUp(sc, lt, { end: "crab" }); });
  }
});

SCENES.push({
  id: "battle-shark", name: "Sea battle (shark)", group: "Battle", dur: 23.8 + WASHED_DUR.build,
  about: "Loses the battle, floats off on a plank... and a shark circles. It bites off his hook. Washed up on the beach, he builds himself a new one out of a fork.",
  draw: function (sc, t) {
    var W = sc.W;
    sweep(sc, t, 23, function (t) {
      var b = battle(sc, t, false, { hideMe: t >= 12.4 });
      if (t < 12.4) return;
      var x = t < 13 ? lerp(b.myX + 12, b.myX + 34, (t - 12.4) / 0.6) : b.myX + 34 + Math.min(t - 13, 6) * 2;
      if (t < 13) { pirate(sc, "cheer", x, SEA - 8 + hop((t - 12.4) / 0.6, 10), -1); return; }
      var bitten = t >= 19.6, pose = "blink", face = 0;
      if (t >= 15 && t < 18.8) pose = "shock";
      if (t >= 19.6 && t < 20.6) pose = "shock";
      if (t >= 20.6) { x += (t - 20.6) * -28; pose = "shock"; face = -1; }
      // the fin circles closer and closer
      if (t >= 14.5 && t < 18.8) {
        var a = (t - 14.5) * 2.4, r = lerp(70, 26, (t - 14.5) / 4.3);
        var fx = x + Math.cos(a) * r, behind = Math.sin(a) < 0;
        if (behind) sc.spr(SPRITES.sharkFin, fx - 3, SEA - 5, { flip: Math.cos(a + 1.57) < 0 });
        adrift(sc, t, x, { pose: pose, face: face });
        if (!behind) sc.spr(SPRITES.sharkFin, fx - 3, SEA - 5, { flip: Math.cos(a + 1.57) < 0 });
      } else if (t >= 18.8 && t < 20.2) {   // the leap and the bite
        var k = (t - 18.8) / 1.4;
        adrift(sc, t, x, { pose: "shock", hook: bitten ? "stump" : "hook" });
        var sx = lerp(x + 40, x - 30, k), sy = SEA - 6 + hop(k, 14);
        sc.spr(k > 0.4 && k < 0.65 ? SPRITES.sharkChomp : SPRITES.sharkJump, sx - 10, sy, { flip: true });
        if (k > 0.45 && k < 0.6) sc.spr(SPRITES.burst, x + 4, SEA - 12);
        if (k > 0.95) impact(sc, (k - 0.95) * 1.4, sx, SEA, "splash", 3);
      } else {
        adrift(sc, t, x, { pose: pose, face: face, hook: bitten ? "stump" : "hook" });
        if (t >= 20.6) for (var i = 0; i < 4; i++) sc.spr(SPRITES.splash, x + 8 + i * 6, SEA - 4 - (Math.floor(t * 8 + i) % 2));
      }
      if (t >= 14.5 && t < 15.2) emote(sc, "question", x, SEA - 16);
      if (t >= 19.6 && t < 20.6) emote(sc, "exclaim", x, SEA - 16);
    }, function (lt) { washedUp(sc, lt, { end: "build", hook: "stump" }); });
  }
});

// ===================================================================== story
// Life mode plays the scenes as one story, so each picks up where the last
// one left him. He has to board his ship before anything at sea can happen;
// when he loses it he washes up on a beach, and he can't sail again until
// he has built a new one.
//
// Where he can be:
//   "ashore"    on land, his ship tied up at the pier
//   "stranded"  on land, no ship (it sank)
//   "sea"       aboard his ship
//
// Each scene says where it can start (`from`) and where it leaves him (`to`;
// none = where he was). `then` makes another scene come straight after it,
// `onlyAfter` means a scene never comes up on its own, and `weight` makes one
// more (or less) likely than the others.
var LAND = ["ashore", "stranded"];
var STORY = {
  // on land, ship or no ship
  "stroll":       { from: LAND },
  "hammock":      { from: LAND },
  "dig":          { from: LAND },
  "tame":         { from: LAND, then: "lose" },        // the parrot never stays long
  "lose":         { from: LAND, onlyAfter: "tame" },
  "wipeout":      { from: LAND },
  "surf":         { from: LAND },
  "thunder":      { from: LAND },
  "raid":         { from: LAND },
  "brawl-win":    { from: LAND },
  "brawl-lose":   { from: LAND },
  "burn":         { from: LAND },
  "rum":          { from: LAND },
  // getting to sea
  "sail":         { from: ["ashore"], to: "sea" },     // walks down the pier and boards
  "build":        { from: ["stranded"], to: "sea" },   // builds a new ship first
  // at sea, and still afloat afterwards
  "storm":        { from: ["sea"] },
  "kraken":       { from: ["sea"] },
  "battle-win":   { from: ["sea"] },
  // back to land with the ship...
  "landfall":     { from: ["sea"], to: "ashore", weight: 2 },
  "cannon":       { from: ["sea"], to: "ashore" },     // fired onto the beach, ship at anchor
  // ...or without it: each of these ends with him washed up on a beach
  // (five ways to lose it against two to keep it, so each is less likely)
  "kraken-loss":  { from: ["sea"], to: "stranded", weight: 0.6 },
  "rogue":        { from: ["sea"], to: "stranded", weight: 0.6 },
  "ditch":        { from: ["sea"], to: "stranded", weight: 0.6 },   // surfs in on a plank
  "battle-lose":  { from: ["sea"], to: "stranded", weight: 0.6 },
  "battle-shark": { from: ["sea"], to: "stranded", weight: 0.6 },
};

function Story() {
  this.at = "ashore";
  this.stay = 1;        // scenes played since he got here
  this.recent = [];     // the last few scene ids, so they don't repeat soon
  this.then = null;     // a scene that has to come next
}

function storyRule(id) { return STORY[id] || { from: LAND }; }

// The next scene, out of `list` (default: all of them). Every scene that can
// start where he is gets a weight and one is drawn at random:
//   - scenes that take him somewhere else count for more the longer he's
//     been where he is (so he settles in for a few scenes, then moves on);
//   - one of the last few scenes, or one from the same group as the last,
//     counts for much less.
Story.prototype.next = function (list) {
  list = list || SCENES;
  var self = this, last = this.recent[this.recent.length - 1], lastGroup = null, pick = null;
  list.forEach(function (s) { if (s.id === last) lastGroup = s.group; });
  if (this.then) list.forEach(function (s) { if (s.id === self.then) pick = s; });
  if (!pick) {
    var options = [], total = 0;
    list.forEach(function (s) {
      var rule = storyRule(s.id);
      if (rule.onlyAfter || rule.from.indexOf(self.at) < 0) return;
      var w = rule.weight || 1;
      if (rule.to && rule.to !== self.at) w *= self.at === "sea" ? 0.3 * (1 + self.stay) : 1.5 * self.stay;
      if (self.recent.indexOf(s.id) >= 0) w *= 0.05;
      if (s.group === lastGroup) w *= 0.3;
      if (w > 0) { options.push({ s: s, w: w }); total += w; }
    });
    var r = Math.random() * total;
    for (var i = 0; i < options.length && !pick; i++) { r -= options[i].w; if (r <= 0) pick = options[i].s; }
    if (!pick && options.length) pick = options[options.length - 1].s;
    // Nothing fits (only possible with a short hand-picked list): play any.
    if (!pick) pick = list[Math.floor(Math.random() * list.length)];
  }
  var rule = storyRule(pick.id);
  if (rule.from.indexOf(this.at) < 0) this.at = rule.from[0];
  var to = rule.to || this.at;
  this.stay = to === this.at ? this.stay + 1 : 0;
  this.at = to;
  this.then = rule.then || null;
  this.recent.push(pick.id);
  if (this.recent.length > 6) this.recent.shift();
  return pick;
};
