/* soundLAB - SCORE FILES (2.7.0): the MIDI / MusicXML / .mxl readers and the
 * MIDI writers, shared by the MIDI Hub Player (soundLAB Gear, js/midihub.js) and
 * Songs' Open a score card (soundLAB, js/songs.js). They were the Hub's own until
 * Gear became its own app; the code is unchanged. Pure: no DOM but DOMParser,
 * no store but the shared tempo for a MusicXML file without one.
 *   SLScoreFiles.load(name, ArrayBuffer) -> Promise<song>   (by signature / name)
 *   readMidi(buf, name), readMusicXml(text, name), readMxl(buf, name)
 *   songToMidi(song, mapNote?) -> Uint8Array (format 0)
 *   checkScore(score), scoreToSong(score), scoreToMidi(score) -> Uint8Array (format 1)
 * song = {title, source, events [{t, k on|off|sus, ch, n, v}], peak, notes, duration,
 *   channels, warnings, bpm?} */
(function (root) {
  'use strict';
  // tidy raw note events: time order (offs before ons at the same moment),
  // a re-strike of a sounding note ends it first, strays dropped, nothing
  // left hanging at the end
  function finishSong(title, raw, warnings, source) {
    raw.sort(function (a, b) { return a.t - b.t || (a.k === 'off' ? 0 : a.k === 'sus' ? 1 : 2) - (b.k === 'off' ? 0 : b.k === 'sus' ? 1 : 2) || a.o - b.o; });
    var held = {}, out = [], peak = 1, chans = {}, notes = 0, end = 0;
    raw.forEach(function (e) {
      var key = e.ch + '/' + e.n;
      if (e.k === 'on') {
        if (held[key]) out.push({ t: e.t, k: 'off', ch: e.ch, n: e.n, v: 0 });
        held[key] = true; notes++; chans[e.ch + 1] = true; if (e.v > peak) peak = e.v;
        out.push(e);
      } else if (e.k === 'off') {
        if (!held[key]) return;
        held[key] = false; out.push(e);
      } else out.push(e);
      if (e.t > end) end = e.t;
    });
    Object.keys(held).forEach(function (key) { if (held[key]) { var p = key.split('/'); out.push({ t: end, k: 'off', ch: +p[0], n: +p[1], v: 0 }); } });
    if (!notes) throw new Error('No notes found in this file.');
    return { title: title, source: source, events: out, peak: peak, notes: notes, duration: end, channels: Object.keys(chans).map(Number).sort(function (a, b) { return a - b; }), warnings: warnings };
  }

  function readMidi(buf, fname) {
    var b = new Uint8Array(buf), warnings = [], raw = [], title = '', ord = 0;
    function str(at, n) { var s = ''; for (var q = at; q < at + n && q < b.length; q++) s += String.fromCharCode(b[q]); return s; }
    function u32(at) { return ((b[at] << 24) >>> 0) + (b[at + 1] << 16) + (b[at + 2] << 8) + b[at + 3]; }
    function u16(at) { return (b[at] << 8) | b[at + 1]; }
    if (b.length < 14 || str(0, 4) !== 'MThd') throw new Error('Not a MIDI file.');
    var hlen = u32(4), ntrk = u16(10), div = u16(12);
    if (div & 0x8000) throw new Error('SMPTE-timed MIDI files are not supported.');
    if (!div) throw new Error('Damaged MIDI file (no timing).');
    var i = 8 + hlen, dropped = 0;
    for (var t = 0; t < ntrk && i + 8 <= b.length; t++) {
      if (str(i, 4) !== 'MTrk') throw new Error('Damaged MIDI file (track ' + (t + 1) + ').');
      var j = i + 8, end = Math.min(b.length, j + u32(i + 4)), tick = 0, st = 0;
      while (j < end) {
        var v = 0, c;
        do { c = b[j++]; v = (v << 7) | (c & 0x7F); } while (c & 0x80 && j < end);
        tick += v;
        c = b[j];
        if (c === 0xFF) {
          var ty = b[j + 1], ln = 0; j += 2;
          do { c = b[j++]; ln = (ln << 7) | (c & 0x7F); } while (c & 0x80 && j < end);
          if (ty === 0x51 && ln === 3) raw.push({ tick: tick, o: ord++, k: 'tempo', us: (b[j] << 16) | (b[j + 1] << 8) | b[j + 2] });
          if (ty === 0x03 && !title && t <= 1 && ln < 120) title = str(j, ln).replace(/[^\x20-\x7e]/g, '').trim();
          j += ln; continue;
        }
        if (c === 0xF0 || c === 0xF7) { j++; var sl = 0; do { c = b[j++]; sl = (sl << 7) | (c & 0x7F); } while (c & 0x80 && j < end); j += sl; dropped++; continue; }
        if (c & 0x80) { st = c; j++; } else if (!st) throw new Error('Damaged MIDI file (running status).');
        var hi = st & 0xF0, ch = st & 15;
        if (hi === 0xC0 || hi === 0xD0) { j += 1; dropped++; continue; }
        if (hi < 0x80 || hi > 0xE0) throw new Error('Damaged MIDI file (unknown message).');
        var d1 = b[j], d2 = b[j + 1]; j += 2;
        if (hi === 0x90 && d2 > 0) raw.push({ tick: tick, o: ord++, k: 'on', ch: ch, n: d1, v: d2 });
        else if (hi === 0x80 || hi === 0x90) raw.push({ tick: tick, o: ord++, k: 'off', ch: ch, n: d1, v: 0 });
        else if (hi === 0xB0 && d1 === 64) raw.push({ tick: tick, o: ord++, k: 'sus', ch: ch, n: 64, v: d2 });
        else dropped++;
      }
      i = end;
    }
    raw.sort(function (a, x) { return a.tick - x.tick || (a.k === 'tempo' ? -1 : x.k === 'tempo' ? 1 : 0) || a.o - x.o; });
    var us = 500000, lastTick = 0, sec = 0, notes = [];
    raw.forEach(function (e) {
      sec += (e.tick - lastTick) * us / div / 1e6; lastTick = e.tick;
      if (e.k === 'tempo') { if (e.us > 0) us = e.us; return; }
      e.t = sec; notes.push(e);
    });
    var bpm0 = 120, firstT = raw.filter(function (e) { return e.k === 'tempo' && e.us > 0; })[0]; if (firstT) bpm0 = 60000000 / firstT.us;
    if (dropped) warnings.push(dropped + ' program, controller or SysEx message' + (dropped === 1 ? '' : 's') + ' left out (only notes and the sustain pedal are played).');
    if (notes.some(function (e) { return e.ch === 9; })) warnings.push('Channel 10 (drums in General MIDI) is included; on "All on one Part" those notes play pitched.');
    var songM = finishSong(title || fname.replace(/\.(mid|midi)$/i, ''), notes, warnings, 'MIDI');
    songM.bpm = bpm0;
    return songM;
  }

  function readMusicXml(text, fname) {
    var doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('This MusicXML could not be read.');
    var root = doc.documentElement, warnings = [];
    if (root.nodeName === 'score-timewise') throw new Error('Timewise MusicXML is not supported; export it as partwise (the usual kind).');
    if (root.nodeName !== 'score-partwise') throw new Error('Not a MusicXML score.');
    var kids = function (n, name) { return Array.prototype.filter.call(n.children, function (c) { return c.nodeName === name; }); };
    var first = function (n, name) { return n.getElementsByTagName(name)[0] || null; };
    var num = function (n, name, d) { var x = n && first(n, name); var v = x ? parseFloat(x.textContent) : NaN; return isFinite(v) ? v : d; };
    var tnode = first(root, 'work-title') || first(root, 'movement-title');
    var title = tnode ? tnode.textContent.trim() : fname.replace(/\.(musicxml|xml|mxl)$/i, '');
    var STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
    var tempos = [], notes = [], hasRepeat = false, graces = 0, unpitched = 0;
    kids(root, 'part').forEach(function (part, pi) {
      var ch = pi < 9 ? pi : Math.min(15, pi + 1); // skip channel 10 (GM drums)
      var divs = 1, pos = 0, lastStart = 0, tied = {};
      kids(part, 'measure').forEach(function (meas) {
        Array.prototype.forEach.call(meas.children, function (el) {
          var name = el.nodeName;
          if (name === 'attributes') { divs = num(el, 'divisions', divs) || divs; return; }
          if (name === 'backup') { pos -= num(el, 'duration', 0) / divs; return; }
          if (name === 'forward') { pos += num(el, 'duration', 0) / divs; return; }
          if (name === 'barline') { if (first(el, 'repeat')) hasRepeat = true; return; }
          if (name === 'sound' || name === 'direction') {
            var s = name === 'sound' ? el : first(el, 'sound');
            var bpm = s && parseFloat(s.getAttribute('tempo'));
            if (pi === 0 && bpm > 0) tempos.push({ beat: pos, bpm: bpm });
            return;
          }
          if (name !== 'note') return;
          if (first(el, 'grace')) { graces++; return; }
          var dur = num(el, 'duration', 0) / divs, chord = !!first(el, 'chord');
          var start = chord ? lastStart : pos;
          if (!chord) lastStart = pos;
          var pitch = first(el, 'pitch');
          if (pitch && !first(el, 'rest')) {
            var midiN = (num(pitch, 'octave', 4) + 1) * 12 + (STEP[(first(pitch, 'step') || {}).textContent] || 0) + Math.round(num(pitch, 'alter', 0));
            var ties = Array.prototype.map.call(el.getElementsByTagName('tie'), function (x) { return x.getAttribute('type'); });
            var key = ch + '/' + midiN, prev = tied[key];
            if (ties.indexOf('stop') !== -1 && prev && Math.abs(prev.end - start) < 0.02) {
              prev.end = start + dur;
              if (ties.indexOf('start') === -1) delete tied[key];
            } else if (midiN >= 0 && midiN <= 127 && dur > 0) {
              var note = { start: start, end: start + dur, n: midiN, ch: ch, o: notes.length };
              notes.push(note);
              if (ties.indexOf('start') !== -1) tied[key] = note; else delete tied[key];
            }
          } else if (first(el, 'unpitched')) unpitched++;
          if (!chord) pos += dur;
        });
      });
    });
    // beats -> seconds through the tempo marks (first part); none = the app's BPM
    var base = parseFloat(App.store.get('met.bpm', 100)) || 100;
    if (!tempos.length) { tempos.push({ beat: 0, bpm: base }); warnings.push('No tempo in the file: playing at the app tempo, ' + Math.round(base) + ' BPM.'); }
    tempos.sort(function (a, b) { return a.beat - b.beat; });
    if (tempos[0].beat > 0) tempos.unshift({ beat: 0, bpm: tempos[0].bpm });
    var secAt = function (beat) {
      var s = 0;
      for (var k = 0; k < tempos.length; k++) {
        var from = tempos[k].beat, to = k + 1 < tempos.length ? tempos[k + 1].beat : Infinity;
        if (beat <= from) break;
        s += (Math.min(beat, to) - from) * 60 / tempos[k].bpm;
      }
      return s;
    };
    if (hasRepeat) warnings.push('Repeats are played once (not expanded).');
    if (graces) warnings.push(graces + ' grace note' + (graces === 1 ? '' : 's') + ' left out.');
    if (unpitched) warnings.push(unpitched + ' unpitched (percussion) note' + (unpitched === 1 ? '' : 's') + ' left out.');
    var raw = [];
    notes.forEach(function (x) {
      var a = secAt(x.start), z = secAt(x.end);
      raw.push({ t: a, k: 'on', ch: x.ch, n: x.n, v: 80, o: x.o * 2 });
      raw.push({ t: Math.max(a + 0.02, z - 0.01), k: 'off', ch: x.ch, n: x.n, v: 0, o: x.o * 2 + 1 });
    });
    var songX = finishSong(title, raw, warnings, 'MusicXML');
    songX.bpm = tempos[0].bpm;
    return songX;
  }

  // .mxl = a zip: META-INF/container.xml names the score; stored or deflated
  async function readMxl(buf, fname) {
    var b = new Uint8Array(buf), dv = new DataView(buf);
    var eocd = -1;
    for (var i = b.length - 22; i >= Math.max(0, b.length - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('This .mxl is not a valid compressed MusicXML file.');
    var count = dv.getUint16(eocd + 10, true), p = dv.getUint32(eocd + 16, true), files = {};
    var dec = new TextDecoder('utf-8');
    for (var n = 0; n < count; n++) {
      if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('This .mxl is damaged.');
      var method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
      files[dec.decode(b.subarray(p + 46, p + 46 + nlen))] = { method: method, csize: csize, off: off };
      p += 46 + nlen + xlen + clen;
    }
    async function read(nm) {
      var f = files[nm]; if (!f) return null;
      var lh = f.off, start = lh + 30 + dv.getUint16(lh + 26, true) + dv.getUint16(lh + 28, true), data = b.subarray(start, start + f.csize);
      if (f.method === 0) return dec.decode(data);
      if (f.method !== 8 || typeof DecompressionStream === 'undefined') throw new Error('This .mxl uses compression this browser cannot open.');
      var stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return dec.decode(await new Response(stream).arrayBuffer());
    }
    var container = await read('META-INF/container.xml'), path = null;
    if (container) { var m = /full-path\s*=\s*"([^"]+)"/.exec(container); if (m) path = m[1]; }
    if (!path) path = Object.keys(files).filter(function (k) { return /\.(xml|musicxml)$/i.test(k) && !/^META-INF\//i.test(k); })[0];
    var xml = path && await read(path);
    if (!xml) throw new Error('No score found inside this .mxl.');
    var song = readMusicXml(xml, fname);
    song.source = 'MusicXML (.mxl)';
    return song;
  }

  async function load(name, buf) {
    var lower = String(name || '').toLowerCase();
    var head = new Uint8Array(buf.slice(0, 4)), sig = String.fromCharCode.apply(null, head);
    if (sig === 'MThd' || /\.(mid|midi)$/.test(lower)) return readMidi(buf, name);
    if (sig === 'PK\u0003\u0004' || /\.mxl$/.test(lower)) return readMxl(buf, name);
    return readMusicXml(new TextDecoder('utf-8').decode(buf), name);
  }
  // a song as a format-0 MIDI file at its own tempo; mapNote(n) moves each
  // note (the Hub's key shifter), none = as written
  function songToMidi(song, mapNote) {
    var shiftNote = typeof mapNote === 'function' ? mapNote : function (n) { return n; };
    var TPQ = 480, bpm = song.bpm > 0 ? song.bpm : 120, body = [], last = 0;
    var vlq = function (n) { var o = [n & 0x7f]; n >>= 7; while (n) { o.unshift((n & 0x7f) | 0x80); n >>= 7; } return o; };
    var title = Array.from(new TextEncoder().encode(String(song.title || 'Song').slice(0, 100))), us = Math.round(60000000 / bpm);
    body.push.apply(body, [0, 0xff, 0x03].concat(vlq(title.length), title, [0, 0xff, 0x51, 3, (us >> 16) & 255, (us >> 8) & 255, us & 255]));
    song.events.forEach(function (e) {
      var tick = Math.round(e.t * bpm / 60 * TPQ), st = e.k === 'on' ? 0x90 : e.k === 'off' ? 0x80 : 0xb0;
      body.push.apply(body, vlq(tick - last).concat([st | e.ch, e.k === 'sus' ? 64 : shiftNote(e.n), e.k === 'off' ? 0 : e.v]));
      last = tick;
    });
    body.push(0, 0xff, 0x2f, 0);
    var n = body.length, out = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, (TPQ >> 8) & 255, TPQ & 255, 0x4d, 0x54, 0x72, 0x6b, (n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255];
    return new Uint8Array(out.concat(body));
  }
  // REVIEWED SCORES (the 1.1 Score review / practice-material format):
  // {title?, bpm, len (beats), rhythmKnown?, notes: [{t, d (beats), m, rest?, partId?, v?}]}.
  // Each partId gets its own channel in order of first appearance (channel
  // 10 skipped), chords stay chords, rests are silent.
  function checkScore(score) {
    if (!score || !Array.isArray(score.notes) || !score.notes.length || score.notes.length > 50000) throw new Error('Choose a nonempty reviewed score (at most 50,000 notes).');
    if (!isFinite(score.bpm) || score.bpm <= 0 || score.bpm > 1000) throw new Error('The score needs a reviewed tempo.');
    if (score.notes.some(function (n) { return !n || !isFinite(n.t) || n.t < 0 || !isFinite(n.d) || n.d < 0 || (!n.rest && (!Number.isInteger(n.m) || n.m < 0 || n.m > 127)); })) throw new Error('This score has an invalid note.');
    if (!score.notes.some(function (n) { return !n.rest; })) throw new Error('This score contains no pitched notes.');
    var parts = [], chOf = {};
    score.notes.forEach(function (n) { var p = n.partId == null ? '' : String(n.partId); if (!(p in chOf)) { var i = parts.length; parts.push(p); chOf[p] = i < 9 ? i : Math.min(15, i + 1); } });
    return chOf;
  }
  function scoreToSong(score) {
    var chOf = checkScore(score), spb = 60 / score.bpm, raw = [], warnings = [];
    score.notes.forEach(function (n, i) {
      if (n.rest || n.d <= 0) return;
      var a = n.t * spb, z = (n.t + n.d) * spb, c = chOf[n.partId == null ? '' : String(n.partId)];
      var v = Number.isInteger(n.v) && n.v > 0 && n.v <= 127 ? n.v : 80;
      raw.push({ t: a, k: 'on', ch: c, n: n.m, v: v, o: i * 2 });
      raw.push({ t: Math.max(a + 0.02, z - 0.01), k: 'off', ch: c, n: n.m, v: 0, o: i * 2 + 1 });
    });
    if (score.rhythmKnown === false) warnings.push('Rhythm was not confirmed in review: timing follows the draft’s beat positions.');
    var songS = finishSong(score.title || 'Reviewed score', raw, warnings, 'Reviewed score');
    songS.bpm = score.bpm;
    return songS;
  }
  // the same score as a standard MIDI file: format 1, a tempo track, one
  // track per part on its own channel, 480 ticks per beat
  function scoreToMidi(score) {
    var chOf = checkScore(score), TPQ = 480, tracks = [];
    var vlq = function (n) { var o = [n & 0x7f]; n >>= 7; while (n) { o.unshift((n & 0x7f) | 0x80); n >>= 7; } return o; };
    var finish = function (evs) { var body = [], last = 0; evs.sort(function (a, b) { return a.tick - b.tick || a.ord - b.ord; }); evs.forEach(function (e) { body.push.apply(body, vlq(e.tick - last).concat(e.b)); last = e.tick; }); body.push(0, 0xff, 0x2f, 0); return body; };
    var title = Array.from(new TextEncoder().encode(String(score.title || 'Reviewed score').slice(0, 100)));
    var us = Math.round(60000000 / score.bpm);
    tracks.push(finish([{ tick: 0, ord: 0, b: [0xff, 0x03].concat(vlq(title.length), title) }, { tick: 0, ord: 1, b: [0xff, 0x51, 3, (us >> 16) & 255, (us >> 8) & 255, us & 255] }]));
    Object.keys(chOf).forEach(function (p) {
      var c = chOf[p], evs = [];
      score.notes.forEach(function (n, i) {
        if (n.rest || n.d <= 0 || (n.partId == null ? '' : String(n.partId)) !== p) return;
        var a = Math.round(n.t * TPQ), z = Math.max(a + 1, Math.round((n.t + n.d) * TPQ));
        var v = Number.isInteger(n.v) && n.v > 0 && n.v <= 127 ? n.v : 80;
        evs.push({ tick: a, ord: i * 2 + 1, b: [0x90 | c, n.m, v] }, { tick: z, ord: i * 2, b: [0x80 | c, n.m, 0] }); // offs first at equal ticks
      });
      tracks.push(finish(evs));
    });
    var out = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, (tracks.length >> 8) & 255, tracks.length & 255, (TPQ >> 8) & 255, TPQ & 255];
    tracks.forEach(function (body) { var n = body.length; out.push(0x4d, 0x54, 0x72, 0x6b, (n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255); for (var k = 0; k < n; k++) out.push(body[k]); });
    return new Uint8Array(out);
  }


  root.SLScoreFiles = { load: load, readMidi: readMidi, readMusicXml: readMusicXml, readMxl: readMxl, finishSong: finishSong,
    songToMidi: songToMidi, checkScore: checkScore, scoreToSong: scoreToSong, scoreToMidi: scoreToMidi };
})(typeof window !== 'undefined' ? window : globalThis);
