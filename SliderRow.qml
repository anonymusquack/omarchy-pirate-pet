import QtQuick
import qs.Commons
import qs.Commons as Commons

// A labelled bar to drag, for his options card.
Column {
  id: row
  property QtObject bar: null
  property string label: ""
  property string shown: ""       // the value, in words
  property alias minimum: slider.minimum
  property alias maximum: slider.maximum
  property alias step: slider.step
  property alias value: slider.value
  readonly property alias dragging: slider.dragging
  signal picked(real v)
  width: parent ? parent.width : 0

  Item {
    width: parent.width
    height: rowLabel.implicitHeight
    Text {
      id: rowLabel
      anchors.left: parent.left
      textFormat: Text.PlainText
      text: row.label
      color: Commons.Color.popups.text
      font.family: Style.font.family
      font.pixelSize: Style.font.body
    }
    Text {
      anchors.right: parent.right
      textFormat: Text.PlainText
      text: row.shown
      color: Commons.Color.popups.text
      font.family: Style.font.family
      font.pixelSize: Style.font.body
    }
  }
  SwipeSlider {
    id: slider
    width: parent.width
    bar: row.bar
    integer: true
    onMoved: function (v) { row.picked(v) }
  }
}
