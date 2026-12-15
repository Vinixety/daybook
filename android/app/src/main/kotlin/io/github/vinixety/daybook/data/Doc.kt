package io.github.vinixety.daybook.data

import org.json.JSONArray
import org.json.JSONObject

/**
 * The planner document, exactly as the web app stores it (planner.json in Google Drive).
 * Every record has an `id` and `u` (last-changed time in ms). Deleted records stay as
 * tombstones (`del`) for 120 days so the deletion reaches every device.
 *
 * These rules mirror js/store.js: keep them in step.
 */
object Doc {
    val COLS = listOf("items", "classes", "habits", "checks", "dailies", "goals", "reminders", "treats")
    private const val DAY = 86_400_000L
    private const val TOMBSTONE_DAYS = 120

    fun empty(): JSONObject = JSONObject().apply {
        put("v", 1)
        put("updated", 0)
        put("settings", JSONObject().put("u", 0))
        for (c in COLS) put(c, JSONArray())
    }

    fun parse(s: String?): JSONObject? = try {
        if (s.isNullOrBlank()) null else normalize(JSONObject(s))
    } catch (_: Exception) {
        null
    }

    /** Fill in anything missing and drop broken records and old tombstones. */
    fun normalize(d: JSONObject, now: Long = System.currentTimeMillis()): JSONObject {
        val out = JSONObject(d.toString())
        out.put("v", 1)
        if (out.optJSONObject("settings") == null) out.put("settings", JSONObject().put("u", 0))
        val cut = now - TOMBSTONE_DAYS * DAY
        for (c in COLS) {
            val src = out.optJSONArray(c) ?: JSONArray()
            val kept = JSONArray()
            for (i in 0 until src.length()) {
                val x = src.optJSONObject(i) ?: continue
                val id = x.optString("id", "")
                if (id.isEmpty()) continue
                if (isDeleted(x) && x.optLong("u", 0) < cut) continue
                kept.put(x)
            }
            out.put(c, kept)
        }
        return out
    }

    /** Newer `u` wins per record; newer settings win as a whole. Same as store.merge() in the web app. */
    fun merge(a0: JSONObject, b0: JSONObject, now: Long = System.currentTimeMillis()): JSONObject {
        val a = normalize(a0, now)
        val b = normalize(b0, now)
        val out = JSONObject(a.toString())
        val sa = a.getJSONObject("settings")
        val sb = b.getJSONObject("settings")
        out.put("settings", if (sb.optLong("u", 0) > sa.optLong("u", 0)) sb else sa)
        for (c in COLS) {
            val m = LinkedHashMap<String, JSONObject>()
            a.getJSONArray(c).forEachObj { m[it.getString("id")] = it }
            b.getJSONArray(c).forEachObj { x ->
                val y = m[x.getString("id")]
                if (y == null || x.optLong("u", 0) > y.optLong("u", 0)) m[x.getString("id")] = x
            }
            out.put(c, JSONArray(m.values))
        }
        // Anything newer versions add at the top level survives a merge here too.
        for (k in b.keys()) if (!out.has(k)) out.put(k, b.get(k))
        out.put("updated", maxOf(a.optLong("updated", 0), b.optLong("updated", 0)))
        return normalize(out, now)
    }

    fun isDeleted(x: JSONObject): Boolean {
        val d = x.opt("del") ?: return false
        return when (d) {
            is Boolean -> d
            is Number -> d.toInt() != 0
            JSONObject.NULL -> false
            else -> true
        }
    }

    /** Live (not deleted) records of one collection. */
    fun live(d: JSONObject, col: String): List<JSONObject> {
        val arr = d.optJSONArray(col) ?: return emptyList()
        val out = ArrayList<JSONObject>(arr.length())
        arr.forEachObj { if (!isDeleted(it)) out.add(it) }
        return out
    }

    fun find(d: JSONObject, col: String, id: String): JSONObject? {
        val arr = d.optJSONArray(col) ?: return null
        for (i in 0 until arr.length()) {
            val x = arr.optJSONObject(i) ?: continue
            if (x.optString("id") == id) return x
        }
        return null
    }

    /** True once the document holds anything the web app wrote (it is never empty after first use). */
    fun hasContent(d: JSONObject): Boolean =
        d.optLong("updated", 0) > 0 || COLS.any { (d.optJSONArray(it)?.length() ?: 0) > 0 }
}

inline fun JSONArray.forEachObj(f: (JSONObject) -> Unit) {
    for (i in 0 until length()) optJSONObject(i)?.let(f)
}

fun JSONObject.str(k: String): String = if (isNull(k)) "" else optString(k, "")
fun JSONObject.bool(k: String): Boolean = when (val v = opt(k)) {
    is Boolean -> v
    is Number -> v.toInt() != 0
    is String -> v.isNotEmpty() && v != "false"
    else -> false
}
