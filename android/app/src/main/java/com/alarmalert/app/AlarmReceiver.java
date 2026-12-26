package com.alarmalert.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

public class AlarmReceiver extends BroadcastReceiver {
    private static final String SILENT_CHANNEL_ID = "alarmalert_silent_v2";

    @Override
    public void onReceive(Context context, Intent intent) {
        String alarmId = intent.getStringExtra("alarmId");
        String time = intent.getStringExtra("time");
        String label = intent.getStringExtra("label");
        String oblast = intent.getStringExtra("oblast");
        String conditions = intent.getStringExtra("conditions");
        boolean vibration = intent.getBooleanExtra("vibration", true);

        if (alarmId == null) alarmId = "alarm";
        if (time == null) time = "07:00";
        if (label == null) label = "AlarmAlert";
        if (oblast == null) oblast = "";
        if (conditions == null) conditions = "";

        final String fAlarmId = alarmId;
        final String fTime = time;
        final String fLabel = label;
        final String fOblast = oblast;
        final String fConditions = conditions;
        final boolean fVibration = vibration;

        PendingResult pendingResult = goAsync();
        new Thread(() -> {
            try {
                boolean checkAlert = fConditions.contains("alert") && !fOblast.isEmpty();
                if (checkAlert && isOblastInAirAlert(fOblast)) {
                    // Активна повітряна тривога — НЕ будимо, тихо переносимо на +5 хв і показуємо тихе сповіщення!
                    String postponedTo = AlarmScheduler.addMinutes(fTime, 5);
                    AlarmScheduler.scheduleSingleAlarm(
                        context,
                        fAlarmId,
                        postponedTo,
                        fLabel,
                        fOblast,
                        fConditions,
                        fVibration,
                        System.currentTimeMillis() + 5 * 60 * 1000L
                    );
                    postSilentPostponeNotification(
                        context,
                        "Будильник " + fTime + " перенесено на " + postponedTo + " (+5 хв)",
                        "Повітряна тривога: " + fOblast + " · Тихе сповіщення без звуку"
                    );
                    return;
                }

                // Немає тривоги — запускаємо повноекранний будильник + системний звук + вібрацію!
                Intent svc = new Intent(context, AlarmRingService.class);
                svc.setAction(AlarmRingService.ACTION_START);
                svc.putExtra("alarmId", fAlarmId);
                svc.putExtra("time", fTime);
                svc.putExtra("label", fLabel);
                svc.putExtra("oblast", fOblast);
                svc.putExtra("conditions", fConditions);
                svc.putExtra("vibration", fVibration);
                ContextCompat.startForegroundService(context, svc);
            } finally {
                pendingResult.finish();
            }
        }).start();
    }

    private boolean isOblastInAirAlert(String targetOblast) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL("https://alarmalert-app.onrender.com/api/alerts");
            conn = (HttpURLConnection) url.openConnection();
            conn.setConnectTimeout(3000);
            conn.setReadTimeout(3000);
            conn.setRequestMethod("GET");
            if (conn.getResponseCode() != 200) return false;

            StringBuilder sb = new StringBuilder();
            try (BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = br.readLine()) != null) {
                    sb.append(line);
                }
            }
            JSONObject json = new JSONObject(sb.toString());
            JSONObject states = json.optJSONObject("states");
            if (states == null) return false;

            if (states.has(targetOblast)) {
                JSONObject entry = states.optJSONObject(targetOblast);
                return entry != null && entry.optBoolean("alertnow", false);
            }
            String stem = targetOblast.toLowerCase().replace("область", "").replace("обл.", "").trim();
            java.util.Iterator<String> keys = states.keys();
            while (keys.hasNext()) {
                String k = keys.next();
                if (k.toLowerCase().contains(stem)) {
                    JSONObject entry = states.optJSONObject(k);
                    if (entry != null) {
                        return entry.optBoolean("alertnow", false);
                    }
                }
            }
        } catch (Exception ignored) {
        } finally {
            if (conn != null) conn.disconnect();
        }
        return false;
    }

    private void postSilentPostponeNotification(Context context, String title, String body) {
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            if (nm.getNotificationChannel(SILENT_CHANNEL_ID) == null) {
                NotificationChannel ch = new NotificationChannel(
                    SILENT_CHANNEL_ID,
                    "Тихе перенесення (+5 хв)",
                    NotificationManager.IMPORTANCE_DEFAULT
                );
                ch.setSound(null, null);
                ch.enableVibration(false);
                ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
                nm.createNotificationChannel(ch);
            }
        }
        Notification notif = new NotificationCompat.Builder(context, SILENT_CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title)
            .setContentText(body)
            .setSilent(true)
            .setAutoCancel(true)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .build();
        nm.notify(8801 + (int) (System.currentTimeMillis() % 1000), notif);
    }
}
