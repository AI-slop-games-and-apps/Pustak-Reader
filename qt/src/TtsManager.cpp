#include "TtsManager.h"

#include <QCoreApplication>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QNetworkAccessManager>
#include <QNetworkReply>
#include <QNetworkRequest>
#include <QRegularExpression>
#include <QStandardPaths>
#include <QUuid>
#include <QVariantMap>

#if defined(Q_OS_ANDROID)
#include <QJniEnvironment>
#include <QJniObject>
#include <QtCore/qnativeinterface.h>
#elif !defined(Q_OS_WASM)
#include <QProcess>
#endif

namespace {

double clampRate(double rate) {
    if (rate < 0.75) return 0.75;
    if (rate > 2.0) return 2.0;
    return rate;
}

struct OfflineModelSpec {
    QString fileName;
    QString sizeLabel;
    QString downloadUrl;
    QString configUrl;
};

OfflineModelSpec resolveModelSpec(const QString &engineId, const QString &voiceId) {
    if (engineId == QStringLiteral("piper")) {
        if (voiceId.contains(QStringLiteral("amy"), Qt::CaseInsensitive)) {
            return {
                QStringLiteral("en_US-amy-medium.onnx"),
                QStringLiteral("~63 MB"),
                QStringLiteral("https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/amy/medium/en_US-amy-medium.onnx"),
                QStringLiteral("https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/amy/medium/en_US-amy-medium.onnx.json")
            };
        }
        if (voiceId.contains(QStringLiteral("alan"), Qt::CaseInsensitive)) {
            return {
                QStringLiteral("en_GB-alan-medium.onnx"),
                QStringLiteral("~63 MB"),
                QStringLiteral("https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_GB/alan/medium/en_GB-alan-medium.onnx"),
                QStringLiteral("https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_GB/alan/medium/en_GB-alan-medium.onnx.json")
            };
        }
        if (voiceId.contains(QStringLiteral("rohan"), Qt::CaseInsensitive)) {
            return {
                QStringLiteral("hi_IN-rohan-medium.onnx"),
                QStringLiteral("~63 MB"),
                QStringLiteral("https://huggingface.co/rhasspy/piper-voices/resolve/main/hi/hi_IN/rohan/medium/hi_IN-rohan-medium.onnx"),
                QStringLiteral("https://huggingface.co/rhasspy/piper-voices/resolve/main/hi/hi_IN/rohan/medium/hi_IN-rohan-medium.onnx.json")
            };
        }
        return {
            QStringLiteral("en_US-lessac-medium.onnx"),
            QStringLiteral("~63 MB"),
            QStringLiteral("https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/medium/en_US-lessac-medium.onnx"),
            QStringLiteral("https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/medium/en_US-lessac-medium.onnx.json")
        };
    }

    if (engineId == QStringLiteral("kokoro")) {
        return {
            QStringLiteral("kokoro-v1.0-quantized.onnx"),
            QStringLiteral("~92 MB"),
            QStringLiteral("https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/onnx/model_quantized.onnx"),
            QString()
        };
    }

    return {};
}

QString formatBytesHuman(qint64 bytes) {
    if (bytes <= 0) return QStringLiteral("0 MB");
    const double mb = static_cast<double>(bytes) / (1024.0 * 1024.0);
    return QStringLiteral("%1 MB").arg(mb, 0, 'f', 1);
}

}  // namespace

TtsManager::TtsManager(QObject *parent)
    : QObject(parent) {
#if defined(Q_OS_ANDROID)
    const QJniObject ctx = QNativeInterface::QAndroidApplication::context();
    if (ctx.isValid()) {
        QJniObject::callStaticMethod<void>(
            "io/pustakreader/app/TtsBridge",
            "init",
            "(Landroid/content/Context;)V",
            ctx.object<jobject>()
        );
    }
    m_androidPollTimer.setInterval(120);
    connect(&m_androidPollTimer, &QTimer::timeout, this, &TtsManager::pollAndroidBridge);
#elif !defined(Q_OS_WASM)
    m_genProgressTimer.setInterval(80);
    connect(&m_genProgressTimer, &QTimer::timeout, this, [this]() {
        if (m_phase == QStringLiteral("generating")) {
            const double next = qMin(0.92, m_progress + 0.06);
            if (next != m_progress) {
                m_progress = next;
                emit stateChanged();
            }
        } else {
            m_genProgressTimer.stop();
        }
    });
#endif
    refreshVoices();
}

