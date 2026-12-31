import CoreFoundation
import Foundation

typealias Object = [String: Any]

enum PreviewError: Error { case invalidSnapshot }

let states: Set<String> = ["available", "unknown", "offline", "stale", "unsupported"]
let kinds: Set<String> = ["number", "boolean", "text"]

func token(_ raw: Any?, _ pattern: String) throws -> String {
    guard let value = raw as? String, value.range(of: pattern, options: .regularExpression) != nil
    else { throw PreviewError.invalidSnapshot }
    return value
}

func label(_ raw: Any?, limit: Int = 60) throws -> String {
    guard let value = raw as? String, value.utf16.count <= limit,
          !value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
          !value.unicodeScalars.contains(where: {
              let category = $0.properties.generalCategory
              return $0 == "|" || category == .control || category == .format ||
                  category == .lineSeparator || category == .paragraphSeparator
          })
    else { throw PreviewError.invalidSnapshot }
    return value
}

func number(_ raw: Any?) throws -> Double {
    guard let value = raw as? NSNumber, CFGetTypeID(value) != CFBooleanGetTypeID(),
          value.doubleValue.isFinite
    else { throw PreviewError.invalidSnapshot }
    return value.doubleValue
}

// Round to 12 significant digits so every preview uses the same decimal display.
func decimal(_ value: Double) -> String {
    if value == 0 { return "0" }
    var magnitude = abs(value)
    var exponent = 0
    while magnitude >= 10 {
        magnitude /= 10
        exponent += 1
    }
    while magnitude < 1 {
        magnitude *= 10
        exponent -= 1
    }
    var rounded = Int64(floor(magnitude * 1e11 + 0.5))
    if rounded == 1_000_000_000_000 {
        rounded /= 10
        exponent += 1
    }
    let digits = String(String(rounded).reversed().drop(while: { $0 == "0" }).reversed())
    let point = exponent + 1
    let sign = value < 0 ? "-" : ""
    if exponent < -6 || exponent >= 12 {
        let fraction = digits.count > 1 ? "." + digits.dropFirst() : ""
        return sign + digits.prefix(1) + fraction + "e" + String(exponent)
    }
    if point <= 0 { return sign + "0." + String(repeating: "0", count: -point) + digits }
    if point >= digits.count { return sign + digits + String(repeating: "0", count: point - digits.count) }
    return sign + digits.prefix(point) + "." + digits.dropFirst(point)
}

func readingValue(_ raw: Any, kind: String, unit: String) throws -> String {
    switch kind {
    case "boolean":
        guard let value = raw as? NSNumber, CFGetTypeID(value) == CFBooleanGetTypeID()
        else { throw PreviewError.invalidSnapshot }
        return String(value.boolValue)
    case "text":
        return try label(raw)
    default:
        return try decimal(number(raw)) + (unit.isEmpty ? "" : " " + unit)
    }
}

func present(_ raw: Any) throws -> [String] {
    guard let snapshot = raw as? Object, try number(snapshot["schemaVersion"]) == 2,
          let devices = snapshot["devices"] as? [Object]
    else { throw PreviewError.invalidSnapshot }
    var rows: [String] = []
    var paths = Set<String>()
    for device in devices {
        let provider = try token(device["provider"], #"^[a-z][a-z0-9-]{0,39}\z"#)
        let id = try token(device["id"], #"^[A-Za-z0-9_-]{1,48}\z"#)
        let path = provider + "/" + id
        let name = try label(device["name"])
        guard paths.insert(path).inserted, let readings = device["readings"] as? [Object],
              (1...32).contains(readings.count)
        else { throw PreviewError.invalidSnapshot }
        var keys = Set<String>()
        for reading in readings {
            let key = try token(reading["key"], #"^[A-Za-z0-9_-]{1,48}\z"#)
            guard keys.insert(key).inserted, let state = reading["state"] as? String,
                  states.contains(state), let kind = reading["kind"] as? String, kinds.contains(kind)
            else { throw PreviewError.invalidSnapshot }
            var unit = ""
            if let rawUnit = reading["unit"] {
                guard kind == "number" else { throw PreviewError.invalidSnapshot }
                unit = try label(rawUnit, limit: 12)
            }
            var fields = [path, name, key, state]
            let rawValue = reading["value"]
            guard (state == "available") == (rawValue != nil) else { throw PreviewError.invalidSnapshot }
            if let rawValue { fields.append(try readingValue(rawValue, kind: kind, unit: unit)) }
            rows.append(fields.joined(separator: " | "))
        }
    }
    return rows
}

do {
    let snapshot = try JSONSerialization.jsonObject(with: FileHandle.standardInput.readDataToEndOfFile())
    try present(snapshot).forEach { print($0) }
} catch {
    FileHandle.standardError.write(Data("Invalid v2 snapshot\n".utf8))
    exit(1)
}
