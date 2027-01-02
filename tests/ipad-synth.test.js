// soundLAB on an iPad (2026-12-10): Safari has no Web MIDI, so Matt opens soundLAB in a Web MIDI browser app (MIDIWeb
// Browser) with the MODX8+ on USB. That app is a WKWebView, so window.webkit.messageHandlers exists, and iPadOS names
// the MODX's ports "MODX Port1..3" (not Windows' "MODX-1"). This suite checks the Gear pages end to end in that setting
// against tests/fake-modx.js: soundLAB must use the app's Web MIDI (not mistake it for soundLAB's own iOS wrapper), pick
// Port 1, read the sound there, and every touch control must reach the MODX and only the MODX.
const { chromium, devices } = require('playwright');
const path = require('path');
const env = require('./env');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }

const FAKE = { path: path.join(__dirname, 'fake-modx.js') };
async function open(browser, o) {
  const ctx = await browser.newContext(Object.assign({}, devices['iPad Pro 11'], { serviceWorkers: 'block' }));
  await ctx.addInitScript(FAKE);
  await ctx.addInitScript((o) => {
    ['help.seen', 'help.done', 'qz.landed'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
    localStorage.setItem('guitarlab.midihub.profile', JSON.stringify('yamaha'));
    localStorage.setItem('guitarlab.synthtab.live', JSON.stringify({ sets: [{ id: 's1', name: 'Gig', pages: [[{ modx: { lsb: 0, pc: 3 } }].concat(Array(15).fill(null))] }], active: 's1', page: 0, slot: null }));
    // what a WKWebView-based MIDI browser app looks like from the page: message handlers,
    // possibly one named "midi" (soundLAB's own iOS wrapper uses that name too)
    window.__posted = [];
    if (o.webkit) window.webkit = { messageHandlers: { midi: { postMessage: m => __posted.push(m) }, send: { postMessage: () => { } } } };
    const names = o.names || ['MODX Port1', 'MODX Port2', 'MODX Port3'];
    FakeModx.plug(FakeModx.create({ name: 'Rule Split' }), { ports: names, out: names[0], in: names[0], lag: 1 });
    if (navigator.permissions) { const q = navigator.permissions.query.bind(navigator.permissions); navigator.permissions.query = d => d && d.name === 'midi' ? Promise.resolve({ state: 'prompt' }) : q(d); }
  }, o);
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto(env.GEAR_URL);
  await page.waitForFunction(() => window.App && App.midi && App.modx && App.active === 'modxwave');
  return { ctx, page, errs };
}
// what a port was sent, without the questions (soundLAB may ask; a control must do)
const sent = (page, n) => page.evaluate(n => (__by[n] || []).filter(m => m[0] < 0xF0 || (m[1] === 0x43 && (m[2] & 0xF0) === 0x10)).map(m => m.join(' ')), n);
const others = (page, first) => page.evaluate(first => Object.keys(__by).filter(n => n !== first).reduce((a, n) => a + __by[n].filter(m => m[1] !== 0x7E).length, 0), first);
const cover = page => page.evaluate(() => { const c = document.querySelector('#mw-cover'); return c && c.getClientRects().length ? c.textContent.replace(/\s+/g, ' ').trim() : ''; });
const P = 'MODX Port1';

(async () => {
  const browser = await chromium.launch({ executablePath: env.CHROMIUM });

  for (const webkit of [false, true]) {
    console.log('# iPad in a Web MIDI browser app' + (webkit ? ' that registers webkit.messageHandlers.midi' : ''));
    const { ctx, page, errs } = await open(browser, { webkit });
    await page.waitForTimeout(400);
    let c = await cover(page);
    ok(/Connect/.test(c) && await page.evaluate(() => App.midi.ready) === false, 'the MODX Wave page offers Connect (Web MIDI is there) and has not asked by itself: ' + c);
    await page.locator('#panel-modxwave [data-do=connect]').tap();
    await page.waitForFunction(() => App.modx.fresh(), null, { timeout: 15000 }).catch(() => { }); await page.waitForTimeout(200);
    const st = await page.evaluate(() => ({ platform: App.midi.platform, ready: App.midi.ready, posted: __posted.length, port: App.modx.port, sound: App.modx.sound, who: document.querySelector('#mw-sound').textContent }));
    ok(st.platform === 'web' && st.ready && st.posted === 0, 'soundLAB uses the app\'s Web MIDI, never its own iOS-wrapper bridge: ' + JSON.stringify(st));
    ok(await cover(page) === '' && st.port === P && st.sound === 'Rule Split' && /Rule Split/.test(st.who), 'the sound is read on MODX Port1 and the page shows it: ' + st.who);

    await page.locator('#panel-modxwave [data-scene="2"]').tap(); await page.waitForTimeout(300);
    ok((await sent(page, P)).includes('176 92 16'), 'a finger tap on Scene 2 reaches MODX Port1');
    await page.evaluate(() => App.switchTo('liveset')); await page.waitForTimeout(300);
    const before = (await sent(page, P)).length;
    await page.locator('.st-lvslot[data-slot="0"]').tap(); await page.waitForTimeout(400);
    ok((await sent(page, P)).slice(before).join('|') === '176 0 62|176 32 0|192 2', 'a tap on a Live set slot loads it there');

    // the MIDI page's touch keys (Gear > MIDI > Keys)
    await page.evaluate(() => App.switchTo('midihub')); await page.waitForTimeout(300);
    await page.locator('#mh-views button[data-view="play"]').tap(); await page.waitForTimeout(200);
    const key = page.locator('#mh-kb [data-note]').first(); const bx = await key.boundingBox();
    const n0 = (await sent(page, P)).length;
    await page.touchscreen.tap(bx.x + bx.width / 2, bx.y + bx.height - 8); await page.waitForTimeout(300);
    const notes = (await sent(page, P)).slice(n0).filter(m => /^1(44|28) /.test(m));
    ok(notes.length === 2, 'a tap on those keys plays a note on and off at the MODX: ' + notes.join(' | '));
    ok(await others(page, P) === 0, 'nothing went to MODX Port2 / Port3');
    ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
    await ctx.close();
  }

  console.log('# the iPad may list the MODX as one port with a space ("MODX Port 1")');
  {
    const { ctx, page, errs } = await open(browser, { webkit: true, names: ['MODX Port 1', 'MODX Port 2', 'MODX Port 3'] });
    await page.locator('#panel-modxwave [data-do=connect]').tap();
    await page.waitForFunction(() => App.modx.fresh(), null, { timeout: 15000 }).catch(() => { }); await page.waitForTimeout(200);
    await page.locator('#panel-modxwave [data-scene="3"]').tap(); await page.waitForTimeout(300);
    const r = { port: await page.evaluate(() => App.modx.port), p1: (await sent(page, 'MODX Port 1')).join('|'), rest: await others(page, 'MODX Port 1') };
    ok(r.port === 'MODX Port 1' && r.p1 === '176 92 32' && r.rest === 0, 'Port 1 is picked: ' + JSON.stringify(r));
    ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
    await ctx.close();
  }

  await browser.close();
  console.log(fails ? fails + ' FAILED' : 'all passed');
  process.exit(fails ? 1 : 0);
})();
