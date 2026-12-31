/* soundLAB PRACTICE > TODAY (page 'practiceplan', prefix pp-; docs/PRACTICE-PLAN.md).
 * 3.0: ONE practice session with two lanes, Technique and Songs. This file is
 * the page around it: the head, the setup card and the lanes (both drawn by
 * js/practicesession.js, which this mounts), and two folds:
 *   TEACHER'S NOTES (#pp-notesd): a text box + Paste + the link to the teacher's
 *     doc + Clear. Saved at once (no review step). window.SLTeacherNotes.parse
 *     ({ text, html }) (js/teachernotes.js, optional) sorts them into technique
 *     notes, a method list and songs; the session shows them beside its blocks
 *     and puts the songs in its picker. Without the parser the text is kept as
 *     it is. The notes stay on this device: store pp.notes / pp.link, never
 *     synced, never fetched (the link is a bookmark that opens in a new tab).
 *   RANDOM IDEAS (#pp-prompts): the random practice prompts, as they have worked
 *     since 2.5.1 (the owner asked to keep them): the same four buttons, the same
 *     six challenges, nothing stored.
 * Gone with 3.0: students, the mapped plan with Review / Accept, its second block
 * list, the gap list and the week grid. Their data (pp.students, pp.active,
 * pp.sessions, pp.history, pp.gaps, pp.running) has no reader and no writer
 * here and is NEVER deleted or rewritten: the live app shares the storage and
 * still uses it. One exception, once (marker pp.notes3): the old active
 * student's doc link and notes text are read into pp.link / pp.notes. */
