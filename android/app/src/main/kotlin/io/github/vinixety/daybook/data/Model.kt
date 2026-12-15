package io.github.vinixety.daybook.data

import org.json.JSONObject
import java.time.LocalDate
import java.time.LocalTime
import java.time.format.DateTimeFormatter
import java.time.format.TextStyle
import java.util.Locale

/** What the widgets show, worked out from the planner document. Pure: easy to test. */
object Model {
    data class Daily(val id: String, val text: String, val done: Boolean)

    data class Task(
        val id: String,
        val title: String,
        val type: String,
        val className: String,
        val classColor: String,
        val due: String,
        val time: String,
        val prio: Int,
        val done: Boolean,
        val overdue: Boolean,
        val whenLabel: String,
    ) {
        val typeLabel: String get() = TYPE_LABEL[type] ?: "To-do"
    }

    data class Habit(
        val id: String,
        val name: String,
        val kind: String,
        val color: String,
        val value: Double,
        val target: Double,
        val unit: String,
        val step: Double,
        val doneToday: Boolean,
        val weekCount: Int,
        val streak: Int,
    ) {
        /** Short status line, e.g. "5/20 min", "2/3 this week" or "Every day". */
        val status: String
            get() = when (kind) {
                "amount" -> "${num(value)}/${num(target)}${if (unit.isNotBlank()) " $unit" else ""}"
                "weekly" -> "$weekCount/${num(target)} this week"
                else -> if (doneToday) "Done today" else "Every day"
            }
    }

    data class Test(val id: String, val title: String, val className: String, val due: String, val days: Long, val dateLabel: String)

    /** Something to look forward to: today's treat, or tomorrow's once today's is enjoyed. [label] e.g. "After the gym · 6:00 PM". */
    data class Treat(val date: String, val title: String, val label: String, val tomorrow: Boolean)

    data class Today(
        val ready: Boolean,
        val date: LocalDate,
        val dailies: List<Daily>,
        val tasks: List<Task>,
        val habits: List<Habit>,
        val treat: Treat? = null,
    ) {
        val openTasks: Int get() = tasks.count { !it.done }
        val dailiesDone: Int get() = dailies.count { it.done }
        val habitsDone: Int get() = habits.count { it.doneToday }
    }

    val TYPE_LABEL = mapOf("todo" to "To-do", "homework" to "Homework", "test" to "Test", "event" to "Event")

    fun ymd(d: LocalDate): String = d.toString()

    // ---------- today ----------
    fun today(doc: JSONObject?, date: LocalDate, timeFmt: (LocalTime) -> String = ::defaultTime): Today {
        if (doc == null || !Doc.hasContent(doc)) return Today(false, date, emptyList(), emptyList(), emptyList())
        return Today(true, date, dailies(doc, date), dueTasks(doc, date, timeFmt), habits(doc, date), treat(doc, date, timeFmt))
    }

    // ---------- treats (js/treats.js) ----------
    fun treat(doc: JSONObject, date: LocalDate, timeFmt: (LocalTime) -> String = ::defaultTime): Treat? {
        val byDate = Doc.live(doc, "treats").filter { it.str("title").isNotBlank() }.associateBy { it.str("date") }
        val t = byDate[ymd(date)]
        if (t != null && !t.bool("done")) return Treat(ymd(date), t.str("title").trim(), treatLabel(doc, date, t.str("time"), timeFmt), false)
        val next = date.plusDays(1)
        val n = byDate[ymd(next)] ?: return null
        val time = parseTime(n.str("time"))?.let(timeFmt)
        return Treat(ymd(next), n.str("title").trim(), listOfNotNull("Tomorrow", time).joinToString(" · "), true)
    }

