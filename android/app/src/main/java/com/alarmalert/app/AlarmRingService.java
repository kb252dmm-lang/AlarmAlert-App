package com.alarmalert.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import androidx.core.app.NotificationCompat;

public class AlarmRingService extends Service {
    public static final String CHANNEL_ALARM_FULLSCREEN = "alarmalert_fullscreen_alarm_v1";
    public static final String ACTION_START = "com.alarmalert.app.ACTION_START_ALARM";
    public static final String ACTION_STOP = "com.alarmalert.app.ACTION_STOP_ALARM";
    public static final String ACTION_SNOOZE = "com.alarmalert.app.ACTION_SNOOZE_ALARM";
    public static final int FOREGROUND_NOTIF_ID = 9901;

    private MediaPlayer mediaPlayer;
    private Vibrator vibrator;
    private PowerManager.WakeLock wakeLock;

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : ACTION_START;

        if (ACTION_STOP.equals(action)) {
            stopAlarmAndSelf();
            return START_NOT_STICKY;
        }

        if (ACTION_SNOOZE.equals(action)) {
            String time = intent.getStringExtra("time");
            String label = intent.getStringExtra("label");
            String oblast = intent.getStringExtra("oblast");
            String conditions = intent.getStringExtra("conditions");
            boolean vibration = intent.getBooleanExtra("vibration", true);
            String snoozedTime = AlarmScheduler.addMinutes(time != null ? time : "07:00", 5);
            AlarmScheduler.scheduleSingleAlarm(
                this,
                "snooze_" + System.currentTimeMillis(),
                snoozedTime,
                (label != null && !label.isEmpty() ? label : "Будильник") + " (+5 хв)",
                oblast != null ? oblast : "",
                conditions != null ? conditions : "",
                vibration,
                System.currentTimeMillis() + 5 * 60 * 1000L
            );
            stopAlarmAndSelf();
            return START_NOT_STICKY;
        }

        String alarmId = intent != null ? intent.getStringExtra("alarmId") : "alarm";
        String time = intent != null && intent.getStringExtra("time") != null ? intent.getStringExtra("time") : "07:00";
        String label = intent != null && intent.getStringExtra("label") != null ? intent.getStringExtra("label") : "AlarmAlert";
        String oblast = intent != null && intent.getStringExtra("oblast") != null ? intent.getStringExtra("oblast") : "";
        String conditions = intent != null && intent.getStringExtra("conditions") != null ? intent.getStringExtra("conditions") : "";
        boolean vibrationEnabled = intent == null || intent.getBooleanExtra("vibration", true);

        acquireWakeLock();
        ensureAlarmChannel();

        Intent fullScreenIntent = new Intent(this, AlarmRingActivity.class);
        fullScreenIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        fullScreenIntent.putExtra("alarmId", alarmId);
        fullScreenIntent.putExtra("time", time);
        fullScreenIntent.putExtra("label", label);
        fullScreenIntent.putExtra("oblast", oblast);
        fullScreenIntent.putExtra("conditions", conditions);
        fullScreenIntent.putExtra("vibration", vibrationEnabled);

