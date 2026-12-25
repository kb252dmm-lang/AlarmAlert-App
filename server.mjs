import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.join(__dirname, 'dist');

// Завантаження локального .env (на Render змінні передаються автоматично через process.env)
function loadLocalEnv() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    const val = line.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
    if (key && !process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadLocalEnv();

const PORT = Number(process.env.PORT || 10000);
const OPENROUTER_API_KEY = (process.env.OPENROUTER_API_KEY || '').trim();
const ORS_API_KEY = (process.env.ORS_API_KEY || '').trim();
const KEEP_ALIVE_URL = (process.env.RENDER_EXTERNAL_URL || process.env.KEEP_ALIVE_URL || '').trim().replace(/\/$/, '');
const SUPABASE_URL = (process.env.VITE_SUPABASE_URL || 'https://ljpwhvbczlyqzhfqsgww.supabase.co').replace(/\/$/, '');
const SUPABASE_KEY = (
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_PqQ98sHMWPHMk87q8Exhzg_-a0zfzM-'
).trim();

const KEY_HASH_PATTERN = /^[a-f0-9]{64}$/;
const verifiedKeyCache = new Map();

async function verifyActiveAccessKeyHash(rawHash) {
  const keyHash = typeof rawHash === 'string' ? rawHash.trim().toLowerCase() : '';
  if (!KEY_HASH_PATTERN.test(keyHash)) return false;
  const cached = verifiedKeyCache.get(keyHash);
  const now = Date.now();
  if (cached && cached.expiresAt > now) {
    return cached.valid;
  }
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/alarm_vaults?select=id&key_hash=eq.${keyHash}&limit=1`,
      {
        method: 'GET',
        headers: {
          apikey: SUPABASE_KEY,
          'x-client-info': keyHash,
        },
        signal: AbortSignal.timeout(6000),
      },
    );
    if (!res.ok) return false;
    const rows = await res.json();
    const valid = Array.isArray(rows) && rows.length > 0 && Boolean(rows[0]?.id);
    verifiedKeyCache.set(keyHash, { valid, expiresAt: now + (valid ? 30_000 : 5_000) });
    return valid;
  } catch {
    return false;
  }
}

const rozkladAgent = new https.Agent({
  keepAlive: true,
  maxSockets: 2,
});

let cachedAlertsBody = null;
let cachedAlertsAt = 0;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
};

async function verifyActiveSupabaseSession(req) {
  const jwt = typeof req.headers['x-supabase-token'] === 'string' ? req.headers['x-supabase-token'].trim() : '';
  if (jwt.length > 20) {
    const cacheKey = `jwt:${jwt.slice(-24)}`;
    const cached = verifiedKeyCache.get(cacheKey);
    const now = Date.now();
    if (cached && cached.expiresAt > now) {
      return cached.valid;
    }
    try {
      const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
        method: 'GET',
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${jwt}`,
        },
        signal: AbortSignal.timeout(6000),
      });
      const valid = res.ok;
      verifiedKeyCache.set(cacheKey, { valid, expiresAt: now + (valid ? 30_000 : 5_000) });
      return valid;
    } catch {
      return false;
    }
  }
  return verifyActiveAccessKeyHash(req.headers['x-alarm-key-hash']);
}

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, x-api-key, anthropic-version, x-alarm-key-hash, x-supabase-token',
  );
}

function readRequestBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk.toString();
    });
    req.on('end', () => resolve(data));
  });
}

function serveStaticFile(reqPath, res) {
  const cleanPath = reqPath.split('?')[0];
  let filePath = path.join(DIST_DIR, cleanPath === '/' ? 'index.html' : cleanPath);

  if (!filePath.startsWith(DIST_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, 'index.html');
  }

  if (!fs.existsSync(filePath)) {
    res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Build not found. Run "npm run build" first.');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  res.writeHead(200, {
    'Content-Type': contentType,
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
  });
  fs.createReadStream(filePath).pipe(res);
}

async function handleAlerts(res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  const now = Date.now();
  if (cachedAlertsBody && now - cachedAlertsAt < 20_000) {
    res.end(cachedAlertsBody);
    return;
  }
  try {
    const upstream = await fetch('https://ubilling.net.ua/aerialalerts/', {
      signal: AbortSignal.timeout(6000),
    });
    if (upstream.ok) {
      const text = await upstream.text();
      cachedAlertsBody = text;
      cachedAlertsAt = now;
      res.end(text);
      return;
    }
  } catch {
    // fallback
  }
  if (cachedAlertsBody) {
    res.end(cachedAlertsBody);
    return;
  }
  res.end(JSON.stringify({ states: null, fallback: true }));
}