    /** "After the gym" on gym days, "After school" on other weekdays, then the time. Same words as the web app. */
    fun treatLabel(doc: JSONObject, date: LocalDate, time: String, timeFmt: (LocalTime) -> String = ::defaultTime): String {
        val dow = date.dayOfWeek.value % 7 // 0 = Sunday, as in JavaScript
        val gymDays = doc.optJSONObject("settings")?.optJSONObject("treats")?.optJSONArray("gym")
        val gym = if (gymDays != null) (0 until gymDays.length()).any { gymDays.optInt(it, -1) == dow } else dow in listOf(1, 3, 5)
        val word = when {
            gym -> "After the gym"
            dow in 1..5 -> "After school"
            else -> null
        }
        return listOfNotNull(word, parseTime(time)?.let(timeFmt)).joinToString(" · ")
    }

    private fun parseTime(s: String): LocalTime? = runCatching { LocalTime.parse(s) }.getOrNull()

    fun dailies(doc: JSONObject, date: LocalDate): List<Daily> {
        val d = ymd(date)
        return Doc.live(doc, "dailies")
            .filter { it.str("date") == d }
            .sortedWith(compareBy<JSONObject>({ it.optDouble("order", 0.0) }, { it.optLong("u0", 0) }))
            .map { Daily(it.str("id"), it.str("text"), it.bool("done")) }
    }

    /**
     * Overdue, today and tomorrow, open first. Items checked off today stay (crossed out)
     * so a tap on the widget shows its result instead of making the row vanish.
     */
    fun dueTasks(doc: JSONObject, date: LocalDate, timeFmt: (LocalTime) -> String = ::defaultTime): List<Task> {
        val t = ymd(date)
        val tomorrow = ymd(date.plusDays(1))
        val startOfDay = date.atStartOfDay(java.time.ZoneId.systemDefault()).toInstant().toEpochMilli()
        val classes = Doc.live(doc, "classes").associateBy { it.str("id") }
        return Doc.live(doc, "items")
            .filter {
                val due = it.str("due")
                if (due.isEmpty() || due > tomorrow) return@filter false
                if (!it.bool("done")) return@filter true
                due >= t || it.optLong("doneAt", 0) >= startOfDay
            }
            .map { toTask(it, classes, date, timeFmt) }
            .sortedWith(compareBy<Task>({ it.done }, { it.due + (it.time.ifEmpty { "99:99" }) }, { -it.prio }))
    }

    private fun toTask(it: JSONObject, classes: Map<String, JSONObject>, date: LocalDate, timeFmt: (LocalTime) -> String): Task {
        val c = classes[it.str("classId")]
        val due = it.str("due")
        val done = it.bool("done")
        val overdue = !done && due.isNotEmpty() && due < ymd(date)
        return Task(
            id = it.str("id"),
            title = it.str("title").ifBlank { "Untitled" },
            type = it.str("type").ifEmpty { "todo" },
            className = c?.str("name") ?: "",
            classColor = c?.str("color") ?: "",
            due = due,
            time = it.str("time"),
            prio = it.optInt("prio", 0),
            done = done,
            overdue = overdue,
            whenLabel = whenLabel(due, it.str("time"), date, timeFmt),
        )
    }

    /** "Today", "Tomorrow 8:00 AM", "Overdue · Sun, Dec 13"... like the web app's dueLabel(). */
    fun whenLabel(due: String, time: String, today: LocalDate, timeFmt: (LocalTime) -> String = ::defaultTime): String {
        if (due.isEmpty()) return ""
        val d = runCatching { LocalDate.parse(due) }.getOrNull() ?: return due
        val days = java.time.temporal.ChronoUnit.DAYS.between(today, d)
        val day = when {
            days == 0L -> "Today"
            days == 1L -> "Tomorrow"
            days == -1L -> "Yesterday"
            days in 2..6 -> d.dayOfWeek.getDisplayName(TextStyle.FULL, Locale.getDefault())
            else -> d.format(DateTimeFormatter.ofPattern("EEE, MMM d", Locale.getDefault()))
        }
        val t = runCatching { if (time.isNotEmpty()) " " + timeFmt(LocalTime.parse(time)) else "" }.getOrDefault("")
        val s = day + t
        return if (days < 0) "Overdue · $s" else s
    }

