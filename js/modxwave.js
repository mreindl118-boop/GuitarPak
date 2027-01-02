/* THE MODX WAVE PAGE (3.1; Gear > MODX Wave; prefix mw-; docs/MODX-WAVE.md; suites modxwave, modxlink)
 *
 * The owner, 2026-12-31, about his MODX Wave app: "fix soundlab so that this is the gold standard". So this page shapes
 * the sound the MODX has now the way that app does: you see one wave and one note, and you pull them.
 *
 *   the stage   one wave (weight, movement, brightness, edge, shimmer), how a note starts and ends (start, ring-out,
 *               distance), Pitch, the Super Knob, the eight Scenes, the plain synth waves of a Part
 *   the side    Room (every Part an orb: nearer = louder, left / right, its ring = reverb) | Build (which keys play which
 *               Part; add, swap, take out) | Sounds (all factory sounds by kind, My sounds) | Inside (three live pictures)
 *   the faders  (3.2) EQ, Filter, Filter envelope, Envelope, Portamento, as on a synthesizer: the same settings as the dots
 *               on the wave and as Details, so they move together
 *   the keys    the 88 keys with the Parts over them and the LUMI's two octaves; a tap on a key plays it
 *   what plays  (3.3) while keys are down the line over the wave is their chord and how hard the last one was struck, and
 *               the Parts that sound light up in the Room and over the keys; with the real sound shown: how loud it comes
 *   Wheels      left of the keys: Bend, Mod and Expression, played with a finger each. They follow the MODX's own wheels,
 *               and Bend follows a LUMI key that is slid
 *   Details     every setting as a slider, for the whole sound or one Part
 *
 * WHERE THINGS COME FROM: the sound, Undo, Compare and every change = App.modx (js/modx.js: straight over MIDI, or
 * through the MODX Wave app on the same PC); the pictures' arithmetic = js/modx-look.js; the paint = js/modx-paint.js;
 * the MODX's own sound, only to look at = App.audioIn.listen (js/audioin.js: it never reaches the speakers).
 *
 * RULES
 * - `sel` = what is shaped: 0 = every Part that sounds together, else that Part. The page takes its colour.
 * - One hand at a time (`drag`). A pull is one Undo step. Shift = fine. Right-click, Delete or a double tap = put back.
 * - On a wide screen a picture can be grabbed anywhere (the nearest handle comes along); on a phone only the handles,
 *   so that a finger can still scroll the page. A fader: the mouse takes it anywhere, a finger only its knob.
 * - Nothing asks for a permission by itself: Connect and "Show the real sound" are buttons.
 * - One frame loop, and only while something moves; the MODX is read only while the page is on screen (App.modx.watch).
 */
