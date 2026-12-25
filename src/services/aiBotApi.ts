import type { AlarmItem, ConditionKey, SmartAlarmChip } from '../data/mockAlarmData';

import { addMinutesToHHMM } from './alarmEvaluator';

export interface BotAlarmAction {
  type: 'add' | 'toggle' | 'delete';
  time: string;
  enabled?: boolean;
  conditions?: ConditionKey[];
  days?: string;
}

export interface AiReply {
  text: string;
  chip?: SmartAlarmChip;
  action?: BotAlarmAction;
  provider: 'Claude Haiku 5.5' | 'OpenAI GPT' | 'Gemini API' | 'n8n Webhook' | 'Free AI' | 'Local Assistant';
}

export interface HistoryTurn {
  sender: 'user' | 'bot';
  text: string;
}

const TIME_PATTERN = /\b([01]?\d|2[0-3]):([0-5]\d)\b/;
const ACTION_TAG_REGEX = /\[\[ALARM_(ADD|TOGGLE|DELETE):(\{.*?\})\]\]/;

function buildSystemPrompt(params: {
  regionName: string;
  currentDateTime: string;
  temperatureLabel: string;
  isAlertActive: boolean;
  routeMinutes: number;
  alarms: AlarmItem[];
}): string {
  const alarmsText =
    params.alarms.length > 0
      ? params.alarms.map((a) => `${a.time} (${a.enabled ? 'увімкнено' : 'вимкнено'})`).join(', ')
      : 'немає будильників';

  return [
    'Ти спеціалізований ШІ-помічник мобільного застосунку AlarmAlert.',
    'Твоя сфера дії СУВОРО ОБМЕЖЕНА лише реальними можливостями AlarmAlert:',
    '1. Керування будильниками: додати будильник на точний або відносний час («через 2 хвилини», «через півгодини»), увімкнути, вимкнути або видалити будильник.',
    '2. Налаштування розумних умов автоперенесення на +5 хв: повітряна тривога в області, дощ або мороз ≤ -5°C.',
    '3. Підказка актуального статусу повітряної тривоги в обраній області, поточної погоди, точного часу локації та розрахунок часу виходу на першу пару до ЖДТУ з урахуванням маршруту.',
    'СУВОРІ ПРАВИЛА:',
    '- На запитання «що ти вмієш?» перелічуй ТІЛЬКИ ці реальні функції AlarmAlert. НЕ згадуй програмування, навчання, переклади, тексти, історію чи балачки на вільні теми.',
    '- На будь-які сторонні запитання (код, задачі, історія, рецепти, переклад, загальні теми поза AlarmAlert) ввічливо й коротко (1–2 речення) відмовляй і нагадуй, що ти допомагаєш лише з будильниками, тривогами, погодою та маршрутом до пар.',
    '- На коротке привітання («привіт», «ти мене розумієш?») відповідай дружньо у 1 речення і пропонуй допомогу саме з будильниками, тривогами чи маршрутом.',
    '- Пиши стисло, природно й ЧИСТИМ ТЕКСТОМ без Markdown-розмітки (без **, *, #, списків із зірочками). Відповідай мовою користувача (українською, російською або англійською).',
    `Точний поточний час і дата для вибраної локації (${params.regionName}): ${params.currentDateTime}.`,
    `Контекст додатку зараз: погода ${params.temperatureLabel}, тривога зараз: ${params.isAlertActive ? 'ТАК' : 'ні'}, дорога до ЖДТУ ~${params.routeMinutes} хв, поточні будильники: [${alarmsText}].`,
    'Ти ЗАВЖДИ знаєш точний поточний час і дату з рядка вище — якщо користувач просить поставити будильник «через 2 хвилини» або «через півгодини», обчисли точний час HH:MM від поточного часу сам і постав будильник.',
    'Керування будильниками:',
    '- ТІЛЬКИ якщо користувач явно просить поставити / навести / додати будильник або розбудити на певний час, додай у самому кінці відповіді ОДИН прихований тег: [[ALARM_ADD:{"time":"07:30","conditions":["alert","rain"],"days":"Сьогодні"}]].',
    '- Якщо просить увімкнути або вимкнути існуючий будильник: [[ALARM_TOGGLE:{"time":"07:10","enabled":false}]].',
    '- Якщо просить видалити будильник: [[ALARM_DELETE:{"time":"18:25"}]].',
    '- Якщо це запитання про можливості, статус або привітання без прохання змінити будильник — НІКОЛИ не додавай тегів [[ALARM_...]].',
  ].join('\n');
}

