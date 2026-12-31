# Practice session (the engine of Practice › Today)

`js/practicesession.js` — prefix `ps-`, store `ps.*`, hook
`App.practiceSession` / `window.SLSession`, suite
`tests/practicesession.test.js`. The page around it: `docs/PRACTICE-PLAN.md`.

## What it is

One practice session a day, in **two lanes**:

- **Technique** — skills: fingers, scales, chords, theory.
- **Songs** — the specifics: one song at a time.

Not a page of its own. It draws three things into the Today page (the setup
card `#ps-card`, the lanes `#ps-lanes`, the count `#pp-count`), keeps a
countdown chip `#ps-chip` in the top bar while a block runs, and asks a short
check-in `#ps-check` after every block.

## How a session is built

- **Instrument:** one or more of Guitar, Keys, Bass, Voice. The default is the
  weekday's suggestion (`SUGGEST`, Sunday to Saturday).
- **How long?** A stepper in fives and the chips 10 15 20 30 45 60. At least
  5 minutes per instrument, 120 at most; a tap that asks for less or more
  keeps the number and says why in a toast. The last choice is kept (`ps.len`).
- **What?** Technique, Songs or Both (`ps.kind`, default `both`).
- **Parts.** Each instrument has a technique part and a song part
  (`TEMPLATES`). They are played one instrument after the other: its technique
  first, then its song work.
- **Minutes.** With both lanes the time is shared about 45 % technique and
  55 % songs (`SHARE`), then evenly between a lane's parts. Inside a part every
  block keeps its share, 2 minutes at least; a part with less than 12 minutes
  keeps only its core blocks (`fit`).
- **Voice rides in the Songs lane.** Voice plus another instrument offers
  "Sing with `<instrument>`": a sing-and-play part right after that
  instrument, or "On its own". With only Technique shown, Voice practices on
  its own.
- **Guitar by weekday:** Friday is chords and neck, every other day scales and
  lead. Block ids are stable, so a finished block stays finished when the
  setup changes.

## The Songs lane

- **Song picker** `#ps-song` (`ps.song`): the app's song list
  (`App.songList.all()`, optional) plus songs that only the teacher's notes
  name. A song marked for this week reads "· this week".
- A song block opens the picked song in the tool the song list says
  (`App.songList.open(id)`): its chart, its saved song, its library item. A
  song that is only a name in the notes, or no song at all, opens the block's
  own tool (Charts for Keys, the Woodshed for Guitar and Bass, Voice for
  Voice).
- Under the picker: the teacher's notes for that song. The chips above it are
  the teacher's "how to practice" list, or three built-in ones.

## The teacher's notes beside the blocks

`App.practicePlan.teacher()` gives the notes (see `docs/PRACTICE-PLAN.md`).
A technique note shows under the Keys block of its skill (`five`, `scale`,
`chords`, `theory`, `improv`): this week's first, two at most. Everything here
is optional: with no notes, no song list and no Exercises door the session
works the same, with its built-in blocks.

## Running a block

`start(uid)` sets the Learn category to the block's instrument, hands on its
key, scale and tempo (`fb:set`, `tempo`, `fb:practice` for the Neck runner),
opens its tool and shows its one-line hint as an `App.toast`. Three blocks
open more than a page:

- Five-finger exercise asks the Keys lessons for lesson `five-r`
  (`App.keysLessons.open`), when that lesson exists.
- Chord shapes asks Exercises for the unit `shapes` on the piano
  (`App.exercises.open`), when that door exists.
- A block that names `at` (a selector) opens with that part of its page in
  view: Friday's "One-minute changes" lands on `#ch-cc-card` of Chords.

The clock (`ps.run`) runs on the wall clock with a 500 ms ticker. Pause,
Resume, +1 min, "I'm done" and "Open `<tool>`" are on the setup card; the chip
in the top bar shows the time left on every page. A short beep comes one
minute before the end of a block longer than two minutes. When the time is up
the alarm repeats every two seconds until the check-in is touched, one minute
at most (`ps.sound`, on by default, switches both sounds).
A reload brings a running block back **paused**: sound and the clock never
start by themselves. Nothing starts at boot.

## Check-in and the log

The check-in asks how the focus was and whether the block fitted, with room
for a note, then offers the next open block. `ps.log[day] = { picks, len,
sing, blocks: { uid: { done, secs, focus, fit, note, at } }, win }`, kept for
90 days. The head of the page reads its count, the streak and "This week: N
days, M min" from it.

## The controller remote

`remote(action)`, called by the page's `onRemote`:

- **next** — time is up: opens the check-in. Else starts the next open block.
  With the last open block running: "I'm done" (the check-in).
- **back** — opens the running block's tool again; a paused clock goes on.
- **stop** — pauses the running block.

Each returns a short label for the remote's display, or `false` when there is
nothing to do.

## Store, events, API

Store: `ps.kind`, `ps.song`, `ps.len`, `ps.sound`, `ps.log`, `ps.run`.
Bus: `ps:state` (a block started, finished or was cancelled); it listens to
`practiceplan:shown`.

`App.practiceSession = { mount, state, setPicks, setLength, setKind, setSong,
start, pause, resume, finish, cancel, repaint, remote }`. `state()` returns
`{ day, picks, sing, kind, song, songs, minutes, lanes [{ id, name, min }],
parts [{ lane, inst, name, min, blocks }], log, run, streak, week { days, min
} }`. Tests also use `_weekday(n)` and `_skip(ms)`.
