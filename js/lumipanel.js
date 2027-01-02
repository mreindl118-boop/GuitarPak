/* ============================================================
 * soundLAB 3.5: THE LINES OF A LUMI KEY, TO PULL (window.SLLumiPanel; prefix lt-, styles in css/modxwave.css)
 * Slide, Press and Hit as three small pictures, the picked one big: the line from "nothing" (left) to "all of it" (right),
 * with round handles on it, and a dot that shows where the finger is right now. What the lines do: js/lumitouch.js; what
 * reaches the synth: js/midihub.js. It is mounted once, in the LUMI tab beside the wave (js/modxwave.js).
 *
 *   SLLumiPanel.mount(host, {said: fn}) -> {paint(), pick(g), says(), line(g, size)}     said() is called when says() has
 *   changed; line = the path of one of the three in a square of that size (the little one beside "Bend on")
 *
 * The handle at the right end: up and down = how much (Slide: half steps, 1 to 12), left and right = how far the finger has
 * to go for all of it. The one in the middle bends the line. Hit and Louder have one at the start too: how much is there
 * before the finger does anything. A double tap or a right-click puts a handle back. Arrow keys work on each of them.
 * ============================================================ */
(function () {
  'use strict';
  var A = window.App, M = window.SLLumiTouch; if (!A || !M || !A.lumiTouch) return;
  var T = A.lumiTouch, G = ['slide', 'press', 'hit'], NAME = { slide: 'Slide', press: 'Press', hit: 'Hit' };
  var ENDS = { slide: ['finger still', 'full slide'], press: ['soft', 'hard'], hit: ['soft', 'hard'] };
  var FAR = [1, 2, 3, 5, 7, 12], JOBS = [['off', 'Off'], ['own', 'Auto'], ['vibrato', 'Vibrato'], ['louder', 'Louder'], ['bend', 'Bend up']];
  var FEEL = [['light', 'Light', 0.76], ['plain', 'Normal', 0.5], ['heavy', 'Heavy', 0.27]];
  // a finger on a key: sliding sideways, pressing, hitting
  var FINGER = { slide: '<path d="M11 11L7 15l4 4M25 11l4 4-4 4"/>', press: '<circle cx="18" cy="15" r="9"/>', hit: '<path d="M18 2v8M14.5 7L18 10.5 21.5 7"/>' };
  for (var f in FINGER) FINGER[f] = '<svg class="lt-finger" viewBox="0 0 36 28" aria-hidden="true"><circle class="lt-tip" cx="18" cy="' + (f === 'hit' ? 19 : 15) + '" r="5"/>' + FINGER[f] + '</svg>';
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function steps(n) { return n + (n === 1 ? ' half step' : ' half steps'); }
  function text(n, s) { if (n.textContent !== s) n.textContent = s; }
  function attr(n, k, v) { v = String(v); if (n.getAttribute(k) !== v) n.setAttribute(k, v); }
  // how high the line ends in the picture: for a slide its half steps, closer together the more they are
  function rise(n) { return 0.3 + 0.7 * Math.log(n) / Math.log(12); }
  function fall(y) { return clamp(Math.round(Math.pow(12, clamp((y - 0.3) / 0.7, 0, 1))), 1, 12); }

  function mount(host, o) {
    var g = 'slide', drag = null, tap = { h: '', t: 0 }, raf = 0, hitAt = 0, before = '';
    host.classList.add('lt');
    host.innerHTML = '<div class="lt-tiles" role="group" aria-label="What your finger does on a LUMI key">' + G.map(function (k) {
      return '<button type="button" class="lt-tile" data-g="' + k + '">' + FINGER[k] + '<b>' + NAME[k] + '</b><span></span><div class="lt-mini"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path/><path/></svg><i></i></div></button>'; }).join('') + '</div>' +
      '<div class="lt-graph"><div class="lt-field"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="lt-grid" d="M25 0V100M50 0V100M75 0V100M0 100H100"/><path class="lt-fill"/><path class="lt-straight"/><path class="lt-line"/></svg>' +
        '<i class="lt-rod"></i><span class="lt-how"></span><div class="lt-grip" data-h="low" role="slider" tabindex="0"></div><div class="lt-grip" data-h="mid" role="slider" tabindex="0"></div><div class="lt-grip" data-h="end" role="slider" tabindex="0"></div><i class="lt-dot"><b></b></i></div>' +
        '<span class="lt-end lt-from"></span><span class="lt-end lt-to"></span></div><div class="lt-picks" role="group"></div>';
    var q = function (s) { return host.querySelector(s); }, all = function (s, n) { return Array.prototype.slice.call((n || host).querySelectorAll(s)); };
    var tiles = all('.lt-tile'), field = q('.lt-field'), how = q('.lt-how'), dot = q('.lt-dot'), rod = q('.lt-rod'), nowT = q('.lt-dot b'), picks = q('.lt-picks'), line = q('.lt-line'), fill = q('.lt-fill'), straight = q('.lt-straight'), grip = {};
    all('.lt-grip').forEach(function (n) { grip[n.dataset.h] = n; });

    function hub() { return window.SLMidiHub && SLMidiHub.api ? SLMidiHub.api : null; }
    function off(k) { return k === 'slide' ? !A.midi.bendOn : k === 'press' ? T.get('press').to === 'off' : false; }
    // as far as the sound itself bends: [least, most] of the Parts the keys play, null = not known
    function own() { var h = hub(); return h && h.bendFar ? h.bendFar() : null; }
    function top1(k, s) { if (k !== 'slide') return 1; var r = s.n ? null : own(); return rise(s.n || clamp(r ? r[0] : 2, 1, 12)); }
    function ownSays() { var r = own(); return !r ? '' : r[0] === r[1] ? steps(r[0]) : r[0] + ' to ' + steps(r[1]); }
    function feelOf(s) { var i; if (s.y0 || s.x1 < 1) return ''; for (i = 0; i < 3; i++) if (Math.abs(FEEL[i][2] - s.m) < 0.015) return FEEL[i][0]; return ''; }
    function short(k) {
      var s = T.get(k), i; if (off(k)) return 'off';
      if (k === 'slide') return s.n ? steps(s.n) : 'auto';
      if (k === 'press') { for (i = 0; i < JOBS.length; i++) if (JOBS[i][0] === s.to) return JOBS[i][1].toLowerCase(); }
      i = feelOf(s); return i === 'plain' ? 'normal' : i || 'your line';
    }
    // one sentence: what the picked line does
    function says() {
      var s = T.get(g), b = ownSays();
      if (g === 'slide') return off(g) ? 'Sliding sideways on a key does nothing' : 'Full slide = ' + (s.n ? steps(s.n) + ', up or down' : b ? 'the sound’s own ' + b : 'as far as the sound itself bends');
      if (g === 'hit') return 'How loud a soft or a hard hit plays';
      return { off: 'Pressing a key harder does nothing', own: 'Press harder = what the sound does with it', vibrato: 'Press harder = more vibrato (the Mod wheel)', louder: 'A key starts softer, swells as you press',
        bend: A.midi.bendOn ? 'Press harder = bend up, as far as a full slide' : 'Bend is off: switch it on at Slide' }[s.to];
    }
    function path(k, s, h, w) { var d = '', i, x; w = w || 100; for (i = 0; i <= 50; i++) { x = i / 50; d += (i ? 'L' : 'M') + (x * w).toFixed(2) + ' ' + (w - w * h * M.curve(k, s, x)).toFixed(2); } return d; }
    function place(n, x, y) { n.style.left = (x * 100).toFixed(2) + '%'; n.style.top = (100 - y * 100).toFixed(2) + '%'; }
    function pressed(n, on) { n.classList.toggle('on', on); attr(n, 'aria-pressed', on); }

    var picksOf = '';
    function paint() {
      var s = T.get(g), h = top1(g, s), x0 = M.X0[g], a = M.low(g, s), b = M.high(g, s), d = path(g, s, h), dead = off(g), mid = (x0 + s.x1) / 2, l, m, key;
      host.dataset.g = g; host.classList.toggle('off', dead);
      tiles.forEach(function (n) {
        var k = n.dataset.g, t = T.get(k); pressed(n, k === g); n.classList.toggle('off', off(k)); l = path(k, t, top1(k, t)); m = n.querySelectorAll('.lt-mini path'); attr(m[0], 'd', l + 'L100 100L0 100Z'); attr(m[1], 'd', l); text(n.children[2], short(k));
      });
      attr(line, 'd', d); attr(fill, 'd', d + 'L100 100L0 100Z'); attr(straight, 'd', 'M' + x0 * 100 + ' ' + (100 - 100 * h * a) + 'L' + s.x1 * 100 + ' ' + (100 - 100 * h * b));
      place(grip.end, s.x1, h * b); place(grip.mid, mid, h * M.curve(g, s, mid)); place(grip.low, 0, a); grip.low.hidden = !(g === 'hit' || (g === 'press' && s.to === 'louder'));
      // what the handles say
      attr(grip.mid, 'aria-label', 'How the line bends'); attr(grip.mid, 'aria-valuemin', 6); attr(grip.mid, 'aria-valuemax', 94); attr(grip.mid, 'aria-valuenow', Math.round(s.m * 100)); attr(grip.mid, 'aria-valuetext', Math.abs(s.m - 0.5) < 0.02 ? 'straight' : s.m < 0.5 ? 'starts gently' : 'starts quickly');
      attr(grip.end, 'aria-label', g === 'slide' ? 'How far a full slide bends' : 'How much at most'); attr(grip.end, 'aria-valuemin', g === 'slide' ? 1 : 10); attr(grip.end, 'aria-valuemax', g === 'slide' ? 12 : 100); attr(grip.end, 'aria-valuenow', g === 'slide' ? s.n || fall(h) : Math.round(b * 100));
      attr(grip.end, 'aria-valuetext', (g === 'slide' ? (s.n ? steps(s.n) : 'auto' + (ownSays() && ', ' + ownSays())) : Math.round(b * 100) + ' %') + (s.x1 < 0.995 ? ', after ' + Math.round(s.x1 * 100) + ' % of the way' : ''));
      attr(grip.low, 'aria-label', 'How much is there at the start'); attr(grip.low, 'aria-valuemin', 0); attr(grip.low, 'aria-valuemax', 90); attr(grip.low, 'aria-valuenow', Math.round(a * 100));
      text(how, g === 'slide' ? (s.n ? steps(s.n) : ownSays() || 'auto') : g === 'press' && b < 0.995 ? Math.round(b * 100) + ' %' : ''); how.classList.toggle('left', s.x1 < 0.5); place(how, s.x1, h * b);
      text(q('.lt-from'), ENDS[g][0]); text(q('.lt-to'), ENDS[g][1]);
      // the picks under it
      l = g === 'slide' ? [['off', 'Off'], ['own', 'Auto']].concat(FAR.map(function (n) { return [String(n), String(n)]; })) : g === 'press' ? JOBS : FEEL; key = g + l.length;
      if (key !== picksOf) { picksOf = key; attr(picks, 'aria-label', g === 'slide' ? 'How many half steps' : g === 'press' ? 'What pressing does' : 'How it feels'); picks.innerHTML = l.map(function (p) { return '<button type="button" class="mw-chip2" data-to="' + p[0] + '"' + (/^\d/.test(p[1]) ? ' aria-label="' + steps(+p[1]) + '"' : '') + '>' + p[1] + '</button>'; }).join(''); }
      all('button', picks).forEach(function (n) {
        var v = n.dataset.to; pressed(n, g === 'slide' ? (dead ? v === 'off' : s.n ? v === String(s.n) : v === 'own') : g === 'press' ? v === s.to : v === feelOf(s));
      });
      if (o && o.said && says() !== before) { before = says(); o.said(); }
      feel();
    }

    // ---- the finger: the dot on the big line, and one on each small one
    function feel() {
      var t = performance.now(), again = false;
      G.forEach(function (k, i) {
        var l = T.live[k], s = T.get(k), h = top1(k, s), x = l ? Math.abs(l.x) : 0, old = k === 'hit' ? l && t - l.at > 1300 : !x, on = !!l && !old && !off(k), m = tiles[i].querySelector('i'), y;
        if (on && k === 'hit') again = true;
        m.classList.toggle('on', on); y = M.curve(k, s, x); if (on) { m.style.setProperty('--lt-x', x.toFixed(3)); m.style.setProperty('--lt-y', (y * h).toFixed(3)); }
        if (k !== g) return;
        [dot, rod, how].forEach(function (n) { n.classList.toggle('on', on); }); if (!on) return;
        place(dot, x, y * h); rod.style.left = (x * 100).toFixed(2) + '%'; rod.style.top = (100 - 100 * y * h).toFixed(2) + '%';
        text(nowT, k === 'slide' ? bentSays(l, s) : k === 'hit' ? String(Math.max(1, Math.round(y * 127))) : Math.round(y * 100) + ' %');
      });
      if (again) { clearTimeout(hitAt); hitAt = setTimeout(soon, 400); }
    }
    function bentSays(l, s) { var r = s.n ? null : own(), v = Math.round(M.curve('slide', s, Math.abs(l.x)) * (s.n || (r ? r[0] : 2)) * 10) / 10; return (l.x < 0 && v ? '−' : v ? '+' : '') + v; }
    function soon() { if (!raf && host.offsetParent) raf = requestAnimationFrame(function () { raf = 0; feel(); }); }

    // ---- the handles
    function move(h, x, y) {
      var s = T.get(g), x0 = M.X0[g], a = M.low(g, s), b = M.high(g, s), top, p = {};
      if (h === 'mid') { top = top1(g, s); p.m = clamp((y / top - a) / Math.max(0.05, b - a), 0.06, 0.94); if (Math.abs(p.m - 0.5) < 0.02) p.m = 0.5; }
      else if (h === 'low') p.y0 = clamp(y, 0, 0.9) < 0.015 ? 0 : clamp(y, 0, 0.9);
      else { p.x1 = clamp(x, 0.2, 1); if (p.x1 > 0.975) p.x1 = 1; if (g === 'slide') p.n = fall(y); else if (b !== 1 || (g === 'press' && (s.to === 'vibrato' || s.to === 'own'))) p.y1 = clamp(y, 0.1, 1) > 0.975 ? 1 : clamp(y, 0.1, 1); }
      if (x0 && p.x1 && p.x1 < x0 + 0.1) p.x1 = x0 + 0.1;
      if (g === 'slide' && off(g)) A.midi.setBendOn(true);
      T.set(g, p);
    }
    function back(h) {
      var d = M.PLAIN[g]; if (h === 'mid') T.set(g, { m: d.m }); else if (h === 'low') T.set(g, { y0: d.y0 });
      else if (g === 'slide') T.fit(); else T.set(g, { x1: 1, y1: 1 });
    }
    function at(e) { var r = field.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: 1 - (e.clientY - r.top) / r.height, r: r }; }
    function nearest(e) {
      var best = null, far = e.pointerType === 'touch' ? 31 : 60;
      all('.lt-grip').forEach(function (n) { if (n.hidden) return; var r = n.getBoundingClientRect(), d = Math.hypot(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2); if (d < far) { far = d; best = n; } });
      return best;
    }
    q('.lt-graph').addEventListener('pointerdown', function (e) {
      if (e.button > 0 || drag) return; var n = nearest(e), p, r; if (!n) return; e.preventDefault();
      if (tap.h === n.dataset.h + g && performance.now() - tap.t < 350) { tap.h = ''; back(n.dataset.h); return; }
      tap = { h: n.dataset.h + g, t: performance.now() };
      r = n.getBoundingClientRect(); p = at(e);
      drag = { h: n.dataset.h, id: e.pointerId, n: n, dx: p.x - (r.left + r.width / 2 - p.r.left) / p.r.width, dy: p.y - 1 + (r.top + r.height / 2 - p.r.top) / p.r.height, x: e.clientX, y: e.clientY, far: false };
      n.classList.add('held'); n.focus({ preventScroll: true }); try { n.setPointerCapture(e.pointerId); } catch (x) { /* a made-up event */ }
    });
    host.addEventListener('pointermove', function (e) {
      if (!drag || drag.id !== e.pointerId) return; if (!drag.far && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 3) return;
      drag.far = true; tap.h = ''; var p = at(e); move(drag.h, p.x - drag.dx, p.y - drag.dy);
    });
    function up(e) { if (drag && (!e || drag.id === e.pointerId)) { drag.n.classList.remove('held'); drag = null; } }
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (n) { host.addEventListener(n, up); });
    window.addEventListener('blur', function () { up(); });
    host.addEventListener('contextmenu', function (e) { var n = e.target.closest('.lt-graph') && nearest(e); if (n) { e.preventDefault(); back(n.dataset.h); } });
    host.addEventListener('keydown', function (e) {
      var n = e.target.closest('.lt-grip'), h, s, d, v; if (!n || e.ctrlKey || e.metaKey || e.altKey) return; h = n.dataset.h; s = T.get(g);
      d = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowRight: [1, 0], ArrowLeft: [-1, 0] }[e.key];
      if (e.key === 'Delete' || e.key === 'Backspace') back(h);
      else if (!d) return;
      else if (h === 'mid') T.set(g, { m: s.m + 0.04 * (d[1] || d[0]) });
      else if (h === 'low') T.set(g, { y0: s.y0 + 0.04 * (d[1] || d[0]) });
      else if (d[0]) T.set(g, { x1: s.x1 + 0.05 * d[0] });
      else if (g === 'slide') { v = s.n || fall(top1(g, s)); T.set(g, { n: clamp(v + d[1], 1, 12) }); }
      else if (s.y1 !== undefined) T.set(g, { y1: s.y1 + 0.05 * d[1] });
      e.preventDefault(); e.stopPropagation();
    });
    host.addEventListener('click', function (e) {
      var n = e.target.closest('button'), v; if (!n) return;
      if (n.dataset.g) { pick(n.dataset.g); return; }
      v = n.dataset.to; if (!v) return;
      if (g === 'slide') { if (v === 'off') A.midi.setBendOn(false); else { T.set('slide', { n: v === 'own' ? null : +v }); if (!A.midi.bendOn) A.midi.setBendOn(true); } }
      else if (g === 'press') { T.set('press', { to: v }); if (v === 'bend' && !A.midi.bendOn) A.midi.setBendOn(true); }
      else FEEL.forEach(function (f) { if (f[0] === v) T.set('hit', { m: f[2], x1: 1, y0: 0 }); });
      paint();
    });
    function pick(k) { if (G.indexOf(k) < 0 || k === g) return; up(); g = k; paint(); }

    A.on('lumi:feel', soon);
    ['lumi:shape', 'midi:bendon'].forEach(function (n) { A.on(n, function () { if (host.offsetParent) paint(); }); });
    return { paint: paint, pick: pick, says: says, line: function (k, w) { return path(k, T.get(k), 1, w); }, get g() { return g; } };
  }
  window.SLLumiPanel = { mount: mount, rise: rise, fall: fall };
})();
