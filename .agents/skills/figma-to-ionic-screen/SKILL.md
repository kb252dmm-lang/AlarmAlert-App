---
name: figma-to-ionic-screen
description: Повний інженерний workflow переносу та розвитку екранів із Figma до full-stack Ionic React застосунку AlarmAlert-App через Figma MCP (Remote OAuth / Desktop MCP) та Chrome DevTools MCP, включно з токенізацією CSS, локалізацією SVG-асетів, підключенням живих сервісів (тривоги, погода, маршрути, ШІ-бот, голос, розклад) і продакшн-верифікацією на Render та Netlify.
---

# Figma to Ionic Screen (`AlarmAlert-App` · Full-Stack & MCP Workflow)

## 1. Призначення та тригери активації
Застосовуй цей Skill, коли потрібно:
- перенести новий екран, оверлей або компонент із макета Figma `AlarmAlert UI` (`fileKey: KqHKafvEzumNgrBZhHLaJ0`) у застосунок `@ionic/react` (`src/pages/`, `src/components/`);
- розвинути або оновити наявні екрани (`AlarmsPage`, `AlertsMapPage`, `SchedulePage`, `AiBotPage`, `SettingsPage`, `MapPickerPage`) зі збереженням візуальної мови Figma та зв’язку з реальними сервісами `src/services/`;
- синхронізувати дизайн-токени (`src/theme/variables.css`) і локальні SVG-асети (`src/assets/figma/`);
- провести візуальний та функціональний аудит у браузері через **Chrome DevTools MCP** (локально `http://localhost:5173` або на продакшені Netlify / Render).

---

## 2. Підключення MCP (`Figma MCP` + `Chrome DevTools MCP`)

Повна інструкція та приклади конфігурації наведені в кореневому [`MCP.md`](../../../MCP.md).

### 2.1. Figma MCP Connect (режим читання `read-only`)
Підтримуються обидва офіційні підключення без збереження секретів у Git (автентифікація через OAuth):

- **Remote Figma MCP (рекомендовано):**
  ```json
  {
    "mcpServers": {
      "figma": {
        "serverUrl": "https://mcp.figma.com/mcp"
      }
    }
  }
  ```
- **Local Figma Desktop MCP (при відкритому Figma Desktop + Dev Mode MCP):**
  ```json
  {
    "mcpServers": {
      "figma-desktop": {
        "serverUrl": "http://127.0.0.1:3845/mcp"
      }
    }
  }
  ```

### 2.2. Chrome DevTools MCP (для live-тестування UI, API та деплою)
Використовується для перевірки живих DOM-станів, консольних помилок, мережевих запитів, інтерактивних кліків (циферблат 24h/60m, 7-денна карусель `Пн–Нд`, перевірка перенесення будильника `+5 хв` під час активної тривоги) та продакшн-деплою:
- увімкніть `chrome://inspect/#remote-debugging` (`127.0.0.1:9222`);
- використовуйте інструменти `list_pages`, `navigate_page`, `take_snapshot`, `click`, `fill`, `evaluate_script`, `list_console_messages`, `list_network_requests`.

---

## 3. Покроковий протокол роботи

### Крок 1. Зібрати повний контекст проєкту
Перед змінами обов’язково прочитай:
1. `README.md` — живі URL, архітектура full-stack системи та команди запуску;
2. `DESIGN.md` — палітра, токени, мапа фреймів Figma та продакшн-розширення;
3. `AGENTS.md` — інженерні інваріанти (роутинг `server.mjs`, аудіо WAV, безпека `.env`);
4. `MCP.md` — налаштування та протоколи Figma MCP і Chrome DevTools MCP;
5. [references/figma-mcp-checklist.md](references/figma-mcp-checklist.md) — точні `nodeId`, список 31 SVG-асету та матриця UI-станів;
6. [references/architecture-and-apis.md](references/architecture-and-apis.md) — контракти всіх 8 модулів `src/services/` та ендпоінтів `server.mjs`.

### Крок 2. Прочитати фрейм із Figma через MCP
Перетвори `node-id` із URL (`2-1270` → `"2:1270"`) та виконай послідовність у режимі `read-only`:
1. `whoami` — перевір активну авторизацію Figma MCP (Starter plan, роль `View`).
2. `get_metadata(fileKey="KqHKafvEzumNgrBZhHLaJ0", nodeId="0:1")` — зчитай дерево фреймів сторінки `Page 1`.
3. `get_variable_defs(fileKey="KqHKafvEzumNgrBZhHLaJ0", nodeId="<target>")` — перевір наявність Figma Variables (у поточному файлі повертає `{}`, тому джерелом токенів є фрейм палітри `5:2` та `src/theme/variables.css`).
4. `get_design_context(fileKey="KqHKafvEzumNgrBZhHLaJ0", nodeId="<target>", clientFrameworks="react", clientLanguages="typescript")` — отримай структуру, геометрію, стилі й SVG-асети.
5. `get_screenshot(fileKey="KqHKafvEzumNgrBZhHLaJ0", nodeId="<target>")` — отримай контрольний рендер для візуального diff.
6. **Graceful Fallback:** якщо Figma MCP недоступний, використовуй локальні референси `docs/figma-refs/*.png` та `DESIGN.md`, явно зафіксувавши fallback у звіті.

### Крок 3. Транслювати дизайн у чистий `@ionic/react` (без Tailwind)
`get_design_context` може повертати розмітку з утилітними класами Tailwind — **заборонено** встановлювати Tailwind CSS або сторонні UI-бібліотеки. Переписуй елементи у нативний стек проєкту:

