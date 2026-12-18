/* soundLAB - CHARTS ON GITHUB (2.5.6): the song chords soundLAB remembers (np.chordmap), the
 * fingerings changed in the song tutorial (sgt.fing), the Keys charts (cc.charts) and (2.6.1) My library
 * on Play > Songs (sg.lib: saved tabs, kept scores and sheet music read by js/sheetlab.js) are kept in
 * ONE file, soundlab-charts.json, in the owner's PRIVATE GitHub repo, so every device that has
 * the key shows the same charts. Not a page: a part of Settings > Backup (#set-sync).
 *
 * How it works, in plain steps:
 *   1. The owner makes the repo and a fine-grained key that can only read and write that repo
 *      (Contents: read and write) and pastes the key once per device. The key is kept in this
 *      browser only, OUTSIDE the guitarlab.* keys, so Export settings never writes it into a file.
 *   2. Sync = read the file, merge, write the merge here, write it back if it changed. A merge
 *      looks at each song / chart / fingering on its own against what both sides had at the last
 *      sync (a small list of fingerprints, gh.base): changed on one side = that side wins; changed
 *      on both = the newer song chords (u), for charts and fingerings this device; removed on one
 *      side and unchanged on the other = removed.
 *   3. When: at start, when soundLAB comes back on screen, 8 s after a change here (checked every
 *      10 s), and every 3 minutes while it is open. One sync at a time; a write that lost a race
 *      (the file changed meanwhile) syncs again once.
 * GitHub's API answers browsers (CORS), so no helper is needed. Nothing is sent without a key.
 * Hook App.chartSync {state, setKey, setRepo, sync, forget}. Suite chartsync.
 */
