#if SELFTEST
import CoreMIDI
import WebKit

/// Only in the build that GitHub runs on a simulated iPad (.github/workflows/ios.yml): two
/// pretend instruments, a "LUMI Keys" and a "MODX", go through the real CoreMIDI and the real
/// page. The result is written to Documents/selftest.json.
final class SelfTest {
    private var client = MIDIClientRef()
    private var ends: [String: (out: MIDIEndpointRef, got: [UInt8])] = [:]
    private var lumiKeys = MIDIEndpointRef()
    private var made: [Int32] = []          // what CoreMIDI said when the pretend gear was made
    private weak var web: WKWebView?

    init(web: WKWebView) {
        self.web = web
        MIDIClientCreateWithBlock("pretend gear" as CFString, &client, nil)
        for name in ["LUMI Keys", "MODX"] {
            var end = MIDIEndpointRef()
            let status = MIDIDestinationCreateWithBlock(client, name as CFString, &end) { [weak self] list, _ in
                var bytes: [UInt8] = []
                for packet in list.unsafeSequence() {
                    let offset = MemoryLayout<MIDIPacket>.offset(of: \MIDIPacket.data)!
                    bytes += UnsafeRawBufferPointer(start: UnsafeRawPointer(packet).advanced(by: offset),
                                                    count: Int(packet.pointee.length))
                }
                DispatchQueue.main.async { self?.ends[name]?.got += bytes }
            }
            made.append(status)
            ends[name] = (end, [])
        }
        made.append(MIDISourceCreate(client, "LUMI Keys" as CFString, &lumiKeys))
        DispatchQueue.main.asyncAfter(deadline: .now() + 25) { [weak self] in self?.connect() }
    }

    private func run(_ js: String, _ done: @escaping (Any?) -> Void) {
        web?.callAsyncJavaScript(js, arguments: [:], in: nil, in: .page) { result in
            switch result {
            case .success(let value): done(value)
            case .failure(let error): done("error: \(error)")
            }
        }
    }

    private func connect() {
        run("""
        const a = await navigator.requestMIDIAccess({sysex: true});
        window.__t = {notes: [], a};
        a.inputs.forEach(p => p.addEventListener('midimessage', e => __t.notes.push(Array.from(e.data))));
        await App.midi.enable();
        const by = n => [...a.outputs.values()].find(p => p.name.includes(n));
        by('LUMI').send([0x90, 60, 100]);
        by('MODX').send([0xF0, ...Array(700).fill(0x11), 0xF7]);
        by('MODX').send([0xB0, 74, 99], performance.now() + 200);
        return {url: location.href, secure: isSecureContext, worker: !!navigator.serviceWorker,
                worklet: !!(new AudioContext()).audioWorklet, mic: !!navigator.mediaDevices, platform: App.midi.platform,
                version: typeof APP_VERSION === 'undefined' ? '' : APP_VERSION,
                ins: [...a.inputs.values()].map(p => p.name), outs: [...a.outputs.values()].map(p => p.name)};
        """) { [weak self] page in
            self?.playLumi()
            DispatchQueue.main.asyncAfter(deadline: .now() + 3) { self?.finish(page) }
        }
    }

    private func playLumi() {
        for bytes in [[0x90, 64, 90], [0xE0, 0, 80], [0xF0] + [UInt8](repeating: 0x22, count: 400) + [0xF7]] as [[UInt8]] {
            let room = 1024
            let raw = UnsafeMutableRawPointer.allocate(byteCount: room, alignment: 8)
            let list = raw.assumingMemoryBound(to: MIDIPacketList.self)
            _ = MIDIPacketListAdd(list, room, MIDIPacketListInit(list), 0, bytes.count, bytes)
            MIDIReceived(lumiKeys, list)
            raw.deallocate()
        }
    }

    private func finish(_ page: Any?) {
        run("return {got: __t.notes.map(m => m.length > 8 ? m.length : m), status: App.midi.ready, lumi: !!App.midi.lumi}") { [weak self] heard in
            guard let self else { return }
            let lumi = self.ends["LUMI Keys"]?.got ?? [], modx = self.ends["MODX"]?.got ?? []
            let report: [String: Any] = ["page": page ?? NSNull(), "heard": heard ?? NSNull(),
                                         "made": self.made.map(Int.init), "lumi": lumi.map(Int.init), "modx": modx.map(Int.init)]
            let file = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("selftest.json")
            try? JSONSerialization.data(withJSONObject: report).write(to: file)
        }
    }
}
#endif
