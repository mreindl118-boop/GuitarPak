// THE REAL HOME NOTE (2.4.4: js/modefinder.js inside js/nowplaying.js). Spotify only says major
// or minor; the chords say where home is. Part 1 (pure): the finder on chord lists. Part 2
// (browser): a fake Spotify Link plays a song the song database calls D major whose remembered
// chords (np.chordmap) are A G D A: the key menu leads with A Mixolydian, "D major notes" rides
// along, the app key is A Mixolydian (A = root color), "D major (Spotify says)" is one tap
// away, a plain D major song stays D major, and the switch turns it off.
const { chromium } = require('playwright');
const env = require('./env');
const MF = require('../js/modefinder.js');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const WIN_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const BASE = 'http://localhost:4590';

function song(prog, bar, reps) { const l = []; let t = 0; for (let r = 0; r < reps; r++) for (const [c, bars] of prog) { l.push([Math.round(t * 10), c]); t += bar * bars; } return l; }
const D = { pc: 2, mode: 'major' };
const A_MIXO = song([['9:maj', 2], ['7:maj', 1], ['2:maj', 1]], 2.4, 4);
const D_POP = song([['2:maj', 1], ['9:maj', 1], ['11:min', 1], ['7:maj', 1]], 2.4, 4);

// ---- part 1: the finder
(function () {
  const pick = (base, list) => { const r = MF.find(base, list); return r.changed ? r.key.pc + r.key.mode : 'base'; };
  ok(pick(D, A_MIXO) === '9mixolydian', 'D major notes on A (A G D A) = A Mixolydian');
  ok(pick(D, D_POP) === 'base', 'D major pop (D A Bm G) stays D major');
  ok(pick(D, song([['2:maj', 2], ['7:maj', 1], ['9:maj', 1]], 2.4, 4)) === 'base', 'D G A D stays D major');
  ok(pick(D, song([['4:min', 2], ['9:maj', 2]], 2.4, 4)) === '4dorian', 'Em A vamp in D major notes = E Dorian');
  ok(pick(D, song([['2:maj', 2], ['0:maj', 1], ['7:maj', 1]], 2.4, 4)) === '2mixolydian', 'D C G D (one note outside D major) = D Mixolydian');
  ok(pick({ pc: 11, mode: 'minor' }, song([['11:min', 2], ['4:maj', 2]], 2.4, 4)) === '11dorian', 'Bm E vamp called B minor = B Dorian');
  ok(pick({ pc: 7, mode: 'major' }, song([['4:min', 1], ['0:maj', 1], ['7:maj', 1], ['2:maj', 1]], 2.4, 4)) === 'base', 'Em C G D called G major stays G major (a near tie keeps Spotify)');
  // THE LOOK-ALIKE (3.0.1): the owner's song in A major was turned into F# minor while it played
  const A = { pc: 9, mode: 'major' }, C = { pc: 0, mode: 'major' }, pickB = (base, list) => { const r = MF.find(base, list, { both: true }); return r.changed ? r.key.pc + r.key.mode : 'base'; };
  const FSM = song([['9:maj', 1], ['6:min', 2], ['4:maj', 1]], 3.2, 8), FSM2 = song([['6:min', 2], ['9:maj', 1], ['4:maj', 1]], 3.2, 8), FSM3 = song([['6:min', 3], ['4:maj', 1]], 3.2, 8);
  ok([FSM, FSM2, FSM3].every(l => pick(A, l) === 'base' && pickB(A, l) === 'base'), 'A major, and the chords sit on F#m without ever coming home to it: stays A major, not its look-alike F# minor');
  ok(pick(A, song([['9:maj', 1], ['7:maj', 1], ['2:maj', 1], ['4:maj', 1]], 3.2, 8)) === 'base', 'A G D E (G and G# alike) called A major stays A major');
  ok(pick(A, song([['9:maj', 2], ['7:maj', 1], ['2:maj', 1]], 3.2, 8)) === '9mixolydian', 'A G D A called A major (G instead of G#) = A Mixolydian');
  const AM = song([['9:min', 1], ['2:min', 1], ['4:maj', 1], ['9:min', 1]], 3.2, 8);
  ok(pick(C, AM) === '9minor', 'Am Dm E Am that one check called C major = A minor: ' + pick(C, AM));
  ok(pickB(C, AM) === 'base', '... but when the song database AND our own listening check both said C major, the chords alone do not overrule them');
  ok(pick(C, AM.slice(0, 12)) === 'base', '... and not after half a minute of chords either');
  ok(pick({ pc: 9, mode: 'minor' }, song([['0:maj', 2], ['5:maj', 1], ['7:maj', 1]], 3.2, 8)) === '0major', 'C F G C that one check called A minor = C major');
  const short = MF.find(D, song([['9:maj', 1], ['7:maj', 1]], 2.4, 2));
  ok(short.confidence === 'none' && !short.changed, 'too few chords: no call yet');
  ok(MF.find(null, A_MIXO).confidence === 'none', 'no key: no call');
})();

