// Key Bend chip in the top-bar key menu (2.4.5; 2.5.4 strength slider, bend colors; 3.5: the slider says how far a slide
// all the way goes, the same setting as in the LUMI tab of MODX Wave, suite lumitouch): one switch for pitch bend from
// a LUMI (or any keyboard). Off = notes stay in tune in soundLAB AND on the
// MIDI Hub's synth; on = bends pass. 3.5: a slide all the way is a full turn of the synth's pitch wheel; 2.7.5: Scale Lock glides a bend to the next scale note (soundLAB's
// own sound and Thru) instead of throwing it away. Actual Hub + MIDI service, fake ports.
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
      // (3.0: a LUMI's own messages never take the Hub's raw Thru; another keyboard's do)
      const lumiIn = new Port('L', 'LUMI Keys BLOCK'), keysIn = new Port('K', 'Keystation 49'), out = new Port('sound', 'Roland JUNO-DS');
      const access = { inputs: new Map([['L', lumiIn], ['K', keysIn]]), outputs: new Map([['sound', out]]), sysexEnabled: true };
      navigator.requestMIDIAccess = () => Promise.resolve(access);
      window.__receive = bytes => lumiIn.receive(bytes);
      window.__receiveKeys = bytes => keysIn.receive(bytes);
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
      __sent.length = 0; __receive([0xe1, 0x2b, 0x41]); // a slide all the way (8192 + 171: one key at +/-48)
      const sent = __bends(), heardN = heard.filter(e => e.chan === 1 && e.semis > 0).length;
      // 2.6.6: a LUMI plays the synth (here on channel 1: not a MODX; its notes and their bends).
      // 3.0: set to play soundLAB, nothing of the LUMI reaches the synth, Thru or not (its raw
      // MPE channels used to land on the synth's Parts); another keyboard's bend passes Thru as played
      SLMidiHub.api.lumiPlays(false);
      __sent.length = 0; __receive([0xe1, 0, 100]);
      const lumiThru = __bends();
      SLMidiHub.api.lumiPlays(true);
      __sent.length = 0; __receiveKeys([0xe1, 0, 100]);
      const thruSent = __bends();
      const set = document.querySelector('#set-midi-bend button.active');
      return { pressed: b.getAttribute('aria-pressed'), active: b.classList.contains('active'), stored: App.store.get('midi.bendOn'),
        heard: heardN, sent, thruSent, lumiThru, note: note.hidden ? '' : note.textContent,
        settings: set && set.getAttribute('data-bend') };
    });
    ok(on.pressed === 'true' && on.active && on.stored === true, 'tap turns it on, lit, and remembered');
    ok(on.heard === 1, 'on: soundLAB\'s sound bends');
    ok(on.sent.map(b => b.join()).join('|') === '224,127,127', 'on: a LUMI key slid all the way is a full turn of the synth\u2019s pitch wheel, on channel 1 (LUMI plays): ' + JSON.stringify(on.sent));
    ok(on.lumiThru.length === 0, 'on, the LUMI set to play soundLAB: its bend does not reach the synth, with Thru on too: ' + JSON.stringify(on.lumiThru));
    ok(on.thruSent.length === 1 && on.thruSent[0].join() === '225,0,100', 'on: Thru passes another keyboard\u2019s bend unchanged: ' + JSON.stringify(on.thruSent));
    ok(/Key Bend on/.test(on.note), 'a one-line note under the chips says it is on');
    ok(on.settings === '48', 'Settings > Pitch bend shows the same choice (±48 = the LUMI by default)');

    console.log('# tap again: off, synth back in tune');
    const back = await page.evaluate(() => {
      __sent.length = 0;
      document.getElementById('cx-bend').click();
      const set = document.querySelector('#set-midi-bend button.active');
      const sent = __bends(); __sent.length = 0; __receive([0xe1, 0, 20]); __receiveKeys([0xe1, 0, 20]);
      return { pressed: document.getElementById('cx-bend').getAttribute('aria-pressed'), center: sent, after: __bends().length, settings: set && set.getAttribute('data-bend') };
    });
    ok(back.pressed === 'false', 'second tap turns it off');
    ok(back.center.map(b => b.join()).sort().join('|') === '224,0,64|225,0,64', 'switching off puts both bent synth channels back in tune (channel 1 from LUMI plays, channel 2 from Thru): ' + JSON.stringify(back.center));
    ok(back.after === 0, 'later bends are dropped again');
    ok(back.settings === '0', 'Settings follows (Off)');

    console.log('# Settings changes the chip too');
    const fromSettings = await page.evaluate(async () => {
      const heard = []; App.on('midi:bend', e => heard.push(e)); document.querySelector('#set-midi-bend [data-bend="12"]').click();
      __receiveKeys([0xe2, 0, 0x60]); const wheel = heard.map(e => e.semis).pop(); __receiveKeys([0xe2, 0, 0x40]); __receive([0xe3, 0, 0x60]); const lumi = heard.map(e => e.semis).pop(); __receive([0xe3, 0, 0x40]);
      document.querySelector('#set-midi-bend [data-bend="48"]').click(); await new Promise(r => setTimeout(r, 60)); // (a bend still on its way to the synth)
      return { pressed: document.getElementById('cx-bend').getAttribute('aria-pressed'), range: App.midi.bendRange, wheel, lumi };
    });
    ok(fromSettings.wheel === 6 && fromSettings.lumi === 2, '±12 there: a keyboard\u2019s wheel half way up bends 6 half steps; a LUMI has its own amount (auto = 2 in soundLAB\u2019s own sound): ' + JSON.stringify([fromSettings.wheel, fromSettings.lumi]));
    ok(fromSettings.pressed === 'true' && fromSettings.range === 48, 'picking ±48 in Settings lights the chip');

    console.log('# bend strength slider (shown only while Key Bend is on)');
    const amt = await page.evaluate(() => {
      App.ctx(true);
      const box = document.getElementById('cx-bendamt'), inp = document.getElementById('cx-bendamt-in');
      const shown = !box.hidden && box.getBoundingClientRect().width > 0, first = document.getElementById('cx-bendamt-v').textContent;
      inp.value = '12'; inp.dispatchEvent(new Event('input', { bubbles: true }));
      const heard = []; App.on('midi:bend', e => heard.push(e));
      __sent.length = 0; __receive([0xe1, 0x2b, 0x41]); const sent = __sent.filter(s => s.id === 'sound').map(s => s.bytes.join());
      const label = document.getElementById('cx-bendamt-v').textContent;
      App.midi.setBendOn(false);
      const hiddenOff = box.hidden;
      App.midi.setBendOn(true);
      return { shown, first, label, n: App.lumiTouch.n, range: App.midi.bendRange, semis: heard.length ? heard[0].semis : null, hiddenOff, sent };
    });
    ok(amt.shown && amt.first === 'auto', 'slider shows while on, starts at auto: as far as the sound itself bends');
    ok(amt.n === 12 && amt.label === '1 octave' && amt.range === 48, 'slider all the way = a full slide bends an octave; what another keyboard\u2019s wheel does stays as it was');
    ok(amt.semis === 12, 'soundLAB\u2019s own sound then bends 12 half steps (' + amt.semis + ')');
    ok(amt.sent.join('|') === '176,101,0|176,100,0|176,6,12|176,101,127|176,100,127|224,127,127', 'and the synth is told so right before the bend: ' + JSON.stringify(amt.sent));
    ok(amt.hiddenOff, 'slider hides when Key Bend is off');

    console.log('# Thru with Scale Lock (2.7.5): the bend lands on the scale and glides there, never thrown away');
    const thru = await page.evaluate(async () => {
      App.lumiTouch.set('slide', { n: null, m: 0.5 });
      const wait = ms => new Promise(r => setTimeout(r, ms)), val = () => __bends().filter(b => b[0] === 0xe1).map(b => (b[2] << 7) | b[1]);
      App.midi.setBendRange(48);
      App.store.set('fb.root', 0); App.store.set('fb.scale', 'major'); App.emit('fb:set', { source: 't', root: 0, scale: 'major', mode: 1 });
      App.scaleLock.set(true); await wait(30);
      __receiveKeys([0x91, 60, 100]); __sent.length = 0;
      __receiveKeys([0xe1, 0, 0x60]); await wait(300);    // 12288 = a half step on a +/-2 synth: C# is not in C major
      const up = val(); __sent.length = 0;
      __receiveKeys([0xe1, 0, 0x40]); await wait(300);
      const back = val();
      __receiveKeys([0x81, 60, 0]); App.scaleLock.set(false);
      return { up, back };
    });
    const rising = a => a.every((v, i) => !i || v > a[i - 1]), falling = a => a.every((v, i) => !i || v < a[i - 1]);
    ok(thru.up.length >= 2 && rising(thru.up) && thru.up[thru.up.length - 1] === 16383, 'from C a half-step bend skips C# and glides up to D (the top of the synth\u2019s +/-2), step by step: ' + JSON.stringify(thru.up));
    ok(thru.back.length >= 2 && falling(thru.back) && thru.back[thru.back.length - 1] === 8192, 'letting go glides back to C: ' + JSON.stringify(thru.back));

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
      const after = key && !key.classList.contains('pn-bent'), heard = []; App.on('midi:bend', e => heard.push([e.chan, e.semis]));
      __receive([0x91, 62, 100]); __receive([0x81, 62, 0]);          // (the LUMI never said that the slide was over)
      return { own, next, half, whole, none, bent, fill, after, heard };
    });
    ok(color.none === color.own && color.whole === color.next, 'no bend = the key\'s own color; a full half step = the next note\'s color');
    ok(color.half !== color.own && color.half !== color.next, 'half way = a blend between the two (' + color.half + ')');
    ok(color.bent && !!color.fill, 'the held key on the Keys page takes the bent color');
    ok(color.after, 'letting go puts the key back');
    ok(JSON.stringify(color.heard) === '[[1,0]]', 'the next key on that channel starts in tune, also when the slid one came up without a word: ' + JSON.stringify(color.heard));

    console.log('# Scale Lock (2.7.5): soundLAB\u2019s own bend skips notes outside the scale and glides to the next scale note');
    const lock = await page.evaluate(async () => {
      const wait = ms => new Promise(r => setTimeout(r, ms));
      // a finger that is s half steps on its way, of the 2 a full slide is (the straight line, backwards)
      const slid = s => { const v = 8192 + Math.round((0.08 + 0.92 * s / 2) * App.lumiTouch.reach * 0.97 * 8192); return [0xe1, v & 127, v >> 7]; };
      App.store.set('fb.root', 0); App.store.set('fb.scale', 'major'); App.emit('fb:set', { source: 't', root: 0, scale: 'major', mode: 1 });
      App.scaleLock.set(true); App.ctx(true);
      await wait(250);                                     // the page repaints in the new key first
      const note = document.getElementById('cx-tnote').textContent, heard = [];
      App.on('midi:bend', e => { if (e.chan === 1) heard.push(+e.semis.toFixed(3)); });
      const take = () => heard.splice(0);
      __receive([0x91, 60, 100]);                          // C on the LUMI's channel 2
      __receive(slid(1)); await wait(250);      // a half step: C# is not in C major
      const up = take();
      __receive([0xe1, 0x00, 0x40]); await wait(250);
      const back = take();
      __receive([0x81, 60, 0]); __receive([0x91, 64, 100]);   // E: a half step up is F, in the scale
      __receive(slid(1)); await wait(200);
      const fromE = take();
      __receive([0xe1, 0x00, 0x40]); await wait(200); __receive([0x81, 64, 0]); take();
      __receive([0x91, 60, 100]); __receive(slid(0.38)); await wait(150);
      const small = take();
      __receive([0xe1, 0x00, 0x40]); __receive([0x81, 60, 0]);
      App.scaleLock.set(false); App.ctx(false);
      return { note, up, back, fromE, small };
    });
    ok(/skips the notes outside the scale and glides to the next scale note/.test(lock.note), 'the note under the switches explains it: ' + lock.note);
    ok(lock.up.length >= 2 && rising(lock.up) && lock.up[lock.up.length - 1] === 2, 'C major, from C: a half-step bend skips C# and glides up to D (2 half steps): ' + JSON.stringify(lock.up));
    ok(lock.back.length >= 2 && falling(lock.back) && lock.back[lock.back.length - 1] === 0, 'sliding back glides back to C: ' + JSON.stringify(lock.back));
    ok(lock.fromE.length >= 1 && lock.fromE[lock.fromE.length - 1] === 1, 'from E a half-step bend lands on F, in the scale: ' + JSON.stringify(lock.fromE));
    ok(lock.small.length === 0, 'a wiggle under half a half step stays on the note, in tune: ' + JSON.stringify(lock.small));
    ok(errors.length === 0, 'no page errors: ' + errors.join(' | '));
    console.log(checks + ' checks PASS');
  } catch (e) { console.error('FAIL', e.message); process.exitCode = 1; }
  finally { await browser.close(); }
})();