TtsManager::~TtsManager() {
    cancelModelDownload();
    stop();
}

QString TtsManager::modelsDirectory() const {
    const QString base = QStandardPaths::writableLocation(QStandardPaths::AppDataLocation);
    return base + QStringLiteral("/tts-models");
}

void TtsManager::setState(
    const QString &phase,
    double progress,
    const QString &statusText,
    const QString &warningMessage
) {
    m_phase = phase;
    m_progress = qBound(0.0, progress, 1.0);
    m_statusText = statusText;
    m_warningMessage = warningMessage;
    emit stateChanged();
}

QStringList TtsManager::splitIntoChunks(const QString &text) const {
    const QString normalized = text.trimmed();
    if (normalized.isEmpty()) return {};

    const QStringList paragraphs = normalized.split(
        QRegularExpression(QStringLiteral("\\r?\\n+")),
        Qt::SkipEmptyParts
    );

    QStringList chunks;
    const QRegularExpression sentenceSplit(QStringLiteral("(?<=[.!?\\x{0964}])\\s+"));

    for (const QString &rawPara : paragraphs) {
        const QString para = rawPara.simplified();
        if (para.isEmpty()) continue;

        const QStringList sentences = para.split(sentenceSplit, Qt::SkipEmptyParts);
        QString buffer;
        for (const QString &s : sentences) {
            if (!buffer.isEmpty() && buffer.size() + 1 + s.size() > 260) {
                chunks.append(buffer);
                buffer = s;
            } else {
                buffer = buffer.isEmpty() ? s : (buffer + QLatin1Char(' ') + s);
            }
        }
        if (!buffer.isEmpty()) {
            chunks.append(buffer);
        }
    }
    return chunks;
}

void TtsManager::refreshVoices() {
    QVariantList voices;

#if defined(Q_OS_ANDROID)
    const QJniObject raw = QJniObject::callStaticObjectMethod(
        "io/pustakreader/app/TtsBridge",
        "listOfflineVoices",
        "()Ljava/lang/String;"
    );
    const QString joined = raw.isValid() ? raw.toString() : QString();
    const QStringList lines = joined.split(QLatin1Char('\n'), Qt::SkipEmptyParts);
    for (const QString &line : lines) {
        const QStringList cols = line.split(QLatin1Char('|'));
        if (cols.size() >= 3) {
            voices.append(QVariantMap{
                {QStringLiteral("id"), cols[0]},
                {QStringLiteral("name"), cols[1]},
                {QStringLiteral("lang"), cols[2]}
            });
        }
    }
#elif !defined(Q_OS_WASM)
    if (!QStandardPaths::findExecutable(QStringLiteral("espeak-ng")).isEmpty()) {
        voices.append(QVariantMap{
            {QStringLiteral("id"), QStringLiteral("en-us")},
            {QStringLiteral("name"), QStringLiteral("eSpeak NG · English (US)")},
            {QStringLiteral("lang"), QStringLiteral("en-US")}
        });
        voices.append(QVariantMap{
            {QStringLiteral("id"), QStringLiteral("en-gb")},
            {QStringLiteral("name"), QStringLiteral("eSpeak NG · English (UK)")},
            {QStringLiteral("lang"), QStringLiteral("en-GB")}
        });
        voices.append(QVariantMap{
            {QStringLiteral("id"), QStringLiteral("hi")},
            {QStringLiteral("name"), QStringLiteral("eSpeak NG · Hindi")},
            {QStringLiteral("lang"), QStringLiteral("hi-IN")}
        });
    } else if (!QStandardPaths::findExecutable(QStringLiteral("spd-say")).isEmpty()) {
        voices.append(QVariantMap{
            {QStringLiteral("id"), QStringLiteral("default")},
            {QStringLiteral("name"), QStringLiteral("Speech Dispatcher (OS Default)")},
            {QStringLiteral("lang"), QStringLiteral("en-US")}
        });
    }
#endif

    m_systemVoices = voices;
    emit voicesChanged();
}

QStringList TtsManager::installedModelsForEngine(const QString &engineId) const {
    QStringList results;
    const QString dirPath = modelsDirectory() + QLatin1Char('/') + engineId;
    QDir dir(dirPath);
    if (dir.exists()) {
        const QFileInfoList files = dir.entryInfoList(
            {QStringLiteral("*.onnx")},
            QDir::Files | QDir::Readable,
            QDir::Name
        );
        for (const QFileInfo &fi : files) {
            results.append(fi.fileName());
        }
    }
    return results;
}

