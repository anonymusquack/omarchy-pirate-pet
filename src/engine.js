// Pirate pet engine: a tiny 1-bit "screen" and the drawing helpers the scenes
// use. Plain JavaScript (no imports/exports) so the QML plugin can load it too.
//
// The screen is W columns by H rows of bits: 1 = ink, 0 = paper. Scenes draw
// into it, then the page (or the plugin) paints it with two colours.
//
// The bits are packed 32 to a number, column 0 in the lowest bit: a row is
// `S` numbers one after the other in `bits`, and then comes the next row.
// That is what makes him cheap. Clearing the picture, stamping a sprite on it,
// comparing it to the last one and dissolving between two all handle 32 pixels
// at a time, where the whole bar has 75,000 of them.
// To read the bit sums below: x >> 5 is x / 32 rounded down (which number a
// column is in), and 1 << x is the bit for column x within it (a shift only
// looks at the last five bits of x, so that's x % 32).
//
// About all the `| 0`: Math.round(3.2) gives 3, but Qt's JavaScript goes on
// treating it as a number with decimals, and sums with those (and looking
// things up by them) take it 5 to 10 times as long. `| 0` makes it a whole one.
//
// Full screen, the strip is only the middle of the picture: `sky` more rows
// lie above it and `deep` more below. Scenes needn't know: they count rows
// from the strip's first one, so the sky is at rows -1, -2, ... and the ground
// or the sea goes on past row H.
//
// On the bar, `view` columns of the world are shown, from column `cam` on: a
// scene still lays itself out in W columns, but the picture can start before
// column 0 and go on past W, and slides along as he walks (see Player.follow).
// L and R are the first column in the picture and the one after the last.

function Screen(w, h, sky, deep, view) {
  this.W = w | 0;
  this.H = h | 0;
  this.V = (view || w) | 0;
  this.wide = !!view;
  this.sky = sky | 0;
  this.deep = deep | 0;
  this.top = 0;           // the first row in sight: below 0 on a bar with room above the strip,
                          // above it on one too low for all of the strip
  this.clouds = true;     // whether fair weather has clouds
  this.rows = this.sky + this.H + this.deep;
  this.S = (this.V + 31) >> 5;
  this.bits = new Int32Array(this.S * this.rows);
  this.floor = this.deep ? new Uint8Array(w) : null;   // what each column stands on (see land, sea)
  this.flash = false;     // when true the whole picture is shown inverted
  this.focus = null;      // where the pirate is, for the demo's close-up
  this.him = null;        // his column, for the camera
  this.cut = null;        // how long ago the scene changed places (see sweep)
  this.shear = null;      // tilt applied to everything drawn (see px)
  this.look(0);
  this.clip(0, this.V);
}

Screen.prototype.look = function (cam) { this.cam = this.L = cam | 0; this.R = this.cam + this.V; };

// Only columns a to b of the picture are wanted: anything clear of them can be
// left undrawn. (What's drawn outside them all the same does no harm.)
Screen.prototype.clip = function (a, b) { this.clipA = a | 0; this.clipB = b | 0; };

Screen.prototype.clear = function () {
  this.bits.fill(0);
  if (this.floor) this.floor.fill(0);
  this.flash = false;
  this.focus = null;
  this.him = null;
  this.cut = null;
  this.shear = null;
};

// While `shear` is set ({cx, k}), everything drawn is tilted around column cx:
// each pixel moves down by (x - cx) * k. That is how the ship rocks, with
// everything on it, without redrawing any sprite.
Screen.prototype.px = function (x, y, v) {
  var sh = this.shear;
  x = Math.round(x) | 0;
  y = (Math.round(sh ? y + (x - sh.cx) * sh.k : y) | 0) + this.sky;
  x -= this.cam;
  if (x < this.clipA || x >= this.clipB || y < 0 || y >= this.rows) return;
  var bits = this.bits, i = y * this.S + (x >> 5);
  if (v === undefined || v) bits[i] |= 1 << x;
  else bits[i] &= ~(1 << x);
};

Screen.prototype.get = function (x, y) {
  y = (y | 0) + this.sky;
  x = (x | 0) - this.cam;
  if (x < 0 || y < 0 || x >= this.V || y >= this.rows) return 0;
  return (this.bits[y * this.S + (x >> 5)] >>> x) & 1;
};

