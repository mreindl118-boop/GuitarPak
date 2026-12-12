// KEYS LESSONS AND LUMI PRACTICE FOLLOW SPOTIFY (2.3.2: js/keylessons.js "Song key" tab,
// js/nowplaying.js 'kl:run' + songKey() / following(), js/lumi-practice.js).
// A fake Spotify Link (page.route on http://localhost:4590) plays songs whose keys are
// picked in the test (np.over), so no catalog is needed.
// Checks: the Song key tab lists the song's lessons and is selected; a lesson plays in
// the song's key and the app goes back to the song's key (same scale family) when it
// ends, also after a course lesson; a new song during a run waits for the run; a key
// changed by hand before a lesson is kept; Follow off hides the tab and brings the
// course lesson back; LUMI practice moves its targets with the song and still stops on
// a hand change.
const { chromium } = require('playwright');
const env = require('./env');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const WIN_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const BASE = 'http://localhost:4590';

function makeHelper() {
  const h = { title: 'Song A', artist: 'Band A', status: 'Playing' };
  h.handler = async (route) => {
    const req = route.request(), url = new URL(req.url()), method = req.method();
    const cors = { 'Access-Control-Allow-Origin': req.headers().origin || '*', 'Access-Control-Allow-Headers': 'X-KL, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Private-Network': 'true' };
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const json = (o, status) => route.fulfill({ status: status || 200, headers: Object.assign({ 'Content-Type': 'application/json' }, cors), body: JSON.stringify(o) });
    if (url.pathname === '/api/ping') return json({ ok: true, app: 'keylights', v: '1.3.0', link: true });   // no listening: keys come from the picks
    if (url.pathname === '/api/now') return json({ ok: true, title: h.title, artist: h.artist, album: 'Tests', status: h.status, spotify: true, spotifyOpen: true, app: 'Spotify.exe', durationSec: 200, positionSec: 10, sessions: 1 });
    if (url.pathname === '/api/fetch') return json({}, 404);
    return json({ ok: true });
  };
  return h;
}

