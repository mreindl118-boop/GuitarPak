// THE FADERS OF THE MODX WAVE PAGE (3.2; js/modxwave.js "the faders", SLModxPaint.mini; docs/MODX-WAVE.md "The faders"):
// EQ, filter, filter envelope, envelope and Portamento, on a made-up MODX (tests/fake-modx.js) with a real mouse, real keys
// and a real finger, and through the MODX Wave app (tests/fake-modxwave.js).
// Checks: every fader moves its own setting and nothing else, one pull = one Undo; a click beside the knob goes there and
// keeps the Parts apart; put back by right-click, a double tap and Delete; a wheel only after a press; one Part has an EQ of
// its own; Portamento is off at the bottom and comes on above it; Compare; the dots on the wave and the faders belong
// together; what a fader does is said in sight, with a tick when the MODX has it; a finger takes only the knob; in the Room
// and over the keys nothing lies on anything.
const { run, ok, open, ready, val, vals, mid, frame, drag, text, log, at, J } = require('./modxwave-kit');
const app = require('./fake-modxwave');
const f = id => '.mw-fader[data-id="' + id + '"]', knob = id => f(id) + ' em', rail = id => f(id) + ' .mw-ftrack';
const WHOLE = ['mainLow', 'mainLowMid', 'mainMid', 'mainHighMid', 'mainHigh'], PART = ['low', 'mid', 'high'];
const BOTH = ['cutoff', 'resonance', 'filterDepth', 'filterAttack', 'filterDecay', 'filterSustain', 'filterRelease', 'attack', 'decay', 'sustain', 'release'];
const hex = n => n.toString(16).padStart(6, '0').replace(/(..)(..)(..)/, '$1 $2 $3');
const box = (p, s) => p.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top, h: r.height, b: r.bottom }; }, s);
// a point on a fader's line: 0 = the bottom, 1 = the top
const on = async (p, id, u) => { const r = await box(p, rail(id)); return { x: r.x, y: r.b - u * r.h }; };
const read = (p, id) => p.evaluate(s => { const n = document.querySelector(s); return { b: n.querySelector('b').textContent, t: n.getAttribute('aria-valuetext'), at: +n.style.getPropertyValue('--mw-p') }; }, f(id));