// The bits of number `i` of a row that lie in columns a to b (b not included).
function span(i, a, b) {
  a -= i << 5; b -= i << 5;
  if (b <= 0 || a >= 32) return 0;
  var m = b >= 32 ? -1 : (1 << b) - 1;
  return a > 0 ? m & (-1 << a) : m;
}

// Fill columns a to b (of the picture) of row y (of the picture).
Screen.prototype.run = function (a, b, y, v) {
  a = Math.max(a, 0) | 0; b = Math.min(b, this.V) | 0; y = y | 0;
  if (y < 0 || y >= this.rows || a >= b) return;
  var bits = this.bits, at = y * this.S;
  for (var i = a >> 5; i <= (b - 1) >> 5; i++) {
    if (v) bits[at + i] |= span(i, a, b);
    else bits[at + i] &= ~span(i, a, b);
  }
};

Screen.prototype.rect = function (x, y, w, h, v) {
  x = Math.round(x) | 0; y = Math.round(y) | 0;
  var ink = v === undefined || v ? 1 : 0, i, j;
  if (this.shear) { for (j = 0; j < h; j++) for (i = 0; i < w; i++) this.px(x + i, y + j, ink); return; }
  for (j = 0; j < h; j++) this.run(x - this.cam, x - this.cam + Math.ceil(w), y + this.sky + j, ink);
};

