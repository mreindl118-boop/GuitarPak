// THE WHEELS BESIDE THE KEYS OF THE MODX WAVE PAGE (3.4; js/midihub.js "THE WHEELS", js/modxwave.js "the wheels at the left
// of the keys"): Bend, Mod and Expression play like the MODX's own. On the made-up MODX of tests/fake-modx.js. Checks:
// where they stand on a PC, an iPad and a phone; Bend goes to every Part the keys play (each bends as far as its own sound
// says), springs back and always ends exactly in the middle; Mod and Expression stay, a double tap puts them back, and
// leaving the page or a new sound puts them back on the MODX too; the MODX's own wheels and pedal turn them and get
// nothing back; a LUMI key that is slid turns Bend, with its switch beside the LUMI's frame (the app's Key Bend, on from
// the first time); Scale Lock; one hand bends what the other plays; arrow keys; nothing for Undo; a hundred bends a
// second do not fill the cable, and the last one always arrives.
const K = require('./modxwave-kit'); const { ok, open, ready, log, J, OUT, LUMI } = K, IN = 'MIDIIN2 (U6MIDI Pro)';
const MODX = { name: 'Test Sound', parts: [{ name: 'Pad', hi: 54 }, { name: 'Keys', lo: 55, bend: 12 }, { name: 'Drums', keys: 0 }, { name: 'Bells', lo: 72 }] }, CH = [0, 1, 3];

