# Voice trainer (page `vocal`, the Voice section)

(3.0: Voice is a section of its own in the tab bar. Where this page says Train > Voice, that is it.)

Plan and research: Music-Studio/soundlab/VOCAL-TRAINER-PLAN.md (project files).
Built: **part A, Sing & see** (2.x beta), in 2.6.0 **listening + feedback +
auto-tune**, in 2.6.3 **key changes + a live score**, in 2.8.1 the warm-ups of
part B with **rounds** and **My notes** (played in on the keys), and in 2.8.6 **the
score in parts** (sliding into home) and **Hear myself's own engine + crackle
guard** (all below). Range
(the rest of B), C (harmony finder), D (band three-part), E (progress) are planned,
not built.

## What it does

1. **Start listening** opens the shared input (`App.audioIn.hold('vocal')`), the
   device picked in Settings. Nothing opens by itself.
2. **My voice is on**: Left (input 1) / Right (input 2, default) / Both. A UR24C
   arrives as one stereo input; the L/R meters show which side moves.
3. **Sing to**: Warm-up (a ready-made pattern in the context bar's key, from the
   Low/Mid/High octave, at the shared tempo, 50-140 bpm; see 2.8.1), My notes (your
   own, played in on the keys; see 2.8.1), Hold a note (4 beats), or Free (the held
   notes are found afterwards). Guide notes: play along, or only the first note in
   the count-in. Only the fields of the chosen mode show.
4. **Pitch line** (`#vx-graph`): your voice over the target bars; green within
   25 cents, yellow within 50, red past that. After a take the graph shows the take
   (tap it to go back to live).
5. **Record** (Space): one-bar count-in, then the pattern; stops by itself. Free
   takes stop on Stop (max 90 s).
6. **Score card** (`js/vocal-analysis.js`, pure): grade 0-100 and one tip, then the
   score in five parts (2.8.6, below): Pitch, Sliding into home, Steady, Timing,
   Tone; every other number (in tune %, average off, landing, slid in from,
   steadiness, drift, vibrato, dropped ends, timing, timing spread, held, notes,
   loudness, clipping, noise, tone) folded under **All the numbers**. The note tiles
   are folded in **Every note** at the very end of the page.
7. **Takes**: last 8 in memory (kept ones stay), play alone or with the notes, keep,
   save WAV, delete. Scores (no audio) go to `vx.hist` (cap 200).
8. **Hear myself**: chosen side -> crackle guard -> [live auto-tune] -> level
   (`vx.stGain`) + small room (`vx.stVerb`, only while > 0) -> volume -> soft clip,
   in an AudioContext of its own (2.8.6, below). Off on every visit; shows the delay
   soundLAB adds, what the crackle guard did, a clipping input, and points to the
   UR24C MIX knob for zero delay.

## 2.6.0: how it listens, what it shows, auto-tune