Screen.prototype.line = function (x0, y0, x1, y1, v) {
  x0 = Math.round(x0) | 0; y0 = Math.round(y0) | 0; x1 = Math.round(x1) | 0; y1 = Math.round(y1) | 0;
  var dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
  var sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, err = dx + dy;
  for (;;) {
    this.px(x0, y0, v);
    if (x0 === x1 && y0 === y1) break;
    var e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
};

// Put back what another picture of the same size has in columns a to b (of the
// picture), rows y0 to y1.
Screen.prototype.copy = function (from, a, b, y0, y1) {
  a = Math.max(a, 0) | 0; b = Math.min(b, this.V) | 0;
  y0 = Math.max(y0, 0) | 0; y1 = Math.min(y1, this.rows) | 0;
  if (a >= b) return;
  var bits = this.bits, S = this.S;
  for (var i = a >> 5; i <= (b - 1) >> 5; i++) {
    var m = span(i, a, b);
    for (var y = y0, at = y * S + i; y < y1; y++, at += S) bits[at] = (bits[at] & ~m) | (from[at] & m);
  }
};

// Back to what was behind the scene (the sky), to hide part of something.
Screen.prototype.wipe = function (x, y, w, h) {
  if (!this.behind) { this.rect(x, y, w, h, 0); return; }
  this.copy(this.behind, x - this.cam, x + w - this.cam, y + this.sky, y + h + this.sky);
};

// ------------------------------------------------------------------ sprites

// Turn the string rows of a sprite into rows of bits, once, and keep them on
// the rows: `ink` has a 1 for every pixel of ink, `mask` for every pixel that
// isn't see-through. `n` numbers to a row, packed as in a Screen.
function spriteGrid(rows) {
  if (rows.__grid) return rows.__grid;
  var h = rows.length, w = 0, bottom = -1;
  for (var r = 0; r < h; r++) w = Math.max(w, rows[r].length);
  var n = (w + 31) >> 5, ink = new Int32Array(n * h), mask = new Int32Array(n * h);
  for (r = 0; r < h; r++) {
    for (var c = 0; c < rows[r].length; c++) {
      var ch = rows[r][c], at = r * n + (c >> 5);
      if (ch !== "#" && ch !== "o") continue;
      mask[at] |= 1 << c;
      if (ch === "#") ink[at] |= 1 << c;
      bottom = r;
    }
  }
  var grid = { w: w, h: h, n: n, ink: ink, mask: mask, bottom: bottom, mirror: null };
  Object.defineProperty(rows, "__grid", { value: grid, enumerable: false, configurable: true });
  return grid;
}

// The same sprite the other way round.
function mirrorGrid(g) {
  if (g.mirror) return g.mirror;
  var ink = new Int32Array(g.n * g.h), mask = new Int32Array(g.n * g.h);
  for (var r = 0; r < g.h; r++) for (var c = 0; c < g.w; c++) {
    var from = r * g.n + (c >> 5), to = g.w - 1 - c, at = r * g.n + (to >> 5);
    if ((g.mask[from] >>> c) & 1) mask[at] |= 1 << to;
    if ((g.ink[from] >>> c) & 1) ink[at] |= 1 << to;
  }
  return g.mirror = { w: g.w, h: g.h, n: g.n, ink: ink, mask: mask, bottom: g.bottom, mirror: g };
}

// Stamp rows r0 to r1 of a sprite, its columns c0 to c1, with its left edge at
// column x and its first row at row y, both of the picture.
Screen.prototype.stamp = function (g, x, y, r0, r1, c0, c1, inv) {
  var bits = this.bits, S = this.S, n = g.n, ink = g.ink, mask = g.mask, all = c0 <= 0 && c1 >= g.w;
  x = x | 0; y = y | 0;
  r0 = Math.max(r0, -y) | 0; r1 = Math.min(r1, this.rows - y) | 0;
  var by = x & 31, back = 32 - by, first = x >> 5;   // how far each number is shifted, and the first one it lands on
  for (var k = 0; k < n; k++) {
    var i = first + k;
    if (i >= S || i < -1) continue;
    var part = all ? -1 : span(k, c0, c1);
    if (!part) continue;
    for (var r = r0, from = r0 * n + k, at = (y + r0) * S + i; r < r1; r++, from += n, at += S) {
      var m = mask[from] & part;
      if (!m) continue;
      var v = inv ? m & ~ink[from] : m & ink[from];
      if (i >= 0) bits[at] = (bits[at] & ~(m << by)) | (v << by);
      // what's shifted out at the top end goes into the next number
      if (by && i + 1 < S) bits[at + 1] = (bits[at + 1] & ~(m >>> back)) | (v >>> back);
    }
  }
};

// Draw a sprite with its top-left at (x, y).
//   o.flip   mirror horizontally (characters face right by default)
//   o.shear  tilt: each column moves down by (column - centre) * shear pixels,
//            which reads as rocking for boats and leaning for waves
//   o.lean   each row moves sideways by its height above the bottom row, so a
//            standing figure tips over from the feet (a drunken sway)
//   o.inv    swap ink and paper
//   o.clipY  do not draw at or below this row (things sinking into the sea)
Screen.prototype.spr = function (rows, x, y, o) {
  var g = spriteGrid(rows), sh = this.shear, w = g.w, h = g.h;
  x = Math.round(x) | 0; y = Math.round(y) | 0;
  var left = x - this.cam, shear = 0, lean = 0, inv = false, clipY;
  if (o) {
    if (o.flip) g = mirrorGrid(g);
    shear = o.shear || 0; lean = o.lean || 0; inv = !!o.inv; clipY = o.clipY;
  }
  var over = lean ? Math.ceil(Math.abs(lean) * h) : 0;
  if (left - over >= this.clipB || left + w + over <= this.clipA) return;   // out of sight
  var end = clipY === undefined ? h : Math.min(h, Math.ceil(clipY - y));
  if (!shear && !sh) {
    if (!lean) this.stamp(g, left, y + this.sky, 0, end, 0, w, inv);
    else for (var r = 0; r < end; r++) this.stamp(g, left + Math.round((h - 1 - r) * lean), y + this.sky, r, r + 1, 0, w, inv);
    return;
  }
  // Tilted, neighbouring columns mostly move down by as much as each other: so
  // it goes on in upright slices. (Leaning as well, row by row in slices.)
  for (var row = 0, step = lean ? 1 : h; row < h; row += step) {
    var dx = lean ? Math.round((h - 1 - row) * lean) : 0, from = 0, down = 0, tilt = 0;
    for (var c = 0; c <= w; c++) {
      var d1 = c < w && shear ? Math.round((c - (w - 1) / 2) * shear) | 0 : 0;
      var d2 = c < w && sh ? Math.round((x + c + dx - sh.cx) * sh.k) | 0 : 0;
      if (c < w && c > 0 && d1 === down && d2 === tilt) continue;
      if (c > 0) this.stamp(g, left + dx, y + down + tilt + this.sky, row,
        clipY === undefined ? row + step : Math.min(row + step, Math.ceil(clipY - y - down)), from, c, inv);
      from = c; down = d1; tilt = d2;
    }
  }
};

// Draw `rows` turned by `ang` radians (clockwise on screen) around its middle,
// with the middle at (cx, cy): for props that tip and roll, like a bottle.
// Every screen pixel nearby turns back by -ang to see which sprite pixel
// lands on it, so the result has no holes. With `outline` it gets a one-pixel
// border of paper first, so it still shows in front of something solid (a
// bottle held up to his face).
Screen.prototype.sprRot = function (rows, cx, cy, ang, outline) {
  var g = spriteGrid(rows), mx = (g.w - 1) / 2, my = (g.h - 1) / 2;
  var c = Math.cos(ang), s = Math.sin(ang), R = Math.ceil(Math.sqrt(g.w * g.w + g.h * g.h) / 2) + 1;
  cx = Math.round(cx); cy = Math.round(cy);
  var size = 2 * R + 1, turned = new Int8Array(size * size).fill(-1);
  for (var dy = -R; dy <= R; dy++) for (var dx = -R; dx <= R; dx++) {
    var lx = Math.round(mx + dx * c + dy * s), ly = Math.round(my - dx * s + dy * c);
    if (lx < 0 || ly < 0 || lx >= g.w || ly >= g.h) continue;
    var from = ly * g.n + (lx >> 5);
    if ((g.mask[from] >>> lx) & 1) turned[(dy + R) * size + dx + R] = (g.ink[from] >>> lx) & 1;
  }
  var i, j;
  if (outline) for (j = 0; j < size; j++) for (i = 0; i < size; i++) {
    if (turned[j * size + i] !== -1) continue;
    var near = (i > 0 && turned[j * size + i - 1] !== -1) || (i < size - 1 && turned[j * size + i + 1] !== -1) ||
               (j > 0 && turned[(j - 1) * size + i] !== -1) || (j < size - 1 && turned[(j + 1) * size + i] !== -1);
    if (near) this.px(cx + i - R, cy + j - R, 0);
  }
  for (j = 0; j < size; j++) for (i = 0; i < size; i++) {
    if (turned[j * size + i] !== -1) this.px(cx + i - R, cy + j - R, turned[j * size + i]);
  }
};

// Draw a character standing on `groundY`: (x, groundY) is the middle of its
// feet. Trailing empty rows are ignored so crouching poses touch the ground.
Screen.prototype.stand = function (rows, x, groundY, o) {
  var g = spriteGrid(rows);
  this.spr(rows, x - Math.floor(g.w / 2), groundY - g.bottom, o);
};

// ------------------------------------------------------------------ helpers

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function lerp(a, b, k) { return a + (b - a) * k; }
function ease(k) { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); }
function easeOut(k) { k = clamp(k, 0, 1); return 1 - (1 - k) * (1 - k); }

