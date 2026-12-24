package cl.bxc.mediaplayer.media;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import androidx.core.content.ContextCompat;

/**
 * Integration SDK — remote control by broadcast.
 *
 * Exported, but protected by the custom permission
 * "cl.bxc.mediaplayer.permission.CONTROL" (protectionLevel=dangerous):
 * a third-party app must declare it and the user must grant it.
 *
 * Actions: cl.bxc.mediaplayer.action.{PLAY,PAUSE,TOGGLE,NEXT,PREVIOUS,STOP,SEEK}
 * (SEEK takes long extra "positionMs").
 */
public class ControlReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent intent) {
        String action = intent == null ? null : intent.getAction();
        if (action == null || !action.startsWith("cl.bxc.mediaplayer.action.")) return;
        switch (action) {
            case PlaybackService.ACTION_PLAY: case PlaybackService.ACTION_PAUSE:
            case PlaybackService.ACTION_TOGGLE: case PlaybackService.ACTION_NEXT:
            case PlaybackService.ACTION_PREVIOUS: case PlaybackService.ACTION_STOP:
            case PlaybackService.ACTION_SEEK:
                break;
            default:
                return; // unknown action: ignore
        }
        long pos = Math.max(-1, intent.getLongExtra("positionMs", -1));
        PlaybackService s = PlaybackService.instance;
        if (s != null) {
            s.handleExternalAction(action, pos);
            return;
        }
        // Nothing is playing: starting a foreground service only to pause/stop/seek would crash it.
        if (PlaybackService.ACTION_PAUSE.equals(action) || PlaybackService.ACTION_STOP.equals(action)
                || PlaybackService.ACTION_SEEK.equals(action)) return;
        try {
            Intent i = new Intent(ctx, PlaybackService.class).setAction(action).putExtra("positionMs", pos);
            ContextCompat.startForegroundService(ctx, i);
        } catch (Throwable ignored) {
            // Android 12+ may forbid starting a foreground service from the background.
            // Clients should then use a Media3 MediaController (see docs/INTEGRATION-SDK.md).
        }
    }
}
