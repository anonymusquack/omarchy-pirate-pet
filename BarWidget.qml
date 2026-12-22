pragma ComponentBehavior: Bound

import QtQuick
import QtQml
import Quickshell
import Quickshell.Services.UPower
import Quickshell.Wayland
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "pirate-bundle.js" as Pirate

// The pirate pet: a 1-bit pirate who lives on the bar. The scenes live in
// src/ (pirate-bundle.js is those files glued together by build.sh); they draw
// into a grid of bits 39 rows tall, and this widget paints that grid in the
// bar's own colour, as large as fits the bar (see "how big he is"). They play as one story (see Story in src/scenes.js),
// each picking up where the last ended.
//
// Where he lives: this widget takes all the free room between its neighbours,
// up to the next section (see measure()). Somewhere in it is his spot, which
// the "position" setting picks. He more or less stays there while the ground
// slides under him (see the camera in src/engine.js).
//
// How much of his world shows is up to the "width" setting: a strip around
// him, all of his room, or on past it, behind the other widgets, up to the
// whole bar. So the picture isn't drawn in the widget itself but in the
// `scenery`, an item placed underneath all of the bar's widgets. Outside his
// own room it's fainter, so that the widgets there stay readable.
//
// With "desktopSpacing" on, his room is measured as if the workspaces widget
// showed all ten desktops, so he doesn't move as desktops come and go.
//
// Put away (from his options card), he's switched off: his world squeezes
// down to a skull, his room goes back to the bar, and nothing ticks. The
// skull tucks itself in with Omarchy's hidden indicators (Stay Awake's coffee
// cup and its neighbours) and shows when they do, on hover; clicking it
// brings him back where he left off. Dragged along the bar he's a skull too.
//
// Keeping him cheap: every frame the bar shows makes the whole bar redraw, in
// the shell and in Hyprland. So a Pirate.Player holds back the frames where
// nothing near him moved, and paints only the pixels that changed, on a canvas
// that keeps the rest. While nobody is at the computer
// (no keyboard or mouse for a minute), or the battery saver power profile is
// on, he stops altogether; on battery the bar redraws half as often. His
// frames come on the wall clock's tenths of a second: other widgets that tick on
// it too then cost the bar no redraw of their own.
//
// Full screen, and as a screen saver, he's played by Screensaver.qml, which
// the shell loads once beside this widget; his options card (click him)
// starts it.
//
// Settings: they're in shell.json, in this widget's entry, and all of them are
// on his options card (click him). The README has the list.
BarWidget {
  id: root
  moduleName: "gaspe.pirate-pet"

  // Ask the bar to tell us when a fullscreen window hides it, so the pirate
  // stops moving while nobody can see him.
  property bool acceptsUnderFullscreen: true

  // ------------------------------------------------------------ settings

  // Settings changed from the right-click card show at once, before the new
  // shell.json comes back round to us as `settings`. They're kept along with
  // the settings they were made over, and stop counting once new ones arrive.
  property var overrides: ({ over: null, values: {} })
  function option(name, fallback) {
    var o = root.overrides
    if (o.over === root.settings && name in o.values) return o.values[name]
    return setting(name, fallback)
  }

  readonly property int fps: Math.max(4, Math.min(30, Number(option("fps", 10)) || 10))
  readonly property int maxWidth: Math.max(0, Number(option("width", 0)) || 0)
  readonly property real position: {
    var v = Number(option("position", 50))
    return isFinite(v) ? Math.max(0, Math.min(100, v)) / 100 : 0.5
  }
  readonly property bool folded: String(option("animation", true)) === "false"   // put away as a skull
  readonly property var sceneIds: option("scenes", [])
  readonly property int idleAfter: Math.max(0, Number(option("idle", 60)) || 0)
  readonly property bool batterySaver: String(option("battery", true)) !== "false"   // false or "false"
  readonly property bool desktopSpacing: String(option("desktopSpacing", true)) !== "false"
  readonly property bool isScreensaver: String(option("screensaver", false)) === "true"
  readonly property bool restOnSaver: String(option("powerSaver", true)) !== "false"
  readonly property bool allFaint: String(option("faint", false)) === "true"
  function number(name, fallback, low, high) {
    var v = Number(option(name, fallback))
    return isFinite(v) ? Math.max(low, Math.min(high, v)) : fallback
  }
  readonly property real speed: number("speed", 100, 25, 200) / 100
  readonly property int stroll: Math.round(number("stroll", 80, 0, 150))         // how far he walks from his spot, in pixels
  readonly property real backdrop: number("backdrop", 40, 10, 100) / 100         // how strong the scenery is behind other widgets
  readonly property int fullscreenSize: Math.round(number("fullscreenSize", 100, 50, 200))
  readonly property bool clouds: String(option("clouds", true)) !== "false"
  readonly property string colorName: String(option("color", ""))
  readonly property string rightClick: {
    var v = String(option("rightClick", "next"))
    return ["next", "fullscreen", "away", "nothing"].indexOf(v) >= 0 ? v : "next"
  }
  readonly property int gapMargin: 10       // room left free at each end of his room
  readonly property int minScene: 200       // narrower than this the scenes stop making sense
  readonly property int sceneWidth: 420     // the stretch of world a scene plays out in
  readonly property int maxView: 8192       // the most of the world's columns to show
  readonly property int skullWidth: Style.bar.statusSlot   // his width as a skull: the same as an indicator
  readonly property int trayWidth: 240      // his room inside the tray's drawer
  readonly property int previewWidth: 392   // with no bar around him to measure

  // ------------------------------------------------------------ how big he is

  // The scenes are drawn 39 pixels tall, and bars come in all sizes: Omarchy's
  // is 26, more with a larger font, and twice the dots on a sharp screen. A
  // pixel of his is always a whole number of the screen's dots, or some would
  // come out wider than others. That number is the one that makes about 33 of
  // his rows fit in the bar, unless the "size" setting has another. If fewer
  // than 39 fit the picture loses its top (`cutOff`), and if there's room for
  // more it gets more sky (`above`).
  readonly property int rows: 39
  readonly property real density: QsWindow.window ? QsWindow.window.devicePixelRatio : Screen.devicePixelRatio
  readonly property real barDots: barSize * density
  readonly property int maxDots: Math.max(1, Math.floor(barDots / 24))      // the pirate alone is 24 tall
  readonly property int autoDots: Math.max(1, Math.round(barDots / 33))
  readonly property int size: Math.round(number("size", 0, 0, maxDots))     // 0 = automatic
  readonly property int dots: size || autoDots
  readonly property real unit: dots / density                               // the same, in QML's pixels
  readonly property int inSight: vertical ? rows : Math.max(1, Math.floor(barSize / unit + 0.01))
  readonly property int cutOff: Math.max(0, rows - inSight)
  readonly property int above: Math.max(0, inSight - rows)
  // A canvas has a dot for every dot of the screen it covers, so to paint one
  // of his pixels as one dot (the graphics card then blows them up) it has to
  // be this much smaller than the picture. Its size must come out whole, so
  // both its sides are rounded up to a multiple of `grain`.
  readonly property int grain: {
    for (var g = 1; g <= 240; g++) if (Math.abs(g / density - Math.round(g / density)) < 0.002) return g
    return 1
  }
  function whole(n) { return Math.ceil(n / root.grain) * root.grain }

  // ------------------------------------------------------------ his room

  property var slot: null                   // the bar's slot holding him (it knows its section)
  property real room: 0                     // how wide he should be: all the free room where he sits
  property real lead: gapMargin             // kept free before the strip (ten desktops' room too)
  property real tail: gapMargin             // kept free after it
  property real shownWidth: 0               // his width now, sliding towards `room`
  property real lastAnchor: NaN             // where his slot's fixed edge was last time
  readonly property bool dragged: !!root.slot && root.slot.dragSource === true

  // On a bar down the side of the screen he has a window onto his world, as
  // wide as the bar: he stays in the middle of it and the ground slides by.
  implicitWidth: vertical ? barSize : Math.round(shownWidth)
  implicitHeight: !vertical ? barSize : folded || dragged ? skullWidth : Math.ceil(rows * unit) + 2 * Style.space(3)
  visible: implicitWidth > 0

  // What's underneath the bar's widgets, to hold the scenery (null in a
  // preview, or in the tray's drawer: then he keeps to the widget itself).
  property Item under: null
  readonly property real barWidth: under ? under.width : room

  // Everything from here on is in the layer's columns. His room runs from
  // freeL to freeR, and what shows of his world from viewL to viewR.
  property real freeL: 0
  property real freeR: 0
  property real skullAt: 0                  // the middle of the skull, once he's put away
  readonly property real widest: Math.min(maxView * unit, Math.max(0, freeR - freeL))
  readonly property real reach: maxWidth === 0 ? widest
    : maxWidth > widest && !under ? widest
    : Math.min(maxView * unit, barWidth, Math.max(Math.min(minScene * unit, widest), maxWidth))
  readonly property bool beyond: reach > widest   // it goes on behind other widgets
  readonly property real spotAt: {
    if (vertical) return barSize / 2
    var m = Math.min(24, widest / 4)
    return freeL + m + position * (widest - 2 * m)
  }
  readonly property real viewL: {
    if (!beyond) return Math.max(freeL, Math.min(freeR - reach, spotAt - reach / 2))
    // spreading out evenly, to reach both ends of the bar at once
    return freeL * (1 - (reach - widest) / Math.max(1, barWidth - widest))
  }
  readonly property real viewR: viewL + reach
  readonly property bool hasView: widest >= 24 && !dragged

  // The view slides to a new size; the world in it stays where it is.
  property real shownL: viewL
  property real shownR: viewR
  Behavior on shownL { enabled: root.player !== null; NumberAnimation { duration: Style.duration(180); easing.type: Easing.OutCubic } }
  Behavior on shownR { enabled: root.player !== null; NumberAnimation { duration: Style.duration(180); easing.type: Easing.OutCubic } }

  NumberAnimation {
    id: widthAnim
    target: root
    property: "shownWidth"
    duration: Style.duration(180)
    easing.type: Easing.OutCubic
  }

  // Slide to a new width, or jump there.
  function setRoom(w, smooth) {
    w = Math.max(0, Math.round(w))
    var heading = widthAnim.running ? widthAnim.to : root.shownWidth
    root.room = w
    if (root.dragged || w === heading) return
    widthAnim.stop()
    if (smooth && root.shownWidth > 0 && widthAnim.duration > 0) {
      widthAnim.from = root.shownWidth
      widthAnim.to = w
      widthAnim.start()
    } else root.shownWidth = w
  }

  onDraggedChanged: {
    if (root.dragged) { widthAnim.stop(); root.shownWidth = root.skullWidth }   // small ghost, small gap
    else root.measureSoon()                              // grow into the new place
  }
  onFixedEdgeChanged: root.measureSoon()
  onDesktopSpacingChanged: root.measureSoon()
  // Settings changed show at once, even while he rests.
  onViewLChanged: Qt.callLater(root.showNow)
  onViewRChanged: Qt.callLater(root.showNow)
  onSpotAtChanged: Qt.callLater(root.showNow)
  function showNow() {
    if (root.animating || root.folded || !root.hasView) return
    if (!root.bar && !root.scene) {
      // On his own, without a bar (`omarchy agent look plugin`), he doesn't
      // move: show him a few steps into his stroll.
      root.scene = Pirate.SCENES[0]
      while (root.frameNo < 40) root.step(true)
    }
    root.tick()
  }

  // The indicators widget, when it's in his section: while he's put away the
  // skull behaves as one more of its hidden icons. Without one, the skull
  // simply stays in view.
  property var drawer: null
  // Just put away, the skull stays a moment, to show where he went.
  property bool tucking: false
  readonly property bool skullShown: root.folded &&
    (!root.drawer || root.drawer.revealInactiveIndicators === true || root.tucking)
  // The indicators come and go at once, so the skull does too; only when he's
  // just been put away does it slide shut.
  onSkullShownChanged: if (root.folded) root.setRoom(root.skullShown ? root.skullWidth : 0, tuck.closing)
  Timer {
    id: tuck
    property bool closing: false
    interval: 900
    onTriggered: { closing = true; root.tucking = false; closing = false }
  }
  // While the pointer is on the skull the indicators stay open, as they do
  // for icons of their own.
  readonly property bool holding: root.folded && skullHover.hovered
  onHoldingChanged: root.holdDrawer(root.holding)
  Component.onDestruction: root.holdDrawer(false)
  function holdDrawer(on) {
    if (root.drawer && root.drawer.setIndicatorItemHovered) root.drawer.setIndicatorItemHovered(on, root)
  }

  onFoldedChanged: {
    tuck.stop()
    root.tucking = root.folded && Date.now() - root.startedAt > 3000   // not when he starts out put away
    if (root.tucking) tuck.start()
    if (root.bar) root.bar.hideTooltip(root)
    root.optionsOpen = false
    root.measure()
    if (!root.folded) root.showNow()
  }

  // The bar's slot holding him: an ancestor that knows its section.
  function findSlot() {
    for (var it = root.parent; it; it = it.parent) if ("widgetKey" in it && "region" in it) return it
    return null
  }

  // Where an item lies along the bar, in window coordinates.
  function span(item) {
    var p = item.mapToItem(null, 0, 0)
    return { a: p.x, b: p.x + item.width }
  }

  // How wide the workspaces widget is with all ten desktops showing. This
  // copies the sizes Omarchy's workspaces use: ten buttons Style.space(20)
  // wide, Style.space(1) apart, then a Style.spaceReal(1.5) gap after the last.
  function tenDesktopsWidth() {
    return 10 * Style.space(20) + 9 * Style.space(1) + Style.spaceReal(1.5)
  }

  // Which way each section grows: from its start (left), its end (right), or
  // both ways (the center box, which stays centered and pushes centerBegin
  // and centerEnd out as it grows).
  readonly property var growsFrom: ({ left: "start", centerEnd: "start", right: "end", centerBegin: "end", center: "center" })

  // Move a widget's span to where it would be if the workspaces widget (ws)
  // were `extra` pixels wider, by how its section grows.
  function widenWorkspaces(r, ws, extra) {
    var grow = root.growsFrom[ws.region]
    if (r.slot === ws.slot) {
      if (grow === "start") r.b += extra
      else if (grow === "end") r.a -= extra
      else { r.a -= extra / 2; r.b += extra / 2 }
      return
    }
    var d = 0
    if (r.region === ws.region) {
      if (grow === "start" && r.a >= ws.b0 - 0.5) d = extra
      else if (grow === "end" && r.b <= ws.a0 + 0.5) d = -extra
      else if (grow === "center") d = r.b <= ws.a0 + 0.5 ? -extra / 2 : extra / 2
    } else if (ws.region === "center") {
      if (r.region === "centerBegin") d = -extra / 2
      else if (r.region === "centerEnd") d = extra / 2
    }
    r.a += d; r.b += d
  }

  // The hidden indicators open only while they're pointed at, and over his
  // world rather than pushing it aside: his room stays as it was until
  // they've closed again and the bar has settled.
  property var indicators: null             // the indicators widget, in whatever section
  readonly property bool peeking: !!root.indicators && root.indicators.revealInactiveIndicators === true &&
    root.indicators.alwaysShowIndicators !== true && root.indicators.inTraySection !== true
  onPeekingChanged: if (!root.peeking) peekOver.restart()
  Timer { id: peekOver; interval: 250; onTriggered: root.measureSoon() }

  function findIndicators(region) {
    var all = root.slot ? barSlots() : []
    for (var i = 0; i < all.length; i++) {
      var s = all[i]
      if ((!region || s.region === region) && /(^|\.)indicators$/.test(String(s.moduleName || "")) &&
          s.activeItem && "revealInactiveIndicators" in s.activeItem) return s.activeItem
    }
    return null
  }

  // Work out his room from where every other widget on his bar is.
  function measure() {
    var slot = findSlot()
    if (slot !== root.slot) { root.slot = slot; root.lastAnchor = NaN }
    if (slot && root.lists.indexOf(slot.parent) < 0) findLists()   // moved to a list we hadn't found
    if (root.vertical) {
      root.under = null
      root.freeL = 0
      root.freeR = root.barSize
      root.skullAt = root.barSize / 2
      return
    }
    root.drawer = findIndicators(slot ? slot.region : "")
    root.indicators = root.drawer || findIndicators("")
    root.under = slot && slot.region !== "tray" && !root.inTraySection ? findLayer() : null
    if (!slot || !root.bar || !root.lists.length) {
      // No bar layout to measure (a preview of the widget on its own).
      placeInWidget(root.previewWidth)
      return
    }
    if (root.dragged) return
    if (root.inTraySection || slot.region === "tray") {
      placeInWidget(root.trayWidth)
      return
    }

    var top = root
    while (top.parent) top = top.parent
    var lo = Style.space(8), hi = top.width - Style.space(8)   // the bar's own margins
    var me = span(slot), mine = [], others = [], ws = null
    var all = barSlots()
    for (var i = 0; i < all.length; i++) {
      var s = all[i]
      if (s === slot || !s.visible || !(s.width > 0)) continue
      var r = span(s)
      r.slot = s; r.region = s.region
      if (/(^|\.)workspaces$/.test(String(s.moduleName || ""))) ws = r
      if (s.region === slot.region) mine.push(r)
      else others.push(r)
    }

    // With desktopSpacing, measure as if all ten desktops were open.
    var extra = root.desktopSpacing && ws ? Math.max(0, tenDesktopsWidth() - (ws.b - ws.a)) : 0
    if (extra) {
      ws.a0 = ws.a; ws.b0 = ws.b
      for (i = 0; i < others.length; i++) widenWorkspaces(others[i], ws, extra)
    }

    // Widgets in his own section before and after him.
    var before = 0, after = 0
    for (i = 0; i < mine.length; i++) {
      if (mine[i].b <= me.a + 0.5) before += mine[i].b - mine[i].a
      else after += mine[i].b - mine[i].a
    }

    var grow = root.growsFrom[slot.region] || "start"
    var lead = root.gapMargin, tail = root.gapMargin, room, limit
    if (extra && ws.region === slot.region) {
      // Open desktops push him along (keep his strip where it would be with
      // all ten), or he'd push them (keep their room for ten).
      var wsBefore = ws.b0 <= me.a + 0.5
      if (grow === "start") { if (wsBefore) lead += extra; else after += extra }
      else if (grow === "end") { if (!wsBefore) tail += extra; else before += extra }
      else after += extra
    }
    if (grow === "start") {
      // His left edge stays put: he can reach the nearest widget on his right.
      limit = hi
      for (i = 0; i < others.length; i++) if (others[i].a >= me.a - 0.5) limit = Math.min(limit, others[i].a)
      room = limit - me.a - after
    } else if (grow === "end") {
      limit = lo
      for (i = 0; i < others.length; i++) if (others[i].b <= me.b + 0.5) limit = Math.max(limit, others[i].b)
      room = me.b - limit - before
    } else {
      // The center box: as it grows it stays centered and pushes centerBegin
      // and centerEnd out, so the closer of the outer sections decides.
      var mid = top.width / 2, left = lo, right = hi, beginW = 0, endW = 0
      for (i = 0; i < others.length; i++) {
        var o = others[i]
        if (o.region === "centerBegin") beginW += o.b - o.a
        else if (o.region === "centerEnd") endW += o.b - o.a
        else if (o.b <= mid) left = Math.max(left, o.b)
        else right = Math.min(right, o.a)
      }
      room = 2 * Math.min(mid - left - beginW, right - mid - endW) - before - after
    }
    if (room - lead - tail < 24) room = 0   // no room to speak of: hide, taking none

    // If the bar moved his fixed edge (a desktop opened before him), his
    // room changed by just that much: jump, so the strip stays where it is.
    // Otherwise a neighbour grew or shrank: slide.
    var anchor = grow === "end" ? me.b : me.a
    var jumped = grow !== "center" && !isNaN(root.lastAnchor) && Math.abs(anchor - root.lastAnchor) > 0.5
    root.lastAnchor = anchor
    root.lead = lead
    root.tail = tail

    // His room, by the edge of his that stays put; and where the skull goes.
    var w = Math.max(0, room - lead - tail), half = root.skullWidth / 2
    var held = (root.peeking || peekOver.running) && root.under && root.freeR > root.freeL
    if (!held) root.freeL = Math.round(grow === "start" ? me.a + lead : grow === "end" ? me.b - tail - w : (me.a + me.b - room) / 2 + lead)
    if (!held) root.freeR = root.freeL + Math.floor(w)
    root.skullAt = grow === "start" ? me.a + half : grow === "end" ? me.b - half : (me.a + me.b) / 2
    if (root.folded) setRoom(root.skullShown ? root.skullWidth : 0, true)
    else setRoom(room, !jumped)
  }

  // With no bar to measure he keeps to the widget, `w` wide.
  function placeInWidget(w) {
    root.lead = root.gapMargin; root.tail = root.gapMargin
    root.freeL = root.gapMargin; root.freeR = w - root.gapMargin
    root.skullAt = root.skullWidth / 2
    if (root.folded) setRoom(root.skullShown ? root.skullWidth : 0, true)
    else setRoom(w, false)
  }

  // The item all of the bar's sections are in. Its background is painted
  // behind it, so what's put in it with a z below 0 lies between the two.
  function findLayer() {
    var mine = []
    for (var it = root.parent; it; it = it.parent) mine.push(it)
    var common = 0
    for (var i = 0; i < root.lists.length; i++) {
      for (it = root.lists[i]; it && mine.indexOf(it) < 0; it = it.parent) {}
      if (it) common = Math.max(common, mine.indexOf(it))
    }
    // (with one section only the common item can be too narrow: take the first as wide as the bar)
    var full = mine.length ? mine[mine.length - 1].width : 0
    while (common < mine.length - 1 && mine[common].width < full - 1) common++
    return mine[common] || null
  }

  function measureSoon() { Qt.callLater(root.measure) }

  // The bar's section lists on his bar (left, centerBegin, center,
  // centerEnd, right). A plugin isn't handed the bar's layout, so they're
  // found once by looking through the bar's items, and again when the
  // layout changes. Each list's children are the slots of its widgets.
  property var lists: []
  function findLists() {
    var top = root
    while (top.parent) top = top.parent
    var stack = [top], found = [], seen = 0
    while (stack.length && seen < 20000) {
      var it = stack.pop(); seen++
      if ("listRows" in it && "region" in it) {
        if (it.region !== "tray") found.push(it)   // the tray's drawer holds widgets out of the way
        continue                                   // nothing more to find inside a list
      }
      var kids = it.children || []
      for (var i = 0; i < kids.length; i++) stack.push(kids[i])
    }
    root.lists = found
  }

  // Every widget's slot on his bar, him included.
  function barSlots() {
    var out = []
    for (var i = 0; i < root.lists.length; i++) {
      var kids = root.lists[i] ? root.lists[i].children || [] : []
      for (var j = 0; j < kids.length; j++) if (kids[j] && "widgetKey" in kids[j]) out.push(kids[j])
    }
    return out
  }

  // Measure again whenever a section moves or changes size.
  Instantiator {
    model: root.lists
    delegate: Connections {
      required property var modelData
      target: modelData
      function onXChanged() { root.measureSoon() }
      function onWidthChanged() { root.measureSoon() }
    }
  }

  Connections {
    target: root.bar
    ignoreUnknownSignals: true
    function onLayoutConfigChanged() { root.findLists(); root.measureSoon() }
  }

  // A slow check besides, for anything the signals above miss.
  Timer {
    interval: 2000
    repeat: true
    running: true
    triggeredOnStart: true
    onTriggered: {
      if (!root.lists.length || !root.slot || root.lists.indexOf(root.slot.parent) < 0) root.findLists()
      root.measure()
      root.findSaver()
    }
  }

  // ------------------------------------------------------------ the scenes

  property var player: null
  property int canvasL: 0                   // where the player's picture starts in the layer, in his pixels
  property var story: new Pirate.Story()    // where he is, and so which scenes can come next
  property var scene: null
  property int frameNo: 0                   // the next frame of the scene to show
  property bool repaintAll: true            // the canvas has to be painted from scratch
  property double startedAt: Date.now()
  property bool reported: false             // only log a scene error once

  // The scenes allowed by the "scenes" setting (all of them when it's empty).
  function allowedScenes() {
    var all = Pirate.SCENES, ids = root.sceneIds || []
    if (!ids.length) return all.slice()
    var picked = all.filter(function (s) { return ids.indexOf(s.id) >= 0 })
    return picked.length ? picked : all.slice()
  }

  // A player for what's to show now. When that has changed, the new one goes
  // on from the old, with the world where it was on the bar.
  function fitPlayer() {
    var unit = root.unit, left = Math.floor(root.viewL / unit)
    var V = root.whole(Math.max(24, Math.min(root.maxView, Math.ceil(root.viewR / unit) - left)))
    var W = Math.max(root.minScene, Math.min(root.sceneWidth, V)), rate = root.fps / root.speed, p = root.player
    if (p && (p.dots !== root.dots || p.top !== root.cutOff || p.rows !== root.rows + root.above)) p = null   // another size: start afresh
    if (!p || p.V !== V || p.W !== W || p.fps !== rate || root.canvasL !== left) {
      var q = new Pirate.Player(W, root.rows, rate, { view: V, sky: root.above, top: root.cutOff })
      q.dots = root.dots
      if (p) {
        // still sliding shut: keep the old picture under the shrinking view
        if (V < p.V && (root.shownL < root.viewL - 1 || root.shownR > root.viewR + 1) && p.W === W && p.fps === rate) q = null
        else q.take(p, left - root.canvasL)
      }
      if (q) {
        // (at another speed the scene goes on from the same moment)
        if (p && p.fps !== rate) root.frameNo = Math.round(root.frameNo * rate / p.fps)
        root.canvasL = left
        root.player = p = q
        root.repaintAll = true
        canvas.requestPaint()
      }
    }
    p.screen.clouds = root.clouds
    // how far he may stray: not out of his room, nor out of sight; further
    // when he dashes or is thrown
    var spot = root.spotAt / unit, far = root.stroll / unit, further = far ? far + 70 / unit : 0
    var a = Math.max(root.freeL, root.viewL) / unit + 14 - spot, b = Math.min(root.freeR, root.viewR) / unit - 14 - spot
    p.aim(spot - root.canvasL, Math.min(0, Math.max(-far, a)), Math.max(0, Math.min(far, b)),
          Math.min(0, Math.max(-further, a)), Math.max(0, Math.min(further, b)))
  }

  // The story picks what comes next from where the last scene left him.
  function nextScene() {
    root.scene = root.story.next(allowedScenes())
    root.frameNo = 0
  }

  // On to another scene, now. (Resting for the battery saver, it would only
  // freeze on its first frame.)
  function skipScene() {
    if (!root.player || root.saving) return
    root.nextScene()
    root.tick()
  }

  function tick() {
    for (var i = 1; i <= root.framesPerTick; i++) root.step(i < root.framesPerTick)
  }

  // Take the next frame; `skip`: it won't be shown, the one after it will. If
  // the shell is busy and a tick comes late, the scene just runs a little
  // slower: no frame is left out, as he moves on from one to the next.
  function step(skip) {
    fitPlayer()
    if (!root.scene || root.frameNo >= root.player.frames(root.scene)) nextScene()
    try {
      // when nothing changed there's nothing to paint, and the bar doesn't redraw
      if (root.player.step(root.scene, root.frameNo++, skip)) canvas.requestPaint()
    } catch (e) {
      if (!root.reported) console.warn("gaspe.pirate-pet: scene " + root.scene.id + " failed: " + e)
      root.reported = true
      nextScene()
    }
  }

  readonly property bool away: idle.enabled && idle.isIdle
  // The battery saver power profile (Omarchy's power menu, or
  // `omarchy powerprofiles set`) is a wish to save energy, and he's the
  // costliest thing on the bar: he stands still until it's turned off.
  readonly property bool saving: root.restOnSaver && PowerProfiles.profile === PowerProfile.PowerSaver
  // On battery each tick goes on two frames and shows the second: the same
  // scene at the same speed, for half the drawing and half the redraws.
  readonly property int framesPerTick: root.batterySaver && UPower.onBattery ? 2 : 1
  readonly property bool animating: !root.folded && root.hasView && !root.underFullscreen && !root.away && !root.saving &&
    !!root.bar && !root.bar.barHidden && !root.bar.sessionLocked && !(root.saver && root.saver.playing)

  // Milliseconds between ticks, and to the next whole one on the wall clock.
  // Every widget that ticks on the same clock lands its changes on the same
  // moments, and the bar redraws once for all of them instead of once each.
  // A tick that came a little early counts as that moment's, so it never
  // ticks twice for one.
  readonly property int period: Math.round(1000 * root.framesPerTick / root.fps)
  function untilNextTick() {
    var wait = root.period - Date.now() % root.period
    return wait < root.period / 2 ? wait + root.period : wait
  }

  Timer {
    interval: root.period
    repeat: true
    running: root.animating
    triggeredOnStart: true
    onTriggered: {
      root.tick()
      interval = root.untilNextTick()
    }
  }

  // Tells us when there's been no keyboard or mouse input for a while.
  // Inhibitors (a video playing) are ignored on purpose: nobody watching a
  // video is watching the bar.
  IdleMonitor {
    id: idle
    enabled: root.idleAfter > 0
    timeout: Math.max(1, root.idleAfter)
    respectInhibitors: false
  }

  // ------------------------------------------------------------ painting

  readonly property color ownInk: root.bar ? root.bar.barForeground : Commons.Color.bar.text
  readonly property color ink: Pirate.pickColor(root.colorName, root.ownInk, Commons.Color)
  onInkChanged: { root.repaintAll = true; canvas.requestPaint() }

  // How far he's folded away: 0 = out, 1 = a skull.
  property real fold: root.folded ? 1 : 0
  Behavior on fold { NumberAnimation { duration: Style.duration(240); easing.type: Easing.OutCubic } }

  // The part of his world that shows, underneath the bar's widgets. Folding
  // away, all of it is squeezed into the skull.
  Item {
    id: scenery
    parent: root.under || root
    z: -1
    readonly property real span: Math.max(1, root.shownR - root.shownL)
    x: Math.round(root.shownL + (root.skullAt - root.skullWidth / 2 - root.shownL) * root.fold)
    width: Math.round(span + (root.skullWidth - span) * root.fold)
    height: parent ? parent.height : 0
    clip: true
    visible: root.hasView && root.fold < 1
    opacity: 1 - root.fold

    // The canvas keeps what it was painted last, so each paint only fills in
    // the runs that changed (see Player.paint): ink is drawn, paper is cleared
    // to the bar.
    Canvas {
      id: canvas
      readonly property real squeeze: root.fold > 0 ? scenery.width / scenery.span : 1
      readonly property real start: root.canvasL * root.unit
      readonly property int padded: root.whole(root.inSight)     // its rows, some empty ones at the top included
      x: root.fold > 0 ? (start - root.shownL) * squeeze : start - scenery.x
      // the sand lies along the bar's lower edge
      y: (root.vertical ? Math.round((parent.height + root.rows * root.unit) / 2) : parent.height) - padded * root.unit
      width: root.player ? root.player.V / root.density : 0
      height: padded / root.density
      antialiasing: false
      smooth: false             // (blown up, his pixels stay square)
      transform: Scale { xScale: canvas.squeeze * root.dots; yScale: root.dots }

      onCanvasSizeChanged: { root.repaintAll = true; requestPaint() }
      onAvailableChanged: { root.repaintAll = true; requestPaint() }

      // The ink: the bar's, fainter outside his own room.
      function ink(ctx) {
        var c = root.ink, dim = Qt.rgba(c.r, c.g, c.b, c.a * root.backdrop), V = root.player.V
        if (root.allFaint) return dim
        if (!root.beyond) return c
        var g = ctx.createLinearGradient(0, 0, V, 0), ramp = 40
        function stop(at, colour) { g.addColorStop(Math.max(0, Math.min(1, (at / root.unit - root.canvasL) / V)), colour) }
        stop(root.freeL - ramp, dim); stop(root.freeL, c); stop(root.freeR, c); stop(root.freeR + ramp, dim)
        return g
      }

      onPaint: {
        var ctx = getContext("2d"), p = root.player, fresh = root.repaintAll || !p
        if (fresh) ctx.clearRect(0, 0, width, height)
        if (!p) return
        root.repaintAll = false
        ctx.save()
        ctx.scale(1 / root.density, 1 / root.density)     // now one of his pixels is one dot
        ctx.fillStyle = canvas.ink(ctx)
        p.paint(ctx, canvas.padded - p.rows, fresh)
        ctx.restore()
      }
    }
  }
  onBeyondChanged: root.repaint()
  onAllFaintChanged: root.repaint()
  onFreeLChanged: root.repaint()
  onFreeRChanged: root.repaint()
  onBackdropChanged: root.repaint()
  onDensityChanged: root.repaint()
  onCloudsChanged: Qt.callLater(root.showNow)
  onSizeChanged: Qt.callLater(root.showNow)
  function repaint() { root.repaintAll = true; canvas.requestPaint() }

  // Where the pointer finds him: his world, as far as it lies in his room.
  Item {
    id: viewport
    x: root.vertical ? 0 : Math.round(root.lead + Math.max(0, root.viewL - root.freeL))
    // (not over the hidden indicators, while they're open over his world)
    width: root.vertical ? root.width : Math.max(0, Math.round(Math.min(root.reach, root.widest, root.width - root.tail - x)))
    height: parent.height
    visible: root.hasView && !root.folded

    // Click for his options, right-click for another scene (or what the
    // "rightClick" setting says); hover to see which scene is playing. (Holding and dragging moves him: the bar does that.)
    MouseArea {
      anchors.fill: parent
      hoverEnabled: true
      acceptedButtons: Qt.LeftButton | Qt.RightButton
      cursorShape: Qt.PointingHandCursor
      onClicked: function (mouse) {
        if (mouse.button === Qt.LeftButton) {
          if (root.bar) root.bar.hideTooltip(root)
          if (!root.optionsOpen) root.centreCard()
          root.optionsOpen = !root.optionsOpen
          return
        }
        if (root.rightClick === "next") root.skipScene()
        else if (root.rightClick === "fullscreen") { if (root.saver) root.saver.play() }
        else if (root.rightClick === "away") root.saveSetting("animation", false)
      }
      onEntered: if (root.bar && root.scene && !root.optionsOpen)
        root.bar.showTooltip(root, root.saving ? strings.t("tooltipSaver")
          : strings.t(root.rightClick === "next" ? "tooltip" : "tooltipPlain").arg(root.scene.name))
      onExited: if (root.bar) root.bar.hideTooltip(root)
    }
  }

  // What's left of him while he's put away. A click brings him back.
  Canvas {
    id: skull
    readonly property var art: Pirate.SPRITES.skullIcon
    readonly property int side: root.whole(17)                       // 17 by 17, and maybe some empty rows
    readonly property real shownSide: 17 * root.autoDots / root.density
    width: side / root.density
    height: width
    x: Math.round((root.width - shownSide) / 2)
    y: Math.round((root.height - shownSide) / 2)
    transform: Scale { xScale: root.autoDots; yScale: root.autoDots }
    smooth: false
    antialiasing: false
    // as faint as the hidden indicators beside it, until it's pointed at
    opacity: root.dragged ? 1 : !root.folded ? 0 : root.drawer && !root.tucking && !skullHover.hovered ? 0.45 : 1
    visible: opacity > 0
    Behavior on opacity { NumberAnimation { duration: Style.duration(180); easing.type: Easing.OutCubic } }
    onAvailableChanged: requestPaint()
    Connections { target: root; function onInkChanged() { skull.requestPaint() } }

    onPaint: {
      var ctx = getContext("2d")
      ctx.clearRect(0, 0, width, height)
      ctx.save()
      ctx.scale(1 / root.density, 1 / root.density)
      ctx.fillStyle = root.ink
      for (var y = 0; y < art.length; y++) for (var x = 0; x < art[y].length; x++)
        if (art[y][x] === "#") ctx.fillRect(x, y, 1, 1)
      ctx.restore()
    }
  }
  // The zone that opens the indicators reaches over the skull and would keep
  // the pointer from it, so while he's put away his slot goes in front.
  Binding {
    target: root.slot
    when: root.folded && !!root.slot
    property: "z"
    value: 1
  }
  Item {
    anchors.fill: parent
    visible: root.folded
    HoverHandler {
      id: skullHover
      onHoveredChanged: {
        if (!root.bar) return
        if (hovered && root.folded) root.bar.showTooltip(root, strings.t("tooltipSkull"))
        else root.bar.hideTooltip(root)
      }
    }
    MouseArea {
      anchors.fill: parent
      cursorShape: Qt.PointingHandCursor
      onClicked: root.saveSetting("animation", true)
    }
  }

  // ------------------------------------------------------------ full screen

  // Screensaver.qml, once the shell has loaded it. Only the bar knows when
  // the lock screen is up, so that's passed on: he stops playing under it.
  property var saver: null
  function findSaver() { if (!root.saver && root.bar && root.bar.shell) root.saver = root.bar.shell.serviceFor(root.moduleName) }
  Binding {
    target: root.saver
    when: !!root.saver
    property: "locked"
    value: !!root.bar && root.bar.sessionLocked
    restoreMode: Binding.RestoreNone
  }

  // ------------------------------------------------------------ options

  Commons.Translations { id: strings; directory: Qt.resolvedUrl("i18n") }

  property bool optionsOpen: false
  property string page: ""                  // which of the card's other pages is open
  onOptionsOpenChanged: if (!root.optionsOpen) { root.page = ""; root.held = 0 }
  onPageChanged: { root.held = 0; scroller.contentY = 0 }
  function close() { root.optionsOpen = false }

  // Use a setting from now on, without saving it yet.
  function trySetting(key, value) {
    var values = root.overrides.over === root.settings ? Object.assign({}, root.overrides.values) : {}
    values[key] = value
    root.overrides = { over: root.settings, values: values }
  }

  // Save settings into his shell.json entry, the way `omarchy bar set` does.
  function saveSettings(values) {
    var set = []
    for (var key in values) {
      root.trySetting(key, values[key])
      set.push("omarchy bar set " + root.moduleName + " " + key + " " + Util.shellQuote(JSON.stringify(values[key])) + " --json")
    }
    if (root.bar && set.length) root.bar.run(set.join(" && "))
  }
  function saveSetting(key, value) {
    var values = {}
    values[key] = value
    root.saveSettings(values)
  }

  // What the bars on the card change shows at once, but is only saved when
  // they've been let go and still for a moment, not at every step.
  property var unsaved: ({})
  property int held: 0                      // how many of the bars are being dragged
  function hold(on) { root.held = Math.max(0, root.held + (on ? 1 : -1)) }
  function saveSoon(key, value) {
    root.trySetting(key, value)
    root.unsaved[key] = value
    sliderSave.restart()
  }
  Timer {
    id: sliderSave
    interval: 300
    onTriggered: {
      if (root.held) { restart(); return }
      var values = root.unsaved
      root.unsaved = {}
      root.centreCard()
      root.saveSettings(values)
    }
  }

  // All of them as they were when he was new.
  function resetSettings() {
    var first = {
      size: 0, color: "", backdrop: 40, clouds: true, fullscreenSize: 100, speed: 100, stroll: 80, fps: 10, idle: 60, battery: true,
      rightClick: "next", scenes: [], width: 0, position: 50, faint: false, desktopSpacing: true, powerSaver: true, screensaver: false
    }
    for (var key in first) if (JSON.stringify(root.option(key, first[key])) === JSON.stringify(first[key])) delete first[key]
    root.saveSettings(first)
  }

  // The card opens centred on his spot, the one the position bar picks,
  // wherever he was clicked or has strolled to. When the spot is moved, the
  // card moves over once the bar is let go.
  Item { id: cardAnchor; parent: root.under || root; width: 1; height: parent ? parent.height : 0 }
  onWidthChanged: if (root.optionsOpen) markSoon.restart()   // the mark is placed within the widget
  Timer { id: markSoon; interval: 200; onTriggered: if (root.optionsOpen) root.centreCard() }
  property Item openPanelIndicatorItem: null   // what the bar puts its "menu open" mark at
  function centreCard() {
    if (root.vertical) return
    cardAnchor.x = Math.round(root.spotAt)
    root.openPanelIndicatorItem = null         // (set again, so that the bar looks where it is)
    root.openPanelIndicatorItem = cardAnchor
    if (root.optionsOpen) card.anchor.updateAnchor()
  }

  PopupCard {
    id: card
    anchorItem: root.vertical ? root : cardAnchor
    bar: root.bar
    owner: root
    open: root.optionsOpen
    contentWidth: card.fittedContentWidth(Style.space(300))
    // As tall as the first page, whichever is open: a card that changes size
    // while it's up may stop repainting. What doesn't fit, scrolls.
    contentHeight: card.fittedContentHeight(column.implicitHeight)

    Flickable {
      id: scroller
      anchors.fill: parent
      contentHeight: root.page ? more.height : column.implicitHeight
      interactive: contentHeight > height + 1
      boundsBehavior: Flickable.StopAtBounds
      clip: true
      WheelScroll { flickable: scroller }

      Loader {
        id: more
        width: parent.width
        active: root.page !== ""
        sourceComponent: MoreOptions { pet: root; words: strings; topic: root.page }
      }

      Column {
        id: column
        visible: root.page === ""
        width: parent.width
        spacing: Style.space(8)

        Text {
          textFormat: Text.PlainText
          text: strings.t("options.title")
          color: Commons.Color.popups.text
          font.family: Style.font.family
          font.pixelSize: Style.font.subtitle
          font.bold: true
        }

        Button {
          width: parent.width
          visible: !!root.saver
          bordered: true
          iconText: "󰊓"
          text: strings.t("options.fullscreen")
          foreground: Commons.Color.popups.text
          onClicked: { root.close(); root.saver.play() }
        }

        Button {
          width: parent.width
          bordered: true
          iconText: "󰚌"
          text: strings.t("options.putAway")
          foreground: Commons.Color.popups.text
          onClicked: root.saveSetting("animation", false)   // (closes the card too, see onFoldedChanged)
        }

        Toggle {
          width: parent.width
          label: strings.t("options.screensaver")
          description: strings.t("options.screensaverAbout")
          foreground: Commons.Color.popups.text
          checked: root.isScreensaver
          onClicked: root.saveSetting("screensaver", !root.isScreensaver)
        }

        Toggle {
          width: parent.width
          visible: !root.vertical
          label: strings.t("options.spacing")
          description: strings.t("options.spacingAbout")
          foreground: Commons.Color.popups.text
          checked: root.desktopSpacing
          onClicked: root.saveSetting("desktopSpacing", !root.desktopSpacing)
        }

        Toggle {
          width: parent.width
          label: strings.t("options.saver")
          description: strings.t("options.saverAbout")
          foreground: Commons.Color.popups.text
          checked: root.restOnSaver
          onClicked: root.saveSetting("powerSaver", !root.restOnSaver)
        }

        Toggle {
          width: parent.width
          label: strings.t("options.faint")
          description: strings.t("options.faintAbout")
          foreground: Commons.Color.popups.text
          checked: root.allFaint
          onClicked: root.saveSetting("faint", !root.allFaint)
        }

        // How much of his world shows: from a strip around him, by way of all
        // of his room (saved as 0, so it goes on growing and shrinking with
        // it), to the whole bar.
        SliderRow {
          id: widthRow
          visible: !root.vertical
          bar: root.bar
          onDraggingChanged: root.hold(dragging)
          label: strings.t("options.width")
          shown: root.beyond && root.reach >= root.barWidth - 1 ? strings.t("width.whole")
            : root.reach === root.widest ? strings.t("width.fill")
            : strings.t("width.pixels").arg(Commons.I18n.formatNumber(Math.round(root.reach)))
          minimum: Math.round(root.minScene * root.unit)
          maximum: Math.max(minimum + 1, Math.round(root.barWidth))
          step: 60
          value: Math.max(minimum, Math.min(maximum, root.reach))
          onPicked: function (v) {
            root.saveSoon("width", v >= maximum - 40 ? 10000 : Math.abs(v - root.widest) < 25 ? 0 : Math.round(v))
          }
        }

        SliderRow {
          id: positionRow
          visible: !root.vertical
          bar: root.bar
          onDraggingChanged: root.hold(dragging)
          label: strings.t("options.position")
          shown: Commons.I18n.formatNumber(Math.round(root.position * 100)) + "%"
          minimum: 0
          maximum: 100
          step: 5
          value: root.position * 100
          onPicked: function (v) { root.saveSoon("position", Math.round(v)) }
        }

        Row {
          id: pages
          width: parent.width
          spacing: Style.space(6)
          Repeater {
            model: ["look", "habits", "scenes"]
            delegate: Button {
              required property string modelData
              width: (pages.width - 2 * pages.spacing) / 3
              bordered: true
              text: strings.t("page." + modelData)
              foreground: Commons.Color.popups.text
              onClicked: root.page = modelData
            }
          }
        }
      }
    }
  }
}