| Елемент Figma / UI | Реалізація у `AlarmAlert-App` | CSS-токени та правила |
|---|---|---|
| Кореневий екран (`390×884`) | `<IonPage>` + `<IonContent fullscreen>` | `var(--aa-canvas)`, контейнер `max-width: 390px` |
| Нижня панель (`2:1461`) | `<IonTabs>` + `<IonTabBar className="aa-tab-bar" slot="bottom">` | 5 вкладок (`Будильник`, `Тривоги`, `Розклад`, `ШІ-бот`, `Налаштування`), висота `64px` |
| Подвійний циферблат (`2:1270`) | Інтерактивний SVG (`24` год / `60` хв, pointer-drag + click) | `var(--aa-primary)`, `var(--aa-sky-accent)`, темний бейдж `#0F172A` |
| 7-денний слайдер | Циклічна карусель `Пн–Нд` (5 видимих кнопок + стрілки `‹` `›`) | `data-testid="days-prev-btn"`, `days-next-btn`, `day-pill-*` |
| Картки будильників і умов | Семантичні `<button>` / `<div>` + `<IonToggle>` | `var(--aa-surface-slate)`, `1px solid var(--aa-border)`, радіус `16px` |
| Повноекранний дзвінок | `<AlarmRingingOverlay />` (Stop / Snooze `+5 хв` / тихий банер перенесення) | `var(--aa-alert-red)` для тривоги/кнопки стоп, `var(--aa-soft-tint)` для спокійного банера |
| Чат ШІ-бота (`2:426`) | `<IonFooter>` + `<form>` + інпут + мікрофон + кнопка відправки | Без плашок технічних назв моделей і без кнопки додавання API-ключа |
| Bento Grid налаштувань (`2:863`, `2:993`) | Адаптивна сітка з перемикачем `3×3` ↔ `2×2` (8 плиток) | Без кнопки скидання до заводських, миттєва синхронізація з `/alarms` |
| Google Maps Picker | Окрема вкладка `/map-picker` (`MapPickerPage.tsx`) | Google дорожні/супутникові тайли + `BroadcastChannel` синхронізація |

### Крок 4. Локалізація асетів та підключення живих сервісів
- **Асети:** усі SVG-іконки з Figma MCP зберігаються у `src/assets/figma/*.svg` (31 локальний файл) та імпортуються через ES-імпорти Vite. Тимчасові CDN-посилання Figma у коді заборонені.
- **Стан і сервіси:** підключай UI до єдиного контексту `useAlarmStore()` (`src/context/AlarmStoreContext.tsx`) та чистих сервісів `src/services/`:
  - `alertsApi.ts` (`/api/alerts` + `lookupOblastAlert` для всіх 26 областей України);
  - `weatherApi.ts` (Open-Meteo live + `timezone=auto` + `formatLocationDateTime`);
  - `alarmEvaluator.ts` (перевірка умов `alert` / `rain` / `frost <= -5°C` та автоперенесення `+5 хв`);
  - `soundService.ts` (Web Audio API синтезатор, вібрація, системні сповіщення);
  - `geocodingApi.ts` (BigDataCloud + Nominatim зворотне геокодування `Область · Район`);
  - `routeApi.ts` (`/api/openroute` — OSRM / ORS, профілі `Пішки / Авто / Вело`);
  - `aiBotApi.ts` (`/api/openrouter-chat` — `anthropic/claude-haiku-5.5` + теги команд `[[ALARM_ADD/TOGGLE/DELETE:...]]`);
  - `voiceApi.ts` (кодування запису у чистий `16 kHz Mono 16-bit PCM WAV` → `/api/openrouter-transcribe` → `openai/gpt-4o-mini-transcribe`).

### Крок 5. Продакшн-інваріанти (перевіряти перед кожним комітом)
1. **Маршрутизація `server.mjs`:** завжди використовуй точне порівняння `pathname === '/api/...'`, щоб `/api/openroute` не перехоплював `/api/openrouter-chat` і `/api/openrouter-transcribe`.
2. **Безпека секретів:** `.env` завжди в `.gitignore`. Ключ `OPENROUTER_API_KEY` передається лише через Environment Variables на Render і ніколи не потрапляє у клієнтський бандл або Git.
3. **Проксі Netlify:** `netlify.toml` проксіює `/api/*`, `/schedule/*` та `/health` на `https://alarmalert-app.onrender.com` зі статусом `200` і `force = true`.
4. **Анти-сон Render:** працюють обидва механізми — внутрішній самопінг у `server.mjs` (кожні 10 хв) та GitHub Actions `.github/workflows/keep-alive.yml` зі змінною репозиторію `RENDER_HEALTH_URL`.

### Крок 6. Верифікація (Definition of Done)
Виконай усі перевірки локально (у Windows PowerShell — через `npm.cmd`):

```bash
npm.cmd run lint       # eslint --max-warnings 0 + tsc -p tsconfig.e2e.json + prettier --check
npm.cmd run test:unit  # vitest run (усі тести у src/App.test.tsx)
npm.cmd run build      # tsc && vite build -> dist/
node --check server.mjs
```

Далі перевір через **Chrome DevTools MCP** (локально або після деплою на Netlify / Render):
1. `GET /health` повертає `200` з `{"ok":true,"aiConfigured":true}`.
2. `GET /api/alerts` повертає `200` та 26 областей України.
3. `POST /api/openrouter-chat` повертає `200` із живою відповіддю `anthropic/claude-haiku-5.5`.
4. `GET /schedule/group/list` проксіюється same-origin без CORS/TLS помилок.
5. У браузері перевірено кліки по циферблату, 7-денній каруселі (`Пн–Нд`), вкладках, ШІ-чату й відсутність необроблених винятків у консолі.
