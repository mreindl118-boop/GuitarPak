// KARAOKE on the Voice page (js/karaoke.js, 2.8.5): the Spotify song's words in time, chords over them,
// a melody kept from the owner's own take.
// Part 1 (pure Node): LRC lines, chords placed over words, held notes from frames, melody merge, titles.
// Part 2 (browser, the fake Spotify Link of tests/fake-link.js + a fake LRCLIB on page.route):
// Sing to = Spotify song, the Follow Spotify button, words found by artist + title + length, the
// line that moves with the song, chords over the words, "none found", a take kept as the melody.
const { chromium } = require('playwright');
const env = require('./env');
const K = require('../js/karaoke.js');
const { BAR, BARS, PROG, makeHelper, open } = require('./fake-link');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }

// ---------------------------------------------------------------- part 1
(function () {
  const L = K.parseLRC('[ar:Band]\n[00:01.50]Hello there\n[00:04.00][00:20.00]Again <00:04.50>and\n[00:07.2]\nno tag');
  ok(L.length === 4 && L[0].t === 1.5 && L[0].text === 'Hello there', 'LRC: time tags read, header tags dropped');
  ok(L[1].text === 'Again and' && L[3].t === 20 && L[3].text === 'Again and', 'a line with two tags plays twice; word tags removed');
  ok(L[2].text === '' && L[2].t === 7.2, 'an empty line keeps its time (an instrumental gap)');
  const ev = K.chordEvents([[0, '7:min'], [5, '7:min'], [24, '3:maj'], [48, '10:maj'], [9, 'x']]);
  ok(ev.length === 3 && ev[1].t === 2.4, 'chord list: repeats folded, bad codes dropped');
  const w = K.placeChords('one two three four', 1, 5, ev);
  ok(w[0].c.join() === '7:min', 'the chord sounding at the line start sits over its first word');
  ok(w.findIndex(x => x.c.includes('3:maj')) === 1, 'a change 1.4 s into a 4 s line goes over the second word: ' + JSON.stringify(w));
  ok(K.placeChords('a b', 1, 4.8, ev)[1].c.includes('10:maj') === false, 'a change at the next line start stays off this line');
  const fr = []; for (let i = 0; i < 40; i++) fr.push({ t: i * 0.01, midi: 60.1, clarity: 0.9, rms: 0.02 });
  for (let i = 0; i < 10; i++) fr.push({ t: 0.4 + i * 0.01, midi: NaN, clarity: 0, rms: 0 });
  for (let i = 0; i < 30; i++) fr.push({ t: 0.5 + i * 0.01, midi: 64, clarity: 0.9, rms: 0.02 });
  for (let i = 0; i < 5; i++) fr.push({ t: 0.8 + i * 0.01, midi: 67, clarity: 0.9, rms: 0.02 });
  const n = K.notesFrom(fr);
  ok(n.length === 2 && n[0].m === 60 && n[1].m === 64, 'held notes from frames (a 50 ms blip is dropped): ' + JSON.stringify(n));
  const m = K.mergeMelody([{ t: 0, d: 1, m: 50 }, { t: 5, d: 1, m: 52 }, { t: 12, d: 1, m: 53 }], [{ t: 5.5, d: 1, m: 60 }], 4, 10);
  ok(m.map(x => x.m).join() === '50,60,53', 'a new take replaces the melody only where it was sung');
  ok(K.cleanTitle('Song Name - Remastered 2014') === 'Song Name' && K.cleanTitle('Hit (feat. Someone)') === 'Hit', 'titles cleaned for the search');
})();

