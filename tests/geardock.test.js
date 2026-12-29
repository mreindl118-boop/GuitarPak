// THE GEAR PANEL (2.8.0; js/geardock.js + js/bind.js; the owner: "Gear needs to be a
// panel extension of soundLAB, not a whole separate app ... a detachable thing where
// I can open and close each from their own source, they bind together when both open
// and work together ... without structural overlap").
//   - soundLAB's last tab-bar button opens soundLAB Gear INSIDE soundLAB: an iframe of
//     gear.html on the right, beside the page (>= 1280 px), a drawer (narrower), or
//     over the page (a phone). Docked, Gear has a slim header only; the key menu,
//     Settings and the sheets are soundLAB's.
//   - Gear started from its own icon while soundLAB is on screen (or the other way
//     round) moves into the panel; the panel's arrow button pops it out into its own
//     window, and "Dock in soundLAB" / soundLAB's Gear button bring it back.
//   - Bound, nothing is doubled: a key plays one sound, the pedal acts in one document,
//     Hear input and Follow Spotify run in soundLAB only, one scrollbar per side.
//   - Moving Gear between a window and the panel starts it again, so a Gear that is
//     playing (busy) is never moved by a rule, and a press asks once more first.
// A window "started from its icon" is a tab the BROWSER opens at the address (CDP
// Target.createTarget): one history entry, as an app window has. page.goto() leaves two
// (about:blank first) = a browser tab with history, which may not close itself.
const { chromium } = require('playwright');
const env = require('./env');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const J = JSON.stringify;

