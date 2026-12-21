/* soundLAB KARAOKE on the Voice page (2.8.3; App.karaoke / window.SLKaraoke; prefix kar-,
 * store kar.*; docs/VOCAL-TRAINER.md "2.8.3"; suite karaoke). NOT a page: Train > Voice's
 * "Sing to" gets "Spotify song" (vx.mode 'song') and this card (#vx-kar, made by js/vocal.js)
 * shows the words of the song Follow Spotify follows, in time, with the chords over them.
 * The owner (2026-12-21): "vocal trainer should take in Spotify lyrics and try to assign charts
 * from them (like how Ultimate Guitar has charts?) ... maybe just lyrics no notes ... a karaoke
 * option maybe with notes".
 *
 * WORDS: LRCLIB (https://lrclib.net, free, no key, crowd-sourced, timed LRC lines). Spotify's
 *   own lyrics have no public API, and Ultimate Guitar none either (never scrape it). Asked
 *   once per song (get by artist + title + length, else search with a cleaned title), kept in
 *   kar.lyr (cap LYR_MAX; "none found" is asked again after a day). Untimed words show as a
 *   plain list.
 * WHERE: App.nowPlaying.chordList() {id, title, artist, end, list, pos, playing}: the song
 *   position comes from Spotify Link (pos), so the line moves with the song. No position =
 *   the words without the moving line.
 * CHORDS OVER WORDS (Show "Words + chords"): the chords Active chords heard or remembered for
 *   the song (chordList().list [[t10, 'root:q']]) go over the word sung when the chord
 *   changes (by time inside the line, weighted by letters); the chord sounding when a line
 *   starts sits over its first word. Spelled in the song's key (sharps / flats).
 * MELODY (Show "+ melody"): no site gives the notes a singer sings, so the melody is the
 *   owner's own: a take recorded in this mode carries take.song {id, pos0} (js/vocal.js),
 *   "Use this take as the melody" turns its held notes (>= 150 ms, the note strip's rule)
 *   into kar.mel[song] = {notes [{t, d, m}] in song seconds, at}; a later take replaces only
 *   the stretch it covers. The strip under the words draws the melody bars around now and
 *   the voice line on them (green within half a note of the bar).
 * Scoring stays js/vocal.js's (a 'song' take is scored like Free, against the song's key).
 */
