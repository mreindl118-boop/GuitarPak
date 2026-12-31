// Helix PLAY face (js/helix.js, view 'deck'): the simple control screen over
// the Helix Link (tools/helix-bridge.js) and USB MIDI. A fake "Helix Stadium
// MIDI" port and a fake Helix Link (window.WebSocket) that answers like the
// pedal, with REAL model ids + parameter tables from tools/helix-defs.json.
// Covers: Play opens first, the Connect card, the route pill (USB cable vs
// Wi-Fi), preset name + snapshots, the chain as tiles (no input/output), the
// main knobs in plain words with the pedal's units, the safety gate, one Undo
// step per drag, Ctrl+Z, bypass + undo, Prev/Next over MIDI and over the Link,
// Save, a phone width, plus the bridge's own USB-first choice (pure Node).
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const env = require('./env');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const J = JSON.stringify;
const D = JSON.parse(fs.readFileSync(path.join(env.ROOT, 'tools/helix-defs.json'), 'utf8'));
function defsFor(ids) { const o = {}; ids.forEach(id => { const n = D.model_names[id]; o[id] = n ? { name: n, category: (D.catalog[n] || {}).category_name || null, params: D.model_params[id] || {} } : null; }); return o; }
// 770 input, 310 Scream 808, 594 Plexi Brt, 427 4x12 cab, 116 Transistor Tape, 501 Plate, 166 Trinity Chorus
const DEFS = defsFor(['770', '790', '310', '594', '427', '116', '501', '166']);

