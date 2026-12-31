// Full app + simulated EventTarget MIDI ports. No physical device I/O.
// Verify the independent display master and lock controls through the real
// shared MIDI renderer. (Until 2.5.3 this suite also drove the LUMI practice
// page and its synth sound route; both left the app.)
const { chromium } = require('playwright');
const env = require('./env');
let checks = 0;
function ok(value, message) {
  if (!value) throw new Error(message);
  checks++; console.log('  PASS', message);
}

async function openApp(browser) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 1000 }, serviceWorkers: 'block' });
  await context.addInitScript(() => {
    ['help.seen', 'help.done', 'qz.landed'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
    localStorage.setItem('guitarlab.lights.painter', 'false'); // the note-message path (a silent stand-in LUMI would wait 1.5 s since 2.8.2; the painter: tests/lumi-painter)
    if (localStorage.getItem('guitarlab.fb.root') == null) localStorage.setItem('guitarlab.fb.root', '0');
    if (localStorage.getItem('guitarlab.fb.scale') == null) localStorage.setItem('guitarlab.fb.scale', '"major"');
    window.__sent = []; window.__requests = 0;
    class Port extends EventTarget {
      constructor(id, name) { super(); this.id = id; this.name = name; this.state = 'connected'; this.onmidimessage = null; }
      send(bytes) { __sent.push({ portId: this.id, bytes: Array.from(bytes) }); }
      receive(bytes) {
        const e = new Event('midimessage'); Object.defineProperty(e, 'data', { value: new Uint8Array(bytes) });
        if (this.onmidimessage) this.onmidimessage(e);
        this.dispatchEvent(e);
      }
    }
    window.__access = { inputs: new Map(), outputs: new Map(), sysexEnabled: true };
    window.__addPorts = () => {
      __access.inputs.set('synth-in', new Port('synth-in', 'Yamaha MODX'));
      __access.outputs.set('lumi-out', new Port('lumi-out', 'LUMI Keys BLOCK'));
      __access.outputs.set('synth-out', new Port('synth-out', 'Yamaha MODX'));
    };
    // Recreate the same simulated inventories for the persistence reload.
    if (localStorage.getItem('test.master.ports') === 'true') __addPorts();
    navigator.requestMIDIAccess = () => { __requests++; return Promise.resolve(__access); };
    window.__receive = bytes => __access.inputs.get('synth-in').receive(bytes);
    window.__litAll = () => {
      const keys = {};
      __sent.filter(m => m.portId === 'lumi-out').forEach(m => {
        const b = m.bytes, type = b[0] & 0xf0;
        if (type === 0x90 && b[2]) keys[b[1]] = b[2];
        if (type === 0x80 || (type === 0x90 && !b[2])) delete keys[b[1]];
      });
      return keys;
    };
    window.__lit = () => { const a = window.__litAll(), m = window.App && App.midi; if (!m || !m.range) return a; const r = m.range(), inWin = k => +k >= r.lo && +k <= r.hi; if (Array.isArray(a)) return a.filter(inWin); const o = {}; for (const k in a) if (inWin(k)) o[k] = a[k]; return o; }; // the LUMI's playing window: a LUMI lit by note messages gets every octave (2.4.2)
  });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(env.URL);
  await page.waitForFunction(() => window.App && App.midi && App.midi.setDisplayEnabled);
  return { page, context, errors };
}

