/* App.modx: THE SOUND THE MODX HAS NOW, whichever way it is reached (3.1; docs/MODX-WAVE.md; suites modxlink, modxwave)
 *
 * js/modx-wire.js has the two ways (pure); this file picks one and gives both the same face. It is the ONE reader of the
 * MODX in soundLAB: for the MODX Wave page (js/modxwave.js), for js/midihub.js (which Parts the LUMI plays, how far they
 * bend) and for js/lumi-zones.js (which Part each LUMI key plays).
 *
 * WHICH WAY
 *   'link'  the MODX Wave app answers on this PC (ws://127.0.0.1:4597): everything goes through it. soundLAB then keeps
 *           its promise (yield): it asks the MODX nothing and changes nothing itself. Notes and the tempo clock stay direct.
 *   'midi'  no such app (an iPad, another computer, the app is closed): soundLAB itself, over the port js/rig.js knows as
 *           the MODX, only while the page is on screen and only in the window that drives the gear.
 *   null    neither: state() says why ('connect', 'none', 'other', ...).
 * The Live sets and MIDI pages talk to the MODX themselves, so on those pages the promise is taken back and the app
 * rests, as it does for any soundLAB without the link.
 * ON EVERY OTHER PAGE the LUMI needs three things of the sound: which Parts the keys play, where they reach, how far
 * they bend. need() has them read, about half a second, questions only: before the first key, and again after another
 * sound or Scene (the engine's peek()). Nothing is asked while the app is linked: then it knows.
 * WHEN IT CONNECTS: when the MODX Wave page opens; at the start of soundLAB only on a computer where the app answered
 * before (store mw.link). Only on Windows and only from the address the app lets in.
 *
 * THE FACE: Parts are 1-16 and 0 = the whole sound (every Part that is not muted); Scenes are 1-8; values are the ones
 * a person reads (Pan -63..63, Cutoff -64..63). Bus: 'modx' {via, head, vals, note, ask, drop: [pulls that ended]}
 */
