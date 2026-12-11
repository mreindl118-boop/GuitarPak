// FOLLOW SPOTIFY (js/nowplaying.js + js/songkey.js): the Spotify section in the
// key dropdown. A fake Spotify Link helper (page.route on http://localhost:4590)
// answers /api/now, /api/fetch (fake Deezer / ReccoBeats JSON + a WAV clip of
// sine chords), /api/control and /api/bye.
const { chromium } = require('playwright');
const env = require('./env');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const WIN_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const IPAD_UA = 'Mozilla/5.0 (iPad; CPU OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1';
const BASE = 'http://localhost:4590';

// ---- sine-chord clips (the key finder reads them as E minor / D major, checked in Node) ----
function clip(chords, secs) {
  const sr = 22050, n = sr * secs, x = new Float32Array(n), per = n / chords.length;
  chords.forEach((notes, ci) => {
    const a = Math.floor(ci * per), b = Math.floor((ci + 1) * per);
    for (const m of notes) {
      const f = 440 * Math.pow(2, (m - 69) / 12);
      for (let i = a; i < b; i++) { const t = i / sr, e = Math.min(1, (i - a) / 400, (b - i) / 400); x[i] += e * 0.08 * (Math.sin(2 * Math.PI * f * t) + 0.3 * Math.sin(4 * Math.PI * f * t) + 0.12 * Math.sin(6 * Math.PI * f * t)); }
    }
  });
  return x;
}
function wav(x) {
  const sr = 22050, n = x.length, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(x[i] * 32767))), 44 + i * 2);
  return b;
}
const CLIP_EM = wav(clip([[40, 52, 55, 59, 64], [45, 57, 60, 64, 69], [40, 52, 55, 59, 64], [47, 54, 59, 62, 66], [40, 52, 55, 59, 67]], 8));
const CLIP_D = wav(clip([[38, 50, 54, 57, 62], [43, 55, 59, 62, 67], [38, 50, 54, 57, 62], [45, 57, 61, 64, 69], [38, 50, 54, 57, 66]], 8));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

// the songs the fake catalogs know: Song A = E minor 112 BPM, Song B = D major 96 BPM
const SONGS = {
  'band a|song a': { dz: 111, album: 9, title: 'Song A', artist: 'Band A', rb: 'rbA', key: 4, mode: 0, tempo: 112.4, clip: CLIP_EM, preview: 'https://cdnt-preview.dzcdn.net/a.mp3' },
  'band b|song b': { dz: 222, album: 8, title: 'Song B', artist: 'Band B', rb: 'rbB', key: 2, mode: 1, tempo: 96, clip: CLIP_D, preview: 'https://cdnt-preview.dzcdn.net/b.mp3' }
};
function songFor(text) { text = String(text || '').toLowerCase(); for (const k in SONGS) if (text.includes(SONGS[k].title.toLowerCase())) return SONGS[k]; return null; }

