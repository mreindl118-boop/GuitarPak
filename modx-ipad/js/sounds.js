/* MODX Controller - Module 4: Sound Browser ("Find a sound")
 * Lists the MODX+ Preset Performances from app/data/catalog.js (window.MODX_CATALOG),
 * search + category chips + favorites, and one-tap "Play this sound", which sends
 * Bank Select MSB, Bank Select LSB, Program Change (built by MODXCore.performanceSelect).
 *
 * Public API (window.MC.sounds): init(), play(entry), getCatalog()
 */
(function () {
  'use strict';
  var MC = window.MC;
  var PAGE = 100; // rows rendered at a time (the catalog has 2000+ entries)

  var state = {
    catalog: [],
    catalogProblem: '',    // '' | 'missing' | 'empty'
    skipped: 0,
    mismatches: 0,
    query: '',
    category: 'all',       // 'all' | 'fav' | <mainCategory>
    sub: 'all',
    shown: PAGE,
    favorites: new Set(MC.store.get('favorites', [])),
    dryRun: false,
    channel: 1,
    lastKey: ''
  };

  var listEl, chipsEl, subChipsEl, resultEl, countEl, moreBtn;

  // Friendlier names for the MODX's own category labels (the originals show in "Show all controls").
  var FRIENDLY_CATEGORY = {
    'Syn Lead': 'Synth Lead',
    'Syn Comp': 'Synth Chords',
    'Chromatic Perc': 'Bells and Mallets',
    'Drum / Perc': 'Drums and Percussion',
    'Musical FX': 'Musical Effects',
    'Sound FX': 'Sound Effects',
    'Ethnic': 'World Instruments'
  };
  function catLabel(c) { return FRIENDLY_CATEGORY[c] || c; }

  function keyOf(e) { return e.msb + '-' + e.lsb + '-' + e.pc; }
  function isByte(n) { return Number.isInteger(n) && n >= 0 && n <= 127; }

  function loadCatalog() {
    var raw = window.MODX_CATALOG;
    if (!Array.isArray(raw)) { state.catalogProblem = 'missing'; return; }
    var out = [];
    raw.forEach(function (e) {
      if (!e || typeof e.name !== 'string' || !isByte(e.msb) || !isByte(e.lsb)) { state.skipped++; return; }
      var pc = isByte(e.pc) ? e.pc : (Number.isInteger(e.pcDisplay) ? e.pcDisplay - 1 : null);
      if (!isByte(pc)) { state.skipped++; return; }
      var pcDisplay = Number.isInteger(e.pcDisplay) ? e.pcDisplay : pc + 1;
      // Program numbers: wire 0-127, screen 1-128. Off-by-one is the #1 failure, so check it.
      if (pcDisplay !== pc + 1) { state.mismatches++; state.skipped++; return; }
      out.push({
        no: e.no, name: e.name.trim(),
        mainCategory: e.mainCategory || 'Other', subCategory: e.subCategory || '',
        msb: e.msb, lsb: e.lsb, pc: pc, pcDisplay: pcDisplay,
        flags: Array.isArray(e.flags) ? e.flags : [],
        search: (e.name + ' ' + (e.mainCategory || '') + ' ' + catLabel(e.mainCategory || '') + ' ' + (e.subCategory || '')).toLowerCase()
      });
    });
    state.catalog = out;
    if (!out.length) state.catalogProblem = 'empty';
  }

  function categories() {
    var seen = [];
    state.catalog.forEach(function (e) { if (seen.indexOf(e.mainCategory) === -1) seen.push(e.mainCategory); });
    return seen;
  }

  function matches() {
    var words = state.query.toLowerCase().split(/\s+/).filter(Boolean);
    return state.catalog.filter(function (e) {
      if (state.category === 'fav' && !state.favorites.has(keyOf(e))) return false;
      if (state.category !== 'all' && state.category !== 'fav' && e.mainCategory !== state.category) return false;
      if (state.sub !== 'all' && e.subCategory !== state.sub) return false;
      return words.every(function (w) { return e.search.indexOf(w) !== -1; });
    });
  }

  // ---- rendering --------------------------------------------------------
  function chip(label, value, active, attr) {
    var b = MC.el('button', { class: 'chip', type: 'button', 'aria-pressed': String(active) }, label);
    b.dataset[attr] = value;
    return b;
  }

  function renderChips() {
    chipsEl.textContent = '';
    chipsEl.appendChild(chip('All sounds', 'all', state.category === 'all', 'cat'));
    chipsEl.appendChild(chip('Favorites (' + state.favorites.size + ')', 'fav', state.category === 'fav', 'cat'));
    categories().forEach(function (c) { chipsEl.appendChild(chip(catLabel(c), c, state.category === c, 'cat')); });

    subChipsEl.textContent = '';
    if (state.category === 'all' || state.category === 'fav') { subChipsEl.hidden = true; return; }
    var subs = [];
    state.catalog.forEach(function (e) {
      if (e.mainCategory === state.category && e.subCategory && subs.indexOf(e.subCategory) === -1) subs.push(e.subCategory);
    });
    subChipsEl.hidden = subs.length < 2;
    subChipsEl.appendChild(chip('Any kind', 'all', state.sub === 'all', 'sub'));
    subs.forEach(function (s) { subChipsEl.appendChild(chip(s, s, state.sub === s, 'sub')); });
  }

  var STAR_SVG = '<svg viewBox="0 0 24 24" width="32" height="32" aria-hidden="true" focusable="false">' +
    '<path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6L2.5 9.4l6.6-.8z"/></svg>';

  function renderList() {
    listEl.textContent = '';
    if (state.catalogProblem) {
      var msg = state.catalogProblem === 'missing'
        ? 'The sound list is missing. The file app\\data\\catalog.js was not found, so there is nothing to show yet. Ask your assistant to add it.'
        : 'The sound list is empty or could not be read (app\\data\\catalog.js). Ask your assistant to check it.';
      listEl.appendChild(MC.el('div', { class: 'notice notice-warn' }, msg));
      countEl.textContent = '';
      moreBtn.hidden = true;
      return;
    }
    var all = matches();
    var rows = all.slice(0, state.shown);
    countEl.textContent = all.length === state.catalog.length
      ? state.catalog.length.toLocaleString() + ' sounds'
      : all.length.toLocaleString() + ' of ' + state.catalog.length.toLocaleString() + ' sounds match';
    if (!all.length) {
      listEl.appendChild(MC.el('div', { class: 'notice' }, state.category === 'fav' && !state.query
        ? 'No favorites yet. Tap the star next to a sound to keep it here.'
        : 'No sounds match. Try a shorter word, or tap "All sounds".'));
    }
    var frag = document.createDocumentFragment();
    rows.forEach(function (e) {
      var k = keyOf(e), fav = state.favorites.has(k);
      var row = MC.el('div', { class: 'sound-row' + (k === state.lastKey ? ' is-playing' : '') });
      row.dataset.key = k;
      var star = MC.el('button', { class: 'star', type: 'button', 'aria-pressed': String(fav), 'aria-label': (fav ? 'Remove ' : 'Add ') + e.name + (fav ? ' from' : ' to') + ' favorites', title: fav ? 'Favorite (tap to remove)' : 'Add to favorites' });
      star.innerHTML = STAR_SVG;
      star.dataset.action = 'fav';
      var info = MC.el('div', { class: 'sound-info' });
      info.appendChild(MC.el('div', { class: 'sound-name' }, e.name));
      info.appendChild(MC.el('div', { class: 'sound-cat' }, catLabel(e.mainCategory) + (e.subCategory ? ' / ' + e.subCategory : '')));
      info.appendChild(MC.el('div', { class: 'sound-tech full-only' },
        'MODX category ' + e.mainCategory + (e.subCategory ? '/' + e.subCategory : '') + ', bank ' + e.msb + '/' + e.lsb + ', program ' + e.pcDisplay + ' (sent as ' + e.pc + ')' + (e.no != null ? ', list no. ' + e.no : '') +
        (e.flags.length ? ', flags: ' + e.flags.join(', ') : '')));
      var play = MC.el('button', { class: 'btn btn-play', type: 'button' }, k === state.lastKey ? 'Playing - tap to resend' : 'Play this sound');
      play.dataset.action = 'play';
      row.appendChild(star); row.appendChild(info); row.appendChild(play);
      frag.appendChild(row);
    });
    listEl.appendChild(frag);
    moreBtn.hidden = all.length <= state.shown;
    moreBtn.textContent = 'Show more sounds (' + (all.length - state.shown).toLocaleString() + ' more)';
  }

  function renderSummary() {
    var el = MC.$('#catalog-summary');
    if (!el) return;
    if (state.catalogProblem) { el.textContent = 'No catalog loaded.'; return; }
    var counts = {};
    state.catalog.forEach(function (e) { counts[e.mainCategory] = (counts[e.mainCategory] || 0) + 1; });
    var banks = {};
    state.catalog.forEach(function (e) { banks[e.msb + '/' + e.lsb] = true; });
    var flagged = state.catalog.filter(function (e) { return e.flags.length; }).length;
    var lines = [
      'Entries loaded: ' + state.catalog.length + (state.skipped ? ' (skipped ' + state.skipped + ' unreadable or with a program-number mismatch: ' + state.mismatches + ')' : ' (none skipped)'),
      'Banks used (MSB/LSB): ' + Object.keys(banks).length + ' - ' + Object.keys(banks).join(', '),
      'Entries with flags: ' + flagged,
      'Per category: ' + Object.keys(counts).map(function (c) { return c + ' ' + counts[c]; }).join(', ')
    ];
    var approved = MC.store.get('catalogApproved', null);
    var approvedEl = MC.$('#catalog-approved');
    if (approvedEl) {
      approvedEl.textContent = !approved ? 'Not approved yet. Spot-check a few sounds against the MODX screen (tap the Performance name, then Property) before relying on it.'
        : approved.count === state.catalog.length ? 'You approved this list on ' + new Date(approved.at).toLocaleString() + '.'
        : 'The list changed since you approved it (' + approved.count + ' then, ' + state.catalog.length + ' now). Please check it again.';
    }
    el.textContent = lines.join('\n');
  }

  function setResult(text, kind, bytesText) {
    resultEl.hidden = false;
    resultEl.className = 'result result-' + (kind || 'ok');
    MC.$('#sound-result-text').textContent = text;
    var b = MC.$('#sound-result-bytes');
    b.textContent = bytesText ? 'Bytes: ' + bytesText : '';
    b.hidden = !bytesText;
  }

  // ---- actions ----------------------------------------------------------
  function play(e) {
    var core = MC.core();
    if (!core || typeof core.performanceSelect !== 'function') {
      setResult('Cannot play sounds yet: a needed part of the app (app\\lib\\midi-core.js) is missing. Ask your assistant to add it.', 'bad');
      return;
    }
    var msgs;
    try {
      msgs = core.performanceSelect({ msb: e.msb, lsb: e.lsb, pcDisplay: e.pcDisplay, channel: state.channel });
    } catch (err) {
      setResult('Could not prepare this sound: ' + err.message, 'bad');
      return;
    }
    // Gate: exactly CC0, CC32, PC on the chosen channel, with the catalog's numbers.
    var ch = state.channel - 1;
    var ok = Array.isArray(msgs) && msgs.length === 3 &&
      msgs[0][0] === (0xB0 | ch) && msgs[0][1] === 0 && msgs[0][2] === e.msb &&
      msgs[1][0] === (0xB0 | ch) && msgs[1][1] === 32 && msgs[1][2] === e.lsb &&
      msgs[2][0] === (0xC0 | ch) && msgs[2][1] === e.pc;
    var bytesText = Array.isArray(msgs) ? msgs.map(function (m) { return MC.hex(m); }).join(' | ') : '';
    if (!ok) {
      setResult('Safety check failed: the prepared message does not match this sound, so nothing was sent.', 'bad', bytesText);
      return;
    }
    var words = 'Bank ' + e.msb + '/' + e.lsb + ', sound #' + e.pcDisplay + ' - "' + e.name + '"' + (state.channel !== 1 ? ' on channel ' + state.channel : '');
    if (state.dryRun) {
      setResult('Dry run, nothing sent. Would send: ' + words, 'info', bytesText);
      return;
    }
    if (!MC.device.isConnected()) {
      setResult('Not connected. Press "Connect to my MODX" at the top of the home screen first.', 'warn');
      return;
    }
    for (var i = 0; i < msgs.length; i++) {
      var r = MC.device.send(msgs[i], { source: 'sound-browser' });
      if (!r.ok) {
        setResult('Could not send to the MODX. Check the connection light at the top.', 'bad', bytesText);
        return;
      }
    }
    state.lastKey = keyOf(e);
    setResult('Sent: ' + words + '. The MODX screen should now show this sound.', 'ok', bytesText);
    renderList();
  }

  function toggleFav(k) {
    if (state.favorites.has(k)) state.favorites.delete(k); else state.favorites.add(k);
    MC.store.set('favorites', Array.from(state.favorites));
    renderChips();
    renderList();
  }

  function init() {
    listEl = MC.$('#sound-list');
    chipsEl = MC.$('#sound-chips');
    subChipsEl = MC.$('#sound-subchips');
    resultEl = MC.$('#sound-result');
    countEl = MC.$('#sound-count');
    moreBtn = MC.$('#sound-more');

    loadCatalog();
    var byKey = {};
    state.catalog.forEach(function (e) { byKey[keyOf(e)] = e; });

    var search = MC.$('#sound-search');
    var t = null;
    search.addEventListener('input', function () {
      clearTimeout(t);
      t = setTimeout(function () { state.query = search.value; state.shown = PAGE; renderList(); }, 120);
    });
    MC.$('#sound-search-clear').addEventListener('click', function () {
      search.value = ''; state.query = ''; state.shown = PAGE; renderList(); search.focus();
    });
    chipsEl.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-cat]');
      if (!b) return;
      state.category = b.dataset.cat; state.sub = 'all'; state.shown = PAGE;
      renderChips(); renderList();
    });
    subChipsEl.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-sub]');
      if (!b) return;
      state.sub = b.dataset.sub; state.shown = PAGE;
      renderChips(); renderList();
    });
    listEl.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-action]');
      if (!b) return;
      var k = b.closest('.sound-row').dataset.key;
      if (b.dataset.action === 'fav') toggleFav(k);
      else if (b.dataset.action === 'play' && byKey[k]) play(byKey[k]);
    });
    moreBtn.addEventListener('click', function () { state.shown += PAGE; renderList(); });

    var dry = MC.$('#sound-dryrun');
    dry.checked = false;
    dry.addEventListener('change', function () { state.dryRun = dry.checked; });
    var chSel = MC.$('#sound-channel');
    for (var c = 1; c <= 16; c++) chSel.appendChild(MC.el('option', { value: String(c) }, 'Channel ' + c));
    chSel.value = '1';
    chSel.addEventListener('change', function () { state.channel = parseInt(chSel.value, 10) || 1; });

    // Advanced settings must never stay active while hidden: going back to Simple resets them.
    MC.bus.on('mode-change', function (full) {
      if (full) return;
      state.dryRun = false; dry.checked = false;
      state.channel = 1; chSel.value = '1';
    });

    MC.$('#catalog-approve').addEventListener('click', function () {
      MC.store.set('catalogApproved', { at: Date.now(), count: state.catalog.length });
      renderSummary();
    });

    renderChips();
    renderList();
    renderSummary();
  }

  MC.sounds = { init: init, play: play, getCatalog: function () { return state.catalog.slice(); } };
})();
