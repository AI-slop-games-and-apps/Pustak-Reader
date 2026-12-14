cmake_minimum_required(VERSION 3.21)
project(PustakReader VERSION 1.0.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_AUTOMOC ON)

include(GNUInstallDirs)

find_package(Qt6 6.5 REQUIRED COMPONENTS Core Gui Network Quick QuickControls2)
find_package(ZLIB QUIET)

qt_standard_project_setup(REQUIRES 6.5)

qt_add_executable(pustak-reader
    src/main.cpp
    src/EbookParser.h
    src/EbookParser.cpp
    src/PdfRenderProvider.h
    src/PdfRenderProvider.cpp
    src/BookManager.h
    src/BookManager.cpp
    src/NotesManager.h
    src/NotesManager.cpp
    src/TtsManager.h
    src/TtsManager.cpp
)

qt_add_qml_module(pustak-reader
    URI PustakReader
    VERSION 1.0
    SOURCES
        src/ThemeManager.h
        src/ThemeManager.cpp
    QML_FILES
        qml/Main.qml
        qml/ThemePalette.qml
        qml/M3Icon.qml
        qml/M3SwitchRow.qml
        qml/TopAppBar.qml
        qml/LibraryView.qml
        qml/NotesArchiveView.qml
        qml/BookReaderView.qml
        qml/SettingsSheet.qml
        qml/AboutDetailPage.qml
)

target_include_directories(pustak-reader PRIVATE
    ${CMAKE_CURRENT_SOURCE_DIR}/src
)

target_link_libraries(pustak-reader PRIVATE
    Qt6::Core
    Qt6::Gui
    Qt6::Network
    Qt6::Quick
    Qt6::QuickControls2
)

if(ZLIB_FOUND)
    target_link_libraries(pustak-reader PRIVATE ZLIB::ZLIB)
else()
    target_link_libraries(pustak-reader PRIVATE z)
endif()

if(UNIX AND NOT APPLE AND NOT ANDROID AND NOT EMSCRIPTEN)
    find_package(PkgConfig QUIET)
    if(PkgConfig_FOUND)
        pkg_check_modules(POPPLER_QT6 QUIET poppler-qt6)
        if(POPPLER_QT6_FOUND)
            target_compile_definitions(pustak-reader PRIVATE PUSTAK_HAS_POPPLER_QT6=1)
            target_include_directories(pustak-reader PRIVATE ${POPPLER_QT6_INCLUDE_DIRS})
            target_link_libraries(pustak-reader PRIVATE ${POPPLER_QT6_LIBRARIES})
            target_compile_options(pustak-reader PRIVATE ${POPPLER_QT6_CFLAGS_OTHER})
        endif()
    endif()
endif()

set_target_properties(pustak-reader PROPERTIES
    MACOSX_BUNDLE TRUE
    WIN32_EXECUTABLE TRUE
)

if(ANDROID)
    set_target_properties(pustak-reader PROPERTIES
        QT_ANDROID_PACKAGE_SOURCE_DIR "${CMAKE_CURRENT_SOURCE_DIR}/android"
        QT_ANDROID_PACKAGE_NAME "io.pustakreader.app"
        QT_ANDROID_APP_NAME "Pustak Reader"
        QT_ANDROID_APP_ICON "@mipmap/ic_launcher"
        QT_ANDROID_VERSION_NAME "${PROJECT_VERSION}"
        QT_ANDROID_VERSION_CODE 1
        QT_ANDROID_MIN_SDK_VERSION 26
        QT_ANDROID_TARGET_SDK_VERSION 35
    )
elseif(EMSCRIPTEN)
    target_compile_definitions(pustak-reader PRIVATE PUSTAK_WEB_PATH_ONLY=1)
endif()

install(TARGETS pustak-reader
    BUNDLE DESTINATION .
    LIBRARY DESTINATION ${CMAKE_INSTALL_LIBDIR}
    RUNTIME DESTINATION ${CMAKE_INSTALL_BINDIR}
)

if(UNIX AND NOT APPLE AND NOT ANDROID AND NOT EMSCRIPTEN)
    install(FILES packaging/pustak-reader.desktop
        DESTINATION ${CMAKE_INSTALL_DATAROOTDIR}/applications
    )
    install(FILES packaging/pustak-reader.svg
        DESTINATION ${CMAKE_INSTALL_DATAROOTDIR}/icons/hicolor/scalable/apps
    )
endif()
