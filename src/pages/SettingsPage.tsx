import { IonContent, IonPage, useIonRouter } from '@ionic/react';
import React from 'react';

import tileAlerts from '../assets/figma/tile-alerts.svg';
import tileBot from '../assets/figma/tile-bot.svg';
import tileLocation from '../assets/figma/tile-location.svg';
import tileMelody from '../assets/figma/tile-melody.svg';
import tileSchedule from '../assets/figma/tile-schedule.svg';
import tileTheme from '../assets/figma/tile-theme.svg';
import tileVibration from '../assets/figma/tile-vibration.svg';
import tileWeather from '../assets/figma/tile-weather.svg';
import { useAlarmStore } from '../context/useAlarmStore';
import { getTranslations } from '../i18n/translations';
import { lookupOblastAlert } from '../services/alertsApi';
import { formatLocationSubtitle } from '../services/geocodingApi';
import type { TransportProfile } from '../services/routeApi';
import './SettingsPage.css';

interface BentoTileConfig {
  id: string;
  title: string;
  subtitle: string;
  icon: string;
  dotColor?: 'red' | 'blue';
  onClick: () => void;
}

const PROFILE_CYCLE: TransportProfile[] = ['foot-walking', 'driving-car', 'cycling-regular'];
const PROFILE_LABEL: Record<TransportProfile, string> = {
  'foot-walking': 'Пішки',
  'driving-car': 'Авто',
  'cycling-regular': 'Вело',
};

