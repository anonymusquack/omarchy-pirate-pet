// The world around the scenes. On the bar (see "along the bar", at the end):
// the clouds, and what stands on the beach beyond a scene's own stretch of it.
// Full screen: a sky above the strip, and the sand or the sea going on below.
//
// The order full screen (see Player.renderTall): skyline() first, then the scene, which
// draws in front of it, then depths() under the scene's ground line.

// ---------------------------------------------------------------- the sky
// Follows the real time of day (sc.hour, 0..24): a sun that crosses the sky
// from 7 to 20, else stars and a moon. A scene can insist on its own:
var SKIES = { rum: "night", storm: "storm", thunder: "storm" };

function skyline(sc, clock, scene) {
  if (!sc.sky) return;
  var W = sc.W, sky = sc.sky, kind = SKIES[scene.id];
  var hour = sc.hour === undefined ? 22 : sc.hour, night = kind === "night" || hour < 7 || hour >= 20;
  // how far the sun or the moon has got on its way across
  var k = night ? (kind === "night" && hour >= 7 && hour < 20 ? 0.75 : ((hour + 4) % 24) / 11) : (hour - 7) / 13;
  var x = Math.round(W * (0.1 + 0.8 * k)), y = Math.round(-sky + sky * (0.62 - 0.4 * Math.sin(Math.PI * k)));
  var slow = amb(clock);
  sc.moonX = night && kind !== "storm" ? x : null;
  if (night) {
    nightStars(sc, slow);
    moon(sc, x, y, 9);
  } else sun(sc, x, y, slow);
  if (kind === "storm") return;   // the scene brings its own clouds, over all of this
  var n = sc.clouds ? Math.max(2, Math.round(W / (night ? 120 : 80))) : 0;
  for (var i = 0; i < n; i++) {
    var w = 30 + Math.round(hash(i * 5 + 3) * 26), span = W + 90;
    var cx = (((hash(i * 3 + 1) * 0.5 + i) * span / n - slow * (1.2 + hash(i) * 1.6)) % span + span) % span - 45;
    bakedCloud(sc, cx, -sky * (0.2 + 0.62 * ((i * 0.41 + 0.2) % 1)), w, false, i + 3);
  }
  if (!night) gulls(sc, clock);
}

function sun(sc, cx, cy, t) {
  var r = 8, long = Math.floor(t) % 2;
  for (var y = -r; y <= r; y++) for (var x = -r; x <= r; x++) if (x * x + y * y <= r * r + 2) sc.px(cx + x, cy + y, 1);
  for (var i = 0; i < 12; i++) {   // the rays take turns being long
    var a = i * Math.PI / 6, len = (i + long) % 2 ? 4 : 2, c = Math.cos(a), s = Math.sin(a);
    sc.line(cx + c * (r + 3), cy + s * (r + 3), cx + c * (r + 3 + len), cy + s * (r + 3 + len), 1);
  }
}

// Stars, thinning out towards the horizon; now and then one blinks. Every
// twenty seconds or so, one falls.
function nightStars(sc, t) {
  var W = sc.W, sky = sc.sky, n = Math.round(W * sky / 130);
  for (var i = 0; i < n; i++) {
    if (hash(i * 11 + Math.floor(t * 0.7 + hash(i) * 9)) < 0.07) continue;
    var h = hash(i * 7 + 2), x = Math.round(hash(i * 3 + 5) * W), y = Math.round(-sky + h * h * (sky + 8));
    sc.px(x, y, 1);
    if (i % 17 === 0) { sc.px(x - 1, y, 1); sc.px(x + 1, y, 1); sc.px(x, y - 1, 1); sc.px(x, y + 1, 1); }
  }
  var turn = Math.floor(t / 19), k = (t - turn * 19 - 6) / 0.8;
  if (k >= 0 && k < 1) {
    var sx = W * (0.25 + 0.6 * hash(turn)) - k * 34, sy = -sky * (0.95 - 0.3 * hash(turn + 9)) + k * 15;
    sc.line(sx, sy, sx + 9 * (1 - k * 0.5), sy - 4 * (1 - k * 0.5), 1);
  }
}

