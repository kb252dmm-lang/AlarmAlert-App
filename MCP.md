# MCP.md — Інтеграція Model Context Protocol (Supabase MCP + OneSignal MCP + Figma MCP + Chrome DevTools MCP)

Цей документ описує підключення, конфігурацію, робочі протоколи та правила безпеки для всіх MCP-серверів, що використовуються під час розробки, аудиту й деплою **AlarmAlert-App**.

---

## 1. Огляд MCP-інфраструктури проєкту

| MCP-сервер | Роль у проєкті | Режим роботи | Точка підключення |
|---|---|---|---|
| **Supabase MCP** (`supabase`) | Створення й адміністрування хмарної БД `alarmalert-db` (`ljpwhvbczlyqzhfqsgww`, `eu-central-1`), SQL-міграції, Row-Level Security (RLS) під `auth.users` та аудит безпеки | Remote HTTP (OAuth) | `https://mcp.supabase.com/mcp?project_ref=ljpwhvbczlyqzhfqsgww` |
| **OneSignal MCP** (`onesignal`) | Перевірка мобільного застосунку Push-сповіщень (`list_apps`, `onesignal_health`) у панелі OneSignal | Remote HTTP (OAuth) | `https://api.onesignal.com/mcp/oauth` |
| **Figma MCP** (`figma` / `figma-desktop`) | Отримання макетів, токенів, геометрії, референсних скріншотів і SVG-асетів із файлу `AlarmAlert UI` (`KqHKafvEzumNgrBZhHLaJ0`) | `read-only` (OAuth) | Remote: `https://mcp.figma.com/mcp`<br>Desktop: `http://127.0.0.1:3845/mcp` |
| **Chrome DevTools MCP** (`chrome-devtools`) | Жива верифікація UI (`393×852` і desktop), перевірка DOM/консолі/мережі, тестування реальних тривог і будильника, автоматизація деплою на GitHub / Render / Netlify | Локальний DevTools протокол (CDP) | `chrome://inspect/#remote-debugging`<br>(`127.0.0.1:9222`) |

---

## 2. Figma MCP — Підключення та протокол використання

### 2.1. Конфігурація підключення (`mcp_config.json` / `.mcp.json`)

**Варіант A — Remote Figma MCP (рекомендовано, працює без Figma Desktop):**
```json
{
  "mcpServers": {
    "figma": {
      "serverUrl": "https://mcp.figma.com/mcp"
    }
  }
}
```

**Варіант B — Local Figma Desktop MCP (через Dev Mode у Figma Desktop):**
```json
{
  "mcpServers": {
    "figma-desktop": {
      "serverUrl": "http://127.0.0.1:3845/mcp"
    }
  }
}
```

### 2.2. Канонічний конвеєр викликів Figma MCP
Повна специфікація кроку за кроком закріплена у Skill [`.agents/skills/figma-to-ionic-screen/SKILL.md`](.agents/skills/figma-to-ionic-screen/SKILL.md):

1. **`whoami`** — перевірка активного OAuth-доступу (підтверджено: Starter plan, роль `View`).
2. **`get_metadata(fileKey="KqHKafvEzumNgrBZhHLaJ0", nodeId="0:1")`** — інвентаризація дерева фреймів `Page 1` без надмірного споживання контексту.
3. **`get_variable_defs(fileKey, nodeId)`** — перевірка Figma Variables (для `KqHKafvEzumNgrBZhHLaJ0` повертає `{}` — токени витягуються з фрейму палітри `5:2` та підтримуються в `src/theme/variables.css`).
4. **`get_design_context(fileKey, nodeId, clientFrameworks="react", clientLanguages="typescript")`** — витяг геометрії, відступів, кольорів, референсів та 31 SVG-асету для фреймів `5:2`, `2:1270`, `2:1461`, `2:426`, `2:863`, `2:993`.
5. **`get_screenshot(fileKey, nodeId)`** — збереження референсних зображень у `docs/figma-refs/` для візуального diff-аудиту.
6. **`get_code_connect_map`** *(опційно)* — перевірка прив’язки вузлів Figma до компонентів Ionic.

### 2.3. Правила трансляції виводу Figma MCP
- Усі SVG-асети, отримані через MCP, зберігаються локально в `src/assets/figma/*.svg` (заборонено покладатися на тимчасові CDN-посилання Figma).
- Згенеровані утилітні класи (Tailwind) переписуються на чистий `@ionic/react` + CSS із префіксом `.aa-*` та змінними `src/theme/variables.css`.
- Якщо Figma MCP тимчасово недоступний, агент переходить у **graceful fallback** на `docs/figma-refs/*.png` та `DESIGN.md` із чесною позначкою у звіті.

