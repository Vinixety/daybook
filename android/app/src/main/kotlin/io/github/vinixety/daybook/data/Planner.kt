package io.github.vinixety.daybook.data

import android.content.Context
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import org.json.JSONObject
import java.io.File
import java.time.LocalDate
import kotlin.math.max
import kotlin.math.round

/**
 * The phone's own copy of the planner, used by the widgets.
 *
 * It is filled three ways: the Daybook screen hands over its data whenever it changes, the
 * background sync pulls planner.json from Google Drive, and the widgets make small edits
 * (tick a task, a daily goal or a habit). Everything is merged record by record with the same
 * rules as the web app, so nothing is lost whichever copy changes first.
 */
object Planner {
    private const val FILE = "planner.json"
    private val lock = Any()
    private var file: File? = null
    private val _doc = MutableStateFlow<JSONObject?>(null)

    /** Bumped on every change, so widgets recompose even when the date alone changed. */
    val version = MutableStateFlow(0L)
    val doc: StateFlow<JSONObject?> get() = _doc

    fun init(ctx: Context) {
        synchronized(lock) {
            if (file != null) return
            val f = File(ctx.applicationContext.filesDir, FILE)
            file = f
            _doc.value = if (f.exists()) Doc.parse(runCatching { f.readText() }.getOrNull()) else null
        }
    }

    fun current(ctx: Context): JSONObject? { init(ctx); return _doc.value }

    fun json(ctx: Context): String? = current(ctx)?.toString()

    /** Merge another copy in (from the web screen or from Drive). Returns true if anything changed. */
    fun mergeIn(ctx: Context, other: JSONObject): Boolean {
        init(ctx)
        synchronized(lock) {
            val cur = _doc.value
            val next = if (cur == null) Doc.normalize(other) else Doc.merge(cur, other)
            val changed = cur == null || next.toString() != cur.toString()
            if (changed) save(next)
            return changed
        }
    }

    fun mergeIn(ctx: Context, other: String): Boolean = Doc.parse(other)?.let { mergeIn(ctx, it) } ?: false

    private fun save(d: JSONObject) {
        _doc.value = d
        version.value = version.value + 1
        runCatching {
            val f = file ?: return
            val tmp = File(f.parentFile, "$FILE.tmp")
            tmp.writeText(d.toString())
            if (!tmp.renameTo(f)) { f.writeText(d.toString()); tmp.delete() }
        }
    }

    fun bump() { version.value = version.value + 1 }

    private inline fun edit(ctx: Context, f: (JSONObject, Long) -> Boolean): Boolean {
        init(ctx)
        synchronized(lock) {
            val d = JSONObject((_doc.value ?: return false).toString())
            val now = System.currentTimeMillis()
            if (!f(d, now)) return false
            d.put("updated", now)
            save(d)
            return true
        }
    }

    // ---------- edits made from the widgets ----------

    /** Tick or untick a task, as toggleDone() does in the app. */
    fun toggleItem(ctx: Context, id: String): Boolean = edit(ctx) { d, now ->
        val it = Doc.find(d, "items", id)?.takeIf { x -> !Doc.isDeleted(x) } ?: return@edit false
        val done = !it.bool("done")
        it.put("done", done).put("doneAt", if (done) now else 0).put("u", now)
        true
    }

    fun toggleDaily(ctx: Context, id: String): Boolean = edit(ctx) { d, now ->
        val it = Doc.find(d, "dailies", id)?.takeIf { x -> !Doc.isDeleted(x) } ?: return@edit false
        it.put("done", !it.bool("done")).put("u", now)
        true
    }

    /**
     * One tap on a habit: daily and weekly habits toggle today's check, amount habits
     * add one step (like the +5 button in the app).
     */
    fun tapHabit(ctx: Context, id: String, date: LocalDate = LocalDate.now()): Boolean = edit(ctx) { d, now ->
        val h = Doc.find(d, "habits", id)?.takeIf { x -> !Doc.isDeleted(x) } ?: return@edit false
        val day = date.toString()
        val cid = "$id:$day"
        val c = Doc.find(d, "checks", cid)
        val cur = if (c == null || Doc.isDeleted(c)) 0.0 else c.optDouble("v", 0.0).let { if (it.isNaN()) 0.0 else it }
        val next = if (h.optString("kind") == "amount") {
            val step = h.optDouble("step", 5.0).let { if (it.isNaN() || it <= 0) 5.0 else it }
            cur + step
        } else if (cur > 0) 0.0 else 1.0
        val v = max(0.0, round(next * 10) / 10)
        if (c != null) {
            c.put("v", v).put("u", now)
            c.remove("del")
        } else {
            d.getJSONArray("checks").put(JSONObject().put("id", cid).put("habitId", id).put("date", day).put("v", v).put("u", now))
        }
        true
    }

    /** For tests. */
    internal fun resetForTest(f: File?) { synchronized(lock) { file = f; _doc.value = null; f?.delete() } }
}
