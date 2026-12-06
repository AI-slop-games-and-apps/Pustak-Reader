#include "BookManager.h"

#include <QDateTime>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QRegularExpression>
#include <QStandardPaths>
#include <QUuid>
#include <QVariantMap>
#include <QtGlobal>
#include <QtMath>

BookManager::BookManager(QObject *parent) : QAbstractListModel(parent) {
    loadIndexMetadata();
    loadHighlights();
    rebuildVisibleIndices();
}

int BookManager::rowCount(const QModelIndex &parent) const {
    return parent.isValid() ? 0 : m_visibleIndices.size();
}

QVariant BookManager::data(const QModelIndex &index, int role) const {
    if (!index.isValid() || index.row() < 0 || index.row() >= m_visibleIndices.size()) {
        return {};
    }
    const int realIndex = m_visibleIndices.at(index.row());
    if (realIndex < 0 || realIndex >= m_books.size()) {
        return {};
    }
    const auto &book = m_books.at(realIndex);
    switch (role) {
        case IdRole: return book.id;
        case TitleRole: return book.title;
        case AuthorRole: return book.author;
        case FormatRole: return book.format;
        case StoredPathRole: return book.storedPath;
        case CoverAccentRole: return book.coverAccent;
        case FileSizeLabelRole: return formatFileSize(book.fileSizeBytes);
        case CurrentPageRole: return book.currentPage;
        case TotalPagesRole: return book.totalPages;
        case ProgressPercentRole: {
            if (book.totalPages <= 1) return book.currentPage > 0 ? 100 : 0;
            if (book.currentPage == 0) return 0;
            return qBound(0, static_cast<int>(qRound(((book.currentPage + 1.0) / book.totalPages) * 100.0)), 100);
        }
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
        {CoverAccentRole, "coverAccent"},
        {FileSizeLabelRole, "fileSizeLabel"},
        {CurrentPageRole, "currentPage"},
        {TotalPagesRole, "totalPages"},
        {ProgressPercentRole, "progressPercent"}
    };
}

