// soundLAB on an iPad (2026-12-10): Safari has no Web MIDI, so Matt opens soundLAB in a
// Web MIDI browser app (MIDIWeb Browser) with the MODX8+ on USB. That app is a WKWebView, so
// window.webkit.messageHandlers exists, and iPadOS names the MODX's ports "MODX Port1..3"
// (not Windows' "MODX-1"). This suite checks the Synth tab end to end in that setting:
// soundLAB must use the app's Web MIDI (not mistake it for soundLAB's own iOS wrapper), pick
// Port 1, and every touch control must reach the MODX and only the MODX.
const { chromium, devices } = require('playwright');
const env = require('./env');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }

async function open(browser, o) {
  const ctx = await browser.newContext(Object.assign({}, devices['iPad Pro 11'], { serviceWorkers: 'block' }));
  await ctx.addInitScript((o) => {
    ['help.seen', 'help.done', 'qz.landed'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
    localStorage.setItem('guitarlab.midihub.profile', JSON.stringify('yamaha'));
    // what a WKWebView-based MIDI browser app looks like from the page: message handlers,
    // possibly one named "midi" (soundLAB's own iOS wrapper uses that name too)
    window.__posted = [];
    if (o.webkit) window.webkit = { messageHandlers: { midi: { postMessage: m => __posted.push(m) }, send: { postMessage: () => { } } } };
    window.__sent = {};
    const names = o.names || ['MODX Port1', 'MODX Port2', 'MODX Port3'];
    const outs = new Map(), ins = new Map();
    names.forEach((n, i) => {
      __sent[n] = [];
      outs.set('o' + i, { id: 'o' + i, name: n, manufacturer: 'Yamaha Corporation', state: 'connected', connection: 'open', send: b => __sent[n].push(Array.from(b)), open: () => Promise.resolve(), close: () => Promise.resolve() });
      ins.set('i' + i, { id: 'i' + i, name: n, manufacturer: 'Yamaha Corporation', state: 'connected', connection: 'open', onmidimessage: null, open: () => Promise.resolve(), close: () => Promise.resolve() });
    });
    window.__asks = 0;
    navigator.requestMIDIAccess = () => { __asks++; return Promise.resolve({ inputs: ins, outputs: outs, sysexEnabled: true, onstatechange: null }); };
    if (navigator.permissions) { const q = navigator.permissions.query.bind(navigator.permissions); navigator.permissions.query = d => d && d.name === 'midi' ? Promise.resolve({ state: 'prompt' }) : q(d); }
  }, o);
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(env.GEAR_URL);
  await page.waitForFunction(() => window.App && App.midi && window.SLSynthTab);
  return { ctx, page, errs };
}
const sent = (page, n) => page.evaluate(n => (__sent[n] || []).filter(m => m[0] !== 0xF0 || m[1] !== 0x7E).length, n);
const others = page => page.evaluate(() => Object.keys(__sent).filter(n => n !== 'MODX Port1').reduce((a, n) => a + __sent[n].length, 0));

(async () => {
  const browser = await chromium.launch({ executablePath: env.CHROMIUM });

  for (const webkit of [false, true]) {
    console.log('# iPad in a Web MIDI browser app' + (webkit ? ' that registers webkit.messageHandlers.midi' : ''));
    const { ctx, page, errs } = await open(browser, { webkit });
    await page.evaluate(() => App.switchTo('deck')); await page.waitForTimeout(400);
    const k = await page.evaluate(() => { const c = document.getElementById('st-conn'); return c && !c.hidden ? c.dataset.k : 'hidden'; });
    ok(k === 'off', 'the Deck offers Connect (Web MIDI is there): ' + k);
    await page.locator('#st-conn [data-conn="go"]').tap();
    await page.waitForFunction(() => App.midi.ready, null, { timeout: 5000 }).catch(() => { }); await page.waitForTimeout(400);
    const st = await page.evaluate(() => ({ platform: App.midi.platform, ready: App.midi.ready, posted: __posted.length, conn: (document.getElementById('st-conn') || {}).hidden }));
    ok(st.platform === 'web' && st.ready && st.posted === 0, 'soundLAB uses the app\'s Web MIDI, never its own iOS-wrapper bridge: ' + JSON.stringify(st));
    ok(st.conn === true, 'the connect panel goes away');
    ok(/MODX Port1/.test(await page.evaluate(() => document.getElementById('st-nowsub').textContent)), 'the Now bar names MODX Port1');

    await page.locator('#st-chips button', { hasText: 'Arpeggiator' }).tap(); await page.waitForTimeout(300);
    ok(await sent(page, 'MODX Port1') > 0, 'a finger tap on Arpeggiator reaches MODX Port1');
    const before = await sent(page, 'MODX Port1');
    await page.locator('#st-next').tap(); await page.waitForTimeout(400);
    const pc = await page.evaluate(() => __sent['MODX Port1'].some(m => (m[0] & 0xF0) === 0xC0));
    ok(pc && (await sent(page, 'MODX Port1')) > before, 'Next sends a program change to Port1');

    // the Hub's touch keys (Synth > Hub > Keys)
    await page.evaluate(() => App.switchTo('midihub')); await page.waitForTimeout(300);
    await page.locator('#mh-views button[data-view="play"]').tap(); await page.waitForTimeout(200);
    const key = page.locator('#mh-kb [data-note]').first(); const bx = await key.boundingBox();
    const n0 = await sent(page, 'MODX Port1');
    await page.touchscreen.tap(bx.x + bx.width / 2, bx.y + bx.height - 8); await page.waitForTimeout(300);
    const notes = await page.evaluate(() => __sent['MODX Port1'].filter(m => (m[0] & 0xF0) === 0x90 || (m[0] & 0xF0) === 0x80).length);
    ok(notes >= 2 && (await sent(page, 'MODX Port1')) > n0, 'a tap on the Hub keys plays a note on and off at the MODX: ' + notes);
    ok(await others(page) === 0, 'nothing went to MODX Port2 / Port3');
    ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
    await ctx.close();
  }

  console.log('# the iPad may list the MODX as one port with a space ("MODX Port 1")');
  {
    const { ctx, page, errs } = await open(browser, { webkit: true, names: ['MODX Port 1', 'MODX Port 2', 'MODX Port 3'] });
    await page.evaluate(() => { App.store.set('midi.wanted', true); App.switchTo('deck'); });
    await page.locator('#st-conn [data-conn="go"]').tap().catch(() => { });
    await page.waitForFunction(() => App.midi.ready, null, { timeout: 5000 }).catch(() => { }); await page.waitForTimeout(400);
    await page.locator('#st-chips button', { hasText: 'Arpeggiator' }).tap(); await page.waitForTimeout(300);
    const r = await page.evaluate(() => ({ p1: __sent['MODX Port 1'].length, p2: __sent['MODX Port 2'].length + __sent['MODX Port 3'].length }));
    ok(r.p1 > 0 && r.p2 === 0, 'Port 1 is picked: ' + JSON.stringify(r));
    ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
    await ctx.close();
  }

  await browser.close();
  console.log(fails ? fails + ' FAILED' : 'all passed');
  process.exit(fails ? 1 : 0);
})();
