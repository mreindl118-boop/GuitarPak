/* soundLAB - the key of a song, from its name (Follow Spotify, js/nowplaying.js).
 *
 * Ported from Key Lights (Music-Studio/Key-Lights/app/js/songs.js): find the song
 * in free public catalogs and decide its key. No second theory engine: a song key
 * is a tiny { pc: 0..11, mode } record with only the few helpers the decision
 * needs; names come from soundLAB's Theory, and appScale() turns a song key into
 * the soundLAB scale the app should use.
 *
 * mode: 'major' | 'minor' | 'mixolydian' | 'dorian'
 *
 * Services used, none needs an account or a key (all reached through the PC's
 * Spotify Link helper, which fetches only these hosts for the page):
 *   Deezer public API    song match, album facts, cover, 30 second MP3 clip
 *   iTunes Search API    the same, as a fallback
 *   ReccoBeats           key / mode / tempo (the "song database", a second opinion)
 *
 * Measured in Key Lights on 340 well-known songs (2026-12-10): the right seven
 * notes for 84 % of songs; for 95 % the right notes are the pick or one of the
 * first two "could also be" keys.
 *
 * Browser: window.SLSongKey.  Node: module.exports (needs keyfinder.js).
 */
(function () {
  'use strict';
  var root = typeof window !== 'undefined' ? window : {};
  var KF = root.KLKeyFinder;
  if (!KF && typeof require === 'function') { try { KF = require('./keyfinder.js'); } catch (e) { KF = null; } }
  function theory() { return root.Theory || (typeof global !== 'undefined' && global.Theory) || null; }

  // ---------------------------------------------------------------- song keys
  // (2.4.4: Lydian + Phrygian too, so the mode finder (modefinder.js) can name any home note)
  var MODES = ['major', 'minor', 'mixolydian', 'dorian', 'lydian', 'phrygian'];
  var MODE_ID = { major: 'M', minor: 'm', mixolydian: 'x', dorian: 'd', lydian: 'l', phrygian: 'p' };
  var ID_MODE = { M: 'major', m: 'minor', x: 'mixolydian', d: 'dorian', l: 'lydian', p: 'phrygian' };
  var MODE_WORD = { major: 'major', minor: 'minor', mixolydian: 'Mixolydian', dorian: 'Dorian', lydian: 'Lydian', phrygian: 'Phrygian' };
  var PARENT = { major: 0, minor: 3, mixolydian: 5, dorian: 10, lydian: 7, phrygian: 8 };   // the major key with the same seven notes sits this far up
  var MINORISH = { minor: true, dorian: true, phrygian: true };
  var SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'], FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

  function mod12(n) { return ((Math.round(n) % 12) + 12) % 12; }
  function isKey(k) { return !!k && typeof k.pc === 'number' && k.pc >= 0 && k.pc < 12 && k.pc === Math.floor(k.pc) && MODES.indexOf(k.mode) >= 0; }
  function key(pc, mode) { return { pc: mod12(pc), mode: MODES.indexOf(mode) >= 0 ? mode : 'major' }; }
  function keyId(k) { return k.pc + MODE_ID[k.mode]; }
  function fromId(id) {
    var m = /^(\d{1,2})([mMxdlp])$/.exec(String(id || ''));
    if (!m || Number(m[1]) > 11) return null;
    return key(Number(m[1]), ID_MODE[m[2]]);
  }
  function sameKey(a, b) { return isKey(a) && isKey(b) && a.pc === b.pc && a.mode === b.mode; }
  function isMinorish(k) { return !!MINORISH[k.mode]; }
  function parentMajor(k) { return key(k.pc + PARENT[k.mode], 'major'); }
  function relative(k) { return k.mode === 'major' ? key(k.pc + 9, 'minor') : parentMajor(k); }
  function sameNotes(a, b) { return isKey(a) && isKey(b) && parentMajor(a).pc === parentMajor(b).pc; }
  // The home note spelled the way the key's own signature spells it: flat when the
  // major key with the same notes is a flat key (Db, Eb, F, Gb, Ab, Bb), so it is
  // C# minor but Bb minor, D Mixolydian but Eb Dorian.
  function tonicName(k) {
    var T = theory(), flat = T && T.FLAT_KEYS ? T.FLAT_KEYS.has(parentMajor(k).pc) : [1, 3, 5, 6, 8, 10].indexOf(parentMajor(k).pc) >= 0;
    if (k.mode === 'major' && T && T.pcName) return T.pcName(k.pc, T.FLAT_KEYS.has(k.pc));
    if (T && T.pcName) return T.pcName(k.pc, flat);
    return (flat ? FLAT : SHARP)[k.pc];
  }
  function keyName(k) { return isKey(k) ? tonicName(k) + ' ' + MODE_WORD[k.mode] : ''; }

  // The soundLAB scale for a song key, keeping the scale FAMILY the app is on:
  // pentatonic stays pentatonic, blues stays blues, the minor family stays minor;
  // plain seven-note scales take the song's own mode (Mixolydian and Dorian too).
  // -> { root: 0..11, scale: Theory scale id }
  function appScale(k, currentScaleId) {
    var minor = isMinorish(k), cur = String(currentScaleId || ''), out;
    if (cur === 'majorPent' || cur === 'minorPent') out = minor ? 'minorPent' : 'majorPent';
    else if (cur === 'blues') out = 'blues';
    else if (cur === 'harmonicMinor' || cur === 'melodicMinor') out = minor ? cur : 'major';
    else out = { major: 'major', minor: 'aeolian', mixolydian: 'mixolydian', dorian: 'dorian', lydian: 'lydian', phrygian: 'phrygian' }[k.mode];
    var T = theory();
    if (T && T.SCALES && !T.SCALES[out]) out = minor ? 'aeolian' : 'major';
    return { root: k.pc, scale: out };
  }

  // ---------------------------------------------------------------- names and matching
  var VERSION_WORDS = '(?:remaster(?:ed)?|re-?recorded|version|edit|mix|remix|live|mono|stereo|deluxe|bonus|session|demo|acoustic|unplugged|single|anniversary|expanded|edition|explicit|clean|original|soundtrack|from|feat\\.?|ft\\.?|featuring|with|taylor\'s version|\\d{4})';
  var VERSION_RE = new RegExp('\\b' + VERSION_WORDS + '\\b', 'i');
  var OTHER_TAKE_RE = /\b(live|karaoke|instrumental|tribute|cover|remix|re-?recorded|acoustic|demo|8-?bit|lullaby|made famous|in the style of|originally performed)\b/i;

  // lower case, no accents, no punctuation, single spaces
  function strip(s) {
    s = String(s == null ? '' : s).toLowerCase();
    if (s.normalize) s = s.normalize('NFKD').replace(/[̀-ͯ]/g, '');
    return s.replace(/&/g, ' and ').replace(/['’`]/g, '').replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  // "Song - Remastered 2011" / "Song (feat. X)" / "Song [Live]" -> "Song"
  function cleanTitle(title) {
    var t = String(title == null ? '' : title);
    t = t.replace(/\s*[\(\[]([^\)\]]*)[\)\]]/g, function (all, inner) { return VERSION_RE.test(inner) ? '' : all; });
    var cut = t.split(/\s+[-–—]\s+/);
    while (cut.length > 1 && VERSION_RE.test(cut[cut.length - 1])) cut.pop();
    t = cut.join(' - ').trim();
    return t || String(title || '').trim();
  }
  function songId(artist, title) { return strip(artist) + '|' + strip(cleanTitle(title)); }

  function tokens(s) { return s ? s.split(' ').filter(function (w) { return w && w !== 'the' && w !== 'a'; }) : []; }
  // 0..1: how alike two cleaned-up names are (word overlap; one name inside the other counts high)
  function similarity(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;
    var ta = tokens(a), tb = tokens(b);
    if (!ta.length || !tb.length) return 0;
    var shared = ta.filter(function (w) { return tb.indexOf(w) >= 0; }).length;
    var dice = 2 * shared / (ta.length + tb.length);
    var inside = shared === Math.min(ta.length, tb.length) ? 0.85 : 0;
    return Math.max(dice, inside);
  }
  // q: { title, artist, duration? }  c: { title, artist, duration? }  ->  0..1.1
  function scoreCandidate(q, c) {
    var titleSim = similarity(strip(cleanTitle(q.title)), strip(cleanTitle(c.title)));
    var artistSim = similarity(strip(q.artist), strip(c.artist));
    var score = 0.6 * titleSim + 0.4 * artistSim;
    if (q.duration > 0 && c.duration > 0) {
      var d = Math.abs(q.duration - c.duration);
      if (d <= 3) score += 0.08; else if (d > 25) score -= 0.08;
    }
    if (OTHER_TAKE_RE.test(c.title || '') && !OTHER_TAKE_RE.test(q.title || '')) score -= 0.2;
    if (OTHER_TAKE_RE.test(c.album || '') && !OTHER_TAKE_RE.test(q.title || '')) score -= 0.05;
    return { score: score, titleSim: titleSim, artistSim: artistSim };
  }
  function pickBest(q, list) {
    var best = null;
    (list || []).forEach(function (c) {
      var s = scoreCandidate(q, c);
      if (s.titleSim < 0.6 || s.artistSim < 0.5) return;
      if (!best || s.score > best.score) best = { item: c, score: s.score };
    });
    return best && best.score >= 0.62 ? best.item : null;
  }
  // things that are not songs (Spotify adverts and the like)
  function isNotASong(np) {
    var t = strip(np && np.title), a = strip(np && np.artist);
    if (!t) return true;
    if (/^(advertisement|ad|spotify|sponsored)$/.test(t)) return true;
    if (!a && /spotify/.test(t)) return true;
    return false;
  }

  // ---------------------------------------------------------------- the key decision
  // Two opinions on every song: db = the song database (ReccoBeats, an analysis of the
  // whole track), audio = our own listening check on a 30 second clip. Agreement = Sure.
  // When they really disagree the listening check is right about 3 times in 4, except
  // for neighbour keys (one note apart) scored almost alike: then the database wins.
  var NEAR_GAP = 0.05;              // how close (in score) the database's key must be to win a neighbour call
  var CLEAR = 0.10, SHAKY = 0.05;   // the listening check's lead over the best key that is not a close relative
  var TUNE_BETWEEN = 35;            // cents off normal pitch from which a recording sits "between two keys"

  // How key b looks from key a: 'same' | 'notes' (the same seven notes) | 'near' (one note different) | 'far'
  function relation(a, b) {
    if (sameKey(a, b)) return 'same';
    var d = ((parentMajor(b).pc - parentMajor(a).pc) % 12 + 12) % 12;
    return d === 0 ? 'notes' : (d === 5 || d === 7) ? 'near' : 'far';
  }
  function ranking(audio) {
    if (!audio || !audio.ok) return [];
    if (audio.chroma && audio.chroma.length === 12 && KF) return KF.rankKeys(audio.chroma);
    if (audio.ranked && audio.ranked.length) return audio.ranked;
    return audio.best ? [audio.best] : [];
  }
  function leadOf(list) {
    for (var i = 1; i < list.length; i++) if (!KF.related(list[0], list[i])) return list[0].score - list[i].score;
    return 1;
  }

  // db:    { ok, key: {pc, mode}, bpm }                                from the song database
  // audio: { ok, best, ranked, chroma: [12], clearMargin, tuningCents } from listening to the clip
  // -> { key | null, confidence: 'sure'|'likely'|'guess'|'unsure'|'none', why, alternatives: [key...], between: key | null }
  function decideAuto(db, audio) {
    var dbKey = db && db.ok && isKey(db.key) ? key(db.key.pc, db.key.mode) : null;
    var list = ranking(audio), top = list[0] || null;
    var auKey = top ? key(top.pc, top.mode) : null;
    var lead = !top ? 0 : (audio.chroma || typeof audio.clearMargin !== 'number') ? leadOf(list) : audio.clearMargin;
    var tune = top && typeof audio.tuningCents === 'number' ? audio.tuningCents : 0;
    var between = auKey && Math.abs(tune) >= TUNE_BETWEEN ? key(auKey.pc + (tune > 0 ? 1 : -1), auKey.mode) : null;
    var out = { key: null, confidence: 'none', why: 'No key found for this song. Pick it with Key above.', alternatives: [], between: between };
    var other = null;
    function scoreOf(k) { for (var i = 0; i < list.length; i++) if (list[i].pc === k.pc && list[i].mode === k.mode) return list[i].score; return null; }
    function set(k, confidence, why, loser) { out.key = k; out.confidence = confidence; out.why = why; other = loser || null; }

    if (dbKey && auKey) {
      var rel = relation(auKey, dbKey), relB = between ? relation(between, dbKey) : '';
      if (rel === 'same') {
        if (lead >= SHAKY) set(auKey, 'sure', 'The song database and the listening check agree.');
        else set(auKey, 'likely', 'The song database and the listening check agree. The clip was a hard one to read.');
      } else if (rel === 'notes') {
        set(dbKey, lead >= CLEAR ? 'likely' : 'guess', 'Both checks found the same seven notes. The home note is the song database\'s pick.', auKey);
      } else if (relB === 'same' || relB === 'notes') {
        set(dbKey, 'likely', 'This recording is tuned between two keys. The song database settles it.', auKey);
      } else {
        var sd = scoreOf(dbKey), gap = sd == null ? 1 : top.score - sd;
        if (rel === 'near' && gap < NEAR_GAP) set(dbKey, 'guess', 'The two checks are one note apart and it is a close call. This is the song database\'s pick.', auKey);
        else if (lead >= CLEAR) set(auKey, 'likely', 'The listening check is clear on this one. The song database says ' + keyName(dbKey) + '.', dbKey);
        else set(auKey, 'unsure', 'The two checks disagree (the song database says ' + keyName(dbKey) + '). Check it by ear.', dbKey);
      }
    } else if (auKey) {
      if (top.score < 0.5 || lead < SHAKY) set(auKey, 'unsure', 'A weak guess from a 30 second clip. Check it by ear.');
      else if (lead < CLEAR) set(auKey, 'guess', 'Worked out by listening to a 30 second clip.');
      else set(auKey, 'likely', 'Worked out by listening to a 30 second clip. It was a clear one.');
    } else if (dbKey) {
      set(dbKey, 'guess', 'From the song database. There was no clip to listen to.');
    }

    var seen = {}, alts = [];
    function add(k) {
      if (!k || !isKey(k) || alts.length >= 8) return;
      var id = keyId(k);
      if (seen[id] || sameKey(k, out.key)) return;
      seen[id] = 1; alts.push(k);
    }
    if (out.key) {
      if (other && !sameNotes(other, out.key)) add(other);   // the other check's answer
      add(between);                                          // the other reading of an in-between recording
      add(relative(out.key));                                // same notes, other home note
      add(other);
      var extra = 0;
      list.forEach(function (k) {                            // the listening check's next ideas (other notes)
        var c = key(k.pc, k.mode);
        if (extra >= 2 || sameNotes(c, out.key) || seen[keyId(c)]) return;
        add(c); extra++;
      });
      add(key(out.key.pc, isMinorish(out.key) ? 'dorian' : 'mixolydian'));   // same home, one note changed
    }
    out.alternatives = alts;
    return out;
  }
  // The same, with the user's own pick on top: { key, confidence: 'you', ..., auto: the automatic key | null }
  function decide(db, audio, override) {
    var auto = decideAuto(db, audio);
    if (!override || !isKey(override)) return auto;
    var k = key(override.pc, override.mode), alts = [];
    (auto.key ? [auto.key] : []).concat(auto.alternatives).forEach(function (a) { if (!sameKey(a, k) && alts.length < 8) alts.push(a); });
    return { key: k, confidence: 'you', why: 'Set by you. Saved for this song.', alternatives: alts, between: auto.between, auto: auto.key };
  }

  // ---------------------------------------------------------------- catalog lookups (all through io)
  function q(s) { return String(s || '').replace(/["“”]/g, ' ').trim(); }
  function year(d) { var m = /^(\d{4})/.exec(String(d || '')); return m ? m[1] : ''; }

  function deezerList(json) {
    if (!json || json.error || !json.data) return [];
    return json.data.filter(function (t) { return t && t.type === 'track'; }).map(function (t) {
      return {
        service: 'deezer', id: t.id, title: t.title || '', artist: (t.artist && t.artist.name) || '', duration: t.duration || 0,
        album: (t.album && t.album.title) || '', albumId: t.album && t.album.id,
        cover: (t.album && (t.album.cover_big || t.album.cover_medium || t.album.cover)) || '',
        preview: t.preview || '', link: t.link || ('https://www.deezer.com/track/' + t.id)
      };
    });
  }
  function itunesList(json) {
    if (!json || !json.results) return [];
    return json.results.filter(function (t) { return t && t.kind === 'song'; }).map(function (t) {
      return {
        service: 'itunes', id: t.trackId, title: t.trackName || '', artist: t.artistName || '', duration: Math.round((t.trackTimeMillis || 0) / 1000),
        album: t.collectionName || '', albumId: t.collectionId,
        cover: String(t.artworkUrl100 || '').replace('100x100bb', '600x600bb'), preview: t.previewUrl || '', link: t.trackViewUrl || '',
        year: year(t.releaseDate), genre: t.primaryGenreName || '', trackNo: t.trackNumber || 0, tracks: t.trackCount || 0
      };
    });
  }
  function findSong(np, io) {
    var title = cleanTitle(np.title), query = { title: np.title, artist: np.artist, duration: np.duration || 0 };
    var d1 = 'https://api.deezer.com/search?q=' + encodeURIComponent('artist:"' + q(np.artist) + '" track:"' + q(title) + '"') + '&limit=10';
    var d2 = 'https://api.deezer.com/search?q=' + encodeURIComponent(q(np.artist) + ' ' + q(title)) + '&limit=10';
    var it = 'https://itunes.apple.com/search?term=' + encodeURIComponent(q(np.artist) + ' ' + q(title)) + '&media=music&entity=song&limit=10';
    function tryUrl(url, parse) { return io.json(url).then(function (j) { return pickBest(query, parse(j)); }, function () { return null; }); }
    return tryUrl(d1, deezerList).then(function (m) { return m || tryUrl(d2, deezerList); }).then(function (m) { return m || tryUrl(it, itunesList); });
  }
  // album facts (Deezer only; iTunes already carries them)
  function details(match, io) {
    if (!match || match.service !== 'deezer') return Promise.resolve(match);
    var out = Object.assign({}, match);
    var a = io.json('https://api.deezer.com/track/' + match.id).then(function (t) {
      if (!t || t.error) return;
      out.isrc = t.isrc || ''; out.trackNo = t.track_position || 0; out.year = year(t.release_date) || out.year || '';
      if (t.bpm > 0) out.bpm = t.bpm;
    }, function () { /* optional */ });
    var b = match.albumId ? io.json('https://api.deezer.com/album/' + match.albumId).then(function (al) {
      if (!al || al.error) return;
      out.label = al.label || ''; out.tracks = al.nb_tracks || 0; out.albumYear = year(al.release_date);
      var g = al.genres && al.genres.data && al.genres.data[0];
      out.genre = (g && g.name) || '';
    }, function () { /* optional */ }) : Promise.resolve();
    return Promise.all([a, b]).then(function () { if (out.albumYear && !out.year) out.year = out.albumYear; return out; });
  }

  // A failed call worth trying again later (no internet, "slow down", server trouble).
  // A plain "no" (HTTP 400, 401, 403, 404, 410) is a real answer and is kept.
  function isTemp(e) { return !/HTTP (400|401|403|404|410)\b/.test(String(e && e.message || e)); }
  function tempFail(e) { return { ok: false, why: String(e && e.message || e), temp: isTemp(e) }; }

  // ---- the song database: ReccoBeats (free, no key). It answers "slow down" (HTTP 429) from
  // about three calls a second, so calls go out one at a time with a gap; a "slow down" is tried once more.
  var RB = 'https://api.reccobeats.com/v1';
  var RB_ALBUMS = 2, RB_PAGES = 5, RB_SURE = 0.95, RB_BUSY_RE = /HTTP (429|502|503|504)\b/;
  var rbArtists = {}, rbLine = Promise.resolve(), rbLast = 0;
  function wait(ms) { return new Promise(function (done) { setTimeout(done, ms > 0 ? ms : 0); }); }
  function rbJson(io, url) {
    function once() { rbLast = Date.now(); return io.json(url); }
    function run() {
      return wait(api.rbSpacingMs - (Date.now() - rbLast)).then(once).then(null, function (e) {
        if (!RB_BUSY_RE.test(String(e && e.message || e))) throw e;
        return wait(api.rbRetryMs).then(once);
      });
    }
    var p = rbLine.then(run, run);
    rbLine = p.then(function () { /* next in line */ }, function () { /* next in line */ });
    return p;
  }
  function rbContent(j) { return (j && j.content) || []; }
  function rbArtistOk(artists, artist) {
    var want = strip(artist);
    if (!want) return true;
    return (artists || []).some(function (a) { return a && similarity(strip(a.name), want) >= 0.5; });
  }
  // the best track in a list for this song -> { track, score } or null
  function rbPickTrack(tracks, np) {
    var want = strip(cleanTitle(np.title)), wantsOther = OTHER_TAKE_RE.test(np.title || ''), best = null, bestScore = -1;
    (tracks || []).forEach(function (t) {
      if (!t || !t.id) return;
      var sim = similarity(strip(cleanTitle(t.trackTitle)), want);
      if (sim < 0.8 || !rbArtistOk(t.artists, np.artist)) return;
      var score = sim, len = (t.durationMs || 0) / 1000;
      if (np.duration > 0 && len > 0) { var d = Math.abs(len - np.duration); score += d <= 3 ? 0.3 : d <= 12 ? 0.05 : -0.25; }
      if (OTHER_TAKE_RE.test(t.trackTitle || '') !== wantsOther) score -= 0.3;
      score += Math.min(100, t.popularity || 0) / 2000;
      if (score > bestScore) { best = t; bestScore = score; }
    });
    return best && bestScore >= 0.75 ? { track: best, score: bestScore } : null;
  }
  function rbTrackRoute(np, title, io) {
    var name = String(title || '').trim();
    if (strip(name).length < 3) return Promise.resolve(null);
    return rbJson(io, RB + '/track/search?searchText=' + encodeURIComponent(name) + '&size=50').then(function (j) { return rbPickTrack(rbContent(j), np); });
  }
  function rbAlbumSearch(np, name, io) {
    var want = strip(cleanTitle(name));
    return rbJson(io, RB + '/album/search?searchText=' + encodeURIComponent(name) + '&size=20').then(function (j) {
      var title = function (a) { return strip(cleanTitle(a.name || a.albumTitle || '')); };
      var albums = rbContent(j).filter(function (a) {
        return a && a.id && similarity(title(a), want) >= 0.8 && (!(a.artists && a.artists.length) || rbArtistOk(a.artists, np.artist));
      });
      albums = albums.filter(function (a) { return title(a) === want; }).concat(albums.filter(function (a) { return title(a) !== want; })).slice(0, RB_ALBUMS);
      var i = 0, best = null;
      function next() {
        if (i >= albums.length) return best;
        return rbJson(io, RB + '/album/' + albums[i++].id + '/track?size=50').then(function (tj) {
          var hit = rbPickTrack(rbContent(tj), np);
          if (hit && (!best || hit.score > best.score)) best = hit;
          return best && best.score >= 1.2 ? best : next();
        }, function (e) { if (isTemp(e)) throw e; return next(); });
      }
      return next();
    });
  }
  function rbAlbumRoute(np, album, io) {
    var name = String(album || '').trim(), short = cleanTitle(name);
    if (strip(name).length < 3) return Promise.resolve(null);
    return rbAlbumSearch(np, name, io).then(null, function (e) { if (isTemp(e)) throw e; return null; }).then(function (hit) {
      if ((hit && hit.score >= RB_SURE) || short === name || strip(short).length < 3) return hit;
      return rbAlbumSearch(np, short, io).then(function (other) { return other && (!hit || other.score > hit.score) ? other : hit; }, function (e) { if (hit) return hit; throw e; });
    });
  }
  function rbFindArtist(name, io) {
    var k = strip(name);
    if (!k) return Promise.resolve(null);
    if (Object.prototype.hasOwnProperty.call(rbArtists, k)) return Promise.resolve(rbArtists[k]);
    return rbJson(io, RB + '/artist/search?searchText=' + encodeURIComponent(String(name).trim()) + '&size=10').then(function (j) {
      var hit = null;
      rbContent(j).forEach(function (a) { if (!hit && a && a.id && strip(a.name) === k) hit = a; });
      rbArtists[k] = hit ? hit.id : null;
      return rbArtists[k];
    }, function (e) { if (isTemp(e)) throw e; return null; });
  }
  function rbArtistRoute(np, io) {
    var whole = String(np.artist || '').trim(), first = whole.split(/\s*,\s*/)[0];
    if (strip(whole).length < 3 && strip(first).length < 3) return Promise.resolve(null);
    return rbFindArtist(whole, io).then(function (id) { return id || (first && first !== whole ? rbFindArtist(first, io) : null); }).then(function (id) {
      if (!id) return null;
      var page = 0, best = null;
      function next() {
        if (page >= RB_PAGES) return best;
        return rbJson(io, RB + '/artist/' + id + '/track?size=50&page=' + page).then(function (j) {
          var hit = rbPickTrack(rbContent(j), np);
          if (hit && (!best || hit.score > best.score)) best = hit;
          page++;
          if (best && best.score >= 1.2) return best;
          if (!rbContent(j).length || (j && j.totalPages != null && page >= j.totalPages)) return best;
          return next();
        }, function (e) { if (isTemp(e) && !best) throw e; return best; });
      }
      return next();
    });
  }
  function rbFeatures(track, io) {
    return rbJson(io, RB + '/audio-features?ids=' + encodeURIComponent(track.id)).then(function (r) {
      var f = rbContent(r)[0];
      var base = { reccoId: track.id, title: track.trackTitle || '' };
      if (!f || typeof f.key !== 'number' || f.key < 0 || f.key > 11 || (f.mode !== 0 && f.mode !== 1)) return Object.assign({ ok: false, why: 'no key in the database' }, base);
      return Object.assign({ ok: true, key: key(f.key, f.mode === 1 ? 'major' : 'minor'), bpm: f.tempo > 0 ? f.tempo : 0, source: 'ReccoBeats' }, base);
    });
  }
  function databaseKey(np, match, io) {
    var qq = {
      title: (np && np.title) || (match && match.title) || '', artist: (np && np.artist) || (match && match.artist) || '',
      duration: (np && np.duration) || (match && match.duration) || 0
    };
    var album = (np && np.album) || (match && match.album) || '';
    if (!qq.title) return Promise.resolve({ ok: false, why: 'no song name' });
    var raw = String(qq.title).trim(), short = cleanTitle(raw), best = null, i = 0;
    var routes = [
      function () { return rbTrackRoute(qq, raw, io); },
      function () { return rbAlbumRoute(qq, album, io); },
      function () { return short !== raw ? rbTrackRoute(qq, short, io) : null; },
      function () { return rbArtistRoute(qq, io); }
    ];
    function next() {
      if (i >= routes.length) return best;
      return Promise.resolve(routes[i++]()).then(null, function (e) { if (isTemp(e)) throw e; return null; }).then(function (hit) {
        if (hit && (!best || hit.score > best.score)) best = hit;
        return best && best.score >= RB_SURE ? best : next();
      });
    }
    return next().then(null, function (e) { if (best) return best; throw e; }).then(function (hit) {
      if (!hit) return { ok: false, why: 'not in the key database' };
      return rbFeatures(hit.track, io);
    }).then(null, tempFail);
  }

  // the listening check on the 30 second clip
  function round3(v) { return Math.round(v * 1000) / 1000; }
  function audioKey(match, io) {
    if (!match || !match.preview) return Promise.resolve({ ok: false, why: 'no clip for this song' });
    if (!KF) return Promise.resolve({ ok: false, why: 'no key finder' });
    return io.bytes(match.preview).then(function (buf) {
      return KF.analyzeEncoded(buf).then(null, function (e) { return { ok: false, reason: 'the clip could not be read (' + String(e && e.message || e) + ')' }; });
    }, function (e) { return { ok: false, reason: String(e && e.message || e), temp: !/HTTP 404/.test(String(e && e.message || e)) }; }).then(function (r) {
      if (!r.ok && r.temp) return { ok: false, why: r.reason, temp: true };
      if (!r.ok) return { ok: false, why: r.reason || 'could not analyse' };
      // the twelve note buckets are kept (rounded) and ranked from those rounded numbers,
      // so what is saved for the song always gives the same answer again
      var chroma = r.chroma && r.chroma.length === 12 ? r.chroma.map(round3) : null;
      var list = chroma ? KF.rankKeys(chroma) : (r.ranked || [r.best]);
      var out = {
        ok: true, best: { pc: list[0].pc, mode: list[0].mode, score: round3(list[0].score) },
        ranked: list.slice(0, 8).map(function (k) { return { pc: k.pc, mode: k.mode, score: round3(k.score) }; }),
        clearMargin: round3(chroma || typeof r.clearMargin !== 'number' ? leadOf(list) : r.clearMargin), tuningCents: r.tuningCents || 0
      };
      if (chroma) out.chroma = chroma;
      return out;
    }).then(null, function (e) { return { ok: false, why: String(e && e.message || e) }; });
  }

  /* Everything for one song. np: { title, artist, album?, duration? }.
   * onPart(name, value) as each piece arrives: 'match', 'details', 'db', 'audio'.
   * Resolves { match, db, audio }. Never rejects. */
  function lookup(np, io, onPart) {
    var tell = function (k, v) { try { if (onPart) onPart(k, v); } catch (e) { /* listener error */ } };
    var out = { match: null, db: null, audio: null };
    var gotDb = function (r) { out.db = r; tell('db', r); };
    var early = np && np.album ? databaseKey(np, null, io).then(gotDb) : null;
    return findSong(np, io).then(null, function () { return null; }).then(function (match) {
      out.match = match; tell('match', match);
      var d = Promise.resolve(), a = Promise.resolve(), b = early;
      if (match) {
        d = details(match, io).then(function (m) { out.match = m; tell('details', m); }, function () { /* keep the basic match */ });
        a = audioKey(match, io).then(function (r) { out.audio = r; tell('audio', r); });
      } else out.audio = { ok: false, why: 'song not found' };
      if (!b) b = databaseKey(np, match, io).then(gotDb);
      return Promise.all([d, a, b]).then(function () { return out; });
    });
  }

  var api = {
    // song keys
    MODES: MODES, key: key, isKey: isKey, keyId: keyId, fromId: fromId, sameKey: sameKey, sameNotes: sameNotes, relative: relative,
    parentMajor: parentMajor, isMinorish: isMinorish, keyName: keyName, appScale: appScale,
    // names + matching
    strip: strip, cleanTitle: cleanTitle, songId: songId, similarity: similarity, scoreCandidate: scoreCandidate, pickBest: pickBest, isNotASong: isNotASong,
    // decision + lookups
    decide: decide, relation: relation, deezerList: deezerList, itunesList: itunesList, findSong: findSong, details: details,
    databaseKey: databaseKey, audioKey: audioKey, lookup: lookup, rbPickTrack: rbPickTrack, isTemp: isTemp,
    rbSpacingMs: 350,     // the gap kept between two calls to the song database
    rbRetryMs: 1500       // the wait before a "slow down" answer is tried once more
  };
  if (typeof window !== 'undefined') window.SLSongKey = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
