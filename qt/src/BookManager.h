#pragma once

#include <QAbstractListModel>
#include <QHash>
#include <QStringList>
#include <QUrl>
#include <QVariantList>
#include <QVector>

struct BookItem {
    QString id;
    QString title;
    QString author;
    QString format;      // "epub" | "mobi" | "pdf"
    QString storedPath;  // Copied subfolder path on Android/Linux; path-only on Web
    QString coverAccent;
    qint64 fileSizeBytes = 0;
    int currentPage = 0;
    int totalPages = 1;
    QString coverPath;
};

struct HighlightItem {
    QString id;
    QString bookId;
    int pageNumber = 0;
    QString excerpt;
    QString color; // "amber" | "mint" | "sky" | "rose"
    QString createdAt;
    int startOffset = -1;
    int endOffset = -1;
};

struct BookmarkItem {
    QString id;
    QString bookId;
    int pageNumber = 0;
    QString label;
    QString createdAt;
};

class BookManager : public QAbstractListModel {
    Q_OBJECT
    Q_PROPERTY(QString storagePolicyDescription READ storagePolicyDescription CONSTANT)
    Q_PROPERTY(int count READ count NOTIFY countChanged)
    Q_PROPERTY(int totalCount READ totalCount NOTIFY countChanged)
    Q_PROPERTY(bool directPdfSupported READ directPdfSupported CONSTANT)

public:
    enum Roles {
        IdRole = Qt::UserRole + 1,
        TitleRole,
        AuthorRole,
        FormatRole,
        StoredPathRole,
        CoverAccentRole,
        FileSizeLabelRole,
        CurrentPageRole,
        TotalPagesRole,
        ProgressPercentRole,
        CoverUrlRole
    };

    explicit BookManager(QObject *parent = nullptr);

    int rowCount(const QModelIndex &parent = QModelIndex()) const override;
    QVariant data(const QModelIndex &index, int role = Qt::DisplayRole) const override;
    QHash<int, QByteArray> roleNames() const override;

    QString storagePolicyDescription() const;
    int count() const { return m_visibleIndices.size(); }
    int totalCount() const { return m_books.size(); }
    bool directPdfSupported() const;

    Q_INVOKABLE void setFilter(const QString &query, const QString &format);
    Q_INVOKABLE bool importBook(const QUrl &sourceUrl);
    Q_INVOKABLE bool removeBook(const QString &bookId);
    Q_INVOKABLE bool undoLastRemove();
    Q_INVOKABLE QString lastRemovedTitle() const { return m_hasUndo ? m_lastRemoved.title : QString(); }
    Q_INVOKABLE void clearUndo();
    Q_INVOKABLE void updateProgress(const QString &bookId, int page);
    Q_INVOKABLE QVariantMap getBookById(const QString &bookId) const;
    Q_INVOKABLE QStringList loadBookPages(const QString &bookId);
    Q_INVOKABLE int pdfPageCount(const QString &bookId);
    Q_INVOKABLE QString extractPageTextForTts(const QString &bookId, int pageIndex);

    Q_INVOKABLE QString addHighlight(const QString &bookId, int pageNumber, const QString &excerpt, const QString &color, int startOffset = -1, int endOffset = -1);
    Q_INVOKABLE void updateHighlight(const QString &highlightId, int startOffset, int endOffset, const QString &excerpt, const QString &color);
    Q_INVOKABLE void removeHighlight(const QString &highlightId);
    Q_INVOKABLE QVariantList highlightsForBook(const QString &bookId) const;

    Q_INVOKABLE bool toggleBookmark(const QString &bookId, int pageNumber);
    Q_INVOKABLE bool isPageBookmarked(const QString &bookId, int pageNumber) const;
    Q_INVOKABLE void updateBookmarkLabel(const QString &bookmarkId, const QString &label);
    Q_INVOKABLE void removeBookmark(const QString &bookmarkId);
    Q_INVOKABLE QVariantList bookmarksForBook(const QString &bookId) const;

signals:
    void countChanged();
    void highlightsChanged();
    void bookmarksChanged();
    void undoChanged();
    void importError(const QString &message);

private:
    QString resolveDestinationDirectory() const;
    QString resolveCoverDirectory() const;
    QString generatePdfCoverThumbnail(const QString &bookId, const QString &pdfPath) const;
    QString resolveCoverUrl(const BookItem &book) const;
    QString formatFileSize(qint64 bytes) const;
    QString pickCoverAccent(const QString &seed) const;
    QString sanitizeFileName(const QString &rawName) const;
    QStringList extractPagesForBook(BookItem &book, bool *metadataUpdated = nullptr);
    void rebuildVisibleIndices();
    void saveIndexMetadata() const;
    void loadIndexMetadata();
    void saveHighlights() const;
    void loadHighlights();
    void saveBookmarks() const;
    void loadBookmarks();

    QVector<BookItem> m_books;
    QVector<int> m_visibleIndices;
    QString m_filterQuery;
    QString m_filterFormat = QStringLiteral("all");
    QHash<QString, QStringList> m_pageCache;
    QVector<HighlightItem> m_highlights;
    QVector<BookmarkItem> m_bookmarks;
    BookItem m_lastRemoved;
    bool m_hasUndo = false;
};
