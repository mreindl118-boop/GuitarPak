# Sheet music to notes (SheetLab, in Songs › Songs)

(3.0: the Play section is called Songs, so the page is Songs › Songs. It was Play › Songs. "Play on
synth" opens Gear › MIDI's Player in the same window.)

Turn a PDF, a scan or a photo of printed sheet music into MIDI and MusicXML, on the device. It is not a
page of its own: the **Open a score** card at the top of Songs › Songs takes the file, and the result has
the same choices as a MIDI file. (Brought back in 2.6.1 from the unmerged 1.4.0 work, PR #90, without its
Scan and Library pages: see "What changed from PR #90" at the end.)

## Use it

1. Songs › Songs › **Open a score** › **Choose a file**: a PDF, or one or more pictures (PNG, JPG, WEBP,
   BMP; TIFF / HEIC where the browser opens them). Several pictures are pages, in name order.
2. The first time, the card asks before anything downloads: **Download the reader (107 MB, once)**
   (77 MB of models, 28 MB of runtime, 2 MB of PDF reader). After that it works offline. Your files are
   never sent anywhere.
3. A bar and one line say what it is doing (page, staff). **Stop** ends it at once.
4. The result: the title, bars and notes, then **Play on synth**, **Practice**, **Open as tab**,
   **Keep in my library**, **.mid** and **.musicxml**.

Settings are the app's: tempo = the app tempo (met.bpm), piano, no transpose, two-page spreads split,
low-resolution scans enhanced, PDFs at 300 dpi. Tempo, transpose and key shifting are in the Hub Player
(Play on synth) and the Woodshed (Practice), so the card has no options of its own.

Recognition is good on clean printed scores and decent on photos taken straight on. Not handwriting.
Check the result by ear.

## My library

The chip list under **My library** on the Songs page (the Add a song card) is the one library:

- saved tabs (Save to library, as before), and
- kept scores: **Keep in my library** in Open a score saves the opened file as MIDI (a MIDI file, a
  MusicXML score or sheet music). Its chip opens it in Open a score again, with the same choices.

Stored in `guitarlab.sg.lib` (each entry has an `id`; a score is `{id, name, kind: 'score', mid: base64
MIDI, from}`). **Charts on GitHub** (Settings › Backup, js/chartsync.js) syncs it with the charts, in the
same file of the owner's PRIVATE repo, merged per entry by id. MusicXML is not kept (download it from
the result); a score is a few KB.

## Where it works

| Where | Status |
|---|---|
| Chrome / Edge (desktop, Android) | Works (tested headless in Chromium). |
| iPad Safari and the home-screen app (iPadOS 16.4 or later, which WebAssembly SIMD needs), Firefox | Expected to work, not yet tested. |
| Android app (APK) | The card says the app cannot open files yet (its WebView has no file picker). Use the site in Chrome. |
| claude.ai artifact | Not available (no models/omr there); the card says so. |

A page takes about 20 to 35 s on a computer (up to 3 helper workers), 45 to 75 s on a phone or iPad (one
worker).

## How it works

SheetLab is the owner's app, built on [homr](https://github.com/liebharc/homr), an open-source optical
music recognition engine. soundLAB carries a JavaScript port of homr's recognition path and of SheetLab's
own steps around it.

| Step | What happens | Where |
|---|---|---|
| Page in | PDF pages are rendered with pdf.js, one at a time. Pictures are decoded by the browser. Transparent pictures are put on white. | `js/sheetlab.js` (App.sheetLab), UI in `js/songs.js` |
| SheetLab prep | Dark scan frames are stripped, low-resolution scans are upscaled and sharpened, two-page spreads are split. | `js/omr/engine.js` |
| homr prep | Crop to the paper, resize to 1920 px wide (Pillow's bicubic, byte-exact), contrast (CLAHE). | `js/omr/autocrop.js`, `resize.js`, `color_adjust.js` |
| Segmentation | A neural network marks staff lines, note heads, stems and rests, clefs and keys, and other symbols. | `js/omr/inference_segnet.js` |
| Structure | Staffs, bar lines, notes, braces, grand staffs and systems are found and repaired. | `js/omr/staff_detection.js` and the modules after it in `js/omr/manifest.js` |
| Reading | Each staff is straightened and read by a transformer (TrOMR) into music tokens. | `js/omr/staff_parsing.js`, `staff_dewarping.js`, `transformer_*.js` |
| Output | Voices from every page are merged. MusicXML 4.0 is written, then MIDI with your tempo, instrument and transpose. | `js/omr/music_xml_generator.js`, `midi.js`, `mxl.js` |

All of it runs in `js/omr/worker.js`, a classic Web Worker; its message protocol is documented in the
file. The js/omr code is not precached by sw.js: it is fetched (and then kept) the first time music is
read; sw.js sends models/omr/ straight to the network. The page never blocks, because the app's audio runs on the main thread.

### Faithful to the original

The port is checked against the Python originals, stage by stage, on 7 public-domain pages and on
synthetic cases. "Python" here means the reference stack in `tools/omr/README.md` (homr with
opencv-python-headless 5.0.0.93, Pillow 13.0.0, onnxruntime 1.31.1, music21 10.5.2), not the older
versions homr's own lock file pins.

| Stage | Result against Python |
|---|---|
| Image steps, segmentation masks, staff detection, staff straightening, MusicXML writer | Byte-identical, except **Enhance low-res scans**' upscale (6 of 8.2 million values off by 1, from Intel IPP rounding in OpenCV's x86 bicubic resize). |
| MIDI | Byte-identical to what SheetLab writes with music21 and mido (294 of 294 cases). |
| Reading model | 2,951 of 2,954 symbols agree; voices are identical on 4 of 7 pages; the MusicXML differs on 2 (one slur lost, one extra *f* dynamic); the MIDI is identical on all 7 pages. |

