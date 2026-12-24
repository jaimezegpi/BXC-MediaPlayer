package cl.bxc.mediaplayer.media;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.annotation.OptIn;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.Format;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.PlaybackParameters;
import androidx.media3.common.Player;
import androidx.media3.common.audio.AudioProcessor;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.audio.AudioSink;
import androidx.media3.exoplayer.audio.DefaultAudioSink;
import androidx.media3.exoplayer.audio.TeeAudioProcessor;
import androidx.media3.session.CommandButton;
import androidx.media3.session.MediaSession;
import androidx.media3.session.MediaSessionService;
import androidx.media3.session.SessionCommand;
import androidx.media3.session.SessionCommands;
import androidx.media3.session.SessionResult;

import com.google.common.util.concurrent.Futures;
import com.google.common.util.concurrent.ListenableFuture;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Native playback engine of BXC-MediaPlayer.
 *
 * A Media3 MediaSessionService owning an ExoPlayer. It provides:
 * foreground service + media notification, lock-screen and Bluetooth /
 * headset controls (MediaSession), audio focus (calls, other apps),
 * "becoming noisy" (headphones unplugged), CPU wake lock while playing with
 * the screen off, state persistence and playback resumption.
 *
 * Playback never depends on the WebView: JavaScript only sends commands and
 * receives events.
 *
 * BXC-MediaPlayer — Creado por BXC Jaime A. Zegpi B.
 */
@OptIn(markerClass = UnstableApi.class)
public class PlaybackService extends MediaSessionService {

    public static final String ACTION_TOGGLE = "cl.bxc.mediaplayer.action.TOGGLE";
    public static final String ACTION_PLAY = "cl.bxc.mediaplayer.action.PLAY";
    public static final String ACTION_PAUSE = "cl.bxc.mediaplayer.action.PAUSE";
    public static final String ACTION_NEXT = "cl.bxc.mediaplayer.action.NEXT";
    public static final String ACTION_PREVIOUS = "cl.bxc.mediaplayer.action.PREVIOUS";
    public static final String ACTION_STOP = "cl.bxc.mediaplayer.action.STOP";
    public static final String ACTION_SEEK = "cl.bxc.mediaplayer.action.SEEK";

    /** "Stop" button of the media notification / lock screen. */
    private static final SessionCommand CMD_STOP = new SessionCommand(ACTION_STOP, Bundle.EMPTY);

    interface EventSink { void onEvent(JSONObject event); }

    static volatile PlaybackService instance;
    static volatile EventSink sink;

    ExoPlayer player;
    private MediaSession session;
    final PcmTapSink tap = new PcmTapSink();
    final BalanceProcessor balance = new BalanceProcessor();
    AudioFx fx;
    private StateStore store;
    private Handler handler;

    /** Metadata for every queue item, in player order (mirrors the ExoPlayer playlist). */
    final List<JSONObject> queueMeta = new ArrayList<>();
    int queueVersion = 0;

    private float userVolume = 1f;
    private float fadeVol = 1f;
    int fadeInMs = 0;
    int fadeOutMs = 0;
    int crossfadeMs = 0;
    private int fadeToken = 0;
    long sleepAt = 0;
    boolean sleepEndOfTrack = false;
    private int consecutiveErrors = 0;
    boolean ticksWanted = true;
    private long lastWidgetUpdate = 0;
    private long lastSave = 0;

    // ------------------------------------------------------------------ lifecycle

