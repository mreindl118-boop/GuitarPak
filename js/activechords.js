/* soundLAB - ACTIVE CHORDS on every page (2.4, docs/SPOTIFY.md "Active chords").
 *
 * Follow Spotify's "Active chords" switch (js/nowplaying.js + js/chordfollow.js) hears the
 * chord of the moment in the song. This file SHOWS it everywhere, in one shared way:
 *   - the screen: html.chord-live + html.cp-<pc> classes. CSS dims every scale dot of the key
 *     and lights the chord's notes bright (Keys dots / keys, the Neck). Pure CSS, so pages that
 *     re-draw their keyboard or neck keep it without knowing about it.
 *   - the LUMI / key lights: App.midi.chord(pcs) - the keybed's chord layer (midi.js): the
 *     chord bright in its colors, the rest of the key dim.
 *   - a chord chip beside the key chip in the top bar (and in full screen): the chord now,
 *     big, and the next one when the song is remembered. A tap opens the key menu.
 * No new page, no new picker: it rides on the key the app already shows.
 *
 * App.activeChords {set(now, next, info), clear(), state()}; bus 'chord:active' {now, next,
 * name, nextName, pcs, why}. Hook window.SLActiveChords.
 */
(function () {
  'use strict';
  var App = window.App, Theory = window.Theory;
  if (!App || !Theory) return;
  var QUAL = { maj: [0, 4, 7], min: [0, 3, 7], dim: [0, 3, 6] };
  var cur = null, nxt = null, why = 'none', at = null, chips = [];

  function mod12(n) { return ((n % 12) + 12) % 12; }
  function tones(c) { return c ? QUAL[c.q].map(function (i) { return (c.root + i) % 12; }) : []; }
  // flats or sharps by the app key (G minor -> Bb, E major -> G#)
  function flats() {
    var r = App.store.get('fb.root', 9), sc = Theory.SCALES[App.store.get('fb.scale', 'minorPent')];
    r = typeof r === 'number' ? mod12(r) : 9;
    var parent = sc && sc.steps.indexOf(4) === -1 && sc.steps.indexOf(3) !== -1 ? mod12(r + 3) : r;
    return [1, 3, 5, 6, 8, 10].indexOf(parent) !== -1;
  }
  function name(c) { return c ? Theory.chordName(c.root, c.q, flats()) : ''; }

  // ---- the screen: classes on <html>, CSS does the rest
  var CSS =
    // Keys page dots: the key dims, the chord's notes stay bright with a ring
    'html.chord-live #pn-svg .pn-sdot{opacity:.26;transition:opacity .12s ease}' +
    'html.chord-live .fb-note{opacity:.26;transition:opacity .12s ease}' +
    'html.chord-live #pn-svg .pn-key[data-dc][style*="fill"]{transition:fill-opacity .12s ease;fill-opacity:.35}' +
    '';
  for (var pc = 0; pc < 12; pc++) {
    CSS += 'html.chord-live.cp-' + pc + ' #pn-svg .pn-sdot[data-pc="' + pc + '"]{opacity:1;stroke:#fff;stroke-width:2.5;filter:drop-shadow(0 0 5px rgba(255,255,255,.55))}' +
      'html.chord-live.cp-' + pc + ' #pn-svg .pn-key[data-dc][data-pc="' + pc + '"]{fill-opacity:1}' +
      // a chord note from outside the key (a borrowed chord): the key itself lights, ringed
      'html.chord-live.cp-' + pc + ' #pn-svg .pn-key:not([data-dc])[data-pc="' + pc + '"]{fill:#fbe9d0;stroke:var(--sl-accent);stroke-width:2.5}' +
      // the Neck: a ring on every position of the chord's notes (in or out of the key)
      'html.chord-live.cp-' + pc + ' .fb-jam-ring[data-pc="' + pc + '"]{opacity:.92}' +
      'html.chord-live.cp-' + pc + ' .fb-note[data-pc="' + pc + '"]{opacity:1}' +
      'html.chord-live.cp-' + pc + ' circle.fb-note[data-pc="' + pc + '"]{stroke:#fff;stroke-width:2.5;filter:drop-shadow(0 0 5px rgba(255,255,255,.55))}';
  }
  // the chord chip (top bar + full screen)
  CSS +=
    '.ac-chip{display:none;align-items:baseline;gap:6px;height:var(--h-ctl,36px);padding:0 12px;border-radius:999px;border:1px solid var(--sl-accent-line);' +
      'background:var(--sl-accent);color:var(--sl-accent-ink);font:700 19px/1 var(--font-condensed);letter-spacing:.2px;cursor:pointer;white-space:nowrap;' +
      'box-shadow:var(--sl-accent-glow);transition:transform .12s ease}' +
    'html.chord-live .ac-chip{display:inline-flex;align-items:center}' +
    '.ac-chip .ac-now{min-width:2.2ch;text-align:center}' +
    '.ac-chip .ac-next{font:600 13px/1 var(--font-condensed);opacity:.72}' +
    '.ac-chip .ac-next:empty{display:none}' +
    '.ac-chip.ac-pop{transform:scale(1.07)}' +
    '.ac-chip.ac-heard .ac-now::after{content:"";display:inline-block;width:6px;height:6px;margin-left:5px;border-radius:50%;background:currentColor;opacity:.55;vertical-align:middle}' +
    '.fs-dock .ac-chip{height:44px;font-size:24px;padding:0 16px}' +
    '@media (max-width: 640px){.tb-tools .ac-chip{height:34px;padding:0 9px;font-size:17px}.tb-tools .ac-chip .ac-next{display:none}}';

  function chipEl() {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'ac-chip';
    b.setAttribute('aria-live', 'polite');
    b.title = 'The chord playing now (Active chords). Tap for the key menu.';
    b.innerHTML = '<span class="ac-now"></span><span class="ac-next"></span>';
    b.addEventListener('click', function () { if (App.ctx) App.ctx(!App.ctx()); });
    return b;
  }
  function ensureChips() {
    var tools = document.getElementById('tabs'), ctx = document.getElementById('ctx-btn');
    if (tools && ctx && !document.getElementById('ac-chip')) { var a = chipEl(); a.id = 'ac-chip'; tools.insertBefore(a, ctx); }
    var dock = document.getElementById('fs-dock');
    if (dock && !dock.querySelector('.ac-chip')) { var f = chipEl(); f.id = 'ac-fschip'; dock.insertBefore(f, dock.firstChild); }
    chips = Array.prototype.slice.call(document.querySelectorAll('.ac-chip'));
  }

  var popT = null, lastName = '';
  function paint() {
    ensureChips();
    var html = document.documentElement, live = !!cur, i;
    html.classList.toggle('chord-live', live);
    var on = tones(cur);
    for (i = 0; i < 12; i++) html.classList.toggle('cp-' + i, on.indexOf(i) !== -1);
    var n = name(cur), nx = nxt && !(cur && nxt.root === cur.root && nxt.q === cur.q) ? name(nxt) : '';
    chips.forEach(function (c) {
      c.querySelector('.ac-now').textContent = n;
      c.querySelector('.ac-next').textContent = nx ? '→ ' + nx : '';
      c.classList.toggle('ac-heard', why === 'heard');
      c.setAttribute('aria-label', n ? 'Chord now: ' + n + (nx ? ', next ' + nx : '') : 'No chord');
    });
    if (n && n !== lastName) {
      chips.forEach(function (c) { c.classList.add('ac-pop'); });
      clearTimeout(popT); popT = setTimeout(function () { chips.forEach(function (c) { c.classList.remove('ac-pop'); }); }, 120);
    }
    lastName = n;
    if (App.midi && App.midi.chord) App.midi.chord(on);
  }

  function set(now, next, info) {
    cur = now && QUAL[now.q] ? { root: mod12(now.root), q: now.q } : null;
    nxt = next && QUAL[next.q] ? { root: mod12(next.root), q: next.q } : null;
    why = (info && info.why) || (cur ? 'heard' : 'none');
    at = cur && info && typeof info.t === 'number' ? info.t : null;   // song time (s) the chord began, for the song tutorial
    paint();
    App.emit('chord:active', state());
  }
  function clear() { set(null, null, { why: 'off' }); }
  function state() { return { now: cur, next: nxt, name: name(cur), nextName: name(nxt), pcs: tones(cur), why: why, t: at }; }

  function wire() {
    App.injectCSS ? App.injectCSS('activechords', CSS) : (function () { var s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); })();
    ensureChips();
    // the key moved: chord names re-spell (flats / sharps), full screen may have opened
    ['fb:set', 'fb:scale'].forEach(function (ev) { App.on(ev, function () { if (cur) paint(); }); });
    setInterval(function () { if (cur && document.getElementById('fs-dock') && !document.getElementById('ac-fschip')) paint(); }, 1000);
  }
  var api = { set: set, clear: clear, state: state, name: name };
  App.activeChords = api;
  window.SLActiveChords = api;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
})();
