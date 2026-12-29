import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { addresses } from '../lib/phone.js';
import { grid } from '../lib/qr.js';

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'plop-'));
const put = async (p, v) => { const f = path.join(root, p); await fs.mkdir(path.dirname(f), { recursive: true }); await fs.writeFile(f, typeof v === 'string' ? v : v.map(x => JSON.stringify(x)).join('\n') + '\n'); };
const fake = path.join(root, 'fake-claude');
const opened = path.join(root, 'opened'), opener = path.join(root, 'opener');
const env = { ...process.env, PLOP_CLAUDE: fake, PLOP_OPEN: opener, PLOP_HOME: path.join(root, 'board'), PLOP_CLAUDE_APP: path.join(root, 'app'), CLAUDE_CONFIG_DIR: path.join(root, 'claude'), CODEX_HOME: path.join(root, 'codex') };
const user = (text, x = {}) => ({ type: 'user', cwd: "/work/it's here", entrypoint: 'cli', message: { role: 'user', content: text }, ...x });

await put('app/claude-code-sessions/a/b/local_11111111-aaaa.json', JSON.stringify({ sessionId: 'local_11111111-aaaa', cliSessionId: 'cli-from-app', title: 'From the app', cwd: '/work/app', lastActivityAt: Date.now() }));
await put('app/claude-code-sessions/a/b/local_22222222-bbbb.json', JSON.stringify({ sessionId: 'local_22222222-bbbb', title: 'Archived', isArchived: true }));
await put('app/claude-code-sessions/a/b/local_33333333-cccc.json', '{broken');
await put('claude/projects/p/cli-from-app.jsonl', [user('Duplicate of the app one')]);
await put('claude/projects/p/terminal-one.jsonl', [user('<system-reminder>skip</system-reminder>'), user('Fix the flaky test please')]);
await put('claude/projects/p/terminal-two.jsonl', [user('hello'), { type: 'ai-title', aiTitle: 'Named by Claude' }]);
await put('claude/projects/p/script-run.jsonl', [user('From a script', { entrypoint: 'sdk-cli' })]);
const meta = (id, source) => ({ type: 'session_meta', payload: { id, cwd: '/work/codex', source } });
const ask = text => ({ type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text }] } });
await put('codex/sessions/2026/01/02/rollout-1.jsonl', [meta('codex-app-1', 'vscode'), ask('<environment_context>x'), ask('Speed up the build')]);
await put('codex/sessions/2026/01/02/rollout-2.jsonl', [meta('codex-cli-1', 'cli'), ask('Terminal job')]);
await put('codex/sessions/2026/01/02/rollout-3.jsonl', [meta('codex-sub-1', { subagent: 'x' }), ask('Hidden helper')]);

// Small programs for the tests. The shell line in between also works when Node.js is in a folder with a space in its name.
const program = async (file, js) => { await fs.writeFile(file + '.cjs', js); await fs.writeFile(file, `#!/bin/sh\nexec "${process.execPath}" "$0.cjs" "$@"\n`, { mode: 0o755 }); };

// Stands in for Claude Code: repeats what it was asked, or fails on request.
await program(fake, `let s='';process.stdin.on('data',c=>s+=c).on('end',()=>{if(s.includes('FAIL'))return process.exit(1);console.log(JSON.stringify({is_error:false,structured_output:{tasks:[{title:s,args:process.argv.slice(2)}]}}))})`);

await program(opener, `const u=process.argv[2];if(u.includes('missing-app'))process.exit(1);require('fs').appendFileSync(${JSON.stringify(opened)},u+'\\n')`);

const child = spawn(process.execPath, [new URL('../server.js', import.meta.url).pathname.replace(/%[0-9A-F]{2}(%[0-9A-F]{2})*/gi, decodeURIComponent), '--no-open', '--port', '4791'], { env });
await new Promise((ok, no) => { child.stdout.once('data', ok); child.once('exit', () => no(new Error('did not start'))); });
test.after(async () => { child.kill(); await fs.rm(root, { recursive: true, force: true }); });

const call = (p, { method = 'GET', headers = {}, body } = {}) => new Promise((ok, no) => {
  const r = http.request({ host: '127.0.0.1', port: 4791, path: p, method, headers: { host: 'localhost:4791', ...headers } }, res => { let s = ''; res.on('data', c => s += c); res.on('end', () => ok({ code: res.statusCode, headers: res.headers, text: s, json: () => JSON.parse(s) })); });
  r.on('error', no); r.end(body);
});
const me = { 'x-plop': '1' };