function stripMarkdownNoise(text: string): string {
  return text
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/^#{1,4}\s+/gm, '')
    .trim();
}

function parseStructuredReply(
  rawText: string,
  prompt: string,
  routeMinutes: number,
  currentTimeHHMM: string,
): Pick<AiReply, 'text' | 'chip' | 'action'> {
  const match = rawText.match(ACTION_TAG_REGEX);
  if (match) {
    const cleanText = stripMarkdownNoise(rawText.replace(ACTION_TAG_REGEX, ''));
    const kind = match[1];
    try {
      const parsed = JSON.parse(match[2]) as {
        time?: string;
        enabled?: boolean;
        conditions?: ConditionKey[];
        days?: string;
      };
      const time =
        parsed.time && TIME_PATTERN.test(parsed.time)
          ? parsed.time
          : (extractTimeOrNull(prompt, currentTimeHHMM) ?? '07:30');
      const conditions: ConditionKey[] =
        Array.isArray(parsed.conditions) && parsed.conditions.length > 0
          ? parsed.conditions
          : extractConditions(prompt);
      const days = parsed.days || 'Сьогодні';

      if (kind === 'ADD') {
        const chip: SmartAlarmChip = { time, days, conditions };
        return {
          text: cleanText || `Будильник на ${time} додано.`,
          chip,
          action: { type: 'add', time, conditions, days },
        };
      }
      if (kind === 'TOGGLE') {
        return {
          text: cleanText || `Стан будильника ${time} оновлено.`,
          action: { type: 'toggle', time, enabled: parsed.enabled ?? false },
        };
      }
      if (kind === 'DELETE') {
        return {
          text: cleanText || `Будильник ${time} видалено.`,
          action: { type: 'delete', time },
        };
      }
    } catch {
      // Ignore malformed tag JSON and return clean text
      return { text: cleanText };
    }
  }

  // Якщо модель відповіла на явну команду будильника без тегу — підстрахуємося локальним розбором наміру
  const intent = detectLocalAlarmIntent(prompt, routeMinutes, currentTimeHHMM);
  return {
    text: stripMarkdownNoise(rawText),
    chip: intent?.chip,
    action: intent?.action,
  };
}

const WORD_NUMBERS: Record<string, number> = {
  одну: 1,
  одна: 1,
  хвилину: 1,
  минуту: 1,
  дві: 2,
  две: 2,
  два: 2,
  три: 3,
  чотири: 4,
  четыре: 4,
  пять: 5,
  пʼять: 5,
  "п'ять": 5,
  десять: 10,
  пʼятнадцять: 15,
  двадцять: 20,
  тридцять: 30,
  півгодини: 30,
  полчаса: 30,
};

function extractTimeOrNull(text: string, currentTimeHHMM?: string): string | null {
  const exact = text.match(TIME_PATTERN);
  if (exact) {
    return `${exact[1].padStart(2, '0')}:${exact[2]}`;
  }
  if (currentTimeHHMM) {
    const relNum = text.match(/через\s+(\d{1,3})\s*(?:хв|мин|min)/i);
    if (relNum) {
      return addMinutesToHHMM(currentTimeHHMM, Number(relNum[1]));
    }
    const relHour = text.match(/через\s+(?:одну\s+|1\s+)?(?:годин|час|hour)/i);
    if (relHour) {
      return addMinutesToHHMM(currentTimeHHMM, 60);
    }
    const lower = text.toLowerCase();
    if (lower.includes('через')) {
      for (const [word, mins] of Object.entries(WORD_NUMBERS)) {
        if (lower.includes(`через ${word}`)) {
          return addMinutesToHHMM(currentTimeHHMM, mins);
        }
      }
    }
  }
  const hourOnly = text.match(/(?:\bна|\bо|\bв|\bat)\s+([01]?\d|2[0-3])\b(?!\s*:)/i);
  if (hourOnly) {
    return `${hourOnly[1].padStart(2, '0')}:00`;
  }
  return null;
}

