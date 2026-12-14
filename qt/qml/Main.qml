import QtQuick
import QtQuick.Controls
import QtQuick.Controls.Material
import QtQuick.Layouts
import QtCore
import PustakReader

ApplicationWindow {
    id: root
    width: 1280
    height: 820
    visible: true
    title: qsTr("Pustak Reader")
    color: ThemeManager.canvasColor

    property string activeSection: "library"
    property var activeBook: null
    property bool lastEffectiveDark: ThemeManager.effectiveDarkMode

    function alignPaperToDarkMode(isDark) {
        if (isDark) {
            if (appSettings.paperTheme !== "oled-black") {
                appSettings.paperTheme = "night-slate"
            }
        } else {
            if (appSettings.paperTheme === "night-slate" || appSettings.paperTheme === "oled-black") {
                appSettings.paperTheme = "alabaster"
            }
        }
    }

    Component.onCompleted: {
        alignPaperToDarkMode(ThemeManager.effectiveDarkMode)
    }

    Connections {
        target: ThemeManager
        function onThemeChanged() {
            var nowDark = ThemeManager.effectiveDarkMode
            if (nowDark !== root.lastEffectiveDark) {
                root.lastEffectiveDark = nowDark
                root.alignPaperToDarkMode(nowDark)
            }
        }
    }

    Settings {
        id: appSettings
        property bool warmNightFilter: false
        property string paperTheme: "alabaster"
        property string fontFamily: "lora"
        property int fontSize: 17
        property real lineHeight: 1.72
        property string textAlign: "left"
        property bool pageAnimationEnabled: true
        property string pageAnimationStyle: "curl"
        property bool swipePageTurnEnabled: true
        property bool autoTwoPageByShape: true
        property bool forceTwoPage: false
        property bool directPdfRendering: true
        property real readerZoom: 1.0
        property bool pdfPositionLocked: false
        property real pdfPanX: 0.0
        property real pdfPanY: 0.0
        property string pageMargins: "standard"
        property real brightness: 1.0
        property int mobileBooksPerRow: 1
        property bool ttsConfigured: false
        property string ttsEngine: "system"
        property string ttsVoiceId: ""
        property real ttsRate: 1.0
        property bool ttsAutoAdvance: true
    }

    ThemePalette {
        id: appTheme
        paperTheme: appSettings.paperTheme
    }

    Material.theme: ThemeManager.effectiveDarkMode ? Material.Dark : Material.Light
    Material.primary: ThemeManager.accentColor
    Material.accent: ThemeManager.accentColor
    Material.background: ThemeManager.canvasColor
    Material.foreground: ThemeManager.textPrimaryColor

    readonly property bool isTwoPageSpread: appSettings.autoTwoPageByShape
        ? (width >= 900 && (width / Math.max(height, 1)) >= 1.15)
        : appSettings.forceTwoPage

    ColumnLayout {
        anchors.fill: parent
        spacing: 0
        visible: root.activeBook === null

        TopAppBar {
            Layout.fillWidth: true
            theme: appTheme
            activeSection: root.activeSection
            noteCount: notesManager.count
            onSelectSection: function(sec) { root.activeSection = sec }
            onToggleDarkMode: ThemeManager.toggleDarkMode()
            onOpenSettings: settingsSheet.open()
        }

        LibraryView {
            visible: root.activeSection === "library"
            Layout.fillWidth: true
            Layout.fillHeight: true
            theme: appTheme
            settings: appSettings
            onOpenBook: function(bookData) {
                var fresh = (bookData && bookData.bookId) ? bookManager.getBookById(bookData.bookId) : null
                root.activeBook = (fresh && fresh.bookId) ? fresh : bookData
            }
        }

        NotesArchiveView {
            visible: root.activeSection === "notes"
            Layout.fillWidth: true
            Layout.fillHeight: true
            theme: appTheme
            onOpenBookAtPage: function(bookId, pageNumber) {
                bookManager.updateProgress(bookId, pageNumber)
                var b = bookManager.getBookById(bookId)
                if (b && b.bookId) {
                    root.activeBook = b
                }
            }
        }
    }

    Loader {
        anchors.fill: parent
        active: root.activeBook !== null
        sourceComponent: Component {
            BookReaderView {
                theme: appTheme
                settings: appSettings
                book: root.activeBook
                twoPageMode: root.isTwoPageSpread
                onBackRequested: root.activeBook = null
                onOpenSettings: settingsSheet.open()
            }
        }
    }

    SettingsSheet {
        id: settingsSheet
        theme: appTheme
        settings: appSettings
        onOpenAboutDetail: function(sectionId) {
            aboutDetailPage.section = sectionId
            aboutDetailPage.open()
        }
    }

    AboutDetailPage {
        id: aboutDetailPage
        theme: appTheme
        onBackRequested: aboutDetailPage.close()
        onCloseAllRequested: {
            aboutDetailPage.close()
            settingsSheet.close()
        }
    }
}
