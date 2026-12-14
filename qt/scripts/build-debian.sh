#!/usr/bin/env bash
set -euo pipefail

ARCH="${1:-$(dpkg --print-architecture)}"
VERSION="1.0.0"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
QT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
OUT_DIR="${QT_DIR}/build-debian-${ARCH}"
CMAKE_BUILD_DIR="${OUT_DIR}/cmake"
PKG_ROOT="${OUT_DIR}/pkgroot"
DEB_PATH="${OUT_DIR}/pustak-reader_${VERSION}_${ARCH}.deb"

echo "Building Pustak Reader Debian package for ${ARCH}..."
rm -rf "${OUT_DIR}"
mkdir -p "${CMAKE_BUILD_DIR}" "${PKG_ROOT}/DEBIAN"

cmake -S "${QT_DIR}" -B "${CMAKE_BUILD_DIR}" \
  -G Ninja \
  -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_INSTALL_PREFIX=/usr

cmake --build "${CMAKE_BUILD_DIR}" --parallel
DESTDIR="${PKG_ROOT}" cmake --install "${CMAKE_BUILD_DIR}"

INSTALLED_SIZE="$(du -sk "${PKG_ROOT}/usr" | awk '{print $1}')"

cat > "${PKG_ROOT}/DEBIAN/control" <<EOF
Package: pustak-reader
Version: ${VERSION}
Section: utils
Priority: optional
Architecture: ${ARCH}
Maintainer: Pustak Reader Maintainers <maintainers@pustakreader.app>
Installed-Size: ${INSTALLED_SIZE}
Depends: zlib1g, libpoppler-qt6-3t64 | libpoppler-qt6-3, libqt6core6t64 | libqt6core6, libqt6gui6t64 | libqt6gui6, libqt6network6t64 | libqt6network6, libqt6qml6, libqt6quick6, libqt6quickcontrols2-6, qml6-module-qtquick, qml6-module-qtquick-controls, qml6-module-qtquick-layouts, qml6-module-qtquick-templates, qml6-module-qtquick-window, qml6-module-qtcore, qml6-module-qtquick-dialogs
Recommends: espeak-ng, pipewire-audio-client-libraries | pulseaudio-utils | alsa-utils, tar, bzip2
Description: Material Design 3 ebook reader for EPUB, MOBI, and PDF
 Pustak Reader is a cross-platform Qt 6 / QML Material 3 ebook reader
 supporting EPUB, MOBI, and PDF with adaptive 1-page and 2-page layouts,
 dark mode, customizable typography, and standalone Markdown notes.
EOF

chmod 0755 "${PKG_ROOT}/DEBIAN"
chmod 0644 "${PKG_ROOT}/DEBIAN/control"

fakeroot dpkg-deb --build "${PKG_ROOT}" "${DEB_PATH}"
dpkg-deb --info "${DEB_PATH}"
dpkg-deb --contents "${DEB_PATH}"
echo "Generated ${DEB_PATH}"
