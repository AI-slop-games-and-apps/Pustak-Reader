import QtQuick
import QtQuick.Controls
import QtQuick.Controls.Material
import QtQuick.Layouts
import QtCore

ApplicationWindow {
    id: root
    width: 1280
    height: 820
    visible: true
    title: qsTr("Pustak Reader")
    color: appTheme.surface

    property string activeSection: "library"
    property var activeBook: null

    Settings {
        id: appSettings
        property bool darkMode: false
        property bool followSystemPalette: false
        property bool warmNightFilter: false
        property string accentTheme: "sage"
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
    }

    ThemePalette {
        id: appTheme
        darkMode: appSettings.darkMode
        accentTheme: appSettings.accentTheme
        followSystemPalette: appSettings.followSystemPalette
        paperTheme: appSettings.paperTheme
    }

    Material.theme: appSettings.darkMode ? Material.Dark : Material.Light
    Material.primary: appTheme.primary
    Material.accent: appTheme.primary
    Material.background: appTheme.surface
    Material.foreground: appTheme.onSurface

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
