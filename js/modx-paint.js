/* THE PICTURES OF THE MODX WAVE PAGE (3.1; window.SLModxPaint; docs/MODX-WAVE.md; suite modxwave)
 *
 * Only paint: every function gets a canvas context, its size in px and what to show, and keeps nothing. The numbers
 * come from js/modx-look.js (one wave, one note), the page (js/modxwave.js) says when. The shapes, sizes and colours
 * are the MODX Wave app's own, so the two look alike side by side.
 *
 *   waveAt / noteAt   where things are in the two pictures (the page puts its handles there)
 *   wave, note        the big pictures; dot = a handle's circle, with its arc from the middle to where it is now
 *   knob, scene, keys the Super Knob, the little body of a Scene, the 88 keys
 *   wheel             a wheel in its slot, as beside the keys of the MODX (3.4)
 *   made, flow, space the three pictures of Inside
 *   mini              the little line over a group of faders (an SVG path, not a canvas)
 *   COLOURS: every control has one (TINT), every Part has one (PARTS), the whole sound is teal (WHOLE).
 */
(function () {
  'use strict';
  var K = window.SLModxLook; if (!K) return;
  var TAU = 2 * Math.PI, PULLS = K.PULLS;
  var WHOLE = [0, 210, 190], WHITE = [255, 255, 255], EMBER = [206, 62, 52], ICE = [205, 246, 255], BLUE = [77, 125, 255], PINK = [236, 96, 200], DIM = [150, 150, 170];
  var PARTS = [[77, 125, 255], [255, 154, 60], [52, 208, 224], [255, 77, 77], [76, 217, 100], [179, 107, 255], [255, 210, 63], [255, 111, 181]];
  var TINT = {
    cutoff: [255, 214, 120], resonance: [255, 122, 136], release: [112, 164, 255], decay: [112, 164, 255], reverb: [166, 138, 255],
    low: [240, 146, 92], filterDepth: [128, 220, 142], attack: [116, 230, 232], variation: [236, 136, 226]
  };
  // the lines of the wave in the order they lie on it: movement, brightness, edge, shimmer
  var ALONG = PULLS.map(function (p, j) { return j; }).filter(function (j) { return K.wavy(j) && j !== K.LOW; }).sort(function (a, b) { return PULLS[a].at - PULLS[b].at; });

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function mix(a, b, k) { k = clamp(k, 0, 1); return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; }
  function css(c, a) { return 'rgba(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ',' + (a === undefined ? 1 : clamp(a, 0, 1).toFixed(3)) + ')'; }
  function hex(c) { return '#' + c.map(function (v) { return ('0' + Math.round(v).toString(16)).slice(-2); }).join(''); }
  function part(p) { return p > 0 ? PARTS[(p - 1) % 8] : WHOLE; }
  // the colour of the line: dark = towards ember, bright = towards ice
  function warm(base, cut) { return cut < 0 ? mix(base, EMBER, -cut * 0.6) : mix(base, ICE, cut * 0.6); }

  // ---- where things are
  function waveAt(w, h) { return { x: 16, w: w - 32, mid: 24 + (h - 52) / 2, amp: Math.max(10, (h - 62) * 0.45) }; }
  function noteAt(w, h) { var amp = Math.max(8, (h - 56) / 2); return { x: 18, w: w - 36, mid: 28 + amp, amp: amp }; }
  function onWave(j, T, at) { var i = Math.round(PULLS[j].at * K.FRONT); return { x: at.x + PULLS[j].at * at.w, y: at.mid + (j === K.LOW ? T.low[i] : T.front[i]) }; }
  function onNote(j, k, at) {
    return j === 6 ? { x: at.x + K.noteIn(k) * at.w, y: at.mid - at.amp * 0.94 } : { x: at.x + (j === 2 ? K.noteOut(k) : K.noteFar(k)) * at.w, y: at.mid };
  }

  function path(g, ys, at, n, dx, dy) {
    g.beginPath();
    for (var i = 0; i <= n; i++) g.lineTo(at.x + i * at.w / n + (dx || 0), at.mid + ys[i] + (dy || 0));
  }
  function area(g, ys, at, n) { path(g, ys, at, n); g.lineTo(at.x + at.w, at.mid); g.lineTo(at.x, at.mid); g.closePath(); g.fill(); }
  var spare = new Float32Array(K.FRONT + 1);
  function heights(t, n, top, amp) { K.line(t, n, top, spare); for (var i = 0; i <= n; i++) spare[i] *= -amp * t.loud; return spare; }

  // ONE WAVE. o = {k: the eight settings as -1..1, tone, hot: the handle under the hand or -1, held: it is being pulled, ghost: 0-1}
  function wave(g, w, h, T, o) {
    var at = waveAt(w, h), k = o.k, n = K.FRONT, i, j, c, f, off, v, m, held = o.hot === K.LOW;
    g.clearRect(0, 0, w, h); g.lineJoin = g.lineCap = 'round';
    g.strokeStyle = css(WHITE, 0.12); g.lineWidth = 1; g.beginPath(); g.moveTo(at.x, at.mid); g.lineTo(at.x + at.w, at.mid); g.stroke();
    // the slow swell under it: its weight
    c = TINT.low; g.fillStyle = css(c, held ? 0.47 : 0.23); area(g, T.low, at, n);
    g.strokeStyle = css(c, held ? 1 : 0.47); g.lineWidth = held ? 2.2 : 1.4; path(g, T.low, at, n); g.stroke();
    g.fillStyle = css(o.tone, 0.10 + 0.13 * T.level); area(g, T.front, at, n);
    // where the line was a moment ago
    if (T.level > 0.03 && !T.calm) for (j = T.past.length - 1; j >= 0; j--) {
      f = (1 - (j + T.slide) / T.past.length) * Math.min(1, T.level * 1.6); if (f < 0.02) continue;
      g.strokeStyle = css(mix(BLUE, o.tone, f), 0.31 * f); g.lineWidth = 1.4; path(g, heights(T.past[j], 128, 28, at.amp), at, 128); g.stroke();
    }
    if (T.ghost && o.ghost > 0) { g.setLineDash([5, 4]); g.strokeStyle = css(WHITE, 0.59 * o.ghost); g.lineWidth = 1.3; path(g, heights(T.ghost, n, K.NH, at.amp), at, n); g.stroke(); g.setLineDash([]); }
    v = (k[7] + 1) / 2;
    if (v > 0.04) { off = v * (7 + 3 * Math.sin(T.clock * 1.7) * T.level); g.strokeStyle = css(TINT.variation, 0.51 * v); g.lineWidth = 1.5; path(g, T.front, at, n, off, -off * 0.7); g.stroke(); }
    // the line takes each control's colour where that control holds it: stronger the further it is pulled, full in the hand
    m = [[0, o.tone]];
    ALONG.forEach(function (q, i) {
      m.push([PULLS[q].at, mix(o.tone, TINT[PULLS[q].id], o.hot === q ? 1 : 0.25 + 0.65 * Math.min(1, Math.abs(k[q])))]);
      m.push([i === ALONG.length - 1 ? 1 : PULLS[q].at + 0.1, o.tone]);
    });
    [[13, 0.10], [6.5, 0.235], [2.8, 1]].forEach(function (q) {
      var s = g.createLinearGradient(at.x, 0, at.x + at.w, 0), a = q[1] < 1 ? q[1] * (0.8 + 0.8 * T.level) : 1;
      for (i = 0; i < m.length; i++) s.addColorStop(m[i][0], css(m[i][1], a));
      g.strokeStyle = s; g.lineWidth = q[0]; path(g, T.front, at, n); g.stroke();
    });
  }

  // HOW A NOTE STARTS AND ENDS, or the last 4 seconds while something sounds
  function note(g, w, h, T, o) {
    var at = noteAt(w, h), k = o.k, end = K.noteOut(k), far = K.noteFar(k), rev = (k[3] + 1) / 2, i, u, v, x, c, hot = o.hot;
    g.clearRect(0, 0, w, h); g.lineJoin = 'round';
    g.strokeStyle = css(WHITE, 0.10); g.lineWidth = 1; g.beginPath(); g.moveTo(at.x, at.mid); g.lineTo(at.x + at.w, at.mid); g.stroke();
    if (rev > 0.03) {
      var top = [], lit = hot === 3; c = TINT.reverb;
      for (i = 0; i <= 40; i++) { u = i / 40; v = Math.sin(Math.min(1, u * 4) * Math.PI / 2) * (1 - u) * (0.2 + 0.45 * rev); top.push([at.x + (0.4 + (far - 0.4) * u) * at.w, v * at.amp]); }
      g.beginPath(); top.forEach(function (p) { g.lineTo(p[0], at.mid - p[1]); }); top.reverse().forEach(function (p) { g.lineTo(p[0], at.mid + p[1]); }); g.closePath();
      g.fillStyle = css(c, lit ? 0.43 : 0.235); g.fill(); g.strokeStyle = css(c, lit ? 0.86 : 0.43); g.lineWidth = 1.2; g.stroke();
    }
    var a = K.noteIn(k) / end, hold = 0.46 / end, ca = mix(o.tone, TINT.attack, hot === 6 ? 1 : 0.75), cr = mix(o.tone, TINT.release, hot === 2 ? 1 : 0.75);
    var s = g.createLinearGradient(at.x, 0, at.x + (T.taking ? 1 : end) * at.w + 7, 0);
    [[0, ca], [a * 0.8, ca], [Math.min(hold - 0.01, a + 0.08), o.tone], [hold, o.tone], [1, cr]].forEach(function (q) { s.addColorStop(clamp(q[0], 0, 1), css(q[1], 0.78 + 0.2 * T.level)); });
    g.fillStyle = s;
    var step = at.w / K.NB; for (i = 0; i < K.NB; i++) { v = clamp(T.bars[i], 0, 1.05) * at.amp; if (v < 0.6) continue; x = at.x + i * step; g.fillRect(x, at.mid - v, step * 0.68, 2 * v); }
  }

  // a handle: bigger and white in the hand; the arc says how far it is from "nothing added"
  function dot(g, x, y, c, k, hot) {
    var d = hot ? 9 : 6.5;
    g.fillStyle = css(c, hot ? 0.35 : 0.17); g.beginPath(); g.arc(x, y, d + 7, 0, TAU); g.fill();
    if (Math.abs(k) > 0.02) { var end = -Math.PI / 2 + Math.PI * 175 / 180 * clamp(k, -1, 1); g.strokeStyle = css(c, hot ? 1 : 0.75); g.lineWidth = 2.4; g.lineCap = 'butt'; g.beginPath(); g.arc(x, y, d + 5, -Math.PI / 2, end, k < 0); g.stroke(); }
    g.fillStyle = hot ? '#fff' : css(c); g.beginPath(); g.arc(x, y, d, 0, TAU); g.fill();
  }

  // THE SUPER KNOB: a dark cap in a ring of lights, as on the MODX. v = 0-1 or null
  function ring(t) { return t < 0.5 ? mix(WHOLE, BLUE, t * 2) : mix(BLUE, PINK, t * 2 - 1); }
  function knob(g, w, h, v, hot) {
    var u = Math.min(w, h) / 100, x = w / 2, y = h / 2, R = 40 * u, i, t, a, lit, c, px, py, r = R - 9 * u, q = r - 4 * u, s, on = v !== null;
    g.clearRect(0, 0, w, h); v = clamp(v || 0, 0, 1);
    g.strokeStyle = 'rgb(38,38,50)'; g.lineWidth = 8 * u; g.lineCap = 'butt'; g.beginPath(); g.arc(x, y, R, Math.PI * 0.75, Math.PI * 2.25); g.stroke();
    for (i = 0; i < 31; i++) {
      t = i / 30; lit = !on || v < 0.004 ? 0 : clamp(v * 30 - i + 1, 0, 1); a = (135 + 270 * t) * Math.PI / 180; px = x + Math.cos(a) * R; py = y + Math.sin(a) * R; c = mix([70, 70, 86], ring(t), lit);
      if (lit > 0) { g.fillStyle = css(c, 0.235 * lit); g.beginPath(); g.arc(px, py, 5 * u, 0, TAU); g.fill(); }
      g.fillStyle = css(c); g.beginPath(); g.arc(px, py, 1.9 * u, 0, TAU); g.fill();
    }
    g.fillStyle = 'rgba(0,0,0,.47)'; g.beginPath(); g.arc(x, y + 2 * u, r + 1, 0, TAU); g.fill();
    s = g.createLinearGradient(0, y - r, 0, y + r); s.addColorStop(0, hot ? 'rgb(104,86,102)' : 'rgb(86,86,102)'); s.addColorStop(1, 'rgb(26,26,34)'); g.fillStyle = s; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    s = g.createLinearGradient(0, y - q, 0, y + q); s.addColorStop(0, 'rgb(38,38,48)'); s.addColorStop(1, 'rgb(62,62,76)'); g.fillStyle = s; g.beginPath(); g.arc(x, y, q, 0, TAU); g.fill();
    a = (135 + 270 * v) * Math.PI / 180; g.strokeStyle = hot ? '#fff' : on && v > 0.004 ? css(ring(v)) : 'rgb(200,200,212)'; g.lineWidth = 3.4 * u; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x + Math.cos(a) * (q - 12 * u), y + Math.sin(a) * (q - 12 * u)); g.lineTo(x + Math.cos(a) * (q - 3 * u), y + Math.sin(a) * (q - 3 * u)); g.stroke();
  }

  // A SCENE as a little body: the shape it remembers. k = null: it remembers none
  function scene(g, w, h, T, k, c, here) {
    var cy = h / 2, i, u, x, y, n = 90, amp = Math.min(17, h / 2 - 3);
    g.clearRect(0, 0, w, h); g.lineJoin = 'round';
    if (!k) { g.strokeStyle = css(c, 0.26); g.lineWidth = 1.5; g.setLineDash([1.5, 3]); g.beginPath(); g.moveTo(4, cy); g.lineTo(w - 4, cy); g.stroke(); g.setLineDash([]); return; }
    K.line(T.shape(k), 30, 10, spare); g.beginPath();
    for (i = 0; i <= n; i++) { u = i / n; x = 18 + u * (w - 22); y = cy - spare[i % 30] * K.noteEnv(u * 0.8, k) * amp * (here ? 0.85 + 0.15 * T.level : 1); g.lineTo(x, clamp(y, 1, h - 1)); }
    g.strokeStyle = css(c, here ? 0.27 : 0.13); g.lineWidth = 5; g.stroke(); g.strokeStyle = css(c, here ? 1 : 0.67); g.lineWidth = 1.5; g.stroke();
  }

  // THE 88 KEYS, A-1 (21) to C7 (108). keyL / keyR = the edges of a key as a share of the width
  var STEP = [0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6], LO = 21, HI = 108, WHITES = 52;
  function black(n) { n %= 12; return n === 1 || n === 3 || n === 6 || n === 8 || n === 10; }
  function keyL(n) { return (Math.floor(n / 12) * 7 + STEP[n % 12] - 12 - (black(n) ? 0.31 : 0)) / WHITES; }
  function keyR(n) { return keyL(n) + (black(n) ? 0.62 : 1) / WHITES; }
  // the key under a point (x, y as shares of the picture)
  function keyAt(x, y) {
    var n; if (y < 0.6) for (n = LO; n <= HI; n++) if (black(n) && x >= keyL(n) && x < keyR(n)) return n;
    for (n = LO; n <= HI; n++) if (!black(n) && x >= keyL(n) && x < keyR(n)) return n;
    return -1;
  }
  // o = {lumi: [lo, hi] | null, down: {note: colour}}
  function keys(g, w, h, o) {
    var pass, n, b, x, wd, ht, c, l = o.lumi;
    g.clearRect(0, 0, w, h);
    for (pass = 0; pass < 2; pass++) for (n = LO; n <= HI; n++) {
      b = black(n); if (b !== (pass === 1)) continue;
      x = keyL(n) * w; wd = keyR(n) * w - x - (b ? 0 : 1); ht = b ? h * 0.6 : h;
      g.fillStyle = b ? 'rgb(20,20,28)' : l ? (n >= l[0] && n <= l[1] ? 'rgb(238,238,244)' : 'rgb(128,128,140)') : 'rgb(205,205,214)'; g.fillRect(x, 0, wd, ht);
      c = o.down[n]; if (c) { g.fillStyle = css(c); g.fillRect(x, ht * 0.3, wd, ht * 0.7); }
    }
    if (w < 560) return;
    g.fillStyle = 'rgb(70,70,84)'; g.font = '600 11px Barlow, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    for (n = 24; n <= HI; n += 12) g.fillText(K.noteName(n), (keyL(n) + 0.5 / WHITES) * w, h - 4);
  }

  // A WHEEL in its slot, seen from the front: ribs that turn away at the top and at the bottom, a bright notch that turns with
  // it, and at its left a strip of light from where it rests to where it is. v = -1..1 with mid (it rests in the middle), else
  // 0..1; on = something moves it
  var RIB = 0.17, TURN = 0.98;
  function slab(g, x, y, w, h, r) { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); }
  function wheel(g, w, h, v, mid, on) {
    var x = 11, bw = w - x - 3, cy = h / 2, r = h / 2 - 3, a = mid ? v * TURN : (v * 2 - 1) * TURN, i, t, y, c, s, top, to;
    g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgb(6,7,10)'; slab(g, 0, 0, w, h, 9); g.fill(); g.strokeStyle = css(WHITE, 0.13); g.lineWidth = 1; slab(g, 0.5, 0.5, w - 1, h - 1, 8.5); g.stroke();
    // the strip of light
    g.lineCap = 'round'; g.lineWidth = 3; g.strokeStyle = css(WHITE, 0.10); g.beginPath(); g.moveTo(6, 8); g.lineTo(6, h - 8); g.stroke();
    top = (h - 16) * (mid ? 0.5 : 1); y = mid ? cy : h - 8; to = y - v * top;
    if (Math.abs(to - y) > 0.5) { g.strokeStyle = css(WHOLE, on ? 1 : 0.8); if (on) { g.shadowColor = css(WHOLE, 0.9); g.shadowBlur = 7; } g.beginPath(); g.moveTo(6, y); g.lineTo(6, to); g.stroke(); g.shadowBlur = 0; }
    if (mid) { g.fillStyle = css(WHITE, 0.55); g.fillRect(3, cy - 0.75, 6, 1.5); }
    // the wheel: round, so it is light in the middle and dark at both ends
    g.save(); slab(g, x, 3, bw, h - 6, 6); g.clip();
    s = g.createLinearGradient(0, 3, 0, h - 3); s.addColorStop(0, 'rgb(13,14,19)'); s.addColorStop(0.22, 'rgb(38,40,50)'); s.addColorStop(0.5, on ? 'rgb(92,97,114)' : 'rgb(76,80,95)'); s.addColorStop(0.78, 'rgb(34,36,45)'); s.addColorStop(1, 'rgb(9,10,14)');
    g.fillStyle = s; g.fillRect(x, 3, bw, h - 6);
    for (i = -18; i <= 18; i++) {
      t = i * RIB + a; if (Math.abs(t) > 1.5 || (i > -2 && i < 2)) continue;
      y = cy - r * Math.sin(t); c = Math.cos(t); g.fillStyle = 'rgba(0,0,0,' + (0.62 * c).toFixed(3) + ')'; g.fillRect(x, y, bw, 1 + 1.5 * c); g.fillStyle = css(WHITE, 0.17 * c); g.fillRect(x, y + 1 + 1.5 * c, bw, 1);
    }
    // the notch
    y = cy - r * Math.sin(a); c = Math.cos(a); t = 2 + 3.4 * c;
    g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(x, y - t, bw, 2 * t); if (on) { g.shadowColor = css(WHOLE, 0.95); g.shadowBlur = 9; }
    g.fillStyle = on ? css(mix(WHOLE, WHITE, 0.55)) : css(WHITE, 0.55 + 0.35 * c); slab(g, x + 4, y - 0.8 - 0.9 * c, bw - 8, 1.6 + 1.8 * c, 1.6); g.fill(); g.shadowBlur = 0;
    g.restore(); g.strokeStyle = 'rgba(0,0,0,.8)'; g.lineWidth = 1; slab(g, x - 0.5, 2.5, bw + 1, h - 5, 6.5); g.stroke();
  }

  // ---- INSIDE
  // what the wave is made of: the ground note and its overtones as bubbles, from deep to bright. before = the overtones before the pull
  function made(g, w, h, L, T, tone, before) {
    var n = K.HARM, step = (w - 40) / (n - 1), y0 = h - 24, rise = Math.max(10, h - 60), dim = L.hasCycle ? 1 : 0.35, hz = L.rate / Math.max(1, L.period), i, x, y, v, d, t, c, o;
    g.clearRect(0, 0, w, h); if (!L.seen) return;
    for (i = 1; i <= n; i++) {
      x = 20 + (i - 1) * step; y = y0 - rise * (i - 1) / (n - 1) + (T.calm ? 0 : 2 * Math.sin(T.clock * 1.6 + i)); v = L.harm[i]; d = 1.5 + 15 * v * v;
      t = clamp(Math.log(hz * i / 150) / Math.log(20), 0, 1); c = mix(mix(TINT.low, tone, t * 2), TINT.cutoff, t * 2 - 1);
      g.fillStyle = css(c, (0.16 + 0.59 * v) * dim); g.beginPath(); g.arc(x, y, d, 0, TAU); g.fill();
      if (i === L.ringAt) { g.strokeStyle = css(TINT.resonance, 0.9 * dim); g.lineWidth = 2.2; g.beginPath(); g.arc(x, y, d + 3, 0, TAU); g.stroke(); }
      if (before) { o = 1.5 + 15 * before[i] * before[i]; g.strokeStyle = css(WHITE, 0.5); g.lineWidth = 1; g.setLineDash([1.5, 2.5]); g.beginPath(); g.arc(x, y, o, 0, TAU); g.stroke(); g.setLineDash([]); }
    }
  }
  // the last four seconds: how it swells, holds and dies away, with its brightness as a line through it
  function flow(g, w, h, L, tone, now) {
    var n = 90, mid = h / 2, amp = h / 2 - 6, step = w / n, i, j, v, top = 0.03, at, kind, c;
    g.clearRect(0, 0, w, h); for (i = 0; i < K.HIST; i++) top = Math.max(top, L.history[i]);
    for (i = 0; i < n; i++) {
      v = 0; at = Math.floor(i * K.HIST / n); for (j = at; j < (i + 1) * K.HIST / n && j < K.HIST; j++) v = Math.max(v, L.history[j]);
      v = Math.pow(v / top, 0.8) * amp; if (v < 0.6) continue;
      kind = L.kind(at); c = kind === 1 ? TINT.attack : kind === 2 ? TINT.release : tone; g.fillStyle = css(c, 0.86); g.fillRect(i * step, mid - v, step * 0.68, 2 * v);
    }
    g.strokeStyle = css(TINT.filterDepth, 0.85); g.lineWidth = 2; g.lineJoin = 'round'; g.beginPath(); var open = false;
    L.trail.forEach(function (q) { if (q[1] < 0) { open = false; return; } var x = w - (now - q[0]) / 4000 * w, y = h - 4 - q[1] * (h - 8); if (open) g.lineTo(x, y); else g.moveTo(x, y); open = true; });
    g.stroke();
  }
  // left against right: a thin upright line is close and narrow, a wide cloud is spacious
  function space(g, w, h, L) {
    var cx = w / 2, cy = h / 2, ry = h / 2 - 6, rx = Math.min(w / 2 - 40, ry * 2.4), big = Math.max(0.002, L.peakL, L.peakR) * 1.05, i, l, r, n = K.N;
    g.clearRect(0, 0, w, h); g.strokeStyle = css(WHITE, 0.10); g.lineWidth = 1; g.beginPath(); g.moveTo(cx, cy - ry); g.lineTo(cx, cy + ry); g.stroke(); g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, TAU); g.stroke();
    if (L.quiet) return;
    g.strokeStyle = css(TINT.reverb, 0.75); g.lineWidth = 1.2; g.lineJoin = 'round'; g.beginPath();
    for (i = 0; i < 420; i++) { l = L.l[n - 1 - i * 4] / big; r = L.r[n - 1 - i * 4] / big; g.lineTo(cx + (r - l) * 0.5 * rx, cy - (l + r) * 0.5 * ry); }
    g.stroke();
  }

  // THE LITTLE PICTURE OVER A GROUP OF FADERS (3.2): what an EQ, a filter and an envelope do, in a box of 120 x 28. v = the
  // settings as -1..1. Like the note they show more or less, not Hertz or seconds. The answer: [the line, the area under it]
  var MW = 120, MH = 28;
  function xy(x, y) { return (x * MW).toFixed(1) + ' ' + ((1 - y) * (MH - 4) + 2).toFixed(1); }
  function mini(kind, v) {
    var i, x, y, a, d = '', n = v.length, by = function (k) { return (v[n - 5 + k] + 1) / 2; }, up, down, hold, end, top;
    if (kind === 'eq') {
      for (i = 0; i <= 40; i++) { x = clamp(i / 40 * n - 0.5, 0, n - 1); a = Math.min(n - 2, Math.floor(x)); y = v[a] + (v[a + 1] - v[a]) * (1 - Math.cos((x - a) * Math.PI)) / 2; d += (i ? 'L' : 'M') + xy(i / 40, 0.5 + 0.48 * y); }
      return [d, d + 'L' + xy(1, 0.5) + 'L' + xy(0, 0.5) + 'Z'];
    }
    if (kind === 'filter') {     // cutoff, resonance
      for (i = 0; i <= 48; i++) { x = i / 48 * 7 - 3.6 - v[0] * 2.9; y = 1 / Math.sqrt(1 + Math.pow(4, 2 * x)); y *= 1 + (v[1] > 0 ? 1.3 : 0.4) * v[1] * Math.exp(-x * x / 0.3); d += (i ? 'L' : 'M') + xy(i / 48, 0.62 * y); }
      return [d, d + 'L' + xy(1, 0) + 'L' + xy(0, 0) + 'Z'];
    }
    // attack, decay, sustain, release; in front of them how much of it there is (the filter's depth)
    top = n > 4 ? 0.34 + 0.66 * (v[0] + 1) / 2 : 1; up = 0.02 + 0.24 * by(1); down = up + 0.03 + 0.25 * by(2); hold = top * (0.1 + 0.8 * by(3)); end = 0.68 + 0.03 + 0.28 * by(4);
    d = 'M' + xy(0, 0) + 'L' + xy(up, top) + 'Q' + xy(up + (down - up) * 0.3, hold) + ' ' + xy(down, hold) + 'L' + xy(0.68, hold) + 'Q' + xy(0.68 + (end - 0.68) * 0.3, 0) + ' ' + xy(end, 0) + 'L' + xy(1, 0);
    return [d, d + 'Z'];
  }

  window.SLModxPaint = {
    WHOLE: WHOLE, PARTS: PARTS, TINT: TINT, DIM: DIM, WHITE: WHITE, LO: LO, HI: HI,
    mix: mix, css: css, hex: hex, part: part, warm: warm, waveAt: waveAt, noteAt: noteAt, onWave: onWave, onNote: onNote,
    wave: wave, note: note, dot: dot, knob: knob, scene: scene, wheel: wheel, keys: keys, keyL: keyL, keyR: keyR, keyAt: keyAt, black: black, made: made, flow: flow, space: space, mini: mini
  };
})();
