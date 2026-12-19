// Key Bend chip in the top-bar key menu (2.4.5; 2.5.4 strength slider, LUMI-sized default, bend colors): one switch for pitch bend from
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
      // a synth that is not a MODX: LUMI plays sends one channel to it (a MODX gets every
      // keyboard Part's channel since 2.7.0, suite lumiplays)
      const lumiIn = new Port('L', 'LUMI Keys BLOCK'), out = new Port('sound', 'Roland JUNO-DS');
      const access = { inputs: new Map([['L', lumiIn]]), outputs: new Map([['sound', out]]), sysexEnabled: true };
      navigator.requestMIDIAccess = () => Promise.resolve(access);
      window.__receive = bytes => lumiIn.receive(bytes);
      window.__bends = () => __sent.filter(s => s.id === 'sound' && (s.bytes[0] & 0xf0) === 0xe0).map(s => s.bytes);
    });
    const page = await context.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(env.GEAR_URL); // 2.7.0: the Hub is in soundLAB Gear; the key menu and Settings are there too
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
      const sent = __bends(), heardN = heard.filter(e => e.chan === 1 && e.semis > 0).length;
      // 2.6.6: on the Synth pages a LUMI plays the synth (here on channel 1: not a MODX; its notes and their bends);
      // with LUMI plays off, the Hub's Thru passes the bend exactly as played
      SLMidiHub.api.lumiPlays(false);
      __sent.length = 0; __receive([0xe1, 0, 100]);
      const thruSent = __bends();
      SLMidiHub.api.lumiPlays(true);
      const set = document.querySelector('#set-midi-bend button.active');
      return { pressed: b.getAttribute('aria-pressed'), active: b.classList.contains('active'), stored: App.store.get('midi.bendOn'),
        heard: heardN, sent, thruSent, note: note.hidden ? '' : note.textContent,
        settings: set && set.getAttribute('data-bend') };
    });
    ok(on.pressed === 'true' && on.active && on.stored === true, 'tap turns it on, lit, and remembered');
    ok(on.heard === 1, 'on: soundLAB\'s sound bends');
    ok(on.sent.length === 1 && on.sent[0].join() === '224,0,100', 'on: the LUMI\u2019s bend reaches the synth with its notes, on channel 1 (LUMI plays): ' + JSON.stringify(on.sent));
    ok(on.thruSent.length === 1 && on.thruSent[0].join() === '225,0,100', 'on, LUMI plays off: Thru passes the bend unchanged: ' + JSON.stringify(on.thruSent));
    ok(/Key Bend on/.test(on.note), 'a one-line note under the chips says it is on');
    ok(on.settings === '48', 'Settings > Pitch bend shows the same choice (±48 = the LUMI by default)');

    console.log('# tap again: off, synth back in tune');
    const back = await page.evaluate(() => {
      __sent.length = 0;
      document.getElementById('cx-bend').click();
      const set = document.querySelector('#set-midi-bend button.active');
      const sent = __bends(); __sent.length = 0; __receive([0xe1, 0, 20]);
      return { pressed: document.getElementById('cx-bend').getAttribute('aria-pressed'), center: sent, after: __bends().length, settings: set && set.getAttribute('data-bend') };
    });
    ok(back.pressed === 'false', 'second tap turns it off');
    ok(back.center.map(b => b.join()).sort().join('|') === '224,0,64|225,0,64', 'switching off puts both bent synth channels back in tune (channel 1 from LUMI plays, channel 2 from Thru): ' + JSON.stringify(back.center));
    ok(back.after === 0, 'later bends are dropped again');
    ok(back.settings === '0', 'Settings follows (Off)');

    console.log('# Settings changes the chip too');
    const fromSettings = await page.evaluate(() => {
      document.querySelector('#set-midi-bend [data-bend="48"]').click();
      return { pressed: document.getElementById('cx-bend').getAttribute('aria-pressed'), range: App.midi.bendRange };
    });
    ok(fromSettings.pressed === 'true' && fromSettings.range === 48, 'picking ±48 in Settings lights the chip');

    console.log('# bend strength slider (shown only while Key Bend is on)');
    const amt = await page.evaluate(() => {
      App.ctx(true);
      const box = document.getElementById('cx-bendamt'), inp = document.getElementById('cx-bendamt-in');
      const shown = !box.hidden && box.getBoundingClientRect().width > 0, first = document.getElementById('cx-bendamt-v').textContent;
      inp.value = '12'; inp.dispatchEvent(new Event('input', { bubbles: true }));
      const heard = []; App.on('midi:bend', e => heard.push(e));
      __receive([0xe1, 0x2b, 0x41]); // raw 8192 + 171 = one key of LUMI slide at +/-48
      const label = document.getElementById('cx-bendamt-v').textContent;
      App.midi.setBendOn(false);
      const hiddenOff = box.hidden;
      App.midi.setBendOn(true);
      return { shown, first, label, range: App.midi.bendRange, semis: heard.length ? heard[0].semis : null, hiddenOff };
    });
    ok(amt.shown && amt.first === '1 half step', 'slider shows while on, starts at 1 half step per key');
    ok(amt.range === 576 && amt.label === '1 octave', 'slider all the way = one key of slide bends an octave');
    ok(amt.semis > 11 && amt.semis < 13, 'a one-key LUMI slide then bends about 12 half steps (' + amt.semis + ')');
    ok(amt.hiddenOff, 'slider hides when Key Bend is off');

    console.log('# a bent key changes color toward the note it reaches (soundLAB: the Keys page)');
    await page.goto(env.URL);
    await page.waitForFunction(() => window.App && App.midi && App.midi.ready && App.midi.bendOn);
    const color = await page.evaluate(() => {
      App.midi.setBendRange(48);
      App.store.set('fb.root', 0); App.store.set('fb.scale', 'major'); App.emit('fb:set', { source: 't', root: 0, scale: 'major', mode: 1 });
      const own = App.colors.forPitch(60), next = App.colors.forPitch(61);
      const half = App.midi.bendColor(60, 0.5), whole = App.midi.bendColor(60, 1), none = App.midi.bendColor(60, 0);
      App.switchTo('piano');
      __receive([0x91, 60, 100]);
      __receive([0xe1, 0x2b, 0x41]);
      const key = document.querySelector('#pn-svg .pn-key[data-midi="60"]');
      const bent = key && key.classList.contains('pn-bent'), fill = key && key.style.fill;
      __receive([0x81, 60, 0]);
      const after = key && !key.classList.contains('pn-bent');
      return { own, next, half, whole, none, bent, fill, after };
    });
    ok(color.none === color.own && color.whole === color.next, 'no bend = the key\'s own color; a full half step = the next note\'s color');
    ok(color.half !== color.own && color.half !== color.next, 'half way = a blend between the two (' + color.half + ')');
    ok(color.bent && !!color.fill, 'the held key on the Keys page takes the bent color');
    ok(color.after, 'letting go puts the key back');

    console.log('# Scale Lock keeps bends in tune and says so');
    const lock = await page.evaluate(() => {
      App.scaleLock.set(true); App.ctx(true);
      const note = document.getElementById('cx-tnote').textContent; App.scaleLock.set(false); return note;
    });
    ok(/Scale Lock is on, so bends stay in tune/.test(lock), 'the note under the switches explains it');
    ok(errors.length === 0, 'no page errors: ' + errors.join(' | '));
    console.log(checks + ' checks PASS');
  } catch (e) { console.error('FAIL', e.message); process.exitCode = 1; }
  finally { await browser.close(); }
})();
