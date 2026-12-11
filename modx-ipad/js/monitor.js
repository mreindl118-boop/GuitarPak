/* MODX Controller - Module 2: Monitor ("Watch MIDI")
 * Live log of everything arriving from the MODX ports (and what this app sends).
 * Clock (F8) and Active Sensing (FE) arrive many times a second, so they are
 * only COUNTED, never written to the log.
 *
 * Public API (window.MC.monitor): init(), clear(), setPaused(bool)
 */
(function () {
  'use strict';
  var MC = window.MC;
  var MAX_LINES = 500;

  // Filter groups -> message kinds from MC.kindOf()
  var GROUPS = {
    note: ['note'],
    cc: ['cc', 'bend', 'pressure'],
    pc: ['pc', 'bank'],
    sysex: ['sysex'],
    other: ['transport', 'system', 'other']
  };
  var KIND_TO_GROUP = {};
  Object.keys(GROUPS).forEach(function (g) { GROUPS[g].forEach(function (k) { KIND_TO_GROUP[k] = g; }); });

  var state = {
    paused: false,
    port: 'all', // 'all' | 'control' | 'thru' | 'sent'
    filters: Object.assign({ note: true, cc: true, pc: true, sysex: true, other: true, sent: true }, MC.store.get('monitorFilters', {})),
    counters: {
      control: { clock: 0, sense: 0, ticks: [] , last: 0 },
      thru: { clock: 0, sense: 0, ticks: [], last: 0 }
    },
    queue: [],
    flushTimer: null,
    lines: 0
  };

  var logEl, counterEl, pauseBtn, pausedNote;

  function portLabel(role, portName) {
    if (role === 'control') return { simple: 'MODX', full: portName + ' (USB)' };
    if (role === 'thru') return { simple: 'Helix / MIDI jack', full: portName + ' (MIDI jack pass-through)' };
    if (role === 'sent') return { simple: 'Sent to MODX', full: 'Sent to ' + portName };
    return { simple: portName, full: portName };
  }

  function onIn(msg) {
    var kind = MC.kindOf(msg.data);
    var c = state.counters[msg.role];
    if (kind === 'clock') {
      if (c) {
        c.clock++; c.last = Date.now();
        c.ticks.push(msg.time);
        if (c.ticks.length > 25) c.ticks.shift();
      }
      return;
    }
    if (kind === 'sense') { if (c) c.sense++; return; }
    add(msg.role, msg.portName, msg.data, kind, false);
  }

  function onOut(msg) {
    var kind = MC.kindOf(msg.data);
    if (kind === 'clock' || kind === 'sense') return;
    add('sent', msg.portName, msg.data, kind, true);
  }

  function add(role, portName, data, kind, outgoing) {
    if (state.paused) return;
    if (outgoing && !state.filters.sent) return;
    if (!state.filters[KIND_TO_GROUP[kind] || 'other']) return;
    if (state.port !== 'all' && state.port !== role) return;
    state.queue.push({ role: role, portName: portName, data: data, when: new Date() });
    if (state.queue.length > MAX_LINES) state.queue.splice(0, state.queue.length - MAX_LINES);
    if (!state.flushTimer) state.flushTimer = setTimeout(flush, 60);
  }

  function flush() {
    state.flushTimer = null;
    if (!logEl) return;
    var frag = document.createDocumentFragment();
    // Newest at the top: build in reverse order.
    for (var i = state.queue.length - 1; i >= 0; i--) frag.appendChild(row(state.queue[i]));
    state.queue = [];
    var empty = MC.$('.log-empty', logEl);
    if (empty) empty.remove();
    logEl.insertBefore(frag, logEl.firstChild);
    while (logEl.children.length > MAX_LINES) logEl.removeChild(logEl.lastChild);
  }

  function row(item) {
    var r = MC.el('div', { class: 'log-row role-' + item.role });
    var lbl = portLabel(item.role, item.portName);
    r.appendChild(MC.el('span', { class: 'log-time' }, MC.timeText(item.when)));
    r.appendChild(MC.el('span', { class: 'log-port simple-only' }, lbl.simple));
    r.appendChild(MC.el('span', { class: 'log-port full-only' }, lbl.full));
    r.appendChild(MC.el('span', { class: 'log-text simple-only' }, MC.friendly(item.data)));
    r.appendChild(MC.el('span', { class: 'log-text full-only' }, MC.describe(item.data)));
    r.appendChild(MC.el('span', { class: 'log-hex full-only' }, MC.hex(item.data)));
    return r;
  }

  function bpm(c) {
    if (c.ticks.length < 25 || Date.now() - c.last > 1000) return null;
    var span = c.ticks[24] - c.ticks[0]; // 24 clock ticks = one beat
    return span > 0 ? Math.round(60000 / span) : null;
  }

  function renderCounters() {
    if (!counterEl) return;
    var parts = [];
    [['control', 'MODX'], ['thru', 'Helix / MIDI jack']].forEach(function (pair) {
      var c = state.counters[pair[0]];
      if (!c.clock && !c.sense) return;
      var t = pair[1] + ': tempo pulses (MIDI Clock) ' + c.clock.toLocaleString();
      var b = bpm(c);
      if (b) t += ' - about ' + b + ' BPM';
      t += '; keep-alive signals (Active Sensing) ' + c.sense.toLocaleString();
      parts.push(t);
    });
    counterEl.textContent = parts.length ? parts.join('\n') : 'No tempo pulses or keep-alive signals yet.';
  }

  function clear() {
    state.queue = [];
    if (logEl) {
      logEl.textContent = '';
      logEl.appendChild(MC.el('div', { class: 'log-empty' }, 'Nothing yet. Play a key on the MODX or change a preset on the Helix.'));
    }
    ['control', 'thru'].forEach(function (k) { var c = state.counters[k]; c.clock = 0; c.sense = 0; c.ticks = []; });
    renderCounters();
  }

  function setPaused(p) {
    state.paused = !!p;
    if (pauseBtn) {
      pauseBtn.textContent = state.paused ? 'Resume' : 'Pause';
      pauseBtn.setAttribute('aria-pressed', String(state.paused));
    }
    if (pausedNote) pausedNote.hidden = !state.paused;
  }

  function init() {
    logEl = MC.$('#monitor-log');
    counterEl = MC.$('#monitor-counters');
    pauseBtn = MC.$('#monitor-pause');
    pausedNote = MC.$('#monitor-paused-note');
    clear();

    pauseBtn.addEventListener('click', function () { setPaused(!state.paused); });
    MC.$('#monitor-clear').addEventListener('click', clear);

    MC.$$('[data-monitor-filter]').forEach(function (box) {
      var key = box.dataset.monitorFilter;
      box.checked = !!state.filters[key];
      box.addEventListener('change', function () {
        state.filters[key] = box.checked;
        MC.store.set('monitorFilters', state.filters);
      });
    });
    var portSel = MC.$('#monitor-port');
    portSel.addEventListener('change', function () { state.port = portSel.value; });

    MC.bus.on('midi-in', onIn);
    MC.bus.on('midi-out', onOut);
    setInterval(renderCounters, 500);
  }

  MC.monitor = { init: init, clear: clear, setPaused: setPaused };
})();