(function () {
  'use strict';
  var W = window.SLModxWire, A = window.App;
  if (!W || !A) return;
  var S = A.store;
  var SITE = 'https://mreindl118-boop.github.io', OWN = { liveset: 1, midihub: 1 };
  var WAIT = 900, HELLO = 4000, NEAR = 5000, FAR = 30000, REST = 3200, SURE = 8000, QUICK = 800, FRAME = 16;

  var page = false, since = 0;           // the MODX Wave page is on screen, since when
  var stay = false;                      // own changes are not undone yet: the app may not take over by itself
  var way = null, mine = false, pull = 0, off = {};
  function now() { return performance.now(); }
  function hub() { return window.SLMidiHub && SLMidiHub.api ? SLMidiHub.api : null; }

  // ---- news, once per turn of the browser
  var news = null;
  function tell(what, g) {
    if (!news) { news = {}; Promise.resolve().then(function () { var n = news; news = null; A.emit('modx', n); }); }
    if (what === 'drop') news.drop = (news.drop || []).concat(g); else news[what] = true;
  }
  function gone(list) { list.forEach(function (g) { delete off[g]; if (quick && String(quick.g) === String(g)) { clearTimeout(quick.t); quick = null; } tell('drop', +g); }); }

  // ---- straight to the MODX
  // the output the MIDI page plays through, when it leads to a MODX: {id, name, from: the input it answers on}
  function modxOut() {
    var m = A.midi, h = hub(), r = A.rig, o, rec;
    if (!m || !m.ready || !h || !h.outInfo) return null;
    o = h.outInfo(); if (o.none || !o.name) return null;
    rec = r && r.found ? r.found(o.name) : null;
    var is = rec ? rec.kind === 'modx' : /modx|montage/i.test(o.name) ||
      (S.get('midihub.profile', '') === 'yamaha' && o.picked && !o.shared && !!(r && r.plainPort && r.plainPort(o.name)));
    return is ? { id: o.id == null ? 'native' : String(o.id), name: o.name, from: rec ? rec.in : '' } : null;
  }
  // the same, when this window may ask it something
  function port() { var m = A.midi, r = A.rig; return m && m.sysexOk && !(r && r.owner === false) ? modxOut() : null; }
  function own() { var m = S.get('mw.own', null); return m && typeof m === 'object' ? m : {}; }
  var eng = W.engine({
    now: now, route: port, wake: function () { plan(0); },
    send: function (b) {
      var p = port(); if (!p) return false;
      mine = true;
      try { return !!A.midi.sendTo(p.id === 'native' ? null : p.id, b, b[0] === 0xF0 && b[2] === 0x30 ? 'ask' : undefined); } catch (e) { return false; } finally { mine = false; }
    },
    changed: function (w) { if (w === 'old') ahead(); else tell(w === 'progress' ? 'head' : w); },
    nameOf: function (no) { return own()[no] || ''; },
    learn: function (no, name) { var m = own(); m[no] = name; S.set('mw.own', m); },
    soundChanged: function () { hands.newSound(); stay = false; tell('head'); },
    partLoaded: function (p) { hands.newPart(p); }, partSwapped: function (p) { hands.newPart(p); },
    touched: function () { hands.partsChanged = true; }
  });
  var hands = W.hands(eng, { now: now, changed: function () { tell('note'); }, dropped: gone });
  var timer = 0, due = 0;
  function plan(ms) { var at = now() + ms; if (timer) { if (at >= due) return; clearTimeout(timer); } due = at; timer = setTimeout(turn, ms); }
  function turn() { timer = 0; var n = eng.step(); if (n >= 0) plan(n); }
  A.on('midi:raw', function (d) {
    var b = d && d.bytes; if (!b || !b.length || b[0] >= 0xF8 || !eng.awake()) return;
    var p = eng.port || port(); if (!p) return;
    var from = d.port || '';
    // not known which input is the MODX's: only what can be nothing else (its own SysEx)
    if (p.from ? from !== p.from : !(/modx|montage/i.test(from) || !from || b[0] === 0xF0)) return;
    eng.message(b);
  });
  // what another page of soundLAB sends to the same instrument
  A.on('midi:out', function (d) { if (!mine && d && d.bytes && eng.port && (d.port || '') === eng.port.name) eng.overheard(d.bytes); });

  // ---- through the MODX Wave app
  function url() {
    if (window.__modxLinkUrl !== undefined) return window.__modxLinkUrl;      // (suites: a stand-in on another port, or null)
    var ua = navigator.userAgent || '';
    return location.origin === SITE && /Windows NT/.test(ua) && !/Mobile|Android|iPhone|iPad/.test(ua) ? W.URL : null;
  }
  var link = W.link({
    now: now, changed: function (w) { tell(w === 'link' ? 'via' : w); if (w === 'link') { if (link.up) S.set('mw.link', true); review(); } else if (w === 'head') toRig(); },
    socket: function () { var u = url(); return u ? new WebSocket(u) : null; },
    dropped: gone, yield: promise
  });
  function promise() { return !(A.rig && A.rig.owner === false) && !OWN[A.active] && !stay; }
  function yielding() { return link.up && link.yielding === true; }
  var knock = 0;
  function look() {
    clearTimeout(knock); knock = 0;
    if (!url() || (!page && S.get('mw.link', false) !== true)) return;
    if (!link.connected()) link.open();
    knock = setTimeout(look, page ? NEAR : FAR);
  }
  // the app knows whether the MODX answers: js/rig.js need not ask
  function toRig() { var h = link.head, r = A.rig; if (h && r && r.told && yielding() && h.state !== 'paused') r.told(h.state === 'ready' || h.state === 'reading'); }

  // ---- which way, now
  var later = 0;
  function review() {
    clearTimeout(later); later = 0;
    if (link.up && link.yielding !== promise()) { var was = link.yielding; link.hello(); if (link.yielding && was === false) link.send({ t: 'again' }); }
    var t = now(), next = null, wait = 0;
    if (link.up && (yielding() || (page && A.rig && A.rig.owner === false))) next = 'link';
    else if (page && !link.up) {
      // give the app a moment to answer; after a lost connection it holds the MODX for about three seconds more
      // (it is there, but a slow or busy computer has not got its hello through yet: longer)
      if (url() && !link.tried) wait = (link.opened ? HELLO : WAIT) - (t - since);
      if (link.lostAt) wait = Math.max(wait, REST - (t - link.lostAt));
      if (wait <= 0) next = 'midi';
    } else if (page && stay) next = 'midi';
    if (wait > 0) later = setTimeout(review, wait + 5);
    if (next !== way) {
      way = next; ask = null;
      if (way !== 'midi') hold(false);
      if (way === 'link') eng.stop(true);        // from now on the app may change the sound: what was read here is old
      tell('via'); tell('head'); tell('vals');
    }
    if (way === 'midi') hold(page);
    if (way === 'link') toRig();
    var r = A.rig; if (!eng.active && eng.port && r && r.off && r.off(eng.port.name)) eng.stop(true);      // it was switched off: it may come back with another sound
    ahead();
  }
  function hold(on) { if (on === eng.active) return; if (on) eng.start(); else { eng.stop(); if (way === 'link') { hands.newSound(); stay = false; } } }

  // ---- while the page is away: what the keys need to know of the sound
  function need() {
    if (eng.active || yielding() || (eng.keys() && !eng.keysOld()) || !port()) return;
    if (later || (!link.tried && url() && S.get('mw.link', false) === true)) return;   // the app is about to answer: then it knows
    var t = link.lostAt ? REST - (now() - link.lostAt) : 0;
    if (t > 0) { later = setTimeout(review, t + 5); return; }                          // it just closed: it may still be letting go of the MODX
    eng.peek();
  }
  // the LUMI plays the MODX (js/rig.js): read it before the first key
  function ahead() {
    var r = A.rig;
    if (r && r.keysToSynth && r.keysToSynth() && (A.midi.inputsHeard || []).some(function (p) { return /lumi/i.test(p.name); })) need();
  }

  // the sound that is on now (Live sets puts it on a slot): a promise of {name, scene, no: noOf}, null = the MODX did not
  // say. While the MODX Wave page is away it is asked afresh (a third of a second): somebody may have picked another one
  // on the MODX itself
  function soundNow() {
    var head = yielding() || eng.active, till = now() + 2500, X = A.modx;
    if (!head) { if (!port()) return Promise.resolve(null); if (eng.keys()) eng.again(true, 0); eng.peek(); }
    return sounds().catch(function () { /* no list of names: own sounds only */ }).then(function () {
      return new Promise(function (done) {
        (function look() {
          var ok = head ? X.known : eng.keys() && !eng.keysOld(), name = ok ? X.sound : '';
          if (ok || now() > till) done(name ? { name: name, scene: X.scene, no: noOf(name) } : null); else setTimeout(look, 40);
        })();
      });
    });
  }

  function show(on) {
    on = !!on && !document.hidden;
    if (on === page) return;
    page = on; if (on) { since = now(); link.tried = link.up; look(); } else endQuick();
    review();
  }
  var wanted = false;
  function watch(on) { wanted = !!on; show(wanted); }
  document.addEventListener('visibilitychange', function () { show(wanted); });
  A.on('page', review); A.on('rig', review); A.on('midi:state', function () { review(); if (eng.active) plan(0); });
  window.addEventListener('pagehide', function () { link.close(); });
  setTimeout(function () { look(); }, 1200);

  // ---- the face
  function L() { return way === 'link'; }
  var midiAt = 0;      // when MIDI was connected: js/rig.js starts to ask half a second later, until then nothing is missing
  function state() {
    var m = A.midi, r = A.rig; if (!m || !m.ready) midiAt = 0; else if (!midiAt) midiAt = now();
    if (L()) return link.head ? link.head.state : 'reading';
    if (r && r.owner === false) return 'other';
    if (way !== 'midi') return page ? 'looking' : 'off';
    if (!m || !m.supported) return 'unsupported';
    if (!m.ready) return 'connect';
    if (!m.sysexOk) return 'nosysex';
    if (!port()) return (r && r.looking && r.looking()) || now() - midiAt < 900 ? 'looking' : 'none';
    // no answer while js/rig.js is still asking which port the MODX is on: that is not silence yet
    return eng.state === 'off' || (eng.state === 'silent' && r && r.looking && r.looking()) ? 'looking' : eng.state;
  }
  function fresh() { return L() ? !!(link.head && link.head.fresh && link.head.state === 'ready') : way === 'midi' && eng.fresh(); }
  function comparing() { return L() ? !!(link.head && link.head.compare) : hands.comparing(); }
  function canMove() { return fresh() && !comparing(); }
  function parts() {
    if (L()) return link.head ? link.head.parts : [];
    return hands.parts().map(function (p) { return { p: p + 1, name: eng.partName(p), mute: eng.muted(p) }; });
  }
  function ctl(id) { return (L() ? link.by[id] : W.BY[id]) || null; }
  function get(id, p) {
    var c = ctl(id); if (!c) return null;
    if (L()) return link.get(id, c.whole ? 0 : p);
    var v = eng.raw(W.keyOf(c, (p || 1) - 1)); return v < 0 ? null : v - c.bias;
  }
  function targets(sel) {
    if (sel > 0) return [sel];
    var all = parts(), on = all.filter(function (q) { return !q.mute; });
    return (on.length ? on : all).map(function (q) { return q.p; });
  }
  // the one number to show: of a Part, or the middle of every Part that sounds
  function value(id, sel) {
    var c = ctl(id), n = 0, sum = 0; if (!c) return null;
    if (c.whole) return get(id, 0);
    targets(sel).forEach(function (p) { var v = get(id, p); if (v !== null) { sum += v; n++; } });
    return n ? sum / n : null;
  }

  function why() {
    if (L()) {
      var h = link.head; if (!h) return 'One moment';
      return h.compare ? 'This is the sound before. Press Compare again first' : h.state !== 'ready' ? 'The sound is not read yet' : !h.fresh ? 'One moment, still reading' : '';
    }
    return hands.why();
  }
  function grab(ids, sel) {
    endQuick();
    if (!canMove()) { say(why()); return 0; }
    var g = ++pull, ok = L() ? link.grab(g, ids, sel) : hands.grab(g, ids.map(function (i) { return W.BY[i]; }), sel - 1);
    if (!ok) return 0;
    if (L()) off[g] = { at: -1e9, t: 0, list: null };
    return g;
  }
  function by(g, list) {
    if (!L()) { if (hands.by(g, list)) { keepWay(); return true; } return false; }
    // about 60 a second at most, and always the last one
    var o = off[g]; if (!o) return false;
    o.list = list;
    var ms = FRAME - (now() - o.at);
    if (ms <= 0) { o.at = now(); o.list = null; return link.by_(g, list); }
    if (!o.t) o.t = setTimeout(function () { o.t = 0; if (off[g] === o && o.list) { o.at = now(); link.by_(g, o.list); o.list = null; } }, ms);
    return true;
  }
  function drop(g) {
    if (!g) return;
    if (!L()) { hands.drop(g); return; }
    var o = off[g]; if (o) { clearTimeout(o.t); if (o.list) link.by_(g, o.list); delete off[g]; }
    link.drop(g); setTimeout(link.settle, 250);
  }
  // the hands moved something over MIDI: from now on the way stays, until it is undone or stored
  function keepWay() { var s = way === 'midi' && hands.canUndo(); if (s !== stay) { stay = s; if (!s) review(); } }

  // one step of a wheel, an arrow key, + or -: quick ones are one pull
  var quick = null;
  function endQuick() { var q = quick; if (!q) return; quick = null; clearTimeout(q.t); link.drop(q.g); delete off[q.g]; setTimeout(link.settle, 250); }
  function step(id, sel, n) {
    var c = ctl(id); if (!c) return false;
    if (!L()) { var ok = hands.turn(c, sel - 1, n); keepWay(); return ok; }
    if (!quick || quick.id !== id || quick.sel !== sel) {
      endQuick(); if (!canMove()) { say(why()); return false; }
      var lo = 0, hi = 0; (c.whole ? [0] : targets(sel)).forEach(function (p) { var v = get(id, p); if (v !== null) { lo = Math.min(lo, c.min - v); hi = Math.max(hi, c.max - v); } });
      var g = ++pull; if (!link.grab(g, [id], sel)) return false;
      quick = { g: g, id: id, sel: sel, n: 0, lo: lo, hi: hi, t: 0 };
    }
    quick.n = Math.max(quick.lo, Math.min(quick.hi, quick.n + n));
    link.by_(quick.g, [quick.n]);
    clearTimeout(quick.t); quick.t = setTimeout(endQuick, QUICK);
    return true;
  }
  function put(id, sel, v) {
    var c = ctl(id); if (!c) return false;
    if (!L()) { var ok = hands.put(c, sel - 1, v); keepWay(); return ok; }
    endQuick(); if (!canMove()) { say(why()); return false; }
    if (!c.whole && !c.toggle && !(sel > 0)) return step(id, sel, Math.round(v - (value(id, sel) || 0)));
    (c.whole ? [0] : targets(sel)).forEach(function (p) { link.vals.set(id + ':' + p, v); }); tell('vals');
    return link.send({ t: 'set', id: id, part: c.whole ? 0 : sel, v: v });
  }
  function act(own, msg) { endQuick(); if (L()) return msg ? link.send(msg) : false; var ok = own(); keepWay(); return ok; }

  var hint = null;
  function say(text, bad) { hint = { text: text, bad: !!bad, at: now() }; tell('note'); }
  function note() {
    var l = [hint, L() ? link.note : eng.note, L() ? null : hands.hint].filter(Boolean);
    return l.sort(function (a, b) { return b.at - a.at; })[0] || null;
  }

  // ---- another sound: into the whole MODX, or into one Part. What would be lost needs a second tap within 8 seconds.
  var ask = null, sure = 0;
  function asked() { var a = L() ? link.ask : ask; return a && now() - a.at < SURE ? { no: a.no, part: a.part, why: a.why } : null; }
  function load(no, part) {
    part = part || 0; endQuick();
    var a = asked(), again = !!a && a.no === no && a.part === part, next = way === 'midi' && !part && eng.browsing();   // next: a sound was picked a moment ago
    if (!next && !canMove()) { say(why()); return false; }
    if (L()) { if (again) link.ask = null; return link.send(again ? { t: 'load', no: no, part: part, sure: true } : { t: 'load', no: no, part: part }); }
    if (!W.canLoad(no, part - 1)) return false;
    var name = nameOf(no), q = '';
    if (next) q = ''; else if (part) { if (eng.exists(part - 1) && (sure !== part || hands.shaped(part - 1))) q = 'This replaces Part ' + part + '. Tap again'; }
    else if (numberOf(eng.name()) <= 0) q = 'This sound may not be stored. Tap again to replace it';
    else if (hands.unsaved()) q = 'Your changes would be lost. Tap again to load';
    if (q && !again) { ask = { no: no, part: part, why: q, at: now() }; say(q, true); tell('ask'); return 'ask'; }
    ask = null; tell('ask');
    if (part) { sure = part; hands.partsChanged = true; } else sure = 0;
    say(part ? 'Putting ' + name + ' into Part ' + part : 'Loading ' + name);
    return eng.load(no, name, part - 1);
  }
  // the factory sounds, in the MODX's own order (data/modx-performances.json, fetched once)
  var book = null, asking = null, byName = null;
  function bare(n) { return '~' + String(n).replace(/[^A-Za-z0-9]/g, '').toLowerCase(); }
  function sounds() {
    if (!asking) asking = fetch('data/modx-performances.json').then(function (r) { return r.json(); }).then(function (d) {
      var kinds = [], list = [], runs = d.kinds || [], at = 0, end = runs.length ? runs[0][0] : Infinity, b, i, k;
      for (b = 0; d.banks[b]; b++) for (i = 0; i < d.banks[b].length; i++) {
        while (list.length >= end) end += (runs[++at] || [Infinity])[0];
        k = runs[at] || [0, '', '']; if (kinds.indexOf(k[1]) < 0) kinds.push(k[1]);
        list.push({ no: b * 128 + i + 1, name: d.banks[b][i], kind: k[1], sub: k[2] });
      }
      byName = new Map(); list.forEach(function (s) { [s.name, bare(s.name)].forEach(function (n) { if (!byName.has(n)) byName.set(n, s.no); }); });
      book = { kinds: kinds, list: list };
      tell('head'); return book;
    }, function (e) { asking = null; throw e; });
    return asking;
  }
  // the factory number behind a name: 0 = none (an own sound), -1 = the list is not here yet
  function numberOf(name) { return byName ? byName.get(name) || byName.get(bare(name)) || 0 : -1; }
  // the number of a sound, also of an own one soundLAB has seen loaded (own() has its name); 0 = not known
  function noOf(name) { var n = numberOf(name), m = own(); if (n <= 0) { n = 0; Object.keys(m).forEach(function (k) { if (m[k] === name) n = +k; }); } return n; }
  function nameOf(no) { return no >= W.OWN ? own()[no] || 'Slot ' + ((no - W.OWN) % 128 + 1) : book && book.list[no - 1] ? book.list[no - 1].name : 'sound ' + no; }

  // ---- what only soundLAB's own way knows: the shapes the Scenes remember, the plain waves of a Part, the knobs' names
  function E1() { return way === 'midi' && eng.state === 'ready' ? eng : null; }
  // Scene n: the middle of what its sounding Parts have there for a setting; null = it keeps none (or not known yet)
  function sceneValue(n, id) {
    var e = E1(), c = W.BY[id], o = c && !c.whole ? W.FROM_PART.indexOf(c.off) : -1, s = n - 1, sum = 0, k = 0; if (!e || o < 0) return null;
    if (e.raw(W.sceneKey(s, id === 'attack' || id === 'decay' || id === 'sustain' || id === 'release' ? 8 : 7)) !== 1) return null;
    hands.parts().forEach(function (p) { var v = e.raw(W.scenePartKey(s, p, o)); if (v >= 0 && e.raw(W.scenePartKey(s, p, 0)) !== 1) { sum += v - c.bias; k++; } });
    return k ? sum / k : null;
  }
  // the raw wave in Part p: 1 = known, 0 = still asking, -1 = none to swap (FM or drums)
  function waves(p) { var e = E1(); if (!e) return 0; e.wantWaves(p - 1); return e.wavesOf(p - 1); }
  // the wave number every Element of the Part plays, 0 = its own mixture
  function waveNow(p) {
    var e = E1(), l = e ? hands.elements(p - 1) : [], no = l.length ? e.raw(W.elemKey(l[0], p - 1, 3)) : 0;
    return l.every(function (q) { return e.raw(W.elemKey(q, p - 1, 3)) === no && e.raw(W.elemKey(q, p - 1, 1)) === 0; }) ? no : 0;
  }
  // what the Performance calls knob n (Assign 1-8) of the whole sound (p = 0) or of a Part
  function knobName(n, p) {
    var e = E1(); if (!e) return '';
    if (p) e.wantKnobNames(p - 1);
    return e.text((p ? 0x370000 | (p - 1) << 8 : 0x305000) | (n - 1) * 16, 16);
  }

  // ---- for the LUMI (js/midihub.js): the Parts the MODX's own keys play, 'all' = a MODX whose sound is not known yet,
  // null = no MODX. Another Scene: what was known goes on until the new Scene is read
  function keyParts() {
    if (yielding()) {
      if (!link.head || link.head.state !== 'ready' || !link.head.fresh) return 'all';
      return link.head.parts.filter(function (q) { return q.p <= 8 && link.get('keyboard', q.p) === 1; }).map(function (q) { return q.p; });
    }
    need();
    if (!known()) return modxOut() ? 'all' : null;
    return hands.parts().filter(function (p) { return p < 8 && eng.raw(W.partKey(p, W.KEYB)) === 1; }).map(function (p) { return p + 1; });
  }
  // soundLAB has read itself what the keys play, and it is still the sound on that port (also while the page is away)
  function known() { var p = eng.keys() ? port() : null; return !!p && p.id === eng.port.id; }
  // the Parts the keys play and that are awake, the lowest first: [{p, from, to}]; null = not known
  function spans() {
    var l = keyParts(); if (!Array.isArray(l)) return null;
    return parts().filter(function (q) { return l.indexOf(q.p) >= 0 && !q.mute; }).map(function (q) { return { p: q.p, from: get('fromNote', q.p), to: get('toNote', q.p) }; }).filter(function (q) { return q.from !== null && q.to !== null; });
  }
  // the Parts that sound when a key plays note n (from above to = the two outer ends); l = spans(), for who asks often
  function partsOf(n, l) {
    l = l || spans();
    return l && l.filter(function (q) { return q.from <= q.to ? n >= q.from && n <= q.to : n >= q.from || n <= q.to; }).map(function (q) { return q.p; });
  }
  // a Part's own bend range in half steps (not in the app's link: then the MODX's usual 2)
  function bendRange(p) {
    if (yielding() || !known()) return null;
    var up = eng.raw(W.partKey(p - 1, 32)), down = eng.raw(W.partKey(p - 1, 33)), rx = eng.raw(W.partKey(p - 1, 64));
    return up < 16 || up > 88 || down < 16 || down > 88 ? null : { up: up - 64, down: down - 64, on: rx < 0 || (rx & 64) !== 0 };
  }
  // ... put back as the sound had it. false = soundLAB may not, or does not know the sound (now)
  function bendBack(p, r) { return !yielding() && known() && eng.bendBack(p - 1, r.up, r.down); }

  A.modx = {
    watch: watch, get via() { return way; }, state: state, yielding: yielding, waiting: function () { return stay && link.up; },
    // his own changes are still open when the app appears: he says when it takes over
    useLink: function () { stay = false; review(); },
    get progress() { return L() ? null : eng.progress; }, fresh: fresh,
    // the sound was read and is still the one: what is shown stays while it is read again
    get known() { return L() ? !!(link.head && link.head.sound && link.head.parts.length) && (link.head.state === 'ready' || link.head.state === 'reading') : way === 'midi' && eng.known; },
    canMove: canMove, comparing: comparing, why: why,
    get sound() { return L() ? (link.head && link.head.sound) || '' : eng.name(); },
    get scene() { return L() ? (link.head && link.head.scene) || 0 : eng.scene() + 1; },
    get undo() { return L() ? !!(link.head && link.head.undo) : hands.canUndo(); },
    get unsaved() { return L() ? !!(link.head && link.head.unsaved) : hands.unsaved(); },
    get port() { return eng.port ? eng.port.name : ''; }, get app() { return link.app || 'MODX Wave'; },
    parts: parts, ctl: ctl, controls: function () { return L() ? link.controls : W.LIST; }, get: get, value: value, targets: targets,
    grab: grab, by: by, drop: drop, step: step, put: put, say: say, note: note,
    back: function (id, sel) { return act(function () { return hands.putBack(W.BY[id], sel - 1); }, { t: 'back', id: id, part: ctl(id) && ctl(id).whole ? 0 : sel }); },
    mute: function (p, on) { return act(function () { return hands.mute(p - 1, on); }, { t: 'mute', part: p, on: !!on }); },
    pickScene: function (n) { return act(function () { return hands.scene(n - 1); }, { t: 'scene', n: n }); },
    undoOne: function () { return act(hands.undo, { t: 'undo' }); },
    undoAll: function () { return act(hands.undoAll, { t: 'undo', all: true }); },
    compare: function () { return act(hands.compare, { t: 'compare' }); },
    again: function () { return act(function () { eng.again(true, 0); return true; }, { t: 'again' }); },
    load: load, asked: asked, sounds: sounds, soundNow: soundNow, nameOf: nameOf, numberOf: numberOf, noOf: noOf, own: own,
    // what only soundLAB's own way can do (not in the app's link, version 1)
    can: function (what) { return !L() && way === 'midi' && { keep: 1, waves: 1, names: 1, scenes: 1, takeOut: 1 }[what] === 1; },
    wantScenes: function () { var e = E1(); if (e) e.wantScenes(); }, sceneValue: sceneValue, waves: waves, waveNow: waveNow, knobName: knobName,
    putWave: function (p, no) { return act(function () { return no ? hands.putWave(p - 1, no) : hands.ownWave(p - 1); }, null); },
    keep: function (n) { return act(function () { return hands.keepScene(n - 1); }, null); },
    takeOut: function (p) { return act(function () { return hands.takeOut(p - 1); }, null); },
    keyParts: keyParts, bendRange: bendRange, bendBack: bendBack, spans: spans, partsOf: partsOf,
    wire: { engine: eng, hands: hands, link: link, review: review }        // (suites)
  };
})();
