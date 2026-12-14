package io.pustakreader.app;

import android.content.Context;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;

import java.util.ArrayList;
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

    private TtsBridge() {}

    public static synchronized void init(final Context context) {
        if (context == null || sInitialized || sInitializing) {
            return;
        }
        sInitializing = true;
        final Context appCtx = context.getApplicationContext();
        sTts = new TextToSpeech(appCtx, new TextToSpeech.OnInitListener() {
            @Override
            public void onInit(int status) {
                synchronized (TtsBridge.class) {
                    sInitializing = false;
                    if (status == TextToSpeech.SUCCESS) {
                        sInitialized = true;
                        installListener();
                        if (sPendingText != null) {
                            String txt = sPendingText;
                            String vid = sPendingVoiceId;
                            float rt = sPendingRate;
                            sPendingText = null;
                            speakChunksInternal(txt, vid, rt);
                        }
                    } else {
                        sInitialized = false;
                        sLastError.set("Android offline TTS engine failed to initialize.");
                        sState.set(STATE_ERROR);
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
            sTts.speak(nonEmpty.get(i), queueMode, params, uid);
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