async function mouse(b) {
  const p = await open(b, { context: { viewport: { width: 1380, height: 900 } } }); let v, l, r, t; await ready(p); await p.waitForTimeout(150);

  console.log('# what is there');
  t = await p.evaluate(() => ({ heads: [...document.querySelectorAll('.mw-fgroup h2')].map(e => e.textContent), names: [...document.querySelectorAll('.mw-fgroup')].map(g => [...g.querySelectorAll('.mw-fader')].filter(e => e.offsetParent).map(e => e.lastElementChild.textContent).join(' ')), end: document.getElementById('mw-faders').getBoundingClientRect().bottom, who: document.getElementById('mw-fwho').offsetParent !== null, lines: [...document.querySelectorAll('.mw-fgroup svg path')].map(e => (e.getAttribute('d') || '').length) }));
  ok(J(t.heads) === J(['Master EQ', 'Filter', 'Filter envelope', 'Envelope', 'Portamento']), 'five groups: ' + t.heads.join(', '));
  ok(J(t.names) === J(['Low Low mid Mid High mid High', 'Cutoff Resonance', 'Depth Attack Decay Sustain Release', 'Attack Decay Sustain Release', 'Time']), 'with the MODX’s own words under the faders');
  ok(t.end <= 900 && !t.who && t.lines.length === 8 && t.lines.every(n => n > 20), 'all of them are in sight beside the wave and the Room, each group with its little picture (' + Math.round(t.end) + ' of 900 px)');

  console.log('# every fader moves its own setting, and nothing else'); await log(p);
  const keysOf = (id, parts) => parts.map(q => hex(at(id, q)).toUpperCase() + '=').concat(parts.map(q => hex(at(id, q)) + '='));
  const only = (l, id, parts) => l.length > 0 && l.every(s => keysOf(id, parts).some(k => s.indexOf(k) === 0));
  const wrong = [];
  for (const id of WHOLE.concat(BOTH)) {
    const parts = WHOLE.includes(id) ? [0] : [1, 2, 3], was = await Promise.all(parts.map(q => val(p, id, q)));
    await p.focus(f(id)); await p.keyboard.press('ArrowUp'); await p.keyboard.press('PageUp'); l = await log(p); const is = await Promise.all(parts.map(q => val(p, id, q)));
    if (!only(l, id, parts) || !is.every((x, i) => x - was[i] === (WHOLE.includes(id) ? 12 : 13))) wrong.push(id + ' ' + was + ' to ' + is + ' ' + l.slice(0, 3));
  }
  ok(!wrong.length, 'the keys turn each of the 16 by one and by twelve: the master EQ once, the rest on every Part that sounds' + (wrong.length ? ': ' + wrong.join('; ') : ''));
  await p.evaluate(() => App.modx.undoAll()); await p.waitForTimeout(400); await log(p);

  console.log('# the mouse');
  const h = (await box(p, rail('cutoff'))).h; let held = await drag(p, knob('cutoff'), 0, -40, { held: () => p.evaluate(() => ({ st: document.getElementById('mw-status').textContent, on: document.querySelector('.mw-fader[data-id="cutoff"]').classList.contains('on'), w: document.querySelector('.mw-w0').textContent, hot: SLModxWave.hot })) });
  v = await vals(p, 'cutoff'); l = await log(p);
  ok(v[0] === v[1] && v[1] === v[2] && Math.abs(v[0] - 64 - 40 * 127 / h) <= 1, 'Cutoff pulled up 40 px: +' + (v[0] - 64) + ' on every Part, as far as the knob went');
  ok(only(l, 'cutoff', [1, 2, 3]), '   and nothing else went out (' + l.length + ' changes)');
  ok(/^Cutoff \+\d+ · More is brighter/.test(held.st) && held.on && held.hot === 0 && held.w !== '', 'while it is held it glows, its dot on the wave too, and the foot says what it does (' + held.st + ')');
  r = await read(p, 'cutoff'); await p.waitForTimeout(500); t = await read(p, 'cutoff'); ok(r.b === '+' + (v[0] - 64) && Math.abs(t.at - v[0] / 127) < 0.01, 'the number over it and the place of the knob are the setting (' + r.b + ')');
  await p.click('#mw-undo'); await p.waitForTimeout(100); ok(J(await vals(p, 'cutoff')) === '[64,64,64]', 'one pull = one Undo');
  await drag(p, knob('resonance'), 0, 500); v = await vals(p, 'resonance'); await drag(p, knob('resonance'), 0, -12); r = await vals(p, 'resonance'); ok(v[0] === 0 && r[0] > 5, 'past its end it stops, and turning round answers at once (' + (v[0] - 64) + ', then ' + (r[0] - 64) + ')');
  await p.keyboard.down('Shift'); await drag(p, knob('release'), 0, -50); await p.keyboard.up('Shift'); v = await vals(p, 'release'); ok(Math.abs(v[0] - 64 - 10 * 127 / h) <= 1, 'Shift = fine: a fifth of the way (+' + (v[0] - 64) + ')');
  await drag(p, knob('mainLow'), 0, -60); v = await val(p, 'mainLow', 0); ok(Math.abs(v - 64 - 60 * 24 / h) <= 1, 'the master EQ has steps of its own, 12 up and 12 down (+' + (v - 64) + ')');

  console.log('# what is said, and where');
  const said = () => p.evaluate(() => { const see = e => { const r = e.getBoundingClientRect(); return getComputedStyle(e).display !== 'none' && r.top >= 0 && r.bottom <= innerHeight; }, a = document.getElementById('mw-told'), b = document.getElementById('mw-status'); return { head: see(a), foot: see(b), same: a.textContent === b.textContent, s: b.textContent, sure: a.classList.contains('sure') && b.classList.contains('sure') && /✓/.test(getComputedStyle(a, '::after').content), bad: b.classList.contains('bad') }; });
  await p.evaluate(() => App.modx.undoAll()); await p.waitForTimeout(300); held = await drag(p, knob('attack'), 0, -30, { held: said }); await p.waitForTimeout(500); t = await said();
  ok(held.head && !held.foot && held.same && /^Attack \+\d+ · How slowly/.test(held.s), 'the foot is out of sight in this window, so it stands beside the sound’s name (' + held.s + ')');
  ok(t.s === held.s && t.sure && !t.bad, 'the MODX has it: a tick comes behind it, and it can still be read');
  await p.evaluate(() => scrollTo(0, 9999)); await p.waitForFunction(() => !document.getElementById('mw').classList.contains('low'), null, { timeout: 3000 }).catch(() => { }); held = await drag(p, knob('attack'), 0, -10, { held: said }); ok(held.foot && !held.head, 'scrolled down to the foot: there, and only there'); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(200);
  await p.evaluate(k => { __modx.opts.keeps = [k]; }, at('decay', 2)); await drag(p, knob('decay'), 0, -30, { rest: 600 }); t = await said(); ok(t.bad && !t.sure && t.s === 'The MODX kept its own value', 'when the MODX does not take it, that is said instead'); await p.evaluate(() => { __modx.opts.keeps = null; App.modx.undoAll(); }); await p.waitForTimeout(300);
  const ring = () => p.evaluate(s => getComputedStyle(document.querySelector(s)).boxShadow !== 'none', f('decay')); await drag(p, knob('decay'), 0, -10); v = await ring(); await p.keyboard.press('ArrowUp'); await p.waitForTimeout(60); ok(!v && await ring(), 'a frame around it only for who uses the keys'); await p.focus(f('cutoff')); await frame(p); ok(await p.evaluate(() => SLModxWave.hot) === 0, '   and its dot on the wave lights up then too');

  console.log('# a click beside the knob, and putting back');
  await p.evaluate(() => { App.modx.undoAll(); }); await p.waitForTimeout(300); await p.evaluate(() => App.modx.put('sustain', 2, 20)); await p.waitForTimeout(450);
  let c = await on(p, 'sustain', 0.8); await p.mouse.click(c.x, c.y); await p.waitForTimeout(80); v = await vals(p, 'sustain');
  ok(v[1] - v[0] === 20 && v[0] === v[2] && Math.abs((v[0] + v[1] + v[2]) / 3 - 0.8 * 127) <= 1.5, 'the fader goes where it was clicked, and the Parts stay as far apart as they were (' + v.map(x => x - 64) + ')');
  await p.click('#mw-undo'); await p.waitForTimeout(80); ok(J(await vals(p, 'sustain')) === '[64,84,64]', '   one Undo'); await p.evaluate(() => App.modx.undoAll()); await p.waitForTimeout(300);
  await drag(p, knob('decay'), 0, -30); c = await mid(p, knob('decay')); await p.mouse.click(c.x, c.y); await p.waitForTimeout(60); ok(await val(p, 'decay', 1) > 64, 'a plain click on the knob changes nothing');
  await p.waitForTimeout(450); c = await mid(p, knob('decay')); await p.mouse.click(c.x, c.y, { button: 'right' }); await p.waitForTimeout(80); ok(J(await vals(p, 'decay')) === '[64,64,64]', 'a right-click puts it back');
  await drag(p, knob('decay'), 0, -30, { rest: 500 }); c = await mid(p, knob('decay')); await p.mouse.dblclick(c.x, c.y); await p.waitForTimeout(80); ok(J(await vals(p, 'decay')) === '[64,64,64]', 'so does a double click');
  await p.focus(f('decay')); await p.keyboard.press('Shift+ArrowDown'); await p.waitForTimeout(40); v = await val(p, 'decay', 1); await p.keyboard.press('Delete'); await p.waitForTimeout(80); ok(v === 56 && await val(p, 'decay', 1) === 64, 'and Delete (Shift and an arrow key = 8)');
  await p.evaluate(() => document.activeElement.blur()); await log(p); c = await mid(p, knob('attack')); await p.mouse.move(c.x, c.y); await p.mouse.wheel(0, -100); await p.waitForTimeout(60); l = await log(p); await p.evaluate(() => scrollTo(0, 0)); await p.focus(f('attack')); c = await mid(p, knob('attack')); await p.mouse.move(c.x, c.y); await p.mouse.wheel(0, -100); await p.waitForTimeout(60);
  ok(l.length === 0 && await val(p, 'attack', 1) === 65, 'a wheel turns only a fader that was pressed before: scrolling the page moves no sound');

  console.log('# the dots on the wave and the faders belong together');
  c = await on(p, 'filterDepth', 0.9); await p.mouse.move(c.x, c.y); await frame(p); t = await p.evaluate(() => SLModxWave.hot); c = await mid(p, '.mw-grip[data-id="resonance"]'); await p.mouse.move(c.x, c.y); await frame(p); r = await p.evaluate(() => [...document.querySelectorAll('.mw-fader.on')].map(e => e.dataset.id));
  ok(t === await p.evaluate(() => +document.querySelector('.mw-grip[data-id="filterDepth"]').dataset.j) && J(r) === '["resonance"]', 'over a fader its dot lights up, over a dot its fader');
  await drag(p, '.mw-grip[data-id="resonance"]', 0, -40, { rest: 600 }); t = await read(p, 'resonance'); ok(t.at > 0.65 && Math.abs(t.at - await val(p, 'resonance', 1) / 127) < 0.01, 'the dot pulled: the fader follows (' + t.b + ')');

  console.log('# one Part alone');
  await p.evaluate(() => { App.modx.undoAll(); SLModxWave.pick(2); }); await p.waitForTimeout(300); await log(p);
  t = await p.evaluate(() => ({ h: document.querySelector('.mw-f-eq h2').textContent, n: [...document.querySelectorAll('.mw-f-eq .mw-fader')].filter(e => e.offsetParent).map(e => e.dataset.id) })); ok(t.h === 'Part EQ' && J(t.n) === J(PART), 'a picked Part: its own EQ with three bands in place of the master’s five');
  await drag(p, knob('low'), 0, -30); await drag(p, knob('cutoff'), 0, 30); l = await log(p); v = [await vals(p, 'low'), await vals(p, 'cutoff')];
  ok(v[0][1] > 64 && v[0][0] === 64 && v[0][2] === 64 && v[1][1] < 64 && v[1][0] === 64 && v[1][2] === 64 && l.every(s => /^31 01 /.test(s)), 'its faders move only that Part (Low ' + (v[0][1] - 64) + ', Cutoff ' + (v[1][1] - 64) + ')');
  await p.evaluate(() => { App.modx.undoAll(); SLModxWave.pick(0); }); await p.waitForTimeout(300); ok(await text(p, '.mw-f-eq h2') === 'Master EQ', 'the whole sound again: the master EQ');

  console.log('# Portamento');
  const time0 = await vals(p, 'glideTime'); t = await read(p, 'glideTime'); ok(t.b === 'Off' && t.at === 0 && t.t === 'Off', 'it is off: the knob lies at the bottom and says so (its time is ' + time0[0] + ')');
  await log(p); await drag(p, knob('glideTime'), 0, -40, { held: async () => { t = await text(p, '#mw-status'); } }); v = [await vals(p, 'glide'), await vals(p, 'glideTime')];
  ok(J(v[0]) === '[1,1,1]' && v[1].every(x => Math.abs(x - 40 * 127 / h) <= 1.5), 'pulled up: it comes on with that time on every Part (' + v[1] + ')'); ok(/^Portamento time \d+ · How slowly they slide/.test(t), '   “' + t + '”');
  await p.click('#mw-undo'); await p.waitForTimeout(100); ok(J(await vals(p, 'glide')) === '[0,0,0]' && J(await vals(p, 'glideTime')) === J(time0) && (await read(p, 'glideTime')).b === 'Off', 'one Undo: off again, and its time is the old one');
  await drag(p, knob('glideTime'), 0, -60, { rest: 600 }); v = await vals(p, 'glideTime'); await drag(p, knob('glideTime'), 0, 90, { held: async () => { t = await text(p, '#mw-status'); } }); ok(J(await vals(p, 'glide')) === '[0,0,0]' && J(await vals(p, 'glideTime')) === J(v) && t === 'Portamento off', 'pulled to the bottom: “' + t + '”, its time stays as it is');
  await p.focus(f('glideTime')); await p.keyboard.press('ArrowUp'); await p.waitForTimeout(60); v = [await val(p, 'glide', 1), await val(p, 'glideTime', 1)]; await p.keyboard.press('ArrowUp'); await p.waitForTimeout(60); v.push(await val(p, 'glideTime', 1)); await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown'); await p.waitForTimeout(60); ok(J(v) === '[1,1,2]' && await val(p, 'glide', 1) === 0, 'the arrow keys go up from off, and back to it');
  c = await on(p, 'glideTime', 0.5); await p.waitForTimeout(450); await p.mouse.click(c.x, c.y); await p.waitForTimeout(80); v = [await val(p, 'glide', 1), await val(p, 'glideTime', 1)]; ok(v[0] === 1 && Math.abs(v[1] - 63) <= 2, 'a click on its line goes there and switches it on (' + v[1] + ')');
  await p.waitForTimeout(600); c = await mid(p, knob('glideTime')); await p.mouse.click(c.x, c.y, { button: 'right' }); await p.waitForTimeout(100); ok(J(await vals(p, 'glide')) === '[0,0,0]' && J(await vals(p, 'glideTime')) === J(time0), 'a right-click: as the sound came');

  console.log('# Compare, and Details');
  await p.evaluate(() => App.modx.undoAll()); await p.waitForTimeout(300); await drag(p, knob('mainHigh'), 0, -50, { rest: 500 }); t = await read(p, 'mainHigh'); await p.click('#mw-compare'); await p.waitForTimeout(600); r = await read(p, 'mainHigh'); await log(p); await drag(p, knob('mainHigh'), 0, -30); l = await log(p);
  ok(/^\+\d/.test(t.b) && r.b === '0' && Math.abs(r.at - 0.5) < 0.01 && l.length === 0 && /Compare/.test(await text(p, '#mw-status')), 'Compare: the faders show the sound before, and hold still'); await p.click('#mw-compare'); await p.waitForTimeout(600); ok((await read(p, 'mainHigh')).b === t.b, '   and come back');
  await p.click('#mw-details'); await p.waitForTimeout(80); ok(await p.evaluate(() => !document.getElementById('mw-faders').offsetParent && document.querySelectorAll('.mw-set').length > 35), 'Details has every setting as a line: the faders make room'); await p.click('#mw-details');
  ok(p.errs.length === 0, 'no errors on the page' + (p.errs.length ? ': ' + p.errs.slice(0, 3).join(' | ') : '')); await p.context().close();
}

