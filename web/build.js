// Builds the live demo in dist/web: the same page as the app, with sample tasks and room for your own, plus what search engines and link previews need.
// Vercel and Cloudflare Pages run this for you. All settings are optional:
//   SITE_URL             address of the demo, such as https://demo.example.com or https://name.github.io/plopboard (Vercel fills in its own)
//   CF_ANALYTICS_TOKEN   turns on Cloudflare Web Analytics, which is free and sets no cookies. Without it nothing is counted.
// The app people run on their own computer is never built from here and has no analytics.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)), out = path.join(root, 'dist/web');
const { SITE_URL, VERCEL_PROJECT_PRODUCTION_URL: vercel, CF_PAGES_URL, CF_ANALYTICS_TOKEN: token = '' } = process.env;
const home = new URL(SITE_URL || (vercel && 'https://' + vercel) || CF_PAGES_URL || 'http://localhost:4749'), site = (home.origin + home.pathname).replace(/\/+$/, '');
if (token && !/^[a-f0-9]{32}$/i.test(token)) throw new Error('CF_ANALYTICS_TOKEN should be 32 letters and digits');

const TITLE = 'Plopboard: the happy to-do board for your Claude and Codex chats';
const TEXT = 'Say what is on your mind, watch it plop in, and jump back to the exact Claude or Codex chat behind each task. Free, open source and on your own computer.';
const swap = (s, a, b) => { if (s.split(a).length !== 2) throw new Error('index.html changed. Expected once: ' + a); return s.replace(a, () => b); };

let html = await fs.readFile(path.join(root, 'index.html'), 'utf8');
if (html.includes('<html lang="en" data-local>')) throw new Error('The demo must not run as the local app');
html = swap(html, '<html lang="en">', '<html lang="en" data-web>');
if (token) html = swap(html, 'Changes stay in this browser.', 'Changes stay in this browser. Visits are counted without cookies.');
const hash = createHash('sha256').update(html.match(/<script>([\s\S]*?)<\/script>/)[1]).digest('base64');
const csp = `default-src 'none'; script-src 'sha256-${hash}'${token && ' https://static.cloudflareinsights.com'}; style-src 'unsafe-inline'; img-src 'self' data:; connect-src ${token ? 'https://cloudflareinsights.com' : "'none'"}; base-uri 'none'; form-action 'none'`;

html = swap(html, '<meta charset="utf-8">', `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${csp}">`);
html = swap(html, '<title>Plopboard</title>', `<title>${TITLE}</title>`);
html = html.replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${TEXT}">`);
html = html.replace(/<link rel="icon"[^\n]*\n/, `<link rel="icon" href="favicon.svg" type="image/svg+xml">
<link rel="icon" href="favicon.png" sizes="96x96" type="image/png">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<link rel="canonical" href="${site}/">
<meta name="author" content="Byron Zhu">
<meta name="theme-color" content="#fbf7f2" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#17171c" media="(prefers-color-scheme: dark)">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Plopboard">
<meta property="og:title" content="${TITLE}">
<meta property="og:description" content="${TEXT}">
<meta property="og:url" content="${site}/">
<meta property="og:image" content="${site}/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="The Plopboard logo above a row of smiling task characters">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${TITLE}">
<meta name="twitter:description" content="${TEXT}">
<meta name="twitter:image" content="${site}/og.png">
`);
if (token) html = swap(html, '</body>', `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token":"${token}"}'></script>\n</body>`);

// The same headers for both hosts: vercel.json is the source, Cloudflare Pages reads _headers.
const { headers } = JSON.parse(await fs.readFile(path.join(root, 'vercel.json'), 'utf8'));
await fs.rm(out, { recursive: true, force: true }); await fs.mkdir(out, { recursive: true });
await fs.writeFile(path.join(out, 'index.html'), html);
await fs.writeFile(path.join(out, '_headers'), '/*\n' + headers[0].headers.map(h => `  ${h.key}: ${h.value}\n`).join(''));
await fs.writeFile(path.join(out, 'robots.txt'), 'User-agent: *\nAllow: /\n');
await fs.copyFile(path.join(root, 'media/plopboard-mark.svg'), path.join(out, 'favicon.svg'));
for (const f of ['web/og.png', 'web/favicon.png', 'web/apple-touch-icon.png', 'media/plopboard-demo.mp4']) await fs.copyFile(path.join(root, f), path.join(out, path.basename(f)));
console.log(`Demo built in dist/web for ${site}${token ? ', visits counted' : ''}`);
if (site.startsWith('http://localhost')) console.log('Set SITE_URL before you publish it, or link previews will have no picture.');
