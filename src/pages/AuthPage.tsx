import { IonContent, IonIcon, IonPage } from '@ionic/react';
import {
  alarmOutline,
  checkmarkCircleOutline,
  eyeOffOutline,
  eyeOutline,
  lockClosedOutline,
  logoGoogle,
  mailOutline,
  shieldCheckmarkOutline,
  warningOutline,
} from 'ionicons/icons';
import React, { useState } from 'react';

import { useAlarmStore } from '../context/useAlarmStore';
import './AuthPage.css';

const AuthPage: React.FC = () => {
  const { signInWithEmail, signUpWithEmail, signInWithGoogle } = useAlarmStore();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [infoText, setInfoText] = useState<string | null>(null);

  const validate = (): string | null => {
    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return 'Введіть коректну адресу електронної пошти.';
    }
    if (password.length < 6) {
      return 'Пароль має містити щонайменше 6 символів.';
    }
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText(null);
    setInfoText(null);

    const validationError = validate();
    if (validationError) {
      setErrorText(validationError);
      return;
    }

    setBusy(true);
    try {
      if (mode === 'login') {
        const res = await signInWithEmail(email.trim(), password);
        if (!res.ok) {
          setErrorText(res.error ?? 'Не вдалося увійти.');
        }
      } else {
        const res = await signUpWithEmail(email.trim(), password);
        if (!res.ok) {
          setErrorText(res.error ?? 'Не вдалося зареєструватися.');
        } else if (res.needsEmailConfirmation) {
          setInfoText('Акаунт створено! Перевірте електронну пошту та підтвердіть лист, після чого увійдіть.');
          setMode('login');
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleLogin = async () => {
    setErrorText(null);
    setInfoText(null);
    setBusy(true);
    try {
      const res = await signInWithGoogle();
      if (!res.ok) {
        setErrorText(res.error ?? 'Не вдалося виконати вхід через Google.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <IonPage data-testid="auth-page">
      <IonContent fullscreen className="aa-auth-content">
        <div className="aa-auth-shell">
          <div className="aa-auth-brand">
            <div className="aa-auth-logo">
              <IonIcon aria-hidden="true" icon={alarmOutline} />
            </div>
            <h1 className="aa-auth-title">AlarmAlert</h1>
            <p className="aa-auth-sub">Розумний будильник із хмарною синхронізацією Supabase</p>
          </div>

          <div className="aa-auth-card">
            <div className="aa-auth-tabs" role="tablist">
              <button
                aria-selected={mode === 'login'}
                className={`aa-auth-tab ${mode === 'login' ? 'aa-auth-tab--active' : ''}`}
                data-testid="auth-tab-login"
                onClick={() => {
                  setMode('login');
                  setErrorText(null);
                }}
                role="tab"
                type="button"
              >
                Вхід
              </button>
              <button
                aria-selected={mode === 'register'}
                className={`aa-auth-tab ${mode === 'register' ? 'aa-auth-tab--active' : ''}`}
                data-testid="auth-tab-register"
                onClick={() => {
                  setMode('register');
                  setErrorText(null);
                }}
                role="tab"
                type="button"
              >
                Реєстрація
              </button>
            </div>

            {errorText && (
              <div className="aa-auth-banner aa-auth-banner--err" data-testid="auth-error-banner" role="alert">
                <IonIcon aria-hidden="true" icon={warningOutline} />
                <span>{errorText}</span>
              </div>
            )}

            {infoText && (
              <div className="aa-auth-banner aa-auth-banner--ok" data-testid="auth-info-banner" role="status">
                <IonIcon aria-hidden="true" icon={checkmarkCircleOutline} />
                <span>{infoText}</span>
              </div>
            )}

            <form className="aa-auth-form" noValidate onSubmit={(e) => void handleSubmit(e)}>
              <label className="aa-auth-field">
                <span className="aa-auth-label">Електронна пошта</span>
                <div className="aa-auth-input-wrap">
                  <IonIcon aria-hidden="true" className="aa-auth-input-icon" icon={mailOutline} />
                  <input
                    autoComplete="email"
                    className="aa-auth-input"
                    data-testid="auth-email-input"
                    disabled={busy}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="student@example.com"
                    type="email"
                    value={email}
                  />
                </div>
              </label>

              <label className="aa-auth-field">
                <span className="aa-auth-label">Пароль</span>
                <div className="aa-auth-input-wrap">
                  <IonIcon aria-hidden="true" className="aa-auth-input-icon" icon={lockClosedOutline} />
                  <input
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    className="aa-auth-input"
                    data-testid="auth-password-input"
                    disabled={busy}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Мінімум 6 символів"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                  />
                  <button
                    aria-label={showPassword ? 'Сховати пароль' : 'Показати пароль'}
                    className="aa-auth-eye-btn"
                    onClick={() => setShowPassword((prev) => !prev)}
                    type="button"
                  >
                    <IonIcon aria-hidden="true" icon={showPassword ? eyeOffOutline : eyeOutline} />
                  </button>
                </div>
              </label>

              <button
                className="aa-auth-btn aa-auth-btn--primary"
                data-testid="auth-submit-btn"
                disabled={busy}
                type="submit"
              >
                {busy ? 'Зачекайте...' : mode === 'login' ? 'Увійти' : 'Створити акаунт'}
              </button>
            </form>

            <div className="aa-auth-divider">
              <span>або</span>
            </div>

            <button
              className="aa-auth-btn aa-auth-btn--google"
              data-testid="auth-google-btn"
              disabled={busy}
              onClick={() => void handleGoogleLogin()}
              type="button"
            >
              <IonIcon aria-hidden="true" icon={logoGoogle} />
              <span>Увійти через Google</span>
            </button>
          </div>

          <div className="aa-auth-foot">
            <IonIcon aria-hidden="true" icon={shieldCheckmarkOutline} />
            <span>Дані захищені Supabase Auth та Row-Level Security (RLS)</span>
          </div>
        </div>
      </IonContent>
    </IonPage>
  );
};

export default AuthPage;
