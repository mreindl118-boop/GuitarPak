/* soundLAB: THE SONG LIST (3.0) = App.songList / window.SLSongList
 *
 * ONE list of the songs this person works on, for any page that wants to show "my songs" (the
 * Practice > Today page is the first). A service: no page, no DOM of its own, no store of its
 * own, no event. Every call reads the stores fresh, so the list is never out of date.
 *
 * THE SOURCES (each one stays where it is; nothing is copied):
 *   cc.charts                 chord charts (Keys > Charts). A chart with `song` belongs to that saved
 *                             song; an untouched starter chart ("My first chart", no keys) is no song
 *   sgt.songs                 saved Spotify song files (Songs > the song card's "Save this song")
 *   sg.lib                    My library on Songs (tabs and kept scores)
 *   pp.notes.parsed.songs     the songs named in the teacher's notes (js/teachernotes.js)
 *   App.nowPlaying            the song Follow Spotify has right now
 *
 * all()        -> [{ id, name, src, has: { chart, saved, lib }, red, now, artist }]
 *                 src = the best tool the song has: 'chart' | 'saved' | 'library' | 'notes' | 'spotify'
 *                 has.* = the id of its chart / saved song file / library item, or null
 *                 red = marked for this week in the notes; now = the song playing now
 *                 ORDER: this week's songs first (as the notes list them), then the rest A to Z
 * match(name)  -> the entry a name means, or null
 * notesFor(id) -> [{ text, chords }] the notes on that song ([] when there are none)
 * open(id)     -> opens the best tool and returns the page it opened ('chart' | 'songs'), null for
 *                 an id that is no song: its chart on Keys > Charts, else the saved song on Songs,
 *                 else the library item the way a tap on its chip opens it, else the Songs page
 *
 * ONE SONG, SEVERAL NAMES. The same song from several sources is ONE entry. A name is compared in
 * small letters, without accents, punctuation or a leading "the", and without what is not the
 * song: "(Live)", "[2011 Remaster]", " - Remastered 2011", " feat. X". Each name is READ as a
 * title with or without an artist: "Artist: Title", "Title - Artist" (either way round), "Title
 * by Artist", or the whole line as the title. Two names are the same song when one reading of
 * each has the same title and their artists do not disagree. A notes name of two words or more
 * also matches a name that contains it as whole words, or that it contains (the notes' "Long Road"
 * is the saved "The Long Road Home").
 * An id is 's:' + the name as it is compared; an old id, or a plain name, still finds its song.
 */