(async () => {
  // real scrollbars (Playwright hides them by default): the stand-in scrollbar at the divider needs them
  const browser = await chromium.launch({ executablePath: env.CHROMIUM, args: ['--autoplay-policy=no-user-gesture-required'], ignoreDefaultArgs: ['--hide-scrollbars'] });
  const errs = [];
  const watch = (p, tag) => { p.on('pageerror', e => errs.push(tag + ': ' + e.message)); return p; };
  const seed = (opt) => {
    opt = opt || {};
    window.SL_BIND_CLOSE_MS = 60;                     // the "moving into soundLAB" word, shortened
    window.SL_NP_CONFIG = { supported: false };       // Follow Spotify never calls the Spotify Link here
    if (opt.noBind) window.SL_BIND = false;
    window.__wait = (ms) => new Promise(r => setTimeout(r, ms));
    window.__q = (s) => document.querySelector(s);
    // 2.8.4: what a window asks of its own size and place (a popped-out Gear fits itself once)
    window.__fits = [];
    const rz = window.resizeTo, mv = window.moveTo;
    window.resizeTo = function (w, h) { window.__fits.push(['resize', w, h]); return rz.apply(this, arguments); };
    window.moveTo = function (x, y) { window.__fits.push(['move', x, y]); return mv.apply(this, arguments); };
    // one fake LUMI and one fake MODX per document (a real port reaches every document that opened it)
    window.__sent = { lumi: [], modx: [] };
    const lumiIn = { id: 'li', name: 'LUMI Keys BLOCK', state: 'connected', onmidimessage: null };
    const modxIn = { id: 'mi', name: 'MODX-1', state: 'connected', onmidimessage: null };
    const keysIn = { id: 'ki', name: 'KeyStep 37', state: 'connected', onmidimessage: null };
    const lumiOut = { id: 'lumi', name: 'LUMI Keys BLOCK', state: 'connected', send: b => window.__sent.lumi.push(Array.from(b)) };
    const modxOut = { id: 'modx1', name: 'MODX-1', state: 'connected', send: b => window.__sent.modx.push(Array.from(b)) };
    navigator.requestMIDIAccess = () => Promise.resolve({ inputs: new Map([['li', lumiIn], ['mi', modxIn], ['ki', keysIn]]), outputs: new Map([['lumi', lumiOut], ['modx1', modxOut]]), sysexEnabled: true, onstatechange: null });
    window.__fromLumi = (bytes) => lumiIn.onmidimessage && lumiIn.onmidimessage({ data: new Uint8Array(bytes) });
    window.__fromKeys = (bytes) => keysIn.onmidimessage && keysIn.onmidimessage({ data: new Uint8Array(bytes) });
    try { sessionStorage.length; } catch (e) { return; }      // the blank first document of a noopener pop-up has no storage
    if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1');
    if (localStorage.getItem('guitarlab.help.seen')) return;   // one profile: only its first document seeds it
    ['help.seen', 'help.done', 'qz.landed', 'midi.wanted'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
    localStorage.setItem('guitarlab.lights.on', 'false');
    localStorage.setItem('guitarlab.midihub.profile', JSON.stringify('yamaha'));
    localStorage.setItem('guitarlab.gear.dock.told', '0');
    (opt.store || []).forEach(kv => localStorage.setItem('guitarlab.' + kv[0], JSON.stringify(kv[1])));
  };
  const mk = async (w, h, opt, extra) => { const c = await browser.newContext(Object.assign({ viewport: { width: w, height: h }, serviceWorkers: 'block' }, extra || {})); await c.addInitScript(seed, opt || {}); return c; };
  const booted = p => p.waitForFunction(() => window.App && App.active);
  const goto = async (ctx, url, tag) => { const p = watch(await ctx.newPage(), tag || 'page'); await p.goto(url); await booted(p); await p.waitForTimeout(250); return p; };
  // a window the browser opens right at the address: what an app icon does
  const icon = async (ctx, anyPage, url, tag) => {
    const cdp = await browser.newBrowserCDPSession(), at = anyPage.url();
    const tg = (await cdp.send('Target.getTargets')).targetInfos.find(t => t.type === 'page' && t.url === at);
    const [p] = await Promise.all([ctx.waitForEvent('page'), cdp.send('Target.createTarget', { url, browserContextId: tg.browserContextId })]);
    await cdp.detach();
    return watch(p, tag || 'icon');
  };
  const gearFrame = p => p.frames().find(f => f !== p.mainFrame() && /gear\.html/.test(f.url()));
  const docked = async p => { await p.waitForFunction(() => { const f = App.gearDock.frame(); try { return !!(f && f.contentWindow.App && f.contentWindow.App.active && f.classList.contains('ready')); } catch (e) { return false; } }); await p.waitForTimeout(200); return gearFrame(p); };
  const dock = p => p.evaluate(() => { const d = App.gearDock, st = d.state(), h = document.querySelector('#tabbar .tabbar-gear') || document.querySelector('#tabbar-m .tabbar-gear');
    return { open: st.open, floating: st.floating, mode: st.mode, w: d._t().width, cls: document.documentElement.className.replace(/\s+/g, ' ').trim(), frame: !!document.querySelector('#gd-dock iframe'),
      handle: h ? { on: h.classList.contains('on'), out: h.classList.contains('out'), pressed: h.getAttribute('aria-pressed') } : null, toast: (document.getElementById('app-toast') || {}).hidden === false ? document.getElementById('app-toast').textContent : '' }; });
  // has that window closed? wait() waits for it (a slow machine), a fixed pause is only for what must NOT happen
  const closedBy = p => { const s = { closed: p.isClosed() }; p.on('close', () => { s.closed = true; });
    s.wait = (ms) => s.closed ? Promise.resolve(true) : new Promise(res => { const t = setTimeout(() => res(s.closed), ms || 8000); p.once('close', () => { clearTimeout(t); s.closed = true; res(true); }); }); return s; };
  const panelClosed = p => p.waitForFunction(() => !App.gearDock.state().open, null, { timeout: 8000 }).catch(() => {});
  const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 8000 }).catch(() => {});

  // ------------------------------------------------------------------ the panel
  console.log('# soundLAB: the Gear button and the closed panel');
  let ctx = await mk(1600, 900, { store: [['app.tab', 'deck']] });   // a 2.6.x profile left on the Synth Deck
  let sl = await goto(ctx, env.URL, 'soundLAB');
  const a = await sl.evaluate(() => ({ tabs: [...document.querySelectorAll('#tabbar .tabbar-btn')].map(b => b.textContent).join('|'), gear: [...document.querySelectorAll('#tabbar .tabbar-gear')].map(b => b.textContent + '/' + b.getAttribute('aria-pressed')).join(),
    last: document.querySelector('#tabbar').lastElementChild.className, m: !!document.querySelector('#tabbar-m .tabbar-gear'), can: App.gearDock.can(), active: App.active, code: ['SLMidiHub', 'SLSynthDeck', 'SLHelix'].filter(k => window[k]) }));
  ok(a.tabs === 'Learn|Guitar|Keys|Play|Train' && a.gear === 'Gear/false' && /tabbar-gear/.test(a.last) && a.m, 'five section tabs, then the Gear button (not a tab), in both tab bars: ' + J([a.tabs, a.gear]));
  let d = await dock(sl);
  ok(a.can && !d.open && !d.frame && d.cls === '' && a.code.length === 0, 'closed: no Gear frame, no Gear code in soundLAB, the page has the whole window');

  const st = await sl.evaluate(() => ({ active: App.active, toast: (document.getElementById('app-toast') || {}).textContent || '' }));
  ok(st.active === 'quiz' && /press Gear in the tab bar/.test(st.toast) && !d.open, 'a start page stored on the Synth Deck (2.6.x) opens Exercises, says where Gear is and opens nothing by itself: ' + st.toast);

  console.log('# open: soundLAB Gear inside soundLAB, beside the page');
  await sl.click('#tabbar .tabbar-gear');
  let fr = await docked(sl);
  d = await dock(sl);
  ok(d.open && d.mode === 'split' && /gd-open/.test(d.cls) && /gd-split/.test(d.cls) && d.handle.on && d.handle.pressed === 'true', 'the panel is open beside the page and the Gear button is lit: ' + J([d.mode, d.cls]));
  const g1 = await sl.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(), dk = r('#gd-dock'), tb = r('.topbar'), mn = r('main'), sb = document.querySelector('.gd-sb');
    return { dock: [Math.round(dk.left), Math.round(dk.top), Math.round(dk.right), Math.round(dk.bottom)], bar: [Math.round(tb.left), Math.round(tb.right), Math.round(tb.bottom)], main: [Math.round(mn.left), Math.round(mn.right)], iw: innerWidth, ih: innerHeight,
      cw: document.documentElement.clientWidth, sb: sb && !sb.hidden ? [Math.round(sb.getBoundingClientRect().left), Math.round(sb.getBoundingClientRect().right)] : null, active: App.active }; });
  ok(g1.dock[2] === g1.iw && g1.dock[3] === g1.ih && g1.dock[1] === g1.bar[2] && g1.bar[0] === 0 && g1.bar[1] === g1.iw, 'ONE top bar across the whole window, the panel under it down to the bottom: ' + J([g1.bar, g1.dock]));
  ok(g1.main[1] <= g1.dock[0] && g1.main[1] - g1.main[0] >= 900 - 40 && g1.dock[2] - g1.dock[0] >= 380 && g1.active === 'quiz', 'the page keeps its desktop width (>= 900 px with its margins), the panel >= 380 px, the page did not change: ' + J([g1.main, g1.dock]));
  ok(g1.sb && g1.sb[1] === g1.dock[0] && g1.cw === g1.iw, 'the page’s scrollbar stands at the divider (the window’s own is hidden): ' + J(g1.sb));
  const f1 = await fr.evaluate(() => { const vis = s => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== 'none'; };
    return { docked: App.docked, cls: document.documentElement.classList.contains('sl-docked'), active: App.active, tabs: [...document.querySelectorAll('#tabbar .tabbar-btn')].map(b => b.textContent).join('|'), topTabs: vis('#tabbar'), bottomTabs: vis('#tabbar-m'),
      own: ['.wordmark', '#settings-btn', '#ctx-btn', '#lights-btn', '#met-btn', '.foot'].filter(vis), kept: ['.tag-gear', '#help-btn', '#gd-pop', '#gd-close', '#subnav'].filter(vis), peers: App.bind._t().peers.map(p => p.role + (p.top ? '' : ':framed')), handle: !!document.querySelector('.tabbar-gear'), guard: history.state }; });
  ok(f1.docked && f1.cls && f1.active === 'deck' && f1.tabs.indexOf('Synth|Helix') === 0 && f1.topTabs && !f1.bottomTabs, 'inside: Gear knows it is docked, on the Synth Deck, its tabs along the top: ' + J([f1.active, f1.tabs]));
  ok(f1.own.length === 0 && f1.kept.length === 5, 'a slim header: the GEAR badge, Help, pop out, close and its page buttons; no wordmark, key chip, Settings, Lights, metronome or footer of its own: ' + J([f1.own, f1.kept]));
  ok(J(f1.peers) === '["practice"]' && !f1.handle && !(f1.guard && f1.guard.sl), 'the two documents know each other; no Gear button and no Back guard inside the panel');
  const p1 = await sl.evaluate(() => App.bind._t().peers.map(p => p.role + ':' + (p.docked ? 'docked' : 'window')));
  ok(J(p1) === '["gear:docked"]', 'soundLAB sees one Gear: its panel');

  console.log('# one top bar: what the panel asks for opens in soundLAB');
  const r1 = await fr.evaluate(async () => { App.switchTo('settings'); await __wait(150); return App.active; });
  const r2 = await sl.evaluate(async () => { const o = { active: App.active }; __q('#settings-btn').click(); await __wait(100); o.back = App.active; return o; });
  ok(r1 === 'deck' && r2.active === 'settings' && r2.back === 'quiz', 'Settings asked for in the panel opens soundLAB’s Settings (the panel stays on its page)');
  const r3 = await fr.evaluate(async () => { App.ctx(true); await __wait(150); return document.documentElement.classList.contains('ctx-open'); });
  const r4 = await sl.evaluate(async () => { const o = document.documentElement.classList.contains('ctx-open'); App.ctx(false); await __wait(50); return o; });
  ok(!r3 && r4, 'the key menu asked for in the panel is soundLAB’s key menu');
  const r5 = await fr.evaluate(async () => { App.switchTo('metronome'); await __wait(150); return [App.sheet || null, !__q('#sheet-metronome').hidden]; });
  const r6 = await sl.evaluate(async () => { const o = [App.sheet || null, !__q('#sheet-metronome').hidden]; __q('#sheet-metronome [data-sheet-close]').click(); await __wait(80); return o; });
  ok(!r5[1] && r6[0] === 'metronome' && r6[1], 'the metronome asked for in the panel opens over soundLAB: ' + J([r5, r6]));

  console.log('# what soundLAB’s one bar sets reaches the panel at once');
  await fr.evaluate(() => { window.__ev = []; ['fb:set', 'tempo', 'scale:lock', 'help:level', 'midi:bendon', 'colors'].forEach(n => App.on(n, d => window.__ev.push(n + ':' + (d && d.source || '')))); });
  await sl.evaluate(async () => { App.ctx(true); const r = __q('#cx-root'); r.value = '7'; r.dispatchEvent(new Event('change')); const t = __q('#cx-bpm'); t.value = '96'; t.dispatchEvent(new Event('change')); App.ctx(false);
    App.scaleLock.set(true); App.help.set(2); App.midi.setBendOn(true); App.setTheme('light'); App.setVolume(40); await __wait(350); });
  const s1 = await fr.evaluate(() => ({ root: App.store.get('fb.root'), bpm: App.store.get('met.bpm'), lock: document.documentElement.classList.contains('scale-locked') && App.scaleLock.on, help: App.help.level(), bend: App.midi.bendOn, theme: document.documentElement.getAttribute('data-theme'), ev: [...new Set(window.__ev)].sort() }));
  ok(s1.root === 7 && s1.bpm === 96 && s1.ev.includes('fb:set:other-app') && s1.ev.includes('tempo:other-app'), 'the key and tempo: ' + J([s1.root, s1.bpm]));
  ok(s1.lock && s1.help === 2 && s1.bend === true && s1.theme === 'light' && s1.ev.includes('scale:lock:other-app') && s1.ev.includes('help:level:other-app') && s1.ev.some(e => /^midi:bendon/.test(e)), 'Scale Lock, the Help level, Key Bend and the look: ' + J(s1.ev));
  await sl.evaluate(async () => { App.scaleLock.set(false); App.help.set(4); App.midi.setBendOn(false); App.setTheme('dark'); App.setVolume(100); await __wait(300); });
  const s2 = await fr.evaluate(() => [document.documentElement.classList.contains('scale-locked'), App.midi.bendOn, document.documentElement.getAttribute('data-theme')]);
  ok(!s2[0] && s2[1] === false && s2[2] === 'dark', 'and back again');
  const s3 = [await fr.evaluate(() => App.midi.inputId)];
  await sl.evaluate(async () => { App.midi.setInput('ki'); await __wait(300); }); s3.push(await fr.evaluate(() => [App.midi.inputId, App.midi.inputName]));
  await sl.evaluate(async () => { App.midi.setInput('all'); await __wait(300); }); s3.push(await fr.evaluate(() => App.midi.inputId));
  ok(s3[0] === 'all' && s3[1][0] === 'ki' && s3[2] === 'all', 'the keyboard picked in soundLAB’s Settings is the panel’s keyboard too: ' + J(s3));

  console.log('# a Gear page asked for in soundLAB shows in the panel');
  const n1 = await sl.evaluate(async () => { App.switchTo('helix'); await __wait(300); return App.active; });
  ok(n1 === 'quiz' && await fr.evaluate(() => App.active) === 'helix', 'App.switchTo("helix") in soundLAB: the panel goes to Helix, soundLAB stays on its page');
  await sl.evaluate(async () => { App.openApp('gear', 'liveset'); await __wait(300); });
  ok(await fr.evaluate(() => App.active) === 'liveset' && sl.frames().length === 2, 'App.openApp("gear", page) uses the open panel (no second Gear)');
  const n2 = await sl.evaluate(async () => { App.switchTo('beatpad'); await __wait(400); return [App.active, ['SLBeatPad', 'SLBeatEngine', 'SLControllerLink'].filter(k => window[k]).length]; });
  ok(n2[0] === 'quiz' && n2[1] === 0 && await fr.evaluate(() => App.active) === 'beatpad', 'App.switchTo("beatpad"): the panel goes to the Beat Pad, Gear’s third tab (none of its code runs in soundLAB’s own document)');
  await fr.evaluate(() => App.switchTo('deck'));

  console.log('# the divider');
  const w0 = d.w, gb = await sl.evaluate(() => { const r = __q('.gd-grip').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + 300, role: __q('.gd-grip').getAttribute('role'), now: +__q('.gd-grip').getAttribute('aria-valuenow') }; });
  await sl.mouse.move(gb.x, gb.y); await sl.mouse.down(); await sl.mouse.move(gb.x + 120, gb.y, { steps: 5 });
  const mid = await sl.evaluate(() => ({ shield: !__q('.gd-shield').hidden, w: App.gearDock._t().width }));
  await sl.mouse.up(); await sl.waitForTimeout(150);
  const w1 = await sl.evaluate(() => ({ w: App.gearDock._t().width, frac: App.store.get('gear.dock.frac'), css: getComputedStyle(document.documentElement).getPropertyValue('--gd-w').trim(), shield: !__q('.gd-shield').hidden, fw: App.gearDock.frame().getBoundingClientRect().width }));
  ok(gb.role === 'separator' && gb.now === w0 && mid.shield && w1.w === w0 - 120 && w1.css === w1.w + 'px' && !w1.shield && Math.abs(w1.frac - w1.w / 1600) < 0.001 && Math.abs(w1.fw - w1.w) <= 1, 'dragging it resizes the panel and the size is kept: ' + J([w0, w1.w, w1.frac]));
  await sl.mouse.move(gb.x + 120, gb.y); await sl.mouse.down(); await sl.mouse.move(100, gb.y, { steps: 5 }); await sl.mouse.up();
  const w2 = await sl.evaluate(() => App.gearDock._t().width);
  await sl.mouse.move(1600 - w2 + 4, gb.y); await sl.mouse.down(); await sl.mouse.move(1590, gb.y, { steps: 5 }); await sl.mouse.up();
  const w3 = await sl.evaluate(() => App.gearDock._t().width);
  ok(w2 === 1600 - 900 && w3 === 380, 'it stops where the page would lose its desktop layout (900 px) and where the panel gets too narrow (380 px): ' + J([w2, w3]));
  await sl.evaluate(() => { __q('.gd-grip').focus(); }); await sl.keyboard.press('ArrowLeft'); await sl.keyboard.press('ArrowLeft');
  const w4 = await sl.evaluate(() => App.gearDock._t().width);
  await sl.dblclick('.gd-grip', { position: { x: 4, y: 300 } }); await sl.waitForTimeout(100);
  const w5 = await sl.evaluate(() => [App.gearDock._t().width, App.store.get('gear.dock.frac')]);
  ok(w4 === 380 + 48 && w5[0] === w0 && !w5[1], 'arrow keys move it; a double-click goes back to the standard size: ' + J([w4, w5]));

  console.log('# the page’s scrollbar');
  const sc = await sl.evaluate(async () => { const sb = __q('.gd-sb'), o = {}; window.scrollTo(0, 400); await __wait(120); o.a = [Math.round(pageYOffset), Math.round(sb.scrollTop)]; sb.scrollTop = 150; await __wait(120); o.b = [Math.round(pageYOffset), Math.round(sb.scrollTop)];
    o.bar = __q('.topbar').classList.contains('bar-hidden') ? getComputedStyle(__q('.topbar')).transform : 'shown'; window.scrollTo(0, 0); await __wait(80); return o; });
  ok(sc.a[0] === 400 && sc.a[1] === 400 && sc.b[0] === 150 && sc.b[1] === 150, 'it follows the page and scrolls the page: ' + J([sc.a, sc.b]));
  ok(sc.bar === 'shown' || sc.bar === 'none', 'the top bar stays put while the panel is open (it is the bar of both halves)');

  console.log('# close: Gear is closed, not hidden');
  await sl.click('#gd-dock iframe', { position: { x: 300, y: 400 } }).catch(() => {});
  await fr.click('#gd-close'); await sl.waitForTimeout(350);
  d = await dock(sl);
  const c1 = await sl.evaluate(() => ({ peers: App.bind._t().peers.length, main: Math.round(__q('main').getBoundingClientRect().width), sb: __q('.gd-sb').hidden, pad: getComputedStyle(document.body).paddingRight }));
  ok(!d.open && !d.frame && d.cls === '' && !d.handle.on && d.handle.pressed === 'false' && sl.frames().length === 1, 'the panel’s X: the frame is gone and the Gear button is plain');
  ok(c1.peers === 0 && c1.main === 1150 && c1.sb && c1.pad === '0px', 'soundLAB knows Gear left; the page has the window back: ' + J(c1));
  await sl.evaluate(async () => { App.switchTo('midihub'); await __wait(200); });
  fr = await docked(sl);
  ok(await fr.evaluate(() => App.active) === 'midihub' && await sl.evaluate(() => App.active) === 'quiz', 'a Gear page asked for with the panel closed opens the panel on that page');

  console.log('# a reload keeps the panel; a new start does not');
  await sl.reload(); await booted(sl);
  fr = await docked(sl);
  ok((await dock(sl)).open && await fr.evaluate(() => App.active) === 'midihub', 'after a reload the panel is back, on the same Gear page');
  const sl2 = await goto(ctx, env.URL, 'soundLAB 2');
  ok(!(await dock(sl2)).open && (await dock(sl2)).handle.out === false, 'another soundLAB window starts without it (and shows no "out" mark for a panel)');
  await sl2.close();
  await sl.click('#tabbar .tabbar-gear'); await sl.waitForTimeout(250);
  ok(!(await dock(sl)).open, 'the Gear button closes it');

  // ------------------------------------------------------------------ bound on launch
  console.log('# both open = bound: Gear started from its own icon moves into soundLAB');
  let gw = await icon(ctx, sl, env.GEAR_URL, 'gear icon'), gone = closedBy(gw);
  fr = await docked(sl);
  await gone.wait();
  d = await dock(sl);
  ok(gone.closed && d.open && d.handle.on && await fr.evaluate(() => App.active) === 'midihub', 'that window closed itself and soundLAB’s panel opened on Gear’s last page');
  ok(/docked here now/.test(d.toast), 'soundLAB says where Gear went: ' + d.toast);
  ok(await sl.evaluate(() => App.bind._t().peers.length) === 1, 'one Gear: the panel');
  gw = await icon(ctx, sl, env.GEAR_URL, 'gear icon 2'); gone = closedBy(gw);
  await gone.wait(); await sl.waitForTimeout(300);
  ok(gone.closed && (await dock(sl)).open && sl.frames().length === 2, 'started again while the panel is open: that window closes, the panel stays');
  await ctx.close();

  console.log('# ... and the other way round: soundLAB started while Gear is open');
  ctx = await mk(1600, 900);
  const blank = watch(await ctx.newPage(), 'blank'); await blank.goto(env.URL.replace(/index\.html.*$/, 'version.json'));
  gw = await icon(ctx, blank, env.GEAR_URL, 'gear alone'); await booted(gw); await gw.waitForTimeout(300);
  const al = await gw.evaluate(async () => { App.switchTo('helix'); await __wait(150); const vis = s => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== 'none'; };
    return { docked: App.docked, canClose: App.bind.canClose(), hist: history.length, peers: App.bind._t().peers.length, own: ['.wordmark', '#settings-btn', '#ctx-btn', '#met-btn'].filter(vis).length, dockin: vis('#gd-dockin'), np: App.nowPlaying.on, mon: App.audioIn.monitor }; });
  ok(!al.docked && al.own === 4 && !al.dockin && al.peers === 0, 'Gear alone is the whole app: its own bar, no Dock button: ' + J(al));
  ok(al.canClose && al.hist === 1, 'a window from the icon has one history entry (no Back guard), so it may close itself later');
  gone = closedBy(gw);
  sl = await goto(ctx, env.URL, 'soundLAB');
  fr = await docked(sl);
  await gone.wait();
  ok(gone.closed && (await dock(sl)).open && await fr.evaluate(() => App.active) === 'helix', 'soundLAB took the open Gear window as its panel, on Helix');
  await fr.evaluate(() => App.switchTo('deck'));

  console.log('# soundLAB out of sight: Gear from its icon stays a window until soundLAB is back on screen');
  await fr.click('#gd-close'); await sl.waitForTimeout(300);
  const hide = (p, on) => p.evaluate(on => { window.__hid = on; if (!window.__hidSet) { window.__hidSet = true; Object.defineProperty(document, 'hidden', { configurable: true, get: () => window.__hid }); } document.dispatchEvent(new Event('visibilitychange')); }, on);
  await hide(sl, true); await sl.waitForTimeout(150);
  gw = await icon(ctx, sl, env.GEAR_URL, 'gear, soundLAB hidden'); await booted(gw); await gw.waitForTimeout(900);
  d = await dock(sl);
  const hv = await gw.evaluate(() => ({ dockin: !!document.getElementById('gd-dockin') && !document.getElementById('gd-dockin').hidden, peers: App.bind._t().peers.map(p => p.role + ':' + p.visible) }));
  ok(!gw.isClosed() && !d.open && d.handle.out && !hv.dockin && J(hv.peers) === '["practice:false"]', 'soundLAB minimized: the Gear window stays (nobody would see where it went), with no Dock button: ' + J(hv));
  gone = closedBy(gw);
  await hide(sl, false);
  fr = await docked(sl); await gone.wait();
  ok(gone.closed && (await dock(sl)).open, 'soundLAB back on screen: both open = bound, the window moved into the panel');
  await fr.evaluate(() => App.switchTo('deck'));

  // ------------------------------------------------------------------ pop out, dock back
  console.log('# pop out: Gear in its own window');
  // 2.8.4: the window it asks for (window.open's features) and the box it fits itself to once
  // (a test browser sizes windows its own way, so the real windows are checked with real windows:
  // the popout-full tool beside realapp.js); the box = the WINDOW: corner + outer size
  const spyOpen = p => p.evaluate(() => { if (window.__opens) return; window.__opens = []; const o = window.open; window.open = function (u, n, f) { window.__opens.push(String(f || '')); return o.apply(this, arguments); }; });
  const lastOpen = p => p.evaluate(() => { const f = (window.__opens || []).slice(-1)[0] || '', o = {}; f.split(',').forEach(kv => { const i = kv.indexOf('='), k = i < 0 ? kv : kv.slice(0, i), v = i < 0 ? true : kv.slice(i + 1); o[k] = v === true || isNaN(+v) ? v : +v; }); return o; });
  const floatBox = p => p.evaluate(() => JSON.parse(localStorage.getItem('guitarlab.gear.float.box') || 'null'));
  const winBox = p => p.evaluate(() => ({ x: screenX, y: screenY, w: outerWidth, h: outerHeight }));
  // what a pop out should ask for when no box is kept: soundLAB's window, 32 px in and 32 px smaller
  const cascade = p => p.evaluate(() => ({ x: screenX + 32, y: screenY + 32, w: Math.max(480, outerWidth - 32), h: Math.max(560, outerHeight - 32), dock: Math.round(document.getElementById('gd-dock').getBoundingClientRect().width), page: innerWidth }));
  // the new window fitted itself to what was asked, or came out right and did nothing
  const fitted = (fits, o) => fits.length === 0 || J(fits) === J([['resize', o.width, o.height], ['move', o.left, o.top]]);
  await sl.evaluate(() => localStorage.removeItem('guitarlab.gear.float.box'));
  await spyOpen(sl);
  const own = await cascade(sl);
  let [pop] = await Promise.all([ctx.waitForEvent('page'), fr.click('#gd-pop')]);
  watch(pop, 'popped'); await booted(pop); await panelClosed(sl);
  let of = await lastOpen(sl);
  ok(of.popup === 'yes' && of.noopener === true && of.width === own.w && of.height === own.h && of.left === own.x && of.top === own.y && own.dock < own.page - 400,
    'it opens as a FULL window, soundLAB’s window cascaded 32 px (its corner stays in sight), not a strip the panel’s width (' + own.dock + ' px): ' + J(of));
  let fits = await pop.evaluate(() => window.__fits);
  ok(fitted(fits, of) && await pop.evaluate(() => localStorage.getItem('guitarlab.gear.float.want') === 'null'),
    'the new window took the box it was opened for and fitted itself to it once, if the browser made it another size: ' + J(fits));
  await until(pop, () => { const b = JSON.parse(localStorage.getItem('guitarlab.gear.float.box') || 'null'); return !!b && b.x === screenX && b.y === screenY && b.w === outerWidth && b.h === outerHeight; });
  ok(J(await floatBox(pop)) === J(await winBox(pop)), 'it keeps its own box: corner and outer size, the units of moveTo / resizeTo: ' + J(await floatBox(pop)));
  await until(pop, () => { const t = document.getElementById('app-toast'), b = document.getElementById('gd-dockin'); return !!t && !t.hidden && !!b && !b.hidden; });
  d = await dock(sl);
  const po = await pop.evaluate(() => { const vis = s => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== 'none'; };
    return { url: location.href, float: App.bind.float, docked: App.docked, canClose: App.bind.canClose(), active: App.active, own: ['.wordmark', '#settings-btn', '#ctx-btn', '#met-btn'].filter(vis).length, dockin: vis('#gd-dockin'), w: innerWidth, toast: (document.getElementById('app-toast') || {}).textContent || '' }; });
  ok(!d.open && !d.frame && d.floating && d.handle.out && !d.handle.on, 'the panel closed and soundLAB’s Gear button shows Gear is out: ' + J(d.handle));
  ok(!/docked here now/.test(d.toast), 'soundLAB’s "docked here now" note went with the panel (popped out seconds after it docked): ' + J(d.toast));
  ok(/gear\.html$/.test(po.url) && po.float && !po.docked && po.active === 'deck' && po.own === 4, 'the window is the whole Gear app, on the page the panel showed: ' + J([po.url.split('/').pop(), po.active]));
  ok(await pop.evaluate(() => window.opener === null && sessionStorage.getItem('sl.gd.open') === null), 'it is a window of its own (no opener: its own process, nothing of soundLAB’s session copied)');
  ok(po.dockin && po.canClose && /puts it back into soundLAB/.test(po.toast), 'it has a Dock in soundLAB button and says so the first times');
  const fb0 = await floatBox(pop);
  await pop.setViewportSize({ width: 1180, height: 760 });
  await until(pop, (was) => { const b = JSON.parse(localStorage.getItem('guitarlab.gear.float.box') || 'null'); return !!b && b.x === screenX && b.y === screenY && b.w === outerWidth && b.h === outerHeight && JSON.stringify(b) !== was; }, J(fb0));
  const fb1 = await floatBox(pop), wb1 = await winBox(pop);
  ok(fb1 && J(fb1) === J(wb1) && J(fb1) !== J(fb0), 'resized by hand, the Gear window keeps its new size and place: ' + J(fb0) + ' -> ' + J(fb1));
  await sl.reload(); await booted(sl); await sl.waitForTimeout(900);
  ok(!(await dock(sl)).open && !pop.isClosed() && (await dock(sl)).handle.out, 'a popped-out Gear is never pulled back by itself (soundLAB reloaded: still out)');
  await pop.reload(); await booted(pop); await pop.waitForTimeout(600);
  ok(await pop.evaluate(() => App.bind.float) && !(await dock(sl)).open && !pop.isClosed(), 'nor when its own window reloads');

  console.log('# dock back: from the Gear window, and from soundLAB');
  gone = closedBy(pop);
  await pop.click('#gd-dockin');
  fr = await docked(sl); await gone.wait();
  ok(gone.closed && (await dock(sl)).open && (await dock(sl)).handle.on, '"Dock in soundLAB" closes the window and opens the panel');
  await spyOpen(sl);
  [pop] = await Promise.all([ctx.waitForEvent('page'), fr.click('#gd-pop')]);
  watch(pop, 'popped 2'); await booted(pop); await panelClosed(sl); await until(sl, () => App.gearDock.state().floating); gone = closedBy(pop);
  of = await lastOpen(sl);
  fits = await pop.evaluate(() => window.__fits);
  ok(of.width === fb1.w && of.height === fb1.h && of.left === fb1.x && of.top === fb1.y && fitted(fits, of), 'the next pop out opens it where it was left, at the size it was left: ' + J(of) + ', fitted ' + J(fits));
  await sl.click('#tabbar .tabbar-gear');
  fr = await docked(sl); await gone.wait();
  ok(gone.closed && (await dock(sl)).open, 'soundLAB’s Gear button pulls the window back in');
  // a place no window can have (a minimized window's corner reads -32000 on Windows) is never used
  await sl.evaluate(() => localStorage.setItem('guitarlab.gear.float.box', JSON.stringify({ x: -32000, y: -32000, w: 160, h: 27 })));
  const own3 = await cascade(sl);
  [pop] = await Promise.all([ctx.waitForEvent('page'), fr.click('#gd-pop')]);
  watch(pop, 'popped 3'); await booted(pop); await panelClosed(sl); await until(sl, () => App.gearDock.state().floating);
  of = await lastOpen(sl);
  ok(of.width === own3.w && of.height === own3.h && of.left === own3.x && of.top === own3.y, 'a kept place no window can have is not used: soundLAB’s window, cascaded, again: ' + J(of));
  const fb3 = await until(pop, () => { const b = JSON.parse(localStorage.getItem('guitarlab.gear.float.box') || 'null'); return !!b && b.x > -20000; }).then(() => floatBox(pop));
  ok(fb3 && fb3.x > -20000 && fb3.w >= 200, 'and the new window writes a real one over it: ' + J(fb3));
  await pop.close(); await until(sl, () => !App.gearDock.state().floating); await sl.waitForTimeout(150);
  d = await dock(sl);
  ok(!d.open && !d.floating && !d.handle.out && !d.handle.on, 'closing the Gear window by hand just closes Gear (the button is plain, the panel stays closed)');
  await blank.close();

  // ------------------------------------------------------------------ windows that cannot close themselves
  console.log('# a Gear tab that cannot close itself is left alone');
  const tab = await goto(ctx, env.GEAR_URL, 'gear tab'); await sl.waitForTimeout(500);
  const tb = await tab.evaluate(() => ({ canClose: App.bind.canClose(), hist: history.length, dockin: !!document.getElementById('gd-dockin') && !document.getElementById('gd-dockin').hidden }));
  d = await dock(sl);
  ok(!tb.canClose && tb.hist > 1 && !tb.dockin && !tab.isClosed() && !d.open && d.handle.out, 'it stays, without a Dock button; soundLAB shows Gear is out: ' + J(tb));
  await sl.click('#tabbar .tabbar-gear'); await sl.waitForTimeout(300);
  d = await dock(sl);
  ok(!d.open && /open in its own window/.test(d.toast), 'the Gear button says why it will not open a second Gear: ' + d.toast);
  await tab.close(); await until(sl, () => !App.gearDock.state().floating);
  await sl.click('#tabbar .tabbar-gear'); fr = await docked(sl);
  d = await dock(sl);
  ok(d.open && !/Close that window/.test(d.toast), 'that tab closed: the Gear button opens the panel, and the line about the window is gone: ' + J(d.toast));
  const tab2 = await goto(ctx, env.GEAR_URL, 'gear tab 2'); await panelClosed(sl);
  d = await dock(sl);
  ok(!d.open && !tab2.isClosed() && /so the panel here closed/.test(d.toast), 'such a tab opened while the panel is open: the panel closes (one Gear), and says so: ' + d.toast);
  await tab2.close();
  await ctx.close();

  console.log('# one Gear window: a newer one closes the older');
  ctx = await mk(1400, 800);
  const b2 = watch(await ctx.newPage(), 'blank'); await b2.goto(env.URL.replace(/index\.html.*$/, 'version.json'));
  const gA = await icon(ctx, b2, env.GEAR_URL, 'gear A'); await booted(gA); await gA.waitForTimeout(300); const goneA = closedBy(gA);
  const gB = await icon(ctx, b2, env.GEAR_URL, 'gear B'); await booted(gB); await goneA.wait(); await until(gB, () => App.bind._t().peers.length === 0);
  ok(goneA.closed && !gB.isClosed() && await gB.evaluate(() => App.bind._t().peers.length) === 0, 'two started from the icon: the older closed itself, the newer is the one Gear');
  await ctx.close();

  // ------------------------------------------------------------------ never stop the music by itself
  console.log('# a Gear that is playing is never moved by itself');
  ctx = await mk(1600, 900);
  const b3 = watch(await ctx.newPage(), 'blank'); await b3.goto(env.URL.replace(/index\.html.*$/, 'version.json'));
  let gP = await icon(ctx, b3, env.GEAR_URL, 'gear playing'); await booted(gP);
  await gP.waitForFunction(() => App.midi && App.midi.ready && App.midi.hasOutput && window.SLMidiHub && window.SLSynthLive);
  const bz = await gP.evaluate(async () => {
    const o = { idle: App.bind.busy() };
    SLMidiHub.player.loadScore({ title: 'Long', bpm: 60, len: 64, notes: Array.from({ length: 64 }, (x, i) => ({ t: i, d: 1, m: 60 + (i % 5), partId: 'p1', v: 90 })) });
    await __wait(100); SLMidiHub.player.play(); await __wait(100); o.play = [SLMidiHub.api.busy(), App.bind.busy()];
    SLMidiHub.player.pause(); await __wait(50); o.paused = App.bind.busy();
    App.switchTo('midihub'); SLMidiHub.api.view && 0; const cb = document.getElementById('mh-clock'); cb.click(); await __wait(50); o.clock = App.bind.busy(); cb.click(); await __wait(50); o.clockOff = App.bind.busy();
    App.switchTo('liveset'); await __wait(100); SLSynthLive.setLive(true); o.live = App.bind.busy(); SLSynthLive.setLive(false); o.liveOff = App.bind.busy();
    App.switchTo('midihub'); SLMidiHub.player.play(); await __wait(600); o.sent = App.bind._t().busy; return o; });
  ok(bz.idle === '' && J(bz.play) === '["playing","playing"]' && bz.paused === '' && bz.clock === 'clock' && bz.clockOff === '' && bz.live === 'live' && bz.liveOff === '' && bz.sent === 'playing',
    'busy = the Hub’s Player plays, its MIDI clock runs, or Go Live is on: ' + J(bz));
  sl = await goto(ctx, env.URL, 'soundLAB'); await sl.waitForTimeout(900);
  d = await dock(sl);
  ok(!gP.isClosed() && !d.open && d.handle.out && await gP.evaluate(() => SLMidiHub.player.state.playing), 'soundLAB started while Gear plays a song in its window: nothing moves, the song plays on');
  const gN = await icon(ctx, sl, env.GEAR_URL, 'gear newer'), goneN = closedBy(gN);
  await goneN.wait(); await sl.waitForTimeout(300);
  ok(goneN.closed && !gP.isClosed() && !(await dock(sl)).open && await gP.evaluate(() => SLMidiHub.player.state.playing), 'Gear started again from its icon: the NEW window closes (it says the other one is playing), the song plays on');
  await sl.click('#tabbar .tabbar-gear'); await sl.waitForTimeout(500);
  d = await dock(sl);
  ok(!d.open && !gP.isClosed() && /Press Gear once more/.test(d.toast), 'soundLAB’s Gear button asks first: ' + d.toast);
  let goneP = closedBy(gP);
  await sl.click('#tabbar .tabbar-gear');
  fr = await docked(sl); await goneP.wait();
  d = await dock(sl);
  ok(goneP.closed && d.open, 'the second press brings Gear into the panel');
  ok(!/once more/.test(d.toast), 'and the line that asked is gone (it would ask for a third press, which closes the panel): ' + J(d.toast));
  await fr.waitForFunction(() => window.SLMidiHub && App.bind);
  await fr.evaluate(() => { App.bind.busy('test', true); });
  await sl.waitForTimeout(500);
  const before = ctx.pages().length;
  await fr.click('#gd-pop'); await sl.waitForTimeout(700);
  d = await dock(sl);
  ok(d.open && ctx.pages().length === before && /Press the arrow once more/.test(d.toast), 'pop out with something playing asks first: ' + d.toast);
  let [pb] = await Promise.all([ctx.waitForEvent('page'), fr.click('#gd-pop')]);
  watch(pb, 'popped busy'); await booted(pb); await panelClosed(sl);
  d = await dock(sl);
  ok(!d.open && !pb.isClosed() && !/once more/.test(d.toast), 'the second press pops it out, and the line that asked is gone: ' + J(d.toast));
  await pb.waitForFunction(() => { const b = document.getElementById('gd-dockin'); return !!b && !b.hidden; }, null, { timeout: 5000 });
  await pb.evaluate(() => { App.bind.busy('test', true); });
  await pb.click('#gd-dockin'); await pb.waitForTimeout(400);
  const dk1 = await pb.evaluate(() => (document.getElementById('app-toast') || {}).textContent || '');
  ok(!pb.isClosed() && !(await dock(sl)).open && /Press Dock in soundLAB once more/.test(dk1), 'the window’s Dock button asks first too: ' + dk1);
  goneP = closedBy(pb);
  await pb.click('#gd-dockin');
  fr = await docked(sl); await goneP.wait();
  ok(goneP.closed && (await dock(sl)).open, 'and docks on the second press');
  // a playing Gear window found while the panel is open (soundLAB reloaded with its panel): the panel gives way
  await fr.click('#gd-close'); await sl.waitForTimeout(300);
  gP = await icon(ctx, sl, env.GEAR_URL + '#float', 'gear float busy'); await booted(gP); await until(sl, () => App.gearDock.state().floating);
  await gP.evaluate(() => { App.bind.busy('test', true); }); await until(sl, () => App.bind.list('gear').some(p => p.busy));
  await sl.evaluate(() => sessionStorage.setItem('sl.gd.open', '1'));
  await sl.reload(); await booted(sl); await until(sl, () => App.bind.list('gear').length > 0 && !App.gearDock.state().open && /panel here closed/.test((document.getElementById('app-toast') || {}).textContent || ''));
  d = await dock(sl);
  ok(!d.open && !gP.isClosed() && /is playing in its own window, so the panel here closed/.test(d.toast), 'one Gear: with a playing Gear window the panel does not stay open beside it: ' + d.toast);
  await ctx.close();
  // ... unless the PANEL is the one playing: a Gear tab that cannot close opens beside it, and both stay
  ctx = await mk(1600, 900);
  sl = await goto(ctx, env.URL, 'soundLAB');
  await sl.click('#tabbar .tabbar-gear'); fr = await docked(sl);
  await fr.evaluate(() => { App.bind.busy('test', true); }); await until(sl, () => App.bind.list('gear').some(p => p.busy));
  const gT2 = await goto(ctx, env.GEAR_URL, 'gear tab beside a playing panel');
  await until(sl, () => /The panel here is playing, so it stays/.test((document.getElementById('app-toast') || {}).textContent || ''));
  await sl.waitForTimeout(400);
  d = await dock(sl);
  ok(d.open && !gT2.isClosed() && /The panel here is playing, so it stays/.test(d.toast) && await fr.evaluate(() => App.bind.busy()) === 'test', 'a playing panel is not closed by a Gear tab that opens beside it: ' + d.toast);
  await gT2.close(); await until(sl, () => App.bind.list('gear').filter(p => p.top).length === 0);
  await fr.evaluate(() => { App.bind.busy('test', false); }); await until(sl, () => !App.bind.list('gear').some(p => p.busy));
  // a Gear window that starts to play before the panel's "close, one Gear" reaches it: it stays, the idle panel gives way
  await ctx.addInitScript(() => {
    if (window.top !== window || !/gear\.html$/.test(location.pathname)) return;
    const post = BroadcastChannel.prototype.postMessage;
    BroadcastChannel.prototype.postMessage = function (m) {
      const r = post.apply(this, arguments);
      if (m && m.t === 'hello' && m.fresh && !window.__b) { window.__b = 1; try { window.App.bind.busy('test', true); } catch (e) { /* not yet */ } }
      return r;
    };
  });
  const gL = await icon(ctx, sl, env.GEAR_URL, 'gear playing at once'); await booted(gL);
  await panelClosed(sl); await sl.waitForTimeout(400);
  d = await dock(sl);
  ok(!d.open && !gL.isClosed() && await gL.evaluate(() => App.bind.busy()) === 'test' && /is playing in its own window, so the panel here closed/.test(d.toast), 'a window that started to play before it was asked to close stays, and the idle panel gives way: ' + d.toast);
  await ctx.close();

  // ------------------------------------------------------------------ nothing doubled
  console.log('# a key plays ONE sound');
  ctx = await mk(1600, 900, { store: [['audio.monitor', true], ['np.on', true], ['remote.map', { next: { midi: { t: 'cc', n: 80, ch: null } }, back: {}, stop: {} }]] });
  sl = await goto(ctx, env.URL, 'soundLAB');
  await sl.waitForFunction(() => App.midi && App.midi.ready);
  await sl.evaluate(() => { window.__notes = []; App.on('midi:note', d => { if (d.on) window.__notes.push(d.port + ':' + d.midi + ':' + (d.mute ? 'mute' : 'sound')); }); });
  const k0 = await sl.evaluate(async () => { __fromLumi([0x90, 60, 100]); __fromLumi([0x80, 60, 0]); await __wait(60); return window.__notes.splice(0); });
  ok(J(k0) === '["LUMI Keys BLOCK:60:sound"]', 'soundLAB alone: a LUMI key sounds in soundLAB');
  await sl.click('#tabbar .tabbar-gear'); fr = await docked(sl);
  await fr.waitForFunction(() => App.midi && App.midi.ready && App.midi.hasOutput && window.SLMidiHub);
  await sl.waitForFunction(() => App.midi.mutedFrom('LUMI Keys BLOCK'), null, { timeout: 5000 }).catch(() => {});
  const k1 = await fr.evaluate(() => ({ fwd: SLMidiHub.api.forwarding(), active: App.active, out: App.store.get('midihub.outId') || 'auto' }));
  const k2 = await sl.evaluate(async () => { __fromLumi([0x90, 62, 100]); __fromLumi([0x80, 62, 0]); __fromKeys([0x90, 64, 100]); __fromKeys([0x80, 64, 0]); await __wait(60); return { notes: window.__notes.splice(0), lumi: App.midi.mutedFrom('LUMI Keys BLOCK'), keys: App.midi.mutedFrom('KeyStep 37'), all: App.midi.muted }; });
  ok(k1.fwd === 'lumi' && k2.lumi && !k2.keys && !k2.all, 'the panel on a Synth page sends the LUMI to the MODX, so soundLAB keeps quiet for the LUMI only: ' + J([k1, k2.lumi, k2.keys]));
  ok(J(k2.notes) === '["LUMI Keys BLOCK:62:mute","KeyStep 37:64:sound"]', 'soundLAB still sees the LUMI key (lights, grading) but does not sound it; another keyboard sounds: ' + J(k2.notes));
  // 2.8.10: the LUMI's octave buttons: soundLAB (the painter) knows the new window at once, Gear's band follows
  const lw0 = await fr.evaluate(() => { window.__rng = []; App.on('midi:range', r => window.__rng.push([r.prev, r.lo])); return App.midi.range().lo; });
  await sl.evaluate(lo => App.midi.learnRange(lo + 24), lw0);
  await fr.waitForFunction(lo => App.midi.range().lo === lo + 12, lw0, { timeout: 3000 }).catch(() => {});
  const lw1 = await fr.evaluate(() => ({ lo: App.midi.range().lo, ev: window.__rng }));
  ok(lw1.lo === lw0 + 12 && J(lw1.ev) === J([[lw0, lw0 + 12]]), 'the LUMI moved an octave in soundLAB: Gear follows, once: ' + J([lw0, lw1]));
  await sl.evaluate(lo => App.midi.learnRange(lo), lw0);
  await fr.waitForFunction(lo => App.midi.range().lo === lo, lw0, { timeout: 3000 }).catch(() => {});
  const k3 = await fr.evaluate(async () => { window.__sent.modx.length = 0; __fromLumi([0x90, 62, 100]); await __wait(60); __fromLumi([0x80, 62, 0]); await __wait(60); return window.__sent.modx.filter(b => (b[0] & 0xF0) === 0x90 && b[2] > 0).length; });
  ok(k3 >= 1, 'and Gear plays it on the MODX (' + k3 + ' note-on, one per keyboard Part)');
  await fr.evaluate(() => { App.store.set('midihub.hear', true); }); await until(sl, () => !App.midi.mutedFrom('LUMI Keys BLOCK'));
  const k4 = await sl.evaluate(() => App.midi.mutedFrom('LUMI Keys BLOCK'));
  await fr.evaluate(() => { App.store.set('midihub.hear', false); App.store.set('midihub.thru', true); }); await until(sl, () => App.midi.muted);
  const k5 = await sl.evaluate(() => [App.midi.muted, App.midi.mutedFrom('KeyStep 37')]);
  await fr.evaluate(() => { App.store.set('midihub.thru', false); App.switchTo('helix'); }); await until(sl, () => !App.midi.muted && !App.midi.mutedFrom('LUMI Keys BLOCK'));
  const k6 = await sl.evaluate(() => [App.midi.muted, App.midi.mutedFrom('LUMI Keys BLOCK')]);
  ok(!k4 && k5[0] && k5[1] && !k6[0] && !k6[1], 'the Hub’s "App voice" = both sound; Thru = soundLAB quiet for every keyboard; on Helix nothing is sent on, so soundLAB sounds: ' + J([k4, k5, k6]));
  await fr.evaluate(() => { App.switchTo('deck'); }); await until(sl, () => App.midi.mutedFrom('LUMI Keys BLOCK'));

  console.log('# the pedal acts in one document');
  await sl.evaluate(() => { window.__rem = 0; App.on('remote', () => window.__rem++); });
  await fr.evaluate(() => { window.__rem = 0; App.on('remote', () => window.__rem++); });
  const pedal = async () => { await sl.evaluate(() => { __fromKeys([0xB0, 80, 127]); __fromKeys([0xB0, 80, 0]); }); await fr.evaluate(() => { __fromKeys([0xB0, 80, 127]); __fromKeys([0xB0, 80, 0]); }); await sl.waitForTimeout(450);
    return [await sl.evaluate(() => { const n = window.__rem; window.__rem = 0; return n; }), await fr.evaluate(() => { const n = window.__rem; window.__rem = 0; return n; })]; };
  await sl.mouse.click(300, 500); await until(fr, () => !App.bind.mine());
  const pd1 = await pedal();
  await fr.click('#panel-deck', { position: { x: 40, y: 40 } }).catch(() => {});
  await until(sl, () => !App.bind.mine());
  const pd2 = await pedal(), mine2 = [await sl.evaluate(() => App.bind.mine()), await fr.evaluate(() => App.bind.mine())];
  await sl.mouse.click(300, 500); await until(fr, () => !App.bind.mine());
  const pd3 = await pedal();
  ok(J(pd1) === '[1,0]' && J(pd2) === '[0,1]' && J(pd3) === '[1,0]' && J(mine2) === '[false,true]', 'one press of the pedal acts where the hand was last: soundLAB, the panel, soundLAB again: ' + J([pd1, pd2, pd3]));

  console.log('# Hear input and Follow Spotify run in soundLAB only');
  const o1 = [await sl.evaluate(() => [App.audioIn.monitor, App.nowPlaying.on]), await fr.evaluate(() => [App.audioIn.monitor, App.nowPlaying.on, App.store.get('audio.monitor'), App.store.get('np.on')])];
  ok(o1[0][0] && o1[0][1] && !o1[1][0] && !o1[1][1] && o1[1][2] === true && o1[1][3] === true, 'both are on in the store; soundLAB runs them, the panel yields: ' + J(o1));
  const [pp] = await Promise.all([ctx.waitForEvent('page'), fr.click('#gd-pop')]);
  watch(pp, 'popped 4'); await booted(pp); await panelClosed(sl); await until(pp, () => App.bind.list('practice').length > 0); await pp.waitForTimeout(300);
  const o2 = await pp.evaluate(() => [App.audioIn.monitor, App.nowPlaying.on, App.bind.owner()]);
  ok(!o2[0] && o2[1] && !o2[2], 'a Gear window beside soundLAB: Hear input still plays in soundLAB only (Follow Spotify there is its own, as before): ' + J(o2));
  const kq = await sl.evaluate(() => App.midi.mutedFrom('LUMI Keys BLOCK'));
  await pp.waitForFunction(() => App.midi && App.midi.ready && App.midi.hasOutput);
  await sl.waitForFunction(() => App.midi.mutedFrom('LUMI Keys BLOCK'), null, { timeout: 5000 }).catch(() => {});
  ok(await sl.evaluate(() => App.midi.mutedFrom('LUMI Keys BLOCK')), 'and the one-sound rule holds between two windows too');
  await sl.close(); await until(pp, () => App.bind.list('practice').length === 0 && App.audioIn.monitor); await pp.waitForTimeout(200);
  const o3 = await pp.evaluate(() => [App.audioIn.monitor, App.bind.owner(), App.bind._t().peers.length, !!document.getElementById('gd-dockin') && !document.getElementById('gd-dockin').hidden]);
  ok(o3[0] && o3[1] && o3[2] === 0 && !o3[3], 'soundLAB closed: Gear goes on alone, takes Hear input back and drops its Dock button: ' + J(o3));
  await ctx.close();

  // ------------------------------------------------------------------ sizes
  console.log('# the panel’s slim header is ONE row, at every panel width and for any number of Gear tabs');
  // 1280 px wide: the page keeps its 900 px, so the panel is as narrow as a panel gets (380 px)
  ctx = await mk(1280, 800);
  sl = await goto(ctx, env.URL, 'soundLAB 1280');
  await sl.click('#tabbar .tabbar-gear'); fr = await docked(sl);
  const head = async () => Object.assign(await headIn(), { dock: await sl.evaluate(() => Math.round(__q('#gd-dock').getBoundingClientRect().width)) });
  const headIn = () => fr.evaluate(() => { const R = e => e.getBoundingClientRect(), mid = e => { const r = R(e); return (r.top + r.bottom) / 2; }, shown = e => getComputedStyle(e).display !== 'none';
    const strip = document.getElementById('tabbar'), tabs = [...strip.querySelectorAll('.tabbar-btn')], close = document.getElementById('gd-close');
    const row = [document.querySelector('.tag-gear')].concat(tabs, [...document.querySelectorAll('.tb-tools > *')].filter(shown));
    return { n: tabs.length, h: Math.round(R(document.querySelector('.topbar')).height), off: Math.round(Math.max.apply(null, row.map(e => Math.abs(mid(e) - mid(close))))),
      scroll: strip.scrollWidth - strip.clientWidth, spare: Math.round(R(strip).right - parseFloat(getComputedStyle(strip).paddingRight) - R(tabs[tabs.length - 1]).right), edge: Math.round(document.documentElement.clientWidth - R(close).right),
      names: tabs.map(b => shown(b.querySelector('span')) ? b.querySelector('span').textContent : '-').join('|'), said: tabs.every(b => { const t = b.querySelector('span').textContent; return b.title === t && b.getAttribute('aria-label') === t; }) }; });
  const size = async (w) => { await sl.setViewportSize({ width: w, height: 800 }); await sl.waitForTimeout(300); return head(); };
  const oneRow = (x, h0) => x.off <= 1 && x.h === h0 && x.scroll <= 0 && x.spare >= 0 && x.edge >= 0;
  const named = x => x.names.split('|').filter(n => n !== '-');   // the tabs that show their name
  const h380 = await head(), h480 = await size(1100), h640 = await size(1600), H = h640.h, N = h640.n;
  ok(h380.dock === 380 && h480.dock === 480 && h640.dock === 640 && N >= 2 && h640.said, 'the panel at 380 px (the narrowest), 480 (the drawer) and 640; each Gear tab carries its name as title and label: ' + J([h380.dock, h480.dock, h640.dock, N]));
  ok(oneRow(h640, H) && oneRow(h480, H) && oneRow(h380, H), 'the badge, the tabs and the buttons stand on one row at all three, nothing scrolls or is cut: ' + J([h380, h480, h640].map(x => [x.h, x.off, x.scroll, x.spare, x.edge])));
  ok(named(h640).length === N && named(h480).length === (N === 2 ? N : 1) && J(named(h380)) === '["Synth"]', 'the narrowest panel names only the open tab (the others are their icons), a wide one names them all: ' + J([h380.names, h480.names, h640.names]));
  // three Gear tabs (the Beat Pad tab is on its way): until Gear has a third of its own, a stand-in drawn as populateNav draws a tab
  const third = (on) => fr.evaluate((on) => { const bar = document.getElementById('tabbar');
    if (bar.children.length < 3) { const b = bar.lastElementChild.cloneNode(true); b.dataset.group = 'g-third'; b.title = 'Beat Pad'; b.setAttribute('aria-label', 'Beat Pad'); b.querySelector('span').textContent = 'Beat Pad'; bar.appendChild(b); }
    const last = bar.lastElementChild;
    [...bar.children].forEach(x => { const a = on ? x === last : x.dataset.group === 'gsynth'; x.classList.toggle('active', a); if (a) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current'); });
    return last.querySelector('span').textContent; }, on);
  await third(false);
  const t640 = await head(), t480 = await size(1100), t380 = await size(1280);
  ok(t640.n >= 3 && oneRow(t640, H) && oneRow(t480, H) && oneRow(t380, H), 'three tabs: still one row at all three widths, nothing scrolls or is cut: ' + J([t380, t480, t640].map(x => [x.dock, x.h, x.off, x.scroll, x.spare, x.edge])));
  ok(named(t640).length === t640.n && J(named(t480)) === '["Synth"]' && J(named(t380)) === '["Synth"]', 'with three, the drawer and the narrowest panel name only the open tab: ' + J([t380.names, t480.names, t640.names]));
  const lastName = await third(true); await sl.waitForTimeout(150);
  const u380 = await head(), u480 = await size(1100);
  ok(oneRow(u380, H) && oneRow(u480, H) && J(named(u380)) === J([lastName]) && u380.spare >= 6, 'the last tab open (the longest name): one row too, with room to spare at 380 px: ' + J([u380, u480].map(x => [x.dock, x.h, x.off, x.scroll, x.spare, x.edge, x.names])));
  await ctx.close();

  console.log('# a narrower window: a drawer over the page');
  ctx = await mk(1100, 800);
  sl = await goto(ctx, env.URL, 'soundLAB 1100');
  const m0 = await sl.evaluate(() => Math.round(__q('main').getBoundingClientRect().width));
  await sl.click('#tabbar .tabbar-gear'); fr = await docked(sl);
  d = await dock(sl);
  const m1 = await sl.evaluate(() => ({ main: Math.round(__q('main').getBoundingClientRect().width), dock: Math.round(__q('#gd-dock').getBoundingClientRect().width), grip: __q('.gd-grip').hidden, sb: __q('.gd-sb').hidden, cover: App.gearDock.covering(), pop: App.gearDock.canPop() }));
  ok(d.mode === 'over' && /gd-over/.test(d.cls) && m1.main === m0 && m1.dock === 480 && m1.grip && m1.sb && !m1.cover && m1.pop, 'under 1280 px the panel is a 480 px drawer over the page (the page keeps its layout): ' + J(m1));
  await sl.setViewportSize({ width: 1500, height: 800 }); await sl.waitForTimeout(250);
  ok((await dock(sl)).mode === 'split', 'the window made wider: the panel moves beside the page');
  await ctx.close();

  console.log('# a phone: the panel covers the page');
  ctx = await mk(390, 844, null, { hasTouch: true, isMobile: true });
  sl = await goto(ctx, env.URL, 'soundLAB phone');
  await sl.click('#tabbar-m .tabbar-gear'); fr = await docked(sl);
  d = await dock(sl);
  const ph = await sl.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(), dk = r('#gd-dock'); return { dock: [Math.round(dk.left), Math.round(dk.top), Math.round(dk.right), Math.round(dk.bottom)], bar: Math.round(r('.topbar').bottom), tabs: Math.round(r('#tabbar-m').top), cover: App.gearDock.covering(), pop: App.gearDock.canPop(), sub: getComputedStyle(__q('#subnav')).display }; });
  ok(d.mode === 'full' && ph.cover && ph.dock[0] === 0 && ph.dock[2] === 390 && ph.dock[1] === ph.bar && ph.dock[3] === ph.tabs, 'between soundLAB’s top bar and its bottom tab bar, edge to edge: ' + J(ph));
  const phf = await fr.evaluate(() => { const vis = s => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== 'none'; }; return { pop: vis('#gd-pop'), close: vis('#gd-close'), top: vis('#tabbar'), bottom: vis('#tabbar-m'), ub: (() => { const u = document.querySelector('.sdk-ub'); return u ? Math.round(innerHeight - u.getBoundingClientRect().bottom) : null; })() }; });
  ok(!ph.pop && !phf.pop && phf.close && phf.top && !phf.bottom && ph.sub === 'none', 'no pop out on a phone; Gear’s tabs stay at the top (the bottom bar is soundLAB’s): ' + J(phf));
  ok(phf.ub != null && phf.ub < 40, 'Gear’s Undo bar sits at the panel’s bottom (not lifted over a tab bar that is not there): ' + phf.ub + ' px');
  await sl.click('#tabbar-m .tabbar-btn[data-group="gkeys"]'); await sl.waitForTimeout(300);
  d = await dock(sl);
  ok(!d.open && await sl.evaluate(() => App.active) === 'piano', 'a soundLAB tab closes the panel and opens that tab');
  await sl.click('#tabbar-m .tabbar-gear'); fr = await docked(sl);
  await sl.evaluate(() => history.back()); await sl.waitForTimeout(400);
  ok(!(await dock(sl)).open && await sl.evaluate(() => App.active) === 'piano', 'Back closes the panel and stays on the page');
  gw = await icon(ctx, sl, env.GEAR_URL, 'gear on a phone'); await booted(gw); await sl.waitForTimeout(1000);
  d = await dock(sl);
  ok(!gw.isClosed() && !d.open && d.handle.out, 'Gear opened beside soundLAB on a phone is never pulled in by itself (the panel would cover the page)');
  // (on a touch screen Gear keeps its Back guard, so its window is a tab with history: it cannot close itself)
  await sl.click('#tabbar-m .tabbar-gear'); await sl.waitForTimeout(400);
  d = await dock(sl);
  ok(!d.open && !gw.isClosed() && /open in its own window/.test(d.toast), 'and the Gear button says it is open in its own window (one Gear): ' + d.toast);
  await gw.close(); await sl.waitForTimeout(500);
  await sl.click('#tabbar-m .tabbar-gear'); fr = await docked(sl);
  ok((await dock(sl)).open, 'that window closed by hand: the Gear button opens the panel');
  await ctx.close();

  // ------------------------------------------------------------------ no bind
  console.log('# without the bind (the claude.ai viewer, old browsers): as before 2.8');
  ctx = await mk(1400, 800, { noBind: true });
  sl = await goto(ctx, env.URL, 'soundLAB nobind');
  const nb = await sl.evaluate(async () => { const o = { off: App.bind.off, can: App.gearDock.can(), handle: !!document.querySelector('.tabbar-gear') }; App.switchTo('deck'); await __wait(100); o.active = App.active; o.toast = document.getElementById('app-toast').textContent; return o; });
  ok(nb.off && !nb.can && !nb.handle && nb.active === 'quiz' && /their own app: soundLAB Gear/.test(nb.toast), 'no Gear button, no panel; a Gear page says Gear is its own app: ' + J(nb));
  await ctx.close();

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await browser.close();
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL (crash)', e); process.exit(1); });
