import QtQuick
import QtQuick.Controls
import QtQuick.Layouts

Item {
    id: readerRoot
    required property var theme
    required property var settings
    property var book
    property bool twoPageMode: false

    property var pageList: book ? bookManager.loadBookPages(book.bookId) : []
    property int currentPage: book ? book.currentPage : 0
    property real swipeOffsetX: 0
    property string activeHighlightColor: "amber"

    signal backRequested()
    signal openSettings()

    readonly property int marginPx: {
        if (settings.pageMargins === "compact") return 14
        if (settings.pageMargins === "wide") return 34
        return 22
    }

    readonly property string resolvedFontFamily: {
        if (settings.fontFamily === "sans") return "sans-serif"
        if (settings.fontFamily === "mono") return "monospace"
        return "serif"
    }

    function stepPage(delta) {
        var maxIdx = Math.max(0, pageList.length - 1)
        var next = Math.max(0, Math.min(maxIdx, currentPage + delta))
        if (next === currentPage) return
        currentPage = next
        if (book) bookManager.updateProgress(book.bookId, currentPage)
        if (settings.pageAnimationEnabled) {
            if (settings.pageAnimationStyle === "fade") {
                fadeAnim.restart()
            } else if (settings.pageAnimationStyle === "slide") {
                slideAnim.from = delta > 0 ? 32 : -32
                slideAnim.restart()
            } else {
                curlAnim.restart()
            }
        }
    }

    // Highlight Popup
    Popup {
        id: highlightPopup
        parent: readerRoot
        anchors.centerIn: parent
        width: Math.min(readerRoot.width - 32, 420)
        padding: 20
        modal: true
        focus: true

        background: Rectangle {
            radius: 24
            color: readerRoot.theme.surface
            border.width: 1
            border.color: readerRoot.theme.outlineVariant
        }

        contentItem: ColumnLayout {
            spacing: 14

            Text {
                text: qsTr("Add Page Highlight")
                color: readerRoot.theme.onSurface
                font.pixelSize: 17
                font.weight: Font.DemiBold
            }

            Row {
                spacing: 10
                Repeater {
                    model: [
                        { id: "amber", hex: "#f5c451" },
                        { id: "mint", hex: "#6dc792" },
                        { id: "sky", hex: "#6bb4f5" },
                        { id: "rose", hex: "#ef8aa0" }
                    ]
                    delegate: Rectangle {
                        required property var modelData
                        width: 34
                        height: 34
                        radius: 17
                        color: modelData.hex
                        border.width: readerRoot.activeHighlightColor === modelData.id ? 3 : 1
                        border.color: readerRoot.activeHighlightColor === modelData.id ? readerRoot.theme.onSurface : "#40000000"
                        MouseArea {
                            anchors.fill: parent
                            onClicked: readerRoot.activeHighlightColor = modelData.id
                        }
                    }
                }
            }

            Rectangle {
                Layout.fillWidth: true
                implicitHeight: 96
                radius: 14
                color: readerRoot.theme.surfaceLow
                border.width: 1
                border.color: readerRoot.theme.outlineVariant

                TextArea {
                    id: highlightInput
                    anchors.fill: parent
                    anchors.margins: 8
                    color: readerRoot.theme.onSurface
                    font.pixelSize: 14
                    wrapMode: TextEdit.WordWrap
                    background: Item {}
                    placeholderText: qsTr("Paste or type passage to highlight...")
                    placeholderTextColor: readerRoot.theme.onSurfaceVariant
                }
            }

            RowLayout {
                Layout.fillWidth: true
                Item { Layout.fillWidth: true }

                Rectangle {
                    implicitWidth: 84
                    implicitHeight: 40
                    radius: 20
                    color: readerRoot.theme.surfaceHigh
                    Text {
                        anchors.centerIn: parent
                        text: qsTr("Cancel")
                        color: readerRoot.theme.onSurface
                        font.pixelSize: 13
                        font.weight: Font.Medium
                    }
                    MouseArea {
                        anchors.fill: parent
                        onClicked: highlightPopup.close()
                    }
                }

                Rectangle {
                    implicitWidth: 112
                    implicitHeight: 40
                    radius: 20
                    color: readerRoot.theme.primary
                    Text {
                        anchors.centerIn: parent
                        text: qsTr("Highlight")
                        color: readerRoot.theme.onPrimary
                        font.pixelSize: 13
                        font.weight: Font.DemiBold
                    }
                    MouseArea {
                        anchors.fill: parent
                        onClicked: {
                            if (readerRoot.book && highlightInput.text.trim().length > 0) {
                                bookManager.addHighlight(
                                    readerRoot.book.bookId,
                                    readerRoot.currentPage,
                                    highlightInput.text.trim(),
                                    readerRoot.activeHighlightColor
                                )
                                highlightInput.clear()
                                highlightPopup.close()
                            }
                        }
                    }
                }
            }
        }
    }

    // Standalone Markdown Note Popup
    Popup {
        id: notePopup
        parent: readerRoot
        anchors.centerIn: parent
        width: Math.min(readerRoot.width - 32, 440)
        padding: 20
        modal: true
        focus: true

        background: Rectangle {
            radius: 24
            color: readerRoot.theme.surface
            border.width: 1
            border.color: readerRoot.theme.outlineVariant
        }

        contentItem: ColumnLayout {
            spacing: 12

            Text {
                text: qsTr("New Standalone Note (.md)")
                color: readerRoot.theme.onSurface
                font.pixelSize: 17
                font.weight: Font.DemiBold
            }

            Text {
                text: qsTr("Saved as its own Markdown file linked to Page %1.").arg(readerRoot.currentPage + 1)
                color: readerRoot.theme.onSurfaceVariant
                font.pixelSize: 12
            }

            Rectangle {
                Layout.fillWidth: true
                implicitHeight: 120
                radius: 14
                color: readerRoot.theme.surfaceLow
                border.width: 1
                border.color: readerRoot.theme.outlineVariant

                TextArea {
                    id: noteInput
                    anchors.fill: parent
                    anchors.margins: 8
                    color: readerRoot.theme.onSurface
                    font.pixelSize: 14
                    wrapMode: TextEdit.WordWrap
                    background: Item {}
                    placeholderText: qsTr("Write your note for this page...")
                    placeholderTextColor: readerRoot.theme.onSurfaceVariant
                }
            }

            RowLayout {
                Layout.fillWidth: true
                Item { Layout.fillWidth: true }

                Rectangle {
                    implicitWidth: 84
                    implicitHeight: 40
                    radius: 20
                    color: readerRoot.theme.surfaceHigh
                    Text {
                        anchors.centerIn: parent
                        text: qsTr("Cancel")
                        color: readerRoot.theme.onSurface
                        font.pixelSize: 13
                    }
                    MouseArea {
                        anchors.fill: parent
                        onClicked: notePopup.close()
                    }
                }

                Rectangle {
                    implicitWidth: 112
                    implicitHeight: 40
                    radius: 20
                    color: readerRoot.theme.primary
                    Text {
                        anchors.centerIn: parent
                        text: qsTr("Save .md")
                        color: readerRoot.theme.onPrimary
                        font.pixelSize: 13
                        font.weight: Font.DemiBold
                    }
                    MouseArea {
                        anchors.fill: parent
                        onClicked: {
                            if (readerRoot.book && noteInput.text.trim().length > 0) {
                                notesManager.saveNoteAsSeparateFile(
                                    readerRoot.book.bookId,
                                    readerRoot.book.title,
                                    readerRoot.currentPage,
                                    "",
                                    noteInput.text.trim()
                                )
                                noteInput.clear()
                                notePopup.close()
                            }
                        }
                    }
                }
            }
        }
    }

    // Brightness Popover
    Popup {
        id: brightnessPopup
        parent: readerRoot
        x: Math.max(16, (readerRoot.width - width) / 2)
        y: readerRoot.height - height - 76
        width: Math.min(readerRoot.width - 32, 300)
        padding: 16
        modal: false
        focus: true
        closePolicy: Popup.CloseOnEscape | Popup.CloseOnPressOutside

        background: Rectangle {
            radius: 20
            color: readerRoot.theme.surface
            border.width: 1
            border.color: readerRoot.theme.outlineVariant
        }

        contentItem: ColumnLayout {
            spacing: 10

            RowLayout {
                Layout.fillWidth: true
                Text {
                    text: qsTr("Reading brightness")
                    color: readerRoot.theme.onSurface
                    font.pixelSize: 13
                    font.weight: Font.DemiBold
                    Layout.fillWidth: true
                }
                Text {
                    text: Math.round(readerRoot.settings.brightness * 100) + "%"
                    color: readerRoot.theme.onSurfaceVariant
                    font.pixelSize: 13
                }
            }

            Slider {
                Layout.fillWidth: true
                from: 0.25
                to: 1.0
                value: readerRoot.settings.brightness
                onMoved: readerRoot.settings.brightness = value
            }
        }
    }

    ColumnLayout {
        anchors.fill: parent
        spacing: 0

        // Reader Top Bar
        Rectangle {
            Layout.fillWidth: true
            implicitHeight: 56
            color: readerRoot.theme.surface

            RowLayout {
                anchors.fill: parent
                anchors.leftMargin: 8
                anchors.rightMargin: 8
                spacing: 8

                Rectangle {
                    width: 44
                    height: 44
                    radius: 22
                    color: backArea.pressed ? readerRoot.theme.surfaceHigh : "transparent"

                    M3Icon {
                        anchors.centerIn: parent
                        name: "arrowLeft"
                        iconColor: readerRoot.theme.onSurface
                    }

                    MouseArea {
                        id: backArea
                        anchors.fill: parent
                        onClicked: readerRoot.backRequested()
                    }
                }

                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 1

                    Text {
                        text: readerRoot.book ? readerRoot.book.title : qsTr("Reader")
                        color: readerRoot.theme.onSurface
                        font.pixelSize: 15
                        font.weight: Font.DemiBold
                        elide: Text.ElideRight
                        Layout.fillWidth: true
                    }

                    Text {
                        text: qsTr("Page %1 of %2").arg(readerRoot.currentPage + 1).arg(Math.max(1, readerRoot.pageList.length))
                        color: readerRoot.theme.onSurfaceVariant
                        font.pixelSize: 11
                    }
                }

                Rectangle {
                    width: 44
                    height: 44
                    radius: 22
                    color: gearArea.pressed ? readerRoot.theme.surfaceHigh : "transparent"

                    M3Icon {
                        anchors.centerIn: parent
                        name: "settings"
                        iconColor: readerRoot.theme.onSurfaceVariant
                    }

                    MouseArea {
                        id: gearArea
                        anchors.fill: parent
                        onClicked: readerRoot.openSettings()
                    }
                }
            }

            Rectangle {
                anchors.left: parent.left
                anchors.right: parent.right
                anchors.bottom: parent.bottom
                height: 1
                color: readerRoot.theme.outlineVariant
                opacity: 0.6
            }
        }

        // Reading Canvas Stage
        Item {
            id: stage
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true

            Item {
                id: spreadBox
                anchors.fill: parent
                anchors.margins: readerRoot.width < 640 ? 12 : 24

                transform: [
                    Translate {
                        id: swipeTranslate
                        x: readerRoot.swipeOffsetX

                        Behavior on x {
                            enabled: !swipeHandler.active && !slideAnim.running
                            NumberAnimation { duration: 190; easing.type: Easing.OutCubic }
                        }
                    },
                    Rotation {
                        id: pageRotation
                        origin.x: spreadBox.width / 2
                        origin.y: spreadBox.height / 2
                        axis { x: 0; y: 1; z: 0 }
                        angle: 0
                    }
                ]

                SequentialAnimation {
                    id: curlAnim
                    PropertyAnimation { target: pageRotation; property: "angle"; from: 0; to: -16; duration: 140; easing.type: Easing.InCubic }
                    PropertyAnimation { target: pageRotation; property: "angle"; from: 12; to: 0; duration: 180; easing.type: Easing.OutCubic }
                }

                PropertyAnimation {
                    id: slideAnim
                    target: swipeTranslate
                    property: "x"
                    from: 28
                    to: 0
                    duration: 210
                    easing.type: Easing.OutCubic
                }

                PropertyAnimation {
                    id: fadeAnim
                    target: spreadBox
                    property: "opacity"
                    from: 0.25
                    to: 1.0
                    duration: 200
                }

                DragHandler {
                    id: swipeHandler
                    enabled: readerRoot.settings.swipePageTurnEnabled
                    target: null
                    yAxis.enabled: false
                    onTranslationChanged: {
                        if (active) {
                            readerRoot.swipeOffsetX = Math.max(-spreadBox.width * 0.45, Math.min(spreadBox.width * 0.45, translation.x))
                        }
                    }
                    onActiveChanged: {
                        if (!active) {
                            var offset = readerRoot.swipeOffsetX
                            var threshold = Math.min(90, spreadBox.width * 0.2)
                            readerRoot.swipeOffsetX = 0
                            if (offset < -threshold) {
                                readerRoot.stepPage(readerRoot.twoPageMode ? 2 : 1)
                            } else if (offset > threshold) {
                                readerRoot.stepPage(readerRoot.twoPageMode ? -2 : -1)
                            }
                        }
                    }
                }

                RowLayout {
                    anchors.fill: parent
                    spacing: readerRoot.twoPageMode ? 12 : 0

                    // Page 1 (or single page)
                    Rectangle {
                        Layout.fillWidth: true
                        Layout.fillHeight: true
                        radius: 20
                        color: readerRoot.theme.paperBackground
                        border.width: 1
                        border.color: readerRoot.theme.paperBorder

                        Flickable {
                            anchors.fill: parent
                            anchors.margins: readerRoot.marginPx
                            contentWidth: width
                            contentHeight: leftPageText.implicitHeight + 24
                            clip: true

                            Text {
                                id: leftPageText
                                width: parent.width
                                text: readerRoot.currentPage < readerRoot.pageList.length ? readerRoot.pageList[readerRoot.currentPage] : ""
                                color: readerRoot.theme.paperForeground
                                font.family: readerRoot.resolvedFontFamily
                                font.pixelSize: readerRoot.settings.fontSize
                                lineHeight: readerRoot.settings.lineHeight
                                horizontalAlignment: readerRoot.settings.textAlign === "justify" ? Text.AlignJustify : Text.AlignLeft
                                wrapMode: Text.WordWrap
                            }
                        }
                    }

                    // Page 2 (2-page spread on wide windows)
                    Rectangle {
                        visible: readerRoot.twoPageMode && (readerRoot.currentPage + 1) < readerRoot.pageList.length
                        Layout.fillWidth: true
                        Layout.fillHeight: true
                        radius: 20
                        color: readerRoot.theme.paperBackground
                        border.width: 1
                        border.color: readerRoot.theme.paperBorder

                        Flickable {
                            anchors.fill: parent
                            anchors.margins: readerRoot.marginPx
                            contentWidth: width
                            contentHeight: rightPageText.implicitHeight + 24
                            clip: true

                            Text {
                                id: rightPageText
                                width: parent.width
                                text: (readerRoot.currentPage + 1) < readerRoot.pageList.length ? readerRoot.pageList[readerRoot.currentPage + 1] : ""
                                color: readerRoot.theme.paperForeground
                                font.family: readerRoot.resolvedFontFamily
                                font.pixelSize: readerRoot.settings.fontSize
                                lineHeight: readerRoot.settings.lineHeight
                                horizontalAlignment: readerRoot.settings.textAlign === "justify" ? Text.AlignJustify : Text.AlignLeft
                                wrapMode: Text.WordWrap
                            }
                        }
                    }
                }
            }

            // Warm Amber Night Filter Overlay
            Rectangle {
                anchors.fill: parent
                visible: readerRoot.settings.warmNightFilter
                color: "#ffa83c"
                opacity: 0.14
            }

            // Brightness Dimmer Overlay
            Rectangle {
                anchors.fill: parent
                color: "#000000"
                opacity: Math.max(0, 1.0 - readerRoot.settings.brightness) * 0.72
            }
        }

        // Bottom Reader Toolbar
        Rectangle {
            Layout.fillWidth: true
            implicitHeight: 62
            color: readerRoot.theme.surface

            Rectangle {
                anchors.left: parent.left
                anchors.right: parent.right
                anchors.top: parent.top
                height: 1
                color: readerRoot.theme.outlineVariant
                opacity: 0.6
            }

            RowLayout {
                anchors.fill: parent
                anchors.leftMargin: 10
                anchors.rightMargin: 10
                spacing: 6

                Rectangle {
                    implicitWidth: hlRow.implicitWidth + 18
                    implicitHeight: 40
                    radius: 20
                    color: readerRoot.theme.surfaceLow
                    Row {
                        id: hlRow
                        anchors.centerIn: parent
                        spacing: 6
                        M3Icon { name: "highlight"; iconColor: readerRoot.theme.onSurface; width: 16; height: 16; anchors.verticalCenter: parent.verticalCenter }
                        Text { visible: readerRoot.width >= 420; text: qsTr("Highlight"); color: readerRoot.theme.onSurface; font.pixelSize: 12; font.weight: Font.Medium; anchors.verticalCenter: parent.verticalCenter }
                    }
                    MouseArea { anchors.fill: parent; onClicked: highlightPopup.open() }
                }

                Rectangle {
                    implicitWidth: noteRow.implicitWidth + 18
                    implicitHeight: 40
                    radius: 20
                    color: readerRoot.theme.surfaceLow
                    Row {
                        id: noteRow
                        anchors.centerIn: parent
                        spacing: 6
                        M3Icon { name: "note"; iconColor: readerRoot.theme.onSurface; width: 16; height: 16; anchors.verticalCenter: parent.verticalCenter }
                        Text { visible: readerRoot.width >= 420; text: qsTr("Note"); color: readerRoot.theme.onSurface; font.pixelSize: 12; font.weight: Font.Medium; anchors.verticalCenter: parent.verticalCenter }
                    }
                    MouseArea { anchors.fill: parent; onClicked: notePopup.open() }
                }

                Rectangle {
                    implicitWidth: 40
                    implicitHeight: 40
                    radius: 20
                    color: brightnessPopup.visible ? readerRoot.theme.secondaryContainer : readerRoot.theme.surfaceLow
                    M3Icon {
                        anchors.centerIn: parent
                        name: "sun"
                        iconColor: brightnessPopup.visible ? readerRoot.theme.onSecondaryContainer : readerRoot.theme.onSurface
                        width: 17
                        height: 17
                    }
                    MouseArea {
                        anchors.fill: parent
                        onClicked: brightnessPopup.visible ? brightnessPopup.close() : brightnessPopup.open()
                    }
                }

                Item { Layout.fillWidth: true }

                Rectangle {
                    implicitWidth: 42
                    implicitHeight: 40
                    radius: 20
                    color: readerRoot.theme.surfaceLow
                    opacity: readerRoot.currentPage > 0 ? 1.0 : 0.4
                    M3Icon { anchors.centerIn: parent; name: "chevronLeft"; iconColor: readerRoot.theme.onSurface; width: 18; height: 18 }
                    MouseArea {
                        anchors.fill: parent
                        enabled: readerRoot.currentPage > 0
                        onClicked: readerRoot.stepPage(readerRoot.twoPageMode ? -2 : -1)
                    }
                }

                Rectangle {
                    implicitWidth: 42
                    implicitHeight: 40
                    radius: 20
                    color: readerRoot.theme.primary
                    opacity: (readerRoot.currentPage + (readerRoot.twoPageMode ? 2 : 1)) < readerRoot.pageList.length ? 1.0 : 0.45
                    M3Icon { anchors.centerIn: parent; name: "chevronRight"; iconColor: readerRoot.theme.onPrimary; width: 18; height: 18 }
                    MouseArea {
                        anchors.fill: parent
                        onClicked: readerRoot.stepPage(readerRoot.twoPageMode ? 2 : 1)
                    }
                }
            }
        }
    }
}
