// The iPad app's Web MIDI (ios/Resources/webmidi.js) under the real soundLAB page, with a
// stand-in for the Swift side: a LUMI, a MODX behind a MIDI box, and the box's other port.
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path'), env = require('./env');
const shim = fs.readFileSync(path.join(__dirname, '../ios/Resources/webmidi.js'), 'utf8');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }

(async () => {
  const browser = await chromium.launch({ executablePath: env.CHROMIUM });
  const ctx = await browser.newContext(Object.assign({}, devices['iPad Pro 11'], { serviceWorkers: 'block' }));
  await ctx.addInitScript(() => {
    ['help.seen', 'help.done', 'qz.landed'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
    window.__rawIdentity = true;
    delete navigator.requestMIDIAccess; delete Navigator.prototype.requestMIDIAccess;   // as in WebKit
    window.__posts = []; window.__wake = [];
    const P = (id, name) => ({ id, name, maker: 'x' });
    window.__ports = { inputs: [P('1', 'LUMI Keys BLOCK'), P('3', 'U6MIDI Pro Port 2')], outputs: [P('11', 'LUMI Keys BLOCK'), P('12', 'U6MIDI Pro Port 1'), P('13', 'U6MIDI Pro Port 3')] };
    window.webkit = { messageHandlers: {
      wake: { postMessage: m => __wake.push(m) },
      coremidi: { postMessage: m => {
        __posts.push(m);
        if (m.cmd === 'start') setTimeout(() => __slMIDI.ports(__ports), 5);
        // the MODX is behind port 3 of the box and answers on input 2, in two pieces
        if (m.cmd === 'send' && m.id === '13' && m.data.join() === '240,126,0,6,1,247') {
          setTimeout(() => { __slMIDI.data('3', [0xF0, 0x7E, 0, 6, 2, 0x43, 0, 0x41], 0); __slMIDI.data('3', [0x6A, 6, 0, 0, 0, 0x7F, 0xF7], 0); }, 5);
        }
      } }
    } };
  });
  await ctx.addInitScript({ content: shim });
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(env.SL_URL || env.URL);
  await page.waitForFunction(() => window.App && App.midi && App.rig);

  console.log('# soundLAB in the iPad app');
  await page.evaluate(() => App.midi.enable());
  await page.waitForFunction(() => App.midi.ready);
  await page.waitForTimeout(2500);
  const s = await page.evaluate(() => ({ platform: App.midi.platform, lumi: App.midi.lumi, found: App.store.get('rig.found', null), starts: __posts.filter(p => p.cmd === 'start').length }));
  ok(s.platform === 'web' && s.starts === 1, 'it runs the normal Web MIDI code, started once: ' + JSON.stringify(s));
  ok(/U6MIDI Pro Port 3/.test(JSON.stringify(s.found)), 'the MODX behind the MIDI box is found by asking');
  const toLumi = await page.evaluate(() => __posts.filter(p => p.cmd === 'send' && p.id === '11').length);
  ok(toLumi > 0, 'the LUMI gets its lights (' + toLumi + ' messages)');

  await page.evaluate(() => { __posts.length = 0; window.__notes = []; App.on('midi:note', e => __notes.push(e)); App.rig.keys('synth'); });
  await page.evaluate(() => __slMIDI.data('1', [0x90, 60, 100], 2)); await page.waitForTimeout(200);
  await page.evaluate(() => __slMIDI.data('1', [0x80, 60, 0], 0)); await page.waitForTimeout(200);
  const k = await page.evaluate(() => ({ n: __notes.length, modx: __posts.filter(p => p.id === '13' && (p.data[0] & 0xE0) === 0x80).length, other: __posts.filter(p => p.id === '12').length }));
  ok(k.n === 2, 'a LUMI key reaches soundLAB, press and release');
  ok(k.modx >= 2 && k.other === 0, 'and plays the MODX, not the box\'s other port: ' + JSON.stringify(k));

  console.log('# the stream');
  const m = await page.evaluate(async () => {
    const a = await navigator.requestMIDIAccess(), i = a.inputs.get('3'), got = [];
    i.addEventListener('midimessage', e => got.push(Array.from(e.data)));
    __slMIDI.data('3', [0x90, 1, 2, 3, 4, 0xC0, 5, 0xF0, 1], 0); __slMIDI.data('3', [0xF8, 2, 0xF7, 0xF0, 9, 0x80, 7, 0], 0);
    return got;
  });
  ok(JSON.stringify(m) === JSON.stringify([[0x90, 1, 2], [0x90, 3, 4], [0xC0, 5], [0xF8], [0xF0, 1, 2, 0xF7], [0x80, 7, 0]]), 'packets become whole messages: ' + JSON.stringify(m));
  const t = await page.evaluate(async () => {
    const a = await navigator.requestMIDIAccess(), o = a.outputs.get('12'); __posts.length = 0;
    o.send(new Uint8Array([0xF8]), performance.now() + 50); o.send([0xF0].concat(Array(900).fill(1), 0xF7));
    let threw = 0; try { o.send([1, 2]); } catch (e) { threw++; }
    return { delay: __posts[0].delay, len: __posts[1].data.length, threw };
  });
  ok(t.delay > 30 && t.delay <= 50 && t.len === 902 && t.threw === 1, 'timed and long sends go through, a broken one is refused: ' + JSON.stringify(t));

  console.log('# unplugged and back');
  const u = await page.evaluate(async () => {
    const a = await navigator.requestMIDIAccess(), lumi = a.outputs.get('11'), same = a.outputs.get('13'); let n = 0;
    a.addEventListener('statechange', () => n++);
    __slMIDI.ports({ inputs: __ports.inputs.slice(1), outputs: __ports.outputs.slice(1) });
    const gone = lumi.state, left = App.midi.ready, kept = a.outputs.get('13') === same; let threw = 0;
    try { lumi.send([0x90, 1, 1]); } catch (e) { threw++; }
    __slMIDI.ports(__ports);
    return { gone, left, kept, threw, n, back: a.outputs.get('11').state };
  });
  ok(u.gone === 'disconnected' && u.kept && u.threw === 1 && u.n === 4 && u.back === 'connected', 'a pulled LUMI cable is noticed, the other ports stay: ' + JSON.stringify(u));
  await page.evaluate(() => App.wake.acquire('t'));
  ok((await page.evaluate(() => __wake.slice(-1)[0])) === true, 'the screen stays on while playing');
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await browser.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})();
