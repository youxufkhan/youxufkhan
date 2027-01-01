// Draws the head-unit pieces as SVG. Lettering is outlines, so nothing needs a font. One light source everywhere: above, slightly left.
// Lettering data: Michroma ("wide") and Saira Semi Condensed ("text", "bold"). Icons: Octicons, one cup from Bootstrap Icons, brand marks from Simple Icons. Notices are in scripts/licenses.
import { readFileSync } from 'node:fs';
const read = f => JSON.parse(readFileSync(new URL(`data/${f}.json`, import.meta.url)));
const FONT = read('glyphs'), CLIP = read('carozerra-clip'), ICON = { ...read('octicons'), ...read('bootstrap-icons'), ...read('brands') };

export const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const fmt = n => n.toLocaleString('en-US');
export const count = (n, one, many = one + 's') => `${fmt(n)} ${n === 1 ? one : many}`;
const MON = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
export const day = iso => `${+iso.slice(8, 10)} ${MON[iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}`;
const r = n => +n.toFixed(2), version = v => v.replace(/^v(?=\d)/, '');

// ---------- canvas ----------
class Doc {
  // view: the part of the drawing this image shows, so neighbours can be cut from one casing
  constructor(w, h, title, view = [0, 0, w, h]) { Object.assign(this, { w, h, title, view, defs: '', css: '', motion: '', body: '', used: new Map(), id: 0, min: 99, bad: [] }); }
  add(...s) { this.body += s.join(''); return this; }
  def(s) { this.defs += s; }
  grad(tag, id, at, stops) { this.def(`<${tag} id="${id}" ${at}>${stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a == null ? '' : ` stop-opacity="${a}"`}/>`).join('')}</${tag}>`); }
  lin(id, stops, across = false) { this.grad('linearGradient', id, across ? '' : 'x2="0" y2="1"', stops); }
  rad(id, stops) { this.grad('radialGradient', id, '', stops); }
  layout(font, str) {
    const F = FONT[font], out = []; let x = 0, prev = '';
    for (const c of known(font, str)) { if (prev) x += F.k[prev + c] || 0; out.push([c, x]); x += F.g[c][0]; prev = c; }
    return [out, x];
  }
  tw(font, str, size) { return this.layout(font, str)[1] * size / 1000; }
  t(font, str, x, y, size, { fill = '#000', anchor = 'start', max = 0, low = 13 } = {}) {
    if (max) { while (size > low && this.tw(font, str, size) > max) size -= .25; str = this.cut(font, str, size, max); }
    const [glyphs, wd] = this.layout(font, str), s = size / 1000, W = wd * s, x0 = anchor === 'middle' ? x - W / 2 : anchor === 'end' ? x - W : x;
    // the tests fail on anything recorded here; the daily run still draws
    if (x0 < 0 || x0 + W > this.w || y > this.h || y - size * .7 < 0) this.bad.push(`"${str}" leaves the casing`);
    this.min = Math.min(this.min, size);
    return `<g fill="${fill}" transform="translate(${r(x0)} ${r(y)}) scale(${+s.toFixed(5)})">${glyphs.filter(([c]) => FONT[font].g[c][1]).map(([c, gx]) => {
      const k = font + c; if (!this.used.has(k)) { this.used.set(k, 'g' + this.used.size); this.def(`<path id="${this.used.get(k)}" d="${FONT[font].g[c][1]}"/>`); }
      return `<use href="#${this.used.get(k)}"${gx ? ` x="${Math.round(gx)}"` : ''}/>`;
    }).join('')}</g>`;
  }
  cut(font, str, size, max) { if (this.tw(font, str, size) <= max) return str; while (str && this.tw(font, str + '…', size) > max) str = str.slice(0, -1); return str.trimEnd() + '…'; }
  wrap(font, str, size, max) {
    const lines = []; let cur = '';
    for (const w of String(str).split(/\s+/)) { const n = cur ? cur + ' ' + w : w; if (cur && this.tw(font, n, size) > max) { lines.push(cur); cur = w; } else cur = n; }
    return [...lines, cur];
  }
  // paragraph: evened-out lines, at most `most` of them
  p(font, str, x, y, size, max, lh, { most = 9, ...o } = {}) {
    let L = this.wrap(font, str, size, max);
    if (L.length > most) L = [...L.slice(0, most - 1), L.slice(most - 1).join(' ')];
    else for (let m = max; m > 40 && this.wrap(font, str, size, m).length === L.length; m -= 4) L = this.wrap(font, str, size, m);
    this.lastY = y + (L.length - 1) * lh;
    return L.map((l, i) => this.t(font, this.cut(font, l, size, max), x, y + i * lh, size, o)).join('');
  }
  // brand marks carry their own box, and `k` so that they all look the same size
  icon(name, x, y, size, fill) { const i = ICON[name], { d, box, k } = i.d ? i : { d: i, box: 16, k: 1 }, o = size * (1 - k) / 2; return `<path d="${d}" fill="${fill}" transform="translate(${r(x + o)} ${r(y + o)}) scale(${+(size * k / box).toFixed(4)})"/>`; }
  out() {
    const [x, y, w, h] = this.view.map(r);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}" width="${w}" height="${h}" preserveAspectRatio="none" role="img"><title>${esc(this.title)}</title><style>${this.css}${this.motion && `@media (prefers-reduced-motion:no-preference){${this.motion}}`}</style><defs>${this.defs}</defs>${this.body}</svg>\n`;
  }
}
// letters the font lacks lose their accent, or are left out
const known = (font, str) => [...String(str)].flatMap(c => FONT[font].g[c] ? [c] : [...c.normalize('NFKD')].filter(x => FONT[font].g[x]));
const rect = (x, y, w, h, fill, rx = 0, a = '') => `<rect x="${r(x)}" y="${r(y)}" width="${r(w)}" height="${r(h)}"${rx ? ` rx="${rx}"` : ''} fill="${fill}" ${a}/>`;
const circ = (x, y, R, fill, a = '') => `<circle cx="${r(x)}" cy="${r(y)}" r="${r(R)}" fill="${fill}" ${a}/>`;
const path = (d, fill = 'none', a = '') => `<path d="${d}" fill="${fill}" ${a}/>`;
const line = (d, col, w = 1, o = 1, a = '') => path(d, 'none', `stroke="${col}" stroke-width="${w}"${o < 1 ? ` stroke-opacity="${o}"` : ''} ${a}`);

