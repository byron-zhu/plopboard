// The board on a phone or tablet: a second door to the same server, for devices on the same network.
// It is shut until the person opens it. Whoever holds the link gets in, so it carries a long random key; shutting the door throws the key away.
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { qr } from './qr.js';

const hash = s => createHash('sha256').update(String(s)).digest();
// Addresses other devices at home can reach. Tunnels, virtual machines and the like are left out.
const home = ip => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip), aside = /^(utun|bridge|vmnet|vmenet|veth|docker|awdl|llw|ap\d|br-|virbr|tun|tap|zt|vEthernet|VirtualBox|VMware|Tailscale|ZeroTier|WireGuard|OpenVPN|Bluetooth|.*VMnet)/i;
const MAIN = /^(en\d|wi-?fi|wlan)/i;
export const addresses = (all = os.networkInterfaces()) => Object.entries(all).filter(([n]) => !aside.test(n)).flatMap(([n, l]) => (l || []).filter(a => !a.internal && [4, 'IPv4'].includes(a.family) && home(a.address)).map(a => ({ n, ip: a.address }))).sort((a, b) => MAIN.test(b.n) - MAIN.test(a.n) || a.n.localeCompare(b.n)).map(a => a.ip);
// A Mac also has a name on the network. Unlike the number, it stays the same, so an icon on the phone keeps working.
// Windows answers to its name on many home networks but not all, so there it is only the spare way in.
const winName = () => process.platform === 'win32' && /^[a-z0-9-]{1,63}$/i.test(os.hostname()) ? os.hostname().toLowerCase() + '.local' : '';
const macName = () => process.platform !== 'darwin' ? '' : new Promise(ok => execFile('/usr/sbin/scutil', ['--get', 'LocalHostName'], { timeout: 3000 }, (e, out) => ok(!e && /^[a-z0-9-]{1,63}$/i.test(out.trim()) ? out.trim().toLowerCase() + '.local' : '')));

export function phone({ dir, first, handle }) {
  const file = path.join(dir, 'phone.json'); let door = null, key = '', turn = Promise.resolve();
  const listen = port => new Promise((ok, no) => { const s = http.createServer(handle); s.maxConnections = 60; s.once('error', no); s.listen(port, () => { s.removeListener('error', no); s.on('error', () => {}); ok(s); }); });
  const start = async want => {
    // Just after a restart the old copy can still hold the port. The icon on the phone needs the same one, so wait a little.
    if (want) for (let i = 0; i < 5; i++) try { return await listen(want); } catch (e) { if (e.code !== 'EADDRINUSE') throw e; await new Promise(r => setTimeout(r, 700)); }
    for (let p = first; ; p++) try { return await listen(p); } catch (e) { if (e.code !== 'EADDRINUSE' || p > first + 20) throw e; }
  };
  const open = async saved => {
    const k = saved?.key || randomBytes(16).toString('base64url'), s = await start(saved?.port), port = s.address().port;
    if (saved?.port !== port) { try { await fs.mkdir(dir, { recursive: true, mode: 0o700 }); await fs.writeFile(file, JSON.stringify({ key: k, port }), { mode: 0o600 }); } catch (e) { s.close(); throw e; } }
    door = s; key = k;
  };
  const shut = async () => { const s = door; door = null; key = ''; await fs.rm(file, { force: true }); s?.close(); s?.closeAllConnections(); };
  const inTurn = fn => turn = turn.catch(() => {}).then(fn);
  return {
    lets: k => !!key && typeof k === 'string' && timingSafeEqual(hash(k), hash(key)),
    set: on => inTurn(() => on ? door ? undefined : open() : shut()),
    // Left open last time: open it again with the same key, so phones keep working.
    resume: () => inTurn(async () => { let s; try { s = JSON.parse(await fs.readFile(file, 'utf8')); } catch { return; } if (/^[\w-]{20,60}$/.test(s?.key) && Number.isInteger(s.port) && s.port > 0 && s.port < 65536) await open(s); }),
    async state() {
      await turn.catch(() => {}); if (!door) return { on: false, links: [] };
      const ips = addresses(), name = ips.length ? await macName() : '', port = door?.address()?.port;
      return door ? { on: true, links: [name, ...ips.slice(0, 3), ips.length && winName()].filter(Boolean).slice(0, 4).map(h => { const url = `http://${h}:${port}/p/${key}`; return { url, qr: qr(url) }; }) } : { on: false, links: [] };
    }
  };
}
