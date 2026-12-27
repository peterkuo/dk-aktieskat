// Custom minimalist comparison bar icon for dk-aktieskat (#f5f3ec & #d9a441 bars on #1e3a31 Nordic spruce).
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function number(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}

function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([number(data.length), input, number(crc32(input))]);
}

function inRoundedRect(x, y, x1, y1, x2, y2, r) {
  if (x < x1 || x > x2 || y < y1 || y > y2) return false;
  const cx = x < x1 + r ? x1 + r : x > x2 - r ? x2 - r : x;
  const cy = y < y1 + r ? y1 + r : y > y2 - r ? y2 - r : y;
  return Math.hypot(x - cx, y - cy) <= r;
}

mkdirSync('icons', { recursive: true });
for (const n of [180, 192, 512]) {
  const data = Buffer.alloc((n * 3 + 1) * n);
  const r = n * 0.04;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const u = x + 0.5;
      const v = y + 0.5;
      // Baseline axis
      const baseline = u >= n * 0.18 && u <= n * 0.82 && Math.abs(v - n * 0.78) <= n * 0.025;
      // Left tall bar (ASK 17% net advantage) in warm gold
      const barAsk = inRoundedRect(u, v, n * 0.25, n * 0.24, n * 0.45, n * 0.74, r);
      // Right shorter bar (Frie 27/42% net) in warm cream
      const barFrie = inRoundedRect(u, v, n * 0.55, n * 0.41, n * 0.75, n * 0.74, r);
      const color = barAsk ? 0xd9a441 : (barFrie || baseline) ? 0xf5f3ec : 0x1e3a31;
      data.writeUIntBE(color, y * (n * 3 + 1) + 1 + x * 3, 3);
    }
  }
  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([number(n), number(n), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data)),
    chunk('IEND', Buffer.alloc(0))
  ]);
  writeFileSync('icons/app-' + n + '.png', png);
}
