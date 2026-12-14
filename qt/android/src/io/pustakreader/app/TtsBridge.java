package io.pustakreader.app;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

public final class TtsBridge {
    public static final int STATE_IDLE = 0;
    public static final int STATE_GENERATING = 1;
    public static final int STATE_PLAYING = 2;
    public static final int STATE_FINISHED = 3;
    public static final int STATE_ERROR = 4;

    private static TextToSpeech sTts = null;
    private static volatile boolean sInitialized = false;
    private static volatile boolean sInitializing = false;
    private static volatile int sTotalChunks = 0;
    private static volatile int sCompletedChunks = 0;
    private static volatile int sSessionId = 0;
    private static final AtomicInteger sState = new AtomicInteger(STATE_IDLE);
    private static final AtomicReference<String> sLastError = new AtomicReference<>("");

    private static String sPendingText = null;
    private static String sPendingVoiceId = "";
    private static float sPendingRate = 1.0f;

    private static final Handler sMainHandler = new Handler(Looper.getMainLooper());

    private TtsBridge() {}

    private static List<String> discoverInstalledEnginePackages(Context appCtx) {
        Set<String> packages = new LinkedHashSet<>();
        try {
            PackageManager pm = appCtx.getPackageManager();
            if (pm != null) {
                Intent intent = new Intent(TextToSpeech.Engine.INTENT_ACTION_TTS_SERVICE);
                List<ResolveInfo> services = pm.queryIntentServices(intent, 0);
                if (services != null) {
                    for (ResolveInfo info : services) {
                        if (info != null && info.serviceInfo != null && info.serviceInfo.packageName != null) {
                            String pkg = info.serviceInfo.packageName.trim();
                            if (!pkg.isEmpty()) {
                                packages.add(pkg);
                            }
                        }
                    }
                }
            }
        } catch (Exception ignored) {
        }
        return new ArrayList<>(packages);
    }

    private static void shutdownInternal() {
        if (sTts != null) {
            try {
                sTts.stop();
                sTts.shutdown();
            } catch (Exception ignored) {
            }
            sTts = null;
        }
        sInitialized = false;
    }

    public static synchronized void init(final Context context) {
        if (context == null || sInitialized || sInitializing) {
            return;
        }
        sInitializing = true;
        final Context appCtx = context.getApplicationContext();
        final List<String> candidates = new ArrayList<>();
        // First try the OS default engine (null engine package), then fall back to each installed engine explicitly
        candidates.add(null);
        candidates.addAll(discoverInstalledEnginePackages(appCtx));
        tryInitCandidate(appCtx, candidates, 0);
    }

    private static void tryInitCandidate(final Context appCtx, final List<String> candidates, final int index) {
        sMainHandler.post(new Runnable() {
            @Override
            public void run() {
                synchronized (TtsBridge.class) {
                    shutdownInternal();
                    if (index >= candidates.size()) {
                        sInitializing = false;
                        sInitialized = false;
                        sLastError.set("No Android TTS engine found. Install or enable a speech engine in Android Settings → Text-to-speech.");
                        if (sPendingText != null) {
                            sPendingText = null;
                            sState.set(STATE_ERROR);
                        }
                        return;
                    }

                    final String enginePkg = candidates.get(index);
                    TextToSpeech.OnInitListener listener = new TextToSpeech.OnInitListener() {
                        @Override
                        public void onInit(int status) {
                            synchronized (TtsBridge.class) {
                                if (status == TextToSpeech.SUCCESS && sTts != null) {
                                    sInitializing = false;
                                    sInitialized = true;
                                    sLastError.set("");
                                    installListener();
                                    try {
                                        int langRes = sTts.isLanguageAvailable(Locale.getDefault());
                                        if (langRes < TextToSpeech.LANG_AVAILABLE) {
                                            sTts.setLanguage(Locale.US);
                                        }
                                    } catch (Exception ignored) {
                                    }
                                    if (sPendingText != null) {
                                        String txt = sPendingText;
                                        String vid = sPendingVoiceId;
                                        float rt = sPendingRate;
                                        sPendingText = null;
                                        speakChunksInternal(txt, vid, rt);
                                    }
                                } else {
                                    // Try the next installed TTS engine package if default failed
                                    tryInitCandidate(appCtx, candidates, index + 1);
                                }
                            }
                        }
                    };

                    try {
                        if (enginePkg == null || enginePkg.isEmpty()) {
                            sTts = new TextToSpeech(appCtx, listener);
                        } else {
                            sTts = new TextToSpeech(appCtx, listener, enginePkg);
                        }
                    } catch (Exception e) {
                        tryInitCandidate(appCtx, candidates, index + 1);
                    }
                }
            }
        });
    }

