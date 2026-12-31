# soundLAB 2.0 — instrument matrix (Phase B0)

First written 2026-11-14 (pull request #105, never merged). **Redone 2026-12-18 on today's beta, soundLAB
2.6.2** (`v2` with the Studio gone, the three folds, Follow Spotify, the Song tutorial, sheet music and the Gear
space). Every cell, count and finding below was checked again on that code; the section "What changed since the
November version" near the end lists what moved.

**Since 3.0 (2026-12-31)** the sections have other names and Gear is one of them: Practice (Exercises,
Plan, Woodshed, Circle), Guitar (Neck, Chords, Tab, Notation, Tuner), Keys (Piano, Charts, Pads), Voice,
Songs (Songs, Jam) and Gear (Synth, Live sets, Helix, Beat Pad, MIDI). Where this page says Learn, Play or
Train, read it so: Learn > Exercises, Plan or Circle and Train > Woodshed are in Practice; Learn > Chords
and Train > Tuner are in Guitar; Train > Voice is Voice; Play > Songs or Jam is Songs. The move itself
changed no cell of the table: the page ids are the same. A learning tool that 3.0 adds or changes gets its
line in the change list at the end.

The roadmap says: "Four instruments, one kit. Guitar, bass (incl. 5-string fretless), keys and drums each
get lessons, exercises, Woodshed, Help levels, plan blocks and progress. Note input on every practice page:
audio interface direct input (pitch detection), any MIDI source (incl. a MIDI guitar), and later the FL
track's audio." (`docs/ROADMAP-2.0.md`, Decisions.)

This page shows how far each instrument is from that today, and turns every gap into a task for Phase C.

**The short version.** Keys has the whole kit. Guitar has its pages (Neck, Tab, Notation, Songs, Jam, Tuner),
but the Neck does not check what you play and none of those pages counts toward your progress. Drums has
all 40 rudiments, graded for timing, and little else. Bass has almost nothing of its own: no neck, no
lessons, and the app cannot hear its two lowest strings. Its one new piece since November is a chord box per
chord of a Spotify song (the Song tutorial). There is nothing at all for a five-string or a fretless bass.

## How to read the table

- **Works**: made for this instrument and usable as intended.
- **Partly**: you can use it, with the limit named in the cell.
- **Missing**: nothing is made for this instrument's own playing. A shared page may still open.
- **—**: does not apply to this instrument.
- **→ and a number** at the end of a cell: the task below that closes this gap. Every "Partly" and every
  "Missing" cell has one, or says "no task" with the reason under the table.

Of the 56 cells, 15 work, 27 work partly, 10 are missing and 4 do not apply. (November: 26 partly and 11
missing; the bass Songs cell moved from Missing to Partly with the Song tutorial.)

## The matrix

| | Guitar | Bass | Keys | Drums |
|---|---|---|---|---|
| **Lessons** | **Missing.** The Neck page plays a scale for you; it does not listen or score. → 5 | **Missing.** → 12 | **Works.** 25 scale lessons, 10 speed levels each, one hand at a time. The find-the-note and play-the-chord drills light the LUMI in Exercises. | **Partly.** All 40 rudiments are in the Woodshed, as a list, not as a course. → 18, 19 |
| **Exercises** | **Partly.** 111 levels; 4 of them are on the neck. → 7 | **Partly.** The same, on a four-string neck picture (E A D G). No five-string. → 14 | **Works.** 137 levels. | **Missing.** 10 levels about chords and key signatures. Nothing about rhythm. → 20 |
| **Woodshed** | **Partly.** A pentatonic exercise, "+ Scale" in guitar, tab paste, a tab view, the Mic. → 23 | **Partly.** Your runs count for bass, but every exercise is a piano or guitar one. → 15, 23 | **Works.** | **Partly.** Rudiments are graded for timing. Which hand and which drum are not checked. → 16 |
| **Help levels** | **Missing.** The neck looks the same at every level. → 6 | **Missing.** → 6, 10 (the bass neck is the same drawing) | **Works.** | **Missing.** → 17 |
| **Plan blocks** | **Partly.** A scale line in a teacher plan opens the Neck, but that block can never be ticked off. The practice session has two guitar sessions (Tuner, the Neck runner, one-minute changes, the weak-spot map, Woodshed, Jam), ticked off by your check-in, not by what you played. → 4, 22 | **Partly.** A scale line finds nothing. The practice session has a bass session (Tuner, a fretboard level, Jam, Woodshed), ticked off by your check-in. → 22 | **Works.** A scale line opens the exact lesson; once you accept a teacher plan, the practice session's keys blocks are its items. | **Partly.** "Rudiments" opens the Woodshed list, not the rudiment named. A beat finds nothing. No drums in the practice session. → 22 |
| **Progress / XP** | **Partly.** Exercises and Woodshed count. Neck, Chords (one-minute changes too), Jam and Songs do not. → 4 | **Partly.** The same. → 4 | **Works.** Lessons, Exercises and Woodshed count. | **Partly.** Rudiments count. Pads do not. → 4, 17 |
| **Note input by audio** | **Partly.** Single notes over the whole guitar range. No chords. → 9 (strums are counted; chords: no task, see below) | **Partly.** The D and G strings only. The E string, the A string and a low B are not heard. → 2 | **Partly.** Single notes only. Keys use MIDI. No task, see below | **Partly.** A loud hit counts, in the Woodshed only. It cannot tell drums apart. → 16, 17 |
| **Note input by MIDI** | **Partly.** A MIDI guitar with one channel per string is found by one strum, and the Neck lights the string and fret you played. Exercises and the Woodshed still grade the pitch only. → 3 | **Partly.** A MIDI bass is heard as if it were a keyboard. The string is not known. → 3 | **Works.** | **Partly.** A pad controller plays Pads. In the Woodshed any note is a hit. → 16 |
| **On-screen instrument** | **Works.** Neck, Tab, Notation; five tunings. | **Missing.** No bass neck: not 4-string, not 5-string, not fretless. → 10, 11 | **Works.** Piano, with right hand, left hand or both. | **Partly.** Eight pads to play, nothing to follow, and no Record or Play loop since 2.5.0. → 17 |
| **LUMI lights** | **Partly.** The lights follow the Neck runner, Songs and the Song tutorial (this chord and the next). Chords lights this chord, not the next. → 25 | — (no bass page yet) | **Works.** | **Partly.** Pads light their eight keys. No "this pad next". → 17 |
| **Tuner** | **Works.** | **Partly.** It reads the D and G strings. No bass string guide. → 13 | — | — |
| **Songs** | **Works.** Tab and MIDI, looping bars; chord boxes for the Spotify song in the Song tutorial. | **Partly.** The Song tutorial draws each chord of the Spotify song for bass (root, fifth and octave on four strings) and loops a part. Bass tab is refused; a MIDI bass line is moved up onto a guitar. → 15 | **Partly.** The Song tutorial shows and lights each chord; a score or (since 2.6.1) printed sheet music can go to the synth or the Woodshed. The page shows guitar tab. No task in Phase C, see below | **Missing.** Drum tracks are dropped. → 26 |
| **Jam** | **Works.** The neck follows the chord. | **Partly.** Mute the band's bass and play. Nothing shows your part. → 24 | **Works.** | **Partly.** Mute the band's drums and play on Pads. Nothing shows the beat. → 24 |
| **Charts** | **Missing.** Keyboards only. → 8 | **Missing.** A bass line can be written, on a keyboard picture. → 8 | **Works.** | — |

**Gaps without a task, and why.** Of the 37 gap cells, 35 lead to at least one task. Two do not:

- *Keys · note input by audio.* A piano played into a microphone is mostly chords, and telling the notes of a
  chord apart is research, not a setting. Single notes are heard today, and keys are played over MIDI. The
  same limit is why guitar chords by audio have no task: task 9 counts strums and says so.
- *Keys · Songs.* The Songs page is rebuilt as a library in Phase G of the roadmap ("MusicXML/MIDI → Woodshed,
  per-song progress"). Until then a keys player sends a score, or since 2.6.1 a PDF or photo of printed sheet
  music, to the Woodshed from the Songs page, and the Song tutorial covers the chords of a Spotify song.

Two tasks answer the roadmap's words rather than a cell of the table: 1 (one instrument table) and 21 (more
kinds of Keys lesson).

**Five-string and fretless bass:** nothing exists in any row. The only bass tuning in the app is E A D G,
inside the Exercises questions and the Song tutorial's bass boxes.

## Four findings behind most of the gaps

1. **The app cannot hear a bass below its D string.** Three of the four listeners (the app-wide "Show
   notes" input, the Woodshed's Mic, the Tuner) stop at 60, 60 and 55 Hz. A bass E string is 41 Hz, the A
   string 55 Hz, a five-string's low B 31 Hz. The fourth listener (Woodshed › Guided performance › Audio)
   starts at C2 (65 Hz) and finds them only after you type a lower note into its range settings. The
   detector can do it when it is given a longer listening window, so this is a setting to fix, not a new
   invention. It has not been tried with a real bass. (The Voice page's own tracker, 2.6.0, is tuned for
   singing and is not a fourth instrument listener.)
2. **A MIDI guitar's string is known on the Neck, but not when you are graded.** A guitar that sends each
   string on its own channel is found by one strum, and the Neck lights the one string and fret you played.
   Exercises and the Woodshed still hear only the pitch, so "find it on the A string" accepts any string
   (Exercises checks the string only for a tap on the on-screen neck). A bass is not covered. Pitch bend is
   ignored by default, which suits a guitar. Not tried with a real MIDI guitar.
3. **The Help level is for keys only.** Full, Colors, Target, Tonic and None change the Piano page, the Keys
   lessons and the key lights. The neck and the pads do not react to it.
4. **Only five places keep score.** Exercises, Keys lessons, Woodshed runs and Guided performance write
   progress for every instrument; the Voice page's takes write it for Voice. Time on the Neck, Chords, Jam,
   Songs, Pads, Charts and the Tuner counts for nothing, for any instrument. The practice session's check-ins
   keep their own day log and streak (`ps.log`), apart from the XP ledger.

Two things are better than the roadmap assumes. The drum rudiments are already there: all 40, with sticking,
accents, flams and drags, and a tempo that climbs when you play well. And each instrument already has its own
XP, streak and daily goal.

## The other three Learn categories

The instrument picker on the Learn pages has seven entries. Besides the four instruments:

- **Synth** has exactly the same exercises and lessons as Piano and keeps its own, separate progress. Its
  one extra is "Synth keyboard", which opens the Piano page with the last synth sound (the Synth page under
  Keys is gone since 2.5.2; the Keyboard sound picker on Piano does that job).
- **Voice** is for singers: the shared reading, ear and theory exercises, and a page of its own, Train >
  Voice. You sing a five-note scale, hold a note or sing freely, see your pitch as a line over the targets and
  get a score for each take. Since 2.6.0 it also reads the tone of your voice, shows the note, the scale
  degree and the key signature, and tunes a take (or you live) to the key. Takes count toward your streak and
  daily goal, a "sing" line in a plan opens the page, and the practice session has Voice and "sing with"
  blocks. Range, warm-ups and harmony are planned there, not built.
- **Other** is for any instrument not on the list: the shared exercises, and a place for its progress.

## The gap list: task candidates for Phase C

Size: **S** = about a day. **M** = several days, one pull request. **L** = more than one pull request.
"Asked for by" names the roadmap line.

### Groundwork (several tasks below need these)

| # | Task | What you get | Size | Needs first | Asked for by |
|---|---|---|---|---|---|
| 1 | One instrument table | You choose "Bass, 5 strings, fretless" once. Every page then knows the strings, the tuning, the lowest note and the clef. | M | your answers to questions 1 and 2 | "Four instruments, one kit … bass (incl. 5-string fretless)" |
| 2 | One listener, with a range per instrument | A bass is heard down to its low E, a five-string down to low B, on every page, with one switch. | M | 1; a real bass to test with | "audio interface direct input (pitch detection)" |
| 3 | MIDI guitar: use the string when grading | The first half is done (found by one strum, string and fret shown on the Neck). Left: "find it on the A string" is really checked in Exercises, the Woodshed can ask for a position, and a MIDI bass with four or five channels is understood. | S–M | a MIDI guitar to test with | "any MIDI source (incl. a MIDI guitar)" |
| 4 | Progress from every practice page | Time on the Neck, on Pads, in Jam and on the one-minute changes counts toward your streak and daily goal. | S per page | — | "each get … progress" |

### Guitar

| # | Task | What you get | Size | Needs first | Asked for by |
|---|---|---|---|---|---|
| 5 | Neck lessons that listen | Scale lessons on the neck with speed levels and a pass mark, graded from a MIDI guitar or the interface, like the Keys lessons. | L | the new neck from Phase B; 2 | "each get lessons" |
| 6 | Help level on the neck | Full, Colors, Target, Tonic and None mean the same on the neck as on the keys. | S–M | the new neck from Phase B | "each get … Help levels" |
| 7 | Neck exercises beyond note names | Play the interval, the chord tones and the scale on the neck. Staff questions answered on a neck instead of a keyboard. | M | — | Phase C: "Exercises upgrades" |
| 8 | Chord charts on the neck | The chart maker with a guitar or a bass neck, in the same file format. | M–L | the new neck from Phase B; 10 for the bass neck | "a guitar-neck chart reuses the same format later (Phase C)" |
| 9 | One-minute chord changes as a real drill | The card on Chords (since 2.5.1) counts changes from your playing instead of the space bar or the pedal, keeps a record per chord pair and gives XP. | M | 3. Limit: through the interface the app can count strums but cannot tell chords apart. | "The one-minute chord changes become a real Exercises drill in Phase C" |

### Bass

| # | Task | What you get | Size | Needs first | Asked for by |
|---|---|---|---|---|---|
| 10 | A bass neck with 4 or 5 strings | Neck, Tab and Notation for bass: E A D G or B E A D G, bass clef, bass tunings. | L | 1; the new neck from Phase B | "bass (incl. 5-string fretless)" |
| 11 | Fretless neck and intonation practice | A neck without fret wires. Long-tone practice that shows how many cents sharp or flat you are. | M | 2, 10; your answer to question 3 | "5-string fretless" |
| 12 | Bass lessons | Root and fifth, octave shapes, scales in one position, walking patterns over a blues, with levels. | M | 5, 10 | Phase C: "bass lessons" |
| 13 | Bass in the Tuner | Bass tunings in the string guide. The needle reads low E and low B. | S | 1, 2 | Tuner is on the keep list |
| 14 | Bass in Exercises | The five-string neck in questions. Bass topics: root and fifth, octaves, reading a bass line. | M | 1 | "each get … exercises" |
| 15 | Bass in the Woodshed and Songs | Scale exercises in the bass register, four- and five-line bass tab, a bass tab view, bass lines left in their own octave, five-string boxes in the Song tutorial. | M | 1, 2. The Songs half can wait for Phase G. | "each get … Woodshed" |

### Drums

| # | Task | What you get | Size | Needs first | Asked for by |
|---|---|---|---|---|---|
| 16 | Grade which drum and which hand | A kick on a snare stroke is a miss. Right and left are told apart. A drum MIDI file shows each drum in its own lane. | M | — | Phase C: "drum rudiments (Pads + Woodshed drums)" |
| 17 | Pads rebuilt as rhythm practice | The pattern lights up on the pads, you play it, it is graded. Record and Play loop come back (the roadmap's promise when 2.5.0 took them off). The Help level decides how much the pads show: names and the next pad, only the next pad, or nothing. A hit heard through the microphone counts here as it does in the Woodshed. Time on Pads counts toward your goal. | L | 16; the new pads from Phase B | "Pads (rebuilt as rhythm practice: drum rudiments)"; "each get … Help levels" |
| 18 | A rudiment course | The 40 rudiments in an order, with a pass mark that opens the next one. | M | 16 | Phase C: "drum rudiments" |
| 19 | Beats and fills | Rock, sixteenth-note, shuffle and fill patterns to practice at a rising tempo. | M | 16, 17 | "each get lessons" |
| 20 | Rhythm exercises | A Rhythm topic in Exercises: note values, counting, time signatures, tap the rhythm back. For drummers and for everyone else. | L | — | "each get … exercises" |

### Keys and the shared pages

| # | Task | What you get | Size | Needs first | Asked for by |
|---|---|---|---|---|---|
| 21 | More kinds of Keys lesson | Arpeggios, chords, and hands together in the graded lessons (the Piano runner plays both hands since 2.5.7; the lessons still set one hand, and a plan line that asks for hands together is a gap). | L | — | Phase C: "Keys + Exercises upgrades" |
| 22 | Plan blocks for every instrument | "G major scale" opens the bass lesson for a bassist. "Paradiddles" opens that rudiment. "Rock beat" opens the beat. A practice-session block is ticked off by what you played, and drums get a session. | M | 5, 12, 17, 18. Overlaps Phase D ("Plan upgrade"). | "each get … plan blocks" |
| 23 | The Woodshed follows your instrument | What fits your instrument comes first. "+ Scale" is in your range. The Mic is offered for every piece. | S–M | 1 | "each get … Woodshed" |
| 24 | Jam for the player | "I play: bass" mutes that band member and shows your part: roots and fifths on the bass neck, the beat on the pads. | M | 10, 17 | Phase C: "slim Jam" |
| 25 | Next chord on the lights | The Chords page lights this chord and blinks the next one, the way the Song tutorial already does for a Spotify song. | S | —. May belong to Phase E. | "Chords (now + next chord on the LUMI)" |
| 26 | Drum tracks in Songs | The drum track of a MIDI file is kept, shown in lanes, loops with the song and can go to the Woodshed. | M | 16. Can wait for Phase G. | Songs is on the keep list; "each get … Woodshed" |

### A sensible order

1. Groundwork 1 and 2. Most bass tasks wait for them.
2. Drums 16, 17, 18. Most of the engine exists already, so this is the quickest full kit.
3. Guitar 5 and 6.
4. Bass 10, 12, 13, then 11.
5. The rest, as the plan and the songs phases reach them.

### For the developer: files per task

Files as of soundLAB 2.6.2. The roadmap lines named in November no longer match; the "Asked for by" column
quotes them instead.

| # | Files the task would touch |
|---|---|
| 1 | `js/theory.js` (`TUNINGS`), `js/learn-instruments.js`, one new stored setting; the seven category names are written out in four files (see "Categories" below) |
| 2 | `js/tonein.js`, `js/practice-input.js`, `js/woodshed.js` (its Mic), `js/tuner.js`, `js/performance-player.js` (range defaults) |
| 3 | `js/midi.js`, `js/midiguitar.js`, `js/fretboard.js`, `js/quiz.js` (`inputNote`), `js/settings.js` |
| 4 | `js/fretboard.js`, `js/pads.js`, `js/jam.js`, `js/chords.js` (the one-minute changes card) |
| 5 | a new lesson file modelled on `js/keylessons.js`; `js/fretboard.js` (the runner); `js/practiceplan.js` |
| 6 | `js/fretboard.js`, `js/chords.js` |
| 7 | `js/quiz.js`, `js/learn-instruments.js` |
| 8 | `js/chordchart.js`, a neck diagram (the Song tutorial's chord boxes in `js/songtutor.js` are a start) |
| 9 | `js/chords.js` (`#ch-cc-card`), `js/quiz.js`; changes `tests/chordchanges.test.js` |
| 10 | `js/fretboard.js` (six strings are written into many places), `js/theory.js`, `css/` |
| 11 | `js/fretboard.js`, `js/practice-input.js`, `js/tuner.js` |
| 12 | the lesson file of task 5, a bass lesson list |
| 13 | `js/tuner.js`, `js/theory.js` |
| 14 | `js/quiz.js` |
| 15 | `js/woodshed.js`, `js/songs.js`, `js/songtutor.js` (`bassFrets`) |
| 16 | `js/woodshed.js`, `js/pads.js`; changes `tests/performance-import.test.js` |
| 17 | `js/pads.js`, the grading part of `js/woodshed.js`; changes `tests/trim.test.js` (it checks that Record and Play loop are gone) |
| 18 | `js/woodshed.js`, a lesson list |
| 19 | pattern data; `js/woodshed.js` or the Pads engine |
| 20 | `js/quiz.js`, `js/learn-instruments.js`; changes `tests/learn-instruments.test.js` |
| 21 | `js/keylessons.js`, `js/piano.js` (the hands), `js/practiceplan.js` |
| 22 | `js/practiceplan.js`, `js/practicesession.js` (`TEMPLATES`), an "open this piece" hook in `js/woodshed.js` |
| 23 | `js/woodshed.js` |
| 24 | `js/jam.js`, `js/fretboard.js`, `js/pads.js` |
| 25 | `js/chords.js` |
| 26 | `js/songs.js` (its MIDI reader drops the drum channel), `js/woodshed.js` |

## Decisions for you

None of these is needed before Phase C starts. Work can start on the recommended answers; say so where you want
something else.

1. **Does "Synth" stay in the instrument picker?** Recommended: no. Show Guitar, Bass, Keys and Drums, with
   Voice and Other behind "More". Piano and Synth have the same content, and two entries split your keys
   progress in two. Progress already saved under Synth is kept and shown with Keys. (Task 1.)
2. **Where does bass live?** The Practice tab bar has five tabs: Learn, Guitar, Keys, Play, Train (Gear holds
   Synth and Helix since 2.6.2). Recommended: bass shares the Guitar tab. Neck, Tab and Notation draw whichever
   instrument you chose.
3. **What should "fretless" do?** Recommended: first a neck drawn without fret wires that otherwise works
   like the fretted one. Intonation practice with a cents display comes after it (task 11).
4. **Where do drums live?** Recommended: Pads stays under Keys for now. When it is rebuilt (task 17) it
   moves next to the neck, so one tab holds "your instrument".
5. **Help level on the neck: Phase B or Phase C?** Recommended: Phase B. The key bar with its Help control
   is on every page; on the Guitar tab that control would do nothing until the neck obeys it. (Task 6.)
6. **May a bass note be recognized a little later than a guitar note?** A low B needs a longer listening
   window. Recommended: yes, for bass only. Guitar keeps today's speed.
7. **Do rudiments need "which hand"?** That takes two pads or two keys. Recommended: yes on Pads and on an
   e-kit; "timing only" stays for a practice pad heard through a microphone, which cannot tell hands apart.

## What was not tested

- No real instrument, audio interface, MIDI guitar, e-kit or LUMI was used. Everything about hearing a bass
  comes from the code and from clean test tones (November). Everything about a MIDI guitar comes from the code
  and from notes sent inside the app.
- The Exercises level counts were read from the running 2.6.2 app (`SLQuiz.levels()` for each Learn
  category). The lesson and rudiment counts were read from `js/keylessons.js` and `js/woodshed.js`. The rest
  was read from the code.
- The rudiments have no automated test; one run was played in the browser by script in November (32 of 32
  strokes, credited to drums).
- The Gear space (Synth tab, Helix), the Android app and the light theme were not looked at: they are not
  part of the four-instrument kit.

## Where the facts come from

Names are those of soundLAB 2.6.2; search for them rather than for line numbers, which move with every
release.

| Row | Evidence |
|---|---|
| Categories | `js/learn-instruments.js`: `IDS`, `MODES` (which Exercises modes each category gets), `ENTRIES`. The same seven names in `js/practice-progress.js` (`IDS`), `js/practice-progress-ui.js` and `js/practiceplan.js` (`INSTRUMENTS`) |
| Tabs and pages | `js/app.js`: `GROUPS`, `SPACES` (Practice and Gear). 3.0: `GROUPS` alone (six sections); `SPACES` is gone |
| Lessons | Keys: `js/keylessons.js` `LESSONS` (25) and `STEPS` (10). Guitar runner: `js/fretboard.js` `prGuide`; the plan calls it a "casual tool" with no completion: `js/practiceplan.js`, the guitar scale rule. Rudiments: `js/woodshed.js` `RUDIMENTS` (40) |
| Exercises | `SLQuiz.levels()` per category: Piano and Synth 137, Guitar and Bass 111 (neck 4), Voice and Other 107, Drums 10 (theory). Bass neck: `js/quiz.js`, "Four-string bass neck" (MIDI 28 33 38 43) |
| Woodshed | "+ Scale (your key)" is a guitar scale when the Woodshed's instrument is guitar, else piano: `js/woodshed.js` `scaleScore`. Six-line tab only: `TAB_TUNING`. Drums: amplitude onsets, any hit counts. Credit: `recordRun` → `App.xp.finishLevel` |
| Help levels | Defined in `js/app.js` (`App.help`). Read by `js/piano.js`, `js/keylessons.js`, `js/midi.js`, `js/lights.js`, `js/practiceplan.js`. Not read by `js/fretboard.js`, `js/pads.js`, `js/woodshed.js` |
| Plan blocks | Teacher plan rules and scale lines: `js/practiceplan.js` (a hands-together line is a gap: "Keys lessons currently train one hand at a time"). Practice session: `js/practicesession.js` `TEMPLATES` (guitar, keys, bass, voice, sing; no drums), its own log `ps.log` |
| Progress | Written through `App.xp` / `SLXP` / `App.practiceProgress.recordSession` by `js/quiz.js`, `js/keylessons.js`, `js/woodshed.js`, `js/performance-player.js` and `js/vocal.js` (Voice takes). No other page writes it |
| Audio | App-wide input: `js/tonein.js`, `minFrequency: 60`. Woodshed Mic: `js/woodshed.js`, `minFrequency: 60`. Tuner: `js/tuner.js`, `minFrequency: 55`. Guided performance: `js/practice-input.js` (`minMidi`, default 36) and `js/performance-player.js` (`#pf-audio-low`, value 36). Detector: `js/pitch-detector.js` (`minFrequency`, default 40) |
| MIDI | Every channel: `js/midi.js` (dispatch); bend off by default (`midi.bendOn`). Neck: `js/fretboard.js` `midiPaint` (a MIDI guitar's `guitar:note` paints the string). Exercises: `js/quiz.js` `inputNote(midi, src, pos)` checks the string only when `pos` comes from a neck tap. Pads maps: `js/pads.js` `GM_MAP` and the white-key layout |
| On-screen | Tunings: `js/theory.js` `TUNINGS` (five, all six strings). Notation: treble clef, an octave above sounding (`js/fretboard.js`). Piano hands: `js/piano.js` (`hand` right / left / both). Pads play-only: `js/pads.js` |
| LUMI | Engine: `js/midi.js` (`guide`, `reveal`, `chord`, `claim`). Neck: `prGuide`. Chords, this chord only: `App.midi.guide(midis, null)` in `js/chords.js`. Song tutorial, this chord and the next: `js/songtutor.js`. Active chords: `js/activechords.js` (`App.midi.chord`). Pads: `App.midi.light` in `js/pads.js` |
| Tuner | `js/tuner.js`: the string guide reads `Theory.TUNINGS` (guitar only) |
| Songs | Six-line tab: `js/songs.js` (`parseAsciiTab`). Its MIDI reader keeps "note-ons (vel>0, not drums)". Low notes moved up: `while (midi < STD[0]) midi += 12`. Open a score and sheet music: `js/songs.js`, `js/sheetlab.js`. Song tutorial: `js/songtutor.js` (`guitarShape`, `bassFrets`, `keysSvg`) |
| Jam | Mixer with volume and mute per player: `js/jam.js` (drums, bass, comp) |
| Charts | Keyboards only: `js/chordchart.js` |

## What changed since the November version

The November page described `v2` at commit `a914df2` plus soundLAB 2.1.0. Since then:

- **2.1.0** (19 November): the MIDI guitar (one channel per string, found by one strum, shown on the Neck),
  the Voice page and the weak-spot map in Exercises. Each closes part of a gap; no cell changed.
- **2.3.0 – 2.4.5**: the practice session on Learn > Plan (Guitar, Keys, Bass and Voice blocks with a
  check-in: the Plan blocks row), Follow Spotify, exact LUMI colors, key changes inside a song, Active chords
  (with it on, the keys light the song's chord on every page) and the song's real home note.
- **2.5.0**: the Studio is gone. Pads is play-only: Record and Play loop left (task 17 brings them back).
- **2.5.1**: the Trainer page is gone. One-minute chord changes is the third card of Chords (task 9).
- **2.5.2**: the Synth page under Keys is gone; the Keyboard sound picker on Piano has the synth sounds.
- **2.5.3**: the LUMI practice page under Keys is gone. Its two drills are Exercises levels that light the
  keys through the shared engine (the Keys lessons cell; task 21 no longer asks for them).
- **2.5.6**: the Song tutorial, the first card of Play > Songs: the Spotify song's parts and chords as Keys,
  Guitar or Bass pictures, a part looped, this chord and the next lit. The bass Songs cell moved from Missing
  to Partly.
- **2.5.7**: "Both" on the Piano hand switch (the Keys on-screen cell). The graded lessons still set one hand.
- **2.6.0**: the Voice page listens better and tunes (Voice category above).
- **2.6.1**: printed sheet music (PDF or photo) becomes notes on the device, and My library (the Keys Songs
  cell).
- **2.6.2**: Gear is a second set of tabs in the same app: the Synth tab and Helix moved there. The practice
  tabs are Learn, Guitar, Keys, Play and Train (decision 2).

- **3.0** (31 December): one app with six sections (Practice, Guitar, Keys, Voice, Songs, Gear), one
  wiring for the keyboards, the synth, the Helix and the controller (`docs/RIG.md`), and a new look
  (`docs/DESIGN-SYSTEM.md`). Decision 2 now reads: bass shares the Guitar section. These three changed no
  cell.

Phase B has not started. Its November plan (`docs/plans/phase-b/`) was never merged and stays on branch
`claude/verify-project-files-4bchk6-v2-b0`; read it for the reasoning and check every line it names against
today's code. Each later step that changes a cell of the table corrects the cell and adds one line here.
