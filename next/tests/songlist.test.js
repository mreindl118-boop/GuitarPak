// The song list (js/songlist.js, App.songList): ONE list of the songs in the stores (chord
// charts, saved song files, My library, the teacher's notes, the song playing now), read fresh
// on every call. Seeded stores with MADE-UP songs: the merge of the sources, the order, match(),
// notesFor(), open() for each kind. And the notes reader (js/teachernotes.js) in a real browser:
// the browser's own HTML parser and the reader's own tag reader give the same lists.
const { chromium } = require('playwright');
const env = require('./env');
const F = require('./teachernotes-fixtures.js');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const J = JSON.stringify;

const card = (name, ms) => ({ id: 'k' + name, name, hand: 'R', kind: 'chord', text: '', notes: ms.map((m, i) => ({ m, f: [1, 3, 5][i] || 0 })) });
const loop = ['9:min', '5:maj', '0:maj', '7:maj'];
const file = (id, title, artist) => ({ id, title, artist, end: 64, key: null, bpm: 120, passes: 1, votes: [], match: null, u: 1,
  list: Array.from({ length: 16 }, (_, i) => [i * 40, loop[i % 4]]) });
const tab = (id, name) => ({ id, name, bars: 1, srcType: 'tab', steps: [{ notes: [{ s: 5, f: 0, midi: 64 }], bar: 0 }, { notes: [{ s: 4, f: 1, midi: 60 }], bar: 0 }] });
const MIDI = Buffer.from([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 1, 0xe0, 0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, 4, 0, 0xff, 0x2f, 0]).toString('base64');
const SEED = {
  'sgt.songs': {
    'sp:tkm': file('sp:tkm', 'Take On Me - 2016 Remaster', 'a-ha'),
    'sp:dr1': file('sp:dr1', 'Dreams (2004 Remaster)', 'Fleetwood Mac'),
    'sp:dr2': file('sp:dr2', 'Dreams', 'The Cranberries'),
    'sp:lrh': file('sp:lrh', 'The Long Road Home', 'Made Up Band')
  },
  'cc.charts': [
    { v: 1, id: 'c-clocks', title: 'Clocks', lo: 48, oct: 2, cards: [card('C', [60, 64, 67]), card('G', [55, 59, 62])] },
    { v: 1, id: 'song-tkm', song: 'sp:tkm', title: 'Take On Me - 2016 Remaster – a-ha', lo: 48, oct: 2, cards: [card('A', [57, 61, 64])] },
    { v: 1, id: 'song-gone', song: 'sp:gone', title: 'Yellow – Coldplay', lo: 48, oct: 2, cards: [card('C', [60, 64, 67])] }
  ],
  'sg.lib': [tab('sg-1', 'clocks (easy piano)'), { id: 'sg-2', name: 'Night Train', kind: 'score', mid: MIDI, from: 'midi' }, tab('sg-3', 'Morning Song')]
};

