package cl.bxc.mediaplayer.media;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Persists the playback state so it survives process death, reboots and
 * WebView suspension. The queue is kept in a file; small values in prefs.
 * Widgets and the StateProvider read from here even when the app is closed.
 */
final class StateStore {
    final SharedPreferences prefs;
    private final File queueFile;

    StateStore(Context ctx) {
        prefs = ctx.getSharedPreferences("bxc_state", Context.MODE_PRIVATE);
        queueFile = new File(ctx.getFilesDir(), "queue.json");
    }

    static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences("bxc_state", Context.MODE_PRIVATE);
    }

    synchronized void saveQueue(JSONArray queue) {
        File tmp = new File(queueFile.getPath() + ".tmp");
        try (FileOutputStream out = new FileOutputStream(tmp)) {
            out.write(queue.toString().getBytes(StandardCharsets.UTF_8));
            out.getFD().sync();
        } catch (Exception e) { return; }
        //noinspection ResultOfMethodCallIgnored
        tmp.renameTo(queueFile);
    }

    synchronized JSONArray loadQueue() {
        if (!queueFile.exists()) return new JSONArray();
        try (FileInputStream in = new FileInputStream(queueFile)) {
            byte[] data = new byte[(int) queueFile.length()];
            int off = 0, n;
            while (off < data.length && (n = in.read(data, off, data.length - off)) > 0) off += n;
            return new JSONArray(new String(data, 0, off, StandardCharsets.UTF_8));
        } catch (Exception e) {
            return new JSONArray();
        }
    }
}
