# Voice trainer (page `vocal`, Train > Voice)

Plan and research: Music-Studio/soundlab/VOCAL-TRAINER-PLAN.md (project files).
Built: **part A, Sing & see** (2.x beta) and, in 2.6.0, **listening + feedback +
auto-tune** (below). Parts B (range + warm-ups), C (harmony finder), D (band
three-part), E (progress) are planned, not built.

## What it does

1. **Start listening** opens the shared input (`App.audioIn.hold('vocal')`), the
   device picked in Settings. Nothing opens by itself.
2. **My voice is on**: Left (input 1) / Right (input 2, default) / Both. A UR24C
   arrives as one stereo input; the L/R meters show which side moves.
3. **Sing to**: 5-note scale (1-2-3-4-5-4-3-2-1 of the context bar's key and scale,
   from the Low/Mid/High octave, one beat each at the shared tempo, 50-140 bpm),
   Hold a note (4 beats), or Free (the held notes are found afterwards).
   Guide notes: play along, or only the first note in the count-in.
4. **Pitch line** (`#vx-graph`): your voice over the target bars; green within
   25 cents, yellow within 50, red past that. After a take the graph shows the take
   (tap it to go back to live).
5. **Record** (Space): one-bar count-in, then the pattern; stops by itself. Free
   takes stop on Stop (max 90 s).
6. **Score card** (`js/vocal-analysis.js`, pure): grade 0-100, in tune % (vibrato
   centre within 25 c), average off, landing time, steadiness, drift, vibrato rate
   and width, timing (scale), notes sung, loudness + spread, clipping, noise under
   the voice, clear vs breathy (NSDF clarity), and one tip.
7. **Takes**: last 8 in memory (kept ones stay), play alone or with the notes, keep,
   save WAV, delete. Scores (no audio) go to `vx.hist` (cap 200).
8. **Hear myself**: chosen side -> level (`vx.stGain`) + small room (`vx.stVerb`) ->
   master. Off on every visit; shows the delay soundLAB adds and points to the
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
  (`vx.atAmt`), Keep vibrato (`vx.atVib`), **Tune what I hear** (`vx.atLive`,
  live, through Hear myself: chan -> worklet -> side), **Play take tuned** and
  **Save tuned WAV** (the selected take, rendered once per setting, dashed line
  on the graph). The delay readout adds the tuner's delay (~10-30 ms).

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
  a take tuned, the worklet tuning A3 +40 c offline, and Tune what I hear in
  Hear myself.

- `tests/vocal-analysis.test.js` (pure Node): metrics on synthetic frames.
- `tests/vocal.test.js`: the page on Chromium's fake device (no open by itself,
  side pick, sidetone only while On, take + card + WAV, scale targets, release on leave).
- `tests/vocal-sung.test.js`: a generated stereo WAV (guitar left, sung A3 +10 c with
  vibrato right) played as the fake capture; the score must find +10 c, the vibrato,
  and the guitar an octave down on Left.
