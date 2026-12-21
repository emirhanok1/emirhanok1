// Turns a photo into profile/portrait.json, so the photo itself never enters the repo.
// Usage: node profile/portrait.mjs <photo> <left> <top> <size>
import { writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const N = 48;
const [photo, left, top, size] = process.argv.slice(2);
const px = await sharp(photo)
  .extract({ left: +left, top: +top, width: +size, height: +size })
  .resize(N, N, { kernel: 'lanczos3' })
  .greyscale()
  .raw()
  .toBuffer();

// Background: near-white squares connected to the top or side edges.
const background = new Set();
const queue = [];
for (let i = 0; i < N; i++) queue.push([i, 0], [0, i], [N - 1, i]);
while (queue.length) {
  const [x, y] = queue.pop();
  const i = y * N + x;
  if (x < 0 || y < 0 || x >= N || y >= N || background.has(i) || px[i] < 215) continue;
  background.add(i);
  queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
}

// Edge squares are blended with the white background: use their darkest neighbour instead.
const source = Uint8Array.from(px);
for (let i = 0; i < px.length; i++) {
  if (background.has(i)) continue;
  const around = [-N - 1, -N, -N + 1, -1, 1, N - 1, N, N + 1].map((d) => i + d).filter((j) => j >= 0 && j < px.length);
  if (around.some((j) => background.has(j))) px[i] = Math.min(source[i], ...around.map((j) => source[j]));
}

// Half linear, half rank-based: keeps detail in both the dark hair and the bright skin.
const sorted = [...px].filter((_, i) => !background.has(i)).sort((a, b) => a - b);
const lo = sorted[0];
const hi = sorted.at(-1);
const cells = [...px].map((v, i) => {
  if (background.has(i)) return -1;
  const rank = sorted.findIndex((s) => s >= v) / sorted.length;
  return Math.min(6, Math.floor((0.5 * rank + 0.5 * ((v - lo) / (hi - lo))) * 7));
});
await writeFile(new URL('portrait.json', import.meta.url), JSON.stringify({ size: N, cells }));
console.log(`portrait.json: ${N}x${N}, ${background.size} background squares`);
