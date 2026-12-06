#include "NotesManager.h"

#include <QDateTime>
#include <QDir>
#include <QFile>
#include <QRegularExpression>
#include <QStandardPaths>
#include <QTextStream>

NotesManager::NotesManager(QObject *parent) : QObject(parent) {}

QString NotesManager::saveNoteAsSeparateFile(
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
    const QString filePath = QStringLiteral("%1/%2_p%3_%4.md")
        .arg(baseDir, slug)
        .arg(pageNumber + 1, 3, 10, QLatin1Char('0'))
        .arg(stamp);

    QFile file(filePath);
    if (file.open(QIODevice::WriteOnly | QIODevice::Text)) {
        QTextStream out(&file);
        out << "---\n";
        out << "book: \"" << bookTitle << "\"\n";
        out << "page: " << (pageNumber + 1) << "\n";
        out << "created_at: \"" << QDateTime::currentDateTimeUtc().toString(Qt::ISODate) << "\"\n";
        out << "---\n\n";
        if (!highlightQuote.isEmpty()) {
            out << "> " << highlightQuote << "\n\n";
        }
        out << noteBody << "\n";
    }
    return filePath;
}
