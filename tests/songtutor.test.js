// SONG TUTORIAL (js/songtutor.js): the Spotify song's chords as a chart at the top of Play > Songs.
// Part 1 (pure Node): parts found from chords that come back (loops first), Intro / Ending /
// Short link names, the song order, flickers dropped, chord places in the key.
// Part 2 (browser, the fake Spotify Link of tests/fake-link.js playing Gm Eb Bb F D one chord a
// bar): the card's messages (Follow Spotify off, an older Spotify Link), the chart from the
// remembered chords, Keys / Guitar / Bass pictures, the chord playing now + the next one with
// Active chords, Loop this part (sound + keybed + stop), Save as chart (Keys > Charts).
const { chromium } = require('playwright');
const env = require('./env');
const T = require('../js/songtutor.js');
const { BAR, BARS, PROG, makeHelper, open } = require('./fake-link');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
function build(spec) { const L = []; let t = 0; spec.forEach(([c, d]) => { L.push([Math.round(t * 10), c]); t += d; }); return { L, t }; }
const names = a => a.parts.map(p => p.name + ':' + p.chords.map(c => c.code).join(' ') + 'x' + p.times);

// ---------------------------------------------------------------- part 1: the analysis
(function () {
  const G = '7:maj', D = '2:maj', Em = '4:min', C = '0:maj';
  let s = [[D, 4]];
  for (let r = 0; r < 3; r++) [G, D, Em, C].forEach(c => s.push([c, 2]));
  for (let r = 0; r < 2; r++) [C, D, G, Em].forEach(c => s.push([c, 2]));
  [G, D, Em, C].forEach(c => s.push([c, 2]));
  s.push(['9:min', 0.2]); s.push([G, 4]);
  let { L, t } = build(s);
  let a = T.analyze(L, { end: t, key: { pc: 7 } });
  ok(a.parts[0].name === 'Intro' && a.parts[0].times === 1, 'a chord heard once at the start = Intro: ' + names(a)[0]);
  const A = a.parts.find(p => p.name === 'A');
  ok(A && A.chords.map(c => c.code).join(' ') === [G, D, Em, C].join(' ') && A.times === 4, 'the loop G D Em C = Part A, 4 times (the last pass found again): ' + (A && names({ parts: [A] })));
  ok(A && A.chords.map(c => c.roman).join(' ') === 'I V vi IV', 'places in G major: ' + (A && A.chords.map(c => c.roman).join(' ')));
  ok(a.parts[a.parts.length - 1].name === 'Ending', 'a chord heard once at the very end = Ending');
  ok(!a.events.some(e => e.code === '9:min'), 'a 0.2 s flicker is dropped');
  ok(a.order[0].name === 'Intro' && a.order[1].name === 'A' && a.order[1].times === 3, 'song order folds repeats: ' + a.order.map(o => o.name + 'x' + o.times).join(' '));
  ok(Math.abs(A.first - 4) < 0.01, 'Part A first at 0:04');

  // a verse loop and a chorus loop with the same chords turned round, and a two-chord link
  const V = ['9:min', '5:maj', '0:maj', '7:maj'], Ch = ['5:maj', '0:maj', '7:maj', '9:min'];
  s = []; [V, V, Ch, Ch, V, V, Ch, Ch, ['2:min', '5:maj'], Ch, Ch].forEach(p => p.forEach(c => s.push([c, 2])));
  ({ L, t } = build(s)); a = T.analyze(L, { end: t, key: { pc: 0 } });
  const loopsFound = a.parts.filter(p => p.chords.length === 4 && p.times >= 2).map(p => p.chords.map(c => c.roman).join(' '));
  ok(loopsFound.indexOf('vi IV I V') !== -1 && loopsFound.indexOf('IV I V vi') !== -1, 'two loops found as two parts: ' + loopsFound.join(' | '));
  ok(a.parts.some(p => p.name === 'Short link'), 'a one-off pair of chords in the middle = Short link: ' + names(a).join(', '));

  ok(T.roman({ root: 10, q: 'maj' }, 0) === '♭VII' && T.roman({ root: 5, q: 'min' }, 0) === 'iv' && T.roman({ root: 11, q: 'dim' }, 0) === 'vii°', 'places: ♭VII, iv, vii°');
  ok(T.analyze([], {}).parts.length === 0 && T.analyze(null, {}).events.length === 0, 'no chords: nothing, no throw');
})();