bool TtsManager::importModelFile(const QString &engineId, const QUrl &sourceUrl) {
    const QString srcPath = sourceUrl.isLocalFile() ? sourceUrl.toLocalFile() : sourceUrl.toString();
    if (srcPath.isEmpty() || !QFileInfo::exists(srcPath)) return false;

    const QString targetDir = modelsDirectory() + QLatin1Char('/') + engineId;
    if (!QDir().mkpath(targetDir)) return false;

    const QFileInfo fi(srcPath);
    const QString destPath = targetDir + QLatin1Char('/') + fi.fileName();
    if (QFile::exists(destPath)) {
        QFile::remove(destPath);
    }
    const bool ok = QFile::copy(srcPath, destPath);
    if (ok) {
        m_modelsRevision += 1;
        emit modelsChanged();
        emit voicesChanged();
    }
    return ok;
}

bool TtsManager::isModelInstalled(const QString &engineId, const QString &voiceId) const {
    if (engineId.isEmpty() || engineId == QStringLiteral("system")) {
        return true;
    }
    const OfflineModelSpec spec = resolveModelSpec(engineId, voiceId);
    if (!spec.fileName.isEmpty()) {
        const QString exactPath = modelsDirectory() + QLatin1Char('/') + engineId + QLatin1Char('/') + spec.fileName;
        if (QFileInfo::exists(exactPath) && QFileInfo(exactPath).size() > 0) {
            return true;
        }
    }
    return !installedModelsForEngine(engineId).isEmpty();
}

QString TtsManager::modelSizeLabel(const QString &engineId, const QString &voiceId) const {
    if (engineId.isEmpty() || engineId == QStringLiteral("system")) {
        return QStringLiteral("Built-in");
    }
    return resolveModelSpec(engineId, voiceId).sizeLabel;
}

QString TtsManager::modelFileName(const QString &engineId, const QString &voiceId) const {
    if (engineId.isEmpty() || engineId == QStringLiteral("system")) {
        return {};
    }
    const QStringList installed = installedModelsForEngine(engineId);
    const OfflineModelSpec spec = resolveModelSpec(engineId, voiceId);
    if (!spec.fileName.isEmpty() && installed.contains(spec.fileName)) {
        return spec.fileName;
    }
    if (!installed.isEmpty()) {
        return installed.first();
    }
    return spec.fileName;
}

void TtsManager::cleanupActiveDownload(bool removePartialFile) {
    if (m_downloadReply) {
        m_downloadReply->disconnect(this);
        m_downloadReply->abort();
        m_downloadReply->deleteLater();
        m_downloadReply = nullptr;
    }
    if (m_downloadFile) {
        if (m_downloadFile->isOpen()) {
            m_downloadFile->close();
        }
        delete m_downloadFile;
        m_downloadFile = nullptr;
    }
    if (removePartialFile && !m_downloadPartPath.isEmpty()) {
        QFile::remove(m_downloadPartPath);
    }
    m_downloadPartPath.clear();
    m_downloadFinalPath.clear();
    m_downloadConfigUrl.clear();
}

void TtsManager::cancelModelDownload() {
    const bool wasDownloading = m_downloading;
    cleanupActiveDownload(true);
    m_downloading = false;
    m_downloadingEngine.clear();
    m_downloadProgress = 0.0;
    m_downloadStatus.clear();
    if (wasDownloading) {
        m_downloadError.clear();
        emit downloadStateChanged();
    }
}

void TtsManager::startConfigDownloadIfNeeded(const QString &configUrl, const QString &destPath) {
    if (configUrl.isEmpty() || destPath.isEmpty() || !m_netManager) return;
    QNetworkRequest req{QUrl(configUrl)};
    req.setAttribute(QNetworkRequest::RedirectPolicyAttribute, QNetworkRequest::NoLessSafeRedirectPolicy);
    QNetworkReply *cfgReply = m_netManager->get(req);
    connect(cfgReply, &QNetworkReply::finished, this, [cfgReply, destPath]() {
        if (cfgReply->error() == QNetworkReply::NoError) {
            QFile cfgFile(destPath);
            if (cfgFile.open(QIODevice::WriteOnly | QIODevice::Truncate)) {
                cfgFile.write(cfgReply->readAll());
                cfgFile.close();
            }
        }
        cfgReply->deleteLater();
    });
}

