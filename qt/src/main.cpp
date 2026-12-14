#include <QGuiApplication>
#include <QQmlApplicationEngine>
#include <QQmlContext>
#include <QUrl>

#include "BookManager.h"
#include "NotesManager.h"
#include "PdfRenderProvider.h"
#include "ThemeManager.h"
#include "TtsManager.h"

int main(int argc, char *argv[]) {
    QGuiApplication app(argc, argv);
    app.setOrganizationName(QStringLiteral("PustakReader"));
    app.setOrganizationDomain(QStringLiteral("io.pustakreader.app"));
    app.setApplicationName(QStringLiteral("Pustak Reader"));
    app.setApplicationVersion(QStringLiteral("1.0.0"));

    ThemeManager themeManager;
    themeManager.applyStyle();
    ThemeManager::setInstance(&themeManager);

    BookManager bookManager;
    NotesManager notesManager;
    TtsManager ttsManager;

    QQmlApplicationEngine engine;
    engine.addImageProvider(QStringLiteral("pdfpage"), new PdfRenderProvider());
    engine.rootContext()->setContextProperty(QStringLiteral("bookManager"), &bookManager);
    engine.rootContext()->setContextProperty(QStringLiteral("notesManager"), &notesManager);
    engine.rootContext()->setContextProperty(QStringLiteral("ttsManager"), &ttsManager);

    const QUrl url(QStringLiteral("qrc:/qt/qml/PustakReader/qml/Main.qml"));
    QObject::connect(
        &engine,
        &QQmlApplicationEngine::objectCreationFailed,
        &app,
        []() { QCoreApplication::exit(-1); },
        Qt::QueuedConnection
    );
    engine.load(url);

    return app.exec();
}