// ---------- hardware ----------
const TH = {
  dark: { trim: [[0, '#6b7076'], [.06, '#34383d'], [.5, '#1b1e21'], [1, '#08090a']], body: [[0, '#3b3f44'], [.05, '#2a2d31'], [.6, '#1c1f22'], [1, '#131517']], hi: '#aab1b8', lo: '#000', gloss: [[0, '#15181a'], [.5, '#090b0c'], [1, '#050606']], glass: [[0, '#020606'], [1, '#04100e']], vfd: '#8ef7e3', vfd2: '#ff8a4a', amber: '#ffc061', ghost: '#0e2421', dim: '#93cfc4', silk: '#e8ecee', mark: '#fff', alu: [[0, '#d5dadc'], [.5, '#aeb5b9'], [1, '#8b9398']], silk2: '#b3babf', key: [[0, '#6a7076'], [.12, '#474c52'], [.55, '#33373b'], [1, '#202326']], keyLo: '#0a0b0c', led: '#ffb347', metal: [.22, .74], grain: '#fff', grainO: .03, clip: ['#020a09', '#0c3b36', '#23796e', '#a9fff0'] },
  light: { trim: [[0, '#ffffff'], [.06, '#b9bdc0'], [.5, '#8f9498'], [1, '#54595d']], body: [[0, '#fdfdfc'], [.05, '#e9e9e7'], [.6, '#cfd1d2'], [1, '#aeb2b5']], hi: '#ffffff', lo: '#4a4f54', gloss: [[0, '#23272b'], [.5, '#0d0f12'], [1, '#07080a']], glass: [[0, '#01050c'], [1, '#04101f']], vfd: '#8fdcff', vfd2: '#ffffff', amber: '#e9f6ff', ghost: '#0d2034', dim: '#a5d2f0', silk: '#16191c', mark: '#000', alu: [[0, '#f4f6f6'], [.5, '#d3d8da'], [1, '#b0b7bb']], silk2: '#3a4045', key: [[0, '#ffffff'], [.12, '#eceded'], [.55, '#d2d5d7'], [1, '#a9aeb2']], keyLo: '#585d61', led: '#0a72b8', metal: [.58, 1], grain: '#000', grainO: .04, clip: ['#020814', '#0b3760', '#2372a8', '#e9f8ff'] },
};
// a canvas with the shared metal, and the casing already on it
function unit(theme, w, h, title, { view, rx = 16, box = [0, 0, w, h] } = {}) {
  const c = TH[theme], d = new Doc(w, h, title, view); d.c = c;
  for (const k of ['trim', 'body', 'key', 'gloss', 'glass']) d.lin(k, c[k]);
  d.lin('sheen', [[0, '#fff', .16], [.5, '#fff', .05], [1, '#fff', 0]]); d.lin('inshade', [[0, '#000', .85], [1, '#000', 0]]);
  d.def(`<pattern id="brush" width="130" height="7" patternUnits="userSpaceOnUse"><path d="M0 .5H90M50 2H130M0 3.5H40M70 5H130M10 6.3H100" stroke="${c.grain}" stroke-opacity="${c.grainO}" stroke-width=".7"/></pattern>`);
  const [x, y, W, H] = box;
  return d.add(rect(x, y, W, H, 'url(#trim)', rx), rect(x + 3, y + 3, W - 6, H - 6, c.lo, rx - 3, 'fill-opacity=".9"'), rect(x + 4.5, y + 4.5, W - 9, H - 9, 'url(#body)', rx - 4), rect(x + 4.5, y + 4.5, W - 9, H - 9, 'url(#brush)', rx - 4), line(`M${x + rx} ${y + 5.3}H${x + W - rx}`, c.hi, 1.2, .8));
}
// black gloss panel with the display glass in it; `inner` is drawn under the glass reflection
function display(d, x, y, w, h, inner, m = 9) {
  const { c } = d, X = x + m, Y = y + m, W = w - 2 * m, H = h - 2 * m;
  d.add(rect(x - 2, y - 1, w + 4, h + 4, c.hi, 11, 'fill-opacity=".4"'), rect(x - 1, y - 1, w + 2, h + 2, '#000', 11), rect(x, y, w, h, 'url(#gloss)', 10), rect(X, Y, W, H, 'url(#glass)', 7), inner,
    rect(X, Y, W, Math.min(14, H * .12), 'url(#inshade)', 7), rect(X + 1, Y + 1, W - 2, H * .34, 'url(#sheen)', 7), rect(X + .5, Y + .5, W - 1, H - 1, 'none', 7, 'stroke="#fff" stroke-opacity=".13"'), line(`M${X + 7} ${Y + H - .3}H${X + W - 7}`, '#fff', 1, .28));
}
// preset key: wider at the top, sits in a dark seam; an icon and a name are printed on it
function key(d, x, y, w, h, icon, text, size, { end, pad = 26, ink = d.c.silk } = {}) {
  const { c } = d, k = 5, cap = (o, b) => `M${r(x - o)} ${y - o}H${r(x + w + o)}L${r(x + w - k + o)} ${y + h - 3 + b}q-.6 3-4 3H${r(x + k + 4)}q-3.4 0-4-3z`;
  const i = icon ? size + 6 : 0, e = end ? size + 5 : 0, room = w - pad - i - e; while (size > 13 && d.tw('bold', text, size) > room) size -= .25;
  if (d.tw('bold', text, size) > room) d.bad.push(`"${text}" does not fit its key`);
  const tw = Math.min(room, d.tw('bold', text, size)), x0 = x + (w - tw - i - e) / 2, cy = y + h / 2 - .5;
  return path(cap(2.5, 2.5), c.lo, 'fill-opacity=".85"') + path(cap(0, 2.6), c.keyLo) + path(cap(0, 0), 'url(#key)') + line(`M${r(x + 1)} ${y + .8}H${r(x + w - 1)}`, '#fff', 1.2, .55) + line(`M${r(x + k + 4)} ${y + h - .6}H${r(x + w - k - 4)}`, '#000', 1, .35)
    + (icon ? d.icon(icon, x0, cy - size / 2 - .5, size + 1, ink) : '') + d.t('bold', text, x0 + i, cy + size * .36, size, { fill: c.silk, max: room }) + (end ? d.icon(end, x0 + i + tw + 6, cy - size / 2 + .5, size - 1, c.silk2) : '');
}
// a join between two metal parts. Images that sit side by side are cut exactly here, so a hairline between them looks like the join
const joint = (d, x1, y1, x2, y2) => { const v = x1 === x2; return rect(x1 - (v ? 1.3 : 0), y1 - (v ? 0 : 1.3), v ? 1.3 : x2 - x1, v ? y2 - y1 : 1.3, d.c.lo, 0, 'fill-opacity=".7"') + rect(x1, y1, v ? 1.1 : x2 - x1, v ? y2 - y1 : 1.1, d.c.hi, 0, 'fill-opacity=".45"'); };
// the profile column is 846 px wide on a desktop; cut on whole pixels there
const sharp = x => r(Math.round(x * 423 / 830) * 830 / 423);
const lamp = (d, x, y, col = d.c.led, R = 4.5) => circ(x, y, R + 2, '#000', 'fill-opacity=".55"') + circ(x, y, R, col) + circ(x - R * .3, y - R * .35, R * .35, '#fff', 'fill-opacity=".8"');
const screw = (x, y, R, a) => circ(x, y + 1, R + 1, '#000', 'fill-opacity=".5"') + circ(x, y, R, '#8a9096') + circ(x + R * .12, y + R * .15, R * .86, '#2a2d30') + `<path d="M${r(-R * .6)} 0H${r(R * .6)}M0 ${r(-R * .6)}V${r(R * .6)}" stroke="#8a9096" stroke-width="${r(R * .26)}" transform="translate(${x} ${y}) rotate(${a})"/>`;
function knob(d, x, y, R, deg) {
  const { c } = d, n = 72, [m0, m1] = c.metal, grey = v => { const k = Math.round(255 * Math.min(1, Math.max(0, v))); return `rgb(${k},${k},${Math.min(255, k + 3)})`; }; let w = '';
  for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI, b = (i + 1.3) / n * 2 * Math.PI; w += path(`M0 0L${r(R * Math.cos(a))} ${r(R * Math.sin(a))}A${R} ${R} 0 0 1 ${r(R * Math.cos(b))} ${r(R * Math.sin(b))}z`, grey(m0 + (m1 - m0) * (.5 + .5 * Math.cos(2 * (a + 2.1))) ** 1.8 * (.8 + .2 * Math.cos(a * 6)))); }
  d.lin('rim', [[0, '#fff', .9], [.5, '#888', .4], [1, '#000', .9]]); d.rad('drop', [[.6, '#000', .6], [1, '#000', 0]]);
  return `<g transform="translate(${x} ${y})">${circ(0, R * .2, R * 1.42, 'url(#drop)')}${circ(0, 0, R + 8, '#050606')}${circ(0, 0, R + 1.5, 'url(#rim)')}${w}${circ(0, 0, R * .8, 'none', 'stroke="#000" stroke-opacity=".3"')}${circ(0, .8, R * .8, 'none', 'stroke="#fff" stroke-opacity=".25" stroke-width=".8"')}<rect x="-1.8" y="${r(3 - R)}" width="3.6" height="${r(R * .36)}" rx="1.8" fill="${c.led}" transform="rotate(${deg})"/></g>`;
}
// bright metal plate, screwed on at the corners
const plate = (d, x, y, w, h) => { d.lin('alu', d.c.alu); return rect(x, y + 3, w, h, '#000', 7, 'fill-opacity=".6"') + rect(x, y, w, h, 'url(#alu)', 6) + rect(x + .7, y + .7, w - 1.4, h - 1.4, 'none', 5.5, 'stroke="#fff" stroke-opacity=".7"') + [[10, 10], [w - 10, 10], [10, h - 10], [w - 10, h - 10]].map(([a, b], j) => screw(x + a, y + b, 3.6, 20 + j * 35)).join(''); };
// 5x7 dot matrix, one hex byte per column
const DOTS = Object.fromEntries(Object.entries({ ' ': '0000000000', ',': '0050300000', '-': '0808080808', '.': '0060600000', 0: '3E5149453E', 1: '00427F4000', 2: '4261514946', 3: '2141454B31', 4: '1814127F10', 5: '2745454539', 6: '3C4A494930', 7: '0171090503', 8: '3649494936', 9: '064949291E', A: '7E1111117E', B: '7F49494936', C: '3E41414122', D: '7F4141221C', E: '7F49494941', F: '7F09090901', G: '3E4149497A', H: '7F0808087F', I: '00417F4100', J: '2040413F01', K: '7F08142241', L: '7F40404040', M: '7F020C027F', N: '7F0408107F', O: '3E4141413E', P: '7F09090906', Q: '3E4151215E', R: '7F09192946', S: '4649494931', T: '01017F0101', U: '3F4040403F', V: '1F2040201F', W: '3F4038403F', X: '6314081463', Y: '0708700807', Z: '6151494543' }).map(([k, v]) => [k, v.match(/../g).map(h => parseInt(h, 16))]));
// the unlit grid covers `cells` columns; each line is [text, colour, first row]
function matrix(d, x, y, p, cells, lines, { f = .84, rows = 7 } = {}) {
  const id = 'mx' + d.id++, q = r(p * f); let s = rect(x, y, cells * p, rows * p, `url(#${id})`);
  d.def(`<pattern id="${id}" width="${p}" height="${p}" patternUnits="userSpaceOnUse" patternTransform="translate(${r(x)} ${r(y)})"><rect width="${q}" height="${q}" fill="${d.c.ghost}"/></pattern>`);
  for (const [str, fill, r0 = 0] of lines) { let on = ''; [...str.toUpperCase()].forEach((ch, i) => (DOTS[ch] || DOTS['-']).forEach((col, cx) => { for (let b = 0; b < 7; b++) if (col >> b & 1) on += `M${r(x + (1 + i * 6 + cx) * p)} ${r(y + (r0 + b) * p)}h${q}v${q}h-${q}z`; })); s += path(on, fill); }
  return s;
}
const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
// seven-segment number, returns its width too
function digits(str, h, on, off) {
  const w = h * .54, t = h * .12, g = t * .16, a = t / 2; let lit = '', dark = '', X = 0;
  const hz = (X, Y) => `M${r(X + a + g)} ${r(Y)}l${r(a)} ${r(-a)}H${r(X + w - 2 * a - g)}l${r(a)} ${r(a)}l${r(-a)} ${r(a)}H${r(X + 2 * a + g)}z`;
  const vt = (X, Y, l) => `M${r(X)} ${r(Y + a + g)}l${r(a)} ${r(a)}V${r(Y + l - 2 * a - g)}l${r(-a)} ${r(a)}l${r(-a)} ${r(-a)}V${r(Y + 2 * a + g)}z`;
  for (const ch of str) {
    if (ch === ',') { lit += `M${r(X + t * .1)} ${r(h - t)}h${r(t)}l${r(-t * .5)} ${r(t * 2)}h${r(-t * .6)}z`; X += t * 2; continue; }
    const S = { a: hz(X, a), g: hz(X, h / 2), d: hz(X, h - a), f: vt(X + a, 0, h / 2 + a), b: vt(X + w - a, 0, h / 2 + a), e: vt(X + a, h / 2 - a, h / 2 + a), c: vt(X + w - a, h / 2 - a, h / 2 + a) };
    for (const k in S) SEG[ch].includes(k) ? lit += S[k] : dark += S[k];
    X += w + t * 1.15;
  }
  return { w: X - t * 1.15 + h * .07, at: (x, y) => `<g transform="translate(${r(x + h * .07)} ${y}) skewX(-4)">${path(dark, off)}${path(lit, on)}</g>` };
}

