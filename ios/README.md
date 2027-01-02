# soundLAB for iPad

A full-screen web view on the soundLAB site with CoreMIDI behind it, so the iPad can do what
Safari cannot: play and light the LUMI and control the MODX at the same time.

| File | What it does |
|---|---|
| `Resources/webmidi.js` | gives the page a standard `navigator.requestMIDIAccess`; soundLAB runs its normal Web MIDI code |
| `Sources/MIDIBridge.swift` | CoreMIDI: every port by its own id, SysEx of any length, timed sends, Bluetooth pairing sheet |
| `Sources/SoundLabApp.swift` | the web view: links, microphone, questions, saved files, offline |
| `Sources/SelfTest.swift` | pretend LUMI + MODX, only in the build GitHub runs on a simulated iPad |

**Updates.** The app opens `SLStartURL` (`project.yml`; the beta for now), so a soundLAB release
needs no new app. A new app is only needed when these files change.

**Wiring.** iPad USB-C -> powered USB-C hub -> U6MIDI Pro box (MODX, Helix) + LUMI + charger.
The box takes only MIDI cables, so the LUMI cannot plug into it.

**Tests.** `tests/run.sh ios-webmidi` (the page side). The "iOS app" workflow builds the app,
runs the self-test on a simulated iPad and keeps a screenshot and an unsigned `.ipa`.

**Onto an iPad.** An unsigned `.ipa` cannot be installed as it is:
- App Store, by link only ("unlisted"): Apple Developer Program, $99 a year, App Review. If the
  membership ends, installed copies keep working; no downloads or updates.
- TestFlight: same membership, each build lasts 90 days.
- Free Apple ID with AltStore / SideStore: must be renewed every 7 days.

**Not there.** Following the Spotify song's key (its helper is a Windows program). The page's
"Pair Bluetooth" buttons are hidden here: they should also show when
`window.SoundLabShell.bluetooth` exists.
