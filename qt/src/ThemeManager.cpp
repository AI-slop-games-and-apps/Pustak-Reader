#include "ThemeManager.h"

#include <QDir>
#include <QGuiApplication>
#include <QJSEngine>
#include <QLibraryInfo>
#include <QPalette>
#include <QQmlEngine>
#include <QQuickStyle>
#include <QSettings>
#include <QStyleHints>

#include <algorithm>
#include <cmath>

ThemeManager *ThemeManager::s_instance = nullptr;

namespace {

bool isValidThemeMode(const QString &mode) {
    return mode == QLatin1String("system")
        || mode == QLatin1String("light")
        || mode == QLatin1String("dark");
}

bool isValidBuiltinAccent(const QString &id) {
    return id == QLatin1String("sage")
        || id == QLatin1String("indigo")
        || id == QLatin1String("clay")
        || id == QLatin1String("teal");
}

bool isValidAccentId(const QString &id) {
    return id == QLatin1String("system") || isValidBuiltinAccent(id);
}

QColor canvasBase(bool dark) {
    return dark ? QColor(14, 16, 18) : QColor(249, 249, 249);
}

QColor surfaceBase(bool dark) {
    return dark ? QColor(21, 24, 27) : QColor(243, 244, 243);
}

QColor surfaceSubtleBase(bool dark) {
    return dark ? QColor(27, 31, 35) : QColor(236, 238, 237);
}

QColor surfaceMutedBase(bool dark) {
    return dark ? QColor(35, 40, 45) : QColor(227, 229, 229);
}

QColor surfaceHighestBase(bool dark) {
    return dark ? QColor(45, 51, 57) : QColor(218, 219, 219);
}

QColor borderBase(bool dark) {
    return dark ? QColor(54, 60, 66) : QColor(200, 204, 203);
}

QColor borderStrongBase(bool dark) {
    return dark ? QColor(133, 141, 148) : QColor(116, 120, 119);
}

} // namespace

ThemeManager::ThemeManager(QObject *parent)
    : QObject(parent)
    , m_desktopEnvironment(detectDesktopEnvironment())
    , m_availableStyles(detectAvailableStyles())
{
    loadSettings();
    m_systemDark = systemPrefersDark();
    recomputeRamp();

    if (qGuiApp) {
        qGuiApp->installEventFilter(this);
#if QT_VERSION >= QT_VERSION_CHECK(6, 5, 0)
        if (QStyleHints *hints = qGuiApp->styleHints()) {
            connect(hints, &QStyleHints::colorSchemeChanged, this, [this]() {
                const bool nextDark = systemPrefersDark();
                if (nextDark != m_systemDark) {
                    m_systemDark = nextDark;
                    if (m_themeMode == QLatin1String("system")) {
                        recomputeRamp();
                        emit themeChanged();
                    }
                }
            });
        }
#endif
    }
}

ThemeManager::~ThemeManager() {
    if (s_instance == this) {
        s_instance = nullptr;
    }
}

void ThemeManager::setInstance(ThemeManager *instance) {
    s_instance = instance;
}

ThemeManager *ThemeManager::create(QQmlEngine *qmlEngine, QJSEngine *jsEngine) {
    Q_UNUSED(qmlEngine);
    Q_UNUSED(jsEngine);
    if (!s_instance) {
        s_instance = new ThemeManager();
    }
    QJSEngine::setObjectOwnership(s_instance, QJSEngine::CppOwnership);
    return s_instance;
}

