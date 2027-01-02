/* THE LUMI SHOWS THE SPLIT (2.3; a file of its own since 3.3; window.SLLumiZones; suite lumizones)
 *
 * While the LUMI plays the synth and its keys do not all play the same Part, every key lights in the colour of the Part
 * it plays, as on the MODX Wave page; a key no Part plays stays dark. That is so with a key split of the MIDI page
 * (SLMidiHub.split) and with a MODX sound whose Parts lie side by side (App.modx.partsOf, js/modx.js). One Part
 * everywhere is no split: soundLAB's normal lights. On the pages PAGES only, the ones that are about the synth.
 * Only through the one keybed engine (App.midi.claim + light) and only for a LUMI: any other output could be a synth,
 * and that would play the lights.
 */
(function () {
  'use strict';
  var A = window.App, P = window.SLModxPaint; if (!A || !P) return;
  var PAGES = { modxwave: 1, liveset: 1, midihub: 1 }, lit = null, later = 0;       // lit: note -> colour, null = the keys are not ours

  // the LUMI's keys: note -> Part; null = no split
  function map() {
    var hub = window.SLMidiHub, h = hub && hub.api, up = h && h.lumiShift ? 12 * h.lumiShift() : 0;      // moved by octaves: a key plays what it plays there
    var sp = hub && hub.split ? hub.split.get() : null, r = A.midi.range(), out = {}, seen = {}, l, n, p;
    if (sp && (sp.on === false || (sp.port && !/lumi/i.test(sp.port)))) sp = null;                       // off, or a split of another keyboard
    l = !sp && A.modx ? A.modx.spans() : null;
    for (n = r.lo; n <= r.hi; n++) {
      if (sp) p = n + up < sp.at ? sp.parts[0] : sp.at2 && n + up < sp.at2 ? sp.parts[1] : 1;            // above the split: Part 1
      else p = l ? A.modx.partsOf(n + up, l)[0] || 0 : 0;
      if (p) { out[n] = p; seen[p] = 1; }
    }
    return Object.keys(seen).length > 1 ? out : null;
  }
  function paint() {
    clearTimeout(later); later = 0;
    var m = A.midi, d = m && m.displayState, r = A.rig, want = null, n, v; if (!m || !m.claim || !window.SLNotePalette) return;
    if (PAGES[A.active] && m.lumi && m.hasOutput && d && d.connected && r && r.keysToSynth()) want = map();
    if (!want) { if (lit) { lit = null; m.release('zones'); } return; }
    if (!lit) { m.claim('zones'); lit = {}; }
    for (n in lit) if (!want[n]) { m.dark(+n); delete lit[n]; }
    for (n in want) { v = SLNotePalette.nearest(P.hex(P.part(want[n]))); if (lit[n] !== v) { m.light(+n, v); lit[n] = v; } }
  }

  ['page', 'rig', 'midi:state', 'midi:range', 'midihub:split', 'midihub:lumishift'].forEach(function (e) { A.on(e, function () { paint(); }); });
  A.on('modx', function (n) { if (!later && (n.head || n.vals || n.via)) later = setTimeout(paint, 50); });      // (a pulled wave says so 60 times a second)
  ['lights:master', 'lights:painter'].forEach(function (e) { A.on(e, function () { if (lit) { lit = {}; paint(); } }); });

  window.SLLumiZones = { paint: paint, map: map, get lit() { return lit ? JSON.parse(JSON.stringify(lit)) : null; } };
})();
