# Practice › Today (page `practiceplan`)

`js/practiceplan.js` — prefix `pp-`, store `pp.*`, hook `App.practicePlan`,
suites `tests/practiceplan.test.js`, `tests/prompts.test.js`,
`tests/remote-plan.test.js`. The session itself (blocks, clock, check-in) is
`js/practicesession.js`: see `docs/PRACTICE-SESSION.md`.

Since 3.0 this page is **one practice session with two lanes, Technique and
Songs**. The page id is still `practiceplan`; its button reads **Today** and it
is the first page of the Practice section (a first launch still lands on
Exercises, the home page).

## The page, top to bottom

| Part | Id | What it is |
|---|---|---|
| Head | `.pp-top`, `#pp-count` | "Practice / Today", "`<done>` of `<n>` done", the streak, and one line "This week: N days, M min" |
| Setup | `#ps-card` | Instrument, How long?, What? (Technique, Songs, Both), the Start button or the running block |
| Lanes | `#ps-lanes` | Technique and Songs, side by side from 900 px, one numbered list across both |
| Teacher's notes | `#pp-notesd` | a fold: Paste, Clear, the notes box, what was found, the link to the teacher's doc |
| Random ideas | `#pp-prompts` | a fold: the random practice prompts (unchanged since 2.5.1) |

The setup card and the lanes are drawn by the session module, which this page
mounts (`App.practiceSession.mount({ card, lanes, count })`). The two folds
remember whether they are open (`pp.open = { notes, ideas }`).

## Teacher's notes

- **Saved at once.** Type or paste into the box; there is no review or accept
  step. The **Paste** button reads the clipboard (text plus the page's own
  markup when the browser hands it over). A paste by hand into an empty box, or
  over all of its text, keeps the markup too.
- **Sorted by the notes reader** when it is loaded: `window.SLTeacherNotes.parse
  ({ text, html })` (`js/teachernotes.js`, optional) gives technique notes by
  skill, a "how to practice" list, and songs with their notes. Red text in the
  pasted markup means "this week". Without the reader the text is kept as it
  is and the page says how many lines it saved.
- **What is stored:** `pp.notes = { text, parsed, at }`. The markup of a paste
  is read once and dropped. `parsed` is cut to a fixed shape (`clean()`):
  `technique [{ skill, text, red, href? }]`, `method [text]`,
  `songs [{ name, red, notes [{ text, chords, href? }] }]`, `rest [text]`.
  `href` is kept only when it is a plain http(s) address. Nothing from the
  paste is ever put on the page as markup.
- **Where the notes show:** a technique note under the Keys block of its skill
  (this week's first, two at most, then "+ N more"), the method list as the
  Songs lane's chips, the songs in the song picker ("· this week" for red), a
  picked song's notes under the picker (chords as chips, a web link as "Open
  the link"). The fold lists everything that was found.
- **Limits:** 128 KB of text. **Clear** empties the notes; **Undo** brings them
  back until the page is left.
- **The doc link** (`pp.link`) is a bookmark: only an
  `https://docs.google.com/document/…` address is accepted, and "Open the doc"
  opens it in a new tab. soundLAB never fetches it.
- **Privacy:** the notes and the link stay on this device. They are not synced
  and not sent anywhere.

## Random ideas

Four buttons: Random key, Random mode, Random chord, Random challenge (six
kinds). The idea and the five before it live in memory until the app closes;
nothing is stored and nothing is timed. **Go** hands a prompt's key, scale and
tempo to the fretboard runner (`fb:practice`). All ids are the old `pp-pr-*`.

## The controller remote

`onRemote` hands the three actions to the session
(`App.practiceSession.remote`): NEXT starts the next open block (when the time
is up it opens the check-in; with the last open block running it is "I'm
done"), BACK opens the running block's tool again, STOP pauses the running
block. `remoteKey` is true: a double tap on the lowest key is NEXT here.

## What left the page in 3.0

Students (select, New student, Add student), the mapped plan with Review
mapping / Accept this plan, its own "Today's session" list with Start buttons
and Refresh progress, the file import, "What soundLAB can't do yet" with
Export gaps, the Last seven days grid, the Learn instrument select and the
"Lights & help" button. The Learn instrument strip is not shown on this page
(it has its own Instrument row).

**Their data is never deleted or rewritten.** `pp.students`, `pp.active`,
`pp.sessions`, `pp.history`, `pp.gaps` and `pp.running` have no reader and no
writer here; the live app shares the storage and still uses them. One
exception, once (marker `pp.notes3`): the old active student's doc link and
notes text are read into `pp.link` / `pp.notes`.

## API and events

`App.practicePlan = { teacher(), notes(), setNotes(text, html?), clearNotes(),
link(), setLink(url), validLink(url), paste() }`. `teacher()` always returns
the four lists. Bus: `practiceplan:shown` (the page was opened),
`practiceplan:notes { at }` (the notes changed).

`App.practicePlan.rules`, `preview`, `accept`, `state`, `refresh` and `launch`
are gone with the mapped plan.