Research behind it (checked 2026-12-18):
- Pitch: pYIN (Mauch & Dixon, ICASSP 2014) keeps several period candidates per
  frame plus an "unvoiced" state and picks the cheapest path with a Viterbi pass;
  on singing it is among the most accurate classic trackers (Faghih & Timoney,
  "A comparative study of pitch extraction algorithms on a large variety of
  singing sounds", arXiv 1912.12609). We keep our NSDF detector (McLeod) for the
  candidates and add a pYIN-style tracker on top.
- Tone: cepstral peak prominence (CPP, Hillenbrand 1994; smoothed CPPS in Maryn &
  Weenink 2015) is the most reliable single measure of a breathy vs clear voice and
  is used for singing too (PubMed 35000836). H1-H2 (first minus second harmonic)
  goes up with a soft, airy fold closure and down with a pressed one. The singer's
  formant (Sundberg) is extra energy around 2-4 kHz: the "ring" that carries.
- Auto-tune: snap each pitch frame to the nearest allowed note, ease the
  correction in at a "retune speed", leave vibrato around the centre, pass
  unpitched sound through; shift with a pitch-synchronous delay line (small
  corrections: the formant shift is under 6 %).

### Engines (pure, Node-tested, one of each)

| File | What |
|---|---|
| `js/pitch-detector.js` | `detect()` as before (Tuner, Woodshed, tone-in) + `candidates()`: every NSDF period in range, highest first, `pick` = the one `detect()` would take |
| `js/voice-dsp.js` (`SLVoiceDSP`) | `tracker()` fixed-lag Viterbi (3 hops late, ~32 ms); `tone()` CPP / H1-H2 / ring / centroid on 4096 samples; `summary()`, `words()` + `BANDS` |
| `js/voice-tune.js` (`SLVoiceTune`) | `allowed()`, `snap()` (hysteresis 15 c past half-way), `planner()` (live), `plan()` (a take, centred vibrato average), `shifter()`, `render()` |
| `js/voice-tune-worklet.js` | AudioWorklet `sl-voice-tune`: loads the three files above into the worklet scope (their UMD wrappers see `registerProcessor`) and tunes Hear myself live |

Tone bands (`SLVoiceDSP.BANDS`) are calibrated on synthetic voices (vibrato,
jitter, shimmer, breath noise) in `tests/voice-dsp.test.js`, NOT on Praat's scale
and NOT yet on Matt's real voice + UR24C: check them on the first real session.

### On the Voice page

- **Readouts** (left of the graph): target during a take, the note (spelled for
  the key), cents, a needle with the tolerance zone, "Sing a little higher / lower"
  or "In tune", Hz + scale degree (or the letter name when notes show as degrees),
  "not in the key", and tone chips (median of the last 0.8 s).
- **Note strip** under the graph: the last 8 notes held 150 ms or more (live), or
  the take's notes with their cents / missed (while a take is shown).
- **Feedback options** (folded): in tune within ±10 / ±25 / ±50 c (`vx.tol`; also
  the take's In tune %), notes as letters / degrees / Do-Re-Mi (`vx.names`),
  higher / lower arrows on / off (`vx.hints`).
- **The key**: a key-signature staff + key name in the card header, a
  `data-keylink` door to THE key picker (never a picker of its own). Bass clef for
  the Low / Mid octave, treble for High. The graph shades the key's lanes, the
  tonic in accent, labels in the chosen naming.
- **Score card**: Tone (CPP), Closure (soft / balanced / pressed), Ring, Color;
  the tip can be a tone tip (breathy, pressed, little ring) after the pitch ones.
- **Hear myself, headphones only**: the first On for an output (Settings' output
  id, or "default") shows "Headphones on?" with the output's name (speaker-like
  names get a stronger warning); "Yes" is remembered per output (`vx.hp`). The
  SQUEAL GUARD turns it Off when the input clips (>= 0.97) on a pure tone
  (clarity >= 0.95) for 6 blocks in a row (~0.25 s).
- **Auto-tune** (folded): Tune to the key / all 12 notes (`vx.atScale`), Speed
  0-400 ms (`vx.atSpeed`, default 40: robot / tight / natural / gentle), Amount
  (`vx.atAmt`), Keep vibrato (`vx.atVib`), **Tune what I hear** (since 2.8.9 the Auto-tune switch,
  live, through Hear myself: chan -> worklet -> side), **Play take tuned** and
  **Save tuned WAV** (the selected take, rendered once per setting, dashed line
  on the graph). The delay readout adds the tuner's delay (~10-30 ms).

## 2.6.3: key changes and a live score (the owner, 2026-12-18)

Asked for: "key changes need to be shown in the vocal trainer", "the trainer stats
should update live", "based on the key set", and "make key changes not a default".

- **Key changes** (the key can move while you sing: Follow Spotify's Key changes
  too, a lesson, a pick). Each move while listening goes into `keyLog` (ctx time)
  and into the take (`rec.keys` -> `take.keys`, `[{t, root, scale}]`, take time).
  The graph shades each part in its own key, draws an accent dashed line where it
  changed and the new key's name; the axis labels use the key at the right edge.
  The note strip gets a "-> E major" divider (live and in a take's notes). A take
  keeps its own key(s): its lanes, its spelling, its score and its tuning stay in
  the key it was sung in after you change the key.
- **The flag** `#vx-kc` under the header (no new picker, no new section):
  "Key change D major -> E major, up a whole step" for 8 s, only for a change
  INSIDE the song Follow Spotify plays (`App.nowPlaying.songKey().part`, heard or
  remembered; a new song, a pick or a jump back in the song is not flagged). When
  the app already knows the song's changes (`App.nowPlaying.keyParts()`, Key
  changes too on), the same flag counts in from 30 s ahead ("Key change in 0:12
  -> E major"), and from 5 s it pulses with whole seconds.
- **Live score**: the card fills in twice a second while you sing. Listening: your
  last 30 s, notes found as in Free. Recording: the take so far (the target notes
  that started, cut at now, the latency applied). After a take: the take. The
  heading says which ("Live: last 30 seconds", "Live: this take so far", "Your take").
- **Measured against the key** (`vx.against` 'key' default | 'any', Feedback
  options > Measure against): with no target notes a sung note is measured
  against the nearest note OF THE KEY of that moment (`SLVocalAnalysis` opts.keys).
  A C sung in D major is 100 c off its key note: it counts against In tune %, is
  "off key" on the strip (with its own name), adds to the card's "N off the key",
  and the readout says "Not in the key: go to C#4". Average off (sharp / flat)
  reads only the notes on the key, so a wrong note never reads as "sharp". With
  target notes the target is the reference, as before. Changing In tune within or
  Measure against scores the takes again (`vx.hist` keeps the first score).
- **Auto-tune** of a take uses the take's key(s) (`SLVoiceTune.plan` opts.keys:
  the key of each moment); live tuning follows the bar's key as it moves.
- **Key changes too starts Off** (`np.keys`, js/nowplaying.js): it follows a
  song's key changes only after you turn it on in the key menu.

## 2.8.1: warm-ups, rounds and My notes (the owner, 2026-12-19)

Asked for: "I can play and record piano notes on lumi or [MODX] and it keeps it in
tempo time and do a vocal recording to test accuracy and or do warm-ups like
interval, practice warm-ups etc. Preset ones would also be good but being able to
[record] my own is useful as well", "All while keeping that score card going
actively giving me feedback on my accuracy, tone etc". All of it is on Train >
Voice, in the Sing to row: no new page, no new section.

- **Warm-ups** (`WARMUPS` in js/vocal.js, `vx.wu`), written in scale DEGREES of the
  app key, so they follow the key and its scale (`exercise()` reads fb.root /
  fb.scale fresh): 5-note scale 1 2 3 4 5 4 3 2 1 (the key's own steps, so a
  pentatonic key walks its own five notes), Arpeggio 1 3 5 8 5 3 1, Interval ladder
  1-x-1 for x = 2..8, Octave + down 1 8 7 ... 1, Long tone (1, 8 beats), Slide 1 up
  5 down 1 (lip trill or siren; only the landing notes are targets). Every one but
  the 5-note scale reads the 7-note parent of a 5/6-note scale
  (`Theory.parentScale`). The old `vx.mode` 'scale' IS Warm-up (5-note scale by
  default), so nothing saved changes.
- **Rounds** (`vx.rounds` 1 | 3 | 5 | 8, `vx.dir` 'up' | 'down'): each round is the
  pattern a half step higher (lower), with GAP_BEATS (2) between rounds; the next
  round's first note sounds in that gap. `fitRounds` caps the rounds so a take stays
  under MAX_TAKE (90 s) at the tempo ("N fit in one take at X BPM"). Targets carry
  `round`; `targets.rounds` = `[{t, shift, midi}]`; a take keeps `rounds` (take
  time) and `ex` / `exName`; `vx.hist` gets `ex` and `rounds`.
- **My notes** (`vx.mine`, cap 40; `vx.mineSel`): **Play it in** counts in 4 clicks
  at met.bpm (the transport is claimed by 'vocal'), then takes `midi:note` from any
  keyboard (LUMI, MODX, ...; tone-in's silent notes and Scale-Lock-blocked notes are
  not keys; a note before the first beat is ignored). It stops by itself after a
  quiet bar (4 beats with no key down), after 8 beats with nothing played at all, or
  at 32 beats; or on Stop / Space / the remote's NEXT (Esc cancels).
  `quantize()` snaps starts and lengths to half beats (a chord keeps its top note, a
  note ends where the next begins, empty whole beats before the first note go), and
  the exercise is stored in BEATS `{b, l, m}` with its own bpm for reference, so it
  plays at any later tempo. Name it in place (no prompt dialogs), Save / Again /
  Cancel; Rename and Delete (tap twice) on the saved one. Rounds work for it too.
  Record waits while a play-in is open.
- **Live score per round**: the score card (live while you sing, as in 2.6.3) adds a
  Rounds list: each round's in-tune % (a missed note counts as 0; good >= 80 %, ok
  >= 60 %), the round you are on marked "now", and how high (low) you stayed in tune
  ("In tune (70%+) up to B4."). The tip names a round that stands out (by 15 points
  or more), skipping the one still sounding: "Round 3 (B3) went flat. Take a breath
  before it and think of the notes a little higher." Round notes are spelled in the
  round's own key (B♭3 in a round of B♭ major).