(function () {
  'use strict';
  var App = window.App;
  if (!App || !App.store) return;

  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function str(v) { return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : ''; }
  function arr(k) { var v = App.store.get(k, null); return Array.isArray(v) ? v : []; }
  function map(k) { var v = App.store.get(k, null); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }

  // ---------------------------------------------------------------- names
  var NONWORD;
  try { NONWORD = new RegExp('[^\\p{L}\\p{M}\\p{N}]+', 'gu'); } catch (e) { NONWORD = /[^a-z0-9\u00c0-\u024f\u0370-\u1fff\u3040-\ud7ff]+/g; }
  // a name as it is compared
  function fold(s) {
    s = str(s == null ? '' : String(s)).toLowerCase();
    try { s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) { /* an old browser: accents stay */ }
    s = s.replace(/&/g, ' and ').replace(/['\u2018\u2019\u02bc`\u00b4]/g, '').replace(NONWORD, ' ').replace(/\s+/g, ' ').trim();
    return s.replace(/^the (?=\S)/, '');
  }
  function wc(s) { return s ? s.split(' ').length : 0; }
  var EXTRA = 'remaster(?:ed)?|version|edit|mix|remix|live|mono|stereo|deluxe|acoustic|demo|single|bonus|instrumental|soundtrack|anniversary|recording|sessions?|explicit|feat\\.?|ft\\.?|featuring';
  var DASH_EXTRA = new RegExp('\\s+[-\\u2013\\u2014]\\s+[^-\\u2013\\u2014]*\\b(?:' + EXTRA + ')(?![\\w])[^-\\u2013\\u2014]*$', 'i');
  var END_EXTRA = new RegExp('\\s*[(\\[][^)\\]]*\\b(?:' + EXTRA + ')(?![\\w])[^)\\]]*[)\\]]\\s*$', 'i');
  // a title to SHOW: Spotify's without " - 2016 Remaster" and "(Live at ...)"
  function tidyTitle(s) {
    var t = str(s), u, n = 0;
    do { u = t; t = (t.replace(END_EXTRA, '').replace(DASH_EXTRA, '').trim()) || t; } while (t !== u && ++n < 4);
    return t;
  }
  // a title to COMPARE: no brackets at all, no extras, no "feat. X"
  function bareTitle(s) {
    var t = str(s), u;
    u = t.replace(/\s*[(\[][^)\]]*[)\]]/g, ' ').replace(/\s+/g, ' ').trim(); if (u) t = u;
    u = t.replace(DASH_EXTRA, '').trim(); if (u) t = u;
    u = t.replace(/\s+(?:feat\.?|ft\.?|featuring)\s+.*$/i, '').trim(); if (u) t = u;
    return t;
  }
  // every way a name can be read: [{ t: title, a: artist or '', g: the whole of a name that was split }]
  function reads(raw, artist) {
    var out = [], seen = {}, known = fold(artist || '');
    function put(t, a, glued) {
      t = fold(t); a = a == null ? known : fold(a);
      if (!t || out.length >= 8) return;
      var k = t + '|' + a;
      if (!seen[k]) { seen[k] = 1; out.push({ t: t, a: a, g: !!glued }); }
    }
    [bareTitle(raw), str(raw).replace(/[()\[\]]/g, ' ')].forEach(function (v) {
      var m, split = false;
      v = str(v); if (!v) return;
      if (!known) {                                   // the artist stands in the name itself, maybe
        if ((m = /^([^:]{1,60}):\s+(\S.*)$/.exec(v))) { put(m[2], m[1]); split = true; }                             // Artist: Title
        if ((m = /^(.+?)\s+[-\u2013\u2014]\s+(.+)$/.exec(v))) { put(m[1], m[2]); put(m[2], m[1]); split = true; }   // Title - Artist, Artist - Title
        if ((m = /^(.+?)\s+by\s+(\S.*)$/i.exec(v))) put(m[1], m[2]);                                                // Title by Artist
      }
      put(v, null, split);
    });
    return out;
  }
  function inside(small, big, min) { return !!small && small !== big && wc(small) >= min && (' ' + big + ' ').indexOf(' ' + small + ' ') >= 0; }
  function artistsAgree(x, y) { return !x || !y || x === y || inside(x, y, 1) || inside(y, x, 1); }
  // how well a reading fits an entry: 3 = the same title by the same artist, 2 = the same title and one
  // side names no artist, 0 = another song (another title, or the same title by somebody else)
  function fit(e, r) {
    var titled = false, named = false, i, x;
    for (i = 0; i < e.reads.length; i++) {
      x = e.reads[i];
      if (x.t !== r.t) continue;
      titled = true;
      if (x.a && r.a) { if (artistsAgree(x.a, r.a)) return 3; named = true; }
    }
    return titled && !named ? 2 : 0;
  }
  // one name inside the other as whole words (never with the glued whole of "Title - Artist": its artist would not count)
  function looseRead(x, y) { return !x.g && !y.g && (inside(x.t, y.t, 2) || inside(y.t, x.t, 2)) && artistsAgree(x.a, y.a); }
  // the entry a set of readings means: the best fit of the titles first, then (loose, for a name from
  // the notes) a name that stands inside the other as whole words
  function find(list, rs, loose) {
    var best = null, score = 0, i, j, k, e, f;
    for (i = 0; i < list.length && score < 3; i++) {
      e = list[i];
      for (k = 0; k < rs.length; k++) { f = fit(e, rs[k]); if (f > score) { score = f; best = e; } }
    }
    if (best) return best;
    for (i = 0; i < list.length; i++) {
      e = list[i];
      if (!loose && !e.notes.length) continue;
      for (j = 0; j < e.reads.length; j++) for (k = 0; k < rs.length; k++) if (looseRead(e.reads[j], rs[k])) return e;
    }
    return null;
  }

  // ---------------------------------------------------------------- the stores -> entries
  function starter(c) {   // the chart every new install has, not touched yet
    return /^(My first chart|New chart)$/.test(String(c.title)) &&
      !c.cards.some(function (k) { return k && Array.isArray(k.notes) && k.notes.length; });
  }
  function nowSong() {    // the song Follow Spotify has right now: { id, title, artist } or null
    var np = App.nowPlaying, s = null;
    try {
      if (!np || (np.supported && !np.supported())) return null;
      if (np.chordList) s = np.chordList();
      else if (np.state) { s = np.state(); s = s && s.on ? s.song : null; }
    } catch (e) { s = null; }
    return s && typeof s === 'object' && str(s.title) ? { id: typeof s.id === 'string' ? s.id : '', title: str(s.title), artist: str(s.artist) } : null;
  }
  function notesSongs() { // the songs of the teacher's notes, as js/teachernotes.js read them
    var n = App.store.get('pp.notes', null), p = n && typeof n === 'object' ? n.parsed : null;
    return p && typeof p === 'object' && Array.isArray(p.songs) ? p.songs.filter(function (s) { return s && typeof s === 'object' && str(s.name); }) : [];
  }

  function build() {
    var list = [], saved = map('sgt.songs'), byFile = {}, lib, np;
    function entry() {
      var e = { reads: [], has: { chart: null, saved: null, lib: null }, names: {}, artist: '', red: false, now: false, notes: [], nidx: -1, libIndex: -1, libItem: null };
      list.push(e);
      return e;
    }
    function learn(e, rs, src, name, artist) {
      rs.forEach(function (r) { if (e.reads.length < 40 && !e.reads.some(function (x) { return x.t === r.t && x.a === r.a; })) e.reads.push(r); });
      if (!e.names[src]) e.names[src] = name;
      if (!e.artist && artist) e.artist = artist;
    }
    function place(rs, src, name, artist) {
      var e = find(list, rs, src === 'notes') || entry();
      learn(e, rs, src, name, artist);
      return e;
    }

    // 1. saved song files
    Object.keys(saved).forEach(function (id) {
      var f = saved[id], title = f && typeof f === 'object' ? str(f.title) : '', artist, e;
      if (!title) return;
      artist = str(f.artist);
      e = place(reads(title, artist), 'saved', tidyTitle(title), artist);
      if (!e.has.saved) e.has.saved = id;
      byFile[id] = e;
    });
    // 2. chord charts: a saved song's chart is that song's, any other is a song by its title
    arr('cc.charts').forEach(function (c) {
      var id, title, e;
      if (!c || typeof c !== 'object' || !Array.isArray(c.cards) || typeof c.id !== 'string' || !c.id || starter(c)) return;
      id = c.id.slice(0, 20);
      title = str(c.title) || 'Chart';
      e = typeof c.song === 'string' && has(byFile, c.song) ? byFile[c.song] : null;
      if (e) { if (!e.names.chart) e.names.chart = title; }
      else e = place(reads(title), 'chart', title, '');
      if (!e.has.chart) e.has.chart = id;
    });
    // 3. My library (the list a tap on a chip reads: entries with a name, in the stored order)
    lib = arr('sg.lib').filter(function (it) { return it && typeof it.name === 'string'; });
    lib.forEach(function (it, i) {
      var name = str(it.name), e;
      if (!name) return;
      e = place(reads(name), 'lib', name, '');
      if (!e.has.lib) { e.has.lib = typeof it.id === 'string' && it.id ? it.id : 'lib-' + i; e.libIndex = i; e.libItem = it; }
    });
    // 4. the teacher's notes
    notesSongs().forEach(function (s, i) {
      var name = str(s.name).slice(0, 120), e = place(reads(name), 'notes', name, '');
      if (e.nidx < 0) e.nidx = i;
      if (s.red === true) e.red = true;
      e.notes.push(s);
    });
    // 5. the song playing now
    np = nowSong();
    if (np) {
      var en = np.id && has(byFile, np.id) ? byFile[np.id] : null;
      if (en) learn(en, [], 'spotify', tidyTitle(np.title), np.artist);
      else en = place(reads(np.title, np.artist), 'spotify', tidyTitle(np.title), np.artist);
      en.now = true;
    }

    // names, kinds, ids, order
    var used = {};
    list.forEach(function (e) {
      e.name = e.names.saved || e.names.notes || e.names.chart || e.names.lib || e.names.spotify || 'Song';
      e.src = e.has.chart ? 'chart' : e.has.saved ? 'saved' : e.has.lib ? 'library' : e.notes.length ? 'notes' : 'spotify';
    });
    list.sort(function (a, b) {
      var ra = a.red && a.nidx >= 0, rb = b.red && b.nidx >= 0;
      if (ra !== rb) return ra ? -1 : 1;
      if (ra) return a.nidx - b.nidx;
      return byName(a.name, b.name);
    });
    list.forEach(function (e) {
      var slug = fold(e.name) || 'song', id = 's:' + slug, n = 1;
      while (has(used, id)) id = 's:' + slug + '~' + (++n);
      used[id] = 1;
      e.id = id;
    });
    return list;
  }
  function byName(a, b) {
    var x = fold(a), y = fold(b), r;
    try { r = x.localeCompare(y, undefined, { numeric: true, sensitivity: 'base' }); } catch (e) { r = x < y ? -1 : x > y ? 1 : 0; }
    return r || (a < b ? -1 : a > b ? 1 : 0);
  }
  function pub(e) {
    return { id: e.id, name: e.name, src: e.src, has: { chart: e.has.chart, saved: e.has.saved, lib: e.has.lib }, red: !!e.red, now: !!e.now, artist: e.artist || '' };
  }
  // an id of this list; else a name (an older id is the name as it was compared)
  function pick(list, id) {
    var i, name;
    if (typeof id !== 'string' || !id) return null;
    for (i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    name = id.indexOf('s:') === 0 ? id.slice(2).replace(/~\d+$/, '') : id;
    return name ? find(list, reads(name), true) : null;
  }

  // ---------------------------------------------------------------- the four calls
  function all() { try { return build().map(pub); } catch (e) { return []; } }
  function match(name) {
    var e = null;
    try { if (str(name)) e = find(build(), reads(String(name).slice(0, 300)), true); } catch (err) { e = null; }
    return e ? pub(e) : null;
  }
  function notesFor(id) {
    var out = [], e;
    try { e = pick(build(), id); } catch (err) { e = null; }
    if (!e) return out;
    e.notes.forEach(function (s) {
      (Array.isArray(s.notes) ? s.notes : []).forEach(function (n) {
        var o;
        if (!n || typeof n !== 'object' || !str(n.text) || out.length >= 200) return;
        o = { text: str(n.text), chords: Array.isArray(n.chords) ? n.chords.filter(function (c) { return typeof c === 'string' && c; }).slice(0, 32) : [] };
        if (typeof n.href === 'string' && /^https?:\/\/\S+$/i.test(n.href)) o.href = n.href;
        out.push(o);
      });
    });
    return out;
  }
  function go(page) { if (App.switchTo) App.switchTo(page); return page; }
  function openChart(id) {
    if (App.chordChart && App.chordChart.open && App.chordChart.open(id)) return 'chart';
    App.store.set('cc.active', id);                    // the chart page reads this when it shows ...
    App.emit('charts:synced', { from: 'open' });       // ... and now, when it is the page on screen
    return go('chart');
  }
  // a tap on its chip in My library (the chip's number is its place in the stored list)
  function openLib(e) {
    var chip = null, it = e.libItem;
    go('songs');
    try { chip = document.querySelector('#sg-lib [data-sgload="' + e.libIndex + '"]'); } catch (err) { chip = null; }
    if (chip) chip.click();
    else if (it && it.kind !== 'score' && App.songs && App.songs.load) App.songs.load({ name: it.name, steps: it.steps, bars: it.bars, srcType: it.srcType });
    return 'songs';
  }
  function open(id) {
    var e;
    try { e = pick(build(), id); } catch (err) { e = null; }
    if (!e) return null;
    try {
      if (e.has.chart) return openChart(e.has.chart);
      if (e.has.saved) { if (App.songTutor && App.songTutor.load) App.songTutor.load(e.has.saved); return go('songs'); }
      if (e.has.lib) return openLib(e);
      if (e.now && App.songTutor && App.songTutor.load) App.songTutor.load('');   // the song card shows the song playing now
      return go('songs');
    } catch (err) {
      if (window.console) console.error('songList.open', err);
      return null;
    }
  }

  var api = { all: all, match: match, notesFor: notesFor, open: open, _fold: fold, _reads: reads, _title: tidyTitle };
  App.songList = api;
  window.SLSongList = api;
})();
