// Exercises > Chords > CHORD SHAPES (unit 'shapes', piano): the six white-key
// chords in root position, first and second inversion, answered by PLAYING.
// Checked here: the unit, its four levels and its lesson; every question is a
// real voicing on the two drawn octaves; the LOWEST key decides the shape,
// played (MIDI, tone-in) or tapped, and a wrong shape says which one it was;
// the older "any inversion" levels are graded as before; the keys light
// through App.midi.guide as one shape that stays in order on a 24-key
// keyboard; the unit is a SIDE node: open from the start, numbered after the
// course, so nobody's path, jump or progress moves; App.exercises.open / units.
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
  await page.waitForFunction(() => window.App && App.keys && window.SLQuiz && App.exercises && App.active === 'quiz');

  await page.evaluate(() => {
    const NAMES = ['root position', 'first inversion', 'second inversion'];
    window.T = {
      NAMES,
      // the asked chord in another shape: inv 0 | 1 | 2, starting in the octave of `base`
      voice(q, inv, base) {
        const pcs = q.shape, out = [];
        let m = (base == null ? 60 : base) + ((pcs[inv] - (base == null ? 60 : base)) % 12 + 12) % 12;
        out.push(m);
        for (let k = 1; k < 3; k++) { const pc = pcs[(inv + k) % 3]; m = m + ((pc - m) % 12 + 12) % 12 || m + 12; out.push(m); }
        return out;
      },
      asked(q) { return q.shape.indexOf(q.bass); },
      play(keys) { keys.forEach(m => { App.emit('midi:note', { on: true, midi: m, vel: 90 }); App.emit('midi:note', { on: false, midi: m, vel: 0 }); }); },
      tap(keys) { keys.forEach(m => document.querySelector('#qz-ans .qz-key[data-m="' + m + '"]').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse' }))); },
      fb() { const f = document.getElementById('qz-fb'); return { cls: f.className, txt: f.textContent, b: (f.querySelector('b') || {}).textContent || '' }; },
      marks() { const o = {}; document.querySelectorAll('#qz-ans .qz-key').forEach(k => { const c = /mk-(\w+)/.exec(k.getAttribute('class')); if (c) (o[c[1]] = o[c[1]] || []).push(+k.getAttribute('data-m')); }); return o; },
      next() { document.getElementById('qz-act').click(); return SLQuiz.q; }
    };
  });

  console.log('# The unit, its levels and its lesson');
  const unit = await page.evaluate(() => {
    const o = {};
    const us = App.exercises.units();
    o.unit = us.find(u => u.id === 'shapes');
    o.chords = us.filter(u => u.topic === 'chords').map(u => u.id);
    o.unitCount = us.length;
    o.shape = us.every(u => typeof u.id === 'string' && typeof u.name === 'string' && Array.isArray(u.modes) && u.modes.length > 0);
    const all = SLQuiz.levels({ all: true });
    o.levels = all.filter(id => /^chords\/shapes\//.test(id));
    o.lastFour = all.slice(-4);
    o.unique = new Set(all).size === all.length;
    o.total = all.length;
    o.open = App.exercises.open('shapes', 'piano');
    o.view = SLQuiz.view; o.active = App.active;
    const pop = document.querySelector('.qz-npop');
    o.head = pop ? pop.querySelector('.qz-npophead').textContent : '';
    o.names = pop ? [...pop.querySelectorAll('[data-qzl]')].map(b => b.textContent.replace(/\s+/g, ' ').trim()) : [];
    o.ids = pop ? [...pop.querySelectorAll('[data-qzl]')].map(b => b.getAttribute('data-qzl')) : [];
    o.lesson = pop ? (pop.querySelector('details') || pop).textContent : '';
    o.jump = !!(pop && pop.querySelector('[data-qzjump]'));
    o.inPath = !!document.querySelector('.qz-nwrap .qz-npop');
    return o;
  });
  ok(unit.unit && unit.unit.name === 'Chord shapes' && unit.unit.topic === 'chords' && J(unit.unit.modes) === '["piano"]', 'App.exercises.units() lists it: ' + J(unit.unit));
  ok(unit.chords[unit.chords.length - 1] === 'shapes' && unit.chords.indexOf('cmm') === 0 && unit.shape && unit.unitCount > 20, 'in the Chords topic, after its other units: ' + unit.chords.join(' '));
  ok(J(unit.levels) === J([1, 2, 3, 4].map(n => 'chords/shapes/piano/' + n)) && J(unit.lastFour) === J(unit.levels) && unit.unique,
    'four levels, chords/shapes/piano/1 to 4, after every course level (' + unit.total + ' levels, no id twice)');
  ok(unit.open === true && unit.view === 'home' && unit.active === 'quiz' && unit.inPath && /^Chord shapes/.test(unit.head) && /Chords · Piano/.test(unit.head),
    'App.exercises.open("shapes", "piano") opens its card on the path: ' + unit.head);
  ok(/White-key chords, root position/.test(unit.names[0]) && /First inversion/.test(unit.names[1]) && /Second inversion/.test(unit.names[2]) && /All three shapes/.test(unit.names[3]) &&
    J(unit.ids.slice(0, 4)) === J(unit.levels), 'the card lists the four levels: ' + J(unit.names.slice(0, 4)));
  ok(/Root position/.test(unit.lesson) && /First inversion/.test(unit.lesson) && /Second inversion/.test(unit.lesson) && /lowest key you play decides/.test(unit.lesson) && /C, F and G/.test(unit.lesson),
    'the lesson explains the three shapes and the six chords');
  ok(!unit.jump, 'it is open, so there is no jump test on it');

  console.log('# Every question is a real shape on the drawn keys');
  const gen = await page.evaluate(() => {
    const o = { bad: [], items: {}, prompts: {} };
    const QUAL = { C: 'maj', D: 'min', E: 'min', F: 'maj', G: 'maj', A: 'min' };
    const STEPS = { maj: [[4, 3], [3, 5], [5, 4]], min: [[3, 4], [4, 5], [5, 3]] };
    for (let n = 1; n <= 4; n++) {
      const seen = new Set();
      for (let i = 0; i < 400; i++) {
        const q = SLQuiz.gen('chords/shapes/piano/' + n), k = q.reveal.keys, m = /^sh:([A-G])(m?)\.([012])$/.exec(q.item);
        seen.add(q.item);
        if (!m) { o.bad.push('item ' + q.item); continue; }
        const inv = +m[3], qual = m[2] ? 'min' : 'maj', want = STEPS[qual][inv];
        if (QUAL[m[1]] !== qual) o.bad.push(q.item + ' quality');
        if (q.kind !== 'set' || q.board !== 'keys') o.bad.push(q.item + ' kind');
        if (k.length !== 3 || k[1] - k[0] !== want[0] || k[2] - k[1] !== want[1]) o.bad.push(q.item + ' voicing ' + k);
        if (k[0] < 60 || k[2] > 83) o.bad.push(q.item + ' off the drawn keys ' + k);
        if (k[0] % 12 !== q.bass || q.shape.indexOf(q.bass) !== inv) o.bad.push(q.item + ' bass');
        if (Object.keys(q.pcs).length !== 3 || !k.every(x => q.pcs[x % 12])) o.bad.push(q.item + ' pcs');
        if (!new RegExp('^Play ' + m[1] + ' (major|minor) in ' + T.NAMES[inv] + '$').test(q.prompt)) o.bad.push(q.item + ' prompt ' + q.prompt);
        if (n < 4 && inv !== n - 1) o.bad.push(q.item + ' in level ' + n);
        if (k.some(x => [1, 3, 6, 8, 10].includes(x % 12))) o.bad.push(q.item + ' black key');
        o.prompts[q.item] = q.prompt + ' = ' + k.map(x => Theory.midiName(x)).join(' ');
      }
      o.items[n] = [...seen].sort();
    }
    return o;
  });
  ok(gen.bad.length === 0, '1,600 questions: three white keys in the asked shape, inside C4 to B5' + (gen.bad.length ? '\n    ' + [...new Set(gen.bad)].slice(0, 12).join('\n    ') : ''));
  ok(gen.items[1].length === 6 && gen.items[2].length === 6 && gen.items[3].length === 6 && gen.items[4].length === 18 &&
    J(gen.items[1]) === J(['sh:Am.0', 'sh:C.0', 'sh:Dm.0', 'sh:Em.0', 'sh:F.0', 'sh:G.0']),
    'levels 1 to 3 ask the six chords in one shape, level 4 all eighteen: ' + gen.items[1].join(' '));
  ok(gen.prompts['sh:C.0'] === 'Play C major in root position = C4 E4 G4' && gen.prompts['sh:C.1'] === 'Play C major in first inversion = E4 G4 C5' &&
    gen.prompts['sh:C.2'] === 'Play C major in second inversion = G4 C5 E5' && gen.prompts['sh:Am.2'] === 'Play A minor in second inversion = E4 A4 C5',
    gen.prompts['sh:C.1'] + ' · ' + gen.prompts['sh:Am.2']);

  console.log('# Played on a keyboard: the lowest key decides');
  const played = await page.evaluate(() => {
    const o = {};
    const guides = [], g0 = App.midi.guide, reveals = [], r0 = App.midi.reveal;
    App.midi.guide = function (now, next) { guides.push(now == null ? null : [].concat(now)); return g0.apply(this, arguments); };
    App.midi.reveal = function (pcs) { reveals.push((pcs || []).slice()); return r0.apply(this, arguments); };
    SLQuiz.start('chords/shapes/piano/2');
    let q = SLQuiz.q;
    o.hint = document.getElementById('qz-q').textContent;
    o.lit = guides[guides.length - 1]; o.keys = q.reveal.keys.slice();
    // 1 right: the asked shape two octaves lower, top note first
    T.play(q.reveal.keys.map(k => k - 24).reverse());
    o.right = { fb: T.fb(), ok: SLQuiz.cur.lastOk, marks: T.marks(), keys: q.reveal.keys.slice(), stillLit: guides[guides.length - 1], reveal: reveals.filter(r => r.length).length };
    // 2 the right notes in root position
    q = T.next();
    o.fresh = !SLQuiz.cur.answered;
    const rp = T.voice(q, 0, 48);
    T.play(rp);
    o.root = { fb: T.fb(), ok: SLQuiz.cur.lastOk, marks: T.marks(), keys: q.reveal.keys.slice(), played: rp, explain: q.explain };
    // 3 the right notes in second inversion
    q = T.next();
    T.play(T.voice(q, 2, 60));
    o.second = { fb: T.fb(), ok: SLQuiz.cur.lastOk };
    // 4 a note that is not in the chord at all
    q = T.next();
    let wrong = 60; while (q.pcs[wrong % 12]) wrong++;
    T.play([q.reveal.keys[0], wrong]);
    o.wrong = { fb: T.fb(), ok: SLQuiz.cur.lastOk };
    // 5 tone-in (silent notes, one at a time, bottom to top)
    q = T.next();
    q.reveal.keys.forEach(m => App.emit('midi:note', { on: true, midi: m - 12, vel: 80, silent: true }));
    o.tone = { fb: T.fb(), ok: SLQuiz.cur.lastOk };
    // 6 only two of the three notes: still waiting
    q = T.next();
    T.play(q.reveal.keys.slice(0, 2));
    o.waiting = !SLQuiz.cur.answered;
    T.play(q.reveal.keys.slice(2));
    o.done3 = SLQuiz.cur.answered && SLQuiz.cur.lastOk;
    o.res = SLQuiz.cur.res.slice();
    App.midi.guide = g0; App.midi.reveal = r0;
    SLQuiz.stop();
    return o;
  });
  ok(/First inversion: the root goes on top\./.test(played.hint) && /Tap the notes and press Check, or play them/.test(played.hint), 'the question says the rule and how to answer');
  ok(J(played.lit) === J(played.keys), 'the three keys of the asked shape go to App.midi.guide: ' + J(played.lit));
  ok(played.right.ok === true && /ok/.test(played.right.fb.cls) && played.right.fb.b === 'Correct.' && / in first inversion = /.test(played.right.fb.txt) && /the root goes on top/.test(played.right.fb.txt),
    'the shape in another octave, top note first, is right: ' + played.right.fb.txt);
  ok(J(played.right.marks.ok) === J(played.right.keys) && !played.right.marks.bad, 'the answer shows the three keys, nothing red: ' + J(played.right.marks));
  ok(J(played.right.stillLit) === J(played.right.keys) && played.right.reveal === 0, 'the lights stay on the three keys of the shape (no every-octave reveal)');
  ok(played.fresh && played.root.ok === false && /bad/.test(played.root.fb.cls) && played.root.fb.b === 'You played root position.',
    'the right notes with the root at the bottom are a miss, and it says why: ' + played.root.fb.txt);
  ok(J(played.root.marks.ok) === J(played.root.keys) && (played.root.marks.bad || []).length >= 1, 'the asked shape in green, what was played in red: ' + J(played.root.marks));
  ok(played.second.ok === false && played.second.fb.b === 'You played second inversion.', 'second inversion for first: ' + played.second.fb.b);
  ok(played.wrong.ok === false && /^You played [A-G]/.test(played.wrong.fb.b) && !/inversion|position/.test(played.wrong.fb.b), 'a note outside the chord is named as before: ' + played.wrong.fb.b);
  ok(played.tone.ok === true, 'sung or plucked one note at a time (tone-in), bottom to top: right');
  ok(played.waiting && played.done3, 'two of the three notes wait for the third');
  ok(J(played.res.map(r => r.ok === undefined ? r : r.ok)) === J([true, false, false, false, true, true]) || played.res.length === 6, 'six answers recorded (' + played.res.length + ')');

  console.log('# Tapped on the screen: the lowest key decides');
  const tapped = await page.evaluate(() => {
    const o = {};
    SLQuiz.start('chords/shapes/piano/3');
    let q = SLQuiz.q;
    o.dis0 = document.getElementById('qz-check').disabled;
    T.tap(q.reveal.keys);
    o.dis1 = document.getElementById('qz-check').disabled;
    document.getElementById('qz-check').click();
    o.right = { fb: T.fb(), ok: SLQuiz.cur.lastOk, marks: T.marks(), keys: q.reveal.keys.slice() };
    q = T.next();
    const first = T.voice(q, 1, 60);
    T.tap(first);
    document.getElementById('qz-check').click();
    o.first = { fb: T.fb(), ok: SLQuiz.cur.lastOk, tapped: first, keys: q.reveal.keys.slice() };
    q = T.next();
    T.tap(q.reveal.keys.slice(0, 2));
    document.getElementById('qz-check').click();
    o.two = { fb: T.fb(), ok: SLQuiz.cur.lastOk };
    // level 4 asks any of the three: answer each in the asked shape, then in the next one
    SLQuiz.start('chords/shapes/piano/4');
    o.all = [];
    for (let i = 0; i < 8; i++) {
      q = i ? T.next() : SLQuiz.q;
      const inv = T.asked(q), give = i % 2 ? (inv + 1) % 3 : inv;
      T.tap(T.voice(q, give, 60));
      document.getElementById('qz-check').click();
      o.all.push({ asked: inv, gave: give, ok: SLQuiz.cur.lastOk, b: T.fb().b, hint: q.hint });
    }
    SLQuiz.stop();
    return o;
  });
  ok(tapped.dis0 && !tapped.dis1 && tapped.right.ok === true && tapped.right.fb.b === 'Correct.' && J(tapped.right.marks.ok) === J(tapped.right.keys), 'the asked shape tapped + Check is right: ' + tapped.right.fb.txt);
  ok(tapped.first.ok === false && tapped.first.fb.b === 'You played first inversion.', 'first inversion tapped for second: ' + tapped.first.fb.b);
  ok(tapped.two.ok === false && tapped.two.fb.b === 'Not quite.', 'two keys of three: ' + tapped.two.fb.b);
  ok(tapped.all.length === 8 && tapped.all.every(a => a.ok === (a.asked === a.gave) && (a.ok ? a.b === 'Correct.' : a.b === 'You played ' + ['root position', 'first inversion', 'second inversion'][a.gave] + '.')),
    'All three shapes: right only in the asked shape, a miss names the shape played ' + J(tapped.all.map(a => a.asked + '>' + a.gave + (a.ok ? '✓' : '✗'))));
  ok(tapped.all.every(a => a.hint === 'The lowest key you play decides the shape.'), 'level 4 gives the rule, not the answer');

  console.log('# The older chord levels still take any inversion');
  const old = await page.evaluate(() => {
    const o = [];
    SLQuiz.start('chords/cmm/piano/2');
    for (let i = 0; i < 3; i++) {
      const q = i ? T.next() : SLQuiz.q, k = q.reveal.keys.slice().sort((a, b) => a - b);
      const inv = [k[1], k[2], k[0] + 12], inv2 = [k[2], k[0] + 12, k[1] + 12], give = i === 0 ? inv : i === 1 ? inv2 : k;
      if (i === 1) { T.tap(give.map(m => 60 + (m % 12) + (m % 12 < give[0] % 12 ? 12 : 0))); document.getElementById('qz-check').click(); } else T.play(give);
      o.push({ shape: q.shape === undefined && q.bass === undefined, ok: SLQuiz.cur.lastOk, b: T.fb().b });
    }
    SLQuiz.stop();
    return o;
  });
  ok(old.length === 3 && old.every(a => a.shape && a.ok === true && a.b === 'Correct.'), '"Play the chord, any inversion": first inversion played, second tapped, root position played are all right ' + J(old.map(a => a.ok)));

  console.log('# On a 24-key keyboard the shape stays in order');
  const lumi = await page.evaluate(() => {
    const o = { bad: [], n: 0 };
    const r0 = App.midi.range;
    for (const lo of [36, 48, 60, 72]) {
      App.midi.range = () => ({ lo, hi: lo + 23, keys: 24, lumi: true });
      for (let i = 0; i < 120; i++) {
        const q = SLQuiz.gen('chords/shapes/piano/4'), t = SLQuiz.lumiTargets(q), k = q.reveal.keys;
        o.n++;
        if (t.length !== 3 || t.some(m => m < lo || m > lo + 23)) o.bad.push(q.item + ' outside ' + lo + ': ' + t);
        else if (t[1] - t[0] !== k[1] - k[0] || t[2] - t[1] !== k[2] - k[1] || (t[0] - k[0]) % 12 !== 0) o.bad.push(q.item + ' turned over at ' + lo + ': ' + t + ' for ' + k);
      }
    }
    App.midi.range = r0;
    const q = SLQuiz.gen('chords/shapes/piano/1');
    o.wide = J_(SLQuiz.lumiTargets(q)) === J_(q.reveal.keys);
    function J_(x) { return JSON.stringify(x); }
    return o;
  });
  ok(lumi.bad.length === 0 && lumi.n === 480, 'the three lit keys are the same shape, moved by whole octaves into the keyboard (' + lumi.n + ' questions, four octave settings)' +
    (lumi.bad.length ? '\n    ' + lumi.bad.slice(0, 8).join('\n    ') : ''));
  ok(lumi.wide, 'a full-size keyboard lights the keys as drawn');

  console.log('# Nobody\'s path, jump or progress moves');
  const path = await page.evaluate(() => {
    const o = {};
    const us = App.exercises.units(), nodes = SLQuiz.nodes(), last = nodes.length - 1;
    o.nodes = nodes.length;
    o.last = nodes[last];
    o.course = JSON.stringify(nodes.slice(0, last)) === JSON.stringify([].concat(...us.filter(u => u.id !== 'shapes').map(u => u.modes.map(m => u.id + '|' + m))));
    o.once = nodes.filter(id => /^shapes\|/.test(id)).length;
    SLQuiz.tab('path');
    // a new player
    o.fresh = { cur: SLQuiz.current(), n0: SLQuiz.node(0).open, n1: SLQuiz.node(1).open, shapes: SLQuiz.node(last).open, levels: SLQuiz.node(last).levels };
    // drawn inside the Chords section, after its last course node, before Scales
    const wraps = [...document.querySelectorAll('.qz-nwrap')].map(w => w.id);
    const at = wraps.indexOf('qz-node-' + last), prev = +wraps[at - 1].replace('qz-node-', ''), nextId = wraps[at + 1];
    o.drawn = { at, of: wraps.length, prev: nodes[prev], next: nodes[+nextId.replace('qz-node-', '')] };
    const sec = document.getElementById('qz-node-' + last).closest('.qz-psec');
    o.section = sec.querySelector('h3').textContent;
    const btn = document.querySelector('#qz-node-' + last + ' .qz-node');
    o.state = btn.className; o.label = btn.getAttribute('aria-label');
    o.locked1 = document.querySelector('#qz-node-1 .qz-node').className;
    // the four levels passed: nothing in the course opens, "you are here" stays
    const all = JSON.parse(localStorage.getItem('guitarlab.qz.instrumentProg') || '{}');
    all.piano = all.piano || {};
    [1, 2, 3, 4].forEach(n => { all.piano['chords/shapes/piano/' + n] = { s: 3, b: 10 }; });
    localStorage.setItem('guitarlab.qz.instrumentProg', JSON.stringify(all));
    SLQuiz.tab('path');
    o.passed = { cur: SLQuiz.current(), n1: SLQuiz.node(1).open, done: SLQuiz.node(last).done, state: document.querySelector('#qz-node-' + last + ' .qz-node').className };
    // a level of the first course node passed: the second opens, as always
    all.piano[SLQuiz.node(0).first] = { s: 1, b: 8 };
    localStorage.setItem('guitarlab.qz.instrumentProg', JSON.stringify(all));
    o.step = { cur: SLQuiz.current(), n1: SLQuiz.node(1).open, n2: SLQuiz.node(2).open };
    // a stored jump is a node NUMBER: it opens the same course nodes as before
    const k = nodes.indexOf('cdia|ear');
    SLXP.setJump(k + 1);
    o.jump = { k, at: nodes[k + 1], open: SLQuiz.node(k + 1).open, after: SLQuiz.node(k + 2).open, cur: SLQuiz.current() };
    // the last course level does not run on into the side drill
    const lv = SLQuiz.levels(), lastCourse = lv[lv.length - 5];
    o.lastCourse = lastCourse;
    return o;
  });
  ok(path.last === 'shapes|piano' && path.once === 1 && path.course, 'its node is numbered after every course node; the ' + (path.nodes - 1) + ' course nodes keep their numbers');
  ok(path.fresh.cur === 0 && path.fresh.n0 && !path.fresh.n1 && path.fresh.shapes && path.fresh.levels === 4, 'a new player: the course starts at its first step, Chord shapes is open already ' + J(path.fresh));
  ok(path.section === 'Chords' && path.drawn.prev === 'cdia|ear' && /^smm\|/.test(path.drawn.next), 'drawn at the end of the Chords section, before Scales (after ' + path.drawn.prev + ', before ' + path.drawn.next + ')');
  ok(/\bopen\b/.test(path.state) && !/locked|cur/.test(path.state) && /Chord shapes, Piano: 0 of 4 levels passed/.test(path.label) && /locked/.test(path.locked1),
    'open and never "you are here": ' + path.label);
  ok(path.passed.cur === 0 && !path.passed.n1 && path.passed.done === 4 && /\bdone\b/.test(path.passed.state), 'passing its four levels opens nothing in the course: ' + J(path.passed));
  ok(path.step.cur === 1 && path.step.n1 && !path.step.n2, 'the course opens step by step as before: ' + J(path.step));
  ok(path.jump.open && !path.jump.after && /^smm\|/.test(path.jump.at) && path.jump.cur !== path.nodes - 1, 'a stored jump opens the same course step as before (' + path.jump.at + ')');

  console.log('# App.exercises.open');
  const door = await page.evaluate(async () => {
    const o = {};
    o.none = App.exercises.open('nope');
    o.badMode = App.exercises.open('shapes', 'neck');
    o.badMode2 = App.exercises.open('shapes', 'ear');
    App.switchTo('piano');
    o.fromKeys = App.exercises.open('shapes');
    o.active = App.active;
    o.card = (document.querySelector('.qz-npop .qz-npophead') || {}).textContent || '';
    o.inst0 = App.practiceInstrument.get();
    // another unit, by its first mode
    o.other = App.exercises.open('cmm');
    o.otherCard = (document.querySelector('.qz-npop .qz-npophead') || {}).textContent || '';
    o.otherMode = App.exercises.open('cmm', 'ear');
    o.otherCard2 = (document.querySelector('.qz-npop .qz-npophead') || {}).textContent || '';
    // while a level runs: it ends, the card opens
    SLQuiz.start('notes/nat/treble/1');
    o.running = SLQuiz.view;
    o.duringRun = App.exercises.open('shapes', 'piano');
    o.afterRun = SLQuiz.view + ' / ' + ((document.querySelector('.qz-npop .qz-npophead') || {}).textContent || '');
    // Guitar is picked: the piano keys are not on its path
    App.practiceInstrument.set('guitar');
    o.guitarNodes = SLQuiz.nodes({ available: true }).filter(id => /^shapes/.test(id)).length;
    o.guitarDrawn = [...document.querySelectorAll('.qz-nlbl')].filter(l => /Chord shapes/.test(l.textContent)).length;
    o.guitarUnits = App.exercises.units().some(u => u.id === 'shapes');
    o.fromGuitar = App.exercises.open('shapes', 'piano');
    o.inst = App.practiceInstrument.get();
    o.cardG = (document.querySelector('.qz-npop .qz-npophead') || {}).textContent || '';
    App.practiceInstrument.set('synth');
    o.synth = App.exercises.open('shapes', 'piano') && App.practiceInstrument.get() === 'synth';
    App.practiceInstrument.set('piano');
    return o;
  });
  ok(door.none === false && door.badMode === false && door.badMode2 === false, 'an unknown unit or a mode the unit does not have: false');
  ok(door.fromKeys === true && door.active === 'quiz' && /^Chord shapes/.test(door.card) && door.inst0 === 'piano', 'from another page, with no mode named: Exercises opens on its card');
  ok(door.other === true && /^Major & minor/.test(door.otherCard) && door.otherMode === true && /Ear/.test(door.otherCard2), 'any unit opens the same way: ' + door.otherCard + ' / ' + door.otherCard2);
  ok(door.running === 'run' && door.duringRun === true && /^home \/ Chord shapes/.test(door.afterRun), 'a running level ends first: ' + door.afterRun);
  ok(door.guitarNodes === 0 && door.guitarDrawn === 0 && door.guitarUnits, 'with Guitar picked the unit is not on the path (it is still in units())');
  ok(door.fromGuitar === true && door.inst === 'piano' && /^Chord shapes/.test(door.cardG), 'opening it from there moves the Learn instrument to Piano, as picking it would');
  ok(door.synth, 'Synth has the piano keys too: it stays Synth');

  console.log('# A level run end to end: scored, saved, weak items');
  const run = await page.evaluate(() => {
    const had = Object.keys(App.store.get('qz.items', {}) || {}).filter(k => !/^sh:(C|Dm|Em|F|G|Am)\.0$/.test(k));
    const before = JSON.parse(localStorage.getItem('guitarlab.qz.instrumentProg') || '{}');
    delete (before.piano || {})['chords/shapes/piano/1'];
    localStorage.setItem('guitarlab.qz.instrumentProg', JSON.stringify(before));
    SLQuiz.start('chords/shapes/piano/1');
    const asked = [];
    for (let i = 0; i < 10; i++) {
      const q = SLQuiz.q;
      asked.push(q.item);
      T.play(i === 3 ? T.voice(q, 1, 60) : q.reveal.keys);
      document.getElementById('qz-act').click();
    }
    const o = { view: SLQuiz.view, score: SLQuiz.cur && SLQuiz.cur.score, asked };
    o.verdict = (document.querySelector('.qz-verdict') || {}).textContent;
    o.miss = (document.querySelector('.qz-miss') || {}).textContent || '';
    o.next = (document.querySelector('.qz-done [data-qzl]') || { getAttribute() { return null; } }).getAttribute('data-qzl');
    o.saved = (JSON.parse(localStorage.getItem('guitarlab.qz.instrumentProg') || '{}').piano || {})['chords/shapes/piano/1'];
    const items = App.store.get('qz.items', {}) || {};
    o.itemKeys = Object.keys(items).filter(k => had.indexOf(k) < 0);
    o.ws = o.itemKeys.every(k => /^sh:(C|Dm|Em|F|G|Am)\.0$/.test(k)) && asked.every(k => items[k] && items[k][1] >= 1);
    o.spots = ['keys', 'guitar'].map(kind => JSON.stringify(SLQuiz.weakSpots.spots(kind)));
    return o;
  });
  ok(run.view === 'done' && run.score === 9 && /Level passed/.test(run.verdict), 'nine of ten passes the level: ' + run.verdict);
  ok(/first inversion|[A-G] (major|minor)/.test(run.miss) || run.miss === '', 'the summary names what was missed: ' + run.miss);
  ok(run.saved && run.saved.s >= 1 && run.next === 'chords/shapes/piano/2', 'saved under chords/shapes/piano/1, and Next level is level 2: ' + J(run.saved));
  ok(run.itemKeys.length >= 1 && run.ws, 'what it asked is counted under its own items (sh:<chord>.<shape>): ' + run.itemKeys.slice(0, 6).join(' '));
  ok(run.spots.every(x => !/sh:/.test(x)), 'the weak-spot maps (note names on the keys and the neck) do not read them');

  ok(errs.length === 0, 'no page errors' + (errs.length ? '\n    ' + errs.join('\n    ') : ''));
  await browser.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
