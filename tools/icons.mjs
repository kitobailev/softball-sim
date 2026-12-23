// Draws the app icons: a red softball on navy. Run it again after changing anything here.
import { deflateSync, crc32 } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const GRID = 36;
const RED = [[122, 26, 31], [168, 36, 39], [197, 47, 47], [222, 78, 70], [240, 122, 108]];
function dot(x, y) {
  const [u, v] = [(x + 0.5 - GRID / 2) / 13, (y + 0.5 - GRID / 2) / 13];
  const r = Math.hypot(u, v);
  if (r > 1) return (x + y) % 2 && r > 1.32 ? [48, 54, 74] : [56, 60, 78];
  if (r > 0.93) return [40, 18, 26];
  // Two curved seams with stitches across them
  for (const side of [-1, 1]) {
    const gap = Math.hypot(u - side * 1.18, v) - 0.72;
    if (Math.abs(gap) < 0.05) return [255, 246, 236];
    if (Math.abs(gap) < 0.17 && Math.floor((Math.atan2(v, u - side * 1.18) * side + 9) * 5) % 2 === 0 && (x + y) % 2 === 0) return [255, 246, 236];
  }
  const light = 2.2 + (u - v) * 1.5 + ((x + y) % 2 ? 0.25 : -0.25);
  return RED[Math.max(0, Math.min(4, Math.round(light)))];
}
function png(size) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) raw.set(dot(Math.floor((x * GRID) / size), Math.floor((y * GRID) / size)), y * (size * 3 + 1) + 1 + x * 3);
  const part = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const [length, check] = [Buffer.alloc(4), Buffer.alloc(4)];
    length.writeUInt32BE(data.length);
    check.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, check]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', head), part('IDAT', deflateSync(raw, { level: 9 })), part('IEND', Buffer.alloc(0))]);
}
for (const size of [180, 192, 512]) writeFileSync(new URL(`../public/icons/icon-${size}.png`, import.meta.url), png(size));