// A few gulls crossing now and then.
var GULL1 = ["##...##", "..#.#..", "...#..."], GULL2 = ["...#...", ".##.##.", "#.....#"];
function gulls(sc, t) {
  var W = sc.W, turn = Math.floor(t / 34), at = (t - turn * 34) * 11, from = hash(turn * 3) < 0.5;
  for (var i = 0; i < 3; i++) {
    var x = at - i * 13 - 10, y = -sc.sky * (0.25 + 0.3 * hash(turn)) + (i % 2) * 7 + Math.sin(t * 0.9 + i) * 3;
    if (x > W + 10) continue;
    sc.spr(Math.floor(t * 2.5 + i * 0.6) % 2 ? GULL1 : GULL2, from ? x : W - x - 7, y);
  }
}

// Something drawn once and kept as a sprite. It's drawn twice, on paper and on
// ink: a pixel that comes out different was never touched, so it's see-through.
function baked(w, h, draw) {
  var a = new Screen(w, h), b = new Screen(w, h), rows = [];
  b.bits.fill(-1);
  draw(a); draw(b);
  for (var y = 0; y < h; y++) {
    var row = "";
    for (var x = 0; x < w; x++) row += a.get(x, y) !== b.get(x, y) ? "." : a.get(x, y) ? "#" : "o";
    rows.push(row);
  }
  return rows;
}

// A shape as a sprite: `inside(x, y)` says which pixels of w by h are in it,
// `ink(x, y, has)` what each of those looks like. Most of that depends on the
// pixels around it, so which are in it is worked out first (has).
function shaped(w, h, inside, ink) {
  var grid = new Uint8Array((w + 4) * (h + 4)), rows = [];
  for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) if (inside(x, y)) grid[(y + 2) * (w + 4) + x + 2] = 1;
  function has(x, y) { return grid[(y + 2) * (w + 4) + x + 2] === 1; }
  for (y = 0; y < h; y++) {
    var row = "";
    for (x = 0; x < w; x++) row += !has(x, y) ? "." : ink(x, y, has) ? "#" : "o";
    rows.push(row);
  }
  return rows;
}
function rim(x, y, has) { return !has(x - 1, y) || !has(x + 1, y) || !has(x, y - 1) || !has(x, y + 1); }

// Clouds keep their shape as they drift, so each is worked out once and then
// drawn as a sprite. A dark one hangs its underside at cy; seen whole, it's
// a bank with a lumpy top as well (on the bar its top is out of sight).
var CLOUDS = {};
function bakedCloud(sc, cx, cy, w, dark, seed) {
  var key = w + (dark ? "d" : "f") + seed, c = CLOUDS[key];
  if (!c) {
    var bw = Math.ceil(w * 1.4) + 8, bh = Math.ceil(w * 0.8) + 24, mid = bw >> 1, base = bh - 5;
    c = CLOUDS[key] = { rows: (dark ? bankRows : cloudRows)(bw, bh, mid, base, w, seed), x: mid, y: base };
  }
  sc.spr(c.rows, cx - c.x, cy - c.y);
}

// A fair cloud, just an outline: a few flattened blobs, overlapping.
function cloudBlobs(cx, cy, w, seed) {
  var blobs = [], n = 4;
  for (var i = 0; i < n; i++) {
    var br = w / n * (0.62 + hash(seed * 7 + i) * 0.38);
    blobs.push([cx + (i - (n - 1) / 2) * w / n * 0.85, cy - br * 0.45 + hash(seed * 3 + i) * 1.5, br]);
  }
  return blobs;
}
function cloudRows(bw, bh, cx, cy, w, seed) {
  var blobs = cloudBlobs(cx, cy, w, seed);
  return shaped(bw, bh, function (x, y) {
    if (y > cy + 2) return false;
    return blobs.some(function (b) { var dx = x - b[0], dy = (y - b[1]) * 1.5; return dx * dx + dy * dy <= b[2] * b[2]; });
  }, rim);
}