(async () => {
  const browser = await chromium.launch({ executablePath: env.CHROMIUM, args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } });
  await ctx.addInitScript((seed) => {
    if (sessionStorage.getItem('__seeded')) return;
    sessionStorage.setItem('__seeded', '1');
    ['help.seen', 'help.done', 'qz.landed'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
    Object.keys(seed).forEach(k => localStorage.setItem('guitarlab.' + k, JSON.stringify(seed[k])));
  }, SEED);
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(env.URL);
  await page.waitForFunction(() => window.App && App.songList && window.SLTeacherNotes && App.songTutor && window.SLChart && App.songs && App.active === 'quiz');

  console.log('# The notes reader in the browser');
  const rd = await page.evaluate((sheets) => {
    const T = SLTeacherNotes, out = {};
    Object.keys(sheets).forEach(k => { out[k] = { dom: JSON.stringify(T.parse({ html: sheets[k] })), own: JSON.stringify(T.parse({ html: sheets[k] }, { own: true })) }; });
    return out;
  }, { clipboard: F.clipboard(), nested: F.nested(), exported: F.exported(), margins: F.margins() });
  const want = J(F.EXPECT);
  Object.keys(rd).forEach(k => {
    ok(rd[k].dom === want, 'the browser\'s HTML parser reads the ' + k + ' sheet as expected' + (rd[k].dom === want ? '' : ': ' + rd[k].dom.slice(0, 400)));
    ok(rd[k].own === rd[k].dom, '... and the reader\'s own tag reader gives the same lists');
  });
  const md = await page.evaluate((text) => JSON.stringify(SLTeacherNotes.parse({ text })), F.markdown());
  ok(md === want, 'the Markdown sheet reads the same in the browser');

  console.log('# One list from five sources');
  // the notes: the made-up sheet as the reader reads it, plus three more songs
  await page.evaluate((html) => {
    const parsed = SLTeacherNotes.parse({ html });
    parsed.songs.push({ name: 'Long Road', red: false, notes: [{ text: 'Bridge: Em, C, G, D', chords: ['Em', 'C', 'G', 'D'] }] });
    parsed.songs.push({ name: 'Blue Monday', red: false, notes: [] });
    parsed.songs.push({ name: 'Fleetwood Mac: Dreams', red: false, notes: [{ text: 'Keep the groove light', chords: [] }] });
    App.store.set('pp.notes', { parsed });
  }, F.clipboard());
  // (js/diag.js notes every 20 s that this window is alive: that is not the song list's doing)
  const snap = () => page.evaluate(() => JSON.stringify(Object.keys(localStorage).filter(k => k.indexOf('guitarlab.diag.') !== 0).sort().map(k => [k, localStorage.getItem(k)])));
  const before = await snap();
  const all = await page.evaluate(() => App.songList.all());
  const by = id => all.filter(e => e.id === id)[0] || {};
  ok(J(all.map(e => e.id)) === J(['s:take on me', 's:dreams', 's:air la femme dargent', 's:blue monday', 's:clocks', 's:dreams~2', 's:long road home', 's:morning song', 's:night train', 's:yellow coldplay']),
    'this week\'s songs first, as the notes list them, then the rest A to Z ("The" does not count): ' + J(all.map(e => e.id)));
  ok(J(all.map(e => e.name)) === J(['Take On Me', 'Dreams', 'Air: La Femme d’Argent', 'Blue Monday', 'Clocks', 'Dreams', 'The Long Road Home', 'Morning Song', 'Night Train', 'Yellow – Coldplay']),
    'names: a saved title without "- 2016 Remaster" / "(2004 Remaster)": ' + J(all.map(e => e.name)));
  ok(J(all.map(e => e.red)) === J([true, true, true, false, false, false, false, false, false, false]), 'red = marked in the notes');
  let e = by('s:take on me');
  ok(e.src === 'chart' && J(e.has) === J({ chart: 'song-tkm', saved: 'sp:tkm', lib: null }) && e.artist === 'a-ha',
    'a saved song, its chart (the chart\'s `song`) and its name in the notes are ONE entry: ' + J(e));
  e = by('s:dreams');
  ok(e.src === 'saved' && J(e.has) === J({ chart: null, saved: 'sp:dr1', lib: null }) && e.artist === 'Fleetwood Mac', 'a saved song named in the notes: ' + J(e));
  e = by('s:dreams~2');
  ok(e.src === 'saved' && e.has.saved === 'sp:dr2' && e.artist === 'The Cranberries' && !e.red, 'the same title by somebody else stays its own song: ' + J(e));
  e = by('s:clocks');
  ok(e.src === 'chart' && J(e.has) === J({ chart: 'c-clocks', saved: null, lib: 'sg-1' }), 'my own chart and the library\'s "clocks (easy piano)" are one song: ' + J(e));
  e = by('s:long road home');
  ok(e.src === 'saved' && e.has.saved === 'sp:lrh' && !e.red, 'the notes\' "Long Road" is the saved "The Long Road Home" (two words inside the other name): ' + J(e));
  ok(by('s:morning song').src === 'library' && by('s:morning song').has.lib === 'sg-3' && by('s:night train').src === 'library' && by('s:night train').has.lib === 'sg-2', 'library items (a tab, a kept score)');
  ok(by('s:air la femme dargent').src === 'notes' && by('s:blue monday').src === 'notes' && J(by('s:blue monday').has) === J({ chart: null, saved: null, lib: null }), 'songs only the notes name');
  e = by('s:yellow coldplay');
  ok(e.src === 'chart' && e.has.chart === 'song-gone' && e.has.saved === null, 'a song chart whose song file is gone is a song by its title: ' + J(e));
  ok(all.every(x => !x.now), 'no song is "now" while Follow Spotify has none');

  console.log('# match()');
  const names = ['take on me', 'A-ha: Take On Me', 'Take On Me by a-ha', 'TAKE ON ME (live)', 'Take On Me - Someone Else', 'Dreams', 'Dreams - The Cranberries', 'Cranberries: Dreams', 'Fleetwood Mac - Dreams',
    'Long Road', 'the long road home', 'Road', 'Yellow', 'Coldplay: Yellow', 'La Femme d\'Argent', 'clocks (easy piano)', 'Night  Train!', 'Unknown Tune', '', null];
  const m = await page.evaluate((ns) => ns.map(n => { const x = App.songList.match(n); return x ? x.id : null; }), names);
  ok(J(m) === J(['s:take on me', 's:take on me', 's:take on me', 's:take on me', null, 's:dreams', 's:dreams~2', 's:dreams~2', 's:dreams',
    's:long road home', 's:long road home', null, 's:yellow coldplay', 's:yellow coldplay', 's:air la femme dargent', 's:clocks', 's:night train', null, null, null]),
    'a name finds its song: any case, "Artist: Title", "Title - Artist", "Title by Artist", "(live)"; the same title by another artist does not: ' + J(names.map((n, i) => n + ' > ' + m[i])));
  const full = await page.evaluate(() => App.songList.match('Take On Me'));
  ok(J(full) === J(by('s:take on me')), 'match() gives the entry as all() lists it');

  console.log('# notesFor()');
  const nf = await page.evaluate(() => ({ tkm: App.songList.notesFor('s:take on me'), dr: App.songList.notesFor('s:dreams'), lr: App.songList.notesFor('s:long road home'),
    clocks: App.songList.notesFor('s:clocks'), none: App.songList.notesFor('s:nothing here'), bad: App.songList.notesFor(null), byName: App.songList.notesFor('Take On Me') }));
  ok(J(nf.tkm) === J(F.EXPECT.songs[0].notes) && nf.tkm.length > 0, 'the notes on a song, text and chords: ' + J(nf.tkm.map(n => n.text + ' [' + n.chords.join(' ') + ']')));
  ok(J(nf.dr) === J(F.EXPECT.songs[1].notes.concat([{ text: 'Keep the groove light', chords: [] }])), 'a song named twice in the notes ("Dreams", "Fleetwood Mac: Dreams") has both lots of notes');
  ok(J(nf.lr) === J([{ text: 'Bridge: Em, C, G, D', chords: ['Em', 'C', 'G', 'D'] }]), 'notes under the short name reach the saved song');
  ok(J(nf.clocks) === '[]' && J(nf.none) === '[]' && J(nf.bad) === '[]', '[] for a song without notes and for an id that is no song');
  ok(J(nf.byName) === J(nf.tkm), 'a plain name works where an id is asked');
  ok(await snap() === before, 'all(), match() and notesFor() wrote nothing to the stores');

  console.log('# open()');
  const st = () => page.evaluate(() => ({ active: App.active, chart: SLChart.chart() ? SLChart.chart().id : null, ccActive: App.store.get('cc.active', null),
    loaded: App.songTutor.state().loaded, cur: App.songs.current ? App.songs.current.name : null, title: document.getElementById('sg-songtitle').textContent,
    msg: document.getElementById('sg-openmsg').textContent, dest: !document.getElementById('sg-opendest').hidden, undo: !document.getElementById('cc-undo').disabled }));
  let r = await page.evaluate(() => App.songList.open('s:clocks')), s = await st();
  ok(r === 'chart' && s.active === 'chart' && s.chart === 'c-clocks' && s.ccActive === 'c-clocks', 'a song with a chart opens it on Keys > Charts and says "chart": ' + J([r, s.active, s.chart]));
  ok(await page.$eval('#cc-title', el => el.value) === 'Clocks', '... the page shows that chart');
  await page.evaluate(() => SLChart.tap(0, 72));
  ok((await st()).undo, '(a dot on it: Undo has a step)');
  r = await page.evaluate(() => App.songList.open('s:take on me')); s = await st();
  ok(r === 'chart' && s.active === 'chart' && s.chart === 'song-tkm' && s.ccActive === 'song-tkm', 'a saved song with a chart opens the chart, also while Charts is the page on screen: ' + J([r, s.chart]));
  ok(!s.undo, '... and Undo does not hold the other chart\'s steps');
  r = await page.evaluate(() => { const keep = App.chordChart; delete App.chordChart; const x = App.songList.open('Yellow'); App.chordChart = keep; return x; }); s = await st();
  ok(r === 'chart' && s.chart === 'song-gone', 'a plain name opens its song; without the chart page\'s open hook the stored way still works: ' + J([r, s.chart]));
  r = await page.evaluate(() => App.songList.open('s:dreams')); s = await st();
  ok(r === 'songs' && s.active === 'songs' && s.loaded === 'sp:dr1', 'a saved song without a chart opens on the Songs page\'s song card and says "songs": ' + J([r, s.active, s.loaded]));
  ok(/Dreams/.test(await page.$eval('#sgt-card', el => el.textContent)), '... the card shows it');
  r = await page.evaluate(() => { App.switchTo('quiz'); return App.songList.open('s:morning song'); }); s = await st();
  ok(r === 'songs' && s.active === 'songs' && s.cur === 'Morning Song' && /^Morning Song/.test(s.title), 'a library tab opens the way a tap on its chip does: ' + J([r, s.cur, s.title]));
  r = await page.evaluate(() => { App.switchTo('quiz'); return App.songList.open('s:night train'); }); s = await st();
  ok(r === 'songs' && s.active === 'songs' && /Night Train · from My library/.test(s.msg) && s.dest, 'a kept score opens in Open a score with its routes: ' + J([r, s.msg]));
  r = await page.evaluate(() => { App.switchTo('quiz'); return App.songList.open('s:air la femme dargent'); }); s = await st();
  ok(r === 'songs' && s.active === 'songs', 'a song only the notes name opens the Songs page: ' + J([r, s.active]));
  r = await page.evaluate(() => { App.switchTo('quiz'); return [App.songList.open('s:nothing here'), App.songList.open(''), App.songList.open(null), App.songList.open({})]; }); s = await st();
  ok(J(r) === '[null,null,null,null]' && s.active === 'quiz', 'an id that is no song opens nothing and says null: ' + J(r));
  // a library list that changed since the chips were drawn: the chip's number is read fresh
  r = await page.evaluate(() => {
    const l = App.store.get('sg.lib', []);
    l.push({ id: 'sg-9', name: 'Evening Song', bars: 1, srcType: 'tab', steps: [{ notes: [{ s: 0, f: 3, midi: 43 }], bar: 0 }] });
    App.store.set('sg.lib', l);
    const en = App.songList.match('Evening Song');
    return [en && en.src, en && en.has.lib, App.songList.open('Evening Song'), App.songs.current && App.songs.current.name];
  });
  ok(J(r) === J(['library', 'sg-9', 'songs', 'Evening Song']), 'a library item added since the page was drawn is listed and opens: ' + J(r));

  console.log('# The song playing now, the starter chart, odd stores');
  r = await page.evaluate(() => {
    const np = App.nowPlaying, keep = { s: np.supported, c: np.chordList }, out = {};
    np.supported = () => true;
    np.chordList = () => ({ id: 'sp:now', title: 'Northern Lights - Radio Edit', artist: 'Made Up Band', end: 200, list: [] });
    out.fresh = App.songList.all().filter(x => x.now);
    App.songTutor.load('sp:dr1');
    out.opened = App.songList.open(out.fresh[0] ? out.fresh[0].id : 'x');
    out.loaded = App.songTutor.state().loaded;
    np.chordList = () => ({ id: 'sp:dr2', title: 'Dreams', artist: 'The Cranberries', end: 200, list: [] });
    out.savedNow = App.songList.all().filter(x => x.now).map(x => x.id + '|' + x.src);
    np.chordList = () => ({ id: 'sp:other', title: 'La Femme d\'Argent', artist: 'Air', end: 200, list: [] });
    out.notesNow = App.songList.all().filter(x => x.now).map(x => x.id + '|' + x.src);
    np.chordList = () => { throw new Error('link down'); };
    out.broken = App.songList.all().length;
    np.supported = keep.s; np.chordList = keep.c;
    return out;
  });
  ok(r.fresh.length === 1 && r.fresh[0].name === 'Northern Lights' && r.fresh[0].src === 'spotify' && r.fresh[0].artist === 'Made Up Band' && J(r.fresh[0].has) === J({ chart: null, saved: null, lib: null }),
    'the song Follow Spotify has now is in the list: ' + J(r.fresh));
  ok(r.opened === 'songs' && r.loaded === '', '... and opens the Songs page with the song card on the song playing (not a saved one opened before): ' + J([r.opened, r.loaded]));
  ok(J(r.savedNow) === J(['s:dreams~2|saved']), 'a saved song playing now is that entry (by its id, not by its title): ' + J(r.savedNow));
  ok(J(r.notesNow) === J(['s:air la femme dargent|notes']), 'a song of the notes playing now is that entry: ' + J(r.notesNow));
  ok(r.broken === 11, 'a Follow Spotify that throws costs only its own entry: ' + r.broken);
  r = await page.evaluate(() => {
    const keep = App.store.get('cc.charts', []), blank = n => ({ id: 'kb' + n, name: '', hand: 'R', kind: 'chord', text: '', notes: [] });
    App.store.set('cc.charts', keep.concat([
      { v: 1, id: 'c-start', title: 'My first chart', lo: 48, oct: 2, cards: [blank(1), blank(2)] },
      { v: 1, id: 'c-new', title: 'New chart', lo: 48, oct: 2, cards: [blank(3), { id: 'kd', name: 'D', hand: 'R', kind: 'chord', text: '', notes: [{ m: 62, f: 1 }] }] }]));
    const a = App.songList.all(), out = { start: a.filter(x => x.has.chart === 'c-start').length, made: a.filter(x => x.has.chart === 'c-new').map(x => x.name) };
    App.store.set('cc.charts', keep);
    // stores that hold something else
    const odd = {};
    ['cc.charts', 'sgt.songs', 'sg.lib', 'pp.notes'].forEach(k => { odd[k] = localStorage.getItem('guitarlab.' + k); });
    localStorage.setItem('guitarlab.cc.charts', '{"not":"a list"}');
    localStorage.setItem('guitarlab.sgt.songs', '[1,2,3]');
    localStorage.setItem('guitarlab.sg.lib', '"text"');
    localStorage.setItem('guitarlab.pp.notes', '{"parsed":{"songs":[null,7,{"name":""},{"name":"Only One","notes":"x"}]}}');
    out.odd = App.songList.all().map(x => x.id + '|' + x.src);
    out.oddNotes = App.songList.notesFor('s:only one');
    localStorage.setItem('guitarlab.pp.notes', '{broken');
    out.none = App.songList.all().length;
    Object.keys(odd).forEach(k => localStorage.setItem('guitarlab.' + k, odd[k]));
    out.back = App.songList.all().length;
    return out;
  });
  ok(r.start === 0 && J(r.made) === J(['New chart']), 'an untouched starter chart is no song; a "New chart" with keys on it is: ' + J(r));
  ok(J(r.odd) === J(['s:only one|notes']) && J(r.oddNotes) === '[]' && r.none === 0 && r.back === 11, 'stores that hold something else never throw: ' + J([r.odd, r.none, r.back]));

  ok(errs.length === 0, 'no page errors ' + J(errs));
  await browser.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
