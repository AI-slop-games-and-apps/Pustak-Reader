package io.pustakreader.app;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.pdf.PdfRenderer;
import android.os.ParcelFileDescriptor;

import java.io.ByteArrayOutputStream;
import java.io.File;

public final class PdfRenderBridge {
    private static String sCachedPath = null;
    private static ParcelFileDescriptor sCachedPfd = null;
    private static PdfRenderer sCachedRenderer = null;

    private PdfRenderBridge() {}

    private static synchronized PdfRenderer openRenderer(String path) throws Exception {
        if (path == null || path.isEmpty()) {
            return null;
        }
        if (sCachedRenderer != null && path.equals(sCachedPath)) {
            return sCachedRenderer;
        }
        closeCached();
        File file = new File(path);
        if (!file.exists() || !file.canRead()) {
            return null;
        }
        ParcelFileDescriptor pfd = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY);
        PdfRenderer renderer = new PdfRenderer(pfd);
        sCachedPath = path;
        sCachedPfd = pfd;
        sCachedRenderer = renderer;
        return renderer;
    }

    private static synchronized void closeCached() {
        if (sCachedRenderer != null) {
            try {
                sCachedRenderer.close();
            } catch (Exception ignored) {
            }
            sCachedRenderer = null;
        }
        if (sCachedPfd != null) {
            try {
                sCachedPfd.close();
            } catch (Exception ignored) {
            }
            sCachedPfd = null;
        }
        sCachedPath = null;
    }

    public static synchronized int getPageCount(String path) {
        try {
            PdfRenderer renderer = openRenderer(path);
            return renderer != null ? renderer.getPageCount() : 0;
        } catch (Exception e) {
            closeCached();
            return 0;
        }
    }

    public static synchronized byte[] renderPagePng(String path, int pageIndex, int targetWidth) {
        PdfRenderer.Page page = null;
        Bitmap bitmap = null;
        try {
            PdfRenderer renderer = openRenderer(path);
            if (renderer == null || pageIndex < 0 || pageIndex >= renderer.getPageCount()) {
                return null;
            }
            page = renderer.openPage(pageIndex);
            int pageW = Math.max(1, page.getWidth());
            int pageH = Math.max(1, page.getHeight());

            int outW = Math.max(240, Math.min(2400, targetWidth));
            int outH = Math.max(240, Math.round((float) outW * ((float) pageH / (float) pageW)));
            if (outH > 3600) {
                float scale = 3600.0f / (float) outH;
                outH = 3600;
                outW = Math.max(240, Math.round(outW * scale));
            }

            bitmap = Bitmap.createBitmap(outW, outH, Bitmap.Config.ARGB_8888);
            Canvas canvas = new Canvas(bitmap);
            canvas.drawColor(Color.WHITE);
            page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);

            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            bitmap.compress(Bitmap.CompressFormat.PNG, 100, baos);
            return baos.toByteArray();
        } catch (Exception e) {
            closeCached();
            return null;
        } finally {
            if (page != null) {
                try {
                    page.close();
                } catch (Exception ignored) {
                }
            }
            if (bitmap != null) {
                bitmap.recycle();
            }
        }
    }
}
