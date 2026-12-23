// Scale degrees in your key (2.8.7): the Circle page's ear quiz moved into
// Exercises > Scales > Scale degrees > Ear as level 3, "In your key".
//   - the level is APPENDED: levels 1 and 2 keep their ids and their saved progress
//   - questions follow the app key (fb.root + fb.scale, any scale: 5 to 7 answers):
//     the root (E3..D#4) at 0 s, then one scale note at 0.85 s
//   - the answers are squares numbered like the scale, each in its degree color
//     (App.colors.forPitch); right = filled with its color, a wrong pick dashed
//   - the key in the prompt is a door to the one key menu; a key change re-asks
//     an open question in the new key (nothing graded); new colors repaint
//   - a finished level is saved like every other level
//   - the Circle keeps the circle, circle practice and the key guide, and no ear quiz
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const env = require('./env');
const URL = env.URL;
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const LID = 'scales/sdeg/ear/3';

async function newPage(browser, seed, viewport) {
  const ctx = await browser.newContext({ viewport: viewport || { width: 1200, height: 900 } });
  await ctx.addInitScript((seed) => {
    localStorage.setItem('guitarlab.help.seen', 'true');
    localStorage.setItem('guitarlab.help.done', 'true');
    localStorage.setItem('guitarlab.qz.landed', 'true');
    for (const k in seed) localStorage.setItem('guitarlab.' + k, JSON.stringify(seed[k]));
  }, seed || {});
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => {
    if (m.type() !== 'error') return;
    const u = (m.location() && m.location().url) || '';
    if (/Failed to load resource/.test(m.text()) && !/127\.0\.0\.1/.test(u)) return; // update check behind the sandbox proxy
    errs.push('console: ' + m.text() + ' @' + u);
  });
  await page.goto(URL);
  await page.waitForFunction(() => window.App && window.SLQuiz && App.active);
  return { ctx, page, errs };
}

