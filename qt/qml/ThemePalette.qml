import QtQuick
import PustakReader

QtObject {
    id: themePal

    property string paperTheme: "alabaster"

    // Unified app-wide tokens bridged directly from the C++ ThemeManager singleton
    readonly property bool darkMode: ThemeManager.effectiveDarkMode
    readonly property string themeMode: ThemeManager.themeMode
    readonly property string accentId: ThemeManager.accentId
    readonly property bool hasSystemAccent: ThemeManager.hasSystemAccent
    readonly property color systemSeedColor: ThemeManager.systemSeedColor

    // Accent-tinted surface & border ramp
    readonly property color surface: ThemeManager.canvasColor
    readonly property color surfaceLow: ThemeManager.surfaceColor
    readonly property color surfaceContainer: ThemeManager.surfaceSubtleColor
    readonly property color surfaceHigh: ThemeManager.surfaceMutedColor
    readonly property color surfaceHighest: ThemeManager.surfaceHighestColor

    // NOTE: Avoid naming properties `onSurface`, `onPrimary`, `onPrimaryContainer`,
    // or `onSecondaryContainer` in QML because their notify signals (`onSurfaceChanged`,
    // etc.) collide with Qt 6's `on<Prop>Changed` signal-handler convention for
    // `surface`, `primary`, `primaryContainer`, and `secondaryContainer`.
    readonly property color textPrimary: ThemeManager.textPrimaryColor
    readonly property color textSecondary: ThemeManager.textSecondaryColor
    readonly property color outline: ThemeManager.borderStrongColor
    readonly property color outlineVariant: ThemeManager.borderColor
    readonly property color textError: ThemeManager.effectiveDarkMode ? "#f87171" : "#dc2626"
    readonly property color textWarning: ThemeManager.effectiveDarkMode ? "#fbbf24" : "#d97706"
    readonly property color swatchBorder: ThemeManager.effectiveDarkMode ? "#55ffffff" : "#33000000"

    // Active accent & tonal container ramp
    readonly property color primary: ThemeManager.accentColor
    readonly property color primaryPressed: ThemeManager.accentPressedColor
    readonly property color primaryTonal: ThemeManager.accentTonalColor
    readonly property color primaryBorder: ThemeManager.accentBorderColor
    readonly property color textOnPrimary: ThemeManager.onAccentColor
    readonly property color primaryContainer: ThemeManager.primaryContainerColor
    readonly property color textOnPrimaryContainer: ThemeManager.onPrimaryContainerColor
    readonly property color secondaryContainer: ThemeManager.secondaryContainerColor
    readonly property color textOnSecondaryContainer: ThemeManager.onSecondaryContainerColor

    // Preserved Reading Paper surfaces
    readonly property color paperBackground: {
        if (paperTheme === "sepia") return "#f5ecd9"
        if (paperTheme === "sage-paper") return "#eef3ee"
        if (paperTheme === "night-slate") return "#191e23"
        if (paperTheme === "oled-black") return "#090a0b"
        return "#fcfaf6"
    }

    readonly property color paperForeground: {
        if (paperTheme === "sepia") return "#33291e"
        if (paperTheme === "sage-paper") return "#1c261f"
        if (paperTheme === "night-slate") return "#dce3ea"
        if (paperTheme === "oled-black") return "#d4d8dc"
        return "#1e1c1a"
    }

    readonly property color paperBorder: {
        if (paperTheme === "sepia") return "#dac9ad"
        if (paperTheme === "sage-paper") return "#cdd9ce"
        if (paperTheme === "night-slate") return "#313a43"
        if (paperTheme === "oled-black") return "#272b30"
        return "#dfd9ce"
    }
}
