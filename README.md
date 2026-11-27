# AlarmAlert (Ionic React)

Навчальний мобільний веб-застосунок на базі **Ionic React + Vite + TypeScript**, створений для лабораторної роботи №4 за макетами Figma `AlarmAlert UI`.

## Технологічний стек

- **UI-фреймворк:** `@ionic/react` `^9.0.0`, `ionicons` `^8.1.0`
- **Бібліотека:** `react` `19.0.0`, `react-router-dom` `^6.30.0` (`@ionic/react-router` `^9.0.0`)
- **Збірка та дев-сервер:** `vite` `^8.0.0`, `typescript` `~5.9.0`
- **Перевірка якості:** `eslint`, `prettier`, `vitest`, `@playwright/test`

## Вихідний стан проєкту

- Проєкт розгорнуто з офіційного шаблону Ionic React `tabs` (`@ionic/cli 7.2.1`).
- Базова перевірка збірки `npm run build` (`tsc && vite build`) до внесення змін пройшла без помилок (`dist/` зібрано за 4.13 с).
- Поточний фокус лабораторної роботи: 1 користувацький сценарій із 3 взаємопов’язаних екранів (`Будильники → ШІ-бот → Налаштування`) на локальних тестових (mock) даних без реального бекенду.

## Структура проєкту

```text
ionic-alarm-alert/
├── .agents/skills/figma-to-ionic-screen/SKILL.md   # Skill для переносу макетів Figma в Ionic
├── docs/
│   ├── first-screens.md                            # Межі першого сценарію та критерії приймання
│   └── figma-refs/                                 # Референсні рендери фреймів Figma
├── src/
│   ├── assets/figma/                               # Локально завантажені SVG-ресурси з Figma
│   ├── context/                                    # Спільний стан сценарію (mock store)
│   ├── data/                                       # Явно позначені тестові дані
│   ├── pages/                                      # Сторінки Ionic (Alarms, AiBot, Settings, Stubs)
│   ├── theme/variables.css                         # Дизайн-токени палітри AlarmAlert
│   └── App.tsx                                     # Маршрутизація та 5-вкладкова панель
├── AGENTS.md                                       # Правила роботи AI-агента в проєкті
└── DESIGN.md                                       # Дизайн-домовленості та зв’язок із Figma
```

## Команди запуску та перевірки

Усі команди виконуються з каталогу `ionic-alarm-alert` (у Windows PowerShell за обмеженої політики скриптів використовуйте `npm.cmd`):

```bash
# Запуск dev-сервера (Vite)
npm run dev

# Перевірка типів TypeScript та production-збірка
npm run build

# Перегляд зібраної версії
npm run preview

# Лінтинг (ESLint + typecheck e2e + Prettier)
npm run lint

# Модульні тести (Vitest)
npm run test:unit
```
