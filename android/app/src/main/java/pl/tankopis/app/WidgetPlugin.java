package pl.tankopis.app;

import android.content.Context;
import android.content.Intent;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Bridge between the web app and the home screen widget: stores what the widget shows and hands widget taps back as app routes. */
@CapacitorPlugin(name = "TankopisWidget")
public class WidgetPlugin extends Plugin {
    static final String PREFS = "tankopis_widget";
    static final String EXTRA_ROUTE = "pl.tankopis.app.ROUTE";

    @PluginMethod
    public void update(PluginCall call) {
        Context ctx = getContext();
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString("vehicleId", call.getString("vehicleId", ""))
            .putString("name", call.getString("name", ""))
            .putString("value", call.getString("value", "—"))
            .putString("detail", call.getString("detail", ""))
            .apply();
        FuelWidgetProvider.refreshAll(ctx);
        call.resolve();
    }

    /** Route the app was started with from the widget, given once. */
    @PluginMethod
    public void consumeRoute(PluginCall call) {
        JSObject ret = new JSObject();
        Intent intent = getActivity().getIntent();
        if (intent != null && intent.hasExtra(EXTRA_ROUTE)) {
            ret.put("route", intent.getStringExtra(EXTRA_ROUTE));
            intent.removeExtra(EXTRA_ROUTE);
        }
        call.resolve(ret);
    }

    /** App already running (singleTask): a widget tap arrives here. */
    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (intent != null && intent.hasExtra(EXTRA_ROUTE)) {
            JSObject data = new JSObject();
            data.put("route", intent.getStringExtra(EXTRA_ROUTE));
            intent.removeExtra(EXTRA_ROUTE);
            notifyListeners("route", data, true);
        }
    }
}
