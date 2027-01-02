#!/usr/bin/env bash
# soundLAB headless test suites (Node + Playwright + Chromium).
#   tests/run.sh             all suites
#   tests/run.sh game quiz   just those
# Needs playwright on NODE_PATH (cloud: NODE_PATH=/opt/node22/lib/node_modules); the sheet music
# suites (omr-*, sheetlab) also want onnxruntime-web, @techstark/opencv-js and pdfjs-dist there and
# print SKIP without them (the workflow installs them).
set -u
cd "$(dirname "$0")/.."
# SL_PORT runs a second copy side by side (default 4573)
export SL_PORT=${SL_PORT:-4573} SL_URL=${SL_URL:-http://127.0.0.1:${SL_PORT:-4573}/index.html}
# SL_PART=2 SL_PARTS=3 = every third suite of the list, from the second on. The online run has
# three machines (.github/workflows/tests.yml); their parts together are the whole list
# (suite pages-deploy checks that). SL_LIST=1 only prints the names.
suites=(${@:-fingering keynames exercise-seq fivefinger chordshapes flow lights keys bothhands chordchart chordchanges practice game quiz quiz-correction earkey nav gear smoke trim assets tokens omr-e2e update audio-level midihub midihub-lock midihub-wheel audioin btmidi colors note-palette multiin lumidisplay lumi-painter display-master lumi-contexts midi-ports midi-ingress pitch-lock sound-lock performance-engine performance-import performance performance-safety practice-progress practice-progress-ui performance-progress practice-input practice-audio pages-deploy pages-next release-workflow practiceplan prompts practicesession teachernotes songlist learn-instruments instrument-xp instrument-session context-global midihub-player helix helix-deck controllerlink beatpad synthdeck synthdeck-scope lumizones livesets synthundo lumiplays rig modxreal modxwire modxlook modxwave modxwave-side modxlink modxfaders modxplays modxwheels lumitouch clock transport transport-pages oneopen synthconnect portnames synthconn remote remote-quiz remote-keys remote-shed remote-plan remote-runners weakspots midiguitar vocal-analysis vocal vocal-sung voicenotes voiceplay karaoke voice-dsp sidetone fullscreen nowplaying keychange songlessons activechords chordtrack songtutor chartsync modes ipad-synth sw-update lumi-fallback keybend omr-np omr-vocab omr-xml omr-runtime omr-midi taps sheetlab diag})
part=${SL_PART:-1} parts=${SL_PARTS:-1} mine=() i=0
for t in "${suites[@]}"; do [ $((i % parts + 1)) = "$part" ] && mine+=("$t"); i=$((i + 1)); done
[ ${#mine[@]} -gt 0 ] || { echo "part $part of $parts has no suite to run"; exit 2; }
[ -n "${SL_LIST:-}" ] && { printf '%s\n' "${mine[@]}"; exit 0; }
# Keep concurrent baseline/feature runs from overwriting one another's logs.
log_dir=${SL_LOG_DIR:-/tmp}
mkdir -p "$log_dir"
python3 tests/serve.py & srv=$!
trap 'kill $srv 2>/dev/null' EXIT
for i in 1 2 3 4 5 6 7 8 9 10; do python3 -c "import urllib.request;urllib.request.urlopen('http://127.0.0.1:$SL_PORT/index.html')" 2>/dev/null && break; sleep 0.3; done
fail=0
for t in "${mine[@]}"; do
  echo "== $t"
  node "tests/$t.test.js" > "$log_dir/sl-$t.out" 2>&1 && echo "   pass ($(grep -c PASS "$log_dir/sl-$t.out") checks)" || { fail=1; grep -E "FAIL|Error" "$log_dir/sl-$t.out" | head -20; }
done
[ $fail = 0 ] && echo "ALL SUITES PASS" || echo "SOME SUITES FAILED (full logs: $log_dir/sl-<suite>.out)"
exit $fail
