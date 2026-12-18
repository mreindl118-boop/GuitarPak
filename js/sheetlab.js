/* soundLAB - SHEET MUSIC (SheetLab, 2.6.1): a PDF or a photo of printed sheet music -> MIDI + MusicXML,
 * read on this device. NOT a page: Play > Songs' "Open a score" card takes the file (js/songs.js) and
 * routes the result like any MIDI file (Play on synth / Practice / Open as tab / Keep in my songs).
 * This file only drives the engine: js/omr/worker.js (the homr port in js/omr/, AGPL-3.0, see
 * docs/SHEETLAB.md), pdf.js for PDFs, and the one-time engine download (asked first, ~107 MB).
 *
 * App.sheetLab {kindOf(file) 'pdf'|'image'|'', blocked() reason|'', check() -> {state, bytes, note},
 *   download(onProgress) -> bool, read(files, onProgress) -> {title, midi, musicxml, summary}, stop()}
 * onProgress(text, fraction 0..1). A stopped read rejects with an AbortError (e.name). Options are the
 * app's: tempo = met.bpm, piano, no transpose, two-page spreads split, low-res scans enhanced, 300 dpi.
 * Nothing is downloaded and no worker starts until a scan or the download is asked for.
 * Suite sheetlab (tests/sheetlab.test.js); engine suites omr-*.
 */
