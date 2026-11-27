import React from 'react';

import { useAlarmStore } from '../context/useAlarmStore';
import type { ConditionKey } from '../data/mockAlarmData';
import { lookupOblastAlert } from '../services/alertsApi';
import { formatLocationSubtitle } from '../services/geocodingApi';
import './AlarmRingingOverlay.css';

const CONDITION_LABEL: Record<ConditionKey, string> = {
  alert: '🚨 Тривога',
  rain: '🌧️ Дощ',
  frost: '🥶 Мороз',
};

const AlarmRingingOverlay: React.FC = () => {
  const {
    ringingAlarm,
    skippedNotice,
    selectedLocation,
    weather,
    alertsSnapshot,
    dismissRingingAlarm,
    dismissSkippedNotice,
    snoozeRingingAlarm,
  } = useAlarmStore();

  if (ringingAlarm) {
    const locText = ringingAlarm.locationLabel || formatLocationSubtitle(selectedLocation);
    const oblast = ringingAlarm.oblastNameUa || selectedLocation.oblast;
    const isAlert = lookupOblastAlert(alertsSnapshot.oblastAlerts, oblast);

    return (
      <div aria-modal="true" className="aa-ring-backdrop" data-testid="alarm-ringing-overlay" role="dialog">
        <div className="aa-ring-card">
          <div aria-hidden="true" className="aa-ring-bell">
            ⏰
          </div>
          <div className="aa-ring-label">Будильник дзвонить</div>
          <div className="aa-ring-time" data-testid="ringing-alarm-time">
            {ringingAlarm.time}
          </div>
          <div className="aa-ring-meta">
            {locText} · {weather.temperatureLabel}
          </div>

          <div className="aa-ring-badges">
            <span className={`aa-ring-pill ${isAlert ? 'aa-ring-pill--alert' : ''}`}>
              {isAlert ? '🚨 Повітряна тривога' : '✓ Тривоги немає'}
            </span>
            {ringingAlarm.conditions.map((cond) => (
              <span className="aa-ring-pill" key={cond}>
                {CONDITION_LABEL[cond]}
              </span>
            ))}
          </div>

          <div className="aa-ring-actions">
            <button
              className="aa-ring-btn aa-ring-btn--stop"
              data-testid="dismiss-alarm-btn"
              onClick={dismissRingingAlarm}
              type="button"
            >
              Вимкнути будильник
            </button>
            <button
              className="aa-ring-btn aa-ring-btn--snooze"
              data-testid="snooze-alarm-btn"
              onClick={() => snoozeRingingAlarm(5)}
              type="button"
            >
              Відкласти на 5 хв
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!skippedNotice) return null;

  return (
    <div className="aa-skip-toast-wrap" data-testid="alarm-skipped-notice" role="status">
      <div className="aa-skip-toast">
        <div className="aa-skip-toast-body">
          <div className="aa-skip-toast-title">
            🛡️ Будильник {skippedNotice.originalTime} перенесено на {skippedNotice.postponedToTime} (+5 хв)
          </div>
          <div className="aa-skip-toast-sub">
            {skippedNotice.reasons.join(' · ')} — {skippedNotice.oblastName} ({skippedNotice.temperatureLabel})
          </div>
        </div>
        <button
          aria-label="Закрити сповіщення"
          className="aa-skip-toast-close"
          data-testid="dismiss-skipped-btn"
          onClick={dismissSkippedNotice}
          type="button"
        >
          ×
        </button>
      </div>
    </div>
  );
};

export default AlarmRingingOverlay;
