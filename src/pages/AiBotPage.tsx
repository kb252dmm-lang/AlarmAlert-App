import { IonContent, IonFooter, IonIcon, IonPage, useIonRouter } from '@ionic/react';
import {
  imageOutline,
  keyOutline,
  lockClosedOutline,
  micOutline,
  rainyOutline,
  send,
  snowOutline,
  sparkles,
  stopOutline,
  timeOutline,
  warningOutline,
} from 'ionicons/icons';
import React, { useRef, useState } from 'react';

import { useAlarmStore } from '../context/useAlarmStore';
import type { ConditionKey, SmartAlarmChip } from '../data/mockAlarmData';
import { getTranslations } from '../i18n/translations';
import {
  getBrowserSpeechRecognitionCtor,
  transcribeAudioWithGpt,
  type SpeechRecognitionInstance,
} from '../services/voiceApi';
import './AiBotPage.css';

const CONDITION_ICON: Record<ConditionKey, string> = {
  alert: warningOutline,
  rain: rainyOutline,
  frost: snowOutline,
};

const AiBotPage: React.FC = () => {
  const router = useIonRouter();
  const {
    messages,
    settings,
    isBotLoading,
    isAccessKeyActive,
    accessKeyHash,
    setAuthModalOpen,
    sendBotPrompt,
    applySmartAlarm,
  } = useAlarmStore();
  const t = getTranslations(settings.language);

  const [inputText, setInputText] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const speechRecRef = useRef<SpeechRecognitionInstance | null>(null);

  const handleSend = async (overrideText?: string) => {
    if (!isAccessKeyActive) {
      setAuthModalOpen(true);
      return;
    }
    const textToSend = overrideText ?? inputText;
    setInputText('');
    const result = await sendBotPrompt(textToSend);
    if (!result.ok) {
      setErrorText(result.error ?? 'Помилка введення');
      return;
    }
    setErrorText(null);
  };

  const handleChipClick = (chip: SmartAlarmChip) => {
    applySmartAlarm(chip);
    router.push('/alarms', 'back');
  };

  const stopAllRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    if (speechRecRef.current) {
      speechRecRef.current.stop();
    }
    setIsRecording(false);
  };

  const startWebSpeechFallback = () => {
    const SpeechRec = getBrowserSpeechRecognitionCtor();
    if (!SpeechRec) {
      setErrorText('Голосовий ввід недоступний у цьому браузері.');
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = settings.language === 'en' ? 'en-US' : 'uk-UA';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      speechRecRef.current = rec;

      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript?.trim() ?? '';
        if (transcript) {
          setInputText('');
          void handleSend(transcript);
        }
      };
      rec.onerror = (ev) => {
        if (ev.error !== 'aborted') {
          setErrorText(`Голосовий ввід: ${ev.error ?? 'перевірте дозвіл мікрофона'}`);
        }
        setIsRecording(false);
      };
      rec.onend = () => {
        setIsRecording(false);
        speechRecRef.current = null;
      };
      rec.start();
      setIsRecording(true);
    } catch {
      setErrorText('Не вдалося запустити мікрофон.');
      setIsRecording(false);
    }
  };

  const handleToggleVoiceInput = async () => {
    if (!isAccessKeyActive) {
      setAuthModalOpen(true);
      return;
    }
    setErrorText(null);

    if (isRecording) {
      stopAllRecording();
      return;
    }

    // Записуємо чистий аудіопотік і відправляємо на сервер (/api/openrouter-transcribe -> gpt-4o-mini-transcribe)
    if (
      typeof navigator !== 'undefined' &&
      navigator.mediaDevices?.getUserMedia &&
      typeof MediaRecorder !== 'undefined'
    ) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const recorder = new MediaRecorder(stream);
        chunksRef.current = [];
        mediaRecorderRef.current = recorder;

        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunksRef.current.push(ev.data);
        };

        recorder.onstop = () => {
          stream.getTracks().forEach((tr) => tr.stop());
          const audioBlob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
          setIsRecording(false);
          setIsTranscribing(true);

          void transcribeAudioWithGpt({
            audioBlob,
            language: settings.language === 'en' ? 'en' : 'uk',
            accessKeyHash: accessKeyHash ?? undefined,
          })
            .then((res) => {
              setInputText('');
              void handleSend(res.text);
            })
            .catch((err) => {
              setErrorText(err instanceof Error ? err.message : 'Помилка розпізнавання голосу');
            })
            .finally(() => {
              setIsTranscribing(false);
            });
        };

        recorder.start(200);
        setIsRecording(true);
        return;
      } catch {
        startWebSpeechFallback();
        return;
      }
    }

    startWebSpeechFallback();
  };

  return (
    <IonPage data-testid="ai-bot-page">
      <IonContent fullscreen className="aa-bot-content">
        <div className="aa-bot-stream" data-testid="chat-stream">
          {!isAccessKeyActive ? (
            <div className="aa-bot-empty aa-bot-locked" data-testid="ai-bot-locked">
              <div className="aa-bot-avatar-wrap aa-bot-avatar-wrap--lg aa-bot-avatar-wrap--locked">
                <IonIcon
                  aria-hidden="true"
                  className="aa-bot-avatar-icon aa-bot-avatar-icon--lg"
                  icon={lockClosedOutline}
                />
              </div>
              <p className="aa-bot-empty-title">Доступ до ШІ-бота закрито</p>
              <p className="aa-bot-empty-sub">
                Активуйте дійсний ключ доступу, щоб спілкуватися з ШІ-помічником і користуватися голосовим вводом.
              </p>
              <button
                className="aa-bot-unlock-btn"
                data-testid="open-key-modal-from-bot"
                onClick={() => setAuthModalOpen(true)}
                type="button"
              >
                <IonIcon aria-hidden="true" icon={keyOutline} />
                <span>Ввести ключ доступу</span>
              </button>
            </div>
          ) : (
            <>
              {messages.length === 0 && !isBotLoading && (
                <div className="aa-bot-empty" data-testid="chat-empty-state">
                  <div className="aa-bot-avatar-wrap aa-bot-avatar-wrap--lg">
                    <IonIcon aria-hidden="true" className="aa-bot-avatar-icon aa-bot-avatar-icon--lg" icon={sparkles} />
                  </div>
                  <p className="aa-bot-empty-title">ШІ-помічник готовий до спілкування</p>
                  <p className="aa-bot-empty-sub">
                    Запитай про будильники, тривоги чи маршрут текстом або голосом, або скажи «постав будильник через 2
                    хвилини».
                  </p>
                </div>
              )}

              {messages.map((msg) =>
                msg.sender === 'user' ? (
                  <div className="aa-msg-row aa-msg-row--user" key={msg.id}>
                    <div className="aa-bubble-user">
                      {msg.attachment && (
                        <div className="aa-attachment-card">
                          <div className="aa-attachment-icon-box">
                            <IonIcon aria-hidden="true" className="aa-attachment-icon" icon={imageOutline} />
                          </div>
                          <div className="aa-attachment-meta">
                            <div className="aa-attachment-name">{msg.attachment.fileName}</div>
                            <div className="aa-attachment-sub">{msg.attachment.subtitle}</div>
                          </div>
                        </div>
                      )}

                      {msg.voiceBadge && (
                        <div className="aa-voice-badge">
                          <IonIcon aria-hidden="true" className="aa-inline-icon" icon={micOutline} />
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
                      <IonIcon aria-hidden="true" className="aa-bot-avatar-icon" icon={sparkles} />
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
                          <span className="aa-chip-icons">
                            {msg.smartAlarmChip.conditions.map((c) => (
                              <IonIcon
                                aria-hidden="true"
                                className={`aa-chip-cond-icon aa-chip-cond-icon--${c}`}
                                icon={CONDITION_ICON[c]}
                                key={c}
                              />
                            ))}
                          </span>
                        </button>
                      )}

                      <div className="aa-msg-time aa-msg-time--bot">{msg.timestamp}</div>
                    </div>
                  </div>
                ),
              )}

              {isBotLoading && <div className="aa-bot-thinking">{t.bot.thinking}</div>}
              {isRecording && (
                <div className="aa-bot-thinking aa-bot-thinking--icon">
                  <IonIcon aria-hidden="true" className="aa-inline-icon" icon={micOutline} />
                  <span>Слухаю голос... Натисніть мікрофон ще раз, щоб надіслати.</span>
                </div>
              )}
              {isTranscribing && (
                <div className="aa-bot-thinking aa-bot-thinking--icon">
                  <IonIcon aria-hidden="true" className="aa-inline-icon" icon={timeOutline} />
                  <span>Розпізнавання голосу...</span>
                </div>
              )}
            </>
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
            void handleSend();
          }}
        >
          <input
            aria-label="Повідомлення для ШІ-помічника"
            className="aa-composer-input"
            data-testid="bot-input"
            disabled={!isAccessKeyActive}
            onChange={(e) => {
              setInputText(e.target.value);
              if (errorText) setErrorText(null);
            }}
            placeholder={
              !isAccessKeyActive
                ? 'Активуйте ключ доступу для ШІ-бота...'
                : isRecording
                  ? 'Говоріть у мікрофон...'
                  : t.bot.placeholder
            }
            type="text"
            value={inputText}
          />

          <div className="aa-composer-actions">
            <button
              aria-label="Голосовий ввід"
              aria-pressed={isRecording}
              className={`aa-action-btn aa-action-btn--red ${isRecording ? 'aa-action-btn--recording' : ''}`}
              data-testid="bot-voice-btn"
              disabled={!isAccessKeyActive || isTranscribing}
              onClick={() => void handleToggleVoiceInput()}
              title="Голосовий ввід"
              type="button"
            >
              <IonIcon aria-hidden="true" className="aa-action-icon" icon={isRecording ? stopOutline : micOutline} />
            </button>

            <button
              aria-label="Надіслати"
              className="aa-action-btn aa-action-btn--blue"
              data-testid="bot-send-btn"
              disabled={!isAccessKeyActive || isBotLoading}
              type="submit"
            >
              <IonIcon aria-hidden="true" className="aa-action-icon" icon={send} />
            </button>
          </div>
        </form>
      </IonFooter>
    </IonPage>
  );
};

export default AiBotPage;
