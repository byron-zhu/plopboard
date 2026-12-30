#!/usr/bin/env node
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DIR, FILE, load, update, isObj } from './lib/store.js';
import { chats, claudeAppDirs } from './lib/chats.js';
import { findClaude, signedIn, sortNotes } from './lib/sort.js';
import { review } from './lib/waiting.js';
import { phone } from './lib/phone.js';
import { pack } from './lib/helper.js';
import { clip, BUTTON } from './lib/clip.js';

const HOME = path.dirname(fileURLToPath(import.meta.url)), VERSION = JSON.parse(await fs.readFile(path.join(HOME, 'package.json'), 'utf8')).version, PAGE = path.join(HOME, process.env.PLOP_PAGE || 'index.html'), ICON = path.join(HOME, 'web/apple-touch-icon.png');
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
// A phone reaches the page over plain http at home, where browsers ignore this one header and complain about it.
const PLAIN = Object.fromEntries(Object.entries(HEAD).filter(([k]) => k !== 'cross-origin-opener-policy'));
const pageHead = (html, pics = '') => ({ 'content-security-policy': csp([...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`).join(' ')).replace('img-src', 'img-src' + pics) });
const send = (res, code, body, type = 'application/json', extra) => { res.writeHead(code, { ...(res.plain ? PLAIN : HEAD), ...extra, 'content-type': type + '; charset=utf-8' }); res.end(type === 'application/json' ? JSON.stringify(body) : body); };

const words = (l, n, max) => (Array.isArray(l) ? l : []).filter(x => typeof x === 'string').slice(0, n).map(x => x.slice(0, max));
let sorting = false, running = null, kept = null;
// Sorting uses the person's own Claude plan and opening starts an app, so a stuck page can never do either without end.
const limits = { sort: [[6, 6e4], [60, 36e5]], review: [[2, 6e4], [8, 36e5]], open: [[20, 6e4]], clip: [[60, 6e4]] }, used = { sort: [], review: [], open: [], clip: [] };
const allow = k => { const n = Date.now(), l = used[k] = used[k].filter(t => n - t < 36e5); if (limits[k].some(([max, ms]) => l.filter(t => n - t < ms).length >= max)) return false; l.push(n); return true; };
const fresh = k => !!k && Date.now() - k.at < 6e5;
const save = async (rev, data) => { const r = await update(cur => cur.rev === rev ? data : null); return r.saved ? { code: 200, body: { rev: r.rev } } : { code: 409, body: { rev: r.rev, data: r.data } }; };
async function body(req) {
  const parts = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > MAX) throw Object.assign(new Error('Too large'), { code: 413 }); parts.push(c); }
  try { return JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { throw Object.assign(new Error('Bad JSON'), { code: 400 }); }
}

// Opens a link with the app this computer uses for it. The page may only ask for a Claude or Codex conversation.
const CHAT = /^(claude:\/\/claude\.ai\/epitaxy\/local_[\w-]{8,80}|codex:\/\/threads\/[\w-]{8,80})$/;
const opener = link => process.env.PLOP_OPEN ? [process.env.PLOP_OPEN, [link]] : process.platform === 'darwin' ? ['open', [link]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', link]] : ['xdg-open', [link]];
const launch = link => new Promise(ok => {
  const c = spawn(...opener(link), { stdio: 'ignore', detached: process.platform !== 'win32', windowsHide: true }), t = setTimeout(() => ok(true), 4000);
  c.on('error', () => { clearTimeout(t); ok(false); }).on('exit', code => { clearTimeout(t); ok(code === 0); }).unref();
});

// What a phone may ask for. Opening apps on the computer and handing out the link stay with the computer.
const PHONE = ['/api/board', '/api/chats', '/api/sort', '/api/review'];
const GONE = '<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><title>Plopboard</title><body style="font:17px/1.6 -apple-system,sans-serif;max-width:24em;margin:20vh auto;padding:0 24px;color:#241a17;background:#faf6f1"><h1 style="font-size:26px;line-height:1.25">This link has stopped working</h1><p>Open Plopboard on your computer, choose <b>Use on your phone</b> and scan the new code.</p>';
const handler = away => async (req, res) => {
  res.plain = away;
  try {
    // Only this computer, only this page: other websites cannot read the board or your conversation titles. A phone needs the key from the code instead.
    const port = req.socket.localPort, hosts = away ? [req.headers.host] : [`127.0.0.1:${port}`, `localhost:${port}`];
    if (!req.headers.host || !hosts.includes(req.headers.host)) return send(res, 403, { error: 'Forbidden' });
    const url = new URL(req.url, 'http://localhost').pathname;
    if (away) {
      if (url === '/apple-touch-icon.png' && req.method === 'GET') { const pic = await fs.readFile(ICON); res.writeHead(200, { ...PLAIN, 'content-type': 'image/png' }); return res.end(pic); }
      if ((url === '/' || url.startsWith('/p/')) && req.method === 'GET') {
        if (!door.lets(url.slice(3))) return send(res, 404, GONE, 'text/html');
        const page = await fs.readFile(PAGE, 'utf8');
        return send(res, 200, page.replace('<html lang="en">', `<html lang="en" data-local data-phone data-v="${VERSION}">`).replace('</title>', '</title>\n<link rel="apple-touch-icon" href="/apple-touch-icon.png"><meta name="apple-mobile-web-app-title" content="Plopboard"><meta name="mobile-web-app-capable" content="yes">'), 'text/html', pageHead(page, " 'self'"));
      }
      if (!PHONE.includes(url)) return send(res, 404, { error: 'Not found' });
      if (!door.lets(req.headers['x-plop-key'])) return send(res, 403, { error: 'Forbidden' });
    }
    if (url === '/' && req.method === 'GET') {
      const page = await fs.readFile(PAGE, 'utf8');
      return send(res, 200, DEMO ? page : page.replace('<html lang="en">', `<html lang="en" data-local data-v="${VERSION}">`), 'text/html', pageHead(page));
    }
    if (!url.startsWith('/api/') || DEMO) return send(res, 404, { error: 'Not found' });
    const origin = req.headers.origin;
    // The browser button is the one other caller, and this is the one address it may use. An empty message only asks whether this is Plopboard.
    if (url === '/api/clip' && req.method === 'POST' && req.headers['x-plop'] === '1' && origin === BUTTON) {
      const b = await body(req);
      if (!isObj(b)) return send(res, 400, { error: 'Bad request' });
      if (!Object.keys(b).length) return send(res, 200, { plopboard: true, v: 2 });
      if (!allow('clip')) return send(res, 429, { error: 'Too many requests. Wait a minute.' });
      const r = await clip(b);
      return r ? send(res, 200, r) : send(res, 400, { error: 'Bad request' });
    }
    if (req.headers['x-plop'] !== '1' || (origin && !hosts.some(h => origin === 'http://' + h))) return send(res, 403, { error: 'Forbidden' });
    if (url === '/api/board' && req.method === 'GET') {
      const b = await load();
      return send(res, 200, b.rev && b.rev === req.headers['x-plop-rev'] ? { rev: b.rev } : b);
    }
    if (url === '/api/phone' && req.method === 'GET') return send(res, 200, await door.state());
    if (url === '/api/phone' && req.method === 'POST') {
      const b = await body(req);
      if (typeof b?.on !== 'boolean') return send(res, 400, { error: 'Bad request' });
      try { await door.set(b.on); } catch (e) { console.error(e.message); return send(res, 503, { error: 'Could not open the door' }); }
      return send(res, 200, await door.state());
    }
    if (url === '/api/board' && req.method === 'PUT') {
      const b = await body(req);
      if (!isObj(b) || typeof b.rev !== 'string' || !isObj(b.data) || !Array.isArray(b.data.tasks)) return send(res, 400, { error: 'Bad board' });
      const r = await save(b.rev, b.data);
      return send(res, r.code, r.body);
    }
    if (url === '/api/sort' && req.method === 'GET') {
      const there = f => fs.access(f).then(() => true, () => false), [claude, app, helper] = await Promise.all([AI && signedIn(), claudeAppDirs().then(l => Promise.all(l.map(there))).then(l => l.some(Boolean)), there(path.join(DIR, 'helper'))]);
      return send(res, 200, { claude, cli: AI && !!findClaude(), app, helper, busy: !!running || fresh(kept) });
    }
    if (url === '/api/sort' && req.method === 'POST') {
      const b = await body(req), notes = typeof b?.notes === 'string' ? b.notes.trim().slice(0, 4000) : '';
      if (!notes || !/^\d{4}-\d\d-\d\d$/.test(b.today) || isNaN(new Date(b.today))) return send(res, 400, { error: 'Bad notes' });
      if (!AI || sorting) return send(res, 503, { error: 'Not available' });
      if (!allow('sort')) return send(res, 429, { error: 'Too many requests. Wait a minute.' });
      sorting = true;
      try { return send(res, 200, { tasks: await sortNotes({ notes, today: b.today, projects: words(b.projects, 30, 40) }) }); }
      catch (e) { return send(res, 503, { error: e.message }); } finally { sorting = false; }
    }
    // Writes waiting chats up as tasks. The page names chats and a date; what text is read is decided here.
    // A page that was reloaded or closed meanwhile joins the work that is still going, or picks up the list it missed.
    if (url === '/api/review' && req.method === 'POST') {
      const b = await body(req);
      if (!Number.isFinite(b?.since) || b.since < 0) return send(res, 400, { error: 'Bad date' });
      if (!AI) return send(res, 503, { error: 'Not available' });
      if (fresh(kept) && kept.since <= b.since) { const r = kept.result; kept = null; return send(res, 200, r); }
      if (running && running.since > b.since) return send(res, 503, { error: 'Not available' });
      if (!running) {
        if (!allow('review')) return send(res, 429, { error: 'Too many requests. Wait a minute.' });
        const job = running = { since: b.since }; kept = null;
        job.done = review({ since: b.since, keys: words(b.keys, 200, 100), projects: words(b.projects, 30, 40) }).finally(() => { running = null; });
      }
      const job = running;
      try { const r = await job.done; if (res.destroyed) { if (!job.sent) kept = { since: job.since, result: r, at: Date.now() }; return; } job.sent = true; kept = null; return send(res, 200, r); }
      catch (e) { if (!res.destroyed) send(res, 503, { error: e.message, why: e.why || '' }); return; }
    }
    if (url === '/api/open' && req.method === 'POST') {
      const b = await body(req);
      if (typeof b?.url !== 'string' || !CHAT.test(b.url)) return send(res, 400, { error: 'Bad link' });
      if (!allow('open')) return send(res, 429, { error: 'Too many requests. Wait a minute.' });
      return await launch(b.url) ? send(res, 200, { ok: true }) : send(res, 503, { error: 'Could not open the app' });
    }
    // Hands the helper to the Claude app, which shows what it is and asks before it installs anything.
    if (url === '/api/helper' && req.method === 'POST') {
      if (!allow('open')) return send(res, 429, { error: 'Too many requests. Wait a minute.' });
      const file = await pack(path.join(DIR, 'Plopboard for Claude.mcpb'));
      return await launch(file) ? send(res, 200, { ok: true }) : send(res, 503, { error: 'Could not open the app' });
    }
    if (url === '/api/chats' && req.method === 'GET') return send(res, 200, await chats());
    send(res, 404, { error: 'Not found' });
  } catch (e) {
    // Details can hold folder names, so they stay in the terminal.
    const known = [400, 413].includes(e.code); if (!known) console.error(e);
    // The rest of an oversized upload is never read, so this connection must not be used again.
    if (!res.headersSent) send(res, known ? e.code : 500, { error: known ? e.message : 'Something went wrong' }, undefined, e.code === 413 ? { connection: 'close' } : {});
  }
};
const server = http.createServer(handler(false)), door = phone({ dir: DIR, first: PORT + 30, handle: handler(true) });
// The Mac app (mac/) starts this file with --app: it reads PLOP_URL, opens the browser itself, and closing its pipe stops the server.
const ready = port => console.log(`PLOP_URL http://localhost:${port}`);
// An older Plopboard may still be running after an update. The app then opens its own board beside it, on the same tasks, instead of showing the old one.
const isPlop = async (port, same) => { try { const t = await (await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(2000) })).text(); return t.includes('data-local') && t.includes('<title>Plopboard</title>') && (!same || t.includes(`data-v="${VERSION}"`)); } catch { return false; } };
let port = PORT;
if (APP) process.stdin.resume().on('end', () => process.exit(0)).on('error', () => process.exit(0));
server.on('error', async e => {
  if (APP && e.code === 'EADDRINUSE') {
    if (await isPlop(port, true)) return process.stdout.write(`PLOP_URL http://localhost:${port}\n`, () => process.exit(0));
    if (port < PORT + 20) return server.listen(++port, '127.0.0.1');
  }
  console.error(e.code !== 'EADDRINUSE' ? e.message : !DEMO && await isPlop(PORT) ? `Plopboard is already running at http://localhost:${PORT}` : `Port ${PORT} is busy. Try: node server.js --port ${PORT + 1}`); process.exit(1);
});
server.on('listening', () => {
  if (!DEMO) door.resume().catch(e => console.error(e.message));
  if (APP) return ready(server.address().port);
  const link = `http://localhost:${server.address().port}`;
  console.log(`Plopboard is running at ${link}${DEMO ? ' (demo, sample data only)' : `\nYour board is saved in ${FILE}`}\nPress Ctrl+C to stop.`);
  if (process.argv.includes('--no-open')) return;
  launch(link);
});
if (!(Number.isInteger(PORT) && PORT >= 0 && PORT < 65536)) { console.error('The port should be a number, such as --port 5000'); process.exit(1); }
server.listen(port, '127.0.0.1');
