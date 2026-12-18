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