        PendingIntent fullScreenPendingIntent = PendingIntent.getActivity(
            this,
            9902,
            fullScreenIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent stopIntent = new Intent(this, AlarmRingService.class);
        stopIntent.setAction(ACTION_STOP);
        PendingIntent stopPendingIntent = PendingIntent.getService(
            this,
            9903,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent snoozeIntent = new Intent(this, AlarmRingService.class);
        snoozeIntent.setAction(ACTION_SNOOZE);
        snoozeIntent.putExtra("time", time);
        snoozeIntent.putExtra("label", label);
        snoozeIntent.putExtra("oblast", oblast);
        snoozeIntent.putExtra("conditions", conditions);
        snoozeIntent.putExtra("vibration", vibrationEnabled);
        PendingIntent snoozePendingIntent = PendingIntent.getService(
            this,
            9904,
            snoozeIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Notification notification = new NotificationCompat.Builder(this, CHANNEL_ALARM_FULLSCREEN)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("Будильник " + time + " — AlarmAlert")
            .setContentText(label)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setAutoCancel(false)
            .setContentIntent(fullScreenPendingIntent)
            .setFullScreenIntent(fullScreenPendingIntent, true)
            .addAction(0, "Вимкнути", stopPendingIntent)
            .addAction(0, "Відкласти +5 хв", snoozePendingIntent)
            .build();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(FOREGROUND_NOTIF_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        } else {
            startForeground(FOREGROUND_NOTIF_ID, notification);
        }

        // Відкриваємо повноекранний інтерфейс будильника поверх заблокованого екрана
        try {
            startActivity(fullScreenIntent);
        } catch (Exception ignored) {
            // Full-screen intent notification handles launch on Android 14+ when locked
        }

        startSystemAlarmSound();
        if (vibrationEnabled) {
            startContinuousVibration();
        }

        return START_STICKY;
    }

    private void ensureAlarmChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            NotificationChannel existing = nm.getNotificationChannel(CHANNEL_ALARM_FULLSCREEN);
            if (existing == null) {
                NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ALARM_FULLSCREEN,
                    "Повноекранний будильник AlarmAlert",
                    NotificationManager.IMPORTANCE_HIGH
                );
                channel.setDescription("Повноекранний сигнал будильника поверх заблокованого екрана");
                channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
                channel.setBypassDnd(true);
                channel.setSound(null, null); // Звук відтворює MediaPlayer на каналі USAGE_ALARM у циклі
                channel.enableVibration(false);
                nm.createNotificationChannel(channel);
            }
        }
    }

    private void acquireWakeLock() {
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                if (wakeLock != null && wakeLock.isHeld()) {
                    wakeLock.release();
                }
                wakeLock = pm.newWakeLock(
                    PowerManager.PARTIAL_WAKE_LOCK,
                    "AlarmAlert::AlarmWakeLock"
                );
                wakeLock.acquire(3 * 60 * 1000L);
            }
        } catch (Exception ignored) {
        }
    }

    private void startSystemAlarmSound() {
        stopSystemAlarmSound();
        try {
            Uri alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
            if (alarmUri == null) {
                alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
            }
            if (alarmUri == null) {
                alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
            }
            if (alarmUri == null) return;

            mediaPlayer = new MediaPlayer();
            mediaPlayer.setDataSource(this, alarmUri);
            AudioAttributes attrs = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build();
            mediaPlayer.setAudioAttributes(attrs);
            mediaPlayer.setLooping(true);
            mediaPlayer.prepare();

            // Якщо гучність каналу будильника на нулі — піднімаємо до комфортного чутного рівня
            AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
            if (am != null) {
                int current = am.getStreamVolume(AudioManager.STREAM_ALARM);
                int max = am.getStreamMaxVolume(AudioManager.STREAM_ALARM);
                if (current == 0 && max > 0) {
                    am.setStreamVolume(AudioManager.STREAM_ALARM, Math.max(1, (int) (max * 0.65)), 0);
                }
            }
            mediaPlayer.start();
        } catch (Exception ignored) {
        }
    }

    private void stopSystemAlarmSound() {
        if (mediaPlayer != null) {
            try {
                if (mediaPlayer.isPlaying()) {
                    mediaPlayer.stop();
                }
                mediaPlayer.release();
            } catch (Exception ignored) {
            }
            mediaPlayer = null;
        }
    }

    private void startContinuousVibration() {
        stopContinuousVibration();
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                VibratorManager vm = (VibratorManager) getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                if (vm != null) {
                    vibrator = vm.getDefaultVibrator();
                }
            } else {
                vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            }
            if (vibrator != null && vibrator.hasVibrator()) {
                long[] pattern = new long[] { 0, 600, 350, 600, 350 };
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    vibrator.vibrate(VibrationEffect.createWaveform(pattern, 0));
                } else {
                    vibrator.vibrate(pattern, 0);
                }
            }
        } catch (Exception ignored) {
        }
    }

    private void stopContinuousVibration() {
        if (vibrator != null) {
            try {
                vibrator.cancel();
            } catch (Exception ignored) {
            }
        }
    }

    private void stopAlarmAndSelf() {
        stopSystemAlarmSound();
        stopContinuousVibration();
        if (wakeLock != null && wakeLock.isHeld()) {
            try {
                wakeLock.release();
            } catch (Exception ignored) {
            }
            wakeLock = null;
        }
        Intent finishIntent = new Intent(AlarmRingActivity.ACTION_FINISH_RING_UI);
        finishIntent.setPackage(getPackageName());
        sendBroadcast(finishIntent);
        try {
            stopForeground(STOP_FOREGROUND_REMOVE);
        } catch (Exception ignored) {
        }
        stopSelf();
    }

    @Override
    public void onDestroy() {
        stopSystemAlarmSound();
        stopContinuousVibration();
        if (wakeLock != null && wakeLock.isHeld()) {
            try {
                wakeLock.release();
            } catch (Exception ignored) {
            }
            wakeLock = null;
        }
        super.onDestroy();
    }
}