QString ThemeManager::detectDesktopEnvironment() {
#if defined(Q_OS_ANDROID)
    return QStringLiteral("android");
#elif defined(Q_OS_WIN)
    return QStringLiteral("windows");
#elif defined(Q_OS_MACOS)
    return QStringLiteral("macos");
#else
    const QString combined = (
        qEnvironmentVariable("XDG_CURRENT_DESKTOP") + QLatin1Char(':')
        + qEnvironmentVariable("XDG_SESSION_DESKTOP") + QLatin1Char(':')
        + qEnvironmentVariable("DESKTOP_SESSION")
    ).toLower();

    const QStringList tokens = combined.split(QChar(u':'), Qt::SkipEmptyParts);
    for (const QString &token : tokens) {
        if (token.contains(QLatin1String("cutie"))) {
            return QStringLiteral("cutie");
        }
    }
    for (const QString &token : tokens) {
        if (token.contains(QLatin1String("kde")) || token.contains(QLatin1String("plasma"))) {
            return QStringLiteral("kde");
        }
    }
    static const QStringList gtkDesktops = {
        QStringLiteral("gnome"), QStringLiteral("ubuntu"), QStringLiteral("unity"),
        QStringLiteral("budgie"), QStringLiteral("cinnamon"), QStringLiteral("pantheon"),
        QStringLiteral("mate"), QStringLiteral("xfce"), QStringLiteral("lxde"),
        QStringLiteral("lxqt"), QStringLiteral("phosh")
    };
    for (const QString &token : tokens) {
        for (const QString &gtkName : gtkDesktops) {
            if (token.contains(gtkName)) {
                return QStringLiteral("gtk");
            }
        }
    }
    return QStringLiteral("other");
#endif
}

bool ThemeManager::styleAvailable(const QString &styleName) {
    if (styleName == QLatin1String("Material") || styleName == QLatin1String("Basic")) {
        return true;
    }
    if (styleName.isEmpty()) {
        return false;
    }

    QString relativePath = styleName;
    relativePath.replace(QLatin1Char('.'), QLatin1Char('/'));

    QStringList searchRoots;
    searchRoots << QLibraryInfo::path(QLibraryInfo::QmlImportsPath);
    const QString qmlImportEnv = qEnvironmentVariable("QML_IMPORT_PATH");
    if (!qmlImportEnv.isEmpty()) {
        searchRoots << qmlImportEnv.split(QDir::listSeparator(), Qt::SkipEmptyParts);
    }
    const QString qml2ImportEnv = qEnvironmentVariable("QML2_IMPORT_PATH");
    if (!qml2ImportEnv.isEmpty()) {
        searchRoots << qml2ImportEnv.split(QDir::listSeparator(), Qt::SkipEmptyParts);
    }
    searchRoots << QStringLiteral(":/qt-project.org/imports");

    for (const QString &root : searchRoots) {
        if (root.isEmpty()) continue;
        const QDir directDir(root + QLatin1Char('/') + relativePath);
        if (directDir.exists()) {
            return true;
        }
        const QDir controlsDir(root + QStringLiteral("/QtQuick/Controls/") + relativePath);
        if (controlsDir.exists()) {
            return true;
        }
    }
    return false;
}

QStringList ThemeManager::detectAvailableStyles() {
#if defined(Q_OS_ANDROID)
    return { QStringLiteral("Material") };
#else
    static const QStringList candidates = {
        QStringLiteral("Cutie"),
        QStringLiteral("org.kde.desktop"),
        QStringLiteral("Material"),
        QStringLiteral("Fusion"),
        QStringLiteral("Basic"),
        QStringLiteral("Universal"),
        QStringLiteral("Imagine")
    };
    QStringList found;
    for (const QString &style : candidates) {
        if (styleAvailable(style)) {
            found << style;
        }
    }
    return found;
#endif
}

QString ThemeManager::resolveStyle() const {
#if defined(Q_OS_ANDROID)
    return QStringLiteral("Material");
#else
    if (m_forceMaterial) {
        return QStringLiteral("Material");
    }
    if (m_styleOverride != QLatin1String("auto") && styleAvailable(m_styleOverride)) {
        return m_styleOverride;
    }
    const QString envStyle = qEnvironmentVariable("QT_QUICK_CONTROLS_STYLE").trimmed();
    if (!envStyle.isEmpty()) {
        return envStyle;
    }
    if (m_desktopEnvironment == QLatin1String("cutie")) {
        return styleAvailable(QStringLiteral("Cutie"))
            ? QStringLiteral("Cutie")
            : QStringLiteral("Material");
    }
    if (m_desktopEnvironment == QLatin1String("kde")) {
        if (styleAvailable(QStringLiteral("org.kde.desktop"))) {
            return QStringLiteral("org.kde.desktop");
        }
        if (styleAvailable(QStringLiteral("Fusion"))) {
            return QStringLiteral("Fusion");
        }
        return QStringLiteral("Material");
    }
    return QStringLiteral("Material");
#endif
}