// ---- part 2: soundLAB
function makeHelper() {
  const h = { title: 'Modal Song', artist: 'Band M' };
  h.handler = async (route) => {
    const req = route.request(), url = new URL(req.url()), method = req.method();
    const cors = { 'Access-Control-Allow-Origin': req.headers().origin || '*', 'Access-Control-Allow-Headers': 'X-KL, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Private-Network': 'true' };
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const json = (o, status) => route.fulfill({ status: status || 200, headers: Object.assign({ 'Content-Type': 'application/json' }, cors), body: JSON.stringify(o) });
    const t = Date.now();
    if (url.pathname === '/api/ping') return json({ ok: true, app: 'keylights', v: '1.4.0', link: true, listen: true });
    if (url.pathname === '/api/now') return json({ ok: true, title: h.title, artist: h.artist, album: 'Tests', status: 'Paused', spotify: true, spotifyOpen: true, app: 'Spotify.exe', durationSec: 200, positionSec: 10, posMs: 10000, posAt: t, now: t, sessions: 1 });
    if (url.pathname === '/api/audio') return json({ ok: true, on: true, rate: 11025, from: 0, to: 0, seq: 0, t, now: t, ago: 20, gap: false, device: 'Speakers (test)', error: '', b64: '' });
    if (url.pathname === '/api/fetch') return json({}, 404);
    return json({ ok: true });
  };
  return h;
}
const until = async (page, fn, arg, ms) => { try { await page.waitForFunction(fn, arg, { timeout: ms || 8000 }); return true; } catch (e) { return false; } };
const look = page => page.evaluate(() => {
  const s = SLNowPlaying.state(), q = id => document.getElementById(id);
  return { key: s.song && s.song.key, spot: s.song && s.song.spotifyKey, mode: s.song && s.song.mode, root: App.store.get('fb.root'), scale: App.store.get('fb.scale'),
    name: q('np-keyname').textContent, notes: q('np-notes').hidden ? '' : q('np-notes').textContent, why: q('np-why').textContent, mc: q('np-mc').textContent,
    chips: [...document.querySelectorAll('#np-alts .np-alt')].map(c => c.textContent), api: SLNowPlaying.songKey(),
    rootDot: q('np-root').hidden ? '' : q('np-root').style.background, chip: (q('ctx-key') || {}).textContent || '' };
});

