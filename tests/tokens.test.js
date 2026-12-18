// The 2.0 design tokens (css/tokens.css) stay readable in both themes and are
// used the way they are meant. Pure Node, no browser, under a second.
//
// Why (2.6.3): on the Voice page a take that scored 60-79 showed an empty
// circle and a kept take's star vanished, in BOTH themes: the two rules used
// --sl-accent-ink, the text ON an amber fill, as amber text on a card (near
// black on a dark card, white on a white one). In the light theme amber text,
// the label of an amber button, green status text and the status badges were
// also below 4.5:1. CSS draws a wrong pairing without a sign; no browser suite
// looks at colours.
//
//   T1  contrast in both themes, computed from the two blocks of
//       css/tokens.css (a translucent fill is composited over what it lies
//       on): text 4.5:1. PAIRS below is the list.
//   T2  every var(--sl-...) in css/, js/ and index.html names a token that
//       css/tokens.css defines (a misspelt token is dropped without a sign)
//   T3  amber TEXT uses --sl-accent-text: no `color: var(--sl-accent)`, and
//       `color: var(--sl-accent-ink)` only in a rule whose background is
//       var(--sl-accent)
//   T4  css/tokens.css is the first stylesheet of index.html
const fs = require('fs'), path = require('path');
const env = require('./env');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const read = name => fs.readFileSync(path.join(env.ROOT, name), 'utf8');
const list = a => a.length ? '\n    ' + a.join('\n    ') : '';
function walk(dir, ext) {
  let out = [];
  for (const e of fs.readdirSync(path.join(env.ROOT, dir), { withFileTypes: true })) {
    const p = dir + '/' + e.name;
    if (e.isDirectory()) out = out.concat(walk(p, ext)); else if (e.isFile() && p.endsWith(ext)) out.push(p);
  }
  return out.sort();
}

const TOKENS = 'css/tokens.css';
const css = read(TOKENS);

// ---- the two theme blocks -----------------------------------------------------
function block(sel) {
  const i = css.indexOf(sel + ' {');
  if (i < 0) return null;
  const body = css.slice(i, css.indexOf('\n}', i)), out = {};
  body.replace(/(--sl-[a-z0-9-]+)\s*:\s*([^;]+);/g, (m, k, v) => { out[k] = v.trim(); });
  return out;
}
const DARK = block(':root'), LIGHT_ONLY = block(':root[data-theme="light"]');
ok(DARK && LIGHT_ONLY, 'css/tokens.css has the :root block and the light block');
const THEMES = { dark: DARK || {}, light: Object.assign({}, DARK, LIGHT_ONLY) };

