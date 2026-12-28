import org.json.JSONObject
import java.util.Locale

private fun JSONObject.label(key: String): String {
    val value = get(key)
    require(value is String && value.isNotBlank() &&
        value.none { it == '|' || it.isISOControl() || it == '\u2028' || it == '\u2029' })
    return value
}

private fun JSONObject.reading(): String {
    val state = get("state")
    return when (get("capability")) {
        "switch" -> when (state) {
            "on", "off" -> "$state | enabled"
            "unknown", "offline" -> "$state | disabled"
            else -> error("Invalid switch state")
        }
        "temperature" -> when (state) {
            "unknown", "offline" -> "$state | read-only"
            "available" -> {
                val tenths = get("celsiusTenths")
                require(tenths is Int && tenths in -1000..2000)
                String.format(Locale.ROOT, "%.1f °C | read-only", tenths / 10.0)
            }
            else -> error("Invalid temperature state")
        }
        else -> error("Unsupported capability")
    }
}

fun main() {
    val snapshot = JSONObject(System.`in`.bufferedReader().readText())
    require(snapshot.get("schemaVersion") == 1)
    val devices = snapshot.getJSONArray("devices")
    val lines = List(devices.length()) { index ->
        val item = devices.getJSONObject(index)
        val path = item.label("provider") + "/" + item.label("id")
        "$path | ${item.label("name")} | ${item.reading()}"
    }
    lines.forEach(::println)
}
