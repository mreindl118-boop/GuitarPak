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
running Keys scale lesson holds the change; it lands when the lesson ends (see
the next section).

## Keys lessons (2.3.2)

Matt's ask (2026-12-11): "make it so practice and learn mode keys respond to
spotify link".

- **Song key tab.** While Follow Spotify has a song, the Scale lessons card on
  the Keys page (also opened by the "Keys scale lessons" button of the instrument bar
  on Exercises; "Learn > Keys scale lessons" before 3.0) shows a first tab
  **Song key** with five lessons in the song's key: its own scale with the right
  hand and the left hand, its pentatonic (minor for minor and Dorian songs,
  major for major and Mixolydian), 2 octaves, and in 3rds. A note above the
  rows says "From Spotify: <song> · <artist> · <key>". A new song key (a new
  song, a key change inside it, a "Could also be" pick) moves the selection
  there whenever the list shows; a lesson picked by hand stays until the next
  song key. `kl.sel` holds the pattern (`song-r`), so Start plays the song
  that is on now; progress is per key (`song-r@4m` in `kl.prog`, the id from
  `SLSongKey.keyId`) and shows in Exercises > Progress. A run keeps its key to
  the end; Again replays that key. Follow off: the tab goes and the course
  lesson from before (`kl.selCourse`) comes back.
