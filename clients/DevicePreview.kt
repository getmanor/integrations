import kotlin.math.abs
import kotlin.math.floor
import org.json.JSONObject

private val providerToken = Regex("[a-z][a-z0-9-]{0,39}")
private val deviceToken = Regex("[A-Za-z0-9_-]{1,48}")
private val states = setOf("available", "unknown", "offline", "stale", "unsupported")
private val kinds = setOf("number", "boolean", "text")

private fun token(raw: Any, pattern: Regex): String {
    require(raw is String && pattern.matches(raw))
    return raw
}

private fun label(raw: Any, limit: Int = 60): String {
    require(raw is String && raw.isNotBlank() && raw.length <= limit)
    require(raw.codePoints().noneMatch {
        val category = Character.getType(it)
        it == '|'.code || category == Character.CONTROL.toInt() ||
            category == Character.FORMAT.toInt() || category == Character.LINE_SEPARATOR.toInt() ||
            category == Character.PARAGRAPH_SEPARATOR.toInt()
    })
    return raw
}

private fun number(raw: Any): Double {
    require(raw is Number)
    val value = raw.toDouble()
    require(value.isFinite())
    return value
}

// Round to 12 significant digits so every preview uses the same decimal display.
private fun decimal(value: Double): String {
    if (value == 0.0) return "0"
    var magnitude = abs(value)
    var exponent = 0
    while (magnitude >= 10) {
        magnitude /= 10
        exponent++
    }
    while (magnitude < 1) {
        magnitude *= 10
        exponent--
    }
    var rounded = floor(magnitude * 1e11 + 0.5).toLong()
    if (rounded == 1_000_000_000_000L) {
        rounded /= 10
        exponent++
    }
    val digits = rounded.toString().trimEnd('0')
    val point = exponent + 1
    val sign = if (value < 0) "-" else ""
    if (exponent < -6 || exponent >= 12) {
        val fraction = if (digits.length > 1) "." + digits.drop(1) else ""
        return sign + digits.take(1) + fraction + "e" + exponent
    }
    if (point <= 0) return sign + "0." + "0".repeat(-point) + digits
    if (point >= digits.length) return sign + digits.padEnd(point, '0')
    return sign + digits.take(point) + "." + digits.drop(point)
}

private fun readingValue(raw: Any, kind: String, unit: String): String = when (kind) {
    "boolean" -> {
        require(raw is Boolean)
        raw.toString()
    }
    "text" -> label(raw)
    else -> decimal(number(raw)) + if (unit.isEmpty()) "" else " " + unit
}

private fun present(snapshot: JSONObject): List<String> {
    require(number(snapshot.get("schemaVersion")) == 2.0)
    val paths = mutableSetOf<String>()
    val devices = snapshot.getJSONArray("devices")
    return buildList {
        for (deviceIndex in 0 until devices.length()) {
            val device = devices.getJSONObject(deviceIndex)
            val path = token(device.get("provider"), providerToken) + "/" + token(device.get("id"), deviceToken)
            val name = label(device.get("name"))
            val readings = device.getJSONArray("readings")
            require(paths.add(path) && readings.length() in 1..32)
            val keys = mutableSetOf<String>()
            for (readingIndex in 0 until readings.length()) {
                val reading = readings.getJSONObject(readingIndex)
                val key = token(reading.get("key"), deviceToken)
                val state = reading.getString("state")
                val kind = reading.getString("kind")
                require(keys.add(key) && state in states && kind in kinds)
                var unit = ""
                if (reading.has("unit")) {
                    require(kind == "number")
                    unit = label(reading.get("unit"), limit = 12)
                }
                val fields = mutableListOf(path, name, key, state)
                val available = state == "available"
                require(available == reading.has("value"))
                if (available) fields.add(readingValue(reading.get("value"), kind, unit))
                add(fields.joinToString(" | "))
            }
        }
    }
}

fun main() {
    try {
        val snapshot = JSONObject(System.`in`.bufferedReader().readText())
        present(snapshot).forEach(::println)
    } catch (_: RuntimeException) {
        System.err.println("Invalid v2 snapshot")
        kotlin.system.exitProcess(1)
    }
}
