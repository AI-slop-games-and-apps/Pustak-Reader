export interface QmlSourceFile {
  path: string;
  language: 'qml' | 'cpp' | 'cmake';
  summary: string;
  content: string;
}

export const QML_PROJECT_FILES: QmlSourceFile[] = [
  {
    path: 'CMakeLists.txt',
    language: 'cmake',
    summary: 'Cross-platform Qt 6.7+ build configuration targeting Linux, Android (APK/AAB), and Qt for WebAssembly.',
    content: `cmake_minimum_required(VERSION 3.21)
project(PustakReader VERSION 1.0.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_AUTOMOC ON)

include(GNUInstallDirs)

find_package(Qt6 6.5 REQUIRED COMPONENTS Core Gui Quick QuickControls2)

qt_standard_project_setup(REQUIRES 6.5)

qt_add_executable(pustak-reader
    src/main.cpp
    src/BookManager.h
    src/BookManager.cpp
    src/NotesManager.h
    src/NotesManager.cpp
)

qt_add_qml_module(pustak-reader
    URI PustakReader
    VERSION 1.0
    QML_FILES
        qml/Main.qml
        qml/ThemePalette.qml
        qml/M3Icon.qml
        qml/M3SwitchRow.qml
        qml/TopAppBar.qml
        qml/LibraryView.qml
        qml/NotesArchiveView.qml
        qml/BookReaderView.qml
        qml/SettingsSheet.qml
        qml/AboutDetailPage.qml
)

target_link_libraries(pustak-reader PRIVATE
    Qt6::Core
    Qt6::Gui
    Qt6::Quick
    Qt6::QuickControls2
)

# Platform targets: Debian Linux (.deb), Android APK, WebAssembly
if(ANDROID)
    set_target_properties(pustak-reader PROPERTIES
        QT_ANDROID_PACKAGE_NAME "io.pustakreader.app"
        QT_ANDROID_APP_NAME "Pustak Reader"
        QT_ANDROID_VERSION_NAME "\${PROJECT_VERSION}"
        QT_ANDROID_VERSION_CODE 1
        QT_ANDROID_MIN_SDK_VERSION 26
        QT_ANDROID_TARGET_SDK_VERSION 35
    )
elseif(EMSCRIPTEN)
    # WebAssembly builds run in-browser and enforce path-only book references
    target_compile_definitions(pustak-reader PRIVATE PUSTAK_WEB_PATH_ONLY=1)
endif()
`,
  },
  {
    path: 'src/BookManager.h',
    language: 'cpp',
    summary: 'C++ QML backend handling EPUB, MOBI, PDF import with platform-specific file copying (Android/Linux) vs path-only storage (Web).',
    content: `#pragma once

#include <QAbstractListModel>
#include <QUrl>
#include <QVariantList>

struct BookItem {
    QString id;
    QString title;
    QString author;
    QString format;      // "epub" | "mobi" | "pdf"
    QString storedPath;  // Copied subfolder path on Android/Linux; path-only on Web
    int currentPage = 0;
    int totalPages = 1;
};

class BookManager : public QAbstractListModel {
    Q_OBJECT
    Q_PROPERTY(QString storagePolicyDescription READ storagePolicyDescription CONSTANT)

public:
    enum Roles {
        IdRole = Qt::UserRole + 1,
        TitleRole,
        AuthorRole,
        FormatRole,
        StoredPathRole,
        CurrentPageRole,
        TotalPagesRole
    };

    explicit BookManager(QObject *parent = nullptr);

    int rowCount(const QModelIndex &parent = QModelIndex()) const override;
    QVariant data(const QModelIndex &index, int role = Qt::DisplayRole) const override;
    QHash<int, QByteArray> roleNames() const override;

    QString storagePolicyDescription() const;

    Q_INVOKABLE bool importBook(const QUrl &sourceUrl);
    Q_INVOKABLE bool removeBook(const QString &bookId);
    Q_INVOKABLE void updateProgress(const QString &bookId, int page);

private:
    QString resolveDestinationDirectory() const;
    void saveIndexMetadata();
    void loadIndexMetadata();

    QVector<BookItem> m_books;
};
`,
  },
  {
    path: 'src/BookManager.cpp',
    language: 'cpp',
    summary: 'Implements native Documents/AppData copy on Linux & Android and zero-copy path reference storage on WebAssembly.',
    content: `#include "BookManager.h"
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QStandardPaths>
#include <QUuid>

BookManager::BookManager(QObject *parent) : QAbstractListModel(parent) {
    loadIndexMetadata();
}

int BookManager::rowCount(const QModelIndex &parent) const {
    return parent.isValid() ? 0 : m_books.size();
}

QVariant BookManager::data(const QModelIndex &index, int role) const {
    if (!index.isValid() || index.row() >= m_books.size()) return {};
    const auto &book = m_books.at(index.row());
    switch (role) {
        case IdRole: return book.id;
        case TitleRole: return book.title;
        case AuthorRole: return book.author;
        case FormatRole: return book.format;
        case StoredPathRole: return book.storedPath;
        case CurrentPageRole: return book.currentPage;
        case TotalPagesRole: return book.totalPages;
    }
    return {};
}

QHash<int, QByteArray> BookManager::roleNames() const {
    return {
        {IdRole, "bookId"},
        {TitleRole, "title"},
        {AuthorRole, "author"},
        {FormatRole, "format"},
        {StoredPathRole, "storedPath"},
        {CurrentPageRole, "currentPage"},
        {TotalPagesRole, "totalPages"}
    };
}

QString BookManager::storagePolicyDescription() const {
#if defined(Q_OS_WASM)
    return QStringLiteral("Web: stores file path reference only (no duplicate copy kept).");
#elif defined(Q_OS_ANDROID)
    return QStringLiteral("Android: copies EPUB/PDF/MOBI to app-specific Books directory.");
#else
    return QStringLiteral("Linux: copies EPUB/PDF/MOBI to ~/Documents/PustakReader/Books.");
#endif
}

QString BookManager::resolveDestinationDirectory() const {
#if defined(Q_OS_WASM)
    return {}; // WebAssembly never copies files
#elif defined(Q_OS_ANDROID)
    return QStandardPaths::writableLocation(QStandardPaths::AppDataLocation) + "/Books";
#else
    return QStandardPaths::writableLocation(QStandardPaths::DocumentsLocation) + "/PustakReader/Books";
#endif
}

bool BookManager::importBook(const QUrl &sourceUrl) {
    const QString localPath = sourceUrl.isLocalFile() ? sourceUrl.toLocalFile() : sourceUrl.toString();
    const QFileInfo info(localPath);
    const QString ext = info.suffix().toLower();
    if (ext != "epub" && ext != "pdf" && ext != "mobi" && ext != "prc") {
        return false;
    }

    QString finalPath = localPath;

#if !defined(Q_OS_WASM)
    // Copy selected EPUB/PDF/MOBI into Documents/PustakReader/Books (Linux)
    // or AppDataLocation/Books (Android app-specific directory).
    const QString targetDir = resolveDestinationDirectory();
    QDir().mkpath(targetDir);
    const QString destPath = targetDir + "/" + info.fileName();
    if (QFileInfo(localPath) != QFileInfo(destPath)) {
        QFile::remove(destPath);
        if (!QFile::copy(localPath, destPath)) {
            return false;
        }
    }
    finalPath = destPath;
#endif
    // On WebAssembly (Q_OS_WASM), no copy is made — only finalPath is stored.

    beginInsertRows(QModelIndex(), 0, 0);
    m_books.prepend(BookItem{
        QUuid::createUuid().toString(QUuid::WithoutBraces),
        info.completeBaseName(),
        QStringLiteral("Local Edition"),
        ext == "prc" ? QStringLiteral("mobi") : ext,
        finalPath,
        0,
        1
    });
    endInsertRows();
    saveIndexMetadata();
    return true;
}

bool BookManager::removeBook(const QString &bookId) {
    for (int i = 0; i < m_books.size(); ++i) {
        if (m_books[i].id == bookId) {
#if !defined(Q_OS_WASM)
            QFile::remove(m_books[i].storedPath);
#endif
            beginRemoveRows(QModelIndex(), i, i);
            m_books.removeAt(i);
            endRemoveRows();
            saveIndexMetadata();
            return true;
        }
    }
    return false;
}

void BookManager::updateProgress(const QString &bookId, int page) {
    for (int i = 0; i < m_books.size(); ++i) {
        if (m_books[i].id == bookId) {
            m_books[i].currentPage = page;
            emit dataChanged(index(i), index(i), {CurrentPageRole});
            saveIndexMetadata();
            return;
        }
    }
}

void BookManager::saveIndexMetadata() {
    const QString metaPath = QStandardPaths::writableLocation(QStandardPaths::AppConfigLocation) + "/library.json";
    QDir().mkpath(QFileInfo(metaPath).absolutePath());
    QJsonArray arr;
    for (const auto &b : m_books) {
        arr.append(QJsonObject{
            {"id", b.id}, {"title", b.title}, {"author", b.author},
            {"format", b.format}, {"storedPath", b.storedPath},
            {"currentPage", b.currentPage}, {"totalPages", b.totalPages}
        });
    }
    QFile f(metaPath);
    if (f.open(QIODevice::WriteOnly)) {
        f.write(QJsonDocument(arr).toJson());
    }
}

void BookManager::loadIndexMetadata() {
    const QString metaPath = QStandardPaths::writableLocation(QStandardPaths::AppConfigLocation) + "/library.json";
    QFile f(metaPath);
    if (!f.open(QIODevice::ReadOnly)) return;
    const auto arr = QJsonDocument::fromJson(f.readAll()).array();
    for (const auto &v : arr) {
        const auto obj = v.toObject();
        m_books.append(BookItem{
            obj["id"].toString(), obj["title"].toString(), obj["author"].toString(),
            obj["format"].toString(), obj["storedPath"].toString(),
            obj["currentPage"].toInt(), obj["totalPages"].toInt(1)
        });
    }
}
`,
  },
  {
    path: 'src/NotesManager.cpp',
    language: 'cpp',
    summary: 'Persists every reading note as an individual standalone Markdown file inside Notes/<book-slug>/.',
    content: `#include "NotesManager.h"
#include <QDateTime>
#include <QDir>
#include <QFile>
#include <QRegularExpression>
#include <QStandardPaths>
#include <QTextStream>

QString NotesManager::saveNoteAsSeparateFile(
    const QString &bookTitle,
    int pageNumber,
    const QString &highlightQuote,
    const QString &noteBody
) {
    QString slug = bookTitle.toLower().replace(QRegularExpression("[^a-z0-9]+"), "-");
    const QString baseDir =
#if defined(Q_OS_ANDROID)
        QStandardPaths::writableLocation(QStandardPaths::AppDataLocation) + "/Notes/" + slug;
#else
        QStandardPaths::writableLocation(QStandardPaths::DocumentsLocation) + "/PustakReader/Notes/" + slug;
#endif
    QDir().mkpath(baseDir);

    const QString stamp = QDateTime::currentDateTimeUtc().toString("yyyyMMdd-hhmmss");
    const QString filePath = QString("%1/%2_p%3_%4.md")
        .arg(baseDir, slug)
        .arg(pageNumber + 1, 3, 10, QChar('0'))
        .arg(stamp);

    QFile file(filePath);
    if (file.open(QIODevice::WriteOnly | QIODevice::Text)) {
        QTextStream out(&file);
        out << "---\\n";
        out << "book: \\"" << bookTitle << "\\"\\n";
        out << "page: " << (pageNumber + 1) << "\\n";
        out << "created_at: \\"" << QDateTime::currentDateTimeUtc().toString(Qt::ISODate) << "\\"\\n";
        out << "---\\n\\n";
        if (!highlightQuote.isEmpty()) {
            out << "> " << highlightQuote << "\\n\\n";
        }
        out << noteBody << "\\n";
    }
    return filePath;
}
`,
  },
  {
    path: 'qml/Main.qml',
    language: 'qml',
    summary: 'Material 3 ApplicationWindow managing Dark Mode, dynamic accent, adaptive 2-page/1-page window shape logic, and Settings.',
    content: `import QtQuick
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
        property bool autoTwoPageByShape: true
        property bool forceTwoPage: false
        property string readingFont: "Lora"
        property int fontSize: 17
        property real brightness: 1.0
        property color paperColor: "#FAF8F4"
    }

    SystemPalette {
        id: systemPalette
        colorGroup: SystemPalette.Active
    }

    Material.theme: appSettings.darkMode ? Material.Dark : Material.Light
    Material.primary: appSettings.followSystemPalette ? systemPalette.accent : "#2F5D46"
    Material.accent: appSettings.followSystemPalette ? systemPalette.accent : "#2F5D46"

    // Automatic 2-page spread based on window aspect ratio (can be turned off)
    readonly property bool isTwoPageSpread: appSettings.autoTwoPageByShape
        ? (width >= 900 && (width / Math.max(height, 1)) >= 1.15)
        : appSettings.forceTwoPage

    StackView {
        id: navStack
        anchors.fill: parent
        initialItem: LibraryView {
            onOpenBook: (bookData) => navStack.push(readerComponent, { book: bookData })
            onOpenSettings: settingsSheet.open()
        }
    }

    Component {
        id: readerComponent
        BookReaderView {
            twoPageMode: root.isTwoPageSpread
            animationsEnabled: appSettings.pageAnimationEnabled
            readingFont: appSettings.readingFont
            fontSize: appSettings.fontSize
            brightnessLevel: appSettings.brightness
            onBrightnessAdjusted: (val) => appSettings.brightness = val
            onBackRequested: navStack.pop()
            onOpenSettings: settingsSheet.open()
        }
    }

    SettingsSheet {
        id: settingsSheet
        settings: appSettings
    }
}
`,
  },
  {
    path: 'qml/BookReaderView.qml',
    language: 'qml',
    summary: 'Adaptive 1-page / 2-page reader with toggleable 3D Rotation page-turn animation and highlight/note/brightness toolbar.',
    content: `import QtQuick
import QtQuick.Controls
import QtQuick.Controls.Material
import QtQuick.Layouts

Page {
    id: readerPage
    property var book
    property bool twoPageMode: true
    property bool animationsEnabled: true
    property string readingFont: "Lora"
    property int fontSize: 17
    property real brightnessLevel: 1.0
    property int currentPage: 0

    signal backRequested()
    signal openSettings()
    signal brightnessAdjusted(real value)

    header: ToolBar {
        RowLayout {
            anchors.fill: parent
            anchors.leftMargin: 8
            anchors.rightMargin: 8
            ToolButton { text: "←"; onClicked: readerPage.backRequested() }
            Label {
                text: book ? book.title : ""
                font.bold: true
                elide: Label.ElideRight
                Layout.fillWidth: true
            }
            ToolButton { text: "Settings"; onClicked: readerPage.openSettings() }
        }
    }

    // 3D Page Turn Animation container
    Item {
        id: spreadContainer
        anchors.fill: parent
        anchors.margins: 24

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
                target: pageTurnRotation; property: "angle"
                from: 0; to: -22; duration: 160; easing.type: Easing.InCubic
            }
            PropertyAnimation {
                target: pageTurnRotation; property: "angle"
                from: 18; to: 0; duration: 200; easing.type: Easing.OutCubic
            }
        }

        function turnPage(delta) {
            currentPage = Math.max(0, currentPage + delta)
            if (readerPage.animationsEnabled) turnAnim.restart()
        }

        RowLayout {
            anchors.fill: parent
            spacing: twoPageMode ? 2 : 0

            Rectangle {
                Layout.fillWidth: true; Layout.fillHeight: true
                color: Material.background
                radius: 16
                TextArea {
                    anchors.fill: parent; anchors.margins: 28
                    readOnly: true; wrapMode: TextEdit.WordWrap
                    font.family: readingFont; font.pixelSize: fontSize
                    text: "Left / Single Page Content (Page " + (currentPage + 1) + ")"
                }
            }

            Rectangle {
                visible: twoPageMode
                Layout.fillWidth: true; Layout.fillHeight: true
                color: Material.background
                radius: 16
                TextArea {
                    anchors.fill: parent; anchors.margins: 28
                    readOnly: true; wrapMode: TextEdit.WordWrap
                    font.family: readingFont; font.pixelSize: fontSize
                    text: "Right Spread Page Content (Page " + (currentPage + 2) + ")"
                }
            }
        }
    }

    // Brightness dimmer overlay
    Rectangle {
        anchors.fill: parent
        color: "#000000"
        opacity: Math.max(0, 1.0 - brightnessLevel) * 0.72
        z: 10
    }

    footer: ToolBar {
        RowLayout {
            anchors.fill: parent
            anchors.margins: 8
            ToolButton { text: "Highlight"; onClicked: highlightPopup.open() }
            ToolButton { text: "New Note (.md)"; onClicked: noteDialog.open() }
            Label { text: "Brightness" }
            Slider {
                from: 0.25; to: 1.0; value: brightnessLevel
                onMoved: readerPage.brightnessAdjusted(value)
                Layout.preferredWidth: 140
            }
            Item { Layout.fillWidth: true }
            Button { text: "Prev"; onClicked: spreadContainer.turnPage(twoPageMode ? -2 : -1) }
            Button { text: "Next"; onClicked: spreadContainer.turnPage(twoPageMode ? 2 : 1) }
        }
    }
}
`,
  },
];
