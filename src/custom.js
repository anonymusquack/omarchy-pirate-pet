// What people can change without touching the code, beyond the plain settings.

// His colour. `name` is the "color" setting: "" for the usual one (`own`), one
// of the theme's by name, or a colour of your own as "#rrggbb".
function pickColor(name, own, theme) {
  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(name)) return name;
  if (name === "accent") return theme.accent;
  if (name === "urgent") return theme.urgent;
  if (name === "warning") return theme.warning;
  return own;
}

// Drawings of your own. `text` is the file demo.html saves: JSON with, by the
// name of a sprite, its rows, "#" for ink, "o" for paper and "." for
// see-through. The sprites it doesn't have (any more) are the original ones.
// Says what's wrong with the file, or "" if nothing is.
var ORIGINALS = null;
function customArt(text) {
  var art = {}, wrong = "", k;
  if (!ORIGINALS) { ORIGINALS = {}; for (k in SPRITES) ORIGINALS[k] = SPRITES[k]; }
  if (text && text.length > 500000) wrong = "too long";
  else if (text) try { art = JSON.parse(text) || {}; } catch (e) { wrong = "not JSON (" + e.message + ")"; }
  for (k in ORIGINALS) {
    var mine = Object.prototype.hasOwnProperty.call(art, k);
    if (mine && !isDrawing(art[k])) { wrong = wrong || k + " isn't a drawing"; mine = false; }
    SPRITES[k] = mine ? art[k].slice() : ORIGINALS[k];
  }
  forgetBaked();
  return wrong;
}

// Up to 64 rows, all as long as each other, of up to 96 of the three characters.
function isDrawing(rows) {
  return Array.isArray(rows) && rows.length > 0 && rows.length <= 64 && rows.every(function (r) {
    return typeof r === "string" && r.length === rows[0].length && /^[#o.]{1,96}$/.test(r);
  });
}

// Some sprites are put together from others and kept: once a sprite has
// changed they have to be made again.
function forgetBaked() { PALMS = {}; SHIPS = {}; FLYING = null; }