(async () => {
  const b = await chromium.launch({ executablePath: env.CHROMIUM });
  const h = makeHelper();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, userAgent: WIN_UA });
  await ctx.addInitScript(([amixo, dpop, fsm]) => {
    window.SL_NP_CONFIG = { poll: 150, settle: 60, ask: 500, rbSpacing: 0 };
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    const set = (k, v) => localStorage.setItem('guitarlab.' + k, JSON.stringify(v));
    set('help.seen', true); set('help.done', true); set('qz.landed', true);
    set('fb.root', 0); set('fb.scale', 'major');
    const db = { ok: true, key: { pc: 2, mode: 'major' }, bpm: 100, source: 'ReccoBeats' };
    set('np.songs', { 'band m|modal song': { t: Date.now(), match: null, db, audio: { ok: false } }, 'band p|plain song': { t: Date.now(), match: null, db, audio: { ok: false } },
      'band l|look alike': { t: Date.now(), match: null, db: { ok: true, key: { pc: 9, mode: 'major' }, bpm: 74, source: 'ReccoBeats' }, audio: { ok: true, best: { pc: 9, mode: 'major' }, confidence: 'clear' } } });
    set('np.chordmap', { 'band m|modal song': { u: Date.now(), l: amixo }, 'band p|plain song': { u: Date.now(), l: dpop }, 'band l|look alike': { u: Date.now(), l: fsm } });
  }, [A_MIXO, D_POP, song([['6:min', 3], ['4:maj', 1]], 3.2, 8)]);
  await ctx.route(BASE + '/**', h.handler);
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errs.push('console: ' + m.text()); });
  await page.goto(env.URL);
  await page.waitForFunction(() => window.App && App.active && window.SLNowPlaying && window.SLModeFinder);
  await page.evaluate(() => { SLNowPlaying.setOn(true); App.ctx(true); });
  ok(await page.evaluate(() => App.store.get('np.modes') !== false && document.getElementById('np-modes').getAttribute('aria-checked') === 'true'), 'Real home note: a switch under Follow Spotify, on by default');
  ok(await until(page, () => { const s = SLNowPlaying.state().song; return s && s.key === 'A Mixolydian'; }, null, 15000), 'the modal song: A Mixolydian found');
  await page.waitForTimeout(300);
  let v = await look(page);
  ok(v.root === 9 && v.scale === 'mixolydian', 'the app key is A Mixolydian (every page and the LUMI follow it) ' + v.root + ' ' + v.scale);
  ok(v.name === 'A Mixolydian' && v.notes === 'D major notes', 'the key menu leads with the mode, the Spotify key small: ' + v.name + ' | ' + v.notes);
  ok(/^Spotify says D major\. The chords keep coming home to A/.test(v.why), 'the why line: ' + v.why);
  ok(v.chips[0] && /^D major/.test(v.chips[0]) && /Spotify says/.test(v.chips[0]), 'D major (Spotify says) is the first chip: ' + JSON.stringify(v.chips));
  ok(/^Home note A/.test(v.mc), 'the switch row names the home note: ' + v.mc);
  ok(v.api && v.api.name === 'A Mixolydian' && v.api.spotify && v.api.spotify.name === 'D major', 'App.nowPlaying.songKey() = A Mixolydian, spotify D major');
  ok(/^A mixolydian/.test(v.chip), 'the key chip says it: ' + v.chip);
  const col = await page.evaluate(() => ({ a: App.colors.forPitch(69), d: App.colors.forPitch(62), red: App.colors.degrees()[0] }));
  ok(col.a === col.red && col.d !== col.red, 'A is the root color (red), D is not ' + JSON.stringify(col));
  ok(!!v.rootDot, 'a root-colored dot leads the key name');
  await page.screenshot({ path: (process.env.SL_SHOT_DIR || '/tmp') + '/modes-menu.png', clip: await page.evaluate(() => { const r = document.getElementById('cx-np').getBoundingClientRect(); return { x: r.x - 8, y: r.y - 8, width: r.width + 16, height: Math.min(r.height + 16, 700) }; }) }).catch(() => {});

  // one tap: Spotify's key
  await page.evaluate(() => [...document.querySelectorAll('#np-alts .np-alt')].find(c => /Spotify says/.test(c.textContent)).click());
  await page.waitForTimeout(200);
  v = await look(page);
  ok(v.key === 'D major' && v.root === 2 && v.scale === 'major' && v.notes === '', 'tap D major: D major, no small note ' + v.key);
  ok(/you picked/.test(v.mc), 'the switch row says the pick wins: ' + v.mc);
  await page.evaluate(() => SLNowPlaying.clearPick());
  ok(await until(page, () => SLNowPlaying.state().song.key === 'A Mixolydian', null, 4000), 'Back to automatic: A Mixolydian again');

  // switch off: Spotify's key
  await page.evaluate(() => SLNowPlaying.setModes(false));
  await page.waitForTimeout(200);
  v = await look(page);
  ok(v.key === 'D major' && v.root === 2 && v.scale === 'major', 'switch off: D major');
  ok(await page.evaluate(() => App.store.get('np.modes') === false), 'remembered as off');
  await page.evaluate(() => SLNowPlaying.setModes(true));
  ok(await until(page, () => SLNowPlaying.state().song.key === 'A Mixolydian', null, 4000), 'switch on: A Mixolydian');

  // a plain D major song stays D major
  h.title = 'Plain Song'; h.artist = 'Band P';
  ok(await until(page, () => { const s = SLNowPlaying.state().song; return s && s.title === 'Plain Song' && s.mode && s.mode.confidence !== 'none'; }, null, 8000), 'the plain song is checked');
  v = await look(page);
  ok(v.key === 'D major' && v.root === 2 && v.scale === 'major' && v.notes === '', 'plain D major stays D major');
  ok(/agree/.test(v.mc), 'the row says the chords agree: ' + v.mc);
  ok(await page.evaluate(() => !document.documentElement.classList.contains('chord-live')), 'Active chords stays off: no chord lit by the mode finder');

  // RIGHT OR WRONG (2.5.3): thumbs beside the key; 5 songs down = a bar that opens a filled-in GitHub issue
  await page.evaluate(() => {
    const v = {}; for (let i = 1; i <= 3; i++) v['band x|old ' + i] = { v: 'down', t: Date.now() - i * 1000, title: 'Old ' + i, artist: 'Band X', shown: 'E minor', spotify: 'E minor', confidence: 'guess', why: '' };
    v['band x|liked'] = { v: 'up', t: Date.now(), title: 'Liked', artist: 'Band X', shown: 'C major' };
    App.store.set('np.votes', v); window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; };
  });
  ok(await page.evaluate(() => !document.querySelector('.np-vote').hidden && document.querySelectorAll('[data-npvote]').length === 2), 'thumbs up / down beside the key');
  await page.evaluate(() => document.querySelector('[data-npvote="up"]').click());
  ok(await page.evaluate(() => document.querySelector('[data-npvote="up"]').getAttribute('aria-pressed') === 'true' && App.store.get('np.votes')['band p|plain song'].v === 'up'), 'thumbs up: pressed and saved for the song');
  await page.evaluate(() => document.querySelector('[data-npvote="up"]').click());
  ok(await page.evaluate(() => !App.store.get('np.votes')['band p|plain song']), 'the same thumb again takes it back');
  await page.evaluate(() => document.querySelector('[data-npvote="down"]').click());
  let rv = await page.evaluate(() => ({ n: SLNowPlaying.pending().length, bar: !document.getElementById('np-report').hidden, rec: App.store.get('np.votes')['band p|plain song'] }));
  ok(rv.n === 4 && !rv.bar && rv.rec.shown === 'D major' && rv.rec.mode && rv.rec.mode.changes > 0, '4 songs down: no bar yet, the record keeps what was shown ' + JSON.stringify(rv.rec.mode));
  await page.evaluate(() => SLNowPlaying.chooseKey({ pc: 11, mode: 'minor' }));
  ok(await page.evaluate(() => App.store.get('np.votes')['band p|plain song'].right === 'B minor'), 'a key picked after the thumbs down is kept as the right one');
  h.title = 'Modal Song'; h.artist = 'Band M';
  ok(await until(page, () => { const s = SLNowPlaying.state().song; return s && s.key === 'A Mixolydian'; }, null, 8000), 'next song');
  await page.evaluate(() => document.querySelector('[data-npvote="down"]').click());
  rv = await page.evaluate(() => ({ n: SLNowPlaying.pending().length, bar: !document.getElementById('np-report').hidden, txt: document.getElementById('np-reporttext').textContent }));
  ok(rv.n === 5 && rv.bar && /^5 songs marked wrong/.test(rv.txt), '5 songs down, none up: the Send for a fix bar shows');
  const body = await page.evaluate(() => SLNowPlaying.reportText());
  ok(/Modal Song - Band M/.test(body) && /soundLAB showed: \*\*A Mixolydian\*\* \(Spotify \/ song database: D major\)/.test(body) && /Right key \(picked by hand\): \*\*B minor\*\*/.test(body) && !/Liked/.test(body), 'the report names each song, what was shown and the hand pick, not the liked song');
  await page.evaluate(() => document.querySelector('[data-npsend]').click());
  rv = await page.evaluate(() => ({ url: window.__opened[0] || '', n: SLNowPlaying.pending().length, bar: !document.getElementById('np-report').hidden }));
  ok(rv.url.indexOf('https://github.com/mreindl118-boop/GuitarPak/issues/new?labels=key-feedback&title=') === 0 && rv.url.length < 8000, 'Send opens a filled-in GitHub issue (' + rv.url.length + ' chars)');
  ok(rv.n === 0 && !rv.bar, 'sent songs leave the count; the bar goes');
  // AUTOMATIC: another key picked, or the key changed by hand while the song plays
  await page.evaluate(() => App.store.set('np.votes', {}));
  await page.evaluate(() => SLNowPlaying.chooseKey({ pc: 2, mode: 'major' }));
  rv = await page.evaluate(() => App.store.get('np.votes')['band m|modal song']);
  ok(rv && rv.v === 'down' && rv.auto === 'pick' && rv.right === 'D major' && rv.shown === 'A Mixolydian', 'picking another key marks the shown one wrong by itself: ' + JSON.stringify(rv && { v: rv.v, auto: rv.auto, right: rv.right, shown: rv.shown }));
  await page.evaluate(() => document.querySelector('[data-npvote="up"]').click());
  ok(await page.evaluate(() => App.store.get('np.votes')['band m|modal song'].v === 'up'), 'a thumbs up undoes it');
  await page.evaluate(() => { SLNowPlaying.clearPick(); App.store.set('np.votes', {}); });
  // 2.7.4: the other app's window (soundLAB Gear / soundLAB) changing the key is not a hand change here
  rv = await page.evaluate(() => { const r = App.store.get('fb.root'), s = App.store.get('fb.scale');
    App.store.set('fb.root', 4); App.emit('fb:set', { source: 'other-app', root: 4 });
    App.store.set('fb.scale', 'aeolian'); App.emit('fb:set', { source: 'other-app', scale: 'aeolian' });
    const v = App.store.get('np.votes')['band m|modal song'];
    App.store.set('fb.root', r); App.store.set('fb.scale', s); App.emit('fb:set', { source: 'spotify', root: r, scale: s });
    return v || null; });
  ok(!rv, 'a key change from the other app\'s window is not marked as a hand change: ' + JSON.stringify(rv));
  await page.evaluate(() => { App.store.set('fb.scale', 'majorPent'); App.emit('fb:set', { source: 'user', scale: 'majorPent' }); });
  ok(await page.evaluate(() => !App.store.get('np.votes')['band m|modal song']), 'same home note, pentatonic: practice, not marked');
  await page.evaluate(() => { App.store.set('fb.root', 4); App.store.set('fb.scale', 'aeolian'); App.emit('fb:set', { source: 'user', root: 4, scale: 'aeolian' }); });
  rv = await page.evaluate(() => App.store.get('np.votes')['band m|modal song']);
  ok(rv && rv.v === 'down' && rv.auto === 'hand' && /^E minor/.test(rv.right), 'a new home note by hand marks it wrong by itself: ' + JSON.stringify(rv && rv.right));
  // 3.0.1 THE LOOK-ALIKE: both start checks say A major, the chords sit on F#m most of the time.
  // The owner saw his song in A major turn into "Gb minor" while it played.
  await page.evaluate(() => { SLNowPlaying.clearPick(); App.store.set('np.votes', {}); });
  h.title = 'Look Alike'; h.artist = 'Band L';
  ok(await until(page, () => { const s = SLNowPlaying.state().song; return s && /Look Alike/.test(s.title || '') && s.key === 'A major'; }, null, 12000), 'the look-alike song starts in A major');
  await page.waitForTimeout(1200);   // the mode check has run (it remembers the whole song's chords)
  const la = await page.evaluate(() => { const s = SLNowPlaying.state().song, r = document.getElementById('cx-root'), chip = () => document.getElementById('ctx-key').textContent;
    const out = { key: s.key, root: App.store.get('fb.root'), scale: App.store.get('fb.scale'), chip: chip(), why: (SLModeFinder.find({ pc: 9, mode: 'major' }, App.store.get('np.chordmap')['band l|look alike'].l, { both: true }) || {}).why };
    App.store.set('fb.root', 6); App.store.set('fb.scale', 'aeolian'); App.emit('fb:set', { source: 'other-app', root: 6, scale: 'aeolian' });
    out.minor = chip(); out.opt = r.options[6].textContent; out.aria = document.getElementById('ctx-btn').getAttribute('aria-label');
    App.store.set('fb.scale', 'major'); App.emit('fb:set', { source: 'other-app', root: 6, scale: 'major' });
    out.major = chip(); out.optM = r.options[6].textContent; return out; });
  ok(la.key === 'A major' && la.root === 9 && /^A major|^A /.test(la.chip) && !/minor/.test(la.scale), 'it stays A major while the chords sit on F#m: ' + JSON.stringify([la.key, la.root, la.scale, la.chip]) + ' (' + la.why + ')');
  ok(la.minor === 'F# minor' && la.opt === 'F#' && /F# Natural Minor/.test(la.aria), 'a minor key on that note reads F# minor, in the chip, the key list and for a screen reader: ' + la.minor + ', ' + la.opt + ', ' + la.aria);
  ok(la.major === 'Gb major' && la.optM === 'Gb', '... and the major key Gb major, as before: ' + la.major + ', ' + la.optM);
  ok(errs.length === 0, 'no page errors: ' + errs.join(' | '));
  await ctx.close(); await b.close();
  console.log(fails ? fails + ' FAILED' : 'all passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('FAIL crashed', e); process.exit(1); });