// The slow clock for things in the background (waves, flames, flags, smoke,
// stars): they move 5 times a second, every other frame at 10 fps. When the
// pirate is standing still, half the frames then come out the same as the
// one before, and an unchanged frame costs the bar nothing.
var AMBIENT_FPS = 5;
function amb(t) { return Math.floor(t * AMBIENT_FPS) / AMBIENT_FPS; }

// Deterministic noise so a scene looks identical every time it plays (and
// can be scrubbed): hash an integer to [0, 1).
function hash(n) {
  n = (n | 0) ^ 0x9e3779b9;
  n = Math.imul(n ^ (n >>> 16), 0x85ebca6b);
  n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35);
  n ^= n >>> 16;
  return (n >>> 0) / 4294967296;
}

// Pick a frame from a list by time: fps frames per second, looping.
function frame(list, t, fps) {
  return list[Math.floor(t * fps) % list.length];
}

// Walk a timeline of [duration, fn] steps. Calls fn(localTime, progress0to1)
// for the step `t` falls in and returns its result. After the last step the
// last one is held at its end.
function timeline(t, steps) {
  var acc = 0;
  for (var i = 0; i < steps.length; i++) {
    var d = steps[i][0];
    if (t < acc + d || i === steps.length - 1) {
      var local = Math.min(t - acc, d);
      return steps[i][1](local, d > 0 ? local / d : 1);
    }
    acc += d;
  }
}