void TtsManager::downloadModel(const QString &engineId, const QString &voiceId) {
    if (engineId.isEmpty() || engineId == QStringLiteral("system")) {
        return;
    }
    cancelModelDownload();

    const OfflineModelSpec spec = resolveModelSpec(engineId, voiceId);
    if (spec.downloadUrl.isEmpty() || spec.fileName.isEmpty()) {
        m_downloadError = QStringLiteral("No download mirror available for this model.");
        emit downloadStateChanged();
        return;
    }

    const QString targetDir = modelsDirectory() + QLatin1Char('/') + engineId;
    if (!QDir().mkpath(targetDir)) {
        m_downloadError = QStringLiteral("Could not create local model storage folder.");
        emit downloadStateChanged();
        return;
    }

    m_downloadFinalPath = targetDir + QLatin1Char('/') + spec.fileName;
    m_downloadPartPath = m_downloadFinalPath + QStringLiteral(".part");
    m_downloadConfigUrl = spec.configUrl;

    QFile::remove(m_downloadPartPath);
    m_downloadFile = new QFile(m_downloadPartPath, this);
    if (!m_downloadFile->open(QIODevice::WriteOnly | QIODevice::Truncate)) {
        cleanupActiveDownload(true);
        m_downloadError = QStringLiteral("Unable to write downloaded model file.");
        emit downloadStateChanged();
        return;
    }

    if (!m_netManager) {
        m_netManager = new QNetworkAccessManager(this);
    }

    m_downloading = true;
    m_downloadingEngine = engineId;
    m_downloadProgress = 0.02;
    m_downloadStatus = QStringLiteral("Connecting (%1)…").arg(spec.sizeLabel);
    m_downloadError.clear();
    emit downloadStateChanged();

    QNetworkRequest req{QUrl(spec.downloadUrl)};
    req.setAttribute(QNetworkRequest::RedirectPolicyAttribute, QNetworkRequest::NoLessSafeRedirectPolicy);
    req.setRawHeader("User-Agent", "PustakReader/1.0");
    m_downloadReply = m_netManager->get(req);

    connect(m_downloadReply, &QNetworkReply::readyRead, this, [this]() {
        if (m_downloadReply && m_downloadFile && m_downloadFile->isOpen()) {
            m_downloadFile->write(m_downloadReply->readAll());
        }
    });

    connect(m_downloadReply, &QNetworkReply::downloadProgress, this, [this](qint64 received, qint64 total) {
        if (!m_downloading) return;
        if (total > 0) {
            const double ratio = static_cast<double>(received) / static_cast<double>(total);
            m_downloadProgress = qBound(0.02, ratio, 0.99);
            m_downloadStatus = QStringLiteral("Downloading… %1 / %2")
                .arg(formatBytesHuman(received), formatBytesHuman(total));
        } else {
            m_downloadProgress = qBound(0.05, static_cast<double>(received) / (65.0 * 1024.0 * 1024.0), 0.95);
            m_downloadStatus = QStringLiteral("Downloading… %1").arg(formatBytesHuman(received));
        }
        emit downloadStateChanged();
    });

    connect(m_downloadReply, &QNetworkReply::finished, this, [this]() {
        if (!m_downloadReply) return;
        const QNetworkReply::NetworkError netErr = m_downloadReply->error();
        const QString errStr = m_downloadReply->errorString();

        if (m_downloadFile && m_downloadFile->isOpen()) {
            m_downloadFile->write(m_downloadReply->readAll());
            m_downloadFile->flush();
            m_downloadFile->close();
        }

        const QString partPath = m_downloadPartPath;
        const QString finalPath = m_downloadFinalPath;
        const QString cfgUrl = m_downloadConfigUrl;

        cleanupActiveDownload(false);

        if (netErr != QNetworkReply::NoError) {
            QFile::remove(partPath);
            m_downloading = false;
            m_downloadingEngine.clear();
            m_downloadProgress = 0.0;
            m_downloadStatus.clear();
            if (netErr != QNetworkReply::OperationCanceledError) {
                m_downloadError = QStringLiteral("Download failed: %1").arg(errStr);
            }
            emit downloadStateChanged();
            return;
        }

        if (QFile::exists(finalPath)) {
            QFile::remove(finalPath);
        }
        const bool moved = QFile::rename(partPath, finalPath);
        if (!moved) {
            QFile::remove(partPath);
            m_downloading = false;
            m_downloadingEngine.clear();
            m_downloadProgress = 0.0;
            m_downloadStatus.clear();
            m_downloadError = QStringLiteral("Could not save downloaded model file.");
            emit downloadStateChanged();
            return;
        }

        if (!cfgUrl.isEmpty()) {
            startConfigDownloadIfNeeded(cfgUrl, finalPath + QStringLiteral(".json"));
        }

        m_downloading = false;
        m_downloadingEngine.clear();
        m_downloadProgress = 1.0;
        m_downloadStatus = QStringLiteral("Downloaded · Ready offline");
        m_downloadError.clear();
        m_modelsRevision += 1;
        emit modelsChanged();
        emit voicesChanged();
        emit downloadStateChanged();
    });
}

