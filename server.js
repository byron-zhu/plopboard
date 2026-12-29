#!/usr/bin/env node
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chats } from './lib/chats.js';
import { findClaude, sortNotes } from './lib/sort.js';

const PAGE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'index.html');
const DIR = process.env.PLOP_HOME || path.join(os.homedir(), '.plopboard'), FILE = path.join(DIR, 'board.json');
const arg = k => { const i = process.argv.indexOf(k); return i < 0 ? '' : process.argv[i + 1] || ''; };
const PORT = Number(arg('--port') || process.env.PORT || 4747), DEMO = process.argv.includes('--demo'), AI = !process.argv.includes('--no-ai'), APP = process.argv.includes('--app');
const MAX = 5e6;

// Only the script this file ships with may run: the page's CSP carries its hash. Without a match (static files, errors) no script runs at all.
const csp = (script = "'none'") => `default-src 'none'; script-src ${script}; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;
const HEAD = {
  'content-security-policy': csp(), 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer',
  'cross-origin-resource-policy': 'same-origin', 'cross-origin-opener-policy': 'same-origin',
  'permissions-policy': 'microphone=(self), camera=(), geolocation=(), payment=(), usb=(), display-capture=()', 'cache-control': 'no-store'
};
const pageHead = html => ({ 'content-security-policy': csp([...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`).join(' ')) });
const send = (res, code, body, type = 'application/json', extra) => { res.writeHead(code, { ...HEAD, ...extra, 'content-type': type + '; charset=utf-8' }); res.end(type === 'application/json' ? JSON.stringify(body) : body); };

const isObj = o => !!o && typeof o === 'object' && !Array.isArray(o);
const board = raw => { try { const b = JSON.parse(raw); return isObj(b?.data) && Array.isArray(b.data.tasks) ? { rev: String(b.rev || ''), data: b.data } : null; } catch { return null; } };
const load = async () => {
  let raw; try { raw = await fs.readFile(FILE, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return { rev: '', data: null }; throw e; }
  const now = board(raw); if (now) return now;
  // The file is damaged. Set it aside and go back to the previous version, or to an empty board, so one bad file never locks anyone out.
  const old = await fs.readFile(FILE + '.bak', 'utf8').catch(() => ''), last = board(old);
  await fs.rename(FILE, FILE + '.damaged');
  if (!last) return { rev: '', data: null };
  await fs.writeFile(FILE, old, { mode: 0o600 });
  return last;
};
let queue = Promise.resolve(), sorting = false;
// Sorting uses the person's own Claude plan and opening starts an app, so a stuck page can never do either without end.
const limits = { sort: [[6, 6e4], [60, 36e5]], open: [[20, 6e4]] }, used = { sort: [], open: [] };
const allow = k => { const n = Date.now(), l = used[k] = used[k].filter(t => n - t < 36e5); if (limits[k].some(([max, ms]) => l.filter(t => n - t < ms).length >= max)) return false; l.push(n); return true; };
const save = (rev, data) => queue = queue.catch(() => {}).then(async () => {
  const cur = await load();
  if (cur.rev !== rev) return { code: 409, body: cur };
  const next = { rev: randomUUID(), data };
  await fs.mkdir(DIR, { recursive: true, mode: 0o700 });
  if (cur.data) await fs.copyFile(FILE, FILE + '.bak');
  await fs.writeFile(FILE + '.tmp', JSON.stringify(next, null, 1), { mode: 0o600 });
  await fs.rename(FILE + '.tmp', FILE);
  return { code: 200, body: { rev: next.rev } };
});
async function body(req) {
  const parts = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > MAX) throw Object.assign(new Error('Too large'), { code: 413 }); parts.push(c); }
  try { return JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { throw Object.assign(new Error('Bad JSON'), { code: 400 }); }
}

