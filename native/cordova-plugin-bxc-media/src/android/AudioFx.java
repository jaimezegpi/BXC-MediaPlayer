package cl.bxc.mediaplayer.media;

import android.content.Context;
import android.content.SharedPreferences;
import android.media.audiofx.BassBoost;
import android.media.audiofx.Equalizer;
import android.media.audiofx.Virtualizer;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Device audio effects bound to the player's audio session:
 * Equalizer, BassBoost and Virtualizer (android.media.audiofx).
 * Settings persist in SharedPreferences and are re-applied when the
 * audio session changes.
 */
final class AudioFx {
    private final SharedPreferences prefs;
    private Equalizer eq;
    private BassBoost bass;
    private Virtualizer virt;
    private int session = 0;
    private String lastError = null;

    AudioFx(Context ctx) {
        prefs = ctx.getSharedPreferences("bxc_fx", Context.MODE_PRIVATE);
    }

    synchronized void attach(int sessionId) {
        release();
        session = sessionId;
        if (sessionId <= 0) return;
        try {
            eq = new Equalizer(0, sessionId);
            short bands = eq.getNumberOfBands();
            int preset = prefs.getInt("preset", -1);
            if (preset >= 0 && preset < eq.getNumberOfPresets()) {
                eq.usePreset((short) preset);
            } else {
                for (short b = 0; b < bands; b++) {
                    eq.setBandLevel(b, (short) prefs.getInt("band" + b, 0));
                }
            }
            eq.setEnabled(prefs.getBoolean("eq", false));
        } catch (Throwable t) { eq = null; lastError = "Equalizer: " + t.getMessage(); }
        try {
            bass = new BassBoost(0, sessionId);
            if (bass.getStrengthSupported()) bass.setStrength((short) prefs.getInt("bass", 0));
            bass.setEnabled(prefs.getBoolean("eq", false) && prefs.getInt("bass", 0) > 0);
        } catch (Throwable t) { bass = null; lastError = "BassBoost: " + t.getMessage(); }
        try {
            virt = new Virtualizer(0, sessionId);
            if (virt.getStrengthSupported()) virt.setStrength((short) prefs.getInt("virt", 0));
            virt.setEnabled(prefs.getBoolean("eq", false) && prefs.getInt("virt", 0) > 0);
        } catch (Throwable t) { virt = null; lastError = "Virtualizer: " + t.getMessage(); }
    }

    synchronized void release() {
        try { if (eq != null) eq.release(); } catch (Throwable ignored) {}
        try { if (bass != null) bass.release(); } catch (Throwable ignored) {}
        try { if (virt != null) virt.release(); } catch (Throwable ignored) {}
        eq = null; bass = null; virt = null;
    }

    synchronized JSONObject info() throws Exception {
        JSONObject o = new JSONObject();
        o.put("session", session);
        o.put("enabled", prefs.getBoolean("eq", false));
        o.put("available", eq != null);
        o.put("error", lastError);
        JSONArray bands = new JSONArray();
        JSONArray presets = new JSONArray();
        if (eq != null) {
            short[] range = eq.getBandLevelRange();
            o.put("min", range[0]);
            o.put("max", range[1]);
            for (short b = 0; b < eq.getNumberOfBands(); b++) {
                JSONObject band = new JSONObject();
                band.put("index", b);
                band.put("hz", eq.getCenterFreq(b) / 1000);
                band.put("level", eq.getBandLevel(b));
                bands.put(band);
            }
            for (short p = 0; p < eq.getNumberOfPresets(); p++) presets.put(eq.getPresetName(p));
        }
        o.put("bands", bands);
        o.put("presets", presets);
        o.put("preset", prefs.getInt("preset", -1));
        o.put("bassSupported", bass != null && bass.getStrengthSupported());
        o.put("bass", prefs.getInt("bass", 0));
        o.put("virtSupported", virt != null && virt.getStrengthSupported());
        o.put("virt", prefs.getInt("virt", 0));
        return o;
    }

    synchronized void setEnabled(boolean on) {
        prefs.edit().putBoolean("eq", on).apply();
        try { if (eq != null) eq.setEnabled(on); } catch (Throwable ignored) {}
        try { if (bass != null) bass.setEnabled(on && prefs.getInt("bass", 0) > 0); } catch (Throwable ignored) {}
        try { if (virt != null) virt.setEnabled(on && prefs.getInt("virt", 0) > 0); } catch (Throwable ignored) {}
    }

    synchronized void setBand(int band, int level) {
        prefs.edit().putInt("band" + band, level).putInt("preset", -1).apply();
        if (eq != null) eq.setBandLevel((short) band, (short) level);
    }

    synchronized void usePreset(int preset) {
        prefs.edit().putInt("preset", preset).apply();
        if (eq != null && preset >= 0 && preset < eq.getNumberOfPresets()) {
            eq.usePreset((short) preset);
            SharedPreferences.Editor ed = prefs.edit();
            for (short b = 0; b < eq.getNumberOfBands(); b++) ed.putInt("band" + b, eq.getBandLevel(b));
            ed.apply();
        }
    }

    synchronized void setBass(int strength) {
        prefs.edit().putInt("bass", strength).apply();
        if (bass != null) {
            bass.setStrength((short) strength);
            bass.setEnabled(prefs.getBoolean("eq", false) && strength > 0);
        }
    }

    synchronized void setVirt(int strength) {
        prefs.edit().putInt("virt", strength).apply();
        if (virt != null) {
            virt.setStrength((short) strength);
            virt.setEnabled(prefs.getBoolean("eq", false) && strength > 0);
        }
    }
}
