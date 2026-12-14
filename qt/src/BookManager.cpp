#include "BookManager.h"
#include "EbookParser.h"
#include "PdfRenderProvider.h"

#include <QDateTime>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QImage>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QPainter>
#include <QRegularExpression>
#include <QStandardPaths>
#include <QUuid>
#include <QVariantMap>
#include <QtGlobal>
#include <QtMath>
#include <algorithm>

BookManager::BookManager(QObject *parent) : QAbstractListModel(parent) {
    loadIndexMetadata();
    loadHighlights();
    loadBookmarks();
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
        case CoverUrlRole: return resolveCoverUrl(book);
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
        {ProgressPercentRole, "progressPercent"},
        {CoverUrlRole, "coverUrl"}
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

bool BookManager::directPdfSupported() const {
    return PdfRenderProvider::isSupported();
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

QString BookManager::resolveCoverDirectory() const {
#if defined(Q_OS_WASM)
    return {};
#else
    return QStandardPaths::writableLocation(QStandardPaths::AppDataLocation) + QStringLiteral("/Covers");
#endif
}

QString BookManager::generatePdfCoverThumbnail(const QString &bookId, const QString &pdfPath) const {
#if defined(Q_OS_WASM)
    Q_UNUSED(bookId);
    Q_UNUSED(pdfPath);
    return {};
#else
    if (bookId.isEmpty() || pdfPath.isEmpty() || !PdfRenderProvider::isSupported()) {
        return {};
    }
    const QImage pageImg = PdfRenderProvider::renderPage(pdfPath, 0, 640);
    if (pageImg.isNull()) {
        return {};
    }
    const QString coverDir = resolveCoverDirectory();
    if (coverDir.isEmpty() || !QDir().mkpath(coverDir)) {
        return {};
    }
    // Composite onto solid white so transparent PDF backgrounds never save as black JPEG pixels
    QImage flattened(pageImg.size(), QImage::Format_RGB32);
    flattened.fill(Qt::white);
    {
        QPainter painter(&flattened);
        painter.drawImage(0, 0, pageImg);
    }
    const QString outPath = coverDir + QLatin1Char('/') + sanitizeFileName(bookId) + QStringLiteral(".jpg");
    if (!flattened.save(outPath, "JPEG", 85)) {
        return {};
    }
    return outPath;
#endif
}

QString BookManager::resolveCoverUrl(const BookItem &book) const {
    if (!book.coverPath.isEmpty() && QFileInfo::exists(book.coverPath)) {
        return QUrl::fromLocalFile(book.coverPath).toString();
    }
    if (book.format == QStringLiteral("pdf") && PdfRenderProvider::isSupported() && !book.storedPath.isEmpty()) {
        return QStringLiteral("image://pdfpage/0/640/") + QString::fromUtf8(QUrl::toPercentEncoding(book.storedPath));
    }
    return {};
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

QString BookManager::sanitizeFileName(const QString &rawName) const {
    QString name = rawName;
    name.replace(QRegularExpression(QStringLiteral("[/\\\\:*?\"<>|%]+")), QStringLiteral("_"));
    name = name.trimmed();
    if (name.isEmpty()) {
        name = QStringLiteral("book");
    }
    return name;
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

QStringList BookManager::extractPagesForBook(BookItem &book, bool *metadataUpdated) {
    if (metadataUpdated) *metadataUpdated = false;

    QFile file(book.storedPath);
    if (!file.open(QIODevice::ReadOnly)) {
        return {
            QStringLiteral("Unable to open \"%1\" from storage.\n\nExpected path: %2")
                .arg(book.title, book.storedPath)
        };
    }

    const qint64 maxBytes = 128ll * 1024ll * 1024ll;
    const QByteArray raw = file.read(maxBytes);
    file.close();

    if (raw.isEmpty()) {
        return {QStringLiteral("The file \"%1\" is empty.").arg(book.title)};
    }

    const pustak::ParsedBook parsed = pustak::EbookParser::parseBytes(
        reinterpret_cast<const uint8_t *>(raw.constData()),
        static_cast<size_t>(raw.size()),
        book.format.toStdString(),
        book.title.toStdString()
    );

    if (!parsed.title.empty()) {
        const QString parsedTitle = QString::fromUtf8(parsed.title.data(), static_cast<qsizetype>(parsed.title.size())).trimmed();
        if (!parsedTitle.isEmpty() && parsedTitle != book.title) {
            // Upgrade filename-based or placeholder titles to real ebook metadata titles
            if (book.title.isEmpty() || book.title == QStringLiteral("Imported Book") ||
                book.title.startsWith(QStringLiteral("msf ")) || book.title.startsWith(QStringLiteral("document "))) {
                book.title = parsedTitle;
                if (metadataUpdated) *metadataUpdated = true;
            }
        }
    }

    if (!parsed.author.empty() &&
        (book.author.isEmpty() || book.author == QStringLiteral("Local Edition"))) {
        book.author = QString::fromUtf8(parsed.author.data(), static_cast<qsizetype>(parsed.author.size())).trimmed();
        if (metadataUpdated) *metadataUpdated = true;
    }

    QStringList pages;
    pages.reserve(static_cast<qsizetype>(parsed.pages.size()));
    for (const auto &pg : parsed.pages) {
        const QString qPage = QString::fromUtf8(pg.data(), static_cast<qsizetype>(pg.size())).trimmed();
        if (!qPage.isEmpty()) {
            pages.append(qPage);
        }
    }

    if (pages.isEmpty()) {
        const QString err = parsed.errorMessage.empty()
            ? QStringLiteral("No readable text could be extracted from this file.")
            : QString::fromUtf8(parsed.errorMessage.data(), static_cast<qsizetype>(parsed.errorMessage.size()));
        pages.append(QStringLiteral("%1\n\n%2").arg(book.title, err));
    }

    int authoritativeTotal = pages.size();
    if (book.format == QStringLiteral("pdf") && PdfRenderProvider::isSupported()) {
        const int directPages = PdfRenderProvider::pageCount(book.storedPath);
        if (directPages > 0) {
            authoritativeTotal = directPages;
        }
    }

    if (book.totalPages != authoritativeTotal) {
        book.totalPages = authoritativeTotal;
        book.currentPage = qBound(0, book.currentPage, qMax(0, book.totalPages - 1));
        if (metadataUpdated) *metadataUpdated = true;
    }

    return pages;
}

bool BookManager::importBook(const QUrl &sourceUrl) {
    // Build candidate paths in priority order.
    // On Android, QUrl::toString(QUrl::FullyEncoded) preserves content://...%3A...%2F...
    // which Qt 6's QAndroidFileEngine opens directly through ContentResolver.
    QStringList candidates;
    if (sourceUrl.isLocalFile()) {
        candidates << sourceUrl.toLocalFile();
    } else {
        const QString encoded = sourceUrl.toString(QUrl::FullyEncoded);
        const QString plain = sourceUrl.toString();
        if (!encoded.isEmpty()) candidates << encoded;
        if (!plain.isEmpty() && plain != encoded) candidates << plain;
        if (!sourceUrl.path().isEmpty() && !candidates.contains(sourceUrl.path())) {
            candidates << sourceUrl.path();
        }
    }

    QFile srcFile;
    QString openedPath;
    for (const QString &cand : candidates) {
        srcFile.setFileName(cand);
        if (srcFile.open(QIODevice::ReadOnly)) {
            openedPath = cand;
            break;
        }
    }

    if (!srcFile.isOpen()) {
        emit importError(QStringLiteral("Could not open the selected file. Please check file permissions and try again."));
        return false;
    }

    // Read header chunk for magic-byte format detection (works even when Android SAF omits .epub/.pdf/.mobi extension)
    const QByteArray headBytes = srcFile.read(4096);
    if (headBytes.isEmpty()) {
        srcFile.close();
        emit importError(QStringLiteral("The selected file could not be read or is empty."));
        return false;
    }

    // Resolve a display name from QFileInfo (queries Android DISPLAY_NAME) or percent-decoded URL tail
    QString displayName = QFileInfo(openedPath).fileName();
    if (displayName.isEmpty() || displayName.contains(QLatin1Char('%')) || displayName.contains(QLatin1Char(':'))) {
        const QString decodedUrl = QUrl::fromPercentEncoding(sourceUrl.toString().toUtf8());
        const QString tail = decodedUrl.section(QRegularExpression(QStringLiteral("[/:]")), -1);
        if (!tail.isEmpty() && tail.contains(QLatin1Char('.'))) {
            displayName = tail;
        } else if (displayName.isEmpty()) {
            displayName = tail;
        }
    }

    const std::string detectedStd = pustak::EbookParser::detectFormat(
        reinterpret_cast<const uint8_t *>(headBytes.constData()),
        static_cast<size_t>(headBytes.size()),
        displayName.toStdString()
    );
    const QString normalizedFormat = QString::fromStdString(detectedStd);

    if (normalizedFormat != QStringLiteral("epub") &&
        normalizedFormat != QStringLiteral("pdf") &&
        normalizedFormat != QStringLiteral("mobi")) {
        srcFile.close();
        emit importError(QStringLiteral("Unsupported file format. Please choose an EPUB, MOBI, or PDF file."));
        return false;
    }

    QFileInfo displayInfo(displayName);
    QString baseName = displayInfo.completeBaseName();
    if (baseName.isEmpty() || baseName.startsWith(QStringLiteral("msf:")) || baseName.startsWith(QStringLiteral("document:"))) {
        baseName = QStringLiteral("book_%1").arg(QDateTime::currentDateTimeUtc().toString(QStringLiteral("yyyyMMdd_hhmmss")));
    }
    const QString safeFileName = sanitizeFileName(baseName) + QLatin1Char('.') + normalizedFormat;

    QString finalPath = openedPath;
    qint64 fileSize = 0;

#if !defined(Q_OS_WASM)
    const QString targetDir = resolveDestinationDirectory();
    if (!QDir().mkpath(targetDir)) {
        srcFile.close();
        emit importError(QStringLiteral("Unable to create library folder at %1.").arg(targetDir));
        return false;
    }

    QString destPath = targetDir + QLatin1Char('/') + safeFileName;
    const bool isSameLocalFile = sourceUrl.isLocalFile() &&
        !QFileInfo(openedPath).canonicalFilePath().isEmpty() &&
        QFileInfo(openedPath).canonicalFilePath() == QFileInfo(destPath).canonicalFilePath();

    if (isSameLocalFile) {
        srcFile.close();
        finalPath = destPath;
        fileSize = QFileInfo(destPath).size();
    } else {
        // Avoid overwriting a different book with the same filename
        if (QFileInfo::exists(destPath)) {
            const QString uniqueTag = QUuid::createUuid().toString(QUuid::Id128).left(6);
            destPath = targetDir + QLatin1Char('/') + sanitizeFileName(baseName) + QLatin1Char('_') + uniqueTag + QLatin1Char('.') + normalizedFormat;
        }

        QFile destFile(destPath);
        if (!destFile.open(QIODevice::WriteOnly | QIODevice::Truncate)) {
            srcFile.close();
            emit importError(QStringLiteral("Unable to save book copy into %1.").arg(targetDir));
            return false;
        }

        qint64 totalWritten = 0;
        if (destFile.write(headBytes) != headBytes.size()) {
            destFile.close();
            QFile::remove(destPath);
            srcFile.close();
            emit importError(QStringLiteral("Failed while writing book data to storage."));
            return false;
        }
        totalWritten += headBytes.size();

        QByteArray chunk;
        while (true) {
            chunk = srcFile.read(65536);
            if (chunk.isEmpty()) break;
            if (destFile.write(chunk) != chunk.size()) {
                destFile.close();
                QFile::remove(destPath);
                srcFile.close();
                emit importError(QStringLiteral("Failed while copying book to app storage."));
                return false;
            }
            totalWritten += chunk.size();
        }

        destFile.flush();
        destFile.close();
        srcFile.close();

        finalPath = destPath;
        fileSize = totalWritten;
    }
#else
    fileSize = srcFile.size();
    srcFile.close();
#endif

    QString cleanTitle = baseName;
    cleanTitle.replace(QLatin1Char('_'), QLatin1Char(' '));
    cleanTitle.replace(QLatin1Char('-'), QLatin1Char(' '));
    cleanTitle = cleanTitle.trimmed();
    if (cleanTitle.isEmpty() || cleanTitle.startsWith(QStringLiteral("book 20"))) {
        cleanTitle = QStringLiteral("Imported Book");
    }

    BookItem item{
        QUuid::createUuid().toString(QUuid::WithoutBraces),
        cleanTitle,
        QStringLiteral("Local Edition"),
        normalizedFormat,
        finalPath,
        pickCoverAccent(cleanTitle),
        fileSize,
        0,
        1
    };

    bool handledByNativePdf = false;
    if (normalizedFormat == QStringLiteral("pdf") && PdfRenderProvider::isSupported()) {
        const int directPages = PdfRenderProvider::pageCount(finalPath);
        if (directPages > 0) {
            item.totalPages = directPages;
            QString pdfMetaTitle;
            QString pdfMetaAuthor;
            PdfRenderProvider::readMetadata(finalPath, &pdfMetaTitle, &pdfMetaAuthor);
            if (!pdfMetaTitle.isEmpty()) {
                item.title = pdfMetaTitle;
                item.coverAccent = pickCoverAccent(pdfMetaTitle);
            }
            if (!pdfMetaAuthor.isEmpty()) {
                item.author = pdfMetaAuthor;
            }
            const QString thumbPath = generatePdfCoverThumbnail(item.id, finalPath);
            if (!thumbPath.isEmpty()) {
                item.coverPath = thumbPath;
            }
            handledByNativePdf = true;
        }
    }

    // Parse real title, author, and readable text pages immediately for EPUB/MOBI
    // (or as fallback if a PDF could not be opened by the native renderer).
    // For native-rendered PDFs, text extraction stays lazy in loadBookPages() so import is instant.
    if (!handledByNativePdf) {
        QFile verifyFile(finalPath);
        if (verifyFile.open(QIODevice::ReadOnly)) {
            const QByteArray fullRaw = verifyFile.read(128ll * 1024ll * 1024ll);
            verifyFile.close();
            const pustak::ParsedBook parsed = pustak::EbookParser::parseBytes(
                reinterpret_cast<const uint8_t *>(fullRaw.constData()),
                static_cast<size_t>(fullRaw.size()),
                normalizedFormat.toStdString(),
                cleanTitle.toStdString()
            );

            if (!parsed.title.empty()) {
                const QString parsedTitle = QString::fromUtf8(parsed.title.data(), static_cast<qsizetype>(parsed.title.size())).trimmed();
                if (!parsedTitle.isEmpty()) {
                    item.title = parsedTitle;
                    item.coverAccent = pickCoverAccent(parsedTitle);
                }
            }
            if (!parsed.author.empty()) {
                const QString parsedAuthor = QString::fromUtf8(parsed.author.data(), static_cast<qsizetype>(parsed.author.size())).trimmed();
                if (!parsedAuthor.isEmpty()) {
                    item.author = parsedAuthor;
                }
            }

            QStringList pages;
            pages.reserve(static_cast<qsizetype>(parsed.pages.size()));
            for (const auto &pg : parsed.pages) {
                const QString qPage = QString::fromUtf8(pg.data(), static_cast<qsizetype>(pg.size())).trimmed();
                if (!qPage.isEmpty()) pages.append(qPage);
            }
            if (pages.isEmpty()) {
                const QString err = parsed.errorMessage.empty()
                    ? QStringLiteral("No readable text could be extracted from this book.")
                    : QString::fromUtf8(parsed.errorMessage.data(), static_cast<qsizetype>(parsed.errorMessage.size()));
                pages.append(QStringLiteral("%1\n\n%2").arg(item.title, err));
            }
            item.totalPages = pages.size();
            m_pageCache.insert(item.id, pages);
        }
    }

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
            m_pageCache.remove(bookId);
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
    if (!m_lastRemoved.coverPath.isEmpty()) {
        QFile::remove(m_lastRemoved.coverPath);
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
                {QStringLiteral("coverUrl"), resolveCoverUrl(book)},
                {QStringLiteral("fileSizeLabel"), formatFileSize(book.fileSizeBytes)},
                {QStringLiteral("currentPage"), book.currentPage},
                {QStringLiteral("totalPages"), book.totalPages}
            };
        }
    }
    return {};
}

QStringList BookManager::loadBookPages(const QString &bookId) {
    if (m_pageCache.contains(bookId)) {
        return m_pageCache.value(bookId);
    }

    for (int i = 0; i < m_books.size(); ++i) {
        if (m_books[i].id == bookId) {
            bool updated = false;
            const QStringList pages = extractPagesForBook(m_books[i], &updated);
            m_pageCache.insert(bookId, pages);
            if (updated) {
                const int visibleRow = m_visibleIndices.indexOf(i);
                if (visibleRow >= 0) {
                    emit dataChanged(
                        index(visibleRow),
                        index(visibleRow),
                        {TitleRole, AuthorRole, CurrentPageRole, TotalPagesRole, ProgressPercentRole}
                    );
                }
                saveIndexMetadata();
            }
            return pages;
        }
    }
    return {QStringLiteral("Select a book from your library to begin reading.")};
}

int BookManager::pdfPageCount(const QString &bookId) {
    if (!PdfRenderProvider::isSupported()) return 0;
    for (int i = 0; i < m_books.size(); ++i) {
        if (m_books[i].id == bookId) {
            const int cnt = PdfRenderProvider::pageCount(m_books[i].storedPath);
            if (cnt > 0 && m_books[i].totalPages != cnt) {
                m_books[i].totalPages = cnt;
                m_books[i].currentPage = qBound(0, m_books[i].currentPage, cnt - 1);
                const int visibleRow = m_visibleIndices.indexOf(i);
                if (visibleRow >= 0) {
                    emit dataChanged(
                        index(visibleRow),
                        index(visibleRow),
                        {CurrentPageRole, TotalPagesRole, ProgressPercentRole}
                    );
                }
                saveIndexMetadata();
            }
            return cnt;
        }
    }
    return 0;
}

QString BookManager::extractPageTextForTts(const QString &bookId, int pageIndex) {
    if (bookId.isEmpty() || pageIndex < 0) return {};

    for (const auto &book : m_books) {
        if (book.id != bookId) continue;

        if (book.format == QStringLiteral("pdf")) {
            // 1) Prefer Poppler-Qt6 native per-page text extraction when available
            const QString popplerText = PdfRenderProvider::extractPageText(book.storedPath, pageIndex).trimmed();
            if (!popplerText.isEmpty()) {
                return popplerText;
            }
            // 2) Fallback to existing built-in C++ EbookParser PDF text extractor
            const QStringList pages = loadBookPages(bookId);
            if (pageIndex < pages.size()) {
                const QString candidate = pages.at(pageIndex).trimmed();
                const bool isPlaceholder =
                    candidate.startsWith(QStringLiteral("Rendered PDF Page"), Qt::CaseInsensitive) ||
                    candidate.startsWith(QStringLiteral("No extractable text"), Qt::CaseInsensitive) ||
                    candidate.startsWith(QStringLiteral("Unable to extract"), Qt::CaseInsensitive);
                if (!candidate.isEmpty() && !isPlaceholder) {
                    return candidate;
                }
            }
            // Empty string signals image-only / scanned PDF page
            return {};
        }

        const QStringList pages = loadBookPages(bookId);
        if (pageIndex >= 0 && pageIndex < pages.size()) {
            return pages.at(pageIndex).trimmed();
        }
        return {};
    }
    return {};
}

QString BookManager::addHighlight(
    const QString &bookId,
    int pageNumber,
    const QString &excerpt,
    const QString &color,
    int startOffset,
    int endOffset
) {
    const QString cleaned = excerpt.trimmed();
    if (bookId.isEmpty() || cleaned.isEmpty()) return {};
    const QString newId = QUuid::createUuid().toString(QUuid::WithoutBraces);
    m_highlights.prepend(HighlightItem{
        newId,
        bookId,
        pageNumber,
        cleaned,
        color.isEmpty() ? QStringLiteral("amber") : color,
        QDateTime::currentDateTimeUtc().toString(Qt::ISODate),
        startOffset,
        endOffset
    });
    saveHighlights();
    emit highlightsChanged();
    return newId;
}

void BookManager::updateHighlight(
    const QString &highlightId,
    int startOffset,
    int endOffset,
    const QString &excerpt,
    const QString &color
) {
    if (highlightId.isEmpty()) return;
    for (int i = 0; i < m_highlights.size(); ++i) {
        if (m_highlights[i].id == highlightId) {
            if (startOffset >= 0 && endOffset > startOffset) {
                m_highlights[i].startOffset = startOffset;
                m_highlights[i].endOffset = endOffset;
            }
            const QString cleaned = excerpt.trimmed();
            if (!cleaned.isEmpty()) {
                m_highlights[i].excerpt = cleaned;
            }
            if (!color.isEmpty()) {
                m_highlights[i].color = color;
            }
            saveHighlights();
            emit highlightsChanged();
            return;
        }
    }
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
                {QStringLiteral("createdAt"), h.createdAt},
                {QStringLiteral("startOffset"), h.startOffset},
                {QStringLiteral("endOffset"), h.endOffset}
            });
        }
    }
    return result;
}

