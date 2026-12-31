// Keys > scale lessons: THE FIVE-FINGER EXERCISE ('five-r' / 'five-l', pattern
// 'f5'). The hand rests on five keys, plays 1-2-3-4-5-4-3-2-1, then the whole
// hand moves up one step. Checked here: the two lessons come first in Start
// here and open like any other; what 1x / 2x / 4x / endless play (notes,
// fingers, the rest to the bar line, the long note back home); a clean run is
// judged, scored and saved by the same engine as a scale lesson; the keyboard
// draws the five keys under the hand with fingers 1-5 and moves with it; the
// lights go through App.midi.guide; Listen first; scale lessons are as before.
const { chromium } = require('playwright');
const env = require('./env');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const J = JSON.stringify;

(async () => {
  const browser = await chromium.launch({ executablePath: env.CHROMIUM, args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } });
  await ctx.addInitScript(() => {
    if (sessionStorage.getItem('__seeded')) return;
    sessionStorage.setItem('__seeded', '1');
    ['help.seen', 'help.done', 'qz.landed'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
  });
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(env.URL);
  await page.waitForFunction(() => window.App && App.keys && App.keysLessons && App.active === 'quiz');

  // helpers that live in the page
  await page.evaluate(() => {
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const WHITE = [0, 2, 4, 5, 7, 9, 11];
    window.T = {
      wait,
      // the finger numbers on the keyboard, left to right, each with the white key it sits on
      hand() {
        const keys = [...document.querySelectorAll('#pn-svg .pn-key')].filter(k => WHITE.includes(+k.getAttribute('data-midi') % 12))
          .map(k => ({ m: +k.getAttribute('data-midi'), r: k.getBoundingClientRect() }));
        return [...document.querySelectorAll('#pn-svg .pn-fing, #pn-svg .pn-fingb')].map(t => {
          const r = t.getBoundingClientRect(), x = r.left + r.width / 2, k = keys.find(q => x >= q.r.left && x < q.r.right);
          return { f: t.textContent, x, m: k ? k.m : null };
        }).sort((a, b) => a.x - b.x).map(o => Theory.midiName(o.m) + '=' + o.f).join(' ');
      },
      names(list) { return list.map(t => Theory.midiName(t.midi)).join(' '); },
      // the key the "play this now" ring sits on (a note name), or null when nothing is ringed
      ring() {
        const r = document.getElementById('pn-now');
        if (!r || r.getAttribute('opacity') !== '1') return null;
        const g = [...document.querySelectorAll('#pn-svg .pn-dotg')].find(d => d.getAttribute('data-cx') === r.getAttribute('cx') && d.getAttribute('data-cy') === r.getAttribute('cy'));
        return g ? Theory.midiName(+g.getAttribute('data-midi')) : '?';
      },
      // wait until the run's clock (what the player hears) reaches t
      async until(t) { const R = App.keysLessons.run, ac = App.getAudio(); while (R && App.keysLessons.run === R && ac.currentTime - R.lat < t) await wait(4); },
      seed(id, step) { localStorage.setItem('guitarlab.kl.prog', JSON.stringify({ [id]: { step } })); },
      // what a run is made of, read without playing it
      plan(id, reps, step) {
        App.keysLessons.open(id);
        App.store.set('kl.reps', reps);
        App.keysLessons.start(false, step);
        const R = App.keysLessons.run;
        const o = {
          n: R.targets.length, notes: T.names(R.targets), fingers: R.targets.map(t => t.f).join(''), pos: R.targets.map(t => t.pos).join(''),
          slots: R.targets.map(t => Math.round((t.at - R.first) / R.spn)), hold: R.targets.map(t => t.hold || 0),
          rate: R.rate, bpm: R.bpm, one: R.one.length, tour: R.five ? R.five.tour.join('') : null, five: !!R.five
        };
        App.keysLessons.stop();
        return o;
      },
      // play every target of a finite run on its beat; `each` is called after each note
      async play(each) {
        const R = App.keysLessons.run, ac = App.getAudio();
        for (const tg of R.targets.slice()) {
          const at = tg.at + R.lat;
          while (ac.currentTime < at) await wait(4);
          App.emit('midi:note', { on: true, midi: tg.midi, vel: 90 });
          App.emit('midi:note', { on: false, midi: tg.midi, vel: 0 });
          if (each) { await wait(40); await each(tg, R); }
        }
        let n = 0;
        while (App.keysLessons.run && n++ < 600) await wait(25);
        await wait(80); // the run tells the page it is over on the next task
      }
    };
  });

  console.log('# The two lessons come first in Start here');
  const list = await page.evaluate(() => {
    const L = App.keysLessons.LESSONS, o = {};
    o.first = L.slice(0, 3).map(l => [l.id, l.tier, l.name, l.hand, l.pat].join('/'));
    o.count = L.length;
    o.ids = new Set(L.map(l => l.id)).size;
    o.defaultSel = App.keysLessons.selected.id;
    App.switchTo('piano');
    App.keys.setAssist(4);
    App.emit('fb:set', { source: 't', root: 0, scale: 'major', mode: 1 });
    o.rows = [...document.querySelectorAll('#pn-lessons .kl-row')].slice(0, 3).map(r => r.getAttribute('data-kl') + ':' + r.textContent.replace(/\s+/g, ' ').trim());
    o.window0 = T.hand();
    App.keysLessons.open('five-r');
    o.sel = App.keysLessons.selected.id;
    o.stored = App.store.get('kl.sel');
    o.title = document.querySelector('#pn-lessons .kl-title b').textContent;
    o.line = document.querySelector('#pn-lessons .kl-title span').textContent;
    o.says = {};
    for (const n of [1, 2, 4, 0]) {
      document.querySelector('#pn-lessons [data-klreps="' + n + '"]').click();
      o.says[n] = document.querySelector('#kl-five b').textContent;
    }
    o.rest = document.getElementById('kl-five').textContent;
    o.inf = (document.querySelector('#pn-lessons .kl-infnote') || {}).textContent || '';
    App.keysLessons.open('five-l');
    o.left = document.querySelector('#pn-lessons .kl-title b').textContent + ' | ' + document.querySelector('#pn-lessons .kl-title span').textContent;
    o.rowOn = document.querySelector('#pn-lessons .kl-row.on').getAttribute('data-kl');
    return o;
  });
  ok(list.first[0] === 'five-r/start/Five-finger exercise/right/f5' && list.first[1] === 'five-l/start/Five-finger exercise/left/f5' && /^c-r\//.test(list.first[2]),
    'five-r and five-l are the first two lessons, then C major: ' + J(list.first));
  ok(list.count === 27 && list.ids === 27, 'the 25 scale lessons are all still there (27 lessons, 27 ids)');
  ok(list.defaultSel === 'c-r', 'a new player still starts on C major, right hand (' + list.defaultSel + ')');
  ok(/^five-r:Five-finger exercise ?Right hand/.test(list.rows[0]) && /^five-l:Five-finger exercise ?Left hand/.test(list.rows[1]) && /^c-r:/.test(list.rows[2]),
    'the list shows them first: ' + J(list.rows));
  ok(list.sel === 'five-r' && list.stored === 'five-r' && list.title === 'Five-finger exercise · Right hand', 'App.keysLessons.open("five-r") opens it like any other lesson: ' + list.title);
  ok(/Fingers 1-2-3-4-5-4-3-2-1/.test(list.line) && /moves up one step/.test(list.line), 'the card names the fingers and the move: ' + list.line);
  ok(/^1× plays the C position once/.test(list.says[1]) && /^2× plays the C position, then the D position, and ends back on C/.test(list.says[2]) &&
    /^4× plays four positions, C D E F, and ends back on C/.test(list.says[4]) && /^∞ walks the hand up all eight positions/.test(list.says[0]),
    'one plain line says what each times-through plays: ' + J(list.says));
  ok(/whole hand moves up one white key/.test(list.rest) && /close to the keys/.test(list.rest), 'and how to play it: ' + list.rest.slice(list.says[0].length).trim());
  ok(/each position is one loop/.test(list.inf), 'the endless note fits the exercise: ' + list.inf);
  ok(/Left hand/.test(list.left) && /Fingers 5-4-3-2-1-2-3-4-5/.test(list.left) && list.rowOn === 'five-l', 'the left hand: ' + list.left);

  console.log('# What a run plays');
  const plan = await page.evaluate(() => {
    T.seed('five-r', 9);
    const o = { r1: T.plan('five-r', 1), r2: T.plan('five-r', 2), r4: T.plan('five-r', 4), q2: T.plan('five-r', 2, 0), e2: T.plan('five-r', 2, 4) };
    T.seed('five-l', 9);
    o.l2 = T.plan('five-l', 2);
    o.prog = localStorage.getItem('guitarlab.kl.prog');
    return o;
  });
  ok(plan.r1.n === 9 && plan.r1.notes === 'C3 D3 E3 F3 G3 F3 E3 D3 C3' && plan.r1.fingers === '123454321' && plan.r1.pos === '000000000',
    '1×: the C position, nine notes, fingers 1-2-3-4-5-4-3-2-1 (' + plan.r1.notes + ')');
  ok(plan.r2.n === 19 && plan.r2.notes === 'C3 D3 E3 F3 G3 F3 E3 D3 C3 D3 E3 F3 G3 A3 G3 F3 E3 D3 C3' && plan.r2.fingers === '1234543211234543211' && plan.r2.pos === '0000000001111111110',
    '2×: C position, D position, one note back home, every position with fingers 1 to 5 (' + plan.r2.fingers + ')');
  ok(plan.r4.n === 37 && plan.r4.pos === '0'.repeat(9) + '1'.repeat(9) + '2'.repeat(9) + '3'.repeat(9) + '0' && plan.r4.fingers === '123454321'.repeat(4) + '1' &&
    plan.r4.notes.split(' ').filter((x, i) => i % 9 === 0).join(' ') === 'C3 D3 E3 F3 C3',
    '4×: positions C D E F, then home (' + plan.r4.n + ' notes)');
  ok(plan.r2.rate === 4 && plan.r2.slots[9] === 16 && plan.r2.slots[18] === 32 && plan.r2.slots.slice(0, 9).join() === '0,1,2,3,4,5,6,7,8',
    '16ths: nine notes, then a rest to the bar line: the next position starts on slot 16, home on 32 (' + [plan.r2.slots[9], plan.r2.slots[18]] + ')');
  ok(plan.q2.rate === 1 && plan.q2.bpm === 60 && plan.q2.slots[9] === 12 && plan.q2.slots[18] === 24,
    'quarter notes: each position is three bars, the ninth note is held (' + [plan.q2.slots[9], plan.q2.slots[18]] + ')');
  ok(plan.e2.rate === 2 && plan.e2.slots[9] === 16, '8th notes: each position is two bars (' + plan.e2.slots[9] + ')');
  ok(plan.r2.hold[8] === 8 && plan.r2.hold[18] === 16 && plan.r2.hold.slice(0, 8).every(h => h === 0) && plan.q2.hold[8] === 4,
    'the last note of a position is held to the bar line, the home note for a bar');
  ok(plan.r2.one === 9 && plan.r2.tour === '01' && plan.r4.tour === '0123', 'one position is one loop of nine notes');
  ok(plan.l2.notes === 'C2 D2 E2 F2 G2 F2 E2 D2 C2 D2 E2 F2 G2 A2 G2 F2 E2 D2 C2' && plan.l2.fingers === '5432123455432123455',
    'left hand: the same keys an octave lower, fingers 5-4-3-2-1-2-3-4-5 (' + plan.l2.fingers + ')');
  ok(plan.prog === J({ 'five-l': { step: 9 } }), 'looking at a run and stopping it saves nothing');

  console.log('# A clean run: judged, scored and saved like a scale lesson');
  const run = await page.evaluate(async () => {
    T.seed('five-r', 9);
    App.keysLessons.open('five-r');
    App.store.set('kl.reps', 2);
    const guides = [], g0 = App.midi.guide;
    App.midi.guide = function (now, next) { guides.push([now, next]); return g0.apply(this, arguments); };
    const o = { hands: [], huds: [] };
    App.keysLessons.start(false);
    o.running = document.documentElement.classList.contains('kl-running');
    await T.wait(120);
    o.countIn = T.hand();
    o.hud0 = document.getElementById('kl-count').textContent;
    await T.play(async (tg, R) => {
      const hud = () => document.getElementById('kl-count').textContent;
      if (tg.i === 2 || tg.i === 12) { o.hands.push(T.hand()); o.huds.push(hud()); o.ring = T.ring(); }
      if (tg.i === 7) o.key = document.querySelector('#pn-svg .pn-key[data-midi="48"]');
      if (tg.i === 8) {   // the long last note of the C position: the keyboard stays, then moves half way to the next first note
        const next = R.targets[9], half = (next.at - tg.at) / 2;
        o.long = { hand: T.hand(), hud: hud(), ring: T.ring(), same: document.querySelector('#pn-svg .pn-key[data-midi="48"]') === o.key, light: JSON.stringify(guides[guides.length - 1]), lead: R.five.lead };
        await T.until(next.at - half - 0.25);
        o.before = { hand: T.hand(), ring: T.ring(), same: document.querySelector('#pn-svg .pn-key[data-midi="48"]') === o.key };
        delete o.key;
        await T.until(next.at - half + 0.15);
        o.moved = { hand: T.hand(), hud: hud(), ring: T.ring(), light: JSON.stringify(guides[guides.length - 1]), early: +(next.at - (App.getAudio().currentTime - R.lat)).toFixed(2), beat: +R.beat.toFixed(3) };
      }
      if (tg.i === 17) {  // the last note of the D position: then home
        await T.until(R.targets[18].at - (R.targets[18].at - tg.at) / 2 + 0.1);
        o.home = { hand: T.hand(), hud: hud(), ring: T.ring() };
      }
    });
    App.midi.guide = g0;
    const last = App.keysLessons.last;
    o.view = App.keysLessons.view;
    o.st = last && last.st; o.stars = last && last.stars; o.pass = last && last.pass;
    o.prog = JSON.parse(localStorage.getItem('guitarlab.kl.prog'))['five-r'];
    o.after = T.hand();
    o.guides = guides.filter(g => g[0] != null).map(g => g[0] + '>' + g[1]);
        return o;
  });
  ok(run.running && run.countIn === 'C3=1 D3=2 E3=3 F3=4 G3=5' && /^C position · 0 of 19 notes/.test(run.hud0),
    'during the count-in the keyboard shows the five keys under the hand with fingers 1 to 5: ' + run.countIn + ' · "' + run.hud0 + '"');
  ok(run.hands[0] === 'C3=1 D3=2 E3=3 F3=4 G3=5' && run.hands[1] === 'D3=1 E3=2 F3=3 G3=4 A3=5', 'the drawn hand moves up with the exercise: ' + run.hands[1]);
  ok(/^C position · 3 of 19/.test(run.huds[0]) && /^D position · 13 of 19/.test(run.huds[1]), 'the count names the position: ' + J(run.huds));
  ok(run.ring === 'A3', 'the note to play next is ringed on the redrawn keyboard (' + run.ring + ', the top of the D position)');
  ok(run.long && run.long.hand === 'C3=1 D3=2 E3=3 F3=4 G3=5' && /^C position · 9 of 19/.test(run.long.hud) && run.long.ring === null && run.long.same && run.long.light === '[null,null]',
    'the long last note: the keyboard stays on the C position and is not drawn again (the hit and the held key stay in sight), nothing new is ringed or lit: ' + J(run.long));
  ok(run.before && run.before.hand === 'C3=1 D3=2 E3=3 F3=4 G3=5' && run.before.ring === null && run.before.same, 'still so shortly before the middle of the long note');
  ok(run.moved && run.moved.hand === 'D3=1 E3=2 F3=3 G3=4 A3=5' && /^D position · 9 of 19/.test(run.moved.hud) && run.moved.ring === 'D3' && run.moved.light === '[50,52]' &&
    run.long.lead === 4 && run.moved.early > 0.3, 'half way through it the keyboard, the ring and the light move to the D position, ' + (run.moved && run.moved.early) + ' s before its first note: ' + J(run.moved));
  ok(run.home && run.home.hand === 'C3=1 D3=2 E3=3 F3=4 G3=5' && /^C position · 18 of 19/.test(run.home.hud) && run.home.ring === 'C3', 'and back home for the last note: ' + J(run.home));
  ok(run.view === 'done' && run.st && run.st.total === 19 && run.st.hits === 19 && run.st.miss === 0 && run.st.wrong === 0 && run.st.score >= 85 && run.stars === 3,
    'nineteen right notes on the beat, nothing missed in the rests: ' + J(run.st && { hits: run.st.hits, miss: run.st.miss, wrong: run.st.wrong, score: run.st.score }));
  ok(run.prog && run.prog.passed === 9 && run.prog.best['9'] >= 85 && run.prog.runs.length === 1 && run.prog.runs[0].instrument === 'piano',
    'the run is saved under five-r like any lesson: ' + J(run.prog && { passed: run.prog.passed, best: run.prog.best, runs: run.prog.runs.length }));
  ok(run.guides[0] === '48>50' && run.guides.indexOf('55>53') > 0 && run.guides.indexOf('50>52') > 0 && run.guides.every(g => /^\d+>(\d+|null)$/.test(g)),
    'the lights go through App.midi.guide, now and next, one key each (' + run.guides.slice(0, 5).join(' ') + ' …)');
  ok(run.after === list.window0 && run.after !== run.hands[1], 'after the run the keyboard shows its practice window again: ' + run.after);

  console.log('# A wrong key and a missed note count as in a scale lesson');
  const bad = await page.evaluate(async () => {
    T.seed('five-r', 9);
    App.keysLessons.open('five-r');
    App.store.set('kl.reps', 1);
    App.keysLessons.start(false);
    const R = App.keysLessons.run, ac = App.getAudio();
    for (const tg of R.targets.slice()) {
      const at = tg.at + R.lat;
      while (ac.currentTime < at) await T.wait(4);
      if (tg.i === 4) continue;                                             // the top note is left out
      const m = tg.i === 6 ? tg.midi + 1 : tg.midi;                         // one key next to the right one
      App.emit('midi:note', { on: true, midi: m, vel: 90 });
      App.emit('midi:note', { on: false, midi: m, vel: 0 });
    }
    let n = 0;
    while (App.keysLessons.run && n++ < 600) await T.wait(25);
    await T.wait(80);
    const st = App.keysLessons.last.st;
    return { total: st.total, hits: st.hits, miss: st.miss, wrong: st.wrong, score: st.score, pass: App.keysLessons.last.pass };
  });
  ok(bad.total === 9 && bad.hits === 7 && bad.miss === 2 && bad.wrong === 1 && bad.score < 85, 'seven of nine, one wrong key: ' + J(bad));

  console.log('# Listen first plays two positions and saves nothing');
  const demo = await page.evaluate(async () => {
    T.seed('five-l', 9);
    App.keysLessons.open('five-l');
    App.store.set('kl.reps', 4);
    const before = localStorage.getItem('guitarlab.kl.prog');
    App.keysLessons.start(true);
    const R = App.keysLessons.run, o = { demo: R.demo, n: R.targets.length, pos: R.targets.map(t => t.pos).join('') };
    await T.wait(150);
    o.hand = T.hand();
    const t0 = performance.now(), t8 = R.targets[8], t9 = R.targets[9];
    await T.until(t8.at + (t9.at - t8.at) / 4);
    o.long = { hand: T.hand(), ring: T.ring() };
    await T.until(t9.at - (t9.at - t8.at) / 2 + 0.1);
    o.moved = { hand: T.hand(), ring: T.ring() };
    let n = 0;
    while (App.keysLessons.run && n++ < 1200) await T.wait(25);
    await T.wait(80);
    o.ms = Math.round(performance.now() - t0);
    o.view = App.keysLessons.view;
    o.same = localStorage.getItem('guitarlab.kl.prog') === before;
    o.after = T.hand();
    return o;
  });
  ok(demo.demo && demo.n === 19 && demo.pos === '0000000001111111110', 'Listen first: the C and the D position, then home, whatever the times-through says (' + demo.n + ' notes)');
  ok(demo.hand === 'C2=5 D2=4 E2=3 F2=2 G2=1', 'the left hand is drawn 5-4-3-2-1 from the bottom: ' + demo.hand);
  ok(demo.long && demo.long.hand === 'C2=5 D2=4 E2=3 F2=2 G2=1' && demo.long.ring === 'C2', 'while the long note sounds the ring stays on it: ' + J(demo.long));
  ok(demo.moved && demo.moved.hand === 'D2=5 E2=4 F2=3 G2=2 A2=1' && demo.moved.ring === 'D2', 'then the hand moves up, before the next position starts: ' + J(demo.moved));
  ok(demo.view === 'list' && demo.same && demo.ms > 5000, 'it ends by itself and saves nothing (' + demo.ms + ' ms)');
  ok(demo.after !== demo.hand && !/=5 .*=4 .*=3 .*=2 .*=1$/.test(demo.after) || demo.after.split(' ').length !== 5, 'and gives the keyboard back: ' + demo.after);

  console.log('# Endless: each position is one loop, up all eight and back');
  const inf = await page.evaluate(async () => {
    T.seed('five-r', 9);
    App.keysLessons.open('five-r');
    App.store.set('kl.reps', 0);
    App.keysLessons.start(false);
    const R = App.keysLessons.run, ac = App.getAudio(), seen = new Set(), o = { log: [], huds: [], hands: [] };
    o.tour = R.five.tour.join('');
    o.fingers = R.five.fingers.map(f => f.join('')).join(' ');
    o.slots = R.five.slots;
    await T.wait(120);
    o.countIn = { hand: T.hand(), ring: T.ring(), hud: document.getElementById('kl-count').textContent, handed: R.targets.length };
    let guard = 0;
    while (App.keysLessons.run && seen.size < 19 && guard++ < 200000) {
      const tg = R.targets.find(t => !seen.has(t.i) && !t.j);
      if (!tg) { await T.wait(4); continue; }
      seen.add(tg.i);
      const at = tg.at + R.lat;
      while (ac.currentTime < at) await T.wait(3);
      App.emit('midi:note', { on: true, midi: tg.midi, vel: 90 });
      App.emit('midi:note', { on: false, midi: tg.midi, vel: 0 });
      if (seen.size === 9) { await T.wait(40); o.long = { hand: T.hand(), ring: T.ring(), hud: document.getElementById('kl-count').textContent }; }
      if (seen.size % 9 === 1) { await T.wait(40); o.log.push(tg.i + ':' + Theory.midiName(tg.midi) + ':pos' + tg.pos + ':loop' + tg.loop + ':f' + tg.f); o.huds.push(document.getElementById('kl-count').textContent); o.hands.push(T.hand()); }
    }
    o.live = { loop: R.inf.loop, streak: R.inf.streak, hits: R.inf.hits, miss: R.inf.miss, wrong: R.wrong, bpm: R.inf.bpm, bpm0: R.inf.bpm0, speedup: R.inf.speedup };
    o.rests = R.targets.every(t => t.i % R.five.slots < 9);
    document.getElementById('kl-stop').click();
    await T.wait(120);
    o.view = App.keysLessons.view;
    const last = App.keysLessons.last;
    o.res = last && last.inf && { best: last.inf.best, loops: last.inf.loops, notes: last.inf.notes, wrong: last.inf.wrong };
    o.saved = JSON.parse(localStorage.getItem('guitarlab.kl.prog'))['five-r'].inf;
    o.after = T.hand();
    return o;
  });
  ok(inf.tour === '01234567654321', 'the hand walks up all eight positions and back down: ' + inf.tour);
  ok(inf.fingers === Array(8).fill('12345').join(' '), 'every position is fingers 1-2-3-4-5, the thumb never crosses');
  ok(J(inf.log) === J(['0:C3:pos0:loop0:f1', '16:D3:pos1:loop1:f1', '32:E3:pos2:loop2:f1']), 'each position is one loop, with the rest between them: ' + J(inf.log));
  ok(inf.rests, 'nothing is asked for in the rest slots');
  ok(/^C position · Loop 1 · /.test(inf.huds[0]) && /^D position · Loop 2 · /.test(inf.huds[1]) && /^E position · Loop 3 · /.test(inf.huds[2]), 'the count names the position and the loop: ' + J(inf.huds));
  ok(inf.countIn.hand === 'C3=1 D3=2 E3=3 F3=4 G3=5' && inf.countIn.ring === 'C3' && /^C position/.test(inf.countIn.hud) && inf.countIn.handed === 0,
    'the hand is drawn from the count-in on, before the first note is handed out: ' + J(inf.countIn));
  ok(inf.long && inf.long.hand === 'C3=1 D3=2 E3=3 F3=4 G3=5' && inf.long.ring === null && /^C position/.test(inf.long.hud), 'the long last note keeps the keyboard where it is: ' + J(inf.long));
  ok(inf.hands[1] === 'D3=1 E3=2 F3=3 G3=4 A3=5' && inf.hands[2] === 'E3=1 F3=2 G3=3 A3=4 B3=5', 'the drawn hand follows: ' + inf.hands[2]);
  ok(inf.live.streak === 19 && inf.live.hits === 19 && inf.live.miss === 0 && inf.live.wrong === 0, 'nineteen in a row, the rests break nothing: ' + J(inf.live));
  ok(!inf.live.speedup || inf.live.bpm === inf.live.bpm0 + 8, 'Speed up adds 4 bpm after each clean position (' + inf.live.bpm0 + ' → ' + inf.live.bpm + ')');
  ok(inf.view === 'done' && inf.res && inf.res.best === 19 && inf.res.loops === 2 && inf.saved && inf.saved['9'] === 19, 'End run scores the streak and saves the record: ' + J(inf.res) + ' ' + J(inf.saved));
  ok(inf.after === list.window0, 'and the keyboard is back to its practice window');

  console.log('# App.keys.handPos by itself');
  const hp = await page.evaluate(() => {
    const o = {};
    o.set = App.keys.handPos([53, 55, 57, 59, 60]);
    o.shown = T.hand();
    o.again = App.keys.handPos([53, 55, 57, 59, 60]);
    App.keys.setHand('left');
    o.leftSame = T.hand();
    o.left = (App.keys.handPos(null), App.keys.handPos([53, 55, 57, 59, 60]), T.hand());
    App.keys.setHand('right');
    o.clear = App.keys.handPos(null);
    o.clear2 = App.keys.handPos(null);
    o.back = T.hand();
    return o;
  });
  ok(hp.set === true && hp.shown === 'F3=1 G3=2 A3=3 B3=4 C4=5' && hp.again === false, 'handPos(keys) draws those five keys with their fingers: ' + hp.shown);
  ok(hp.left === 'F3=5 G3=4 A3=3 B3=2 C4=1', 'the left hand reads 5 to 1: ' + hp.left);
  ok(hp.clear === true && hp.clear2 === false && hp.back === list.window0, 'handPos(null) gives the practice window back');

  console.log('# Scale lessons are as before');
  const scale = await page.evaluate(() => {
    const o = {};
    T.seed('c-r', 9);
    o.c = T.plan('c-r', 1);
    T.seed('c-l', 9);
    o.l = T.plan('c-l', 2);
    T.seed('g-r', 0);
    App.keysLessons.open('g-r');
    o.gCard = !document.getElementById('kl-five');
    o.gLine = document.querySelector('#pn-lessons .kl-title span').textContent;
    return o;
  });
  ok(!scale.c.five && scale.c.n === 15 && scale.c.notes === 'C3 D3 E3 F3 G3 A3 B3 C4 B3 A3 G3 F3 E3 D3 C3' && scale.c.fingers === '123123454321321' &&
    scale.c.slots.join() === [...Array(15).keys()].join(), 'C major right hand: the same fifteen notes, fingers and beats (' + scale.c.fingers + ')');
  ok(!scale.l.five && scale.l.n === 29 && /^543213212312345/.test(scale.l.fingers), 'C major left hand, twice through: ' + scale.l.n + ' notes, ' + scale.l.fingers.slice(0, 15));
  ok(scale.gCard && !/Fingers 1-2-3-4-5-4-3-2-1/.test(scale.gLine), 'a scale lesson card has no five-finger line: ' + scale.gLine);

  ok(errs.length === 0, 'no page errors' + (errs.length ? '\n    ' + errs.join('\n    ') : ''));
  await browser.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
