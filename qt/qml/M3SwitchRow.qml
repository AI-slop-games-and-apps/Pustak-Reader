import QtQuick
import QtQuick.Layouts

Item {
    id: switchRow
    required property var theme
    property string label: ""
    property string description: ""
    property bool checked: false
    property bool showDivider: true

    signal toggled(bool nextValue)

    implicitHeight: Math.max(60, contentRow.implicitHeight + 22)
    Layout.fillWidth: true

    MouseArea {
        anchors.fill: parent
        cursorShape: Qt.PointingHandCursor
        onClicked: switchRow.toggled(!switchRow.checked)
    }

    RowLayout {
        id: contentRow
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.verticalCenter: parent.verticalCenter
        spacing: 14

        ColumnLayout {
            Layout.fillWidth: true
            spacing: 2

            Text {
                text: switchRow.label
                color: switchRow.theme.textPrimary
                font.pixelSize: 14
                font.weight: Font.DemiBold
                wrapMode: Text.WordWrap
                Layout.fillWidth: true
            }

            Text {
                text: switchRow.description
                visible: text.length > 0
                color: switchRow.theme.textSecondary
                font.pixelSize: 12
                lineHeight: 1.3
                wrapMode: Text.WordWrap
                Layout.fillWidth: true
            }
        }

        // Authentic Material Design 3 Switch (52x32)
        Rectangle {
            id: track
            Layout.alignment: Qt.AlignVCenter
            implicitWidth: 52
            implicitHeight: 32
            radius: 16
            color: switchRow.checked ? switchRow.theme.primary : switchRow.theme.surfaceHighest
            border.width: 2
            border.color: switchRow.checked ? switchRow.theme.primary : switchRow.theme.outline

            Behavior on color { ColorAnimation { duration: 150 } }
            Behavior on border.color { ColorAnimation { duration: 150 } }

            Rectangle {
                id: thumb
                width: switchRow.checked ? 24 : 16
                height: width
                radius: width / 2
                anchors.verticalCenter: parent.verticalCenter
                x: switchRow.checked ? (track.width - width - 4) : 8
                color: switchRow.checked ? switchRow.theme.textOnPrimary : switchRow.theme.outline

                Behavior on x { NumberAnimation { duration: 150; easing.type: Easing.OutCubic } }
                Behavior on width { NumberAnimation { duration: 150; easing.type: Easing.OutCubic } }
                Behavior on color { ColorAnimation { duration: 150 } }
            }
        }
    }

    Rectangle {
        visible: switchRow.showDivider
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.bottom: parent.bottom
        height: 1
        color: switchRow.theme.outlineVariant
        opacity: 0.5
    }
}
