package cl.bxc.mediaplayer.media;

import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.Context;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.os.Build;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.provider.OpenableColumns;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.security.MessageDigest;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

/**
 * Storage access: Storage Access Framework trees, MediaStore queries,
 * metadata extraction (MediaMetadataRetriever) and artwork thumbnails.
 */
final class MediaScanner {

    static final Set<String> MEDIA_EXT = new HashSet<>();
    static {
        String[] e = {"mp3", "flac", "wav", "aac", "ogg", "oga", "opus", "m4a", "m4b", "mp4", "mkv",
                "webm", "3gp", "amr", "wma", "aiff", "aif", "mka", "mov", "m4v", "ts", "mid", "midi", "alac"};
        for (String s : e) MEDIA_EXT.add(s);
    }

    private MediaScanner() {}

    static String ext(String name) {
        int i = name == null ? -1 : name.lastIndexOf('.');
        return i < 0 ? "" : name.substring(i + 1).toLowerCase(Locale.ROOT);
    }

    static boolean isMedia(String name, String mime) {
        if (mime != null && (mime.startsWith("audio/") || mime.startsWith("video/"))) return true;
        return MEDIA_EXT.contains(ext(name));
    }

    /** Walks a SAF tree (iteratively) and returns every media document. */
    static JSONArray scanTree(Context ctx, Uri tree, JSONArray excluded, int limit) throws Exception {
        ContentResolver cr = ctx.getContentResolver();
        Set<String> skip = new HashSet<>();
        for (int i = 0; excluded != null && i < excluded.length(); i++) skip.add(excluded.optString(i));
        JSONArray out = new JSONArray();
        String rootId = DocumentsContract.getTreeDocumentId(tree);
        Deque<String[]> stack = new ArrayDeque<>();
        stack.push(new String[]{rootId, ""});
        String[] cols = {DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                DocumentsContract.Document.COLUMN_MIME_TYPE, DocumentsContract.Document.COLUMN_SIZE,
                DocumentsContract.Document.COLUMN_LAST_MODIFIED};
        while (!stack.isEmpty() && out.length() < limit) {
            String[] cur = stack.pop();
            Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, cur[0]);
            try (Cursor c = cr.query(children, cols, null, null, null)) {
                if (c == null) continue;
                while (c.moveToNext()) {
                    String id = c.getString(0), name = c.getString(1), mime = c.getString(2);
                    String path = cur[1].isEmpty() ? name : cur[1] + "/" + name;
                    if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) {
                        if (!skip.contains(path) && !name.startsWith(".")) stack.push(new String[]{id, path});
                    } else if (isMedia(name, mime)) {
                        JSONObject o = new JSONObject();
                        o.put("uri", DocumentsContract.buildDocumentUriUsingTree(tree, id).toString());
                        o.put("name", name);
                        o.put("mime", mime);
                        o.put("size", c.getLong(3));
                        o.put("modified", c.getLong(4));
                        o.put("folder", cur[1].isEmpty() ? "/" : cur[1]);
                        o.put("source", "saf");
                        o.put("tree", tree.toString());
                        out.put(o);
                    }
                }
            }
        }
        return out;
    }

    /** Queries MediaStore for audio or video. Requires READ_MEDIA_* / READ_EXTERNAL_STORAGE. */
    static JSONArray queryMediaStore(Context ctx, boolean video) throws Exception {
        Uri base = video ? MediaStore.Video.Media.EXTERNAL_CONTENT_URI : MediaStore.Audio.Media.EXTERNAL_CONTENT_URI;
        java.util.List<String> cols = new java.util.ArrayList<>();
        cols.add(MediaStore.MediaColumns._ID);
        cols.add(MediaStore.MediaColumns.DISPLAY_NAME);
        cols.add(MediaStore.MediaColumns.TITLE);
        cols.add(MediaStore.MediaColumns.MIME_TYPE);
        cols.add(MediaStore.MediaColumns.SIZE);
        cols.add(MediaStore.MediaColumns.DATE_ADDED);
        cols.add(MediaStore.MediaColumns.DATE_MODIFIED);
        cols.add("duration");
        cols.add(Build.VERSION.SDK_INT >= 29 ? MediaStore.MediaColumns.RELATIVE_PATH : MediaStore.MediaColumns.DATA);
        if (!video) {
            cols.add(MediaStore.Audio.Media.ARTIST);
            cols.add(MediaStore.Audio.Media.ALBUM);
            cols.add(MediaStore.Audio.Media.YEAR);
            cols.add(MediaStore.Audio.Media.TRACK);
            cols.add(MediaStore.Audio.Media.IS_PODCAST);
            if (Build.VERSION.SDK_INT >= 29) cols.add(MediaStore.Audio.Media.IS_AUDIOBOOK);
            if (Build.VERSION.SDK_INT >= 30) cols.add(MediaStore.Audio.Media.GENRE);
        }
        JSONArray out = new JSONArray();
        try (Cursor c = ctx.getContentResolver().query(base, cols.toArray(new String[0]), null, null, null)) {
            if (c == null) return out;
            while (c.moveToNext()) {
                JSONObject o = new JSONObject();
                long id = c.getLong(0);
                o.put("uri", ContentUris.withAppendedId(base, id).toString());
                o.put("name", c.getString(1));
                o.put("title", c.getString(2));
                o.put("mime", c.getString(3));
                o.put("size", c.getLong(4));
                o.put("addedAt", c.getLong(5) * 1000L);
                o.put("modified", c.getLong(6) * 1000L);
                o.put("durationMs", c.getLong(7));
                String path = c.getString(8);
                if (path != null && Build.VERSION.SDK_INT < 29) {
                    File f = new File(path).getParentFile();
                    path = f == null ? "/" : f.getPath();
                }
                o.put("folder", path == null ? "/" : trimSlash(path));
                o.put("source", "mediastore");
                o.put("kind", video ? "video" : "audio");
                if (!video) {
                    o.put("artist", clean(c.getString(9)));
                    o.put("album", clean(c.getString(10)));
                    o.put("year", c.getInt(11));
                    o.put("track", c.getInt(12) % 1000);
                    o.put("isPodcast", c.getInt(13) != 0);
                    int k = 14;
                    if (Build.VERSION.SDK_INT >= 29) o.put("isAudiobook", c.getInt(k++) != 0);
                    if (Build.VERSION.SDK_INT >= 30) o.put("genre", clean(c.getString(k)));
                }
                out.put(o);
            }
        }
        return out;
    }

    private static String trimSlash(String s) {
        while (s.endsWith("/")) s = s.substring(0, s.length() - 1);
        return s.isEmpty() ? "/" : s;
    }

    private static String clean(String s) {
        if (s == null || "<unknown>".equals(s)) return "";
        return s;
    }

    /** Reads tags and technical info; optionally extracts a 320px artwork thumbnail. */
    static JSONObject metadata(Context ctx, String uriStr, boolean withArt) {
        JSONObject o = new JSONObject();
        Uri uri = Uri.parse(uriStr);
        MediaMetadataRetriever r = new MediaMetadataRetriever();
        try {
            o.put("uri", uriStr);
            r.setDataSource(ctx, uri);
            put(o, "title", r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE));
            put(o, "artist", r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST));
            put(o, "album", r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUM));
            put(o, "albumArtist", r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUMARTIST));
            put(o, "genre", r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_GENRE));
            put(o, "year", r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_YEAR));
            put(o, "track", r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_CD_TRACK_NUMBER));
            put(o, "mime", r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_MIMETYPE));
            putLong(o, "durationMs", r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION));
            putLong(o, "bitrate", r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_BITRATE));
            if (Build.VERSION.SDK_INT >= 31) {
                putLong(o, "sampleRate", r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_SAMPLERATE));
                putLong(o, "bitsPerSample", r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_BITS_PER_SAMPLE));
            }
            String hasVideo = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_VIDEO);
            boolean isVideo = "yes".equals(hasVideo);
            o.put("kind", isVideo ? "video" : "audio");
            if (isVideo) {
                putLong(o, "width", r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH));
                putLong(o, "height", r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT));
            }
            if (withArt) {
                Bitmap bmp = null;
                byte[] pic = r.getEmbeddedPicture();
                if (pic != null) {
                    BitmapFactory.Options opt = new BitmapFactory.Options();
                    opt.inJustDecodeBounds = true;
                    BitmapFactory.decodeByteArray(pic, 0, pic.length, opt);
                    int sample = 1;
                    while (Math.max(opt.outWidth, opt.outHeight) / (sample * 2) >= 320) sample *= 2;
                    opt = new BitmapFactory.Options();
                    opt.inSampleSize = sample;
                    bmp = BitmapFactory.decodeByteArray(pic, 0, pic.length, opt);
                } else if (isVideo) {
                    bmp = r.getFrameAtTime(2_000_000, MediaMetadataRetriever.OPTION_CLOSEST_SYNC);
                }
                if (bmp != null) {
                    String key = md5(pic != null ? (o.optString("album") + "|" + o.optString("artist") + "|" + pic.length) : uriStr);
                    File dir = new File(ctx.getFilesDir(), "art");
                    //noinspection ResultOfMethodCallIgnored
                    dir.mkdirs();
                    File f = new File(dir, key + ".jpg");
                    if (!f.exists()) {
                        Bitmap scaled = scale(bmp, 320);
                        try (FileOutputStream fo = new FileOutputStream(f)) {
                            scaled.compress(Bitmap.CompressFormat.JPEG, 82, fo);
                        }
                    }
                    o.put("art", "/_bxc_/art/" + f.getName());
                    o.put("artPath", f.getAbsolutePath());
                }
            }
            o.put("ok", true);
        } catch (Throwable t) {
            try { o.put("ok", false); o.put("error", String.valueOf(t.getMessage())); } catch (Exception ignored) {}
        } finally {
            try { r.release(); } catch (Throwable ignored) {}
        }
        // Size / display name from the provider.
        try (Cursor c = ctx.getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE}, null, null, null)) {
            if (c != null && c.moveToFirst()) {
                o.put("name", c.getString(0));
                o.put("size", c.getLong(1));
            }
        } catch (Throwable ignored) {}
        return o;
    }

    static boolean accessible(Context ctx, String uriStr) {
        try (InputStream in = ctx.getContentResolver().openInputStream(Uri.parse(uriStr))) {
            return in != null;
        } catch (Throwable t) {
            return false;
        }
    }

    static String readText(Context ctx, String uriStr, int maxBytes) throws Exception {
        try (InputStream in = ctx.getContentResolver().openInputStream(Uri.parse(uriStr))) {
            if (in == null) throw new Exception("No se pudo abrir el archivo");
            byte[] buf = new byte[maxBytes + 1];
            int off = 0, n;
            while (off < buf.length && (n = in.read(buf, off, buf.length - off)) > 0) off += n;
            if (off > maxBytes) throw new Exception("Archivo demasiado grande (máx " + (maxBytes / 1024) + " KB)");
            return new String(buf, 0, off, java.nio.charset.StandardCharsets.UTF_8);
        }
    }

    /** Copies a picked file into private storage (backgrounds), returns served path. */
    static JSONObject copyToPrivate(Context ctx, String uriStr, String dirName, long maxBytes) throws Exception {
        Uri uri = Uri.parse(uriStr);
        String name = "file";
        try (Cursor c = ctx.getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst()) name = c.getString(0);
        }
        String ext = ext(name).replaceAll("[^a-z0-9]", "");
        String out = md5(uriStr + System.currentTimeMillis()) + (ext.isEmpty() ? "" : "." + ext);
        File dir = new File(ctx.getFilesDir(), dirName);
        //noinspection ResultOfMethodCallIgnored
        dir.mkdirs();
        File f = new File(dir, out);
        long total = 0;
        try (InputStream in = ctx.getContentResolver().openInputStream(uri);
             FileOutputStream fo = new FileOutputStream(f)) {
            if (in == null) throw new Exception("No se pudo abrir el archivo");
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = in.read(buf)) > 0) {
                total += n;
                if (total > maxBytes) throw new Exception("Archivo demasiado grande");
                fo.write(buf, 0, n);
            }
        } catch (Exception e) {
            //noinspection ResultOfMethodCallIgnored
            f.delete();
            throw e;
        }
        JSONObject o = new JSONObject();
        o.put("url", "/_bxc_/" + dirName + "/" + out);
        o.put("name", name);
        o.put("size", total);
        return o;
    }

    private static Bitmap scale(Bitmap b, int max) {
        int w = b.getWidth(), h = b.getHeight();
        if (Math.max(w, h) <= max) return b;
        float k = max / (float) Math.max(w, h);
        return Bitmap.createScaledBitmap(b, Math.round(w * k), Math.round(h * k), true);
    }

    private static void put(JSONObject o, String k, String v) throws Exception {
        if (v != null && !v.trim().isEmpty()) o.put(k, v.trim());
    }

    private static void putLong(JSONObject o, String k, String v) throws Exception {
        if (v == null) return;
        try { o.put(k, Long.parseLong(v.trim())); } catch (NumberFormatException ignored) {}
    }

    static String md5(String s) {
        try {
            MessageDigest md = MessageDigest.getInstance("MD5");
            byte[] d = md.digest(s.getBytes(java.nio.charset.StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (byte b : d) sb.append(String.format(Locale.US, "%02x", b));
            return sb.toString();
        } catch (Exception e) {
            return Integer.toHexString(s.hashCode());
        }
    }
}
