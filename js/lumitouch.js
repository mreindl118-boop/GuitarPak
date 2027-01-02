/* ============================================================
 * soundLAB 3.5: HOW A LUMI KEY ANSWERS (App.lumiTouch; the numbers alone = window.SLLumiTouch, also in Node)
 * The owner: "i want the lumi key bend to be a variable amount and on a variable bend curve", "all kinds of stuff like that?"
 *
 * A LUMI key feels three things: how hard it is HIT, how hard it is PRESSED after that, and how far the finger SLIDES
 * sideways on it. It does not feel a finger going up or down the key. Each of the three has one line (curve()) from "nothing"
 * to "all of it", and that line is the owner's: js/lumipanel.js draws it, he pulls it.
 *
 * SLIDE. The bend a LUMI sends says how far the finger is from where it came down. Nobody slides a whole key: the reviews
 * say half a key to one. So "all the way" is not a number of the protocol but of the finger: `reach`, half a key at first;
 * once three of the last five slides went further, that is all the way (never because of one odd slide). Where the finger is
 * on its way (0 to 1) goes through the line, and what comes out is WHERE A PITCH WHEEL WOULD STAND, -1 to 1: the synth gets
 * it like its own wheel (js/midihub.js), soundLAB's own sound takes half() half steps for a full turn (js/midi.js).
 * n = how many half steps a full turn is: null = as the sound says (the synth's own number, mostly 2), 1 to 12 = picked.
 * HIT. What a strike counts as, 1 to 127. A straight line = as the LUMI says.
 * PRESS. 0 to 1, and what it does on the synth (to): off | vibrato (the modulation wheel) | louder (expression) | bend
 * (up, as far as a slide) | own (aftertouch: what the sound itself does with it).
 *
 * Nothing here sends anything. Store lumi.slide, lumi.press, lumi.hit, lumi.reach. Bus 'lumi:shape' {g} = a line or an amount
 * changed, 'lumi:feel' {g, x, y, note} = what the finger does right now (x -1..1 or 0..1, y what comes out): only to look at.
 * ============================================================ */
