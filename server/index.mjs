import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const PORT = Number(process.env.PORT || 7860);
const LLM_BASE_URL = (process.env.LLM_BASE_URL || 'https://api-inference.modelscope.cn/v1').replace(/\/$/, '');
const LLM_API_KEY = (process.env.LLM_API_KEY || '').trim();
const LLM_MODEL = process.env.LLM_MODEL || 'Qwen/Qwen2.5-72B-Instruct';
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX = Number(process.env.RATE_LIMIT_MAX || 30);
const ipBuckets = new Map();

function checkRateLimit(req) {
  const rawIp = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown')
    .split(',')[0]
    .trim();
  const now = Date.now();
  const bucket = ipBuckets.get(rawIp) || [];
  const fresh = bucket.filter((ts) => now - ts < RATE_WINDOW_MS);
  if (fresh.length >= RATE_LIMIT_MAX) {
    ipBuckets.set(rawIp, fresh);
    const retryAfterSec = Math.max(1, Math.ceil((RATE_WINDOW_MS - (now - fresh[0])) / 1000));
    return { allowed: false, retryAfterSec };
  }
  fresh.push(now);
  ipBuckets.set(rawIp, fresh);
  if (ipBuckets.size > 2000) {
    for (const [k, v] of ipBuckets.entries()) {
      if (v.every((ts) => now - ts >= RATE_WINDOW_MS)) ipBuckets.delete(k);
    }
  }
  return { allowed: true, retryAfterSec: 0 };
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
};

function sendJson(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function readBody(req, maxBytes = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  if (urlPath === '/api/health' && req.method === 'GET') {
    sendJson(res, 200, {
      ok: true,
      app: 'alibi-fracture',
      version: '2.0.0',
      rateLimitEnabled: true,
      serverLlmAvailable: Boolean(LLM_API_KEY),
      model: LLM_API_KEY ? LLM_MODEL : null,
    });
    return;
  }

  if (urlPath === '/api/interrogate' && req.method === 'POST') {
    if (!LLM_API_KEY) {
      sendJson(res, 503, { error: 'Server LLM_API_KEY not configured' });
      return;
    }
    const rl = checkRateLimit(req);
    if (!rl.allowed) {
      sendJson(res, 429, {
        error: `请求过于频繁，请 ${rl.retryAfterSec} 秒后再试（可先使用零 Key 本地引擎继续审讯）`,
        retryAfterSec: rl.retryAfterSec,
      });
      return;
    }
    try {
      const raw = await readBody(req);
      const { systemPrompt, userPrompt, history = [] } = JSON.parse(raw);
      const messages = [
        { role: 'system', content: String(systemPrompt || '').slice(0, 4000) },
        ...history.slice(-6).map((m) => ({
          role: m.role === 'assistant' ? 'assistant' : 'user',
          content: String(m.content || '').slice(0, 800),
        })),
        { role: 'user', content: String(userPrompt || '').slice(0, 1500) },
      ];

      const upstream = await fetch(`${LLM_BASE_URL}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${LLM_API_KEY}`,
        },
        body: JSON.stringify({
          model: LLM_MODEL,
          temperature: 0.65,
          max_tokens: 320,
          messages,
        }),
      });
      if (!upstream.ok) {
        sendJson(res, 502, { error: `Upstream HTTP ${upstream.status}` });
        return;
      }
      const data = await upstream.json();
      const content = data?.choices?.[0]?.message?.content || '';
      sendJson(res, 200, { content });
    } catch (err) {
      sendJson(res, 500, { error: err instanceof Error ? err.message : 'Interrogation error' });
    }
    return;
  }

  // Static file server with SPA fallback
  const safePath = path.normalize(urlPath).replace(/^(\.\.[/\\])+/, '');
  let filePath = path.join(DIST_DIR, safePath === '/' ? 'index.html' : safePath);
  if (!filePath.startsWith(DIST_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, 'index.html');
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[alibi-fracture] listening on http://0.0.0.0:${PORT} (live LLM: ${Boolean(LLM_API_KEY)})`);
});
