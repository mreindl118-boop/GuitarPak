# soundLAB 2.0 — roadmap

Decided 2026-11-09. soundLAB stops being a DAW or sampler and becomes a lesson,
practice and consistency tool for guitar, bass, keys and drums that runs on its
own and next to FL Studio. The design system is `docs/DESIGN-SYSTEM.md`.

## Where this stands since 3.0 (2026-12-31)

Read the rest of this page with three changes in mind. Everything else below is as it was decided.

- **One app, not two.** Gear control went back and forth: a second set of tabs in the same window (2.6.2),
  its own page `gear.html` with its own icon (2.7.3), a panel that soundLAB could hold (2.8.0). Two
  windows both drove the same gear, and the LUMI reached the synth only on three pages. In 3.0 (the owner:
  "Yes, one window") Gear is one section of the one soundLAB: Synth, Live sets, Helix, Beat Pad and MIDI.
  `gear.html` only forwards to it. The wiring between the keyboards, the synth, the Helix and the
  controller is one module, `js/rig.js`, shown in one sheet, My gear: `docs/RIG.md`.
- **Six sections.** Practice, Guitar, Keys, Voice, Songs, Gear (they were Learn, Guitar, Keys, Play, Train
  and a Gear button). Page ids did not change.
- **A new look.** "E · Stage" with Bebas headlines became the 3.0 "console": the same dark stage and amber,
  Barlow Condensed headings in plain case, bigger text, one amber thing per view. `docs/DESIGN-SYSTEM.md`
  describes it. Phase B (the instrument hero, the new home) has still not started.

## Decisions

- **Two apps from one codebase.** `soundLAB` = lessons, practice, consistency,
  LUMI lights. `soundLAB Gear` (working name, `gear.html`) = MODX live control
  (knobs, scenes, Live sets), the Helix page and the MIDI Hub tools (rules,
  SysEx, monitor). Deep synth editing stays with the makers' editors.
- **Cut:** the Studio space (Timeline, Editor, Song, Ideas, capture), the
  sequencer/arranger, the sampler and its browser database, the JS plug-in API,
  the Trainer page (folded into Plan + Exercises), the Synth pill (a sound
  picker on Piano), the LUMI pill (folded into Keys lessons). The synth and
  drum SOUNDS stay as a library for Piano, Jam and Woodshed.
- **Keep and upgrade:** Exercises, Keys lessons, Chords (now + next chord on the
  LUMI), Circle, Plan (teacher homework → weekly plan), Neck/Tab/Notation,
  Woodshed, Songs (full library incl. PDF, MusicXML; sheet-music recognition
  researched last), Jam (slim backing band), Pads (rebuilt as rhythm practice:
  drum rudiments), Tuner, Metronome, Lights & help, Settings.
- **Four instruments, one kit.** Guitar, bass (incl. 5-string fretless), keys and
  drums each get lessons, exercises, Woodshed, Help levels, plan blocks and
  progress. Note input on every practice page: audio interface direct input
  (pitch detection), any MIDI source (incl. a MIDI guitar), and later the FL
  track's audio.
- **Note colors:** by scale degree (default; the 1 is always the 1 color in
  every key) or by note name; the same on screen and on the LUMI. Switch in
  the key bar.
- **Consistency:** streaks, daily goal and weekly review in the app; practice
  blocks as a calendar feed; the weekly plan + progress exported to a Drive
  folder.
- **FL Studio:** side by side over MIDI first (loopback port; Windows MIDI
  Services makes ports shareable), a real VST3/CLAP plugin window after 2.0.
- **Look:** "E · Stage" (dark stage, amber, Bebas headlines, one thing on
  screen, instrument hero, shared key bar).
- **Shipping:** 2.0 grows on branch `v2`, published to the beta address
  `https://mreindl118-boop.github.io/GuitarPak/next/` by
  `.github/workflows/pages-next.yml` after the full test suite passes. The live
  app stays on `main`. The main address flips at the release.

- **Added 2026-11-10 (Matt):** scales on the Keys page show as ONE colored dot
  per key (the LUMI colors) instead of whole painted keys ("Whole keys" stays
  as an option), and a **chord chart maker** (Keys › Charts, `js/chordchart.js`,
  `docs/CHORD-CHARTS.md`): tap keys for dots, finger numbers, chord names,
  chords or a bass line, lit on the LUMI, saved as a file, MIDI or printed.
  Piano first; a guitar-neck chart reuses the same format later (Phase C).

## Phases

