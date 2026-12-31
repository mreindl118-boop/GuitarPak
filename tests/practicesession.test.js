// Practice > Today's session (js/practicesession.js): ONE session with two lanes,
// Technique and Songs. The What? switch, how the minutes are shared between the
// lanes and the instruments, the Keys technique blocks in the teacher's order,
// Voice riding on an instrument, the top-bar countdown, the check-in, the week
// line, and that nothing starts by itself. The song list, the Exercises door, the
// five-finger lesson and the teacher's notes are other modules: the page is
// tested without them first, then with stand-ins (made-up songs and notes).
const { chromium } = require('playwright');
const env = require('./env');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }

// the page's clock starts at NOON of today and runs on from there (kept over a
// reload), so a run near midnight never crosses into the next day
function noonClock() {
  const Real = Date; let off = +sessionStorage.getItem('__ps_off');
  if (!off) { const noon = new Real(); noon.setHours(12, 0, 0, 0); off = (noon.getTime() - Real.now()) || 1; sessionStorage.setItem('__ps_off', String(off)); }
  function Fixed(...a) { if (!new.target) return new Real(Real.now() + off).toString(); return Reflect.construct(Real, a.length ? a : [Real.now() + off], new.target); }
  Fixed.prototype = Real.prototype; Fixed.now = () => Real.now() + off; Fixed.UTC = Real.UTC; Fixed.parse = Real.parse;
  window.Date = Fixed;
}
async function open(browser, viewport) {
  const ctx = await browser.newContext({ viewport: viewport || { width: 1200, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript(noonClock);
  await ctx.addInitScript(() => {
    if (sessionStorage.getItem('__ps_seeded')) return;
    sessionStorage.setItem('__ps_seeded', '1');
    ['help.seen', 'help.done', 'qz.landed'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
  });
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(env.URL);
  await page.waitForFunction(() => window.App && App.practiceSession && App.practicePlan && App.active);
  return { ctx, page, errs };
}
const S = page => page.evaluate(() => App.practiceSession.state());
const sum = bs => bs.reduce((a, b) => a + b.min, 0);
const toast = page => page.evaluate(() => { const t = document.getElementById('app-toast'); return t && !t.hidden ? t.textContent : ''; });
// answer the open check-in and go on
async function checkIn(page, focus, fit) {
  await page.click('[data-ps-focus="' + (focus || 3) + '"]'); await page.click('[data-ps-fit="' + (fit || 'right') + '"]'); await page.click('#ps-go');
  await page.waitForFunction(() => document.getElementById('ps-check').hidden);
}

(async () => {
  const browser = await chromium.launch({ executablePath: env.CHROMIUM, args: ['--autoplay-policy=no-user-gesture-required'] });
  let { ctx, page, errs } = await open(browser);

  console.log('# nothing starts by itself');
  let boot = await page.evaluate(() => ({ chip: document.getElementById('ps-chip'), hidden: document.getElementById('ps-chip') && document.getElementById('ps-chip').hidden, run: App.store.get('ps.run', null), page: App.active, check: !!document.getElementById('ps-check') }));
  ok(boot.chip && boot.hidden && !boot.run && !boot.check, 'boot shows no countdown, no check-in and no running block');
  ok(boot.page === 'quiz', 'the app still opens on its usual home page (' + boot.page + ')');

  console.log('# Today, with two lanes');
  await page.evaluate(() => { App.practiceSession._weekday(1); App.switchTo('practiceplan'); });
  let dom = await page.evaluate(() => {
    const q = s => document.querySelector(s), r = s => q(s).getBoundingClientRect();
    return { card: !!q('#panel-practiceplan #ps-card'), order: q('#ps-card').compareDocumentPosition(q('#ps-lanes')) & 4,
      picks: [...document.querySelectorAll('[data-ps-inst]')].map(b => b.dataset.psInst + ':' + b.getAttribute('aria-pressed')).join(),
      kinds: [...document.querySelectorAll('[data-ps-kind]')].map(b => b.textContent + ':' + b.getAttribute('aria-pressed')).join(),
      lanes: [...document.querySelectorAll('.ps-lane')].map(l => l.dataset.lane + ':' + l.querySelector('h2').textContent + ':' + l.querySelector('.ps-lh p').textContent).join('|'),
      side: r('.ps-lane[data-lane="tech"]').right <= r('.ps-lane[data-lane="song"]').left && Math.abs(r('.ps-lane[data-lane="tech"]').top - r('.ps-lane[data-lane="song"]').top) < 2,
      nums: [...document.querySelectorAll('#ps-lanes .ps-n')].map(n => n.textContent).join(''), two: q('#ps-lanes').classList.contains('ps-two'),
      count: q('#pp-count').textContent, start: q('#ps-start').textContent, pages: [...document.querySelectorAll('.subtab')].map(b => b.dataset.page) };
  });
  ok(dom.card && dom.order, 'the setup card comes first, the lanes under it');
  ok(dom.picks === 'guitar:true,keys:false,bass:false,voice:false', 'Monday suggests guitar, one instrument');
  ok(dom.kinds === 'Technique:false,Songs:false,Both:true', 'What? = Technique | Songs | Both, and Both is the start (' + dom.kinds + ')');
  ok(dom.lanes === 'tech:Technique:Skills: fingers, scales, chords, theory|song:Songs:The specifics: one song at a time', 'two lanes: ' + dom.lanes);
  ok(dom.side && dom.two, 'side by side on a wide screen');
  let s = await S(page);
  ok(dom.nums === '12345' && s.parts.map(p => p.lane).join() === 'tech,song', 'the blocks are numbered in the order they are played: technique, then the song (' + dom.nums + ')');
  ok(/^0 of 5 done$/.test(dom.count), 'the head counts the blocks: ' + dom.count);
  ok(/^Start: Tune \+ warm up · \d+ min$/.test(dom.start), 'one Start button for the next open block: ' + dom.start);
  ok(dom.pages.indexOf('practicesession') < 0, 'no new page was added');

  console.log('# What? shows one lane or both');
  await page.click('[data-ps-kind="tech"]');
  let k1 = await page.evaluate(() => ({ lanes: [...document.querySelectorAll('.ps-lane')].map(l => l.dataset.lane).join(), two: document.getElementById('ps-lanes').classList.contains('ps-two'), kind: App.store.get('ps.kind'), song: !!document.getElementById('ps-song') }));
  ok(k1.lanes === 'tech' && !k1.two && k1.kind === 'tech' && !k1.song, 'Technique: only the Technique lane, no song picker');
  s = await S(page);
  ok(s.kind === 'tech' && s.lanes.length === 1 && s.parts.length === 1 && s.parts[0].min === s.minutes && sum(s.parts[0].blocks) === s.minutes, 'one lane gets all the minutes (' + s.minutes + ')');
  await page.click('[data-ps-kind="song"]');
  let k2 = await page.evaluate(() => ({ lanes: [...document.querySelectorAll('.ps-lane')].map(l => l.dataset.lane).join(), kind: App.store.get('ps.kind'), song: !!document.getElementById('ps-song'), focus: document.activeElement && document.activeElement.getAttribute('data-ps-kind') }));
  ok(k2.lanes === 'song' && k2.kind === 'song' && k2.song, 'Songs: only the Songs lane, with its song picker');
  ok(k2.focus === 'song', 'the focus stays on the switch that was pressed');
  await page.click('[data-ps-kind="both"]');

  console.log('# the minutes are shared between the lanes, then the instruments');
  await page.click('[data-ps-len="20"]');
  s = await S(page);
  ok(s.minutes === 20 && s.lanes.map(l => l.id + ' ' + l.min).join() === 'tech 9,song 11', 'Both at 20 minutes: about 45 % technique, 55 % songs (' + s.lanes.map(l => l.min).join(' + ') + ')');
  ok(s.parts.every(p => sum(p.blocks) === p.min) && sum(s.parts.map(p => ({ min: p.min }))) === 20, 'every minute is in a block');
  await page.click('[data-ps-inst="keys"]'); await page.click('[data-ps-inst="bass"]'); await page.click('[data-ps-inst="guitar"]');
  await page.click('[data-ps-len="45"]');
  s = await S(page);
  ok(s.picks.join() === 'keys,bass' && s.minutes === 45, 'keys + bass at 45 minutes');
  ok(s.parts.map(p => p.inst + ' ' + p.lane + ' ' + p.min).join() === 'keys tech 10,keys song 13,bass tech 10,bass song 12', 'one instrument after the other, each with its technique first: ' + s.parts.map(p => p.inst + ' ' + p.lane + ' ' + p.min).join(', '));
  ok(s.parts.every(p => p.blocks.every(b => b.min >= 2)), 'every block keeps at least 2 minutes');
  let heads = await page.evaluate(() => [...document.querySelectorAll('.ps-lane[data-lane="tech"] .ps-ph')].map(h => h.textContent.replace(/\s+/g, ' ').trim()).join('|'));
  ok(heads === 'Keys 10 min|Bass 10 min', 'a lane with two instruments names them: ' + heads);
  await page.click('[data-ps-len="10"]');
  s = await S(page);
  ok(s.minutes === 10 && s.parts.map(p => p.min).join() === '3,3,2,2' && s.parts.every(p => p.blocks.length === 1 && p.blocks[0].core), 'a short session keeps only the core blocks, and the 10 that was pressed (' + s.parts.map(p => p.min).join(' + ') + ')');
  await page.click('[data-ps-step="5"]');
  ok((await S(page)).minutes === 15, 'the + button adds 5 minutes');
  await page.click('[data-ps-step="-5"]'); await page.click('[data-ps-step="-5"]');
  ok((await S(page)).minutes === 10 && /2 instruments need at least 10 minutes/.test(await toast(page)), 'less than 5 minutes per instrument: the number stays and a line says why (' + await toast(page) + ')');
  await page.click('[data-ps-step="5"]');
  await page.click('[data-ps-inst="bass"]'); await page.click('[data-ps-inst="keys"]');
  s = await S(page);
  ok(s.picks.join() === 'keys' && /Keep at least one/.test(await toast(page)), 'the last instrument cannot be switched off');

  console.log('# Keys: the technique blocks in the teacher’s order, the song by a method');
  await page.click('[data-ps-len="45"]');
  s = await S(page);
  let tech = s.parts[0].blocks, song = s.parts[1].blocks;
  ok(tech.map(b => b.title).join(' > ') === 'Five-finger exercise > Scale > Chord shapes > Theory > Improvise', 'Technique: ' + tech.map(b => b.title).join(' > '));
  ok(tech.map(b => b.uid).join() === 'keys.five,keys.scale,keys.shapes,keys.read,keys.improv', 'blocks that stayed keep their ids');
  ok(/Fingers low, close to the keys/.test(tech[0].hint) && /Root, first, second inversion/.test(tech[2].hint), 'each block has its one-line hint');
  ok(song.map(b => b.title).join(' > ') === 'Slow, one hand at a time > Loop the hard 4 bars > Hands together' && song[1].uid === 'keys.piece', 'Songs: ' + song.map(b => b.title).join(' > '));
  let chips = await page.evaluate(() => [...document.querySelectorAll('.ps-method span')].map(c => c.textContent).join('|'));
  ok(chips === 'Go slow|Loop a small part|One hand, then both', 'the method line on top of the Songs lane: ' + chips);

  console.log('# guitar and bass: the blocks of the day');
  await page.evaluate(() => { App.practiceSession._weekday(5); App.practiceSession.setPicks(['guitar']); });
  s = await S(page);
  ok(s.parts[0].name === 'Guitar: chords + neck' && s.parts[0].blocks.map(b => b.uid).join() === 'guitar.tune,guitar.changes,guitar.spots,guitar.fun', 'Friday guitar: ' + s.parts[0].blocks.map(b => b.title).join(', '));
  ok(s.parts[1].blocks.map(b => b.uid).join() === 'guitar.part,guitar.riffB,guitar.whole' && s.parts[1].blocks.map(b => b.title).join(' > ') === 'The part alone, slow > Loop the hard 4 bars > Whole song', 'its song: ' + s.parts[1].blocks.map(b => b.title).join(' > '));
  await page.evaluate(() => { App.practiceSession._weekday(1); App.practiceSession.setPicks(['bass']); });
  s = await S(page);
  ok(s.parts[0].blocks.map(b => b.uid).join() === 'bass.tune,bass.notes,bass.groove' && s.parts[1].blocks.map(b => b.uid).join() === 'bass.part,bass.song,bass.whole', 'bass: ' + s.parts.map(p => p.blocks.map(b => b.title).join(', ')).join(' | '));
  chips = await page.evaluate(() => [...document.querySelectorAll('.ps-method span')].map(c => c.textContent).join('|'));
  ok(chips === 'Go slow|Loop a small part|One part, then all of it', 'no "hands" in the method line without Keys: ' + chips);

  console.log('# voice rides on an instrument');
  await page.evaluate(() => App.practiceSession.setPicks(['guitar', 'voice']));
  s = await S(page);
  ok(s.sing === 'guitar' && s.parts.map(p => p.lane + ':' + p.name).join('|') === 'tech:Guitar: scales + lead|song:Guitar|song:Sing + play: Guitar', 'guitar + voice = guitar technique, its song, then sing while you play');
  await page.click('[data-ps-sing=""]');
  s = await S(page);
  ok(s.sing === '' && s.parts.map(p => p.inst + ' ' + p.lane).join() === 'guitar tech,guitar song,voice tech,voice song' && s.minutes === 45, 'On its own = Voice has its own technique and song, the minutes stay');
  ok(s.parts[3].blocks.map(b => b.title).join(' > ') === 'One line: sing, record, listen > Whole song', 'the Voice song blocks: ' + s.parts[3].blocks.map(b => b.title).join(' > '));
  await page.click('[data-ps-sing="guitar"]');
  await page.click('[data-ps-kind="tech"]');
  let vt = await page.evaluate(() => ({ row: document.querySelectorAll('[data-ps-sing]').length, parts: App.practiceSession.state().parts.map(p => p.inst + ' ' + p.lane).join() }));
  ok(vt.row === 0 && vt.parts === 'guitar tech,voice tech', 'Technique only: Voice practices on its own and the "Sing with" row is not shown');
  await page.click('[data-ps-kind="both"]');

  console.log('# a block opens its tool, already set up, with a countdown');
  await page.click('[data-ps-inst="voice"]'); await page.click('[data-ps-len="20"]');
  await page.click('[data-ps-open="guitar.scale"]');
  await page.waitForFunction(() => App.active === 'fretboard');
  let run = await page.evaluate(() => ({ page: App.active, root: App.store.get('fb.root'), scale: App.store.get('fb.scale'), bpm: App.store.get('met.bpm'), chip: document.getElementById('ps-chip').textContent, hidden: document.getElementById('ps-chip').hidden, inst: App.practiceInstrument.get(), toast: (document.getElementById('app-toast') || {}).textContent, run: App.practiceSession.state().run }));
  ok(run.page === 'fretboard' && run.root === 9 && run.scale === 'minorPent' && run.bpm === 60, 'Scale runner opens the Neck in A minor pentatonic at 60');
  ok(!run.hidden && /^\d+:\d\d$/.test(run.chip), 'the top bar shows the countdown (' + run.chip + ')');
  ok(run.inst === 'guitar', 'the Learn category follows the instrument');
  ok(/^Scale runner: .*3 clean runs/.test(run.toast || ''), 'a one-line hint says what to do');
  ok(run.run && run.run.running && Math.abs(run.run.leftMs - run.run.total) < 3000, 'the block clock is running');

  console.log('# pause, +1 min, and back to the session from the chip');
  await page.click('#ps-chip');
  ok(await page.evaluate(() => App.active === 'practiceplan'), 'the chip opens Today');
  let now = await page.evaluate(() => ({ cur: document.querySelector('#ps-lanes .ps-cur [data-ps-open]').dataset.psOpen, label: document.querySelector('.ps-now b').textContent, start: !!document.getElementById('ps-start') }));
  ok(now.cur === 'guitar.scale' && now.label === 'Scale runner' && !now.start, 'the card shows the running block and its row is marked');
  await page.click('#ps-toggle');
  let p1 = (await S(page)).run; await page.waitForTimeout(700); let p2 = (await S(page)).run;
  ok(!p1.running && p1.leftMs === p2.leftMs, 'Pause holds the clock');
  await page.click('#ps-plus');
  ok((await S(page)).run.leftMs === p1.leftMs + 60000, '+1 min adds a minute');
  await page.click('#ps-toggle');

  console.log('# time up -> check-in -> next block');
  await page.evaluate(() => App.practiceSession._skip(60 * 60000));
  await page.waitForSelector('#ps-check:not([hidden])');
  let chk = await page.evaluate(() => ({ title: document.getElementById('ps-check-h').textContent, go: document.getElementById('ps-go').disabled, chip: document.getElementById('ps-chip').textContent, modal: document.getElementById('ps-check').getAttribute('aria-modal') }));
  ok(chk.title === 'Scale runner' && chk.go && chk.modal === 'true', 'the check-in asks about the block; Next waits for both answers');
  ok(/Time/.test(chk.chip), 'the chip says the time is up');
  await page.click('[data-ps-focus="2"]'); await page.click('[data-ps-fit="hard"]');
  ok(/drop 10 BPM/.test(await page.textContent('#ps-check .ps-tip')), 'too hard gives the slow-down advice');
  await page.fill('#ps-note', '60 BPM shaky');
  let nextLabel = await page.textContent('#ps-go');
  await page.click('#ps-go');
  await page.waitForFunction(() => document.getElementById('ps-check').hidden);
  s = await S(page);
  let st = s.log.blocks['guitar.scale'];
  ok(st && st.done && st.focus === 2 && st.fit === 'hard' && st.note === '60 BPM shaky', 'the check-in is saved with the block');
  ok(/^Next: Loop the hard 4 bars/.test(nextLabel) && s.run && s.run.uid === 'guitar.riffA' && s.run.running, 'Next starts the following block right away: the song lane after the technique');
  ok(await page.evaluate(() => App.active === 'shed'), 'and opens its tool (no song picked: the Woodshed)');

  console.log('# I’m done, finish, streak, this week');
  for (let i = 0; i < 6; i++) {
    const cur = (await S(page)).run; if (!cur) break;
    await page.evaluate(() => App.practiceSession.finish(false));
    await checkIn(page);
  }
  s = await S(page);
  ok(!s.run && s.parts.every(p => p.blocks.every(b => s.log.blocks[b.uid] && s.log.blocks[b.uid].done)), 'every block ends checked in');
  ok(s.streak === 1 && s.week.days === 1, 'the day counts toward the streak');
  let end = await page.evaluate(() => ({ page: App.active, card: document.getElementById('ps-card').textContent, chip: document.getElementById('ps-chip').hidden, count: document.getElementById('pp-count').textContent, done: document.querySelectorAll('#ps-lanes li.ps-done').length, rows: document.querySelectorAll('#ps-lanes li').length }));
  ok(end.page === 'practiceplan' && /Session done/.test(end.card) && end.chip, 'the card says the session is done and the chip is gone');
  ok(/^\d of \d done · 1-day streak/.test(end.count) && /This week: 1 day, \d+ min/.test(end.count) && end.done === end.rows, 'the head says so: ' + end.count);
  // two more days before today (made up): the streak and the week line count them
  let wk = await page.evaluate(() => {
    const st0 = App.practiceSession.state(), p = st0.day.split('-'), all = App.store.get('ps.log', {});
    [1, 2].forEach(n => { const d = new Date(+p[0], p[1] - 1, +p[2] - n), k = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); all[k] = { picks: ['keys'], len: 10, sing: 'auto', blocks: { 'keys.scale': { done: true, secs: 600 } }, win: '' }; });
    App.store.set('ps.log', all); App.practiceSession.repaint();
    const s2 = App.practiceSession.state();
    return { streak: s2.streak, days: s2.week.days, more: s2.week.min - st0.week.min, count: document.getElementById('pp-count').textContent };
  });
  ok(wk.streak === 3 && wk.days === 3 && wk.more === 20 && /3-day streak/.test(wk.count) && /This week: 3 days, \d+ min/.test(wk.count), 'three days in a row: ' + wk.count);

  console.log('# Keys blocks open their tools, with nothing else installed');
  await page.evaluate(() => { App.practiceSession.setPicks(['keys']); App.practiceSession.setLength(45); });
  let has = await page.evaluate(() => ({ list: !!App.songList, ex: !!App.exercises, five: !!(App.keysLessons.LESSONS || []).filter(l => l.id === 'five-r')[0], notes: !!window.SLTeacherNotes }));
  await page.click('[data-ps-open="keys.five"]');
  let five = await page.evaluate(() => ({ page: App.active, inst: App.practiceInstrument.get() }));
  ok(five.page === 'piano' && five.inst === 'piano' && /^Five-finger exercise: Fingers low/.test(await toast(page)), 'Five-finger exercise opens Piano' + (has.five ? ' (with its lesson)' : ' (the lesson is not in this build: the page as it is)'));
  await page.evaluate(() => App.switchTo('practiceplan'));
  await page.click('[data-ps-open="keys.shapes"]');
  ok(await page.evaluate(() => App.active === 'quiz') && /^Chord shapes: Root, first, second inversion/.test(await toast(page)), 'Chord shapes opens Exercises');
  await page.evaluate(() => App.switchTo('practiceplan'));
  await page.click('[data-ps-open="keys.piece"]');
  ok(await page.evaluate(() => App.active === 'chart') && /^Loop the hard 4 bars: Left hand, right hand/.test(await toast(page)), 'no song picked: the Keys song block opens Charts');
  await page.evaluate(() => { App.practiceSession.cancel(); App.switchTo('practiceplan'); });
  if (!has.list) {
    let np = await page.evaluate(() => ({ opts: [...document.querySelectorAll('#ps-song option')].map(o => o.textContent).join('|'), hint: document.querySelector('.ps-lane[data-lane="song"] .ps-muted').textContent }));
    ok(np.opts === 'No song picked' && /No songs saved yet/.test(np.hint), 'without a song list the picker says so: ' + np.hint);
  }

  console.log('# with a song list, the Exercises door and the five-finger lesson (stand-ins)');
  await page.evaluate(() => {
    window.__calls = [];
    const SONGS = [{ id: 's-harbor', name: 'Harbor Lights', src: 'chart', has: { chart: true } }, { id: 's-tin', name: 'Tin Roof Blues', src: 'lib', has: { lib: true } }];
    App.songList = { all: () => SONGS, open: id => { __calls.push('song ' + id); App.switchTo('songs'); return 'songs'; }, match: name => (SONGS.filter(s => s.name.toLowerCase() === String(name).toLowerCase())[0] || null), notesFor: id => (id === 's-tin' ? [{ text: 'Shuffle feel, lay back', chords: null }] : []) };
    App.exercises = { open: (unit, mode) => { __calls.push('unit ' + unit + ' ' + mode); return true; } };
    const kl = App.keysLessons.open; App.keysLessons.open = function (id, inst) { __calls.push('lesson ' + id + ' ' + inst); return kl.apply(this, arguments); };
    App.practiceSession.repaint();
  });
  let pk = await page.evaluate(() => [...document.querySelectorAll('#ps-song option')].map(o => o.value + '=' + o.textContent).join('|'));
  ok(pk === '=No song picked|s-harbor=Harbor Lights|s-tin=Tin Roof Blues', 'the picker lists the songs: ' + pk);
  await page.selectOption('#ps-song', 's-tin');
  let sp = await page.evaluate(() => ({ stored: App.store.get('ps.song'), state: App.practiceSession.state().song, notes: [...document.querySelectorAll('.ps-snotes li')].map(l => l.textContent).join('|'), sel: document.getElementById('ps-song').value, hint: !!document.querySelector('.ps-lane[data-lane="song"] .ps-muted') }));
  ok(sp.stored === 's-tin' && sp.state === 's-tin' && sp.sel === 's-tin' && !sp.hint, 'the pick is kept');
  ok(sp.notes === 'Shuffle feel, lay back', 'the notes of that song show under the picker: ' + sp.notes);
  await page.click('[data-ps-open="keys.piece"]');
  let so = await page.evaluate(() => ({ calls: __calls.join(), page: App.active }));
  ok(so.calls === 'song s-tin' && so.page === 'songs' && /^Loop the hard 4 bars · Tin Roof Blues: /.test(await toast(page)), 'a song block opens the picked song where the song list says (' + so.page + '), and the hint names it');
  await page.evaluate(() => { __calls.length = 0; App.switchTo('practiceplan'); });
  await page.click('[data-ps-open="keys.five"]');
  await page.evaluate(() => App.switchTo('practiceplan'));
  await page.click('[data-ps-open="keys.shapes"]');
  let doors = await page.evaluate(() => ({ calls: __calls.join(), page: App.active }));
  ok(doors.calls === 'lesson five-r piano,unit shapes piano' && doors.page === 'quiz', 'Five-finger asks for the lesson five-r, Chord shapes for the Exercises unit: ' + doors.calls);
  await page.evaluate(() => { App.practiceSession.cancel(); App.switchTo('practiceplan'); });

  console.log('# the teacher’s notes beside the blocks (a stand-in parser, made-up notes)');
  await page.evaluate(() => {
    window.SLTeacherNotes = { parse: () => ({
      technique: [{ skill: 'five', text: 'Keep the wrist level', red: false }, { skill: 'five', text: 'Move up to D position', red: true }, { skill: 'chords', text: 'G and D in all three shapes', red: false }, { skill: 'other', text: 'Bring the blue book', red: false }],
      method: ['Slow first', 'Four bars at a time'],
      songs: [{ name: 'Tin Roof Blues', red: false, notes: [{ text: 'Verse: hold each chord two bars', chords: ['G', 'C7', 'D7'] }, { text: 'Intro: Am, F, C, G', chords: ['Am', 'F', 'C', 'G'] }, { text: 'Organ: Am/C (C E A)', chords: ['Am/C'] }] }, { name: 'Paper Boats', red: true, notes: [{ text: 'Start the chorus softly', chords: null }, { text: 'Bridge chords', chords: ['Am', 'F'] }] }],
      rest: ['See you next week'] }) };
    App.practicePlan.setNotes('made-up lesson notes for the test', '');
  });
  let tn = await page.evaluate(() => {
    const row = uid => document.querySelector('[data-ps-open="' + uid + '"]');
    return { five: [...row('keys.five').querySelectorAll('.ps-teach')].map(t => t.textContent).join('|'), shapes: [...row('keys.shapes').querySelectorAll('.ps-teach')].map(t => t.textContent).join('|'), scale: row('keys.scale').querySelectorAll('.ps-teach').length,
      chips: [...document.querySelectorAll('.ps-method span')].map(c => c.textContent).join('|'), opts: [...document.querySelectorAll('#ps-song option')].map(o => o.value + '=' + o.textContent).join('|'),
      notes: [...document.querySelectorAll('.ps-snotes li')].map(l => l.firstChild.textContent.trim() + '[' + [...l.querySelectorAll('.ps-chord')].map(c => c.textContent).join(' ') + ']').join('|') };
  });
  ok(tn.five === 'This week Move up to D position|Teacher Keep the wrist level', 'a technique note shows under the block of its skill, this week’s first: ' + tn.five);
  ok(tn.shapes === 'Teacher G and D in all three shapes' && tn.scale === 0, 'each note under its own block only');
  ok(tn.chips === 'Slow first|Four bars at a time', 'the method line is the teacher’s own: ' + tn.chips);
  ok(tn.opts === '=No song picked|s-harbor=Harbor Lights|s-tin=Tin Roof Blues|note:paperboats=Paper Boats · this week', 'a song the notes name is in the picker, once: ' + tn.opts);
  ok(tn.notes === 'Verse: hold each chord two bars[G C7 D7]|Intro:[Am F C G]|Organ: Am/C (C E A)[]', 'the picked song shows the teacher’s notes, chords as chips and never twice: ' + tn.notes);
  // the app's song list names the notes' songs itself (src 'notes': a name, no tool yet)
  let ln = await page.evaluate(() => {
    const keep = App.songList, NOTE = { id: 's:paper boats', name: 'Paper Boats', src: 'notes', has: { chart: null, saved: null, lib: null }, red: true };
    App.songList = Object.assign({}, keep, { all: () => keep.all().concat([NOTE]), match: name => (/^paper boats$/i.test(name) ? NOTE : keep.match(name)) });
    App.practiceSession.repaint();
    const o = { opts: [...document.querySelectorAll('#ps-song option')].map(x => x.value + '=' + x.textContent).join('|') };
    App.practiceSession.setSong('s:paper boats'); __calls.length = 0;
    o.notes = [...document.querySelectorAll('.ps-snotes li')].map(l => l.firstChild.textContent).join('|');
    document.querySelector('[data-ps-open="keys.piece"]').click();
    o.calls = __calls.join(); o.page = App.active;
    App.practiceSession.cancel(); App.songList = keep; App.practiceSession.setSong('s-tin'); App.switchTo('practiceplan');
    return o;
  });
  ok(ln.opts === '=No song picked|s-harbor=Harbor Lights|s-tin=Tin Roof Blues|s:paper boats=Paper Boats · this week', 'a notes song the song list already names is in the picker once, under the list’s id: ' + ln.opts);
  ok(ln.notes === 'Start the chorus softly|Bridge chords' && ln.calls === '' && ln.page === 'chart', 'it shows the teacher’s notes, and with no tool of its own yet its block opens the block’s own tool: ' + JSON.stringify(ln));
  await page.selectOption('#ps-song', 'note:paperboats');
  await page.evaluate(() => { __calls.length = 0; });
  await page.click('[data-ps-open="keys.piece"]');
  let nb = await page.evaluate(() => ({ calls: __calls.join(), page: App.active }));
  ok(nb.calls === '' && nb.page === 'chart' && /· Paper Boats: /.test(await toast(page)), 'a song that is only in the notes opens the block’s own tool (Charts)');

  console.log('# a reload never restarts the clock or sound');
  await page.reload();
  await page.waitForFunction(() => window.App && App.practiceSession && App.active);
  let re = await page.evaluate(() => ({ run: App.practiceSession.state().run, chip: document.getElementById('ps-chip').className, hidden: document.getElementById('ps-chip').hidden, check: !!document.getElementById('ps-check'), kind: App.practiceSession.state().kind, song: App.store.get('ps.song') }));
  ok(re.run && re.run.uid === 'keys.piece' && !re.run.running && !re.hidden && /ps-paused/.test(re.chip) && !re.check, 'the block comes back paused, with its chip, and no dialog');
  ok(re.kind === 'both' && re.song === 'note:paperboats', 'What? and the song are remembered');
  await page.evaluate(() => App.switchTo('practiceplan'));
  let gone = await page.evaluate(() => ({ sel: document.getElementById('ps-song').selectedOptions[0].textContent, opts: document.querySelectorAll('#ps-song option').length, teach: [...document.querySelectorAll('.ps-teach')].length,
    notes: [...document.querySelectorAll('.ps-snotes li')].map(l => l.firstChild.textContent).join('|') }));
  ok(/^Paper Boats/.test(gone.sel) && gone.teach === 3 && gone.notes === 'Start the chorus softly|Bridge chords', 'the saved notes still feed the page after a reload (the parser is not needed again): ' + JSON.stringify(gone));

  console.log('# phone width');
  await ctx.close();
  ({ ctx, page, errs } = await open(browser, { width: 390, height: 800 }));
  await page.evaluate(() => { App.switchTo('practiceplan'); App.practiceSession.setPicks(['guitar', 'keys', 'voice']); });
  let ph = await page.evaluate(() => {
    const r = s => document.querySelector(s).getBoundingClientRect(), vis = b => b.offsetParent && b.getBoundingClientRect().width > 0;
    return { over: document.documentElement.scrollWidth > window.innerWidth + 1, card: r('#ps-card').width,
      tap: Math.min(...[...document.querySelectorAll('#ps-card button, #ps-lanes button, #ps-song')].filter(vis).map(b => b.getBoundingClientRect().height)),
      stacked: r('.ps-lane[data-lane="song"]').top >= r('.ps-lane[data-lane="tech"]').bottom, lens: new Set([...document.querySelectorAll('[data-ps-len]')].map(b => Math.round(b.getBoundingClientRect().top))).size };
  });
  ok(!ph.over && ph.card <= 390, 'the page fits a phone with no sideways scroll');
  ok(ph.stacked, 'the lanes are stacked on a phone');
  ok(ph.tap >= 44, 'every control is finger-sized (' + Math.round(ph.tap) + 'px)');
  ok(ph.lens === 1, 'the six lengths stay on one row');
  await page.click('#ps-start');
  let tb = await page.evaluate(() => { var c = document.getElementById('ps-chip').getBoundingClientRect(); return { right: c.right, w: window.innerWidth, over: document.documentElement.scrollWidth > window.innerWidth + 1, vis: c.width > 0 }; });
  ok(tb.vis && tb.right <= tb.w + 1 && !tb.over, 'the countdown chip fits the phone top bar');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await browser.close();
  console.log(fails ? fails + ' FAILED' : 'all passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('Error', e); process.exit(1); });