function makeHelper() {
  const h = { up: true, delayFirst: 0, now: { ok: true, title: '', artist: '', album: '', status: 'Closed', spotify: false, spotifyOpen: true, app: '', durationSec: 0, positionSec: 0, sessions: 0 }, log: [], fetches: [], controls: [], byes: [], answered: 0 };
  h.play = (title, artist, album, status) => { h.now = { ok: true, title, artist, album: album || '', status: status || 'Playing', spotify: true, spotifyOpen: true, app: 'Spotify.exe', durationSec: 200, positionSec: 10, sessions: 1 }; };
  h.handler = async (route) => {
    const req = route.request(), url = new URL(req.url()), method = req.method();
    h.log.push(method + ' ' + url.pathname + url.search);
    const cors = { 'Access-Control-Allow-Origin': req.headers().origin || '*', 'Access-Control-Allow-Headers': 'X-KL, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Private-Network': 'true', 'Vary': 'Origin' };
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (!h.up) return route.abort('connectionrefused');
    const json = (o, status) => route.fulfill({ status: status || 200, headers: Object.assign({ 'Content-Type': 'application/json' }, cors), body: JSON.stringify(o) });
    if (url.pathname === '/api/ping') return json({ ok: true, app: 'keylights', v: '1.3.0', link: true });
    if (url.pathname === '/api/now') {
      if (h.delayFirst && !h.answered) await new Promise(r => setTimeout(r, h.delayFirst));
      h.answered++;
      return json(h.now);
    }
    if (url.pathname === '/api/control') { h.controls.push(url.searchParams.get('do')); return json({ ok: true }); }
    if (url.pathname === '/api/bye') { h.byes.push(url.searchParams.get('w')); return json({ ok: true }); }
    if (url.pathname === '/api/fetch') {
      const u = url.searchParams.get('u'); h.fetches.push(u);
      const t = new URL(u);
      if (t.hostname === 'api.deezer.com' && t.pathname === '/search') {
        const s = songFor(t.searchParams.get('q'));
        return json({ data: s ? [{ type: 'track', id: s.dz, title: s.title, duration: 200, preview: s.preview, artist: { name: s.artist }, album: { id: s.album, title: 'Album ' + s.title.slice(-1), cover_big: 'https://e-cdns-images.dzcdn.net/images/cover/' + s.dz + '.jpg' } }] : [] });
      }
      if (t.hostname === 'api.deezer.com' && /^\/track\//.test(t.pathname)) return json({ id: 1, isrc: 'X', track_position: 3, release_date: '1999-05-01', bpm: 0 });
      if (t.hostname === 'api.deezer.com' && /^\/album\//.test(t.pathname)) return json({ label: 'Label', nb_tracks: 11, release_date: '1999-05-01', genres: { data: [{ name: 'Rock' }] } });
      if (t.hostname.endsWith('dzcdn.net')) { const s = Object.values(SONGS).find(x => x.preview === u); return s ? route.fulfill({ status: 200, headers: Object.assign({ 'Content-Type': 'audio/wav' }, cors), body: s.clip }) : json({}, 404); }
      if (t.hostname === 'api.reccobeats.com') {
        if (t.pathname === '/v1/track/search') { const s = songFor(t.searchParams.get('searchText')); return json({ content: s ? [{ id: s.rb, trackTitle: s.title, artists: [{ name: s.artist }], durationMs: 200000, popularity: 60, href: 'https://open.spotify.com/track/' + s.rb }] : [] }); }
        if (t.pathname === '/v1/audio-features') { const s = Object.values(SONGS).find(x => x.rb === t.searchParams.get('ids')); return json({ content: s ? [{ key: s.key, mode: s.mode, tempo: s.tempo }] : [] }); }
        return json({ content: [] });
      }
      return json({}, 404);
    }
    return json({ ok: false }, 404);
  };
  return h;
}

async function open(browser, opts) {
  opts = opts || {};
  const ctx = await browser.newContext({ viewport: opts.vp || { width: 1280, height: 860 }, userAgent: opts.ua || WIN_UA });
  await ctx.addInitScript((seed) => {
    window.SL_NP_CONFIG = { poll: 250, settle: 60, ask: 500, rbSpacing: 0 };
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('guitarlab.help.seen', 'true'); localStorage.setItem('guitarlab.help.done', 'true'); localStorage.setItem('guitarlab.qz.landed', 'true');
    for (const k in seed) localStorage.setItem('guitarlab.' + k, JSON.stringify(seed[k]));
  }, opts.seed || {});
  const helper = opts.helper || makeHelper();
  await ctx.route(BASE + '/**', helper.handler);
  await ctx.route('https://e-cdns-images.dzcdn.net/**', r => r.fulfill({ status: 200, headers: { 'Content-Type': 'image/png' }, body: PNG }));
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errs.push('console: ' + m.text()); });
  await page.goto(env.URL);
  await page.waitForFunction(() => window.App && App.active && window.SLNowPlaying);
  await page.waitForTimeout(200);
  return { ctx, page, errs, helper };
}
const st = page => page.evaluate(() => SLNowPlaying.state());
const until = async (page, fn, arg, ms) => { try { await page.waitForFunction(fn, arg, { timeout: ms || 8000 }); return true; } catch (e) { return false; } };
const app = page => page.evaluate(() => ({ root: App.store.get('fb.root'), scale: App.store.get('fb.scale'), bpm: App.store.get('met.bpm'),
  chip: document.getElementById('ctx-key').textContent, tempo: document.getElementById('ctx-tempo').textContent,
  follow: document.documentElement.classList.contains('np-follow') && getComputedStyle(document.getElementById('ctx-btn'), '::before').content !== 'none', bar: document.getElementById('cx-root').value }));
