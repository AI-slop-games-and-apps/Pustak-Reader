import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import QtQuick.Dialogs

Item {
    id: libraryRoot
    required property var theme
    required property var settings

    property string searchQuery: ""
    property string formatFilter: "all"
    property bool mobileSearchOpen: false
    property bool hasUndoBanner: false
    property string undoBookTitle: ""
    property string importErrorText: ""

    signal openBook(var bookData)

    readonly property bool isMobile: width < 640

    onSearchQueryChanged: bookManager.setFilter(searchQuery, formatFilter)
    onFormatFilterChanged: bookManager.setFilter(searchQuery, formatFilter)
    Component.onCompleted: bookManager.setFilter(searchQuery, formatFilter)

    Connections {
        target: bookManager
        function onUndoChanged() {
            var t = bookManager.lastRemovedTitle()
            libraryRoot.undoBookTitle = t
            libraryRoot.hasUndoBanner = t.length > 0
        }
        function onImportError(message) {
            libraryRoot.importErrorText = message
        }
    }

    FileDialog {
        id: importDialog
        title: qsTr("Load EPUB, MOBI, or PDF Book")
        fileMode: FileDialog.OpenFile
        nameFilters: Qt.platform.os === "android"
            ? [qsTr("All files (*)")]
            : [qsTr("Ebooks (*.epub *.pdf *.mobi *.prc *.azw *.azw3)"), qsTr("All files (*)")]
        onAccepted: {
            libraryRoot.importErrorText = ""
            var target = selectedFile
            if ((!target || String(target).length === 0) && selectedFiles && selectedFiles.length > 0) {
                target = selectedFiles[0]
            }
            if (target && String(target).length > 0) {
                bookManager.importBook(target)
            }
        }
    }

    // Two-row View Mode dropdown popup for mobile (Book Format + Books Per Row)
    Popup {
        id: viewModePopup
        parent: libraryRoot
        x: Math.max(12, libraryRoot.width - width - 16)
        y: isMobile ? 74 : 88
        width: Math.min(libraryRoot.width - 24, 308)
        padding: 16
        modal: false
        focus: true
        closePolicy: Popup.CloseOnEscape | Popup.CloseOnPressOutside

        background: Rectangle {
            radius: 24
            color: libraryRoot.theme.surface
            border.width: 1
            border.color: libraryRoot.theme.outlineVariant
        }

        contentItem: ColumnLayout {
            spacing: 14

            // Row 1: Book Format
            ColumnLayout {
                spacing: 8
                Layout.fillWidth: true

                Text {
                    text: qsTr("BOOK FORMAT")
                    color: libraryRoot.theme.textSecondary
                    font.pixelSize: 11
                    font.weight: Font.DemiBold
                    font.letterSpacing: 0.8
                }

                Rectangle {
                    Layout.fillWidth: true
                    implicitHeight: 40
                    radius: 20
                    color: libraryRoot.theme.surfaceLow
                    border.width: 1
                    border.color: libraryRoot.theme.outlineVariant

                    RowLayout {
                        anchors.fill: parent
                        anchors.margins: 3
                        spacing: 2

                        Repeater {
                            model: [
                                { id: "all", label: "All" },
                                { id: "epub", label: "EPUB" },
                                { id: "pdf", label: "PDF" },
                                { id: "mobi", label: "MOBI" }
                            ]

                            delegate: Rectangle {
                                required property var modelData
                                readonly property bool selected: libraryRoot.formatFilter === modelData.id
                                Layout.fillWidth: true
                                Layout.fillHeight: true
                                radius: 17
                                color: selected ? libraryRoot.theme.secondaryContainer : "transparent"

                                Text {
                                    anchors.centerIn: parent
                                    text: modelData.label
                                    color: selected ? libraryRoot.theme.textOnSecondaryContainer : libraryRoot.theme.textSecondary
                                    font.pixelSize: 12
                                    font.weight: selected ? Font.DemiBold : Font.Medium
                                }

                                MouseArea {
                                    anchors.fill: parent
                                    cursorShape: Qt.PointingHandCursor
                                    onClicked: libraryRoot.formatFilter = modelData.id
                                }
                            }
                        }
                    }
                }
            }

            // Row 2: Books Per Row (1, 2, 3, 4)
            ColumnLayout {
                spacing: 8
                Layout.fillWidth: true

                Text {
                    text: qsTr("BOOKS PER ROW")
                    color: libraryRoot.theme.textSecondary
                    font.pixelSize: 11
                    font.weight: Font.DemiBold
                    font.letterSpacing: 0.8
                }

                Rectangle {
                    Layout.fillWidth: true
                    implicitHeight: 40
                    radius: 20
                    color: libraryRoot.theme.surfaceLow
                    border.width: 1
                    border.color: libraryRoot.theme.outlineVariant

                    RowLayout {
                        anchors.fill: parent
                        anchors.margins: 3
                        spacing: 2

                        Repeater {
                            model: [1, 2, 3, 4]

                            delegate: Rectangle {
                                required property int modelData
                                readonly property bool selected: libraryRoot.settings.mobileBooksPerRow === modelData
                                Layout.fillWidth: true
                                Layout.fillHeight: true
                                radius: 17
                                color: selected ? libraryRoot.theme.secondaryContainer : "transparent"

                                Text {
                                    anchors.centerIn: parent
                                    text: String(modelData)
                                    color: selected ? libraryRoot.theme.textOnSecondaryContainer : libraryRoot.theme.textSecondary
                                    font.pixelSize: 13
                                    font.weight: selected ? Font.DemiBold : Font.Medium
                                }

                                MouseArea {
                                    anchors.fill: parent
                                    cursorShape: Qt.PointingHandCursor
                                    onClicked: libraryRoot.settings.mobileBooksPerRow = modelData
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    ColumnLayout {
        anchors.fill: parent
        anchors.leftMargin: libraryRoot.isMobile ? 16 : 28
        anchors.rightMargin: libraryRoot.isMobile ? 16 : 28
        anchors.topMargin: libraryRoot.isMobile ? 16 : 24
        anchors.bottomMargin: 16
        spacing: 14

        // Header Row (Compact 3-icon toolbar on mobile; Full heading + Load Book button on desktop)
        RowLayout {
            Layout.fillWidth: true
            spacing: 12

            ColumnLayout {
                Layout.fillWidth: true
                spacing: 2

                Text {
                    text: qsTr("Your Library")
                    color: libraryRoot.theme.textPrimary
                    font.pixelSize: libraryRoot.isMobile ? 24 : 30
                    font.weight: Font.DemiBold
                }

                Text {
                    text: libraryRoot.isMobile
                        ? (bookManager.totalCount === 1 ? qsTr("1 volume") : qsTr("%1 volumes").arg(bookManager.totalCount))
                        : qsTr("%1 volumes · Supports EPUB, MOBI, and PDF · %2").arg(bookManager.totalCount).arg(bookManager.storagePolicyDescription)
                    color: libraryRoot.theme.textSecondary
                    font.pixelSize: libraryRoot.isMobile ? 12 : 13
                    wrapMode: Text.WordWrap
                    Layout.fillWidth: true
                }
            }

            // Mobile compact icon buttons (Search, Load Book, View Mode)
            Row {
                visible: libraryRoot.isMobile
                spacing: 8

                Rectangle {
                    width: 44
                    height: 44
                    radius: 22
                    color: (libraryRoot.mobileSearchOpen || libraryRoot.searchQuery.length > 0)
                        ? libraryRoot.theme.secondaryContainer
                        : libraryRoot.theme.surfaceLow

                    M3Icon {
                        anchors.centerIn: parent
                        name: "search"
                        iconColor: (libraryRoot.mobileSearchOpen || libraryRoot.searchQuery.length > 0)
                            ? libraryRoot.theme.textOnSecondaryContainer
                            : libraryRoot.theme.textPrimary
                    }

                    MouseArea {
                        anchors.fill: parent
                        onClicked: libraryRoot.mobileSearchOpen = !libraryRoot.mobileSearchOpen
                    }
                }

                Rectangle {
                    width: 44
                    height: 44
                    radius: 22
                    color: libraryRoot.theme.primary

                    M3Icon {
                        anchors.centerIn: parent
                        name: "addBook"
                        iconColor: libraryRoot.theme.textOnPrimary
                    }

                    MouseArea {
                        anchors.fill: parent
                        onClicked: importDialog.open()
                    }
                }

                Rectangle {
                    width: 44
                    height: 44
                    radius: 22
                    color: viewModePopup.visible ? libraryRoot.theme.secondaryContainer : libraryRoot.theme.surfaceLow

                    M3Icon {
                        anchors.centerIn: parent
                        name: "grid"
                        iconColor: viewModePopup.visible ? libraryRoot.theme.textOnSecondaryContainer : libraryRoot.theme.textPrimary
                    }

                    MouseArea {
                        anchors.fill: parent
                        onClicked: viewModePopup.visible ? viewModePopup.close() : viewModePopup.open()
                    }
                }
            }

            // Desktop prominent Load Book button
            Rectangle {
                visible: !libraryRoot.isMobile
                implicitWidth: desktopAddRow.implicitWidth + 32
                implicitHeight: 46
                radius: 23
                color: libraryRoot.theme.primary

                Row {
                    id: desktopAddRow
                    anchors.centerIn: parent
                    spacing: 8

                    M3Icon {
                        name: "addBook"
                        iconColor: libraryRoot.theme.textOnPrimary
                        width: 18
                        height: 18
                        anchors.verticalCenter: parent.verticalCenter
                    }

                    Text {
                        text: qsTr("Load Book")
                        color: libraryRoot.theme.textOnPrimary
                        font.pixelSize: 14
                        font.weight: Font.DemiBold
                        anchors.verticalCenter: parent.verticalCenter
                    }
                }

                MouseArea {
                    anchors.fill: parent
                    cursorShape: Qt.PointingHandCursor
                    onClicked: importDialog.open()
                }
            }
        }

        // Expandable Mobile Search Bar OR Desktop Filter Row
        RowLayout {
            Layout.fillWidth: true
            visible: !libraryRoot.isMobile || libraryRoot.mobileSearchOpen
            spacing: 12

            Rectangle {
                Layout.fillWidth: true
                implicitHeight: 44
                radius: 22
                color: libraryRoot.theme.surfaceLow
                border.width: 1
                border.color: searchField.activeFocus ? libraryRoot.theme.primary : libraryRoot.theme.outlineVariant

                RowLayout {
                    anchors.fill: parent
                    anchors.leftMargin: 14
                    anchors.rightMargin: 12
                    spacing: 8

                    M3Icon {
                        name: "search"
                        iconColor: libraryRoot.theme.textSecondary
                        width: 17
                        height: 17
                    }

                    TextInput {
                        id: searchField
                        Layout.fillWidth: true
                        color: libraryRoot.theme.textPrimary
                        selectionColor: libraryRoot.theme.primary
                        selectedTextColor: libraryRoot.theme.textOnPrimary
                        font.pixelSize: 14
                        clip: true
                        text: libraryRoot.searchQuery
                        onTextChanged: libraryRoot.searchQuery = text

                        Text {
                            visible: searchField.text.length === 0
                            text: qsTr("Search titles or authors")
                            color: libraryRoot.theme.textSecondary
                            opacity: 0.75
                            font.pixelSize: 14
                            anchors.verticalCenter: parent.verticalCenter
                        }
                    }

                    Item {
                        visible: libraryRoot.searchQuery.length > 0
                        width: 28
                        height: 28

                        M3Icon {
                            anchors.centerIn: parent
                            name: "close"
                            iconColor: libraryRoot.theme.textSecondary
                            width: 15
                            height: 15
                        }

                        MouseArea {
                            anchors.fill: parent
                            onClicked: libraryRoot.searchQuery = ""
                        }
                    }
                }
            }

            // Desktop Format Filter Pills
            Rectangle {
                visible: !libraryRoot.isMobile
                implicitWidth: 268
                implicitHeight: 44
                radius: 22
                color: libraryRoot.theme.surfaceLow
                border.width: 1
                border.color: libraryRoot.theme.outlineVariant

                RowLayout {
                    anchors.fill: parent
                    anchors.margins: 4
                    spacing: 2

                    Repeater {
                        model: [
                            { id: "all", label: "All" },
                            { id: "epub", label: "EPUB" },
                            { id: "pdf", label: "PDF" },
                            { id: "mobi", label: "MOBI" }
                        ]

                        delegate: Rectangle {
                            required property var modelData
                            readonly property bool selected: libraryRoot.formatFilter === modelData.id
                            Layout.fillWidth: true
                            Layout.fillHeight: true
                            radius: 18
                            color: selected ? libraryRoot.theme.secondaryContainer : "transparent"

                            Text {
                                anchors.centerIn: parent
                                text: modelData.label
                                color: selected ? libraryRoot.theme.textOnSecondaryContainer : libraryRoot.theme.textSecondary
                                font.pixelSize: 13
                                font.weight: selected ? Font.DemiBold : Font.Medium
                            }

                            MouseArea {
                                anchors.fill: parent
                                cursorShape: Qt.PointingHandCursor
                                onClicked: libraryRoot.formatFilter = modelData.id
                            }
                        }
                    }
                }
            }
        }

        // Import Error Banner
        Rectangle {
            visible: libraryRoot.importErrorText.length > 0
            Layout.fillWidth: true
            implicitHeight: Math.max(48, errRow.implicitHeight + 16)
            radius: 16
            color: libraryRoot.theme.surfaceHigh
            border.width: 1
            border.color: libraryRoot.theme.textError

            RowLayout {
                id: errRow
                anchors.left: parent.left
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                anchors.leftMargin: 14
                anchors.rightMargin: 10
                spacing: 10

                Text {
                    text: libraryRoot.importErrorText
                    color: libraryRoot.theme.textPrimary
                    font.pixelSize: 13
                    wrapMode: Text.WordWrap
                    Layout.fillWidth: true
                }

                Item {
                    width: 32
                    height: 32
                    M3Icon {
                        anchors.centerIn: parent
                        name: "close"
                        iconColor: libraryRoot.theme.textSecondary
                        width: 16
                        height: 16
                    }
                    MouseArea {
                        anchors.fill: parent
                        onClicked: libraryRoot.importErrorText = ""
                    }
                }
            }
        }

        // Undo Remove Snackbar
        Rectangle {
            visible: libraryRoot.hasUndoBanner
            Layout.fillWidth: true
            implicitHeight: 48
            radius: 16
            color: libraryRoot.theme.surfaceHigh
            border.width: 1
            border.color: libraryRoot.theme.outlineVariant

            RowLayout {
                anchors.fill: parent
                anchors.leftMargin: 14
                anchors.rightMargin: 10
                spacing: 10

                Text {
                    text: qsTr("Removed \"%1\"").arg(libraryRoot.undoBookTitle)
                    color: libraryRoot.theme.textPrimary
                    font.pixelSize: 13
                    elide: Text.ElideRight
                    Layout.fillWidth: true
                }

                Rectangle {
                    implicitWidth: undoLbl.implicitWidth + 20
                    implicitHeight: 32
                    radius: 16
                    color: libraryRoot.theme.primaryContainer

                    Text {
                        id: undoLbl
                        anchors.centerIn: parent
                        text: qsTr("Undo")
                        color: libraryRoot.theme.textOnPrimaryContainer
                        font.pixelSize: 12
                        font.weight: Font.DemiBold
                    }

                    MouseArea {
                        anchors.fill: parent
                        onClicked: bookManager.undoLastRemove()
                    }
                }

                Item {
                    width: 32
                    height: 32
                    M3Icon {
                        anchors.centerIn: parent
                        name: "close"
                        iconColor: libraryRoot.theme.textSecondary
                        width: 16
                        height: 16
                    }
                    MouseArea {
                        anchors.fill: parent
                        onClicked: bookManager.clearUndo()
                    }
                }
            }
        }

        // Book Grid
        GridView {
            id: bookGrid
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            model: bookManager

            readonly property int cols: libraryRoot.width >= 1040
                ? 4
                : (libraryRoot.width >= 640 ? 2 : Math.max(1, Math.min(4, libraryRoot.settings.mobileBooksPerRow)))
            readonly property bool compactCard: libraryRoot.isMobile && cols >= 2
            readonly property bool ultraCompact: libraryRoot.isMobile && cols >= 3

            cellWidth: Math.floor(width / cols)
            cellHeight: ultraCompact
                ? Math.round(cellWidth * 1.45) + 64
                : (compactCard ? Math.round(cellWidth * 1.32) + 96 : Math.min(460, Math.round(cellWidth * 1.12) + 150))

            delegate: Item {
                id: cardWrapper
                width: bookGrid.cellWidth
                height: bookGrid.cellHeight

                function openThisBook() {
                    libraryRoot.openBook({
                        bookId: model.bookId,
                        title: model.title,
                        author: model.author,
                        format: model.format,
                        storedPath: model.storedPath,
                        coverAccent: model.coverAccent,
                        currentPage: model.currentPage,
                        totalPages: model.totalPages
                    })
                }

                Rectangle {
                    id: cardContainer
                    readonly property real cardRadius: Math.min(
                        bookGrid.ultraCompact ? 14 : 22,
                        Math.max(0, Math.min(width, height) / 2)
                    )
                    anchors.fill: parent
                    anchors.margins: bookGrid.ultraCompact ? 4 : 7
                    radius: cardRadius
                    color: libraryRoot.theme.surfaceLow
                    clip: true

                    // Clicking anywhere on the book card opens and resumes from the last saved page
                    MouseArea {
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        onClicked: cardWrapper.openThisBook()
                    }

                    ColumnLayout {
                        anchors.fill: parent
                        spacing: 0

                        // Full-bleed Book Cover Preview (fits directly inside the outer card frame)
                        Rectangle {
                            id: coverArea
                            readonly property bool coverReady: coverPreviewImage.status === Image.Ready
                                && String(model.coverUrl || "").length > 0
                            Layout.fillWidth: true
                            Layout.fillHeight: true
                            color: coverReady ? "#ffffff" : model.coverAccent
                            clip: true

                            Image {
                                id: coverPreviewImage
                                anchors.fill: parent
                                visible: coverArea.coverReady
                                source: model.coverUrl || ""
                                fillMode: Image.PreserveAspectCrop
                                verticalAlignment: Image.AlignTop
                                asynchronous: true
                                cache: true
                                smooth: true
                                clip: true
                            }

                            // Subtle spine strip on left (fallback poster only)
                            Rectangle {
                                visible: !coverArea.coverReady
                                width: bookGrid.ultraCompact ? 6 : 12
                                anchors.top: parent.top
                                anchors.bottom: parent.bottom
                                anchors.left: parent.left
                                color: "#000000"
                                opacity: 0.16
                            }

                            ColumnLayout {
                                visible: !coverArea.coverReady
                                anchors.fill: parent
                                anchors.margins: bookGrid.ultraCompact ? 8 : 16
                                spacing: 6

                                Text {
                                    text: model.format.toUpperCase()
                                    color: "#ffffff"
                                    opacity: 0.8
                                    font.pixelSize: bookGrid.ultraCompact ? 9 : 11
                                    font.weight: Font.DemiBold
                                    font.letterSpacing: 1.0
                                }

                                Item { Layout.fillHeight: true }

                                Text {
                                    text: model.title
                                    color: "#ffffff"
                                    font.pixelSize: bookGrid.ultraCompact ? 11 : (bookGrid.compactCard ? 14 : 18)
                                    font.weight: Font.Bold
                                    wrapMode: Text.WordWrap
                                    maximumLineCount: 3
                                    elide: Text.ElideRight
                                    Layout.fillWidth: true
                                }

                                Text {
                                    visible: !bookGrid.ultraCompact
                                    text: model.author
                                    color: "#ffffff"
                                    opacity: 0.85
                                    font.pixelSize: bookGrid.compactCard ? 11 : 13
                                    elide: Text.ElideRight
                                    Layout.fillWidth: true
                                }
                            }

                            // Subtle hairline separating full-bleed PDF preview from card footer
                            Rectangle {
                                visible: coverArea.coverReady
                                anchors.left: parent.left
                                anchors.right: parent.right
                                anchors.bottom: parent.bottom
                                height: 1
                                color: libraryRoot.theme.outlineVariant
                                opacity: 0.45
                                z: 2
                            }

                            MouseArea {
                                anchors.fill: parent
                                z: 3
                                cursorShape: Qt.PointingHandCursor
                                onClicked: cardWrapper.openThisBook()
                            }
                        }

                        // Metadata & Actions below cover
                        ColumnLayout {
                            Layout.fillWidth: true
                            Layout.margins: bookGrid.ultraCompact ? 6 : (bookGrid.compactCard ? 10 : 14)
                            spacing: bookGrid.ultraCompact ? 2 : 6

                            Text {
                                text: model.title
                                color: libraryRoot.theme.textPrimary
                                font.pixelSize: bookGrid.ultraCompact ? 11 : (bookGrid.compactCard ? 13 : 15)
                                font.weight: Font.DemiBold
                                elide: Text.ElideRight
                                Layout.fillWidth: true
                            }

                            Text {
                                visible: !bookGrid.ultraCompact
                                text: model.format.toUpperCase()
                                    + (model.fileSizeLabel.length > 0 ? (" · " + model.fileSizeLabel) : "")
                                    + " · " + qsTr("%1 pages").arg(model.totalPages)
                                color: libraryRoot.theme.textSecondary
                                font.pixelSize: 11
                                elide: Text.ElideRight
                                Layout.fillWidth: true
                            }

                            // Progress bar
                            ColumnLayout {
                                visible: !bookGrid.ultraCompact
                                Layout.fillWidth: true
                                spacing: 3

                                RowLayout {
                                    Layout.fillWidth: true
                                    Text {
                                        text: qsTr("Progress")
                                        color: libraryRoot.theme.textSecondary
                                        font.pixelSize: 11
                                        Layout.fillWidth: true
                                    }
                                    Text {
                                        text: model.progressPercent + "%"
                                        color: libraryRoot.theme.textSecondary
                                        font.pixelSize: 11
                                    }
                                }

                                Rectangle {
                                    Layout.fillWidth: true
                                    height: 4
                                    radius: 2
                                    color: libraryRoot.theme.surfaceHighest

                                    Rectangle {
                                        width: parent.width * (model.progressPercent / 100.0)
                                        height: parent.height
                                        radius: 2
                                        color: libraryRoot.theme.primary
                                    }
                                }
                            }

                            // Read / Remove actions
                            RowLayout {
                                visible: !bookGrid.ultraCompact
                                Layout.fillWidth: true
                                spacing: 6

                                Rectangle {
                                    Layout.fillWidth: true
                                    implicitHeight: bookGrid.compactCard ? 34 : 40
                                    radius: implicitHeight / 2
                                    color: libraryRoot.theme.secondaryContainer

                                    Text {
                                        anchors.centerIn: parent
                                        text: model.currentPage > 0 ? qsTr("Continue") : qsTr("Read")
                                        color: libraryRoot.theme.textOnSecondaryContainer
                                        font.pixelSize: bookGrid.compactCard ? 12 : 13
                                        font.weight: Font.DemiBold
                                    }

                                    MouseArea {
                                        anchors.fill: parent
                                        cursorShape: Qt.PointingHandCursor
                                        onClicked: cardWrapper.openThisBook()
                                    }
                                }

                                Rectangle {
                                    implicitWidth: bookGrid.compactCard ? 34 : 40
                                    implicitHeight: bookGrid.compactCard ? 34 : 40
                                    radius: implicitHeight / 2
                                    color: removeArea.pressed ? libraryRoot.theme.surfaceHigh : "transparent"

                                    M3Icon {
                                        anchors.centerIn: parent
                                        name: "trash"
                                        iconColor: libraryRoot.theme.textSecondary
                                        width: 17
                                        height: 17
                                    }

                                    MouseArea {
                                        id: removeArea
                                        anchors.fill: parent
                                        cursorShape: Qt.PointingHandCursor
                                        onClicked: bookManager.removeBook(model.bookId)
                                    }
                                }
                            }
                        }
                    }

                    // Pure-QtQuick rounded corner clip mask on the outer card frame (inner cutout = 2*R - R = R)
                    // so the expanded full-bleed cover image is cleanly clipped to the outer rounded corners
                    Rectangle {
                        visible: cardContainer.cardRadius > 0
                        anchors.fill: parent
                        anchors.margins: -cardContainer.cardRadius
                        radius: cardContainer.cardRadius * 2
                        color: "transparent"
                        border.width: cardContainer.cardRadius
                        border.color: libraryRoot.theme.surface
                        z: 5
                    }

                    // Crisp outer card outline rendered above the full-bleed cover and corner mask
                    Rectangle {
                        anchors.fill: parent
                        radius: cardContainer.cardRadius
                        color: "transparent"
                        border.width: 1
                        border.color: libraryRoot.theme.outlineVariant
                        z: 6
                    }
                }
            }

            // Empty Library State
            ColumnLayout {
                anchors.centerIn: parent
                visible: bookManager.totalCount === 0
                width: Math.min(parent.width - 32, 340)
                spacing: 14

                Rectangle {
                    Layout.alignment: Qt.AlignHCenter
                    width: 60
                    height: 60
                    radius: 30
                    color: libraryRoot.theme.primaryContainer

                    M3Icon {
                        anchors.centerIn: parent
                        name: "book"
                        iconColor: libraryRoot.theme.textOnPrimaryContainer
                        width: 28
                        height: 28
                    }
                }

                Text {
                    text: qsTr("Your shelf is ready")
                    color: libraryRoot.theme.textPrimary
                    font.pixelSize: 18
                    font.weight: Font.DemiBold
                    horizontalAlignment: Text.AlignHCenter
                    Layout.fillWidth: true
                }

                Text {
                    text: qsTr("Load an EPUB, MOBI, or PDF file from your device. %1").arg(bookManager.storagePolicyDescription)
                    color: libraryRoot.theme.textSecondary
                    font.pixelSize: 13
                    lineHeight: 1.4
                    wrapMode: Text.WordWrap
                    horizontalAlignment: Text.AlignHCenter
                    Layout.fillWidth: true
                }

                Rectangle {
                    Layout.alignment: Qt.AlignHCenter
                    implicitWidth: emptyBtnRow.implicitWidth + 36
                    implicitHeight: 46
                    radius: 23
                    color: libraryRoot.theme.primary

                    Row {
                        id: emptyBtnRow
                        anchors.centerIn: parent
                        spacing: 8

                        M3Icon {
                            name: "addBook"
                            iconColor: libraryRoot.theme.textOnPrimary
                            width: 18
                            height: 18
                            anchors.verticalCenter: parent.verticalCenter
                        }

                        Text {
                            text: qsTr("Load Book")
                            color: libraryRoot.theme.textOnPrimary
                            font.pixelSize: 14
                            font.weight: Font.DemiBold
                            anchors.verticalCenter: parent.verticalCenter
                        }
                    }

                    MouseArea {
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        onClicked: importDialog.open()
                    }
                }
            }

            // Empty Filter Match State
            ColumnLayout {
                anchors.centerIn: parent
                visible: bookManager.totalCount > 0 && bookManager.count === 0
                width: Math.min(parent.width - 32, 320)
                spacing: 10

                Text {
                    text: qsTr("No matching books")
                    color: libraryRoot.theme.textPrimary
                    font.pixelSize: 17
                    font.weight: Font.DemiBold
                    horizontalAlignment: Text.AlignHCenter
                    Layout.fillWidth: true
                }

                Text {
                    text: qsTr("Try clearing your search query or switching the book format filter back to All.")
                    color: libraryRoot.theme.textSecondary
                    font.pixelSize: 13
                    wrapMode: Text.WordWrap
                    horizontalAlignment: Text.AlignHCenter
                    Layout.fillWidth: true
                }

                Rectangle {
                    Layout.alignment: Qt.AlignHCenter
                    implicitWidth: resetFilterLbl.implicitWidth + 28
                    implicitHeight: 38
                    radius: 19
                    color: libraryRoot.theme.secondaryContainer

                    Text {
                        id: resetFilterLbl
                        anchors.centerIn: parent
                        text: qsTr("Reset Filters")
                        color: libraryRoot.theme.textOnSecondaryContainer
                        font.pixelSize: 13
                        font.weight: Font.DemiBold
                    }

                    MouseArea {
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        onClicked: {
                            libraryRoot.searchQuery = ""
                            libraryRoot.formatFilter = "all"
                        }
                    }
                }
            }
        }
    }
}