    @Override
    public void onCreate() {
        super.onCreate();
        handler = new Handler(Looper.getMainLooper());
        store = new StateStore(this);
        fx = new AudioFx(this);

        SharedPreferences p = store.prefs;
        balance.setBalance(p.getFloat("balance", 0f));
        balance.setPreampDb(p.getFloat("preamp", 0f));
        tap.latencyMs = p.getInt("vizLatency", 180);
        fadeInMs = p.getInt("fadeIn", 0);
        fadeOutMs = p.getInt("fadeOut", 0);
        crossfadeMs = p.getInt("crossfade", 0);

        DefaultRenderersFactory renderers = new DefaultRenderersFactory(this) {
            @Nullable
            @Override
            protected AudioSink buildAudioSink(@NonNull Context context, boolean enableFloatOutput,
                                               boolean enableAudioTrackPlaybackParams) {
                return new DefaultAudioSink.Builder(context)
                        .setAudioProcessors(new AudioProcessor[]{balance, new TeeAudioProcessor(tap)})
                        .setEnableFloatOutput(false)
                        .setEnableAudioTrackPlaybackParams(enableAudioTrackPlaybackParams)
                        .build();
            }
        };

        player = new ExoPlayer.Builder(this, renderers)
                .setAudioAttributes(new AudioAttributes.Builder()
                        .setUsage(C.USAGE_MEDIA)
                        .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
                        .build(), /* handleAudioFocus= */ true)
                .setHandleAudioBecomingNoisy(true)
                .setWakeMode(C.WAKE_MODE_LOCAL)
                .build();
        player.addListener(new PlayerListener());

        Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
        PendingIntent sessionActivity = PendingIntent.getActivity(this, 0,
                launch == null ? new Intent() : launch,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        session = new MediaSession.Builder(this, player)
                .setSessionActivity(sessionActivity)
                .setCallback(new SessionCallback())
                .setCustomLayout(Collections.singletonList(stopButton()))
                .build();

        fx.attach(player.getAudioSessionId());
        restoreState();
        // The app drives the player in-process (no MediaController binds to the service), so the
        // session must be registered explicitly: without this Media3 never posts the media
        // notification nor promotes the service to the foreground.
        addSession(session);
        instance = this;
        handler.post(ticker);
    }

    private CommandButton stopButton() {
        return new CommandButton.Builder()
                .setSessionCommand(CMD_STOP)
                .setIconResId(Res.drawable(this, "bxc_ic_stop"))
                .setDisplayName("Detener")
                .build();
    }

    @Nullable
    @Override
    public MediaSession onGetSession(@NonNull MediaSession.ControllerInfo controllerInfo) {
        return session;
    }

    @Override
    public int onStartCommand(@Nullable Intent intent, int flags, int startId) {
        if (intent != null && intent.getAction() != null
                && intent.getAction().startsWith("cl.bxc.mediaplayer.action.")) {
            handleExternalAction(intent.getAction(), intent.getLongExtra("positionMs", -1));
        }
        return super.onStartCommand(intent, flags, startId);
    }

    @Override
    public void onTaskRemoved(@Nullable Intent rootIntent) {
        saveState(true);
        if (player == null || !player.getPlayWhenReady() || player.getMediaItemCount() == 0) {
            stopSelf();
        }
    }

    @Override
    public void onDestroy() {
        instance = null;
        handler.removeCallbacksAndMessages(null);
        saveState(true);
        if (session != null) session.release();
        if (player != null) player.release();
        fx.release();
        session = null;
        player = null;
        WidgetUpdater.updateAll(this);
        super.onDestroy();
    }

    // ------------------------------------------------------------------ external (widgets, receiver)

    void handleExternalAction(String action, long pos) {
        boolean empty = player.getMediaItemCount() == 0;
        if (empty) {
            // Nothing to play: satisfy the foreground-service contract and stop.
            startTemporaryForeground();
            handler.postDelayed(() -> {
                if (player != null && !player.isPlaying()) {
                    stopForeground(STOP_FOREGROUND_REMOVE);
                    stopSelf();
                }
            }, 300);
            return;
        }
        switch (action) {
            case ACTION_TOGGLE: if (player.isPlaying()) pauseFaded(); else playFaded(); break;
            case ACTION_PLAY: playFaded(); break;
            case ACTION_PAUSE: pauseFaded(); break;
            case ACTION_NEXT: player.seekToNextMediaItem(); ensurePlaying(); break;
            case ACTION_PREVIOUS: player.seekToPrevious(); ensurePlaying(); break;
            case ACTION_STOP: stopPlayback(); break;
            case ACTION_SEEK: if (pos >= 0) player.seekTo(pos); break;
            default: break;
        }
    }

    private void ensurePlaying() {
        if (player.getPlaybackState() == Player.STATE_IDLE) player.prepare();
        if (!player.isPlaying()) playFaded();
    }

    private void startTemporaryForeground() {
        String channel = "bxc_service";
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(channel) == null) {
            nm.createNotificationChannel(new NotificationChannel(channel, "BXC-MediaPlayer",
                    NotificationManager.IMPORTANCE_LOW));
        }
        Notification.Builder b = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(this, channel) : new Notification.Builder(this);
        b.setSmallIcon(Res.drawable(this, "media3_notification_small_icon"))
                .setContentTitle("BXC-MediaPlayer")
                .setContentText("Cola vacía · abre la app para elegir música");
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                startForeground(4711, b.build(),
                        android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            } else {
                startForeground(4711, b.build());
            }
        } catch (Throwable ignored) {}
    }

    // ------------------------------------------------------------------ queue

    static MediaItem toItem(JSONObject o) {
        MediaMetadata.Builder md = new MediaMetadata.Builder()
                .setTitle(o.optString("title", o.optString("name", "")))
                .setArtist(o.optString("artist", ""))
                .setAlbumTitle(o.optString("album", ""))
                .setGenre(o.optString("genre", ""));
        String art = o.optString("artPath", "");
        if (!art.isEmpty() && new File(art).exists()) md.setArtworkUri(Uri.fromFile(new File(art)));
        return new MediaItem.Builder()
                .setMediaId(o.optString("id", o.optString("uri")))
                .setUri(Uri.parse(o.optString("uri")))
                .setMediaMetadata(md.build())
                .build();
    }

    void setQueue(JSONArray items, int start, long posMs, boolean play) {
        queueMeta.clear();
        List<MediaItem> list = new ArrayList<>();
        for (int i = 0; i < items.length(); i++) {
            JSONObject o = items.optJSONObject(i);
            if (o == null || o.optString("uri").isEmpty()) continue;
            queueMeta.add(o);
            list.add(toItem(o));
        }
        consecutiveErrors = 0;
        int s = Math.max(0, Math.min(start, list.size() - 1));
        player.setMediaItems(list, s, Math.max(0, posMs));
        player.prepare();
        queueVersion++;
        saveQueue();
        if (play) playFaded();
        emitState("queue");
    }

    void addItems(JSONArray items, int at) {
        List<MediaItem> list = new ArrayList<>();
        List<JSONObject> metas = new ArrayList<>();
        for (int i = 0; i < items.length(); i++) {
            JSONObject o = items.optJSONObject(i);
            if (o == null || o.optString("uri").isEmpty()) continue;
            metas.add(o);
            list.add(toItem(o));
        }
        int count = player.getMediaItemCount();
        int index = at < 0 || at > count ? count : at;
        player.addMediaItems(index, list);
        queueMeta.addAll(index, metas);
        if (player.getPlaybackState() == Player.STATE_IDLE) player.prepare();
        queueVersion++;
        saveQueue();
        emitState("queue");
    }

    void moveItem(int from, int to) {
        int n = player.getMediaItemCount();
        if (from < 0 || from >= n || to < 0 || to >= n) return;
        player.moveMediaItem(from, to);
        JSONObject m = queueMeta.remove(from);
        queueMeta.add(to, m);
        queueVersion++;
        saveQueue();
        emitState("queue");
    }

    void removeItem(int index) {
        if (index < 0 || index >= player.getMediaItemCount()) return;
        player.removeMediaItem(index);
        queueMeta.remove(index);
        queueVersion++;
        saveQueue();
        emitState("queue");
    }

    JSONArray queueJson() {
        JSONArray a = new JSONArray();
        for (JSONObject o : queueMeta) a.put(o);
        return a;
    }

    // ------------------------------------------------------------------ transport + fades

    void playFaded() {
        if (player.getPlaybackState() == Player.STATE_IDLE) player.prepare();
        if (player.getPlaybackState() == Player.STATE_ENDED) player.seekTo(0, 0);
        if (fadeInMs > 0 && !player.isPlaying()) {
            fadeVol = 0f;
            applyVolume();
            player.play();
            fadeTo(1f, fadeInMs, null);
        } else {
            fadeVol = 1f;
            applyVolume();
            player.play();
        }
    }

    void pauseFaded() {
        if (fadeOutMs > 0 && player.isPlaying()) {
            fadeTo(0f, fadeOutMs, () -> {
                player.pause();
                fadeVol = 1f;
                applyVolume();
            });
        } else {
            player.pause();
        }
    }

    void stopPlayback() {
        fadeToken++; // cancel a running fade
        fadeVol = 1f;
        applyVolume();
        player.pause();
        player.seekTo(0);
        player.stop(); // IDLE keeps the queue and removes the media notification
        saveState(true);
        emitState("stop");
    }

    void setUserVolume(float v) {
        userVolume = Math.max(0f, Math.min(1f, v));
        store.prefs.edit().putFloat("volume", userVolume).apply();
        applyVolume();
    }

    float getUserVolume() { return userVolume; }

    private void applyVolume() {
        if (player != null) player.setVolume(userVolume * fadeVol);
    }

    private void fadeTo(float target, int ms, @Nullable Runnable end) {
        final int token = ++fadeToken;
        final float from = fadeVol;
        final long t0 = System.currentTimeMillis();
        handler.post(new Runnable() {
            @Override public void run() {
                if (token != fadeToken || player == null) return;
                float k = Math.min(1f, (System.currentTimeMillis() - t0) / (float) Math.max(1, ms));
                fadeVol = from + (target - from) * k;
                applyVolume();
                if (k < 1f) handler.postDelayed(this, 30);
                else if (end != null) end.run();
            }
        });
    }

    void setSleepTimer(long ms, boolean endOfTrack) {
        sleepEndOfTrack = endOfTrack;
        sleepAt = ms > 0 ? System.currentTimeMillis() + ms : 0;
        emitState("sleep");
    }

    private void sleepNow() {
        sleepAt = 0;
        sleepEndOfTrack = false;
        fadeTo(0f, 4000, () -> {
            player.pause();
            fadeVol = 1f;
            applyVolume();
            emitState("sleep");
        });
    }

    void setFades(int in, int out, int cross) {
        fadeInMs = Math.max(0, in);
        fadeOutMs = Math.max(0, out);
        crossfadeMs = Math.max(0, cross);
        store.prefs.edit().putInt("fadeIn", fadeInMs).putInt("fadeOut", fadeOutMs)
                .putInt("crossfade", crossfadeMs).apply();
    }

    void setBalance(float b) { balance.setBalance(b); store.prefs.edit().putFloat("balance", b).apply(); }
    void setPreamp(float db) { balance.setPreampDb(db); store.prefs.edit().putFloat("preamp", db).apply(); }
    void setVizLatency(int ms) { tap.latencyMs = ms; store.prefs.edit().putInt("vizLatency", ms).apply(); }

    // ------------------------------------------------------------------ ticker

    private final Runnable ticker = new Runnable() {
        @Override public void run() {
            if (player == null) return;
            long now = System.currentTimeMillis();
            boolean playing = player.isPlaying();
            if (playing) {
                // Fade-through between tracks (documented as "crossfade" approximation).
                if (crossfadeMs > 0 && player.hasNextMediaItem()
                        && player.getRepeatMode() != Player.REPEAT_MODE_ONE) {
                    long dur = player.getDuration();
                    long rem = dur - player.getCurrentPosition();
                    if (dur > crossfadeMs * 2L && rem >= 0 && rem < crossfadeMs) {
                        fadeToken++; // cancel other fades
                        fadeVol = Math.max(0f, rem / (float) crossfadeMs);
                        applyVolume();
                    }
                }
                if (sleepAt > 0 && !sleepEndOfTrack && now >= sleepAt) sleepNow();
                if (ticksWanted) emitState("tick");
                if (now - lastWidgetUpdate > 5000) { persistNowPlaying(); WidgetUpdater.updateAll(PlaybackService.this); lastWidgetUpdate = now; }
                if (now - lastSave > 10000) { saveState(false); lastSave = now; }
            }
            handler.postDelayed(this, crossfadeMs > 0 && playing ? 200 : 1000);
        }
    };

    // ------------------------------------------------------------------ persistence

    private void saveQueue() { store.saveQueue(queueJson()); }

    void saveState(boolean includeQueue) {
        if (player == null) return;
        if (includeQueue) saveQueue();
        store.prefs.edit()
                .putInt("index", player.getCurrentMediaItemIndex())
                .putLong("position", Math.max(0, player.getCurrentPosition()))
                .putBoolean("shuffle", player.getShuffleModeEnabled())
                .putInt("repeat", player.getRepeatMode())
                .putFloat("speed", player.getPlaybackParameters().speed)
                .apply();
        persistNowPlaying();
    }

    private void persistNowPlaying() {
        if (player == null) return;
        int i = player.getCurrentMediaItemIndex();
        JSONObject m = i >= 0 && i < queueMeta.size() ? queueMeta.get(i) : new JSONObject();
        store.prefs.edit()
                .putString("np_id", m.optString("id", ""))
                .putString("np_title", m.optString("title", m.optString("name", "")))
                .putString("np_artist", m.optString("artist", ""))
                .putString("np_album", m.optString("album", ""))
                .putString("np_art", m.optString("artPath", ""))
                .putBoolean("np_playing", player.isPlaying())
                .putLong("np_pos", Math.max(0, player.getCurrentPosition()))
                .putLong("np_dur", Math.max(0, player.getDuration()))
                .putLong("np_at", System.currentTimeMillis())
                .putInt("np_index", i)
                .putInt("np_count", player.getMediaItemCount())
                .apply();
    }

    private void restoreState() {
        SharedPreferences p = store.prefs;
        userVolume = p.getFloat("volume", 1f);
        applyVolume();
        player.setShuffleModeEnabled(p.getBoolean("shuffle", false));
        player.setRepeatMode(p.getInt("repeat", Player.REPEAT_MODE_OFF));
        player.setPlaybackParameters(new PlaybackParameters(p.getFloat("speed", 1f)));
        JSONArray q = store.loadQueue();
        if (q.length() == 0) return;
        List<MediaItem> list = new ArrayList<>();
        for (int i = 0; i < q.length(); i++) {
            JSONObject o = q.optJSONObject(i);
            if (o == null) continue;
            queueMeta.add(o);
            list.add(toItem(o));
        }
        int idx = Math.max(0, Math.min(p.getInt("index", 0), list.size() - 1));
        player.setMediaItems(list, idx, p.getLong("position", 0));
        player.prepare();
        queueVersion++;
    }

    // ------------------------------------------------------------------ events

    JSONObject stateJson(String reason) {
        JSONObject o = new JSONObject();
        try {
            o.put("type", "state");
            o.put("reason", reason);
            if (player == null) return o;
            int i = player.getCurrentMediaItemIndex();
            o.put("playing", player.isPlaying());
            o.put("playWhenReady", player.getPlayWhenReady());
            o.put("state", player.getPlaybackState());
            o.put("index", i);
            o.put("count", player.getMediaItemCount());
            o.put("position", Math.max(0, player.getCurrentPosition()));
            long d = player.getDuration();
            o.put("duration", d == C.TIME_UNSET ? 0 : d);
            o.put("buffered", player.getBufferedPosition());
            o.put("shuffle", player.getShuffleModeEnabled());
            o.put("repeat", player.getRepeatMode());
            o.put("speed", player.getPlaybackParameters().speed);
            o.put("volume", userVolume);
            o.put("mediaId", i >= 0 && i < queueMeta.size() ? queueMeta.get(i).optString("id") : "");
            o.put("queueVersion", queueVersion);
            o.put("sleepAt", sleepAt);
            o.put("sleepEndOfTrack", sleepEndOfTrack);
            o.put("audioSession", player.getAudioSessionId());
            o.put("hasVideo", player.getVideoFormat() != null);
            Format f = player.getAudioFormat();
            if (f != null) {
                JSONObject fmt = new JSONObject();
                fmt.put("mime", f.sampleMimeType);
                fmt.put("bitrate", f.bitrate > 0 ? f.bitrate : f.averageBitrate);
                fmt.put("sampleRate", f.sampleRate);
                fmt.put("channels", f.channelCount);
                fmt.put("codecs", f.codecs);
                o.put("format", fmt);
            }
        } catch (Exception ignored) {}
        return o;
    }

    void emitState(String reason) {
        EventSink s = sink;
        if (s != null) s.onEvent(stateJson(reason));
    }

    private void emit(JSONObject o) {
        EventSink s = sink;
        if (s != null) s.onEvent(o);
    }

    private final class PlayerListener implements Player.Listener {
        @Override public void onIsPlayingChanged(boolean isPlaying) {
            emitState("playing");
            saveState(false);
            WidgetUpdater.updateAll(PlaybackService.this);
        }

        @Override public void onMediaItemTransition(@Nullable MediaItem item, int reason) {
            if (sleepEndOfTrack && reason == Player.MEDIA_ITEM_TRANSITION_REASON_AUTO) {
                sleepEndOfTrack = false;
                sleepAt = 0;
                player.pause();
            }
            if (crossfadeMs > 0 && reason == Player.MEDIA_ITEM_TRANSITION_REASON_AUTO) {
                fadeVol = 0f;
                applyVolume();
                fadeTo(1f, crossfadeMs, null);
            } else if (fadeVol < 1f && fadeInMs == 0) {
                fadeVol = 1f;
                applyVolume();
            }
            consecutiveErrors = Math.max(0, consecutiveErrors - 1);
            emitState("transition");
            saveState(false);
            WidgetUpdater.updateAll(PlaybackService.this);
        }

        @Override public void onPlaybackStateChanged(int state) {
            emitState("playback");
            if (state == Player.STATE_READY) consecutiveErrors = 0;
        }

        @Override public void onShuffleModeEnabledChanged(boolean on) { emitState("shuffle"); saveState(false); }
        @Override public void onRepeatModeChanged(int mode) { emitState("repeat"); saveState(false); }
        @Override public void onPlaybackParametersChanged(@NonNull PlaybackParameters p) { emitState("speed"); }

        @Override public void onAudioSessionIdChanged(int audioSessionId) {
            fx.attach(audioSessionId);
        }

        @Override public void onPlayerError(@NonNull PlaybackException error) {
            int i = player.getCurrentMediaItemIndex();
            JSONObject e = new JSONObject();
            try {
                e.put("type", "error");
                e.put("code", error.getErrorCodeName());
                e.put("message", error.getMessage());
                e.put("mediaId", i >= 0 && i < queueMeta.size() ? queueMeta.get(i).optString("id") : "");
            } catch (Exception ignored) {}
            emit(e);
            consecutiveErrors++;
            // Skip unplayable items, but never loop forever over a broken queue.
            if (consecutiveErrors < Math.max(2, player.getMediaItemCount()) && player.hasNextMediaItem()) {
                player.seekToNextMediaItem();
                player.prepare();
                player.play();
            }
        }
    }

    private final class SessionCallback implements MediaSession.Callback {
        @NonNull
        @Override
        public MediaSession.ConnectionResult onConnect(@NonNull MediaSession s,
                                                       @NonNull MediaSession.ControllerInfo controller) {
            SessionCommands commands = MediaSession.ConnectionResult.DEFAULT_SESSION_COMMANDS
                    .buildUpon().add(CMD_STOP).build();
            return new MediaSession.ConnectionResult.AcceptedResultBuilder(s)
                    .setAvailableSessionCommands(commands)
                    .build();
        }

        @NonNull
        @Override
        public ListenableFuture<SessionResult> onCustomCommand(@NonNull MediaSession s,
                @NonNull MediaSession.ControllerInfo controller, @NonNull SessionCommand command, @NonNull Bundle args) {
            if (ACTION_STOP.equals(command.customAction)) {
                stopPlayback();
                return Futures.immediateFuture(new SessionResult(SessionResult.RESULT_SUCCESS));
            }
            return Futures.immediateFuture(new SessionResult(SessionResult.RESULT_ERROR_NOT_SUPPORTED));
        }

        @NonNull
        @Override
        public ListenableFuture<MediaSession.MediaItemsWithStartPosition> onPlaybackResumption(
                @NonNull MediaSession mediaSession, @NonNull MediaSession.ControllerInfo controller) {
            JSONArray q = store.loadQueue();
            List<MediaItem> list = new ArrayList<>();
            queueMeta.clear();
            for (int i = 0; i < q.length(); i++) {
                JSONObject o = q.optJSONObject(i);
                if (o == null) continue;
                queueMeta.add(o);
                list.add(toItem(o));
            }
            int idx = Math.max(0, Math.min(store.prefs.getInt("index", 0), Math.max(0, list.size() - 1)));
            queueVersion++;
            return Futures.immediateFuture(new MediaSession.MediaItemsWithStartPosition(
                    list, idx, store.prefs.getLong("position", 0)));
        }
    }
}
