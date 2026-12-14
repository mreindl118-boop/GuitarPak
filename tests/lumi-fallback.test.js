// A LUMI LIT THE OLD WAY (note messages: no SysEx permission, or the painter
// could not start) lights EVERY octave of the scale, not only the 24 keys the
// app guessed from the last notes played. The LUMI's own program shows the
// note-ons inside whatever window its octave buttons picked, so before 2.4.2 a
// LUMI whose window differed from the stored guess stayed dark until a key was
// touched (Matt, 2026-12-14: "they dont light right away until I touch them").
// Key changes (Follow Spotify, fb:set) must re-light at once too.
const { chromium } = require('playwright');
const env = require('./env');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: env.CHROMIUM });
  const ctx = await b.newContext();
  await ctx.addInitScript(() => {
    ['help.seen', 'help.done', 'qz.landed', 'midi.wanted'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
    localStorage.setItem('guitarlab.midi.rangeLo', '48');          // the app's guess: C3-B4
    window.__sent = [];
    const inp = { id: 'in1', name: 'LUMI Keys BLOCK', state: 'connected', onmidimessage: null, addEventListener() {}, removeEventListener() {} };
    const out = { id: 'out1', name: 'LUMI Keys BLOCK', state: 'connected', send: x => window.__sent.push(Array.from(x)) };
    navigator.requestMIDIAccess = () => Promise.resolve({ inputs: new Map([['in1', inp]]), outputs: new Map([['out1', out]]), sysexEnabled: false, onstatechange: null });
    window.__lit = () => { const l = {}; window.__sent.forEach(m => { if (m[0] === 0x90 && m[2]) l[m[1]] = m[2]; else if (m[0] === 0x80 || m[0] === 0x90) delete l[m[1]]; }); return Object.keys(l).map(Number).sort((a, c) => a - c); };
  });
  const p = await ctx.newPage(), errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto(env.URL);
  await p.waitForFunction(() => window.App && App.midi && App.midi.ready && App.midi.hasOutput, null, { timeout: 15000 });
  await p.evaluate(() => { App.help.set(4); App.emit('fb:set', { source: 'test', root: 0, scale: 'major', mode: 1 }); });
  await wait(300);

  console.log('# no SysEx: note messages light the LUMI');
  let r = await p.evaluate(() => ({ painter: App.midi.painter.state, lit: __lit() }));
  const pcs = a => [...new Set(a.map(n => n % 12))].sort((x, y) => x - y);
  ok(r.painter !== 'on', 'the painter is not running (no SysEx): ' + r.painter);
  ok(r.lit.some(n => n >= 72 && n <= 95) && r.lit.some(n => n < 48), 'C major is lit above AND below the guessed window, so any LUMI octave shows it before a key is touched: ' + r.lit.length + ' keys');
  ok(JSON.stringify(pcs(r.lit)) === JSON.stringify([0, 2, 4, 5, 7, 9, 11]), 'only C major keys: ' + pcs(r.lit));

  console.log('# the song moves to E minor');
  await p.evaluate(() => { __sent.length = 0; App.emit('fb:set', { source: 'spotify', root: 4, scale: 'minor', mode: 1 }); });
  await wait(200);
  r = await p.evaluate(() => { const all = []; __sent.forEach(m => { if (m[0] === 0x90 && m[2]) all.push(m[1]); }); return all; });
  ok(r.some(n => n === 78 || n === 90), 'the new key lights at once in the higher octaves too (F#5/F#6 sent): ' + r.length + ' note-ons');

  ok(errs.length === 0, 'no page errors: ' + JSON.stringify(errs.slice(0, 3)));
  await b.close();
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