The reading model's few differences come from floating-point rounding in the browser's math, at places
where the model was nearly undecided.

The suites here are `omr-np`, `omr-vocab`, `omr-xml`, `omr-runtime`, `omr-midi`, `omr-e2e` and `sheetlab`.
The Python reference tools (`tools/omr/`, ~10,000 lines) and the parity suites that need their dumps
(omr-cv, -pil, -boxes, -model, -segment, -staff, -read) stayed on the PR #90 branch
`claude/verify-project-files-4bchk6`: restore them from there to re-check the port against Python.

soundLAB also does better than the Python engine in a few places:

- **Repeats:** when music21 can't expand the repeats (Brahms, Vals no. 3), the Python engine fails the
  whole file. soundLAB writes the MIDI without expanding the repeats and says so.
- **Titles:** a title with non-Latin-1 characters gives a broken MIDI file in Python. soundLAB writes it
  correctly.
- **Transparent pictures:** these turn black in Python. soundLAB puts them on white.
- **Cover pages:** homr's newer "No noteheads or clefs found" message counts as a cover page, as the
  engine intended.
- **Instrument:** exported MusicXML carries the chosen instrument.

### Runtime and models

- The neural networks run with [ONNX Runtime Web](https://onnxruntime.ai/) 1.31.1 on WebAssembly.
  WebGPU is not used: the int8 models have no GPU kernels for their heavy operations, and it would change
  the results.
- Image processing uses [OpenCV.js](https://docs.opencv.org/) 5.0.0, the version of the Python reference
  stack the port was checked against (opencv-python-headless 5.0.0.93, Pillow 13.0.0, onnxruntime 1.31.1,
  music21 10.5.2; see `tools/omr/README.md`). homr's own lock file pins older versions (OpenCV 4.13,
  Pillow 12.1, onnxruntime 1.24, music21 10.3), and OpenCV 5 changed a few results the port follows
  (HoughLinesP's shape, boxPoints, minAreaRect angles). Where opencv.js differs from the x86 Python build,
  the kernel is ported (`js/omr/cv.js`).
- **Loading:** opencv.js, onnxruntime-web and pdf.js load from jsDelivr with pinned versions. Each file
  is checked against its SHA-256 before it runs, and is kept in Cache Storage (`soundlab-omr-v1`,
  `soundlab-omr-pdfjs-v1`).
- **Models:** the three models (segmentation, encoder, decoder) are in `models/omr/`. They are split into
  parts of at most 14 MB, with a `manifest.json` of SHA-256 sums, and are also kept in
  `soundlab-omr-v1`. App updates never clear these caches.
- **Model sizes:** segmentation and the encoder are int8-quantized versions of homr's float models. They
  are 14.4 MB and 15.4 MB instead of 57 MB and 53 MB. The decoder is homr's own int8 model (47.4 MB).

## Licences and credits

soundLAB is licensed under the GNU AGPL-3.0 (see `LICENSE`) because it includes homr's code and models.

| Part | Licence |
|---|---|
| homr code and model weights ([github.com/liebharc/homr](https://github.com/liebharc/homr)) | AGPL-3.0. For the licences of the data the models were trained on, see homr's LICENSE_FAQ.md. |
| ONNX Runtime Web | MIT |
| OpenCV.js (loaded from jsDelivr), and OpenCV 5.0.0 functions ported in `js/omr/cv.js` and `js/omr/staff_dewarping.js` (RotatedRect::points, fitEllipse, the Jacobi SVD and back substitution, the eigen solver, findNonZero, the 8-bit warpAffine, Subdiv2D) | Apache-2.0 |
| pdf.js | Apache-2.0 |
| Pillow 13.0.0's resampling (`Resample.c`), ported in `js/omr/pil.js` | MIT-CMU (HPND) |
| music21 10.5.2's MusicXML-to-MIDI path, ported in `js/omr/midi.js` | BSD-3-Clause |
| mido 1.3.3's MIDI file writer, ported in `js/omr/midi.js` | MIT |
| x86-simd-sort (as bundled in numpy 2.4.6: `argsort`'s sorting networks), ported in `js/omr/np.js` | BSD-3-Clause |

The copyright lines and licence texts of the ported code are in
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
| Test pages: Mutopia Project scores (Brahms, Bach, Handel, Arbeau, Carcassi, Mozart, Sousa) | Public domain |

## What changed from PR #90

- No Play › Scan page and no Play › Library page: the Open a score card and the Songs list do those jobs.
- No public `library` branch on GuitarPak: the library syncs through Charts on GitHub (private repo).
- No "Played" entries (they came from the Studio, which left in 2.5.0) and no per-scan options UI.
- No IndexedDB library, no second GitHub key, no Woodshed "My library" button.