// ---------------------------------------------------------------- part 2
const until = async (page, fn, arg, ms) => { try { await page.waitForFunction(fn, arg, { timeout: ms || 8000 }); return true; } catch (e) { return false; } };
const LRC = []; for (let i = 0; i < BARS; i++) LRC.push('[00:' + (i * BAR).toFixed(2).padStart(5, '0') + ']Line ' + (i + 1) + ' sing these words now');
(async () => {
  const b = await chromium.launch({ executablePath: env.CHROMIUM });
  const h = makeHelper();
  let { ctx, page, errs } = await open(b, h);
  const asks = [];
  let lrclib = 'ok';
  await ctx.route('https://lrclib.net/**', route => {
    const u = new URL(route.request().url()); asks.push(u.pathname + u.search);
    const cors = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' };
    if (lrclib === 'none') return route.fulfill({ status: u.pathname.endsWith('/search') ? 200 : 404, headers: cors, body: u.pathname.endsWith('/search') ? '[]' : '{"code":404}' });
    if (u.pathname === '/api/get' && u.searchParams.get('artist_name') === 'Band C' && u.searchParams.get('track_name') === 'Chord Song')
      return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ id: 1, trackName: 'Chord Song', artistName: 'Band C', duration: 39, instrumental: false, plainLyrics: 'x', syncedLyrics: LRC.join('\n') }) });
    return route.fulfill({ status: 404, headers: cors, body: '{}' });
  });
  await page.evaluate(() => App.switchTo('vocal'));
  ok(await until(page, () => !!document.querySelector('#vx-mode button[data-v="song"]')), 'Sing to has "Spotify song"');
  await page.click('#vx-mode button[data-v="song"]');
  ok(await page.evaluate(() => !document.getElementById('vx-kar').hidden && App.store.get('vx.mode') === 'song'), 'picking it shows the karaoke card (inside the Voice card)');
  ok(await page.evaluate(() => document.getElementById('vx-reff').hidden && document.getElementById('vx-wuf').hidden), 'warm-up and guide-note fields hide in this mode');
  ok(await page.evaluate(() => /Turn on Follow Spotify/.test(document.getElementById('vx-kar').textContent) && !!document.querySelector('[data-kar="follow"]')), 'Follow Spotify off: says so, with a button');
  await page.evaluate(([bar, bars, prog]) => {
    const id = SLSongKey.songId('Band C', 'Chord Song'), l = [];
    for (let i = 0; i < bars; i++) l.push([Math.round(i * bar * 10), prog[i % prog.length].join(':')]);
    const m = {}; m[id] = { u: Date.now(), l }; App.store.set('np.chordmap', m);
  }, [BAR, BARS, PROG]);
  await page.click('[data-kar="follow"]');
  ok(await until(page, () => { const s = SLNowPlaying.state(); return s.song && !s.song.loading; }, null, 15000), 'the button turned Follow Spotify on; the song is found');
  await page.evaluate(() => SLNowPlaying.chooseKey({ pc: 7, mode: 'minor' }));
  ok(await until(page, () => SLKaraoke.lyrics() && SLKaraoke.lyrics().state === 'ok'), 'the words came from LRCLIB');
  ok(asks.some(a => /^\/api\/get\?/.test(a) && /artist_name=Band%20C/.test(a) && /track_name=Chord%20Song/.test(a) && /duration=\d+/.test(a)), 'asked by artist, title and length: ' + asks[0]);
  h.seek(BAR * 2 + 0.3); h.play();
  ok(await until(page, () => /Line 3 sing/.test((document.querySelector('.kar-now') || {}).textContent || ''), null, 6000), 'the big line is the one being sung now (line 3)');
  const v = await page.evaluate(() => ({ now: document.querySelector('.kar-now').textContent, next: [...document.querySelectorAll('.kar-next')].map(e => e.textContent), chords: [...document.querySelectorAll('.kar-now .kar-c')].map(e => e.textContent).filter(Boolean), title: document.querySelector('.kar-song').textContent }));
  ok(v.next.length === 2 && /Line 4/.test(v.next[0]), 'the next two lines below it: ' + v.next.join(' | '));
  ok(v.chords.length >= 1 && /^(B♭|Bb|E♭|Eb|F|D|Gm)$/.test(v.chords[0]), 'a chord sits over the first word, spelled for G minor: ' + v.chords.join(','));
  ok(/Chord Song/.test(v.title) && /Band C/.test(v.title), 'song title + artist on the card: ' + v.title);
  ok(await until(page, () => /Line [5-9] sing/.test(document.querySelector('.kar-now').textContent), null, 8000), 'the line moves on with the song');
  await page.click('[data-kshow="words"]');
  ok(await page.evaluate(() => !document.querySelector('.kar-now .kar-c') && App.store.get('kar.show') === 'words'), 'Show Words: no chords');
  ok(await page.evaluate(() => JSON.stringify(App.store.get('kar.lyr')).includes('Line 1')), 'the words are kept for next time (kar.lyr)');

  // a take while the song plays, kept as the melody
  await page.click('[data-kshow="melody"]');
  ok(await page.evaluate(() => !document.getElementById('kar-cv').hidden && /No melody yet/.test(document.getElementById('vx-kar').textContent)), '+ melody: the strip shows, no melody yet');
  await page.evaluate(() => {
    const c = App.getAudio(); const t0 = c.currentTime;
    // a take recorded by hand: what stopRec would leave, with song position
    const frames = []; for (let i = 0; i < 100; i++) frames.push({ t: i * 0.01, midi: 62, clarity: 0.9, rms: 0.03 });
    for (let i = 0; i < 100; i++) frames.push({ t: 1 + i * 0.01, midi: 65, clarity: 0.9, rms: 0.03 });
    window.__take = { id: 'tkx', frames, pcm: new Float32Array(48000 * 2), sr: 48000, song: { id: SLSongKey.songId('Band C', 'Chord Song'), pos0: 10 } };
    SLVocal.selected = () => window.__take;
  });
  await page.click('[data-kar="use"]');
  const mel = await page.evaluate(() => SLKaraoke.melody());
  ok(mel && mel.notes.length === 2 && mel.notes[0].t === 10 && mel.notes[0].m === 62 && mel.notes[1].m === 65, 'the take became the melody in song time: ' + JSON.stringify(mel && mel.notes));
  ok(await page.evaluate(() => /Melody: 2 notes/.test(document.getElementById('vx-kar').textContent)), 'the card says how many notes');
  await page.click('[data-kar="clear"]');
  ok(await page.evaluate(() => !SLKaraoke.melody()), 'Clear melody');

  // Record in this mode marks where the song is (js/vocal.js keeps it on the take as take.song)
  await page.evaluate(() => { delete SLVocal.selected; });
  const mk = await page.evaluate(() => SLKaraoke.mark());
  ok(mk && mk.id === (await page.evaluate(() => SLSongKey.songId('Band C', 'Chord Song'))) && mk.pos > 0 && typeof mk.ctxAt === 'number', 'mark(): song id + position for a take ' + JSON.stringify(mk));

  // a song with no words
  lrclib = 'none';
  await page.evaluate(() => { App.store.set('kar.lyr', {}); });
  await page.reload();
  await page.waitForFunction(() => window.App && App.active && window.SLKaraoke);
  await page.evaluate(() => App.switchTo('vocal'));
  ok(await until(page, () => /No words found/.test(document.getElementById('vx-kar').textContent), null, 15000), 'no words on LRCLIB: says so, the score still runs');
  ok(asks.some(a => /^\/api\/search\?/.test(a)), 'after a miss it searched with a cleaned title');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close();
  console.log(fails ? fails + ' FAILED' : 'all karaoke checks passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
