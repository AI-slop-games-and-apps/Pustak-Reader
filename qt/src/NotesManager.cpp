#include "NotesManager.h"

#include <QDateTime>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QRegularExpression>
#include <QStandardPaths>
#include <QTextStream>
#include <QUuid>

NotesManager::NotesManager(QObject *parent) : QAbstractListModel(parent) {
    loadIndex();
}

int NotesManager::rowCount(const QModelIndex &parent) const {
    return parent.isValid() ? 0 : m_notes.size();
}

QVariant NotesManager::data(const QModelIndex &index, int role) const {
    if (!index.isValid() || index.row() < 0 || index.row() >= m_notes.size()) {
        return {};
    }
    const auto &note = m_notes.at(index.row());
    switch (role) {
        case IdRole: return note.id;
        case BookIdRole: return note.bookId;
        case BookTitleRole: return note.bookTitle;
        case PageNumberRole: return note.pageNumber;
        case FilenameRole: return note.filename;
        case FilePathRole: return note.filePath;
        case QuoteRole: return note.quote;
        case ContentRole: return note.content;
        case CreatedAtRole: return note.createdAt;
    }
    return {};
}

QHash<int, QByteArray> NotesManager::roleNames() const {
    return {
        {IdRole, "noteId"},
        {BookIdRole, "bookId"},
        {BookTitleRole, "bookTitle"},
        {PageNumberRole, "pageNumber"},
        {FilenameRole, "filename"},
        {FilePathRole, "filePath"},
        {QuoteRole, "quote"},
        {ContentRole, "content"},
        {CreatedAtRole, "createdAt"}
    };
}

QString NotesManager::saveNoteAsSeparateFile(
    const QString &bookId,
    const QString &bookTitle,
    int pageNumber,
    const QString &highlightQuote,
    const QString &noteBody
) {
    QString slug = bookTitle.toLower().replace(QRegularExpression(QStringLiteral("[^a-z0-9]+")), QStringLiteral("-"));
    slug.remove(QRegularExpression(QStringLiteral("^-+|-+$")));
    if (slug.isEmpty()) {
        slug = QStringLiteral("untitled-book");
    }

    const QString baseDir =
#if defined(Q_OS_ANDROID)
        QStandardPaths::writableLocation(QStandardPaths::AppDataLocation) + QStringLiteral("/Notes/") + slug;
#else
        QStandardPaths::writableLocation(QStandardPaths::DocumentsLocation) + QStringLiteral("/PustakReader/Notes/") + slug;
#endif
    QDir().mkpath(baseDir);

    const QString stamp = QDateTime::currentDateTimeUtc().toString(QStringLiteral("yyyyMMdd-hhmmss"));
    const QString filename = QStringLiteral("%1_p%2_%3.md")
        .arg(slug)
        .arg(pageNumber + 1, 3, 10, QLatin1Char('0'))
        .arg(stamp);
    const QString filePath = baseDir + QLatin1Char('/') + filename;
    const QString nowIso = QDateTime::currentDateTimeUtc().toString(Qt::ISODate);

    QFile file(filePath);
    if (file.open(QIODevice::WriteOnly | QIODevice::Text)) {
        QTextStream out(&file);
        out << "---\n";
        out << "book: \"" << bookTitle << "\"\n";
        out << "page: " << (pageNumber + 1) << "\n";
        out << "created_at: \"" << nowIso << "\"\n";
        out << "---\n\n";
        if (!highlightQuote.trimmed().isEmpty()) {
            out << "> " << highlightQuote.trimmed() << "\n\n";
        }
        out << noteBody.trimmed() << "\n";
    }

    beginInsertRows(QModelIndex(), 0, 0);
    m_notes.prepend(NoteItem{
        QUuid::createUuid().toString(QUuid::WithoutBraces),
        bookId,
        bookTitle,
        pageNumber,
        filename,
        filePath,
        highlightQuote.trimmed(),
        noteBody.trimmed(),
        nowIso
    });
    endInsertRows();
    emit countChanged();
    saveIndex();

    return filePath;
}

bool NotesManager::deleteNote(const QString &noteId) {
    for (int i = 0; i < m_notes.size(); ++i) {
        if (m_notes[i].id == noteId) {
            QFile::remove(m_notes[i].filePath);
            beginRemoveRows(QModelIndex(), i, i);
            m_notes.removeAt(i);
            endRemoveRows();
            emit countChanged();
            saveIndex();
            return true;
        }
    }
    return false;
}

void NotesManager::saveIndex() const {
    const QString indexPath =
        QStandardPaths::writableLocation(QStandardPaths::AppConfigLocation) + QStringLiteral("/notes.json");
    QDir().mkpath(QFileInfo(indexPath).absolutePath());

    QJsonArray arr;
    for (const auto &n : m_notes) {
        arr.append(QJsonObject{
            {QStringLiteral("id"), n.id},
            {QStringLiteral("bookId"), n.bookId},
            {QStringLiteral("bookTitle"), n.bookTitle},
            {QStringLiteral("pageNumber"), n.pageNumber},
            {QStringLiteral("filename"), n.filename},
            {QStringLiteral("filePath"), n.filePath},
            {QStringLiteral("quote"), n.quote},
            {QStringLiteral("content"), n.content},
            {QStringLiteral("createdAt"), n.createdAt}
        });
    }

    QFile file(indexPath);
    if (file.open(QIODevice::WriteOnly)) {
        file.write(QJsonDocument(arr).toJson());
    }
}

void NotesManager::loadIndex() {
    const QString indexPath =
        QStandardPaths::writableLocation(QStandardPaths::AppConfigLocation) + QStringLiteral("/notes.json");
    QFile file(indexPath);
    if (!file.open(QIODevice::ReadOnly)) return;

    const auto arr = QJsonDocument::fromJson(file.readAll()).array();
    for (const auto &v : arr) {
        const auto obj = v.toObject();
        m_notes.append(NoteItem{
            obj[QStringLiteral("id")].toString(),
            obj[QStringLiteral("bookId")].toString(),
            obj[QStringLiteral("bookTitle")].toString(),
            obj[QStringLiteral("pageNumber")].toInt(),
            obj[QStringLiteral("filename")].toString(),
            obj[QStringLiteral("filePath")].toString(),
            obj[QStringLiteral("quote")].toString(),
            obj[QStringLiteral("content")].toString(),
            obj[QStringLiteral("createdAt")].toString()
        });
    }
}