bool BookManager::toggleBookmark(const QString &bookId, int pageNumber) {
    if (bookId.isEmpty()) return false;
    const int safePage = qMax(0, pageNumber);
    for (int i = 0; i < m_bookmarks.size(); ++i) {
        if (m_bookmarks[i].bookId == bookId && m_bookmarks[i].pageNumber == safePage) {
            m_bookmarks.removeAt(i);
            saveBookmarks();
            emit bookmarksChanged();
            return false;
        }
    }
    m_bookmarks.append(BookmarkItem{
        QUuid::createUuid().toString(QUuid::WithoutBraces),
        bookId,
        safePage,
        QString(),
        QDateTime::currentDateTimeUtc().toString(Qt::ISODate)
    });
    std::sort(m_bookmarks.begin(), m_bookmarks.end(), [](const BookmarkItem &a, const BookmarkItem &b) {
        if (a.bookId != b.bookId) return a.bookId < b.bookId;
        return a.pageNumber < b.pageNumber;
    });
    saveBookmarks();
    emit bookmarksChanged();
    return true;
}

bool BookManager::isPageBookmarked(const QString &bookId, int pageNumber) const {
    if (bookId.isEmpty()) return false;
    for (const auto &b : m_bookmarks) {
        if (b.bookId == bookId && b.pageNumber == pageNumber) {
            return true;
        }
    }
    return false;
}