(function (root) {
  'use strict';
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  // the line between two ends, bent: bias(0.5, m) = m, so a handle in the middle of the line says it all. m = 0.5 is straight
  function bias(t, m) { return t <= 0 ? 0 : t >= 1 ? 1 : t / ((1 / m - 2) * (1 - t) + 1); }

  // x0 = how much of the way does nothing (a finger is never quite still: without it every key is a little out of tune),
  // x1 = how much of the way is enough for all of it, y0 = what comes out at the very start, y1 = at most, m = the bend
  var X0 = { slide: 0.08, press: 0.06, hit: 0 };
  var PLAIN = {
    slide: { n: null, m: 0.4, x1: 1 },
    press: { to: 'off', m: 0.5, x1: 1, y0: 0.5, y1: 1 },
    hit: { m: 0.5, x1: 1, y0: 0 }
  };
  var TO = ['off', 'vibrato', 'louder', 'bend', 'own'];
  function num(v, a, b, plain) { v = +v; return isFinite(v) ? clamp(v, a, b) : plain; }
  // whatever is stored or handed in -> a shape that is whole and inside its limits
  function clean(g, s) {
    var p = PLAIN[g], o = s && typeof s === 'object' ? s : {}, r = { m: num(o.m == null ? p.m : o.m, 0.06, 0.94, p.m), x1: num(o.x1 == null ? p.x1 : o.x1, 0.2, 1, p.x1) };
    if (g === 'slide') r.n = o.n == null || !(+o.n >= 1) ? null : Math.round(Math.min(12, +o.n));
    else r.y0 = num(o.y0 == null ? p.y0 : o.y0, 0, 0.9, p.y0);
    if (g === 'press') { r.to = TO.indexOf(o.to) >= 0 ? o.to : p.to; r.y1 = num(o.y1 == null ? p.y1 : o.y1, 0.1, 1, p.y1); }
    return r;
  }
  // where the line starts and how high it goes: a hit and Louder start somewhere, Vibrato and Auto have a most of their own
  function low(g, s) { return g === 'hit' || (g === 'press' && s.to === 'louder') ? s.y0 : 0; }
  function high(g, s) { return g === 'press' && (s.to === 'vibrato' || s.to === 'own') ? s.y1 : 1; }
  function curve(g, s, x) { var x0 = X0[g], a = low(g, s), b = high(g, s); return a + (b - a) * bias(clamp((x - x0) / (s.x1 - x0), 0, 1), s.m); }

  // how far this finger goes: all the way is what three of the last five real slides went past. Big enough for a LUMI that
  // is set to another bend range too, and a single odd one (a finger that slips onto the next key) changes nothing
  var FIRST = 1 / 96, NEARLY = 0.97;      // (the last three hundredths of the way are all of it too)
  function reacher(start, grew) {
    var R = { at: start > 0 && start <= 1 ? start : FIRST }, now = {}, last = [];
    function over(k) {
      var g = now[k], l; delete now[k]; if (!g || g.top <= R.at * 0.5) return;
      last.push(g.top); if (last.length > 5) last.shift();
      l = last.slice().sort(function (a, b) { return b - a; });
      if (l.length > 2 && l[2] > R.at * 1.02) { R.at = Math.min(1, l[2]); if (grew) grew(R.at); }
    }
    R.key = function (k, on) { over(k); if (on) now[k] = { top: 0, was: 0 }; };
    // (a number that came only once does not count: the smaller one of two in a row)
    R.slide = function (k, v) { var g = now[k]; if (!g) return; v = Math.abs(v); g.top = Math.max(g.top, Math.min(v, g.was)); g.was = v; };
    R.reset = function () { R.at = FIRST; last = []; now = {}; };
    return R;
  }

  var M = { bias: bias, curve: curve, clean: clean, low: low, high: high, reacher: reacher, X0: X0, PLAIN: PLAIN, TO: TO, FIRST: FIRST };
  if (typeof module === 'object' && module.exports) { module.exports = M; return; }
  root.SLLumiTouch = M;

  // ------------------------------------------------------------------ in the app
  var A = root.App; if (!A || !A.store) return;
  var G = ['slide', 'press', 'hit'], shape = {}, live = {};
  function read(g) { shape[g] = clean(g, A.store.get('lumi.' + g, null)); }
  // the old "Bend strength" (2.5.4: half steps for one key of sliding) was the same wish: it goes on as the amount
  if (A.store.get('lumi.slide', null) === null) { var old = Math.round(+A.store.get('midi.bendRange', 48) / 48); if (old > 1) A.store.set('lumi.slide', { n: Math.min(12, old) }); }
  G.forEach(read);
  var reach = reacher(+A.store.get('lumi.reach', FIRST), function (r) { A.store.set('lumi.reach', r); });

  function raw(b) { return (((b[2] << 7) | b[1]) - 8192) / 8192; }
  function way(v) { return clamp(v / (reach.at * NEARLY), -1, 1); }      // where the finger is on its way
  function turn(x) { var y = curve('slide', shape.slide, Math.abs(x)); return x < 0 ? -y : y; }
  function hit(v) {
    var s = shape.hit; if (v <= 0 || (s.m === 0.5 && s.x1 === 1 && s.y0 === 0)) return v;
    return clamp(Math.round(127 * curve('hit', s, v / 127)), 1, 127);
  }
  function press(v) { return v <= 0 ? low('press', shape.press) : curve('press', shape.press, v / 127); }
  function say(g, x, y, note) { live[g] = { x: x, y: y, note: note, at: performance.now() }; A.emit('lumi:feel', { g: g, x: x, y: y, note: note }); }
  // every message of a LUMI as it comes in (js/midi.js, before anybody else gets it): what the finger does. at = each channel
  // (a LUMI gives every key one of its own): how far its key is turned by the slide (x) and by the press (p), keys down (n)
  var at = {};
  function feel(id, b) {
    var t = b[0] & 0xF0, k = id + '|' + (b[0] & 15), a = at[k] || (at[k] = { x: 0, p: 0, n: 0, old: false }), v;
    if (t === 0x90 && b[2] > 0) {
      if (a.old) { a.x = 0; a.old = false; }          // no word about the slide since the last key came up: this one starts in tune
      a.p = 0; a.n++; reach.key(k, true); say('hit', b[2] / 127, hit(b[2]) / 127, b[1]);
    } else if (t === 0x80 || t === 0x90) {
      a.n = Math.max(0, a.n - 1); if (!a.n) a.old = true; a.p = 0; reach.key(k, false);
      ['slide', 'press'].forEach(function (g) { if (live[g] && live[g].x) say(g, 0, 0, null); });
    } else if (t === 0xE0) { v = raw(b); a.old = false; reach.slide(k, v); v = way(v); a.x = turn(v); say('slide', v, a.x, null); }
    else if (t === 0xA0 || t === 0xD0) { v = t === 0xA0 ? b[2] : b[1]; a.p = v > 0 ? press(v) : 0; say('press', v / 127, press(v), t === 0xA0 ? b[1] : null); }
  }
  // where a pitch wheel would stand for that key now, -1 to 1: the slide, and the press when that bends up
  function pressBends() { return shape.press.to === 'bend'; }
  function turnOf(id, c) { var a = at[id + '|' + c]; return a ? clamp(a.x + (pressBends() ? a.p : 0), -1, 1) : 0; }
  function set(g, patch) {
    var s = {}, k; for (k in shape[g]) s[k] = shape[g][k]; for (k in patch) s[k] = patch[k];
    s = clean(g, s); if (JSON.stringify(s) === JSON.stringify(shape[g])) return;
    shape[g] = s; A.store.set('lumi.' + g, s); A.emit('lumi:shape', { g: g });
  }
  // as far as the sound says, and the finger is measured anew
  function fit() { reach.reset(); A.store.set('lumi.reach', FIRST); set('slide', { n: null, x1: 1 }); }
  // (a second window of soundLAB has the same settings)
  root.addEventListener('storage', function (e) {
    if (!e || !e.key) return; if (e.key === 'guitarlab.lumi.reach') { reach.at = clamp(+A.store.get('lumi.reach', FIRST) || FIRST, 1e-4, 1); return; }
    G.forEach(function (g) { if (e.key === 'guitarlab.lumi.' + g) { read(g); A.emit('lumi:shape', { g: g }); } });
  });

  A.lumiTouch = {
    get: function (g) { return clean(g, shape[g]); }, set: set, fit: fit, feel: feel, live: live,
    turnOf: turnOf, pressBends: pressBends, press: press, hit: hit,
    get n() { return shape.slide.n; }, half: function () { return shape.slide.n || 2; }, get reach() { return reach.at; },
    // is there a LUMI to feel at all
    here: function () { var m = A.midi; return !!m && m.ready && (m.inputsHeard || []).some(function (p) { return /lumi/i.test(p.name || ''); }); }
  };
})(typeof window !== 'undefined' ? window : this);
