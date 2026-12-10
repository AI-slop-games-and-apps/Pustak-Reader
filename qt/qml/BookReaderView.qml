import QtQuick
import QtQuick.Controls
import QtQuick.Layouts

Item {
    id: readerRoot
    required property var theme
    required property var settings
    property var book
    property bool twoPageMode: false

    property int directPdfPageCount: (book && book.format === "pdf" && bookManager.directPdfSupported)
        ? bookManager.pdfPageCount(book.bookId)
        : 0
    readonly property bool useDirectPdf: !!book
        && book.format === "pdf"
        && settings.directPdfRendering
        && bookManager.directPdfSupported
        && directPdfPageCount > 0

    property var pageList: (book && !useDirectPdf) ? bookManager.loadBookPages(book.bookId) : []
    readonly property int totalPageCount: useDirectPdf ? Math.max(1, directPdfPageCount) : Math.max(1, pageList.length)
    property bool pageRestoreCompleted: false
    property int currentPage: 0
    property real swipeOffsetX: 0
    property int pageAnimToken: 0
    property bool grabPending: false
    property bool bookFlipForward: true
    property var activeGrabResult: null
    property var activeUnderGrabResult: null
    readonly property bool pageAnimRunning: curlTurnAnim.running || bookLeafTurnAnim.running || slideTurnAnim.running || fadeTurnAnim.running
    property string activeHighlightColor: "amber"

    readonly property real zoomFactor: Math.max(0.75, Math.min(3.0, Number(settings.readerZoom || 1.0)))
    property real livePinchScale: 1.0
    readonly property real effectivePdfZoom: Math.max(0.75, Math.min(3.0, zoomFactor * livePinchScale))
    readonly property bool pdfPositionLocked: Boolean(settings.pdfPositionLocked)
    property real pdfPanX: 0.0
    property real pdfPanY: 0.0
    readonly property bool hasCustomZoomOrPan: Math.abs(zoomFactor - 1.0) > 0.01
        || Math.abs(pdfPanX) > 0.005
        || Math.abs(pdfPanY) > 0.005
        || pdfPositionLocked

    property string searchQuery: ""
    property string submittedSearchQuery: ""
    property var searchMatches: []
    property int activeSearchMatchIndex: 0
    property var cachedSearchPages: []
    property var bookBookmarks: []
    property string editingBookmarkId: ""
    property string editingBookmarkDraft: ""

    readonly property bool isCurrentPageBookmarked: {
        if (!bookBookmarks || bookBookmarks.length === 0) return false
        for (var i = 0; i < bookBookmarks.length; i++) {
            if (Number(bookBookmarks[i].pageNumber) === currentPage) return true
        }
        return false
    }

    signal backRequested()
    signal openSettings()

    function refreshBookmarks() {
        if (!book || !book.bookId) {
            bookBookmarks = []
            return
        }
        bookBookmarks = bookManager.bookmarksForBook(book.bookId)
    }

    Connections {
        target: bookManager
        function onBookmarksChanged() {
            readerRoot.refreshBookmarks()
        }
    }

    function restoreSavedPageForBook() {
        if (!book || !book.bookId) {
            currentPage = 0
            return
        }
        var fresh = bookManager.getBookById(book.bookId)
        var savedPage = (fresh && fresh.currentPage !== undefined)
            ? Number(fresh.currentPage)
            : Number(book.currentPage || 0)
        if (isNaN(savedPage) || savedPage < 0) {
            savedPage = 0
        }
        var maxIdx = Math.max(0, totalPageCount - 1)
        currentPage = Math.max(0, Math.min(Math.floor(savedPage), maxIdx))
    }

    Component.onCompleted: {
        restoreSavedPageForBook()
        refreshBookmarks()
        pageRestoreCompleted = true
        if (settings.pdfPositionLocked) {
            var restored = clampPdfPan(Number(settings.pdfPanX || 0.0), Number(settings.pdfPanY || 0.0), zoomFactor)
            pdfPanX = restored.x
            pdfPanY = restored.y
        }
    }

    Component.onDestruction: {
        if (pageRestoreCompleted && book && book.bookId) {
            bookManager.updateProgress(book.bookId, currentPage)
        }
    }

    onBookChanged: {
        refreshBookmarks()
        editingBookmarkId = ""
        editingBookmarkDraft = ""
        if (pageRestoreCompleted) {
            restoreSavedPageForBook()
        }
    }

    onUseDirectPdfChanged: {
        if (!pageRestoreCompleted) return
        if (currentPage >= totalPageCount) {
            currentPage = Math.max(0, totalPageCount - 1)
        }
    }

    readonly property int marginPx: {
        if (settings.pageMargins === "compact") return 14
        if (settings.pageMargins === "wide") return 34
        return 22
    }

    readonly property string resolvedFontFamily: {
        if (settings.fontFamily === "sans") return "sans-serif"
        if (settings.fontFamily === "mono") return "monospace"
        return "serif"
    }

    function clampPdfPan(nx, ny, z) {
        var safeZ = Math.max(0.75, Math.min(3.0, z))
        var maxPan = Math.max(0.35, (safeZ - 1.0) * 0.6 + 0.25)
        return {
            x: Math.max(-maxPan, Math.min(maxPan, nx)),
            y: Math.max(-maxPan, Math.min(maxPan, ny))
        }
    }

    function setPdfPan(nx, ny) {
        var c = clampPdfPan(nx, ny, effectivePdfZoom)
        pdfPanX = c.x
        pdfPanY = c.y
        if (pdfPositionLocked) {
            settings.pdfPanX = c.x
            settings.pdfPanY = c.y
        }
    }

    function setZoom(nextVal) {
        var clamped = Math.max(0.75, Math.min(3.0, Math.round(nextVal * 20) / 20))
        settings.readerZoom = clamped
        var c = clampPdfPan(pdfPanX, pdfPanY, clamped)
        pdfPanX = c.x
        pdfPanY = c.y
        if (pdfPositionLocked) {
            settings.pdfPanX = c.x
            settings.pdfPanY = c.y
        }
    }

    function togglePdfPositionLock() {
        if (pdfPositionLocked) {
            settings.pdfPositionLocked = false
        } else {
            var c = clampPdfPan(pdfPanX, pdfPanY, zoomFactor)
            pdfPanX = c.x
            pdfPanY = c.y
            settings.pdfPanX = c.x
            settings.pdfPanY = c.y
            settings.pdfPositionLocked = true
        }
    }

    function resetZoomAndPosition() {
        livePinchScale = 1.0
        settings.readerZoom = 1.0
        pdfPanX = 0.0
        pdfPanY = 0.0
        settings.pdfPanX = 0.0
        settings.pdfPanY = 0.0
        settings.pdfPositionLocked = false
    }

    function pdfImageUrl(pageIdx, viewportWidth) {
        if (!book || !book.storedPath || pageIdx < 0 || pageIdx >= directPdfPageCount) return ""
        var rawPx = Math.max(640, Math.round(Math.max(320, viewportWidth) * zoomFactor * 1.6))
        var quantPx = Math.min(2400, Math.ceil(rawPx / 160) * 160)
        return "image://pdfpage/" + pageIdx + "/" + quantPx + "/" + encodeURIComponent(book.storedPath)
    }

    function finishPageAnimation() {
        curlTurnAnim.stop()
        bookLeafTurnAnim.stop()
        slideTurnAnim.stop()
        fadeTurnAnim.stop()
        grabPending = false
        animTranslate.x = 0
        pageRotation.angle = 0
        pageScale.xScale = 1.0
        pageScale.yScale = 1.0
        spreadBox.opacity = 1.0
        spreadBox.z = 1
        incomingCurlShadow.opacity = 0.0

        leftCard.opacity = 1.0
        rightCard.opacity = 1.0
        leftCardFlipRot.angle = 0
        rightCardFlipRot.angle = 0

        bookLeafFront.visible = false
        bookLeafFrontRot.angle = 0
        bookLeafFrontShade.opacity = 0.0
        bookLeafFrontImage.source = ""

        staticUnderHalf.visible = false
        staticUnderHalf.source = ""

        outgoingOverlay.visible = false
        outgoingOverlay.opacity = 1.0
        outgoingOverlay.z = 2
        outTranslate.x = 0
        outRotation.angle = 0
        outScale.xScale = 1.0
        outScale.yScale = 1.0
        outgoingCurlShadow.opacity = 0.0
        outgoingSnapshot.source = ""
        activeGrabResult = null
        activeUnderGrabResult = null
    }

    function applyPageChange(next) {
        currentPage = next
        if (useDirectPdf) {
            if (pdfPositionLocked) {
                var saved = clampPdfPan(Number(settings.pdfPanX || 0.0), Number(settings.pdfPanY || 0.0), zoomFactor)
                pdfPanX = saved.x
                pdfPanY = saved.y
            } else {
                pdfPanX = 0.0
                pdfPanY = 0.0
            }
        }
        if (book) bookManager.updateProgress(book.bookId, currentPage)
    }

    function jumpToPageDirect(targetIdx) {
        var clamped = Math.max(0, Math.min(Math.max(0, totalPageCount - 1), targetIdx))
        if (clamped === currentPage) return
        finishPageAnimation()
        applyPageChange(clamped)
    }

    function getSearchablePages() {
        if (!useDirectPdf && pageList && pageList.length > 0) return pageList
        if (cachedSearchPages && cachedSearchPages.length > 0) return cachedSearchPages
        if (book) {
            cachedSearchPages = bookManager.loadBookPages(book.bookId)
            return cachedSearchPages
        }
        return []
    }

    function openSearchMenu() {
        brightnessPopup.close()
        zoomPopup.close()
        bookmarksPopup.close()
        searchMenuPopup.open()
        searchMenuField.forceActiveFocus()
    }

    function openBookmarksPopup() {
        brightnessPopup.close()
        zoomPopup.close()
        searchMenuPopup.close()
        refreshBookmarks()
        editingBookmarkId = ""
        editingBookmarkDraft = ""
        bookmarksPopup.open()
    }

    function jumpToSearchMatch(matchIdx) {
        if (!searchMatches || searchMatches.length === 0) return
        var wrapped = ((matchIdx % searchMatches.length) + searchMatches.length) % searchMatches.length
        activeSearchMatchIndex = wrapped
        var targetPage = searchMatches[wrapped].pageIndex
        if (targetPage !== currentPage) {
            stepPage(targetPage - currentPage, 0)
        }
    }

    function runBookSearch(rawQuery) {
        var textVal = (rawQuery === undefined || rawQuery === null) ? "" : String(rawQuery)
        var trimmed = textVal.trim()
        searchQuery = textVal
        if (!searchMenuPopup.visible) {
            brightnessPopup.close()
            zoomPopup.close()
            bookmarksPopup.close()
            searchMenuPopup.open()
        }
        if (trimmed.length === 0) {
            submittedSearchQuery = ""
            searchMatches = []
            activeSearchMatchIndex = 0
            return
        }

        var pagesToSearch = getSearchablePages()
        var needle = trimmed.toLowerCase()
        var found = []
        var maxIdx = Math.max(0, totalPageCount - 1)
        for (var i = 0; i < pagesToSearch.length; i++) {
            var rawPage = String(pagesToSearch[i] || "").replace(/\s+/g, " ").trim()
            var lower = rawPage.toLowerCase()
            var idx = lower.indexOf(needle)
            if (idx === -1) continue

            var firstIdx = idx
            var count = 0
            while (idx !== -1) {
                count += 1
                idx = lower.indexOf(needle, idx + needle.length)
            }
            var start = Math.max(0, firstIdx - 34)
            var end = Math.min(rawPage.length, firstIdx + trimmed.length + 38)
            var snippet = (start > 0 ? "…" : "") + rawPage.slice(start, end) + (end < rawPage.length ? "…" : "")
            var mappedPage = Math.max(0, Math.min(maxIdx, i))
            found.push({
                pageIndex: mappedPage,
                pageNumber: mappedPage + 1,
                occurrences: count,
                snippet: snippet
            })
        }

        var isSame = (trimmed.toLowerCase() === submittedSearchQuery.toLowerCase())
        submittedSearchQuery = trimmed
        searchMatches = found
        if (found.length > 0) {
            var nextMatch = isSame ? ((activeSearchMatchIndex + 1) % found.length) : 0
            jumpToSearchMatch(nextMatch)
        } else {
            activeSearchMatchIndex = 0
        }
    }

    function startPageAnimation(delta, hasSnapshot, initialOffsetX) {
        var w = Math.max(240, spreadBox.width)
        var isNext = delta > 0
        var style = settings.pageAnimationStyle
        var rawOffset = (initialOffsetX === undefined || initialOffsetX === null) ? 0 : Number(initialOffsetX)
        var directionalOffset = isNext
                ? Math.min(0, Math.max(-w * 0.92, rawOffset))
                : Math.max(0, Math.min(w * 0.92, rawOffset))
        var progress = Math.min(0.9, Math.abs(directionalOffset) / w)
        var remain = Math.max(0.22, 1.0 - progress)

        if (style === "fade") {
            var fadeDur = Math.max(125, Math.round(290 * remain))
            var fadeOutEndX = (directionalOffset === 0)
                    ? 0
                    : (isNext ? directionalOffset - w * 0.16 : directionalOffset + w * 0.16)
            var fadeInStartX = directionalOffset * 0.25

            spreadBox.z = 1
            outgoingOverlay.z = 2
            outgoingOverlay.visible = hasSnapshot
            spreadBox.opacity = 0.0
            animTranslate.x = fadeInStartX
            pageScale.xScale = 1.015
            pageScale.yScale = 1.015
            outgoingOverlay.opacity = hasSnapshot ? 1.0 : 0.0
            outTranslate.x = directionalOffset
            outScale.xScale = 1.0
            outScale.yScale = 1.0

            fadeInOpacity.duration = fadeDur
            fadeInScaleX.duration = fadeDur
            fadeInScaleY.duration = fadeDur
            fadeInMove.from = fadeInStartX
            fadeInMove.to = 0
            fadeInMove.duration = fadeDur

            fadeOutOpacity.duration = fadeDur
            fadeOutScaleX.duration = fadeDur
            fadeOutScaleY.duration = fadeDur
            fadeOutMove.from = directionalOffset
            fadeOutMove.to = fadeOutEndX
            fadeOutMove.duration = fadeDur

            fadeTurnAnim.restart()
            return
        }

        if (style === "slide") {
            var slideDur = Math.max(115, Math.round(310 * remain))
            var inStartX = isNext ? (directionalOffset + w) : (directionalOffset - w)
            var outEndX = isNext ? -w : w

            spreadBox.z = 2
            outgoingOverlay.z = 1
            outgoingOverlay.visible = hasSnapshot
            spreadBox.opacity = 1.0
            outgoingOverlay.opacity = 1.0
            animTranslate.x = inStartX
            outTranslate.x = directionalOffset

            slideInAnim.from = inStartX
            slideInAnim.to = 0
            slideInAnim.duration = slideDur
            slideOutAnim.from = directionalOffset
            slideOutAnim.to = outEndX
            slideOutAnim.duration = slideDur
            slideTurnAnim.restart()
            return
        }

        // 3D Page Curl (two-layer physical peel continuing from current dragged position)
        var curlDur = Math.max(135, Math.round(380 * remain))
        var curlFadeDur = Math.max(125, Math.round(360 * remain))
        curlInMove.duration = curlDur
        curlInRot.duration = curlDur
        curlInScaleX.duration = curlDur
        curlInScaleY.duration = curlDur
        curlInOpacity.duration = curlFadeDur
        curlInShadow.duration = curlFadeDur
        curlOutMove.duration = curlDur
        curlOutRot.duration = curlDur
        curlOutScaleX.duration = curlDur
        curlOutScaleY.duration = curlDur
        curlOutOpacity.duration = curlDur
        curlOutShadow.duration = curlFadeDur

        outgoingOverlay.visible = hasSnapshot
        if (isNext) {
            var underStartScale = 0.96 + 0.04 * progress
            var underStartOpacity = 0.78 + 0.22 * progress

            spreadBox.z = 1
            outgoingOverlay.z = 3
            animTranslate.x = 0
            pageRotation.angle = 0
            pageScale.xScale = underStartScale
            pageScale.yScale = underStartScale
            spreadBox.opacity = underStartOpacity
            incomingCurlShadow.opacity = 0.0

            outTranslate.x = directionalOffset
            outRotation.angle = 0
            outScale.xScale = 1.0
            outScale.yScale = 1.0
            outgoingOverlay.opacity = 1.0
            outgoingCurlShadow.opacity = hasSnapshot ? 0.95 : 0.0

            curlInMove.from = 0; curlInMove.to = 0
            curlInRot.from = 0; curlInRot.to = 0
            curlInScaleX.from = underStartScale; curlInScaleX.to = 1.0
            curlInScaleY.from = underStartScale; curlInScaleY.to = 1.0
            curlInOpacity.from = underStartOpacity; curlInOpacity.to = 1.0
            curlInShadow.from = 0.0; curlInShadow.to = 0.0

            curlOutMove.from = directionalOffset; curlOutMove.to = -w * 1.06
            curlOutRot.from = 0; curlOutRot.to = -58
            curlOutScaleX.from = 1.0; curlOutScaleX.to = 1.0
            curlOutScaleY.from = 1.0; curlOutScaleY.to = 1.0
            curlOutOpacity.from = 1.0; curlOutOpacity.to = 0.2
            curlOutShadow.from = hasSnapshot ? 0.95 : 0.0; curlOutShadow.to = 0.0
        } else {
            var prevStartX = (directionalOffset > 0) ? (directionalOffset - w) : (-w * 1.04)
            var prevStartRot = (directionalOffset > 0) ? (-38 * remain) : -54
            var prevStartOpacity = (directionalOffset > 0) ? (0.55 + 0.45 * progress) : 0.35
            var prevStartShadow = 0.95 * remain
            var outFinishX = (directionalOffset > 0) ? Math.min(w * 0.55, directionalOffset + w * 0.16) : 0

            spreadBox.z = 3
            outgoingOverlay.z = 1
            animTranslate.x = prevStartX
            pageRotation.angle = prevStartRot
            pageScale.xScale = 1.0
            pageScale.yScale = 1.0
            spreadBox.opacity = prevStartOpacity
            incomingCurlShadow.opacity = prevStartShadow

            outTranslate.x = directionalOffset
            outRotation.angle = 0
            outScale.xScale = 1.0
            outScale.yScale = 1.0
            outgoingOverlay.opacity = 1.0
            outgoingCurlShadow.opacity = 0.0

            curlInMove.from = prevStartX; curlInMove.to = 0
            curlInRot.from = prevStartRot; curlInRot.to = 0
            curlInScaleX.from = 1.0; curlInScaleX.to = 1.0
            curlInScaleY.from = 1.0; curlInScaleY.to = 1.0
            curlInOpacity.from = prevStartOpacity; curlInOpacity.to = 1.0
            curlInShadow.from = prevStartShadow; curlInShadow.to = 0.0

            curlOutMove.from = directionalOffset; curlOutMove.to = outFinishX
            curlOutRot.from = 0; curlOutRot.to = 0
            curlOutScaleX.from = 1.0; curlOutScaleX.to = 0.96
            curlOutScaleY.from = 1.0; curlOutScaleY.to = 0.96
            curlOutOpacity.from = 1.0; curlOutOpacity.to = 0.65
            curlOutShadow.from = 0.0; curlOutShadow.to = 0.0
        }
        curlTurnAnim.restart()
    }

    function startBookLeafFlip(delta, initialOffsetX) {
        bookFlipForward = (delta > 0)
        var halfW = Math.max(120, spreadBox.width * 0.5)
        var rawOffset = (initialOffsetX === undefined || initialOffsetX === null) ? 0 : Number(initialOffsetX)
        var directionalOffset = bookFlipForward ? Math.min(0, rawOffset) : Math.max(0, rawOffset)
        var progress = Math.min(0.65, Math.abs(directionalOffset) / halfW)
        var startAngle = bookFlipForward ? (-90 * progress) : (90 * progress)
        var startShade = 0.22 * progress
        var phase1Dur = Math.max(85, Math.round(230 * (1.0 - progress)))

        spreadBox.z = 1
        staticUnderHalf.visible = true
        bookLeafFront.visible = true
        bookLeafFrontRot.angle = startAngle
        bookLeafFrontShade.opacity = startShade

        leafPhase1Rot.duration = phase1Dur
        leafPhase1Shade.from = startShade
        leafPhase1Shade.to = 0.22
        leafPhase1Shade.duration = phase1Dur

        if (bookFlipForward) {
            leftCard.opacity = 0.0
            leftCardFlipRot.angle = 0
            rightCard.opacity = 1.0
            rightCardFlipRot.angle = 0

            leafPhase1Rot.from = startAngle
            leafPhase1Rot.to = -90
            leafPhase2LeftRot.from = 90
            leafPhase2LeftRot.to = 0
            leafPhase2RightRot.from = 0
            leafPhase2RightRot.to = 0
        } else {
            rightCard.opacity = 0.0
            rightCardFlipRot.angle = 0
            leftCard.opacity = 1.0
            leftCardFlipRot.angle = 0

            leafPhase1Rot.from = startAngle
            leafPhase1Rot.to = 90
            leafPhase2LeftRot.from = 0
            leafPhase2LeftRot.to = 0
            leafPhase2RightRot.from = -90
            leafPhase2RightRot.to = 0
        }
        bookLeafTurnAnim.restart()
    }

    function stepPage(delta, initialOffsetX) {
        var startOffset = (initialOffsetX === undefined || initialOffsetX === null) ? 0 : Number(initialOffsetX)
        var maxIdx = Math.max(0, totalPageCount - 1)
        var next = Math.max(0, Math.min(maxIdx, currentPage + delta))
        if (next === currentPage) {
            grabPending = false
            swipeOffsetX = 0
            return
        }

        finishPageAnimation()
        pageAnimToken += 1
        var myToken = pageAnimToken

        if (!settings.pageAnimationEnabled) {
            grabPending = true
            swipeOffsetX = 0
            grabPending = false
            applyPageChange(next)
            return
        }

        // Preserve swipeOffsetX while grabToImage captures the current page so it never snaps back to 0
        grabPending = true
        swipeOffsetX = startOffset

        // In 2-page spread mode with 3D Page Curl: flip the half-page leaf across the center spine
        if (settings.pageAnimationStyle === "curl" && twoPageMode && leftCard.width > 10 && rightCard.visible && rightCard.width > 10) {
            var isNext = delta > 0
            var underCard = isNext ? leftCard : rightCard
            var flipCard = isNext ? rightCard : leftCard
            var underX = spreadBox.x + underCard.x
            var underY = spreadBox.y + underCard.y
            var underW = underCard.width
            var underH = underCard.height
            var flipX = spreadBox.x + flipCard.x
            var flipY = spreadBox.y + flipCard.y
            var flipW = flipCard.width
            var flipH = flipCard.height

            var okUnder = underCard.grabToImage(function(resUnder) {
                if (myToken !== readerRoot.pageAnimToken) return
                readerRoot.activeUnderGrabResult = resUnder
                staticUnderHalf.x = underX
                staticUnderHalf.y = underY
                staticUnderHalf.width = underW
                staticUnderHalf.height = underH
                staticUnderHalf.source = resUnder.url

                var okFlip = flipCard.grabToImage(function(resFlip) {
                    if (myToken !== readerRoot.pageAnimToken) return
                    readerRoot.swipeOffsetX = 0
                    readerRoot.activeGrabResult = resFlip
                    bookLeafFront.x = flipX
                    bookLeafFront.y = flipY
                    bookLeafFront.width = flipW
                    bookLeafFront.height = flipH
                    bookLeafFrontImage.source = resFlip.url
                    readerRoot.applyPageChange(next)
                    readerRoot.startBookLeafFlip(delta, startOffset)
                    readerRoot.grabPending = false
                })
                if (!okFlip) {
                    readerRoot.swipeOffsetX = 0
                    readerRoot.applyPageChange(next)
                    readerRoot.startPageAnimation(delta, false, startOffset)
                    readerRoot.grabPending = false
                }
            })
            if (!okUnder) {
                swipeOffsetX = 0
                applyPageChange(next)
                startPageAnimation(delta, false, startOffset)
                grabPending = false
            }
            return
        }

        if (spreadBox.width > 10 && spreadBox.height > 10) {
            var ok = spreadBox.grabToImage(function(result) {
                if (myToken !== readerRoot.pageAnimToken) return
                readerRoot.swipeOffsetX = 0
                readerRoot.activeGrabResult = result
                outgoingSnapshot.source = result.url
                readerRoot.applyPageChange(next)
                readerRoot.startPageAnimation(delta, true, startOffset)
                readerRoot.grabPending = false
            })
            if (!ok) {
                swipeOffsetX = 0
                applyPageChange(next)
                startPageAnimation(delta, false, startOffset)
                grabPending = false
            }
        } else {
            swipeOffsetX = 0
            applyPageChange(next)
            startPageAnimation(delta, false, startOffset)
            grabPending = false
        }
    }

    // Highlight Popup
    Popup {
        id: highlightPopup
        parent: readerRoot
        anchors.centerIn: parent
        width: Math.min(readerRoot.width - 32, 420)
        padding: 20
        modal: true
        focus: true

        background: Rectangle {
            radius: 24
            color: readerRoot.theme.surface
            border.width: 1
            border.color: readerRoot.theme.outlineVariant
        }

        contentItem: ColumnLayout {
            spacing: 14

            Text {
                text: qsTr("Add Page Highlight")
                color: readerRoot.theme.onSurface
                font.pixelSize: 17
                font.weight: Font.DemiBold
            }

            Row {
                spacing: 10
                Repeater {
                    model: [
                        { id: "amber", hex: "#f5c451" },
                        { id: "mint", hex: "#6dc792" },
                        { id: "sky", hex: "#6bb4f5" },
                        { id: "rose", hex: "#ef8aa0" }
                    ]
                    delegate: Rectangle {
                        required property var modelData
                        width: 34
                        height: 34
                        radius: 17
                        color: modelData.hex
                        border.width: readerRoot.activeHighlightColor === modelData.id ? 3 : 1
                        border.color: readerRoot.activeHighlightColor === modelData.id ? readerRoot.theme.onSurface : "#40000000"
                        MouseArea {
                            anchors.fill: parent
                            onClicked: readerRoot.activeHighlightColor = modelData.id
                        }
                    }
                }
            }

            Rectangle {
                Layout.fillWidth: true
                implicitHeight: 96
                radius: 14
                color: readerRoot.theme.surfaceLow
                border.width: 1
                border.color: readerRoot.theme.outlineVariant

                TextArea {
                    id: highlightInput
                    anchors.fill: parent
                    anchors.margins: 8
                    color: readerRoot.theme.onSurface
                    font.pixelSize: 14
                    wrapMode: TextEdit.WordWrap
                    background: Item {}
                    placeholderText: qsTr("Paste or type passage to highlight...")
                    placeholderTextColor: readerRoot.theme.onSurfaceVariant
                }
            }

            RowLayout {
                Layout.fillWidth: true
                Item { Layout.fillWidth: true }

                Rectangle {
                    implicitWidth: 84
                    implicitHeight: 40
                    radius: 20
                    color: readerRoot.theme.surfaceHigh
                    Text {
                        anchors.centerIn: parent
                        text: qsTr("Cancel")
                        color: readerRoot.theme.onSurface
                        font.pixelSize: 13
                        font.weight: Font.Medium
                    }
                    MouseArea {
                        anchors.fill: parent
                        onClicked: highlightPopup.close()
                    }
                }

                Rectangle {
                    implicitWidth: 112
                    implicitHeight: 40
                    radius: 20
                    color: readerRoot.theme.primary
                    Text {
                        anchors.centerIn: parent
                        text: qsTr("Highlight")
                        color: readerRoot.theme.onPrimary
                        font.pixelSize: 13
                        font.weight: Font.DemiBold
                    }
                    MouseArea {
                        anchors.fill: parent
                        onClicked: {
                            if (readerRoot.book && highlightInput.text.trim().length > 0) {
                                bookManager.addHighlight(
                                    readerRoot.book.bookId,
                                    readerRoot.currentPage,
                                    highlightInput.text.trim(),
                                    readerRoot.activeHighlightColor
                                )
                                highlightInput.clear()
                                highlightPopup.close()
                            }
                        }
                    }
                }
            }
        }
    }

    // Standalone Markdown Note Popup
    Popup {
        id: notePopup
        parent: readerRoot
        anchors.centerIn: parent
        width: Math.min(readerRoot.width - 32, 440)
        padding: 20
        modal: true
        focus: true

        background: Rectangle {
            radius: 24
            color: readerRoot.theme.surface
            border.width: 1
            border.color: readerRoot.theme.outlineVariant
        }

        contentItem: ColumnLayout {
            spacing: 12

            Text {
                text: qsTr("New Standalone Note (.md)")
                color: readerRoot.theme.onSurface
                font.pixelSize: 17
                font.weight: Font.DemiBold
            }

            Text {
                text: qsTr("Saved as its own Markdown file linked to Page %1.").arg(readerRoot.currentPage + 1)
                color: readerRoot.theme.onSurfaceVariant
                font.pixelSize: 12
            }

            Rectangle {
                Layout.fillWidth: true
                implicitHeight: 120
                radius: 14
                color: readerRoot.theme.surfaceLow
                border.width: 1
                border.color: readerRoot.theme.outlineVariant

                TextArea {
                    id: noteInput
                    anchors.fill: parent
                    anchors.margins: 8
                    color: readerRoot.theme.onSurface
                    font.pixelSize: 14
                    wrapMode: TextEdit.WordWrap
                    background: Item {}
                    placeholderText: qsTr("Write your note for this page...")
                    placeholderTextColor: readerRoot.theme.onSurfaceVariant
                }
            }

            RowLayout {
                Layout.fillWidth: true
                Item { Layout.fillWidth: true }

                Rectangle {
                    implicitWidth: 84
                    implicitHeight: 40
                    radius: 20
                    color: readerRoot.theme.surfaceHigh
                    Text {
                        anchors.centerIn: parent
                        text: qsTr("Cancel")
                        color: readerRoot.theme.onSurface
                        font.pixelSize: 13
                    }
                    MouseArea {
                        anchors.fill: parent
                        onClicked: notePopup.close()
                    }
                }

                Rectangle {
                    implicitWidth: 112
                    implicitHeight: 40
                    radius: 20
                    color: readerRoot.theme.primary
                    Text {
                        anchors.centerIn: parent
                        text: qsTr("Save .md")
                        color: readerRoot.theme.onPrimary
                        font.pixelSize: 13
                        font.weight: Font.DemiBold
                    }
                    MouseArea {
                        anchors.fill: parent
                        onClicked: {
                            if (readerRoot.book && noteInput.text.trim().length > 0) {
                                notesManager.saveNoteAsSeparateFile(
                                    readerRoot.book.bookId,
                                    readerRoot.book.title,
                                    readerRoot.currentPage,
                                    "",
                                    noteInput.text.trim()
                                )
                                noteInput.clear()
                                notePopup.close()
                            }
                        }
                    }
                }
            }
        }
    }

    // Brightness Popover
    Popup {
        id: brightnessPopup
        parent: readerRoot
        x: Math.max(16, (readerRoot.width - width) / 2)
        y: readerRoot.height - height - 76
        width: Math.min(readerRoot.width - 32, 300)
        padding: 16
        modal: false
        focus: true
        closePolicy: Popup.CloseOnEscape | Popup.CloseOnPressOutside

        background: Rectangle {
            radius: 20
            color: readerRoot.theme.surface
            border.width: 1
            border.color: readerRoot.theme.outlineVariant
        }

        contentItem: ColumnLayout {
            spacing: 10

            RowLayout {
                Layout.fillWidth: true
                Text {
                    text: qsTr("Reading brightness")
                    color: readerRoot.theme.onSurface
                    font.pixelSize: 13
                    font.weight: Font.DemiBold
                    Layout.fillWidth: true
                }
                Text {
                    text: Math.round(Number(readerRoot.settings.brightness) * 100) + "%"
                    color: readerRoot.theme.onSurfaceVariant
                    font.pixelSize: 13
                }
            }

            Slider {
                Layout.fillWidth: true
                from: 0.25
                to: 1.0
                value: Number(readerRoot.settings.brightness)
                onMoved: readerRoot.settings.brightness = value
            }
        }
    }

    // Zoom Popover
    Popup {
        id: zoomPopup
        parent: readerRoot
        x: Math.max(16, (readerRoot.width - width) / 2)
        y: readerRoot.height - height - 76
        width: Math.min(readerRoot.width - 32, 320)
        padding: 16
        modal: false
        focus: true
        closePolicy: Popup.CloseOnEscape | Popup.CloseOnPressOutside

        background: Rectangle {
            radius: 20
            color: readerRoot.theme.surface
            border.width: 1
            border.color: readerRoot.theme.outlineVariant
        }

        contentItem: ColumnLayout {
            spacing: 12

            RowLayout {
                Layout.fillWidth: true
                spacing: 8

                Text {
                    text: qsTr("Page zoom")
                    color: readerRoot.theme.onSurface
                    font.pixelSize: 13
                    font.weight: Font.DemiBold
                    Layout.fillWidth: true
                }

                Rectangle {
                    visible: readerRoot.hasCustomZoomOrPan
                    implicitWidth: resetZoomText.implicitWidth + 16
                    implicitHeight: 26
                    radius: 13
                    color: readerRoot.theme.secondaryContainer

                    Text {
                        id: resetZoomText
                        anchors.centerIn: parent
                        text: qsTr("Reset")
                        color: readerRoot.theme.onSecondaryContainer
                        font.pixelSize: 11
                        font.weight: Font.DemiBold
                    }

                    MouseArea {
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        onClicked: readerRoot.resetZoomAndPosition()
                    }
                }

                Text {
                    text: Math.round(readerRoot.effectivePdfZoom * 100) + "%"
                    color: readerRoot.theme.primary
                    font.pixelSize: 13
                    font.weight: Font.DemiBold
                }
            }

            RowLayout {
                Layout.fillWidth: true
                spacing: 8

                Rectangle {
                    implicitWidth: 38
                    implicitHeight: 38
                    radius: 19
                    color: readerRoot.theme.surfaceLow
                    border.width: 1
                    border.color: readerRoot.theme.outlineVariant

                    M3Icon {
                        anchors.centerIn: parent
                        name: "minus"
                        iconColor: readerRoot.theme.onSurface
                        width: 16
                        height: 16
                    }

                    MouseArea {
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        onClicked: readerRoot.setZoom(readerRoot.zoomFactor - 0.15)
                    }
                }

                Slider {
                    Layout.fillWidth: true
                    from: 0.75
                    to: 3.0
                    stepSize: 0.05
                    value: readerRoot.zoomFactor
                    onMoved: readerRoot.setZoom(value)
                }

                Rectangle {
                    implicitWidth: 38
                    implicitHeight: 38
                    radius: 19
                    color: readerRoot.theme.surfaceLow
                    border.width: 1
                    border.color: readerRoot.theme.outlineVariant

                    M3Icon {
                        anchors.centerIn: parent
                        name: "plus"
                        iconColor: readerRoot.theme.onSurface
                        width: 16
                        height: 16
                    }

                    MouseArea {
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        onClicked: readerRoot.setZoom(readerRoot.zoomFactor + 0.15)
                    }
                }
            }

            // Direct PDF position lock & gesture hint
            ColumnLayout {
                visible: readerRoot.useDirectPdf
                Layout.fillWidth: true
                spacing: 8

                Rectangle {
                    Layout.fillWidth: true
                    implicitHeight: 38
                    radius: 19
                    color: readerRoot.pdfPositionLocked ? readerRoot.theme.primaryContainer : readerRoot.theme.surfaceLow
                    border.width: 1
                    border.color: readerRoot.pdfPositionLocked ? readerRoot.theme.primary : readerRoot.theme.outlineVariant

                    Row {
                        anchors.centerIn: parent
                        spacing: 6
                        M3Icon {
                            name: readerRoot.pdfPositionLocked ? "lock" : "unlock"
                            iconColor: readerRoot.pdfPositionLocked ? readerRoot.theme.onPrimaryContainer : readerRoot.theme.onSurface
                            width: 15
                            height: 15
                            anchors.verticalCenter: parent.verticalCenter
                        }
                        Text {
                            text: readerRoot.pdfPositionLocked
                                ? qsTr("Position locked for all pages")
                                : qsTr("Lock zoom & position for all pages")
                            color: readerRoot.pdfPositionLocked ? readerRoot.theme.onPrimaryContainer : readerRoot.theme.onSurface
                            font.pixelSize: 12
                            font.weight: readerRoot.pdfPositionLocked ? Font.DemiBold : Font.Medium
                            anchors.verticalCenter: parent.verticalCenter
                        }
                    }

                    MouseArea {
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        onClicked: readerRoot.togglePdfPositionLock()
                    }
                }

                Text {
                    Layout.fillWidth: true
                    text: readerRoot.pdfPositionLocked
                        ? qsTr("Swipe left or right to turn pages with this saved framing.")
                        : qsTr("Pinch to zoom · Drag to position · Tap Lock to save for all pages.")
                    color: readerRoot.theme.onSurfaceVariant
                    font.pixelSize: 11
                    wrapMode: Text.WordWrap
                    horizontalAlignment: Text.AlignHCenter
                }
            }
        }
    }

    // Floating Bookmarks Popup (styled like zoomPopup, opened by long-pressing the bookmark icon)
    Popup {
        id: bookmarksPopup
        parent: readerRoot
        x: Math.max(12, readerRoot.width - width - 12)
        y: 62
        width: Math.min(readerRoot.width - 24, 368)
        padding: 16
        modal: false
        focus: true
        closePolicy: Popup.CloseOnEscape | Popup.CloseOnPressOutside

        onClosed: {
            readerRoot.editingBookmarkId = ""
            readerRoot.editingBookmarkDraft = ""
        }

        background: Rectangle {
            radius: 20
            color: readerRoot.theme.surface
            border.width: 1
            border.color: readerRoot.theme.outlineVariant
        }

        contentItem: ColumnLayout {
            spacing: 12

            RowLayout {
                Layout.fillWidth: true
                spacing: 8

                M3Icon {
                    name: "bookmarkFilled"
                    iconColor: readerRoot.theme.primary
                    width: 16
                    height: 16
                }

                Text {
                    text: qsTr("Bookmarks (%1)").arg(readerRoot.bookBookmarks ? readerRoot.bookBookmarks.length : 0)
                    color: readerRoot.theme.onSurface
                    font.pixelSize: 13
                    font.weight: Font.DemiBold
                    Layout.fillWidth: true
                }

                Rectangle {
                    width: 28
                    height: 28
                    radius: 14
                    color: closeBookmarksArea.pressed ? readerRoot.theme.surfaceHigh : "transparent"

                    M3Icon {
                        anchors.centerIn: parent
                        name: "close"
                        iconColor: readerRoot.theme.onSurfaceVariant
                        width: 14
                        height: 14
                    }

                    MouseArea {
                        id: closeBookmarksArea
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        onClicked: bookmarksPopup.close()
                    }
                }
            }

            // Empty bookmarks state
            Rectangle {
                visible: !readerRoot.bookBookmarks || readerRoot.bookBookmarks.length === 0
                Layout.fillWidth: true
                implicitHeight: emptyBookmarksCol.implicitHeight + 24
                radius: 16
                color: readerRoot.theme.surfaceLow

                ColumnLayout {
                    id: emptyBookmarksCol
                    anchors.left: parent.left
                    anchors.right: parent.right
                    anchors.verticalCenter: parent.verticalCenter
                    anchors.margins: 12
                    spacing: 10

                    Text {
                        Layout.fillWidth: true
                        text: qsTr("No bookmarks yet. Tap the bookmark icon to save any page.")
                        color: readerRoot.theme.onSurfaceVariant
                        font.pixelSize: 12
                        wrapMode: Text.WordWrap
                        horizontalAlignment: Text.AlignHCenter
                    }

                    Rectangle {
                        Layout.alignment: Qt.AlignHCenter
                        implicitWidth: addFirstBmRow.implicitWidth + 24
                        implicitHeight: 34
                        radius: 17
                        color: readerRoot.theme.primary

                        Row {
                            id: addFirstBmRow
                            anchors.centerIn: parent
                            spacing: 6
                            M3Icon {
                                name: "bookmark"
                                iconColor: readerRoot.theme.onPrimary
                                width: 14
                                height: 14
                                anchors.verticalCenter: parent.verticalCenter
                            }
                            Text {
                                text: qsTr("Bookmark page %1").arg(readerRoot.currentPage + 1)
                                color: readerRoot.theme.onPrimary
                                font.pixelSize: 12
                                font.weight: Font.DemiBold
                                anchors.verticalCenter: parent.verticalCenter
                            }
                        }

                        MouseArea {
                            anchors.fill: parent
                            cursorShape: Qt.PointingHandCursor
                            onClicked: {
                                if (readerRoot.book && readerRoot.book.bookId) {
                                    bookManager.toggleBookmark(readerRoot.book.bookId, readerRoot.currentPage)
                                }
                            }
                        }
                    }
                }
            }

            // Scrollable list of bookmarked pages
            ListView {
                id: bookmarksListView
                visible: readerRoot.bookBookmarks && readerRoot.bookBookmarks.length > 0
                Layout.fillWidth: true
                Layout.preferredHeight: Math.min(contentHeight, 250)
                clip: true
                spacing: 6
                model: readerRoot.bookBookmarks

                delegate: Rectangle {
                    id: bmRow
                    required property var modelData
                    readonly property bool isCurrent: Number(modelData.pageNumber) === readerRoot.currentPage
                    readonly property bool isEditing: readerRoot.editingBookmarkId === modelData.id

                    width: bookmarksListView.width
                    implicitHeight: 42
                    radius: 12
                    color: isCurrent ? readerRoot.theme.secondaryContainer : readerRoot.theme.surfaceLow
                    border.width: 1
                    border.color: isCurrent ? readerRoot.theme.primary : readerRoot.theme.outlineVariant

                    RowLayout {
                        anchors.fill: parent
                        anchors.leftMargin: 6
                        anchors.rightMargin: 6
                        spacing: 6

                        // Page number jump button
                        Rectangle {
                            implicitWidth: Math.max(44, bmPageLabel.implicitWidth + 14)
                            implicitHeight: 28
                            radius: 8
                            color: bmRow.isCurrent ? readerRoot.theme.primary : readerRoot.theme.surfaceHigh

                            Text {
                                id: bmPageLabel
                                anchors.centerIn: parent
                                text: qsTr("P. %1").arg(Number(bmRow.modelData.pageNumber) + 1)
                                color: bmRow.isCurrent ? readerRoot.theme.onPrimary : readerRoot.theme.onSurface
                                font.pixelSize: 11
                                font.weight: Font.DemiBold
                            }

                            MouseArea {
                                anchors.fill: parent
                                cursorShape: Qt.PointingHandCursor
                                onClicked: {
                                    var targetPg = Number(bmRow.modelData.pageNumber)
                                    bookmarksPopup.close()
                                    if (targetPg !== readerRoot.currentPage) {
                                        readerRoot.stepPage(targetPg - readerRoot.currentPage, 0)
                                    }
                                }
                            }
                        }

                        // Small inline text field right after the page number
                        Rectangle {
                            Layout.fillWidth: true
                            implicitHeight: 28
                            radius: 8
                            color: readerRoot.theme.surface
                            border.width: 1
                            border.color: bmRow.isEditing ? readerRoot.theme.primary : readerRoot.theme.outlineVariant

                            TextInput {
                                id: bmLabelInput
                                anchors.fill: parent
                                anchors.leftMargin: 8
                                anchors.rightMargin: 8
                                verticalAlignment: TextInput.AlignVCenter
                                color: readerRoot.theme.onSurface
                                font.pixelSize: 12
                                clip: true
                                selectByMouse: true
                                readOnly: !bmRow.isEditing
                                maximumLength: 120
                                text: bmRow.isEditing ? readerRoot.editingBookmarkDraft : (bmRow.modelData.label || "")

                                onTextEdited: {
                                    if (bmRow.isEditing) {
                                        readerRoot.editingBookmarkDraft = text
                                    }
                                }

                                onAccepted: {
                                    if (bmRow.isEditing) {
                                        bookManager.updateBookmarkLabel(bmRow.modelData.id, text)
                                        readerRoot.editingBookmarkId = ""
                                        readerRoot.editingBookmarkDraft = ""
                                    }
                                }

                                Text {
                                    anchors.fill: parent
                                    verticalAlignment: Text.AlignVCenter
                                    text: qsTr("Add note…")
                                    color: readerRoot.theme.onSurfaceVariant
                                    opacity: 0.65
                                    font.pixelSize: 12
                                    visible: bmLabelInput.text.length === 0
                                }
                            }

                            // Clicking the read-only small text field activates inline editing immediately
                            MouseArea {
                                anchors.fill: parent
                                visible: !bmRow.isEditing
                                cursorShape: Qt.IBeamCursor
                                onClicked: {
                                    readerRoot.editingBookmarkId = bmRow.modelData.id
                                    readerRoot.editingBookmarkDraft = bmRow.modelData.label || ""
                                    bmLabelInput.forceActiveFocus()
                                    bmLabelInput.selectAll()
                                }
                            }
                        }

                        // Edit / Save icon button
                        Rectangle {
                            width: 28
                            height: 28
                            radius: 14
                            color: bmRow.isEditing
                                ? readerRoot.theme.primary
                                : (bmEditArea.pressed ? readerRoot.theme.surfaceHigh : "transparent")

                            M3Icon {
                                anchors.centerIn: parent
                                name: bmRow.isEditing ? "check" : "edit"
                                iconColor: bmRow.isEditing ? readerRoot.theme.onPrimary : readerRoot.theme.onSurfaceVariant
                                width: 14
                                height: 14
                            }

                            MouseArea {
                                id: bmEditArea
                                anchors.fill: parent
                                cursorShape: Qt.PointingHandCursor
                                onClicked: {
                                    if (bmRow.isEditing) {
                                        bookManager.updateBookmarkLabel(bmRow.modelData.id, bmLabelInput.text)
                                        readerRoot.editingBookmarkId = ""
                                        readerRoot.editingBookmarkDraft = ""
                                    } else {
                                        readerRoot.editingBookmarkId = bmRow.modelData.id
                                        readerRoot.editingBookmarkDraft = bmRow.modelData.label || ""
                                        bmLabelInput.forceActiveFocus()
                                        bmLabelInput.selectAll()
                                    }
                                }
                            }
                        }

                        // Delete icon button at the far end
                        Rectangle {
                            width: 28
                            height: 28
                            radius: 14
                            color: bmDeleteArea.pressed ? readerRoot.theme.surfaceHigh : "transparent"

                            M3Icon {
                                anchors.centerIn: parent
                                name: "trash"
                                iconColor: readerRoot.theme.onSurfaceVariant
                                width: 14
                                height: 14
                            }

                            MouseArea {
                                id: bmDeleteArea
                                anchors.fill: parent
                                cursorShape: Qt.PointingHandCursor
                                onClicked: {
                                    if (bmRow.isEditing) {
                                        readerRoot.editingBookmarkId = ""
                                        readerRoot.editingBookmarkDraft = ""
                                    }
                                    bookManager.removeBookmark(bmRow.modelData.id)
                                }
                            }
                        }
                    }
                }
            }

            // Quick action to bookmark current page if not already bookmarked
            Rectangle {
                visible: readerRoot.bookBookmarks && readerRoot.bookBookmarks.length > 0 && !readerRoot.isCurrentPageBookmarked
                Layout.fillWidth: true
                implicitHeight: 34
                radius: 17
                color: readerRoot.theme.surfaceLow
                border.width: 1
                border.color: readerRoot.theme.outlineVariant

                Row {
                    anchors.centerIn: parent
                    spacing: 6
                    M3Icon {
                        name: "bookmark"
                        iconColor: readerRoot.theme.onSurface
                        width: 14
                        height: 14
                        anchors.verticalCenter: parent.verticalCenter
                    }
                    Text {
                        text: qsTr("Bookmark current page (%1)").arg(readerRoot.currentPage + 1)
                        color: readerRoot.theme.onSurface
                        font.pixelSize: 12
                        font.weight: Font.Medium
                        anchors.verticalCenter: parent.verticalCenter
                    }
                }

                MouseArea {
                    anchors.fill: parent
                    cursorShape: Qt.PointingHandCursor
                    onClicked: {
                        if (readerRoot.book && readerRoot.book.bookId) {
                            bookManager.toggleBookmark(readerRoot.book.bookId, readerRoot.currentPage)
                        }
                    }
                }
            }
        }
    }

    // Search & Page Slider Submenu Popup (triggered by top Search control or long-pressing Prev/Next)
    Popup {
        id: searchMenuPopup
        parent: readerRoot
        x: Math.max(12, readerRoot.width - width - 12)
        y: 62
        width: Math.min(readerRoot.width - 24, 360)
        padding: 16
        modal: false
        focus: true
        closePolicy: Popup.CloseOnEscape | Popup.CloseOnPressOutside

        background: Rectangle {
            radius: 24
            color: readerRoot.theme.surface
            border.width: 1
            border.color: readerRoot.theme.outlineVariant
        }

        ColumnLayout {
            width: parent.width
            spacing: 12

            RowLayout {
                Layout.fillWidth: true
                Text {
                    text: qsTr("Search & Go to Page")
                    color: readerRoot.theme.onSurface
                    font.pixelSize: 13
                    font.weight: Font.DemiBold
                    Layout.fillWidth: true
                }
                Rectangle {
                    implicitWidth: 28
                    implicitHeight: 28
                    radius: 14
                    color: closeSearchArea.pressed ? readerRoot.theme.surfaceHigh : "transparent"
                    M3Icon {
                        anchors.centerIn: parent
                        name: "close"
                        iconColor: readerRoot.theme.onSurfaceVariant
                        width: 15
                        height: 15
                    }
                    MouseArea {
                        id: closeSearchArea
                        anchors.fill: parent
                        onClicked: searchMenuPopup.close()
                    }
                }
            }

            // Word Search Box
            Rectangle {
                Layout.fillWidth: true
                implicitHeight: 42
                radius: 16
                color: readerRoot.theme.surfaceLow
                border.width: 1
                border.color: searchMenuField.activeFocus ? readerRoot.theme.primary : readerRoot.theme.outlineVariant

                RowLayout {
                    anchors.fill: parent
                    anchors.leftMargin: 10
                    anchors.rightMargin: 6
                    spacing: 6

                    M3Icon {
                        name: "search"
                        iconColor: readerRoot.theme.onSurfaceVariant
                        width: 16
                        height: 16
                    }

                    TextInput {
                        id: searchMenuField
                        Layout.fillWidth: true
                        text: readerRoot.searchQuery
                        color: readerRoot.theme.onSurface
                        font.pixelSize: 13
                        verticalAlignment: TextInput.AlignVCenter
                        clip: true
                        selectByMouse: true
                        onTextEdited: readerRoot.searchQuery = text
                        onAccepted: readerRoot.runBookSearch(text)

                        Text {
                            anchors.fill: parent
                            verticalAlignment: Text.AlignVCenter
                            text: qsTr("Search for a word…")
                            color: readerRoot.theme.onSurfaceVariant
                            opacity: 0.72
                            font.pixelSize: 13
                            visible: searchMenuField.text.length === 0
                        }
                    }

                    Rectangle {
                        visible: readerRoot.searchQuery.length > 0
                        implicitWidth: 26
                        implicitHeight: 26
                        radius: 13
                        color: clearMenuSearchArea.pressed ? readerRoot.theme.surfaceHigh : "transparent"
                        M3Icon {
                            anchors.centerIn: parent
                            name: "close"
                            iconColor: readerRoot.theme.onSurfaceVariant
                            width: 13
                            height: 13
                        }
                        MouseArea {
                            id: clearMenuSearchArea
                            anchors.fill: parent
                            onClicked: {
                                readerRoot.searchQuery = ""
                                readerRoot.submittedSearchQuery = ""
                                readerRoot.searchMatches = []
                                readerRoot.activeSearchMatchIndex = 0
                                searchMenuField.forceActiveFocus()
                            }
                        }
                    }

                    Rectangle {
                        implicitWidth: 50
                        implicitHeight: 30
                        radius: 12
                        color: readerRoot.theme.primary
                        Text {
                            anchors.centerIn: parent
                            text: qsTr("Find")
                            color: readerRoot.theme.onPrimary
                            font.pixelSize: 12
                            font.weight: Font.DemiBold
                        }
                        MouseArea {
                            anchors.fill: parent
                            cursorShape: Qt.PointingHandCursor
                            onClicked: readerRoot.runBookSearch(searchMenuField.text)
                        }
                    }
                }
            }

            // Search Results Section
            ColumnLayout {
                visible: readerRoot.submittedSearchQuery.length > 0
                Layout.fillWidth: true
                spacing: 8

                RowLayout {
                    Layout.fillWidth: true
                    Text {
                        Layout.fillWidth: true
                        text: readerRoot.searchMatches.length > 0
                            ? qsTr("%1 matching pages").arg(readerRoot.searchMatches.length)
                            : qsTr("No matches for \"%1\"").arg(readerRoot.submittedSearchQuery)
                        color: readerRoot.theme.onSurfaceVariant
                        font.pixelSize: 11
                        elide: Text.ElideRight
                    }

                    Row {
                        visible: readerRoot.searchMatches.length > 1
                        spacing: 4
                        Text {
                            text: (readerRoot.activeSearchMatchIndex + 1) + "/" + readerRoot.searchMatches.length
                            color: readerRoot.theme.onSurfaceVariant
                            font.pixelSize: 11
                            anchors.verticalCenter: parent.verticalCenter
                        }
                        Rectangle {
                            width: 24; height: 24; radius: 12
                            color: readerRoot.theme.surfaceLow
                            M3Icon { anchors.centerIn: parent; name: "chevronLeft"; iconColor: readerRoot.theme.onSurface; width: 13; height: 13 }
                            MouseArea { anchors.fill: parent; onClicked: readerRoot.jumpToSearchMatch(readerRoot.activeSearchMatchIndex - 1) }
                        }
                        Rectangle {
                            width: 24; height: 24; radius: 12
                            color: readerRoot.theme.surfaceLow
                            M3Icon { anchors.centerIn: parent; name: "chevronRight"; iconColor: readerRoot.theme.onSurface; width: 13; height: 13 }
                            MouseArea { anchors.fill: parent; onClicked: readerRoot.jumpToSearchMatch(readerRoot.activeSearchMatchIndex + 1) }
                        }
                    }
                }

                ListView {
                    visible: readerRoot.searchMatches.length > 0
                    Layout.fillWidth: true
                    Layout.preferredHeight: Math.min(168, contentHeight)
                    clip: true
                    spacing: 6
                    model: readerRoot.searchMatches

                    delegate: Rectangle {
                        required property var modelData
                        required property int index
                        width: ListView.view.width
                        implicitHeight: matchCol.implicitHeight + 14
                        radius: 14
                        color: index === readerRoot.activeSearchMatchIndex ? readerRoot.theme.primaryContainer : readerRoot.theme.surfaceLow
                        border.width: 1
                        border.color: index === readerRoot.activeSearchMatchIndex ? readerRoot.theme.primary : readerRoot.theme.outlineVariant

                        ColumnLayout {
                            id: matchCol
                            anchors.fill: parent
                            anchors.margins: 7
                            spacing: 2

                            RowLayout {
                                Layout.fillWidth: true
                                Text {
                                    text: qsTr("Page %1").arg(modelData.pageNumber)
                                    color: readerRoot.theme.onSurface
                                    font.pixelSize: 11
                                    font.weight: Font.DemiBold
                                    Layout.fillWidth: true
                                }
                                Text {
                                    text: "×" + modelData.occurrences
                                    color: readerRoot.theme.primary
                                    font.pixelSize: 11
                                    font.weight: Font.DemiBold
                                }
                            }
                            Text {
                                Layout.fillWidth: true
                                text: modelData.snippet
                                color: readerRoot.theme.onSurfaceVariant
                                font.pixelSize: 11
                                elide: Text.ElideRight
                                maximumLineCount: 2
                                wrapMode: Text.WordWrap
                            }
                        }

                        MouseArea {
                            anchors.fill: parent
                            cursorShape: Qt.PointingHandCursor
                            onClicked: readerRoot.jumpToSearchMatch(index)
                        }
                    }
                }
            }

            Rectangle {
                Layout.fillWidth: true
                height: 1
                color: readerRoot.theme.outlineVariant
                opacity: 0.5
            }

            // Page Slider Directly Below Search Box
            ColumnLayout {
                Layout.fillWidth: true
                spacing: 4

                RowLayout {
                    Layout.fillWidth: true
                    Text {
                        text: qsTr("Page Slider")
                        color: readerRoot.theme.onSurface
                        font.pixelSize: 12
                        font.weight: Font.DemiBold
                        Layout.fillWidth: true
                    }
                    Text {
                        text: qsTr("Page %1 of %2").arg(readerRoot.currentPage + 1).arg(readerRoot.totalPageCount)
                        color: readerRoot.theme.primary
                        font.pixelSize: 12
                        font.weight: Font.DemiBold
                    }
                }

                Slider {
                    id: submenuPageSlider
                    Layout.fillWidth: true
                    from: 1
                    to: Math.max(1, readerRoot.totalPageCount)
                    stepSize: 1
                    value: Math.min(Math.max(1, readerRoot.totalPageCount), readerRoot.currentPage + 1)
                    onMoved: readerRoot.jumpToPageDirect(Math.round(value) - 1)
                }

                RowLayout {
                    Layout.fillWidth: true
                    Text {
                        text: qsTr("Page 1")
                        color: readerRoot.theme.onSurfaceVariant
                        font.pixelSize: 10
                    }
                    Item { Layout.fillWidth: true }
                    Text {
                        text: qsTr("Page %1").arg(readerRoot.totalPageCount)
                        color: readerRoot.theme.onSurfaceVariant
                        font.pixelSize: 10
                    }
                }
            }
        }
    }

    ColumnLayout {
        anchors.fill: parent
        spacing: 0

        // Reader Top Bar
        Rectangle {
            Layout.fillWidth: true
            implicitHeight: 56
            color: readerRoot.theme.surface

            RowLayout {
                anchors.fill: parent
                anchors.leftMargin: 8
                anchors.rightMargin: 8
                spacing: 8

                Rectangle {
                    width: 44
                    height: 44
                    radius: 22
                    color: backArea.pressed ? readerRoot.theme.surfaceHigh : "transparent"

                    M3Icon {
                        anchors.centerIn: parent
                        name: "arrowLeft"
                        iconColor: readerRoot.theme.onSurface
                    }

                    MouseArea {
                        id: backArea
                        anchors.fill: parent
                        onClicked: readerRoot.backRequested()
                    }
                }

                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 1

                    Text {
                        text: readerRoot.book ? readerRoot.book.title : qsTr("Reader")
                        color: readerRoot.theme.onSurface
                        font.pixelSize: 15
                        font.weight: Font.DemiBold
                        elide: Text.ElideRight
                        Layout.fillWidth: true
                    }

                    Text {
                        text: qsTr("Page %1 of %2").arg(readerRoot.currentPage + 1).arg(readerRoot.totalPageCount)
                            + (readerRoot.useDirectPdf ? qsTr(" · Direct PDF") : "")
                        color: readerRoot.theme.onSurfaceVariant
                        font.pixelSize: 11
                    }
                }

                // Large screen: small inline search text box (Enter triggers word search)
                Rectangle {
                    visible: readerRoot.width >= 680
                    implicitWidth: 210
                    implicitHeight: 38
                    radius: 19
                    color: readerRoot.theme.surfaceLow
                    border.width: 1
                    border.color: headerSearchField.activeFocus ? readerRoot.theme.primary : readerRoot.theme.outlineVariant

                    RowLayout {
                        anchors.fill: parent
                        anchors.leftMargin: 6
                        anchors.rightMargin: 8
                        spacing: 4

                        Rectangle {
                            width: 28
                            height: 28
                            radius: 14
                            color: headerSearchIconArea.pressed ? readerRoot.theme.surfaceHigh : "transparent"
                            M3Icon {
                                anchors.centerIn: parent
                                name: "search"
                                iconColor: readerRoot.theme.onSurfaceVariant
                                width: 16
                                height: 16
                            }
                            MouseArea {
                                id: headerSearchIconArea
                                anchors.fill: parent
                                cursorShape: Qt.PointingHandCursor
                                onClicked: searchMenuPopup.visible ? searchMenuPopup.close() : readerRoot.openSearchMenu()
                            }
                        }

                        TextInput {
                            id: headerSearchField
                            Layout.fillWidth: true
                            text: readerRoot.searchQuery
                            color: readerRoot.theme.onSurface
                            font.pixelSize: 12
                            verticalAlignment: TextInput.AlignVCenter
                            clip: true
                            selectByMouse: true
                            onTextEdited: readerRoot.searchQuery = text
                            onAccepted: readerRoot.runBookSearch(text)

                            Text {
                                anchors.fill: parent
                                verticalAlignment: Text.AlignVCenter
                                text: qsTr("Search word…")
                                color: readerRoot.theme.onSurfaceVariant
                                opacity: 0.72
                                font.pixelSize: 12
                                visible: headerSearchField.text.length === 0
                            }
                        }

                        Rectangle {
                            visible: readerRoot.searchQuery.length > 0
                            width: 20
                            height: 20
                            radius: 10
                            color: clearHeaderSearchArea.pressed ? readerRoot.theme.surfaceHigh : "transparent"
                            M3Icon {
                                anchors.centerIn: parent
                                name: "close"
                                iconColor: readerRoot.theme.onSurfaceVariant
                                width: 12
                                height: 12
                            }
                            MouseArea {
                                id: clearHeaderSearchArea
                                anchors.fill: parent
                                onClicked: {
                                    readerRoot.searchQuery = ""
                                    readerRoot.submittedSearchQuery = ""
                                    readerRoot.searchMatches = []
                                    readerRoot.activeSearchMatchIndex = 0
                                }
                            }
                        }
                    }
                }

                // Phone / small screen: icon-only search button that opens search + page slider submenu
                Rectangle {
                    visible: readerRoot.width < 680
                    width: 44
                    height: 44
                    radius: 22
                    color: searchMenuPopup.visible
                        ? readerRoot.theme.secondaryContainer
                        : (searchIconArea.pressed ? readerRoot.theme.surfaceHigh : "transparent")

                    M3Icon {
                        anchors.centerIn: parent
                        name: "search"
                        iconColor: searchMenuPopup.visible
                            ? readerRoot.theme.onSecondaryContainer
                            : readerRoot.theme.onSurfaceVariant
                    }

                    MouseArea {
                        id: searchIconArea
                        anchors.fill: parent
                        onClicked: searchMenuPopup.visible ? searchMenuPopup.close() : readerRoot.openSearchMenu()
                    }
                }

                // Bookmark Icon right next to Search: click toggles page bookmark, long-press opens floating bookmarks popup
                Rectangle {
                    width: 44
                    height: 44
                    radius: 22
                    color: bookmarksPopup.visible
                        ? readerRoot.theme.secondaryContainer
                        : (readerRoot.isCurrentPageBookmarked
                            ? readerRoot.theme.primaryContainer
                            : (bookmarkIconArea.pressed ? readerRoot.theme.surfaceHigh : "transparent"))

                    M3Icon {
                        anchors.centerIn: parent
                        name: readerRoot.isCurrentPageBookmarked ? "bookmarkFilled" : "bookmark"
                        iconColor: bookmarksPopup.visible
                            ? readerRoot.theme.onSecondaryContainer
                            : (readerRoot.isCurrentPageBookmarked
                                ? readerRoot.theme.onPrimaryContainer
                                : readerRoot.theme.onSurfaceVariant)
                    }

                    MouseArea {
                        id: bookmarkIconArea
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        pressAndHoldInterval: 420
                        property bool longPressed: false

                        onPressed: longPressed = false
                        onPressAndHold: {
                            longPressed = true
                            readerRoot.openBookmarksPopup()
                        }
                        onClicked: {
                            if (longPressed) {
                                longPressed = false
                                return
                            }
                            if (readerRoot.book && readerRoot.book.bookId) {
                                bookManager.toggleBookmark(readerRoot.book.bookId, readerRoot.currentPage)
                            }
                        }
                    }
                }
            }

            Rectangle {
                anchors.left: parent.left
                anchors.right: parent.right
                anchors.bottom: parent.bottom
                height: 1
                color: readerRoot.theme.outlineVariant
                opacity: 0.6
            }
        }

        // Reading Canvas Stage
        Item {
            id: stage
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true

            Item {
                id: spreadBox
                anchors.fill: parent
                anchors.margins: readerRoot.width < 640 ? 10 : 22
                z: 1

                transform: [
                    Translate {
                        id: swipeTranslate
                        x: readerRoot.swipeOffsetX

                        Behavior on x {
                            enabled: !swipeHandler.active && !readerRoot.pageAnimRunning && !readerRoot.grabPending
                            NumberAnimation { duration: 190; easing.type: Easing.OutCubic }
                        }
                    },
                    Translate {
                        id: animTranslate
                        x: 0
                    },
                    Rotation {
                        id: pageRotation
                        origin.x: 0
                        origin.y: spreadBox.height / 2
                        axis { x: 0; y: 1; z: 0 }
                        angle: 0
                    },
                    Scale {
                        id: pageScale
                        origin.x: spreadBox.width / 2
                        origin.y: spreadBox.height / 2
                        xScale: 1.0
                        yScale: 1.0
                    }
                ]

                // Trailing paper-curl edge shadow during reverse (prev) 3D curl
                Rectangle {
                    id: incomingCurlShadow
                    z: 20
                    anchors.top: parent.top
                    anchors.bottom: parent.bottom
                    anchors.left: parent.right
                    width: 32
                    opacity: 0.0
                    visible: opacity > 0.01
                    gradient: Gradient {
                        orientation: Gradient.Horizontal
                        GradientStop { position: 0.0; color: "#66000000" }
                        GradientStop { position: 0.45; color: "#22000000" }
                        GradientStop { position: 1.0; color: "#00000000" }
                    }
                }

                DragHandler {
                    id: swipeHandler
                    // In Direct PDF mode: when UNLOCKED, 1-finger drag pans the page; when LOCKED, swipe turns pages cleanly!
                    enabled: readerRoot.settings.swipePageTurnEnabled && (!readerRoot.useDirectPdf || readerRoot.pdfPositionLocked)
                    target: null
                    yAxis.enabled: false
                    onTranslationChanged: {
                        if (active) {
                            var tx = translation.x
                            var maxIdx = Math.max(0, readerRoot.totalPageCount - 1)
                            var atStartBoundary = (tx > 0 && readerRoot.currentPage <= 0)
                            var atEndBoundary = (tx < 0 && readerRoot.currentPage >= maxIdx)
                            if (atStartBoundary || atEndBoundary) {
                                readerRoot.swipeOffsetX = Math.max(-spreadBox.width * 0.16, Math.min(spreadBox.width * 0.16, tx * 0.28))
                            } else {
                                readerRoot.swipeOffsetX = Math.max(-spreadBox.width * 0.88, Math.min(spreadBox.width * 0.88, tx))
                            }
                        }
                    }
                    onActiveChanged: {
                        if (active) {
                            if (readerRoot.pageAnimRunning) {
                                readerRoot.finishPageAnimation()
                            }
                            return
                        }
                        var offset = readerRoot.swipeOffsetX
                        var threshold = Math.min(84, spreadBox.width * 0.18)
                        var step = readerRoot.twoPageMode ? 2 : 1
                        var delta = 0
                        if (offset < -threshold) {
                            delta = step
                        } else if (offset > threshold) {
                            delta = -step
                        }

                        var maxIdx = Math.max(0, readerRoot.totalPageCount - 1)
                        var next = Math.max(0, Math.min(maxIdx, readerRoot.currentPage + delta))
                        if (delta !== 0 && next !== readerRoot.currentPage) {
                            // Keep swipeOffsetX at current dragged offset so the turn animation starts right here
                            readerRoot.grabPending = true
                            readerRoot.stepPage(delta, offset)
                        } else {
                            // Spring back smoothly to resting position via Behavior on x
                            readerRoot.swipeOffsetX = 0
                        }
                    }
                }

                RowLayout {
                    anchors.fill: parent
                    spacing: readerRoot.twoPageMode ? 12 : 0

                    // Page 1 (single page or left spread)
                    Rectangle {
                        id: leftCard
                        Layout.fillWidth: true
                        Layout.fillHeight: true
                        radius: readerRoot.useDirectPdf ? 14 : 20
                        color: readerRoot.useDirectPdf ? "#ffffff" : readerRoot.theme.paperBackground
                        border.width: 1
                        border.color: readerRoot.theme.paperBorder
                        clip: true

                        transform: Rotation {
                            id: leftCardFlipRot
                            origin.x: leftCard.width
                            origin.y: leftCard.height / 2
                            axis { x: 0; y: 1; z: 0 }
                            angle: 0
                        }

                        // Direct PDF interactive viewport (pinch-to-zoom + drag-to-position + lock across all pages)
                        Item {
                            id: leftPdfViewport
                            visible: readerRoot.useDirectPdf
                            anchors.fill: parent
                            anchors.margins: 4
                            clip: true

                            Image {
                                id: leftPdfImage
                                readonly property real imgAspect: (implicitWidth > 0 && implicitHeight > 0)
                                    ? (implicitWidth / implicitHeight)
                                    : 0.707
                                readonly property real fitWidth: (leftPdfViewport.width / Math.max(1, leftPdfViewport.height) > imgAspect)
                                    ? (leftPdfViewport.height * imgAspect)
                                    : leftPdfViewport.width
                                width: Math.max(1, Math.round(fitWidth * readerRoot.effectivePdfZoom))
                                height: Math.max(1, Math.round(width / imgAspect))
                                x: Math.round((leftPdfViewport.width - width) / 2 + readerRoot.pdfPanX * leftPdfViewport.width)
                                y: Math.round((leftPdfViewport.height - height) / 2 + readerRoot.pdfPanY * leftPdfViewport.height)
                                fillMode: Image.PreserveAspectFit
                                asynchronous: true
                                cache: true
                                smooth: true
                                mipmap: true
                                source: readerRoot.useDirectPdf
                                    ? readerRoot.pdfImageUrl(readerRoot.currentPage, leftPdfViewport.width)
                                    : ""
                            }

                            PinchHandler {
                                id: leftPdfPinch
                                enabled: readerRoot.useDirectPdf && !readerRoot.pdfPositionLocked
                                target: null
                                minimumScale: 0.25
                                maximumScale: 4.0
                                property real startZoom: 1.0
                                property real lastTargetZoom: 1.0
                                property real startPanX: 0.0
                                property real startPanY: 0.0

                                onActiveChanged: {
                                    if (active) {
                                        startZoom = readerRoot.zoomFactor
                                        lastTargetZoom = startZoom
                                        startPanX = readerRoot.pdfPanX
                                        startPanY = readerRoot.pdfPanY
                                        readerRoot.livePinchScale = 1.0
                                    } else {
                                        var committed = Math.max(0.75, Math.min(3.0, Math.round(lastTargetZoom * 20) / 20))
                                        readerRoot.livePinchScale = 1.0
                                        readerRoot.setZoom(committed)
                                    }
                                }

                                onActiveScaleChanged: {
                                    if (!active) return
                                    var targetZ = Math.max(0.75, Math.min(3.0, startZoom * activeScale))
                                    lastTargetZoom = targetZ
                                    readerRoot.livePinchScale = targetZ / Math.max(0.01, readerRoot.zoomFactor)
                                    var w = Math.max(1, leftPdfViewport.width)
                                    var h = Math.max(1, leftPdfViewport.height)
                                    var focalX = (centroid.position.x / w) - 0.5
                                    var focalY = (centroid.position.y / h) - 0.5
                                    var ratio = targetZ / Math.max(0.1, startZoom)
                                    var nextX = focalX - (focalX - startPanX) * ratio + (activeTranslation.x / w)
                                    var nextY = focalY - (focalY - startPanY) * ratio + (activeTranslation.y / h)
                                    readerRoot.setPdfPan(nextX, nextY)
                                }

                                onActiveTranslationChanged: {
                                    if (!active) return
                                    var targetZ = Math.max(0.75, Math.min(3.0, startZoom * activeScale))
                                    lastTargetZoom = targetZ
                                    var w = Math.max(1, leftPdfViewport.width)
                                    var h = Math.max(1, leftPdfViewport.height)
                                    var focalX = (centroid.position.x / w) - 0.5
                                    var focalY = (centroid.position.y / h) - 0.5
                                    var ratio = targetZ / Math.max(0.1, startZoom)
                                    var nextX = focalX - (focalX - startPanX) * ratio + (activeTranslation.x / w)
                                    var nextY = focalY - (focalY - startPanY) * ratio + (activeTranslation.y / h)
                                    readerRoot.setPdfPan(nextX, nextY)
                                }
                            }

                            DragHandler {
                                id: leftPdfDrag
                                enabled: readerRoot.useDirectPdf && !readerRoot.pdfPositionLocked
                                target: null
                                maximumPointCount: 1
                                property real startPanX: 0.0
                                property real startPanY: 0.0

                                onActiveChanged: {
                                    if (active) {
                                        startPanX = readerRoot.pdfPanX
                                        startPanY = readerRoot.pdfPanY
                                    }
                                }

                                onTranslationChanged: {
                                    if (!active) return
                                    var w = Math.max(1, leftPdfViewport.width)
                                    var h = Math.max(1, leftPdfViewport.height)
                                    readerRoot.setPdfPan(startPanX + translation.x / w, startPanY + translation.y / h)
                                }
                            }

                            WheelHandler {
                                enabled: readerRoot.useDirectPdf && !readerRoot.pdfPositionLocked
                                acceptedModifiers: Qt.ControlModifier
                                onWheel: function(event) {
                                    readerRoot.setZoom(readerRoot.zoomFactor + (event.angleDelta.y > 0 ? 0.1 : -0.1))
                                }
                            }

                            Text {
                                anchors.centerIn: parent
                                visible: leftPdfImage.status === Image.Loading
                                text: qsTr("Rendering PDF page...")
                                color: "#666666"
                                font.pixelSize: 13
                            }
                        }

                        // Reflowable book text rendering (EPUB, MOBI, or PDF with Direct PDF off)
                        Flickable {
                            visible: !readerRoot.useDirectPdf
                            anchors.fill: parent
                            anchors.margins: readerRoot.marginPx
                            contentWidth: width
                            contentHeight: leftPageText.implicitHeight + 24
                            clip: true

                            Text {
                                id: leftPageText
                                width: parent.width
                                text: readerRoot.currentPage < readerRoot.pageList.length ? readerRoot.pageList[readerRoot.currentPage] : ""
                                color: readerRoot.theme.paperForeground
                                font.family: readerRoot.resolvedFontFamily
                                font.pixelSize: Math.max(11, Math.round(Number(readerRoot.settings.fontSize) * readerRoot.zoomFactor))
                                lineHeight: Number(readerRoot.settings.lineHeight)
                                horizontalAlignment: readerRoot.settings.textAlign === "justify" ? Text.AlignJustify : Text.AlignLeft
                                wrapMode: Text.WordWrap
                            }
                        }
                    }

                    // Page 2 (right spread on wide windows)
                    Rectangle {
                        id: rightCard
                        visible: readerRoot.twoPageMode && (readerRoot.currentPage + 1) < readerRoot.totalPageCount
                        Layout.fillWidth: true
                        Layout.fillHeight: true
                        radius: readerRoot.useDirectPdf ? 14 : 20
                        color: readerRoot.useDirectPdf ? "#ffffff" : readerRoot.theme.paperBackground
                        border.width: 1
                        border.color: readerRoot.theme.paperBorder
                        clip: true

                        transform: Rotation {
                            id: rightCardFlipRot
                            origin.x: 0
                            origin.y: rightCard.height / 2
                            axis { x: 0; y: 1; z: 0 }
                            angle: 0
                        }

                        Item {
                            id: rightPdfViewport
                            visible: readerRoot.useDirectPdf
                            anchors.fill: parent
                            anchors.margins: 4
                            clip: true

                            Image {
                                id: rightPdfImage
                                readonly property real imgAspect: (implicitWidth > 0 && implicitHeight > 0)
                                    ? (implicitWidth / implicitHeight)
                                    : 0.707
                                readonly property real fitWidth: (rightPdfViewport.width / Math.max(1, rightPdfViewport.height) > imgAspect)
                                    ? (rightPdfViewport.height * imgAspect)
                                    : rightPdfViewport.width
                                width: Math.max(1, Math.round(fitWidth * readerRoot.effectivePdfZoom))
                                height: Math.max(1, Math.round(width / imgAspect))
                                x: Math.round((rightPdfViewport.width - width) / 2 + readerRoot.pdfPanX * rightPdfViewport.width)
                                y: Math.round((rightPdfViewport.height - height) / 2 + readerRoot.pdfPanY * rightPdfViewport.height)
                                fillMode: Image.PreserveAspectFit
                                asynchronous: true
                                cache: true
                                smooth: true
                                mipmap: true
                                source: (readerRoot.useDirectPdf && rightCard.visible)
                                    ? readerRoot.pdfImageUrl(readerRoot.currentPage + 1, rightPdfViewport.width)
                                    : ""
                            }

                            PinchHandler {
                                id: rightPdfPinch
                                enabled: readerRoot.useDirectPdf && !readerRoot.pdfPositionLocked
                                target: null
                                minimumScale: 0.25
                                maximumScale: 4.0
                                property real startZoom: 1.0
                                property real lastTargetZoom: 1.0
                                property real startPanX: 0.0
                                property real startPanY: 0.0

                                onActiveChanged: {
                                    if (active) {
                                        startZoom = readerRoot.zoomFactor
                                        lastTargetZoom = startZoom
                                        startPanX = readerRoot.pdfPanX
                                        startPanY = readerRoot.pdfPanY
                                        readerRoot.livePinchScale = 1.0
                                    } else {
                                        var committed = Math.max(0.75, Math.min(3.0, Math.round(lastTargetZoom * 20) / 20))
                                        readerRoot.livePinchScale = 1.0
                                        readerRoot.setZoom(committed)
                                    }
                                }

                                onActiveScaleChanged: {
                                    if (!active) return
                                    var targetZ = Math.max(0.75, Math.min(3.0, startZoom * activeScale))
                                    lastTargetZoom = targetZ
                                    readerRoot.livePinchScale = targetZ / Math.max(0.01, readerRoot.zoomFactor)
                                    var w = Math.max(1, rightPdfViewport.width)
                                    var h = Math.max(1, rightPdfViewport.height)
                                    var focalX = (centroid.position.x / w) - 0.5
                                    var focalY = (centroid.position.y / h) - 0.5
                                    var ratio = targetZ / Math.max(0.1, startZoom)
                                    var nextX = focalX - (focalX - startPanX) * ratio + (activeTranslation.x / w)
                                    var nextY = focalY - (focalY - startPanY) * ratio + (activeTranslation.y / h)
                                    readerRoot.setPdfPan(nextX, nextY)
                                }

                                onActiveTranslationChanged: {
                                    if (!active) return
                                    var targetZ = Math.max(0.75, Math.min(3.0, startZoom * activeScale))
                                    lastTargetZoom = targetZ
                                    var w = Math.max(1, rightPdfViewport.width)
                                    var h = Math.max(1, rightPdfViewport.height)
                                    var focalX = (centroid.position.x / w) - 0.5
                                    var focalY = (centroid.position.y / h) - 0.5
                                    var ratio = targetZ / Math.max(0.1, startZoom)
                                    var nextX = focalX - (focalX - startPanX) * ratio + (activeTranslation.x / w)
                                    var nextY = focalY - (focalY - startPanY) * ratio + (activeTranslation.y / h)
                                    readerRoot.setPdfPan(nextX, nextY)
                                }
                            }

                            DragHandler {
                                id: rightPdfDrag
                                enabled: readerRoot.useDirectPdf && !readerRoot.pdfPositionLocked
                                target: null
                                maximumPointCount: 1
                                property real startPanX: 0.0
                                property real startPanY: 0.0

                                onActiveChanged: {
                                    if (active) {
                                        startPanX = readerRoot.pdfPanX
                                        startPanY = readerRoot.pdfPanY
                                    }
                                }

                                onTranslationChanged: {
                                    if (!active) return
                                    var w = Math.max(1, rightPdfViewport.width)
                                    var h = Math.max(1, rightPdfViewport.height)
                                    readerRoot.setPdfPan(startPanX + translation.x / w, startPanY + translation.y / h)
                                }
                            }

                            WheelHandler {
                                enabled: readerRoot.useDirectPdf && !readerRoot.pdfPositionLocked
                                acceptedModifiers: Qt.ControlModifier
                                onWheel: function(event) {
                                    readerRoot.setZoom(readerRoot.zoomFactor + (event.angleDelta.y > 0 ? 0.1 : -0.1))
                                }
                            }

                            Text {
                                anchors.centerIn: parent
                                visible: rightPdfImage.status === Image.Loading
                                text: qsTr("Rendering PDF page...")
                                color: "#666666"
                                font.pixelSize: 13
                            }
                        }

                        Flickable {
                            visible: !readerRoot.useDirectPdf
                            anchors.fill: parent
                            anchors.margins: readerRoot.marginPx
                            contentWidth: width
                            contentHeight: rightPageText.implicitHeight + 24
                            clip: true

                            Text {
                                id: rightPageText
                                width: parent.width
                                text: (readerRoot.currentPage + 1) < readerRoot.pageList.length ? readerRoot.pageList[readerRoot.currentPage + 1] : ""
                                color: readerRoot.theme.paperForeground
                                font.family: readerRoot.resolvedFontFamily
                                font.pixelSize: Math.max(11, Math.round(Number(readerRoot.settings.fontSize) * readerRoot.zoomFactor))
                                lineHeight: Number(readerRoot.settings.lineHeight)
                                horizontalAlignment: readerRoot.settings.textAlign === "justify" ? Text.AlignJustify : Text.AlignLeft
                                wrapMode: Text.WordWrap
                            }
                        }
                    }
                }
            }

            // Outgoing Page Snapshot Layer (powers true two-layer Curl, Slide, and Crossfade transitions)
            Item {
                id: outgoingOverlay
                anchors.fill: spreadBox
                visible: false
                z: 2

                transform: [
                    Translate {
                        id: outTranslate
                        x: 0
                    },
                    Rotation {
                        id: outRotation
                        origin.x: 0
                        origin.y: outgoingOverlay.height / 2
                        axis { x: 0; y: 1; z: 0 }
                        angle: 0
                    },
                    Scale {
                        id: outScale
                        origin.x: outgoingOverlay.width / 2
                        origin.y: outgoingOverlay.height / 2
                        xScale: 1.0
                        yScale: 1.0
                    }
                ]

                Image {
                    id: outgoingSnapshot
                    anchors.fill: parent
                    fillMode: Image.Stretch
                    smooth: true
                    cache: false
                }

                // Trailing paper-curl edge shadow during forward (next) 3D curl
                Rectangle {
                    id: outgoingCurlShadow
                    anchors.top: parent.top
                    anchors.bottom: parent.bottom
                    anchors.left: parent.right
                    width: 32
                    opacity: 0.0
                    visible: opacity > 0.01
                    gradient: Gradient {
                        orientation: Gradient.Horizontal
                        GradientStop { position: 0.0; color: "#66000000" }
                        GradientStop { position: 0.45; color: "#22000000" }
                        GradientStop { position: 1.0; color: "#00000000" }
                    }
                }
            }

            // Static Base Half Underlay (holds old left/right half while the flipping leaf lands on top)
            Image {
                id: staticUnderHalf
                visible: false
                z: 0
                fillMode: Image.Stretch
                smooth: true
                cache: false
            }

            // Flipping Half-Page Book Leaf Front Face (2-page 3D curl hinged along center spine)
            Item {
                id: bookLeafFront
                visible: false
                z: 4

                transform: Rotation {
                    id: bookLeafFrontRot
                    origin.x: readerRoot.bookFlipForward ? 0 : bookLeafFront.width
                    origin.y: bookLeafFront.height / 2
                    axis { x: 0; y: 1; z: 0 }
                    angle: 0
                }

                Image {
                    id: bookLeafFrontImage
                    anchors.fill: parent
                    fillMode: Image.Stretch
                    smooth: true
                    cache: false
                }

                Rectangle {
                    id: bookLeafFrontShade
                    anchors.fill: parent
                    color: "#000000"
                    opacity: 0.0
                }
            }

            // 1a. 2-Page Spread Half-Page Physical Book-Leaf 3D Curl
            SequentialAnimation {
                id: bookLeafTurnAnim

                // Phase 1: Outgoing half lifts from right (or left) up to 90deg at the center spine
                ParallelAnimation {
                    NumberAnimation {
                        id: leafPhase1Rot
                        target: bookLeafFrontRot
                        property: "angle"
                        duration: 230
                        easing.type: Easing.InQuad
                    }
                    NumberAnimation {
                        id: leafPhase1Shade
                        target: bookLeafFrontShade
                        property: "opacity"
                        from: 0.0
                        to: 0.22
                        duration: 230
                        easing.type: Easing.InQuad
                    }
                }

                // Midpoint at 90deg spine: swap to incoming opposite half standing vertically at spine
                ScriptAction {
                    script: {
                        bookLeafFront.visible = false
                        if (readerRoot.bookFlipForward) {
                            leftCardFlipRot.angle = 90
                            leftCard.opacity = 1.0
                        } else {
                            rightCardFlipRot.angle = -90
                            rightCard.opacity = 1.0
                        }
                    }
                }

                // Phase 2: Incoming opposite half swings down from center spine onto the opposite side
                ParallelAnimation {
                    NumberAnimation {
                        id: leafPhase2LeftRot
                        target: leftCardFlipRot
                        property: "angle"
                        duration: 260
                        easing.type: Easing.OutCubic
                    }
                    NumberAnimation {
                        id: leafPhase2RightRot
                        target: rightCardFlipRot
                        property: "angle"
                        duration: 260
                        easing.type: Easing.OutCubic
                    }
                }

                onFinished: readerRoot.finishPageAnimation()
            }

            // 1b. Single-Page 3D Page Curl Animation (two-layer peel + edge shadow + depth scale)
            ParallelAnimation {
                id: curlTurnAnim
                NumberAnimation { id: curlInMove; target: animTranslate; property: "x"; duration: 380; easing.type: Easing.OutCubic }
                NumberAnimation { id: curlInRot; target: pageRotation; property: "angle"; duration: 380; easing.type: Easing.OutCubic }
                NumberAnimation { id: curlInScaleX; target: pageScale; property: "xScale"; duration: 380; easing.type: Easing.OutCubic }
                NumberAnimation { id: curlInScaleY; target: pageScale; property: "yScale"; duration: 380; easing.type: Easing.OutCubic }
                NumberAnimation { id: curlInOpacity; target: spreadBox; property: "opacity"; duration: 360; easing.type: Easing.OutCubic }
                NumberAnimation { id: curlInShadow; target: incomingCurlShadow; property: "opacity"; duration: 360; easing.type: Easing.OutCubic }

                NumberAnimation { id: curlOutMove; target: outTranslate; property: "x"; duration: 380; easing.type: Easing.OutCubic }
                NumberAnimation { id: curlOutRot; target: outRotation; property: "angle"; duration: 380; easing.type: Easing.OutCubic }
                NumberAnimation { id: curlOutScaleX; target: outScale; property: "xScale"; duration: 380; easing.type: Easing.OutCubic }
                NumberAnimation { id: curlOutScaleY; target: outScale; property: "yScale"; duration: 380; easing.type: Easing.OutCubic }
                NumberAnimation { id: curlOutOpacity; target: outgoingOverlay; property: "opacity"; duration: 380; easing.type: Easing.OutCubic }
                NumberAnimation { id: curlOutShadow; target: outgoingCurlShadow; property: "opacity"; duration: 360; easing.type: Easing.OutCubic }

                onFinished: readerRoot.finishPageAnimation()
            }

            // 2. Smooth Slide Animation (synchronized full-width two-page push)
            ParallelAnimation {
                id: slideTurnAnim
                NumberAnimation { id: slideInAnim; target: animTranslate; property: "x"; duration: 310; easing.type: Easing.OutCubic }
                NumberAnimation { id: slideOutAnim; target: outTranslate; property: "x"; duration: 310; easing.type: Easing.OutCubic }
                onFinished: readerRoot.finishPageAnimation()
            }

            // 3. Crossfade Animation (simultaneous two-layer dissolve continuing from current dragged position)
            ParallelAnimation {
                id: fadeTurnAnim
                NumberAnimation { id: fadeInOpacity; target: spreadBox; property: "opacity"; from: 0.0; to: 1.0; duration: 290; easing.type: Easing.OutCubic }
                NumberAnimation { id: fadeInScaleX; target: pageScale; property: "xScale"; from: 1.015; to: 1.0; duration: 290; easing.type: Easing.OutCubic }
                NumberAnimation { id: fadeInScaleY; target: pageScale; property: "yScale"; from: 1.015; to: 1.0; duration: 290; easing.type: Easing.OutCubic }
                NumberAnimation { id: fadeInMove; target: animTranslate; property: "x"; from: 0; to: 0; duration: 290; easing.type: Easing.OutCubic }
                NumberAnimation { id: fadeOutOpacity; target: outgoingOverlay; property: "opacity"; from: 1.0; to: 0.0; duration: 290; easing.type: Easing.OutCubic }
                NumberAnimation { id: fadeOutScaleX; target: outScale; property: "xScale"; from: 1.0; to: 0.985; duration: 290; easing.type: Easing.OutCubic }
                NumberAnimation { id: fadeOutScaleY; target: outScale; property: "yScale"; from: 1.0; to: 0.985; duration: 290; easing.type: Easing.OutCubic }
                NumberAnimation { id: fadeOutMove; target: outTranslate; property: "x"; from: 0; to: 0; duration: 290; easing.type: Easing.OutCubic }
                onFinished: readerRoot.finishPageAnimation()
            }

            // Warm Amber Night Filter Overlay
            Rectangle {
                anchors.fill: parent
                z: 10
                visible: readerRoot.settings.warmNightFilter
                color: "#ffa83c"
                opacity: 0.14
            }

            // Brightness Dimmer Overlay
            Rectangle {
                anchors.fill: parent
                z: 10
                color: "#000000"
                opacity: Math.max(0, 1.0 - Number(readerRoot.settings.brightness)) * 0.72
            }
        }

        // Bottom Reader Toolbar
        Rectangle {
            Layout.fillWidth: true
            implicitHeight: 62
            color: readerRoot.theme.surface

            Rectangle {
                anchors.left: parent.left
                anchors.right: parent.right
                anchors.top: parent.top
                height: 1
                color: readerRoot.theme.outlineVariant
                opacity: 0.6
            }

            RowLayout {
                anchors.fill: parent
                anchors.leftMargin: 10
                anchors.rightMargin: 10
                spacing: 6

                Rectangle {
                    implicitWidth: hlRow.implicitWidth + 18
                    implicitHeight: 40
                    radius: 20
                    color: readerRoot.theme.surfaceLow
                    Row {
                        id: hlRow
                        anchors.centerIn: parent
                        spacing: 6
                        M3Icon { name: "highlight"; iconColor: readerRoot.theme.onSurface; width: 16; height: 16; anchors.verticalCenter: parent.verticalCenter }
                        Text { visible: readerRoot.width >= 480; text: qsTr("Highlight"); color: readerRoot.theme.onSurface; font.pixelSize: 12; font.weight: Font.Medium; anchors.verticalCenter: parent.verticalCenter }
                    }
                    MouseArea { anchors.fill: parent; onClicked: highlightPopup.open() }
                }

                Rectangle {
                    implicitWidth: noteRow.implicitWidth + 18
                    implicitHeight: 40
                    radius: 20
                    color: readerRoot.theme.surfaceLow
                    Row {
                        id: noteRow
                        anchors.centerIn: parent
                        spacing: 6
                        M3Icon { name: "note"; iconColor: readerRoot.theme.onSurface; width: 16; height: 16; anchors.verticalCenter: parent.verticalCenter }
                        Text { visible: readerRoot.width >= 480; text: qsTr("Note"); color: readerRoot.theme.onSurface; font.pixelSize: 12; font.weight: Font.Medium; anchors.verticalCenter: parent.verticalCenter }
                    }
                    MouseArea { anchors.fill: parent; onClicked: notePopup.open() }
                }

                Rectangle {
                    implicitWidth: 40
                    implicitHeight: 40
                    radius: 20
                    color: brightnessPopup.visible ? readerRoot.theme.secondaryContainer : readerRoot.theme.surfaceLow
                    M3Icon {
                        anchors.centerIn: parent
                        name: "sun"
                        iconColor: brightnessPopup.visible ? readerRoot.theme.onSecondaryContainer : readerRoot.theme.onSurface
                        width: 17
                        height: 17
                    }
                    MouseArea {
                        anchors.fill: parent
                        onClicked: {
                            zoomPopup.close()
                            brightnessPopup.visible ? brightnessPopup.close() : brightnessPopup.open()
                        }
                    }
                }

                // Zoom Button (Bottom Bar)
                Rectangle {
                    id: zoomBtn
                    readonly property bool zoomActive: zoomPopup.visible || Math.abs(readerRoot.effectivePdfZoom - 1.0) > 0.01
                    implicitWidth: zoomRow.implicitWidth + 18
                    implicitHeight: 40
                    radius: 20
                    color: zoomActive ? readerRoot.theme.secondaryContainer : readerRoot.theme.surfaceLow
                    Row {
                        id: zoomRow
                        anchors.centerIn: parent
                        spacing: 5
                        M3Icon {
                            name: "zoom"
                            iconColor: zoomBtn.zoomActive ? readerRoot.theme.onSecondaryContainer : readerRoot.theme.onSurface
                            width: 16
                            height: 16
                            anchors.verticalCenter: parent.verticalCenter
                        }
                        Text {
                            visible: readerRoot.width >= 360
                            text: Math.round(readerRoot.effectivePdfZoom * 100) + "%"
                            color: zoomBtn.zoomActive ? readerRoot.theme.onSecondaryContainer : readerRoot.theme.onSurface
                            font.pixelSize: 12
                            font.weight: zoomBtn.zoomActive ? Font.DemiBold : Font.Medium
                            anchors.verticalCenter: parent.verticalCenter
                        }
                    }
                    MouseArea {
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        onClicked: {
                            brightnessPopup.close()
                            zoomPopup.visible ? zoomPopup.close() : zoomPopup.open()
                        }
                    }
                }

                // Lock Position Button (Direct PDF mode — saves zoom & position for ALL pages)
                Rectangle {
                    id: pdfLockBtn
                    visible: readerRoot.useDirectPdf
                    implicitWidth: pdfLockRow.implicitWidth + 18
                    implicitHeight: 40
                    radius: 20
                    color: readerRoot.pdfPositionLocked ? readerRoot.theme.primaryContainer : readerRoot.theme.surfaceLow
                    border.width: readerRoot.pdfPositionLocked ? 1 : 0
                    border.color: readerRoot.theme.primary

                    Row {
                        id: pdfLockRow
                        anchors.centerIn: parent
                        spacing: 5
                        M3Icon {
                            name: readerRoot.pdfPositionLocked ? "lock" : "unlock"
                            iconColor: readerRoot.pdfPositionLocked ? readerRoot.theme.onPrimaryContainer : readerRoot.theme.onSurface
                            width: 16
                            height: 16
                            anchors.verticalCenter: parent.verticalCenter
                        }
                        Text {
                            visible: readerRoot.width >= 440
                            text: readerRoot.pdfPositionLocked ? qsTr("Locked") : qsTr("Lock")
                            color: readerRoot.pdfPositionLocked ? readerRoot.theme.onPrimaryContainer : readerRoot.theme.onSurface
                            font.pixelSize: 12
                            font.weight: readerRoot.pdfPositionLocked ? Font.DemiBold : Font.Medium
                            anchors.verticalCenter: parent.verticalCenter
                        }
                    }

                    MouseArea {
                        anchors.fill: parent
                        cursorShape: Qt.PointingHandCursor
                        onClicked: readerRoot.togglePdfPositionLock()
                    }
                }

                Item { Layout.fillWidth: true }

                Rectangle {
                    implicitWidth: 42
                    implicitHeight: 40
                    radius: 20
                    color: readerRoot.theme.surfaceLow
                    opacity: readerRoot.currentPage > 0 ? 1.0 : 0.4
                    M3Icon { anchors.centerIn: parent; name: "chevronLeft"; iconColor: readerRoot.theme.onSurface; width: 18; height: 18 }
                    MouseArea {
                        anchors.fill: parent
                        pressAndHoldInterval: 420
                        property bool longPressed: false
                        onPressed: longPressed = false
                        onPressAndHold: {
                            longPressed = true
                            readerRoot.openSearchMenu()
                        }
                        onClicked: {
                            if (longPressed) {
                                longPressed = false
                                return
                            }
                            if (readerRoot.currentPage > 0) {
                                readerRoot.stepPage(readerRoot.twoPageMode ? -2 : -1)
                            }
                        }
                    }
                }

                Rectangle {
                    implicitWidth: 42
                    implicitHeight: 40
                    radius: 20
                    color: readerRoot.theme.primary
                    opacity: (readerRoot.currentPage + (readerRoot.twoPageMode ? 2 : 1)) < readerRoot.totalPageCount ? 1.0 : 0.45
                    M3Icon { anchors.centerIn: parent; name: "chevronRight"; iconColor: readerRoot.theme.onPrimary; width: 18; height: 18 }
                    MouseArea {
                        anchors.fill: parent
                        pressAndHoldInterval: 420
                        property bool longPressed: false
                        onPressed: longPressed = false
                        onPressAndHold: {
                            longPressed = true
                            readerRoot.openSearchMenu()
                        }
                        onClicked: {
                            if (longPressed) {
                                longPressed = false
                                return
                            }
                            if ((readerRoot.currentPage + (readerRoot.twoPageMode ? 2 : 1)) < readerRoot.totalPageCount) {
                                readerRoot.stepPage(readerRoot.twoPageMode ? 2 : 1)
                            }
                        }
                    }
                }
            }
        }
    }
}
