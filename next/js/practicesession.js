/* soundLAB PRACTICE SESSION (prefix ps-, store ps.*; docs/PRACTICE-SESSION.md).
 * The engine and the face of Practice > Today (page 'practiceplan'; js/practiceplan.js
 * builds the page and mounts this): ONE session with TWO LANES.
 *   TECHNIQUE = skills (fingers, scales, chords, theory), per picked instrument.
 *   SONGS     = the specifics: one picked song, practiced by a method
 *               (go slow, loop a small part, one hand then both).
 * 3.0 (the owner: "skills and specifics as separate things ... technique and song
 * are separate"). Pick the instruments, the minutes and What? (Technique | Songs |
 * Both); the minutes are shared between the lanes shown, then between the
 * instruments; every block opens the tool it needs, already set up. One list, one
 * clock: a countdown chip in the top bar (#ps-chip) while a block runs and one
 * check-in dialog (#ps-check). Voice is the only part that can ride on another
 * instrument ("sing while you play", a Songs part). The teacher's notes
 * (App.practicePlan.teacher(), pasted on the page, kept on this device) put a
 * line under the Keys block of their skill and name songs for the picker.
 * Nothing here sounds, prompts or switches pages until a block is started by a tap.
 * Other modules are optional and guarded: App.songList (js/songlist.js),
 * App.exercises (js/quiz.js), the Keys lesson 'five-r' (js/keylessons.js). */
