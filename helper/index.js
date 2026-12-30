// The Plopboard helper for the Claude app. It gives Claude one thing to do: put tasks on the board on this computer.
// Claude decides what to add when the person asks for it. Nothing on the board is read out to Claude.
// Speaks MCP over stdin and stdout, one JSON message per line.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { DIR, update, isObj } from '../lib/store.js';

const text = description => ({ type: 'string', description }), VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const TOOL = {
  name: 'add_to_plopboard', title: 'Add tasks to Plopboard',
  description: `Adds tasks to Plopboard, the person's to-do board on this computer. Use it when they ask to put something on Plopboard or on their board.
When they ask for the chats that wait for them, first look through their recent chats with your own past chats search. Choose only chats in which the last message leaves something for the person to do or decide. Leave out finished chats, plain questions that were answered, and optional extras. Then add one task per matter, each with the link of its chat. If you cannot search past chats, say so instead of guessing, and offer to add this chat.
If this runs on a schedule, nobody is there to answer: ask nothing, and add only chats that clearly wait and that you have the link of. Chats that are already on the board are skipped by themselves, so there is no need to keep track.
Only add what they asked for. Never make up a link: use the exact one the search gave you, or leave it out.`,
  inputSchema: { type: 'object', required: ['tasks'], properties: { tasks: { type: 'array', minItems: 1, maxItems: 40, items: { type: 'object', required: ['title'], properties: {
    title: text('What the person does, and to what. Starts with a verb, at most 8 words, in their language.'),
    note: text('The details needed to do it, in one or two plain sentences. Never a password or key.'),
    minutes: { type: 'integer', description: 'How long it takes the person, from 5 to 240.' },
    project: text('The client, product or part of life it belongs to, in one to three words. Leave out if unclear.'),
    priority: { type: 'integer', enum: [1, 2, 3], description: '1 only if urgent or important, 3 if nothing is lost by leaving it, otherwise 2.' },
    due: text('YYYY-MM-DD, only if there is a real deadline.'),
    someday: { type: 'boolean', description: 'true if it can wait without a date.' },
    chat_url: text('Link of the chat behind the task: https://claude.ai/chat/...'),
    chat_title: text('Title of that chat.'),
    chat_updated_at: text('When that chat last changed, as the search gave it.'),
  } } }, again: { type: 'boolean', description: 'true only if the person asks to add a chat again after it was skipped.' } } },
  annotations: { title: 'Add tasks to Plopboard', readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false }
};
const PROMPT = { name: 'waiting_chats', title: 'Put my waiting chats on Plopboard', description: 'Finds recent chats that wait for you and adds them as tasks.' };
const SAY = 'Look through my chats from the last two weeks, find the ones that are waiting for me, and put them on Plopboard with a link to each chat.';

