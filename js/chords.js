/* GuitarLab — Chords module, rebuilt around a real fretboard.
 * Card 1: chord explorer — a big horizontal neck (its own instance, separate
 *         from the practice fretboard) showing the selected chord voicing.
 *         Root/quality dropdowns + voicing chips + in-key chips select the
 *         chord; the app plays it (tap the neck = strum, tap a dot = that
 *         note). A theory panel spells the chord, names its function in the
 *         current key, and suggests a scale to solo with (one tap jumps to
 *         the Fretboard tab and starts practicing it).
 * Card 2: progression player — diatonic palette / presets build a chord
 *         track, played in a loop; the explorer neck follows the sounding
 *         chord live.
 * Card 3: one-minute chord changes — two chords, 60 seconds, count every
 *         clean switch (the button, Space, or Next on a pedal). It lived on
 *         the Trainer page until 2.5.1 and keeps that page's store keys.
 * Registers as 'chords'. All ids/classes prefixed ch-, store keys 'ch.'
 * (card 3: 'tr.ccA', 'tr.ccB', 'tr.best.<A-B>').
 */
(function () {
  'use strict';

  var els = {};

  // 7-note scales only (diatonic() returns [] for the others).
  var SEVEN_NOTE_SCALES = Theory.SCALE_ORDER.filter(function (id) {
    return Theory.SCALES[id].steps.length === 7;
  });

  // ---------------- music-theory reference data ----------------

  // semitones-from-root -> chord-degree label (chord-tone context)
  var IV_LABELS = { 0: 'R', 1: '♭2', 2: '2', 3: '♭3', 4: '3', 5: '4',
    6: '♭5', 7: '5', 8: '♯5', 9: '6', 10: '♭7', 11: '7' };

  // scale-degree (0-based) -> harmonic function, worded for practice
  var FUNC_NAMES = [
    'tonic — home base',
    'supertonic — often sets up the dominant',
    'mediant — colors the tonic',
    'subdominant — moves away from home',
    'dominant — pulls back home',
    'submediant — the relative minor spot',
    'leading tone — tense, wants to resolve up'
  ];

  // quality -> scale that sings over it (same map the Jam page uses)
  var CHORD_SCALE = {
    maj: 'major', maj7: 'major', sus2: 'mixolydian', sus4: 'mixolydian',
    min: 'dorian', m7: 'dorian', mMaj7: 'melodicMinor',
    '7': 'mixolydian', m7b5: 'locrian', dim: 'locrian',
    dim7: 'harmonicMinor', aug: 'melodicMinor', augMaj7: 'melodicMinor'
  };

  // ---------------- state ----------------

  // explorer: the chord on the big neck (ch.libRoot/ch.libQuality keys kept
  // from the old library so users' last chord carries over)
  var ex = { rootPc: 0, quality: 'maj', shapes: [], shapeIdx: 0 };

  var st = {
    keyPc: 0,
    scaleId: 'major',
    sevenths: false,
    bpm: 90,
    barsPerChord: 1,
    view: 'guitar',         // guitar | piano | tab | sheet (ch.view)
    track: []               // [{ rootPc, quality, roman }]
  };

  var play = {
    on: false,
    timer: null,            // setInterval id (25 ms scheduler)
    raf: null,              // requestAnimationFrame id (UI sync)
    nextTime: 0,            // audio-clock time of next beat
    chordIdx: 0,
    beat: 0,                // beat index within current chord (0-based)
    countLeft: 0,           // count-in beats remaining
    seq: [],                // snapshot: [{ chord, shape, voicing, bass, name }]
    queue: [],              // scheduled UI events: [{ time, idx }] (idx -1 = count-in)
    clickBus: null          // gain node so pending clicks die instantly on stop
  };

  var LOOKAHEAD = 0.15;     // seconds
  var TICK_MS = 25;

  // card 3: the open chords of the classic one-minute drill, and one run
  var CC_CHORDS = Theory.OPEN_CHORDS;
  var cc = {
    on: false,
    timer: null,            // setInterval id (the countdown)
    end: 0,                 // Date.now() when the minute is up
    n: 0,                   // changes counted in this run
    doneAt: 0               // when the last run ran out (a late Next is not an error)
  };

  // ---------------- helpers ----------------

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function clampBpm(v) {
    v = Math.round(Number(v));
    if (!isFinite(v)) v = 90;
    if (v < 40) v = 40;
    if (v > 240) v = 240;
    return v;
  }

  function validPc(v) {
    v = Number(v);
    return isFinite(v) ? Theory.mod12(Math.round(v)) : 0;
  }

  function chordLabel(c) {
    // Prefer the name computed by Theory in the key context the chord came from
    // (palette / preset), so "F#m" in E major doesn't turn into "Gbm" here.
    if (c.name) return c.name;
    return Theory.chordName(c.rootPc, c.quality, Theory.FLAT_KEYS.has(c.rootPc));
  }

  function showError(msg) {
    els.status.className = 'ch-status error';
    els.status.textContent = msg;
  }

  function clearStatus() {
    els.status.className = 'ch-status';
    els.status.textContent = '';
  }

  // ---------------- persistence ----------------

  function loadState() {
    var g = App.store.get;

    ex.rootPc = validPc(g('ch.libRoot', 0));
    var lq = g('ch.libQuality', 'maj');
    ex.quality = Theory.QUALITY_ORDER.indexOf(lq) !== -1 ? lq : 'maj';

    st.keyPc = validPc(g('ch.key', 0));
    var sc = g('ch.scale', 'major');
    st.scaleId = SEVEN_NOTE_SCALES.indexOf(sc) !== -1 ? sc : 'major';
    st.sevenths = !!g('ch.sevenths', false);
    st.bpm = clampBpm(g('met.bpm', g('ch.bpm', 90))); // the app's ONE tempo (was a private ch.bpm)
    st.barsPerChord = Number(g('ch.barsPerChord', 1)) === 2 ? 2 : 1;
    var v = g('ch.view', 'guitar');
    st.view = /^(guitar|piano|tab|sheet)$/.test(v) ? v : 'guitar';

    st.track = [];
    var tr = g('ch.track', []);
    if (Object.prototype.toString.call(tr) === '[object Array]') {
      tr.forEach(function (c) {
        if (c && typeof c.rootPc === 'number' && isFinite(c.rootPc) && Theory.QUALITIES[c.quality]) {
          st.track.push({
            rootPc: Theory.mod12(Math.round(c.rootPc)),
            quality: c.quality,
            roman: typeof c.roman === 'string' ? c.roman : '',
            name: typeof c.name === 'string' ? c.name : ''
          });
        }
      });
    }
  }

  function saveTrack() { App.store.set('ch.track', st.track); }

  // ---------------- key-degree coloring (shared language with the fretboard) ----------------

  // colors from App.colors: by degree (interval mode — a chord tone outside
  // the key stays NON_KEY grey) or by note (every tone in its note color)
  var NON_KEY = '#8f867c';

  function keyFlat() { return Theory.keyNames(st.keyPc, st.scaleId); }
  // the explored chord: a root of the key is named the key's way (F# in A major), a borrowed one
  // the usual way (Bb in A major, not A#); the root picker says the same as the title
  function rootFlat(pc) { return keyInfo().pcSet.has(Theory.mod12(pc)) ? keyFlat() : Theory.FLAT_KEYS.has(Theory.mod12(pc)); }
  function keyInfo() {
    return Theory.scaleInfo(st.keyPc, st.scaleId, keyFlat());
  }

  // { color, isKeyRoot, deg (1-based or 0 if outside the key) } for a pitch class
  function keyTone(info, pc) {
    var step = info.pcToStep.get(pc);
    var color = App.colors.forNote(pc, step) || NON_KEY;
    if (step === undefined) return { color: color, isKeyRoot: false, deg: 0 };
    return { color: color, isKeyRoot: step === 0, deg: step + 1 };
  }

  // ---------------- card 1: chord explorer ----------------

  function curShape() {
    return ex.shapes.length ? ex.shapes[Math.min(ex.shapeIdx, ex.shapes.length - 1)] : null;
  }

  function exName() {
    return Theory.chordName(ex.rootPc, ex.quality, rootFlat(ex.rootPc));
  }

  // the big horizontal neck: high e on top (tab orientation), 5-fret window
  function renderBoard() {
    els.board.innerHTML = '';
    var shape = curShape();
    if (!shape) {
      els.board.innerHTML = '<div class="muted small">No voicing available for ' + esc(exName()) + '.</div>';
      return;
    }
    var NS = 'http://www.w3.org/2000/svg';
    var kinfo = keyInfo();
    var pf = rootFlat(ex.rootPc);
    var tun = Theory.TUNINGS.standard.midi;
    var LEFT = 74, TOP = 24, ROW = 36, COLW = 100, COLS = 5;
    var gw = COLS * COLW, gh = 5 * ROW;
    var W = LEFT + gw + 16, H = TOP + gh + 40;
    var base = shape.baseFret;

    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.setAttribute('class', 'ch-bsvg');
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');

    function el(tag, attrs, txt) {
      var e = document.createElementNS(NS, tag);
      for (var k in attrs) e.setAttribute(k, attrs[k]);
      if (txt != null) e.textContent = txt;
      svg.appendChild(e);
      return e;
    }

    // neck
    el('rect', { x: LEFT, y: TOP - 8, width: gw, height: gh + 16, rx: 5, fill: 'var(--panel)',
                 stroke: 'var(--line)', 'stroke-width': 1 });

    // inlay markers on real fret numbers inside the window
    [3, 5, 7, 9, 12, 15, 17, 19].forEach(function (fN) {
      var c = fN - base;
      if (c < 0 || c >= COLS) return;
      var x = LEFT + (c + 0.5) * COLW;
      if (fN === 12) {
        el('circle', { cx: x, cy: TOP + gh * 0.32, r: 5, fill: 'var(--line)' });
        el('circle', { cx: x, cy: TOP + gh * 0.68, r: 5, fill: 'var(--line)' });
      } else {
        el('circle', { cx: x, cy: TOP + gh * 0.5, r: 5, fill: 'var(--line)' });
      }
    });

    // frets (vertical) + fret numbers underneath
    var c;
    for (c = 0; c <= COLS; c++) {
      el('line', { x1: LEFT + c * COLW, y1: TOP - 8, x2: LEFT + c * COLW, y2: TOP + gh + 8,
                   stroke: 'var(--line)', 'stroke-width': c === 0 && base === 1 ? 0 : 2 });
    }
    if (base === 1) { // nut
      el('rect', { x: LEFT - 4, y: TOP - 8, width: 6, height: gh + 16, rx: 2, fill: '#cfd6e4' });
    }
    for (c = 0; c < COLS; c++) {
      el('text', { x: LEFT + (c + 0.5) * COLW, y: TOP + gh + 30, 'text-anchor': 'middle',
                   'font-size': 13, 'font-weight': 700, fill: 'var(--muted)' }, String(base + c));
    }

    // strings: display row r=0 (top) = high e (s=5) ... r=5 (bottom) = low E (s=0)
    var names = ['e', 'B', 'G', 'D', 'A', 'E'];
    var r, s;
    for (r = 0; r < 6; r++) {
      s = 5 - r;
      var y = TOP + r * ROW;
      el('line', { x1: LEFT, y1: y, x2: LEFT + gw, y2: y,
                   stroke: 'var(--muted)', 'stroke-opacity': 0.75,
                   'stroke-width': (1 + s * 0.35).toFixed(2) });
      el('text', { x: 16, y: y + 4, 'text-anchor': 'middle', 'font-size': 12,
                   'font-weight': 700, fill: 'var(--muted)' }, names[r]);
    }

    // fingered / open / muted per string
    for (r = 0; r < 6; r++) {
      s = 5 - r;
      var fr = shape.frets[s];
      var y2 = TOP + r * ROW;
      if (fr === -1) {
        el('text', { x: 42, y: y2 + 5, 'text-anchor': 'middle', 'font-size': 15,
                     'font-weight': 700, fill: 'var(--muted)' }, '×');
        continue;
      }
      var midi = tun[s] + fr;
      var pc = Theory.mod12(midi);
      var tone = keyTone(kinfo, pc);
      var cx = fr === 0 ? 42 : LEFT + (fr - base + 0.5) * COLW;
      var rad = fr === 0 ? 11 : 14;
      var dot = el('circle', { cx: cx, cy: y2, r: rad, fill: tone.color,
                               stroke: tone.isKeyRoot ? '#ffffff' : 'rgba(0,0,0,0.35)',
                               'stroke-width': tone.isKeyRoot ? 2 : 1 });
      dot.setAttribute('class', 'ch-bdot');
      dot.setAttribute('data-midi', midi);
      el('text', { x: cx, y: y2 + 3.8, 'text-anchor': 'middle', 'font-size': fr === 0 ? 9 : 10.5,
                   'font-weight': 700, fill: '#1c1206', 'pointer-events': 'none' },
         Theory.pcName(pc, pf));
    }
    els.board.appendChild(svg);
  }

  function renderShapeChips() {
    els.shapeSel.innerHTML = '';
    ex.shapes.forEach(function (shape, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip ch-shapechip' + (i === Math.min(ex.shapeIdx, ex.shapes.length - 1) ? ' active' : '');
      b.dataset.i = i;
      b.textContent = shape.label;
      els.shapeSel.appendChild(b);
    });
  }

  // in-key chips: the diatonic chords of the context-bar key
  function renderInKey() {
    els.inkey.innerHTML = '';
    var dia;
    try { dia = Theory.diatonic(st.keyPc, st.scaleId, st.sevenths); } catch (e) { dia = []; }
    if (!dia.length) {
      els.inkey.innerHTML = '<span class="muted small">Pick a 7-note scale in the bar above for in-key chords.</span>';
      return;
    }
    dia.forEach(function (d, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip ch-inkeychip' +
        (d.rootPc === ex.rootPc && d.quality === ex.quality ? ' active' : '');
      b.dataset.root = d.rootPc;
      b.dataset.quality = d.quality;
      b.style.setProperty('--deg-c', App.colors.forNote(d.rootPc, i)); // the chord root's color
      b.innerHTML = '<b>' + esc(d.roman) + '</b>' + esc(d.name);
      b.title = 'Load ' + d.name + ' onto the neck';
      els.inkey.appendChild(b);
    });
  }

  // find the chord's place in the current key (roman + function), if any
  function keyFunction() {
    var info = keyInfo();
    var deg = info.pcToStep.get(ex.rootPc);
    var keyName = Theory.pcName(st.keyPc, keyFlat()) + ' ' +
      (Theory.SCALES[st.scaleId] ? Theory.SCALES[st.scaleId].name.replace(/\s*\(.*\)$/, '') : '');
    if (deg === undefined) {
      return { html: esc(exName()) + '’s root isn’t in ' + esc(keyName) +
        ' — this chord lives outside the key (borrowed or chromatic).', roman: '' };
    }
    var tri = [], sev = [];
    try { tri = Theory.diatonic(st.keyPc, st.scaleId, false); } catch (e) { /* non-diatonic scale */ }
    try { sev = Theory.diatonic(st.keyPc, st.scaleId, true); } catch (e2) { /* ditto */ }
    var t = tri[deg], v = sev[deg];
    var fn = FUNC_NAMES[deg] || '';
    if (t && t.quality === ex.quality) {
      return { html: 'In ' + esc(keyName) + ': <b>' + esc(t.roman) + '</b> — ' + esc(fn) + '.', roman: t.roman };
    }
    if (v && v.quality === ex.quality) {
      return { html: 'In ' + esc(keyName) + ': <b>' + esc(v.roman) + '</b> — ' + esc(fn) + '.', roman: v.roman };
    }
    var native = t ? t.name + (v ? ' / ' + v.name : '') : '';
    return { html: 'Root is degree ' + (deg + 1) + ' of ' + esc(keyName) + ', but this quality isn’t diatonic' +
      (native ? ' (the key’s own chord there is ' + esc(native) + ')' : '') + '.', roman: '' };
  }

  function renderTheory() {
    var q = Theory.QUALITIES[ex.quality];
    var kinfo = keyInfo();
    var pf = rootFlat(ex.rootPc);

    // spelled tones: interval label + note name, colored by key degree
    var tones = '';
    var formula = [];
    q.intervals.forEach(function (iv) {
      var lbl = IV_LABELS[Theory.mod12(iv)] || String(iv);
      formula.push(lbl);
      var pc = Theory.mod12(ex.rootPc + iv);
      var tone = keyTone(kinfo, pc);
      tones += '<span class="chip ch-tonechip" style="--deg-c:' + tone.color + '">' +
        '<b>' + esc(lbl) + '</b>' + esc(Theory.pcName(pc, pf)) + '</span>';
    });
    els.tones.innerHTML = tones;
    els.formula.textContent = q.name + (q.symbol ? ' (' + q.symbol + ')' : '') +
      ' · formula ' + formula.join(' – ');

    els.fn.innerHTML = keyFunction().html;

    var sc = CHORD_SCALE[ex.quality] || 'major';
    var scName = Theory.pcName(ex.rootPc, pf) + ' ' +
      Theory.SCALES[sc].name.replace(/\s*\(.*\)$/, '');
    els.suggestName.textContent = scName;
    els.practice.dataset.scale = sc;
  }

  function exRender() {
    els.exName.textContent = exName();
    renderShapeChips();
    renderBoard();
    renderTheory();
    renderInKey();
    renderPianoChord();
    renderChTab();
    renderChSheet();
  }

  // which representation fills the main display (persisted ch.view)
  function applyChView() {
    var v = st.view;
    els.board.style.display = v === 'guitar' ? '' : 'none';
    els.boardHint.style.display = v === 'guitar' ? '' : 'none';
    els.tabWrap.style.display = v === 'tab' ? '' : 'none';
    els.sheetWrap.style.display = v === 'sheet' ? '' : 'none';
    els.pnWrap.style.display = v === 'piano' ? '' : 'none';
    els.pnWrap.classList.toggle('ch-pnbig', v === 'piano');
    // voicing chips drive the guitar-based views
    els.shapeRow.style.display = v === 'piano' ? 'none' : '';
  }

  // ---------------- tablature view: the current voicing as a tab column ----------------

  function renderChTab() {
    if (!els.tabWrap) return;
    var shape = curShape();
    var kinfo = keyInfo();
    var LABELS = ['E', 'A', 'D', 'G', 'B', 'e']; // string 0 (low) .. 5 (high)
    var tun = Theory.TUNINGS.standard.midi;
    var h = '';
    for (var li = 5; li >= 0; li--) { // high e on top
      var f = shape ? shape.frets[li] : -1;
      var cell;
      if (f < 0) {
        cell = '<span class="ch-tabx">x</span>';
      } else {
        var pc = Theory.mod12(tun[li] + f);
        var tone = keyTone(kinfo, pc);
        cell = '<span class="ch-tabn" style="color:' + tone.color + '">' + f + '</span>';
      }
      h += LABELS[li] + ' |--' + cell + '--|\n';
    }
    els.tabWrap.innerHTML = '<pre class="ch-tabpre">' + h + '</pre>' +
      '<div class="muted small">' + (shape ? esc(shape.label || '') + ' &middot; ' : '') +
      'numbers colored by scale degree &middot; tap to strum</div>';
  }

  // ---------------- notation view: the voicing on a treble staff ----------------

  var CH_LETTER_POS = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };

  function chSheetNote(midi, pf) {
    var written = midi + 12; // guitar written an octave above sounding pitch
    var name = Theory.pcName(Theory.mod12(written), pf);
    var letter = name[0];
    var acc = name.length > 1 ? name[1] : '';
    var oct = Math.floor(written / 12) - 1;
    return { pos: CH_LETTER_POS[letter] + 7 * oct, acc: acc, pc: Theory.mod12(midi) };
  }

  function renderChSheet() {
    if (!els.sheetWrap) return;
    var shape = curShape();
    if (!shape) { els.sheetWrap.innerHTML = ''; return; }
    var midis = Theory.chordVoicing(shape.frets);
    var kinfo = keyInfo();
    var pf = rootFlat(ex.rootPc);
    var GAP = 10, LEFT = 70, W = 320;
    var topPad = 6 * GAP, staffH = 8 * GAP;
    var H = staffH + topPad * 2;
    var E4POS = 30; // bottom staff line
    var notes = midis.map(function (m) { return chSheetNote(m, pf); })
      .sort(function (a, b) { return a.pos - b.pos; });
    var svg = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H +
      '" width="' + W + '" height="' + H + '">'];
    for (var l = 0; l < 5; l++) {
      var ly = topPad + staffH - l * 2 * GAP;
      svg.push('<line x1="10" y1="' + ly + '" x2="' + (W - 10) + '" y2="' + ly +
        '" stroke="var(--muted)" stroke-width="1" opacity="0.75"/>');
    }
    svg.push('<text x="14" y="' + (topPad + staffH - GAP) + '" font-size="' + (staffH * 0.95) +
      '" fill="var(--text)" font-family="serif">𝄞</text>');
    var x = LEFT + 90;
    var prevPos = null, offset = false, accN = 0;
    notes.forEach(function (sn) {
      var y = topPad + staffH - (sn.pos - E4POS) * GAP;
      // seconds can't stack — alternate note heads to the right (engraving rule)
      offset = prevPos !== null && sn.pos - prevPos === 1 ? !offset : false;
      prevPos = sn.pos;
      var nx = x + (offset ? 15 : 0);
      var lp;
      for (lp = E4POS - 2; lp >= sn.pos - (sn.pos % 2); lp -= 2) {
        if (lp < E4POS) svg.push('<line x1="' + (nx - 12) + '" y1="' + (topPad + staffH - (lp - E4POS) * GAP) +
          '" x2="' + (nx + 12) + '" y2="' + (topPad + staffH - (lp - E4POS) * GAP) +
          '" stroke="var(--muted)" stroke-width="1"/>');
      }
      for (lp = E4POS + 10; lp <= sn.pos; lp += 2) {
        svg.push('<line x1="' + (nx - 12) + '" y1="' + (topPad + staffH - (lp - E4POS) * GAP) +
          '" x2="' + (nx + 12) + '" y2="' + (topPad + staffH - (lp - E4POS) * GAP) +
          '" stroke="var(--muted)" stroke-width="1"/>');
      }
      var tone = keyTone(kinfo, sn.pc);
      var isRoot = sn.pc === Theory.mod12(ex.rootPc);
      svg.push('<ellipse cx="' + nx + '" cy="' + y + '" rx="7.5" ry="5.6" fill="' + tone.color + '"' +
        (isRoot ? ' stroke="#ffffff" stroke-width="1.6"' : '') + '/>');
      if (sn.acc) {
        // stagger accidentals leftward so close ones stay readable
        svg.push('<text x="' + (x - 22 - (accN % 2) * 14) + '" y="' + (y + 5) +
          '" font-size="15" fill="' + tone.color + '" font-weight="700">' +
          (sn.acc === '#' ? '♯' : '♭') + '</text>');
        accN++;
      }
    });
    svg.push('</svg>');
    els.sheetWrap.innerHTML = svg.join('') +
      '<div class="muted small">Written an octave above sounding pitch (guitar convention) &middot; noteheads colored by scale degree &middot; tap to strum</div>';
  }

  // ---------------- piano voicing (chords on the keys) ----------------

  var PN_WHITE = [0, 2, 4, 5, 7, 9, 11];
  var PN_LO = 60, PN_HI = 84; // C4..C6 — every close root-position voicing fits

  function pianoChordMidis() {
    var q = Theory.QUALITIES[ex.quality];
    if (!q) return [];
    var base = PN_LO + Theory.mod12(ex.rootPc);
    return q.intervals.map(function (iv) { return base + iv; });
  }

  function renderPianoChord() {
    if (!els.pnWrap) return;
    var midis = pianoChordMidis();
    var W = 30, H = 110, BW = 19, BH = 66;
    var kinfo = keyInfo();
    function wIdx(m) {
      var n = 0;
      for (var i = PN_LO; i < m; i++) if (PN_WHITE.indexOf(Theory.mod12(i)) !== -1) n++;
      return n;
    }
    var whites = '', blacks = '', dots = '';
    for (var m = PN_LO; m <= PN_HI; m++) {
      var pc = Theory.mod12(m);
      var isW = PN_WHITE.indexOf(pc) !== -1;
      var x, cx, cy;
      if (isW) {
        x = wIdx(m) * W;
        whites += '<rect class="ch-pnw" data-chpn="' + m + '" x="' + x + '" y="0" width="' + W + '" height="' + H + '" rx="3"/>';
        cx = x + W / 2; cy = H - 16;
      } else {
        x = wIdx(m) * W - BW / 2;
        blacks += '<rect class="ch-pnb" data-chpn="' + m + '" x="' + x + '" y="0" width="' + BW + '" height="' + BH + '" rx="2"/>';
        cx = x + BW / 2; cy = BH - 12;
      }
      var ti = midis.indexOf(m);
      if (ti !== -1) {
        var iv = Theory.QUALITIES[ex.quality].intervals[ti];
        var tone = keyTone(kinfo, Theory.mod12(m));
        dots += '<circle cx="' + cx + '" cy="' + cy + '" r="8.5" fill="' + tone.color + '"' +
          (iv === 0 ? ' stroke="#ffffff" stroke-width="1.8"' : '') + '/>' +
          '<text class="ch-pnlbl" x="' + cx + '" y="' + (cy + 3) + '" text-anchor="middle">' +
          esc(IV_LABELS[Theory.mod12(iv)] || String(iv)) + '</text>';
      } else if (kinfo && kinfo.pcSet.has(pc)) {
        // uniform coloration with the Piano tab: in-scale keys carry their
        // degree color everywhere, sitting back so chord tones pop
        var stone = keyTone(kinfo, pc);
        dots += '<circle cx="' + cx + '" cy="' + cy + '" r="5.5" fill="' + stone.color + '" opacity="0.4"/>';
      }
    }
    var totalW = (wIdx(PN_HI) + 1) * W;
    els.pnWrap.innerHTML = '<svg viewBox="0 0 ' + totalW + ' ' + H + '" width="' + totalW +
      '" height="' + H + '" xmlns="http://www.w3.org/2000/svg">' + whites + blacks + dots + '</svg>';

    // with a MIDI keyboard connected: light the chord tones on the device
    // (only while the Chords page is in front — the piano runner owns the
    // LEDs elsewhere) and invite a played match
    if (App.midi && App.midi.ready) {
      if (App.midi.hasOutput && App.active === 'chords' && App.midi.guide) App.midi.guide(midis, null); // keybed engine: help level + octave range
      els.pnMatch.style.display = '';
      els.pnMatch.classList.remove('ch-matched');
      els.pnMatch.textContent = 'Play it on your keyboard…';
    } else {
      els.pnMatch.style.display = 'none';
    }
  }

  function pianoStrum() {
    var midis = pianoChordMidis();
    if (!App.pianoPlay) return;
    App.getAudio();
    midis.forEach(function (m, i) { App.pianoPlay(m, i * 0.035, 1.9, 0.5); });
  }

  var matchTimer = null;

  function checkPlayedChord() {
    if (!App.midi || !els.pnMatch || els.pnMatch.style.display === 'none') return;
    var heldPcs = {};
    App.midi.held.forEach(function (m) { heldPcs[Theory.mod12(m)] = true; });
    var heldList = Object.keys(heldPcs);
    if (heldList.length < 3) return;
    var q = Theory.QUALITIES[ex.quality];
    var want = {};
    q.intervals.forEach(function (iv) { want[Theory.mod12(ex.rootPc + iv)] = true; });
    var allWanted = Object.keys(want).every(function (pc) { return heldPcs[pc]; });
    var nothingExtra = heldList.every(function (pc) { return want[pc]; });
    if (allWanted && nothingExtra) {
      els.pnMatch.textContent = 'Matched — ' + exName() + '!';
      els.pnMatch.classList.add('ch-matched');
      if (matchTimer) clearTimeout(matchTimer);
      matchTimer = setTimeout(function () {
        els.pnMatch.classList.remove('ch-matched');
        els.pnMatch.textContent = 'Play it on your keyboard…';
      }, 2500);
    }
  }

  // load a chord onto the neck. opts: {persist, strum}
  function exLoad(rootPc, quality, opts) {
    opts = opts || {};
    ex.rootPc = validPc(rootPc);
    ex.quality = Theory.QUALITIES[quality] ? quality : 'maj';
    // every playable voicing across the neck (curated shapes + generated sweep)
    try { ex.shapes = Theory.chordVoicings(ex.rootPc, ex.quality); } catch (e) { ex.shapes = []; }
    ex.shapeIdx = 0;
    els.exRoot.value = String(ex.rootPc);
    els.exQuality.value = ex.quality;
    if (opts.persist !== false) {
      App.store.set('ch.libRoot', ex.rootPc);
      App.store.set('ch.libQuality', ex.quality);
    }
    exRender();
    if (opts.strum) strumShape(curShape());
  }

  function strumShape(shape) {
    if (!shape) return;
    App.getAudio(); // ensure ctx exists / resumed inside the user gesture
    var v = Theory.chordVoicing(shape.frets);
    var gap = 0.025 + Math.random() * 0.02; // a hand, not a machine
    for (var i = 0; i < v.length; i++) {
      App.pluck(v[i], i * gap, 1.6, 0.32 * (0.9 + Math.random() * 0.2));
    }
  }

  // ---------------- card 2: palette / track ----------------

  function renderPalette() {
    els.palette.innerHTML = '';
    var dia = Theory.diatonic(st.keyPc, st.scaleId, st.sevenths);
    if (!dia.length) {
      els.palette.innerHTML = '<div class="muted small">No diatonic chords for this scale.</div>';
      return;
    }
    dia.forEach(function (d, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip ch-pal';
      b.style.setProperty('--deg-c', App.colors.forNote(d.rootPc, i)); // the chord root's color (App.colors)
      b.title = 'Add ' + d.name + ' to the progression';
      b.innerHTML = '<span class="ch-pal-roman">' + esc(d.roman) + '</span>' + esc(d.name);
      b.addEventListener('click', function () {
        appendChord({ rootPc: d.rootPc, quality: d.quality, roman: d.roman, name: d.name });
      });
      els.palette.appendChild(b);
    });
  }

  function renderTrack() {
    els.clear.hidden = !st.track.length;
    els.track.innerHTML = '';
    if (!st.track.length) {
      els.track.innerHTML = '<div class="muted small">Empty — click palette chords above or pick a preset, then press Play.</div>';
      return;
    }
    st.track.forEach(function (c, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'ch-bar';
      b.dataset.i = i;
      b.title = 'Click to remove';
      b.innerHTML = '<div class="ch-bar-name">' + esc(chordLabel(c)) + '</div>' +
                    '<div class="ch-bar-roman">' + esc(c.roman || '') + '</div>';
      els.track.appendChild(b);
    });
  }

  function setTrack(arr) {
    if (play.on) stopPlayback();
    st.track = arr;
    saveTrack();
    renderTrack();
    updatePlayBtn();
    clearStatus();
  }

  function appendChord(c) {
    setTrack(st.track.concat([c]));
  }

  function renderKeyLabel() {
    for (var i = 0; els.exRoot && i < els.exRoot.options.length; i++) els.exRoot.options[i].textContent = Theory.pcName(i, rootFlat(i));
    if (!els.keyLabel) return;
    els.keyLabel.textContent = Theory.pcName(st.keyPc, keyFlat()) +
      ' ' + (Theory.SCALES[st.scaleId] ? Theory.SCALES[st.scaleId].name : st.scaleId);
  }

  function updateSegUI() {
    var btns = els.seg.querySelectorAll('button');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('active', (btns[i].getAttribute('data-v') === '1') === st.sevenths);
    }
  }

  function applyPreset(preset) {
    // Switch scale (and chord depth) to match the preset, then replace the track.
    st.scaleId = preset.scale;
    st.sevenths = !!preset.sevenths;
    App.store.set('ch.scale', st.scaleId);
    App.store.set('ch.sevenths', st.sevenths);
    App.store.set('fb.scale', st.scaleId);
    App.emit('fb:set', { source: 'ch', root: st.keyPc, scale: st.scaleId }); // whole app follows the preset
    renderKeyLabel();
    updateSegUI();
    renderPalette();
    exRender();
    var resolved;
    try {
      resolved = Theory.resolveProgression(preset, st.keyPc);
    } catch (e) {
      showError('Could not resolve preset: ' + e.message);
      return;
    }
    setTrack(resolved.map(function (r) {
      return { rootPc: r.rootPc, quality: r.quality, roman: r.roman, name: r.name };
    }));
  }

  // ---------------- playback ----------------

  function buildChordPlayData(c) {
    var shapes = Theory.chordShapes(c.rootPc, c.quality);
    var shape = shapes.length ? shapes[0] : null;
    var voicing;
    if (shape) {
      voicing = Theory.chordVoicing(shape.frets);
    } else {
      // No shape known: build a plain voicing near midi 48 from the quality intervals.
      var r = 48 + c.rootPc;
      if (c.rootPc > 6) r -= 12;
      voicing = Theory.QUALITIES[c.quality].intervals.map(function (iv) { return r + iv; });
    }
    return {
      chord: c,
      shape: shape,
      voicing: voicing,
      bass: voicing.length ? voicing[0] : 48 + c.rootPc,
      name: chordLabel(c)
    };
  }

  function scheduleClick(t, accent) {
    var ctx = App.getAudio();
    if (!play.clickBus) return;
    var t0 = Math.max(t, ctx.currentTime);
    var osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = 900;
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(accent ? 0.11 : 0.055, t0 + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.035);
    osc.connect(g);
    g.connect(play.clickBus);
    osc.start(t0);
    osc.stop(t0 + 0.05);
  }

  function scheduleStrum(voicing, t) {
    var ctx = App.getAudio();
    var base = Math.max(0, t - ctx.currentTime);
    var gap = 0.028 + Math.random() * 0.018;
    for (var i = 0; i < voicing.length; i++) {
      App.pluck(voicing[i], base + i * gap, 1.4, 0.3 * (0.9 + Math.random() * 0.2));
    }
  }

  function scheduler() {
    var ctx = App.getAudio();
    var horizon = ctx.currentTime + LOOKAHEAD;
    while (play.on && play.nextTime < horizon) {
      var t = play.nextTime;
      var spb = 60 / st.bpm;

      if (play.countLeft > 0) {
        scheduleClick(t, play.countLeft === 4);
        if (play.countLeft === 4) play.queue.push({ time: t, idx: -1 });
        play.countLeft--;
      } else {
        if (!play.seq.length) { stopPlayback(); return; }
        var cur = play.seq[play.chordIdx];
        if (play.beat === 0) {
          scheduleStrum(cur.voicing, t);
          play.queue.push({ time: t, idx: play.chordIdx });
        } else if (play.beat % 4 === 2) {
          // beat 3 of each bar: bass note alone
          App.pluck(cur.bass, Math.max(0, t - ctx.currentTime), 0.9, 0.3);
        }
        scheduleClick(t, false);
        var beatsPerChord = st.barsPerChord * 4;
        play.beat++;
        if (play.beat >= beatsPerChord) {
          play.beat = 0;
          play.chordIdx = (play.chordIdx + 1) % play.seq.length;
        }
      }
      play.nextTime = t + spb;
    }
  }

  function clearActiveBars() {
    var act = els.track.querySelectorAll('.ch-bar.ch-active');
    for (var i = 0; i < act.length; i++) act[i].classList.remove('ch-active');
  }

  function setNow(idx) {
    clearActiveBars();
    if (idx >= 0 && play.seq[idx]) {
      var bars = els.track.querySelectorAll('.ch-bar');
      if (bars[idx]) bars[idx].classList.add('ch-active');
      var cur = play.seq[idx];
      els.nowName.textContent = cur.name;
      els.nowRoman.textContent = cur.chord.roman || '';
      // the explorer neck follows the sounding chord (not persisted — the
      // user's own selection comes back on the next manual pick)
      exLoad(cur.chord.rootPc, cur.chord.quality, { persist: false });
    } else {
      els.nowName.textContent = 'Count-in';
      els.nowRoman.textContent = '1 · 2 · 3 · 4';
    }
  }

  function frame() {
    if (!play.on) return;
    var ctx = App.getAudio();
    while (play.queue.length && play.queue[0].time <= ctx.currentTime + 0.02) {
      setNow(play.queue.shift().idx);
    }
    play.raf = requestAnimationFrame(frame);
  }

  function startPlayback() {
    if (!st.track.length) {
      showError('Add chords to the progression first.');
      return;
    }
    clearStatus();
    var ctx;
    try {
      ctx = App.getAudio();
    } catch (e) {
      showError('Audio is unavailable in this browser: ' + e.message);
      return;
    }
    try {
      play.seq = st.track.map(buildChordPlayData);
    } catch (e2) {
      showError('Could not build chord voicings: ' + e2.message);
      return;
    }
    play.on = true;
    App.wake.acquire('ch-play');
    play.chordIdx = 0;
    play.beat = 0;
    play.countLeft = els.countin.checked ? 4 : 0;
    play.queue = [];
    play.clickBus = ctx.createGain();
    play.clickBus.gain.value = 1;
    play.clickBus.connect(ctx.destination);
    play.nextTime = ctx.currentTime + 0.12;

    els.now.classList.add('ch-on');
    els.nowName.textContent = '';
    els.nowRoman.textContent = '';

    play.timer = setInterval(scheduler, TICK_MS);
    scheduler(); // fill the first lookahead window immediately
    play.raf = requestAnimationFrame(frame);
    updatePlayBtn();
  }

  function stopPlayback() {
    if (play.timer !== null) { clearInterval(play.timer); play.timer = null; }
    if (play.raf !== null) { cancelAnimationFrame(play.raf); play.raf = null; }
    if (play.clickBus) {
      try { play.clickBus.disconnect(); } catch (e) { /* already gone */ }
      play.clickBus = null;
    }
    play.on = false;
    App.wake.release('ch-play');
    play.queue = [];
    play.seq = [];
    if (els.now) els.now.classList.remove('ch-on');
    if (els.track) clearActiveBars();
    if (els.play) updatePlayBtn();
  }

  function togglePlay() {
    if (play.on) stopPlayback();
    else startPlayback();
  }

  function updatePlayBtn() {
    var b = els.play;
    b.disabled = !play.on && st.track.length === 0;
    b.textContent = play.on ? 'Stop' : 'Play';
    b.classList.toggle('primary', !play.on);
    b.classList.toggle('danger', play.on);
    App.emit('transport:changed', { page: 'chords' }); // the master transport (js/transport.js) mirrors it
  }

  // ---------------- one-minute chord changes ----------------

  // one best score per pair, whichever way round it is picked
  function ccBestKey() {
    return 'tr.best.' + [els.ccA.value, els.ccB.value].sort().join('-');
  }

  function ccPaintBest() {
    var b = App.store.get(ccBestKey(), null);
    els.ccBest.textContent = 'Best: ' + (b == null ? '—' : b);
  }

  // the card at rest: pickers and Start open, the counter locked
  function ccIdle(msg) {
    if (cc.timer) { clearInterval(cc.timer); cc.timer = null; }
    cc.on = false;
    App.wake.release('ch-cc');
    els.ccResult.textContent = msg;
    els.ccStart.disabled = els.ccA.disabled = els.ccB.disabled = false;
    els.ccCount.disabled = true;
  }

  function ccStart() {
    if (cc.on) return;
    App.getAudio(); // user gesture: unlock audio for the end-of-run chime
    cc.on = true;
    cc.n = 0;
    cc.doneAt = 0;
    cc.end = Date.now() + 60000;
    App.wake.acquire('ch-cc');
    els.ccNum.textContent = '0';
    els.ccResult.textContent = '';
    els.ccStart.disabled = els.ccA.disabled = els.ccB.disabled = true;
    els.ccCount.disabled = false;
    ccTick();
    cc.timer = setInterval(ccTick, 150);
  }

  function ccTick() {
    var rem = cc.end - Date.now();
    if (rem <= 0) { ccFinish(); return; }
    els.ccClock.textContent = String(Math.ceil(rem / 1000));
  }

  function ccFinish() {
    var key = ccBestKey();
    var prev = App.store.get(key, null);
    var best = cc.n > 0 && (prev == null || cc.n > prev);
    if (best) App.store.set(key, cc.n);
    cc.doneAt = Date.now();
    els.ccClock.textContent = '0';
    App.pluck(76, 0, 0.3, 0.5); // chime: two quick high plucks
    App.pluck(83, 0.15, 0.5, 0.5);
    ccIdle(cc.n + ' changes per minute' + (best ? ' — new best!' : ''));
    ccPaintBest();
  }

  function ccReset(say) {
    var was = cc.on;
    cc.n = 0;
    cc.doneAt = 0; // a cancelled run did not run out
    els.ccClock.textContent = '60';
    els.ccNum.textContent = '0';
    ccIdle(was && say ? 'Run cancelled.' : '');
  }

  function ccCount() {
    if (!cc.on) return;
    cc.n++;
    els.ccNum.textContent = String(cc.n);
  }

  // ---------------- init ----------------

  var CSS = '' +
    // chord names are mixed-case ("Gm7") — the caps-only display face would
    // flatten them, so they stay on the condensed face
    '.ch-exname{font-family:var(--font-condensed,var(--font-display));font-size:34px;' +
      'font-weight:700;letter-spacing:1px;line-height:1;min-width:90px;}' +
    '.ch-boardwrap{overflow-x:auto;margin-top:12px;}' +
    '.ch-pnwrap{overflow-x:auto;margin-top:8px;}' +
    '.ch-pnwrap svg{display:block;cursor:pointer;}' +
    '.ch-pnw.ch-pndown{fill:#ffce7d;stroke:#e8912a;}' +
    '.ch-pnb.ch-pndown{fill:#b9791f;stroke:#e8912a;}' +
    '.ch-pnwrap.ch-pnbig{margin-top:12px;}' +
    '.ch-pnwrap.ch-pnbig svg{width:100%;min-width:540px;max-width:760px;height:auto;}' +
    '.ch-tabwrap{margin-top:12px;}' +
    '.ch-tabpre{font-family:ui-monospace,Consolas,Menlo,monospace;font-size:22px;line-height:1.5;' +
      'background:var(--card2);border:1px solid var(--line);border-radius:10px;' +
      'padding:16px 20px;margin:0;color:var(--muted);cursor:pointer;display:inline-block;}' +
    '.ch-tabn{font-weight:700;}' +
    '.ch-tabx{opacity:0.55;}' +
    '.ch-sheetwrap{margin-top:12px;overflow-x:auto;background:var(--card2);border:1px solid var(--line);' +
      'border-radius:10px;padding:12px 14px;cursor:pointer;}' +
    '.ch-sheetwrap svg{display:block;}' +
    '.ch-pnw{fill:#f7f3ea;stroke:#b9b0a2;stroke-width:1;}' +
    '.ch-pnb{fill:#221d20;stroke:#000;stroke-width:1;}' +
    '.ch-pnlbl{font:700 10px var(--font-body);fill:#1c1206;}' +
    '#ch-pn-match.ch-matched{border-color:var(--green);color:var(--green);}' +
    '.ch-bsvg{display:block;width:100%;min-width:540px;max-width:760px;height:auto;cursor:pointer;}' +
    '.ch-bdot{cursor:pointer;}' +
    '.ch-bdot:hover{stroke:#ffffff;stroke-width:2;}' +
    '.ch-shapesel{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;}' +
    '.ch-shapechip{cursor:pointer;font-family:inherit;color:var(--text);}' +
    '.ch-inkeyrow{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:12px;}' +
    '.ch-inkeychip{cursor:pointer;font-family:inherit;color:var(--text);gap:7px;' +
      'border-color:var(--deg-c,var(--line));}' +
    '.ch-inkeychip b{color:var(--deg-c,var(--accent));}' +
    '.ch-inkeychip.active{box-shadow:0 0 10px var(--deg-c,var(--accent-glow));color:var(--text);}' +
    '.ch-theory{margin-top:14px;display:flex;flex-direction:column;gap:9px;}' +
    '.ch-tones{display:flex;flex-wrap:wrap;gap:8px;}' +
    '.ch-tonechip{border-color:var(--deg-c,var(--line));gap:7px;}' +
    '.ch-tonechip b{color:var(--deg-c,var(--accent));font-size:14px;}' +
    '.ch-fnline{font-size:14px;}' +
    '.ch-field{display:inline-flex;flex-direction:column;gap:4px;font-size:13px;' +
      'letter-spacing:.1px;color:var(--label,var(--muted));font-weight:500;}' +
    '.ch-palette{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 14px;}' +
    '.chip.ch-pal{cursor:pointer;font-family:inherit;color:var(--text);gap:7px;' +
      'border-color:var(--deg-c,var(--ctl-border));}' +
    '.chip.ch-pal:hover{border-color:var(--accent-dim);}' +
    '.ch-pal-roman{color:var(--deg-c,var(--accent));}' +
    '.ch-trackwrap{display:flex;gap:16px;align-items:stretch;flex-wrap:wrap;}' +
    '.ch-trackbox{flex:1 1 320px;min-width:0;}' +
    '.ch-trackbox h3{margin:0;}' +
    '.ch-track{display:flex;flex-wrap:wrap;gap:8px;min-height:56px;align-items:center;margin-top:8px;}' +
    '.ch-bar{background:var(--card2);border:1px solid var(--line);border-radius:10px;' +
      'padding:7px 12px;cursor:pointer;text-align:center;color:var(--text);font-family:inherit;}' +
    '.ch-bar:hover{border-color:var(--red);}' +
    '.ch-bar-name{font-family:var(--font-condensed);font-size:17px;font-weight:700;line-height:1.15;}' +
    '.ch-bar-roman{font-size:12px;color:var(--muted);}' +
    '.ch-bar.ch-active{border-color:var(--accent);box-shadow:0 0 0 1px var(--accent);}' +
    '.ch-bar.ch-active .ch-bar-name{color:var(--accent);}' +
    '.ch-now{display:none;flex-direction:column;align-items:center;justify-content:center;gap:2px;' +
      'background:var(--card2);border:1px solid var(--line);border-radius:10px;padding:12px 20px;}' +
    '.ch-now.ch-on{display:flex;}' +
    '.ch-now-name{font-family:var(--font-condensed);font-size:40px;font-weight:700;line-height:1.1;}' +
    '.ch-check{display:inline-flex;align-items:center;gap:7px;font-size:13px;' +
      'color:var(--muted);font-weight:600;cursor:pointer;}' +
    '.ch-status{margin-top:10px;}' +
    '.ch-status:empty{display:none;}' +
    '#ch-clear[hidden]{display:none;}' +
    // card 3: the +1 button is the whole width, amber while a run counts
    '.ch-cc-count{width:100%;font-size:22px;padding:20px 10px;margin:12px 0 10px;border-radius:12px;}' +
    '.ch-cc-count:not([disabled]){background:var(--accent);color:#171106;border-color:var(--accent);}' +
    '.ch-cc-changes{text-align:center;}' +
    // rows mixing label-above selects with buttons: line up the bottom edges
    '.ch-exrow,.ch-playrow{align-items:flex-end;}' +
    '.ch-check,.ch-playrow>.muted{min-height:40px;}' +
    '.ch-playrow>.muted{display:inline-flex;align-items:center;}' +
    // light theme: the bright degree palette is unreadable as TEXT on white —
    // deepen it (borders keep the pure color)
    ':root[data-theme="light"] .ch-inkeychip b,:root[data-theme="light"] .ch-tonechip b,' +
      ':root[data-theme="light"] .ch-pal-roman{color:color-mix(in srgb,var(--deg-c,var(--accent)) 55%,#000);}' +
    // phone: the chord name gets its own line, Root/Chord/View share one,
    // Strum and + Progression split the next
    '@media (max-width:640px){' +
      '.ch-exname{flex-basis:100%;}' +
      '.ch-exrow>label.field{min-width:0;}' +
      '.ch-exrow>label.field:nth-of-type(2){flex:1 1 0;}' +
      '.ch-exrow select{width:100%;}' +
      '#ch-ex-strum,#ch-ex-add{flex:1 1 calc(50% - 7px);}' +
    '}';

  function buildDOM(root) {
    root.innerHTML =
      '<div class="card">' +
        '<h2>Chord explorer</h2>' +
        // 1. where most journeys start: the chords of the current key
        '<div class="ch-inkeyrow">' +
          '<button type="button" class="chip key-link" id="ch-key-label" data-keylink title="Tap to change the key, scale or tempo for the whole app"></button>' +
          '<span class="seg" id="ch-seg">' +
            '<button type="button" data-v="0">Triads</button>' +
            '<button type="button" data-v="1">7ths</button>' +
          '</span>' +
          '<span id="ch-inkey" class="ch-inkeyrow" style="margin-top:0"></span>' +
        '</div>' +
        // 2. the chord itself: name, free pickers, view, actions
        '<div class="row ch-exrow" style="margin-top:16px">' +
          '<span class="ch-exname" id="ch-ex-name"></span>' +
          '<label class="field">Root<select id="ch-ex-root"></select></label>' +
          '<label class="field">Chord<select id="ch-ex-quality"></select></label>' +
          '<label class="field">View<select id="ch-view" title="See the chord as a guitar neck, piano keys, tablature or notation">' +
            '<option value="guitar">Guitar</option>' +
            '<option value="piano">Piano</option>' +
            '<option value="tab">Tab</option>' +
            '<option value="sheet">Notation</option>' +
          '</select></label>' +
          '<button type="button" class="btn primary" id="ch-ex-strum">Strum</button>' +
          '<button type="button" class="btn" id="ch-ex-add" title="Append this chord to the progression below">+ Progression</button>' +
        '</div>' +
        // 3. every voicing across the neck, then the chord in the chosen view
        '<div id="ch-shaperow">' +
          '<div class="ch-field" style="margin-top:12px"><span>Voicings &mdash; low to high</span></div>' +
          '<div class="ch-shapesel" id="ch-shapesel" style="margin-top:7px"></div>' +
        '</div>' +
        '<div class="ch-boardwrap" id="ch-board" title="Tap the neck to strum; tap a note to hear it"></div>' +
        '<div class="ch-tabwrap" id="ch-tabwrap" style="display:none" title="Tap to strum"></div>' +
        '<div class="ch-sheetwrap" id="ch-sheetwrap" style="display:none" title="Tap to strum"></div>' +
        '<div class="muted small" id="ch-boardhint">Tap anywhere on the neck to strum &middot; tap a single note to hear it alone.</div>' +
        '<div class="ch-theory">' +
          '<div class="ch-tones" id="ch-tones"></div>' +
          '<div class="muted small" id="ch-formula"></div>' +
          '<div class="ch-fnline" id="ch-fn"></div>' +
          '<div class="row tight"><span class="muted small">Solo over it with</span>' +
            '<span class="chip" id="ch-suggest-name"></span>' +
            '<button type="button" class="btn sm" id="ch-practice" title="Set up the fretboard with this scale and start the practice runner">Practice it ' + App.icon('right', 13) + '</button>' +
          '</div>' +
        '</div>' +
        // 4. the same chord on the piano — the main display in Piano view;
        // with a MIDI keyboard connected the tones light on the device and
        // playing them together confirms the match (any view)
        '<div class="ch-pnwrap" id="ch-pnwrap" title="Tap to hear the chord on piano"></div>' +
        '<div class="row tight" style="margin-top:10px">' +
          '<button type="button" class="btn sm" id="ch-pn-play" title="Hear the chord on piano">' + App.icon('play', 13) + ' Piano</button>' +
          '<span class="chip" id="ch-pn-match" style="display:none">Play it on your keyboard&hellip;</span>' +
        '</div>' +
      '</div>' +
      '<div class="card">' +
        '<h2>Progression player</h2>' +
        '<div class="row">' +
          '<label class="field">Preset<select id="ch-preset"></select></label>' +
          '<span class="muted small">Tap palette chords to build; the neck above follows the chord as it plays.</span>' +
        '</div>' +
        '<div id="ch-palette" class="ch-palette"></div>' +
        '<div class="ch-trackwrap">' +
          '<div class="ch-trackbox">' +
            '<div class="row spread">' +
              '<h3>Progression</h3>' +
              '<button id="ch-clear" class="btn sm danger" type="button">Clear</button>' +
            '</div>' +
            '<div id="ch-track" class="ch-track"></div>' +
          '</div>' +
          '<div id="ch-now" class="ch-now">' +
            '<div id="ch-now-name" class="ch-now-name"></div>' +
            '<div id="ch-now-roman" class="muted"></div>' +
          '</div>' +
        '</div>' +
        '<div class="row ch-playrow" style="margin-top:14px">' +
          '<label class="field">BPM<input id="ch-bpm" type="number" min="40" max="240" step="1"></label>' +
          '<label class="field">Bars / chord<select id="ch-bars">' +
            '<option value="1">1</option><option value="2">2</option></select></label>' +
          '<label class="ch-check"><input id="ch-countin" type="checkbox"> Count-in</label>' +
          '<button id="ch-play" class="btn primary" type="button">Play</button>' +
          '<span class="muted small">Space toggles play</span>' +
        '</div>' +
        '<div id="ch-status" class="ch-status"></div>' +
      '</div>' +
      '<div class="card" id="ch-cc-card">' +
        '<h2>One-minute chord changes</h2>' +
        '<div class="row tight">' +
          '<label class="field">Chord A<select id="ch-cc-a"></select></label>' +
          '<label class="field">Chord B<select id="ch-cc-b"></select></label>' +
          '<span class="chip" id="ch-cc-best">Best: &mdash;</span>' +
        '</div>' +
        '<div class="row" style="margin-top:10px">' +
          '<div class="big-display" id="ch-cc-clock">60</div>' +
          '<div class="ch-cc-changes">' +
            '<div class="mid-display" id="ch-cc-num">0</div>' +
            '<div class="small muted">changes</div>' +
          '</div>' +
        '</div>' +
        '<button type="button" class="btn ch-cc-count" id="ch-cc-count" disabled>+1 change (or Space)</button>' +
        '<div class="row tight">' +
          '<button type="button" class="btn primary" id="ch-cc-start">Start 60 s</button>' +
          '<button type="button" class="btn" id="ch-cc-reset">Reset</button>' +
          '<span class="small muted" id="ch-cc-result"></span>' +
        '</div>' +
      '</div>';

    els.exName = document.getElementById('ch-ex-name');
    els.exRoot = document.getElementById('ch-ex-root');
    els.exQuality = document.getElementById('ch-ex-quality');
    els.exStrum = document.getElementById('ch-ex-strum');
    els.exAdd = document.getElementById('ch-ex-add');
    els.inkey = document.getElementById('ch-inkey');
    els.board = document.getElementById('ch-board');
    els.shapeSel = document.getElementById('ch-shapesel');
    els.tones = document.getElementById('ch-tones');
    els.formula = document.getElementById('ch-formula');
    els.fn = document.getElementById('ch-fn');
    els.suggestName = document.getElementById('ch-suggest-name');
    els.practice = document.getElementById('ch-practice');
    els.keyLabel = document.getElementById('ch-key-label');
    els.seg = document.getElementById('ch-seg');
    els.preset = document.getElementById('ch-preset');
    els.palette = document.getElementById('ch-palette');
    els.track = document.getElementById('ch-track');
    els.clear = document.getElementById('ch-clear');
    els.now = document.getElementById('ch-now');
    els.nowName = document.getElementById('ch-now-name');
    els.nowRoman = document.getElementById('ch-now-roman');
    els.bpm = document.getElementById('ch-bpm');
    els.bars = document.getElementById('ch-bars');
    els.countin = document.getElementById('ch-countin');
    els.play = document.getElementById('ch-play');
    els.status = document.getElementById('ch-status');
    els.pnWrap = document.getElementById('ch-pnwrap');
    els.pnPlay = document.getElementById('ch-pn-play');
    els.pnMatch = document.getElementById('ch-pn-match');
    els.view = document.getElementById('ch-view');
    els.tabWrap = document.getElementById('ch-tabwrap');
    els.sheetWrap = document.getElementById('ch-sheetwrap');
    els.boardHint = document.getElementById('ch-boardhint');
    els.shapeRow = document.getElementById('ch-shaperow');
    els.ccA = document.getElementById('ch-cc-a');
    els.ccB = document.getElementById('ch-cc-b');
    els.ccBest = document.getElementById('ch-cc-best');
    els.ccClock = document.getElementById('ch-cc-clock');
    els.ccNum = document.getElementById('ch-cc-num');
    els.ccCount = document.getElementById('ch-cc-count');
    els.ccStart = document.getElementById('ch-cc-start');
    els.ccReset = document.getElementById('ch-cc-reset');
    els.ccResult = document.getElementById('ch-cc-result');
  }

  function addOption(sel, value, label) {
    var o = document.createElement('option');
    o.value = value;
    o.textContent = label;
    sel.appendChild(o);
  }

  function fillSelects() {
    var i;
    for (i = 0; i < 12; i++) {
      var nm = Theory.pcName(i, Theory.FLAT_KEYS.has(i));
      addOption(els.exRoot, String(i), nm);
    }
    Theory.QUALITY_ORDER.forEach(function (q) {
      var qq = Theory.QUALITIES[q];
      addOption(els.exQuality, q, qq.name + (qq.symbol ? ' (' + qq.symbol + ')' : ''));
    });
    addOption(els.preset, '', '— choose preset —');
    Theory.PROGRESSIONS.forEach(function (p) {
      addOption(els.preset, p.id, p.name);
    });
    CC_CHORDS.forEach(function (c) {
      addOption(els.ccA, c, c);
      addOption(els.ccB, c, c);
    });
  }

  function wire() {
    els.exRoot.addEventListener('change', function () {
      exLoad(els.exRoot.value, ex.quality, { strum: true });
    });
    els.exQuality.addEventListener('change', function () {
      exLoad(ex.rootPc, els.exQuality.value, { strum: true });
    });
    els.exStrum.addEventListener('click', function () { strumShape(curShape()); });
    els.view.value = st.view;
    els.view.addEventListener('change', function () {
      if (!/^(guitar|piano|tab|sheet)$/.test(this.value)) return;
      st.view = this.value;
      App.store.set('ch.view', st.view);
      applyChView();
      exRender();
    });
    els.tabWrap.addEventListener('click', function () { strumShape(curShape()); });
    els.sheetWrap.addEventListener('click', function () { strumShape(curShape()); });
    els.pnPlay.addEventListener('click', pianoStrum);
    els.pnWrap.addEventListener('click', function (e) {
      var k = e.target.closest ? e.target.closest('[data-chpn]') : null;
      if (k && App.pianoPlay) {
        App.getAudio();
        App.pianoPlay(parseInt(k.getAttribute('data-chpn'), 10), 0, 1.6, 0.5);
      } else {
        pianoStrum();
      }
    });
    // MIDI keyboard: held notes light the on-screen keys (same amber press
    // as the Piano tab) and matching the chord confirms it; connect /
    // disconnect repaints the panel (match chip + device LEDs)
    App.on('midi:note', function (d) {
      if (!d) return;
      var k = els.pnWrap.querySelector('[data-chpn="' + d.midi + '"]');
      if (k) k.classList.toggle('ch-pndown', !!d.on);
      if (d.on) checkPlayedChord();
    });
    App.on('midi:state', function () { renderPianoChord(); });
    els.exAdd.addEventListener('click', function () {
      appendChord({ rootPc: ex.rootPc, quality: ex.quality,
        roman: keyFunction().roman, name: exName() });
    });
    els.shapeSel.addEventListener('click', function (e) {
      var b = e.target.closest('.ch-shapechip');
      if (!b) return;
      ex.shapeIdx = Number(b.dataset.i) || 0;
      renderShapeChips();
      renderBoard();
      renderChTab();   // tab + notation views follow the chosen voicing
      renderChSheet();
      strumShape(curShape());
    });
    els.inkey.addEventListener('click', function (e) {
      var b = e.target.closest('.ch-inkeychip');
      if (!b) return;
      exLoad(b.dataset.root, b.dataset.quality, { strum: true });
    });
    els.board.addEventListener('click', function (e) {
      var dot = e.target.closest && e.target.closest('[data-midi]');
      if (dot) {
        App.getAudio();
        App.pluck(Number(dot.getAttribute('data-midi')), 0, 1.4, 0.4);
      } else {
        strumShape(curShape());
      }
    });
    els.practice.addEventListener('click', function () {
      // the fretboard applies root+scale, switches tabs and starts the runner
      App.emit('fb:practice', { root: ex.rootPc, scale: els.practice.dataset.scale });
    });

    els.seg.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      var v = b.getAttribute('data-v') === '1';
      if (v === st.sevenths) return;
      st.sevenths = v;
      App.store.set('ch.sevenths', v);
      updateSegUI();
      renderInKey();
      renderPalette();
      // showing the tonic? follow the depth switch (G <-> Gmaj7)
      var tonic = keyTonic();
      if (tonic && ex.rootPc === tonic.rootPc) exLoad(tonic.rootPc, tonic.quality, {});
    });
    els.preset.addEventListener('change', function () {
      var id = els.preset.value;
      els.preset.value = ''; // reset so the same preset can be re-applied later
      if (!id) return;
      for (var i = 0; i < Theory.PROGRESSIONS.length; i++) {
        if (Theory.PROGRESSIONS[i].id === id) { applyPreset(Theory.PROGRESSIONS[i]); return; }
      }
    });

    els.track.addEventListener('click', function (e) {
      var b = e.target.closest('.ch-bar');
      if (!b) return;
      var i = Number(b.dataset.i);
      var next = st.track.slice();
      next.splice(i, 1);
      setTrack(next);
    });
    els.clear.addEventListener('click', function () { setTrack([]); });

    els.bpm.addEventListener('change', function () {
      st.bpm = clampBpm(els.bpm.value);
      els.bpm.value = st.bpm;
      App.store.set('met.bpm', st.bpm);
      App.emit('tempo', { bpm: st.bpm, source: 'ch' }); // metronome, Jam, Neck, Keys follow
    });
    App.on('tempo', function (d) {
      if (!d || d.source === 'ch' || !isFinite(d.bpm)) return;
      st.bpm = clampBpm(d.bpm);
      els.bpm.value = st.bpm;
    });
    els.bars.addEventListener('change', function () {
      st.barsPerChord = els.bars.value === '2' ? 2 : 1;
      App.store.set('ch.barsPerChord', st.barsPerChord);
    });
    els.play.addEventListener('click', togglePlay);

    // card 3: the pair is remembered, each pair has its own best
    els.ccA.addEventListener('change', function () {
      App.store.set('tr.ccA', els.ccA.value);
      ccPaintBest();
    });
    els.ccB.addEventListener('change', function () {
      App.store.set('tr.ccB', els.ccB.value);
      ccPaintBest();
    });
    els.ccStart.addEventListener('click', ccStart);
    els.ccReset.addEventListener('click', function () { ccReset(true); });
    els.ccCount.addEventListener('click', ccCount);
  }

  function init(rootEl) {
    App.injectCSS('chords', CSS);
    loadState();
    buildDOM(rootEl);
    fillSelects();

    els.bpm.value = st.bpm;
    els.bars.value = String(st.barsPerChord);
    updateSegUI();
    var ccA = App.store.get('tr.ccA', 'C'), ccB = App.store.get('tr.ccB', 'G');
    els.ccA.value = CC_CHORDS.indexOf(ccA) !== -1 ? ccA : 'C';
    els.ccB.value = CC_CHORDS.indexOf(ccB) !== -1 ? ccB : 'G';
    ccPaintBest();

    wire();
    renderKeyLabel();

    // stay linked to the fretboard's scale: seed from its saved state now,
    // follow its changes live (7-note scales only - the palette is diatonic)
    applyFbScale(App.store.get('fb.root', 9), App.store.get('fb.scale', 'minorPent'), true); // same defaults as the bar
    App.on('fb:scale', function (d) {
      if (d) applyFbScale(d.root, d.scale, false);
    });
    App.on('colors', function () { exRender(); }); // Interval | Note, palette edits

    // open on the tonic chord of the current key — the explorer starts where
    // the scale in the bar points (stored chord is the fallback)
    applyChView();
    var tonic = keyTonic();
    if (tonic) exLoad(tonic.rootPc, tonic.quality, { persist: false });
    else exLoad(ex.rootPc, ex.quality, { persist: false });
    renderPalette();
    renderTrack();
    updatePlayBtn();
  }

  // the tonic chord of the current key/scale ({rootPc, quality} or null)
  function keyTonic() {
    try {
      var dia = Theory.diatonic(st.keyPc, st.scaleId, st.sevenths);
      return dia.length ? dia[0] : null;
    } catch (e) { return null; }
  }

  function applyFbScale(root, scale, quiet) {
    if (typeof root !== 'number' || !isFinite(root)) return;
    if (!scale || !Theory.SCALES[scale]) return;
    // 5- and 6-note scales (pentatonic, blues) have no chords of their own:
    // show the chords of the major / minor key they sit in, same root
    scale = Theory.parentScale(scale);
    st.keyPc = validPc(root);
    st.scaleId = scale;
    App.store.set('ch.key', st.keyPc);
    App.store.set('ch.scale', st.scaleId);
    renderKeyLabel();
    if (!quiet) {           // live change: refresh what is on screen
      renderPalette();
      // the explorer is LINKED to the scale: picking a key loads its tonic
      // chord (I of major, i of minor, ...) onto the neck
      var tonic = keyTonic();
      if (tonic) exLoad(tonic.rootPc, tonic.quality, {});
      else exRender();      // non-diatonic edge: just recolor what's shown
    }
  }

  function onHide() {
    stopPlayback();
    if (cc.on) ccReset(true); // a one-minute run does not go on behind another page
    if (App.midi && App.midi.guide) App.midi.guide(null, null); // hand the keybed back
  }

  function onKey(e) {
    if (e.code === 'Space' || e.key === ' ' || e.key === 'Spacebar') {
      if (cc.on) { // a one-minute run owns Space: every press is one change
        e.preventDefault();
        if (!e.repeat) ccCount();
        return;
      }
      if (e.repeat) return;
      if (play.on || st.track.length) {
        e.preventDefault();
        togglePlay(); // keydown is a user gesture, so getAudio() inside is fine
      }
    }
  }

  // the CONTROLLER REMOTE (js/remote.js): a foot for the one-minute run, the
  // one hands-busy thing on this page. NEXT counts a change while a run goes
  // (like Space), STOP is its Reset. No remoteKey: this page listens to the
  // keys (the chord match), so the lowest key is never reserved here.
  function onRemote(action) {
    if (action === 'next') {
      if (cc.on) { ccCount(); return 'Change ' + cc.n; }
      // the minute just ran out under the foot: say so, not "nothing here"
      if (cc.doneAt && Date.now() - cc.doneAt < 1500) return 'Time’s up';
      return false;
    }
    if (action === 'stop' && cc.on) { ccReset(true); return 'Run cancelled'; }
    return false;
  }

  function onShow() {
    renderKeyLabel();
    exRender(); // key or degree palette may have changed while away
  }

  // THE MASTER TRANSPORT (js/transport.js): the progression player, as the Play / Stop button
  // drives it (no pause). With no chords in the progression there is nothing to play here.
  var chTransport = {
    label: 'Chord progression',
    state: function () { return { playing: !!play.on, paused: false, recording: false }; },
    canPlay: function () { return play.on || st.track.length > 0; },
    play: function () { if (!play.on) startPlayback(); },
    stop: function () { if (play.on) stopPlayback(); }
  };

  App.register('chords', { init: init, onShow: onShow, onHide: onHide, onKey: onKey, onRemote: onRemote, transport: chTransport });
})();