function timelineLength(steps) {
  var s = 0;
  for (var i = 0; i < steps.length; i++) s += steps[i][0];
  return s;
}

// A screen nothing is drawn on: running a scene on it only tells where he is
// (`him`), which the camera has to know before the picture can be drawn.
function DryScreen(w, h) {
  Screen.call(this, w, h);
  this.dry = true;
  this.wide = true;
}
DryScreen.prototype = Object.create(Screen.prototype);
["px", "rect", "line", "spr", "sprRot", "stand", "wipe"].forEach(function (name) {
  DryScreen.prototype[name] = function () {};
});
DryScreen.prototype.get = function () { return 0; };

// ------------------------------------------------------------------ player
// Plays scenes a frame at a time, as cheaply as it can. Every frame the bar
// shows costs it a redraw of its whole window, so:
//
//   - The background (waves, flames, flags, stars) moves on the slow clock,
//     5 times a second (amb). In between its ticks a frame is only shown if
//     the ground moved, or something changed on or right next to the pirate,
//     so he still moves at the full 10 fps. To find out, only the few columns
//     around him are drawn; the rest is, if they did change.
//   - A frame that isn't shown, or came out the same, costs nothing to show.
//   - Of a frame that is shown, only the pixels that changed are painted.
//
// A new scene dissolves in over the last one.
//
// `size` says what's shown of a world W columns wide and H rows tall:
//   { sky, deep }  full screen: that many more rows above and below it
//   { view, sky, top }  the bar: that many columns, following him along, with
//                  `sky` more rows above if the bar is taller than the strip,
//                  or without the first `top` rows if it's too low for them
function Player(W, H, fps, size) {
  this.fps = fps;
  this.tall = !size.view;
  this.screen = new Screen(W, H, size.sky, size.deep, size.view);
  this.W = this.screen.W;
  this.H = this.screen.H;
  this.V = this.screen.V;
  this.rows = this.screen.rows;
  this.top = size.top | 0;              // the first row to paint
  this.screen.top = this.top - this.screen.sky;
  this.S = this.screen.S;
  this.dry = this.tall ? null : new DryScreen(W, H);
  this.shown = new Int32Array(this.screen.bits.length);     // the picture to be shown
  this.painted = new Int32Array(this.shown.length);         // what the canvas has of it so far
  this.before = new Int32Array(this.shown.length);          // what the scene before this one ended on
  this.clock = 0;                       // seconds the sky has been turning
  this.beat = true;                     // the slow clock ticked since the last frame drawn
  this.near = null;                     // his column in the picture in the last frame drawn
  this.flash = false;                   // whether the picture was inverted
  this.moved = -1;                      // where the ground was in the last frame drawn
  this.still = true;                    // nothing happened near him last time between ticks
  // the camera (the bar only, see follow)
  this.cam = 0;                         // the world column at the picture's left edge...
  this.shift = 0;                       // ...in whole pixels, as drawn
  this.him = null;                      // his world column
  this.lag = 0;                         // the same, a little loose (see DEAD)
  this.at = null;                       // his column in the picture
  this.spot = this.V / 2;               // where in the picture he belongs, easing to spotTo
  this.spotTo = null;
  this.lo = -80; this.hi = 80;          // how far he may stray from it, strolling
  this.lo2 = -150; this.hi2 = 150;      // and dashing, or thrown
  this.pan = 0;                         // how far the ground has slid in all, for the clouds
  this.cut = null;                      // how long ago the scene changed places (see sweep)
}

Player.prototype.frames = function (scene) { return Math.ceil(scene.dur * this.fps); };