// ---------- the analyser ----------
// Bars stand at their true height and the top segment of each never goes out. In the first part of each cycle
// the segments under it dip and come back, like a stereo idling; then everything rests at the true heights.
const CYCLE = 14, STEP = .25, DIPS = [[[1, 5], [3.25, 3]], [[1.5, 3], [4, 4]], [[1.25, 2], [2.75, 5]], [[1.75, 4], [3.75, 2], [5.25, 3]]];
const depth = (dips, t) => Math.max(0, ...dips.map(([t0, k]) => t < t0 ? 0 : t < t0 + STEP ? Math.ceil(k / 2) : k - Math.floor((t - t0 - STEP) / (STEP * 1.5))));
function analyserMotion() {
  let css = `.a{animation:${CYCLE}s step-end infinite}`;
  DIPS.forEach((dips, p) => { for (let l = 1; l <= 5; l++) {
    let was = 1, kf = '0%{opacity:1}'; for (let t = 0; t <= 8; t += STEP) { const on = depth(dips, t) < l ? 1 : 0; if (on !== was) { kf += `${r(t / CYCLE * 100)}%{opacity:${on}}`; was = on; } }
    css += `.p${p}l${l}{animation-name:p${p}l${l}}@keyframes p${p}l${l}{${kf}}`;
  } });
  return css;
}
function analyser(d, data, x, y, w, h, { segs, hot, size, apart }) {
  const { c } = d, { weeks, best } = data, n = weeks.length, p = w / n, bw = p * .76, sh = h / segs, q = r(sh * .72), at = {}; let s = rect(x, y, w, h, 'url(#cells)');
  d.def(`<pattern id="cells" width="${p}" height="${sh}" patternUnits="userSpaceOnUse" patternTransform="translate(${x} ${y})"><rect y="${r(sh - q)}" width="${r(bw)}" height="${q}" fill="${c.ghost}"/></pattern>`);
  weeks.forEach((k, i) => {
    if (!k.n) return; // an empty week shows no bar; any work shows at least one segment
    const top = Math.max(1, Math.round(segs * k.n / best.n)), phase = (i * 7 + (i >> 2)) % 4;
    for (let j = 0; j < top; j++) { const l = top - 1 - j, g = `${l && l <= 5 ? `p${phase}l${l}` : ''}|${j >= hot ? c.vfd2 : c.vfd}`; at[g] = (at[g] || '') + `M${r(x + i * p)} ${r(y + h - j * sh - q)}h${r(bw)}v${q}h-${r(bw)}z`; }
  });
  for (const g in at) { const [cls, fill] = g.split('|'); s += path(at[g], fill, cls && `class="a ${cls}"`); }
  // scale lines at round numbers
  const unit = 10 ** Math.floor(Math.log10(best.n)), step = [.2, .5, 1, 2, 5].map(v => v * unit).find(v => v >= 1 && best.n / v < 4) ?? 1;
  for (let v = step; v <= best.n; v += step) { const Y = r(y + h - h * v / best.n); s += line(`M${x - 5} ${Y}H${x + w}`, c.dim, .8, .4, 'stroke-dasharray="1.5 4"') + d.t('text', v < 1000 ? v : `${v / 1000}k`, x - 9, Y + 4, size, { fill: c.dim, anchor: 'end' }); }
  let last = -99;
  weeks.forEach((k, i) => { const m = +k.start.slice(5, 7); if (i && m === +weeks[i - 1].start.slice(5, 7) || i - last < apart) return; const next = weeks.findIndex((q, j) => j > i && +q.start.slice(5, 7) !== m); if (!i && next < 3 || x + i * p + d.tw('text', MON[m - 1], size) > x + w + 8) return; last = i; s += d.t('text', MON[m - 1], x + i * p, y + h + size + 4, size, { fill: c.dim }); });
  return s;
}
// soft light behind lit lettering: wide translucent strokes, much cheaper to repaint than a blur
const glow = (s, col) => `<g stroke="${col}" stroke-linejoin="round" stroke-opacity=".042" fill-opacity="0">${[17, 13, 10, 7, 4].map(w => `<g stroke-width="${w}">${s}</g>`).join('')}</g>${s}`;

