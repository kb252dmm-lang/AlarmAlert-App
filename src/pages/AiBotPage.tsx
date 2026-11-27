import { IonContent, IonFooter, IonPage, useIonRouter } from '@ionic/react';
import React, { useState } from 'react';

import benderAvatar from '../assets/figma/bender-avatar.svg';
import iconMicBtn from '../assets/figma/icon-mic-btn.svg';
import iconPhotoBtn from '../assets/figma/icon-photo-btn.svg';
import iconPhotoWhite from '../assets/figma/icon-photo-white.svg';
import iconSendBtn from '../assets/figma/icon-send-btn.svg';
import { useAlarmStore } from '../context/useAlarmStore';
import type { ConditionKey, SmartAlarmChip } from '../data/mockAlarmData';
import './AiBotPage.css';

const CONDITION_EMOJI: Record<ConditionKey, string> = {
  alert: '🚨',
  rain: '🌧️',
  frost: '🥶',
};

const AiBotPage: React.FC = () => {
  const router = useIonRouter();
  const { messages, sendBotPrompt, applySmartAlarm } = useAlarmStore();
  const [inputText, setInputText] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);

  const handleSend = () => {
    const result = sendBotPrompt(inputText);
    if (!result.ok) {
      setErrorText(result.error ?? 'Помилка введення');
      return;
    }
    setErrorText(null);
    setInputText('');
  };

  const handleChipClick = (chip: SmartAlarmChip) => {
    applySmartAlarm(chip);
    router.push('/alarms', 'back');
  };

  return (
    <IonPage data-testid="ai-bot-page">
      <IonContent fullscreen className="aa-bot-content">
        <div className="aa-bot-stream" data-testid="chat-stream">
          {messages.map((msg) =>
            msg.sender === 'user' ? (
              <div className="aa-msg-row aa-msg-row--user" key={msg.id}>
                <div className="aa-bubble-user">
                  {msg.attachment && (
                    <div className="aa-attachment-card">
                      <div className="aa-attachment-icon-box">
                        <img alt="" className="aa-attachment-icon" src={iconPhotoWhite} />
                      </div>
                      <div className="aa-attachment-meta">
                        <div className="aa-attachment-name">{msg.attachment.fileName}</div>
                        <div className="aa-attachment-sub">{msg.attachment.subtitle}</div>
                      </div>
                    </div>
                  )}

                  {msg.voiceBadge && (
                    <div className="aa-voice-badge">
                      <span>🎙</span>
                      <span>{msg.voiceBadge}</span>
                    </div>
                  )}

                  <p className="aa-msg-text aa-msg-text--user">{msg.text}</p>
                  <div className="aa-msg-time aa-msg-time--user">{msg.timestamp}</div>
                </div>
              </div>
            ) : (
              <div className="aa-msg-row aa-msg-row--bot" key={msg.id}>
                <div className="aa-bot-avatar-wrap">
                  <img alt="ШІ-бот" className="aa-bot-avatar" src={benderAvatar} />
                </div>
                <div className="aa-bubble-bot">
                  <div className="aa-bot-header">
                    <span className="aa-bot-dot" />
                    <span className="aa-bot-title">ШІ-ПОМІЧНИК</span>
                  </div>

                  <p className="aa-msg-text aa-msg-text--bot">{msg.text}</p>

                  {msg.smartAlarmChip && (
                    <button
                      className="aa-smart-chip-btn"
                      data-testid={`smart-chip-${msg.smartAlarmChip.time}`}
                      onClick={() => handleChipClick(msg.smartAlarmChip!)}
                      type="button"
                    >
                      <span className="aa-chip-time">{msg.smartAlarmChip.time}</span>
                      <span className="aa-chip-sep">·</span>
                      <span className="aa-chip-days">{msg.smartAlarmChip.days}</span>
                      <span className="aa-chip-sep">·</span>
                      <span className="aa-chip-emojis">
                        {msg.smartAlarmChip.conditions.map((c) => CONDITION_EMOJI[c]).join(' ')}
                      </span>
                    </button>
                  )}

                  <div className="aa-msg-time aa-msg-time--bot">{msg.timestamp}</div>
                </div>
              </div>
            ),
          )}
        </div>
      </IonContent>

      <IonFooter className="aa-bot-footer ion-no-border">
        {errorText && (
          <div className="aa-bot-error" data-testid="bot-error-banner" role="alert">
            <span className="aa-bot-error-dot" />
            <span>{errorText}</span>
          </div>
        )}

        <form
          className="aa-composer-bar"
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
        >
          <input
            aria-label="Повідомлення для ШІ-помічника"
            className="aa-composer-input"
            data-testid="bot-input"
            onChange={(e) => {
              setInputText(e.target.value);
              if (errorText) setErrorText(null);
            }}
            placeholder="Повідомлення..."
            type="text"
            value={inputText}
          />

          <div className="aa-composer-actions">
            <button
              aria-label="Додати фото розкладу (тестовий запит)"
              className="aa-action-btn aa-action-btn--blue"
              onClick={() => {
                setErrorText(null);
                setInputText('Постав будильник на 08:00 при тривозі');
              }}
              type="button"
            >
              <img alt="" className="aa-action-icon" src={iconPhotoBtn} />
            </button>

            <button
              aria-label="Записати голос (тестовий запит)"
              className="aa-action-btn aa-action-btn--red"
              onClick={() => {
                setErrorText(null);
                setInputText('Додай будильник 07:45 якщо дощ');
              }}
              type="button"
            >
              <img alt="" className="aa-action-icon" src={iconMicBtn} />
            </button>

            <button
              aria-label="Надіслати"
              className="aa-action-btn aa-action-btn--red"
              data-testid="bot-send-btn"
              type="submit"
            >
              <img alt="" className="aa-action-icon aa-action-icon--send" src={iconSendBtn} />
            </button>
          </div>
        </form>
      </IonFooter>
    </IonPage>
  );
};

export default AiBotPage;