void ThemeManager::applyStyle() {
    m_activeStyle = resolveStyle();
    QQuickStyle::setStyle(m_activeStyle);
    QQuickStyle::setFallbackStyle(QStringLiteral("Basic"));
}

bool ThemeManager::restartRequired() const {
    return !m_activeStyle.isEmpty() && resolveStyle() != m_activeStyle;
}

void ThemeManager::setStyleOverride(const QString &overrideStyle) {
    const QString normalized = (overrideStyle == QLatin1String("auto") || m_availableStyles.contains(overrideStyle))
        ? overrideStyle
        : QStringLiteral("auto");
    if (m_styleOverride == normalized) {
        return;
    }
    m_styleOverride = normalized;
    saveSettings();
    emit styleSettingsChanged();
}

void ThemeManager::setForceMaterial(bool force) {
    if (m_forceMaterial == force) {
        return;
    }
    m_forceMaterial = force;
    saveSettings();
    emit styleSettingsChanged();
}

bool ThemeManager::systemPrefersDark() const {
    if (!qGuiApp) {
        return false;
    }
#if QT_VERSION >= QT_VERSION_CHECK(6, 5, 0)
    if (const QStyleHints *hints = qGuiApp->styleHints()) {
        const Qt::ColorScheme scheme = hints->colorScheme();
        if (scheme == Qt::ColorScheme::Dark) {
            return true;
        }
        if (scheme == Qt::ColorScheme::Light) {
            return false;
        }
    }
#endif
    const QColor windowColor = qGuiApp->palette().color(QPalette::Window);
    return windowColor.isValid() && windowColor.lightnessF() < 0.5;
}

bool ThemeManager::effectiveDarkMode() const {
    if (m_themeMode == QLatin1String("dark")) {
        return true;
    }
    if (m_themeMode == QLatin1String("light")) {
        return false;
    }
    return m_systemDark;
}

void ThemeManager::setThemeMode(const QString &mode) {
    if (!isValidThemeMode(mode) || m_themeMode == mode) {
        return;
    }
    m_themeMode = mode;
    recomputeRamp();
    saveSettings();
    emit themeChanged();
}

void ThemeManager::setAccentId(const QString &id) {
    if (!isValidAccentId(id) || m_accentId == id) {
        return;
    }
    m_accentId = id;
    recomputeRamp();
    saveSettings();
    emit themeChanged();
}

void ThemeManager::toggleDarkMode() {
    setThemeMode(effectiveDarkMode() ? QStringLiteral("light") : QStringLiteral("dark"));
}

bool ThemeManager::hasSystemAccent() const {
    return m_systemSeed.isValid();
}

QColor ThemeManager::systemSeedColor() const {
    return m_systemSeed.isValid() ? m_systemSeed : m_ramp.accent;
}

QColor ThemeManager::mixColor(const QColor &base, const QColor &tint, qreal ratio) {
    const qreal t = std::clamp<qreal>(ratio, qreal(0.0), qreal(1.0));
    const int r = qRound(base.red() * (qreal(1.0) - t) + tint.red() * t);
    const int g = qRound(base.green() * (qreal(1.0) - t) + tint.green() * t);
    const int b = qRound(base.blue() * (qreal(1.0) - t) + tint.blue() * t);
    return QColor(std::clamp(r, 0, 255), std::clamp(g, 0, 255), std::clamp(b, 0, 255));
}

