pragma ComponentBehavior: Bound

import QtQuick
import Quickshell
import Quickshell.Hyprland
import Quickshell.Io
import Quickshell.Services.UPower
import Quickshell.Wayland
import qs.Commons
import qs.Commons as Commons
import "pirate-bundle.js" as Pirate

// The pirate, full screen: played on request (from his options card, or
// `omarchy-shell gaspe.pirate-pet play`), and, when the "screensaver" setting
// is on, whenever Omarchy's own screen saver would have started, by itself or
// from Omarchy's menu.
//
// This is the plugin's "service": the shell loads it once, however many
// monitors (and so bars, and BarWidgets) there are. Each monitor gets its own
// window, with its own story. While nothing is showing there are no windows
// and no timers, just one idle notification asked of the compositor.
Item {
  id: root

  property var shell: null       // handed to us by the shell, along with our settings
  property bool locked: false    // the widget tells us when the lock screen comes up

  // "" = not showing, "manual" = asked for, "idle" = as the screen saver.
  // Both close on a key or a click; "idle" on moving the pointer too.
  property string mode: ""
  readonly property bool playing: root.mode !== ""

  function play() { if (!root.locked) root.mode = "manual" }
  function stop() { root.mode = "" }
  onLockedChanged: if (root.locked) root.stop()

  // ------------------------------------------------------------ settings

  // The widget's entry in shell.json, wherever on the bar it sits.
  readonly property var settings: {
    var layout = root.shell && root.shell.barConfig ? root.shell.barConfig.layout || {} : {}
    for (var section in layout) {
      var list = Array.isArray(layout[section]) ? layout[section] : []
      for (var i = 0; i < list.length; i++) if (list[i] && list[i].id === "gaspe.pirate-pet") return list[i]
    }
    return {}
  }
  function isOn(name, fallback) { return String(name in root.settings ? root.settings[name] : fallback) === "true" }

  readonly property bool armed: root.isOn("screensaver", false)
  readonly property int fps: Math.max(4, Math.min(30, Number(root.settings.fps) || 10))
  function number(name, fallback, low, high) {
    var v = Number(name in root.settings ? root.settings[name] : fallback)
    return isFinite(v) ? Math.max(low, Math.min(high, v)) : fallback
  }
  readonly property real rate: root.fps / (root.number("speed", 100, 25, 200) / 100)   // frames to a second of a scene
  readonly property real enlarged: root.number("fullscreenSize", 100, 50, 200) / 100
  readonly property color ink: Pirate.pickColor(String(root.settings.color || ""), Commons.Color.foreground, Commons.Color)
  readonly property int framesPerTick: root.isOn("battery", true) && UPower.onBattery ? 2 : 1
  // On the battery saver power profile the screen saver stays off, as he does
  // on the bar. Asked for by hand, he still plays.
  readonly property bool saving: root.isOn("powerSaver", true) && PowerProfiles.profile === PowerProfile.PowerSaver
  onSavingChanged: if (root.saving && root.mode === "idle") root.stop()

  // Sprites of the user's own (the demo page saves this file). The widget on
  // the bar uses the same sprites, so this is done once for both.
  Commons.WatchedFile {
    id: drawings
    path: Quickshell.env("HOME") + "/.config/omarchy/pirate-pet-sprites.json"
  }
  readonly property string drawn: drawings.text
  onDrawnChanged: root.useDrawings()
  Component.onCompleted: root.useDrawings()
  function useDrawings() {
    var wrong = Pirate.customArt(root.drawn)
    if (wrong) console.warn("gaspe.pirate-pet: pirate-pet-sprites.json: " + wrong)
  }

  // ------------------------------------------------------------ being the screen saver

  // Omarchy decides when a screen saver is due: after `idle.screensaver`
  // seconds (shell.json, 150 unless changed, 0 = never), and not while Stay
  // Awake is on or an app such as a video player holds the screen awake. So
  // we wait as long as it does, then ask it whether it really is time.
  // Omarchy goes on locking the screen by itself at `idle.lock`.
  readonly property int idleSeconds: {
    var s = 150
    try { s = Number(JSON.parse(shellJson.text()).idle.screensaver) } catch (e) {}
    return isFinite(s) ? Math.max(0, s) : 150
  }
  FileView {
    id: shellJson
    path: Quickshell.env("HOME") + "/.config/omarchy/shell.json"
    watchChanges: true
    printErrors: false
    onFileChanged: reload()
  }

  IdleMonitor {
    id: idle
    enabled: root.armed && !root.saving && root.idleSeconds > 0 && !rearm.running
    timeout: Math.max(1, root.idleSeconds)
    respectInhibitors: true
    onIsIdleChanged: {
      if (isIdle) { if (!root.playing && !root.locked) ask.running = true }
      else if (root.mode === "idle" && !grace.running) root.stop()
    }
  }
  // A new timeout only counts once the monitor has been off and on again.
  onIdleSecondsChanged: rearm.restart()
  Timer { id: rearm; interval: 150 }

  // Our own window opening can look like activity, so for the first seconds
  // only a key, a click or the pointer moving on it closes it (see Stage).
  Timer {
    id: grace
    interval: 3000
    onTriggered: if (root.mode === "idle" && !idle.isIdle) root.stop()
  }

  // Omarchy has a switch for its own screen saver, a flag file. Ours being on
  // turns that one off, or both would start. The second file remembers that
  // it was us, so turning ours off only gives back what we took.
  readonly property string flags:
    'state="$HOME/.local/state/omarchy"; off="$state/toggles/screensaver-off"; ours="$state/gaspe.pirate-pet.screensaver"; '
  readonly property string takeOver:
    root.flags + 'if [[ ! -f $off ]]; then mkdir -p "$state/toggles" && touch "$ours" "$off"; fi; '
  readonly property string giveBack:
    root.flags + 'if [[ -f $ours ]]; then rm -f "$off" "$ours"; fi; '

  Process {
    id: ask
    // The switch again, in case Omarchy's was turned back on since. The
    // moment's wait lets Omarchy, which is told of the idle time when we are,
    // act on it first.
    command: ["bash", "-c", root.takeOver + 'sleep 0.3; omarchy-shell idle status']
    stdout: StdioCollector {
      onStreamFinished: {
        var s = {}
        try { s = JSON.parse(text) } catch (e) {}
        if (s.enabled && s.screensaverStarted && idle.isIdle && !root.playing && !root.locked) root.playIdle()
      }
    }
  }
  function playIdle() { grace.restart(); root.mode = "idle" }

  // Omarchy's menu (System > Screensaver) starts Omarchy's screen saver
  // whatever that switch says, and so might a key binding. So we also watch
  // for its window opening, play over it, and then close it underneath.
  Connections {
    target: Hyprland
    enabled: root.armed
    function onRawEvent(event) {
      if (event.name !== "openlayer" || event.data !== "org.omarchy.screensaver" || root.locked) return
      if (!root.playing) { if (idle.isIdle) root.playIdle(); else root.play() }
      Quickshell.execDetached(["bash", "-c", 'sleep 0.4; pkill -f "[/]usr/lib/omarchy-screensaver/omarchy-screensaver"'])
    }
  }

  // Only once shell.json has reached us: until then "off" just means "don't know yet".
  readonly property bool settled: "id" in root.settings
  function syncSwitch() {
    if (root.settled) Quickshell.execDetached(["bash", "-c", root.armed ? root.takeOver : root.giveBack])
  }
  onArmedChanged: root.syncSwitch()
  onSettledChanged: root.syncSwitch()

  // ------------------------------------------------------------ the windows

  Commons.Translations { id: strings; directory: Qt.resolvedUrl("i18n") }

  Variants {
    model: root.playing ? Quickshell.screens : []

    PanelWindow {
      id: window
      required property var modelData
      screen: modelData
      anchors { top: true; bottom: true; left: true; right: true }
      exclusionMode: ExclusionMode.Ignore      // over the bar too
      color: Commons.Color.background
      WlrLayershell.namespace: "gaspe-pirate-pet"
      WlrLayershell.layer: WlrLayer.Overlay
      WlrLayershell.keyboardFocus: WlrKeyboardFocus.Exclusive

      Stage { anchors.fill: parent; density: window.devicePixelRatio }
    }
  }

  component Stage: Item {
    id: stage
    focus: true
    Keys.onPressed: function (event) { event.accepted = true; root.stop() }

    // Screen pixels to one of his. About 240 of his fit across a wide
    // screen; the strip he lives in is 39 rows of the picture, with sky
    // above and ground or sea below it (see src/world.js). Counted in the
    // screen's real pixels, so his come out all the same size on a monitor
    // scaled by 1.5 too.
    property real density: 1            // real pixels to one of Qt's (Screen's own figure is wrong for 1.5)
    readonly property real zoom: Math.max(2, Math.round(width * density / 240 * root.enlarged)) / density
    readonly property int cols: Math.ceil(width / zoom)
    readonly property int rows: Math.min(511, Math.ceil(height / zoom))
    readonly property int sky: Math.max(0, Math.round((rows - 39) * 0.58))

    property var story: new Pirate.Story()
    property var player: null
    property var scene: null
    property int frameNo: 0
    property bool repaintAll: true

    function nextScene() {
      var ids = Array.isArray(root.settings.scenes) ? root.settings.scenes : []
      var list = Pirate.SCENES.filter(function (s) { return !ids.length || ids.indexOf(s.id) >= 0 })
      stage.scene = stage.story.next(list.length ? list : Pirate.SCENES)
      stage.frameNo = 0
      var now = new Date()
      stage.player.screen.hour = now.getHours() + now.getMinutes() / 60   // sun or moon, and how high
    }

    // Take the next frame. `skip`: it won't be shown (see Pirate.Player).
    function step(skip) {
      if (!stage.player || stage.player.W !== stage.cols || stage.player.rows !== stage.rows) {
        stage.player = new Pirate.Player(stage.cols, 39, root.rate, { sky: stage.sky, deep: stage.rows - 39 - stage.sky })
        stage.player.screen.clouds = root.isOn("clouds", true)
        stage.repaintAll = true
        stage.scene = null
      }
      if (!stage.scene || stage.frameNo >= stage.player.frames(stage.scene)) nextScene()
      try {
        if (stage.player.step(stage.scene, stage.frameNo++, skip)) canvas.requestPaint()
      } catch (e) {
        console.warn("gaspe.pirate-pet: scene " + stage.scene.id + " failed full screen: " + e)
        stage.scene = null
      }
    }

    Timer {
      interval: 1000 * root.framesPerTick / root.fps
      repeat: true
      triggeredOnStart: true
      running: stage.rows > 39 && stage.width > 1
      onTriggered: {
        for (var i = 1; i <= root.framesPerTick; i++) stage.step(i < root.framesPerTick)
      }
    }

    // Painted small, one canvas unit to each of his pixels, and blown up by
    // the graphics card; "smooth: false" keeps the pixels square. On a
    // monitor scaled by 1.5 a canvas unit is one and a half real pixels, which
    // can't be painted evenly, so there each of his takes two (three real).
    Canvas {
      id: canvas
      readonly property int unit: {
        for (var u = 1; u <= 6; u++) if (Math.abs(u * stage.density - Math.round(u * stage.density)) < 0.01) return u
        return 1
      }
      width: stage.cols * unit
      height: stage.rows * unit
      scale: stage.zoom / unit
      transformOrigin: Item.TopLeft
      smooth: false
      antialiasing: false
      readonly property color ink: root.ink
      onInkChanged: { stage.repaintAll = true; requestPaint() }
      onAvailableChanged: { stage.repaintAll = true; requestPaint() }
      onCanvasSizeChanged: { stage.repaintAll = true; requestPaint() }

      onPaint: {
        if (!stage.player) return
        var ctx = getContext("2d"), fresh = stage.repaintAll
        stage.repaintAll = false
        if (fresh) ctx.clearRect(0, 0, width, height)
        ctx.fillStyle = canvas.ink
        ctx.save()
        ctx.scale(canvas.unit, canvas.unit)
        stage.player.paint(ctx, 0, fresh)
        ctx.restore()
      }
    }

    MouseArea {
      anchors.fill: parent
      hoverEnabled: true
      acceptedButtons: Qt.AllButtons
      cursorShape: Qt.BlankCursor
      property var from: null      // where the pointer was when we opened
      onClicked: root.stop()
      onWheel: root.stop()
      onPositionChanged: function (mouse) {
        if (!from) from = Qt.point(mouse.x, mouse.y)
        // a nudged table isn't somebody coming back
        else if (root.mode === "idle" && Math.abs(mouse.x - from.x) + Math.abs(mouse.y - from.y) > 12) root.stop()
      }
    }

    // How to get out, for the first few seconds when he was asked for.
    Rectangle {
      id: hint
      property bool shown: root.mode === "manual"
      anchors.horizontalCenter: parent.horizontalCenter
      anchors.bottom: parent.bottom
      anchors.bottomMargin: Style.space(40)
      width: hintText.implicitWidth + Style.space(32)
      height: hintText.implicitHeight + Style.space(16)
      radius: Style.cornerRadius
      color: Commons.Color.background
      border.width: 1
      border.color: Commons.Color.foreground
      opacity: shown ? 1 : 0
      visible: opacity > 0
      Behavior on opacity { NumberAnimation { duration: Style.duration(180); easing.type: Easing.OutCubic } }
      Timer { interval: 3500; running: hint.shown; onTriggered: hint.shown = false }

      Text {
        id: hintText
        anchors.centerIn: parent
        textFormat: Text.PlainText
        text: strings.t("fullscreen.hint")
        color: Commons.Color.foreground
        font.family: Style.font.family
        font.pixelSize: Style.font.body
      }
    }
  }

  // ------------------------------------------------------------ commands

  // omarchy-shell gaspe.pirate-pet play | stop | status
  ShellIpc {
    target: "gaspe.pirate-pet"
    function play(): string { root.play(); return root.mode }
    function stop(): string { root.stop(); return "stopped" }
    function status(): string {
      return JSON.stringify({ mode: root.mode, screensaver: root.armed, after: root.idleSeconds, idle: idle.isIdle, resting: root.saving })
    }
  }
}
