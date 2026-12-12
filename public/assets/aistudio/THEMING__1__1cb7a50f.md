# FitLink Theming Architecture

FitLink uses a unified semantic theming system across both its **native Qt 6 / QML application** (Debian, Droidian, Android) and its **React / Tailwind CSS web application**. Both platforms share the same accent palettes, light/dark surface ramps, subtle accent-tinted containers, and OS theme/accent tracking.

**Two independent settings control appearance:**

- **Theme mode** (`themeMode`): `system`, `light`, or `dark`. Decides light vs. dark only.
- **Accent** (`accentId`): `system`, `cobalt`, `teal`, `sage`, or `indigo`. Decides the accent color only.

Changing one never changes the other. For example, picking Deep Teal keeps following the OS light/dark scheme, and switching to dark mode keeps the chosen accent.

---

## 1. Color System & Subtle Accent Tinting

### Built-in Accent Palettes

Every palette has a **light-mode** accent and a lighter **dark-mode** accent. A single accent cannot be readable on both light and dark surfaces: the light-mode accents measure only about 2.2:1 to 3.7:1 against dark surfaces, which is too low for text. The dark-mode accents below measure at least 5:1 on the Canvas, Surface and Surface Subtle tokens.

**Light mode**

| ID | Label | Accent | Pressed / Hover | Tonal | Border |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `cobalt` *(default)* | Cobalt Blue | `#2563EB` | `#1D4ED8` | `#EFF6FF` | `#BFDBFE` |
| `teal` | Deep Teal | `#0F766E` | `#115E59` | `#CCFBF1` | `#99F6E4` |
| `sage` | Pine Sage | `#147A39` | `#166534` | `#DCFCE7` | `#BBF7D0` |
| `indigo` | Slate Indigo | `#4F46E5` | `#4338CA` | `#EEF2FF` | `#C7D2FE` |

**Dark mode**

| ID | Accent | Hover | Tonal | Border |
| :--- | :--- | :--- | :--- | :--- |
| `cobalt` | `#60A5FA` | `#93C5FD` | `rgba(37, 99, 235, 0.22)` | `rgba(96, 165, 250, 0.45)` |
| `teal` | `#2DD4BF` | `#5EEAD4` | `rgba(20, 184, 166, 0.22)` | `rgba(45, 212, 191, 0.45)` |
| `sage` | `#4ADE80` | `#86EFAC` | `rgba(34, 197, 94, 0.22)` | `rgba(74, 222, 128, 0.45)` |
| `indigo` | `#818CF8` | `#A5B4FC` | `rgba(99, 102, 241, 0.22)` | `rgba(129, 140, 248, 0.45)` |