// ---------- hero: display on top, then one image per key ----------
const H1 = { w: 830, h: 482, cut: 374, keyY: 402, keyH: 46 }, H2 = { w: 350, h: 624, cut: 452, scale: 34, row: 43, keyH: 33 };
export function heroLayout(data, me, phone) {
  if (phone) return { display: 100, knob: 100, keys: me.projects.map(() => 50) };
  const d = new Doc(830, 482, ''), w = me.projects.map(p => d.tw('bold', p.name, 13.5) + 37), gap = (692 - w.reduce((a, b) => a + b)) / 5, x = [];
  w.reduce((at, k, i) => (x[i] = at, at + k + gap), 118);
  const cuts = [0, sharp(111), ...x.slice(1).map(v => sharp(v - gap / 2)), 830];
  return { x, w, cuts, display: 100, knob: cuts[1] / 8.3, keys: w.map((_, i) => (cuts[i + 2] - cuts[i + 1]) / 8.3) };
}
export function hero(data, me, theme, phone) {
  const S = phone ? H2 : H1, { w: W, h: H } = S, title = `${me.name}. ${me.headline}. ${count(data.total, 'contribution')} in the last year.`;
  const d = unit(theme, W, H, title, { view: [0, 0, W, S.cut], rx: phone ? 16 : 20 }), { c } = d, tag = me.headline; d.motion = analyserMotion();
  d.add(joint(d, 3, S.cut, W - 3, S.cut));
  // the dots grow until the headline fills the display: one line on a desktop, three even lines on a phone
  let n = 12; while (n < 24 && matrixWrap(tag, n).length > 3) n++;
  const headline = matrixWrap(tag, n), dot = phone ? Math.min(2.45, 295 / (n * 6 + 1)) : Math.min(2.4, 734.7 / (tag.length * 6 + 1)); if (phone ? headline.length > 3 || headline.some(l => l.length > n) : dot < 1.8) d.bad.push('the headline is too long');
  const num = digits(fmt(data.total), phone ? 38 : data.total < 1e4 ? 54 : 46, c.vfd2, c.ghost);
  const slot = (x, y, w, h) => rect(x, y, w, h, c.lo, h / 2) + rect(x + 1, y + h - 1.5, w - 2, 1.5, c.hi, 1, 'fill-opacity=".5"');
  if (!phone) {
    d.add(d.t('wide', me.login, 30, 33, 14, { fill: c.silk }), d.t('text', me.country, 800, 33, 15, { fill: c.silk, anchor: 'end' }), slot(190, 20, 530, 13));
    const n = matrix(d, 48, 76, 7.8, 68, []), best = `Best week ${fmt(data.best.n)}`, bw = d.tw('bold', best, 13.5), bx = 84 + (data.weeks.indexOf(data.best) + .4) * 698 / data.weeks.length;
    display(d, 18, 48, 794, 322, n + glow(lit(48, 76, 7.8, [[me.name, 0]], c.vfd), c.vfd)
      + num.at(776 - num.w, 76) + d.t('bold', 'contributions in the last year', 782, 153, 13.5, { fill: c.dim, anchor: 'end' })
      + matrix(d, 48, 166, dot, Math.round(734.7 / dot), [[tag, c.amber]], { f: .86 })
      + d.t('bold', best, Math.min(782 - bw, Math.max(84, bx - bw / 2)), 205, 13.5, { fill: c.vfd2 }) + analyser(d, data, 84, 212, 698, 122, { segs: 22, hot: 18, size: 13, apart: 3 }));
  } else {
    d.add(d.t('wide', me.login, 18, 31, 14, { fill: c.silk }), d.t('text', me.country, 332, 31, 16, { fill: c.silk, anchor: 'end' }), slot(18, 42, 314, 9));
    const [first, ...rest] = me.name.split(' ');
    display(d, 12, 61, 326, 384, matrix(d, 27, 80, 7.4, 40, [], { rows: 15 }) + glow(lit(27, 80, 7.4, [[first, 0], [rest.join(' '), 8]], c.vfd), c.vfd)
      + matrix(d, 27, 203, dot, Math.round(295 / dot), headline.map((l, i) => [l, c.amber, i * 9]), { rows: 25, f: .86 })
      + num.at(27, 276) + d.t('bold', 'contributions', 27 + num.w + 16, 292, 16, { fill: c.dim }) + d.t('bold', 'in the last year', 27 + num.w + 16, 312, 16, { fill: c.dim })
      + analyser(d, data, 58, 326, 266, 84, { segs: 18, hot: 15, size: 14, apart: 7 }), 7);
  }
  return d;
}
// lit dots only, for the glow
const lit = (x, y, p, lines, fill) => { const t = { c: { ghost: '' }, id: 0, def() {} }; return matrix(t, x, y, p, 0, lines.map(([s, r0]) => [s, fill, r0])).replace(/^<rect[^>]*>/, ''); };
const matrixWrap = (s, n) => s.split(' ').reduce((L, w) => { const k = L.length - 1; (L[k] + ' ' + w).trim().length <= n ? L[k] = (L[k] + ' ' + w).trim() : L.push(w); return L; }, ['']);
const heroJoints = (d, L, S, phone) => joint(d, 3, S.cut, S.w - 3, S.cut) + (phone ? '' : L.cuts.slice(1, -1).map(x => joint(d, x, S.cut, x, S.h - 4)).join(''));
// years as a volume scale: one mark a year, ten marks
function years(d, me, x, y) { const { c } = d; let s = ''; for (let i = 0; i <= 10; i++) { const a = (-135 + i * 27) * Math.PI / 180; s += line(`M${r(x + 30.5 * Math.sin(a))} ${r(y - 30.5 * Math.cos(a))}L${r(x + 35 * Math.sin(a))} ${r(y - 35 * Math.cos(a))}`, i <= me.years ? c.led : c.silk2, 2.6, i <= me.years ? 1 : .55, 'stroke-linecap="round"'); } return circ(x, y, 38.5, 'url(#body)', `stroke="${c.lo}" stroke-width="1.5"`) + s + knob(d, x, y, 20, -135 + Math.min(10, me.years) * 27); }
export function heroKnob(data, me, theme, phone) {
  const S = phone ? H2 : H1, L = heroLayout(data, me, phone), label = `${me.years}+ years`;
  const d = unit(theme, S.w, S.h, `${label} of experience`, { view: phone ? [0, S.cut, 350, S.scale] : [0, S.cut, L.cuts[1], S.h - S.cut], rx: phone ? 16 : 20 }), { c } = d; d.add(heroJoints(d, L, S, phone));
  if (!phone) return d.add(years(d, me, 64, 419), d.t('bold', label, 64, 471, 13.5, { fill: c.silk, anchor: 'middle' }));
  d.add(d.t('bold', label, 20, S.cut + 19, 16, { fill: c.silk }));
  for (let i = 1; i <= 10; i++) d.add(rect(118 + (i - 1) * 21.4, S.cut + 6, 17, 15, c.lo, 3), rect(119.5 + (i - 1) * 21.4, S.cut + 7.5, 14, 12, i <= me.years ? c.led : c.silk2, 2, i <= me.years ? '' : 'fill-opacity=".25"'));
  return d;
}
export function heroKey(data, me, theme, phone, i) {
  const S = phone ? H2 : H1, L = heroLayout(data, me, phone), p = data.projects[i], y0 = S.cut + (S.scale ?? 0) + (i >> 1) * S.row, last = i >> 1 === (me.projects.length - 1) >> 1;
  const d = unit(theme, S.w, S.h, `${p.name} on GitHub`, { view: phone ? [i % 2 * 175, y0, 175, last ? S.h - y0 : S.row] : [L.cuts[i + 1], S.cut, L.cuts[i + 2] - L.cuts[i + 1], S.h - S.cut], rx: phone ? 16 : 20 });
  return d.add(heroJoints(d, L, S, phone), phone ? key(d, i % 2 ? 179 : 17, y0 + 4, 154, S.keyH, 'repo', p.name, 15) : key(d, r(L.x[i]), S.keyY, r(L.w[i]), S.keyH, 'repo', p.name, 13.5, { pad: 16 }));
}

