import QtQuick
import QtQuick.Controls
import QtQuick.Controls.Material
import QtQuick.Layouts

Popup {
    id: detailPage
    required property var theme
    property string section: "storage"

    signal backRequested()
    signal closeAllRequested()

    Material.theme: theme.darkMode ? Material.Dark : Material.Light
    Material.primary: theme.primary
    Material.accent: theme.primary
    Material.background: theme.surface
    Material.foreground: theme.textPrimary

    parent: Overlay.overlay
    x: 0
    y: 0
    width: parent ? parent.width : 400
    height: parent ? parent.height : 700
    padding: 0
    margins: 0
    modal: true
    focus: true
    closePolicy: Popup.CloseOnEscape

    readonly property string sectionTitle: {
        if (section === "app") return qsTr("About Pustak Reader")
        if (section === "license") return qsTr("License (GPLv3)")
        if (section === "sources") return qsTr("QML & C++ Sources")
        return qsTr("Storage Policy")
    }

    background: Rectangle {
        color: detailPage.theme.surface
    }

    contentItem: ColumnLayout {
        spacing: 0

        // Sticky Top Bar
        Rectangle {
            Layout.fillWidth: true
            implicitHeight: 60
            color: detailPage.theme.surface

            RowLayout {
                anchors.fill: parent
                anchors.leftMargin: 8
                anchors.rightMargin: 8
                spacing: 6

                Rectangle {
                    implicitWidth: backRow.implicitWidth + 16
                    implicitHeight: 44
                    radius: 22
                    color: backBtnArea.pressed ? detailPage.theme.surfaceHigh : "transparent"

                    Row {
                        id: backRow
                        anchors.centerIn: parent
                        spacing: 6

                        M3Icon {
                            name: "arrowLeft"
                            iconColor: detailPage.theme.textPrimary
                            width: 20
                            height: 20
                            anchors.verticalCenter: parent.verticalCenter
                        }

                        Text {
                            visible: detailPage.width >= 480
                            text: qsTr("Back")
                            color: detailPage.theme.textPrimary
                            font.pixelSize: 14
                            font.weight: Font.Medium
                            anchors.verticalCenter: parent.verticalCenter
                        }
                    }

                    MouseArea {
                        id: backBtnArea
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        onClicked: detailPage.backRequested()
                    }
                }

                Text {
                    text: detailPage.sectionTitle
                    color: detailPage.theme.textPrimary
                    font.pixelSize: 18
                    font.weight: Font.DemiBold
                    elide: Text.ElideRight
                    Layout.fillWidth: true
                }

                Rectangle {
                    implicitWidth: 44
                    implicitHeight: 44
                    radius: 22
                    color: closeAllArea.pressed ? detailPage.theme.surfaceHigh : "transparent"

                    M3Icon {
                        anchors.centerIn: parent
                        name: "close"
                        iconColor: detailPage.theme.textSecondary
                        width: 20
                        height: 20
                    }

                    MouseArea {
                        id: closeAllArea
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        onClicked: detailPage.closeAllRequested()
                    }
                }
            }

            Rectangle {
                anchors.left: parent.left
                anchors.right: parent.right
                anchors.bottom: parent.bottom
                height: 1
                color: detailPage.theme.outlineVariant
                opacity: 0.6
            }
        }

        // Scrollable Full-Page Body
        Flickable {
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            contentWidth: width
            contentHeight: bodyWrapper.implicitHeight + 48

            ColumnLayout {
                id: bodyWrapper
                width: Math.min(parent.width - 32, 720)
                anchors.horizontalCenter: parent.horizontalCenter
                anchors.top: parent.top
                anchors.topMargin: 24
                spacing: 18

                // STORAGE POLICY
                ColumnLayout {
                    visible: detailPage.section === "storage"
                    Layout.fillWidth: true
                    spacing: 16

                    Text {
                        text: qsTr("Cross-Platform File Storage Policy")
                        color: detailPage.theme.textPrimary
                        font.pixelSize: 22
                        font.weight: Font.DemiBold
                        wrapMode: Text.WordWrap
                        Layout.fillWidth: true
                    }

                    Text {
                        text: qsTr("Pustak Reader adapts how books and notes are persisted to match the storage guarantees of each target platform without duplicating files unnecessarily.")
                        color: detailPage.theme.textSecondary
                        font.pixelSize: 14
                        lineHeight: 1.45
                        wrapMode: Text.WordWrap
                        Layout.fillWidth: true
                    }

                    Rectangle {
                        Layout.fillWidth: true
                        implicitHeight: storageListCol.implicitHeight + 32
                        radius: 22
                        color: detailPage.theme.surfaceLow
                        border.width: 1
                        border.color: detailPage.theme.outlineVariant

                        ColumnLayout {
                            id: storageListCol
                            anchors.left: parent.left
                            anchors.right: parent.right
                            anchors.top: parent.top
                            anchors.margins: 18
                            spacing: 14

                            ColumnLayout {
                                Layout.fillWidth: true
                                spacing: 4
                                Text {
                                    text: qsTr("Linux Desktop & Mobile — Documents Subfolder")
                                    color: detailPage.theme.primary
                                    font.pixelSize: 14
                                    font.weight: Font.DemiBold
                                    wrapMode: Text.WordWrap
                                    Layout.fillWidth: true
                                }
                                Text {
                                    text: qsTr("Selected EPUB, MOBI, and PDF files are copied into ~/Documents/PustakReader/Books/ for reliable offline access.")
                                    color: detailPage.theme.textSecondary
                                    font.pixelSize: 13
                                    lineHeight: 1.4
                                    wrapMode: Text.WordWrap
                                    Layout.fillWidth: true
                                }
                            }

                            Rectangle { Layout.fillWidth: true; height: 1; color: detailPage.theme.outlineVariant; opacity: 0.5 }

                            ColumnLayout {
                                Layout.fillWidth: true
                                spacing: 4
                                Text {
                                    text: qsTr("Android — App-Specific Directory")
                                    color: detailPage.theme.textPrimary
                                    font.pixelSize: 14
                                    font.weight: Font.DemiBold
                                    wrapMode: Text.WordWrap
                                    Layout.fillWidth: true
                                }
                                Text {
                                    text: qsTr("Copies selected books into /Android/data/io.pustakreader.app/files/Books/.")
                                    color: detailPage.theme.textSecondary
                                    font.pixelSize: 13
                                    lineHeight: 1.4
                                    wrapMode: Text.WordWrap
                                    Layout.fillWidth: true
                                }
                            }

                            Rectangle { Layout.fillWidth: true; height: 1; color: detailPage.theme.outlineVariant; opacity: 0.5 }

                            ColumnLayout {
                                Layout.fillWidth: true
                                spacing: 4
                                Text {
                                    text: qsTr("Web — Path Reference Only")
                                    color: detailPage.theme.textPrimary
                                    font.pixelSize: 14
                                    font.weight: Font.DemiBold
                                    wrapMode: Text.WordWrap
                                    Layout.fillWidth: true
                                }
                                Text {
                                    text: qsTr("The browser build never keeps duplicate book binaries in storage; only file paths and lightweight metadata are stored.")
                                    color: detailPage.theme.textSecondary
                                    font.pixelSize: 13
                                    lineHeight: 1.4
                                    wrapMode: Text.WordWrap
                                    Layout.fillWidth: true
                                }
                            }

                            Rectangle { Layout.fillWidth: true; height: 1; color: detailPage.theme.outlineVariant; opacity: 0.5 }

                            ColumnLayout {
                                Layout.fillWidth: true
                                spacing: 4
                                Text {
                                    text: qsTr("Standalone Notes Files (.md)")
                                    color: detailPage.theme.textPrimary
                                    font.pixelSize: 14
                                    font.weight: Font.DemiBold
                                    wrapMode: Text.WordWrap
                                    Layout.fillWidth: true
                                }
                                Text {
                                    text: qsTr("Every reading note is written as an individual Markdown (.md) file linked to its book and page.")
                                    color: detailPage.theme.textSecondary
                                    font.pixelSize: 13
                                    lineHeight: 1.4
                                    wrapMode: Text.WordWrap
                                    Layout.fillWidth: true
                                }
                            }
                        }
                    }
                }

                // ABOUT APP
                ColumnLayout {
                    visible: detailPage.section === "app"
                    Layout.fillWidth: true
                    spacing: 16

                    Text {
                        text: qsTr("Pustak Reader")
                        color: detailPage.theme.textPrimary
                        font.pixelSize: 24
                        font.weight: Font.DemiBold
                    }

                    Text {
                        text: qsTr("Pustak Reader is a calm, distraction-free ebook reader crafted with Material Design 3 principles for Web, Android, and Linux. It supports EPUB, MOBI, and PDF with adaptive 1-page and 2-page layouts, customizable typography and paper themes, dark night reading mode, page animations, swipe gestures, highlights, brightness controls, and standalone Markdown note files.")
                        color: detailPage.theme.textSecondary
                        font.pixelSize: 14
                        lineHeight: 1.5
                        wrapMode: Text.WordWrap
                        Layout.fillWidth: true
                    }
                }

                // LICENSE (GPLv3)
                ColumnLayout {
                    visible: detailPage.section === "license"
                    Layout.fillWidth: true
                    spacing: 14

                    Text {
                        text: qsTr("GNU General Public License v3.0")
                        color: detailPage.theme.textPrimary
                        font.pixelSize: 22
                        font.weight: Font.DemiBold
                        wrapMode: Text.WordWrap
                        Layout.fillWidth: true
                    }

                    Text {
                        text: "SPDX-License-Identifier: GPL-3.0-or-later"
                        color: detailPage.theme.primary
                        font.family: "monospace"
                        font.pixelSize: 12
                    }

                    Rectangle {
                        Layout.fillWidth: true
                        implicitHeight: licCol.implicitHeight + 32
                        radius: 22
                        color: detailPage.theme.surfaceLow
                        border.width: 1
                        border.color: detailPage.theme.outlineVariant

                        ColumnLayout {
                            id: licCol
                            anchors.left: parent.left
                            anchors.right: parent.right
                            anchors.top: parent.top
                            anchors.margins: 18
                            spacing: 12

                            Text {
                                text: qsTr("Pustak Reader is free and open-source software licensed under the GNU General Public License, version 3 (GPLv3), or any later version published by the Free Software Foundation.")
                                color: detailPage.theme.textPrimary
                                font.pixelSize: 13
                                font.weight: Font.Medium
                                lineHeight: 1.45
                                wrapMode: Text.WordWrap
                                Layout.fillWidth: true
                            }

                            Text {
                                text: qsTr("• Run the application on Web, Android, or Linux for any purpose.\n• Study and modify the source code to fit your reading workflow.\n• Share original or modified copies under the same GPLv3 license with source access.\n• Provided as-is without express or implied warranty.")
                                color: detailPage.theme.textSecondary
                                font.pixelSize: 13
                                lineHeight: 1.5
                                wrapMode: Text.WordWrap
                                Layout.fillWidth: true
                            }

                            Text {
                                text: "https://www.gnu.org/licenses/gpl-3.0.en.html"
                                color: detailPage.theme.primary
                                font.pixelSize: 12
                                wrapMode: Text.WrapAnywhere
                                Layout.fillWidth: true
                            }
                        }
                    }
                }

                // SOURCES (QML & C++)
                ColumnLayout {
                    visible: detailPage.section === "sources"
                    Layout.fillWidth: true
                    spacing: 14

                    Text {
                        text: qsTr("Qt 6 / QML Multi-Platform Source")
                        color: detailPage.theme.textPrimary
                        font.pixelSize: 22
                        font.weight: Font.DemiBold
                        wrapMode: Text.WordWrap
                        Layout.fillWidth: true
                    }

                    Text {
                        text: qsTr("Native Qt 6 Quick & C++ implementation for Debian Linux (amd64 / arm64) and Android (arm64-v8a / armeabi-v7a).")
                        color: detailPage.theme.textSecondary
                        font.pixelSize: 13
                        lineHeight: 1.45
                        wrapMode: Text.WordWrap
                        Layout.fillWidth: true
                    }

                    Repeater {
                        model: [
                            { path: "qt/CMakeLists.txt", summary: "Qt 6.5+ cross-platform CMake configuration for Debian Linux & Android APK builds." },
                            { path: "qt/src/ThemeManager.cpp", summary: "QML singleton for independent Theme Mode & Accent, WCAG 4.5:1 system ramps, accent-tinted surfaces, and Qt Quick Controls style selection." },
                            { path: "qt/src/BookManager.cpp", summary: "Handles EPUB/MOBI/PDF library import, platform-specific file copying, and highlights." },
                            { path: "qt/src/NotesManager.cpp", summary: "Saves and manages each reading note as a standalone Markdown (.md) file." },
                            { path: "qt/qml/ThemePalette.qml", summary: "Bridges ThemeManager semantic tokens and Pustak Reader's 5 reading paper surfaces." },
                            { path: "qt/qml/LibraryView.qml", summary: "Adaptive mobile compact toolbar, 2-row View Mode menu, and 1–4 column shelf." },
                            { path: "qt/qml/BookReaderView.qml", summary: "1/2-page adaptive spread, page curl/slide/fade transitions, swipe turns, and reader toolbar." },
                            { path: "qt/qml/SettingsSheet.qml", summary: "Material 3 Appearance, Fonts, Layout, Interface Style, and expandable About views." }
                        ]

                        delegate: Rectangle {
                            required property var modelData
                            Layout.fillWidth: true
                            implicitHeight: srcRowCol.implicitHeight + 24
                            radius: 16
                            color: detailPage.theme.surfaceLow
                            border.width: 1
                            border.color: detailPage.theme.outlineVariant

                            ColumnLayout {
                                id: srcRowCol
                                anchors.left: parent.left
                                anchors.right: parent.right
                                anchors.top: parent.top
                                anchors.margins: 12
                                spacing: 4

                                Text {
                                    text: modelData.path
                                    color: detailPage.theme.primary
                                    font.family: "monospace"
                                    font.pixelSize: 12
                                    font.weight: Font.DemiBold
                                    Layout.fillWidth: true
                                }

                                Text {
                                    text: modelData.summary
                                    color: detailPage.theme.textSecondary
                                    font.pixelSize: 12
                                    lineHeight: 1.35
                                    wrapMode: Text.WordWrap
                                    Layout.fillWidth: true
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
