/* soundLAB - FOLLOW SPOTIFY (App.nowPlaying; docs/SPOTIFY.md, suite tests/nowplaying.test.js).
 *
 * Not a page: a section at the bottom of THE key dropdown (the clef key chip
 * #ctx-btn opens #ctxbar; in a full-screen view the same dropdown moves into the
 * host). A "Follow Spotify" switch (np.on, default off). When it is on, soundLAB
 * asks the PC's Spotify Link (Key Lights' helper, http://localhost:4590) what the
 * Spotify app is playing, finds the song's key (js/songkey.js: Deezer / iTunes /
 * ReccoBeats through the helper + a listening check on the 30 s clip,
 * js/keyfinder.js) and sets the APP key the way the dropdown does
 * (fb.root / fb.scale / fb.mode + 'fb:set', source 'spotify'), so every page and
 * the LUMI follow. The scale family stays (pentatonic stays pentatonic, blues
 * stays blues). "Tempo too" (np.tempo, default on) sets met.bpm ('tempo', source
 * 'spotify'). Per-song picks in np.over, lookups cached in np.songs.
 *
 * KEY CHANGES TOO (np.keys, default OFF since 2.6.3 at the owner's ask; needs Spotify Link 1.4+, ping listen:true):
 * js/keyfollow.js listens to the PC's sound through the helper (/api/audio, kept
 * in memory on the PC only) with js/keytrack.js, moves the app key when the song
 * changes key, and remembers it per song (np.changes) so the next play moves on
 * time. A key changed by hand stops it for that song, like the song key.
 *
 * KEYS LESSONS (2.3.2): a Keys scale lesson plays in its own key
 * ('kl:run' {on} from js/keylessons.js, which lists lessons in the song's key first);
 * its key is not a hand change, and when it ends the app goes back to the song's
 * key (same scale family). App.nowPlaying.songKey() = the song's key for other
 * modules, following() = the app key is the one set for the song,
 * 'np:key' {song, key, name} on a new
 * song key ({key: null} when there is none).
 *
 * RIGHT OR WRONG (2.5.3): a thumbs up / down beside the song's key (np.votes per song,
 * the latest vote wins). Picking another key for the song, or changing the key by hand
 * while it plays, marks it wrong by itself (auto 'pick' | 'hand'; a thumbs up undoes it). Each thumbs-down keeps what soundLAB showed (key, Spotify's key,
 * the mode finder's scores, a key picked by hand afterwards). Once 5 songs are down
 * with no thumbs up and not sent yet, a bar offers "Send for a fix": one tap opens a
 * filled-in GitHub issue (label key-feedback) that a weekly Claude check reads.
 *
 * Nothing contacts localhost until the switch is on. Only song names leave the
 * PC (to the catalogs, through the helper); nothing is recorded.
 * Test hook: window.SLNowPlaying. Test settings: window.SL_NP_CONFIG
 * {base, poll, settle, ask, supported, rbSpacing}.
 */
