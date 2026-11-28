# Довідник Figma MCP для `AlarmAlert-App`

## 1. Паспорт Figma-файлу
- **Дизайн-файл:** `https://www.figma.com/design/KqHKafvEzumNgrBZhHLaJ0/AlarmAlert-UI?node-id=0-1`
- **File Key:** `KqHKafvEzumNgrBZhHLaJ0`
- **Сторінка:** `Page 1` (`nodeId: "0:1"`)
- **Статус MCP:** `read-only` (підтверджено викликом `whoami` — Starter plan, роль `View`)

## 2. Мапа фреймів Figma та продакшн-екранів

| № | Екран / Призначення | Фрейм Figma (`nodeId`) | Розмір | Компонент / Маршрут у `AlarmAlert-App` | Референс Figma | Скріншот у `docs/screenshots/` |
|---|---|---|---|---|---|---|
| 0 | Палітра кольорів | `Html → Body` (`5:2`) | `390×884` | `src/theme/variables.css` | — | — |
| 1 | Будильники (24h/60m циферблат + 7 днів) | `Будильники (Dual SVG Rings 06:23 Sharp)` (`2:1270`) | `390×884` | `/alarms` → `src/pages/AlarmsPage.tsx` | `docs/figma-refs/01-alarms.png` | `01-alarms-live.png`, `01b-alarms-empty.png` |
| 1b | Нижня панель навігації (5 вкладок) | Панель вкладок (`2:1461`) | `390×64` | `src/App.tsx` (`IonTabBar`) | `docs/figma-refs/01-alarms.png` | Усі екрани |
| 2 | ШІ-бот (Claude Haiku 5.5 + голос WAV) | `ШІ-бот (Bender Avatar & Minimal Composer)` (`2:426`) | `390×884` | `/ai-bot` → `src/pages/AiBotPage.tsx` | `docs/figma-refs/02-ai-bot.png` | `02-ai-bot-live.png`, `02b-ai-bot-error.png` |
| 3a | Налаштування (Bento Grid 3×3) | `Налаштування (Settings Bento Grid)` (`2:863`) | `390×884` | `/settings` → `src/pages/SettingsPage.tsx` | `docs/figma-refs/03-settings.png` | `03-settings-3x3-live.png` |
| 3b | Налаштування (Bento Grid 2×2) | `Налаштування (2×2 Grid Comparison Mobile)` (`2:993`) | `390×884` | `/settings` (`gridDensity: '2x2'`) | — | `03b-settings-2x2-live.png` |
| 4 | Карта тривог (live `alerts.in.ua`) | Продакшн-розширення | Responsive | `/alerts` → `src/pages/AlertsMapPage.tsx` | — | `04-alerts-map-live.png` |
| 5 | Розклад ЖДТУ (same-origin proxy) | Продакшн-розширення | Responsive | `/rozklad` → `src/pages/SchedulePage.tsx` | — | `05-schedule-live.png` |
| 6 | Google Maps Picker (нова вкладка) | Продакшн-розширення | Full tab | `/map-picker` → `src/pages/MapPickerPage.tsx` | — | `06-google-maps-picker-tab.png` |

## 3. Еталонні виклики Figma MCP

```json
// 1. Перевірка авторизації та плану
{ "tool": "whoami", "args": {} }

// 2. Дерево фреймів сторінки Page 1
{ "tool": "get_metadata", "args": { "fileKey": "KqHKafvEzumNgrBZhHLaJ0", "nodeId": "0:1" } }

// 3. Перевірка змінних Figma (повертає {} -> читаємо фрейм палітри 5:2)
{ "tool": "get_variable_defs", "args": { "fileKey": "KqHKafvEzumNgrBZhHLaJ0", "nodeId": "2:1270" } }

// 4. Витяг дизайн-контексту та SVG-асетів
{
  "tool": "get_design_context",
  "args": {
    "fileKey": "KqHKafvEzumNgrBZhHLaJ0",
    "nodeId": "2:1270",
    "clientFrameworks": "react",
    "clientLanguages": "typescript"
  }
}

// 5. Референсний скріншот для візуального порівняння
{ "tool": "get_screenshot", "args": { "fileKey": "KqHKafvEzumNgrBZhHLaJ0", "nodeId": "2:1270" } }
```

## 4. Інвентар 31 локального SVG-асету (`src/assets/figma/`)
- **Навігація (8):** `tab-alarm.svg`, `tab-alarm-active.svg`, `tab-alerts.svg`, `tab-schedule.svg`, `tab-bot.svg`, `tab-bot-active.svg`, `tab-settings.svg`, `tab-settings-active.svg`
- **Циферблат та будильники (10):** `dial-rings.svg`, `indicator-23.svg`, `badge-12.svg`, `badge-15.svg`, `badge-18.svg`, `badge-24.svg`, `badge-30.svg`, `badge-45.svg`, `badge-60.svg`, `icon-plus.svg`
- **ШІ-бот (5):** `bender-avatar.svg`, `icon-mic-btn.svg`, `icon-photo-btn.svg`, `icon-photo-white.svg`, `icon-send-btn.svg`
- **Bento Grid налаштувань (8):** `tile-location.svg`, `tile-alerts.svg`, `tile-weather.svg`, `tile-schedule.svg`, `tile-bot.svg`, `tile-melody.svg`, `tile-vibration.svg`, `tile-theme.svg`

## 5. Матриця UI-станів для приймального тестування

| Екран | Default / Live | Інтерактив | Спеціальні / Захисні стани |
|---|---|---|---|
| `/alarms` | Жива дата/час/таймзона, циферблат `06:23`, `Житомирська обл. · Житомирський р-н`, маршрут до ЖДТУ | Клік/перетягування 24h & 60m, гортання `‹`/`›` по `Пн–Нд`, миттєве додавання `+`, тест дзвінка 🔔 | Повноекранний `AlarmRingingOverlay` (Стоп / Відкласти +5 хв) або спокійний банер автоперенесення `+5 хв` при тривозі/дощі/морозі `≤ -5°C` |
| `/ai-bot` | Порожній чистий старт без технічних бейджів і без кнопки API-ключа | Текстовий чат (`Claude Haiku 5.5`), голосовий ввід (`16kHz PCM WAV` → `gpt-4o-mini-transcribe`), автоматичне створення/перемикання/видалення будильників | Банер помилки валідації/мережі (`#F72103`), очищення інпута після надсилання та після голосового диктування |
| `/settings` | Сітка `3×3` (8 плиток), поточна область і район | Перемикач `3×3` ↔ `2×2`, циклічний транспорт (`Пішки → Авто → Вело`), мова (`UK`/`EN`), відкриття `/map-picker` | Без кнопки скидання до заводських; миттєва синхронізація локації з `/alarms` через `BroadcastChannel` |
| `/alerts` | Повноекранна жива карта `https://alerts.in.ua/` | Інтерактивне масштабування та перегляд областей | Коректний `100%` height всередині `IonContent` без подвійного скролу |
| `/rozklad` | Same-origin проксі `/schedule/group/list` (`rozklad.ztu.edu.ua`) | Повноцінна навігація розкладу зі збереженням сесійних кук `PHPSESSID` | Fallback-сторінка з кнопкою «Оновити розклад» при тимчасовому таймауті upstream |
| `/map-picker` | Окрема вкладка Google Maps (дорожня/супутникова карта) | Клік на карту, пошук міста/координат, зворотне геокодування `Область · Район` | Миттєва передача координат в основну вкладку через `BroadcastChannel` + `localStorage` |
