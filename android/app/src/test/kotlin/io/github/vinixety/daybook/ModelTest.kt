package io.github.vinixety.daybook

import io.github.vinixety.daybook.data.Doc
import io.github.vinixety.daybook.data.Model
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate
import java.time.ZoneId

class ModelTest {
    private val today = LocalDate.of(2026, 12, 15) // a Tuesday
    private fun d(n: Long) = today.plusDays(n).toString()
    private val startOfToday = today.atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()

    private fun doc(build: JSONObject.() -> Unit) = Doc.empty().apply { put("updated", 1) }.apply(build)
    private fun JSONObject.add(col: String, json: String) { getJSONArray(col).put(JSONObject(json)) }

    @Test fun notReadyWithoutData() {
        assertFalse(Model.today(null, today).ready)
        assertFalse(Model.today(Doc.empty(), today).ready)
    }

    @Test fun dueListHasOverdueTodayTomorrowOnly() {
        val m = Model.today(doc {
            add("classes", """{"id":"bio","name":"AP Biology","color":"blue","u":1}""")
            add("items", """{"id":"over","title":"Library book","type":"todo","due":"${d(-2)}","u":1}""")
            add("items", """{"id":"tom","title":"Worksheet 5.2","type":"homework","classId":"bio","due":"${d(1)}","time":"08:00","prio":3,"u":1}""")
            add("items", """{"id":"tod","title":"Lab","type":"homework","due":"${d(0)}","u":1}""")
            add("items", """{"id":"later","title":"Essay","type":"homework","due":"${d(7)}","u":1}""")
            add("items", """{"id":"nodate","title":"Someday","type":"todo","u":1}""")
            add("items", """{"id":"gone","title":"Deleted","type":"todo","due":"${d(0)}","del":1,"u":1}""")
            add("items", """{"id":"oldDone","title":"Old done","type":"todo","due":"${d(-3)}","done":true,"doneAt":${startOfToday - 86_400_000},"u":1}""")
            add("items", """{"id":"doneNow","title":"Done today","type":"todo","due":"${d(-1)}","done":true,"doneAt":${startOfToday + 1000},"u":1}""")
        }, today) { "8:00 AM" }
        assertEquals(listOf("over", "tod", "tom", "doneNow"), m.tasks.map { it.id })
        val over = m.tasks.first()
        assertTrue(over.overdue)
        assertTrue(over.whenLabel.startsWith("Overdue · "))
        val tom = m.tasks.first { it.id == "tom" }
        assertEquals("AP Biology", tom.className)
        assertEquals("Tomorrow 8:00 AM", tom.whenLabel)
        assertEquals(3, m.openTasks)
    }

    @Test fun dailiesForTodayInOrder() {
        val m = Model.today(doc {
            add("dailies", """{"id":"b","text":"Second","date":"${d(0)}","order":1,"u":1}""")
            add("dailies", """{"id":"a","text":"First","date":"${d(0)}","order":0,"done":true,"u":1}""")
            add("dailies", """{"id":"y","text":"Yesterday","date":"${d(-1)}","u":1}""")
        }, today)
        assertEquals(listOf("First", "Second"), m.dailies.map { it.text })
        assertEquals(1, m.dailiesDone)
    }

    @Test fun habitStreaksAndAmounts() {
        val m = Model.today(doc {
            add("habits", """{"id":"read","name":"Read","kind":"amount","target":20,"unit":"min","step":5,"created":"2026-12-01","u":1}""")
            add("habits", """{"id":"j","name":"Journal","kind":"daily","target":1,"created":"2026-12-01","u":1}""")
            add("checks", """{"id":"read:${d(0)}","v":5,"u":1}""")
            add("checks", """{"id":"read:${d(-1)}","v":20,"u":1}""")
            add("checks", """{"id":"read:${d(-2)}","v":25,"u":1}""")
            add("checks", """{"id":"j:${d(-1)}","v":1,"u":1}""")
            add("checks", """{"id":"j:${d(-2)}","v":1,"u":1}""")
            add("checks", """{"id":"j:${d(-3)}","v":1,"u":1}""")
            add("checks", """{"id":"j:${d(-5)}","v":1,"u":1}""")
        }, today)
        val read = m.habits.first { it.id == "read" }
        assertFalse(read.doneToday)
        assertEquals("5/20 min", read.status)
        assertEquals(2, read.streak) // today not hit yet, so counted from yesterday
        val j = m.habits.first { it.id == "j" }
        assertEquals(3, j.streak)
    }