(function () {
  'use strict';
  var App = window.App, Theory = window.Theory, SK = window.SLSongKey;
  if (!App || !Theory || !SK) return;
  var CFG = window.SL_NP_CONFIG || {};
  var BASE = CFG.base || 'http://localhost:4590';
  var POLL_MS = CFG.poll || 1500;                        // how often the helper is asked what is playing
  var SETTLE_MS = CFG.settle != null ? CFG.settle : 1200; // a song must stay on this long before it is looked up (skipping tracks)
  var ASK_MS = CFG.ask || 1500;                          // a first request this slow = Chrome is asking about the local network
  var HIT_DAYS = 90, MISS_DAYS = 1, RETRY_MIN = 10, CACHE_MAX = 400;
  if (typeof CFG.rbSpacing === 'number') SK.rbSpacingMs = CFG.rbSpacing;
  var store = App.store, icon = App.icon;
  var CLIENT = 'sl-' + Math.random().toString(36).slice(2, 10);   // names this window to the helper (polling keeps it running)

  var BADGES = { sure: 'Sure ✓✓', likely: 'Pretty sure ✓', guess: 'Good guess', unsure: 'Not sure – check by ear', you: 'Set by you ★', none: 'No key found', busy: 'Finding the key…' };

  var st = {
    on: store.get('np.on', false) === true,
    tempo: store.get('np.tempo', true) !== false,
    keys: store.get('np.keys', false) === true,   // key changes inside the song (keyfollow.js); OFF unless turned on (owner, 2026-12-18)
    chords: store.get('np.chords', false) === true, // ACTIVE CHORDS: the chord playing now (chordfollow.js)
    modes: store.get('np.modes', true) !== false,   // THE REAL HOME NOTE: the mode heard from the chords (modefinder.js)
    listen: null,         // Spotify Link can listen (1.4+): null = not asked yet
    link: 'off',          // off | connecting | asking | up | down | denied | unsupported
    fails: 0,
    now: null,            // the helper's last /api/now answer
    song: null,           // the song being followed (see startSong)
    advert: false,
    busy: false,          // a poll is out
    ctl: '',              // a play / skip press is out
    held: false,          // a scale lesson runs: the key waits for it
    lesson: null,         // a Keys scale lesson owns the key: {follow, scale} from when it started
    seq: 0
  };

  // ---------------------------------------------------------------- where it runs
  // Spotify Link is a Windows program on the studio PC; iPad / Android / the claude.ai
  // viewer cannot reach it.
  function supported() {
    if (CFG.supported != null) return !!CFG.supported;
    if (window.SL_ARTIFACT) return false;
    if (App.midi && App.midi.platform && App.midi.platform !== 'web') return false;
    var ua = navigator.userAgent || '';
    return /Windows NT/.test(ua) && !/Mobile|Android|iPhone|iPad/.test(ua);
  }

  // ---------------------------------------------------------------- the helper
  function req(path, opts) {
    opts = opts || {};
    var ctl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, opts.ms || 6000) : null;
    var init = { method: opts.method || 'GET', cache: 'no-store', mode: 'cors', credentials: 'omit', headers: { 'X-KL': '1' } };
    if (ctl) init.signal = ctl.signal;
    if (opts.keepalive) init.keepalive = true;
    return fetch(BASE + path, init).then(function (r) { if (timer) clearTimeout(timer); return r; }, function (e) { if (timer) clearTimeout(timer); throw e; });
  }
  // the catalogs, fetched for us by the helper (only the hosts it allows)
  var io = {
    errors: 0,
    get: function (url) {
      return req('/api/fetch?u=' + encodeURIComponent(url), { ms: 20000 }).then(function (r) {
        if (!r.ok) { if (r.status !== 404) io.errors++; throw new Error('HTTP ' + r.status); }
        return r;
      }, function (e) { io.errors++; throw e; });
    },
    json: function (url) { return io.get(url).then(function (r) { return r.json(); }); },
    bytes: function (url) { return io.get(url).then(function (r) { return r.arrayBuffer(); }); }
  };
  // Chrome 142+ can block a site from reaching this PC ("local network access")
  function blockedByChrome() {
    var p = navigator.permissions;
    if (!p || !p.query) return Promise.resolve(false);
    var names = ['loopback-network', 'local-network-access', 'local-network'], i = 0;
    function next() {
      if (i >= names.length) return Promise.resolve(false);
      var n = names[i++];
      return p.query({ name: n }).then(function (s) { return s && s.state === 'denied' ? true : next(); }, next);
    }
    return next();
  }

  // ---------------------------------------------------------------- storage
  function cacheAll() { var c = store.get('np.songs', {}); return c && typeof c === 'object' ? c : {}; }
  function cacheGet(id) {
    var e = cacheAll()[id]; if (!e) return null;
    var age = (Date.now() - (e.t || 0)) / 864e5, limit = e.match ? HIT_DAYS : MISS_DAYS;
    if ((e.db && e.db.temp) || (e.audio && e.audio.temp)) limit = RETRY_MIN / 1440;   // a catalog was unreachable: ask again soon
    return age > limit ? null : e;
  }
  function cachePut(id, res) {
    var c = cacheAll(); c[id] = { t: Date.now(), match: res.match, db: res.db, audio: res.audio };
    var ids = Object.keys(c);
    if (ids.length > CACHE_MAX) ids.sort(function (a, b) { return (c[a].t || 0) - (c[b].t || 0); }).slice(0, ids.length - CACHE_MAX).forEach(function (k) { delete c[k]; });
    store.set('np.songs', c);
  }
  function overrides() { var o = store.get('np.over', {}); return o && typeof o === 'object' ? o : {}; }
  function overrideGet(id) { return SK.fromId(overrides()[id]); }
  function overrideSet(id, k) { var o = overrides(); if (k) o[id] = SK.keyId(k); else delete o[id]; store.set('np.over', o); }

  // ---------------------------------------------------------------- following
  function appNow() {
    var r = store.get('fb.root', 9), sc = store.get('fb.scale', 'minorPent');
    return { root: typeof r === 'number' ? Theory.mod12(r) : 9, scale: Theory.SCALES[sc] ? sc : 'minorPent' };
  }
  function startKey() { var s = st.song; return s && s.decision && s.decision.key ? s.decision.key : null; }
  function songKey() { var s = st.song; return s && s.live && st.keys ? s.live.key : startKey(); }
  // THE REAL KEY (2.4.4): the mode the chords say, on the home note they keep landing on
  // (Spotify's "D major" heard as A Mixolydian), while the song plays in the key it was found for.
  // A key picked by hand wins; a key change inside the song goes back to plain major / minor.
  function modeOn() { var s = st.song, m = s && s.mode; return !!(st.modes && m && m.changed && s.decision && s.decision.confidence !== 'you' && SK.sameKey(songKey(), m.base)); }
  function realKey() { return modeOn() ? st.song.mode.key : songKey(); }
  // the user changed the key by hand after it was set for this song
  // (a scale lesson's own key does not count: it was following when the lesson took the key, or not)
  function handChanged() {
    var s = st.song; if (!s || !s.pushed) return false;
    if (st.lesson) return !st.lesson.follow;
    var cur = appNow();
    return cur.root !== s.pushed.root || cur.scale !== s.pushed.scale;
  }
  function lessonOn() { return !!st.lesson || document.documentElement.classList.contains('kl-running'); }
  // set the app key for the song, the way the dropdown does (one shared path: every page + the LUMI follow)
  // family: the scale family to keep (after a lesson: the one from before it)
  function follow(force, family) { push(force, family); announce(); }
  function push(force, family) {
    var s = st.song, k = realKey();
    if (!st.on || !s || !k) return;
    if (!force && lessonOn()) { st.held = true; return; }   // a scale lesson owns the key now
    st.held = false;
    if (!force && handChanged()) return;
    var cur = appNow(), t = SK.appScale(k, family || cur.scale);
    s.pushed = t;
    if (t.root === cur.root && t.scale === cur.scale) return;
    store.set('fb.root', t.root); store.set('fb.scale', t.scale); store.set('fb.mode', 1);
    App.emit('fb:set', { source: 'spotify', root: t.root, scale: t.scale, mode: 1 });
  }
  // 'np:key': the song's key is new (a new song, a key change inside it, a pick), or gone
  var said = '';
  function announce() {
    var s = st.song, k = st.on && s ? realKey() : null, sig = k ? s.id + '|' + SK.keyId(k) : '';
    if (sig === said) return;
    said = sig;
    App.emit('np:key', k ? { song: s.id, title: s.np.title, key: { pc: k.pc, mode: k.mode }, name: SK.keyName(k) } : { song: null, key: null });
  }
  // a Keys scale lesson took the key (on) or gave it back (off): back to the song's key,
  // in the scale family from before the lesson, if the app was following the song then
  function lessonRun(on) {
    if (on) {
      if (!st.lesson) st.lesson = { follow: !!(st.on && st.song) && !handChanged(), scale: appNow().scale };
      return;
    }
    var was = st.lesson; st.lesson = null;
    if (!was) return;
    if (was.follow) follow(true, was.scale);
    else if (st.held) follow(false);                       // a song that started during the lesson
    if (FW && st.song && was.follow) FW.hold(false);
    paint();
  }
  function songBpm(s) { var b = (s && s.db && s.db.ok && s.db.bpm) || (s && s.match && s.match.bpm) || 0; return b > 0 ? Math.max(30, Math.min(280, Math.round(b))) : 0; }
  function followTempo(force) {
    var s = st.song, b = songBpm(s);
    if (!st.on || !st.tempo || !b || (s.tempoPushed && !force)) return;
    s.tempoPushed = b;
    if ((parseInt(store.get('met.bpm', 120), 10) || 120) === b) return;
    store.set('met.bpm', b);
    App.emit('tempo', { bpm: b, source: 'spotify' });
  }
  function redecide(force) {
    var s = st.song; if (!s) return;
    s.decision = SK.decide(s.db, s.audio, overrideGet(s.id));
    syncChanges();
    modeCheck(true, true);
    follow(force); followTempo(false);
  }

  // ---------------------------------------------------------------- key changes inside the song
  var FW = null;
  function changesAll() { var m = store.get('np.changes', {}); return m && typeof m === 'object' && !Array.isArray(m) ? m : {}; }
  function makeFollower() {
    if (FW || !window.KLKeyFollow || !window.KLKeyTrack) return FW;
    FW = window.KLKeyFollow.create({
      ask: function (path) { return req(path, { ms: 8000 }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }); },
      load: function (id) { return changesAll()[id] || null; },
      save: function (id, list) { var m = changesAll(); if (list && list.length) m[id] = list; else delete m[id]; store.set('np.changes', m); },
      onKey: function (key, info) {
        var s = st.song; if (!s) return;
        if (handChanged()) { FW.hold(true); paint(); return; }     // changed by hand: the song's keys wait for "Follow the song again"
        s.live = { key: { pc: key.pc, mode: key.mode }, why: info.why, t: info.t };
        if (CF) CF.key({ pc: key.pc, mode: key.mode });          // active chords: the new key's chords win ties
        follow(false); paint();
        if ((info.why === 'heard' || info.why === 'remembered') && App.toast && !st.held) App.toast('Key change: ' + SK.keyName(s.live.key));
      },
      onState: function () { paint(); }
    });
    return FW;
  }
  function canFollowChanges() { return st.on && st.keys && st.listen === true && !!makeFollower(); }
  // tell the follower the song and its key at the start (found, or picked)
  function syncChanges() {
    var s = st.song, k = startKey();
    if (!FW) { if (!canFollowChanges()) return; }
    if (!s || !k || !canFollowChanges()) { if (s) s.live = null; FW.song(null); return; }
    var fs = FW.state();
    if (fs.song !== s.id || !fs.start || fs.start.pc !== k.pc || fs.start.mode !== k.mode) s.live = null;
    FW.song(s.id, { pc: k.pc, mode: k.mode });
  }
  // Spotify Link 1.4+ can listen (asked once per connection)
  function askListen() {
    if (st.listen !== null) return;
    st.listen = false;
    req('/api/ping', { ms: 4000 }).then(function (r) { return r.json(); }).then(function (j) {
      st.listen = !!(j && j.listen === true);
      if (st.listen) syncChanges();
      paint();
    }, function () { st.listen = null; });
  }
  function setKeys(on) {
    st.keys = !!on; store.set('np.keys', st.keys);
    if (FW) FW.enable(st.keys);
    var s = st.song; if (s) s.live = null;
    syncChanges(); follow(false); paint();
  }
  function clock(sec) { sec = Math.max(0, Math.round(sec || 0)); return Math.floor(sec / 60) + ':' + ('0' + (sec % 60)).slice(-2); }
  function changesText() {
    if (!st.keys) return 'Moves the key when the song changes key';
    if (st.listen === false) return 'Needs the newer Spotify Link on the PC';
    if (!FW || st.listen !== true) return 'Moves the key when the song changes key';
    var s = st.song, fs = FW.state(), lv = s && s.live;
    if (fs.held || (s && handChanged())) return 'Waits: you changed the key by hand';
    if (lv && lv.t > 0 && (lv.why === 'heard' || lv.why === 'remembered')) return 'Key change at ' + clock(lv.t) + (lv.why === 'heard' ? ' (heard just now)' : ' (remembered)');
    if (fs.error && fs.listening) return 'Cannot hear the PC sound right now';
    if (fs.listening) return fs.hearing ? 'Listening to the song' : 'Listening (no sound yet)';
    var n = s ? (changesAll()[s.id] || []).length : 0;
    return n ? 'This song changes key ' + (n === 1 ? 'once' : n + ' times') : 'Moves the key when the song changes key';
  }

  // ---------------------------------------------------------------- active chords (2.4)
  // The chord of the moment, heard from the PC sound (same Spotify Link listening as key
  // changes) and remembered per song (np.chordmap), shown by js/activechords.js on every page.
  var CF = null, CHORD_SONGS = 120;
  function chordMap() { var m = store.get('np.chordmap', {}); return m && typeof m === 'object' && !Array.isArray(m) ? m : {}; }
  // a steady timer that keeps going when soundLAB is covered (page timers get throttled)
  function everyMs(ms, fn) {
    try {
      var url = URL.createObjectURL(new Blob(['var t=setInterval(function(){postMessage(1)},' + ms + ');onmessage=function(){clearInterval(t);close()}'], { type: 'application/javascript' }));
      var w = new Worker(url);
      w.onmessage = fn;
      return function () { try { w.postMessage(0); w.terminate(); } catch (e) { /* gone */ } URL.revokeObjectURL(url); };
    } catch (e) { var id = setInterval(fn, ms); return function () { clearInterval(id); }; }
  }
  function makeChords() {
    if (CF || !window.KLChordFollow || !window.KLChordTrack) return CF;
    CF = window.KLChordFollow.create({
      ask: function (path) { return req(path, { ms: 5000 }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }); },
      load: function (id) { var e = chordMap()[id]; return e && e.l ? e.l : null; },
      save: function (id, list) {
        var m = chordMap();
        if (list && list.length) m[id] = { u: Date.now(), l: list }; else delete m[id];
        var ids = Object.keys(m);
        if (ids.length > CHORD_SONGS) ids.sort(function (a, b) { return (m[a].u || 0) - (m[b].u || 0); }).slice(0, ids.length - CHORD_SONGS).forEach(function (k) { delete m[k]; });
        try { store.set('np.chordmap', m); } catch (e) { /* storage full: keep going live */ }
      },
      onChord: function (now, next, info) { if (App.activeChords && (st.chords || !now)) App.activeChords.set(now, next, info); paintChords(); },
      onState: function () { paintChords(); modeCheck(false); },
      every: everyMs
    });
    return CF;
  }
  // the chord listener runs for Active chords and for the mode finder (which only reads its list)
  // (a key changed by hand stops the mode finder's listening for the song, like key changes)
  function canChords() { return st.on && (st.chords || (st.modes && !handChanged())) && st.listen === true && !!makeChords(); }
  // tell the chord follower the song and its key (called on every /api/now answer)
  function syncChords() {
    var s = st.song;
    if (!CF && !canChords()) return;
    if (!s || !canChords()) { CF.song(null); if (App.activeChords) App.activeChords.clear(); return; }
    if (!st.chords && App.activeChords && App.activeChords.state().now) App.activeChords.clear();
    var k = songKey();
    CF.song(s.id, k ? { pc: k.pc, mode: k.mode } : null);
  }
  function setChords(on) {
    st.chords = !!on; store.set('np.chords', st.chords);
    if (CF) CF.enable(st.chords || st.modes);
    if (!st.chords && App.activeChords) App.activeChords.clear();
    syncChords(); paint();
  }

  // ---------------------------------------------------------------- the real home note (2.4.4)
  // modefinder.js reads the song's chords (heard now + remembered) against the key Spotify
  // gave. A new answer replaces one already in use only after it holds for 3 looks in a row
  // (about 6 s), so the key never flickers while the chords come in.
  var MF = window.SLModeFinder, MODE_EVERY = 2000, MODE_HOLD = 3;
  // the song database AND our own listening check named this very key
  function bothSay(s, k) {
    var d = s.db && s.db.ok && s.db.key, a = s.audio && s.audio.ok && s.audio.best;
    return !!(d && a && d.pc === k.pc && d.mode === k.mode && a.pc === k.pc && a.mode === k.mode);
  }
  function modeCheck(force, quiet) {
    var s = st.song;
    if (!s || !MF || handChanged()) return;       // a key changed by hand: the mode found so far waits with it
    var now = Date.now();
    if (!force && s.modeAt && now - s.modeAt < MODE_EVERY) return;
    s.modeAt = now;
    var base = startKey(), was = modeOn() ? SK.keyId(realKey()) : '';
    if (!st.modes || !base || !CF || CF.state().song !== s.id) { s.mode = null; s.modeNext = null; }
    else {
      var r = MF.find(base, CF.list(), { end: s.np.duration || 0, both: bothSay(s, base) });
      var id = r.changed ? SK.keyId(r.key) : 'base', cur = s.mode && s.mode.changed ? SK.keyId(s.mode.key) : 'base';
      if (!s.mode || s.mode.confidence === 'none' || !SK.sameKey(s.mode.base, base) || id === cur) { s.mode = r; s.modeNext = null; }
      else {
        s.modeNext = s.modeNext && s.modeNext.id === id ? { id: id, n: s.modeNext.n + 1 } : { id: id, n: 1 };
        if (s.modeNext.n >= MODE_HOLD) { s.mode = r; s.modeNext = null; }
      }
    }
    var is = modeOn() ? SK.keyId(realKey()) : '';
    if (is !== was && !quiet) { follow(false); paint(); }
    else if (!quiet) paintMode();
  }
  function setModes(on) {
    st.modes = !!on; store.set('np.modes', st.modes);
    if (CF) CF.enable(st.chords || st.modes);
    syncChords(); modeCheck(true); follow(false); paint();
  }
  function modesText() {
    var s = st.song, m = s && s.mode;
    if (!st.modes) return 'Spotify only says major or minor. This hears the real home note.';
    if (st.listen === false) return 'Needs the newer Spotify Link on the PC';
    if (!s || !s.decision || !s.decision.key) return 'Spotify only says major or minor. This hears the real home note.';
    if (s.decision.confidence === 'you') return 'Off for this song: you picked the key';
    if (!m || m.confidence === 'none') return CF && CF.state().listening ? 'Listening to the chords for the home note…' : 'Hears the home note from the chords when the song plays';
    if (modeOn()) return 'Home note ' + SK.keyName(m.key).split(' ')[0] + ', heard from ' + m.changes + ' chord changes';
    if (m.changed) return 'The song changed key, so plain ' + SK.keyName(songKey());
    return 'The chords agree with Spotify: ' + SK.keyName(m.base);
  }
  var modePaintT = null;
  function paintMode() {
    if (!ui || !ui.mc || modePaintT) return;
    modePaintT = setTimeout(function () { modePaintT = null; setSwitch(ui.msw, st.modes); text(ui.mc, modesText()); }, 0);
  }
  function chordsText() {
    if (!st.chords) return 'Lights the chord playing now. The rest of the key dims.';
    if (st.listen === false) return 'Needs the newer Spotify Link on the PC';
    if (!CF || st.listen !== true) return 'Lights the chord playing now. The rest of the key dims.';
    var fs = CF.state(), a = App.activeChords ? App.activeChords.state() : null;
    if (fs.error && fs.listening) return 'Cannot hear the PC sound right now';
    if (a && a.name) return 'Now ' + a.name + (a.nextName && a.nextName !== a.name ? ' · next ' + a.nextName : '') + (a.why === 'remembered' ? ' (on time: remembered)' : ' (heard)');
    if (fs.listening) return fs.hearing ? 'Listening for chords…' : 'Listening (no sound yet)';
    return fs.points ? 'This song: ' + fs.points + ' chords remembered' : 'Lights the chord playing now. The rest of the key dims.';
  }
  var chordPaintT = null;
  function paintChords() {
    if (!ui || !ui.cc || chordPaintT) return;
    chordPaintT = setTimeout(function () { chordPaintT = null; setSwitch(ui.csw, st.chords); text(ui.cc, chordsText()); }, 0);
  }

  function startSong(n, id) {
    var s = {
      id: id, token: ++st.seq, status: n.status, loading: true, netError: false, fromCache: false,
      np: { title: n.title, artist: n.artist || '', album: n.album || '', duration: n.durationSec || 0 },
      match: null, db: null, audio: null, decision: null, pushed: null, tempoPushed: 0
    };
    st.song = s;
    var cached = cacheGet(id);
    if (cached) {
      s.match = cached.match; s.db = cached.db; s.audio = cached.audio; s.loading = false; s.fromCache = true;
      redecide(false); paint(); return;
    }
    redecide(false); paint();
    setTimeout(function () {
      if (st.song !== s || !st.on) return;
      // one more look right before the catalogs are asked, so skipping through songs never costs a lookup
      req('/api/now?w=' + CLIENT, { ms: 4000 }).then(function (r) { return r.json(); }).then(function (n2) {
        if (st.song !== s) return false;
        if (isOtherSong(n2, s.id)) { onNow(n2); return false; }
        return true;
      }, function () { return st.song === s; }).then(function (go) { if (go) runLookup(s); });
    }, SETTLE_MS);
  }
  function isSong(n) { return !!(n && n.ok && n.title && n.spotify && !SK.isNotASong(n)); }
  function isOtherSong(n, id) { return isSong(n) && SK.songId(n.artist, n.title) !== id; }
  function runLookup(s) {
    var errorsBefore = io.errors;
    SK.lookup(s.np, io, function (part, value) {
      if (st.song !== s) return;
      if (part === 'match' || part === 'details') s.match = value;
      if (part === 'db') s.db = value;
      if (part === 'audio') s.audio = value;
      redecide(false); paint();
    }).then(function (res) {
      if (st.song !== s) return;
      s.match = res.match; s.db = res.db; s.audio = res.audio; s.loading = false;
      s.netError = !res.match && io.errors > errorsBefore;
      if (!s.netError) cachePut(s.id, res);
      redecide(false); paint();
    });
  }

  function onNow(n) {
    st.now = n;
    if (!n || !n.ok || !n.title || !n.spotify) { st.advert = false; if (st.song) st.song.status = 'Stopped'; paint(); return; }
    if (SK.isNotASong(n)) { st.advert = true; paint(); return; }        // an advert: keep the last song and its key
    st.advert = false;
    var id = SK.songId(n.artist, n.title);
    if (!st.song || st.song.id !== id) startSong(n, id);
    else { st.song.status = n.status; if (st.held) follow(false); paint(); }
    if (FW && st.song && st.song.id === id) FW.now(n, id);
    if (CF || canChords()) { syncChords(); if (CF && st.song && st.song.id === id) CF.now(n, id); }
    modeCheck(false);
  }
  function tick() {
    if (!st.on || st.busy || !supported()) return;
    st.busy = true;
    var first = st.link !== 'up', askT = null;
    if (st.link === 'connecting') askT = setTimeout(function () { if (st.busy && st.link === 'connecting') { st.link = 'asking'; paint(); } }, ASK_MS);
    req('/api/now?w=' + CLIENT, { ms: first ? 60000 : 6000 }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (n) {
      clearTimeout(askT); st.busy = false;
      if (!st.on) return;
      st.fails = 0; st.link = 'up';
      askListen();
      onNow(n);
    }, function () {
      clearTimeout(askT); st.busy = false;
      if (!st.on) return;
      st.fails++;
      if (st.link !== 'up' || st.fails >= 2) {
        blockedByChrome().then(function (blocked) { if (!st.on) return; st.link = blocked ? 'denied' : 'down'; paint(); });
      }
    });
  }
  // a worker timer keeps ticking when soundLAB is covered or minimised (page timers get throttled)
  var ticker = null;
  function startTicker() {
    if (ticker) return;
    try {
      var url = URL.createObjectURL(new Blob(['var t=setInterval(function(){postMessage(1)},' + POLL_MS + ');onmessage=function(){clearInterval(t);close()}'], { type: 'application/javascript' }));
      var w = new Worker(url);
      w.onmessage = tick;
      ticker = function () { try { w.postMessage(0); w.terminate(); } catch (e) { /* gone */ } URL.revokeObjectURL(url); };
    } catch (e) {
      var id = setInterval(tick, POLL_MS);
      ticker = function () { clearInterval(id); };
    }
  }
  function stopTicker() { if (ticker) { ticker(); ticker = null; } }
  function bye(beacon) {
    var url = BASE + '/api/bye?w=' + CLIENT;
    try {
      if (beacon && navigator.sendBeacon) { navigator.sendBeacon(url); return; }
      req('/api/bye?w=' + CLIENT, { method: 'POST', ms: 3000, keepalive: true }).then(null, function () { /* helper gone already */ });
    } catch (e) { /* closing anyway */ }
  }

  // switched on at the foot of a scrolling dropdown (a phone): scroll the dropdown itself
  // (never the page, which would fold the top bar) so the section shows, its top kept in
  // view - again as the song and its key fill in, for a few seconds or until the user
  // touches or wheels the dropdown
  var revealBy = 0;
  function reveal() {
    var sec = ui && ui.sec, bar = sec && sec.parentNode;
    if (!bar || bar.scrollHeight <= bar.clientHeight) return;
    var br = bar.getBoundingClientRect(), sr = sec.getBoundingClientRect();
    if (sr.bottom > br.bottom) bar.scrollTop += Math.max(0, Math.min(sr.bottom - br.bottom + 8, sr.top - br.top - 8));
  }
  function setOn(on) {
    on = !!on;
    if (on === st.on) return;
    st.on = on; store.set('np.on', on);
    if (on) start();
    else { stopTicker(); if (st.link === 'up') bye(false); st.link = 'off'; st.now = null; st.song = null; st.fails = 0; st.held = false; st.advert = false; st.listen = null; if (FW) FW.song(null); if (CF) CF.song(null); if (App.activeChords) App.activeChords.clear(); }
    paint();
    App.emit('np:state', api.state());
  }
  function start() {
    if (!supported()) { st.link = 'unsupported'; return; }
    st.link = 'connecting'; st.fails = 0;
    startTicker(); tick();
  }
  function setTempo(on) {
    st.tempo = !!on; store.set('np.tempo', st.tempo);
    if (st.tempo) followTempo(true);
    paint();
  }
  function chooseKey(k) {
    var s = st.song; if (!s || !SK.isKey(k)) return;
    var was = realKey();
    if (was && !SK.sameKey(was, k)) autoDown(SK.keyName(k), 'pick');   // picking another key = the shown one was wrong
    overrideSet(s.id, k);
    redecide(true); paint();
  }
  function clearPick() {
    var s = st.song; if (!s) return;
    overrideSet(s.id, null); redecide(true); paint();
  }
  function control(what) {
    if (st.link !== 'up' || st.ctl) return;
    st.ctl = what; paint();
    req('/api/control?do=' + what, { method: 'POST', ms: 5000 }).then(function (r) {
      return r.json().then(null, function () { return { ok: r.ok }; });
    }).then(function (j) {
      st.ctl = '';
      if (!j || j.ok === false) { if (App.toast) App.toast('Spotify did not take that. Is the Spotify app open on this PC?'); }
      else if (what === 'playpause' && st.now) st.now.status = st.now.status === 'Playing' ? 'Paused' : 'Playing';   // shown right away; the next look confirms
      paint();
      setTimeout(tick, 300);
    }, function () {
      st.ctl = '';
      if (App.toast) App.toast('Could not reach Spotify Link on this PC.');
      paint();
    });
  }

  // ---------------------------------------------------------------- the dropdown section
  var ui = null;
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function sw(id, label) {
    var b = el('button', 'np-switch'); b.type = 'button'; b.id = id; b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', 'false'); b.setAttribute('aria-label', label);
    b.appendChild(el('span', 'np-track')).appendChild(el('span', 'np-knob'));
    return b;
  }
  function build() {
    var bar = document.getElementById('ctxbar');
    if (!bar || document.getElementById('cx-np')) return;
    var sec = el('section', 'cx-np'); sec.id = 'cx-np'; sec.setAttribute('aria-label', 'Follow Spotify');
    sec.innerHTML =
      '<div class="np-head">' +
        '<span class="np-ico" aria-hidden="true">' + icon('audiolines', 18) + '</span>' +
        '<span class="np-headtext"><b class="np-name" id="np-name">Follow Spotify</b><small class="np-sub" id="np-sub"></small></span>' +
      '</div>' +
      '<div class="np-body" id="np-body" hidden>' +
        '<div class="np-msg" id="np-msg" role="status" aria-live="polite" hidden></div>' +
        '<div class="np-song" id="np-song" hidden>' +
          '<span class="np-art" id="np-art" role="img" aria-label="Album cover">' + icon('note', 22) + '</span>' +
          '<span class="np-meta"><small class="np-state" id="np-state"></small><b class="np-title" id="np-title"></b><span class="np-artist" id="np-artist"></span><small class="np-album" id="np-album"></small></span>' +
          '<span class="np-ctl" role="group" aria-label="Spotify playback">' +
            '<button type="button" class="np-cbtn" id="np-prev" data-npctl="prev" aria-label="Previous song" title="Previous song">' + icon('skipback', 18) + '</button>' +
            '<button type="button" class="np-cbtn np-play" id="np-play" data-npctl="playpause" aria-label="Play or pause" title="Play / pause"></button>' +
            '<button type="button" class="np-cbtn" id="np-next" data-npctl="next" aria-label="Next song" title="Next song">' + icon('skipforward', 18) + '</button>' +
          '</span>' +
        '</div>' +
        '<div class="np-key" id="np-key" hidden>' +
          '<div class="np-keyline"><span class="np-badge" id="np-badge"></span><i class="np-root" id="np-root" aria-hidden="true" hidden></i><b class="np-keyname" id="np-keyname"></b><small class="np-notes" id="np-notes" hidden></small>' +
            '<span class="np-vote" role="group" aria-label="Is this key right?">' +
              '<button type="button" class="np-vbtn" data-npvote="up" aria-pressed="false" aria-label="Right key" title="Right key">' + icon('thumbsup', 16) + '</button>' +
              '<button type="button" class="np-vbtn" data-npvote="down" aria-pressed="false" aria-label="Wrong key" title="Wrong key">' + icon('thumbsdown', 16) + '</button>' +
            '</span></div>' +
          '<p class="np-why" id="np-why"></p>' +
          '<div class="np-alts" id="np-alts" hidden></div>' +
          '<div class="np-report" id="np-report" hidden><span class="np-reporttext" id="np-reporttext"></span><button type="button" class="chip np-send" data-npsend>Send for a fix</button></div>' +
        '</div>' +
        '<div class="np-opt" id="np-opt"><span class="np-optlabel"><b>Tempo too</b><small id="np-bpm"></small></span></div>' +
        '<div class="np-opt" id="np-mopt"><span class="np-optlabel"><b>Real home note (mode)</b><small id="np-mc"></small></span></div>' +
        '<div class="np-opt" id="np-kopt"><span class="np-optlabel"><b>Key changes too</b><small id="np-kc"></small></span></div>' +
        '<div class="np-opt" id="np-copt"><span class="np-optlabel"><b>Active chords</b><small id="np-cc"></small></span></div>' +
      '</div>';
    var head = sec.querySelector('.np-head'), main = sw('np-switch', 'Follow Spotify');
    head.appendChild(main);
    var tsw = sw('np-tempo', 'Set the tempo from the song too');
    sec.querySelector('#np-opt').appendChild(tsw);
    var msw = sw('np-modes', 'Hear the real home note and mode from the chords');
    sec.querySelector('#np-mopt').appendChild(msw);
    msw.addEventListener('click', function () { setModes(!st.modes); });
    var ksw = sw('np-keys', 'Follow key changes inside the song too');
    sec.querySelector('#np-kopt').appendChild(ksw);
    var csw = sw('np-chords', 'Light the chord playing now');
    sec.querySelector('#np-copt').appendChild(csw);
    csw.addEventListener('click', function () { setChords(!st.chords); });
    bar.appendChild(sec);
    main.addEventListener('click', function () { setOn(!st.on); revealBy = st.on ? Date.now() + 8000 : 0; if (st.on) reveal(); });
    ['wheel', 'touchstart', 'pointerdown'].forEach(function (ev) { bar.addEventListener(ev, function () { revealBy = 0; }, { passive: true }); });
    tsw.addEventListener('click', function () { setTempo(!st.tempo); });
    ksw.addEventListener('click', function () { setKeys(!st.keys); });
    sec.addEventListener('click', function (e) {
      var c = e.target.closest('[data-npctl]'); if (c) { control(c.getAttribute('data-npctl')); return; }
      var a = e.target.closest('[data-npkey]'); if (a) { chooseKey(SK.fromId(a.getAttribute('data-npkey'))); return; }
      if (e.target.closest('[data-npauto]')) { clearPick(); return; }
      var v = e.target.closest('[data-npvote]'); if (v) { vote(v.getAttribute('data-npvote')); return; }
      if (e.target.closest('[data-npsend]')) { sendReport(); return; }
      if (e.target.closest('[data-npagain]')) {
        // the song's key again, then its key changes (a later part's key arrives through onKey)
        if (st.song) st.song.live = null;
        follow(true); if (FW) FW.hold(false); paint(); return;
      }
      if (e.target.closest('[data-npretry]')) { st.link = 'connecting'; st.fails = 0; tick(); paint(); }
    });
    ui = {
      vote: sec.querySelector('.np-vote'), report: sec.querySelector('#np-report'), reportText: sec.querySelector('#np-reporttext'),
      sec: sec, sub: sec.querySelector('#np-sub'), main: main, body: sec.querySelector('#np-body'), msg: sec.querySelector('#np-msg'),
      song: sec.querySelector('#np-song'), art: sec.querySelector('#np-art'), state: sec.querySelector('#np-state'), title: sec.querySelector('#np-title'),
      artist: sec.querySelector('#np-artist'), album: sec.querySelector('#np-album'), play: sec.querySelector('#np-play'),
      prev: sec.querySelector('#np-prev'), next: sec.querySelector('#np-next'), key: sec.querySelector('#np-key'), badge: sec.querySelector('#np-badge'),
      keyname: sec.querySelector('#np-keyname'), why: sec.querySelector('#np-why'), alts: sec.querySelector('#np-alts'), tsw: tsw, bpm: sec.querySelector('#np-bpm'),
      ksw: ksw, kc: sec.querySelector('#np-kc'), csw: csw, cc: sec.querySelector('#np-cc'), msw: msw, mc: sec.querySelector('#np-mc'), notes: sec.querySelector('#np-notes'), root: sec.querySelector('#np-root'),
      msgSig: '', altSig: '', playSig: ''
    };
  }
  function setSwitch(b, on) { b.setAttribute('aria-checked', on ? 'true' : 'false'); b.classList.toggle('on', on); }
  function show(node, on) { if (node.hidden === !!on) node.hidden = !on; }
  function text(node, t) { t = t == null ? '' : String(t); if (node.textContent !== t) node.textContent = t; }
  // one message: a line in plain words, numbered steps, an optional button. Rebuilt only when it changes.
  function message(m) {
    var sig = m ? JSON.stringify(m) : '';
    if (sig === ui.msgSig) return;
    ui.msgSig = sig; ui.msg.innerHTML = '';
    show(ui.msg, !!m);
    if (!m) return;
    ui.msg.dataset.tone = m.tone || '';
    if (m.title) ui.msg.appendChild(el('b', 'np-msgtitle', m.title));
    if (m.text) ui.msg.appendChild(el('span', 'np-msgtext', m.text));
    if (m.steps) { var ol = el('ol', 'np-steps'); m.steps.forEach(function (s) { ol.appendChild(el('li', '', s)); }); ui.msg.appendChild(ol); }
    if (m.button) { var b = el('button', 'chip np-msgbtn', m.button.label); b.type = 'button'; b.setAttribute(m.button.attr, ''); ui.msg.appendChild(b); }
  }
  var artUrl = '';
  function paintArt(url) {
    if (url === artUrl) return;
    artUrl = url; ui.art.style.backgroundImage = ''; ui.art.classList.remove('has-art');
    if (!url) return;
    var img = new Image();
    img.onload = function () { if (artUrl !== url) return; ui.art.style.backgroundImage = 'url("' + url + '")'; ui.art.classList.add('has-art'); };
    img.src = url;
  }
  function linkMessage() {
    switch (st.link) {
      case 'unsupported': return { text: 'Follow Spotify works in Chrome on the studio PC (Windows), with the Spotify app playing there.' };
      case 'connecting': return { text: 'Connecting to Spotify Link…' };
      case 'asking': return { tone: 'warn', title: 'Chrome is asking near the top of the window: click Allow.', text: 'That lets soundLAB reach Spotify Link on this PC. Chrome asks only once.' };
      case 'denied': return { tone: 'bad', title: 'Chrome blocked soundLAB from Spotify Link.', steps: ['Click the icon at the left end of the address bar.', 'Set Local network access to Allow.', 'Reload soundLAB.'] };
      case 'down': return { tone: 'bad', title: 'Spotify Link is not running.', steps: ['Double-click Spotify Link on your Desktop.', 'Wait 2 seconds.', 'If Chrome asks to reach devices on this PC, click Allow.'], button: { label: 'Try again', attr: 'data-npretry' } };
    }
    return null;
  }
  function nowMessage() {
    var n = st.now;
    if (!n) return null;
    if (!n.ok) return { tone: 'warn', title: 'Windows did not say what is playing.', text: 'Close the Spotify app and open it again.' };
    if (st.advert) return { text: 'An advert is playing. The key stays.' };
    if (!n.title || !n.spotify) {
      if (n.spotifyOpen === false) return { tone: 'warn', title: 'Spotify is closed.', steps: ['Open the Spotify app on this PC.', 'Play a song.'] };
      return { title: 'Play a song in the Spotify app on this PC.', text: 'Playing on your phone? In Spotify, pick This computer.' };
    }
    return null;
  }
  function paint() {
    if (!ui) return;
    var on = st.on, s = st.song, live = on && st.link === 'up';
    setSwitch(ui.main, on);
    ui.sec.classList.toggle('on', on);
    show(ui.body, on);
    var sub = !supported() ? 'Works on the studio PC' : !on ? 'Use the key of the song playing in Spotify' :
      st.link === 'up' ? (s && realKey() ? 'Following: ' + SK.keyName(realKey()) : 'Spotify Link connected') :
      st.link === 'down' ? 'Spotify Link is not running' : st.link === 'denied' ? 'Blocked by Chrome' : 'Connecting…';
    text(ui.sub, sub);
    // the key chip says it follows the song (a small live mark): a page-level class,
    // so the full-screen key chip (built on first use) shows it too
    var following = live && !!(s && songKey()) && !handChanged();
    document.documentElement.classList.toggle('np-follow', following);
    if (!on) return;

    message(linkMessage() || (live ? nowMessage() : null) || (st.held && s ? { text: 'A scale lesson is running. The key follows the song when it ends.' } : null));

    // the song card
    show(ui.song, live && !!s);
    if (live && s) {
      var m = s.match, playing = st.now && st.now.ok && st.now.spotify && st.now.title && SK.songId(st.now.artist, st.now.title) === s.id;
      text(ui.state, !playing ? 'Last song' : s.status === 'Playing' ? 'Now playing' : s.status === 'Paused' ? 'Paused' : 'Now playing');
      text(ui.title, s.np.title);
      text(ui.artist, s.np.artist || (m && m.artist) || '');
      var bits = [], album = s.np.album || (m && m.album) || '';
      if (album) bits.push(album);
      if (m && m.year) bits.push(m.year);
      text(ui.album, bits.join(' · '));
      paintArt(m && m.cover && /^https:\/\//.test(m.cover) ? m.cover.replace(/["\\\s]/g, '') : '');
    }
    var spotOk = live && st.now && st.now.ok && st.now.spotifyOpen !== false;
    var isPlaying = !!(st.now && st.now.status === 'Playing' && st.now.spotify);
    var psig = (isPlaying ? 'p' : 's') + (spotOk ? 1 : 0) + st.ctl;
    if (psig !== ui.playSig) {
      ui.playSig = psig;
      ui.play.innerHTML = icon(isPlaying ? 'pause' : 'play', 18);
      ui.play.setAttribute('aria-label', isPlaying ? 'Pause' : 'Play');
      ui.play.classList.toggle('on', isPlaying);
      [ui.prev, ui.play, ui.next].forEach(function (b) { b.disabled = !spotOk || !!st.ctl; });
    }

    // the key
    show(ui.key, live && !!s);
    if (live && s) {
      var d = s.decision || { confidence: 'none', why: '', alternatives: [] }, k = realKey(), modal = modeOn();
      var finding = s.loading && d.confidence === 'none';
      var level = finding ? 'busy' : d.confidence;
      ui.badge.dataset.level = level;
      text(ui.badge, BADGES[level] + (s.loading && !finding && d.confidence !== 'you' ? ' …' : ''));
      text(ui.keyname, k ? SK.keyName(k) : '–');
      ui.keyname.classList.toggle('none', !k);
      // the mode leads; the major key with the same notes (what Spotify said) rides along small
      var parentNote = modal ? SK.keyName(s.mode.base) + (SK.sameNotes(k, s.mode.base) ? ' notes' : ' + one note') : '';
      text(ui.notes, parentNote); show(ui.notes, !!parentNote);
      ui.key.classList.toggle('modal', modal);
      // the home note's own color (the root is degree 1: red in the default palette)
      var C = App.colors, rc = k && C ? (C.mode() === 'interval' ? C.degrees()[0] : C.forPitch(60 + k.pc)) : '';
      show(ui.root, !!rc); if (rc && ui.root.style.background !== rc) ui.root.style.background = rc;
      var sk = startKey(), later = s.live && st.keys && sk && (s.live.key.pc !== sk.pc || s.live.key.mode !== sk.mode);
      text(ui.why, finding ? 'Looking the song up and listening to a short clip.' : s.netError ? 'Could not reach the song catalogs. Check the internet, then play the song again.' :
        (later ? 'The song starts in ' + SK.keyName(sk) + '. ' : '') + (modal ? 'Spotify says ' + SK.keyName(s.mode.base) + '. ' + s.mode.why : d.why));
      paintAlts(s, d, k);
      paintVote(s, k && !finding);
    }
    paintReport(live);
    setSwitch(ui.tsw, st.tempo);
    setSwitch(ui.ksw, st.keys);
    text(ui.kc, changesText());
    setSwitch(ui.msw, st.modes);
    text(ui.mc, modesText());
    setSwitch(ui.csw, st.chords);
    text(ui.cc, chordsText());
    var b = songBpm(s);
    text(ui.bpm, live && b ? b + ' BPM from the song' : 'Sets the metronome when the song’s tempo is known');
    if (revealBy) { if (Date.now() > revealBy || !on) revealBy = 0; else { reveal(); if (live && s && !s.loading) revealBy = 0; } }
  }
  // ---------------------------------------------------------------- right or wrong (2.5.3)
  var VOTE_MAX = 200, REPORT_AT = 5;
  var ISSUE_URL = 'https://github.com/mreindl118-boop/GuitarPak/issues/new';
  function votes() { var v = store.get('np.votes', {}); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
  function pending() {
    var all = votes();
    return Object.keys(all).filter(function (id) { return all[id] && all[id].v === 'down' && !all[id].sent; })
      .sort(function (a, b) { return (all[a].t || 0) - (all[b].t || 0); }).map(function (id) { return Object.assign({ id: id }, all[id]); });
  }
  // AUTOMATIC: another key picked for the song, or the key changed by hand while it plays,
  // marks the shown key wrong by itself (once per song; the right key is kept). A thumbs up
  // on the song takes it back.
  function autoDown(right, how) {
    var s = st.song, k = realKey(); if (!s || !k) return;
    var all = votes(), cur = all[s.id];
    if (cur && cur.sent) return;
    if (cur && cur.v === 'down') { if (right && cur.right !== right) { cur.right = right; store.set('np.votes', all); } return; }
    all[s.id] = record(s, k, 'down'); all[s.id].right = right || ''; all[s.id].auto = how;
    save(all);
    var n = pending().length;
    if (App.toast) App.toast(n >= REPORT_AT ? n + ' songs marked wrong: ready to send for a fix' : 'Marked wrong by itself (' + n + ' of ' + REPORT_AT + '). Tap 👍 if it was right.');
  }
  function save(all) {
    var ids = Object.keys(all);
    if (ids.length > VOTE_MAX) ids.sort(function (a, b) { return (all[a].t || 0) - (all[b].t || 0); }).slice(0, ids.length - VOTE_MAX).forEach(function (id) { delete all[id]; });
    store.set('np.votes', all);
  }
  function record(s, k, which) {
      var m = s.mode, d = s.decision || {};
      return which === 'up' ? { v: 'up', t: Date.now(), title: s.np.title, artist: s.np.artist, shown: SK.keyName(k) } : {
        v: 'down', t: Date.now(), title: s.np.title, artist: s.np.artist, album: s.np.album || '',
        shown: SK.keyName(k), spotify: songKey() ? SK.keyName(songKey()) : '', confidence: d.confidence || '', why: d.why || '',
        mode: m ? { on: modeOn(), confidence: m.confidence, changes: m.changes, seconds: m.seconds,
          scores: (m.scores || []).slice(0, 3).map(function (x) { return SK.keyName(x) + ' ' + x.score; }) } : null,
        chords: !!(CF && CF.state().song === s.id && CF.list().length), right: d.confidence === 'you' ? SK.keyName(k) : ''
      };
  }
  function vote(which) {
    var s = st.song, k = realKey(); if (!s || !k) return;
    var all = votes(), cur = all[s.id];
    if (cur && cur.v === which && !cur.sent) delete all[s.id];        // the same thumb again = take it back
    else all[s.id] = record(s, k, which);
    save(all);
    var n = pending().length;
    if (all[s.id] && App.toast) App.toast(which === 'up' ? 'Thanks. Marked right.' : n >= REPORT_AT ? n + ' songs marked wrong: ready to send for a fix' : 'Marked wrong (' + n + ' of ' + REPORT_AT + '). Pick the right key below if you know it.');
    paint();
  }
  function paintVote(s, on) {
    show(ui.vote, !!on);
    var cur = s && votes()[s.id], v = cur && !cur.sent ? cur.v : '';
    ui.vote.querySelectorAll('[data-npvote]').forEach(function (b) {
      var p = b.getAttribute('data-npvote') === v ? 'true' : 'false';
      if (b.getAttribute('aria-pressed') !== p) b.setAttribute('aria-pressed', p);
    });
  }
  function paintReport(live) {
    var n = pending().length;
    show(ui.report, live && n >= REPORT_AT);
    text(ui.reportText, n + ' songs marked wrong');
  }
  // the issue: plain words for Matt, the details for the fix
  function reportText(list) {
    var lines = ['soundLAB ' + (App.version || '') + ' · ' + list.length + ' songs marked wrong in Follow Spotify.', ''];
    list.forEach(function (r, i) {
      lines.push('### ' + (i + 1) + '. ' + r.title + ' - ' + r.artist);
      lines.push('- soundLAB showed: **' + r.shown + '**' + (r.spotify && r.spotify !== r.shown ? ' (Spotify / song database: ' + r.spotify + ')' : ''));
      if (r.right) lines.push('- Right key (' + (r.auto === 'hand' ? 'changed by hand while it played' : 'picked by hand') + '): **' + r.right + '**');
      if (r.auto) lines.push('- Marked wrong automatically (' + (r.auto === 'hand' ? 'key changed by hand' : 'another key picked') + ')');
      lines.push('- Confidence: ' + (r.confidence || '?') + (r.why ? ' - ' + r.why : ''));
      if (r.mode) lines.push('- Mode finder: ' + (r.mode.on ? 'used' : 'not used') + ', ' + r.mode.confidence + ', ' + r.mode.changes + ' chord changes in ' + r.mode.seconds + ' s; top: ' + r.mode.scores.join(', '));
      else lines.push('- Mode finder: no chords heard' + (r.chords ? '' : ' (chord listening off or not reached)'));
      lines.push('- Marked: ' + new Date(r.t).toISOString().slice(0, 16).replace('T', ' ') + ' UTC');
      lines.push('');
    });
    lines.push('_Sent from soundLAB with one tap. Nothing else was sent._');
    return lines.join('\n');
  }
  function sendReport() {
    var list = pending(); if (!list.length) return;
    var url = ISSUE_URL + '?labels=key-feedback&title=' + encodeURIComponent('Key feedback: ' + list.length + ' songs marked wrong') + '&body=' + encodeURIComponent(reportText(list));
    var w = null; try { w = window.open(url, '_blank', 'noopener'); } catch (e) { w = null; }
    var all = votes(), t = Date.now();
    list.forEach(function (r) { if (all[r.id]) all[r.id].sent = t; });
    store.set('np.votes', all);
    api.lastReport = url;
    if (App.toast) App.toast('GitHub opened in a new tab: press Submit new issue there.', 6000);
    paint();
  }

  // "Could also be": the next most likely keys, one tap each (remembered for the song)
  function paintAlts(s, d, k) {
    var again = !!k && handChanged() && d.confidence !== 'none';
    var list = k && !(s.loading && d.confidence === 'none') ? d.alternatives.slice(0, 3) : [];
    var spot = modeOn() ? s.mode.base : null;     // the mode is shown: Spotify's own key is one tap away
    if (spot) list = [spot].concat(list.filter(function (a) { return !SK.sameKey(a, spot) && !SK.sameKey(a, k); })).slice(0, 3);
    var auto = d.confidence === 'you' && d.auto ? d.auto : null;
    var sig = JSON.stringify([list.map(SK.keyId), auto && SK.keyId(auto), d.confidence === 'you', again, k && SK.keyId(k), spot && SK.keyId(spot)]);
    if (sig === ui.altSig) return;
    ui.altSig = sig; ui.alts.innerHTML = '';
    show(ui.alts, !!(list.length || again || d.confidence === 'you'));
    if (again) {
      var g = el('button', 'chip np-again'); g.type = 'button'; g.setAttribute('data-npagain', '');
      g.textContent = 'Follow the song again (' + SK.keyName(k) + ')';
      ui.alts.appendChild(g);
    }
    if (list.length) ui.alts.appendChild(el('span', 'np-altlabel', 'Could also be'));
    list.forEach(function (a) {
      var isAuto = auto && SK.sameKey(a, auto);
      var c = el('button', 'chip np-alt'); c.type = 'button';
      if (isAuto) c.setAttribute('data-npauto', ''); else c.setAttribute('data-npkey', SK.keyId(a));
      c.appendChild(document.createTextNode(SK.keyName(a)));
      if (isAuto) c.appendChild(el('small', '', 'automatic')); else if (spot && SK.sameKey(a, spot)) c.appendChild(el('small', '', 'Spotify says')); else if (SK.sameNotes(a, k)) c.appendChild(el('small', '', 'same notes'));
      c.title = isAuto ? 'Back to the key soundLAB found' : 'Use ' + SK.keyName(a) + ' for this song. soundLAB remembers it.';
      ui.alts.appendChild(c);
    });
    if (d.confidence === 'you' && !(auto && list.some(function (a) { return SK.sameKey(a, auto); }))) {
      var back = el('button', 'chip np-auto', 'Back to automatic'); back.type = 'button'; back.setAttribute('data-npauto', '');
      ui.alts.appendChild(back);
    }
  }

  // ---------------------------------------------------------------- wiring
  function wire() {
    build();
    // the key changed elsewhere (by hand, a lesson): repaint the live mark and the Follow-again chip
    // (a key change held for a lesson lands on the next look, see onNow)
    App.on('fb:set', function (d) {
      if (!d || d.source === 'spotify') return;
      // a second window of soundLAB follows Spotify too; its key arrives as
      // 'other-app' (one storage event per field). It is never a hand
      // change here: the window where the hand change happened judges it itself.
      if (d.source === 'other-app') { paint(); return; }
      if (st.lesson) { if (d.source !== 'kl') st.lesson.follow = false; paint(); return; }   // during a lesson only a hand change counts
      if (FW && st.song && handChanged()) FW.hold(true);     // changed by hand: stop listening for this song
      if (st.on && st.song && st.song.pushed && handChanged() && d.source !== 'kl') {   // a key changed by hand = the shown key was wrong
        var a = appNow(), p = st.song.pushed, sc = Theory.SCALES[a.scale];
        // (only a new home note, or another 7-note mode: a pentatonic / blues of the same key is practice, not a fix)
        if (a.root !== p.root || (sc && sc.steps.length === 7 && a.scale !== p.scale)) autoDown(Theory.keyShort(a.root, a.scale), 'hand');
      }
      paint();
    });
    App.on('kl:run', function (d) { lessonRun(!!(d && d.on)); });
    App.on('np:state', function () { announce(); });
    App.on('fb:scale', function () { paint(); });
    window.addEventListener('pagehide', function () { if (CF) CF.stop(); if (st.on && st.link === 'up') bye(true); });
    if (st.on) start();
    paint();
  }
  var api = {
    get on() { return st.on; },
    setOn: setOn,
    setTempo: setTempo,
    setKeys: setKeys,
    setChords: setChords,
    setModes: setModes,
    vote: vote,
    sendReport: sendReport,
    pending: function () { return pending(); },
    reportText: function () { return reportText(pending()); },
    chooseKey: chooseKey,
    clearPick: clearPick,
    control: control,
    tick: tick,
    supported: supported,
    client: CLIENT,
    // the song's key (the part playing now when key changes are on), for other modules; null = none.
    // part (2.6.3): {t, why} when that key is a later part of the song (a key change inside it), else null
    songKey: function () {
      var s = st.song, k = st.on && s ? realKey() : null, b = st.on && s ? songKey() : null, lv = s && s.live;
      return k ? { pc: k.pc, mode: k.mode, name: SK.keyName(k), song: s.id, title: s.np.title, artist: s.np.artist,
        spotify: b && !SK.sameKey(b, k) ? { pc: b.pc, mode: b.mode, name: SK.keyName(b) } : null,
        part: st.keys && lv && lv.t > 0 && lv.why !== 'forgot' ? { t: lv.t, why: lv.why } : null } : null;
    },
    // the song's key parts for the Voice page's key-change countdown (2.6.3): the start key and
    // every remembered change after it (np.changes), each as the app key it sets (the app's scale
    // family), and where the song is now. null unless following a song with Key changes too on.
    // {song, pos (s | null), playing, parts: [{t, key {pc, mode}, name, root, scale}]}
    keyParts: function () {
      var s = st.song; if (!st.on || !st.keys || !s || !FW || !window.KLKeyTrack || !window.KLKeyFollow) return null;
      var f = FW.state(); if (f.song !== s.id || !f.start || f.held || handChanged() || st.lesson) return null;
      var fam = appNow().scale, k = f.start, parts = [];
      var add = function (t, key) { var a = SK.appScale(key, fam); parts.push({ t: t, key: { pc: key.pc, mode: key.mode }, name: SK.keyName(key), root: a.root, scale: a.scale }); };
      add(0, k);
      (f.changes || []).forEach(function (c) { k = window.KLKeyTrack.follow(k, c.shift); add(c.t, k); });
      return { song: s.id, pos: window.KLKeyFollow.positionAt(st.now, Date.now()), playing: !!(st.now && st.now.status === 'Playing'), parts: parts };
    },
    // the song's chord changes (heard now + remembered) for the song tutorial (js/songtutor.js):
    // {id, title, artist, end (s), list [[t10, 'root:q']], pos, playing, bpm (0 = not known)} or null when no song
    chordList: function () {
      var s = st.song; if (!st.on || !s) return null;
      var l = CF && CF.state().song === s.id ? CF.list() : ((chordMap()[s.id] || {}).l || []);
      var KF = window.KLKeyFollow, n = st.now, pos = null;
      if (KF && KF.positionAt && n && n.ok && n.title === s.np.title) pos = KF.positionAt(n, Date.now());
      return { id: s.id, title: s.np.title, artist: s.np.artist, end: s.np.duration || 0, list: Array.isArray(l) ? l.slice() : [],
        pos: pos, playing: !!(n && n.ok && n.status === 'Playing'), bpm: songBpm(s) };
    },
    // the app key is the one Follow Spotify set for the song (not changed by hand, no lesson holding it)
    following: function () { var s = st.song; return !!(st.on && s && s.pushed && realKey() && !st.lesson && !handChanged()); },
    state: function () {
      var s = st.song;
      return {
        on: st.on, tempo: st.tempo, link: st.link, fails: st.fails, advert: st.advert, held: st.held, lesson: st.lesson ? { follow: st.lesson.follow, scale: st.lesson.scale } : null,
        song: s ? { id: s.id, title: s.np.title, artist: s.np.artist, status: s.status, loading: s.loading, fromCache: s.fromCache, netError: s.netError,
          key: realKey() ? SK.keyName(realKey()) : '', spotifyKey: songKey() ? SK.keyName(songKey()) : '',
          mode: s.mode ? { key: s.mode.key ? SK.keyName(s.mode.key) : '', changed: s.mode.changed, on: modeOn(), confidence: s.mode.confidence, why: s.mode.why, scores: s.mode.scores.slice(0, 3), seconds: s.mode.seconds, changes: s.mode.changes } : null,
          confidence: s.decision ? s.decision.confidence : '', bpm: songBpm(s),
          alts: s.decision ? s.decision.alternatives.slice(0, 3).map(SK.keyName) : [], pushed: s.pushed } : null,
        handChanged: handChanged(),
        keys: st.keys, listen: st.listen, chords: st.chords, modes: st.modes, chordFollow: CF ? CF.state() : null,
        changes: FW ? (function (f) { return { song: f.song, held: f.held, listening: f.listening, hearing: f.hearing, error: f.error, list: f.changes, live: s && s.live ? { key: SK.keyName(s.live.key), why: s.live.why, t: s.live.t } : null }; })(FW.state()) : null
      };
    }
  };
  App.nowPlaying = api;
  window.SLNowPlaying = api;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
})();
