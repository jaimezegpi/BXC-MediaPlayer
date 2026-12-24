package cl.bxc.mediaplayer.media;

import android.Manifest;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.UriPermission;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.media.MediaCodecInfo;
import android.media.MediaCodecList;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.webkit.WebResourceResponse;

import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.media3.common.PlaybackParameters;

import org.apache.cordova.CallbackContext;
import org.apache.cordova.CordovaInterface;
import org.apache.cordova.CordovaPlugin;
import org.apache.cordova.CordovaPluginPathHandler;
import org.apache.cordova.CordovaWebView;
import org.apache.cordova.PluginResult;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.TreeSet;
import java.util.regex.Pattern;

/**
 * Cordova bridge of BXC-MediaPlayer ("BxcMedia").
 * JavaScript sends commands; the native PlaybackService does the work.
 *
 * BXC-MediaPlayer — Creado por BXC Jaime A. Zegpi B.
 */
public class BxcMediaPlugin extends CordovaPlugin {

    private static final int REQ_PICK_FILES = 7101;
    private static final int REQ_PICK_TREE = 7102;
    private static final int REQ_PERMS = 7103;
    private static final int REQ_SAVE = 7104;
    private String pendingSaveText = null;
    private static final String UPDATE_PREFIX = "https://github.com/jaimezegpi/BXC-MediaPlayer/releases/download/";
    private static final Pattern SAFE_NAME = Pattern.compile("^[A-Za-z0-9._-]{1,80}$");

    private final Handler main = new Handler(Looper.getMainLooper());
    private CallbackContext eventCb;
    private CallbackContext vizCb;
    private CallbackContext pickCb;
    private CallbackContext permCb;
    private JSONArray pickExcluded;
    private JSONObject pendingIntent;
    private int vizFps = 30;
    private boolean vizRunning = false;
    private BroadcastReceiver downloadReceiver;

    // ------------------------------------------------------------------ lifecycle

    @Override
    public void initialize(CordovaInterface cordova, CordovaWebView webView) {
        super.initialize(cordova, webView);
        pendingIntent = parseIntent(cordova.getActivity().getIntent());
        PlaybackService.sink = this::sendEvent;
    }

    @Override
    public void onNewIntent(Intent intent) {
        JSONObject parsed = parseIntent(intent);
        if (parsed == null) return;
        if (eventCb != null) {
            try { parsed.put("type", "intent"); } catch (JSONException ignored) {}
            sendEvent(parsed);
        } else {
            pendingIntent = parsed;
        }
    }

    @Override
    public void onPause(boolean multitasking) {
        // WebView goes to background: stop UI ticks and visualizer frames (playback continues natively).
        PlaybackService s = PlaybackService.instance;
        if (s != null) s.ticksWanted = false;
        stopViz();
    }

    @Override
    public void onResume(boolean multitasking) {
        PlaybackService s = PlaybackService.instance;
        if (s != null) { s.ticksWanted = true; s.emitState("resume"); }
    }

    @Override
    public void onDestroy() {
        PlaybackService.sink = null;
        stopViz();
        if (downloadReceiver != null) {
            try { cordova.getContext().unregisterReceiver(downloadReceiver); } catch (Throwable ignored) {}
        }
    }

    // ------------------------------------------------------------------ served files (/_bxc_/art|bg/...)

    @Override
    public CordovaPluginPathHandler getPathHandler() {
        return new CordovaPluginPathHandler(path -> {
            String p = path.startsWith("/") ? path.substring(1) : path;
            if (!p.startsWith("_bxc_/")) return null;
            String[] parts = p.substring(6).split("/");
            if (parts.length != 2) return notFound();
            String dir = parts[0], name = parts[1];
            if (!("art".equals(dir) || "bg".equals(dir)) || !SAFE_NAME.matcher(name).matches()) return notFound();
            File f = new File(new File(cordova.getContext().getFilesDir(), dir), name);
            if (!f.exists()) return notFound();
            try {
                return new WebResourceResponse(mimeOf(name), null, new FileInputStream(f));
            } catch (Exception e) {
                return notFound();
            }
        });
    }