| # | Phase | Scope | Needs |
|---|---|---|---|
| 0 | Set up | `v2` branch, beta workflow, design tokens, this roadmap | — |
| A | Trim | remove the Studio space, sequencer, sampler, plug-in API; fold Trainer, Synth pill, LUMI pill; move Synth tab + Helix behind `gear.html`; storage prefix for 2.0 (`soundlab2.*`, one-time import of `guitarlab.*` at the flip) | 0 |
| B | Design system + shell | components, key bar, new home, nav, sheets; every kept page re-skinned; light theme | A |
| B0 | Instrument matrix | gap list per instrument × kit item; each gap becomes a Phase C task: `docs/INSTRUMENT-MATRIX.md` (redone on 2.6.2, December 2026) | A |
| C | Education core | bass lessons, drum rudiments (Pads + Woodshed drums), Keys + Exercises upgrades, next-chord lights, slim Jam, degree colors default | B, B0 |
| D | Consistency | Plan upgrade, streak/goal/review on home, calendar feed, Drive export | B |
| E | LUMI | one lighting engine everywhere; now + next chord; scale from the key bar or FL | A, C |
| F | FL side by side | loopback MIDI in; FL MIDI Out → soundLAB; controller-script spike; setup guide | E |
| G | Songs library | library schema, PDF viewer, MusicXML/MIDI → Woodshed, per-song progress | C |
| G2 | Sheet-music recognition | research prototype; never blocks 2.0 | G |
| H | Gear space | the Gear space (2.6.2, not `gear.html`): MODX live control, Helix page, Hub tools; same design system. 3.0: the Gear section of the one app (it was `gear.html` from 2.7.3 to 2.8.11) | A, B |
| I | 2.0 release | tests, docs, main address flips; Android app follows (no new APK) | all |
| J | After 2.0 | FL plugin shell (VST3 + CLAP, web view), G2 if proven | I |

## Phase A status (Trim)

"Done" means merged into `v2` with the full suite green.

| Step | What | State |
|---|---|---|
| A1 | Studio space, sequencer/arranger, sampler and plug-in API removed; synth and drum sounds kept as a library; Pads is play-only | done in 2.5.0 (December 2026, pull request #137) |
| A2a | The Trainer page removed: one-minute chord changes is a card on Chords and the random prompts are a card on Plan (the owner's choice: keep them); the session log and interval ear trainer are cut (the practice session on Plan and Exercises do those jobs) | done in 2.5.1 (December 2026, pull request #139) |
| A2b | The Synth page under Keys removed: the Keyboard sound picker on Piano (called Voice before) has the synth sounds; Learn's "Synth keyboard" opens Piano with the last synth sound | done in 2.5.2 (December 2026, pull request #140) |
| A2c | The LUMI practice page under Keys removed, with its own port pickers and synth sound route: Exercises has both drills (Find the note on the keys, Play the chord) on the one shared lighting engine | done in 2.5.3 (December 2026, pull request #142) |
| A3a | Score player, synth-out and rule engine are shared files; the main app no longer calls the Hub | not needed: Gear is a space of the same app (A3b), so nothing has to leave the Hub |
| A3b | soundLAB Gear: the Synth tab (Deck, Live sets, MIDI Hub) and Helix move behind the Gear button | done in 2.6.2 (December 2026) as a SECOND SPACE of the same app, the owner's choice ("a separate tab of soundlab, like studio used to be"), not as `gear.html`: one window, the tab bar's last button crosses over and back. 2.7.3 made it `gear.html` after all and 2.8.0 a panel of soundLAB; 3.0 ended both: Gear is the sixth section of the one app and `gear.html` forwards to it |
| A4 | Storage prefix `soundlab2.*` (beta: `soundlab2-next.*`) with the one-time copy from `guitarlab.*` | not started |

The November 2026 plan for all five steps (`docs/plans/phase-a/`, eight files) was written against that
month's code and is not on `v2`. It stays on branch `claude/verify-project-files-4bchk6-v2` (pull requests
#99 to #103, never merged; A1 was redone on the December code). Read it for the reasoning and re-check
every line it names.

Decided while trimming (each takes effect with its step):

- Pads keeps the eight pads, both MIDI maps, Remap and key lights. Record and Play loop return when Phase C
  rebuilds Pads.
- The interval ear trainer is Exercises › Intervals › All intervals › Ear. The one-minute chord changes become
  a real Exercises drill in Phase C.
- MIDI Hub Thru and key splits run in both spaces (Practice and Gear are one app, one MIDI service).
- One window, so a bound pedal and Hear input need no rules between windows (the November two-window rules
  were for `gear.html`, which did not come). (`gear.html` did come in 2.7.3, with such rules in 2.8.0's
  `js/bind.js`. 3.0 deleted both: one window again, and a second soundLAB window waits for the first,
  `docs/RIG.md` "One window drives the gear".)
- LUMI practice is not a section on the Piano page (the November plan): the page went in 2.5.3, its drills are Exercises levels.
- The copy from `guitarlab.*` runs once per browser and never changes or deletes the 1.x data. Items that do
  not fit are tried again at each start. Studio, sampler and plug-in data is not copied and not deleted.

Removed in 2.0: `js/studio.js`, `js/arrange.js`, `js/plugins.js`, `plugins/`, `PLUGINS.md`.

## Rules for the build

- One phase = one or more draft pull requests into `v2`; the owner merges.
- Nothing lands on `main` before Phase I except the deployment plumbing.
- Tests green before every merge; add suites for new features.
- Private songs, teacher material and signing keys never enter the repo.
- Phase 0 beta caveats: the beta and the live app share the browser origin, so
  they share `localStorage` until Phase A adds the `soundlab2.*` prefix, and
  the live service worker clears the beta's cache whenever the live app
  updates (the beta refills on the next visit).
