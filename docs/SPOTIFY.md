# Follow Spotify (key dropdown)

The song playing in the Spotify app on the studio PC sets soundLAB's key, and
optionally its tempo. It lives at the foot of THE key dropdown (the clef chip
`#ctx-btn` opens `#ctxbar`), so it travels with the dropdown into the Neck and
Keys full-screen views (`App.fullDock`) and there is never a second key picker.

| File | Role |
|---|---|
| `js/nowplaying.js` | `App.nowPlaying` / `window.SLNowPlaying`: the helper link, polling, the section UI, setting the app key |
| `js/songkey.js` | `window.SLSongKey`: key model, song matching, catalog lookups, the key decision, `appScale` |
| `js/keyfinder.js` | `window.KLKeyFinder`: pure DSP key finder (copied from Key Lights) |
| `css/style.css` | the `FOLLOW SPOTIFY` block (2.0 component, `--sl-*` tokens only) |
| `tests/nowplaying.test.js` | fake helper on `localhost:4590`, every state below |

## What the user sees

- **Follow Spotify** switch (default off, `np.on`). Off = soundLAB never
  contacts the PC.
- On and connected: album art, title, artist, album · year, Spotify's
  previous / play-pause / next, then the key with a badge (Sure ✓✓, Pretty
  sure ✓, Good guess, Not sure – check by ear, Set by you ★) and a one-line why.
- **Could also be**: up to three other keys (the relative key is marked "same
  notes"). A tap uses that key for this song and remembers it (`np.over`);
  "automatic" / **Back to automatic** returns to soundLAB's own answer.
- **Tempo too** switch (`np.tempo`, default on): sets `met.bpm` once per song
  when the song's tempo is known.
- A small green dot on the key chip (and the full-screen key chip) while the
  app key is following a song (`html.np-follow`).

## Setting the key: the one shared path

`fb.root` / `fb.scale` / `fb.mode` (1) + `fb:set {source: 'spotify'}`, the same
path the Songs page uses, so every page, the LUMI and Scale Lock follow.
Tempo: `met.bpm` + `tempo {source: 'spotify'}`.

`SLSongKey.appScale(key, currentScale)` keeps the user's scale family:
pentatonic stays pentatonic (minor-ish song -> Minor Pent, major-ish -> Major
Pent), Blues stays Blues, harmonic / melodic minor stay for minor songs,
anything else takes the song's mode (major, aeolian, dorian, mixolydian).

It never fights the user: after a hand change of key or scale, automatic
updates stop for that song and a chip offers **Follow the song again**. A
running Keys scale lesson (`html.kl-running`) holds the change; it lands
when the lesson ends.

## The key decision

1. Find the song on Deezer (iTunes as a fallback) by artist + title.
2. Database: ReccoBeats audio features (key, mode, tempo), paced 350 ms.
3. Listening check: the 30 s Deezer preview through `KLKeyFinder`.
4. `SLSongKey.decide` combines them (agree = Sure; close calls = Good guess /
   Not sure) and lists the alternatives. Results are cached in `np.songs`
   (hits 90 days, misses 1 day, network errors 10 minutes, at most 400).

## The helper (Spotify Link, Key Lights helper 1.3.0)

Base `http://localhost:4590` (not 127.0.0.1), header `X-KL: 1`, client id
`sl-` + random per page load.

| Call | Use |
|---|---|
| `GET /api/now?w=<id>` | every 1.5 s while on (a Worker ticker, so a hidden tab keeps time) |
| `GET /api/fetch?u=<url>` | catalog JSON and the preview clip (the browser cannot reach them directly) |
| `POST /api/control?do=playpause\|next\|prev` | the three buttons |
| `POST /api/bye?w=<id>` | switch off and page hide (keepalive fetch, else `sendBeacon`) |

The helper must answer CORS for the soundLAB origins (echo the `Origin`), the
preflight `OPTIONS` with `Access-Control-Allow-Headers: X-KL`,
`Access-Control-Allow-Methods: GET, POST` and
`Access-Control-Allow-Private-Network: true`. A `sendBeacon` goodbye carries
no `X-KL` header, so `/api/bye` should not require it. `/api/fetch` needs the
same hosts as Key Lights: `api.deezer.com`, `*.dzcdn.net` (preview clips),
`itunes.apple.com` + `*.mzstatic.com` / `audio-ssl.itunes.apple.com` (the
fallback) and `api.reccobeats.com`.

Chrome 142+ asks the user once before a public site may reach this PC (Local
Network Access). If the first answer takes over 1.5 s the section says where
Chrome is asking; if Chrome blocked it, numbered steps explain how to allow it.

## States (plain words, numbered steps when there is something to do)

Connecting · Chrome is asking · Blocked by Chrome · Spotify Link is not
running (3 steps + Try again, then it reconnects by itself) · Spotify is
closed · Play a song in the Spotify app on this PC (other players are
ignored) · Paused · An advert is playing (the key stays) · Looking the song up ·
No key found · Could not reach the song catalogs · A scale lesson is running.

Only on Windows desktop Chrome (the studio PC). iPad, phones, other desktops
and the claude.ai artifact show "Works on the studio PC" and make no request.

## Privacy

Only the song's title and artist leave the PC, sent by the helper to the
public song catalogs. Album art loads from Deezer's image server. Nothing is
recorded; the cache and per-song picks stay in this browser's storage.
