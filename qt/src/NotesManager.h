#pragma once

#include <QObject>
#include <QString>

class NotesManager : public QObject {
    Q_OBJECT

public:
    explicit NotesManager(QObject *parent = nullptr);

    Q_INVOKABLE QString saveNoteAsSeparateFile(
        const QString &bookTitle,
        int pageNumber,
        const QString &highlightQuote,
        const QString &noteBody
    );
};
