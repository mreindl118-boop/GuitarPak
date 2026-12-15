// ONE-MINUTE CHORD CHANGES on the Chords page (js/chords.js, card 3). The
// drill came over from the Trainer page in 2.5.1 with the same store keys
// (tr.ccA, tr.ccB, tr.best.<A-B>), so a best score made there shows here.
// Two chords, 60 seconds, every clean switch counted by the big button or
// Space; the best per pair is kept; Reset and leaving the page cancel a run;
// while a run goes Space counts and never starts the progression player.
// The Friday guitar block of the practice session (Learn > Plan) opens Chords
// with the card in view. The pedal side is in remote-runners.
const { chromium } = require('playwright');
const env = require('./env');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const J = JSON.stringify;
const TRACK = [{ rootPc: 0, quality: 'maj', roman: 'I' }, { rootPc: 7, quality: 'maj', roman: 'V' }];

async function open(browser, seed) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript((seed) => {
    window.__wait = ms => new Promise(r => setTimeout(r, ms));
    window.__q = id => document.getElementById(id);
    window.__txt = id => { const e = document.getElementById(id); return e ? e.textContent.trim() : null; };
    window.__get = k => { const v = localStorage.getItem('guitarlab.' + k); try { return v == null ? null : JSON.parse(v); } catch (e) { return 'unreadable'; } };
    // the card as the player sees it
    window.__card = () => ({ clock: __txt('ch-cc-clock'), num: __txt('ch-cc-num'), result: __txt('ch-cc-result'), best: __txt('ch-cc-best'),
      count: !__q('ch-cc-count').disabled, start: !__q('ch-cc-start').disabled, pick: !__q('ch-cc-a').disabled && !__q('ch-cc-b').disabled });
    window.__plucks = 0;
    window.addEventListener('DOMContentLoaded', () => { const p = App.pluck; App.pluck = function () { __plucks++; return p.apply(this, arguments); }; });
    if (sessionStorage.getItem('seeded')) return; // once: a reload keeps what the app saved
    sessionStorage.setItem('seeded', '1');
    ['help.seen', 'help.done', 'qz.landed'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
    for (const k in seed) localStorage.setItem('guitarlab.' + k, JSON.stringify(seed[k]));
  }, seed || {});
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(env.URL);
  await page.waitForFunction(() => window.App && App.active);
  await page.waitForTimeout(250);
  return { ctx, page, errs };
}
// run the clock of a going run out: the minute passes in one step
const runOut = page => page.evaluate(async () => {
  const real = Date.now; Date.now = () => real() + 60100;
  await __wait(330); // two ticks of the 150 ms countdown
  Date.now = real;
});