QString BookManager::storagePolicyDescription() const {
#if defined(Q_OS_WASM)
    return QStringLiteral("Web stores file path only (no duplicate copy kept).");
#elif defined(Q_OS_ANDROID)
    return QStringLiteral("Android copies books into app-specific Books directory.");
#else
    return QStringLiteral("Linux copies books into ~/Documents/PustakReader/Books.");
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

QString BookManager::formatFileSize(qint64 bytes) const {
    if (bytes <= 0) return QString();
    if (bytes < 1024) return QStringLiteral("%1 B").arg(bytes);
    if (bytes < 1024 * 1024) return QStringLiteral("%1 KB").arg(bytes / 1024);
    return QStringLiteral("%1 MB").arg(QString::number(bytes / (1024.0 * 1024.0), 'f', 1));
}

QString BookManager::pickCoverAccent(const QString &seed) const {
    static const QStringList palette = {
        QStringLiteral("#2F5D46"),
        QStringLiteral("#1A626A"),
        QStringLiteral("#3B4F92"),
        QStringLiteral("#8A432B")
    };
    uint hash = 0;
    for (const QChar &c : seed) {
        hash = (hash * 31u) + c.unicode();
    }
    return palette.at(static_cast<int>(hash % static_cast<uint>(palette.size())));
}

void BookManager::rebuildVisibleIndices() {
    beginResetModel();
    m_visibleIndices.clear();
    const QString query = m_filterQuery.trimmed().toLower();
    for (int i = 0; i < m_books.size(); ++i) {
        const auto &b = m_books.at(i);
        if (m_filterFormat != QStringLiteral("all") && b.format != m_filterFormat) {
            continue;
        }
        if (!query.isEmpty()) {
            const bool matchTitle = b.title.toLower().contains(query);
            const bool matchAuthor = b.author.toLower().contains(query);
            if (!matchTitle && !matchAuthor) {
                continue;
            }
        }
        m_visibleIndices.append(i);
    }
    endResetModel();
    emit countChanged();
}

void BookManager::setFilter(const QString &query, const QString &format) {
    const QString normalizedFormat = format.isEmpty() ? QStringLiteral("all") : format.toLower();
    if (m_filterQuery == query && m_filterFormat == normalizedFormat) {
        return;
    }
    m_filterQuery = query;
    m_filterFormat = normalizedFormat;
    rebuildVisibleIndices();
}

QStringList BookManager::extractPagesForBook(const BookItem &book) const {
    QStringList extractedPages;
    QFile f(book.storedPath);
    if (f.open(QIODevice::ReadOnly)) {
        const QByteArray raw = f.read(256 * 1024);
        QString decoded = QString::fromUtf8(raw);
        decoded.remove(QRegularExpression(QStringLiteral("<[^>]*>")));
        decoded.replace(QRegularExpression(QStringLiteral("[^\\x20-\\x7E\\n\\t]+")), QStringLiteral(" "));
        decoded.replace(QRegularExpression(QStringLiteral("[ \\t]{2,}")), QStringLiteral(" "));
        decoded = decoded.trimmed();
        if (decoded.size() > 280) {
            const int chunk = 950;
            for (int pos = 0; pos < decoded.size() && extractedPages.size() < 24; pos += chunk) {
                const QString slice = decoded.mid(pos, chunk).trimmed();
                if (slice.size() > 40) {
                    extractedPages.append(slice);
                }
            }
        }
    }
    if (!extractedPages.isEmpty()) {
        return extractedPages;
    }
    return {
        QStringLiteral("%1\n\nFormat: %2  •  %3\nStored at: %4\n\nOpened in Pustak Reader. Swipe left/right or tap Next and Prev to turn pages.")
            .arg(book.title, book.format.toUpper(), formatFileSize(book.fileSizeBytes), book.storedPath),
        QStringLiteral("Chapter Notes — %1\n\nCustomize reading fonts, line spacing, paper surface, warm amber filter, and page animations anytime from the Settings icon in the top bar.")
            .arg(book.title),
        QStringLiteral("Reading Tools — %1\n\nUse the bottom toolbar to highlight passages, adjust reading brightness, or save individual Markdown (.md) notes linked to this page.")
            .arg(book.title),
        QStringLiteral("Cross-Platform Storage — %1\n\n%2")
            .arg(book.title, storagePolicyDescription())
    };
}

bool BookManager::importBook(const QUrl &sourceUrl) {
    const QString localPath = sourceUrl.isLocalFile() ? sourceUrl.toLocalFile() : sourceUrl.toString();
    const QFileInfo info(localPath);
    const QString ext = info.suffix().toLower();
    if (ext != QStringLiteral("epub") && ext != QStringLiteral("pdf") &&
        ext != QStringLiteral("mobi") && ext != QStringLiteral("prc") &&
        ext != QStringLiteral("azw") && ext != QStringLiteral("azw3")) {
        return false;
    }

    QString finalPath = localPath;
    qint64 fileSize = info.size();

#if !defined(Q_OS_WASM)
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
    fileSize = QFileInfo(destPath).size();
#endif

    const QString normalizedFormat =
        (ext == QStringLiteral("prc") || ext == QStringLiteral("azw") || ext == QStringLiteral("azw3"))
            ? QStringLiteral("mobi")
            : ext;

    QString cleanTitle = info.completeBaseName();
    cleanTitle.replace(QLatin1Char('_'), QLatin1Char(' '));
    cleanTitle.replace(QLatin1Char('-'), QLatin1Char(' '));

    BookItem item{
        QUuid::createUuid().toString(QUuid::WithoutBraces),
        cleanTitle.trimmed().isEmpty() ? info.fileName() : cleanTitle.trimmed(),
        QStringLiteral("Local Edition"),
        normalizedFormat,
        finalPath,
        pickCoverAccent(cleanTitle),
        fileSize,
        0,
        4
    };
    item.totalPages = qMax(1, static_cast<int>(extractPagesForBook(item).size()));

    m_books.prepend(item);
    rebuildVisibleIndices();
    saveIndexMetadata();
    return true;
}

bool BookManager::removeBook(const QString &bookId) {
    for (int i = 0; i < m_books.size(); ++i) {
        if (m_books[i].id == bookId) {
            m_lastRemoved = m_books[i];
            m_hasUndo = true;
            m_books.removeAt(i);
            rebuildVisibleIndices();
            emit undoChanged();
            saveIndexMetadata();
            return true;
        }
    }
    return false;
}

bool BookManager::undoLastRemove() {
    if (!m_hasUndo) return false;
    m_books.prepend(m_lastRemoved);
    m_hasUndo = false;
    rebuildVisibleIndices();
    emit undoChanged();
    saveIndexMetadata();
    return true;
}

void BookManager::clearUndo() {
    if (!m_hasUndo) return;
#if !defined(Q_OS_WASM)
    if (!m_lastRemoved.storedPath.isEmpty()) {
        QFile::remove(m_lastRemoved.storedPath);
    }
#endif
    m_hasUndo = false;
    emit undoChanged();
}

void BookManager::updateProgress(const QString &bookId, int page) {
    for (int i = 0; i < m_books.size(); ++i) {
        if (m_books[i].id == bookId) {
            m_books[i].currentPage = qBound(0, page, qMax(0, m_books[i].totalPages - 1));
            const int visibleRow = m_visibleIndices.indexOf(i);
            if (visibleRow >= 0) {
                emit dataChanged(index(visibleRow), index(visibleRow), {CurrentPageRole, ProgressPercentRole});
            }
            saveIndexMetadata();
            return;
        }
    }
}

QVariantMap BookManager::getBookById(const QString &bookId) const {
    for (const auto &book : m_books) {
        if (book.id == bookId) {
            return {
                {QStringLiteral("bookId"), book.id},
                {QStringLiteral("title"), book.title},
                {QStringLiteral("author"), book.author},
                {QStringLiteral("format"), book.format},
                {QStringLiteral("storedPath"), book.storedPath},
                {QStringLiteral("coverAccent"), book.coverAccent},
                {QStringLiteral("fileSizeLabel"), formatFileSize(book.fileSizeBytes)},
                {QStringLiteral("currentPage"), book.currentPage},
                {QStringLiteral("totalPages"), book.totalPages}
            };
        }
    }
    return {};
}

QStringList BookManager::loadBookPages(const QString &bookId) const {
    for (const auto &book : m_books) {
        if (book.id == bookId) {
            return extractPagesForBook(book);
        }
    }
    return {QStringLiteral("Select a book from your library to begin reading.")};
}

void BookManager::addHighlight(
    const QString &bookId,
    int pageNumber,
    const QString &excerpt,
    const QString &color
) {
    const QString cleaned = excerpt.trimmed();
    if (bookId.isEmpty() || cleaned.isEmpty()) return;
    m_highlights.prepend(HighlightItem{
        QUuid::createUuid().toString(QUuid::WithoutBraces),
        bookId,
        pageNumber,
        cleaned,
        color.isEmpty() ? QStringLiteral("amber") : color,
        QDateTime::currentDateTimeUtc().toString(Qt::ISODate)
    });
    saveHighlights();
    emit highlightsChanged();
}

void BookManager::removeHighlight(const QString &highlightId) {
    for (int i = 0; i < m_highlights.size(); ++i) {
        if (m_highlights[i].id == highlightId) {
            m_highlights.removeAt(i);
            saveHighlights();
            emit highlightsChanged();
            return;
        }
    }
}

QVariantList BookManager::highlightsForBook(const QString &bookId) const {
    QVariantList result;
    for (const auto &h : m_highlights) {
        if (h.bookId == bookId) {
            result.append(QVariantMap{
                {QStringLiteral("id"), h.id},
                {QStringLiteral("bookId"), h.bookId},
                {QStringLiteral("pageNumber"), h.pageNumber},
                {QStringLiteral("excerpt"), h.excerpt},
                {QStringLiteral("color"), h.color},
                {QStringLiteral("createdAt"), h.createdAt}
            });
        }
    }
    return result;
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
            {QStringLiteral("coverAccent"), b.coverAccent},
            {QStringLiteral("fileSizeBytes"), static_cast<double>(b.fileSizeBytes)},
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
        const QString title = obj[QStringLiteral("title")].toString();
        m_books.append(BookItem{
            obj[QStringLiteral("id")].toString(),
            title,
            obj[QStringLiteral("author")].toString(),
            obj[QStringLiteral("format")].toString(),
            obj[QStringLiteral("storedPath")].toString(),
            obj[QStringLiteral("coverAccent")].toString(pickCoverAccent(title)),
            static_cast<qint64>(obj[QStringLiteral("fileSizeBytes")].toDouble(0)),
            obj[QStringLiteral("currentPage")].toInt(),
            obj[QStringLiteral("totalPages")].toInt(4)
        });
    }
}

