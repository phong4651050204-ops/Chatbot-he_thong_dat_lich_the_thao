'use strict';
// Server HTTP không cần thư viện ngoài (Node >= 18).
//   POST /api/chat            {sessionId, message}  → {reply, cards, booking, chips, mode}
//   POST /api/reset           {sessionId}
//   GET  /api/health
//   POST /api/courts/search   (REST cho giao diện của bạn dùng trực tiếp, không qua LLM)
//   POST /api/bookings        GET /api/bookings?phone=..&code=..   POST /api/bookings/cancel
//   Static: /public (trang demo + chat-widget.js)

const http = require('http');
const fs = require('fs');
const path = require('path');

// nạp .env đơn giản
try {
  for (const line of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !line.trim().startsWith('#') && m[2] && !(m[1] in process.env)) process.env[m[1]] = m[2];
  }
} catch { /* không có .env */ }

const { respond, provider } = require('./src/llm');
const { buildUi } = require('./src/ui');
const B = require('./src/booking');

const PORT = +process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };

// ---- session (lưu RAM; production nên dùng Redis) ----
const sessions = new Map();
function getSession(id) {
  let s = sessions.get(id);
  if (!s) {
    if (sessions.size > 5000) sessions.delete(sessions.keys().next().value);
    s = { history: [], mock: null, last: Date.now(), busy: false };
    sessions.set(id, s);
  }
  s.last = Date.now();
  return s;
}
setInterval(() => { const cut = Date.now() - 2 * 3600e3; for (const [k, v] of sessions) if (v.last < cut) sessions.delete(k); }, 10 * 60e3).unref();

// ---- rate limit đơn giản theo IP ----
const hits = new Map();
function limited(ip, max = 40) {
  const now = Date.now();
  let h = hits.get(ip);
  if (!h || h.reset < now) { h = { n: 0, reset: now + 60e3 }; hits.set(ip, h); }
  return ++h.n > max;
}

function send(res, code, body, headers = {}) {
  res.writeHead(code, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', ...headers });
  res.end(body);
}
const json = (res, code, obj) => send(res, code, JSON.stringify(obj), { 'content-type': 'application/json; charset=utf-8' });

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 20000) { reject(new Error('too large')); req.destroy(); } });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}

async function handleApi(req, res, url) {
  const ip = req.socket.remoteAddress || 'x';
  if (req.method === 'OPTIONS') return send(res, 204, '');
  if (url.pathname === '/api/health') return json(res, 200, { ok: true, mode: provider() });

  if (url.pathname === '/api/chat' && req.method === 'POST') {
    if (limited(ip)) return json(res, 429, { error: 'Bạn nhắn hơi nhanh, đợi một chút nhé.' });
    const body = await readBody(req);
    const message = String(body.message || '').trim().slice(0, 500);
    const id = String(body.sessionId || '').slice(0, 64);
    if (!message || !id) return json(res, 400, { error: 'Thiếu sessionId hoặc message' });
    const session = getSession(id);
    if (session.busy) return json(res, 409, { error: 'Mia đang trả lời tin nhắn trước, bạn đợi chút nhé.' });
    session.busy = true;
    try {
      const r = await respond(session, message);
      const ui = buildUi(r.events);
      return json(res, 200, { reply: r.text, cards: ui.cards, booking: ui.booking, chips: r.chips || [], mode: r.mode });
    } finally { session.busy = false; }
  }
  if (url.pathname === '/api/reset' && req.method === 'POST') {
    const body = await readBody(req);
    sessions.delete(String(body.sessionId || ''));
    return json(res, 200, { ok: true });
  }

  // REST trực tiếp cho giao diện đặt sân của bạn
  if (url.pathname === '/api/courts/search' && req.method === 'POST') return json(res, 200, B.searchCourts(await readBody(req)));
  if (url.pathname === '/api/bookings' && req.method === 'POST') return json(res, 200, B.createBooking(await readBody(req)));
  if (url.pathname === '/api/bookings' && req.method === 'GET') return json(res, 200, B.lookupBookings({ phone: url.searchParams.get('phone'), code: url.searchParams.get('code') }));
  if (url.pathname === '/api/bookings/cancel' && req.method === 'POST') return json(res, 200, B.cancelBooking(await readBody(req)));
  return json(res, 404, { error: 'Not found' });
}

function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/') rel = '/index.html';
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC + path.sep)) return send(res, 403, 'Forbidden');
  fs.readFile(file, (err, buf) => {
    if (err) return send(res, 404, 'Not found');
    send(res, 200, buf, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname.startsWith('/api/')) await handleApi(req, res, url);
    else serveStatic(req, res, url);
  } catch (e) {
    console.error('[server]', e.message);
    if (!res.headersSent) json(res, 500, { error: 'Lỗi hệ thống, vui lòng thử lại.' });
  }
});

if (require.main === module) {
  server.listen(PORT, () => {
    const mode = provider();
    console.log(`SportBook chatbot chạy tại http://localhost:${PORT}  (chế độ: ${mode}${mode === 'mock' ? ' - chưa có API key, đang dùng bộ hiểu ngôn ngữ demo' : ''})`);
  });
}
module.exports = { server };