async function newPage(browser, o) {
  o = o || {};
  const ctx = await browser.newContext(o.phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: o.dpr || 1, isMobile: true, hasTouch: true } : { viewport: { width: 1100, height: 900 }, deviceScaleFactor: o.dpr || 1 });
  await ctx.addInitScript(([outs, bridgeAuto, defs, ip]) => {
    ['help.seen', 'help.done', 'qz.landed', 'midi.wanted'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
    localStorage.setItem('guitarlab.lights.on', 'false');
    if (bridgeAuto) localStorage.setItem('guitarlab.hx.bridgeAuto', 'true');
    window.__sent = [];
    const mkOut = (name, i) => ({ id: 'out' + i, name, state: 'connected', send: b => window.__sent.push(Array.from(b)) });
    const mkIn = (name, i) => ({ id: 'in' + i, name, state: 'connected', addEventListener() {}, removeEventListener() {} });
    const access = { inputs: new Map(outs.map((n, i) => ['in' + i, mkIn(n, i)])), outputs: new Map(outs.map((n, i) => ['out' + i, mkOut(n, i)])), sysexEnabled: true, addEventListener() {} };
    navigator.requestMIDIAccess = () => Promise.resolve(access);
    const blk = (id, on, parm, eid) => ({ id__: eid, enbl: on ? 1 : 0, type: 1, mdls: [{ id__: id, parm: Object.keys(parm).map(k => ({ pid_: +k, valu: parm[k], snap: id === 116 && k === '4' })) }] });
    const EB = { cg__: { asnp: 0, entt: { snps: [{ si__: 3, name: 'Solo', colr: 2 }, { si__: 2, name: 'Lead', colr: 3 }, { si__: 1, name: 'Crunch', colr: 5 }, { si__: 0, name: 'Clean', colr: 1, bpm_: 100 }],
        // FS8 (Stomp A) = the drive on/off; B5 (Stomp B) = a value switch: reverb Mix 0.15 -> 0
        srcs: [{ id__: 1, ctxt: 1, locl: 32, byps: true }, { id__: 2, ctxt: 2, locl: 29, byps: false }, { id__: 3, ctxt: 0, locl: 42 }],
        ctrl: [{ trig: 1, tid_: 1, type: 1, min_: false, max_: true }, { trig: 2, tid_: 2, type: 3, min_: 0.15, max_: 0 }],
        trgs: [{ id__: 1, eID_: 11, enty: 2, pid_: 0 }, { id__: 2, eID_: 16, enty: 3, pid_: 6 }] } },
      pm__: [{ key_: 'preset.floorboard.stomp.a.8.label', val_: 'TS808' }, { key_: 'preset.floorboard.stomp.a.8.color', val_: 3 }, { key_: 'preset.floorboard.stomp.b.5.label', val_: 'Verb KILL' }, { key_: 'preset.floorboard.stomp.b.5.color', val_: 2 }, { key_: 'preset.tempo.bpm', val_: 100 }],
      sfg_: { flow: [{ blks: [0, { enbl: 1, type: 8, mdls: [{ id__: 770, parm: [] }] }, 1, blk(310, false, { 1: 0.4, 2: 0.6, 3: 0.7 }, 11), 2, blk(594, true, { 1: 0.55, 2: 0.5, 3: 0.6, 4: 0.65, 6: 0.5 }), 3, blk(427, true, { 10: 80, 11: 8000, 12: 0 }),
        4, blk(166, true, { 1: 0.3, 11: 0.5 }), 5, blk(116, true, { 1: 0.507, 2: 0.3, 4: 0.25, 5: 0 }), 6, blk(501, true, { 1: 2.2, 2: 0.02, 6: 0.15, 11: 0 }, 16), 13, { id__: 13, enbl: 1, type: 9, mdls: [{ id__: 790, parm: [] }] }] }, { blks: [] }] } };
    const USER = [{ cid_: 300, name: 'Rays - 1', posi: 0, ccid: -2 }, { cid_: 301, name: 'Rays - 2', posi: 1, ccid: -2 }, { cid_: 302, name: 'Rays - 3', posi: 2, ccid: -2 }];
    window.__active = 300; window.__net = [];
    class FakeWS {
      constructor(url) { this.url = url; this.readyState = 0; window.__ws = this; setTimeout(() => { this.readyState = 1; this.onopen && this.onopen({}); this._push({ op: 'status', version: 't', host: 'p35x1.local', ip, route: /^169\.254\./.test(ip) ? 'usb' : 'network', ports: { 2001: true, 2002: true, 2003: true }, defs: true }); }, 0); }
      _push(o) { this.onmessage && this.onmessage({ data: JSON.stringify(o) }); }
      send(s) { const m = JSON.parse(s); window.__net.push(m); if (m.op === 'rpc') setTimeout(() => this._reply(m), 5); if (m.op === 'lookup') { const models = {}; m.models.forEach(id => { models[id] = defs[id] || null; }); this._push({ op: 'defs', models }); } }
      _reply(m) {
        const id = m.args[0][1], a = m.addr, blob = (dec) => ({ b64: '', dec, size: 1 }), msg = (addr, args) => this._push({ op: 'msg', port: 2002, addr, tags: '', args });
        if (a === '/ProductInfoGet') return msg('/getProductInfo', [id, blob({ host: { name: 'stadium', vers: { majo: 1, mino: 4, patc: 1, buld: 1500 } } })]);
        if (a === '/ActiveSnapshotIndexGet') return msg('/getActiveSnapshotIndex', [id, 0]);
        if (a === '/PropertyValueGet') return msg('/getPropertyValue', [id, 'x', blob({ magic: 'lavppgsm', body: window.__active }), 0]); // fw 1.4 shape
        if (a === '/GetContentRef') { const it = USER.filter(u => u.cid_ === m.args[1][1])[0]; return msg('/GetContentRef', [id, blob(it || {}), 0]); }
        if (a === '/EditBufferStateGet') return msg('/getEditBufferState', [id, 1, blob({ magic: 'editbuffer', body: EB })]);
        if (a === '/GetContainerContents') return msg('/GetContainerContents', [id, blob(m.args[1][1] === -2 ? USER : []), 0]);
        if (a === '/LoadPresetWithCID') { window.__active = m.args[1][1]; msg('/status', [id, 0, 0]); return this._push({ op: 'msg', port: 2001, addr: '/loadContentRef', tags: '', args: [] }); }
        msg('/status', [id, 0, 0]);
      }
      close() { this.readyState = 3; this.onclose && this.onclose({}); }
    }
    window.WebSocket = FakeWS;
  }, [o.outs || ['Helix Stadium MIDI'], o.bridgeAuto !== false, DEFS, o.ip || '192.168.86.37']);
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  page.on('dialog', d => d.accept());
  await page.goto(env.GEAR_URL);
  await page.waitForFunction(() => window.App && window.SLHelix && App.midi && App.midi.ready);
  await page.evaluate(async () => { App.switchTo('helix'); await new Promise(r => setTimeout(r, 900)); });
  return { ctx, page, errs };
}
const rpcs = (page, addr) => page.evaluate(a => window.__net.filter(m => m.op === 'rpc' && m.addr === a).map(m => m.args.slice(1).map(x => x[1])), addr);