bool TtsManager::deleteDownloadedModel(const QString &engineId, const QString &voiceId) {
    if (engineId.isEmpty() || engineId == QStringLiteral("system")) {
        return false;
    }
    const QString file = modelFileName(engineId, voiceId);
    if (file.isEmpty()) return false;
    const QString targetPath = modelsDirectory() + QLatin1Char('/') + engineId + QLatin1Char('/') + file;
    const bool removed = QFile::remove(targetPath);
    QFile::remove(targetPath + QStringLiteral(".json"));
    if (removed) {
        m_modelsRevision += 1;
        emit modelsChanged();
        emit voicesChanged();
    }
    return removed;
}

void TtsManager::speakPageText(
    const QString &text,
    const QString &engineId,
    const QString &voiceId,
    double rate,
    const QString &pageLabel,
    bool isPdf
) {
    stop();

    const QStringList chunks = splitIntoChunks(text);
    if (chunks.isEmpty()) {
        setState(
            QStringLiteral("warning"),
            0.0,
            isPdf ? QStringLiteral("No selectable text on this PDF page")
                  : QStringLiteral("No readable text on this page"),
            isPdf ? QStringLiteral("This PDF page appears to be an image-only scan with no selectable text.")
                  : QStringLiteral("No readable text was found on this page.")
        );
        return;
    }

    const double safeRate = clampRate(rate);

#if defined(Q_OS_ANDROID)
    m_activePageLabel = pageLabel;
    setState(QStringLiteral("generating"), 0.12, QStringLiteral("Generating audio…"));

    const QString joined = chunks.join(QChar(0x001E));
    const QJniObject ctx = QNativeInterface::QAndroidApplication::context();
    const QJniObject jText = QJniObject::fromString(joined);
    const QJniObject jVoice = QJniObject::fromString(engineId == QStringLiteral("system") ? voiceId : QString());

    QJniObject::callStaticMethod<void>(
        "io/pustakreader/app/TtsBridge",
        "speakChunks",
        "(Landroid/content/Context;Ljava/lang/String;Ljava/lang/String;F)V",
        ctx.object<jobject>(),
        jText.object<jstring>(),
        jVoice.object<jstring>(),
        static_cast<jfloat>(safeRate)
    );
    m_androidPollTimer.start();
#elif !defined(Q_OS_WASM)
    m_sessionToken += 1;
    m_pendingChunks = chunks;
    m_chunkIndex = 0;
    m_activeEngine = engineId.isEmpty() ? QStringLiteral("system") : engineId;
    m_activeVoiceId = voiceId;
    m_activeRate = safeRate;
    m_activePageLabel = pageLabel;

    setState(QStringLiteral("generating"), 0.10, QStringLiteral("Generating audio…"));
    m_genProgressTimer.start();
    startNextLinuxChunk();
#else
    Q_UNUSED(engineId)
    Q_UNUSED(voiceId)
    Q_UNUSED(safeRate)
    Q_UNUSED(pageLabel)
    setState(
        QStringLiteral("error"),
        0.0,
        QStringLiteral("Offline TTS unavailable"),
        QStringLiteral("Use the web build for browser speech synthesis.")
    );
#endif
}

void TtsManager::updateRate(double rate) {
    const double safeRate = clampRate(rate);
#if defined(Q_OS_ANDROID)
    QJniObject::callStaticMethod<void>(
        "io/pustakreader/app/TtsBridge",
        "setSpeechRate",
        "(F)V",
        static_cast<jfloat>(safeRate)
    );
#elif !defined(Q_OS_WASM)
    m_activeRate = safeRate;
#else
    Q_UNUSED(safeRate)
#endif
}

