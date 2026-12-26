package com.alarmalert.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import java.util.Calendar;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

public class AlarmScheduler {
    private static final String PREFS_NAME = "alarmalert_native_alarms";
    private static final String KEY_IDS = "scheduled_ids";

    public static int requestCodeForId(String alarmId) {
        return 30000 + Math.abs(alarmId.hashCode() % 20000);
    }

    public static String addMinutes(String hhmm, int deltaMin) {
        try {
            String[] parts = hhmm.split(":");
            int h = Integer.parseInt(parts[0]);
            int m = Integer.parseInt(parts[1]);
            int total = (h * 60 + m + deltaMin) % (24 * 60);
            if (total < 0) total += 24 * 60;
            return String.format(Locale.US, "%02d:%02d", total / 60, total % 60);
        } catch (Exception e) {
            return hhmm;
        }
    }

    public static long computeNextTriggerMillis(String hhmm) {
        String[] parts = hhmm.split(":");
        int hour = Integer.parseInt(parts[0]);
        int minute = Integer.parseInt(parts[1]);
        Calendar cal = Calendar.getInstance();
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        cal.set(Calendar.HOUR_OF_DAY, hour);
        cal.set(Calendar.MINUTE, minute);
        if (cal.getTimeInMillis() <= System.currentTimeMillis() + 3000L) {
            cal.add(Calendar.DAY_OF_YEAR, 1);
        }
        return cal.getTimeInMillis();
    }

    public static void cancelAllScheduled(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        Set<String> ids = prefs.getStringSet(KEY_IDS, new HashSet<>());
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am != null && ids != null) {
            for (String id : ids) {
                Intent intent = new Intent(context, AlarmReceiver.class);
                PendingIntent pi = PendingIntent.getBroadcast(
                    context,
                    requestCodeForId(id),
                    intent,
                    PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE
                );
                if (pi != null) {
                    am.cancel(pi);
                    pi.cancel();
                }
            }
        }
        prefs.edit().remove(KEY_IDS).apply();
    }

    public static void scheduleSingleAlarm(
        Context context,
        String alarmId,
        String time,
        String label,
        String oblast,
        String conditions,
        boolean vibrationEnabled,
        long triggerAtMillis
    ) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;

        Intent intent = new Intent(context, AlarmReceiver.class);
        intent.putExtra("alarmId", alarmId);
        intent.putExtra("time", time);
        intent.putExtra("label", label);
        intent.putExtra("oblast", oblast);
        intent.putExtra("conditions", conditions);
        intent.putExtra("vibration", vibrationEnabled);

        int reqCode = requestCodeForId(alarmId);
        PendingIntent operation = PendingIntent.getBroadcast(
            context,
            reqCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent showIntent = new Intent(context, MainActivity.class);
        PendingIntent showPending = PendingIntent.getActivity(
            context,
            reqCode + 1,
            showIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        try {
            // setAlarmClock прокидає телефон навіть із глибокого сну (Doze) і показує значок будильника в системі!
            AlarmManager.AlarmClockInfo info = new AlarmManager.AlarmClockInfo(triggerAtMillis, showPending);
            am.setAlarmClock(info, operation);
        } catch (SecurityException se) {
            // Резерв, якщо точний дозвіл ще не надано
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, operation);
            } else {
                am.set(AlarmManager.RTC_WAKEUP, triggerAtMillis, operation);
            }
        }

        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        Set<String> ids = new HashSet<>(prefs.getStringSet(KEY_IDS, new HashSet<>()));
        ids.add(alarmId);
        prefs.edit().putStringSet(KEY_IDS, ids).apply();
    }
}