// The storm cloud of the strip, whose top is out of sight: a lumpy underside
// with dither (1-bit grey) above it.
function hangingRows(bw, bh, cx, cy, w, seed) {
  var blobs = cloudBlobs(cx, cy, w, seed);
  return shaped(bw, bh, function (x, y) {
    if (y > cy) return false;
    if (y < cy - 12) return Math.abs(x - cx) < w / 2;
    return blobs.some(function (b) { var dx = x - b[0], dy = (y - (cy - 12) - b[2] * 0.2) * 1.4; return dx * dx + dy * dy <= b[2] * b[2]; });
  }, function (x, y, has) { return rim(x, y, has) || (x + y) & 1; });
}

// The same seen whole, full screen.
function bankRows(bw, bh, cx, cy, w, seed) {
  var blobs = [];
  for (var i = 0; i < 6; i++) {
    var br = w * (0.13 + hash(seed * 7 + i) * 0.09), u = (i % 3 - 1) * w * 0.27 + (hash(seed + i * 5) - 0.5) * 6;
    blobs.push([cx + u, cy - (i < 3 ? 7 : 14) - hash(seed * 3 + i) * 3, br, br * 0.8]);
  }
  return shaped(bw, bh, function (x, y) {
    if (y > cy) return false;
    return blobs.some(function (b) { var dx = (x - b[0]) / b[2], dy = (y - b[1]) / b[3]; return dx * dx + dy * dy <= 1; });
  }, function (x, y, has) {
    // Its underside catches the light; the rest is dither, thinning out
    // towards the top, with a line of dark round it, so that clouds piled on
    // top of each other still read as clouds.
    if (!has(x, y + 1) || !has(x, y + 2)) return true;
    if (!has(x - 1, y) || !has(x + 1, y) || !has(x, y - 1) || !has(x, y - 2)) return false;
    return ((x + y) & 1) && (cy - y <= w * 0.27 || (x & 1));
  });
}

// The storm above a storm scene's own row of clouds: more rows of them, up to
// the top of the screen, rolling in from above as s goes 0..1. That's a lot
// of cloud to draw, so once they've rolled in they move only twice a second,
// and in between the sky is copied from the last time.
function stormBanks(sc, t, s, speed) {
  if (!sc.sky || s <= 0.02) return;
  t = Math.floor(t * 2) / 2;
  var W = sc.W, gap = 21, rows = Math.ceil(sc.sky / gap), wide = Math.ceil(W / 44) + 1, span = wide * 44;
  var key = t + "/" + s + "/" + speed;
  if (sc.bank && sc.bank.key === key) { sc.bits.set(sc.bank.sky); return; }
  for (var r = rows; r >= 1; r--) for (var i = 0; i < wide; i++) {
    var seed = (i * 3 + r * 5) % 9;
    var x = ((i * 44 + r * 19 - t * speed * (1 - r * 0.12)) % span + span) % span - 44;
    bakedCloud(sc, x, lerp(-sc.sky - 14, 8 - r * gap, s) + (i % 2) * 5, 52 + seed * 3, true, seed);
  }
  sc.bank = { key: key, sky: sc.bits.slice(0, sc.S * sc.sky) };
}

// ------------------------------------------------------------ the ground
// Below the strip, the beach and the sea come towards you. What each column
// stands on is noted in sc.floor by land() and sea() as the scene draws them;
// where the two meet, the shoreline runs down the screen at a slant.
var ON_LAND = 1, ON_SEA = 2;
var SHELLS = [
  ["..#..", "#####", ".###.", ".#.#."],            // a starfish
  [".###.", "#o#o#", "#o#o#", ".###."],            // a shell
  [".##.", "#oo#", "####"],                        // a pebble
  ["..#", ".#o", "###"],                           // a bit of shell
];

