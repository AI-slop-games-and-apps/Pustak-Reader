#include "PdfRenderProvider.h"

#include <QMutex>
#include <QMutexLocker>
#include <QUrl>
#include <QtGlobal>

#if defined(Q_OS_ANDROID)
#include <QJniEnvironment>
#include <QJniObject>
#elif defined(PUSTAK_HAS_POPPLER_QT6)
#include <memory>
#include <poppler-qt6.h>
#endif

namespace {

QMutex &pdfMutex() {
    static QMutex m;
    return m;
}

#if defined(PUSTAK_HAS_POPPLER_QT6) && !defined(Q_OS_ANDROID)
QString &cachedPopplerPath() {
    static QString p;
    return p;
}

std::unique_ptr<Poppler::Document> &cachedPopplerDoc() {
    static std::unique_ptr<Poppler::Document> d;
    return d;
}

Poppler::Document *ensurePopplerDocumentLocked(const QString &filePath) {
    if (filePath.isEmpty()) return nullptr;
    auto &doc = cachedPopplerDoc();
    auto &cachedPath = cachedPopplerPath();
    if (doc && cachedPath == filePath) {
        return doc.get();
    }
    doc.reset();
    cachedPath.clear();
    auto loaded = Poppler::Document::load(filePath);
    if (!loaded || loaded->isLocked()) {
        return nullptr;
    }
    loaded->setRenderHint(Poppler::Document::Antialiasing, true);
    loaded->setRenderHint(Poppler::Document::TextAntialiasing, true);
    doc = std::move(loaded);
    cachedPath = filePath;
    return doc.get();
}
#endif

}  // namespace

PdfRenderProvider::PdfRenderProvider()
    : QQuickImageProvider(QQuickImageProvider::Image) {}

bool PdfRenderProvider::isSupported() {
#if defined(Q_OS_ANDROID) || defined(PUSTAK_HAS_POPPLER_QT6)
    return true;
#else
    return false;
#endif
}

int PdfRenderProvider::pageCount(const QString &filePath) {
    if (filePath.isEmpty()) return 0;

#if defined(Q_OS_ANDROID)
    QMutexLocker lock(&pdfMutex());
    const QJniObject jPath = QJniObject::fromString(filePath);
    const jint count = QJniObject::callStaticMethod<jint>(
        "io/pustakreader/app/PdfRenderBridge",
        "getPageCount",
        "(Ljava/lang/String;)I",
        jPath.object<jstring>()
    );
    QJniEnvironment env;
    if (env.checkAndClearExceptions()) {
        return 0;
    }
    return count > 0 ? static_cast<int>(count) : 0;
#elif defined(PUSTAK_HAS_POPPLER_QT6)
    QMutexLocker lock(&pdfMutex());
    Poppler::Document *doc = ensurePopplerDocumentLocked(filePath);
    return doc ? doc->numPages() : 0;
#else
    Q_UNUSED(filePath);
    return 0;
#endif
}

void PdfRenderProvider::readMetadata(const QString &filePath, QString *titleOut, QString *authorOut) {
    if (titleOut) titleOut->clear();
    if (authorOut) authorOut->clear();
    if (filePath.isEmpty()) return;

#if defined(PUSTAK_HAS_POPPLER_QT6) && !defined(Q_OS_ANDROID)
    QMutexLocker lock(&pdfMutex());
    Poppler::Document *doc = ensurePopplerDocumentLocked(filePath);
    if (!doc) return;
    if (titleOut) *titleOut = doc->info(QStringLiteral("Title")).trimmed();
    if (authorOut) *authorOut = doc->info(QStringLiteral("Author")).trimmed();
#else
    Q_UNUSED(filePath);
#endif
}

QImage PdfRenderProvider::renderPage(const QString &filePath, int pageIndex, int targetWidth) {
    if (filePath.isEmpty() || pageIndex < 0) return {};
    const int clampedWidth = qBound(240, targetWidth, 2400);

#if defined(Q_OS_ANDROID)
    QMutexLocker lock(&pdfMutex());
    const QJniObject jPath = QJniObject::fromString(filePath);
    const QJniObject jBytes = QJniObject::callStaticObjectMethod(
        "io/pustakreader/app/PdfRenderBridge",
        "renderPagePng",
        "(Ljava/lang/String;II)[B",
        jPath.object<jstring>(),
        static_cast<jint>(pageIndex),
        static_cast<jint>(clampedWidth)
    );
    QJniEnvironment env;
    if (env.checkAndClearExceptions() || !jBytes.isValid()) {
        return {};
    }
    const auto arr = jBytes.object<jbyteArray>();
    if (!arr) return {};
    const jsize len = env->GetArrayLength(arr);
    if (len <= 0) return {};
    QByteArray png(len, Qt::Uninitialized);
    env->GetByteArrayRegion(arr, 0, len, reinterpret_cast<jbyte *>(png.data()));
    QImage img;
    img.loadFromData(png, "PNG");
    return img;
#elif defined(PUSTAK_HAS_POPPLER_QT6)
    QMutexLocker lock(&pdfMutex());
    Poppler::Document *doc = ensurePopplerDocumentLocked(filePath);
    if (!doc || pageIndex >= doc->numPages()) return {};
    std::unique_ptr<Poppler::Page> page = doc->page(pageIndex);
    if (!page) return {};

    const QSizeF ptSize = page->pageSizeF();
    const double dpi = (ptSize.width() > 1.0)
        ? qBound(72.0, (static_cast<double>(clampedWidth) * 72.0) / ptSize.width(), 360.0)
        : 150.0;
    return page->renderToImage(dpi, dpi);
#else
    Q_UNUSED(filePath);
    Q_UNUSED(pageIndex);
    Q_UNUSED(clampedWidth);
    return {};
#endif
}

QImage PdfRenderProvider::requestImage(const QString &id, QSize *size, const QSize &requestedSize) {
    // Expected id format: "<pageIndex>/<targetWidth>/<percentEncodedFilePath>"
    const int firstSlash = id.indexOf(QLatin1Char('/'));
    if (firstSlash <= 0) return {};
    const int secondSlash = id.indexOf(QLatin1Char('/'), firstSlash + 1);
    if (secondSlash <= firstSlash + 1) return {};

    bool okPage = false;
    bool okWidth = false;
    const int pageIndex = id.left(firstSlash).toInt(&okPage);
    int targetWidth = id.mid(firstSlash + 1, secondSlash - firstSlash - 1).toInt(&okWidth);
    if (!okPage || pageIndex < 0) return {};
    if (!okWidth || targetWidth <= 0) {
        targetWidth = requestedSize.width() > 0 ? requestedSize.width() : 1080;
    }

    const QString encodedPath = id.mid(secondSlash + 1);
    const QString filePath = QUrl::fromPercentEncoding(encodedPath.toUtf8());

    QImage img = renderPage(filePath, pageIndex, targetWidth);
    if (size) {
        *size = img.size();
    }
    return img;
}
