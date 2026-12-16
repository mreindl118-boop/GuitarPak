/* soundLAB - SONG TUTORIAL (2.5.6): the song playing on Spotify as a chord chart, at the top
 * of Play > Songs. Not a page and not a second listener: it reads the chords Follow Spotify
 * already hears and remembers for the song (App.nowPlaying.chordList(), the list Active chords
 * and the real-home-note finder fill, np.chordmap), so the chart fills in on the first play and
 * is whole from the second.
 *
 * What it shows, in plain steps:
 *   1. The chord changes become chords with a length; flickers under half a second go.
 *   2. Runs of chords that come back (a loop of 2 to 8 chords) are the song's PARTS: Part A,
 *      Part B ... (a part heard once at the very start is the Intro, at the very end the Ending).
 *      soundLAB cannot tell a verse from a chorus, so it only names them by letter.
 *   3. Each chord gets a picture for Keys (dots on a keyboard), Guitar (a chord box) or Bass
 *      (root and fifth), in the shared key colors, and its place in the key (I, IV, V, bVII...).
 *   4. With Active chords on, the chord playing now is the bright box and the next one is dashed.
 *   5. Loop this part plays the part's chords at the song's own timing (lit on the LUMI);
 *      Save as chart puts it in Keys > Charts.
 *
 * Pure part: SLSongTutor.analyze(list, {end, key}) (Node: module.exports). Hook window.SLSongTutor;
 * App.songTutor {mount, hide, state, loop, stop, save, setInst}. Store sgt.inst. Suite songtutor.
 */
