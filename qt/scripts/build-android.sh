#!/usr/bin/env bash
set -euo pipefail

ABI="${1:-arm64-v8a}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
QT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
BUILD_DIR="${QT_DIR}/build-android-${ABI}"

: "${QT_ANDROID_CMAKE:?Set QT_ANDROID_CMAKE to the Android qt-cmake path}"
: "${QT_HOST_DIR:?Set QT_HOST_DIR to the host Qt 6 directory}"
: "${ANDROID_SDK_ROOT:?Set ANDROID_SDK_ROOT to the Android SDK path}"
: "${ANDROID_NDK_ROOT:?Set ANDROID_NDK_ROOT to the Android NDK path}"

NINJA_BIN="$(command -v ninja)"

"${QT_ANDROID_CMAKE}" \
  -S "${QT_DIR}" \
  -B "${BUILD_DIR}" \
  -G Ninja \
  -DCMAKE_MAKE_PROGRAM="${NINJA_BIN}" \
  -DCMAKE_BUILD_TYPE=Release \
  -DQT_HOST_PATH="${QT_HOST_DIR}" \
  -DANDROID_SDK_ROOT="${ANDROID_SDK_ROOT}" \
  -DANDROID_NDK_ROOT="${ANDROID_NDK_ROOT}" \
  -DANDROID_ABI="${ABI}" \
  -DQT_ANDROID_BUILD_ALL_ABIS=OFF

cmake --build "${BUILD_DIR}" --target apk --parallel