// ---------- projects ----------
// icon and text pairs on one line, shrunk together until they fit
const statsW = (d, items, size, gap = 20) => items.reduce((t, [i, l]) => t + (i ? size + 6 : 0) + d.tw('bold', l, size) + gap, -gap);
function stats(d, items, x, y, size, max, ink, gap = 20) {
  const ic = s => s + 6; while (size > 13 && statsW(d, items, size, gap) > max) size -= .25;
  if (statsW(d, items, size, gap) > max) d.bad.push(`"${items.map(q => q[1]).join(' ')}" does not fit its line`);
  return items.map(([i, l]) => { const s = (i === 'dot' ? circ(x + size / 2, y - size * .35, size * .33, d.c.led) : i ? d.icon(i, x, y - size * .85, size, ink) : '') + d.t('bold', l, x + (i ? ic(size) : 0), y, size, { fill: ink }); x += (i ? ic(size) : 0) + d.tw('bold', l, size) + gap; return s; }).join('');
}
const facts = (p, zeros) => [(zeros || p.stars) && ['star', count(p.stars, 'star')], (zeros || p.forks) && ['fork', count(p.forks, 'fork')], p.downloads && ['download', count(p.downloads, 'download')], p.language && ['dot', p.language], p.version && ['', `Version ${version(p.version)}`]].filter(Boolean);
// Every loop changes in steps, a few times a second. A smooth fade makes browsers repaint the whole picture 60 times a second.
// the real clip from the project: rests on its first frame, drives on, dissolves back to the start
function clip(d, x, y, k) {
  const [bg, ...lv] = d.c.clip, n = CLIP.length, rest = 4, fps = 5, T = rest + n / fps + .6, pc = t => r(t / T * 100);
  const frame = (f, a = '') => `<g ${a}><path d="M0 0H128V32H0z" fill="${bg}"/><g transform="translate(0 .5)">${f.map((q, i) => `<path d="${q}" stroke="${lv[i]}"/>`).join('')}</g></g>`;
  d.def(`<pattern id="grid" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M0 0H1V.12H.12V1H0z" fill="${bg}"/></pattern>`);
  d.css = '.f{visibility:hidden}';
  // each frame shows for one step; the last one stays while it fades out over the first
  d.motion = `.f{animation:f ${r(T)}s step-end infinite}@keyframes f{0%{visibility:visible}${pc(1 / fps)}%{visibility:hidden}}.z{animation-name:z}@keyframes z{0%{visibility:visible}${pc(1 / fps)}%{opacity:.75}${pc(1 / fps + .2)}%{opacity:.5}${pc(1 / fps + .4)}%{opacity:.25}${pc(1 / fps + .6)}%{visibility:hidden}}`;
  return `<g transform="translate(${x} ${y}) scale(${k})" stroke-width="1.03">${frame(CLIP[0])}${CLIP.slice(1).map((f, i) => frame(f, `class="f${i === n - 2 ? ' z' : ''}" style="animation-delay:${r(rest + i / fps)}s"`)).join('')}<path d="M0 0H128V32H0z" fill="url(#grid)"/></g>`;
}
// Preen's "Clean" page: the biggest items it found, bars to scale
function scan(d, ex, x, y, w, size, pitch) {
  const { c } = d, max = Math.max(...ex.rows.map(q => q[1])), bx = x + size * 7.4, bw = w - size * 12.4; let s = d.t('bold', `${ex.total} can be cleaned`, x, y + size, w > 400 ? size + 4 : size + 2, { fill: c.amber }) + d.t('text', `example scan, top ${ex.rows.length}`, x + w, y + size, size, { fill: c.dim, anchor: 'end' });
  d.def(`<pattern id="seg" width="7" height="12" patternUnits="userSpaceOnUse" patternTransform="translate(${r(bx)} 0)"><path d="M0 0h5.4v12H0z" fill="${c.ghost}"/></pattern><pattern id="on" width="7" height="12" patternUnits="userSpaceOnUse" patternTransform="translate(${r(bx)} 0)"><path d="M0 0h5.4v12H0z" fill="${c.vfd}"/></pattern>`);
  ex.rows.forEach(([name, n, label], i) => { const Y = y + size + pitch * (i + 1) + 4, all = Math.floor(bw / 7), cells = Math.max(1, Math.round(all * n / max)); s += d.t('text', name, x, Y, size, { fill: c.dim }) + rect(bx, Y - size * .72, all * 7 - 1.6, size * .72, 'url(#seg)') + rect(bx, Y - size * .72, cells * 7 - 1.6, size * .72, 'url(#on)') + d.t('bold', label, x + w, Y, size, { fill: c.vfd, anchor: 'end' }); });
  // the scan light walks down the list a row at a time, then waits
  const top = y + size + pitch * .28, rows = ex.rows.length; d.css = '.scan{opacity:0}'; d.motion = `.scan{animation:scan 12s step-end infinite}@keyframes scan{0%{opacity:0}${ex.rows.map((_, i) => `${15 + i * 8}%{opacity:.16;transform:translateY(${r(pitch * i)}px)}`).join('')}${15 + rows * 8}%{opacity:0}}`;
  return s + `<g class="scan">${rect(x - 8, top + 4, w + 16, pitch, c.vfd, 4)}</g>`;
}
// One casing in three images: the display, then the facts with the GitHub key, then the key to the project's own site.
const FEAT = { w: 830, h: 290, cut: 230, x: sharp(586) };
const glassH = p => p.repo === 'preen' ? 302 : 256;
export const featuredWide = { repo: FEAT.x / 8.3, site: 100 - FEAT.x / 8.3 };
function casing(data, theme, phone, i, part, title) {
  const p = data.projects[i], g = glassH(p), W = phone ? 350 : 830, H = phone ? g + 274 : FEAT.h, c1 = phone ? g + 90 : FEAT.cut, c2 = g + 206, rest = phone ? [[0, c1, W, c2 - c1], [0, c2, W, H - c2]] : [[0, c1, FEAT.x, H - c1], [FEAT.x, c1, W - FEAT.x, H - c1]];
  const d = unit(theme, W, H, title, { view: [[0, 0, W, c1], ...rest][part] });
  return d.add(joint(d, 3, c1, W - 3, c1), phone ? joint(d, 3, c2, W - 3, c2) : joint(d, FEAT.x, c1, FEAT.x, H - 5));
}
export function featured(data, me, theme, phone, i) {
  const p = data.projects[i], preen = p.repo === 'preen', glass = glassH(p), d = casing(data, theme, phone, i, 0, `Featured project: ${p.name}, ${p.full} on GitHub`), { c } = d;
  if (!phone) {
    d.add(lamp(d, 33, 29), d.t('wide', 'Featured project', 48, 34.5, 15, { fill: c.silk }), d.icon('repo', 800 - d.tw('bold', p.full, 18) - 25, 19, 19, c.silk), d.t('bold', p.full, 800, 35, 18, { fill: c.silk, anchor: 'end' }));
    // knurled grips either side of the glass
    for (const x of [13, 795]) { const k = o => Array.from({ length: 24 }, (_, j) => `M${x} ${r(60 + o + j * 6.6)}h22`).join(''); d.add(rect(x - 2, 52, 26, 166, c.lo, 4), rect(x, 54, 22, 162, 'url(#key)', 3), line(k(0), '#000', 2.4, .55), line(k(2), '#fff', 1, .28)); }
    const x = 534; display(d, 46, 48, 738, 174, (preen ? scan(d, me.preenExample, 76, 68, 432, 14.5, 22) : clip(d, 72, 80, 3.46)) + matrix(d, x, 74, 4, 56, []) + glow(lit(x, 74, 4, [[p.name, 0]], c.vfd), c.vfd) + d.p('bold', p.text, x + 2, 130, 16.5, 226, 22, { fill: c.dim, most: 4 }));
  } else {
    d.add(lamp(d, 27, 29), d.t('wide', 'Featured project', 42, 34.5, 15, { fill: c.silk }), d.icon('repo', 20, 49, 19, c.silk), d.t('bold', p.full, 45, 65, 18, { fill: c.silk, max: 285 }));
    display(d, 12, 80, 326, glass, matrix(d, 28, 99, 5.2, 56, []) + glow(lit(28, 99, 5.2, [[p.name, 0]], c.vfd), c.vfd) + (preen ? scan(d, me.preenExample, 30, 154, 290, 14.5, 20.5) : clip(d, 28, 156, 2.3)) + d.p('bold', p.text, 29, preen ? 306 : 260, 17.5, 294, 23, { fill: c.dim, most: 4 }), 7);
  }
  return d;
}
export function featuredRepo(data, me, theme, phone, i) {
  const p = data.projects[i], f = facts(p, true), g = glassH(p), d = casing(data, theme, phone, i, 1, `View ${p.full} on GitHub`), [x, y, lh] = phone ? [20, g + 111, 25] : [30, 253, 23], max = 312, gap = 16;
  // counts on the first line, language and version on the second; very long counts push the downloads down. Both lines share one size
  const first = p.downloads && statsW(d, f.slice(0, 3), 14, gap) <= max ? 3 : 2, lines = [f.slice(0, first), f.slice(first)]; let size = 16; while (size > 13 && lines.some(l => statsW(d, l, size, gap) > max)) size -= .25;
  return d.add(...lines.map((l, j) => stats(d, l, x, y + j * lh, size, max, d.c.silk, gap)), phone ? key(d, 18, g + 152, 314, 44, 'github', 'View on GitHub', 17, { end: 'out' }) : key(d, 372, 239, 206, 36, 'github', 'View on GitHub', 16, { end: 'out' }));
}
export function featuredSite(data, me, theme, phone, i) {
  const p = data.projects[i], d = casing(data, theme, phone, i, 2, p.siteAlt);
  return d.add(phone ? key(d, 18, glassH(p) + 215, 314, 44, p.siteIcon, p.siteText, 17, { end: 'out' }) : key(d, 594, 239, 206, 36, p.siteIcon, p.siteText, 16, { end: 'out' }));
}
// half-width unit of the same family; the gutter between two of them is part of the image
export function small(data, me, theme, phone, i) {
  const p = data.projects[i], W = phone ? 350 : 415, H = 184, odd = i % 2, x = phone || !odd ? 0 : 7, w = phone ? 350 : 408, e = x + w;
  const d = unit(theme, W, H, `${p.name}, ${p.full} on GitHub`, { box: [x, 0, w, H - 14] }), { c } = d, z = phone ? 16.5 : 16;
  d.add(d.icon('repo', x + 18, 17, 17, c.silk), d.t('bold', p.full, x + 41, 31, z, { fill: c.silk, max: w - 110 }), d.icon('github', e - 58, 17, 17, c.silk), d.icon('out', e - 33, 18, 15, c.silk2));
  const size = phone ? 17 : 16.5, lines = Math.min(2, d.wrap('bold', p.text, size, w - 58).length);
  display(d, x + 12, 44, w - 24, 86, d.p('bold', p.text, x + 28, 93 - (lines - 1) * 11.5, size, w - 58, 23, { fill: c.dim, most: 2 }), 6);
  // one line only: what does not fit is left out from the end, the alt text has it all
  const f = facts(p, false); while (f.length > 1 && statsW(d, f, 13) > w - 36) f.pop();
  return d.add(stats(d, f, x + 18, H - 29, 15, w - 36, c.silk));
}