void BookManager::updateBookmarkLabel(const QString &bookmarkId, const QString &label) {
    if (bookmarkId.isEmpty()) return;
    const QString cleaned = label.trimmed().left(120);
    for (int i = 0; i < m_bookmarks.size(); ++i) {
        if (m_bookmarks[i].id == bookmarkId) {
            if (m_bookmarks[i].label != cleaned) {
                m_bookmarks[i].label = cleaned;
                saveBookmarks();
                emit bookmarksChanged();
            }
            return;
        }
    }
}

void BookManager::removeBookmark(const QString &bookmarkId) {
    for (int i = 0; i < m_bookmarks.size(); ++i) {
        if (m_bookmarks[i].id == bookmarkId) {
            m_bookmarks.removeAt(i);
            saveBookmarks();
            emit bookmarksChanged();
            return;
        }
    }
}

QVariantList BookManager::bookmarksForBook(const QString &bookId) const {
    QVector<BookmarkItem> matched;
    for (const auto &b : m_bookmarks) {
        if (b.bookId == bookId) {
            matched.append(b);
        }
    }
    std::sort(matched.begin(), matched.end(), [](const BookmarkItem &a, const BookmarkItem &b) {
        return a.pageNumber < b.pageNumber;
    });

    QVariantList result;
    result.reserve(matched.size());
    for (const auto &b : matched) {
        result.append(QVariantMap{
            {QStringLiteral("id"), b.id},
            {QStringLiteral("bookId"), b.bookId},
            {QStringLiteral("pageNumber"), b.pageNumber},
            {QStringLiteral("label"), b.label},
            {QStringLiteral("createdAt"), b.createdAt}
        });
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
            {QStringLiteral("totalPages"), b.totalPages},
            {QStringLiteral("coverPath"), b.coverPath}
        });
    }

    QFile file(metaPath);
    if (file.open(QIODevice::WriteOnly | QIODevice::Truncate)) {
        file.write(QJsonDocument(arr).toJson());
        file.flush();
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
            obj[QStringLiteral("totalPages")].toInt(4),
            obj[QStringLiteral("coverPath")].toString()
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
            {QStringLiteral("createdAt"), h.createdAt},
            {QStringLiteral("startOffset"), h.startOffset},
            {QStringLiteral("endOffset"), h.endOffset}
        });
    }

    QFile file(path);
    if (file.open(QIODevice::WriteOnly | QIODevice::Truncate)) {
        file.write(QJsonDocument(arr).toJson());
        file.flush();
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
            obj[QStringLiteral("createdAt")].toString(),
            obj[QStringLiteral("startOffset")].toInt(-1),
            obj[QStringLiteral("endOffset")].toInt(-1)
        });
    }
}