async function handleOpenRoute(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const parsedUrl = new URL(req.url || '', 'http://localhost');
    let bodyPayload = {};
    if (req.method === 'POST') {
      const rawBody = await readRequestBody(req);
      if (rawBody.trim()) bodyPayload = JSON.parse(rawBody);
    }

    const startParam = parsedUrl.searchParams.get('start');
    const endParam = parsedUrl.searchParams.get('end');
    const startCoords =
      bodyPayload.startCoords ||
      bodyPayload.coordinates?.[0] ||
      (startParam ? startParam.split(',').map(Number) : [28.6587, 50.2547]);
    const endCoords =
      bodyPayload.endCoords ||
      bodyPayload.coordinates?.[1] ||
      (endParam ? endParam.split(',').map(Number) : [28.6368, 50.2442]);
    const profile = bodyPayload.profile || parsedUrl.searchParams.get('profile') || 'foot-walking';
    const apiKey =
      bodyPayload.apiKey ||
      parsedUrl.searchParams.get('api_key') ||
      (typeof req.headers.authorization === 'string' ? req.headers.authorization : '') ||
      ORS_API_KEY;

    if (apiKey) {
      const orsRes = await fetch(`https://api.openrouteservice.org/v2/directions/${profile}/geojson`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: apiKey,
        },
        body: JSON.stringify({ coordinates: [startCoords, endCoords] }),
        signal: AbortSignal.timeout(7000),
      });
      if (orsRes.ok) {
        res.end(await orsRes.text());
        return;
      }
    }

    const osrmProfile = profile === 'driving-car' ? 'driving' : profile === 'cycling-regular' ? 'bike' : 'foot';
    const osrmRes = await fetch(
      `https://router.project-osrm.org/route/v1/${osrmProfile}/${startCoords[0]},${startCoords[1]};${endCoords[0]},${endCoords[1]}?overview=full&geometries=geojson`,
      { signal: AbortSignal.timeout(7000) },
    );
    if (osrmRes.ok) {
      const osrmData = await osrmRes.json();
      const first = osrmData.routes?.[0];
      if (first && typeof first.distance === 'number' && typeof first.duration === 'number') {
        res.end(
          JSON.stringify({
            source: 'OSRM OpenStreetMap',
            profile,
            distanceKm: Math.max(0.1, Number((first.distance / 1000).toFixed(1))),
            durationMin: Math.max(1, Math.round(first.duration / 60)),
            geometryCoords: first.geometry?.coordinates ?? [startCoords, endCoords],
          }),
        );
        return;
      }
    }
    res.statusCode = 502;
    res.end(JSON.stringify({ error: 'Routing upstream unavailable' }));
  } catch (err) {
    res.statusCode = 400;
    res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Invalid request' }));
  }
}

async function handleOpenRouterProxy(req, res, upstreamUrl, timeoutMs) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method not allowed' }));
    return;
  }
  const hasActiveKey = await verifyActiveSupabaseSession(req);
  if (!hasActiveKey) {
    res.statusCode = 403;
    res.end(JSON.stringify({ error: 'Увійдіть в обліковий запис Supabase для використання ШІ-бота.' }));
    return;
  }
  const clientAuth = typeof req.headers.authorization === 'string' ? req.headers.authorization.trim() : '';
  const effectiveAuth = clientAuth || (OPENROUTER_API_KEY ? `Bearer ${OPENROUTER_API_KEY}` : '');
  if (!effectiveAuth) {
    res.statusCode = 503;
    res.end(JSON.stringify({ error: 'OPENROUTER_API_KEY is not set on server' }));
    return;
  }

  try {
    const rawBody = await readRequestBody(req);
    const upstream = await fetch(upstreamUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: effectiveAuth,
        'X-Title': 'AlarmAlert',
      },
      body: rawBody,
      signal: AbortSignal.timeout(timeoutMs),
    });
    res.statusCode = upstream.status;
    res.end(await upstream.text());
  } catch (err) {
    res.statusCode = 502;
    res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'OpenRouter proxy error' }));
  }
}

async function handleFreeAi(req, res) {
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end('Method not allowed');
    return;
  }
  const hasActiveKey = await verifyActiveSupabaseSession(req);
  if (!hasActiveKey) {
    res.statusCode = 403;
    res.end('Увійдіть в обліковий запис Supabase для використання ШІ-бота.');
    return;
  }
  try {
    const rawBody = await readRequestBody(req);
    const upstream = await fetch('https://text.pollinations.ai/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: rawBody,
      signal: AbortSignal.timeout(14000),
    });
    res.statusCode = upstream.status;
    res.end(await upstream.text());
  } catch (err) {
    res.statusCode = 502;
    res.end(err instanceof Error ? err.message : 'Free AI error');
  }
}