const SettingsPage: React.FC = () => {
  const router = useIonRouter();
  const {
    settings,
    selectedLocation,
    alertsSnapshot,
    weather,
    routeSummary,
    setGridDensity,
    setActiveTile,
    openMapPickerTab,
    toggleSettingFlag,
    cycleMelody,
    toggleLanguage,
    updateApiConfig,
    refreshLiveWeather,
    refreshLiveAlerts,
    refreshRoute,
  } = useAlarmStore();

  const t = getTranslations(settings.language);
  const locationSubtitle = formatLocationSubtitle(selectedLocation);
  const isRegionAlert = lookupOblastAlert(alertsSnapshot.oblastAlerts, selectedLocation.oblast);

  const cycleTransportProfile = () => {
    const idx = PROFILE_CYCLE.indexOf(settings.transportProfile);
    const nextProfile = PROFILE_CYCLE[(idx + 1) % PROFILE_CYCLE.length];
    setActiveTile('route');
    updateApiConfig({ transportProfile: nextProfile });
    void refreshRoute(nextProfile);
  };

  const tiles: BentoTileConfig[] = [
    {
      id: 'location',
      title: t.settings.location,
      subtitle: locationSubtitle,
      icon: tileLocation,
      dotColor: isRegionAlert ? 'red' : 'blue',
      onClick: openMapPickerTab,
    },
    {
      id: 'alerts',
      title: t.settings.alerts,
      subtitle: settings.alertsEnabled ? t.settings.enabled : t.settings.disabled,
      icon: tileAlerts,
      dotColor: settings.alertsEnabled ? 'blue' : undefined,
      onClick: () => {
        setActiveTile('alerts');
        toggleSettingFlag('alertsEnabled');
        void refreshLiveAlerts();
      },
    },
    {
      id: 'weather',
      title: t.settings.weather,
      subtitle: settings.weatherEnabled
        ? `${weather.temperatureLabel} · ${weather.source === 'Open-Meteo Live' ? 'Live' : 'Авто'}`
        : t.settings.disabled,
      icon: tileWeather,
      dotColor: settings.weatherEnabled ? 'blue' : undefined,
      onClick: () => {
        setActiveTile('weather');
        toggleSettingFlag('weatherEnabled');
        void refreshLiveWeather();
      },
    },
    {
      id: 'route',
      title: t.settings.routeOrs,
      subtitle: `${routeSummary.durationMin} ${t.alarms.min} · ${PROFILE_LABEL[settings.transportProfile]}`,
      icon: tileSchedule,
      dotColor: 'blue',
      onClick: cycleTransportProfile,
    },
    {
      id: 'bot',
      title: t.settings.aiBot,
      subtitle: 'Haiku 5.5 · Голос',
      icon: tileBot,
      dotColor: 'blue',
      onClick: () => {
        setActiveTile('bot');
        router.push('/ai-bot');
      },
    },
    {
      id: 'melody',
      title: t.settings.melody,
      subtitle: settings.melody,
      icon: tileMelody,
      onClick: cycleMelody,
    },
    {
      id: 'vibration',
      title: t.settings.vibration,
      subtitle: settings.vibrationEnabled ? t.settings.active : t.settings.inactive,
      icon: tileVibration,
      dotColor: settings.vibrationEnabled ? 'blue' : undefined,
      onClick: () => {
        setActiveTile('vibration');
        toggleSettingFlag('vibrationEnabled');
      },
    },
    {
      id: 'theme',
      title: t.settings.langTheme,
      subtitle: `${settings.language.toUpperCase()} · ${settings.themeLabel}`,
      icon: tileTheme,
      onClick: toggleLanguage,
    },
  ];

  return (
    <IonPage data-testid="settings-page">
      <IonContent fullscreen className="aa-settings-content">
        <div className="aa-settings-screen">
          {/* Header with Google Maps location picker chip and 2x2 / 3x3 density toggle */}
          <div className="aa-settings-header">
            <button
              className="aa-location-chip"
              data-testid="settings-location-chip"
              onClick={openMapPickerTab}
              title="Вибрати точку на Google Картах у новій вкладці"
              type="button"
            >
              <span className={`aa-status-dot ${isRegionAlert ? 'aa-status-dot--red' : 'aa-status-dot--blue'}`} />
              <span>{locationSubtitle}</span>
            </button>

            <div aria-label="Щільність сітки" className="aa-density-switch" role="group">
              <button
                aria-pressed={settings.gridDensity === '2x2'}
                className={`aa-density-btn ${settings.gridDensity === '2x2' ? 'aa-density-btn--active' : ''}`}
                data-testid="grid-2x2-btn"
                onClick={() => setGridDensity('2x2')}
                type="button"
              >
                2×2
              </button>
              <button
                aria-pressed={settings.gridDensity === '3x3'}
                className={`aa-density-btn ${settings.gridDensity === '3x3' ? 'aa-density-btn--active' : ''}`}
                data-testid="grid-3x3-btn"
                onClick={() => setGridDensity('3x3')}
                type="button"
              >
                3×3
              </button>
            </div>
          </div>

          {/* Bento Grid */}
          <div
            className={`aa-bento-grid ${settings.gridDensity === '2x2' ? 'aa-bento-grid--2x2' : 'aa-bento-grid--3x3'}`}
            data-testid="settings-bento-grid"
          >
            {tiles.map((tile) => {
              const isSelected = settings.activeTileId === tile.id;
              return (
                <button
                  className={`aa-bento-tile ${isSelected ? 'aa-bento-tile--active' : ''}`}
                  data-testid={`tile-${tile.id}`}
                  key={tile.id}
                  onClick={tile.onClick}
                  type="button"
                >
                  <div className="aa-bento-top">
                    <img alt="" className="aa-bento-icon" src={tile.icon} />
                    {tile.dotColor && (
                      <span
                        className={`aa-status-dot ${
                          tile.dotColor === 'red' ? 'aa-status-dot--red' : 'aa-status-dot--blue'
                        }`}
                      />
                    )}
                  </div>
                  <div className="aa-bento-meta">
                    <div className="aa-bento-title">{tile.title}</div>
                    <div className="aa-bento-sub">{tile.subtitle}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </IonContent>
    </IonPage>
  );
};

export default SettingsPage;