    @Test fun weeklyHabitCountsTheWeek() {
        val m = Model.today(doc {
            getJSONObject("settings").put("weekStart", 1) // Monday
            add("habits", """{"id":"gym","name":"Gym","kind":"weekly","target":2,"created":"2026-11-01","u":1}""")
            add("checks", """{"id":"gym:${d(-1)}","v":1,"u":1}""") // Monday this week
            add("checks", """{"id":"gym:${d(-7)}","v":1,"u":1}""")
            add("checks", """{"id":"gym:${d(-6)}","v":1,"u":1}""") // last week: 2
        }, today)
        val g = m.habits.single()
        assertEquals(1, g.weekCount)
        assertEquals("1/2 this week", g.status)
        assertEquals(1, g.streak)
    }

    @Test fun weekStartMatchesJavaScript() {
        assertEquals(LocalDate.of(2026, 12, 13), Model.weekStartOf(today, 0)) // Sunday
        assertEquals(LocalDate.of(2026, 12, 14), Model.weekStartOf(today, 1)) // Monday
        assertEquals(LocalDate.of(2026, 12, 13), Model.weekStartOf(LocalDate.of(2026, 12, 13), 0))
    }

    @Test fun upcomingTestsSorted() {
        val tests = Model.upcomingTests(doc {
            add("items", """{"id":"t2","title":"Chem","type":"test","due":"${d(5)}","u":1}""")
            add("items", """{"id":"t1","title":"Bio","type":"test","due":"${d(2)}","u":1}""")
            add("items", """{"id":"past","title":"Old","type":"test","due":"${d(-1)}","u":1}""")
            add("items", """{"id":"done","title":"Done","type":"test","due":"${d(1)}","done":true,"u":1}""")
            add("items", """{"id":"hw","title":"HW","type":"homework","due":"${d(1)}","u":1}""")
        }, today)
        assertEquals(listOf("t1", "t2"), tests.map { it.id })
        assertEquals(2L, tests.first().days)
    }

    // ---------- treats ----------
    @Test fun todaysTreatThenTomorrowsOnceEnjoyed() {
        val plan = doc {
            getJSONObject("settings").put("treats", JSONObject("""{"gym":[1,3,5]}"""))
            add("treats", """{"id":"treat-${d(0)}","date":"${d(0)}","title":"Gaming","time":"16:30","u":1}""")
            add("treats", """{"id":"treat-${d(1)}","date":"${d(1)}","title":"Avengers: Doomsday","time":"19:00","u":1}""")
        }
        val fmt: (java.time.LocalTime) -> String = { "${it.hour % 12}:${"%02d".format(it.minute)} PM" }
        val t = Model.today(plan, today, fmt).treat!!
        assertEquals("Gaming", t.title)
        assertEquals("After school · 4:30 PM", t.label) // Tuesday
        assertFalse(t.tomorrow)
        plan.getJSONArray("treats").getJSONObject(0).put("done", true)
        val n = Model.today(plan, today, fmt).treat!!
        assertEquals("Avengers: Doomsday", n.title)
        assertEquals("Tomorrow · 7:00 PM", n.label)
        assertTrue(n.tomorrow)
    }

    @Test fun gymDaysAndWeekendsGetTheirOwnWords() {
        val plan = doc { getJSONObject("settings").put("treats", JSONObject("""{"gym":[1,3,5]}""")) }
        val wed = LocalDate.of(2026, 12, 16)
        assertEquals("After the gym · 6:00 PM", Model.treatLabel(plan, wed, "18:00") { "6:00 PM" })
        assertEquals("After school", Model.treatLabel(plan, today, ""))
        assertEquals("3:00 PM", Model.treatLabel(plan, LocalDate.of(2026, 12, 19), "15:00") { "3:00 PM" })
        // Without settings, the web app's defaults (Mon, Wed, Fri) apply.
        assertEquals("After the gym", Model.treatLabel(doc {}, wed, ""))
    }

    @Test fun noTreatLineWithoutTreatsOrForDeletedOnes() {
        assertEquals(null, Model.today(doc { add("treats", """{"id":"treat-${d(0)}","date":"${d(0)}","title":"Gone","del":1,"u":1}""") }, today).treat)
        assertEquals(null, Model.today(doc { add("items", """{"id":"x","title":"Lab","type":"todo","due":"${d(0)}","u":1}""") }, today).treat)
    }
}
