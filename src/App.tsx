import {
  IonApp,
  IonIcon,
  IonLabel,
  IonRouterOutlet,
  IonSpinner,
  IonTabBar,
  IonTabButton,
  IonTabs,
  setupIonicReact,
} from '@ionic/react';
import { IonReactRouter } from '@ionic/react-router';
import {
  alarm,
  alarmOutline,
  calendar,
  calendarOutline,
  notifications,
  notificationsOutline,
  settings as settingsIcon,
  settingsOutline,
  sparkles,
  sparklesOutline,
} from 'ionicons/icons';
import React, { useState } from 'react';
import { Navigate, Route } from 'react-router-dom';

import AccountModal from './components/AccountModal';
import AlarmRingingOverlay from './components/AlarmRingingOverlay';
import { AlarmStoreProvider } from './context/AlarmStoreContext';
import { useAlarmStore } from './context/useAlarmStore';
import { getTranslations } from './i18n/translations';
import AiBotPage from './pages/AiBotPage';
import AlarmsPage from './pages/AlarmsPage';
import AlertsMapPage from './pages/AlertsMapPage';
import AuthPage from './pages/AuthPage';
import MapPickerPage from './pages/MapPickerPage';
import SchedulePage from './pages/SchedulePage';
import SettingsPage from './pages/SettingsPage';

/* Core CSS required for Ionic components to work properly */
import '@ionic/react/css/core.css';

/* Basic CSS for apps built with Ionic */
import '@ionic/react/css/normalize.css';
import '@ionic/react/css/structure.css';
import '@ionic/react/css/typography.css';

/* Optional CSS utils */
import '@ionic/react/css/padding.css';
import '@ionic/react/css/float-elements.css';
import '@ionic/react/css/text-alignment.css';
import '@ionic/react/css/text-transformation.css';
import '@ionic/react/css/flex-utils.css';
import '@ionic/react/css/display.css';

/* AlarmAlert UI Theme variables */
import './theme/variables.css';

setupIonicReact({
  mode: 'ios',
});

function resolveInitialTab(): string {
  if (typeof window === 'undefined') return 'alarms';
  const path = window.location.pathname;
  if (path.startsWith('/alerts')) return 'alerts';
  if (path.startsWith('/rozklad') || path.startsWith('/schedule')) return 'schedule';
  if (path.startsWith('/ai-bot')) return 'ai-bot';
  if (path.startsWith('/settings')) return 'settings';
  return 'alarms';
}

const AppShell: React.FC = () => {
  const [selectedTab, setSelectedTab] = useState<string>(resolveInitialTab);
  const { authUser, authLoading, settings } = useAlarmStore();
  const t = getTranslations(settings.language);

  const isOAuthCallback =
    typeof window !== 'undefined' &&
    (window.location.search.includes('code=') || window.location.hash.includes('access_token='));

  if (authLoading) {
    return (
      <div
        data-testid="auth-loading-shell"
        style={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '12px',
          background: '#ffffff',
          color: '#64748b',
          fontSize: '13px',
        }}
      >
        <IonSpinner name="crescent" />
        <span>{isOAuthCallback ? 'Завершення входу через Google...' : 'Перевірка сесії Supabase...'}</span>
      </div>
    );
  }

  // Приватні екрани відкриваються ЛИШЕ за наявності чинної сесії Supabase Auth
  if (!authUser) {
    return (
      <IonReactRouter>
        <IonRouterOutlet>
          <Route element={<AuthPage />} path="/auth" />
          <Route element={<Navigate replace to="/auth" />} path="*" />
        </IonRouterOutlet>
      </IonReactRouter>
    );
  }

  if (typeof window !== 'undefined' && window.location.pathname.startsWith('/map-picker')) {
    return <MapPickerPage />;
  }

  return (
    <IonReactRouter>
      <IonTabs onIonTabsDidChange={(e) => setSelectedTab(e.detail.tab)}>
        <IonRouterOutlet>
          <Route element={<AlarmsPage />} path="/alarms" />
          <Route element={<AlertsMapPage />} path="/alerts" />
          <Route element={<SchedulePage />} path="/rozklad" />
          <Route element={<Navigate replace to="/rozklad" />} path="/schedule" />
          <Route element={<AiBotPage />} path="/ai-bot" />
          <Route element={<SettingsPage />} path="/settings" />
          <Route element={<MapPickerPage />} path="/map-picker" />
          <Route element={<Navigate replace to="/alarms" />} path="/auth" />
          <Route element={<Navigate replace to="/alarms" />} path="/" />
        </IonRouterOutlet>

        <IonTabBar className="aa-tab-bar" slot="bottom">
          <IonTabButton className="aa-tab-btn" href="/alarms" tab="alarms">
            <span className="aa-tab-icon-wrap">
              <IonIcon
                aria-hidden="true"
                className="aa-tab-icon"
                icon={selectedTab === 'alarms' ? alarm : alarmOutline}
              />
            </span>
            <IonLabel className="aa-tab-label">{t.tabs.alarms}</IonLabel>
          </IonTabButton>

          <IonTabButton className="aa-tab-btn" href="/alerts" tab="alerts">
            <span className="aa-tab-icon-wrap">
              <IonIcon
                aria-hidden="true"
                className="aa-tab-icon"
                icon={selectedTab === 'alerts' ? notifications : notificationsOutline}
              />
            </span>
            <IonLabel className="aa-tab-label">{t.tabs.alerts}</IonLabel>
          </IonTabButton>

          <IonTabButton className="aa-tab-btn" href="/rozklad" tab="schedule">
            <span className="aa-tab-icon-wrap">
              <IonIcon
                aria-hidden="true"
                className="aa-tab-icon"
                icon={selectedTab === 'schedule' ? calendar : calendarOutline}
              />
            </span>
            <IonLabel className="aa-tab-label">{t.tabs.schedule}</IonLabel>
          </IonTabButton>

          <IonTabButton className="aa-tab-btn" href="/ai-bot" tab="ai-bot">
            <span className="aa-tab-icon-wrap">
              <IonIcon
                aria-hidden="true"
                className="aa-tab-icon"
                icon={selectedTab === 'ai-bot' ? sparkles : sparklesOutline}
              />
              {selectedTab === 'ai-bot' && <span className="aa-tab-dot" />}
            </span>
            <IonLabel className="aa-tab-label">{t.tabs.aiBot}</IonLabel>
          </IonTabButton>

          <IonTabButton className="aa-tab-btn" href="/settings" tab="settings">
            <span className="aa-tab-icon-wrap">
              <IonIcon
                aria-hidden="true"
                className="aa-tab-icon"
                icon={selectedTab === 'settings' ? settingsIcon : settingsOutline}
              />
            </span>
            <IonLabel className="aa-tab-label">{t.tabs.settings}</IonLabel>
          </IonTabButton>
        </IonTabBar>
      </IonTabs>
    </IonReactRouter>
  );
};

const App: React.FC = () => (
  <IonApp>
    <AlarmStoreProvider>
      <AppShell />
      <AlarmRingingOverlay />
      <AccountModal />
    </AlarmStoreProvider>
  </IonApp>
);

export default App;
