import { IonContent, IonFooter, IonPage, useIonRouter } from '@ionic/react';
import React, { useRef, useState } from 'react';

import benderAvatar from '../assets/figma/bender-avatar.svg';
import iconMicBtn from '../assets/figma/icon-mic-btn.svg';
import iconPhotoBtn from '../assets/figma/icon-photo-btn.svg';
import iconPhotoWhite from '../assets/figma/icon-photo-white.svg';
import iconSendBtn from '../assets/figma/icon-send-btn.svg';
import { useAlarmStore } from '../context/useAlarmStore';
import type { ConditionKey, SmartAlarmChip } from '../data/mockAlarmData';
import { getTranslations } from '../i18n/translations';
import {
  CHEAP_VOICE_MODEL,
  getBrowserSpeechRecognitionCtor,
  transcribeAudioWithGpt,
  type SpeechRecognitionInstance,
} from '../services/voiceApi';
import './AiBotPage.css';

const CONDITION_EMOJI: Record<ConditionKey, string> = {
  alert: '🚨',
  rain: '🌧️',
  frost: '🥶',
};

const AiBotPage: React.FC = () => {
  const router = useIonRouter();
  const { messages, settings, isBotLoading, sendBotPrompt, applySmartAlarm } = useAlarmStore();
  const t = getTranslations(settings.language);

  const [inputText, setInputText] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const speechRecRef = useRef<SpeechRecognitionInstance | null>(null);

  const handleSend = async (overrideText?: string) => {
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
        <div className="aa-bot-topbar">
          <span className="aa-bot-mode-badge">● Claude Haiku 5.5 · 🎙 {CHEAP_VOICE_MODEL}</span>
        </div>

        <div className="aa-bot-stream" data-testid="chat-stream">
          {messages.length === 0 && !isBotLoading && (
            <div className="aa-bot-empty" data-testid="chat-empty-state">
              <div className="aa-bot-avatar-wrap">
                <img alt="ШІ-бот" className="aa-bot-avatar" src={benderAvatar} />
              </div>
              <p className="aa-bot-empty-title">ШІ-помічник готовий до спілкування</p>
              <p className="aa-bot-empty-sub">
                Запитай будь-що текстом або голосом, або скажи «постав будильник через 2 хвилини».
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
                    <span className="aa-bot-title">{msg.providerBadge ?? 'ШІ-ПОМІЧНИК'}</span>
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

          {isBotLoading && <div className="aa-bot-thinking">{t.bot.thinking}</div>}
          {isRecording && (
            <div className="aa-bot-thinking">🎙 Слухаю голос... Натисніть мікрофон ще раз, щоб надіслати.</div>
          )}
          {isTranscribing && <div className="aa-bot-thinking">⏳ Розпізнавання голосу ({CHEAP_VOICE_MODEL})...</div>}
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
            onChange={(e) => {
              setInputText(e.target.value);
              if (errorText) setErrorText(null);
            }}
            placeholder={isRecording ? 'Говоріть у мікрофон...' : t.bot.placeholder}
            type="text"
            value={inputText}
          />

          <div className="aa-composer-actions">
            <button
              aria-label="Запит під маршрут"
              className="aa-action-btn aa-action-btn--blue"
              onClick={() => {
                setErrorText(null);
                setInputText('Коли мені виходити на першу пару з урахуванням маршруту?');
              }}
              type="button"
            >
              <img alt="" className="aa-action-icon" src={iconPhotoBtn} />
            </button>

            <button
              aria-label="Голосовий ввід"
              aria-pressed={isRecording}
              className={`aa-action-btn aa-action-btn--red ${isRecording ? 'aa-action-btn--recording' : ''}`}
              data-testid="bot-voice-btn"
              disabled={isTranscribing}
              onClick={() => void handleToggleVoiceInput()}
              title={`Голос (${CHEAP_VOICE_MODEL})`}
              type="button"
            >
              <img alt="" className="aa-action-icon" src={iconMicBtn} />
            </button>

            <button
              aria-label="Надіслати"
              className="aa-action-btn aa-action-btn--red"
              data-testid="bot-send-btn"
              disabled={isBotLoading}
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
