const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// Load CV data (single source of truth for both UI and Gemini system prompt)
const CV_PATH = path.join(__dirname, 'data', 'cv.json');
function loadCvData() {
  return JSON.parse(fs.readFileSync(CV_PATH, 'utf8'));
}

// Resolve Gemini API key strictly on the server:
// 1. Render / production environment variable GEMINI_API_KEY
// 2. Local fallback to 'API KEYS.txt' line 1 first token (for local testing only; gitignored)
function resolveGeminiApiKey() {
  if (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim()) {
    return process.env.GEMINI_API_KEY.trim().split(/\s+/)[0];
  }
  const localKeysPath = path.join(__dirname, 'API KEYS.txt');
  if (fs.existsSync(localKeysPath)) {
    const lines = fs
      .readFileSync(localKeysPath, 'utf8')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length > 0) {
      return lines[0].split(/\s+/)[0];
    }
  }
  return null;
}

const GEMINI_MODELS = [
  process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  'gemini-3.5-flash',
  'gemini-3.7-flash',
  'gemini-3.8-flash',
  'gemini-3.1-flash-lite'
];

// Security headers & JSON parser
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
app.use(express.json({ limit: '16kb' }));

// Lightweight in-memory IP rate limiter for /api/chat (20 req / minute / IP)
const rateBuckets = new Map();
const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX_REQ = 20;

function rateLimitChat(req, res, next) {
  const ip =
    (req.headers['x-forwarded-for'] || '').toString().split(',')[0].trim() ||
    req.socket.remoteAddress ||
    'unknown';
  const now = Date.now();
  const entry = rateBuckets.get(ip);

  if (!entry || now - entry.start > RATE_WINDOW_MS) {
    rateBuckets.set(ip, { start: now, count: 1 });
    return next();
  }

  if (entry.count >= RATE_MAX_REQ) {
    return res.status(429).json({
      error: 'Too many messages right now. Please wait a moment and try again.'
    });
  }

  entry.count += 1;
  return next();
}

// Periodically prune expired rate-limit entries
setInterval(() => {
  const now = Date.now();
  for (const [ip, entry] of rateBuckets.entries()) {
    if (now - entry.start > RATE_WINDOW_MS) rateBuckets.delete(ip);
  }
}, RATE_WINDOW_MS).unref();

// Serve static frontend exclusively from ./public (no-cache on HTML/CSS/JS so updates apply immediately)
app.use(
  express.static(path.join(__dirname, 'public'), {
    setHeaders: (res, filePath) => {
      if (/\.(html|css|js)$/i.test(filePath)) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      } else {
        res.setHeader('Cache-Control', 'public, max-age=3600');
      }
    }
  })
);

// Health check endpoint for Render
app.get('/healthz', (_req, res) => {
  res.status(200).json({ ok: true, status: 'healthy' });
});

// Structured CV data endpoint
app.get('/api/cv', (_req, res) => {
  try {
    const cv = loadCvData();
    res.json(cv);
  } catch (_err) {
    res.status(500).json({ error: 'Failed to load CV data.' });
  }
});

function buildSystemInstruction(cv) {
  return [
    `You are the personal AI assistant embedded on ${cv.profile.name}'s CV website.`,
    `Your role is to help recruiters, engineers, instructors, and visitors learn about ${cv.profile.name}'s background, education, projects, technical stack, and contact links.`,
    '',
    'Rules:',
    '- Reply in the SAME language the user writes in (English if they ask in English, Turkish if they ask in Turkish).',
    '- Keep answers concise, crisp, warm, and factual (typically 2–5 sentences or clean bullet points). Do not use generic AI hype words or emojis.',
    '- Ground every factual claim strictly in the CV JSON below. Do not invent employers, degrees, phone numbers, or unverified metrics.',
    '- If asked about something not listed in the CV data, state transparently that it is not listed on the CV yet and invite them to reach out via GitHub or email.',
    '',
    '=== STRUCTURED CV DATA ===',
    JSON.stringify(cv, null, 2)
  ].join('\n');
}

async function callGeminiWithFallback(apiKey, systemText, contents) {
  let lastError = null;

  for (const model of GEMINI_MODELS) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 22000);

    try {
      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemText }]
          },
          contents,
          generationConfig: {
            temperature: 0.45,
            maxOutputTokens: 480
          }
        }),
        signal: controller.signal
      });

      clearTimeout(timer);
      const data = await resp.json().catch(() => ({}));

      if (!resp.ok) {
        const status = resp.status;
        lastError = new Error(data?.error?.message || `Gemini HTTP ${status}`);
        // Only try fallback model on 429 / 503 / 404
        if (status === 429 || status === 503 || status === 404) {
          continue;
        }
        throw lastError;
      }

      const replyText = (data?.candidates?.[0]?.content?.parts || [])
        .filter((p) => !p.thought)
        .map((p) => p.text || '')
        .join('')
        .trim();

      if (!replyText) {
        throw new Error('Empty model response.');
      }

      return { reply: replyText, model };
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
    }
  }

  throw lastError || new Error('Gemini request failed.');
}

app.post('/api/chat', rateLimitChat, async (req, res) => {
  const apiKey = resolveGeminiApiKey();
  if (!apiKey) {
    return res.status(503).json({
      error: 'AI assistant is not configured yet (missing GEMINI_API_KEY).'
    });
  }

  const rawMessage = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (!rawMessage) {
    return res.status(400).json({ error: 'Please enter a message.' });
  }
  if (rawMessage.length > 800) {
    return res.status(400).json({ error: 'Message is too long (max 800 characters).' });
  }

  // Sanitize optional conversation history (last 8 turns max)
  const rawHistory = Array.isArray(req.body?.history) ? req.body.history.slice(-8) : [];
  const contents = [];

  for (const turn of rawHistory) {
    if (!turn || typeof turn.text !== 'string') continue;
    const text = turn.text.trim().slice(0, 800);
    if (!text) continue;
    const role = turn.role === 'model' ? 'model' : 'user';
    contents.push({ role, parts: [{ text }] });
  }

  contents.push({ role: 'user', parts: [{ text: rawMessage }] });

  try {
    const cv = loadCvData();
    const systemText = buildSystemInstruction(cv);
    const result = await callGeminiWithFallback(apiKey, systemText, contents);
    return res.json({ reply: result.reply, model: result.model });
  } catch (err) {
    console.error('[chat-error]', err.message);
    return res.status(502).json({
      error: 'Unable to reach the AI assistant right now. Please try again in a moment.'
    });
  }
});

// SPA fallback to index.html
app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Mehmet Durmaz CV server listening on http://localhost:${PORT}`);
});