function extractConditions(prompt: string): ConditionKey[] {
  const lower = prompt.toLowerCase();
  const conditions: ConditionKey[] = [];
  if (lower.includes('триво') || lower.includes('тревог')) conditions.push('alert');
  if (lower.includes('дощ') || lower.includes('дожд') || lower.includes('погод')) conditions.push('rain');
  if (lower.includes('мороз') || lower.includes('холод')) conditions.push('frost');
  if (conditions.length === 0) conditions.push('alert');
  return conditions;
}

function detectLocalAlarmIntent(
  prompt: string,
  routeMinutes: number,
  currentTimeHHMM?: string,
): { chip?: SmartAlarmChip; action: BotAlarmAction } | null {
  const lower = prompt.toLowerCase();
  const hasAlarmVerb =
    /\b(будильник|наведи|постав|додай|добавь|создай|створи|увімкни|включи|вимкни|виключи|выключи|отключи|видали|удали|розбуди|разбуди|alarm|wake)\b/i.test(
      lower,
    );
  const parsedTime = extractTimeOrNull(prompt, currentTimeHHMM);

  if (!hasAlarmVerb && !parsedTime) {
    return null;
  }

  if (/\b(видали|удали|delete|remove)\b/i.test(lower) && parsedTime) {
    return {
      action: { type: 'delete', time: parsedTime },
    };
  }

  if (/\b(вимкни|виключи|выключи|отключи|disable|off)\b/i.test(lower) && parsedTime) {
    return {
      action: { type: 'toggle', time: parsedTime, enabled: false },
    };
  }

  if (/\b(увімкни|включи|enable|on)\b/i.test(lower) && parsedTime) {
    const conditions = extractConditions(prompt);
    return {
      chip: { time: parsedTime, days: 'Пн–Пт', conditions },
      action: { type: 'toggle', time: parsedTime, enabled: true },
    };
  }

  if (lower.includes('на першу') || lower.includes('под пару') || lower.includes('під пару')) {
    const wakeMinutes = Math.max(300, 8 * 60 + 30 - routeMinutes - 45);
    const wh = String(Math.floor(wakeMinutes / 60)).padStart(2, '0');
    const wm = String(wakeMinutes % 60).padStart(2, '0');
    const time = `${wh}:${wm}`;
    return {
      chip: { time, days: 'Пн–Пт', conditions: ['alert', 'rain'] },
      action: { type: 'add', time, conditions: ['alert', 'rain'], days: 'Пн–Пт' },
    };
  }

  const time = parsedTime ?? '07:30';
  const conditions = extractConditions(prompt);
  return {
    chip: { time, days: 'Пн–Пт', conditions },
    action: { type: 'add', time, conditions, days: 'Пн–Пт' },
  };
}