- **Auto-tune** of a take in rounds tunes each round in its own key (`takeTuneOpts`:
  the keys move half way through each gap).
- **The graph**: a dashed line before each round and its name ("Round 3 · B3", or
  shorter when the room is short: names never cover each other). A long take
  follows you: about 40 px a second, 40 % back and 60 % ahead (6 s on a phone, up to
  16 s on a wide window); target bars never draw over the note names.
- **LUMI**: the next target lights as before (`App.midi.guide`), rounds and My notes
  included.
- Fixed on the way: `label.field` is `inline-flex`, which beats the `hidden`
  attribute, so the Sing to row always showed Start octave AND Note (and would have
  shown every new field). `.vx-modes > label.field[hidden]` hides them now.

## 2.8.9: auto-tune in one tap (the owner, 2026-12-27)

He asked for key-based auto-tune on his mic inputs in his desktop Mixer, then moved it into soundLAB.
The tuner was here since 2.6.0, but two switches deep in a fold.

- **Auto-tune: Off | Natural | Strong** (`#vx-atlive`) sits beside Hear myself. Natural = 120 ms, 100 %,
  vibrato kept; Strong = 10 ms, 100 %, vibrato flattened. They write the settings the sliders in
  **Auto-tune settings** write, and the switch shows what the sliders say (over 60 ms = Natural).