// Go on to frame n of `scene`. True if that gave something new to paint.
// With `skip`, nobody will see this frame (on battery the bar shows every
// other one): it's kept track of where everything is, but nothing is drawn.
Player.prototype.step = function (scene, n, skip) {
  var t = n / this.fps, ticks = AMBIENT_FPS / this.fps, sc = this.screen;
  this.clock += 1 / this.fps;
  if (!this.tall) this.follow(scene, t, n);
  if (n === 0 || (this.jumped && this.cut !== null)) this.before.set(this.shown);
  if (n === 0 || Math.floor(n * ticks) !== Math.floor((n - 1) * ticks)) this.beat = true;
  if (skip) return false;

  var fading = t < Player.DISSOLVE || (this.cut !== null && this.cut < SWEEP);
  var between = !this.beat && !fading && this.shift === this.moved;
  this.beat = false;
  if (between && this.still && !this.tall) {
    // look at just the columns around him first
    this.around(this.him - this.shift);
    sc.clip(this.a, this.b);
    this.drawWide(scene, t, false);
    sc.clip(0, this.V);
    if (sc.flash === this.flash && !this.changed(this.a, this.b)) return false;
    this.still = false;
    this.drawWide(scene, t, false);
  } else {
    // (he was on the move a moment ago: he will be now, so draw it all at once)
    if (this.tall) this.drawTall(scene, t);
    else this.drawWide(scene, t, fading);
    this.around(this.tall ? sc.focus && sc.focus.x : this.him - this.shift);
    if (between && sc.flash === this.flash && !this.changed(this.a, this.b)) { this.still = true; return false; }
  }
  if (!this.changed(0, this.V)) return false;
  this.flash = sc.flash;
  this.moved = this.shift;
  // The new picture is the one shown from now on, and the old one's bits are
  // the paper for the next.
  var was = this.shown;
  this.shown = sc.bits;
  sc.bits = was;
  return true;
};

// The columns (a to b) around column x of the picture, where he is now, and
// around where he was the last time this was asked.
Player.NEAR = 14;    // how far either side of his middle a change counts as his
Player.prototype.around = function (x) {
  var was = this.near;
  this.near = x;
  if (x === null) x = was;
  if (was === null) was = x;
  if (x === null) { this.a = this.b = 0; return; }
  this.a = Math.max(0, Math.ceil(Math.min(x, was) - Player.NEAR)) | 0;
  this.b = Math.min(this.V, Math.floor(Math.max(x, was) + Player.NEAR) + 1) | 0;
};

// Is anything in columns a to b different from what's shown?
Player.prototype.changed = function (a, b) {
  var now = this.screen.bits, was = this.shown, S = this.S, end = now.length;
  if (a >= b) return false;
  for (var i = a >> 5; i <= (b - 1) >> 5; i++) {
    var m = span(i, a, b);
    for (var at = this.top * S + i; at < end; at += S) if ((now[at] ^ was[at]) & m) return true;
  }
  return false;
};

// ---- the camera
// He more or less stays put on the bar while the ground slides under him. Of
// every step he takes, part moves him along the bar and the rest moves the
// ground the other way; how much of each wanders, so that walking he gets a
// bit ahead, falls a bit behind. The ground only ever moves when he does:
// anything else looks like a man on a treadmill.
Player.DEAD = 9;      // this much shifting about doesn't move the ground at all
Player.SHARE = 0.55;  // at most this much of a step goes into his own drift
Player.prototype.aim = function (spot, lo, hi, lo2, hi2) {
  this.spotTo = spot;
  if (this.at === null) this.spot = spot;
  this.lo = lo; this.hi = hi; this.lo2 = lo2; this.hi2 = hi2;
};

Player.prototype.follow = function (scene, t, n) {
  var dry = this.dry, D = Player.DEAD;
  dry.him = null; dry.cut = null; dry.shear = null;
  scene.draw(dry, t);
  var x = dry.him, was = this.shift, cutNow = dry.cut !== null && this.cut === null;
  this.cut = dry.cut;
  if (n === 0 || cutNow || this.him === null) {
    // Somewhere new: he's to be where he was on the bar, or, washed up, at his spot.
    if (x === null) x = this.W / 2;
    var at = cutNow || this.at === null ? this.spot : clamp(this.at, this.spot + this.lo2, this.spot + this.hi2);
    this.him = this.lag = x;
    this.cam = x - at;
    this.at = at;
    this.shift = (Math.round(x) - Math.round(at)) | 0;
    this.jumped = true;
    return;
  }
  this.jumped = false;
  if (x === null) x = this.him;
  this.him = x;
  var off = x - this.lag, go = off > D ? off - D : off < -D ? off + D : 0, size = Math.abs(go), moved = false;
  this.lag += go;
  if (go && size * this.fps < 140) {   // (faster than that he hasn't walked, the scene moved him)
    var away = x - go - this.cam - this.spot, fast = size * this.fps > 45, to, share = Player.SHARE;
    if (fast) { to = go > 0 ? this.hi2 : this.lo2; share = 0.7; }
    else to = (this.hi + this.lo) / 2 + (this.hi - this.lo) / 2 * Math.sin(this.clock * 0.5);
    this.cam += go - clamp(to - away, -share * size, share * size);
    moved = true;
  }
  // his spot was moved: he and the ground glide over together
  var glide = this.spotTo - this.spot;
  if (glide) {
    glide = Math.abs(glide) < 1 ? glide : clamp(glide, -Math.max(6, Math.abs(glide) * 0.35), Math.max(6, Math.abs(glide) * 0.35));
    this.spot += glide; this.cam -= glide; moved = true;
  }
  // too far out all the same: bring him back in, ground and all
  var d = x - this.cam - this.spot, over = d > this.hi2 + D ? d - this.hi2 - D : d < this.lo2 - D ? d - this.lo2 + D : 0;
  if (over) { this.cam += Math.abs(over) < 2 ? over : over * 0.35; moved = true; }
  this.at = x - this.cam;
  if (moved) this.shift = (Math.round(x) - Math.round(this.at)) | 0;   // (rounded so he doesn't shiver)
  this.pan += this.shift - was;
};