void TtsManager::cleanupTempAudio() {
#if !defined(Q_OS_ANDROID) && !defined(Q_OS_WASM)
    if (!m_currentWavPath.isEmpty()) {
        QFile::remove(m_currentWavPath);
        m_currentWavPath.clear();
    }
#endif
}

void TtsManager::stop() {
#if defined(Q_OS_ANDROID)
    m_androidPollTimer.stop();
    QJniObject::callStaticMethod<void>(
        "io/pustakreader/app/TtsBridge",
        "stop",
        "()V"
    );
#elif !defined(Q_OS_WASM)
    m_sessionToken += 1;
    m_genProgressTimer.stop();
    m_pendingChunks.clear();
    m_chunkIndex = 0;
    if (m_synthProcess) {
        m_synthProcess->disconnect(this);
        m_synthProcess->kill();
        m_synthProcess->deleteLater();
        m_synthProcess = nullptr;
    }
    if (m_playProcess) {
        m_playProcess->disconnect(this);
        m_playProcess->kill();
        m_playProcess->deleteLater();
        m_playProcess = nullptr;
    }
    cleanupTempAudio();
#endif
    setState(QStringLiteral("idle"), 0.0, QString());
}

#if defined(Q_OS_ANDROID)
void TtsManager::pollAndroidBridge() {
    const jint st = QJniObject::callStaticMethod<jint>(
        "io/pustakreader/app/TtsBridge",
        "getState",
        "()I"
    );
    const jfloat prog = QJniObject::callStaticMethod<jfloat>(
        "io/pustakreader/app/TtsBridge",
        "getProgress",
        "()F"
    );

    if (st == 1) {
        const double p = qMin(0.92, m_progress + 0.08);
        setState(QStringLiteral("generating"), p, QStringLiteral("Generating audio…"));
    } else if (st == 2) {
        setState(
            QStringLiteral("playing"),
            static_cast<double>(prog),
            QStringLiteral("Reading %1").arg(m_activePageLabel)
        );
    } else if (st == 3) {
        m_androidPollTimer.stop();
        setState(QStringLiteral("idle"), 1.0, QString());
        emit pagePlaybackFinished();
    } else if (st == 4) {
        m_androidPollTimer.stop();
        const QJniObject errObj = QJniObject::callStaticObjectMethod(
            "io/pustakreader/app/TtsBridge",
            "getLastError",
            "()Ljava/lang/String;"
        );
        const QString err = errObj.isValid() ? errObj.toString() : QStringLiteral("Android offline TTS error.");
        setState(QStringLiteral("error"), 0.0, QStringLiteral("Offline TTS unavailable"), err);
    }
}
#elif !defined(Q_OS_WASM)

QString TtsManager::findAudioPlayerExecutable() const {
    const QStringList candidates = {
        QStringLiteral("pw-play"),
        QStringLiteral("paplay"),
        QStringLiteral("aplay")
    };
    for (const QString &bin : candidates) {
        const QString found = QStandardPaths::findExecutable(bin);
        if (!found.isEmpty()) return found;
    }
    return {};
}

QString TtsManager::findLocalOnnxModel(const QString &engineId, const QString &voiceId) const {
    const QStringList searchDirs = {
        modelsDirectory() + QLatin1Char('/') + engineId,
        QStringLiteral("/usr/share/piper-voices"),
        QDir::homePath() + QStringLiteral("/.local/share/piper")
    };
    const QString cleanHint = voiceId.section(QLatin1Char(':'), -1);

    QString fallbackFirst;
    for (const QString &dirPath : searchDirs) {
        QDir dir(dirPath);
        if (!dir.exists()) continue;
        const QFileInfoList files = dir.entryInfoList(
            {QStringLiteral("*.onnx")},
            QDir::Files | QDir::Readable,
            QDir::Name
        );
        for (const QFileInfo &fi : files) {
            if (fallbackFirst.isEmpty()) fallbackFirst = fi.absoluteFilePath();
            if (!cleanHint.isEmpty() && fi.fileName().contains(cleanHint, Qt::CaseInsensitive)) {
                return fi.absoluteFilePath();
            }
        }
    }
    return fallbackFirst;
}

