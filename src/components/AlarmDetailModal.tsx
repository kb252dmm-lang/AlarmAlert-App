import { IonIcon, IonModal } from '@ionic/react';
import {
  checkmarkOutline,
  closeOutline,
  copyOutline,
  rainy,
  refreshOutline,
  shareSocialOutline,
  snow,
  trashOutline,
  warning,
} from 'ionicons/icons';
import React, { useState } from 'react';

import type { AlarmItem, ConditionKey } from '../data/mockAlarmData';
import { shareAlarmText } from '../services/nativeDevice';
import { fetchAlarmById } from '../services/supabaseData';
import './AlarmDetailModal.css';

interface AlarmDetailModalProps {
  alarm: AlarmItem | null;
  onClose: () => void;
  onSave: (
    alarmId: string,
    patch: Partial<Pick<AlarmItem, 'time' | 'label' | 'days' | 'conditions' | 'enabled'>>,
  ) => Promise<{ ok: boolean; error?: string }>;
  onDelete: (alarmId: string) => Promise<void>;
  onSyncedFromDb: (fresh: AlarmItem) => void;
}

const COND_LABELS: Record<ConditionKey, string> = {
  alert: 'При тривозі',
  rain: 'Якщо дощ',
  frost: 'Мороз ≤ -5°C',
};