- **Back to the song's key.** A lesson (song or course) emits `kl:run {on:
  true}` before it sets its key and `{on: false}` when no run follows. While it
  runs its key is not a hand change; when it ends the app goes back to the
  song's key in the scale family from before the lesson (pentatonic stays
  pentatonic), if the app was following the song when it started. A key changed
  by hand before or during the lesson is kept. (Before 2.3.2 every lesson left
  Follow Spotify stuck on "changed by hand".)
- The LUMI practice page (Keys > LUMI), which moved its targets with the
  song, left the app in 2.5.3.
- The Keys page's own practice runner already rebuilds on every `fb:set`.
- API for other pages: `App.nowPlaying.songKey()` = `{pc, mode, name, song,
  title, artist}` or null (the part playing now when key changes are on),
  `following()` = the app key is the one set for the song (no hand change, no
  lesson holding it), bus `np:key` `{song, title, key, name}` on every new
  song key (`{key: null}` when there is none). Suite `tests/songlessons.test.js`.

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

## Key changes too (2.3.2, Spotify Link 1.4.0+)

A second switch under Tempo too, **Key changes too** (`np.keys`, default OFF since
2.6.3 at the owner's ask: "make key changes not a default"; a saved On stays On).
When the song changes key and stays there, the app key moves (the same
`fb:set` path, source `spotify`, so every page and the LUMI follow) with a
toast "Key change: D major", and the row says "Key change at 2:31 (heard just
now)". The change is remembered per song in `np.changes` as `{t, shift}`
(seconds, how far the seven notes moved), so the next play moves the key right
on time, before it can be heard; going back in the song goes back to that
part's key; a remembered change the music does not confirm on a later play is
forgotten. A key changed by hand stops it for the song, like the song key
("Follow the song again" brings both back).

For other pages (2.6.3, the Voice page): `App.nowPlaying.songKey().part` =
`{t, why}` when the key now is a later part of the song (a change inside it), and
`App.nowPlaying.keyParts()` = `{song, pos, playing, parts: [{t, key, name, root,
scale}]}` (the start key + every remembered change, as the app key each one sets),
or null unless following a song with Key changes too on (not held, no hand change,
no lesson). The Voice page flags the change and counts in to the next one.

Pieces, shared with Key Lights (copies of its files): `js/keytrack.js`
(KLKeyTrack: the tracker, careful about borrowed chords and short bridges) and
`js/keyfollow.js` (KLKeyFollow: polling, song position, memory). The helper
listens to the PC's sound with Windows loopback capture (`helper/listen.cs` in
Key Lights) and serves it as `GET /api/audio?from=<n>` (X-KL): one channel,
16-bit, about 11-12 kHz (the key finder's own filter), base64, the last 30 s in
memory only; it stops listening 20 s after the last ask. `/api/now` adds
`posMs` + `posAt` (Windows' timeline: position and the time of it) so the page
knows where the song is between updates. `/api/ping` says `listen: true`;
an older Spotify Link is named in the row ("Needs the newer Spotify Link on
the PC") and never asked for sound. Suite `tests/keychange.test.js`.

## States (plain words, numbered steps when there is something to do)

Connecting · Chrome is asking · Blocked by Chrome · Spotify Link is not
running (3 steps + Try again, then it reconnects by itself) · Spotify is
closed · Play a song in the Spotify app on this PC (other players are
ignored) · Paused · An advert is playing (the key stays) · Looking the song up ·
No key found · Could not reach the song catalogs · A scale lesson is running
(the key follows the song when it ends).

Only on Windows desktop Chrome (the studio PC). iPad, phones, other desktops
and the claude.ai artifact show "Works on the studio PC" and make no request.

## Privacy

Only the song's title and artist leave the PC, sent by the helper to the
public song catalogs. Album art loads from Deezer's image server. Nothing is
recorded; the cache and per-song picks stay in this browser's storage.
Key changes too: the PC's sound goes from the helper to this page on the same
PC (localhost) and is only analysed; the helper keeps the last 30 seconds in
memory and nothing is saved or sent anywhere. Only the remembered change times
are stored (`np.changes`).

## Active chords (2.4)

The **Active chords** switch (Follow Spotify section of the key menu, `np.chords`, off by
default) lights the chord playing now: bright on the Keys dots, the Neck rings and the LUMI,
with the rest of the key dim. A chord chip sits beside the key chip on every page (and in
full screen); a tap opens the key menu.

- `js/chordtrack.js` (KLChordTrack, pure maths): 0.37 s slices every 46 ms, treble + bass note
  buckets, every major / minor / diminished chord scored; the song key's chords win ties
  (`keyChords`), a change must lead for 3 slices. Decides about 0.16 s after a chord starts and
  dates the change back to its start. Synthetic bench (8 songs, real instrument samples):
  96-97 % right once a chord has settled.
- `js/chordfollow.js` (KLChordFollow): asks Spotify Link's `/api/audio` every 200 ms (a
  Worker timer), feeds the tracker, and remembers each song's chord changes in
  `np.chordmap` ({id: {u, l: [[tenths, 'root:q'], ...]}}, 120 songs, saved every 4 s and on
  pause / song change / page close). A replay shows the remembered chords on time (50 ms
  early) with the next chord ahead; what is heard on the replay corrects the memory (a
  remembered change the music does not show is dropped after 1.2 s).
- `js/activechords.js` (App.activeChords / SLActiveChords): `html.chord-live` + `html.cp-<pc>`
  classes (CSS only, so re-drawn pages keep it), the chip, and `App.midi.chord(pcs)`.
- `js/midi.js`: the keybed chord layer. The chord in its colors at full brightness, the rest of
  the key at 30 % (LUMI painter; note-on LUMIs show only the chord, velocity is color there),
  guides (lessons, runners) still win.
- Suites: `activechords` (fake Spotify Link playing a sine-chord song) and a section in
  `lumi-painter`. Not yet seen on the PC with real music or the real LUMI's dim level.
- Next: a backup chord list for songs the ear cannot read (Chordonomicon, CC BY-NC 4.0,
  tagged with Spotify IDs; needs a download on the PC).

**Tuning side (2.7.7).** The listener learns the record's tuning as it plays. A record tuned about
half way between two notes (Everybody Wants to Rule the World) could be read one note too high
(D# Gm G# for D F#m G). The tuning estimate no longer jumps a half step, and the song's key picks
the side: the reading with clearly more of the sound on the key's notes wins. The first chord waits
about 0.7 s for this. Suite `chordtrack`.

## Song tutorial (2.5.6)

The first card of **Songs > Songs** (Play > Songs before 3.0; `js/songtutor.js`, `App.songTutor`) turns the chords soundLAB
already hears and remembers for the Spotify song (`App.nowPlaying.chordList()`, the same list
as Active chords and the real home note) into a chord chart. It adds no listener of its own.

1. Chord changes become chords with a length; anything under 0.5 s is a flicker and goes.
2. Loops come first: 2 to 8 chords played back to back two or more times, the one that covers
   the most chords first (on a tie the shorter). Then runs that come back apart from each other,
   then every part found is looked for again in what is left. What nothing repeats stays as
   one-off phrases: the first = Intro, the last = Ending, one or two chords in the middle =
   Short link. Other parts are Part A, B, C in the order they first play. It cannot tell a verse
   from a chorus, and the card says so.
3. Each chord: its name (spelled for the key), a picture for Keys (2-octave keyboard),
   Guitar (`Theory.chordShapes(root, q)[0]`, a fret box) or Bass (root on the E or A string,
   fifth and octave), colored by `App.colors.forPitch`, and its place from the song's home note
   (I, ♭VII, iv...). The pick is `sgt.inst`.
4. With Active chords on, the box of the chord playing now is bright (`App.activeChords.state().t`
   = the song time it began), the next one dashed, its part says "playing now", and its chip in
   the song order lights. Off: the note offers a button that turns Active chords on.
5. **Loop this part** plays the part's chords at the song's own chord lengths (Keys: piano
   chord + bass note; Guitar: the shape strummed; Bass: the root), lights the keybed through
   `App.midi.guide(now, next)`, claims the transport as `songs-tutor` and stops on any other
   claim, on leaving the page or the app hiding. **Save as chart** adds a chart
   "<song> – Part A" (root-position triads from C3, fingers 1-3-5, the place as its note) at the
   top of `cc.charts` and makes it the open one in Keys > Charts.
6. Spotify Link has no seek, so tapping a part does not move the song.

States: Follow Spotify off (button turns it on), no song, an older Spotify Link (named), not
listening (button turns Active chords on), fewer than 3 chords ("Listening..."), the chart.
**2.6.9, fewer parts:** the chords are put on the song's bar grid (half-bar slots from the song's
tempo, `chordList().bpm`) and cut into blocks of 3 to 8 chords that are grouped by how alike they
are, with room for a short link or a leftover at the start / end. A 4-part song heard with the
listener's lag, wrong chords and passing bits comes out as about 4 parts (it was about 7). Loop
this part plays in time on that grid, struck every bar, at 50 / 75 / 100 % (`sgt.speed`).

Suite `songtutor` (pure analysis + the card on the fake Spotify Link in `tests/fake-link.js`).

### Fingers and Charts on GitHub (2.5.6)

- Every chord picture shows finger numbers, on by default (Fingers chip on the card).
  Keys 1-3-5; guitar and bass by fret then string, a barre takes finger 1. Tap a
  number to change it; changes are kept per song (sgt.fing). Reset my fingers goes back.
- Settings > Backup > Charts on GitHub: paste a fine-grained token for your own private
  repo (Contents: read and write). soundLAB keeps soundlab-charts.json there with the
  song chord maps, your charts and your finger changes, merged across devices. The
  token stays on the device (soundlab.gh.token), never in the Backup file.

### Tidy song charts, song files and Voice (2.6.4)

- Parts that are nearly the same (one chord swapped, added or dropped, or the same loop started on
  another chord) are one part; one-off 1-2 chord links are left out. Parts are named Verse,
  Pre-chorus, Chorus, Bridge (a guess from where they sit; tap the name to change it).
- **Save this song** (tick at the top of the card): only ticked songs are saved. After a full play
  the song is saved as ONE file (sgt.songs) and ONE chart in Keys > Charts. Every later full play is
  checked against the file: each second of the song keeps a vote per chord, the chord with the most
  votes wins, and the card shows how much the play matched.
- **Saved songs**: a picker on the card opens any saved song, also when Spotify plays another one.
- **Voice**: the chord's three notes to sing; Sing listens with the Voice page's own engine
  (SLVocal.listen) and grades each clear note against the chord playing now.
- Keys > Charts tidies itself: doubles, the old one-part song charts and an empty starter chart go;
  your charts first, then saved songs A-Z.
