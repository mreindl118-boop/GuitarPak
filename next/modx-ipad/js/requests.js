/* MODX Controller - "Ask for a change" box (footer)
 * Matt types what he wants; it is saved in this browser (localStorage) with the
 * time, the app version and where he was in the app. "Copy request" puts it on
 * the clipboard so he can paste it to his assistant.
 *
 * Public API (window.MC.requests): init(), list()
 */
(function () {
  'use strict';
  var MC = window.MC;
  var KEY = 'requests';

  function load() { var r = MC.store.get(KEY, []); return Array.isArray(r) ? r : []; }
  function save(list) { return MC.store.set(KEY, list); }

  function formatForCopy(r) {
    return 'request: ' + r.text + '\n(MODX Controller v' + r.version + ', ' + new Date(r.at).toLocaleString() +
      ', screen: ' + r.screen + ', ' + (r.full ? 'all controls shown' : 'simple view') + ')';
  }

  var listEl, noteEl, textEl;

  function flash(msg) {
    noteEl.textContent = msg;
    clearTimeout(flash.t);
    flash.t = setTimeout(function () { noteEl.textContent = ''; }, 5000);
  }

  function copy(r) {
    MC.copyText(formatForCopy(r)).then(function (ok) {
      flash(ok ? 'Copied. Paste it to your assistant.' : 'Could not copy automatically. Select the text and press Ctrl+C.');
    });
  }

  function render() {
    var items = load();
    listEl.textContent = '';
    items.slice().reverse().forEach(function (r) {
      var li = MC.el('li', { class: 'request-item' });
      li.appendChild(MC.el('div', { class: 'request-meta' }, new Date(r.at).toLocaleString() + ' - v' + r.version + ' - ' + r.screen));
      li.appendChild(MC.el('div', { class: 'request-text' }, r.text));
      var row = MC.el('div', { class: 'button-row' });
      var c = MC.el('button', { class: 'btn btn-small', type: 'button' }, 'Copy request');
      c.addEventListener('click', function () { copy(r); });
      var d = MC.el('button', { class: 'btn btn-small btn-quiet', type: 'button' }, 'Remove');
      d.addEventListener('click', function () {
        save(load().filter(function (x) { return x.at !== r.at; }));
        render();
      });
      row.appendChild(c); row.appendChild(d);
      li.appendChild(row);
      listEl.appendChild(li);
    });
    MC.$('#requests-count').textContent = items.length ? items.length + ' saved' : '';
  }

  function init() {
    listEl = MC.$('#request-list');
    noteEl = MC.$('#request-note');
    textEl = MC.$('#request-text');
    MC.$('#request-save').addEventListener('click', function () {
      var text = textEl.value.trim();
      if (!text) { flash('Type what you would like changed first.'); textEl.focus(); return; }
      var r = {
        at: Date.now(),
        text: text,
        version: MC.VERSION,
        screen: (MC.app && MC.app.currentViewName()) || 'Home',
        full: document.body.classList.contains('full-mode')
      };
      var items = load();
      items.push(r);
      if (!save(items)) { flash('Could not save in this browser. Use Copy request instead.'); }
      textEl.value = '';
      render();
      copy(r);
    });
    render();
  }

  MC.requests = { init: init, list: load, formatForCopy: formatForCopy };
})();
