import QtQuick

QtObject {
    id: themePal

    property bool darkMode: false
    property string accentTheme: "sage"
    property bool followSystemPalette: false
    property string paperTheme: "alabaster"

    property SystemPalette sysPal: SystemPalette {
        colorGroup: SystemPalette.Active
    }

    function clamp(v, lo, hi) {
        return Math.max(lo, Math.min(hi, v))
    }

    readonly property color systemSeedColor: {
        var c = sysPal.accent
        if (!c || c.a === undefined || c.a <= 0) {
            c = sysPal.highlight
        }
        return c
    }

    readonly property bool hasSystemAccent: {
        var c = systemSeedColor
        return !!c && c.a !== undefined && c.a > 0
    }

    readonly property real sysHue: {
        var h = systemSeedColor.hslHue
        return (h >= 0 && h <= 1) ? h : 0.42
    }

    readonly property real sysSat: {
        var s = systemSeedColor.hslSaturation
        return (s >= 0 && s <= 1) ? s : 0.35
    }

    readonly property bool sysAchromatic: sysSat < 0.08
    readonly property real sysSurfSat: sysAchromatic ? 0.03 : clamp(sysSat * 0.22, 0.08, 0.16)
    readonly property real sysPriSat: sysAchromatic ? 0.08 : clamp(sysSat, 0.34, 0.62)
    readonly property real sysSecSat: sysAchromatic ? 0.06 : clamp(sysSat * 0.45, 0.18, 0.36)

    readonly property bool useSys: followSystemPalette && hasSystemAccent

    readonly property color surface: {
        if (useSys) return Qt.hsla(sysHue, sysSurfSat, darkMode ? 0.075 : 0.975, 1.0)
        if (darkMode) {
            if (accentTheme === "indigo") return "#111319"
            if (accentTheme === "clay") return "#171311"
            if (accentTheme === "teal") return "#101516"
            return "#111512"
        }
        if (accentTheme === "indigo") return "#f7f7fb"
        if (accentTheme === "clay") return "#faf7f5"
        if (accentTheme === "teal") return "#f5f9f9"
        return "#f7f8f5"
    }

    readonly property color surfaceLow: {
        if (useSys) return Qt.hsla(sysHue, sysSurfSat, darkMode ? 0.105 : 0.95, 1.0)
        if (darkMode) {
            if (accentTheme === "indigo") return "#181a22"
            if (accentTheme === "clay") return "#201a17"
            if (accentTheme === "teal") return "#171d1e"
            return "#181d19"
        }
        if (accentTheme === "indigo") return "#f0f1f8"
        if (accentTheme === "clay") return "#f4efec"
        if (accentTheme === "teal") return "#edf4f4"
        return "#f1f3ee"
    }

    readonly property color surfaceContainer: {
        if (useSys) return Qt.hsla(sysHue, sysSurfSat, darkMode ? 0.13 : 0.925, 1.0)
        if (darkMode) {
            if (accentTheme === "indigo") return "#1e212b"
            if (accentTheme === "clay") return "#26201d"
            if (accentTheme === "teal") return "#1c2425"
            return "#1d231e"
        }
        if (accentTheme === "indigo") return "#e9ebf5"
        if (accentTheme === "clay") return "#eee7e3"
        if (accentTheme === "teal") return "#e6efef"
        return "#ebeee7"
    }

    readonly property color surfaceHigh: {
        if (useSys) return Qt.hsla(sysHue, sysSurfSat, darkMode ? 0.165 : 0.895, 1.0)
        if (darkMode) {
            if (accentTheme === "indigo") return "#272b38"
            if (accentTheme === "clay") return "#312925"
            if (accentTheme === "teal") return "#252f31"
            return "#262d28"
        }
        if (accentTheme === "indigo") return "#e1e3f0"
        if (accentTheme === "clay") return "#e7ded9"
        if (accentTheme === "teal") return "#dde8e8"
        return "#e3e7de"
    }

    readonly property color surfaceHighest: {
        if (useSys) return Qt.hsla(sysHue, sysSurfSat, darkMode ? 0.205 : 0.86, 1.0)
        if (darkMode) {
            if (accentTheme === "indigo") return "#313646"
            if (accentTheme === "clay") return "#3c332e"
            if (accentTheme === "teal") return "#2f3a3c"
            return "#303832"
        }
        if (accentTheme === "indigo") return "#d8dbe9"
        if (accentTheme === "clay") return "#dfd5cf"
        if (accentTheme === "teal") return "#d4e1e1"
        return "#dce1d6"
    }

    readonly property color onSurface: darkMode ? "#e4e8e2" : "#191d18"
    readonly property color onSurfaceVariant: darkMode ? "#b8c0b6" : "#444940"
    readonly property color outline: darkMode ? "#899187" : "#747a70"
    readonly property color outlineVariant: darkMode ? "#3b423c" : "#c4c9be"

    readonly property color primary: {
        if (useSys) {
            return darkMode
                ? Qt.hsla(sysHue, sysAchromatic ? 0.10 : clamp(sysSat, 0.42, 0.74), 0.76, 1.0)
                : Qt.hsla(sysHue, sysPriSat, 0.36, 1.0)
        }
        if (darkMode) {
            if (accentTheme === "indigo") return "#b2c5ff"
            if (accentTheme === "clay") return "#ffb59c"
            if (accentTheme === "teal") return "#8bd3dc"
            return "#93d5b2"
        }
        if (accentTheme === "indigo") return "#3b4f92"
        if (accentTheme === "clay") return "#8a432b"
        if (accentTheme === "teal") return "#1a626a"
        return "#2f5d46"
    }

    readonly property color onPrimary: {
        if (useSys) {
            return darkMode ? Qt.hsla(sysHue, sysPriSat, 0.15, 1.0) : "#ffffff"
        }
        if (darkMode) {
            if (accentTheme === "indigo") return "#162964"
            if (accentTheme === "clay") return "#521d0b"
            if (accentTheme === "teal") return "#00363c"
            return "#063823"
        }
        return "#ffffff"
    }

    readonly property color primaryContainer: {
        if (useSys) {
            return darkMode
                ? Qt.hsla(sysHue, sysPriSat, 0.26, 1.0)
                : Qt.hsla(sysHue, sysAchromatic ? 0.10 : clamp(sysSat, 0.36, 0.66), 0.88, 1.0)
        }
        if (darkMode) {
            if (accentTheme === "indigo") return "#2b3e7c"
            if (accentTheme === "clay") return "#6d311c"
            if (accentTheme === "teal") return "#074e56"
            return "#194f37"
        }
        if (accentTheme === "indigo") return "#dae1ff"
        if (accentTheme === "clay") return "#ffdbcf"
        if (accentTheme === "teal") return "#bcecf2"
        return "#c8ebd4"
    }

    readonly property color onPrimaryContainer: {
        if (useSys) {
            return darkMode
                ? Qt.hsla(sysHue, sysAchromatic ? 0.12 : clamp(sysSat, 0.44, 0.76), 0.90, 1.0)
                : Qt.hsla(sysHue, sysPriSat, 0.16, 1.0)
        }
        if (darkMode) {
            if (accentTheme === "indigo") return "#dae1ff"
            if (accentTheme === "clay") return "#ffdbcf"
            if (accentTheme === "teal") return "#bcecf2"
            return "#c8ebd4"
        }
        if (accentTheme === "indigo") return "#13235d"
        if (accentTheme === "clay") return "#381003"
        if (accentTheme === "teal") return "#00353b"
        return "#0c3523"
    }

    readonly property color secondaryContainer: {
        if (useSys) {
            return Qt.hsla(sysHue, sysSecSat, darkMode ? 0.22 : 0.89, 1.0)
        }
        if (darkMode) {
            if (accentTheme === "indigo") return "#2c3144"
            if (accentTheme === "clay") return "#3f2f29"
            if (accentTheme === "teal") return "#25393b"
            return "#2a3b31"
        }
        if (accentTheme === "indigo") return "#dee2f4"
        if (accentTheme === "clay") return "#f0dfd8"
        if (accentTheme === "teal") return "#d3e6e8"
        return "#d8e5db"
    }

    readonly property color onSecondaryContainer: {
        if (useSys) {
            return Qt.hsla(sysHue, sysSecSat, darkMode ? 0.90 : 0.18, 1.0)
        }
        if (darkMode) {
            if (accentTheme === "indigo") return "#dee2f4"
            if (accentTheme === "clay") return "#f0dfd8"
            if (accentTheme === "teal") return "#d3e6e8"
            return "#d8e5db"
        }
        if (accentTheme === "indigo") return "#1e2438"
        if (accentTheme === "clay") return "#2c1b15"
        if (accentTheme === "teal") return "#132b2e"
        return "#1b2d22"
    }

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
