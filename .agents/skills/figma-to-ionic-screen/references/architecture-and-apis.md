# Архітектура сервісів, серверних проксі та деплою (`AlarmAlert-App`)

## 1. Серверний шар (`server.mjs` — zero-dependency Node.js HTTP server)

Production-сервер на Render (`node server.mjs`) одночасно роздає зібраний SPA (`dist/`) і проксіює всі зовнішні API, тримаючи секрети на стороні сервера:

| Метод і шлях (`pathname ===`) | Призначення | Upstream / Провайдер | Ключові деталі |
|---|---|---|---|
| `GET /health` | Health-check та ціль анти-сну | Внутрішній | Повертає `{ ok, service, uptimeSec, aiConfigured }` |
| `GET /api/alerts` | Живі повітряні тривоги (26 областей) | `https://ubilling.net.ua/aerialalerts/` | Серверний кеш `20s`, fallback при збої upstream |
| `GET /api/openroute` | Час і геометрія маршруту до ЖДТУ | OpenRouteService (якщо є `ORS_API_KEY`) → OSRM OpenStreetMap | Підтримка `foot-walking`, `driving-car`, `cycling-regular` |
| `POST /api/openrouter-chat` | ШІ-помічник (чат + команди будильника) | `https://openrouter.ai/api/v1/chat/completions` | Модель `anthropic/claude-haiku-5.5`, серверний `OPENROUTER_API_KEY` |
| `POST /api/openrouter-transcribe` | Голосове розпізнавання (STT) | `https://openrouter.ai/api/v1/audio/transcriptions` | Модель `openai/gpt-4o-mini-transcribe`, приймає `16kHz PCM WAV` |
| `POST /api/ai-free` | Резервний текстовий канал | Free fallback | Використовується лише при відсутності ключа |
| `ANY /schedule/*` | Same-origin reverse proxy розкладу | `https://rozklad.ztu.edu.ua/schedule/*` | Keep-Alive `https.Agent`, переписування `Location` і `Set-Cookie` (`SameSite=Lax`) |
| `GET /*` | SPA fallback | `dist/index.html` | Обслуговує `/alarms`, `/alerts`, `/rozklad`, `/ai-bot`, `/settings`, `/map-picker` |

> **Критичний інваріант маршрутизації:** у `server.mjs` порівняння виконується через точний `const pathname = url.split('?')[0]`, і маршрути `/api/openrouter-chat` та `/api/openrouter-transcribe` перевіряються окремо від `/api/openroute` (захист від префіксного перехоплення).

## 2. Клієнтські сервіси (`src/services/` — 8 модулів)

| Файл | Відповідальність |
|---|---|
| `alarmEvaluator.ts` | Перевірка умов `alert`, `rain`, `frost <= -5°C` перед дзвінком; функція `addMinutesToHHMM` для автоперенесення на `+5 хв` |
| `alertsApi.ts` | Завантаження `/api/alerts`, гнучкий пошук `lookupOblastAlert` для всіх 26 областей + м. Київ та Севастополь |
| `weatherApi.ts` | Live-погода Open-Meteo (`temperature_2m`, `rain`, `weather_code`, `timezone=auto`) і живий годинник `formatLocationDateTime` |
| `soundService.ts` | Web Audio API цикл дзвінка, вібрація, системні браузерні сповіщення та тихі нотифікації про автоперенесення |
| `geocodingApi.ts` | Пошук локації та зворотне геокодування (`BigDataCloud` + `Nominatim`) у формат `Область · Район` |
| `routeApi.ts` | Запит маршруту `/api/openroute` із кешуванням і fallback-оцінкою відстані |
| `aiBotApi.ts` | Інтеграція з `/api/openrouter-chat`, передача живої дати/часу/таймзони й списку будильників, парсер дій `[[ALARM_ADD/TOGGLE/DELETE:...]]` та відносних запитів («через дві хвилини») |
| `voiceApi.ts` | Запис із мікрофона (`MediaRecorder`), клієнтське перекодування WebM/Opus → `16 kHz Mono 16-bit PCM WAV` (`convertBlobToPcmWav`), надсилання у `/api/openrouter-transcribe` і fallback на Web Speech API |

## 3. Продакшн-інфраструктура та подвійний Keep-Alive

- **Render Web Service (`render.yaml`):** `https://alarmalert-app.onrender.com`
  - Build: `npm install --include=dev && npm run build`
  - Start: `node server.mjs`
  - Health Check: `/health`
  - Environment Variable: `OPENROUTER_API_KEY` (задано лише в Render Dashboard, відсутній у Git)
- **Netlify Frontend (`netlify.toml`):** `https://alarmalert-smart.netlify.app`
  - Build: `npm run build`, Publish: `dist`
  - Proxy Redirects (`status = 200`, `force = true`): `/api/*`, `/schedule/*`, `/health` → `https://alarmalert-app.onrender.com/...`
  - SPA Fallback: `/*` → `/index.html` (`200`)
- **Анти-сон Render (подвійний захист):**
  1. Вбудований таймер у `server.mjs` (пінг `${RENDER_EXTERNAL_URL}/health` кожні 10 хв).
  2. GitHub Actions workflow [`.github/workflows/keep-alive.yml`](../../../.github/workflows/keep-alive.yml) (`cron: '*/10 * * * *'`) + [scripts/keep-alive.mjs](../../../scripts/keep-alive.mjs), що пінгує змінну репозиторію `RENDER_HEALTH_URL = https://alarmalert-app.onrender.com/health`.
