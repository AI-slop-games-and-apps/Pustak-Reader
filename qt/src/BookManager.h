#pragma once

#include <QAbstractListModel>
#include <QStringList>
#include <QUrl>
#include <QVector>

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
    Q_PROPERTY(int count READ count NOTIFY countChanged)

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
    int count() const { return m_books.size(); }

    Q_INVOKABLE bool importBook(const QUrl &sourceUrl);
    Q_INVOKABLE bool removeBook(const QString &bookId);
    Q_INVOKABLE void updateProgress(const QString &bookId, int page);
    Q_INVOKABLE QStringList loadBookPages(const QString &bookId) const;

signals:
    void countChanged();

private:
    QString resolveDestinationDirectory() const;
    void saveIndexMetadata() const;
    void loadIndexMetadata();

    QVector<BookItem> m_books;
};