void TtsManager::startNextLinuxChunk() {
    if (m_chunkIndex >= m_pendingChunks.size()) {
        m_genProgressTimer.stop();
        cleanupTempAudio();
        setState(QStringLiteral("idle"), 1.0, QString());
        emit pagePlaybackFinished();
        return;
    }

    const int token = m_sessionToken;
    const QString chunkText = m_pendingChunks.at(m_chunkIndex);
    const QString playerBin = findAudioPlayerExecutable();
    const QString piperBin = QStandardPaths::findExecutable(QStringLiteral("piper"));
    const QString espeakBin = QStandardPaths::findExecutable(QStringLiteral("espeak-ng"));
    const QString spdBin = QStandardPaths::findExecutable(QStringLiteral("spd-say"));

    cleanupTempAudio();
    const QString tmpWav = QDir::tempPath() + QStringLiteral("/pustak_tts_%1.wav")
        .arg(QUuid::createUuid().toString(QUuid::Id128).left(10));
    m_currentWavPath = tmpWav;

    // 1) Piper neural offline synthesis when selected and installed locally
    if (m_activeEngine == QStringLiteral("piper") && !piperBin.isEmpty() && !playerBin.isEmpty()) {
        const QString modelPath = findLocalOnnxModel(QStringLiteral("piper"), m_activeVoiceId);
        if (!modelPath.isEmpty()) {
            m_synthProcess = new QProcess(this);
            const double lengthScale = qBound(0.5, 1.0 / m_activeRate, 1.5);
            const QStringList args = {
                QStringLiteral("--model"), modelPath,
                QStringLiteral("--length_scale"), QString::number(lengthScale, 'f', 2),
                QStringLiteral("--output_file"), tmpWav
            };
            connect(m_synthProcess, QOverload<int, QProcess::ExitStatus>::of(&QProcess::finished),
                    this, [this, token, tmpWav](int exitCode, QProcess::ExitStatus) {
                if (token != m_sessionToken) return;
                if (m_synthProcess) {
                    m_synthProcess->deleteLater();
                    m_synthProcess = nullptr;
                }
                if (exitCode == 0 && QFileInfo::exists(tmpWav)) {
                    launchAudioPlayback(tmpWav);
                } else {
                    m_genProgressTimer.stop();
                    setState(QStringLiteral("error"), 0.0, QStringLiteral("Piper synthesis failed"),
                             QStringLiteral("Check that your local Piper .onnx and .onnx.json voice files are valid."));
                }
            });
            m_synthProcess->start(piperBin, args);
            m_synthProcess->write(chunkText.toUtf8());
            m_synthProcess->closeWriteChannel();
            return;
        }
    }

    // 2) Kokoro local offline synthesis via sherpa-onnx-offline-tts if installed locally
    if (m_activeEngine == QStringLiteral("kokoro") && !playerBin.isEmpty()) {
        const QString sherpaBin = QStandardPaths::findExecutable(QStringLiteral("sherpa-onnx-offline-tts"));
        const QString modelPath = findLocalOnnxModel(QStringLiteral("kokoro"), m_activeVoiceId);
        if (!sherpaBin.isEmpty() && !modelPath.isEmpty()) {
            m_synthProcess = new QProcess(this);
            const QStringList args = {
                QStringLiteral("--kokoro-model=%1").arg(modelPath),
                QStringLiteral("--output-filename=%1").arg(tmpWav),
                chunkText
            };
            connect(m_synthProcess, QOverload<int, QProcess::ExitStatus>::of(&QProcess::finished),
                    this, [this, token, tmpWav](int exitCode, QProcess::ExitStatus) {
                if (token != m_sessionToken) return;
                if (m_synthProcess) {
                    m_synthProcess->deleteLater();
                    m_synthProcess = nullptr;
                }
                if (exitCode == 0 && QFileInfo::exists(tmpWav)) {
                    launchAudioPlayback(tmpWav);
                } else {
                    m_genProgressTimer.stop();
                    setState(QStringLiteral("error"), 0.0, QStringLiteral("Kokoro synthesis failed"),
                             QStringLiteral("Check your local Kokoro ONNX voice files in Settings → TTS."));
                }
            });
            m_synthProcess->start(sherpaBin, args);
            return;
        }
    }

    // 3) OS Built-in offline synthesis via espeak-ng -> WAV + local audio player (or direct espeak-ng)
    if (!espeakBin.isEmpty()) {
        const int wpm = qBound(110, qRound(165.0 * m_activeRate), 340);
        QStringList args;
        if (!m_activeVoiceId.isEmpty() && !m_activeVoiceId.contains(QLatin1Char(':'))) {
            args << QStringLiteral("-v") << m_activeVoiceId;
        }
        args << QStringLiteral("-s") << QString::number(wpm);

        if (!playerBin.isEmpty()) {
            args << QStringLiteral("-w") << tmpWav << chunkText;
            m_synthProcess = new QProcess(this);
            connect(m_synthProcess, QOverload<int, QProcess::ExitStatus>::of(&QProcess::finished),
                    this, [this, token, tmpWav](int exitCode, QProcess::ExitStatus) {
                if (token != m_sessionToken) return;
                if (m_synthProcess) {
                    m_synthProcess->deleteLater();
                    m_synthProcess = nullptr;
                }
                if (exitCode == 0 && QFileInfo::exists(tmpWav)) {
                    launchAudioPlayback(tmpWav);
                } else {
                    m_genProgressTimer.stop();
                    setState(QStringLiteral("error"), 0.0, QStringLiteral("Offline TTS failed"),
                             QStringLiteral("Local espeak-ng synthesis returned an error."));
                }
            });
            m_synthProcess->start(espeakBin, args);
            return;
        }

        // Direct espeak-ng output if no wav player found
        m_genProgressTimer.stop();
        const double prog = static_cast<double>(m_chunkIndex) / static_cast<double>(qMax<qsizetype>(1, m_pendingChunks.size()));
        setState(QStringLiteral("playing"), prog, QStringLiteral("Reading %1").arg(m_activePageLabel));
        args << chunkText;
        m_playProcess = new QProcess(this);
        connect(m_playProcess, QOverload<int, QProcess::ExitStatus>::of(&QProcess::finished),
                this, [this, token](int, QProcess::ExitStatus) {
            if (token != m_sessionToken) return;
            if (m_playProcess) {
                m_playProcess->deleteLater();
                m_playProcess = nullptr;
            }
            m_chunkIndex += 1;
            startNextLinuxChunk();
        });
        m_playProcess->start(espeakBin, args);
        return;
    }

    // 4) Speech Dispatcher fallback on Linux/Droidian
    if (!spdBin.isEmpty()) {
        m_genProgressTimer.stop();
        const double prog = static_cast<double>(m_chunkIndex) / static_cast<double>(qMax<qsizetype>(1, m_pendingChunks.size()));
        setState(QStringLiteral("playing"), prog, QStringLiteral("Reading %1").arg(m_activePageLabel));
        const int spdRate = qBound(-50, qRound((m_activeRate - 1.0) * 100.0), 100);
        m_playProcess = new QProcess(this);
        connect(m_playProcess, QOverload<int, QProcess::ExitStatus>::of(&QProcess::finished),
                this, [this, token](int, QProcess::ExitStatus) {
            if (token != m_sessionToken) return;
            if (m_playProcess) {
                m_playProcess->deleteLater();
                m_playProcess = nullptr;
            }
            m_chunkIndex += 1;
            startNextLinuxChunk();
        });
        m_playProcess->start(spdBin, {QStringLiteral("-w"), QStringLiteral("-r"), QString::number(spdRate), chunkText});
        return;
    }

    m_genProgressTimer.stop();
    setState(
        QStringLiteral("error"),
        0.0,
        QStringLiteral("No offline TTS engine found"),
        QStringLiteral("Install espeak-ng, speech-dispatcher, or piper for local offline speech on Linux.")
    );
}

