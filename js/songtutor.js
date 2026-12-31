/* soundLAB - SONG TUTORIAL (2.5.6; tidy + song files + Voice 2.6.4): the song playing on Spotify as a chord chart, at the top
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
 *   5. Loop this part plays the part's chords at the song's own timing (lit on the LUMI).
 *   6. TIDY (2.6.4): near-same parts / the same loop started elsewhere join; 1-2 chord one-offs
 *      (links) are left out; parts get section names (Verse, Pre-chorus, Chorus, Bridge: a guess,
 *      a tap on the name changes it, sgt.names); pictures BIG x bigger.
 *   7. SAVE THIS SONG (the tick at the top, sgt.keep): a full play (began in the first 20 s, no
 *      jump ahead, reached the last 12 s) of a ticked song goes into its ONE file (sgt.songs,
 *      vote(): every second of the song keeps a vote per chord, the most votes win; the play is
 *      checked against the file = match %) and ONE chart in Keys > Charts (id song-<hash>, field
 *      song). tidy() keeps Keys > Charts clean. Saved songs picker = load a file on the card.
 *   8. VOICE (inst 'voice'): the chord's three notes to sing; Sing uses SLVocal.listen (the Voice
 *      page's own input + pitch engine) and grades each clear frame against the chord playing now.
 *
 * Pure part: SLSongTutor.analyze(list, {end, key, bpm, names}) on the song's bar grid (2.6.9) (Node: module.exports). Hook window.SLSongTutor;
 * App.songTutor {mount, hide, state, loop, stop, save}. Store sgt.inst, sgt.speed (loop speed). Suite songtutor.
 */
