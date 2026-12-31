// RANDOM PRACTICE PROMPTS on Practice > Today (js/practiceplan.js, #pp-prompts:
// the "Random ideas" fold since 3.0; this suite opens it once, the way a person
// leaves it open). The card came over from the Trainer page in 2.5.1 with the same four
// buttons: Random key, Random mode, Random chord, Random challenge. A prompt
// is an idea, not a block: nothing is timed, counted or stored. When a prompt
// carries a key (and a scale, and a tempo), "Go" hands it to the fretboard
// runner. The five prompts before the current one stay listed until the app
// closes. The dice are loaded here: Math.random is fed from a queue, so every
// button and each of the six challenges is checked by name.
const { chromium } = require('playwright');
const env = require('./env');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const J = JSON.stringify;

async function open(browser, viewport) {
  const ctx = await browser.newContext({ viewport: viewport || { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await ctx.addInitScript(() => {
    window.__wait = ms => new Promise(r => setTimeout(r, ms));
    window.__q = id => document.getElementById(id);
    window.__txt = id => { const e = document.getElementById(id); return e ? e.textContent.trim() : null; };
    window.__get = k => { const v = localStorage.getItem('guitarlab.' + k); try { return v == null ? null : JSON.parse(v); } catch (e) { return 'unreadable'; } };
    const shown = e => !!e && !e.hidden && e.getBoundingClientRect().height > 0;
    // the card as the player sees it
    window.__pr = () => ({ cur: __txt('pp-pr-cur'), empty: __q('pp-pr-cur').classList.contains('pp-empty'), go: shown(__q('pp-pr-go')),
      prev: shown(__q('pp-pr-prevhead')), hist: Array.from(document.querySelectorAll('#pp-pr-hist li')).map(li => li.textContent.trim()) });
    // loaded dice: at(i, n) is the roll that picks item i of n
    window.__dice = []; window.__at = (i, n) => (i + 0.5) / n;
    const real = Math.random; Math.random = () => (__dice.length ? __dice.shift() : real());
    // press a prompt button with these rolls; left = rolls it did not use
    window.__roll = (id, rolls) => { __dice = rolls.slice(); __q(id).click(); const left = __dice.length; __dice = []; return Object.assign(__pr(), { left: left }); };
    window.__goes = [];
    window.addEventListener('DOMContentLoaded', () => App.on('fb:practice', d => __goes.push(JSON.parse(JSON.stringify(d)))));
    // Go as the player presses it, then what the fretboard made of it
    window.__go = async () => { __goes.length = 0; __q('pp-pr-go').click(); await __wait(150);
      const out = { sent: __goes.slice(), page: App.active, root: __get('fb.root'), scale: __get('fb.scale'), bpm: __get('met.bpm'),
        running: /Pause/.test(__txt('fb-pr-play') || '') && App.wake.held().indexOf('fb-run') >= 0 };
      if (out.running) __q('fb-pr-play').click(); // stop the runner again
      await __wait(50); out.stopped = /Play/.test(__txt('fb-pr-play') || '') && App.wake.held().indexOf('fb-run') < 0;
      App.switchTo('practiceplan'); await __wait(150); return out; };
    if (sessionStorage.getItem('seeded')) return; // once: a reload keeps what the app saved
    sessionStorage.setItem('seeded', '1');
    ['help.seen', 'help.done', 'qz.landed'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
    localStorage.setItem('guitarlab.pp.open', JSON.stringify({ ideas: true })); // the fold was left open
  });
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(env.URL);
  await page.waitForFunction(() => window.App && App.practicePlan && App.active);
  await page.waitForTimeout(250);
  return { ctx, page, errs };
}

(async () => {
  const browser = await chromium.launch({ executablePath: env.CHROMIUM, args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] });

  console.log('# the fold on Practice > Today, first visit');
  let { ctx, page, errs } = await open(browser);
  const first = await page.evaluate(async () => {
    App.switchTo('practiceplan'); await __wait(250);
    const cards = Array.from(document.querySelectorAll('.pp-wrap > .card')).map(c => c.id || c.className.replace(/\s*card\s*/, '').trim());
    return { cards: cards, h: __q('pp-prompts').querySelector('h2').textContent.trim(),
      btns: Array.from(document.querySelectorAll('#pp-prompts .row .btn')).map(b => b.id + '=' + b.textContent.trim()),
      pr: __pr(), goLabel: __txt('pp-pr-go'), goTitle: __q('pp-pr-go').title, role: __q('pp-pr-cur').getAttribute('role'),
      old: ['tr-pr-key', 'tr-pr-mode', 'tr-pr-chord', 'tr-pr-chal', 'tr-pr-go', 'panel-trainer'].filter(id => __q(id)),
      pills: Array.from(document.querySelectorAll('#subnav .subtab')).map(b => b.textContent.trim()).join('|') };
  });
  ok(first.cards.join() === 'ps-card,pp-notesd,pp-prompts', 'the prompts are the last fold of Today, under the session and the teacher’s notes: ' + J(first.cards));
  ok(first.h === 'Random ideas' && first.btns.join() === 'pp-pr-key=Random key,pp-pr-mode=Random mode,pp-pr-chord=Random chord,pp-pr-chal=Random challenge',
    'the card has its name and the four buttons it had on the Trainer: ' + J([first.h, first.btns]));
  ok(first.pr.cur === 'Press a button for a prompt…' && first.pr.empty && !first.pr.go && !first.pr.prev && first.pr.hist.length === 0,
    'before a press: the hint line, no Go button, no Previous list: ' + J(first.pr));
  ok(/^Go\s+Fretboard$/.test(first.goLabel) && /fretboard/i.test(first.goTitle) && first.role === 'status', 'Go names the Fretboard and the prompt line is announced: ' + J([first.goLabel, first.goTitle, first.role]));
  ok(first.old.length === 0 && first.pills === 'Today|Exercises|Woodshed|Circle', 'no Trainer page or Trainer control is back, and the Practice section has no new button: ' + J([first.old, first.pills]));

  console.log('# Random mode');
  const mode = await page.evaluate(async () => ({ pr: __roll('pp-pr-mode', [__at(9, 12), __at(12, 13)]), go: await __go(), back: __pr() }));
  ok(mode.pr.cur === 'A Phrygian Dominant' && !mode.pr.empty && mode.pr.go && !mode.pr.prev && mode.pr.left === 0, 'two rolls name a key and a scale and offer Go: ' + J(mode.pr));
  ok(J(mode.go.sent) === '[{"root":9,"scale":"phrygDom"}]' && mode.go.page === 'fretboard' && mode.go.root === 9 && mode.go.scale === 'phrygDom' && mode.go.running && mode.go.stopped,
    'Go opens the Fretboard in A Phrygian Dominant and starts the runner: ' + J(mode.go));
  ok(mode.back.cur === 'A Phrygian Dominant' && mode.back.go, 'back on Plan the prompt is still there: ' + J(mode.back));

  console.log('# Random key');
  const key = await page.evaluate(async () => ({ pr: __roll('pp-pr-key', [__at(10, 12)]), go: await __go() }));
  ok(key.pr.cur === 'Key of Bb' && key.pr.go && key.pr.left === 0, 'one roll names a key: ' + J(key.pr));
  ok(key.pr.prev && key.pr.hist.join('|') === 'A Phrygian Dominant', 'the prompt before it moves under Previous: ' + J(key.pr.hist));
  ok(J(key.go.sent) === '[{"root":10}]' && key.go.page === 'fretboard' && key.go.root === 10 && key.go.scale === 'phrygDom' && key.go.running,
    'Go opens the Fretboard in Bb, keeps the scale and starts the runner: ' + J(key.go));

  console.log('# Random chord');
  const chord = await page.evaluate(() => __roll('pp-pr-chord', [__at(3, 12), __at(1, 11)]));
  ok(chord.cur === 'Ebm' && !chord.go && chord.left === 0, 'two rolls name a chord; a chord has no Go: ' + J(chord));
  ok(chord.hist.join('|') === 'Key of Bb|A Phrygian Dominant', 'Previous lists the newest first: ' + J(chord.hist));

  console.log('# Random challenge: each of the six');
  const chal = await page.evaluate(async () => {
    const o = {};
    o.prog = __roll('pp-pr-chal', [__at(0, 6), __at(5, 9), __at(4, 12)]);
    o.improv = __roll('pp-pr-chal', [__at(1, 6), __at(8, 12), __at(1, 13), __at(30, 61)]);
    o.improvGo = await __go();
    o.strings = __roll('pp-pr-chal', [__at(2, 6), __at(4, 6), __at(4, 6), __at(1, 6), __at(5, 12)]); // the second string comes up the same once
    o.arp = __roll('pp-pr-chal', [__at(3, 6), __at(8, 12), __at(9, 11)]);
    o.dia = __roll('pp-pr-chal', [__at(4, 6), __at(7, 12)]);
    o.sw = __roll('pp-pr-chal', [__at(5, 6), __at(9, 15), __at(9, 15), __at(10, 15), __at(3, 61)]); // the second chord comes up the same once
    return o;
  });
  ok(chal.prog.cur === 'Play "12-Bar Blues (all dominant 7)" in E' && !chal.prog.go && chal.prog.left === 0, 'a progression in a key, no Go: ' + J(chal.prog.cur));
  ok(chal.improv.cur === 'Improvise over Ab Dorian at 90 BPM' && chal.improv.go && chal.improv.left === 0, 'an improvisation with key, scale and tempo offers Go: ' + J(chal.improv.cur));
  ok(J(chal.improvGo.sent) === '[{"root":8,"scale":"dorian","bpm":90}]' && chal.improvGo.root === 8 && chal.improvGo.scale === 'dorian' && chal.improvGo.bpm === 90 && chal.improvGo.running,
    'its Go sets Ab Dorian and 90 BPM on the Fretboard and starts the runner: ' + J(chal.improvGo));
  ok(chal.strings.cur === 'Find every F on strings 5 and 2' && !chal.strings.go && chal.strings.left === 0, 'a note on two different strings (the same string twice is rolled again): ' + J(chal.strings.cur));
  ok(chal.arp.cur === 'Play the Ab°7 arpeggio in three positions' && !chal.arp.go && chal.arp.left === 0, 'an arpeggio: ' + J(chal.arp.cur));
  ok(chal.dia.cur === 'Play the diatonic chords of G major: G – Am – Bm – C – D – Em – F#°' && !chal.dia.go && chal.dia.left === 0, 'the chords of a major key, by name: ' + J(chal.dia.cur));
  ok(chal.sw.cur === 'Switch between B7 and A7 every bar at 63 BPM' && !chal.sw.go && chal.sw.left === 0, 'two different open chords and a tempo (the same chord twice is rolled again): ' + J(chal.sw.cur));
  ok(chal.sw.hist.join('|') === [chal.dia.cur, chal.arp.cur, chal.strings.cur, chal.improv.cur, chal.prog.cur].join('|'),
    'Previous keeps the five before the current one, newest first; older ones drop off: ' + J(chal.sw.hist));

  console.log('# real dice: every prompt reads right');
  const fuzz = await page.evaluate(() => {
    const KEY = '(?:C|Db|D|Eb|E|F|Gb|G|Ab|A|Bb|B)', scales = Theory.SCALE_ORDER.map(id => Theory.SCALES[id].name), open = Theory.OPEN_CHORDS;
    const chords = []; for (let pc = 0; pc < 12; pc++) Theory.QUALITY_ORDER.forEach(q => chords.push(Theory.chordName(pc, q, Theory.FLAT_KEYS.has(pc))));
    const isKey = s => new RegExp('^' + KEY + '$').test(s), PC = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    // a key with its scale is named the way that key is written (3.0.1): F# minor, Gb major
    const nameOf = (pc, id) => Theory.pcName(pc, Theory.keyNames(pc, id)), isScale = s => scales.some((n, i) => PC.some(pc => s === nameOf(pc, Theory.SCALE_ORDER[i]) + ' ' + n));
    const bpm = n => +n >= 60 && +n <= 120, bad = [], kinds = {};
    const tests = [
      ['prog', s => { const m = s.match(/^Play "(.+)" in (.+)$/); return !!m && Theory.PROGRESSIONS.some(p => p.name === m[1] && PC.some(pc => m[2] === nameOf(pc, p.scale))); }, false],
      ['improv', s => { const m = s.match(/^Improvise over (.+) at (\d+) BPM$/); return !!m && isScale(m[1]) && bpm(m[2]); }, true],
      ['strings', s => { const m = s.match(/^Find every (.+) on strings ([1-6]) and ([1-6])$/); return !!m && isKey(m[1]) && m[2] !== m[3]; }, false],
      ['arp', s => { const m = s.match(/^Play the (.+) arpeggio in three positions$/); return !!m && chords.indexOf(m[1]) >= 0; }, false],
      ['dia', s => { const m = s.match(/^Play the diatonic chords of (.+) major: (.+)$/); return !!m && isKey(m[1]) && m[2].split(' – ').length === 7; }, false],
      ['sw', s => { const m = s.match(/^Switch between (\S+) and (\S+) every bar at (\d+) BPM$/); return !!m && open.indexOf(m[1]) >= 0 && open.indexOf(m[2]) >= 0 && m[1] !== m[2] && bpm(m[3]); }, false]];
    for (let i = 0; i < 400; i++) {
      __q('pp-pr-chal').click(); const p = __pr(), hit = tests.filter(t => t[1](p.cur));
      if (hit.length !== 1 || p.go !== hit[0][2] || p.hist.length > 5) bad.push(p.cur + (p.go ? ' [Go]' : '')); else kinds[hit[0][0]] = (kinds[hit[0][0]] || 0) + 1;
    }
    const other = { key: 0, mode: 0, chord: 0 };
    for (let i = 0; i < 60; i++) {
      __q('pp-pr-key').click(); let p = __pr(); if (/^Key of /.test(p.cur) && isKey(p.cur.slice(7)) && p.go) other.key++; else bad.push(p.cur);
      __q('pp-pr-mode').click(); p = __pr(); if (isScale(p.cur) && p.go) other.mode++; else bad.push(p.cur);
      __q('pp-pr-chord').click(); p = __pr(); if (chords.indexOf(p.cur) >= 0 && !p.go) other.chord++; else bad.push(p.cur);
    }
    return { bad: bad, kinds: kinds, other: other, open: open.length, hist: __pr().hist.length };
  });
  ok(fuzz.bad.length === 0 && Object.keys(fuzz.kinds).length === 6, '400 random challenges: all six kinds come up, each reads right, Go only on an improvisation: ' + J([fuzz.kinds, fuzz.bad.slice(0, 5)]));
  ok(fuzz.other.key === 60 && fuzz.other.mode === 60 && fuzz.other.chord === 60 && fuzz.hist === 5 && fuzz.open === 15,
    '60 keys, modes and chords each read right; Previous never grows past five: ' + J([fuzz.other, fuzz.hist]));

  console.log('# a prompt is never saved');
  const saved = await page.evaluate(async () => {
    // (js/diag.js notes every 20 s that this window is alive: that is not the prompts' doing)
    const snap = () => J(Object.keys(localStorage).filter(k => k.indexOf('guitarlab.diag.') !== 0).sort().map(k => [k, localStorage.getItem(k)]));
    function J(x) { return JSON.stringify(x); }
    App.switchTo('practiceplan'); await __wait(200);
    const a = snap();
    ['pp-pr-key', 'pp-pr-mode', 'pp-pr-chord', 'pp-pr-chal', 'pp-pr-chal', 'pp-pr-chal', 'pp-pr-key'].forEach(id => __q(id).click());
    await __wait(200);
    return { same: a === snap(), keys: Object.keys(localStorage).filter(k => /prompt|pp\.pr/i.test(k)), cur: __pr().cur };
  });
  ok(saved.same && saved.keys.length === 0 && saved.cur !== 'Press a button for a prompt…', 'seven presses change nothing in the saved data: ' + J([saved.same, saved.keys]));
  await page.reload();
  await page.waitForFunction(() => window.App && App.practicePlan && App.active);
  const reloaded = await page.evaluate(async () => { App.switchTo('practiceplan'); await __wait(250); return __pr(); });
  ok(reloaded.cur === 'Press a button for a prompt…' && reloaded.empty && !reloaded.go && !reloaded.prev && reloaded.hist.length === 0, 'after a reload the card starts empty again: ' + J(reloaded));

  console.log('# the rest of the Today page works beside it');
  const plan = await page.evaluate(async () => {
    __roll('pp-pr-chal', [__at(4, 6), __at(6, 12)]);
    const tour = !!document.querySelector('#pp-prompts') && !!document.querySelector('#ps-card') && !!document.querySelector('#ps-lanes');
    const start = document.querySelector('#ps-lanes [data-ps-open]'), title = start.querySelector('.ps-t b').textContent.trim();
    start.click(); await __wait(200);
    const page1 = App.active; App.practiceSession.cancel(); App.switchTo('practiceplan'); await __wait(200);
    __q('ps-start').click(); await __wait(200);
    const run = App.practiceSession.state().run, page2 = App.active; App.practiceSession.cancel(); App.switchTo('practiceplan'); await __wait(200);
    return { tour: tour, title: title, page1: page1, page2: page2, ran: !!run, pr: __pr() };
  });
  ok(plan.page1 !== 'practiceplan' && plan.ran && plan.page2 !== 'practiceplan', 'a block and the Start button still start the session from their own buttons: ' + J([plan.title, plan.page1, plan.page2, plan.ran]));
  ok(/^Play the diatonic chords of Gb major: /.test(plan.pr.cur) && plan.tour, 'and the prompt is untouched by them: ' + J(plan.pr.cur));
  ok(errs.length === 0, 'no page error' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await ctx.close();

  console.log('# on a phone');
  ({ ctx, page, errs } = await open(browser, { width: 360, height: 740 }));
  const phone = await page.evaluate(async () => {
    App.switchTo('practiceplan'); await __wait(250);
    __roll('pp-pr-chal', [__at(1, 6), __at(6, 12), __at(10, 13), __at(60, 61)]); // a prompt with Go
    __roll('pp-pr-chal', [__at(4, 6), __at(6, 12)]); // the longest kind of prompt
    __roll('pp-pr-chal', [__at(1, 6), __at(6, 12), __at(10, 13), __at(60, 61)]);
    const card = __q('pp-prompts').getBoundingClientRect(), inCard = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.left >= card.left - 0.5 && r.right <= card.right + 0.5; };
    const btns = Array.from(document.querySelectorAll('#pp-prompts .btn'));
    // a control must be the thing under its own centre once it is scrolled into the clear
    const tappable = btns.map(b => { b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!top && (top === b || b.contains(top)); });
    return { over: document.documentElement.scrollWidth > window.innerWidth + 1, card: [Math.round(card.left), Math.round(card.right)], fit: btns.every(inCard) && inCard(__q('pp-pr-cur')) && Array.from(document.querySelectorAll('#pp-pr-hist li')).every(inCard),
      wide: __q('pp-prompts').scrollWidth > __q('pp-prompts').clientWidth + 1, tall: Math.min.apply(null, btns.map(b => Math.round(b.getBoundingClientRect().height))), tappable: tappable, pr: __pr() };
  });
  ok(!phone.over && !phone.wide && phone.fit && phone.card[0] >= 0 && phone.card[1] <= 360, 'at 360 px the card and everything in it stay inside the screen: ' + J([phone.card, phone.over, phone.wide, phone.fit]));
  ok(phone.tappable.length === 5 && phone.tappable.every(Boolean) && phone.tall >= 30, 'all four buttons and Go can be tapped: ' + J([phone.tappable, phone.tall]));
  ok(phone.pr.go && phone.pr.hist.length === 2 && /^Play the diatonic chords of Gb major: /.test(phone.pr.hist[0]), 'the long prompt wraps in the Previous list: ' + J(phone.pr.hist));
  ok(errs.length === 0, 'no page error on the phone' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await ctx.close();

  await browser.close();
  console.log(fails ? '\nFAILED: ' + fails : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
