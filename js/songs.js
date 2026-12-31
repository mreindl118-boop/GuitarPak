/* GuitarLab songs module — bring your own tabs, practice them here.
 *
 * Import path 1: paste ASCII guitar tab (six tab lines, the format every tab
 * site lets you copy). Import path 2: load a standard MIDI file. Both are
 * parsed ENTIRELY in the browser into a shared step sequence
 * [{ notes:[{s,f,midi}], bar }] — no server, no scraping, user-supplied
 * content only.
 *
 * The player is the app's practice engine pointed at a song: lookahead
 * scheduler, tempo shared with the metronome (met.bpm + tempo event), notes
 * per beat, optional click, bar-range looping (A/B), and a normalized tab
 * view with a moving highlight. Detected key can be applied to the whole app
 * (fb:set), so the fretboard / piano / chords pages light up in the song's
 * key. Songs save to a local library (guitarlab.sg.lib).
 * DOM ids / CSS classes are prefixed sg-.
 */
(function () {
  'use strict';

  var els = {};
  var cur = null;      // { name, steps, bars, srcType }
  var curKey = null;   // { root, scaleId, score }

  var STD = Theory.TUNINGS.standard.midi; // [40,45,50,55,59,64] low E .. high e
  var MAX_STEPS = 4000, MAX_NOTES = 8000;

  // ---------------- ASCII tab parsing ----------------
  // Accepts the common six-line format:  e|--5-7-8--|  (any label spelling,
  // labels optional). Multi-digit frets, bars counted from '|'. Stacked
  // systems play one after another. Standard tuning is assumed.

  function isTabLine(line) {
    var t = line.replace(/^\s*[eEbBgGdDaA][#b]?\s*/, '');
    if (!/[-—]/.test(t)) return false;
    var body = t.replace(/^[|:]+/, '');
    if (body.length < 4) return false;
    var okChars = body.replace(/[^-—0-9hpbrsx~.|()\/\\* ]/g, '');
    return okChars.length >= body.length * 0.9 && /[-—]{2}/.test(body);
  }

  function parseAsciiTab(text) {
    var lines = text.split(/\r?\n/);
    var systems = [];
    var run = [];
    for (var i = 0; i <= lines.length; i++) {
      var isTab = i < lines.length && isTabLine(lines[i]);
      if (isTab) run.push(lines[i]);
      else {
        if (run.length >= 6) systems.push(run.slice(0, 6)); // guitar = first 6
        run = [];
      }
    }
    if (!systems.length) return null;

    var steps = [];
    var bar = 0;
    var nNotes = 0;
    systems.forEach(function (sys) {
      // content starts after the label / first pipe on each line
      var bodies = sys.map(function (ln) {
        var m = /^[^|\-—]*[|]?/.exec(ln);
        return ln.slice(m ? m[0].length : 0);
      });
      var len = Math.min.apply(null, bodies.map(function (b) { return b.length; }));
      for (var c = 0; c < len; c++) {
        var notes = [];
        for (var li = 0; li < 6; li++) {
          var ch = bodies[li][c];
          if (ch >= '0' && ch <= '9') {
            // multi-digit guard: only start of a number counts
            if (c > 0 && bodies[li][c - 1] >= '0' && bodies[li][c - 1] <= '9') continue;
            var num = /^\d{1,2}/.exec(bodies[li].slice(c))[0];
            var f = parseInt(num, 10);
            if (f > 24) f = parseInt(num[0], 10); // "15" beyond neck? read "1"+"5" defensively
            var s = 5 - li; // line 0 = high e = string index 5
            notes.push({ s: s, f: f, midi: STD[s] + f });
          }
        }
        // a barline advances the count only when the current bar has content —
        // otherwise trailing "|" plus the system break would mint empty bars
        if (bodies[0][c] === '|' && c > 0 && bodies[0][c - 1] !== '|' &&
            steps.length && steps[steps.length - 1].bar === bar) bar++;
        if (notes.length) {
          nNotes += notes.length;
          steps.push({ notes: notes, bar: bar });
          if (steps.length >= MAX_STEPS || nNotes >= MAX_NOTES) return;
        }
      }
      if (steps.length && steps[steps.length - 1].bar === bar) bar++; // system break
    });
    if (!steps.length) return null;
    // normalize bars to start at 0 contiguously
    var minBar = steps[0].bar;
    steps.forEach(function (st) { st.bar -= minBar; });
    return { steps: steps, bars: steps[steps.length - 1].bar + 1, srcType: 'tab' };
  }

  // ---------------- MIDI parsing ----------------
  // Minimal SMF reader: merges tracks, keeps note-ons (vel>0, not drums),
  // quantizes to a 16ths grid, maps pitches to playable fretboard positions.

  function parseMidiFile(bytes) {
    var d = new Uint8Array(bytes);
    var p = 0;
    function u32() { var v = (d[p] << 24) | (d[p + 1] << 16) | (d[p + 2] << 8) | d[p + 3]; p += 4; return v >>> 0; }
    function u16() { var v = (d[p] << 8) | d[p + 1]; p += 2; return v; }
    function varlen() {
      var v = 0, b;
      do { b = d[p++]; v = (v << 7) | (b & 0x7f); } while (b & 0x80);
      return v;
    }
    if (String.fromCharCode(d[0], d[1], d[2], d[3]) !== 'MThd') return null;
    p = 4; u32(); u16(); var ntrk = u16(); var division = u16();
    if (division & 0x8000) return null; // SMPTE time — not supported
    var events = [];
    for (var t = 0; t < ntrk; t++) {
      if (String.fromCharCode(d[p], d[p + 1], d[p + 2], d[p + 3]) !== 'MTrk') break;
      p += 4;
      var len = u32();
      var end = p + len;
      var tick = 0, status = 0;
      while (p < end) {
        tick += varlen();
        var b = d[p];
        if (b & 0x80) { status = b; p++; }
        if (status === 0xff) {
          var type = d[p++]; var l = varlen(); p += l;
          if (type === 0x2f) break;
        } else if (status === 0xf0 || status === 0xf7) {
          p += varlen();
        } else {
          var hi = status & 0xf0, ch = status & 0x0f;
          if (hi === 0x90 || hi === 0x80 || hi === 0xa0 || hi === 0xb0 || hi === 0xe0) {
            var d1 = d[p++], d2 = d[p++];
            if (hi === 0x90 && d2 > 0 && ch !== 9) events.push({ tick: tick, midi: d1 });
          } else if (hi === 0xc0 || hi === 0xd0) {
            p++;
          } else { p++; } // resync on junk
        }
      }
      p = end;
    }
    if (!events.length) return null;
    events.sort(function (a, b2) { return a.tick - b2.tick; });

    // quantize to 16ths; group simultaneous notes into steps
    var grid = {};
    events.slice(0, MAX_NOTES).forEach(function (ev) {
      var g = Math.round((ev.tick / division) * 4);
      (grid[g] = grid[g] || []).push(ev.midi);
    });
    var keys = Object.keys(grid).map(Number).sort(function (a, b2) { return a - b2; });
    var steps = [];
    var prevFret = 5;
    keys.slice(0, MAX_STEPS).forEach(function (g) {
      var used = {};
      var notes = [];
      grid[g].sort(function (a, b2) { return a - b2; }).slice(0, 6).forEach(function (midi) {
        // fold into the guitar's range, then pick the playable position
        // closest to where the hand already is
        while (midi < STD[0]) midi += 12;
        while (midi > STD[5] + 22) midi -= 12;
        var best = null;
        for (var s = 0; s < 6; s++) {
          if (used[s]) continue;
          var f = midi - STD[s];
          if (f < 0 || f > 22) continue;
          if (!best || Math.abs(f - prevFret) < Math.abs(best.f - prevFret)) best = { s: s, f: f, midi: midi };
        }
        if (best) { used[best.s] = true; notes.push(best); }
      });
      if (notes.length) {
        prevFret = notes[0].f || prevFret;
        steps.push({ notes: notes, bar: Math.floor(g / 16) }); // 16 sixteenths = a 4/4 bar
      }
    });
    if (!steps.length) return null;
    var minBar = steps[0].bar;
    steps.forEach(function (st) { st.bar -= minBar; });
    return { steps: steps, bars: steps[steps.length - 1].bar + 1, srcType: 'midi' };
  }

  // ---------------- key detection ----------------

  function detectKey(steps) {
    var counts = new Array(12).fill(0);
    var total = 0, lastPc = null;
    steps.forEach(function (st) {
      st.notes.forEach(function (n) {
        var pc = Theory.mod12(n.midi);
        counts[pc]++; total++; lastPc = pc;
      });
    });
    if (!total) return null;
    var best = null;
    Theory.SCALE_ORDER.forEach(function (scaleId) {
      var sc = Theory.SCALES[scaleId];
      if (sc.steps.length < 5) return;
      for (var root = 0; root < 12; root++) {
        var inScale = 0;
        for (var pc = 0; pc < 12; pc++) {
          if (sc.steps.indexOf(Theory.mod12(pc - root)) !== -1) inScale += counts[pc];
        }
        var unused = 0;
        sc.steps.forEach(function (st) { if (!counts[Theory.mod12(root + st)]) unused++; });
        var score = inScale / total +
          0.25 * (counts[root] / total) +           // tonic should be common
          (lastPc === root ? 0.08 : 0) +            // songs tend to land home
          (scaleId === 'major' || scaleId === 'aeolian' ? 0.03 : 0) - // prefer plain keys over exotic ties
          0.02 * unused;                            // exact fits beat supersets (pent lick ≠ full minor)
        if (!best || score > best.score) best = { root: root, scaleId: scaleId, score: score };
      }
    });
    return best;
  }

  // ---------------- library (localStorage) ----------------

  // Every entry has an id (Charts on GitHub, js/chartsync.js, syncs sg.lib by id). A tab entry is
  // {id, name, steps, bars, srcType}; a SCORE entry (a MIDI file, a MusicXML score as MIDI, or sheet
  // music read by js/sheetlab.js) is {id, name, kind: 'score', mid: base64 MIDI, from, bars?} and opens
  // in "Open a score" again with its three routes.
  function newId() { return 'sg-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7); }
  function libGet() {
    var l = App.store.get('sg.lib', []);
    if (!Array.isArray(l)) return [];
    var missing = false;
    l.forEach(function (it, i) {
      if (it && typeof it.id !== 'string') {   // saved before ids: one from its content, the same on every device
        var t = JSON.stringify([it.name, it.bars, (it.steps || []).length]), h = 0x811c9dc5;
        for (var k = 0; k < t.length; k++) { h ^= t.charCodeAt(k); h = Math.imul(h, 16777619) >>> 0; }
        it.id = 'sg-old-' + h.toString(36) + '-' + i; missing = true;
      }
    });
    if (missing) { try { App.store.set('sg.lib', l); } catch (e) { /* full: ids again next time */ } }
    return l.filter(function (it) { return it && typeof it.name === 'string'; });
  }

  function libSave(list) { App.store.set('sg.lib', list); }
  function b64(u8) { var out = ''; for (var i = 0; i < u8.length; i += 0x8000) out += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(out); }
  function unb64(s) { var bin = atob(String(s || '')), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }

  function renderLib() {
    var list = libGet();
    if (!list.length) {
      els.lib.innerHTML = '<span class="muted small">Nothing saved yet. Parse a song and hit Save, or open a score above and tap Keep in my library.</span>';
      return;
    }
    var h = '';
    list.forEach(function (it, i) {
      var what = it.kind === 'score' ? (it.from === 'sheet' ? 'sheet music' : 'score') : it.bars + ' bars';
      h += '<span class="chip sg-libchip" data-sgload="' + i + '" title="Open">' + escapeHtml(it.name) +
        ' <span class="muted">&middot; ' + what + '</span></span>' +
        '<button type="button" class="btn sm danger" data-sgdel="' + i + '" title="Delete" aria-label="Delete ' +
        escapeHtml(it.name) + '">' + App.icon('close', 12) + '</button>';
    });
    els.lib.innerHTML = h;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // ---------------- player ----------------

  var pl = {
    running: false, idx: 0, seq: [], bpm: 120, rate: 2, click: false,
    loopA: 0, loopB: 0, timer: null, raf: 0, nextT: 0, vis: [], ctx: null,
    guided: false, lit: [],   // the key-light guide is showing; the notes it lights (now + next)
    held: false               // paused in the middle: Play goes on from here (the master transport reads it)
  };

  function plSeq() {
    if (!cur) return [];
    var a = Math.min(pl.loopA, pl.loopB), b = Math.max(pl.loopA, pl.loopB);
    var seq = [];
    for (var i = 0; i < cur.steps.length; i++) {
      if (cur.steps[i].bar >= a && cur.steps[i].bar <= b) seq.push(i);
    }
    return seq;
  }

  function plBtn(running) {
    els.play.innerHTML = running ? App.icon('pause', 14) + ' Pause' : App.icon('play', 14) + ' Play';
  }

  function plStatus(msg) { els.status.textContent = msg || ''; }

  function plTick() {
    if (pl.nextT < pl.ctx.currentTime + 0.01) pl.nextT = pl.ctx.currentTime + 0.05;
    var horizon = pl.ctx.currentTime + 0.25;
    while (pl.nextT < horizon) {
      var stepIdx = pl.seq[pl.idx % pl.seq.length];
      var st = cur.steps[stepIdx];
      var when = pl.nextT - pl.ctx.currentTime;
      var spn = 60 / pl.bpm / pl.rate;
      var dur = Math.max(0.5, Math.min(1.7, spn * 1.6));
      for (var i = 0; i < st.notes.length; i++) {
        App.pluck(st.notes[i].midi, when + i * 0.008, dur, st.notes.length > 1 ? 0.3 : 0.38);
      }
      if (pl.click && pl.idx % pl.rate === 0) {
        var o = pl.ctx.createOscillator(), gn = pl.ctx.createGain();
        o.type = 'sine';
        o.frequency.value = 1150;
        gn.gain.setValueAtTime(0.13, pl.nextT);
        gn.gain.exponentialRampToValueAtTime(0.0001, pl.nextT + 0.03);
        o.connect(gn); gn.connect(pl.ctx.destination);
        o.start(pl.nextT); o.stop(pl.nextT + 0.05);
      }
      pl.vis.push({ t: pl.nextT, step: stepIdx });
      if (pl.vis.length > 64) pl.vis.shift();
      pl.idx++;
      pl.nextT += spn;
    }
  }

  function plDraw() {
    if (!pl.running) return;
    var now = pl.ctx.currentTime;
    var hit = null;
    while (pl.vis.length && pl.vis[0].t <= now) hit = pl.vis.shift();
    if (hit) {
      var prev = els.tabout.querySelector('.now');
      if (prev) prev.classList.remove('now');
      var el = els.tabout.querySelector('[data-sgstep="' + hit.step + '"]');
      if (el) {
        el.classList.add('now');
        if (el.scrollIntoView) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
      plStatus('bar ' + (cur.steps[hit.step].bar + 1) + ' / ' + cur.bars);
      plGuide(hit.step);
    }
    pl.raf = requestAnimationFrame(plDraw);
  }

  // KEY LIGHTS (v0.80.0): the notes sounding now + the next step's, through
  // the keybed engine (App.midi.guide) - LUMI Display colors them, folded
  // into the keyboard's window, so a song plays along on the keys too
  function stepMidis(i) { var st = cur && cur.steps[i]; return st ? st.notes.map(function (n) { return n.midi; }) : null; }
  function plGuide(step) {
    if (!App.midi || !App.midi.guide) return;
    var pos = pl.seq.indexOf(step), nx = pos === -1 ? null : pl.seq[(pos + 1) % pl.seq.length];
    var now = stepMidis(step), next = nx == null ? null : stepMidis(nx);
    App.midi.guide(now, next);
    pl.guided = true;
    pl.lit = (now || []).concat(next || []);
  }
  function plGuideOff() { if (pl.guided && App.midi && App.midi.guide) App.midi.guide(null, null); pl.guided = false; pl.lit = []; }

  function plStart() {
    if (!cur) { plGuideOff(); plStatus('load a song first'); return; }
    pl.seq = plSeq();
    if (!pl.seq.length) { plGuideOff(); plStatus('loop range is empty'); return; }
    try { pl.ctx = App.getAudio(); } catch (e) { plStatus('audio unavailable'); return; }
    if (pl.idx >= pl.seq.length) pl.idx = 0;
    pl.vis.length = 0;
    pl.nextT = pl.ctx.currentTime + 0.15;
    pl.running = true;
    pl.held = false;
    plGuide(pl.seq[pl.idx]); // show the target before the first sounding step
    App.wake.acquire('sg-run');
    pl.timer = setInterval(plTick, 25);
    plTick();
    pl.raf = requestAnimationFrame(plDraw);
    plBtn(true);
    tpNote();
  }

  function plPause(quiet) {
    plGuideOff();
    if (!pl.running) return;
    if (pl.timer) { clearInterval(pl.timer); pl.timer = null; }
    if (pl.raf) { cancelAnimationFrame(pl.raf); pl.raf = 0; }
    pl.running = false;
    pl.held = true;
    pl.vis.length = 0;
    App.wake.release('sg-run');
    plBtn(false);
    if (quiet !== true) tpNote();
  }

  function plStop() {
    plPause(true);
    pl.idx = 0;
    pl.held = false;
    var prev = els.tabout.querySelector('.now');
    if (prev) prev.classList.remove('now');
    plStatus('');
    tpNote();
  }

  // THE MASTER TRANSPORT (the one Play / Stop control in the top bar reads
  // App.moduleOf('songs').transport): the bar-loop player, or the song tutorial's
  // "Loop this part" while that is what plays. With no song loaded Play loops the
  // tutorial's part that is playing in the song now (its first part otherwise).
  // The same functions as the page's own buttons; nothing here asks for a device.
  function tutorLoop() { var T = App.songTutor; return T && T.loopTarget ? T.loopTarget() : null; }
  function tpState() {
    var t = tutorLoop(), loop = !!(t && t.on);
    return { playing: pl.running || loop, paused: !pl.running && !loop && !!cur && pl.held, recording: false };
  }
  function tpCanPlay() { return !!cur || !!tutorLoop(); }   // nothing loaded: the top bar's Play is the click's
  function tpLabel() {
    var t = tutorLoop();
    if (t && (t.on || !cur)) return t.name ? t.name + ' loop' : 'Part loop';   // the top bar says "Play: Verse loop"
    return cur ? String(cur.name || 'Song') : 'Song';
  }
  var tpSig = '';
  function tpNote() {
    var s = tpState(), k = (s.playing ? 'p' : '') + (s.paused ? 'h' : '') + (tpCanPlay() ? 'r' : '') + '|' + tpLabel();
    if (k === tpSig) return;
    tpSig = k;
    App.emit('transport:changed', { page: 'songs' });
  }
  function tpPlay() {
    if (App.active !== 'songs') return;             // both players stop when the page is left: neither starts away from it
    var t = tutorLoop();
    if (t && t.on) return;                          // the part loop is what plays
    if (cur) {
      if (pl.running) return;
      plStart();
      if (!pl.running && App.toast) {               // the loop range is empty: the status line says so, far from the top bar
        var why = els.status ? els.status.textContent : '';
        App.toast(why ? why.charAt(0).toUpperCase() + why.slice(1) : 'The song can’t start here');
      }
      return;
    }
    if (t) { App.songTutor.loop(t.part); return; }
    if (App.toast) App.toast('Load a song first');
  }
  function tpPause() {
    var t = tutorLoop();
    if (t && t.on) { App.songTutor.stop(); return; }   // a part loop has no pause: it stops
    plPause();
  }
  function tpStop() {
    var t = tutorLoop();
    if (t && t.on) App.songTutor.stop();
    if (els.tabout) plStop();
  }
  var transport = {
    label: tpLabel, state: tpState, play: tpPlay, pause: tpPause, stop: tpStop,
    canPlay: tpCanPlay,
    canPause: function () { var t = tutorLoop(); return !(t && t.on); }   // a part loop has no pause, the bar-loop player has
  };
  // the song tutorial's part loop started or stopped, or the part Play would loop is another one
  App.on('sgt:target', tpNote);

  // the CONTROLLER REMOTE (js/remote.js): NEXT = the Play / Pause button,
  // BACK = from loop A again, STOP = the reset button (pause + rewind). Where
  // nothing happens the page's toast says why (it stands for the remote's own
  // 'nothing to do' note) and the answer is false.
  function plRemote(action) {
    var was = pl.running;
    if (!cur) {
      if (action === 'stop') return false;
      if (App.toast) App.toast('Load a song first'); // the player is at the keys, not reading the status line
      return false;
    }
    if (action === 'stop') {
      // already reset: no step marked, nothing lit (a tapped step lights both)
      if (!was && !pl.idx && !pl.guided && !els.tabout.querySelector('.now')) return false;
      plStop();
      return 'Stopped';
    }
    if (action === 'back') { plStop(); plStart(); } else if (was) plPause(); else plStart();
    if (pl.running) return action === 'back' ? 'Restart' : 'Play';
    if (was && action === 'next') return 'Pause';
    var why = els.status.textContent; // the loop range is empty
    if (App.toast) App.toast(why ? why.charAt(0).toUpperCase() + why.slice(1) : 'The song can’t start here');
    return false;
  }
  // the reserved double-tap key (js/remote.js, remoteKey): free unless the song
  // lights it — while playing, any note of the loop folded onto the lowest
  // key; stopped, the step a tap lit. A lit target must sound and must never
  // pause the player.
  function plRemoteKey() {
    var mi = App.midi, lo = mi && mi.range ? mi.range().lo : 48;
    function onLo(m) { return (mi && mi.fold ? mi.fold(m) : m) === lo; }
    if (pl.running) {
      return !cur || !pl.seq.some(function (i) { var st = cur.steps[i]; return !!st && st.notes.some(function (n) { return onLo(n.midi); }); });
    }
    return !(pl.guided && pl.lit.some(onLo));
  }

  // ---------------- song display (normalized tab, spans per step) ----------------

  var LINE_LABELS = ['e', 'B', 'G', 'D', 'A', 'E']; // top row = high e (string 5)

  function renderSong() {
    if (!cur) {
      els.tabout.innerHTML = '<span class="muted">Paste a tab or import a MIDI file to get started.</span>';
      els.songTitle.textContent = 'No song loaded';
      els.keyline.style.display = 'none';
      // nothing to play or loop yet (style.display: the label's .row flex beats [hidden])
      els.play.disabled = true;
      els.loopA.parentNode.style.display = 'none';
      var ex0 = document.getElementById('sg-exporttab'); if (ex0) ex0.disabled = true;
      return;
    }
    els.songTitle.innerHTML = escapeHtml(cur.name) + '<span class="sg-meta">' + cur.bars + ' bar' + (cur.bars === 1 ? '' : 's') +
      (cur.srcType === 'midi' ? ' · from MIDI' : ' · from tab') + '</span>';
    els.play.disabled = false;
    els.loopA.parentNode.style.display = '';
    var ex = document.getElementById('sg-exporttab'); if (ex) ex.disabled = false;

    // chunk into systems of ~24 steps, bar-aligned where possible
    var PER = 24;
    var html = '';
    for (var start = 0; start < cur.steps.length; start += PER) {
      var chunk = cur.steps.slice(start, start + PER);
      var rows = LINE_LABELS.map(function (l) { return l + '|'; });
      chunk.forEach(function (st, k) {
        var idx = start + k;
        var width = 1;
        st.notes.forEach(function (n) { width = Math.max(width, String(n.f).length); });
        var byString = {};
        st.notes.forEach(function (n) { byString[n.s] = n.f; });
        var prevBar = idx > 0 ? cur.steps[idx - 1].bar : st.bar;
        var barMark = st.bar !== prevBar;
        for (var li = 0; li < 6; li++) {
          var s = 5 - li;
          var cell = byString[s] === undefined ? '' : String(byString[s]);
          while (cell.length < width) cell += '-';
          rows[li] += (barMark ? '|' : '') +
            '<span data-sgstep="' + idx + '">' + cell + '</span>-';
        }
      });
      html += rows.map(function (r) { return r + '|'; }).join('\n') + '\n\n';
    }
    els.tabout.innerHTML = html;

    // key detection line
    curKey = detectKey(cur.steps);
    if (curKey) {
      var pf = Theory.keyNames(curKey.root, curKey.scaleId);
      els.keyname.textContent = Theory.pcName(curKey.root, pf) + ' ' + Theory.SCALES[curKey.scaleId].name;
      els.keyline.style.display = '';
    } else {
      els.keyline.style.display = 'none';
    }

    // loop selectors follow the song length
    var opts = '';
    for (var b = 1; b <= cur.bars; b++) opts += '<option value="' + (b - 1) + '">' + b + '</option>';
    els.loopA.innerHTML = opts;
    els.loopB.innerHTML = opts;
    pl.loopA = 0;
    pl.loopB = cur.bars - 1;
    els.loopA.value = '0';
    els.loopB.value = String(cur.bars - 1);
  }

  // the song as six-line ASCII tab: exactly what the page shows, as text
  function toAscii(song) {
    var PER = 24, out = '';
    for (var start = 0; start < song.steps.length; start += PER) {
      var chunk = song.steps.slice(start, start + PER), rows = LINE_LABELS.map(function (l) { return l + '|'; });
      chunk.forEach(function (st, k) {
        var idx = start + k, width = 1, byString = {};
        st.notes.forEach(function (n) { width = Math.max(width, String(n.f).length); byString[n.s] = n.f; });
        var barMark = idx > 0 && song.steps[idx - 1].bar !== st.bar;
        for (var li = 0; li < 6; li++) {
          var cell = byString[5 - li] === undefined ? '' : String(byString[5 - li]);
          while (cell.length < width) cell += '-';
          rows[li] += (barMark ? '|' : '') + cell + '-';
        }
      });
      out += rows.map(function (r) { return r + '|'; }).join('\n') + '\n\n';
    }
    return out.trim() + '\n';
  }

  function loadSong(song) {
    plStop();
    cur = song;
    renderSong();
    tpNote();
  }

  // ---------------- init ----------------

  function init(rootEl) {
    App.injectCSS('songs',
      '.sg-tabout{font-family:ui-monospace,Consolas,Menlo,monospace;line-height:1.55;overflow-x:auto;' +
        'background:var(--card2);border:1px solid var(--line);border-radius:10px;' +
        'padding:14px 16px;color:var(--text);white-space:pre;min-height:110px;font-size:13px}' +
      '.sg-tabout span[data-sgstep]{font-weight:700;border-radius:3px}' +
      '.sg-tabout span.now{background:var(--accent);color:#1c1206;box-shadow:0 0 10px var(--accent-glow)}' +
      '.sg-paste{width:100%;min-height:130px;font-family:ui-monospace,Consolas,Menlo,monospace;font-size:12.5px;' +
        'background-color:var(--card2);color:var(--text);border:1px solid var(--ctl-border);border-radius:10px;padding:10px 12px}' +
      // tab lines scroll sideways instead of wrapping, so the six strings stay lined up
      '.sg-paste{white-space:pre;overflow-x:auto;overflow-wrap:normal}' +
      '.sg-paste:focus{outline:none;border-color:var(--accent-line)}' +
      '.card h2.sg-title{margin:0}' +
      '.sg-meta{font-family:var(--font-body);font-size:13px;font-weight:500;letter-spacing:0;text-transform:none;' +
        'color:var(--muted);margin-left:10px}' +
      '.sg-libchip{cursor:pointer}' +
      '@media (hover:hover){.sg-libchip:hover{border-color:var(--accent-line)}}' +
      '.sg-strip{margin-top:12px}' +
      // one height for both toolbars (--h-ctl, set globally on .btn.sm / select / input)
      '.sg-strip select{padding-top:0;padding-bottom:0;padding-right:28px;padding-left:10px;font-size:14px;background-position:right 9px center}' +
      '.sg-strip input[type=number]{padding:0 9px;font-size:14px}' +
      '.sg-strip .btn,.sg-add .btn{display:inline-flex;align-items:center;gap:6px}' +
      '.sg-strip label{color:var(--label)}' +
      '.sg-tabout > .muted:only-child{white-space:normal;font-family:var(--font-body);font-size:14px}' +
      '#sg-file{display:none}' +
      '.sg-open .sg-openbtn{min-height:40px}.sg-opendest .btn{min-height:40px}' +
      '.sg-open [hidden]{display:none!important}#sg-scanrow{margin-top:8px}#sg-scanrow .btn{min-height:40px}' +
      '.sg-scanbar{flex:1 1 160px;height:8px;border-radius:4px;background:var(--accent-soft);overflow:hidden}' +
      '.sg-scanbar i{display:block;height:100%;width:0;background:var(--accent);transition:width .3s}'
    );

    rootEl.innerHTML =
      '<div class="card sg-open" id="sg-open">' +
        '<h2>Open a score</h2>' +
        '<div class="muted small" style="margin-bottom:8px">A MIDI file, a MusicXML score (.musicxml, .xml or .mxl from MuseScore, Sibelius, Dorico, Finale), a text tab, or sheet music: a PDF or a photo of printed music, turned into notes &mdash; then choose where it goes. Everything is read on your device.</div>' +
        '<div class="row tight"><label class="btn sm primary sg-openbtn">Choose a file<input type="file" id="sg-openfile" accept=".mid,.midi,.musicxml,.xml,.mxl,.txt,audio/midi,.pdf,application/pdf,image/*" multiple hidden></label>' +
          '<span class="muted small" id="sg-openmsg" role="status">Nothing open yet.</span></div>' +
        '<div class="row tight" id="sg-scanrow" hidden>' +
          '<div class="sg-scanbar" id="sg-scanbar" hidden><i></i></div>' +
          '<button type="button" class="btn sm primary" id="sg-scanget" hidden>Download the reader</button>' +
          '<button type="button" class="btn sm" id="sg-scanstop" hidden>Stop</button>' +
        '</div>' +
        '<div class="row tight sg-opendest" id="sg-opendest" hidden>' +
          '<button type="button" class="btn sm primary" id="sg-opensynth" title="Play it on your synth with the MIDI player under Gear (tempo, key shifter, loop)">Play on synth</button>' +
          '<button type="button" class="btn sm" id="sg-openpractice" title="Practice it in the Woodshed (Wait for me / Play at tempo)">Practice</button>' +
          '<button type="button" class="btn sm" id="sg-opentab" title="Show it as guitar tab on this page">Open as tab</button>' +
          '<button type="button" class="btn sm" id="sg-openkeep" title="Keep it in My library (below), to open again any time">Keep in my library</button>' +
          '<button type="button" class="btn sm" id="sg-openmid" hidden title="Download the MIDI file">.mid</button>' +
          '<button type="button" class="btn sm" id="sg-openxml" hidden title="Download the MusicXML score (opens in MuseScore and other notation apps)">.musicxml</button>' +
        '</div>' +
      '</div>' +
      '<div class="card">' +
        '<h2>Add a song</h2>' +
        '<div class="muted small" style="margin-bottom:8px">Paste an ASCII guitar tab (the six-line kind you can copy from any tab site) ' +
          'or import a MIDI file. Everything is parsed on your device &mdash; nothing is uploaded, and only content you bring in is used. Standard tuning is assumed.</div>' +
        '<textarea class="sg-paste" id="sg-paste" wrap="off" spellcheck="false" placeholder="e|--0--1--3--1--0-------|&#10;B|-------------------3--|&#10;G|----------------------|&#10;D|----------------------|&#10;A|----------------------|&#10;E|----------------------|"></textarea>' +
        '<div class="row tight sg-add" style="margin-top:10px">' +
          '<button type="button" class="btn sm primary" id="sg-parse">Parse tab</button>' +
          '<button type="button" class="btn sm" id="sg-midibtn">Import MIDI&hellip;</button>' +
          '<input type="file" id="sg-file" accept=".mid,.midi,audio/midi">' +
          '<input type="text" id="sg-name" placeholder="Song name" style="width:180px">' +
          '<button type="button" class="btn sm" id="sg-save" disabled>Save to library</button>' +
          '<button type="button" class="btn sm" id="sg-exporttab" disabled title="Download this tab as a text file">Export tab</button>' +
          '<span class="muted small" id="sg-addmsg"></span>' +
        '</div>' +
        '<div class="ctl-label" style="margin-top:12px">My library</div>' +
        '<div class="row tight" id="sg-lib"></div>' +
      '</div>' +
      '<div class="card">' +
        '<div class="row tight spread">' +
          '<h2 class="sg-title" id="sg-songtitle">No song loaded</h2>' +
          '<span class="row tight" id="sg-keyline" style="display:none">' +
            '<span class="muted small">Detected key:</span>' +
            '<span class="chip" id="sg-keyname"></span>' +
            '<button type="button" class="btn sm" id="sg-applykey" title="Set the whole app to this key and scale — fretboard, piano and chords follow">Apply to app</button>' +
          '</span>' +
        '</div>' +
        '<div class="row tight sg-strip">' +
          '<button type="button" class="btn sm primary" id="sg-play">' + App.icon('play', 14) + ' Play</button>' +
          '<button type="button" class="btn sm" id="sg-reset" title="Back to the start">' + App.icon('restart', 14) + '</button>' +
          '<label class="row tight small muted" style="gap:5px">Loop bars <select id="sg-loopa"></select>' +
            App.icon('right', 12) + '<select id="sg-loopb"></select></label>' +
          '<label class="row tight small muted" style="gap:5px">BPM ' +
            '<input type="number" id="sg-bpm" min="30" max="280" step="1" title="Tempo (BPM) — linked to the metronome" style="width:66px"></label>' +
          '<label class="row tight small muted" style="gap:5px">Steps ' +
            '<select id="sg-rate" title="Steps per beat — slow a song down without changing the click">' +
            '<option value="1">1 / beat</option>' +
            '<option value="2">8ths</option>' +
            '<option value="3">Triplets</option>' +
            '<option value="4">16ths</option>' +
          '</select></label>' +
          '<label class="row tight small muted" style="gap:5px"><input type="checkbox" id="sg-click">Click</label>' +
          '<span class="muted small" id="sg-status"></span>' +
        '</div>' +
        '<div class="sg-tabout" id="sg-tabout" style="margin-top:12px"></div>' +
        '<div class="muted small" style="margin-top:10px">Notes play with your chosen guitar tone (Settings). ' +
          'Rhythm is even steps &mdash; use the tempo and steps-per-beat to slow a passage down, and the loop to drill a section.</div>' +
      '</div>';

    els.paste = document.getElementById('sg-paste');
    els.lib = document.getElementById('sg-lib');
    els.songTitle = document.getElementById('sg-songtitle');
    els.tabout = document.getElementById('sg-tabout');
    els.keyline = document.getElementById('sg-keyline');
    els.keyname = document.getElementById('sg-keyname');
    els.play = document.getElementById('sg-play');
    els.status = document.getElementById('sg-status');
    els.loopA = document.getElementById('sg-loopa');
    els.loopB = document.getElementById('sg-loopb');
    els.name = document.getElementById('sg-name');
    els.save = document.getElementById('sg-save');
    els.addmsg = document.getElementById('sg-addmsg');

    pl.bpm = Math.max(30, Math.min(280, parseInt(App.store.get('met.bpm', 120), 10) || 120));
    pl.rate = App.store.get('sg.rate', 2);
    if ([1, 2, 3, 4].indexOf(pl.rate) === -1) pl.rate = 2;
    pl.click = !!App.store.get('sg.click', false);

    var bpmInp = document.getElementById('sg-bpm');
    bpmInp.value = String(pl.bpm);
    bpmInp.addEventListener('change', function () {
      var v = parseInt(this.value, 10);
      if (isNaN(v)) v = 120;
      v = Math.max(30, Math.min(280, v));
      this.value = String(v);
      pl.bpm = v;
      App.store.set('met.bpm', v);
      App.emit('tempo', { bpm: v, source: 'sg' });
    });
    App.on('tempo', function (d) {
      if (!d || d.source === 'sg') return;
      pl.bpm = Math.max(30, Math.min(280, Math.round(d.bpm)));
      bpmInp.value = String(pl.bpm);
    });

    var rateSel = document.getElementById('sg-rate');
    rateSel.value = String(pl.rate);
    rateSel.addEventListener('change', function () {
      var v = parseInt(this.value, 10);
      pl.rate = (v >= 1 && v <= 4) ? v : 2;
      App.store.set('sg.rate', pl.rate);
    });

    var clickChk = document.getElementById('sg-click');
    clickChk.checked = pl.click;
    clickChk.addEventListener('change', function () {
      pl.click = !!this.checked;
      App.store.set('sg.click', pl.click);
    });

    els.loopA.addEventListener('change', function () {
      var running = pl.running;
      plPause();
      pl.loopA = parseInt(this.value, 10) || 0;
      pl.idx = 0;
      pl.held = false;
      if (running) plStart(); else tpNote();
    });
    els.loopB.addEventListener('change', function () {
      var running = pl.running;
      plPause();
      pl.loopB = parseInt(this.value, 10) || 0;
      pl.idx = 0;
      pl.held = false;
      if (running) plStart(); else tpNote();
    });

    els.play.addEventListener('click', function () { if (pl.running) plPause(); else plStart(); });
    document.getElementById('sg-reset').addEventListener('click', plStop);
    document.getElementById('sg-exporttab').addEventListener('click', function () {
      if (!cur) return;
      var name = String(cur.name || 'tab').replace(/[^\w\- ]+/g, '').trim().slice(0, 60) || 'tab';
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([toAscii(cur)], { type: 'text/plain' }));
      a.download = name + '.txt'; a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    });

    document.getElementById('sg-parse').addEventListener('click', function () {
      var parsed = parseAsciiTab(els.paste.value);
      if (!parsed) { els.addmsg.textContent = 'No six-line tab found — check the paste.'; return; }
      parsed.name = els.name.value.trim() || 'Pasted tab';
      els.name.value = ''; // consumed — the next import starts fresh
      els.addmsg.textContent = 'Parsed: ' + parsed.steps.length + ' steps, ' + parsed.bars + ' bars.';
      els.save.disabled = false;
      loadSong(parsed);
    });

    // ---- One Open ----
    var opened = null; // {name, kind: 'midi'|'xml'|'tab', buf, text}
    var openMsg = document.getElementById('sg-openmsg'), openDest = document.getElementById('sg-opendest');
    function openKind(name) { return /\.(mid|midi)$/i.test(name) ? 'midi' : /\.(musicxml|xml|mxl)$/i.test(name) ? 'xml' : 'tab'; }
    function openSay(m) { openMsg.textContent = m; }
    var scanRow = document.getElementById('sg-scanrow'), scanBar = document.getElementById('sg-scanbar'),
      scanGet = document.getElementById('sg-scanget'), scanStop = document.getElementById('sg-scanstop'),
      openMid = document.getElementById('sg-openmid'), openXml = document.getElementById('sg-openxml');
    var scanFiles = null;
    function stem(n) { return String(n || '').replace(/\.[a-z0-9]+$/i, '') || 'Score'; }
    function showOpened(o, msg) {
      opened = o; openSay(msg); openDest.hidden = false;
      openMid.hidden = openXml.hidden = !o.scan; if (o.scan) openXml.hidden = !o.xml;
    }
    function scanUi(bar, get, stop) {
      scanRow.hidden = !(bar || get || stop); scanBar.hidden = !bar; scanGet.hidden = !get; scanStop.hidden = !stop;
    }
    function scanProgress(t, f) { openSay(t); scanBar.firstChild.style.width = Math.round(Math.max(0, Math.min(1, f || 0)) * 100) + '%'; }
    // SHEET MUSIC: js/sheetlab.js reads it into MIDI; the first time it asks before the reader downloads
    function scan(files) {
      var SL = App.sheetLab; if (!SL) { openSay('The sheet music reader is not in this build.'); return; }
      opened = null; openDest.hidden = true; scanFiles = files;
      var b = SL.blocked(); if (b) { openSay(b); scanUi(false, false, false); return; }
      openSay('Checking the sheet music reader…'); scanUi(false, false, false);
      SL.check().then(function (st) {
        if (scanFiles !== files) return;
        if (st.state === 'ready') return scanRun(files);
        if (st.state === 'needed') {
          scanGet.textContent = 'Download the reader (' + Math.max(1, Math.round(st.bytes / 1e6)) + ' MB, once)';
          openSay('Reading sheet music needs a one-time download. After that it works offline, and your files never leave this device.');
          scanUi(false, true, false); return;
        }
        openSay(st.note || 'The sheet music reader cannot run here.');
      });
    }
    function scanRun(files) {
      scanUi(true, false, true); scanProgress('Starting…', 0);
      App.sheetLab.read(files, scanProgress).then(function (r) {
        scanUi(false, false, false);
        var title = (r.title || stem(r.source)).slice(0, 120);
        var sm = r.summary || {};
        showOpened({ name: title + '.mid', kind: 'midi', buf: r.midi.buffer.slice(r.midi.byteOffset, r.midi.byteOffset + r.midi.byteLength), xml: r.musicxml, scan: true, from: 'sheet' },
          title + ' · read from sheet music' + (sm.totalMeasures ? ' (' + sm.totalMeasures + ' bars, ' + sm.totalNotes + ' notes)' : '') + '. Check it by ear before you rely on it. Where to?');
      }, function (e) {
        scanUi(false, false, false);
        openSay(e && e.name === 'AbortError' ? 'Stopped. Nothing was kept.' : (e && e.message) || 'The score could not be read.');
      });
    }
    scanGet.addEventListener('click', function () {
      var files = scanFiles; if (!files) return;
      scanUi(true, false, true); scanProgress('Downloading the reader…', 0);
      App.sheetLab.download(scanProgress).then(function () { if (scanFiles === files) scanRun(files); }, function (e) {
        scanUi(false, true, false);
        openSay(e && e.name === 'AbortError' ? 'Download stopped. The parts that finished are kept.' : 'The download did not finish (' + ((e && e.message) || 'no connection?') + '). Tap Download to try again.');
      });
    });
    scanStop.addEventListener('click', function () { App.sheetLab && App.sheetLab.stop(); });
    document.getElementById('sg-openfile').addEventListener('change', function () {
      var list = Array.prototype.slice.call(this.files || []), self = this; if (!list.length) return;
      self.value = '';
      if (App.sheetLab && App.sheetLab.kindOf(list[0])) { scan(list); return; }
      var file = list[0];
      if (App.sheetLab && App.sheetLab.busy()) App.sheetLab.stop();
      scanFiles = null; scanUi(false, false, false);
      var kind = openKind(file.name), rd = new FileReader();
      rd.onload = function () {
        showOpened({ name: file.name, kind: kind, buf: kind === 'tab' ? null : rd.result, text: kind === 'tab' ? rd.result : null },
          file.name + ' · ' + (kind === 'midi' ? 'MIDI' : kind === 'xml' ? 'MusicXML' : 'text tab') + ' — where to?');
      };
      if (kind === 'tab') rd.readAsText(file); else rd.readAsArrayBuffer(file);
    });
    // a score kept in My library opens here again, with the same routes
    function openFromLib(it) {
      var u = unb64(it.mid);
      showOpened({ name: it.name + '.mid', kind: 'midi', buf: u.buffer, lib: it.id, from: it.from }, it.name + ' · from My library — where to?');
      try { document.getElementById('sg-open').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) { /* old browser */ }
    }
    function saveBlob(name, data, type) {
      var url = URL.createObjectURL(new Blob([data], { type: type })), a = document.createElement('a');
      a.href = url; a.download = name; a.click(); setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    }
    function safeName(n) { return String(n).replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'score'; }
    openMid.addEventListener('click', function () { if (opened && opened.scan) saveBlob(safeName(stem(opened.name)) + '.mid', opened.buf, 'audio/midi'); });
    openXml.addEventListener('click', function () { if (opened && opened.xml) saveBlob(safeName(stem(opened.name)) + '.musicxml', opened.xml, 'application/vnd.recordare.musicxml+xml'); });
    document.getElementById('sg-openkeep').addEventListener('click', function () {
      if (!opened) return;
      if (opened.lib) { openSay('Already in My library.'); return; }
      if (opened.kind === 'tab') { els.paste.value = opened.text; document.getElementById('sg-parse').click(); els.name.value = stem(opened.name); els.save.click(); return; }
      var o = opened;
      openedAsMidiBytes().then(function (bytes) {
        if (!bytes) { openSay('Could not read that file as notes.'); return; }
        var list = libGet(), it = { id: newId(), name: stem(o.name).slice(0, 120), kind: 'score', mid: b64(bytes), from: o.from || o.kind };
        list.push(it);
        try { libSave(list); o.lib = it.id; openSay('Kept in My library: ' + it.name + '.'); } catch (e) { openSay('Could not keep it (storage full?).'); }
        renderLib();
      }).catch(function (e) { openSay(e && e.message ? e.message : 'Could not keep that file.'); });
    });
    // a tab becomes a score at the shared tempo (for the MIDI player on Gear > MIDI)
    function tabScore() {
      var song = parseAsciiTab(opened.text); if (!song) throw new Error('No six-line tab found in that file');
      var bpm = parseInt(App.store.get('met.bpm', 100), 10) || 100, notes = [];
      song.steps.forEach(function (s, i) { (s.notes || []).forEach(function (n) { if (typeof n.midi === 'number') notes.push({ t: i / 4, d: 0.25, m: n.midi, partId: 'tab', v: 100 }); }); });
      return { title: opened.name.replace(/\.txt$/i, ''), bpm: bpm, len: song.steps.length / 4, rhythmKnown: true, notes: notes };
    }
    function openedAsMidiBytes() { // MIDI as is; MusicXML through the shared reader (js/score-files.js); a tab is parsed here
      if (opened.kind === 'midi') return Promise.resolve(new Uint8Array(opened.buf));
      if (opened.kind === 'xml') {
        var SF = window.SLScoreFiles; if (!SF) return Promise.reject(new Error('The score reader is not loaded'));
        return SF.load(opened.name, opened.buf).then(function (song) { return SF.songToMidi(song); });
      }
      return Promise.resolve(null);
    }
    // PLAY ON SYNTH: the file opens in the MIDI player on Gear > MIDI (js/midihub.js
    // SLMidiHub.player), in this same window (3.0: it was a message to another document)
    document.getElementById('sg-opensynth').addEventListener('click', function () {
      if (!opened) return;
      var pl = window.SLMidiHub && SLMidiHub.player;
      if (!pl) { openSay('The MIDI player is not available in this build.'); return; }
      var name = opened.name, p;
      try { p = opened.kind === 'tab' ? Promise.resolve(pl.loadScore(tabScore())) : pl.loadFile(name, opened.buf.slice(0)); } catch (e) { p = Promise.reject(e); }
      p.then(function (sum) {
        var title = (sum && sum.title) || name;
        openSay('Ready on the synth: ' + title);
        pl.show();
        App.toast('From Songs: ' + title + '. Press Play.', 6000);
      }).catch(function (e) { openSay((e && e.message) || 'Could not open that file.'); });
    });
    document.getElementById('sg-openpractice').addEventListener('click', function () {
      if (!opened) return;
      // the Woodshed's own handle (js/woodshed.js window.Woodshed): importMidi reads, addScore files + selects it
      var ws = window.Woodshed; if (!ws || typeof ws.importMidi !== 'function' || typeof ws.addScore !== 'function') { openSay('Woodshed import is not available in this build.'); return; }
      openedAsMidiBytes().then(function (bytes) {
        if (!bytes) { openSay('Practice takes MIDI or MusicXML; a text tab opens as tab.'); return; }
        var sc = ws.importMidi(bytes.buffer ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) : bytes, opened.name.replace(/\.(mid|midi|musicxml|xml|mxl)$/i, ''));
        if (!sc) { openSay('The Woodshed could not read that file.'); return; }
        ws.addScore(sc); App.switchTo('shed');
        openSay('In the Woodshed: ' + opened.name + ' — pitches, beat positions, durations and velocities kept; controllers, program changes, bend and lyrics are not targets.');
      }).catch(function (e) { openSay(e && e.message ? e.message : 'Could not open that file.'); });
    });
    document.getElementById('sg-opentab').addEventListener('click', function () {
      if (!opened) return;
      if (opened.kind === 'tab') { els.paste.value = opened.text; document.getElementById('sg-parse').click(); openSay('Opened as tab: ' + opened.name); return; }
      openedAsMidiBytes().then(function (bytes) {
        var song = App.songs.fromMidi(bytes.buffer ? bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) : bytes, opened.name.replace(/\.(mid|midi|musicxml|xml|mxl)$/i, ''));
        if (!song) { openSay('Could not read that file as notes.'); return; }
        song.from = 'One Open'; App.songs.load(song); openSay('Opened as tab: ' + opened.name);
      }).catch(function (e) { openSay(e && e.message ? e.message : 'Could not open that file.'); });
    });

    document.getElementById('sg-midibtn').addEventListener('click', function () {
      document.getElementById('sg-file').click();
    });
    document.getElementById('sg-file').addEventListener('change', function () {
      var file = this.files && this.files[0];
      if (!file) return;
      var self = this;
      var rd = new FileReader();
      rd.onload = function () {
        var parsed = null;
        try { parsed = parseMidiFile(rd.result); } catch (e) { /* malformed */ }
        if (!parsed) { els.addmsg.textContent = 'Could not read that MIDI file.'; return; }
        parsed.name = els.name.value.trim() || file.name.replace(/\.(mid|midi)$/i, '');
        els.name.value = ''; // consumed — the next import starts fresh
        els.addmsg.textContent = 'Imported: ' + parsed.steps.length + ' steps, ' + parsed.bars + ' bars.';
        els.save.disabled = false;
        loadSong(parsed);
        self.value = '';
      };
      rd.readAsArrayBuffer(file);
    });

    els.save.addEventListener('click', function () {
      if (!cur) return;
      var list = libGet();
      var name = els.name.value.trim() || cur.name || 'Song';
      cur.name = name;
      list.push({ id: newId(), name: name, steps: cur.steps, bars: cur.bars, srcType: cur.srcType });
      try {
        libSave(list);
        els.addmsg.textContent = 'Saved "' + name + '".';
      } catch (e) {
        els.addmsg.textContent = 'Could not save (storage full?).';
      }
      renderLib();
      renderSong();
    });

    els.lib.addEventListener('click', function (e) {
      var del = e.target.closest('[data-sgdel]');
      if (del) {
        var list = libGet();
        list.splice(parseInt(del.getAttribute('data-sgdel'), 10), 1);
        libSave(list);
        renderLib();
        return;
      }
      var chip = e.target.closest('[data-sgload]');
      if (chip) {
        var it = libGet()[parseInt(chip.getAttribute('data-sgload'), 10)];
        if (it && it.kind === 'score') { openFromLib(it); return; }
        if (it) {
          els.save.disabled = true;
          loadSong({ name: it.name, steps: it.steps, bars: it.bars, srcType: it.srcType });
        }
      }
    });

    document.getElementById('sg-applykey').addEventListener('click', function () {
      if (!curKey) return;
      App.store.set('fb.root', curKey.root);
      App.store.set('fb.scale', curKey.scaleId);
      App.store.set('fb.mode', 1);
      App.emit('fb:set', { source: 'sg', root: curKey.root, scale: curKey.scaleId, mode: 1 });
    });

    // tapping a step in the tab plays it and moves the playhead there
    els.tabout.addEventListener('click', function (e) {
      var sp = e.target.closest('[data-sgstep]');
      if (!sp || !cur) return;
      var idx = parseInt(sp.getAttribute('data-sgstep'), 10);
      var st = cur.steps[idx];
      if (!st) return;
      try {
        App.getAudio();
        st.notes.forEach(function (n, i) { App.pluck(n.midi, i * 0.008, 1.2, 0.35); });
      } catch (err) { /* audio unavailable */ }
      var seq = plSeq();
      var at = seq.indexOf(idx);
      pl.seq = seq;
      if (at !== -1) {
        pl.idx = at;
        pl.vis.length = 0;
        if (pl.running) pl.nextT = pl.ctx.currentTime + 0.15;
      }
      plGuide(idx);
      var prev = els.tabout.querySelector('.now');
      if (prev) prev.classList.remove('now');
      sp.classList.add('now');
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) plPause();
    });
    // the master Stop (js/transport.js) stops every transport: the player goes back to the start.
    // The click and Jam may run along with a song as before: only the master's claim stops it.
    App.on('transport:claim', function (d) { if (d && d.owner === 'master' && (pl.running || pl.held)) plStop(); });

    renderLib();
    renderSong();
    // the song tutorial (js/songtutor.js): the Spotify song as a chord chart, first on the page
    if (App.songTutor) App.songTutor.mount(rootEl);
  }

  function onHide() {
    plPause();
    if (App.songTutor) App.songTutor.hide();
  }

  // other pages (Score review, the MIDI Hub Player) hand music over as a
  // MIDI file: fromMidi -> a song {name, steps, bars} with playable guitar
  // positions (standard tuning), load() shows it here
  try { libGet(); } catch (e) { /* no storage */ }   // ids for older entries before Charts on GitHub syncs sg.lib

  App.songs = {
    fromMidi: function (bytes, name) { var s = parseMidiFile(bytes); if (!s) return null; s.name = String(name || 'From MIDI').slice(0, 120); return s; },
    load: function (song) {
      if (!song || !Array.isArray(song.steps) || !song.steps.length) return false;
      loadSong(song);
      if (els.save) els.save.disabled = false;
      if (els.addmsg) els.addmsg.textContent = song.steps.length + ' steps, ' + song.bars + ' bar' + (song.bars === 1 ? '' : 's') + (song.from ? ' \u00b7 ' + song.from : '');
      return true;
    },
    get current() { return cur; }
  };

  App.register('songs', {
    init: init,
    onShow: function () { if (App.songTutor) App.songTutor.paint(); },
    onHide: onHide,
    onRemote: plRemote,
    remoteKey: plRemoteKey,
    transport: transport
  });
})();
