import QtQuick
import QtQuick.Controls
import QtQuick.Controls.Material
import QtQuick.Layouts

Page {
    id: readerPage
    property var book
    property var pageList: book ? bookManager.loadBookPages(book.bookId) : []
    property bool twoPageMode: true
    property bool animationsEnabled: true
    property bool swipeEnabled: true
    property string readingFont: "Serif"
    property int fontSize: 17
    property real brightnessLevel: 1.0
    property color paperColor: "#FCFAF6"
    property int currentPage: book ? book.currentPage : 0

    signal backRequested()
    signal openSettings()
    signal brightnessAdjusted(real value)

    function stepPage(delta) {
        var maxIdx = Math.max(0, pageList.length - 1)
        var next = Math.max(0, Math.min(maxIdx, currentPage + delta))
        if (next === currentPage) return
        currentPage = next
        if (book) bookManager.updateProgress(book.bookId, currentPage)
        if (readerPage.animationsEnabled) turnAnim.restart()
    }

    Dialog {
        id: noteDialog
        title: qsTr("Save Separate Note (.md)")
        modal: true
        anchors.centerIn: parent
        width: Math.min(parent.width - 32, 420)
        standardButtons: Dialog.Save | Dialog.Cancel

        TextArea {
            id: noteInput
            width: parent.width
            implicitHeight: 120
            wrapMode: TextEdit.WordWrap
            placeholderText: qsTr("Write a note for this page...")
        }

        onAccepted: {
            if (book && noteInput.text.trim().length > 0) {
                notesManager.saveNoteAsSeparateFile(book.title, currentPage, "", noteInput.text.trim())
                noteInput.clear()
            }
        }
    }

    header: ToolBar {
        RowLayout {
            anchors.fill: parent
            anchors.leftMargin: 8
            anchors.rightMargin: 8

            ToolButton {
                text: qsTr("Back")
                onClicked: readerPage.backRequested()
            }

            Label {
                text: book ? book.title : qsTr("Reader")
                font.bold: true
                elide: Label.ElideRight
                Layout.fillWidth: true
            }

            ToolButton {
                text: qsTr("Settings")
                onClicked: readerPage.openSettings()
            }
        }
    }

    Item {
        id: spreadContainer
        anchors.fill: parent
        anchors.margins: 20

        transform: Rotation {
            id: pageTurnRotation
            origin.x: spreadContainer.width / 2
            origin.y: spreadContainer.height / 2
            axis { x: 0; y: 1; z: 0 }
            angle: 0
        }

        SequentialAnimation {
            id: turnAnim
            PropertyAnimation {
                target: pageTurnRotation
                property: "angle"
                from: 0
                to: -18
                duration: 150
                easing.type: Easing.InCubic
            }
            PropertyAnimation {
                target: pageTurnRotation
                property: "angle"
                from: 14
                to: 0
                duration: 190
                easing.type: Easing.OutCubic
            }
        }

        DragHandler {
            enabled: readerPage.swipeEnabled
            yAxis.enabled: false
            onActiveChanged: {
                if (!active) {
                    if (translation.x < -64) {
                        readerPage.stepPage(readerPage.twoPageMode ? 2 : 1)
                    } else if (translation.x > 64) {
                        readerPage.stepPage(readerPage.twoPageMode ? -2 : -1)
                    }
                }
            }
        }

        RowLayout {
            anchors.fill: parent
            spacing: readerPage.twoPageMode ? 12 : 0

            Frame {
                Layout.fillWidth: true
                Layout.fillHeight: true
                background: Rectangle {
                    color: readerPage.paperColor
                    radius: 14
                }

                ScrollView {
                    anchors.fill: parent
                    TextArea {
                        readOnly: true
                        wrapMode: TextEdit.WordWrap
                        font.family: readerPage.readingFont
                        font.pixelSize: readerPage.fontSize
                        color: Material.theme === Material.Dark ? "#E4E8E2" : "#1E1C1A"
                        text: currentPage < pageList.length ? pageList[currentPage] : ""
                    }
                }
            }

            Frame {
                visible: readerPage.twoPageMode && (currentPage + 1) < pageList.length
                Layout.fillWidth: true
                Layout.fillHeight: true
                background: Rectangle {
                    color: readerPage.paperColor
                    radius: 14
                }

                ScrollView {
                    anchors.fill: parent
                    TextArea {
                        readOnly: true
                        wrapMode: TextEdit.WordWrap
                        font.family: readerPage.readingFont
                        font.pixelSize: readerPage.fontSize
                        color: Material.theme === Material.Dark ? "#E4E8E2" : "#1E1C1A"
                        text: (currentPage + 1) < pageList.length ? pageList[currentPage + 1] : ""
                    }
                }
            }
        }
    }

    Rectangle {
        anchors.fill: parent
        color: "#000000"
        opacity: Math.max(0, 1.0 - brightnessLevel) * 0.72
        z: 10
    }

    footer: ToolBar {
        RowLayout {
            anchors.fill: parent
            anchors.leftMargin: 8
            anchors.rightMargin: 8

            ToolButton {
                text: qsTr("Note")
                onClicked: noteDialog.open()
            }

            Slider {
                from: 0.25
                to: 1.0
                value: brightnessLevel
                onMoved: readerPage.brightnessAdjusted(value)
                Layout.preferredWidth: 110
            }

            Item { Layout.fillWidth: true }

            Button {
                text: qsTr("Prev")
                onClicked: readerPage.stepPage(readerPage.twoPageMode ? -2 : -1)
            }

            Button {
                text: qsTr("Next")
                highlighted: true
                onClicked: readerPage.stepPage(readerPage.twoPageMode ? 2 : 1)
            }
        }
    }
}