(function (root) {
  'use strict';

  // ---------------------------------------------------------------- pure parts (Node tests too)
  // LRC text -> [{t (s), text}] sorted; lines with several time tags repeat; [ar:..] tags dropped
  function parseLRC(src) {
    var out = [];
    String(src || '').split(/\r?\n/).forEach(function (line) {
      var tags = [], m, re = /\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g, last = 0;
      while ((m = re.exec(line)) && m.index === last) { tags.push(+m[1] * 60 + parseFloat(m[2].replace(':', '.'))); last = re.lastIndex; }
      if (!tags.length) return;
      var text = line.slice(last).replace(/<\d{1,3}:\d{1,2}(?:\.\d{1,3})?>/g, '').trim();
      tags.forEach(function (t) { out.push({ t: Math.round(t * 100) / 100, text: text }); });
    });
    out.sort(function (a, b) { return a.t - b.t; });
    return out;
  }
  function parseCode(c) { var m = /^(\d{1,2}):(maj|min|dim)$/.exec(String(c || '')); return m && +m[1] < 12 ? { root: +m[1], q: m[2] } : null; }
  // [[t10, code]] -> [{t, code}] sorted, repeats of the same chord folded
  function chordEvents(list) {
    var ev = [];
    (Array.isArray(list) ? list : []).filter(function (p) { return Array.isArray(p) && p[0] >= 0 && parseCode(p[1]); })
      .slice().sort(function (a, b) { return a[0] - b[0]; })
      .forEach(function (p) { if (!ev.length || ev[ev.length - 1].code !== p[1]) ev.push({ t: p[0] / 10, code: String(p[1]) }); });
    return ev;
  }
  // the words of one line with the chords over them: [{w, c: [codes]}]
  // t0..t1 = the line's time; a change inside goes over the word at its share of the letters
  function placeChords(text, t0, t1, ev) {
    var words = String(text || '').split(/\s+/).filter(Boolean);
    if (!words.length) words = ['♪'];
    var out = words.map(function (w) { return { w: w, c: [] }; });
    var total = 0, starts = words.map(function (w) { var s = total; total += w.length + 1; return s; });
    var span = Math.max(0.5, t1 - t0), at = null, i;
    for (i = 0; i < ev.length && ev[i].t <= t0 + 0.05; i++) at = ev[i].code;
    if (at) out[0].c.push(at);
    for (; i < ev.length && ev[i].t < t1 - 0.05; i++) {
      var ch = Math.min(total - 1, Math.max(0, (ev[i].t - t0) / span * total)), k = 0;
      while (k + 1 < starts.length && starts[k + 1] <= ch) k++;
      var cs = out[k].c;
      if (cs[cs.length - 1] !== ev[i].code) cs.push(ev[i].code);
    }
    return out;
  }
  // frames {t (song s), midi, clarity, rms} -> held notes [{t, d, m}] (the note strip's rule)
  function notesFrom(frames) {
    var out = [], cur = null;
    var close = function () {
      if (cur && cur.t1 - cur.t0 >= 0.15) {
        var a = cur.ms.slice().sort(function (x, y) { return x - y; });
        out.push({ t: Math.round(cur.t0 * 100) / 100, d: Math.round((cur.t1 - cur.t0) * 100) / 100, m: Math.round(a[a.length >> 1]) });
      }
      cur = null;
    };
    (frames || []).forEach(function (f) {
      var ok = f && isFinite(f.midi) && f.clarity >= 0.8 && f.rms > 0.004;
      if (ok && cur && Math.abs(f.midi - cur.ref) <= 0.6 && f.t - cur.t1 < 0.12) { cur.ms.push(f.midi); cur.t1 = f.t; return; }
      close();
      if (ok) cur = { ref: Math.round(f.midi), ms: [f.midi], t0: f.t, t1: f.t };
    });
    close();
    return out;
  }
  // a take's notes replace the old melody only where the take was sung
  function mergeMelody(old, fresh, from, to) {
    var keep = (old || []).filter(function (n) { return n.t + n.d <= from || n.t >= to; });
    return keep.concat(fresh).sort(function (a, b) { return a.t - b.t; });
  }
  // a Spotify title without " - Remastered 2011", "(feat. X)" and the like, for the search
  function cleanTitle(s) {
    return String(s || '').replace(/\s+-\s+.*$/, '').replace(/\s*[([](feat|ft|with|from|remaster|live|mono|stereo|radio|single|version|edit)[^)\]]*[)\]]/ig, '').trim();
  }
  var pure = { parseLRC: parseLRC, chordEvents: chordEvents, placeChords: placeChords, notesFrom: notesFrom, mergeMelody: mergeMelody, cleanTitle: cleanTitle };
  if (typeof module === 'object' && module.exports) { module.exports = pure; return; }

  // ---------------------------------------------------------------- the card (browser)
  var App = root.App;
  var API = 'https://lrclib.net/api/', LYR_MAX = 40, MEL_MAX = 30, NONE_AGAIN = 864e5, TICK = 120;
  var host = null, els = {}, timer = 0, songId = null, html = { head: '', body: '', msg: '' };
  var lyr = {};          // songId -> {state loading|ok|plain|none|error, lines, plain}
  var voice = [];        // recent voice frames in song time {t, midi, ok}
  var lineAt = -2, wordsKey = '';
  function store(k, d) { return App.store.get('kar.' + k, d); }
  function put(k, v) { App.store.set('kar.' + k, v); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function show() { var v = store('show', 'chords'); return v === 'words' || v === 'melody' ? v : 'chords'; }
  function np() { return App.nowPlaying || null; }
  function info() { var n = np(); return n && n.chordList ? n.chordList() : null; }
  function active() { return !!host && !host.hidden && App.active === 'vocal' && !document.hidden; }
  function mod12(n) { return ((n % 12) + 12) % 12; }
  function flats() {
    var k = np() && np().songKey ? np().songKey() : null, minorish, parent;
    if (!k) { var r = App.store.get('fb.root', 0), sc = App.store.get('fb.scale', 'major'); k = { pc: r, mode: sc }; }
    minorish = /min|aeol|dor|phry|loc/.test(String(k.mode || ''));
    parent = mod12(minorish ? k.pc + 3 : k.pc);
    return [1, 3, 5, 6, 8, 10].indexOf(parent) !== -1;
  }
  function cname(code, fl) { var c = parseCode(code); return c ? Theory.chordName(c.root, c.q, fl) : ''; }
  function songOf(i) { return i ? { id: i.id, title: i.title, artist: i.artist, end: i.end } : null; }

  // ---- words: LRCLIB, kept in kar.lyr
  function cacheGet(id) {
    var c = store('lyr', {}), e = c && c[id];
    if (!e) return null;
    if (e.none && Date.now() - (e.at || 0) > NONE_AGAIN) return null;
    return e;
  }
  function cachePut(id, e) {
    var c = store('lyr', {}); if (!c || typeof c !== 'object') c = {};
    e.at = Date.now(); c[id] = e;
    var ids = Object.keys(c).sort(function (a, b) { return (c[b].at || 0) - (c[a].at || 0); });
    ids.slice(LYR_MAX).forEach(function (k) { delete c[k]; });
    put('lyr', c);
  }
  function take(e) {
    if (e.synced) { var lines = parseLRC(e.synced); if (lines.length) return { state: 'ok', lines: lines, src: e.src || 'LRCLIB' }; }
    if (e.plain) return { state: 'plain', plain: String(e.plain), src: e.src || 'LRCLIB' };
    return { state: 'none' };
  }
  function get(url) {
    return fetch(url, { headers: { Accept: 'application/json' } }).then(function (r) {
      if (r.status === 404) return null;
      if (!r.ok) throw new Error('LRCLIB answered ' + r.status);
      return r.json();
    });
  }
  function load(s) {
    if (!s || lyr[s.id]) return;
    var c = cacheGet(s.id);
    if (c) { lyr[s.id] = take(c); return; }
    lyr[s.id] = { state: 'loading' };
    var q = function (o) { return Object.keys(o).filter(function (k) { return o[k]; }).map(function (k) { return k + '=' + encodeURIComponent(o[k]); }).join('&'); };
    var dur = s.end ? Math.round(s.end) : 0;
    get(API + 'get?' + q({ artist_name: s.artist, track_name: s.title, duration: dur })).then(function (hit) {
      if (hit && (hit.syncedLyrics || hit.plainLyrics)) return hit;
      return get(API + 'search?' + q({ artist_name: s.artist, track_name: cleanTitle(s.title) })).then(function (list) {
        list = Array.isArray(list) ? list : [];
        var near = function (x) { return dur && x.duration ? Math.abs(x.duration - dur) : 0; };
        list = list.filter(function (x) { return x && (x.syncedLyrics || x.plainLyrics) && (!dur || !x.duration || near(x) <= 8); })
          .sort(function (a, b) { return (b.syncedLyrics ? 1 : 0) - (a.syncedLyrics ? 1 : 0) || near(a) - near(b); });
        return list[0] || null;
      });
    }).then(function (hit) {
      var e = hit ? { synced: hit.syncedLyrics || '', plain: hit.plainLyrics || '', src: 'LRCLIB' } : { none: true };
      if (hit && hit.instrumental) e = { none: true, instrumental: true };
      cachePut(s.id, e);
      lyr[s.id] = e.instrumental ? { state: 'none', instrumental: true } : take(e);
      wordsKey = ''; paint();
    }, function (err) {
      lyr[s.id] = { state: 'error', why: String(err && err.message || err) };
      paint();
    });
  }

  // ---- melody: kar.mel[song] = {notes, at}
  function melody(id) { var m = store('mel', {}); return m && m[id] && Array.isArray(m[id].notes) ? m[id] : null; }
  function vocal() { return root.SLVocal || null; }
  function selTake() { var V = vocal(); return V && V.selected ? V.selected() : null; }
  function useTake() {
    var tk = selTake(), i = info();
    if (!tk || !tk.song || !i || tk.song.id !== i.id) return false;
    var fr = tk.frames.map(function (f) { return { t: f.t + tk.song.pos0, midi: f.midi, clarity: f.clarity, rms: f.rms }; });
    var notes = notesFrom(fr);
    if (!notes.length) { App.toast && App.toast('No held notes in that take to keep.'); return false; }
    var all = store('mel', {}); if (!all || typeof all !== 'object') all = {};
    var from = tk.song.pos0, to = tk.song.pos0 + tk.pcm.length / tk.sr, old = all[i.id];
    all[i.id] = { notes: mergeMelody(old && old.notes, notes, from, to), at: Date.now(), title: i.title };
    var ids = Object.keys(all).sort(function (a, b) { return (all[b].at || 0) - (all[a].at || 0); });
    ids.slice(MEL_MAX).forEach(function (k) { delete all[k]; });
    put('mel', all);
    App.toast && App.toast('Kept ' + notes.length + ' notes as the melody of ' + i.title + '.');
    put('show', 'melody');
    paint();
    return true;
  }
  function clearMelody() {
    var i = info(), all = store('mel', {}); if (!i || !all || !all[i.id]) return;
    delete all[i.id]; put('mel', all); paint();
  }

  // ---- what js/vocal.js hands over
  // a frame {t (ctx time), midi, clarity, rms}: kept in song time while this card shows
  function frame(f) {
    if (!active() || show() !== 'melody') return;
    var i = info(); if (!i || i.pos == null) return;
    var c = App.getAudio(), t = i.pos - Math.max(0, c.currentTime - f.t);
    voice.push({ t: t, midi: f.midi, ok: isFinite(f.midi) && f.clarity >= 0.8 && f.rms > 0.004 });
    while (voice.length && (voice[0].t < t - 8 || voice[0].t > t + 1)) voice.shift();
  }
  // Record pressed in this mode: where the song is now (null = no song / no position)
  function mark() {
    var i = info(); if (!i || i.pos == null) return null;
    return { id: i.id, pos: i.pos, ctxAt: App.getAudio().currentTime };
  }

  // ---- paint
  function msgFor(i) {
    var n = np();
    if (!n) return '<p>Follow Spotify is not part of this window.</p>';
    if (!n.state().on || !i) return '<p><b>Turn on Follow Spotify</b> and play a song in Spotify on this PC: the words come in time with it.</p>' +
      (n.state().on ? '' : '<button type="button" class="btn sm primary" data-kar="follow">Turn on Follow Spotify</button>');
    var L = lyr[i.id];
    if (!L || L.state === 'loading') return '<p class="muted">Looking for the words of <b>' + esc(i.title) + '</b>…</p>';
    if (L.state === 'error') return '<p>The lyrics site did not answer (' + esc(L.why) + '). <button type="button" class="btn sm" data-kar="retry">Try again</button></p>';
    if (L.state === 'none') return '<p>' + (L.instrumental ? 'This song has no words (instrumental).' : 'No words found for <b>' + esc(i.title) + '</b> on LRCLIB.') + ' Sing free: the score still runs against the key.</p>';
    return '';
  }
  function headHtml(i) {
    var s = np() && np().state ? np().state().song : null, mel = i && melody(i.id);
    return '<div class="kar-top"><span class="kar-song">♫ <b>' + esc(i ? i.title : 'Spotify song') + '</b>' + (i && i.artist ? ' · ' + esc(i.artist) : '') +
      (s && s.key ? ' · ' + esc(s.key) : '') + '</span>' +
      '<span class="seg kar-show" role="group" aria-label="Show">' + [['words', 'Words'], ['chords', 'Words + chords'], ['melody', '+ melody']].map(function (o) {
        return '<button type="button" data-kshow="' + o[0] + '" aria-pressed="' + (show() === o[0]) + '"' + (show() === o[0] ? ' class="active"' : '') + '>' + o[1] + '</button>';
      }).join('') + '</span></div>' +
      (show() === 'melody' ? '<div class="row tight kar-mel"><span class="muted small">' + (mel ? 'Melody: ' + mel.notes.length + ' notes you sang' : 'No melody yet: record a take while the song plays, then keep it.') + '</span>' +
        '<button type="button" class="btn sm" data-kar="use">Use my take as the melody</button>' +
        (mel ? '<button type="button" class="btn sm" data-kar="clear">Clear melody</button>' : '') + '</div>' : '');
  }
  function lineHtml(L, k, ev, fl, cls, pos) {
    var ln = L.lines[k]; if (!ln) return '';
    var t1 = L.lines[k + 1] ? L.lines[k + 1].t : ln.t + 6;
    var words = show() === 'words' ? (ln.text || '♪').split(/\s+/).filter(Boolean).map(function (w) { return { w: w, c: [] }; }) : placeChords(ln.text, ln.t, t1, ev);
    var total = 0; words.forEach(function (w) { total += w.w.length + 1; });
    var sungTo = cls === 'now' && pos != null ? Math.max(0, (pos - ln.t) / Math.max(0.5, Math.min(t1 - ln.t, 0.75 + total * 0.09))) * total : -1, at = 0;
    var hasC = words.some(function (w) { return w.c.length; });
    return '<div class="kar-line kar-' + cls + (hasC ? ' has-c' : '') + '">' + words.map(function (w) {
      var sung = sungTo >= at + w.w.length * 0.5; at += w.w.length + 1;
      return '<span class="kar-w' + (sung ? ' sung' : '') + '">' + (w.c.length ? '<i class="kar-c">' + esc(w.c.map(function (c) { return cname(c, fl); }).join(' ')) + '</i>' : '') + esc(w.w) + '</span>';
    }).join(' ') + '</div>';
  }
  function bodyHtml(i, L) {
    if (L.state === 'plain') return '<p class="muted small">These words have no timing, so they do not move with the song.</p><div class="kar-plain">' +
      esc(L.plain).split(/\n/).map(function (l) { return '<div>' + (l || '&nbsp;') + '</div>'; }).join('') + '</div>';
    var pos = i.pos, k = -1, ev = chordEvents(i.list), fl = flats();
    if (pos != null) for (var j = 0; j < L.lines.length && L.lines[j].t <= pos + 0.15; j++) k = j;
    var out = '';
    if (k < 0) out += '<div class="kar-line kar-wait muted">' + (pos == null ? 'Play the song in Spotify: the line follows it.' : 'Starts in ' + Math.max(0, Math.ceil(L.lines[0].t - pos)) + ' s') + '</div>';
    else out += lineHtml(L, k - 1, ev, fl, 'prev', pos);
    for (var n = Math.max(0, k); n < Math.max(0, k) + 3 && n < L.lines.length; n++) out += lineHtml(L, n, ev, fl, n === k ? 'now' : 'next', pos);
    if (show() !== 'words' && !ev.length) out += '<p class="muted small">Chords show here once Active chords has heard the song (key menu &gt; Light the chord playing now).</p>';
    return out;
  }
  function drawMel(i) {
    var cv = els.cv; if (!cv) return;
    var mel = melody(i.id), w = cv.clientWidth || 300, h = 90, dpr = root.devicePixelRatio || 1;
    if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    var g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    var pos = i.pos == null ? 0 : i.pos, a = pos - 3, b = pos + 6, X = function (t) { return (t - a) / (b - a) * w; };
    var notes = (mel ? mel.notes : []).filter(function (n) { return n.t + n.d > a && n.t < b; });
    var ms = notes.map(function (n) { return n.m; }).concat(voice.filter(function (v) { return v.ok; }).map(function (v) { return v.midi; }));
    var lo = ms.length ? Math.min.apply(null, ms) - 2 : 55, hi = ms.length ? Math.max.apply(null, ms) + 2 : 67;
    if (hi - lo < 10) { var mid = (hi + lo) / 2; lo = mid - 5; hi = mid + 5; }
    var Y = function (m) { return h - 8 - (m - lo) / (hi - lo) * (h - 16); };
    var css = getComputedStyle(cv), amber = css.getPropertyValue('--sl-accent').trim() || '#ffab47', ok = css.getPropertyValue('--sl-ok').trim() || '#5ee08a';
    notes.forEach(function (n) {
      g.fillStyle = (App.colors && App.colors.forPitch && App.colors.forPitch(n.m)) || amber; g.globalAlpha = 0.55;
      g.fillRect(X(n.t), Y(n.m) - 4, Math.max(3, X(n.t + n.d) - X(n.t)), 8);
    });
    g.globalAlpha = 1; g.lineWidth = 3; g.lineJoin = 'round';
    var prev = null;
    voice.forEach(function (v) {
      if (!v.ok) { prev = null; return; }
      var bar = null; notes.forEach(function (n) { if (v.t >= n.t && v.t <= n.t + n.d) bar = n; });
      g.strokeStyle = mel && bar && Math.abs(v.midi - bar.m) <= 0.5 ? ok : amber;
      if (prev) { g.beginPath(); g.moveTo(X(prev.t), Y(prev.midi)); g.lineTo(X(v.t), Y(v.midi)); g.stroke(); }
      prev = v;
    });
    g.strokeStyle = css.getPropertyValue('--sl-ink-muted').trim() || '#999'; g.lineWidth = 1; g.beginPath(); g.moveTo(X(pos), 0); g.lineTo(X(pos), h); g.stroke();
  }
  function paint() {
    if (!host) return;
    if (host.hidden) { stopTick(); return; }
    var i = info(), s = songOf(i);
    if (s && s.id !== songId) { songId = s.id; voice = []; wordsKey = ''; }
    if (s) load(s);
    var head = headHtml(i);
    if (head !== html.head) { html.head = head; els.head.innerHTML = head; }
    var msg = msgFor(i), L = i && lyr[i.id];
    if (msg !== html.msg) { html.msg = msg; els.msg.innerHTML = msg; els.msg.hidden = !msg; }
    var body = !msg && L ? bodyHtml(i, L) : '';
    if (body !== html.body) { html.body = body; els.body.innerHTML = body; }
    els.cv.hidden = !(i && show() === 'melody' && L && L.state !== 'loading');
    if (!els.cv.hidden) drawMel(i);
    startTick();
  }
  function startTick() { if (!timer && active()) timer = setInterval(function () { if (!active()) { stopTick(); return; } paint(); }, TICK); }
  function stopTick() { clearInterval(timer); timer = 0; }
  // js/vocal.js calls this with its #vx-kar box
  function mount(box) {
    if (host === box) return;
    host = box;
    box.innerHTML = '<div class="kar-head" id="kar-head"></div><div class="kar-msg" id="kar-msg" hidden></div>' +
      '<div class="kar-body" id="kar-body" aria-live="off"></div><canvas class="kar-cv" id="kar-cv" height="90" hidden aria-label="Melody bars with your voice line"></canvas>' +
      '<p class="muted small kar-credit">Words from <a href="https://lrclib.net" target="_blank" rel="noopener">LRCLIB</a>. Chords from what soundLAB hears.</p>';
    els = { head: box.querySelector('#kar-head'), msg: box.querySelector('#kar-msg'), body: box.querySelector('#kar-body'), cv: box.querySelector('#kar-cv') };
    html = { head: '', body: '', msg: '' };
    box.addEventListener('click', function (e) {
      var b = e.target.closest('[data-kshow]');
      if (b) { put('show', b.getAttribute('data-kshow')); voice = []; paint(); return; }
      b = e.target.closest('[data-kar]'); if (!b) return;
      var act = b.getAttribute('data-kar');
      if (act === 'use') { if (!useTake()) App.toast && App.toast('Pick a take you recorded with this song playing (Sing to: Spotify song).'); }
      else if (act === 'clear') clearMelody();
      else if (act === 'follow') { if (np()) np().setOn(true); paint(); }
      else if (act === 'retry') { var i = info(); if (i) delete lyr[i.id]; paint(); }
    });
    document.addEventListener('visibilitychange', function () { if (document.hidden) stopTick(); else paint(); });
    App.on('np:key', function () { html.head = ''; paint(); });
  }
  var api = Object.assign({ mount: mount, paint: paint, frame: frame, mark: mark, useTake: useTake, clearMelody: clearMelody,
    lyrics: function (id) { return lyr[id || songId] || null; }, melody: function (id) { return melody(id || songId); },
    voice: function () { return voice.slice(); } }, pure);
  App.karaoke = api;
  root.SLKaraoke = api;
})(typeof window !== 'undefined' ? window : globalThis);