// Go on from another player whose picture was a different size, `left`
// columns further to the left: nothing in the world moves on the bar.
Player.prototype.take = function (from, left) {
  var self = this;
  ["clock", "lag", "pan", "cut", "lo", "hi", "lo2", "hi2"].forEach(function (k) { self[k] = from[k]; });
  this.him = from.W === this.W ? from.him : null;   // (a world laid out anew: start over, where he stood)
  this.at = from.at === null ? null : from.at - left;
  this.spot = from.spot - left;
  this.spotTo = from.spotTo === null ? null : from.spotTo - left;
  this.cam = from.cam + left;
  this.shift = from.shift + left;
  for (var y = 0; y < this.rows; y++) for (var i = 0; i < this.S; i++) {
    this.shown[y * this.S + i] = from.bitsAt(from.shown, y, (i << 5) + left);
    this.before[y * this.S + i] = from.bitsAt(from.before, y, (i << 5) + left);
  }
};

// The 32 columns of row y from column c on, wherever that falls in the numbers.
Player.prototype.bitsAt = function (bits, y, c) {
  var S = this.S, V = this.V, i = c >> 5, by = c & 31;
  function at(i) { return i < 0 || i >= S ? 0 : bits[y * S + i] & span(i, 0, V); }
  return by ? (at(i) >>> by) | (at(i + 1) << 32 - by) : at(i);
};

// ---- the picture
Player.DISSOLVE = 0.8;   // seconds a new scene takes to come in over the last

// Which pixels have come in when a share k of them has: a square of noise, 256
// by 64, repeated over the picture. Each is worked out once and kept.
var NOISE = {};
function noise(k) {
  if (NOISE[k]) return NOISE[k];
  var m = NOISE[k] = new Int32Array(8 * 64);
  for (var y = 0; y < 64; y++) for (var x = 0; x < 256; x++)
    if (hash(x * 7919 + y * 104729) < k) m[y * 8 + (x >> 5)] |= 1 << x;
  return m;
}
Player.prototype.dissolve = function (t) {
  if (t >= Player.DISSOLVE) return;
  var bits = this.screen.bits, before = this.before, S = this.S, m = noise(t / Player.DISSOLVE);
  for (var y = 0, at = 0; y < this.rows; y++) for (var i = 0; i < S; i++, at++) {
    var k = m[(y & 63) * 8 + (i & 7)];
    bits[at] = (bits[at] & k) | (before[at] & ~k);
  }
};

// Lightning turns the picture inside out. On anything big that's too much, and
// on the bar it hides the icons: there it lights up the clouds instead, by
// filling in their dither (paper with ink on either side) in the rows at the
// top, down to row `end`.
Player.prototype.lightning = function (end) {
  var bits = this.screen.bits, S = this.S, V = this.V;
  for (var y = 0; y < end; y++) {
    // on the bar only every other pixel, those the dither leaves out
    var gaps = this.tall ? -1 : (y + this.shift) & 1 ? 0x55555555 : 0xaaaaaaaa;
    for (var i = 0, was = 0; i < S; i++) {
      var at = y * S + i, now = bits[at], next = i + 1 < S ? bits[at + 1] : 0;
      bits[at] = now | ((now << 1 | was >>> 31) & (now >>> 1 | next << 31) & gaps & span(i, 1, V - 1));
      was = now;
    }
  }
};

