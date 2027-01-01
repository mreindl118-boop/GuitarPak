// THE REAL MODX (3.0.1): soundLAB against a stand-in that behaves like the owner's MODX8+ as
// it was MEASURED on his studio PC on 2026-12-31 (questions only, nothing was changed):
//   - ten outputs and nine inputs, named as on that PC. The MODX hears "MIDIOUT3 (U6MIDI Pro)"
//     and speaks on "MIDIIN2 (U6MIDI Pro)"; its USB ports MODX-1 / 2 / 3 are listed and dead
//     (its MIDI I/O is set to the MIDI jacks);
//   - "who are you?" is answered ONLY as F0 7E 00 06 01 F7 (9 ms), never as F0 7E 7F 06 01 F7;
//   - it sends its own clock (F8, 64.7 a second) and Active Sensing (FE, 4 a second) all the
//     time, on the cable it is set to;
//   - a whole-sound read starts after 99 ms and comes in piece by piece, for about ten seconds
//     (here four times as fast), and a question asked in the middle is answered only later
//     than soundLAB waits;
//   - other programs on that PC read it too.
// 3.0.0 passed every suite and still never found this MODX: the stand-ins answered the form
// the real one does not. Checks: it is found, on the right port, with nothing picked AND with
// its dead USB port picked by hand; the LUMI plays its Parts; its own keys are not doubled;
// the Synth page reads it on the right port at once and says how far it is; its own clock does
// not hold soundLAB's tempo back; no question falls into a read; another program's read or
// answer makes no wrong pair; a MODX switched on later, or set to its other cable, is found
// by itself.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const env = require('./env');
let fails = 0, checks = 0;
function ok(c, msg) { checks++; if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const J = JSON.stringify;
const SYX = Array.from(fs.readFileSync(path.join(__dirname, 'fixtures', 'modx-rule-readback.syx')));
const OUT3 = 'MIDIOUT3 (U6MIDI Pro)', IN2 = 'MIDIIN2 (U6MIDI Pro)';

function realRig({ syx, seed, opts }) {
  window.__rawIdentity = true; window.__rawClock = true;
  if (!sessionStorage.getItem('mr.seeded')) {
    sessionStorage.setItem('mr.seeded', '1');
    ['help.seen', 'help.done', 'qz.landed', 'mw.landed', 'midi.wanted'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
    for (const k in seed) localStorage.setItem('guitarlab.' + k, JSON.stringify(seed[k]));
  }
  const msgs = []; let st = -1;
  for (let i = 0; i < syx.length; i++) { if (syx[i] === 0xF0) st = i; else if (syx[i] === 0xF7 && st >= 0) { msgs.push(syx.slice(st, i + 1)); st = -1; } }
  const inp = (id, name) => ({ id, name, state: 'connected', onmidimessage: null });
  const ins = ['Steinberg UR24C-1', 'U6MIDI Pro', 'MIDIIN2 (U6MIDI Pro)', 'MIDIIN3 (U6MIDI Pro)', 'MODX-1', 'MODX-2', 'MODX-3', 'Helix Stadium MIDI', 'ROLI LUMI Keys BLOCK'].filter(n => !opts.noUsb || !/^MODX/.test(n)).map((n, i) => inp('input-' + i, n));
  const I = {}; ins.forEach(p => { I[p.name] = p; });
  // the synth: on / off, and which of its two cables it uses
  const M = window.__modx = { on: opts.on !== false, usb: false, busyTill: 0, reads: [], asked: [], tempo: 0 };
  M.input = () => M.usb ? I['MODX-1'] : I['MIDIIN2 (U6MIDI Pro)'];
  M.output = () => M.usb ? 'MODX-1' : 'MIDIOUT3 (U6MIDI Pro)';
  const say = (b, ms) => setTimeout(() => { const p = M.input(); if (M.on && p.onmidimessage) p.onmidimessage({ data: new Uint8Array(b) }); }, ms || 0);
  M.dump = () => {                                   // one whole sound, at four times the cable's speed
    let t = 25; const start = performance.now();
    msgs.forEach(m => { t += Math.max(1.2, m.length * 0.32 / 4 + 1.8); say(m, t); });
    M.busyTill = start + t; M.lastDump = t;
  };
  M.hear = (a) => {
    if (!M.on) return;
    if (a[0] === 0xF0 && a[1] === 0x7E && a[3] === 0x06 && a[4] === 0x01) {
      if (a[2] !== 0x00) return;                     // the general form: no answer, ever
      const late = performance.now() < M.busyTill;
      M.asked.push(late ? 'in a read' : 'quiet');
      say([0xF0, 0x7E, 0x00, 0x06, 0x02, 0x43, 0x00, 0x41, 0x6A, 0x06, 0x00, 0x00, 0x00, 0x7F, 0xF7], late ? 600 : 9);
      return;
    }
    if (a[0] === 0xF0 && a[1] === 0x43 && (a[2] & 0xF0) === 0x20 && a[6] === 0x0E && a[7] === 0x25) { M.reads.push(M.output()); M.dump(); }
  };
  setInterval(() => say([0xFE]), 250);
  setInterval(() => say([0xF8]), 15);
  window.__by = {};
  const out = (id, name) => ({ id, name, state: 'connected', send: b => { const a = Array.from(b); (window.__by[name] = window.__by[name] || []).push(a); if (name === M.output()) M.hear(a); } });
  const outs = ['Microsoft GS Wavetable Synth', 'Steinberg UR24C-1', 'U6MIDI Pro', 'MIDIOUT2 (U6MIDI Pro)', 'MIDIOUT3 (U6MIDI Pro)', 'MODX-1', 'MODX-2', 'MODX-3', 'Helix Stadium MIDI', 'ROLI LUMI Keys BLOCK'].filter(n => !opts.noUsb || !/^MODX/.test(n)).map((n, i) => out('output-' + i, n));
  const access = window.__access = { inputs: new Map(ins.map(p => [p.id, p])), outputs: new Map(outs.map(o => [o.id, o])), sysexEnabled: true, onstatechange: null };
  navigator.requestMIDIAccess = () => Promise.resolve(access);
  window.__in = (name, bytes) => { const p = I[name]; if (p && p.onmidimessage) p.onmidimessage({ data: new Uint8Array(bytes) }); };
  window.__wait = ms => new Promise(r => setTimeout(r, ms));
  window.__till = async (fn, ms) => { const t = performance.now(); while (performance.now() - t < ms) { let v = null; try { v = fn(); } catch (e) { v = null; } if (v) return Math.round(performance.now() - t); await window.__wait(20); } return -1; };
  window.__notes = name => (window.__by[name] || []).filter(b => (b[0] & 0xF0) === 0x90 && b[2] > 0).map(b => (b[0] & 15) + 1);
  window.__clocks = name => (window.__by[name] || []).filter(b => b.length === 1 && b[0] === 0xF8).length;
  window.__clear = () => { Object.keys(window.__by).forEach(k => { window.__by[k].length = 0; }); };
  window.__lumiKey = async n => {
    const mutes = [], fn = d => { if (d.on) mutes.push(!!d.mute); }; App.on('midi:note', fn);
    window.__clear(); window.__in('ROLI LUMI Keys BLOCK', [0x90, n, 90]); await window.__wait(40); window.__in('ROLI LUMI Keys BLOCK', [0x80, n, 0]); await window.__wait(40);
    const o = { modx: window.__notes(M.output()), quiet: mutes.join(), else: [] };
    Object.keys(window.__by).forEach(k => { if (k !== M.output() && !/LUMI/.test(k) && window.__notes(k).length) o.else.push(k); });
    return o;
  };
}

async function open(browser, o) {
  o = o || {};
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  await ctx.addInitScript(realRig, { syx: SYX, seed: o.seed || {}, opts: o.opts || {} });
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(o.url || env.URL);
  await page.waitForFunction(() => window.App && App.rig && App.midi && App.active && App.midi.ready);
  return { ctx, page, errs };
}

const BLOCKS = {
  // 1. nothing picked: found by itself, and everything that hangs on it
  async found(browser) {
    const { ctx, page, errs } = await open(browser);
    const a = await page.evaluate(async () => {
      await App.rig.settled();
      const o = { rec: App.rig.found('MIDIOUT3 (U6MIDI Pro)'), usb: App.rig.found('MODX-1'), info: SLMidiHub.api.outInfo(), st: App.rig.status().synth, reads: __modx.reads.slice(), asked: __modx.asked.slice() };
      const asks = {}; Object.keys(__by).forEach(k => { asks[k] = __by[k].filter(b => b[1] === 0x7E).length; }); o.asks = asks;
      return o;
    });
    ok(a.rec && a.rec.in === 'MIDIIN2 (U6MIDI Pro)' && a.rec.label === 'MODX8+' && a.rec.kind === 'modx' && !a.usb, 'the MODX8+ is found where it really is, OUT 3 and IN 2 of the MIDI box; its dead USB ports are not it: ' + J(a.rec));
    ok(a.info.name === OUT3 && a.info.trusted && !a.info.none, 'the synth plays through MIDIOUT3, and soundLAB trusts it: ' + J(a.info));
    ok(!a.asks['Helix Stadium MIDI'] && !a.asks['ROLI LUMI Keys BLOCK'] && !a.asks['Microsoft GS Wavetable Synth'] && a.asks['MODX-1'] > 0, 'the Helix, the LUMI and Windows’ synth were not asked: ' + J(a.asks));
    const b = await page.evaluate(async () => {
      const o = {};
      o.first = await __lumiKey(60);                               // before the sound was ever read: all eight channels
      o.took = await __till(() => SLDeckModx.keyParts() !== 'all', 9000);
      o.parts = SLDeckModx.keyParts();
      o.key = await __lumiKey(62);
      const m = []; const fn = d => { if (d.on) m.push(!!d.mute); }; App.on('midi:note', fn);
      __clear(); __in('MIDIIN2 (U6MIDI Pro)', [0x90, 50, 80]); await __wait(30); __in('MIDIIN2 (U6MIDI Pro)', [0x80, 50, 0]); await __wait(30);
      o.own = { quiet: m.join(), back: __notes('MIDIOUT3 (U6MIDI Pro)') };
      return o;
    });
    ok(b.first.modx.length === 8 && !b.first.else.length && b.first.quiet === 'true', 'the first LUMI key plays the MODX at once, nothing else, and soundLAB stays quiet for it: ' + J(b.first));
    ok(b.took >= 0 && Array.isArray(b.parts) && J(b.key.modx) === J(b.parts), 'after the read (' + b.took + ' ms) a LUMI key plays the MODX’s keyboard Parts ' + J(b.parts) + ': ' + J(b.key));
    ok(b.own.quiet === 'true' && !b.own.back.length, 'the MODX’s own keys: not doubled by soundLAB’s piano, not sent back to it: ' + J(b.own));
    // its own clock runs all the time (Clock Out is on): once soundLAB knows whose it is, it holds nothing back
    const c = await page.evaluate(async () => {
      const o = {}; o.freed = await __till(() => !App.clock.held(), 5000);
      __clear(); await __wait(1000);
      o.held = App.clock.held(); o.st = App.clock.status(); o.ticks = __clocks('MIDIOUT3 (U6MIDI Pro)'); o.bpm = App.store.get('met.bpm', 120);
      return o;
    });
    ok(!c.held && c.freed >= 0 && c.ticks > c.bpm * 24 / 60 * 0.7 && c.ticks < c.bpm * 24 / 60 * 1.4, 'the MODX’s own clock does not hold soundLAB’s tempo back: ' + c.ticks + ' ticks a second at ' + c.bpm + ' BPM');
    const d = await page.evaluate(async () => {
      App.switchTo('rig'); await __wait(200);
      const o = { rows: [...document.querySelectorAll('#panel-rig .rig-row')].slice(0, 2).map(x => x.textContent.replace(/\s+/g, ' ')), chip: document.querySelector('#rig-btn').title, clash: !!document.querySelector('#panel-rig .rig-clash') };
      return o;
    });
    ok(/MODX8\+/.test(d.rows[1]) && /MIDIOUT3/.test(d.rows[1]) && /MODX8\+/.test(d.chip) && !d.clash, 'My gear names it, and warns of nothing: ' + J([d.rows[1], d.chip]));
    ok(!errs.length, 'no page error' + (errs.length ? ': ' + errs.join(' | ') : ''));
    await ctx.close();
  },

  // 2. his stored choice was the dead USB port: soundLAB follows the MODX to the cable it answers on
  async picked(browser) {
    const { ctx, page, errs } = await open(browser, { seed: { 'midihub.outId': 'output-5', 'midihub.outName': 'MODX-1', 'midihub.profile': 'yamaha' } });
    const a = await page.evaluate(async () => {
      await App.rig.settled();
      const o = { info: SLMidiHub.api.outInfo(), key: await __lumiKey(60), saved: [App.store.get('midihub.outId'), App.store.get('midihub.outName')] };
      App.switchTo('rig'); await __wait(200); o.row = document.querySelectorAll('#panel-rig .rig-row')[1].textContent.replace(/\s+/g, ' ');
      return o;
    });
    ok(a.info.name === OUT3 && a.info.moved === 'MODX-1' && a.info.trusted, 'MODX-1 (USB) picked by hand, the MODX set to its MIDI jacks: soundLAB plays it on MIDIOUT3: ' + J(a.info));
    ok(a.key.modx.length && !a.key.else.length && a.key.quiet === 'true', 'the LUMI plays it, nothing goes to the dead port: ' + J(a.key));
    ok(a.saved[0] === 'output-5' && a.saved[1] === 'MODX-1' && /it answers here now, not on MODX-1/.test(a.row), 'the choice itself stays saved, and My gear says where the MODX answers: ' + a.row);
    // the owner sets it to USB for FL Studio, and back
    const b = await page.evaluate(async () => {
      const o = {};
      await __till(() => SLDeckModx.keyParts() !== 'all', 9000);
      __modx.usb = true; o.toUsb = await __till(() => SLMidiHub.api.outInfo().name === 'MODX-1', 9000); o.i1 = SLMidiHub.api.outInfo(); o.k1 = await __lumiKey(64);
      __modx.usb = false; o.toDin = await __till(() => SLMidiHub.api.outInfo().name === 'MIDIOUT3 (U6MIDI Pro)', 9000); o.k2 = await __lumiKey(65);
      return o;
    });
    ok(b.toUsb >= 0 && b.i1.trusted && !b.i1.moved && b.k1.modx.length && !b.k1.else.length, 'set to USB: found there by itself after ' + b.toUsb + ' ms, the LUMI plays it: ' + J(b.k1));
    ok(b.toDin >= 0 && b.k2.modx.length && !b.k2.else.length, 'set back to the MIDI jacks: followed after ' + b.toDin + ' ms: ' + J(b.k2));
    ok(!errs.length, 'no page error' + (errs.length ? ': ' + errs.join(' | ') : ''));
    await ctx.close();
  },

  // 3. the Synth page opened first: one read, on the right port, at once, with its progress
  async read(browser) {
    const { ctx, page, errs } = await open(browser, { url: env.URL, seed: { 'app.tab': 'deck' } });
    const a = await page.evaluate(async () => {
      const o = { pct: [] };
      o.on = App.active;
      const iv = setInterval(() => { const e = document.querySelector('#dx-readpct'); if (e) { const v = parseInt(e.textContent, 10); if (o.pct[o.pct.length - 1] !== v) o.pct.push(v); } }, 40);
      const t0 = performance.now();
      o.shown = await __till(() => SLDeckModx.name(), 14000);
      clearInterval(iv);
      o.name = SLDeckModx.name(); o.reads = __modx.reads.slice(); o.dead = ['MODX-1', 'MODX-2', 'MODX-3', 'U6MIDI Pro', 'MIDIOUT2 (U6MIDI Pro)', 'Steinberg UR24C-1'].filter(k => (__by[k] || []).some(b => b[1] === 0x43));
      o.asked = __modx.asked.slice(); o.dump = Math.round(__modx.lastDump);
      return o;
    });
    ok(a.on === 'deck' && a.shown >= 0 && !!a.name, 'the Synth page opened first: the sound “' + a.name + '” is there after ' + a.shown + ' ms (the read itself takes ' + a.dump + ')');
    ok(J(a.reads) === J([OUT3]) && !a.dead.length, 'it was read once, on MIDIOUT3, and no dead port was tried: ' + J([a.reads, a.dead]));
    ok(a.pct.length > 5 && a.pct.every((v, i) => !i || v >= a.pct[i - 1]) && a.pct[a.pct.length - 1] > 80, 'it says how far it is: ' + a.pct.slice(0, 4).join(', ') + ' … ' + a.pct[a.pct.length - 1] + ' %');
    ok(!a.asked.includes('in a read'), 'no “who are you?” falls into the read: ' + J(a.asked));
    ok(!errs.length, 'no page error' + (errs.length ? ': ' + errs.join(' | ') : ''));
    await ctx.close();
  },

  // 4. other programs on the PC talk to it too
  async others(browser) {
    const { ctx, page, errs } = await open(browser, { opts: { on: true } });
    const a = await page.evaluate(async () => {
      const o = {};
      // another program reads the whole sound just as soundLAB starts to look
      __modx.dump();
      await App.rig.settled();
      o.rec = App.rig.found('MIDIOUT3 (U6MIDI Pro)'); o.all = App.store.get('rig.found'); o.asked = __modx.asked.slice(); o.key = await __lumiKey(60);
      return o;
    });
    ok(a.rec && a.rec.in === IN2 && Object.keys(a.all).length === 1 && a.key.modx.length, 'another program reads a whole sound while soundLAB looks: the MODX is still found, on the right port only: ' + J([Object.keys(a.all), a.asked]));
    const b = await page.evaluate(async () => {
      const o = {};
      localStorage.removeItem('guitarlab.rig.found');
      // another program asks it at the very moment soundLAB asks the first port of the box: that answer is not for us
      const fn = d => { if (d.kind === 'ask' && d.bytes[2] === 0 && d.port === 'U6MIDI Pro' && !o.fed) { o.fed = true; setTimeout(() => __in('MIDIIN2 (U6MIDI Pro)', [0xF0, 0x7E, 0x00, 0x06, 0x02, 0x43, 0x00, 0x41, 0x6A, 0x06, 0x00, 0x00, 0x00, 0x7F, 0xF7]), 5); } };
      App.on('midi:out', fn);
      await App.rig.probe({ all: true });
      o.all = App.store.get('rig.found'); o.out = SLMidiHub.api.outInfo().name;
      return o;
    });
    ok(b.fed && J(Object.keys(b.all)) === J([OUT3]) && b.out === OUT3, 'an answer meant for another program ties the MODX to no wrong port: ' + J([b.fed, Object.keys(b.all)]));
    ok(!errs.length, 'no page error' + (errs.length ? ': ' + errs.join(' | ') : ''));
    await ctx.close();
  },

  // 5. switched on after soundLAB, never seen before
  async later(browser) {
    const { ctx, page, errs } = await open(browser, { opts: { on: false } });
    const a = await page.evaluate(async () => {
      const o = {};
      await App.rig.settled();
      o.before = { key: await __lumiKey(60), info: SLMidiHub.api.outInfo(), chip: document.querySelector('#rig-btn').title };
      __modx.on = true;
      o.took = await __till(() => App.rig.found('MIDIOUT3 (U6MIDI Pro)') && !App.rig.looking(), 9000);
      o.key = await __lumiKey(62);
      return o;
    });
    ok(!a.before.key.modx.length && !a.before.key.else.length && a.before.key.quiet === 'false', 'the MODX is off: the LUMI plays soundLAB, nothing goes to a dead port: ' + J([a.before.key, a.before.info.name, a.before.info.trusted]));
    ok(a.took >= 0 && a.key.modx.length && a.key.quiet === 'true', 'switched on later: found by itself after ' + a.took + ' ms, and the LUMI plays it: ' + J(a.key));
    ok(!errs.length, 'no page error' + (errs.length ? ': ' + errs.join(' | ') : ''));
    await ctx.close();
  },

  // 6. what the pages say once it answered: until 3.1.1 they kept what they had painted half a second before
  async says(browser) {
    // the MODX only behind the MIDI box: no port is named like a synth until it answers
    for (const tab of ['liveset', 'deck']) {
      const { ctx, page, errs } = await open(browser, { seed: { 'app.tab': tab, 'app.gtab.ggear': tab }, opts: { noUsb: true } });
      const a = await page.evaluate(async id => {
        const el = document.getElementById(id), face = el.closest('.st-face') || el.parentElement, o = {};
        await App.rig.settled(); await new Promise(r => setTimeout(r, 120));
        o.out = SLMidiHub.api.outInfo().name; o.panel = el.getClientRects().length ? el.textContent.slice(0, 60) : ''; o.grey = face.classList.contains('st-offline');
        return o;
      }, tab === 'deck' ? 'st-conn' : 'st-lvconn');
      ok(a.out === OUT3 && a.panel === '' && !a.grey, (tab === 'deck' ? 'the Synth page' : 'Live sets') + ', the MODX only behind the MIDI box: once it answered nothing says “No synth output” and nothing is greyed: ' + J(a));
      ok(!errs.length, 'no page error' + (errs.length ? ': ' + errs.join(' | ') : ''));
      await ctx.close();
    }
    // his dead USB port is listed too: the line under the sound names the port it really goes to
    const { ctx, page, errs } = await open(browser, { seed: { 'app.tab': 'midihub', 'app.gtab.ggear': 'midihub' }, opts: {} });
    const b = await page.evaluate(async () => { await App.rig.settled(); await new Promise(r => setTimeout(r, 120)); return [document.getElementById('sdk-nowsub').textContent, document.getElementById('mh-cvout').textContent]; });
    ok(b.every(t => t.endsWith('→ ' + OUT3)), 'the MIDI page names the port the sound really goes to, not the dead USB port: ' + J(b));
    ok(!errs.length, 'no page error' + (errs.length ? ': ' + errs.join(' | ') : ''));
    await ctx.close();
  }
};

(async () => {
  const browser = await chromium.launch({ executablePath: env.CHROMIUM, args: ['--autoplay-policy=no-user-gesture-required'] });
  const only = process.argv[2];
  for (const k of Object.keys(BLOCKS)) {
    if (only && only !== k) continue;
    console.log('# ' + k);
    try { await BLOCKS[k](browser); } catch (e) { fails++; console.log('  FAIL ' + k + ' stopped: ' + e.message); }
  }
  await browser.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED (' + checks + ' checks)');
  process.exit(fails ? 1 : 0);
})();
