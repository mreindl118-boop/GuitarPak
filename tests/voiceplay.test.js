// MY VOICE PLAYS (3.6; js/voiceplay.js on the Voice page; the listener alone: suite voicenotes). The microphone is a file:
// LEFT = a guitar string (110 Hz, on all the time), RIGHT = the made-up singer of tests/voice-kit.js with nine notes of
// A major. The gear is the made-up MODX of tests/fake-modx.js behind its MIDI box, a LUMI, and a loop port that hands back
// everything it is sent, as the real ones do. Checks: the switch and what it asks; the sung tune comes out of soundLAB's
// piano, note for note; the same on the MODX (every Part its keys play) and in the loop port for FL Studio, and nothing
// comes back in; the octave, all 12 notes, slides and loudness; it goes on behind another page and another window, with a
// mark in the top bar, and stops as soon as it is switched off; a held note always ends where it began; other pages
// (Exercises, Pads) know a voice from a key; a phone and an iPad; a browser without the audio thread.
const { chromium } = require('playwright'), fs = require('fs'), os = require('os'), path = require('path');
const env = require('./env'), kit = require('./voice-kit');
let fails = 0; const ok = (c, m) => { if (c) console.log('  PASS', m); else { fails++; console.log('  FAIL', m); } }, J = JSON.stringify;
const TUNE = [57, 59, 61, 62, 64, 62, 61, 59, 57], OUT = 'MIDIOUT3 (U6MIDI Pro)', LUMI = 'ROLI LUMI Keys BLOCK', LOOP = 'loopMIDI Port';
const sr = 48000, sung = kit.sing([{ rest: .5 }].concat(TUNE.map((m, i) => ({ m, d: i === 4 ? .7 : .38, c: 'd', v: 'a', vib: i === 4 ? .3 : 0 }))).concat([{ rest: .5 }]), { sr, seed: 5, noise: .0005, peak: .35 }).pcm;
const both = Buffer.alloc(44 + sung.length * 4), head = kit.wav(new Float32Array(1), sr); head.copy(both, 0, 0, 44);
both.writeUInt32LE(36 + sung.length * 4, 4); both.writeUInt16LE(2, 22); both.writeUInt32LE(sr * 4, 28); both.writeUInt16LE(4, 32); both.writeUInt32LE(sung.length * 4, 40);
for (let i = 0; i < sung.length; i++) { both.writeInt16LE(Math.round(((110 * i / sr) % 1 - .5) * .2 * 32767), 44 + i * 4); both.writeInt16LE(Math.round(Math.max(-1, Math.min(1, sung[i])) * 32767), 46 + i * 4); }
const wav = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'slvp-')), 'tune.wav'); fs.writeFileSync(wav, both);

