import QtQuick
import PustakReader

Canvas {
    id: iconCanvas
    property string name: ""
    property color iconColor: ThemeManager.textPrimaryColor
    property real strokeWidth: 1.8

    width: 20
    height: 20

    onNameChanged: requestPaint()
    onIconColorChanged: requestPaint()
    onWidthChanged: requestPaint()
    onHeightChanged: requestPaint()

    onPaint: {
        var ctx = getContext("2d")
        ctx.reset()
        ctx.clearRect(0, 0, width, height)
        var s = Math.min(width, height) / 24.0
        ctx.save()
        ctx.scale(s, s)
        ctx.strokeStyle = iconColor
        ctx.fillStyle = iconColor
        ctx.lineWidth = strokeWidth
        ctx.lineCap = "round"
        ctx.lineJoin = "round"

        if (name === "settings") {
            ctx.beginPath()
            ctx.arc(12, 12, 3.2, 0, Math.PI * 2)
            ctx.stroke()
            for (var i = 0; i < 8; i++) {
                var a = (i * Math.PI) / 4
                var x1 = 12 + Math.cos(a) * 6.2
                var y1 = 12 + Math.sin(a) * 6.2
                var x2 = 12 + Math.cos(a) * 9.0
                var y2 = 12 + Math.sin(a) * 9.0
                ctx.beginPath()
                ctx.moveTo(x1, y1)
                ctx.lineTo(x2, y2)
                ctx.stroke()
            }
            ctx.beginPath()
            ctx.arc(12, 12, 6.4, 0, Math.PI * 2)
            ctx.stroke()
        } else if (name === "search") {
            ctx.beginPath()
            ctx.arc(11, 11, 6.5, 0, Math.PI * 2)
            ctx.stroke()
            ctx.beginPath()
            ctx.moveTo(16, 16)
            ctx.lineTo(20.5, 20.5)
            ctx.stroke()
        } else if (name === "addBook") {
            ctx.beginPath()
            ctx.moveTo(6, 3.5)
            ctx.lineTo(14.5, 3.5)
            ctx.lineTo(18.5, 7.5)
            ctx.lineTo(18.5, 20.5)
            ctx.lineTo(6, 20.5)
            ctx.closePath()
            ctx.stroke()
            ctx.beginPath()
            ctx.moveTo(12, 10)
            ctx.lineTo(12, 16)
            ctx.moveTo(9, 13)
            ctx.lineTo(15, 13)
            ctx.stroke()
        } else if (name === "grid") {
            ctx.strokeRect(4, 4, 6.5, 6.5)
            ctx.strokeRect(13.5, 4, 6.5, 6.5)
            ctx.strokeRect(4, 13.5, 6.5, 6.5)
            ctx.strokeRect(13.5, 13.5, 6.5, 6.5)
        } else if (name === "close") {
            ctx.beginPath()
            ctx.moveTo(6, 6)
            ctx.lineTo(18, 18)
            ctx.moveTo(18, 6)
            ctx.lineTo(6, 18)
            ctx.stroke()
        } else if (name === "arrowLeft") {
            ctx.beginPath()
            ctx.moveTo(19, 12)
            ctx.lineTo(5, 12)
            ctx.moveTo(11, 6)
            ctx.lineTo(5, 12)
            ctx.lineTo(11, 18)
            ctx.stroke()
        } else if (name === "chevronRight") {
            ctx.beginPath()
            ctx.moveTo(9, 6)
            ctx.lineTo(15, 12)
            ctx.lineTo(9, 18)
            ctx.stroke()
        } else if (name === "chevronLeft") {
            ctx.beginPath()
            ctx.moveTo(15, 6)
            ctx.lineTo(9, 12)
            ctx.lineTo(15, 18)
            ctx.stroke()
        } else if (name === "trash") {
            ctx.beginPath()
            ctx.moveTo(4.5, 7)
            ctx.lineTo(19.5, 7)
            ctx.moveTo(9, 7)
            ctx.lineTo(9, 4.5)
            ctx.lineTo(15, 4.5)
            ctx.lineTo(15, 7)
            ctx.moveTo(6.5, 7)
            ctx.lineTo(7.5, 19.5)
            ctx.lineTo(16.5, 19.5)
            ctx.lineTo(17.5, 7)
            ctx.stroke()
        } else if (name === "sun") {
            ctx.beginPath()
            ctx.arc(12, 12, 4, 0, Math.PI * 2)
            ctx.stroke()
            for (var j = 0; j < 8; j++) {
                var ang = (j * Math.PI) / 4
                ctx.beginPath()
                ctx.moveTo(12 + Math.cos(ang) * 6.8, 12 + Math.sin(ang) * 6.8)
                ctx.lineTo(12 + Math.cos(ang) * 9.2, 12 + Math.sin(ang) * 9.2)
                ctx.stroke()
            }
        } else if (name === "moon") {
            ctx.beginPath()
            ctx.arc(12.5, 12, 7.2, 0.35 * Math.PI, 1.65 * Math.PI, false)
            ctx.arc(15.5, 9.8, 5.4, 1.45 * Math.PI, 0.55 * Math.PI, true)
            ctx.closePath()
            ctx.stroke()
        } else if (name === "book") {
            ctx.beginPath()
            ctx.moveTo(4, 5.5)
            ctx.lineTo(11, 5.5)
            ctx.quadraticCurveTo(12, 5.5, 12, 7)
            ctx.lineTo(12, 19)
            ctx.lineTo(4, 17.5)
            ctx.closePath()
            ctx.moveTo(20, 5.5)
            ctx.lineTo(13, 5.5)
            ctx.quadraticCurveTo(12, 5.5, 12, 7)
            ctx.lineTo(12, 19)
            ctx.lineTo(20, 17.5)
            ctx.closePath()
            ctx.stroke()
        } else if (name === "note") {
            ctx.strokeRect(5, 4, 14, 16)
            ctx.beginPath()
            ctx.moveTo(8.5, 9)
            ctx.lineTo(15.5, 9)
            ctx.moveTo(8.5, 12.5)
            ctx.lineTo(15.5, 12.5)
            ctx.moveTo(8.5, 16)
            ctx.lineTo(12.5, 16)
            ctx.stroke()
        } else if (name === "highlight") {
            ctx.beginPath()
            ctx.moveTo(6, 17)
            ctx.lineTo(15.5, 7.5)
            ctx.lineTo(18.5, 10.5)
            ctx.lineTo(9, 20)
            ctx.lineTo(5, 20)
            ctx.closePath()
            ctx.stroke()
        } else if (name === "zoom") {
            ctx.beginPath()
            ctx.arc(10.5, 10.5, 6.2, 0, Math.PI * 2)
            ctx.stroke()
            ctx.beginPath()
            ctx.moveTo(15.2, 15.2)
            ctx.lineTo(20, 20)
            ctx.moveTo(10.5, 7.6)
            ctx.lineTo(10.5, 13.4)
            ctx.moveTo(7.6, 10.5)
            ctx.lineTo(13.4, 10.5)
            ctx.stroke()
        } else if (name === "plus") {
            ctx.beginPath()
            ctx.moveTo(12, 6)
            ctx.lineTo(12, 18)
            ctx.moveTo(6, 12)
            ctx.lineTo(18, 12)
            ctx.stroke()
        } else if (name === "minus") {
            ctx.beginPath()
            ctx.moveTo(6, 12)
            ctx.lineTo(18, 12)
            ctx.stroke()
        } else if (name === "lock" || name === "unlock") {
            // Standard Android Material padlock body (rounded rectangle: x=5, y=10.5, w=14, h=10.5, r=2.2)
            var bx = 5.0, by = 10.5, bw = 14.0, bh = 10.5, br = 2.2
            ctx.beginPath()
            ctx.moveTo(bx + br, by)
            ctx.lineTo(bx + bw - br, by)
            ctx.quadraticCurveTo(bx + bw, by, bx + bw, by + br)
            ctx.lineTo(bx + bw, by + bh - br)
            ctx.quadraticCurveTo(bx + bw, by + bh, bx + bw - br, by + bh)
            ctx.lineTo(bx + br, by + bh)
            ctx.quadraticCurveTo(bx, by + bh, bx, by + bh - br)
            ctx.lineTo(bx, by + br)
            ctx.quadraticCurveTo(bx, by, bx + br, by)
            ctx.closePath()
            ctx.stroke()

            // Classic tall U-shaped padlock shackle (closed for lock, lifted open on right for unlock)
            ctx.beginPath()
            ctx.moveTo(8.5, 10.5)
            ctx.lineTo(8.5, 7.0)
            if (name === "lock") {
                ctx.arc(12.0, 7.0, 3.5, Math.PI, Math.PI * 2.0, false)
                ctx.lineTo(15.5, 10.5)
            } else {
                ctx.arc(12.0, 7.0, 3.5, Math.PI, Math.PI * 1.82, false)
            }
            ctx.stroke()

            // Centered Android padlock keyhole (dot + short slot)
            ctx.beginPath()
            ctx.arc(12.0, 15.0, 1.35, 0, Math.PI * 2.0)
            ctx.fill()
            ctx.beginPath()
            ctx.moveTo(12.0, 15.8)
            ctx.lineTo(12.0, 17.7)
            ctx.stroke()
        } else if (name === "bookmark" || name === "bookmarkFilled") {
            ctx.beginPath()
            ctx.moveTo(7.2, 4.0)
            ctx.lineTo(16.8, 4.0)
            ctx.quadraticCurveTo(18.0, 4.0, 18.0, 5.2)
            ctx.lineTo(18.0, 20.0)
            ctx.lineTo(12.0, 16.0)
            ctx.lineTo(6.0, 20.0)
            ctx.lineTo(6.0, 5.2)
            ctx.quadraticCurveTo(6.0, 4.0, 7.2, 4.0)
            ctx.closePath()
            if (name === "bookmarkFilled") {
                ctx.fill()
            }
            ctx.stroke()
        } else if (name === "edit") {
            ctx.beginPath()
            ctx.moveTo(4.5, 19.5)
            ctx.lineTo(8.2, 18.6)
            ctx.lineTo(18.8, 8.0)
            ctx.quadraticCurveTo(19.6, 7.2, 18.8, 6.4)
            ctx.lineTo(17.6, 5.2)
            ctx.quadraticCurveTo(16.8, 4.4, 16.0, 5.2)
            ctx.lineTo(5.4, 15.8)
            ctx.closePath()
            ctx.stroke()
            ctx.beginPath()
            ctx.moveTo(14.0, 7.2)
            ctx.lineTo(16.8, 10.0)
            ctx.stroke()
        } else if (name === "check") {
            ctx.beginPath()
            ctx.moveTo(5.0, 12.5)
            ctx.lineTo(9.8, 17.2)
            ctx.lineTo(19.0, 7.2)
            ctx.stroke()
        } else if (name === "volume") {
            ctx.beginPath()
            ctx.moveTo(4.0, 9.5)
            ctx.lineTo(8.5, 9.5)
            ctx.lineTo(13.0, 5.5)
            ctx.lineTo(13.0, 18.5)
            ctx.lineTo(8.5, 14.5)
            ctx.lineTo(4.0, 14.5)
            ctx.closePath()
            ctx.stroke()
            ctx.beginPath()
            ctx.arc(13.5, 12.0, 3.6, -0.35 * Math.PI, 0.35 * Math.PI, false)
            ctx.stroke()
            ctx.beginPath()
            ctx.arc(13.5, 12.0, 6.8, -0.38 * Math.PI, 0.38 * Math.PI, false)
            ctx.stroke()
        } else if (name === "play") {
            ctx.beginPath()
            ctx.moveTo(7.5, 5.5)
            ctx.lineTo(18.5, 12.0)
            ctx.lineTo(7.5, 18.5)
            ctx.closePath()
            ctx.fill()
        } else if (name === "stop") {
            ctx.fillRect(6.5, 6.5, 11.0, 11.0)
        } else if (name === "shield") {
            ctx.beginPath()
            ctx.moveTo(12.0, 3.5)
            ctx.lineTo(19.0, 6.5)
            ctx.lineTo(19.0, 12.0)
            ctx.quadraticCurveTo(19.0, 17.8, 12.0, 20.5)
            ctx.quadraticCurveTo(5.0, 17.8, 5.0, 12.0)
            ctx.lineTo(5.0, 6.5)
            ctx.closePath()
            ctx.stroke()
            ctx.beginPath()
            ctx.moveTo(8.8, 12.2)
            ctx.lineTo(11.1, 14.5)
            ctx.lineTo(15.5, 9.8)
            ctx.stroke()
        } else if (name === "download") {
            ctx.beginPath()
            ctx.moveTo(12.0, 4.0)
            ctx.lineTo(12.0, 14.5)
            ctx.moveTo(8.0, 10.8)
            ctx.lineTo(12.0, 14.8)
            ctx.lineTo(16.0, 10.8)
            ctx.moveTo(5.0, 16.5)
            ctx.lineTo(5.0, 19.0)
            ctx.lineTo(19.0, 19.0)
            ctx.lineTo(19.0, 16.5)
            ctx.stroke()
        }
        ctx.restore()
    }
}
