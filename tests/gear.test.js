// ONE APP (3.0; Matt: "theres some sort of block between soundlab and soundlab gear
// where i lose control of the mod via lumi keys ... we need this to be a seamless
// app"). 2.7.0 made soundLAB Gear a second page (gear.html), 2.8.0 a side panel of
// soundLAB (an iframe of that page) with a pop-out window. Two documents meant two
// MIDI connections, two Connect steps and keys that reached the synth only while
// the other document showed the right page. Now:
//   index.html = soundLAB, all of it: Practice | Guitar | Keys | Voice | Songs |
//     Gear. The Gear tab holds MODX Wave (3.1), Synth, Live sets, Helix, Beat Pad and MIDI as normal
//     pages. No iframe, no panel, no pop-out, no second document.
//   gear.html only forwards an old link or shortcut to index.html, on the Gear tab.
//   Two WINDOWS of soundLAB (the installed app and a browser tab) still share one
//     store: the key and tempo set in one follow in the other (storage events).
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
    if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1');
    ['help.seen', 'help.done', 'qz.landed'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
  });
  const errs = [];
  const open = async url => { const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(url); await p.waitForFunction(() => window.App && App.active); await p.waitForTimeout(250); return p; };

  console.log('# soundLAB: one app, the gear pages in it');
  const sl = await open(env.URL);
  const a = await sl.evaluate(() => ({ active: App.active, tabs: [...document.querySelectorAll('#tabbar .tabbar-btn')].map(b => b.textContent).join('|'),
    old: ['appId', 'docked', 'bind', 'gearDock', 'openApp', 'appUrl', 'setSpace', 'space'].filter(k => k in App),
    cross: !!document.querySelector('.tabbar-space, [data-space], .tabbar-gear, .tabbar-sep, .tag-gear'), frames: document.querySelectorAll('iframe').length,
    panels: ['modxwave', 'deck', 'liveset', 'midihub', 'helix', 'beatpad'].filter(p => !document.getElementById('panel-' + p)),
    code: ['SLMidiHub', 'SLSynthDeck', 'SLSynthTab', 'SLSynthLive', 'SLHelix', 'SLDeckModx', 'SLModxWave', 'SLBeatPad', 'SLControllerLink', 'SLQuiz', 'Woodshed'].filter(k => !window[k]),
    scripts: [...document.scripts].map(s => s.getAttribute('src') || '').filter(s => /bind\.js|geardock|gear-inbox/.test(s)),
    title: document.title, manifest: document.querySelector('link[rel=manifest]').getAttribute('href') }));
  ok(a.tabs === 'Practice|Guitar|Keys|Voice|Songs|Gear', 'six sections, Gear the last of them: ' + a.tabs);
  ok(a.active === 'quiz', 'a first start opens Exercises');
  ok(a.panels.length === 0 && a.code.length === 0, 'the MODX Wave, Synth, Helix and Beat Pad pages and their code are here, beside the practice pages: ' + J([a.panels, a.code]));
  ok(a.old.length === 0 && !a.cross && a.frames === 0 && a.scripts.length === 0, 'no second app: no app id, bind, dock, crossing button, GEAR badge or iframe: ' + J([a.old, a.cross, a.frames, a.scripts]));
  ok(/^soundLAB/.test(a.title) && a.manifest === 'manifest.webmanifest', 'one title, one manifest');
  const gone = ['js/bind.js', 'js/geardock.js', 'js/gear-inbox.js', 'gear.webmanifest', 'icons/gear.svg', 'icons/gear-192.png', 'icons/gear-512.png', 'icons/gear.ico', 'docs/GEAR-PANEL.md'].filter(f => fs.existsSync(path.join(env.ROOT, f)));
  ok(gone.length === 0, 'the panel, the bind, the inbox and the Gear manifest and icons are off the disk: ' + J(gone));

  console.log('# the Gear tab');
  const g = await sl.evaluate(async () => {
    const w = ms => new Promise(r => setTimeout(r, ms));
    document.querySelector('#tabbar .tabbar-btn[data-group="ggear"]').click(); await w(150);
    const first = App.active, pills = [...document.querySelectorAll('#subnav .subtab')].map(b => b.textContent + (b.classList.contains('active') ? '*' : '')).join('|');
    const seen = [];
    for (const b of [...document.querySelectorAll('#subnav .subtab')].map(x => x.getAttribute('data-page'))) {
      document.querySelector('#subnav .subtab[data-page="' + b + '"]').click(); await w(150);
      const el = document.getElementById('panel-' + b);
      seen.push([b, App.active === b, el.classList.contains('active') && el.innerHTML.length > 500, !el.querySelector('.error'), document.querySelector('#tabbar .tabbar-btn.active').textContent]);
    }
    App.switchTo('helix'); await w(100);
    return { first, pills, seen, helix: App.active, go: document.getElementById('cx-go').children.length, led: !!document.getElementById('cx-led') && !document.getElementById('cx-led').hidden, tab: App.store.get('app.tab') };
  });
  ok(g.first === 'modxwave' && g.pills === 'MODX Wave*|Synth|Live sets|Helix|Beat Pad|MIDI', 'Gear opens on the MODX Wave page (3.1); its pages: ' + g.pills);
  ok(g.seen.length === 6 && g.seen.every(r => r[1] && r[2] && r[3] && r[4] === 'Gear'), 'every Gear page opens in this window, built, under the Gear tab: ' + J(g.seen));
  ok(g.helix === 'helix' && g.tab === 'helix', 'App.switchTo("helix") goes to Helix, and it is the page to come back to: ' + J([g.helix, g.tab]));
  ok(g.go > 0 && g.led, 'on a Gear page the key menu is the same one: "Use the key on" row and the LUMI Display switch: ' + J([g.go, g.led]));
  await sl.reload(); await sl.waitForFunction(() => window.App && App.active); await sl.waitForTimeout(200);
  ok(await sl.evaluate(() => App.active) === 'helix', 'a reload comes back on Helix');

  console.log('# gear.html: an old link or shortcut');
  await sl.evaluate(() => App.switchTo('piano'));
  const gp = await ctx.newPage(); gp.on('pageerror', e => errs.push(e.message));
  await gp.goto(env.GEAR_URL); await gp.waitForFunction(() => window.App && App.active); await gp.waitForTimeout(250);
  const r1 = await gp.evaluate(() => ({ at: location.pathname.split('/').pop(), active: App.active, tabs: document.querySelectorAll('#tabbar .tabbar-btn').length }));
  ok(r1.at === 'index.html' && r1.active === 'deck' && r1.tabs === 6, 'gear.html forwards to soundLAB, on the Synth page: ' + J(r1));
  await gp.evaluate(() => localStorage.setItem('guitarlab.app.lastTab.gear', JSON.stringify('beatpad'))); // what a 2.8 Gear window left behind
  await gp.goto(env.GEAR_URL); await gp.waitForFunction(() => window.App && App.active); await gp.waitForTimeout(250);
  ok(await gp.evaluate(() => App.active) === 'beatpad', 'an old Gear window that was left on the Beat Pad opens there');
  const gh = fs.readFileSync(path.join(env.ROOT, 'gear.html'), 'utf8');
  ok(!/<script src=/.test(gh) && /location\.replace\('index\.html'/.test(gh), 'gear.html loads no app code of its own');

  console.log('# one key, one tempo, two windows of soundLAB');
  await sl.evaluate(() => { App.ctx(true); const r = document.getElementById('cx-root'); r.value = '7'; r.dispatchEvent(new Event('change')); const s = document.getElementById('cx-scale'); s.value = 'dorian'; s.dispatchEvent(new Event('change'));
    const t = document.getElementById('cx-bpm'); t.value = '96'; t.dispatchEvent(new Event('change')); App.ctx(false); });
  await gp.waitForTimeout(300);
  const k = await gp.evaluate(() => ({ root: document.getElementById('cx-root').value, scale: document.getElementById('cx-scale').value, bpm: document.getElementById('cx-bpm').value }));
  ok(k.root === '7' && k.scale === 'dorian' && k.bpm === '96', 'a key and tempo picked in one window show in the other at once: ' + J(k));
  await gp.evaluate(() => App.emit('fb:set', { source: 'preset', root: 2, scale: 'major', mode: 1 })); // a Synth preset sets the app key
  await sl.waitForTimeout(300);
  const k2 = await sl.evaluate(() => ({ root: document.getElementById('cx-root').value, scale: document.getElementById('cx-scale').value, stored: App.store.get('fb.root') }));
  ok(k2.root === '2' && k2.scale === 'major' && k2.stored === 2, 'a key a Synth preset sets is kept, and the other window follows: ' + J(k2));

  console.log('# Follow Spotify and the key menu, on a Gear page');
  const np = await gp.evaluate(() => ({ np: !!(App.nowPlaying && App.nowPlaying.setOn), sec: !!document.querySelector('#cx-np'), ac: !!App.activeChords, chip: !!document.getElementById('ac-chip'),
    lock: !!document.getElementById('cx-lock'), bend: !!document.getElementById('cx-bend') }));
  ok(np.np && np.sec && np.ac && np.chip && np.lock && np.bend, 'Follow Spotify, Active chords, Scale Lock and Key Bend: ' + J(np));

  console.log('# the phone bar');
  await gp.setViewportSize({ width: 390, height: 844 }); await gp.waitForTimeout(150);
  const ph = await gp.evaluate(() => { const bs = [...document.querySelectorAll('#tabbar-m .tabbar-btn')], ys = bs.map(b => Math.round(b.getBoundingClientRect().top));
    return { n: bs.length, oneRow: ys.every(y => y === ys[0]), narrow: Math.round(Math.min.apply(null, bs.map(b => b.getBoundingClientRect().width))), over: document.documentElement.scrollWidth > innerWidth }; });
  ok(ph.n === 6 && ph.oneRow && ph.narrow >= 44 && !ph.over, 'phone: six tabs in one row along the bottom, each wide enough for a thumb, no sideways scroll: ' + J(ph));

  console.log('# a LUMI: lit from every page, the Gear pages too');
  const lctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  await lctx.addInitScript(() => {
    ['help.seen', 'help.done', 'qz.landed'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
    localStorage.setItem('guitarlab.midi.wanted', 'true');
    localStorage.setItem('guitarlab.lights.displayEnabled', 'true');
    localStorage.setItem('guitarlab.lights.painter', 'false'); // note messages: a silent stand-in LUMI
    window.__lumi = []; window.__asked = 0;
    const lumiIn = { id: 'li', name: 'LUMI Keys BLOCK', state: 'connected', onmidimessage: null };
    const lumiOut = { id: 'lumi', name: 'LUMI Keys BLOCK', state: 'connected', send: b => window.__lumi.push(Array.from(b)) };
    const access = { inputs: new Map([['li', lumiIn]]), outputs: new Map([['lumi', lumiOut]]), sysexEnabled: true, onstatechange: null };
    navigator.requestMIDIAccess = () => { window.__asked++; return Promise.resolve(access); };
  });
  const lerrs = [];
  const lg = await lctx.newPage(); lg.on('pageerror', e => lerrs.push(e.message));
  await lg.goto(env.GEAR_URL); await lg.waitForFunction(() => window.App && App.midi && App.midi.ready && App.active === 'deck'); await lg.waitForTimeout(600);
  const lr = await lg.evaluate(async () => {
    const w = ms => new Promise(r => setTimeout(r, ms));
    const n0 = __lumi.length;
    App.midi.guide([60, 64, 67], [72]); await w(300);
    const onDeck = __lumi.length - n0;
    for (const p of ['modxwave', 'liveset', 'midihub', 'helix', 'beatpad', 'piano']) { App.switchTo(p); await w(200); }
    return { onDeck, asked: __asked, chip: !!document.getElementById('cx-led') && !document.getElementById('cx-led').hidden, state: App.midi.displayState && App.midi.displayState.connected };
  });
  ok(lr.onDeck > 0 && lr.chip, 'on the Synth page soundLAB lights the LUMI and the key menu has the LUMI Display switch: ' + J(lr));
  ok(lr.asked === 1, 'ONE MIDI connection for every page (the browser was asked once): ' + lr.asked);
  ok(lerrs.length === 0, 'no page errors with a LUMI' + (lerrs.length ? ': ' + lerrs.join(' | ') : ''));

  // HIDDEN MEANS HIDDEN (3.0). A class with a display of its own (.row, .mh-chk, label.field) used to
  // beat the hidden attribute: the MIDI page's Connect button stayed after connecting, the Synth
  // page's Add bank form and the Player's Change key row were always open. css/style.css now has
  // [hidden]{display:none !important}; the one element shown on purpose is the MIDI page's Control
  // view while the Synth page borrows it (js/synthtab.js).
  console.log('# hidden means hidden');
  const shown = await lg.evaluate(async () => {
    const w = ms => new Promise(r => setTimeout(r, ms));
    const found = {};
    const look = where => {
      document.querySelectorAll('[hidden]').forEach(el => {
        if (getComputedStyle(el).display === 'none') return;
        for (let a = el.parentElement; a; a = a.parentElement) if (getComputedStyle(a).display === 'none') return;
        if (el.matches('#panel-deck .mh-view[data-view=control]')) return;      // the Synth page's borrowed view
        const name = el.id ? '#' + el.id : el.tagName.toLowerCase() + '.' + String(el.className).trim().split(/\s+/).join('.');
        (found[name] = found[name] || []).push(where);
      });
    };
    const pages = [...document.querySelectorAll('main > .panel[id^="panel-"]')].map(el => el.id.slice(6));
    for (const p of pages.concat(['metronome', 'lights', 'rig'])) { App.switchTo(p); await w(120); look(p); }
    for (const v of ['control', 'player', 'play', 'controls', 'rules', 'sysex', 'monitor', 'learn']) { App.switchTo('midihub'); SLMidiHub.api.view(v); await w(120); look('midihub ' + v); }
    App.switchTo('quiz'); App.ctx(true); await w(150); look('key menu'); App.ctx(false);
    const connect = document.getElementById('mh-connect'), loop = document.getElementById('mh-looplab');
    return { found, pages: pages.length, connect: connect ? getComputedStyle(connect).display : 'missing', loop: loop ? getComputedStyle(loop).display : 'missing', ready: App.midi.ready };
  });
  ok(shown.pages >= 20 && Object.keys(shown.found).length === 0, 'no element with the hidden attribute is on screen, on any of the ' + shown.pages + ' pages, the three sheets, the MIDI page\'s views or the key menu' +
    (Object.keys(shown.found).length ? ':\n    ' + Object.keys(shown.found).map(k => k + ' (' + shown.found[k].slice(0, 3).join(', ') + ')').join('\n    ') : ''));
  ok(shown.ready && shown.connect === 'none' && shown.loop === 'none', 'connected: the MIDI page\'s "Connect MIDI" button is gone, and "Its own keys too" stays folded while Thru is off: ' + J({ connect: shown.connect, loop: shown.loop }));
  await lctx.close();

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await ctx.close(); await browser.close();
  console.log(fails ? '\nFAILED: ' + fails : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('FAIL (crash)', e); process.exit(1); });
