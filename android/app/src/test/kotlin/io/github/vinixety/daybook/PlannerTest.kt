package io.github.vinixety.daybook

import androidx.test.core.app.ApplicationProvider
import android.content.Context
import io.github.vinixety.daybook.data.Doc
import io.github.vinixety.daybook.data.Model
import io.github.vinixety.daybook.data.Planner
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File
import java.time.LocalDate

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = android.app.Application::class)
class PlannerTest {
    private lateinit var ctx: Context
    private lateinit var file: File
    private val day = LocalDate.now()

    @Before fun setUp() {
        ctx = ApplicationProvider.getApplicationContext()
        file = File(ctx.filesDir, "planner.json")
        Planner.resetForTest(file)
        val d = Doc.empty().put("updated", 1)
        d.getJSONArray("items").put(JSONObject("""{"id":"hw","title":"HW","type":"homework","due":"$day","u":1}"""))
        d.getJSONArray("dailies").put(JSONObject("""{"id":"g","text":"Goal","date":"$day","u":1}"""))
        d.getJSONArray("habits").put(JSONObject("""{"id":"read","name":"Read","kind":"amount","target":20,"step":5,"u":1}"""))
        d.getJSONArray("habits").put(JSONObject("""{"id":"j","name":"Journal","kind":"daily","target":1,"u":1}"""))
        Planner.mergeIn(ctx, d)
    }

    @Test fun tickTaskAndBack() {
        assertTrue(Planner.toggleItem(ctx, "hw"))
        val it = Doc.find(Planner.current(ctx)!!, "items", "hw")!!
        assertTrue(it.getBoolean("done"))
        assertTrue(it.getLong("doneAt") > 0)
        assertTrue(it.getLong("u") > 1)
        assertTrue(Planner.toggleItem(ctx, "hw"))
        assertFalse(Doc.find(Planner.current(ctx)!!, "items", "hw")!!.getBoolean("done"))
        assertFalse(Planner.toggleItem(ctx, "missing"))
    }

    @Test fun dailyGoal() {
        assertTrue(Planner.toggleDaily(ctx, "g"))
        assertEquals(1, Model.today(Planner.current(ctx), day).dailiesDone)
    }

    @Test fun habitTaps() {
        Planner.tapHabit(ctx, "read", day)
        Planner.tapHabit(ctx, "read", day)
        Planner.tapHabit(ctx, "j", day)
        var m = Model.today(Planner.current(ctx), day)
        assertEquals(10.0, m.habits.first { it.id == "read" }.value, 0.0)
        assertTrue(m.habits.first { it.id == "j" }.doneToday)
        Planner.tapHabit(ctx, "j", day) // daily habits toggle back off
        m = Model.today(Planner.current(ctx), day)
        assertFalse(m.habits.first { it.id == "j" }.doneToday)
        // check records look like the web app's: id "habit:date", habitId, date, v, u
        val c = Doc.find(Planner.current(ctx)!!, "checks", "read:$day")!!
        assertEquals("read", c.getString("habitId"))
        assertEquals(day.toString(), c.getString("date"))
    }

    @Test fun savedToDiskAndMergedWithWebEdits() {
        Planner.toggleItem(ctx, "hw")
        assertTrue(file.readText().contains("\"done\":true"))
        // The page sends an older copy: the widget tick must survive.
        val web = Doc.empty().put("updated", 2)
        web.getJSONArray("items").put(JSONObject("""{"id":"hw","title":"HW","type":"homework","due":"$day","u":2}"""))
        web.getJSONArray("items").put(JSONObject("""{"id":"new","title":"From laptop","type":"todo","due":"$day","u":2}"""))
        Planner.mergeIn(ctx, web)
        val d = Planner.current(ctx)!!
        assertTrue(Doc.find(d, "items", "hw")!!.getBoolean("done"))
        assertTrue(Doc.find(d, "items", "new") != null)
    }
}