(function () {
  'use strict';
  var App = window.App;
  if (!App) return;

  // pdf.js (Apache-2.0): pinned files with the npm tarball's bytes / sha256 (= what jsDelivr serves)
  var PDFJS = {
    base: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/legacy/build/',
    files: {
      'pdf.min.mjs': { bytes: 398237, sha256: '44ec6f011027ee77791386b66c14876a5fc29e20bf0433c07c6726fff7212b72' },
      'pdf.worker.min.mjs': { bytes: 1417586, sha256: 'bd88805178a26c729db8c0107a5b630cb900ec070f4d8c7529a3e45530afd41d' }
    },
    cache: 'soundlab-omr-pdfjs-v1'
  };
  // a first run before anything was cached: models/omr/manifest.json + the runtime (OMR.runtime.RUNTIME_FILES)
  var ESTIMATE = 77173856 + 28226255 + 398237 + 1417586;
  var MAX_PIXELS = 16000000;            // a page canvas never exceeds this (iOS Safari: 16,777,216)
  var WATCHDOG_MS = 240000;             // no word from a working worker this long (app visible) = it died
  var IMG_RE = /\.(png|jpe?g|jfif|webp|bmp|gif|tiff?|heic|heif|avif)$/i;

  var W = { w: null, n: 0, waits: {}, job: null, prepared: false };
  var PDF = { lib: null, promise: null, ctl: null };

  function cancelErr() { var e = new Error('Stopped'); e.name = 'AbortError'; return e; }
  function userErr(m) { var e = new Error(m); e.slUser = true; return e; }
  function isCancel(e) { return !!e && e.name === 'AbortError'; }
  function errText(e) { return e && e.message ? String(e.message) : String(e || 'unknown error'); }
  function mb(b) { return Math.max(1, Math.round(b / 1e6)) + ' MB'; }
  function isIOS() { var ua = navigator.userAgent || ''; return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
  function appBase() { return new URL('./', location.href).href; }

  function kindOf(f) {
    var n = String(f && f.name || ''), t = String(f && f.type || '');
    if (t === 'application/pdf' || /\.pdf$/i.test(n)) return 'pdf';
    if (/^image\//.test(t) || IMG_RE.test(n)) return 'image';
    return '';
  }
  // where reading cannot work at all: the Android app's WebView has no file picker (shells up to
  // 0.75.0), the claude.ai artifact has no models/omr
  function blocked() {
    var h = window.GuitarLabHost;
    if (h) { try { if (!(typeof h.canPickFiles === 'function' && h.canPickFiles() === true)) return 'The Android app cannot open files yet. Open the soundLAB site in Chrome to read sheet music.'; } catch (e) { return 'The Android app cannot open files yet.'; } }
    if (window.SL_ARTIFACT) return 'Reading sheet music needs the full soundLAB site.';
    if (typeof Worker !== 'function' || typeof WebAssembly !== 'object') return 'This browser cannot read sheet music (no WebAssembly or workers).';
    return '';
  }

  // ---------------------------------------------------------------- the worker
  function worker() {
    if (W.w) return W.w;
    var w = new Worker('js/omr/worker.js');
    w.onmessage = function (e) { onMsg(w, e.data || {}); };
    w.onerror = function (e) { if (e && e.preventDefault) e.preventDefault(); if (W.w === w) drop(new Error('the reader stopped (' + ((e && e.message) || 'worker error') + ')')); };
    var init = { cmd: 'init', base: appBase(), pool: 'auto', hints: { ios: isIOS(), deviceMemory: navigator.deviceMemory, hardwareConcurrency: navigator.hardwareConcurrency, userAgent: navigator.userAgent || '' } };
    if (typeof window.SL_OMR_VENDOR === 'string') init.vendor = window.SL_OMR_VENDOR; // tests / offline dev
    if (window.SL_OMR_POOL != null) init.pool = window.SL_OMR_POOL;
    w.postMessage(init);
    W.w = w;
    return w;
  }
  function drop(err) {
    var w = W.w; W.w = null; W.prepared = false;
    if (w) { try { w.terminate(); } catch (e) { /* gone */ } }
    var waits = W.waits; W.waits = {};
    Object.keys(waits).forEach(function (k) { waits[k].rej(err); });
    if (W.job) fail(W.job, err);
  }
  function onMsg(w, m) {
    if (w !== W.w || m.type === 'ready' || m.type === 'log') return;
    var job = W.job && m.id === W.job.id ? W.job : null;
    if (job) { jobMsg(job, m); return; }
    var wt = m.id != null ? W.waits[m.id] : null;
    if (!wt) return;
    if (m.type === 'progress') { if (wt.progress) wt.progress(m); return; }
    if (m.type === 'error' || m.type === 'cancelled') { delete W.waits[m.id]; wt.rej(m.type === 'cancelled' ? cancelErr() : new Error(m.message || 'the reader failed')); return; }
    if (wt.types.indexOf(m.type) >= 0) { delete W.waits[m.id]; wt.res(m); }
  }
  function ask(msg, types, progress) {
    return new Promise(function (res, rej) {
      var w; try { w = worker(); } catch (e) { rej(e); return; }
      var id = 'sl-' + (++W.n);
      W.waits[id] = { res: res, rej: rej, types: types, progress: progress || null };
      msg.id = id; w.postMessage(msg);
    });
  }

  // ---------------------------------------------------------------- pdf.js: fetched, checked, cached, imported from a blob
  function hex(buf) { return Array.from(new Uint8Array(buf), function (b) { return b.toString(16).padStart(2, '0'); }).join(''); }
  function canVerify() { return !!(window.crypto && crypto.subtle && typeof crypto.subtle.digest === 'function'); }
  function pdfKey(name) { return new URL('omr-cache/pdfjs/' + PDFJS.files[name].sha256 + '/' + name, appBase()).href; }
  function pdfCache() { try { return window.caches ? caches.open(PDFJS.cache).catch(function () { return null; }) : Promise.resolve(null); } catch (e) { return Promise.resolve(null); } }
  function pdfCached() {
    if (PDF.lib) return Promise.resolve(true);
    return pdfCache().then(function (c) {
      if (!c) return false;
      return Promise.all(Object.keys(PDFJS.files).map(function (n) { return c.match(pdfKey(n)).then(function (r) { return !!r; }, function () { return false; }); }))
        .then(function (a) { return a.every(Boolean); });
    }).catch(function () { return false; });
  }
  function pdfFile(name, signal) {
    var f = PDFJS.files[name];
    return pdfCache().then(function (c) {
      return (c ? c.match(pdfKey(name)).catch(function () { return null; }) : Promise.resolve(null)).then(function (r) {
        if (r) return r.arrayBuffer().then(function (b) { return { bytes: b, cached: true, cache: c }; });
        return fetch(PDFJS.base + name, signal ? { signal: signal } : undefined).then(function (res) {
          if (!res.ok) throw new Error('HTTP ' + res.status + ' for pdf.js');
          return res.arrayBuffer();
        }).then(function (b) { return { bytes: b, cached: false, cache: c }; });
      });
    }).then(function (got) {
      return crypto.subtle.digest('SHA-256', got.bytes).then(function (d) {
        if (hex(d) !== f.sha256) { if (got.cached && got.cache) got.cache.delete(pdfKey(name)).catch(function () {}); throw new Error('pdf.js (' + name + ') failed its integrity check'); }
        if (!got.cached && got.cache) return got.cache.put(pdfKey(name), new Response(got.bytes, { headers: { 'Content-Type': 'text/javascript' } })).catch(function () {}).then(function () { return got.bytes; });
        return got.bytes;
      });
    });
  }
  function loadPdfjs() {
    if (PDF.lib) return Promise.resolve(PDF.lib);
    if (PDF.promise) return PDF.promise;
    PDF.promise = (canVerify() ? Promise.all([pdfFile('pdf.min.mjs'), pdfFile('pdf.worker.min.mjs')]).then(function (b) {
      var main = URL.createObjectURL(new Blob([b[0]], { type: 'text/javascript' }));
      var wk = URL.createObjectURL(new Blob([b[1]], { type: 'text/javascript' }));
      return import(main).then(function (lib) { lib.GlobalWorkerOptions.workerSrc = wk; return lib; });
    }) : import(PDFJS.base + 'pdf.min.mjs').then(function (lib) { lib.GlobalWorkerOptions.workerSrc = PDFJS.base + 'pdf.worker.min.mjs'; return lib; }))
      .then(function (lib) { if (!lib || !lib.getDocument) throw new Error('pdf.js did not load'); PDF.lib = lib; return lib; });
    PDF.promise.catch(function () { PDF.promise = null; });
    return PDF.promise;
  }

  // ---------------------------------------------------------------- engine status + the one-time download
  // {state: 'ready' | 'needed' | 'unavailable' | 'unknown', bytes (to download), note}
  function check() {
    var b = blocked();
    if (b) return Promise.resolve({ state: 'unavailable', bytes: 0, note: b });
    if (W.prepared) return Promise.resolve({ state: 'ready', bytes: 0, note: '' });
    return Promise.all([ask({ cmd: 'size', cachedOnly: true }, ['size']), pdfCached()]).then(function (r) {
      var s = r[0], pdf = r[1] || !canVerify() ? 0 : PDFJS.files['pdf.min.mjs'].bytes + PDFJS.files['pdf.worker.min.mjs'].bytes;
      if (!s.known) return { state: 'needed', bytes: ESTIMATE, note: '' };
      var n = (s.total || 0) + pdf;
      return { state: n > 0 ? 'needed' : 'ready', bytes: n, note: '' };
    }).catch(function (e) {
      return { state: 'unknown', bytes: 0, note: 'Could not start the sheet music reader (' + errText(e) + ').' };
    });
  }
  function download(onProgress) {
    var b = blocked();
    if (b) return Promise.reject(userErr(b));
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {}); } catch (e) { /* not offered */ }
    PDF.ctl = typeof AbortController === 'function' ? new AbortController() : null;
    var got = { w: 0, total: 0 };
    var p1 = ask({ cmd: 'prepare' }, ['prepared'], function (m) {
      if (m.stage !== 'download' || !onProgress) return;
      got.w = m.done || 0; got.total = m.total || got.total;
      onProgress('Downloading the reader: ' + mb(got.w) + ' of ' + mb(got.total || ESTIMATE) + '…', got.total ? got.w / got.total : 0);
    });
    var p2 = canVerify() ? Promise.all(Object.keys(PDFJS.files).map(function (n) { return pdfFile(n, PDF.ctl && PDF.ctl.signal); })).catch(function (e) {
      if (isCancel(e)) throw e;
      return false; // only PDFs need it; a PDF retries online
    }) : Promise.resolve(false);
    return Promise.all([p1, p2]).then(function () { W.prepared = true; return true; }, function (e) { drop(cancelErr()); throw e; });
  }

  // ---------------------------------------------------------------- pages
  function newCanvas(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function ctx2d(c) { var x = null; try { x = c.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' }); } catch (e) { x = null; } return x || c.getContext('2d'); }
  function release(c) { if (c) { c.width = 0; c.height = 0; } }
  function fit(w, h) { if (w * h <= MAX_PIXELS) return [w, h]; var k = Math.sqrt(MAX_PIXELS / (w * h)); return [Math.max(1, Math.floor(w * k)), Math.max(1, Math.floor(h * k))]; }
  function decodeImage(file) {
    var tries = [];
    if (typeof createImageBitmap === 'function') {
      tries.push(function () { return createImageBitmap(file, { colorSpaceConversion: 'none', imageOrientation: 'from-image' }); });
      tries.push(function () { return createImageBitmap(file); });
    }
    tries.push(function () { // <img> decodes more formats in some browsers (TIFF / HEIC in Safari)
      return new Promise(function (res, rej) {
        var u = URL.createObjectURL(file), img = new Image();
        img.onload = function () { res({ width: img.naturalWidth, height: img.naturalHeight, img: img, close: function () { URL.revokeObjectURL(u); } }); };
        img.onerror = function () { URL.revokeObjectURL(u); rej(new Error('cannot decode')); };
        img.src = u;
      });
    });
    var i = 0;
    function next() {
      if (i >= tries.length) return Promise.reject(userErr('This browser cannot open “' + (file.name || 'that picture') + '”. Save it as PNG, JPG or PDF and try again.'));
      return Promise.resolve().then(tries[i++]).then(function (b) {
        if (!b || !(b.width > 0) || !(b.height > 0)) throw new Error('empty picture');
        return { src: b.img || b, w: b.width, h: b.height, close: function () { try { b.close(); } catch (e) { /* fine */ } } };
      }).catch(next);
    }
    return next();
  }
  function imageSource(files) {
    return Promise.resolve({
      count: files.length, title: '',
      page: function (i) {
        return decodeImage(files[i]).then(function (d) {
          var wh = fit(d.w, d.h), c = newCanvas(wh[0], wh[1]), x = ctx2d(c);
          x.imageSmoothingQuality = 'high'; x.drawImage(d.src, 0, 0, wh[0], wh[1]); d.close();
          var data = x.getImageData(0, 0, wh[0], wh[1]).data; release(c);
          return { w: wh[0], h: wh[1], data: data };
        });
      },
      close: function () {}
    });
  }
  function pdfSource(file, job) {
    return Promise.all([loadPdfjs(), file.arrayBuffer()]).then(function (r) {
      var task = job.pdfTask = r[0].getDocument({ data: new Uint8Array(r[1]), isEvalSupported: false, enableXfa: false, verbosity: 0 });
      return task.promise.then(function (doc) {
        return doc.getMetadata().catch(function () { return null; }).then(function (md) {
          return {
            count: doc.numPages, title: md && md.info && typeof md.info.Title === 'string' ? md.info.Title : '',
            page: function (i) {
              return doc.getPage(i + 1).then(function (p) {
                var vp1 = p.getViewport({ scale: 1 }), scale = Math.min(300 / 72, Math.sqrt(MAX_PIXELS / Math.max(1, vp1.width * vp1.height)));
                var vp = p.getViewport({ scale: scale });
                var w = Math.max(1, Math.ceil(vp.width - 0.001)), h = Math.max(1, Math.ceil(vp.height - 0.001));
                var c = newCanvas(w, h), x = ctx2d(c);
                x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h); // paper
                var rt = job.renderTask = p.render({ canvasContext: x, viewport: vp });
                return rt.promise.then(function () {
                  job.renderTask = null;
                  var data = x.getImageData(0, 0, w, h).data; release(c);
                  try { p.cleanup(); } catch (e) { /* fine */ }
                  return { w: w, h: h, data: data };
                }, function (e) { release(c); throw e; });
              });
            },
            close: function () { try { doc.destroy(); } catch (e) { /* gone */ } }
          };
        });
      });
    }).catch(function (e) {
      if (isCancel(e) || job.stopped) throw cancelErr();
      if (e && e.name === 'PasswordException') throw userErr('This PDF has a password. Save a copy without it and try again.');
      if (e && e.name === 'InvalidPDFException') throw userErr('This file is not a readable PDF.');
      throw userErr('The PDF could not be opened: ' + errText(e));
    });
  }

  // ---------------------------------------------------------------- reading
  function fail(job, err) {
    job.failed = job.failed || err;
    var w = job.wait; job.wait = null;
    if (w) w.rej(job.failed);
    if (job.abort) job.abort(job.failed);
    if (job.renderTask) { try { job.renderTask.cancel(); } catch (e) { /* done */ } }
  }
  function wait(job, type, match) {
    return new Promise(function (res, rej) { if (job.failed) rej(job.failed); else job.wait = { type: type, match: match, res: res, rej: rej }; });
  }
  // p, unless the job fails first (Stop, a dead worker)
  function guard(job, p) {
    return Promise.race([Promise.resolve(p), job.abortP]);
  }
  function jobMsg(job, m) {
    job.quiet = 0;
    if (m.type === 'progress') {
      if (m.stage === 'download') job.say('Downloading the reader: ' + mb(m.done || 0) + ' of ' + mb(m.total || ESTIMATE) + '…', 0);
      else if (m.stage === 'segment') job.say(job.where() + 'looking for notes and staffs…', job.frac(0.05 + 0.45 * (m.total ? m.done / m.total : 0)));
      else if (m.stage === 'staffs') job.say(job.where() + 'finding the staffs…', job.frac(0.52));
      else if (m.stage === 'read') job.say(job.where() + (m.total ? 'reading staff ' + Math.min(m.total, (m.done || 0) + 1) + ' of ' + m.total + '…' : 'reading the staffs…'), job.frac(0.55 + 0.45 * (m.total ? m.done / m.total : 0)));
      return;
    }
    if (m.type === 'error') { fail(job, new Error(m.message || 'the reader failed')); return; }
    if (m.type === 'cancelled') { fail(job, cancelErr()); return; }
    var w = job.wait;
    if (w && m.type === w.type && (!w.match || w.match(m))) { job.wait = null; w.res(m); }
  }

  function read(files, onProgress) {
    files = Array.prototype.slice.call(files || []).filter(function (f) { return kindOf(f); });
    if (!files.length) return Promise.reject(userErr('That is not a PDF or a picture of sheet music.'));
    if (W.job) return Promise.reject(userErr('Already reading a score. Stop it first.'));
    var b = blocked();
    if (b) return Promise.reject(userErr(b));
    var kind = kindOf(files[0]);
    files = kind === 'pdf' ? [files[0]] : files.filter(function (f) { return kindOf(f) === 'image'; });
    var bpm = parseInt(App.store.get('met.bpm', 120), 10) || 120;
    var job = { id: 'scan-' + Date.now().toString(36) + '-' + (++W.n), cur: 0, count: 0, quiet: 0, wait: null, failed: null, stopped: false, renderTask: null, pdfTask: null };
    job.abortP = new Promise(function (res, rej) { job.abort = rej; });
    job.abortP.catch(function () { /* raced by guard() */ });
    job.say = function (t, f) { if (onProgress) { try { onProgress(t, f); } catch (e) { /* UI */ } } };
    job.where = function () { return job.count > 1 ? 'Page ' + (job.cur + 1) + ' of ' + job.count + ': ' : ''; };
    job.frac = function (sub) { return Math.min(0.95, (job.cur + sub) / Math.max(1, job.count)); };
    W.job = job;
    if (App.wake) App.wake.acquire('sl-scan');
    var ticker = setInterval(function () {
      if (!document.hidden) job.quiet += 1000;
      if (job.quiet > WATCHDOG_MS) drop(new Error('the reader stopped answering (out of memory?)'));
    }, 1000);
    var w, src = null, opts = null;
    job.say(kind === 'pdf' ? 'Opening the PDF…' : 'Reading the picture…', 0);
    return Promise.resolve().then(function () {
      w = worker();
      return guard(job, kind === 'pdf' ? pdfSource(files[0], job) : imageSource(files));
    }).then(function (s) {
      src = s; job.count = s.count;
      if (!s.count) throw userErr('This PDF has no pages.');
      opts = { tempoBpm: bpm, instrumentName: 'Acoustic Grand Piano', program: 0, transposeSemitones: 0, splitWideSpreads: true, upscaleLowRes: true, title: s.title || '', sourceName: files[0].name };
      var i = 0;
      function next() {
        if (job.failed) throw job.failed;
        if (i >= s.count) return null;
        job.cur = i;
        job.say(job.where() + 'getting the page ready…', job.frac(0.02));
        return guard(job, s.page(i)).then(function (pg) {
          var idx = i, done = wait(job, 'pageDone', function (m) { return m.index === idx; });
          w.postMessage({ cmd: 'page', id: job.id, label: 'Page ' + (i + 1), index: i, count: s.count, image: { w: pg.w, h: pg.h, data: pg.data }, opts: opts }, [pg.data.buffer]);
          return done;
        }).then(function () { i++; return next(); });
      }
      return next();
    }).then(function () {
      job.say('Writing the MIDI file…', 0.96);
      var done = wait(job, 'result');
      w.postMessage({ cmd: 'finish', id: job.id, opts: opts });
      return done;
    }).then(function (res) {
      if (!res.success || !res.midi) {
        throw userErr(/No musical staves or noteheads/.test(res.errorMessage || '')
          ? 'No music found in that file. A flat, sharp, well-lit page reads best.'
          : 'The score could not be read: ' + (res.errorMessage || 'unknown error'));
      }
      job.say('Done.', 1);
      return { title: res.title || '', midi: new Uint8Array(res.midi), musicxml: res.musicxml || '', summary: res.summary || {}, source: files[0].name, kind: kind };
    }).catch(function (e) {
      if (job.stopped) throw cancelErr();
      if (W.w && !isCancel(e)) { try { W.w.postMessage({ cmd: 'cancel', id: job.id }); } catch (x) { /* gone */ } }
      if (isCancel(e) || (e && e.slUser)) throw e;
      throw userErr('Reading stopped: ' + errText(e).replace(/^OMR\.runtime:\s*/, ''));
    }).finally(function () {
      clearInterval(ticker);
      if (src) { try { src.close(); } catch (e) { /* gone */ } }
      if (W.job === job) W.job = null;
      if (App.wake) App.wake.release('sl-scan');
    });
  }

  function stop() {
    var job = W.job;
    if (job) {
      job.stopped = true;
      if (job.pdfTask) { try { job.pdfTask.destroy(); } catch (e) { /* done */ } }
      drop(cancelErr()); // a fresh worker next time
      return;
    }
    if (PDF.ctl) { try { PDF.ctl.abort(); } catch (e) { /* done */ } }
    if (Object.keys(W.waits).length) drop(cancelErr()); // a download in progress
  }

  App.sheetLab = { kindOf: kindOf, blocked: blocked, check: check, download: download, read: read, stop: stop, busy: function () { return !!W.job; } };
})();
