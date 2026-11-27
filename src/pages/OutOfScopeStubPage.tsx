import { IonContent, IonPage, useIonRouter } from '@ionic/react';
import React from 'react';

interface OutOfScopeStubPageProps {
  title: string;
}

const OutOfScopeStubPage: React.FC<OutOfScopeStubPageProps> = ({ title }) => {
  const router = useIonRouter();

  return (
    <IonPage>
      <IonContent className="ion-padding">
        <div
          style={{
            maxWidth: 360,
            margin: '48px auto',
            padding: 20,
            borderRadius: 16,
            background: 'var(--aa-surface-slate)',
            border: '1px solid var(--aa-border)',
            textAlign: 'center',
          }}
        >
          <h2 style={{ margin: '0 0 8px', fontSize: 16, color: 'var(--aa-text-primary)' }}>{title}</h2>
          <p style={{ margin: '0 0 16px', fontSize: 12, color: 'var(--aa-text-muted)' }}>
            Цей екран позначено як поза межами першого сценарію ЛР №4.
          </p>
          <button
            onClick={() => router.push('/alarms', 'back')}
            style={{
              padding: '8px 16px',
              borderRadius: 9999,
              border: 'none',
              background: 'var(--aa-primary)',
              color: '#ffffff',
              fontFamily: 'inherit',
              fontSize: 12,
              cursor: 'pointer',
            }}
            type="button"
          >
            До будильників
          </button>
        </div>
      </IonContent>
    </IonPage>
  );
};

export default OutOfScopeStubPage;
