/* soundLAB Gear - INBOX (2.7.0): files sent from soundLAB (Songs' "Play on
 * synth") arrive here over BroadcastChannel 'soundlab-gear' and open in the
 * MIDI Hub Player. Messages: {type 'hello', id} -> {type 'here', id};
 * {type 'file', id, name, buf | score} -> {type 'got', id, title} or
 * {type 'error', id, message}; Gear says {type 'ready'} once it has booted, for
 * a soundLAB window that had to open it. Loaded by gear.html only. */
(function () {
  'use strict';
  if (typeof BroadcastChannel === 'undefined') return;
  var ch = new BroadcastChannel('soundlab-gear');
  ch.onmessage = function (e) {
    var d = e.data || {};
    if (d.type === 'hello') { ch.postMessage({ type: 'here', id: d.id }); return; }
    if (d.type !== 'file') return;
    var pl = window.SLMidiHub && SLMidiHub.player;
    if (!pl) { ch.postMessage({ type: 'error', id: d.id, message: 'The MIDI Hub Player is not loaded in soundLAB Gear.' }); return; }
    var p;
    try { p = d.score ? Promise.resolve(pl.loadScore(d.score)) : pl.loadFile(d.name, d.buf); } catch (x) { p = Promise.reject(x); }
    p.then(function (sum) {
      pl.show();
      var title = (sum && sum.title) || d.name;
      if (window.App && App.toast) App.toast('From soundLAB Songs: ' + title + '. Press Play.', 6000);
      try { window.focus(); } catch (x) { /* the browser may not allow it */ }
      ch.postMessage({ type: 'got', id: d.id, title: title });
    }).catch(function (x) { ch.postMessage({ type: 'error', id: d.id, message: (x && x.message) || 'Could not open that file.' }); });
  };
  function ready() { ch.postMessage({ type: 'ready' }); }
  if (document.readyState === 'complete') setTimeout(ready, 0); else window.addEventListener('load', function () { setTimeout(ready, 300); });
})();
