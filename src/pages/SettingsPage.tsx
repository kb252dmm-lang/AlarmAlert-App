import { IonContent, IonIcon, IonPage, useIonRouter } from '@ionic/react';
import {
  bicycleOutline,
  carOutline,
  cloudDoneOutline,
  keyOutline,
  locationOutline,
  musicalNotesOutline,
  notificationsOutline,
  pulseOutline,
  rainyOutline,
  sparklesOutline,
  sunnyOutline,
  walkOutline,
} from 'ionicons/icons';
import React from 'react';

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
  accent?: 'primary' | 'danger' | 'amber' | 'sky' | 'muted';
  dotColor?: 'red' | 'blue';
  onClick: () => void;
}

const PROFILE_CYCLE: TransportProfile[] = ['foot-walking', 'driving-car', 'cycling-regular'];
const PROFILE_LABEL: Record<TransportProfile, string> = {
  'foot-walking': 'Пішки',
  'driving-car': 'Авто',
  'cycling-regular': 'Вело',
};
const PROFILE_ICON: Record<TransportProfile, string> = {
  'foot-walking': walkOutline,
  'driving-car': carOutline,
  'cycling-regular': bicycleOutline,
};

const SettingsPage: React.FC = () => {
  const router = useIonRouter();
  const {
    settings,
    selectedLocation,
    alertsSnapshot,
    weather,
    routeSummary,
    accessKey,
    isAccessKeyActive,
    cloudSyncStatus,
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
    setAuthModalOpen,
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
      icon: locationOutline,
      accent: isRegionAlert ? 'danger' : 'primary',
      dotColor: isRegionAlert ? 'red' : 'blue',
      onClick: openMapPickerTab,
    },
    {
      id: 'alerts',
      title: t.settings.alerts,
      subtitle: settings.alertsEnabled ? t.settings.enabled : t.settings.disabled,
      icon: notificationsOutline,
      accent: settings.alertsEnabled ? 'danger' : 'muted',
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
      icon: rainyOutline,
      accent: settings.weatherEnabled ? 'sky' : 'muted',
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
      icon: PROFILE_ICON[settings.transportProfile],
      accent: 'primary',
      dotColor: 'blue',
      onClick: cycleTransportProfile,
    },
    {
      id: 'bot',
      title: t.settings.aiBot,
      subtitle: isAccessKeyActive ? 'Активний · Голос' : 'Потрібен ключ',
      icon: sparklesOutline,
      accent: isAccessKeyActive ? 'primary' : 'muted',
      dotColor: isAccessKeyActive ? 'blue' : undefined,
      onClick: () => {
        setActiveTile('bot');
        router.push('/ai-bot');
      },
    },
    {
      id: 'melody',
      title: t.settings.melody,
      subtitle: settings.melody,
      icon: musicalNotesOutline,
      accent: 'primary',
      onClick: cycleMelody,
    },
    {
      id: 'vibration',
      title: t.settings.vibration,
      subtitle: settings.vibrationEnabled ? t.settings.active : t.settings.inactive,
      icon: pulseOutline,
      accent: settings.vibrationEnabled ? 'primary' : 'muted',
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
      icon: sunnyOutline,
      accent: 'amber',
      onClick: toggleLanguage,
    },
    {
      id: 'cloud-key',
      title: 'Ключ · Хмара',
      subtitle:
        isAccessKeyActive && accessKey
          ? cloudSyncStatus === 'synced'
            ? `${accessKey.slice(0, 7)}… · OK`
            : 'Синхронізація'
          : 'Ввести ключ',
      icon: isAccessKeyActive ? cloudDoneOutline : keyOutline,
      accent: isAccessKeyActive ? 'primary' : 'muted',
      dotColor: isAccessKeyActive ? 'blue' : undefined,
      onClick: () => {
        setActiveTile('cloud-key');
        setAuthModalOpen(true);
      },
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
                    <span
                      className={`aa-bento-icon-wrap ${
                        tile.accent && tile.accent !== 'primary' ? `aa-bento-icon-wrap--${tile.accent}` : ''
                      }`}
                    >
                      <IonIcon aria-hidden="true" className="aa-bento-icon" icon={tile.icon} />
                    </span>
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
