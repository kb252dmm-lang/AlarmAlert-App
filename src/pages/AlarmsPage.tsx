import { IonContent, IonFabButton, IonIcon, IonPage, IonSpinner, IonToggle, useIonRouter } from '@ionic/react';
import {
  addOutline,
  chevronBackOutline,
  chevronForwardOutline,
  closeOutline,
  notificationsOutline,
  rainy,
  refreshOutline,
  shareSocialOutline,
  snow,
  timeOutline,
  warning,
} from 'ionicons/icons';
import React, { useEffect, useRef, useState } from 'react';

import AlarmDetailModal from '../components/AlarmDetailModal';
import { useAlarmStore } from '../context/useAlarmStore';
import { WEEK_DAYS, type AlarmItem, type ConditionKey } from '../data/mockAlarmData';
import { getTranslations } from '../i18n/translations';
import { lookupOblastAlert } from '../services/alertsApi';
import { formatLocationSubtitle } from '../services/geocodingApi';
import { shareAlarmText } from '../services/nativeDevice';
import { formatLocationDateTime } from '../services/weatherApi';
import './AlarmsPage.css';

const CONDITION_ICON: Record<ConditionKey, string> = {
  alert: warning,
  rain: rainy,
  frost: snow,
};

const CONDITION_ARIA: Record<ConditionKey, string> = {
  alert: 'При тривозі',
  rain: 'Якщо дощ',
  frost: 'Мороз',
};

const DIAL_CENTER = 160;
const INNER_HOUR_RADIUS = 100;
const OUTER_MINUTE_RADIUS = 136;

const HOURS_LIST = Array.from({ length: 24 }, (_, i) => i);
const MINUTES_LIST = Array.from({ length: 60 }, (_, i) => i);

function polarPoint(radius: number, step: number, totalSteps: number): { x: number; y: number } {
  const rad = (step / totalSteps) * 2 * Math.PI;
  return {
    x: DIAL_CENTER + radius * Math.sin(rad),
    y: DIAL_CENTER - radius * Math.cos(rad),
  };
}

function computeLeaveTime(firstPairStart: string, routeMin: number): string {
  const [hh, mm] = firstPairStart.split(':').map(Number);
  const total = (Number.isFinite(hh) ? hh : 8) * 60 + (Number.isFinite(mm) ? mm : 30) - routeMin;
  const clamped = Math.max(0, total);
  return `${String(Math.floor(clamped / 60)).padStart(2, '0')}:${String(clamped % 60).padStart(2, '0')}`;
}