export async function askAiAssistant(params: {
  prompt: string;
  history: HistoryTurn[];
  regionName: string;
  currentDateTime?: string;
  currentTimeHHMM?: string;
  temperatureLabel: string;
  isAlertActive: boolean;
  routeMinutes: number;
  alarms: AlarmItem[];
  geminiApiKey?: string;
  n8nWebhookUrl?: string;
  supabaseAccessToken?: string;
}): Promise<AiReply> {
  const n8nUrl = params.n8nWebhookUrl?.trim() ?? '';
  const apiKey = params.geminiApiKey?.trim() ?? '';
  const now = new Date();
  const currentTimeHHMM =
    params.currentTimeHHMM || `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const currentDateTime = params.currentDateTime || `${now.toLocaleDateString('uk-UA')}, ${currentTimeHHMM}`;
  const systemPrompt = buildSystemPrompt({
    ...params,
    currentDateTime,
  });
  const recentHistory = params.history.slice(-8);

  const isNative =
    typeof window !== 'undefined' &&
    (window.location.protocol === 'capacitor:' || window.location.protocol === 'file:');
  const apiBase = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '').replace(/\/$/, '');

  // 0. Серверний OpenRouter Haiku 5.5 (ключ зберігається на сервері Render / у .env, не в браузері!)
  if (!isNative && !apiKey && !n8nUrl) {
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (params.supabaseAccessToken) {
        headers['x-supabase-token'] = params.supabaseAccessToken;
      }
      const res = await fetch(`${apiBase}/api/openrouter-chat`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: 'anthropic/claude-haiku-5.5',
          max_tokens: 500,
          messages: [
            { role: 'system', content: systemPrompt },
            ...recentHistory.map((m) => ({
              role: m.sender === 'user' ? 'user' : 'assistant',
              content: m.text,
            })),
            { role: 'user', content: params.prompt },
          ],
        }),
        signal: AbortSignal.timeout(15000),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          choices?: { message?: { content?: string } }[];
        };
        const replyText = json.choices?.[0]?.message?.content?.trim();
        if (replyText) {
          const parsed = parseStructuredReply(replyText, params.prompt, params.routeMinutes, currentTimeHHMM);
          return { ...parsed, provider: 'Claude Haiku 5.5' };
        }
      }
    } catch {
      // Перехід до резервного Free AI / Local Assistant
    }
  }

  // 1. n8n / власний Вебхук
  if (n8nUrl) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      const res = await fetch(n8nUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chatInput: params.prompt,
          history: recentHistory,
          region: params.regionName,
          temperature: params.temperatureLabel,
          isAlertActive: params.isAlertActive,
          commuteMinutes: params.routeMinutes,
          alarms: params.alarms,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const data = (await res.json()) as { output?: string; text?: string; reply?: string };
        const text = data.output || data.text || data.reply;
        if (text) {
          const parsed = parseStructuredReply(text, params.prompt, params.routeMinutes, currentTimeHHMM);
          return { ...parsed, provider: 'n8n Webhook' };
        }
      }
    } catch {
      // Перехід до API-моделі або безкоштовного ШІ
    }
  }

  // 2. Персональний API ключ: OpenRouter Haiku 5.5 (sk-or-...), Gemini (AIza...), OpenAI (sk-...), або Anthropic Claude Haiku 5.5 (sk-ant-...)
  if (apiKey) {
    if (apiKey.startsWith('sk-or-')) {
      const openRouterEndpoint = isNative ? 'https://openrouter.ai/api/v1/chat/completions' : '/api/openrouter-chat';
      try {
        const res = await fetch(openRouterEndpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model: 'anthropic/claude-haiku-5.5',
            max_tokens: 500,
            messages: [
              { role: 'system', content: systemPrompt },
              ...recentHistory.map((m) => ({
                role: m.sender === 'user' ? 'user' : 'assistant',
                content: m.text,
              })),
              { role: 'user', content: params.prompt },
            ],
          }),
          signal: AbortSignal.timeout(15000),
        });
        if (res.ok) {
          const json = (await res.json()) as {
            choices?: { message?: { content?: string } }[];
          };
          const replyText = json.choices?.[0]?.message?.content?.trim();
          if (replyText) {
            const parsed = parseStructuredReply(replyText, params.prompt, params.routeMinutes, currentTimeHHMM);
            return { ...parsed, provider: 'Claude Haiku 5.5' };
          }
        } else {
          const errBody = await res.text().catch(() => '');
          return {
            text: `OpenRouter помилка (${res.status}): ${errBody.slice(0, 140)}`,
            provider: 'Claude Haiku 5.5',
          };
        }
      } catch {
        // Fallback below on network failure
      }
    } else if (apiKey.startsWith('AIza')) {
      try {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
        const contents = [
          ...recentHistory.map((m) => ({
            role: m.sender === 'user' ? 'user' : 'model',
            parts: [{ text: m.text }],
          })),
          { role: 'user', parts: [{ text: params.prompt }] },
        ];
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents,
          }),
          signal: AbortSignal.timeout(12000),
        });
        if (res.ok) {
          const json = (await res.json()) as {
            candidates?: { content?: { parts?: { text?: string }[] } }[];
          };
          const replyText = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
          if (replyText) {
            const parsed = parseStructuredReply(replyText, params.prompt, params.routeMinutes, currentTimeHHMM);
            return { ...parsed, provider: 'Gemini API' };
          }
        }
      } catch {
        // Fallback below
      }
    } else if (apiKey.startsWith('sk-') && !apiKey.startsWith('sk-ant-')) {
      try {
        const openaiEndpoint = isNative ? 'https://api.openai.com/v1/chat/completions' : '/api/openai-chat';
        const res = await fetch(openaiEndpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model: 'gpt-4o-mini',
            messages: [
              { role: 'system', content: systemPrompt },
              ...recentHistory.map((m) => ({
                role: m.sender === 'user' ? 'user' : 'assistant',
                content: m.text,
              })),
              { role: 'user', content: params.prompt },
            ],
          }),
          signal: AbortSignal.timeout(12000),
        });
        if (res.ok) {
          const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
          const replyText = json.choices?.[0]?.message?.content?.trim();
          if (replyText) {
            const parsed = parseStructuredReply(replyText, params.prompt, params.routeMinutes, currentTimeHHMM);
            return { ...parsed, provider: 'OpenAI GPT' };
          }
        }
      } catch {
        // Fallback below
      }
    } else {
      const claudeEndpoint = isNative ? 'https://api.anthropic.com/v1/messages' : '/api/claude';
      try {
        const res = await fetch(claudeEndpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
            'anthropic-dangerous-direct-browser-access': 'true',
          },
          body: JSON.stringify({
            model: 'claude-haiku-5-5',
            max_tokens: 500,
            system: systemPrompt,
            messages: [
              ...recentHistory.map((m) => ({
                role: m.sender === 'user' ? 'user' : 'assistant',
                content: m.text,
              })),
              { role: 'user', content: params.prompt },
            ],
          }),
          signal: AbortSignal.timeout(12000),
        });
        if (res.ok) {
          const json = (await res.json()) as {
            content?: { type?: string; text?: string }[];
          };
          const replyText = json.content?.find((c) => c.type === 'text')?.text?.trim();
          if (replyText) {
            const parsed = parseStructuredReply(replyText, params.prompt, params.routeMinutes, currentTimeHHMM);
            return { ...parsed, provider: 'Claude Haiku 5.5' };
          }
        }
      } catch {
        // Fallback below
      }
    }
  }

  // 3. Живий безкоштовний ШІ без ключа (/api/ai-free -> text.pollinations.ai) для відповідей на будь-які питання
  try {
    const freeEndpoint = isNative ? 'https://text.pollinations.ai/' : '/api/ai-free';
    const freeHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
    if (!isNative && params.supabaseAccessToken) {
      freeHeaders['x-supabase-token'] = params.supabaseAccessToken;
    }
    const res = await fetch(freeEndpoint, {
      method: 'POST',
      headers: freeHeaders,
      body: JSON.stringify({
        model: 'openai',
        messages: [
          { role: 'system', content: systemPrompt },
          ...recentHistory.map((m) => ({
            role: m.sender === 'user' ? 'user' : 'assistant',
            content: m.text,
          })),
          { role: 'user', content: params.prompt },
        ],
      }),
      signal: AbortSignal.timeout(14000),
    });
    if (res.ok) {
      const replyText = (await res.text()).trim();
      if (replyText) {
        const parsed = parseStructuredReply(replyText, params.prompt, params.routeMinutes, currentTimeHHMM);
        return { ...parsed, provider: 'Free AI' };
      }
    }
  } catch {
    // Офлайн-фолбек нижче
  }

  // 4. Офлайн-помічник (відповідає осмислено і ставить будильник ТІЛЬКИ за реальною командою)
  return buildLocalConversationalReply({ ...params, currentTimeHHMM });
}

function buildLocalConversationalReply(params: {
  prompt: string;
  regionName: string;
  currentTimeHHMM: string;
  temperatureLabel: string;
  isAlertActive: boolean;
  routeMinutes: number;
}): AiReply {
  const lower = params.prompt.toLowerCase();
  const intent = detectLocalAlarmIntent(params.prompt, params.routeMinutes, params.currentTimeHHMM);

  if (intent) {
    if (intent.action.type === 'delete') {
      return {
        text: `Добре, видалив будильник на ${intent.action.time}.`,
        action: intent.action,
        provider: 'Local Assistant',
      };
    }
    if (intent.action.type === 'toggle') {
      return {
        text: `Змінив стан будильника на ${intent.action.time}.`,
        chip: intent.chip,
        action: intent.action,
        provider: 'Local Assistant',
      };
    }
    return {
      text: `Поставив будильник на ${intent.action.time} (${params.regionName}). Можеш натиснути на картку нижче, щоб перевірити.`,
      chip: intent.chip,
      action: intent.action,
      provider: 'Local Assistant',
    };
  }

  if (lower.includes('погод') || lower.includes('температур') || lower.includes('дощ')) {
    return {
      text: `Зараз у районі «${params.regionName}» температура ${params.temperatureLabel}. Можу навести розумний будильник з урахуванням дощу або морозу.`,
      provider: 'Local Assistant',
    };
  }

  if (lower.includes('триво') || lower.includes('тревог')) {
    return {
      text: `Поточний статус по регіону «${params.regionName}»: ${params.isAlertActive ? '🚨 активна тривога' : '✓ зараз спокійно'}.`,
      provider: 'Local Assistant',
    };
  }

  if (lower.includes('маршрут') || lower.includes('дорог') || lower.includes('виходити')) {
    const leaveMinutes = 8 * 60 + 30 - params.routeMinutes;
    const hh = String(Math.floor(leaveMinutes / 60)).padStart(2, '0');
    const mm = String(leaveMinutes % 60).padStart(2, '0');
    return {
      text: `Дорога з «${params.regionName}» до ЖДТУ зараз займає ~${params.routeMinutes} хв. Щоб встигнути на 08:30, краще виходити о ${hh}:${mm}.`,
      provider: 'Local Assistant',
    };
  }

  if (/(що ти вмієш|что ты умеешь|what can you do|допомога|help|можливост)/i.test(lower)) {
    return {
      text: 'Я ШІ-помічник AlarmAlert. Можу ставити, вмикати, вимикати й видаляти будильники (включно з «через 2 хвилини»), додавати умови перенесення при тривозі, дощі чи морозі, перевіряти статус тривоги й погоди у вашій області та підказати, о котрій виходити на пари до ЖДТУ.',
      provider: 'Local Assistant',
    };
  }

  if (/(привіт|привет|hello|hi|вітаю|здарова|розумієш|понимаешь)/i.test(lower)) {
    return {
      text: 'Так, чудово тебе розумію! Допомагаю з будильниками, умовами тривоги/погоди та часом виходу на пари — просто скажи, наприклад, «постав будильник на 07:45».',
      provider: 'Local Assistant',
    };
  }

  return {
    text: 'Я спеціалізований помічник AlarmAlert і відповідаю лише за будильники, повітряні тривоги, погоду та маршрут до пар. Скажи, наприклад: «постав будильник на 07:30 якщо дощ» або «чи є зараз тривога?».',
    provider: 'Local Assistant',
  };
}
