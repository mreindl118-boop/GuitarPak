// THE MODX WAVE PAGE THROUGH THE MODX WAVE APP (3.1; js/modx.js, js/modx-wire.js link(); docs/MODX-WAVE.md "The link").
// The app is tests/fake-modxwave.js; the MODX behind the MIDI box is tests/fake-modx.js, so everything soundLAB would send
// it by itself is seen. The rules checked here are the app's own (version 1):
// - nothing connects before the page was opened once; on another address or another kind of computer nothing at all
// - linked = the promise (yield): soundLAB asks the MODX nothing and changes nothing itself; notes stay direct
// - a pull goes out as grab, pull (from its start, about 60 a second at most, the last one always) and drop; one Undo step
// - its list of settings is used, not a copy; what it changes is shown; what it refuses is said in its own words
// - a load that would lose something is asked about, and only a second tap says "sure"
// - the Live sets and MIDI pages take the promise back; coming back gives it again and has the sound read once more
// - the app closed: soundLAB does it itself after a moment; the app back: it takes over, but not over open changes
const { run, ok, open, mid, drag, text, g, J, W, OUT, LUMI } = require('./modxwave-kit');
const app = require('./fake-modxwave');

const linked = (p, ms) => p.evaluate(ms => __till(() => App.modx.via === 'link' && App.modx.state() === 'ready', ms), ms || 9000);
// what soundLAB sent to the MODX: questions, changes and sounds (not notes, not the tempo clock)
const sent = p => p.evaluate(o => (__by[o] || []).filter(b => b[0] === 0xF0 || (b[0] & 0xF0) === 0xC0 || ((b[0] & 0xF0) === 0xB0 && b[1] !== 64 && b[1] !== 120 && b[1] !== 123)).map(b => b.map(x => x.toString(16)).join(' ')), OUT);
const notes = p => p.evaluate(o => (__by[o] || []).filter(b => (b[0] & 0xF0) === 0x90 || (b[0] & 0xF0) === 0x80), OUT);
async function page(b, a, o) {
  o = Object.assign({}, o); const c = o.context || {};
  const p = await open({ newContext: async q => { const x = await b.newContext(q); await x.addInitScript(u => { window.__modxLinkUrl = u; const R = window.WebSocket; window.__socks = []; window.WebSocket = function (u2) { __socks.push(String(u2)); return new R(u2); }; window.WebSocket.prototype = R.prototype; }, a ? a.url : null); return x; } }, Object.assign(o, { context: c }));
  return p;
}
// (a browser writes its own line when nobody answers at that address)
const errs = (p, n) => { const e = p.errs.filter(x => !/WebSocket connection to/.test(x)); ok(e.length === 0, n + ': no errors on the page' + (e.length ? ': ' + e.slice(0, 3).join(' | ') : '')); };