function rgba(v, T, seen) {
  v = String(v || '').trim();
  const m = v.match(/^var\((--sl-[a-z0-9-]+)\)$/);
  if (m) { if ((seen = seen || []).includes(m[1])) return null; return rgba(T[m[1]], T, seen.concat(m[1])); }
  let h = v.match(/^#([0-9a-f]{6})$/i);
  if (h) { const n = parseInt(h[1], 16); return [n >> 16 & 255, n >> 8 & 255, n & 255, 1]; }
  h = v.match(/^#([0-9a-f]{3})$/i);
  if (h) return h[1].split('').map(c => parseInt(c + c, 16)).concat(1);
  const r = v.match(/^rgba?\(([^)]+)\)$/);
  if (r) { const p = r[1].split(',').map(s => parseFloat(s)); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; }
  return null;
}
const over = (fg, bg) => [0, 1, 2].map(i => fg[i] * fg[3] + bg[i] * (1 - fg[3])).concat(1);
const alpha = (c, a) => [c[0], c[1], c[2], a];
function lum(c) {
  const f = x => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
}
const ratio = (a, b) => { const A = lum(a), B = lum(b); return (Math.max(A, B) + 0.05) / (Math.min(A, B) + 0.05); };

// ---- T1: the pairs ---------------------------------------------------------------
// [text, its ground(s), what it is]. A ground is a token, or {tint, pct}: that colour at pct % over each surface
// (color-mix(in srgb, X N%, transparent) and the translucent --sl-accent-soft both lie on the surface below).
const SURFACES = ['--sl-bg', '--sl-bg-raised', '--sl-surface', '--sl-surface-2'];
const TEXT = 4.5;
const PAIRS = [
  ['--sl-ink', SURFACES, 'text'],
  ['--sl-ink-muted', SURFACES, 'muted text'],
  ['--sl-accent-text', SURFACES, 'amber text'],
  ['--sl-ok', SURFACES, 'status text'],
  ['--sl-warn', SURFACES, 'status text'],
  ['--sl-bad', SURFACES, 'status text'],
  ['--sl-ink', [{ tint: '--sl-accent-soft' }], 'text on an amber-tinted fill (a chosen take, a pressed chip)'],
  ['--sl-accent-text', [{ tint: '--sl-accent-soft' }], 'amber text on an amber-tinted fill'],
  ['--sl-ok', [{ tint: '--sl-ok', pct: 15 }], 'a green badge (Follow Spotify: sure / likely, thumbs up)'],
  ['--sl-warn', [{ tint: '--sl-warn', pct: 15 }], 'an orange badge (Follow Spotify: a guess)'],
  ['--sl-bad', [{ tint: '--sl-bad', pct: 15 }], 'a red badge (Follow Spotify: unsure, thumbs down)'],
  ['--sl-accent-ink', ['--sl-accent'], 'the label of an amber button']
];
for (const [theme, T] of Object.entries(THEMES)) {
  for (const [tok, grounds, what] of PAIRS) {
    const bad = [], lows = [];
    const fg = rgba(T[tok], T);
    let missing = !fg;
    for (const g of grounds) {
      const pairs = typeof g === 'string' ? [[g, rgba(T[g], T)]]
        : SURFACES.map(s => {
          const t = rgba(T[g.tint], T), base = rgba(T[s], T);
          if (!t || !base) return [s, null];
          return [g.tint + (g.pct ? ' ' + g.pct + '%' : '') + ' over ' + s, over(g.pct ? alpha(t, g.pct / 100) : t, base)];
        });
      for (const [name, bg] of pairs) {
        if (!bg || !fg) { missing = true; continue; }
        const r = ratio(over(fg, bg), bg);
        lows.push(r);
        if (r < TEXT) bad.push(name + ' ' + r.toFixed(2) + ':1');
      }
    }
    ok(!missing && !bad.length, theme + ': ' + tok + ' on ' + (grounds.length === 1 && typeof grounds[0] === 'string' ? grounds[0] : grounds === SURFACES ? 'the four surfaces' : 'its tint over the four surfaces') +
      ' >= ' + TEXT + ':1 (' + what + (lows.length ? ', lowest ' + Math.min(...lows).toFixed(2) : '') + ')' + (missing ? ' - a colour is not defined' : '') + list(bad));
  }
}

// ---- the files that use tokens ---------------------------------------------------
const FILES = walk('css', '.css').concat(walk('js', '.js'), ['index.html']);
const stripComments = (src, file) => file.endsWith('.html') ? src.replace(/<!--[\s\S]*?-->/g, '')
  : src.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '));
const lineOf = (src, i) => src.slice(0, i).split('\n').length;

// ---- T2: every token used exists ---------------------------------------------------
const DEFINED = new Set(Object.keys(DARK || {}).concat(Object.keys(LIGHT_ONLY || {})));
css.replace(/(--sl-[a-z0-9-]+)\s*:/g, (m, k) => { DEFINED.add(k); });   // the @media blocks of the file too
const unknown = [];
let uses = 0;
for (const f of FILES) {
  if (f === TOKENS) continue;
  const src = stripComments(read(f), f);
  src.replace(/var\(\s*(--sl-[a-z0-9-]+)\s*[,)]/g, (m, k, i) => { uses++; if (!DEFINED.has(k)) unknown.push(f + ':' + lineOf(src, i) + ' ' + k); });
}
ok(uses > 100 && unknown.length === 0, 'every var(--sl-...) names a token of css/tokens.css (' + uses + ' uses)' + list(unknown));

// ---- T3: amber text ----------------------------------------------------------------
const amberText = [], inkOff = [];
for (const f of FILES) {
  if (f === TOKENS) continue;
  const src = stripComments(read(f), f);
  // `color:` alone, not background-color / border-color / outline-color
  const re = /(^|[^-a-z])color\s*:\s*var\(\s*(--sl-accent(?:-ink)?)\s*[,)]/g;
  let m;
  while ((m = re.exec(src))) {
    const at = m.index + m[1].length, where = f + ':' + lineOf(src, at);
    if (m[2] === '--sl-accent') { amberText.push(where); continue; }
    // the declaration block around it: from the { before to the } after
    const open = src.lastIndexOf('{', at), close = src.indexOf('}', at);
    const rule = src.slice(open + 1, close < 0 ? undefined : close);
    if (!/(^|[^-a-z])background(?:-color)?\s*:\s*var\(\s*--sl-accent\s*[,)]/.test(rule)) inkOff.push(where);
  }
}
ok(amberText.length === 0, 'amber text is var(--sl-accent-text), never color: var(--sl-accent) (the fill)' + list(amberText));
ok(inkOff.length === 0, 'color: var(--sl-accent-ink) only where the same rule fills with var(--sl-accent)' + list(inkOff));

// ---- T4: the first stylesheet ------------------------------------------------------
const sheets = [];
stripComments(read('index.html'), 'index.html').replace(/<link\b[^>]*>/gi, tag => {
  if (/rel\s*=\s*["']?stylesheet/i.test(tag)) { const h = tag.match(/href\s*=\s*["']([^"']+)/i); if (h) sheets.push(h[1]); }
});
ok(sheets[0] === TOKENS, 'css/tokens.css is the first stylesheet of index.html: ' + sheets.join(', '));

console.log(fails ? 'FAILED ' + fails : 'ALL PASS');
process.exit(fails ? 1 : 0);