test('lists the right conversations with the right way to open them', async () => {
  const r = (await call('/api/chats', { headers: me })).json(), l = r.chats, by = n => l.find(c => c.name === n);
  assert.deepEqual(l.map(c => c.name).sort(), ['Fix the flaky test please', 'From the app', 'Named by Claude', 'Speed up the build', 'Terminal job']);
  assert.equal(by('From the app').url, 'claude://claude.ai/epitaxy/local_11111111-aaaa');
  assert.equal(by('Fix the flaky test please').url, '');
  if (process.platform !== 'win32') assert.equal(by('Fix the flaky test please').cmd, "cd '/work/it'\\''s here' && claude --resume terminal-one");
  assert.equal(by('Speed up the build').url, 'codex://threads/codex-app-1');
  assert.match(by('Terminal job').cmd, /codex resume codex-cli-1$/);
  assert.deepEqual(r.closed.map(c => c.key), ['Claude:local_22222222-bbbb']);
});
test('knows which chats wait for the person, and why', async () => {
  const s = 'app/claude-code-sessions/a/b/local_', note = (id, title, cat, x = {}) => put(`${s}${id}.json`, JSON.stringify({ sessionId: 'local_' + id, title, cwd: '/work/app', lastActivityAt: Date.now() - 36e5, postTurnSummary: { status_category: cat, needs_action: 'Pick a  headline' }, ...x }));
  await note('44444444-aaaa', 'Asks', 'blocked'); await note('44444444-bbbb', 'To review', 'review_ready'); await note('44444444-cccc', 'Finished', 'completed'); await note('44444444-dddd', 'Scheduled', 'blocked', { scheduledTaskId: 'x' }); await note('44444444-eeee', 'Odd', { a: 1 });
  const l = (await call('/api/chats', { headers: me })).json().chats, by = n => { const c = l.find(c => c.name === n); return [c.state, c.next, c.job]; };
  assert.deepEqual(by('Asks'), ['waiting', 'Pick a headline', false]); assert.deepEqual(by('To review'), ['waiting', 'Pick a headline', false]);
  assert.deepEqual(by('Finished'), ['done', '', false]); assert.equal(by('Scheduled')[2], true); assert.equal(by('Odd')[0], '');
  for (const x of 'abcde') await fs.rm(path.join(root, `${s}44444444-${x.repeat(4)}.json`));
});
test('writes the list in the language of the chats', async () => {
  const { language } = await import('../lib/waiting.js');
  assert.equal(language(['官网改版', '发票整理', 'Fix login']), 'Simplified Chinese'); assert.equal(language(['官網改版這個', '發票說明', 'Fix login']), 'Traditional Chinese');
  assert.equal(language(['ログインの修正', '請求書の整理']), 'Japanese'); assert.equal(language(['로그인 수정']), 'Korean');
  assert.match(language(['Fix login', 'Arregla el pago', '官网']), /^the language most/); assert.match(language([]), /^the language most/);
});
test('reads last replies only when asked, and only those', { skip: process.platform === 'win32' }, async () => {
  const old = (await Date.now()) / 1000 - 7200, end = m => ({ type: 'event_msg', payload: { type: 'task_complete', last_agent_message: m } }), start = { type: 'event_msg', payload: { type: 'task_started' } };
  const add = async (p, v) => { await put(p, v); await fs.utimes(path.join(root, p), old, old); };
  await add('codex/sessions/2026/01/03/rollout-a.jsonl', [meta('codex-wait-1', 'vscode'), ask('Ship it'), start, end('All set. Should I merge it?')]);
  await add('codex/sessions/2026/01/03/rollout-b.jsonl', [meta('codex-wait-2', 'vscode'), ask('Still running'), end('SECRET-OLD'), start]);
  await add('claude/projects/p/terminal-wait.jsonl', [user('Set up the server'), { type: 'assistant', message: { content: [{ type: 'text', text: 'What is the address?' }] } }]);
  await add('claude/projects/p/terminal-busy.jsonl', [user('Go on'), { type: 'assistant', message: { content: [{ type: 'text', text: 'SECRET-HALF' }] } }, user('One more thing')]);
  const saw = path.join(root, 'saw'), was = await fs.readFile(fake + '.cjs', 'utf8');
  await program(fake, `let s='';process.stdin.on('data',c=>s+=c).on('end',()=>{require('fs').appendFileSync(${JSON.stringify(saw)},s+process.argv.join(' ')+'\\n');const n=[...s.matchAll(/^Chat (\\d+)/gm)].map(m=>+m[1]),w=/^Projects on the board/m.test(s);if(w&&process.argv.includes('sonnet')&&s.includes('"busy"'))return process.exit(1);
    console.log(JSON.stringify({is_error:false,structured_output:w?{tasks:[{chats:[n[0],n[0],77],title:'**Merge**  the page',note:'Say "merge".',project:'Website',min:900,priority:0,due:'soon',later:'yes'},{chats:[n[0]],title:'Twice',note:'',project:'',min:5,priority:2,due:'',later:false},{chats:[],title:'Nothing'},null],skip:[88]}:{chats:[...n.map(n=>({n,waiting:true,next:'Decide  now',min:900})),{n:99,waiting:true,next:'x',min:1},null]}}))})`);
  const go = (since, headers = me, more = {}) => call('/api/review', { method: 'POST', headers, body: JSON.stringify({ since, ...more }) });
  for (const bad of [null, 'x', -1]) assert.equal((await go(bad)).code, 400);
  assert.equal((await go(0, {})).code, 403); assert.equal((await go(0, { ...me, origin: 'https://evil.example' })).code, 403);
  const r = (await go(0, me, { projects: ['busy', 7, 'x'.repeat(90)], keys: [null, 'Codex:nobody'] })).json(), of = r.tasks.flatMap(t => t.chats.map(c => c.key));
  assert.deepEqual([...of].sort(), ['Claude:terminal-wait', 'Codex:codex-wait-1']); assert.equal(new Set(of).size, of.length);
  const { chats: _, ...first } = r.tasks[0]; assert.deepEqual(first, { title: 'Merge the page', note: 'Say "merge".', project: 'Website', min: 60, priority: 2, due: '', later: false });
  assert.equal(r.tasks.length, 2); assert.equal(r.tasks[1].note, 'Decide now'); assert.equal(r.missed, 0);
  const sent = await fs.readFile(saw, 'utf8'); assert.match(sent, /Should I merge it\?/); assert.doesNotMatch(sent, /SECRET/); assert.match(sent, /--tools {2}--strict-mcp-config/);
  assert.match(sent, /--model sonnet/); assert.match(sent, /--model haiku[^\n]*\n[^]*--model haiku/); assert.ok(!sent.includes('x'.repeat(41)));
  assert.deepEqual((await go(Date.now())).json().tasks, []);
  assert.equal((await go(0)).code, 429);
  await program(fake, was);
});
test('other websites cannot read or change anything', async () => {
  assert.equal((await call('/api/chats')).code, 403);
  assert.equal((await call('/api/chats', { headers: { ...me, host: 'evil.example:4791' } })).code, 403);
  assert.equal((await call('/api/board', { headers: { ...me, origin: 'https://evil.example' } })).code, 403);
  assert.equal((await call('/../package.json')).code, 404);
  assert.equal((await call('/')).headers['access-control-allow-origin'], undefined);
});
test('opens a conversation in its app, and nothing else', { skip: process.platform === 'win32' }, async () => {
  const go = (url, headers = me) => call('/api/open', { method: 'POST', headers, body: JSON.stringify({ url }) });
  const good = ['claude://claude.ai/epitaxy/local_11111111-aaaa', 'codex://threads/codex-app-1'];
  for (const u of good) assert.equal((await go(u)).code, 200);
  for (const u of ['https://evil.example', 'file:///etc/passwd', '-a Calculator', 'claude://claude.ai/settings', 'codex://threads/codex-app-1 x', 'codex://threads/codex-app-1&calc', good[0] + '\n', ['codex://threads/codex-app-1'], null]) assert.equal((await go(u)).code, 400, String(u));
  assert.equal((await go(good[0], {})).code, 403);
  assert.equal((await go(good[0], { ...me, origin: 'https://evil.example' })).code, 403);
  assert.equal((await go('codex://threads/missing-app')).code, 503);
  assert.deepEqual((await fs.readFile(opened, 'utf8')).trim().split('\n'), good);
});
test('the page cannot send data anywhere else', async () => {
  const r = await call('/');
  const csp = r.headers['content-security-policy'], js = r.text.match(/<script>([\s\S]*?)<\/script>/)[1];
  assert.match(csp, /default-src 'none'.*connect-src 'self'/);
  // Injected scripts and inline handlers cannot run: only the shipped script matches.
  assert.ok(csp.includes(`script-src 'sha256-${createHash('sha256').update(js).digest('base64')}';`), csp);
  assert.equal((await call('/nope')).headers['content-security-policy'].includes("script-src 'none'"), true);
  assert.equal(r.headers['x-frame-options'], 'DENY'); assert.match(r.headers['permissions-policy'], /microphone=\(self\), camera=\(\)/);
  assert.match(r.text, /<html lang="en" data-local>/);
});
test('saves, refuses stale changes, keeps a backup', async () => {
  const save = (rev, data) => call('/api/board', { method: 'PUT', headers: me, body: JSON.stringify({ rev, data }) });
  assert.deepEqual((await call('/api/board', { headers: me })).json(), { rev: '', data: null });
  const a = await save('', { tasks: [{ id: 'one' }] }); assert.equal(a.code, 200);
  const stale = await save('', { tasks: [] }); assert.equal(stale.code, 409); assert.equal(stale.json().data.tasks[0].id, 'one');
  const two = await Promise.all([save(a.json().rev, { tasks: [{ id: 'x' }] }), save(a.json().rev, { tasks: [{ id: 'y' }] })]);
  assert.deepEqual(two.map(r => r.code).sort(), [200, 409]);
  assert.equal((await save(two.find(r => r.code === 200).json().rev, { tasks: 'no' })).code, 400);
  assert.equal(JSON.parse(await fs.readFile(path.join(root, 'board/board.json.bak'), 'utf8')).data.tasks[0].id, 'one');
  if (process.platform !== 'win32') assert.equal((await fs.stat(path.join(root, 'board/board.json'))).mode & 0o777, 0o600);
});

