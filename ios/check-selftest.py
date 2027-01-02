"""Reads what the simulated iPad wrote (Sources/SelfTest.swift) and fails on anything missing."""
import json, sys
r = json.load(open(sys.argv[1]))
page, heard, lumi, modx = r["page"], r["heard"], r["lumi"], r["modx"]
print(json.dumps({"made": r["made"], "page": page, "heard": heard, "lumi": len(lumi), "modx": len(modx)}, indent=1))
def has(data, part): return any(data[i:i + len(part)] == part for i in range(len(data)))
checks = {
    "the pretend LUMI and MODX were made": r["made"] == [0, 0, 0],
    "the page is the site, secure": isinstance(page, dict) and page["url"].startswith("https://") and page["secure"],
    "service worker, microphone and audio worklets are there": isinstance(page, dict) and page["worker"] and page["mic"] and page["worklet"],
    "soundLAB uses Web MIDI": isinstance(page, dict) and page["platform"] == "web",
    "a note reaches the LUMI only": has(lumi, [0x90, 60, 100]) and not has(modx, [0x90, 60, 100]),
    "a 702-byte message reaches the MODX whole": has(modx, [0xF0] + [0x11] * 700 + [0xF7]),
    "a timed message reaches the MODX": has(modx, [0xB0, 74, 99]),
    "the LUMI's key, bend and long message arrive": isinstance(heard, dict) and all(x in heard["got"] for x in ([0x90, 64, 90], [0xE0, 0, 80], 402)),
}
for name, good in checks.items(): print("PASS" if good else "FAIL", name)
sys.exit(not all(checks.values()))