- It turns Hear myself on by itself (headphones question first). Its Off turns Hear myself off again only
  if it turned it on. Hear myself Off, Stop listening and leaving the page turn it off. Never stored.
- The key is the app key, so Follow Spotify's song key and its key changes reach the live tuner.
- **Two voices**: the UR24C's MIX knob plays the plain voice; the line under Hear myself says to turn it
  to DAW while the tuner runs.
- **Less delay**: `shifter(sr, {live: true})` keeps the read head 0 to 1.25 periods behind the voice (at
  150 Hz: 3.7-5.1 ms on average, 8.4 at most; it was about 17) and brings it back in quiet moments.

## 2.8.6: the score in parts, sliding into home (the owner, 2026-12-21)

Asked for: "vocal trainer score should consider 'sliding into home' for the score
overall. there should be more metric and complex scoring. sub sets of score", and of
the big grid of note tiles after a take: "this isn't helpful. make it available ...
maybe way down the page but it's not a priority info".

Research (2026-12-21): listeners judge a sung note by its steady centre far more than
by how it starts (Larrouy-Maestri & Pfordresher: start scoops of ~60-75 c in the
first ~220 ms are heard as in tune, while a note that falls off its end is judged
worst); singing assessment scores pitch, rhythm, vibrato, voice quality and volume
apart (NUS PESnQ); tutors give full pitch marks within about a third of a half step.