const AlarmsPage: React.FC = () => {
  const router = useIonRouter();
  const {
    alarms,
    dataLoading,
    dataError,
    activeDays,
    activeConditions,
    currentRegion,
    selectedLocation,
    weather,
    alertsSnapshot,
    routeSummary,
    settings,
    toggleAlarm,
    addAlarm,
    updateAlarm,
    replaceAlarmInMemory,
    deleteAlarm,
    refreshFromSupabase,
    triggerTestAlarm,
    toggleDay,
    toggleCondition,
    openMapPickerTab,
    setActiveTile,
  } = useAlarmStore();

  const t = getTranslations(settings.language);
  const [dialHour, setDialHour] = useState<number>(6);
  const [dialMinute, setDialMinute] = useState<number>(23);
  const [dayStartIdx, setDayStartIdx] = useState<number>(0);
  const [nowDate, setNowDate] = useState<Date>(() => new Date());
  const [selectedAlarm, setSelectedAlarm] = useState<AlarmItem | null>(null);
  const [shareToast, setShareToast] = useState<string | null>(null);
  const activeRingRef = useRef<'hour' | 'minute' | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const visibleDays = Array.from({ length: 5 }, (_, i) => WEEK_DAYS[(dayStartIdx + i) % WEEK_DAYS.length]);
  const scrollDays = (delta: -1 | 1) => {
    setDayStartIdx((prev) => (prev + delta + WEEK_DAYS.length) % WEEK_DAYS.length);
  };

  useEffect(() => {
    const id = window.setInterval(() => setNowDate(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const liveClock = formatLocationDateTime(weather.timezone, nowDate);

  const isRegionAlert = lookupOblastAlert(alertsSnapshot.oblastAlerts, selectedLocation.oblast);
  const locationSubtitle = formatLocationSubtitle(selectedLocation);
  const tempDisplay = settings.weatherEnabled ? weather.temperatureLabel : currentRegion.temperature;
  const leaveAt = computeLeaveTime('08:30', routeSummary.durationMin);

  const hourStr = String(dialHour).padStart(2, '0');
  const minuteStr = String(dialMinute).padStart(2, '0');

  const activeHourPt = polarPoint(INNER_HOUR_RADIUS, dialHour, 24);
  const activeMinPt = polarPoint(OUTER_MINUTE_RADIUS, dialMinute, 60);

  const updateFromSvgPoint = (clientX: number, clientY: number, forcedRing?: 'hour' | 'minute' | null) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const scaleX = 320 / rect.width;
    const scaleY = 320 / rect.height;
    const x = (clientX - rect.left) * scaleX;
    const y = (clientY - rect.top) * scaleY;
    const dx = x - DIAL_CENTER;
    const dy = y - DIAL_CENTER;
    const dist = Math.hypot(dx, dy);

    let ring = forcedRing ?? null;
    if (!ring) {
      if (dist >= 68 && dist <= 116) {
        ring = 'hour';
      } else if (dist > 116 && dist <= 158) {
        ring = 'minute';
      }
    }
    if (!ring) return;

    // Кут за годинниковою стрілкою від 12:00 (верх)
    const angleDeg = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
    if (ring === 'hour') {
      const snappedHour = Math.round((angleDeg / 360) * 24) % 24;
      setDialHour(snappedHour);
    } else {
      const snappedMin = Math.round((angleDeg / 360) * 60) % 60;
      setDialMinute(snappedMin);
    }
  };

  const handleDialPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const x = ((e.clientX - rect.left) * 320) / rect.width;
    const y = ((e.clientY - rect.top) * 320) / rect.height;
    const dist = Math.hypot(x - DIAL_CENTER, y - DIAL_CENTER);

    if (dist >= 68 && dist <= 116) {
      activeRingRef.current = 'hour';
      e.currentTarget.setPointerCapture(e.pointerId);
      updateFromSvgPoint(e.clientX, e.clientY, 'hour');
    } else if (dist > 116 && dist <= 158) {
      activeRingRef.current = 'minute';
      e.currentTarget.setPointerCapture(e.pointerId);
      updateFromSvgPoint(e.clientX, e.clientY, 'minute');
    }
  };

  const handleDialPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!activeRingRef.current) return;
    updateFromSvgPoint(e.clientX, e.clientY, activeRingRef.current);
  };

  const handleDialPointerUp = () => {
    activeRingRef.current = null;
  };

  // Миттєве додавання будильника за вибраним на циферблаті часом, локацією з карти та активними іконками знизу
  const handleInstantAddAlarm = () => {
    const newTime = `${hourStr}:${minuteStr}`;
    addAlarm(newTime, locationSubtitle, activeConditions);
    setShareToast(`Будильник ${newTime} збережено в Supabase — спрацює зі звуком і сповіщенням`);
    window.setTimeout(() => setShareToast(null), 3200);
  };

  const handleQuickShare = async (alarm: AlarmItem) => {
    const condText =
      alarm.conditions.length > 0 ? alarm.conditions.map((c) => CONDITION_ARIA[c]).join(', ') : 'без умов';
    const res = await shareAlarmText({
      title: `AlarmAlert · ${alarm.time}`,
      text: `Будильник ${alarm.time} (${alarm.days})\n${alarm.label || alarm.locationLabel || locationSubtitle}\nУмови перенесення (+5 хв): ${condText}`,
    });
    setShareToast(
      res.ok
        ? res.source === 'clipboard'
          ? 'Деталі будильника скопійовано.'
          : 'Будильник поширено.'
        : (res.error ?? 'Поширення скасовано.'),
    );
    window.setTimeout(() => setShareToast(null), 3000);
  };

  return (
    <IonPage data-testid="alarms-page">
      <IonContent fullscreen className="aa-alarms-content">
        <div className="aa-screen aa-alarms-screen">
          {/* Точний живий час і дата + кнопка оновлення з Supabase */}
          <div className="aa-live-clock-bar" data-testid="location-live-clock">
            <span className="aa-live-clock-left">
              <IonIcon aria-hidden="true" className="aa-live-clock-icon" icon={timeOutline} />
              <span>
                {liveClock.dateShort}
                {liveClock.weekdayUa ? ` (${liveClock.weekdayUa})` : ''} · <strong>{liveClock.timeHHMMSS}</strong>
              </span>
            </span>
            <button
              aria-label="Оновити будильники з Supabase"
              className="aa-db-refresh-btn"
              data-testid="alarms-refresh-db-btn"
              disabled={dataLoading}
              onClick={() => void refreshFromSupabase()}
              title="Оновити дані з Supabase"
              type="button"
            >
              <IonIcon aria-hidden="true" icon={refreshOutline} />
              <span>БД</span>
            </button>
          </div>

          {/* 1. Інтерактивний клікабельний подвійний циферблат (внутрішнє коло — години 0..23, зовнішнє — хвилини 0..59) */}
          <div className="aa-dial-section">
            <div className="aa-dial-container" aria-label={`Годинник ${hourStr}:${minuteStr}`}>
              <svg
                className="aa-dial-svg"
                data-testid="interactive-dial-svg"
                onPointerCancel={handleDialPointerUp}
                onPointerDown={handleDialPointerDown}
                onPointerMove={handleDialPointerMove}
                onPointerUp={handleDialPointerUp}
                ref={svgRef}
                viewBox="0 0 320 320"
              >
                {/* Стрілка до вибраної хвилини та м'яка лінія до вибраної години */}
                <line
                  stroke="#DCEEFF"
                  strokeLinecap="round"
                  strokeWidth="1.4"
                  x1={DIAL_CENTER}
                  x2={activeHourPt.x}
                  y1={DIAL_CENTER}
                  y2={activeHourPt.y}
                />
                <line
                  stroke="#BAE4FF"
                  strokeLinecap="round"
                  strokeWidth="1.6"
                  x1={DIAL_CENTER}
                  x2={activeMinPt.x}
                  y1={DIAL_CENTER}
                  y2={activeMinPt.y}
                />

                {/* 24 точки внутрішнього кола (години 0..23) */}
                {HOURS_LIST.map((h) => {
                  const pt = polarPoint(INNER_HOUR_RADIUS, h, 24);
                  const isSelected = h === dialHour;
                  return (
                    <g key={`hour-${h}`}>
                      {isSelected && <circle cx={pt.x} cy={pt.y} fill="#0099FF" fillOpacity={0.25} r={8.5} />}
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        fill={isSelected ? '#0099FF' : '#93D5FF'}
                        r={isSelected ? 3.5 : 2.6}
                      />
                      <circle
                        className="aa-dial-hit"
                        cx={pt.x}
                        cy={pt.y}
                        data-testid={`dial-hour-${h}`}
                        fill="transparent"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setDialHour(h);
                        }}
                        r={10}
                      >
                        <title>{`${String(h).padStart(2, '0')} год`}</title>
                      </circle>
                    </g>
                  );
                })}

                {/* 60 точок зовнішнього кола (хвилини 0..59) */}
                {MINUTES_LIST.map((m) => {
                  const pt = polarPoint(OUTER_MINUTE_RADIUS, m, 60);
                  const isSelected = m === dialMinute;
                  return (
                    <g key={`min-${m}`}>
                      {isSelected && <circle cx={pt.x} cy={pt.y} fill="#0099FF" fillOpacity={0.3} r={7.2} />}
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        fill={isSelected ? '#0099FF' : '#60BFFF'}
                        r={isSelected ? 3.3 : 2.4}
                      />
                      <circle
                        className="aa-dial-hit"
                        cx={pt.x}
                        cy={pt.y}
                        data-testid={`dial-minute-${m}`}
                        fill="transparent"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setDialMinute(m);
                        }}
                        r={6.8}
                      >
                        <title>{`${String(m).padStart(2, '0')} хв`}</title>
                      </circle>
                    </g>
                  );
                })}
              </svg>

              {/* Динамічний чіткий бейдж вибраної години (коли не на опорній позначці 0/6/12/18) */}
              {dialHour % 6 !== 0 && (
                <div
                  aria-hidden="true"
                  className="aa-dial-active-pill aa-dial-active-pill--hour"
                  data-testid="dial-active-hour-pill"
                  style={{ left: `${activeHourPt.x}px`, top: `${activeHourPt.y}px` }}
                >
                  {hourStr}
                </div>
              )}

              {/* Динамічний чіткий бейдж вибраної хвилини (наприклад 23) */}
              {dialMinute % 15 !== 0 && (
                <div
                  aria-hidden="true"
                  className="aa-dial-active-pill aa-dial-active-pill--minute"
                  data-testid="dial-active-minute-pill"
                  style={{ left: `${activeMinPt.x}px`, top: `${activeMinPt.y}px` }}
                >
                  {minuteStr}
                </div>
              )}

              {/* Клікабельні чіткі опорні позначки хвилин (60/00, 15, 30, 45) */}
              <button
                aria-label="00 хвилин"
                className={`aa-dial-anchor aa-dial-anchor--outer aa-badge-outer-top ${
                  dialMinute === 0 ? 'aa-dial-anchor--selected-min' : ''
                }`}
                onClick={() => setDialMinute(0)}
                type="button"
              >
                60
              </button>
              <button
                aria-label="15 хвилин"
                className={`aa-dial-anchor aa-dial-anchor--outer aa-badge-outer-right ${
                  dialMinute === 15 ? 'aa-dial-anchor--selected-min' : ''
                }`}
                onClick={() => setDialMinute(15)}
                type="button"
              >
                15
              </button>
              <button
                aria-label="30 хвилин"
                className={`aa-dial-anchor aa-dial-anchor--outer aa-badge-outer-bottom ${
                  dialMinute === 30 ? 'aa-dial-anchor--selected-min' : ''
                }`}
                onClick={() => setDialMinute(30)}
                type="button"
              >
                30
              </button>
              <button
                aria-label="45 хвилин"
                className={`aa-dial-anchor aa-dial-anchor--outer aa-badge-outer-left ${
                  dialMinute === 45 ? 'aa-dial-anchor--selected-min' : ''
                }`}
                onClick={() => setDialMinute(45)}
                type="button"
              >
                45
              </button>

              {/* Клікабельні чіткі опорні позначки годин (24/00, 6, 12, 18) */}
              <button
                aria-label="00 годин"
                className={`aa-dial-anchor aa-dial-anchor--inner aa-badge-inner-top ${
                  dialHour === 0 ? 'aa-dial-anchor--selected-hour' : ''
                }`}
                onClick={() => setDialHour(0)}
                type="button"
              >
                24
              </button>
              <button
                aria-label="06 годин"
                className={`aa-dial-anchor aa-dial-anchor--inner aa-badge-inner-right ${
                  dialHour === 6 ? 'aa-dial-anchor--selected-hour' : ''
                }`}
                onClick={() => setDialHour(6)}
                type="button"
              >
                6
              </button>
              <button
                aria-label="12 годин"
                className={`aa-dial-anchor aa-dial-anchor--inner aa-badge-inner-bottom ${
                  dialHour === 12 ? 'aa-dial-anchor--selected-hour' : ''
                }`}
                onClick={() => setDialHour(12)}
                type="button"
              >
                12
              </button>
              <button
                aria-label="18 годин"
                className={`aa-dial-anchor aa-dial-anchor--inner aa-badge-inner-left ${
                  dialHour === 18 ? 'aa-dial-anchor--selected-hour' : ''
                }`}
                onClick={() => setDialHour(18)}
                type="button"
              >
                18
              </button>

              <div className="aa-center-readout">
                <div className="aa-clock-digits" data-testid="dial-selected-time">
                  <span className="aa-clock-hours">{hourStr}</span>
                  <span className="aa-clock-accent">:{minuteStr}</span>
                </div>
                <button
                  className="aa-location-line aa-location-line-btn"
                  data-testid="alarms-region-label"
                  onClick={openMapPickerTab}
                  title="Вибрати точку на Google Картах у новій вкладці"
                  type="button"
                >
                  <span
                    className={`aa-status-dot ${
                      isRegionAlert && settings.alertsEnabled ? 'aa-status-dot--red' : 'aa-status-dot--blue'
                    }`}
                  />
                  <span>
                    {locationSubtitle} · {tempDisplay}
                  </span>
                </button>
                <button
                  className="aa-commute-pill"
                  data-testid="alarms-commute-pill"
                  onClick={() => {
                    setActiveTile('route');
                    router.push('/settings');
                  }}
                  type="button"
                >
                  <span>
                    {t.alarms.commutePrefix}: {routeSummary.durationMin} {t.alarms.min} · {t.alarms.leaveAt} {leaveAt}
                  </span>
                </button>
              </div>
            </div>

            <IonFabButton
              aria-label={t.alarms.newAlarmBtn}
              className="aa-add-fab"
              data-testid="add-alarm-fab"
              onClick={handleInstantAddAlarm}
            >
              <IonIcon aria-hidden="true" className="aa-add-fab-icon" icon={addOutline} />
            </IonFabButton>
          </div>

          {/* 2. 7-Day Carousel Slider (Пн–Нд, 5 видимих кнопок + гортання стрілками) */}
          <div className="aa-days-row">
            <button
              aria-label="Попередній день"
              className="aa-arrow-btn"
              data-testid="days-prev-btn"
              onClick={() => scrollDays(-1)}
              type="button"
            >
              <IonIcon aria-hidden="true" icon={chevronBackOutline} />
            </button>

            <div className="aa-days-pills">
              {visibleDays.map((day) => {
                const isActive = activeDays.includes(day);
                return (
                  <button
                    aria-pressed={isActive}
                    className={`aa-day-pill ${isActive ? 'aa-day-pill--active' : ''}`}
                    data-testid={`day-pill-${day}`}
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
              data-testid="days-next-btn"
              onClick={() => scrollDays(1)}
              type="button"
            >
              <IonIcon aria-hidden="true" icon={chevronForwardOutline} />
            </button>
          </div>

          {/* 3. Matte Square Condition Tiles (активні іконки додаються до нового будильника при кліку на +) */}
          <div className="aa-conditions-row">
            <button
              aria-pressed={activeConditions.includes('alert')}
              className={`aa-condition-tile ${activeConditions.includes('alert') ? 'aa-condition-tile--active' : ''}`}
              data-testid="condition-alert"
              onClick={() => toggleCondition('alert')}
              type="button"
            >
              {activeConditions.includes('alert') && <span className="aa-tile-dot" />}
              <span className="aa-condition-icon-wrap aa-condition-icon-wrap--alert">
                <IonIcon aria-hidden="true" className="aa-condition-icon" icon={warning} />
              </span>
              <span className="aa-condition-label">{t.alarms.condAlert}</span>
            </button>

            <button
              aria-pressed={activeConditions.includes('rain')}
              className={`aa-condition-tile ${activeConditions.includes('rain') ? 'aa-condition-tile--active' : ''}`}
              data-testid="condition-rain"
              onClick={() => toggleCondition('rain')}
              type="button"
            >
              {activeConditions.includes('rain') && <span className="aa-tile-dot" />}
              <span className="aa-condition-icon-wrap aa-condition-icon-wrap--rain">
                <IonIcon aria-hidden="true" className="aa-condition-icon" icon={rainy} />
              </span>
              <span className="aa-condition-label">{t.alarms.condRain}</span>
            </button>

            <button
              aria-pressed={activeConditions.includes('frost')}
              className={`aa-condition-tile ${activeConditions.includes('frost') ? 'aa-condition-tile--active' : ''}`}
              data-testid="condition-frost"
              onClick={() => toggleCondition('frost')}
              type="button"
            >
              {activeConditions.includes('frost') && <span className="aa-tile-dot" />}
              <span className="aa-condition-icon-wrap aa-condition-icon-wrap--frost">
                <IonIcon aria-hidden="true" className="aa-condition-icon" icon={snow} />
              </span>
              <span className="aa-condition-label">{t.alarms.condFrost}</span>
            </button>
          </div>

          {/* 4. Alarm List (дані напряму з PostgreSQL Supabase) */}
          <div className="aa-alarms-list" data-testid="alarms-list">
            {shareToast && (
              <div className="aa-db-state-banner aa-db-state-banner--info" role="status">
                {shareToast}
              </div>
            )}

            {dataError && (
              <div
                className="aa-db-state-banner aa-db-state-banner--error"
                data-testid="alarms-error-banner"
                role="alert"
              >
                <span>{dataError}</span>
                <button className="aa-db-retry-btn" onClick={() => void refreshFromSupabase()} type="button">
                  Повторити
                </button>
              </div>
            )}

            {dataLoading && alarms.length === 0 && (
              <div className="aa-db-empty-state" data-testid="alarms-loading-state">
                <IonSpinner name="crescent" />
                <span>Завантаження будильників із Supabase...</span>
              </div>
            )}

            {!dataLoading && !dataError && alarms.length === 0 && (
              <div className="aa-db-empty-state" data-testid="alarms-empty-state">
                <span>Будильників ще немає. Оберіть час на циферблаті та натисніть «+».</span>
              </div>
            )}

            {alarms.map((alarm) => (
              <div className="aa-alarm-row" data-testid={`alarm-row-${alarm.time}`} key={alarm.id}>
                <button
                  className="aa-alarm-left aa-alarm-left-btn"
                  data-testid={`open-alarm-detail-${alarm.time}`}
                  onClick={() => setSelectedAlarm(alarm)}
                  title="Відкрити деталі будильника (Supabase)"
                  type="button"
                >
                  <div className="aa-alarm-main-col">
                    <div className="aa-alarm-top-line">
                      <span className={`aa-alarm-time ${alarm.enabled ? '' : 'aa-alarm-time--off'}`}>{alarm.time}</span>

                      {alarm.conditions.length > 0 && (
                        <span className="aa-alarm-badges">
                          {alarm.conditions.map((cond) => (
                            <span
                              aria-label={CONDITION_ARIA[cond]}
                              className={`aa-alarm-cond-badge aa-alarm-cond-badge--${cond}`}
                              data-condition={cond}
                              key={cond}
                              title={CONDITION_ARIA[cond]}
                            >
                              <IonIcon aria-hidden="true" className="aa-alarm-cond-icon" icon={CONDITION_ICON[cond]} />
                            </span>
                          ))}
                        </span>
                      )}
                    </div>
                    <span className="aa-alarm-loc-sub">
                      {alarm.label && alarm.label !== alarm.locationLabel
                        ? `${alarm.label} · ${alarm.days}`
                        : `${alarm.locationLabel ?? locationSubtitle} · ${alarm.days}`}
                    </span>
                  </div>
                </button>

                <div className="aa-alarm-actions">
                  <button
                    aria-label={`Поділитися будильником ${alarm.time}`}
                    className="aa-alarm-icon-btn aa-alarm-icon-btn--share"
                    data-testid={`share-alarm-${alarm.time}`}
                    onClick={() => void handleQuickShare(alarm)}
                    title="Поділитися будильником"
                    type="button"
                  >
                    <IonIcon aria-hidden="true" icon={shareSocialOutline} />
                  </button>
                  <button
                    aria-label={`Перевірити дзвінок ${alarm.time}`}
                    className="aa-alarm-icon-btn aa-alarm-icon-btn--ring"
                    data-testid={`test-ring-${alarm.time}`}
                    onClick={() => void triggerTestAlarm(alarm)}
                    title="Перевірити сигнал будильника зараз"
                    type="button"
                  >
                    <IonIcon aria-hidden="true" icon={notificationsOutline} />
                  </button>
                  <button
                    aria-label={`Видалити будильник ${alarm.time}`}
                    className="aa-alarm-icon-btn aa-alarm-icon-btn--delete"
                    onClick={() => void deleteAlarm(alarm.id)}
                    title="Видалити будильник"
                    type="button"
                  >
                    <IonIcon aria-hidden="true" icon={closeOutline} />
                  </button>
                  <IonToggle
                    aria-label={`Перемкнути будильник ${alarm.time}`}
                    checked={alarm.enabled}
                    className="aa-ionic-toggle"
                    onIonChange={() => toggleAlarm(alarm.id)}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </IonContent>

      <AlarmDetailModal
        alarm={selectedAlarm}
        key={selectedAlarm?.id ?? 'none'}
        onClose={() => setSelectedAlarm(null)}
        onDelete={deleteAlarm}
        onSave={updateAlarm}
        onSyncedFromDb={(fresh) => {
          replaceAlarmInMemory(fresh);
          setSelectedAlarm(fresh);
        }}
      />
    </IonPage>
  );
};

export default AlarmsPage;
