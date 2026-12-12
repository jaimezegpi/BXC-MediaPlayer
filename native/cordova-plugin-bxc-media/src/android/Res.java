package cl.bxc.mediaplayer.media;

import android.content.Context;

import java.util.HashMap;
import java.util.Map;

/**
 * Resolves app resources by name so the plugin does not depend on the
 * generated R class of a particular package id.
 * BXC-MediaPlayer — Creado por BXC Jaime A. Zegpi B.
 */
final class Res {
    private static final Map<String, Integer> CACHE = new HashMap<>();

    private Res() {}

    static synchronized int id(Context ctx, String type, String name) {
        String key = type + "/" + name;
        Integer v = CACHE.get(key);
        if (v == null) {
            v = ctx.getResources().getIdentifier(name, type, ctx.getPackageName());
            CACHE.put(key, v);
        }
        return v;
    }

    static int layout(Context c, String n) { return id(c, "layout", n); }
    static int view(Context c, String n) { return id(c, "id", n); }
    static int drawable(Context c, String n) { return id(c, "drawable", n); }
    static int mipmap(Context c, String n) { return id(c, "mipmap", n); }
}
