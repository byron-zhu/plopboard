// Finds the Claude and Codex conversations saved on this computer.
// Read-only. Returns titles, folder names and times. Message text is never returned,
// except that a conversation with no title is named after its first request.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const ID = /^[\w-]{8,80}$/;
const home = os.homedir();
const ls = async d => { try { return await fs.readdir(d, { withFileTypes: true }); } catch { return []; } };
const parse = l => { try { return JSON.parse(l); } catch { return null; } };
const name = s => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 90);
const stamp = v => { const n = typeof v === 'number' ? (v < 1e12 ? v * 1000 : v) : Date.parse(v); return Number.isFinite(n) ? n : 0; };

export function command(cwd, run, win = process.platform === 'win32') {
  if (!cwd || /[\r\n\0]/.test(cwd)) return run;
  // cmd.exe and PowerShell expand % $ ` " inside quotes, so leave the folder out if it has any.
  if (win) return /["%$`]/.test(cwd) ? run : `cd "${cwd}"; ${run}`;
  return `cd '${cwd.replaceAll("'", "'\\''")}' && ${run}`;
}
const item = (app, id, title, cwd, at, url, run) => ({
  key: `${app}:${id}`, app, name: name(title) || 'Untitled', folder: cwd ? cwd.split(/[\\/]/).filter(Boolean).pop() || '' : '', at, url, cmd: run ? command(cwd, run) : ''
});

async function slice(file, bytes, end) {
  const h = await fs.open(file);
  try {
    const { size } = await h.stat(), n = Math.min(size, bytes), b = Buffer.alloc(n);
    await h.read(b, 0, n, end ? size - n : 0);
    const lines = b.toString('utf8').split('\n');
    if (n < size) end ? lines.shift() : lines.pop();
    return lines;
  } finally { await h.close(); }
}
const textOf = c => typeof c === 'string' ? c : Array.isArray(c) ? c.filter(x => x?.type === 'text' || x?.type === 'input_text').map(x => x.text).join(' ') : '';
const real = t => { t = name(t); return t && !/^(<|# AGENTS|# Context|Caveat:|This session is being continued)/.test(t) ? t : ''; };

// One small cache per file, so refreshing the list only re-reads what changed.
const cache = new Map();
async function cached(file, mtime, read) {
  const c = cache.get(file);
  if (c?.mtime === mtime) return c.v;
  let v = null; try { v = await read(); } catch {}
  cache.set(file, { mtime, v });
  return v;
}

function claudeAppDir() {
  if (process.env.PLOP_CLAUDE_APP) return process.env.PLOP_CLAUDE_APP;
  if (process.platform === 'darwin') return path.join(home, 'Library/Application Support/Claude');
  if (process.platform === 'win32') return path.join(process.env.APPDATA || path.join(home, 'AppData/Roaming'), 'Claude');
  return path.join(process.env.XDG_CONFIG_HOME || path.join(home, '.config'), 'Claude');
}
async function claude() {
  const out = [], known = new Set(), base = path.join(claudeAppDir(), 'claude-code-sessions');
  for (const a of await ls(base)) for (const b of a.isDirectory() ? await ls(path.join(base, a.name)) : []) {
    const dir = path.join(base, a.name, b.name);
    for (const f of b.isDirectory() ? await ls(dir) : []) {
      if (!/^local_[\w-]+\.json$/.test(f.name)) continue;
      const file = path.join(dir, f.name);
      try {
        const d = await cached(file, (await fs.stat(file)).mtimeMs, async () => {
          const o = JSON.parse(await fs.readFile(file, 'utf8'));
          return { id: o.sessionId, cli: [o.cliSessionId, ...(o.priorCliSessionIds || [])], title: o.title, cwd: o.originCwd || o.cwd, at: stamp(o.lastActivityAt || o.createdAt), old: o.isArchived };
        });
        if (!d) continue;
        d.cli.forEach(x => known.add(x));
        if (!d.old && ID.test(d.id)) out.push(item('Claude', d.id, d.title, d.cwd, d.at, 'claude://claude.ai/epitaxy/' + d.id, ''));
      } catch {}
    }
  }
  const root = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'), 'projects');
  for (const p of await ls(root)) for (const f of p.isDirectory() ? await ls(path.join(root, p.name)) : []) {
    const id = f.name.slice(0, -6);
    if (!f.name.endsWith('.jsonl') || !ID.test(id) || known.has(id)) continue;
    const file = path.join(root, p.name, f.name);
    try {
      const { mtimeMs } = await fs.stat(file);
      const d = await cached(file, mtimeMs, async () => {
        const head = (await slice(file, 131072)).map(parse).filter(Boolean), tail = (await slice(file, 131072, true)).map(parse).filter(Boolean);
        const all = [...head, ...tail], last = k => all.filter(o => o[k]).pop()?.[k];
        const first = head.find(o => o.type === 'user' && !o.isMeta && !o.isSidechain && real(textOf(o.message?.content)));
        return { from: last('entrypoint') || 'cli', cwd: head.find(o => o.cwd)?.cwd, title: last('customTitle') || last('aiTitle') || (first && real(textOf(first.message.content))) };
      });
      // Other entry points are scripts, or conversations deleted from the desktop app.
      if (d?.title && d.from === 'cli') out.push(item('Claude', id, d.title, d.cwd, mtimeMs, '', 'claude --resume ' + id));
    } catch {}
  }
  return out;
}

const codexItem = (id, title, cwd, at, cli) => item('Codex', id, title, cwd, at, cli ? '' : 'codex://threads/' + id, 'codex resume ' + id);
async function codexDb(root) {
  const file = (await ls(root)).map(f => f.name).filter(n => /^state_\d+\.sqlite$/.test(n)).sort((a, b) => parseInt(b.slice(6)) - parseInt(a.slice(6)))[0];
  if (!file) return null;
  let db;
  try {
    const { DatabaseSync } = await import('node:sqlite');
    db = new DatabaseSync(path.join(root, file), { readOnly: true });
    const cols = new Set(db.prepare('pragma table_info(threads)').all().map(c => c.name)), pick = c => cols.has(c) ? c : `null as ${c}`;
    const rows = db.prepare(`select id, title, cwd, updated_at, source, ${pick('archived')}, ${pick('name')} from threads where source in ('vscode','cli') order by updated_at desc limit 400`).all();
    return rows.filter(r => !r.archived && ID.test(r.id) && (r.name || r.title)).map(r => codexItem(r.id, r.name || r.title, r.cwd, stamp(r.updated_at), r.source === 'cli'));
  } catch { return null; } finally { try { db?.close(); } catch {} }
}
async function codexFiles(root) {
  const names = new Map(), files = [];
  try { for (const l of (await fs.readFile(path.join(root, 'session_index.jsonl'), 'utf8')).split('\n')) { const o = parse(l); if (o?.id) names.set(o.id, o.thread_name); } } catch {}
  const walk = async (d, n) => { for (const f of await ls(d)) f.isDirectory() ? n && await walk(path.join(d, f.name), n - 1) : /^rollout-.*\.jsonl$/.test(f.name) && files.push(path.join(d, f.name)); };
  await walk(path.join(root, 'sessions'), 3);
  const out = [];
  for (const file of files.sort((a, b) => path.basename(b).localeCompare(path.basename(a))).slice(0, 400)) try {
    const { mtimeMs } = await fs.stat(file);
    const d = await cached(file, mtimeMs, async () => {
      const all = (await slice(file, 262144)).map(parse).filter(Boolean), m = all.find(o => o.type === 'session_meta')?.payload;
      const u = all.find(o => o.payload?.type === 'message' && o.payload.role === 'user' && real(textOf(o.payload.content)));
      return m && { id: m.id, cwd: m.cwd, source: m.source, title: u && real(textOf(u.payload.content)) };
    });
    const title = d && (names.get(d.id) || d.title);
    if (title && ID.test(d.id) && ['vscode', 'cli', undefined].includes(d.source)) out.push(codexItem(d.id, title, d.cwd, mtimeMs, d.source === 'cli'));
  } catch {}
  return out;
}
async function codex() {
  const root = process.env.CODEX_HOME || path.join(home, '.codex');
  return await codexDb(root) ?? await codexFiles(root);
}

// To support another tool, write a function that returns a list of item(...) and add it here.
const TOOLS = [claude, codex];
export async function chats(limit = 300) {
  const all = (await Promise.all(TOOLS.map(t => t().catch(() => [])))).flat();
  return all.sort((a, b) => b.at - a.at).slice(0, limit);
}
