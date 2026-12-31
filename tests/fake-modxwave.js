/* A STAND-IN FOR THE MODX WAVE APP, for the browser suites: the Windows program that keeps the MODX's sound and lets
 * soundLAB show and move it over ws://127.0.0.1:4597 (its rules, version 1: docs/MODX-WAVE.md "The link"). This one
 * answers the way that app says it does, on a free port, with a made-up sound of three Parts; no MODX is behind it.
 *   const app = require('./fake-modxwave').make();
 *   await app.start();                    // app.url for the page: window.__modxLinkUrl = app.url (an init script)
 *   app.linked()                          // a page that keeps its promise (yield: true) is there: only then this app
 *                                         // stays awake beside soundLAB
 *   app.s                                 // its state {state, fresh, sound, scene, compare, unsaved, parts}; app.val('cutoff', 1)
 *   app.head({ state: 'silent' })         // something changed: told to every page
 *   app.turn('cutoff', 1, 20)             // changed in the app or on the MODX itself
 *   app.got('pull')                       // what the pages sent, by type: [{m, at, n, client}]; app.clear()
 *   app.end(g, why)                       // it takes a pull away from the page
 *   await app.stop() / app.start(port)    // the app is closed / opened again
 *   make({ late: 1800 })                  // its hello comes that much later (a busy computer); make({ reading: 60 }) = how long a read takes
 * Differences to soundLAB's own list, on purpose: it has one setting the page does not know, and its Reverb ends at 100:
 * a page that copied the list instead of using this one is caught.
 */
const { make: server } = require('./fake-controller-link');
const W = require('../js/modx-wire');

