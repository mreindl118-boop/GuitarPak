// THE MODX WAVE PAGE, the rest (3.1; js/modxwave.js; the stage itself: suite modxwave), on a made-up MODX.
// Checks: Build (which keys play what, sleep, take out, add); Sounds (by kind, by name, into one Part, a second tap when
// changes would be lost, one after the other without waiting); Inside; Details (every setting, the knobs' own names);
// the pictures of a real sound; the MODX is left alone when the page is closed; nothing but the listed settings ever goes
// out, and nothing to the LUMI; the Gear section opens here once; what is missing is said with a button; phones and
// tablets: it fits, a finger scrolls over the pictures and pulls the dots.
const { run, ok, open, ready, val, vals, mid, drag, text, log, W, J, OUT, LUMI } = require('./modxwave-kit');

run(async b => {
  let v, l; const p = await open(b); await ready(p); await p.waitForTimeout(100);

  console.log('# Build');
  await p.click('#mw-tab-build'); await p.waitForTimeout(80);
  const bd = await p.evaluate(() => ({ ribs: document.querySelectorAll('.mw-rib').length, room: document.getElementById('mw-room').hidden, swap: document.querySelector('[data-do=swap]').disabled, add: document.querySelector('[data-do=add]').disabled }));
  ok(bd.ribs === 3 && bd.room && bd.swap && !bd.add, 'a ribbon for every Part; Swap waits for a picked one');
  await p.click('[data-mute="3"]'); await p.waitForTimeout(100); ok(await p.evaluate(() => __modx.val(0x310218)) === 1 && await text(p, '[data-mute="3"]') === 'Wake up', 'Sleep'); await p.click('[data-mute="3"]'); await p.waitForTimeout(100);
  const re = '.mw-rib[data-part="2"] .mw-end[data-end="fromNote"]', rw = await p.evaluate(() => document.querySelector('.mw-span').clientWidth / 87); await drag(p, re, rw * 5 + 1, 0); ok(await val(p, 'fromNote', 2) === 60, 'a ribbon’s end pulled five keys up (' + await val(p, 'fromNote', 2) + ')');
  await p.click('[data-do=out]'); await p.waitForTimeout(200); ok(await p.evaluate(() => __modx.val(0x310116)) === 0 && await p.evaluate(() => document.querySelectorAll('.mw-rib').length) === 2 && await text(p, '#mw-who') === 'The whole sound', 'Take out switches the picked Part off');
  await p.click('#mw-undo'); await p.waitForTimeout(300); ok(await p.evaluate(() => document.querySelectorAll('.mw-rib').length) === 3, 'and Undo brings it back');

  console.log('# Sounds');
  await p.click('[data-do=add]'); await p.waitForTimeout(500); ok(await p.evaluate(() => SLModxWave.side) === 'sounds' && await text(p, '#mw-hint') === 'Pick a sound for Part 4', 'Add a sound opens the sounds for the first free Part');
  const cats = await p.evaluate(() => Array.from(document.querySelectorAll('.mw-cat')).map(e => e.textContent)); ok(cats[0] === 'My sounds' && cats.includes('Piano') && cats.length >= 15, 'all sounds by kind, My sounds first (' + cats.length + ')');
  await p.click('.mw-cat[data-kind="Piano"]'); await p.waitForTimeout(60); await log(p); await p.click('.mw-name >> nth=2'); await p.waitForTimeout(1200); l = await log(p);
  ok(l.some(s => /^LOAD 3 into 4/.test(s)), 'a tap puts it into Part 4 (' + l[0] + ')'); await ready(p); await p.waitForTimeout(100);
  ok(await p.evaluate(() => App.modx.parts().length) === 4, 'which now belongs to the sound');
  await p.click('[data-do=whole]'); await log(p); await p.fill('#mw-find', 'CFX'); await p.waitForTimeout(80); const hits = await p.evaluate(() => ({ n: Array.from(document.querySelectorAll('.mw-name')).map(e => e.textContent), f: document.activeElement.id }));
  ok(hits.n.length > 0 && hits.n.every(s => /cfx/i.test(s)) && hits.f === 'mw-find', 'typing finds a sound by name, and the field keeps the cursor (' + hits.n.length + ')');
  await p.click('.mw-name >> nth=0'); await p.waitForTimeout(150); const sure = await p.evaluate(() => ({ t: document.querySelector('.mw-name.sure') && document.querySelector('.mw-name.sure').textContent, s: document.getElementById('mw-status').textContent }));
  ok(/^Tap again: /.test(sure.t || '') && /Tap again/.test(sure.s) && !(await log(p)).some(s => /LOAD/.test(s)), 'changes would be lost: it asks for a second tap first'); await p.click('.mw-name.sure'); await p.waitForTimeout(1200);
  ok((await log(p)).some(s => /^LOAD 1$/.test(s)), 'the second tap loads it'); await ready(p); await p.waitForTimeout(80);
  ok(await text(p, '#mw-sound') === 'Sound 1', 'and the page follows (' + await text(p, '#mw-sound') + ')');
  await p.fill('#mw-find', ''); await p.click('[data-do=kinds]'); await p.click('.mw-cat[data-kind="My sounds"]'); await p.waitForTimeout(60); ok(await p.evaluate(() => document.querySelectorAll('.mw-name').length === 128 && document.querySelector('.mw-chip2').textContent === 'User 1'), 'My sounds: 128 slots a bank, User 1 to 5');
  await p.click('#mw-tab-inside'); await p.waitForTimeout(80); ok(await p.evaluate(() => !document.getElementById('mw-inside').hidden && /real sound|own sound|sound input/.test(document.getElementById('mw-deaf').textContent)), 'Inside says what it needs when there is no sound to look at');

  console.log('# every setting');
  await p.click('#mw-details'); await p.waitForTimeout(100); const dt = await p.evaluate(() => ({ n: document.querySelectorAll('.mw-set').length, stage: getComputedStyle(document.getElementById('mw-stage')).display, k: Array.from(document.querySelectorAll('.mw-set span')).map(e => e.textContent) }));
  ok(dt.n >= 39 && dt.stage === 'none' && dt.k.includes('1 · Brightness') && dt.k.includes('Knob 3'), 'Details: ' + dt.n + ' settings, the knobs with the names the sound gives them');
  await p.click('.mw-detail [data-pick="1"]'); await p.waitForTimeout(700); const row = id => '.mw-set[data-id="' + id + '"]'; ok(await p.evaluate(() => document.querySelectorAll('.mw-set').length) === dt.n + 8, 'a picked Part also has its own eight knobs');
  await drag(p, row('volume'), 60, 0); const lv = await val(p, 'volume', 1), lw = await p.evaluate(() => document.querySelector('.mw-line').clientWidth); ok(Math.abs(lv - 90 - 60 * 127 / lw) <= 1, 'a slider is pulled from where it is (' + lv + ')');
  await p.waitForTimeout(400); const ln = await p.evaluate(s => { const r = document.querySelector(s + ' .mw-line').getBoundingClientRect(); return { x: r.left + r.width * 0.25, y: r.top + 9 }; }, row('volume')); await p.mouse.click(ln.x, ln.y); await p.waitForTimeout(80); ok(Math.abs(await val(p, 'volume', 1) - 32) <= 1, 'a tap on its line jumps there (' + await val(p, 'volume', 1) + ')');
  await p.click('[data-switch="monoPoly"]'); await p.waitForTimeout(80); ok(await val(p, 'monoPoly', 1) === 0 && await text(p, '[data-switch="monoPoly"]') === 'Mono', 'a switch switches');
  await p.click('.mw-detail [data-do=undoall]'); await p.waitForTimeout(200); ok(await val(p, 'volume', 1) === 90 && await val(p, 'monoPoly', 1) === 1, 'Undo everything');
  await p.click('#mw-details');

  console.log('# the pictures');
  const pic = await p.evaluate(async () => {
    const N = 4096, l = new Float32Array(N), T = SLModxWave.stage, shot = () => Array.from(T.front); let t = 0;
    const play = async (f, a, n) => { for (let i = 0; i < n; i++) { for (let s = 0; s < N; s++) { const x = (f * (t + s) / 44100) % 1; l[s] = a * (2 * x - 1); } t += 1470; SLModxWave.hear(l, null, 44100, 1470); await __wait(12); } };
    await play(220, 0.3, 30); const say = document.getElementById('mw-say').textContent, saw = shot(); document.getElementById('mw-freeze').click(); await __wait(40); const fr = document.getElementById('mw-say').textContent; document.getElementById('mw-freeze').click();
    const c = document.querySelector('#mw-wave canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let lit = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 40) lit++;
    SLModxWave.setSide('room'); l.fill(0); for (let i = 0; i < 12; i++) { SLModxWave.hear(l, null, 44100, 1470); await __wait(12); } let a = -1, at = 0; await __till(() => { const c = SLModxWave.stage.clock; if (c !== a) { a = c; at = performance.now(); } return performance.now() - at > 700; }, 40000);   // (the other Scenes are still being read: a slow machine takes its time)
    return { say, fr, span: Math.max(...saw) - Math.min(...saw), lit: lit / (c.width * c.height), rest: SLModxWave.stage.clock === a && performance.now() - at > 700, after: document.getElementById('mw-say').textContent };
  });
  ok(/^A2 .*220 Hz/.test(pic.say) && pic.span > 60 && pic.lit > 0.03, 'a saw tooth at 220 Hz: the page names it (the MODX’s way: middle C = C3) and draws it (' + pic.say + ')');
  ok(/stands still/.test(pic.fr) && /last wave you played/.test(pic.after), 'Freeze holds the picture; afterwards the last wave stays');
  ok(pic.rest, 'when nothing moves, nothing is drawn');

  console.log('# the MODX is left alone when the page is closed, and what went out');
  await p.evaluate(() => { App.switchTo('piano'); }); await p.waitForTimeout(900); const q0 = await p.evaluate(() => __modx.questions); await p.waitForTimeout(3200);
  ok(await p.evaluate(() => __modx.questions) === q0, 'no question to the MODX from another page');
  await p.evaluate(() => App.switchTo('modxwave')); await p.waitForTimeout(400); ok(await p.evaluate(() => document.getElementById('mw-cover').hidden && document.getElementById('mw-sound').textContent) === 'Sound 1', 'back again: the sound is still there, no cover');
  const went = await p.evaluate(({ o, lumi }) => ({ all: __by[o].filter(b => b[0] === 0xF0 && b[1] === 0x43 && (b[2] & 0xF0) === 0x10).map(b => [b[6] << 16 | b[7] << 8 | b[8], b.length === 12 ? b[9] << 7 | b[10] : b[9]]), store: __by[o].filter(b => b[0] === 0xF0 && b[1] === 0x43 && (b[2] & 0xF0) !== 0x10 && (b[2] & 0xF0) !== 0x30).length, lumi: (__by[lumi] || []).filter(b => b[0] < 0xF0 && (b[0] & 0xF0) !== 0x90 && (b[0] & 0xF0) !== 0x80).length }), { o: OUT, lumi: LUMI });
  ok(went.store === 0 && went.all.every(x => W.allowed(x[0], x[1])), 'only listed settings within their limits went to the MODX, never a dump or a Store');
  ok(p.errs.length === 0, 'no errors on the page' + (p.errs.length ? ': ' + p.errs.slice(0, 3).join(' | ') : '')); await p.context().close();

  console.log('# where Gear opens');
  const where = q => q.waitForFunction(() => window.App && App.active).then(() => q.evaluate(() => App.active));
  const toast = q => q.evaluate(() => { const t = document.getElementById('app-toast'); return t && !t.hidden ? t.textContent : ''; }), said = /Synth page is part of MODX Wave now/;
  let w = await open(b, { seed: { 'app.tab': 'deck' } }); const first = await where(w), told = await toast(w);
  await w.evaluate(() => App.switchTo('liveset')); await w.reload(); const second = await where(w); await w.context().close();
  ok(first === 'modxwave' && said.test(told) && second === 'liveset', 'left on the old Synth page: soundLAB opens here and says where things are, afterwards where it was left (' + first + ', ' + second + ': ' + told + ')');
  w = await open(b, { seed: { 'app.tab': 'quiz', 'app.gtab.ggear': 'deck' } }); const third = await where(w); await w.click('#tabbar .tabbar-btn[data-group="ggear"]'); const fourth = await where(w), told2 = await toast(w); await w.context().close();
  ok(third === 'quiz' && fourth === 'modxwave' && said.test(told2), 'the Gear section remembered the old Synth page: it opens here and says so (' + third + ', ' + fourth + ')');

  console.log('# what is missing is said');
  const covers = async (o, want, more) => { const q = await open(b, o); await q.waitForFunction(() => window.App && App.active === 'modxwave'); await q.waitForFunction(w => new RegExp(w).test((document.querySelector('#mw-cover:not([hidden]) h2') || {}).textContent || ''), want, { timeout: 9000 }).catch(() => { }); const t = await q.evaluate(() => { const c = document.getElementById('mw-cover'); return { h: c.hidden ? '' : c.querySelector('h2').textContent, b: Array.from(c.querySelectorAll('button')).map(e => e.textContent), pe: getComputedStyle(document.getElementById('mw-stage')).pointerEvents }; }); ok(new RegExp(want).test(t.h) && t.pe === 'none', '“' + t.h + '”' + (t.b.length ? ' with ' + t.b.join(' / ') : '')); if (more) await more(q); ok(q.errs.length === 0, '   without an error' + (q.errs[0] ? ': ' + q.errs[0] : '')); await q.context().close(); };
  await covers({ nomidi: true }, 'cannot reach the MODX');
  await covers({ fresh: true }, 'Connect your MODX', async q => { await q.waitForTimeout(300); ok(/^Connect your MODX/.test(await text(q, '#mw-cover h2')), '   and it still says so when the browser has answered'); await q.click('[data-do=connect]'); ok(await ready(q) > 0, 'one press connects and reads'); });
  await covers({ off: true }, 'does not answer|No MODX found', async q => { await q.evaluate(() => { __modx.off = false; }); await q.click('#mw-cover .mw-btn.on'); ok(await ready(q) > 0, 'switched on later: the button finds it'); });
  await covers({ rig: { without: ['U6MIDI', 'MODX'] } }, 'No MODX found');
  await covers({ seed: { 'midihub.outName': 'none' }, rig: { refuse: true } }, 'MIDI is blocked|Connect your MODX');
  await covers({ fresh: true, perm: 'denied', late: 400 }, 'MIDI is blocked for this page');   // said without a press, as soon as the browser has answered

  console.log('# phone and tablet');
  for (const [n, w, h] of [['phone', 390, 844], ['small phone', 360, 640], ['iPad upright', 820, 1180], ['iPad', 1180, 820]]) {
    const q = await open(b, { context: { viewport: { width: w, height: h }, hasTouch: true, isMobile: true } }); await ready(q); await q.waitForTimeout(150);
    const m = await q.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(), small = []; document.querySelectorAll('#panel-modxwave button, #panel-modxwave [role=slider]').forEach(e => { const b = e.getBoundingClientRect(); if (b.width && b.height && !e.closest('.mw-bar') && !e.closest('.mw-lumi') && e.id !== 'mw-lumi' && (b.width < 24 || b.height < 24)) small.push(e.className + ' ' + Math.round(b.width) + 'x' + Math.round(b.height)); }); const words = Array.from(document.querySelectorAll('.mw-word')).map(e => e.getBoundingClientRect()); let hit = 0; words.forEach((a, i) => words.slice(i + 1).forEach(c => { if (a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1) hit++; })); return { over: document.documentElement.scrollWidth - innerWidth, wave: r('#mw-wave').height, note: r('#mw-note').height, beside: r('#mw-side').left > r('#mw-stage').right - 2, small, hit }; });
    ok(m.over <= 0 && m.wave >= 120 && m.note >= 80 && m.beside === (w >= 900) && !m.small.length && !m.hit, n + ': fits, big enough to touch, no words on each other (wave ' + Math.round(m.wave) + ' px high' + (m.small.length ? '; small: ' + m.small.slice(0, 3) : '') + (m.hit ? '; ' + m.hit + ' overlaps' : '') + ')');
    // what is written can be read: no Part's name on another Part's ball or name, no handle on a caption
    const on = await q.evaluate(() => {
      const R = e => e.getBoundingClientRect(), orbs = [...document.querySelectorAll('.mw-orb')], names = [...document.querySelectorAll('.mw-oname')], out = [];
      const near = (a, o, r) => { const c = R(o), x = c.left + c.width / 2, y = c.top + c.height / 2; return Math.hypot(Math.max(a.left - x, 0, x - a.right), Math.max(a.top - y, 0, y - a.bottom)) < r; };
      names.forEach((t, i) => { const a = R(t); orbs.forEach((o, j) => { if (i !== j && near(a, o, R(o).width / 2 - 1)) out.push(t.textContent + ' on ball ' + (j + 1)); }); names.slice(i + 1).forEach(u => { const c = R(u); if (a.left < c.right && c.left < a.right && a.top < c.bottom - 2 && c.top < a.bottom - 2) out.push(t.textContent + ' on ' + u.textContent); }); });
      document.querySelectorAll('.mw-pic').forEach(f => f.querySelectorAll('.mw-grip').forEach(g => { if (near(R(f.querySelector('.mw-cap')), g, 13)) out.push(f.querySelector('.mw-cap').textContent + ' under ' + g.dataset.id); }));
      return { out, balls: orbs.length, names: names.map(t => t.textContent) };
    });
    ok(on.balls === 3 && !on.out.length, '   every name and caption can be read (' + (on.out.length ? on.out.join(', ') : on.names.join(', ')) + ')');
    if (n === 'phone') {
      const cdp = await q.context().newCDPSession(q), touch = async (x, y, dx, dy) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); for (let i = 1; i <= 8; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * i / 8, y: y + dy * i / 8 }] }); await q.waitForTimeout(16); } await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await q.waitForTimeout(250); };
      await log(q); const wv = await mid(q, '#mw-wave'); await touch(wv.x - wv.w / 2 + 14, wv.y + 50, 0, -120); ok(await q.evaluate(() => scrollY) > 40 && (await log(q)).length === 0, 'a finger on the picture scrolls the page and moves nothing');
      await q.evaluate(() => scrollTo(0, 0)); await q.waitForTimeout(400); const gc = await mid(q, '.mw-grip[data-id="cutoff"]'); await touch(gc.x, gc.y, 0, -50); v = await vals(q, 'cutoff'); ok(v[0] > 90 && v[0] === v[2] && await q.evaluate(() => scrollY) < 4, 'a finger on a dot pulls it, and the page stays (' + (v[0] - 64) + ')');
      await q.evaluate(() => document.getElementById('mw-ptrack').scrollIntoView({ block: 'center' })); await q.waitForTimeout(400); const pt = await mid(q, '#mw-ptrack'), pk = await mid(q, '#mw-pknob'); await touch(pk.x, pk.y, pt.w / 4, 0); ok(J(await vals(q, 'pitch')) === '[76,76,76]', 'Pitch lies on its side: a pull to the right is an octave up');
    }
    ok(q.errs.length === 0, '   without an error' + (q.errs[0] ? ': ' + q.errs[0] : '')); await q.context().close();
  }

});