(async () => {
  const browser = await chromium.launch({ executablePath: env.CHROMIUM, args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] });

  console.log('# the card on Chords, first visit');
  let { ctx, page, errs } = await open(browser, { 'ch.track': TRACK });
  const first = await page.evaluate(async () => {
    App.switchTo('chords'); await __wait(250);
    const opts = id => Array.from(__q(id).options).map(o => o.value);
    return { cards: Array.from(document.querySelectorAll('#panel-chords .card > h2')).map(h => h.textContent.trim()),
      a: opts('ch-cc-a'), b: opts('ch-cc-b'), pair: [__q('ch-cc-a').value, __q('ch-cc-b').value], card: __card(), track: document.querySelectorAll('#ch-track .ch-bar').length,
      trainer: !!document.getElementById('panel-trainer') };
  });
  ok(first.cards.join('|') === 'Chord explorer|Progression player|One-minute chord changes' && !first.trainer, 'Chords has the card as its third; there is no Trainer page: ' + J(first.cards));
  ok(first.a.length === 15 && first.a.join() === first.b.join() && first.a.slice(0, 6).join() === 'C,A,G,E,D,F', 'both pickers list the 15 open chords: ' + first.a.join(' '));
  ok(first.pair.join() === 'C,G', 'a first visit starts on C and G');
  ok(first.card.clock === '60' && first.card.num === '0' && first.card.best === 'Best: —' && !first.card.count && first.card.start && first.card.pick && first.card.result === '',
    'at rest: 60 s, 0 changes, no best yet, +1 locked, Start and the pickers open: ' + J(first.card));

  console.log('# a run: Start, count by button and Space, the minute runs out');
  await page.click('#ch-cc-start');
  const going = await page.evaluate(() => ({ card: __card(), wake: App.wake.held() }));
  ok(Number(going.card.clock) >= 59 && going.card.count && !going.card.start && !going.card.pick, 'Start: the clock runs, +1 opens, Start and the pickers lock: ' + J(going.card));
  ok(going.wake.includes('ch-cc'), 'the screen is kept awake during a run: ' + J(going.wake));
  // Space right after Start: the Start button was just pressed (and is locked now)
  await page.keyboard.press('Space');
  ok((await page.evaluate(() => __txt('ch-cc-num'))) === '1', 'Space right after Start counts the first change');
  await page.click('#ch-cc-count');
  // and with the +1 button itself focused: one press is one change, not two
  await page.keyboard.press('Space');
  const counted = await page.evaluate(async () => {
    const o = { num: __txt('ch-cc-num') };
    // a held Space key repeats: one press is one change
    document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', repeat: true, bubbles: true, cancelable: true }));
    await __wait(30);
    o.held = __txt('ch-cc-num'); o.play = __txt('ch-play'); o.scroll = window.scrollY;
    return o;
  });
  ok(counted.num === '3', 'Space, a tap on +1 and Space again make 3 changes: ' + counted.num);
  ok(counted.held === '3', 'a held Space key counts once: ' + counted.held);
  ok(/^Play/.test(counted.play), 'Space did not start the progression player during the run (its button reads "' + counted.play + '")');
  await runOut(page);
  const done = await page.evaluate(() => ({ card: __card(), best: __get('tr.best.C-G'), plucks: __plucks, wake: App.wake.held() }));
  ok(done.card.clock === '0' && done.card.result === '3 changes per minute — new best!' && done.card.best === 'Best: 3', 'time up: the result and a new best show: ' + J(done.card));
  ok(done.best === 3, 'the best is saved for the pair (tr.best.C-G = ' + J(done.best) + ')');
  ok(done.plucks === 2, 'a two-note chime marks the end: ' + done.plucks);
  ok(!done.card.count && done.card.start && done.card.pick && !done.wake.includes('ch-cc'), 'after the run: +1 locked, Start and the pickers open, the screen may sleep again');
  await page.keyboard.press('Space'); await page.waitForTimeout(120);
  const after = await page.evaluate(() => ({ num: __txt('ch-cc-num'), play: __txt('ch-play') }));
  ok(after.num === '3' && /^Stop/.test(after.play), 'with no run going Space is the progression player\'s again (it reads "' + after.play + '"), the count stays: ' + after.num);
  await page.keyboard.press('Space'); await page.waitForTimeout(120);

  console.log('# a best only moves up');
  await page.click('#ch-cc-start'); await page.click('#ch-cc-count');
  await runOut(page);
  const lower = await page.evaluate(() => ({ result: __txt('ch-cc-result'), best: __txt('ch-cc-best'), stored: __get('tr.best.C-G') }));
  ok(lower.result === '1 changes per minute' && lower.best === 'Best: 3' && lower.stored === 3, 'a lower score is shown and the best stays: ' + J(lower));
  await page.selectOption('#ch-cc-a', 'Am'); await page.selectOption('#ch-cc-b', 'F');
  await page.click('#ch-cc-start');
  await runOut(page);
  const zero = await page.evaluate(() => ({ result: __txt('ch-cc-result'), best: __txt('ch-cc-best'), stored: __get('tr.best.Am-F') }));
  ok(zero.result === '0 changes per minute' && zero.best === 'Best: —' && zero.stored === null, 'a run with no change sets no best: ' + J(zero));

  console.log('# one best per pair, either way round; the pair is remembered');
  await page.selectOption('#ch-cc-a', 'G'); await page.selectOption('#ch-cc-b', 'C');
  const swapped = await page.evaluate(() => ({ best: __txt('ch-cc-best'), a: __get('tr.ccA'), b: __get('tr.ccB') }));
  ok(swapped.best === 'Best: 3', 'G then C is the same pair as C then G: ' + swapped.best);
  ok(swapped.a === 'G' && swapped.b === 'C', 'the pair is saved (tr.ccA, tr.ccB): ' + J([swapped.a, swapped.b]));
  await page.reload();
  await page.waitForFunction(() => window.App && App.active);
  await page.evaluate(async () => { App.switchTo('chords'); await __wait(250); });
  const back = await page.evaluate(() => ({ pair: [__q('ch-cc-a').value, __q('ch-cc-b').value], best: __txt('ch-cc-best') }));
  ok(back.pair.join() === 'G,C' && back.best === 'Best: 3', 'after a reload the card opens on the saved pair with its best: ' + J(back));

  console.log('# Reset and leaving the page cancel a run');
  await page.click('#ch-cc-start'); await page.click('#ch-cc-count');
  await page.click('#ch-cc-reset');
  const reset = await page.evaluate(() => ({ card: __card(), stored: __get('tr.best.C-G') }));
  ok(reset.card.result === 'Run cancelled.' && reset.card.clock === '60' && reset.card.num === '0' && reset.card.start && !reset.card.count && reset.stored === 3,
    'Reset: the run is cancelled, nothing is scored: ' + J(reset.card));
  await page.click('#ch-cc-reset');
  ok((await page.evaluate(() => __txt('ch-cc-result'))) === '', 'Reset with no run going just clears the line');
  await page.click('#ch-cc-start'); await page.click('#ch-cc-count');
  const left = await page.evaluate(async () => {
    App.switchTo('piano'); await __wait(200);
    const o = { wake: App.wake.held() };
    App.switchTo('chords'); await __wait(200);
    o.card = __card();
    const real = Date.now; Date.now = () => real() + 60100; await __wait(330); Date.now = real;
    o.later = __card(); o.stored = __get('tr.best.C-G'); o.plucks = __plucks;
    return o;
  });
  ok(!left.wake.includes('ch-cc') && left.card.result === 'Run cancelled.' && left.card.start && left.card.clock === '60', 'another page cancels the run: ' + J(left.card));
  ok(left.later.clock === '60' && left.stored === 3 && left.plucks === 0, 'and a minute later nothing finishes or chimes: ' + J([left.later.clock, left.stored, left.plucks]));
  ok(errs.length === 0, 'no page error' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await ctx.close();

  console.log('# a best score made on the Trainer page shows here');
  ({ ctx, page, errs } = await open(browser, { 'tr.ccA': 'Em', 'tr.ccB': 'D', 'tr.best.D-Em': 42, 'tr.best.C-G': 30 }));
  const old = await page.evaluate(async () => {
    App.switchTo('chords'); await __wait(250);
    const o = { pair: [__q('ch-cc-a').value, __q('ch-cc-b').value], best: __txt('ch-cc-best') };
    const a = __q('ch-cc-a'), b = __q('ch-cc-b');
    a.value = 'C'; a.dispatchEvent(new Event('change')); b.value = 'G'; b.dispatchEvent(new Event('change'));
    o.cg = __txt('ch-cc-best');
    return o;
  });
  ok(old.pair.join() === 'Em,D' && old.best === 'Best: 42' && old.cg === 'Best: 30', 'the saved pair and both old best scores are read: ' + J(old));
  await page.evaluate(() => { localStorage.setItem('guitarlab.tr.ccA', JSON.stringify('H9')); });
  await page.reload();
  await page.waitForFunction(() => window.App && App.active);
  const odd = await page.evaluate(async () => { App.switchTo('chords'); await __wait(250); return [__q('ch-cc-a').value, __q('ch-cc-b').value]; });
  ok(odd.join() === 'C,G', 'a saved chord the list does not have falls back to C: ' + J(odd));

  console.log('# the practice session\'s Friday guitar block opens on the card');
  const block = await page.evaluate(async () => {
    const P = App.practiceSession, o = {};
    P._weekday(5); P.setPicks(['guitar']); P.setLength(22);
    App.switchTo('practiceplan'); await __wait(250);
    const all = []; P.state().parts.forEach(p => p.blocks.forEach(b => all.push(b)));
    const b = all.find(x => /One-minute changes/.test(x.title));
    o.block = b ? [b.title, b.page, b.area] : null;
    if (!b) return o;
    window.scrollTo(0, 0);
    o.started = P.start(b.uid); await __wait(350);
    const r = __q('ch-cc-card').getBoundingClientRect(), t = document.getElementById('app-toast');
    o.page = App.active; o.inView = r.top >= 0 && r.bottom <= window.innerHeight; o.rect = [Math.round(r.top), Math.round(r.bottom), window.innerHeight];
    o.toast = t && !t.hidden ? t.textContent : '';
    P.cancel();
    return o;
  });
  ok(block.block && block.block[1] === 'chords', 'Friday\'s guitar session has a One-minute changes block on Chords: ' + J(block.block));
  ok(block.started !== false && block.page === 'chords' && block.inView, 'starting it opens Chords with the whole card on screen: ' + J([block.page, block.rect]));
  ok(/One-minute changes: .*Start 60 s/.test(block.toast), 'and its hint names the button to press: "' + block.toast + '"');
  ok(errs.length === 0, 'no page error' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await ctx.close();

  await browser.close();
  console.log(fails ? '\nFAILED: ' + fails : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