// ---------------------------------------------------------------- the page
async function thePage(b) {
  const a = app.make(); await a.start();
  const p = await page(b, a); let l, m, t;
  ok(await linked(p) > 0, 'the page opens: the sound comes from the MODX Wave app'); await p.waitForFunction(() => document.getElementById('mw-cover').hidden, null, { timeout: 1500 }).catch(() => { });
  l = a.got('hello');
  ok(l.length === 1 && J(l[0].m) === J({ t: 'hello', v: 1, app: 'soundLAB', yield: true }), 'one hello, with the promise');
  ok(a.linked() && a.origins.length === 1, 'the app counts it as linked');
  t = await p.evaluate(() => ({ n: document.getElementById('mw-sound').textContent, w: document.querySelector('#mw-way span').textContent, c: document.getElementById('mw-cover').hidden, s: document.getElementById('mw-syn').hidden, o: document.querySelectorAll('.mw-orb').length }));
  ok(t.n === 'App Sound' && t.o === 3 && t.c, 'its name and its three Parts are shown, nothing is covered');
  ok(/through the MODX Wave app/.test(t.w), 'the head says which way it goes');
  ok(t.s, 'the synth waves are not offered (the app has no word for them yet)');
  t = (await sent(p)).filter(x => !/^f0 7e/.test(x)); ok(t.length === 0, 'nothing was asked or changed on the MODX by soundLAB itself' + (t.length ? ': ' + t.slice(0, 3) : ''));

  console.log('# a pull'); a.clear();
  const from = [1, 2, 3].map(q => a.val('cutoff', q));
  await drag(p, g('cutoff'), 0, -60, { n: 40, held: async () => { t = await p.evaluate(() => App.modx.value('cutoff', 0)); } });
  await a.wait(() => a.got('drop').length, 1500);
  m = a.msgs.map(q => q.m); const gr = a.got('grab'), pu = a.got('pull'), dr = a.got('drop');
  ok(gr.length === 1 && dr.length === 1 && typeof gr[0].m.g === 'number' && gr[0].m.g === dr[0].m.g && J(gr[0].m.ids) === '["cutoff"]' && gr[0].m.part === 0, 'one grab of Brightness on every Part, one drop, the same number');
  ok(pu.length > 1 && pu.every(q => q.m.g === gr[0].m.g && q.m.by.length === 1 && Number.isInteger(q.m.by[0])), 'the pulls carry how far it is from the start');
  const last = pu[pu.length - 1].m.by[0], now = [1, 2, 3].map(q => a.val('cutoff', q));
  ok(last > 5 && J(now.map((v, i) => v - from[i])) === J([last, last, last]) && Math.round(t) === now[0], 'the app ends where the hand let go, and the page showed it at once (+' + last + ')');
  ok(a.steps() === 1 && m[0].t === 'grab' && m[m.length - 1].t === 'drop', 'one step to undo');
  a.clear(); t = await p.evaluate(async () => { const n = App.modx.grab(['resonance'], 1), t0 = performance.now(); let i = 0; while (performance.now() - t0 < 500) { App.modx.by(n, [++i % 40]); await __wait(1); } App.modx.by(n, [33]); App.modx.drop(n); return performance.now() - t0; });
  await a.wait(() => a.got('drop').length, 1500);
  l = a.got('pull').length; ok(l <= t / 1000 * 66 + 3 && a.val('resonance', 1) === 33, 'about 60 a second at most, and the last one arrives (' + l + ' in ' + Math.round(t) + ' ms)');
  await p.waitForTimeout(320);

  console.log('# what the app says is shown');
  await p.evaluate(() => { document.querySelector('#mw-tab-room').click(); SLModxWave.pick(0); });
  a.turn('volume', 1, 20); a.turn('superKnob', 0, 99); await p.waitForFunction(() => App.modx.get('volume', 1) === 20 && document.querySelector('#mw-super b').textContent === '99', null, { timeout: 2000 }).catch(() => { });
  ok(await p.evaluate(() => /volume 20,/.test(document.querySelector('.mw-orb[data-part="1"]').getAttribute('aria-label')) && document.querySelector('#mw-super b').textContent === '99'), 'turned on the MODX: the orb and the Super Knob follow');
  await p.click('#mw-details'); await p.waitForSelector('.mw-set[data-id="reverb"]'); t = await p.evaluate(() => ({ r: document.querySelector('.mw-set[data-id="reverb"]').getAttribute('aria-valuemax'), n: !!document.querySelector('.mw-set[data-id="newThing"]') }));
  ok(t.r === '100', 'the limits are the app’s own, not a copy (its Reverb ends at 100)'); ok(t.n, 'a setting this soundLAB does not know is there too');
  await p.click('#mw-details');
  await drag(p, '#mw-super', 0, 200, { n: 10, held: async () => { a.turn('superKnob', 0, 64); await p.waitForTimeout(80); t = await p.evaluate(() => App.modx.get('superKnob', 0)); } });
  ok(t < 20, 'what the hand holds stays with the hand (' + t + ')'); await p.waitForTimeout(400);

  console.log('# Undo, Compare, put back, asleep, Scenes'); a.clear();
  await p.click('#mw-undo'); await a.wait(() => a.got('undo').length, 1000); ok(J(a.got('undo').map(q => q.m)) === '[{"t":"undo"}]', 'Undo is the app’s');
  await p.click('#mw-compare'); await a.wait(() => a.s.compare, 1000); await p.waitForFunction(() => App.modx.comparing(), null, { timeout: 1500 });
  ok(await p.evaluate(() => document.getElementById('mw-compare').getAttribute('aria-pressed') === 'true'), 'Compare is on, on the page too');
  a.clear(); await drag(p, g('cutoff'), 0, -30); ok(a.got('grab').length === 0 && /Compare/.test(await text(p, '#mw-status')), 'nothing can be moved during “before”, and it says why');
  await p.click('#mw-compare'); await a.wait(() => !a.s.compare, 1000); await p.waitForFunction(() => !App.modx.comparing(), null, { timeout: 1500 });
  a.clear(); const at = await mid(p, g('cutoff')); await p.mouse.click(at.x, at.y, { button: 'right' }); await a.wait(() => a.got('back').length, 1000);
  ok(J(a.got('back').map(q => q.m)) === J([{ t: 'back', id: 'cutoff', part: 0 }]) && a.val('cutoff', 1) === from[0], 'right-click puts one setting back');
  await p.click('#mw-tab-build'); a.clear(); await p.click('.mw-rib[data-part="2"] [data-mute]'); await a.wait(() => a.got('mute').length, 1000);
  await p.waitForFunction(() => document.querySelector('.mw-rib[data-part="2"]').classList.contains('asleep'), null, { timeout: 1500 }).catch(() => { });
  ok(J(a.got('mute').map(q => q.m)) === J([{ t: 'mute', part: 2, on: true }]) && await p.evaluate(() => document.querySelector('.mw-rib[data-part="2"]').classList.contains('asleep')), 'Sleep: the Part is asleep in both');
  await p.click('.mw-rib[data-part="2"] [data-mute]'); await a.wait(() => a.s.parts[1].mute === false, 1000);
  ok(await p.evaluate(() => document.querySelector('[data-do=out]').hidden), 'Take out is not offered');
  a.clear(); await p.click('.mw-scene[data-scene="3"]'); await a.wait(() => a.got('scene').length, 1000); await p.waitForFunction(() => document.querySelector('.mw-scene[data-scene="3"]').classList.contains('here'), null, { timeout: 1500 }).catch(() => { });
  ok(J(a.got('scene').map(q => q.m)) === '[{"t":"scene","n":3}]' && await p.evaluate(() => document.querySelector('.mw-scene[data-scene="3"]').classList.contains('here')), 'a Scene is picked in the app');
  const sc = await mid(p, '.mw-scene[data-scene="5"]'); a.clear(); await p.mouse.move(sc.x, sc.y); await p.mouse.down(); await p.waitForTimeout(950); await p.mouse.up(); await p.waitForTimeout(80);
  ok(a.got('keep').length === 0 && a.msgs.every(q => q.m.t !== 'set'), 'holding a Scene keeps nothing (the app has no word for it)');

  console.log('# it lets go, it refuses');
  await p.click('#mw-tab-room'); a.clear();
  const w = await mid(p, g('cutoff')); await p.mouse.move(w.x, w.y); await p.mouse.down(); await p.mouse.move(w.x, w.y - 20, { steps: 3 }); await a.wait(() => a.got('pull').length, 1000);
  a.end(a.got('grab')[0].m.g, 'Another sound'); await p.waitForFunction(() => !SLModxWave.drag, null, { timeout: 1500 }).catch(() => { });
  ok(await p.evaluate(() => !SLModxWave.drag), 'the app ends the pull: the hand lets go'); l = a.got('pull').length; await p.mouse.move(w.x, w.y - 60, { steps: 3 }); await p.waitForTimeout(80); ok(a.got('pull').length === l, '   and nothing more is sent'); await p.mouse.up();
  a.head({ state: 'silent', fresh: false }); await p.waitForFunction(() => !document.getElementById('mw-cover').hidden, null, { timeout: 1500 }).catch(() => { });
  t = await p.evaluate(() => (document.querySelector('#mw-cover h2') || {}).textContent); ok(/does not answer/.test(t || ''), 'the MODX is off: “' + t + '”');
  a.head({ state: 'paused' }); await p.waitForTimeout(80); t = await p.evaluate(() => (document.querySelector('#mw-cover h2') || {}).textContent); ok(/rests for a moment/.test(t || ''), 'it rests: “' + t + '”');
  a.head({ state: 'ready', fresh: true }); await p.waitForFunction(() => document.getElementById('mw-cover').hidden, null, { timeout: 1500 }).catch(() => { }); ok(await p.evaluate(() => document.getElementById('mw-cover').hidden), 'back again');
  await p.evaluate(() => App.modx.wire.link.send({ t: 'load', no: 9999, part: 0 })); await p.waitForFunction(() => /can not be loaded/.test(document.getElementById('mw-status').textContent), null, { timeout: 1500 }).catch(() => { });
  ok(/can not be loaded/.test(await text(p, '#mw-status')), 'what it refuses is said in its own words');

  console.log('# another sound');
  await p.click('#mw-tab-sounds'); await p.waitForSelector('.mw-cat'); await p.click('.mw-cat[data-kind="Piano"]'); await p.waitForSelector('.mw-name[data-no="4"]');
  a.clear(); await p.click('.mw-name[data-no="4"]'); await a.wait(() => a.got('load').length, 1000); await p.waitForFunction(() => /Tap again/.test(document.querySelector('.mw-name[data-no="4"]').textContent), null, { timeout: 1500 }).catch(() => { });
  ok(J(a.got('load').map(q => q.m)) === '[{"t":"load","no":4,"part":0}]' && a.s.sound === 'App Sound', 'changes would be lost: the app asks, nothing is loaded');
  ok(/^Tap again/.test(await text(p, '.mw-name[data-no="4"]')) && await p.evaluate(() => !document.querySelector('[data-do=last]')), '   the page shows it on the sound itself');
  await p.waitForTimeout(500); ok(a.got('load').length === 1, '   and never says yes by itself');
  await p.click('.mw-name[data-no="4"]'); await a.wait(() => a.s.sound === 'Sound 4', 1000); await p.waitForFunction(() => document.getElementById('mw-sound').textContent === 'Sound 4', null, { timeout: 1500 }).catch(() => { });
  ok(J(a.got('load')[1] && a.got('load')[1].m) === '{"t":"load","no":4,"part":0,"sure":true}' && await text(p, '#mw-sound') === 'Sound 4', 'the second tap loads it');
  await p.evaluate(() => { document.querySelector('#mw-tab-build').click(); document.querySelector('[data-do=add]').click(); }); await p.waitForSelector('.mw-name[data-no="6"]'); a.clear(); await p.click('.mw-name[data-no="6"]'); await a.wait(() => a.s.parts.length === 2, 1000);
  ok(J(a.got('load').map(q => q.m)) === '[{"t":"load","no":6,"part":2}]' && a.s.parts.length === 2, 'a sound into a free Part goes straight in');
  t = (await sent(p)).filter(x => !/^f0 7e/.test(x)); ok(t.length === 0, 'through all of this soundLAB itself sent the MODX nothing' + (t.length ? ': ' + t.slice(0, 3) : ''));
  errs(p, 'the page'); await p.context().close(); await a.stop();
}