(async () => {
  const browser = await chromium.launch({ executablePath: env.CHROMIUM, args: ['--autoplay-policy=no-user-gesture-required'] });

  console.log('# the level: appended, the old two keep their place and their progress');
  const seedProg = { 'scales/sdeg/ear/1': { b: 9, s: 2 }, 'scales/sdeg/ear/2': { b: 8, s: 1 } };
  let { ctx, page, errs } = await newPage(browser, { 'qz.instrumentProg': { piano: seedProg, guitar: seedProg, bass: seedProg, voice: seedProg, synth: seedProg, drums: seedProg, other: seedProg } });
  const lv = await page.evaluate((LID) => {
    const all = SLQuiz.levels({ all: true });
    const ids = all.filter(id => id.indexOf('scales/sdeg/ear/') === 0);
    const ni = SLQuiz.nodes().indexOf('sdeg|ear'), nd = SLQuiz.node(ni);
    const g1 = SLQuiz.gen('scales/sdeg/ear/1'), g2 = SLQuiz.gen('scales/sdeg/ear/2'), g3 = SLQuiz.gen(LID);
    return { ids, node: nd, avail: SLQuiz.levels().indexOf(LID) >= 0,
      g1: [g1.item.slice(0, 3), g1.choices.length], g2: [g2.item.slice(0, 3), g2.choices.length], g3: g3.item.slice(0, 3) };
  }, LID);
  ok(lv.ids.join() === 'scales/sdeg/ear/1,scales/sdeg/ear/2,scales/sdeg/ear/3', 'Scale degrees > Ear has three levels, the new one last: ' + lv.ids.join());
  ok(lv.g1.join() === 'dg:,3' && lv.g2.join() === 'dg:,7' && lv.g3 === 'dk:', 'levels 1 and 2 are the cadence levels as before, level 3 asks in your key: ' + JSON.stringify(lv));
  ok(lv.node && lv.node.levels === 3 && lv.node.done === 2, 'saved progress keeps its place (2 of 3 passed): ' + JSON.stringify(lv.node));
  ok(lv.avail, 'the level is open to the instrument picked (ear training is shared)');

  console.log('# questions follow the app key');
  const keyed = await page.evaluate((LID) => {
    const out = {};
    const KEYS = [[9, 'minorPent', 'A minor pentatonic'], [0, 'major', 'C major'], [3, 'blues', 'E♭ blues'], [6, 'harmonicMinor', 'G♭ harmonic minor'], [4, 'aeolian', 'E natural minor']];
    const flat = new Set([1, 3, 5, 6, 8, 10]);
    const NAMES = { s: ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'], f: ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'] };
    for (const [r, sc, name] of KEYS) {
      App.store.set('fb.root', r); App.store.set('fb.scale', sc);
      const steps = Theory.SCALES[sc].steps, m0 = 52 + ((r - 4) % 12 + 12) % 12, bad = [], seen = {};
      for (let i = 0; i < 120; i++) {
        const q = SLQuiz.gen(LID);
        const st = q.audio[1].m[0] - m0, d = steps.indexOf(st);
        seen[st] = 1;
        if (q.choices.length !== steps.length) bad.push('choices ' + q.choices.length);
        if (q.choices.map(c => c.label).join() !== steps.map((s, i) => String(i + 1)).join()) bad.push('labels ' + q.choices.map(c => c.label).join());
        if (q.audio.length !== 2 || q.audio[0].m.join() !== String(m0) || q.audio[0].at !== 0 || q.audio[1].at !== 0.85) bad.push('audio ' + JSON.stringify(q.audio));
        if (d < 0) bad.push('note not in the scale: +' + st);
        if (q.correct !== String(d + 1)) bad.push('correct ' + q.correct + ' for +' + st);
        if (q.item !== 'dk:' + st) bad.push('item ' + q.item);
        if (q.prompt.indexOf(name + ':') !== 0 || q.keyDoor !== name) bad.push('prompt ' + q.prompt);
        const note = NAMES[flat.has(r) ? 'f' : 's'][(r + st) % 12];
        if (q.explain.indexOf('Degree ' + (d + 1) + ' of ' + name + ' is ' + note) !== 0) bad.push('explain ' + q.explain);
        q.choices.forEach((c, i) => { if (c.color !== App.colors.forPitch(m0 + steps[i])) bad.push('color ' + i); });
        if (!(q.ear && q.auto && q.kind === 'choice')) bad.push('not an ear choice question');
        if (bad.length > 6) break;
      }
      const colors = SLQuiz.gen(LID).choices.map(c => c.color);
      out[name] = { bad, every: Object.keys(seen).length === steps.length, distinct: new Set(colors).size === colors.length, n: steps.length,
        explain3: (() => { for (let i = 0; i < 200; i++) { const q = SLQuiz.gen(LID); if (q.correct === '1') return q.explain; } return ''; })() };
    }
    return out;
  }, LID);
  for (const name in keyed) {
    const k = keyed[name];
    ok(k.bad.length === 0, name + ': ' + k.n + ' answers numbered 1-' + k.n + ', root then note, the right degree, colors from the app' + (k.bad.length ? '\n    ' + k.bad.slice(0, 6).join('\n    ') : ''));
    ok(k.every && k.distinct, name + ': every degree comes up, each answer its own color');
  }
  ok(/is A, the root\.$/.test(keyed['A minor pentatonic'].explain3), 'degree 1 is explained as the root: ' + keyed['A minor pentatonic'].explain3);
  ok(await page.evaluate(() => { App.store.set('fb.root', 0); App.store.set('fb.scale', 'major'); for (let i = 0; i < 200; i++) { const q = SLQuiz.gen('scales/sdeg/ear/3'); if (q.correct === '3') return q.explain === 'Degree 3 of C major is E, a major 3rd above C.'; } return false; }),
    'an interval in plain words: "Degree 3 of C major is E, a major 3rd above C."');

  console.log('# a run: colored squares, the sound, the key door');
  await page.evaluate(() => {
    App.store.set('fb.root', 9); App.store.set('fb.scale', 'minorPent'); App.emit('fb:set', { source: 'test', root: 9, scale: 'minorPent' });
    window.__plays = [];
    const k = App.keys, orig = k.play;
    k.play = function (m, at) { window.__plays.push([m, Math.round((at || 0) * 100) / 100]); return orig.apply(this, arguments); };
    App.switchTo('quiz');
  });
  await page.evaluate((LID) => SLQuiz.start(LID), LID);
  await page.waitForFunction(() => window.__plays.length >= 2, null, { timeout: 5000 }).catch(() => {});
  const run = await page.evaluate(() => {
    const q = SLQuiz.q, wrap = document.querySelector('#qz-ans .qz-choices');
    const btns = [...document.querySelectorAll('#qz-ans .qz-ch')];
    const door = document.querySelector('#qz-q .qz-prompt .qz-keydoor');
    return { deg: !!wrap && wrap.classList.contains('qz-deg'), n: btns.length, want: q.choices.length,
      text: btns.map(b => b.textContent.replace(/^\d(?=\d)/, '')).join(),
      aria: btns.map(b => b.getAttribute('aria-label')).join('|'),
      vars: btns.every((b, i) => b.style.getPropertyValue('--deg-c').trim() === q.choices[i].color),
      border: btns.map(b => getComputedStyle(b).borderTopColor),
      square: btns.every(b => { const r = b.getBoundingClientRect(); return Math.abs(r.width - r.height) < 2 && r.width >= 56; }),
      oneRow: new Set(btns.map(b => Math.round(b.getBoundingClientRect().top))).size === 1,
      ear: !!document.querySelector('#qz-vis .qz-earbtn'),
      door: door ? { text: door.textContent, link: door.hasAttribute('data-keylink'), cls: door.classList.contains('key-link') } : null,
      plays: window.__plays.slice(0, 2), m0: q.audio[0].m[0], note: q.audio[1].m[0],
      tag: (document.querySelector('.qz-lvltag') || {}).textContent };
  });
  ok(run.deg && run.n === run.want && run.n === 5, 'A minor pentatonic: 5 answer squares in the colored row: ' + JSON.stringify([run.deg, run.n]));
  ok(run.aria === 'Degree 1|Degree 2|Degree 3|Degree 4|Degree 5', 'each square is read out as "Degree N": ' + run.aria);
  ok(run.vars && new Set(run.border).size === 5, 'each square wears its own degree color: ' + run.border.join(' '));
  ok(run.square && run.oneRow, 'squares of at least 56 px, one row on a wide screen');
  ok(run.ear, 'the big play button is there (an ear question)');
  ok(run.plays.length === 2 && run.plays[0][0] === run.m0 && run.plays[1][0] === run.note && run.plays[1][1] - run.plays[0][1] === 0.85,
    'it plays the root, then the note 0.85 s later, on the Exercises sound: ' + JSON.stringify(run.plays));
  ok(run.door && run.door.text === 'A minor pentatonic' && run.door.link && run.door.cls, 'the key in the question is a door to the key menu: ' + JSON.stringify(run.door));
  ok(/Ear training · Level 3/.test(run.tag || ''), 'the run says Level 3: ' + run.tag);
  await page.click('#qz-q .qz-keydoor');
  await page.waitForTimeout(150);
  ok(await page.evaluate(() => document.documentElement.classList.contains('ctx-open')), 'tapping the key opens the one key menu');

  console.log('# a key change re-asks the open question in the new key, nothing graded');
  const before = await page.evaluate(() => ({ res: SLQuiz.cur.res.length, count: document.getElementById('qz-count').textContent }));
  await page.selectOption('#cx-scale', 'major');
  await page.selectOption('#cx-root', '0');
  await page.waitForTimeout(200);
  const after = await page.evaluate(() => ({ key: SLQuiz.q.appKey, n: document.querySelectorAll('#qz-ans .qz-ch').length, res: SLQuiz.cur.res.length,
    count: document.getElementById('qz-count').textContent, door: document.querySelector('#qz-q .qz-keydoor').textContent }));
  ok(after.key.root === 0 && after.key.scale === 'major' && after.n === 7 && after.door === 'C major', 'the question is now in C major with 7 squares: ' + JSON.stringify(after));
  ok(after.res === before.res && after.count === before.count, 'nothing was graded by the key change: ' + JSON.stringify([before, after]));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);

  console.log('# answers: the right one fills with its color, a wrong pick is dashed');
  const right = await page.evaluate(() => {
    const q = SLQuiz.q; SLQuiz.pick(q.correct);
    const b = document.querySelector('#qz-ans [data-qzc="' + q.correct + '"]');
    b.getAnimations().forEach(a => a.finish()); // the colors fade in (.15 s): read where they end
    const cs = getComputedStyle(b);
    const fb = document.getElementById('qz-fb');
    return { ok: b.classList.contains('ok'), bg: cs.backgroundColor, border: cs.borderTopColor, fb: fb.className, text: fb.textContent };
  });
  ok(right.ok && right.bg === right.border, 'the right square fills with its own color: ' + JSON.stringify(right));
  ok(/ok/.test(right.fb) && /^Correct\. Degree \d of C major is /.test(right.text), 'feedback names the degree, the note and the interval: ' + right.text);
  // a key change after the answer leaves that question alone
  const kept = await page.evaluate(async () => {
    const q = SLQuiz.q;
    App.store.set('fb.root', 2); App.emit('fb:set', { source: 'test', root: 2 });
    await new Promise(r => setTimeout(r, 50));
    return SLQuiz.q === q;
  });
  ok(kept, 'an answered question is not replaced by a key change');
  await page.evaluate(() => { App.store.set('fb.root', 0); App.emit('fb:set', { source: 'test', root: 0 }); document.getElementById('qz-act').click(); });
  await page.waitForTimeout(100);
  const wrong = await page.evaluate(() => {
    const q = SLQuiz.q, bad = q.choices.find(c => c.id !== q.correct).id;
    SLQuiz.pick(bad);
    const b = document.querySelector('#qz-ans [data-qzc="' + bad + '"]'), r = document.querySelector('#qz-ans [data-qzc="' + q.correct + '"]');
    [b, r].forEach(x => x.getAnimations().forEach(a => a.finish()));
    return { bad: b.classList.contains('bad'), style: getComputedStyle(b).borderTopStyle, right: r.classList.contains('ok'),
      fill: getComputedStyle(r).backgroundColor === getComputedStyle(r).borderTopColor, text: document.getElementById('qz-fb').textContent };
  });
  ok(wrong.bad && wrong.style === 'dashed' && wrong.right && wrong.fill, 'a wrong pick is dashed, the right one shown filled: ' + JSON.stringify(wrong));
  ok(/^You chose \d\. Degree \d of C major is /.test(wrong.text), 'a miss says what you chose and what it was: ' + wrong.text);

  console.log('# new note colors repaint the open question');
  const recol = await page.evaluate(async () => {
    document.getElementById('qz-act').click();
    await new Promise(r => setTimeout(r, 50));
    const q = SLQuiz.q, btn = () => document.querySelector('#qz-ans .qz-ch:nth-child(2)').style.getPropertyValue('--deg-c').trim();
    const a = btn();
    App.colors.setMode('note');
    const b = btn(), want = App.colors.forPitch(q.audio[0].m[0] + q.choices[1].st);
    App.colors.setMode('interval');
    return { a, b, want, back: btn() };
  });
  ok(recol.a !== recol.b && recol.b === recol.want && recol.back === recol.a, 'Note colors / Interval colors repaint the squares in place: ' + JSON.stringify(recol));

  console.log('# light theme: the numbers are deepened to read on white');
  const light = await page.evaluate(() => {
    document.documentElement.setAttribute('data-theme', 'light');
    const b = document.querySelector('#qz-ans .qz-ch'), cs = getComputedStyle(b);
    const res = { color: cs.color, border: cs.borderTopColor };
    document.documentElement.removeAttribute('data-theme');
    return res;
  });
  ok(light.color !== light.border, 'light theme: the number is darker than its border: ' + JSON.stringify(light));

  console.log('# a finished level is saved like every other level');
  const fin = await page.evaluate(async (LID) => {
    SLQuiz.start(LID);
    for (let i = 0; i < 10; i++) {
      await new Promise(r => setTimeout(r, 30));
      SLQuiz.pick(SLQuiz.q.correct);
      if (i < 9) document.getElementById('qz-act').click();
    }
    await new Promise(r => setTimeout(r, 1400));
    if (SLQuiz.view === 'run') document.getElementById('qz-act').click();
    await new Promise(r => setTimeout(r, 100));
    const all = App.store.get('qz.instrumentProg', {}), inst = SLQuiz.cur.instrument;
    return { view: SLQuiz.view, saved: all[inst] && all[inst][LID], inst, node: SLQuiz.node(SLQuiz.nodes().indexOf('sdeg|ear')) };
  }, LID);
  ok(fin.view === 'done' && fin.saved && fin.saved.b === 10 && fin.saved.s === 3, 'ten right answers: done, saved with 3 stars: ' + JSON.stringify(fin));
  ok(fin.node.done === 3, 'the node ring is full (3 of 3)');
  ok(errs.length === 0, 'no page errors' + (errs.length ? '\n    ' + errs.join('\n    ') : ''));
  await ctx.close();

  console.log('# a phone: the squares wrap and stay on screen');
  ({ ctx, page, errs } = await newPage(browser, { 'fb.root': 0, 'fb.scale': 'major' }, { width: 360, height: 740 }));
  const phone = await page.evaluate(async (LID) => {
    App.switchTo('quiz'); SLQuiz.start(LID);
    await new Promise(r => setTimeout(r, 100));
    const btns = [...document.querySelectorAll('#qz-ans .qz-ch')];
    return { n: btns.length, rows: new Set(btns.map(b => Math.round(b.getBoundingClientRect().top))).size,
      inside: btns.every(b => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; }),
      scrollX: document.documentElement.scrollWidth <= innerWidth };
  }, LID);
  ok(phone.n === 7 && phone.rows <= 2 && phone.inside && phone.scrollX, '360 px wide: 7 squares in at most 2 rows, nothing off the side: ' + JSON.stringify(phone));
  ok(errs.length === 0, 'no page errors (phone)' + (errs.length ? '\n    ' + errs.join('\n    ') : ''));
  await ctx.close();

  console.log('# the Circle keeps the circle and the key guide, and no ear quiz');
  ({ ctx, page, errs } = await newPage(browser, { 'fb.root': 9, 'fb.scale': 'minorPent' }));
  const circle = await page.evaluate(async () => {
    App.switchTo('theory');
    await new Promise(r => setTimeout(r, 100));
    const p = document.getElementById('panel-theory');
    const h2 = [...p.querySelectorAll('.card h2')].map(h => h.textContent);
    const gone = ['th-qplay', 'th-qbtns', 'th-qnext', 'th-qstreak', 'th-qfeedback'].filter(id => document.getElementById(id));
    const keep = ['th-circle', 'th-cp-go', 'th-notes', 'th-chords', 'th-related', 'th-open-chords', 'th-practice'].filter(id => !document.getElementById(id));
    const cards = p.querySelectorAll('.card').length;
    p.querySelector('[data-th-maj="7"]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await new Promise(r => setTimeout(r, 50));
    return { h2, gone, keep, cards, key: [App.store.get('fb.root'), App.store.get('fb.scale')],
      notes: document.querySelectorAll('#th-notes .th-note').length, title: document.getElementById('th-guide-title').textContent };
  });
  ok(circle.gone.length === 0 && !circle.h2.some(t => /ear/i.test(t)), 'the ear quiz card is gone: ' + JSON.stringify(circle.h2));
  ok(circle.keep.length === 0 && circle.cards === 2, 'the circle, circle practice and the key guide stay (2 cards)' + (circle.keep.length ? ': missing ' + circle.keep.join() : ''));
  ok(circle.key[0] === 7 && circle.key[1] === 'major' && circle.notes === 7 && /^G/.test(circle.title), 'tapping G on the circle still moves the app key and the guide: ' + JSON.stringify(circle));
  ok(errs.length === 0, 'no page errors (Circle)' + (errs.length ? '\n    ' + errs.join('\n    ') : ''));
  await ctx.close();

  console.log('# the Circle tour and the code point to the new place');
  const root = path.join(__dirname, '..');
  const help = fs.readFileSync(path.join(root, 'js/help.js'), 'utf8');
  const th = fs.readFileSync(path.join(root, 'js/theorytab.js'), 'utf8');
  ok(/Exercises › Scale degrees › In your key/.test(help) && !/an ear quiz for scale degrees/.test(help), 'the Circle tour names Exercises › Scale degrees › In your key');
  ok(!/quizNew|quizAnswer|renderQuizButtons|th-qbtn|degColor/.test(th), 'no quiz code left in js/theorytab.js');

  await browser.close();
  console.log(fails ? '\nFAILED: ' + fails : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