(function () {
  'use strict';
  var ORDER = ['guitar', 'keys', 'bass', 'voice'];
  var NAME = { guitar: 'Guitar', keys: 'Keys', bass: 'Bass', voice: 'Voice' };
  var CAT = { guitar: 'guitar', keys: 'piano', bass: 'bass', voice: 'voice' }; // Learn category that gets the credit
  var LANES = ['tech', 'song'];
  var LANE = { tech: { name: 'Technique', sub: 'Skills: fingers, scales, chords, theory' }, song: { name: 'Songs', sub: 'The specifics: one song at a time' } };
  var KINDS = [['tech', 'Technique'], ['song', 'Songs'], ['both', 'Both']];
  var SHARE = { tech: 0.45, song: 0.55 }; // Both: a little more of the time goes to the songs
  var SUGGEST = [['keys'], ['guitar'], ['keys'], ['keys'], ['bass'], ['guitar'], ['guitar', 'voice']]; // Sun..Sat
  var FOCUS = [[3, 'Locked in'], [2, 'Drifted'], [1, 'Lost it']], FIT = [['easy', 'Too easy'], ['right', 'Just right'], ['hard', 'Too hard']];

  // block: id, title, min (its share), core (kept in short sessions), page,
  // area (what the row says), hint (one line: on the row and as a toast on launch),
  // and optional extras: root / scale / bpm pushed to the shared key + tempo first,
  // at = the part of the page the block is about (scrolled into view), skill = the
  // teacher's notes of that skill show under it (Keys only), lesson = a Keys scale
  // lesson to open, unit = [unit, mode] for App.exercises.open, song = it opens the
  // picked song.
  function B(id, title, min, core, page, area, hint, extra) { return Object.assign({ id: id, title: title, min: min, core: !!core, page: page, area: area, hint: hint }, extra || {}); }
  var LOOP = 'Loop the hardest 4 bars at 70% speed. 3 clean times, then speed up.';
  var WHOLE = 'Start to end. Do not stop for mistakes.';
  var TEMPLATES = {
    guitar: function (wd) {
      var song = { name: 'Guitar', blocks: [
        B('part', 'The part alone, slow', 5, 0, 'shed', 'Woodshed', 'Only your part, at half speed. No band yet.', { song: 1 }),
        B(wd === 5 ? 'riffB' : 'riffA', 'Loop the hard 4 bars', 7, 1, 'shed', 'Woodshed', LOOP, { song: 1 }),
        B('whole', 'Whole song', 5, 0, 'shed', 'Woodshed', WHOLE, { song: 1 })] };
      if (wd === 5) return { tech: { name: 'Guitar: chords + neck', blocks: [
        B('tune', 'Tune + warm up', 2, 1, 'tuner', 'Tuner', 'Tune all 6 strings. Then frets 1-2-3-4 on every string, slow and even.'),
        B('changes', 'One-minute changes', 7, 1, 'chords', 'Chords', 'Pick 2 chords from a band song. Press Start 60 s and count every switch.', { at: '#ch-cc-card' }),
        B('spots', 'Weak spots on the neck', 5, 0, 'quiz', 'Exercises', 'Open the Progress tab and tap your weakest spot on the neck map. Answer by playing.'),
        B('fun', 'Play for fun', 4, 0, 'jam', 'Jam', 'Play whatever you want. This is the reward.')] }, song: song };
      return { tech: { name: 'Guitar: scales + lead', blocks: [
        B('tune', 'Tune + warm up', 3, 1, 'tuner', 'Tuner', 'Tune all 6 strings. Then frets 1-2-3-4 on every string, slow and even.'),
        B('scale', 'Scale runner', 7, 1, 'fretboard', 'Neck', 'A minor pentatonic at 60. 3 clean runs in a row, then add 4 BPM.', { root: 9, scale: 'minorPent', bpm: 60 }),
        B('jam', 'Jam over it', 5, 0, 'jam', 'Jam', 'Same scale over the band. Leave space. Repeat a lick you like.', { root: 9, scale: 'minorPent' })] }, song: song };
    },
    keys: function () { return {
      tech: { name: 'Keys', blocks: [
        B('five', 'Five-finger exercise', 3, 1, 'piano', 'Piano · Scale lessons', 'Stay close to the keys, hand relaxed. Then move the hand up one step.', { skill: 'five', lesson: 'five-r' }),
        B('scale', 'Scale', 4, 1, 'piano', 'Piano · Scale lessons', 'Slowest speed. Right hand, left hand, then both.', { skill: 'scale' }),
        B('shapes', 'Chord shapes', 4, 0, 'quiz', 'Exercises', 'Root, first, second inversion. Then every white-key chord.', { skill: 'chords', unit: ['shapes', 'piano'] }),
        B('read', 'Theory', 3, 0, 'quiz', 'Exercises', 'One level. Look, name, tap.', { skill: 'theory' }),
        B('improv', 'Improvise', 4, 0, 'jam', 'Jam', 'Left hand holds the chords. Right hand plays notes that fit.', { skill: 'improv', root: 2, scale: 'aeolian' })] },
      song: { name: 'Keys', blocks: [
        B('hands', 'Slow, one hand at a time', 5, 0, 'chart', 'Charts', 'Right hand alone, then left hand alone. Half speed.', { song: 1 }),
        B('piece', 'Loop the hard 4 bars', 8, 1, 'chart', 'Charts', 'Left hand, right hand, then both. Clean 3 times, then the next 4 bars.', { song: 1 }),
        B('both', 'Hands together', 5, 0, 'chart', 'Charts', 'Both hands, still slow. Speed comes last.', { song: 1 })] } }; },
    bass: function () { return {
      tech: { name: 'Bass', blocks: [
        B('tune', 'Tune + intonation', 5, 1, 'tuner', 'Tuner', 'Tune up. Then frets 1 to 5 on each string: hold each note until the needle is centered.'),
        B('notes', 'Neck notes', 5, 1, 'quiz', 'Exercises', 'One Fretboard level. Say each note out loud as you play it.'),
        B('groove', 'Groove with the band', 8, 0, 'jam', 'Jam', 'Root on beat 1 with the kick drum. Add the fifth, then a walk-up.')] },
      song: { name: 'Bass', blocks: [
        B('part', 'The part alone, slow', 5, 0, 'shed', 'Woodshed', 'Only your line, at half speed. Lock every note to the click.', { song: 1 }),
        B('song', 'Loop the hard 4 bars', 7, 1, 'shed', 'Woodshed', LOOP, { song: 1 }),
        B('whole', 'Whole song', 5, 0, 'shed', 'Woodshed', WHOLE, { song: 1 })] } }; },
    voice: function () { return {
      tech: { name: 'Voice', blocks: [
        B('see', 'Sing and see', 8, 1, 'vocal', 'Voice', '5-note scale, then Hold one note until the line is flat and steady.'),
        B('ear', 'Ear training', 5, 1, 'quiz', 'Exercises', 'The next Ear level. Sing the answer before you tap it.')] },
      song: { name: 'Voice', blocks: [
        B('line', 'One line: sing, record, listen', 7, 1, 'vocal', 'Voice', 'Free mode. Sing one line, record, play it back, fix one thing.'),
        B('whole', 'Whole song', 5, 0, 'vocal', 'Voice', 'Sing it start to end. Breathe where the words let you.')] } }; },
    sing: function () { return { name: 'Sing + play', blocks: [
      B('warm', 'Voice warm-up', 4, 0, 'vocal', 'Voice', '5-note scale, then Hold on a comfy note. Easy before loud.'),
      B('part', 'Play the part alone', 6, 1, 'shed', 'Woodshed', 'One verse at 70% speed, until your hands run on autopilot.', { song: 1 }),
      B('both', 'Add the singing, slow', 8, 1, 'shed', 'Woodshed', 'Same speed. Hum the melody, then speak the words in rhythm, then sing.', { song: 1 }),
      B('full', 'Whole song, gig style', 5, 0, 'shed', 'Woodshed', 'Full speed, start to end. Do not stop for mistakes.', { song: 1 })] }; }
  };

  var ui = { card: null, lanes: null, count: null }, chip = null, dlg = null, ticker = null, alarm = null, alarmN = 0, wd0 = null;
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function now() { return Date.now(); }
  function day() { return App.practiceProgress ? App.practiceProgress.dayKey(now()) : new Date().toISOString().slice(0, 10); }
  function dayDate() { var p = day().split('-'); return new Date(+p[0], p[1] - 1, +p[2]); }
  function dayKeyOf(x) { return x.getFullYear() + '-' + ('0' + (x.getMonth() + 1)).slice(-2) + '-' + ('0' + x.getDate()).slice(-2); }
  function weekday() { return wd0 != null ? wd0 : dayDate().getDay(); }
  function logs() { var a = App.store.get('ps.log', {}); return a && typeof a === 'object' && !Array.isArray(a) ? a : {}; }
  function rec() { var L = logs()[day()]; return L && Array.isArray(L.picks) && L.blocks ? L : { picks: [], len: 0, sing: 'auto', blocks: {}, win: '' }; }
  function save(L) {
    var all = logs(), keys; all[day()] = L; keys = Object.keys(all).sort();
    while (keys.length > 90) delete all[keys.shift()]; // 90 days
    App.store.set('ps.log', all);
  }
  function picks(L) { var p = ORDER.filter(function (i) { return (L || rec()).picks.indexOf(i) >= 0; }); return p.length ? p : SUGGEST[weekday()].slice(); }
  // What? = which lanes show: 'tech' | 'song' | 'both' (ps.kind, one setting for every day)
  function kind() { var k = App.store.get('ps.kind', 'both'); return k === 'tech' || k === 'song' ? k : 'both'; }
  // the instrument Voice rides on, or '' (Voice on its own / no Voice). Singing while you
  // play is a Songs part: with only Technique shown, Voice practices on its own.
  function singWith(L) {
    L = L || rec(); var p = picks(L), o = p.filter(function (i) { return i !== 'voice'; });
    if (kind() === 'tech' || p.indexOf('voice') < 0 || !o.length || L.sing === '') return '';
    return o.indexOf(L.sing) >= 0 ? L.sing : o[0];
  }

  /* ---------- the teacher's notes and the songs (all optional) ---------- */
  var NO_NOTES = { technique: [], method: [], songs: [], rest: [] };
  function teacher() { try { var t = App.practicePlan && App.practicePlan.teacher && App.practicePlan.teacher(); return t || NO_NOTES; } catch (e) { return NO_NOTES; } }
  function norm(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ''); }
  function listMatch(name) { // the song list's own matcher: its id for a name, or null
    try { if (App.songList && App.songList.match) { var m = App.songList.match(name); if (m != null && m !== false) return String(typeof m === 'object' ? m.id : m); } } catch (e) { /* optional */ }
    return null;
  }
  // every song there is to pick: the app's song list, then songs only the notes name
  function songs() {
    var out = [], seen = {}, T = teacher();
    try {
      if (App.songList && App.songList.all) (App.songList.all() || []).forEach(function (s) {
        if (!s || s.id == null || !s.name || seen[s.id]) return;
        seen[s.id] = 1; out.push({ id: String(s.id), name: String(s.name), src: s.src || '', has: s.has || {}, red: !!s.red, now: !!s.now });
      });
    } catch (e) { /* optional */ }
    T.songs.forEach(function (t) {
      var id = listMatch(t.name), hit = out.filter(function (o) { return o.id === id || norm(o.name) === norm(t.name); })[0];
      if (hit) { hit.red = hit.red || t.red; hit.notes = t.notes; return; }
      out.push({ id: 'note:' + norm(t.name), name: t.name, src: 'notes', has: {}, red: t.red, notes: t.notes, local: true });
    });
    return out;
  }
  function song() {
    var id = App.store.get('ps.song', ''); if (!id) return null;
    var all = songs(), hit = all.filter(function (s) { return s.id === id; })[0];
    // picked while it was only a name in the notes: the same song under the song list's id
    if (!hit && id.indexOf('note:') === 0) hit = all.filter(function (s) { return 'note:' + norm(s.name) === id; })[0];
    return hit || null;
  }
  function songNotes(s) {
    if (!s) return [];
    var n = s.notes;
    if (!n) try { if (App.songList && App.songList.notesFor) n = App.songList.notesFor(s.id); } catch (e) { /* optional */ }
    return (Array.isArray(n) ? n : []).map(function (x) { return typeof x === 'string' ? { text: x, chords: null } : x; }).filter(function (x) { return x && x.text; });
  }
  function skillNotes(skill) { // this week's (red) notes first
    var t = teacher().technique.filter(function (x) { return x.skill === skill; });
    return t.filter(function (x) { return x.red; }).concat(t.filter(function (x) { return !x.red; }));
  }

  /* ---------- parts and blocks ---------- */
  // the parts in the order they are played: ONE instrument after the other, its
  // technique first, then its song work (a ridden Voice right after its instrument)
  function rawParts(L) {
    var out = [], sw = singWith(L), wd = weekday(), k = kind();
    picks(L).forEach(function (i) {
      if (i === 'voice' && sw) return;
      var t = TEMPLATES[i](wd);
      if (k !== 'song') out.push({ lane: 'tech', inst: i, name: t.tech.name, all: t.tech.blocks, pre: i + '.' });
      if (k !== 'tech') out.push({ lane: 'song', inst: i, name: t.song.name, all: t.song.blocks, pre: i + '.' });
      if (i === sw) out.push({ lane: 'song', inst: 'voice', ride: sw, name: 'Sing + play: ' + NAME[sw], all: TEMPLATES.sing().blocks, pre: 'sing.' });
    });
    return out;
  }
  // the length offered before one is chosen: 25 minutes for the first instrument,
  // 15 for each further one, never more than the blocks add up to
  function natural(L) {
    var ps = rawParts(L), sum = ps.reduce(function (a, x) { return a + x.all.reduce(function (c, b) { return c + b.min; }, 0); }, 0);
    return Math.max(5, Math.round(Math.min(sum, 25 + 15 * (who(ps) - 1)) / 5) * 5);
  }
  // how many instruments take a turn (a ridden Voice counts as one), and the shortest
  // session they can share: 5 minutes each
  function who(ps) { var w = {}; ps.forEach(function (x) { w[x.pre] = 1; }); return Object.keys(w).length; }
  function minLen(L) { return 5 * who(rawParts(L)); }
  function length(L) { L = L || rec(); return Math.max(minLen(L), L.len || App.store.get('ps.len', 0) || natural(L)); }
  // one part's blocks fitted to its minutes: under 12 only the core blocks;
  // every block keeps its share, 2 minutes at least
  function fit(all, T) {
    var bs = T < 12 ? all.filter(function (b) { return b.core; }) : all.slice();
    if (!bs.length) bs = all.slice(0, 1);
    while (bs.length > 1 && bs.length * 2 > T) bs.pop();
    var sum = bs.reduce(function (a, b) { return a + b.min; }, 0);
    var out = bs.map(function (b) { return Object.assign({}, b, { min: Math.max(2, Math.round(T * b.min / sum)) }); });
    var diff = T - out.reduce(function (a, b) { return a + b.min; }, 0), guard = 0;
    while (diff !== 0 && guard++ < 300) {
      var k = 0; out.forEach(function (b, n) { if (b.min > out[k].min) k = n; });
      if (diff < 0 && out[k].min <= 2) break;
      out[k].min += diff > 0 ? 1 : -1; diff += diff > 0 ? -1 : 1;
    }
    return out;
  }
  // the minutes: first between the lanes shown (by SHARE and how many parts each
  // holds), then evenly between a lane's parts
  function parts(L) {
    L = L || rec(); var ps = rawParts(L), T = length(L), n = { tech: 0, song: 0 }, m = {}, i = { tech: 0, song: 0 };
    ps.forEach(function (x) { n[x.lane]++; });
    var w = SHARE.tech * n.tech + SHARE.song * n.song;
    m.tech = n.song ? Math.round(T * SHARE.tech * n.tech / w) : T;
    if (n.tech && n.song) m.tech = Math.max(2 * n.tech, Math.min(T - 2 * n.song, m.tech));
    m.song = T - m.tech;
    ps.forEach(function (x) {
      var base = Math.floor(m[x.lane] / n[x.lane]), extra = m[x.lane] - base * n[x.lane];
      x.min = base + (i[x.lane]++ < extra ? 1 : 0);
      x.blocks = fit(x.all, x.min).map(function (b) { return Object.assign({}, b, { uid: x.pre + b.id, inst: x.inst, ride: x.ride || '', lane: x.lane }); });
    });
    return ps;
  }
  function flat(L) { var out = []; parts(L).forEach(function (x) { out = out.concat(x.blocks); }); return out; }
  function find(uid, L) { return flat(L).filter(function (b) { return b.uid === uid; })[0] || null; }
  function isDone(L, uid) { return !!(L.blocks[uid] && L.blocks[uid].done); }
  function nextOpen(L, after) {
    var bs = flat(L), i = after ? bs.map(function (b) { return b.uid; }).indexOf(after) : -1, j;
    for (j = i + 1; j < bs.length; j++) if (!isDone(L, bs[j].uid)) return bs[j];
    for (j = 0; j < i; j++) if (!isDone(L, bs[j].uid)) return bs[j];
    return null;
  }
  function anyDone(L) { return !!(L && L.blocks && Object.keys(L.blocks).some(function (u) { return L.blocks[u].done; })); }
  function streak() {
    var all = logs(), n = 0, d = dayDate();
    if (!anyDone(all[dayKeyOf(d)])) d.setDate(d.getDate() - 1);
    while (anyDone(all[dayKeyOf(d)])) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }
  // the last seven days, today included: days with a finished block, and the minutes of them
  function week() {
    var all = logs(), d = dayDate(), days = 0, secs = 0, i, L;
    for (i = 0; i < 7; i++) {
      L = all[dayKeyOf(d)];
      if (anyDone(L)) { days++; Object.keys(L.blocks).forEach(function (u) { if (L.blocks[u].done) secs += +L.blocks[u].secs || 0; }); }
      d.setDate(d.getDate() - 1);
    }
    return { days: days, min: Math.round(secs / 60) };
  }

  /* ---------- the running block ---------- */
  // ps.run = { day, uid, total (ms), end (ms epoch while running), left (ms while paused), running, warned }
  function run() { var r = App.store.get('ps.run', null); return r && r.day === day() && find(r.uid) ? r : null; }
  function setRun(r) { App.store.set('ps.run', r); }
  function left(r) { return r ? (r.running ? r.end - now() : r.left) : 0; }
  function fmt(ms) { var s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }
  // a song block opens the picked song in the tool that fits it best (App.songList.open).
  // A song that is only a name in the notes has no tool of its own yet: the block's own
  // tool opens, as with no song picked.
  function openSong() {
    var s = song(); if (!s || s.local || !App.songList || !App.songList.open) return false;
    var h = s.has || {};
    if (!(h.chart || h.saved || h.lib || s.now)) return false;
    try { return !!App.songList.open(s.id); } catch (e) { return false; }
  }
  function launch(b) {
    var cat = CAT[b.ride || b.inst], s = b.song ? song() : null;
    if (App.practiceInstrument && App.practiceInstrument.get() !== cat) App.practiceInstrument.set(cat);
    if (b.bpm) { App.store.set('met.bpm', b.bpm); App.emit('tempo', { bpm: b.bpm, source: 'practicesession' }); }
    if (b.root != null) App.emit('fb:set', { root: b.root, scale: b.scale, source: 'practicesession' });
    if (!(b.song && openSong())) {
      if (b.page === 'fretboard' && b.root != null) App.emit('fb:practice', { root: b.root, scale: b.scale, bpm: b.bpm });
      else App.switchTo(b.page);
      // the five-finger lesson, when the Keys lessons have it (else the page as it is)
      if (b.lesson && App.keysLessons && App.keysLessons.open) try { App.keysLessons.open(b.lesson, cat); } catch (e) { /* optional */ }
      if (b.unit && App.exercises && App.exercises.open) try { App.exercises.open(b.unit[0], b.unit[1]); } catch (e) { /* optional */ }
    }
    var at = b.at ? document.querySelector(b.at) : null;
    try { if (at) at.scrollIntoView({ block: 'center' }); else window.scrollTo(0, 0); } catch (e) { /* no window scroll in tests */ }
    if (App.toast) App.toast(b.title + (s ? ' · ' + s.name : '') + ': ' + b.hint, 7000);
  }
  function start(uid) {
    var L = rec(), b = find(uid, L); if (!b) return false;
    stopAlarm(); closeCheck();
    L.picks = picks(L); if (!L.len) L.len = length(L); save(L);
    setRun({ day: day(), uid: uid, total: b.min * 60000, end: now() + b.min * 60000, left: b.min * 60000, running: true, warned: false, startedAt: now() });
    App.wake.acquire('ps-run'); arm(); launch(b); paintAll();
    App.emit('ps:state', state());
    return true;
  }
  function pause() { var r = run(); if (!r || !r.running) return; r.left = left(r); r.running = false; setRun(r); App.wake.release('ps-run'); paintAll(); }
  function resume() { var r = run(); if (!r || r.running || r.ended) return; r.end = now() + r.left; r.running = true; setRun(r); App.wake.acquire('ps-run'); arm(); paintAll(); }
  function addMinute() { var r = run(); if (!r) return; if (r.running) r.end += 60000; else r.left += 60000; r.total += 60000; r.warned = false; setRun(r); paintAll(); }
  function cancel() { stopAlarm(); closeCheck(); setRun(null); App.wake.release('ps-run'); paintAll(); App.emit('ps:state', state()); }
  // the block's time is up, or "I'm done" was pressed: ask the check-in
  function finish(ring) {
    var r = run(); if (!r) return;
    var L = rec(), st = L.blocks[r.uid] || (L.blocks[r.uid] = {});
    st.secs = Math.round((r.total - Math.max(0, left(r))) / 1000); save(L);
    r.running = false; r.left = 0; r.ended = true; setRun(r); App.wake.release('ps-run');
    if (ring) startAlarm();
    openCheck(r.uid); paintAll();
  }
  function checkin(answer) {
    var r = App.store.get('ps.run', null), uid = answer.uid || (r && r.uid); if (!uid) return null;
    var L = rec(), st = L.blocks[uid] || (L.blocks[uid] = {});
    st.focus = answer.focus; st.fit = answer.fit; if (answer.note) st.note = String(answer.note).slice(0, 200);
    st.done = true; st.at = new Date().toISOString(); save(L);
    stopAlarm(); closeCheck(); setRun(null);
    var n = nextOpen(L, uid);
    paintAll(); App.emit('ps:state', state());
    return n;
  }
  function arm() { if (!ticker) ticker = setInterval(tick, 500); }
  function tick() {
    var r = run();
    if (!r || !r.running) { clearInterval(ticker); ticker = null; paintChip(); return; }
    var ms = left(r);
    if (!r.warned && ms <= 60000 && r.total > 120000) { r.warned = true; setRun(r); beep(660, 0.25, 0); }
    if (ms <= 0) { finish(true); return; }
    paintChip(); paintClock();
  }
  // CONTROLLER REMOTE on Practice > Today (js/remote.js; the page's onRemote):
  // NEXT starts the next open block (time up: opens the check-in; the last open
  // block running: "I'm done"), BACK opens the running block's tool again (and
  // takes a paused clock on), STOP pauses the running block.
  function remote(action) {
    var L = rec(), r = run(), b = r ? find(r.uid, L) : null;
    if (action === 'next') {
      if (r && r.ended) { openCheck(r.uid); return 'Check in: ' + b.title; }
      var n = nextOpen(L, r ? r.uid : null);
      if (n) return start(n.uid) ? 'Block: ' + n.title : false;
      if (!r) return false;
      finish(false); return 'Check in: ' + b.title;
    }
    if (action === 'back') { if (!r || r.ended) return false; if (!r.running) resume(); launch(b); return 'Again: ' + b.title; }
    if (action === 'stop') { if (!r || !r.running) return false; pause(); return 'Paused: ' + b.title; }
    return false;
  }

  /* ---------- alarm ---------- */
  function soundOn() { return App.store.get('ps.sound', true) !== false; }
  function beep(f, g, at) {
    if (!soundOn()) return;
    try {
      var ctx = App.getAudio(); if (!ctx || ctx.state !== 'running') return;
      var t = ctx.currentTime + (at || 0), o = ctx.createOscillator(), gn = ctx.createGain();
      o.type = 'triangle'; o.frequency.value = f;
      gn.gain.setValueAtTime(0, t); gn.gain.linearRampToValueAtTime(g, t + 0.02); gn.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
      o.connect(gn); gn.connect(ctx.destination); o.start(t); o.stop(t + 0.8);
    } catch (e) { /* no sound device: the dialog still shows */ }
  }
  function chime() { beep(659.25, 0.4, 0); beep(783.99, 0.4, 0.18); beep(1046.5, 0.4, 0.36); try { if (navigator.vibrate) navigator.vibrate([200, 100, 200]); } catch (e) { /* optional */ } }
  // repeats every 2 s until the check-in is touched; gives up after a minute
  function startAlarm() { stopAlarm(); alarmN = 0; chime(); alarm = setInterval(function () { if (++alarmN > 30) stopAlarm(); else chime(); }, 2000); }
  function stopAlarm() { if (alarm) { clearInterval(alarm); alarm = null; } }

  /* ---------- top-bar chip ---------- */
  function ensureChip() {
    if (chip) return chip;
    var tools = document.getElementById('tabs'); if (!tools) return null;
    chip = document.createElement('button'); chip.type = 'button'; chip.id = 'ps-chip'; chip.className = 'btn sm'; chip.hidden = true;
    chip.addEventListener('click', function () { var r = App.store.get('ps.run', null); if (r && r.ended) openCheck(r.uid); else App.switchTo('practiceplan'); });
    tools.insertBefore(chip, document.getElementById('ctx-btn') || tools.firstChild);
    return chip;
  }
  function paintChip() {
    var c = ensureChip(); if (!c) return;
    var r = App.store.get('ps.run', null), b = r && r.day === day() ? find(r.uid) : null;
    if (!b) { c.hidden = true; return; }
    c.hidden = false;
    var txt = r.ended ? 'Time’s up' : fmt(left(r));
    c.classList.toggle('ps-ended', !!r.ended); c.classList.toggle('ps-paused', !r.running && !r.ended);
    c.textContent = txt;
    var lab = b.title + (r.ended ? ': time is up. Open the check-in.' : ': ' + txt + ' left' + (r.running ? '' : ', paused') + '. Open today’s session.');
    c.setAttribute('aria-label', lab); c.title = lab;
  }
  function paintClock() { var r = run(), el = ui.card && ui.card.querySelector('#ps-clock'); if (el && r) el.textContent = fmt(left(r)); }

  /* ---------- check-in dialog ---------- */
  function face(v) {
    var m = v === 3 ? 'M9 15c1.6 1.8 4.4 1.8 6 0' : v === 2 ? 'M9 15h6' : 'M9 16c1.6-1.6 4.4-1.6 6 0';
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="9" cy="10" r=".6" fill="currentColor"/><circle cx="15" cy="10" r=".6" fill="currentColor"/><path d="' + m + '"/></svg>';
  }
  var pick = {};
  function advice() {
    if (pick.focus === 1) return 'Lost focus happens. Stand up, 3 slow breaths, sip of water.';
    if (pick.fit === 'hard') return 'Next time: drop 10 BPM or one speed level. Slow and clean wins.';
    if (pick.fit === 'easy') return 'Next time: add 4 BPM or go one speed level up.';
    if (pick.focus === 3 && pick.fit === 'right') return 'That is the sweet spot. Keep it there.';
    return '';
  }
  function openCheck(uid) {
    var L = rec(), b = find(uid, L); if (!b) return;
    if (!dlg) {
      dlg = document.createElement('div'); dlg.id = 'ps-check'; dlg.setAttribute('role', 'dialog'); dlg.setAttribute('aria-modal', 'true'); dlg.setAttribute('aria-labelledby', 'ps-check-h');
      document.body.appendChild(dlg);
      dlg.addEventListener('click', onCheckClick);
      dlg.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') { stopAlarm(); closeCheck(); return; }
        if (e.key !== 'Tab') return;
        var f = dlg.querySelectorAll('button:not([disabled]), textarea'), first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      });
    }
    pick = { uid: uid, focus: (L.blocks[uid] || {}).focus || 0, fit: (L.blocks[uid] || {}).fit || '', note: '' };
    var toast = document.getElementById('app-toast'); if (toast) toast.hidden = true; // the block's hint must not cover the answers
    dlg.hidden = false; paintCheck();
    var f = dlg.querySelector('[data-ps-focus]'); if (f) f.focus({ preventScroll: true });
    App.emit('sheet', { name: 'ps-check', open: true });
  }
  function closeCheck() { if (dlg && !dlg.hidden) { dlg.hidden = true; App.emit('sheet', { name: 'ps-check', open: false }); } }
  function paintCheck() {
    var L = rec(), b = find(pick.uid, L), n = nextOpen(L, pick.uid), note = dlg.querySelector('#ps-note'), keep = note ? note.value : '', tip = advice();
    var sw = n && (n.ride || n.inst) !== (b.ride || b.inst);
    dlg.innerHTML = '<div class="ps-sheet"><span class="ps-eyebrow">Check-in</span><h2 id="ps-check-h">' + esc(b.title) + '</h2>' +
      '<p class="ps-q">How was your focus?</p><div class="ps-choice">' + FOCUS.map(function (f) { return '<button type="button" data-ps-focus="' + f[0] + '" aria-pressed="' + (pick.focus === f[0]) + '">' + face(f[0]) + f[1] + '</button>'; }).join('') + '</div>' +
      '<p class="ps-q">How hard was it?</p><div class="ps-choice">' + FIT.map(function (f) { return '<button type="button" data-ps-fit="' + f[0] + '" aria-pressed="' + (pick.fit === f[0]) + '">' + f[1] + '</button>'; }).join('') + '</div>' +
      (tip ? '<p class="ps-tip">' + esc(tip) + '</p>' : '') + (sw ? '<p class="ps-tip"><b>Next is ' + esc(NAME[n.inst]) + '.</b> Put this one down and take a sip of water first.</p>' : '') +
      '<label class="ps-q" for="ps-note">Note (optional: BPM, count, problem)</label><textarea id="ps-note" rows="2" maxlength="200" placeholder="72 BPM clean"></textarea>' +
      '<div class="ps-row"><button type="button" class="btn" id="ps-later">Back to the list</button><button type="button" class="btn primary" id="ps-go"' + (pick.focus && pick.fit ? '' : ' disabled') + '>' + (n ? 'Next: ' + esc(n.title) + ' · ' + n.min + ' min' : 'Finish the session') + '</button></div></div>';
    dlg.querySelector('#ps-note').value = keep;
  }
  function onCheckClick(e) {
    var t = e.target.closest('button'); if (!t) return;
    stopAlarm();
    if (t.hasAttribute('data-ps-focus')) { pick.focus = +t.getAttribute('data-ps-focus'); paintCheck(); dlg.querySelector('[data-ps-focus="' + pick.focus + '"]').focus(); return; }
    if (t.hasAttribute('data-ps-fit')) { pick.fit = t.getAttribute('data-ps-fit'); paintCheck(); dlg.querySelector('[data-ps-fit="' + pick.fit + '"]').focus(); return; }
    if (t.id === 'ps-later' || t.id === 'ps-go') {
      var later = t.id === 'ps-later', n = null;
      if (pick.focus && pick.fit) n = checkin({ uid: pick.uid, focus: pick.focus, fit: pick.fit, note: dlg.querySelector('#ps-note').value.trim() }); else closeCheck();
      if (!later && n) start(n.uid); else App.switchTo('practiceplan');
    }
  }

  /* ---------- the page: the setup card and the two lanes ---------- */
  // new HTML into a box, the focus kept on the control it was on
  function swap(box, html) {
    if (!box) return;
    var f = box.contains(document.activeElement) ? document.activeElement : null, id = f && f.id, key = f && f.getAttribute('data-ps-key');
    box.innerHTML = html;
    var again = id ? document.getElementById(id) : key ? box.querySelector('[data-ps-key="' + key + '"]') : null;
    if (again && box.contains(again)) again.focus({ preventScroll: true });
  }
  function chips(list, attr, on, key) {
    return list.map(function (x) { return '<button type="button" data-ps-' + attr + '="' + esc(x[0]) + '" data-ps-key="' + key + '-' + esc(x[0] === '' ? 'own' : x[0]) + '" aria-pressed="' + on(x[0]) + '">' + esc(x[1]) + '</button>'; }).join('');
  }
  function paintCard(L, r, T) {
    var p = picks(L), sw = singWith(L), k = kind(), nb = nextOpen(L, null), others = p.filter(function (i) { return i !== 'voice'; });
    var h = '<div class="ps-line"><span class="ps-q" id="ps-q-inst">Instrument</span><div class="ps-chips ps-pick" role="group" aria-labelledby="ps-q-inst">' +
      chips(ORDER.map(function (i) { return [i, NAME[i]]; }), 'inst', function (i) { return p.indexOf(i) >= 0; }, 'inst') + '</div></div>';
    if (k !== 'tech' && p.indexOf('voice') >= 0 && others.length) h += '<div class="ps-line"><span class="ps-q" id="ps-q-sing">Voice</span><div class="ps-chips" role="group" aria-labelledby="ps-q-sing">' +
      chips(others.map(function (i) { return [i, 'Sing with ' + NAME[i]]; }).concat([['', 'On its own']]), 'sing', function (i) { return sw === i; }, 'sing') + '</div></div>';
    h += '<div class="ps-line"><span class="ps-q" id="ps-q-len">How long?</span><div class="ps-how"><div class="ps-len"><button type="button" class="ps-step" data-ps-step="-5" data-ps-key="less" aria-label="5 minutes less">−</button><b id="ps-mins">' + T + '<small>min</small></b><button type="button" class="ps-step" data-ps-step="5" data-ps-key="more" aria-label="5 minutes more">+</button></div>' +
      '<div class="ps-chips ps-lens" role="group" aria-labelledby="ps-q-len">' + chips([10, 15, 20, 30, 45, 60].map(function (m) { return [m, m]; }), 'len', function (m) { return m === T; }, 'len') + '</div></div></div>';
    h += '<div class="ps-line"><span class="ps-q" id="ps-q-kind">What?</span><div class="ps-chips ps-kinds" role="group" aria-labelledby="ps-q-kind">' + chips(KINDS, 'kind', function (v) { return v === k; }, 'kind') + '</div></div>';
    if (r) {
      var rb = find(r.uid, L);
      h += '<div class="ps-now"><div><span class="ps-eyebrow">' + (r.ended ? 'Time’s up' : r.running ? 'Now' : 'Paused') + '</span><b>' + esc(rb.title) + '</b></div><span id="ps-clock" class="ps-clock">' + fmt(left(r)) + '</span>' +
        '<div class="ps-row">' + (r.ended ? '<button type="button" class="btn primary" id="ps-open-check">Check in</button>' : '<button type="button" class="btn primary" id="ps-toggle">' + (r.running ? 'Pause' : 'Resume') + '</button><button type="button" class="btn" id="ps-plus">+1 min</button><button type="button" class="btn" id="ps-done">I’m done</button><button type="button" class="btn" id="ps-reopen">Open ' + esc(rb.area) + '</button>') + '</div></div>';
    } else if (nb) h += '<button type="button" class="btn primary ps-start" id="ps-start">Start: ' + esc(nb.title) + ' · ' + nb.min + ' min</button>';
    else h += '<p class="ps-tip"><b>Session done.</b> Nice work. Pick another instrument for a second session, or stop here.</p>';
    h += '<label class="ps-sound"><input type="checkbox" id="ps-sound"' + (soundOn() ? ' checked' : '') + '> Alarm sound when a block’s time is up</label>';
    swap(ui.card, h);
  }
  // a web link on a note's line (a lesson video, a chart): a plain link, opened in a new tab
  function noteLink(h) { h = String(h || ''); return /^https?:\/\/[^\s"'<>]+$/i.test(h) ? '<a class="ps-link" href="' + esc(h) + '" target="_blank" rel="noopener noreferrer">Open the link</a>' : ''; }
  function chordChips(list) { return list && list.length ? '<span class="ps-chords">' + list.map(function (c) { return '<span class="ps-chord">' + esc(c) + '</span>'; }).join('') + '</span>' : ''; }
  // a song note. Chords show as chips, and never twice: a line that ends in the list of
  // chords ("Chorus: A, E, D") keeps its words and gets the chips for the list; a line
  // that only names its chords among other words stays as written.
  function noteBody(x) {
    var ch = x.chords && x.chords.length ? x.chords : null;
    if (!ch) return esc(x.text);
    var i = x.text.lastIndexOf(': '), tail = (i >= 0 ? x.text.slice(i + 2) : x.text).split(/[\s,]+/).filter(Boolean);
    if (tail.length === ch.length && tail.every(function (w, k) { return w === ch[k]; })) return (i >= 0 ? esc(x.text.slice(0, i + 1)) + ' ' : '') + chordChips(ch);
    var words = x.text.split(/[\s,]+/);
    if (ch.every(function (c) { return words.indexOf(c) >= 0; })) return esc(x.text);
    return esc(x.text) + chordChips(ch);
  }
  function blockRow(b, n, L, r) {
    var st = L.blocks[b.uid] || {}, cur = r && r.uid === b.uid, notes = b.skill && b.inst === 'keys' ? skillNotes(b.skill) : [], more = notes.length - 2;
    var focus = st.focus ? FOCUS.filter(function (f) { return f[0] === st.focus; })[0] : null;
    return '<li class="' + (st.done ? 'ps-done' : '') + (cur ? ' ps-cur' : '') + '"><button type="button" data-ps-open="' + esc(b.uid) + '" data-ps-key="b-' + esc(b.uid) + '"><span class="ps-n">' + (st.done ? '✓' : n) + '</span><span class="ps-t"><b>' + esc(b.title) + '</b><span class="ps-h">' + esc(b.hint) + '</span>' +
      notes.slice(0, 2).map(function (t) { return '<span class="ps-teach"><i class="' + (t.red ? 'ps-week">This week' : 'ps-by">Teacher') + '</i> ' + esc(t.text) + '</span>'; }).join('') + (more > 0 ? '<span class="ps-teach ps-more">+ ' + more + ' more in Teacher’s notes</span>' : '') +
      '<small>' + esc(b.area) + (focus ? ' · ' + focus[1] : '') + '</small></span><span class="ps-m">' + b.min + '<small>min</small></span></button></li>';
  }
  function paintLanes(L, r, ps) {
    var k = kind(), shown = LANES.filter(function (l) { return k === 'both' || k === l; }), num = {}, n = 0, T = teacher(), list = songs(), cur = song();
    ps.forEach(function (x) { x.blocks.forEach(function (b) { num[b.uid] = ++n; }); });
    var h = shown.map(function (l) {
      var mine = ps.filter(function (x) { return x.lane === l; }), min = mine.reduce(function (a, x) { return a + x.min; }, 0);
      var s = '<section class="card ps-lane" data-lane="' + l + '" aria-labelledby="ps-lane-' + l + '"><header class="ps-lh"><span class="ps-mark" aria-hidden="true"></span><div><h2 id="ps-lane-' + l + '">' + LANE[l].name + '</h2><p>' + LANE[l].sub + '</p></div><span class="ps-m ps-lmin">' + min + '<small>min</small></span></header>';
      if (l === 'song') {
        var method = T.method.length ? T.method : ['Go slow', 'Loop a small part', picks(L).indexOf('keys') >= 0 ? 'One hand, then both' : 'One part, then all of it'];
        var notes = songNotes(cur);
        s += '<div class="ps-method" aria-label="How to practice a song">' + method.slice(0, 4).map(function (m) { return '<span>' + esc(m) + '</span>'; }).join('') + '</div>' +
          '<label class="ps-songpick"><span class="ps-q">Song</span><select id="ps-song"><option value="">No song picked</option>' + list.map(function (o) { return '<option value="' + esc(o.id) + '"' + (cur && cur.id === o.id ? ' selected' : '') + '>' + esc(o.name) + (o.red ? ' · this week' : '') + '</option>'; }).join('') + '</select></label>' +
          (cur ? (notes.length ? '<ul class="ps-snotes" aria-label="Teacher’s notes for ' + esc(cur.name) + '">' + notes.slice(0, 8).map(function (x) { return '<li>' + noteBody(x) + noteLink(x.href) + '</li>'; }).join('') + (notes.length > 8 ? '<li class="ps-muted">+ ' + (notes.length - 8) + ' more in Teacher’s notes</li>' : '') + '</ul>' : '')
            : '<p class="ps-muted">' + (list.length ? 'Pick the song you are working on. Its blocks open it for you.' : 'No songs saved yet. The blocks open the tool; pick your song there.') + '</p>');
      }
      mine.forEach(function (x) {
        if (mine.length > 1) s += '<h3 class="ps-ph">' + esc(x.name) + ' <span>' + x.min + ' min</span></h3>';
        s += '<ol>' + x.blocks.map(function (b) { return blockRow(b, num[b.uid], L, r); }).join('') + '</ol>';
      });
      return s + '</section>';
    }).join('');
    if (ui.lanes) ui.lanes.classList.toggle('ps-two', shown.length > 1);
    swap(ui.lanes, h);
  }
  function paintCount(L, bs) {
    if (!ui.count) return;
    var done = bs.filter(function (b) { return isDone(L, b.uid); }).length, s = streak(), w = week();
    ui.count.innerHTML = '<b>' + done + ' of ' + bs.length + ' done' + (s ? ' · ' + s + '-day streak' : '') + '</b>' + (w.days ? '<span>This week: ' + w.days + (w.days === 1 ? ' day' : ' days') + ', ' + w.min + ' min</span>' : '');
  }
  function paint() {
    if (!ui.card) return;
    var L = rec(), ps = parts(L), bs = [], r = run();
    ps.forEach(function (x) { bs = bs.concat(x.blocks); });
    paintCard(L, r, length(L)); paintLanes(L, r, ps); paintCount(L, bs);
  }
  function paintAll() { paint(); paintChip(); }
  function setPicks(p) { var L = rec(); L.picks = ORDER.filter(function (i) { return p.indexOf(i) >= 0; }); if (!L.picks.length) return false; save(L); guardRun(); paintAll(); return true; }
  function setSing(v) { var L = rec(); L.picks = picks(L); L.sing = v; save(L); guardRun(); paintAll(); }
  function setLen(m) { var L = rec(); L.picks = picks(L); L.len = Math.max(minLen(L), Math.min(120, Math.round(m))); save(L); App.store.set('ps.len', L.len); guardRun(); paintAll(); }
  function setKind(k) { if (k !== 'tech' && k !== 'song' && k !== 'both') return false; App.store.set('ps.kind', k); guardRun(); paintAll(); return true; }
  function setSong(id) { App.store.set('ps.song', id ? String(id) : ''); paintAll(); return !id || !!song(); }
  function guardRun() { var r = App.store.get('ps.run', null); if (r && !find(r.uid)) cancel(); } // the running block was picked away
  // a tap that asks for less or more than a session can be: say why the number stays
  function lenLimit(m, L) {
    var min = minLen(L), n = min / 5;
    if (!App.toast) return;
    if (m < min) App.toast(n === 1 ? 'The shortest session is 5 minutes.' : n + ' instruments need at least ' + min + ' minutes: 5 each.');
    else if (m > 120) App.toast('The longest session is 120 minutes.');
  }
  function onClick(e) {
    var t = e.target.closest('button'); if (!t) return;
    var L = rec(), p = picks(L), a;
    if ((a = t.getAttribute('data-ps-inst'))) { var k = p.indexOf(a); if (k >= 0) { if (p.length === 1) { if (App.toast) App.toast('Keep at least one instrument.'); return; } p.splice(k, 1); } else p.push(a); setPicks(p); return; }
    if (t.hasAttribute('data-ps-sing')) { setSing(t.getAttribute('data-ps-sing')); return; }
    if ((a = t.getAttribute('data-ps-len'))) { lenLimit(+a, L); setLen(+a); return; }
    if ((a = t.getAttribute('data-ps-step'))) { var c = length(L), m = +a > 0 ? Math.floor(c / 5) * 5 + 5 : Math.ceil(c / 5) * 5 - 5; lenLimit(m, L); setLen(m); return; }
    if ((a = t.getAttribute('data-ps-kind'))) { setKind(a); return; }
    if ((a = t.getAttribute('data-ps-open'))) { start(a); return; }
    if (t.id === 'ps-start') { var nb = nextOpen(L, null); if (nb) start(nb.uid); return; }
    if (t.id === 'ps-toggle') { var r = run(); if (r && r.running) pause(); else resume(); return; }
    if (t.id === 'ps-plus') { addMinute(); return; }
    if (t.id === 'ps-done') { finish(false); return; }
    if (t.id === 'ps-open-check') { var rr = App.store.get('ps.run', null); if (rr) openCheck(rr.uid); return; }
    if (t.id === 'ps-reopen') { var r2 = run(), b = r2 && find(r2.uid); if (b) launch(b); }
  }
  function onChange(e) {
    if (e.target.id === 'ps-sound') { App.store.set('ps.sound', e.target.checked); if (e.target.checked) beep(880, 0.15, 0); }
    if (e.target.id === 'ps-song') setSong(e.target.value);
  }
  // els = { card, lanes, count }: the setup card, the lanes' box and the head's count line
  function mount(els) {
    ui = { card: els.card || null, lanes: els.lanes || null, count: els.count || null };
    App.injectCSS('practicesession', CSS);
    [ui.card, ui.lanes].forEach(function (box) { if (box) { box.addEventListener('click', onClick); box.addEventListener('change', onChange); } });
    paintAll();
  }
  function state() {
    var L = rec(), r = run(), ps = parts(L), cur = song();
    return JSON.parse(JSON.stringify({ day: day(), picks: picks(L), sing: singWith(L), kind: kind(), song: cur ? cur.id : '', songs: songs().map(function (s) { return { id: s.id, name: s.name, src: s.src, red: !!s.red }; }), minutes: length(L),
      lanes: LANES.filter(function (l) { return ps.some(function (x) { return x.lane === l; }); }).map(function (l) { return { id: l, name: LANE[l].name, min: ps.filter(function (x) { return x.lane === l; }).reduce(function (a, x) { return a + x.min; }, 0) }; }),
      parts: ps.map(function (x) { return { lane: x.lane, inst: x.inst, name: x.name, min: x.min, blocks: x.blocks }; }), log: L, run: r ? Object.assign({}, r, { leftMs: left(r) }) : null, streak: streak(), week: week() }));
  }
  function boot() {
    App.injectCSS('practicesession', CSS);
    var r = App.store.get('ps.run', null);
    if (r && r.day !== day()) { setRun(null); r = null; }
    // a reload never restarts sound or the clock by itself: a running block comes back paused
    if (r && r.running) { r.left = Math.max(0, r.end - now()); r.running = false; setRun(r); }
    paintChip();
    App.on('practiceplan:shown', paintAll);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) { tick(); paintAll(); } });
  }

  var CSS = '#ps-card{display:grid;gap:var(--sl-space-4);margin:0}' +
    '.ps-line{display:grid;grid-template-columns:92px minmax(0,1fr);gap:var(--sl-space-2) var(--sl-space-4);align-items:center}.ps-q{font-size:var(--sl-text-sm);font-weight:600;color:var(--sl-ink-muted);margin:0}.ps-muted{font-size:var(--sl-text-sm);color:var(--sl-ink-muted);margin:0;line-height:var(--sl-leading)}' +
    '.ps-eyebrow{display:block;font-size:var(--sl-text-xs);font-weight:600;text-transform:uppercase;letter-spacing:var(--sl-eyebrow-ls);color:var(--sl-accent-text)}' +
    '.ps-chips{display:flex;gap:var(--sl-space-2);flex-wrap:wrap}.ps-chips button,.ps-choice button{font:inherit;font-weight:600;color:var(--sl-ink);cursor:pointer;min-height:var(--sl-tap-min);min-width:52px;padding:0 var(--sl-space-4);border:1px solid var(--sl-line-strong);background:var(--sl-surface-2);border-radius:var(--sl-radius-md);font-variant-numeric:tabular-nums}' +
    '.ps-chips button[aria-pressed="true"],.ps-choice button[aria-pressed="true"]{border-color:var(--sl-accent-line);background:var(--sl-accent-soft);color:var(--sl-accent-text)}.ps-pick button,.ps-kinds button{flex:1 1 0;min-width:84px}' +
    '.ps-how{display:flex;gap:var(--sl-space-3) var(--sl-space-5);align-items:center;flex-wrap:wrap}.ps-len{display:inline-flex;align-items:center;gap:var(--sl-space-2)}.ps-len b{min-width:92px;text-align:center;font-family:var(--sl-font-display);font-weight:600;font-size:36px;line-height:1;font-variant-numeric:tabular-nums}.ps-len small,.ps-m small{font-family:var(--sl-font-body);font-size:var(--sl-text-xs);font-weight:500;letter-spacing:var(--sl-eyebrow-ls);text-transform:uppercase;color:var(--sl-ink-muted)}.ps-len small{margin-left:5px}' +
    '.ps-step{width:var(--sl-tap-min);height:var(--sl-tap-min);border-radius:var(--sl-radius-md);border:1px solid var(--sl-line-strong);background:var(--sl-surface-2);color:var(--sl-ink);font-size:24px;font-weight:600;line-height:1;cursor:pointer}.ps-lens{flex:1 1 300px}.ps-lens button{flex:1 1 48px;padding:0 var(--sl-space-2)}' +
    '.ps-start{min-height:56px;font-size:18px;width:100%}' +
    '.ps-now{display:grid;grid-template-columns:1fr auto;gap:var(--sl-space-2) var(--sl-space-3);align-items:center;border:2px solid var(--sl-accent-line);border-radius:var(--sl-radius-md);padding:var(--sl-space-3) var(--sl-space-4)}.ps-now b{font-size:var(--sl-text-lg)}.ps-clock{font-family:var(--sl-font-display);font-weight:600;font-size:44px;line-height:1;font-variant-numeric:tabular-nums}.ps-row{grid-column:1/-1;display:flex;gap:var(--sl-space-2);flex-wrap:wrap}.ps-row .btn{flex:1 1 auto;min-height:var(--sl-tap-min)}' +
    '.ps-tip{margin:0;border-left:4px solid var(--sl-accent);background:var(--sl-accent-soft);padding:var(--sl-space-2) var(--sl-space-3);border-radius:0 var(--sl-radius-sm) var(--sl-radius-sm) 0}' +
    '.ps-sound{display:flex;align-items:center;gap:10px;font-size:var(--sl-text-sm);color:var(--sl-ink-muted);min-height:28px}.ps-sound input{width:20px;height:20px;accent-color:var(--sl-accent)}' +
    // the two lanes: side by side from 900 px
    '#ps-lanes{display:grid;gap:var(--sl-space-4);align-items:start}@media(min-width:900px){#ps-lanes.ps-two{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}' +
    '.ps-lane{--ps-l:var(--sl-accent);margin:0;display:grid;gap:var(--sl-space-3);min-width:0}.ps-lane[data-lane="song"]{--ps-l:var(--sl-deg-5)}' +
    '.ps-lh{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:var(--sl-space-3);align-items:center}.ps-mark{width:6px;align-self:stretch;min-height:40px;border-radius:var(--sl-radius-pill);background:var(--ps-l)}.ps-lh h2{margin:0}.ps-lh p{margin:2px 0 0;font-size:var(--sl-text-sm);color:var(--sl-ink-muted)}' +
    '.ps-m{font-family:var(--sl-font-display);font-weight:600;font-size:24px;line-height:1;text-align:right;font-variant-numeric:tabular-nums;display:grid;justify-items:end;gap:2px}.ps-lmin{font-size:30px}' +
    '.ps-method{display:flex;gap:var(--sl-space-2);flex-wrap:wrap}.ps-method span{font-size:var(--sl-text-sm);font-weight:500;border:1px solid var(--sl-line-strong);border-radius:var(--sl-radius-pill);padding:4px 12px;line-height:var(--sl-leading)}' +
    '.ps-songpick{display:grid;gap:6px}.ps-songpick select{width:100%;min-height:var(--sl-tap-min);font-size:var(--sl-text-md)}' +
    '.ps-snotes{list-style:none;margin:0;padding:var(--sl-space-3) var(--sl-space-4);display:grid;gap:var(--sl-space-2);background:var(--sl-surface-2);border:1px solid var(--sl-line);border-left:3px solid var(--ps-l);border-radius:var(--sl-radius-md)}.ps-snotes li{font-size:var(--sl-text-sm);line-height:var(--sl-leading);overflow-wrap:anywhere}.ps-link{display:flex;align-items:center;width:max-content;max-width:100%;min-height:var(--sl-tap-min);color:var(--sl-accent-text);font-weight:600}' +
    '.ps-chords{display:flex;flex-wrap:wrap;gap:4px;margin-top:4px}.ps-chord{font-family:var(--sl-font-cond);font-weight:600;font-size:15px;line-height:1.3;border:1px solid var(--sl-line-strong);border-radius:var(--sl-radius-sm);padding:1px 7px;background:var(--sl-surface)}' +
    '.ps-ph{display:flex;align-items:baseline;justify-content:space-between;gap:var(--sl-space-2);margin:var(--sl-space-2) 0 0;font-size:var(--sl-text-sm);font-weight:600;color:var(--sl-ink)}.ps-ph span{font-weight:500;color:var(--sl-ink-muted)}' +
    '.ps-lane ol{list-style:none;margin:0;padding:0;display:grid;gap:var(--sl-space-2)}.ps-lane li button{font:inherit;color:inherit;cursor:pointer;width:100%;text-align:left;display:grid;grid-template-columns:32px minmax(0,1fr) auto;gap:var(--sl-space-3);align-items:start;background:var(--sl-surface-2);border:1px solid var(--sl-line);border-radius:var(--sl-radius-md);padding:var(--sl-space-3);min-height:56px}' +
    '.ps-n{width:32px;height:32px;border-radius:50%;border:2px solid var(--ps-l);display:grid;place-items:center;font-weight:700;font-variant-numeric:tabular-nums}.ps-done .ps-n{background:var(--sl-ok);border-color:var(--sl-ok);color:var(--sl-bg)}.ps-done .ps-t b{text-decoration:line-through;color:var(--sl-ink-muted)}.ps-cur button{border-color:var(--sl-accent-line);box-shadow:0 0 0 1px var(--sl-accent-line) inset}' +
    '.ps-t{min-width:0;display:grid;gap:3px;overflow-wrap:anywhere}.ps-t b{font-size:var(--sl-text-md);font-weight:600;line-height:1.25}.ps-h{font-size:var(--sl-text-sm);line-height:var(--sl-leading);color:var(--sl-ink-muted)}.ps-t small{font-size:var(--sl-text-xs);color:var(--sl-ink-muted)}' +
    '.ps-teach{font-size:var(--sl-text-sm);line-height:var(--sl-leading);border-left:2px solid var(--sl-accent-line);padding-left:var(--sl-space-2)}.ps-week,.ps-by{font-style:normal;font-size:var(--sl-text-xs);font-weight:700;text-transform:uppercase;letter-spacing:var(--sl-eyebrow-ls);color:var(--sl-accent-text);margin-right:4px}.ps-by{color:var(--sl-ink-muted);font-weight:600}.ps-more{color:var(--sl-ink-muted);border-left-color:transparent}' +
    // the top-bar chip and the check-in dialog
    '#ps-chip{font-variant-numeric:tabular-nums;font-weight:700;border-color:var(--sl-accent-line);color:var(--sl-accent-text);padding:0 10px;white-space:nowrap}#ps-chip.ps-paused{opacity:.65}#ps-chip.ps-ended{background:var(--sl-accent);border-color:var(--sl-accent);color:var(--sl-accent-ink)}' +
    '#ps-check{position:fixed;inset:0;z-index:var(--sl-z-sheet);background:var(--sl-overlay);display:grid;place-items:center;padding:var(--sl-space-4);overflow:auto}.ps-sheet{width:min(460px,100%);background:var(--sl-surface);color:var(--sl-ink);border:1px solid var(--sl-line-strong);border-radius:var(--sl-radius-lg);padding:var(--sl-space-5);display:grid;gap:10px;box-shadow:var(--sl-shadow-2)}.ps-sheet h2{margin:0;font-family:var(--sl-font-display);font-weight:600;font-size:var(--sl-text-xl);line-height:1.15}' +
    '.ps-choice{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--sl-space-2)}.ps-choice button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;padding:10px 4px;min-width:0}.ps-choice svg{width:28px;height:28px}.ps-sheet textarea{font:inherit;color:inherit;background:var(--sl-surface-2);border:1px solid var(--sl-line-strong);border-radius:var(--sl-radius-sm);padding:var(--sl-space-2);width:100%;box-sizing:border-box;resize:vertical}.ps-sheet .ps-row .btn[disabled]{opacity:.5}' +
    '@media(max-width:600px){.ps-line{grid-template-columns:minmax(0,1fr)}.ps-pick button{flex:1 1 40%}.ps-kinds button{min-width:0;padding:0 var(--sl-space-2)}.ps-len{width:100%;justify-content:space-between}.ps-lens{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:6px}.ps-lens button{min-width:0;padding:0}.ps-clock{font-size:36px}.ps-lane li button{gap:var(--sl-space-2)}}';

  App.practiceSession = {
    mount: mount, state: state, setPicks: setPicks, setLength: setLen, setKind: setKind, setSong: setSong, start: start, pause: pause, resume: resume, finish: finish, cancel: cancel, repaint: paintAll, remote: remote,
    // test hooks: pin the weekday, jump the running clock
    _weekday: function (n) { wd0 = n; paintAll(); }, _skip: function (ms) { var r = run(); if (r && r.running) { r.end -= ms; setRun(r); tick(); } }
  };
  window.SLSession = App.practiceSession;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
