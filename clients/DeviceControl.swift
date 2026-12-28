import CoreFoundation
import Foundation

enum DeviceControl {
    enum ValidationError: Error, LocalizedError {
        case invalidSnapshot, invalidCommand, unavailable

        var errorDescription: String? {
            switch self {
            case .invalidSnapshot: return "Invalid v2 snapshot"
            case .invalidCommand: return "Invalid simulation command"
            case .unavailable: return "Control unavailable for the selected device"
            }
        }
    }

    static func command(
        snapshot: [String: Any], provider: String, id: String, key: String, value: Any
    ) throws -> [String: Any] {
        let kind: String
        switch (provider, key) {
        case ("tplink", "power"), ("hue", "power"): kind = "boolean"
        case ("hue", "brightness"): kind = "number"
        default: throw ValidationError.invalidCommand
        }
        guard id.range(of: #"\A[A-Za-z0-9_-]{1,48}\z"#, options: .regularExpression) != nil,
              accepts(value, kind: kind)
        else { throw ValidationError.invalidCommand }
        guard number(snapshot["schemaVersion"]) == 2, let devices = snapshot["devices"] as? [[String: Any]]
        else { throw ValidationError.invalidSnapshot }

        let matches = devices.filter { $0["provider"] as? String == provider && $0["id"] as? String == id }
        guard matches.count == 1, let readings = matches[0]["readings"] as? [[String: Any]],
              (1...32).contains(readings.count)
        else { throw ValidationError.unavailable }
        let selected = readings.filter { $0["key"] as? String == key }
        guard selected.count == 1, let reading = selected.first,
              reading["state"] as? String == "available", reading["kind"] as? String == kind,
              accepts(reading["value"], kind: kind)
        else { throw ValidationError.unavailable }

        return ["provider": provider, "id": id, "key": key, "value": value]
    }

    private static func accepts(_ raw: Any?, kind: String) -> Bool {
        if kind == "boolean" {
            guard let value = raw as? NSNumber else { return false }
            return CFGetTypeID(value) == CFBooleanGetTypeID()
        }
        guard let value = number(raw) else { return false }
        return (1...100).contains(value) && value.rounded(.towardZero) == value
    }

    private static func number(_ raw: Any?) -> Double? {
        guard let value = raw as? NSNumber, CFGetTypeID(value) != CFBooleanGetTypeID(),
              value.doubleValue.isFinite
        else { return nil }
        return value.doubleValue
    }
}

#if !DEVICE_CONTROL_LIBRARY
@main
enum DeviceControlCLI {
    static func main() {
        do {
            let args = CommandLine.arguments
            guard args.count == 5 else {
                FileHandle.standardError.write(Data("Usage: DeviceControl provider id key value\n".utf8))
                exit(1)
            }
            let raw = try JSONSerialization.jsonObject(with: FileHandle.standardInput.readDataToEndOfFile())
            guard let snapshot = raw as? [String: Any] else { throw DeviceControl.ValidationError.invalidSnapshot }
            let value = try JSONSerialization.jsonObject(with: Data(args[4].utf8), options: .fragmentsAllowed)
            let command = try DeviceControl.command(snapshot: snapshot, provider: args[1], id: args[2],
                                                    key: args[3], value: value)
            let bytes = try JSONSerialization.data(withJSONObject: command, options: .sortedKeys)
            FileHandle.standardOutput.write(bytes + Data([10]))
        } catch {
            FileHandle.standardError.write(Data(("DeviceControl: " + error.localizedDescription + "\n").utf8))
            exit(1)
        }
    }
}
#endif