double ThemeManager::relativeLuminance(const QColor &color) {
    auto linearize = [](double channel) {
        return channel <= 0.04045 ? (channel / 12.92) : std::pow((channel + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * linearize(static_cast<double>(color.redF()))
         + 0.7152 * linearize(static_cast<double>(color.greenF()))
         + 0.0722 * linearize(static_cast<double>(color.blueF()));
}

double ThemeManager::contrastRatio(const QColor &a, const QColor &b) {
    const double l1 = relativeLuminance(a);
    const double l2 = relativeLuminance(b);
    const double lighter = std::max(l1, l2);
    const double darker = std::min(l1, l2);
    return (lighter + 0.05) / (darker + 0.05);
}

bool ThemeManager::isUsableSystemAccent(const QColor &color) {
    if (!color.isValid() || color.alpha() == 0) {
        return false;
    }
    const int sat = color.hslSaturation();
    const int light = color.lightness();
    return sat >= 20 && light >= 35 && light <= 220;
}

QColor ThemeManager::resolveSystemAccentColor() const {
    if (!qGuiApp) {
        return QColor();
    }
    const QPalette pal = qGuiApp->palette();
#if QT_VERSION >= QT_VERSION_CHECK(6, 6, 0)
    const QColor accent = pal.color(QPalette::Accent);
    if (isUsableSystemAccent(accent)) {
        return accent;
    }
#endif
    const QColor highlight = pal.color(QPalette::Highlight);
    if (isUsableSystemAccent(highlight)) {
        return highlight;
    }
    return QColor();
}

ThemeManager::AccentRamp ThemeManager::builtinRamp(const QString &paletteId, bool dark) {
    // Pustak Reader's preserved built-in palettes (Forest Sage default, Deep Indigo, Terracotta, Ocean Teal)
    if (paletteId == QLatin1String("indigo")) {
        if (dark) {
            return {
                QColor(QStringLiteral("#b2c5ff")),
                QColor(QStringLiteral("#c7d5ff")),
                QColor(59, 79, 146, 61),
                QColor(178, 197, 255, 115),
                QColor(QStringLiteral("#162964")),
                QColor(QStringLiteral("#2b3e7c")),
                QColor(QStringLiteral("#dae1ff")),
                QColor(QStringLiteral("#2c3144")),
                QColor(QStringLiteral("#dee2f4"))
            };
        }
        return {
            QColor(QStringLiteral("#3b4f92")),
            QColor(QStringLiteral("#304078")),
            QColor(QStringLiteral("#f0f2fb")),
            QColor(QStringLiteral("#b2bfe8")),
            QColor(QStringLiteral("#ffffff")),
            QColor(QStringLiteral("#dae1ff")),
            QColor(QStringLiteral("#13235d")),
            QColor(QStringLiteral("#dee2f4")),
            QColor(QStringLiteral("#1e2438"))
        };
    }

    if (paletteId == QLatin1String("clay")) {
        if (dark) {
            return {
                QColor(QStringLiteral("#ffb59c")),
                QColor(QStringLiteral("#ffc8b5")),
                QColor(138, 67, 43, 61),
                QColor(255, 181, 156, 115),
                QColor(QStringLiteral("#521d0b")),
                QColor(QStringLiteral("#6d311c")),
                QColor(QStringLiteral("#ffdbcf")),
                QColor(QStringLiteral("#3f2f29")),
                QColor(QStringLiteral("#f0dfd8"))
            };
        }
        return {
            QColor(QStringLiteral("#8a432b")),
            QColor(QStringLiteral("#733722")),
            QColor(QStringLiteral("#faf1ee")),
            QColor(QStringLiteral("#deb3a4")),
            QColor(QStringLiteral("#ffffff")),
            QColor(QStringLiteral("#ffdbcf")),
            QColor(QStringLiteral("#381003")),
            QColor(QStringLiteral("#f0dfd8")),
            QColor(QStringLiteral("#2c1b15"))
        };
    }

    if (paletteId == QLatin1String("teal")) {
        if (dark) {
            return {
                QColor(QStringLiteral("#8bd3dc")),
                QColor(QStringLiteral("#a6dfe6")),
                QColor(26, 98, 106, 61),
                QColor(139, 211, 220, 115),
                QColor(QStringLiteral("#00363c")),
                QColor(QStringLiteral("#074e56")),
                QColor(QStringLiteral("#bcecf2")),
                QColor(QStringLiteral("#25393b")),
                QColor(QStringLiteral("#d3e6e8"))
            };
        }
        return {
            QColor(QStringLiteral("#1a626a")),
            QColor(QStringLiteral("#134f56")),
            QColor(QStringLiteral("#edf6f7")),
            QColor(QStringLiteral("#9bcad0")),
            QColor(QStringLiteral("#ffffff")),
            QColor(QStringLiteral("#bcecf2")),
            QColor(QStringLiteral("#00353b")),
            QColor(QStringLiteral("#d3e6e8")),
            QColor(QStringLiteral("#132b2e"))
        };
    }

    // Default: Forest Sage ("sage")
    if (dark) {
        return {
            QColor(QStringLiteral("#93d5b2")),
            QColor(QStringLiteral("#ade0c5")),
            QColor(47, 93, 70, 61),
            QColor(147, 213, 178, 115),
            QColor(QStringLiteral("#063823")),
            QColor(QStringLiteral("#194f37")),
            QColor(QStringLiteral("#c8ebd4")),
            QColor(QStringLiteral("#2a3b31")),
            QColor(QStringLiteral("#d8e5db"))
        };
    }
    return {
        QColor(QStringLiteral("#2f5d46")),
        QColor(QStringLiteral("#264d39")),
        QColor(QStringLiteral("#eff5f1")),
        QColor(QStringLiteral("#a8cbb8")),
        QColor(QStringLiteral("#ffffff")),
        QColor(QStringLiteral("#c8ebd4")),
        QColor(QStringLiteral("#0c3523")),
        QColor(QStringLiteral("#d8e5db")),
        QColor(QStringLiteral("#1b2d22"))
    };
}

bool ThemeManager::deriveAccentRamp(const QColor &seed, bool dark, AccentRamp &outRamp) {
    if (!isUsableSystemAccent(seed)) {
        return false;
    }

    const float hueF = std::max(0.0f, seed.hslHueF());
    const float satF = std::clamp(seed.hslSaturationF(), 0.0f, 1.0f);
    double lightPct = static_cast<double>(seed.lightnessF()) * 100.0;
    const double step = dark ? 2.0 : -2.0;

    const QColor cBase = canvasBase(dark);
    const QColor sBase = surfaceBase(dark);
    const QColor subBase = surfaceSubtleBase(dark);
    const qreal cRatio = dark ? qreal(0.04) : qreal(0.035);
    const qreal sRatio = dark ? qreal(0.05) : qreal(0.045);
    const qreal subRatio = dark ? qreal(0.065) : qreal(0.06);

    QColor passed;
    for (int i = 0; i <= 45; ++i) {
        if (lightPct < 10.0 || lightPct > 90.0) {
            break;
        }
        const float candLightF = std::clamp(static_cast<float>(lightPct / 100.0), 0.0f, 1.0f);
        const QColor candidate = (i == 0)
            ? seed
            : QColor::fromHslF(hueF, satF, candLightF);
        const QColor tintedCanvas = mixColor(cBase, candidate, cRatio);
        const QColor tintedSurface = mixColor(sBase, candidate, sRatio);
        const QColor tintedSubtle = mixColor(subBase, candidate, subRatio);

        if (contrastRatio(candidate, tintedCanvas) >= 4.5
            && contrastRatio(candidate, tintedSurface) >= 4.5
            && contrastRatio(candidate, tintedSubtle) >= 4.5) {
            passed = candidate;
            break;
        }
        lightPct += step;
    }

    if (!passed.isValid()) {
        return false;
    }

    const QColor onLight(255, 255, 255);
    const QColor onDark(11, 15, 23);
    const QColor onAccent = (contrastRatio(passed, onLight) >= contrastRatio(passed, onDark))
        ? onLight
        : onDark;

    if (dark) {
        QColor tonal = passed;
        tonal.setAlpha(56); // ~0.22
        QColor border = passed;
        border.setAlpha(115); // ~0.45

        outRamp = {
            passed,
            mixColor(passed, QColor(255, 255, 255), qreal(0.20)),
            tonal,
            border,
            onAccent,
            mixColor(QColor(16, 20, 24), passed, qreal(0.30)),
            QColor::fromHslF(hueF, std::clamp(std::max(satF, 0.36f), 0.0f, 0.82f), 0.90f),
            mixColor(QColor(24, 29, 34), passed, qreal(0.18)),
            mixColor(QColor(230, 234, 232), passed, qreal(0.15))
        };
        return true;
    }

    outRamp = {
        passed,
        mixColor(passed, QColor(0, 0, 0), qreal(0.15)),
        mixColor(QColor(255, 255, 255), passed, qreal(0.07)),
        mixColor(QColor(255, 255, 255), passed, qreal(0.25)),
        onAccent,
        mixColor(QColor(255, 255, 255), passed, qreal(0.20)),
        QColor::fromHslF(hueF, std::clamp(std::max(satF, 0.32f), 0.0f, 0.80f), 0.16f),
        mixColor(QColor(240, 242, 241), passed, qreal(0.14)),
        QColor::fromHslF(hueF, std::clamp(satF * 0.65f, 0.0f, 0.55f), 0.18f)
    };
    return true;
}

void ThemeManager::recomputeRamp() {
    const bool dark = effectiveDarkMode();
    m_systemSeed = resolveSystemAccentColor();
    m_usedSystemAccent = false;

    if (m_accentId == QLatin1String("system") && m_systemSeed.isValid()) {
        AccentRamp derived;
        if (deriveAccentRamp(m_systemSeed, dark, derived)) {
            m_ramp = derived;
            m_usedSystemAccent = true;
            return;
        }
    }

    const QString paletteKey = isValidBuiltinAccent(m_accentId)
        ? m_accentId
        : QStringLiteral("sage");
    m_ramp = builtinRamp(paletteKey, dark);
}

QColor ThemeManager::canvasColor() const {
    const bool dark = effectiveDarkMode();
    return mixColor(canvasBase(dark), m_ramp.accent, dark ? 0.04 : 0.035);
}

QColor ThemeManager::surfaceColor() const {
    const bool dark = effectiveDarkMode();
    return mixColor(surfaceBase(dark), m_ramp.accent, dark ? 0.05 : 0.045);
}

QColor ThemeManager::surfaceSubtleColor() const {
    const bool dark = effectiveDarkMode();
    return mixColor(surfaceSubtleBase(dark), m_ramp.accent, dark ? 0.065 : 0.06);
}

QColor ThemeManager::surfaceMutedColor() const {
    const bool dark = effectiveDarkMode();
    return mixColor(surfaceMutedBase(dark), m_ramp.accent, dark ? 0.08 : 0.075);
}

QColor ThemeManager::surfaceHighestColor() const {
    const bool dark = effectiveDarkMode();
    return mixColor(surfaceHighestBase(dark), m_ramp.accent, dark ? 0.095 : 0.085);
}

QColor ThemeManager::borderColor() const {
    const bool dark = effectiveDarkMode();
    return mixColor(borderBase(dark), m_ramp.accent, dark ? 0.11 : 0.10);
}

QColor ThemeManager::borderStrongColor() const {
    const bool dark = effectiveDarkMode();
    return mixColor(borderStrongBase(dark), m_ramp.accent, 0.10);
}

QColor ThemeManager::textPrimaryColor() const {
    return effectiveDarkMode()
        ? QColor(QStringLiteral("#e6eae8"))
        : QColor(QStringLiteral("#181b1a"));
}

QColor ThemeManager::textSecondaryColor() const {
    return effectiveDarkMode()
        ? QColor(QStringLiteral("#b7c0bc"))
        : QColor(QStringLiteral("#444947"));
}

QColor ThemeManager::textMutedColor() const {
    return effectiveDarkMode()
        ? QColor(QStringLiteral("#858d94"))
        : QColor(QStringLiteral("#747877"));
}

void ThemeManager::loadSettings() {
    QSettings settings;

    const bool hasNewThemeMode = settings.contains(QStringLiteral("appearance/themeMode"));
    if (hasNewThemeMode) {
        const QString savedMode = settings.value(QStringLiteral("appearance/themeMode")).toString();
        const QString savedAccent = settings.value(QStringLiteral("appearance/accentId")).toString();
        m_themeMode = isValidThemeMode(savedMode) ? savedMode : QStringLiteral("system");
        m_accentId = isValidAccentId(savedAccent) ? savedAccent : QStringLiteral("system");
    } else {
        // One-time legacy migration from root QML Settings keys (darkMode, followSystemPalette, accentTheme)
        const bool hasLegacy = settings.contains(QStringLiteral("followSystemPalette"))
            || settings.contains(QStringLiteral("darkMode"))
            || settings.contains(QStringLiteral("accentTheme"));

        if (hasLegacy) {
            const bool legacySys = settings.value(QStringLiteral("followSystemPalette"), false).toBool();
            if (legacySys) {
                m_themeMode = QStringLiteral("system");
                m_accentId = QStringLiteral("system");
            } else {
                const bool legacyDark = settings.value(QStringLiteral("darkMode"), false).toBool();
                const QString legacyAccent = settings.value(QStringLiteral("accentTheme"), QStringLiteral("sage")).toString();
                m_themeMode = legacyDark ? QStringLiteral("dark") : QStringLiteral("light");
                m_accentId = isValidBuiltinAccent(legacyAccent) ? legacyAccent : QStringLiteral("sage");
            }
            settings.remove(QStringLiteral("followSystemPalette"));
            settings.remove(QStringLiteral("darkMode"));
            settings.remove(QStringLiteral("accentTheme"));
            settings.setValue(QStringLiteral("appearance/themeMode"), m_themeMode);
            settings.setValue(QStringLiteral("appearance/accentId"), m_accentId);
        } else {
            // Fresh install defaults: follow OS theme and OS accent automatically
            m_themeMode = QStringLiteral("system");
            m_accentId = QStringLiteral("system");
        }
    }

    const QString savedOverride = settings.value(QStringLiteral("appearance/styleOverride"), QStringLiteral("auto")).toString();
    m_styleOverride = (savedOverride == QLatin1String("auto") || m_availableStyles.contains(savedOverride))
        ? savedOverride
        : QStringLiteral("auto");
    m_forceMaterial = settings.value(QStringLiteral("appearance/forceMaterial"), false).toBool();
}

void ThemeManager::saveSettings() {
    QSettings settings;
    settings.setValue(QStringLiteral("appearance/themeMode"), m_themeMode);
    settings.setValue(QStringLiteral("appearance/accentId"), m_accentId);
    settings.setValue(QStringLiteral("appearance/styleOverride"), m_styleOverride);
    settings.setValue(QStringLiteral("appearance/forceMaterial"), m_forceMaterial);
}

bool ThemeManager::eventFilter(QObject *watched, QEvent *event) {
    if (watched == qGuiApp && event && event->type() == QEvent::ApplicationPaletteChange) {
        const bool nextDark = systemPrefersDark();
        const QColor nextSeed = resolveSystemAccentColor();
        const bool darkChanged = (nextDark != m_systemDark);
        const bool seedChanged = (nextSeed != m_systemSeed);
        m_systemDark = nextDark;

        const bool affectsMode = darkChanged && (m_themeMode == QLatin1String("system"));
        const bool affectsAccent = seedChanged && (m_accentId == QLatin1String("system"));
        if (affectsMode || affectsAccent) {
            recomputeRamp();
            emit themeChanged();
        }
    }
    return QObject::eventFilter(watched, event);
}