*(Pine Sage's light accent is `#147A39`, slightly darker than the Tailwind `green-700` value `#15803D`, so it reaches 4.5:1 on the tinted light surfaces. In Qt C++, dark tonal alpha is `56/255` ≈ `0.22`, and dark accent border alpha is `115/255` ≈ `0.45`.)*

### On-Accent Content

Text and icons drawn **on top of an accent fill** (buttons, selected chips, switches) use the `On Accent` token, never a hard-coded white:

| Token | Light | Dark |
| :--- | :--- | :--- |
| **On Accent** | `#FFFFFF` | `#0B0F17` |

Against the built-in accents this gives 5.2:1 to 6.3:1 in light mode and 6.4:1 to 11.0:1 in dark mode. Switch thumbs are the only exception and stay pure white in both modes.

### Accent-Tinted Surfaces & Borders

Rather than using flat neutral grays, every container surface, canvas background, and hairline border is subtly blended with the **active accent of the current mode** (the light accent in light mode, the dark accent in dark mode), using `mixColor()` in Qt C++ and `color-mix(in srgb, ...)` in Web CSS:

| Semantic Token | Light Base | Light Accent Tint | Dark Base | Dark Accent Tint |
| :--- | :--- | :--- | :--- | :--- |
| **Canvas** | `#F6F7F9` | 4.0% | `#0B0F17` | 4.0% |
| **Surface** (cards, dialogs, nav rail) | `#FFFFFF` | 2.5% | `#121722` | 4.5% |
| **Surface Subtle** (nested panels, rows) | `#F8F9FA` | 4.5% | `#181F2C` | 6.0% |
| **Surface Muted** (hover / pressed fills) | `#F1F3F5` | 6.0% | `#202938` | 7.5% |
| **Border** (hairlines, dividers) | `#E4E7EC` | 8.0% | `#252E3F` | 10.0% |
| **Border Strong** (inputs, outlines) | `#CFD5DE` | 8.0% | `#344055` | 10.0% |

### Contrast Rules

- **Accent-colored text and icons** (links, selected labels, accent icons) may only sit on **Canvas, Surface, or Surface Subtle**, where the accent meets 4.5:1.
- **Surface Muted** is for hover and pressed fills. Do not put accent-colored text on it (the light accents measure about 4.2:1 to 5.2:1 there).
- Text on an accent fill uses `On Accent`.
- Any new palette, and any system accent, must meet 4.5:1 for its accent against Canvas, Surface and Surface Subtle in the mode where it is used (see Section 2, *System Accent Ramp*).

### Typography Tokens

| Semantic Token | Light | Dark |
| :--- | :--- | :--- |
| **Text Primary** | `#0F172A` | `#F1F5F9` |
| **Text Secondary** | `#475569` | `#CBD5E1` |
| **Text Muted** | `#64748B` | `#94A3B8` |

---

## 2. Native Qt 6 / QML Theming (`ThemeManager`)

All native appearance logic is encapsulated in `fitlink::ThemeManager` (`qt-qml-app/src/logic/ThemeManager.h`, `qt-qml-app/src/logic/ThemeManager.cpp`).

### Registration as a QML Singleton

`ThemeManager` is a QML singleton registered through the QML module (not through `setContextProperty`), so `qmllint` and the QML compiler can check every `ThemeManager.xxx` access:

```cpp
// ThemeManager.h
#include <QtQml/qqmlregistration.h>

namespace fitlink {
class ThemeManager : public QObject {
    Q_OBJECT
    QML_ELEMENT
    QML_SINGLETON
    // Q_PROPERTY declarations ...
public:
    static void setInstance(ThemeManager *instance);
    static ThemeManager *create(QQmlEngine *, QJSEngine *); // returns the instance from main.cpp
};
}
```

`create()` returns the instance that `main.cpp` already built (and sets `QJSEngine::setObjectOwnership(instance, QJSEngine::CppOwnership)`), because the Qt Quick Controls style must be applied *before* the engine loads any QML. The header and source files must be listed in the `qt_add_qml_module(... SOURCES ...)` call in `qt-qml-app/CMakeLists.txt`, and `src/logic` must be in `target_include_directories`.

QML files use it by importing the app's module and referencing the type name:

```qml
import FitLink            // the QML module URI declared in qt_add_qml_module

Rectangle { color: ThemeManager.surfaceColor }
```

### Startup Lifecycle

In `qt-qml-app/src/main.cpp`, `ThemeManager` is created **after** `QGuiApplication` is constructed and **before** the `QQmlApplicationEngine` loads any QML:

1. `ThemeManager` detects the host desktop environment (`detectDesktopEnvironment()`) and loads saved settings from `QSettings` (migrating legacy keys if needed, see *QML Usage & Persistence*).
2. `themeManager.applyStyle()` resolves and applies the Qt Quick Controls style via `QQuickStyle::setStyle()` and sets the fallback style to `Basic` via `QQuickStyle::setFallbackStyle("Basic")` so partial styles (such as Cutie) fall back cleanly for unstyled controls.
3. `ThemeManager::setInstance(&themeManager)` hands the instance to the QML singleton factory, and the UI is loaded with `engine.loadFromModule("FitLink", "Main")`.

### Desktop Environment Detection

`ThemeManager::detectDesktopEnvironment()` returns one of:

- Platform-specific: `"android"`, `"windows"`, `"macos"`
- Linux (`XDG_CURRENT_DESKTOP`, `XDG_SESSION_DESKTOP`, `DESKTOP_SESSION` tokens):
  - `"cutie"`: Cutie Shell (Droidian)
  - `"kde"`: KDE / Plasma
  - `"gtk"`: GNOME, Ubuntu, Unity, Budgie, Cinnamon, Pantheon, MATE, XFCE, LXDE, LXQt, Phosh
  - `"other"`: Any unrecognized environment

### Qt Quick Controls Style Resolution

Style selection runs once at startup in `ThemeManager::resolveStyle()`:

- **Android:** Always returns `"Material"` (skips desktop detection, overrides, and filesystem lookups).
- **Desktop / Linux:** Evaluated in strict priority order:
  1. **Force Material toggle** (`forceMaterial == true`) → `"Material"`.
  2. **Explicit Settings override** (`styleOverride != "auto"` and style is installed) → `styleOverride`.
  3. **Environment variable** (`QT_QUICK_CONTROLS_STYLE` if non-empty) → value from env.
  4. **Desktop environment auto-detection:**
     - `cutie` → `"Cutie"` if installed, otherwise `"Material"`
     - `kde` → `"org.kde.desktop"` (Breeze) if installed, else `"Fusion"` if installed, else `"Material"`
     - `gtk` / `other` → `"Material"`

Style availability (`styleAvailable()`) checks `QLibraryInfo::QmlImportsPath`, `QML_IMPORT_PATH`, `QML2_IMPORT_PATH`, and static Qt resource paths (`:/qt-project.org/imports`) for selectable styles (`Cutie`, `org.kde.desktop`, `Material`, `Fusion`, `Basic`, `Universal`, `Imagine`). `Material` and `Basic` are always considered available.

Because Qt Quick Controls styles cannot be hot-swapped after QML loads, `restartRequired` becomes `true` whenever `resolveStyle() != activeStyle`, prompting the user in Settings to restart FitLink.

### Theme Mode & Accent Resolution

**Defaults (when no saved preference exists):**

- `themeMode` is `system` on every platform.
- `accentId` is `system` on `cutie`, `kde`, and `gtk` desktops, and `cobalt` elsewhere.

**Dark mode (`effectiveDarkMode()`), depends only on `themeMode`:**

- `light` → `false`; `dark` → `true`.
- `system` → checks `QGuiApplication::styleHints()->colorScheme()` (`Qt::ColorScheme::Dark` / `Light`), falling back to `QPalette::Window` lightness `< 0.5`.

**Accent colors, depend only on `accentId` and `effectiveDarkMode()`:**

- `cobalt`, `teal`, `sage`, `indigo` → the light or dark entry from the palette tables in Section 1.
- `system` → the *System Accent Ramp* below.

**System accent source (`resolveSystemAccentColor()`):** Reads `QPalette::Accent` on Qt ≥ 6.6 (falling back to `QPalette::Highlight` on Qt 6.5 or when `Accent` is invalid/desaturated). Accepts colors with saturation `≥ 20` and lightness between `35` and `220` (QColor's 0–255 scale); otherwise falls back to Cobalt Blue.

**Live reactivity:** `ThemeManager` installs an event filter on `qGuiApp` for `QEvent::ApplicationPaletteChange` and connects to `QStyleHints::colorSchemeChanged`. It emits `themeChanged()` when OS appearance changes **and** `themeMode == system` (scheme change) or `accentId == system` (accent change). Explicit choices are never overridden by OS changes.

### System Accent Ramp (derived colors)

The built-in palettes have hand-picked values. A system accent can be any color, so its ramp is **derived** with the same algorithm on Qt and Web. Let `B` be the valid base color from the OS:

1. **Adjust for contrast.** Keep hue and saturation (HSL) and change only lightness in 2-point steps: *darker* in light mode, *lighter* in dark mode. Stop at the first color `A` whose contrast ratio is **≥ 4.5:1 against Canvas, Surface and Surface Subtle**, each tinted with that candidate color per Section 1. If lightness leaves the 10%–90% range before that happens, discard the system accent and use the Cobalt palette instead.
2. **Hover / pressed.** Light mode: `A` mixed 15% with black. Dark mode: `A` mixed 20% with white.
3. **Tonal.** Light mode: `A` at 7% over white (opaque). Dark mode: `A` at alpha `0.22`.
4. **Border.** Light mode: `A` at 25% over white (opaque). Dark mode: `A` at alpha `0.45`.
5. **On Accent.** Whichever of `#FFFFFF` and `#0B0F17` has the higher contrast with `A`. After step 1 this is at least about 4.5:1 in both modes.

The ramp is recomputed whenever the system accent or the effective dark mode changes. Very light OS accents (for example yellow) are noticeably darkened in light mode; this is intended. Approximate reference results, useful as test vectors (small differences from Qt's integer HSL are expected):

| System accent | Light-mode result | Dark-mode result |
| :--- | :--- | :--- |
| `#2563EB` | `#2563EB` | `#5D8BF0` |
| `#FBC02D` | `#8C6503` | `#FBC02D` |
| `#E91E63` | `#D41556` | `#EE568A` |
| `#4CAF50` | `#337636` | `#4CAF50` |

### QML Context API (`ThemeManager` singleton)

| Property / Method | Type | Signal | Description |
| :--- | :--- | :--- | :--- |
| `themeMode` | `QString` (R/W) | `themeChanged` | `"system"`, `"light"`, or `"dark"`. Does not affect the accent. |
| `accentId` | `QString` (R/W) | `themeChanged` | `"system"`, `"cobalt"`, `"teal"`, `"sage"`, or `"indigo"`. Does not affect light/dark. |
| `effectiveDarkMode` | `bool` (R) | `themeChanged` | Active resolved dark mode |
| `toggleDarkMode()` | `Q_INVOKABLE` | `themeChanged` | Sets `themeMode` to the opposite of `effectiveDarkMode` (`"light"` or `"dark"`); leaves `accentId` unchanged |
| `accentColor`, `accentPressedColor`, `accentTonalColor`, `accentBorderColor` | `QColor` (R) | `themeChanged` | Active accent ramp for the current mode |
| `onAccentColor` | `QColor` (R) | `themeChanged` | Text/icon color for content drawn on accent fills |
| `canvasColor`, `surfaceColor`, `surfaceSubtleColor`, `surfaceMutedColor` | `QColor` (R) | `themeChanged` | Accent-tinted surface ramp |
| `borderColor`, `borderStrongColor` | `QColor` (R) | `themeChanged` | Accent-tinted border ramp |
| `textPrimaryColor`, `textSecondaryColor`, `textMutedColor` | `QColor` (R) | `themeChanged` | Foreground typography ramp |
| `desktopEnvironment` | `QString` (R) | `CONSTANT` | Detected DE identifier |
| `activeStyle` | `QString` (R) | `CONSTANT` | Qt Quick Controls style active for this session |
| `styleOverride` | `QString` (R/W) | `styleSettingsChanged` | `"auto"` or one of `availableStyles` |
| `forceMaterial` | `bool` (R/W) | `styleSettingsChanged` | Always force `"Material"` style |
| `availableStyles` | `QStringList` (R) | `CONSTANT` | Installed styles available in Settings |
| `restartRequired` | `bool` (R) | `styleSettingsChanged` | `true` when saved style settings differ from `activeStyle` |

### QML Usage & Persistence

- `qt-qml-app/qml/Main.qml` binds `Material.theme`, `Material.primary`, `Material.accent`, and `Material.background` to `ThemeManager` so native Material controls stay synchronized with custom components (`FitButton`, `FitSwitch`, `FitComboBox`, `SettingsDialog`, `DeviceScanDialog`, and all views). Custom components draw content on accent fills with `ThemeManager.onAccentColor`.
- Settings are persisted via `QSettings` under the `appearance/` group:
  - `appearance/themeMode`
  - `appearance/accentId`
  - `appearance/styleOverride`
  - `appearance/forceMaterial`
- **Legacy migration (runs once on startup):** if `appearance/themeMode` is missing but old keys exist, convert them, then remove the old keys:

  | Old keys | New values |
  | :--- | :--- |
  | `useSystemPalette == true` | `themeMode = "system"`, `accentId = "system"` |
  | `useSystemPalette == false` | `themeMode = darkTheme ? "dark" : "light"`, `accentId = colorPaletteId` (default `"cobalt"`) |

---

## 3. Web App Theming (React + Tailwind CSS)

Web theming is driven by CSS custom properties in `src/index.css` and synchronized by React state in `src/App.tsx` and `src/components/SettingsDialog.tsx`.

### CSS Tokens & Dark Mode

- `src/App.tsx` sets `document.documentElement.setAttribute('data-theme', effectiveDarkTheme ? 'dark' : 'light')` and writes five dynamic accent variables onto `:root`:
  - `--fl-accent`
  - `--fl-accent-hover`
  - `--fl-accent-tonal`
  - `--fl-accent-border`
  - `--fl-on-accent`
- For the built-in palettes, these are set from the light or dark entry of `ACCENT_PALETTES`. For the system accent, they are set from `deriveAccentRamp()` (see below).
- `src/index.css` computes all surface and border variables (`--fl-canvas`, `--fl-surface`, `--fl-surface-subtle`, `--fl-surface-muted`, `--fl-border`, `--fl-border-strong`) directly from `--fl-accent` using `color-mix(in srgb, ...)` for both light (`:root`) and dark (`html[data-theme="dark"]`) themes.
- Shared Tailwind utility classes (`.bg-white`, `.bg-[#F5F7FA]`, `.bg-[#F8FAFC]`, `.bg-[#2563EB]`, `.border-[#E2E8F0]`, dark text/input rules, etc.) are bound to `--fl-*` variables so all views automatically inherit accent tinting and dark mode. Text and icons on accent fills use `var(--fl-on-accent)` instead of `text-white`. Toggle switch thumbs are explicitly preserved as pure white via `[role="switch"] > span.bg-white`.

### System Scheme & Accent Probing

- **Light/Dark tracking:** Subscribes to `window.matchMedia('(prefers-color-scheme: dark)')` change events. Used only when `themeMode === 'system'`.
- **System Accent probing:** Only when `accentId === 'system'`, creates a temporary probe element with `color: AccentColor` and reads `getComputedStyle(probe).color`. If the browser returns a valid non-black RGB value, it is passed to `deriveAccentRamp(base, isDark)` in `src/utils/`; otherwise the Cobalt palette is used.
- **`deriveAccentRamp(base, isDark)`** is a pure, unit-tested function that implements the *System Accent Ramp* algorithm from Section 2 exactly (contrast-adjusted accent, hover, tonal, border, on-accent). CSS `color-mix()` cannot search for a contrast-passing lightness, so this step must run in TypeScript. It should reproduce the reference results in the table above.

### Persistence

Appearance state (`themeMode`, `accentId`) is stored alongside other web preferences in `localStorage` under `fitlink.state.v1`. On load, if `themeMode` is missing but the legacy fields `useSystemPalette`, `darkTheme`, and `accentPalette` exist, convert them with the same table as the Qt migration (`useSystemPalette === true` → `system`/`system`; otherwise `themeMode = darkTheme ? 'dark' : 'light'`, `accentId = accentPalette`), then delete the legacy fields.

---

## 4. User Controls & Interaction Rules

Users can adjust theming from two places on both Web and Qt 6:

1. **Top App Bar Theme Button:** Toggles immediately between light and dark mode (`toggleDarkMode()`). It sets `themeMode` to an explicit `light` or `dark` and never touches the accent.
2. **Settings Dialog → Appearance Tab** (`qt-qml-app/qml/components/SettingsDialog.qml` / `src/components/SettingsDialog.tsx`):
   - **Theme (three-way control):** `System` / `Light` / `Dark`. `System` tracks the OS light/dark setting.
   - **Accent Color (five choices):** `System accent` plus the 2×2 palette grid of `Cobalt Blue`, `Deep Teal`, `Pine Sage`, and `Slate Indigo`. `System accent` tracks the OS accent color.
   - **Interface Style *(Qt 6 only)*:** Displays detected desktop and active style, lets users pick a specific Qt Quick Controls style override or enable **Force Material Theme**, and shows a restart notice when a style change is pending.

**Independence Rule:** Choosing an accent changes only `accentId`; choosing a theme (or using the top-bar button) changes only `themeMode`. Neither action disables tracking of the other setting.

---

## 5. Extending the Theme System

### Adding a New Custom Palette

Update both platforms to keep parity, and give the palette **both a light and a dark accent** that meet the Contrast Rules in Section 1:

1. **Qt 6 (`qt-qml-app/src/logic/ThemeManager.cpp`):**
   - Accept the new ID in `load()` and `setAccentId()`.
   - Add light and dark entries in `accentColor()`, `accentPressedColor()`, `accentTonalColor()`, and `accentBorderColor()`; add its `On Accent` choice to `onAccentColor()`.
2. **Qt 6 Settings UI (`qt-qml-app/qml/components/SettingsDialog.qml`):**
   - Add `{ id, label, swatch }` to `paletteOptions`.
3. **Web (`src/components/SettingsDialog.tsx`):**
   - Add the ID to `AccentPaletteId` and add the full palette object (light and dark values) to `ACCENT_PALETTES`.
4. Add the new rows to the palette tables in Section 1.

### Adding a New Semantic Surface or Text Token

1. **Qt 6:** Add a `Q_PROPERTY` (`NOTIFY themeChanged`) and getter to `qt-qml-app/src/logic/ThemeManager.h` and `ThemeManager.cpp`, using `mixColor()` if the token should carry the subtle accent tint.
2. **Web:** Add a matching `--fl-*` custom property to both `:root` and `html[data-theme="dark"]` in `src/index.css`.