// ---------------------------------------------------------------- a finger, on a phone
async function finger(b) {
  const p = await open(b, { context: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } }); let v, l, t; await ready(p); await p.waitForTimeout(150);
  const cdp = await p.context().newCDPSession(p), send = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const touch = async (x, y, dy, rest) => { await send('touchStart', x, y); for (let i = 1; i <= 8 && dy; i++) { await send('touchMove', x, y + dy * i / 8); await p.waitForTimeout(16); } await send('touchEnd'); await p.waitForTimeout(rest === undefined ? 250 : rest); };
  const show = async id => { await p.evaluate(s => document.querySelector(s).scrollIntoView({ block: 'center' }), f(id)); await p.waitForTimeout(350); };
  console.log('# a finger');
  await show('resonance'); await log(p); let y0 = await p.evaluate(() => scrollY), c = await mid(p, knob('resonance')); await touch(c.x, c.y, -40); v = await vals(p, 'resonance'); ok(v[0] > 90 && v[0] === v[2] && Math.abs(await p.evaluate(() => scrollY) - y0) < 2, 'a finger on the knob pulls it, and the page stays (+' + (v[0] - 64) + ')');
  await log(p); const r = await box(p, rail('cutoff')); await touch(r.x, r.b - 4, -90, 500); l = await log(p); t = await p.evaluate(() => scrollY); ok(l.length === 0 && t - y0 > 40, 'beside the knob it scrolls the page and moves nothing (' + Math.round(t - y0) + ' px)');
  await show('cutoff'); c = await on(p, 'cutoff', 0.95); await touch(c.x, c.y, 0); ok((await log(p)).length === 0 && await val(p, 'cutoff', 1) === 64, 'a tap beside it changes nothing either');
  await show('resonance'); c = await mid(p, knob('resonance')); await touch(c.x, c.y, 0, 60); await touch(c.x, c.y, 0); ok(J(await vals(p, 'resonance')) === '[64,64,64]', 'a double tap on the knob puts it back');
  await show('glideTime'); c = await mid(p, knob('glideTime')); await touch(c.x, c.y, -30); ok(await val(p, 'glide', 2) === 1 && await val(p, 'glideTime', 2) > 20, 'Portamento too');
  console.log('# whose faders they are');
  await p.evaluate(() => document.getElementById('mw-fwho').scrollIntoView({ block: 'center' })); await p.waitForTimeout(300); ok(await text(p, '#mw-fwho b') === 'The whole sound' && await p.evaluate(() => document.querySelectorAll('#mw-fwho .mw-chip').length) === 4, 'over them: The whole sound, and a button for every Part');
  const top0 = await p.evaluate(() => document.getElementById('mw-fwho').getBoundingClientRect().top); await p.tap('#mw-fwho .mw-chip[data-pick="3"]'); await p.waitForTimeout(700); t = await p.evaluate(() => ({ b: document.querySelector('#mw-fwho b').textContent, h: document.querySelector('.mw-f-eq h2').textContent, top: document.getElementById('mw-fwho').getBoundingClientRect().top })); ok(/^3\s+Glass Bells$/.test(t.b) && t.h === 'Part EQ' && Math.abs(t.top - top0) < 3, 'a tap picks one, and the page does not jump (' + t.b + ')');
  await p.tap('#mw-fwho .mw-chip[data-pick="0"]'); await p.waitForTimeout(80); ok(await text(p, '#mw-fwho b') === 'The whole sound', 'All = the whole sound again');
  ok(p.errs.length === 0, 'no errors on the page' + (p.errs.length ? ': ' + p.errs.slice(0, 3).join(' | ') : '')); await p.context().close();
}