// ---------------------------------------------------------------- the promise, the LUMI, the other pages
async function thePromise(b) {
  const a = app.make(); await a.start(); a.turn('keyboard', 3, 0);
  const p = await page(b, a); let t, n;
  await linked(p); await p.evaluate(() => App.rig.settled()); await p.waitForTimeout(200);
  await p.evaluate(o => { __by[o] = []; }, OUT);
  await p.evaluate(async l => { __in(l, [0x90, 60, 100]); await __wait(30); __in(l, [0x80, 60, 0]); await __wait(60); }, LUMI);
  n = await notes(p); ok(J(n.filter(q => (q[0] & 0xF0) === 0x90 && q[2]).map(q => q[0] & 15).sort()) === '[0,1]', 'the LUMI plays the two Parts the app says the keys play, straight over MIDI (' + J(n) + ')');
  ok(n.filter(q => (q[0] & 0xF0) === 0x80 || ((q[0] & 0xF0) === 0x90 && !q[2])).length === 2, '   and lets both go');
  const lit = () => p.evaluate(() => [...document.querySelectorAll('.mw-orb.plays')].map(x => x.dataset.part).join('') + ' ' + [...document.querySelectorAll('.mw-bar.plays')].map(x => x.dataset.part).join('') + ' ' + (document.getElementById('mw-played').hidden ? '' : document.getElementById('mw-played').textContent));
  await p.evaluate(l => __in(l, [0x90, 60, 100]), LUMI); const on = await lit(); await p.evaluate(l => __in(l, [0x80, 60, 0]), LUMI); const off = await lit();
  ok(/^2 2 C3\s*100$/.test(on) && /^ {2}/.test(off), 'and the page shows what is played: its note, how hard, and that Part 2 sounds (Part 1 ends at F#2) (“' + on + '”, let go “' + off + '”)');
  await p.evaluate(async l => { for (let i = 0; i < 8; i++) { App.rig.nudge(true); __in(l, [0x90, 62, 90]); __in(l, [0x80, 62, 0]); await __wait(120); } }, LUMI);
  t = await sent(p); ok(t.length === 0, 'linked: not even “who are you?” goes to the MODX' + (t.length ? ': ' + t.slice(0, 3) : ''));

  console.log('# the Live sets page takes the promise back'); a.clear();
  await p.evaluate(() => App.switchTo('liveset')); await a.wait(() => a.got('hello').length, 1500);
  ok(a.got('hello').length === 1 && a.got('hello')[0].m.yield === false && !a.linked(), 'the app is told, before the Live sets page sends the MODX anything');
  a.clear(); await p.evaluate(() => App.switchTo('modxwave')); await a.wait(() => a.got('again').length, 1500);
  ok(J(a.got().map(q => q.m.t + (q.m.yield === undefined ? '' : '=' + q.m.yield))) === '["hello=true","again"]' && a.linked(), 'back on this page: the promise again, and the sound is read once more');
  await p.evaluate(() => App.switchTo('quiz')); await p.waitForTimeout(150); ok(a.linked() && a.clients.length === 1, 'on every other page of soundLAB the app stays awake');
  await p.evaluate(o => { __by[o] = []; }, OUT); await p.evaluate(async l => { __in(l, [0x90, 64, 100]); await __wait(30); __in(l, [0x80, 64, 0]); await __wait(60); }, LUMI);
  n = await notes(p); ok(J(n.filter(q => (q[0] & 0xF0) === 0x90 && q[2]).map(q => q[0] & 15).sort()) === '[0,1]', 'and the LUMI plays the same Parts there');
  errs(p, 'the promise'); await p.context().close(); await a.stop();
}