// Opens a link with the app this computer uses for it. The page may only ask for a Claude or Codex conversation.
const CHAT = /^(claude:\/\/claude\.ai\/epitaxy\/local_[\w-]{8,80}|codex:\/\/threads\/[\w-]{8,80})$/;
const opener = link => process.env.PLOP_OPEN ? [process.env.PLOP_OPEN, [link]] : process.platform === 'darwin' ? ['open', [link]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', link]] : ['xdg-open', [link]];
const launch = link => new Promise(ok => {
  const c = spawn(...opener(link), { stdio: 'ignore', detached: true }), t = setTimeout(() => ok(true), 4000);
  c.on('error', () => { clearTimeout(t); ok(false); }).on('exit', code => { clearTimeout(t); ok(code === 0); }).unref();
});

const server = http.createServer(async (req, res) => {
  try {
    // Only this computer, only this page: other websites cannot read the board or your conversation titles.
    const port = server.address().port, hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
    if (!hosts.includes(req.headers.host)) return send(res, 403, { error: 'Forbidden' });
    const url = new URL(req.url, 'http://localhost').pathname;
    if (url === '/' && req.method === 'GET') {
      const page = await fs.readFile(PAGE, 'utf8');
      return send(res, 200, DEMO ? page : page.replace('<html lang="en">', '<html lang="en" data-local>'), 'text/html', pageHead(page));
    }
    if (!url.startsWith('/api/') || DEMO) return send(res, 404, { error: 'Not found' });
    const origin = req.headers.origin;
    if (req.headers['x-plop'] !== '1' || (origin && !hosts.some(h => origin === 'http://' + h))) return send(res, 403, { error: 'Forbidden' });
    if (url === '/api/board' && req.method === 'GET') return send(res, 200, await (queue = queue.catch(() => {}).then(load)));
    if (url === '/api/board' && req.method === 'PUT') {
      const b = await body(req);
      if (!isObj(b) || typeof b.rev !== 'string' || !isObj(b.data) || !Array.isArray(b.data.tasks)) return send(res, 400, { error: 'Bad board' });
      const r = await save(b.rev, b.data);
      return send(res, r.code, r.body);
    }
    if (url === '/api/sort' && req.method === 'GET') return send(res, 200, { claude: AI && !!findClaude() });
    if (url === '/api/sort' && req.method === 'POST') {
      const b = await body(req), notes = typeof b?.notes === 'string' ? b.notes.trim().slice(0, 4000) : '';
      if (!notes || !/^\d{4}-\d\d-\d\d$/.test(b.today) || isNaN(new Date(b.today))) return send(res, 400, { error: 'Bad notes' });
      if (!AI || sorting) return send(res, 503, { error: 'Not available' });
      if (!allow('sort')) return send(res, 429, { error: 'Too many requests. Wait a minute.' });
      sorting = true;
      try { return send(res, 200, { tasks: await sortNotes({ notes, today: b.today, projects: (Array.isArray(b.projects) ? b.projects : []).filter(x => typeof x === 'string').slice(0, 30).map(x => x.slice(0, 40)) }) }); }
      catch (e) { return send(res, 503, { error: e.message }); } finally { sorting = false; }
    }
    if (url === '/api/open' && req.method === 'POST') {
      const b = await body(req);
      if (typeof b?.url !== 'string' || !CHAT.test(b.url)) return send(res, 400, { error: 'Bad link' });
      if (!allow('open')) return send(res, 429, { error: 'Too many requests. Wait a minute.' });
      return await launch(b.url) ? send(res, 200, { ok: true }) : send(res, 503, { error: 'Could not open the app' });
    }
    if (url === '/api/chats' && req.method === 'GET') return send(res, 200, await chats());
    send(res, 404, { error: 'Not found' });
  } catch (e) {
    // Details can hold folder names, so they stay in the terminal.
    const known = [400, 413].includes(e.code); if (!known) console.error(e);
    // The rest of an oversized upload is never read, so this connection must not be used again.
    if (!res.headersSent) send(res, known ? e.code : 500, { error: known ? e.message : 'Something went wrong' }, undefined, e.code === 413 ? { connection: 'close' } : {});
  }
});
// The Mac app (mac/) starts this file with --app: it reads PLOP_URL, opens the browser itself, and closing its pipe stops the server.
const ready = port => console.log(`PLOP_URL http://localhost:${port}`);
const isPlop = async port => { try { const t = await (await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(2000) })).text(); return t.includes('data-local') && t.includes('<title>Plopboard</title>'); } catch { return false; } };
let port = PORT;
if (APP) process.stdin.resume().on('end', () => process.exit(0)).on('error', () => process.exit(0));
server.on('error', async e => {
  if (APP && e.code === 'EADDRINUSE') {
    if (await isPlop(port)) { ready(port); process.exit(0); }
    if (port < PORT + 20) return server.listen(++port, '127.0.0.1');
  }
  console.error(e.code !== 'EADDRINUSE' ? e.message : !DEMO && await isPlop(PORT) ? `Plopboard is already running at http://localhost:${PORT}` : `Port ${PORT} is busy. Try: node server.js --port ${PORT + 1}`); process.exit(1);
});
server.on('listening', () => {
  if (APP) return ready(server.address().port);
  const link = `http://localhost:${server.address().port}`;
  console.log(`Plopboard is running at ${link}${DEMO ? ' (demo, sample data only)' : `\nYour board is saved in ${FILE}`}\nPress Ctrl+C to stop.`);
  if (process.argv.includes('--no-open')) return;
  launch(link);
});
if (!(Number.isInteger(PORT) && PORT >= 0 && PORT < 65536)) { console.error('The port should be a number, such as --port 5000'); process.exit(1); }
server.listen(port, '127.0.0.1');