function handleRozkladProxy(req, res) {
  const url = req.url || '/schedule/group/list';
  const forwardHeaders = {
    host: 'rozklad.ztu.edu.ua',
    origin: 'https://rozklad.ztu.edu.ua',
    referer: 'https://rozklad.ztu.edu.ua/schedule/users/login',
    'accept-encoding': 'gzip, deflate',
  };
  for (const key of ['accept', 'accept-language', 'content-type', 'content-length', 'cookie', 'user-agent']) {
    if (req.headers[key] !== undefined) forwardHeaders[key] = req.headers[key];
  }

  const upstreamReq = https.request(
    {
      hostname: 'rozklad.ztu.edu.ua',
      port: 443,
      path: url,
      method: req.method || 'GET',
      headers: forwardHeaders,
      agent: rozkladAgent,
    },
    (upstreamRes) => {
      const outHeaders = {};
      for (const [k, v] of Object.entries(upstreamRes.headers)) {
        if (v === undefined) continue;
        const lower = k.toLowerCase();
        if (
          lower === 'strict-transport-security' ||
          lower === 'x-frame-options' ||
          lower === 'content-security-policy' ||
          lower === 'transfer-encoding'
        ) {
          continue;
        }
        if (lower === 'location') {
          const loc = Array.isArray(v) ? v[0] : v;
          outHeaders[k] = loc.replace(/^https?:\/\/rozklad\.ztu\.edu\.ua/i, '');
          continue;
        }
        if (lower === 'set-cookie') {
          const cookies = Array.isArray(v) ? v : [v];
          outHeaders[k] = cookies.map((c) =>
            c
              .replace(/;\s*Secure/gi, '')
              .replace(/;\s*Domain=[^;]+/gi, '')
              .replace(/;\s*SameSite=[^;]+/gi, '; SameSite=Lax'),
          );
          continue;
        }
        outHeaders[k] = v;
      }
      res.writeHead(upstreamRes.statusCode || 200, outHeaders);
      upstreamRes.pipe(res);
    },
  );

  upstreamReq.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'text/html; charset=utf-8' });
    }
    res.end(
      '<!doctype html><html lang="uk"><body style="font-family:sans-serif;padding:24px;text-align:center;">' +
        '<p>Тимчасова затримка зʼєднання з rozklad.ztu.edu.ua.</p>' +
        '<button onclick="location.reload()" style="padding:8px 16px;border-radius:8px;border:0;background:#0099ff;color:#fff;cursor:pointer;">Оновити розклад</button>' +
        '</body></html>',
    );
  });

  req.pipe(upstreamReq);
}

const server = http.createServer((req, res) => {
  const url = req.url || '/';
  const pathname = url.split('?')[0];
  setCorsHeaders(res);

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(
      JSON.stringify({
        ok: true,
        service: 'alarmalert-server',
        uptimeSec: Math.round(process.uptime()),
        aiConfigured: Boolean(OPENROUTER_API_KEY),
      }),
    );
    return;
  }

  if (pathname === '/api/alerts') {
    void handleAlerts(res);
    return;
  }
  if (pathname === '/api/openrouter-chat') {
    void handleOpenRouterProxy(req, res, 'https://openrouter.ai/api/v1/chat/completions', 15000);
    return;
  }
  if (pathname === '/api/openrouter-transcribe') {
    void handleOpenRouterProxy(req, res, 'https://openrouter.ai/api/v1/audio/transcriptions', 20000);
    return;
  }
  if (pathname === '/api/openroute') {
    void handleOpenRoute(req, res);
    return;
  }
  if (pathname === '/api/ai-free') {
    void handleFreeAi(req, res);
    return;
  }
  if (pathname.startsWith('/schedule/')) {
    handleRozkladProxy(req, res);
    return;
  }

  serveStaticFile(url, res);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[AlarmAlert] Server listening on http://0.0.0.0:${PORT}`);

  // Вбудований скрипт анти-сну для Render Free Tier (пінг /health кожні 10 хвилин)
  if (KEEP_ALIVE_URL) {
    const pingUrl = `${KEEP_ALIVE_URL}/health`;
    console.log(`[Keep-Alive] Self-ping enabled every 10 min -> ${pingUrl}`);
    setInterval(() => {
      fetch(pingUrl, { signal: AbortSignal.timeout(8000) })
        .then((r) => console.log(`[Keep-Alive] ${new Date().toISOString()} -> HTTP ${r.status}`))
        .catch((e) => console.warn(`[Keep-Alive] Ping failed: ${e.message}`));
    }, 10 * 60 * 1000);
  }
});
