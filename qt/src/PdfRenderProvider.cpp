#include "PdfRenderProvider.h"

#include <QMutex>
#include <QMutexLocker>
#include <QRectF>
#include <QUrl>
#include <QtGlobal>

#include <algorithm>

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

void applyDarkModeInvert(QImage &img, float invertAmount) {
    if (img.isNull() || invertAmount <= 0.0f) return;
    const float amt = std::clamp(invertAmount, 0.0f, 1.0f);
    const float keep = 1.0f - amt;

    if (img.format() != QImage::Format_ARGB32 && img.format() != QImage::Format_RGB32) {
        img = img.convertToFormat(QImage::Format_ARGB32);
    }

    const int width = img.width();
    const int height = img.height();
    for (int y = 0; y < height; ++y) {
        QRgb *line = reinterpret_cast<QRgb *>(img.scanLine(y));
        for (int x = 0; x < width; ++x) {
            const QRgb px = line[x];
            const int a = qAlpha(px);
            const float rn = static_cast<float>(qRed(px)) / 255.0f;
            const float gn = static_cast<float>(qGreen(px)) / 255.0f;
            const float bn = static_cast<float>(qBlue(px)) / 255.0f;

            const float r1 = rn * keep + (1.0f - rn) * amt;
            const float g1 = gn * keep + (1.0f - gn) * amt;
            const float b1 = bn * keep + (1.0f - bn) * amt;

            // W3C SVG/CSS feColorMatrix hueRotate(180deg): cos = -1, sin = 0
            const float r2 = std::clamp(-0.574f * r1 + 1.430f * g1 + 0.144f * b1, 0.0f, 1.0f);
            const float g2 = std::clamp(0.426f * r1 + 0.430f * g1 + 0.144f * b1, 0.0f, 1.0f);
            const float b2 = std::clamp(0.426f * r1 + 1.430f * g1 - 0.856f * b1, 0.0f, 1.0f);

            line[x] = qRgba(
                qRound(r2 * 255.0f),
                qRound(g2 * 255.0f),
                qRound(b2 * 255.0f),
                a
            );
        }
    }
}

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

QString PdfRenderProvider::extractPageText(const QString &filePath, int pageIndex) {
    if (filePath.isEmpty() || pageIndex < 0) return {};

#if defined(PUSTAK_HAS_POPPLER_QT6) && !defined(Q_OS_ANDROID)
    QMutexLocker lock(&pdfMutex());
    Poppler::Document *doc = ensurePopplerDocumentLocked(filePath);
    if (!doc || pageIndex >= doc->numPages()) return {};
    std::unique_ptr<Poppler::Page> page(doc->page(pageIndex));
    if (!page) return {};
    return page->text(QRectF()).trimmed();
#else
    Q_UNUSED(filePath);
    Q_UNUSED(pageIndex);
    return {};
#endif
}

QImage PdfRenderProvider::requestImage(const QString &id, QSize *size, const QSize &requestedSize) {
    // Expected id formats:
    //   "<pageIndex>/<targetWidth>/<percentEncodedFilePath>"
    //   "<pageIndex>/<targetWidth>/dark/<percentEncodedFilePath>"
    //   "<pageIndex>/<targetWidth>/oled/<percentEncodedFilePath>"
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

    QString encodedPath = id.mid(secondSlash + 1);
    float invertAmount = 0.0f;
    if (encodedPath.startsWith(QLatin1String("oled/"))) {
        invertAmount = 1.0f;
        encodedPath = encodedPath.mid(5);
    } else if (encodedPath.startsWith(QLatin1String("dark/"))) {
        invertAmount = 0.91f;
        encodedPath = encodedPath.mid(5);
    }

    const QString filePath = QUrl::fromPercentEncoding(encodedPath.toUtf8());

    QImage img = renderPage(filePath, pageIndex, targetWidth);
    if (invertAmount > 0.0f && !img.isNull()) {
        applyDarkModeInvert(img, invertAmount);
    }
    if (size) {
        *size = img.size();
    }
    return img;
}
