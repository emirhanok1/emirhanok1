// Draws every card (light + dark) into profile/cards/ and writes README.md.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import * as icons from 'simple-icons';
import subsetFont from 'subset-font';

const dir = new URL('./', import.meta.url);
const json = async (path) => JSON.parse(await readFile(new URL(path, dir), 'utf8'));
const config = await json('config.json');
const portrait = await json('portrait.json');
const real = await json('data/github.json').catch(() => null);
const data = real ?? sampleData();

// latin-ext holds the Turkish letters (ğ, ş, İ) that the latin file lacks.
const fontFile = (subset, weight) =>
  readFile(new URL(`../node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-${subset}-${weight}-normal.woff2`, dir));
const fonts = {};
for (const weight of [400, 700]) fonts[weight] = { J: await fontFile('latin', weight), K: await fontFile('latin-ext', weight) };

const THEMES = {
  light: {
    card: '#EFF5FC', border: '#CBDDF0', text: '#0A1A2E', dim: '#4F6885', accent: '#1F6FEB', tile: '#E1ECF8',
    levels: ['#DCE8F5', '#B0D0F5', '#6AA9EE', '#1F6FEB', '#0B3D91'],
    face: ['#0A2F70', '#0F479F', '#1F6FEB', '#4C90EF', '#7FB2F3', '#A6CBF7', '#C3DCF9'],
    langs: ['#0B3D91', '#1F6FEB', '#6AA9EE', '#0E8FA8', '#5FC9D8', '#A9BDD3'],
  },
  dark: {
    card: '#0A111C', border: '#1A2C44', text: '#EFF5FC', dim: '#8AA3BF', accent: '#3D8BFF', tile: '#111D2E',
    levels: ['#122033', '#0D3A73', '#1459B3', '#2F81F7', '#79BBFF'],
    face: ['#12305A', '#15427F', '#1757AB', '#2170DB', '#3D8BFF', '#79B4FF', '#B9DAFF'],
    langs: ['#2F81F7', '#79BBFF', '#1459B3', '#22B8CF', '#8CE3EF', '#4A6180'],
  },
};
const LANGUAGE_COLORS = { JavaScript: '#F1E05A', TypeScript: '#3178C6', Python: '#3572A5', PHP: '#4F5D95', Java: '#B07219' };

// 5x7 pixel font, one 5-bit number per row.
const GLYPHS = {
  A: [14, 17, 17, 31, 17, 17, 17], E: [31, 16, 16, 30, 16, 16, 31], H: [17, 17, 17, 31, 17, 17, 17],
  I: [14, 4, 4, 4, 4, 4, 14], M: [17, 27, 21, 21, 17, 17, 17], N: [17, 25, 21, 19, 17, 17, 17],
  R: [30, 17, 17, 30, 20, 18, 17],
};
GLYPHS['İ'] = GLYPHS.I; // its dot is drawn two rows above the letter

const LOOP = 13; // seconds
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const r = (n) => +n.toFixed(2);
const rect = (x, y, w, h, fill, rx = 2, extra = '') =>
  `<rect x="${r(x)}" y="${r(y)}" width="${r(w)}" height="${r(h)}" rx="${rx}" fill="${fill}"${extra}/>`;
const text = (x, y, size, fill, value, { bold, anchor } = {}) =>
  `<text x="${r(x)}" y="${r(y)}" font-size="${size}" fill="${fill}"${bold ? ' font-weight="700"' : ''}${anchor ? ` text-anchor="${anchor}"` : ''}>${esc(value)}</text>`;
const anim = (kind, delay, inner) => `<g class="${kind}" style="animation-delay:${r(delay)}s">${inner}</g>`;
const icon = (path, x, y, size, fill) =>
  `<path transform="translate(${r(x)} ${r(y)}) scale(${r(size / 24)})" fill="${fill}" d="${path}"/>`;
const heading = (t, title, command) =>
  rect(32, 29, 12, 12, t.accent) + text(56, 42, 18, t.text, title, { bold: true }) +
  text(56 + title.length * 10.8 + 14, 42, 16, t.dim, command);

function wrap(value, max) {
  const lines = [''];
  for (const word of value.split(' ')) {
    if ((lines.at(-1) + ' ' + word).trim().length > max) lines.push(word);
    else lines[lines.length - 1] = (lines.at(-1) + ' ' + word).trim();
  }
  return lines;
}

