// The Deck's MODX view (js/synthdeck-modx.js + js/modx-lib.js): against a fake
// MODX that answers the edit-buffer dump request with a REAL readback from
// Matt's MODX8+ ("Rule", tests/fixtures/modx-rule-readback.syx) and echoes
// Parameter Requests like the hardware. Checks: the real Performance name and
// tags, the keyboard map lanes + lit keys, Parts strips, Shape edits as cited
// Parameter Changes + read-back "Checked", Undo, mute, scene dots, the
// Playing tiles (chord, velocity, Parts, bend, clock), the sound picture from
// Chromium's fake audio device + a fed test frame, nothing to the LUMI, no
// SysEx outside the allow-list, a non-MODX synth hides the MODX cards.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const env = require('./env');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const SYX = Array.from(fs.readFileSync(path.join(__dirname, 'fixtures', 'modx-rule-readback.syx')));

async function newPage(browser, opts) {
  opts = opts || {};
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1280, height: 1000 }, deviceScaleFactor: opts.dsf || 1 });
  await ctx.addInitScript(({ syx, synthName }) => {
    ['help.seen', 'help.done', 'qz.landed', 'midi.wanted'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
    localStorage.setItem('guitarlab.lights.on', 'false');
    localStorage.setItem('guitarlab.midi.outputId', JSON.stringify('lumi'));
    localStorage.setItem('guitarlab.midihub.profile', JSON.stringify('yamaha'));
    // the real readback split into messages
    const msgs = []; let st = -1;
    for (let i = 0; i < syx.length; i++) { if (syx[i] === 0xF0) st = i; else if (syx[i] === 0xF7 && st >= 0) { msgs.push(syx.slice(st, i + 1)); st = -1; } }
    window.__by = { lumi: [], modx1: [] }; window.__params = {};
    const modxIn = { id: 'mi', name: synthName, state: 'connected', onmidimessage: null };
    const reply = (b) => setTimeout(() => modxIn.onmidimessage && modxIn.onmidimessage({ data: new Uint8Array(b) }), 2);
    const modxOut = { id: 'modx1', name: synthName, state: 'connected', send: b => {
      const a = Array.from(b); window.__by.modx1.push(a);
      if (a[0] !== 0xF0 || a[1] !== 0x43) return;
      if ((a[2] & 0xF0) === 0x20 && a[6] === 0x0E && a[7] === 0x25) { msgs.forEach((m, i) => setTimeout(() => modxIn.onmidimessage({ data: new Uint8Array(m) }), 3 + i * 0.2)); return; } // dump request
      if ((a[2] & 0xF0) === 0x10) { const k = a.slice(6, 9).join(','); window.__params[k] = a.slice(9, a.length - 1); return; } // parameter change: remember
      if ((a[2] & 0xF0) === 0x30) { const k = a.slice(6, 9).join(','); const d = window.__params[k]; if (d) reply([0xF0, 0x43, 0x10, 0x7F, 0x1C, 0x07].concat(a.slice(6, 9), d, [0xF7])); } // parameter request: echo
    } };
    const lumiOut = { id: 'lumi', name: 'LUMI Keys BLOCK', state: 'connected', send: b => { const a = Array.from(b); if (a[0] < 0xF0) window.__by.lumi.push(a); } };
    const access = { inputs: new Map([['mi', modxIn]]), outputs: new Map([['lumi', lumiOut], ['modx1', modxOut]]), sysexEnabled: true, onstatechange: null };
    navigator.requestMIDIAccess = () => Promise.resolve(access);
    window.__fromModx = (bytes) => modxIn.onmidimessage({ data: new Uint8Array(bytes) });
    window.__wait = (ms) => new Promise(r => setTimeout(r, ms));
    window.__hx = (b) => b.map(x => (x < 16 ? '0' : '') + x.toString(16).toUpperCase()).join(' ');
    window.__q = (s) => document.querySelector(s);
    window.__qa = (s) => Array.from(document.querySelectorAll(s));
  }, { syx: SYX, synthName: opts.synth || 'MODX-1' });
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(env.GEAR_URL);
  await page.waitForFunction(() => window.App && App.midi && App.midi.ready && App.midi.hasOutput && App.active === 'deck');
  return { ctx, page, errs };
}

