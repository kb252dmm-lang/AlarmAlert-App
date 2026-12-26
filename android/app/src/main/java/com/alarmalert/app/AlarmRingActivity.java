package com.alarmalert.app;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

public class AlarmRingActivity extends Activity {
    public static final String ACTION_FINISH_RING_UI = "com.alarmalert.app.ACTION_FINISH_RING_UI";

    private final BroadcastReceiver finishReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            finish();
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Вмикаємо екран і показуємо будильник поверх заблокованого екрана (Android 8–16)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
            KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
            if (km != null) {
                km.requestDismissKeyguard(this, null);
            }
        }
        getWindow().addFlags(
            WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON |
            WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED |
            WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON |
            WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD
        );

        String time = getIntent().getStringExtra("time");
        String label = getIntent().getStringExtra("label");
        String oblast = getIntent().getStringExtra("oblast");
        String conditions = getIntent().getStringExtra("conditions");
        boolean vibration = getIntent().getBooleanExtra("vibration", true);

        if (time == null || time.isEmpty()) time = "07:00";
        if (label == null || label.isEmpty()) label = "Час прокидатися";

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setBackgroundColor(Color.parseColor("#0B1629"));
        int pad = dp(28);
        root.setPadding(pad, dp(64), pad, dp(48));

        TextView badge = new TextView(this);
        badge.setText("ALARMALERT · БУДИЛЬНИК");
        badge.setTextColor(Color.parseColor("#38BDF8"));
        badge.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        badge.setTypeface(Typeface.DEFAULT_BOLD);
        badge.setLetterSpacing(0.12f);
        badge.setGravity(Gravity.CENTER);
        root.addView(badge);

        TextView timeView = new TextView(this);
        timeView.setText(time);
        timeView.setTextColor(Color.WHITE);
        timeView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 76);
        timeView.setTypeface(Typeface.DEFAULT_BOLD);
        timeView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams timeLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        timeLp.topMargin = dp(18);
        root.addView(timeView, timeLp);

        TextView labelView = new TextView(this);
        labelView.setText(label);
        labelView.setTextColor(Color.parseColor("#CBD5E1"));
        labelView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        labelView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams labelLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        labelLp.topMargin = dp(8);
        labelLp.bottomMargin = dp(48);
        root.addView(labelView, labelLp);

        Button dismissBtn = buildActionButton("ВИМКНУТИ БУДИЛЬНИК", "#0099FF", "#FFFFFF");
        dismissBtn.setOnClickListener(v -> {
            Intent stopIntent = new Intent(this, AlarmRingService.class);
            stopIntent.setAction(AlarmRingService.ACTION_STOP);
            startService(stopIntent);
            finish();
        });
        LinearLayout.LayoutParams btnLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            dp(58)
        );
        root.addView(dismissBtn, btnLp);

        String finalTime = time;
        String finalLabel = label;
        Button snoozeBtn = buildActionButton("ВІДКЛАСТИ НА +5 ХВ", "#1E293B", "#E2E8F0");
        snoozeBtn.setOnClickListener(v -> {
            Intent snoozeIntent = new Intent(this, AlarmRingService.class);
            snoozeIntent.setAction(AlarmRingService.ACTION_SNOOZE);
            snoozeIntent.putExtra("time", finalTime);
            snoozeIntent.putExtra("label", finalLabel);
            snoozeIntent.putExtra("oblast", oblast);
            snoozeIntent.putExtra("conditions", conditions);
            snoozeIntent.putExtra("vibration", vibration);
            startService(snoozeIntent);
            finish();
        });
        LinearLayout.LayoutParams snoozeLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            dp(54)
        );
        snoozeLp.topMargin = dp(14);
        root.addView(snoozeBtn, snoozeLp);

        setContentView(root);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(finishReceiver, new IntentFilter(ACTION_FINISH_RING_UI), Context.RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(finishReceiver, new IntentFilter(ACTION_FINISH_RING_UI));
        }
    }

    private Button buildActionButton(String text, String bgHex, String textHex) {
        Button btn = new Button(this);
        btn.setText(text);
        btn.setTextColor(Color.parseColor(textHex));
        btn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        btn.setTypeface(Typeface.DEFAULT_BOLD);
        btn.setAllCaps(false);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.parseColor(bgHex));
        bg.setCornerRadius(dp(18));
        btn.setBackground(bg);
        return btn;
    }

    private int dp(int value) {
        return (int) TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value,
            getResources().getDisplayMetrics()
        );
    }

    @Override
    protected void onDestroy() {
        try {
            unregisterReceiver(finishReceiver);
        } catch (Exception ignored) {
        }
        super.onDestroy();
    }
}