function seededRandom(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

function sampleData() {
  const random = seededRandom(7);
  const start = Date.now() - 370 * 864e5;
  const weeks = Array.from({ length: 53 }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => ({
      date: new Date(start + (w * 7 + d) * 864e5).toISOString().slice(0, 10),
      count: random() > 0.6 ? Math.ceil(random() * 9) : 0,
      weekday: d,
    })));
  return {
    total: weeks.flat().reduce((sum, d) => sum + d.count, 0),
    repos: 10,
    languages: { TypeScript: 40, Python: 30, PHP: 20, Java: 10 },
    weeks,
  };
}

const days = data.weeks.flat();
let longest = [];
let run = [];
for (const day of days) {
  run = day.count ? [...run, day] : [];
  if (run.length > longest.length) longest = run;
}
const activeDays = days.filter((d) => d.count).length;

async function svg(t, width, height, label, body, sampled = false) {
  if (sampled && !real) body += text(width - 32, 42, 14, t.dim, 'Örnek veri', { anchor: 'end' });
  const faces = [];
  for (const weight of [400, 700]) {
    const used = [...body.matchAll(/<text([^>]*)>([^<]*)</g)]
      .filter((m) => m[1].includes('font-weight="700"') === (weight === 700))
      .map((m) => m[2]).join('');
    if (!used) continue;
    const chars = used.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
    for (const [family, file] of Object.entries(fonts[weight])) {
      const wanted = family === 'J' ? chars : chars.replace(/[\u0000-\u00ff]/g, '');
      if (!wanted) continue;
      const font = await subsetFont(file, wanted, { targetFormat: 'woff2' });
      faces.push(`@font-face{font-family:${family};font-weight:${weight};src:url(data:font/woff2;base64,${font.toString('base64')})}`);
    }
  }
  const style = `${faces.join('')}text{font-family:J,K,monospace;white-space:pre}
@media(prefers-reduced-motion:no-preference){
.fade,.pop,.drop,.flip,.draw,.sweep{animation:${LOOP}s ease-out infinite backwards}
.pop,.flip{transform-box:fill-box;transform-origin:center}.draw{transform-box:fill-box;transform-origin:top}
.fade{animation-name:fade}.pop{animation-name:pop}.drop{animation-name:drop}.flip{animation-name:flip}.draw{animation-name:draw}.sweep{animation-name:sweep}}
@keyframes fade{0%{opacity:0}3%,90%{opacity:1}94%,100%{opacity:0}}
@keyframes pop{0%{opacity:0;transform:scale(.2)}2.5%{opacity:1;transform:scale(1.12)}4%,90%{opacity:1;transform:none}94%,100%{opacity:0;transform:scale(.2)}}
@keyframes drop{0%{opacity:0;transform:translateY(-60px)}3%,90%{opacity:1;transform:none}94%,100%{opacity:0;transform:none}}
@keyframes flip{0%{opacity:0;transform:scaleX(0)}4%,90%{opacity:1;transform:none}94%,100%{opacity:0;transform:scaleX(0)}}
@keyframes draw{0%{transform:scaleY(0)}14%,90%{transform:none}94%,100%{transform:scaleY(0)}}
@keyframes sweep{0%{transform:none}14%,100%{transform:translateX(1100px)}}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${esc(label)}"><style>${style}</style>` +
    `<rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="16" fill="${t.card}" stroke="${t.border}" stroke-width="2"/>${body}</svg>`;
}

