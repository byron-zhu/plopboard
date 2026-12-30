// Runs when the person presses the button. It reads the title and address of the open tab, never the chat itself, and sends them to Plopboard on this computer.
const $ = id => document.getElementById(id);
const FIRST = 4747, LAST = 4767; // Where the app listens: the first free one of these.
let at = 0, id = '', timer, sent = '';

const post = (port, body, more) => fetch(`http://localhost:${port}/api/clip`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-plop': '1' }, body: JSON.stringify(body), ...more });
const board = async () => {
  // With more than one Plopboard open, the newest one gets the chat.
  const found = await Promise.all(Array.from({ length: LAST - FIRST + 1 }, async (_, i) => {
    try { const r = await post(FIRST + i, {}, { signal: AbortSignal.timeout(2000) }); const x = r.ok ? await r.json() : {}; return x.plopboard ? { port: FIRST + i, v: x.v || 1 } : null; } catch { return null; }
  }));
  return found.filter(Boolean).sort((a, b) => b.v - a.v)[0]?.port || 0;
};
const NEW = '\n'; // Not a name anyone can type.
function list(projects, project) { $('s').replaceChildren(...['', ...projects].map(p => new Option(p || 'No project', p)), new Option('New project\u2026', NEW)); $('s').value = project; }
function show(head, text = '', { go, act, undo = false, name = false, plop = false, projects = [], project = '' } = {}) {
  $('h').textContent = head; $('t').textContent = text; $('t').hidden = !text; $('l').hidden = !name; $('b').hidden = !go; $('undo').hidden = !undo;
  $('m').hidden = !name; $('n').hidden = true; if (name) list(projects, project);
  $('go').textContent = go || ''; $('go').onclick = act; $('top').classList.toggle('in', plop);
}
const openBoard = { go: 'Open my board', act: async () => { await save(); 
  const home = `http://localhost:${at}/`, open = (await chrome.tabs.query({ url: 'http://localhost/*' }).catch(() => [])).find(t => t.url?.startsWith(home));
  if (open) { await chrome.tabs.update(open.id, { active: true }); await chrome.windows.update(open.windowId, { focused: true }); } else await chrome.tabs.create({ url: home });
  close();
 } };

const CHAT = /^https:\/\/(claude\.ai\/(chat\/[\da-f]{8}-|code\/session_)|chatgpt\.com\/(g\/[\w-]+\/)?c\/[\w-]{16,64}([/?#]|$))/i, SITE = /^https:\/\/(claude\.ai|chatgpt\.com)\//;
const nameOf = title => { const n = (title || '').replace(/^\(\d+\)\s*/, '').replace(/^ChatGPT\s*[-|–—:]\s*/i, '').replace(/\s*[-|–—\\]\s*(ChatGPT|Claude)$/i, '').trim(); return /^(ChatGPT|Claude|New chat)$/i.test(n) ? '' : n; };

async function run() {
  show('One moment');
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true }), url = tab?.url || '';
  if (!CHAT.test(url)) return SITE.test(url)
    ? show('No saved chat here yet', 'Open a chat, or send the first message of a new one. Then press the button again.')
    : show('This page is not a chat', 'Open a chat on chatgpt.com or claude.ai, then press the button again.');
  at = await board();
  if (!at) return show('Plopboard is not open', 'Open the newest Plopboard on this computer, then try again.', { go: 'Try again', act: start });
  const name = nameOf(tab.title), r = await post(at, { url, title: name });
  if (!r.ok) throw new Error(r.status);
  const x = await r.json();
  if (x.there) return show('Already on your board', '', openBoard);
  id = x.id; sent = $('i').value = name || (url.includes('claude.ai') ? 'Claude chat' : 'ChatGPT chat');
  show('On your board', '', { ...openBoard, undo: true, name: true, plop: true, projects: x.projects, project: x.project }); $('i').focus(); $('i').select();
}
const start = () => run().catch(() => show('That did not work', 'Nothing was added. Try again in a moment.', { go: 'Try again', act: start }));

// The words are saved while typing, so closing the popup never loses them.
async function save(more) {
  clearTimeout(timer); const title = $('i').value.trim(); if (!id || !title || title === sent) return;
  sent = title; try { const r = await post(at, { id, title }, more); if (!r.ok) throw 0; const { project } = await r.json(); if (project) $('s').value = project; } catch { sent = ''; }
}
$('i').oninput = e => { clearTimeout(timer); if (!e.isComposing) timer = setTimeout(save, 250); };
$('i').addEventListener('compositionend', () => { clearTimeout(timer); timer = setTimeout(save, 250); });
$('i').onkeydown = async e => { if (e.key === 'Enter' && !e.isComposing) { await save(); close(); } };
addEventListener('pagehide', () => { save({ keepalive: true }); add({ keepalive: true }); });
// Choosing a project saves it at once. A new one is saved with Enter, or on the way out.
const place = async (project, more) => { try { const r = await post(at, { id, project }, more); if (!r.ok) throw 0; $('h').textContent = 'On your board'; return await r.json(); } catch { $('h').textContent = 'The project was not saved'; } };
let was = '';
$('s').onfocus = () => { if ($('s').value !== NEW) was = $('s').value; };
$('s').onchange = () => { const on = $('s').value === NEW; $('n').hidden = !on; if (on) { $('np').value = ''; $('np').focus(); } else { was = $('s').value; place(was); } };
const add = async more => { const n = $('np').value.trim(); if (!id || $('n').hidden || !n) return; const r = await place(n, more); if (r && !more) { list(r.projects, r.project); was = r.project; $('n').hidden = true; } };
$('np').onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); add(); } };
$('np').onblur = () => { if (!$('np').value.trim()) { $('n').hidden = true; $('s').value = was; } else add(); };
$('undo').onclick = async () => {
  clearTimeout(timer); const gone = id; id = '';
  try { if (!(await post(at, { id: gone, undo: true })).ok) throw 0; show('Taken off your board'); }
  catch { id = gone; show('That did not work', 'It is still on your board. You can delete it there.', openBoard); }
};
start();