    private static void installListener() {
        if (sTts == null) return;
        sTts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override
            public void onStart(String utteranceId) {
                if (!matchesCurrentSession(utteranceId)) return;
                sState.set(STATE_PLAYING);
            }

            @Override
            public void onDone(String utteranceId) {
                if (!matchesCurrentSession(utteranceId)) return;
                sCompletedChunks++;
                if (sCompletedChunks >= sTotalChunks) {
                    sState.set(STATE_FINISHED);
                }
            }

            @Override
            @Deprecated
            public void onError(String utteranceId) {
                if (!matchesCurrentSession(utteranceId)) return;
                sLastError.set("Android offline TTS encountered a playback error.");
                sState.set(STATE_ERROR);
            }

            @Override
            public void onError(String utteranceId, int errorCode) {
                if (!matchesCurrentSession(utteranceId)) return;
                sLastError.set("Android offline TTS error (code " + errorCode + ").");
                sState.set(STATE_ERROR);
            }
        });
    }

    private static boolean matchesCurrentSession(String utteranceId) {
        if (utteranceId == null) return false;
        String prefix = "pustak_" + sSessionId + "_";
        return utteranceId.startsWith(prefix);
    }

    public static boolean isReady() {
        return sInitialized && sTts != null;
    }

    public static int getState() {
        return sState.get();
    }

    public static float getProgress() {
        int total = Math.max(1, sTotalChunks);
        int done = Math.max(0, Math.min(total, sCompletedChunks));
        if (sState.get() == STATE_FINISHED) return 1.0f;
        if (sState.get() == STATE_PLAYING && done == 0) return 0.06f;
        return (float) done / (float) total;
    }

    public static String getLastError() {
        String err = sLastError.get();
        return err != null ? err : "";
    }

    /**
     * Returns newline-separated offline voices only (filters out network-required voices).
     * Each line is formatted as: voiceId|displayName|localeTag
     */
    public static synchronized String listOfflineVoices() {
        if (!sInitialized || sTts == null) {
            return "";
        }
        StringBuilder sb = new StringBuilder();
        try {
            Set<Voice> voices = sTts.getVoices();
            if (voices != null) {
                List<Voice> sorted = new ArrayList<>();
                for (Voice v : voices) {
                    if (v != null && !v.isNetworkConnectionRequired()) {
                        sorted.add(v);
                    }
                }
                for (Voice v : sorted) {
                    String id = v.getName() != null ? v.getName().replace("|", " ") : "";
                    Locale loc = v.getLocale();
                    String langTag = loc != null ? loc.toLanguageTag() : "und";
                    String label = loc != null ? loc.getDisplayName() : id;
                    if (sb.length() > 0) sb.append('\n');
                    sb.append(id).append('|').append(label).append(" (").append(id).append(")|").append(langTag);
                }
            }
        } catch (Exception ignored) {
        }
        return sb.toString();
    }

    public static synchronized void speakChunks(Context context, String joinedChunks, String voiceId, float speechRate) {
        if (!sInitialized || sTts == null) {
            sLastError.set("");
            sPendingText = joinedChunks;
            sPendingVoiceId = voiceId != null ? voiceId : "";
            sPendingRate = speechRate;
            sState.set(STATE_GENERATING);
            init(context);
            return;
        }
        speakChunksInternal(joinedChunks, voiceId, speechRate);
    }

    private static void speakChunksInternal(String joinedChunks, String voiceId, float speechRate) {
        if (sTts == null) {
            sLastError.set("Android offline TTS engine is unavailable.");
            sState.set(STATE_ERROR);
            return;
        }

        sSessionId++;
        final int session = sSessionId;
        sLastError.set("");
        sCompletedChunks = 0;

        float safeRate = Math.max(0.75f, Math.min(2.0f, speechRate));
        sTts.setSpeechRate(safeRate);

        if (voiceId != null && !voiceId.isEmpty()) {
            try {
                Set<Voice> voices = sTts.getVoices();
                if (voices != null) {
                    for (Voice v : voices) {
                        if (v != null && !v.isNetworkConnectionRequired() && voiceId.equals(v.getName())) {
                            sTts.setVoice(v);
                            break;
                        }
                    }
                }
            } catch (Exception ignored) {
            }
        }

        String[] parts = joinedChunks != null ? joinedChunks.split("\u001E") : new String[0];
        List<String> nonEmpty = new ArrayList<>();
        for (String p : parts) {
            if (p != null && !p.trim().isEmpty()) {
                nonEmpty.add(p.trim());
            }
        }

        if (nonEmpty.isEmpty()) {
            sTotalChunks = 0;
            sState.set(STATE_IDLE);
            return;
        }

        sTotalChunks = nonEmpty.size();
        sState.set(STATE_GENERATING);

        Bundle params = new Bundle();
        for (int i = 0; i < nonEmpty.size(); i++) {
            int queueMode = (i == 0) ? TextToSpeech.QUEUE_FLUSH : TextToSpeech.QUEUE_ADD;
            String uid = "pustak_" + session + "_" + i;
            int res = sTts.speak(nonEmpty.get(i), queueMode, params, uid);
            if (res == TextToSpeech.ERROR) {
                sTts.setLanguage(Locale.US);
                res = sTts.speak(nonEmpty.get(i), queueMode, params, uid);
                if (res == TextToSpeech.ERROR) {
                    sInitialized = false;
                    sLastError.set("Android TTS engine could not synthesize speech. Check installed offline voice data in Android TTS settings.");
                    sState.set(STATE_ERROR);
                    return;
                }
            }
        }
    }

    public static synchronized void setSpeechRate(float speechRate) {
        if (sTts != null && sInitialized) {
            float safeRate = Math.max(0.75f, Math.min(2.0f, speechRate));
            sTts.setSpeechRate(safeRate);
        }
    }

    public static synchronized void stop() {
        sSessionId++;
        sPendingText = null;
        sTotalChunks = 0;
        sCompletedChunks = 0;
        sState.set(STATE_IDLE);
        if (sTts != null) {
            try {
                sTts.stop();
            } catch (Exception ignored) {
            }
        }
    }
}