const openBar = async page => { if (!(await page.evaluate(() => App.ctx()))) await page.click('#ctx-btn'); await page.waitForTimeout(80); };

(async () => {
  const b = await chromium.launch({ executablePath: env.CHROMIUM, args: ['--autoplay-policy=no-user-gesture-required'] });

  console.log('# pure: song keys -> soundLAB scales, names');
  let { ctx, page, errs, helper } = await open(b);
  const pure = await page.evaluate(() => {
    const K = SLSongKey;
    return {
      pent: [K.appScale(K.key(4, 'minor'), 'minorPent'), K.appScale(K.key(7, 'major'), 'minorPent'), K.appScale(K.key(9, 'dorian'), 'majorPent')],
      plain: [K.appScale(K.key(2, 'major'), 'major'), K.appScale(K.key(9, 'minor'), 'major'), K.appScale(K.key(2, 'mixolydian'), 'aeolian'), K.appScale(K.key(9, 'dorian'), 'lydian')],
      blues: K.appScale(K.key(2, 'major'), 'blues'), minorFam: [K.appScale(K.key(9, 'minor'), 'harmonicMinor'), K.appScale(K.key(0, 'major'), 'melodicMinor')],
      names: [K.keyName(K.key(1, 'minor')), K.keyName(K.key(10, 'minor')), K.keyName(K.key(2, 'mixolydian')), K.keyName(K.key(4, 'minor'))],
      id: K.songId('The Band', 'Song A - Remastered 2011'), ad: [K.isNotASong({ title: 'Advertisement', artist: '' }), K.isNotASong({ title: 'Song A', artist: 'Band A' })]
    };
  });
  ok(JSON.stringify(pure.pent) === JSON.stringify([{ root: 4, scale: 'minorPent' }, { root: 7, scale: 'majorPent' }, { root: 9, scale: 'minorPent' }]), 'pentatonic stays pentatonic (minor-ish -> minor pent, major-ish -> major pent): ' + JSON.stringify(pure.pent));
  ok(JSON.stringify(pure.plain) === JSON.stringify([{ root: 2, scale: 'major' }, { root: 9, scale: 'aeolian' }, { root: 2, scale: 'mixolydian' }, { root: 9, scale: 'dorian' }]), 'plain scales take the song\'s own mode: ' + JSON.stringify(pure.plain));
  ok(pure.blues.scale === 'blues' && pure.blues.root === 2 && pure.minorFam[0].scale === 'harmonicMinor' && pure.minorFam[1].scale === 'major', 'blues stays blues; the minor family stays minor for minor songs: ' + JSON.stringify([pure.blues, pure.minorFam]));
  ok(pure.names.join('|') === 'C# minor|Bb minor|D Mixolydian|E minor', 'song key names: ' + pure.names.join(' | '));
  ok(pure.id === 'the band|song a' && pure.ad[0] && !pure.ad[1], 'song ids drop "Remastered"; adverts are not songs');

  console.log('# off by default: nothing contacts localhost');
  await page.waitForTimeout(700);
  const sec0 = await page.evaluate(() => { const s = document.getElementById('cx-np'); return { inBar: !!s && s.parentNode.id === 'ctxbar', last: document.getElementById('ctxbar').lastElementChild.id, sw: document.getElementById('np-switch').getAttribute('aria-checked'), body: document.getElementById('np-body').hidden }; });
  ok(sec0.inBar && sec0.last === 'cx-np' && sec0.sw === 'false' && sec0.body, 'the Spotify section sits at the foot of the key dropdown, switched off: ' + JSON.stringify(sec0));
  ok(helper.log.length === 0, 'zero requests to Spotify Link while the switch is off: ' + helper.log.length);
  await openBar(page);
  ok(await page.evaluate(() => document.activeElement.id === 'cx-root'), 'opening the dropdown still focuses the Key field first');
  const look0 = await page.evaluate(() => { const r = document.getElementById('np-switch').getBoundingClientRect(); const s = getComputedStyle(document.querySelector('#cx-np .np-track')); return { w: r.width, h: r.height, track: s.width + 'x' + s.height }; });
  ok(look0.w >= 44 && look0.h >= 44 && look0.track === '46px x 26px'.replace(' x ', 'x'), 'the switch is a 44 px target with a designed track: ' + JSON.stringify(look0));

  console.log('# switch on: the song, its key, the app follows');
  helper.play('Song A', 'Band A', 'Album A');
  await page.click('#np-switch');
  ok(await until(page, () => { const s = SLNowPlaying.state(); return s.song && s.song.confidence === 'sure' && !s.song.loading; }), 'Song A found and decided');
  let s = await st(page), a = await app(page);
  ok(s.link === 'up' && s.song.key === 'E minor' && s.song.bpm === 112, 'song key + tempo: ' + JSON.stringify({ link: s.link, key: s.song.key, bpm: s.song.bpm }));
  ok(a.root === 4 && a.scale === 'minorPent' && a.chip === 'E minor pent' && a.bar === '4', 'the app key follows and keeps pentatonic (A minor pent -> E minor pent): ' + JSON.stringify(a));
  ok(a.bpm === 112 && a.tempo === '112', 'tempo too: met.bpm and the chip show 112: ' + a.bpm);
  ok(a.follow, 'the key chip shows the live "following" mark');
  const card = await page.evaluate(() => ({ title: document.getElementById('np-title').textContent, artist: document.getElementById('np-artist').textContent, album: document.getElementById('np-album').textContent,
    state: document.getElementById('np-state').textContent, badge: document.getElementById('np-badge').textContent, level: document.getElementById('np-badge').dataset.level, key: document.getElementById('np-keyname').textContent,
    alts: [...document.querySelectorAll('#np-alts .np-alt')].map(x => x.textContent), play: document.getElementById('np-play').getAttribute('aria-label'), art: document.getElementById('np-art').classList.contains('has-art'),
    sub: document.getElementById('np-sub').textContent, bpm: document.getElementById('np-bpm').textContent }));
  ok(card.title === 'Song A' && card.artist === 'Band A' && /Album A/.test(card.album) && /1999/.test(card.album) && card.state === 'Now playing', 'song card: ' + JSON.stringify([card.title, card.artist, card.album, card.state]));
  ok(card.level === 'sure' && /^Sure/.test(card.badge) && card.key === 'E minor', 'badge + key: ' + card.badge + ' / ' + card.key);
  ok(card.alts.length === 3 && /G major/.test(card.alts[0]) && /same notes/.test(card.alts[0]), 'Could also be: ' + card.alts.join(' | '));
  ok(card.play === 'Pause' && card.sub === 'Following: E minor' && /112 BPM/.test(card.bpm), 'controls + sub line: ' + JSON.stringify([card.play, card.sub, card.bpm]));
  await page.waitForTimeout(400);
  ok(await page.evaluate(() => document.getElementById('np-art').classList.contains('has-art')), 'the album picture shows once loaded');
  await page.evaluate(() => App.switchTo('fretboard')); await page.waitForTimeout(150);
  const neck = await page.evaluate(() => document.getElementById('fb-title').textContent);
  await page.evaluate(() => App.switchTo('piano')); await page.waitForTimeout(150);
  const keysT = await page.evaluate(() => document.getElementById('pn-title').textContent);
  ok(/^E/.test(neck) && /^E/.test(keysT), 'the Neck and the Keys page follow: ' + JSON.stringify([neck, keysT]));
  const fetched = helper.fetches.length;
  ok(helper.log.some(l => /^GET \/api\/now\?w=sl-/.test(l)), 'polls carry the window name (keeps the helper running)');

  console.log('# Could also be: a pick is remembered for the song');
  await openBar(page);
  await page.click('#np-alts [data-npkey="7M"]');
  await page.waitForTimeout(120);
  s = await st(page); a = await app(page);
  ok(s.song.confidence === 'you' && s.song.key === 'G major' && a.root === 7 && a.scale === 'majorPent' && a.chip === 'G major pent', 'G major picked: the app moves to G major pent: ' + JSON.stringify([s.song.key, a.chip]));
  const over = await page.evaluate(() => App.store.get('np.over'));
  ok(over && over['band a|song a'] === '7M', 'the pick is saved for the song: ' + JSON.stringify(over));
  const alts2 = await page.evaluate(() => [...document.querySelectorAll('#np-alts .chip')].map(x => x.textContent));
  ok(alts2.some(t => /E minor/.test(t) && /automatic/.test(t)) && /Set by you/.test(await page.evaluate(() => document.getElementById('np-badge').textContent)), 'the automatic key is one tap back: ' + alts2.join(' | '));
  await page.click('#np-alts [data-npauto]');
  await page.waitForTimeout(120);
  s = await st(page); a = await app(page);
  ok(s.song.confidence === 'sure' && a.chip === 'E minor pent' && !(await page.evaluate(() => (App.store.get('np.over') || {})['band a|song a'])), 'Back to automatic: E minor pent again, pick forgotten');

  console.log('# a key picked by hand in the dropdown is respected');
  await page.evaluate(() => { const el = document.getElementById('cx-root'); el.value = '5'; el.dispatchEvent(new Event('change')); });
  await page.waitForTimeout(700);
  a = await app(page); s = await st(page);
  ok(a.root === 5 && s.handChanged && !a.follow, 'polling does not undo a hand pick; the live mark goes off: ' + JSON.stringify([a.root, s.handChanged, a.follow]));
  ok(await page.evaluate(() => !!document.querySelector('#np-alts [data-npagain]')), 'a "Follow the song again" chip is offered');
  await page.click('#np-alts [data-npagain]'); await page.waitForTimeout(120);
  a = await app(page);
  ok(a.root === 4 && a.scale === 'minorPent' && a.follow, 'one tap follows the song again: ' + a.chip);

  console.log('# controls');
  await page.click('#np-next'); await page.waitForTimeout(150);
  await page.click('#np-play'); await page.waitForTimeout(150);
  await page.click('#np-prev'); await page.waitForTimeout(150);
  ok(helper.controls.join(',') === 'next,playpause,prev', 'prev / play-pause / next reach the helper: ' + helper.controls.join(','));
  ok(helper.log.filter(l => /\/api\/control/.test(l)).every(l => /^POST /.test(l)), 'controls are POSTs');

  console.log('# adverts and paused songs keep the key');
  helper.play('Advertisement', '', '', 'Playing');
  await page.waitForTimeout(600);
  s = await st(page); a = await app(page);
  ok(s.advert && s.song.title === 'Song A' && a.root === 4, 'an advert keeps the last song and key');
  ok(/advert/i.test(await page.evaluate(() => document.getElementById('np-msg').textContent)), 'the panel says an advert is playing');
  helper.play('Song A', 'Band A', 'Album A', 'Paused');
  await page.waitForTimeout(600);
  ok(await page.evaluate(() => document.getElementById('np-state').textContent) === 'Paused' && (await st(page)).song.fromCache === false, 'paused shows Paused (same song, no new lookup)');
  ok(helper.fetches.length === fetched, 'no new catalog calls for the same song: ' + (helper.fetches.length - fetched));

  console.log('# next song: a new key, the scale family stays');
  await page.evaluate(() => { const el = document.getElementById('cx-scale'); el.value = 'major'; el.dispatchEvent(new Event('change')); });   // the user moves to a plain scale
  await page.waitForTimeout(100);
  helper.play('Song B', 'Band B', 'Album B');
  ok(await until(page, () => { const s = SLNowPlaying.state(); return s.song && s.song.title === 'Song B' && s.song.confidence === 'sure' && !s.song.loading; }), 'Song B found and decided');
  a = await app(page); s = await st(page);
  ok(s.song.key === 'D major' && a.root === 2 && a.scale === 'major' && a.chip === 'D major' && a.bpm === 96, 'D major, plain scale kept, 96 BPM: ' + JSON.stringify(a));
  const cache = await page.evaluate(() => Object.keys(App.store.get('np.songs') || {}));
  ok(cache.indexOf('band a|song a') >= 0 && cache.indexOf('band b|song b') >= 0, 'both lookups cached: ' + cache.join(', '));

  console.log('# Spotify closed / nothing playing / other players');
  helper.now = { ok: true, title: '', artist: '', album: '', status: 'Closed', spotify: false, spotifyOpen: false, app: '', durationSec: 0, positionSec: 0, sessions: 0 };
  await page.waitForTimeout(600);
  let msg = await page.evaluate(() => document.getElementById('np-msg').innerText);
  ok(/Spotify is closed/.test(msg) && /Open the Spotify app/.test(msg) && (await app(page)).root === 2, 'Spotify closed: steps shown, key kept: ' + msg.replace(/\n/g, ' / '));
  helper.now = { ok: true, title: 'Some Video', artist: 'Someone', album: '', status: 'Playing', spotify: false, spotifyOpen: true, app: 'chrome', durationSec: 0, positionSec: 0, sessions: 1 };
  await page.waitForTimeout(600);
  msg = await page.evaluate(() => document.getElementById('np-msg').innerText);
  ok(/Play a song in the Spotify app/.test(msg) && (await st(page)).song.title === 'Song B', 'another player is ignored (Spotify only): ' + msg.replace(/\n/g, ' / '));
  ok(await page.evaluate(() => document.getElementById('np-state').textContent) === 'Last song', 'the card says Last song');

  console.log('# Spotify Link stops, then comes back');
  helper.up = false;
  ok(await until(page, () => SLNowPlaying.state().link === 'down', null, 5000), 'two failed looks = Spotify Link is not running');
  msg = await page.evaluate(() => document.getElementById('np-msg').innerText);
  ok(/Spotify Link is not running/.test(msg) && /Double-click Spotify Link on your Desktop/.test(msg) && /Wait 2 seconds/.test(msg) && /click Allow/.test(msg), 'numbered steps: ' + msg.replace(/\n/g, ' / '));
  ok(await page.evaluate(() => [...document.querySelectorAll('#np-msg .np-steps li')].length === 3 && !!document.querySelector('#np-msg [data-npretry]')), 'three steps + Try again');
  helper.up = true; helper.play('Song B', 'Band B', 'Album B');
  ok(await until(page, () => SLNowPlaying.state().link === 'up', null, 5000), 'it reconnects by itself when the link is back');

  console.log('# switch off: goodbye, polling stops');
  await openBar(page);
  await page.click('#np-switch'); await page.waitForTimeout(250);
  const nBefore = helper.log.filter(l => /\/api\/now/.test(l)).length;
  await page.waitForTimeout(900);
  const nAfter = helper.log.filter(l => /\/api\/now/.test(l)).length;
  s = await st(page); a = await app(page);
  ok(helper.byes.length === 1 && /^sl-/.test(helper.byes[0]), 'switching off says goodbye to the helper: ' + JSON.stringify(helper.byes));
  ok(nAfter === nBefore && !s.on && s.link === 'off' && !a.follow, 'no more polling, mark off: ' + (nAfter - nBefore));
  ok(a.root === 2 && a.scale === 'major', 'switching off leaves the key where it is');
  ok(await page.evaluate(() => App.store.get('np.on')) === false, 'np.on saved off');
  ok(!errs.length, 'no page errors: ' + errs.join(' | '));
  await ctx.close();

  console.log('# remembered on: resumes at launch, cached song = no lookups; Chrome-asking hint');
  const h2 = makeHelper(); h2.delayFirst = 1100; h2.play('Song A', 'Band A', 'Album A');
  ({ ctx, page, errs } = await open(b, { helper: h2, seed: { 'np.on': true, 'fb.root': 9, 'fb.scale': 'minorPent',
    'np.songs': { 'band a|song a': { t: Date.now(), match: { service: 'deezer', id: 111, title: 'Song A', artist: 'Band A', album: 'Album A', cover: '', preview: '' },
      db: { ok: true, key: { pc: 4, mode: 'minor' }, bpm: 112.4 }, audio: { ok: false, why: 'no clip for this song' } } } } }));
  ok(await until(page, () => SLNowPlaying.state().link === 'asking', null, 3000), 'a slow first answer shows the Chrome hint');
  msg = await page.evaluate(() => document.getElementById('np-msg').innerText);
  ok(/Chrome is asking near the top of the window: click Allow/.test(msg), 'hint text: ' + msg.replace(/\n/g, ' / '));
  ok(await until(page, () => { const s = SLNowPlaying.state(); return s.link === 'up' && s.song && s.song.fromCache; }, null, 5000), 'connected; Song A from the cache');
  await page.waitForTimeout(300);
  s = await st(page); a = await app(page);
  ok(h2.fetches.length === 0 && s.song.key === 'E minor' && s.song.confidence === 'guess' && a.chip === 'E minor pent', 'no catalog calls, the cached key is used: ' + JSON.stringify([h2.fetches.length, s.song.key, s.song.confidence, a.chip]));

  console.log('# full screen: the section travels with THE dropdown');
  await page.evaluate(() => App.switchTo('fretboard')); await page.waitForTimeout(150);
  const fs = await page.evaluate(() => { const host = document.getElementById('panel-fretboard'); App.fullDock.enter(host); const inHost = host.contains(document.getElementById('cx-np')); const mark = getComputedStyle(document.getElementById('fs-key'), '::before').content !== 'none'; App.fullDock.exit(host); return { inHost, mark, back: document.getElementById('ctxbar').lastElementChild.id }; });
  ok(fs.inHost && fs.mark && fs.back === 'cx-np', 'inside the full-screen host, live mark on the full-screen key chip: ' + JSON.stringify(fs));
  ok(!errs.length, 'no page errors: ' + errs.join(' | '));
  await ctx.close();

  console.log('# a scale lesson holds the key change until it ends');
  const h4 = makeHelper(); h4.play('Song B', 'Band B', 'Album B');
  ({ ctx, page, errs } = await open(b, { helper: h4 }));
  await page.evaluate(() => document.documentElement.classList.add('kl-running'));
  await page.evaluate(() => SLNowPlaying.setOn(true));
  ok(await until(page, () => { const s = SLNowPlaying.state(); return s.song && !s.song.loading && s.song.confidence === 'sure'; }), 'Song B decided while a lesson runs');
  a = await app(page); s = await st(page);
  ok((a.root === 9 || a.root == null) && s.held, 'the app key waits during the lesson (A, the default): ' + JSON.stringify([a.root, s.held]));
  await page.evaluate(() => document.documentElement.classList.remove('kl-running'));
  await page.waitForTimeout(600);
  a = await app(page);
  ok(a.root === 2 && a.scale === 'majorPent', 'it lands when the lesson ends: ' + a.chip);
  await ctx.close();

  console.log('# light theme + phone width render');
  const h5 = makeHelper(); h5.play('Song A', 'Band A', 'Album A');
  ({ ctx, page, errs } = await open(b, { helper: h5, vp: { width: 390, height: 844 }, seed: { 'app.theme': 'light', 'np.on': true } }));
  ok(await until(page, () => { const s = SLNowPlaying.state(); return s.song && !s.song.loading; }), 'decided on a phone-sized window');
  await page.click('#ctx-btn'); await page.waitForTimeout(150);
  const ph = await page.evaluate(() => { const bar = document.getElementById('ctxbar').getBoundingClientRect(), sec = document.getElementById('cx-np').getBoundingClientRect(), ctl = document.querySelector('#cx-np .np-ctl').getBoundingClientRect();
    return { fits: sec.left >= bar.left - 1 && sec.right <= bar.right + 1, ctlIn: ctl.right <= bar.right + 1, ink: getComputedStyle(document.getElementById('np-title')).color, w: Math.round(bar.width) }; });
  ok(ph.fits && ph.ctlIn, 'the section fits the dropdown at 390 px: ' + JSON.stringify(ph));
  ok(ph.ink === 'rgb(29, 26, 28)', 'light theme inks the song title with --sl-ink: ' + ph.ink);
  // switched on by a tap at the foot of a scrolling dropdown: the dropdown (not the page) scrolls to the song and key
  await page.evaluate(() => SLNowPlaying.setOn(false));
  const rv = await page.evaluate(async () => {
    const bar = document.getElementById('ctxbar'), sec = document.getElementById('cx-np'), head = sec.querySelector('.np-head');
    bar.scrollTop = 0;
    const br = bar.getBoundingClientRect(), hr = head.getBoundingClientRect();
    bar.scrollTop = Math.max(0, hr.bottom - br.bottom + 4);
    const before = bar.scrollTop, winY = scrollY;
    document.getElementById('np-switch').click();
    await new Promise(r => setTimeout(r, 1500));
    const br2 = bar.getBoundingClientRect(), sr2 = sec.getBoundingClientRect(), key = document.getElementById('np-key'), kr = key.getBoundingClientRect();
    return { before, after: Math.round(bar.scrollTop), topIn: sr2.top >= br2.top - 1, keyIn: !key.hidden && kr.top < br2.bottom, page: scrollY === winY, open: App.ctx() };
  });
  ok(rv.after > rv.before && rv.topIn && rv.keyIn && rv.page && rv.open, 'switched on at the foot of the dropdown, it scrolls to the song and key: ' + JSON.stringify(rv));
  ok(!errs.length, 'no page errors: ' + errs.join(' | '));
  await ctx.close();

  console.log('# iPad: a short note, never localhost');
  const h3 = makeHelper();
  ({ ctx, page, errs } = await open(b, { helper: h3, ua: IPAD_UA, vp: { width: 1024, height: 1366 } }));
  await page.evaluate(() => SLNowPlaying.setOn(true)); await page.waitForTimeout(600);
  const ip = await page.evaluate(() => ({ sub: document.getElementById('np-sub').textContent, msg: document.getElementById('np-msg').innerText, link: SLNowPlaying.state().link }));
  ok(ip.link === 'unsupported' && /studio PC/.test(ip.sub) && /studio PC/.test(ip.msg), 'works-on-the-studio-PC note: ' + JSON.stringify(ip));
  ok(h3.log.length === 0, 'no requests from an iPad: ' + h3.log.length);
  await ctx.close();

  await b.close();
  console.log(fails ? fails + ' FAILED' : 'all passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('FAIL crashed', e); process.exit(1); });
