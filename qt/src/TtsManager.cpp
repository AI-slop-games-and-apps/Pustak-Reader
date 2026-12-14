#include "TtsManager.h"

#include <QCoreApplication>
#include <QDir>
#include <QFile>
#include <QFileInfo>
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
        emit voicesChanged();
    }
    return ok;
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