function make(o) {
  o = o || {};
  const pages = new Map(), s = { state: 'ready', fresh: true, sound: 'App Sound', scene: 1, compare: false, unsaved: false, parts: [{ p: 1, name: 'Warm Pad', mute: false }, { p: 2, name: 'Soft Keys', mute: false }, { p: 3, name: 'Glass Bells', mute: false }] };
  const controls = W.LIST.map(c => ({ id: c.id, name: c.name, min: c.min, max: c.id === 'reverb' ? 100 : c.max, whole: !!c.whole, toggle: !!c.toggle })).concat([{ id: 'newThing', name: 'New Thing', min: 0, max: 9, whole: true, toggle: false }]);
  const by = new Map(controls.map(c => [c.id, c])), vals = new Map(), undo = [], pulls = new Map(); let start = new Map(), ask = null, pack = null;
  const key = (id, p) => id + ':' + p, clamp = (c, v) => Math.max(c.min, Math.min(c.max, v));
  function fill() {
    vals.clear(); undo.length = 0; pulls.clear(); s.compare = false; s.unsaved = false; s.scene = 1;
    controls.forEach(c => (c.whole ? [0] : s.parts.map(q => q.p)).forEach(p => vals.set(key(c.id, p), c.toggle ? 0 : c.min < 0 ? 0 : Math.min(c.max, 50))));
    [[1, 90, -24, 0, 54], [2, 102, 0, 55, 127], [3, 70, 26, 72, 127]].forEach(q => { if (vals.has(key('volume', q[0]))) { vals.set(key('volume', q[0]), q[1]); vals.set(key('pan', q[0]), q[2]); vals.set(key('fromNote', q[0]), q[3]); vals.set(key('toNote', q[0]), q[4]); vals.set(key('keyboard', q[0]), 1); } });
    start = new Map(vals);
  }
  const headOf = () => ({ t: 'head', state: s.state, fresh: s.fresh, sound: s.sound, scene: s.scene, undo: undo.length > 0, compare: s.compare, unsaved: s.unsaved, parts: s.parts });
  const all = () => ({ t: 'vals', v: Array.from(vals, q => { const i = q[0].lastIndexOf(':'); return [q[0].slice(0, i), +q[0].slice(i + 1), q[1]]; }) });
  const tellAll = m => h.send(m);
  // changed values go out together, about 30 ms later, like the app's own timer
  let changed = new Map(), timer = 0;
  function put(id, p, v) { const c = by.get(id); v = clamp(c, v); if (vals.get(key(id, p)) === v) return; vals.set(key(id, p), v); changed.set(key(id, p), [id, p, v]); if (!timer) timer = setTimeout(() => { timer = 0; if (s.fresh) tellAll({ t: 'vals', v: Array.from(changed.values()) }); changed = new Map(); }, 30); }
  const targets = p => p > 0 ? [p] : s.parts.filter(q => !q.mute).map(q => q.p);
  const step = () => { undo.push(new Map(vals)); s.unsaved = true; tellAll(headOf()); };
  const why = () => s.compare ? 'Press Compare again first' : s.state !== 'ready' || !s.fresh ? 'The sound is not read yet' : '';

  function load(no, part, name) {
    if (part) { const q = s.parts.find(x => x.p === part), row = { p: part, name: name || 'Sound ' + no, mute: false }; if (q) Object.assign(q, row); else { s.parts.push(row); s.parts.sort((a, b) => a.p - b.p); } controls.forEach(c => { if (!c.whole) vals.set(key(c.id, part), c.min < 0 ? 0 : 50); }); s.unsaved = true; }
    else { s.sound = name || 'Sound ' + no; s.parts = [{ p: 1, name: 'Main ' + no, mute: false }]; fill(); }
    start = new Map(vals); tellAll(headOf()); tellAll(all());
  }
  function onMessage(m, id, send) {
    if (!m || typeof m.t !== 'string') return;
    const no = q => send({ t: 'no', a: m.t, why: q });
    if (m.t === 'hello') {
      if (m.v !== 1) { no('This page is too new for this app'); return; }
      const hi = () => { pages.set(id, m.yield === true); send({ t: 'hello', v: 1, app: 'MODX Wave', controls }); send(headOf()); if (s.fresh) send(all()); };
      if (o.late) setTimeout(hi, o.late); else hi(); return;
    }
    if (!pages.has(id)) return;
    if (m.t === 'ping') { send({ t: 'pong' }); return; }
    if (m.t === 'again') { s.fresh = false; s.state = 'reading'; tellAll(headOf()); setTimeout(() => { s.fresh = true; s.state = 'ready'; tellAll(headOf()); tellAll(all()); }, o.reading || 60); return; }
    if (m.t === 'compare') { if (!undo.length && !s.compare) { no('Nothing changed yet'); return; } if (!s.compare) { pack = new Map(vals); start.forEach((v, k) => { const i = k.lastIndexOf(':'); put(k.slice(0, i), +k.slice(i + 1), v); }); } else pack.forEach((v, k) => { const i = k.lastIndexOf(':'); put(k.slice(0, i), +k.slice(i + 1), v); }); s.compare = !s.compare; tellAll(headOf()); return; }
    if (m.t === 'drop') { if (pulls.delete(id + '/' + m.g)) return; return; }
    if (m.t === 'pull') { const g = pulls.get(id + '/' + m.g); if (!g) return; g.ids.forEach((c, i) => g.from[i].forEach(q => put(c, q[0], q[1] + Math.round(m.by[i] || 0)))); return; }
    if (why()) { no(why()); return; }
    if (m.t === 'grab') {
      if (typeof m.g !== 'number' || !Array.isArray(m.ids) || !m.ids.length || m.ids.length > 3 || m.ids.some(q => !by.has(q))) return;
      step(); pulls.set(id + '/' + m.g, { ids: m.ids, from: m.ids.map(c => (by.get(c).whole ? [0] : targets(m.part)).map(p => [p, vals.get(key(c, p))])) }); return;
    }
    if (m.t === 'set') { const c = by.get(m.id); if (!c || (m.part === 0 && !c.whole && !c.toggle)) { no('That needs a Part'); return; } step(); (c.whole ? [0] : targets(m.part)).forEach(p => put(m.id, p, m.v)); return; }
    if (m.t === 'back') { const c = by.get(m.id); if (!c) return; step(); (c.whole ? [0] : targets(m.part)).forEach(p => put(m.id, p, start.get(key(m.id, p)))); return; }
    if (m.t === 'mute') { const q = s.parts.find(x => x.p === m.part); if (!q || typeof m.on !== 'boolean') return; q.mute = m.on; step(); return; }
    if (m.t === 'scene') { if (!(m.n >= 1 && m.n <= 8)) return; s.scene = m.n; pulls.forEach((g, k) => { h.send({ t: 'drop', g: +k.split('/')[1], why: 'Another Scene' }); }); pulls.clear(); tellAll(headOf()); return; }
    if (m.t === 'undo') { if (!undo.length) { no('Nothing to undo'); return; } const was = m.all ? undo[0] : undo[undo.length - 1]; undo.length = m.all ? 0 : undo.length - 1; was.forEach((v, k) => { const i = k.lastIndexOf(':'); put(k.slice(0, i), +k.slice(i + 1), v); }); s.unsaved = undo.length > 0; tellAll(headOf()); return; }
    if (m.t === 'load') {
      const own = m.no >= 104096 && m.no <= 104735; if ((!own && !(m.no >= 1 && m.no <= 2227)) || (own && m.part)) { no('That sound can not be loaded there'); return; }
      const q = m.part ? (s.parts.some(x => x.p === m.part) ? 'This replaces Part ' + m.part : '') : undo.length ? 'Your changes would be lost' : '', sure = m.sure === true && ask && ask.no === m.no && ask.part === m.part && Date.now() - ask.at < 8000;
      if (m.sure && !sure) return;
      if (q && !sure) { ask = { no: m.no, part: m.part, at: Date.now() }; send({ t: 'ask', no: m.no, part: m.part, why: q }); return; }
      ask = null; load(m.no, m.part); send({ t: 'note', text: 'Loaded Sound ' + m.no, bad: false });
    }
  }
  const h = server({ hello: false, onMessage, onGone: id => { pages.delete(id); } });
  h.s = s; h.controls = controls; h.val = (id, p) => vals.get(key(id, by.get(id).whole ? 0 : p)); h.linked = () => Array.from(pages.values()).some(Boolean); h.pages = pages;
  h.head = q => { Object.assign(s, q); tellAll(headOf()); };
  h.turn = (id, p, v) => put(id, p, v);
  h.end = (g, q) => { pulls.clear(); tellAll({ t: 'drop', g, why: q }); };
  h.steps = () => undo.length;
  h.base = () => { start = new Map(vals); changed = new Map(); undo.length = 0; };      // the values as they are now = the sound as it came
  fill();
  return h;
}
module.exports = { make };