const line = (s, n) => { s = (typeof s === 'string' ? s : '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trim() + '\u2026' : s; };
const pad = n => String(n).padStart(2, '0'), now = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(36).padStart(2, '0')).join('');
const real = d => /^\d{4}-\d\d-\d\d$/.test(d) && !isNaN(new Date(d + 'T12:00')) && new Date(d + 'T12:00Z').toISOString().startsWith(d);
const chat = u => { const m = /^https:\/\/claude\.ai\/chat\/([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})(?:[/?#]|$)/i.exec(typeof u === 'string' ? u.trim() : ''); return m ? 'https://claude.ai/chat/' + m[1].toLowerCase() : ''; };
const when = s => Date.parse(String(s || '').replace(/^(\d{4}-\d\d-\d\d) (\d)/, '$1T$2')) || 0;

async function add({ tasks, again }) {
  if (!Array.isArray(tasks) || !tasks.length) throw new Error('No tasks were given.');
  const added = [], skipped = [], badLinks = [];
  await update(({ data }) => {
    const s = data || {}; added.length = skipped.length = badLinks.length = 0;
    s.tasks ??= []; for (const k of ['wins', 'game', 'prefs', 'seen']) if (!isObj(s[k])) s[k] = {};
    const t0 = Date.now();
    tasks.slice(0, 40).forEach((x, i) => {
      const title = line(x?.title, 90); if (!title) return;
      const url = chat(x.chat_url), key = 'Link:' + url, on = url ? s.tasks.filter(t => (t.links || []).some(l => l.key === key)) : [];
      if (x.chat_url && !url) badLinks.push(title);
      if (on.some(t => t.status !== 'done')) return skipped.push([title, 'already on the board']);
      // A chat whose task was finished or deleted comes back only if the chat went on afterwards, or on request.
      const last = Math.max(Number(s.seen[key]) || 0, ...on.map(t => when(t.doneAt)));
      if (url && last && again !== true && !(when(x.chat_updated_at) > last)) return skipped.push([title, on.length ? 'already done' : 'taken off the board before']);
      if (!url && s.tasks.some(t => t.status !== 'done' && t.title === title)) return skipped.push([title, 'already on the board']);
      const min = Number.isFinite(+x.minutes) && +x.minutes ? Math.min(240, Math.max(5, Math.round(+x.minutes))) : 15;
      s.tasks.push({ id: uid(), at: now(new Date(t0 + i * 1000)), doneAt: '', title, note: line(x.note, 300), line: line(x.project, 40), due: real(x.due) ? x.due : '', min, tier: [1, 2, 3].includes(x.priority) ? x.priority : 2, status: x.someday === true ? 'later' : 'todo', start: '', pin: '',
        links: url ? [{ key, app: 'Claude', name: line(x.chat_title, 90) || title, url, cmd: '', folder: '' }] : [] });
      if (url) s.seen[key] = t0;
      added.push(title);
    });
    return added.length ? s : null;
  });
  return [added.length ? `Added ${added.length} to Plopboard: ${added.join('; ')}.` : 'Nothing new was added.', skipped.length ? `Skipped ${skipped.length}: ${skipped.map(([t, why]) => `${t} (${why})`).join('; ')}.` : '',
    badLinks.length ? `Added without a chat link, because the link was not a claude.ai chat: ${badLinks.join('; ')}.` : '', added.length ? 'They show up when the person opens Plopboard.' : ''].filter(Boolean).join('\n');
}

const answer = async ({ method, params }) => {
  if (method === 'initialize') {
    // Lets the board know that the helper is there, so it can stop offering it.
    await fs.mkdir(DIR, { recursive: true, mode: 0o700 }).then(() => fs.writeFile(path.join(DIR, 'helper'), now(new Date()) + '\n', { mode: 0o600 })).catch(() => {});
    return { protocolVersion: VERSIONS.includes(params?.protocolVersion) ? params.protocolVersion : VERSIONS[0], capabilities: { tools: {}, prompts: {} }, serverInfo: { name: 'plopboard', title: 'Plopboard', version: '1.0.0' } };
  }
  if (method === 'ping') return {};
  if (method === 'tools/list') return { tools: [TOOL] };
  if (method === 'prompts/list') return { prompts: [PROMPT] };
  if (method === 'prompts/get' && params?.name === PROMPT.name) return { description: PROMPT.description, messages: [{ role: 'user', content: { type: 'text', text: SAY } }] };
  if (method === 'tools/call' && params?.name === TOOL.name) {
    try { return { content: [{ type: 'text', text: await add(params.arguments || {}) }] }; }
    catch (e) { return { isError: true, content: [{ type: 'text', text: e.code ? 'Plopboard could not save this. The board file may be locked or the disk may be full.' : e.message }] }; }
  }
  throw Object.assign(new Error(/^(tools|prompts)\//.test(method) ? 'Unknown name' : 'Method not found'), { code: /^(tools|prompts)\//.test(method) ? -32602 : -32601 });
};
const send = m => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');
createInterface({ input: process.stdin }).on('line', async l => {
  if (!l.trim()) return;
  let m; try { m = JSON.parse(l); } catch { return send({ id: null, error: { code: -32700, message: 'Parse error' } }); }
  if (!isObj(m) || m.id === undefined || m.id === null || typeof m.method !== 'string') return;
  try { send({ id: m.id, result: await answer(m) }); } catch (e) { send({ id: m.id, error: { code: Number.isInteger(e.code) ? e.code : -32603, message: Number.isInteger(e.code) ? e.message : 'Internal error' } }); }
});