// The sand's dots never change: a row of them for each row below the strip.
var SAND = { key: "", bits: null };
function sandDots(sc) {
  var W = sc.W, S = sc.S, key = W + "x" + sc.deep;
  if (SAND.key === key) return SAND.bits;
  var bits = new Int32Array(S * sc.deep);
  for (var d = 0; d < sc.deep; d++) {
    var dots = Math.max(0.01, 0.034 - d * 0.0005);
    for (var x = 0; x < W; x++) if (hash(x * 131 + d * 7919) < dots) {
      bits[d * S + (x >> 5)] |= 1 << x;
      if (d >= 22 && ++x < W) bits[d * S + (x >> 5)] |= 1 << x;   // closer by, a dot is two wide
    }
  }
  SAND = { key: key, bits: bits };
  return bits;
}

function depths(sc, t) {
  sc.deepDone = true;
  if (!sc.deep) return;
  var W = sc.W, S = sc.S, bits = sc.bits, floor = sc.floor, drift = sc.drift || 0, lean = floor[0] === ON_SEA ? -1 : 1;
  t = amb(t);
  var sand = sandDots(sc), first = (sc.sky + sc.H) * S, x, d, i, from = [], a = 0;
  // the floor as stretches of land and of sea: [first column, one past the last, is it sea]
  for (x = 1; x <= W; x++) if (x === W || (floor[x] === ON_SEA) !== (floor[a] === ON_SEA)) { from.push([a, x, floor[a] === ON_SEA]); a = x; }
  var seaRow = 1, r = 0;   // which rows of water have glints: further apart as they come closer
  for (d = 0; d < sc.deep; d++) {
    var y = sc.sky + sc.H + d, row = first + d * S, wet = d === seaRow, edge = 0;
    var shift = lean * Math.round(d * 0.7 + Math.sin(d * 0.23) * 3);
    var len = 3 + d * 0.17, cell = 13 + d * 1.1, slide = drift * (1 + d * 0.03) + (r % 2 ? -1 : 1) * t * (4 + d * 0.1) + r * 17;
    for (i = 0; i < S; i++) bits[row + i] = sand[d * S + i];
    for (var k = 0; k < from.length; k++) {
      // (the ends of the floor go on past the edges of the screen)
      var x0 = k ? Math.max(0, from[k][0] + shift) : 0, x1 = k < from.length - 1 ? Math.min(W, from[k][1] + shift) : W;
      if (x0 > 0 && x0 < W) edge = x0;
      if (!from[k][2] || x0 >= x1) continue;
      sc.run(x0, x1, y, 0);
      if (wet) for (var c = Math.floor((x0 + slide) / cell); c * cell - slide < x1; c++) {   // a glint in most cells
        if (hash(c * 31 + r * 101) >= 0.75) continue;
        var at = c * cell - slide + hash(c * 17 + r * 7) * (cell - len);
        sc.run(Math.max(x0, Math.ceil(at)), Math.min(x1, Math.ceil(at + len)), y, 1);
      }
      if (sc.moonX !== null && d % 3 === 1) {   // the moon's path on the water
        var wide = 3 + d * 0.22;
        for (x = Math.max(x0, Math.floor(sc.moonX - wide) + 1); x < Math.min(x1, sc.moonX + wide); x++)
          if (hash((x >> 1) * 13 + d * 57 + Math.floor(t * 2.5)) < 0.45) bits[row + (x >> 5)] |= 1 << x;
      }
    }
    if (edge) for (x = edge - 3; x <= edge + 2; x++)   // foam where they meet
      if (hash(x * 7 + d * 13 + Math.floor(t * 2)) < 0.55) sc.px(x, sc.H + d, 1);
    if (wet) { r++; seaRow += 3 + (r >> 1); }
  }
  // things washed up on the beach, always in the same places
  for (i = 0; i < W / 26; i++) {
    var s = SHELLS[i % SHELLS.length], sx = Math.round(hash(i * 19 + 4) * W), sd = 6 + Math.round(hash(i * 23 + 8) * (sc.deep - 12));
    var sh = lean * Math.round(sd * 0.7), left = floor[clamp(sx - sh - 9, 0, W - 1)], right = floor[clamp(sx - sh + 13, 0, W - 1)];
    if (left !== ON_SEA && right !== ON_SEA) sc.spr(s, sx, sc.H + sd);
  }
}

