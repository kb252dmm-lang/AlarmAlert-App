# AGENTS.md — Інженерний контракт для AI-агентів у `AlarmAlert-App`

Цей документ задає обов’язковий порядок роботи, архітектурні інваріанти, правила взаємодії з **Figma MCP** та **Chrome DevTools MCP**, вимоги безпеки й пайплайн перевірки для будь-якого AI-агента, який працює з full-stack репозиторієм **`AlarmAlert-App`**.

---

## 1. Обов’язковий порядок читання перед будь-якими змінами

1. **[`README.md`](README.md)** — живі URL (Netlify / Render), архітектура системи, опис усіх 6 екранів, API-ендпоінти та команди.
2. **[`DESIGN.md`](DESIGN.md)** — дизайн-система `AlarmAlert UI`, CSS-токени `src/theme/variables.css`, каталог фреймів Figma та продакшн-розширень.
3. **[`MCP.md`](MCP.md)** — підключення й протоколи **Figma MCP** (`read-only`) та **Chrome DevTools MCP** (`127.0.0.1:9222`).
4. **[`.agents/skills/figma-to-ionic-screen/SKILL.md`](.agents/skills/figma-to-ionic-screen/SKILL.md)** (+ `references/figma-mcp-checklist.md` та `references/architecture-and-apis.md`) — робочий Skill переносу UI з Figma в Ionic React і контракти сервісів.
5. **[`package.json`](package.json)** та **[`server.mjs`](server.mjs)** — точні залежності, скрипти та серверна маршрутизація.

---

## 2. Повна карта репозиторію

```text
AlarmAlert-App/
├── .agents/skills/figma-to-ionic-screen/
│   ├── SKILL.md                             # Основний Skill (Figma MCP + DevTools MCP + Ionic)
│   └── references/
│       ├── figma-mcp-checklist.md           # Мапа nodeId, 31 SVG-асет, матриця UI-станів
│       └── architecture-and-apis.md         # Контракти server.mjs, 8 сервісів і деплою
├── .github/workflows/
│   └── keep-alive.yml                       # Cron кожні 10 хв -> пінг RENDER_HEALTH_URL
├── docs/
│   ├── first-screens.md                     # Базова постановка першого сценарію
│   ├── LAB4_SUMMARY.md                      # Історія етапу ЛР №4
│   ├── figma-refs/                          # Референсні рендери фреймів Figma (01–03)
│   └── screenshots/                         # Живі скріншоти всіх екранів (01–06)
├── e2e/
│   └── app.spec.ts                          # Playwright e2e-тести
├── scripts/
│   └── keep-alive.mjs                       # Утиліта пінгу /health для анти-сну Render
├── src/
│   ├── assets/figma/                        # 31 локальний SVG-асет із Figma
│   ├── components/
│   │   └── AlarmRingingOverlay.tsx / .css   # Повноекранний дзвінок + тихий банер +5 хв
│   ├── context/
│   │   ├── AlarmStoreContext.tsx            # Єдиний стор, 1s-двигун будильника, BroadcastChannel
│   │   └── useAlarmStore.ts                 # Типізований React Context hook
│   ├── data/
│   │   ├── mockAlarmData.ts                 # Типи, 7 днів тижня (Пн–Нд), стартові будильники
│   │   └── ukraineOblasts.ts                # Довідник 26 областей України + координати
│   ├── i18n/
│   │   └── translations.ts                  # Локалізація UK / EN
│   ├── pages/
│   │   ├── AlarmsPage.tsx / .css            # /alarms — 24h/60m циферблат, 7-денна карусель, живий час
│   │   ├── AlertsMapPage.tsx / .css         # /alerts — повноекранна жива карта alerts.in.ua
│   │   ├── SchedulePage.tsx / .css          # /rozklad — same-origin проксі rozklad.ztu.edu.ua
│   │   ├── AiBotPage.tsx / .css             # /ai-bot — Claude Haiku 5.5 + голос PCM WAV
│   │   ├── SettingsPage.tsx / .css          # /settings — Bento Grid 3×3 / 2×2, транспорт, UK/EN
│   │   └── MapPickerPage.tsx / .css         # /map-picker — Google Maps у новій вкладці
│   ├── services/
│   │   ├── aiBotApi.ts                      # OpenRouter chat + парсер [[ALARM_ADD/TOGGLE/DELETE:...]]
│   │   ├── alarmEvaluator.ts                # Перевірка alert/rain/frost <= -5°C + addMinutesToHHMM
│   │   ├── alertsApi.ts                     # /api/alerts + lookupOblastAlert (26 областей)
│   │   ├── geocodingApi.ts                  # BigDataCloud + Nominatim -> Область · Район
│   │   ├── routeApi.ts                      # /api/openroute (ORS / OSRM)
│   │   ├── soundService.ts                  # Web Audio API, вібрація, системні нотифікації
│   │   ├── voiceApi.ts                      # MediaRecorder -> 16kHz Mono PCM WAV -> STT
│   │   └── weatherApi.ts                    # Open-Meteo live + timezone=auto + formatLocationDateTime
│   ├── theme/variables.css                  # Єдине джерело CSS-токенів (--aa-* та --ion-*)
│   ├── App.tsx                              # Маршрутизація, 5-вкладковий IonTabBar, AlarmRingingOverlay
│   └── App.test.tsx                         # Модульні тести Vitest (6 тестів)
├── server.mjs                               # Zero-dependency Node.js production server + проксі + keep-alive
├── render.yaml                              # Blueprint для Render Web Service
├── netlify.toml                             # SPA + проксі /api/*, /schedule/*, /health -> Render
├── .env.example                             # Шаблон змінних середовища (без реальних ключів)
├── AGENTS.md                                # Цей файл
├── DESIGN.md                                # Специфікація дизайн-системи
├── MCP.md                                   # Інструкція Figma MCP + Chrome DevTools MCP
└── README.md                                # Головна документація проєкту
```

