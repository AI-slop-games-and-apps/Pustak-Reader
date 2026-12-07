import QtQuick
import QtQuick.Controls
import QtQuick.Layouts

Item {
    id: readerRoot
    required property var theme
    required property var settings
    property var book
    property bool twoPageMode: false

    property int directPdfPageCount: (book && book.format === "pdf" && bookManager.directPdfSupported)
        ? bookManager.pdfPageCount(book.bookId)
        : 0
    readonly property bool useDirectPdf: !!book
        && book.format === "pdf"
        && settings.directPdfRendering
        && bookManager.directPdfSupported
        && directPdfPageCount > 0

    property var pageList: (book && !useDirectPdf) ? bookManager.loadBookPages(book.bookId) : []
    readonly property int totalPageCount: useDirectPdf ? Math.max(1, directPdfPageCount) : Math.max(1, pageList.length)
    property int currentPage: book ? Math.max(0, Math.min(book.currentPage, Math.max(0, totalPageCount - 1))) : 0
    property real swipeOffsetX: 0
    property string activeHighlightColor: "amber"

    readonly property real zoomFactor: Math.max(0.75, Math.min(3.0, Number(settings.readerZoom || 1.0)))
    property real livePinchScale: 1.0
    readonly property real effectivePdfZoom: Math.max(0.75, Math.min(3.0, zoomFactor * livePinchScale))
    readonly property bool pdfPositionLocked: Boolean(settings.pdfPositionLocked)
    property real pdfPanX: 0.0
    property real pdfPanY: 0.0
    readonly property bool hasCustomZoomOrPan: Math.abs(zoomFactor - 1.0) > 0.01
        || Math.abs(pdfPanX) > 0.005
        || Math.abs(pdfPanY) > 0.005
        || pdfPositionLocked

    signal backRequested()
    signal openSettings()

    Component.onCompleted: {
        if (settings.pdfPositionLocked) {
            var restored = clampPdfPan(Number(settings.pdfPanX || 0.0), Number(settings.pdfPanY || 0.0), zoomFactor)
            pdfPanX = restored.x
            pdfPanY = restored.y
        }
    }

    onUseDirectPdfChanged: {
        if (currentPage >= totalPageCount) {
            currentPage = Math.max(0, totalPageCount - 1)
        }
    }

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

    function clampPdfPan(nx, ny, z) {
        var safeZ = Math.max(0.75, Math.min(3.0, z))
        var maxPan = Math.max(0.35, (safeZ - 1.0) * 0.6 + 0.25)
        return {
            x: Math.max(-maxPan, Math.min(maxPan, nx)),
            y: Math.max(-maxPan, Math.min(maxPan, ny))
        }
    }

    function setPdfPan(nx, ny) {
        var c = clampPdfPan(nx, ny, effectivePdfZoom)
        pdfPanX = c.x
        pdfPanY = c.y
        if (pdfPositionLocked) {
            settings.pdfPanX = c.x
            settings.pdfPanY = c.y
        }
    }

    function setZoom(nextVal) {
        var clamped = Math.max(0.75, Math.min(3.0, Math.round(nextVal * 20) / 20))
        settings.readerZoom = clamped
        var c = clampPdfPan(pdfPanX, pdfPanY, clamped)
        pdfPanX = c.x
        pdfPanY = c.y
        if (pdfPositionLocked) {
            settings.pdfPanX = c.x
            settings.pdfPanY = c.y
        }
    }

    function togglePdfPositionLock() {
        if (pdfPositionLocked) {
            settings.pdfPositionLocked = false
        } else {
            var c = clampPdfPan(pdfPanX, pdfPanY, zoomFactor)
            pdfPanX = c.x
            pdfPanY = c.y
            settings.pdfPanX = c.x
            settings.pdfPanY = c.y
            settings.pdfPositionLocked = true
        }
    }

    function resetZoomAndPosition() {
        livePinchScale = 1.0
        settings.readerZoom = 1.0
        pdfPanX = 0.0
        pdfPanY = 0.0
        settings.pdfPanX = 0.0
        settings.pdfPanY = 0.0
        settings.pdfPositionLocked = false
    }

    function pdfImageUrl(pageIdx, viewportWidth) {
        if (!book || !book.storedPath || pageIdx < 0 || pageIdx >= directPdfPageCount) return ""
        var rawPx = Math.max(640, Math.round(Math.max(320, viewportWidth) * zoomFactor * 1.6))
        var quantPx = Math.min(2400, Math.ceil(rawPx / 160) * 160)
        return "image://pdfpage/" + pageIdx + "/" + quantPx + "/" + encodeURIComponent(book.storedPath)
    }

    function stepPage(delta) {
        var maxIdx = Math.max(0, totalPageCount - 1)
        var next = Math.max(0, Math.min(maxIdx, currentPage + delta))
        if (next === currentPage) return
        currentPage = next
        if (useDirectPdf) {
            if (pdfPositionLocked) {
                var saved = clampPdfPan(Number(settings.pdfPanX || 0.0), Number(settings.pdfPanY || 0.0), zoomFactor)
                pdfPanX = saved.x
                pdfPanY = saved.y
            } else {
                pdfPanX = 0.0
                pdfPanY = 0.0
            }
        }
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
                    text: Math.round(Number(readerRoot.settings.brightness) * 100) + "%"
                    color: readerRoot.theme.onSurfaceVariant
                    font.pixelSize: 13
                }
            }

            Slider {
                Layout.fillWidth: true
                from: 0.25
                to: 1.0
                value: Number(readerRoot.settings.brightness)
                onMoved: readerRoot.settings.brightness = value
            }
        }
    }

    // Zoom Popover
    Popup {
        id: zoomPopup
        parent: readerRoot
        x: Math.max(16, (readerRoot.width - width) / 2)
        y: readerRoot.height - height - 76
        width: Math.min(readerRoot.width - 32, 320)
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
            spacing: 12

            RowLayout {
                Layout.fillWidth: true
                spacing: 8

                Text {
                    text: qsTr("Page zoom")
                    color: readerRoot.theme.onSurface
                    font.pixelSize: 13
                    font.weight: Font.DemiBold
                    Layout.fillWidth: true
                }

                Rectangle {
                    visible: readerRoot.hasCustomZoomOrPan
                    implicitWidth: resetZoomText.implicitWidth + 16
                    implicitHeight: 26
                    radius: 13
                    color: readerRoot.theme.secondaryContainer

                    Text {
                        id: resetZoomText
                        anchors.centerIn: parent
                        text: qsTr("Reset")
                        color: readerRoot.theme.onSecondaryContainer
                        font.pixelSize: 11
                        font.weight: Font.DemiBold
                    }

                    MouseArea {
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        onClicked: readerRoot.resetZoomAndPosition()
                    }
                }

                Text {
                    text: Math.round(readerRoot.effectivePdfZoom * 100) + "%"
                    color: readerRoot.theme.primary
                    font.pixelSize: 13
                    font.weight: Font.DemiBold
                }
            }

            RowLayout {
                Layout.fillWidth: true
                spacing: 8

                Rectangle {
                    implicitWidth: 38
                    implicitHeight: 38
                    radius: 19
                    color: readerRoot.theme.surfaceLow
                    border.width: 1
                    border.color: readerRoot.theme.outlineVariant

                    M3Icon {
                        anchors.centerIn: parent
                        name: "minus"
                        iconColor: readerRoot.theme.onSurface
                        width: 16
                        height: 16
                    }

                    MouseArea {
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        onClicked: readerRoot.setZoom(readerRoot.zoomFactor - 0.15)
                    }
                }

                Slider {
                    Layout.fillWidth: true
                    from: 0.75
                    to: 3.0
                    stepSize: 0.05
                    value: readerRoot.zoomFactor
                    onMoved: readerRoot.setZoom(value)
                }

                Rectangle {
                    implicitWidth: 38
                    implicitHeight: 38
                    radius: 19
                    color: readerRoot.theme.surfaceLow
                    border.width: 1
                    border.color: readerRoot.theme.outlineVariant

                    M3Icon {
                        anchors.centerIn: parent
                        name: "plus"
                        iconColor: readerRoot.theme.onSurface
                        width: 16
                        height: 16
                    }

                    MouseArea {
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        onClicked: readerRoot.setZoom(readerRoot.zoomFactor + 0.15)
                    }
                }
            }

            // Direct PDF position lock & gesture hint
            ColumnLayout {
                visible: readerRoot.useDirectPdf
                Layout.fillWidth: true
                spacing: 8

                Rectangle {
                    Layout.fillWidth: true
                    implicitHeight: 38
                    radius: 19
                    color: readerRoot.pdfPositionLocked ? readerRoot.theme.primaryContainer : readerRoot.theme.surfaceLow
                    border.width: 1
                    border.color: readerRoot.pdfPositionLocked ? readerRoot.theme.primary : readerRoot.theme.outlineVariant

                    Row {
                        anchors.centerIn: parent
                        spacing: 6
                        M3Icon {
                            name: readerRoot.pdfPositionLocked ? "lock" : "unlock"
                            iconColor: readerRoot.pdfPositionLocked ? readerRoot.theme.onPrimaryContainer : readerRoot.theme.onSurface
                            width: 15
                            height: 15
                            anchors.verticalCenter: parent.verticalCenter
                        }
                        Text {
                            text: readerRoot.pdfPositionLocked
                                ? qsTr("Position locked for all pages")
                                : qsTr("Lock zoom & position for all pages")
                            color: readerRoot.pdfPositionLocked ? readerRoot.theme.onPrimaryContainer : readerRoot.theme.onSurface
                            font.pixelSize: 12
                            font.weight: readerRoot.pdfPositionLocked ? Font.DemiBold : Font.Medium
                            anchors.verticalCenter: parent.verticalCenter
                        }
                    }

                    MouseArea {
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        onClicked: readerRoot.togglePdfPositionLock()
                    }
                }

                Text {
                    Layout.fillWidth: true
                    text: readerRoot.pdfPositionLocked
                        ? qsTr("Swipe left or right to turn pages with this saved framing.")
                        : qsTr("Pinch to zoom · Drag to position · Tap Lock to save for all pages.")
                    color: readerRoot.theme.onSurfaceVariant
                    font.pixelSize: 11
                    wrapMode: Text.WordWrap
                    horizontalAlignment: Text.AlignHCenter
                }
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
                        text: qsTr("Page %1 of %2").arg(readerRoot.currentPage + 1).arg(readerRoot.totalPageCount)
                            + (readerRoot.useDirectPdf ? qsTr(" · Direct PDF") : "")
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
                anchors.margins: readerRoot.width < 640 ? 10 : 22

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
                    // In Direct PDF mode: when UNLOCKED, 1-finger drag pans the page; when LOCKED, swipe turns pages cleanly!
                    enabled: readerRoot.settings.swipePageTurnEnabled && (!readerRoot.useDirectPdf || readerRoot.pdfPositionLocked)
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

                    // Page 1 (single page or left spread)
                    Rectangle {
                        id: leftCard
                        Layout.fillWidth: true
                        Layout.fillHeight: true
                        radius: readerRoot.useDirectPdf ? 14 : 20
                        color: readerRoot.useDirectPdf ? "#ffffff" : readerRoot.theme.paperBackground
                        border.width: 1
                        border.color: readerRoot.theme.paperBorder
                        clip: true

                        // Direct PDF interactive viewport (pinch-to-zoom + drag-to-position + lock across all pages)
                        Item {
                            id: leftPdfViewport
                            visible: readerRoot.useDirectPdf
                            anchors.fill: parent
                            clip: true

                            Image {
                                id: leftPdfImage
                                readonly property real imgAspect: (implicitWidth > 0 && implicitHeight > 0)
                                    ? (implicitWidth / implicitHeight)
                                    : 0.707
                                readonly property real fitWidth: (leftPdfViewport.width / Math.max(1, leftPdfViewport.height) > imgAspect)
                                    ? (leftPdfViewport.height * imgAspect)
                                    : leftPdfViewport.width
                                width: Math.max(1, Math.round(fitWidth * readerRoot.effectivePdfZoom))
                                height: Math.max(1, Math.round(width / imgAspect))
                                x: Math.round((leftPdfViewport.width - width) / 2 + readerRoot.pdfPanX * leftPdfViewport.width)
                                y: Math.round((leftPdfViewport.height - height) / 2 + readerRoot.pdfPanY * leftPdfViewport.height)
                                fillMode: Image.PreserveAspectFit
                                asynchronous: true
                                cache: true
                                smooth: true
                                mipmap: true
                                source: readerRoot.useDirectPdf
                                    ? readerRoot.pdfImageUrl(readerRoot.currentPage, leftPdfViewport.width)
                                    : ""
                            }

                            PinchHandler {
                                id: leftPdfPinch
                                enabled: readerRoot.useDirectPdf && !readerRoot.pdfPositionLocked
                                target: null
                                minimumScale: 0.25
                                maximumScale: 4.0
                                property real startZoom: 1.0
                                property real lastTargetZoom: 1.0
                                property real startPanX: 0.0
                                property real startPanY: 0.0

                                onActiveChanged: {
                                    if (active) {
                                        startZoom = readerRoot.zoomFactor
                                        lastTargetZoom = startZoom
                                        startPanX = readerRoot.pdfPanX
                                        startPanY = readerRoot.pdfPanY
                                        readerRoot.livePinchScale = 1.0
                                    } else {
                                        var committed = Math.max(0.75, Math.min(3.0, Math.round(lastTargetZoom * 20) / 20))
                                        readerRoot.livePinchScale = 1.0
                                        readerRoot.setZoom(committed)
                                    }
                                }

                                onActiveScaleChanged: {
                                    if (!active) return
                                    var targetZ = Math.max(0.75, Math.min(3.0, startZoom * activeScale))
                                    lastTargetZoom = targetZ
                                    readerRoot.livePinchScale = targetZ / Math.max(0.01, readerRoot.zoomFactor)
                                    var w = Math.max(1, leftPdfViewport.width)
                                    var h = Math.max(1, leftPdfViewport.height)
                                    var focalX = (centroid.position.x / w) - 0.5
                                    var focalY = (centroid.position.y / h) - 0.5
                                    var ratio = targetZ / Math.max(0.1, startZoom)
                                    var nextX = focalX - (focalX - startPanX) * ratio + (activeTranslation.x / w)
                                    var nextY = focalY - (focalY - startPanY) * ratio + (activeTranslation.y / h)
                                    readerRoot.setPdfPan(nextX, nextY)
                                }

                                onActiveTranslationChanged: {
                                    if (!active) return
                                    var targetZ = Math.max(0.75, Math.min(3.0, startZoom * activeScale))
                                    lastTargetZoom = targetZ
                                    var w = Math.max(1, leftPdfViewport.width)
                                    var h = Math.max(1, leftPdfViewport.height)
                                    var focalX = (centroid.position.x / w) - 0.5
                                    var focalY = (centroid.position.y / h) - 0.5
                                    var ratio = targetZ / Math.max(0.1, startZoom)
                                    var nextX = focalX - (focalX - startPanX) * ratio + (activeTranslation.x / w)
                                    var nextY = focalY - (focalY - startPanY) * ratio + (activeTranslation.y / h)
                                    readerRoot.setPdfPan(nextX, nextY)
                                }
                            }

                            DragHandler {
                                id: leftPdfDrag
                                enabled: readerRoot.useDirectPdf && !readerRoot.pdfPositionLocked
                                target: null
                                maximumPointCount: 1
                                property real startPanX: 0.0
                                property real startPanY: 0.0

                                onActiveChanged: {
                                    if (active) {
                                        startPanX = readerRoot.pdfPanX
                                        startPanY = readerRoot.pdfPanY
                                    }
                                }

                                onTranslationChanged: {
                                    if (!active) return
                                    var w = Math.max(1, leftPdfViewport.width)
                                    var h = Math.max(1, leftPdfViewport.height)
                                    readerRoot.setPdfPan(startPanX + translation.x / w, startPanY + translation.y / h)
                                }
                            }

                            WheelHandler {
                                enabled: readerRoot.useDirectPdf && !readerRoot.pdfPositionLocked
                                acceptedModifiers: Qt.ControlModifier
                                onWheel: function(event) {
                                    readerRoot.setZoom(readerRoot.zoomFactor + (event.angleDelta.y > 0 ? 0.1 : -0.1))
                                }
                            }

                            Text {
                                anchors.centerIn: parent
                                visible: leftPdfImage.status === Image.Loading
                                text: qsTr("Rendering PDF page...")
                                color: "#666666"
                                font.pixelSize: 13
                            }
                        }

                        // Reflowable book text rendering (EPUB, MOBI, or PDF with Direct PDF off)
                        Flickable {
                            visible: !readerRoot.useDirectPdf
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
                                font.pixelSize: Math.max(11, Math.round(Number(readerRoot.settings.fontSize) * readerRoot.zoomFactor))
                                lineHeight: Number(readerRoot.settings.lineHeight)
                                horizontalAlignment: readerRoot.settings.textAlign === "justify" ? Text.AlignJustify : Text.AlignLeft
                                wrapMode: Text.WordWrap
                            }
                        }
                    }

                    // Page 2 (right spread on wide windows)
                    Rectangle {
                        id: rightCard
                        visible: readerRoot.twoPageMode && (readerRoot.currentPage + 1) < readerRoot.totalPageCount
                        Layout.fillWidth: true
                        Layout.fillHeight: true
                        radius: readerRoot.useDirectPdf ? 14 : 20
                        color: readerRoot.useDirectPdf ? "#ffffff" : readerRoot.theme.paperBackground
                        border.width: 1
                        border.color: readerRoot.theme.paperBorder
                        clip: true

                        Item {
                            id: rightPdfViewport
                            visible: readerRoot.useDirectPdf
                            anchors.fill: parent
                            clip: true

                            Image {
                                id: rightPdfImage
                                readonly property real imgAspect: (implicitWidth > 0 && implicitHeight > 0)
                                    ? (implicitWidth / implicitHeight)
                                    : 0.707
                                readonly property real fitWidth: (rightPdfViewport.width / Math.max(1, rightPdfViewport.height) > imgAspect)
                                    ? (rightPdfViewport.height * imgAspect)
                                    : rightPdfViewport.width
                                width: Math.max(1, Math.round(fitWidth * readerRoot.effectivePdfZoom))
                                height: Math.max(1, Math.round(width / imgAspect))
                                x: Math.round((rightPdfViewport.width - width) / 2 + readerRoot.pdfPanX * rightPdfViewport.width)
                                y: Math.round((rightPdfViewport.height - height) / 2 + readerRoot.pdfPanY * rightPdfViewport.height)
                                fillMode: Image.PreserveAspectFit
                                asynchronous: true
                                cache: true
                                smooth: true
                                mipmap: true
                                source: (readerRoot.useDirectPdf && rightCard.visible)
                                    ? readerRoot.pdfImageUrl(readerRoot.currentPage + 1, rightPdfViewport.width)
                                    : ""
                            }

                            PinchHandler {
                                id: rightPdfPinch
                                enabled: readerRoot.useDirectPdf && !readerRoot.pdfPositionLocked
                                target: null
                                minimumScale: 0.25
                                maximumScale: 4.0
                                property real startZoom: 1.0
                                property real lastTargetZoom: 1.0
                                property real startPanX: 0.0
                                property real startPanY: 0.0

                                onActiveChanged: {
                                    if (active) {
                                        startZoom = readerRoot.zoomFactor
                                        lastTargetZoom = startZoom
                                        startPanX = readerRoot.pdfPanX
                                        startPanY = readerRoot.pdfPanY
                                        readerRoot.livePinchScale = 1.0
                                    } else {
                                        var committed = Math.max(0.75, Math.min(3.0, Math.round(lastTargetZoom * 20) / 20))
                                        readerRoot.livePinchScale = 1.0
                                        readerRoot.setZoom(committed)
                                    }
                                }

                                onActiveScaleChanged: {
                                    if (!active) return
                                    var targetZ = Math.max(0.75, Math.min(3.0, startZoom * activeScale))
                                    lastTargetZoom = targetZ
                                    readerRoot.livePinchScale = targetZ / Math.max(0.01, readerRoot.zoomFactor)
                                    var w = Math.max(1, rightPdfViewport.width)
                                    var h = Math.max(1, rightPdfViewport.height)
                                    var focalX = (centroid.position.x / w) - 0.5
                                    var focalY = (centroid.position.y / h) - 0.5
                                    var ratio = targetZ / Math.max(0.1, startZoom)
                                    var nextX = focalX - (focalX - startPanX) * ratio + (activeTranslation.x / w)
                                    var nextY = focalY - (focalY - startPanY) * ratio + (activeTranslation.y / h)
                                    readerRoot.setPdfPan(nextX, nextY)
                                }

                                onActiveTranslationChanged: {
                                    if (!active) return
                                    var targetZ = Math.max(0.75, Math.min(3.0, startZoom * activeScale))
                                    lastTargetZoom = targetZ
                                    var w = Math.max(1, rightPdfViewport.width)
                                    var h = Math.max(1, rightPdfViewport.height)
                                    var focalX = (centroid.position.x / w) - 0.5
                                    var focalY = (centroid.position.y / h) - 0.5
                                    var ratio = targetZ / Math.max(0.1, startZoom)
                                    var nextX = focalX - (focalX - startPanX) * ratio + (activeTranslation.x / w)
                                    var nextY = focalY - (focalY - startPanY) * ratio + (activeTranslation.y / h)
                                    readerRoot.setPdfPan(nextX, nextY)
                                }
                            }

                            DragHandler {
                                id: rightPdfDrag
                                enabled: readerRoot.useDirectPdf && !readerRoot.pdfPositionLocked
                                target: null
                                maximumPointCount: 1
                                property real startPanX: 0.0
                                property real startPanY: 0.0

                                onActiveChanged: {
                                    if (active) {
                                        startPanX = readerRoot.pdfPanX
                                        startPanY = readerRoot.pdfPanY
                                    }
                                }

                                onTranslationChanged: {
                                    if (!active) return
                                    var w = Math.max(1, rightPdfViewport.width)
                                    var h = Math.max(1, rightPdfViewport.height)
                                    readerRoot.setPdfPan(startPanX + translation.x / w, startPanY + translation.y / h)
                                }
                            }

                            WheelHandler {
                                enabled: readerRoot.useDirectPdf && !readerRoot.pdfPositionLocked
                                acceptedModifiers: Qt.ControlModifier
                                onWheel: function(event) {
                                    readerRoot.setZoom(readerRoot.zoomFactor + (event.angleDelta.y > 0 ? 0.1 : -0.1))
                                }
                            }

                            Text {
                                anchors.centerIn: parent
                                visible: rightPdfImage.status === Image.Loading
                                text: qsTr("Rendering PDF page...")
                                color: "#666666"
                                font.pixelSize: 13
                            }
                        }

                        Flickable {
                            visible: !readerRoot.useDirectPdf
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
                                font.pixelSize: Math.max(11, Math.round(Number(readerRoot.settings.fontSize) * readerRoot.zoomFactor))
                                lineHeight: Number(readerRoot.settings.lineHeight)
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
                opacity: Math.max(0, 1.0 - Number(readerRoot.settings.brightness)) * 0.72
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
                        Text { visible: readerRoot.width >= 480; text: qsTr("Highlight"); color: readerRoot.theme.onSurface; font.pixelSize: 12; font.weight: Font.Medium; anchors.verticalCenter: parent.verticalCenter }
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
                        Text { visible: readerRoot.width >= 480; text: qsTr("Note"); color: readerRoot.theme.onSurface; font.pixelSize: 12; font.weight: Font.Medium; anchors.verticalCenter: parent.verticalCenter }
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
                        onClicked: {
                            zoomPopup.close()
                            brightnessPopup.visible ? brightnessPopup.close() : brightnessPopup.open()
                        }
                    }
                }

                // Zoom Button (Bottom Bar)
                Rectangle {
                    id: zoomBtn
                    readonly property bool zoomActive: zoomPopup.visible || Math.abs(readerRoot.effectivePdfZoom - 1.0) > 0.01
                    implicitWidth: zoomRow.implicitWidth + 18
                    implicitHeight: 40
                    radius: 20
                    color: zoomActive ? readerRoot.theme.secondaryContainer : readerRoot.theme.surfaceLow
                    Row {
                        id: zoomRow
                        anchors.centerIn: parent
                        spacing: 5
                        M3Icon {
                            name: "zoom"
                            iconColor: zoomBtn.zoomActive ? readerRoot.theme.onSecondaryContainer : readerRoot.theme.onSurface
                            width: 16
                            height: 16
                            anchors.verticalCenter: parent.verticalCenter
                        }
                        Text {
                            visible: readerRoot.width >= 360
                            text: Math.round(readerRoot.effectivePdfZoom * 100) + "%"
                            color: zoomBtn.zoomActive ? readerRoot.theme.onSecondaryContainer : readerRoot.theme.onSurface
                            font.pixelSize: 12
                            font.weight: zoomBtn.zoomActive ? Font.DemiBold : Font.Medium
                            anchors.verticalCenter: parent.verticalCenter
                        }
                    }
                    MouseArea {
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        onClicked: {
                            brightnessPopup.close()
                            zoomPopup.visible ? zoomPopup.close() : zoomPopup.open()
                        }
                    }
                }

                // Lock Position Button (Direct PDF mode — saves zoom & position for ALL pages)
                Rectangle {
                    id: pdfLockBtn
                    visible: readerRoot.useDirectPdf
                    implicitWidth: pdfLockRow.implicitWidth + 18
                    implicitHeight: 40
                    radius: 20
                    color: readerRoot.pdfPositionLocked ? readerRoot.theme.primaryContainer : readerRoot.theme.surfaceLow
                    border.width: readerRoot.pdfPositionLocked ? 1 : 0
                    border.color: readerRoot.theme.primary

                    Row {
                        id: pdfLockRow
                        anchors.centerIn: parent
                        spacing: 5
                        M3Icon {
                            name: readerRoot.pdfPositionLocked ? "lock" : "unlock"
                            iconColor: readerRoot.pdfPositionLocked ? readerRoot.theme.onPrimaryContainer : readerRoot.theme.onSurface
                            width: 16
                            height: 16
                            anchors.verticalCenter: parent.verticalCenter
                        }
                        Text {
                            visible: readerRoot.width >= 440
                            text: readerRoot.pdfPositionLocked ? qsTr("Locked") : qsTr("Lock")
                            color: readerRoot.pdfPositionLocked ? readerRoot.theme.onPrimaryContainer : readerRoot.theme.onSurface
                            font.pixelSize: 12
                            font.weight: readerRoot.pdfPositionLocked ? Font.DemiBold : Font.Medium
                            anchors.verticalCenter: parent.verticalCenter
                        }
                    }

                    MouseArea {
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        onClicked: readerRoot.togglePdfPositionLock()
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
                    opacity: (readerRoot.currentPage + (readerRoot.twoPageMode ? 2 : 1)) < readerRoot.totalPageCount ? 1.0 : 0.45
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
