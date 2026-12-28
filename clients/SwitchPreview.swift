import Foundation

struct Device: Decodable {
    enum Capability: String, Decodable { case `switch`, temperature }
    enum State: String, Decodable { case on, off, available, unknown, offline }
    let provider, id, name: String
    let capability: Capability
    let state: State
    private enum CodingKeys: String, CodingKey { case provider, id, name, capability, state, celsiusTenths }
    private let celsiusTenths: Int?

    init(from decoder: Decoder) throws {
        let data = try decoder.container(keyedBy: CodingKeys.self)
        provider = try data.decode(String.self, forKey: .provider)
        id = try data.decode(String.self, forKey: .id)
        name = try data.decode(String.self, forKey: .name)
        capability = try data.decode(Capability.self, forKey: .capability)
        state = try data.decode(State.self, forKey: .state)
        if capability == .temperature && state == .available {
            celsiusTenths = try data.decode(Int.self, forKey: .celsiusTenths)
        } else {
            celsiusTenths = nil
        }
    }

    func preview() throws -> String {
        for label in [provider, id, name] {
            guard !label.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
                  label.rangeOfCharacter(from: .controlCharacters.union(CharacterSet(charactersIn: "|\u{2028}\u{2029}"))) == nil
            else { throw PreviewError.invalidDevice }
        }
        let reading: String
        switch (capability, state) {
        case (.switch, .on), (.switch, .off):
            reading = "\(state.rawValue) | enabled"
        case (.switch, .unknown), (.switch, .offline):
            reading = "\(state.rawValue) | disabled"
        case (.temperature, .unknown), (.temperature, .offline):
            reading = "\(state.rawValue) | read-only"
        case (.temperature, .available):
            guard let tenths = celsiusTenths, (-1000...2000).contains(tenths)
            else { throw PreviewError.invalidDevice }
            let sign = tenths < 0 ? "-" : ""
            reading = "\(sign)\(abs(tenths) / 10).\(abs(tenths) % 10) °C | read-only"
        default:
            throw PreviewError.invalidDevice
        }
        return "\(provider)/\(id) | \(name) | \(reading)"
    }
}

enum PreviewError: Error { case invalidDevice, unsupportedVersion }
struct Snapshot: Decodable { let schemaVersion: Int; let devices: [Device] }
let snapshot = try JSONDecoder().decode(Snapshot.self, from: FileHandle.standardInput.readDataToEndOfFile())
guard snapshot.schemaVersion == 1 else { throw PreviewError.unsupportedVersion }
let lines = try snapshot.devices.map { try $0.preview() }
lines.forEach { print($0) }
