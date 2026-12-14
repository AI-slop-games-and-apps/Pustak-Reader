#pragma once

#include <QImage>
#include <QQuickImageProvider>
#include <QString>

class PdfRenderProvider : public QQuickImageProvider {
public:
    PdfRenderProvider();
    ~PdfRenderProvider() override = default;

    QImage requestImage(const QString &id, QSize *size, const QSize &requestedSize) override;

    static bool isSupported();
    static int pageCount(const QString &filePath);
    static void readMetadata(const QString &filePath, QString *titleOut, QString *authorOut);
    static QImage renderPage(const QString &filePath, int pageIndex, int targetWidth);
    static QString extractPageText(const QString &filePath, int pageIndex);
};
