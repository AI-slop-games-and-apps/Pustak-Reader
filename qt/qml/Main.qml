import QtQuick
import QtQuick.Controls
import QtQuick.Controls.Material
import QtCore

ApplicationWindow {
    id: root
    width: 1280
    height: 820
    visible: true
    title: qsTr("Pustak Reader")

    Settings {
        id: appSettings
        property bool darkMode: false
        property bool followSystemPalette: false
        property bool pageAnimationEnabled: true
        property bool swipePageTurnEnabled: true
        property bool autoTwoPageByShape: true
        property bool forceTwoPage: false
        property string readingFont: "Serif"
        property int fontSize: 17
        property real brightness: 1.0
        property color paperColor: "#FCFAF6"
        property int mobileBooksPerRow: 1
    }

    SystemPalette {
        id: systemPalette
        colorGroup: SystemPalette.Active
    }

    Material.theme: appSettings.darkMode ? Material.Dark : Material.Light
    Material.primary: appSettings.followSystemPalette ? systemPalette.accent : "#2F5D46"
    Material.accent: appSettings.followSystemPalette ? systemPalette.accent : "#2F5D46"

    readonly property bool isTwoPageSpread: appSettings.autoTwoPageByShape
        ? (width >= 900 && (width / Math.max(height, 1)) >= 1.15)
        : appSettings.forceTwoPage

    StackView {
        id: navStack
        anchors.fill: parent
        initialItem: LibraryView {
            booksPerRow: appSettings.mobileBooksPerRow
            onOpenBook: function(bookData) {
                navStack.push(readerComponent, { book: bookData })
            }
            onOpenSettings: settingsSheet.open()
        }
    }

    Component {
        id: readerComponent
        BookReaderView {
            twoPageMode: root.isTwoPageSpread
            animationsEnabled: appSettings.pageAnimationEnabled
            swipeEnabled: appSettings.swipePageTurnEnabled
            readingFont: appSettings.readingFont
            fontSize: appSettings.fontSize
            brightnessLevel: appSettings.brightness
            paperColor: appSettings.paperColor
            onBrightnessAdjusted: function(val) {
                appSettings.brightness = val
            }
            onBackRequested: navStack.pop()
            onOpenSettings: settingsSheet.open()
        }
    }

    SettingsSheet {
        id: settingsSheet
        settings: appSettings
    }
}
