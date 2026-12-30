// Packs the helper for the Claude app (helper/) into a .mcpb file, which the Claude app installs after asking. That format is a plain zip.
import fs from 'node:fs/promises';
import path from 'node:path';
import { crc32 } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const TOP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), SITE = 'https://github.com/byron-zhu/plopboard';
const manifest = version => ({
  manifest_version: '0.3', name: 'plopboard', display_name: 'Plopboard', version,
  description: 'Lets Claude put tasks on your Plopboard when you ask.',
  long_description: 'Ask Claude to put the chats that wait for you on Plopboard, and each one becomes a task with a link back to the chat. Claude can only add tasks. It cannot read your board, and nothing is sent anywhere else.',
  author: { name: 'Byron Zhu', url: 'https://github.com/byron-zhu' }, repository: { type: 'git', url: SITE + '.git' }, homepage: SITE, support: SITE + '/issues', icon: 'icon.png',
  server: { type: 'node', entry_point: 'helper/index.js', mcp_config: { command: 'node', args: ['${__dirname}/helper/index.js'], env: process.env.PLOP_HOME ? { PLOP_HOME: process.env.PLOP_HOME } : {} } },
  tools: [{ name: 'add_to_plopboard', description: 'Adds tasks to Plopboard, with a link back to the chat.' }],
  prompts_generated: true, keywords: ['todo', 'tasks'], license: 'MIT', compatibility: { platforms: ['darwin', 'win32', 'linux'], runtimes: { node: '>=18.0.0' } }
});
export function zip(files) {
  const parts = [], index = []; let at = 0;
  for (const [name, data] of files) {
    const n = Buffer.from(name), head = Buffer.alloc(30), dir = Buffer.alloc(46), sum = crc32(data);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(33, 12); head.writeUInt32LE(sum, 14); head.writeUInt32LE(data.length, 18); head.writeUInt32LE(data.length, 22); head.writeUInt16LE(n.length, 26);
    dir.writeUInt32LE(0x02014b50, 0); dir.writeUInt16LE(20, 4); dir.writeUInt16LE(20, 6); dir.writeUInt16LE(33, 14); dir.writeUInt32LE(sum, 16); dir.writeUInt32LE(data.length, 20); dir.writeUInt32LE(data.length, 24); dir.writeUInt16LE(n.length, 28); dir.writeUInt32LE(at, 42);
    parts.push(head, n, data); index.push(dir, n); at += 30 + n.length + data.length;
  }
  const list = Buffer.concat(index), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(list.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, list, end]);
}
export async function pack(file) {
  const get = f => fs.readFile(path.join(TOP, f)), { version } = JSON.parse(await get('package.json')), json = o => Buffer.from(JSON.stringify(o, null, 2) + '\n');
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  await fs.writeFile(file, zip([['manifest.json', json(manifest(version))], ['package.json', json({ name: 'plopboard-helper', version, type: 'module', license: 'MIT' })], ['icon.png', await get('web/icon.png')], ['LICENSE', await get('LICENSE')], ['helper/index.js', await get('helper/index.js')], ['lib/store.js', await get('lib/store.js')]]));
  return file;
}