(function () {
  'use strict';
  var QUAL = { maj: [0, 4, 7], min: [0, 3, 7], dim: [0, 3, 6] };
  var BIG = 1.6;            // the chord pictures drawn this much bigger (Matt 2026-12-18: larger frets and keys)
  var MIN_LEN = 0.5;        // s: a chord shorter than this is a flicker of the listener
  var JOIN = 0.34;          // blocks this close (share of slots that differ) are one part heard a little differently
  var MAX_SECTIONS = 5;     // a song chart keeps at most this many sections (intro, ending and links aside)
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
    // a chord much shorter than the song's usual one is the listener hearing a passing note or a
    // bass walk (Matt 2026-12-18: "still a massive amount of parts"): under 40 % of the median
    // length (0.5-1.5 s) it joins the chord before
    if (out.length > 4) {
      var ls = out.map(function (e) { return e.d; }).sort(function (a, b) { return a - b; });
      var thr = Math.max(MIN_LEN, Math.min(1.5, ls[Math.floor(ls.length / 2)] * 0.4)), o2 = [];
      out.forEach(function (e) {
        if (e.d < thr && o2.length) { o2[o2.length - 1].d += e.d; return; }
        if (o2.length && o2[o2.length - 1].code === e.code) { o2[o2.length - 1].d += e.d; return; }
        o2.push(e);
      });
      out = o2;
    }
    return out;
  }
  // ---- THE BAR GRID (2.6.9, Matt 2026-12-18: "still a massive amount of parts even by the end of
  // the song", "loops need to match the song better"). The listener hears chords a little late,
  // now and then a wrong one, and passing notes as chords of their own; reading runs of chords
  // straight from that split one verse into many parts. So the song is laid on a grid first:
  //   1. the chord LENGTH the song moves in (U): from the song's tempo (Spotify's BPM: 1, 2, 4 or
  //      8 beats, the one nearest the usual chord length), else the usual chord length itself;
  //   2. where the grid starts (most chord changes on a grid line; the listener's lag goes away);
  //   3. every half-U slot takes the chord heard longest in it;
  //   4. the slots go in BLOCKS of 4 (or 8) chords, the way songs go in 4 / 8 bar phrases;
  //   5. blocks that differ in a third of their slots or less are the same part; each part's
  //      chords are the slot by slot WINNERS of all its blocks, so a chord heard wrong once is
  //      outvoted by the other passes;
  //   6. at most MAX_SECTIONS parts: the closest two join until it fits; a block heard once
  //      in the middle joins the part it is nearest to when that is within a half.
  function median(a) { var s = a.slice().sort(function (x, y) { return x - y; }); return s.length ? s[Math.floor(s.length / 2)] : 0; }
  function unit(ev, bpm) {
    var m = median(ev.map(function (e) { return e.d; })) || 2;
    if (!(bpm > 0)) return m;
    var beat = 60 / bpm, best = 4 * beat;
    [1, 2, 4, 8].forEach(function (n) { if (Math.abs(Math.log(n * beat / m)) < Math.abs(Math.log(best / m))) best = n * beat; });
    return best;
  }
  function phase(ev, U) {
    var best = 0, bs = -1, sg = U * 0.12;
    for (var k = 0; k < 24; k++) {
      var ph = U * k / 24, sc = 0;
      ev.forEach(function (e) {
        if (e.d < U * 0.6) return;
        var x = ((e.t - ph) % U + U) % U, dd = Math.min(x, U - x);
        sc += Math.exp(-dd * dd / (2 * sg * sg));
      });
      if (sc > bs) { bs = sc; best = ph; }
    }
    return best;
  }
  // the chord heard longest in [a, b)
  function chordIn(ev, a, b) {
    var w = {}, top = null;
    ev.forEach(function (e) {
      var o = Math.min(b, e.t + e.d) - Math.max(a, e.t);
      if (o > 0) { w[e.code] = (w[e.code] || 0) + o; if (!top || w[e.code] > w[top]) top = e.code; }
    });
    return top;
  }
  function ham(a, b) {
    var n = Math.max(a.length, b.length), d = 0;
    for (var i = 0; i < n; i++) if (a[i] !== b[i]) d++;
    return n ? d / n : 0;
  }
  // slot by slot, the chord most blocks of the part have there
  function rep(blocks) {
    var out = [], n = blocks[0].length;
    for (var i = 0; i < n; i++) {
      var w = {}, top = null;
      blocks.forEach(function (b) { var c = b[i]; if (c) { w[c] = (w[c] || 0) + 1; if (!top || w[c] > w[top]) top = c; } });
      out.push(top);
    }
    return out;
  }
  // the blocks -> parts (clusters), the blocks keep their part's index
  function clusters(blocks, mids) {
    var cl = [];
    function best(b) {
      var bi = -1, bd = 2;
      cl.forEach(function (c, i) { var d = ham(b, c.rep); if (d < bd) { bd = d; bi = i; } });
      return { i: bi, d: bd };
    }
    for (var pass = 0; pass < 2; pass++) {
      if (pass) cl.forEach(function (c) { c.m = []; });
      blocks.forEach(function (b, k) {
        if (!mids[k]) return;
        var f = best(b);
        if (f.i >= 0 && f.d <= JOIN) cl[f.i].m.push(k);
        else cl.push({ m: [k], rep: b.slice() });
        var c = cl[f.i >= 0 && f.d <= JOIN ? f.i : cl.length - 1];
        c.rep = rep(c.m.map(function (j) { return blocks[j]; }));
      });
      cl = cl.filter(function (c) { return c.m.length; });
    }
    function join(x, y) { x.m = x.m.concat(y.m).sort(function (p, q) { return p - q; }); x.rep = rep(x.m.map(function (j) { return blocks[j]; })); cl.splice(cl.indexOf(y), 1); }
    function closest(only) {
      var b = null;
      cl.forEach(function (x, i) { cl.forEach(function (y, j) {
        if (j <= i || (only && !only(x, y))) return;
        var d = ham(x.rep, y.rep);
        if (!b || d < b.d) b = { d: d, x: x.m.length >= y.m.length ? x : y, y: x.m.length >= y.m.length ? y : x };
      }); });
      return b;
    }
    var g, b;
    for (g = 0; g < 100; g++) { b = closest(); if (!b || b.d > JOIN) break; join(b.x, b.y); }
    // a block heard once that is half like a part is that part heard badly
    for (g = 0; g < 100; g++) { b = closest(function (x, y) { return x.m.length === 1 || y.m.length === 1; }); if (!b || b.d > 0.625) break; join(b.x, b.y); }
    for (g = 0; g < 100 && cl.length > MAX_SECTIONS; g++) { b = closest(); if (!b) break; join(b.x, b.y); }
    return cl;
  }
  // SECTION NAMES (Matt 2026-12-18 "named chorus, bridge etc"): a best guess from where parts sit;
  // a tap on the name changes it (opts.names). The repeated part heard FIRST = Verse; of the other
  // repeated parts the one played the most (later on a tie) = Chorus; a part that always comes
  // right before the Chorus = Pre-chorus; a part first heard past 55 % of the song and played at
  // most twice = Bridge; more repeated parts keep a letter. One repeated part only = Verse.
  function sections(parts, phrases, ev) {
    var main = parts.filter(function (p) { return /^[A-Z]$/.test(p.name); });
    // one chord that only opens or closes the song is the Intro / Ending, not a section
    main = main.filter(function (p) {
      if (p.chords.length > 1 || p.times > 2) return true;
      var lastPh = phrases.length - 1;
      if (p.phrases.indexOf(0) >= 0) { p.name = p.guess = 'Intro'; return false; }
      if (p.phrases.indexOf(lastPh) >= 0) { p.name = p.guess = 'Ending'; return false; }
      return true;
    });
    if (!main.length) return;
    var end = ev.length ? ev[ev.length - 1].t + ev[ev.length - 1].d : 0;
    var rep = main.filter(function (p) { return p.times >= 2; });
    function last(p) { return p.phrases[p.phrases.length - 1]; }
    var verse = rep.length ? rep[0] : main[0];
    var chorus = null;
    rep.forEach(function (p) {
      if (p === verse) return;
      if (!chorus || p.times > chorus.times || (p.times === chorus.times && last(p) > last(chorus))) chorus = p;
    });
    // a verse played more than anything and never after... keep simple: verse stays the first one
    var pre = null;
    if (chorus) main.forEach(function (p) {
      if (p === verse || p === chorus || pre) return;
      var before = p.phrases.every(function (n) {   // the next OTHER part (a part going round twice is still before it)
        var k = n + 1; while (phrases[k] && phrases[k].part === p) k++;
        return phrases[k] && phrases[k].part === chorus;
      });
      if (before && p.times >= 2) pre = p;
    });
    var bridge = null;
    main.forEach(function (p) {
      if (p === verse || p === chorus || p === pre || bridge || p.times > 2 || !end) return;
      if (ev[phrases[p.phrases[0]].from].t >= end * 0.55) bridge = p;
    });
    var letter = 0;
    main.forEach(function (p) {
      p.guess = p === verse ? 'Verse' : p === chorus ? 'Chorus' : p === pre ? 'Pre-chorus' : p === bridge ? 'Bridge' : 'Part ' + String.fromCharCode(65 + Math.min(25, letter++));
      p.name = p.guess;
    });
  }
  // events -> grid -> blocks (one pass of a part each) -> parts
  function analyze(list, opts) {
    opts = opts || {};
    var ev0 = events(list, opts.end || 0);
    var empty = { events: [], phrases: [], parts: [], order: [], heard: 0, end: opts.end || 0, unit: 0, bpm: opts.bpm || 0 };
    if (!ev0.length) return empty;
    var U = unit(ev0, opts.bpm), S = U / 2, ph0 = phase(ev0, U);
    var t0 = ev0[0].t, t1 = ev0[ev0.length - 1].t + ev0[ev0.length - 1].d;
    var k0 = Math.floor((t0 - ph0) / S + 0.25), slots = [];
    for (var k = k0; ph0 + k * S < t1 - S * 0.25; k++) slots.push({ t: ph0 + k * S, c: chordIn(ev0, ph0 + k * S, ph0 + (k + 1) * S) });
    slots = slots.filter(function (x) { return x.c; });
    // BLOCKS: the song cut into blocks of n slots (a slot = half a bar). First at one even stride
    // (the start that fits best), then again where a block may also be half as long (a short link
    // between parts shifts everything after it) or a leftover at the very start / end: the cut that
    // costs least (a block = how far it is from the nearest part, a new part 0.6, a half block 0.35,
    // a start / end leftover 0.3). Then the parts again from that cut, twice. Every length from 3 to
    // 8 chords is tried (a 5-chord loop is a 5-chord part); 4 and 8 chords win a close call.
    var N = slots.length, codes = slots.map(function (x) { return x.c; });
    function blocksOf(seg) { return seg.map(function (b) { return codes.slice(b.s, b.s + b.n); }); }
    function score(seg, n) {
      var bl = blocksOf(seg), mids = seg.map(function (b) { return b.n === n; });
      var cl = clusters(bl, mids), fit = 0, cnt = 0, odd = 0;
      cl.forEach(function (c) { c.m.forEach(function (j) { fit += ham(bl[j], c.rep); cnt++; }); });
      seg.forEach(function (b) { if (b.n !== n) odd += b.n; });
      fit = cnt ? fit / cnt : 1;
      return { sc: fit + 0.04 * cl.length + 0.3 * odd / Math.max(1, N) + (n === 8 || n === 16 ? 0 : 0.05), fit: fit, odd: odd, seg: seg, bl: bl, cl: cl, n: n };
    }
    function refine(n, cl) {
      var reps = cl.map(function (c) { return c.rep; }), h = n >> 1, f = [0], from = [null], i, k;
      for (i = 1; i <= N; i++) f[i] = Infinity;
      function relax(a, len, cost) { var b = a + len; if (b <= N && f[a] + cost < f[b]) { f[b] = f[a] + cost; from[b] = { s: a, n: len }; } }
      for (i = 0; i < N; i++) {
        if (f[i] === Infinity) continue;
        if (i + n <= N) {
          var blk = codes.slice(i, i + n), d = 1;
          reps.forEach(function (r) { d = Math.min(d, ham(blk, r)); });
          relax(i, n, d <= JOIN ? d : 0.6);
        }
        if (h >= 2) relax(i, h, 0.35);
        if (i === 0) for (k = 1; k < n; k++) relax(0, k, 0.3);
        if (N - i < n) relax(i, N - i, 0.3);
      }
      var seg = [];
      for (i = N; i > 0; i = from[i].s) seg.unshift(from[i]);
      return seg;
    }
    function cut(n) {
      var best = null;
      for (var o = 0; o < n && o < N; o++) {
        var seg = [];
        if (o) seg.push({ s: 0, n: o });
        for (var i = o; i < N; i += n) seg.push({ s: i, n: Math.min(n, N - i) });
        var r = score(seg, n);
        if (!best || r.sc < best.sc) best = r;
      }
      for (var pass = 0; best && pass < 2; pass++) {
        var r2 = score(refine(n, best.cl), n);
        if (r2.sc < best.sc - 1e-9) best = r2; else break;
      }
      return best;
    }
    var G = null;
    [8, 6, 10, 12].forEach(function (n) {
      if (N < n * 2) return;
      var r = cut(n);
      if (r && (!G || r.sc < G.sc)) G = r;
    });
    if (!G) G = cut(Math.max(1, Math.min(8, N)));
    // 8-chord blocks only when they give fewer parts that still fit as well (else they glue a
    // verse to the part after it)
    var g16 = G.n === 8 && N >= 32 ? cut(16) : null;
    if (g16 && g16.cl.length < G.cl.length && g16.fit <= G.fit + 0.06 && g16.odd <= G.odd) G = g16;
    G.at = G.seg.map(function (b) { return b.s; });
    // events from the grid: the slots of each block folded into chords (a block starts a new one)
    var ev = [], phrases = [];
    G.bl.forEach(function (b, j) {
      var from = ev.length, at = G.at[j];
      b.forEach(function (c, i) {
        var e = ev[ev.length - 1];
        if (i && e && e.code === c) e.d += S; else ev.push({ t: slots[at + i].t, code: c, d: S });
      });
      phrases.push({ from: from, to: ev.length, t: slots[at].t, len: b.length * S, block: j });
    });
    // parts: one per cluster (chords = the winners), and the leftover short blocks (start / end)
    var parts = [], ofBlock = {};
    G.cl.forEach(function (c) {
      // a block that is the same half twice (Dm Em Dm Em) is that half, played twice as often
      var r = c.rep, rp = 1;
      while (r.length >= 4 && r.length % 2 === 0 && r.slice(0, r.length / 2).join() === r.slice(r.length / 2).join()) { r = r.slice(0, r.length / 2); rp *= 2; }
      var chords = [], o = 0;
      r.forEach(function (code, i) {
        var e = chords[chords.length - 1];
        if (i && e && e.code === code) e.d += S; else chords.push({ code: code, d: S, o: o });
        o += S;
      });
      var p = { key: chords.map(function (x) { return x.code; }).join(' '), chords: chords, times: c.m.length * rp, rpt: rp, len: o, phrases: [], first: slots[G.at[c.m[0]]].t };
      c.m.forEach(function (j) { ofBlock[j] = p; });
      parts.push(p);
    });
    phrases.forEach(function (ph, n) {
      var p = ofBlock[ph.block];
      if (!p) {   // a short block at the start or the end
        var chords = [], o = 0;
        ev.slice(ph.from, ph.to).forEach(function (e) { chords.push({ code: e.code, d: e.d, o: o }); o += e.d; });
        p = { key: chords.map(function (x) { return x.code; }).join(' '), chords: chords, times: 0, rpt: 1, len: o, phrases: [], first: ph.t, short: true };
        parts.push(p);
      }
      if (p.short) p.times++;
      p.phrases.push(n); ph.part = p;
    });
    parts.sort(function (x, y) { return x.first - y.first; });
    // names: a part heard once as the very first phrase = Intro, once as the very last = Ending;
    // a short leftover anywhere else is a link (left out of the chart)
    var letter = 0, lastPh = phrases.length - 1;
    parts.forEach(function (p) {
      if (p.times === 1 && p.phrases[0] === 0 && phrases.length > 2) p.name = 'Intro';
      else if (p.times === 1 && p.phrases[0] === lastPh && phrases.length > 2) p.name = 'Ending';
      else if (p.short) { p.name = ''; p.link = true; }
      else p.name = String.fromCharCode(65 + Math.min(25, letter++));
    });
    sections(parts, phrases, ev);
    var own = opts.names || {};
    parts.forEach(function (p) { if (!p.link && typeof own[p.key] === 'string' && own[p.key]) { p.name = own[p.key].slice(0, 24); p.own = true; } });
    var order = [];
    phrases.forEach(function (ph) {
      if (ph.part.link) return;
      var o = order[order.length - 1];
      if (o && o.part === ph.part) { o.times += ph.part.rpt; o.n++; } else order.push({ part: ph.part, name: ph.part.name, times: ph.part.rpt, n: 1 });
    });
    var key = opts.key;
    parts.forEach(function (p) {
      p.chords = p.chords.map(function (e) {
        var c = parse(e.code);
        return { code: e.code, root: c.root, q: c.q, t: p.first + e.o, o: e.o, d: e.d, roman: key ? roman(c, key.pc) : '' };
      });
    });
    var lastEnd = ev.length ? ev[ev.length - 1].t + ev[ev.length - 1].d : 0;
    return {
      events: ev, phrases: phrases.map(function (ph) { return { from: ph.from, to: ph.to, name: ph.part.name, t: ph.t, len: ph.len }; }),
      parts: parts.filter(function (p) { return !p.link; }).map(function (p) { return { name: p.name, key: p.key, guess: p.guess || p.name, own: !!p.own, times: p.times, first: p.first, len: p.len, chords: p.chords }; }),
      order: order.map(function (o) { return { name: o.name, times: o.times, n: o.n }; }),
      heard: Math.max(lastEnd, t1), end: opts.end || 0, unit: U, block: G.n / 2, bpm: opts.bpm || 0
    };
  }
  // the chord's place in the key from the song's home note: I, ii, bVII, iv ...
  function roman(c, keyPc) {
    var n = NUM[mod12(c.root - keyPc)];
    if (c.q === 'min') n = n.replace(/[IV]+/, function (x) { return x.toLowerCase(); });
    if (c.q === 'dim') n = n.replace(/[IV]+/, function (x) { return x.toLowerCase(); }) + '°';
    return n;
  }

  // ---------------------------------------------------------------- the song file (no DOM)
  // Matt 2026-12-18: a ticked song is SAVED once it is played all the way through, ONE file per
  // song that later plays update (never a second copy), and each later play is CHECKED against
  // the file: every 1 s of the song keeps a vote per chord heard there, the chord with the most
  // votes wins. file = {id, title, artist, end, key, passes, votes ['code=n,code=n' per second],
  // list [[t10, code]] (the winners), match (how much the last play agreed, %), u}.
  var SLOT = 1;
  function codeAt(list, t) {   // the chord sounding at t (list sorted [[t10, code]])
    var t10 = t * 10, r = null;
    for (var i = 0; i < list.length && list[i][0] <= t10; i++) r = list[i][1];
    return r;
  }
  function readVotes(v) {
    var o = {};
    String(v || '').split(',').forEach(function (x) { var m = /^(\d{1,2}:(?:maj|min|dim))=(\d+)$/.exec(x); if (m) o[m[1]] = +m[2]; });
    return o;
  }
  function writeVotes(o) { return Object.keys(o).map(function (k) { return k + '=' + o[k]; }).join(','); }
  function winner(o, pref) {
    var best = null;
    Object.keys(o).forEach(function (k) { if (!best || o[k] > o[best] || (o[k] === o[best] && k === pref)) best = k; });
    return best;
  }
  // a play's chord list into the file; returns the new file (the old one is not changed)
  function vote(file, play) {
    var list = (Array.isArray(play.list) ? play.list : []).filter(function (p) { return Array.isArray(p) && p[0] >= 0 && parse(p[1]); })
      .slice().sort(function (a, b) { return a[0] - b[0]; });
    var end = Math.max(play.end || 0, file && file.end || 0, list.length ? list[list.length - 1][0] / 10 + 2 : 0);
    var n = Math.min(1800, Math.ceil(end / SLOT)), votes = [], agree = 0, asked = 0, s;
    var old = file && Array.isArray(file.votes) ? file.votes : [];
    for (s = 0; s < n; s++) {
      var o = readVotes(old[s]), had = winner(o), c = codeAt(list, s * SLOT + SLOT / 2);
      if (c) { if (had) { asked++; if (had === c) agree++; } o[c] = (o[c] || 0) + 1; }
      votes.push(o);
    }
    // the winners as chord changes; a change keeps this play's own time when it heard the same chord near there
    var out = [], prev = null;
    for (s = 0; s < n; s++) {
      var w = winner(votes[s], codeAt(list, s * SLOT + SLOT / 2));
      if (!w || w === prev) continue;
      var t10 = s * SLOT * 10, near = null;
      list.forEach(function (p) { if (p[1] === w && Math.abs(p[0] - t10) <= SLOT * 10 && (!near || Math.abs(p[0] - t10) < Math.abs(near[0] - t10))) near = p; });
      if (near) t10 = near[0];
      if (out.length && t10 <= out[out.length - 1][0]) t10 = out[out.length - 1][0] + 1;
      out.push([t10, w]); prev = w;
    }
    return {
      id: play.id || (file && file.id) || '', title: play.title || (file && file.title) || 'Song', artist: play.artist || (file && file.artist) || '',
      end: end, key: play.key || (file && file.key) || null, bpm: play.bpm || (file && file.bpm) || 0, passes: ((file && file.passes) || 0) + 1,
      votes: votes.map(writeVotes), list: out, match: asked >= 10 ? Math.round(agree / asked * 100) : null, u: play.u || 0
    };
  }

  // KEYS > CHARTS TIDIES ITSELF: the same chart twice (same title, same keys) keeps the first;
  // the old one-part charts of a saved song ("Title – Part A", made by Save as chart before
  // 2.6.x) go, its one song chart has them; your own charts first as you had them, then the
  // song charts A-Z
  function tidy(all, songs) {
    var titles = Object.keys(songs || {}).map(function (id) { return String(songs[id].title || ''); }).filter(Boolean);
    var seen = {}, mine = [], song = [];
    (Array.isArray(all) ? all : []).forEach(function (c) {
      if (!c || typeof c !== 'object' || !Array.isArray(c.cards)) return;
      if (!c.song && /^sgt/.test(String(c.id)) && titles.some(function (t) { return String(c.title).indexOf(t + ' – ') === 0; })) return;
      var sigc = String(c.title) + '|' + JSON.stringify(c.cards.map(function (k) { return [k.name, (k.notes || []).map(function (n) { return n.m; })]; }));
      if (seen[sigc] || seen['id:' + c.id]) return;
      seen[sigc] = 1; seen['id:' + c.id] = 1;
      (c.song ? song : mine).push(c);
    });
    song.sort(function (a, b) { return String(a.title).localeCompare(String(b.title)); });
    // an untouched starter chart (no keys on it, its first name) goes once there are others
    var blank = function (c) { return /^(My first chart|New chart)$/.test(String(c.title)) && !c.cards.some(function (k) { return k && (k.notes || []).length; }); };
    if (mine.length + song.length > 1) mine = mine.filter(function (c) { return !blank(c); });
    return mine.concat(song);
  }

  var pure = { analyze: analyze, events: events, roman: roman, vote: vote, codeAt: codeAt, tidy: tidy };
  if (typeof module !== 'undefined' && module.exports) { module.exports = pure; return; }
  var App = window.App, Theory = window.Theory;
  if (!App || !Theory) { window.SLSongTutor = pure; return; }

  // ---------------------------------------------------------------- the card
  var CSS =
    '#sgt-card .sgt-top{display:flex;align-items:center;gap:14px;flex-wrap:wrap}' +
    '#sgt-card .sgt-lab{font-size:13px;letter-spacing:.1px;color:var(--label);font-weight:500}' +
    '#sgt-card .sgt-song{font-size:19px;font-weight:600;line-height:1.2}' +
    '#sgt-card .sgt-sub{color:var(--muted);font-size:14px}' +
    '#sgt-card .sgt-key{margin-left:auto;text-align:right;background:none;border:0;color:inherit;cursor:pointer;padding:0}' +
    '#sgt-card .sgt-key b{display:block;font-family:var(--font-display);font-weight:400;font-size:30px;line-height:1;color:var(--accent-ink);letter-spacing:.5px}' +
    '#sgt-card .sgt-tools{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:14px 0 2px}' +
    '#sgt-card .sgt-part{border-top:1px solid var(--line);margin-top:14px;padding-top:12px}' +
    '#sgt-card .sgt-ph{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap;margin-bottom:10px}' +
    '#sgt-card .sgt-pm{color:var(--muted);font-size:14px}' +
    '#sgt-card .sgt-part.playing .sgt-pm::after{content:" \\00b7  playing now";color:var(--accent-ink);font-weight:600}' +
    '#sgt-card .sgt-pb{margin-left:auto;display:flex;gap:8px}' +
    '#sgt-card .sgt-spd{display:inline-flex;align-items:center;gap:8px;margin-left:auto}' +
    '#sgt-card .sgt-row{display:flex;gap:10px;flex-wrap:wrap}' +
    '#sgt-card .sgt-c{background:var(--card2);border:2px solid transparent;border-radius:12px;padding:8px 10px;min-width:150px;text-align:center;' +
      'transition:border-color .12s,box-shadow .12s,background .12s}' +
    '#sgt-card .sgt-cn{font-family:var(--font-condensed);font-weight:700;font-size:28px;line-height:1.1}' +
    '#sgt-card .sgt-rn{color:var(--muted);font-weight:600;font-size:13px;letter-spacing:.5px;min-height:1.2em}' +
    '#sgt-card .sgt-c svg{display:block;margin:2px auto 0}' +
    '#sgt-card .sgt-f{font:700 8.5px var(--font-body);fill:#1a1206;cursor:pointer;paint-order:stroke;stroke:rgba(255,255,255,.55);stroke-width:1.6px}' +
    '#sgt-card .sgt-kb .sgt-f{font-size:10px;fill:var(--text);stroke:none}' +
    '#sgt-card .sgt-bar{display:flex;gap:10px 14px;align-items:center;flex-wrap:wrap;margin-top:12px;padding:10px 12px;border-radius:12px;background:var(--card2)}' +
    '#sgt-card .sgt-tick{display:inline-flex;align-items:center;gap:9px;background:none;border:0;color:var(--text);font:600 16px var(--font-body);cursor:pointer;padding:4px 2px;min-height:var(--h-ctl)}' +
    '#sgt-card .sgt-box{width:24px;height:24px;border-radius:6px;border:2px solid var(--muted);display:inline-flex;align-items:center;justify-content:center;font-weight:800;font-size:16px;line-height:1}' +
    '#sgt-card .sgt-tick.on .sgt-box{background:var(--accent);border-color:var(--accent);color:#1a1206}' +
    '#sgt-card .sgt-st{color:var(--muted);font-size:14px}' +
    '#sgt-card .sgt-bar:empty{display:none}' +
    '#sgt-card .sgt-load{margin-left:auto;display:flex;align-items:center;gap:8px;color:var(--muted);font-size:14px}' +
    '#sgt-card .sgt-load select{max-width:260px}' +
    '#sgt-card .sgt-pnsel{font-family:var(--font-display);font-size:26px;letter-spacing:.5px;line-height:1.1;color:var(--accent-ink);background:transparent;border:0;border-bottom:2px dashed var(--accent-line);padding:0 22px 0 0;cursor:pointer;' +
      'appearance:none;-webkit-appearance:none;background-image:linear-gradient(45deg,transparent 50%,currentColor 50%),linear-gradient(135deg,currentColor 50%,transparent 50%);background-position:right 8px center,right 2px center;background-size:6px 6px;background-repeat:no-repeat}' +
    '#sgt-card .sgt-pnsel option{font-family:var(--font-body);font-size:15px;color:var(--text);background:var(--card)}' +
    '#sgt-card .sgt-vn{display:flex;flex-direction:column;gap:5px;margin:6px 0 4px}' +
    '#sgt-card .sgt-vt{display:flex;align-items:baseline;justify-content:space-between;gap:8px;border-left:6px solid var(--vc);background:var(--card);border-radius:6px;padding:5px 9px;transition:background .1s}' +
    '#sgt-card .sgt-vt b{font-size:22px;font-family:var(--font-condensed)}' +
    '#sgt-card .sgt-vt small{color:var(--muted);font-size:13px;font-weight:600}' +
    '#sgt-card .sgt-vt.hit{background:var(--vc);color:#1a1206}#sgt-card .sgt-vt.hit small{color:#1a1206}' +
    '#sgt-card .sgt-vread{margin-top:10px;font-size:16px;min-height:1.5em}' +
    '#sgt-card .sgt-ok{color:var(--ok, #5ad17a);font-weight:700}#sgt-card .sgt-no{color:var(--warn);font-weight:700}' +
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
  var loaded = '';     // a saved song opened from the picker ('' = the song playing now)
  var play = null;     // this play of the song on Spotify: {id, start, last, ms, skip, done}
  var sing = null;     // the Voice test running: {off, chord, cf, ch, all, ah, note}

  var INSTS = ['keys', 'guitar', 'bass', 'voice'];
  function inst() { var v = App.store.get('sgt.inst', 'keys'); return INSTS.indexOf(v) > 0 ? v : 'keys'; }
  // LOOP SPEED (2.6.9, Matt: "slow down playback loops"): sgt.speed 1 | 0.75 | 0.5 of the song's tempo
  var SPEEDS = [1, 0.75, 0.5];
  function speed() { var v = +App.store.get('sgt.speed', 1); return SPEEDS.indexOf(v) >= 0 ? v : 1; }
  function setSpeed(v) { App.store.set('sgt.speed', SPEEDS.indexOf(+v) >= 0 ? +v : 1); sig = ''; paint(); }
  function setInst(v) { App.store.set('sgt.inst', INSTS.indexOf(v) > 0 ? v : 'keys'); if (inst() !== 'voice') singStop(); sig = ''; paint(); }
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
  function fingersFor(kind, c, frets, id) {
    id = id || songId();
    var auto = autoFingers(kind, c, frets || []), m = fingMap(), own = m[id] && m[id][kind] && m[id][kind][c.code];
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
    return '<text class="sgt-f" data-fi="' + i + '" x="' + x + '" y="' + y + '" text-anchor="middle" dy=".35em">' + f + '</text>';
  }

  // ---- the three chord pictures
  function keysSvg(c) {
    var W = 8.4, sf = showFingers(), H = sf ? 68 : 54, s = '<svg class="sgt-kb" width="' + Math.round(118 * BIG) + '" height="' + Math.round(H * BIG) + '" viewBox="0 0 118 ' + H + '">', on = {}, ord = [];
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
    var w = sx * 2 + gap * (n - 1), s = '<svg class="sgt-fb" width="' + Math.round(w * BIG) + '" height="' + Math.round(66 * BIG) + '" viewBox="0 0 ' + w + ' 66">';
    for (var f = 0; f <= FR; f++) s += '<line x1="' + sx + '" x2="' + (sx + gap * (n - 1)) + '" y1="' + (top + f * fh) + '" y2="' + (top + f * fh) + '" stroke="var(--muted)" stroke-width="' + (f === 0 && start === 1 ? 3 : 1) + '"/>';
    // the neck's own inlay dots (3 5 7 9, two at 12, again from 15), faint white behind the fingers
    var mid = sx + gap * (n - 1) / 2;
    for (var r = 0; r < FR; r++) {
      var af = start + r, rel = af % 12, iy = top + (r + 0.5) * fh, ink = '<circle r="3.2" fill="#fff" fill-opacity=".22" class="sgt-inlay" cy="' + iy + '" cx="';
      if (rel === 3 || rel === 5 || rel === 7 || rel === 9) s += ink + mid + '"/>';
      else if (rel === 0 && af > 0) s += ink + (mid - gap) + '"/>' + ink + (mid + gap) + '"/>';
    }
    for (var i = 0; i < n; i++) {
      var x = sx + gap * i;
      s += '<line x1="' + x + '" x2="' + x + '" y1="' + top + '" y2="' + (top + FR * fh) + '" stroke="var(--muted)" stroke-width="1"/>';
      if (frets[i] < 0) s += '<text x="' + x + '" y="10" font-size="12" font-weight="700" text-anchor="middle" fill="var(--muted)">×</text>';
      else if (frets[i] === 0) s += '<circle cx="' + x + '" cy="6" r="3" fill="none" stroke="' + color(midis[i]) + '" stroke-width="1.5"/>';
      else {
        var cy = top + (frets[i] - start + 0.5) * fh;
        s += '<circle cx="' + x + '" cy="' + cy + '" r="5.6" fill="' + color(midis[i]) + '" stroke="#fff" stroke-width="1"/>';
        if (sf && fingers[i]) s += fnum(x, cy, fingers[i], i);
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
  // voice: the three chord notes to sing, low to high (any octave counts), in the key colors
  function voicePic(c) {
    var k = cur && cur.key, fl = k ? flats(k.pc, k.mode) : false, deg = ['Root', '3rd', '5th'];
    return '<div class="sgt-vn">' + QUAL[c.q].map(function (iv, i) {
      var pc = mod12(c.root + iv), nm = Theory.pcName(pc, fl);
      return '<span class="sgt-vt" data-pc="' + pc + '" style="--vc:' + color(60 + pc) + '"><b>' + esc(nm) + '</b><small>' + deg[i] + '</small></span>';
    }).join('') + '</div>';
  }
  function pic(c) { var k = inst(); return k === 'guitar' ? guitarSvg(c) : k === 'bass' ? bassSvg(c) : k === 'voice' ? voicePic(c) : keysSvg(c); }

  // ---- what to show
  // ---- the song files (sgt.songs), the ticked songs (sgt.keep), own part names (sgt.names)
  function obj(k) { var m = App.store.get(k, {}); return m && typeof m === 'object' && !Array.isArray(m) ? m : {}; }
  function files() { return obj('sgt.songs'); }
  function kept(id) { return !!obj('sgt.keep')[id]; }
  function ownNames(id) { var m = obj('sgt.names')[id]; return m && typeof m === 'object' ? m : {}; }
  function data() {
    var np = App.nowPlaying, st = np && np.supported && np.supported() ? np.state() : null;
    var playing = st && st.on && np.chordList ? np.chordList() : null;
    if (loaded && !(playing && playing.id === loaded)) {
      var f = files()[loaded];
      if (f && Array.isArray(f.list)) {
        var fa = analyze(f.list, { end: f.end, key: f.key, bpm: f.bpm || 0, names: ownNames(f.id) });
        return { why: fa.events.length ? 'chart' : 'few', loaded: true, file: f, cl: { id: f.id, title: f.title, artist: f.artist, end: f.end, list: f.list, bpm: f.bpm || 0 }, key: f.key || null, a: fa, chords: false };
      }
      loaded = '';
    }
    if (!np || !np.supported || !np.supported()) return { why: 'unsupported' };
    if (!st.on) return { why: 'off' };
    var cl = playing;
    if (!cl) return { why: 'nosong' };
    var file = files()[cl.id] || null;
    if (st.listen === false) return { why: 'old', cl: cl, file: file };
    var k = np.songKey();
    if (!st.chords && !st.modes) return { why: 'notlistening', cl: cl, key: k, file: file };
    // a saved song: what this play has not heard yet comes from the file
    var list = cl.list;
    if (file && Array.isArray(file.list) && file.list.length) {
      var heardTo = list.length ? list[list.length - 1][0] : -1;
      list = list.concat(file.list.filter(function (q) { return q[0] > heardTo + 20; }));
    }
    var a = analyze(list, { end: cl.end, key: k, bpm: cl.bpm || (file && file.bpm) || 0, names: ownNames(cl.id) });
    if (a.events.length < 3) return { why: 'few', cl: cl, key: k, a: a, file: file };
    return { why: 'chart', cl: cl, key: k, a: a, chords: st.chords, file: file };
  }
  function mount(root) {
    if (!root || document.getElementById('sgt-card')) return;
    App.injectCSS('songtutor', CSS);
    var el = document.createElement('div');
    el.className = 'card'; el.id = 'sgt-card';
    el.innerHTML = '<div class="sgt-top"><div><div class="sgt-lab">Song tutorial</div><div class="sgt-song" id="sgt-song">The song on Spotify, as a chord chart</div>' +
      '<div class="sgt-sub" id="sgt-sub"></div></div><button type="button" class="sgt-key key-link" data-keylink id="sgt-key" hidden></button></div>' +
      '<div class="sgt-bar" id="sgt-bar"></div><div id="sgt-body"></div>';
    root.insertBefore(el, root.firstChild);
    ui = { card: el, song: el.querySelector('#sgt-song'), sub: el.querySelector('#sgt-sub'), key: el.querySelector('#sgt-key'), bar: el.querySelector('#sgt-bar'), body: el.querySelector('#sgt-body') };
    el.addEventListener('click', onClick);
    el.addEventListener('change', onChange);
    // a full play of a ticked song is saved wherever the app is (every 2 s, cheap)
    setInterval(track, 2000);
    tidyCharts();
    App.on('chord:active', function () { paintLive(); tell(); });
    ['np:state', 'np:key', 'fb:set', 'fb:scale'].forEach(function (e) { App.on(e, function () { if (visible()) paint(); }); });
    App.on('transport:claim', function (d) { if (d && d.owner !== 'songs-tutor') stop(); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) { stop(); singStop(); } });
    timer = setInterval(function () { if (visible()) paint(); }, 1500);
    paint();
  }
  function visible() { return !!ui && App.active === 'songs' && !document.hidden; }

  function paint() {
    if (!ui) return;
    var d = data(); cur = d;
    var k = d.key, cl = d.cl;
    var s = [d.why, cl ? cl.id + '|' + cl.list.length + '|' + (cl.list.length ? cl.list[cl.list.length - 1].join(':') : '') : '', k ? k.name : '', inst(), d.chords ? 1 : 0, loopSt ? loopSt.part : -1, showFingers() ? 1 : 0,
      speed(), loaded, d.file ? d.file.u + ':' + d.file.passes : '', cl && kept(cl.id) ? 1 : 0, Object.keys(files()).length, JSON.stringify(cl ? ownNames(cl.id) : {}), sing ? 1 : 0].join('/');
    if (s === sig) { paintLive(); tell(); return; }
    sig = s;
    ui.bar.innerHTML = barHtml(d);
    ui.song.textContent = cl ? cl.title : 'The song on Spotify, as a chord chart';
    ui.key.hidden = !k;
    if (k) ui.key.innerHTML = '<span class="sgt-lab">Key</span><b>' + esc(k.name) + '</b>';
    var sub = '';
    if (cl) sub = (cl.artist ? cl.artist + ' · ' : '') + (d.loaded ? 'saved song' : d.a && d.a.events.length ? (cl.end && d.a.heard >= cl.end - 15 ? 'whole song' : 'chords for ' + mmss(d.a.heard) + (cl.end ? ' of ' + mmss(cl.end) : '') + ' so far') : 'no chords yet');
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
    tell();
  }
  function chartHtml(d) {
    var a = d.a, k = d.key, h = '<div class="sgt-tools"><div class="seg" role="group" aria-label="Chord pictures for">';
    [['keys', 'Keys'], ['guitar', 'Guitar'], ['bass', 'Bass'], ['voice', 'Voice']].forEach(function (x) {
      h += '<button type="button" data-sgt="inst" data-v="' + x[0] + '" aria-pressed="' + (inst() === x[0]) + '"' + (inst() === x[0] ? ' class="active"' : '') + '>' + x[1] + '</button>';
    });
    h += '</div>';
    if (inst() === 'voice') h += singTools(d);
    else h += '<button type="button" class="chip" data-sgt="showf" aria-pressed="' + showFingers() + '">Fingers ' + (showFingers() ? 'on' : 'off') + '</button>' +
      (showFingers() ? '<span class="sgt-sub">Tap a finger number to change it.</span>' : '') +
      (ownFingers() ? '<button type="button" class="btn sm" data-sgt="resetf">Reset my fingers</button>' : '');
    h += '<span class="sgt-spd"><span class="sgt-sub">Loop speed</span><span class="seg" role="group" aria-label="Loop speed">';
    SPEEDS.slice().reverse().forEach(function (v) {
      var on = speed() === v;
      h += '<button type="button" data-sgt="speed" data-v="' + v + '" aria-pressed="' + on + '"' + (on ? ' class="active"' : '') + '>' + Math.round(v * 100) + ' %</button>';
    });
    h += '</span>' + (a.bpm ? '<span class="sgt-sub">' + Math.round(a.bpm * speed()) + ' bpm</span>' : '') + '</span>';
    h += '</div>' + (inst() === 'voice' ? '<div class="sgt-vread" id="sgt-vread" aria-live="polite">' + singText() + '</div>' : '');
    a.parts.forEach(function (p, pi) {
      var looping = loopSt && loopSt.part === pi;
      h += '<div class="sgt-part" data-part="' + pi + '"><div class="sgt-ph">' + nameSel(p, pi) +
        '<span class="sgt-pm">plays ' + (p.times === 1 ? 'once' : p.times + ' times') + ' · first at ' + mmss(p.first) + '</span>' +
        '<span class="sgt-pb"><button type="button" class="btn sm' + (looping ? ' primary' : '') + '" data-sgt="loop" data-part="' + pi + '">' + (looping ? '■ Stop' : '▶ Loop this part') + '</button></span></div><div class="sgt-row">';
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
      ' I, IV, V = where the chord sits in the key. Verse, Chorus and Bridge are soundLAB’s best guess from where the parts sit: tap a name to change it.</div>';
    return h;
  }

  // which part + chord a song time is, by TIME (2.6.9): the phrase that holds t, then the chord of
  // its part that starts at or before t's place in it (a part's chords are the winners of all its
  // plays, so they line up with the bar grid, not with this play's own events). Next = the part's
  // next chord, or the first chord of the next phrase's part.
  function partOf(a, ph) { var pi = -1; if (ph && ph.name) a.parts.forEach(function (p, j) { if (p.name === ph.name) pi = j; }); return pi; }
  function locate(t) {
    var a = cur && cur.a; if (!a || t == null) return null;
    var i, at = -1;
    for (i = 0; i < a.phrases.length; i++) { if (a.phrases[i].t <= t + 0.15) at = i; else break; }
    if (at < 0) return null;
    var ph = a.phrases[at], pi = partOf(a, ph);
    if (pi < 0 || t > ph.t + ph.len + 0.5) return { p: -1, c: -1, ph: at, np: -1, nc: -1 };
    var ch = a.parts[pi].chords, len = a.parts[pi].len || ph.len, off = (t + 0.15 - ph.t) % (len > 0 ? len : 1e9), c = 0;
    for (i = 0; i < ch.length; i++) if (ch[i].o <= off) c = i;
    var np = pi, nc = c + 1;
    if (nc >= ch.length) { np = partOf(a, a.phrases[at + 1]); nc = 0; }
    return { p: pi, c: c, ph: at, np: np, nc: np >= 0 ? nc : -1 };
  }
  function orderIndex(phIdx) {
    var a = cur.a, n = 0, at = -1;
    if (!a.phrases[phIdx] || !a.phrases[phIdx].name) return -1;
    phIdx = a.phrases.slice(0, phIdx).filter(function (ph) { return ph.name; }).length;   // links are not in the order
    for (var i = 0; i < a.order.length; i++) { if (phIdx >= n && phIdx < n + (a.order[i].n || a.order[i].times)) { at = i; break; } n += a.order[i].n || a.order[i].times; }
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
        if (at && at.p >= 0) { p = at.p; c = at.c; o = orderIndex(at.ph); np = at.np; nc = at.nc; }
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
    else if (what === 'speed') setSpeed(b.getAttribute('data-v'));
    else if (what === 'loop') { if (loopSt && loopSt.part === pi) stop(); else loop(pi); }
    else if (what === 'keep') setKeep(!(cur && cur.cl && kept(cur.cl.id)));
    else if (what === 'now') { loaded = ''; sig = ''; paint(); }
    else if (what === 'chart') openChart(cur && cur.file);
    else if (what === 'sing') { if (sing) singStop(); else singStart(); }
  }
  function onChange(e) {
    var t = e.target;
    if (t.id === 'sgt-load') { stop(); singStop(); loaded = t.value || ''; sig = ''; paint(); return; }
    if (t.classList.contains('sgt-pnsel') && cur && cur.cl) {
      var p = cur.a.parts[+t.getAttribute('data-part')]; if (!p) return;
      var m = obj('sgt.names'), id = cur.cl.id;
      m[id] = m[id] || {};
      if (t.value === p.guess) delete m[id][p.key]; else m[id][p.key] = t.value;
      if (!Object.keys(m[id]).length) delete m[id];
      App.store.set('sgt.names', m);
      if (files()[id]) chartFor(files()[id]);
      sig = ''; paint();
    }
  }

  // ---- the bar at the top: Save this song (the tick) + Saved songs (load one)
  function barHtml(d) {
    var all = files(), ids = Object.keys(all).sort(function (x, y) { return String(all[x].title).localeCompare(String(all[y].title)); });
    var h = '', cl = d.cl, f = d.file;
    if (cl && !d.loaded) {
      var on = kept(cl.id);
      h += '<button type="button" class="sgt-tick' + (on ? ' on' : '') + '" data-sgt="keep" aria-pressed="' + on + '"><span class="sgt-box" aria-hidden="true">' + (on ? '✓' : '') + '</span>Save this song</button>';
      h += '<span class="sgt-st">' + (!on ? (f ? 'Not updating. Tick it to keep the saved chart growing.' : 'Not saved. Tick it to save this song.') :
        !f ? 'Saves when you have played it all the way through.' :
        'Saved · ' + f.passes + ' full play' + (f.passes === 1 ? '' : 's') + (f.match != null ? ' · the last play matched ' + f.match + ' % of the saved chart' : '')) + '</span>';
    } else if (d.loaded) {
      h += '<span class="sgt-st">Saved song · ' + f.passes + ' full play' + (f.passes === 1 ? '' : 's') + '</span><button type="button" class="btn sm" data-sgt="now">Back to the song playing now</button>';
    }
    if (f && f.id) h += '<button type="button" class="btn sm" data-sgt="chart" title="This song on Keys > Charts, part by part">Open in Charts</button>';
    if (ids.length) {
      h += '<label class="sgt-load">Saved songs <select id="sgt-load"><option value="">' + (d.loaded ? 'The song playing now' : 'Open a saved song…') + '</option>' +
        ids.map(function (id) { return '<option value="' + esc(id) + '"' + (id === loaded ? ' selected' : '') + '>' + esc(all[id].title + (all[id].artist ? ' – ' + all[id].artist : '')) + '</option>'; }).join('') + '</select></label>';
    }
    return h;
  }
  var NAMES = ['Intro', 'Verse', 'Pre-chorus', 'Chorus', 'Bridge', 'Solo', 'Interlude', 'Ending'];
  function nameSel(p, pi) {
    var opts = NAMES.slice(); if (opts.indexOf(p.guess) < 0) opts.unshift(p.guess); if (opts.indexOf(p.name) < 0) opts.unshift(p.name);
    return '<select class="sgt-pnsel" data-part="' + pi + '" aria-label="Name of this part">' + opts.map(function (n) {
      return '<option' + (n === p.name ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') + '</select>';
  }
  function setKeep(on) {
    if (!cur || !cur.cl || cur.loaded) return;
    var m = obj('sgt.keep'); if (on) m[cur.cl.id] = 1; else delete m[cur.cl.id];
    App.store.set('sgt.keep', m);
    sig = ''; paint();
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
    // the part's chords on the song's bar grid (analyze snapped them to half bars at the song's tempo),
    // struck again every bar so a long chord does not fade out; the speed is read at every chord, so
    // a change takes effect at once without a restart
    var bar = cur.a.bpm > 0 ? 240 / cur.a.bpm : (cur.a.unit > 0 ? cur.a.unit : 2);
    loopSt = { part: pi, i: 0, at: ctx.currentTime + 0.12, bar: bar, seq: p.chords.map(function (c) { return { c: c, d: Math.max(0.2, Math.min(16, c.d || 2)) }; }), shown: [] };
    sig = ''; paint();
    tick(); loopSt.timer = setInterval(tick, 25);
  }
  function tick() {
    var L = loopSt; if (!L) return;
    var ctx = App.getAudio(), now = ctx.currentTime;
    if (L.at < now - 0.05) L.at = now + 0.02;               // catch up after a stall: never schedule in the past
    while (L.at < now + 0.12) {
      var it = L.seq[L.i % L.seq.length], nxt = L.seq[(L.i + 1) % L.seq.length], ci = L.i % L.seq.length;
      var sp = speed(), d = it.d / sp, n = Math.max(1, Math.round(it.d / L.bar));
      for (var h = 0; h < n; h++) voice(it.c, L.at - now + h * d / n, d / n);
      (function (ci, c, n, delay) {
        L.shown.push(setTimeout(function () {
          if (loopSt !== L || !ui) return;
          ui.body.querySelectorAll('.sgt-c.loop').forEach(function (e) { e.classList.remove('loop'); });
          mark('.sgt-c[data-p="' + L.part + '"][data-c="' + ci + '"]', 'loop', true);
          if (App.midi && App.midi.guide) App.midi.guide(tonesMidi(c).map(function (m) { return m + 12; }), n === c ? [] : tonesMidi(n).map(function (m) { return m + 12; }));
        }, Math.max(0, delay * 1000)));
      })(ci, it.c, nxt.c, L.at - now);
      L.at += d; L.i++;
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
  // for the master transport (js/songs.js hands it on as the Songs page's transport): the part
  // that loops now, or the part Play would loop (the one playing in the song now, else the first);
  // null while no chart shows
  function loopTarget() {
    var a = cur && cur.why === 'chart' ? cur.a : null;
    if (!a || !a.parts || !a.parts.length) return null;
    var pi = loopSt ? loopSt.part : (live && live.p >= 0 && a.parts[live.p] ? live.p : 0);
    return a.parts[pi] ? { on: !!loopSt, part: pi, name: a.parts[pi].name || '' } : null;
  }
  // 'sgt:target' = that answer changed (a loop started or stopped, another part plays in the song, a
  // chart came or went): the Songs page listens and tells the master transport
  var told = '';
  function tell() {
    var t = loopTarget(), k = t ? (t.on ? 'on' : 'off') + ':' + t.part + ':' + t.name : '';
    if (k === told) return;
    told = k;
    App.emit('sgt:target', t);
  }

  // ---------------------------------------------------------------- saving a full play
  // follows the song position (App.nowPlaying.chordList().pos) on every page: a play that began in
  // the first 20 s, never jumped ahead and reached the last 12 s is a FULL play; a ticked song's
  // full play goes into its file (vote: checked against what was saved) and its chart
  function track() {
    var np = App.nowPlaying; if (!np || !np.chordList) return;
    var cl = np.chordList(); if (!cl || cl.pos == null) return;
    var now = Date.now();
    if (!play || play.id !== cl.id || cl.pos < play.last - 5) play = { id: cl.id, start: cl.pos, last: cl.pos, ms: now, skip: false, done: false };
    if (cl.pos - play.last > (now - play.ms) / 1000 + 10) play.skip = true;      // jumped ahead
    play.last = cl.pos; play.ms = now;
    if (!play.done && !play.skip && play.start <= 20 && cl.end > 30 && cl.pos >= cl.end - 12) {
      play.done = true;
      if (kept(cl.id)) commit(cl);
    }
  }
  function commit(cl) {
    if (!cl || !cl.id || !cl.list || cl.list.length < 3) return null;
    var k = App.nowPlaying && App.nowPlaying.songKey ? App.nowPlaying.songKey() : null;
    var all = files(), f = vote(all[cl.id] || null, { id: cl.id, title: cl.title, artist: cl.artist, end: cl.end, list: cl.list, bpm: cl.bpm || 0,
      key: k ? { pc: k.pc, mode: k.mode, name: k.name } : null, u: Date.now() });
    all[cl.id] = f;
    App.store.set('sgt.songs', all);
    chartFor(f);
    if (App.toast) App.toast('Saved “' + f.title + '”: ' + f.passes + ' full play' + (f.passes === 1 ? '' : 's') + (f.match != null ? ', this play matched ' + f.match + ' %' : '') + '. In Keys › Charts too.', 4000);
    sig = ''; if (visible()) paint();
    return f;
  }
  function hash(str) { var h = 0x811c9dc5; for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h.toString(36); }
  // the song's ONE chart in Keys > Charts: every part in song form, one keyboard per chord
  function chartFor(f) {
    var a = analyze(f.list, { end: f.end, key: f.key, bpm: f.bpm || 0, names: ownNames(f.id) });
    var cards = [];
    a.parts.forEach(function (p) {
      p.chords.forEach(function (c, i) {
        var fg = fingersFor('keys', c, null, f.id);
        cards.push({ id: 'k' + cards.length, name: cname(c, f.key), hand: 'R', kind: 'chord', text: c.roman || '', part: p.name, times: p.times || 1,
          notes: tonesMidi(c).map(function (m, j) { return { m: m, f: fg[j] || 0 }; }) });
      });
    });
    if (!cards.length) return null;
    var chart = { v: 1, id: 'song-' + hash(f.id), song: f.id, title: f.title + (f.artist ? ' – ' + f.artist : ''), lo: 48, oct: 2, cards: cards,
      order: a.order.map(function (o) { return { name: o.name, times: o.times }; }), key: f.key && f.key.name ? String(f.key.name) : '' };
    var all = App.store.get('cc.charts', []); all = Array.isArray(all) ? all : [];
    all = all.filter(function (c) { return !(c && (c.id === chart.id || c.song === f.id)); });
    all.push(chart);
    App.store.set('cc.charts', tidy(all, files()));
    App.emit('charts:synced', { from: 'song' });
    return chart;
  }
  // Keys > Charts with this song's chart open (made now if the song file has none yet)
  function openChart(f) {
    if (!f || !f.id) return false;
    var id = 'song-' + hash(f.id), all = App.store.get('cc.charts', []);
    if (!(Array.isArray(all) && all.some(function (c) { return c && c.id === id; })) && !chartFor(f)) return false;
    stop(); singStop();
    App.store.set('cc.active', id);
    App.emit('charts:synced', { from: 'open' });
    App.switchTo('chart');
    return true;
  }
  function tidyCharts() {
    var all = App.store.get('cc.charts', null); if (!Array.isArray(all)) return;
    var t = tidy(all, files());
    if (JSON.stringify(t) !== JSON.stringify(all)) { App.store.set('cc.charts', t); App.emit('charts:synced', { from: 'tidy' }); }
  }

  // ---------------------------------------------------------------- Voice: sing the chord notes
  // the SAME input + pitch engine as the Voice page (SLVocal.listen); a frame counts when it is
  // a clear voiced note, and it is ON when its note is one of the chord's three notes (any octave)
  // within 40 cents. Needs the song playing with Active chords on (the chord playing now).
  var ON_CENTS = 40;
  function singTools(d) {
    var can = d && !d.loaded && d.chords;
    return '<button type="button" class="btn sm' + (sing ? ' primary' : '') + '" data-sgt="sing"' + (can || sing ? '' : ' disabled') + '>' + (sing ? '■ Stop singing' : '🎤 Sing the chord notes') + '</button>' +
      '<span class="sgt-sub">' + (d && d.loaded ? 'Play the song on Spotify to sing along.' : !(d && d.chords) ? 'Needs Active chords on.' : 'Sing any note of the chord playing now, in any octave.') + '</span>';
  }
  function pct(a, b) { return b ? Math.round(a / b * 100) : 0; }
  function singText() {
    if (!sing) {
      var best = cur && cur.cl ? obj('sgt.vbest')[cur.cl.id] : null;
      return sing === null && last ? 'Last try: on the chord notes ' + last + ' % of the time.' + (best != null ? ' Best for this song: ' + best + ' %.' : '') :
        best != null ? 'Best for this song: ' + best + ' % on the chord notes.' : 'Press Sing, then sing along: the note you sing lights up when it is in the chord.';
    }
    var n = sing.note;
    return (n ? 'You: <b>' + esc(n.name) + '</b> ' + (n.cents >= 0 ? '+' : '') + n.cents + '¢ ' + (n.on ? '<span class="sgt-ok">✓ ' + esc(n.deg) + ' of ' + esc(sing.cname || '') + '</span>' : '<span class="sgt-no">✗ not in ' + esc(sing.cname || 'the chord') + '</span>') : 'Listening…') +
      ' · This chord ' + pct(sing.ch, sing.cf) + ' % · Song so far ' + pct(sing.ah, sing.all) + ' %';
  }
  var last = 0;
  function singStart() {
    if (sing || !window.SLVocal || !SLVocal.listen) { if (!window.SLVocal && App.toast) App.toast('The Voice engine is not loaded.'); return; }
    stop();
    sing = { chord: '', cf: 0, ch: 0, all: 0, ah: 0, note: null, ms: 0, song: cur && cur.cl ? cur.cl.id : '' };
    sing.off = SLVocal.listen(onFrame);
    sig = ''; paint();
  }
  function singStop() {
    var S = sing; if (!S) return;
    sing = null;
    try { S.off(); } catch (e) { /* ok */ }
    if (S.all >= 20) {
      last = pct(S.ah, S.all);
      var b = obj('sgt.vbest'); if (S.song && !(b[S.song] >= last)) { b[S.song] = last; App.store.set('sgt.vbest', b); }
    }
    if (ui) { sig = ''; paint(); }
  }
  function onFrame(f) {
    var S = sing; if (!S || !App.activeChords) return;
    if (!(isFinite(f.midi) && f.clarity >= 0.8 && f.rms > 0.004)) return;
    var st = App.activeChords.state(), c = st.now, pcs = st.pcs || [];
    if (!c || !pcs.length) return;
    var code = st.name || '';
    if (code !== S.chord) { S.chord = code; S.cname = st.name; S.cf = 0; S.ch = 0; }
    var r = Math.round(f.midi), cents = Math.round((f.midi - r) * 100), pc = mod12(r), at = pcs.indexOf(pc);
    var on = at >= 0 && Math.abs(cents) <= ON_CENTS;
    S.cf++; S.all++; if (on) { S.ch++; S.ah++; }
    var k = cur && cur.key, fl = k ? flats(k.pc, k.mode) : false;
    S.note = { name: Theory.pcName(pc, fl) + (Math.floor(r / 12) - 1), cents: cents, on: on, deg: ['root', '3rd', '5th'][at] || '' , pc: pc };
    var now = Date.now();
    if (now - S.ms > 120 && ui) {
      S.ms = now;
      var el = ui.body.querySelector('#sgt-vread'); if (el) el.innerHTML = singText();
      ui.body.querySelectorAll('.sgt-vt.hit').forEach(function (e) { e.classList.remove('hit'); });
      if (on) ui.body.querySelectorAll('.sgt-c.now .sgt-vt[data-pc="' + pc + '"]').forEach(function (e) { e.classList.add('hit'); });
    }
  }

  App.songTutor = {
    mount: mount, hide: function () { stop(); singStop(); }, stop: stop, loop: loop, loopTarget: loopTarget, commit: commit, track: track, sing: singStart,
    load: function (id) { loaded = id || ''; sig = ''; paint(); }, paint: function () { sig = ''; paint(); },
    state: function () { return { data: cur, loop: loopSt ? { part: loopSt.part, i: loopSt.i } : null, inst: inst(), live: live, loaded: loaded, play: play,
      sing: sing ? { all: sing.all, on: sing.ah, chord: sing.chord, cf: sing.cf, ch: sing.ch, note: sing.note } : null, last: last }; }
  };
  window.SLSongTutor = { analyze: analyze, events: events, roman: roman, vote: vote, tidy: tidy, api: App.songTutor };
})();
