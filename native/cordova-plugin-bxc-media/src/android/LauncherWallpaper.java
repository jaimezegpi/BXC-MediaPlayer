package cl.bxc.mediaplayer.media;

import android.content.Context;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;

import org.json.JSONObject;

/**
 * Reads the wallpaper that the BXC-Minimal 512 launcher (1.3.0+) shares through its
 * read-only provider. The launcher only answers to this app (package + signing certificate).
 */
final class LauncherWallpaper {
    static final String PKG = "com.bxc.minimal512";
    static final String AUTHORITY = "com.bxc.minimal512.wallpaper";
    static final Uri WALLPAPER = Uri.parse("content://" + AUTHORITY + "/current");

    private LauncherWallpaper() {}

    /** @param known "updated" value of the copy already held; the file is copied only if it changed. */
    static JSONObject read(Context ctx, long known) throws Exception {
        JSONObject o = new JSONObject();
        boolean installed = true;
        try { ctx.getPackageManager().getPackageInfo(PKG, 0); }
        catch (PackageManager.NameNotFoundException e) { installed = false; }
        boolean supported = installed && ctx.getPackageManager().resolveContentProvider(AUTHORITY, 0) != null;
        o.put("installed", installed);
        o.put("supported", supported);
        o.put("available", false);
        if (!supported) return o;
        try (Cursor c = ctx.getContentResolver().query(WALLPAPER,
                new String[]{"type", "color", "dim", "blur", "updated"}, null, null, null)) {
            if (c == null || !c.moveToFirst()) return o;
            String type = c.getString(0);
            long updated = c.getLong(4);
            o.put("type", type);
            o.put("color", c.getString(1));
            o.put("dim", c.getDouble(2));
            o.put("blur", c.getDouble(3));
            o.put("updated", updated);
            if (!"color".equals(type) && updated != known) {
                o.put("url", MediaScanner.copyToPrivate(ctx, WALLPAPER.toString(), "bg", 80L * 1024 * 1024).getString("url"));
            }
            o.put("available", true);
        }
        return o;
    }
}