(async () => {
  const browser = await chromium.launch({ executablePath: env.CHROMIUM, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  let { ctx, page, errs } = await newPage(browser, { dsf: process.env.SL_SHOTS ? 2 : 1 });

  console.log('# reading the MODX when the Deck opens');
  const r = await page.evaluate(async () => {
    App.switchTo('deck');
    for (let i = 0; i < 60 && !(SLDeckModx.state().perf); i++) await __wait(100);
    const s = SLDeckModx.state();
    return { name: __q('#st-nowname').textContent, tags: __q('#dx-info').textContent, parts: s.perf && s.perf.parts.length,
      req: __by.modx1.filter(b => b[0] === 0xF0).map(__hx), lanes: __qa('#dx-lanes .dx-lane').length,
      strips: __qa('#dx-parts .dx-part').length, partNames: __qa('#dx-parts .dx-pname b').map(b => b.textContent),
      offKeys: __qa('.dx-kbd rect.off').length, cardsHidden: __qa('.dx-modx').map(c => c.hidden), dots: __qa('#dx-scenes .dx-scene').length };
  });
  ok(r.name === 'Rule', 'the Now card shows the real Performance name: ' + r.name);
  ok(/112/.test(r.tags) && /6/.test(r.tags) && /HD HALL/.test(r.tags) && /ENSEMBLE DETUNE/.test(r.tags), 'tags: tempo, Parts, reverb, variation');
  ok(r.req.length === 1 && r.req[0] === 'F0 43 20 7F 1C 07 0E 25 00 F7', 'exactly one read: the edit-buffer dump request ' + r.req.join(' | '));
  ok(r.parts === 6 && r.strips === 6 && r.lanes === 6, 'six Parts: strips + map lanes');
  ok(r.partNames[0] === "Classic 80's DX7 EP" && r.partNames[3] === 'FM The DX E.Bass', 'Part names from the dump');
  ok(r.offKeys === 0, 'Rule covers all 88 keys, so none are dimmed (' + r.offKeys + ')');
  ok(r.cardsHidden.every(h => h === false), 'MODX cards visible');
  ok(r.dots === 8, 'eight scene dot rows');

  console.log('# Playing: notes, chord, Parts, velocity, bend, clock');
  const p = await page.evaluate(async () => {
    __fromModx([0x90, 60, 100]); __fromModx([0x90, 64, 90]); __fromModx([0x90, 67, 80]);
    __fromModx([0xE0, 0, 96]); __fromModx([0xB0, 74, 33]);
    for (let i = 0; i < 40; i++) { __fromModx([0xF8]); await __wait(1000 / 48); } // ~ 125 BPM
    await __wait(50);
    const s = SLDeckModx.state(), o = { chord: s.chord, play: __q('#dx-playgrid').textContent, lit: __qa('.dx-kbd rect.lit').length, clock: s.clockBpm };
    __fromModx([0x80, 60, 0]); __fromModx([0x80, 64, 0]); __fromModx([0x80, 67, 0]);
    o.after = __qa('.dx-kbd rect.lit').length;
    return o;
  });
  ok(p.chord === 'C', 'chord from held keys: ' + p.chord);
  ok(/C3 E3 G3/.test(p.play), 'held notes in MODX names (middle C = C3)');
  ok(/DX7 EP/.test(p.play) && /Aah Choir/.test(p.play), 'the Parts a key plays are named');
  ok(/80/.test(p.play) && /Cutoff/.test(p.play), 'velocity + last control (Cutoff 33)');
  ok(p.lit === 3 && p.after === 0, 'played keys light and go dark');
  ok(p.clock > 100 && p.clock < 160, 'MIDI clock tempo ' + p.clock);

  console.log('# Playing panel keeps its size as notes come and go');
  for (const vp of [{ width: 1280, height: 1000 }, { width: 820, height: 1180 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(vp); await page.waitForTimeout(150);
    const hs = await page.evaluate(async () => {
      const g = __q('#dx-playgrid'), out = [], m = () => out.push(g.offsetHeight);
      m();
      __fromModx([0x90, 31, 40]); await __wait(30); m();
      [35, 38, 40, 43, 47, 50, 52, 55, 59].forEach(n => __fromModx([0x90, n, 127])); await __wait(30); m();
      __fromModx([0xB0, 74, 99]); await __wait(30); m();
      [31, 35, 38, 40, 43, 47, 50, 52, 55, 59].forEach(n => __fromModx([0x80, n, 0])); await __wait(30); m();
      return out;
    });
    ok(new Set(hs).size === 1, 'width ' + vp.width + ': Playing panel ' + [...new Set(hs)].join('/') + ' px tall with no notes, one note, ten notes');
  }
  await page.setViewportSize({ width: 1280, height: 1000 });

  console.log('# Shape edits: cited Parameter Changes, read back, Undo');
  const e = await page.evaluate(async () => {
    __by.modx1.length = 0;
    __q('[data-shape="2"]').click(); await __wait(30);
    const cut = __q('input[data-part="2"][data-field="cutoff"]');
    cut.value = '-20'; cut.dispatchEvent(new Event('input', { bubbles: true })); cut.dispatchEvent(new Event('change', { bubbles: true }));
    await __wait(700);
    const o = { sent: __by.modx1.map(__hx), check: __q('[data-dxcheck="2"]').textContent, undo: !__q('#dx-undo').hidden, shapeOpen: !!__q('.dx-pshape') };
    __by.modx1.length = 0;
    __q('[data-mute="5"]').click(); await __wait(500);
    o.mute = __by.modx1.map(__hx); o.muted = SLDeckModx.state().perf.parts[4].mute; o.laneMuted = __qa('#dx-lanes .dx-lane')[4].classList.contains('muted');
    __by.modx1.length = 0;
    __q('#dx-undo').click(); await __wait(100);
    o.undo2 = __by.modx1.map(__hx); o.after = SLDeckModx.state().perf.parts[1].cutoff; o.unmuted = !SLDeckModx.state().perf.parts[4].mute;
    o.lumi = __by.lumi.length;
    return o;
  });
  ok(e.shapeOpen, 'Shape opens Cutoff / Resonance / Attack / Release / Reverb / Variation');
  ok(e.sent[0] === 'F0 43 10 7F 1C 07 31 01 50 2C F7', 'Part 2 cutoff -20 = Parameter Change 31 01 50 2C: ' + e.sent[0]);
  ok(e.sent.includes('F0 43 30 7F 1C 07 31 01 50 F7'), 'then a Parameter Request reads it back');
  ok(/Checked/.test(e.check), 'the strip says Checked on the MODX: ' + e.check);
  ok(e.mute[0] === 'F0 43 10 7F 1C 07 31 04 18 01 F7' && e.muted && e.laneMuted, 'Mute Part 5 sends 31 04 18 01, map lane dims');
  ok(e.undo2.includes('F0 43 10 7F 1C 07 31 01 50 40 F7') && e.undo2.includes('F0 43 10 7F 1C 07 31 04 18 00 F7') && e.after === 0 && e.unmuted, 'Undo puts both back');
  ok(e.lumi === 0, 'nothing reached the LUMI');

  console.log('# touch pads: drag a point, values go to the Parts, sliders + coach follow');
  const t = await page.evaluate(async () => {
    __by.modx1.length = 0;
    const padEl = __q('.dx-pad[data-pad="spec"]'), r = padEl.getBoundingClientRect();
    const ev = (type, fx, fy) => padEl.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 3, isPrimary: true, clientX: r.left + r.width * fx, clientY: r.top + r.height * fy }));
    ev('pointerdown', 0.25, 0.25); await __wait(60); ev('pointermove', 0.2, 0.2); await __wait(60); ev('pointerup', 0.2, 0.2);
    await __wait(700);
    const st = SLDeckModx.state(), sent = __by.modx1.map(__hx);
    const o = { cut: st.perf.parts.map(p => p.cutoff), res: st.perf.parts.map(p => p.resonance), coach: __q('#dx-coach').textContent,
      chg: sent.filter(x => / 07 31 0[0-5] 5[01] /.test(x) && x.startsWith('F0 43 10')).length, slider: (__q('input[data-part="2"][data-field="cutoff"]') || {}).value,
      checks: __qa('.dx-check.ok').length };
    // one Part only
    __q('[data-target="3"]').click(); __by.modx1.length = 0;
    const p2 = __q('.dx-pad[data-pad="wave"]'), r2 = p2.getBoundingClientRect();
    p2.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 4, clientX: r2.left + r2.width * 0.9, clientY: r2.top + r2.height * 0.5 }));
    p2.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 4, clientX: r2.left + r2.width * 0.9, clientY: r2.top + r2.height * 0.5 }));
    await __wait(300);
    o.only3 = __by.modx1.filter(b => b[2] === 0x10).every(b => b[7] === 2); o.att3 = SLDeckModx.state().perf.parts[2].attack; o.coach2 = __q('#dx-coach').textContent;
    __q('[data-target="0"]').click();
    __q('#dx-undo').click(); await __wait(100);
    o.back = SLDeckModx.state().perf.parts.every(p => p.cutoff === 0 && p.attack === 0);
    return o;
  });
  ok(t.cut.every(v => v === t.cut[0] && v < -30) && t.res.every(v => v > 30), 'All Parts: cutoff down (' + t.cut[0] + '), resonance up (' + t.res[0] + ')');
  ok(t.chg >= 12, 'Parameter Changes for cutoff + resonance on all six Parts (' + t.chg + ')');
  ok(t.slider === String(t.cut[0]), 'the open Part 2 Cutoff slider follows the pad');
  ok(/Cutoff down|Resonance up/.test(t.coach) && /All Parts/.test(t.coach), 'coach explains the move: ' + t.coach.slice(0, 80));
  ok(t.checks >= 6, 'each Part read back as Checked (' + t.checks + ')');
  ok(t.only3 && t.att3 > 40 && /Attack up/.test(t.coach2), 'target Part 3 only: Attack up, coach says so ' + JSON.stringify([t.only3, t.att3, t.coach2]));
  ok(t.back, 'Undo puts every pad change back');

  console.log('# the coach box keeps one height while you drag, so the pads never jump');
  for (const vp of [{ width: 1280, height: 1000 }, { width: 820, height: 1180 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(vp); await page.waitForTimeout(150);
    const h = await page.evaluate(async () => {
      const box = __q('#dx-coach'), out = [];
      const drag = async (pk, pts) => { const el = __q('.dx-pad[data-pad="' + pk + '"]');
        for (const [fx, fy] of pts) { const r = el.getBoundingClientRect(); const o = { bubbles: true, cancelable: true, pointerId: 9, isPrimary: true, clientX: r.left + r.width * fx, clientY: r.top + r.height * fy };
          el.dispatchEvent(new PointerEvent('pointerdown', o)); el.dispatchEvent(new PointerEvent('pointermove', o)); el.dispatchEvent(new PointerEvent('pointerup', o));
          await __wait(40); out.push([box.offsetHeight, Math.round(el.getBoundingClientRect().top), box.textContent.slice(0, 30)]); } };
      await drag('spec', [[0.9, 0.1], [0.2, 0.9], [0.8, 0.8], [0.1, 0.1], [0.5, 0.5]]);
      await __wait(1600);
      await drag('wave', [[0.9, 0.1], [0.2, 0.9], [0.8, 0.8], [0.1, 0.2]]);
      __q('#dx-undo') && __q('#dx-undo').click(); await __wait(100);
      return out;
    });
    const hs = new Set(h.map(x => x[0])), tops = new Set(h.slice(0, 5).map(x => x[1]));
    ok(hs.size === 1 && tops.size === 1, 'width ' + vp.width + ': coach box ' + [...hs].join('/') + ' px tall for every message, spectrum pad top ' + [...tops].join('/'));
  }
  await page.setViewportSize({ width: 1280, height: 1000 });

  console.log('# safety: the deck funnel refuses SysEx outside the allow-list');
  const s = await page.evaluate(() => {
    __by.modx1.length = 0;
    const a = App.synthDeck.perform.sysex([0xF0, 0x43, 0x10, 0x7F, 0x1C, 0x07, 0x00, 0x00, 0x00, 0x01, 0xF7]); // System block
    const b = App.synthDeck.perform.sysex([0xF0, 0x43, 0x00, 0x7F, 0x1C, 0x00, 0x04, 0x07, 0x0E, 0x25, 0x00, 0x46, 0xF7]); // a bulk WRITE
    return { a, b, n: __by.modx1.length };
  });
  ok(!s.a && !s.b && s.n === 0, 'System writes and bulk writes are never sent');

  console.log('# program change re-reads');
  const pc = await page.evaluate(async () => {
    __by.modx1.length = 0; __fromModx([0xC0, 4]);
    const stale = __q('#st-nowname').textContent;
    await __wait(1500);
    return { req: __by.modx1.filter(b => b[0] === 0xF0 && b[2] === 0x20).length, name: __q('#st-nowname').textContent };
  });
  ok(pc.req === 1 && pc.name === 'Rule', 'a Program Change from the MODX triggers one fresh read');

  console.log('# the sound picture');
  const a = await page.evaluate(async () => {
    __q('#dx-sndgo').click();
    for (let i = 0; i < 40 && !SLDeckModx.state().snd.wired; i++) await __wait(100);
    const o = { wired: SLDeckModx.state().snd.wired, btn: __q('#dx-sndgo').textContent, sub: __q('#dx-sndsub').textContent };
    // a known frame: 440 Hz sine, louder left
    const n = 2048, sr = 48000, L = new Float32Array(n), R = new Float32Array(n), F = new Float32Array(4096);
    for (let i = 0; i < n; i++) { L[i] = 0.5 * Math.sin(2 * Math.PI * 440 * i / sr); R[i] = 0.25 * Math.sin(2 * Math.PI * 440 * i / sr + 0.4); }
    F.fill(-110); const bin = Math.round(440 / (sr / 2 / 4096)); F[bin] = -12; F[bin - 1] = -20; F[bin + 1] = -20;
    const last = SLDeckModx.feedAudio({ L, R, F, sr });
    await __wait(200); SLDeckModx.feedAudio({ L, R, F, sr });
    o.last = last; o.stats = __q('#dx-sndstats').textContent; o.mL = __q('[data-mv="0"]').textContent;
    return o;
  });
  ok(a.wired, 'Show the sound opens the shared input and wires the analysers');
  ok(a.btn === 'Stop', 'button becomes Stop');
  ok(Math.abs(a.last.peakL - (-6)) < 0.3, 'left peak about -6 dB: ' + a.last.peakL.toFixed(2));
  ok(Math.abs(a.last.bestF - 440) < 8, 'loudest frequency about 440 Hz: ' + a.last.bestF.toFixed(1));
  ok(/A3/.test(a.stats), 'loudest note named A3 (MODX names)');
  ok(a.last.width > 0.02 && a.last.width < 0.5, 'stereo width measured: ' + a.last.width.toFixed(3));

  // screenshots for review
  if (process.env.SL_SHOTS) {
    await page.evaluate(async () => {
      const padEl = __q('.dx-pad[data-pad="spec"]'), r = padEl.getBoundingClientRect();
      const ev = (type, fx, fy) => padEl.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 9, clientX: r.left + r.width * fx, clientY: r.top + r.height * fy }));
      ev('pointerdown', 0.5, 0.5); ev('pointermove', 0.36, 0.3); ev('pointerup', 0.36, 0.3); await __wait(600);
      __q('[data-shape="1"]').click(); __fromModx([0x90, 48, 70]); __fromModx([0x90, 60, 100]); __fromModx([0x90, 64, 96]); __fromModx([0x90, 67, 92]); __fromModx([0xB0, 1, 64]); await __wait(100); });
    await page.screenshot({ path: process.env.SL_SHOTS + '/deck-modx-full.png', fullPage: true });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: process.env.SL_SHOTS + '/deck-modx-top.png' });
  }
  await page.evaluate(() => { __q('#dx-sndgo').click(); });
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await ctx.close();

  console.log('# a non-MODX synth: MODX cards stay hidden, nothing read');
  ({ ctx, page, errs } = await newPage(browser, { synth: 'Nord Stage 3' }));
  const n = await page.evaluate(async () => {
    App.switchTo('deck'); await __wait(1200);
    return { hidden: __qa('.dx-modx').every(c => c.hidden), sound: !__q('#dx-sound').hidden, sx: __by.modx1.filter(b => b[0] === 0xF0).length };
  });
  ok(n.hidden && n.sound && n.sx === 0, 'Nord: Sound + Playing shown, no MODX cards, no SysEx sent');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await ctx.close();

  await browser.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASSED');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