(function () {
  'use strict';
  var App = typeof window !== 'undefined' ? window.App : null;
  var KEY = 'soundlab.gh.token', REPO = 'soundlab.gh.repo', BASE = 'soundlab.gh.base', LAST = 'soundlab.gh.last';
  var FILE = 'soundlab-charts.json', API = 'https://api.github.com';
  var CHECK_MS = 10000, QUIET_MS = 8000, PULL_MS = 180000;
  var FIELDS = ['chordmap', 'charts', 'fing', 'songs', 'tutor', 'keep', 'names'];
  // tutor / keep / names = the song tutorial's saved song files, ticked songs, own part names (2.6.x)
  var STORE = { chordmap: 'np.chordmap', charts: 'cc.charts', fing: 'sgt.fing', songs: 'sg.lib', tutor: 'sgt.songs', keep: 'sgt.keep', names: 'sgt.names' };
  var LIST = { charts: true, songs: true };   // arrays of {id, ...}; the rest are maps

  // ---------------------------------------------------------------- the merge (no DOM)
  function fp(v) {   // a fingerprint of one item (FNV-1a over its JSON)
    var s = JSON.stringify(v === undefined ? null : v), h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h.toString(36) + '.' + s.length.toString(36);
  }
  function asMap(field, v) {
    if (LIST[field]) {
      var m = {}, order = [];
      (Array.isArray(v) ? v : []).forEach(function (c) { if (c && typeof c.id === 'string' && !m[c.id]) { m[c.id] = c; order.push(c.id); } });
      return { m: m, order: order };
    }
    var o = v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    return { m: o, order: Object.keys(o) };
  }
  function prints(doc) {
    var out = {};
    FIELDS.forEach(function (f) { var a = asMap(f, doc[f]), p = {}; a.order.forEach(function (id) { p[id] = fp(a.m[id]); }); out[f] = p; });
    return out;
  }
  // local, remote: {chordmap, charts, fing}; base: prints at the last sync (or {})
  function merge(local, remote, base) {
    var out = {};
    base = base || {};
    FIELDS.forEach(function (f) {
      var L = asMap(f, local[f]), R = asMap(f, remote[f]), B = base[f] || {}, m = {}, order = [];
      var ids = L.order.concat(R.order.filter(function (id) { return !(id in L.m); }));
      ids.forEach(function (id) {
        var l = L.m[id], r = R.m[id], hl = l === undefined ? null : fp(l), hr = r === undefined ? null : fp(r), hb = B[id] || null, v;
        if (l !== undefined && r !== undefined) {
          if (hl === hr || hr === hb) v = l;
          else if (hl === hb) v = r;
          else v = (f === 'chordmap' || f === 'tutor') && ((r && r.u) || 0) > ((l && l.u) || 0) ? r : l;   // changed on both sides
        } else if (l !== undefined) v = hb && hl === hb ? undefined : l;   // gone there, untouched here = gone
        else v = hb && hr === hb ? undefined : r;                          // gone here, untouched there = gone
        if (v !== undefined) { m[id] = v; order.push(id); }
      });
      out[f] = LIST[f] ? order.map(function (id) { return m[id]; }) : m;
    });
    return out;
  }
  var pure = { merge: merge, prints: prints, fp: fp };
  if (typeof module !== 'undefined' && module.exports) { module.exports = pure; return; }
  if (!App) return;

  // ---------------------------------------------------------------- talking to GitHub
  var ls = window.localStorage;
  function get(k) { try { return ls.getItem(k); } catch (e) { return null; } }
  function put(k, v) { try { if (v == null) ls.removeItem(k); else ls.setItem(k, v); } catch (e) { /* full or blocked */ } }
  var st = { busy: false, again: false, msg: '', ok: null, lastSig: '', changedAt: 0, login: '' };
  function token() { return (get(KEY) || '').trim(); }
  function repo() { return (get(REPO) || '').trim(); }
  function b64enc(s) { var b = new TextEncoder().encode(s), out = ''; for (var i = 0; i < b.length; i += 0x8000) out += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(out); }
  function b64dec(s) { var bin = atob(String(s || '').replace(/\s/g, '')), b = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i); return new TextDecoder().decode(b); }
  function gh(path, opts) {
    opts = opts || {};
    return fetch(API + path, {
      method: opts.method || 'GET', cache: 'no-store',
      headers: Object.assign({ Authorization: 'Bearer ' + token(), Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, opts.body ? { 'Content-Type': 'application/json' } : {}),
      body: opts.body ? JSON.stringify(opts.body) : undefined
    });
  }
  function why(r) {
    if (r.status === 401) return 'GitHub did not take the key (wrong or expired). Paste a new one.';
    if (r.status === 403) return 'The key cannot write to ' + repo() + '. It needs Contents: Read and write on that repo.';
    if (r.status === 404) return 'GitHub cannot find ' + repo() + ' with this key. Check the repo name, and that the key has that repo.';
    return 'GitHub answered ' + r.status + '.';
  }
  // the file now: {doc, sha} (doc null + sha null = no file yet)
  function pull() {
    return gh('/repos/' + repo() + '/contents/' + FILE).then(function (r) {
      if (r.status === 404) {
        // no file, or no repo: ask for the repo to tell them apart
        return gh('/repos/' + repo()).then(function (rr) { if (!rr.ok) throw new Error(why(rr)); return { doc: null, sha: null }; });
      }
      if (!r.ok) throw new Error(why(r));
      return r.json().then(function (j) {
        if (j.content && j.encoding === 'base64') return { doc: JSON.parse(b64dec(j.content)), sha: j.sha };
        // over 1 MB: the contents answer has no content; read the blob
        return gh('/repos/' + repo() + '/git/blobs/' + j.sha).then(function (b) {
          if (!b.ok) throw new Error(why(b));
          return b.json().then(function (bj) { return { doc: JSON.parse(b64dec(bj.content)), sha: j.sha }; });
        });
      });
    });
  }
  function local() {
    var d = {};
    FIELDS.forEach(function (f) { d[f] = App.store.get(STORE[f], LIST[f] ? [] : {}); });
    return d;
  }
  function sigOf(d) { return fp(d); }
  function write(d) {
    FIELDS.forEach(function (f) { try { App.store.set(STORE[f], d[f]); } catch (e) { /* storage full: keep what is here */ } });
  }

  function sync(reason) {
    if (!token() || !repo()) return Promise.resolve(false);
    if (st.busy) { st.again = true; return Promise.resolve(false); }
    st.busy = true; st.msg = 'Syncing…'; paint();
    var tries = 0;
    function round() {
      tries++;
      return pull().then(function (rem) {
        var here = local(), base = null;
        try { base = JSON.parse(get(BASE) || 'null'); } catch (e) { base = null; }
        var there = rem.doc && typeof rem.doc === 'object' ? rem.doc : {};
        var m = merge(here, there, base || {});
        var mSig = sigOf(m), hereSig = sigOf(here), thereSig = sigOf(FIELDS.reduce(function (o, f) { o[f] = there[f] || (LIST[f] ? [] : {}); return o; }, {}));
        if (mSig !== hereSig) { write(m); App.emit('charts:synced', { from: 'github' }); }
        if (rem.sha && mSig === thereSig) return { m: m, wrote: false };
        var body = { message: 'soundLAB charts (' + (reason || 'sync') + ')', content: b64enc(JSON.stringify(FIELDS.reduce(function (o, f) { o[f] = m[f]; return o; }, { v: 1, app: 'soundLAB', u: Date.now() }))) };
        if (rem.sha) body.sha = rem.sha;
        return gh('/repos/' + repo() + '/contents/' + FILE, { method: 'PUT', body: body }).then(function (r) {
          if ((r.status === 409 || r.status === 422) && tries < 2) return round();   // the file moved on meanwhile
          if (!r.ok) throw new Error(why(r));
          return { m: m, wrote: true };
        });
      });
    }
    return round().then(function (res) {
      if (!res) return true;
      put(BASE, JSON.stringify(prints(res.m)));
      st.lastSig = sigOf(local()); st.ok = true; put(LAST, String(Date.now()));
      st.msg = ''; return true;
    }, function (e) {
      st.ok = false; st.msg = e && e.message ? e.message : 'Could not reach GitHub.';
      if (/Failed to fetch|NetworkError|Load failed/i.test(st.msg)) st.msg = 'Could not reach GitHub (offline?). It tries again later.';
      return false;
    }).then(function (v) {
      st.busy = false; paint();
      if (st.again) { st.again = false; setTimeout(function () { sync('again'); }, 200); }
      return v;
    });
  }

  // ---------------------------------------------------------------- the Settings > Backup part
  var ui = null;
  function ago(ms) { var s = Math.round((Date.now() - ms) / 1000); return s < 60 ? 'just now' : s < 3600 ? Math.round(s / 60) + ' min ago' : s < 86400 ? Math.round(s / 3600) + ' h ago' : new Date(ms).toLocaleDateString(); }
  function mount(el) {
    if (!el || ui) return;
    el.innerHTML =
      '<div class="ctl-label">Charts on GitHub</div>' +
      '<div class="muted small">Song chords, your fingerings, Keys charts and My library (Play &gt; Songs) are saved in your private GitHub repo, so every device shows the same. Paste the key once on each device.</div>' +
      '<div class="row tight" style="margin-top:10px">' +
        '<input type="text" id="set-sync-repo" placeholder="you/soundlab-charts" autocomplete="off" spellcheck="false" style="min-width:200px" aria-label="Repo">' +
        '<input type="password" id="set-sync-key" placeholder="Paste the GitHub key" autocomplete="off" spellcheck="false" style="min-width:220px" aria-label="GitHub key">' +
        '<button type="button" class="btn sm primary" id="set-sync-go">Save + sync</button>' +
        '<button type="button" class="btn sm" id="set-sync-now">Sync now</button>' +
        '<button type="button" class="btn sm" id="set-sync-off">Forget the key</button>' +
      '</div>' +
      '<div class="small" id="set-sync-msg" role="status" style="margin-top:6px"></div>';
    ui = { repo: el.querySelector('#set-sync-repo'), key: el.querySelector('#set-sync-key'), go: el.querySelector('#set-sync-go'), now: el.querySelector('#set-sync-now'), off: el.querySelector('#set-sync-off'), msg: el.querySelector('#set-sync-msg') };
    ui.repo.value = repo() || 'mreindl118-boop/soundlab-charts';
    ui.go.addEventListener('click', function () {
      var r = ui.repo.value.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/+$/, '');
      if (!/^[\w.-]+\/[\w.-]+$/.test(r)) { st.ok = false; st.msg = 'Type the repo as owner/name, like mreindl118-boop/soundlab-charts.'; paint(); return; }
      put(REPO, r);
      if (ui.key.value.trim()) put(KEY, ui.key.value.trim());
      ui.key.value = '';
      put(BASE, null);
      sync('first');
    });
    ui.now.addEventListener('click', function () { sync('by hand'); });
    ui.off.addEventListener('click', function () { forget(); });
    paint();
  }
  function forget() { put(KEY, null); put(BASE, null); put(LAST, null); st.ok = null; st.msg = 'Key removed from this device. Charts stay here and on GitHub.'; paint(); }
  function paint() {
    if (!ui) return;
    var has = !!token();
    ui.now.hidden = !has; ui.off.hidden = !has;
    ui.key.placeholder = has ? 'Key saved (paste a new one to replace it)' : 'Paste the GitHub key';
    var last = +get(LAST) || 0, t = st.msg || (has ? (last ? 'Synced ' + ago(last) + ' with ' + repo() + '.' : 'Not synced yet.') : 'Not set up on this device. Charts are only on this device.');
    ui.msg.textContent = t;
    ui.msg.style.color = st.ok === false ? 'var(--warn)' : '';
  }

  // ---------------------------------------------------------------- when
  function changed() { return sigOf(local()) !== st.lastSig; }
  function wire() {
    st.lastSig = get(LAST) ? sigOf(local()) : '';
    setInterval(function () {
      if (!token() || st.busy) return;
      if (changed()) {
        if (!st.changedAt) st.changedAt = Date.now();
        else if (Date.now() - st.changedAt >= QUIET_MS) { st.changedAt = 0; sync('changed'); }
      } else st.changedAt = 0;
    }, CHECK_MS);
    setInterval(function () { if (token() && !document.hidden) sync('check'); }, PULL_MS);
    document.addEventListener('visibilitychange', function () { if (!document.hidden && token()) sync('back'); });
    if (token()) setTimeout(function () { sync('start'); }, 1500);
    App.on('page', function () { paint(); });
  }
  App.chartSync = {
    mount: mount, sync: sync, forget: forget,
    setKey: function (k) { put(KEY, k ? String(k).trim() : null); paint(); }, setRepo: function (r) { put(REPO, r); paint(); },
    state: function () { return { has: !!token(), repo: repo(), busy: st.busy, ok: st.ok, msg: st.msg, last: +get(LAST) || 0 }; }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
})();