const AlarmDetailModal: React.FC<AlarmDetailModalProps> = ({ alarm, onClose, onSave, onDelete, onSyncedFromDb }) => {
  const [time, setTime] = useState(alarm?.time ?? '07:00');
  const [label, setLabel] = useState(alarm?.label ?? alarm?.locationLabel ?? '');
  const [days, setDays] = useState(alarm?.days ?? 'Пн–Пт');
  const [conditions, setConditions] = useState<ConditionKey[]>(alarm ? [...alarm.conditions] : ['alert']);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const toggleCond = (key: ConditionKey) => {
    setConditions((prev) => (prev.includes(key) ? prev.filter((c) => c !== key) : [...prev, key]));
  };

  const handleRefreshById = async () => {
    if (!alarm) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const fresh = await fetchAlarmById(alarm.id);
      if (!fresh) {
        setStatusMsg({ kind: 'err', text: 'Запис не знайдено в Supabase (можливо, його видалено).' });
      } else {
        setTime(fresh.time);
        setLabel(fresh.label ?? fresh.locationLabel ?? '');
        setDays(fresh.days);
        setConditions([...fresh.conditions]);
        onSyncedFromDb(fresh);
        setStatusMsg({ kind: 'ok', text: 'Дані оновлено напряму з Supabase за ID.' });
      }
    } catch (err) {
      setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Помилка запиту до Supabase.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!alarm) return;
    setBusy(true);
    setStatusMsg(null);
    const res = await onSave(alarm.id, {
      time,
      label: label.trim() || alarm.locationLabel || 'Будильник',
      days: days.trim() || 'Щодня',
      conditions,
    });
    setBusy(false);
    if (!res.ok) {
      setStatusMsg({ kind: 'err', text: res.error ?? 'Помилка збереження в Supabase.' });
      return;
    }
    setStatusMsg({ kind: 'ok', text: 'Зміни збережено у PostgreSQL Supabase.' });
  };

  const handleShare = async () => {
    if (!alarm) return;
    const condText = conditions.length > 0 ? conditions.map((c) => COND_LABELS[c]).join(', ') : 'без умов';
    const res = await shareAlarmText({
      title: `AlarmAlert · Будильник на ${time}`,
      text: `Будильник ${time} (${days})\nМітка: ${label || alarm.locationLabel || 'AlarmAlert'}\nЛокація: ${alarm.locationLabel ?? alarm.oblastNameUa ?? ''}\nУмови перенесення (+5 хв): ${condText}`,
    });
    if (res.ok) {
      setStatusMsg({
        kind: 'ok',
        text:
          res.source === 'clipboard'
            ? 'Деталі будильника скопійовано в буфер обміну.'
            : 'Поширено через системне меню.',
      });
    } else {
      setStatusMsg({ kind: 'err', text: res.error ?? 'Поширення скасовано.' });
    }
  };

  const handleCopyId = async () => {
    if (!alarm) return;
    try {
      await navigator.clipboard.writeText(alarm.id);
      setStatusMsg({ kind: 'ok', text: 'UUID запису скопійовано (зручно для тесту RLS).' });
    } catch {
      setStatusMsg({ kind: 'err', text: 'Скопіюйте UUID вручну.' });
    }
  };

  return (
    <IonModal
      breakpoints={[0, 0.85, 0.96]}
      className="aa-detail-modal"
      initialBreakpoint={0.85}
      isOpen={Boolean(alarm)}
      onDidDismiss={onClose}
    >
      {alarm && (
        <div className="aa-detail-sheet" data-testid="alarm-detail-modal">
          <div className="aa-detail-header">
            <div>
              <h2 className="aa-detail-title">Деталі будильника</h2>
              <p className="aa-detail-sub">{alarm.locationLabel ?? alarm.oblastNameUa}</p>
            </div>
            <button aria-label="Закрити" className="aa-detail-close" onClick={onClose} type="button">
              <IonIcon aria-hidden="true" icon={closeOutline} />
            </button>
          </div>

          {statusMsg && (
            <div className={`aa-detail-status aa-detail-status--${statusMsg.kind}`} role="status">
              {statusMsg.text}
            </div>
          )}

          <form className="aa-detail-form" onSubmit={(e) => void handleSave(e)}>
            <div className="aa-detail-row">
              <label className="aa-detail-field">
                <span>Час</span>
                <input
                  className="aa-detail-input"
                  data-testid="detail-time-input"
                  onChange={(e) => setTime(e.target.value)}
                  required
                  type="time"
                  value={time}
                />
              </label>
              <label className="aa-detail-field">
                <span>Дні</span>
                <input
                  className="aa-detail-input"
                  data-testid="detail-days-input"
                  onChange={(e) => setDays(e.target.value)}
                  type="text"
                  value={days}
                />
              </label>
            </div>

            <label className="aa-detail-field">
              <span>Назва / мітка (Supabase)</span>
              <input
                className="aa-detail-input"
                data-testid="detail-label-input"
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Напр. Ранковий підйом / Поїздка"
                type="text"
                value={label}
              />
            </label>

            <div className="aa-detail-conds">
              <button
                className={`aa-detail-chip ${conditions.includes('alert') ? 'aa-detail-chip--active' : ''}`}
                onClick={() => toggleCond('alert')}
                type="button"
              >
                <IonIcon aria-hidden="true" icon={warning} />
                <span>Тривога</span>
              </button>
              <button
                className={`aa-detail-chip ${conditions.includes('rain') ? 'aa-detail-chip--active' : ''}`}
                onClick={() => toggleCond('rain')}
                type="button"
              >
                <IonIcon aria-hidden="true" icon={rainy} />
                <span>Дощ</span>
              </button>
              <button
                className={`aa-detail-chip ${conditions.includes('frost') ? 'aa-detail-chip--active' : ''}`}
                onClick={() => toggleCond('frost')}
                type="button"
              >
                <IonIcon aria-hidden="true" icon={snow} />
                <span>Мороз</span>
              </button>
            </div>

            <div className="aa-detail-id-box">
              <span className="aa-detail-id-label">ID в Supabase:</span>
              <code className="aa-detail-id-val">{alarm.id}</code>
              <button
                aria-label="Копіювати ID"
                className="aa-detail-id-copy"
                onClick={() => void handleCopyId()}
                type="button"
              >
                <IonIcon aria-hidden="true" icon={copyOutline} />
              </button>
            </div>

            <div className="aa-detail-actions">
              <button className="aa-detail-btn aa-detail-btn--primary" disabled={busy} type="submit">
                <IonIcon aria-hidden="true" icon={checkmarkOutline} />
                <span>Зберегти</span>
              </button>
              <button
                className="aa-detail-btn aa-detail-btn--soft"
                data-testid="detail-share-btn"
                disabled={busy}
                onClick={() => void handleShare()}
                type="button"
              >
                <IonIcon aria-hidden="true" icon={shareSocialOutline} />
                <span>Поділитися</span>
              </button>
            </div>

            <div className="aa-detail-actions">
              <button
                className="aa-detail-btn aa-detail-btn--ghost"
                data-testid="detail-refresh-btn"
                disabled={busy}
                onClick={() => void handleRefreshById()}
                type="button"
              >
                <IonIcon aria-hidden="true" icon={refreshOutline} />
                <span>Оновити з БД</span>
              </button>
              <button
                className="aa-detail-btn aa-detail-btn--danger"
                disabled={busy}
                onClick={() => {
                  void onDelete(alarm.id);
                  onClose();
                }}
                type="button"
              >
                <IonIcon aria-hidden="true" icon={trashOutline} />
                <span>Видалити</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </IonModal>
  );
};

export default AlarmDetailModal;
