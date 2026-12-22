pragma ComponentBehavior: Bound

import QtQuick
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "pirate-bundle.js" as Pirate

// The other pages of his options card: how he looks, his habits, and which
// scenes he plays. The widget only makes one while it's open, so they cost
// nothing the rest of the time.
Column {
  id: page

  required property var pet          // the widget (BarWidget.qml), which has the settings
  required property var words        // its translations
  required property string topic     // "look", "habits" or "scenes"
  readonly property color ink: Commons.Color.popups.text

  spacing: Style.space(8)

  function percent(v) { return Commons.I18n.formatNumber(Math.round(v)) + "%" }

  Button {
    bordered: true
    iconText: Commons.I18n.rightToLeft ? "󰅂" : "󰅁"
    text: page.words.t("page." + page.topic)
    foreground: page.ink
    onClicked: page.pet.page = ""
  }

  component Heading: Text {
    textFormat: Text.PlainText
    color: page.ink
    font.family: Style.font.family
    font.pixelSize: Style.font.body
  }

  // ------------------------------------------------------------ how he looks

  Column {
    visible: page.topic === "look"
    width: parent.width
    spacing: page.spacing

    // Only on a bar with room for a bigger him: his pixels are whole dots of
    // the screen, so the next size up is twice as tall.
    SliderRow {
      visible: page.pet.maxDots > 1
      bar: page.pet.bar
      label: page.words.t("options.size")
      shown: page.pet.size ? page.words.t("size.dots").arg(Commons.I18n.formatNumber(page.pet.dots)) : page.words.t("size.auto")
      minimum: 0
      maximum: page.pet.maxDots
      step: 1
      value: page.pet.size
      onPicked: function (v) { page.pet.saveSoon("size", Math.round(v)) }
      onDraggingChanged: page.pet.hold(dragging)
    }

    Heading { text: page.words.t("options.color") }
    Flow {
      width: parent.width
      spacing: Style.space(2)
      Repeater {
        // the bar's own, the theme's, and a few that are always the same
        model: ["", "accent", "urgent", "warning", "#f2955b", "#7fb069", "#4fb3bf", "#8aa9f9", "#d08bd6"]
        delegate: Rectangle {
          id: swatch
          required property string modelData
          readonly property bool picked: page.pet.colorName === modelData
          width: Style.space(27)
          height: width
          radius: width / 2
          color: "transparent"
          border.width: picked ? Math.max(1, Style.space(2)) : 0      // a ring round the one in use
          border.color: page.ink
          Rectangle {
            anchors.fill: parent
            anchors.margins: Style.space(4)
            radius: width / 2
            color: Pirate.pickColor(swatch.modelData, page.pet.ownInk, Commons.Color)
          }
          MouseArea {
            anchors.fill: parent
            cursorShape: Qt.PointingHandCursor
            onClicked: page.pet.saveSetting("color", swatch.modelData)
          }
        }
      }
    }

    SliderRow {
      visible: !page.pet.vertical
      bar: page.pet.bar
      label: page.words.t("options.backdrop")
      shown: page.percent(page.pet.backdrop * 100)
      minimum: 10
      maximum: 100
      step: 10
      value: page.pet.backdrop * 100
      onPicked: function (v) { page.pet.saveSoon("backdrop", Math.round(v)) }
      onDraggingChanged: page.pet.hold(dragging)
    }

    SliderRow {
      bar: page.pet.bar
      label: page.words.t("options.fullscreenSize")
      shown: page.percent(page.pet.fullscreenSize)
      minimum: 50
      maximum: 200
      step: 25
      value: page.pet.fullscreenSize
      onPicked: function (v) { page.pet.saveSoon("fullscreenSize", Math.round(v / 5) * 5) }
      onDraggingChanged: page.pet.hold(dragging)
    }

    Toggle {
      width: parent.width
      label: page.words.t("options.clouds")
      description: page.words.t("options.cloudsAbout")
      foreground: page.ink
      checked: page.pet.clouds
      onClicked: page.pet.saveSetting("clouds", !page.pet.clouds)
    }

    Heading {
      width: parent.width
      wrapMode: Text.WordWrap
      font.pixelSize: Style.font.caption
      opacity: 0.7
      text: page.words.t("options.drawAbout")
    }
  }

  // ------------------------------------------------------------ his habits

  Column {
    visible: page.topic === "habits"
    width: parent.width
    spacing: page.spacing

    SliderRow {
      bar: page.pet.bar
      label: page.words.t("options.speed")
      shown: page.percent(page.pet.speed * 100)
      minimum: 25
      maximum: 200
      step: 25
      value: page.pet.speed * 100
      onPicked: function (v) { page.pet.saveSoon("speed", Math.round(v / 5) * 5) }
      onDraggingChanged: page.pet.hold(dragging)
    }

    SliderRow {
      visible: !page.pet.vertical
      bar: page.pet.bar
      label: page.words.t("options.stroll")
      shown: page.words.t("width.pixels").arg(Commons.I18n.formatNumber(page.pet.stroll))
      minimum: 0
      maximum: 150
      step: 10
      value: page.pet.stroll
      onPicked: function (v) { page.pet.saveSoon("stroll", Math.round(v)) }
      onDraggingChanged: page.pet.hold(dragging)
    }

    SliderRow {
      bar: page.pet.bar
      label: page.words.t("options.fps")
      shown: Commons.I18n.formatNumber(page.pet.fps)
      minimum: 4
      maximum: 30
      step: 1
      value: page.pet.fps
      onPicked: function (v) { page.pet.saveSoon("fps", Math.round(v)) }
      onDraggingChanged: page.pet.hold(dragging)
    }

    SliderRow {
      bar: page.pet.bar
      label: page.words.t("options.idle")
      shown: page.pet.idleAfter ? page.words.t("idle.seconds").arg(Commons.I18n.formatNumber(page.pet.idleAfter)) : page.words.t("idle.never")
      minimum: 0
      maximum: 600
      step: 30
      value: Math.min(600, page.pet.idleAfter)
      onPicked: function (v) { page.pet.saveSoon("idle", Math.round(v / 10) * 10) }
      onDraggingChanged: page.pet.hold(dragging)
    }

    Toggle {
      width: parent.width
      label: page.words.t("options.battery")
      description: page.words.t("options.batteryAbout")
      foreground: page.ink
      checked: page.pet.batterySaver
      onClicked: page.pet.saveSetting("battery", !page.pet.batterySaver)
    }

    Heading { text: page.words.t("options.rightClick") }
    Flow {
      width: parent.width
      spacing: Style.space(6)
      Repeater {
        model: ["next", "fullscreen", "away", "nothing"]
        delegate: Button {
          required property string modelData
          bordered: true
          text: page.words.t("rightClick." + modelData)
          foreground: page.ink
          selected: page.pet.rightClick === modelData
          onClicked: page.pet.saveSetting("rightClick", modelData)
        }
      }
    }

    Button {
      width: parent.width
      bordered: true
      text: page.words.t("options.reset")
      foreground: page.ink
      onClicked: page.pet.resetSettings()
    }
  }

  // ------------------------------------------------------------ his scenes

  Flow {
    id: sceneList
    visible: page.topic === "scenes"
    width: parent.width
    spacing: Style.space(6)

    // Those lit up are played. With all of them on an empty list is saved, so
    // that scenes a later version brings are played too.
    readonly property var on: page.pet.allowedScenes().map(function (s) { return s.id })
    function flip(id) {
      var all = Pirate.SCENES.map(function (s) { return s.id })
      var on = all.filter(function (s) { return (sceneList.on.indexOf(s) >= 0) !== (s === id) })
      if (on.length) page.pet.saveSetting("scenes", on.length === all.length ? [] : on)   // (the last one stays on)
    }

    Repeater {
      model: page.topic === "scenes" ? Pirate.SCENES : []
      delegate: Button {
        required property var modelData
        bordered: true
        text: modelData.name
        tooltipText: modelData.about
        foreground: page.ink
        selected: sceneList.on.indexOf(modelData.id) >= 0
        onClicked: sceneList.flip(modelData.id)
      }
    }
    Button {
      bordered: true
      iconText: "󰒭"
      text: page.words.t("scenes.next")
      foreground: page.ink
      onClicked: page.pet.skipScene()
    }
    Button {
      bordered: true
      text: page.words.t("scenes.all")
      foreground: page.ink
      onClicked: page.pet.saveSetting("scenes", [])
    }
  }
}
