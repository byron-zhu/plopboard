// A small QR code maker: text in, an SVG path out. Byte mode, medium error correction, up to 213 bytes, which is plenty for a link.
const ECC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26], BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
const align = v => v < 2 ? [] : v < 7 ? [6, v * 4 + 10] : [6, v * 2 + 8, v * 4 + 10];
const room = v => { let n = (16 * v + 128) * v + 64; if (v > 1) { const a = align(v).length; n -= (25 * a - 10) * a - 55; if (v > 6) n -= 36; } return n >> 3; };
const mul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) z = (z << 1) ^ ((z >> 7) * 0x11d) ^ ((y >> i & 1) * x); return z; };
const divisor = n => { const r = Array(n).fill(0); r[n - 1] = 1; let root = 1; for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) { r[j] = mul(r[j], root); if (j + 1 < n) r[j] ^= r[j + 1]; } root = mul(root, 2); } return r; };
const rest = (data, div) => { const r = div.map(() => 0); for (const b of data) { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => { r[i] ^= mul(c, f); }); } return r; };
const MASKS = [(x, y) => (x + y) % 2, (x, y) => y % 2, x => x % 3, (x, y) => (x + y) % 3, (x, y) => ((x / 3 | 0) + (y / 2 | 0)) % 2, (x, y) => x * y % 2 + x * y % 3, (x, y) => (x * y % 2 + x * y % 3) % 2, (x, y) => ((x + y) % 2 + x * y % 3) % 2];

export function grid(text) {
  const bytes = [...Buffer.from(text)]; let v = 1;
  const holds = v => room(v) - ECC[v] * BLOCKS[v];
  while (v < 11 && 4 + (v < 10 ? 8 : 16) + bytes.length * 8 > holds(v) * 8) v++;
  if (v > 10) throw new Error('Too long for a QR code');
  const bits = [], put = (n, len) => { for (let i = len - 1; i >= 0; i--) bits.push(n >> i & 1); };
  put(4, 4); put(bytes.length, v < 10 ? 8 : 16); for (const b of bytes) put(b, 8);
  const cap = holds(v) * 8; put(0, Math.min(4, cap - bits.length)); while (bits.length % 8) bits.push(0);
  for (let p = 0xec; bits.length < cap; p ^= 0xec ^ 0x11) put(p, 8);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  // Split into blocks, add the error correction, then weave the blocks together.
  const total = room(v), nb = BLOCKS[v], short = nb - total % nb, len = total / nb | 0, div = divisor(ECC[v]), parts = [];
  for (let i = 0, k = 0; i < nb; i++) { const d = data.slice(k, k += len - ECC[v] + (i < short ? 0 : 1)), e = rest(d, div); if (i < short) d.push(-1); parts.push([...d, ...e]); }
  const all = []; for (let i = 0; i < parts[0].length; i++) for (const p of parts) if (p[i] >= 0) all.push(p[i]);

  const n = v * 4 + 17, m = Array.from({ length: n }, () => Array(n).fill(0)), fixed = m.map(r => r.map(() => 0));
  const set = (x, y, on) => { if (x >= 0 && y >= 0 && x < n && y < n) { m[y][x] = on ? 1 : 0; fixed[y][x] = 1; } };
  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) for (let y = -4; y < 5; y++) for (let x = -4; x < 5; x++) { const d = Math.max(Math.abs(x), Math.abs(y)); set(cx + x, cy + y, d !== 2 && d !== 4); }
  const A = align(v), last = A.length - 1;
  A.forEach((cx, i) => A.forEach((cy, j) => { if (!(i === 0 && j === 0 || i === 0 && j === last || i === last && j === 0)) for (let y = -2; y < 3; y++) for (let x = -2; x < 3; x++) set(cx + x, cy + y, Math.max(Math.abs(x), Math.abs(y)) !== 1); }));
  const format = mask => {
    let r = mask; for (let i = 0; i < 10; i++) r = r << 1 ^ (r >> 9) * 0x537; const f = (mask << 10 | r) ^ 0x5412, b = i => f >> i & 1;
    for (let i = 0; i < 6; i++) set(8, i, b(i)); set(8, 7, b(6)); set(8, 8, b(7)); set(7, 8, b(8)); for (let i = 9; i < 15; i++) set(14 - i, 8, b(i));
    for (let i = 0; i < 8; i++) set(n - 1 - i, 8, b(i)); for (let i = 8; i < 15; i++) set(8, n - 15 + i, b(i)); set(8, n - 8, 1);
  };
  format(0);
  if (v > 6) { let r = v; for (let i = 0; i < 12; i++) r = r << 1 ^ (r >> 11) * 0x1f25; const f = v << 12 | r; for (let i = 0; i < 18; i++) { const a = n - 11 + i % 3, b = i / 3 | 0; set(a, b, f >> i & 1); set(b, a, f >> i & 1); } }
  let i = 0;
  for (let right = n - 1; right > 0; right -= 2) { if (right === 6) right = 5; for (let k = 0; k < n; k++) for (let j = 0; j < 2; j++) { const x = right - j, y = (right + 1 & 2) === 0 ? n - 1 - k : k; if (!fixed[y][x] && i < all.length * 8) { m[y][x] = all[i >> 3] >> 7 - (i & 7) & 1; i++; } } }

  // The mask that leaves the fewest patterns a camera could trip over.
  const flip = k => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fixed[y][x] && !MASKS[k](x, y)) m[y][x] ^= 1; };
  const cost = () => {
    let c = 0, dark = 0; const lines = [...m, ...m.map((_, x) => m.map(r => r[x]))];
    for (const l of lines) { const s = l.join(''); for (const r of s.match(/0+|1+/g)) if (r.length > 4) c += r.length - 2; for (const p of ['10111010000', '00001011101']) for (let at = s.indexOf(p); at >= 0; at = s.indexOf(p, at + 1)) c += 40; }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { dark += m[y][x]; if (x && y && m[y][x] === m[y - 1][x] && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x - 1]) c += 3; }
    return c + Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
  };
  let best = 0, least = Infinity;
  for (let k = 0; k < 8; k++) { flip(k); format(k); const c = cost(); if (c < least) { least = c; best = k; } flip(k); }
  flip(best); format(best); return m;
}
// One path for all dark squares. The empty border around it is part of the code: cameras need it.
export const qr = text => { const m = grid(text); return { size: m.length + 8, path: m.flatMap((r, y) => [...r.join('').matchAll(/1+/g)].map(x => `M${x.index + 4} ${y + 4}h${x[0].length}v1h-${x[0].length}z`)).join('') }; };
