import { Capacitor } from '@capacitor/core';
import { IonIcon, IonModal } from '@ionic/react';
import {
  alarmOutline,
  checkmarkCircleOutline,
  closeOutline,
  cloudDoneOutline,
  logOutOutline,
  notificationsOutline,
  personCircleOutline,
  refreshOutline,
  shieldCheckmarkOutline,
} from 'ionicons/icons';
import React, { useState } from 'react';

import { useAlarmStore } from '../context/useAlarmStore';
import { openNativeFullScreenAlarmSettings } from '../services/nativeAlarmPlugin';
import { fetchAlarmById } from '../services/supabaseData';
import './AccountModal.css';

const AccountModal: React.FC = () => {
  const {
    authUser,
    isAccountModalOpen,
    oneSignalStatus,
    setAccountModalOpen,
    refreshFromSupabase,
    requestNativePushPermission,
    signOut,
  } = useAlarmStore();

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [rlsTestId, setRlsTestId] = useState('');
  const [rlsResult, setRlsResult] = useState<string | null>(null);

  const handleClose = () => {
    setFeedback(null);
    setRlsResult(null);
    setAccountModalOpen(false);
  };

  const handleRefresh = async () => {
    setBusy(true);
    setFeedback(null);
    await refreshFromSupabase();
    setBusy(false);
    setFeedback({ kind: 'ok', text: 'Дані оновлено з PostgreSQL Supabase.' });
  };

  const handleEnableOneSignal = async () => {
    setBusy(true);
    setFeedback(null);
    const res = await requestNativePushPermission();
    setBusy(false);
    if (res.granted) {
      setFeedback({
        kind: 'ok',
        text: res.subscriptionId
          ? `OneSignal Push увімкнено! Subscription ID: ${res.subscriptionId}`
          : 'OneSignal Push увімкнено!',
      });
    } else {
      setFeedback({ kind: 'err', text: res.error ?? 'Не вдалося увімкнути OneSignal Push.' });
    }
  };

  const handleCheckRlsById = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = rlsTestId.trim();
    if (!trimmed) return;
    setBusy(true);
    setRlsResult(null);
    try {
      const record = await fetchAlarmById(trimmed);
      if (record) {
        setRlsResult(`Знайдено власний запис: ${record.time} (${record.label || record.locationLabel}).`);
      } else {
        setRlsResult('Доступ заборонено RLS або запис не існує (0 рядків повернуто з Supabase).');
      }
    } catch (err) {
      setRlsResult(err instanceof Error ? err.message : 'Помилка перевірки RLS.');
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setBusy(true);
    await signOut();
    setBusy(false);
    handleClose();
  };

  return (
    <IonModal
      breakpoints={[0, 0.85, 0.96]}
      className="aa-account-modal"
      initialBreakpoint={0.85}
      isOpen={isAccountModalOpen}
      onDidDismiss={handleClose}
    >
      <div className="aa-account-sheet" data-testid="account-modal">
        <div className="aa-account-header">
          <div className="aa-account-title-row">
            <span className="aa-account-badge">
              <IonIcon aria-hidden="true" icon={personCircleOutline} />
            </span>
            <div>
              <h2 className="aa-account-title">Обліковий запис · Supabase</h2>
              <p className="aa-account-sub">{authUser?.email ?? 'Авторизований користувач'}</p>
            </div>
          </div>
          <button aria-label="Закрити" className="aa-account-close" onClick={handleClose} type="button">
            <IonIcon aria-hidden="true" icon={closeOutline} />
          </button>
        </div>

        {feedback && (
          <div className={`aa-account-alert aa-account-alert--${feedback.kind}`} role="status">
            <IonIcon aria-hidden="true" icon={checkmarkCircleOutline} />
            <span>{feedback.text}</span>
          </div>
        )}

        <div className="aa-account-card">
          <div className="aa-account-meta-row">
            <span className="aa-account-pill">
              <IonIcon aria-hidden="true" icon={cloudDoneOutline} />
              <span>Supabase Auth активний</span>
            </span>
          </div>
          <div className="aa-account-uid">User ID: {authUser?.id ?? '—'}</div>
          <div className="aa-account-actions">
            <button
              className="aa-account-btn aa-account-btn--soft"
              data-testid="account-refresh-btn"
              disabled={busy}
              onClick={() => void handleRefresh()}
              type="button"
            >
              <IonIcon aria-hidden="true" icon={refreshOutline} />
              <span>Оновити з БД</span>
            </button>
            <button
              className="aa-account-btn aa-account-btn--danger"
              data-testid="account-signout-btn"
              disabled={busy}
              onClick={() => void handleSignOut()}
              type="button"
            >
              <IonIcon aria-hidden="true" icon={logOutOutline} />
              <span>Вийти</span>
            </button>
          </div>
        </div>

        {/* OneSignal Native Push блок */}
        <div className="aa-account-card">
          <div className="aa-account-section-head">
            <IonIcon aria-hidden="true" icon={notificationsOutline} />
            <span>Мобільні Push-сповіщення (OneSignal)</span>
          </div>
          <p className="aa-account-desc">
            Сповіщення потрібні, щоб телефон отримував нагадування та тестові push із панелі OneSignal навіть коли
            застосунок згорнуто.
          </p>
          {oneSignalStatus.subscriptionId && (
            <div className="aa-account-uid">Subscription ID: {oneSignalStatus.subscriptionId}</div>
          )}
          <button
            className="aa-account-btn aa-account-btn--primary"
            data-testid="onesignal-permission-btn"
            disabled={busy}
            onClick={() => void handleEnableOneSignal()}
            type="button"
          >
            <IonIcon aria-hidden="true" icon={notificationsOutline} />
            <span>
              {oneSignalStatus.permissionGranted ? 'Дозвіл OneSignal активний' : 'Дозволити Push (OneSignal)'}
            </span>
          </button>
          {Capacitor.isNativePlatform() && (
            <button
              className="aa-account-btn aa-account-btn--soft"
              onClick={() => void openNativeFullScreenAlarmSettings()}
              type="button"
            >
              <IonIcon aria-hidden="true" icon={alarmOutline} />
              <span>Дозвіл будильника поверх екрана (Android 14+)</span>
            </button>
          )}
        </div>

        {/* Інструмент демонстрації RLS на захисті (перевірка читання запису за ID) */}
        <div className="aa-account-card">
          <div className="aa-account-section-head">
            <IonIcon aria-hidden="true" icon={shieldCheckmarkOutline} />
            <span>Перевірка RLS за ID будильника</span>
          </div>
          <form className="aa-account-rls-form" onSubmit={(e) => void handleCheckRlsById(e)}>
            <input
              className="aa-account-input"
              data-testid="rls-check-input"
              onChange={(e) => setRlsTestId(e.target.value)}
              placeholder="Вставте UUID будильника іншого акаунта..."
              type="text"
              value={rlsTestId}
            />
            <button className="aa-account-btn aa-account-btn--soft" disabled={busy || !rlsTestId.trim()} type="submit">
              Перевірити
            </button>
          </form>
          {rlsResult && (
            <div className="aa-account-rls-result" data-testid="rls-check-result">
              {rlsResult}
            </div>
          )}
        </div>
      </div>
    </IonModal>
  );
};

export default AccountModal;
