/* MODX Controller - Module 3: Bridge ("Helix pass-through")
 * Build Mode only. When the MODX talks to the computer over USB, its 5-pin MIDI IN
 * (where the Helix is plugged in) arrives at the computer on MODX-3 instead of
 * reaching the MODX sound engine. The Bridge forwards MODX-3 IN -> MODX-1 OUT so
 * the Helix still changes MODX sounds while building.
 *
 * Off every time the app opens. Never forwards SysEx or Active Sensing.
 * Public API (window.MC.bridge): init(), setEnabled(bool), isEnabled()
 */
(function () {
  'use strict';
  var MC = window.MC;

  // Toggle -> message kinds from MC.kindOf()
  var TYPES = {
    pcbank: ['pc', 'bank'],
    cc: ['cc', 'bend', 'pressure'],
    notes: ['note'],
    clock: ['clock', 'transport']
  };
  var KIND_TO_TYPE = {};
  Object.keys(TYPES).forEach(function (t) { TYPES[t].forEach(function (k) { KIND_TO_TYPE[k] = t; }); });

  var state = {
    enabled: false,
    types: Object.assign({ pcbank: true, cc: true, notes: true, clock: false }, MC.store.get('bridgeTypes', {})),
    forwarded: 0,
    skipped: 0,
    latencies: [],
    lastText: '',
    failed: false
  };

  var statusEl, statsEl, toggleBtn;

  function onIn(msg) {
    if (!state.enabled || msg.role !== 'thru') return;
    var kind = MC.kindOf(msg.data);
    var type = KIND_TO_TYPE[kind];
    if (!type || !state.types[type]) { if (kind !== 'sense') state.skipped++; return; }
    // Clock is very frequent: forward it without logging it in the Monitor.
    var r = MC.device.send(msg.data, { quiet: kind === 'clock', source: 'bridge' });
    if (!r.ok) { state.failed = true; return; }
    state.failed = false;
    state.forwarded++;
    if (typeof msg.time === 'number' && msg.time > 0) {
      state.latencies.push(performance.now() - msg.time);
      if (state.latencies.length > 100) state.latencies.shift();
    }
    if (kind !== 'clock') state.lastText = MC.describe(msg.data);
  }

  function render() {
    if (!statsEl) return;
    var l = state.latencies;
    var lat = 'No messages passed yet.';
    if (l.length) {
      var avg = l.reduce(function (a, b) { return a + b; }, 0) / l.length;
      var max = Math.max.apply(null, l);
      lat = 'Delay added by the computer: about ' + avg.toFixed(1) + ' ms on average (worst ' + max.toFixed(1) + ' ms, last ' + l.length + ' messages).';
    }
    var lines = [
      'Passed to the MODX: ' + state.forwarded.toLocaleString() + ' messages. Not passed (switched off, or settings data): ' + state.skipped.toLocaleString() + '.',
      lat
    ];
    if (state.lastText) lines.push('Last one passed: ' + state.lastText);
    if (state.enabled && state.failed) lines.push('Could not send to the MODX. Check the connection at the top of the page.');
    statsEl.textContent = lines.join('\n');
  }

  function setEnabled(on) {
    state.enabled = !!on;
    if (toggleBtn) {
      toggleBtn.setAttribute('aria-checked', String(state.enabled));
      toggleBtn.textContent = state.enabled ? 'Helix pass-through is ON' : 'Helix pass-through is OFF';
    }
    if (statusEl) {
      statusEl.textContent = state.enabled
        ? 'On: messages from the Helix (MIDI jack, MODX-3) are passed to the MODX (MODX-1).'
        : 'Off: nothing is passed through. Turn it on while building so the Helix can still change MODX sounds.';
    }
  }

  function init() {
    statusEl = MC.$('#bridge-status');
    statsEl = MC.$('#bridge-stats');
    toggleBtn = MC.$('#bridge-toggle');
    toggleBtn.addEventListener('click', function () { setEnabled(!state.enabled); });
    MC.$$('[data-bridge-type]').forEach(function (box) {
      var key = box.dataset.bridgeType;
      box.checked = !!state.types[key];
      box.addEventListener('change', function () {
        state.types[key] = box.checked;
        MC.store.set('bridgeTypes', state.types);
      });
    });
    setEnabled(false);
    MC.bus.on('midi-in', onIn);
    setInterval(render, 500);
    render();
  }

  MC.bridge = { init: init, setEnabled: setEnabled, isEnabled: function () { return state.enabled; } };
})();
