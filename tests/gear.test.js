// soundLAB Gear is its own app (2.7.0; Matt: "a partition for soundlab gear as a
// separate app with a unique icon, take it out of the main app"). Before, 2.6.2
// made Gear a second space of the same window. Now:
//   index.html = soundLAB: Learn | Guitar | Keys | Play | Train, no Gear button,
//     no Synth / Helix code loaded; an old link or stored tab to a Gear page lands
//     on Exercises and says where Gear went.
//   gear.html = soundLAB Gear: Synth (Deck, Live, Hub) | Helix, its own title,
//     manifest and icon; a practice page asked for there stays in Gear.
//   Both share one store (same origin): the key and tempo set in one window
//   follow in the other (storage events); each keeps its own last page.
// 2.8.0: with both open, Gear is soundLAB's side panel (js/geardock.js, suite
// geardock). THIS suite is the two apps APART, each from its own source, so it
// switches the bind off (window.SL_BIND = false = no Gear button, no panel): what
// each app is by itself, and what the shared store does between two windows.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const env = require('./env');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const J = JSON.stringify;

(async () => {
  const browser = await chromium.launch({ executablePath: env.CHROMIUM, args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await ctx.addInitScript(() => {
    window.SL_BIND = false; // the two apps apart (see the head of this file)
    if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1');
    ['help.seen', 'help.done', 'qz.landed'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
    if (!localStorage.getItem('guitarlab.app.tab')) localStorage.setItem('guitarlab.app.tab', JSON.stringify('deck')); // a 2.6.x profile left on the Synth Deck
  });
  const errs = [];
  const open = async url => { const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(url); await p.waitForFunction(() => window.App && App.active); await p.waitForTimeout(250); return p; };

  console.log('# soundLAB: the practice app');
  const sl = await open(env.URL);
  const a = await sl.evaluate(() => ({ app: App.appId, active: App.active, tabs: [...document.querySelectorAll('#tabbar .tabbar-btn')].map(b => b.textContent).join('|'),
    cross: !!document.querySelector('.tabbar-space, [data-space]'), panels: ['deck', 'liveset', 'midihub', 'helix'].filter(p => document.getElementById('panel-' + p)),
    code: ['SLMidiHub', 'SLSynthDeck', 'SLSynthTab', 'SLSynthLive', 'SLHelix', 'SLDeckModx'].filter(k => window[k]),
    toast: (document.getElementById('app-toast') || {}).textContent || '', manifest: document.querySelector('link[rel=manifest]').getAttribute('href') }));
  ok(a.app === 'practice' && a.tabs === 'Learn|Guitar|Keys|Play|Train' && !a.cross, 'five tabs and no Gear button: ' + a.tabs);
  ok(a.panels.length === 0 && a.code.length === 0, 'no Synth or Helix page and none of their code: ' + J([a.panels, a.code]));
  ok(a.active === 'quiz' && /soundLAB Gear/.test(a.toast), 'a stored Synth Deck tab opens Exercises and says Gear is its own app: ' + a.toast);
  ok(a.manifest === 'manifest.webmanifest', 'soundLAB keeps its own manifest');
  const b = await sl.evaluate(async () => { App.switchTo('helix'); await new Promise(r => setTimeout(r, 100)); return App.active; });
  ok(b === 'quiz', 'App.switchTo("helix") stays in soundLAB (home)');

  console.log('# soundLAB Gear: its own app');
  const gp = await open(env.GEAR_URL);
  const g = await gp.evaluate(() => ({ app: App.appId, active: App.active, space: App.space, title: document.title,
    tabs: [...document.querySelectorAll('#tabbar .tabbar-btn')].map(b => b.textContent).join('|'), cross: !!document.querySelector('.tabbar-space, [data-space]'),
    tag: getComputedStyle(document.querySelector('.brand .tag-gear')).display, icon: document.querySelector('link[rel=icon]').getAttribute('href'),
    manifest: document.querySelector('link[rel=manifest]').getAttribute('href'), touch: document.querySelector('link[rel=apple-touch-icon]').getAttribute('href'),
    code: ['SLMidiHub', 'SLSynthDeck', 'SLSynthTab', 'SLSynthLive', 'SLHelix'].filter(k => !window[k]), practice: ['SLQuiz', 'Woodshed'].filter(k => window[k]),
    go: document.getElementById('cx-go').children.length }));
  ok(g.app === 'gear' && g.space === 'gear' && g.title === 'soundLAB Gear' && g.tabs === 'Synth|Helix|Beat Pad' && !g.cross, 'Gear: three tabs, Synth, Helix and Beat Pad, its own title: ' + J([g.title, g.tabs]));
  ok(g.active === 'deck', 'a first start opens the Synth Deck');
  ok(g.tag !== 'none' && g.icon === 'icons/gear.svg' && g.manifest === 'gear.webmanifest' && g.touch === 'icons/gear-192.png', 'its own badge, icon and manifest: ' + J([g.tag, g.icon, g.manifest]));
  ok(g.code.length === 0 && g.practice.length === 0, 'the Synth and Helix code, and no practice pages: ' + J([g.code, g.practice]));
  ok(g.go === 0, 'the key menu has no "Use the key on" row of practice pages');
  const m = JSON.parse(fs.readFileSync(path.join(env.ROOT, 'gear.webmanifest'), 'utf8'));
  const files = m.icons.map(i => i.src).concat(['icons/gear.ico']).filter(f => !fs.existsSync(path.join(env.ROOT, f)));
  ok(m.name === 'soundLAB Gear' && m.start_url === 'gear.html' && m.id === 'gear.html' && files.length === 0, 'the manifest names Gear, starts at gear.html, its icons are on disk: ' + J(files));

  console.log('# one key, one tempo, two windows');
  await sl.evaluate(() => { App.ctx(true); const r = document.getElementById('cx-root'); r.value = '7'; r.dispatchEvent(new Event('change')); const s = document.getElementById('cx-scale'); s.value = 'dorian'; s.dispatchEvent(new Event('change'));
    const t = document.getElementById('cx-bpm'); t.value = '96'; t.dispatchEvent(new Event('change')); App.ctx(false); });
  await gp.waitForTimeout(300);
  const k = await gp.evaluate(() => ({ root: document.getElementById('cx-root').value, scale: document.getElementById('cx-scale').value, bpm: document.getElementById('cx-bpm').value, chip: document.getElementById('ctx-btn').getAttribute('aria-label') }));
  ok(k.root === '7' && k.scale === 'dorian' && k.bpm === '96', 'a key and tempo picked in soundLAB show in Gear at once: ' + J(k));
  await gp.evaluate(() => App.emit('fb:set', { source: 'preset', root: 2, scale: 'major', mode: 1 })); // a Synth preset sets the app key
  await sl.waitForTimeout(300);
  const k2 = await sl.evaluate(() => ({ root: document.getElementById('cx-root').value, scale: document.getElementById('cx-scale').value, stored: App.store.get('fb.root') }));
  ok(k2.root === '2' && k2.scale === 'major' && k2.stored === 2, 'a key a Synth preset sets in Gear is kept, and soundLAB follows: ' + J(k2));

  console.log('# each app keeps its own last page');
  await gp.evaluate(() => App.switchTo('helix')); await sl.evaluate(() => App.switchTo('piano'));
  const st = await sl.evaluate(() => [App.store.get('app.tab'), App.store.get('app.lastTab.gear')]);
  ok(st[0] === 'piano' && st[1] === 'helix', 'soundLAB remembers Piano, Gear remembers Helix: ' + J(st));
  await gp.reload(); await gp.waitForFunction(() => window.App && App.active);
  ok(await gp.evaluate(() => App.active) === 'helix', 'Gear opens again on Helix');
  const sg = await gp.evaluate(async () => { App.switchTo('songs'); await new Promise(r => setTimeout(r, 100)); return [App.active, document.getElementById('app-toast').textContent]; });
  ok(sg[0] === 'helix' && /Practice pages are in soundLAB/.test(sg[1]), 'a practice page asked for in Gear: Gear stays, the toast says where it is: ' + J(sg));

  console.log('# 2.7.4: Follow Spotify and the key menu in Gear');
  const np = await gp.evaluate(() => ({ np: !!(App.nowPlaying && App.nowPlaying.setOn), sec: !!document.querySelector('#cx-np'), ac: !!App.activeChords, chip: !!document.getElementById('ac-chip'),
    lumi: !!document.getElementById('cx-lumi') || !!document.querySelector('[id^="cx-"][id*="disp"]'), lock: !!document.getElementById('cx-lock'), bend: !!document.getElementById('cx-bend') }));
  ok(np.np && np.sec && np.ac && np.chip && np.lock && np.bend, 'Gear\'s key menu has Follow Spotify, Active chords, Scale Lock and Key Bend: ' + J(np));

  console.log('# the phone bar');
  await gp.setViewportSize({ width: 390, height: 844 }); await gp.waitForTimeout(150);
  const ph = await gp.evaluate(() => ({ n: document.querySelectorAll('#tabbar-m .tabbar-btn').length, tag: getComputedStyle(document.querySelector('.brand .tag-gear')).display, over: document.documentElement.scrollWidth > innerWidth }));
  ok(ph.n === 3 && ph.tag !== 'none' && !ph.over, 'phone: three tabs along the bottom, the GEAR badge stays, no sideways scroll: ' + J(ph));

  console.log('# 2.7.6: only soundLAB lights the LUMI; Gear sends it nothing');
  const lctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await lctx.addInitScript(() => {
    ['help.seen', 'help.done', 'qz.landed'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
    localStorage.setItem('guitarlab.midi.wanted', 'true');
    localStorage.setItem('guitarlab.midi.outId', JSON.stringify('lumi'));
    localStorage.setItem('guitarlab.lights.displayEnabled', 'true');
    window.__lumi = [];
    const lumiIn = { id: 'li', name: 'LUMI Keys BLOCK', state: 'connected', onmidimessage: null };
    const lumiOut = { id: 'lumi', name: 'LUMI Keys BLOCK', state: 'connected', send: b => window.__lumi.push(Array.from(b)) };
    const access = { inputs: new Map([['li', lumiIn]]), outputs: new Map([['lumi', lumiOut]]), sysexEnabled: true, onstatechange: null };
    navigator.requestMIDIAccess = () => Promise.resolve(access);
    window.__fromLumi = b => lumiIn.onmidimessage && lumiIn.onmidimessage({ data: new Uint8Array(b) });
  });
  const lerrs = [];
  const lopen = async url => { const p = await lctx.newPage(); p.on('pageerror', e => lerrs.push(e.message)); await p.goto(url);
    await p.waitForFunction(() => window.App && App.midi && App.active); await p.evaluate(() => App.midi.init && App.midi.init()); await p.waitForTimeout(600); return p; };
  const lg = await lopen(env.GEAR_URL);
  const lr = await lg.evaluate(async () => {
    const w = ms => new Promise(r => setTimeout(r, ms));
    App.midi.guide && App.midi.guide([60, 64, 67], [72]); App.midi.reveal && App.midi.reveal([0, 4, 7], 500);
    App.midi.setDisplayEnabled(false); App.midi.setDisplayEnabled(true);
    App.emit('fb:set', { source: 'bar', root: 5, scale: 'major', mode: 1 });
    __fromLumi([0x90, 60, 100]); await w(50); __fromLumi([0x80, 60, 0]); await w(400);
    window.dispatchEvent(new Event('pagehide')); await w(50);
    return { sent: __lumi.length, first: __lumi.slice(0, 3), heard: (App.midi.inputsHeard || []).map(p => p.name).join('|'),
      chip: !!document.getElementById('cx-led') && !document.getElementById('cx-led').hidden, painter: App.midi.painter ? App.midi.painter.state : '' };
  });
  ok(lr.sent === 0, 'Gear sends the LUMI nothing (no light notes, no painter, no reset): ' + J(lr.first));
  ok(/LUMI/.test(lr.heard), 'Gear still hears the LUMI\'s keys: ' + lr.heard);
  ok(!lr.chip, 'Gear\'s key menu has no LUMI Display switch');
  const ls = await lopen(env.URL);
  const lm = await ls.evaluate(async () => { App.midi.guide && App.midi.guide([60, 64, 67], []); await new Promise(r => setTimeout(r, 600)); return __lumi.length; });
  ok(lm > 0, 'soundLAB itself still lights the LUMI: ' + lm + ' messages');
  ok(lerrs.length === 0, 'no page errors with a LUMI' + (lerrs.length ? ': ' + lerrs.join(' | ') : ''));
  await lctx.close();

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await ctx.close(); await browser.close();
  console.log(fails ? '\nFAILED: ' + fails : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('FAIL (crash)', e); process.exit(1); });
