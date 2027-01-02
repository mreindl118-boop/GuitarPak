// Ctrl+Z on the MIDI page (js/synthdeck.js: ONE history, App.synthDeck.undo; the MODX Wave page has its own, suite
// modxwave), against the stand-in MODX of tests/fake-modx.js and a LUMI. Checks: a knob drag is one step; undo (Ctrl+Z,
// Cmd+Z) and redo (Ctrl+Shift+Z, Ctrl+Y) send the old / new value on the Part it was turned on; a button; Scenes (the
// first tap knows the Scene, because js/modx.js has asked the MODX for it); a knob page; Reset knobs and CC sliders; a
// Program Change sent or received clears the history; a refused send keeps the step; a text box keeps its own Ctrl+Z;
// other pages ignore it; Ctrl+Z never shifts the page's keyboard an octave (plain Z still does); the Undo bar; nothing
// reaches the LUMI.
const { chromium } = require('playwright');
const path = require('path');
const env = require('./env');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const J = JSON.stringify;

(async () => {
  const browser = await chromium.launch({ executablePath: env.CHROMIUM, args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
  await ctx.addInitScript({ path: path.join(__dirname, 'fake-modx.js') });
  await ctx.addInitScript(() => {
    ['help.seen', 'help.done', 'qz.landed', 'midi.wanted'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
    const put = (k, v) => localStorage.setItem('guitarlab.' + k, JSON.stringify(v));
    put('lights.on', false); put('midi.outputId', 'output-1'); put('midihub.profile', 'yamaha'); put('app.lastTab.gear', 'midihub');
    const M = FakeModx.create({ name: 'Fake Buddy' }); M.put(0x304C00, 1);          // it is on Scene 2
    FakeModx.plug(M, { ports: ['MODX-1', 'LUMI Keys BLOCK'], out: 'MODX-1', in: 'MODX-1', lag: 1 });
    window.__to = n => window.__by[n] = window.__by[n] || [];
    window.__fromModx = bytes => __in('MODX-1', bytes);
    window.__q = (s) => document.querySelector(s);
    window.__qa = (s) => Array.from(document.querySelectorAll(s));
    window.__clear = () => { __to('MODX-1').length = 0; };
    window.__knob = cc => __q('#panel-midihub .mh-cv .mh-knob[data-cc="' + cc + '"]');
    window.__btn = id => __q('#panel-midihub .sdk-btn[data-ctl="' + id + '"]');
    // what went to the synth: channel messages as "176 74 64", SysEx as hex
    window.__cc = () => __to('MODX-1').filter(b => b[0] < 0xF0 && !/^(17[6-9]|18\d|19[01]) (64|123|120) 0$/.test(b.join(' '))).map(b => b.join(' '));
    window.__sx = () => __to('MODX-1').filter(b => b[0] === 0xF0 && b[1] === 0x43 && (b[2] & 0xF0) === 0x10).map(b => b.map(x => (x < 16 ? '0' : '') + x.toString(16).toUpperCase()).join(' '));
    window.__toast = () => { const a = document.getElementById('app-toast'), h = document.getElementById('mh-toast'); return App.active === 'midihub' ? (h && !h.hidden ? h.textContent : '') : (a ? a.textContent : ''); };
    window.__pt = (el, type, x, y) => { const r = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, clientX: r.left + x, clientY: r.top + (y == null ? r.height / 2 : y), button: 0 })); };
  });
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(env.GEAR_URL);
  await page.waitForFunction(() => window.App && App.midi && App.midi.ready && App.midi.hasOutput && App.active === 'midihub');
  const press = async (combo, ms) => { await page.keyboard.press(combo); await page.waitForTimeout(ms || 150); };
  const look = (cc) => page.evaluate((cc) => ({ knob: SLMidiHub.knob(cc), cc: __cc(), sx: __sx(), size: App.synthDeck.undo.size, toast: __toast() }), cc);

  console.log('# a knob drag is ONE step, undo and redo send the value back');
  const a = await page.evaluate(async () => {
    await App.rig.settled(); await __till(() => App.modx.scene > 0, 9000);           // the quick look at the MODX (js/modx.js)
    SLMidiHub.api.view('control'); await __wait(80);
    const U = App.synthDeck.undo; U.forget();
    const s = __knob(74), h = s.getBoundingClientRect().height / 2;
    s.scrollIntoView({ block: 'center' }); await __wait(60);   // in sight first: the knob takes the focus, and that scrolls
    const o = { before: SLMidiHub.knob(74), scene: App.modx.scene };
    __clear();
    __pt(s, 'pointerdown', 20, h); await __wait(40);
    for (let i = 1; i <= 10; i++) { __pt(s, 'pointermove', 20, h - i * 5); await __wait(25); }
    __pt(s, 'pointerup', 20, h - 50); await __wait(80);
    document.activeElement && document.activeElement.blur && document.activeElement.blur();
    o.after = SLMidiHub.knob(74); o.sent = __cc().length; o.size = U.size; o.steps = U.steps;
    __clear();
    return o;
  });
  ok(a.scene === 2, 'the Scene the MODX is on is known before anything is tapped (Scene ' + a.scene + ')');
  ok(a.after !== a.before && a.sent > 2, 'the drag moved Cutoff ' + a.before + ' to ' + a.after + ' in ' + a.sent + ' sends');
  ok(a.size.undo === 1 && a.steps[0].changes.length === 1 && a.steps[0].changes[0].from === a.before && a.steps[0].changes[0].to === a.after, 'the whole drag is one step: ' + J(a.steps));
  await press('Control+z');
  let b = await look(74);
  const strip = await page.evaluate(() => __knob(74).getAttribute('aria-valuenow'));
  ok(b.knob === a.before && b.cc.join('|') === '176 74 ' + a.before, 'Ctrl+Z sends Cutoff back to ' + a.before + ' on Part 1: ' + b.cc.join('|'));
  ok(b.size.undo === 0 && b.size.redo === 1 && +strip === a.before, 'the step moved to redo and the knob shows ' + strip);
  ok(b.toast === 'Undo: Cutoff back to ' + a.before, 'the toast says what went back: ' + b.toast);
  await page.evaluate(() => __clear());
  await press('Control+Shift+Z');
  b = await look(74);
  ok(b.knob === a.after && b.cc.join('|') === '176 74 ' + a.after && b.toast === 'Redo: Cutoff to ' + a.after, 'Ctrl+Shift+Z redoes it: ' + b.cc.join('|') + ' · ' + b.toast);
  await page.evaluate(() => __clear());
  await press('Meta+z'); b = await look(74);
  const metaOk = b.knob === a.before;
  await press('Control+y'); const y = await look(74);
  ok(metaOk && y.knob === a.after && y.size.undo === 1 && y.size.redo === 0, 'Cmd+Z (a Mac) undoes, Ctrl+Y redoes');
  await press('Control+y'); b = await look(74);
  ok(b.toast === 'Nothing to redo' && b.knob === a.after, 'nothing left to redo says so: ' + b.toast);

  console.log('# a new change after an undo drops what could be redone');
  const nr = await page.evaluate(async () => {
    const U = App.synthDeck.undo; U.forget();
    SLMidiHub.turn(73, 30); await __wait(20);
    U.undo(); const r1 = U.size.redo;
    SLMidiHub.turn(91, 90);
    return { r1, after: U.size };
  });
  ok(nr.r1 === 1 && nr.after.redo === 0 && nr.after.undo === 1, 'redo is gone after a new change: ' + J(nr));

  console.log('# buttons and Scenes: every tap is its own step');
  const c = await page.evaluate(async () => {
    __q('#sdk-tabs [data-tab="buttons"]').click(); await __wait(80);
    const U = App.synthDeck.undo; U.forget(); __clear();
    __btn('arpMaster').click(); await __wait(60);
    return { on: __sx().slice(), active: __btn('arpMaster').classList.contains('active'), size: U.size.undo };
  });
  await page.evaluate(() => __clear());
  await press('Control+z');
  const c2 = await page.evaluate(() => ({ sx: __sx(), active: __btn('arpMaster').classList.contains('active'), toast: __toast() }));
  ok(c.on[0] === 'F0 43 10 7F 1C 07 30 47 03 01 F7' && c.active && c.size === 1, 'the Arpeggiator button turned the arp on: one step');
  ok(c2.sx.join('|') === 'F0 43 10 7F 1C 07 30 47 03 00 F7' && !c2.active && c2.toast === 'Undo: Arpeggiator off', 'Ctrl+Z turns it off again and the button goes dark: ' + c2.sx.join('|') + ' · ' + c2.toast);

  const sc = await page.evaluate(async () => {
    const U = App.synthDeck.undo; U.forget(); __clear();
    __btn('scene3').click(); await __wait(60);
    __btn('scene5').click(); await __wait(60);
    return { size: U.size.undo, sent: __cc() };
  });
  ok(sc.sent.join('|') === '176 92 32|176 92 64' && sc.size === 2, 'Scene 3 then Scene 5 = two steps');
  const scenes = () => page.evaluate(() => ({ cc: __cc(), on: __qa('#panel-midihub .sdk-btn[data-ctl^="scene"].active').map(b => b.dataset.ctl), toast: __toast() }));
  await page.evaluate(() => __clear());
  await press('Control+z'); const s1 = await scenes();
  await page.evaluate(() => __clear());
  await press('Control+z'); const s2 = await scenes();
  ok(s1.cc.join('|') === '176 92 32' && s1.on.join() === 'scene3' && s1.toast === 'Undo: Scene 3', 'Ctrl+Z goes back to Scene 3: ' + J(s1));
  ok(s2.cc.join('|') === '176 92 16' && s2.on.join() === 'scene2', 'Ctrl+Z again goes back to the Scene the MODX was on (Scene 2): ' + J(s2));

  console.log('# a new sound starts a fresh history');
  const pc = await page.evaluate(async () => {
    const U = App.synthDeck.undo; U.forget();
    SLMidiHub.turn(74, 20); const before = U.size.undo;
    __q('#mh-cvnext').click(); await __wait(80);
    const afterNext = U.size.undo;
    SLMidiHub.turn(74, 25); const again = U.size.undo;
    __fromModx([0xC0, 7]); await __wait(40);
    return { before, afterNext, again, afterIn: U.size.undo };
  });
  ok(pc.before === 1 && pc.afterNext === 0, 'Next (a Program Change sent) clears the history');
  ok(pc.again === 1 && pc.afterIn === 0, 'a Program Change from the synth clears it too');
  await page.evaluate(() => __clear());
  await press('Control+z');
  b = await look(74);
  ok(b.cc.length === 0 && b.toast === 'Nothing to undo since the sound changed', 'Ctrl+Z then says why and sends nothing: ' + b.toast);

  console.log('# a refused send keeps the step');
  await page.evaluate(async () => { const U = App.synthDeck.undo; U.forget(); SLMidiHub.turn(74, 90); SLMidiHub.api.setOut('output-1'); __clear(); __to('LUMI Keys BLOCK').length = 0; });
  await press('Control+z');
  const rf = await page.evaluate(() => ({ knob: SLMidiHub.knob(74), size: App.synthDeck.undo.size, toast: __toast(), modx: __cc().length, lumi: __to('LUMI Keys BLOCK').filter(b => b[0] < 0xF0).length }));
  ok(rf.knob === 90 && rf.size.undo === 1 && rf.modx === 0 && rf.lumi === 0 && /^Not sent/.test(rf.toast), 'Synth out = the LUMI: nothing sent, the step stays, the toast says why: ' + rf.toast);
  await page.evaluate(() => SLMidiHub.api.setOut('output-0'));
  await press('Control+z');
  b = await look(74);
  ok(b.knob === 25 && b.cc.join('|') === '176 74 25', 'with the synth picked again, Ctrl+Z works (Cutoff back to 25): ' + b.cc.join('|'));

  console.log('# typing keeps its own Ctrl+Z; other pages ignore it');
  await page.evaluate(() => { const U = App.synthDeck.undo; U.forget(); SLMidiHub.turn(74, 70); const i = document.createElement('input'); i.type = 'text'; i.id = 'zz-text'; __q('#panel-midihub').appendChild(i); i.focus(); __clear(); });
  await press('Control+z');
  const tx = await page.evaluate(() => { const o = { size: App.synthDeck.undo.size.undo, knob: SLMidiHub.knob(74), cc: __cc().length }; __q('#zz-text').remove(); App.switchTo('helix'); return o; });
  ok(tx.size === 1 && tx.knob === 70 && tx.cc === 0, 'Ctrl+Z in a text box is the text box\'s own');
  await page.waitForTimeout(150);
  await press('Control+z');
  const other = await page.evaluate(() => ({ size: App.synthDeck.undo.size.undo, cc: __cc().length, active: App.active }));
  ok(other.active === 'helix' && other.size === 1 && other.cc === 0, 'on Helix Ctrl+Z does nothing to the synth');

  console.log('# arrow keys on a knob, Reset knobs, CC sliders; Ctrl+Z is not octave down');
  const h = await page.evaluate(async () => {
    App.switchTo('midihub'); await __wait(200);
    SLMidiHub.api.view('control'); __q('#sdk-tabs [data-tab="knobs"]').click(); await __wait(60);
    const U = App.synthDeck.undo; U.forget(); __clear();
    const k = __knob(71); k.focus();
    return { oct: App.store.get('midihub.oct', 4), before: SLMidiHub.knob(71), found: !!k };
  });
  for (let i = 0; i < 3; i++) await press('ArrowUp', 40);
  const h1 = await page.evaluate(() => ({ knob: SLMidiHub.knob(71), size: App.synthDeck.undo.size.undo, cc: __cc() }));
  await page.evaluate(() => __clear());
  await press('Control+z');
  const h2 = await page.evaluate(() => ({ knob: SLMidiHub.knob(71), cc: __cc(), oct: App.store.get('midihub.oct', 4), toast: __toast(), shown: __q('#panel-midihub .mh-cv .mh-knob[data-cc="71"]').getAttribute('aria-valuenow') }));
  ok(h.found && h1.knob === h.before + 3 && h1.size === 1, 'three arrow presses on Resonance = one step (' + h.before + ' to ' + h1.knob + ')');
  ok(h2.knob === h.before && h2.cc.join('|') === '176 71 ' + h.before && +h2.shown === h.before, 'Ctrl+Z puts Resonance back on the Hub card: ' + h2.cc.join('|'));
  ok(h2.oct === h.oct && h2.toast === 'Undo: Resonance back to ' + h.before, 'the Hub keyboard\'s octave did not move (' + h2.oct + '); the Hub toast says it: ' + h2.toast);
  await press('z', 60);
  const zOct = await page.evaluate(() => App.store.get('midihub.oct', 4));
  await press('x', 60);
  ok(zOct === h.oct - 1, 'plain Z still moves the Hub keyboard an octave down (' + h.oct + ' to ' + zOct + ')');

  const rs = await page.evaluate(async () => {
    const U = App.synthDeck.undo; U.forget();
    SLMidiHub.turn(74, 30); SLMidiHub.turn(7, 90); await __wait(950); // two steps
    __q('#mh-cvreset').click(); await __wait(60);
    const o = { size: U.size.undo, after: [SLMidiHub.knob(74), SLMidiHub.knob(7)] };
    __clear(); return o;
  });
  await press('Control+z');
  const rs2 = await page.evaluate(() => ({ knobs: [SLMidiHub.knob(74), SLMidiHub.knob(7)], cc: __cc(), toast: __toast(), size: App.synthDeck.undo.size.undo }));
  ok(rs.size === 3 && rs.after.join() === '64,100', 'Reset knobs is one step on top of the two turns');
  ok(rs2.knobs.join() === '30,90' && rs2.cc.indexOf('176 74 30') >= 0 && rs2.cc.indexOf('176 7 90') >= 0 && rs2.toast === 'Undo: Reset knobs' && rs2.size === 2, 'Ctrl+Z after Reset knobs puts every knob back: ' + rs2.cc.join('|'));

  const sl = await page.evaluate(async () => {
    const U = App.synthDeck.undo; U.forget();
    SLMidiHub.api.view('ccs'); await __wait(60);
    const r = __q('#panel-midihub .mh-ctl input[type=range]'), name = r.closest('.mh-ctl').querySelector('b').textContent, n = +r.closest('.mh-ctl').querySelector('.muted').textContent.replace(/\D/g, '');
    const before = +r.value;
    r.value = String(before + 40); r.dispatchEvent(new Event('input', { bubbles: true }));
    __clear();
    return { name, n, before, size: U.size.undo };
  });
  await press('Control+z');
  const sl2 = await page.evaluate(() => ({ val: +__q('#panel-midihub .mh-ctl input[type=range]').value, cc: __cc(), stored: (App.store.get('midihub.ccs', []) || [])[0] }));
  ok(sl.size === 1 && sl2.val === sl.before && sl2.cc.join('|') === '176 ' + sl.n + ' ' + sl.before && sl2.stored && sl2.stored.val === sl.before, 'a CC slider (' + sl.name + ') goes back to ' + sl.before + ' on the screen, in the store and on the synth');

  console.log('# a knob of a knob page');
  const dk = await page.evaluate(async () => {
    SLMidiHub.api.view('control'); await __wait(60);
    const U = App.synthDeck.undo; U.forget(); __clear();
    const k = __qa('#panel-midihub .mh-knob[data-ctl][data-kind="cc"]')[0];
    if (!k) return { found: false };
    k.focus();
    return { found: true, ctl: k.dataset.ctl, cc: +k.dataset.cc, before: +k.getAttribute('aria-valuenow') };
  });
  if (dk.found) {
    await press('ArrowUp', 40); await press('ArrowUp', 40);
    const dk1 = await page.evaluate(() => ({ size: App.synthDeck.undo.size.undo, cc: __cc() }));
    await page.evaluate(() => __clear());
    await press('Control+z');
    const dk2 = await page.evaluate((id) => ({ cc: __cc(), shown: +__q('#panel-midihub .mh-knob[data-ctl="' + id + '"]').getAttribute('aria-valuenow') }), dk.ctl);
    ok(dk1.size === 1 && dk1.cc.length === 2 && dk2.shown === dk.before && dk2.cc.length === 1 && / \d+ /.test(dk2.cc[0]) && dk2.cc[0].split(' ')[2] === String(dk.before), 'a page knob (' + dk.ctl + ') goes back to ' + dk.before + ': ' + dk2.cc.join('|'));
  } else ok(false, 'there is a knob page with a knob');

  console.log('# 2.7.8 the Undo bar: one tap = one whole move');
  const ub = await page.evaluate(async () => {
    App.switchTo('midihub'); SLMidiHub.api.view('control'); await __wait(250);
    const U = App.synthDeck.undo; U.forget();
    const bar = __q('#sdk-undobar'), btn = __q('#sdk-undobar [data-undo="undo"]'), rb = __q('#sdk-undobar [data-undo="redo"]');
    const o = { shown: !!bar && !bar.hidden, emptyOff: btn.disabled && rb.disabled };
    const s = __knob(74), start = SLMidiHub.knob(74);
    s.focus();
    for (let i = 0; i < 6; i++) { s.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); await __wait(60); } // six notches, one move
    s.blur(); await __wait(50);
    o.moved = SLMidiHub.knob(74) !== start; o.size = U.size; o.label = __q('#sdk-undobar .sdk-ub-what').textContent; o.on = !btn.disabled;
    __clear(); btn.click(); await __wait(80);
    o.back = SLMidiHub.knob(74) === start; o.after = U.size; o.redoOn = !rb.disabled; o.undoOff = btn.disabled;
    rb.click(); await __wait(80);
    o.redone = SLMidiHub.knob(74) !== start;
    App.switchTo('liveset'); await __wait(150); o.live = !bar.hidden;
    App.switchTo('modxwave'); await __wait(150); o.wave = bar.hidden;
    App.switchTo('helix'); await __wait(150); o.helix = bar.hidden;
    App.switchTo('midihub'); await __wait(150); o.hub = !bar.hidden;
    return o;
  });
  ok(ub.shown && ub.emptyOff, 'the Undo bar shows on the MIDI page, greyed out with nothing to undo');
  ok(ub.moved && ub.size.undo === 1 && ub.on && ub.label.length > 0, 'six arrow notches on one knob = ONE step, named on the button: ' + J([ub.size, ub.label]));
  ok(ub.back && ub.after.undo === 0 && ub.redoOn && ub.undoOff, 'one tap on Undo puts the whole move back; Redo lights up');
  ok(ub.redone, 'Redo puts it again');
  ok(ub.live && ub.hub && ub.wave && ub.helix, 'the bar is on Live sets too; not on MODX Wave (it has its own Undo) and not on Helix');

  console.log('# nothing reached the LUMI, no page errors');
  const lumi = await page.evaluate(() => __to('LUMI Keys BLOCK').filter(b => b[0] < 0xF0).filter(b => (b[0] & 0xF0) !== 0x90 && (b[0] & 0xF0) !== 0x80).length);
  ok(lumi === 0, 'no controller or program message ever went to the LUMI (' + lumi + ')');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));

  await browser.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})();
