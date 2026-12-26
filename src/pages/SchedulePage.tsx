import { IonContent, IonPage } from '@ionic/react';
import React, { useState } from 'react';
import './SchedulePage.css';

const isCapacitorNative =
  typeof window !== 'undefined' && (window.location.protocol === 'capacitor:' || window.location.protocol === 'file:');
const apiBase = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '').replace(/\/$/, '');

const SCHEDULE_HOST_URL = isCapacitorNative
  ? 'https://rozklad.ztu.edu.ua/schedule/group/list'
  : `${apiBase}/schedule/group/list`;

const SchedulePage: React.FC = () => {
  const [isLoading, setIsLoading] = useState(true);

  return (
    <IonPage data-testid="schedule-page">
      <IonContent className="aa-webview-content" fullscreen scrollY={false}>
        <div className="aa-webview-host">
          {isLoading && <div className="aa-webview-progress" />}
          <iframe
            allow="fullscreen"
            className="aa-webview-iframe"
            data-testid="schedule-iframe"
            onLoad={() => setIsLoading(false)}
            src={SCHEDULE_HOST_URL}
            title="Розклад занять"
          />
        </div>
      </IonContent>
    </IonPage>
  );
};

export default SchedulePage;