void BookManager::saveBookmarks() const {
    const QString path =
        QStandardPaths::writableLocation(QStandardPaths::AppConfigLocation) + QStringLiteral("/bookmarks.json");
    QDir().mkpath(QFileInfo(path).absolutePath());

    QJsonArray arr;
    for (const auto &b : m_bookmarks) {
        arr.append(QJsonObject{
            {QStringLiteral("id"), b.id},
            {QStringLiteral("bookId"), b.bookId},
            {QStringLiteral("pageNumber"), b.pageNumber},
            {QStringLiteral("label"), b.label},
            {QStringLiteral("createdAt"), b.createdAt}
        });
    }

    QFile file(path);
    if (file.open(QIODevice::WriteOnly | QIODevice::Truncate)) {
        file.write(QJsonDocument(arr).toJson());
        file.flush();
    }
}

void BookManager::loadBookmarks() {
    const QString path =
        QStandardPaths::writableLocation(QStandardPaths::AppConfigLocation) + QStringLiteral("/bookmarks.json");
    QFile file(path);
    if (!file.open(QIODevice::ReadOnly)) return;

    const auto arr = QJsonDocument::fromJson(file.readAll()).array();
    for (const auto &v : arr) {
        const auto obj = v.toObject();
        m_bookmarks.append(BookmarkItem{
            obj[QStringLiteral("id")].toString(),
            obj[QStringLiteral("bookId")].toString(),
            obj[QStringLiteral("pageNumber")].toInt(),
            obj[QStringLiteral("label")].toString(),
            obj[QStringLiteral("createdAt")].toString()
        });
    }
}
