# Mehmet Durmaz — Personal CV & AI Assistant

Scandinavian minimalist personal CV website featuring an integrated **Google Gemini 3.5 Flash** conversational assistant, single-source JSON content architecture (`data/cv.json`), and Express backend ready for Render deployment.

## Architecture
- **`public/`** — Editorial minimalist frontend (`Instrument Serif` + `Plus Jakarta Sans` + `JetBrains Mono`), interactive scroll ruler, dark/light theme support, and floating liquid-glass AI dock.
- **`server.js`** — Lightweight Express server serving static assets, `/healthz`, `/api/cv`, and rate-limited `POST /api/chat` backed by Gemini 3.5 Flash.
- **`data/cv.json`** — Single source of truth powering both the web UI and the AI assistant's system context.

## Local Setup
```bash
npm install
GEMINI_API_KEY=your_key_here npm start
```
