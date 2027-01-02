/* soundLAB help — the (?) button and guided page tours. Prefix hp-.
 *
 * Beginner-first: every page has a short tour (2-5 steps) written in plain
 * language. Steps can spotlight a real control (dim everything else, ring the
 * target, put the tip next to it) or stand alone as a centered card. The (?)
 * in the header always opens the tour FOR THE PAGE YOU'RE ON, and pulses
 * gently until you've taken your first tour. First launch shows a welcome
 * card automatically. Nothing here blocks the app — tap anywhere outside the
 * card to leave.
 */
(function () {
  'use strict';

  var TOURS = {
    practiceplan: [
      { t: 'Today', x: 'One practice session with two lanes. Technique is skills: fingers, scales, chords, theory. Songs is one song at a time. Pick your instrument and the minutes, then press Start.' },
      { sel: '#ps-card', t: 'Set it up', x: 'Pick one instrument or more, how long you have, and what you want today: Technique, Songs or Both. The minutes are shared out for you. Start opens the first block in the right tool. A clock in the top bar counts down, and a short check-in comes when the time is up.' },
      { sel: '#ps-lanes', t: 'Two lanes', x: 'Tap any block to start that one. In the Songs lane, pick the song you are working on: its blocks open that song. A Next pedal or synth button (Settings › Hands-free control) starts the next open block, Back opens the running block’s tool again and Stop pauses it.' },
      { sel: '#pp-notesd', t: 'Teacher’s notes', x: 'Copy your teacher’s lesson notes and press Paste. They are saved at once and show up beside the blocks and songs above. They stay on this device. The link to the doc is only a bookmark.' },
      { sel: '#pp-prompts', t: 'Random ideas', x: 'Not sure what to play? Tap a button and it deals you a key, a mode, a chord or a challenge. When the prompt has a key, Go sets up the Fretboard for it and starts the runner.' }
    ],
    metronome: [
      { t: 'Metronome', x: 'It opens over whatever page you’re on and keeps clicking after you close it — the icon in the top corner glows and pulses on the beat while it runs. Its tempo is the one shared tempo: the Jam band and the practice runners follow it.' },
      { sel: '#met-tap', t: 'Tap tempo', x: 'Tap along to a song and the BPM follows your taps. −5 / −1 / +1 / +5 and the slider fine-tune it.' },
      { sel: '#met-dots', t: 'Accents', x: 'Tap a beat dot to cycle it between accent, normal and muted.' },
      { sel: '#met-trbox', t: 'Tempo trainer', x: 'Speeds you up automatically: +N BPM every M bars until the target. Sounds lets you pick each click’s voice.' }
    ],
    fretboard: [
      { t: 'Fretboard', x: 'Every dot is a note in your key. Its color follows Color notes by (in the Fretboard’s settings, or in Lights & help): by Interval each scale degree has its color and amber is the root; by Note every C is one color in every key. The Piano uses the same colors.' },
      { sel: '#ctx-btn', t: 'Pick your key and scale', x: 'Tap the clef for the shared key and scale. Scale Lock blocks out-of-scale pitched notes across tools, playback and MIDI; drums and recorded/live audio keep their own sound. LUMI Display independently shows the selected scale and practice targets on the configured LUMI. Its connection status appears here.' },
      { t: 'Practice runner', x: 'Below the neck: pick a pattern and press play — it walks the scale in time, shows what to play next, and can pause at turnarounds while you catch up.' }
    ],
    tab: [
      { t: 'Tab', x: 'The same practice exercise as the Fretboard, written as guitar tab. They stay linked — change the key or pattern on either page and both update, and the runner keeps playing when you switch between them.' }
    ],
    notation: [
      { t: 'Notation', x: 'Standard sheet music for the same exercise as the Fretboard and Tab pages. Great for connecting positions to written notes. The runner keeps playing as you hop between the three views.' }
    ],
    chords: [
      { t: 'Chords', x: 'A chord book that knows your key. Pick any chord to see voicings, its theory, and which scale to solo with over it. The View picker shows each chord as guitar shapes, piano keys, tab, or notation.' },
      { t: 'Progressions', x: 'Load a classic progression and play it — the neck follows the sounding chord live so you can watch the changes happen.' },
      { t: 'One-minute chord changes', x: 'The last card on this page. Pick two chords, press Start 60 s and count every clean switch: tap the big button, press Space, or use your pedal. Your best score is kept for each pair.' }
    ],
    piano: [
      { t: 'Piano', x: 'The keyboard twin of the fretboard — same key, same note colors. Play it by touch, with your computer keyboard (A W S E D… Z/X shifts octave), or a MIDI keyboard like a ROLI.' },
      { sel: '#pn-voice', t: 'Keyboard sound', x: 'What the keyboard sounds like: the grand piano, or a synth (Warm pad, Soft keys, Round bass). It stays that way until you change it.' },
      { sel: '#pn-chseg', t: 'Perform', x: 'Triads or 7ths turn every in-scale key into its chord (+Bass and Strum appear then). Arp plays what you hold as an arpeggio — its speed, direction, range and Hold appear once it’s on.' },
      { sel: '#pn-play', t: 'Practice runner', x: 'Runs scale exercises on the keys with fingering numbers. Pick R hand, L hand or Both: the practice moves to where that hand plays. Both runs the two hands together, the left hand one octave below the right, each with its own finger numbers.' },
      { sel: '#pn-guide', t: 'Guide mode', x: 'Instead of playing FOR you, Guide waits for you to play each lit note — on screen, or lit up on a LUMI’s own keys.' },
      { sel: '#pn-assist', t: 'Help level', x: 'How much the keyboard tells you. Full shows the scale colors, note names, fingers and the next note; Colors drops the names; Target only rings the note to play; Tonic marks home; None is a bare keyboard. Pressed keys always flash their color.' },
      { sel: '.kl-card', t: 'Scale lessons', x: 'Graded scale lessons played with the click. Every note is checked for the right key and how close it lands to the beat. Score 85 to level up to a faster tempo. Pick ∞ to loop the scale until you stop and go for your longest streak of clean notes. Runs, best scores and streaks are saved here and on the Exercises Progress tab. A Next pedal or synth button (Settings › Hands-free control) starts the lesson and moves on to the next level without touching the screen.' }
    ],
    songs: [
      { t: 'Songs', x: 'Bring your own music: paste an ASCII guitar tab (the six-line kind from any tab site) or import a MIDI file. soundLAB detects the key, and you can loop any bars at your own tempo to practice them.' }
    ],
    jam: [
      { t: 'Jam', x: 'Your backing band. Pick a genre and it writes a whole song — intro, verse, chorus, ending — in YOUR key. Change the key up top and the band re-harmonizes live, even mid-song.' },
      { sel: '#jam-genre', t: 'Start with a genre', x: 'Each genre brings drum, bass and comping patterns plus a song form. Energy and swing reshape the feel; New song re-rolls the arrangement.' },
      { sel: '#jam-form', t: 'The song form', x: 'Tap a section chip to edit it — how many repeats, bars per chord, and which chords (add them from the palette below). Finish cues the ending.' },
      { sel: '#jam-palette', t: 'The chord palette', x: 'Stopped: tap chords to add them to the selected section. Playing: tap one (or hold a chord on a MIDI keyboard) and the band vamps on it until you hit Resume.' }
    ],
    shed: [
      { t: 'The Woodshed', x: 'Gamified practice: pick an exercise or song and play it for score — Perfect/Great/Good/Miss timing, combos, stars, XP, streaks.' },
      { t: 'Four ways to practice', x: 'Run = straight through, no mercy. Phrases = short chunks loop until you nail them twice. Wait = it freezes until you play the right note (great for learning). Ladder = tempo climbs as you pass. A Next pedal or synth button (Settings › Hands-free control) starts the count-in and goes again from the score, Back restarts (in Phrases: the phrase before) and Stop ends the run — Guided performance too.' },
      { t: 'Feed it music', x: 'Generate scales, Hanon and rudiments; import MIDI files; or paste ASCII tab (Wait mode ready instantly). Generated exercises follow the treble-clef root and scale; MIDI and generated scores work in either guided mode. PDFs and images are not parsed scores. Calibrate timing once per input so scoring is honest.' }
    ],
    tuner: [
      { t: 'Tuner', x: 'A chromatic tuner using your microphone. Press Start, allow mic access, and play one string at a time — the needle shows how far off you are; green means in tune.' }
    ],
    vocal: [
      { t: 'Voice trainer', x: 'Sing and see your pitch as a line over the target notes. Green = in tune, yellow = close, red = off.' },
      { sel: '#vx-ch', t: 'Which input', x: 'The UR24C sends input 1 on the Left and input 2 (your Helix XLR mic) on the Right. Pick the side your voice is on; the L and R meters show which one moves.' },
      { sel: '#vp-on', t: 'My voice plays', x: 'Press Notes and hum or sing: soundLAB, your MODX or FL Studio plays it, in the key at the top. Chords plays a whole chord on every note you hum. It goes on while you are on another page. How it plays holds the octave, and faster or cleaner notes. Wear headphones.' },
      { sel: '#vx-mode', t: 'What to sing', x: 'Warm-up: ready-made ones; Rounds moves each round a half step. My notes: press Play it in and play your own on the LUMI or MODX, in time with the clicks, then sing it back.' },
      { sel: '#vx-rec', t: 'Record a take', x: 'Press Record, wait for the 4 clicks, then sing. When it stops you get a score and one tip. Play it back alone or with the notes.' },
      { sel: '#vx-card', t: 'Your score in parts', x: 'Five parts make the score: Pitch, Sliding into home (how you reach each note: right on, a clean slide, overshot or searching), Steady, Timing and Tone. The lowest one gets the tip. All the numbers and every note are folded further down.' },
      { sel: '#vx-st', t: 'Hear myself', x: 'Plays your voice into your headphones, with a crackle guard that smooths over gaps. For zero delay, use the MIX knob on the UR24C instead.' },
      { sel: '#vx-atlive', t: 'Auto-tune', x: 'Natural or Strong pulls what you hear to the notes of the key at the top (the song\'s key with Follow Spotify on). Turn the UR24C MIX knob all the way to DAW, or you hear your plain voice too.' }
    ],
    quiz: [
      { t: 'Exercises', x: 'A course in short levels of 10 questions: Notes, Intervals, Chords, Scales and Key signatures. Every right answer earns XP; quick answers and runs of 5 earn more.' },
      { sel: '#learn-instrument', t: 'Your instrument', x: 'Exercises count for the instrument picked here. Notation, ear training and theory are shared by every instrument; a run keeps the instrument it started with, and history from before instruments were tracked stays as Legacy / unassigned.' },
      { sel: '.qz-strip', t: 'Your day', x: 'Your streak grows each day you finish a level or play for 5 minutes on any page. The ring fills toward your daily XP goal, and XP raises your consistency level: a habit meter that fades after a break, not a skill level. Seven days in a row earns a streak freeze that covers a missed day.' },
      { sel: '.qz-hometabs', t: 'Path, Topics, Progress', x: 'The Path walks you through the course step by step, and each step opens the next. Topics lets you practice anything. Progress shows your XP, practice time and how your answer speed improves.' },
      { t: 'Sprints, streaks and jumps', x: 'Tap a step on the path for its levels, a 60-second sprint (as many right answers as you can) and an Endless streak (questions until your first miss), each against your own record. The answer clock (Off, 8, 5 or 3 s) times every Endless and drill question: answer on instinct before it runs out. Already know it? Tap a locked step and Jump here: 9 out of 10 opens the path up to there.' },
      { t: 'Hands off the screen', x: 'Practising at the keyboard? A pedal, a button on your synth or a Bluetooth page turner can be your Next button: set it up in Settings › Hands-free control. Next starts a level and moves on (press it twice to show an answer, not in an Endless streak), Back plays the sound again or retries, Stop ends the run. Multiple-choice answers have a white key each (C, D, E… on the button): play it to answer.' }
    ],
    theory: [
      { t: 'Theory', x: 'The circle of fifths and a guide to what chords live in every key. Tap around the circle — the app’s key follows. To train your ear on the degrees of this key, open Exercises › Scale degrees › In your key.' }
    ],
    modxwave: [
      { t: 'MODX Wave', x: 'The sound your MODX has right now, as a wave you can pull. Every change goes straight to the MODX, and Undo takes the last one back. It is only kept when you press STORE on the MODX.' },
      { sel: '#mw-wave', t: 'Pull the wave', x: 'Weight, movement, brightness, edge and plain: take a dot and pull it up or down. With a mouse you can grab the wave anywhere. Tap a dot twice to put it back.' },
      { sel: '#mw-note', t: 'How a note starts and ends', x: 'Start fades a note in, ring-out lets it ring after you let go, and the last dot moves it away from you into the room.' },
      { sel: '#mw-stage .mw-top', t: 'What you play', x: 'Play a key or a chord and its name shows here, with how hard you played. The Parts that sound light up in the Room and over your keys. When the MODX’s sound comes into this device, two bars show how loud it is, and say “Too loud” when it is.' },
      { sel: '#mw-scenes', t: 'Eight Scenes', x: 'Tap one to go there. Hold one down to keep the shape you have now in it.' },
      { sel: '.mw-tabs', t: 'Room, Build, Sounds, Inside', x: 'Room: every Part is a ball. Nearer to you is louder, its ring is the reverb, and a touch shapes that Part alone. Build: which keys play which Part, and adding or swapping one. Sounds: every factory sound by kind. Inside: what you hear, as pictures.' },
      { sel: '#mw-tab-touch', t: 'How a LUMI key feels', x: 'With a LUMI there is one more, LUMI: three lines to pull. Slide: how far a finger that slides sideways on a key bends. Press: what pressing a key harder does. Hit: light or heavy. Take a round handle and pull the line; the orange dot is your finger on it. Tap a handle twice to put it back.' },
      { sel: '#mw-faders', t: 'Faders', x: 'The sound as faders: EQ, the filter and its envelope, the envelope of a note, and Portamento, the slide from one note to the next (off when it is all the way down). They and the dots on the wave move the same settings. Pick a Part and they are that Part’s, with an EQ of its own. Tap a fader twice to put it back.' },
      { sel: '#mw-keys', t: 'Your keys', x: 'All 88 keys with the Parts over them. Pull the end of a bar to change which keys play it, tap a key to hear it. The bright frame is your LUMI: the arrows move it up and down the keyboard. With “Bend on” beside them, sliding your finger on a LUMI key bends the MODX; the small line next to it opens how far, and how.' },
      { sel: '#mw-wheels', t: 'The wheels', x: 'Like the ones on the MODX. Bend pulls what you play up or down and springs back. Mod adds movement, often vibrato: the sound decides. Expression is how loud you play. Those two stay where you leave them until you leave this page; tap one twice to put it back. The MODX’s own wheels turn them too.' },
      { sel: '#mw-way', t: 'Straight, or through the app', x: 'With the MODX Wave app open on this PC, this page works through it and both show the same. Without it, soundLAB talks to the MODX itself.' },
      { sel: '#mw-details', t: 'Every setting', x: 'Details shows them all as sliders, for the whole sound or for one Part.' }
    ],
    liveset: [
      { sel: '#st-lvgrid', t: 'Pages of 16', x: 'A Live set is pages of 16 slots, like the synth’s own Live Sets. Tap an empty slot and put the sound you hear on it, with its Scene and your key (or a saved sound, or a slot of the MODX’s own Live Set). Tap a filled slot to load it. Edit slots changes what is on them.' },
      { sel: '.st-lvopts', t: 'Hands-free', x: 'Learn a foot switch once and every press steps to the next slot. With a LUMI, its octave buttons can step too.' },
      { sel: '#st-lvgo', t: 'Go live', x: 'Only the grid, the sound you are on and the next one. Lock makes every slot a press-and-hold so nothing changes by accident; Panic silences every channel; the screen stays on.' },
      { sel: '.st-lvprof', t: 'Profiles', x: 'A profile is a whole setup: your saved sounds and your sets. Make one per player or per gig, export it as a file, import it on another device.' }
    ],
    midihub: [
      { sel: '#mh-views', t: 'Player', x: 'Open a MIDI or MusicXML file and play it on your synth: tempo, a loudest-note cap, transpose, and Change key to move a piece into any key or scale. Open as tab turns it into guitar tab on the Songs page.' },
      { sel: '#mh-views', t: 'Control your synth', x: 'Controls is every control of your synth: your current sound at the top, the big knobs (filter, envelope, effects, volume), buttons for scenes, arpeggiator and Motion Sequencer, sounds you save and load with one tap, and a Scope that draws what the synth is playing. Your synth’s own knobs move the ones here too.' },
      { sel: '#sdk-now', t: 'Your current sound', x: 'The name, Part and program the synth is on, and the port it goes to. Prev and Next step through programs, the star pins a sound up here, Save sound keeps the program plus the knobs and buttons as they are now. Nothing is sent until you tap a sound.' },
      { sel: '#sdk-tabs', t: 'Knobs · Buttons · Sounds · Scope · Map', x: 'Knobs adds pages of extra knobs. Buttons has scenes, arp and Motion Sequencer switches, Part mute and the pedals. Sounds is your library and the synth’s banks by name. Scope shows the arpeggiator and sequencer notes against the beat and the controller curves the synth sends. Map is where every number lives: a ? means it came from documentation, so tap Learn and move the control on the synth to make it yours.' },
      { t: 'The MIDI page', x: 'Everything on the MIDI cable, for any device: a synth, a controller, a DAW port. Your gear connects once, in My gear (the cable button at the top). Here you can pick In and Out by hand, and the Monitor shows every message decoded as you play or turn knobs.' },
      { sel: '#mh-views', t: 'The views', x: 'Controls works the synth. Player plays a MIDI or MusicXML file on it. Keys sends notes, bend, mod and program changes. CCs is a wall of sliders plus transport and clock. Rules reshape messages. SysEx talks to the deep settings. Monitor reads everything. Learn explains it all.' },
      { sel: '#mh-keys', t: 'Where the LUMI plays', x: 'soundLAB, the synth, or both: the same switch as in My gear, and it works on every page (on the two drum pages the keys are pads). Set to Synth, soundLAB stays quiet for those keys, so the synth is never doubled.' },
      { sel: '#mh-thru', t: 'Thru and Rules', x: 'Thru passes In to Out through your Rules: remap a knob, transpose, force a channel, block aftertouch. The synth’s own keys are not sent back to it, and a LUMI has its own switch instead. Rules can also change what soundLAB itself hears, on every page.' },
      { sel: '#mh-profile', t: 'Device profiles', x: 'Generic speaks plain MIDI to anything. A profile adds named knobs and ready-made SysEx builders for that maker (Yamaha MODX/MONTAGE, Roland…) — nothing else changes.' }
    ],
    helix: [
      { t: 'Helix Stadium', x: 'Control your Helix Stadium from soundLAB. Start Helix Link on this computer once: then soundLAB reads the loaded preset and changes it live, over the USB cable or Wi-Fi. USB MIDI alone gives presets, snapshots, knobs and the looper.' },
      { sel: '#hxd-now', t: 'Play', x: 'The preset by name with Prev / Next, and your eight snapshots by name. Tap the name for every preset on the Helix.' },
      { sel: '#hxd-chain', t: 'Your signal chain', x: 'Each block is a tile in its stomp color. Tap the light to turn it on or off. Tap the name for its main knobs in plain words; All settings shows the rest.' },
      { sel: '#hx-armrow', t: 'Nothing sends until you arm', x: 'Output starts disarmed. Arm opens a 90-second window that every command renews; leaving the page, hiding the app or switching windows disarms it again. Reads never need arming.' },
      { sel: '.hxd-bar', t: 'Undo and Save', x: 'Undo (or Ctrl+Z) takes back the last change on the Helix. Nothing is kept on the pedal until you press Save to Helix.' },
      { sel: '#hx-views', t: 'More views', x: 'Rig: favorites, the eight knobs, pedals, tuner. Blocks: every block and setting. Presets: browse and load. Looper & Song, Mixer, and a Monitor of every message.' }
    ],
    beatpad: [
      { t: 'Beat Pad', x: 'Your Steam Controller as a beat pad: twelve pads on the screen where they sit under your fingers. Tap them, use the keys 1 Q A Z, W E S D, 4 R F V, or play them from the controller. Bank A is a drum kit soundLAB makes itself.' },
      { sel: '#bp-grid', t: 'Your own sounds', x: 'Drag a WAV, MP3 or M4A file from your computer onto a pad. Hold a pad (or tap its three dots) for its editor: move the Beat 1 marker to where the beat starts, turn Sync on so a loop follows the tempo without changing pitch, pick how many bars it is long. Drag a pad onto another to swap them, swipe the pads sideways for the next bank.' },
      { sel: '.bp-modes', t: 'What the pads play', x: 'Drums: hits play at once. Notes and Chords: the notes and chords of your key, the same key as everywhere in soundLAB. Clips: every pad is a loop that starts on the bar; press it again to stop it.' },
      { sel: '.bp-transport', t: 'Play, record, repeat, undo', x: 'Record counts one bar in, then keeps your hits in a loop, snapped to the grid. Play it and record again to add more. Repeat plays a held pad again and again in time. Undo takes back the last take or the last edit.' },
      { sel: '#bp-tap', t: 'One key, one tempo', x: 'Tap here in time to set the tempo for the whole app. The key beside it opens the same key menu as the clef at the top.' },
      { sel: '#bp-side', t: 'The controller', x: 'Start Controller Link on this PC, then press Connect once. From then on this tab finds the controller by itself, and Steam gets it back when you leave. The triggers play harder the faster you pull, the sticks bend the pitch, the trackpads open the filter and add room. A LUMI adds its white keys as extra pads; the switch beside “LUMI keys” gives them back to your synth.' }
    ],
    pads: [
      { t: 'Drum pads', x: 'Finger drums. Eight pads play the drum kit — tap them, use Z X C V / A S D F, or hit them from MIDI keys with real velocity.' },
      { sel: '#pd-mode', t: 'MIDI mapping', x: 'ROLI octave maps eight keys from a base note — with key lights showing the kit on a LUMI, flashing with every hit. GM drums speaks the standard drum-pad map.' }
    ],
    rig: [
      { t: 'My gear', x: 'One place for everything you plug in. Press Connect once: soundLAB finds your LUMI, your synth and your Helix by itself, and every page uses them. A green dot means it is there and answering.' },
      { sel: '.rig-keys', t: 'Where the LUMI plays', x: 'soundLAB’s own sound, the synth, or both. It works on every page. Set to Synth, soundLAB stays quiet for those keys, so nothing sounds twice. If the synth is switched off, the LUMI plays soundLAB until it is back.' },
      { sel: '#rig-out', t: 'Synth plays through', x: 'The MIDI output your synth listens on. “Find it for me” asks each output who is there (that makes no sound) and remembers the answer by name. Pick one by hand only if your synth does not answer.' },
      { sel: '#rig-find', t: 'Find my gear', x: 'Looks again, after you plug something in or switch a synth on. All notes off stops a stuck note. Lights opens the LUMI’s light settings.' },
      { sel: '.rig-tempo', t: 'One tempo for the gear', x: 'soundLAB’s tempo, the number beside the key, goes to your synth and your Helix as MIDI clock, so arpeggios, the synth’s tempo light and delays keep soundLAB’s time. One switch per device. Each device has to be told once to follow: the line under the switches says where.' }
    ],
    lights: [
      { t: 'Lights & help', x: 'One place for how much the app helps you. The Help level is the difficulty: Full shows the scale in color with names, fingers and the next note; None is a bare keyboard. It applies to the Keys page, Scale lessons, Exercises and your keyboard’s own lights.' },
      { t: 'Your keyboard’s lights', x: 'A LUMI lights every key of the scale in the same color as the screen (Color notes by: Interval = by scale degree, Note = every C one color), and follows the app’s key on every page. Play a note after pressing its octave buttons and the app follows the new octave too.' },
      { t: 'LUMI Display', x: 'On by default: during a lesson or practice run the LUMI shows only what to play \u2014 the note to play now steady in its color, the next one blinking \u2014 and the full scale comes back when the run ends. Songs and the Woodshed light the notes to play the same way; Woodshed Wait mode holds the light until you play it. Double-tap your keyboard\u2019s lowest key, or the lesson card, to start and stop a lesson.' },
      { sel: '#lc-remote', t: 'Hands-free', x: 'A pedal, a button on your synth or a page-turner pedal can press Next, Back and Stop on the practice pages, so you never reach for the screen. Set up opens Settings › Hands-free control.' }
    ],
    settings: [
      { t: 'Settings', x: 'App-wide preferences, grouped by section: theme and accent color, one master volume for everything, screen wake, sound in and out, and hands-free control. Your keyboards and gear connect in My gear, the cable button at the top.' },
      { sel: '#set-remote-card', t: 'Hands-free control', x: 'Press Learn beside Next, Back or Stop, then the pedal, synth button or page-turner key. From then on it only moves practice on — it never plays a note, sustains or answers a question. Try it here: the screen says it works.' }
    ]
  };

  var ov = null;
  var steps = [];
  var idx = 0;

  function store() { return App.store; }

  function close() {
    if (ov) { ov.remove(); ov = null; App.emit('tour', { open: false }); }
    document.removeEventListener('keydown', onEsc, true);
  }

  function onEsc(e) {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
  }

  function finishTour() {
    store().set('help.done', true);
    var b = document.getElementById('help-btn');
    if (b) b.classList.remove('hp-pulse');
    close();
  }

  function esc(s) {
    return String(s).replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; });
  }

  function renderStep() {
    if (!ov) return;
    var st = steps[idx];
    var target = st.sel ? document.querySelector(st.sel) : null;
    var rect = null;
    if (target) {
      var r = target.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight) rect = r;
    }
    var ring = ov.querySelector('.hp-ring');
    var card = ov.querySelector('.hp-card');
    if (rect) {
      ring.style.display = '';
      ring.style.left = (rect.left - 6) + 'px';
      ring.style.top = (rect.top - 6) + 'px';
      ring.style.width = (rect.width + 12) + 'px';
      ring.style.height = (rect.height + 12) + 'px';
    } else {
      ring.style.display = 'none';
    }
    var last = idx === steps.length - 1;
    card.innerHTML =
      '<div class="hp-t">' + esc(st.t) + '</div>' +
      '<div class="hp-x">' + esc(st.x) + '</div>' +
      '<div class="row spread" style="margin-top:12px">' +
        '<span class="muted small">' + (idx + 1) + ' of ' + steps.length + '</span>' +
        '<span class="row tight">' +
          (idx > 0 ? '<button type="button" class="btn sm" id="hp-back">Back</button>' : '') +
          '<button type="button" class="btn sm primary" id="hp-next">' + (last ? 'Done' : 'Next') + '</button>' +
        '</span>' +
      '</div>';
    // position: under the target if it fits, else above, else centered
    card.style.visibility = 'hidden';
    card.style.left = '50%';
    card.style.top = '50%';
    card.style.transform = 'translate(-50%,-50%)';
    if (rect) {
      var ch = card.offsetHeight, cw = card.offsetWidth;
      var left = Math.max(10, Math.min(innerWidth - cw - 10, rect.left + rect.width / 2 - cw / 2));
      var top = rect.bottom + 14;
      if (top + ch > innerHeight - 10) top = rect.top - ch - 14;
      if (top < 10) top = Math.max(10, (innerHeight - ch) / 2);
      card.style.transform = 'none';
      card.style.left = left + 'px';
      card.style.top = top + 'px';
    }
    card.style.visibility = '';
    card.querySelector('#hp-next').addEventListener('click', function () {
      if (last) finishTour(); else { idx++; renderStep(); }
    });
    var back = card.querySelector('#hp-back');
    if (back) back.addEventListener('click', function () { idx--; renderStep(); });
  }

  function openTour(page, extraSteps) {
    if (App.showBar) App.showBar(); // tours point at the top bar too
    close();
    steps = extraSteps || TOURS[page] || [
      { t: 'This page', x: 'Explore freely — nothing here can break anything. The clef at the top (key, scale, tempo) is shared by every page, and the gear holds app-wide settings.' }
    ];
    idx = 0;
    ov = document.createElement('div');
    ov.id = 'hp-ov';
    ov.innerHTML = '<div class="hp-ring"></div><div class="hp-card card"></div>' +
      '<button type="button" class="hp-close btn sm" aria-label="Close help">' + App.icon('close', 14) + '</button>';
    document.body.appendChild(ov);
    App.emit('tour', { open: true });
    ov.addEventListener('click', function (e) {
      if (e.target === ov) close();
    });
    ov.querySelector('.hp-close').addEventListener('click', close);
    document.addEventListener('keydown', onEsc, true);
    renderStep();
  }

  function welcome() {
    // 3.0: one app, one tour (soundLAB Gear was a second page with a tour of its own)
    openTour(null, [
      { t: 'Welcome to soundLAB', x: 'Start with Exercises: a short theory and ear-training course you answer by playing. Around it are the tools: guitar, keys, a jam band, a voice trainer and a tuner, and under Gear the controls for your synth, Helix and Beat Pad. They all share one key, one tempo and one MIDI connection.' },
      { t: 'One musical brain', x: 'The clef at the top always shows your key and tempo. They are shared by EVERYTHING. Tap it to change them once: the fretboard re-colors, the keys follow, the chords and the jam band move to the new key. Tap any page’s key title to do the same. Its metronome ▶ starts the click from any page.' },
      { sel: '#tp', t: 'One Play button', x: 'Play, Stop and Record sit beside the key on every page. Play starts what the page you are on plays: a scale run, the jam band, a chord progression. On a page with nothing to play it starts the metronome. Stop stops everything at once.' },
      { t: 'Sections', x: 'The tabs (along the bottom on phones) are the app’s sections: Practice, Guitar, Keys, Voice, Songs, Gear. The buttons under them switch pages inside a section (Neck / Chords / Tab, Piano / Charts / Pads…).' },
      { sel: '#rig-btn', t: 'My gear', x: 'The cable button connects your keyboards, synth and Helix once, for every page. It shows what soundLAB found, and one switch says where your LUMI plays: soundLAB, the synth, or both.' },
      { sel: '#met-btn', t: 'The metronome', x: 'Always one tap away in the top corner: it opens over any page and keeps playing when you close it.' },
      { t: 'Whenever you’re lost', x: 'Tap the ? in the top bar — it explains whichever page you’re on, step by step. Try it on every page once.' }
    ]);
  }

  function init() {
    App.injectCSS('help',
      '#hp-ov{position:fixed;inset:0;z-index:500;background:rgba(5,7,10,0.55)}' +
      '.hp-ring{position:absolute;border:2.5px solid var(--accent);border-radius:12px;' +
        'box-shadow:0 0 22px var(--accent-glow);background:rgba(255,255,255,0.06);pointer-events:none}' +
      '.hp-card{position:absolute;width:min(320px,86vw);padding:16px 18px;z-index:2;' +
        'background:var(--card);border:1px solid var(--accent);box-shadow:0 12px 40px rgba(0,0,0,0.5)}' +
      '.hp-t{font-weight:700;font-size:16px;margin-bottom:6px}' +
      '.hp-x{font-size:13.5px;line-height:1.5;color:var(--muted)}' +
      '.hp-close{position:absolute;top:calc(10px + env(safe-area-inset-top,0px));right:12px;z-index:2}' +
      '#help-btn.hp-pulse .ic{animation:hp-pp 2s ease-in-out infinite}' +
      '@keyframes hp-pp{0%,100%{opacity:1}50%{opacity:0.35}}'
    );

    var btn = document.getElementById('help-btn');
    if (btn) {
      btn.innerHTML = '<svg class="ic" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
        'stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9.2"/>' +
        '<path d="M9.4 9.2a2.7 2.7 0 0 1 5.2 1c0 1.8-2.6 2.2-2.6 3.8"/><circle cx="12" cy="17.4" r="0.4" fill="currentColor"/></svg>';
      if (!store().get('help.done', false)) btn.classList.add('hp-pulse');
      btn.addEventListener('click', function () {
        openTour(App.active);
        this.blur();
      });
    }

    // fresh install: say hello once
    if (!store().get('help.seen', false)) {
      store().set('help.seen', true);
      setTimeout(welcome, 700);
    }
  }

  // the shell boots synchronously after all scripts — run right after
  setTimeout(init, 0);

  window.Help = { open: openTour, TOURS: TOURS, close: close, isOpen: function () { return !!ov; } };
})();