(function () {
  'use strict';
  var QUAL = { maj: [0, 4, 7], min: [0, 3, 7], dim: [0, 3, 6] };
  var MIN_LEN = 0.5;        // s: a chord shorter than this is a flicker of the listener
  var MAX_PART = 8;         // most chords in one part
  var NUM = ['I', '♭II', 'II', '♭III', 'III', 'IV', '♯IV', 'V', '♭VI', 'VI', '♭VII', 'VII'];

  function mod12(n) { return ((n % 12) + 12) % 12; }
  function parse(c) { var m = /^(\d{1,2}):(maj|min|dim)$/.exec(String(c || '')); return m && +m[1] < 12 ? { root: +m[1], q: m[2] } : null; }

  // ---------------------------------------------------------------- the analysis (no DOM)
  // list [[t10, 'root:q']] -> chords with a start and a length (s)
  function events(list, end) {
    var ev = [], i;
    list = (Array.isArray(list) ? list : []).filter(function (p) { return Array.isArray(p) && p[0] >= 0 && parse(p[1]); })
      .slice().sort(function (a, b) { return a[0] - b[0]; });
    for (i = 0; i < list.length; i++) ev.push({ t: list[i][0] / 10, code: String(list[i][1]), d: 0 });
    for (i = 0; i + 1 < ev.length; i++) ev[i].d = ev[i + 1].t - ev[i].t;
    if (ev.length) {
      var lens = ev.slice(0, -1).map(function (e) { return e.d; }).sort(function (a, b) { return a - b; });
      var typical = lens.length ? lens[Math.floor(lens.length / 2)] : 2;
      var last = ev[ev.length - 1];
      last.d = end > last.t ? Math.min(end - last.t, typical) : typical;
    }
    // flickers go: their time joins the chord before
    var out = [];
    ev.forEach(function (e) {
      if (e.d < MIN_LEN && out.length) { out[out.length - 1].d += e.d; return; }
      if (out.length && out[out.length - 1].code === e.code) { out[out.length - 1].d += e.d; return; }
      out.push({ t: e.t, code: e.code, d: e.d });
    });
    if (out.length > 1 && out[0].d < MIN_LEN) { out[1].t = out[0].t; out[1].d += out[0].d; out.shift(); }
    return out;
  }
  // the chords no part has taken yet, as runs [from, to)
  function spans(taken) {
    var out = [], i = 0;
    while (i < taken.length) {
      if (taken[i] >= 0) { i++; continue; }
      var j = i; while (j < taken.length && taken[j] < 0) j++;
      out.push([i, j]); i = j;
    }
    return out;
  }
  // where a run of chords comes back (no overlaps, only in chords not taken yet)
  function hits(seq, sp, pat) {
    var at = [], L = pat.length;
    sp.forEach(function (r) {
      for (var j = r[0]; j + L <= r[1];) {
        var hit = true;
        for (var k = 0; k < L; k++) if (seq[j + k] !== pat[k]) { hit = false; break; }
        if (hit) { at.push(j); j += L; } else j++;
      }
    });
    return at;
  }
  // runs where the chords loop: the pattern two or more times back to back (starts of each copy)
  function loops(seq, sp, pat) {
    var at = [], L = pat.length;
    function is(j) { if (j + L > seq.length) return false; for (var k = 0; k < L; k++) if (seq[j + k] !== pat[k]) return false; return true; }
    sp.forEach(function (r) {
      for (var j = r[0]; j + L <= r[1];) {
        var n = 0; while (j + (n + 1) * L <= r[1] && is(j + n * L)) n++;
        if (n >= 2) { for (var k = 0; k < n; k++) at.push(j + k * L); j += n * L; } else j++;
      }
    });
    return at;
  }
  // events -> phrases (one pass of a part each) -> parts. First the LOOPS (2 to 8 chords played
  // back to back, the way a verse or chorus goes round), the one covering the most chords first
  // (on a tie the shorter); then runs that come back apart; what nothing repeats is left as
  // one-off phrases.
  function analyze(list, opts) {
    opts = opts || {};
    var ev = events(list, opts.end || 0), seq = ev.map(function (e) { return e.code; });
    var taken = seq.map(function () { return -1; }), occ = 0, i;
    var chosen = [];
    function take(at, L) { at.forEach(function (j) { for (var k = 0; k < L; k++) taken[j + k] = occ; occ++; }); }
    // a part already found, wherever it comes again (even once) in what is left
    function again() { chosen.forEach(function (pat) { take(hits(seq, spans(taken), pat), pat.length); }); }
    [loops, hits].forEach(function (find) {
      for (var guard = 0; guard < 40; guard++) {
        var sp = spans(taken), best = null, seen = {};
        sp.forEach(function (r) {
          for (var s0 = r[0]; s0 < r[1]; s0++) for (var L = 2; L <= MAX_PART && s0 + L <= r[1]; L++) {
            var pat = seq.slice(s0, s0 + L), key = pat.join(' ');
            if (seen[key]) continue; seen[key] = 1;
            var at = find(seq, sp, pat);
            if (at.length < 2) continue;
            var cov = at.length * L;
            if (!best || cov > best.cov || (cov === best.cov && L < best.L)) best = { cov: cov, L: L, at: at, pat: pat };
          }
        });
        if (!best) break;
        take(best.at, best.L); chosen.push(best.pat);
      }
      again();
    });
    var phrases = [];
    for (i = 0; i < seq.length;) {
      var j = i + 1;
      if (taken[i] >= 0) while (j < seq.length && taken[j] === taken[i]) j++;
      else while (j < seq.length && taken[j] < 0 && j - i < MAX_PART) j++;
      phrases.push({ from: i, to: j }); i = j;
    }
    var parts = [], byKey = {};
    phrases.forEach(function (ph, n) {
      var key = seq.slice(ph.from, ph.to).join(' ');
      var p = byKey[key];
      if (!p) { p = byKey[key] = { key: key, chords: ev.slice(ph.from, ph.to), times: 0, first: ev[ph.from].t, phrases: [] }; parts.push(p); }
      p.times++; p.phrases.push(n);
      ph.part = p;
    });
    // names: a part heard once as the very first phrase = Intro, once as the very last = Ending
    var letter = 0;
    parts.forEach(function (p) {
      if (p.times === 1 && p.phrases[0] === 0 && phrases.length > 2) p.name = 'Intro';
      else if (p.times === 1 && p.phrases[0] === phrases.length - 1 && phrases.length > 2) p.name = 'Ending';
      else if (p.times === 1 && p.chords.length <= 2 && phrases.length > 2) p.name = 'Short link';
      else p.name = String.fromCharCode(65 + Math.min(25, letter++));
    });
    // the song order, repeats folded: [{name, times}]
    var order = [];
    phrases.forEach(function (ph) {
      var o = order[order.length - 1];
      if (o && o.part === ph.part) o.times++; else order.push({ part: ph.part, name: ph.part.name, times: 1 });
    });
    var key = opts.key;
    parts.forEach(function (p) {
      p.chords = p.chords.map(function (e) {
        var c = parse(e.code);
        return { code: e.code, root: c.root, q: c.q, t: e.t, d: e.d, roman: key ? roman(c, key.pc) : '' };
      });
    });
    var lastEnd = ev.length ? ev[ev.length - 1].t + ev[ev.length - 1].d : 0;
    return {
      events: ev, phrases: phrases.map(function (ph) { return { from: ph.from, to: ph.to, name: ph.part.name, t: ev[ph.from].t }; }),
      parts: parts.map(function (p) { return { name: p.name, times: p.times, first: p.first, chords: p.chords }; }),
      order: order.map(function (o) { return { name: o.name, times: o.times }; }),
      heard: lastEnd, end: opts.end || 0
    };
  }
  // the chord's place in the key from the song's home note: I, ii, bVII, iv ...
  function roman(c, keyPc) {
    var n = NUM[mod12(c.root - keyPc)];
    if (c.q === 'min') n = n.replace(/[IV]+/, function (x) { return x.toLowerCase(); });
    if (c.q === 'dim') n = n.replace(/[IV]+/, function (x) { return x.toLowerCase(); }) + '°';
    return n;
  }

  var pure = { analyze: analyze, events: events, roman: roman };
  if (typeof module !== 'undefined' && module.exports) { module.exports = pure; return; }
  var App = window.App, Theory = window.Theory;
  if (!App || !Theory) { window.SLSongTutor = pure; return; }

  // ---------------------------------------------------------------- the card
  var CSS =
    '#sgt-card .sgt-top{display:flex;align-items:center;gap:14px;flex-wrap:wrap}' +
    '#sgt-card .sgt-lab{font-size:12px;letter-spacing:2px;text-transform:uppercase;color:var(--label);font-weight:600}' +
    '#sgt-card .sgt-song{font-size:19px;font-weight:600;line-height:1.2}' +
    '#sgt-card .sgt-sub{color:var(--muted);font-size:14px}' +
    '#sgt-card .sgt-key{margin-left:auto;text-align:right;background:none;border:0;color:inherit;cursor:pointer;padding:0}' +
    '#sgt-card .sgt-key b{display:block;font-family:var(--font-display);font-weight:400;font-size:30px;line-height:1;color:var(--accent-ink);letter-spacing:.5px}' +
    '#sgt-card .sgt-tools{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:14px 0 2px}' +
    '#sgt-card .sgt-part{border-top:1px solid var(--line);margin-top:14px;padding-top:12px}' +
    '#sgt-card .sgt-ph{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap;margin-bottom:10px}' +
    '#sgt-card .sgt-pn{font-family:var(--font-display);font-size:26px;letter-spacing:.5px;line-height:1}' +
    '#sgt-card .sgt-pn i{font-style:normal;color:var(--accent-ink)}' +
    '#sgt-card .sgt-pm{color:var(--muted);font-size:14px}' +
    '#sgt-card .sgt-part.playing .sgt-pm::after{content:" \\00b7  playing now";color:var(--accent-ink);font-weight:600}' +
    '#sgt-card .sgt-pb{margin-left:auto;display:flex;gap:8px}' +
    '#sgt-card .sgt-row{display:flex;gap:10px;flex-wrap:wrap}' +
    '#sgt-card .sgt-c{background:var(--card2);border:2px solid transparent;border-radius:12px;padding:6px 8px 6px;width:132px;text-align:center;' +
      'transition:border-color .12s,box-shadow .12s,background .12s}' +
    '#sgt-card .sgt-cn{font-family:var(--font-condensed);font-weight:700;font-size:28px;line-height:1.1}' +
    '#sgt-card .sgt-rn{color:var(--muted);font-weight:600;font-size:13px;letter-spacing:.5px;min-height:1.2em}' +
    '#sgt-card .sgt-c svg{display:block;margin:2px auto 0}' +
    '#sgt-card .sgt-f{font:700 8.5px var(--font-body);fill:#1a1206;cursor:pointer;paint-order:stroke;stroke:rgba(255,255,255,.55);stroke-width:1.6px}' +
    '#sgt-card .sgt-c svg[height="68"] .sgt-f{font-size:10px;fill:var(--text);stroke:none}' +
    '@media (hover:hover){#sgt-card .sgt-f:hover{fill:var(--accent-ink)}}' +
    '#sgt-card .sgt-c.now,#sgt-card .sgt-c.loop{border-color:var(--accent);background:var(--accent-soft);box-shadow:0 8px 26px var(--accent-soft)}' +
    '#sgt-card .sgt-c.now .sgt-cn,#sgt-card .sgt-c.loop .sgt-cn{color:var(--accent-ink)}' +
    '#sgt-card .sgt-c.next{border:2px dashed var(--accent-line)}' +
    '#sgt-card .sgt-order{margin-top:14px;border-top:1px solid var(--line);padding-top:12px;color:var(--muted);font-size:14px;display:flex;gap:6px;flex-wrap:wrap;align-items:center}' +
    '#sgt-card .sgt-o{border:1px solid var(--line);border-radius:8px;padding:2px 9px;color:var(--text);font-weight:600}' +
    '#sgt-card .sgt-o.on{border-color:var(--accent);background:var(--accent-soft);color:var(--accent-ink)}' +
    '#sgt-card .sgt-o small{color:var(--muted);font-weight:500;margin-left:3px}' +
    '#sgt-card .sgt-note{color:var(--muted);font-size:14px;margin-top:10px}' +
    '#sgt-card .sgt-empty{color:var(--muted);font-size:15px;margin-top:8px}' +
    '#sgt-card .sgt-empty .btn{margin-left:8px}';

  var ui = null, cur = null, sig = '', live = { p: -1, c: -1, np: -1, nc: -1 }, timer = null;
  var loopSt = null;   // {part, i, next (ctx time), stopT, seq}

  function inst() { var v = App.store.get('sgt.inst', 'keys'); return v === 'guitar' || v === 'bass' ? v : 'keys'; }
  function setInst(v) { App.store.set('sgt.inst', v === 'guitar' || v === 'bass' ? v : 'keys'); sig = ''; paint(); }
  function flats(keyPc, mode) {
    var minorish = /min|aeol|dor|phry|loc/.test(String(mode || ''));
    var parent = mod12(minorish ? keyPc + 3 : keyPc);
    return [1, 3, 5, 6, 8, 10].indexOf(parent) !== -1;
  }
  function cname(c, k) { return Theory.chordName(c.root, c.q, k ? flats(k.pc, k.mode) : false); }
  function color(midi) { var c = App.colors && App.colors.forPitch ? App.colors.forPitch(midi) : null; return c || 'var(--accent)'; }
  function mmss(s) { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function tonesMidi(c) { return QUAL[c.q].map(function (i) { return 48 + c.root + i; }); }

  // ---- fingering: worked out for every chord picture, on by default (sgt.showf), and a tap on
  // a finger number changes it (1-5 on keys, 1-4 on guitar and bass); a change is kept per
  // song + instrument + chord in sgt.fing {song: {inst: {code: [fingers]}}} (synced with charts)
  function showFingers() { return App.store.get('sgt.showf', true) !== false; }
  function fingMap() { var m = App.store.get('sgt.fing', {}); return m && typeof m === 'object' && !Array.isArray(m) ? m : {}; }
  function songId() { return cur && cur.cl ? cur.cl.id : ''; }
  // the automatic fingering: keys = right hand 1-3-5 (root position); fretted = in order of
  // fret then string, one finger each, a barre's lowest fret all finger 1
  function autoFingers(kind, c, frets) {
    if (kind === 'keys') return [1, 3, 5];
    var idx = [], out = frets.map(function () { return 0; }), barre = false;
    frets.forEach(function (f, i) { if (f > 0) idx.push(i); });
    if (!idx.length) return out;
    var lo = Math.min.apply(null, idx.map(function (i) { return frets[i]; }));
    if (kind === 'guitar') {
      var atLo = idx.filter(function (i) { return frets[i] === lo; });
      barre = atLo.length >= 2 && frets.filter(function (f) { return f === 0; }).length === 0 && atLo[0] <= 1;
    }
    idx.sort(function (x, y) { return frets[x] - frets[y] || x - y; });
    var nf = 1;
    if (barre) {
      // the index finger lies across the lowest fret; the rest go by how far up they are
      // (one fret up = 2, two up = 3), moved down when a fret has more notes than fingers left
      idx.forEach(function (i) { if (frets[i] === lo) out[i] = 1; });
      var ups = {};
      idx.forEach(function (i) { if (frets[i] > lo) (ups[frets[i]] = ups[frets[i]] || []).push(i); });
      Object.keys(ups).sort(function (x, y) { return x - y; }).forEach(function (fr) {
        var g = ups[fr], last = Math.min(4, Math.max(nf + g.length - 1, Math.min(4, fr - lo + 1) + g.length - 1)), first = Math.max(nf, last - g.length + 1);
        g.forEach(function (i, k) { out[i] = Math.min(4, first + k); });
        nf = Math.min(4, first + g.length);
      });
      return out;
    }
    if (kind === 'bass') { idx.forEach(function (i) { out[i] = Math.min(4, frets[i] - lo + 1); }); var used = {}; idx.forEach(function (i) { while (used[out[i]] && out[i] < 4) out[i]++; used[out[i]] = 1; }); return out; }
    idx.forEach(function (i) { if (!out[i]) out[i] = Math.min(4, nf++); });
    return out;
  }
  function fingersFor(kind, c, frets) {
    var auto = autoFingers(kind, c, frets || []), m = fingMap(), own = m[songId()] && m[songId()][kind] && m[songId()][kind][c.code];
    return Array.isArray(own) && own.length === auto.length ? own.slice() : auto;
  }
  function changeFinger(kind, c, frets, i) {
    var f = fingersFor(kind, c, frets), top = kind === 'keys' ? 5 : 4;
    if (!(i >= 0 && i < f.length) || !f[i]) return;
    f[i] = f[i] % top + 1;
    var m = fingMap(), id = songId(); if (!id) return;
    m[id] = m[id] || {}; m[id][kind] = m[id][kind] || {}; m[id][kind][c.code] = f;
    App.store.set('sgt.fing', m);
    sig = ''; paint();
  }
  function resetFingers() { var m = fingMap(); delete m[songId()]; App.store.set('sgt.fing', m); sig = ''; paint(); }
  function ownFingers() { var m = fingMap()[songId()]; return !!(m && Object.keys(m).some(function (k) { return Object.keys(m[k] || {}).length; })); }
  function fnum(x, y, f, i) {
    return '<text class="sgt-f" data-fi="' + i + '" x="' + x + '" y="' + y + '" text-anchor="middle" dominant-baseline="central">' + f + '</text>';
  }

  // ---- the three chord pictures
  function keysSvg(c) {
    var W = 8.4, sf = showFingers(), H = sf ? 68 : 54, s = '<svg width="118" height="' + H + '" viewBox="0 0 118 ' + H + '">', on = {}, ord = [];
    QUAL[c.q].forEach(function (iv, k) { on[c.root + iv] = k; });
    var fg = fingersFor('keys', c), wk = [0, 2, 4, 5, 7, 9, 11], bx = { 1: 0.68, 3: 1.68, 6: 3.68, 8: 4.68, 10: 5.68 };
    for (var o = 0; o < 2; o++) wk.forEach(function (p, i) {
      var x = (o * 7 + i) * W, n = p + 12 * o;
      s += '<rect x="' + x + '" y="0" width="' + (W - 0.8) + '" height="52" rx="1.5" fill="#ece5db"/>';
      if (on[n] != null) { s += '<circle cx="' + (x + W / 2 - 0.4) + '" cy="42" r="3.6" fill="' + color(48 + n) + '" stroke="#fff" stroke-width="1"/>'; ord.push([x + W / 2 - 0.4, on[n]]); }
    });
    for (o = 0; o < 2; o++) [1, 3, 6, 8, 10].forEach(function (p) {
      var x = (o * 7 + bx[p]) * W + W * 0.1, n = p + 12 * o;
      s += '<rect x="' + x + '" y="0" width="' + (W * 0.66) + '" height="31" rx="1" fill="#1b171c"/>';
      if (on[n] != null) { s += '<circle cx="' + (x + W * 0.33) + '" cy="24" r="3" fill="' + color(48 + n) + '" stroke="#fff" stroke-width="1"/>'; ord.push([x + W * 0.33, on[n]]); }
    });
    if (sf) ord.sort(function (x, y) { return x[0] - y[0]; }).forEach(function (d) { s += fnum(d[0], 61, fg[d[1]], d[1]); });
    return s + '</svg>';
  }
  // a fret box: frets[] per string (low first; -1 muted, 0 open), midis[] for the colors, fingers[]
  function boxSvg(frets, midis, fingers) {
    var n = frets.length, played = frets.filter(function (f) { return f > 0; }), sf = showFingers() && fingers;
    var hi = played.length ? Math.max.apply(null, played) : 0, lo = played.length ? Math.min.apply(null, played) : 1;
    var start = hi <= 4 ? 1 : lo, FR = 4, gap = 15, sx = 22, top = 13, fh = 12;
    var w = sx * 2 + gap * (n - 1), s = '<svg width="' + w + '" height="66" viewBox="0 0 ' + w + ' 66">';
    for (var f = 0; f <= FR; f++) s += '<line x1="' + sx + '" x2="' + (sx + gap * (n - 1)) + '" y1="' + (top + f * fh) + '" y2="' + (top + f * fh) + '" stroke="var(--muted)" stroke-width="' + (f === 0 && start === 1 ? 3 : 1) + '"/>';
    for (var i = 0; i < n; i++) {
      var x = sx + gap * i;
      s += '<line x1="' + x + '" x2="' + x + '" y1="' + top + '" y2="' + (top + FR * fh) + '" stroke="var(--muted)" stroke-width="1"/>';
      if (frets[i] < 0) s += '<text x="' + x + '" y="10" font-size="12" font-weight="700" text-anchor="middle" fill="var(--muted)">×</text>';
      else if (frets[i] === 0) s += '<circle cx="' + x + '" cy="6" r="3" fill="none" stroke="' + color(midis[i]) + '" stroke-width="1.5"/>';
      else {
        var cy = top + (frets[i] - start + 0.5) * fh;
        s += '<circle cx="' + x + '" cy="' + cy + '" r="5.6" fill="' + color(midis[i]) + '" stroke="#fff" stroke-width="1"/>';
        if (sf && fingers[i]) s += fnum(x, cy + 0.5, fingers[i], i);
      }
    }
    if (start > 1) s += '<text x="' + (sx - 7) + '" y="' + (top + fh * 0.5 + 3) + '" font-size="9" text-anchor="end" fill="var(--muted)">' + start + 'fr</text>';
    return s + '</svg>';
  }
  var GTR = [40, 45, 50, 55, 59, 64], BASS = [28, 33, 38, 43];
  function guitarShape(c) {
    var sh = (Theory.chordShapes(c.root, c.q) || [])[0];
    return sh ? sh.frets.slice() : null;
  }
  function guitarSvg(c) {
    var fr = guitarShape(c);
    if (!fr) return keysSvg(c);
    return boxSvg(fr, fr.map(function (f, i) { return GTR[i] + Math.max(0, f); }), fingersFor('guitar', c, fr));
  }
  // bass: the root on the E or A string (the lower fret), the fifth and the octave above it
  function bassFrets(c) {
    var fE = mod12(c.root - 4), fA = mod12(c.root - 9), fr = [-1, -1, -1, -1];
    var s0 = fA < fE ? 1 : 0, f0 = s0 ? fA : fE, five = c.q === 'dim' ? 1 : 2;
    fr[s0] = f0; fr[s0 + 1] = f0 + five; if (s0 + 2 < 4) fr[s0 + 2] = f0 + 2;
    if (f0 === 0) { fr[s0 + 1] = five; }
    return fr;
  }
  function bassSvg(c) { var fr = bassFrets(c); return boxSvg(fr, fr.map(function (f, i) { return BASS[i] + Math.max(0, f); }), fingersFor('bass', c, fr)); }
  function framesFor(kind, c) { return kind === 'guitar' ? guitarShape(c) : kind === 'bass' ? bassFrets(c) : null; }
  function pic(c) { var k = inst(); return k === 'guitar' ? guitarSvg(c) : k === 'bass' ? bassSvg(c) : keysSvg(c); }

  // ---- what to show
  function data() {
    var np = App.nowPlaying, st = np ? np.state() : null;
    if (!np || !np.supported || !np.supported()) return { why: 'unsupported' };
    if (!st.on) return { why: 'off' };
    var cl = np.chordList ? np.chordList() : null;
    if (!cl) return { why: 'nosong' };
    if (st.listen === false) return { why: 'old', cl: cl };
    var k = np.songKey();
    if (!st.chords && !st.modes) return { why: 'notlistening', cl: cl, key: k };
    var a = analyze(cl.list, { end: cl.end, key: k });
    if (a.events.length < 3) return { why: 'few', cl: cl, key: k, a: a };
    return { why: 'chart', cl: cl, key: k, a: a, chords: st.chords };
  }
  function mount(root) {
    if (!root || document.getElementById('sgt-card')) return;
    App.injectCSS('songtutor', CSS);
    var el = document.createElement('div');
    el.className = 'card'; el.id = 'sgt-card';
    el.innerHTML = '<div class="sgt-top"><div><div class="sgt-lab">Song tutorial</div><div class="sgt-song" id="sgt-song">The song on Spotify, as a chord chart</div>' +
      '<div class="sgt-sub" id="sgt-sub"></div></div><button type="button" class="sgt-key key-link" data-keylink id="sgt-key" hidden></button></div>' +
      '<div id="sgt-body"></div>';
    root.insertBefore(el, root.firstChild);
    ui = { card: el, song: el.querySelector('#sgt-song'), sub: el.querySelector('#sgt-sub'), key: el.querySelector('#sgt-key'), body: el.querySelector('#sgt-body') };
    el.addEventListener('click', onClick);
    App.on('chord:active', function () { paintLive(); });
    ['np:state', 'np:key', 'fb:set', 'fb:scale'].forEach(function (e) { App.on(e, function () { if (visible()) paint(); }); });
    App.on('transport:claim', function (d) { if (d && d.owner !== 'songs-tutor') stop(); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); });
    timer = setInterval(function () { if (visible()) paint(); }, 1500);
    paint();
  }
  function visible() { return !!ui && App.active === 'songs' && !document.hidden; }

  function paint() {
    if (!ui) return;
    var d = data(); cur = d;
    var k = d.key, cl = d.cl;
    var s = [d.why, cl ? cl.id + '|' + cl.list.length + '|' + (cl.list.length ? cl.list[cl.list.length - 1].join(':') : '') : '', k ? k.name : '', inst(), d.chords ? 1 : 0, loopSt ? loopSt.part : -1, showFingers() ? 1 : 0].join('/');
    if (s === sig) { paintLive(); return; }
    sig = s;
    ui.song.textContent = cl ? cl.title : 'The song on Spotify, as a chord chart';
    ui.key.hidden = !k;
    if (k) ui.key.innerHTML = '<span class="sgt-lab">Key</span><b>' + esc(k.name) + '</b>';
    var sub = '';
    if (cl) sub = (cl.artist ? cl.artist + ' · ' : '') + (d.a && d.a.events.length ? (cl.end && d.a.heard >= cl.end - 15 ? 'whole song' : 'chords for ' + mmss(d.a.heard) + (cl.end ? ' of ' + mmss(cl.end) : '') + ' so far') : 'no chords yet');
    ui.sub.textContent = sub;
    var h = '';
    if (d.why === 'unsupported') h = '<div class="sgt-empty">Follow Spotify works in Chrome on the Windows PC with Spotify Link. Open soundLAB there to get the chords of the song you play.</div>';
    else if (d.why === 'off') h = '<div class="sgt-empty">Turn on Follow Spotify and play a song: its chords turn into a chart here.<button type="button" class="btn sm primary" data-sgt="follow">Turn on Follow Spotify</button></div>';
    else if (d.why === 'nosong') h = '<div class="sgt-empty">Play a song in Spotify. Its chords turn into a chart here as it plays.</div>';
    else if (d.why === 'old') h = '<div class="sgt-empty">Needs the newer Spotify Link on the PC (it listens to the song for the chords).</div>';
    else if (d.why === 'notlistening') h = '<div class="sgt-empty">soundLAB is not listening for chords.<button type="button" class="btn sm primary" data-sgt="chords">Turn on Active chords</button></div>';
    else if (d.why === 'few') h = '<div class="sgt-empty">Listening… the chart fills in as the song plays.</div>';
    else h = chartHtml(d);
    ui.body.innerHTML = h;
    live = { p: -1, c: -1, np: -1, nc: -1, o: -1 };
    paintLive();
  }
  function chartHtml(d) {
    var a = d.a, k = d.key, h = '<div class="sgt-tools"><div class="seg" role="group" aria-label="Chord pictures for">';
    [['keys', 'Keys'], ['guitar', 'Guitar'], ['bass', 'Bass']].forEach(function (x) {
      h += '<button type="button" data-sgt="inst" data-v="' + x[0] + '" aria-pressed="' + (inst() === x[0]) + '"' + (inst() === x[0] ? ' class="active"' : '') + '>' + x[1] + '</button>';
    });
    h += '</div><button type="button" class="chip" data-sgt="showf" aria-pressed="' + showFingers() + '">Fingers ' + (showFingers() ? 'on' : 'off') + '</button>' +
      (showFingers() ? '<span class="sgt-sub">Tap a finger number to change it.</span>' : '') +
      (ownFingers() ? '<button type="button" class="btn sm" data-sgt="resetf">Reset my fingers</button>' : '') + '</div>';
    a.parts.forEach(function (p, pi) {
      var looping = loopSt && loopSt.part === pi;
      h += '<div class="sgt-part" data-part="' + pi + '"><div class="sgt-ph"><span class="sgt-pn">' + (p.name.length === 1 ? 'Part <i>' + p.name + '</i>' : '<i>' + p.name + '</i>') + '</span>' +
        '<span class="sgt-pm">plays ' + (p.times === 1 ? 'once' : p.times + ' times') + ' · first at ' + mmss(p.first) + '</span>' +
        '<span class="sgt-pb"><button type="button" class="btn sm' + (looping ? ' primary' : '') + '" data-sgt="loop" data-part="' + pi + '">' + (looping ? '■ Stop' : '▶ Loop this part') + '</button>' +
        '<button type="button" class="btn sm" data-sgt="save" data-part="' + pi + '">Save as chart</button></span></div><div class="sgt-row">';
      p.chords.forEach(function (c, ci) {
        h += '<div class="sgt-c" data-p="' + pi + '" data-c="' + ci + '"><div class="sgt-cn">' + esc(cname(c, k)) + '</div>' + pic(c) + '<div class="sgt-rn">' + esc(c.roman) + '</div></div>';
      });
      h += '</div></div>';
    });
    h += '<div class="sgt-order">Song order:';
    a.order.forEach(function (o, i) { h += '<span class="sgt-o" data-o="' + i + '">' + esc(o.name) + (o.times > 1 ? '<small>×' + o.times + '</small>' : '') + '</span>'; });
    h += '</div>';
    h += '<div class="sgt-note">' + (d.chords ? 'Bright box = the chord playing now (bright on the LUMI too). Dashed box = the next chord.' :
      'Turn on Active chords to see the chord playing now. <button type="button" class="btn sm" data-sgt="chords">Turn on Active chords</button>') +
      ' I, IV, V = where the chord sits in the key. Parts are found from chords that come back; soundLAB cannot tell a verse from a chorus.</div>';
    return h;
  }

  // which part + chord a song time is (the chord that began at t)
  function locate(t) {
    var a = cur && cur.a; if (!a || t == null) return null;
    var ev = a.events, idx = -1, i;
    for (i = 0; i < ev.length; i++) { if (ev[i].t <= t + 0.15) idx = i; else break; }
    if (idx < 0) return null;
    for (i = 0; i < a.phrases.length; i++) {
      var ph = a.phrases[i];
      if (idx >= ph.from && idx < ph.to) {
        var pi = -1; a.parts.forEach(function (p, j) { if (p.name === ph.name) pi = j; });
        return { p: pi, c: idx - ph.from, ph: i, idx: idx };
      }
    }
    return null;
  }
  function orderIndex(phIdx) {
    var a = cur.a, n = 0, at = -1;
    for (var i = 0; i < a.order.length; i++) { if (phIdx >= n && phIdx < n + a.order[i].times) { at = i; break; } n += a.order[i].times; }
    return at;
  }
  function mark(sel, cls, on) { if (!ui) return; var e = ui.body.querySelector(sel); if (e) e.classList.toggle(cls, on); }
  function paintLive() {
    if (!ui || !cur || cur.why !== 'chart') return;
    var p = -1, c = -1, np = -1, nc = -1, o = -1;
    if (!loopSt && App.activeChords) {
      var s = App.activeChords.state();
      if (s.now && cur.chords) {
        var t = s.t;
        if (t == null) { var ev = cur.a.events; t = ev.length ? ev[ev.length - 1].t : null; }
        var at = locate(t);
        if (at && at.p >= 0) {
          p = at.p; c = at.c; o = orderIndex(at.ph);
          var nx = locate(at.idx + 1 < cur.a.events.length ? cur.a.events[at.idx + 1].t : null);
          if (nx && nx.idx === at.idx + 1 && nx.p >= 0) { np = nx.p; nc = nx.c; }
        }
      }
    }
    if (p === live.p && c === live.c && np === live.np && nc === live.nc && o === live.o) return;
    ui.body.querySelectorAll('.sgt-c.now,.sgt-c.next').forEach(function (e) { e.classList.remove('now', 'next'); });
    ui.body.querySelectorAll('.sgt-part.playing').forEach(function (e) { e.classList.remove('playing'); });
    ui.body.querySelectorAll('.sgt-o.on').forEach(function (e) { e.classList.remove('on'); });
    if (p >= 0) { mark('.sgt-c[data-p="' + p + '"][data-c="' + c + '"]', 'now', true); mark('.sgt-part[data-part="' + p + '"]', 'playing', true); }
    if (np >= 0 && !(np === p && nc === c)) mark('.sgt-c[data-p="' + np + '"][data-c="' + nc + '"]', 'next', true);
    if (o >= 0) mark('.sgt-o[data-o="' + o + '"]', 'on', true);
    live = { p: p, c: c, np: np, nc: nc, o: o };
  }

  function onClick(e) {
    var fi = e.target.closest('[data-fi]'), box = fi && fi.closest('.sgt-c');
    if (fi && box && cur && cur.a) {
      var ch = (cur.a.parts[+box.getAttribute('data-p')] || { chords: [] }).chords[+box.getAttribute('data-c')];
      if (ch) changeFinger(inst(), ch, framesFor(inst(), ch), +fi.getAttribute('data-fi'));
      return;
    }
    var b = e.target.closest('[data-sgt]'); if (!b) return;
    var what = b.getAttribute('data-sgt'), pi = +b.getAttribute('data-part');
    if (what === 'inst') setInst(b.getAttribute('data-v'));
    else if (what === 'showf') { App.store.set('sgt.showf', !showFingers()); sig = ''; paint(); }
    else if (what === 'resetf') resetFingers();
    else if (what === 'follow') { App.nowPlaying.setOn(true); paint(); }
    else if (what === 'chords') { App.nowPlaying.setChords(true); sig = ''; paint(); }
    else if (what === 'loop') { if (loopSt && loopSt.part === pi) stop(); else loop(pi); }
    else if (what === 'save') save(pi);
  }

  // ---------------------------------------------------------------- Loop this part
  // the part's chords at the song's own timing, over and over, in the picked instrument's voice
  function voice(c, when, dur) {
    var k = inst(), i;
    if (k === 'guitar') {
      var fr = guitarShape(c) || [];
      var ms = fr.map(function (f, s) { return f < 0 ? null : GTR[s] + f; }).filter(function (m) { return m != null; });
      for (i = 0; i < ms.length; i++) App.pluck(ms[i], when + i * 0.018, dur, 0.32);
    } else if (k === 'bass') {
      var bf = bassFrets(c), s0 = bf[0] >= 0 ? 0 : 1;
      App.pluck(BASS[s0] + bf[s0], when, dur, 0.5);
    } else {
      var play = App.keys && App.keys.play;
      if (!play) return;
      tonesMidi(c).forEach(function (m) { play(m + 12, when, dur * 0.95, 0.42); });
      play(36 + c.root, when, dur * 0.95, 0.38);
    }
  }
  function loop(pi) {
    var p = cur && cur.a && cur.a.parts[pi]; if (!p) return;
    stop();
    App.emit('transport:claim', { owner: 'songs-tutor' });
    var ctx = App.getAudio(); if (ctx.state === 'suspended') try { ctx.resume(); } catch (e) { /* the warm-up hint covers it */ }
    loopSt = { part: pi, i: 0, at: ctx.currentTime + 0.12, seq: p.chords.map(function (c) { return { c: c, d: Math.max(0.4, Math.min(8, c.d || 2)) }; }), shown: [] };
    sig = ''; paint();
    tick(); loopSt.timer = setInterval(tick, 25);
  }
  function tick() {
    var L = loopSt; if (!L) return;
    var ctx = App.getAudio(), now = ctx.currentTime;
    if (L.at < now - 0.05) L.at = now + 0.02;               // catch up after a stall: never schedule in the past
    while (L.at < now + 0.12) {
      var it = L.seq[L.i % L.seq.length], nxt = L.seq[(L.i + 1) % L.seq.length], ci = L.i % L.seq.length;
      voice(it.c, L.at - now, it.d);
      (function (ci, c, n, delay) {
        L.shown.push(setTimeout(function () {
          if (loopSt !== L || !ui) return;
          ui.body.querySelectorAll('.sgt-c.loop').forEach(function (e) { e.classList.remove('loop'); });
          mark('.sgt-c[data-p="' + L.part + '"][data-c="' + ci + '"]', 'loop', true);
          if (App.midi && App.midi.guide) App.midi.guide(tonesMidi(c).map(function (m) { return m + 12; }), n === c ? [] : tonesMidi(n).map(function (m) { return m + 12; }));
        }, Math.max(0, delay * 1000)));
      })(ci, it.c, nxt.c, L.at - now);
      L.at += it.d; L.i++;
    }
    if (L.shown.length > 40) L.shown.splice(0, 20);
  }
  function stop() {
    var L = loopSt; if (!L) return;
    loopSt = null;
    clearInterval(L.timer); L.shown.forEach(clearTimeout);
    if (App.midi && App.midi.guide) App.midi.guide([], []);
    if (ui) ui.body.querySelectorAll('.sgt-c.loop').forEach(function (e) { e.classList.remove('loop'); });
    sig = ''; paint();
  }

  // ---------------------------------------------------------------- Save as chart (Keys > Charts)
  function save(pi) {
    var p = cur && cur.a && cur.a.parts[pi]; if (!p) return null;
    var title = (cur.cl.title || 'Song') + ' – ' + (p.name.length === 1 ? 'Part ' + p.name : p.name);
    var chart = { v: 1, id: 'sgt' + Date.now().toString(36), title: title, lo: 48, oct: 2,
      cards: p.chords.map(function (c, i) {
        var ms = tonesMidi(c), fg = fingersFor('keys', c);
        return { id: 'c' + i + Math.random().toString(36).slice(2, 7), name: cname(c, cur.key), hand: 'R', kind: 'chord', text: c.roman || '',
          notes: ms.map(function (m, j) { return { m: m, f: fg[j] || 0 }; }) };
      }) };
    if (window.SLChart && SLChart.clean) chart = SLChart.clean(chart) || chart;
    var all = App.store.get('cc.charts', []);
    all = Array.isArray(all) ? all : [];
    all.unshift(chart);
    App.store.set('cc.charts', all); App.store.set('cc.active', chart.id);
    if (App.toast) App.toast('Saved as “' + title + '” under Keys › Charts.');
    return chart;
  }

  App.songTutor = {
    mount: mount, hide: stop, autoFingers: autoFingers, stop: stop, loop: loop, save: save, setInst: setInst, paint: function () { sig = ''; paint(); },
    state: function () { return { data: cur, loop: loopSt ? { part: loopSt.part, i: loopSt.i } : null, inst: inst(), live: live }; }
  };
  window.SLSongTutor = { analyze: analyze, events: events, roman: roman, api: App.songTutor };
})();
