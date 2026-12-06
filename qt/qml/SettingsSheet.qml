import QtQuick
import QtQuick.Controls
import QtQuick.Controls.Material
import QtQuick.Layouts

Dialog {
    id: settingsDialog
    property var settings

    title: qsTr("Reader Settings")
    modal: true
    anchors.centerIn: parent
    width: Math.min(parent.width - 24, 520)
    height: Math.min(parent.height - 48, 560)
    standardButtons: Dialog.Close

    ColumnLayout {
        anchors.fill: parent
        spacing: 12

        TabBar {
            id: sectionBar
            Layout.fillWidth: true
            TabButton { text: qsTr("Appearance") }
            TabButton { text: qsTr("Layout") }
            TabButton { text: qsTr("About") }
        }

        StackLayout {
            Layout.fillWidth: true
            Layout.fillHeight: true
            currentIndex: sectionBar.currentIndex

            // Appearance
            ColumnLayout {
                spacing: 8
                Switch {
                    text: qsTr("Dark mode for night reading")
                    checked: settings.darkMode
                    onToggled: {
                        settings.darkMode = checked
                        settings.paperColor = checked ? "#191E23" : "#FCFAF6"
                    }
                }
                Switch {
                    text: qsTr("Follow system color palette")
                    checked: settings.followSystemPalette
                    onToggled: settings.followSystemPalette = checked
                }
                RowLayout {
                    Label { text: qsTr("Font size: ") + settings.fontSize + "px" }
                    Slider {
                        from: 14
                        to: 26
                        stepSize: 1
                        value: settings.fontSize
                        onMoved: settings.fontSize = Math.round(value)
                        Layout.fillWidth: true
                    }
                }
                Item { Layout.fillHeight: true }
            }

            // Layout
            ColumnLayout {
                spacing: 8
                Switch {
                    text: qsTr("Page change animation")
                    checked: settings.pageAnimationEnabled
                    onToggled: settings.pageAnimationEnabled = checked
                }
                Switch {
                    text: qsTr("Page swipe animation")
                    checked: settings.swipePageTurnEnabled
                    onToggled: settings.swipePageTurnEnabled = checked
                }
                Switch {
                    text: qsTr("Auto 2-page view by window shape")
                    checked: settings.autoTwoPageByShape
                    onToggled: settings.autoTwoPageByShape = checked
                }
                Item { Layout.fillHeight: true }
            }

            // About
            ColumnLayout {
                spacing: 10
                Label {
                    text: qsTr("Storage Policy")
                    font.bold: true
                }
                Label {
                    text: bookManager.storagePolicyDescription
                    wrapMode: Text.WordWrap
                    opacity: 0.8
                    Layout.fillWidth: true
                }
                Label {
                    text: qsTr("About Pustak Reader")
                    font.bold: true
                }
                Label {
                    text: qsTr("Cross-platform Material 3 ebook reader for EPUB, MOBI, and PDF.")
                    wrapMode: Text.WordWrap
                    opacity: 0.8
                    Layout.fillWidth: true
                }
                Label {
                    text: qsTr("License")
                    font.bold: true
                }
                Label {
                    text: qsTr("GNU General Public License v3.0 (GPL-3.0-or-later)")
                    wrapMode: Text.WordWrap
                    opacity: 0.8
                    Layout.fillWidth: true
                }
                Item { Layout.fillHeight: true }
            }
        }
    }
}