(async () => {
  const b = await chromium.launch({ executablePath: env.CHROMIUM, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + wav, '--autoplay-policy=no-user-gesture-required'] });
  const errs = [];
  async function open(o) {
    o = o || {}; const c = await b.newContext(Object.assign({ viewport: { width: 1280, height: 860 }, serviceWorkers: 'block' }, o.context));
    await c.addInitScript({ path: path.join(__dirname, 'fake-modx.js') });
    await c.addInitScript(o => {
      if (!sessionStorage.getItem('vp.seeded')) {
        sessionStorage.setItem('vp.seeded', '1'); ['help.seen', 'help.done', 'qz.landed', 'midi.wanted'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
        const S = Object.assign({ 'fb.root': 9, 'fb.scale': 'major', 'vx.ch': 'right', 'app.tab': 'vocal' }, o.seed); for (const k in S) localStorage.setItem('guitarlab.' + k, JSON.stringify(S[k]));
      }
      if (o.noworklet) { delete window.AudioWorkletNode; }
      FakeModx.plug(FakeModx.create({ name: 'Test Sound' }), { lag: 0, without: o.without });
      if (o.loop) {      // what goes into a loop port comes out of it again
        const i = { id: 'in-loop', name: o.loop, state: 'connected', onmidimessage: null }; __access.inputs.set(i.id, i);
        __access.outputs.set('out-loop', { id: 'out-loop', name: o.loop, state: 'connected', send: b => { (__by[o.loop] = __by[o.loop] || []).push([...b]); setTimeout(() => i.onmidimessage && i.onmidimessage({ data: new Uint8Array(b) }), 1); } });
      }
    }, { seed: o.seed, loop: o.loop, without: o.without, noworklet: o.noworklet });
    const p = await c.newPage(); p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type() === 'error' && !/favicon|ERR_FAILED/.test(m.text())) errs.push(m.text()); });
    await p.goto(env.URL); await p.waitForFunction(() => window.SLVoicePlay && window.SLVocal && App.rig);
    await p.evaluate(async () => {
      window.__n = []; App.on('midi:note', d => window.__n.push({ on: d.on, m: d.midi, v: d.vel, port: d.port, voice: !!d.voice, mute: !!d.mute, part: d.part, sung: d.sung }));
      const c = App.getAudio(), an = c.createAnalyser(); an.fftSize = 2048; c.destination.connect(an); const buf = new Float32Array(2048); window.__peak = 0;
      setInterval(() => { an.getFloatTimeDomainData(buf); for (const x of buf) if (Math.abs(x) > __peak) __peak = Math.abs(x); }, 20);
      await __till(() => App.midi.ready && App.rig.settled(), 4000);
    });
    return p;
  }
  const text = (p, s) => p.evaluate(s => { const e = document.querySelector(s); return e && e.getClientRects().length ? e.textContent.trim() : null; }, s);
  const seen = (p, s) => p.evaluate(s => { const e = document.querySelector(s); return !!e && e.getClientRects().length > 0; }, s);
  const tap = (p, s, v) => p.click('#vp-' + s + ' [data-v="' + v + '"]');
  const ons = p => p.evaluate(() => __n.filter(x => x.on).map(x => x.m));
  const bytes = (p, port, all) => p.evaluate(a => (__by[a[0]] || []).splice(0).filter(m => a[1] || (m[0] >= 0x80 && m[0] < 0xF0)).map(m => m.join(' ')), [port, all]);
  const hear = (p, ev) => p.evaluate(ev => SLVoicePlay.hear(ev), ev);
  // nine notes in a row, wherever the file was when somebody began to listen
  const inRow = (got, want) => { const w = want.join(), t = got.join(); return (t + ',').indexOf(w + ',') >= 0; };
  const sing = async (p, want, ms) => p.evaluate(a => __till(() => __n.filter(x => x.on).map(x => x.m).join().indexOf(a[0]) >= 0, a[1]), [want.join(), ms || 12000]);

  await Promise.all([(async () => {
    console.log('# the switch');
    const p = await open({ loop: LOOP }); let a, t;
    ok(await seen(p, '#vp-on') && !(await seen(p, '#vp-to')) && !(await seen(p, '#vp-mored')) && await text(p, '#vp-say') === null, 'off it is one switch, My voice plays: Nothing | Notes | Chords, and nothing else');
    await tap(p, 'on', 'notes'); a = await p.evaluate(() => [document.getElementById('vx-vp').nextElementSibling.id, SLVocal.listening, SLVoicePlay.on]);
    ok(await seen(p, '#vx-hp') && /Headphones on\?/.test(await text(p, '#vx-hpq')) && /plays them again/.test(await text(p, '#vx-hpq')) && a[0] === 'vx-hp' && !a[1] && !a[2], 'the first time it asks for headphones, right under the switch, and opens nothing before the answer: ' + J(a));
    await p.click('#vx-hp button:not(.primary)'); a = await p.evaluate(() => [document.querySelector('#vp-on [aria-pressed="true"]').dataset.v, SLVocal.listening]);
    ok(!(await seen(p, '#vx-hp')) && a[0] === 'off' && !a[1], 'not now: it stays on Nothing');
    await p.click('#vx-st [data-v="on"]'); a = await p.evaluate(() => [document.querySelector('.vx-side').nextElementSibling.id, document.getElementById('vx-hpq').textContent]); await p.click('#vx-hp button:not(.primary)');
    ok(a[0] === 'vx-hp' && /Hear myself/.test(a[1]), 'Hear myself asks its own question in its own place: ' + J(a));
    await tap(p, 'on', 'notes'); await p.evaluate(() => { __n.length = 0; __peak = 0; }); await p.click('#vx-hp button.primary'); t = await p.evaluate(() => __till(() => SLVocal.listening, 5000));
    ok(t > 0 && await text(p, '#vp-say') === 'Hum or sing: the grand piano plays it in A major.' && await seen(p, '#vp-to') && await seen(p, '#vp-mored summary'), 'yes: it listens and says what happens: ' + await text(p, '#vp-say'));

    console.log('# a sung tune on the piano');
    t = await sing(p, TUNE); a = await p.evaluate(() => [__n.slice(), __peak, SLVoicePlay.blocks().length, SLVoicePlay.blocks()[0].midi]);
    ok(t > 0, 'nine sung notes come out, all of them, in order and no other: ' + a[0].filter(x => x.on).map(x => x.m).join(' '));
    ok(a[0].every(x => x.voice && x.port === 'My voice' && !x.mute && x.v > 0 === x.on) && a[1] > .02 && a[2] >= 9, 'soundLAB’s piano sounds (' + a[1].toFixed(2) + '), and the graph gets a block for each: ' + a[2]);
    ok(a[0].filter(x => x.on).slice(1).every(x => x.v >= 50 && x.v <= 127), 'each is struck as firmly as it was sung, none a whisper: ' + a[0].filter(x => x.on).map(x => x.v).join(' '));
    a = await p.evaluate(async () => { const w = [], g = App.midi.guide; App.midi.guide = (n, x) => { w.push(n.join()); return g.call(App.midi, n, x); }; await __till(() => w.filter(Boolean).length > 2, 6000); App.midi.guide = g; return w; });
    ok(a.filter(Boolean).length > 2 && a.every(x => !x || TUNE.includes(+x) || x.split(',').every(y => TUNE.includes(+y))), 'its key lights on the LUMI: ' + J(a));

    console.log('# on the MODX');
    await bytes(p, OUT); await tap(p, 'to', 'synth'); ok(await seen(p, '#vx-hp'), 'another place for the sound: the headphones once more');
    await p.evaluate(() => { __n.length = 0; }); await p.click('#vx-hp button.primary'); t = await sing(p, TUNE); a = await bytes(p, OUT); await p.evaluate(() => __wait(700)); a = a.concat(await bytes(p, OUT));
    const on = a.filter(x => /^14[4-9] /.test(x) && !/ 0$/.test(x)), off = a.filter(x => /^1(2[89]|3[0-5]) /.test(x));
    ok(t > 0 && inRow(on.filter(x => /^144/.test(x)).map(x => +x.split(' ')[1]), TUNE) && [144, 145, 146].every(c => on.filter(x => +x.split(' ')[0] === c).length === on.length / 3), 'the same nine on every Part the MODX’s keys play: ' + on.length + ' notes on channels 1 to 3');
    ok(off.length >= on.length - 3 && await text(p, '#vp-say') === 'Hum or sing: the MODX8+ plays it in A major.', 'every note ends again; ' + await text(p, '#vp-say'));
    a = await p.evaluate(() => [__n.every(x => x.mute), __n.length]); await p.evaluate(() => __wait(900)); await p.evaluate(() => { __peak = 0; }); await p.evaluate(() => __wait(1500));
    ok(a[0] && a[1] > 9 && await p.evaluate(() => __peak) < .003, 'soundLAB’s own piano keeps quiet, and every page still sees the keys: ' + J(a) + ' ' + await p.evaluate(() => __peak));

    console.log('# in FL Studio');
    await bytes(p, LOOP); await p.evaluate(() => { __n.length = 0; }); await tap(p, 'to', 'fl'); await bytes(p, OUT); ok(!(await seen(p, '#vx-hp')) && !(await seen(p, '#vp-fl')), 'the same headphones, and with a loop port there is nothing to set up');
    t = await sing(p, TUNE); await p.evaluate(() => __wait(120)); a = await bytes(p, LOOP); const n1 = await p.evaluate(() => [__n.length, __n.every(x => x.voice), App.midi.held.length]), o1 = await bytes(p, OUT);
    ok(t > 0 && inRow(a.filter(x => /^144 /.test(x)).map(x => +x.split(' ')[1]), TUNE) && a.every(x => /^(144|128) /.test(x)), 'the tune goes into the loop port on channel 1, nothing else with it: ' + a.length);
    ok(Math.abs(n1[0] - a.length) <= 1 && n1[1] && n1[2] === 0 && !o1.length, 'what comes back out of that port is not taken for a keyboard, and the MODX gets none of it: ' + J(n1) + J(o1));
    ok(await text(p, '#vp-say') === 'Hum or sing: FL Studio gets the notes in A major, from its MIDI input loopMIDI Port.', await text(p, '#vp-say'));

    console.log('# behind other pages and windows');
    await p.evaluate(() => { App.switchTo('modxwave'); __n.length = 0; }); t = await sing(p, TUNE);
    ok(t > 0 && await p.evaluate(() => SLVocal.listening) && await seen(p, '#vp-chip') && /FL Studio/.test(await p.evaluate(() => document.getElementById('vp-chip').title)), 'on another page it goes on, and a mark in the top bar says so');
    await p.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('blur')); __n.length = 0; });
    await bytes(p, LOOP); t = await sing(p, TUNE); a = await bytes(p, LOOP);
    ok(t > 0 && inRow(a.filter(x => /^144 /.test(x)).map(x => +x.split(' ')[1]), TUNE), 'FL Studio is in front, soundLAB hidden behind it: it still plays');
    await p.evaluate(() => { delete document.hidden; delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); }); await p.click('#vp-chip');
    ok(await p.evaluate(() => App.active) === 'vocal' && !(await seen(p, '#vp-chip')), 'a tap on the mark is back on the Voice page');
    await p.evaluate(() => __till(() => SLVoicePlay.held.length, 6000)); await bytes(p, LOOP); await tap(p, 'on', 'off'); a = await bytes(p, LOOP); await p.evaluate(() => { __n.length = 0; }); await p.evaluate(() => __wait(1500));
    ok(a.length >= 1 && a.every(x => /^128 /.test(x)) && !(await ons(p)).length && await p.evaluate(() => SLVocal.listening), 'Nothing: the note that sounds ends at once, no more come, the page goes on listening: ' + J(a));
    await p.evaluate(() => App.switchTo('piano')); ok(!(await p.evaluate(() => SLVocal.listening || App.audioIn.holding)), 'and without it, leaving the page closes the microphone as ever');
    await p.evaluate(() => App.switchTo('vocal')); await tap(p, 'on', 'notes'); await p.evaluate(() => __till(() => SLVocal.listening, 5000)); await p.evaluate(() => App.switchTo('piano')); await p.evaluate(() => SLVoicePlay.turn('off'));
    ok(!(await p.evaluate(() => SLVocal.listening || App.audioIn.holding)), 'switched off while another page is open: the microphone closes');
    await p.context().close();
  })(), (async () => {
    const p = await open({ loop: 'Default App Loopback (A)', seed: { 'vx.hp': { default: true, plays: true } } }); let a, t; const q = ev => hear(p, ev);
    await tap(p, 'on', 'notes'); await p.evaluate(() => __till(() => SLVocal.listening, 5000));
    // from here on the events come from the suite: the singer on the other side keeps still
    await p.evaluate(() => { const s = document.querySelector('#vx-ch [data-v="left"]'); s.click(); }); await p.evaluate(async () => { await __wait(300); SLVoicePlay.unplug(); __n.length = 0; });
    console.log('# how it plays');
    await p.click('#vp-mored summary'); a = await p.evaluate(() => { const r = document.getElementById('vp-mored').getBoundingClientRect(), c = document.querySelector('.vx-sing').getBoundingClientRect(); return [[...document.querySelectorAll('#vp-mored .row .field')].filter(f => f.getClientRects().length).map(f => (f.firstChild.textContent || '').trim()), r.right <= c.right]; });
    ok(J(a[0]) === J(['Octave', 'Notes come', 'Notes', 'Slides and vibrato', 'Singing louder']) && a[1], 'the fold: ' + J(a[0]));
    await tap(p, 'to', 'fl'); await bytes(p, 'Default App Loopback (A)');
    ok(/MIDI input Default App Loopback \(B\)\.$/.test(await text(p, '#vp-say')), 'Windows’ own pair: what goes into (A) is heard at (B): ' + await text(p, '#vp-say'));
    await q([{ on: 57, vel: 100 }, { bend: .5 }, { bend: -3 }, { bend: 0 }, { level: .5 }, { off: 57 }]); a = await bytes(p, 'Default App Loopback (A)');
    ok(J(a.slice(0, 1)) === J(['144 57 100']) && a[1] === '224 ' + ((8192 + Math.round(.25 * 8191)) & 127) + ' ' + ((8192 + Math.round(.25 * 8191)) >> 7) && a[2] === '224 0 0' || /^224 [01] 0$/.test(a[2]) && a[3] === '224 0 64' && a[4] === '128 57 0' && a.length === 5, 'a slide is a bend of up to two half steps there; loudness stays out while it is off: ' + J(a));
    await p.click('#vp-loud [data-v="on"]'); await q([{ on: 57, vel: 100 }, { level: 1 }, { level: .2 }, { off: 57 }]); a = await bytes(p, 'Default App Loopback (A)'); await p.evaluate(() => __wait(1700)); t = await bytes(p, 'Default App Loopback (A)');
    ok(a.filter(x => /^176 11 /.test(x)).length === 2 && a.indexOf('176 11 127') > 0 && J(t) === J(['176 11 127']), 'louder on: Expression follows the voice, and a moment after the last note all of the sound is back: ' + J(a) + J(t));
    await tap(p, 'to', 'synth'); await p.evaluate(() => __wait(50)); await bytes(p, OUT); await p.click('#vp-bend [data-v="on"]'); await bytes(p, OUT);
    await q([{ on: 60, vel: 90 }, { bend: 1 }]); await p.evaluate(() => __wait(120)); a = await bytes(p, OUT); await q([{ bend: 0 }, { off: 60 }]); await p.evaluate(() => __wait(120)); t = await bytes(p, OUT);
    ok([224, 225, 226].every(c => a.some(x => x.indexOf(c + ' ') === 0)) && [224, 225, 226].every(c => t.filter(x => x.indexOf(c + ' ') === 0).pop() === c + ' 0 64'), 'on the MODX each Part bends in its own range and ends in tune: ' + J(a.filter(x => /^22/.test(x))) + J(t.filter(x => /^22/.test(x))));
    await q([{ on: 60, vel: 90 }]); await bytes(p, OUT); await tap(p, 'to', 'app'); a = await bytes(p, OUT);
    ok(['128 60 0', '129 60 0', '130 60 0'].every(x => a.includes(x)) && !(await p.evaluate(() => SLVoicePlay.held.length)), 'another place while a note sounds: it ends where it began: ' + J(a));
    a = await p.evaluate(() => { const b = []; const f = d => b.push(d.chan + ':' + d.semis), g = d => b.push(d.chan + '=' + d.val); App.on('midi:bend', f); App.on('midi:pressure', g); SLVoicePlay.hear([{ on: 60, vel: 90 }, { bend: .3 }, { level: .65 }, { bend: 0 }, { off: 60 }]); return b; });
    ok(a.length === 3 && a[0] === '96:0.3' && /^96=8[0-4]$/.test(a[1]) && a[2] === '96:0', 'on soundLAB’s own sound the voice bends only its own notes, and its usual loudness is the sound as struck: ' + J(a));
    await p.click('#vp-oct [data-v="1"]'); a = await p.evaluate(() => App.store.get('vx.vpOct', null)); ok(a === 1, 'an octave up is kept: ' + a);
    a = await p.evaluate(() => { const r = []; r.push(document.querySelector('#vp-notes [aria-pressed="true"]').dataset.v); document.querySelector('#vp-notes [data-v="all"]').click(); r.push(document.querySelector('#vp-notes [aria-pressed="true"]').dataset.v, document.getElementById('vp-say').textContent); App.scaleLock.set(true); return r; });
    await p.evaluate(() => __wait(60)); t = await p.evaluate(() => document.querySelector('#vp-notes [aria-pressed="true"]').dataset.v); await p.evaluate(() => App.scaleLock.set(false));
    ok(a[0] === 'key' && a[1] === 'all' && !/ in A major/.test(a[2]) && t === 'key', 'all 12 notes on a tap; with Scale Lock on it is the key, whatever was picked: ' + J(a) + ' ' + t);

    console.log('# one hummed note, a whole chord');
    await p.evaluate(() => { document.querySelector('#vp-oct [data-v="0"]').click(); document.querySelector('#vp-notes [data-v="key"]').click(); document.querySelector('#vp-loud [data-v="off"]').click(); });
    await tap(p, 'on', 'chords'); a = await p.evaluate(() => [...document.querySelectorAll('#vp-mored .row .field')].filter(f => f.getClientRects().length).map(f => (f.firstChild.textContent || '').trim()));
    ok(await text(p, '#vp-say') === 'Hum one note: the grand piano plays the whole chord, in A major.' && J(a) === J(['Octave', 'Notes come', 'Chords', 'Singing louder']), await text(p, '#vp-say') + ' The fold: ' + J(a));
    const chord = ev => p.evaluate(async ev => {
      __n.length = 0; let n = 0; const C = BaseAudioContext.prototype, k = C.createBufferSource; C.createBufferSource = function () { n++; return k.call(this); };
      for (const e of ev) { SLVoicePlay.hear([e]); await __wait(30); } C.createBufferSource = k;
      return { l: __n.map(d => [d.on ? 1 : 0, d.m, d.part, d.sung, d.v]), n, held: SLVoicePlay.held, now: SLVoicePlay.sounding, name: SLVoicePlay.blocks().slice(-1)[0].name };
    }, ev);
    const names = l => l.filter(x => x[0]).map(x => x[1]);
    a = await chord([{ on: 57, vel: 100 }]);
    ok(J(a.l.map(x => x.slice(0, 4))) === J([[1, 45, 'root', 57], [1, 61, 'chord', null], [1, 64, 'chord', null], [1, 69, 'chord', null]]) || (names(a.l).length === 4 && names(a.l)[0] === 45 && a.l[0][2] === 'root' && a.l[0][3] === 57 && a.l.slice(1).every(x => x[2] === 'chord' && [9, 1, 4].includes(x[1] % 12))), 'an A: its chord, the A low and three notes around middle C: ' + J(names(a.l)) + ' ' + a.name);
    ok(a.name === 'A' && a.n === 4 && a.l.every(x => x[4] < 60 && x[4] > 24), 'four strings sound, each a part of the strength: ' + a.n + ' at ' + a.l[0][4]);
    const was = a.now; a = await chord([{ on: 62, vel: 100 }, { off: 57 }]); const first = a.l.findIndex(x => x[0]);
    ok(a.name === 'D' && first === 4 && a.l.slice(0, 4).every(x => !x[0]) && a.l.length === 8 && J(a.held) === '[62]' && a.now.slice(1).reduce((t, x, i) => t + Math.abs(x - was.slice(1)[i]), 0) <= 5, 'the next note, a D: the old chord goes, the new one comes, and the hand hardly moves: ' + J(was) + ' to ' + J(a.now));
    await p.click('#vp-four [data-v="on"]'); a = await chord([{ off: 62 }, { on: 59, vel: 90 }, { off: 59 }]);
    ok(a.name === 'Bm7' && a.l.filter(x => x[0]).length === 4 && !a.held.length && !a.now.length, '7ths: a B plays ' + a.name + ' ' + J(names(a.l)) + ', and nothing is left sounding'); await p.click('#vp-four [data-v="off"]');
    await p.evaluate(() => { App.switchTo('piano'); document.querySelector('#pn-chseg [data-pnch="triad"]').click(); }); a = await chord([{ on: 57, vel: 100 }, { off: 57 }]); await p.evaluate(() => { document.querySelector('#pn-chseg [data-pnch="off"]').click(); App.switchTo('vocal'); });
    ok(a.n === 4, 'the Piano page’s own Triads do not stack chords on a chord: ' + a.n);
    await tap(p, 'to', 'synth'); await p.evaluate(() => __wait(50)); await bytes(p, OUT); await q([{ on: 57, vel: 90 }]); a = await bytes(p, OUT); await q([{ off: 57 }]); t = await bytes(p, OUT);
    ok([144, 145, 146].every(c => a.filter(x => x.indexOf(c + ' ') === 0).length === 4) && a.every(x => / 90$/.test(x)) && t.length === 12 && /the MODX8\+ plays the whole chord, in A major\.$/.test(await text(p, '#vp-say')), 'on the MODX: four notes on each Part, as firmly as sung, and off again: ' + a.length + ' ' + t.length);
    await tap(p, 'to', 'fl'); await bytes(p, 'Default App Loopback (A)'); await q([{ on: 57, vel: 90 }, { off: 57 }]); a = await bytes(p, 'Default App Loopback (A)');
    ok(a.length === 8 && a.slice(0, 4).every(x => /^144 /.test(x)) && a.slice(4).every(x => /^128 /.test(x)) && /FL Studio gets the whole chord, in A major/.test(await text(p, '#vp-say')), 'in FL Studio: the same chord on channel 1: ' + J(a.slice(0, 4))); await tap(p, 'to', 'app');
    await p.evaluate(() => { App.store.set('fb.scale', 'minorPent'); App.emit('fb:set', { source: 'test', scale: 'minorPent' }); }); await p.evaluate(() => __wait(60)); a = await chord([{ on: 62, vel: 100 }, { off: 62 }]);
    await p.evaluate(() => App.scaleLock.set(true)); await p.evaluate(() => __wait(60)); t = await chord([{ on: 62, vel: 100 }, { off: 62 }]); await p.evaluate(() => { App.scaleLock.set(false); App.store.set('fb.scale', 'major'); App.emit('fb:set', { source: 'test', scale: 'major' }); }); await p.evaluate(() => __wait(60));
    ok(a.name === 'Dm' && names(t.l).every(x => [9, 2].includes(x % 12)) && names(t.l).length === 3, 'a scale of five notes borrows its chords from the key around it (' + a.name + '); with Scale Lock on only its own notes sound: ' + J(names(t.l)));
    a = await p.evaluate(async () => { SLVocal.pinStart(); await __till(() => SLVocal.pin() && SLVocal.pin().phase === 'play', 6000); SLVoicePlay.hear([{ on: 57, vel: 90 }]); await __wait(450); SLVoicePlay.hear([{ off: 57 }]); await __wait(60); SLVocal.pinStop(); const x = SLVocal.pin(); return x && x.result ? x.result.notes.map(n => n.m) : x; });
    ok(J(a) === '[57]', 'Play it in, hummed with chords on: the tune is what you hummed: ' + J(a));
    a = await p.evaluate(async () => {
      App.switchTo('quiz'); const Q = window.SLQuiz; let n = 0; for (const id of Q.levels()) { Q.start(id); await __wait(20); if (Q.q && Q.q.pcAnswer != null) { n = id; break; } } if (!n) return ['no such level'];
      SLVoicePlay.hear([{ on: 48 + Q.q.pcAnswer, vel: 90 }, { off: 48 + Q.q.pcAnswer }]); await __wait(60); const c = Q.cur; return [n, !!c.answered, JSON.stringify(c.right), c.wrong || c.missed || 0];
    });
    ok(a[1] && !a[3], 'an exercise that wants a note gets the hummed one, not its chord: ' + J(a)); await p.evaluate(() => App.switchTo('vocal')); await tap(p, 'on', 'notes');

    console.log('# a voice is no keyboard');
    await p.evaluate(() => { document.querySelector('#vp-notes [data-v="key"]').click(); App.switchTo('pads'); __peak = 0; }); await p.evaluate(() => __wait(600));
    a = await p.evaluate(async () => { const h = []; const k = [...document.querySelectorAll('#panel-pads .pd-pad')]; const mo = new MutationObserver(l => l.forEach(x => h.push(x.target.className))); k.forEach(x => mo.observe(x, { attributes: true })); SLVoicePlay.hear([{ on: 48, vel: 100 }]); await __wait(350); SLVoicePlay.hear([{ off: 48 }]); mo.disconnect(); return [k.length, h.length, __peak]; });
    ok(a[0] === 8 && a[1] === 0 && a[2] > .01, 'on the Pads page a sung note hits no pad, the piano still plays it: ' + J(a));
    a = await p.evaluate(async () => {
      App.switchTo('quiz'); const Q = window.SLQuiz; let n = 0;
      for (const id of Q.levels()) { Q.start(id); await __wait(20); const q = Q.q; if (q && q.kind === 'choice' && q.pcAnswer == null && q.choices.length <= 7) { n = id; break; } }
      if (!n) return ['no such level']; const before = !!Q.cur.answered; [60, 62, 64, 65, 67, 69, 71].forEach(m => SLVoicePlay.hear([{ on: m, vel: 90 }, { off: m }])); await __wait(60); const after = !!Q.cur.answered;
      App.emit('midi:note', { on: true, midi: 60, vel: 90, chan: 0, port: 'Keys', portId: 'k' }); await __wait(60); return [n, before, after, !!Q.cur.answered];
    });
    ok(a.length === 4 && !a[1] && !a[2] && a[3], 'in Exercises it picks no answer by its key, a real key does: ' + J(a));
    await p.context().close();
  })(), (async () => {
    console.log('# no cable, a phone, an iPad, no audio thread');
    let p = await open({ seed: { 'vx.hp': { default: true, plays: true }, 'vx.vpTo': 'fl' } }), a; await tap(p, 'on', 'notes'); await p.evaluate(() => __till(() => SLVocal.listening, 5000));
    a = await text(p, '#vp-fl'); ok(/^One small free program links soundLAB and FL Studio:/.test(a) && /loopMIDI/.test(a) && /MIDI settings/.test(a) && await text(p, '#vp-say') === null && await p.evaluate(() => document.querySelector('#vp-fl a').href) === 'https://www.tobias-erichsen.de/software/loopmidi.html', 'no loop port: two steps, with the link: ' + a);
    a = await p.evaluate(async () => { const o = { id: 'out-l', name: 'loopMIDI Port', state: 'connected', send() {} }; __access.outputs.set(o.id, o); if (__access.onstatechange) __access.onstatechange({ port: o }); await __wait(200); return [document.getElementById('vp-fl').hidden, document.getElementById('vp-say').textContent]; });
    ok(a[0] && /FL Studio gets the notes/.test(a[1]), 'the port appears: the steps are gone by themselves: ' + J(a)); await p.context().close();
    for (const d of [['a phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36' }], ['an iPad', { viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' }]]) {
      p = await open({ context: d[1], seed: { 'vx.hp': { default: true, plays: true }, 'vx.vpTo': 'fl' } }); await tap(p, 'on', 'notes'); await p.evaluate(() => __till(() => SLVocal.listening, 5000)); await p.click('#vp-mored summary');
      a = await p.evaluate(() => { const W = innerWidth, l = [...document.querySelectorAll('#vx-vp button, #vx-vp input')].filter(e => e.getClientRects().length).map(e => e.getBoundingClientRect()); return [document.documentElement.scrollWidth - W, l.length, l.every(r => r.left >= 0 && r.right <= W), Math.min(...l.map(r => r.height)), document.querySelector('#vp-to [data-v="fl"]').hidden, SLVoicePlay.to]; });
      ok(a[0] <= 0 && a[2] && a[4] && a[5] === 'app', d[0] + ': everything fits, and FL Studio, which is on a computer, is not offered: ' + J(a));
      await p.evaluate(() => App.switchTo('piano')); await p.evaluate(() => __wait(150)); a = await p.evaluate(() => { const r = document.getElementById('vp-chip').getBoundingClientRect(); return [document.documentElement.scrollWidth - innerWidth, r.width > 20 && r.right <= innerWidth, Math.round(document.querySelector('.topbar').getBoundingClientRect().height)]; });
      ok(a[0] <= 0 && a[1], 'and the mark fits its top bar: ' + J(a)); await p.context().close();
    }
    p = await open({ noworklet: true, seed: { 'vx.hp': { default: true } } }); await tap(p, 'on', 'notes'); await p.evaluate(() => __till(() => /cannot do it/.test(document.getElementById('vp-say').textContent), 4000));
    ok(/^This browser cannot do it/.test(await text(p, '#vp-say') || '') && !(await p.evaluate(() => SLVoicePlay.on)), 'without the audio thread it says so and stays off: ' + await text(p, '#vp-say')); await p.context().close();
  })()]);
  ok(!errs.length, 'no page errors: ' + J(errs.slice(0, 3)));
  await b.close(); fs.rmSync(path.dirname(wav), { recursive: true, force: true });
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAILED TO RUN', e); process.exit(1); });
