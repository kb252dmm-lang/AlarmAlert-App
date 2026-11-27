import legacy from '@vitejs/plugin-legacy';
import react from '@vitejs/plugin-react';
import https from 'node:https';
import { loadEnv, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const localEnv = loadEnv('development', process.cwd(), '');
const SERVER_OPENROUTER_KEY = (process.env.OPENROUTER_API_KEY || localEnv.OPENROUTER_API_KEY || '').trim();

let cachedAlertsBody: string | null = null;
let cachedAlertsAt = 0;

const rozkladHttpsAgent = new https.Agent({
  keepAlive: true,
  maxSockets: 2,
});

function alertsAndRozkladProxyPlugin(): Plugin {
  return {
    name: 'alarmalert-live-proxies',
    configureServer(server) {
      // 1. Кешований проксі Ubilling Air Alerts
      server.middlewares.use('/api/alerts', async (_req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        const now = Date.now();
        if (cachedAlertsBody && now - cachedAlertsAt < 20_000) {
          res.end(cachedAlertsBody);
          return;
        }
        try {
          const upstream = await fetch('https://ubilling.net.ua/aerialalerts/', {
            signal: AbortSignal.timeout(5000),
          });
          if (upstream.ok) {
            const text = await upstream.text();
            cachedAlertsBody = text;
            cachedAlertsAt = now;
            res.end(text);
            return;
          }
        } catch {
          // Upstream unreachable — fall through
        }
        if (cachedAlertsBody) {
          res.end(cachedAlertsBody);
          return;
        }
        res.end(JSON.stringify({ states: null, fallback: true }));
      });

      // 2. Same-origin reverse proxy для https://rozklad.ztu.edu.ua/schedule/*
      // Усуває блокування TLS-renegotiation у cross-origin iframe та зберігає першосторонні сесійні кукі PHPSESSID
      server.middlewares.use((req, res, next) => {
        const url = req.url ?? '';
        if (!url.startsWith('/schedule/')) {
          next();
          return;
        }

        const forwardHeaders: Record<string, string | string[]> = {
          host: 'rozklad.ztu.edu.ua',
          origin: 'https://rozklad.ztu.edu.ua',
          referer: 'https://rozklad.ztu.edu.ua/schedule/users/login',
          'accept-encoding': 'gzip, deflate',
        };

        const copyHeaderKeys = ['accept', 'accept-language', 'content-type', 'content-length', 'cookie', 'user-agent'];
        for (const key of copyHeaderKeys) {
          const val = req.headers[key];
          if (val !== undefined) {
            forwardHeaders[key] = val;
          }
        }

        const upstreamReq = https.request(
          {
            hostname: 'rozklad.ztu.edu.ua',
            port: 443,
            path: url,
            method: req.method ?? 'GET',
            headers: forwardHeaders,
            agent: rozkladHttpsAgent,
          },
          (upstreamRes) => {
            const outHeaders: Record<string, string | string[]> = {};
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
                const locStr = Array.isArray(v) ? v[0] : v;
                outHeaders[k] = locStr.replace(/^https?:\/\/rozklad\.ztu\.edu\.ua/i, '');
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

            res.writeHead(upstreamRes.statusCode ?? 200, outHeaders);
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
      });

      // 3. OpenRouteService Webhook Endpoint (/api/openroute)
      server.middlewares.use('/api/openroute', async (req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        try {
          const parsedUrl = new URL(req.url ?? '', 'http://localhost');
          let bodyPayload: {
            coordinates?: [number, number][];
            startCoords?: [number, number];
            endCoords?: [number, number];
            profile?: string;
            apiKey?: string;
          } = {};

          if (req.method === 'POST') {
            const rawBody = await new Promise<string>((resolve) => {
              let data = '';
              req.on('data', (chunk: Buffer) => {
                data += chunk.toString();
              });
              req.on('end', () => resolve(data));
            });
            if (rawBody.trim()) {
              bodyPayload = JSON.parse(rawBody) as typeof bodyPayload;
            }
          }

          const startParam = parsedUrl.searchParams.get('start');
          const endParam = parsedUrl.searchParams.get('end');
          const startCoords: [number, number] =
            bodyPayload.startCoords ??
            bodyPayload.coordinates?.[0] ??
            (startParam ? (startParam.split(',').map(Number) as [number, number]) : [28.6587, 50.2547]);
          const endCoords: [number, number] =
            bodyPayload.endCoords ??
            bodyPayload.coordinates?.[1] ??
            (endParam ? (endParam.split(',').map(Number) as [number, number]) : [28.6368, 50.2442]);
          const profile = bodyPayload.profile || parsedUrl.searchParams.get('profile') || 'foot-walking';
          const apiKey =
            bodyPayload.apiKey ||
            parsedUrl.searchParams.get('api_key') ||
            (typeof req.headers.authorization === 'string' ? req.headers.authorization : '');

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
            const osrmData = (await osrmRes.json()) as {
              routes?: { distance?: number; duration?: number; geometry?: { coordinates?: [number, number][] } }[];
            };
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
      });

      // 4. Anthropic Claude Haiku 5.5 proxy (/api/claude)
      server.middlewares.use('/api/claude', async (req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: 'Method not allowed' }));
          return;
        }
        try {
          const rawBody = await new Promise<string>((resolve) => {
            let data = '';
            req.on('data', (chunk: Buffer) => {
              data += chunk.toString();
            });
            req.on('end', () => resolve(data));
          });
          const apiKey = typeof req.headers['x-api-key'] === 'string' ? req.headers['x-api-key'] : '';
          const anthropicVersion =
            typeof req.headers['anthropic-version'] === 'string' ? req.headers['anthropic-version'] : '2023-06-01';

          const upstream = await fetch('https://api.anthropic.com/v1/messages', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-api-key': apiKey,
              'anthropic-version': anthropicVersion,
            },
            body: rawBody,
            signal: AbortSignal.timeout(10000),
          });
          res.statusCode = upstream.status;
          res.end(await upstream.text());
        } catch (err) {
          res.statusCode = 502;
          res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Claude proxy error' }));
        }
      });

      // 5. Безкоштовний ШІ без API-ключа (/api/ai-free -> text.pollinations.ai)
      server.middlewares.use('/api/ai-free', async (req, res) => {
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end('Method not allowed');
          return;
        }
        try {
          const rawBody = await new Promise<string>((resolve) => {
            let data = '';
            req.on('data', (chunk: Buffer) => {
              data += chunk.toString();
            });
            req.on('end', () => resolve(data));
          });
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
      });

      // 6. OpenAI Chat proxy (/api/openai-chat)
      server.middlewares.use('/api/openai-chat', async (req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: 'Method not allowed' }));
          return;
        }
        try {
          const rawBody = await new Promise<string>((resolve) => {
            let data = '';
            req.on('data', (chunk: Buffer) => {
              data += chunk.toString();
            });
            req.on('end', () => resolve(data));
          });
          const auth = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
          const upstream = await fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: auth,
            },
            body: rawBody,
            signal: AbortSignal.timeout(12000),
          });
          res.statusCode = upstream.status;
          res.end(await upstream.text());
        } catch (err) {
          res.statusCode = 502;
          res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'OpenAI proxy error' }));
        }
      });

      // 7. Голосове розпізнавання OpenAI gpt-4o-mini-transcribe (/api/transcribe)
      server.middlewares.use('/api/transcribe', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: 'Method not allowed' }));
          return;
        }
        const headers: Record<string, string | string[]> = {
          host: 'api.openai.com',
        };
        if (req.headers.authorization) headers.authorization = req.headers.authorization;
        if (req.headers['content-type']) headers['content-type'] = req.headers['content-type'];
        if (req.headers['content-length']) headers['content-length'] = req.headers['content-length'];

        const upstreamReq = https.request(
          {
            hostname: 'api.openai.com',
            port: 443,
            path: '/v1/audio/transcriptions',
            method: 'POST',
            headers,
          },
          (upstreamRes) => {
            res.writeHead(upstreamRes.statusCode ?? 200, {
              'Content-Type': upstreamRes.headers['content-type'] ?? 'application/json',
            });
            upstreamRes.pipe(res);
          },
        );
        upstreamReq.on('error', (err) => {
          if (!res.headersSent) {
            res.writeHead(502, { 'Content-Type': 'application/json' });
          }
          res.end(JSON.stringify({ error: err.message }));
        });
        req.pipe(upstreamReq);
      });

      // 8. OpenRouter Chat Haiku 5.5 proxy (/api/openrouter-chat)
      server.middlewares.use('/api/openrouter-chat', async (req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: 'Method not allowed' }));
          return;
        }
        try {
          const rawBody = await new Promise<string>((resolve) => {
            let data = '';
            req.on('data', (chunk: Buffer) => {
              data += chunk.toString();
            });
            req.on('end', () => resolve(data));
          });
          const clientAuth = typeof req.headers.authorization === 'string' ? req.headers.authorization.trim() : '';
          const auth = clientAuth || (SERVER_OPENROUTER_KEY ? `Bearer ${SERVER_OPENROUTER_KEY}` : '');
          if (!auth) {
            res.statusCode = 503;
            res.end(JSON.stringify({ error: 'OPENROUTER_API_KEY not configured' }));
            return;
          }
          const upstream = await fetch('https://openrouter.ai/api/v1/chat/completions', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: auth,
              'X-Title': 'AlarmAlert',
            },
            body: rawBody,
            signal: AbortSignal.timeout(15000),
          });
          res.statusCode = upstream.status;
          res.end(await upstream.text());
        } catch (err) {
          res.statusCode = 502;
          res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'OpenRouter chat error' }));
        }
      });

      // 9. OpenRouter Speech-to-Text gpt-4o-mini-transcribe proxy (/api/openrouter-transcribe)
      server.middlewares.use('/api/openrouter-transcribe', async (req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: 'Method not allowed' }));
          return;
        }
        try {
          const rawBody = await new Promise<string>((resolve) => {
            let data = '';
            req.on('data', (chunk: Buffer) => {
              data += chunk.toString();
            });
            req.on('end', () => resolve(data));
          });
          const clientAuth = typeof req.headers.authorization === 'string' ? req.headers.authorization.trim() : '';
          const auth = clientAuth || (SERVER_OPENROUTER_KEY ? `Bearer ${SERVER_OPENROUTER_KEY}` : '');
          if (!auth) {
            res.statusCode = 503;
            res.end(JSON.stringify({ error: 'OPENROUTER_API_KEY not configured' }));
            return;
          }
          const upstream = await fetch('https://openrouter.ai/api/v1/audio/transcriptions', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: auth,
              'X-Title': 'AlarmAlert',
            },
            body: rawBody,
            signal: AbortSignal.timeout(20000),
          });
          res.statusCode = upstream.status;
          res.end(await upstream.text());
        } catch (err) {
          res.statusCode = 502;
          res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'OpenRouter STT error' }));
        }
      });
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), legacy(), alertsAndRozkladProxyPlugin()],
  test: {
    environment: 'jsdom',
    setupFiles: './src/setupTests.ts',
    // Playwright e2e specs live in e2e/.
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
