# AlarmAlert — Розумний будильник із тривогами, погодою, розкладом і ШІ-голосом

Повнофункціональний full-stack вебзастосунок на базі **Ionic React 9 + TypeScript + Vite** та **zero-dependency Node.js сервера (`server.mjs`)**, створений за макетами Figma [`AlarmAlert UI`](https://www.figma.com/design/KqHKafvEzumNgrBZhHLaJ0/AlarmAlert-UI?node-id=0-1) та розгорнутий у продакшені на **Netlify + Render** із подвійним механізмом анти-сну.

### Живі посилання (Production)
- **Основний сайт (Netlify):** https://alarmalert-smart.netlify.app
- **Бекенд + повне дзеркало застосунку (Render):** https://alarmalert-app.onrender.com
- **Health Check API:** https://alarmalert-app.onrender.com/health
- **Дизайн-макет у Figma:** https://www.figma.com/design/KqHKafvEzumNgrBZhHLaJ0/AlarmAlert-UI?node-id=0-1

---

## 1. Ключові можливості та всі 6 екранів

1. **`Будильник` (`/alarms`) — інтерактивний циферблат та живий двигун спрацювання:**
   - **Подвійний клікабельний / перетягуваний SVG-циферблат:** внутрішнє кільце на 24 години (`00..23`) + зовнішнє кільце на 60 хвилин (`00..59`) + клікабельні опорні позначки (`24/6/12/18`, `60/15/30/45`).
   - **Точний живий час локації:** дата, день тижня, час із секундами та IANA-таймзона (`timezone=auto` через Open-Meteo) для вибраної точки на Google Картах.
   - **7-денна циклічна карусель (`Пн–Нд`):** 5 видимих кнопок зі стрілками `‹` і `›` для вибору будь-якої комбінації днів тижня (`Щодня`, `Пн–Пт`, `Сб–Нд` або індивідуальний набір).
   - **Миттєве створення (`+`):** додає будильник без зайвих модальних вікон, одразу прив’язуючи час, дні, умови (`🚨 При тривозі`, `🌧️ Якщо дощ`, `🥶 Мороз ≤ -5°C`) і точні координати `(lat, lon)` + `Область · Район`.
   - **Розумне автоперенесення на `+5 хв` замість скасування:** перед дзвінком двигун перевіряє живі тривоги по всіх 26 областях України (`/api/alerts` → Ubilling) та живу погоду по координатах будильника (Open-Meteo). Якщо активна обрана умова (тривога в області, дощ або мороз `≤ -5°C`), будильник **не дзвонить**, автоматично переноситься на **`+5 хв`** і показує спокійне повідомлення. Інакше вмикається безперервний сигнал (Web Audio API + вібрація + системне сповіщення + повноекранний `AlarmRingingOverlay` з кнопками «Вимкнути» / «Відкласти на 5 хв»).
2. **`Тривоги` (`/alerts`) — жива карта повітряних тривог:**
   - Повноекранна інтеграція `https://alerts.in.ua/`.
3. **`Розклад` (`/rozklad`, редірект із `/schedule`) — живий розклад ЖДТУ:**
   - Same-origin reverse proxy (`/schedule/*` → `https://rozklad.ztu.edu.ua/schedule/*`) на базі Keep-Alive `https.Agent` із коректним переписуванням `Location` та `Set-Cookie` (`SameSite=Lax`), що повністю усуває cross-origin блокування у Chrome.
4. **`ШІ-бот` (`/ai-bot`) — інтелектуальний чат + голосовий ввід:**
   - Відповідає на будь-які запитання й керує будильниками природною мовою (включно з відносним часом типу «постав будильник через дві хвилини») через **OpenRouter `anthropic/claude-haiku-5.5`** (`/api/openrouter-chat`).
   - **Голосове розпізнавання:** записує голос із мікрофона, на клієнті кодує у чистий **`16 kHz Mono 16-bit PCM .wav`** (`convertBlobToPcmWav`) і розпізнає через **`openai/gpt-4o-mini-transcribe`** (`/api/openrouter-transcribe`), миттєво очищуючи поле вводу після надсилання.
   - Чистий старт без передзаповненої історії, без технічних назв моделей і без кнопки додавання API-ключів у UI.
5. **`Налаштування` (`/settings`) — адаптивна Bento Grid (`3×3` ↔ `2×2`):**
   - 8 інтерактивних плиток: `Локація` (відкриває Google Maps у новій вкладці), `Тривоги`, `Погода`, `Маршрут ORS` (перемикає `Пішки → Авто → Вело` та рахує час виходу до першої пари), `ШІ-бот`, `Мелодія`, `Вібрація`, `Мова · Тема` (`UK` / `EN`).
6. **`Вибір точки на карті` (`/map-picker`) — Google Maps у новій вкладці:**
   - Дорожній та супутниковий шари Google Maps, клік по карті, пошук міста/координат, зворотне геокодування (`BigDataCloud` + `Nominatim` → `Область · Район`) та миттєва міжвкладкова синхронізація через `BroadcastChannel` і `localStorage`.

---

## 2. Архітектура системи

```mermaid
flowchart LR
  User["Браузер / Мобільний SPA<br/>(Ionic React 9 + Vite)"] -->|"HTTPS (SPA + Proxy)"| Netlify["Netlify CDN<br/>alarmalert-smart.netlify.app<br/>(netlify.toml)"]
  Netlify -->|"/api/*, /schedule/*, /health"| Render["Render Web Service<br/>alarmalert-app.onrender.com<br/>(node server.mjs)"]
  User -->|"Open-Meteo Weather & TZ"| OpenMeteo["Open-Meteo API"]
  User -->|"Live Map iframe"| AlertsUI["alerts.in.ua"]
  Render -->|"/api/alerts (кеш 20s)"| Ubilling["Ubilling Aerial Alerts"]
  Render -->|"/api/openroute"| OSRM["ORS / OSRM Routing"]
  Render -->|"/api/openrouter-chat & transcribe"| OpenRouter["OpenRouter API<br/>(Haiku 5.5 + GPT-4o-mini-transcribe)"]
  Render -->|"/schedule/* (Keep-Alive proxy)"| Rozklad["rozklad.ztu.edu.ua"]
  GHA["GitHub Actions Keep-Alive<br/>(cron */10 * * * *)"] -->|"GET /health"| Render
```

---

## 3. Галерея екранів (Figma vs Live)

| Екран | Референс Figma (MCP) | Живий застосунок |
|---|---|---|
| **Будильник (`/alarms`)** | ![Figma Alarms](docs/figma-refs/01-alarms.png) | ![Live Alarms](docs/screenshots/01-alarms-live.png) |
| **ШІ-бот (`/ai-bot`)** | ![Figma AI Bot](docs/figma-refs/02-ai-bot.png) | ![Live AI Bot](docs/screenshots/02-ai-bot-live.png) |
| **Налаштування (`3×3` / `2×2`)** | ![Figma Settings](docs/figma-refs/03-settings.png) | ![Live Settings 3x3](docs/screenshots/03-settings-3x3-live.png) ![Live Settings 2x2](docs/screenshots/03b-settings-2x2-live.png) |
| **Тривоги (`/alerts`) & Розклад (`/rozklad`)** | Продакшн-екрани | ![Alerts Map](docs/screenshots/04-alerts-map-live.png) ![Schedule](docs/screenshots/05-schedule-live.png) |
| **Google Maps Picker (`/map-picker`)** | Окрема вкладка | ![Google Maps Picker](docs/screenshots/06-google-maps-picker-tab.png) |

---

## 4. Серверні API-ендпоінти (`server.mjs`)

| Маршрут | Метод | Опис |
|---|---|---|
| `/health` | `GET` | Статус сервера (`ok`, `service`, `uptimeSec`, `aiConfigured`) |
| `/api/alerts` | `GET` | Кешований (20 с) JSON повітряних тривог по всіх 26 областях України |
| `/api/openroute` | `GET` | Розрахунок часу й маршруту (`from`, `to`, `mode`: `foot-walking` / `driving-car` / `cycling-regular`) |
| `/api/openrouter-chat` | `POST` | Серверний проксі до OpenRouter (`anthropic/claude-haiku-5.5`) без передачі ключа на клієнт |
| `/api/openrouter-transcribe` | `POST` | Серверний проксі STT (`openai/gpt-4o-mini-transcribe`) для `16kHz PCM WAV` |
| `/api/ai-free` | `POST` | Резервний текстовий маршрут при відсутності ключа |
| `/schedule/*` | `ANY` | Same-origin reverse proxy до `rozklad.ztu.edu.ua` зі збереженням сесійних кук |

---

## 5. AI-інфраструктура, Skills та MCP

Проєкт повністю документований для повторюваної роботи з AI-агентами та MCP-інструментами:
- **[`AGENTS.md`](AGENTS.md)** — інженерний контракт, карта файлів, архітектурні інваріанти й чек-лист перевірок.
- **[`DESIGN.md`](DESIGN.md)** — дизайн-система `AlarmAlert UI`, палітра, CSS-токени `src/theme/variables.css`, 31 SVG-асет і матриця станів.
- **[`MCP.md`](MCP.md)** — інструкція підключення та протоколи **Figma MCP** (Remote OAuth + Desktop) і **Chrome DevTools MCP** (`127.0.0.1:9222`).
- **[`.agents/skills/figma-to-ionic-screen/SKILL.md`](.agents/skills/figma-to-ionic-screen/SKILL.md)** — проєктний Skill із довідниками [`figma-mcp-checklist.md`](.agents/skills/figma-to-ionic-screen/references/figma-mcp-checklist.md) та [`architecture-and-apis.md`](.agents/skills/figma-to-ionic-screen/references/architecture-and-apis.md).

---

## 6. Технологічний стек

- **Frontend:** `@ionic/react` `^9.0.0`, `@ionic/react-router` `^9.0.0`, `react` `19.0.0`, `react-router-dom` `^6.30.0`, `ionicons` `^8.1.0`, `@capacitor/core` `8.6.3`
- **Build & Tooling:** `vite` `^8.0.0`, `typescript` `~5.9.0`, `eslint` (`--max-warnings 0`), `prettier`, `vitest`, `@testing-library/react`, `@playwright/test`
- **Backend:** zero-dependency `node server.mjs` (Node.js 22+)
- **Hosting & Anti-Sleep:** Render Web Service (`render.yaml`) + Netlify (`netlify.toml`) + GitHub Actions `Keep Render Awake` (`.github/workflows/keep-alive.yml` + `scripts/keep-alive.mjs`)

---

## 7. Локальний запуск, змінні середовища та перевірка

### Змінні середовища
Скопіюйте `.env.example` у `.env` (файл `.env` ігнорується Git і **ніколи не комітиться**):

```env
VITE_SUPABASE_URL=
VITE_SUPABASE_PUBLISHABLE_KEY=
VITE_ONESIGNAL_APP_ID=
VITE_API_BASE_URL=
OPENROUTER_API_KEY=
ORS_API_KEY=
```

### Команди розробки, тестування та нативної Android-збірки (ЛР №5)
```bash
# Встановлення залежностей
npm install

# Локальний dev-сервер (Vite + вбудовані API/розклад проксі)
npm run dev

# Production-збірка (TypeScript + Vite -> dist/)
npm run build

# Синхронізація вебчастини й плагінів Capacitor (Geolocation, Share, OneSignal) в Android
npx cap sync android

# Збірка нативного APK без Android Studio (помістіть google-services.json у android/app/)
cd android && ./gradlew assembleDebug

# Запуск production-сервера локально (http://localhost:10000)
npm start

# Лінтинг (ESLint 0 warnings + typecheck e2e + Prettier)
npm run lint

# Модульні тести (Vitest — 7 тестів)
npm run test:unit

# Одноразовий keep-alive пінг
npm run keep-alive
```

### Лабораторна робота №5 (Supabase Auth + PostgreSQL + Capacitor + OneSignal)
- **Авторизація:** Supabase Auth (`@supabase/supabase-js`) — реєстрація (`signUp`), вхід (`signInWithPassword`), вхід через Google (`signInWithOAuth`), вихід (`signOut`) із повним очищенням памʼяті.
- **Схема БД і RLS (`supabase/migrations/202612260001_lab5_auth_tables_and_rls.sql`):**
  - `public.alert_regions` (спільний довідник регіонів),
  - `public.alarms`, `public.user_settings`, `public.chat_messages` (приватні таблиці з `auth.uid() = user_id`).
- **Нативні плагіни Capacitor:** `@capacitor/geolocation` (реальний GPS на карті + визначення області/району й маршруту до ЖДТУ) та `@capacitor/share` (системне поширення будильника з даних Supabase).
- **Мобільні Push-сповіщення:** `@onesignal/capacitor-plugin` + Firebase Cloud Messaging (`android/app/google-services.json`, файл у `.gitignore`).

> **Примітка для Windows PowerShell:** за обмеженої політики виконання скриптів запускайте команди через `npm.cmd` (наприклад, `npm.cmd run lint`, `npm.cmd run test:unit`, `npm.cmd run build`).

---

## 8. Деплой та анти-сон (Render + Netlify)

1. **Render (`render.yaml`):**
   - Build Command: `npm install --include=dev && npm run build`
   - Start Command: `node server.mjs`
   - Health Check Path: `/health`
   - Environment Variables: `OPENROUTER_API_KEY` (задається тільки в панелі Render)
2. **Подвійний Keep-Alive для Render Free Tier:**
   - Внутрішній самопінг у `server.mjs` на `${RENDER_EXTERNAL_URL}/health` кожні 10 хв.
   - GitHub Actions workflow [`.github/workflows/keep-alive.yml`](.github/workflows/keep-alive.yml) (`cron: '*/10 * * * *'`) зі змінною репозиторію `RENDER_HEALTH_URL = https://alarmalert-app.onrender.com/health`.
3. **Netlify (`netlify.toml`):**
   - Автоматичний білд `npm run build` → `dist/` із проксі-редиректами `/api/*`, `/schedule/*`, `/health` на `https://alarmalert-app.onrender.com` та SPA fallback на `/index.html`.