(function () {
  'use strict';
  var A = window.App, X = A && A.modx, K = window.SLModxLook, P = window.SLModxPaint;
  if (!X || !K || !P) return;
  var S = A.store, PULLS = K.PULLS, NS = 'mw-', CUT = 0, ATT = 6, TEACH = /modx|montage/i;
  var SYNTH = 1896;                              // the factory "Saw Lead": what "Add a synth" puts into a free Part

  var TIPS = {
    cutoff: 'More is brighter, less is darker', resonance: 'A sharp peak where the brightness ends', attack: 'How slowly a note fades in', decay: 'How long it takes to settle',
    sustain: 'How loud a held note stays', release: 'How long a note rings after you let go', reverb: 'How big the room sounds', variation: 'How much of the second effect',
    pitch: 'In half steps: 12 is one octave', superKnob: 'The big knob on the MODX', mainVolume: 'The whole sound', dryLevel: 'The plain sound without effects', filterDepth: 'How much each note moves the brightness',
    filterAttack: 'How slowly the brightness opens', filterDecay: 'How long it takes to settle', filterSustain: 'How bright a held note stays', filterRelease: 'How the brightness closes after you let go',
    glide: 'Notes slide into each other', glideTime: 'How slowly they slide', monoPoly: 'Mono plays one note at a time, Poly plays chords', motionSeq: 'The motion sequencer for this Part', arpeggio: 'The arpeggio for this Part',
    keyboard: 'The keys play this Part', reverbLevel: 'How loud the reverb is for the whole sound', variationLvl: 'How loud the second effect is for the whole sound', arpeggioAll: 'Every arpeggio', motionAll: 'Every motion sequence',
    low: 'The bass of the Part', mid: 'The middle of the Part', high: 'The treble of the Part', volume: 'How loud the Part is', pan: 'Left or right', fromNote: 'The lowest key that plays it', toNote: 'The highest key that plays it'
  };
  var GROUPS = [
    ['Tone', ['cutoff', 'resonance', 'filterDepth', 'low', 'mid', 'high']], ['The shape of a note', ['attack', 'decay', 'sustain', 'release']],
    ['How the brightness moves', ['filterAttack', 'filterDecay', 'filterSustain', 'filterRelease']], ['Loudness and place', ['volume', 'pan', 'pitch', 'dryLevel']],
    ['Room and effects', ['reverb', 'variation', 'reverbLevel', 'variationLvl']], ['How it plays', ['keyboard', 'monoPoly', 'glide', 'glideTime', 'arpeggio', 'motionSeq']],
    ['The whole sound', ['superKnob', 'mainVolume', 'arpeggioAll', 'motionAll']], ['Master tone', ['mainLow', 'mainLowMid', 'mainMid', 'mainHighMid', 'mainHigh']],
    ['Knobs 1 to 8', ['knob1', 'knob2', 'knob3', 'knob4', 'knob5', 'knob6', 'knob7', 'knob8']],
    ['This Part’s knobs', ['partKnob1', 'partKnob2', 'partKnob3', 'partKnob4', 'partKnob5', 'partKnob6', 'partKnob7', 'partKnob8']]];

  // the faders, group by group. `all` = what the whole sound has in place of a Part's own (the MODX has both)
  var FADERS = [['eq', '', ['low', 'mid', 'high'], ['mainLow', 'mainLowMid', 'mainMid', 'mainHighMid', 'mainHigh']], ['filter', 'Filter', ['cutoff', 'resonance']],
    ['feg', 'Filter envelope', ['filterDepth', 'filterAttack', 'filterDecay', 'filterSustain', 'filterRelease']], ['env', 'Envelope', ['attack', 'decay', 'sustain', 'release']],
    ['slide', 'Portamento', ['glideTime']]];
  var SLIDE = ['glideTime', 'glide'];             // one fader for both: at its bottom Portamento is off
  // the wheels beside the keys: its name, the name when its value stands behind it, what is said about it
  var WHEELS = [['bend', 'Bend', 'Bend', ' half steps'], ['mod', 'Mod', 'Mod', ' · What it moves is up to the sound, often vibrato'], ['expr', 'Expression', 'Expr.', ' · How loud you play. Volume stays as it is']];

  // under a heading the names can be shorter than the MODX's own
  var LABELS = { variationLvl: 'Variation level', mainLow: 'Low', mainLowMid: 'Low mid', mainMid: 'Mid', mainHighMid: 'High mid', mainHigh: 'High', arpeggioAll: 'Every arpeggio', motionAll: 'Every motion sequence', motionSeq: 'Motion sequence', monoPoly: 'Mono or Poly' };
  var SHORT = { filterDepth: 'Depth', filterAttack: 'Attack', filterDecay: 'Decay', filterSustain: 'Sustain', filterRelease: 'Release', glideTime: 'Time' };
  function called(c) { return c.id === 'glide' ? 'Portamento' : c.id === 'glideTime' ? 'Portamento time' : c.name; }      // (the MODX's own word for it)
  function labelOf(id, c) { return LABELS[id] || (/^partKnob/.test(id) ? 'Knob ' + id.slice(-1) : called(c)); }

  var root = null, el = {}, shown = false;
  var sel = 0, side = 'room', feel = null, detail = false, freeze = false, octaves = S.get('mw.octaves', true) !== false;
  var T = K.stage(), L = K.look(), k = PULLS.map(function () { return 0; }), raw = k.slice();   // raw = the settings now, k = where the picture has them
  var drag = null, hot = -1, ghostUntil = 0, before = null, calmQ = null, wideQ = null;
  var dirty = { head: true, vals: true, side: true }, raf = 0, lastT = 0, still = 0, undoKey = '';

  function now() { return performance.now(); }
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function q(s) { return root.querySelector(s); }
  function all(s, r) { return Array.prototype.slice.call((r || root).querySelectorAll(s)); }
  function text(n, t) { if (n && n.textContent !== t) n.textContent = t; }
  function attr(n, a, v) { v = String(v); if (n.getAttribute(a) !== v) n.setAttribute(a, v); }
  function press(b, on) { attr(b, 'aria-pressed', !!on); b.classList.toggle('on', !!on); }
  function icon(n, s) { return A.icon ? A.icon(n, s || 18) : ''; }
  function ready() { var s = X.state(); return s === 'ready' || (s === 'reading' && X.known); }       // (a second reading does not take the page away)
  function names() { return X.parts(); }
  function nameOf(p) { var r = ''; names().forEach(function (x) { if (x.p === p) r = x.name; }); return r; }

  // a value the way a person reads it
  function show(id, v) {
    var c = X.ctl(id); if (v === null || !c) return '–';
    if (c.toggle) return id === 'monoPoly' ? (v ? 'Poly' : 'Mono') : v ? 'On' : 'Off';
    v = Math.round(v);
    if (id === 'pan') return v === 0 ? 'C' : v < 0 ? 'L' + -v : 'R' + v;
    if (id === 'fromNote' || id === 'toNote') return K.noteName(v);
    return c.min < 0 && v > 0 ? '+' + v : String(v);
  }

  // ------------------------------------------------------------------ the page
  function build() {
    root = document.getElementById('panel-modxwave');
    var b = function (id, label, more) { return '<button type="button" class="mw-btn" id="mw-' + id + '"' + (more || '') + '>' + label + '</button>'; };
    var grip = function (j) { var p = PULLS[j]; return '<div class="mw-grip" data-j="' + j + '" data-id="' + p.id + '" role="slider" tabindex="0" aria-orientation="' + (K.wavy(j) ? 'vertical' : 'horizontal') + '"></div>'; };
    var word = function (j) { var p = PULLS[j]; return '<span class="mw-word mw-w' + j + '" data-w="' + j + '"' + (K.wavy(j) ? ' style="--mw-at:' + p.at + '"' : '') + '></span>'; };
    var on = [4, 5, 0, 1, 7], nt = [6, 2, 3];
    var fader = function (id) { var c = X.ctl(id); return '<div class="mw-fader' + (c.min < 0 ? ' mid' : '') + (id === 'glideTime' ? ' mw-slide' : '') + '" data-id="' + id + '" role="slider" tabindex="0" aria-orientation="vertical" aria-label="' + esc(id === 'glideTime' ? 'Portamento' : called(c)) + '"><b></b><div class="mw-ftrack"><i></i><em></em></div><span>' + esc(SHORT[id] || labelOf(id, c)) + '</span></div>'; };
    var row = function (ids, of) { return '<div class="mw-frow"' + (of ? ' data-of="' + of + '"' : '') + '>' + ids.map(fader).join('') + '</div>'; };
    root.innerHTML =
      '<div class="mw sl-stage" id="mw" data-side="room">' +
      '<header class="mw-head"><h1 class="mw-h1"><span class="mw-hide">MODX Wave: </span><button type="button" class="mw-sound" id="mw-sound" title="Pick another sound">–</button></h1>' +
        '<button type="button" class="mw-way" id="mw-way" title="Open My gear"><i></i><span></span></button><span class="mw-told" id="mw-told" aria-hidden="true"></span>' +
      '<div class="mw-tools" role="group" aria-label="This sound">' + b('details', 'Details', ' aria-pressed="false"') + b('undo', icon('undo') + '<span>Undo</span>', ' title="One step back. Hold it for everything"') +
        b('compare', 'Compare', ' aria-pressed="false" title="Hear it as it was before your changes"') + b('again', 'Read again', ' title="Read the sound from the MODX again"') + b('freeze', 'Freeze', ' aria-pressed="false" title="Hold the picture still"') + '</div></header>' +
      '<div class="mw-hand" id="mw-hand" hidden><span></span><button type="button" class="mw-btn on" id="mw-over">Let it take over</button></div>' +
      '<div class="mw-grid">' +
      '<section class="mw-card mw-stagebox" id="mw-stage" aria-label="The wave">' +
        '<div class="mw-top"><b id="mw-who"></b><span id="mw-say"></span><div class="mw-played" id="mw-played" hidden><strong></strong><i title="How hard the last key was struck"><em></em></i><small></small></div>' +
          '<button type="button" class="mw-btn mw-small" id="mw-listen" hidden>Show the real sound</button><div class="mw-level" id="mw-level" role="img" aria-label="How loud the MODX comes in" title="How loud the MODX comes in, left and right" hidden><i></i><i></i><small></small></div></div>' +
        '<div class="mw-left"><div class="mw-pitch"><span class="mw-lab">Pitch</span><div class="mw-ptrack" id="mw-ptrack"><div id="mw-rungs"></div><div class="mw-pknob" id="mw-pknob" data-id="pitch" role="slider" tabindex="0" aria-label="Pitch"></div></div>' +
          b('oct', 'Octaves only', ' aria-pressed="true"') + '</div>' +
          '<div class="mw-super" id="mw-super" data-id="superKnob" role="slider" tabindex="0" aria-label="Super Knob"><canvas></canvas><span class="mw-lab">Super Knob</span><b></b></div></div>' +
        '<div class="mw-pics"><div class="mw-syn" id="mw-syn" hidden></div>' +
          '<div class="mw-pic mw-wave" id="mw-wave"><canvas></canvas><span class="mw-cap">One wave</span>' + on.map(word).join('') + on.map(grip).join('') + '</div>' +
          '<div class="mw-pic mw-note" id="mw-note"><canvas></canvas><span class="mw-cap" id="mw-notecap"></span>' + nt.map(word).join('') + nt.map(grip).join('') + '</div></div>' +
        '<div class="mw-scenes" id="mw-scenes" role="group" aria-label="Scenes">' + [1, 2, 3, 4, 5, 6, 7, 8].map(function (n) { return '<button type="button" class="mw-scene" data-scene="' + n + '" aria-label="Scene ' + n + '"><b>' + n + '</b><canvas></canvas><i></i></button>'; }).join('') + '</div>' +
      '</section>' +
      '<section class="mw-faders" id="mw-faders" aria-label="Faders"><div class="mw-fwho" id="mw-fwho"></div>' + FADERS.map(function (g) {
        return '<div class="mw-card mw-fgroup mw-f-' + g[0] + '" role="group" aria-labelledby="mw-f-' + g[0] + '"><div class="mw-fhead"><h2 id="mw-f-' + g[0] + '">' + g[1] + '</h2>' + (g[0] === 'slide' ? '' : '<svg viewBox="0 0 120 28" preserveAspectRatio="none" aria-hidden="true"><path/><path/></svg>') + '</div>' +
          row(g[2], g[3] && 'part') + (g[3] ? row(g[3], 'all') : '') + '</div>'; }).join('') + '</section>' +
      '<section class="mw-card mw-side" id="mw-side"><div class="mw-tabs" role="tablist" aria-label="More about this sound">' +
        [['room', 'Room'], ['build', 'Build'], ['sounds', 'Sounds'], ['inside', 'Inside'], ['touch', 'LUMI']].map(function (t) { return '<button type="button" class="mw-btn" role="tab" id="mw-tab-' + t[0] + '" data-side="' + t[0] + '" aria-controls="mw-' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>' +
        '<p class="mw-hint" id="mw-hint"></p>' +
        '<div class="mw-room" id="mw-room" role="tabpanel" aria-labelledby="mw-tab-room"><svg class="mw-circles" aria-hidden="true"></svg><div class="mw-you" aria-hidden="true"><i></i>you</div><div id="mw-orbs"></div></div>' +
        '<div class="mw-build" id="mw-build" role="tabpanel" aria-labelledby="mw-tab-build" hidden></div>' +
        '<div class="mw-sounds" id="mw-sounds" role="tabpanel" aria-labelledby="mw-tab-sounds" hidden></div>' +
        '<div class="mw-inside" id="mw-inside" role="tabpanel" aria-labelledby="mw-tab-inside" hidden>' +
          '<figure><figcaption>Made of</figcaption><canvas id="mw-made"></canvas><span>deep</span><span>bright</span></figure>' +
          '<figure><figcaption>Last 4 seconds</figcaption><canvas id="mw-flow"></canvas><span class="mw-green">green line: how bright</span></figure>' +
          '<figure><figcaption>Space</figcaption><canvas id="mw-space"></canvas><span>left</span><span>right</span></figure><p class="mw-deaf" id="mw-deaf" hidden></p></div>' +
        '<div id="mw-touch" role="tabpanel" aria-labelledby="mw-tab-touch" hidden></div>' +
      '</section>' +
      '<section class="mw-card mw-detail" id="mw-detail" hidden aria-label="Every setting"></section>' +
      '<section class="mw-card mw-keys" id="mw-keys" aria-label="Which keys play what"><div class="mw-wheels" id="mw-wheels" role="group" aria-label="Wheels">' + WHEELS.map(function (w) {
        return '<div class="mw-wheel" data-wheel="' + w[0] + '" role="slider" tabindex="0" aria-orientation="vertical" aria-label="' + w[1] + '"><div><canvas></canvas></div><span>' + w[1] + '</span><b></b></div>'; }).join('') + '</div>' +
        '<div class="mw-bars" id="mw-bars"></div><div class="mw-kbd" id="mw-kbd"><canvas></canvas><div class="mw-lumi" id="mw-lumi" role="slider" tabindex="0" hidden></div></div>' +
        '<div class="mw-pill" id="mw-pill" hidden><button type="button" data-lumi="-1" aria-label="The LUMI one octave down">◀</button><b></b><button type="button" data-lumi="1" aria-label="The LUMI one octave up">▶</button><button type="button" class="mw-pbend" data-do="bend"><i></i><span></span></button>' +
          '<button type="button" class="mw-pline" data-do="touch" aria-label="How a LUMI key feels" title="How far it bends, and its line"><svg viewBox="0 0 10 10" preserveAspectRatio="none" aria-hidden="true"><path/></svg></button></div></section>' +
      '<div class="mw-cover" id="mw-cover" hidden></div>' +
      '</div>' +
      '<footer class="mw-foot"><span id="mw-status" role="status" aria-live="polite"></span><span class="mw-tip mw-mouse">Right-click or double-tap a handle: put it back</span><span class="mw-tip mw-touch">Double-tap a handle: put it back</span><span class="mw-tip">STORE on the MODX keeps it</span></footer></div>';
    ['mw', 'sound', 'way', 'details', 'undo', 'compare', 'again', 'freeze', 'hand', 'over', 'stage', 'faders', 'fwho', 'who', 'say', 'played', 'listen', 'level', 'ptrack', 'rungs', 'pknob', 'oct', 'super', 'syn', 'wave', 'note', 'notecap', 'scenes', 'side', 'hint', 'room', 'orbs', 'build', 'sounds', 'inside', 'touch', 'made', 'flow', 'space', 'deaf', 'detail', 'keys', 'wheels', 'bars', 'kbd', 'lumi', 'pill', 'cover', 'status', 'told']
      .forEach(function (id) { el[id] = document.getElementById(id === 'mw' ? 'mw' : NS + id); });
    el.grips = PULLS.map(function (p, j) { return q('.mw-grip[data-j="' + j + '"]'); });
    el.words = PULLS.map(function (p, j) { return q('.mw-word[data-w="' + j + '"]'); });
    el.pads = all('.mw-scene'); el.tabs = all('[role=tab]');
    groups = all('.mw-fgroup', el.faders).map(function (g, i) {
      var kind = FADERS[i][0]; return { kind: kind === 'feg' ? 'env' : kind, head: g.querySelector('h2'), lines: all('path', g), rows: all('.mw-frow', g).map(function (r) {
        return { n: r, of: r.dataset.of, list: all('.mw-fader', r).map(function (n) { return { n: n, id: n.dataset.id, slide: n.classList.contains('mw-slide'), b: n.firstChild, at: 0, key: '' }; }) }; }) };
    });
    PULLS.forEach(function (p, j) { el.words[j].style.setProperty('--mw-c', P.css(P.mix(P.DIM, P.TINT[p.id], 0.6))); });
    calmQ = window.matchMedia('(prefers-reduced-motion: reduce)'); wideQ = window.matchMedia('(min-width: 900px)');
    feel = window.SLLumiPanel ? SLLumiPanel.mount(el.touch, { said: function () { if (side === 'touch') mark('side'); } }) : null;
    wire();
  }

  // ------------------------------------------------------------------ canvases: sharp, and only as big as they are on screen
  var pics = {};
  function pic(name, c) { return pics[name] || (pics[name] = { c: c, g: c.getContext('2d'), w: 0, h: 0, d: 0 }); }
  function fit(name, c) {
    var p = pic(name, c), d = Math.min(2, window.devicePixelRatio || 1);
    if (p.stale !== false) {
      p.stale = false; var w = c.clientWidth, h = c.clientHeight;
      if (w !== p.w || h !== p.h || d !== p.d) { p.w = w; p.h = h; p.d = d; c.width = Math.round(w * d); c.height = Math.round(h * d); }
    }
    p.g.setTransform(p.d, 0, 0, p.d, 0, 0);
    return p.w > 0 && p.h > 0 ? p : null;
  }
  function resized() { for (var n in pics) pics[n].stale = undefined; box.w = 0; dirty.vals = dirty.side = true; go(); }

  // ------------------------------------------------------------------ the frame loop
  function go() { still = 0; if (!raf && shown) { lastT = 0; raf = requestAnimationFrame(frame); } }
  function mark(what) { dirty[what] = true; go(); }
  function read() { var ok = ready(); PULLS.forEach(function (p, j) { var c = X.ctl(p.id), v = ok && c ? X.value(p.id, sel) : null; raw[j] = v === null ? 0 : K.frac(c.min, c.max, v); }); return ok; }

  function frame(t) {
    raf = 0; if (!shown) return;
    var dt = lastT ? (t - lastT) / 1000 : 0.016, ok = read(), at, n = now(), y = null, moving; lastT = t;
    T.calm = calmQ.matches;
    PULLS.forEach(function (p, j) { k[j] = T.spring(p.id, raw[j]); });
    var w = fit('wave', el.wave.firstChild), nt = fit('note', el.note.firstChild);
    var u = [X.undo, X.comparing()].join(); if (u !== undoKey) { undoKey = u; dirty.head = true; }
    if (dirty.head) paintHead();
    if (dirty.vals) { dirty.vals = false; paintVals(); }
    if (dirty.side) { dirty.side = false; paintSide(); }
    if (T.ghost && !(drag && drag.j >= 0) && n > ghostUntil) { T.ghost = null; before = null; }
    if (w) {
      at = P.waveAt(w.w, w.h);
      if (drag && drag.j >= 0 && K.wavy(drag.j)) y = drag.y - drag.top - (P.onWave(drag.j, T, at).y - T.bend[drag.j]);
      T.step(dt, n, { k: raw, ready: ok, of: X.sound + '|' + sel, held: drag && drag.j >= 0 ? drag.j : -1, want: y });
      T.lines(at.amp, at.w);
      var tone = P.warm(P.part(sel), k[CUT]), ghost = !T.ghost ? 0 : drag && drag.j >= 0 ? 1 : Math.min(1, (ghostUntil - n) / 2000);
      P.wave(w.g, w.w, w.h, T, { k: k, tone: tone, hot: hot, ghost: ghost });
      if (nt) P.note(nt.g, nt.w, nt.h, T, { k: k, tone: tone, hot: hot });
      if (ok) PULLS.forEach(function (p, j) {
        var on = K.wavy(j), b = on ? w : nt; if (!b) return;
        var c = on ? P.onWave(j, T, at) : P.onNote(j, k, P.noteAt(nt.w, nt.h)); c.y = clamp(c.y, 10, b.h - 10);
        P.dot(b.g, c.x, c.y, P.TINT[p.id], k[j], hot === j);
        el.grips[j].style.transform = 'translate(' + c.x.toFixed(1) + 'px,' + c.y.toFixed(1) + 'px)'; el.grips[j].px = c.x;
      });
      paintWords(ok); paintKnob(ok); paintFaders(ok); if (ok) paintScene(X.scene, true);
      if (side === 'room' && !detail) paintRoom();
      if (side === 'inside' && !detail) paintInside(n, tone);
      paintSay(); paintLevel();
    }
    moving = T.stir > 0.004 || !!drag || !!T.ghost || (!freeze && !L.quiet) || (side === 'inside' && lively()) || dirty.head || dirty.vals || dirty.side;
    still = moving ? 0 : still + 1;
    if (still < 20) raf = requestAnimationFrame(frame);
  }
  function lively() { for (var i = 0; i < K.HIST; i += 2) if (L.history[i] > 0.0008) return !freeze; return false; }

  // ------------------------------------------------------------------ the words
  function word(j) {
    var p = PULLS[j], v = k[j], mine = drag && drag.j === j;
    if (mine && drag.moved) return drag.moved > 0 ? p.more : p.less;
    if (Math.abs(v) < 0.2) return hot === j && !mine ? p.low + ' / ' + p.high : p.name;
    return v > 0 ? p.high : p.low;
  }
  function paintWords(ok) {
    PULLS.forEach(function (p, j) {
      text(el.words[j], ok ? word(j) : ''); el.words[j].classList.toggle('on', hot === j);
      attr(el.grips[j], 'aria-valuetext', ok ? word(j) + ', ' + show(p.id, X.value(p.id, sel)) : '');
    });
  }
  function paintSay() {
    var s = '', e = !!ear || fed, how = wideQ.matches ? 'Grab it anywhere' : 'Pull its dots';
    if (ready()) s = X.comparing() ? 'The sound before your changes' : T.ghost ? 'Dashed line: before your pull' : freeze ? 'The picture stands still' : !L.quiet && e ? (T.several ? 'Several notes at once' : L.pitch) :
      T.guessed ? 'Its new wave. Play a note to hear it' : T.everHeard ? 'The last wave you played. ' + how : e ? 'Play a note to see its wave. ' + how : wideQ.matches ? 'Grab the wave anywhere and pull' : 'Pull the dots on the wave';
    text(el.say, s);
    text(el.notecap, T.taking ? 'Last 4 seconds' : T.note ? 'Last 4 seconds: your last note' : 'How a note starts and ends');
  }
  // what the hand just did, in the foot, and beside the name while the foot is out of sight (the class `low`)
  var statusT = 0;
  function status(s, bad) {
    [el.status, el.told].forEach(function (n) { text(n, s); n.classList.toggle('bad', !!bad); n.classList.remove('sure'); });
    clearTimeout(statusT); if (s) statusT = setTimeout(function () { status(''); }, bad ? 9000 : 6000);
  }
  // the MODX's own word. That it has a change only puts a tick behind what was said about it, which can still be read then
  function noted(t) {
    if (!t.bad && /^Checked/.test(t.text) && el.status.textContent) { if (!el.status.classList.contains('bad')) [el.status, el.told].forEach(function (n) { n.classList.add('sure'); }); return; }
    status(t.text.replace(/^Glide( time)?\b/, 'Portamento'), t.bad);
  }
  function tell(id, p) { var c = X.ctl(id); if (c) status((p ? 'Part ' + p + ' · ' : '') + called(c) + ' ' + show(id, X.value(id, p === undefined ? sel : p)) + (TIPS[id] ? ' · ' + TIPS[id] : '')); }
  function tellSlide(p) { var v = slideAt(p); if (v) tell('glideTime', p); else status((p ? 'Part ' + p + ' · ' : '') + 'Portamento off'); }

  // ------------------------------------------------------------------ the head, and what is missing
  function paintHead() {
    dirty.head = false;
    var st = X.state(), via = X.via, link = via === 'link', ok = ready(), un = X.undo, cmp = X.comparing(), parts = names();
    if (sel && ok && !parts.some(function (p) { return p.p === sel; })) sel = 0;
    if (leaving && X.sound && X.sound !== leaving.name) { last = leaving.no; leaving = null; }
    text(el.sound, X.sound || (ok ? 'No name' : 'MODX')); el.sound.disabled = !ok && !link;
    text(el.way.lastChild, link ? 'through the ' + X.app + ' app' : ok ? 'straight over MIDI' : st === 'reading' || st === 'looking' ? 'one moment' : 'not connected');
    el.way.dataset.ok = ok; el.way.title = X.port ? X.port + ' · open My gear' : 'Open My gear';
    el.undo.disabled = !un || !ok; el.compare.disabled = !ok || (!un && !cmp); el.again.disabled = st !== 'ready' && st !== 'silent'; el.details.disabled = !ok && !detail; el.freeze.disabled = !ok && !freeze; press(el.compare, cmp);
    el.hand.hidden = !X.waiting(); if (X.waiting()) text(el.hand.firstChild, 'The ' + X.app + ' app is open too. Your changes stay when it takes over.');
    text(el.who, sel ? nameOf(sel) || 'Part ' + sel : 'The whole sound'); el.mw.style.setProperty('--mw-c', P.css(P.part(sel)));
    var c = P.part(sel); el.mw.style.setProperty('--mw-soft', P.css(c, 0.28)); el.mw.classList.toggle('compare', cmp);
    el.mw.dataset.state = st; cover(st, ok); paintListen(); paintWho();
    dirty.vals = dirty.side = true;
  }
  var coverKey = '', lookT = 0;
  function cover(st, ok) {
    if (st === 'looking') { clearTimeout(lookT); lookT = setTimeout(function () { if (shown) mark('head'); }, 1000); }
    var c = null, how = SLConnect.state().k, p = X.progress, rig = A.rig;
    if (!ok) c = st === 'reading' ? ['Reading the sound', '', '', p === null ? -1 : Math.round(p)] :
      st === 'looking' || st === 'off' && X.via !== 'link' ? ['Looking for your MODX', '', '', -1] :
      st === 'connect' && how === 'busy' ? ['Allow MIDI in your browser', 'The question is by the address bar.', ''] :
      st === 'connect' && how === 'denied' ? ['MIDI is blocked for this page', 'Press the icon left of the address, allow MIDI devices, then try again.', '<button type="button" class="mw-btn on" data-do="connect">Try again</button>'] :
      st === 'connect' ? ['Connect your MODX', 'Switch it on first. Your browser asks once if soundLAB may use MIDI.', '<button type="button" class="mw-btn on" data-do="connect">Connect my gear</button>'] :
      st === 'nosysex' ? ['MIDI is only half allowed', 'soundLAB needs “control and reprogram MIDI devices” to read the sound.', '<button type="button" class="mw-btn on" data-do="connect">Try again</button>'] :
      st === 'unsupported' ? ['This browser cannot reach the MODX', /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ?
        'Safari and Chrome on iPad and iPhone have no MIDI. Open soundLAB in a browser app that has it (MIDIWeb Browser in the App Store), with the MODX on a USB camera adapter.' : 'Open soundLAB in Chrome or Edge.', ''] :
      st === 'other' ? ['Another soundLAB window has your gear', '', '<button type="button" class="mw-btn on" data-do="take">Use this window</button>'] :
      st === 'silent' ? ['The MODX does not answer', 'Is it on, and is its cable in?', '<button type="button" class="mw-btn on" data-do="again">Try again</button><button type="button" class="mw-btn" data-do="gear">Open My gear</button>'] :
      st === 'paused' ? ['The ' + X.app + ' app rests for a moment', 'Another program is working with the MODX. It goes on by itself.', ''] :
      ['No MODX found', X.via === 'link' ? 'Switch the MODX on.' : 'Switch it on, then let soundLAB look for it.', X.via === 'link' ? '' : '<button type="button" class="mw-btn on" data-do="find">Find my gear</button><button type="button" class="mw-btn" data-do="gear">Open My gear</button>'];
    var key = c ? c.slice(0, 3).join('|') + (c[3] === undefined ? '' : c[3] < 0 ? '?' : 'p') : '';
    if (key !== coverKey) {
      coverKey = key; el.cover.hidden = !c;
      if (c) el.cover.innerHTML = '<div class="mw-coverbox" role="status"><h2>' + esc(c[0]) + '</h2>' + (c[1] ? '<p>' + esc(c[1]) + '</p>' : '') + (c[3] !== undefined ? '<div class="mw-load' + (c[3] < 0 ? ' wait' : '') + '"><i></i></div>' : '') + (c[2] ? '<div class="mw-row">' + c[2] + '</div>' : '') + '</div>';
    }
    if (c && c[3] >= 0) { var bar = el.cover.querySelector('.mw-load i'); if (bar) bar.style.width = c[3] + '%'; }
    el.mw.classList.toggle('off', !ok); el.mw.classList.toggle('reading', st === 'reading' && !ok);
    if (rig && rig.owner === false) el.mw.classList.add('off');
  }
  function onCover(e) {
    var b = e.target.closest('[data-do]'); if (!b) return;
    var what = b.dataset.do;
    if (what === 'connect') { if (A.midi && A.midi.ready && !A.midi.sysexOk) location.reload(); else SLConnect.connect().then(again, again); again(); }
    else if (what === 'take' && A.rig) A.rig.take(); else if (what === 'gear') A.switchTo('rig'); else if (what === 'find' || what === 'again') { if (X.via !== 'link' && A.rig) A.rig.probe({ all: true }).then(again, again); X.again(); again(); }
    function again() { mark('head'); }
  }

  // ------------------------------------------------------------------ the values: Pitch, Super Knob, Scenes, keys
  function reach(ids, p) {      // how far a pull can still go each way, so that turning round answers at once
    return ids.map(function (id) {
      var c = X.ctl(id), lo = 0, hi = 0; if (!c) return [0, 0];
      (c.whole ? [0] : X.targets(p)).forEach(function (t) { var v = X.get(id, t); if (v !== null) { lo = Math.min(lo, c.min - v); hi = Math.max(hi, c.max - v); } });
      return [lo, hi];
    });
  }
  // every Part moves by the same amount and they stop together, so the intervals between them stay
  function pitchRoom() { var v = X.targets(sel).map(function (p) { return X.get('pitch', p); }).filter(function (x) { return x !== null; }); return v.length ? [-24 - Math.min.apply(null, v), 24 - Math.max.apply(null, v)] : [0, 0]; }
  function pitchMove(by, room) {
    if (!octaves) return clamp(Math.round(by), Math.min(0, room[0]), Math.max(0, room[1]));
    var n = Math.round(by / 12); while (n > 0 && n * 12 > room[1]) n--; while (n < 0 && n * 12 < room[0]) n++; return n * 12;
  }
  function paintVals() {
    var ok = ready(), v = ok ? X.value('pitch', sel) : null, i, o, h = '', n;
    press(el.oct, octaves); text(el.oct, octaves ? 'Octaves only' : 'Half steps');
    n = v === null ? 0 : Math.round(v); el.pknob.style.setProperty('--mw-p', ((n + 24) / 48).toFixed(4)); text(el.pknob, v === null ? '' : show('pitch', n)); el.ptrack.classList.toggle('steps', !octaves);
    for (i = -4; i <= 4; i++) { o = n + i * 12; if (o < -24 || o > 24 || v === null) continue; h += '<i style="--mw-p:' + ((o + 24) / 48).toFixed(4) + '">' + (i ? '<em>' + (i > 0 ? '+' : '−') + Math.abs(i) + '<small> oct</small></em>' : '') + '</i>'; }
    if (el.rungs.dataset.h !== h) { el.rungs.dataset.h = h; el.rungs.innerHTML = h; }
    slider(el.pknob, 'pitch', sel); slider(el.super, 'superKnob', 0); text(el.super.querySelector('b'), ok ? show('superKnob', X.value('superKnob', 0)) : '–');
    PULLS.forEach(function (p, j) { slider(el.grips[j], p.id, sel); attr(el.grips[j], 'aria-label', p.name + ' (' + (X.ctl(p.id) || { name: p.id }).name + ')'); });
    paintSynth(ok); if (ok && (!X.can('waves') || X.waves(synthPart()) !== 0)) X.wantScenes();      // the waves first: they are the ones to press
    for (i = 1; i <= 8; i++) paintScene(i, X.scene === i);
    groups.forEach(function (g) { g.rows.forEach(function (r) { r.list.forEach(function (f) { slider(f.n, f.id, sel); if (f.slide && ok && !slideAt(sel)) { attr(f.n, 'aria-valuenow', 0); attr(f.n, 'aria-valuetext', 'Off'); } }); }); });
    paintKeys(ok); if (detail) paintDetail();
  }
  function slider(n, id, p) {
    var c = X.ctl(id), v = c && ready() ? X.value(id, p) : null; if (!c) return;
    attr(n, 'aria-valuemin', c.min); attr(n, 'aria-valuemax', c.max); if (v !== null) { attr(n, 'aria-valuenow', Math.round(v)); if (!n.classList.contains('mw-grip')) attr(n, 'aria-valuetext', show(id, v)); }
  }
  function paintKnob(ok) {
    var p = fit('super', el.super.firstChild), v = ok ? X.value('superKnob', 0) : null; if (!p) return;
    var s = T.spring('super', (v || 0) / 127), on = (drag && drag.el === el.super) || over === el.super, key = [s.toFixed(3), v === null, on, p.w, p.d].join(); if (key === p.key) return;
    p.key = key; P.knob(p.g, p.w, p.h, v === null ? null : s, on);
  }
  function sceneShape(n) {
    var any = false, s = PULLS.map(function (p) { var v = X.sceneValue(n, p.id), c = X.ctl(p.id); if (v === null) return 0; any = true; return K.frac(c.min, c.max, v); });
    return any ? s : null;
  }
  function paintScene(n, here) {
    var b = el.pads[n - 1], p; if (!b) return;
    if (b.classList.contains('here') !== here) { b.classList.toggle('here', here); attr(b, 'aria-pressed', here); }
    p = fit('scene' + n, b.querySelector('canvas')); if (!p) return;
    P.scene(p.g, p.w, p.h, T, !ready() ? null : here ? k : sceneShape(n), here ? P.part(sel) : P.DIM, here);
  }

  // ------------------------------------------------------------------ the faders: EQ, filter, envelopes, Portamento
  var groups = [], whoKey = '';
  // Portamento: how slow (1-127), or 0 = off
  function slideAt(p) { var on = X.value('glide', p), v = X.value('glideTime', p); return v === null || on === null ? null : on >= 0.5 ? v : 0; }
  function paintFaders(ok) {
    var held = hot >= 0 ? PULLS[hot].id : '';
    groups.forEach(function (g) {
      var line = '';
      g.rows.forEach(function (r) {
        var here = !r.of || (r.of === 'part') === sel > 0; if (r.n.hidden === here) r.n.hidden = !here; if (!here) return;
        var vals = r.list.map(function (f) {
          var c = X.ctl(f.id), v = !c || !ok ? null : f.slide ? slideAt(sel) : X.value(f.id, sel), lo = c ? c.min : 0, wide = c ? c.max - lo : 1, mid = -Math.min(0, lo) / wide, to = v === null ? mid : (v - lo) / wide, mine = !!drag && drag.el === f.n, key;
          if (mine) T.forgetSpring('f ' + f.id);           // the knob stays under the hand
          f.at = T.spring('f ' + f.id, to); key = f.at.toFixed(4) + '|' + v;
          if (key !== f.key) {
            f.key = key; f.n.style.setProperty('--mw-p', f.at.toFixed(4)); f.n.style.setProperty('--mw-from', Math.min(mid, f.at).toFixed(4)); f.n.style.setProperty('--mw-len', Math.abs(f.at - mid).toFixed(4));
            text(f.b, f.slide && v === 0 ? 'Off' : show(f.id, v)); f.n.classList.toggle('rest', !v || Math.round(v) === 0);
          }
          f.n.classList.toggle('on', mine || held === f.id);
          return clamp((f.at - mid) / (1 - mid), -1, 1);
        });
        if (g.lines.length) line = vals;
        if (g.kind === 'eq') text(g.head, r.of === 'all' ? 'Master EQ' : 'Part EQ');
      });
      if (!line) return; var key = line.map(function (v) { return v.toFixed(3); }).join();
      if (key !== g.key) { g.key = key; P.mini(g.kind, line).reverse().forEach(function (d, i) { g.lines[i].setAttribute('d', d); }); }
    });
  }
  // on a smaller screen the faders are far from the Room: they say whose they are, and a tap picks another Part
  function paintWho() {
    var list = ready() ? names() : [], key = sel + '|' + list.map(function (p) { return p.p + p.name; }).join('|'); if (key === whoKey) return; whoKey = key;
    el.fwho.innerHTML = '<b>' + esc(sel ? sel + '  ' + nameOf(sel) : 'The whole sound') + '</b><div role="group" aria-label="Which Part">' + [{ p: 0, name: 'The whole sound' }].concat(list).map(function (p) {
      return '<button type="button" class="mw-chip' + (sel === p.p ? ' on' : '') + '" data-pick="' + p.p + '" aria-pressed="' + (sel === p.p) + '" style="--mw-c:' + P.css(P.part(p.p)) + '" aria-label="' + (p.p ? 'Part ' + p.p + ', ' : '') + esc(p.name) + '">' + (p.p || 'All') + '</button>'; }).join('') + '</div>';
  }

  // ------------------------------------------------------------------ the plain waves of a synthesizer, soft on the left, sharp on the right
  function synthPart() { var p = 0; if (sel) return sel; names().forEach(function (x) { if (!p && X.waves(x.p) >= 0) p = x.p; }); return p || (names()[0] || { p: 0 }).p; }
  function freePart() { var used = names().map(function (x) { return x.p; }), p; for (p = 1; p <= 8; p++) if (used.indexOf(p) < 0) return p; return 0; }
  function curve(at) { var d = '', i; for (i = 0; i <= 48; i++) d += (i ? 'L' : 'M') + (2 + 40 * i / 48).toFixed(1) + ' ' + (11 - 8.5 * at(i * 1.999 / 48)).toFixed(1); return d; }
  var synKey = '';
  function paintSynth(ok) {
    var on = ok && X.can('waves') && names().length > 0, p, st, at, h = '', free, key; el.syn.hidden = !on; el.mw.classList.toggle('waves', on); if (!on) { synKey = ''; return; }
    p = synthPart(); st = X.waves(p); at = X.waveNow(p); free = freePart(); key = [p, st, at, free, X.sound, names().map(function (x) { return x.p + x.name; })].join('|'); if (key === synKey) return; synKey = key;
    h = '<div class="mw-synhead"><b>Synth wave</b>' + (names().length > 1 ? '<div>' + names().slice(0, 8).map(function (x) {
      return '<button type="button" class="mw-chip' + (x.p === p ? ' on' : '') + '" data-part="' + x.p + '" style="--mw-c:' + P.css(P.part(x.p)) + '" title="' + esc(x.name) + '" aria-label="Part ' + x.p + ', ' + esc(x.name) + '">' + x.p + '</button>'; }).join('') + '</div>' : '<span>' + esc(nameOf(p)) + '</span>') + '</div>';
    if (st === 1) h += '<div class="mw-raws" style="--mw-c:' + P.css(P.part(p)) + '">' + K.RAWS.map(function (r, i) {
      return '<button type="button" class="mw-raw' + ((r.no === at || (!i && !K.RAWS.some(function (q) { return q.no === at; }))) ? ' on' : '') + '" data-raw="' + i + '"><svg viewBox="0 0 44 22" aria-hidden="true"><path d="' + (r.at ? curve(r.at) : 'M27.5 5.5A7 7 0 1 0 29 11M27.5 1v5h-5') + '"/></svg>' + r.name + '</button>'; }).join('') +
      (free ? '<button type="button" class="mw-raw" data-addsyn="' + free + '" title="A new Part with a synth sound"><svg viewBox="0 0 44 22" aria-hidden="true"><path d="M22 4v14M15 11h14"/></svg>Add</button>' : '') + '</div>';
    else h += '<p>' + (st ? 'FM or drums: this Part has no wave to swap.' : 'Reading its waves') + '</p>' + (st && free ? '<button type="button" class="mw-btn mw-small" data-addsyn="' + free + '">+ Add a synth</button>' : '');
    el.syn.innerHTML = h;
  }
  function useWave(i) {
    var p = synthPart(), r = K.RAWS[i]; if (!p || !r || X.waves(p) !== 1) return; if (sel !== p) pick(p);
    if (!X.putWave(p, r.no)) return;
    status(i ? r.name + ' wave in Part ' + p + '. Original brings the old one back' : 'Part ' + p + ' has its own wave back');
    if (i) { read(); T.guess(K.rawTone(r), raw, X.sound + '|' + sel); T.guessed = true; } else T.guessed = false;
    mark('vals');
  }

  // ------------------------------------------------------------------ the sound itself: only looked at
  var ear = null, looks = 0, fed = false;
  function listen(ask) { if (A.audioIn && A.audioIn.listen) A.audioIn.listen('modxwave', TEACH, ask); }
  function hearNow() {
    var e = shown && A.audioIn && A.audioIn.ear ? A.audioIn.ear('modxwave') : null; if (e && ear && ear.source === e.source) return;
    if (ear) { try { ear.source.disconnect(ear.split); } catch (x) { /* gone already */ } ear = null; L.forget(); T.hear(L, raw, false, now()); }
    clearInterval(looks); looks = 0;
    if (e) {
      var c = e.context, sp = c.createChannelSplitter(2), a = c.createAnalyser(), b = c.createAnalyser(); a.fftSize = b.fftSize = K.N; a.smoothingTimeConstant = b.smoothingTimeConstant = 0;
      e.source.connect(sp); sp.connect(a, 0); sp.connect(b, 1); ear = { source: e.source, split: sp, a: a, b: b, c: c, at: c.currentTime, stereo: e.stereo };
      looks = setInterval(lookNow, 33);
    }
    paintListen(); go();
  }
  function lookNow() {
    if (!ear || freeze || !shown) return;
    var t = ear.c.currentTime, fresh = (t - ear.at) * ear.c.sampleRate; if (fresh <= 0) return; ear.at = t;
    ear.a.getFloatTimeDomainData(L.l); if (ear.stereo) ear.b.getFloatTimeDomainData(L.r); else L.r.set(L.l);
    look(ear.c.sampleRate, fresh);
  }
  function look(rate, fresh) { var was = T.taking; L.take(rate, now(), fresh); if (!L.quiet) { soundAt = now(); deaf = false; } T.hear(L, raw, ready() && !(drag && !drag.j), now()); if (!L.quiet) T.guessed = false; if (!L.quiet || was || T.taking || L.clip || Math.max(L.peakL, L.peakR) > 0.001) go(); }
  // how loud it comes in, left and right (-60 to 0 dB), and a sign over the bars when it clips, or when keys are down and nothing comes
  var soundAt = 0, deaf = false, deafT = 0;
  function loud(x) { return x > 0.001 ? clamp(1 + Math.log10(x) / 3, 0, 1) : 0; }
  function paintLevel() {
    if (el.level.hidden) return; var c = el.level.children, s = L.clip ? 'Too loud' : deaf ? 'No sound' : '';
    [L.peakL, L.peakR].forEach(function (x, i) { var v = loud(x).toFixed(3); if (c[i].at !== v) { c[i].at = v; c[i].style.setProperty('--mw-p', v); } });
    if (c[2].textContent === s) return; text(c[2], s); el.level.classList.toggle('clip', L.clip); el.level.classList.toggle('deaf', !L.clip && deaf);
    var a = hub(), low = a && a.wheels && a.wheels().expr.at < 0.1;
    attr(el.level, 'aria-label', s || 'How loud the MODX comes in'); el.level.title = deaf && low && !L.clip ? 'Expression is all the way down: double-tap that wheel' : L.clip ? 'It clips: turn the loudest Part or the whole sound down a little' : deaf ? 'Keys are down, and nothing of the MODX’s sound comes in here' : 'How loud the MODX comes in, left and right';
  }
  var heard = '';
  function paintListen() {
    el.listen.hidden = heard !== 'ask' || !ready(); el.level.hidden = !(ear || fed) || !ready(); paintLevel();
    el.deaf.hidden = !!ear; if (!ear) text(el.deaf, heard === 'ask' ? 'Press “Show the real sound” above to see what the MODX plays.' : heard === 'denied' ? 'Your browser blocks the sound input for this page.' : heard === 'unsupported' ? 'This browser has no sound input.' : 'These need the MODX’s own sound: its USB cable in this computer.');
  }

  // ------------------------------------------------------------------ the side
  function pick(p) { if (sel === p) return; sel = p; hot = drag ? hot : -1; T.ghost = null; mark('head'); }
  function showSide(s) { setSide(s); if (!wideQ.matches) el.side.scrollIntoView({ block: 'start', behavior: T.calm ? 'auto' : 'smooth' }); }
  function openTouch(g) { if (!feel) return; feel.pick(g); showSide('touch'); }
  function setSide(s) { side = s; el.mw.dataset.side = s; into = 0; if (s === 'sounds') X.sounds().then(function () { mark('side'); }); if (detail) setDetail(false); mark('side'); }
  function paintSide() {
    var here = !!feel && A.lumiTouch.here(); if (!here && side === 'touch') setSide('room'); el.tabs[4].hidden = !here; el.mw.classList.toggle('feels', side === 'touch');      // (the LUMI's own tab: only with a LUMI)
    el.tabs.forEach(function (t) { var on = t.dataset.side === side; attr(t, 'aria-selected', on); t.tabIndex = on ? 0 : -1; t.classList.toggle('on', on); });
    ['room', 'build', 'sounds', 'inside', 'touch'].forEach(function (s) { el[s].hidden = s !== side; });
    text(el.hint, side === 'touch' ? feel.says() : !ready() && side !== 'sounds' ? '' : side === 'room' ? (sel ? 'Tap empty space for the whole sound' : 'Shaping every Part. Touch one for it alone') : side === 'build' ? 'Which keys play which sound. Pull the ends' : side === 'sounds' ? soundsHint() : 'What the MODX plays right now');
    if (side === 'room') paintOrbs(); else if (side === 'build') paintBuild(); else if (side === 'sounds') paintSounds(); else if (side === 'touch') feel.paint();
    if (pics.made) ['made', 'flow', 'space'].forEach(function (n) { if (pics[n]) pics[n].stale = undefined; });
  }

  // ---- Room: nearer to you = louder
  var box = { w: 0, h: 0 }, orbs = [], orbKey = '';
  function paintOrbs() {
    var list = ready() ? names() : [], key = list.map(function (p) { return p.p + ':' + p.name; }).join('|');
    if (key !== orbKey) {
      orbKey = key; orbs.forEach(function (o) { ['x', 'y', 'r', 'h'].forEach(function (s) { T.forgetSpring(s + o.p); }); });
      el.orbs.innerHTML = list.map(function (p) { return '<div class="mw-halo" data-part="' + p.p + '" data-id="reverb" role="slider" tabindex="0" style="--mw-c:' + P.css(P.part(p.p)) + '"></div>'; }).join('') +
        list.map(function (p) { return '<div class="mw-orb" data-part="' + p.p + '" role="button" tabindex="0" style="--mw-c:' + P.css(P.part(p.p)) + '"><b>' + p.p + '</b></div>'; }).join('') +
        list.map(function (p) { return '<span class="mw-oname">' + esc(p.name) + '</span>'; }).join('');
      var n = list.length, c = el.orbs.children; orbs = list.map(function (p, i) { return { p: p.p, name: p.name, halo: c[i], orb: c[n + i], tag: c[2 * n + i], w: 0, aside: 0, spot: 0 }; });
    }
    orbs.forEach(function (o, i) {
      var p = list[i], v = X.get('volume', o.p), a = X.get('pan', o.p), r = X.get('reverb', o.p); o.mute = p.mute; o.vol = v === null ? 0 : v; o.pan = a === null ? 0 : a; o.rev = r === null ? 0 : r;
      o.orb.classList.toggle('asleep', o.mute); o.halo.classList.toggle('asleep', o.mute); o.orb.classList.toggle('sel', sel === o.p); o.tag.classList.toggle('sel', sel === o.p); text(o.orb.firstChild, o.mute ? 'zz' : String(o.p));
      attr(o.orb, 'aria-label', 'Part ' + o.p + ', ' + o.name + ', volume ' + o.vol + ', ' + show('pan', o.pan) + (o.mute ? ', asleep' : '')); attr(o.orb, 'aria-pressed', sel === o.p);
      slider(o.halo, 'reverb', o.p); attr(o.halo, 'aria-label', 'Part ' + o.p + ' reverb');
    });
    spread(); paintRoom(true);
  }
  function measure() {
    if (box.w) return; box.w = el.room.clientWidth; box.h = el.room.clientHeight;
    var s = '', i, cx = box.w / 2, cy = box.h - 34; for (i = 1; i < 7; i++) s += '<circle cx="' + cx + '" cy="' + cy + '" r="' + i * 118 + '"/>';
    q('.mw-circles').innerHTML = s; orbs.forEach(function (o) { o.w = 0; });
  }
  function orbX(pan) { return 45 + (pan + 63) / 126 * (box.w - 90); }
  function orbY(vol) { return 40 + vol / 127 * (box.h - 176); }
  function orbR(vol) { return 15 + vol / 127 * 17; }
  // Balls in the same spot stand side by side and never on each other: how near one is always says how loud it is, left and
  // right is then only nearly its Pan. Many of them get smaller. Not while one is pulled: it follows the hand, the others wait
  var small = 1;
  function spread() {
    measure(); if (!box.w || drag) return;
    var l = orbs.map(function (o) { return { o: o, to: orbX(o.pan), y: orbY(o.vol), r: orbR(o.vol), x: 0 }; }).sort(function (a, b) { return a.to - b.to || a.o.p - b.o.p; }), n = l.length, k = 1.06, i, j, t, d, fits;
    function apart(a, b) { var s = (a.r + b.r) * k + 6, h = Math.abs(a.y - b.y); return h >= s ? 0 : Math.sqrt(s * s - h * h); }
    function rim(a) { return a.r * k + 13; }
    do {
      k -= 0.06; fits = true;
      for (j = 0; j < n; j++) { l[j].x = rim(l[j]); for (i = 0; i < j; i++) l[j].x = Math.max(l[j].x, l[i].x + apart(l[i], l[j])); if (l[j].x > box.w - rim(l[j])) fits = false; }
    } while (!fits && k > 0.5);
    l.forEach(function (a) { a.x = clamp(a.to, rim(a), box.w - rim(a)); });
    for (t = 0; t < 60; t++) for (i = 0; i < n; i++) for (j = i + 1; j < n; j++) {
      d = apart(l[i], l[j]) - l[j].x + l[i].x; if (d > 0) { l[i].x = Math.max(rim(l[i]), l[i].x - d / 2); l[j].x = Math.min(box.w - rim(l[j]), l[j].x + d / 2); }
    }
    for (j = 1; j < n; j++) for (i = 0; i < j; i++) l[j].x = Math.max(l[j].x, l[i].x + apart(l[i], l[j]));
    for (i = n - 1; i >= 0; i--) { l[i].x = Math.min(l[i].x, box.w - rim(l[i])); for (j = i + 1; j < n; j++) l[i].x = Math.min(l[i].x, l[j].x - apart(l[i], l[j])); }
    l.forEach(function (a) { a.o.aside = a.x - a.to; }); small = k;
  }
  function paintRoom(force) {
    if (!orbs.length) return; measure(); if (!box.w || (!force && T.roomStir < 0.004 && !drag && T.level < 0.01 && !roomLoud)) return; roomLoud = T.level >= 0.01;
    var used = [], k = T.spring('room', small);
    orbs.forEach(function (o) {
      var r = T.spring('r' + o.p, orbR(o.vol)) * k, h = r + 9 + T.spring('h' + o.p, o.rev / 127) * 42 * k, x = clamp(T.spring('x' + o.p, orbX(o.pan) + o.aside), r + 4, box.w - r - 4), y = T.spring('y' + o.p, orbY(o.vol)), up = o.mute ? 0.8 : 1 + 0.12 * T.level;
      o.x = x; o.y = y; o.r = r; o.h = h; h += o.mute ? 0 : 3 * T.level * Math.sin(T.clock * 5 + o.p);
      o.halo.style.transform = 'translate(' + (x - h).toFixed(1) + 'px,' + (y - h).toFixed(1) + 'px)'; o.halo.style.width = o.halo.style.height = (2 * h).toFixed(1) + 'px';
      o.orb.style.transform = 'translate(' + (x - r).toFixed(1) + 'px,' + (y - r).toFixed(1) + 'px) scale(' + up.toFixed(3) + ')'; o.orb.style.width = o.orb.style.height = (2 * r).toFixed(1) + 'px';
    });
    // the names: below the ring (inside it when it is wide), else above, a line further, or beside the ball: the first place
    // where it lies on no other name and on no other ball, and it stays there as long as that is no worse
    orbs.slice().sort(function (a, b) { return a.y - b.y; }).forEach(function (o) {
      if (!o.w) o.w = o.tag.offsetWidth; var out = o.h - o.r > 26 ? o.r * 1.12 + 2 : o.h + 1, x0 = o.x - o.w, mid = o.x - o.w / 2, y1 = o.y + out, y0 = o.y - out - 18, best = 1e9, at = null, spot = 0;
      [[mid, y1, 0], [mid, y0, 0.8], [o.x - 9, y1, 1.4], [x0 + 9, y1, 1.4], [o.x - 9, y0, 1.6], [x0 + 9, y0, 1.6], [mid, y1 + 18, 2], [mid, y0 - 18, 2.2], [o.x + o.r + 5, o.y - 9, 2.6], [x0 - o.r - 5, o.y - 9, 2.6], [o.x - 9, y1 + 18, 2.8], [x0 + 9, y1 + 18, 2.8], [o.x - 9, y0 - 18, 3], [x0 + 9, y0 - 18, 3]].forEach(function (c, i) {
        var t = { x: clamp(c[0], 4, Math.max(4, box.w - 4 - o.w)), y: c[1] }, bad = c[2] - (o.spot === i ? 0.7 : 0);
        if (t.y < 2 || t.y > box.h - 20) bad += 40; used.forEach(function (u) { if (t.x < u.x + u.w + 4 && u.x < t.x + o.w + 4 && t.y < u.y + 17 && u.y < t.y + 17) bad += 10; });
        orbs.forEach(function (q) { var d = q.r - Math.hypot(Math.max(t.x - q.x, 0, q.x - t.x - o.w), Math.max(t.y + 3 - q.y, 0, q.y - t.y - 16)); if (d > (q === o ? 4 : 0)) bad += 3 + d / 3; });
        if (bad < best - 0.01) { best = bad; at = t; spot = i; }
      });
      o.spot = spot; used.push({ x: at.x, y: at.y, w: o.w }); o.tag.style.transform = 'translate(' + at.x.toFixed(1) + 'px,' + at.y.toFixed(1) + 'px)';
    });
  }
  var roomLoud = false;
  // which orb or ring is under the finger: an orb first, then the ring that is nearest
  function inRoom(e) {
    var b = el.room.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, touch = e.pointerType === 'touch', best = null, near = touch ? 16 : 9;
    orbs.slice().reverse().forEach(function (o) { var d = Math.hypot(x - o.x, y - o.y); if (!best && d <= Math.max(o.r, touch ? 22 : 0)) best = { o: o, ring: false }; });
    if (!best) orbs.forEach(function (o) { var dx = x - o.x, dy = y - o.y, d = Math.hypot(dx, dy); if (Math.abs(d - o.h) < near) { near = Math.abs(d - o.h); best = { o: o, ring: true, dx: dx / Math.max(1, d), dy: dy / Math.max(1, d) }; } });
    return best;
  }

  // ---- Build: every Part is a ribbon over the keys it plays
  function span(p) { var a = X.get('fromNote', p), b = X.get('toNote', p); return a === null || b === null ? null : [a, b]; }
  function edge(n) { return (clamp(n, 21, 108) - 21) / 87; }
  var buildKey = '';
  function paintBuild() {
    var list = ready() ? names() : [], free = freePart(), key = list.map(function (p) { return p.p + ':' + p.name; }).join('|') + '#' + free;
    if (key !== buildKey) {
      buildKey = key;
      el.build.innerHTML = '<div class="mw-ribs">' + list.map(function (p) {
        return '<div class="mw-rib" data-part="' + p.p + '" style="--mw-c:' + P.css(P.part(p.p)) + '"><button type="button" class="mw-ribname" data-pick="' + p.p + '"><b>' + p.p + '</b> ' + esc(p.name) + '</button><button type="button" class="mw-btn mw-small" data-mute="' + p.p + '"></button>' +
          '<div class="mw-span"><i></i><div class="mw-end" data-end="fromNote" role="slider" tabindex="0"></div><div class="mw-end" data-end="toNote" role="slider" tabindex="0"></div></div></div>'; }).join('') + '</div>' +
        '<div class="mw-row mw-parts"><button type="button" class="mw-btn" data-do="add">+ Add a sound</button><button type="button" class="mw-btn" data-do="swap">Swap sound</button><button type="button" class="mw-btn" data-do="out">Take out</button></div>';
    }
    all('.mw-rib', el.build).forEach(function (r, i) {
      var p = list[i], s = span(p.p), m = r.querySelector('[data-mute]'); r.classList.toggle('sel', sel === p.p); r.classList.toggle('asleep', p.mute); text(m, p.mute ? 'Wake up' : 'Sleep'); press(m, p.mute); attr(r.querySelector('[data-pick]'), 'aria-pressed', sel === p.p);
      if (!s) return; r.style.setProperty('--mw-a', edge(s[0]).toFixed(4)); r.style.setProperty('--mw-b', edge(s[1]).toFixed(4)); ends(r, p.p);
    });
    var out = q('[data-do=out]'), swap = q('[data-do=swap]'), add = q('[data-do=add]'); add.disabled = !free || !ready(); swap.disabled = !sel; out.disabled = !sel; out.hidden = !X.can('takeOut');
  }
  function ends(box1, p) { all('.mw-end', box1).forEach(function (n) { slider(n, n.dataset.end, p); attr(n, 'aria-label', 'Part ' + p + (n.dataset.end === 'fromNote' ? ' starts at' : ' ends at')); }); }

  // ---- Sounds: by kind, then sub-kind, then names
  var MINE = 'My sounds', kind = null, sub = null, into = 0, find = '', last = 0, soundsKey = '';
  function soundsHint() { return into ? 'Pick a sound for Part ' + into : 'A tap loads it into the MODX'; }
  function mySounds(u) { var list = [], i, no; for (i = 0; i < 128; i++) { no = 100000 + (32 + u) * 128 + i; list.push({ no: no, name: X.nameOf(no) }); } return list; }
  function inView(b) {
    if (find.length > 1) { var f = find.toLowerCase(); return b.list.filter(function (s) { return s.name.toLowerCase().indexOf(f) >= 0; }).slice(0, 200); }
    return kind === MINE ? mySounds(sub ? +sub.slice(5) - 1 : 0) : b.list.filter(function (s) { return s.kind === kind && (!sub || s.sub === sub); });
  }
  function hue(i, n) { return i < 0 ? 'rgb(235,235,245)' : 'hsl(' + Math.round(360 * i / n) + ' 70% 66%)'; }
  var book = null;
  function paintSounds() {
    if (!book) { X.sounds().then(function (b) { book = b; mark('side'); }, function () { el.sounds.innerHTML = '<p class="mw-empty">The list of sounds did not load. Try again when you are online.</p>'; }); return; }
    var a = X.asked(), now1 = X.sound, no = X.numberOf(now1), key = [kind, sub, into, find, a ? a.no + '/' + a.part : '', now1, last, kind === MINE ? JSON.stringify(X.own()).length : ''].join('|'); if (key === soundsKey) return;
    var fresh = [kind, sub, find].join('|') !== soundsKey.split('|').slice(0, 2).concat(soundsKey.split('|')[3]).join('|'), list = el.sounds.querySelector('.mw-list'), top = list && !fresh ? list.scrollTop : 0, typing = document.activeElement && document.activeElement.id === 'mw-find'; soundsKey = key;
    var h = '<label class="mw-findbox"><span class="mw-hide">Find a sound by name</span><input id="mw-find" type="search" placeholder="Find a sound by name" autocomplete="off" value="' + esc(find) + '"></label>', n = book.kinds.length, listed = kind || find.length > 1;
    if (!listed) {
      h += '<div class="mw-cats">' + [MINE].concat(book.kinds).map(function (c, i) {
        var many = i ? book.list.filter(function (s) { return s.kind === c; }).length : 0, r = i ? 18 + 18 * Math.sqrt(many / 229) : 34;
        return '<button type="button" class="mw-cat" data-kind="' + esc(c) + '" style="--mw-r:' + r.toFixed(0) + 'px;--mw-c:' + hue(i - 1, n) + ';--mw-i:' + i + '"><i></i>' + esc(c) + '</button>'; }).join('') + '</div>';
    } else {
      var subs = kind === MINE ? [1, 2, 3, 4, 5].map(function (u) { return 'User ' + u; }) : book.list.filter(function (s) { return s.kind === kind; }).map(function (s) { return s.sub; }).filter(function (s, i, l) { return s && l.indexOf(s) === i; });
      h += '<div class="mw-row"><button type="button" class="mw-btn mw-small" data-do="kinds">' + icon('chevleft', 14) + 'All kinds</button>' + (kind === MINE ? '' : '<button type="button" class="mw-btn mw-small" data-do="dice">Surprise me</button>') + '</div>';
      if (!find && subs.length > 1) h += '<div class="mw-subs">' + (kind === MINE ? '' : '<button type="button" class="mw-chip2' + (sub ? '' : ' on') + '" data-sub="">All</button>') + subs.map(function (s, i) { return '<button type="button" class="mw-chip2' + (sub === s || (kind === MINE && !sub && !i) ? ' on' : '') + '" data-sub="' + esc(s) + '">' + esc(s) + '</button>'; }).join('') + '</div>';
      h += '<div class="mw-list" style="--mw-c:' + (kind ? hue(kind === MINE ? -1 : book.kinds.indexOf(kind), n) : 'var(--sl-modx)') + '">' + inView(book).map(function (s) {
        var again = a && a.no === s.no && a.part === into, here = !into && (s.no === no || (kind === MINE && !no && s.name === now1)); return '<button type="button" class="mw-name' + (again ? ' sure' : here ? ' on' : '') + '" data-no="' + s.no + '">' + (again ? 'Tap again: ' : '') + esc(s.name) + (find && !again ? '<small>' + esc(s.kind) + '</small>' : '') + '</button>'; }).join('') + '</div>';
      if (!inView(book).length) h += '<p class="mw-empty">Nothing with that name.</p>';
    }
    h += into ? '<button type="button" class="mw-btn mw-wide" data-do="whole">Load a whole new sound instead</button>' : last ? '<button type="button" class="mw-btn mw-wide" data-do="last">' + (a && a.no === last && !a.part ? 'Tap again: ' : 'Back to ') + esc(X.nameOf(last)) + '</button>' : '';
    el.sounds.innerHTML = h; list = el.sounds.querySelector('.mw-list');
    if (list) { list.scrollTop = top; if (fresh) { var hit = list.querySelector('.on'); if (hit) list.scrollTop = hit.offsetTop - list.offsetTop - 60; } }
    if (typing) { var f = document.getElementById('mw-find'); f.focus(); try { f.setSelectionRange(f.value.length, f.value.length); } catch (x) { /* a search field may refuse */ } }
  }
  function loadSound(no) {
    var was = X.noOf(X.sound), r = X.load(no, into); if (r === true) { if (!into && was && was !== no) { if (X.via === 'link') leaving = { no: was, name: X.sound }; else last = was; } T.ghost = null; } mark('side');
  }
  var leaving = null;      // (through the app a load can still be asked about: "Back to ..." comes once the sound has changed)
  function dice() {
    var a = X.asked(), l = inView(book), no = a && diced === a.no ? a.no : l.length ? l[Math.floor(Math.random() * l.length)].no : 0; if (!no) return; diced = no; loadSound(no);
    var hit = el.sounds.querySelector('[data-no="' + no + '"]'), box2 = el.sounds.querySelector('.mw-list'); if (hit && box2) box2.scrollTop = hit.offsetTop - box2.offsetTop - 60;
  }
  var diced = 0;

  // ---- Inside
  function paintInside(n, tone) {
    var p = fit('made', el.made); if (p) P.made(p.g, p.w, p.h, L, T, tone, before);
    p = fit('flow', el.flow); if (p) P.flow(p.g, p.w, p.h, L, tone, n); p = fit('space', el.space); if (p) P.space(p.g, p.w, p.h, L);
  }

  // ------------------------------------------------------------------ the keys
  var down = {}, barKey = '';
  function hub() { return window.SLMidiHub && SLMidiHub.api ? SLMidiHub.api : null; }
  function lumiNow() {
    var m = A.midi, a = hub(), r = m && m.ready && m.range ? m.range() : null; if (!r || !r.lumi || !a || !a.lumiShift || !a.lumiPlays() || !(m.inputsHeard || []).some(function (p) { return /lumi/i.test(p.name || ''); })) return null;
    var o = a.lumiShift(), room = a.lumiShiftRoom(); return { lo: r.lo + 12 * o, hi: r.hi + 12 * o, oct: o, min: room.min, max: room.max };
  }
  function lanes(list) {
    var ends1 = [], lane = {}; list.slice().sort(function (a, b) { return a.lo - b.lo; }).forEach(function (s) { var i = 0; while (i < ends1.length && ends1[i] >= s.lo) i++; ends1[i] = Math.max(s.lo, s.hi); lane[s.p] = i; }); lane.n = Math.max(1, ends1.length); return lane;
  }
  function paintKeys(ok) {
    var list = ok ? names().map(function (p) { var s = span(p.p); return s && { p: p.p, name: p.name, mute: p.mute || X.get('keyboard', p.p) === 0, lo: s[0], hi: s[1] }; }).filter(Boolean) : [], lane = lanes(list), wide = el.kbd.clientWidth, key = list.map(function (p) { return p.p + ':' + p.name; }).join('|');
    if (key !== barKey) {
      barKey = key; el.bars.innerHTML = list.map(function (p) { return '<div class="mw-bar" data-part="' + p.p + '" style="--mw-c:' + P.css(P.part(p.p)) + '"><button type="button" class="mw-barname" data-pick="' + p.p + '"></button><div class="mw-end" data-end="fromNote" role="slider" tabindex="0"></div><div class="mw-end" data-end="toNote" role="slider" tabindex="0"></div></div>'; }).join('');
    }
    el.bars.style.setProperty('--mw-lanes', lane.n); el.bars.classList.toggle('many', lane.n > 3);
    all('.mw-bar', el.bars).forEach(function (b, i) {
      var p = list[i], x0 = P.keyL(clamp(p.lo, 21, 108)), x1 = P.keyR(clamp(p.hi, 21, 108)), s = p.p + '  ' + p.name + (p.mute ? '  (asleep)' : ''), fits = ((x1 - x0) * wide - 42) / 6.6; b.style.left = (x0 * 100).toFixed(2) + '%'; b.style.width = (Math.max(0.012, x1 - x0) * 100).toFixed(2) + '%'; b.style.setProperty('--mw-lane', lane[p.p]);
      b.classList.toggle('asleep', p.mute); b.classList.toggle('sel', sel === p.p); b.classList.toggle('dim', sel > 0 && sel !== p.p); text(b.firstChild, s.length > fits && fits < 7 ? String(p.p) : s); attr(b.firstChild, 'aria-label', 'Part ' + p.p + ', ' + p.name + (p.mute ? ', asleep' : '')); attr(b.firstChild, 'aria-pressed', sel === p.p); ends(b, p.p);
    });
    paintKbd(); paintParts(); paintWheels();
  }
  function paintKbd() {
    var l = lumiNow(), n, d = {}, p, on;
    if (el.pill.hidden === !!l) { el.lumi.hidden = el.pill.hidden = !l; el.keys.classList.toggle('lumi', !!l); for (n in pics) if (/^(kbd|wheel)/.test(n)) pics[n].stale = undefined; wheelSoon(); }
    p = fit('kbd', el.kbd.firstChild); if (!p) return;
    for (n in down) d[n] = keyColour(+n); P.keys(p.g, p.w, p.h, { lumi: l ? [l.lo, l.hi] : null, down: d }); if (!l) return;
    // sliding on its keys bends the MODX: on from the first time (it was asked for), then as its switch says: the app's Key Bend
    if (!S.get('mw.bend', false)) { S.set('mw.bend', true); if (!A.midi.bendOn) { A.midi.setBendOn(true); return; } }
    on = !!A.midi.bendOn; el.pill.classList.toggle('still', !on); if (feel) attr(el.pill.querySelector('path'), 'd', feel.line('slide', 10)); n = el.pill.children[3]; press(n, on); text(n.lastChild, on ? 'Bend on' : 'Bend off'); n.title = on ? 'Sliding on a LUMI key bends the MODX. Tap: it does not' : 'Sliding on a LUMI key does nothing. Tap: it bends the MODX';
    var lo = clamp(l.lo, 21, 108), hi = clamp(l.hi, 21, 108), a = P.keyL(lo), b = P.keyR(hi), s = K.noteName(l.lo) + ' to ' + K.noteName(l.hi), half;
    el.lumi.style.left = (a * 100).toFixed(2) + '%'; el.lumi.style.width = ((b - a) * 100).toFixed(2) + '%'; attr(el.lumi, 'aria-label', 'Where your LUMI plays'); attr(el.lumi, 'aria-valuemin', l.min); attr(el.lumi, 'aria-valuemax', l.max); attr(el.lumi, 'aria-valuenow', l.oct); attr(el.lumi, 'aria-valuetext', s);
    text(el.pill.children[1], 'LUMI  ' + s); el.pill.children[0].disabled = l.oct <= l.min; el.pill.children[2].disabled = l.oct >= l.max; half = el.pill.offsetWidth / 2 / p.w; el.pill.style.left = (clamp((a + b) / 2, half, 1 - half) * 100).toFixed(2) + '%';
  }
  function keyColour(n) { var c = null; if (ready()) names().forEach(function (p) { var s = c || p.mute ? null : span(p.p); if (s && n >= s[0] && n <= s[1]) c = P.part(p.p); }); return c || P.WHOLE; }
  function key(n, on, vel) {
    if (on) { down[n] = (down[n] || 0) + 1; struck = vel; clearTimeout(deafT); deafT = setTimeout(function () { deaf = !el.level.hidden && !freeze && Object.keys(down).length > 0 && now() - soundAt > 1400; paintLevel(); }, 1500); }
    else if (down[n] && --down[n] <= 0) delete down[n];
    if (shown) { paintKbd(); paintPlayed(!on); }
  }
  function keysUp() { down = {}; el.played.hidden = true; if (shown) { paintKbd(); paintPlayed(); } }

  // ---- the wheels at the left of the keys. js/midihub.js sends them, to the Parts the keys play. They are played, not set: there
  // is nothing to undo. Each has a finger of its own, so one hand can bend what the other plays. Bend springs back; the two
  // others stay, and go back to rest when the page is left
  var holds = {}, tapT = { n: null, t: 0 }, wheelRaf = 0, wheelsOf = '';
  function wheelSoon() { if (!wheelRaf && shown) wheelRaf = requestAnimationFrame(function () { wheelRaf = 0; if (shown) paintWheels(); }); }
  function handOn(id) { for (var p in holds) if (holds[p].id === id) return holds[p]; return null; }
  function wheelSays(id, w) { var v = id === 'bend' ? Math.round(w.semis * 10) / 10 : Math.round(w.at * 127); return id === 'bend' ? (v > 0 ? '+' : '') + v : id === 'expr' && v === 127 ? 'full' : String(v); }
  function paintWheels() {
    var a = hub(), s = a && a.wheels ? a.wheels() : null; if (!s) return;
    all('.mw-wheel', el.wheels).forEach(function (n, i) {
      var id = WHEELS[i][0], w = s[id], h = handOn(id), mid = id === 'bend', at = h ? h.at : w.at, rest = !h && w.at === (id === 'expr' ? 1 : 0), on = !!h || (mid && !rest), p = fit('wheel' + id, n.firstChild.firstChild), key = p && [at.toFixed(3), on, p.w, p.h, p.d].join();
      if (p && p.key !== key) { p.key = key; P.wheel(p.g, p.w, p.h, at, mid, on); }
      n.classList.toggle('on', on); n.classList.toggle('rest', rest); text(n.children[1], rest ? WHEELS[i][1] : WHEELS[i][2]); text(n.lastChild, rest ? '' : wheelSays(id, w));
      attr(n, 'aria-valuemin', mid ? -100 : 0); attr(n, 'aria-valuemax', mid ? 100 : 127); attr(n, 'aria-valuenow', Math.round(w.at * (mid ? 100 : 127))); attr(n, 'aria-valuetext', wheelSays(id, w) + (mid ? ' half steps' : ''));
    });
  }
  function turnTo(id, at) {
    var a = hub(), i = id === 'bend' ? 0 : id === 'mod' ? 1 : 2; if (!a || !a.wheel || !a.wheel(id, at)) { status('There is no MODX to play it on yet'); return false; }
    if (at !== null) status(WHEELS[i][1] + ' ' + wheelSays(id, a.wheels()[id]) + WHEELS[i][3]); wheelSoon(); return true;
  }
  function restWheel(id) { turnTo(id, id === 'bend' ? null : id === 'expr' ? 1 : 0); }
  function takeWheel(e, n) {
    var id = n.dataset.wheel, a = hub(), h; if (e.button > 0 || holds[e.pointerId] || handOn(id) || !a || !a.wheels) return; e.preventDefault();
    if (tapT.n === n && now() - tapT.t < 380) { tapT.n = null; restWheel(id); return; }
    h = holds[e.pointerId] = { id: id, n: n, y: e.clientY, way: 0, t: now(), at: a.wheels()[id].at }; if (h.at && id === 'bend') a.wheel(id, h.at);      // (caught on its way back)
    try { n.setPointerCapture(e.pointerId); } catch (x) { /* a made-up pointer in a test */ } try { n.focus({ preventScroll: true }); } catch (x) { /* not focusable */ } wheelSoon();
  }
  function turnWheel(e) {
    var h = holds[e.pointerId], dy = h.y - e.clientY; h.y = e.clientY; h.way += Math.abs(dy); if (!dy) return;
    h.at = clamp(h.at + dy * (e.shiftKey ? 0.2 : 1) / (h.id === 'bend' ? 64 : 128), h.id === 'bend' ? -1 : 0, 1); turnTo(h.id, h.at);
  }
  function dropWheel(e) {
    var h = holds[e.pointerId]; delete holds[e.pointerId]; try { h.n.releasePointerCapture(e.pointerId); } catch (x) { /* let go already */ }
    if (h.id === 'bend') hub().wheel('bend', null); tapT = { n: h.way < 5 && e.type === 'pointerup' && now() - h.t < 400 ? h.n : null, t: now() }; wheelSoon();
  }
  function dropWheels() { for (var p in holds) dropWheel({ pointerId: p }); keyedUp(); }
  // with the arrow keys: Bend stays bent while the key is down
  var keyed = false;
  function keyedUp() { if (keyed) { keyed = false; if (hub()) hub().wheel('bend', null); } }
  function keyWheel(e, n, by) {
    var id = n.dataset.wheel, at = hub().wheels()[id].at; if (id === 'bend') { if (!by) return false; keyed = true; turnTo(id, clamp(at + (by > 0 ? 0.25 : -0.25) * (e.shiftKey ? 4 : 1), -1, 1)); return true; }
    if (by) turnTo(id, clamp(at + by * (e.shiftKey ? 8 : 2) / 127, 0, 1)); else if (/^(Home|End)$/.test(e.key)) turnTo(id, e.key === 'End' ? 1 : 0); else if (/^(Delete|Backspace)$/.test(e.key)) restWheel(id); else return false; return true;
  }

  // ---- what is played now: its chord (no name for it: its notes; one key: that note), in the line over the wave.
  // Fingers never leave together: a chord keeps its name until what is left is really held. It stays for a moment after
  // the last key, then the line is a hint again. And the Parts that sound light up
  var struck = 0, playedT = 0;
  function playedName(l) {
    var nm = Theory.keyNames(S.get('fb.root', 9), S.get('fb.scale', 'minorPent')), seen = [];
    if (l.length === 1) return Theory.pcName(l[0], nm) + (Math.floor(l[0] / 12) - 2);
    l.forEach(function (n) { n = Theory.pcName(n, nm); if (seen.indexOf(n) < 0) seen.push(n); });
    return Theory.chordOf(l, nm) || seen.slice(0, 7).join(' ') + (seen.length > 7 ? ' …' : '');
  }
  function paintPlayed(off) {
    var l = Object.keys(down).map(Number).sort(function (a, b) { return a - b; }), c = el.played.children; clearTimeout(playedT); paintParts();
    if (!l.length) { el.played.classList.add('gone'); playedT = setTimeout(function () { el.played.hidden = true; el.say.hidden = false; }, el.played.hidden ? 0 : 1500); return; }
    if (off) { playedT = setTimeout(paintPlayed, 150); return; }
    text(c[0], playedName(l)); text(c[2], String(struck)); c[1].style.setProperty('--mw-p', (struck / 127).toFixed(3)); el.played.classList.remove('gone'); el.played.hidden = false; el.say.hidden = true;
  }
  function paintParts() {
    var l = Object.keys(down), s = l.length && ready() ? X.spans() : null, on = {}; if (s) l.forEach(function (n) { X.partsOf(+n, s).forEach(function (p) { on[p] = 1; }); });
    all('.mw-bar,.mw-orb').forEach(function (n) { n.classList.toggle('plays', !!on[n.dataset.part]); });
  }

  // ------------------------------------------------------------------ Details: every setting as a slider
  var detailKey = '';
  function setDetail(on) { detail = on; press(el.details, on); el.detail.hidden = !on; el.mw.classList.toggle('detailed', on); mark('head'); }
  function paintDetail() {
    var ok = ready(), list = ok ? names() : [], have = function (id) { var c = X.ctl(id); return c && (!/^partKnob/.test(id) || sel); };
    var key1 = [X.via, sel, list.map(function (p) { return p.p + p.name; })].join('|');
    if (key1 !== detailKey) {
      detailKey = key1;
      el.detail.innerHTML = '<div class="mw-row mw-pickrow"><button type="button" class="mw-chip2' + (sel ? '' : ' on') + '" data-pick="0">The whole sound</button>' + list.map(function (p) { return '<button type="button" class="mw-chip2' + (sel === p.p ? ' on' : '') + '" data-pick="' + p.p + '" style="--mw-c:' + P.css(P.part(p.p)) + '">' + p.p + ' ' + esc(p.name) + '</button>'; }).join('') + '<button type="button" class="mw-btn mw-small" data-do="undoall">Undo everything</button></div>' +
        '<div class="mw-groups">' + GROUPS.concat([['More', X.controls().map(function (c) { return c.id; }).filter(function (id) { return !GROUPS.some(function (g) { return g[1].indexOf(id) >= 0; }) && id !== 'fromNote' && id !== 'toNote'; })]]).map(function (g) {
          var ids = g[1].filter(have); return !ids.length ? '' : '<section><h2>' + g[0] + '</h2>' + ids.map(function (id) {
            var c = X.ctl(id); return c.toggle ? '<div class="mw-set mw-sw"><span>' + esc(labelOf(id, c)) + '</span><button type="button" class="mw-btn mw-small" role="switch" data-switch="' + id + '"></button></div>' :
              '<div class="mw-set" data-id="' + id + '" role="slider" tabindex="0" aria-label="' + esc(c.name) + '" style="--mw-c:' + P.css(P.TINT[id] || P.part(c.whole ? 0 : sel)) + '"><span>' + esc(labelOf(id, c)) + '</span><b></b><div class="mw-line"><i></i><em></em></div></div>'; }).join('') + '</section>'; }).join('') + '</div>';
    }
    all('[data-switch]', el.detail).forEach(function (b) { var v = ok ? X.value(b.dataset.switch, sel) : null, on = v !== null && v >= 0.5; attr(b, 'aria-checked', on); b.classList.toggle('on', on); text(b, show(b.dataset.switch, v === null ? null : on ? 1 : 0)); attr(b, 'aria-label', X.ctl(b.dataset.switch).name); });
    all('.mw-set[data-id]', el.detail).forEach(function (n) {
      var id = n.dataset.id, c = X.ctl(id), v = ok ? X.value(id, sel) : null, mid = (0 - Math.min(0, c.min)) / (c.max - c.min), at = v === null ? mid : (v - c.min) / (c.max - c.min), nm = /^knob|^partKnob/.test(id) ? X.knobName(+id.slice(-1), /^part/.test(id) ? sel : 0) : '';
      text(n.querySelector('b'), show(id, v)); if (nm) text(n.firstChild, id.slice(-1) + ' · ' + nm); n.style.setProperty('--mw-p', at.toFixed(4)); n.style.setProperty('--mw-from', Math.min(mid, at).toFixed(4)); n.style.setProperty('--mw-len', Math.abs(at - mid).toFixed(4)); slider(n, id, sel);
    });
  }

  // ------------------------------------------------------------------ the hand
  // d = {el, ids: 1-3 settings, p: the Part (0 = the whole sound), j: which pull or -1, move(dx, dy)}: grabbed at once, or
  // after a few px when a tap means something else (d.tap)
  function start(e, d) {
    if (drag || (e.button != null && e.button > 0)) return; d.id = e.pointerId; d.x = d.x0 = e.clientX; d.y = e.clientY; d.way = 0; d.g = 0; d.t = now(); if (d.j === undefined) d.j = -1;
    if (!d.tap && !grab(d)) return;
    drag = d; try { d.el.setPointerCapture(e.pointerId); } catch (x) { /* a made-up pointer in a test */ }
    if (e.pointerType === 'mouse' || d.keep !== false) e.preventDefault(); try { d.el.focus({ preventScroll: true }); } catch (x) { /* not focusable */ }
    el.mw.classList.add('pulling'); go();
  }
  function grab(d) {
    d.room = reach(d.ids, d.p); d.acc = d.ids.map(function () { return 0; }); d.sent = '';
    d.g = X.grab(d.ids, d.p); if (!d.g) { mark('head'); return false; }
    if (d.j >= 0) { read(); T.grab(); before = L.hasCycle ? L.harm.slice() : null; hot = d.j; } return true;
  }
  function pull(d, i, by) { d.acc[i] = clamp(d.acc[i] + by, d.room[i][0], d.room[i][1]); }
  function send(d, list) { var s = list.join(); if (s === d.sent) return; d.sent = s; d.moved = list[0] > 0 ? 1 : list[0] < 0 ? -1 : 0; X.by(d.g, list); mark('vals'); if (side === 'room' || side === 'build') dirty.side = true; if (d.ids === SLIDE) tellSlide(d.p); else tell(d.ids[0], d.p); }
  function onMove(e) {
    if (holds[e.pointerId]) { turnWheel(e); return; }
    var d = drag; if (!d || e.pointerId !== d.id) { hover(e); return; }
    var dx = e.clientX - d.x, dy = e.clientY - d.y, f = e.shiftKey ? 0.2 : 1; d.x = e.clientX; d.y = e.clientY; d.way += Math.abs(dx) + Math.abs(dy);
    if (d.tap && !d.g && !d.loose) { if (d.way < 5) return; if (d.cancel) d.cancel(); if (d.free) d.loose = true; else if (!grab(d)) { end(e); return; } }
    d.move(dx * f, dy * f, e); go();
  }
  function end(e) {
    if (e && holds[e.pointerId]) { dropWheel(e); return; }
    var d = drag; if (!d || (e && e.pointerId !== d.id)) return; drag = null; try { d.el.releasePointerCapture(d.id); } catch (x) { /* let go already */ }
    if (d.g) X.drop(d.g); if (d.j >= 0) ghostUntil = now() + (d.moved || d.sent ? 4000 : 300); if (d.over) d.over(); el.mw.classList.remove('pulling');
    var tapped = d.way < 5 && e && e.type === 'pointerup'; twice = { n: tapped && now() - d.t < 400 ? d.el : null, t: now() }; if (d.tap && tapped) d.tap(e); if (e && e.pointerType === 'touch') hot = -1; mark('vals'); dirty.side = true;
  }
  // the same handle tapped and touched again right away = put it back (two quick pulls are two pulls)
  var twice = { n: null, t: 0 };
  function again2(n, d) { var yes = twice.n === n && now() - twice.t < 380; twice = { n: null, t: 0 }; if (yes && d) back(d.ids, d.p); return yes; }
  function back(ids, p) { ids.forEach(function (id) { X.back(id, p); }); mark('vals'); dirty.side = true; }

  function nearest(e) {
    var on = e.target.closest('.mw-grip'), box1 = e.target.closest('.mw-pic'), best = -1, d = 1e9, x; if (on && e.pointerType === 'touch') return +on.dataset.j; if (!box1) return -1;
    if (e.pointerType === 'touch' && !wideQ.matches) return -1; x = e.clientX - box1.getBoundingClientRect().left;
    PULLS.forEach(function (p, j) { if (K.wavy(j) !== (box1 === el.wave) || el.grips[j].px === undefined) return; var q1 = Math.abs(el.grips[j].px - x); if (q1 < d) { d = q1; best = j; } }); return best;
  }
  var over = null;
  // the dot on the wave that is the same setting as a fader: they light up together
  function pullOf(id) { for (var j = 0; j < PULLS.length; j++) if (PULLS[j].id === id) return j; return -1; }
  function hover(e) {
    if (e.pointerType === 'touch' || drag) return; var n = e.target.closest('.mw-fader'), j = !ready() ? -1 : n ? pullOf(n.dataset.id) : nearest(e), o = e.target.closest('.mw-super'); if (j !== hot || o !== over) { hot = j; over = o; go(); }
  }
  // each kind of thing the hand can take
  function onPic(e) {
    var j = nearest(e), p, box1, d; if (j < 0) return; p = PULLS[j]; box1 = K.wavy(j) ? el.wave : el.note; var c = X.ctl(p.id), wide = P.noteAt(el.note.clientWidth, 1).w, per = c ? (c.max - c.min) / (K.wavy(j) ? 170 : (j === ATT ? 0.24 : j === 2 ? 0.25 : 0.17) * wide) : 0;
    d = { el: el.grips[j], ids: [p.id], p: sel, j: j, top: box1.getBoundingClientRect().top, move: function (dx, dy) { pull(d, 0, (K.wavy(j) ? -dy : dx) * per); send(d, [Math.round(d.acc[0])]); } };
    if (again2(d.el, d)) return; start(e, d);
  }
  function onSuper(e) { var d = { el: el.super, ids: ['superKnob'], p: 0, move: function (dx, dy) { pull(d, 0, (dx - dy) * 0.8); send(d, [Math.round(d.acc[0])]); } }; if (again2(d.el, d)) return; start(e, d); }
  function onPitch(e) {
    var b = el.ptrack.getBoundingClientRect(), up = b.height > b.width, len = up ? b.height : b.width, v = X.value('pitch', sel), room = pitchRoom(), d; if (v === null) return;
    d = { el: el.pknob, ids: ['pitch'], p: sel, move: function (dx, dy) { d.at += (up ? -dy : dx) * 48 / len; send(d, [pitchMove(d.at, room)]); } }; d.at = 0;
    if (e.target.closest('.mw-pknob') && again2(d.el, d)) return; start(e, d); if (drag !== d) return;
    var want = (up ? (b.bottom - e.clientY) / len : (e.clientX - b.left) / len) * 48 - 24 - v; if (Math.abs(want) * len / 48 > 18) { d.at = want; d.move(0, 0); }   // a rung can be tapped
  }
  function onRoom(e) {
    var hit = ready() ? inRoom(e) : null, d, o; if (!hit) { if (!e.target.closest('.mw-orb,.mw-halo')) pick(0); return; } o = hit.o;
    if (hit.ring) { d = { el: o.halo, ids: ['reverb'], p: o.p, move: function (dx, dy) { pull(d, 0, (dx * hit.dx + dy * hit.dy) * 127 / 90); send(d, [Math.round(d.acc[0])]); } }; if (again2(d.el, d)) return; pick(o.p); start(e, d); return; }
    if (again2(o.orb)) { X.mute(o.p, !o.mute); mark('head'); return; }
    pick(o.p); d = { el: o.orb, ids: ['pan', 'volume'], p: o.p, tap: function () { }, move: function (dx, dy) { pull(d, 0, dx * 126 / (box.w - 90)); pull(d, 1, dy * 127 / (box.h - 176)); send(d, [Math.round(d.acc[0]), Math.round(d.acc[1])]); status('Part ' + o.p + ' · Volume ' + X.get('volume', o.p) + ' · Pan ' + show('pan', X.get('pan', o.p))); } };
    start(e, d);
  }
  // the ends of the keyboard also mean "all the way"
  function endMove(id, p, from, by) {
    var lo = id === 'fromNote', other = X.get(lo ? 'toNote' : 'fromNote', p), v = Math.round(clamp(from, 21, 108) + by); v = lo ? Math.min(v, Math.min(108, other)) : Math.max(v, Math.max(21, other));
    return (lo && v <= 21 ? 0 : !lo && v >= 108 ? 127 : clamp(v, 0, 127)) - from;
  }
  function onEnd(e, n) {
    var b = n.closest('[data-part]'), p = +b.dataset.part, id = n.dataset.end, from = X.get(id, p), strip = b.classList.contains('mw-bar') ? el.kbd.clientWidth / 52 * 7 / 12 : n.parentNode.clientWidth / 87, d; if (from === null) return;
    d = { el: n, ids: [id], p: p, at: 0, move: function (dx) { d.at += dx / strip; send(d, [endMove(id, p, from, d.at)]); }, over: function () { n.classList.remove('on'); } }; if (again2(n, d)) return; pick(p); start(e, d); if (drag === d) n.classList.add('on');
  }
  // a fader, or a slider of Details: pulled from where it is; a click on its line beside the knob goes there, and every Part
  // moves by the same amount. A finger takes a fader only by its knob: beside it the page scrolls
  function onSet(e, n) {
    var up = n.classList.contains('mw-fader'), id = n.dataset.id, c = X.ctl(id); if (!c || (up && e.pointerType === 'touch' && e.target.tagName !== 'EM')) return;
    var p = c.whole ? 0 : sel, slide = n.classList.contains('mw-slide'), line = n.querySelector('.mw-line,.mw-ftrack').getBoundingClientRect(), per = (c.max - c.min) / (up ? line.height : line.width), v = slide ? slideAt(p) : X.value(id, p),
      at = (up ? line.bottom - e.clientY : e.clientX - line.left) * per + c.min, on = at >= c.min - 10 * per && at <= c.max + 10 * per, d = { el: n, ids: slide ? SLIDE : [id], p: p, keep: up };
    if (again2(n, d)) return;
    if (slide) d.move = function (dx, dy) { d.at = clamp((d.at === undefined ? v : d.at) - dy * per, 0, 127); send(d, slideTo(d.at, d.time)); };
    else d.move = function (dx, dy) { pull(d, 0, (up ? -dy : dx) * per); send(d, [Math.round(d.acc[0])]); };
    d.time = X.value(id, p);
    d.tap = function () { if (v === null || !on || Math.abs(at - v) < (up ? 14 : 9) * per) return; at = clamp(at, c.min, c.max); if (slide) slideBy(p, at - v); else { X.step(id, p, Math.round(at - v)); tell(id, p); } mark('vals'); };
    start(e, d); if (drag === d && up && e.pointerType === 'touch') hot = pullOf(id);
  }
  // Portamento from `time` to s: off at 0 (its time stays as it is), on above
  function slideTo(s, time) { s = Math.round(s); return s > 0 ? [Math.round(s - time), 1] : [0, -1]; }
  function slideBy(p, by) {
    var a = slideAt(p), s, g; if (a === null) return; s = clamp(Math.round(a + by), 0, 127);
    if (a > 0 && s > 0) X.step('glideTime', p, s - Math.round(a)); else if (s !== a && (g = X.grab(SLIDE, p))) { X.by(g, slideTo(s, X.value('glideTime', p))); X.drop(g); }
    tellSlide(p);
  }
  // Scenes: tap to go there, hold to keep the present shape in it
  function onScene(e, b) {
    var n = +b.dataset.scene, t1 = 0, t2 = 0, kept = false, d, quit = function () { clearTimeout(t1); clearTimeout(t2); b.classList.remove('hold'); }; if (e.button > 0) return;
    d = { el: b, keep: false, free: true, cancel: quit, over: quit, tap: function () { if (!kept) { X.pickScene(n); mark('head'); } }, move: function () { } }; start(e, d);
    if (X.can('keep') && ready()) { t1 = setTimeout(function () { b.classList.add('hold'); }, 150); t2 = setTimeout(function () { kept = true; quit(); X.keep(n); if (navigator.vibrate) navigator.vibrate(20); mark('head'); }, 800); }
  }
  // the 88 keys: press one to hear it, slide along them
  var played = -1;
  function playAt(e) {
    var b = el.kbd.getBoundingClientRect(), n = P.keyAt((e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height), a = hub(); if (e.clientY < b.top - 6 || e.clientY > b.bottom + 6) n = -1; if (n === played) return;
    letGo(); if (n < 0 || !a || !a.playKey) return; if (!a.playKey(n, 90)) { status('There is no MODX to play it on yet'); return; } played = n; key(n, true, 90);
  }
  function letGo() { var a = hub(); if (played < 0) return; if (a && a.playKey) a.playKey(played, 0); key(played, false); played = -1; }
  function onKeys(e) { var d = { el: el.kbd, free: true, tap: function () { }, over: letGo, move: function (dx, dy, ev) { playAt(ev); } }; if (e.button > 0) return; start(e, d); if (drag === d) playAt(e); }
  function onLumi(e) { var a = hub(), oct = a.lumiShift(), wide = el.kbd.clientWidth / 52 * 7, d = { el: el.lumi, free: true, tap: function () { }, at: 0, move: function (dx) { d.at += dx; a.lumiShift(oct + Math.round(d.at / wide)); } }; start(e, d); }

  function onDown(e) {
    var t = e.target, n; if (!t.closest) return; el.mw.classList.add('byhand');
    if ((n = t.closest('.mw-wheel'))) { takeWheel(e, n); return; }
    if ((n = t.closest('.mw-end'))) onEnd(e, n); else if (t.closest('.mw-pic')) onPic(e); else if (t.closest('.mw-super')) onSuper(e); else if (t.closest('.mw-ptrack')) onPitch(e); else if ((n = t.closest('.mw-scene'))) onScene(e, n);
    else if (t.closest('.mw-room')) onRoom(e); else if ((n = t.closest('.mw-set[data-id],.mw-fader'))) onSet(e, n); else if (t.closest('.mw-pill b')) onLumi(e); else if (t.closest('.mw-kbd')) onKeys(e); else if ((n = t.closest('.mw-raw'))) slideWave(e, n); else if (t.closest('#mw-undo')) holdUndo();
  }
  // slide across the plain waves to hear them one after another
  function slideWave(e, n) { if (e.pointerType === 'touch') return; var d = { el: el.syn, free: true, tap: function () { }, was: +n.dataset.raw, move: function (dx, dy, ev) { var u = document.elementFromPoint(ev.clientX, ev.clientY), b = u && u.closest && u.closest('.mw-raw'); if (b && +b.dataset.raw !== d.was) { d.was = +b.dataset.raw; useWave(d.was); } } }; useWave(d.was); start(e, d); }
  var undoT = 0, undone = false;
  function holdUndo() { clearTimeout(undoT); undone = false; undoT = setTimeout(function () { undone = true; X.undoAll(); T.ghost = null; mark('head'); }, 700); }

  // which setting a slider on this page moves, and of which Part
  function whose(n) { if (!n) return null; if (n.dataset.end) return { id: n.dataset.end, p: +n.closest('[data-part]').dataset.part }; if (!n.dataset.id) return null; var c = X.ctl(n.dataset.id); return { id: n.dataset.id, p: n.dataset.part ? +n.dataset.part : c && c.whole ? 0 : sel }; }
  function idsOf(n, w) { return n.classList.contains('mw-slide') ? SLIDE : [w.id]; }
  function step(n, by) {
    var w = whose(n), v; if (!w) return false; if (!X.canMove()) { X.say(X.why()); return true; }
    if (n.classList.contains('mw-slide')) { slideBy(w.p, by); mark('vals'); return true; }
    if (n.dataset.end) { v = X.get(w.id, w.p); X.put(w.id, w.p, v + endMove(w.id, w.p, v, by)); } else if (w.id === 'pitch') { by = pitchMove(octaves ? (by > 0 ? 12 : -12) : by, pitchRoom()); if (by) X.step('pitch', sel, by); } else X.step(w.id, w.p, by);
    tell(w.id, w.p); mark('vals'); dirty.side = true; return true;
  }
  function onKeyDown(e) {
    var t = e.target, n = t.closest && t.closest('[role=slider]'), by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 12, PageDown: -12 }[e.key], w, a, i;
    if (n === el.lumi && (by || /^(Home|End)$/.test(e.key))) { a = hub(); w = a.lumiShiftRoom(); a.lumiShift(by ? a.lumiShift() + (by > 0 ? 1 : -1) : e.key === 'Home' ? w.min : w.max); e.preventDefault(); return; }
    if (n && n.dataset.wheel) { if (keyWheel(e, n, by)) { e.preventDefault(); e.stopPropagation(); } return; }
    if (n && by) { step(n, by * (e.shiftKey ? 8 : 1)); e.preventDefault(); e.stopPropagation(); return; }
    if (n && (e.key === 'Delete' || e.key === 'Backspace') && (w = whose(n))) { back(idsOf(n, w), w.p); e.preventDefault(); return; }
    n = t.closest && t.closest('.mw-orb');
    if (n && by) { X.step(/Left|Right/.test(e.key) ? 'pan' : 'volume', +n.dataset.part, /Up/.test(e.key) ? -Math.abs(by) : /Down/.test(e.key) ? Math.abs(by) : by); mark('side'); e.preventDefault(); return; }
    if (n && (e.key === 'Enter' || e.key === ' ')) { pick(sel === +n.dataset.part ? 0 : +n.dataset.part); e.preventDefault(); return; }
    if (n && /^[mM]$/.test(e.key)) { w = orbs.filter(function (o) { return o.p === +n.dataset.part; })[0]; X.mute(w.p, !w.mute); e.preventDefault(); return; }
    n = t.closest && t.closest('[role=tab]'); if (n && by) { w = el.tabs.filter(function (b) { return !b.hidden; }); i = (w.indexOf(n) + (by > 0 ? 1 : w.length - 1)) % w.length; w[i].focus(); setSide(w[i].dataset.side); e.preventDefault(); return; }
    n = t.closest && t.closest('.mw-scene'); if (n && (e.key === 'Enter' || e.key === ' ')) { if (!e.repeat) X.pickScene(+n.dataset.scene); mark('head'); e.preventDefault(); }
  }
  function onClick(e) {
    var t = e.target.closest ? e.target.closest('button') : null, d = t && t.dataset, w; if (!t || !root.contains(t)) return;
    if (t === el.undo) { clearTimeout(undoT); if (!undone) { X.undoOne(); T.ghost = null; } undone = false; mark('head'); } else if (t === el.compare) { X.compare(); mark('head'); } else if (t === el.again) X.again(); else if (t === el.details) setDetail(!detail);
    else if (t === el.freeze) { freeze = !freeze; press(el.freeze, freeze); go(); } else if (t === el.oct) { octaves = !octaves; S.set('mw.octaves', octaves); mark('vals'); } else if (t === el.sound) showSide('sounds'); else if (t === el.way) A.switchTo('rig');
    else if (t === el.over) X.useLink(); else if (t === el.listen) listen(true); else if (d.side) setSide(d.side); else if (d.pick !== undefined) pick(sel === +d.pick ? 0 : +d.pick); else if (d.part && t.closest('.mw-syn')) pick(+d.part); else if (d.raw && e.detail === 0) useWave(+d.raw);
    else if (d.mute) { w = names().filter(function (p) { return p.p === +d.mute; })[0]; if (w) X.mute(w.p, !w.mute); } else if (d.lumi) { w = hub(); w.lumiShift(w.lumiShift() + +d.lumi); } else if (d.switch) { X.put(d.switch, X.ctl(d.switch).whole ? 0 : sel, t.classList.contains('on') ? 0 : 1); tell(d.switch, X.ctl(d.switch).whole ? 0 : sel); mark('vals'); }
    else if (d.kind) { kind = d.kind; sub = null; mark('side'); } else if (d.sub !== undefined) { sub = d.sub || null; mark('side'); } else if (d.no) loadSound(+d.no); else if (d.addsyn) { into = 0; X.load(SYNTH, +d.addsyn); }
    else if (d.do === 'touch') openTouch('slide');
    else if (d.do === 'bend') { w = !A.midi.bendOn; A.midi.setBendOn(w); status(w ? 'Slide on a LUMI key: the MODX bends with it' : 'Sliding on a LUMI key no longer bends the MODX'); }
    else if (d.do === 'kinds') { kind = sub = null; find = ''; mark('side'); } else if (d.do === 'dice') dice(); else if (d.do === 'last') loadSound(last); else if (d.do === 'whole') { into = 0; mark('side'); } else if (d.do === 'undoall') { X.undoAll(); mark('head'); }
    else if (d.do === 'add' || d.do === 'swap') { w = d.do === 'add' ? freePart() : sel; if (w) { setSide('sounds'); into = w; mark('side'); } } else if (d.do === 'out') { w = sel; X.takeOut(w); pick(0); status('Part ' + w + ' is taken out. Undo brings it back'); }
  }
  function onMenu(e) { var n = e.target.closest('.mw-wheel'); if (n) { e.preventDefault(); if (!handOn(n.dataset.wheel)) restWheel(n.dataset.wheel); return; }      /* (a finger that rests on a wheel is no right-click) */ n = e.target.closest('[role=slider],.mw-orb'); var j = e.target.closest('.mw-pic') ? nearest(e) : -1, w; if (j >= 0) back([PULLS[j].id], sel); else if (n && n.classList.contains('mw-orb')) back(['pan', 'volume'], +n.dataset.part); else if ((w = whose(n))) back(idsOf(n, w), w.p); else if (!e.target.closest('.mw-scene,.mw-kbd')) return; e.preventDefault(); }
  // a wheel turns only what was pressed before, so scrolling the page never moves a sound
  function onWheel(e) { var n = e.target.closest('[role=slider]'); if (n && n === document.activeElement && /^(mod|expr)$/.test(n.dataset.wheel)) { e.preventDefault(); turnTo(n.dataset.wheel, clamp(hub().wheels()[n.dataset.wheel].at + (e.deltaY < 0 ? 4 : -4) / 127, 0, 1)); return; } if (!n || n !== document.activeElement || !whose(n)) return; e.preventDefault(); step(n, e.deltaY < 0 ? 1 : -1); }

  function wire() {
    root.addEventListener('pointerdown', onDown); root.addEventListener('pointermove', onMove); root.addEventListener('pointerup', end); root.addEventListener('pointercancel', end); root.addEventListener('lostpointercapture', function (e) { if (drag && drag.id === e.pointerId) end(e); });
    root.addEventListener('pointerleave', function () { if (!drag && (hot >= 0 || over)) { hot = -1; over = null; go(); } }); root.addEventListener('click', onClick); root.addEventListener('keydown', onKeyDown); root.addEventListener('contextmenu', onMenu); root.addEventListener('wheel', onWheel, { passive: false });
    root.addEventListener('focusin', function (e) { var n = e.target.closest('.mw-grip,.mw-fader'); if (n && !drag && n.matches(':focus-visible')) { hot = pullOf(n.dataset.id); go(); } }); root.addEventListener('focusout', function (e) { if (e.target.closest('.mw-grip,.mw-fader') && !drag) { hot = -1; go(); } });
    el.cover.addEventListener('click', onCover); el.wheels.addEventListener('keyup', keyedUp); el.wheels.addEventListener('focusout', keyedUp);
    A.on('midihub:wheel', wheelSoon); ['midi:bendon', 'lumi:shape'].forEach(function (n) { A.on(n, function () { if (shown) paintKbd(); }); });
    root.addEventListener('input', function (e) { if (e.target.id === 'mw-find') { find = e.target.value.trim(); mark('side'); } });
    if (window.ResizeObserver) new ResizeObserver(resized).observe(el.mw); else window.addEventListener('resize', resized);
    if (window.IntersectionObserver) new IntersectionObserver(function (l) { el.mw.classList.toggle('low', !l[l.length - 1].isIntersecting); }).observe(q('.mw-foot'));
    document.addEventListener('keydown', function (e) { if (shown && !/^(Shift|Control|Alt|Meta)$/.test(e.key)) el.mw.classList.remove('byhand'); }, true);
    // Undo with the keyboard, only on this page and never while something is typed or a sheet is open
    document.addEventListener('keydown', function (e) { if (!shown || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'z' || A.sheet || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target || {}).tagName || '')) return; e.preventDefault(); X.undoOne(); T.ghost = null; mark('head'); });
    A.on('modx', function (n) {
      if (!shown) return; if (n.head && X.sound && X.sound !== wheelsOf) { if (wheelsOf && hub() && hub().wheelsHome) hub().wheelsHome(); wheelsOf = X.sound; }      // (a new sound starts as it was stored)
      if (n.drop && drag && drag.g && n.drop.indexOf(drag.g) >= 0) { drag.g = 0; end(); }
      if (n.head || n.via) mark('head'); if (n.vals) { dirty.side = dirty.side || side === 'room' || side === 'build'; mark('vals'); } if (n.ask) mark('side'); if (n.note) { var t = X.note(); if (t && now() - t.at < 1500) noted(t); }
    });
    A.on('audioin:ear', function (d) { if (d.tag !== 'modxwave') return; heard = d.on ? '' : d.why; hearNow(); });
    A.on('midi:note', function (d) { if (!shown || d.midi == null) return; var a = hub(), n = d.midi + (/lumi/i.test(d.port || '') && a && a.lumiShift && lumiNow() ? 12 * a.lumiShift() : 0); key(n, d.on, d.vel); });
    ['midi:range', 'midihub:lumishift', 'midihub:lumiplays'].forEach(function (n) { A.on(n, keysUp); }); ['midi:state', 'rig'].forEach(function (n) { A.on(n, function () { if (shown) mark('head'); }); });
    window.addEventListener('blur', function () { letGo(); keysUp(); dropWheels(); if (drag) end(); });
  }

  // ------------------------------------------------------------------ the page in the app
  function onShow() {
    shown = true; wheelsOf = ''; X.watch(true); keysUp(); if (!X.yielding()) SLConnect.autoConnect().then(function () { if (shown) mark('head'); }); listen(false); hearNow(); resized(); mark('head');
  }
  function onHide() {
    if (drag) end(); letGo(); dropWheels(); if (hub() && hub().wheelsHome) hub().wheelsHome(); shown = false; X.watch(false); if (A.audioIn && A.audioIn.unlisten) A.audioIn.unlisten('modxwave'); hearNow(); cancelAnimationFrame(raf); raf = 0;
  }
  // a pedal: the next or the previous Scene
  function onRemote(what) { if (what === 'stop' || !ready()) return false; var n = X.scene + (what === 'back' ? -1 : 1); if (n < 1 || n > 8) return false; X.pickScene(n); mark('head'); return 'Scene ' + n; }
  function onBack() { if (detail) { setDetail(false); return true; } if (side === 'sounds' && (kind || find)) { kind = sub = null; find = ''; mark('side'); return true; } return false; }

  A.register('modxwave', { init: build, onShow: onShow, onHide: onHide, onRemote: onRemote, onBack: onBack });

  window.SLModxWave = {
    stage: T, look: L, pick: pick, setSide: setSide, touch: openTouch, get sel() { return sel; }, get side() { return side; }, get drag() { return drag; }, get k() { return raw.slice(); }, get hot() { return hot; }, get last() { return last; },
    // suites: one look at a made-up sound (two arrays of 4096 samples), as if the MODX had played it
    hear: function (l, r, rate, fresh) { if (!fed) { fed = true; heard = ''; paintListen(); } L.l.set(l); L.r.set(r || l); look(rate || 44100, fresh || 1470); go(); }, settle: function () { read(); T.settle({ k: raw, ready: ready(), of: X.sound + '|' + sel, held: -1, want: null }, now()); go(); }
  };
})();