K.run(async b => {
  const C = { viewport: { width: 1380, height: 900 } };
  // what the MODX was played since the last look: [status, a, b] without the clock, questions and lights
  const sent = p => p.evaluate(o => (window.__by[o] || []).splice(0).filter(m => m[0] >= 0x80 && m[0] < 0xF0).map(m => m.join(' ')), OUT);
  const all = (st, x, y) => CH.map(c => [st | c, x, y].join(' '));
  const last = (l, st) => CH.map(c => l.filter(x => +x.split(' ')[0] === (st | c)).pop());
  const see = p => p.evaluate(() => [...document.querySelectorAll('.mw-wheel')].map(n => n.textContent.trim().replace(/^(Bend|Mod|Expr\.)(?=[^ ])/, '$1 ')).join(' | '));
  const now = (p, id) => p.evaluate(i => +document.querySelector('[data-wheel="' + i + '"]').getAttribute('aria-valuenow'), id);
  const mid = (p, id) => p.evaluate(i => { const r = document.querySelector('[data-wheel="' + i + '"] canvas').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, id);
  const pull = async (p, id, dy, o) => { const a = await mid(p, id); await p.mouse.move(a.x, a.y); await p.mouse.down(); for (let i = 1; i <= 8; i++) await p.mouse.move(a.x, a.y + dy * i / 8); await p.waitForTimeout(60); if (!(o && o.keep)) await p.mouse.up(); await p.waitForTimeout(o && o.rest || 60); };
  const into = (p, port, list) => p.evaluate(a => a[1].forEach(m => __in(a[0], m)), [port, list]);

  await Promise.all([(async () => {
    console.log('# a PC');
    const p = await open(b, { context: C, modx: MODX }); await ready(p); await p.waitForTimeout(300); await p.evaluate(() => document.getElementById('mw-keys').scrollIntoView({ block: 'center' })); let a, c, d, t;
    a = await p.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(), w = [...document.querySelectorAll('.mw-wheel')].map(n => n.getBoundingClientRect()), k = r('#mw-kbd'), q = r('#mw-keys'); return { n: w.length, left: w[2].right < k.left, inside: w[0].left > q.left && w.every(x => x.bottom <= q.bottom), high: Math.round(r('.mw-wheel canvas').height), wide: Math.round(k.width), over: document.documentElement.scrollWidth - innerWidth }; });
    ok(a.n === 3 && a.left && a.inside && a.high >= 90 && a.wide > 1000 && a.over <= 0, 'three wheels stand at the left of the keys, inside their card: ' + J(a));
    ok(await see(p) === 'Bend | Mod | Expression', 'at rest they show only their names: ' + await see(p));
    a = await p.evaluate(() => [App.midi.bendOn, document.querySelector('.mw-pbend').textContent, document.querySelector('.mw-pbend').getAttribute('aria-pressed')]);
    ok(a[0] === true && a[1] === 'Bend on' && a[2] === 'true', 'the first time, sliding on a LUMI key bends the MODX, and its switch says so: ' + J(a));
    await log(p); await sent(p);

    console.log('# Bend');
    await pull(p, 'bend', -64, { keep: true }); a = await sent(p); c = await see(p); d = await now(p, 'bend');
    ok(J(last(a, 0xE0)) === J(all(0xE0, 127, 127)) && a.every(x => CH.includes(+x.split(' ')[0] - 0xE0)), 'all the way up: the top of the MODX’s own wheel, on the three Parts the keys play and on no other: ' + J(last(a, 0xE0)));
    ok(/^Bend \+2 /.test(c) && d === 100, 'it says how far that is in half steps (the Part that bends the least): ' + c);
    await p.mouse.up(); t = await p.evaluate(() => __till(() => SLMidiHub.api.wheels().bend.at === 0, 1000)); await p.waitForTimeout(40); a = await sent(p); c = a.filter(x => /^224 /.test(x)).map(x => +x.split(' ')[1] + 128 * x.split(' ')[2]);
    ok(t > 0 && t < 400 && J(last(a, 0xE0)) === J(all(0xE0, 0, 64)) && c.length > 0 && c.every((v, i) => !i || v < c[i - 1]), 'let go: it springs back and ends exactly in the middle, on all three: ' + t + ' ms, ' + J(c));
    ok(await see(p) === 'Bend | Mod | Expression', 'and is at rest again');
    await pull(p, 'bend', 90, { keep: true }); a = await sent(p); c = await see(p); await p.mouse.up(); await p.waitForTimeout(150); ok(J(last(a, 0xE0)) === J(all(0xE0, 0, 0)) && /^Bend -2 /.test(c), 'all the way down: ' + c);
    await sent(p); await pull(p, 'bend', -32, { keep: true }); a = await sent(p); await p.mouse.up(); await p.waitForTimeout(150); d = last(a, 0xE0).map(x => x.split(' ')).map(x => +x[1] + 128 * x[2]); ok(d.every(v => Math.abs(v - 12288) < 3), 'half way is half of every Part’s own range: ' + J(d));
    await sent(p); await pull(p, 'bend', -40, { keep: true }); await p.evaluate(() => window.dispatchEvent(new Event('blur'))); await p.waitForTimeout(60); a = await sent(p); await p.mouse.up(); await p.waitForTimeout(60);
    ok(J(last(a, 0xE0)) === J(all(0xE0, 0, 64)) && await now(p, 'bend') === 0, 'another window comes to the front while it is held: back in the middle');

    console.log('# Mod and Expression');
    await sent(p); await pull(p, 'mod', -64); a = await sent(p); c = await see(p);
    ok(J(last(a, 0xB0)) === J(all(0xB0, 1, 64)) && c === 'Bend | Mod 64 | Expression', 'Mod half way up: modulation 64 on the three Parts, and it stays there: ' + c);
    a = await mid(p, 'mod'); await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.evaluate(() => document.querySelector('[data-wheel="mod"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))); await p.mouse.up(); await p.waitForTimeout(450); a = await sent(p); ok(!a.length && await now(p, 'mod') === 64, 'a finger that rests on it (a phone calls that a right-click) leaves it where it is');
    await pull(p, 'expr', 64); a = await sent(p); c = await see(p); ok(J(last(a, 0xB0)) === J(all(0xB0, 11, 64)) && c === 'Bend | Mod 64 | Expr. 64', 'Expression starts full; half way down is 64: ' + c);
    a = await mid(p, 'mod'); await p.mouse.dblclick(a.x, a.y); await p.waitForTimeout(80); a = await sent(p); ok(J(last(a, 0xB0)) === J(all(0xB0, 1, 0)) && await now(p, 'mod') === 0, 'a double tap puts Mod back to nothing');
    a = await mid(p, 'expr'); await p.mouse.click(a.x, a.y, { button: 'right' }); await p.waitForTimeout(80); a = await sent(p); ok(J(last(a, 0xB0)) === J(all(0xB0, 11, 127)) && await see(p) === 'Bend | Mod | Expression', 'a right-click puts Expression back to full');
    await p.evaluate(() => document.activeElement.blur()); a = await mid(p, 'mod'); await p.mouse.move(a.x, a.y); await p.mouse.wheel(0, -120); await p.waitForTimeout(80); ok(await now(p, 'mod') === 0, 'scrolling the page over a wheel does not turn it');
    await p.evaluate(() => document.getElementById('mw-keys').scrollIntoView({ block: 'center' }));
    a = await log(p); ok(!a.length && !await p.evaluate(() => App.modx.undo), 'they are played, not set: no setting of the MODX changed, nothing for Undo: ' + J(a));

    console.log('# left behind');
    await pull(p, 'mod', -64); await pull(p, 'expr', 100); await sent(p); await p.evaluate(() => { App.switchTo('quiz'); }); await p.waitForTimeout(80); a = await sent(p);
    ok(J(a.filter(x => / 1 0$/.test(x))) === J(all(0xB0, 1, 0)) && J(a.filter(x => / 11 /.test(x))) === J(all(0xB0, 11, 127)), 'the page is left: no modulation and full volume on the MODX again: ' + J(a));
    await p.evaluate(() => { App.switchTo('modxwave'); }); await ready(p); await p.waitForTimeout(200); await p.evaluate(() => document.getElementById('mw-keys').scrollIntoView({ block: 'center' })); ok(await see(p) === 'Bend | Mod | Expression', 'back on the page they are at rest');
    await pull(p, 'expr', 64); await sent(p); await p.evaluate(() => { __modx.do(__modx.pick(9)); return __till(() => App.modx.sound === 'Sound 9' && App.modx.state() === 'ready', 20000); }); await p.waitForTimeout(150); a = await sent(p);
    ok(J(a.filter(x => / 11 /.test(x))) === J(all(0xB0, 11, 127)) && await now(p, 'expr') === 127, 'a new sound starts at full volume: ' + J(a.filter(x => / 11 /.test(x))));
    ok(!p.errs.length, 'no page error ' + p.errs.join(' | ')); await p.context().close();
  })(), (async () => {
    console.log('# the MODX’s own wheels, and a LUMI');
    const p = await open(b, { context: C, modx: MODX, seed: { 'midi.bendOn': false } }); await ready(p); await p.waitForTimeout(300); let a, c, d;
    await sent(p); await into(p, IN, CH.map(c => [0xE0 | c, 0, 96])); await p.waitForTimeout(80); a = await see(p); await into(p, IN, CH.map(c => [0xB0 | c, 1, 100]).concat(CH.map(c => [0xB0 | c, 11, 20]))); await p.waitForTimeout(80); c = await see(p);
    ok(a === 'Bend +1 | Mod | Expression' && c === 'Bend +1 | Mod 100 | Expr. 20', 'the wheels and the pedal of the MODX turn the ones on the page: ' + c);
    await into(p, IN, CH.map(c => [0xE0 | c, 0, 64])); await p.waitForTimeout(80); ok(await now(p, 'bend') === 0, 'its bend is let go: in the middle again'); a = await sent(p); ok(!a.length, 'nothing of it goes back to the MODX: ' + J(a));
    await p.evaluate(() => { App.switchTo('quiz'); App.switchTo('modxwave'); }); await ready(p); await p.waitForTimeout(150); a = await sent(p); c = await see(p); ok(!a.some(x => / (1|11) /.test(x)) && c === 'Bend | Mod 100 | Expr. 20', 'what its own wheels say stays when the page is left: ' + c);
    await p.evaluate(() => { SLMidiHub.api.send([0xB0, 11, 90]); SLMidiHub.api.send([0xB2, 11, 7]); }); await p.waitForTimeout(60); c = await see(p); a = await sent(p); ok(c === 'Bend | Mod 100 | Expr. 90' && a.length === 2, 'a slider of the MIDI page moves them too, when it goes to a Part the keys play: ' + c); await p.evaluate(() => SLMidiHub.api.send([0xB0, 11, 20])); await p.waitForTimeout(60); await sent(p);
    // the LUMI: a slide of one key (8192 + 171) is all the way and more (js/lumitouch.js; the lines and amounts: suite lumitouch)
    await into(p, LUMI, [[0x91, 60, 90]]); await p.waitForTimeout(40); await sent(p); await into(p, LUMI, [[0xE1, 43, 65]]); await p.waitForTimeout(60); a = await sent(p); c = await see(p); d = last(a, 0xE0).map(x => x.split(' ')).map(x => +x[1] + 128 * x[2] - 8192);
    ok(J(d) === '[8191,8191,8191]', 'a LUMI key slid all the way turns the MODX’s wheel all the way: every Part bends as far as its own sound says: ' + J(d)); ok(/^Bend \+2 /.test(c), 'and the wheel on the page turns with it: ' + c);
    await p.click('.mw-pbend'); await p.waitForTimeout(80); a = await sent(p); c = await p.evaluate(() => [App.midi.bendOn, document.querySelector('.mw-pbend').textContent, document.getElementById('cx-bend').getAttribute('aria-pressed')]);
    ok(J(last(a, 0xE0)) === J(all(0xE0, 0, 64)) && J(c) === J([false, 'Bend off', 'false']) && await now(p, 'bend') === 0, 'its switch off: the MODX is in tune again, and the key menu’s Key Bend says the same: ' + J(c));
    await into(p, LUMI, [[0xE1, 43, 66]]); await p.waitForTimeout(60); a = await sent(p); ok(!a.length && await now(p, 'bend') === 0, 'now a slide does nothing'); await p.evaluate(() => { App.switchTo('quiz'); App.switchTo('modxwave'); }); await ready(p); await p.waitForTimeout(150); ok(await p.evaluate(() => App.midi.bendOn) === false, 'and it stays off when the page is opened again');
    await p.click('.mw-pbend'); await p.waitForTimeout(40); await into(p, LUMI, [[0xE1, 0, 64], [0x81, 60, 0]]); await p.waitForTimeout(60);

    console.log('# the cable');
    await into(p, LUMI, [[0x91, 62, 90]]); await p.waitForTimeout(60); await sent(p);
    await p.evaluate(async () => { const t = performance.now(); let n = 0; while (performance.now() - t < 400) { const v = 8192 + Math.round(80 * Math.sin(n++ / 9)); for (let i = 0; i < 3; i++) __in('ROLI LUMI Keys BLOCK', [0xE1, v & 127, v >> 7]); await __wait(2); } __n = n; __in('ROLI LUMI Keys BLOCK', [0xE1, 86, 66]); });
    await p.waitForTimeout(60); a = await sent(p); d = last(a, 0xE0).map(x => x.split(' ')).map(x => +x[1] + 128 * x[2] - 8192); c = a.length / CH.length;
    ok(c > 3 && c < 60 && J(d) === '[8191,8191,8191]', 'hundreds of bends in 0.4 s: ' + Math.round(c) + ' go to each Part (of ' + await p.evaluate(() => 3 * __n) + '), and the last one arrives: ' + J(d));
    // a bend that waits does not come after the next key
    await p.evaluate(() => { const L = 'ROLI LUMI Keys BLOCK'; for (let i = 0; i < 6; i++) __in(L, [0xE1, 20 + 8 * i, 64]); __in(L, [0x92, 64, 80]); }); await p.waitForTimeout(60); a = await sent(p); c = a.findIndex(x => /^144 64 /.test(x));
    ok(c > 0 && a.slice(c).every(x => +x.split(' ')[0] < 0xE0), 'a key struck right after a bend: the bend has gone out before it'); await into(p, LUMI, [[0xE1, 0, 64], [0x81, 62, 0], [0x82, 64, 0]]); await p.waitForTimeout(60);
    // a Part that the keys no longer play is not left bent
    await into(p, LUMI, [[0x91, 62, 90], [0xE1, 43, 65]]); await p.waitForTimeout(40); await p.evaluate(() => { __modx.do(__modx.turn(0x310000 | 1 << 8 | 23, 0)); return __till(() => App.modx.keyParts().join() === '1,4', 3000); }); await sent(p); await into(p, LUMI, [[0xE1, 60, 65]]); await p.waitForTimeout(60); a = await sent(p);
    ok(a.includes('225 0 64') && a.filter(x => /^225 /.test(x)).length === 1, 'a Part the keys no longer play goes back in tune: ' + J(a)); await into(p, LUMI, [[0xE1, 0, 64], [0x81, 62, 0]]); await p.evaluate(() => { __modx.do(__modx.turn(0x310000 | 1 << 8 | 23, 1)); return __till(() => App.modx.keyParts().length === 3, 3000); });

    console.log('# Scale Lock, and the arrow keys');
    await p.evaluate(() => { App.store.set('fb.root', 0); App.store.set('fb.scale', 'major'); App.scaleLock.set(true); document.getElementById('mw-keys').scrollIntoView({ block: 'center' }); }); await p.waitForTimeout(100); await into(p, IN, CH.map(c => [0x90 | c, 60, 90])); await sent(p);
    await pull(p, 'bend', -24, { keep: true, rest: 250 }); a = await sent(p); c = await see(p); d = CH.map(c => a.filter(x => +x.split(' ')[0] === (0xE0 | c)).map(x => +x.split(' ')[1] + 128 * x.split(' ')[2] - 8192));
    ok(d[0].length > 1 && d[0][d[0].length - 1] === 8191 && Math.abs(d[1][d[1].length - 1] - 1365) < 6 && d[0].every((v, i) => !i || v > d[0][i - 1]) && /^Bend \+2 /.test(c), 'C major, C is held: a little up already glides to D (C# is not in the key): ' + c + ' ' + J(d[0].map(v => +(v / 4095.5).toFixed(2))));
    await p.mouse.up(); await p.waitForTimeout(350); a = await sent(p); ok(J(last(a, 0xE0)) === J(all(0xE0, 0, 64)) && await now(p, 'bend') === 0, 'let go: it glides back to C'); await into(p, IN, CH.map(c => [0x80 | c, 60, 0])); await p.evaluate(() => App.scaleLock.set(false)); await p.waitForTimeout(60); await sent(p);
    await p.focus('[data-wheel="bend"]'); await p.keyboard.down('ArrowUp'); await p.waitForTimeout(60); a = await now(p, 'bend'); await p.keyboard.up('ArrowUp'); await p.waitForTimeout(150); c = await now(p, 'bend'); ok(a === 25 && c === 0, 'the arrow keys: Bend is bent while the key is down: ' + J([a, c]));
    await p.focus('[data-wheel="mod"]'); await p.keyboard.press('Home'); await p.keyboard.press('ArrowUp'); await p.keyboard.press('ArrowUp'); await p.waitForTimeout(60); a = await now(p, 'mod'); await p.keyboard.press('End'); await p.waitForTimeout(60); c = await now(p, 'mod'); await p.keyboard.press('Delete'); await p.waitForTimeout(60); d = await now(p, 'mod'); ok(a === 4 && c === 127 && d === 0, 'and Mod goes up, to its end and back: ' + J([a, c, d]));
    a = await p.evaluate(() => (window.__by['ROLI LUMI Keys BLOCK'] || []).filter(m => m[0] < 0xF0 && ((m[0] & 0xF0) === 0xE0 || (m[0] & 0xF0) === 0xB0)).length); ok(a === 0, 'the LUMI is sent none of it'); ok(!p.errs.length, 'no page error ' + p.errs.join(' | ')); await p.context().close();
  })(), (async () => {
    console.log('# an iPad: two hands');
    const p = await open(b, { modx: MODX, context: { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } }); await ready(p); await p.waitForTimeout(300); await p.evaluate(() => document.getElementById('mw-keys').scrollIntoView({ block: 'center' })); await p.waitForTimeout(100); let a, c;
    const cdp = await p.context().newCDPSession(p), touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(q => ({ x: q.x, y: q.y, id: q.id })) });
    const w = Object.assign(await mid(p, 'bend'), { id: 1 }), k = await p.evaluate(() => { const r = document.getElementById('mw-kbd').getBoundingClientRect(); return { x: r.left + r.width * (SLModxPaint.keyL(64) + 0.008), y: r.bottom - 8, id: 2 }; }), up = dy => Object.assign({}, w, { y: w.y - dy });
    await sent(p); await touch('touchStart', [w]); for (let i = 1; i <= 4; i++) await touch('touchMove', [up(8 * i)]); await touch('touchStart', [up(32), k]); await p.waitForTimeout(60); for (let i = 5; i <= 8; i++) await touch('touchMove', [up(8 * i), k]); await p.waitForTimeout(60); a = await sent(p);
    ok(a.some(x => /^144 64 90$/.test(x)) && J(last(a, 0xE0)) === J(all(0xE0, 127, 127)), 'one finger bends while another plays a key: ' + J([a.filter(x => +x.split(' ')[0] < 0xA0), last(a, 0xE0)]));
    await touch('touchEnd', [up(64)]); await p.waitForTimeout(160); a = await sent(p); ok(J(last(a, 0xE0)) === J(all(0xE0, 0, 64)) && !a.some(x => /^(128|144) 64 /.test(x)), 'the bend is let go, the key sounds on'); await touch('touchEnd', []); await p.waitForTimeout(60); a = await sent(p); ok(a.some(x => /^128 64 /.test(x)), 'then the key');
    a = await p.evaluate(() => [...document.querySelectorAll('.mw-wheel')].map(n => { const r = n.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; })); ok(a.every(r => r[0] >= 44 && r[1] >= 110), 'each is wide enough for a finger: ' + J(a)); ok(!p.errs.length, 'no page error ' + p.errs.join(' | ')); await p.context().close();

    console.log('# a phone');
    const q = await open(b, { modx: MODX, context: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } }); await ready(q); await q.waitForTimeout(300);
    a = await q.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(), w = [...document.querySelectorAll('.mw-wheel')].map(n => n.getBoundingClientRect()), k = r('#mw-kbd'), u = r('#mw-pill'), c = r('#mw-keys'); return { under: w.every(x => x.top >= u.bottom && x.top > k.bottom), row: w.every(x => Math.round(x.top) === Math.round(w[0].top)), room: Math.round(c.right - w[2].right), keys: Math.round(k.width), inside: w.every(x => x.bottom <= c.bottom), pill: u.left >= c.left && u.right <= c.right, over: document.documentElement.scrollWidth - innerWidth }; });
    ok(a.under && a.row && a.room >= 60 && a.keys > 330 && a.inside && a.pill && a.over <= 0, 'they stand in a row under the keys, with room beside them for a thumb that scrolls: ' + J(a)); ok(!q.errs.length, 'no page error ' + q.errs.join(' | ')); await q.context().close();

    console.log('# no MODX');
    const o = await open(b, { modx: MODX, context: C, off: true }); await o.waitForTimeout(1500); a = await o.evaluate(() => [SLMidiHub.api.wheel('bend', 1), SLMidiHub.api.wheel('mod', 1), SLMidiHub.api.wheels().mod.at]); c = await sent(o); ok(a[0] === false && a[1] === false && a[2] === 0 && !c.some(x => +x.split(' ')[0] >= 0xB0 && !/ 64 0$/.test(x)), 'a MODX that is switched off: nothing is sent, and the wheels stay where they are: ' + J([a, c])); await o.context().close();
  })()]);
});
