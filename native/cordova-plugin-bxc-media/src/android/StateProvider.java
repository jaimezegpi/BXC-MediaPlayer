package cl.bxc.mediaplayer.media;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;

/**
 * Integration SDK — read-only "now playing" state for authorized apps.
 * content://cl.bxc.mediaplayer.state/now_playing
 * Protected by readPermission cl.bxc.mediaplayer.permission.CONTROL.
 * Never exposes file URIs or paths, only display metadata.
 */
public class StateProvider extends ContentProvider {
    static final String[] COLUMNS = {"media_id", "title", "artist", "album", "is_playing",
            "position_ms", "duration_ms", "queue_index", "queue_size", "updated_at"};

    @Override public boolean onCreate() { return true; }

    @Override
    public Cursor query(Uri uri, String[] projection, String selection, String[] args, String sort) {
        if (getContext() == null || uri.getPath() == null || !uri.getPath().startsWith("/now_playing")) return null;
        SharedPreferences p = StateStore.prefs(getContext());
        boolean playing = PlaybackService.instance != null && p.getBoolean("np_playing", false);
        long pos = p.getLong("np_pos", 0);
        if (playing) pos += System.currentTimeMillis() - p.getLong("np_at", System.currentTimeMillis());
        MatrixCursor c = new MatrixCursor(COLUMNS, 1);
        c.addRow(new Object[]{p.getString("np_id", ""), p.getString("np_title", ""), p.getString("np_artist", ""),
                p.getString("np_album", ""), playing ? 1 : 0, pos, p.getLong("np_dur", 0),
                p.getInt("np_index", -1), p.getInt("np_count", 0), p.getLong("np_at", 0)});
        return c;
    }

    @Override public String getType(Uri uri) { return "vnd.android.cursor.item/vnd.cl.bxc.mediaplayer.state"; }
    @Override public Uri insert(Uri uri, ContentValues values) { throw new UnsupportedOperationException("read-only"); }
    @Override public int delete(Uri uri, String s, String[] a) { throw new UnsupportedOperationException("read-only"); }
    @Override public int update(Uri uri, ContentValues v, String s, String[] a) { throw new UnsupportedOperationException("read-only"); }
}
