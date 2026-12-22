import QtQuick
import qs.Ui

// Omarchy's slider, with calmer scrolling. The original moves a whole step
// for every scroll event, and a touchpad sends dozens of those a swipe. This
// one goes by how far the fingers travelled, and lets go (released) once they
// stop. A notch of a mouse wheel is still one step.
PanelSlider {
  id: slider

  // How much of the whole bar each pixel swiped is worth: lower is slower.
  property real swipeSpeed: 0.005
  property real wanted: 0         // where the swipe has got to, unrounded

  MouseArea {
    anchors.fill: parent
    acceptedButtons: Qt.NoButton  // clicks and drags go to the slider below
    onWheel: function (wheel) {
      var by = wheel.pixelDelta.y !== 0 ? wheel.pixelDelta.y * slider.swipeSpeed * slider.range
        : wheel.angleDelta.y / 120 * slider.step
      if (by === 0) return
      if (!scrollEnd.running) slider.wanted = slider.liveValue
      scrollEnd.restart()
      slider.dragging = true      // hold still for updates from outside
      slider.wanted = Math.max(slider.minimum, Math.min(slider.maximum, slider.wanted + by))
      var quantum = slider.integer ? 1 : 0.01
      var next = Math.round(slider.wanted / quantum) * quantum
      if (Math.abs(next - slider.liveValue) < quantum / 2) return
      slider.liveValue = next
      slider.moved(next)
    }
  }

  Timer {
    id: scrollEnd
    interval: 250
    onTriggered: {
      slider.dragging = false
      slider.released(slider.liveValue)
      slider.liveValue = slider.value
    }
  }
}
