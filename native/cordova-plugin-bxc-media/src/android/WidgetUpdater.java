package cl.bxc.mediaplayer.media;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Build;
import android.view.View;
import android.widget.RemoteViews;

import java.io.File;
import java.util.Locale;

/**
 * Renders every BXC home-screen widget from the persisted playback state.
 * Works when the app (and even the service) is not running: the state is
 * read from SharedPreferences, and the buttons start the PlaybackService
 * through foreground-service PendingIntents (allowed from widget clicks).
 */
final class WidgetUpdater {

    static final Class<?>[] PROVIDERS = {
            WidgetCompact.class, WidgetStandard.class, WidgetExtended.class,
            WidgetArtwork.class, WidgetMinimal.class, WidgetHud.class
    };

    private WidgetUpdater() {}

    static void updateAll(Context ctx) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        for (Class<?> c : PROVIDERS) {
            int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, c));
            if (ids != null && ids.length > 0) update(ctx, mgr, ids, layoutFor(c));
        }
    }

    static String layoutFor(Class<?> c) {
        if (c == WidgetCompact.class) return "bxc_widget_compact";
        if (c == WidgetExtended.class) return "bxc_widget_extended";
        if (c == WidgetArtwork.class) return "bxc_widget_artwork";
        if (c == WidgetMinimal.class) return "bxc_widget_minimal";
        if (c == WidgetHud.class) return "bxc_widget_hud";
        return "bxc_widget_standard";
    }

    static void update(Context ctx, AppWidgetManager mgr, int[] ids, String layoutName) {
        SharedPreferences p = StateStore.prefs(ctx);
        boolean serviceAlive = PlaybackService.instance != null;
        boolean playing = serviceAlive && p.getBoolean("np_playing", false);
        String title = p.getString("np_title", "");
        String artist = p.getString("np_artist", "");
        String album = p.getString("np_album", "");
        long pos = p.getLong("np_pos", 0);
        long dur = p.getLong("np_dur", 0);
        if (playing) pos += System.currentTimeMillis() - p.getLong("np_at", System.currentTimeMillis());
        if (dur > 0) pos = Math.min(pos, dur);

        RemoteViews rv = new RemoteViews(ctx.getPackageName(), Res.layout(ctx, layoutName));
        setText(ctx, rv, "bxc_w_title", title.isEmpty() ? "BXC-MediaPlayer" : title);
        setText(ctx, rv, "bxc_w_artist", title.isEmpty() ? "Toca para abrir" : artist);
        setText(ctx, rv, "bxc_w_album", album);
        setText(ctx, rv, "bxc_w_status", playing ? "PLAYING NOW ■" : "PAUSED □");
        setText(ctx, rv, "bxc_w_time", fmt(pos) + " / " + fmt(dur));
        setText(ctx, rv, "bxc_w_pos", fmt(pos));
        setText(ctx, rv, "bxc_w_dur", fmt(dur));

        int progressId = Res.view(ctx, "bxc_w_progress");
        if (progressId != 0) {
            rv.setProgressBar(progressId, 1000, dur > 0 ? (int) (pos * 1000 / dur) : 0, false);
        }
        int playId = Res.view(ctx, "bxc_w_play");
        if (playId != 0) {
            rv.setImageViewResource(playId, Res.drawable(ctx, playing ? "bxc_ic_pause" : "bxc_ic_play"));
            rv.setOnClickPendingIntent(playId, service(ctx, PlaybackService.ACTION_TOGGLE, 1));
        }
        int prevId = Res.view(ctx, "bxc_w_prev");
        if (prevId != 0) rv.setOnClickPendingIntent(prevId, service(ctx, PlaybackService.ACTION_PREVIOUS, 2));
        int nextId = Res.view(ctx, "bxc_w_next");
        if (nextId != 0) rv.setOnClickPendingIntent(nextId, service(ctx, PlaybackService.ACTION_NEXT, 3));

        int artId = Res.view(ctx, "bxc_w_art");
        if (artId != 0) {
            Bitmap bmp = loadArt(p.getString("np_art", ""));
            if (bmp != null) rv.setImageViewBitmap(artId, bmp);
            else rv.setImageViewResource(artId, Res.drawable(ctx, "bxc_art_placeholder"));
        }
        PendingIntent open = openApp(ctx);
        int rootId = Res.view(ctx, "bxc_w_root");
        int infoId = Res.view(ctx, "bxc_w_info");
        if (infoId != 0) rv.setOnClickPendingIntent(infoId, open);
        if (artId != 0) rv.setOnClickPendingIntent(artId, open);
        if (rootId != 0 && infoId == 0) rv.setOnClickPendingIntent(rootId, open);

        int eqId = Res.view(ctx, "bxc_w_eq");
        if (eqId != 0) rv.setViewVisibility(eqId, playing ? View.VISIBLE : View.INVISIBLE);

        for (int id : ids) mgr.updateAppWidget(id, rv);
    }

    private static void setText(Context ctx, RemoteViews rv, String name, String text) {
        int id = Res.view(ctx, name);
        if (id != 0) rv.setTextViewText(id, text);
    }

    private static Bitmap loadArt(String path) {
        if (path == null || path.isEmpty() || !new File(path).exists()) return null;
        BitmapFactory.Options o = new BitmapFactory.Options();
        o.inSampleSize = 1;
        try { return BitmapFactory.decodeFile(path, o); } catch (Throwable t) { return null; }
    }

    static String fmt(long ms) {
        long s = Math.max(0, ms / 1000);
        return String.format(Locale.US, "%02d:%02d", s / 60, s % 60);
    }

    static PendingIntent service(Context ctx, String action, int req) {
        Intent i = new Intent(ctx, PlaybackService.class).setAction(action);
        int flags = PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 26) return PendingIntent.getForegroundService(ctx, req, i, flags);
        return PendingIntent.getService(ctx, req, i, flags);
    }

    static PendingIntent openApp(Context ctx) {
        Intent launch = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        if (launch == null) launch = new Intent();
        launch.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(ctx, 10, launch,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }
}
