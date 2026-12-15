// Key Bend chip in the top-bar key menu (2.4.5): one switch for pitch bend from
// a LUMI (or any keyboard). Off = notes stay in tune in soundLAB AND on the
// MIDI Hub's synth; on = bends pass. Actual Hub + MIDI service, fake ports.
const { chromium } = require('playwright');
const env = require('./env');
let checks = 0;
function ok(value, message) { if (!value) throw new Error(message); checks++; console.log('  PASS', message); }
(async function () {
  const browser = await chromium.launch({ executablePath: env.CHROMIUM, args: ['--autoplay-policy=no-user-gesture-required'] });
  try {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    await context.addInitScript(() => {
      ['help.seen', 'help.done', 'qz.landed', 'midi.wanted'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
      localStorage.setItem('guitarlab.lights.on', 'false');
      window.__sent = [];
      class Port extends EventTarget {
        constructor(id, name) { super(); this.id = id; this.name = name; this.state = 'connected'; this.onmidimessage = null; }
        send(bytes) { __sent.push({ id: this.id, bytes: Array.from(bytes) }); }
        receive(bytes) {
          const e = new Event('midimessage'); Object.defineProperty(e, 'data', { value: new Uint8Array(bytes) });
          if (this.onmidimessage) this.onmidimessage(e); this.dispatchEvent(e);
        }
      }
      const lumiIn = new Port('L', 'LUMI Keys BLOCK'), out = new Port('sound', 'Yamaha MODX');
      const access = { inputs: new Map([['L', lumiIn]]), outputs: new Map([['sound', out]]), sysexEnabled: true };
      navigator.requestMIDIAccess = () => Promise.resolve(access);
      window.__receive = bytes => lumiIn.receive(bytes);
      window.__bends = () => __sent.filter(s => s.id === 'sound' && (s.bytes[0] & 0xf0) === 0xe0).map(s => s.bytes);
    });
    const page = await context.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(env.URL);
    await page.waitForFunction(() => window.App && App.midi && App.midi.ready);

    console.log('# the chip');
    const chip = await page.evaluate(() => {
      document.getElementById('ctx-btn').click();
      const b = document.getElementById('cx-bend');
      return { there: !!b, inToggles: !!b.closest('.cx-toggles'), text: b.textContent.trim(), pressed: b.getAttribute('aria-pressed'), svg: !!b.querySelector('svg'), visible: b.getBoundingClientRect().width > 0 };
    });
    ok(chip.there && chip.inToggles && chip.visible, 'Key Bend chip sits with LUMI Display and Scale Lock in the key menu');
    ok(chip.text === 'Key Bend' && chip.svg, 'chip has an icon and the words Key Bend');
    ok(chip.pressed === 'false', 'off by default (notes stay in tune)');

    console.log('# off: bends ignored everywhere');
    const off = await page.evaluate(() => {
      App.switchTo('midihub'); App.store.set('midihub.outId', 'sound');
      const thru = document.getElementById('mh-thru'); thru.checked = true; thru.dispatchEvent(new Event('change'));
      const heard = []; App.on('midi:bend', e => heard.push(e));
      __sent.length = 0; __receive([0xe1, 0, 100]);
      return { heard: heard.length, sent: __bends().length };
    });
    ok(off.heard === 0, 'off: soundLAB\'s own sound gets no bend');
    ok(off.sent === 0, 'off: the MIDI Hub does not pass the bend to the synth');

    console.log('# tap the chip: on');
    const on = await page.evaluate(() => {
      document.getElementById('ctx-btn').click();
      document.getElementById('cx-bend').click();
      const b = document.getElementById('cx-bend'), note = document.getElementById('cx-tnote');
      const heard = []; App.on('midi:bend', e => heard.push(e));
      __sent.length = 0; __receive([0xe1, 0, 100]);
      const set = document.querySelector('#set-midi-bend button.active');
      return { pressed: b.getAttribute('aria-pressed'), active: b.classList.contains('active'), stored: App.store.get('midi.bendOn'),
        heard: heard.filter(e => e.chan === 1 && e.semis > 0).length, sent: __bends(), note: note.hidden ? '' : note.textContent,
        settings: set && set.getAttribute('data-bend') };
    });
    ok(on.pressed === 'true' && on.active && on.stored === true, 'tap turns it on, lit, and remembered');
    ok(on.heard === 1, 'on: soundLAB\'s sound bends');
    ok(on.sent.length === 1 && on.sent[0].join() === '225,0,100', 'on: the bend reaches the synth unchanged');
    ok(/Key Bend on/.test(on.note), 'a one-line note under the chips says it is on');
    ok(on.settings === '2', 'Settings > Pitch bend shows the same choice (range ±2)');

    console.log('# tap again: off, synth back in tune');
    const back = await page.evaluate(() => {
      __sent.length = 0;
      document.getElementById('cx-bend').click();
      const set = document.querySelector('#set-midi-bend button.active');
      const sent = __bends(); __sent.length = 0; __receive([0xe1, 0, 20]);
      return { pressed: document.getElementById('cx-bend').getAttribute('aria-pressed'), center: sent, after: __bends().length, settings: set && set.getAttribute('data-bend') };
    });
    ok(back.pressed === 'false', 'second tap turns it off');
    ok(back.center.length === 1 && back.center[0].join() === '225,0,64', 'switching off puts the bent synth channel back in tune');
    ok(back.after === 0, 'later bends are dropped again');
    ok(back.settings === '0', 'Settings follows (Off)');

    console.log('# Settings changes the chip too');
    const fromSettings = await page.evaluate(() => {
      document.querySelector('#set-midi-bend [data-bend="48"]').click();
      return { pressed: document.getElementById('cx-bend').getAttribute('aria-pressed'), range: App.midi.bendRange };
    });
    ok(fromSettings.pressed === 'true' && fromSettings.range === 48, 'picking ±48 in Settings lights the chip');
    ok(errors.length === 0, 'no page errors: ' + errors.join(' | '));
    console.log(checks + ' checks PASS');
  } catch (e) { console.error('FAIL', e.message); process.exitCode = 1; }
  finally { await browser.close(); }
})();