How a note is read now (`noteStats` in js/vocal-analysis.js):
- **Way in and home.** A note LANDS when a light line (40 ms smoothing) stays within
  ±50 c for 0.1 s (`landAt`; a wide vibrato falls back to the 0.12 s line held
  0.2 s). Before that is the way in; after it is home. In tune, the offset, the
  wobble and the drift are read on HOME only (`inTuneAll` keeps the old whole-note
  number), so a slide into a note no longer counts as out of tune.
- **The way in** (`wayIn`): where it started (median of the first 3 frames), turns
  (swings past ±25 c before landing), overshoot past the note (beyond the vibrato's
  width), and a kind: `direct` (started within 50 c, landed in 60 ms), `slide`,
  `over` (overshoot > 35 c), `hunt` (2+ turns), `none` (never landed).
  `slideScore`: 1 when landed within 0.15 s, 0.85 by 0.3 s, 0.3 by 0.6 s, 0 by
  1.2 s; overshoot and hunting take some off; never landed = 0.
- **Falling off the end** (`fallOff`): the voice stops (nothing voiced right after)
  and the last 0.2 s dropped 60 c or more below the note. Those frames are left out
  of home; the note counts in `falls`.

The card (`c.subs`, each 0-100 or null): **Pitch** = 0.7 in tune + 0.3 how close the
average is (5-35 c); **Sliding into home** = the mean slideScore; **Steady** =
wobble (0.55), drift (0.2), ends held (0.25); **Timing** (takes with target notes) =
the onsets (0.65) + how much of each note was held (0.35); **Tone** = the tone words'
bands (clear x2, closure, ring). The grade = `WEIGHTS` {pitch 35, slide 20, steady 15,
timing 15, tone 15} over the parts present, times the share of target notes sung.
The tip goes to the weakest part under 80 (input problems and missed notes first):
"Your slides land late ...", "You search for the note ...", "You drop off the ends
of notes ...", "Hold each note its full length ...". `c.slides` {landed, of, direct,
slide, over, hunt, none, from, time}, `c.falls`, `c.held`, `c.spread` carry the
numbers. Each part shows a bar, its score and one line ("lands in 120 ms · 6 clean
slides · 1 overshot"). `vx.hist` keeps `subs` and `falls`. Rounds weigh each note by
its home frames.

## 2.8.6: Hear myself's own sound engine + the crackle guard (the owner, 2026-12-21)

Asked for: "look into why the mic is crackling with what my sidetone hears. smooth
that out". Read on his PC (Remote Control, read only): the voice comes in on the
UR24C at 44.1 kHz and goes out on a monitor over HDMI at 48 kHz (two clocks), the PC
was busy, and Hear myself rode on the app's shared AudioContext (the smallest buffer
the PC allows, latencyHint 0.005, kept small for the keys) with a 1.1 s reverb.

- **Its own AudioContext** (`st` in js/vocal.js; `stOpen` / `stClose`), opened with
  Hear myself On and closed with Off, at the input track's sample rate (no
  resampling on the way in), on the chosen output (`audio.outId`, setSinkId). Chain:
  MediaStreamSource -> the crackle guard -> [live auto-tune] -> level -> volume
  (`app.vol`) -> 0.5 -> the app's soft clip curve (`App.softClipCurve`) ->
  speakers; the room (Room > 0 only) hangs off the level. Gains move with
  setTargetAtTime (no clicks at On / Off / a level change).
- **Its buffer grows by itself**: `ST_LAT` = 'interactive', 0.03, 0.06 s. Three
  output underruns (`AudioContext.playbackStats`, Chrome 146+) within 15 s, after the
  first 3 s, make the engine again one step bigger (`stGrow`); `vx.stLat[output]`
  keeps the step for the next start, and three calm minutes store a step smaller.
