/* GuitarLab service worker — cache-first so the app works fully offline once visited. */
// 2.0: the live app (/GuitarPak/) and the beta (/GuitarPak/next/) share one origin,
// so each names its caches by where it runs ('sl2-live-*' / 'sl2-next-*') and only
// cleans up its own. Also cleared: the beta's old 'soundlab2-*' caches and, on the
// live app, the 1.x 'guitarlab-*' caches it replaces.
var BETA = /\/next\/$/.test(self.registration.scope);
var PREFIX = BETA ? 'sl2-next-' : 'sl2-live-';
var CACHE = PREFIX + 'v73';
var WAITS = PREFIX + 'waits'; // marker: the active worker understands 'skip-waiting'
var ASSETS = [
  '.',
  'index.html',
  'gear.html',
  'css/tokens.css',
  'css/style.css',
  'css/beatpad.css',
  'css/modxwave.css',
  'fonts/barlow-400.woff2',
  'fonts/barlow-500.woff2',
  'fonts/barlowcond-600.woff2',
  'fonts/barlowcond-700.woff2',
  'fonts/slmusic.woff2',
  'js/theory.js',
  'js/diag.js',
  'js/app.js',
  'js/learn-instruments.js',
  'js/note-palette.js',
  'js/lumi-blocks.js',
  'js/midi.js',
  'js/lumitouch.js',
  'js/rig.js',
  'js/clock.js',
  'js/midiguitar.js',
  'js/remote.js',
  'js/tonein.js',
  'js/audioin.js',
  'js/metronome.js',
  'js/transport.js',
  'js/fretboard.js',
  'js/chords.js',
  'js/piano.js',
  'js/keylessons.js',
  'js/chordchart.js',
  'js/lights.js',
  'js/keyfinder.js',
  'js/keytrack.js',
  'js/keyfollow.js',
  'js/chordtrack.js',
  'js/chordfollow.js',
  'js/modefinder.js',
  'js/activechords.js',
  'js/songkey.js',
  'js/nowplaying.js',
  'js/sheetlab.js',
  'js/score-files.js',
  'js/songs.js',
  'js/songtutor.js',
  'js/chartsync.js',
  'js/jam.js',
  'js/tuner.js',
  'js/karaoke.js',
  'js/vocal.js',
  'js/vocal-analysis.js',
  'js/voice-dsp.js',
  'js/voice-tune.js',
  'js/voice-tune-worklet.js',
  'js/voice-notes.js',
  'js/voice-notes-worklet.js',
  'js/voiceplay.js',
  'js/sidetone-dsp.js',
  'js/sidetone-worklet.js',
  'js/theorytab.js',
  'js/settings.js',
  'js/daw/synth.js',
  'js/daw/engine.js',
  'js/woodshed.js',
  'js/performance-engine.js',
  'js/performance-player.js',
  'js/practice-progress.js',
  'js/practice-progress-ui.js',
  'js/pitch-detector.js',
  'js/practice-input.js',
  'js/pads.js',
  'js/midihub.js',
  'js/synthdeck-maps.js',
  'js/synthdeck-scope.js',
  'js/synthdeck.js',
  'js/modx-wire.js',
  'js/modx.js',
  'js/modx-look.js',
  'js/modx-paint.js',
  'js/lumi-zones.js',
  'js/lumipanel.js',
  'js/modxwave.js',
  'js/connect.js',
  'js/synthlive.js',
  'data/modx-performances.json',
  'js/xp.js',
  'js/quiz.js',
  'js/teachernotes.js',
  'js/songlist.js',
  'js/practicesession.js',
  'js/practiceplan.js',
  'js/helix.js',
  'js/controllerlink.js',
  'js/beatpad-dsp.js',
  'js/beatpad-engine.js',
  'js/beatpad.js',
  'js/help.js',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/logo.svg',
  'icons/icon.svg',
  'icons/icon-512.png',
  'samples/bass/E1.mp3', 'samples/bass/A1.mp3', 'samples/bass/D2.mp3',
  'samples/bass/G2.mp3', 'samples/bass/C3.mp3',
  'samples/bassp/E1.mp3', 'samples/bassp/A1.mp3', 'samples/bassp/D2.mp3',
  'samples/bassp/G2.mp3', 'samples/bassp/C3.mp3',
  'samples/keys/C3.mp3', 'samples/keys/E3.mp3', 'samples/keys/A3.mp3',
  'samples/keys/C4.mp3', 'samples/keys/E4.mp3', 'samples/keys/A4.mp3',
  'samples/keys/C5.mp3',
  'samples/piano2/C3.mp3', 'samples/piano2/E3.mp3', 'samples/piano2/A3.mp3',
  'samples/piano2/C4.mp3', 'samples/piano2/E4.mp3', 'samples/piano2/A4.mp3',
  'samples/piano2/C5.mp3',
  'samples/epiano/C3.mp3', 'samples/epiano/E3.mp3', 'samples/epiano/A3.mp3',
  'samples/epiano/C4.mp3', 'samples/epiano/E4.mp3', 'samples/epiano/A4.mp3',
  'samples/epiano/C5.mp3',
  'samples/organ/C3.mp3', 'samples/organ/E3.mp3', 'samples/organ/A3.mp3',
  'samples/organ/C4.mp3', 'samples/organ/E4.mp3', 'samples/organ/A4.mp3',
  'samples/organ/C5.mp3',
  'samples/pad/C3.mp3', 'samples/pad/B3.mp3', 'samples/pad/E4.mp3',
  'samples/pad/G4.mp3', 'samples/pad/C5.mp3',
  'samples/guitar/E2.mp3', 'samples/guitar/A2.mp3', 'samples/guitar/C3.mp3',
  'samples/guitar/E3.mp3', 'samples/guitar/G3.mp3', 'samples/guitar/B3.mp3',
  'samples/guitar/E4.mp3', 'samples/guitar/G4.mp3', 'samples/guitar/A4.mp3',
  'samples/guitar/C5.mp3', 'samples/guitar/D5.mp3',
  'samples/eguitar/E2.mp3', 'samples/eguitar/A2.mp3', 'samples/eguitar/C3.mp3',
  'samples/eguitar/A3.mp3', 'samples/eguitar/Fs4.mp3', 'samples/eguitar/A4.mp3',
  'samples/eguitar/C5.mp3', 'samples/eguitar/Fs5.mp3', 'samples/eguitar/A5.mp3',
  'samples/nylon/E2.mp3', 'samples/nylon/A2.mp3', 'samples/nylon/D3.mp3',
  'samples/nylon/G3.mp3', 'samples/nylon/B3.mp3', 'samples/nylon/E4.mp3',
  'samples/nylon/A4.mp3', 'samples/nylon/D5.mp3', 'samples/nylon/E5.mp3',
  'samples/nylon/A5.mp3'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      // cache:'reload' bypasses the HTTP cache so updates always precache fresh files
      return c.addAll(ASSETS.map(function (u) { return new Request(u, { cache: 'reload' }); }));
    }).then(function () {
      // one last jump: a worker from before 2.4.2 has no way to hear
      // 'skip-waiting', so the first waiting-style worker takes over as before
      return caches.has(WAITS).then(function (calm) { if (!calm) return self.skipWaiting(); });
    })
    // 2.4.2: otherwise NO skipWaiting here. A new version waits until the open app asks
    // ('skip-waiting', sent by Restart now) or every soundLAB window is closed,
    // so a release never restarts the app in the middle of practice.
  );
});

self.addEventListener('message', function (e) {
  if (e.data && e.data.type === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE && k !== WAITS && (k.indexOf(PREFIX) === 0 || k.indexOf('soundlab2-') === 0 ||
        (!BETA && k.indexOf('guitarlab-') === 0)); }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return caches.open(WAITS); })
      .then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  // never intercept cross-origin requests (e.g. the version.json update check)
  if (e.request.url.indexOf(self.location.origin) !== 0) return;
  // MODX Controller iPad page (modx-ipad/) is its own app: always from the network
  if (e.request.url.indexOf('/modx-ipad/') !== -1) return;
  // the sheet music reader's models (models/omr/, ~77 MB): straight to the network, never into this
  // cache (js/omr/runtime.js checks them and keeps them in its own 'soundlab-omr-v1' cache). Its code
  // (js/omr/*) is not precached either: it is fetched, and kept here, the first time music is read.
  if (e.request.url.indexOf('/models/omr/') !== -1) return;
  e.respondWith(
    caches.open(CACHE).then(function (c) { return c.match(e.request, { ignoreSearch: true }); }).then(function (hit) {
      return hit || fetch(e.request).then(function (res) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
        return res;
      });
    })
  );
});
