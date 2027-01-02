import CoreAudioKit
import CoreMIDI
import UIKit
import WebKit

/// CoreMIDI for the page's Web MIDI (Resources/webmidi.js, which also lists the messages).
/// Every output is reached by its own id, so the LUMI's lights and the synth work side by
/// side. Main thread only, except `receive`, which CoreMIDI calls on its own thread.
final class MIDIBridge: NSObject {
    private var client = MIDIClientRef()
    private var inPort = MIDIPortRef()
    private var outPort = MIDIPortRef()
    private var connected = Set<MIDIEndpointRef>()
    weak var webView: WKWebView?

    private static let timebase: mach_timebase_info_data_t = {
        var t = mach_timebase_info_data_t()
        mach_timebase_info(&t)
        return t
    }()
    private static func ticks(ms: Double) -> UInt64 {
        UInt64(max(0, ms) * 1_000_000 * Double(timebase.denom) / Double(timebase.numer))
    }
    private static func ms(ticks: UInt64) -> Double {
        Double(ticks) * Double(timebase.numer) / Double(timebase.denom) / 1_000_000
    }

    func handle(_ body: [String: Any]) {
        switch body["cmd"] as? String {
        case "start":
            start()
        case "send":
            guard let id = body["id"] as? String, let data = body["data"] as? [NSNumber] else { return }
            send(data.map { $0.uint8Value }, to: id, delay: (body["delay"] as? NSNumber)?.doubleValue ?? 0)
        case "clear":
            if let id = body["id"] as? String, let out = destination(id) { MIDIFlushOutput(out) }
        case "bluetooth":
            presentBluetoothPairing()
        default:
            break
        }
    }

    /// Also called again after a page reload: the new page then only needs the list.
    private func start() {
        if client == 0 {
            MIDIClientCreateWithBlock("soundLAB" as CFString, &client) { [weak self] _ in
                DispatchQueue.main.async { self?.refresh() }   // plugged in, unplugged, paired
            }
            MIDIInputPortCreateWithBlock(client, "soundLAB In" as CFString, &inPort) { [weak self] list, ref in
                self?.receive(list, from: MIDIEndpointRef(UInt(bitPattern: ref)))
            }
            MIDIOutputPortCreate(client, "soundLAB Out" as CFString, &outPort)
        }
        refresh()
    }

    private func refresh() {
        let sources = (0..<MIDIGetNumberOfSources()).map(MIDIGetSource).filter(isOnline)
        let outputs = (0..<MIDIGetNumberOfDestinations()).map(MIDIGetDestination).filter(isOnline)
        // connect each source once: twice would deliver every note twice
        for source in sources where !connected.contains(source) {
            MIDIPortConnectSource(inPort, source, UnsafeMutableRawPointer(bitPattern: UInt(source)))
        }
        connected = Set(sources)
        let ports = ["inputs": sources.map(describe), "outputs": outputs.map(describe)]
        guard let data = try? JSONSerialization.data(withJSONObject: ports),
              let json = String(data: data, encoding: .utf8) else { return }
        emit("ports(\(json))")
    }

    private func isOnline(_ endpoint: MIDIEndpointRef) -> Bool {
        var offline: Int32 = 0
        MIDIObjectGetIntegerProperty(endpoint, kMIDIPropertyOffline, &offline)
        return endpoint != 0 && offline == 0
    }
    private func uid(_ endpoint: MIDIEndpointRef) -> String {
        var id: Int32 = 0
        MIDIObjectGetIntegerProperty(endpoint, kMIDIPropertyUniqueID, &id)
        return String(id)
    }
    private func text(_ endpoint: MIDIEndpointRef, _ key: CFString) -> String {
        var value: Unmanaged<CFString>?
        guard MIDIObjectGetStringProperty(endpoint, key, &value) == noErr else { return "" }
        return value?.takeRetainedValue() as String? ?? ""
    }
    private func describe(_ endpoint: MIDIEndpointRef) -> [String: String] {
        ["id": uid(endpoint), "name": text(endpoint, kMIDIPropertyDisplayName),
         "maker": text(endpoint, kMIDIPropertyManufacturer)]
    }
    private func destination(_ id: String) -> MIDIEndpointRef? {
        (0..<MIDIGetNumberOfDestinations()).map(MIDIGetDestination).first { uid($0) == id }
    }

    /// Any length: a long SysEx goes out as several packets in one list.
    private func send(_ bytes: [UInt8], to id: String, delay: Double) {
        guard outPort != 0, !bytes.isEmpty, let out = destination(id) else { return }
        let chunk = 256
        let room = MemoryLayout<MIDIPacketList>.size + bytes.count + (bytes.count / chunk + 1) * 32
        let raw = UnsafeMutableRawPointer.allocate(byteCount: room, alignment: MemoryLayout<MIDIPacketList>.alignment)
        defer { raw.deallocate() }
        let list = raw.assumingMemoryBound(to: MIDIPacketList.self)
        var packet: UnsafeMutablePointer<MIDIPacket>? = MIDIPacketListInit(list)
        // 0 = now; anything else is a time on the host clock (the MIDI clock's ticks use it)
        let time = delay > 0 ? mach_absolute_time() + Self.ticks(ms: delay) : 0
        var at = 0
        while at < bytes.count, let here = packet {
            let part = Array(bytes[at..<min(at + chunk, bytes.count)])
            packet = MIDIPacketListAdd(list, room, here, time, part.count, part)
            at += part.count
        }
        if packet != nil { MIDISend(outPort, out, list) }
    }

    private func receive(_ list: UnsafePointer<MIDIPacketList>, from source: MIDIEndpointRef) {
        let now = mach_absolute_time()
        var calls: [(bytes: String, age: Double)] = []
        for packet in list.unsafeSequence() {
            let count = Int(packet.pointee.length)
            let offset = MemoryLayout<MIDIPacket>.offset(of: \MIDIPacket.data)!
            let bytes = UnsafeRawBufferPointer(start: UnsafeRawPointer(packet).advanced(by: offset), count: count)
            let stamp = packet.pointee.timeStamp
            calls.append((bytes.map { String($0) }.joined(separator: ","),
                          stamp > 0 && stamp < now ? Self.ms(ticks: now - stamp) : 0))
        }
        DispatchQueue.main.async { [weak self] in
            guard let self, self.connected.contains(source) else { return }
            let id = self.uid(source)
            self.emit(calls.map { "data('\(id)',[\($0.bytes)],\($0.age))" }.joined(separator: ";window.__slMIDI."))
        }
    }

    private func emit(_ call: String) {
        webView?.evaluateJavaScript("if (window.__slMIDI) { window.__slMIDI.\(call) }", completionHandler: nil)
    }

    // ---- Bluetooth: Apple's own pairing sheet
    private func presentBluetoothPairing() {
        let pairing = CABTMIDICentralViewController()
        pairing.navigationItem.rightBarButtonItem = UIBarButtonItem(
            systemItem: .done, primaryAction: UIAction { _ in Screen.top?.dismiss(animated: true) })
        let sheet = UINavigationController(rootViewController: pairing)
        sheet.modalPresentationStyle = .formSheet
        Screen.top?.present(sheet, animated: true)
    }
}

enum Screen {
    static var top: UIViewController? {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        var top = scenes.flatMap(\.windows).first(where: \.isKeyWindow)?.rootViewController
        while let next = top?.presentedViewController { top = next }
        return top
    }
}
