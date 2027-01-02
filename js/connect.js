/* CONNECT (1.3.1, a file of its own since 3.3; window.SLConnect; suites synthconnect, ipad-synth)
 *
 * What is missing between soundLAB and the synth, and the one step that fixes it: no Web MIDI in this browser, MIDI not
 * allowed yet, blocked, no output, or an output that is the LUMI's lights. Live sets shows it as a panel (paint), the
 * MODX Wave page asks for the state and shows its own cover. The browser's question comes only from a press on Connect;
 * autoConnect() connects without one where it was allowed before. Which port is what: js/rig.js.
 */
(function () {
  'use strict';
  var A = window.App, busy = false, denied = false, panels = [];
  function midi() { return A.midi; }
  function hub() { return window.SLMidiHub && SLMidiHub.api ? SLMidiHub.api : null; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function outs() { return (midi() && midi().outputs) || []; }
  function appleTouch() { var n = navigator; return /iPad|iPhone|iPod/.test(n.userAgent || '') || (n.platform === 'MacIntel' && n.maxTouchPoints > 1); }

  // {k: unsupported | off | busy | denied | noout | lumi | ok, out: the output's name}
  function state() {
    var m = midi(), h = hub();
    if (!m || !m.supported) return { k: 'unsupported' };
    if (!m.ready) return { k: busy ? 'busy' : denied ? 'denied' : 'off' };
    var name = h && h.hubOutName ? h.hubOutName() || '' : (m.outputName || '');
    if (!(h && h.hasOut ? h.hasOut() : m.hasOutput)) return { k: 'noout' };
    return { k: /lumi/i.test(name) ? 'lumi' : 'ok', out: name };
  }
  function connect() {
    var m = midi(); if (!m || !m.supported || m.ready || busy) return Promise.resolve(m && m.ready);
    busy = true; denied = false; repaint();
    return m.enable().then(function () { busy = false; repaint(); return true; }, function () { busy = false; denied = true; repaint(); return false; });
  }
  // a page opens: connect without a question when the browser already allows MIDI for this site (done = it has answered)
  function autoConnect() {
    var m = midi(), none = Promise.resolve(false); if (!m || !m.supported || m.ready || busy) return none;
    if (A.store.get('midi.wanted', false) || m.native) return connect();
    if (!navigator.permissions || !navigator.permissions.query) return none;
    return navigator.permissions.query({ name: 'midi', sysex: true }).then(function (s) {
      if (s.state === 'granted') return connect();
      if (s.state === 'denied') { denied = true; repaint(); }
      return false;
    }).catch(function () { return false; /* the query is optional */ });
  }

  // ---- the panel: [heading, text, what to press]
  function options(cur) { return outs().map(function (o) { var n = o.name || o.id; return '<option value="' + esc(o.id) + '"' + (n === cur ? ' selected' : '') + '>' + esc(n) + (/lumi/i.test(n) ? ' (key lights)' : '') + '</option>'; }).join(''); }
  function button(t) { return '<button type="button" class="btn primary st-big" data-conn="go">' + t + '</button>'; }
  function picker(first, cur) { return '<select class="st-connout" data-conn="out" aria-label="Synth output">' + first + options(cur) + '</select>'; }
  var TEXT = {
    unsupported: function () {
      return ['This browser can’t reach MIDI devices', appleTouch()
        ? 'Safari and Chrome on iPad and iPhone have no Web MIDI, so nothing here can reach the synth. Open soundLAB in a browser app that adds MIDI (MIDIWeb Browser or Web MIDI Browser in the App Store), with the synth on a USB camera adapter.'
        : 'Open soundLAB in Chrome or Edge to control your synth from here.', ''];
    },
    off: function () { return ['Connect your synth', 'Plug the synth in by USB and switch it on. The browser asks once for permission to use MIDI devices.', button('Connect')]; },
    busy: function () { return ['Waiting for the browser', 'Allow MIDI devices in the browser’s prompt by the address bar.', '']; },
    denied: function () { return ['MIDI is blocked for this site', 'Open the site settings from the icon left of the address, allow MIDI devices, then try again.', button('Try again')]; },
    noout: function () {
      return ['No synth output', outs().length ? 'MIDI is on. Choose your synth’s output:' : 'MIDI is on, but no output is listed. Plug the synth in by USB and switch it on; it appears here by itself.', outs().length ? picker('<option value="">Choose…</option>', '') : ''];
    },
    lumi: function (s) {
      var web = midi() && midi().platform === 'web';
      return ['Sending to the LUMI', 'The synth output is the LUMI key lights, which never get synth messages.' + (web ? '' : ' This device sends MIDI to one place at a time: the key lights stop while the synth has it (Settings › MIDI switches back).') + ' Choose your synth:', picker('', s.out)];
    }
  };
  function choose(id) {
    var m = midi(), h = hub(), extra = ''; if (!h) return;
    if (m && m.platform && m.platform !== 'web') {
      // the Android / iOS app has ONE output, shared with the key lights: move it to the synth (as Settings > MIDI does);
      // lights painted there as note-ons would PLAY, so they go off
      var port = outs().filter(function (o) { return String(o.id) === id; })[0];
      m.setOutput(port ? port.id : id);
      if (m.lightsOn && !m.lumi && m.setLedMode) { m.setLedMode('off'); extra = ' · key lights off'; }
    } else h.set('outId', id);
    A.emit('midi:state', {}); repaint();
    if (A.toast) A.toast('Synth out: ' + (h.hubOutName() || id) + extra);
  }
  // draw the panel into el (hidden while everything is fine); what it stands on gets .st-offline while nothing can go out
  function paint(el) {
    if (!el) return;
    if (panels.indexOf(el) === -1) {
      panels.push(el);
      el.addEventListener('click', function (e) { if (e.target.closest('[data-conn="go"]')) connect(); });
      el.addEventListener('change', function (e) { var s = e.target.closest('[data-conn="out"]'); if (s && s.value) choose(s.value); });
    }
    var s = state(), key = s.k + '|' + (s.out || '') + '|' + outs().length, c;
    if (el.parentElement) el.parentElement.classList.toggle('st-offline', s.k !== 'ok');
    el.dataset.k = s.k;
    if (s.k === 'ok') { el.hidden = true; return; }
    if (el.dataset.key === key && !el.hidden) return;           // an open select stays open
    c = TEXT[s.k](s); el.dataset.key = key;
    el.innerHTML = '<div class="st-connhead">' + esc(c[0]) + '</div><p class="st-connbody">' + esc(c[1]) + '</p>' + (c[2] ? '<div class="st-connact">' + c[2] + '</div>' : '');
    el.hidden = false;
  }
  function repaint() { panels = panels.filter(function (e) { return document.body.contains(e); }); panels.forEach(paint); }
  // something did not go out: the panel that says why shakes once
  function nudge(el) { if (!el || el.hidden) return; el.classList.remove('st-nudge'); void el.offsetWidth; el.classList.add('st-nudge'); }

  A.injectCSS('connect',
    '.st-conn{display:grid;gap:6px;padding:14px 16px;margin:0 0 12px;border-color:var(--accent-line);background:var(--accent-soft)}' +
    '.st-connhead{font:600 20px/1.2 var(--font-condensed);letter-spacing:.3px;color:var(--accent-ink)}.st-connbody{margin:0;font-size:14px;line-height:1.45}' +
    '.st-connact{display:flex;gap:8px;flex-wrap:wrap;margin-top:4px}.st-connact .st-big{flex:0 1 220px}.st-connout{min-height:44px;font-size:16px;min-width:220px;max-width:100%}' +
    '.st-big{flex:1;min-height:48px;font-size:15px;font-weight:600}.st-offline .st-lvgrid{opacity:.45}' +
    '@keyframes st-nudge{0%,100%{transform:none}25%{transform:translateX(-6px)}75%{transform:translateX(6px)}}.st-nudge{animation:st-nudge .3s ease 2}' +
    '@media (prefers-reduced-motion:reduce){.st-nudge{animation:none;outline:2px solid var(--accent)}}');
  ['midi:state', 'rig'].forEach(function (e) { A.on(e, repaint); });      // ports come and go, the synth answered (or went off)

  window.SLConnect = { state: state, connect: connect, autoConnect: autoConnect, paint: paint, nudge: nudge };
})();