function header(t) {
  let body = '';
  // Portrait: one animated group per diagonal instead of one per square.
  const pitch = 356 / portrait.size;
  const diagonals = {};
  let empty = '';
  portrait.cells.forEach((level, i) => {
    const x = i % portrait.size;
    const y = Math.floor(i / portrait.size);
    const draw = (fill) => rect(32 + x * pitch, 32 + y * pitch, pitch - 1.2, pitch - 1.2, fill, 1.5);
    if (level < 0) empty += draw(t.levels[0]);
    else diagonals[x + y] = (diagonals[x + y] ?? '') + draw(t.face[level]);
  });
  body += `<g opacity=".55">${empty}</g>`;
  for (const [d, squares] of Object.entries(diagonals)) body += anim('fade', d * 0.018, squares);

  // Name on a contribution grid.
  const columns = config.name.length * 6 + 3;
  const step = 816 / columns;
  const rows = 11;
  const random = seededRandom(42);
  const lit = Array.from({ length: columns }, () => []);
  [...config.name].forEach((letter, l) => GLYPHS[letter].forEach((bits, y) => {
    for (let x = 0; x < 5; x++) if (bits & (16 >> x)) lit[2 + l * 6 + x].push(2 + y);
  }));
  [...config.name].forEach((letter, l) => letter === 'İ' && lit[4 + l * 6].push(0));
  const square = (x, y, fill) => rect(424 + x * step, 52 + y * step, step - 3, step - 3, fill, 3);
  let clip = '';
  for (let x = 0; x < columns; x++) {
    let noise = '';
    let name = '';
    for (let y = 0; y < rows; y++) {
      body += square(x, y, t.levels[0]);
      if (random() > 0.7) noise += square(x, y, t.levels[1]);
      if (lit[x].includes(y)) name += square(x, y, t.accent);
    }
    body += `<g opacity=".45">${noise}</g>`;
    if (name) body += anim('fade', 0.9 + x * 0.035, name);
    clip += name;
  }
  body += `<defs><clipPath id="n">${clip}</clipPath><linearGradient id="s"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".6"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>`;
  body += `<g clip-path="url(#n)"><rect class="sweep" style="animation-delay:3.2s" x="240" y="40" width="170" height="240" fill="url(#s)"/></g>`;
  const y = 52 + rows * step;
  body += anim('fade', 2.2, text(424, y + 48, 25, t.text, config.role, { bold: true }));
  body += anim('fade', 2.5, rect(424, y + 74, 13, 13, t.accent, 3) + text(448, y + 87, 19, t.dim, config.location));
  return svg(t, 1280, 420, `${config.name}: ${config.role}`, body);
}

function about(t) {
  const top = 88;
  const gap = 42;
  const last = config.about.length - 1;
  let body = heading(t, 'hakkımda', 'git log --graph');
  body += `<rect class="draw" x="45" y="${top}" width="3" height="${last * gap}" fill="${t.accent}"/>`;
  config.about.forEach((line, i) => {
    const y = top + i * gap;
    const hash = createHash('sha1').update(line.text).digest('hex').slice(0, 7);
    let row = rect(38, y - 8, 17, 17, i ? t.accent : t.card, 4, i ? '' : ` stroke="${t.accent}" stroke-width="3"`);
    row += text(76, y + 7, 19, t.dim, hash);
    let x = 170;
    if (!i) {
      row += text(x, y + 7, 19, t.accent, '(HEAD -> main)', { bold: true });
      x += 172;
    }
    row += text(x, y + 7, 19, t.text, line.text) + text(1248, y + 7, 17, t.dim, line.date, { anchor: 'end' });
    body += anim('fade', 0.2 + i * 0.32, row);
  });
  return svg(t, 1280, top + last * gap + 44, `Hakkımda: ${config.about.map((l) => l.text).join('; ')}`, body);
}