// ---------------------------------------------------------------- nothing lies on anything: a sound like the owner's, five Parts in the middle
async function roomy(b) {
  const PARTS = [['CFX + FM EP', 125, 0, 91], ['PIANO', 102, 0, 91], ['PIANO', 122, 92, 127], ['PIANO', 100, 92, 127], ['KEYBOARD', 96, 0, 127]].map(q => ({ name: q[0], vol: q[1], pan: 64, rev: 12, lo: q[2], hi: q[3] }));
  console.log('# a crowded sound');
  const size = async q => {
    const p = await open(b, { context: { viewport: { width: q[1], height: q[2] }, hasTouch: q[3], isMobile: q[3], reducedMotion: 'reduce' }, modx: { name: 'Crowded', parts: PARTS } }); await ready(p); await p.waitForFunction(() => document.querySelectorAll('.mw-raw').length > 9, null, { timeout: 30000 }).catch(() => { }); await frame(p);
    const look = () => p.evaluate(() => {
      const R = e => e.getBoundingClientRect(), bad = [], room = R(document.getElementById('mw-room')), balls = [...document.querySelectorAll('.mw-orb')].map(e => { const r = R(e); return { n: e.textContent, x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 }; }), names = [...document.querySelectorAll('.mw-oname')].map(e => { const r = R(e); return { n: e.textContent, l: r.left, r: r.right, t: r.top + 3, b: r.bottom - 3 }; });
      balls.forEach((a, i) => balls.slice(i + 1).forEach(c => { if (Math.hypot(a.x - c.x, a.y - c.y) < a.r + c.r) bad.push('ball ' + a.n + ' on ' + c.n); }));
      names.forEach((a, i) => { names.slice(i + 1).forEach(c => { if (a.l < c.r && c.l < a.r && a.t < c.b && c.t < a.b) bad.push(a.n + ' on ' + c.n); }); balls.forEach((c, j) => { if (Math.hypot(Math.max(a.l - c.x, 0, c.x - a.r), Math.max(a.t - c.y, 0, c.y - a.b)) < c.r - (i === j ? 4 : 1)) bad.push(a.n + ' on ball ' + c.n); }); if (a.l < room.left || a.r > room.right || a.t < room.top || a.b > room.bottom) bad.push(a.n + ' outside'); });
      document.querySelectorAll('.mw-raw').forEach(e => { const g = document.createRange(); g.selectNodeContents(e.lastChild); const t = g.getBoundingClientRect(), r = R(e); if (t.left < r.left || t.right > r.right || t.height > 20) bad.push('“' + e.textContent + '” does not fit its button'); });
      document.querySelectorAll('.mw-fader').forEach(e => { if (!e.offsetParent) return; [e.firstChild, e.lastChild].forEach(n => { const g = document.createRange(); g.selectNodeContents(n); const t = g.getBoundingClientRect(), r = R(e.closest('.mw-fgroup')); if (t.left < r.left || t.right > r.right || t.height > 22) bad.push('“' + n.textContent + '” does not fit'); }); });
      document.querySelectorAll('.mw-frow').forEach(w => { const l = [...w.children].filter(e => e.offsetParent).map(e => { const g = document.createRange(); g.selectNodeContents(e.lastChild); return g.getBoundingClientRect(); }); l.slice(1).forEach((c, i) => { if (c.left < l[i].right + 2) bad.push('two names of faders touch'); }); });
      const bars = [...document.querySelectorAll('.mw-barname')].map(e => ({ t: e.textContent, cut: e.scrollWidth > e.clientWidth, a: e.getAttribute('aria-label') }));
      // an empty page has nothing that lies on anything: all of it has to be there
      const has = balls.length + ' balls, ' + bars.length + ' bars, ' + document.querySelectorAll('.mw-fader').length + ' faders, ' + Math.min(10, document.querySelectorAll('.mw-raw').length) + ' waves'; if (has !== '5 balls, 5 bars, 20 faders, 10 waves') bad.push('not all there: ' + has);
      return { bad, bars, over: document.documentElement.scrollWidth - innerWidth };
    });
    let t = await look(); const all = t.bad.slice();
    for (const s of ['[127,127,127,127,127],[0,0,0,0,0]', '[90,90,90,90,90],[-63,-63,63,63,63]', '[127,110,90,70,50],[5,0,-5,0,5]', '[0,0,0,0,0],[0,0,0,0,0]']) { await p.evaluate(a => { a[0].forEach((v, i) => { App.modx.put('volume', i + 1, v); App.modx.put('pan', i + 1, a[1][i]); }); }, JSON.parse('[' + s + ']')); await frame(p); (await look()).bad.forEach(x => all.push(x + ' (' + s + ')')); }
    ok(!all.length && t.over <= 0, q[0] + ': every ball and every word stands free, also when they are all equally loud' + (all.length ? ': ' + all.slice(0, 4).join('; ') : ''));
    const short = t.bars[2] || { t: '' }; ok(t.bars.length === 5 && t.bars.every(x => !x.cut || x.t.length > 6) && short.a === 'Part 3, PIANO' && (q[1] < 700 ? short.t === '3' : /^3\s+PIANO$/.test(short.t)), '   the bars over the keys: a name that fits, or only the number (' + t.bars.map(x => x.t.replace(/\s+/, ' ')).join(' | ') + ')');
    ok(p.errs.length === 0, '   without an error' + (p.errs[0] ? ': ' + p.errs[0] : '')); await p.context().close();
  };
  // not all five at once: a slow machine would still be reading the sound when it is asked
  await Promise.all([['PC', 1380, 900, false], ['a narrow window', 960, 900, false], ['iPad', 1180, 820, true]].map(size)); await Promise.all([['iPad upright', 820, 1180, true], ['phone', 390, 844, true]].map(size));
}