test('a damaged board file falls back to the previous version', async () => {
  const f = path.join(root, 'board/board.json'), good = await fs.readFile(f + '.bak', 'utf8');
  await fs.writeFile(f, '{"rev":"x","data":{"tas');
  const r = await call('/api/board', { headers: me });
  assert.equal(r.code, 200); assert.deepEqual(r.json(), JSON.parse(good));
  assert.equal(await fs.readFile(f, 'utf8'), good); assert.match(await fs.readFile(f + '.damaged', 'utf8'), /"tas$/);
  // With no usable backup the board starts empty, and the damaged file is kept.
  for (const bad of ['', 'null', '[]', '{"rev":"x"}']) {
    await fs.writeFile(f, bad); await fs.writeFile(f + '.bak', bad);
    const e = await call('/api/board', { headers: me }); assert.equal(e.code, 200); assert.deepEqual(e.json(), { rev: '', data: null });
    assert.equal(await fs.readFile(f + '.damaged', 'utf8'), bad);
  }
  await fs.writeFile(f, good); await fs.writeFile(f + '.bak', good);
});

test('says plainly when the port is taken or wrong', async () => {
  const run = (...a) => new Promise(ok => { const p = spawn(process.execPath, ['server.js', '--no-open', ...a], { cwd: fileURLToPath(new URL('..', import.meta.url)), env, stdio: ['ignore', 'ignore', 'pipe'] }); let s = ''; p.stderr.on('data', d => s += d); p.on('close', code => ok([code, s.trim()])); });
  assert.deepEqual(await run('--port', '4791'), [1, 'Plopboard is already running at http://localhost:4791']);
  assert.deepEqual(await run('--demo', '--port', '4791'), [1, 'Port 4791 is busy. Try: node server.js --port 4792']);
  for (const bad of ['abc', '70000', '80.5']) assert.deepEqual(await run('--port', bad), [1, 'The port should be a number, such as --port 5000']);
});

test('sorts notes with Claude, without giving it any tools', { skip: process.platform === 'win32' }, async () => {
  const sort = (b, headers = me) => call('/api/sort', { method: 'POST', headers, body: JSON.stringify(b) }), ask = { notes: 'call "Sam"; rm -rf', today: '2026-01-02', projects: ['Home', 7] };
  assert.equal((await sort(ask, {})).code, 403);
  assert.equal((await sort({ ...ask, today: 'now' })).code, 400);
  assert.equal((await sort({ ...ask, notes: ' ' })).code, 400);
  const r = await sort(ask), [t] = r.json().tasks; assert.equal(r.code, 200);
  assert.match(t.title, /^Today is Friday, 2026-01-02\.\nProjects: \["Home"\]\nNotes: "call \\"Sam\\"; rm -rf"$/);
  assert.equal(t.args[t.args.indexOf('--tools') + 1], ''); assert.ok(t.args.includes('--no-session-persistence')); assert.ok(!t.args.join(' ').includes('Sam'));
  assert.equal((await sort({ ...ask, notes: 'FAIL' })).code, 503);
  const codes = []; for (let i = 0; i < 6; i++) codes.push((await sort(ask)).code);
  assert.deepEqual(codes, [200, 200, 200, 200, 429, 429]);
});
test('errors never show folder names', async () => {
  const f = path.join(root, 'board/board.json'); await fs.rename(f, f + '.keep'); await fs.mkdir(f);
  const r = await call('/api/board', { headers: me }); await fs.rmdir(f); await fs.rename(f + '.keep', f);
  assert.equal(r.code, 500); assert.deepEqual(r.json(), { error: 'Something went wrong' });
  assert.equal((await call('/api/board', { method: 'PUT', headers: me, body: '{' })).code, 400);
  assert.equal((await call('/api/board', { method: 'PUT', headers: me, body: 'x'.repeat(5.1e6) }).catch(() => ({ code: 413 }))).code, 413);
  // A refused upload must not leave a broken connection behind for the next request.
  for (let i = 0; i < 3; i++) { const t = Date.now(); await call('/api/board', { method: 'PUT', headers: me, body: 'x'.repeat(5.1e6) }).catch(() => {}); assert.equal((await call('/')).code, 200); assert.ok(Date.now() - t < 3000); }
});

test('the web version is built on its own, and the app never counts visits', async () => {
  const top = fileURLToPath(new URL('..', import.meta.url)), build = e => new Promise(r => spawn(process.execPath, ['web/build.js'], { cwd: top, env: { PATH: process.env.PATH, ...e }, stdio: 'ignore' }).on('exit', r));
  const page = () => fs.readFile(path.join(top, 'dist/web/index.html'), 'utf8');
  assert.equal(await build({ SITE_URL: 'https://demo.example', CF_ANALYTICS_TOKEN: 'a'.repeat(32) }), 0);
  assert.match(await page(), /static\.cloudflareinsights\.com/);
  assert.equal(await build({ CF_ANALYTICS_TOKEN: '"><script>' }), 1);
  assert.equal(await build({ SITE_URL: 'https://demo.example' }), 0);
  const html = await page(), js = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  assert.ok(html.includes('<html lang="en" data-web>')); assert.ok(html.includes('content="https://demo.example/og.png"'));
  assert.ok(html.includes(`script-src 'sha256-${createHash('sha256').update(js).digest('base64')}'; `)); assert.ok(html.includes("connect-src 'none'"));
  // It also works below a folder, as on GitHub Pages: no address may start at the root of the site.
  assert.equal(await build({ SITE_URL: 'https://name.example/plopboard/' }), 0); const sub = await page();
  assert.ok(sub.includes('content="https://name.example/plopboard/og.png"')); assert.ok(sub.includes('<link rel="canonical" href="https://name.example/plopboard/">')); assert.doesNotMatch(sub, /(?:href|src)="\//);
  for (const t of [html, (await call('/')).text]) assert.doesNotMatch(t, /cloudflareinsights|googletagmanager|plausible|posthog/);
});

test('nothing private is in the files that get published', async () => {
  const top = fileURLToPath(new URL('..', import.meta.url)), bad = [];
  const walk = async d => { for (const f of await fs.readdir(d, { withFileTypes: true })) {
    if (['dist', 'node_modules', '.git', '.DS_Store', '.env'].includes(f.name)) continue;
    const p = path.join(d, f.name); if (f.isDirectory()) { await walk(p); continue; }
    if (/\/Users\/[a-z]|\/home\/[a-z]|C:\\Users\\|sk-[\w-]{20}|gh[pousr]_\w{20}|github_pat_|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY|[\w.]+@(?:gmail|outlook|icloud)\.com/.test(await fs.readFile(p, 'latin1'))) bad.push(p);
  } };
  await walk(top); assert.deepEqual(bad.filter(p => p !== fileURLToPath(import.meta.url)), []);
});

test('the simple rules split and date plain English, Chinese and Spanish', async () => {
  const html = await fs.readFile(new URL('../index.html', import.meta.url), 'utf8'), js = html.split('/*rules*/')[1].split('/*end rules*/')[0];
  const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, pd = s => new Date(s + 'T00:00:00'), add = (s, n) => { const d = pd(s); d.setDate(d.getDate() + n); return ymd(d); };
  const rules = new Function('pd', 'add', js + ';return rules')(pd, add), T = '2026-01-07'; // a Wednesday
  const f = s => rules(s, T, ['Web app']).map(o => [o.title, o.min, o.day, o.due].join('|'));
  assert.deepEqual(f('Um, call the dentist tomorrow, water the plants, and finish the launch post by Friday, about an hour'), ['Call the dentist|15|2026-01-08|', 'Water the plants|15||', 'Finish the launch post|60||2026-01-09']);
  assert.deepEqual(f('I need to buy milk and eggs and then email Dave for ten minutes'), ['Buy milk and eggs|15||', 'Email Dave|10||']);
  assert.deepEqual(f('ok so I have to book flights by January 5th and call mom on Wednesday'), ['Book flights|15||2027-01-05', 'Call mom|15|2026-01-14|']);
  assert.deepEqual(f('fix the web app login today half an hour. Learn the piano someday'), ['Fix the web app login|30|2026-01-07|', 'Learn the piano|15|someday|']);
  assert.deepEqual(f('reply to Ana in 3 days\nplan the trip next week'), ['Reply to Ana|15|2026-01-10|', 'Plan the trip|15|2026-01-12|']);
  assert.equal(rules('fix the web app login', T, ['Web app'])[0].project, 'Web app');
  assert.deepEqual(rules('um.  ok', T).length, 0);
  assert.deepEqual(f('call Maria del Carmen about the La Paz trip next Tuesday'), ['Call Maria del Carmen about the La Paz trip|15|2026-01-13|']);
  // Chinese, with commas, with pauses and in one breath
  const zh = ['回复退款申请|15|2026-01-07|', '检查登录修复|15|2026-01-08|', '写完路线图|60||2026-01-09'];
  for (const s of ['今天回复退款申请，明天检查登录修复，周五前写完路线图，大概一小时', '今天回复退款申请 明天检查登录修复 周五前写完路线图 大概一小时', '今天回复退款申请明天检查登录修复周五前写完路线图大概一小时']) assert.deepEqual(f(s), zh);
  assert.deepEqual(f('嗯，我明天要给客户打电话，然后把路线图 发给团队，还有买牛奶、鸡蛋和面包'), ['给客户打电话|15|2026-01-08|', '把路线图发给团队|15||', '买牛奶、鸡蛋和面包|15||']);
  assert.deepEqual(f('三天后催一下合同，一个半小时。下周一下午三点开会'), ['催一下合同|90|2026-01-10|', '下午三点开会|15|2026-01-12|']);
  assert.deepEqual(f('今天回覆客戶的退款申請 明天上午檢查登入頁面 週五之前寫完路線圖，大概半小時'), ['回覆客戶的退款申請|15|2026-01-07|', '上午檢查登入頁面|15|2026-01-08|', '寫完路線圖|30||2026-01-09']);
  assert.deepEqual(f('把会议改到后天，写周报，每周五交，订周六的机票'), ['把会议改到后天|15||', '写周报，每周五交|15||', '订周六的机票|15||']);
  assert.deepEqual(rules('学钢琴，以后再说。续签证，很紧急', T).map(o => [o.title, o.day, o.priority].join('|')), ['学钢琴|someday|2', '续签证||1']);
  // Spanish
  const es = s => rules(s, T, [], 'es').map(o => [o.title, o.min, o.day, o.due].join('|'));
  assert.deepEqual(es('Responder al reembolso hoy, revisar el arreglo del login mañana y terminar la hoja de ruta para el viernes, una hora más o menos'), ['Responder al reembolso|15|2026-01-07|', 'Revisar el arreglo del login|15|2026-01-08|', 'Terminar la hoja de ruta|60||2026-01-09']);
  assert.deepEqual(es('eh, tengo que llamar a Ana mañana por la mañana y comprar leche y huevos'), ['Llamar a Ana por la mañana|15|2026-01-08|', 'Comprar leche y huevos|15||']);
  assert.deepEqual(es('pagar el alquiler antes del 15 de enero, media hora. Aprender piano algún día'), ['Pagar el alquiler|30||2026-01-15', 'Aprender piano|15|someday|']);
  // Each line in its own language, whatever is picked
  assert.deepEqual(es('明天回复客户\ncall Sam tomorrow\nenviar la factura el lunes'), ['回复客户|15|2026-01-08|', 'Call Sam|15|2026-01-08|', 'Enviar la factura|15|2026-01-12|']);
  // A long or odd note never freezes the page
  const t0 = Date.now(); for (const c of ['一', '明天', '，', 'a', ' ', 'mañana ', 'ar ', '1 ']) rules(c.repeat(4000).slice(0, 4000), T, [], 'es'); assert.ok(Date.now() - t0 < 3000);
});

test('the Mac app mode reports its address, reuses a running board and stops with its parent', async () => {
  const start = port => { const p = spawn(process.execPath, ['server.js', '--app', '--port', String(port)], { cwd: fileURLToPath(new URL('..', import.meta.url)), env, stdio: ['pipe', 'pipe', 'ignore'] }); p.gone = new Promise(r => p.on('exit', r)); return p; };
  const link = p => new Promise((ok, no) => { let s = ''; p.stdout.on('data', d => { s += d; const m = /PLOP_URL (\S+)/.exec(s); if (m) ok(m[1]); }).on('end', () => no(new Error('no address'))); });
  const other = http.createServer((q, r) => r.end('something else')); await new Promise(r => other.listen(0, '127.0.0.1', r));
  const busy = other.address().port, one = start(busy);
  try {
    const url = await link(one), port = Number(new URL(url).port);
    assert.ok(port > busy);
    const two = start(port); assert.equal(await link(two), url); assert.equal(await two.gone, 0);
    one.stdin.end(); assert.equal(await one.gone, 0);
  } finally { one.kill(); other.close(); }
});

test('a phone gets in with the key from the code, and only then', async () => {
  const turn = (on, headers = me) => call('/api/phone', { method: 'POST', headers, body: JSON.stringify({ on }) });
  assert.deepEqual((await call('/api/phone', { headers: me })).json(), { on: false, links: [] });
  assert.equal((await turn(true, {})).code, 403); assert.equal((await turn(true, { ...me, origin: 'https://evil.example' })).code, 403); assert.equal((await turn('yes')).code, 400);
  const r = (await turn(true)).json(); assert.equal(r.on, true);
  const saved = JSON.parse(await fs.readFile(path.join(root, 'board/phone.json'), 'utf8')), { key, port } = saved; assert.ok(key.length >= 22);
  assert.equal((await fs.stat(path.join(root, 'board/phone.json'))).mode & 0o077, 0);
  for (const l of r.links) { assert.match(l.url, new RegExp(`^http://[\\w.-]+:${port}/p/${key}$`)); assert.ok(l.qr.size > 20 && /^[\d\sMhvz-]+$/.test(l.qr.path)); }
  const away = (p, { headers = {}, method = 'GET', body } = {}) => fetch(`http://127.0.0.1:${port}${p}`, { method, headers, body }), mine = { ...me, 'x-plop-key': key };
  const page = await away('/p/' + key), html = await page.text(); assert.equal(page.status, 200); assert.match(html, /<html lang="en" data-local data-phone>/); assert.match(html, /apple-touch-icon/);
  const js = html.match(/<script>([\s\S]*?)<\/script>/)[1]; assert.ok(page.headers.get('content-security-policy').includes(createHash('sha256').update(js).digest('base64'))); assert.equal(page.headers.get('referrer-policy'), 'no-referrer');
  assert.equal((await away('/apple-touch-icon.png')).headers.get('content-type'), 'image/png');
  for (const p of ['/', '/p/', '/p/wrong', '/p/' + key.slice(1), '/p/' + key + 'x', '/index.html', '/p/../server.js']) { const x = await away(p); assert.equal(x.status, 404, p); assert.doesNotMatch(await x.text(), /<script|data-local/); }
  assert.equal((await away('/api/board', { headers: mine })).status, 200); assert.equal((await away('/api/chats', { headers: mine })).status, 200);
  for (const h of [{}, me, { 'x-plop-key': key }, { ...me, 'x-plop-key': 'x'.repeat(22) }, { ...me, 'x-plop-key': '' }, { ...mine, origin: 'https://evil.example' }]) assert.equal((await away('/api/board', { headers: h })).status, 403);
  // Handing out the link, shutting the door and starting apps stay with the computer.
  assert.equal((await away('/api/phone', { headers: mine })).status, 404); assert.equal((await away('/api/open', { method: 'POST', headers: mine, body: JSON.stringify({ url: 'codex://threads/codex-app-1' }) })).status, 404);
  // The computer's own door does not take the key instead.
  assert.equal((await call('/p/' + key)).code, 404); assert.equal((await call('/api/board', { headers: { ...mine, host: '192.168.0.9:4791' } })).code, 403);
  // Both see the same board, and an unchanged one is not sent again.
  const b = await (await away('/api/board', { headers: mine })).json(), data = { ...(b.data || {}), tasks: [...(b.data?.tasks || []), { id: 'from-phone', title: 'From the phone' }] };
  assert.equal((await away('/api/board', { method: 'PUT', headers: mine, body: JSON.stringify({ rev: b.rev, data }) })).status, 200);
  const now = (await call('/api/board', { headers: me })).json(); assert.ok(now.data.tasks.some(t => t.id === 'from-phone'));
  assert.deepEqual(await (await away('/api/board', { headers: { ...mine, 'x-plop-rev': now.rev } })).json(), { rev: now.rev });
  assert.equal((await turn(true)).json().links[0]?.url, r.links[0]?.url);
  // Off means off, and the old link never works again.
  assert.deepEqual((await turn(false)).json(), { on: false, links: [] }); await assert.rejects(away('/p/' + key)); await assert.rejects(fs.access(path.join(root, 'board/phone.json')));
  await turn(true); const next = JSON.parse(await fs.readFile(path.join(root, 'board/phone.json'), 'utf8')); assert.notEqual(next.key, key);
  assert.equal((await fetch(`http://127.0.0.1:${next.port}/p/${key}`)).status, 404); await turn(false);
});
test('the phone link survives a restart', async () => {
  const dir = path.join(root, 'again'), start = () => { const p = spawn(process.execPath, ['server.js', '--no-open', '--port', '4793'], { cwd: fileURLToPath(new URL('..', import.meta.url)), env: { ...env, PLOP_HOME: dir }, stdio: ['ignore', 'pipe', 'ignore'] }); p.gone = new Promise(r => p.on('exit', r)); p.up = new Promise(r => p.stdout.once('data', r)); return p; };
  const at = 'http://127.0.0.1:4793/api/phone', q = async o => (await fetch(at, { headers: me, ...o })).json(); let p = start(); await p.up;
  try {
    const one = await q({ method: 'POST', body: '{"on":true}' }), was = await fs.readFile(path.join(dir, 'phone.json'), 'utf8'); p.kill(); await p.gone; p = start(); await p.up;
    const two = await q(); assert.equal(two.on, true); assert.deepEqual(two.links.map(l => l.url), one.links.map(l => l.url)); assert.equal(await fs.readFile(path.join(dir, 'phone.json'), 'utf8'), was);
    await fs.writeFile(path.join(dir, 'phone.json'), '{"key":"../x","port":1}'); p.kill(); await p.gone; p = start(); await p.up; assert.equal((await q()).on, false);
  } finally { p.kill(); }
});
test('only home network addresses go into the code', () => {
  const a = (address, internal = false, family = 'IPv4') => ({ address, internal, family });
  assert.deepEqual(addresses({ lo0: [a('127.0.0.1', true)], utun3: [a('10.8.0.2')], bridge100: [a('192.168.64.1')], en7: [a('172.20.1.5')], en0: [a('fe80::1', false, 'IPv6'), a('192.168.0.7')], eth0: [a('8.8.8.8')], wlan0: [a('10.0.0.4')] }), ['192.168.0.7', '172.20.1.5', '10.0.0.4']);
});
test('makes codes a camera can read', () => {
  // Checked once with the reader built into macOS, then kept by its fingerprint.
  const f = t => { const m = grid(t); return (m.length - 17) / 4 + ':' + createHash('sha256').update(m.map(r => r.join('')).join('')).digest('hex').slice(0, 12); };
  assert.deepEqual(['http://192.168.0.7:4777/p/abcdefghijklmnopqrstuv', 'http://' + 'n'.repeat(63) + '.local:4777/p/abcdefghijklmnopqrstuv'].map(f), ['4:447c4f2d363a', '6:cf1bd944333f']); assert.throws(() => grid('x'.repeat(214)));
});