    // ---------- habits ----------
    fun habits(doc: JSONObject, date: LocalDate): List<Habit> {
        val checks = HashMap<String, Double>()
        Doc.live(doc, "checks").forEach { checks[it.str("id")] = it.optDouble("v", 0.0).let { v -> if (v.isNaN()) 0.0 else v } }
        val weekStart = doc.optJSONObject("settings")?.optInt("weekStart", 0) ?: 0
        return Doc.live(doc, "habits")
            .filter { !it.bool("archived") }
            .sortedWith(compareBy<JSONObject>({ it.optDouble("order", 99.0) }, { it.optString("created") }))
            .map { h ->
                val id = h.str("id")
                val kind = h.str("kind").ifEmpty { "daily" }
                val target = h.optDouble("target", 1.0).let { if (it.isNaN() || it <= 0) 1.0 else it }
                val v = { d: LocalDate -> checks["$id:${ymd(d)}"] ?: 0.0 }
                val doneOn = { d: LocalDate -> if (kind == "amount") v(d) >= target else v(d) > 0 }
                Habit(
                    id = id,
                    name = h.str("name").ifBlank { "Habit" },
                    kind = kind,
                    color = h.str("color").ifEmpty { "blue" },
                    value = v(date),
                    target = target,
                    unit = h.str("unit"),
                    step = h.optDouble("step", 5.0).let { if (it.isNaN() || it <= 0) 5.0 else it },
                    doneToday = doneOn(date),
                    weekCount = weekCount(v, date, weekStart),
                    streak = streak(kind, target, v, doneOn, date, weekStart),
                )
            }
    }

    fun weekStartOf(d: LocalDate, first: Int): LocalDate {
        val dow = d.dayOfWeek.value % 7 // Sunday = 0, as in JavaScript
        return d.minusDays(((dow - first + 7) % 7).toLong())
    }

    private fun weekCount(v: (LocalDate) -> Double, d: LocalDate, first: Int): Int {
        val a = weekStartOf(d, first)
        return (0 until 7).count { v(a.plusDays(it.toLong())) > 0 }
    }

    private fun streak(kind: String, target: Double, v: (LocalDate) -> Double, doneOn: (LocalDate) -> Boolean, t: LocalDate, first: Int): Int {
        if (kind == "weekly") {
            var w = weekStartOf(t, first)
            var n = 0
            if (weekCount(v, w, first) < target) w = w.minusDays(7)
            while (n < 520 && weekCount(v, w, first) >= target) { n++; w = w.minusDays(7) }
            return n
        }
        var d = if (doneOn(t)) t else t.minusDays(1)
        var n = 0
        while (n < 3650 && doneOn(d)) { n++; d = d.minusDays(1) }
        return n
    }

    // ---------- tests ----------
    fun upcomingTests(doc: JSONObject?, date: LocalDate, max: Int = 3, withinDays: Long = 60): List<Test> {
        if (doc == null) return emptyList()
        val t = ymd(date)
        val last = ymd(date.plusDays(withinDays))
        val classes = Doc.live(doc, "classes").associateBy { it.str("id") }
        return Doc.live(doc, "items")
            .filter { it.str("type") == "test" && !it.bool("done") && it.str("due").let { d -> d.isNotEmpty() && d >= t && d <= last } }
            .sortedBy { it.str("due") + it.str("time").ifEmpty { "99:99" } }
            .take(max)
            .map {
                val d = LocalDate.parse(it.str("due"))
                Test(
                    id = it.str("id"),
                    title = it.str("title").ifBlank { "Test" },
                    className = classes[it.str("classId")]?.str("name") ?: "",
                    due = it.str("due"),
                    days = java.time.temporal.ChronoUnit.DAYS.between(date, d),
                    dateLabel = d.format(DateTimeFormatter.ofPattern("EEE, MMM d", Locale.getDefault())),
                )
            }
    }

    fun num(x: Double): String = if (x == Math.floor(x)) x.toLong().toString() else String.format(Locale.US, "%.1f", x)

    fun defaultTime(t: LocalTime): String = t.format(DateTimeFormatter.ofPattern("h:mm a", Locale.getDefault()))
}
