// The board file, shared by the app and by the helper inside the Claude app, so neither can write over the other.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export const DIR = process.env.PLOP_HOME || path.join(os.homedir(), '.plopboard'), FILE = path.join(DIR, 'board.json');
export const isObj = o => !!o && typeof o === 'object' && !Array.isArray(o);
const board = raw => { try { const b = JSON.parse(raw); return isObj(b?.data) && Array.isArray(b.data.tasks) ? { rev: String(b.rev || ''), data: b.data } : null; } catch { return null; } };
const wait = ms => new Promise(r => setTimeout(r, ms));

const read = async () => {
  let raw; try { raw = await fs.readFile(FILE, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return { rev: '', data: null }; throw e; }
  const now = board(raw); if (now) return now;
  // The file is damaged. Set it aside and go back to the previous version, or to an empty board, so one bad file never locks anyone out.
  const old = await fs.readFile(FILE + '.bak', 'utf8').catch(() => ''), last = board(old);
  await fs.rename(FILE, FILE + '.damaged');
  if (!last) return { rev: '', data: null };
  await fs.writeFile(FILE, old, { mode: 0o600 });
  return last;
};
// A folder can only be made once, which makes it a lock. One left behind by a crash is cleared after a few seconds.
const LOCK = path.join(DIR, '.lock');
const alone = async work => {
  await fs.mkdir(DIR, { recursive: true, mode: 0o700 });
  for (;;) {
    try { await fs.mkdir(LOCK); break; } catch (e) {
      if (e.code !== 'EEXIST' && e.code !== 'EPERM') throw e;
      const s = await fs.stat(LOCK).catch(() => null);
      if (s && Date.now() - s.mtimeMs > 5000) await fs.rmdir(LOCK).catch(() => {}); else await wait(15);
    }
  }
  try { return await work(); } finally { await fs.rmdir(LOCK).catch(() => {}); }
};
let queue = Promise.resolve();
const turn = work => queue = queue.catch(() => {}).then(work);

export const load = () => turn(read);
// change gets the current board and returns the next one, or nothing to leave it as it is.
export const update = change => turn(() => alone(async () => {
  const cur = await read(), data = await change(cur);
  if (!data) return { saved: false, ...cur };
  const next = { rev: randomUUID(), data };
  if (cur.data) await fs.copyFile(FILE, FILE + '.bak');
  await fs.writeFile(FILE + '.tmp', JSON.stringify(next, null, 1), { mode: 0o600 });
  // On Windows a virus scanner can hold a fresh file for a moment.
  for (let i = 0; ; i++) try { await fs.rename(FILE + '.tmp', FILE); break; } catch (e) { if (i > 7 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e; await wait(60 * (i + 1)); }
  return { saved: true, ...next };
}));
