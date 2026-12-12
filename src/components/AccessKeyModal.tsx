import { IonIcon, IonModal } from '@ionic/react';
import {
  checkmarkCircleOutline,
  closeOutline,
  cloudDoneOutline,
  copyOutline,
  keyOutline,
  logOutOutline,
  notificationsOffOutline,
  notificationsOutline,
  refreshOutline,
  sparklesOutline,
  volumeHighOutline,
  volumeMuteOutline,
} from 'ionicons/icons';
import React, { useState } from 'react';

import { useAlarmStore } from '../context/useAlarmStore';
import { normalizeAccessKey } from '../services/supabaseSync';
import './AccessKeyModal.css';

const EVENT_LABEL: Record<string, string> = {
  ring: 'Дзвінок будильника',
  postponed_silent: 'Перенесено (+5 хв)',
  alert_lifted: 'Відбій тривоги',
  test_loud: 'Тест зі звуком',
  test_silent: 'Тихий тест (+5 хв)',
};

const AccessKeyModal: React.FC = () => {
  const {
    accessKey,
    accessKeyExpiresAt,
    cloudSyncStatus,
    lastCloudSyncAt,
    cloudPushEvents,
    isAuthModalOpen,
    setAuthModalOpen,
    connectAccessKey,
    generateAndConnectAccessKey,
    syncCloudNow,
    disconnectAccessKey,
  } = useAlarmStore();

  const expiryLabel = accessKeyExpiresAt
    ? new Date(accessKeyExpiresAt).toLocaleDateString('uk-UA', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })
    : null;

  const [keyInput, setKeyInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const handleClose = () => {
    setFeedback(null);
    setAuthModalOpen(false);
  };

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    const res = await connectAccessKey(keyInput);
    setBusy(false);
    if (!res.ok) {
      setFeedback({ kind: 'err', text: res.error ?? 'Помилка підключення ключа' });
      return;
    }
    setKeyInput('');
    setFeedback({
      kind: 'ok',
      text:
        res.mode === 'loaded'
          ? 'Ключ знайдено — будильники й налаштування завантажено з Supabase.'
          : 'Створено новий хмарний сейф у Supabase.',
    });
  };

  const handleGenerate = async () => {
    setBusy(true);
    setFeedback(null);
    const res = await generateAndConnectAccessKey();
    setBusy(false);
    if (!res.ok || !res.key) {
      setFeedback({ kind: 'err', text: res.error ?? 'Не вдалося згенерувати ключ' });
      return;
    }
    setFeedback({
      kind: 'ok',
      text: `Ключ ${res.key} створено! Збережіть його, щоб відкривати свої будильники з будь-якого пристрою.`,
    });
  };

  const handleCopyKey = async () => {
    if (!accessKey) return;
    try {
      await navigator.clipboard.writeText(accessKey);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setFeedback({ kind: 'err', text: 'Скопіюйте ключ вручну.' });
    }
  };

  const handleManualSync = async () => {
    setBusy(true);
    const ok = await syncCloudNow();
    setBusy(false);
    setFeedback(
      ok
        ? { kind: 'ok', text: 'Дані успішно синхронізовано з Supabase.' }
        : { kind: 'err', text: 'Помилка синхронізації. Перевірте інтернет.' },
    );
  };

  return (
    <IonModal
      breakpoints={[0, 0.78, 0.94]}
      className="aa-key-modal"
      initialBreakpoint={0.78}
      isOpen={isAuthModalOpen}
      onDidDismiss={handleClose}
    >
      <div className="aa-key-sheet" data-testid="access-key-modal">
        <div className="aa-key-header">
          <div className="aa-key-title-row">
            <span className="aa-key-icon-badge">
              <IonIcon aria-hidden="true" icon={accessKey ? cloudDoneOutline : keyOutline} />
            </span>
            <div>
              <h2 className="aa-key-title">Вхід за ключиком · Supabase</h2>
              <p className="aa-key-sub">Без логінів, паролів і пошти — лише ваш персональний ключ</p>
            </div>
          </div>
          <button aria-label="Закрити" className="aa-key-close-btn" onClick={handleClose} type="button">
            <IonIcon aria-hidden="true" icon={closeOutline} />
          </button>
        </div>

        {feedback && (
          <div className={`aa-key-alert aa-key-alert--${feedback.kind}`} role="status">
            <IonIcon aria-hidden="true" icon={checkmarkCircleOutline} />
            <span>{feedback.text}</span>
          </div>
        )}

        {!accessKey ? (
          <div className="aa-key-body">
            <form className="aa-key-form" onSubmit={(e) => void handleConnect(e)}>
              <label className="aa-key-label" htmlFor="aa-access-key-input">
                Є свій ключик? Введіть його нижче:
              </label>
              <div className="aa-key-input-row">
                <input
                  autoComplete="off"
                  className="aa-key-input"
                  data-testid="access-key-input"
                  id="aa-access-key-input"
                  maxLength={24}
                  onChange={(e) => setKeyInput(normalizeAccessKey(e.target.value))}
                  placeholder="Напр. AA-7K9M-2X4Q"
                  type="text"
                  value={keyInput}
                />
                <button
                  className="aa-key-btn aa-key-btn--primary"
                  data-testid="connect-key-btn"
                  disabled={busy || keyInput.trim().length < 4}
                  type="submit"
                >
                  {busy ? '...' : 'Увійти'}
                </button>
              </div>
            </form>

            <div className="aa-key-divider">
              <span>або створіть миттєво</span>
            </div>

            <button
              className="aa-key-btn aa-key-btn--soft"
              data-testid="generate-key-btn"
              disabled={busy}
              onClick={() => void handleGenerate()}
              type="button"
            >
              <IonIcon aria-hidden="true" icon={sparklesOutline} />
              <span>Згенерувати новий ключик</span>
            </button>

            <p className="aa-key-hint">
              Ключ хешується через SHA-256 у вашому браузері й захищений Row-Level Security (RLS) у Supabase.
            </p>
          </div>
        ) : (
          <div className="aa-key-body">
            <div className="aa-key-active-card">
              <div className="aa-key-active-top">
                <span className={`aa-key-status-pill aa-key-status-pill--${cloudSyncStatus}`}>
                  <IonIcon aria-hidden="true" icon={cloudDoneOutline} />
                  <span>
                    {cloudSyncStatus === 'syncing'
                      ? 'Синхронізація...'
                      : cloudSyncStatus === 'error'
                        ? 'Офлайн-режим'
                        : `Синхронізовано${lastCloudSyncAt ? ` · ${lastCloudSyncAt}` : ''}`}
                  </span>
                </span>
                <button className="aa-key-copy-btn" onClick={() => void handleCopyKey()} type="button">
                  <IonIcon aria-hidden="true" icon={copied ? checkmarkCircleOutline : copyOutline} />
                  <span>{copied ? 'Скопійовано' : 'Копіювати'}</span>
                </button>
              </div>

              <div className="aa-key-code" data-testid="active-access-key">
                {accessKey}
              </div>

              {expiryLabel && <div className="aa-key-expiry">Дійсний до {expiryLabel}</div>}

              <div className="aa-key-active-actions">
                <button
                  className="aa-key-btn aa-key-btn--soft"
                  disabled={busy}
                  onClick={() => void handleManualSync()}
                  type="button"
                >
                  <IonIcon aria-hidden="true" icon={refreshOutline} />
                  <span>Синхронізувати</span>
                </button>
                <button
                  className="aa-key-btn aa-key-btn--ghost"
                  data-testid="disconnect-key-btn"
                  onClick={disconnectAccessKey}
                  type="button"
                >
                  <IonIcon aria-hidden="true" icon={logOutOutline} />
                  <span>Вийти</span>
                </button>
              </div>
            </div>

            <div className="aa-key-events-block">
              <div className="aa-key-events-head">
                <IonIcon aria-hidden="true" icon={notificationsOutline} />
                <span>Журнал пуш-подій (Supabase)</span>
              </div>
              {cloudPushEvents.length === 0 ? (
                <div className="aa-key-events-empty">
                  <IonIcon aria-hidden="true" icon={notificationsOffOutline} />
                  <span>Подій ще немає — перевірте гучний або тихий пуш у «Налаштуваннях».</span>
                </div>
              ) : (
                <div className="aa-key-events-list">
                  {cloudPushEvents.map((ev) => (
                    <div className="aa-key-event-row" key={ev.id}>
                      <span
                        className={`aa-key-event-icon ${
                          ev.sound_enabled ? 'aa-key-event-icon--loud' : 'aa-key-event-icon--silent'
                        }`}
                      >
                        <IonIcon aria-hidden="true" icon={ev.sound_enabled ? volumeHighOutline : volumeMuteOutline} />
                      </span>
                      <div className="aa-key-event-meta">
                        <div className="aa-key-event-title">
                          {EVENT_LABEL[ev.event_type] ?? ev.event_type} · {ev.alarm_time}
                          {ev.postponed_to ? ` → ${ev.postponed_to}` : ''}
                        </div>
                        <div className="aa-key-event-sub">
                          {ev.sound_enabled ? 'Зі звуком' : 'Без звуку (тихо)'}
                          {ev.reason ? ` · ${ev.reason}` : ''}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </IonModal>
  );
};

export default AccessKeyModal;