// ---------------------------------------------------------------- through the MODX Wave app
async function theApp(b) {
  const a = app.make(); await a.start(); let t, v; console.log('# through the MODX Wave app');
  const p = await open({ newContext: async q => { const x = await b.newContext(q); await x.addInitScript(u => { window.__modxLinkUrl = u; }, a.url); return x; } }, { context: { viewport: { width: 1380, height: 900 } } });
  await p.evaluate(() => __till(() => App.modx.via === 'link' && App.modx.state() === 'ready', 9000)); await p.waitForTimeout(400); a.clear();
  const from = [1, 2, 3].map(q => a.val('filterDecay', q)); await drag(p, knob('filterDecay'), 0, -40); await a.wait(() => a.got('drop').length, 1500); v = [1, 2, 3].map(q => a.val('filterDecay', q));
  ok(J(a.got('grab').map(q => [q.m.ids, q.m.part])) === '[[["filterDecay"],0]]' && v[0] - from[0] > 20 && v[1] - from[1] === v[0] - from[0] && a.steps() === 1, 'a fader is one grab, its pulls and one drop: one step to undo (+' + (v[0] - from[0]) + ')');
  a.clear(); await drag(p, knob('mainMid'), 0, 30); await a.wait(() => a.got('drop').length, 1500); ok(J(a.got('grab').map(q => q.m.ids)) === '[["mainMid"]]' && a.val('mainMid', 0) < 0, 'the master EQ goes the same way (' + a.val('mainMid', 0) + ')');
  a.clear(); const time0 = a.val('glideTime', 1); t = await read(p, 'glideTime'); await drag(p, knob('glideTime'), 0, -50); await a.wait(() => a.got('drop').length, 1500); v = [1, 2, 3].map(q => [a.val('glide', q), a.val('glideTime', q)]);
  ok(t.b === 'Off' && J(a.got('grab').map(q => q.m.ids)) === '[["glideTime","glide"]]' && v.every(q => q[0] === 1 && q[1] > 30), 'Portamento: its switch and its time in one pull (' + J(v[0]) + ')');
  await p.click('#mw-undo'); await a.wait(() => a.val('glide', 1) === 0, 1500); ok(a.val('glide', 1) === 0 && a.val('glideTime', 1) === time0, '   and one Undo for both');
  a.clear(); await p.waitForTimeout(300); const c = await on(p, 'release', 0.25); await p.mouse.click(c.x, c.y); await a.wait(() => a.got('drop').length, 2000); ok(Math.abs(a.val('release', 1) + 32) <= 2 && a.val('release', 3) === a.val('release', 1), 'a click on a line goes there (' + a.val('release', 1) + ')');
  a.turn('cutoff', 1, 40); a.turn('cutoff', 2, 40); a.turn('cutoff', 3, 40); await p.waitForFunction(() => document.querySelector('.mw-fader[data-id="cutoff"] b').textContent === '+40', null, { timeout: 2000 }).catch(() => { }); ok((await read(p, 'cutoff')).b === '+40', 'turned in the app or on the MODX: the fader follows');
  const e = p.errs.filter(x => !/WebSocket connection to/.test(x)); ok(!e.length, 'no errors on the page' + (e.length ? ': ' + e.slice(0, 3).join(' | ') : '')); await p.context().close(); await a.stop();
}

const only = process.argv[2];       // node tests/modxfaders.test.js finger = only that part
run(async b => { for (const [n, fn] of [['mouse', mouse], ['finger', finger], ['roomy', roomy], ['app', theApp]]) if (!only || only === n) await fn(b); });