// ---------------------------------------------------------------- the app closes, comes back
async function comesAndGoes(b) {
  const a = app.make(); await a.start();
  const p = await page(b, a); let t, t0;
  await linked(p); await p.evaluate(() => App.rig.settled()); const port = a.port;
  await p.evaluate(o => { __by[o] = []; }, OUT); t0 = Date.now(); await a.stop();
  await p.waitForFunction(() => App.modx.via !== 'link', null, { timeout: 3000 }); await p.waitForTimeout(1500);
  t = (await sent(p)).filter(x => /^f0 43/.test(x)); ok(t.length === 0, 'the app is closed: soundLAB waits a moment (it may still be letting go of the MODX)');
  ok(await p.evaluate(() => __till(() => App.modx.via === 'midi' && App.modx.state() === 'ready' && App.modx.fresh(), 45000)) > 0 && Date.now() - t0 > 3000, 'then it reads the MODX itself');
  t = await p.evaluate(() => ({ n: document.getElementById('mw-sound').textContent, w: document.querySelector('#mw-way span').textContent, u: document.getElementById('mw-undo').disabled })); ok(t.n === 'Test Sound' && /straight over MIDI/.test(t.w) && t.u, 'the page shows what is really in the MODX, straight over MIDI, nothing to undo');
  await drag(p, g('cutoff'), 0, -40); ok(await p.evaluate(() => App.modx.undo && __modx.log.length > 0), 'it can be moved'); a.clear();
  await a.start(port); await a.wait(() => a.got('hello').length, 7000); await p.waitForTimeout(300);
  ok(a.got('hello').length === 1 && a.got('hello')[0].m.yield === false && await p.evaluate(() => App.modx.via === 'midi'), 'the app is open again: open changes stay here, it is not promised anything');
  ok(await p.evaluate(() => !document.getElementById('mw-hand').hidden) && /open too/.test(await text(p, '#mw-hand')), 'the page says so, with a button');
  await p.click('#mw-over'); await linked(p); await p.waitForFunction(() => document.getElementById('mw-hand').hidden && document.getElementById('mw-cover').hidden, null, { timeout: 2500 }).catch(() => { }); ok(await linked(p) > 0 && a.linked() && await p.evaluate(() => document.getElementById('mw-hand').hidden), 'the button hands it over'); ok(a.got('again').length === 1, '   and the app reads the sound once more');
  a.clear(); await p.evaluate(o => { __by[o] = []; }, OUT); await p.waitForTimeout(700); t = await sent(p); ok(t.length === 0, 'from then on soundLAB is quiet' + (t.length ? ': ' + t.slice(0, 3) : ''));
  errs(p, 'comes and goes'); await p.context().close(); await a.stop();
}

