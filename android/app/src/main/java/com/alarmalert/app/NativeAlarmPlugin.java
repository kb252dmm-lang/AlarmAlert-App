package com.alarmalert.app;

import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;

@CapacitorPlugin(name = "NativeAlarm")
public class NativeAlarmPlugin extends Plugin {

    @PluginMethod
    public void scheduleAlarms(PluginCall call) {
        Context ctx = getContext();
        AlarmScheduler.cancelAllScheduled(ctx);

        JSArray alarms = call.getArray("alarms");
        boolean vibrationEnabled = call.getBoolean("vibrationEnabled", true);
        boolean alertsEnabled = call.getBoolean("alertsEnabled", true);
        int scheduledCount = 0;

        if (alarms != null) {
            for (int i = 0; i < alarms.length(); i++) {
                try {
                    JSONObject item = alarms.getJSONObject(i);
                    if (!item.optBoolean("enabled", false)) continue;
                    String id = item.optString("id", "alarm_" + i);
                    String time = item.optString("time", "");
                    if (!time.contains(":")) continue;
                    String label = item.optString("label", item.optString("locationLabel", "AlarmAlert"));
                    String oblast = item.optString("oblastNameUa", "");
                    String conditions = alertsEnabled ? item.optString("conditionsCsv", "") : "";
                    long triggerAt = AlarmScheduler.computeNextTriggerMillis(time);
                    AlarmScheduler.scheduleSingleAlarm(
                        ctx,
                        id,
                        time,
                        label,
                        oblast,
                        conditions,
                        vibrationEnabled,
                        triggerAt
                    );
                    scheduledCount++;
                } catch (Exception ignored) {
                }
            }
        }

        JSObject ret = new JSObject();
        ret.put("scheduledCount", scheduledCount);
        call.resolve(ret);
    }

    @PluginMethod
    public void triggerNow(PluginCall call) {
        Context ctx = getContext();
        String alarmId = call.getString("alarmId", "test_now");
        String time = call.getString("time", "07:00");
        String label = call.getString("label", "AlarmAlert");
        String oblast = call.getString("oblast", "");
        String conditions = call.getString("conditions", "");
        boolean vibrationEnabled = call.getBoolean("vibrationEnabled", true);

        Intent svc = new Intent(ctx, AlarmRingService.class);
        svc.setAction(AlarmRingService.ACTION_START);
        svc.putExtra("alarmId", alarmId);
        svc.putExtra("time", time);
        svc.putExtra("label", label);
        svc.putExtra("oblast", oblast);
        svc.putExtra("conditions", conditions);
        svc.putExtra("vibration", vibrationEnabled);
        ContextCompat.startForegroundService(ctx, svc);

        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void stopRinging(PluginCall call) {
        Context ctx = getContext();
        Intent stopIntent = new Intent(ctx, AlarmRingService.class);
        stopIntent.setAction(AlarmRingService.ACTION_STOP);
        ctx.startService(stopIntent);
        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void checkFullScreenPermission(PluginCall call) {
        boolean canFullScreen = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            NotificationManager nm = (NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                canFullScreen = nm.canUseFullScreenIntent();
            }
        }
        JSObject ret = new JSObject();
        ret.put("canUseFullScreenIntent", canFullScreen);
        call.resolve(ret);
    }

    @PluginMethod
    public void openFullScreenSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            try {
                Intent intent = new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT);
                intent.setData(Uri.parse("package:" + getContext().getPackageName()));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
            } catch (Exception ignored) {
            }
        }
        call.resolve();
    }
}
