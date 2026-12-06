#include "BookManager.h"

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
    if (!index.isValid() || index.row() < 0 || index.row() >= m_books.size()) {
        return {};
    }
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
    return {};
#elif defined(Q_OS_ANDROID)
    return QStandardPaths::writableLocation(QStandardPaths::AppDataLocation) + QStringLiteral("/Books");
#else
    return QStandardPaths::writableLocation(QStandardPaths::DocumentsLocation) + QStringLiteral("/PustakReader/Books");
#endif
}

bool BookManager::importBook(const QUrl &sourceUrl) {
    const QString localPath = sourceUrl.isLocalFile() ? sourceUrl.toLocalFile() : sourceUrl.toString();
    const QFileInfo info(localPath);
    const QString ext = info.suffix().toLower();
    if (ext != QStringLiteral("epub") && ext != QStringLiteral("pdf") &&
        ext != QStringLiteral("mobi") && ext != QStringLiteral("prc")) {
        return false;
    }

    QString finalPath = localPath;

#if !defined(Q_OS_WASM)
    // Copy selected EPUB/PDF/MOBI into Documents/PustakReader/Books (Linux)
    // or AppDataLocation/Books (Android app-specific directory).
    const QString targetDir = resolveDestinationDirectory();
    QDir().mkpath(targetDir);
    const QString destPath = targetDir + QLatin1Char('/') + info.fileName();
    if (QFileInfo(localPath) != QFileInfo(destPath)) {
        QFile::remove(destPath);
        if (!QFile::copy(localPath, destPath)) {
            return false;
        }
    }
    finalPath = destPath;
#endif

    beginInsertRows(QModelIndex(), 0, 0);
    m_books.prepend(BookItem{
        QUuid::createUuid().toString(QUuid::WithoutBraces),
        info.completeBaseName(),
        QStringLiteral("Local Edition"),
        ext == QStringLiteral("prc") ? QStringLiteral("mobi") : ext,
        finalPath,
        0,
        4
    });
    endInsertRows();
    emit countChanged();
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
            emit countChanged();
            saveIndexMetadata();
            return true;
        }
    }
    return false;
}

void BookManager::updateProgress(const QString &bookId, int page) {
    for (int i = 0; i < m_books.size(); ++i) {
        if (m_books[i].id == bookId) {
            m_books[i].currentPage = qBound(0, page, qMax(0, m_books[i].totalPages - 1));
            emit dataChanged(index(i), index(i), {CurrentPageRole});
            saveIndexMetadata();
            return;
        }
    }
}

QStringList BookManager::loadBookPages(const QString &bookId) const {
    for (const auto &book : m_books) {
        if (book.id == bookId) {
            return {
                QStringLiteral("%1\n\nFormat: %2\nStored path: %3\n\nOpened in Pustak Reader.")
                    .arg(book.title, book.format.toUpper(), book.storedPath),
                QStringLiteral("Page 2 — %1\n\nSwipe or tap Next/Prev to turn pages. Adjust fonts, paper color, dark mode, and layout in Settings.")
                    .arg(book.title),
                QStringLiteral("Page 3 — %1\n\nUse the reading toolbar below to adjust brightness or save standalone Markdown notes.")
                    .arg(book.title),
                QStringLiteral("Page 4 — %1\n\nEnd of preview pages.")
                    .arg(book.title)
            };
        }
    }
    return {QStringLiteral("Select a book from your library to begin reading.")};
}

void BookManager::saveIndexMetadata() const {
    const QString metaPath =
        QStandardPaths::writableLocation(QStandardPaths::AppConfigLocation) + QStringLiteral("/library.json");
    QDir().mkpath(QFileInfo(metaPath).absolutePath());

    QJsonArray arr;
    for (const auto &b : m_books) {
        arr.append(QJsonObject{
            {QStringLiteral("id"), b.id},
            {QStringLiteral("title"), b.title},
            {QStringLiteral("author"), b.author},
            {QStringLiteral("format"), b.format},
            {QStringLiteral("storedPath"), b.storedPath},
            {QStringLiteral("currentPage"), b.currentPage},
            {QStringLiteral("totalPages"), b.totalPages}
        });
    }

    QFile file(metaPath);
    if (file.open(QIODevice::WriteOnly)) {
        file.write(QJsonDocument(arr).toJson());
    }
}

void BookManager::loadIndexMetadata() {
    const QString metaPath =
        QStandardPaths::writableLocation(QStandardPaths::AppConfigLocation) + QStringLiteral("/library.json");
    QFile file(metaPath);
    if (!file.open(QIODevice::ReadOnly)) {
        return;
    }

    const auto arr = QJsonDocument::fromJson(file.readAll()).array();
    for (const auto &v : arr) {
        const auto obj = v.toObject();
        m_books.append(BookItem{
            obj[QStringLiteral("id")].toString(),
            obj[QStringLiteral("title")].toString(),
            obj[QStringLiteral("author")].toString(),
            obj[QStringLiteral("format")].toString(),
            obj[QStringLiteral("storedPath")].toString(),
            obj[QStringLiteral("currentPage")].toInt(),
            obj[QStringLiteral("totalPages")].toInt(1)
        });
    }
}