    private static WebResourceResponse notFound() {
        WebResourceResponse r = new WebResourceResponse("text/plain", "utf-8", null);
        r.setStatusCodeAndReasonPhrase(404, "Not Found");
        return r;
    }

    private static String mimeOf(String n) {
        String e = MediaScanner.ext(n);
        switch (e) {
            case "jpg": case "jpeg": return "image/jpeg";
            case "png": return "image/png";
            case "gif": return "image/gif";
            case "webp": return "image/webp";
            case "mp4": case "m4v": return "video/mp4";
            case "webm": return "video/webm";
            default: return "application/octet-stream";
        }
    }

    // ------------------------------------------------------------------ dispatcher

    @Override
    public boolean execute(String action, JSONArray a, CallbackContext cb) throws JSONException {
        switch (action) {
            // events
            case "events":
                eventCb = cb;
                keep(cb, new JSONObject().put("type", "ready"));
                if (pendingIntent != null) {
                    pendingIntent.put("type", "intent");
                    sendEvent(pendingIntent);
                    pendingIntent = null;
                }
                onService(cb, s -> { s.ticksWanted = true; s.emitState("hello"); return null; }, true);
                return true;

            // transport
            case "setQueue": onService(cb, s -> { s.setQueue(a.getJSONArray(0), a.optInt(1, 0), a.optLong(2, 0), a.optBoolean(3, true)); return null; }, false); return true;
            case "addItems": onService(cb, s -> { s.addItems(a.getJSONArray(0), a.optInt(1, -1)); return null; }, false); return true;
            case "moveItem": onService(cb, s -> { s.moveItem(a.getInt(0), a.getInt(1)); return null; }, false); return true;
            case "removeItem": onService(cb, s -> { s.removeItem(a.getInt(0)); return null; }, false); return true;
            case "getQueue": onService(cb, s -> new JSONObject().put("items", s.queueJson()).put("state", s.stateJson("query")), false); return true;
            case "play": onService(cb, s -> { s.playFaded(); return null; }, false); return true;
            case "pause": onService(cb, s -> { s.pauseFaded(); return null; }, false); return true;
            case "toggle": onService(cb, s -> { if (s.player.isPlaying()) s.pauseFaded(); else s.playFaded(); return null; }, false); return true;
            case "stop": onService(cb, s -> { s.stopPlayback(); return null; }, false); return true;
            case "next": onService(cb, s -> { s.player.seekToNextMediaItem(); return null; }, false); return true;
            case "previous": onService(cb, s -> { s.player.seekToPrevious(); return null; }, false); return true;
            case "seek": onService(cb, s -> { s.player.seekTo(Math.max(0, a.getLong(0))); return null; }, false); return true;
            case "skipTo": onService(cb, s -> { s.player.seekTo(a.getInt(0), Math.max(0, a.optLong(1, 0))); s.playFaded(); return null; }, false); return true;
            case "setShuffle": onService(cb, s -> { s.player.setShuffleModeEnabled(a.getBoolean(0)); return null; }, false); return true;
            case "setRepeat": onService(cb, s -> { s.player.setRepeatMode(Math.max(0, Math.min(2, a.getInt(0)))); return null; }, false); return true;
            case "setVolume": onService(cb, s -> { s.setUserVolume((float) a.getDouble(0)); s.emitState("volume"); return null; }, false); return true;
            case "setSpeed": onService(cb, s -> { s.player.setPlaybackParameters(new PlaybackParameters((float) Math.max(0.25, Math.min(3.0, a.getDouble(0))))); return null; }, false); return true;
            case "setFades": onService(cb, s -> { s.setFades(a.optInt(0), a.optInt(1), a.optInt(2)); return null; }, false); return true;
            case "setSleep": onService(cb, s -> { s.setSleepTimer(a.optLong(0, 0), a.optBoolean(1, false)); return null; }, false); return true;
            case "getState": onService(cb, s -> s.stateJson("query"), false); return true;
            case "setTicks": onService(cb, s -> { s.ticksWanted = a.optBoolean(0, true); return null; }, false); return true;

            // effects
            case "fxInfo": onService(cb, s -> s.fx.info(), false); return true;
            case "fxEnable": onService(cb, s -> { s.fx.setEnabled(a.getBoolean(0)); return s.fx.info(); }, false); return true;
            case "fxBand": onService(cb, s -> { s.fx.setBand(a.getInt(0), a.getInt(1)); return null; }, false); return true;
            case "fxPreset": onService(cb, s -> { s.fx.usePreset(a.getInt(0)); return s.fx.info(); }, false); return true;
            case "fxBass": onService(cb, s -> { s.fx.setBass(a.getInt(0)); return null; }, false); return true;
            case "fxVirt": onService(cb, s -> { s.fx.setVirt(a.getInt(0)); return null; }, false); return true;
            case "setBalance": onService(cb, s -> { s.setBalance((float) a.getDouble(0)); return null; }, false); return true;
            case "setPreamp": onService(cb, s -> { s.setPreamp((float) a.getDouble(0)); return null; }, false); return true;
            case "setTrackGain": onService(cb, s -> { s.balance.setTrackGainDb((float) a.optDouble(0, 0)); return null; }, false); return true;

            // visualizer
            case "vizStart": vizCb = cb; vizFps = Math.max(10, Math.min(60, a.optInt(0, 30))); startViz(); return true;
            case "vizStop": stopViz(); cb.success(); return true;
            case "vizLatency": onService(cb, s -> { s.setVizLatency(Math.max(0, Math.min(800, a.getInt(0)))); return null; }, false); return true;

            // video
            case "openVideo":
                onService(cb, s -> {
                    Activity act = cordova.getActivity();
                    act.startActivity(new Intent(act, VideoActivity.class));
                    return null;
                }, false);
                return true;

            // storage
            case "pickFiles": pickFiles(a.optJSONArray(0), a.optBoolean(1, true), cb); return true;
            case "saveText": {
                pickCb = cb; pendingSaveText = a.optString(2, "");
                Intent si = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                si.addCategory(Intent.CATEGORY_OPENABLE);
                si.setType(a.optString(1, "text/plain"));
                si.putExtra(Intent.EXTRA_TITLE, a.optString(0, "export.txt"));
                cordova.startActivityForResult(this, si, REQ_SAVE);
                return true;
            }
            case "pickFolder": pickExcluded = a.optJSONArray(0); pickFolder(cb); return true;
            case "scanTree":
                cordova.getThreadPool().execute(() -> {
                    try { cb.success(MediaScanner.scanTree(ctx(), Uri.parse(a.getString(0)), a.optJSONArray(1), 20000)); }
                    catch (Exception e) { cb.error(msg(e)); }
                });
                return true;
            case "listTrees": cb.success(persisted()); return true;
            case "releaseUri":
                try {
                    ctx().getContentResolver().releasePersistableUriPermission(Uri.parse(a.getString(0)), Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    cb.success();
                } catch (Exception e) { cb.error(msg(e)); }
                return true;
            case "mediaStore":
                cordova.getThreadPool().execute(() -> {
                    try { cb.success(MediaScanner.queryMediaStore(ctx(), "video".equals(a.optString(0)))); }
                    catch (SecurityException e) { cb.error("PERMISSION_DENIED"); }
                    catch (Exception e) { cb.error(msg(e)); }
                });
                return true;
            case "metadata":
                cordova.getThreadPool().execute(() -> {
                    JSONArray uris = a.optJSONArray(0);
                    JSONArray out = new JSONArray();
                    for (int i = 0; uris != null && i < uris.length(); i++) {
                        out.put(MediaScanner.metadata(ctx(), uris.optString(i), a.optBoolean(1, true)));
                    }
                    cb.success(out);
                });
                return true;
            case "checkUris":
                cordova.getThreadPool().execute(() -> {
                    JSONArray uris = a.optJSONArray(0);
                    JSONArray out = new JSONArray();
                    for (int i = 0; uris != null && i < uris.length(); i++) out.put(MediaScanner.accessible(ctx(), uris.optString(i)));
                    cb.success(out);
                });
                return true;
            case "readText":
                cordova.getThreadPool().execute(() -> {
                    try { cb.success(MediaScanner.readText(ctx(), a.getString(0), a.optInt(1, 512 * 1024))); }
                    catch (Exception e) { cb.error(msg(e)); }
                });
                return true;
            case "copyBackground":
                cordova.getThreadPool().execute(() -> {
                    try { cb.success(MediaScanner.copyToPrivate(ctx(), a.getString(0), "bg", 60L * 1024 * 1024)); }
                    catch (Exception e) { cb.error(msg(e)); }
                });
                return true;
            case "launcherWallpaper":
                cordova.getThreadPool().execute(() -> {
                    try { cb.success(LauncherWallpaper.read(ctx(), a.optLong(0, 0))); }
                    catch (Exception e) { cb.error(msg(e)); }
                });
                return true;
            case "deleteBackground": {
                String name = a.optString(0).replace("/_bxc_/bg/", "");
                if (SAFE_NAME.matcher(name).matches()) {
                    //noinspection ResultOfMethodCallIgnored
                    new File(new File(ctx().getFilesDir(), "bg"), name).delete();
                }
                cb.success();
                return true;
            }
            case "storageInfo": cb.success(storageInfo()); return true;
            case "clearArtCache": cordova.getThreadPool().execute(() -> { deleteDir(new File(ctx().getFilesDir(), "art")); cb.success(); }); return true;

            // permissions
            case "checkPermissions": cb.success(permState()); return true;
            case "requestPermissions": requestPerms(a.optString(0, "media"), cb); return true;

            // app / system
            case "appInfo": cb.success(appInfo()); return true;
            case "diagnostics": cordova.getThreadPool().execute(() -> { try { cb.success(diagnostics()); } catch (Exception e) { cb.error(msg(e)); } }); return true;
            case "openUrl": openUrl(a.getString(0), cb); return true;
            case "batterySettings": {
                try {
                    Intent i = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                    cordova.getActivity().startActivity(i);
                    cb.success();
                } catch (Exception e) { cb.error(msg(e)); }
                return true;
            }
            case "appSettings": {
                Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + ctx().getPackageName()));
                cordova.getActivity().startActivity(i);
                cb.success();
                return true;
            }
            case "downloadUpdate": downloadUpdate(a.getString(0), cb); return true;
            case "updateWidgets": WidgetUpdater.updateAll(ctx()); cb.success(); return true;
            case "consumeIntent": {
                JSONObject p = pendingIntent;
                pendingIntent = null;
                cb.success(p == null ? new JSONObject() : p);
                return true;
            }
            default:
                return false;
        }
    }

    // ------------------------------------------------------------------ helpers

    interface ServiceFn { Object run(PlaybackService s) throws Exception; }

    private Context ctx() { return cordova.getContext(); }

    private static String msg(Throwable e) { return e.getMessage() == null ? e.toString() : e.getMessage(); }

    private void keep(CallbackContext cb, JSONObject o) {
        PluginResult r = new PluginResult(PluginResult.Status.OK, o);
        r.setKeepCallback(true);
        cb.sendPluginResult(r);
    }

    private void sendEvent(JSONObject o) {
        CallbackContext cb = eventCb;
        if (cb != null) keep(cb, o);
    }

    /** Runs fn on the main thread with a live PlaybackService, starting it if needed. */
    private void onService(CallbackContext cb, ServiceFn fn, boolean silent) {
        main.post(new Runnable() {
            int tries = 0;
            @Override public void run() {
                PlaybackService s = PlaybackService.instance;
                if (s == null || s.player == null) {
                    if (tries == 0) {
                        try { ctx().startService(new Intent(ctx(), PlaybackService.class)); }
                        catch (Throwable t) { if (!silent) cb.error("SERVICE: " + msg(t)); return; }
                    }
                    if (++tries > 100) { if (!silent) cb.error("SERVICE_TIMEOUT"); return; }
                    main.postDelayed(this, 30);
                    return;
                }
                try {
                    Object r = fn.run(s);
                    if (silent) return;
                    if (r instanceof JSONObject) cb.success((JSONObject) r);
                    else if (r instanceof JSONArray) cb.success((JSONArray) r);
                    else cb.success();
                } catch (Throwable t) {
                    if (!silent) cb.error(msg(t));
                }
            }
        });
    }

    // ------------------------------------------------------------------ visualizer stream

    private final Runnable vizLoop = new Runnable() {
        @Override public void run() {
            if (!vizRunning || vizCb == null) return;
            PlaybackService s = PlaybackService.instance;
            if (s != null) s.tap.setEnabled(true);
            if (s != null && s.player != null && s.player.isPlaying()) {
                PluginResult r = new PluginResult(PluginResult.Status.OK, s.tap.snapshot());
                r.setKeepCallback(true);
                vizCb.sendPluginResult(r);
            }
            main.postDelayed(this, 1000 / vizFps);
        }
    };

    private void startViz() {
        PlaybackService s = PlaybackService.instance;
        if (s != null) s.tap.setEnabled(true);
        vizRunning = true;
        main.removeCallbacks(vizLoop);
        main.post(vizLoop);
    }

    private void stopViz() {
        vizRunning = false;
        main.removeCallbacks(vizLoop);
        PlaybackService s = PlaybackService.instance;
        if (s != null) s.tap.setEnabled(false);
    }

    // ------------------------------------------------------------------ SAF pickers

    private void pickFiles(JSONArray mimes, boolean multiple, CallbackContext cb) {
        pickCb = cb;
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("*/*");
        String[] types;
        if (mimes != null && mimes.length() > 0) {
            types = new String[mimes.length()];
            for (int k = 0; k < mimes.length(); k++) types[k] = mimes.optString(k);
        } else {
            types = new String[]{"audio/*", "video/*"};
        }
        i.putExtra(Intent.EXTRA_MIME_TYPES, types);
        i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multiple);
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        cordova.startActivityForResult(this, i, REQ_PICK_FILES);
    }

    private void pickFolder(CallbackContext cb) {
        pickCb = cb;
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        cordova.startActivityForResult(this, i, REQ_PICK_TREE);
    }

    @Override
    public void onActivityResult(int requestCode, int resultCode, Intent data) {
        CallbackContext cb = pickCb;
        pickCb = null;
        if (cb == null) return;
        if (resultCode != Activity.RESULT_OK || data == null) { cb.error("CANCELLED"); return; }
        if (requestCode == REQ_PICK_FILES) {
            List<Uri> uris = new ArrayList<>();
            if (data.getClipData() != null) {
                for (int k = 0; k < data.getClipData().getItemCount(); k++) uris.add(data.getClipData().getItemAt(k).getUri());
            } else if (data.getData() != null) {
                uris.add(data.getData());
            }
            cordova.getThreadPool().execute(() -> {
                JSONArray out = new JSONArray();
                for (Uri u : uris) {
                    try { ctx().getContentResolver().takePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION); }
                    catch (Exception ignored) {}
                    out.put(describe(u, "saf"));
                }
                cb.success(out);
            });
        } else if (requestCode == REQ_SAVE) {
            Uri out = data.getData();
            String text = pendingSaveText; pendingSaveText = null;
            if (out == null) { cb.error("NO_URI"); return; }
            cordova.getThreadPool().execute(() -> {
                try (java.io.OutputStream os = ctx().getContentResolver().openOutputStream(out, "wt")) {
                    os.write((text == null ? "" : text).getBytes(java.nio.charset.StandardCharsets.UTF_8));
                    cb.success(out.toString());
                } catch (Exception e) { cb.error(msg(e)); }
            });
        } else if (requestCode == REQ_PICK_TREE) {
            Uri tree = data.getData();
            if (tree == null) { cb.error("NO_TREE"); return; }
            try { ctx().getContentResolver().takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION); }
            catch (Exception ignored) {}
            cordova.getThreadPool().execute(() -> {
                try {
                    JSONObject o = new JSONObject();
                    o.put("tree", tree.toString());
                    o.put("files", MediaScanner.scanTree(ctx(), tree, pickExcluded, 20000));
                    cb.success(o);
                } catch (Exception e) { cb.error(msg(e)); }
            });
        }
    }

    private JSONObject describe(Uri u, String source) {
        JSONObject o = new JSONObject();
        try {
            o.put("uri", u.toString());
            o.put("source", source);
            try (Cursor c = ctx().getContentResolver().query(u, new String[]{android.provider.OpenableColumns.DISPLAY_NAME, android.provider.OpenableColumns.SIZE}, null, null, null)) {
                if (c != null && c.moveToFirst()) {
                    o.put("name", c.getString(0));
                    o.put("size", c.getLong(1));
                }
            } catch (Exception ignored) {}
            if (!o.has("name")) o.put("name", u.getLastPathSegment());
            o.put("mime", ctx().getContentResolver().getType(u));
            o.put("folder", "Archivos seleccionados");
        } catch (JSONException ignored) {}
        return o;
    }

    private JSONArray persisted() {
        JSONArray out = new JSONArray();
        for (UriPermission p : ctx().getContentResolver().getPersistedUriPermissions()) {
            JSONObject o = new JSONObject();
            try {
                o.put("uri", p.getUri().toString());
                o.put("read", p.isReadPermission());
                o.put("time", p.getPersistedTime());
                o.put("tree", DocumentsContractCompat.isTree(p.getUri()));
            } catch (JSONException ignored) {}
            out.put(o);
        }
        return out;
    }

    /** Small local helper to avoid an extra dependency. */
    static final class DocumentsContractCompat {
        static boolean isTree(Uri u) {
            List<String> seg = u.getPathSegments();
            return seg.size() >= 2 && "tree".equals(seg.get(0)) && seg.size() == 2;
        }
    }

    // ------------------------------------------------------------------ intents & deep links

    private JSONObject parseIntent(Intent intent) {
        if (intent == null || intent.getAction() == null) return null;
        try {
            String action = intent.getAction();
            JSONObject o = new JSONObject();
            JSONArray items = new JSONArray();
            if (Intent.ACTION_VIEW.equals(action) && intent.getData() != null) {
                Uri d = intent.getData();
                if ("bxcmedia".equals(d.getScheme())) {
                    o.put("action", "deeplink");
                    o.put("host", d.getHost() == null ? "" : d.getHost());
                    o.put("query", d.getQuery() == null ? "" : d.getQuery());
                    String q = d.getQueryParameter("q");
                    if (q != null) o.put("q", q.length() > 200 ? q.substring(0, 200) : q);
                    return o;
                }
                if ("content".equals(d.getScheme()) || "file".equals(d.getScheme())) items.put(describe(d, "share"));
            } else if (Intent.ACTION_SEND.equals(action)) {
                Uri u = intent.getParcelableExtra(Intent.EXTRA_STREAM);
                if (u != null) items.put(describe(u, "share"));
            } else if (Intent.ACTION_SEND_MULTIPLE.equals(action)) {
                ArrayList<Uri> list = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
                if (list != null) for (Uri u : list) if (u != null) items.put(describe(u, "share"));
            }
            if (items.length() == 0) return null;
            for (int k = 0; k < items.length(); k++) {
                Uri u = Uri.parse(items.getJSONObject(k).getString("uri"));
                try { ctx().getContentResolver().takePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION); }
                catch (Exception ignored) { /* temporary grant only */ }
            }
            o.put("action", "play");
            o.put("items", items);
            intent.setAction(Intent.ACTION_MAIN); // consume
            return o;
        } catch (Exception e) {
            return null;
        }
    }

    // ------------------------------------------------------------------ permissions

    private String[] permsFor(String kind) {
        if ("notifications".equals(kind)) {
            return Build.VERSION.SDK_INT >= 33 ? new String[]{Manifest.permission.POST_NOTIFICATIONS} : new String[0];
        }
        if (Build.VERSION.SDK_INT >= 33) {
            return new String[]{Manifest.permission.READ_MEDIA_AUDIO, Manifest.permission.READ_MEDIA_VIDEO};
        }
        return new String[]{Manifest.permission.READ_EXTERNAL_STORAGE};
    }

    private JSONObject permState() throws JSONException {
        JSONObject o = new JSONObject();
        o.put("media", all(permsFor("media")));
        o.put("notifications", all(permsFor("notifications")));
        PowerManager pm = (PowerManager) ctx().getSystemService(Context.POWER_SERVICE);
        o.put("batteryUnrestricted", pm != null && pm.isIgnoringBatteryOptimizations(ctx().getPackageName()));
        o.put("installPackages", Build.VERSION.SDK_INT < 26 || ctx().getPackageManager().canRequestPackageInstalls());
        o.put("sdk", Build.VERSION.SDK_INT);
        return o;
    }

    private boolean all(String[] perms) {
        for (String p : perms) if (!cordova.hasPermission(p)) return false;
        return true;
    }

    private void requestPerms(String kind, CallbackContext cb) {
        String[] perms = permsFor(kind);
        if (perms.length == 0 || all(perms)) {
            try { cb.success(permState()); } catch (JSONException e) { cb.error(msg(e)); }
            return;
        }
        permCb = cb;
        cordova.requestPermissions(this, REQ_PERMS, perms);
    }

    @Override
    public void onRequestPermissionResult(int requestCode, String[] permissions, int[] grantResults) throws JSONException {
        if (requestCode != REQ_PERMS || permCb == null) return;
        CallbackContext cb = permCb;
        permCb = null;
        cb.success(permState());
    }

    // ------------------------------------------------------------------ app info / diagnostics

    private JSONObject appInfo() throws JSONException {
        JSONObject o = new JSONObject();
        try {
            PackageInfo pi = ctx().getPackageManager().getPackageInfo(ctx().getPackageName(), 0);
            o.put("version", pi.versionName);
            o.put("versionCode", Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : pi.versionCode);
            o.put("installed", pi.firstInstallTime);
            o.put("updated", pi.lastUpdateTime);
        } catch (PackageManager.NameNotFoundException ignored) {}
        o.put("package", ctx().getPackageName());
        o.put("android", Build.VERSION.RELEASE);
        o.put("sdk", Build.VERSION.SDK_INT);
        o.put("device", Build.MANUFACTURER + " " + Build.MODEL);
        o.put("author", "BXC Jaime A. Zegpi B.");
        return o;
    }

    private JSONObject diagnostics() throws Exception {
        JSONObject o = appInfo();
        o.put("permissions", permState());
        o.put("serviceRunning", PlaybackService.instance != null);
        PlaybackService s = PlaybackService.instance;
        if (s != null) o.put("effects", s.fx.info());
        o.put("persistedUris", ctx().getContentResolver().getPersistedUriPermissions().size());
        TreeSet<String> audio = new TreeSet<>(), video = new TreeSet<>();
        for (MediaCodecInfo info : new MediaCodecList(MediaCodecList.REGULAR_CODECS).getCodecInfos()) {
            if (info.isEncoder()) continue;
            for (String t : info.getSupportedTypes()) {
                if (t.startsWith("audio/")) audio.add(t);
                else if (t.startsWith("video/")) video.add(t);
            }
        }
        o.put("audioDecoders", new JSONArray(audio));
        o.put("videoDecoders", new JSONArray(video));
        o.put("storage", storageInfo());
        Runtime rt = Runtime.getRuntime();
        o.put("heapUsedMb", (rt.totalMemory() - rt.freeMemory()) / (1024 * 1024));
        o.put("heapMaxMb", rt.maxMemory() / (1024 * 1024));
        return o;
    }

    private JSONObject storageInfo() {
        JSONObject o = new JSONObject();
        try {
            o.put("artBytes", dirSize(new File(ctx().getFilesDir(), "art")));
            o.put("bgBytes", dirSize(new File(ctx().getFilesDir(), "bg")));
            o.put("cacheBytes", dirSize(ctx().getCacheDir()));
            o.put("freeBytes", ctx().getFilesDir().getFreeSpace());
        } catch (JSONException ignored) {}
        return o;
    }

    private static long dirSize(File d) {
        long t = 0;
        File[] fs = d.listFiles();
        if (fs == null) return 0;
        for (File f : fs) t += f.isDirectory() ? dirSize(f) : f.length();
        return t;
    }

    private static void deleteDir(File d) {
        File[] fs = d.listFiles();
        if (fs == null) return;
        //noinspection ResultOfMethodCallIgnored
        for (File f : fs) f.delete();
    }

    private void openUrl(String url, CallbackContext cb) {
        if (!(url.startsWith("https://") || url.startsWith("mailto:"))) { cb.error("URL_NOT_ALLOWED"); return; }
        try {
            Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            cordova.getActivity().startActivity(i);
            cb.success();
        } catch (Exception e) { cb.error(msg(e)); }
    }

    // ------------------------------------------------------------------ self-update from GitHub Releases

    private void downloadUpdate(String url, CallbackContext cb) {
        if (!url.startsWith(UPDATE_PREFIX) || !url.endsWith(".apk")) { cb.error("URL_NOT_ALLOWED"); return; }
        Context c = ctx();
        if (Build.VERSION.SDK_INT >= 26 && !c.getPackageManager().canRequestPackageInstalls()) {
            Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + c.getPackageName()));
            cordova.getActivity().startActivity(i);
            cb.error("NEEDS_INSTALL_PERMISSION");
            return;
        }
        File dir = c.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        if (dir == null) { cb.error("NO_STORAGE"); return; }
        File target = new File(dir, "BXC-MediaPlayer-update.apk");
        //noinspection ResultOfMethodCallIgnored
        target.delete();
        DownloadManager dm = (DownloadManager) c.getSystemService(Context.DOWNLOAD_SERVICE);
        DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url))
                .setTitle("BXC-MediaPlayer")
                .setDescription("Descargando actualización")
                .setMimeType("application/vnd.android.package-archive")
                .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE)
                .setDestinationUri(Uri.fromFile(target));
        final long id = dm.enqueue(req);
        if (downloadReceiver != null) {
            try { c.unregisterReceiver(downloadReceiver); } catch (Throwable ignored) {}
        }
        downloadReceiver = new BroadcastReceiver() {
            @Override public void onReceive(Context context, Intent intent) {
                if (intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1) != id) return;
                try { c.unregisterReceiver(this); } catch (Throwable ignored) {}
                downloadReceiver = null;
                DownloadManager.Query q = new DownloadManager.Query().setFilterById(id);
                try (Cursor cur = dm.query(q)) {
                    if (cur != null && cur.moveToFirst()
                            && cur.getInt(cur.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS)) == DownloadManager.STATUS_SUCCESSFUL) {
                        Uri apk = FileProvider.getUriForFile(c, c.getPackageName() + ".bxc.fileprovider", target);
                        Intent install = new Intent(Intent.ACTION_VIEW)
                                .setDataAndType(apk, "application/vnd.android.package-archive")
                                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                        cordova.getActivity().startActivity(install);
                        cb.success("INSTALLING");
                    } else {
                        cb.error("DOWNLOAD_FAILED");
                    }
                } catch (Exception e) { cb.error(msg(e)); }
            }
        };
        ContextCompat.registerReceiver(c, downloadReceiver,
                new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE), ContextCompat.RECEIVER_EXPORTED);
        PluginResult r = new PluginResult(PluginResult.Status.OK, "DOWNLOADING");
        r.setKeepCallback(true);
        cb.sendPluginResult(r);
    }
}
