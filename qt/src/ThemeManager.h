#pragma once

#include <QColor>
#include <QEvent>
#include <QObject>
#include <QString>
#include <QStringList>
#include <QtQml/qqmlregistration.h>

class QJSEngine;
class QQmlEngine;

class ThemeManager : public QObject {
    Q_OBJECT
    QML_ELEMENT
    QML_SINGLETON

    Q_PROPERTY(QString themeMode READ themeMode WRITE setThemeMode NOTIFY themeChanged)
    Q_PROPERTY(QString accentId READ accentId WRITE setAccentId NOTIFY themeChanged)
    Q_PROPERTY(bool effectiveDarkMode READ effectiveDarkMode NOTIFY themeChanged)
    Q_PROPERTY(bool hasSystemAccent READ hasSystemAccent NOTIFY themeChanged)
    Q_PROPERTY(QColor systemSeedColor READ systemSeedColor NOTIFY themeChanged)

    Q_PROPERTY(QColor accentColor READ accentColor NOTIFY themeChanged)
    Q_PROPERTY(QColor accentPressedColor READ accentPressedColor NOTIFY themeChanged)
    Q_PROPERTY(QColor accentTonalColor READ accentTonalColor NOTIFY themeChanged)
    Q_PROPERTY(QColor accentBorderColor READ accentBorderColor NOTIFY themeChanged)
    Q_PROPERTY(QColor onAccentColor READ onAccentColor NOTIFY themeChanged)

    Q_PROPERTY(QColor primaryContainerColor READ primaryContainerColor NOTIFY themeChanged)
    Q_PROPERTY(QColor onPrimaryContainerColor READ onPrimaryContainerColor NOTIFY themeChanged)
    Q_PROPERTY(QColor secondaryContainerColor READ secondaryContainerColor NOTIFY themeChanged)
    Q_PROPERTY(QColor onSecondaryContainerColor READ onSecondaryContainerColor NOTIFY themeChanged)

    Q_PROPERTY(QColor canvasColor READ canvasColor NOTIFY themeChanged)
    Q_PROPERTY(QColor surfaceColor READ surfaceColor NOTIFY themeChanged)
    Q_PROPERTY(QColor surfaceSubtleColor READ surfaceSubtleColor NOTIFY themeChanged)
    Q_PROPERTY(QColor surfaceMutedColor READ surfaceMutedColor NOTIFY themeChanged)
    Q_PROPERTY(QColor surfaceHighestColor READ surfaceHighestColor NOTIFY themeChanged)

    Q_PROPERTY(QColor borderColor READ borderColor NOTIFY themeChanged)
    Q_PROPERTY(QColor borderStrongColor READ borderStrongColor NOTIFY themeChanged)

    Q_PROPERTY(QColor textPrimaryColor READ textPrimaryColor NOTIFY themeChanged)
    Q_PROPERTY(QColor textSecondaryColor READ textSecondaryColor NOTIFY themeChanged)
    Q_PROPERTY(QColor textMutedColor READ textMutedColor NOTIFY themeChanged)

    Q_PROPERTY(QString desktopEnvironment READ desktopEnvironment CONSTANT)
    Q_PROPERTY(QString activeStyle READ activeStyle CONSTANT)
    Q_PROPERTY(QString styleOverride READ styleOverride WRITE setStyleOverride NOTIFY styleSettingsChanged)
    Q_PROPERTY(bool forceMaterial READ forceMaterial WRITE setForceMaterial NOTIFY styleSettingsChanged)
    Q_PROPERTY(QStringList availableStyles READ availableStyles CONSTANT)
    Q_PROPERTY(bool restartRequired READ restartRequired NOTIFY styleSettingsChanged)

public:
    explicit ThemeManager(QObject *parent = nullptr);
    ~ThemeManager() override;

    static void setInstance(ThemeManager *instance);
    static ThemeManager *create(QQmlEngine *qmlEngine, QJSEngine *jsEngine);

    void applyStyle();

    QString themeMode() const { return m_themeMode; }
    void setThemeMode(const QString &mode);

    QString accentId() const { return m_accentId; }
    void setAccentId(const QString &id);

    bool effectiveDarkMode() const;
    bool hasSystemAccent() const;
    QColor systemSeedColor() const;

    Q_INVOKABLE void toggleDarkMode();

    QColor accentColor() const { return m_ramp.accent; }
    QColor accentPressedColor() const { return m_ramp.accentPressed; }
    QColor accentTonalColor() const { return m_ramp.accentTonal; }
    QColor accentBorderColor() const { return m_ramp.accentBorder; }
    QColor onAccentColor() const { return m_ramp.onAccent; }

    QColor primaryContainerColor() const { return m_ramp.primaryContainer; }
    QColor onPrimaryContainerColor() const { return m_ramp.onPrimaryContainer; }
    QColor secondaryContainerColor() const { return m_ramp.secondaryContainer; }
    QColor onSecondaryContainerColor() const { return m_ramp.onSecondaryContainer; }

    QColor canvasColor() const;
    QColor surfaceColor() const;
    QColor surfaceSubtleColor() const;
    QColor surfaceMutedColor() const;
    QColor surfaceHighestColor() const;

    QColor borderColor() const;
    QColor borderStrongColor() const;

    QColor textPrimaryColor() const;
    QColor textSecondaryColor() const;
    QColor textMutedColor() const;

    QString desktopEnvironment() const { return m_desktopEnvironment; }
    QString activeStyle() const { return m_activeStyle; }
    QString styleOverride() const { return m_styleOverride; }
    void setStyleOverride(const QString &overrideStyle);

    bool forceMaterial() const { return m_forceMaterial; }
    void setForceMaterial(bool force);

    QStringList availableStyles() const { return m_availableStyles; }
    bool restartRequired() const;

signals:
    void themeChanged();
    void styleSettingsChanged();

protected:
    bool eventFilter(QObject *watched, QEvent *event) override;

private:
    struct AccentRamp {
        QColor accent;
        QColor accentPressed;
        QColor accentTonal;
        QColor accentBorder;
        QColor onAccent;
        QColor primaryContainer;
        QColor onPrimaryContainer;
        QColor secondaryContainer;
        QColor onSecondaryContainer;
    };

    static QString detectDesktopEnvironment();
    static QStringList detectAvailableStyles();
    static bool styleAvailable(const QString &styleName);
    static QColor mixColor(const QColor &base, const QColor &tint, qreal ratio);
    static double relativeLuminance(const QColor &color);
    static double contrastRatio(const QColor &a, const QColor &b);
    static bool isUsableSystemAccent(const QColor &color);
    static AccentRamp builtinRamp(const QString &paletteId, bool dark);
    static bool deriveAccentRamp(const QColor &seed, bool dark, AccentRamp &outRamp);

    QString resolveStyle() const;
    QColor resolveSystemAccentColor() const;
    bool systemPrefersDark() const;
    void loadSettings();
    void saveSettings();
    void recomputeRamp();

    static ThemeManager *s_instance;

    QString m_desktopEnvironment;
    QStringList m_availableStyles;
    QString m_activeStyle;
    QString m_styleOverride = QStringLiteral("auto");
    bool m_forceMaterial = false;

    QString m_themeMode = QStringLiteral("system");
    QString m_accentId = QStringLiteral("system");
    bool m_systemDark = false;
    QColor m_systemSeed;
    bool m_usedSystemAccent = false;
    AccentRamp m_ramp;
};
