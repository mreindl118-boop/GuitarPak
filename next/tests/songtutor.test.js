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
  const A = a.parts.find(p => p.name === 'Verse');
  ok(A && A.chords.map(c => c.code).join(' ') === [G, D, Em, C].join(' ') && A.times === 4, 'the loop G D Em C heard first = the Verse, 4 times (the last pass found again): ' + (A && names({ parts: [A] })));
  ok(A && A.chords.map(c => c.roman).join(' ') === 'I V vi IV', 'places in G major: ' + (A && A.chords.map(c => c.roman).join(' ')));
  ok(a.parts[a.parts.length - 1].name === 'Ending', 'a chord heard once at the very end = Ending');
  ok(!a.events.some(e => e.code === '9:min'), 'a 0.2 s flicker is dropped');
  ok(a.order[0].name === 'Intro' && a.order[1].name === 'Verse' && a.order[1].times === 3 && a.order[2].name === 'Chorus', 'song order folds repeats: ' + a.order.map(o => o.name + 'x' + o.times).join(' '));
  ok(Math.abs(A.first - 4) < 0.01, 'Part A first at 0:04');

  // a verse loop and a chorus loop with the same chords turned round, and a two-chord link
  const V = ['9:min', '5:maj', '0:maj', '7:maj'], Ch = ['5:maj', '0:maj', '7:maj', '9:min'];
  s = []; [V, V, Ch, Ch, V, V, Ch, Ch, ['2:min', '5:maj'], Ch, Ch].forEach(p => p.forEach(c => s.push([c, 2])));
  ({ L, t } = build(s)); a = T.analyze(L, { end: t, key: { pc: 0 } });
  // 2.6.9: on the song's bar grid a chorus that starts on another chord of the verse loop is its own
  // part (it is played as one); the two-chord link in the middle no longer shifts what comes after it
  ok(a.parts.length === 2 && a.parts[0].name === 'Verse' && a.parts[0].times === 4 && a.parts[1].name === 'Chorus' && a.parts[1].times === 6 && a.parts[1].chords.map(c => c.code).join(' ') === Ch.join(' '),
    'verse loop and chorus loop on the bar grid: Verse x4, Chorus x6 (the link does not shift the bars after it): ' + names(a).join(', '));
  ok(!a.parts.some(p => p.chords.length <= 2) && !a.order.some(o => !o.name), 'a one-off pair of chords in the middle is a link: no part, not in the order: ' + a.order.map(o => o.name + 'x' + o.times).join(' '));
  // a part heard a little wrong once (one chord swapped) joins the part
  s = []; [V, V, V, ['9:min', '5:maj', '2:min', '7:maj'], V, V].forEach(p => p.forEach(c => s.push([c, 2])));
  ({ L, t } = build(s)); a = T.analyze(L, { end: t, key: { pc: 0 } });
  ok(a.parts.length === 1 && a.parts[0].times === 6 && a.parts[0].chords.map(c => c.code).join(' ') === V.join(' '), 'one chord heard wrong once: still Part A, 6 times: ' + names(a).join(', '));

  // SECTION NAMES: verse first, the part played most = chorus, a part always right before it = pre-chorus,
  // a late one-or-two-time part = bridge; own names (opts.names) win
  const Vs = ['9:min', '5:maj', '0:maj', '7:maj'], Pc = ['2:min', '4:min'], Co = ['5:maj', '7:maj', '0:maj', '4:min'], Br = ['2:min', '9:min', '4:min', '7:maj'];
  s = [['0:maj', 4]];
  [Vs, Vs, Pc, Pc, Co, Co, Vs, Vs, Pc, Pc, Co, Co, Br, Br, Co, Co, Co].forEach(p => p.forEach(c => s.push([c, 2])));
  s.push(['0:maj', 6]);
  ({ L, t } = build(s)); a = T.analyze(L, { end: t, key: { pc: 0 } });
  const nm = x => (a.parts.find(p => p.chords.map(c => c.code).join(' ') === x.join(' ')) || {}).name;
  ok(nm(Vs) === 'Verse' && nm(Co) === 'Chorus' && nm(Pc) === 'Pre-chorus' && nm(Br) === 'Bridge', 'named: Verse / Pre-chorus / Chorus / Bridge: ' + names(a).join(', '));
  ok(a.order.map(o => o.name + 'x' + o.times).join(' ') === 'Introx1 Versex2 Pre-chorusx2 Chorusx2 Versex2 Pre-chorusx2 Chorusx2 Bridgex2 Chorusx3 Endingx1', 'song order in sections (a two-chord part twice = x2): ' + a.order.map(o => o.name + 'x' + o.times).join(' '));
  ok(nm(Pc) && a.parts.find(p => p.name === 'Pre-chorus').times === 4, 'Dm Em Dm Em is the two-chord Pre-chorus, 4 times');
  const ck = a.parts.find(p => p.name === 'Chorus').key;
  a = T.analyze(L, { end: t, key: { pc: 0 }, names: { [ck]: 'Hook' } });
  ok(a.parts.some(p => p.name === 'Hook' && p.own && p.guess === 'Chorus'), 'a name you pick wins over the guess');

  // THE SONG FILE: plays vote per second; the chord heard most wins; a play is checked against the file
  const P1 = [[0, G], [40, D], [80, Em], [120, C]], P2 = [[0, G], [42, D], [80, '9:min'], [121, C]];
  let f = T.vote(null, { id: 's', title: 'S', list: P1, end: 16 });
  ok(f.passes === 1 && f.match === null && f.list.map(p => p[1]).join(' ') === [G, D, Em, C].join(' '), 'first full play = the file');
  f = T.vote(f, { id: 's', list: P2, end: 16 });
  ok(f.passes === 2 && f.match === 75, 'second play checked against the file: 75 % matched (' + f.match + ')');
  f = T.vote(f, { id: 's', list: P1, end: 16 });
  ok(f.passes === 3 && f.list.map(p => p[1]).join(' ') === [G, D, Em, C].join(' ') && f.list[1][0] === 40, 'the chord heard more wins (Em, 2 votes to 1), times kept: ' + JSON.stringify(f.list));
  ok(f.title === 'S' && f.votes.length === 16, 'one file per song, updated in place (title kept, 16 seconds of votes)');

  // KEYS > CHARTS TIDIES ITSELF
  const ch = (id, title, ms, song) => ({ id, title, song, cards: [{ name: 'X', notes: ms.map(m => ({ m })) }] });
  const td = T.tidy([ch('s1', 'Zed', [60], 'z'), ch('a', 'Mine', [60]), ch('b', 'Mine', [60]), ch('sgtx', 'Song A – Part A', [62]), ch('s2', 'Abc', [64], 'q'), ch('c', 'Other', [65])], { q: { title: 'Song A' } });
  ok(td.map(c => c.id).join(' ') === 'a c s2 s1', 'doubles go, old part charts of a saved song go, my charts first, then songs A-Z: ' + td.map(c => c.id).join(' '));

  // FEWER PARTS (2.6.9, Matt: "still a massive amount of parts"): a 4-part song heard the way the
  // chord listener hears it (late, sometimes the wrong chord, passing bits) comes out as at most 5
  // parts, on average close to 4; the song's tempo puts the chords on its bars
  (function () {
    let seed = 1; const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const REL = { '9:min': ['0:maj', '4:min'], '5:maj': ['2:min', '9:min'], '0:maj': ['9:min', '4:min'], '7:maj': ['11:min', '2:min'], '2:min': ['5:maj', '7:maj'], '4:min': ['0:maj', '7:maj'] };
    const V = ['9:min', '5:maj', '0:maj', '7:maj'], P = ['2:min', '5:maj', '7:maj', '7:maj'], C = ['0:maj', '7:maj', '9:min', '5:maj'], B = ['5:maj', '7:maj', '4:min', '9:min'];
    const form = [V, V, P, C, C, V, V, P, C, C, B, B, C, C, C], beat = 0.6;
    let tot = 0, worst = 0;
    for (let k = 0; k < 8; k++) {
      seed = 1000 + k * 7919;
      const L = [[0, '0:maj']]; let t = 8 * beat;
      form.forEach(ph => ph.forEach(c => {
        const lag = 0.3 + R() * 0.6, heard = R() < 0.12 ? (REL[c] || [c])[R() < 0.5 ? 0 : 1] : c;
        L.push([Math.round((t + lag) * 10), heard]);
        if (R() < 0.15) { const w = Object.keys(REL)[Math.floor(R() * 6)]; L.push([Math.round((t + lag + 0.8) * 10), w]); L.push([Math.round((t + lag + 1.4) * 10), heard]); }
        t += 4 * beat;
      }));
      L.push([Math.round((t + 0.4) * 10), '0:maj']); t += 8 * beat;
      const a = T.analyze(L, { end: t, key: { pc: 0 }, bpm: 100 });
      const main = a.parts.filter(p => p.name !== 'Intro' && p.name !== 'Ending').length;
      tot += main; worst = Math.max(worst, main);
    }
    ok(worst <= 5 && tot / 8 <= 4.6, 'a messy 4-part song: at most 5 parts, ' + (tot / 8) + ' on average (the old way: about 7)');
    // the same song clean: exactly Verse, Pre-chorus, Chorus, Bridge with an Intro and an Ending
    const L = [[0, '0:maj']]; let t = 8 * beat;
    form.forEach(ph => ph.forEach(c => { L.push([Math.round(t * 10), c]); t += 4 * beat; }));
    L.push([Math.round(t * 10), '0:maj']); t += 8 * beat;
    const a = T.analyze(L, { end: t, key: { pc: 0 }, bpm: 100 });
    ok(a.parts.map(p => p.name).join(' ') === 'Intro Verse Pre-chorus Chorus Bridge Ending' && Math.abs(a.unit - 2.4) < 0.01, 'clean: Intro Verse Pre-chorus Chorus Bridge Ending, one chord a bar at 100 bpm: ' + a.parts.map(p => p.name).join(' ') + ' / ' + a.unit);
    const vs = a.parts.find(p => p.name === 'Verse');
    ok(vs.chords.every(c => Math.abs(c.d - 2.4) < 0.01) && Math.abs(vs.len - 9.6) < 0.01, 'the Verse chords are one bar each (2.4 s), the part 4 bars');
    // a five-chord loop is a five-chord part
    const L5 = []; for (let i = 0; i < 16; i++) L5.push([i * 24, ['7:min', '3:maj', '10:maj', '5:maj', '2:maj'][i % 5]]);
    const a5 = T.analyze(L5, { end: 16 * 2.4, key: { pc: 7 }, bpm: 100 });
    ok(a5.parts[0].chords.length === 5 && a5.parts[0].times === 3, 'a five-chord loop: one five-chord part, 3 times: ' + names(a5).join(', '));
  })();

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
    parts: [...document.querySelectorAll('#sgt-card .sgt-part')].map(p => ({ head: p.querySelector('.sgt-pnsel').value + ' ' + p.querySelector('.sgt-pm').textContent, chords: [...p.querySelectorAll('.sgt-cn')].map(e => e.textContent), rn: [...p.querySelectorAll('.sgt-rn')].map(e => e.textContent) })),
    order: document.querySelector('#sgt-card .sgt-order').textContent
  }));
  ok(chart.song === 'Chord Song' && /Band C/.test(chart.sub), 'title + artist: ' + chart.song + ' / ' + chart.sub);
  ok(/G minor/i.test(chart.key), 'key shown: ' + chart.key);
  const pa = chart.parts[0] || { chords: [], rn: [], head: '' };
  ok(pa.chords.join(' ') === 'Gm Eb Bb F D', 'Part A = the loop, spelled for G minor: ' + pa.chords.join(' '));
  ok(pa.rn.join(' ') === 'i ♭VI ♭III ♭VII V', 'places in the key: ' + pa.rn.join(' '));
  ok(/^Verse/.test(pa.head) && /3 times/.test(pa.head), 'the loop = the Verse, plays 3 times: ' + pa.head);
  ok(/Ending/.test(chart.parts.map(p => p.head).join('|')), 'the last lone chord is the Ending');
  ok(/Verse.*×3.*Ending/.test(chart.order), 'song order: ' + chart.order);
  ok(await page.evaluate(() => { const s = document.querySelector('#sgt-card .sgt-c svg'); return +s.getAttribute('width') >= 180; }), 'bigger pictures: the keyboard is drawn at 189 px wide');
  ok(await page.evaluate(() => !document.querySelector('#sgt-card [data-sgt="save"]')), 'no Save as chart buttons any more (one song file instead)');
  // the pictures: Keys (3 dots each), Guitar (6-string boxes), Bass (4-string boxes)
  const dots = await page.evaluate(() => [...document.querySelectorAll('#sgt-card .sgt-part:first-child .sgt-c svg, #sgt-card .sgt-part .sgt-c svg')].slice(0, 5).map(s => s.querySelectorAll('circle').length));
  ok(dots.length === 5 && dots.every(n => n === 3), 'Keys: three colored dots per chord ' + dots.join(','));
  await page.click('#sgt-card [data-sgt="inst"][data-v="guitar"]');
  const gtr = await page.evaluate(() => { const s = document.querySelector('#sgt-card .sgt-c svg'); return { strings: [...s.querySelectorAll('line')].filter(l => l.getAttribute('x1') === l.getAttribute('x2')).length, pressed: document.querySelector('[data-sgt="inst"][data-v="guitar"]').getAttribute('aria-pressed') }; });
  ok(gtr.strings === 6 && gtr.pressed === 'true', 'Guitar: a six-string chord box ' + JSON.stringify(gtr));
  const inl = await page.evaluate(() => { const s = document.querySelector('#sgt-card .sgt-c svg'), all = [...s.children], d = [...s.querySelectorAll('.sgt-inlay')];
    return { n: d.length, behind: d.every(e => all.indexOf(e) < all.findIndex(x => x.tagName === 'circle' && !x.classList.contains('sgt-inlay'))), faint: d.every(e => e.getAttribute('fill') === '#fff' && +e.getAttribute('fill-opacity') < 0.5) }; });
  ok(inl.n === 2 && inl.behind && inl.faint, 'Guitar: the neck inlay dots (frets 3 and 5 of the Gm barre box), faint white, behind the fingers ' + JSON.stringify(inl));
  const gf = await page.evaluate(() => [...document.querySelector('#sgt-card .sgt-c svg').querySelectorAll('.sgt-f')].map(t => t.textContent).join(''));
  ok(gf === '134111', 'Guitar fingering on by default: Gm barre at fret 3 = 1 3 4 1 1 1 (' + gf + ')');
  const fc = await page.evaluate(() => [...document.querySelectorAll('#sgt-card .sgt-fb .sgt-f')].every(t => { const c = t.previousElementSibling; return c.tagName === 'circle' && t.getAttribute('x') === c.getAttribute('cx') && t.getAttribute('y') === c.getAttribute('cy') && t.getAttribute('dy') === '.35em' && !t.hasAttribute('dominant-baseline'); }));
  ok(fc, 'Finger numbers sit in the middle of their dots (same x/y as the dot, .35em down for the digit)');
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
  // LOOP SPEED (2.6.9): 50 % plays every chord twice as long; the pick is kept
  ok(await page.evaluate(() => [...document.querySelectorAll('#sgt-card [data-sgt="speed"]')].map(b => b.textContent).join('|') === '50 %|75 %|100 %' && document.querySelector('#sgt-card [data-sgt="speed"][data-v="1"]').getAttribute('aria-pressed') === 'true'), 'Loop speed 50 / 75 / 100 %, 100 % first');
  await page.click('#sgt-card [data-sgt="speed"][data-v="0.5"]');
  ok(await page.evaluate(() => App.store.get('sgt.speed') === 0.5 && document.querySelector('#sgt-card [data-sgt="speed"][data-v="0.5"]').getAttribute('aria-pressed') === 'true'), 'the 50 % pick is kept');
  await page.evaluate(() => { window.__at = []; const p = App.keys.play; App.keys.play = function (m, w) { if (m < 48) window.__at.push(App.getAudio().currentTime + w); return p.apply(this, arguments); }; });
  await page.click('#sgt-card [data-sgt="loop"][data-part="0"]');
  ok(await until(page, () => window.__at.length >= 2, null, 9000), 'the slow loop plays');
  const gap = await page.evaluate(() => ({ g: window.__at[1] - window.__at[0], d: App.songTutor.state().data.a.parts[0].chords[0].d }));
  ok(Math.abs(gap.g - gap.d * 2) < 0.05, 'at 50 % a chord lasts twice its time in the song: ' + gap.g.toFixed(2) + ' s for a ' + gap.d.toFixed(2) + ' s chord');
  await page.click('#sgt-card [data-sgt="loop"][data-part="0"]');
  await page.click('#sgt-card [data-sgt="speed"][data-v="1"]');

  // SAVE THIS SONG: nothing is saved until ticked; a ticked song's full play is saved, ONE file + ONE chart
  const bar = await page.evaluate(() => ({ tick: !!document.querySelector('#sgt-card [data-sgt="keep"][aria-pressed="false"]'), st: document.querySelector('#sgt-card .sgt-st').textContent }));
  ok(bar.tick && /Not saved/.test(bar.st), 'the tick is at the top, off: ' + bar.st);
  // a whole play, in steps the song position could really take
  const fullPlay = () => page.evaluate(() => {
    const np = App.nowPlaying, real = np.chordList; let pos = 1;
    np.chordList = function () { const c = real.call(np); c.pos = pos; return c; };
    App.songTutor.track();
    for (pos = 1; pos <= 39; pos += 4) App.songTutor.track();
    np.chordList = real;
  });
  await fullPlay();
  ok(await page.evaluate(() => !Object.keys(App.store.get('sgt.songs') || {}).length && !(App.store.get('cc.charts') || []).some(c => c.song)), 'a full play of a song NOT ticked saves nothing');
  await page.click('#sgt-card [data-sgt="keep"]');
  ok(await page.evaluate(() => /all the way through/.test(document.querySelector('#sgt-card .sgt-st').textContent) && document.querySelector('#sgt-card [data-sgt="keep"]').getAttribute('aria-pressed') === 'true'), 'ticked: saves after a full play');
  await page.evaluate(() => { App.songTutor.track(); });   // the song goes back to the start: a new play
  await page.evaluate(() => { const np = App.nowPlaying, real = np.chordList; np.chordList = function () { const c = real.call(np); c.pos = 0; return c; }; App.songTutor.track(); np.chordList = real; });
  await fullPlay();
  const saved = await page.evaluate(() => { const f = App.store.get('sgt.songs') || {}, ids = Object.keys(f), ch = (App.store.get('cc.charts') || []).filter(c => c.song);
    return { n: ids.length, passes: ids.length && f[ids[0]].passes, charts: ch.length, title: ch[0] && ch[0].title, first: ch[0] && ch[0].cards.slice(0, 5).map(c => c.name).join(' '), text: ch[0] && (ch[0].cards[0].part + ' ×' + ch[0].cards[0].times + ' · ' + ch[0].cards[0].text), order: ch[0] && ch[0].order && ch[0].order.length, f: ch[0] && ch[0].cards[0].notes.map(n => n.f).join() }; });
  ok(saved.n === 1 && saved.passes === 1 && saved.charts === 1, 'one full play = one song file + one chart ' + JSON.stringify(saved));
  ok(saved.title === 'Chord Song – Band C' && saved.first === 'Gm Eb Bb F D' && /^Verse ×3 · i/.test(saved.text) && saved.order > 0, 'the chart: the song in sections (part + repeats + song order), one keyboard per chord: ' + saved.text);
  ok(saved.f === '2,3,5', 'the chart has the fingering you changed');
  ok(await page.evaluate(() => /Saved · 1 full play/.test(document.querySelector('#sgt-card .sgt-st').textContent)), 'the top says Saved · 1 full play');
  const oc = await page.evaluate(() => { document.querySelector('#sgt-card [data-sgt="chart"]').click();
    const r = { page: App.active, active: App.store.get('cc.active'), parts: document.querySelectorAll('#cc-sheet .cc-parth').length, need: document.querySelectorAll('#cc-sheet .cc-chip').length };
    App.switchTo('songs'); return r; });
  ok(oc.page === 'chart' && /^song-/.test(oc.active) && oc.parts > 1 && oc.need > 2, 'Open in Charts: Keys > Charts with this song, part by part ' + JSON.stringify(oc));
  // a second play: checked against the file, the same file + chart updated, never a second one
  await page.evaluate(() => { const np = App.nowPlaying, real = np.chordList; np.chordList = function () { const c = real.call(np); c.pos = 0; return c; }; App.songTutor.track(); np.chordList = real; });
  await fullPlay();
  const two = await page.evaluate(() => { const f = App.store.get('sgt.songs') || {}, ids = Object.keys(f); return { n: ids.length, passes: f[ids[0]].passes, match: f[ids[0]].match, charts: (App.store.get('cc.charts') || []).filter(c => c.song).length, st: document.querySelector('#sgt-card .sgt-st').textContent }; });
  ok(two.n === 1 && two.passes === 2 && two.charts === 1, 'second play: the same file (2 plays) and still ONE chart ' + JSON.stringify(two));
  ok(two.match === 100 && /matched 100 %/.test(two.st), 'the play was checked against the saved chart: ' + two.st);
  // a jump ahead is not a full play
  await page.evaluate(() => { const np = App.nowPlaying, real = np.chordList; let pos = 0; np.chordList = function () { const c = real.call(np); c.pos = pos; return c; };
    App.songTutor.track(); pos = 2; App.songTutor.track(); pos = 36; App.songTutor.track(); pos = 38; App.songTutor.track(); np.chordList = real; });
  ok(await page.evaluate(() => Object.values(App.store.get('sgt.songs'))[0].passes === 2), 'skipping to the end is not a full play');

  // part names: a guess you can change
  await page.evaluate(() => { const s = document.querySelector('#sgt-card .sgt-pnsel'); s.value = 'Chorus'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  ok(await page.evaluate(() => document.querySelector('#sgt-card .sgt-pnsel').value === 'Chorus' && /Chorus/.test(document.querySelector('#sgt-card .sgt-order').textContent)), 'a part renamed to Chorus (song order too)');
  ok(await page.evaluate(() => (App.store.get('cc.charts') || []).filter(c => c.song)[0].cards[0].part === 'Chorus'), 'the song chart follows the new name');

  // Keys > Charts: tidy (doubles gone, songs grouped)
  await page.evaluate(() => { const a = App.store.get('cc.charts') || []; a.unshift({ v: 1, id: 'old1', title: 'Mine', lo: 48, oct: 2, cards: [{ id: 'x', name: 'C', hand: 'R', kind: 'chord', text: '', notes: [{ m: 60, f: 1 }] }] });
    a.unshift(JSON.parse(JSON.stringify(a[0]))); a[0].id = 'old2'; a.push({ v: 1, id: 'sgtzz', title: 'Chord Song – Part A', lo: 48, oct: 2, cards: [{ id: 'y', name: 'Gm', hand: 'R', kind: 'chord', text: '', notes: [{ m: 55, f: 1 }] }] }); App.store.set('cc.charts', a); });
  await page.evaluate(() => App.switchTo('chart')); await page.waitForTimeout(200);
  await page.evaluate(() => App.songTutor.commit(App.nowPlaying.chordList()));
  await page.evaluate(() => { App.switchTo('songs'); App.switchTo('chart'); }); await page.waitForTimeout(300);
  const cc = await page.evaluate(() => ({ ids: (App.store.get('cc.charts') || []).map(c => c.id), groups: [...document.querySelectorAll('#cc-pick optgroup')].map(g => g.label + ':' + g.children.length) }));
  ok(cc.ids.filter(i => /^old/.test(i)).length === 1 && cc.ids.indexOf('sgtzz') < 0 && /^song-/.test(cc.ids[cc.ids.length - 1]), 'Keys > Charts tidied: the double and the old part chart are gone, the song last ' + cc.ids.join(' '));
  ok(cc.groups.join(' ') === 'My charts:1 Saved songs:1', 'the chart picker groups My charts / Saved songs: ' + cc.groups.join(' '));

  // LOAD a saved song while Spotify plays something else
  await page.evaluate(() => App.switchTo('songs'));
  await page.evaluate(() => { const f = App.store.get('sgt.songs'), id = Object.keys(f)[0], o = JSON.parse(JSON.stringify(f[id])); o.id = 'other|song'; o.title = 'Old Song'; o.artist = 'Someone'; f['other|song'] = o; App.store.set('sgt.songs', f); App.songTutor.paint(); });
  const opts = await page.evaluate(() => [...document.querySelectorAll('#sgt-load option')].map(o => o.textContent));
  ok(opts.length === 3 && opts.indexOf('Old Song – Someone') >= 0, 'Saved songs picker lists the songs: ' + opts.join(' | '));
  await page.evaluate(() => { const s = document.getElementById('sgt-load'); s.value = 'other|song'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  ok(await page.evaluate(() => document.getElementById('sgt-song').textContent === 'Old Song' && /saved song/.test(document.getElementById('sgt-sub').textContent) && document.querySelectorAll('#sgt-card .sgt-part').length > 0 && !document.querySelector('#sgt-card [data-sgt="keep"]')), 'a saved song opens on the card, chart and all');
  await page.click('#sgt-card [data-sgt="now"]');
  ok(await page.evaluate(() => document.getElementById('sgt-song').textContent === 'Chord Song'), 'Back to the song playing now');

  // VOICE: the chord notes to sing, graded by the Voice page's own engine (SLVocal.listen)
  await page.click('#sgt-card [data-sgt="inst"][data-v="voice"]');
  ok(await page.evaluate(() => { const c = document.querySelector('#sgt-card .sgt-c'); return [...c.querySelectorAll('.sgt-vt b')].map(e => e.textContent).join(' ') === 'G Bb D'; }), 'Voice: Gm shows G Bb D to sing');
  ok(await page.evaluate(() => typeof SLVocal.listen === 'function'), 'the Voice page engine has listen()');
  h.seek(0); h.play();
  await until(page, () => SLActiveChords.state().name, null, 6000);
  await page.click('#sgt-card [data-sgt="sing"]');
  ok(await page.evaluate(() => !!App.songTutor.state().sing), 'Sing the chord notes: listening');
  const graded = await page.evaluate(() => {
    const pcs = SLActiveChords.state().pcs, good = 60 + ((pcs[0] - 60) % 12 + 12) % 12 + 12, bad = good + 1;
    const fr = m => ({ t: 0, midi: m, clarity: 0.95, rms: 0.05, peak: 0.1, tone: null });
    for (let i = 0; i < 15; i++) SLVocal.feed([fr(good + 0.1)]);
    for (let i = 0; i < 5; i++) SLVocal.feed([fr(bad)]);
    return App.songTutor.state().sing;
  });
  ok(graded && graded.all === 20 && graded.on === 15, 'frames graded against the chord playing now: 15 of 20 on ' + JSON.stringify(graded));
  await page.click('#sgt-card [data-sgt="sing"]');
  ok(await page.evaluate(() => !App.songTutor.state().sing && App.songTutor.state().last === 75 && /75 %/.test(document.getElementById('sgt-vread').textContent)), 'Stop: the score (75 %) shows and is kept as this song’s best');
  h.pause();
  await page.click('#sgt-card [data-sgt="inst"][data-v="keys"]');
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
