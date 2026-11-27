import { IonContent, IonPage } from '@ionic/react';
import React, { useState } from 'react';
import './AlertsMapPage.css';

const ALERTS_HOST_URL = 'https://alerts.in.ua/';

const AlertsMapPage: React.FC = () => {
  const [isLoading, setIsLoading] = useState(true);

  return (
    <IonPage data-testid="alerts-map-page">
      <IonContent className="aa-webview-content" fullscreen scrollY={false}>
        <div className="aa-webview-host">
          {isLoading && <div className="aa-webview-progress" />}
          <iframe
            allow="geolocation; fullscreen"
            className="aa-webview-iframe"
            data-testid="alerts-iframe"
            onLoad={() => setIsLoading(false)}
            src={ALERTS_HOST_URL}
            title="Карта тривог alerts.in.ua"
          />
        </div>
      </IonContent>
    </IonPage>
  );
};

export default AlertsMapPage;
