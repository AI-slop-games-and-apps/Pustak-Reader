import QtQuick
import QtQuick.Controls
import QtQuick.Controls.Material
import QtQuick.Layouts
import QtQuick.Dialogs

Page {
    id: libraryPage
    property int booksPerRow: 1

    signal openBook(var bookData)
    signal openSettings()

    FileDialog {
        id: importDialog
        title: qsTr("Load EPUB, MOBI, or PDF Book")
        nameFilters: [qsTr("Ebooks (*.epub *.pdf *.mobi *.prc)")]
        onAccepted: bookManager.importBook(selectedFile)
    }

    header: ToolBar {
        RowLayout {
            anchors.fill: parent
            anchors.leftMargin: 12
            anchors.rightMargin: 12

            Label {
                text: qsTr("Pustak Reader")
                font.pixelSize: 19
                font.bold: true
                Layout.fillWidth: true
            }

            ToolButton {
                text: qsTr("Load Book")
                onClicked: importDialog.open()
            }

            ToolButton {
                text: qsTr("Settings")
                onClicked: libraryPage.openSettings()
            }
        }
    }

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: 16
        spacing: 12

        Label {
            text: bookManager.storagePolicyDescription
            wrapMode: Text.WordWrap
            opacity: 0.72
            font.pixelSize: 12
            Layout.fillWidth: true
        }

        GridView {
            id: shelfGrid
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            model: bookManager
            property int columns: width >= 960 ? 4 : Math.max(1, Math.min(4, libraryPage.booksPerRow))
            cellWidth: Math.floor(width / columns)
            cellHeight: 168

            delegate: Item {
                width: shelfGrid.cellWidth
                height: shelfGrid.cellHeight

                Frame {
                    anchors.fill: parent
                    anchors.margins: 6

                    ColumnLayout {
                        anchors.fill: parent
                        spacing: 6

                        Label {
                            text: model.title
                            font.bold: true
                            elide: Text.ElideRight
                            Layout.fillWidth: true
                        }

                        Label {
                            text: model.format.toUpperCase() + " • " + model.author
                            font.pixelSize: 12
                            opacity: 0.75
                            elide: Text.ElideRight
                            Layout.fillWidth: true
                        }

                        Label {
                            text: model.storedPath
                            font.pixelSize: 11
                            opacity: 0.6
                            elide: Text.ElideMiddle
                            Layout.fillWidth: true
                        }

                        Item { Layout.fillHeight: true }

                        RowLayout {
                            Layout.fillWidth: true
                            Button {
                                text: qsTr("Read")
                                highlighted: true
                                Layout.fillWidth: true
                                onClicked: libraryPage.openBook({
                                    bookId: model.bookId,
                                    title: model.title,
                                    author: model.author,
                                    format: model.format,
                                    storedPath: model.storedPath,
                                    currentPage: model.currentPage,
                                    totalPages: model.totalPages
                                })
                            }
                            ToolButton {
                                text: qsTr("Remove")
                                onClicked: bookManager.removeBook(model.bookId)
                            }
                        }
                    }
                }
            }

            Label {
                anchors.centerIn: parent
                visible: bookManager.count === 0
                text: qsTr("No books loaded yet. Tap \"Load Book\" to open EPUB, MOBI, or PDF files.")
                wrapMode: Text.WordWrap
                horizontalAlignment: Text.AlignHCenter
                width: Math.min(parent.width - 32, 360)
                opacity: 0.75
            }
        }
    }
}