- **The crackle guard** (js/sidetone-dsp.js `SLSidetone.smoother`, in the AudioWorklet
  'sl-sidetone' = js/sidetone-worklet.js; pure, Node-tested): Chrome hands a
  MediaStream to Web Audio through a FIFO with no cushion and no drift correction;
  when it runs dry it plays a block of EXACT ZEROS (a hard gap = a click, many =
  crackle). The guard looks one render block (128 samples) ahead; a run of 24+ zeros
  on every channel is a gap (no live sound holds digital zero that long), and it is
  played as a loop of what was just heard: whole voice periods read from the input
  just before the gap (`periodAt`, normalized autocorrelation; the page's pitch,
  `stPeriod`, only narrows the search), 10 ms when nothing repeats, crossfaded in
  and out (64 samples), faded to silence after 30 ms (a real stop). Away from gaps
  the output IS the input, one block late. A gap is COUNTED (for "Crackle guard:
  smoothed N gaps in the last minute") when it ends within 30 ms and cut into a
  sound above -60 dBFS: digital silence is played over the same way but is no
  dropout. Every gap adds a block of delay in Chrome's FIFO, so after 10 minutes on,
  at 1.5 s of quiet, the input node is made again (`stReset`).
- **#vx-lat** says what happens: the delay (its own context's buffers + the input +
  the guard's block + the tuner), "Crackle guard: on." / "smoothed N gaps ...", "Your
  PC fell behind, so the buffer is bigger now.", at the biggest buffer with trouble:
  use the UR24C MIX knob, and first of all a CLIPPING input (a peak at full scale on
  the chosen side): "turn the UR24C input 2 gain knob down a little".
- Without AudioWorklet the chosen side goes straight through (no guard).
- Hooks: `SLVocal.hearMyself()` (ready, smooth, rate, hint, level, holes, under,
  drops, resets, room, vol, ...), `SLVocal.stTest` {mute, hits, age, quiet, clip,
  tick, heard}.

## Fits the rest of soundLAB (no separate corner)

- **Same input** as Settings > Sound input, same key/scale/tempo as the context bar,
  guide notes in the Keys page's piano voice.
- **Key lights / LUMI**: during a scale or hold take, the sounding target and the next
  one light through the one keybed guide (`App.midi.guide`), like Songs and Woodshed.
- **Practice progress**: every take with at least 1 s of singing is a `voice` session
  (`mode: 'voice'`, sung seconds, in-tune notes as matched) in `App.practiceProgress`,
  so streaks, the daily goal and XP count singing.
- **Practice Plan**: a teacher line with sing / singing / vocal / lip trills / sirens /
  pitch matching becomes a "Sing with the pitch line" block that opens Voice. It is
  shared (shows for any Learn category); it completes on a finished take with notes in
  tune or the block's minutes of singing. Sight-singing stays a listed gap.
- **Controller remote**: NEXT = Record / Stop.

Stops on: page leave, app hidden, a foreign `transport:claim`. Remote: NEXT = Record/Stop.

## Tests

- `tests/voice-dsp.test.js` (pure Node): candidates, the tracker (octave slips,
  gaps, real leaps, a sung line), tone words on clean / airy / breathy / soft /
  pressed / ringing voices, snapping + hysteresis, speed, amount, a take tuned
  (+40 / -35 / +45 c land on the key's notes), keep vibrato, noise untouched,
  in time with the original, the live delay.
- `tests/vocal.test.js` also covers 2.6.0: key signatures, the door, feedback
  options, the note strip + tone chips, the headphones question, the squeal guard,
  a take tuned, the worklet tuning A3 +40 c offline, and the Auto-tune switch in
  Hear myself.

- 2.6.3: `tests/vocal-analysis.test.js` "measured against the key" (keys, a change
  inside a take, offKey, the tip, offset from the notes on the key);
  `tests/voice-dsp.test.js` "a take with a key change"; `tests/vocal.test.js` the
  flag, the key log, the divider, the count-in, a take across a key change (keys,
  score, tuning, strip), the live card (listening + recording), Measure against;
  `tests/keychange.test.js` Off by default, the Voice page's flag + count-in with
  the fake Spotify Link.
- 2.8.1: `tests/vocal.test.js` "warm-ups (degrees of the key) and rounds" (every
  pattern, rounds up and down, what fits in a take, a pentatonic key, each mode's
  fields), "a take in rounds, scored live per round" (the live rows, per-round
  scores, the tip, the reach, tuning per round, the history, the graph's round
  names at 600 and 232 px), "My notes, played in on the keys" (count-in, keys in
  real time, tone-in and Scale Lock notes left out, a chord, the auto stop,
  snapping, naming, beats at another tempo, Rename, Delete).
- 2.8.6: `tests/vocal-analysis.test.js` "sliding into home" (direct, a slow slide,
  hunting, overshoot, never landed, a slide with vibrato), "falling off the end of a
  note", "the sub-scores and the grade"; `tests/sidetone.test.js` (pure Node, the
  crackle guard: gaps in a vowel, no pitch given, a long dropout, nothing to fill,
  the side pick, any block size, stats, what counts as a gap); `tests/vocal.test.js`
  "Hear myself has a sound engine of its own" (its own context at the input's rate,
  the room in and out, gaps and clipping named, volume, the buffer growing, a step
  smaller after calm, the input node made again), the worklet offline, and "the
  score in parts first, the rest folded, the note tiles at the end".
- `tests/vocal-analysis.test.js` (pure Node): metrics on synthetic frames.
- `tests/vocal.test.js`: the page on Chromium's fake device (no open by itself,
  side pick, sidetone only while On, take + card + WAV, scale targets, release on leave).
