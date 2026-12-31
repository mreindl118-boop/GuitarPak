# Synth Deck — MODX view (2.3 beta)

Matt (2026-12-10): "we need more on this page", "waveform and useful synthing
info, feedback data and adjustable parameters for MODX8+", "touch points that
actively influence waveforms and parameters", "use this as a dummy and know
what I'm doing ... learn with this tool". Built from the MODX Controller v0.2
Live screen (Music-Studio/MODX-Controller), blended into Synth > Deck (Perform).

3.0: the page is Gear › Synth. The view shows for a MODX or MONTAGE that is known by what it answers
(`js/rig.js` asks the output for its name: docs/RIG.md "How the synth is found"), not only by a USB port
named MODX or MONTAGE. So it also shows for one behind a MIDI box. When nothing has answered, a plain port
picked by hand counts while the MIDI page's Device says Yamaha MODX / MONTAGE (`isModx()` in
`js/synthdeck-modx.js`).

## What the page shows (top to bottom)

1. **Now card**: the real Performance name (edit-buffer dump 0E 25 00), tempo,
   Parts, Reverb / Variation / Master effect, "Read again".
2. **Scenes** (moved up into their own card): dots = the Parts that play.
3. **Sound**: the coach line (one plain sentence about the last move), two
   TOUCH PADS over the pictures - waveform (left-right Attack, up-down Release)
   and spectrum (left-right Cutoff, up-down Resonance) - "Touch changes" All
   Parts / one Part, L/R meters with peak hold + Clip, Loudness, Loudest note,
   Bass/mid/treble, Stereo width, Sound input picker. The input is the shared
   App.audioIn (hold/tap 'deck'), analysers only, never the speakers.
4. **Playing**: chord + held notes (MODX names, middle C = C3), velocity, the
   Parts a key plays, mod wheel, pitch bend, last control, MIDI clock tempo.
5. **Keyboard map**: Part lanes over 88 keys, played keys lit in Part colour.
   TAP A PART'S BAR (2.7.2, Matt 2026-12-19: "clicking these bars should do
   something to help control them?"): the bar opens IN PLACE (the others step
   back): white handles on its two ends (drag = Note Limit Low / High, the key
   edge nearest the finger, past the 88 keys = C-2 / G8; arrow keys = one key,
   PageUp/Down = an octave, Home/End) and a row right under it: Mute, Keys
   (◀ ▶ per end), Octave (− / + = Note Shift ±12) and Volume (the Parts card's
   twin). The same doEdit / read-back / Ctrl+Z step as the Parts card (a drag =
   one step); tap the bar again, Done or Esc closes it, a new Performance too.
   The LUMI shows the same zones on the Synth pages (Deck, Live set, Hub) when
   the keyboard is split (the Hub's key split, or Parts covering different
   keys): each key in its Part's colour, through the keybed engine
   (`App.midi.claim` + `light`, docs/LUMI-PAINTER.md). No split: the scale.
6. **Parts**: Volume, Pan, Mute, Shape (Cutoff, Resonance, Attack, Release,
   Reverb, Variation, Octave), Performance volume + Tempo; every edit is read
   back ("Checked on the MODX"); Undo puts all back. Never stored.
7. The existing Super Knob strips, chips.

## Safety

- js/modx-lib.js = the MODX Controller library (vendored; readPerformance also
  returns cutoff/resonance/attack/release/dry/velocity limits).
- Every byte goes through `App.synthDeck.perform.sysex`, which allows only
  MODXLib.isAllowedSafeRequest (dump / parameter requests) and
  MODXLib.isAllowedEdit (cited edit-buffer Parameter Changes). No System
  address, no bulk write, no Store. LUMI outputs are refused by the funnel.
- The read waits for `App.rig` to know which cable the MODX answers on, runs once on that one, and
  says how far it is ("Reading the MODX… 40 %"; 10.5 s over 5-pin MIDI cables). When the MODX moves
  to its other cable meanwhile it starts again there (at most 3 times).
- Sent without a tap: only the read-only dump request when the Deck opens on a
  MODX/MONTAGE output and after a Program Change.
- A non-MODX synth: Sound + Playing only, no SysEx.

Suite: tests/synthdeck-modx.test.js (real readback fixture
tests/fixtures/modx-rule-readback.syx, a fake MODX that echoes Parameter
Requests, Chromium's fake audio device).
