import org.json.JSONObject

object DeviceControl {
    private val idToken = Regex("[A-Za-z0-9_-]{1,48}")

    fun command(snapshot: JSONObject, provider: String, id: String, key: String, value: Any): JSONObject {
        val kind = when {
            key == "power" && (provider == "tplink" || provider == "hue") -> "boolean"
            key == "brightness" && provider == "hue" -> "number"
            else -> throw IllegalArgumentException("Invalid simulation command")
        }
        require(idToken.matches(id) && accepts(value, kind)) { "Invalid simulation command" }
        require(number(snapshot.opt("schemaVersion")) == 2.0) { "Invalid v2 snapshot" }

        val devices = snapshot.getJSONArray("devices")
        val matches = (0 until devices.length()).map(devices::getJSONObject).filter {
            it.opt("provider") == provider && it.opt("id") == id
        }
        val readings = matches.singleOrNull()?.optJSONArray("readings")
        require(readings != null && readings.length() in 1..32) {
            "Control unavailable for the selected device"
        }
        val selected = (0 until readings.length()).map(readings::getJSONObject).filter {
            it.opt("key") == key
        }.singleOrNull()
        require(selected != null && selected.opt("state") == "available" && selected.opt("kind") == kind &&
            accepts(selected.opt("value"), kind)) { "Control unavailable for the selected device" }

        return JSONObject(mapOf("provider" to provider, "id" to id, "key" to key, "value" to value))
    }

    private fun accepts(raw: Any?, kind: String): Boolean {
        if (kind == "boolean") return raw is Boolean
        val value = number(raw) ?: return false
        return value in 1.0..100.0 && value % 1 == 0.0
    }

    private fun number(raw: Any?): Double? = (raw as? Number)?.toDouble()?.takeIf(Double::isFinite)
}

private val jsonNumber = Regex("-?(?:0|[1-9][0-9]*)(?:\\.[0-9]+)?(?:[eE][+-]?[0-9]+)?")

private fun parseValue(raw: String): Any = when (val value = raw.trim()) {
    "true" -> true
    "false" -> false
    else -> {
        require(jsonNumber.matches(value)) { "Invalid simulation command" }
        value.toDouble()
    }
}

fun main(args: Array<String>) {
    try {
        require(args.size == 4) { "Usage: DeviceControl provider id key value" }
        val snapshot = JSONObject(System.`in`.bufferedReader().readText())
        val command = DeviceControl.command(snapshot, args[0], args[1], args[2], parseValue(args[3]))
        println(command)
    } catch (error: RuntimeException) {
        System.err.println("DeviceControl: " + error.message)
        kotlin.system.exitProcess(1)
    }
}