- `tests/vocal-sung.test.js`: a generated stereo WAV (guitar left, sung A3 +10 c with
  vibrato right) played as the fake capture; the score must find +10 c, the vibrato,
  and the guitar an octave down on Left.

## 2.8.5: karaoke (Sing to: Spotify song)

The owner (2026-12-21): "vocal trainer should take in Spotify lyrics and try to assign charts from them
(like how Ultimate Guitar has charts?) ... maybe just lyrics no notes ... a karaoke option maybe with notes".
His pick on the plan card: words + chords over the words + melody from his own take.

- js/karaoke.js (App.karaoke / SLKaraoke), mounted by js/vocal.js into #vx-kar while vx.mode = 'song'.
  Not a page and not a second listener: the frames come from vocal.js push().
- WORDS: LRCLIB (https://lrclib.net/api/get by artist + title + duration, else /api/search with a cleaned
  title). Free, no key, timed LRC lines. Spotify's own lyrics (Musixmatch) and Ultimate Guitar have no
  public API: never scrape them, never use the owner's UG login. Kept in kar.lyr (40 songs; "none" is
  asked again after a day).
- WHERE: App.nowPlaying.chordList().pos (Spotify Link). The current line is the last one that started
  (0.15 s lead); its words light up at about the speed they are sung.
- CHORDS: chordList().list (Active chords, heard or remembered) placed over the word at the chord's
  share of the line's time, weighted by letters; the chord sounding at a line's start sits on its first
  word. Spelled in the song's key. kar.show = words | chords | melody (default chords).
- MELODY: a 'song' take carries take.song {id, pos0}; "Use my take as the melody" keeps its held notes
  (the note strip's rule, >= 150 ms) in song seconds in kar.mel[song] (30 songs), replacing only the
  stretch that take covered. The strip draws bars around now and the voice line (green within half a
  note of the bar).
- SCORING is unchanged: a 'song' take has no targets, so it is scored like Free, against the key
  (Follow Spotify sets the key, key changes included).
- Suite karaoke (pure Node + the fake Spotify Link + a fake LRCLIB on page.route).
