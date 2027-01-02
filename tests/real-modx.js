/* THE MODX WAVE PAGE ON THE REAL MODX (3.1). Not a suite: tests/run.sh never runs it. For the owner's studio PC, with his
 * yes, while no other program loads a sound into the MODX.
 *
 *   node real-modx.js [--out <folder>] [--pause <path of midi-pause.txt>] [--chrome <chrome.exe>] [--only link,both,midi,keys]
 *
 * It opens the published beta in a Chrome of its own (an empty profile that is deleted at the end; his own Chrome, its
 * tabs and what it has stored are never touched) and uses the page the way a hand does, with a real mouse through
 * Chrome's own pipe. About two minutes:
 *   link   through the MODX Wave program: what the page shows; a pull, Compare, Undo; three faders (3.2)
 *   both   MIDI connected as well: soundLAB keeps its promise and sends the MODX nothing itself
 *   midi   without the program: the MODX is found, its sound is read, it says the same as the program; the same pulls
 *          Then the wheels beside the keys (3.4): Bend, Mod and Expression are turned while no key is down, and go back to rest;
 *          and how far a LUMI's slide goes (3.5): the Parts are told 5 half steps, the MODX is asked, and each gets its own back
 *   keys   another page is open (3.3): soundLAB asks only what the LUMI needs to know, and the sound that is on goes on a
 *          slot of Live sets (in the empty profile of this Chrome: nothing is stored on the MODX or in his soundLAB)
 * SILENT: it never plays a note. It moves a few settings by a little (Cutoff, then the faders Resonance, the master EQ's Mid
 * and Portamento, which is a switch and a time in one pull), puts each back and checks that every value is as it was. It
 * loads no sound, picks no Scene and stores nothing. Its key lights and its tempo clock are off.
 * It needs nothing installed: only Node and Chrome. Needs a file of its own only (no require of the repo), so it can be
 * copied to the PC alone.
 *
 * node tests/real-modx.js --fake   the same against the stand-ins (tests/fake-modx.js, tests/fake-modxwave.js), any machine
 */
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), { spawn } = require('child_process');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1] && !/^--/.test(process.argv[i + 1]) ? process.argv[i + 1] : true; };
const FAKE = !!arg('fake', false), ORIGIN = 'https://mreindl118-boop.github.io', URL = ORIGIN + '/GuitarPak/next/index.html';
const ONLY = String(arg('only', 'link,both,midi,keys')).split(','), PAUSE = arg('pause', ''), REPO = path.join(__dirname, '..');
const OUT = path.resolve(String(arg('out', path.join(os.tmpdir(), 'soundlab-real'))));
const CHROME = arg('chrome', '') || (FAKE ? process.env.CHROMIUM || '/opt/pw-browsers/chromium' : ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'].find(f => fs.existsSync(f)));
const T0 = Date.now(), wait = ms => new Promise(r => setTimeout(r, ms)), J = JSON.stringify;
let fails = 0, checks = 0; const lines = [];
function say(s) { const l = ((Date.now() - T0) / 1000).toFixed(1).padStart(6) + '  ' + s; lines.push(l); console.log(l); }
function ok(c, msg) { checks++; if (!c) fails++; say((c ? 'PASS ' : 'FAIL ') + msg); return !!c; }

// ---- Chrome's own remote control, over a pipe (messages end with a zero byte)
function browser(profile) {
  const child = spawn(CHROME, ['--remote-debugging-pipe', '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', '--disable-sync',
    '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'].concat(
    FAKE ? ['--headless=new', '--no-sandbox', '--user-agent=Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36'] : [], ['--app=data:text/html,<title>soundLAB</title>']),
  { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  let id = 0, rest = Buffer.alloc(0); const open = new Map(), on = [];
  child.stdio[4].on('data', d => {
    rest = Buffer.concat([rest, d]); let i;
    while ((i = rest.indexOf(0)) >= 0) {
      const m = JSON.parse(rest.subarray(0, i).toString()); rest = rest.subarray(i + 1);
      if (m.id && open.has(m.id)) { const o = open.get(m.id); open.delete(m.id); if (m.error) o.no(new Error(o.what + ': ' + m.error.message)); else o.yes(m.result); } else on.forEach(f => f(m));
    }
  });
  child.stdio[3].on('error', () => {}); child.stdio[4].on('error', () => {});
  const gone = new Promise(r => child.on('exit', r));
  child.on('error', e => { say('Chrome did not start: ' + e.message); process.exit(2); });
  return { on: f => on.push(f), gone, kill: () => child.kill(),
    send: (method, params, session) => new Promise((yes, no) => { const m = { id: ++id, method, params: params || {} }; if (session) m.sessionId = session; open.set(m.id, { yes, no, what: method }); child.stdio[3].write(J(m) + '\0'); }) };
}

// what runs in the page, before soundLAB does: a quiet profile, and an ear for everything it sends
function seed(o) {
  const put = (k, v) => { if (localStorage.getItem('guitarlab.' + k) === null) localStorage.setItem('guitarlab.' + k, JSON.stringify(v)); };
  if (location.protocol === 'https:') { ['help.seen', 'help.done', 'qz.landed'].forEach(k => put(k, true)); put('app.tab', 'modxwave'); put('lights.on', false); put('lights.displayEnabled', false); put('rig.clock', { synth: false, helix: false }); put('mw.link', true); }
  if (o.noLink) window.__modxLinkUrl = null;
  if (o.tab && location.protocol === 'https:') localStorage.setItem('guitarlab.app.tab', JSON.stringify(o.tab));
  window.__sent = []; window.__states = []; window.__news = [];
  document.addEventListener('DOMContentLoaded', () => {
    const look = () => {
      if (!window.App || !App.modx || !App.on) { setTimeout(look, 5); return; }
      App.on('midi:out', d => window.__sent.push([Math.round(performance.now()), d.port || '', Array.from(d.bytes || [])]));
      App.on('modx', n => { const s = App.modx.via + '/' + App.modx.state(), l = window.__states; if (!l.length || l[l.length - 1][1] !== s) l.push([Math.round(performance.now()), s]); if (n.vals) window.__news.push(performance.now()); });
    };
    look();
  });
}
function dump() {
  const m = App.modx, v = {};
  m.controls().forEach(c => (c.whole ? [0] : m.parts().map(q => q.p)).forEach(p => { const x = m.get(c.id, p); if (x !== null && x !== undefined) v[c.id + ':' + p] = x; }));
  return { via: m.via, state: m.state(), fresh: m.fresh(), app: m.app, sound: m.sound, scene: m.scene, undo: m.undo, unsaved: m.unsaved, compare: m.comparing(), port: m.port, parts: m.parts(), v,
    seen: { way: document.getElementById('mw-way').textContent.trim(), sound: document.getElementById('mw-sound').textContent.trim(), status: document.getElementById('mw-status').textContent.trim(), cover: document.getElementById('mw-cover').hidden ? '' : document.getElementById('mw-cover').innerText.trim() } };
}
function differ(a, b) { return Array.from(new Set(Object.keys(a).concat(Object.keys(b)))).filter(k => a[k] !== b[k]).map(k => k + ' ' + a[k] + ' -> ' + b[k]); }

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'soundlab-real-')), errs = [];
  let app = null, b = null, S = null, script = null;
  if (FAKE) {
    app = require('./fake-modxwave').make({ late: 300 }); await app.start(4597);
    const W = require('../js/modx-wire'), M = require('./fake-modx').create({ name: 'CFX + FM EP' });
    W.LIST.forEach(c => (c.whole ? [0] : [1, 2, 3]).forEach(p => app.turn(c.id, p, M.val(W.keyOf(c, p - 1)) - c.bias))); app.base();
  }
  const paused = () => !!PAUSE && fs.existsSync(String(PAUSE));
  async function run(fn, a) {
    const r = await b.send('Runtime.evaluate', { expression: '(' + fn + ')(' + (a === undefined ? '' : J(a)) + ')', awaitPromise: true, returnByValue: true, userGesture: true }, S);
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text);
    return r.result.value;
  }
  // until fn is true in the page; how long it took in ms, or 0 = it never was
  async function till(fn, ms, a) { const t = Date.now(); do { if (await run(fn, a).catch(() => false)) return Date.now() - t || 1; await wait(25); } while (Date.now() - t < ms); return 0; }
  async function load(noLink, tab) {
    if (script) await b.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: script }, S);
    const more = FAKE ? fs.readFileSync(path.join(__dirname, 'fake-modx.js'), 'utf8') + ';if(location.protocol==="https:")FakeModx.plug(FakeModx.create({name:"CFX + FM EP"}),{lag:1});' : '';
    script = (await b.send('Page.addScriptToEvaluateOnNewDocument', { source: more + '(' + seed + ')(' + J({ noLink, tab }) + ')' }, S)).identifier;
    await b.send('Page.navigate', { url: URL }, S);
    if (!await till(t => !!(window.App && App.modx && App.active === t && document.getElementById('mw-sound')), 30000, tab || 'modxwave')) throw new Error('the page did not open: ' + await run(() => location.href + ' | ' + document.title + ' | ' + (window.App ? App.active : 'no App')));
  }
  async function shot(name) { try { const r = await b.send('Page.captureScreenshot', { format: 'jpeg', quality: 70 }, S); fs.writeFileSync(path.join(OUT, name + '.jpg'), Buffer.from(r.data, 'base64')); } catch (e) { say('no picture: ' + e.message); } }
  const mouse = (type, x, y, more) => b.send('Input.dispatchMouseEvent', Object.assign({ type, x, y, button: type === 'mouseMoved' && !(more && more.buttons) ? 'none' : 'left', clickCount: type === 'mouseMoved' ? 0 : 1, pointerType: 'mouse' }, more), S);
  const mid = s => run(s => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, s);
  async function click(s) { const p = await mid(s); await mouse('mouseMoved', p.x, p.y); await mouse('mousePressed', p.x, p.y, { buttons: 1 }); await mouse('mouseReleased', p.x, p.y); }
  // a pull at a handle: the dot of Cutoff, or a fader. o.ids = the only settings that may move
  async function pull(first, o) {
    o = o || { at: '.mw-grip[data-id="cutoff"]', ids: ['cutoff'] }; const from = await run(l => l.map(id => App.modx.value(id, 0)).join(), o.ids), way = o.off || parseFloat(from) <= (o.top || 30) ? -1 : 1, a = await mid(o.at);
    await mouse('mouseMoved', a.x, a.y); await mouse('mousePressed', a.x, a.y, { buttons: 1 });
    await run(() => { window.__news.length = 0; window.__t = performance.now(); }); const t = Date.now();
    for (let i = 1; i <= 10; i++) { await mouse('mouseMoved', a.x, a.y + way * 2 * i, { buttons: 1 }); await wait(16); }
    const moved = await till(q => q[0].map(id => App.modx.value(id, 0)).join() !== q[1], 3000, [o.ids, from]), news = await run(() => window.__news.length ? Math.round(window.__news[0] - window.__t) : -1);
    await wait(250); await mouse('mouseReleased', a.x, a.y + way * 20); await wait(400);
    if (await run(() => App.modx.via === 'midi')) { const c = await till(() => { const q = App.modx.wire.engine.queue(); return !q.writes && !q.check; }, 5000); ok(c > 0, 'the MODX was asked and has confirmed it (' + (c ? c + 400 + ' ms after the hand let go' : 'not within 5 s') + ')'); }
    const at = await run(dump), d = differ(first.v, at.v), only = d.every(k => o.ids.includes(k.split(':')[0]));
    ok(moved > 0 && d.length > 0 && only, 'a pull at ' + (o.name || 'Cutoff') + ' moves it: ' + d.join(', ') + (only ? '' : ' (other settings moved too)') + '; the first new value after ' + news + ' ms, the pull took ' + (Date.now() - t - 650) + ' ms');
    ok(at.undo, 'and Undo lights up');
    return { from, at };
  }
  async function back(first, what) {
    const ms = await till(v => { const m = App.modx; return !m.undo && Object.keys(v).every(k => { const i = k.lastIndexOf(':'); return m.get(k.slice(0, i), +k.slice(i + 1)) === v[k]; }); }, 5000, first.v), d = ms ? [] : differ(first.v, (await run(dump)).v);
    ok(ms > 0, what + (ms ? ' (' + ms + ' ms)' : ': NOT BACK: ' + (d.join(', ') || 'Undo still lit')));
    if (!ms) { await run(() => { App.modx.undoAll(); }); await wait(1500); const e = differ(first.v, (await run(dump)).v); say('     after Undo all: ' + (e.length ? 'STILL DIFFERENT: ' + e.join(', ') : 'everything as it was')); }
  }
  // pull, Compare there and back, Undo
  async function hands(first) {
    if (paused()) { say('SKIP midi-pause.txt is there: another program loads a sound, so nothing is moved'); return; }
    const p = await pull(first);
    await click('#mw-compare'); const c1 = await till(v => App.modx.comparing() && App.modx.get('cutoff', v[0]) === v[1], 4000, one(first)); ok(c1 > 0, 'Compare shows the sound before (' + c1 + ' ms)'); await wait(300);
    await click('#mw-compare'); const c2 = await till(v => !App.modx.comparing() && App.modx.get('cutoff', v[0]) === v[1], 4000, one(p.at)); ok(c2 > 0, 'and after (' + c2 + ' ms)'); await wait(300);
    await click('#mw-undo'); await back(first, 'Undo puts every value back');
    // the faders: one of every Part, one of the whole sound, and Portamento (glide = its switch, glideTime = how slow)
    if (await run(() => !document.querySelector('.mw-fader'))) { say('     (this version has no faders)'); return; }
    for (const o of [{ name: 'the fader Resonance', ids: ['resonance'] }, { name: 'the fader Mid of the master EQ', ids: ['mainMid'], top: 6 }, { name: 'the fader Portamento', ids: ['glideTime', 'glide'], top: 100 }]) {
      o.at = '.mw-fader[data-id="' + o.ids[0] + '"] em'; await run(s => document.querySelector(s).scrollIntoView({ block: 'center' }), o.at); await wait(400);
      const told = await run(() => document.querySelector('.mw-slide b').textContent); o.off = !!o.ids[1] && told === 'Off'; await pull(first, o); if (o.ids[1]) { say('     Portamento said "' + told + '", now "' + await run(() => document.querySelector('.mw-slide b').textContent) + '"'); await shot(await run(() => App.modx.via) + '-faders'); }
      await run(() => scrollTo(0, 0)); await wait(300); await click('#mw-undo'); await back(first, 'Undo puts it back');
    }
  }
  // the wheels at the left of the keys (3.4). They are played, not set: no key is down, so it stays silent
  async function wheels() {
    if (await run(() => !document.getElementById('mw-wheels'))) { say('     (this version has no wheels)'); return; }
    await run(() => { document.getElementById('mw-keys').scrollIntoView({ block: 'center' }); window.__sent.length = 0; }); await wait(400); const told = [];
    for (const [id, dy] of [['bend', -40], ['mod', -50], ['expr', 50]]) {
      const a = await mid('[data-wheel="' + id + '"] canvas'); await mouse('mouseMoved', a.x, a.y); await mouse('mousePressed', a.x, a.y, { buttons: 1 });
      for (let i = 1; i <= 10; i++) { await mouse('mouseMoved', a.x, a.y + dy * i / 10, { buttons: 1 }); await wait(16); }
      await wait(120); told.push(await run(id => document.querySelector('[data-wheel="' + id + '"]').innerText.replace(/\s+/g, ' ').trim(), id)); if (id === 'expr') await shot('3-wheels'); await mouse('mouseReleased', a.x, a.y + dy); await wait(300);
    }
    await run(() => { SLMidiHub.api.wheelsHome(); }); await wait(200);
    const r = await run(() => { const l = window.__sent.filter(q => q[2].length === 3 && q[2][0] >= 0xA0 && q[2][0] < 0xF0), chs = App.modx.keyParts().map(p => p - 1), last = (c, st, n) => { const m = l.filter(q => q[2][0] === (st | c) && (n === undefined || q[2][1] === n)).pop(); return m ? m[2].slice(n === undefined ? 1 : 2).join(' ') : 'none'; };
      return { n: l.length, ports: Array.from(new Set(l.map(q => q[1]))), other: l.filter(q => !chs.includes(q[2][0] & 15)).length, rest: chs.map(c => [c + 1, last(c, 0xE0), last(c, 0xB0, 1), last(c, 0xB0, 11)]), lumi: App.rig.status().lumi, bend: App.midi.bendOn, tag: (document.querySelector('.mw-pbend') || { textContent: '' }).textContent }; });
    ok(r.n > 20 && r.ports.length === 1 && !r.other && r.rest.every(q => q[1] === '0 64' && q[2] === '0' && q[3] === '127') && !/^(Bend|Mod|Expression)$/.test(told.join()), 'the wheels said ' + J(told) + ': ' + r.n + ' messages through ' + r.ports + ', and every Part the keys play is at rest again (Part, bend, Mod, Expression): ' + J(r.rest)); say('     LUMI: ' + J(r.lumi).slice(0, 200) + ', its bend: ' + r.bend + ' "' + r.tag + '"');
  }
  // how far a slide on a LUMI key bends (3.5): the Parts are told the picked amount before the first bend (here the Bend wheel's,
  // and no key is down: silent). The MODX itself is asked whether it took it, and whether each Part has its own number again
  async function amount() {
    if (await run(() => !App.lumiTouch)) { say('     (this version has no amount to pick)'); return; }
    if (await run(() => !App.lumiTouch.here())) { say('SKIP the amount of a bend: there is no LUMI here'); return; }
    const far = () => run(async () => {
      const E = App.modx.wire.engine, W = SLModxWire, r = []; if (!window.__heard) { window.__heard = []; App.on('midi:raw', d => { const b = d.bytes; if (b && b.length === 11 && b[0] === 0xF0 && (b[2] & 0xF0) === 0x10) window.__heard.push(b); }); }
      for (const p of App.modx.keyParts()) for (const o of [32, 33]) {
        const k = W.partKey(p - 1, o), t = performance.now(); let v = null; window.__heard.length = 0; App.midi.sendTo(E.port.id, W.askBytes(k), 'ask');
        while (v === null && performance.now() - t < 800) { await new Promise(f => setTimeout(f, 10)); const b = window.__heard.find(b => (b[6] << 16 | b[7] << 8 | b[8]) === k); if (b) v = b[9] - 64; }
        r.push(v);
      }
      return r;
    });
    const own = await far(); await run(async () => { window.__sent.length = 0; App.midi.setBendOn(true); App.lumiTouch.set('slide', { n: 5 }); SLMidiHub.api.wheel('bend', 0.3); await new Promise(f => setTimeout(f, 200)); SLMidiHub.api.wheel('bend', null, true); await new Promise(f => setTimeout(f, 200)); });
    const told = await far(), want = own.map((v, i) => own[i - i % 2] || own[i - i % 2 + 1] ? (i % 2 ? -5 : 5) : v); await run(async () => { App.lumiTouch.set('slide', { n: null }); await new Promise(f => setTimeout(f, 400)); });
    const last = await far(), n = await run(() => window.__sent.filter(q => (q[2][0] & 0xE0) === 0x80).length);
    ok(!own.includes(null) && J(told) === J(want) && !n, 'a bend of 5 half steps: the Parts the keys play had ' + J(own) + ', the MODX says now ' + J(told));
    if (!ok(J(last) === J(own), 'the sound\'s own bend again: ' + J(last))) await run(l => { App.modx.keyParts().forEach((p, i) => App.modx.bendBack(p, { up: l[2 * i], down: l[2 * i + 1] })); }, own);
  }
  const one = d => { const k = Object.keys(d.v).find(k => /^cutoff:/.test(k)); return [+k.split(':')[1], d.v[k]]; };
  const tellSound = d => { say('     sound "' + d.sound + '", Scene ' + d.scene + ', ' + d.parts.length + ' Parts: ' + d.parts.map(q => q.p + ' ' + q.name + (q.mute ? ' (muted)' : '')).join(' | ')); say('     the page says: ' + J(d.seen)); };

  try {
    say('Node ' + process.version + ', ' + CHROME + (FAKE ? ', STAND-INS' : ''));
    if (paused()) { say('STOP midi-pause.txt is there: another program loads a sound into the MODX. Nothing was done.'); process.exitCode = 3; return; }
    b = browser(profile);
    const v = await Promise.race([b.send('Browser.getVersion'), wait(20000)]); if (!v) throw new Error('Chrome started but does not answer over its pipe'); say('     ' + v.product);
    setTimeout(() => { say('STOP five minutes are over'); process.exitCode = 4; b.kill(); }, 300000).unref();
    let page = null; for (let i = 0; i < 100 && !page; i++) { page = (await b.send('Target.getTargets')).targetInfos.find(t => t.type === 'page'); if (!page) await wait(100); }
    S = (await b.send('Target.attachToTarget', { targetId: page.targetId, flatten: true })).sessionId;
    b.on(m => {
      if (FAKE && /fetching the script/.test(J(m.params || ''))) return;
      if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception ? String(m.params.exceptionDetails.exception.description).slice(0, 300) : m.params.exceptionDetails.text);
      if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error' && !/favicon/.test(m.params.entry.url || '')) errs.push(m.params.entry.text.slice(0, 200) + ' ' + (m.params.entry.url || ''));
      if (m.method === 'Fetch.requestPaused') serve(m.params);
    });
    await b.send('Page.enable', {}, S); await b.send('Runtime.enable', {}, S); await b.send('Log.enable', {}, S);
    // the answers a person would tap once: MIDI, and the program on this computer
    for (const q of [{ name: 'midi', sysex: true }, { name: 'midi', sysex: false }, { name: 'local-network-access' }, { name: 'local-network' }, { name: 'loopback-network' }]) await b.send('Browser.setPermission', { permission: q, setting: 'granted', origin: ORIGIN }).catch(e => say('     (this Chrome has no permission "' + q.name + '": ' + e.message + ')'));
    try { const w = await b.send('Browser.getWindowForTarget', { targetId: page.targetId }); await b.send('Browser.setWindowBounds', { windowId: w.windowId, bounds: { width: 1380, height: 900 } }); } catch (e) { say('     window size left as it is: ' + e.message); }
    if (FAKE) await b.send('Fetch.enable', { patterns: [{ urlPattern: ORIGIN + '/*' }] }, S);
    let through = null, keysOf = null;

    if (ONLY.includes('link') || ONLY.includes('both')) {
      say('---- 1 through the MODX Wave program');
      await load(false);
      say('     soundLAB ' + await run(() => (document.body.innerText.match(/v\d+\.\d+\.\d+/) || ['?'])[0]) + ', allowed: ' + J(await run(async () => { const r = {}; for (const q of [{ name: 'midi', sysex: true }, { name: 'local-network-access' }, { name: 'loopback-network' }]) r[q.name] = await navigator.permissions.query(q).then(x => x.state, () => 'unknown'); return r; })));
      const up = await till(() => App.modx.via === 'link', 9000);
      if (ok(up > 0, 'the page finds the program' + (up ? ' (' + up + ' ms)' : ': ' + J(await run(() => ({ via: App.modx.via, state: App.modx.state(), opened: App.modx.wire.link.opened, tried: App.modx.wire.link.tried, states: window.__states })))))) {
        const r = await till(() => App.modx.state() === 'ready' && App.modx.fresh(), 45000);
        through = await run(dump); ok(r > 0, 'and gets the sound from it (' + r + ' ms)' + (r ? '' : ': ' + through.state)); tellSound(through); say('     ' + Object.keys(through.v).length + ' values, ' + (await run(() => App.modx.controls().length)) + ' settings, program "' + through.app + '"');
        await wait(600); await shot('1-link');
        if (r && ONLY.includes('link')) { if (through.undo || through.compare) say('SKIP the program has changes of its own open (Undo is lit): nothing is moved'); else await hands(through); }
        if (r && ONLY.includes('both')) {
          say('---- 2 MIDI connected as well');
          await run(() => { window.__sent.length = 0; return Promise.race([Promise.resolve(App.midi.enable()).then(() => 1), new Promise(r => setTimeout(r, 8000))]); });
          const m = await till(() => App.midi.ready, 8000); ok(m > 0, 'MIDI connects (' + m + ' ms)'); await wait(5000);
          const st = await run(() => ({ via: App.modx.via, sent: window.__sent, rig: App.rig.status().synth }));
          ok(st.via === 'link' && !st.sent.length, 'still through the program, and soundLAB itself has sent nothing in 5 seconds' + (st.sent.length ? ': ' + J(st.sent.slice(0, 12)) : '')); say('     My gear knows: ' + J(st.rig).slice(0, 400));
        }
      }
    }

    if (ONLY.includes('midi')) {
      say('---- 3 without the program, straight over MIDI');
      await load(true);
      if (!await run(() => App.midi.ready)) await run(() => Promise.race([Promise.resolve(App.midi.enable()).then(() => 1), new Promise(r => setTimeout(r, 8000))]));
      const f = await till(() => App.modx.port, 15000); ok(f > 0, 'the MODX is found: ' + J(await run(() => ({ port: App.modx.port, found: App.rig.found(App.modx.port) }))) + ' (' + f + ' ms)');
      const r = await till(() => App.modx.state() === 'ready' && App.modx.fresh(), 60000); await wait(150); const own = await run(dump);
      if (ok(r > 0, 'its sound is read (' + r + ' ms)' + (r ? '' : ': ' + own.state + ', ' + J(await run(() => App.modx.progress))))) {
        keysOf = { name: own.sound, scene: own.scene, spans: await run(() => App.modx.spans()), bends: await run(() => [1, 2, 3, 4, 5, 6, 7, 8].map(p => App.modx.bendRange(p))) };
        tellSound(own); say('     the way there: ' + (await run(() => window.__states)).map(q => q[0] + ' ' + q[1]).join(', '));
        await wait(600); await shot('3-midi');
        // two switches of the MODX that soundLAB neither shows nor changes: off = those faders make no difference to this sound
        const sw = await run(async () => { const E = App.modx.wire.engine, r = []; for (const q of [['Portamento', 0x30403A], ['Master EQ', 0x304514]]) { App.midi.sendTo(E.port.id, SLModxWire.askBytes(q[1]), 'ask'); await new Promise(f => setTimeout(f, 500)); r.push(q[0] + ' ' + ({ '0': 'OFF', '1': 'on' }[E.raw(q[1])] || 'no answer')); } return r; }); say('     its own switches for the whole sound: ' + sw.join(', '));
        if (through && own.sound !== through.sound) say('SKIP the comparison with the program: the MODX went from "' + through.sound + '" to "' + own.sound + '" in between, so something else changed it (a Helix on the same MIDI box does when it is switched on)');
        else if (through) {
          const both = Object.keys(own.v).filter(k => k in through.v), d = both.filter(k => own.v[k] !== through.v[k]).map(k => k + ' program ' + through.v[k] + ', soundLAB ' + own.v[k]);
          ok(!d.length && own.sound === through.sound && own.scene === through.scene, 'soundLAB reads what the program read: ' + (both.length - d.length) + ' of ' + both.length + ' values the same' + (d.length ? '; different: ' + d.slice(0, 40).join(' | ') : ''));
          const miss = Object.keys(through.v).filter(k => !(k in own.v)), extra = Object.keys(own.v).filter(k => !(k in through.v)); if (miss.length || extra.length) say('     only in the program: ' + miss.slice(0, 20).join(' ') + (miss.length > 20 ? ' … ' + miss.length : '') + '; only in soundLAB: ' + extra.slice(0, 20).join(' ') + (extra.length > 20 ? ' … ' + extra.length : ''));
        }
        await run(() => { window.__sent.length = 0; }); await hands(own); const set = await run(() => window.__sent.splice(0)); await wheels(); await amount(); await run(l => { window.__sent = l.concat(window.__sent); }, set);
        const s = await run(() => window.__sent.filter(q => q[2][0] === 0xF0 && (q[2][2] & 0xF0) === 0x10)), notes = await run(() => window.__sent.filter(q => (q[2][0] & 0xE0) === 0x80).length);
        ok(!notes, 'no note was sent; ' + s.length + ' changes went out' + (s.length ? ', the last one ' + s[s.length - 1][2].map(x => x.toString(16).padStart(2, '0')).join(' ') : ''));
        // read once more, all of it: the MODX itself says that everything is as it was
        await run(() => { App.modx.again(); }); await wait(300); const g = await till(() => App.modx.state() === 'ready' && App.modx.fresh(), 60000), last = await run(dump), d = differ(own.v, last.v);
        ok(g > 0 && !d.length, 'read again from the MODX: every value as it was before' + (d.length ? ': ' + d.join(', ') : ' (' + Object.keys(last.v).length + ' values, ' + g + ' ms)'));
      }
    }

    if (ONLY.includes('keys')) {
      say('---- 4 another page is open: only what the keys need to know');
      await load(true, 'quiz');
      if (!await run(() => App.midi.ready)) await run(() => Promise.race([Promise.resolve(App.midi.enable()).then(() => 1), new Promise(r => setTimeout(r, 8000))]));
      const f = await till(() => { const o = SLMidiHub.api.outInfo(), r = o.name && App.rig.found(o.name); return !!r && r.kind === 'modx' && App.rig.settled(); }, 15000); ok(f > 0, 'the MODX is found from Practice (' + f + ' ms)'); await wait(1200);
      const before = await run(() => App.active + ', ' + (App.modx.wire.engine.keys() ? 'the keys are known already' : 'nothing read yet') + ', ' + window.__sent.length + ' messages so far');
      const k = await run(async () => { window.__sent.length = 0; const t = performance.now(), s = await App.modx.soundNow(), ms = Math.round(performance.now() - t); return { ms, s, n: window.__sent.length, odd: window.__sent.filter(q => !(q[2][0] === 0xF0 && ((q[2][1] === 0x43 && (q[2][2] & 0xF0) === 0x30) || q[2][1] === 0x7E))).length, spans: App.modx.spans(), bends: [1, 2, 3, 4, 5, 6, 7, 8].map(p => App.modx.bendRange(p)), whole: App.modx.known }; });
      say('     before: ' + before); say('     keys: ' + J(k.spans) + ', bend: ' + J(k.bends));
      ok(!!k.s && !k.odd && Array.isArray(k.spans), 'the sound that is on, asked from there: ' + J(k.s) + ' after ' + k.ms + ' ms and ' + k.n + ' questions, nothing else was sent');
      if (keysOf && k.s && k.s.name === keysOf.name) ok(k.s.scene === keysOf.scene && J(k.spans) === J(keysOf.spans) && J(k.bends) === J(keysOf.bends), 'which Parts the keys play, where they reach and how far they bend: the same as on the MODX Wave page' + (J([k.spans, k.bends]) === J([keysOf.spans, keysOf.bends]) ? '' : ': there ' + J([keysOf.spans, keysOf.bends])));
      // Live sets: a new set, an empty slot, "the sound that is on". It stays in this profile. An own sound soundLAB has
      // never loaded has no number yet: then the button says so and stays off
      await run(() => { window.prompt = () => 'Try'; App.switchTo('liveset'); }); await wait(500); await run(() => { window.__sent.length = 0; const n = document.getElementById('st-lvnew'); if (n && !document.querySelector('#panel-liveset [data-slot="0"]')) n.click(); }); await wait(300);
      await click('#panel-liveset [data-slot="0"]'); const c = await till(() => { const e = document.querySelector('#st-lvpick [data-pick="now"]'); return !!e && !e.disabled && e.offsetParent !== null; }, 5000); await wait(600); await shot('4-liveset-ask');
      const what = await run(() => { const e = document.querySelector('#st-lvpick [data-pick="now"]'); return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; }); if (c) await click('#st-lvpick [data-pick="now"]'); await wait(500);
      const slot = await run(() => document.querySelector('#panel-liveset [data-slot="0"]').textContent.replace(/\s+/g, ' ').trim()), sent = await run(() => window.__sent.filter(q => !(q[2][0] === 0xF0 && ((q[2][1] === 0x43 && (q[2][2] & 0xF0) === 0x30) || q[2][1] === 0x7E))).length);
      const good = !!k.s && what.indexOf(k.s.name) === 0 && (k.s.no ? c > 0 && slot.indexOf(k.s.name) >= 0 : !c && /Your own sound/.test(what));
      ok(good && !sent, 'Live sets: the button says "' + what + '", the slot now "' + slot + '", and the MODX was only asked'); await shot('4-liveset');
    }
    ok(!errs.length, 'no error in the page' + (errs.length ? ': ' + Array.from(new Set(errs)).slice(0, 8).join(' || ') : ''));
  } catch (e) { ok(false, 'stopped: ' + e.message); }
  finally {
    if (b) { try { await Promise.race([run(() => { if (window.App && App.modx && App.modx.undo) App.modx.undoAll(); }), wait(1500)]); } catch (e) { /* the page is gone */ } b.send('Browser.close').catch(() => {}); if (await Promise.race([b.gone.then(() => 0), wait(8000).then(() => 1)])) b.kill(); }
    if (app) await app.stop();
    for (let i = 0; i < 10; i++) { try { fs.rmSync(profile, { recursive: true, force: true }); break; } catch (e) { await wait(500); } }
    say(fails ? fails + ' of ' + checks + ' FAILED' : 'ALL GOOD (' + checks + ')'); fs.writeFileSync(path.join(OUT, 'report.txt'), lines.join('\n') + '\n');
    if (!process.exitCode) process.exitCode = fails ? 1 : 0; setTimeout(() => process.exit(), 200);
  }

  // --fake: the published address is answered from this folder
  function serve(q) {
    const f = decodeURIComponent(q.request.url.split('?')[0].slice((ORIGIN + '/GuitarPak/next/').length)), file = path.join(REPO, f || 'index.html'), good = file.startsWith(REPO) && fs.existsSync(file) && fs.statSync(file).isFile();
    const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.mp3': 'audio/mpeg' }[path.extname(file)] || 'application/octet-stream';
    b.send('Fetch.fulfillRequest', { requestId: q.requestId, responseCode: good ? 200 : 404, responseHeaders: [{ name: 'Content-Type', value: type }], body: good ? fs.readFileSync(file).toString('base64') : '' }, S).catch(() => {});
  }
})();
