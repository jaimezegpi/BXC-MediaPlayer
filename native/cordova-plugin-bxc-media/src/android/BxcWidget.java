package cl.bxc.mediaplayer.media;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;

/** Base class of the native BXC home-screen widgets. */
public abstract class BxcWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        WidgetUpdater.update(ctx, mgr, ids, WidgetUpdater.layoutFor(getClass()));
    }
}