(function () {
  'use strict';
  var MAX_TEXT = 128 * 1024, MAX_HTML = 2 * 1024 * 1024;
  var SKILLS = ['five', 'scale', 'chords', 'theory', 'improv', 'other'];
  var SKILL = { five: 'Five-finger', scale: 'Scales', chords: 'Chords', theory: 'Theory', improv: 'Improvise', other: 'Other' };
  var message = '', undo = null, saveTimer = null;
  function el(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function say(msg) { message = msg || ''; var s = el('pp-status'); if (s) s.textContent = message; }

  /* ---------- the teacher's notes ---------- */
  function validLink(value) {
    if (!String(value || '').trim()) return '';
    try { var u = new URL(String(value).trim()); if (u.protocol === 'https:' && u.hostname === 'docs.google.com' && /^\/document\/(?:u\/\d+\/)?d\/[A-Za-z0-9_-]+(?:\/|$)/.test(u.pathname)) return u.origin + u.pathname; } catch (e) { /* invalid */ }
    throw new Error('Use an https://docs.google.com/document/d/… link, or leave it blank.');
  }
  function str(v, max) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max); }
  function lines(a, max, len) { return (Array.isArray(a) ? a : []).map(function (t) { return str(t, len); }).filter(Boolean).slice(0, max); }
  // a web link the notes carry on a line: kept only when it is a plain http(s) address
  function webLink(h) { h = String(h == null ? '' : h).trim(); return /^https?:\/\/[^\s"'<>]+$/i.test(h) ? h.slice(0, 600) : ''; }
  // what the parser gave, cut to the shape this page shows (it is stored and painted:
  // nothing else gets through). The sizes are the parser's own, so no line is lost here.
  function clean(p) {
    if (!p || typeof p !== 'object') return null;
    function note(o, src) { var h = webLink(src.href); if (h) o.href = h; return o; }
    return {
      technique: (Array.isArray(p.technique) ? p.technique : []).map(function (t) {
        return t && typeof t === 'object' ? note({ skill: SKILLS.indexOf(t.skill) >= 0 ? t.skill : 'other', text: str(t.text, 400), red: !!t.red }, t) : null;
      }).filter(function (t) { return t && t.text; }).slice(0, 150),
      method: lines(p.method, 30, 160),
      songs: (Array.isArray(p.songs) ? p.songs : []).map(function (s) {
        return s && typeof s === 'object' ? { name: str(s.name, 120), red: !!s.red, notes: (Array.isArray(s.notes) ? s.notes : []).map(function (n) {
          if (typeof n === 'string') n = { text: n };
          if (!n || typeof n !== 'object') return null;
          var ch = Array.isArray(n.chords) ? lines(n.chords, 32, 12) : [];
          return note({ text: str(n.text, 400), chords: ch.length ? ch : null }, n);
        }).filter(function (n) { return n && n.text; }).slice(0, 80) } : null;
      }).filter(function (s) { return s && s.name; }).slice(0, 80),
      rest: lines(p.rest, 300, 400)
    };
  }
  function parse(text, html) {
    if (!window.SLTeacherNotes || !window.SLTeacherNotes.parse || !String(text || '').trim()) return null;
    try { return clean(window.SLTeacherNotes.parse({ text: String(text), html: html ? String(html).slice(0, MAX_HTML) : '' })); } catch (e) { return null; }
  }
  function notes() {
    var n = App.store.get('pp.notes', null);
    return n && typeof n === 'object' && typeof n.text === 'string' ? { text: n.text, parsed: clean(n.parsed), at: +n.at || 0 } : { text: '', parsed: null, at: 0 };
  }
  // the notes as the session reads them: always the four lists
  function teacher() { return notes().parsed || { technique: [], method: [], songs: [], rest: [] }; }
  function link() { try { return validLink(App.store.get('pp.link', '')); } catch (e) { return ''; } }
  function changed() { paintNotes(); if (App.practiceSession) App.practiceSession.repaint(); App.emit('practiceplan:notes', { at: notes().at }); }
  // saved at once. html = the page's own markup of a paste (the parser reads this
  // week's red text from it); it is parsed and dropped, only the text is kept.
  function setNotes(text, html) {
    text = String(text == null ? '' : text);
    if (text.length > MAX_TEXT) { say('That is too long. Keep the notes under 128 KB.'); return false; }
    var old = notes();
    if (!html && old.text === text && (old.parsed || !window.SLTeacherNotes)) return true; // nothing new
    if (!text.trim()) App.store.set('pp.notes', { text: '', parsed: null, at: 0 });
    else App.store.set('pp.notes', { text: text, parsed: parse(text, html), at: Date.now() });
    changed(); return true;
  }
  function clearNotes() {
    var old = notes(); clearTimeout(saveTimer);
    undo = old.text ? old : null;
    App.store.set('pp.notes', { text: '', parsed: null, at: 0 });
    if (el('pp-notes')) el('pp-notes').value = '';
    say(undo ? 'Notes cleared.' : ''); changed();
  }
  function undoClear() { if (!undo) return; App.store.set('pp.notes', undo); undo = null; if (el('pp-notes')) el('pp-notes').value = notes().text; say('Notes are back.'); changed(); }
  function setLink(value) {
    try { var l = validLink(value); App.store.set('pp.link', l); say(l ? 'Link saved.' : ''); paintNotes(); return true; } catch (e) { say(e.message); return false; }
  }
  // a page's markup as plain lines (parsed in a document of its own: nothing is
  // loaded or run, and it never touches this page)
  function htmlToText(html) {
    try {
      var doc = new DOMParser().parseFromString(String(html).slice(0, MAX_HTML), 'text/html'), out = [];
      (function walk(n) {
        for (var c = n.firstChild; c; c = c.nextSibling) {
          if (c.nodeType === 3) { out.push(c.nodeValue.replace(/\s+/g, ' ')); continue; }
          if (c.nodeType !== 1 || /^(SCRIPT|STYLE|HEAD|META|TITLE)$/.test(c.tagName)) continue;
          if (c.tagName === 'BR') { out.push('\n'); continue; }
          var block = /^(P|DIV|LI|H[1-6]|TR|UL|OL|TABLE|SECTION|BLOCKQUOTE)$/.test(c.tagName);
          if (block) out.push('\n');
          walk(c);
          if (block) out.push('\n');
        }
      })(doc.body);
      return out.join('').replace(/[ \t]+\n/g, '\n').replace(/\n[ \t]+/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    } catch (e) { return ''; }
  }
  // the Paste button: the clipboard's text, with its markup when the browser hands it over
  async function pasteClip() {
    var text = '', html = '', clip = navigator.clipboard, byHand = 'Tap in the box and paste there (Ctrl+V).';
    try {
      if (clip && clip.read) {
        var items = await clip.read(), i, it;
        for (i = 0; i < items.length; i++) {
          it = items[i];
          if (!html && it.types.indexOf('text/html') >= 0) html = await (await it.getType('text/html')).text();
          if (!text && it.types.indexOf('text/plain') >= 0) text = await (await it.getType('text/plain')).text();
        }
      } else if (clip && clip.readText) text = await clip.readText();
      else { say(byHand); if (el('pp-notes')) el('pp-notes').focus(); return false; }
    } catch (e) {
      try { text = await clip.readText(); html = ''; } catch (e2) { say(byHand); if (el('pp-notes')) el('pp-notes').focus(); return false; }
    }
    if (!String(text).trim() && html) text = htmlToText(html);
    if (!String(text).trim()) { say('Nothing to paste. Copy your teacher’s notes first.'); return false; }
    if (!setNotes(text, html)) return false;
    undo = null; el('pp-notes').value = notes().text; say('Pasted and saved.'); paintNotes();
    return true;
  }
  // a paste into the box by hand keeps the markup too, when it replaces everything in the box
  function onPaste(e) {
    var cd = e.clipboardData, box = e.target, html = '';
    if (!cd) return;
    try { html = cd.getData('text/html') || ''; } catch (x) { html = ''; }
    if (!html || (box.value.trim() && !(box.selectionStart === 0 && box.selectionEnd === box.value.length))) return; // plain text: the input handler saves it
    var text = ''; try { text = cd.getData('text/plain') || ''; } catch (x) { text = ''; }
    if (!text.trim()) text = htmlToText(html);
    if (!text.trim()) return;
    e.preventDefault();
    if (!setNotes(text, html)) return;
    undo = null; box.value = notes().text; say('Pasted and saved.'); paintNotes();
  }
  // once: the old plan's active student had the link and the notes (see the head of this file)
  function migrate() {
    if (App.store.get('pp.notes3', false)) return;
    try {
      var all = App.store.get('pp.students', null), id = App.store.get('pp.active', null), s = null;
      if (Array.isArray(all)) s = all.filter(function (u) { return u && u.id === id; })[0] || all[0] || null;
      if (s) {
        if (!App.store.get('pp.link', '') && typeof s.docUrl === 'string' && s.docUrl) { try { var l = validLink(s.docUrl); if (l) App.store.set('pp.link', l); } catch (e) { /* not a doc link */ } }
        var src = s.plan && typeof s.plan.source === 'string' ? s.plan.source.slice(0, MAX_TEXT) : '';
        if (src.trim() && !notes().text) App.store.set('pp.notes', { text: src, parsed: parse(src, ''), at: Date.now() });
      }
    } catch (e) { /* older data in a shape this does not know: left alone */ }
    App.store.set('pp.notes3', true);
  }
  function count(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  function paintNotes() {
    var box = el('pp-notes'); if (!box) return;
    var n = notes(), p = n.parsed, l = link(), sub = '', found = '', list = '';
    if (document.activeElement !== box && box.value !== n.text) box.value = n.text;
    if (document.activeElement !== el('pp-link')) el('pp-link').value = l;
    el('pp-doc').hidden = !l; if (l) el('pp-doc').href = l; else el('pp-doc').removeAttribute('href');
    el('pp-clear').hidden = !n.text; el('pp-undo').hidden = !undo;
    if (!n.text.trim()) { sub = 'Paste your lesson notes here'; found = ''; }
    else if (!p) { var k = n.text.split(/\n/).filter(function (t) { return t.trim(); }).length; sub = count(k, 'line', 'lines') + ' saved'; found = 'Saved ' + count(k, 'line', 'lines') + '.'; }
    else {
      var red = p.technique.filter(function (t) { return t.red; }).length + p.songs.filter(function (s) { return s.red; }).length;
      sub = count(p.technique.length, 'technique note', 'technique notes') + ' · ' + count(p.songs.length, 'song', 'songs');
      found = 'Found ' + count(p.technique.length, 'technique note', 'technique notes') + ' and ' + count(p.songs.length, 'song', 'songs') + '.' + (red ? ' ' + red + ' for this week.' : '');
      if (p.technique.length) list += '<h3>Technique</h3><ul>' + p.technique.map(function (t) { return '<li><b>' + SKILL[t.skill] + '</b>' + (t.red ? '<i class="pp-week">This week</i>' : '') + '<span>' + esc(t.text) + (t.href ? ' <a class="pp-link" href="' + esc(t.href) + '" target="_blank" rel="noopener noreferrer">Open the link</a>' : '') + '</span></li>'; }).join('') + '</ul>';
      if (p.method.length) list += '<h3>How to practice</h3><ul>' + p.method.map(function (t) { return '<li><span>' + esc(t) + '</span></li>'; }).join('') + '</ul>';
      if (p.songs.length) list += '<h3>Songs</h3><ul>' + p.songs.map(function (s) { return '<li><b>' + esc(s.name) + '</b>' + (s.red ? '<i class="pp-week">This week</i>' : '') + '<span>' + count(s.notes.length, 'note', 'notes') + '</span></li>'; }).join('') + '</ul>';
      if (p.rest.length) list += '<p class="pp-muted">' + count(p.rest.length, 'more line is', 'more lines are') + ' kept as written.</p>';
    }
    el('pp-notes-sub').textContent = sub; el('pp-found').textContent = found; el('pp-found').hidden = !found;
    el('pp-foundlist').innerHTML = list; el('pp-foundlist').hidden = !list;
    el('pp-status').textContent = message;
  }

  // RANDOM IDEAS: the random practice prompts (#pp-prompts), a fold at the foot of
  // the page. They came over from the Trainer page in 2.5.1 with the same four
  // buttons. A prompt is an idea, not a block: nothing is timed or counted, and
  // nothing is stored (the prompt and the five before it live in memory until the
  // app closes). "Go" hands a prompt's key / scale / tempo to the fretboard runner
  // (fb:practice), the way a fretboard block does.
  var pr = { text: '', go: null, hist: [] };
  function rand(n) { return Math.floor(Math.random() * n); }
  function pick(list) { return list[rand(list.length)]; }
  function keyName(pc, sc) { return Theory.pcName(pc, Theory.keyNames(pc, sc || 'major')); }
  function randChord() { var pc = rand(12); return Theory.chordName(pc, pick(Theory.QUALITY_ORDER), Theory.FLAT_KEYS.has(pc)); }
  function twoOf(draw) { var a = draw(), b = draw(); while (b === a) b = draw(); return [a, b]; }
  var CHALLENGES = [
    function () { var p = pick(Theory.PROGRESSIONS); return { text: 'Play "' + p.name + '" in ' + keyName(rand(12), p.scale) }; },
    function () { var pc = rand(12), sc = pick(Theory.SCALE_ORDER), bpm = 60 + rand(61); return { text: 'Improvise over ' + keyName(pc, sc) + ' ' + Theory.SCALES[sc].name + ' at ' + bpm + ' BPM', go: { root: pc, scale: sc, bpm: bpm } }; },
    function () { var st = twoOf(function () { return 1 + rand(6); }); return { text: 'Find every ' + keyName(rand(12)) + ' on strings ' + st[0] + ' and ' + st[1] }; },
    function () { return { text: 'Play the ' + randChord() + ' arpeggio in three positions' }; },
    function () { var pc = rand(12); return { text: 'Play the diatonic chords of ' + keyName(pc) + ' major: ' + Theory.diatonic(pc, 'major', false).map(function (c) { return c.name; }).join(' – ') }; },
    function () { var ch = twoOf(function () { return pick(Theory.OPEN_CHORDS); }); return { text: 'Switch between ' + ch[0] + ' and ' + ch[1] + ' every bar at ' + (60 + rand(61)) + ' BPM' }; }
  ];
  var PROMPTS = {
    'pp-pr-key': function () { var pc = rand(12); return { text: 'Key of ' + keyName(pc), go: { root: pc } }; },
    'pp-pr-mode': function () { var pc = rand(12), sc = pick(Theory.SCALE_ORDER); return { text: keyName(pc, sc) + ' ' + Theory.SCALES[sc].name, go: { root: pc, scale: sc } }; },
    'pp-pr-chord': function () { return { text: randChord() }; },
    'pp-pr-chal': function () { return pick(CHALLENGES)(); }
  };
  function newPrompt(id) {
    var p = PROMPTS[id]();
    if (pr.text) pr.hist = [pr.text].concat(pr.hist).slice(0, 5);
    pr.text = p.text; pr.go = p.go || null; paintPrompt();
  }
  function paintPrompt() {
    var cur = el('pp-pr-cur'); if (!cur) return;
    cur.textContent = pr.text || 'Press a button for a prompt…'; cur.classList.toggle('pp-empty', !pr.text);
    el('pp-pr-go').hidden = !pr.go; el('pp-pr-prevhead').hidden = !pr.hist.length;
    el('pp-pr-hist').innerHTML = pr.hist.map(function (t) { return '<li><span class="muted">' + esc(t) + '</span></li>'; }).join('');
  }

  /* ---------- the page ---------- */
  function folds() { var o = App.store.get('pp.open', null); return o && typeof o === 'object' ? o : {}; }
  function paint() { paintNotes(); paintPrompt(); }
  function init() {
    var box = el('panel-practiceplan'); if (!box) return;
    App.injectCSS('practiceplan', CSS);
    migrate();
    // notes pasted before the parser was there (or by a build without it) are sorted now
    var n0 = notes(); if (n0.text.trim() && !n0.parsed && window.SLTeacherNotes) { var p0 = parse(n0.text, ''); if (p0) App.store.set('pp.notes', { text: n0.text, parsed: p0, at: n0.at }); }
    var open = folds();
    box.innerHTML = '<div class="pp-wrap"><header class="pp-top"><div><span class="pp-kicker">Practice</span><h1>Today</h1></div><div id="pp-count" class="pp-count" aria-live="polite"></div></header>' +
      '<div id="ps-card" class="card"></div><div id="ps-lanes"></div>' +
      '<details id="pp-notesd" class="card pp-fold"' + (open.notes ? ' open' : '') + '><summary><span class="pp-sum"><h2>Teacher’s notes</h2><span class="pp-sub" id="pp-notes-sub"></span></span></summary><div class="pp-body">' +
        '<p class="pp-muted">Copy your teacher’s lesson notes and paste them here. They show up beside the blocks above, and their songs go into the song list.</p>' +
        '<div class="pp-actions"><button type="button" class="btn primary" id="pp-paste">Paste</button><button type="button" class="btn" id="pp-clear" hidden>Clear</button><button type="button" class="btn" id="pp-undo" hidden>Undo</button></div>' +
        '<p id="pp-status" role="status" aria-live="polite"></p>' +
        '<label class="pp-field" for="pp-notes">Notes</label><textarea id="pp-notes" rows="8" maxlength="' + MAX_TEXT + '" placeholder="Paste or type the notes"></textarea>' +
        '<p id="pp-found" class="pp-found" hidden></p><div id="pp-foundlist" class="pp-foundlist" hidden></div>' +
        '<label class="pp-field" for="pp-link">Link to the teacher’s doc (optional)</label><div class="pp-linkrow"><input id="pp-link" type="url" inputmode="url" autocomplete="off" placeholder="https://docs.google.com/document/d/…"><a id="pp-doc" class="btn" target="_blank" rel="noopener noreferrer" hidden>Open the doc</a></div>' +
        '<p class="pp-muted">The notes stay on this device. The link is only a bookmark: nothing is fetched or uploaded.</p></div></details>' +
      '<details id="pp-prompts" class="card pp-fold"' + (open.ideas ? ' open' : '') + '><summary><span class="pp-sum"><h2>Random ideas</h2><span class="pp-sub">A key, a mode, a chord or a challenge</span></span></summary><div class="pp-body">' +
        '<div class="row tight"><button type="button" class="btn" id="pp-pr-key">Random key</button><button type="button" class="btn" id="pp-pr-mode">Random mode</button><button type="button" class="btn" id="pp-pr-chord">Random chord</button><button type="button" class="btn primary" id="pp-pr-chal">Random challenge</button></div>' +
        '<div id="pp-pr-cur" class="pp-empty" role="status">Press a button for a prompt…</div><button type="button" class="btn primary sm" id="pp-pr-go" title="Set up the fretboard and start practicing" hidden>Go ' + App.icon('right', 13) + ' Fretboard</button><div class="small muted" id="pp-pr-prevhead" hidden>Previous</div><ul class="list" id="pp-pr-hist"></ul></div></details></div>';
    box.addEventListener('click', function (e) {
      var t = e.target.closest('button'); if (!t) return;
      if (t.id === 'pp-paste') pasteClip();
      if (t.id === 'pp-clear') clearNotes();
      if (t.id === 'pp-undo') undoClear();
      if (PROMPTS.hasOwnProperty(t.id)) newPrompt(t.id);
      if (t.id === 'pp-pr-go' && pr.go) App.emit('fb:practice', pr.go);
    });
    el('pp-notes').addEventListener('paste', onPaste);
    el('pp-notes').addEventListener('input', function () { // typed or pasted as plain text: saved when the typing stops
      var box2 = this; clearTimeout(saveTimer); undo = null;
      saveTimer = setTimeout(function () { saveTimer = null; if (setNotes(box2.value, '')) say(box2.value.trim() ? 'Saved.' : ''); }, 500);
    });
    el('pp-notes').addEventListener('blur', function () { if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; setNotes(this.value, ''); } });
    el('pp-link').addEventListener('change', function () { setLink(this.value); });
    [['pp-notesd', 'notes'], ['pp-prompts', 'ideas']].forEach(function (f) {
      el(f[0]).addEventListener('toggle', function () { var o = folds(); o[f[1]] = this.open; App.store.set('pp.open', o); });
    });
    if (App.practiceSession) App.practiceSession.mount({ card: el('ps-card'), lanes: el('ps-lanes'), count: el('pp-count') });
    paint();
  }

  var CSS = '.pp-wrap{max-width:1080px;margin:0 auto;display:grid;gap:var(--sl-space-4)}.pp-wrap .card{margin:0}' +
    '.pp-top{display:flex;align-items:flex-end;justify-content:space-between;gap:var(--sl-space-2) var(--sl-space-5);flex-wrap:wrap;padding:var(--sl-space-2) 2px 0}.pp-kicker{display:block;font-size:var(--sl-text-xs);font-weight:600;text-transform:uppercase;letter-spacing:var(--sl-eyebrow-ls);color:var(--sl-accent-text)}.pp-top h1{margin:0;font-family:var(--sl-font-display);font-weight:600;font-size:52px;line-height:1}' +
    '.pp-count{display:grid;justify-items:end;gap:2px;text-align:right;min-height:24px}.pp-count b{font-size:var(--sl-text-lg);font-weight:600;font-variant-numeric:tabular-nums}.pp-count span{font-size:var(--sl-text-sm);color:var(--sl-ink-muted)}' +
    '.pp-muted{font-size:var(--sl-text-sm);line-height:var(--sl-leading);color:var(--sl-ink-muted);margin:0}' +
    // the folds
    '.pp-fold>summary{list-style:none;cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:var(--sl-space-3);min-height:var(--sl-tap-min);border-radius:var(--sl-radius-sm)}.pp-fold>summary::-webkit-details-marker{display:none}' +
    '.pp-fold>summary::after{content:"";flex:none;width:10px;height:10px;margin:0 8px 4px;border-right:2px solid var(--sl-ink-muted);border-bottom:2px solid var(--sl-ink-muted);transform:rotate(45deg);transition:transform var(--sl-dur-fast) var(--sl-ease)}.pp-fold[open]>summary::after{transform:rotate(-135deg);margin-bottom:-4px}' +
    '.pp-sum{display:grid;gap:2px;min-width:0}.pp-fold summary h2{margin:0}.pp-sub{font-size:var(--sl-text-sm);color:var(--sl-ink-muted)}.pp-body{display:grid;gap:var(--sl-space-3);padding-top:var(--sl-space-4)}' +
    '.pp-actions,.pp-linkrow{display:flex;gap:var(--sl-space-2);flex-wrap:wrap;align-items:center}.pp-actions .btn,.pp-linkrow .btn{min-height:var(--sl-tap-min)}.pp-field{font-size:var(--sl-text-sm);font-weight:600;color:var(--sl-ink-muted);margin-top:var(--sl-space-2)}' +
    '.pp-body textarea,.pp-body input[type="url"]{font:inherit;color:var(--sl-ink);background:var(--sl-surface-2);border:1px solid var(--sl-line-strong);border-radius:var(--sl-radius-sm);padding:10px 12px;width:100%;min-width:0;box-sizing:border-box}.pp-body textarea{resize:vertical;line-height:var(--sl-leading);min-height:132px}.pp-linkrow input{flex:1 1 260px;min-height:var(--sl-tap-min)}.pp-linkrow a{text-decoration:none}' +
    '#pp-status{margin:0;font-size:var(--sl-text-sm);color:var(--sl-accent-text);min-height:1.2em}#pp-status:empty{display:none}.pp-found{margin:0;font-weight:600}' +
    '.pp-foundlist{display:grid;gap:var(--sl-space-2);background:var(--sl-surface-2);border:1px solid var(--sl-line);border-radius:var(--sl-radius-md);padding:var(--sl-space-3) var(--sl-space-4)}.pp-foundlist h3{margin:var(--sl-space-1) 0 0;font-size:var(--sl-text-xs);font-weight:600;text-transform:uppercase;letter-spacing:var(--sl-eyebrow-ls);color:var(--sl-ink-muted)}' +
    '.pp-foundlist ul{list-style:none;margin:0;padding:0;display:grid;gap:6px}.pp-foundlist li{font-size:var(--sl-text-sm);line-height:var(--sl-leading);overflow-wrap:anywhere;display:flex;flex-wrap:wrap;gap:2px 8px;align-items:baseline}.pp-foundlist li b{font-weight:600}.pp-foundlist li span{color:var(--sl-ink-muted);flex:1 1 220px;min-width:0}.pp-link{display:inline-flex;align-items:center;min-height:var(--sl-tap-min);margin-left:var(--sl-space-2);color:var(--sl-accent-text);font-weight:600}' +
    '.pp-week{font-style:normal;font-size:var(--sl-text-xs);font-weight:700;text-transform:uppercase;letter-spacing:var(--sl-eyebrow-ls);color:var(--sl-accent-text)}' +
    // the prompts: a prompt names chords and keys (Db, Ebm, B°), so it is mixed-case condensed type
    '#pp-pr-cur{font-family:var(--sl-font-cond);font-weight:700;font-size:25px;line-height:1.3;letter-spacing:.2px;font-variant-numeric:tabular-nums;margin:var(--sl-space-1) 0;min-height:33px;overflow-wrap:anywhere}#pp-pr-cur.pp-empty{font-family:var(--sl-font-body);font-size:15px;font-weight:500;color:var(--sl-ink-muted)}#pp-pr-go{justify-self:start;min-height:var(--sl-tap-min)}#pp-prompts .row .btn{min-height:var(--sl-tap-min)}#pp-pr-hist{margin:0}#pp-pr-hist li{font-size:12.5px;margin-bottom:0}' +
    '@media(max-width:600px){.pp-top h1{font-size:42px}.pp-count{justify-items:start;text-align:left}.pp-wrap .card{padding:var(--sl-space-4)}#pp-prompts .row .btn{flex:1 1 40%}}';

  App.practicePlan = { teacher: teacher, notes: notes, setNotes: setNotes, clearNotes: clearNotes, link: link, setLink: setLink, validLink: validLink, paste: pasteClip, _htmlToText: htmlToText };
  App.register('practiceplan', { init: init, onShow: function () { paint(); App.emit('practiceplan:shown'); },
    onHide: function () { if (saveTimer && el('pp-notes')) { clearTimeout(saveTimer); saveTimer = null; setNotes(el('pp-notes').value, ''); } },
    // the pedal: next = the next open block (time up: the check-in), back = the running block's tool again, stop = pause
    onRemote: function (action) { return App.practiceSession ? App.practiceSession.remote(action) : false; },
    remoteKey: true // nothing on this page listens to the keys
  });
})();
