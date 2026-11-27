import { IonApp, IonLabel, IonRouterOutlet, IonTabBar, IonTabButton, IonTabs, setupIonicReact } from '@ionic/react';
import { IonReactRouter } from '@ionic/react-router';
import React, { useState } from 'react';
import { Navigate, Route } from 'react-router-dom';

import tabAlarmActive from './assets/figma/tab-alarm-active.svg';
import tabAlarm from './assets/figma/tab-alarm.svg';
import tabAlerts from './assets/figma/tab-alerts.svg';
import tabBotActive from './assets/figma/tab-bot-active.svg';
import tabBot from './assets/figma/tab-bot.svg';
import tabSchedule from './assets/figma/tab-schedule.svg';
import tabSettingsActive from './assets/figma/tab-settings-active.svg';
import tabSettings from './assets/figma/tab-settings.svg';
import { AlarmStoreProvider } from './context/AlarmStoreContext';
import AiBotPage from './pages/AiBotPage';
import AlarmsPage from './pages/AlarmsPage';
import OutOfScopeStubPage from './pages/OutOfScopeStubPage';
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

const App: React.FC = () => {
  const [selectedTab, setSelectedTab] = useState<string>('alarms');

  return (
    <IonApp>
      <AlarmStoreProvider>
        <IonReactRouter>
          <IonTabs onIonTabsDidChange={(e) => setSelectedTab(e.detail.tab)}>
            <IonRouterOutlet>
              <Route element={<AlarmsPage />} path="/alarms" />
              <Route element={<OutOfScopeStubPage title="Тривоги" />} path="/alerts" />
              <Route element={<OutOfScopeStubPage title="Розклад" />} path="/schedule" />
              <Route element={<AiBotPage />} path="/ai-bot" />
              <Route element={<SettingsPage />} path="/settings" />
              <Route element={<Navigate replace to="/alarms" />} path="/" />
            </IonRouterOutlet>

            <IonTabBar className="aa-tab-bar" slot="bottom">
              <IonTabButton className="aa-tab-btn" href="/alarms" tab="alarms">
                <span className="aa-tab-icon-wrap">
                  <img alt="" className="aa-tab-icon" src={selectedTab === 'alarms' ? tabAlarmActive : tabAlarm} />
                </span>
                <IonLabel className="aa-tab-label">Будильник</IonLabel>
              </IonTabButton>

              <IonTabButton className="aa-tab-btn" href="/alerts" tab="alerts">
                <span className="aa-tab-icon-wrap">
                  <img alt="" className="aa-tab-icon" src={tabAlerts} />
                </span>
                <IonLabel className="aa-tab-label">Тривоги</IonLabel>
              </IonTabButton>

              <IonTabButton className="aa-tab-btn" href="/schedule" tab="schedule">
                <span className="aa-tab-icon-wrap">
                  <img alt="" className="aa-tab-icon" src={tabSchedule} />
                </span>
                <IonLabel className="aa-tab-label">Розклад</IonLabel>
              </IonTabButton>

              <IonTabButton className="aa-tab-btn" href="/ai-bot" tab="ai-bot">
                <span className="aa-tab-icon-wrap">
                  <img alt="" className="aa-tab-icon" src={selectedTab === 'ai-bot' ? tabBotActive : tabBot} />
                  {selectedTab === 'ai-bot' && <span className="aa-tab-dot" />}
                </span>
                <IonLabel className="aa-tab-label">ШІ-бот</IonLabel>
              </IonTabButton>

              <IonTabButton className="aa-tab-btn" href="/settings" tab="settings">
                <span className="aa-tab-icon-wrap">
                  <img
                    alt=""
                    className="aa-tab-icon"
                    src={selectedTab === 'settings' ? tabSettingsActive : tabSettings}
                  />
                </span>
                <IonLabel className="aa-tab-label">Налаштування</IonLabel>
              </IonTabButton>
            </IonTabBar>
          </IonTabs>
        </IonReactRouter>
      </AlarmStoreProvider>
    </IonApp>
  );
};

export default App;
