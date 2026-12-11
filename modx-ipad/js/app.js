/* MODX Controller - app shell
 * Screens (views), the "Show all controls" switch, the connection light,
 * and the advanced Device panel. Starts every module.
 */
(function () {
  'use strict';
  var MC = window.MC;

  // Plain-language status text. light: ok | warn | bad | off
  var STATUS_TEXT = {
    idle: { light: 'off', short: 'Not connected', head: 'Not connected yet', body: 'Turn on the MODX, plug in its USB cable, then press "Connect to my MODX".', button: 'Connect to my MODX' },
    unsupported: { light: 'bad', short: 'MIDI not available', head: 'This browser cannot talk to the MODX', body: 'Please open this file in Google Chrome or Microsoft Edge on this computer.', button: 'Try again' },
    asking: { light: 'warn', short: 'Waiting for permission', head: 'Your browser is asking for permission', body: 'A small box at the top of the window asks to control your MIDI devices. Click "Allow".', button: 'Connect to my MODX' },
    denied: { light: 'bad', short: 'Permission blocked', head: 'MIDI permission was blocked', body: 'Click the icon at the left end of the address bar, set "MIDI devices" to Allow, reload the page, then press Try again.', button: 'Try again' },
    notfound: { light: 'bad', short: 'MODX not found', head: 'MODX not found - check the USB cable and turn it on', body: 'When the MODX is on and plugged in, this page notices by itself. You can also press Try again.', button: 'Try again' },
    busy: { light: 'bad', short: 'MODX busy', head: 'Another program is using the MODX - close FL Studio / other MIDI apps and press Try again', body: 'Windows lets only one program use the MODX at a time. Also close the Helix editor, Soundmondo or any other MIDI tab.', button: 'Try again' },
    checking: { light: 'warn', short: 'Checking...', head: 'Found the MODX, saying hello...', body: 'This takes a second.', button: 'Connect to my MODX' },
    connected: { light: 'ok', short: 'Connected', head: 'Connected to MODX', body: '', button: 'Check the connection again' },
    noanswer: { light: 'warn', short: 'No answer', head: 'The MODX is plugged in but did not answer', body: 'It may be set to listen to its MIDI jack instead of the computer (Gig Mode), or another program is using it. Close other music apps and press Try again.', button: 'Try again' },
    error: { light: 'bad', short: 'Problem', head: 'Something went wrong while connecting', body: 'Press Try again. If it keeps happening, use "Ask for a change" below and paste the error.', button: 'Try again' }
  };

  var MODE_TEXT = {
    'build-confirmed': 'Build Mode: the MODX is talking to this computer over USB. Your Helix messages come to the computer first (turn on Helix pass-through to send them on to the MODX).',
    'build-likely': 'Build Mode (most likely): the MODX is talking to this computer over USB.',
    'gig-likely': 'Maybe Gig Mode: the MODX may be listening to its MIDI jack (your Helix) instead of the computer.',
    'unknown': 'Mode not known yet.'
  };

  var VIEW_NAMES = { home: 'Home', sounds: 'Find a sound', monitor: 'Watch MIDI' };
  var currentView = 'home';

  function showView(name) {
    if (!VIEW_NAMES[name]) name = 'home';
    currentView = name;
    MC.$$('.view').forEach(function (v) { v.hidden = v.id !== 'view-' + name; });
    var h = MC.$('#view-' + name + ' h2');
    if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
    window.scrollTo(0, 0);
    MC.bus.emit('view-change', name);
  }

  function setFullMode(full) {
    document.body.classList.toggle('full-mode', full);
    var t = MC.$('#mode-toggle');
    t.setAttribute('aria-checked', String(full));
    t.textContent = full ? 'Hide extra controls' : 'Show all controls';
    MC.store.set('fullMode', full);
    MC.bus.emit('mode-change', full);
  }

  function renderStatus(s) {
    var t = STATUS_TEXT[s.status] || STATUS_TEXT.error;
    MC.$$('[data-light]').forEach(function (el) { el.dataset.light = t.light; });
    MC.$('#status-short').textContent = t.short;
    var head = t.head;
    if (s.status === 'connected' && s.identity) head = 'Connected to MODX - MODX found (version ' + s.identity.versionText + ')';
    MC.$('#status-head').textContent = head;
    MC.$('#status-body').textContent = t.body + (s.detail && s.status === 'error' ? ' (Details: ' + s.detail + ')' : '');
    MC.$('#connect-btn-label').textContent = t.button;

    MC.$('#mode-line').textContent = (s.hasAccess && s.status !== 'notfound') ? MODE_TEXT[s.mode] || MODE_TEXT.unknown : '';
    MC.$('#mode-reason').textContent = s.modeReason ? 'Why we think so: ' + s.modeReason : '';
    MC.$('#gig-help').hidden = s.mode !== 'gig-likely';
    if (s.mode === 'gig-likely') MC.$('#gig-help-details').open = true;

    // Advanced details
    var id = s.identity;
    MC.$('#identity-info').textContent = id
      ? 'Reply: ' + id.bytes + '\nMaker: ' + (id.isYamaha ? 'Yamaha (43)' : 'not Yamaha') + ', model code ' + id.familyText + ', version code ' + id.versionText
      : 'No identity reply yet.';
    MC.$('#thru-busy').hidden = !s.thruBusy;
  }

  function portOptions(sel, kind, role, def, current) {
    var list = MC.device.listPorts(kind);
    var saved = MC.device.getState().overrides[role] || '';
    sel.textContent = '';
    sel.appendChild(MC.el('option', { value: '' }, 'Automatic (' + def + ')'));
    list.forEach(function (p) {
      sel.appendChild(MC.el('option', { value: p.name }, p.name + (p.state !== 'connected' ? ' (unplugged)' : '')));
    });
    if (saved && !list.some(function (p) { return p.name === saved; })) {
      sel.appendChild(MC.el('option', { value: saved }, saved + ' (not found)'));
    }
    sel.value = saved;
    var usingEl = MC.$('#' + sel.id + '-using');
    if (usingEl) usingEl.textContent = current ? 'Using: ' + current.name + ' (' + current.connection + ')' : 'Using: none found';
  }

  function renderPorts(s) {
    var n = MC.device.PORT_NAMES;
    portOptions(MC.$('#port-control-in'), 'input', 'controlIn', n.control, s.ports.controlIn);
    portOptions(MC.$('#port-control-out'), 'output', 'controlOut', n.control, s.ports.controlOut);
    portOptions(MC.$('#port-thru-in'), 'input', 'thruIn', n.thru, s.ports.thruIn);
    var all = MC.device.listPorts('input').map(function (p) { return 'IN  ' + p.name + ' - ' + p.state + ', ' + p.connection; })
      .concat(MC.device.listPorts('output').map(function (p) { return 'OUT ' + p.name + ' - ' + p.state + ', ' + p.connection; }));
    MC.$('#port-list').textContent = all.length ? all.join('\n') : 'No MIDI ports seen yet.';
  }

  function renderBridgeNote() {
    var on = MC.bridge && MC.bridge.isEnabled();
    MC.$('#bridge-simple-note').hidden = !on;
  }

  function init() {
    MC.$('#app-version').textContent = 'v' + MC.VERSION;
    document.title = 'MODX Controller v' + MC.VERSION;

    MC.$$('[data-go]').forEach(function (b) {
      b.addEventListener('click', function () { showView(b.dataset.go); });
    });
    MC.$('#mode-toggle').addEventListener('click', function () {
      setFullMode(!document.body.classList.contains('full-mode'));
    });
    MC.$('#connect-btn').addEventListener('click', function () { MC.device.connect(); });
    MC.$('#hello-btn').addEventListener('click', function () { MC.device.sayHello(); });

    [['#port-control-in', 'controlIn'], ['#port-control-out', 'controlOut'], ['#port-thru-in', 'thruIn']].forEach(function (p) {
      MC.$(p[0]).addEventListener('change', function (e) { MC.device.setOverride(p[1], e.target.value); });
    });

    MC.$('#error-copy').addEventListener('click', function () { MC.copyText(MC.errors.join('\n\n')); });
    MC.$('#error-close').addEventListener('click', function () { MC.$('#error-panel').hidden = true; });

    MC.bus.on('device-status', renderStatus);
    MC.bus.on('device-ports', renderPorts);

    // Start modules one by one so a problem in one does not stop the others.
    [['monitor', MC.monitor], ['bridge', MC.bridge], ['sounds', MC.sounds], ['requests', MC.requests]].forEach(function (m) {
      try { if (m[1]) m[1].init(); else MC.reportError('module missing: ' + m[0], 'start'); }
      catch (e) { MC.reportError(e, 'starting ' + m[0]); }
    });
    MC.$('#bridge-toggle').addEventListener('click', renderBridgeNote);
    MC.bus.on('mode-change', renderBridgeNote);

    if (!MC.core()) MC.$('#core-missing').hidden = false;

    setFullMode(MC.flags.full || !!MC.store.get('fullMode', false));
    showView(MC.flags.view);
    renderStatus(MC.device.getState());
    renderPorts(MC.device.getState());
    if (!MC.device.supported()) renderStatus(Object.assign(MC.device.getState(), { status: 'unsupported' }));

    // Reconnect by itself if it worked before (or ?autoconnect=1).
    if (MC.flags.autoconnect || MC.store.get('connectedBefore', false)) MC.device.connect();

    if (MC.errors.length) {
      MC.$('#error-text').textContent = MC.errors.slice(-10).join('\n\n');
      MC.$('#error-panel').hidden = false;
    }
  }

  MC.app = { init: init, showView: showView, currentViewName: function () { return VIEW_NAMES[currentView]; } };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
