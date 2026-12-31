/* WHAT THE SOUND LOOKS LIKE (3.1; window.SLModxLook; docs/MODX-WAVE.md; suite modxlook)
 *
 * The arithmetic behind the pictures of the MODX Wave page (js/modxwave.js), a port of the MODX Wave app's own.
 * Pure: no DOM, no App, no clock of its own (every call gets the time), so suite modxlook runs it in Node.
 *
 *   PULLS     the eight things a hand can pull on the picture: which control, its words, where it holds the wave.
 *   look()    ONE LOOK AT THE SOUND, about 30 a second: is it quiet, how long is one wave (the sound compared with
 *             itself), that one wave averaged over up to eight in a row, its overtones, how loud the last 4 seconds
 *             were (200 slots of 20 ms), how bright.
 *   stage()   THE PICTURE THAT MOVES: the wave is kept as its ingredients (ground note + 39 overtones) and those
 *             glide from one look to the next, so the line bends and never jumps. While nothing sounds the settings
 *             bend the last wave that was heard (gains()); as soon as something sounds the real wave takes over.
 *   RAWS      the ten plain waves a synthesizer starts from (the MODX's own wave numbers).
 */
(function (root, make) {
  'use strict';
  var api = make();
  if (typeof module === 'object' && module.exports) { module.exports = api; return; }
  root.SLModxLook = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var N = 4096, CYCLE = 256, HARM = 24, HIST = 200, NH = 40, LAYERS = 5, NB = 100, FRONT = 256, TAU = 2 * Math.PI;

  // at = where the control holds the wave (0-1 of its width), 0 = it belongs to the note picture. The order is fixed:
  // Cutoff, Resonance, Release, Reverb, Low, Filter depth, Attack, Variation (gains() and the note picture count on it).
  var PULLS = [
    { id: 'cutoff', name: 'brightness', low: 'dark', high: 'bright', less: 'darker', more: 'brighter', at: 0.57 },
    { id: 'resonance', name: 'edge', low: 'smooth', high: 'sharp', less: 'smoother', more: 'sharper', at: 0.73 },
    { id: 'release', name: 'ring-out', low: 'stops short', high: 'rings on', less: 'stops sooner', more: 'rings longer', at: 0 },
    { id: 'reverb', name: 'distance', low: 'dry and close', high: 'far away', less: 'closer', more: 'further away', at: 0 },
    { id: 'low', name: 'weight', low: 'light', high: 'heavy', less: 'lighter', more: 'heavier', at: 0.25 },
    { id: 'filterDepth', name: 'movement', low: 'still', high: 'moving', less: 'calmer', more: 'more movement', at: 0.41 },
    { id: 'attack', name: 'start', low: 'hits hard', high: 'fades in', less: 'hits harder', more: 'fades in softer', at: 0 },
    { id: 'variation', name: 'shimmer', low: 'plain', high: 'shimmering', less: 'plainer', more: 'more shimmer', at: 0.9 }];
  var CUT = 0, RES = 1, REL = 2, REV = 3, LOW = 4, ATT = 6, VAR = 7;
  function wavy(j) { return PULLS[j].at > 0; }
  // a value as -1..1: 0 = nothing added (or the middle, for a control that starts at 0)
  function frac(min, max, v) { var mid = min < 0 ? 0 : (max + min) / 2; return (v - mid) / (max - mid); }

  // ---- the note: swell, hold, let go, room. The settings are offsets on the sound's own shape: more or less, not seconds.
  function noteIn(k) { return 0.03 + 0.24 * (k[ATT] + 1) / 2; }
  function noteOut(k) { return 0.53 + 0.25 * (k[REL] + 1) / 2; }
  function noteFar(k) { return noteOut(k) + 0.03 + 0.17 * (k[REV] + 1) / 2; }
  function noteEnv(t, k) {
    var a = noteIn(k), o = noteOut(k); if (t <= 0 || t >= o) return 0;
    if (t < a) return Math.sin(t / a * Math.PI / 2);
    var body = 1 - 0.2 * Math.min(1, (t - a) / 0.3); if (t < 0.46) return body;
    var u = (t - 0.46) / (o - 0.46); return body * (1 - u) * (1 - u);
  }
  // how the controls change each overtone (only used while nothing sounds)
  function gains(k) {
    var g = new Float32Array(NH + 1), at = 6 * Math.pow(2, k[CUT] * 2.6), h, v, d;
    for (h = 1; h <= NH; h++) {
      v = 1 / Math.sqrt(1 + Math.pow(h / at, 4)); d = Math.log2(h / Math.max(1.6, at));
      v *= 1 + (k[RES] > 0 ? 3.4 * k[RES] : 0.5 * k[RES]) * Math.exp(-d * d / 0.10);
      if (h < 3) v *= Math.max(0.15, 1 + k[LOW] * (h === 1 ? 0.95 : 0.4));
      g[h] = Math.max(1e-4, v);
    }
    return g;
  }

  // ---- a wave as its ingredients: a = the cosine part, b = the sine part of every overtone
  function tone() { return { a: new Float32Array(NH + 1), b: new Float32Array(NH + 1), loud: 0 }; }
  function copy(to, from) { to.a.set(from.a); to.b.set(from.b); to.loud = from.loud; return to; }
  function saw() { var t = tone(), h; t.loud = 1; for (h = 1; h <= NH; h++) t.b[h] = 0.62 / h * Math.exp(-h / 9); return t; }   // before anything was played
  var TABLE = 1024, SINE = new Float32Array(TABLE), i0;
  for (i0 = 0; i0 < TABLE; i0++) SINE[i0] = Math.sin(TAU * i0 / TABLE);
  // the line of one wave over n steps. Tall shapes are eased (^ -0.75), so a pull changes the size a little and the shape a lot.
  // `out` gets the heights (up = positive); the answer is the easing that was used.
  function line(t, n, top, out) {
    var big = 1e-5, i, h, v, at, q, s; top = Math.min(NH, top || NH);
    for (i = 0; i <= n; i++) {
      at = Math.round(i * TABLE / n); v = 0;
      for (h = 1; h <= top; h++) { q = at * h; v += t.a[h] * SINE[q + 256 & 1023] + t.b[h] * SINE[q & 1023]; }
      out[i] = v; s = v < 0 ? -v : v; if (s > big) big = s;
    }
    q = Math.pow(big, -0.75); for (i = 0; i <= n; i++) out[i] *= q;
    return q;
  }

  // ---- the plain waves of a synthesizer (Data List, Waveform List: Syn Lead / Analog, pads and effects)
  function fr(x) { return x - Math.floor(x); }
  var HISS = (function () { var q = 5, out = [], i; for (i = 0; i < 64; i++) { q = (q * 16807) % 2147483647; out.push(q / 1073741823.5 - 1); } return out; })();
  var RAWS = [
    { name: 'Original', no: 0, at: null }, { name: 'Sine', no: 2139, at: function (x) { return Math.sin(TAU * x); } },
    { name: 'Triangle', no: 2138, at: function (x) { return 1 - 4 * Math.abs(fr(x + 0.25) - 0.5); } },
    { name: 'Square', no: 2136, at: function (x) { return fr(x) < 0.5 ? 0.85 : -0.85; } },
    { name: 'Pulse', no: 2134, at: function (x) { var u = fr(x); return u > 0.125 && u < 0.375 ? 1 : -0.6; } },
    { name: 'Saw', no: 2125, at: function (x) { return 1 - 2 * fr(x); } },
    { name: 'Fat saw', no: 2062, at: function (x) { return (3 - 2 * (fr(x) + fr(x + 0.09) + fr(x - 0.09))) / 2.6; } },
    { name: 'Moving', no: 2084, at: function (x) { var u = fr(x); return u < 0.36 ? 0.85 : u < 0.5 ? 0.25 : -0.85; } },
    { name: 'Sync', no: 2111, at: function (x) { return 0.95 - 1.9 * fr(fr(x) * 2.6); } },
    { name: 'Noise', no: 2572, at: function (x) { return HISS[Math.floor(x * 24) & 63]; } }];
  function rawTone(q) {
    if (q.tone) return q.tone;
    var t = tone(), n = 512, h, i, a, b, v, soft; t.loud = 1;
    for (h = 1; h <= NH; h++) {
      a = b = 0; for (i = 0; i < n; i++) { v = q.at((i + 0.5) / n); a += v * Math.cos(TAU * h * (i + 0.5) / n); b += v * Math.sin(TAU * h * (i + 0.5) / n); }
      soft = Math.exp(-h * h / 700) * 1.6 / n; t.a[h] = a * soft; t.b[h] = b * soft;
    }
    return q.tone = t;
  }

  // ---- a fast Fourier transform of 4096 points, in place
  var COS = new Float64Array(N / 2), SIN = new Float64Array(N / 2), TURN = new Uint16Array(N), HANN = new Float32Array(N), COS1 = new Float32Array(CYCLE);
  (function () {
    var i, j = 0, bit;
    for (i = 0; i < N / 2; i++) { COS[i] = Math.cos(TAU * i / N); SIN[i] = -Math.sin(TAU * i / N); }
    for (i = 1; i < N; i++) { bit = N >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; TURN[i] = j; }
    for (i = 0; i < N; i++) HANN[i] = 0.5 - 0.5 * Math.cos(TAU * i / N);
    for (i = 0; i < CYCLE; i++) COS1[i] = Math.cos(TAU * i / CYCLE);
  })();
  function fft(re, im) {
    var i, j, k, len, half, step, a, b, c, s, x, y;
    for (i = 1; i < N; i++) { j = TURN[i]; if (i < j) { x = re[i]; re[i] = re[j]; re[j] = x; x = im[i]; im[i] = im[j]; im[j] = x; } }
    for (len = 2; len <= N; len <<= 1) {
      half = len >> 1; step = N / len;
      for (i = 0; i < N; i += len) for (k = 0; k < half; k++) {
        a = i + k; b = a + half; c = COS[k * step]; s = SIN[k * step];
        x = re[b] * c - im[b] * s; y = re[b] * s + im[b] * c;
        re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
      }
    }
  }
  var winAc = null;
  function windowAc() {
    if (winAc) return winAc;
    var a = new Float32Array(HANN), b = new Float32Array(N), i; fft(a, b);
    for (i = 0; i < N; i++) { a[i] = a[i] * a[i] + b[i] * b[i]; b[i] = 0; }
    fft(a, b); return winAc = a;
  }
  var NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  // Yamaha's octave names, as on the MODX: middle C = C3
  function noteName(n) { return NAMES[(n % 12 + 12) % 12] + (Math.floor(n / 12) - 2); }

  // ---- ONE LOOK. The caller fills l and r with the newest 4096 samples, then take(rate, now, fresh): fresh = how many
  // of them are new since the look before (what the 20 ms slots of the last four seconds are counted with).
  function look() {
    var l = new Float32Array(N), r = new Float32Array(N), re = new Float32Array(N), im = new Float32Array(N);
    var pr = new Float32Array(N), pi = new Float32Array(N), one = new Float32Array(CYCLE), ca = new Float32Array(HARM + 1), cb = new Float32Array(HARM + 1);
    var L = {
      l: l, r: r, rate: 44100, at: 0, peakL: 0, peakR: 0, quiet: true, clip: false, pitch: '', slots: 0, history: new Float32Array(HIST),
      hasCycle: false, seen: false, period: 0, sure: 0, ringAt: 0, trail: [],
      cycle: new Float32Array(CYCLE), bass: new Float32Array(CYCLE), soft: new Float32Array(CYCLE), ring: new Float32Array(CYCLE), harm: new Float32Array(HARM + 1)
    };
    var slotPeak = 0, slotN = 0, clipAt = -1e9, pitchAt = -1e9;

    function slot(v) { L.history.copyWithin(0, 1); L.history[HIST - 1] = v; L.slots++; }
    function feed(fresh) {
      var per = Math.round(L.rate / 50), i, v, gap = Math.min(per * HIST, fresh - N);
      if (gap > 0) { slotN += gap; while (slotN >= per) { slot(L.history[HIST - 1]); slotN -= per; } fresh = N; }   // the page was busy for a moment: hold what was
      for (i = N - fresh; i < N; i++) {
        v = Math.max(l[i] < 0 ? -l[i] : l[i], r[i] < 0 ? -r[i] : r[i]); if (v > slotPeak) slotPeak = v;
        if (++slotN >= per) { slot(slotPeak); slotPeak = 0; slotN = 0; }
      }
    }
    // nothing listens any more: no frozen picture of the last note
    L.forget = function () {
      l.fill(0); r.fill(0); L.history.fill(0); L.slots += HIST; slotPeak = slotN = 0;
      L.peakL = L.peakR = 0; L.quiet = true; L.clip = false; L.hasCycle = false; L.pitch = ''; L.trail.length = 0;
    };

    L.take = function (rate, now, fresh) {
      var i, k, j, m, pl = 0, pq = 0, top, best = 0, bin = 0, hz, all = 0, sum = 0, a, b, c, d, f;
      L.rate = rate; L.at = now; feed(Math.max(0, Math.round(fresh)));
      for (i = 0; i < N; i++) { a = l[i] < 0 ? -l[i] : l[i]; b = r[i] < 0 ? -r[i] : r[i]; if (a > pl) pl = a; if (b > pq) pq = b; }
      L.peakL = Math.max(pl, L.peakL * 0.88); L.peakR = Math.max(pq, L.peakR * 0.88); top = Math.max(pl, pq); L.quiet = top < 0.0008;
      if (top >= 0.995) clipAt = now; L.clip = now - clipAt < 2000;
      hz = rate / N;
      if (L.quiet) { re.fill(0); im.fill(0); } else {
        // both sides in one go, added by strength: a wide sound does not cancel itself out
        for (i = 0; i < N; i++) { re[i] = l[i] * HANN[i]; im[i] = r[i] * HANN[i]; }
        fft(re, im);
        for (k = 0; k <= N / 2; k++) { j = N - k & N - 1; m = Math.sqrt((re[k] * re[k] + im[k] * im[k] + re[j] * re[j] + im[j] * im[j]) / 4); re[k] = re[j] = m; im[k] = im[j] = 0; }
      }
      for (k = 1; k < N / 2; k++) { m = re[k]; f = k * hz; if (f > 40 && f < 5000 && m > best) { best = m; bin = k; } if (k > 1) { all += m; sum += m * Math.log(f); } }
      oneWave(rate);
      L.trail.push([now, L.quiet || all < 1e-9 ? -1 : Math.max(0, Math.min(1, (sum / all - Math.log(150)) / Math.log(8000 / 150)))]);
      while (L.trail.length > 400 || (L.trail.length && now - L.trail[0][0] > 4000)) L.trail.shift();
      if (L.quiet) L.pitch = '';
      else if (now - pitchAt > 150 && bin > 1) {
        pitchAt = now; a = mag(bin - 1); b = mag(bin); c = mag(bin + 1); d = a - 2 * b + c;
        f = L.hasCycle && L.sure > 0.85 ? rate / L.period : (bin + (Math.abs(d) > 1e-12 ? 0.5 * (a - c) / d : 0)) * hz;
        L.pitch = noteName(Math.round(69 + 12 * Math.log2(f / 440))) + '  ' + Math.round(f) + ' Hz';
      }
    };
    function mag(k) { return Math.log(re[k] * re[k] + 1e-20); }

    // One single wave, cut out of the sound: how long it is comes from comparing the sound with itself, then up to
    // 8 waves in a row are averaged, so noise falls away and the shape stays.
    function oneWave(rate) {
      var w = windowAc(), i, q, m, r0, max, from, at, top, lag, a, b, c, d, h, k, v, x, was, q0, bq;
      L.hasCycle = false; if (L.quiet) return;
      for (i = 0; i < N; i++) { pr[i] = re[i] * re[i]; pi[i] = 0; }
      fft(pr, pi); r0 = pr[0] / w[0]; if (!(r0 > 0)) return;
      function like(s) { return pr[s] / w[s] / r0; }
      max = Math.min(1700, Math.floor(rate / 26)); from = Math.max(4, Math.floor(rate / 4200)); at = 2;
      while (at < max && like(at) > 0.5 && like(at + 1) <= like(at)) at++;
      from = Math.max(from, at); top = 0; for (q = from; q < max; q++) top = Math.max(top, like(q)); if (top < 0.5) return;
      lag = -1; for (q = from + 1; q < max; q++) if (like(q) >= top * 0.93 && like(q) >= like(q - 1) && like(q) >= like(q + 1)) { lag = q; break; }
      if (lag < 0) return;
      was = L.period; a = like(lag - 1); b = like(lag); c = like(lag + 1); d = a - 2 * b + c;
      var period = lag + (Math.abs(d) > 1e-12 ? Math.max(-0.5, Math.min(0.5, 0.5 * (a - c) / d)) : 0); L.sure = b;
      // a longer stretch gives the length more exactly
      for (m = 2; lag * m < Math.min(1400, max); m *= 2) {
        q0 = Math.round(period * m); bq = q0; for (q = q0 - 2; q <= q0 + 2; q++) if (q > 1 && q < N / 2 && like(q) > like(bq)) bq = q;
        a = like(bq - 1); b = like(bq); c = like(bq + 1); d = a - 2 * b + c; if (b < L.sure * 0.9 || d >= 0) break;
        period = (bq + Math.max(-0.5, Math.min(0.5, 0.5 * (a - c) / d))) / m;
      }
      L.period = period;
      var src = L.peakR > L.peakL ? r : l, cnt = Math.max(1, Math.min(8, Math.floor((N - 2) / period))), start = N - 2 - cnt * period;
      for (i = 0; i < CYCLE; i++) {
        v = 0; for (c = 0; c < cnt; c++) { x = start + (c + i / CYCLE) * period; k = Math.floor(x); v += src[k] + (src[k + 1] - src[k]) * (x - k); }
        one[i] = v / cnt;
      }
      // a chord can repeat too, far below its notes: then the ground note and the next two are missing. That is not one wave.
      var most = 0, first = 0;
      for (h = 1; h <= HARM && h < period / 2; h++) {
        a = b = 0; for (i = 0; i < CYCLE; i++) { a += one[i] * COS1[i * h & 255]; b += one[i] * COS1[i * h + 192 & 255]; }
        m = a * a + b * b; most = Math.max(most, m); if (h <= 3) first = Math.max(first, m);
      }
      if (first < most * 0.001) { L.period = was; return; }
      // turn it so it lies on the previous one; the first time it starts where its ground note rises
      var turn = 0, best = -Infinity, s;
      if (L.seen) { for (s = 0; s < CYCLE; s++) { v = 0; for (i = 0; i < CYCLE; i += 2) v += one[i + s & 255] * L.cycle[i]; if (v > best) { best = v; turn = s; } } }
      else { a = b = 0; for (i = 0; i < CYCLE; i++) { a += one[i] * COS1[i]; b += one[i] * COS1[i + 192 & 255]; } turn = Math.round(-Math.atan2(a, b) / TAU * CYCLE) + CYCLE & 255; }
      for (i = 0; i < CYCLE; i++) L.cycle[i] = L.seen ? L.cycle[i] + (one[i + turn & 255] - L.cycle[i]) * 0.5 : one[i + turn & 255];
      L.seen = L.hasCycle = true;
      // its ingredients: bass = everything under 250 Hz, soft = the first five, ring = the one overtone that sticks out
      L.bass.fill(0); L.soft.fill(0); L.ring.fill(0); ca.fill(0); cb.fill(0); var big = 1e-9;
      for (h = 1; h <= HARM && h < period / 2; h++) {
        a = b = 0; for (i = 0; i < CYCLE; i++) { a += L.cycle[i] * COS1[i * h & 255]; b += L.cycle[i] * COS1[i * h + 192 & 255]; }
        ca[h] = a * 2 / CYCLE; cb[h] = b * 2 / CYCLE; big = Math.max(big, Math.sqrt(ca[h] * ca[h] + cb[h] * cb[h]));
      }
      for (h = 1; h <= HARM; h++) {
        m = Math.sqrt(ca[h] * ca[h] + cb[h] * cb[h]) / big; L.harm[h] = Math.max(0, 1 + Math.log10(m + 1e-9) / 3);   // 0-1 = 60 dB
        var low = h * rate / period < 250;
        if (low || h <= 5) for (i = 0; i < CYCLE; i++) { v = ca[h] * COS1[i * h & 255] + cb[h] * COS1[i * h + 192 & 255]; if (low) L.bass[i] += v; if (h <= 5) L.soft[i] += v; }
      }
      L.ringAt = 0; var stick = 0.05, H = L.harm;
      for (h = 3; h < HARM - 1; h++) { d = H[h] - Math.max(H[h - 2], H[h - 1], H[h + 1], H[h + 2]); if (H[h] > 0.45 && H[h] > H[h - 1] && H[h] > H[h + 1] && d > stick) { stick = d; L.ringAt = h; } }
      if (L.ringAt) for (i = 0; i < CYCLE; i++) L.ring[i] = ca[L.ringAt] * COS1[i * L.ringAt & 255] + cb[L.ringAt] * COS1[i * L.ringAt + 192 & 255];
    }
    // several notes at once: how strong each overtone above the strongest note is
    L.overtones = function (top) {
      var hz = L.rate / N, best = 0, at = 0, k, h, c, wide, m, o; for (k = 3; k * hz < 2000; k++) if (k * hz > 40 && re[k] > best) { best = re[k]; at = k; }
      if (!at) return null; o = new Float32Array(top + 1);
      for (h = 1; h <= top; h++) { c = at * h; wide = 1 + Math.floor(at / 3); if (c + wide >= N / 2) break; m = 0; for (k = Math.max(1, c - wide); k <= c + wide; k++) if (re[k] > m) m = re[k]; o[h] = m; }
      return o;
    };
    // a slot of the last four seconds: 1 = it swells, 2 = it dies away, 0 = it holds
    function calm(i) { i = Math.max(1, Math.min(HIST - 2, i)); return (L.history[i - 1] + L.history[i] + L.history[i + 1]) / 3; }
    L.kind = function (i) {
      var a = calm(i - 2), b = calm(i + 2), m, kind = b > a * 1.12 + 0.002 ? 1 : b < a * 0.88 - 0.001 ? 2 : 0;
      if (!kind) { a = calm(i - 8); b = calm(i + 8); m = calm(i); kind = b > a * 1.12 + 0.002 && m > a * 1.04 && b > m * 1.04 ? 1 : b < a * 0.88 - 0.001 && m < a * 0.96 && b < m * 0.96 ? 2 : 0; }
      return kind;
    };
    return L;
  }

  // ---- THE PICTURE THAT MOVES
  function stage() {
    var T = {
      shown: tone(), ghost: null, past: [], bars: new Float32Array(NB), bend: new Float32Array(8), front: new Float32Array(FRONT + 1), low: new Float32Array(FRONT + 1),
      level: 0, slide: 0, clock: 0, stir: 0, roomStir: 0, taking: false, note: null, several: false, everHeard: false, calm: false
    };
    var aim = tone(), heard = saw(), heardGain = null, lastGain = null, heardOf = null, loudest = 0, turned = 0, liveAt = -1e9, quiet = true, peak = 0;
    var bendV = new Float32Array(8), springs = {}, jump = false, rec = [], hush = 0, slots = -1, note = null, up = 0, offAt = 0, end = 0, i;
    for (i = 0; i < LAYERS; i++) T.past.push(tone());
    copy(aim, heard); copy(T.shown, heard);

    // springs: what is drawn follows the real value with a little weight and bounce
    T.spring = function (name, to) {
      var s = springs[name]; if (!s || jump || T.calm) { springs[name] = [to, 0, to]; return to; }
      s[2] = to; return s[0];
    };
    T.forgetSpring = function (name) { delete springs[name]; };

    // one look at the sound: which overtones are in it. k = the eight settings as -1..1, ready = they are known
    T.hear = function (L, k, ready, now) {
      quiet = L.quiet; peak = Math.max(L.peakL, L.peakR); loud(L); if (L.quiet) return;
      var t = tone(), big = 0, h, j, a, b, s, c, top, at, m, sum = 0, q;
      if (L.hasCycle) {
        for (j = 0; j < CYCLE; j++) big = Math.max(big, Math.abs(L.cycle[j])); if (big < 1e-6) return;
        top = Math.min(NH, Math.floor(L.period / 2) - 1);
        for (h = 1; h <= top; h++) { a = b = 0; for (j = 0; j < CYCLE; j++) { at = j * 4 * h; a += L.cycle[j] * SINE[at + 256 & 1023]; b += L.cycle[j] * SINE[at & 1023]; } t.a[h] = a * 2 / CYCLE / big; t.b[h] = b * 2 / CYCLE / big; }
        // always start where the ground note starts, so the picture stands still
        if (Math.sqrt(t.a[1] * t.a[1] + t.b[1] * t.b[1]) > 0.06) turned = Math.atan2(-t.a[1], t.b[1]);
        for (h = 1; h <= top; h++) { c = Math.cos(h * turned); s = Math.sin(h * turned); a = t.a[h]; b = t.b[h]; t.a[h] = a * c + b * s; t.b[h] = b * c - a * s; }
      } else {
        // several notes at once have no single wave: their brightness is put on the last wave, so the line stays calm
        // and still tells the truth about bright and dark
        m = L.overtones(NH); if (!m) return; for (h = 1; h <= NH; h++) sum += m[h] * m[h]; q = 0.8 / Math.sqrt(Math.max(1e-20, sum));
        for (h = 1; h <= NH; h++) { s = Math.sqrt(heard.a[h] * heard.a[h] + heard.b[h] * heard.b[h]); if (s > 1e-5) { t.a[h] = m[h] * q * heard.a[h] / s; t.b[h] = m[h] * q * heard.b[h] / s; } else t.b[h] = m[h] * q; }
      }
      T.several = !L.hasCycle; copy(aim, t); liveAt = now; loudest = Math.max(peak, loudest * 0.995);
      if (peak > loudest * 0.3 && ready) { copy(heard, t); heardGain = gains(k); T.everHeard = true; }
    };
    // a wave that is known before it was heard (a plain synth wave was picked)
    T.guess = function (wave, k, of) {
      var g = gains(k), h; for (h = 1; h <= NH; h++) { heard.a[h] = wave.a[h] * g[h]; heard.b[h] = wave.b[h] * g[h]; }
      heardGain = g; heardOf = of; copy(aim, heard); aim.loud = 1; T.ghost = null; T.stir = 1;
    };
    function mold(to, g) { for (var h = 1; h <= NH; h++) { var q = heardGain ? Math.min(12, g[h] / heardGain[h]) : 1; to.a[h] = heard.a[h] * q; to.b[h] = heard.b[h] * q; } }
    // the shape a Scene would give the same wave
    T.shape = function (k) { var t = tone(); mold(t, gains(k)); return t; };

    // the loudness picture: while something sounds it is the real last 4 seconds, afterwards the last note stands
    // still, laid out so that its start, its let-go and its end sit under the handles
    function loud(L) {
      var fresh = slots < 0 ? 0 : Math.min(HIST, L.slots - slots), i, j, v; slots = L.slots;
      for (i = HIST - fresh; i < HIST; i++) {
        v = L.history[i];
        if (!T.taking) { if (L.quiet || v < 0.003) continue; T.taking = true; hush = 0; rec = []; for (j = Math.max(0, i - 3); j < i; j++) rec.push(L.history[j]); }
        rec.push(v); if (rec.length > HIST) rec.shift();
        hush = L.quiet ? hush + 1 : 0; if (hush > 12) { T.taking = false; lay(rec); }
      }
    }
    function lay(v) {      // of several notes, the last one that was struck
      var most = 0, big = 0, i, j; v = v.slice(); for (i = 0; i < v.length; i++) most = Math.max(most, v[i]);
      for (i = v.length - 8; i > 3; i--) if (v[i] > most * 0.3 && v[i] > v[i - 3] * 1.7) { while (i > 0 && v[i - 1] < v[i] * 0.98 && v[i - 1] > 0.002) i--; v = v.slice(i); break; }
      for (i = 0; i < v.length; i++) big = Math.max(big, v[i]); if (big < 0.004 || v.length < 6) return;
      note = v.map(function (q) { return Math.pow(q / big, 0.8); }); T.note = note;
      for (i = 0; note[i] <= 0.86; i++) ; up = i;
      for (i = note.length - 1; i > 0 && note[i] <= 0.05; i--) ; end = Math.min(note.length - 1, Math.max(up + 3, i));
      for (j = note.length - 1; j > 0 && note[j] <= 0.45; j--) ; offAt = Math.max(up + 1, Math.min(end - 1, j));
    }
    T.lay = lay;
    function barWant(b, k) {
      var i, m, top, t, a, o, at, c, h;
      if (T.taking) { m = 0; top = 0.03; for (i = 0; i < rec.length; i++) top = Math.max(top, rec[i]); for (i = b * 2; i < b * 2 + 2 && i < rec.length; i++) m = Math.max(m, rec[i]); return Math.pow(m / top, 0.8); }
      t = (b + 0.5) / NB; a = noteIn(k); o = noteOut(k);
      if (!note) return noteEnv(t, k) * (0.86 + 0.14 * Math.sin(b * 1.7));
      if (t >= o) return 0;
      at = t < a ? t / a * up : t < 0.46 ? up + (t - a) / (0.46 - a) * (offAt - up) : offAt + (t - 0.46) / (o - 0.46) * (end - offAt);
      c = Math.max(0, Math.min(note.length - 2, Math.floor(at))); h = note[c] + (note[c + 1] - note[c]) * Math.min(1, at - c);
      return t < a ? h * Math.sin(t / a * Math.PI / 2) : h;
    }

    // one small step of everything that moves. dt in seconds, so it looks the same at any speed.
    // o = {k, ready, of: which sound and Part, held: the pull in the hand or -1, want: how far the hand has it from the line (px)}
    T.step = function (dt, now, o) {
      var most = 0, i, j, h, n, s, g, f, q, a, b, to, far = 0, k = o.k, live = now - liveAt < 200;
      dt = Math.max(0.001, Math.min(0.05, dt)); T.clock += dt; h = dt / 4;
      for (n in springs) { s = springs[n]; for (i = 0; i < 4; i++) { s[1] += ((s[2] - s[0]) * 190 - s[1] * 24) * h; s[0] += s[1] * h; } most = Math.max(most, Math.min(1, Math.abs(s[2] - s[0])) + Math.abs(s[1]) * 0.02); }
      T.roomStir = most;
      to = quiet || T.calm ? 0 : Math.min(1, Math.sqrt(peak) * 1.15); T.level += (to - T.level) * (1 - Math.exp(-dt / (to > T.level ? 0.03 : 0.22))); most = Math.max(most, Math.abs(to - T.level));
      if (o.ready) {
        // another sound or another Part: the numbers jump, the sound in the air does not
        g = gains(k);
        if (heardOf !== o.of) { if (heardGain && lastGain) for (i = 1; i <= NH; i++) { q = lastGain[i] / heardGain[i]; heard.a[i] *= q; heard.b[i] *= q; } heardGain = g; heardOf = o.of; }
        lastGain = g; if (!live) mold(aim, g);
      }
      f = T.calm || jump ? 1 : 1 - Math.exp(-dt / (o.held >= 0 ? 0.05 : 0.08));
      for (i = 1; i <= NH; i++) { a = aim.a[i] - T.shown.a[i]; b = aim.b[i] - T.shown.b[i]; T.shown.a[i] += a * f; T.shown.b[i] += b * f; far = Math.max(far, Math.abs(a) + Math.abs(b)); }
      most = Math.max(most, far); T.shown.loud = 0.72 + 0.28 * T.level;
      // behind it: where the line has been a moment ago, fading with the sound
      if (T.level > 0.02) { T.slide += dt / 0.07; if (T.slide >= 1) { T.slide -= Math.floor(T.slide); T.past.unshift(copy(T.past.pop(), T.shown)); } most = 1; }
      f = T.calm || jump ? 1 : 1 - Math.exp(-dt / (T.taking ? 0.018 : 0.09));
      for (i = 0; i < NB; i++) { q = barWant(i, k) - T.bars[i]; T.bars[i] += q * f; most = Math.max(most, Math.abs(q)); }
      // the wave sticks to the finger and swings back when it is let go
      for (j = 0; j < 8; j++) {
        if (!wavy(j)) continue;
        if (o.held === j && o.want != null && !T.calm) { T.bend[j] += (Math.max(-80, Math.min(80, o.want)) - T.bend[j]) * (1 - Math.exp(-dt / 0.025)); bendV[j] = 0; }
        else if (T.calm || jump) T.bend[j] = bendV[j] = 0;
        else for (i = 0; i < 4; i++) { bendV[j] += (-T.bend[j] * 420 - bendV[j] * 15) * h; T.bend[j] += bendV[j] * h; }
        most = Math.max(most, Math.abs(T.bend[j]) / 40 + Math.abs(bendV[j]) / 400);
      }
      T.stir = most;
    };
    // everything at its place at once (the first picture; a picture for a test)
    T.settle = function (o, now) { jump = true; for (var i = 0; i < 3; i++) T.step(0.05, now, o); jump = false; T.stir = 1; };
    T.grab = function () { T.ghost = copy(tone(), T.shown); };

    // the line for the screen: heights in px below the middle, `front` = the wave with the finger's bend in it,
    // `low` = its ground note (the slow swell under it, which "weight" holds)
    var ys = new Float32Array(FRONT + 1);
    T.lines = function (amp, width) {
      var q = line(T.shown, FRONT, NH, ys), i, j, at, b, d, r, s = T.shown;
      for (i = 0; i <= FRONT; i++) {
        at = i / FRONT; b = 0;
        for (j = 0; j < 8; j++) if (j !== LOW && Math.abs(T.bend[j]) > 0.05) { d = (at - PULLS[j].at) * width / 44; b += T.bend[j] * Math.exp(-d * d); }
        T.front[i] = -ys[i] * amp * s.loud + b; r = TAU * at;
        T.low[i] = -(s.a[1] * Math.cos(r) + s.b[1] * Math.sin(r)) * q * amp * s.loud + T.bend[LOW] * Math.sin(r);
      }
    };
    return T;
  }

  return {
    N: N, CYCLE: CYCLE, HARM: HARM, HIST: HIST, NH: NH, LAYERS: LAYERS, NB: NB, FRONT: FRONT, LOW: LOW,
    PULLS: PULLS, RAWS: RAWS, rawTone: rawTone, wavy: wavy, frac: frac, gains: gains, noteIn: noteIn, noteOut: noteOut, noteFar: noteFar, noteEnv: noteEnv,
    tone: tone, line: line, noteName: noteName, look: look, stage: stage
  };
});
