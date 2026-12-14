import QtQuick
import QtQuick.Controls
import QtQuick.Controls.Material
import QtQuick.Layouts
import PustakReader

Popup {
    id: settingsSheet
    required property var theme
    required property var settings

    property string activeTab: "appearance"

    signal openAboutDetail(string sectionId)

    Material.theme: theme.darkMode ? Material.Dark : Material.Light
    Material.primary: theme.primary
    Material.accent: theme.primary
    Material.background: theme.surface
    Material.foreground: theme.textPrimary

    readonly property bool isMobile: parent ? parent.width < 640 : true

    parent: Overlay.overlay
    modal: true
    focus: true
    padding: 0
    margins: 0
    closePolicy: Popup.CloseOnEscape | Popup.CloseOnPressOutside

    width: parent ? (isMobile ? parent.width : Math.min(parent.width - 48, 640)) : 380
    height: parent ? Math.min(parent.height * (isMobile ? 0.90 : 0.86), 720) : 640
    x: parent ? Math.round((parent.width - width) / 2) : 0

    readonly property real restingY: parent
        ? (isMobile ? (parent.height - height) : Math.round((parent.height - height) / 2))
        : 0
    property real dragOffsetY: 0
    property bool draggingSheet: false

    readonly property real cardDragScale: Math.max(0.95, 1.0 - (dragOffsetY / 2400.0))

    y: restingY
    scale: 1.0

    onDragOffsetYChanged: {
        if (opened) {
            y = restingY + dragOffsetY
            scale = cardDragScale
        }
    }

    onRestingYChanged: {
        if (opened && !draggingSheet) {
            y = restingY + dragOffsetY
        }
    }

    onAboutToShow: {
        dragOffsetY = 0
        draggingSheet = false
        scale = 1.0
    }

    onClosed: {
        dragOffsetY = 0
        draggingSheet = false
        scale = 1.0
    }

    NumberAnimation {
        id: dragSnapBackAnim
        target: settingsSheet
        property: "dragOffsetY"
        to: 0
        duration: 240
        easing.type: Easing.OutQuint
    }

    // Solid card-style swipe up from bottom edge (no ghostly fade)
    enter: Transition {
        ParallelAnimation {
            NumberAnimation {
                property: "y"
                from: settingsSheet.parent ? (settingsSheet.parent.height + 24) : (settingsSheet.restingY + 420)
                to: settingsSheet.restingY
                duration: 360
                easing.type: Easing.OutQuint
            }
            NumberAnimation {
                property: "scale"
                from: 0.95
                to: 1.0
                duration: 360
                easing.type: Easing.OutQuint
            }
        }
    }

    // Solid card-style swipe down past bottom edge
    exit: Transition {
        ParallelAnimation {
            NumberAnimation {
                property: "y"
                from: settingsSheet.y
                to: settingsSheet.parent ? (settingsSheet.parent.height + 24) : (settingsSheet.restingY + 420)
                duration: 280
                easing.type: Easing.InCubic
            }
            NumberAnimation {
                property: "scale"
                from: settingsSheet.scale
                to: 0.95
                duration: 280
                easing.type: Easing.InCubic
            }
        }
    }

    Overlay.modal: Rectangle {
        color: Qt.rgba(0, 0, 0, 0.55 * Math.max(0.15, 1.0 - (settingsSheet.dragOffsetY / 380.0)))
    }

    background: Item {
        Rectangle {
            anchors.fill: parent
            radius: 28
            color: settingsSheet.theme.surface
            border.width: 1
            border.color: settingsSheet.theme.outlineVariant
        }
        // Square off bottom corners seamlessly on mobile bottom sheet
        Rectangle {
            visible: settingsSheet.isMobile
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.bottom: parent.bottom
            height: 28
            color: settingsSheet.theme.surface
        }
    }

    contentItem: ColumnLayout {
        spacing: 0

        // Interactive swipe-down handle + header zone
        Item {
            id: sheetDragZone
            Layout.fillWidth: true
            implicitHeight: sheetHeaderColumn.implicitHeight

            MouseArea {
                id: sheetDragArea
                anchors.fill: parent
                property real pressGlobalY: 0
                property real pressTimestamp: 0

                onPressed: function(mouse) {
                    dragSnapBackAnim.stop()
                    var globalPt = mapToItem(settingsSheet.parent, mouse.x, mouse.y)
                    pressGlobalY = globalPt.y
                    pressTimestamp = Date.now()
                    settingsSheet.draggingSheet = true
                }

                onPositionChanged: function(mouse) {
                    if (!settingsSheet.draggingSheet) return
                    var globalPt = mapToItem(settingsSheet.parent, mouse.x, mouse.y)
                    settingsSheet.dragOffsetY = Math.max(0, globalPt.y - pressGlobalY)
                }

                onReleased: function(mouse) {
                    if (!settingsSheet.draggingSheet) return
                    settingsSheet.draggingSheet = false
                    var globalPt = mapToItem(settingsSheet.parent, mouse.x, mouse.y)
                    var dy = Math.max(0, globalPt.y - pressGlobalY)
                    var elapsed = Math.max(16, Date.now() - pressTimestamp)
                    var velocity = dy / elapsed
                    if (dy >= 88 || velocity >= 0.55) {
                        settingsSheet.close()
                    } else {
                        dragSnapBackAnim.start()
                    }
                }

                onCanceled: {
                    settingsSheet.draggingSheet = false
                    dragSnapBackAnim.start()
                }
            }

            ColumnLayout {
                id: sheetHeaderColumn
                anchors.left: parent.left
                anchors.right: parent.right
                spacing: 0

                // Grab handle
                Item {
                    Layout.fillWidth: true
                    implicitHeight: 16

                    Rectangle {
                        anchors.horizontalCenter: parent.horizontalCenter
                        anchors.bottom: parent.bottom
                        width: 40
                        height: 4
                        radius: 2
                        color: settingsSheet.theme.outlineVariant
                    }
                }

                // Header
                RowLayout {
                    Layout.fillWidth: true
                    Layout.leftMargin: settingsSheet.isMobile ? 16 : 24
                    Layout.rightMargin: settingsSheet.isMobile ? 10 : 18
                    Layout.topMargin: settingsSheet.isMobile ? 10 : 14
                    Layout.bottomMargin: 12
                    spacing: 8

                    ColumnLayout {
                        Layout.fillWidth: true
                        spacing: 2

                        Text {
                            text: qsTr("Reader Settings")
                            color: settingsSheet.theme.textPrimary
                            font.pixelSize: 20
                            font.weight: Font.DemiBold
                        }

                        Text {
                            text: qsTr("Customize fonts, colors, page layout, and animation behavior")
                            color: settingsSheet.theme.textSecondary
                            font.pixelSize: 12
                            wrapMode: Text.WordWrap
                            Layout.fillWidth: true
                        }
                    }

                    Rectangle {
                        implicitWidth: 44
                        implicitHeight: 44
                        radius: 22
                        color: closeArea.pressed ? settingsSheet.theme.surfaceHigh : "transparent"

                        M3Icon {
                            anchors.centerIn: parent
                            name: "close"
                            iconColor: settingsSheet.theme.textSecondary
                            width: 20
                            height: 20
                        }

                        MouseArea {
                            id: closeArea
                            anchors.fill: parent
                            cursorShape: Qt.PointingHandCursor
                            onClicked: settingsSheet.close()
                        }
                    }
                }
            }
        }

        // Material 3 Segmented 5-Tab Pill Bar (proportional widths so every label stays crisp on phones)
        Item {
            Layout.fillWidth: true
            Layout.leftMargin: settingsSheet.isMobile ? 12 : 24
            Layout.rightMargin: settingsSheet.isMobile ? 12 : 24
            Layout.bottomMargin: 14
            implicitHeight: 46

            Rectangle {
                anchors.fill: parent
                radius: 23
                color: settingsSheet.theme.surfaceLow
                border.width: 1
                border.color: settingsSheet.theme.outlineVariant

                RowLayout {
                    anchors.fill: parent
                    anchors.margins: 4
                    spacing: 2

                    Repeater {
                        model: [
                            { id: "appearance", label: qsTr("Appearance") },
                            { id: "typography", label: qsTr("Fonts") },
                            { id: "layout", label: qsTr("Layout") },
                            { id: "tts", label: qsTr("TTS") },
                            { id: "about", label: qsTr("About") }
                        ]

                        delegate: Rectangle {
                            required property var modelData
                            readonly property bool selected: settingsSheet.activeTab === modelData.id

                            Layout.fillHeight: true
                            Layout.fillWidth: true
                            Layout.minimumWidth: tabText.implicitWidth + (settingsSheet.isMobile ? 12 : 18)
                            Layout.preferredWidth: tabText.implicitWidth + (settingsSheet.isMobile ? 16 : 22)
                            radius: 19
                            color: selected ? settingsSheet.theme.secondaryContainer : "transparent"

                            Behavior on color { ColorAnimation { duration: 140 } }

                            Text {
                                id: tabText
                                anchors.centerIn: parent
                                text: modelData.label
                                color: selected ? settingsSheet.theme.textOnSecondaryContainer : settingsSheet.theme.textSecondary
                                font.pixelSize: settingsSheet.isMobile ? 11 : 13
                                font.weight: selected ? Font.DemiBold : Font.Medium
                            }

                            MouseArea {
                                anchors.fill: parent
                                cursorShape: Qt.PointingHandCursor
                                onClicked: settingsSheet.activeTab = modelData.id
                            }
                        }
                    }
                }
            }
        }

        // Scrollable Tab Body
        Flickable {
            id: bodyFlick
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            contentWidth: width
            contentHeight: tabBodyCol.implicitHeight + 28

            ColumnLayout {
                id: tabBodyCol
                width: parent.width - (settingsSheet.isMobile ? 32 : 48)
                anchors.horizontalCenter: parent.horizontalCenter
                anchors.top: parent.top
                spacing: 18

                // === TAB 1: APPEARANCE ===
                ColumnLayout {
                    visible: settingsSheet.activeTab === "appearance"
                    Layout.fillWidth: true
                    spacing: 18

                    // Theme Mode (Three-way: System / Light / Dark)
                    ColumnLayout {
                        Layout.fillWidth: true
                        spacing: 10

                        ColumnLayout {
                            Layout.fillWidth: true
                            spacing: 2

                            Text {
                                text: qsTr("Theme Mode")
                                color: settingsSheet.theme.textPrimary
                                font.pixelSize: 14
                                font.weight: Font.DemiBold
                            }

                            Text {
                                text: qsTr("Controls light and dark surfaces across the entire app without changing your accent color.")
                                color: settingsSheet.theme.textSecondary
                                font.pixelSize: 12
                                wrapMode: Text.WordWrap
                                Layout.fillWidth: true
                            }
                        }

                        Rectangle {
                            Layout.fillWidth: true
                            implicitHeight: 46
                            radius: 23
                            color: settingsSheet.theme.surfaceLow
                            border.width: 1
                            border.color: settingsSheet.theme.outlineVariant

                            RowLayout {
                                anchors.fill: parent
                                anchors.margins: 4
                                spacing: 2

                                Repeater {
                                    model: [
                                        { id: "system", label: qsTr("System") },
                                        { id: "light", label: qsTr("Light") },
                                        { id: "dark", label: qsTr("Dark") }
                                    ]

                                    delegate: Rectangle {
                                        required property var modelData
                                        readonly property bool active: ThemeManager.themeMode === modelData.id
                                        Layout.fillWidth: true
                                        Layout.fillHeight: true
                                        radius: 19
                                        color: active ? settingsSheet.theme.primary : "transparent"

                                        Behavior on color { ColorAnimation { duration: 140 } }

                                        Text {
                                            anchors.centerIn: parent
                                            text: modelData.label
                                            color: active ? settingsSheet.theme.textOnPrimary : settingsSheet.theme.textSecondary
                                            font.pixelSize: 13
                                            font.weight: active ? Font.DemiBold : Font.Medium
                                        }

                                        MouseArea {
                                            anchors.fill: parent
                                            cursorShape: Qt.PointingHandCursor
                                            onClicked: ThemeManager.themeMode = modelData.id
                                        }
                                    }
                                }
                            }
                        }
                    }

                    // Accent Color (System + Pustak Reader's 4 Preserved Built-In Palettes)
                    ColumnLayout {
                        Layout.fillWidth: true
                        spacing: 10

                        ColumnLayout {
                            Layout.fillWidth: true
                            spacing: 2

                            Text {
                                text: qsTr("Accent Color")
                                color: settingsSheet.theme.textPrimary
                                font.pixelSize: 14
                                font.weight: Font.DemiBold
                            }

                            Text {
                                text: qsTr("Subtly tints surfaces, borders, and controls across every view.")
                                color: settingsSheet.theme.textSecondary
                                font.pixelSize: 12
                                wrapMode: Text.WordWrap
                                Layout.fillWidth: true
                            }
                        }

                        // System Accent Option
                        Rectangle {
                            readonly property bool active: ThemeManager.accentId === "system"
                            Layout.fillWidth: true
                            implicitHeight: 50
                            radius: 16
                            color: active ? settingsSheet.theme.primaryContainer : settingsSheet.theme.surfaceLow
                            border.width: active ? 1.5 : 1
                            border.color: active ? settingsSheet.theme.primary : settingsSheet.theme.outlineVariant

                            RowLayout {
                                anchors.fill: parent
                                anchors.leftMargin: 14
                                anchors.rightMargin: 14
                                spacing: 10

                                Rectangle {
                                    width: 16
                                    height: 16
                                    radius: 8
                                    color: ThemeManager.hasSystemAccent
                                        ? ThemeManager.systemSeedColor
                                        : (ThemeManager.effectiveDarkMode ? "#93d5b2" : "#2f5d46")
                                    border.width: 1
                                    border.color: settingsSheet.theme.swatchBorder
                                }

                                Text {
                                    text: qsTr("System accent")
                                    color: active ? settingsSheet.theme.textOnPrimaryContainer : settingsSheet.theme.textPrimary
                                    font.pixelSize: 13
                                    font.weight: active ? Font.DemiBold : Font.Medium
                                    Layout.fillWidth: true
                                }

                                Text {
                                    text: ThemeManager.hasSystemAccent ? qsTr("Following OS") : qsTr("Forest Sage fallback")
                                    color: active ? settingsSheet.theme.textOnPrimaryContainer : settingsSheet.theme.textSecondary
                                    opacity: 0.85
                                    font.pixelSize: 11
                                }
                            }

                            MouseArea {
                                anchors.fill: parent
                                cursorShape: Qt.PointingHandCursor
                                onClicked: ThemeManager.accentId = "system"
                            }
                        }

                        // 2x2 Preserved Built-In Palette Grid
                        GridLayout {
                            Layout.fillWidth: true
                            columns: 2
                            columnSpacing: 10
                            rowSpacing: 10

                            Repeater {
                                model: [
                                    { id: "sage", label: qsTr("Forest Sage"), lightSwatch: "#2f5d46", darkSwatch: "#93d5b2" },
                                    { id: "indigo", label: qsTr("Deep Indigo"), lightSwatch: "#3b4f92", darkSwatch: "#b2c5ff" },
                                    { id: "clay", label: qsTr("Terracotta"), lightSwatch: "#8a432b", darkSwatch: "#ffb59c" },
                                    { id: "teal", label: qsTr("Ocean Teal"), lightSwatch: "#1a626a", darkSwatch: "#8bd3dc" }
                                ]

                                delegate: Rectangle {
                                    required property var modelData
                                    readonly property bool active: ThemeManager.accentId === modelData.id
                                    Layout.fillWidth: true
                                    implicitHeight: 48
                                    radius: 16
                                    color: active ? settingsSheet.theme.primaryContainer : settingsSheet.theme.surfaceLow
                                    border.width: active ? 1.5 : 1
                                    border.color: active ? settingsSheet.theme.primary : settingsSheet.theme.outlineVariant

                                    RowLayout {
                                        anchors.fill: parent
                                        anchors.leftMargin: 12
                                        anchors.rightMargin: 10
                                        spacing: 8

                                        Rectangle {
                                            width: 16
                                            height: 16
                                            radius: 8
                                            color: ThemeManager.effectiveDarkMode ? modelData.darkSwatch : modelData.lightSwatch
                                            border.width: 1
                                            border.color: settingsSheet.theme.swatchBorder
                                        }

                                        Text {
                                            text: modelData.label
                                            color: active ? settingsSheet.theme.textOnPrimaryContainer : settingsSheet.theme.textPrimary
                                            font.pixelSize: 12
                                            font.weight: active ? Font.DemiBold : Font.Medium
                                            elide: Text.ElideRight
                                            Layout.fillWidth: true
                                        }
                                    }

                                    MouseArea {
                                        anchors.fill: parent
                                        cursorShape: Qt.PointingHandCursor
                                        onClicked: ThemeManager.accentId = modelData.id
                                    }
                                }
                            }
                        }
                    }

                    // Warm amber night filter card
                    Rectangle {
                        Layout.fillWidth: true
                        implicitHeight: appSwitchCol.implicitHeight + 8
                        radius: 20
                        color: settingsSheet.theme.surfaceLow
                        border.width: 1
                        border.color: settingsSheet.theme.outlineVariant

                        ColumnLayout {
                            id: appSwitchCol
                            anchors.left: parent.left
                            anchors.right: parent.right
                            anchors.top: parent.top
                            anchors.leftMargin: 16
                            anchors.rightMargin: 16
                            anchors.topMargin: 4
                            spacing: 0

                            M3SwitchRow {
                                theme: settingsSheet.theme
                                label: qsTr("Warm amber night filter")
                                description: qsTr("Applies a gentle warm tint over book pages to ease eye strain in dark rooms.")
                                checked: settingsSheet.settings.warmNightFilter
                                showDivider: false
                                onToggled: function(nextVal) {
                                    settingsSheet.settings.warmNightFilter = nextVal
                                }
                            }
                        }
                    }

                    // Reading Paper Surface (linked with app light/dark theme mode, preserves accent)
                    ColumnLayout {
                        Layout.fillWidth: true
                        spacing: 10

                        Text {
                            text: qsTr("Reading Paper Surface")
                            color: settingsSheet.theme.textPrimary
                            font.pixelSize: 14
                            font.weight: Font.DemiBold
                        }

                        GridLayout {
                            Layout.fillWidth: true
                            columns: settingsSheet.isMobile ? 2 : 5
                            columnSpacing: 10
                            rowSpacing: 10

                            Repeater {
                                model: [
                                    { id: "alabaster", label: qsTr("Alabaster"), bg: "#fcfaf6", fg: "#1e1c1a", border: "#dfd9ce", dark: false },
                                    { id: "sepia", label: qsTr("Warm Sepia"), bg: "#f5ecd9", fg: "#33291e", border: "#dac9ad", dark: false },
                                    { id: "sage-paper", label: qsTr("Soft Sage"), bg: "#eef3ee", fg: "#1c261f", border: "#cdd9ce", dark: false },
                                    { id: "night-slate", label: qsTr("Night Slate"), bg: "#191e23", fg: "#dce3ea", border: "#313a43", dark: true },
                                    { id: "oled-black", label: qsTr("OLED Black"), bg: "#090a0b", fg: "#d4d8dc", border: "#272b30", dark: true }
                                ]

                                delegate: Rectangle {
                                    required property var modelData
                                    readonly property bool active: settingsSheet.settings.paperTheme === modelData.id
                                    Layout.fillWidth: true
                                    implicitHeight: 68
                                    radius: 16
                                    color: modelData.bg
                                    border.width: active ? 2 : 1.5
                                    border.color: active ? settingsSheet.theme.primary : modelData.border

                                    ColumnLayout {
                                        anchors.fill: parent
                                        anchors.margins: 12

                                        M3Icon {
                                            name: modelData.dark ? "moon" : "sun"
                                            iconColor: modelData.fg
                                            width: 15
                                            height: 15
                                            opacity: 0.85
                                        }

                                        Item { Layout.fillHeight: true }

                                        Text {
                                            text: modelData.label
                                            color: modelData.fg
                                            font.pixelSize: 12
                                            font.weight: Font.DemiBold
                                            elide: Text.ElideRight
                                            Layout.fillWidth: true
                                        }
                                    }

                                    MouseArea {
                                        anchors.fill: parent
                                        cursorShape: Qt.PointingHandCursor
                                        onClicked: {
                                            settingsSheet.settings.paperTheme = modelData.id
                                            ThemeManager.themeMode = modelData.dark ? "dark" : "light"
                                        }
                                    }
                                }
                            }
                        }
                    }

                    // Qt 6 Desktop / Linux Interface Style Controls (hidden on Android)
                    ColumnLayout {
                        visible: ThemeManager.desktopEnvironment !== "android"
                        Layout.fillWidth: true
                        spacing: 10

                        ColumnLayout {
                            Layout.fillWidth: true
                            spacing: 2

                            Text {
                                text: qsTr("Interface Style")
                                color: settingsSheet.theme.textPrimary
                                font.pixelSize: 14
                                font.weight: Font.DemiBold
                            }

                            Text {
                                text: qsTr("Desktop: %1 · Active style: %2")
                                    .arg(ThemeManager.desktopEnvironment)
                                    .arg(ThemeManager.activeStyle)
                                color: settingsSheet.theme.textSecondary
                                font.pixelSize: 12
                            }
                        }

                        // Style Override Selector
                        Flow {
                            Layout.fillWidth: true
                            spacing: 8
                            enabled: !ThemeManager.forceMaterial
                            opacity: ThemeManager.forceMaterial ? 0.5 : 1.0

                            Repeater {
                                model: ["auto"].concat(ThemeManager.availableStyles)

                                delegate: Rectangle {
                                    required property string modelData
                                    readonly property bool selected: ThemeManager.styleOverride === modelData
                                    implicitWidth: styleChipLbl.implicitWidth + 24
                                    implicitHeight: 38
                                    radius: 19
                                    color: selected ? settingsSheet.theme.primaryContainer : settingsSheet.theme.surfaceLow
                                    border.width: selected ? 1.5 : 1
                                    border.color: selected ? settingsSheet.theme.primary : settingsSheet.theme.outlineVariant

                                    Text {
                                        id: styleChipLbl
                                        anchors.centerIn: parent
                                        text: modelData === "auto" ? qsTr("Auto") : modelData
                                        color: selected ? settingsSheet.theme.textOnPrimaryContainer : settingsSheet.theme.textPrimary
                                        font.pixelSize: 12
                                        font.weight: selected ? Font.DemiBold : Font.Medium
                                    }

                                    MouseArea {
                                        anchors.fill: parent
                                        cursorShape: Qt.PointingHandCursor
                                        onClicked: ThemeManager.styleOverride = modelData
                                    }
                                }
                            }
                        }

                        // Force Material Theme Toggle
                        Rectangle {
                            Layout.fillWidth: true
                            implicitHeight: forceMatRow.implicitHeight + 8
                            radius: 20
                            color: settingsSheet.theme.surfaceLow
                            border.width: 1
                            border.color: settingsSheet.theme.outlineVariant

                            ColumnLayout {
                                id: forceMatRow
                                anchors.left: parent.left
                                anchors.right: parent.right
                                anchors.top: parent.top
                                anchors.leftMargin: 16
                                anchors.rightMargin: 16
                                anchors.topMargin: 4

                                M3SwitchRow {
                                    theme: settingsSheet.theme
                                    label: qsTr("Force Material Theme")
                                    description: qsTr("Always use the Material Qt Quick Controls style regardless of desktop environment.")
                                    checked: ThemeManager.forceMaterial
                                    showDivider: false
                                    onToggled: function(nextVal) {
                                        ThemeManager.forceMaterial = nextVal
                                    }
                                }
                            }
                        }

                        // Restart Notice Banner
                        Rectangle {
                            visible: ThemeManager.restartRequired
                            Layout.fillWidth: true
                            implicitHeight: restartLbl.implicitHeight + 20
                            radius: 14
                            color: settingsSheet.theme.primaryContainer
                            border.width: 1
                            border.color: settingsSheet.theme.primary

                            Text {
                                id: restartLbl
                                anchors.fill: parent
                                anchors.margins: 10
                                text: qsTr("Restart Pustak Reader to apply the new interface style.")
                                color: settingsSheet.theme.textOnPrimaryContainer
                                font.pixelSize: 12
                                font.weight: Font.Medium
                                wrapMode: Text.WordWrap
                            }
                        }
                    }
                }

                // === TAB 2: FONTS ===
                ColumnLayout {
                    visible: settingsSheet.activeTab === "typography"
                    Layout.fillWidth: true
                    spacing: 16

                    Text {
                        text: qsTr("Reading Typeface")
                        color: settingsSheet.theme.textPrimary
                        font.pixelSize: 14
                        font.weight: Font.DemiBold
                    }

                    GridLayout {
                        Layout.fillWidth: true
                        columns: settingsSheet.isMobile ? 1 : 2
                        columnSpacing: 10
                        rowSpacing: 10

                        Repeater {
                            model: [
                                { id: "lora", label: "Lora Serif", fam: "serif" },
                                { id: "source", label: "Source Serif 4", fam: "serif" },
                                { id: "sans", label: "Plus Jakarta Sans", fam: "sans-serif" },
                                { id: "mono", label: "JetBrains Mono", fam: "monospace" }
                            ]

                            delegate: Rectangle {
                                required property var modelData
                                readonly property bool active: settingsSheet.settings.fontFamily === modelData.id
                                Layout.fillWidth: true
                                implicitHeight: 48
                                radius: 16
                                color: active ? settingsSheet.theme.primaryContainer : settingsSheet.theme.surfaceLow
                                border.width: active ? 1.5 : 1
                                border.color: active ? settingsSheet.theme.primary : settingsSheet.theme.outlineVariant

                                RowLayout {
                                    anchors.fill: parent
                                    anchors.leftMargin: 16
                                    anchors.rightMargin: 16

                                    Text {
                                        text: modelData.label
                                        color: active ? settingsSheet.theme.textOnPrimaryContainer : settingsSheet.theme.textPrimary
                                        font.family: modelData.fam
                                        font.pixelSize: 14
                                        font.weight: Font.DemiBold
                                        Layout.fillWidth: true
                                    }

                                    Text {
                                        text: "Aa"
                                        color: active ? settingsSheet.theme.textOnPrimaryContainer : settingsSheet.theme.textSecondary
                                        font.family: modelData.fam
                                        font.pixelSize: 16
                                    }
                                }

                                MouseArea {
                                    anchors.fill: parent
                                    cursorShape: Qt.PointingHandCursor
                                    onClicked: settingsSheet.settings.fontFamily = modelData.id
                                }
                            }
                        }
                    }

                    // Font size & Line spacing sliders
                    Rectangle {
                        Layout.fillWidth: true
                        implicitHeight: sliderCol.implicitHeight + 28
                        radius: 20
                        color: settingsSheet.theme.surfaceLow

                        ColumnLayout {
                            id: sliderCol
                            anchors.left: parent.left
                            anchors.right: parent.right
                            anchors.top: parent.top
                            anchors.margins: 16
                            spacing: 12

                            RowLayout {
                                Layout.fillWidth: true
                                Text { text: qsTr("Font size"); color: settingsSheet.theme.textPrimary; font.pixelSize: 13; font.weight: Font.Medium; Layout.fillWidth: true }
                                Text { text: Math.round(Number(settingsSheet.settings.fontSize)) + "px"; color: settingsSheet.theme.textPrimary; font.pixelSize: 13; font.weight: Font.DemiBold }
                            }

                            Slider {
                                Layout.fillWidth: true
                                from: 14
                                to: 26
                                stepSize: 1
                                value: Number(settingsSheet.settings.fontSize)
                                onMoved: settingsSheet.settings.fontSize = Math.round(value)
                            }

                            RowLayout {
                                Layout.fillWidth: true
                                Text { text: qsTr("Line spacing"); color: settingsSheet.theme.textPrimary; font.pixelSize: 13; font.weight: Font.Medium; Layout.fillWidth: true }
                                Text { text: Number(settingsSheet.settings.lineHeight).toFixed(2); color: settingsSheet.theme.textPrimary; font.pixelSize: 13; font.weight: Font.DemiBold }
                            }

                            Slider {
                                Layout.fillWidth: true
                                from: 1.35
                                to: 2.15
                                stepSize: 0.05
                                value: Number(settingsSheet.settings.lineHeight)
                                onMoved: settingsSheet.settings.lineHeight = value
                            }
                        }
                    }

                    // Text Alignment
                    RowLayout {
                        Layout.fillWidth: true

                        Text {
                            text: qsTr("Text alignment")
                            color: settingsSheet.theme.textPrimary
                            font.pixelSize: 14
                            font.weight: Font.DemiBold
                            Layout.fillWidth: true
                        }

                        Rectangle {
                            implicitWidth: 196
                            implicitHeight: 40
                            radius: 20
                            color: settingsSheet.theme.surfaceLow
                            border.width: 1
                            border.color: settingsSheet.theme.outlineVariant

                            RowLayout {
                                anchors.fill: parent
                                anchors.margins: 3
                                spacing: 2

                                Repeater {
                                    model: [
                                        { id: "left", label: qsTr("Left aligned") },
                                        { id: "justify", label: qsTr("Justified") }
                                    ]
                                    delegate: Rectangle {
                                        required property var modelData
                                        readonly property bool sel: settingsSheet.settings.textAlign === modelData.id
                                        Layout.fillWidth: true
                                        Layout.fillHeight: true
                                        radius: 17
                                        color: sel ? settingsSheet.theme.secondaryContainer : "transparent"
                                        Text {
                                            anchors.centerIn: parent
                                            text: modelData.label
                                            color: sel ? settingsSheet.theme.textOnSecondaryContainer : settingsSheet.theme.textSecondary
                                            font.pixelSize: 12
                                            font.weight: sel ? Font.DemiBold : Font.Medium
                                        }
                                        MouseArea {
                                            anchors.fill: parent
                                            onClicked: settingsSheet.settings.textAlign = modelData.id
                                        }
                                    }
                                }
                            }
                        }
                    }

                    // Live Reading Preview
                    Rectangle {
                        Layout.fillWidth: true
                        implicitHeight: samplePreviewText.implicitHeight + 36
                        radius: 18
                        color: settingsSheet.theme.paperBackground
                        border.width: 1
                        border.color: settingsSheet.theme.paperBorder

                        Text {
                            id: samplePreviewText
                            anchors.fill: parent
                            anchors.margins: 18
                            text: qsTr("Every memorable room begins long before its four walls are measured. It begins at the threshold where exterior glare yields to tempered interior calm.")
                            color: settingsSheet.theme.paperForeground
                            font.family: settingsSheet.settings.fontFamily === "sans" ? "sans-serif" : (settingsSheet.settings.fontFamily === "mono" ? "monospace" : "serif")
                            font.pixelSize: settingsSheet.settings.fontSize
                            lineHeight: settingsSheet.settings.lineHeight
                            horizontalAlignment: settingsSheet.settings.textAlign === "justify" ? Text.AlignJustify : Text.AlignLeft
                            wrapMode: Text.WordWrap
                        }
                    }
                }

                // === TAB 3: LAYOUT ===
                ColumnLayout {
                    visible: settingsSheet.activeTab === "layout"
                    Layout.fillWidth: true
                    spacing: 16

                    Rectangle {
                        Layout.fillWidth: true
                        implicitHeight: laySwitchCol.implicitHeight + 8
                        radius: 20
                        color: settingsSheet.theme.surfaceLow

                        ColumnLayout {
                            id: laySwitchCol
                            anchors.left: parent.left
                            anchors.right: parent.right
                            anchors.top: parent.top
                            anchors.leftMargin: 16
                            anchors.rightMargin: 16
                            anchors.topMargin: 4
                            spacing: 0

                            M3SwitchRow {
                                theme: settingsSheet.theme
                                label: qsTr("Page change animation")
                                description: qsTr("Smooth animated transitions when turning pages. Turn off for instant page swaps.")
                                checked: settingsSheet.settings.pageAnimationEnabled
                                onToggled: function(v) { settingsSheet.settings.pageAnimationEnabled = v }
                            }

                            M3SwitchRow {
                                theme: settingsSheet.theme
                                label: qsTr("Page swipe animation (phone & touch)")
                                description: qsTr("Swipe left or right to peel and turn pages interactively on phones.")
                                checked: settingsSheet.settings.swipePageTurnEnabled
                                onToggled: function(v) { settingsSheet.settings.swipePageTurnEnabled = v }
                            }

                            M3SwitchRow {
                                theme: settingsSheet.theme
                                label: qsTr("Auto 2-page view by window shape")
                                description: qsTr("Uses 2-page spread on wide landscape windows and 1-page view on portrait screens.")
                                checked: settingsSheet.settings.autoTwoPageByShape
                                onToggled: function(v) { settingsSheet.settings.autoTwoPageByShape = v }
                            }

                            M3SwitchRow {
                                theme: settingsSheet.theme
                                label: qsTr("Direct PDF rendering")
                                description: qsTr("Renders PDF pages directly with original layout, fonts, and images. Turn off to read PDFs as reflowable text.")
                                checked: settingsSheet.settings.directPdfRendering
                                showDivider: false
                                onToggled: function(v) { settingsSheet.settings.directPdfRendering = v }
                            }
                        }
                    }

                    // Animation style
                    ColumnLayout {
                        visible: settingsSheet.settings.pageAnimationEnabled
                        Layout.fillWidth: true
                        spacing: 8

                        Text { text: qsTr("Animation style"); color: settingsSheet.theme.textPrimary; font.pixelSize: 14; font.weight: Font.DemiBold }

                        RowLayout {
                            Layout.fillWidth: true
                            spacing: 8

                            Repeater {
                                model: [
                                    { id: "curl", label: qsTr("3D Page Curl") },
                                    { id: "slide", label: qsTr("Smooth Slide") },
                                    { id: "fade", label: qsTr("Crossfade") }
                                ]
                                delegate: Rectangle {
                                    required property var modelData
                                    readonly property bool sel: settingsSheet.settings.pageAnimationStyle === modelData.id
                                    Layout.fillWidth: true
                                    implicitHeight: 44
                                    radius: 16
                                    color: sel ? settingsSheet.theme.primaryContainer : settingsSheet.theme.surfaceLow
                                    border.width: sel ? 1.5 : 1
                                    border.color: sel ? settingsSheet.theme.primary : settingsSheet.theme.outlineVariant

                                    Text {
                                        anchors.centerIn: parent
                                        text: modelData.label
                                        color: sel ? settingsSheet.theme.textOnPrimaryContainer : settingsSheet.theme.textPrimary
                                        font.pixelSize: 12
                                        font.weight: sel ? Font.DemiBold : Font.Medium
                                    }

                                    MouseArea {
                                        anchors.fill: parent
                                        onClicked: settingsSheet.settings.pageAnimationStyle = modelData.id
                                    }
                                }
                            }
                        }
                    }

                    // Fixed layout when auto 2-page is off
                    ColumnLayout {
                        visible: !settingsSheet.settings.autoTwoPageByShape
                        Layout.fillWidth: true
                        spacing: 8

                        Text { text: qsTr("Fixed page layout"); color: settingsSheet.theme.textPrimary; font.pixelSize: 14; font.weight: Font.DemiBold }

                        RowLayout {
                            Layout.fillWidth: true
                            spacing: 8

                            Repeater {
                                model: [
                                    { forceTwo: false, label: qsTr("Always 1-Page View") },
                                    { forceTwo: true, label: qsTr("Always 2-Page Spread") }
                                ]
                                delegate: Rectangle {
                                    required property var modelData
                                    readonly property bool sel: settingsSheet.settings.forceTwoPage === modelData.forceTwo
                                    Layout.fillWidth: true
                                    implicitHeight: 44
                                    radius: 16
                                    color: sel ? settingsSheet.theme.primaryContainer : settingsSheet.theme.surfaceLow
                                    border.width: sel ? 1.5 : 1
                                    border.color: sel ? settingsSheet.theme.primary : settingsSheet.theme.outlineVariant

                                    Text {
                                        anchors.centerIn: parent
                                        text: modelData.label
                                        color: sel ? settingsSheet.theme.textOnPrimaryContainer : settingsSheet.theme.textPrimary
                                        font.pixelSize: 12
                                        font.weight: sel ? Font.DemiBold : Font.Medium
                                    }

                                    MouseArea {
                                        anchors.fill: parent
                                        onClicked: settingsSheet.settings.forceTwoPage = modelData.forceTwo
                                    }
                                }
                            }
                        }
                    }

                    // Page Margins
                    ColumnLayout {
                        Layout.fillWidth: true
                        spacing: 8

                        Text { text: qsTr("Page margins"); color: settingsSheet.theme.textPrimary; font.pixelSize: 14; font.weight: Font.DemiBold }

                        RowLayout {
                            Layout.fillWidth: true
                            spacing: 8

                            Repeater {
                                model: [
                                    { id: "compact", label: qsTr("Compact") },
                                    { id: "standard", label: qsTr("Standard") },
                                    { id: "wide", label: qsTr("Generous") }
                                ]
                                delegate: Rectangle {
                                    required property var modelData
                                    readonly property bool sel: settingsSheet.settings.pageMargins === modelData.id
                                    Layout.fillWidth: true
                                    implicitHeight: 44
                                    radius: 16
                                    color: sel ? settingsSheet.theme.primaryContainer : settingsSheet.theme.surfaceLow
                                    border.width: sel ? 1.5 : 1
                                    border.color: sel ? settingsSheet.theme.primary : settingsSheet.theme.outlineVariant

                                    Text {
                                        anchors.centerIn: parent
                                        text: modelData.label
                                        color: sel ? settingsSheet.theme.textOnPrimaryContainer : settingsSheet.theme.textPrimary
                                        font.pixelSize: 12
                                        font.weight: sel ? Font.DemiBold : Font.Medium
                                    }

                                    MouseArea {
                                        anchors.fill: parent
                                        onClicked: settingsSheet.settings.pageMargins = modelData.id
                                    }
                                }
                            }
                        }
                    }

                    // Library books per row (small screen)
                    ColumnLayout {
                        Layout.fillWidth: true
                        spacing: 8

                        Text { text: qsTr("Library books per row (small screen)"); color: settingsSheet.theme.textPrimary; font.pixelSize: 14; font.weight: Font.DemiBold }

                        RowLayout {
                            Layout.fillWidth: true
                            spacing: 8

                            Repeater {
                                model: [1, 2, 3, 4]
                                delegate: Rectangle {
                                    required property int modelData
                                    readonly property bool sel: settingsSheet.settings.mobileBooksPerRow === modelData
                                    Layout.fillWidth: true
                                    implicitHeight: 44
                                    radius: 16
                                    color: sel ? settingsSheet.theme.primaryContainer : settingsSheet.theme.surfaceLow
                                    border.width: sel ? 1.5 : 1
                                    border.color: sel ? settingsSheet.theme.primary : settingsSheet.theme.outlineVariant

                                    Text {
                                        anchors.centerIn: parent
                                        text: modelData === 1 ? qsTr("1 book") : qsTr("%1 books").arg(modelData)
                                        color: sel ? settingsSheet.theme.textOnPrimaryContainer : settingsSheet.theme.textPrimary
                                        font.pixelSize: 12
                                        font.weight: sel ? Font.DemiBold : Font.Medium
                                    }

                                    MouseArea {
                                        anchors.fill: parent
                                        onClicked: settingsSheet.settings.mobileBooksPerRow = modelData
                                    }
                                }
                            }
                        }
                    }
                }

                // === TAB 4: OFFLINE TEXT-TO-SPEECH (TTS) ===
                ColumnLayout {
                    visible: settingsSheet.activeTab === "tts"
                    Layout.fillWidth: true
                    spacing: 16

                    // Offline Privacy Callout
                    Rectangle {
                        Layout.fillWidth: true
                        implicitHeight: ttsPrivacyRow.implicitHeight + 24
                        radius: 18
                        color: settingsSheet.theme.primaryContainer
                        border.width: 1
                        border.color: settingsSheet.theme.primary

                        RowLayout {
                            id: ttsPrivacyRow
                            anchors.fill: parent
                            anchors.margins: 12
                            spacing: 10

                            M3Icon {
                                name: "shield"
                                iconColor: settingsSheet.theme.textOnPrimaryContainer
                                width: 20
                                height: 20
                                Layout.alignment: Qt.AlignTop
                            }

                            ColumnLayout {
                                Layout.fillWidth: true
                                Layout.minimumWidth: 0
                                spacing: 3

                                Text {
                                    text: qsTr("100% Offline — No audio leaves this device")
                                    color: settingsSheet.theme.textOnPrimaryContainer
                                    font.pixelSize: 13
                                    font.weight: Font.DemiBold
                                    wrapMode: Text.WordWrap
                                    Layout.fillWidth: true
                                }

                                Text {
                                    text: qsTr("Speech synthesis runs strictly on your device using Android / OS built-in TTS by default, or local Piper and Kokoro neural models. PDF pages use the built-in local text extractor.")
                                    color: settingsSheet.theme.textOnPrimaryContainer
                                    opacity: 0.85
                                    font.pixelSize: 11
                                    lineHeight: 1.35
                                    wrapMode: Text.WordWrap
                                    Layout.fillWidth: true
                                }
                            }
                        }
                    }

                    // Voice Model Selector
                    ColumnLayout {
                        Layout.fillWidth: true
                        spacing: 8

                        Text {
                            text: qsTr("Voice Model")
                            color: settingsSheet.theme.textPrimary
                            font.pixelSize: 14
                            font.weight: Font.DemiBold
                        }

                        Repeater {
                            model: [
                                {
                                    id: "system",
                                    name: qsTr("Android / OS Built-in TTS"),
                                    badge: qsTr("Default"),
                                    desc: qsTr("Uses your device’s native offline speech synthesizer with zero extra downloads.")
                                },
                                {
                                    id: "piper",
                                    name: qsTr("Piper Neural (Offline)"),
                                    badge: qsTr("Fast Neural"),
                                    desc: qsTr("Fast on-device VITS neural voice models stored locally in %1/piper.").arg(ttsManager.modelsDirectory)
                                },
                                {
                                    id: "kokoro",
                                    name: qsTr("Kokoro-82M (Offline)"),
                                    badge: qsTr("Studio Neural"),
                                    desc: qsTr("Expressive 82M on-device neural voice models stored locally in %1/kokoro.").arg(ttsManager.modelsDirectory)
                                }
                            ]

                            delegate: Rectangle {
                                required property var modelData
                                readonly property bool sel: settingsSheet.settings.ttsEngine === modelData.id
                                Layout.fillWidth: true
                                implicitHeight: engCol.implicitHeight + 22
                                radius: 18
                                color: sel ? settingsSheet.theme.secondaryContainer : settingsSheet.theme.surfaceLow
                                border.width: sel ? 1.5 : 1
                                border.color: sel ? settingsSheet.theme.primary : settingsSheet.theme.outlineVariant

                                Column {
                                    id: engCol
                                    anchors.left: parent.left
                                    anchors.right: parent.right
                                    anchors.verticalCenter: parent.verticalCenter
                                    anchors.leftMargin: 12
                                    anchors.rightMargin: 12
                                    spacing: 4

                                    RowLayout {
                                        width: parent.width
                                        spacing: 6

                                        Text {
                                            text: modelData.name
                                            color: sel ? settingsSheet.theme.textOnSecondaryContainer : settingsSheet.theme.textPrimary
                                            font.pixelSize: 13
                                            font.weight: Font.DemiBold
                                            elide: Text.ElideRight
                                            Layout.maximumWidth: Math.max(80, engCol.width - badgeBox.implicitWidth - 30)
                                        }

                                        Rectangle {
                                            id: badgeBox
                                            Layout.preferredWidth: badgeLbl.implicitWidth + 12
                                            Layout.preferredHeight: 20
                                            implicitWidth: badgeLbl.implicitWidth + 12
                                            implicitHeight: 20
                                            radius: 10
                                            color: modelData.id === "system" ? settingsSheet.theme.primary : settingsSheet.theme.surfaceHighest

                                            Text {
                                                id: badgeLbl
                                                anchors.centerIn: parent
                                                text: modelData.badge
                                                color: modelData.id === "system" ? settingsSheet.theme.textOnPrimary : settingsSheet.theme.textSecondary
                                                font.pixelSize: 10
                                                font.weight: Font.DemiBold
                                            }
                                        }

                                        Item { Layout.fillWidth: true; Layout.minimumWidth: 0 }

                                        M3Icon {
                                            visible: sel
                                            name: "check"
                                            iconColor: settingsSheet.theme.primary
                                            Layout.preferredWidth: 16
                                            Layout.preferredHeight: 16
                                            width: 16
                                            height: 16
                                        }
                                    }

                                    Text {
                                        width: parent.width
                                        text: modelData.desc
                                        color: sel ? settingsSheet.theme.textOnSecondaryContainer : settingsSheet.theme.textSecondary
                                        opacity: 0.88
                                        font.pixelSize: 11
                                        lineHeight: 1.3
                                        wrapMode: Text.Wrap
                                    }
                                }

                                MouseArea {
                                    anchors.fill: parent
                                    cursorShape: Qt.PointingHandCursor
                                    onClicked: {
                                        settingsSheet.settings.ttsEngine = modelData.id
                                        settingsSheet.settings.ttsConfigured = true
                                        if (modelData.id === "system") {
                                            settingsSheet.settings.ttsVoiceId = ""
                                        } else if (modelData.id === "piper") {
                                            settingsSheet.settings.ttsVoiceId = "piper:en_US-lessac-medium"
                                        } else {
                                            settingsSheet.settings.ttsVoiceId = "kokoro:af_heart"
                                        }
                                    }
                                }
                            }
                        }

                        // Offline Model Download & Status Card (Piper / Kokoro)
                        Rectangle {
                            id: settingsDownloadCard
                            visible: settingsSheet.settings.ttsEngine !== "system"
                            readonly property string activeEng: settingsSheet.settings.ttsEngine
                            readonly property string activeVoice: settingsSheet.settings.ttsVoiceId
                            readonly property bool isInstalled: ttsManager.modelsRevision >= 0 && ttsManager.isModelInstalled(activeEng, activeVoice)
                            readonly property bool isDownloadingThis: ttsManager.downloading && ttsManager.downloadingEngine === activeEng
                            Layout.fillWidth: true
                            implicitHeight: settingsDownloadCol.implicitHeight + 24
                            radius: 18
                            color: settingsSheet.theme.surfaceLow
                            border.width: 1
                            border.color: settingsSheet.theme.outlineVariant

                            Column {
                                id: settingsDownloadCol
                                anchors.left: parent.left
                                anchors.right: parent.right
                                anchors.verticalCenter: parent.verticalCenter
                                anchors.leftMargin: 12
                                anchors.rightMargin: 12
                                spacing: 8

                                // Installed state
                                RowLayout {
                                    visible: settingsDownloadCard.isInstalled && !settingsDownloadCard.isDownloadingThis
                                    width: parent.width
                                    spacing: 8

                                    M3Icon {
                                        name: "check"
                                        iconColor: settingsSheet.theme.primary
                                        Layout.preferredWidth: 16
                                        Layout.preferredHeight: 16
                                        width: 16
                                        height: 16
                                    }

                                    ColumnLayout {
                                        Layout.fillWidth: true
                                        Layout.minimumWidth: 0
                                        spacing: 2
                                        Text {
                                            Layout.fillWidth: true
                                            text: qsTr("Downloaded · Ready offline")
                                            color: settingsSheet.theme.textPrimary
                                            font.pixelSize: 12
                                            font.weight: Font.DemiBold
                                            wrapMode: Text.WordWrap
                                        }
                                        Text {
                                            Layout.fillWidth: true
                                            text: ttsManager.modelsRevision >= 0 ? ttsManager.modelFileName(settingsDownloadCard.activeEng, settingsDownloadCard.activeVoice) : ""
                                            color: settingsSheet.theme.textSecondary
                                            font.pixelSize: 11
                                            elide: Text.ElideMiddle
                                        }
                                    }

                                    Rectangle {
                                        Layout.preferredWidth: 36
                                        Layout.preferredHeight: 36
                                        implicitWidth: 36
                                        implicitHeight: 36
                                        radius: 18
                                        color: settingsSheet.theme.surfaceContainer
                                        M3Icon { anchors.centerIn: parent; name: "trash"; iconColor: settingsSheet.theme.textSecondary; width: 15; height: 15 }
                                        MouseArea {
                                            anchors.fill: parent
                                            cursorShape: Qt.PointingHandCursor
                                            onClicked: ttsManager.deleteDownloadedModel(settingsDownloadCard.activeEng, settingsDownloadCard.activeVoice)
                                        }
                                    }
                                }

                                // Downloading state
                                Column {
                                    visible: settingsDownloadCard.isDownloadingThis
                                    width: parent.width
                                    spacing: 6

                                    RowLayout {
                                        width: parent.width
                                        spacing: 8
                                        Text {
                                            Layout.fillWidth: true
                                            Layout.minimumWidth: 0
                                            text: ttsManager.downloadStatus.length > 0 ? ttsManager.downloadStatus : qsTr("Downloading model…")
                                            color: settingsSheet.theme.textPrimary
                                            font.pixelSize: 12
                                            font.weight: Font.DemiBold
                                            elide: Text.ElideRight
                                        }
                                        Rectangle {
                                            Layout.preferredWidth: settingsCancelDlTxt.implicitWidth + 16
                                            Layout.preferredHeight: 28
                                            implicitWidth: settingsCancelDlTxt.implicitWidth + 16
                                            implicitHeight: 28
                                            radius: 14
                                            color: settingsSheet.theme.surfaceContainer
                                            Text {
                                                id: settingsCancelDlTxt
                                                anchors.centerIn: parent
                                                text: qsTr("Cancel")
                                                color: settingsSheet.theme.textSecondary
                                                font.pixelSize: 11
                                                font.weight: Font.DemiBold
                                            }
                                            MouseArea {
                                                anchors.fill: parent
                                                cursorShape: Qt.PointingHandCursor
                                                onClicked: ttsManager.cancelModelDownload()
                                            }
                                        }
                                    }

                                    Rectangle {
                                        width: parent.width
                                        height: 7
                                        radius: 3.5
                                        color: settingsSheet.theme.surfaceHighest
                                        clip: true
                                        Rectangle {
                                            height: parent.height
                                            radius: 3.5
                                            width: parent.width * Math.max(0.04, Math.min(1.0, ttsManager.downloadProgress))
                                            color: settingsSheet.theme.primary
                                        }
                                    }
                                }

                                // Not downloaded yet -> Download Model button
                                Column {
                                    visible: !settingsDownloadCard.isInstalled && !settingsDownloadCard.isDownloadingThis
                                    width: parent.width
                                    spacing: 8

                                    Text {
                                        width: parent.width
                                        text: qsTr("Offline model not downloaded (%1)").arg(ttsManager.modelSizeLabel(settingsDownloadCard.activeEng, settingsDownloadCard.activeVoice))
                                        color: settingsSheet.theme.textPrimary
                                        font.pixelSize: 12
                                        font.weight: Font.DemiBold
                                        wrapMode: Text.WordWrap
                                    }

                                    Text {
                                        width: parent.width
                                        text: qsTr("Download once to store locally on this device — runs 100% offline afterward.")
                                        color: settingsSheet.theme.textSecondary
                                        font.pixelSize: 11
                                        wrapMode: Text.WordWrap
                                    }

                                    Rectangle {
                                        implicitWidth: Math.min(parent.width, settingsDlBtnRow.implicitWidth + 28)
                                        implicitHeight: 38
                                        radius: 19
                                        color: settingsSheet.theme.primary

                                        Row {
                                            id: settingsDlBtnRow
                                            anchors.centerIn: parent
                                            spacing: 6
                                            M3Icon {
                                                name: "download"
                                                iconColor: settingsSheet.theme.textOnPrimary
                                                width: 15
                                                height: 15
                                                anchors.verticalCenter: parent.verticalCenter
                                            }
                                            Text {
                                                text: qsTr("Download Model (%1)").arg(ttsManager.modelSizeLabel(settingsDownloadCard.activeEng, settingsDownloadCard.activeVoice))
                                                color: settingsSheet.theme.textOnPrimary
                                                font.pixelSize: 12
                                                font.weight: Font.DemiBold
                                                anchors.verticalCenter: parent.verticalCenter
                                            }
                                        }

                                        MouseArea {
                                            anchors.fill: parent
                                            cursorShape: Qt.PointingHandCursor
                                            onClicked: ttsManager.downloadModel(settingsDownloadCard.activeEng, settingsDownloadCard.activeVoice)
                                        }
                                    }
                                }

                                Text {
                                    visible: ttsManager.downloadError.length > 0 && !settingsDownloadCard.isDownloadingThis
                                    width: parent.width
                                    text: ttsManager.downloadError
                                    color: settingsSheet.theme.textError
                                    font.pixelSize: 11
                                    wrapMode: Text.WordWrap
                                }
                            }
                        }
                    }

                    // Reading Speed (0.75x - 2.0x)
                    ColumnLayout {
                        Layout.fillWidth: true
                        spacing: 6

                        RowLayout {
                            Layout.fillWidth: true
                            Text {
                                text: qsTr("Reading speed")
                                color: settingsSheet.theme.textPrimary
                                font.pixelSize: 14
                                font.weight: Font.DemiBold
                                Layout.fillWidth: true
                            }
                            Text {
                                text: Number(settingsSheet.settings.ttsRate).toFixed(2).replace(/\.?0+$/, function(m) { return m === ".00" ? ".0" : ""; }) + "×"
                                color: settingsSheet.theme.primary
                                font.pixelSize: 13
                                font.weight: Font.DemiBold
                            }
                        }

                        Slider {
                            Layout.fillWidth: true
                            from: 0.75
                            to: 2.0
                            stepSize: 0.05
                            value: Number(settingsSheet.settings.ttsRate)
                            onMoved: {
                                var rounded = Math.round(value * 20) / 20
                                settingsSheet.settings.ttsRate = rounded
                                ttsManager.updateRate(rounded)
                            }
                        }

                        RowLayout {
                            Layout.fillWidth: true
                            Text { text: "0.75×"; color: settingsSheet.theme.textSecondary; font.pixelSize: 11 }
                            Item { Layout.fillWidth: true }
                            Text { text: "1.0×"; color: settingsSheet.theme.textSecondary; font.pixelSize: 11 }
                            Item { Layout.fillWidth: true }
                            Text { text: "1.5×"; color: settingsSheet.theme.textSecondary; font.pixelSize: 11 }
                            Item { Layout.fillWidth: true }
                            Text { text: "2.0×"; color: settingsSheet.theme.textSecondary; font.pixelSize: 11 }
                        }
                    }

                    // Auto-advance & Reset setup
                    Rectangle {
                        Layout.fillWidth: true
                        implicitHeight: ttsSwitchCol.implicitHeight + 8
                        radius: 20
                        color: settingsSheet.theme.surfaceLow

                        ColumnLayout {
                            id: ttsSwitchCol
                            anchors.left: parent.left
                            anchors.right: parent.right
                            anchors.top: parent.top
                            anchors.leftMargin: 16
                            anchors.rightMargin: 16
                            anchors.topMargin: 4
                            spacing: 0

                            M3SwitchRow {
                                theme: settingsSheet.theme
                                label: qsTr("Continuous auto-advance")
                                description: qsTr("Automatically turn to the next page and continue reading aloud when a page finishes.")
                                checked: settingsSheet.settings.ttsAutoAdvance
                                onToggled: function(v) { settingsSheet.settings.ttsAutoAdvance = v }
                            }

                            M3SwitchRow {
                                theme: settingsSheet.theme
                                label: qsTr("Skip initial setup popup")
                                description: qsTr("Turn off to show the offline voice setup popup again when tapping the reader TTS button.")
                                checked: settingsSheet.settings.ttsConfigured
                                showDivider: false
                                onToggled: function(v) { settingsSheet.settings.ttsConfigured = v }
                            }
                        }
                    }
                }

                // === TAB 5: ABOUT (4-row clickable column expanding full-page) ===
                Rectangle {
                    visible: settingsSheet.activeTab === "about"
                    Layout.fillWidth: true
                    implicitHeight: aboutCol.implicitHeight
                    radius: 20
                    color: settingsSheet.theme.surfaceLow
                    clip: true

                    ColumnLayout {
                        id: aboutCol
                        width: parent.width
                        spacing: 0

                        Repeater {
                            model: [
                                { id: "storage", heading: qsTr("Storage Policy"), subtitle: qsTr("Linux copies to ~/Documents/PustakReader/Books; Android uses app storage.") },
                                { id: "app", heading: qsTr("About Pustak Reader"), subtitle: qsTr("Cross-platform Material 3 ebook reader for EPUB, MOBI, and PDF.") },
                                { id: "license", heading: qsTr("License"), subtitle: qsTr("GNU General Public License v3.0 (GPLv3)") },
                                { id: "sources", heading: qsTr("Sources"), subtitle: qsTr("Browse the Qt 6 / QML & C++ project architecture.") }
                            ]

                            delegate: Rectangle {
                                required property var modelData
                                required property int index
                                Layout.fillWidth: true
                                implicitHeight: Math.max(68, rowInner.implicitHeight + 24)
                                color: rowArea.pressed ? settingsSheet.theme.surfaceHigh : "transparent"

                                RowLayout {
                                    id: rowInner
                                    anchors.left: parent.left
                                    anchors.right: parent.right
                                    anchors.verticalCenter: parent.verticalCenter
                                    anchors.leftMargin: 16
                                    anchors.rightMargin: 14
                                    spacing: 12

                                    ColumnLayout {
                                        Layout.fillWidth: true
                                        spacing: 2

                                        Text {
                                            text: modelData.heading
                                            color: settingsSheet.theme.textPrimary
                                            font.pixelSize: 14
                                            font.weight: Font.DemiBold
                                            Layout.fillWidth: true
                                        }

                                        Text {
                                            text: modelData.subtitle
                                            color: settingsSheet.theme.textSecondary
                                            font.pixelSize: 12
                                            lineHeight: 1.3
                                            wrapMode: Text.WordWrap
                                            Layout.fillWidth: true
                                        }
                                    }

                                    M3Icon {
                                        name: "chevronRight"
                                        iconColor: settingsSheet.theme.textSecondary
                                        width: 16
                                        height: 16
                                    }
                                }

                                Rectangle {
                                    visible: index < 3
                                    anchors.left: parent.left
                                    anchors.right: parent.right
                                    anchors.bottom: parent.bottom
                                    height: 1
                                    color: settingsSheet.theme.outlineVariant
                                    opacity: 0.5
                                }

                                MouseArea {
                                    id: rowArea
                                    anchors.fill: parent
                                    cursorShape: Qt.PointingHandCursor
                                    onClicked: settingsSheet.openAboutDetail(modelData.id)
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