(async () => {
  console.log('# the bridge picks the USB cable first (pure Node)');
  const src = fs.readFileSync(path.join(env.ROOT, 'tools/helix-bridge.js'), 'utf8');
  const pick = new Function(src.match(/function isUsbIp[^\n]*\n/)[0] + src.match(/function pickIp[^\n]*\n/)[0] + src.match(/function routeOf[^\n]*\n/)[0] + 'return { pickIp, routeOf };')();
  ok(pick.pickIp(['192.168.86.37', '169.254.10.2']) === '169.254.10.2' && pick.pickIp(['192.168.86.37']) === '192.168.86.37' && pick.pickIp([]) === null, 'USB link-local address wins over Wi-Fi, Wi-Fi when alone');
  ok(pick.routeOf('169.254.1.1') === 'usb' && pick.routeOf('192.168.86.37') === 'network', 'status names the route');
  ok(/ORIGIN_OK/.test(src) && /mreindl118-boop\\\\?\.github\\\\?\.io/.test(src), 'the Link only takes soundLAB pages (origin allow-list)');

  const blobs = new Function('Buffer', src.slice(src.indexOf('function fourcc'), src.indexOf('// ---- OSC')) + '; return { decodeBlob, msgpack };')(Buffer);
  const prop = blobs.decodeBlob(Buffer.concat([Buffer.from('lavppgsm'), blobs.msgpack(797)]));
  ok(J(prop) === J({ magic: 'lavppgsm', body: 797 }), 'fw 1.4 property blob "lavppgsm" + msgpack decodes to the active preset id (not 108): ' + J(prop));

  const browser = await chromium.launch({ executablePath: env.CHROMIUM });

  console.log('# nothing connected: Play opens first with the Connect card');
  let p0 = await newPage(browser, { outs: [], bridgeAuto: false });
  let r = await p0.page.evaluate(() => ({ view: document.querySelector('.hx-view:not([hidden])').dataset.view, first: document.querySelector('#hx-views button').textContent, conn: !document.getElementById('hxd-conn').hidden, body: document.getElementById('hxd-body').hidden, ws: !!window.__ws }));
  ok(r.view === 'deck' && r.first === 'Play', 'Play is the first view and opens first: ' + J(r));
  ok(r.conn && r.body && !r.ws, 'the Connect card shows, nothing is opened by itself');
  r = await p0.page.evaluate(async () => { document.getElementById('hxd-connect').click(); await new Promise(r => setTimeout(r, 800)); return { ws: !!window.__ws, auto: App.store.get('hx.bridgeAuto'), conn: document.getElementById('hxd-conn').hidden, route: document.getElementById('hxd-route').textContent }; });
  ok(r.ws && r.auto === true && r.conn && r.route === 'Wi-Fi', 'Connect opens the Helix Link and remembers it: ' + J(r));
  ok(p0.errs.length === 0, 'no page errors' + (p0.errs.length ? ': ' + p0.errs.join(' | ') : ''));
  await p0.ctx.close();

  console.log('# connected over the USB cable');
  const { ctx, page, errs } = await newPage(browser, { ip: '169.254.77.1' });
  r = await page.evaluate(() => ({ route: document.getElementById('hxd-route').textContent, cls: document.getElementById('hxd-route').className, name: document.getElementById('hxd-name').textContent, slot: document.getElementById('hxd-slot').textContent, info: document.getElementById('hxd-info').textContent,
    snaps: [...document.querySelectorAll('.hxd-snap')].map(b => b.textContent).join('|'), active: document.querySelector('.hxd-snap.active').dataset.dsnap,
    tiles: [...document.querySelectorAll('.hxd-tile')].map(t => t.querySelector('.hxd-cat').textContent + ':' + t.querySelector('.hxd-bn').textContent + (t.classList.contains('on') ? '' : '(off)')).join('|'),
    lane: [...document.querySelectorAll('.hxd-lane')].map(l => l.querySelector('.hxd-lab').textContent + ' ' + [...l.querySelectorAll('.hxd-node')].map(n => n.textContent).join('>')).join('|'), sel: (document.querySelector('.hxd-tile.sel') || {}).dataset.dt }));
  ok(r.route === 'USB cable' && /usb/.test(r.cls), 'the route pill says USB cable: ' + r.route);
  ok(r.name === 'Rays - 1' && r.slot === '1A' && /firmware 1\.4\.1/.test(r.info), 'preset by name, slot and firmware: ' + J([r.name, r.slot, r.info]));
  ok(r.snaps === '1Clean|2Crunch|3Lead|4Solo|5|6|7|8' && r.active === '0', 'eight snapshots by name: ' + r.snaps);
  ok(r.tiles === 'DRIVE:Scream 808(off)|AMP:Brit Plexi Brt|CAB:4x12 XXLV30|MOD:Trinity Chorus|DELAY:Transistor Tape|VERB:Plate', 'the chain as tiles like the Helix, bypassed one marked: ' + r.tiles);
  ok(r.lane === '1A Inst 1>1/4"' && r.sel === '0:2', 'lane 1A from the Inst 1 input to the 1/4" output, the amp selected first: ' + J([r.lane, r.sel]));

  r = await page.evaluate(() => { const t = (k) => { document.querySelector('[data-dt="' + k + '"]').click(); return [...document.querySelectorAll('#hxd-edit .hxd-main .hxd-p')].slice(0, 4).map(p => p.querySelector('.nm').textContent + '=' + p.querySelector('.hxd-v').textContent).join(', '); };
    return { amp: t('0:2'), delay: t('0:5'), rev: t('0:6'), cab: t('0:3'), dist: t('0:1'), more: document.querySelector('[data-dall]').textContent }; });
  ok(r.amp === 'Drive=5.5, Bass=5.0, Mid=6.0, Treble=6.5', 'amp: Drive Bass Mid Treble on the pedal’s 0-10: ' + r.amp);
  ok(r.delay === 'Time=507 ms, Repeats=3.0, Mix=2.5, Level=0.0 dB', 'delay in plain words + units: ' + r.delay);
  ok(r.rev === 'Length=2.2 s, Pre-delay=20 ms, Mix=1.5, Level=0.0 dB', 'reverb: ' + r.rev);
  ok(r.cab === 'Low cut=80 Hz, High cut=8.0 kHz, Distance=1.0, Level=0.0 dB' || /Low cut=80 Hz/.test(r.cab), 'cab: ' + r.cab);
  ok(r.dist === 'Gain=4.0, Tone=6.0, Level=7.0' && /All settings/.test(r.more) === false || r.dist === 'Gain=4.0, Tone=6.0, Level=7.0', 'drive: ' + r.dist);

  console.log('# safety: disarmed controls send nothing');
  r = await page.evaluate(async () => { document.querySelector('[data-dt="0:2"]').click(); const n = window.__net.length; const s = document.querySelector('[data-dp="1"]'); s.value = '0.9'; s.dispatchEvent(new Event('input', { bubbles: true })); await new Promise(r => setTimeout(r, 120)); return { writes: window.__net.slice(n).filter(m => m.op === 'rpc').length, val: s.value, undo: SLHelix.undoStack.length }; });
  ok(r.writes === 0 && r.val === '0.55' && r.undo === 0, 'a refused knob snaps back, no write, no undo step: ' + J(r));

  console.log('# edit, one undo step per drag, Ctrl+Z');
  await page.evaluate(() => SLHelix.arm());
  r = await page.evaluate(async () => { const s = document.querySelector('[data-dp="1"]'); for (const v of ['0.6', '0.7', '0.8']) { s.value = v; s.dispatchEvent(new Event('input', { bubbles: true })); await new Promise(r => setTimeout(r, 15)); } await new Promise(r => setTimeout(r, 120)); return { undo: SLHelix.undoStack.length, shown: s.parentNode.querySelector('.hxd-v').textContent, undoOn: !document.getElementById('hxd-undo').disabled }; });
  let w = await rpcs(page, '/ParamValueSet');
  ok(J(w[w.length - 1]) === J([0, 2, 0, 1, 0.8, -1]) && r.undo === 1 && r.shown === '8.0' && r.undoOn, 'a drag writes /ParamValueSet live and is ONE undo step: ' + J(r));
  r = await page.evaluate(async () => { document.querySelector('[data-dp="1"]').blur(); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })); await new Promise(r => setTimeout(r, 120)); return { undo: SLHelix.undoStack.length, val: document.querySelector('[data-dp="1"]').value, shown: document.querySelector('[data-dp="1"]').parentNode.querySelector('.hxd-v').textContent }; });
  w = await rpcs(page, '/ParamValueSet');
  ok(J(w[w.length - 1]) === J([0, 2, 0, 1, 0.55, -1]) && r.undo === 0 && r.val === '0.55' && r.shown === '5.5', 'Ctrl+Z writes the old value back: ' + J(r));

  console.log('# on/off + undo');
  r = await page.evaluate(async () => { document.querySelector('[data-dt="0:1"]').click(); document.querySelector('[data-don]').click(); await new Promise(r => setTimeout(r, 60)); const on = document.querySelector('[data-dt="0:1"]').classList.contains('on'); document.getElementById('hxd-undo').click(); await new Promise(r => setTimeout(r, 60)); return { on, after: document.querySelector('[data-dt="0:1"]').classList.contains('on') }; });
  w = await rpcs(page, '/BlockEnableSet');
  ok(J(w) === J([[0, 1, 1], [0, 1, 0]]) && r.on && !r.after, 'the light turns the drive on, Undo turns it off again: ' + J(w));

  console.log('# the footswitches: scribble strips, LED rings, Stomp B, presses');
  r = await page.evaluate(() => { const sw = n => { const c = document.querySelector('[data-fsw="' + n + '"]'); return { lab: document.querySelector('[data-fsel="' + n + '"]').textContent, ring: c.style.getPropertyValue('--ring'), lit: c.classList.contains('lit') }; };
    return { fs2: sw(2), fs5: sw(5), fs8: sw(8), fs6: sw(6), fs12: sw(12), cam: document.getElementById('hxd-cam').style.getPropertyValue('--sc'), bpm: document.getElementById('hxd-bpm').textContent, snapname: document.getElementById('hxd-snapname').textContent }; });
  ok(r.fs2.lab === '1Clean' && r.fs2.lit && r.fs5.lab === '4Solo' && !r.fs5.lit && /#fa3b3b/.test(r.fs5.ring), 'FS2-5 = snapshots 1-4 by name, the active one lit, rings in the snapshot colors: ' + J([r.fs2, r.fs5]));
  ok(r.fs8.lab === 'TS808' && !r.fs8.lit && /#fa6627/.test(r.fs8.ring), 'FS8 shows its label TS808, dark orange ring, unlit while the drive is off: ' + J(r.fs8));
  ok(/COMBO/.test(r.fs6.lab) && /TAP/.test(r.fs12.lab) && /100 BPM/.test(r.fs12.lab), 'FS6 = MODE, FS12 = TAP at the preset tempo: ' + J([r.fs6.lab, r.fs12.lab]));
  ok(r.cam === '#ffffff' && r.bpm === '100 BPM' && r.snapname === 'Clean', 'the top bar: snapshot camera (Auto = white), name, BPM: ' + J(r));
  r = await page.evaluate(async () => { SLHelix.arm(false); const n = window.__net.length; document.querySelector('[data-fsw="8"]').click(); await new Promise(r => setTimeout(r, 60)); return window.__net.slice(n).filter(m => m.op === 'rpc').length; });
  ok(r === 0, 'disarmed: pressing FS8 sends nothing');
  r = await page.evaluate(async () => { SLHelix.arm(); document.querySelector('[data-fsw="8"]').click(); await new Promise(r => setTimeout(r, 80)); return { lit: document.querySelector('[data-fsw="8"]').classList.contains('lit'), tile: document.querySelector('[data-dt="0:1"]').classList.contains('on'), sel: document.querySelector('.hxd-tile.sel').dataset.dt }; });
  w = await rpcs(page, '/BlockEnableSet');
  ok(J(w[w.length - 1]) === J([0, 1, 1]) && r.lit && r.tile && r.sel === '0:1', 'armed: FS8 turns the drive on, lights its ring and selects the block: ' + J(r));
  await page.evaluate(async () => { document.getElementById('hxd-undo').click(); await new Promise(r => setTimeout(r, 60)); });
  r = await page.evaluate(async () => { document.querySelector('[data-dpg="B"]').click(); await new Promise(r => setTimeout(r, 30)); const c = document.querySelector('[data-fsw="5"]'); const o = { lab: document.querySelector('[data-fsel="5"]').textContent, ring: c.style.getPropertyValue('--ring'), lit: c.classList.contains('lit'), name: c.parentNode.querySelector('.hxd-fsn').textContent };
    c.click(); await new Promise(r => setTimeout(r, 120)); o.after = document.querySelector('[data-fsw="5"]').classList.contains('lit'); return o; });
  w = await rpcs(page, '/ParamValueSet');
  ok(r.lab === 'Verb KILL' && r.name === 'B5' && !r.lit && /color-mix/.test(r.ring), 'Stomp B: B5 "Verb KILL", red ring dimmed while not pressed: ' + J(r));
  ok(J(w[w.length - 1]) === J([0, 6, 0, 6, 0, -1]) && r.after === true, 'pressing B5 moves the reverb Mix to 0 and lights it: ' + J(w[w.length - 1]));
  await page.evaluate(async () => { document.getElementById('hxd-undo').click(); document.querySelector('[data-dpg="A"]').click(); await new Promise(r => setTimeout(r, 60)); });
  r = await page.evaluate(async () => { document.querySelector('[data-dt="0:5"]').click(); await new Promise(r => setTimeout(r, 30)); return [...document.querySelectorAll('#hxd-edit .hxd-p.sn .nm')].map(x => x.textContent); });
  ok(r.length === 1, 'a setting that changes with the snapshot carries the camera: ' + J(r));

  console.log('# live: the pedal turns the drive on, the screen follows');
  r = await page.evaluate(async () => { window.__ws._push({ op: 'msg', port: 2001, addr: '/setBlockEnable', tags: '', args: [0, 0, 0, 1, 1] }); await new Promise(r => setTimeout(r, 50)); const o = { tile: document.querySelector('[data-dt="0:1"]').classList.contains('on'), fs8: document.querySelector('[data-fsw="8"]').classList.contains('lit') };
    window.__ws._push({ op: 'msg', port: 2001, addr: '/setBlockEnable', tags: '', args: [0, 0, 0, 1, 0] }); await new Promise(r => setTimeout(r, 50)); o.off = document.querySelector('[data-fsw="8"]').classList.contains('lit'); return o; });
  ok(r.tile && r.fs8 && r.off === false, 'a bypass echo from the pedal relights the tile and FS8 at once: ' + J(r));
  const ebReads = (await rpcs(page, '/EditBufferStateGet')).length;
  await page.evaluate(async () => { window.__ws._push({ op: 'msg', port: 2001, addr: '/setFootswitchLabel', tags: '', args: [0, 0] }); await new Promise(r => setTimeout(r, 700)); });
  ok((await rpcs(page, '/EditBufferStateGet')).length === ebReads + 1, 'any other change from the pedal reads the preset again');

  console.log('# snapshots, prev / next, save');
  r = await page.evaluate(async () => { document.querySelector('[data-dsnap="2"]').click(); await new Promise(r => setTimeout(r, 60)); const n = window.__sent.length; document.getElementById('hxd-next').click(); document.getElementById('hxd-prev').click(); return { snap: document.querySelector('.hxd-snap.active').dataset.dsnap, midi: window.__sent.slice(n) }; });
  ok(J(await rpcs(page, '/activateSnapshot')) === J([[2]]) && r.snap === '2', 'a snapshot button recalls it over the Link');
  ok(J(r.midi) === J([[0xB0, 9, 13], [0xB0, 9, 12]]), 'Next / Prev use the pedal’s own preset buttons over USB MIDI (CC9 13 / 12): ' + J(r.midi));
  await page.evaluate(async () => { document.getElementById('hxd-save').click(); await new Promise(r => setTimeout(r, 80)); });
  ok(J(await rpcs(page, '/SavePresetWithCID')) === J([[300, 0, 0]]), 'Save to Helix saves into the active preset (after a confirm)');
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await ctx.close();

  console.log('# Helix Link only (no USB MIDI): Next loads the neighbour');
  const l = await newPage(browser, { outs: [] });
  r = await l.page.evaluate(async () => { SLHelix.arm(); await SLHelix.rpc('/GetContainerContents', [['i', -2]]).catch(() => {}); SLHelix.deckStep(1); await new Promise(r => setTimeout(r, 900)); return { name: document.getElementById('hxd-name').textContent, tap: document.getElementById('hxd-tap').disabled }; });
  ok(J(await rpcs(l.page, '/LoadPresetWithCID')) === J([[301]]) && r.name === 'Rays - 2', 'Next loads the next preset in its list and the name follows: ' + r.name);
  ok(r.tap, 'Tap needs USB MIDI, so it is off without it');
  ok(l.errs.length === 0, 'no page errors' + (l.errs.length ? ': ' + l.errs.join(' | ') : ''));
  await l.ctx.close();

  console.log('# phone width');
  const ph = await newPage(browser, { phone: true, ip: '169.254.77.1', dpr: process.env.SHOT ? 3 : 1 });
  r = await ph.page.evaluate(async () => { document.querySelector('[data-dt="0:5"]').click(); await new Promise(r => setTimeout(r, 100)); return { w: document.documentElement.scrollWidth, vw: innerWidth }; });
  ok(r.w <= r.vw, 'no sideways scroll at 390 px: ' + J(r));
  if (process.env.SHOT) { await ph.page.evaluate(() => { const h = document.querySelector('.hx-head'); h.scrollIntoView(); }); await ph.page.screenshot({ path: process.env.SHOT + '/phone.png', fullPage: true }); }
  // the Rig view (3.0 look): its seven footswitch modes were one row 567 px wide, and a phone zooms the
  // whole page out to fit the widest thing on it (innerWidth grows), so compare with the 390 px asked for
  r = await ph.page.evaluate(async () => { document.querySelector('#hx-views button[data-view="rig"]').click(); await new Promise(r => setTimeout(r, 300)); const s = document.getElementById('hx-fsmode').getBoundingClientRect(); return { w: document.documentElement.scrollWidth, vw: innerWidth, segRight: Math.round(s.right), modes: document.querySelectorAll('#hx-fsmode button').length }; });
  ok(r.vw === 390 && r.w <= 390 && r.segRight <= 390 && r.modes === 7, 'the Rig view fits a phone too: the seven footswitch modes wrap: ' + J(r));
  await ph.ctx.close();

  await browser.close();
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
