# 🎹 soundLAB — practice companion

> Formerly **GuitarLab**: the same app, with a new name and logo since the toolkit grew beyond the fretboard (piano, MIDI keyboards, voice, songs, an auto-band, and control of the gear on the cable).

A practice tool for guitar, keys and voice that runs entirely in your browser. No install, no accounts, no internet needed to practise: open `index.html` and play.

This page describes the newest build, **soundLAB 3**: one app with six sections, one place for the gear on the cable (**My gear**) and a new look. The newest build is always on the beta address first; the main address gets a release after it has been tried there, and may show the older layout until then.

## Get it

- **Web (recommended):** https://mreindl118-boop.github.io/GuitarPak/ — installable as a PWA (browser menu → *Add to Home screen*), works offline after first visit, microphone tuner fully functional.
- **Beta (the newest build):** https://mreindl118-boop.github.io/GuitarPak/next/ — the same app one step ahead. It shares your saved settings and progress with the main address.
- **Android APK:** [Download soundLAB-alpha.apk](https://github.com/mreindl118-boop/GuitarPak/raw/main/releases/soundLAB-alpha.apk) — installs as **soundLAB** (allow "install unknown apps" when prompted). The app runs the live soundLAB inside it, so it updates itself with every release and keeps working offline; it only asks for a new APK if the Android wrapper itself changes. Since v0.70.2 it is a new app (`com.mreindl.soundlab`, new signing key): if you have the older soundLAB/GuitarLab APK, install this one and then delete the old app.
- **Windows desktop:** [Download soundLAB-windows.zip](https://github.com/mreindl118-boop/GuitarPak/raw/main/releases/soundLAB-windows.zip), unzip, and double-click `soundLAB-windows.bat` — creates Desktop + Start Menu shortcuts that open soundLAB in its own app window (Edge/Chrome app mode). **MIDI keyboards work out of the box**: Chromium's native Web MIDI is the bridge — plug in (or Bluetooth-pair in Windows Settings) and allow the MIDI prompt. Offline after first visit, auto-updates, a few KB.
- **iPad / iPhone:** open the web link in Safari → Share → *Add to Home Screen* — full-screen app with icon, offline, mic tuner works. (A native WKWebView wrapper lives in `ios/` for building with Xcode on a Mac — see `ios/README.md`.)
- **Local:** double-click `index.html` (Chrome/Edge allow mic from local files), or `python -m http.server 8000` in this folder.

Sound starts after your first click anywhere (browser autoplay policy). The Tuner page will ask for microphone permission.

## What is in it

Six sections in the tab bar. Each one opens a row of pages.

| Section | Pages |
|---|---|
| **Practice** | Today, Exercises (the home page), Woodshed, Circle |
| **Guitar** | Neck, Chords, Tab, Notation, Tuner |
| **Keys** | Piano, Charts, Pads |
| **Voice** | the voice trainer |
| **Songs** | Songs, Jam |
| **Gear** | MODX Wave, Live sets, Helix, Beat Pad, MIDI |

The top bar is the same on every page: the **key chip** (key, scale, tempo and time signature for the whole app), **My gear**, the **metronome**, **Lights & help**, the page tour (?) and Settings.

| Where | What it does |
|---|---|
| **Metronome** (top bar) | Always one tap away in the top corner — it opens over any page and keeps playing when closed. Sample-accurate Web Audio: 30–280 BPM, tap tempo, any time signature, per-beat accent/mute editing, subdivisions (8ths/triplets/16ths), and a tempo trainer that auto-ramps BPM every N bars. Space = start/stop. |
| **My gear** (top bar) | One place for the hardware on the cable: the keyboard, the synth, the Helix and the controller that soundLAB sees, the state each one is in, and one switch for what a LUMI's keys play: soundLAB's own sound, the synth, or both, on every page. A synth is found by asking it for its name, so one behind a MIDI interface is found too. See [docs/RIG.md](docs/RIG.md). |
| **Play / Stop / Record** (top bar) | One control beside the key and tempo runs whatever the page you are on can play: a scale run, the Jam band, a song, a beat, a voice take. Stop stops everything. soundLAB's tempo also goes out as MIDI clock to a connected synth (and to a Helix that has a MIDI cable), with Start and Stop, so the gear keeps time with the app. Switches for it are in My gear. |
| **Exercises** (Practice › Exercises) | The home page: a course of topics, units and short levels of ten questions on reading notes, the keyboard, the neck, intervals, chords, scales, ear training and theory. Answer by tapping, with the number keys, or by playing the note on your instrument. A path through the course, 60-second sprints, a daily goal and streak, and a map of your weak spots. |
| **Today** (Practice › Today) | One timed practice session with two lanes: **Technique** (skills: finger exercises, scales, chord shapes, theory) and **Songs** (one song at a time: slow, loop the hard part, hands together). Pick the instrument and the minutes; each block opens its tool already set up. Paste your teacher's lesson notes and each one sits under the block or the song it belongs to (they stay on your device). Also **random ideas**: a random key, mode, chord or challenge. See [the plan guide](docs/PRACTICE-PLAN.md) and [the session guide](docs/PRACTICE-SESSION.md). |
| **Guided performance** (Practice › Woodshed) | **Wait for Me** follows exact notes/chords; **Play at Tempo** keeps time and reports accuracy, missed/wrong/extra notes, timing and hold measurements. Piano roll, target keyboard and upcoming notes work with touch/typing keys or MIDI, with optional shared LUMI cues. Includes original scale-based melody/chord exercises, MIDI/ASCII score sources, count-in, pause/resume, tempo, transpose and section looping. See [the player guide](docs/GUIDED-PERFORMANCE.md). |
| **Neck** (Guitar › Neck) | Vertical 24-fret neck (nut at top, scrolls down) showing any of 13 scales/modes in any key, in 5 tunings. Labels as note names, intervals, or degrees; click any position to hear it; pinch/zoom, fullscreen mode, left-handed mode. Includes a **practice runner**: a glowing ring steps through the scale in time with a click — straight runs, groups of 3–6, thirds, or random-note drills, with a direction toggle (up/down/up-down), tempo and note-sound controls, plus 2nd–16th interval drills; a mode switcher re-anchors the practice window at any scale degree (bar dropdown, or swipe in fullscreen); the **Tab** and **Notation** pages beside it show the same exercise as degree-colored tablature or treble-clef sheet music, both playable with a live highlight. |
| **Chords** (Guitar › Chords) | Chord diagram library (open + movable barre shapes for 11 qualities) plus a progression builder: pick a key and scale, get the diatonic chords with roman numerals, build or load preset progressions (12-bar blues, ii–V–I, Axis, Andalusian…), and play them back strummed in tempo with the active chord highlighted. Includes the classic **one-minute chord-change drill** with a best score per chord pair. |
| **Tuner** (Guitar › Tuner) | Microphone tuner with autocorrelation pitch detection: note + cents needle + Hz, adjustable A4 calibration, per-string guide. Includes a **note finder game** — it names a string and fret, you play it, real pitch detection scores your streak. |
| **Piano** (Keys › Piano) | A keyboard that shows the key's scale in one color per scale degree, with graded scale lessons (25 lessons, ten speed levels each), right hand, left hand or both, and four sounds: grand piano, warm pad, soft keys and round bass. A connected LUMI lights the same notes. |
| **Charts** (Keys › Charts) | Chord charts like a teacher's paper sheets: rows of keyboards, tap a key for a dot, finger numbers, chord names found from the dots, chords or a bass line. Play it, light it on a LUMI, print it, or save it as a file or MIDI. See [docs/CHORD-CHARTS.md](docs/CHORD-CHARTS.md). |
| **Pads** (Keys › Pads) | Eight drum pads by touch, the computer keys or a MIDI keyboard. |
| **Voice** | Sing and see your pitch as a line over the notes to sing: warm-ups in your key, rounds a half step up or down, notes you play in yourself, one held note, or free singing. A score in parts (pitch, slide, steady, timing, tone), takes you can play back, your own voice in your headphones, and auto-tune locked to the key. **My voice plays**: hum or sing, and soundLAB, your MODX or a track in FL Studio plays the tune, or a whole chord on every note you hum, in the key at the top ([docs/VOICE-PLAYS.md](docs/VOICE-PLAYS.md)). With Follow Spotify on: the words of the song that is playing, in time, with the chords soundLAB hears over them. See [docs/VOCAL-TRAINER.md](docs/VOCAL-TRAINER.md). |
| **Songs** (Songs › Songs) | Your own tabs (plain text) and MIDI or MusicXML files, with a player that loops any bars at the app tempo. With Follow Spotify on, the first card turns the chords of the song that is playing into its parts, with each chord as a keyboard, guitar or bass picture. See [docs/SPOTIFY.md](docs/SPOTIFY.md). |
| **Sheet music** (Songs › Songs › Open a score) | Choose a PDF or a photo of printed sheet music and soundLAB reads it into notes on your device (a port of the [homr](https://github.com/liebharc/homr) recognition engine; the file is never uploaded). Then the same choices as a MIDI file: play it on your synth, practise it in the Woodshed, open it as tab, download .mid / .musicxml, or **Keep in my library** (the list on the Songs page, synced to your private GitHub repo by Charts on GitHub). The reader (about 107 MB) downloads once, after you agree, then works offline. See [docs/SHEETLAB.md](docs/SHEETLAB.md). |
| **Jam** (Songs › Jam) | Backing track builder: pick a key, build or load a progression, choose a vibe (rock, pop, blues shuffle, funk, ballad, latin) and instruments — synthesized drums, bass, and guitar/pad/keys comping. Tracks are savable, tempo is shared app-wide, and it keeps playing while you use other pages. On the Neck, the current chord's tones glow with smooth transitions and each chord suggests a mode to solo with (tap to apply, or auto-switch). |
| **MODX Wave** (Gear › MODX Wave) | The sound a Yamaha MODX / MONTAGE has right now as one wave you pull: weight, movement, brightness, edge, how a note starts and ends. Faders for EQ, filter, envelopes and portamento, eight Scenes, the Parts as balls in a room and as bars over the 88 keys, a Bend, a Mod and an Expression wheel beside them (a LUMI key that is slid turns Bend; how far and along which curve, and what pressing and hitting a LUMI key do, are lines you pull), all factory sounds by kind, the chord you play, how hard, and how loud the synth comes in. Every change is checked on the MODX and can be undone; nothing is ever stored there. See [docs/MODX-WAVE.md](docs/MODX-WAVE.md). |
| **Live sets** (Gear › Live sets) | Your synth presets in pages of 16 for a gig: step through them by button or foot switch, and Go Live folds the rest of the screen away and keeps it awake. The sound that is on now goes on a slot with one tap. See [docs/LIVE-SETS.md](docs/LIVE-SETS.md). |
| **Helix** (Gear › Helix) | Control a Line 6 Helix Stadium over USB MIDI — presets, snapshots, knobs, pedals, looper, Matrix mixer — and, with the helper on your computer, read and edit the loaded preset block by block. Disarmed until you press Arm. See [docs/HELIX-STADIUM.md](docs/HELIX-STADIUM.md). |
| **Beat Pad** (Gear › Beat Pad) | Twelve pads in four banks, played by touch, the computer keys or a Steam Controller: your own sounds on pads, sounds and loops that follow the tempo without changing pitch, a quantized loop recorder with a loop editor, note repeat, and the modes Drums, Notes, Chords and Clips. The controller needs a small Windows helper that is not part of this repository. See [docs/BEAT-PAD.md](docs/BEAT-PAD.md). |
| **MIDI** (Gear › MIDI; "the MIDI Hub") | Read, write and reshape MIDI for any device on the cable — a hardware synth (Yamaha MODX, Roland…), a controller, a DAW port. On-screen keys and expression, bank/program select, a wall of CC sliders, transport + MIDI clock at the app tempo, **rules** (remap, transpose, force channel, convert, block — on Thru, on what soundLAB hears, with MIDI Learn), SysEx builders per device profile plus raw hex, and a live decoded monitor of everything in and out. Generic profile works with anything; profiles add names and templates. Its **Controls** view is a control surface for any synth: the big knobs plus pages of more, buttons for scenes, arpeggiator and pedals, a library of sounds you save and load with one tap, a scope of what the synth sends, and a map where every number can be changed or learned: [docs/SYNTH-DECK.md](docs/SYNTH-DECK.md). |

The key chip's menu also holds the independent **Scale Lock**, **LUMI Display** and **Key Bend** switches (how far a slid LUMI key bends, and its curve), the note colors (by interval or by note name) and **Follow Spotify** (the key of the song that is playing: [docs/SPOTIFY.md](docs/SPOTIFY.md)). They share its root and scale across the built-in pitched sound paths and the instructional displays. Screen and key lights use the same [note palette](docs/NOTE-PALETTE.md): a LUMI is painted in the exact colors by soundLAB itself ([docs/LUMI-PAINTER.md](docs/LUMI-PAINTER.md)); what another LED keyboard shows depends on that keyboard. [Coverage and explicit exclusions](docs/FEATURE-COVERAGE-2026-10-23.md) include recorded audio, unsupported score formats and hardware Local Control.

Guitar and other pitched instruments can use [monophonic audio practice](docs/PRACTICE-INPUTS.md) through a deliberately enabled microphone, USB-audio or direct interface. MIDI pickups support chord input; audio chords require the clearly labeled arpeggio adaptation. Capture is local and does not mute direct instrument sound. [Per-instrument progress](docs/PRACTICE-PROGRESS.md) records measured engagement, accuracy and timing, daily goals/streaks, immutable earned XP and adjustable consistency decay, with charts and JSON export.

## Where it started (the GuitarLab prompt)

The first version was built from the prompt below. The app has grown well past it, and one part of it has left: the practice trainer page went in 2.5.1 (its one-minute chord changes live on the Chords page, its random prompts on the Plan page; the session log and the interval ear trainer were replaced by the practice session on Plan and by Exercises).

> Build **GuitarLab**, a single-page guitar practice web app (vanilla HTML/CSS/JS, no build step, works offline from a local file) with five tools in a tabbed, dark, stage-friendly UI:
> 1. a sample-accurate Web Audio **metronome** with tap tempo, time signatures, per-beat accents, subdivisions, and a tempo trainer that ramps BPM;
> 2. an interactive SVG **fretboard** that visualizes 13 scales/modes in any key across selectable tunings, labeled by note/interval/degree, with click-to-hear;
> 3. a **chord tool** combining an open+barre diagram library with a diatonic progression builder/player that strums progressions in tempo with roman-numeral analysis;
> 4. a microphone **tuner** with a cents needle plus a note-finder game scored by real pitch detection;
> 5. a **practice trainer** with session logging, one-minute chord-change drills, an interval ear trainer, and random practice prompts.
>
> All settings persist locally. No external dependencies, no accounts. Alpha scope: 6-string, fixed shape library, single-voice pitch detection.

## Credits

Jam-tab instrument samples are per-note renders of the **FluidR3 GM soundfont**
(Frank Wen, MIT) from [gleitz/midi-js-soundfonts](https://github.com/gleitz/midi-js-soundfonts)
(MIT) — details in [samples/CREDITS.md](samples/CREDITS.md). Drums are synthesized.

Music notation in Exercises is engraved with **SLMusic**, a subset of the SMuFL
font **Bravura** (Steinberg Media Technologies GmbH), used under the SIL Open
Font License 1.1 and renamed as that license requires for modified versions —
see [fonts/OFL-Bravura.txt](fonts/OFL-Bravura.txt).

## Architecture

The [2026-10-23 branch audit](docs/BRANCH-AUDIT-2026-10-23.md) records the related repositories, release baselines, recovered features and remaining candidates. Cloud checks and their hardware limits are recorded in [validation notes](docs/VALIDATION-2026-10-23.md).

Vanilla HTML, CSS and JavaScript, no build step. The full map of the code, with every rule that goes with it, is [CLAUDE.md](CLAUDE.md); the plan is [docs/ROADMAP-2.0.md](docs/ROADMAP-2.0.md) and the look is [docs/DESIGN-SYSTEM.md](docs/DESIGN-SYSTEM.md).

```
index.html          the one page: the top bar, one panel per page, loads everything
gear.html           only forwards an old "soundLAB Gear" link into index.html
css/tokens.css      the design tokens (--sl-*), loaded first
css/style.css       the shell and the shared component classes, dark and light theme
js/theory.js        music theory engine (scales, tunings, chords, diatonic
                    harmony, progression presets): pure data + functions
js/app.js           the shell: page registry, the six sections, sheets, shared
                    AudioContext, the store (localStorage), the event bus
js/midi.js          the one MIDI service: ports, notes in, key lights
js/rig.js           the one wiring: which gear is there and who sounds a key
js/<page>.js        the page modules; each page registers { init, onShow,
                    onHide, onKey } with the shell
sw.js               offline cache (the app is a PWA)
tests/              headless browser suites (tests/run.sh)
docs/               one guide per feature
android/            WebView wrapper APK project (no Gradle: build.ps1 runs
                    javac → d8 → aapt → zipalign → apksigner)
ios/                WKWebView wrapper project
releases/           built, signed APK and the Windows launcher
```

## Roadmap

The plan is [docs/ROADMAP-2.0.md](docs/ROADMAP-2.0.md). Still open from the first list of ideas:

- Chord detection from the mic (polyphonic, needs FFT chroma analysis)
- Melodic dictation
- CAGED position overlays and 3-notes-per-string fingerings on the fretboard
- Strumming pattern editor for the progression player
- Custom tunings and 7-string support

## Licence

soundLAB is free software under the [GNU AGPL-3.0](LICENSE). It includes [homr](https://github.com/liebharc/homr) (AGPL-3.0) for reading sheet music; the other parts it loads are listed with their licences in [docs/SHEETLAB.md](docs/SHEETLAB.md), and the copyright notices and licences of the code ported from Pillow, music21, mido, OpenCV and x86-simd-sort are in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