---

## 3. Chrome DevTools MCP — Автоматизована верифікація UI, API та деплою

### 3.1. Підготовка браузера
1. Відкрийте у Google Chrome сторінку `chrome://inspect/#remote-debugging`.
2. Увімкніть прапорець **Allow remote debugging for this browser instance** (сервер запускається на `127.0.0.1:9222`).

### 3.2. Основні сценарії перевірки через Chrome DevTools MCP
| Сценарій | Інструменти MCP | Що перевіряється |
|---|---|---|
| **Аудит живого UI** | `new_page`, `take_snapshot`, `take_screenshot`, `list_console_messages` | Рендер усіх 6 екранів (`/alarms`, `/alerts`, `/rozklad`, `/ai-bot`, `/settings`, `/map-picker`), 0 необроблених помилок консолі |
| **Інтерактивні тести** | `click`, `fill`, `evaluate_script` | Кліки по 24h/60m циферблату, циклічне гортання 7-денної каруселі (`Пн–Нд`), миттєве додавання будильника `+`, перемикач `3×3` ↔ `2×2` |
| **Перевірка розумного будильника** | `evaluate_script`, `list_network_requests` | При активній тривозі (наприклад, Донецька область) або морозі `≤ -5°C` будильник **не дзвонить**, автоматично переноситься на `+5 хв` і показує тихий банер |
| **Перевірка проксі й AI** | `list_network_requests`, `evaluate_script` | HTTP `200` для `/health`, `/api/alerts`, `/api/openroute`, `/api/openrouter-chat`, `/api/openrouter-transcribe` і `302/200` для `/schedule/*` |
| **Контроль деплою** | `list_pages`, `navigate_page`, `take_snapshot` | Перевірка live-статусу Render Web Service (`alarmalert-app.onrender.com`), Netlify (`alarmalert-smart.netlify.app`) і GitHub Actions `Keep Render Awake` |

---

## 4. Supabase MCP — Хмарна БД, ключі доступу та Row-Level Security

### 4.1. Конфігурація підключення (`.mcp.json`)
```json
{
  "mcpServers": {
    "supabase": {
      "type": "http",
      "url": "https://mcp.supabase.com/mcp?project_ref=ljpwhvbczlyqzhfqsgww"
    }
  }
}
```

### 4.2. Схема бази даних (ЛР №5) і протокол інструментів Supabase MCP
Усі міграції зафіксовано в каталозі `supabase/migrations/` (зокрема `202612260001_lab5_auth_tables_and_rls.sql`) і перевірено через `list_tables` до й після міграції:

| Таблиця (`public`) | Тип доступу | RLS-правило (`authenticated`) |
|---|---|---|
| `public.alert_regions` | Спільний довідник (6 регіонів) | `SELECT using (true)` |
| `public.alarms` | Приватні будильники користувача | `SELECT / INSERT / UPDATE / DELETE` лише при `(select auth.uid()) = user_id` |
| `public.user_settings` | Приватні налаштування й локація | `SELECT / INSERT / UPDATE / DELETE` лише при `(select auth.uid()) = user_id` |
| `public.chat_messages` | Приватна історія чату ШІ-бота | `SELECT / INSERT / DELETE` лише при `(select auth.uid()) = user_id` |

Аудит `get_advisors(type="security")`: **0 попереджень**.

### 4.3. OneSignal MCP
- Endpoint: `https://api.onesignal.com/mcp/oauth` (зафіксовано у `.mcp.json`).
- Команда перевірки: `list_apps` (звірка назви застосунку з OneSignal App ID у локальному `.env`). Якщо AI tool access у OneSignal ще не активовано для навчального акаунта, налаштування продовжується через панель OneSignal (перевірка доставки Push на фізичний телефон виконується через `Audience → Subscriptions` та `Test & Preview`).

---

## 5. Безпека та приватність MCP

- **Жодних секретів у репозиторії:** API-ключі (`OPENROUTER_API_KEY`, `ORS_API_KEY`), Supabase `service_role` / `secret` ключі та OAuth-токени ніколи не записуються в `.mcp.json`, `supabase/config.toml`, `SKILL.md`, `MCP.md` або git-коміти.
- **Тільки OAuth / локальний loopback:** Supabase MCP та Figma MCP використовують браузерний OAuth; Chrome DevTools MCP працює лише на локальному `127.0.0.1:9222`.
- **Поважати межі доступу:** при появі CAPTCHA, email-підтвердження (GitHub sudo mode) або платіжних вікон агент зупиняється і передає дію користувачу в його видимому вікні браузера.
