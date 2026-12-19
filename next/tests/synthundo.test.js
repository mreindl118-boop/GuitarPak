// Ctrl+Z on the Synth pages (js/synthdeck.js: ONE history, App.synthDeck.undo),
// against a fake MODX that answers the edit-buffer dump with Matt's real "Rule"
// readback and echoes Parameter Requests, plus a LUMI. Checks: a strip drag is
// one step; undo (Ctrl+Z, Cmd+Z) and redo (Ctrl+Shift+Z, Ctrl+Y) send the old /
// new value on the Part it was turned on; a chip; Scenes (the first tap knows
// the Scene from the MODX read); a Deck knob page; the Hub's knobs, Reset knobs
// and CC sliders; the MODX view's Part edits, touch pad, Mute and "Undo my
// changes"; a Program Change sent or received clears the history; a refused
// send keeps the step; a text box keeps its own Ctrl+Z; other pages ignore it;
// Ctrl+Z on the Hub never shifts its keyboard's octave (plain Z still does);
// nothing reaches the LUMI.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const env = require('./env');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const J = JSON.stringify;
const SYX = Array.from(fs.readFileSync(path.join(__dirname, 'fixtures', 'modx-rule-readback.syx')));

(async () => {
  const browser = await chromium.launch({ executablePath: env.CHROMIUM, args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
  await ctx.addInitScript(({ syx }) => {
    ['help.seen', 'help.done', 'qz.landed', 'midi.wanted'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
    localStorage.setItem('guitarlab.lights.on', 'false');
    localStorage.setItem('guitarlab.midi.outputId', JSON.stringify('lumi'));
    localStorage.setItem('guitarlab.midihub.profile', JSON.stringify('yamaha'));
    const msgs = []; let st = -1;
    for (let i = 0; i < syx.length; i++) { if (syx[i] === 0xF0) st = i; else if (syx[i] === 0xF7 && st >= 0) { msgs.push(syx.slice(st, i + 1)); st = -1; } }
    window.__by = { lumi: [], modx1: [] }; window.__params = {};
    const modxIn = { id: 'mi', name: 'MODX-1', state: 'connected', onmidimessage: null };
    const reply = (b) => setTimeout(() => modxIn.onmidimessage && modxIn.onmidimessage({ data: new Uint8Array(b) }), 2);
    const modxOut = { id: 'modx1', name: 'MODX-1', state: 'connected', send: b => {
      const a = Array.from(b); window.__by.modx1.push(a);
      if (a[0] !== 0xF0 || a[1] !== 0x43) return;
      if ((a[2] & 0xF0) === 0x20 && a[6] === 0x0E && a[7] === 0x25) { msgs.forEach((m, i) => setTimeout(() => modxIn.onmidimessage({ data: new Uint8Array(m) }), 3 + i * 0.2)); return; }
      if ((a[2] & 0xF0) === 0x10) { window.__params[a.slice(6, 9).join(',')] = a.slice(9, a.length - 1); return; }
      if ((a[2] & 0xF0) === 0x30) { const d = window.__params[a.slice(6, 9).join(',')]; if (d) reply([0xF0, 0x43, 0x10, 0x7F, 0x1C, 0x07].concat(a.slice(6, 9), d, [0xF7])); }
    } };
    const lumiOut = { id: 'lumi', name: 'LUMI Keys BLOCK', state: 'connected', send: b => { const a = Array.from(b); if (a[0] < 0xF0) window.__by.lumi.push(a); } };
    const access = { inputs: new Map([['mi', modxIn]]), outputs: new Map([['lumi', lumiOut], ['modx1', modxOut]]), sysexEnabled: true, onstatechange: null };
    navigator.requestMIDIAccess = () => Promise.resolve(access);
    window.__fromModx = (bytes) => modxIn.onmidimessage({ data: new Uint8Array(bytes) });
    window.__wait = (ms) => new Promise(r => setTimeout(r, ms));
    window.__q = (s) => document.querySelector(s);
    window.__qa = (s) => Array.from(document.querySelectorAll(s));
    window.__clear = () => { __by.modx1.length = 0; };
    // what went to the synth: channel messages as "176 74 64", SysEx as hex
    window.__cc = () => __by.modx1.filter(b => b[0] < 0xF0 && !/^(17[6-9]|18\d|19[01]) (64|123|120) 0$/.test(b.join(' '))).map(b => b.join(' '));
    window.__sx = () => __by.modx1.filter(b => b[0] === 0xF0).map(b => b.map(x => (x < 16 ? '0' : '') + x.toString(16).toUpperCase()).join(' '));
    window.__toast = () => { const a = document.getElementById('app-toast'), h = document.getElementById('mh-toast'); return App.active === 'midihub' ? (h && !h.hidden ? h.textContent : '') : (a ? a.textContent : ''); };
    window.__pt = (el, type, x, y) => { const r = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, clientX: r.left + x, clientY: r.top + (y == null ? r.height / 2 : y), button: 0 })); };
  }, { syx: SYX });
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(env.GEAR_URL);
  await page.waitForFunction(() => window.App && App.midi && App.midi.ready && App.midi.hasOutput && App.active === 'deck');
  const press = async (combo, ms) => { await page.keyboard.press(combo); await page.waitForTimeout(ms || 150); };
  const look = (cc) => page.evaluate((cc) => ({ knob: SLMidiHub.knob(cc), cc: __cc(), sx: __sx(), size: App.synthDeck.undo.size, toast: __toast() }), cc);

  console.log('# the Deck: a strip drag is ONE step, undo and redo send the value back');
  const a = await page.evaluate(async () => {
    App.switchTo('deck');
    for (let i = 0; i < 60 && !SLDeckModx.state().perf; i++) await __wait(100); // the MODX view reads the sound once
    await __wait(300);
    const U = App.synthDeck.undo; U.forget();
    const s = __q('#panel-deck .st-strip[data-cc="74"]'), w = s.getBoundingClientRect().width;
    const o = { before: SLMidiHub.knob(74), perf: !!SLDeckModx.state().perf, scene: SLDeckModx.state().scene };
    __clear();
    __pt(s, 'pointerdown', w * 0.5); await __wait(40);
    for (let i = 1; i <= 10; i++) { __pt(s, 'pointermove', w * (0.5 + i * 0.03)); await __wait(25); }
    __pt(s, 'pointerup', w * 0.8); await __wait(80);
    document.activeElement && document.activeElement.blur && document.activeElement.blur();
    o.after = SLMidiHub.knob(74); o.sent = __cc().length; o.size = U.size; o.steps = U.steps;
    __clear();
    return o;
  });
  ok(a.perf, 'the MODX view read the Performance (scene ' + a.scene + ')');
  ok(a.after !== a.before && a.sent > 2, 'the drag moved Cutoff ' + a.before + ' to ' + a.after + ' in ' + a.sent + ' sends');
  ok(a.size.undo === 1 && a.steps[0].changes.length === 1 && a.steps[0].changes[0].from === a.before && a.steps[0].changes[0].to === a.after, 'the whole drag is one step: ' + J(a.steps));
  await press('Control+z');
  let b = await look(74);
  const strip = await page.evaluate(() => __q('#panel-deck .st-strip[data-cc="74"]').getAttribute('aria-valuenow'));
  ok(b.knob === a.before && b.cc.join('|') === '176 74 ' + a.before, 'Ctrl+Z sends Cutoff back to ' + a.before + ' on Part 1: ' + b.cc.join('|'));
  ok(b.size.undo === 0 && b.size.redo === 1 && +strip === a.before, 'the step moved to redo and the strip shows ' + strip);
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
    App.synthDeck.perform.turn(73, 30); await __wait(20);
    U.undo(); const r1 = U.size.redo;
    App.synthDeck.perform.turn(91, 90);
    return { r1, after: U.size };
  });
  ok(nr.r1 === 1 && nr.after.redo === 0 && nr.after.undo === 1, 'redo is gone after a new change: ' + J(nr));

  console.log('# chips and Scenes: every tap is its own step');
  const c = await page.evaluate(async () => {
    const U = App.synthDeck.undo; U.forget(); __clear();
    const chip = () => __q('#panel-deck [data-chip="arpMaster"]');
    chip().click(); await __wait(60);
    return { on: __sx().slice(), active: chip().classList.contains('active'), size: U.size.undo };
  });
  await page.evaluate(() => __clear());
  await press('Control+z');
  const c2 = await page.evaluate(() => ({ sx: __sx(), active: __q('#panel-deck [data-chip="arpMaster"]').classList.contains('active'), toast: __toast() }));
  ok(c.on[0] === 'F0 43 10 7F 1C 07 30 47 03 01 F7' && c.active && c.size === 1, 'the Arpeggiator chip turned the arp on: one step');
  ok(c2.sx.join('|') === 'F0 43 10 7F 1C 07 30 47 03 00 F7' && !c2.active && c2.toast === 'Undo: Arpeggiator off', 'Ctrl+Z turns it off again and the chip goes dark: ' + c2.sx.join('|') + ' · ' + c2.toast);

  const sc = await page.evaluate(async () => {
    const U = App.synthDeck.undo; U.forget(); __clear();
    const first = SLDeckModx.state().scene;
    __q('#panel-deck [data-chip="scene3"]').click(); await __wait(60);
    __q('#panel-deck [data-chip="scene5"]').click(); await __wait(60);
    return { first, size: U.size.undo, sent: __cc() };
  });
  ok(sc.first >= 1 && sc.sent.join('|') === '176 92 32|176 92 64' && sc.size === 2, 'Scene 3 then Scene 5 = two steps (the MODX said Scene ' + sc.first + ' before)');
  await page.evaluate(() => __clear());
  await press('Control+z');
  const s1 = await page.evaluate(() => ({ cc: __cc(), on: __qa('#panel-deck .st-scene.active, #panel-deck [data-chip^="scene"].active').map(b => b.dataset.chip), toast: __toast() }));
  await page.evaluate(() => __clear());
  await press('Control+z');
  const s2 = await page.evaluate(() => ({ cc: __cc(), on: __qa('#panel-deck [data-chip^="scene"].active').map(b => b.dataset.chip), toast: __toast() }));
  ok(s1.cc.join('|') === '176 92 32' && s1.on.indexOf('scene3') >= 0 && s1.toast === 'Undo: Scene 3', 'Ctrl+Z goes back to Scene 3: ' + J(s1));
  ok(s2.cc.join('|') === '176 92 ' + (sc.first - 1) * 16 && s2.on.indexOf('scene' + sc.first) >= 0, 'Ctrl+Z again goes back to the Scene the MODX was on (Scene ' + sc.first + '): ' + J(s2));

  console.log('# a new sound starts a fresh history');
  const pc = await page.evaluate(async () => {
    const U = App.synthDeck.undo; U.forget();
    App.synthDeck.perform.turn(74, 20); const before = U.size.undo;
    __q('#st-next').click(); await __wait(80);
    const afterNext = U.size.undo;
    App.synthDeck.perform.turn(74, 25); const again = U.size.undo;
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
  await page.evaluate(async () => { const U = App.synthDeck.undo; U.forget(); App.synthDeck.perform.turn(74, 90); SLMidiHub.api.setOut('lumi'); __clear(); __by.lumi.length = 0; });
  await press('Control+z');
  const rf = await page.evaluate(() => ({ knob: SLMidiHub.knob(74), size: App.synthDeck.undo.size, toast: __toast(), modx: __cc().length, lumi: __by.lumi.length }));
  ok(rf.knob === 90 && rf.size.undo === 1 && rf.modx === 0 && rf.lumi === 0 && /^Not sent/.test(rf.toast), 'Synth out = the LUMI: nothing sent, the step stays, the toast says why: ' + rf.toast);
  await page.evaluate(() => SLMidiHub.api.setOut('modx1'));
  await press('Control+z');
  b = await look(74);
  ok(b.knob === 25 && b.cc.join('|') === '176 74 25', 'with the synth picked again, Ctrl+Z works (Cutoff back to 25): ' + b.cc.join('|'));

  console.log('# typing keeps its own Ctrl+Z; other pages ignore it');
  await page.evaluate(() => { const U = App.synthDeck.undo; U.forget(); App.synthDeck.perform.turn(74, 70); const i = document.createElement('input'); i.type = 'text'; i.id = 'zz-text'; __q('#panel-deck').appendChild(i); i.focus(); __clear(); });
  await press('Control+z');
  const tx = await page.evaluate(() => { const o = { size: App.synthDeck.undo.size.undo, knob: SLMidiHub.knob(74), cc: __cc().length }; __q('#zz-text').remove(); App.switchTo('helix'); return o; });
  ok(tx.size === 1 && tx.knob === 70 && tx.cc === 0, 'Ctrl+Z in a text box is the text box\'s own');
  await page.waitForTimeout(150);
  await press('Control+z');
  const other = await page.evaluate(() => ({ size: App.synthDeck.undo.size.undo, cc: __cc().length, active: App.active }));
  ok(other.active === 'helix' && other.size === 1 && other.cc === 0, 'on Helix (not a Synth page) Ctrl+Z does nothing to the synth');

  console.log('# the Hub: knobs, Reset knobs, CC sliders; Ctrl+Z is not octave down');
  const h = await page.evaluate(async () => {
    App.switchTo('midihub'); await __wait(200);
    SLMidiHub.api.view('control'); await __wait(60);
    const U = App.synthDeck.undo; U.forget(); __clear();
    const k = __q('#panel-midihub .mh-cv .mh-knob[data-cc="71"]'); k.focus();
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

  console.log('# a Deck knob page knob (Hub > Knobs)');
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
  } else ok(false, 'a Deck knob page knob is on the Hub');

  console.log('# the MODX view: Part edits, the touch pad, Mute, "Undo my changes"');
  const m0 = await page.evaluate(async () => {
    App.switchTo('deck'); await __wait(300);
    for (let i = 0; i < 40 && (!SLDeckModx.state().perf || SLDeckModx.state().reading); i++) await __wait(100);
    const U = App.synthDeck.undo; U.forget(); __clear();
    __q('[data-shape="2"]').click(); await __wait(40);
    const cut = __q('input[data-part="2"][data-field="cutoff"]');
    cut.value = '-20'; cut.dispatchEvent(new Event('input', { bubbles: true })); cut.dispatchEvent(new Event('change', { bubbles: true }));
    await __wait(500);
    const o = { cut: SLDeckModx.state().perf.parts[1].cutoff, size: U.size.undo, undoBtn: !__q('#dx-undo').hidden, sx: __sx().filter(x => x.startsWith('F0 43 10')) };
    __clear(); return o;
  });
  await press('Control+z', 500);
  const m1 = await page.evaluate(() => ({ cut: SLDeckModx.state().perf.parts[1].cutoff, sx: __sx().filter(x => x.startsWith('F0 43 10')), undoBtn: !__q('#dx-undo').hidden, toast: __toast(), slider: +__q('input[data-part="2"][data-field="cutoff"]').value, check: __q('[data-dxcheck="2"]').textContent }));
  ok(m0.cut === -20 && m0.size === 1 && m0.undoBtn && m0.sx[0] === 'F0 43 10 7F 1C 07 31 01 50 2C F7', 'Part 2 Cutoff -20 is one step');
  ok(m1.cut === 0 && m1.sx.join('|') === 'F0 43 10 7F 1C 07 31 01 50 40 F7' && m1.slider === 0 && !m1.undoBtn, 'Ctrl+Z sends Cutoff 0 back to the MODX, the slider follows, "Undo my changes" hides: ' + m1.sx.join('|'));
  ok(m1.toast === 'Undo: Part 2 Cutoff back to 0' && /Checked/.test(m1.check), 'it is read back and Checked: ' + m1.toast + ' · ' + m1.check);
  await page.evaluate(() => __clear());
  await press('Control+Shift+Z', 500);
  const m2 = await page.evaluate(() => ({ cut: SLDeckModx.state().perf.parts[1].cutoff, sx: __sx().filter(x => x.startsWith('F0 43 10')), undoBtn: !__q('#dx-undo').hidden }));
  ok(m2.cut === -20 && m2.sx.join('|') === 'F0 43 10 7F 1C 07 31 01 50 2C F7' && m2.undoBtn, 'Ctrl+Shift+Z sends -20 again and "Undo my changes" is back');

  const pd = await page.evaluate(async () => {
    __q('#dx-undo').click(); await __wait(100);
    const U = App.synthDeck.undo, gone = U.size.undo;
    U.forget(); __clear();
    const padEl = __q('.dx-pad[data-pad="spec"]'), r = padEl.getBoundingClientRect();
    const ev = (type, fx, fy) => padEl.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 3, isPrimary: true, clientX: r.left + r.width * fx, clientY: r.top + r.height * fy }));
    ev('pointerdown', 0.3, 0.3); await __wait(60); ev('pointermove', 0.25, 0.25); await __wait(60); ev('pointermove', 0.2, 0.2); await __wait(60); ev('pointerup', 0.2, 0.2);
    await __wait(400);
    const st = SLDeckModx.state();
    const o = { gone, size: U.size.undo, steps: U.steps, cut: st.perf.parts.map(p => p.cutoff), res: st.perf.parts.map(p => p.resonance) };
    __clear(); return o;
  });
  await press('Control+z', 600);
  const pd2 = await page.evaluate(() => { const st = SLDeckModx.state(); return { cut: st.perf.parts.map(p => p.cutoff), res: st.perf.parts.map(p => p.resonance), n: __sx().filter(x => x.startsWith('F0 43 10')).length, toast: __toast() }; });
  ok(pd.gone === 0, '"Undo my changes" also drops its Ctrl+Z steps');
  ok(pd.size === 1 && pd.steps[0].changes.length === 12 && pd.cut.every(v => v < -20) && pd.res.every(v => v > 20), 'one stroke on the pad = one step for 6 Parts x 2 values: ' + pd.steps[0].label);
  ok(pd2.cut.every(v => v === 0) && pd2.res.every(v => v === 0) && pd2.n === 12 && pd2.toast === 'Undo: Cutoff and Resonance on all Parts', 'Ctrl+Z puts all twelve back (after "Undo my changes" too): ' + pd2.toast + ' ' + J({ cut: pd2.cut, res: pd2.res, n: pd2.n }));

  const mu = await page.evaluate(async () => {
    const U = App.synthDeck.undo; U.forget(); __clear();
    __q('[data-mute="5"]').click(); await __wait(400);
    const o = { muted: SLDeckModx.state().perf.parts[4].mute, size: U.size.undo };
    __clear(); return o;
  });
  await press('Control+z', 500);
  const mu2 = await page.evaluate(() => ({ muted: SLDeckModx.state().perf.parts[4].mute, sx: __sx().filter(x => x.startsWith('F0 43 10')), btn: __q('[data-mute="5"]').textContent, toast: __toast(), lumi: __by.lumi.length }));
  ok(mu.muted && mu.size === 1 && !mu2.muted && mu2.sx.join('|') === 'F0 43 10 7F 1C 07 31 04 18 00 F7' && mu2.btn === 'Mute' && mu2.toast === 'Undo: Part 5 unmuted', 'Mute Part 5, then Ctrl+Z unmutes it: ' + mu2.toast);

  console.log('# 2.7.8 the Undo bar: one tap = one whole move, on every Synth page');
  const ub = await page.evaluate(async () => {
    App.switchTo('deck'); await __wait(250);
    const U = App.synthDeck.undo; U.forget();
    const bar = __q('#sdk-undobar'), btn = __q('#sdk-undobar [data-undo="undo"]'), rb = __q('#sdk-undobar [data-undo="redo"]');
    const o = { shown: !!bar && !bar.hidden, emptyOff: btn.disabled && rb.disabled };
    const s = __q('#panel-deck .st-strip[data-cc="74"]'), start = SLMidiHub.knob(74);
    s.focus();
    for (let i = 0; i < 6; i++) { s.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); await __wait(60); } // six notches, one move
    s.blur(); await __wait(50);
    o.moved = SLMidiHub.knob(74) !== start; o.size = U.size; o.label = __q('#sdk-undobar .sdk-ub-what').textContent; o.on = !btn.disabled;
    __clear(); btn.click(); await __wait(80);
    o.back = SLMidiHub.knob(74) === start; o.after = U.size; o.redoOn = !rb.disabled; o.undoOff = btn.disabled;
    rb.click(); await __wait(80);
    o.redone = SLMidiHub.knob(74) !== start;
    App.switchTo('liveset'); await __wait(150); o.live = !bar.hidden;
    App.switchTo('midihub'); await __wait(150); o.hub = !bar.hidden;
    App.switchTo('helix'); await __wait(150); o.helix = bar.hidden;
    App.switchTo('deck'); await __wait(150);
    return o;
  });
  ok(ub.shown && ub.emptyOff, 'the Undo bar shows on the Deck, greyed out with nothing to undo');
  ok(ub.moved && ub.size.undo === 1 && ub.on && ub.label.length > 0, 'six arrow notches on one strip = ONE step, named on the button: ' + J([ub.size, ub.label]));
  ok(ub.back && ub.after.undo === 0 && ub.redoOn && ub.undoOff, 'one tap on Undo puts the whole move back; Redo lights up');
  ok(ub.redone, 'Redo puts it again');
  ok(ub.live && ub.hub && ub.helix, 'the bar is on Live and the Hub too, not on Helix');

  console.log('# nothing reached the LUMI, no page errors');
  const lumi = await page.evaluate(() => __by.lumi.filter(b => (b[0] & 0xF0) !== 0x90 && (b[0] & 0xF0) !== 0x80).length);
  ok(lumi === 0, 'no controller or program message ever went to the LUMI (' + lumi + ')');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));

  await browser.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})();
