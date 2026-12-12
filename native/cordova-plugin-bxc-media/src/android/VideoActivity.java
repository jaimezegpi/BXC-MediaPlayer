package cl.bxc.mediaplayer.media;

import android.app.Activity;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;

import androidx.annotation.OptIn;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.ui.PlayerView;

/**
 * Full-screen native video surface bound to the same ExoPlayer used by the
 * PlaybackService, so video keeps the same queue, MediaSession and controls.
 */
@OptIn(markerClass = UnstableApi.class)
public class VideoActivity extends Activity {
    private PlayerView view;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        view = new PlayerView(this);
        view.setBackgroundColor(Color.BLACK);
        view.setShowShuffleButton(true);
        view.setShowNextButton(true);
        view.setShowPreviousButton(true);
        view.setKeepContentOnPlayerReset(true);
        setContentView(view);
        hideSystemUi();
    }

    @Override
    protected void onStart() {
        super.onStart();
        PlaybackService s = PlaybackService.instance;
        if (s == null || s.player == null) { finish(); return; }
        view.setPlayer(s.player);
    }

    @Override
    protected void onStop() {
        view.setPlayer(null);
        super.onStop();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemUi();
    }

    @SuppressWarnings("deprecation")
    private void hideSystemUi() {
        if (Build.VERSION.SDK_INT >= 19) {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
    }
}