// ------------------------------------------------------------ along the bar

function wrap(v, size) { return ((v % size) + size) % size; }

// What's behind a scene on the bar. These drift with the bar rather than
// with the ground, sliding along only a little as he walks: they're far away.
function barSky(sc, player, scene) {
  var V = sc.V, cam = sc.cam, t = amb(player.clock), kind = SKIES[scene.id], i;
  if (kind === "storm") return;    // the scene brings its own clouds
  if (kind === "night") {
    for (i = 0; i < V / 24; i++) {
      if (hash(i * 11 + 5 + Math.floor(t * 1.5 + hash(i) * 3)) < 0.12) continue;
      sc.px(cam + Math.round(hash(i * 3 + 5) * V), sc.top + 1 + Math.round(hash(i * 7 + 5) * 13), 1);
    }
    moon(sc, cam + Math.round(Math.min(V - 14, player.spot + 135)), sc.top + 8, 5);
    return;
  }
  if (!sc.clouds) return;
  var n = Math.max(1, Math.round(V / 210)), span = V + 80, slide = Math.floor(t * 2 + player.pan * 0.3);
  for (i = 0; i < n; i++)
    bakedCloud(sc, cam + wrap(Math.round((i + 0.3 + hash(i * 3 + 1) * 0.5) * span / n) - slide, span) - 40, sc.top + 8 + (i % 3) * 2 - (sc.top >> 1), 26 + (i % 4) * 5, false, i + 3);
}

// A scene's cloud, on the bar: the row of them goes on past both ends of the
// scene, repeating at the distance at which they wrap round in it.
function barCloud(sc, cx, cy, w, dark, seed) {
  if (sc.dry) return;
  var span = sc.W + 120, x = Math.round(cx + sc.cam * 0.5), y = Math.round(cy) + (sc.top > 0 ? sc.top >> 1 : sc.top);
  for (x -= Math.ceil((x - sc.L + 40) / span) * span; x < sc.R + 40; x += span) {
    if (x < sc.L - 40) continue;
    if (dark) hangingCloud(sc, x, y, w, seed);
    else bakedCloud(sc, x, y, w, false, seed);
  }
}

// The storm cloud of the bar's strip, whose top is out of sight, kept as a
// sprite: one for each way its dither can fall, so that moving it along
// leaves the dither where it was.
var HANGING = {};
function hangingCloud(sc, cx, cy, w, seed) {
  var odd = (cx + cy) & 1, key = w + "/" + seed + "/" + odd, rows = HANGING[key];
  var mid = (w >> 1) + 8, base = 40;
  if (!rows) {
    var at = mid + ((mid + base + odd) & 1);   // so that at + base is odd or even as cx + cy is
    rows = HANGING[key] = { x: at, rows: hangingRows(mid * 2 + 1, base + 4, at, base, w, seed) };
  }
  sc.spr(rows.rows, cx - rows.x, cy - base);
}

// What stands on the beach beyond the scene's own stretch of it, from column
// `from` on, to the right (dir 1) or the left (-1). Always the same things in
// the same places, so they slide past as he walks.
function shoreLife(sc, from, dir) {
  for (var k = 0; ; k++) {
    var x = from + dir * (70 + k * 210 + Math.round(hash(k * 5 + dir) * 130));
    if (dir > 0 ? x > sc.R + 20 : x < sc.L - 20) return;
    if (dir > 0 ? x < sc.L - 20 : x > sc.R + 20) continue;
    var what = hash(k * 9 + dir * 3 + 1);
    if (what < 0.55) palm(sc, x, hash(k * 3) < 0.5);
    else if (what < 0.7) sc.spr(SPRITES.barrel, x, GROUND - 8);
    else {
      var s = SHELLS[Math.floor(hash(k * 7 + 2) * SHELLS.length)];
      sc.spr(s, x, GROUND - s.length);
    }
  }
}