// ---------------------------------------------------------------- when it connects at all
async function when(b) {
  const a = app.make(); await a.start();
  await Promise.all([(async () => {
    const p = await page(b, a, { seed: { 'app.tab': 'quiz' } }); await p.waitForFunction(() => window.App && App.active === 'quiz'); await p.waitForTimeout(2300);
    ok(a.opened === 0, 'soundLAB opened on another page, this one never used: nothing is looked for');
    await p.evaluate(() => App.switchTo('modxwave')); await linked(p); ok(await p.evaluate(() => JSON.parse(localStorage.getItem('guitarlab.mw.link'))) === true, 'it answered: that is remembered on this computer');
    const n = a.opened; await p.evaluate(() => App.switchTo('quiz')); await p.reload(); await a.wait(() => a.opened > n, 5000); await a.wait(() => a.linked(), 2000);
    ok(a.opened === n + 1 && a.linked() && await p.evaluate(() => App.active === 'quiz'), 'from then on it is linked from the start, on any page'); errs(p, 'when'); await p.context().close();
  })(), (async () => {
    const p = await open(b, {}); await p.waitForFunction(() => window.App && App.modx && App.modx.via === 'midi', null, { timeout: 9000 });
    ok(await p.evaluate(() => !App.modx.wire.link.connected() && !App.modx.wire.link.tried), 'on an address the app does not let in it is never tried: straight over MIDI'); await p.context().close();
  })(), (async () => {
    const p = await page(b, { url: 'ws://127.0.0.1:9' }, {}); const t = await p.evaluate(() => __till(() => App.modx.via === 'midi' && App.modx.state() === 'ready', 45000));
    ok(t > 0 && await p.evaluate(() => __socks.length >= 1), 'no app there: the page does it itself (ready after ' + t + ' ms)'); await p.waitForTimeout(200);
    errs(p, 'no app'); await p.context().close();
  })()]);
  // a busy computer: the app is there, but its hello takes a while. It is waited for, and the MODX is asked nothing meanwhile
  const slow = app.make({ late: 1800 }); await slow.start();
  const q = await page(b, slow), t = await linked(q); await q.waitForTimeout(100);
  const asked = (await sent(q)).filter(x => /^f0 43/.test(x));
  ok(t > 0 && slow.linked() && !asked.length, 'the app answers late: it is waited for' + (asked.length ? ', but the MODX was asked ' + asked.length + ' times' : '') + ' (' + t + ' ms)');
  errs(q, 'late'); await q.context().close(); await slow.stop();
  await a.stop();
}

// (two at a time: reading a sound is about 640 questions, and a test machine has few processors)
run(async b => { await Promise.all([thePage(b), thePromise(b)]); await Promise.all([comesAndGoes(b), when(b)]); });