void BookManager::saveHighlights() const {
    const QString path =
        QStandardPaths::writableLocation(QStandardPaths::AppConfigLocation) + QStringLiteral("/highlights.json");
    QDir().mkpath(QFileInfo(path).absolutePath());

    QJsonArray arr;
    for (const auto &h : m_highlights) {
        arr.append(QJsonObject{
            {QStringLiteral("id"), h.id},
            {QStringLiteral("bookId"), h.bookId},
            {QStringLiteral("pageNumber"), h.pageNumber},
            {QStringLiteral("excerpt"), h.excerpt},
            {QStringLiteral("color"), h.color},
            {QStringLiteral("createdAt"), h.createdAt}
        });
    }

    QFile file(path);
    if (file.open(QIODevice::WriteOnly)) {
        file.write(QJsonDocument(arr).toJson());
    }
}

void BookManager::loadHighlights() {
    const QString path =
        QStandardPaths::writableLocation(QStandardPaths::AppConfigLocation) + QStringLiteral("/highlights.json");
    QFile file(path);
    if (!file.open(QIODevice::ReadOnly)) return;

    const auto arr = QJsonDocument::fromJson(file.readAll()).array();
    for (const auto &v : arr) {
        const auto obj = v.toObject();
        m_highlights.append(HighlightItem{
            obj[QStringLiteral("id")].toString(),
            obj[QStringLiteral("bookId")].toString(),
            obj[QStringLiteral("pageNumber")].toInt(),
            obj[QStringLiteral("excerpt")].toString(),
            obj[QStringLiteral("color")].toString(QStringLiteral("amber")),
            obj[QStringLiteral("createdAt")].toString()
        });
    }
}