void TtsManager::launchAudioPlayback(const QString &wavPath) {
    const int token = m_sessionToken;
    const QString playerBin = findAudioPlayerExecutable();
    if (playerBin.isEmpty()) {
        m_genProgressTimer.stop();
        setState(QStringLiteral("error"), 0.0, QStringLiteral("No local audio player found"),
                 QStringLiteral("Install PipeWire (pw-play), PulseAudio (paplay), or ALSA (aplay)."));
        return;
    }

    m_genProgressTimer.stop();
    const double prog = static_cast<double>(m_chunkIndex) / static_cast<double>(qMax<qsizetype>(1, m_pendingChunks.size()));
    setState(QStringLiteral("playing"), prog, QStringLiteral("Reading %1").arg(m_activePageLabel));

    m_playProcess = new QProcess(this);
    connect(m_playProcess, QOverload<int, QProcess::ExitStatus>::of(&QProcess::finished),
            this, [this, token](int, QProcess::ExitStatus) {
        if (token != m_sessionToken) return;
        if (m_playProcess) {
            m_playProcess->deleteLater();
            m_playProcess = nullptr;
        }
        cleanupTempAudio();
        m_chunkIndex += 1;
        startNextLinuxChunk();
    });
    m_playProcess->start(playerBin, {wavPath});
}
#endif