// ---------- merged pull requests: a patch panel, one lead per pull request ----------
const BAY = { top: 48, end: 12 }, bayH = phone => phone ? 192 : 170;
const bays = (n, phone) => phone ? n : Math.ceil(n / 2);
// every bay is its own ribbed module set in the metal
function rack(data, theme, phone, view, title) {
  const W = phone ? 350 : 830, n = bays(data.merged.length, phone), h = bayH(phone), H = BAY.top + n * h + BAY.end, d = unit(theme, W, H, title, { view }); let s = '';
  d.lin('blk', [[0, '#2f3235'], [.04, '#1f2224'], [1, '#111314']]);
  d.def(`<pattern id="ribs" width="20" height="7" patternUnits="userSpaceOnUse"><path d="M0 1.5H20" stroke="#000" stroke-opacity=".45" stroke-width="2.6"/><path d="M0 3.7H20" stroke="#fff" stroke-opacity=".07"/></pattern>`);
  for (let i = 0; i <= n; i++) s += joint(d, 3, BAY.top + i * h, W - 3, BAY.top + i * h);
  const pairs = data.merged.length >> 1; if (!phone && pairs) s += joint(d, 415, BAY.top, 415, BAY.top + pairs * h);
  return d.add(s);
}
export function mergedTop(data, me, theme, phone) {
  const W = phone ? 350 : 830, d = rack(data, theme, phone, [0, 0, W, BAY.top], 'Merged into other projects'), { c } = d;
  return d.add(d.icon('merge', phone ? 18 : 28, 18, 18, c.led), d.t('wide', 'Merged into other projects', phone ? 42 : 54, 33, phone ? 14.5 : 15, { fill: c.silk, max: phone ? 290 : 0 }));
}
export const mergedEnd = (data, me, theme, phone) => { const n = bays(data.merged.length, phone), W = phone ? 350 : 830; return rack(data, theme, phone, [0, BAY.top + n * bayH(phone), W, BAY.end], ''); };
export const mergedWide = (data, phone, i) => phone || i === data.merged.length - 1 && !(i % 2);
export function mergedPlate(data, me, theme, phone, i) {
  const p = data.merged[i], W = phone ? 350 : 830, wide = mergedWide(data, phone, i), y0 = BAY.top + (phone ? i : i >> 1) * bayH(phone), x0 = !phone && i % 2 ? 415 : 0;
  const d = rack(data, theme, phone, [x0, y0, wide ? W : 415, bayH(phone)], `Merged pull request ${p.full} #${p.number}: ${p.title}`);
  const mx = x0 ? 421 : 11, mw0 = phone ? 328 : wide ? 808 : 398, mh = bayH(phone) - 12, w = mw0 - 18, h = mh - 16, x = mx + 9, y = y0 + 14, jx = x + 42, jy = y + 54, [hi, mid, lo] = i % 2 ? ['#fffaf0', '#cfc7b6', '#8d8676'] : ['#ff7a60', '#d2331c', '#7c1508'];
  d.lin('chrome', [[0, '#fff'], [.35, '#c6ccd0'], [.5, '#7c8388'], [.62, '#dfe4e7'], [1, '#6d7479']]); d.lin('plug', [[0, lo], [.28, hi], [.6, mid], [1, lo]], true);
  d.add(rect(mx - 1, y0 + 5, mw0 + 2, mh + 4, d.c.hi, 9, 'fill-opacity=".4"'), rect(mx, y0 + 5, mw0, mh + 2, '#000', 9), rect(mx + 1, y0 + 6, mw0 - 2, mh, 'url(#blk)', 8), rect(mx + 1, y0 + 6, mw0 - 2, mh, 'url(#ribs)', 8));
  d.add(plate(d, x, y, w, h));
  // jack, plug, and a short lead that runs into the panel through its own grommet
  const gy = y + h - 24, gx = jx - 11, L = `M${jx} ${jy + 28}C${jx} ${jy + 60} ${gx + 1} ${gy - 28} ${gx} ${gy}`, round = 'stroke-linecap="round"';
  d.add(circ(jx, jy, 25, '#1a1c1d'), circ(jx, jy, 22, 'url(#chrome)'), circ(jx, jy, 16, '#0b0c0d'), circ(gx, gy + 1, 13, '#fff', 'fill-opacity=".5"'), circ(gx, gy, 12.5, '#1a1c1d'), circ(gx, gy, 8.5, '#000'), line(L, lo, 11, 1, round), line(L, mid, 6.5, 1, round), path(`M${gx - 12.5} ${gy}a12.5 12.5 0 0 0 25 0h-5a7.5 7.5 0 0 1-15 0z`, '#2b2e30'),
    path(`M${jx - 13} ${jy - 13}h26v34l-5 12h-16l-5-12z`, 'url(#plug)', 'stroke="#000" stroke-opacity=".45" stroke-width="1.2"'), line([0, 1, 2, 3].map(q => `M${jx - 12} ${jy - 3 + q * 6}h24`).join(''), '#000', 2, .3));
  // signal lamp: breathes slowly, each one at its own moment
  const X = x + 84, mw = w - 106, ink = '#14171a', num = `#${p.number}`, nw = d.tw('bold', num, 19), sw = d.tw('bold', fmt(p.stars), 15.5) + 21;
  d.motion = `.sig{animation:sig 9s step-end ${r(-2 - i * 2.6)}s infinite}@keyframes sig{${[1, .8, .6, .45, .3, .45, .6, .8, 1].map((o, j) => `${j * 4}%{opacity:${o}}`).join('')}}`;
  d.add(circ(x + 69, y + 18, 5.5, '#14171a'), circ(x + 69, y + 18, 3.6, '#5a1a08'), `<g class="sig">${circ(x + 69, y + 18, 3.6, '#ff8a3c')}${circ(x + 68, y + 17, 1.2, '#fff')}</g>`);
  d.add(d.t('bold', p.repo, X, y + 40, 25, { fill: ink, max: mw - nw - 42, low: 18 }), d.icon('out', x + w - 38, y + 24, 15, ink), d.t('bold', num, x + w - 45, y + 38, 19, { fill: '#9c1f0c', anchor: 'end' }), d.p('text', p.title, X, y + 66, 17, mw, 22, { fill: ink, most: phone ? 3 : 2 }), line(`M${X} ${y + h - 42}h${mw}`, ink, 1, .35),
    d.t('text', phone || d.tw('text', `Merged ${day(p.date)}`, 15.5) + sw + 16 > mw ? day(p.date) : `Merged ${day(p.date)}`, X, y + h - 19, 15.5, { fill: ink }), d.icon('star', x + w - 22 - sw, y + h - 32, 15, ink), d.t('bold', fmt(p.stars), x + w - 22, y + h - 19, 15.5, { fill: ink, anchor: 'end' }));
  return d;
}

