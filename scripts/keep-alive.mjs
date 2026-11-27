// Автономний keep-alive скрипт для підтримки Render-сервера активним (пінг кожні 10 хв)
// Запуск: KEEP_ALIVE_URL=https://your-app.onrender.com node scripts/keep-alive.mjs

const targetBase = (process.env.KEEP_ALIVE_URL || process.argv[2] || '').trim().replace(/\/$/, '');
const intervalMs = Number(process.env.KEEP_ALIVE_INTERVAL_MS || 10 * 60 * 1000);

if (!targetBase) {
  console.error('Вкажіть URL Render-сервера: node scripts/keep-alive.mjs https://your-app.onrender.com');
  process.exit(1);
}

const healthUrl = `${targetBase}/health`;

async function ping() {
  try {
    const res = await fetch(healthUrl, { signal: AbortSignal.timeout(10000) });
    console.log(`[Keep-Alive] ${new Date().toISOString()} -> ${healthUrl} (HTTP ${res.status})`);
  } catch (err) {
    console.warn(`[Keep-Alive] ${new Date().toISOString()} -> Помилка: ${err instanceof Error ? err.message : err}`);
  }
}

void ping();
setInterval(() => void ping(), intervalMs);
