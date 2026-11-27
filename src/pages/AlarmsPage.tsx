import { IonContent, IonFabButton, IonPage, IonToggle, useIonRouter } from '@ionic/react';
import React from 'react';

import badge12 from '../assets/figma/badge-12.svg';
import badge15 from '../assets/figma/badge-15.svg';
import badge18 from '../assets/figma/badge-18.svg';
import badge24 from '../assets/figma/badge-24.svg';
import badge30 from '../assets/figma/badge-30.svg';
import badge45 from '../assets/figma/badge-45.svg';
import badge60 from '../assets/figma/badge-60.svg';
import dialRings from '../assets/figma/dial-rings.svg';
import iconPlus from '../assets/figma/icon-plus.svg';
import indicator23 from '../assets/figma/indicator-23.svg';
import { useAlarmStore } from '../context/useAlarmStore';
import { WEEK_DAYS, type ConditionKey } from '../data/mockAlarmData';
import './AlarmsPage.css';

const CONDITION_EMOJI: Record<ConditionKey, string> = {
  alert: '🚨',
  rain: '🌧️',
  frost: '🥶',
};

const AlarmsPage: React.FC = () => {
  const router = useIonRouter();
  const {
    alarms,
    activeDays,
    activeConditions,
    currentRegion,
    settings,
    toggleAlarm,
    toggleDay,
    shiftActiveDay,
    toggleCondition,
    resetConditions,
  } = useAlarmStore();

  const isFrostOnlyFilter =
    activeConditions.includes('frost') && !activeConditions.includes('alert') && !activeConditions.includes('rain');

  const visibleAlarms = isFrostOnlyFilter ? alarms.filter((alarm) => alarm.conditions.includes('frost')) : alarms;

  return (
    <IonPage data-testid="alarms-page">
      <IonContent fullscreen className="aa-alarms-content">
        <div className="aa-screen aa-alarms-screen">
          {/* 1. Dual SVG Rings Dial Area (Figma node 2:1271) */}
          <div className="aa-dial-section">
            <div className="aa-dial-container" aria-label="Годинник 06:23">
              <img alt="" className="aa-dial-rings-img" src={dialRings} />

              <img alt="60" className="aa-badge aa-badge-outer-top" src={badge60} />
              <img alt="15" className="aa-badge aa-badge-outer-right" src={badge15} />
              <img alt="30" className="aa-badge aa-badge-outer-bottom" src={badge30} />
              <img alt="45" className="aa-badge aa-badge-outer-left" src={badge45} />

              <img alt="24" className="aa-badge aa-badge-inner-top" src={badge24} />
              <span className="aa-badge-inner-right" aria-hidden="true">
                6
              </span>
              <img alt="12" className="aa-badge aa-badge-inner-bottom" src={badge12} />
              <img alt="18" className="aa-badge aa-badge-inner-left" src={badge18} />

              <img alt="" className="aa-indicator-23" src={indicator23} />

              <div className="aa-center-readout">
                <div className="aa-clock-digits">
                  <span className="aa-clock-hours">06</span>
                  <span className="aa-clock-accent">:23</span>
                </div>
                <div className="aa-location-line" data-testid="alarms-region-label">
                  <span
                    className={`aa-status-dot ${
                      currentRegion.hasActiveAlert && settings.alertsEnabled
                        ? 'aa-status-dot--red'
                        : 'aa-status-dot--blue'
                    }`}
                  />
                  <span>
                    {currentRegion.name} · {currentRegion.temperature}
                  </span>
                </div>
              </div>
            </div>

            <IonFabButton
              aria-label="Додати будильник через ШІ-бота"
              className="aa-add-fab"
              data-testid="add-alarm-fab"
              onClick={() => router.push('/ai-bot')}
            >
              <img alt="" className="aa-add-fab-icon" src={iconPlus} />
            </IonFabButton>
          </div>

          {/* 2. 5-Day Slider with Arrows (Figma node 2:1398) */}
          <div className="aa-days-row">
            <button
              aria-label="Попередній день"
              className="aa-arrow-btn"
              onClick={() => shiftActiveDay(-1)}
              type="button"
            >
              ‹
            </button>

            <div className="aa-days-pills">
              {WEEK_DAYS.map((day) => {
                const isActive = activeDays.includes(day);
                return (
                  <button
                    aria-pressed={isActive}
                    className={`aa-day-pill ${isActive ? 'aa-day-pill--active' : ''}`}
                    key={day}
                    onClick={() => toggleDay(day)}
                    type="button"
                  >
                    {day}
                  </button>
                );
              })}
            </div>

            <button
              aria-label="Наступний день"
              className="aa-arrow-btn"
              onClick={() => shiftActiveDay(1)}
              type="button"
            >
              ›
            </button>
          </div>

          {/* 3. Matte Square Condition Tiles (Figma node 2:1414) */}
          <div className="aa-conditions-row">
            <button
              aria-pressed={activeConditions.includes('alert')}
              className={`aa-condition-tile ${activeConditions.includes('alert') ? 'aa-condition-tile--active' : ''}`}
              data-testid="condition-alert"
              onClick={() => toggleCondition('alert')}
              type="button"
            >
              {activeConditions.includes('alert') && <span className="aa-tile-dot" />}
              <span className="aa-condition-emoji">🚨</span>
              <span className="aa-condition-label">При тривозі</span>
            </button>

            <button
              aria-pressed={activeConditions.includes('rain')}
              className={`aa-condition-tile ${activeConditions.includes('rain') ? 'aa-condition-tile--active' : ''}`}
              data-testid="condition-rain"
              onClick={() => toggleCondition('rain')}
              type="button"
            >
              {activeConditions.includes('rain') && <span className="aa-tile-dot" />}
              <span className="aa-condition-emoji">🌧️</span>
              <span className="aa-condition-label">Якщо дощ</span>
            </button>

            <button
              aria-pressed={activeConditions.includes('frost')}
              className={`aa-condition-tile ${activeConditions.includes('frost') ? 'aa-condition-tile--active' : ''}`}
              data-testid="condition-frost"
              onClick={() => toggleCondition('frost')}
              type="button"
            >
              {activeConditions.includes('frost') && <span className="aa-tile-dot" />}
              <span className="aa-condition-emoji">🥶</span>
              <span className="aa-condition-label">Мороз ≤ -5°C</span>
            </button>
          </div>

          {/* 4. Alarm List with dynamic emojis and switches (Figma node 2:1433) */}
          <div className="aa-alarms-list" data-testid="alarms-list">
            {visibleAlarms.length === 0 ? (
              <div className="aa-empty-card" data-testid="alarms-empty-state">
                <p className="aa-empty-title">Немає будильників для умови «Мороз ≤ -5°C»</p>
                <p className="aa-empty-subtitle">Скиньте фільтр умов або створіть будильник через ШІ-бота.</p>
                <button
                  className="aa-empty-reset-btn"
                  data-testid="reset-filter-btn"
                  onClick={resetConditions}
                  type="button"
                >
                  Скинути фільтр
                </button>
              </div>
            ) : (
              visibleAlarms.map((alarm) => (
                <div className="aa-alarm-row" data-testid={`alarm-row-${alarm.time}`} key={alarm.id}>
                  <div className="aa-alarm-left">
                    <span className={`aa-alarm-time ${alarm.enabled ? '' : 'aa-alarm-time--off'}`}>{alarm.time}</span>

                    {alarm.conditions.length > 0 && (
                      <span className="aa-alarm-badges">
                        {alarm.conditions.map((cond) => (
                          <span className="aa-alarm-emoji" key={cond}>
                            {CONDITION_EMOJI[cond]}
                          </span>
                        ))}
                      </span>
                    )}
                  </div>

                  <IonToggle
                    aria-label={`Перемкнути будильник ${alarm.time}`}
                    checked={alarm.enabled}
                    className="aa-ionic-toggle"
                    onIonChange={() => toggleAlarm(alarm.id)}
                  />
                </div>
              ))
            )}
          </div>
        </div>
      </IonContent>
    </IonPage>
  );
};

export default AlarmsPage;