// ---------------------------------------------------------------- part 2: the card in the app
const until = async (page, fn, arg, ms) => { try { await page.waitForFunction(fn, arg, { timeout: ms || 8000 }); return true; } catch (e) { return false; } };
(async () => {
  const b = await chromium.launch({ executablePath: env.CHROMIUM });
  const h = makeHelper();
  let { ctx, page, errs } = await open(b, h);
  await page.evaluate(() => App.switchTo('songs'));
  ok(await until(page, () => { const c = document.getElementById('sgt-card'); return c && c.parentNode.firstElementChild === c; }), 'the card is first on Play > Songs');
  ok(await page.evaluate(() => /Turn on Follow Spotify/.test(document.getElementById('sgt-body').textContent) && !!document.querySelector('[data-sgt="follow"]')), 'Follow Spotify off: says so, with a button that turns it on');

  // remembered chords for the song: the whole song, one chord a bar
  await page.evaluate(([bar, bars, prog]) => {
    const id = SLSongKey.songId('Band C', 'Chord Song'), l = [];
    for (let i = 0; i < bars; i++) l.push([Math.round(i * bar * 10), prog[i % prog.length].join(':')]);
    const m = {}; m[id] = { u: Date.now(), l }; App.store.set('np.chordmap', m);
  }, [BAR, BARS, PROG]);
  await page.click('[data-sgt="follow"]');
  ok(await until(page, () => { const s = SLNowPlaying.state(); return s.song && !s.song.loading && s.listen === true; }, null, 15000), 'the button turned Follow Spotify on; the song is found');
  await page.evaluate(() => SLNowPlaying.chooseKey({ pc: 7, mode: 'minor' }));
  ok(await until(page, () => document.querySelectorAll('#sgt-card .sgt-part').length > 0, null, 6000), 'the chart shows from the remembered chords');
  const chart = await page.evaluate(() => ({
    song: document.getElementById('sgt-song').textContent, sub: document.getElementById('sgt-sub').textContent,
    key: document.getElementById('sgt-key').textContent,
    parts: [...document.querySelectorAll('#sgt-card .sgt-part')].map(p => ({ head: p.querySelector('.sgt-ph').textContent, chords: [...p.querySelectorAll('.sgt-cn')].map(e => e.textContent), rn: [...p.querySelectorAll('.sgt-rn')].map(e => e.textContent) })),
    order: document.querySelector('#sgt-card .sgt-order').textContent
  }));
  ok(chart.song === 'Chord Song' && /Band C/.test(chart.sub), 'title + artist: ' + chart.song + ' / ' + chart.sub);
  ok(/G minor/i.test(chart.key), 'key shown: ' + chart.key);
  const pa = chart.parts[0] || { chords: [], rn: [], head: '' };
  ok(pa.chords.join(' ') === 'Gm Eb Bb F D', 'Part A = the loop, spelled for G minor: ' + pa.chords.join(' '));
  ok(pa.rn.join(' ') === 'i ♭VI ♭III ♭VII V', 'places in the key: ' + pa.rn.join(' '));
  ok(/Part A/.test(pa.head) && /3 times/.test(pa.head), 'Part A plays 3 times: ' + pa.head);
  ok(/Ending/.test(chart.parts.map(p => p.head).join('|')), 'the last lone chord is the Ending');
  ok(/A.*×3.*Ending/.test(chart.order), 'song order: ' + chart.order);
  // the pictures: Keys (3 dots each), Guitar (6-string boxes), Bass (4-string boxes)
  const dots = await page.evaluate(() => [...document.querySelectorAll('#sgt-card .sgt-part:first-child .sgt-c svg, #sgt-card .sgt-part .sgt-c svg')].slice(0, 5).map(s => s.querySelectorAll('circle').length));
  ok(dots.length === 5 && dots.every(n => n === 3), 'Keys: three colored dots per chord ' + dots.join(','));
  await page.click('#sgt-card [data-sgt="inst"][data-v="guitar"]');
  const gtr = await page.evaluate(() => { const s = document.querySelector('#sgt-card .sgt-c svg'); return { strings: [...s.querySelectorAll('line')].filter(l => l.getAttribute('x1') === l.getAttribute('x2')).length, pressed: document.querySelector('[data-sgt="inst"][data-v="guitar"]').getAttribute('aria-pressed') }; });
  ok(gtr.strings === 6 && gtr.pressed === 'true', 'Guitar: a six-string chord box ' + JSON.stringify(gtr));
  const gf = await page.evaluate(() => [...document.querySelector('#sgt-card .sgt-c svg').querySelectorAll('.sgt-f')].map(t => t.textContent).join(''));
  ok(gf === '134111', 'Guitar fingering on by default: Gm barre at fret 3 = 1 3 4 1 1 1 (' + gf + ')');
  await page.click('#sgt-card [data-sgt="inst"][data-v="bass"]');
  const bass = await page.evaluate(() => [...document.querySelector('#sgt-card .sgt-c svg').querySelectorAll('line')].filter(l => l.getAttribute('x1') === l.getAttribute('x2')).length);
  ok(bass === 4, 'Bass: a four-string box');
  ok(await page.evaluate(() => App.store.get('sgt.inst') === 'bass'), 'the instrument pick is remembered');
  await page.click('#sgt-card [data-sgt="inst"][data-v="keys"]');
  // fingering: automatic and on by default, a tap changes a finger, Reset brings the automatic one back
  const kf = await page.evaluate(() => [...document.querySelector('#sgt-card .sgt-c svg').querySelectorAll('.sgt-f')].map(t => t.textContent).join(''));
  ok(kf === '135' && await page.evaluate(() => document.querySelector('[data-sgt="showf"]').getAttribute('aria-pressed') === 'true'), 'Keys fingering on by default: Gm = 1 3 5 (' + kf + ')');
  await page.evaluate(() => { const t = document.querySelector('#sgt-card .sgt-c svg .sgt-f'); t.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
  const kf2 = await page.evaluate(() => [...document.querySelector('#sgt-card .sgt-c svg').querySelectorAll('.sgt-f')].map(t => t.textContent).join(''));
  ok(kf2 === '235', 'a tap on a finger number changes it (1 -> 2): ' + kf2);
  ok(await page.evaluate(() => { const m = App.store.get('sgt.fing') || {}, k = Object.keys(m)[0]; return k && m[k].keys && m[k].keys['7:min'].join() === '2,3,5'; }), 'the change is kept for this song + chord');
  ok(await page.evaluate(() => [...document.querySelectorAll('#sgt-card .sgt-c')].filter(c => c.querySelector('.sgt-cn').textContent === 'Gm').every(c => [...c.querySelectorAll('.sgt-f')].map(t => t.textContent).join('') === '235')), 'every Gm box shows the changed fingering');
  await page.click('#sgt-card [data-sgt="showf"]');
  ok(await page.evaluate(() => !document.querySelector('#sgt-card .sgt-f') && App.store.get('sgt.showf') === false), 'Fingers off hides the numbers');
  await page.click('#sgt-card [data-sgt="showf"]');

  // the chord playing now, with Active chords (shown from memory as the song plays)
  ok(await page.evaluate(() => /Turn on Active chords/.test(document.querySelector('#sgt-card .sgt-note').textContent)), 'Active chords off: the note offers to turn it on');
  await page.click('#sgt-card .sgt-note [data-sgt="chords"]');
  h.seek(0); h.play();
  ok(await until(page, () => document.querySelector('#sgt-card .sgt-c.now'), null, 8000), 'a bright box = the chord playing now');
  let right = 0, total = 0, sawNext = false;
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(200);
    const s = await page.evaluate(() => { const n = document.querySelector('#sgt-card .sgt-c.now'), x = document.querySelector('#sgt-card .sgt-c.next'), a = SLActiveChords.state();
      return { box: n ? n.querySelector('.sgt-cn').textContent : '', active: a.name, next: x ? x.querySelector('.sgt-cn').textContent : '', nextName: a.nextName, playing: !!document.querySelector('#sgt-card .sgt-part.playing'), order: !!document.querySelector('#sgt-card .sgt-o.on') }; });
    if (!s.active) continue;
    total++; if (s.box === s.active && s.playing && s.order) right++;
    if (s.next && s.next === s.nextName) sawNext = true;
  }
  ok(total > 8 && right / total >= 0.85, 'the bright box follows the chord shown everywhere (and its part + song-order chip) ' + right + '/' + total);
  ok(sawNext, 'the dashed box is the next chord');
  h.pause();

  // Loop this part: plays (keys voice), lights the keybed, the box moves, Stop ends it
  await page.evaluate(() => { window.__played = []; const p = App.keys.play; App.keys.play = function (m, w, d, g) { window.__played.push(m); return p.apply(this, arguments); }; });
  await page.click('#sgt-card [data-sgt="loop"][data-part="0"]');
  ok(await until(page, () => document.querySelector('#sgt-card .sgt-c.loop') && window.__played.length >= 4, null, 6000), 'Loop this part: the chord sounds and its box lights');
  const lp = await page.evaluate(() => ({ st: App.songTutor.state().loop, btn: document.querySelector('[data-sgt="loop"][data-part="0"]').textContent, lit: App.midi && App.midi.guideNow ? App.midi.guideNow : null }));
  ok(lp.st && lp.st.part === 0 && /Stop/.test(lp.btn), 'the button says Stop while it loops');
  await page.evaluate(() => App.emit('transport:claim', { owner: 'met' }));
  ok(await page.evaluate(() => !App.songTutor.state().loop && !document.querySelector('#sgt-card .sgt-c.loop')), 'the metronome starting stops the loop');
  await page.click('#sgt-card [data-sgt="loop"][data-part="0"]');
  await page.waitForTimeout(300);
  await page.click('#sgt-card [data-sgt="loop"][data-part="0"]');
  ok(await page.evaluate(() => !App.songTutor.state().loop), 'Stop ends it');

  // Save as chart -> Keys > Charts
  await page.click('#sgt-card [data-sgt="save"][data-part="0"]');
  const ch = await page.evaluate(() => { const a = App.store.get('cc.charts') || []; return { title: a[0] && a[0].title, names: a[0] ? a[0].cards.map(c => c.name) : [], notes: a[0] ? a[0].cards[0].notes.map(n => n.m) : [], active: App.store.get('cc.active') === (a[0] && a[0].id) }; });
  ok(ch.title === 'Chord Song – Part A' && ch.names.join(' ') === 'Gm Eb Bb F D' && ch.active, 'Save as chart: a new chart in Keys > Charts ' + JSON.stringify(ch));
  ok(ch.notes.join() === '55,58,62', 'Gm as G Bb D');
  ok(await page.evaluate(() => (App.store.get('cc.charts') || [])[0].cards[0].notes.map(n => n.f).join() === '2,3,5'), 'the saved chart has the changed fingering');
  await page.evaluate(() => App.switchTo('songs')); await page.waitForTimeout(200);
  await page.click('#sgt-card [data-sgt="resetf"]');
  ok(await page.evaluate(() => [...document.querySelector('#sgt-card .sgt-c svg').querySelectorAll('.sgt-f')].map(t => t.textContent).join('') === '135' && !document.querySelector('[data-sgt="resetf"]')), 'Reset my fingers: back to the automatic fingering');
  await page.evaluate(() => App.switchTo('chart')); await page.waitForTimeout(300);
  ok(await page.evaluate(() => SLChart.chart().title === 'Chord Song – Part A'), 'Keys > Charts opens on it');
  ok(errs.length === 0, 'no page errors: ' + errs.join(' | '));
  await ctx.close();

  // an older Spotify Link: named
  const h2 = makeHelper({ old: true });
  ({ ctx, page, errs } = await open(b, h2));
  await page.evaluate(() => { SLNowPlaying.setOn(true); App.switchTo('songs'); });
  ok(await until(page, () => /newer Spotify Link/.test((document.getElementById('sgt-body') || {}).textContent || ''), null, 15000), 'older Spotify Link: the card names the update');
  ok(errs.length === 0, 'no page errors: ' + errs.join(' | '));
  await ctx.close(); await b.close();
  console.log(fails ? fails + ' FAILED' : 'all passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('FAIL crashed', e); process.exit(1); });
