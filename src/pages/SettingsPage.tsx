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
import './SettingsPage.css';

interface BentoTileConfig {
  id: string;
  title: string;
  subtitle: string;
  icon: string;
  dotColor?: 'red' | 'blue';
  onClick: () => void;
}

const SettingsPage: React.FC = () => {
  const router = useIonRouter();
  const {
    settings,
    currentRegion,
    setGridDensity,
    setActiveTile,
    cycleRegion,
    toggleSettingFlag,
    cycleMelody,
    toggleThemeLabel,
  } = useAlarmStore();

  const tiles: BentoTileConfig[] = [
    {
      id: 'location',
      title: 'Локація',
      subtitle: currentRegion.shortSubtitle,
      icon: tileLocation,
      dotColor: currentRegion.hasActiveAlert ? 'red' : 'blue',
      onClick: cycleRegion,
    },
    {
      id: 'alerts',
      title: 'Тривоги',
      subtitle: settings.alertsEnabled ? 'Увімкнено' : 'Вимкнено',
      icon: tileAlerts,
      dotColor: settings.alertsEnabled ? 'blue' : undefined,
      onClick: () => {
        setActiveTile('alerts');
        toggleSettingFlag('alertsEnabled');
      },
    },
    {
      id: 'weather',
      title: 'Погода',
      subtitle: settings.weatherEnabled ? `${currentRegion.temperature} · Авто` : 'Вимкнено',
      icon: tileWeather,
      dotColor: settings.weatherEnabled ? 'blue' : undefined,
      onClick: () => {
        setActiveTile('weather');
        toggleSettingFlag('weatherEnabled');
      },
    },
    {
      id: 'schedule',
      title: 'Розклад',
      subtitle: 'Сайт ВНЗ',
      icon: tileSchedule,
      onClick: () => {
        setActiveTile('schedule');
        router.push('/schedule');
      },
    },
    {
      id: 'bot',
      title: 'ШІ-бот',
      subtitle: 'Голос + Фото',
      icon: tileBot,
      dotColor: 'blue',
      onClick: () => {
        setActiveTile('bot');
        router.push('/ai-bot');
      },
    },
    {
      id: 'melody',
      title: 'Мелодія',
      subtitle: settings.melody,
      icon: tileMelody,
      onClick: cycleMelody,
    },
    {
      id: 'vibration',
      title: 'Вібрація',
      subtitle: settings.vibrationEnabled ? 'Активна' : 'Вимкнена',
      icon: tileVibration,
      dotColor: settings.vibrationEnabled ? 'blue' : undefined,
      onClick: () => {
        setActiveTile('vibration');
        toggleSettingFlag('vibrationEnabled');
      },
    },
    {
      id: 'theme',
      title: 'Тема',
      subtitle: settings.themeLabel,
      icon: tileTheme,
      onClick: toggleThemeLabel,
    },
  ];

  return (
    <IonPage data-testid="settings-page">
      <IonContent fullscreen className="aa-settings-content">
        <div className="aa-settings-screen">
          {/* Header with location status chip and 2x2 / 3x3 density toggle (Figma node 2:865) */}
          <div className="aa-settings-header">
            <button
              className="aa-location-chip"
              data-testid="settings-location-chip"
              onClick={cycleRegion}
              type="button"
            >
              <span
                className={`aa-status-dot ${
                  currentRegion.hasActiveAlert ? 'aa-status-dot--red' : 'aa-status-dot--blue'
                }`}
              />
              <span>{currentRegion.name}</span>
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

          {/* Bento Grid (Figma node 2:876 & 2:993) */}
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
