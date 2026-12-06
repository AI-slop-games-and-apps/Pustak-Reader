#pragma once

#include <QAbstractListModel>
#include <QString>
#include <QVector>

struct NoteItem {
    QString id;
    QString bookId;
    QString bookTitle;
    int pageNumber = 0;
    QString filename;
    QString filePath;
    QString quote;
    QString content;
    QString createdAt;
};

class NotesManager : public QAbstractListModel {
    Q_OBJECT
    Q_PROPERTY(int count READ count NOTIFY countChanged)

public:
    enum Roles {
        IdRole = Qt::UserRole + 1,
        BookIdRole,
        BookTitleRole,
        PageNumberRole,
        FilenameRole,
        FilePathRole,
        QuoteRole,
        ContentRole,
        CreatedAtRole
    };

    explicit NotesManager(QObject *parent = nullptr);

    int rowCount(const QModelIndex &parent = QModelIndex()) const override;
    QVariant data(const QModelIndex &index, int role = Qt::DisplayRole) const override;
    QHash<int, QByteArray> roleNames() const override;

    int count() const { return m_notes.size(); }

    Q_INVOKABLE QString saveNoteAsSeparateFile(
        const QString &bookId,
        const QString &bookTitle,
        int pageNumber,
        const QString &highlightQuote,
        const QString &noteBody
    );
    Q_INVOKABLE bool deleteNote(const QString &noteId);

signals:
    void countChanged();

private:
    void saveIndex() const;
    void loadIndex();

    QVector<NoteItem> m_notes;
};
