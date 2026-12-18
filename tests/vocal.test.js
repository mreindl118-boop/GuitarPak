// Voice page (js/vocal.js) against Chromium's fake audio device: nothing
// opens until Start listening; the pitch tap runs and frames arrive; side
// pick (Left / Right / Both); a free take records PCM, gets a score card and
// a WAV; a scale take carries 9 targets in the take's clock; Hear myself is
// connected to the master ONLY while On (and starts Off on each visit);
// leaving the page releases the input; the Train group shows the Voice pill.
const { chromium } = require('playwright');
const env = require('./env');
let fails = 0;
function ok(c, msg) { if (c) console.log('  PASS', msg); else { fails++; console.log('  FAIL', msg); } }
const wait = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch({
    executablePath: env.CHROMIUM,
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required']
  });
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } });
  await ctx.addInitScript(() => {
    ['help.seen', 'help.done', 'qz.landed'].forEach(k => localStorage.setItem('guitarlab.' + k, 'true'));
    window.__gum = 0;
    const md = navigator.mediaDevices, gum = md.getUserMedia.bind(md);
    md.getUserMedia = c => { window.__gum++; return gum(c); };
  });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e)));
  await page.goto(env.URL);
  await page.waitForFunction(() => window.App && window.SLVocal);

  console.log('# nav + nothing opens by itself');
  await page.evaluate(() => App.switchTo('vocal'));
  await wait(300);
  const nav = await page.evaluate(() => ({
    pill: [...document.querySelectorAll('#subnav .subtab')].map(b => b.textContent.trim()),
    shown: !document.getElementById('panel-vocal').hidden && document.getElementById('panel-vocal').classList.contains('active'),
    gum: window.__gum, listening: SLVocal.listening
  }));
  ok(nav.pill.includes('Voice'), 'Train group shows a Voice pill: ' + nav.pill.join(' / '));
  ok(nav.gum === 0 && !nav.listening, 'no input opened just by showing the page');
  ok(await page.evaluate(() => !!document.querySelector('#vx-graph') && /score shows here/.test(document.getElementById('vx-card').textContent)), 'graph + empty score card rendered');

  console.log('# start listening');
  await page.click('#vx-listen');
  await page.waitForFunction(() => SLVocal.listening, null, { timeout: 5000 });
  await wait(800);
  const L = await page.evaluate(() => ({ g: !!SLVocal.graph, side: SLVocal.sidetone(), btn: document.querySelector('#vx-listen span').textContent, held: App.audioIn._t().holds }));
  ok(L.g && L.btn === 'Stop listening', 'listening, graph built');
  ok(L.held.includes('vocal'), 'holds the shared input as "vocal": ' + L.held.join(','));
  ok(!L.side, 'Hear myself is Off at start');

  console.log('# side pick');
  await page.click('#vx-ch [data-v="left"]');
  ok(await page.evaluate(() => App.store.get('vx.ch') === 'left' && document.querySelector('#vx-ch [data-v="left"]').classList.contains('active')), 'Left stored + shown');
  await page.click('#vx-ch [data-v="right"]');

  console.log('# hear myself: headphones only');
  await page.click('#vx-st [data-v="on"]');
  const Q = await page.evaluate(() => ({ shown: !document.getElementById('vx-hp').hidden, text: document.getElementById('vx-hpq').textContent, side: SLVocal.sidetone(),
    off: document.querySelector('#vx-st [data-v="off"]').classList.contains('active') }));
  ok(Q.shown && /Headphones on\?/.test(Q.text) && !Q.side && Q.off, 'first On asks "Headphones on?" and stays Off until answered');
  await page.click('#vx-hp [data-hp="no"]');
  ok(await page.evaluate(() => document.getElementById('vx-hp').hidden && !SLVocal.sidetone()), '"Not now" leaves it Off');
  await page.click('#vx-st [data-v="on"]');
  await page.click('#vx-hp [data-hp="yes"]');
  ok(await page.evaluate(() => SLVocal.sidetone()), 'On connects the sidetone');
  ok(await page.evaluate(() => { const h = App.store.get('vx.hp'); return !!h && !!h[App.store.get('audio.outId', '') || 'default']; }), 'the yes is remembered for this output');
  ok(await page.evaluate(() => /ms<\/b> of delay/.test(document.getElementById('vx-lat').innerHTML) && /MIX/.test(document.getElementById('vx-lat').textContent)), 'delay readout + MIX knob hint');
  await page.click('#vx-st [data-v="off"]');
  ok(await page.evaluate(() => !SLVocal.sidetone()), 'Off disconnects it');

  console.log('# free take');
  await page.click('#vx-mode [data-v="free"]');
  await page.click('#vx-rec');
  ok(await page.evaluate(() => SLVocal.recording && document.querySelector('#vx-rec span').textContent === 'Stop'), 'recording, button says Stop');
  await wait(1500);
  await page.click('#vx-rec');
  await wait(100);
  const T = await page.evaluate(async () => {
    const t = SLVocal.takes[0], w = SLVocal.wav();
    return { n: SLVocal.takes.length, secs: t && t.pcm.length / t.sr, frames: t && t.frames.length, card: !!SLVocal.card, tip: SLVocal.card && SLVocal.card.tip,
      wav: w && w.size, wavHead: w && String.fromCharCode(...new Uint8Array(await w.slice(0, 4).arrayBuffer())),
      rows: document.querySelectorAll('#vx-card .vx-stat').length, takes: document.querySelectorAll('.vx-take').length,
      playOn: !document.getElementById('vx-play').disabled, hist: (App.store.get('vx.hist') || []).length };
  });
  ok(T.n === 1 && T.secs > 1 && T.secs < 2.5, 'one take of ' + (T.secs || 0).toFixed(2) + ' s');
  ok(T.frames > 30, 'pitch frames captured: ' + T.frames);
  ok(T.card && T.rows >= 10 && T.tip, 'score card with ' + T.rows + ' rows; tip: ' + T.tip);
  ok(T.wavHead === 'RIFF' && T.wav > 44, 'WAV ' + T.wav + ' bytes');
  ok(T.takes === 1 && T.playOn && T.hist === 1, 'take listed, Play enabled, score saved to history');

  console.log('# play + keep + delete');
  await page.click('.vx-take [data-act="keep"]');
  ok(await page.evaluate(() => SLVocal.takes[0].kept), 'keep');
  await page.click('#vx-play');
  await wait(150);
  ok(await page.evaluate(() => /Stop/.test(document.getElementById('vx-play').textContent)), 'Play take -> Stop');
  await page.click('#vx-play');

  console.log('# scale targets');
  const S = await page.evaluate(() => {
    App.store.set('fb.root', 0); App.store.set('fb.scale', 'major'); App.store.set('vx.oct', 3); App.store.set('met.bpm', 120);
    const t = SLVocal.targets('scale');
    return { midis: t.list.map(n => n.midi), lead: t.lead, first: t.list[0].t, beat: t.beat };
  });
  ok(S.midis.join(' ') === '48 50 52 53 55 53 52 50 48', 'C major from C3, 1-5-1: ' + S.midis.join(' '));
  ok(Math.abs(S.lead - 2) < 1e-6 && Math.abs(S.first - 2) < 1e-6, 'one-bar count-in at 120 bpm = 2 s');
  await page.click('#vx-mode [data-v="scale"]');
  await page.click('#vx-rec');
  await wait(600);
  await page.click('#vx-rec');
  await wait(100);
  const S2 = await page.evaluate(() => ({ n: SLVocal.takes.length, tg: SLVocal.takes[0].targets.length, t0: SLVocal.takes[0].targets[0].t, missed: SLVocal.card.missed }));
  ok(S2.n === 2 && S2.tg === 9 && S2.t0 > 1.9 && S2.t0 < 2.4, 'scale take has 9 targets, first at ' + S2.t0.toFixed(2) + ' s');
  ok(S2.missed === 9, 'stopped early: all 9 counted as not sung');
  await page.click('.vx-take:not(.sel) [data-act="sel"]').catch(() => {});
  await page.evaluate(() => { const id = SLVocal.takes[0].id; document.querySelector('.vx-take[data-id="' + id + '"] [data-act="del"]').click(); });
  ok(await page.evaluate(() => SLVocal.takes.length === 1), 'delete');

  console.log('# the key: signature on the page (the context bar\'s key)');
  const K = await page.evaluate(() => {
    const out = [];
    [[2, 'major', 2], [5, 'major', -1], [9, 'mixolydian', 2], [4, 'aeolian', 1], [0, 'minorPent', -3], [6, 'major', -6]].forEach(([r, sc, n]) => {
      App.store.set('fb.root', r); App.store.set('fb.scale', sc);
      out.push(r + ' ' + sc + ': ' + SLVocal.keySig() + (SLVocal.keySig() === n ? '' : ' (want ' + n + ')'));
    });
    App.store.set('fb.root', 2); App.store.set('fb.scale', 'major'); App.emit('fb:set', { source: 'test', root: 2, scale: 'major' });
    return out;
  });
  ok(K.every(k => !/want/.test(k)), 'key signatures: ' + K.join(', '));
  await wait(100);
  const KD = await page.evaluate(() => {
    const door = document.getElementById('vx-key');
    const sharps = [...door.querySelectorAll('.qz-mu')].filter(t => t.textContent === '\uE262').length;
    return { link: door.hasAttribute('data-keylink'), text: door.textContent, sharps: sharps, staff: !!door.querySelector('svg.qz-staff') };
  });
  ok(KD.link && /D major/.test(KD.text) && /2 ♯/.test(KD.text), 'the header door names the key: ' + KD.text.trim());
  ok(KD.staff && KD.sharps === 2, 'the staff shows the key signature: ' + KD.sharps + ' sharps');
  await page.click('#vx-key');
  ok(await page.evaluate(() => document.documentElement.classList.contains('ctx-open')), 'the door opens THE key picker (no picker of its own)');
  await page.evaluate(() => App.ctx && App.ctx(false));

  console.log('# feedback options');
  await page.evaluate(() => { document.getElementById('vx-fbd').open = true; document.getElementById('vx-atd').open = true; });
  await page.click('#vx-tol [data-v="10"]');
  await page.click('#vx-names [data-v="degree"]');
  const F1 = await page.evaluate(() => ({ tol: App.store.get('vx.tol'), d: [SLVocal.label(62), SLVocal.label(66), SLVocal.label(65)] }));
  await page.click('#vx-names [data-v="solfege"]');
  const F2 = await page.evaluate(() => [SLVocal.label(62), SLVocal.label(69)]);
  await page.click('#vx-names [data-v="note"]');
  const F3 = await page.evaluate(() => [SLVocal.label(61), SLVocal.label(66)]);
  ok(F1.tol === 10, 'in tune within ±10 c stored');
  ok(F1.d.join(' ') === '1 3 ♭3' && F2.join(' ') === 'Do Sol' && F3.join(' ') === 'C♯4 F♯4', 'notes as degrees (' + F1.d.join(' ') + '), Do Re Mi (' + F2.join(' ') + '), letters spelled for D major (' + F3.join(' ') + ')');

  console.log('# readouts: held notes + tone');
  await page.click('#vx-graph'); // back to live (the graph showed the last take)
  const R = await page.evaluate(() => {
    const t0 = App.getAudio().currentTime - 2, fr = [], tone = { cpp: 25, h1h2: 6, ring: -15, centroid: 900 };
    for (let i = 0; i < 50; i++) fr.push({ t: t0 + i * 0.01, midi: 62.04, clarity: 0.97, rms: 0.05, peak: 0.2, tone });
    for (let i = 0; i < 10; i++) fr.push({ t: t0 + 0.5 + i * 0.01, midi: NaN, clarity: 0, rms: 0.0005, peak: 0 });
    for (let i = 0; i < 50; i++) fr.push({ t: t0 + 0.6 + i * 0.01, midi: 65.6, clarity: 0.97, rms: 0.05, peak: 0.2, tone });
    fr.push({ t: t0 + 1.11, midi: NaN, clarity: 0, rms: 0.0005, peak: 0 });
    SLVocal.feed(fr);
    SLVocal.paintNow();
    return { strip: SLVocal.strip().slice(-2), chips: [...document.querySelectorAll('#vx-tone .vx-chip')].map(c => c.textContent),
      notes: [...document.querySelectorAll('#vx-strip .vx-n')].slice(-2).map(n => n.textContent + ':' + n.className) };
  });
  ok(R.strip.length === 2 && R.strip[0].midi === 62 && R.strip[0].cents === 4 && R.strip[1].midi === 66 && R.strip[1].cents === -40, 'the note strip: D4 +4 c, F#4 -40 c');
  ok(/D4/.test(R.notes[0]) && /good/.test(R.notes[0]) && /F♯4/.test(R.notes[1]) && /bad/.test(R.notes[1]), 'shown with ±10 c colors: ' + R.notes.join(' | '));
  ok(R.chips.join(',') === 'Clear,Balanced,Some ring,Warm', 'tone chips: ' + R.chips.join(', '));

  console.log('# squeal guard (Hear myself)');
  await page.click('#vx-st [data-v="on"]');
  ok(await page.evaluate(() => SLVocal.sidetone() && document.getElementById('vx-hp').hidden), 'the remembered "headphones" answer: On at once');
  const SQ = await page.evaluate(() => {
    const t = App.getAudio().currentTime, hot = new Float32Array(2048).fill(0.99);
    SLVocal.feed([{ t: t, midi: 81, clarity: 0.995, rms: 0.7, peak: 0.99 }]);
    for (let i = 0; i < 8; i++) SLVocal.guard(hot);
    return { side: SLVocal.sidetone(), msg: document.getElementById('vx-status').textContent, off: document.querySelector('#vx-st [data-v="off"]').classList.contains('active') };
  });
  ok(!SQ.side && SQ.off && /squeal/.test(SQ.msg), 'a pure tone clipping for ~0.25 s cuts Hear myself: ' + SQ.msg);

  console.log('# auto-tune: a take');
  const TT = await page.evaluate(() => {
    const tk = SLVocal.takes[0], t = SLVocal.tuned(tk.id);
    return { len: t.pcm.length === tk.pcm.length, plan: t.plan.length === tk.frames.length, opts: SLVocal.tuneOpts() };
  });
  ok(TT.len && TT.plan, 'the take tuned: same length, one correction per pitch frame');
  ok(TT.opts.mask.filter(Boolean).length === 7 && TT.opts.mask[1] && TT.opts.mask[6] && !TT.opts.mask[0], 'tunes to D major by default (C# and F#, no C)');
  await page.click('#vx-playt');
  await wait(150);
  ok(await page.evaluate(() => /Stop/.test(document.getElementById('vx-playt').textContent)), 'Play take tuned -> Stop');
  await page.click('#vx-playt');
  await page.evaluate(() => { const el = document.getElementById('vx-atspeed'); el.value = 120; el.dispatchEvent(new Event('input')); });
  ok(await page.evaluate(() => App.store.get('vx.atSpeed') === 120 && SLVocal.takes.every(t => !t.tuned) && /natural/.test(document.getElementById('vx-atspeedv').textContent)), 'speed 120 ms = "natural"; a new setting re-tunes the take');

  console.log('# auto-tune: live (AudioWorklet)');
  const OW = await page.evaluate(async () => {
    const sr = 48000, n = sr * 1.5, oc = new OfflineAudioContext(1, n, sr);
    for (const u of ['js/pitch-detector.js', 'js/voice-dsp.js', 'js/voice-tune.js', 'js/voice-tune-worklet.js']) await oc.audioWorklet.addModule(u);
    const b = oc.createBuffer(1, n, sr), d = b.getChannelData(0);
    let ph = 0;
    for (let i = 0; i < n; i++) { ph += 2 * Math.PI * 440 * Math.pow(2, (57.4 - 69) / 12) / sr; let v = 0; for (let h = 1; h <= 10; h++) v += Math.pow(h, -1.3) * Math.sin(h * ph); d[i] = 0.2 * v; }
    const src = oc.createBufferSource(); src.buffer = b;
    const node = new AudioWorkletNode(oc, 'sl-voice-tune', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 1, channelCountMode: 'explicit',
      processorOptions: { mask: SLVoiceTune.allowed(9, [0, 2, 4, 5, 7, 9, 11]), speed: 0, amount: 1 } });
    src.connect(node); node.connect(oc.destination); src.start();
    const y = (await oc.startRendering()).getChannelData(0);
    const o = { minFrequency: 65, maxFrequency: 1100 };
    return { inp: SLPitchDetector.detect(d.subarray(sr, sr + 4096), sr, o).midiFloat, out: SLPitchDetector.detect(y.subarray(sr, sr + 4096), sr, o).midiFloat };
  });
  ok(Math.abs(OW.inp - 57.4) < 0.03 && Math.abs(OW.out - 57) < 0.05, 'the worklet tunes A3 +40 c to ' + (OW.out - 57 >= 0 ? '+' : '') + Math.round((OW.out - 57) * 100) + ' c (in A major, offline render)');
  await page.click('#vx-st [data-v="on"]');
  await page.click('#vx-atlive [data-v="on"]');
  await page.waitForFunction(() => SLVocal.liveTune().on || SLVocal.liveTune().fail, null, { timeout: 5000 }).catch(() => {});
  await wait(700);
  const LT = await page.evaluate(() => ({ lt: SLVocal.liveTune(), lat: document.getElementById('vx-lat').textContent, note: document.getElementById('vx-atnote').textContent }));
  ok(LT.lt.on && !LT.lt.fail, 'Tune what I hear: the tuner sits in Hear myself' + (LT.lt.fail ? ' (' + LT.lt.fail + ')' : ''));
  ok(LT.lt.info && isFinite(LT.lt.info.latency) && LT.lt.info.latency < 0.05 && /with auto-tune/.test(LT.lat), 'its delay is reported (' + (LT.lt.info ? Math.round(LT.lt.info.latency * 1000) : '?') + ' ms) and added to the readout');
  await page.click('#vx-atlive [data-v="off"]');
  ok(await page.evaluate(() => !SLVocal.liveTune().on && SLVocal.sidetone()), 'Off takes the tuner out, Hear myself stays on');
  await page.click('#vx-st [data-v="off"]');

  console.log('# 2.6.3: key changes on the Voice page');
  const KC = await page.evaluate(async () => {
    const tick = () => new Promise(r => setTimeout(r, 40));
    const np = App.nowPlaying, real = { songKey: np.songKey, keyParts: np.keyParts };
    const setKey = (root, scale, source) => { App.store.set('fb.root', root); App.store.set('fb.scale', scale); App.emit('fb:set', { source, root, scale }); };
    let song = { song: 'sp:1', part: null };
    np.songKey = () => song; np.keyParts = () => null;
    setKey(2, 'major', 'spotify'); await tick();
    const n0 = SLVocal.keyLog().length;
    // a change inside the same song (heard): flagged, logged once, a divider on the strip
    song = { song: 'sp:1', part: { t: 61, why: 'heard' } };
    setKey(3, 'major', 'spotify'); App.emit('fb:scale', { root: 3, scale: 'major' }); await tick();
    const flag = SLVocal.kc(), log = SLVocal.keyLog(), strip = SLVocal.strip();
    // a new song is no key change
    song = { song: 'sp:2', part: null };
    setKey(7, 'major', 'spotify'); await tick();
    const flag2 = SLVocal.kc();
    // the count-in from the song's known parts (Key changes too)
    const parts = pos => ({ song: 'sp:2', pos, playing: true, parts: [{ t: 0, root: 7, scale: 'major', name: 'G major' }, { t: 52, root: 9, scale: 'major', name: 'A major' }] });
    np.keyParts = () => parts(40); const cd1 = SLVocal.kc();
    np.keyParts = () => parts(49.4); const cd2 = SLVocal.kc();
    np.keyParts = () => parts(10); const cd3 = SLVocal.kc();
    np.keyParts = () => Object.assign(parts(40), { playing: false }); const cd4 = SLVocal.kc();
    np.songKey = real.songKey; np.keyParts = real.keyParts;
    SLVocal.draw();
    return { n0, flag, last: log[log.length - 1], nlog: log.length, strip: strip[strip.length - 1], flag2, cd1, cd2, cd3, cd4 };
  });
  ok(!KC.flag.hidden && KC.flag.text === 'Key change D major → E♭ major up a half step' && /now/.test(KC.flag.cls), 'a key change inside the song is flagged: ' + KC.flag.text);
  ok(KC.nlog === KC.n0 + 1 && KC.last.root === 3 && KC.last.scale === 'major', 'one move = one entry in the key log (fb:set + fb:scale): ' + JSON.stringify(KC.last));
  ok(KC.strip && KC.strip.kc && KC.strip.name === 'E♭ major', 'the note strip gets a divider: → ' + (KC.strip && KC.strip.name));
  ok(KC.flag2.hidden, 'a new song is no key change: no flag');
  ok(!KC.cd1.hidden && KC.cd1.text === 'Key change in 0:12 → A major up a whole step' && /next/.test(KC.cd1.cls), 'the count-in from 30 s ahead: ' + KC.cd1.text);
  ok(KC.cd2.text === 'Key change in 3 → A major up a whole step' && /soon/.test(KC.cd2.cls), 'the last 5 s count down: ' + KC.cd2.text);
  ok(KC.cd3.hidden && KC.cd4.hidden, 'nothing further than 30 s ahead, nothing while paused');

  console.log('# 2.6.3: a take across a key change');
  const setKeyNow = (root, scale) => page.evaluate(async ([root, scale]) => {
    App.store.set('fb.root', root); App.store.set('fb.scale', scale); App.emit('fb:set', { source: 'user', root, scale });
    await new Promise(r => setTimeout(r, 40));
  }, [root, scale]);
  const sing = (midi, back, n) => page.evaluate(([midi, back, n]) => {
    const t0 = App.getAudio().currentTime - back, fr = [];
    // as loud as a voice on the mic (the fake device's own beeps set the loudness gate)
    for (let i = 0; i < n; i++) fr.push({ t: t0 + i * 0.01, midi: midi + 0.03 * Math.sin(i / 3), clarity: 0.97, rms: 0.3, peak: 0.5 });
    fr.push({ t: t0 + n * 0.01 + 0.15, midi: NaN, clarity: 0, rms: 0.0005, peak: 0 });
    SLVocal.feed(fr);
  }, [midi, back, n]);
  // the fake device beeps into the input: hold its blocks while the test sings, so the
  // frames below are the only ones in their time range (the take has started by then)
  const pauseInput = () => page.evaluate(() => { const p = SLVocal.graph.proc; window.__vxBlock = p.onaudioprocess; p.onaudioprocess = null; });
  const resumeInput = () => page.evaluate(() => { const p = SLVocal.graph && SLVocal.graph.proc; if (p && window.__vxBlock) p.onaudioprocess = window.__vxBlock; });
  await setKeyNow(2, 'major');
  await page.click('#vx-mode [data-v="free"]');
  await page.click('#vx-rec');
  await wait(400);
  await pauseInput();
  await wait(700);
  await sing(66.05, 0.6, 40);      // F#4 in D major
  await setKeyNow(3, 'major');     // E-flat major
  await wait(700);
  await sing(66.05, 0.6, 40);      // F#4 again: off the key now
  await page.click('#vx-rec');
  await resumeInput();
  await wait(150);
  const XT = await page.evaluate(() => {
    const tk = SLVocal.takes[0], c = tk.card, tn = SLVocal.tuned(tk.id);
    const notes = c.perNote.filter(n => n.sungMidi === 66);
    const tgt = t => { let v = null; tk.frames.forEach((f, i) => { if (v === null && f.t >= t && Math.abs(f.midi - 66.05) < 0.1) v = tn.plan[i].target; }); return v; };
    return { keys: tk.keys, key: c.key, offKey: c.offKey, notes: notes.map(n => n.inKey), t1: notes[0] ? tgt(notes[0].t + 0.1) : null, t2: notes[1] ? tgt(notes[1].t + 0.1) : null,
      strip: [...document.querySelectorAll('#vx-strip .vx-n')].map(n => n.textContent), head: document.getElementById('vx-cardh').textContent };
  });
  ok(XT.keys.length === 2 && XT.keys[0].root === 2 && XT.keys[1].root === 3 && XT.keys[1].t > 0.5, 'the take keeps the key of each moment: D, then E♭ from ' + (XT.keys[1] ? XT.keys[1].t.toFixed(2) : '?') + ' s');
  ok(XT.key && XT.notes.length === 2 && XT.notes[0] === true && XT.notes[1] === false && XT.offKey >= 1, 'scored in the key of each moment: F♯ in D major, off the key in E♭ major (' + XT.notes.join(', ') + ')');
  ok(XT.t1 === 66 && (XT.t2 === 65 || XT.t2 === 67), 'tuned in the key of each moment: F♯ stays F♯, then goes to ' + XT.t2);
  ok(XT.strip.includes('→ E♭ major') && XT.strip.some(t => /off key/.test(t)), 'the strip: a divider + "off key": ' + XT.strip.join(' | '));
  ok(XT.head === 'Your take', 'after the take, the card shows the take: ' + XT.head);

  console.log('# 2.6.3: the score card updates live, measured against the key');
  await page.click('#vx-graph');   // back to live
  await setKeyNow(2, 'major');
  await pauseInput();
  await wait(2600);                // the notes below are sung after the key change (their times are 2.4 s back)
  const LV = await page.evaluate(() => {
    const t0 = App.getAudio().currentTime - 2.4, fr = [];
    const hold = (m, a, n) => { for (let i = 0; i < n; i++) fr.push({ t: t0 + a + i * 0.01, midi: m + 0.02 * Math.sin(i / 3), clarity: 0.97, rms: 0.3, peak: 0.5 }); };
    const gap = a => fr.push({ t: t0 + a, midi: NaN, clarity: 0, rms: 0.0005, peak: 0 });
    hold(62.02, 0, 50); gap(0.62); hold(66.02, 0.8, 50); gap(1.42); hold(60.2, 1.6, 76);   // D4, F#4, then C4 +20 c (off the key), still held
    SLVocal.feed(fr);
    SLVocal.paintNow();
    const read = { cents: document.getElementById('vx-cents').textContent, hint: document.getElementById('vx-hint').textContent };
    const c = SLVocal.live(), v = SLVocal.view(), h = document.getElementById('vx-cardh');
    const rows = [...document.querySelectorAll('#vx-card .vx-stat')];
    return { read, head: h.textContent, live: v.live, cls: h.className, key: c && c.key, offKey: c && c.offKey,
      notes: c ? c.perNote.filter(n => [62, 66, 60].includes(n.sungMidi)).map(n => n.sungMidi + ':' + n.inKey).slice(-3) : [],
      rows: rows.length, notesRow: (rows.find(r => /^Notes/.test(r.textContent)) || {}).textContent || '' };
  });
  ok(/^-80 ¢ from C♯4$/.test(LV.read.cents) && /Not in the key: go to C♯4/.test(LV.read.hint), 'the readout: C4 +20 ¢ in D major = ' + LV.read.cents + ' · ' + LV.read.hint);
  ok(LV.live && LV.head === 'Live: last 30 seconds' && /live/.test(LV.cls) && LV.rows >= 10, 'listening: the card is live (' + LV.head + ', ' + LV.rows + ' rows)');
  ok(LV.key && LV.notes.join() === '62:true,66:true,60:false' && LV.offKey >= 1 && /off the key/.test(LV.notesRow), 'measured against D major: ' + LV.notes.join(' ') + ' · ' + LV.notesRow);
  const LV2 = await page.evaluate(() => {
    document.querySelector('#vx-against [data-v="any"]').click();
    const c = SLVocal.live();
    const r = { stored: App.store.get('vx.against'), key: c && c.key, offKey: c && c.offKey, takeKey: SLVocal.takes[0].card.key };
    document.querySelector('#vx-against [data-v="key"]').click();
    r.back = SLVocal.takes[0].card.key;
    return r;
  });
  ok(LV2.stored === 'any' && LV2.key === false && LV2.offKey === 0 && LV2.takeKey === false && LV2.back === true, 'Measure against: Any note = no key in the live card, and the takes are scored again');
  await resumeInput();
  await page.click('#vx-rec');
  await wait(900);
  await sing(64.03, 0.6, 40);
  const RV2 = await page.evaluate(() => { const c = SLVocal.live(); return { head: document.getElementById('vx-cardh').textContent, notes: c && c.notes, rows: document.querySelectorAll('#vx-card .vx-stat').length }; });
  await page.click('#vx-rec');
  ok(RV2.head === 'Live: this take so far' && RV2.notes >= 1 && RV2.rows >= 10, 'recording: the card is the take so far (' + RV2.head + ', ' + RV2.notes + ' note)');

  console.log('# leaving releases everything');
  await page.click('#vx-st [data-v="on"]');
  await page.evaluate(() => App.switchTo('tuner'));
  await wait(300);
  const H = await page.evaluate(() => ({ l: SLVocal.listening, holds: App.audioIn._t().holds, side: SLVocal.sidetone(), stream: !!App.audioIn._t().stream }));
  ok(!H.l && !H.holds.includes('vocal') && !H.side && !H.stream, 'page left: not listening, input released, no sidetone');
  await page.evaluate(() => App.switchTo('vocal'));
  await wait(200);
  ok(await page.evaluate(() => document.querySelector('#vx-st [data-v="off"]').classList.contains('active') && !SLVocal.listening), 'back on the page: Hear myself Off, not listening');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await browser.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