(async () => {
  const b = await chromium.launch({ executablePath: env.CHROMIUM, args: ['--autoplay-policy=no-user-gesture-required'] });
  const h = makeHelper();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, userAgent: WIN_UA });
  await ctx.addInitScript(() => {
    window.SL_NP_CONFIG = { poll: 150, settle: 60, ask: 500, rbSpacing: 0 };
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('guitarlab.help.seen', 'true'); localStorage.setItem('guitarlab.help.done', 'true'); localStorage.setItem('guitarlab.qz.landed', 'true');
    // the songs' keys, as if picked under "Could also be": A = E minor, B = G major, C = A minor
    localStorage.setItem('guitarlab.np.over', JSON.stringify({ 'band a|song a': '4m', 'band b|song b': '7M', 'band c|song c': '9m' }));
    localStorage.setItem('guitarlab.fb.root', '9'); localStorage.setItem('guitarlab.fb.scale', '"minorPent"');
  });
  await ctx.route(BASE + '/**', h.handler);
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errs.push('console: ' + m.text()); });
  await page.goto(env.URL);
  await page.waitForFunction(() => window.App && App.active && window.SLNowPlaying && App.keysLessons);
  const until = async (fn, arg, ms) => { try { await page.waitForFunction(fn, arg, { timeout: ms || 8000 }); return true; } catch (e) { return false; } };
  const key = () => page.evaluate(() => ({ root: App.store.get('fb.root'), scale: App.store.get('fb.scale') }));
  const card = () => page.evaluate(() => {
    const r = document.getElementById('pn-lessons'), q = s => r && r.querySelector(s);
    return {
      tabs: r ? [...r.querySelectorAll('[data-kltier]')].map(t => t.textContent + (t.classList.contains('active') ? '*' : '')) : [],
      title: (q('.kl-title b') || {}).textContent || '', sub: (q('.kl-title span') || {}).textContent || '',
      rows: r ? [...r.querySelectorAll('.kl-row')].map(x => x.getAttribute('data-kl') + ':' + x.querySelector('.kl-rname').firstChild.textContent + (x.classList.contains('on') ? '*' : '')) : [],
      note: (q('.kl-songnote') || {}).textContent || '', view: App.keysLessons.view
    };
  });

  // ---- Follow Spotify finds Song A in E minor; the app key follows (pentatonic family kept)
  await page.evaluate(() => { App.switchTo('piano'); SLNowPlaying.setOn(true); });
  ok(await until(() => { const s = SLNowPlaying.state(); return s.song && s.song.title === 'Song A' && s.song.key === 'E minor'; }, null, 15000), 'Song A followed in E minor');
  let k = await key();
  ok(k.root === 4 && k.scale === 'minorPent', 'the app key is E minor pentatonic: ' + JSON.stringify(k));
  ok(await page.evaluate(() => { const s = SLNowPlaying.songKey(); return s && s.pc === 4 && s.mode === 'minor' && s.name === 'E minor' && s.title === 'Song A' && SLNowPlaying.following() === true; }), 'songKey() and following() for other pages');

  // ---- the lesson card: a Song key tab first, selected, with the song's lessons
  ok(await until(() => { const r = document.getElementById('pn-lessons'); return r && /Song key/.test(r.textContent); }), 'the Song key tab shows');
  let c = await card();
  ok(c.tabs[0] === 'Song key*' && c.tabs.length === 4, 'Song key is the first tab and open: ' + c.tabs.join(' | '));
  ok(c.title === 'E minor · Right hand' && /Spotify song’s key/.test(c.sub), 'the song lesson is selected: ' + c.title + ' / ' + c.sub);
  ok(c.rows.join(',') === 'song-r:E minor*,song-l:E minor,songp-r:E minor pentatonic,song2-r:E minor, 2 octaves,song3-r:E minor in 3rds', 'five lessons in the song key: ' + c.rows.join(','));
  ok(/From Spotify: Song A · Band A · E minor/.test(c.note), 'it says where the key comes from: ' + c.note);

  // ---- a song lesson plays in the song key; the app goes back to E minor pentatonic after
  await page.click('#kl-start');
  ok(await until(() => App.keysLessons.view === 'run'), 'the lesson runs');
  k = await key();
  let run = await page.evaluate(() => ({ id: App.keysLessons.run.l.id, root: App.keysLessons.run.l.root, scale: App.keysLessons.run.l.scale, st: SLNowPlaying.state(), following: SLNowPlaying.following() }));
  ok(run.id === 'song-r@4m' && run.root === 4 && run.scale === 'aeolian', 'it plays E minor (natural): ' + JSON.stringify([run.id, run.root, run.scale]));
  ok(k.root === 4 && k.scale === 'aeolian', 'the keyboard shows the lesson scale: ' + JSON.stringify(k));
  ok(run.st.lesson && run.st.lesson.follow === true && run.st.lesson.scale === 'minorPent' && run.st.handChanged === false, 'Follow Spotify knows a lesson holds the key: ' + JSON.stringify(run.st.lesson));
  ok(run.following === false, 'following() is false while a lesson holds the key');
  await page.click('#kl-stop');
  ok(await until(() => App.store.get('fb.scale') === 'minorPent' && App.store.get('fb.root') === 4, null, 3000), 'stopped: back to E minor pentatonic (the song key, same family)');
  let s = await page.evaluate(() => SLNowPlaying.state());
  ok(!s.lesson && !s.handChanged && !s.held, 'following again, nothing held: ' + JSON.stringify({ lesson: s.lesson, hand: s.handChanged, held: s.held }));
  ok(await page.evaluate(() => document.documentElement.classList.contains('np-follow')), 'the key chip shows the live dot again');

  // ---- a course lesson too (the old "stuck after a lesson" case)
  await page.click('[data-kltier="start"]');
  await page.click('[data-kl="c-r"]');
  c = await card();
  ok(c.title === 'C major · Right hand' && c.tabs[1] === 'Start here*', 'a course lesson picked by hand: ' + c.title);
  await page.click('#kl-start');
  ok(await until(() => App.keysLessons.view === 'run' && App.store.get('fb.root') === 0 && App.store.get('fb.scale') === 'major'), 'C major lesson: the app shows C major');
  await page.click('#kl-stop');
  ok(await until(() => App.store.get('fb.root') === 4 && App.store.get('fb.scale') === 'minorPent', null, 3000), 'after the C major lesson: back to the song key');
  c = await card();
  ok(c.title === 'C major · Right hand', 'the hand pick stays for this song: ' + c.title);
  ok(await page.evaluate(() => App.store.get('kl.selCourse') === 'c-r'), 'remembered as the course lesson');

  // ---- a new song while a lesson runs: the run keeps its key, the next song key comes after it
  await page.click('#kl-start');
  ok(await until(() => App.keysLessons.view === 'run'), 'C major lesson running again');
  h.title = 'Song B'; h.artist = 'Band B';
  ok(await until(() => { const s = SLNowPlaying.state(); return s.song && s.song.title === 'Song B' && s.song.key === 'G major'; }, null, 6000), 'Song B (G major) arrives during the run');
  await page.waitForTimeout(400);
  k = await key(); s = await page.evaluate(() => SLNowPlaying.state());
  ok(k.root === 0 && k.scale === 'major' && s.held === true, 'the run keeps C major, the song key waits: ' + JSON.stringify([k, s.held]));
  await page.click('#kl-stop');
  ok(await until(() => App.store.get('fb.root') === 7 && App.store.get('fb.scale') === 'majorPent', null, 3000), 'run over: G major pentatonic (the new song, pentatonic family kept)');
  c = await card();
  ok(c.tabs[0] === 'Song key*' && c.title === 'G major · Right hand' && /Song B/.test(c.note), 'the card moves to the new song key: ' + c.title + ' / ' + c.note);
  ok(c.rows.indexOf('songp-r:G major pentatonic') >= 0, 'its pentatonic lesson is major: ' + c.rows.join(','));

  // ---- progress per key: a finished song lesson counts for "G major · Right hand"
  await page.evaluate(() => App.keysLessons.start(false));
  await page.evaluate(() => App.keysLessons.finish());
  ok(await until(() => App.keysLessons.view === 'done'), 'a song lesson finished (results)');
  const prog = await page.evaluate(() => Object.keys(App.store.get('kl.prog', {})));
  ok(prog.indexOf('song-r@7M') >= 0, 'its progress is kept per key: ' + prog.join(','));
  const sum = await page.evaluate(() => App.keysLessons.summary().map(x => x.id + ':' + x.name));
  ok(sum.indexOf('song-r@7M:G major') >= 0, 'Exercises Progress lists it: ' + sum.join(','));
  ok(await until(() => App.store.get('fb.root') === 7 && App.store.get('fb.scale') === 'majorPent', null, 3000), 'after the results: the song key again');
  await page.click('#kl-back');

  // ---- a key changed by hand before a lesson is kept after it (no snap back to the song)
  await page.evaluate(() => { App.store.set('fb.root', 2); App.store.set('fb.scale', 'major'); App.emit('fb:set', { source: 'user', root: 2, scale: 'major' }); });
  ok(await page.evaluate(() => SLNowPlaying.state().handChanged === true && SLNowPlaying.following() === false), 'a hand change: not following');
  await page.click('#kl-start');
  ok(await until(() => App.keysLessons.view === 'run'), 'a lesson runs');
  await page.click('#kl-stop');
  await page.waitForTimeout(500);
  k = await key();
  ok(!(k.root === 7 && k.scale === 'majorPent'), 'not pulled back to the song: ' + JSON.stringify(k));
  // and "Follow the song again" still works
  await page.click('#ctx-btn'); await page.waitForTimeout(100);
  await page.click('[data-npagain]');
  ok(await until(() => App.store.get('fb.root') === 7, null, 3000), 'Follow the song again: G major');
  await page.click('#ctx-btn').catch(() => {});

  // ---- LUMI practice: the targets move with the song, a hand change still stops it
  await page.evaluate(() => App.switchTo('lumipractice'));
  ok(await until(() => !!document.getElementById('lp-start')), 'LUMI practice page');
  await page.click('#lp-start');
  ok(await page.evaluate(() => SLLumiPractice.snapshot().running), 'a simulated session runs');
  h.title = 'Song C'; h.artist = 'Band C';
  ok(await until(() => App.store.get('fb.root') === 9, null, 6000), 'Song C moves the app key to A');
  await page.waitForTimeout(200);
  const lp = await page.evaluate(() => ({ snap: SLLumiPractice.snapshot(), status: document.getElementById('lp-status').textContent, scale: App.store.get('fb.scale') }));
  const inA = lp.snap.target.every(n => [9, 11, 0, 2, 4, 5, 7].indexOf(n % 12) >= 0);
  ok(lp.snap.running && lp.snap.target.length === 1 && inA && lp.scale === 'aeolian', 'the session goes on with a target in A minor: ' + JSON.stringify([lp.snap.running, lp.snap.target, lp.scale]));
  ok(/The Spotify song moved to A minor/.test(lp.status), 'it says why the target moved: ' + lp.status);
  await page.evaluate(() => { App.store.set('fb.root', 0); App.emit('fb:set', { source: 'user', root: 0 }); });
  await page.waitForTimeout(100);
  const lp2 = await page.evaluate(() => ({ running: SLLumiPractice.snapshot().running, status: document.getElementById('lp-status').textContent }));
  ok(!lp2.running && /Selected scale changed/.test(lp2.status), 'a hand change still stops it: ' + lp2.status);

  // ---- from the Learn tab: "Keys scale lessons" opens the lessons in the song's key
  await page.evaluate(() => App.switchTo('quiz'));
  ok(await until(() => !!document.querySelector('#learn-instruments [data-learn-entry="0"]')), 'Learn shows the Keys scale lessons entry');
  await page.click('#learn-instruments [data-learn-entry="0"]');
  ok(await until(() => App.active === 'piano'), 'it opens the Keys page');
  c = await card();
  ok(c.tabs[0] === 'Song key*' && c.title === 'A minor · Right hand' && /Song C/.test(c.note), 'with the Song C lessons (A minor): ' + c.title + ' / ' + c.note);

  // ---- Follow Spotify off: the tab goes, the course lesson comes back
  await page.evaluate(() => { App.switchTo('piano'); SLNowPlaying.setOn(false); });
  await page.waitForTimeout(200);
  c = await card();
  ok(c.tabs.length === 3 && c.tabs.every(t => !/Song key/.test(t)), 'no Song key tab without a song: ' + c.tabs.join(' | '));
  ok(c.title === 'C major · Right hand', 'the course lesson is back: ' + c.title);
  ok(await page.evaluate(() => SLNowPlaying.songKey() === null && SLNowPlaying.following() === false), 'songKey() null when off');

  ok(errs.length === 0, 'no page errors: ' + errs.join(' | '));
  await ctx.close();
  await b.close();
  console.log(fails ? fails + ' FAILED' : 'all passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('FAIL crashed', e); process.exit(1); });
