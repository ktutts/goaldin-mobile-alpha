import Foundation

// Only the active workout's live measurement crosses the device boundary.
struct WatchPacket: Codable {
    let v: Int
    let kind: String
    let bpm: Double
    let at: Double
    init(bpm: Double, at: Date) {
        self.v = 1; self.kind = "heart_rate"; self.bpm = bpm
        self.at = at.timeIntervalSince1970 * 1000
    }
    static func validated(_ data: Data, now: Date = Date()) -> WatchPacket? {
        guard data.count <= 512, let packet = try? JSONDecoder().decode(Self.self, from: data),
              packet.v == 1, packet.kind == "heart_rate", packet.bpm.isFinite,
              packet.bpm > 0, packet.bpm <= 300, packet.at.isFinite, packet.at > 0 else { return nil }
        let age = now.timeIntervalSince1970 * 1000 - packet.at
        guard age >= -2000, age <= 10000 else { return nil }
        return packet
    }
}
