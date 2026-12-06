import QtQuick
import QtQuick.Layouts

Item {
    id: notesRoot
    required property var theme

    signal openBookAtPage(string bookId, int pageNumber)

    ColumnLayout {
        anchors.fill: parent
        anchors.leftMargin: width < 640 ? 16 : 28
        anchors.rightMargin: width < 640 ? 16 : 28
        anchors.topMargin: width < 640 ? 16 : 24
        anchors.bottomMargin: 16
        spacing: 16

        ColumnLayout {
            Layout.fillWidth: true
            spacing: 4

            Text {
                text: qsTr("Reading Notes")
                color: notesRoot.theme.onSurface
                font.pixelSize: notesRoot.width < 640 ? 24 : 30
                font.weight: Font.DemiBold
            }

            Text {
                text: qsTr("Every note is saved as an individual Markdown (.md) file linked to its book and page.")
                color: notesRoot.theme.onSurfaceVariant
                font.pixelSize: 13
                wrapMode: Text.WordWrap
                Layout.fillWidth: true
            }
        }

        ListView {
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            spacing: 12
            model: notesManager

            delegate: Rectangle {
                width: ListView.view.width
                implicitHeight: cardCol.implicitHeight + 28
                radius: 22
                color: notesRoot.theme.surfaceLow
                border.width: 1
                border.color: notesRoot.theme.outlineVariant

                ColumnLayout {
                    id: cardCol
                    anchors.left: parent.left
                    anchors.right: parent.right
                    anchors.top: parent.top
                    anchors.margins: 16
                    spacing: 8

                    RowLayout {
                        Layout.fillWidth: true
                        spacing: 8

                        ColumnLayout {
                            Layout.fillWidth: true
                            spacing: 2

                            Text {
                                text: model.bookTitle + " · " + qsTr("Page %1").arg(model.pageNumber + 1)
                                color: notesRoot.theme.onSurface
                                font.pixelSize: 14
                                font.weight: Font.DemiBold
                                elide: Text.ElideRight
                                Layout.fillWidth: true
                            }

                            Text {
                                text: model.filename
                                color: notesRoot.theme.primary
                                font.family: "monospace"
                                font.pixelSize: 11
                                elide: Text.ElideMiddle
                                Layout.fillWidth: true
                            }
                        }

                        Rectangle {
                            implicitWidth: 36
                            implicitHeight: 36
                            radius: 18
                            color: delArea.pressed ? notesRoot.theme.surfaceHigh : "transparent"

                            M3Icon {
                                anchors.centerIn: parent
                                name: "trash"
                                iconColor: notesRoot.theme.onSurfaceVariant
                                width: 17
                                height: 17
                            }

                            MouseArea {
                                id: delArea
                                anchors.fill: parent
                                cursorShape: Qt.PointingHandCursor
                                onClicked: notesManager.deleteNote(model.noteId)
                            }
                        }
                    }

                    Rectangle {
                        visible: model.quote.length > 0
                        Layout.fillWidth: true
                        implicitHeight: quoteText.implicitHeight + 14
                        radius: 10
                        color: notesRoot.theme.surfaceContainer

                        Text {
                            id: quoteText
                            anchors.fill: parent
                            anchors.margins: 8
                            text: "\"" + model.quote + "\""
                            color: notesRoot.theme.onSurfaceVariant
                            font.pixelSize: 12
                            font.italic: true
                            wrapMode: Text.WordWrap
                        }
                    }

                    Text {
                        text: model.content
                        color: notesRoot.theme.onSurface
                        font.pixelSize: 14
                        lineHeight: 1.4
                        wrapMode: Text.WordWrap
                        Layout.fillWidth: true
                    }

                    RowLayout {
                        Layout.fillWidth: true
                        Item { Layout.fillWidth: true }

                        Rectangle {
                            implicitWidth: openLbl.implicitWidth + 24
                            implicitHeight: 34
                            radius: 17
                            color: notesRoot.theme.secondaryContainer

                            Text {
                                id: openLbl
                                anchors.centerIn: parent
                                text: qsTr("Open in Book")
                                color: notesRoot.theme.onSecondaryContainer
                                font.pixelSize: 12
                                font.weight: Font.DemiBold
                            }

                            MouseArea {
                                anchors.fill: parent
                                cursorShape: Qt.PointingHandCursor
                                onClicked: notesRoot.openBookAtPage(model.bookId, model.pageNumber)
                            }
                        }
                    }
                }
            }

            ColumnLayout {
                anchors.centerIn: parent
                visible: notesManager.count === 0
                width: Math.min(parent.width - 32, 320)
                spacing: 10

                Rectangle {
                    Layout.alignment: Qt.AlignHCenter
                    width: 56
                    height: 56
                    radius: 28
                    color: notesRoot.theme.surfaceContainer

                    M3Icon {
                        anchors.centerIn: parent
                        name: "note"
                        iconColor: notesRoot.theme.onSurfaceVariant
                        width: 24
                        height: 24
                    }
                }

                Text {
                    text: qsTr("No notes yet")
                    color: notesRoot.theme.onSurface
                    font.pixelSize: 17
                    font.weight: Font.DemiBold
                    horizontalAlignment: Text.AlignHCenter
                    Layout.fillWidth: true
                }

                Text {
                    text: qsTr("Open any book and tap Note in the reading toolbar to save standalone Markdown notes.")
                    color: notesRoot.theme.onSurfaceVariant
                    font.pixelSize: 13
                    lineHeight: 1.4
                    wrapMode: Text.WordWrap
                    horizontalAlignment: Text.AlignHCenter
                    Layout.fillWidth: true
                }
            }
        }
    }
}
