import { IonContent, IonFabButton, IonPage, IonToggle, useIonRouter } from '@ionic/react';
import React, { useEffect, useRef, useState } from 'react';

import badge12 from '../assets/figma/badge-12.svg';
import badge15 from '../assets/figma/badge-15.svg';
import badge18 from '../assets/figma/badge-18.svg';
import badge24 from '../assets/figma/badge-24.svg';
import badge30 from '../assets/figma/badge-30.svg';
import badge45 from '../assets/figma/badge-45.svg';
import badge60 from '../assets/figma/badge-60.svg';
import iconPlus from '../assets/figma/icon-plus.svg';
import { useAlarmStore } from '../context/useAlarmStore';
import { WEEK_DAYS, type ConditionKey } from '../data/mockAlarmData';
import { getTranslations } from '../i18n/translations';
import { lookupOblastAlert } from '../services/alertsApi';
import { formatLocationSubtitle } from '../services/geocodingApi';
import { formatLocationDateTime } from '../services/weatherApi';
import './AlarmsPage.css';

const CONDITION_EMOJI: Record<ConditionKey, string> = {
  alert: '🚨',
  rain: '🌧️',
  frost: '🥶',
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
    deleteAlarm,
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
  const minPillPt = polarPoint(120, dialMinute, 60);
  const hourPillPt = polarPoint(114, dialHour, 24);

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
    addAlarm(`${hourStr}:${minuteStr}`, locationSubtitle, activeConditions);
  };

  return (
    <IonPage data-testid="alarms-page">
      <IonContent fullscreen className="aa-alarms-content">
        <div className="aa-screen aa-alarms-screen">
          {/* Точний живий час і дата для вибраної точки на Google Maps */}
          <div className="aa-live-clock-bar" data-testid="location-live-clock">
            <span>
              🕒 {liveClock.dateShort}
              {liveClock.weekdayUa ? ` (${liveClock.weekdayUa})` : ''} · <strong>{liveClock.timeHHMMSS}</strong>
            </span>
            <span className="aa-live-clock-tz">{liveClock.timezone}</span>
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

                {/* Підпис вибраної години біля активної точки (якщо не 0/6/12/18) */}
                {dialHour % 6 !== 0 && (
                  <g pointerEvents="none">
                    <rect fill="#0099FF" height="12" rx="6" width="20" x={hourPillPt.x - 10} y={hourPillPt.y - 6} />
                    <text
                      dominantBaseline="central"
                      fill="#FFFFFF"
                      fontSize="8"
                      fontWeight="700"
                      textAnchor="middle"
                      x={hourPillPt.x}
                      y={hourPillPt.y}
                    >
                      {hourStr}
                    </text>
                  </g>
                )}

                {/* Динамічний темний бейдж вибраної хвилини (як у Figma indicator-23) */}
                <g pointerEvents="none">
                  <rect fill="#0F172A" height="12" rx="6" width="22" x={minPillPt.x - 11} y={minPillPt.y - 6} />
                  <text
                    dominantBaseline="central"
                    fill="#FFFFFF"
                    fontSize="8"
                    fontWeight="700"
                    textAnchor="middle"
                    x={minPillPt.x}
                    y={minPillPt.y}
                  >
                    {minuteStr}
                  </text>
                </g>
              </svg>

              {/* Клікабельні опорні позначки хвилин (60/00, 15, 30, 45) */}
              <button
                aria-label="00 хвилин"
                className="aa-badge-btn aa-badge-outer-top"
                onClick={() => setDialMinute(0)}
                type="button"
              >
                <img alt="60" className="aa-badge-img" src={badge60} />
              </button>
              <button
                aria-label="15 хвилин"
                className="aa-badge-btn aa-badge-outer-right"
                onClick={() => setDialMinute(15)}
                type="button"
              >
                <img alt="15" className="aa-badge-img" src={badge15} />
              </button>
              <button
                aria-label="30 хвилин"
                className="aa-badge-btn aa-badge-outer-bottom"
                onClick={() => setDialMinute(30)}
                type="button"
              >
                <img alt="30" className="aa-badge-img" src={badge30} />
              </button>
              <button
                aria-label="45 хвилин"
                className="aa-badge-btn aa-badge-outer-left"
                onClick={() => setDialMinute(45)}
                type="button"
              >
                <img alt="45" className="aa-badge-img" src={badge45} />
              </button>

              {/* Клікабельні опорні позначки годин (24/00, 6, 12, 18) */}
              <button
                aria-label="00 годин"
                className="aa-badge-btn aa-badge-inner-top"
                onClick={() => setDialHour(0)}
                type="button"
              >
                <img alt="24" className="aa-badge-img" src={badge24} />
              </button>
              <button
                aria-label="06 годин"
                className="aa-badge-inner-right"
                onClick={() => setDialHour(6)}
                type="button"
              >
                6
              </button>
              <button
                aria-label="12 годин"
                className="aa-badge-btn aa-badge-inner-bottom"
                onClick={() => setDialHour(12)}
                type="button"
              >
                <img alt="12" className="aa-badge-img" src={badge12} />
              </button>
              <button
                aria-label="18 годин"
                className="aa-badge-btn aa-badge-inner-left"
                onClick={() => setDialHour(18)}
                type="button"
              >
                <img alt="18" className="aa-badge-img" src={badge18} />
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
              <img alt="" className="aa-add-fab-icon" src={iconPlus} />
            </IonFabButton>
          </div>

          {/* 2. 7-Day Carousel Slider (Пн–Нд, 5 видимих кнопок + гортання стрілками ‹ ›) */}
          <div className="aa-days-row">
            <button
              aria-label="Попередній день"
              className="aa-arrow-btn"
              data-testid="days-prev-btn"
              onClick={() => scrollDays(-1)}
              type="button"
            >
              ‹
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
              ›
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
              <span className="aa-condition-emoji">🚨</span>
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
              <span className="aa-condition-emoji">🌧️</span>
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
              <span className="aa-condition-emoji">🥶</span>
              <span className="aa-condition-label">{t.alarms.condFrost}</span>
            </button>
          </div>

          {/* 4. Alarm List */}
          <div className="aa-alarms-list" data-testid="alarms-list">
            {alarms.map((alarm) => (
              <div className="aa-alarm-row" data-testid={`alarm-row-${alarm.time}`} key={alarm.id}>
                <div className="aa-alarm-left">
                  <div className="aa-alarm-main-col">
                    <div className="aa-alarm-top-line">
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
                    <span className="aa-alarm-loc-sub">
                      {alarm.locationLabel ?? locationSubtitle} · {alarm.days}
                    </span>
                  </div>
                </div>

                <div className="aa-alarm-actions">
                  <button
                    aria-label={`Перевірити дзвінок ${alarm.time}`}
                    className="aa-delete-alarm-btn"
                    data-testid={`test-ring-${alarm.time}`}
                    onClick={() => void triggerTestAlarm(alarm)}
                    title="Перевірити сигнал будильника зараз"
                    type="button"
                  >
                    🔔
                  </button>
                  <button
                    aria-label={`Видалити будильник ${alarm.time}`}
                    className="aa-delete-alarm-btn"
                    onClick={() => deleteAlarm(alarm.id)}
                    type="button"
                  >
                    ×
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
    </IonPage>
  );
};

export default AlarmsPage;
