/* GuitarLab metronome module.
 *
 * Sound engine: classic lookahead scheduler. A setInterval fires every 25 ms
 * and schedules every click due within the next 0.12 s directly on the
 * AudioContext clock (never setTimeout for the clicks themselves), so timing
 * is sample-accurate and immune to main-thread jitter.
 *
 * Beat-unit interpretation (documented per spec):
 *   - x/4 signatures: each beat dot is a quarter note.
 *   - x/8 signatures (6/8, 7/8, 9/8, 12/8): each EIGHTH note gets its own
 *     beat dot and the BPM readout means eighth-notes-per-minute.
 *   - Subdivision always divides the current beat unit: "Quarter" = beat
 *     clicks only, "Eighth" = 2 clicks per beat (in x/8 time that sounds as
 *     sixteenths), "Triplet" = 3, "Sixteenth" = 4. Simple and consistent.
 *
 * Visual sync: every scheduled beat pushes { t: audioTime, beat } onto a
 * queue; a requestAnimationFrame loop lights the matching dot once the
 * audio clock passes that time.
 *
 * Persisted keys: met.bpm, met.sig, met.subdiv, met.vol, met.levels,
 * met.trainer.
 */
(function () {
  'use strict';

  var SIGS = ['2/4', '3/4', '4/4', '5/4', '6/8', '7/8', '9/8', '12/8']; // suggestions only — any N/D types in

  // free-form time signature: 1-32 beats over 1/2/4/8/16/32. Returns the
  // normalized "N/D" string or null. The beat unit stays the denominator note
  // (x/8 = eighths per minute, x/16 = sixteenths per minute, and so on).
  function parseSig(v) {
    var m = /^\s*(\d{1,2})\s*\/\s*(\d{1,2})\s*$/.exec(String(v || ''));
    if (!m) return null;
    var n = parseInt(m[1], 10), d = parseInt(m[2], 10);
    if (n < 1 || n > 32) return null;
    if ([1, 2, 4, 8, 16, 32].indexOf(d) === -1) return null;
    return n + '/' + d;
  }

  // click voices — pick a different one for the bar tone (beat 1), the main
  // beats and the upbeats/subdivisions; metronome-tab settings, persisted
  var SOUND_ORDER = ['beep', 'wood', 'tick', 'clave', 'bell'];
  var SOUND_NAMES = { beep: 'Beep', wood: 'Woodblock', tick: 'Tick', clave: 'Clave', bell: 'Cowbell' };
  var SUBDIVS = [
    { id: 'quarter',   label: 'Quarter (beats only)' },
    { id: 'eighth',    label: 'Eighth' },
    { id: 'triplet',   label: 'Triplet' },
    { id: 'sixteenth', label: 'Sixteenth' }
  ];
  var SUBN = { quarter: 1, eighth: 2, triplet: 3, sixteenth: 4 };

  var LOOKAHEAD = 0.22;   // seconds of audio scheduled ahead (absorbs UI stalls)
  var TICK_MS = 25;       // scheduler interval
  var CLICK_DECAY = 0.03; // sharp exponential decay
  var FREQ_ACCENT = 1600, FREQ_NORMAL = 1050, FREQ_SUB = 700;
  var GAIN_ACCENT = 1.0, GAIN_NORMAL = 0.65, GAIN_SUB = 0.3;

  // ---- settings (persisted) ----
  var bpm = 120;
  var sig = '4/4';
  var subdiv = 'quarter';
  var vol = 80;
  var snd = { acc: 'beep', beat: 'beep', sub: 'beep' }; // met.sndAcc/sndBeat/sndSub
  var trainer = { on: false, inc: 5, bars: 4, target: 160 };
  var levels = []; // per beat dot: 2 = accent, 1 = normal, 0 = muted

  // ---- runtime state ----
  var running = false;
  var ctx = null;
  var masterGain = null;
  var timer = null;
  var raf = 0;
  var lastBeatT = -1; // AudioContext time of the last scheduled beat (sub 0)
  var jamOn = false;  // the Jam band holds the beat: a practice runner never starts the click over it
  var nextTime = 0;   // AudioContext time of the next click to schedule
  var curBeat = 0;    // beat index about to be scheduled
  var curSub = 0;     // subdivision index within the current beat
  var barCount = 0;   // completed bars since start (for the trainer)
  var visQueue = [];  // { t: audioTime, beat: index }
  var litIndex = -1;
  var taps = [];

  var els = {};

  var CSS = [
    '@keyframes met-pulse{from{opacity:0.45;}to{opacity:1;}}',
    '.met-main{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;justify-items:center;text-align:center}',
    '.met-bpmrow{display:flex;align-items:center;justify-content:center;gap:8px;width:100%}',
    '.met-read{min-width:150px}',
    '.met-read .big-display{line-height:0.95}',
    '.met-step{min-width:48px;padding:10px 0;font-variant-numeric:tabular-nums}',
    '.met-dots{display:flex;gap:10px;align-items:center;justify-content:center;flex-wrap:wrap;min-height:34px;}',
    '.met-dot{width:26px;height:26px;border-radius:50%;background:var(--card2);border:2px solid var(--line);cursor:pointer;padding:0;transition:transform 60ms ease,background 90ms ease,border-color 90ms ease,box-shadow 90ms ease;}',
    '.met-dot.met-acc{border-color:var(--accent);background:var(--accent-soft);}',
    '.met-dot.met-mute{opacity:0.35;background:transparent;border-style:dashed;}',
    '.met-dot.met-on{background:var(--accent);border-color:var(--accent);transform:scale(1.22);box-shadow:0 0 12px var(--accent-glow);}',
    '.met-dot.met-mute.met-on{background:var(--muted);border-color:var(--muted);box-shadow:none;}',
    '.met-wide{width:100%;}',
    // fixed 3-digit width: 99 -> 100 BPM must never reflow the row while tapping
    '#met-bpm-display{min-width:3ch;}',
    '.met-go{display:flex;gap:10px;justify-content:center;width:100%}',
    '.met-go #met-startstop{flex:1;max-width:260px}',
    '.met-tap{min-width:96px;min-height:58px;font-family:var(--font-display);font-size:20px;' +
      'font-weight:700;letter-spacing:2.5px;text-transform:uppercase;' +
      'border-color:var(--accent-line);touch-action:manipulation;}',
    '.met-tap:active{transform:none;border-color:var(--accent);' +
      'box-shadow:0 0 14px var(--accent-glow),inset 0 2px 5px rgba(0,0,0,0.4);}',
    '.met-opts{display:flex;flex-wrap:wrap;gap:12px 16px;justify-content:center;align-items:flex-end}',
    '.met-mt{margin-top:12px;}',
    '.met-num{width:80px;}',
    '#met-vol{width:150px;max-width:40vw;}',
    '.met-check{display:inline-flex;align-items:center;gap:8px;font-size:14px;font-weight:600;cursor:pointer;}',
    '.met-more{margin-top:14px;border-top:1px solid var(--line-soft);padding-top:10px}',
    '.met-more summary{cursor:pointer;font-weight:600;font-size:14px;color:var(--label);padding:4px 0;list-style-position:inside}',
    '.met-more summary:hover{color:var(--text)}',
    '.met-more[open] summary{color:var(--accent-ink,var(--accent))}',
    '.met-hint{margin:14px 0 0;text-align:center}',
    '@media (max-width:640px){.met-bpmrow{gap:6px}.met-read{min-width:0;flex:1}.met-step{min-width:42px;padding:9px 0}' +
      '.met-tap{min-width:84px}' +
      // phone sheet: Time | Subdivision on one row, Volume full width below
      '.met-opts{display:grid;grid-template-columns:auto minmax(0,1fr);width:100%;text-align:left;align-items:end}' +
      '.met-opts .field:last-child{grid-column:1/-1}.met-opts select{width:100%}' +
      '#met-vol{width:100%;max-width:none}}'
  ].join('\n');

  var HTML = [
    '<div class="met-main">',
    '  <div class="met-bpmrow">',
    '    <button class="btn met-step" id="met-m5" type="button" aria-label="5 BPM slower">&minus;5</button>',
    '    <button class="btn met-step" id="met-m1" type="button" aria-label="1 BPM slower">&minus;1</button>',
    '    <div class="met-read">',
    '      <div class="big-display" id="met-bpm-display">120</div>',
    '      <div class="muted small">BPM</div>',
    '    </div>',
    '    <button class="btn met-step" id="met-p1" type="button" aria-label="1 BPM faster">+1</button>',
    '    <button class="btn met-step" id="met-p5" type="button" aria-label="5 BPM faster">+5</button>',
    '  </div>',
    '  <input type="range" id="met-bpm-slider" class="met-wide" min="30" max="280" step="1" aria-label="Tempo">',
    '  <div class="met-dots" id="met-dots" title="Tap a dot: accent / normal / muted"></div>',
    '  <div class="met-go">',
    '    <button class="btn big primary" id="met-startstop" type="button">Start</button>',
    '    <button class="btn met-tap" id="met-tap" type="button" title="Tap the beat to set the tempo">Tap</button>',
    '  </div>',
    '  <div class="met-opts">',
    '    <label class="field">Time',
    '      <input type="text" id="met-sig" list="met-sig-list" maxlength="5" autocomplete="off"',
    '             title="Type any signature, e.g. 7/16, 11/8, 13/4 — beats over 1, 2, 4, 8, 16 or 32" style="width:70px">',
    '      <datalist id="met-sig-list"></datalist>',
    '    </label>',
    '    <label class="field">Subdivision',
    '      <select id="met-subdiv"></select>',
    '    </label>',
    '    <label class="field"><span>Volume <span id="met-vol-val">80</span>%</span>',
    '      <input type="range" id="met-vol" min="0" max="100" step="1">',
    '    </label>',
    '  </div>',
    '  <div class="error" id="met-err" hidden></div>',
    '</div>',
    '<details class="met-more">',
    '  <summary>Click sounds</summary>',
    '  <div class="row met-mt">',
    '    <label class="field">Bar tone (beat 1)<select id="met-snd-acc"></select></label>',
    '    <label class="field">Beat tone<select id="met-snd-beat"></select></label>',
    '    <label class="field">Upbeat tone<select id="met-snd-sub"></select></label>',
    '  </div>',
    '</details>',
    '<details class="met-more" id="met-trbox">',
    '  <summary>Tempo trainer</summary>',
    '  <div class="row met-mt">',
    '    <label class="met-check"><input type="checkbox" id="met-tr-on"> Enable</label>',
    '    <label class="field">+N BPM',
    '      <input type="number" id="met-tr-inc" class="met-num" min="1" max="20" step="1">',
    '    </label>',
    '    <label class="field">Every M bars',
    '      <input type="number" id="met-tr-bars" class="met-num" min="1" max="16" step="1">',
    '    </label>',
    '    <label class="field">Target BPM',
    '      <input type="number" id="met-tr-target" class="met-num" min="30" max="280" step="1">',
    '    </label>',
    '  </div>',
    '  <div class="muted small met-mt" id="met-tr-status"></div>',
    '</details>',
    '<p class="muted small met-hint">Space starts and stops it. It keeps playing when you close this.</p>'
  ].join('\n');

  // ---- helpers ----

  function $(id) { return document.getElementById(id); }

  function clampInt(v, min, max, fallback) {
    v = parseInt(v, 10);
    if (isNaN(v)) return fallback;
    if (v < min) return min;
    if (v > max) return max;
    return v;
  }

  function numBeats() {
    return parseInt(sig.split('/')[0], 10);
  }

  function defaultLevels() {
    var nb = numBeats();
    var out = [];
    for (var i = 0; i < nb; i++) out.push(i === 0 ? 2 : 1);
    return out;
  }

  function load() {
    bpm = clampInt(App.store.get('met.bpm', 120), 30, 280, 120);
    sig = parseSig(App.store.get('met.sig', '4/4')) || '4/4';
    snd.acc = SOUND_ORDER.indexOf(App.store.get('met.sndAcc', 'beep')) !== -1 ? App.store.get('met.sndAcc', 'beep') : 'beep';
    snd.beat = SOUND_ORDER.indexOf(App.store.get('met.sndBeat', 'beep')) !== -1 ? App.store.get('met.sndBeat', 'beep') : 'beep';
    snd.sub = SOUND_ORDER.indexOf(App.store.get('met.sndSub', 'beep')) !== -1 ? App.store.get('met.sndSub', 'beep') : 'beep';
    subdiv = App.store.get('met.subdiv', 'quarter');
    if (!SUBN[subdiv]) subdiv = 'quarter';
    vol = clampInt(App.store.get('met.vol', 80), 0, 100, 80);
    var tr = App.store.get('met.trainer', null);
    if (tr && typeof tr === 'object') {
      trainer.on = !!tr.on;
      trainer.inc = clampInt(tr.inc, 1, 20, 5);
      trainer.bars = clampInt(tr.bars, 1, 16, 4);
      trainer.target = clampInt(tr.target, 30, 280, 160);
    }
    levels = defaultLevels();
    var lv = App.store.get('met.levels', null);
    if (Object.prototype.toString.call(lv) === '[object Array]' && lv.length === numBeats()) {
      var ok = true;
      for (var i = 0; i < lv.length; i++) {
        if (lv[i] !== 0 && lv[i] !== 1 && lv[i] !== 2) { ok = false; break; }
      }
      if (ok) levels = lv;
    }
  }

  function saveLevels() { App.store.set('met.levels', levels); }
  function saveTrainer() { App.store.set('met.trainer', trainer); }

  function showErr(msg) {
    els.err.textContent = msg;
    els.err.hidden = false;
  }
  function hideErr() { els.err.hidden = true; }

  // ---- BPM ----

  function setBpm(v) {
    v = parseInt(v, 10);
    if (isNaN(v)) return;
    if (v < 30) v = 30;
    if (v > 280) v = 280;
    bpm = v;
    els.bpmDisplay.textContent = String(v);
    els.slider.value = String(v);
    App.store.set('met.bpm', v);
    App.emit('tempo', { bpm: v, source: 'met' }); // fretboard practice follows
  }

  function tap() {
    var now = Date.now();
    if (taps.length && now - taps[taps.length - 1] > 2000) taps = []; // 2 s gap resets
    taps.push(now);
    if (taps.length > 4) taps.shift(); // average over the last 4 taps
    if (taps.length >= 2) {
      var avgMs = (taps[taps.length - 1] - taps[0]) / (taps.length - 1);
      setBpm(Math.round(60000 / avgMs));
    }
  }

  // ---- beat dots ----

  function applySig(next) {
    var p = parseSig(next);
    if (!p) { if (els.sig) els.sig.value = sig; return; } // unparseable — keep what we had
    sig = p;
    App.store.set('met.sig', sig);
    levels = defaultLevels(); // rebuild with beat 1 accented
    litIndex = -1;
    buildDots();
    saveLevels();
    if (running) { curBeat = 0; curSub = 0; barCount = 0; }
    updateTrainerStatus();
  }

  function buildDots() {
    var nb = numBeats();
    if (levels.length !== nb) levels = defaultLevels();
    var h = '';
    for (var i = 0; i < nb; i++) {
      h += '<button type="button" class="met-dot" title="Beat ' + (i + 1) +
           ' &mdash; click to cycle accent / normal / muted"></button>';
    }
    els.dots.innerHTML = h;
    paintDots();
  }

  function paintDots() {
    var kids = els.dots.children;
    for (var i = 0; i < kids.length; i++) {
      var cls = 'met-dot';
      if (levels[i] === 2) cls += ' met-acc';
      else if (levels[i] === 0) cls += ' met-mute';
      if (i === litIndex) cls += ' met-on';
      kids[i].className = cls;
    }
  }

  // ---- audio engine ----

  function click(t, freq, gain) {
    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + CLICK_DECAY);
    osc.connect(g);
    g.connect(masterGain);
    osc.start(t);
    osc.stop(t + CLICK_DECAY + 0.02);
  }

  var metNoise = null;
  function noise() {
    if (metNoise) return metNoise;
    var len = Math.floor(ctx.sampleRate * 0.1);
    metNoise = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = metNoise.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return metNoise;
  }

  // one scheduled hit in the chosen voice. freq carries the role's register
  // (accent high, sub low) so a voice still differentiates the roles.
  function voice(t, kind, freq, gain) {
    if (kind === 'tick') { // tiny high tick — a hi-hat-like whisper
      var src = ctx.createBufferSource(); src.buffer = noise();
      var hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 7000;
      var g = ctx.createGain();
      g.gain.setValueAtTime(gain, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.02);
      src.connect(hp); hp.connect(g); g.connect(masterGain);
      src.start(t); src.stop(t + 0.03);
      return;
    }
    if (kind === 'wood') { // woodblock: pitched knock + noise snap
      var o = ctx.createOscillator(); o.type = 'triangle';
      o.frequency.setValueAtTime(freq * 0.9, t);
      o.frequency.exponentialRampToValueAtTime(freq * 0.55, t + 0.03);
      var g2 = ctx.createGain();
      g2.gain.setValueAtTime(gain * 1.2, t);
      g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
      o.connect(g2); g2.connect(masterGain); o.start(t); o.stop(t + 0.06);
      var s2 = ctx.createBufferSource(); s2.buffer = noise();
      var bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = 2;
      var g3 = ctx.createGain();
      g3.gain.setValueAtTime(gain * 0.5, t);
      g3.gain.exponentialRampToValueAtTime(0.0001, t + 0.02);
      s2.connect(bp); bp.connect(g3); g3.connect(masterGain);
      s2.start(t); s2.stop(t + 0.03);
      return;
    }
    if (kind === 'clave') { // hard bright knock
      var o2 = ctx.createOscillator(); o2.type = 'sine';
      o2.frequency.value = Math.max(1800, freq * 1.6);
      var g4 = ctx.createGain();
      g4.gain.setValueAtTime(gain * 1.1, t);
      g4.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
      o2.connect(g4); g4.connect(masterGain); o2.start(t); o2.stop(t + 0.05);
      return;
    }
    if (kind === 'bell') { // cowbell: two detuned squares through a bandpass
      var g5 = ctx.createGain();
      g5.gain.setValueAtTime(gain * 0.8, t);
      g5.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
      var bp2 = ctx.createBiquadFilter(); bp2.type = 'bandpass';
      bp2.frequency.value = Math.max(500, freq * 0.6); bp2.Q.value = 1.2;
      [1, 1.48].forEach(function (mul) {
        var ob = ctx.createOscillator(); ob.type = 'square';
        ob.frequency.value = 540 * mul;
        ob.connect(bp2); ob.start(t); ob.stop(t + 0.12);
      });
      bp2.connect(g5); g5.connect(masterGain);
      return;
    }
    click(t, freq, gain); // 'beep' and anything unknown
  }

  function barDone() {
    barCount++;
    if (trainer.on && barCount % trainer.bars === 0 && bpm < trainer.target) {
      setBpm(Math.min(bpm + trainer.inc, trainer.target)); // readout updates live
    }
    updateTrainerStatus();
  }

  // Lookahead scheduler body — schedules every click due in the next
  // LOOKAHEAD seconds. bpm/subdiv/levels are re-read on every step, so
  // changes take effect on the next scheduled click without stopping.
  function tick() {
    // fell behind the audio clock (main-thread stall)? jump forward rather
    // than scheduling past-dated, silent clicks
    if (nextTime < ctx.currentTime + 0.01) nextTime = ctx.currentTime + 0.05;
    var horizon = ctx.currentTime + LOOKAHEAD;
    while (nextTime < horizon) {
      var nb = numBeats();
      if (curBeat >= nb) { curBeat = 0; curSub = 0; } // signature shrank mid-bar
      var n = SUBN[subdiv];
      if (curSub === 0) {
        lastBeatT = nextTime;
        var lvl = levels[curBeat];
        if (lvl === 2) voice(nextTime, snd.acc, FREQ_ACCENT, GAIN_ACCENT);
        else if (lvl === 1) voice(nextTime, snd.beat, FREQ_NORMAL, GAIN_NORMAL);
        // muted (0): schedule no sound, but still advance and light the dot
        visQueue.push({ t: nextTime, beat: curBeat });
        if (visQueue.length > 128) visQueue.shift(); // background-tab safety
      } else {
        voice(nextTime, snd.sub, FREQ_SUB, GAIN_SUB);
      }
      nextTime += (60 / bpm) / n;
      curSub++;
      if (curSub >= n) {
        curSub = 0;
        curBeat++;
        if (curBeat >= nb) { curBeat = 0; barDone(); }
      }
    }
  }

  function draw() {
    if (!running) return;
    var now = ctx.currentTime;
    var hit = null;
    while (visQueue.length && visQueue[0].t <= now) hit = visQueue.shift();
    if (hit) {
      litIndex = hit.beat;
      paintDots();
      App.emit('met:beat', { beat: hit.beat }); // context bar pulse
    }
    raf = requestAnimationFrame(draw);
  }

  function start(at) {
    if (running) return;
    try {
      ctx = App.getAudio(); // only ever called from click / keydown handlers
    } catch (err) {
      showErr('Could not start audio: ' + (err && err.message ? err.message : err));
      return;
    }
    if (!ctx) {
      showErr('Web Audio is not available in this browser.');
      return;
    }
    hideErr();
    if (!masterGain) {
      masterGain = ctx.createGain();
      masterGain.connect(ctx.destination);
    }
    masterGain.gain.value = vol / 100;
    curBeat = 0;
    curSub = 0;
    barCount = 0;
    visQueue.length = 0;
    litIndex = -1;
    nextTime = ctx.currentTime + 0.08;
    // a practice runner starts the click ON its first note (App.metronome.start)
    if (typeof at === 'number' && isFinite(at) && at > ctx.currentTime + 0.01) nextTime = at;
    lastBeatT = -1;
    App.emit('transport:claim', { owner: 'met' }); // one beat authority at a time
    running = true;
    App.wake.acquire('met');
    timer = setInterval(tick, TICK_MS);
    tick();
    raf = requestAnimationFrame(draw);
    els.startStop.textContent = 'Stop';
    setTrainerDisabled(true);
    updateTrainerStatus();
    setLive(true);
    App.emit('met:state', { running: true }); // context bar mirrors the transport
  }

  function stop() {
    if (timer) { clearInterval(timer); timer = null; }
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    running = false;
    App.wake.release('met');
    visQueue.length = 0;
    litIndex = -1;
    if (els.dots) paintDots();
    if (els.startStop) els.startStop.textContent = 'Start';
    setTrainerDisabled(false);
    updateTrainerStatus();
    setLive(false);
    App.emit('met:state', { running: false });
  }

  // the corner icon shows the running state (app.js listens to met:state)
  function setLive() { /* kept for call sites; met:state drives the icon */ }

  function toggle() { if (running) stop(); else start(); }

  // start/stop requested from anywhere (the context bar's transport button);
  // the emit happens synchronously inside the user's click, so getAudio is
  // still within the gesture
  App.on('met:toggle', function () { toggle(); });
  App.on('transport:claim', function (d) {
    if (d && d.owner === 'jam') jamOn = true;
    if (d && d.owner !== 'met' && running) stop();
  });
  App.on('jam:stopped', function () { jamOn = false; });

  // ONE METRONOME (2.3): the Neck and Keys practice runners use THIS click
  // instead of a tick of their own, and lock their notes to its beat, so the
  // corner metronome, the clef bar's button, the full-screen button and a
  // runner's Click box are the same thing: same tempo, same on / off.
  App.metronome = {
    running: function () { return running; },
    // start the click with its first beat at AudioContext time `at` (a
    // runner's first note); false when it cannot (no audio, Jam owns the beat)
    start: function (at) {
      if (running) return true;
      if (jamOn || !els.startStop) return false;
      start(at);
      return running;
    },
    stop: function () { if (running) stop(); },
    // the beat of the click's grid nearest to AudioContext time t (null while
    // stopped or before its first beat is scheduled)
    nearestBeat: function (t) {
      if (!running || lastBeatT < 0) return null;
      var len = 60 / bpm;
      return lastBeatT + Math.round((t - lastBeatT) / len) * len;
    },
    // put a RUNNING click on someone else's grid: its next beat sounds at
    // AudioContext time `at` and is beat `beat` of the bar (0 = the accent).
    // For a transport that owns the beat and keeps the click on it (the Beat
    // Pad, js/beatpad-engine.js): after a tempo change, or when the click is
    // switched on by hand while it plays. Pass an `at` beyond the look-ahead
    // (now + 0.25 s), so no click that is already scheduled sounds twice.
    // False while the click is stopped.
    sync: function (at, beat) {
      if (!running || !ctx) return false;
      if (typeof at !== 'number' || !isFinite(at) || at < ctx.currentTime + 0.02) return false;
      var nb = numBeats();
      curBeat = ((Math.round(beat || 0) % nb) + nb) % nb;
      curSub = 0;
      nextTime = at;
      lastBeatT = -1; // the grid is known again once this beat is scheduled
      return true;
    },
    link: link
  };

  // A practice runner's handle on the click. o = { running(): is the runner
  // playing, wantClick(): its Click box, setClick(on): tick / untick the box }.
  //  begin(t0)        Play pressed, first note at t0: the click is already on
  //                   -> returns the click's next beat (the run joins it);
  //                   Click ticked -> starts the click AT t0. Returns the
  //                   time the first note should sound.
  //  lock(t, bpm, onBeat) every note: a note on a beat snaps to the click's
  //                   grid (tempo trainer, a click started later), so the
  //                   two never drift apart.
  //  own()            true while the runner should sound its own tick (the
  //                   one click could not start, e.g. the Jam band owns it).
  //  end()            the run paused: the click stops if Play started it.
  //  toggle(on, at)   the Click box changed during a run.
  // The click switched on / off anywhere during a run ticks / unticks the box.
  function link(o) {
    var owns = false;
    App.on('met:state', function (d) {
      if (!o.running()) return;
      var on = !!(d && d.running);
      if (!on) owns = false;
      if (on !== !!o.wantClick()) o.setClick(on);
    });
    return {
      begin: function (t0) {
        owns = false;
        if (running) {
          var b = App.metronome.nearestBeat(t0), len = 60 / bpm;
          if (b === null) return t0;
          while (b < ctx.currentTime + 0.05) b += len;
          return b;
        }
        if (o.wantClick()) owns = App.metronome.start(t0);
        return t0;
      },
      lock: function (t, rbpm, onBeat) {
        if (!onBeat || !running || !ctx) return t;
        var b = App.metronome.nearestBeat(t), len = 60 / rbpm;
        if (b === null || Math.abs(b - t) > len / 2) return t;
        while (b < ctx.currentTime + 0.02) b += len;
        return b;
      },
      own: function () { return !!o.wantClick() && !running; },
      end: function () { if (owns) { owns = false; if (running) stop(); } },
      toggle: function (on, at) {
        if (!o.running()) return;
        if (on && !running) owns = App.metronome.start(at);
        else if (!on && running) { owns = false; stop(); }
      }
    };
  }

  // ---- tempo trainer UI ----

  function setTrainerDisabled(dis) {
    if (!els.trInc) return;
    els.trInc.disabled = dis;
    els.trBars.disabled = dis;
    els.trTarget.disabled = dis;
  }

  function updateTrainerStatus() {
    if (!els.trStatus) return;
    var text;
    var barWord = trainer.bars === 1 ? 'bar' : 'bars';
    if (!trainer.on) {
      text = 'Off — enable to raise the tempo automatically while the metronome runs.';
    } else if (running) {
      if (bpm >= trainer.target) {
        text = 'Target reached — holding at ' + bpm + ' BPM.';
      } else {
        var left = trainer.bars - (barCount % trainer.bars);
        text = 'Running: +' + trainer.inc + ' BPM in ' + left + (left === 1 ? ' bar' : ' bars') +
               ' (target ' + trainer.target + ' BPM).';
      }
    } else {
      text = '+' + trainer.inc + ' BPM every ' + trainer.bars + ' ' + barWord +
             ' until ' + trainer.target + ' BPM.';
    }
    els.trStatus.textContent = text;
  }

  function trainerNumChanged() {
    trainer.inc = clampInt(els.trInc.value, 1, 20, trainer.inc);
    trainer.bars = clampInt(els.trBars.value, 1, 16, trainer.bars);
    trainer.target = clampInt(els.trTarget.value, 30, 280, trainer.target);
    els.trInc.value = String(trainer.inc);
    els.trBars.value = String(trainer.bars);
    els.trTarget.value = String(trainer.target);
    saveTrainer();
    updateTrainerStatus();
  }

  // ---- module ----

  function init(rootEl) {
    App.injectCSS('met', CSS);
    load();
    rootEl.innerHTML = HTML;

    // stop when the APP goes away (minimized, screen off, browser tab hidden) —
    // in-app tab switches don't fire this, so the click keeps running there
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && running) stop();
    });

    els.bpmDisplay = $('met-bpm-display');
    els.slider = $('met-bpm-slider');
    els.sig = $('met-sig');
    els.dots = $('met-dots');
    els.subdiv = $('met-subdiv');
    els.vol = $('met-vol');
    els.volVal = $('met-vol-val');
    els.startStop = $('met-startstop');
    els.err = $('met-err');
    els.sndAcc = $('met-snd-acc');
    els.sndBeat = $('met-snd-beat');
    els.sndSub = $('met-snd-sub');
    els.trOn = $('met-tr-on');
    els.trInc = $('met-tr-inc');
    els.trBars = $('met-tr-bars');
    els.trTarget = $('met-tr-target');
    els.trStatus = $('met-tr-status');

    // populate selects (sig is a free-typed input; the datalist just suggests)
    var i, opts = '';
    for (i = 0; i < SIGS.length; i++) {
      opts += '<option value="' + SIGS[i] + '"></option>';
    }
    document.getElementById('met-sig-list').innerHTML = opts;
    opts = '';
    for (i = 0; i < SUBDIVS.length; i++) {
      opts += '<option value="' + SUBDIVS[i].id + '">' + SUBDIVS[i].label + '</option>';
    }
    els.subdiv.innerHTML = opts;
    opts = '';
    for (i = 0; i < SOUND_ORDER.length; i++) {
      opts += '<option value="' + SOUND_ORDER[i] + '">' + SOUND_NAMES[SOUND_ORDER[i]] + '</option>';
    }
    els.sndAcc.innerHTML = opts;
    els.sndBeat.innerHTML = opts;
    els.sndSub.innerHTML = opts;

    // initial values from persisted settings
    els.bpmDisplay.textContent = String(bpm);
    els.slider.value = String(bpm);
    els.sig.value = sig;
    els.subdiv.value = subdiv;
    els.sndAcc.value = snd.acc;
    els.sndBeat.value = snd.beat;
    els.sndSub.value = snd.sub;
    els.vol.value = String(vol);
    els.volVal.textContent = String(vol);
    els.trOn.checked = trainer.on;
    els.trInc.value = String(trainer.inc);
    els.trBars.value = String(trainer.bars);
    els.trTarget.value = String(trainer.target);

    // BPM controls
    $('met-m5').addEventListener('click', function () { setBpm(bpm - 5); });
    $('met-m1').addEventListener('click', function () { setBpm(bpm - 1); });
    $('met-p1').addEventListener('click', function () { setBpm(bpm + 1); });
    $('met-p5').addEventListener('click', function () { setBpm(bpm + 5); });
    // pointerdown (not click) so the tempo is measured at finger-down, and the
    // handler stays single-fire (no click listener alongside it)
    var tapBtn = $('met-tap');
    if (window.PointerEvent) {
      tapBtn.addEventListener('pointerdown', function (e) { e.preventDefault(); tap(); });
    } else {
      tapBtn.addEventListener('click', tap);
    }
    els.slider.addEventListener('input', function () { setBpm(els.slider.value); });

    // signature + dots — free-typed; applySig validates and normalizes
    els.sig.addEventListener('change', function () {
      applySig(this.value);
      this.value = sig; // show the normalized (or unchanged) signature
      App.emit('sig', { sig: sig, source: 'met' }); // context bar mirrors it
    });

    // click voices — persisted, used by the scheduler wherever the click runs
    function wireSnd(sel, key, storeKey) {
      sel.addEventListener('change', function () {
        snd[key] = SOUND_ORDER.indexOf(sel.value) !== -1 ? sel.value : 'beep';
        App.store.set(storeKey, snd[key]);
      });
    }
    wireSnd(els.sndAcc, 'acc', 'met.sndAcc');
    wireSnd(els.sndBeat, 'beat', 'met.sndBeat');
    wireSnd(els.sndSub, 'sub', 'met.sndSub');

    // the context bar (or anything else) changed the signature
    App.on('sig', function (d) {
      if (!d || d.source === 'met') return;
      applySig(d.sig);
      els.sig.value = sig;
    });

    els.dots.addEventListener('click', function (e) {
      var b = e.target.closest('.met-dot');
      if (!b) return;
      var idx = Array.prototype.indexOf.call(els.dots.children, b);
      if (idx < 0) return;
      levels[idx] = (levels[idx] + 2) % 3; // accent(2) -> normal(1) -> muted(0) -> accent
      paintDots();
      saveLevels();
    });

    // subdivision + volume
    els.subdiv.addEventListener('change', function () {
      subdiv = SUBN[els.subdiv.value] ? els.subdiv.value : 'quarter';
      App.store.set('met.subdiv', subdiv);
    });

    els.vol.addEventListener('input', function () {
      vol = clampInt(els.vol.value, 0, 100, vol);
      els.volVal.textContent = String(vol);
      if (masterGain) masterGain.gain.value = vol / 100;
      App.store.set('met.vol', vol);
    });

    // transport
    els.startStop.addEventListener('click', toggle);

    // trainer
    els.trOn.addEventListener('change', function () {
      trainer.on = els.trOn.checked;
      saveTrainer();
      updateTrainerStatus();
    });
    els.trInc.addEventListener('change', trainerNumChanged);
    els.trBars.addEventListener('change', trainerNumChanged);
    els.trTarget.addEventListener('change', trainerNumChanged);

    buildDots();
    updateTrainerStatus();
    if (trainer.on) { var tb = $('met-trbox'); if (tb) tb.open = true; } // a running plan stays in view

    // follow tempo changes made elsewhere (fretboard practice strip)
    App.on('tempo', function (d) {
      if (d.source === 'met') return;
      if (d.bpm !== bpm) setBpm(d.bpm);
    });
  }

  App.register('metronome', {
    init: init,
    // Deliberately KEEP the click running across in-app tab switches — that's
    // the point of a metronome while practicing on the fretboard or tuner.
    // Only the beat-dot animation pauses; visibilitychange (in init) stops
    // playback when the whole app is minimized or the screen turns off.
    onHide: function () {
      // keep the draw loop running across in-app tab switches: met:beat
      // drives the context-bar pulse AND the Theory tab's circle practice,
      // both of which live outside this panel. visibilitychange still stops
      // everything when the whole app hides.
    },
    onShow: function () {
      if (running && !raf) raf = requestAnimationFrame(draw);
    },
    onKey: function (e) {
      if (e.code === 'Space' || e.key === ' ' || e.key === 'Spacebar') {
        e.preventDefault();
        toggle();
      }
    }
  });
})();
