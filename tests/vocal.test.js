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
    pill: [...document.querySelectorAll('#subnav .subtab')].map(b => b.textContent.trim()), strip: document.getElementById('subnav').hidden,
    tab: ((document.querySelector('#tabbar .tabbar-btn.active') || {}).textContent || '').trim(),
    shown: !document.getElementById('panel-vocal').hidden && document.getElementById('panel-vocal').classList.contains('active'),
    gum: window.__gum, listening: SLVocal.listening
  }));
  ok(nav.tab === 'Voice' && nav.strip && nav.pill.length === 0, 'Voice is a section of its own (3.0), one page with no buttons under it: ' + nav.tab + ' / ' + nav.pill.join(' / '));
  ok(nav.gum === 0 && !nav.listening, 'no input opened just by showing the page');
  ok(await page.evaluate(() => !!document.querySelector('#vx-graph') && /score shows here/.test(document.getElementById('vx-card').textContent)), 'graph + empty score card rendered');
  // 3.0: with nothing stored the app's key is A minor pentatonic; the Voice page fell back to "major" and showed A major, 3 sharps
  const K0 = await page.evaluate(() => ({ stored: App.store.get('fb.scale', null), chip: document.getElementById('ctx-key').textContent, name: document.getElementById('vx-keyname').textContent, sig: SLVocal.keySig(), sigt: document.getElementById('vx-sig').textContent }));
  ok(K0.stored == null && /minor pent/i.test(K0.chip) && /minor pent/i.test(K0.name) && K0.sig === 0 && /no sharps or flats/.test(K0.sigt), 'a fresh install: the Voice page shows the app\'s own key (A minor pentatonic, no sharps or flats), the same as the key chip: ' + JSON.stringify(K0));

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

  console.log('# 2.8.6: Hear myself has a sound engine of its own + the crackle guard');
  await page.waitForFunction(() => SLVocal.hearMyself() && SLVocal.hearMyself().ready, null, { timeout: 5000 }).catch(() => {});
  const HM = await page.evaluate(() => {
    const h = SLVocal.hearMyself(), tr = App.audioIn._t().stream.getAudioTracks()[0].getSettings();
    return h && { ready: h.ready, smooth: h.smooth, own: h.ctx !== App.getAudio(), rate: h.rate, trackRate: tr.sampleRate, hint: h.hint, state: h.state, room: h.room,
      lat: document.getElementById('vx-lat').textContent };
  });
  ok(HM && HM.ready && HM.own && HM.state === 'running', 'its own AudioContext, running (not the app\'s shared one)');
  ok(HM && HM.smooth && /Crackle guard: on/.test(HM.lat), 'the crackle guard sits in it and says so: ' + (HM && HM.lat.replace(/^.*(Crackle guard[^.]*\.).*$/, '$1')));
  ok(HM && HM.rate === HM.trackRate && HM.hint === 'interactive', 'at the input\'s own rate (' + (HM && HM.rate) + ' Hz, no resampling on the way in), the usual buffer first');
  ok(HM && HM.room, 'Room 15 (the default) runs the room');
  const LAG = await page.evaluate(() => {
    const a = App.getAudio(), h = SLVocal.hearMyself(), tr = App.audioIn._t().stream.getAudioTracks()[0].getSettings(), inl = tr.latency || 0;
    return { lag: SLVocal.latency(), main: (a.baseLatency || 0) + (a.outputLatency || 0) + inl,
      side: SLVocal.sideDelay(), own: (h.ctx.baseLatency || 0) + (h.ctx.outputLatency || 0) + inl + 128 / h.ctx.sampleRate };
  });
  ok(Math.abs(LAG.lag - LAG.main) < 1e-9, 'a take is still judged with the app\'s own round trip (' + Math.round(LAG.lag * 1000) + ' ms): the notes and clicks come from there');
  ok(Math.abs(LAG.side - LAG.own) < 1e-9, 'the delay readout is Hear myself\'s own (' + Math.round(LAG.side * 1000) + ' ms, guard look-ahead included)');
  await page.evaluate(() => { const r = document.getElementById('vx-stverb'); r.value = 0; r.dispatchEvent(new Event('input')); });
  await wait(700);
  ok(await page.evaluate(() => !SLVocal.hearMyself().room), 'Room 0 takes the room out of the chain');
  await page.evaluate(() => { const r = document.getElementById('vx-stverb'); r.value = 15; r.dispatchEvent(new Event('input')); });
  ok(await page.evaluate(() => SLVocal.hearMyself().room), 'Room 15 puts it back');
  const GAP = await page.evaluate(() => {
    SLVocal.stTest.mute();                        // only the reports below (the fake input beeps a clipping square wave)
    SLVocal.stTest.age(5);                        // past the start (its first gaps are not counted)
    const h0 = SLVocal.hearMyself();
    SLVocal.stTest.heard({ holes: h0.seen, peak: 0.3 }); SLVocal.stTest.heard({ holes: h0.seen + 2, peak: 0.3 });   // the worklet's running count
    SLVocal.stTest.tick();
    const t1 = document.getElementById('vx-lat').textContent;
    SLVocal.stTest.clip(); SLVocal.stTest.tick();
    return { h0: h0.holes, holes: SLVocal.hearMyself().holes, t1, t2: document.getElementById('vx-lat').textContent };
  });
  ok(GAP.holes - GAP.h0 === 2 && /smoothed 2 gaps in the last minute/.test(GAP.t1), 'gaps it played over are counted from its own count: ' + GAP.t1.replace(/^.*(Crackle guard[^.]*\.).*$/, '$1'));
  ok(/input is clipping/.test(GAP.t2) && /input 2 gain knob/.test(GAP.t2), 'a clipping input is named, with the knob to turn (right = input 2)');
  await page.evaluate(() => { App.setVolume(40); SLVocal.stTest.tick(); });
  ok(await page.evaluate(() => SLVocal.hearMyself().vol === 0.4), 'it follows the app volume');
  await page.evaluate(() => App.setVolume(100));
  console.log('# the buffer grows by itself when the output runs late');
  const GR = await page.evaluate(async () => {
    const out = App.store.get('audio.outId', '') || 'default', a = SLVocal.hearMyself().ctx;
    SLVocal.stTest.mute();
    SLVocal.stTest.hits(3); SLVocal.stTest.tick();          // three underruns in 15 s
    const h = SLVocal.hearMyself();
    return { level: h && h.level, hint: h && h.hint, fresh: h && h.ctx !== a, stored: (App.store.get('vx.stLat') || {})[out], on: SLVocal.sidetone(), out,
      words: document.getElementById('vx-lat').textContent };
  });
  ok(GR.on && GR.fresh && GR.level === 1 && GR.hint === 0.03 && GR.stored === 1, 'three underruns in 15 s: a new engine one step bigger (' + GR.hint + ' s), stored for this output');
  ok(/fell behind, so the buffer is bigger now/.test(GR.words), 'and it says so');
  await page.waitForFunction(() => SLVocal.hearMyself() && SLVocal.hearMyself().ready, null, { timeout: 5000 }).catch(() => {});
  const CALM = await page.evaluate(() => {
    SLVocal.stTest.mute();
    SLVocal.stTest.age(181); SLVocal.stTest.tick();          // three calm minutes
    const a = { level: SLVocal.hearMyself().level, stored: (App.store.get('vx.stLat') || {})[App.store.get('audio.outId', '') || 'default'], under: SLVocal.hearMyself().under };
    SLVocal.stTest.age(601); SLVocal.stTest.quiet(2); SLVocal.stTest.tick();   // ten minutes on, a quiet moment
    a.resets = SLVocal.hearMyself().resets; a.on = SLVocal.sidetone();
    return a;
  });
  ok(CALM.level === 1 && CALM.stored === undefined, 'three calm minutes: the next start goes a step smaller again (this one keeps its buffer) ' + JSON.stringify(CALM));
  ok(CALM.resets === 1 && CALM.on, 'after ten minutes on, at a quiet moment, the input node is made again (its FIFO delay starts over)');
  await page.click('#vx-st [data-v="off"]');
  ok(await page.evaluate(() => !SLVocal.sidetone()), 'Off disconnects it');
  ok(await page.evaluate(() => SLVocal.hearMyself() === null), 'and closes its engine');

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
  const SW = await page.evaluate(async () => {
    const sr = 44100, n = sr, oc = new OfflineAudioContext(1, n, sr);
    await oc.audioWorklet.addModule('js/sidetone-dsp.js');
    await oc.audioWorklet.addModule('js/sidetone-worklet.js');
    const b = oc.createBuffer(2, n, sr), L = b.getChannelData(0), R = b.getChannelData(1);
    for (let i = 0; i < n; i++) { const p = 2 * Math.PI * 220 * i / sr; L[i] = 0.05 * Math.sin(3 * p); R[i] = 0.3 * (Math.sin(p) + 0.4 * Math.sin(2 * p)); }
    const gaps = [5000, 12000, 21000, 30000];
    gaps.forEach(h => { L.fill(0, h, h + 441); R.fill(0, h, h + 441); });   // Chrome's empty blocks: both channels at once
    const src = oc.createBufferSource(); src.buffer = b;
    const node = new AudioWorkletNode(oc, 'sl-sidetone', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 2,
      channelCountMode: 'explicit', channelInterpretation: 'speakers', processorOptions: { side: 'right' } });
    let stats = null; node.port.onmessage = e => { stats = e.data; };
    src.connect(node); node.connect(oc.destination); src.start();
    const y = (await oc.startRendering()).getChannelData(0);
    await new Promise(r => setTimeout(r, 50));
    let jy = 0, jr = 0, far = 0;
    for (let i = 300; i < n; i++) { jy = Math.max(jy, Math.abs(y[i] - y[i - 1])); }
    for (let i = 1; i < n; i++) { jr = Math.max(jr, Math.abs(R[i] - R[i - 1])); }
    for (let i = 1000; i < n - 200; i++) { if (gaps.some(h => i > h - 200 && i < h + 641)) continue; far = Math.max(far, Math.abs(y[i + 128] - R[i])); }
    return { jy, jr, far, holes: stats && stats.holes };
  });
  ok(SW.jr > 0.3 && SW.jy < 0.08, 'the crackle guard worklet plays over Chrome\'s empty blocks: biggest jump ' + SW.jr.toFixed(2) + ' -> ' + SW.jy.toFixed(3) + ' (offline render)');
  ok(SW.far < 1e-6, 'and passes the chosen side (input 2) through untouched, one block late');
  ok(await page.evaluate(() => !SLVocal.sidetone() && document.querySelector('#vx-atlive .active').dataset.v === 'off'), 'Auto-tune is Off, beside Hear myself');
  await page.click('#vx-atlive [data-v="strong"]');
  await page.waitForFunction(() => SLVocal.liveTune().on || SLVocal.liveTune().fail, null, { timeout: 5000 }).catch(() => {});
  await wait(700);
  const LT = await page.evaluate(() => ({ lt: SLVocal.liveTune(), lat: document.getElementById('vx-lat').textContent, note: document.getElementById('vx-atnote').textContent }));
  ok(LT.lt.on && !LT.lt.fail, 'Auto-tune Strong: one tap turns Hear myself on with the tuner in it' + (LT.lt.fail ? ' (' + LT.lt.fail + ')' : ''));
  ok(LT.lt.info && isFinite(LT.lt.info.latency) && LT.lt.info.latency < 0.05 && /with auto-tune/.test(LT.lat), 'its delay is reported (' + (LT.lt.info ? Math.round(LT.lt.info.latency * 1000) : '?') + ' ms) and added to the readout');
  ok(/Tuned to /.test(LT.lat) && /MIX knob all the way to DAW/.test(LT.lat) && !/zero delay/.test(LT.lat), 'the line names the key and what to do about two voices');
  const seg = () => page.evaluate(() => ({ v: document.querySelector('#vx-atlive .active').dataset.v, st: SLVocal.sidetone(), on: SLVocal.liveTune().on, speed: App.store.get('vx.atSpeed'), vib: App.store.get('vx.atVib') }));
  let AT = await seg();
  ok(AT.v === 'strong' && AT.speed === 10 && AT.vib === 'off' && AT.st, 'Strong = fast, vibrato flattened');
  await page.click('#vx-atlive [data-v="natural"]'); AT = await seg();
  ok(AT.v === 'natural' && AT.speed === 120 && AT.vib === 'on' && AT.on, 'Natural = slower, vibrato kept, no restart');
  await page.click('#vx-atlive [data-v="off"]'); AT = await seg();
  ok(AT.v === 'off' && !AT.on && !AT.st, 'Off: Auto-tune turned Hear myself on, so it turns it off again');
  await page.click('#vx-st [data-v="on"]');
  await page.click('#vx-atlive [data-v="natural"]');
  await page.waitForFunction(() => SLVocal.liveTune().on, null, { timeout: 5000 }).catch(() => {});
  await page.click('#vx-atlive [data-v="off"]'); AT = await seg();
  ok(!AT.on && AT.st, 'Hear myself was On before: Off only takes the tuner out');
  await page.click('#vx-atlive [data-v="natural"]');
  await page.click('#vx-st [data-v="off"]'); AT = await seg();
  ok(AT.v === 'off' && !AT.st, 'Hear myself Off turns Auto-tune off too');
  // the headphones question comes first on a new output, and Yes goes on with the choice
  await page.evaluate(() => App.store.set('vx.hp', {}));
  await page.click('#vx-atlive [data-v="strong"]'); AT = await seg();
  ok(AT.v === 'off' && !AT.st && await page.isVisible('#vx-hp'), 'a new output: Auto-tune asks "Headphones on?" first');
  await page.click('#vx-hp [data-hp="yes"]');
  await page.waitForFunction(() => SLVocal.liveTune().on, null, { timeout: 5000 }).catch(() => {});
  AT = await seg();
  ok(AT.v === 'strong' && AT.st && AT.on, 'Yes: Strong starts');
  await page.click('#vx-atlive [data-v="off"]');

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

  console.log('# 2.8.6: the score in parts first, the rest folded, the note tiles at the end');
  const CD = await page.evaluate(() => {
    const sing = document.querySelector('.vx-sing'), score = document.querySelector('.vx-score'), every = document.getElementById('vx-everyd'), more = document.getElementById('vx-mored');
    return { inSing: !!sing.querySelector('#vx-strip'), inEvery: !!(every && every.querySelector('#vx-strip')), last: score.lastElementChild === every, open: !!(every && every.open),
      n: document.getElementById('vx-everyn').textContent,
      subs: [...document.querySelectorAll('#vx-card .vx-subrow')].map(r => r.getAttribute('data-sub') + ':' + r.querySelector('b').textContent),
      firstAfterTip: (document.querySelector('#vx-card .vx-top + *') || {}).className || '',
      more: !!more, moreOpen: !!(more && more.open), folded: document.querySelectorAll('#vx-mored .vx-stat').length };
  });
  ok(!CD.inSing && CD.inEvery && CD.last && !CD.open && /2 notes in this take/.test(CD.n), 'the note tiles: folded in "Every note" at the very end of the page, closed (' + CD.n + ')');
  ok(CD.firstAfterTip === 'vx-subs' && CD.subs.length >= 4 && /^pitch:\d+$/.test(CD.subs[0]) && CD.subs.some(x => /^slide:\d+$/.test(x)), 'right under the grade + tip: the score in parts: ' + CD.subs.join(' '));
  ok(CD.more && !CD.moreOpen && CD.folded >= 10, 'the other ' + CD.folded + ' numbers are folded under "All the numbers"');
  const MO = await page.evaluate(async () => {
    document.getElementById('vx-mored').open = true;
    await new Promise(r => setTimeout(r, 40));              // the toggle event
    const was = String(App.store.get('vx.tol', 25)), other = was === '50' ? '25' : '50';
    document.querySelector('#vx-tol [data-v="' + other + '"]').click(); // scored again: the card is drawn again
    const a = document.getElementById('vx-mored').open;
    document.querySelector('#vx-tol [data-v="' + was + '"]').click();
    document.getElementById('vx-mored').open = false;
    await new Promise(r => setTimeout(r, 40));
    return a;
  });
  ok(MO, '"All the numbers" stays open when the card is drawn again');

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

  console.log('# 2.8.1: warm-ups (degrees of the key) and rounds');
  await setKeyNow(9, 'major');
  const WU = await page.evaluate(() => {
    App.store.set('vx.oct', 3); App.store.set('met.bpm', 120); App.store.set('vx.rounds', 1); App.store.set('vx.dir', 'up');
    const out = { ids: SLVocal.warmups.map(w => w.id) }, beatsOf = t => t.list.map(n => Math.round((n.t - t.lead) / t.beat * 100) / 100);
    for (const id of out.ids) { App.store.set('vx.wu', id); const t = SLVocal.targets('scale'); out[id] = { m: t.list.map(n => n.midi).join(' '), b: beatsOf(t).join(','), d: t.list.map(n => +(n.d / t.beat).toFixed(2)) }; }
    App.store.set('vx.wu', 'arp'); App.store.set('vx.rounds', 5);
    let t = SLVocal.targets('scale');
    out.r5 = t.rounds.map(r => r.midi).join(' '); out.r5t = t.rounds.map(r => +((r.t - t.lead) / t.beat).toFixed(2)).join(',');
    out.r5round = t.list.filter(n => n.round === 4).map(n => n.midi).join(' ');
    App.store.set('vx.dir', 'down'); App.store.set('vx.rounds', 3);
    out.down = SLVocal.targets('scale').rounds.map(r => r.midi).join(' ');
    App.store.set('vx.dir', 'up'); App.store.set('vx.wu', 'ladder'); App.store.set('vx.rounds', 8);
    out.fit120 = SLVocal.targets('scale').rounds.length;
    App.store.set('met.bpm', 60); out.fit60 = SLVocal.targets('scale').rounds.length; out.end60 = SLVocal.targets('scale').end;
    App.store.set('met.bpm', 120); App.store.set('vx.rounds', 1); App.store.set('vx.wu', 'five');
    return out;
  });
  ok(WU.ids.join() === 'five,arp,ladder,octave,long,slide', 'six warm-ups: ' + WU.ids.join(', '));
  ok(WU.five.m === '57 59 61 62 64 62 61 59 57' && WU.five.b === '0,1,2,3,4,5,6,7,8', '5-note scale in A major from A3, one per beat (as before): ' + WU.five.m);
  ok(WU.arp.m === '57 61 64 69 64 61 57', 'arpeggio 1-3-5-8-5-3-1: ' + WU.arp.m);
  ok(WU.ladder.m.split(' ').length === 21 && /^57 59 57 57 61 57 .* 57 69 57$/.test(WU.ladder.m) && WU.ladder.b.startsWith('0,1,2,4,5,6,8'), 'interval ladder 1-x-1 for x = 2..8, one bar each: ' + WU.ladder.m);
  ok(WU.octave.m === '57 69 68 66 64 62 61 59 57', 'octave + down: ' + WU.octave.m);
  ok(WU.long.m === '57' && WU.long.d[0] > 7.5, 'long tone: one note held ' + WU.long.d[0] + ' beats');
  ok(WU.slide.m === '57 64 57' && WU.slide.b === '0,2,4', 'slide: only the landing notes 1, 5, 1 (beats ' + WU.slide.b + ')');
  ok(WU.r5 === '57 58 59 60 61' && WU.r5t === '0,9,18,27,36' && WU.r5round === '61 65 68 73 68 65 61', 'five rounds up, a half step each, 2 beats apart: ' + WU.r5 + ' at beats ' + WU.r5t);
  ok(WU.down === '57 56 55', 'Go Down: ' + WU.down);
  ok(WU.fit120 === 5 && WU.fit60 === 2 && WU.end60 < 89, 'rounds that fit one take: the ladder ×8 = ' + WU.fit120 + ' at 120 BPM, ' + WU.fit60 + ' at 60 (ends at ' + WU.end60.toFixed(1) + ' s)');
  await setKeyNow(9, 'minorPent');
  const PT = await page.evaluate(() => { const a = SLVocal.targets('scale').list.map(n => n.midi).join(' '); App.store.set('vx.wu', 'arp'); const b = SLVocal.targets('scale').list.map(n => n.midi).join(' '); App.store.set('vx.wu', 'five'); return [a, b]; });
  ok(PT[0] === '57 60 62 64 67 64 62 60 57' && PT[1] === '57 60 64 69 64 60 57', 'A minor pentatonic: the 5-note scale walks its own 5 notes, the arpeggio reads A minor: ' + PT.join(' / '));
  await setKeyNow(9, 'major');
  await page.click('#vx-mode [data-v="scale"]');
  const WUI = await page.evaluate(() => ({
    modes: [...document.querySelectorAll('#vx-mode button')].map(b => b.textContent + (b.classList.contains('active') ? '*' : '')).join('|'),
    wu: !document.getElementById('vx-wuf').hidden, rounds: !document.getElementById('vx-roundsf').hidden, oct: !document.getElementById('vx-octf').hidden,
    chips: document.querySelectorAll('#vx-pat .vx-pc').length, colored: [...document.querySelectorAll('#vx-pat .vx-pc')].every(c => /--c:/.test(c.getAttribute('style') || '')),
    words: document.querySelector('#vx-pat .vx-patw').textContent
  }));
  ok(WUI.modes === 'Warm-up*|My notes|Hold a note|Free|Spotify song' && WUI.wu && WUI.rounds && WUI.oct, 'Sing to: ' + WUI.modes + ' (a stored 5-note scale = Warm-up), warm-up + rounds + octave shown');
  ok(WUI.chips === 9 && WUI.colored && /9 notes · 1 round/.test(WUI.words), 'the pattern as 9 note chips in the LUMI colors: ' + WUI.words);
  // what really shows (label.field is inline-flex: the hidden attribute alone did not hide it)
  const shownIn = async m => { await page.click('#vx-mode [data-v="' + m + '"]'); return page.evaluate(() => [...document.querySelectorAll('.vx-modes > label.field')].filter(l => getComputedStyle(l).display !== 'none').map(l => l.firstChild.textContent.trim()).join(', ')); };
  const SH = { hold: await shownIn('hold'), free: await shownIn('free'), scale: await shownIn('scale') };
  ok(SH.scale === 'Sing to, Warm-up, Start octave, Rounds, Go, Guide notes' && SH.hold === 'Sing to, Note, Guide notes' && SH.free === 'Sing to, Guide notes', 'each mode shows only its own fields: ' + JSON.stringify(SH));
  await page.click('#vx-rounds [data-v="5"]');
  ok(await page.evaluate(() => App.store.get('vx.rounds') === 5 && /5 rounds, each a half step higher/.test(document.querySelector('#vx-pat .vx-patw').textContent)), 'Rounds 5: "5 rounds, each a half step higher"');

  console.log('# 2.8.1: a take in rounds, scored live per round');
  await page.evaluate(() => { App.store.set('met.bpm', 140); App.store.set('vx.wu', 'arp'); App.store.set('vx.rounds', 3); App.store.set('vx.ref', 'first'); });
  await page.click('#vx-rounds [data-v="3"]');
  await page.click('#vx-rec');
  await page.waitForFunction(() => { const r = SLVocal.recInfo(); return r && r.t0 != null; }, null, { timeout: 3000 });
  await pauseInput();
  const RI = await page.evaluate(() => {
    const r = SLVocal.recInfo(), fr = [];
    // rounds 1 + 2 sung in tune, round 3 45 cents flat: every target from 60 ms in to its end
    r.targets.list.forEach(n => {
      const off = n.round === 2 ? -0.45 : 0.02;
      for (let t = 0.06; t < n.d; t += 0.01) fr.push({ t: r.plannedT0 + n.t + t, midi: n.midi + off + 0.02 * Math.sin(t * 30), clarity: 0.97, rms: 0.3, peak: 0.5 });
      fr.push({ t: r.plannedT0 + n.t + n.d + 0.005, midi: NaN, clarity: 0, rms: 0.0005, peak: 0 });
    });
    SLVocal.feed(fr);
    return { rounds: r.targets.rounds.map(x => x.t), p0: r.plannedT0, n: r.targets.list.length };
  });
  ok(RI.rounds.length === 3 && RI.n === 21, 'the take plans 3 rounds of 7 notes');
  // wait until round 2 is sounding
  await page.waitForFunction(([p0, t1]) => App.getAudio().currentTime > p0 + t1 + 0.9, [RI.p0, RI.rounds[1]], { timeout: 12000 });
  const RL = await page.evaluate(() => {
    const c = SLVocal.live();
    return { head: document.getElementById('vx-cardh').textContent, now: c && c.roundNow, rounds: c ? c.rounds.map(r => r.r + ':' + Math.round(r.pct * 100)) : [],
      rows: [...document.querySelectorAll('#vx-card .vx-rd')].map(d => d.className.replace('vx-rd ', '') + ' ' + d.textContent) };
  });
  ok(RL.head === 'Live: this take so far' && RL.now === 1, 'live: the card knows round 2 is sounding (now = ' + RL.now + ')');
  ok(/^0:(9\d|100)$/.test(RL.rounds[0]) && RL.rows.length >= 2 && /^good 1 · A3.*%$/.test(RL.rows[0]) && /^now 2 · /.test(RL.rows[1]) && /now$/.test(RL.rows[1]), 'live rounds: ' + RL.rows.join(' | '));
  await page.click('#vx-rec');
  await resumeInput();
  await wait(150);
  const RT = await page.evaluate(() => {
    const tk = SLVocal.takes[0], c = tk.card, tt = SLVocal.takeTune(tk.id);
    return { rounds: c.rounds.map(r => r.r + ':' + Math.round(r.pct * 100) + ':' + (r.offset == null ? '' : Math.round(r.offset))), tip: c.tip, planned: c.roundsPlanned,
      rows: [...document.querySelectorAll('#vx-card .vx-rd')].map(d => d.className.replace('vx-rd ', '') + ' ' + d.textContent),
      reach: (document.querySelector('#vx-card .vx-reach') || {}).textContent || '', takeRounds: tk.rounds.map(r => r.shift).join(','),
      tune: tt.keys ? tt.keys.map(k => k.mask.map((b, i) => b ? i : '').filter(x => x !== '').join('.')) : null, head: document.getElementById('vx-cardh').textContent,
      hist: (App.store.get('vx.hist') || []).slice(-1)[0] };
  });
  ok(RT.head === 'Your take' && RT.planned === 3 && RT.rounds.length === 3 && RT.takeRounds === '0,1,2', 'the take keeps its 3 rounds: ' + RT.rounds.join(' '));
  ok(/^0:(9\d|100):/.test(RT.rounds[0]) && /^1:(9\d|100):/.test(RT.rounds[1]) && /^2:\d:-4\d$/.test(RT.rounds[2]), 'per round: rounds 1-2 in tune, round 3 low and 45 cents flat: ' + RT.rounds.join(' '));
  ok(/^Round 3 \(B3\) went flat/.test(RT.tip), 'the tip names the round: ' + RT.tip);
  ok(RT.rows.length === 3 && /^bad 3 · B3/.test(RT.rows[2]) && /^good 2 · B♭3/.test(RT.rows[1]) && /up to B♭4/.test(RT.reach), 'the card lists the rounds and how high you stayed in tune: ' + RT.rows.join(' | ') + ' · ' + RT.reach);
  ok(RT.tune && RT.tune.length === 3 && RT.tune[0] === '1.2.4.6.8.9.11' && RT.tune[1] === '0.2.3.5.7.9.10', 'auto-tune follows each round\'s key: A major, then B♭ major');
  ok(RT.hist && RT.hist.ex === 'arp' && RT.hist.rounds === 3, 'the score history names the warm-up and its rounds');
  // the graph names each round as far as the room allows: never one name over another
  const GL = await page.evaluate(() => {
    // the test held the input during the take: give the take its full length of sound
    const tk = SLVocal.takes[0], pcm = tk.pcm; tk.pcm = new Float32Array(Math.ceil(tk.sr * (tk.rounds[2].t + 4.5)));
    const cv = document.getElementById('vx-graph'), x2 = cv.getContext('2d'), keep = cv.style.width, res = {};
    [600, 232].forEach(wd => {
      cv.style.width = wd + 'px';
      const labs = [], y0 = cv.clientHeight - 15;
      x2.fillText = function (t, x, y) { if (y === y0) labs.push({ t: String(t), x, w: this.measureText(t).width }); return CanvasRenderingContext2D.prototype.fillText.apply(this, arguments); };
      SLVocal.draw();
      delete x2.fillText;
      labs.sort((a, b) => a.x - b.x);
      res[wd] = { names: labs.map(l => l.t), clash: labs.some((l, i) => i && labs[i - 1].x + labs[i - 1].w + 3 > l.x) };
    });
    cv.style.width = keep; tk.pcm = pcm; SLVocal.draw();
    return res;
  });
  ok(GL[600].names.join(' | ') === 'Round 1 · A3 | Round 2 · B♭3 | Round 3 · B3' && !GL[600].clash, 'the graph names the rounds: ' + GL[600].names.join(' | '));
  ok(GL[232].names.length >= 2 && !GL[232].clash && GL[232].names.every(n => !/^Round/.test(n) || GL[232].names.length < 3), 'on a phone-wide graph the names get shorter and never cover each other: ' + GL[232].names.join(' | '));

  console.log('# 2.8.1: My notes, played in on the keys');
  await page.evaluate(() => { App.store.set('met.bpm', 120); App.store.set('vx.rounds', 1); App.store.set('vx.mine', []); });
  await page.click('#vx-mode [data-v="mine"]');
  const M0 = await page.evaluate(() => ({ text: document.getElementById('vx-pat').textContent, sel: document.getElementById('vx-minef').hidden, play: !!document.querySelector('[data-mine="play"]') }));
  ok(/Nothing played in yet/.test(M0.text) && M0.sel && M0.play, 'My notes with nothing saved: a Play it in button and a hint');
  await page.click('#vx-hear');
  ok(await page.evaluate(() => /Play your notes in first/.test(document.getElementById('vx-status').textContent)), 'Hear the notes with nothing played in says so');
  await page.click('[data-mine="play"]');
  const PIN = await page.evaluate(() => new Promise(res => {
    const p = SLVocal.pin(), c = App.getAudio(), lag = (c.baseLatency || 0) + (c.outputLatency || 0), at = b => (p.t0 + lag + b * p.beat - c.currentTime) * 1000;
    const key = (on, midi, extra) => App.emit('midi:note', Object.assign({ on, midi, vel: 90, chan: 1, port: 'LUMI Keys BLOCK' }, extra || {}));
    const first = { phase: p.phase, rec: document.getElementById('vx-rec').disabled, text: document.getElementById('vx-pin').textContent };
    setTimeout(() => key(true, 48), at(-2));                       // during the count-in: not part of it
    setTimeout(() => key(false, 48), at(-1.5));
    [[0, 60], [1, 64], [2, 67], [3, 72]].forEach(([b, m]) => { setTimeout(() => key(true, m), at(b + 0.04)); setTimeout(() => key(false, m), at(b + 0.8)); });
    setTimeout(() => key(true, 55), at(2.03)); setTimeout(() => key(false, 55), at(2.7));   // a chord: G4 over G3 keeps the G4
    setTimeout(() => key(true, 61, { silent: true }), at(1.5));    // tone-in hears the voice: never a key
    setTimeout(() => key(true, 63, { blocked: true, mute: true }), at(2.5));   // Scale Lock blocked it
    setTimeout(() => res(Object.assign(first, { mid: SLVocal.pin(), chips: document.querySelectorAll('#vx-pin .vx-pc').length })), at(3.5));
  }));
  ok(PIN.phase === 'count' && PIN.rec && /4 clicks/.test(PIN.text), 'Play it in: counts in first (Record waits): ' + PIN.text.slice(0, 40));
  ok(PIN.mid.phase === 'play' && PIN.mid.notes.join(' ') === '60 64 55 67 72' && PIN.chips === 5, 'the keys as they come (not the count-in, not tone-in, not a blocked key): ' + PIN.mid.notes.join(' '));
  await page.waitForFunction(() => { const p = SLVocal.pin(); return p && p.phase === 'done'; }, null, { timeout: 6000 });
  const PD = await page.evaluate(() => ({ r: SLVocal.pin().result, text: document.getElementById('vx-pin').textContent, name: document.getElementById('vx-pinname').value }));
  ok(PD.r.notes.map(n => n.m + '@' + n.b + '/' + n.l).join(' ') === '60@0/1 64@1/1 67@2/1 72@3/1' && PD.r.beats === 4, 'it stops by itself after a quiet bar, snapped to the beat: ' + PD.r.notes.map(n => n.m + '@' + n.b + '/' + n.l).join(' '));
  ok(/Got 4 notes in 1 bar/.test(PD.text) && PD.name === 'My notes 1', 'named in place: ' + PD.name);
  await page.fill('#vx-pinname', 'C major arpeggio');
  await page.press('#vx-pinname', 'Enter');
  const MS = await page.evaluate(() => {
    const t = SLVocal.targets('mine');
    return { mine: SLVocal.mine().map(x => x.name + ':' + x.beats), mode: App.store.get('vx.mode'), opt: [...document.querySelectorAll('#vx-mine option')].map(o => o.textContent),
      shown: !document.getElementById('vx-minef').hidden, pin: SLVocal.pin(), rec: document.getElementById('vx-rec').disabled, chips: document.querySelectorAll('#vx-pat .vx-pc').length,
      tg: t.list.map(n => n.midi + '@' + Math.round((n.t - t.lead) / t.beat * 100) / 100).join(' ') };
  });
  ok(MS.mine.join() === 'C major arpeggio:4' && MS.mode === 'mine' && MS.opt.join() === 'C major arpeggio' && MS.shown && !MS.pin && !MS.rec && MS.chips === 4, 'saved in My notes and picked: ' + MS.opt.join());
  ok(MS.tg === '60@0 64@1 67@2 72@3', 'sung as targets in beats: ' + MS.tg);
  await page.evaluate(() => App.store.set('met.bpm', 60));
  ok(await page.evaluate(() => { const t = SLVocal.targets('mine'); return Math.abs(t.list[1].t - t.list[0].t - 1) < 1e-9; }), 'a new tempo just works (kept in beats): one beat = 1 s at 60 BPM');
  await page.evaluate(() => App.store.set('met.bpm', 120));
  const QZ = await page.evaluate(() => {
    const q = SLVocal.quantize([{ on: 10.55, off: 10.8, m: 62 }, { on: 10.76, off: 11.3, m: 65 }, { on: 10.78, off: 11.2, m: 69 }, { on: 11.27, off: null, m: 64 }], 0.5, 10, 12.4);
    return q.notes.map(n => n.m + '@' + n.b + '/' + n.l).join(' ') + ' | ' + q.beats;
  });
  ok(QZ === '62@0/0.5 69@0.5/1 64@1.5/2.5 | 4', 'quantize: eighths, an empty beat dropped, a chord keeps its top note, a held note ends at Stop: ' + QZ);
  await page.click('[data-mine="rename"]');
  await page.fill('#vx-pinname', 'Arp in C');
  await page.click('[data-pin="save"]');
  ok(await page.evaluate(() => SLVocal.mine()[0].name === 'Arp in C' && document.querySelector('#vx-mine option').textContent === 'Arp in C'), 'Rename');
  await page.click('[data-mine="del"]');
  const D1 = await page.evaluate(() => ({ n: SLVocal.mine().length, txt: document.querySelector('[data-mine="del"]').textContent }));
  await page.click('[data-mine="del"]');
  const D2 = await page.evaluate(() => SLVocal.mine().length);
  ok(D1.n === 1 && /Tap again/.test(D1.txt) && D2 === 0, 'Delete asks for a second tap, then deletes');
  await page.click('#vx-mode [data-v="scale"]');
  await page.evaluate(() => App.store.set('vx.ref', 'on'));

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