---

## 3. Критичні інженерні інваріанти (не порушувати!)

1. **Точна маршрутизація у `server.mjs`:**
   - Завжди використовуй `const pathname = url.split('?')[0]` та точне порівняння `===` для `/health`, `/api/alerts`, `/api/openrouter-chat`, `/api/openrouter-transcribe`, `/api/openroute`, `/api/ai-free`.
   - Ніколи не перевіряй `url.startsWith('/api/openroute')` перед `/api/openrouter-*`, інакше AI-чат і транскрибація перехоплюються роутом OSRM.
2. **Розумна логіка будильника (без скасування!):**
   - Перед кожним дзвінком `AlarmStoreContext` завантажує свіжі `/api/alerts` та Open-Meteo погоду для точних координат `(lat, lon)` та області будильника.
   - Якщо активна будь-яка обрана на будильнику умова (`alert`, `rain`, `frost <= -5°C`), будильник **не дзвонить** і **не вимикається назавжди**, а автоматично переноситься вперед на **`+5 хв`** (`addMinutesToHHMM`) зі спокійним банером і тихим сповіщенням.
3. **Голосовий ввід через чистий PCM WAV:**
   - Браузерний `audio/webm;codecs=opus` відхиляється OpenRouter STT (`HTTP 400`).
   - Обов’язково перекодовуй запис на клієнті в **`16 kHz Mono 16-bit PCM .wav`** (`convertBlobToPcmWav` у `src/services/voiceApi.ts`), а після надсилання голосового тексту одразу очищуй інпут чату.
4. **Same-origin проксі для розкладу ЖДТУ:**
   - `rozklad.ztu.edu.ua` блокується в cross-origin iframe через TLS-renegotiation та `SameSite=Lax`.
   - Залишай Keep-Alive `https.Agent` і переписування `Location`/`Set-Cookie` у `/schedule/*` як у `vite.config.ts`, так і в `server.mjs`.
5. **Чистий продакшн-UI:**
   - На `/settings` немає кнопки «Скинути до заводських» та модалки API-ключів.
   - На `/ai-bot` історія за замовчуванням порожня (`MOCK_INITIAL_MESSAGES = []`), прибрані плашки технічних назв моделей, кнопка API-ключа та кнопка із картинкою.
   - На `/alarms` працюють усі **7 днів тижня** (`Пн–Нд`) із циклічним гортанням стрілками `‹` і `›`.
6. **Стек без зайвих залежностей:**
   - Фронтенд працює на `@ionic/react` `^9.0.0` + чистий CSS із `src/theme/variables.css` (без Tailwind CSS).
   - Продакшн-сервер `server.mjs` — zero-dependency на стандартному `node:http` / `node:https` / `node:fs`.
7. **Сувора безпека секретів і анонімність:**
   - Файл `.env` завжди в `.gitignore`. Категорично заборонено комітити `OPENROUTER_API_KEY`, `ORS_API_KEY`, PAT-токени або персональні дані користувача.
   - Секретні змінні на продакшені задаються виключно в **Render Environment Variables**.

---

## 4. Робота з MCP та Skill

- **UI / Дизайн:** перед зміною сторінок чи компонентів читай [`.agents/skills/figma-to-ionic-screen/SKILL.md`](.agents/skills/figma-to-ionic-screen/SKILL.md) та використовуй **Figma MCP** у режимі `read-only` (або fallback на `docs/figma-refs/`).
- **Жива перевірка:** використовуй **Chrome DevTools MCP** (`127.0.0.1:9222`) для перевірки реального DOM, консолі, мережевих запитів і деплоїв на Render / Netlify.

---

## 5. Обов’язковий пайплайн верифікації

Після будь-яких змін коду виконай (у Windows PowerShell — через `npm.cmd`):

```bash
# 1. Перевірка синтаксису production-сервера
node --check server.mjs

# 2. Лінтинг (ESLint 0 warnings + typecheck e2e + Prettier)
npm.cmd run lint

# 3. Модульні тести (Vitest + Testing Library)
npm.cmd run test:unit

# 4. Повна перевірка TypeScript та production-збірка
npm.cmd run build
```

### Live smoke-test після деплою на Render + Netlify
Переконайся, що обидва домени (`https://alarmalert-app.onrender.com` і `https://alarmalert-smart.netlify.app`) повертають:
- `GET /` та `GET /alarms` → `200 OK` (SPA `index.html`);
- `GET /health` → `200 OK` (`{"ok":true,"aiConfigured":true}`);
- `GET /api/alerts` → `200 OK` (26 областей);
- `GET /api/openroute?...` → `200 OK` (`durationMin`, `source`);
- `GET /schedule/group/list` → `302 -> /schedule/users/login` (або `200`);
- `POST /api/openrouter-chat` → `200 OK` (відповідь від `anthropic/claude-haiku-5.5`).