function luminance(hex) {
  const [red, green, blue] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function stack(t, theme) {
  const pitch = 1230 / 8;
  let body = heading(t, 'teknolojiler', `ls ~/stack | wc -l  ${config.stack.length}`);
  config.stack.forEach((tool, i) => {
    const x = 32 + (i % 8) * pitch;
    const y = 66 + Math.floor(i / 8) * 144;
    const center = x + 70;
    let tile = rect(x, y, 140, 130, t.tile, 12, ` stroke="${t.border}"`);
    if (tool.icon) {
      const { path, hex } = icons[`si${tool.icon}`];
      const l = luminance(hex);
      const unreadable = theme === 'dark' ? l < 0.2 : l > 0.68;
      tile += icon(path, center - 25, y + 22, 50, unreadable ? t.text : `#${hex}`);
    } else tile += text(center, y + 61, 40, t.accent, tool.text, { bold: true, anchor: 'middle' });
    tile += text(center, y + 108, 16, t.text, tool.name, { bold: true, anchor: 'middle' });
    body += anim('flip', 0.1 + i * 0.1, tile);
  });
  return svg(t, 1280, 66 + Math.ceil(config.stack.length / 8) * 144 + 18, `Teknolojiler: ${config.stack.map((s) => s.name).join(', ')}`, body);
}

function stats(t) {
  const values = [['katkı', data.total], ['aktif gün', activeDays], ['en uzun seri', longest.length], ['repo', data.repos]];
  const max = Math.log(Math.max(...values.map((v) => v[1])) + 1);
  let body = heading(t, 'istatistikler', 'son 12 ay');
  values.forEach(([label, value], i) => {
    const x = 42 + i * 145;
    const blocks = value ? Math.max(1, Math.round((Math.log(value + 1) / max) * 10)) : 0;
    for (let b = 0; b < blocks; b++) {
      const fill = t.levels[1 + Math.min(3, Math.floor((b / 10) * 4))];
      body += anim('drop', 0.1 + i * 0.12 + b * 0.09, rect(x, 326 - b * 22, 53, 18, fill, 4) + rect(x + 57, 326 - b * 22, 53, 18, fill, 4));
    }
    body += anim('fade', 1.2 + i * 0.12, text(x + 55, 314 - blocks * 22 + 18, 25, t.text, value, { bold: true, anchor: 'middle' }));
    body += text(x + 55, 374, 15, t.dim, label, { anchor: 'middle' });
  });
  return svg(t, 630, 400, `Son 12 ay: ${values.map((v) => v.join(' ')).join(', ')}`, body, true);
}

function languages(t) {
  const sorted = Object.entries(data.languages).sort((a, b) => b[1] - a[1]);
  const total = sorted.reduce((sum, l) => sum + l[1], 0);
  const top = sorted.slice(0, 5);
  const rest = total - top.reduce((sum, l) => sum + l[1], 0);
  if (rest) top.push(['Diğer', rest]);
  // Largest remainder, so the squares always add up to 100.
  const shares = top.map(([name, size], i) => ({ name, i, exact: (size / total) * 100, squares: Math.floor((size / total) * 100) }));
  const missing = 100 - shares.reduce((sum, s) => sum + s.squares, 0);
  [...shares].sort((a, b) => b.exact - b.squares - (a.exact - a.squares)).slice(0, missing).forEach((s) => s.squares++);

  let body = heading(t, 'diller', '1 kare = %1');
  const cells = shares.flatMap((s) => Array(s.squares).fill(t.langs[s.i]));
  cells.forEach((fill, i) => {
    body += anim('pop', 0.1 + i * 0.022, rect(36 + (i % 10) * 30, 74 + Math.floor(i / 10) * 30, 26, 26, fill, 5));
  });
  shares.forEach((s, i) => {
    const y = 104 + i * 46;
    body += anim('fade', 0.3 + i * 0.3, rect(372, y - 14, 17, 17, t.langs[i], 4) + text(402, y, 18, t.text, s.name) + text(598, y, 18, t.dim, `%${s.squares}`, { anchor: 'end' }));
  });
  return svg(t, 630, 400, `Diller: ${shares.map((s) => `${s.name} %${s.squares}`).join(', ')}`, body, true);
}

function streak(t) {
  const inStreak = new Map(longest.map((d, i) => [d.date, i]));
  const pitch = 17.4;
  const level = (count) => (count === 0 ? 0 : count < 3 ? 1 : count < 7 ? 2 : 3);
  let body = heading(t, 'seri', 'bir yıllık katkı');
  let highlight = '';
  data.weeks.forEach((week, w) => {
    let column = '';
    for (const day of week) {
      const at = [36 + w * pitch, 78 + day.weekday * pitch, pitch - 3.4, pitch - 3.4];
      column += rect(...at, t.levels[level(day.count)], 3);
      if (inStreak.has(day.date)) highlight += anim('pop', 1.8 + inStreak.get(day.date) * 0.18, rect(...at, t.levels[4], 3, ` stroke="${t.text}" stroke-width="1.5"`));
    }
    body += anim('fade', w * 0.03, column);
  });
  body += highlight;
  const format = (date) => new Date(date).toLocaleDateString('tr-TR', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const range = longest.length ? `${format(longest[0].date)} - ${format(longest.at(-1).date)}` : '';
  [[data.total, 'katkı', 'son 12 ay'], [longest.length, 'günlük en uzun seri', range]].forEach(([value, label, note], i) => {
    const y = 104 + i * 68;
    const x = 1004 + String(value).length * 21.6 + 14;
    body += anim('fade', 1.6 + i * 0.4, text(1004, y, 36, t.accent, value, { bold: true }) + text(x, y - 13, 16, t.text, label) + text(x, y + 7, 14, t.dim, note));
  });
  return svg(t, 1280, 224, `Son bir yılda ${data.total} katkı, en uzun seri ${longest.length} gün`, body, true);
}

const projectsHeading = (t) => svg(t, 1280, 70, 'Projeler', heading(t, 'projeler', 'ls ~/projeler'));

function project(t, p) {
  let body = anim('pop', 0.1, rect(32, 32, 18, 18, t.accent, 4)) + anim('fade', 0.2, text(64, 49, 23, t.text, p.name, { bold: true }));
  wrap(p.description, 50).forEach((line, i) => (body += anim('fade', 0.5 + i * 0.2, text(32, 92 + i * 28, 18, t.dim, line))));
  let x = 32;
  let tags = `<circle cx="${x + 7}" cy="170" r="7" fill="${LANGUAGE_COLORS[p.language]}"/>` + text(x + 24, 176, 16, t.text, p.language);
  x += 24 + p.language.length * 9.6 + 22;
  for (const tag of p.tags) {
    const width = tag.length * 9 + 22;
    tags += rect(x, 155, width, 30, t.tile, 8, ` stroke="${t.border}"`) + text(x + 11, 175, 15, t.accent, tag);
    x += width + 10;
  }
  return svg(t, 630, 210, `${p.name}: ${p.description}`, body + anim('fade', 0.9, tags));
}

function link(t, l) {
  let mark;
  if (l.icon === 'linkedin') mark = rect(32, 21, 28, 28, t.accent, 5) + text(46, 42, 19, t.card, 'in', { bold: true, anchor: 'middle' });
  else mark = icon(icons.siGithub.path, 32, 21, 28, t.text);
  return svg(t, 630, 70, l.name, anim('pop', 0.1, mark) + anim('fade', 0.3, text(78, 42, 20, t.text, l.name, { bold: true })) + text(598, 42, 20, t.accent, '>', { bold: true, anchor: 'end' }));
}

function footer(t) {
  let body = text(32, 44, 18, t.accent, '$', { bold: true }) + text(54, 44, 18, t.text, 'git push origin main');
  for (let i = 0; i < 32; i++) {
    const at = [310 + i * 20, 29, 16, 16];
    body += rect(...at, t.levels[0], 4) + anim('pop', 0.4 + i * 0.07, rect(...at, t.accent, 4));
  }
  return svg(t, 1280, 74, 'git push origin main: Her şey güncel', body + anim('fade', 2.8, text(1248, 44, 18, t.dim, 'Her şey güncel', { anchor: 'end' })));
}

const cards = { header, about, stack, stats, languages, streak, projects: projectsHeading, footer };
config.projects.forEach((p, i) => (cards[`project-${i + 1}`] = (t) => project(t, p)));
config.links.forEach((l, i) => (cards[`link-${i + 1}`] = (t) => link(t, l)));

await rm(new URL('cards/', dir), { recursive: true, force: true });
await mkdir(new URL('cards/', dir), { recursive: true });
const alts = {};
for (const [name, draw] of Object.entries(cards)) {
  for (const [theme, colors] of Object.entries(THEMES)) {
    const content = await draw(colors, theme);
    alts[name] = content.match(/aria-label="([^"]*)"/)[1];
    await writeFile(new URL(`cards/${name}-${theme}.svg`, dir), content);
  }
}

const picture = (name, width) =>
  `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg"><img src="profile/cards/${name}-light.svg" width="${width}" alt="${alts[name]}"></picture>`;
const linked = (name, url) => (url ? `<a href="${url}">${picture(name, '49%')}</a>` : picture(name, '49%'));
const pairs = (items, prefix) => {
  const out = [];
  for (let i = 0; i < items.length; i += 2) {
    out.push(items.slice(i, i + 2).map((item, j) => linked(`${prefix}-${i + j + 1}`, item.url)).join('\n'));
  }
  return out;
};
const sections = [
  ...['header', 'about', 'stack'].map((name) => picture(name, '100%')),
  `${picture('stats', '49%')}\n${picture('languages', '49%')}`,
  picture('streak', '100%'),
  picture('projects', '100%'),
  ...pairs(config.projects, 'project'),
  ...pairs(config.links, 'link'),
  picture('footer', '100%'),
];
await writeFile(new URL('../README.md', dir), sections.map((s) => `<p align="center">\n${s}\n</p>\n`).join('\n'));
console.log(`Rendered ${Object.keys(cards).length * 2} cards${real ? '' : ' with sample data'}.`);
