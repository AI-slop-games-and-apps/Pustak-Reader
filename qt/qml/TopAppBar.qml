import QtQuick
import QtQuick.Layouts

Rectangle {
    id: topBar
    required property var theme
    property string activeSection: "library"
    property int noteCount: 0

    signal selectSection(string section)
    signal toggleDarkMode()
    signal openSettings()

    readonly property bool isCompact: topBar.width < 640
    readonly property int actionBtnSize: isCompact ? 34 : 42

    implicitHeight: isCompact ? 56 : 64
    color: theme.surface

    RowLayout {
        anchors.fill: parent
        anchors.leftMargin: topBar.isCompact ? 12 : 24
        anchors.rightMargin: topBar.isCompact ? 12 : 20
        spacing: topBar.isCompact ? 4 : 8

        // Zone 1: Brand wordmark
        Item {
            implicitWidth: brandText.implicitWidth
            implicitHeight: 40
            Layout.alignment: Qt.AlignVCenter

            Text {
                id: brandText
                anchors.verticalCenter: parent.verticalCenter
                anchors.left: parent.left
                text: qsTr("Pustak Reader")
                color: topBar.theme.textPrimary
                font.pixelSize: topBar.isCompact ? 15 : 20
                font.weight: Font.Bold
            }

            MouseArea {
                anchors.fill: parent
                cursorShape: Qt.PointingHandCursor
                onClicked: topBar.selectSection("library")
            }
        }

        Item {
            Layout.fillWidth: true
            Layout.minimumWidth: 2
        }

        // Zone 2: Clean single-line text navigation (Library & Notes)
        Row {
            spacing: topBar.isCompact ? 12 : 28
            Layout.alignment: Qt.AlignVCenter
            height: topBar.height

            Repeater {
                model: [
                    { id: "library", label: qsTr("Library") },
                    { id: "notes", label: topBar.noteCount > 0 ? qsTr("Notes (%1)").arg(topBar.noteCount) : qsTr("Notes") }
                ]

                delegate: Item {
                    required property var modelData
                    readonly property bool isActive: topBar.activeSection === modelData.id
                    width: tabLabel.implicitWidth + 2
                    height: topBar.height

                    Text {
                        id: tabLabel
                        anchors.centerIn: parent
                        text: modelData.label
                        color: isActive ? topBar.theme.primary : topBar.theme.textSecondary
                        font.pixelSize: topBar.isCompact ? 13 : 14
                        font.weight: isActive ? Font.DemiBold : Font.Medium
                    }

                    Rectangle {
                        visible: isActive
                        anchors.bottom: parent.bottom
                        anchors.left: parent.left
                        anchors.right: parent.right
                        height: 2.5
                        radius: 2
                        color: topBar.theme.primary
                    }

                    MouseArea {
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        onClicked: topBar.selectSection(modelData.id)
                    }
                }
            }
        }

        Item {
            Layout.fillWidth: true
            Layout.minimumWidth: 2
        }

        // Zone 3: Quick Light/Dark Toggle + Settings icon buttons
        Row {
            spacing: topBar.isCompact ? 2 : 4
            Layout.alignment: Qt.AlignVCenter

            Rectangle {
                width: topBar.actionBtnSize
                height: topBar.actionBtnSize
                implicitWidth: topBar.actionBtnSize
                implicitHeight: topBar.actionBtnSize
                radius: width / 2
                color: themeToggleArea.pressed
                    ? topBar.theme.surfaceHighest
                    : (themeToggleArea.containsMouse ? topBar.theme.surfaceHigh : "transparent")

                M3Icon {
                    anchors.centerIn: parent
                    name: topBar.theme.darkMode ? "sun" : "moon"
                    iconColor: topBar.theme.textSecondary
                    width: topBar.isCompact ? 19 : 20
                    height: topBar.isCompact ? 19 : 20
                }

                MouseArea {
                    id: themeToggleArea
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onClicked: topBar.toggleDarkMode()
                }
            }

            Rectangle {
                width: topBar.actionBtnSize
                height: topBar.actionBtnSize
                implicitWidth: topBar.actionBtnSize
                implicitHeight: topBar.actionBtnSize
                radius: width / 2
                color: settingsArea.pressed
                    ? topBar.theme.surfaceHighest
                    : (settingsArea.containsMouse ? topBar.theme.surfaceHigh : "transparent")

                M3Icon {
                    anchors.centerIn: parent
                    name: "settings"
                    iconColor: topBar.theme.textSecondary
                    width: topBar.isCompact ? 19 : 20
                    height: topBar.isCompact ? 19 : 20
                }

                MouseArea {
                    id: settingsArea
                    anchors.fill: parent
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    onClicked: topBar.openSettings()
                }
            }
        }
    }

    Rectangle {
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.bottom: parent.bottom
        height: 1
        color: topBar.theme.outlineVariant
        opacity: 0.6
    }
}
