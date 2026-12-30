// Takes in one chat from the browser button (button/). The button can add a chat, reword or take back what it added, and nothing else. It is told the names of the projects, so the person can pick one, and never what the tasks are.
import { update, isObj } from './store.js';

export const BUTTON = 'chrome-extension://hmjokgojflhbldbgpeofdapcngmddhej';
// Chats inside a project or a GPT have a longer address, so a ChatGPT chat is known by its last part.
const SITES = [
  [/^https:\/\/claude\.ai\/chat\/([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})(?:[/?#]|$)/i, 'Claude', m => 'https://claude.ai/chat/' + m[1].toLowerCase()],
  [/^https:\/\/claude\.ai\/code\/(session_[\w-]{8,64})(?:[/?#]|$)/, 'Claude', m => 'https://claude.ai/code/' + m[1]],
  [/^https:\/\/chatgpt\.com\/((?:g\/[\w-]{3,160}\/)?c\/([\w-]{16,64}))(?:[/?#]|$)/, 'ChatGPT', m => 'https://chatgpt.com/' + m[1]]
];
const find = u => { for (const [re, app, link] of SITES) { const m = re.exec(typeof u === 'string' ? u : ''); if (m) return { app, url: link(m) }; } return null; };
const last = u => String(u || '').split(/[?#]/)[0].split('/').pop();
const line = (s, n) => { s = (typeof s === 'string' ? s : '').replace(/\s+/g, ' ').trim(); const c = [...s]; return c.length > n ? c.slice(0, n - 1).join('').trim() + '\u2026' : s; };
const pad = n => String(n).padStart(2, '0'), now = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(36).padStart(2, '0')).join('');

// The projects as the page shows them. The lines that start with flat and guess are the ones in index.html, and a test keeps them equal.
const flat=l=>l.normalize('NFKC').toLowerCase().replace(/[\s\-_.·/]+/g,''),kin=(a,b)=>{const x=flat(a),y=flat(b),z=y.slice(x.length);return x===y||x.length>1&&y.startsWith(x)&&(/^(app|site|website|project|repo)$/.test(z)||/[a-z\d]$/.test(x)&&/^[\u3400-\u9fff]{1,4}$/.test(z))};
export function places({ tasks = [], prefs } = {}) {
  const N = isObj(prefs?.names) ? prefs.names : {}, H = [...new Set(Object.values(N))], to = new Map(), tag = l => flat(l) || l;
  for (const n of [...new Set(tasks.map(t => t.line).filter(l => l && typeof l === 'string'))].sort((a, b) => flat(a).length - flat(b).length)) {
    let h = Object.hasOwn(N, tag(n)) ? N[tag(n)] : H.find(h => kin(h, n)); if (!h) H.push(h = n); to.set(n, h);
  }
  return to;
}
// A project whose name is in the title of the chat. The longest name wins. Latin names count as whole words only, so "OAK" is not in "oakland".
const guess=(text,to)=>{const t=String(text||'').normalize('NFKC').toLowerCase(),f=flat(t);let best='',size=1;for(const [n,h] of to)for(const name of [n,h]){const w=name.normalize('NFKC').toLowerCase().split(/[\s\-_.·/]+/).filter(Boolean),k=flat(name).length;if(k<=size)continue;if(/[\u3040-\u9fff\uac00-\ud7af]/.test(name)?f.includes(flat(name)):w.length&&new RegExp('(?<![\\p{Script=Latin}\\d])'+w.map(x=>x.replace(/[^\p{L}\d]/gu,'\\$&')).join('[\\s\\-_.·/]*')+'(?![\\p{Script=Latin}\\d])','u').test(t)){best=h;size=k}}return best};
export { guess };

const mine = new Map(); // What the button added lately. Only these can be reworded or taken back.
const KEEP = 6e5;

export async function clip(b) {
  for (const [id, x] of mine) if (Date.now() - x.at > KEEP) mine.delete(id);
  if (b.id !== undefined) {
    const x = mine.get(b.id), title = line(b.title, 140), pick = typeof b.project === 'string'; let project = '', projects = []; if (!x || !b.undo && !title && !pick) return null;
    await update(({ data }) => {
      const t = data?.tasks.find(t => t.id === b.id); if (!t) return null;
      if (!b.undo) {
        const to = places(data); if (title) t.title = title;
        // Once the person picked a project, new words do not move the task any more.
        if (pick) {
          // An empty name takes the task out of its project. A new name starts one, unless it only spells an old one differently.
          const n = line(b.project, 40), tag = l => flat(l) || l, old = [...new Set(to.values())].find(l => tag(l) === tag(n));
          if (n && !old) { if (!isObj(data.prefs)) data.prefs = {}; data.prefs.names = { ...data.prefs.names, [tag(n)]: n }; }
          t.line = n && (old || n); t.kept = 1; x.picked = true;
        } else if (!pick && !x.picked && !t.line) t.line = guess(title, to);
        project = to.get(t.line) || t.line; projects = [...new Set([...to.values(), project])].filter(Boolean).sort((a, b) => a.localeCompare(b)); return data;
      }
      data.tasks = data.tasks.filter(o => o !== t);
      if (isObj(data.seen)) { if (x.seen === undefined) delete data.seen[x.key]; else data.seen[x.key] = x.seen; }
      return data;
    });
    if (b.undo) mine.delete(b.id);
    return b.undo ? { ok: true } : { ok: true, project, projects };
  }
  const c = find(b.url); if (!c) return null;
  const key = 'Link:' + c.url, title = line(b.title, 140) || c.app + ' chat', slug = /\/g\/g-p-[\da-z]+-([\w-]+)\//i.exec(c.url)?.[1] || ''; let id = '', seen, project = '', projects = [];
  await update(({ data }) => {
    const s = data || {}; s.tasks ??= []; for (const k of ['wins', 'game', 'prefs', 'seen']) if (!isObj(s[k])) s[k] = {};
    if (s.tasks.some(t => t.status !== 'done' && (t.links || []).some(l => l?.app === c.app && last(l.url) === last(c.url)))) return null;
    const to = places(s); projects = [...new Set(to.values())].sort((a, b) => a.localeCompare(b)); project = guess(slug, to) || guess(title, to);
    id = uid(); seen = s.seen[key]; s.seen[key] = Date.now();
    s.tasks.push({ id, at: now(new Date()), doneAt: '', title, note: '', line: project, due: '', min: 15, tier: 2, status: 'todo', start: '', pin: '', links: [{ key, app: c.app, name: line(b.title, 90) || c.app + ' chat', url: c.url, cmd: '', folder: '' }] });
    return s;
  });
  if (!id) return { there: true };
  mine.set(id, { key, seen, at: Date.now() });
  return { id, project, projects };
}