// ---------- calmer pieces ----------
export function patreon(data, me, theme, phone) {
  const { title, text, options, thanks } = me.patreon, W = phone ? 350 : 830, x = phone ? 30 : 34, max = W - 2 * x, size = phone ? 17 : 16.5, lh = phone ? 23 : 24, top = phone ? 64 : 62;
  const n = new Doc(W, 999, '').wrap('bold', text, size, max).length, tl = new Doc(W, 999, '').wrap('bold', thanks, size, max).length, gh = (n + tl - 1) * lh + 66, py = top + gh + 14, ph = 94, pw = phone ? 326 : 397, H = phone ? py + 2 * (ph + 10) + 64 : py + ph + 18;
  const d = unit(theme, W, H, title), { c } = d;
  d.add(d.icon('patreon', phone ? 17 : 28, phone ? 24 : 21, phone ? 24 : 26, c.mark), d.t('bold', title, phone ? 48 : 64, phone ? 43 : 42, 23, { fill: c.silk, max: phone ? 286 : 0 }));
  display(d, 12, top, W - 24, gh, d.p('bold', text, x, top + 36, size, max, lh, { fill: c.dim }) + d.p('bold', thanks, x, top + 36 + n * lh + 6, size, max, lh, { fill: c.amber }), 7);
  options.forEach(([icon, price, line], i) => {
    const X = 12 + (phone ? 0 : i * (pw + 12)), Y = py + (phone ? i * (ph + 10) : 0), ink = '#14171a', X2 = X + 84;
    d.add(plate(d, X, Y, pw, ph), circ(X + 49, Y + ph / 2 + 1, 24, '#fff', 'fill-opacity=".6"'), circ(X + 49, Y + ph / 2, 24, '#0b0c0d'), d.icon(icon, X + 37, Y + ph / 2 - (icon === 'heart' ? 11.5 : 13), 24, c.led), d.t('bold', price, X2, Y + 32, 23, { fill: ink }));
    // one sentence to a line
    line.split(/(?<=\.) /).forEach((l, j) => { if (j > 1 || d.tw('bold', l, 16) > pw - 104) d.bad.push(`"${l}" does not fit its plate`); d.add(d.t('bold', l, X2, Y + 55 + j * 21, 16, { fill: ink })); });
  });
  return d.add(phone ? key(d, 18, H - 60, 314, 44, 'patreon', 'Open Patreon', 17, { end: 'out', ink: c.mark }) : key(d, 606, 15, 206, 36, 'patreon', 'Open Patreon', 16, { end: 'out', ink: c.mark }));
}
export function activity(data, me, theme, phone) {
  const W = phone ? 350 : 830, H = phone ? 570 : 276, d = unit(theme, W, H, 'Activity on GitHub'), { c } = d, pct = v => v < .01 ? '<1%' : `${Math.round(v * 100)}%`;
  d.add(d.t('wide', 'Activity', phone ? 20 : 30, 34.5, 15, { fill: c.silk }));
  const block = (x, y, n, l1, l2, h) => d.t('bold', n, x, y + h, h * 1.3, { fill: c.vfd }) + d.t('bold', l1, x, y + h + 25, 16, { fill: c.dim }) + d.t('text', l2, x, y + h + 46, 15, { fill: c.dim });
  const nums = [[fmt(data.total), 'contributions', 'in the last year'], [fmt(data.best.n), 'in the best week', `from ${day(data.best.start)}`], [fmt(data.streak), data.streak === 1 ? 'day in a row' : 'days in a row', 'current streak']];
  const langs = (x, y, w, lh) => d.t('bold', 'Languages in my public repos', x, y, 15, { fill: c.dim }) + d.t('text', 'active in the last 12 months', x, y + 20, 15, { fill: c.dim }) + (data.languages.length ? '' : d.t('text', 'No code in this period', x, y + 52, 15, { fill: c.vfd })) + data.languages.map((l, i) => { const Y = y + 48 + i * lh, bx = x + 92, bw = w - 142; return d.t('text', l.name, x, Y, 15, { fill: c.dim, max: 86 }) + rect(bx, Y - 10, bw, 9, c.ghost, 2) + rect(bx, Y - 10, Math.max(3, bw * l.share), 9, c.vfd, 2) + d.t('bold', pct(l.share), x + w, Y, 15, { fill: c.vfd, anchor: 'end' }); }).join('');
  const latest = (x, y, max) => d.t('bold', 'Latest public work', x, y, 15, { fill: c.dim }) + d.icon('repo', x, y + 11, 17, c.amber) + d.t('bold', data.latest.name, x + 24, y + 25, 18, { fill: c.amber, max });
  if (!phone) display(d, 12, 48, 806, 214, nums.map((n, i) => block(40 + [0, 164, 306][i], 80, ...n, 32)).join('') + line('M40 190H472', c.dim, 1, .25) + latest(40, 214, 300) + d.t('text', day(data.latest.date), 472, 239, 15, { fill: c.dim, anchor: 'end' }) + line('M496 74V238', c.dim, 1, .25) + langs(520, 84, 272, 21.5));
  else display(d, 12, 48, 326, 508, block(30, 74, ...nums[0], 30) + block(30, 172, ...nums[1], 26) + block(190, 172, ...nums[2], 26) + line('M30 268H320', c.dim, 1, .25) + langs(30, 293, 290, 24) + line('M30 484H320', c.dim, 1, .25) + latest(30, 506, 160) + d.t('text', day(data.latest.date), 320, 531, 15, { fill: c.dim, anchor: 'end' }), 7);
  return d;
}
export function stack(data, me, theme, phone) {
  const W = phone ? 350 : 830, size = phone ? 17 : 17.5, lh = 25, m = new Doc(W, 999, ''), room = phone ? 290 : 580, gap = 18;
  // names never break across lines
  const rows = me.stack.map(([label, names]) => { const L = [[]]; let x = 0; for (const n of names) { const w = m.tw('bold', n, size); if (x + w > room) { L.push([]); x = 0; } L.at(-1).push([n, x]); x += w + gap; } return [label, L]; });
  const hs = rows.map(([, L]) => L.length * lh + (phone ? 42 : 20)), H = 62 + hs.reduce((a, b) => a + b + 8, 0), d = unit(theme, W, H, 'Tech stack'), { c } = d; let y = 48;
  d.add(d.t('wide', 'Tech stack', phone ? 20 : 30, 34.5, 15, { fill: c.silk }));
  rows.forEach(([label, L], k) => {
    const x = phone ? 30 : 212, top = y + (phone ? 50 : 28);
    d.add(rect(11, y - 1, W - 22, hs[k] + 4, c.hi, 8, 'fill-opacity=".4"'), rect(12, y - 1, W - 24, hs[k] + 2, '#000', 8), rect(13, y, W - 26, hs[k], 'url(#gloss)', 7), d.t('text', label, 30, phone ? y + 25 : top, 16, { fill: c.dim }), ...L.flatMap((l, j) => l.map(([n, dx]) => d.t('bold', n, x + dx, top + j * lh, size, { fill: c.vfd }))));
    y += hs[k] + 8;
  });
  return d;
}
// six on one row, each key as wide as its name needs; two to a row on a phone
export function socialCuts(me, phone) {
  if (phone) return [0, 175, 350];
  const d = new Doc(830, 99, ''), w = me.socials.map(([name]) => d.tw('bold', name, 16)), spare = (830 - w.reduce((a, b) => a + b)) / w.length; let at = 0;
  return [0, ...w.map(k => sharp(at += k + spare))];
}
export function social(data, me, theme, phone, i) {
  const [name, , icon] = me.socials[i], cuts = socialCuts(me, phone), per = cuts.length - 1, W = cuts[per], rows = Math.ceil(me.socials.length / per), rh = phone ? 52 : 47, top = 10, H = rows * rh + top + 13, row = Math.floor(i / per), col = i % per, y = top + row * rh, x0 = cuts[col], x1 = cuts[col + 1];
  const d = unit(theme, W, H, name, { view: [x0, row ? y : 0, x1 - x0, row === rows - 1 ? H - (row ? y : 0) : row ? rh : y + rh] }), pad = phone ? 16 : 20, x = col ? x0 + 5 : pad, e = col === per - 1 ? W - pad : x1 - 5;
  for (const k of cuts.slice(1, -1)) d.add(joint(d, k, 7, k, H - 5));
  return d.add(key(d, x, y + 5, e - x, rh - 10, icon, name, 16, { pad: 16, ink: d.c.mark }));
}