(async () => {
  const browser = await chromium.launch({ executablePath: env.CHROMIUM, args: ['--autoplay-policy=no-user-gesture-required'] });
  try {
    const { page, context, errors } = await openApp(browser);
    console.log('# display ON without a configured device is honest and permission-free');
    const noPort = await page.evaluate(() => {
      App.midi.setDisplayEnabled(true);
      App.ctx(true);
      const note = document.getElementById('cx-tnote');
      const shown = note && !note.hidden ? note.textContent : '';
      App.ctx(false);
      return { enabled: App.midi.displayEnabled, state: App.midi.displayState, requests: __requests, sent: __sent.length, shown };
    });
    ok(noPort.enabled && !noPort.state.configured && !noPort.state.connected && noPort.requests === 0 && noPort.sent === 0,
      'ON records display intent without inventing a device or requesting MIDI permission');
    ok(typeof noPort.state.reason === 'string' && noPort.state.reason.length > 0,
      'unconfigured display exposes a useful connection reason');
    // 2.5.3: the reason sent people to the LUMI practice page (Keys > LUMI), which left the app
    // 3.0: the one place for the gear is My gear (the cable button in the top bar)
    ok(/My gear/.test(noPort.state.reason) && /Connect/.test(noPort.state.reason) && !/Keys\s*(→|›|>)\s*LUMI|LUMI practice/.test(noPort.state.reason),
      'the reason names the place that exists (My gear and its Connect button), not the LUMI page that left: "' + noPort.state.reason + '"');
    ok(noPort.shown.indexOf(noPort.state.reason) !== -1, 'the key menu shows that reason under the LUMI Display switch: "' + noPort.shown + '"');

    await page.evaluate(async () => {
      __addPorts(); localStorage.setItem('test.master.ports', 'true');
      await App.midi.enable();
      App.midi.setDisplayEnabled(true);   // LUMI Display ON with the LUMI connected: that pins it as the display
      App.switchTo('fretboard'); App.ctx(true); App.help.set(0);
    });
    const chosen = await page.evaluate(() => ({ state: App.midi.displayState, label: document.getElementById('cx-led').textContent,
      pinned: localStorage.getItem('guitarlab.lights.outputId') }));
    ok(chosen.state.configured && chosen.state.connected && chosen.state.outputId === 'lumi-out' && chosen.pinned === '"lumi-out"' && /LUMI Display/.test(chosen.label),
      'one explicit LUMI route and one clearly named header master control are available');

    console.log('# lock and display remain independent in all four combinations');
    for (const lock of [false, true]) for (const display of [false, true]) {
      const combo = await page.evaluate(({ lock, display }) => {
        App.scaleLock.set(lock); App.midi.setDisplayEnabled(display); App.help.set(0);
        const heard = [];
        const capture = d => { if (d.on && d.midi === 61) heard.push(d); };
        App.on('midi:note', capture); __receive([0x90, 61, 90]); __receive([0x80, 61, 0]);
        return { lock: App.scaleLock.on, display: App.midi.displayEnabled, lit: Object.keys(__lit()).map(Number),
          blocked: heard.length && heard[heard.length - 1].blocked === true,
          pressed: document.getElementById('cx-led').getAttribute('aria-pressed'),
          lockPressed: document.getElementById('cx-lock').getAttribute('aria-pressed') };
      }, { lock, display });
      ok(combo.lock === lock && combo.display === display && combo.blocked === lock &&
        combo.pressed === String(display) && combo.lockPressed === String(lock) && combo.lit.length === (display ? 14 : 0),
        `Scale Lock ${lock ? 'ON' : 'OFF'} / LUMI Display ${display ? 'ON' : 'OFF'}: note policy and full-scale lighting remain independent at Help None`);
    }
    const toggled = await page.evaluate(() => {
      const lock = App.scaleLock.on;
      document.getElementById('cx-led').click();
      const off = !App.midi.displayEnabled && Object.keys(__lit()).length === 0;
      document.getElementById('cx-led').click();
      return { lock, afterLock: App.scaleLock.on, off, on: App.midi.displayEnabled, lit: Object.keys(__lit()).length };
    });
    ok(toggled.off && toggled.on && toggled.lit === 14 && toggled.lock === toggled.afterLock,
      'header master releases/repaints display without changing Scale Lock');

    console.log('# selected root/scale changes repaint the selected LUMI');
    const keys = await page.evaluate(() => {
      App.emit('fb:set', { source: 'test', root: 2, scale: 'major', mode: 1 });
      const major = Object.keys(__lit()).map(Number);
      App.emit('fb:set', { source: 'test', root: 2, scale: 'minorPent', mode: 1 });
      return { major, pent: Object.keys(__lit()).map(Number), enabled: App.midi.displayEnabled };
    });
    ok(keys.enabled && keys.major.length === 14 && keys.major.every(n => [1, 2, 4, 6, 7, 9, 11].includes(n % 12)),
      'D major replaces C-major display notes at Help None');
    ok(keys.pent.length === 10 && keys.pent.every(n => [0, 2, 5, 7, 9].includes(n % 12)),
      'changing to D minor pentatonic removes the previous scale keys');
    const style = await page.evaluate(() => {
      App.midi.setDisplay(false); const offStyle = App.midi.displayEnabled;
      App.midi.setDisplay(true); return { offStyle, onStyle: App.midi.displayEnabled };
    });
    ok(style.offStyle && style.onStyle, 'Guide colors style does not act as a second display master');

    console.log('# master OFF releases an active lesson target and nothing relights the keys');
    const active = await page.evaluate(() => {
      App.emit('fb:set', { source: 'test', root: 0, scale: 'major', mode: 1 });
      App.scaleLock.set(true); App.help.set(0);
      const scale = Object.keys(__lit()).map(Number);
      App.midi.guide([61], null); // a lesson target outside the scale: only a target can light it
      return { scale, lit: Object.keys(__lit()).map(Number) };
    });
    ok(active.scale.length === 14 && !active.scale.includes(61) && active.lit.includes(61),
      'with the display ON a lesson target lights on top of the scale, at Help None');
    const off = await page.evaluate(() => {
      App.midi.setDisplayEnabled(false);
      const cleared = Object.keys(__lit()).length;
      const from = __sent.length;
      App.midi.guide(60, 62); App.midi.repaint();
      __receive([0x90, 48, 100]); __receive([0x80, 48, 0]);
      return { cleared, state: App.midi.displayState, lit: Object.keys(__lit()).length, after: __sent.slice(from) };
    });
    ok(off.cleared === 0 && off.lit === 0 && !off.state.enabled,
      'OFF clears the target and the scale from the keys');
    ok(off.after.every(m => m.portId !== 'lumi-out' || (m.bytes[0] & 0xf0) !== 0x90 || !m.bytes[2]),
      'a new lesson target, a repaint and a played key send no light to an OFF display');
    await page.waitForTimeout(850);
    ok(await page.evaluate(() => Object.keys(__lit()).length === 0),
      'guide blink timers cannot relight an OFF display');
    const directOff = await page.evaluate(() => {
      const from = __sent.length;
      App.midi.light(48, 100);                                     // a page that lights its own keys (Pads)
      const sent = App.midi.sendTo('lumi-out', [0x90, 48, 100]);   // a plain note sent to the LUMI's port
      return { sent, after: __sent.slice(from) };
    });
    ok(directOff.sent === false && directOff.after.every(m => m.portId !== 'lumi-out' || (m.bytes[0] & 0xf0) !== 0x90 || !m.bytes[2]),
      'a page lighting its own keys and a plain note to the LUMI are refused while OFF rather than bypassing the master');
    const reconnect = await page.evaluate(() => {
      __access.onstatechange();
      return { enabled: App.midi.displayEnabled, lit: Object.keys(__lit()).length };
    });
    ok(!reconnect.enabled && reconnect.lit === 0,
      'inventory refresh cannot relight an OFF display');
    await page.evaluate(() => App.midi.guide(null, null));

    console.log('# display and lock preferences persist independently');
    await page.reload();
    await page.waitForFunction(() => window.App && App.midi && App.midi.ready);
    const savedOff = await page.evaluate(() => ({ display: App.midi.displayEnabled, lock: App.scaleLock.on,
      state: App.midi.displayState, lit: Object.keys(__lit()).length }));
    ok(!savedOff.display && savedOff.lock && savedOff.state.outputId === 'lumi-out' && savedOff.lit === 0,
      'reload remembers display OFF, selected LUMI, and independently enabled Scale Lock');
    await page.evaluate(() => { App.scaleLock.set(false); App.midi.setDisplayEnabled(true); });
    await page.reload();
    await page.waitForFunction(() => window.App && App.midi && App.midi.ready);
    const savedOn = await page.evaluate(() => ({ display: App.midi.displayEnabled, lock: App.scaleLock.on,
      lit: Object.keys(__lit()).length, selected: App.midi.displayState.outputId }));
    ok(savedOn.display && !savedOn.lock && savedOn.selected === 'lumi-out' && savedOn.lit === 14,
      'reload remembers display ON and independently disabled Scale Lock');
    console.log('# a saved empty display output (the "None" of the LUMI practice page that left in 2.5.3) counts as not set');
    // That page had the only picker for the display output: it could save '' (lights off on
    // every page, no fallback) and was the only way out of it again. Without the page, '' means
    // "not chosen": the lights follow the output picked in Settings, LUMI Display is the on/off.
    const none = await page.evaluate(() => {
      const raw = k => localStorage.getItem('guitarlab.' + k);
      const synthLights = from => __sent.slice(from).filter(m => m.portId === 'synth-out' && (m.bytes[0] & 0xf0) === 0x90 && m.bytes[2]).length;
      const o = {};
      App.midi.setOutput('lumi-out');                         // Settings › MIDI keyboard › Key lights = the LUMI
      App.store.set('lights.outputId', ''); App.store.set('lights.outputName', '');
      App.midi.repaint();
      o.lumi = { stored: raw('lights.outputId'), state: App.midi.displayState, lit: Object.keys(__lit()).length };
      App.midi.setDisplayEnabled(false); o.off = Object.keys(__lit()).length;
      App.store.set('lights.outputId', '');                   // still the old page's None while the switch is off
      App.midi.setDisplayEnabled(true);
      o.on = { lit: Object.keys(__lit()).length, stored: raw('lights.outputId'), state: App.midi.displayState };
      // no LUMI picked anywhere: nothing is invented, and a synth never gets "lights" (it would play them)
      App.store.set('lights.outputId', ''); App.store.set('lights.outputName', '');
      const from = __sent.length;
      App.midi.setOutput('synth-out'); App.midi.repaint();
      App.ctx(true);
      const note = document.getElementById('cx-tnote');
      o.synth = { state: App.midi.displayState, lumiLit: Object.keys(__lit()).length, synthLights: synthLights(from), shown: note && !note.hidden ? note.textContent : '' };
      App.ctx(false);
      App.midi.setOutput('lumi-out'); App.midi.repaint();
      o.back = { state: App.midi.displayState, lit: Object.keys(__lit()).length };
      return o;
    });
    ok(none.lumi.stored === '""' && none.lumi.state.enabled && none.lumi.state.configured && none.lumi.state.connected && /LUMI/.test(none.lumi.state.name) && none.lumi.lit === 14,
      'a saved empty display output no longer switches the key lights off everywhere: they are on the LUMI picked in Settings: ' + JSON.stringify([none.lumi.stored, none.lumi.state.name, none.lumi.lit]));
    ok(none.off === 0 && none.on.lit === 14 && none.on.stored === '"lumi-out"' && none.on.state.outputId === 'lumi-out',
      'LUMI Display off and on again works from that state and remembers the LUMI: ' + JSON.stringify([none.off, none.on.lit, none.on.stored]));
    // 3.0: the lights no longer follow the selected output. A connected LUMI is found by its name and
    // stays lit; the synth that is now the output gets no light note (it would play it)
    ok(none.synth.state.configured && none.synth.state.connected && /LUMI/.test(none.synth.state.name) && none.synth.lumiLit === 14 && none.synth.synthLights === 0,
      'with a synth picked as the output and no LUMI pinned, the LUMI found by its name stays lit and no light note goes to the synth: ' + JSON.stringify([none.synth.state.name, none.synth.lumiLit, none.synth.synthLights]));
    ok(/LUMI Display is on/.test(none.synth.shown) && /LUMI/.test(none.synth.shown) && !/Keys\s*(→|›|>)\s*LUMI|Settings › MIDI keyboard/.test(none.synth.shown),
      'and the key menu says the lights are on the LUMI: "' + none.synth.shown + '"');
    ok(none.back.state.configured && none.back.state.connected && none.back.lit === 14,
      'picking the LUMI under Key lights again brings the lights back: ' + JSON.stringify([none.back.state.name, none.back.lit]));

    ok(errors.length === 0, 'display master full app has no browser exceptions: ' + errors.join('; '));
    await context.close();
  } finally { await browser.close(); }
  console.log('ALL PASS (' + checks + ' checks; simulated ports only)');
})().catch(error => { console.error('FAIL', error.stack); process.exitCode = 1; });