// A frame for the bar.
Player.prototype.drawWide = function (scene, t, fading) {
  var sc = this.screen, V = this.V;
  sc.clear();
  sc.look(this.shift);
  barSky(sc, this, scene);
  sc.behind = scene.wipes ? sc.bits.slice() : null;
  scene.draw(sc, t);
  if (sc.flash) {
    if (V > this.W * 1.5) this.lightning(14);
    else for (var i = 0; i < sc.bits.length; i++) sc.bits[i] = ~sc.bits[i];
  }
  if (!fading) return;
  this.dissolve(t);
  if (this.cut === null || this.cut >= SWEEP) return;
  // a wall of foam rolls across, the new place behind it
  var edge = -12 + (V + 24) * ease(this.cut / SWEEP), flip = Math.floor(t * 12);
  sc.copy(this.before, Math.round(edge), V, 0, this.H);
  for (var y = 0; y < this.H; y++) {
    var mid = edge + Math.sin(y * 0.5 + t * 9) * 2;
    for (var j = -6; j <= 6; j++) {
      var x = Math.round(mid + j);
      sc.px(x + sc.cam, y, hash(x * 7 + y * 13 + flip) < 0.45 - Math.abs(j) * 0.05 ? 1 : 0);
    }
  }
};

// A full-screen frame: the sky first, the scene in front of it, then the
// ground or the sea below the strip (skyline and depths are in src/world.js).
Player.prototype.drawTall = function (scene, t) {
  var sc = this.screen;
  sc.clear();
  skyline(sc, this.clock, scene);
  sc.deepDone = false;
  scene.draw(sc, t);
  if (!sc.deepDone) depths(sc, t);   // (a scene that changes places does it itself, see sweep)
  if (sc.flash) this.lightning(sc.sky + 12);
  this.dissolve(t);
};

// ---- painting
// Bring a canvas up to date: paint the runs of pixels that changed since the
// last time, ink in ctx's fill colour and paper cleared away. `oy` is the
// canvas row the picture starts at (above the canvas if its top is cut off). With `fresh` the canvas has been emptied,
// and everything is painted again.
Player.prototype.paint = function (ctx, oy, fresh) {
  oy = oy | 0;
  var shown = this.shown, painted = this.painted, S = this.S, last = span(S - 1, 0, this.V);
  if (fresh) painted.fill(0);
  for (var y = this.top, at = y * S; y < this.rows; y++) {
    var inkA = 0, inkB = 0, gapA = 0, gapB = 0;    // the runs not painted yet: they may go on in the next number
    for (var i = 0; i < S; i++, at++) {
      var now = shown[at], diff = now ^ painted[at];
      if (i === S - 1) diff &= last;
      if (!diff) continue;
      for (var ink = diff & now; ink; ) {
        var s = 31 - Math.clz32(ink & -ink), rest = ~(ink >>> s), a = (i << 5) + s;   // where it starts
        var len = rest ? 31 - Math.clz32(rest & -rest) : 32;                          // and how long it is
        ink = s + len > 31 ? 0 : ink & (-1 << s + len);
        if (a !== inkB) { if (inkB > inkA) ctx.fillRect(inkA, oy + y, inkB - inkA, 1); inkA = a; }
        inkB = a + len;
      }
      for (var gap = diff & ~now; gap; ) {
        s = 31 - Math.clz32(gap & -gap); rest = ~(gap >>> s); a = (i << 5) + s;
        len = rest ? 31 - Math.clz32(rest & -rest) : 32;
        gap = s + len > 31 ? 0 : gap & (-1 << s + len);
        if (a !== gapB) { if (gapB > gapA) ctx.clearRect(gapA, oy + y, gapB - gapA, 1); gapA = a; }
        gapB = a + len;
      }
    }
    if (inkB > inkA) ctx.fillRect(inkA, oy + y, inkB - inkA, 1);
    if (gapB > gapA) ctx.clearRect(gapA, oy + y, gapB - gapA, 1);
  }
  painted.set(shown);
};
