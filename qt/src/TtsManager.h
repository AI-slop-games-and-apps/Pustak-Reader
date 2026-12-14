#pragma once

#include <QObject>
#include <QString>
#include <QStringList>
#include <QTimer>
#include <QUrl>
#include <QVariantList>

#if !defined(Q_OS_ANDROID) && !defined(Q_OS_WASM)
class QProcess;
#endif

class TtsManager : public QObject {
    Q_OBJECT
    Q_PROPERTY(QString phase READ phase NOTIFY stateChanged)
    Q_PROPERTY(bool active READ active NOTIFY stateChanged)
    Q_PROPERTY(double progress READ progress NOTIFY stateChanged)
    Q_PROPERTY(QString statusText READ statusText NOTIFY stateChanged)
    Q_PROPERTY(QString warningMessage READ warningMessage NOTIFY stateChanged)
    Q_PROPERTY(QVariantList systemVoices READ systemVoices NOTIFY voicesChanged)
    Q_PROPERTY(QString modelsDirectory READ modelsDirectory CONSTANT)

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

signals:
    void stateChanged();
    void voicesChanged();
    void pagePlaybackFinished();

private:
    void setState(
        const QString &phase,
        double progress,
        const QString &statusText,
        const QString &warningMessage = QString()
    );
    QStringList splitIntoChunks(const QString &text) const;
    void cleanupTempAudio();

#if defined(Q_OS_ANDROID)
    void pollAndroidBridge();
    QTimer m_androidPollTimer;
    QString m_activePageLabel;
#elif !defined(Q_OS_WASM)
    void startNextLinuxChunk();
    void launchAudioPlayback(const QString &wavPath);
    QString findAudioPlayerExecutable() const;
    QString findLocalOnnxModel(const QString &engineId, const QString &voiceId) const;

    QProcess *m_synthProcess = nullptr;
    QProcess *m_playProcess = nullptr;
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

    QString m_phase = QStringLiteral("idle");
    double m_progress = 0.0;
    QString m_statusText;
    QString m_warningMessage;
    QVariantList m_systemVoices;
};
