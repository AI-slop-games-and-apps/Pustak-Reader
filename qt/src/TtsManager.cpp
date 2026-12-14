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
#include <QDirIterator>
#include <QProcess>
#include <QProcessEnvironment>
#include <QSysInfo>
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

#if !defined(Q_OS_ANDROID) && !defined(Q_OS_WASM)
int resolveKokoroSpeakerId(const QString &voiceId) {
    if (voiceId.contains(QStringLiteral("bella"), Qt::CaseInsensitive)) return 1;
    if (voiceId.contains(QStringLiteral("michael"), Qt::CaseInsensitive)) return 6;
    if (voiceId.contains(QStringLiteral("george"), Qt::CaseInsensitive)) return 8;
    return 0;
}

void ensureExecutableBit(const QString &filePath) {
    if (filePath.isEmpty() || !QFileInfo::exists(filePath)) return;
    QFile f(filePath);
    const QFile::Permissions perms = f.permissions();
    f.setPermissions(perms | QFile::ExeOwner | QFile::ExeGroup | QFile::ExeOther);
}
#endif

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
        if (m_phase == QStringLiteral("generating") && !m_downloading) {
            const double next = qMin(0.92, m_progress + 0.06);
            if (next != m_progress) {
                m_progress = next;
                emit stateChanged();
            }
        } else if (m_phase != QStringLiteral("generating")) {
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
    const jboolean ready = QJniObject::callStaticMethod<jboolean>(
        "io/pustakreader/app/TtsBridge",
        "isReady",
        "()Z"
    );
    if (!ready) {
        const QJniObject ctx = QNativeInterface::QAndroidApplication::context();
        if (ctx.isValid()) {
            QJniObject::callStaticMethod<void>(
                "io/pustakreader/app/TtsBridge",
                "init",
                "(Landroid/content/Context;)V",
                ctx.object<jobject>()
            );
        }
    }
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
    if (!findExecutableInStandardPaths(QStringLiteral("espeak-ng")).isEmpty() ||
        !findExecutableInStandardPaths(QStringLiteral("espeak")).isEmpty()) {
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
    } else if (!findExecutableInStandardPaths(QStringLiteral("spd-say")).isEmpty()) {
        voices.append(QVariantMap{
            {QStringLiteral("id"), QStringLiteral("default")},
            {QStringLiteral("name"), QStringLiteral("Speech Dispatcher (OS Default)")},
            {QStringLiteral("lang"), QStringLiteral("en-US")}
        });
    } else if (!findExecutableInStandardPaths(QStringLiteral("flite")).isEmpty()) {
        voices.append(QVariantMap{
            {QStringLiteral("id"), QStringLiteral("default")},
            {QStringLiteral("name"), QStringLiteral("Flite Offline Voice")},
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
#if !defined(Q_OS_ANDROID) && !defined(Q_OS_WASM)
    if (engineId == QStringLiteral("kokoro")) {
        const QString bundleDir = findLocalKokoroBundleDir();
        if (!bundleDir.isEmpty() && !results.contains(QStringLiteral("kokoro-en-v0_19/model.onnx"))) {
            results.prepend(QStringLiteral("kokoro-en-v0_19/model.onnx"));
        }
    }
#endif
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

#if !defined(Q_OS_ANDROID) && !defined(Q_OS_WASM)
    if (engineId == QStringLiteral("piper")) {
        const QString modelPath = findLocalOnnxModel(QStringLiteral("piper"), voiceId);
        return !modelPath.isEmpty() && !findPiperExecutable().isEmpty();
    }
    if (engineId == QStringLiteral("kokoro")) {
        return !findLocalKokoroBundleDir().isEmpty() && !findSherpaTtsExecutable().isEmpty();
    }
#endif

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
#if !defined(Q_OS_ANDROID) && !defined(Q_OS_WASM)
    if (engineId == QStringLiteral("piper")) {
        const bool hasModel = !findLocalOnnxModel(QStringLiteral("piper"), voiceId).isEmpty();
        const bool hasBin = !findPiperExecutable().isEmpty();
        if (hasModel && !hasBin) {
            return QStringLiteral("~22 MB engine");
        }
        return hasBin ? QStringLiteral("~63 MB") : QStringLiteral("~85 MB");
    }
    if (engineId == QStringLiteral("kokoro")) {
        const bool hasBundle = !findLocalKokoroBundleDir().isEmpty();
        const bool hasBin = !findSherpaTtsExecutable().isEmpty();
        if (hasBundle && !hasBin) {
            return QStringLiteral("~28 MB engine");
        }
        return hasBin ? QStringLiteral("~115 MB") : QStringLiteral("~145 MB");
    }
#endif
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
#if !defined(Q_OS_ANDROID) && !defined(Q_OS_WASM)
    if (m_extractProcess) {
        m_extractProcess->disconnect(this);
        m_extractProcess->kill();
        m_extractProcess->deleteLater();
        m_extractProcess = nullptr;
    }
#endif
}

void TtsManager::cancelModelDownload() {
    const bool wasDownloading = m_downloading;
    cleanupActiveDownload(true);
    m_downloadQueue.clear();
    m_downloadTaskIndex = 0;
    m_downloadTotalTasks = 0;
    m_resumePlaybackAfterDownload = false;
    m_downloading = false;
    m_downloadingEngine.clear();
    m_downloadProgress = 0.0;
    m_downloadStatus.clear();
    if (wasDownloading) {
        m_downloadError.clear();
        emit downloadStateChanged();
    }
}

void TtsManager::startDownloadQueue(
    const QString &engineId,
    const QList<DownloadTask> &tasks,
    bool resumePlaybackOnComplete
) {
    cancelModelDownload();
    if (tasks.isEmpty()) {
        if (resumePlaybackOnComplete) {
#if !defined(Q_OS_ANDROID) && !defined(Q_OS_WASM)
            startNextLinuxChunk();
#endif
        }
        return;
    }

    if (!m_netManager) {
        m_netManager = new QNetworkAccessManager(this);
    }

    m_downloadQueue = tasks;
    m_downloadTaskIndex = 0;
    m_downloadTotalTasks = static_cast<int>(tasks.size());
    m_resumePlaybackAfterDownload = resumePlaybackOnComplete;
    m_downloading = true;
    m_downloadingEngine = engineId;
    m_downloadProgress = 0.02;
    m_downloadStatus = tasks.first().label;
    m_downloadError.clear();
    emit downloadStateChanged();

    if (m_resumePlaybackAfterDownload) {
        setState(QStringLiteral("generating"), 0.05, tasks.first().label);
    }

    startNextDownloadTask();
}

void TtsManager::finishDownloadQueue(bool success, const QString &errorMessage) {
    const bool shouldResume = m_resumePlaybackAfterDownload;
    cleanupActiveDownload(!success);
    m_downloadQueue.clear();
    m_downloadTaskIndex = 0;
    m_downloadTotalTasks = 0;
    m_resumePlaybackAfterDownload = false;
    m_downloading = false;
    m_downloadingEngine.clear();

    if (success) {
        m_downloadProgress = 1.0;
        m_downloadStatus = QStringLiteral("Downloaded · Ready offline");
        m_downloadError.clear();
        m_modelsRevision += 1;
        emit modelsChanged();
        emit voicesChanged();
        emit downloadStateChanged();

        if (shouldResume) {
#if !defined(Q_OS_ANDROID) && !defined(Q_OS_WASM)
            setState(QStringLiteral("generating"), 0.15, QStringLiteral("Generating audio…"));
            m_genProgressTimer.start();
            startNextLinuxChunk();
#endif
        }
    } else {
        m_downloadProgress = 0.0;
        m_downloadStatus.clear();
        m_downloadError = errorMessage;
        emit downloadStateChanged();
        if (shouldResume) {
            setState(
                QStringLiteral("error"),
                0.0,
                QStringLiteral("Offline engine install failed"),
                errorMessage.isEmpty() ? QStringLiteral("Could not download the offline speech runtime.") : errorMessage
            );
        }
    }
}

void TtsManager::startNextDownloadTask() {
    if (!m_downloading) return;
    if (m_downloadTaskIndex >= m_downloadQueue.size()) {
        finishDownloadQueue(true);
        return;
    }

    const DownloadTask task = m_downloadQueue.at(m_downloadTaskIndex);
    const QFileInfo destInfo(task.destPath);
    if (!QDir().mkpath(destInfo.absolutePath())) {
        if (task.optional) {
            m_downloadTaskIndex += 1;
            startNextDownloadTask();
            return;
        }
        finishDownloadQueue(false, QStringLiteral("Could not create local storage folder."));
        return;
    }

    m_downloadPartPath = task.destPath + QStringLiteral(".part");
    QFile::remove(m_downloadPartPath);
    m_downloadFile = new QFile(m_downloadPartPath, this);
    if (!m_downloadFile->open(QIODevice::WriteOnly | QIODevice::Truncate)) {
        if (task.optional) {
            cleanupActiveDownload(true);
            m_downloadTaskIndex += 1;
            startNextDownloadTask();
            return;
        }
        finishDownloadQueue(false, QStringLiteral("Unable to write downloaded file."));
        return;
    }

    const double baseRatio = static_cast<double>(m_downloadTaskIndex) / static_cast<double>(qMax(1, m_downloadTotalTasks));
    m_downloadProgress = qBound(0.02, baseRatio, 0.96);
    m_downloadStatus = task.label;
    emit downloadStateChanged();
    if (m_resumePlaybackAfterDownload) {
        setState(QStringLiteral("generating"), qBound(0.05, m_downloadProgress, 0.92), task.label);
    }

    QNetworkRequest req{QUrl(task.url)};
    req.setAttribute(QNetworkRequest::RedirectPolicyAttribute, QNetworkRequest::NoLessSafeRedirectPolicy);
    req.setRawHeader("User-Agent", "PustakReader/1.0");
    m_downloadReply = m_netManager->get(req);

    connect(m_downloadReply, &QNetworkReply::readyRead, this, [this]() {
        if (m_downloadReply && m_downloadFile && m_downloadFile->isOpen()) {
            m_downloadFile->write(m_downloadReply->readAll());
        }
    });

    connect(m_downloadReply, &QNetworkReply::downloadProgress, this, [this, task](qint64 received, qint64 total) {
        if (!m_downloading) return;
        double taskRatio = 0.1;
        if (total > 0) {
            taskRatio = qBound(0.02, static_cast<double>(received) / static_cast<double>(total), 0.99);
            m_downloadStatus = QStringLiteral("%1 (%2 / %3)")
                .arg(task.label, formatBytesHuman(received), formatBytesHuman(total));
        } else {
            taskRatio = qBound(0.05, static_cast<double>(received) / (65.0 * 1024.0 * 1024.0), 0.95);
            m_downloadStatus = QStringLiteral("%1 (%2)").arg(task.label, formatBytesHuman(received));
        }
        const double totalSteps = static_cast<double>(qMax(1, m_downloadTotalTasks));
        const double overall = (static_cast<double>(m_downloadTaskIndex) + taskRatio) / totalSteps;
        m_downloadProgress = qBound(0.02, overall, 0.98);
        emit downloadStateChanged();
        if (m_resumePlaybackAfterDownload) {
            setState(QStringLiteral("generating"), qBound(0.05, m_downloadProgress, 0.94), m_downloadStatus);
        }
    });

    connect(m_downloadReply, &QNetworkReply::finished, this, [this, task]() {
        if (!m_downloadReply) return;
        const QNetworkReply::NetworkError netErr = m_downloadReply->error();
        const QString errStr = m_downloadReply->errorString();

        if (m_downloadFile && m_downloadFile->isOpen()) {
            m_downloadFile->write(m_downloadReply->readAll());
            m_downloadFile->flush();
            m_downloadFile->close();
        }

        const QString partPath = m_downloadPartPath;
        cleanupActiveDownload(false);

        if (netErr != QNetworkReply::NoError) {
            QFile::remove(partPath);
            if (netErr == QNetworkReply::OperationCanceledError) {
                return;
            }
            if (task.optional) {
                m_downloadTaskIndex += 1;
                startNextDownloadTask();
                return;
            }
            finishDownloadQueue(false, QStringLiteral("Download failed: %1").arg(errStr));
            return;
        }

        if (QFile::exists(task.destPath)) {
            QFile::remove(task.destPath);
        }
        if (!QFile::rename(partPath, task.destPath)) {
            QFile::remove(partPath);
            if (task.optional) {
                m_downloadTaskIndex += 1;
                startNextDownloadTask();
                return;
            }
            finishDownloadQueue(false, QStringLiteral("Could not save downloaded file."));
            return;
        }

#if !defined(Q_OS_ANDROID) && !defined(Q_OS_WASM)
        if (!task.extractDir.isEmpty()) {
            extractArchiveAndContinue(task.destPath, task.extractDir, task.label);
            return;
        }
#endif

        m_downloadTaskIndex += 1;
        startNextDownloadTask();
    });
}

void TtsManager::downloadModel(const QString &engineId, const QString &voiceId) {
    if (engineId.isEmpty() || engineId == QStringLiteral("system")) {
        return;
    }

    const OfflineModelSpec spec = resolveModelSpec(engineId, voiceId);
    if (spec.downloadUrl.isEmpty() || spec.fileName.isEmpty()) {
        m_downloadError = QStringLiteral("No download mirror available for this model.");
        emit downloadStateChanged();
        return;
    }

    QList<DownloadTask> tasks;
    const QString targetDir = modelsDirectory() + QLatin1Char('/') + engineId;

#if !defined(Q_OS_ANDROID) && !defined(Q_OS_WASM)
    if (engineId == QStringLiteral("piper")) {
        const QString finalPath = targetDir + QLatin1Char('/') + spec.fileName;
        if (!QFileInfo::exists(finalPath) || QFileInfo(finalPath).size() <= 0) {
            tasks.append({
                spec.downloadUrl,
                finalPath,
                QString(),
                QStringLiteral("Downloading Piper voice…"),
                false
            });
        }
        if (!spec.configUrl.isEmpty()) {
            const QString cfgPath = finalPath + QStringLiteral(".json");
            if (!QFileInfo::exists(cfgPath) || QFileInfo(cfgPath).size() <= 0) {
                tasks.append({
                    spec.configUrl,
                    cfgPath,
                    QString(),
                    QStringLiteral("Downloading voice config…"),
                    false
                });
            }
        }
        if (findPiperExecutable().isEmpty()) {
            const QString runtimeUrl = piperRuntimeArchiveUrl();
            if (!runtimeUrl.isEmpty()) {
                const QString runtimeDir = modelsDirectory() + QStringLiteral("/runtime/piper");
                tasks.append({
                    runtimeUrl,
                    runtimeDir + QStringLiteral("/piper-runtime.tar.gz"),
                    runtimeDir,
                    QStringLiteral("Downloading Piper engine…"),
                    false
                });
            }
        }
    } else if (engineId == QStringLiteral("kokoro")) {
        if (findLocalKokoroBundleDir().isEmpty()) {
            tasks.append({
                QStringLiteral("https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-en-v0_19.tar.bz2"),
                targetDir + QStringLiteral("/kokoro-en-v0_19.tar.bz2"),
                targetDir,
                QStringLiteral("Downloading Kokoro voice bundle…"),
                false
            });
        }
        if (findSherpaTtsExecutable().isEmpty()) {
            const QString sherpaUrl = sherpaRuntimeArchiveUrl();
            if (!sherpaUrl.isEmpty()) {
                const QString runtimeDir = modelsDirectory() + QStringLiteral("/runtime/sherpa-onnx");
                tasks.append({
                    sherpaUrl,
                    runtimeDir + QStringLiteral("/sherpa-onnx-runtime.tar.bz2"),
                    runtimeDir,
                    QStringLiteral("Downloading Kokoro engine…"),
                    false
                });
            }
        }
    }
#else
    const QString finalPath = targetDir + QLatin1Char('/') + spec.fileName;
    tasks.append({
        spec.downloadUrl,
        finalPath,
        QString(),
        QStringLiteral("Downloading model…"),
        false
    });
    if (!spec.configUrl.isEmpty()) {
        tasks.append({
            spec.configUrl,
            finalPath + QStringLiteral(".json"),
            QString(),
            QStringLiteral("Downloading voice config…"),
            true
        });
    }
#endif

    if (tasks.isEmpty()) {
        m_modelsRevision += 1;
        emit modelsChanged();
        return;
    }

    startDownloadQueue(engineId, tasks, false);
}

bool TtsManager::deleteDownloadedModel(const QString &engineId, const QString &voiceId) {
    if (engineId.isEmpty() || engineId == QStringLiteral("system")) {
        return false;
    }
    bool removed = false;
#if !defined(Q_OS_ANDROID) && !defined(Q_OS_WASM)
    if (engineId == QStringLiteral("kokoro")) {
        const QString bundleDir = findLocalKokoroBundleDir();
        if (!bundleDir.isEmpty()) {
            QDir dir(bundleDir);
            removed = dir.removeRecursively() || removed;
        }
    }
#endif
    const QString file = modelFileName(engineId, voiceId);
    if (!file.isEmpty() && !file.contains(QLatin1Char('/'))) {
        const QString targetPath = modelsDirectory() + QLatin1Char('/') + engineId + QLatin1Char('/') + file;
        removed = QFile::remove(targetPath) || removed;
        QFile::remove(targetPath + QStringLiteral(".json"));
    }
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
    if (m_resumePlaybackAfterDownload && m_downloading) {
        cancelModelDownload();
    }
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

QString TtsManager::findExecutableInStandardPaths(const QString &name) const {
    const QString direct = QStandardPaths::findExecutable(name);
    if (!direct.isEmpty()) return direct;

    const QStringList extraDirs = {
        QDir::homePath() + QStringLiteral("/.local/bin"),
        QStringLiteral("/usr/local/bin"),
        QStringLiteral("/usr/bin"),
        QStringLiteral("/bin")
    };
    for (const QString &dir : extraDirs) {
        const QString candidate = dir + QLatin1Char('/') + name;
        const QFileInfo fi(candidate);
        if (fi.exists() && fi.isFile() && fi.isExecutable()) {
            return fi.absoluteFilePath();
        }
    }
    return {};
}

QString TtsManager::findAudioPlayerExecutable() const {
    const QStringList candidates = {
        QStringLiteral("pw-play"),
        QStringLiteral("paplay"),
        QStringLiteral("aplay"),
        QStringLiteral("gst-play-1.0"),
        QStringLiteral("ffplay"),
        QStringLiteral("mpv")
    };
    for (const QString &bin : candidates) {
        const QString found = findExecutableInStandardPaths(bin);
        if (!found.isEmpty()) return found;
    }
    return {};
}

QString TtsManager::findPiperExecutable() const {
    const QString runtimeBase = modelsDirectory() + QStringLiteral("/runtime/piper");
    const QStringList bundledCandidates = {
        runtimeBase + QStringLiteral("/piper/piper"),
        runtimeBase + QStringLiteral("/piper")
    };
    for (const QString &cand : bundledCandidates) {
        const QFileInfo fi(cand);
        if (fi.exists() && fi.isFile()) {
            if (!fi.isExecutable()) {
                ensureExecutableBit(fi.absoluteFilePath());
            }
            if (QFileInfo(cand).isExecutable()) {
                return fi.absoluteFilePath();
            }
        }
    }

    const QString sysPiper = findExecutableInStandardPaths(QStringLiteral("piper"));
    if (!sysPiper.isEmpty()) return sysPiper;

    const QString sysPiperTts = findExecutableInStandardPaths(QStringLiteral("piper-tts"));
    if (!sysPiperTts.isEmpty()) return sysPiperTts;

    const QStringList userFallbacks = {
        QDir::homePath() + QStringLiteral("/.local/share/piper/piper"),
        QDir::homePath() + QStringLiteral("/.local/share/piper-tts/piper/piper")
    };
    for (const QString &cand : userFallbacks) {
        const QFileInfo fi(cand);
        if (fi.exists() && fi.isFile() && fi.isExecutable()) {
            return fi.absoluteFilePath();
        }
    }
    return {};
}

QString TtsManager::findSherpaTtsExecutable() const {
    const QString runtimeBase = modelsDirectory() + QStringLiteral("/runtime/sherpa-onnx");
    if (QDir(runtimeBase).exists()) {
        QDirIterator it(
            runtimeBase,
            {QStringLiteral("sherpa-onnx-offline-tts")},
            QDir::Files,
            QDirIterator::Subdirectories
        );
        while (it.hasNext()) {
            const QString path = it.next();
            ensureExecutableBit(path);
            if (QFileInfo(path).isExecutable()) {
                return path;
            }
        }
    }
    return findExecutableInStandardPaths(QStringLiteral("sherpa-onnx-offline-tts"));
}

QString TtsManager::piperRuntimeArchiveUrl() const {
    const QString arch = QSysInfo::currentCpuArchitecture().toLower();
    if (arch == QStringLiteral("arm64") || arch.contains(QStringLiteral("aarch64"))) {
        return QStringLiteral("https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_linux_aarch64.tar.gz");
    }
    if (arch == QStringLiteral("x86_64") || arch == QStringLiteral("amd64")) {
        return QStringLiteral("https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_linux_x86_64.tar.gz");
    }
    return {};
}

QString TtsManager::sherpaRuntimeArchiveUrl() const {
    const QString arch = QSysInfo::currentCpuArchitecture().toLower();
    if (arch == QStringLiteral("arm64") || arch.contains(QStringLiteral("aarch64"))) {
        return QStringLiteral("https://huggingface.co/csukuangfj/sherpa-onnx-libs/resolve/main/aarch64/sherpa-onnx-v1.12.1-linux-aarch64-static.tar.bz2");
    }
    if (arch == QStringLiteral("x86_64") || arch == QStringLiteral("amd64")) {
        return QStringLiteral("https://github.com/k2-fsa/sherpa-onnx/releases/download/v1.12.1/sherpa-onnx-v1.12.1-linux-x64-static.tar.bz2");
    }
    return {};
}

QString TtsManager::findLocalKokoroBundleDir() const {
    const QString kokoroRoot = modelsDirectory() + QStringLiteral("/kokoro");
    if (!QDir(kokoroRoot).exists()) return {};

    QDirIterator it(
        kokoroRoot,
        {QStringLiteral("voices.bin")},
        QDir::Files,
        QDirIterator::Subdirectories
    );
    while (it.hasNext()) {
        const QFileInfo voicesFi(it.next());
        const QString dirPath = voicesFi.absolutePath();
        if (QFileInfo::exists(dirPath + QStringLiteral("/model.onnx")) &&
            QFileInfo::exists(dirPath + QStringLiteral("/tokens.txt"))) {
            return dirPath;
        }
    }
    return {};
}

void TtsManager::extractArchiveAndContinue(
    const QString &archivePath,
    const QString &extractDir,
    const QString &taskLabel
) {
    QDir().mkpath(extractDir);
    const QString tarBin = findExecutableInStandardPaths(QStringLiteral("tar"));
    if (tarBin.isEmpty()) {
        QFile::remove(archivePath);
        finishDownloadQueue(false, QStringLiteral("System 'tar' utility is required to extract the offline TTS engine."));
        return;
    }

    m_downloadStatus = QStringLiteral("Extracting offline engine…");
    emit downloadStateChanged();
    if (m_resumePlaybackAfterDownload) {
        setState(QStringLiteral("generating"), 0.92, QStringLiteral("Extracting offline engine…"));
    }

    QStringList args;
    if (archivePath.endsWith(QStringLiteral(".tar.bz2"), Qt::CaseInsensitive)) {
        args << QStringLiteral("-xjf") << archivePath << QStringLiteral("-C") << extractDir;
    } else if (archivePath.endsWith(QStringLiteral(".tar.gz"), Qt::CaseInsensitive)) {
        args << QStringLiteral("-xzf") << archivePath << QStringLiteral("-C") << extractDir;
    } else {
        args << QStringLiteral("-xf") << archivePath << QStringLiteral("-C") << extractDir;
    }

    m_extractProcess = new QProcess(this);
    connect(m_extractProcess, QOverload<int, QProcess::ExitStatus>::of(&QProcess::finished),
            this, [this, archivePath, taskLabel](int exitCode, QProcess::ExitStatus) {
        if (m_extractProcess) {
            m_extractProcess->deleteLater();
            m_extractProcess = nullptr;
        }
        QFile::remove(archivePath);
        if (!m_downloading) return;
        if (exitCode != 0) {
            finishDownloadQueue(false, QStringLiteral("Failed to extract %1.").arg(taskLabel));
            return;
        }
        m_downloadTaskIndex += 1;
        startNextDownloadTask();
    });
    m_extractProcess->start(tarBin, args);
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
            if (fi.size() <= 0) continue;
            if (fallbackFirst.isEmpty()) fallbackFirst = fi.absoluteFilePath();
            if (!cleanHint.isEmpty() && fi.fileName().contains(cleanHint, Qt::CaseInsensitive)) {
                return fi.absoluteFilePath();
            }
        }
    }
    return fallbackFirst;
}

bool TtsManager::launchPiperSynthesis(
    const QString &piperBin,
    const QString &modelPath,
    const QString &chunkText,
    const QString &tmpWav,
    int token
) {
    if (piperBin.isEmpty() || modelPath.isEmpty()) return false;

    m_synthProcess = new QProcess(this);
    const QFileInfo binInfo(piperBin);
    const QString binDir = binInfo.absolutePath();
    m_synthProcess->setWorkingDirectory(binDir);

    QProcessEnvironment env = QProcessEnvironment::systemEnvironment();
    const QString existingLd = env.value(QStringLiteral("LD_LIBRARY_PATH"));
    env.insert(
        QStringLiteral("LD_LIBRARY_PATH"),
        existingLd.isEmpty() ? binDir : (binDir + QLatin1Char(':') + existingLd)
    );
    m_synthProcess->setProcessEnvironment(env);

    const double lengthScale = qBound(0.5, 1.0 / m_activeRate, 1.5);
    QStringList args = {
        QStringLiteral("--model"), modelPath,
        QStringLiteral("--length_scale"), QString::number(lengthScale, 'f', 2),
        QStringLiteral("--output_file"), tmpWav
    };
    const QString cfgPath = modelPath + QStringLiteral(".json");
    if (QFileInfo::exists(cfgPath)) {
        args << QStringLiteral("--config") << cfgPath;
    }
    const QString bundledEspeakData = binDir + QStringLiteral("/espeak-ng-data");
    if (QDir(bundledEspeakData).exists()) {
        args << QStringLiteral("--espeak_data") << bundledEspeakData;
    }

    connect(m_synthProcess, QOverload<int, QProcess::ExitStatus>::of(&QProcess::finished),
            this, [this, token, tmpWav](int exitCode, QProcess::ExitStatus) {
        if (token != m_sessionToken) return;
        QString stderrText;
        if (m_synthProcess) {
            stderrText = QString::fromUtf8(m_synthProcess->readAllStandardError()).trimmed();
            m_synthProcess->deleteLater();
            m_synthProcess = nullptr;
        }
        if (exitCode == 0 && QFileInfo::exists(tmpWav) && QFileInfo(tmpWav).size() > 44) {
            launchAudioPlayback(tmpWav);
        } else {
            m_genProgressTimer.stop();
            setState(
                QStringLiteral("error"),
                0.0,
                QStringLiteral("Piper synthesis failed"),
                stderrText.isEmpty()
                    ? QStringLiteral("Check that your local Piper .onnx and .onnx.json voice files are valid.")
                    : stderrText.left(180)
            );
        }
    });

    m_synthProcess->start(piperBin, args);
    if (!m_synthProcess->waitForStarted(3000)) {
        m_synthProcess->deleteLater();
        m_synthProcess = nullptr;
        return false;
    }
    m_synthProcess->write(chunkText.toUtf8());
    m_synthProcess->write("\n");
    m_synthProcess->closeWriteChannel();
    return true;
}

bool TtsManager::launchKokoroSynthesis(
    const QString &sherpaBin,
    const QString &bundleDir,
    const QString &chunkText,
    const QString &tmpWav,
    int token
) {
    if (sherpaBin.isEmpty() || bundleDir.isEmpty()) return false;

    m_synthProcess = new QProcess(this);
    const QFileInfo binInfo(sherpaBin);
    const QString libDir = QDir(binInfo.absolutePath() + QStringLiteral("/../lib")).canonicalPath();
    if (!libDir.isEmpty()) {
        QProcessEnvironment env = QProcessEnvironment::systemEnvironment();
        const QString existingLd = env.value(QStringLiteral("LD_LIBRARY_PATH"));
        env.insert(
            QStringLiteral("LD_LIBRARY_PATH"),
            existingLd.isEmpty() ? libDir : (libDir + QLatin1Char(':') + existingLd)
        );
        m_synthProcess->setProcessEnvironment(env);
    }

    const double lengthScale = qBound(0.5, 1.0 / m_activeRate, 1.5);
    QStringList args = {
        QStringLiteral("--kokoro-model=%1/model.onnx").arg(bundleDir),
        QStringLiteral("--kokoro-voices=%1/voices.bin").arg(bundleDir),
        QStringLiteral("--kokoro-tokens=%1/tokens.txt").arg(bundleDir),
        QStringLiteral("--sid=%1").arg(resolveKokoroSpeakerId(m_activeVoiceId)),
        QStringLiteral("--kokoro-length-scale=%1").arg(QString::number(lengthScale, 'f', 2)),
        QStringLiteral("--output-filename=%1").arg(tmpWav)
    };
    const QString dataDir = bundleDir + QStringLiteral("/espeak-ng-data");
    if (QDir(dataDir).exists()) {
        args << QStringLiteral("--kokoro-data-dir=%1").arg(dataDir);
    }
    args << chunkText;

    connect(m_synthProcess, QOverload<int, QProcess::ExitStatus>::of(&QProcess::finished),
            this, [this, token, tmpWav](int exitCode, QProcess::ExitStatus) {
        if (token != m_sessionToken) return;
        QString stderrText;
        if (m_synthProcess) {
            stderrText = QString::fromUtf8(m_synthProcess->readAllStandardError()).trimmed();
            m_synthProcess->deleteLater();
            m_synthProcess = nullptr;
        }
        if (exitCode == 0 && QFileInfo::exists(tmpWav) && QFileInfo(tmpWav).size() > 44) {
            launchAudioPlayback(tmpWav);
        } else {
            m_genProgressTimer.stop();
            setState(
                QStringLiteral("error"),
                0.0,
                QStringLiteral("Kokoro synthesis failed"),
                stderrText.isEmpty()
                    ? QStringLiteral("Re-download Kokoro in Settings → TTS to restore its offline engine files.")
                    : stderrText.left(180)
            );
        }
    });

    m_synthProcess->start(sherpaBin, args);
    if (!m_synthProcess->waitForStarted(3000)) {
        m_synthProcess->deleteLater();
        m_synthProcess = nullptr;
        return false;
    }
    return true;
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
    const QString piperBin = findPiperExecutable();
    const QString sherpaBin = findSherpaTtsExecutable();
    const QString piperModelPath = findLocalOnnxModel(QStringLiteral("piper"), m_activeVoiceId);
    const QString kokoroBundleDir = findLocalKokoroBundleDir();
    QString espeakBin = findExecutableInStandardPaths(QStringLiteral("espeak-ng"));
    if (espeakBin.isEmpty()) {
        espeakBin = findExecutableInStandardPaths(QStringLiteral("espeak"));
    }
    const QString fliteBin = findExecutableInStandardPaths(QStringLiteral("flite"));
    const QString spdBin = findExecutableInStandardPaths(QStringLiteral("spd-say"));

    cleanupTempAudio();
    const QString tmpWav = QDir::tempPath() + QStringLiteral("/pustak_tts_%1.wav")
        .arg(QUuid::createUuid().toString(QUuid::Id128).left(10));
    m_currentWavPath = tmpWav;

    // 1) Piper neural offline synthesis when selected
    if (m_activeEngine == QStringLiteral("piper")) {
        if (!piperModelPath.isEmpty() && !piperBin.isEmpty() && !playerBin.isEmpty()) {
            if (launchPiperSynthesis(piperBin, piperModelPath, chunkText, tmpWav, token)) {
                return;
            }
        }
        // Auto-install missing Piper voice model, config, or standalone runtime
        if (!playerBin.isEmpty() && (piperModelPath.isEmpty() || piperBin.isEmpty())) {
            const OfflineModelSpec spec = resolveModelSpec(QStringLiteral("piper"), m_activeVoiceId);
            const QString runtimeUrl = piperRuntimeArchiveUrl();
            if (!spec.downloadUrl.isEmpty() && (!piperBin.isEmpty() || !runtimeUrl.isEmpty())) {
                m_genProgressTimer.stop();
                QList<DownloadTask> tasks;
                const QString targetDir = modelsDirectory() + QStringLiteral("/piper");
                const QString effectiveModelPath = piperModelPath.isEmpty()
                    ? (targetDir + QLatin1Char('/') + spec.fileName)
                    : piperModelPath;
                if (piperModelPath.isEmpty()) {
                    tasks.append({
                        spec.downloadUrl,
                        effectiveModelPath,
                        QString(),
                        QStringLiteral("Installing Piper voice…"),
                        false
                    });
                }
                const QString cfgPath = effectiveModelPath + QStringLiteral(".json");
                if (!QFileInfo::exists(cfgPath) && !spec.configUrl.isEmpty()) {
                    tasks.append({
                        spec.configUrl,
                        cfgPath,
                        QString(),
                        QStringLiteral("Downloading voice config…"),
                        true
                    });
                }
                if (piperBin.isEmpty()) {
                    const QString runtimeDir = modelsDirectory() + QStringLiteral("/runtime/piper");
                    tasks.append({
                        runtimeUrl,
                        runtimeDir + QStringLiteral("/piper-runtime.tar.gz"),
                        runtimeDir,
                        QStringLiteral("Installing offline Piper engine…"),
                        false
                    });
                }
                startDownloadQueue(QStringLiteral("piper"), tasks, true);
                return;
            }
        }
    }

    // 2) Kokoro local offline synthesis via sherpa-onnx-offline-tts when selected
    if (m_activeEngine == QStringLiteral("kokoro")) {
        if (!kokoroBundleDir.isEmpty() && !sherpaBin.isEmpty() && !playerBin.isEmpty()) {
            if (launchKokoroSynthesis(sherpaBin, kokoroBundleDir, chunkText, tmpWav, token)) {
                return;
            }
        }
        // Auto-install missing Kokoro bundle or sherpa-onnx runtime if user selected Kokoro
        if (!playerBin.isEmpty() && (kokoroBundleDir.isEmpty() || sherpaBin.isEmpty())) {
            const QString sherpaUrl = sherpaRuntimeArchiveUrl();
            if (!sherpaUrl.isEmpty()) {
                m_genProgressTimer.stop();
                QList<DownloadTask> tasks;
                if (kokoroBundleDir.isEmpty()) {
                    const QString kokoroDir = modelsDirectory() + QStringLiteral("/kokoro");
                    tasks.append({
                        QStringLiteral("https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-en-v0_19.tar.bz2"),
                        kokoroDir + QStringLiteral("/kokoro-en-v0_19.tar.bz2"),
                        kokoroDir,
                        QStringLiteral("Installing Kokoro voice bundle…"),
                        false
                    });
                }
                if (sherpaBin.isEmpty()) {
                    const QString runtimeDir = modelsDirectory() + QStringLiteral("/runtime/sherpa-onnx");
                    tasks.append({
                        sherpaUrl,
                        runtimeDir + QStringLiteral("/sherpa-onnx-runtime.tar.bz2"),
                        runtimeDir,
                        QStringLiteral("Installing offline Kokoro engine…"),
                        false
                    });
                }
                startDownloadQueue(QStringLiteral("kokoro"), tasks, true);
                return;
            }
        }
    }

    // 3) OS Built-in offline synthesis via espeak-ng / espeak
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

    // 4) Flite offline TTS fallback
    if (!fliteBin.isEmpty() && !playerBin.isEmpty()) {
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
                         QStringLiteral("Local Flite synthesis returned an error."));
            }
        });
        m_synthProcess->start(fliteBin, {QStringLiteral("-t"), chunkText, QStringLiteral("-o"), tmpWav});
        return;
    }

    // 5) Speech Dispatcher fallback on Linux/Droidian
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

    // 6) Final local neural fallback: if OS TTS binaries aren't installed, use any already-downloaded Piper or Kokoro engine!
    if (!playerBin.isEmpty()) {
        if (!piperBin.isEmpty() && !piperModelPath.isEmpty()) {
            if (launchPiperSynthesis(piperBin, piperModelPath, chunkText, tmpWav, token)) {
                return;
            }
        }
        if (!sherpaBin.isEmpty() && !kokoroBundleDir.isEmpty()) {
            if (launchKokoroSynthesis(sherpaBin, kokoroBundleDir, chunkText, tmpWav, token)) {
                return;
            }
        }
        if (piperBin.isEmpty() && !piperModelPath.isEmpty()) {
            const QString runtimeUrl = piperRuntimeArchiveUrl();
            if (!runtimeUrl.isEmpty()) {
                m_genProgressTimer.stop();
                const QString runtimeDir = modelsDirectory() + QStringLiteral("/runtime/piper");
                QList<DownloadTask> tasks;
                tasks.append({
                    runtimeUrl,
                    runtimeDir + QStringLiteral("/piper-runtime.tar.gz"),
                    runtimeDir,
                    QStringLiteral("Installing offline Piper engine…"),
                    false
                });
                startDownloadQueue(QStringLiteral("piper"), tasks, true);
                return;
            }
        }
    }

    m_genProgressTimer.stop();
    setState(
        QStringLiteral("error"),
        0.0,
        QStringLiteral("No offline TTS engine found"),
        QStringLiteral("Open Settings → TTS to download Piper Neural (includes its own offline engine), or install espeak-ng.")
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

    const QString baseName = QFileInfo(playerBin).fileName();
    QStringList args;
    if (baseName == QStringLiteral("ffplay")) {
        args << QStringLiteral("-nodisp") << QStringLiteral("-autoexit") << QStringLiteral("-loglevel") << QStringLiteral("quiet") << wavPath;
    } else if (baseName == QStringLiteral("mpv")) {
        args << QStringLiteral("--no-video") << QStringLiteral("--really-quiet") << wavPath;
    } else if (baseName == QStringLiteral("gst-play-1.0")) {
        args << QStringLiteral("--quiet") << wavPath;
    } else {
        args << wavPath;
    }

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
    m_playProcess->start(playerBin, args);
}
#endif
