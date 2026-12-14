#pragma once

#include <QList>
#include <QObject>
#include <QString>
#include <QStringList>
#include <QTimer>
#include <QUrl>
#include <QVariantList>

#if !defined(Q_OS_ANDROID) && !defined(Q_OS_WASM)
class QProcess;
#endif
class QFile;
class QNetworkAccessManager;
class QNetworkReply;

class TtsManager : public QObject {
    Q_OBJECT
    Q_PROPERTY(QString phase READ phase NOTIFY stateChanged)
    Q_PROPERTY(bool active READ active NOTIFY stateChanged)
    Q_PROPERTY(double progress READ progress NOTIFY stateChanged)
    Q_PROPERTY(QString statusText READ statusText NOTIFY stateChanged)
    Q_PROPERTY(QString warningMessage READ warningMessage NOTIFY stateChanged)
    Q_PROPERTY(QVariantList systemVoices READ systemVoices NOTIFY voicesChanged)
    Q_PROPERTY(QString modelsDirectory READ modelsDirectory CONSTANT)
    Q_PROPERTY(bool downloading READ downloading NOTIFY downloadStateChanged)
    Q_PROPERTY(QString downloadingEngine READ downloadingEngine NOTIFY downloadStateChanged)
    Q_PROPERTY(double downloadProgress READ downloadProgress NOTIFY downloadStateChanged)
    Q_PROPERTY(QString downloadStatus READ downloadStatus NOTIFY downloadStateChanged)
    Q_PROPERTY(QString downloadError READ downloadError NOTIFY downloadStateChanged)
    Q_PROPERTY(int modelsRevision READ modelsRevision NOTIFY modelsChanged)

public:
    explicit TtsManager(QObject *parent = nullptr);
    ~TtsManager() override;

    QString phase() const { return m_phase; }
    bool active() const {
        return m_phase == QStringLiteral("extracting") ||
               m_phase == QStringLiteral("generating") ||
               m_phase == QStringLiteral("playing");
    }
    double progress() const { return m_progress; }
    QString statusText() const { return m_statusText; }
    QString warningMessage() const { return m_warningMessage; }
    QVariantList systemVoices() const { return m_systemVoices; }
    QString modelsDirectory() const;
    bool downloading() const { return m_downloading; }
    QString downloadingEngine() const { return m_downloadingEngine; }
    double downloadProgress() const { return m_downloadProgress; }
    QString downloadStatus() const { return m_downloadStatus; }
    QString downloadError() const { return m_downloadError; }
    int modelsRevision() const { return m_modelsRevision; }

    Q_INVOKABLE void refreshVoices();
    Q_INVOKABLE void speakPageText(
        const QString &text,
        const QString &engineId,
        const QString &voiceId,
        double rate,
        const QString &pageLabel,
        bool isPdf
    );
    Q_INVOKABLE void updateRate(double rate);
    Q_INVOKABLE void stop();
    Q_INVOKABLE QStringList installedModelsForEngine(const QString &engineId) const;
    Q_INVOKABLE bool importModelFile(const QString &engineId, const QUrl &sourceUrl);
    Q_INVOKABLE bool isModelInstalled(const QString &engineId, const QString &voiceId = QString()) const;
    Q_INVOKABLE QString modelSizeLabel(const QString &engineId, const QString &voiceId = QString()) const;
    Q_INVOKABLE QString modelFileName(const QString &engineId, const QString &voiceId = QString()) const;
    Q_INVOKABLE void downloadModel(const QString &engineId, const QString &voiceId = QString());
    Q_INVOKABLE void cancelModelDownload();
    Q_INVOKABLE bool deleteDownloadedModel(const QString &engineId, const QString &voiceId = QString());

signals:
    void stateChanged();
    void voicesChanged();
    void pagePlaybackFinished();
    void downloadStateChanged();
    void modelsChanged();

private:
    struct DownloadTask {
        QString url;
        QString destPath;
        QString extractDir;
        QString label;
        bool optional = false;
    };

    void setState(
        const QString &phase,
        double progress,
        const QString &statusText,
        const QString &warningMessage = QString()
    );
    QStringList splitIntoChunks(const QString &text) const;
    void cleanupTempAudio();
    void cleanupActiveDownload(bool removePartialFile);
    void startDownloadQueue(const QString &engineId, const QList<DownloadTask> &tasks, bool resumePlaybackOnComplete);
    void startNextDownloadTask();
    void finishDownloadQueue(bool success, const QString &errorMessage = QString());

#if defined(Q_OS_ANDROID)
    void pollAndroidBridge();
    QTimer m_androidPollTimer;
    QString m_activePageLabel;
#elif !defined(Q_OS_WASM)
    void startNextLinuxChunk();
    void launchAudioPlayback(const QString &wavPath);
    bool launchPiperSynthesis(const QString &piperBin, const QString &modelPath, const QString &chunkText, const QString &tmpWav, int token);
    bool launchKokoroSynthesis(const QString &sherpaBin, const QString &bundleDir, const QString &chunkText, const QString &tmpWav, int token);
    void extractArchiveAndContinue(const QString &archivePath, const QString &extractDir, const QString &taskLabel);
    QString findExecutableInStandardPaths(const QString &name) const;
    QString findAudioPlayerExecutable() const;
    QString findPiperExecutable() const;
    QString findSherpaTtsExecutable() const;
    QString findLocalOnnxModel(const QString &engineId, const QString &voiceId) const;
    QString findLocalKokoroBundleDir() const;
    QString piperRuntimeArchiveUrl() const;
    QString sherpaRuntimeArchiveUrl() const;

    QProcess *m_synthProcess = nullptr;
    QProcess *m_playProcess = nullptr;
    QProcess *m_extractProcess = nullptr;
    QTimer m_genProgressTimer;
    QStringList m_pendingChunks;
    int m_chunkIndex = 0;
    QString m_activeEngine;
    QString m_activeVoiceId;
    double m_activeRate = 1.0;
    QString m_activePageLabel;
    QString m_currentWavPath;
    int m_sessionToken = 0;
#endif

    QNetworkAccessManager *m_netManager = nullptr;
    QNetworkReply *m_downloadReply = nullptr;
    QFile *m_downloadFile = nullptr;
    QString m_downloadPartPath;
    QList<DownloadTask> m_downloadQueue;
    int m_downloadTaskIndex = 0;
    int m_downloadTotalTasks = 0;
    bool m_resumePlaybackAfterDownload = false;
    bool m_downloading = false;
    QString m_downloadingEngine;
    double m_downloadProgress = 0.0;
    QString m_downloadStatus;
    QString m_downloadError;
    int m_modelsRevision = 0;

    QString m_phase = QStringLiteral("idle");
    double m_progress = 0.0;
    QString m_statusText;
    QString m_warningMessage;
    QVariantList m_systemVoices;
};
