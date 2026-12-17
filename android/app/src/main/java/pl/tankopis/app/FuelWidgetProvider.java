package pl.tankopis.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;

/** Home screen widget: last fuel consumption of the last viewed vehicle and a quick "add fill-up" button. */
public class FuelWidgetProvider extends AppWidgetProvider {

    @Override
    public void onUpdate(Context ctx, AppWidgetManager manager, int[] ids) {
        SharedPreferences p = ctx.getSharedPreferences(WidgetPlugin.PREFS, Context.MODE_PRIVATE);
        String vehicleId = p.getString("vehicleId", "");
        RemoteViews views = new RemoteViews(ctx.getPackageName(), R.layout.widget_fuel);
        views.setTextViewText(R.id.widget_name, vehicleId.isEmpty() ? "Tankopis" : p.getString("name", ""));
        views.setTextViewText(R.id.widget_value, p.getString("value", "—"));
        views.setTextViewText(R.id.widget_detail, vehicleId.isEmpty() ? "Otwórz pojazd w aplikacji" : p.getString("detail", ""));
        String base = vehicleId.isEmpty() ? "/" : "/vehicle/" + vehicleId;
        views.setOnClickPendingIntent(R.id.widget_root, open(ctx, 1, base));
        views.setOnClickPendingIntent(R.id.widget_add, open(ctx, 2, vehicleId.isEmpty() ? "/" : base + "/event/new"));
        for (int id : ids) manager.updateAppWidget(id, views);
    }

    private static PendingIntent open(Context ctx, int requestCode, String route) {
        Intent i = new Intent(ctx, MainActivity.class)
            .setAction("pl.tankopis.app.OPEN_" + requestCode)
            .putExtra(WidgetPlugin.EXTRA_ROUTE, route)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(ctx, requestCode, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void refreshAll(Context ctx) {
        AppWidgetManager m = AppWidgetManager.getInstance(ctx);
        int[] ids = m.getAppWidgetIds(new ComponentName(ctx, FuelWidgetProvider.class));
        if (ids.length > 0) new FuelWidgetProvider().onUpdate(ctx, m, ids);
    }
}
