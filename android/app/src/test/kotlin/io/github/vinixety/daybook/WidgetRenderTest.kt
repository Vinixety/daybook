package io.github.vinixety.daybook

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.view.View
import android.widget.FrameLayout
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.glance.ExperimentalGlanceApi
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.compose
import androidx.test.core.app.ApplicationProvider
import io.github.vinixety.daybook.data.Doc
import io.github.vinixety.daybook.data.Planner
import io.github.vinixety.daybook.widget.HabitsWidget
import io.github.vinixety.daybook.widget.TestWidget
import io.github.vinixety.daybook.widget.TodayContent
import io.github.vinixety.daybook.widget.timeFormatter
import io.github.vinixety.daybook.data.Model
import androidx.glance.GlanceId
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.provideContent
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File
import java.time.LocalDate
import java.time.ZoneId

/** The Today widget without its scrolling list (the test renderer can't draw scrolling lists). */
class StaticTodayWidget : GlanceAppWidget() {
    override val sizeMode = SizeMode.Exact
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        provideContent { TodayContent(Model.today(Planner.current(context), LocalDate.now(), timeFormatter(context)), scroll = false) }
    }
}

/**
 * Renders each widget the way the launcher would (Glance -> RemoteViews -> Views) and checks the
 * text that shows up. Pictures go to app/build/widget-shots/ for a look.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], application = android.app.Application::class, qualifiers = "w411dp-h891dp-xhdpi")
class WidgetRenderTest {
    private lateinit var ctx: Context
    private val day = LocalDate.now()
    private fun d(n: Long) = day.plusDays(n).toString()

    @Before fun seed() {
        ctx = ApplicationProvider.getApplicationContext()
        Planner.resetForTest(File(ctx.filesDir, "planner.json"))
        val start = day.atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()
        val doc = Doc.empty().put("updated", 1)
        fun add(c: String, j: String) = doc.getJSONArray(c).put(JSONObject(j))
        add("classes", """{"id":"bio","name":"AP Biology","color":"blue","u":1}""")
        add("classes", """{"id":"eng","name":"English 11","color":"green","u":1}""")
        add("items", """{"id":"t1","title":"Unit 4 test: cell respiration","type":"test","classId":"bio","due":"${d(3)}","u":1}""")
        add("items", """{"id":"t2","title":"Chem quiz","type":"test","due":"${d(6)}","u":1}""")
        add("items", """{"id":"h1","title":"Worksheet 5.2","type":"homework","classId":"bio","due":"${d(1)}","time":"08:00","prio":3,"u":1}""")
        add("items", """{"id":"o1","title":"Return library book","type":"todo","due":"${d(-2)}","u":1}""")
        add("items", """{"id":"e1","title":"Gatsby essay draft","type":"homework","classId":"eng","due":"${d(0)}","done":true,"doneAt":${start + 1000},"u":1}""")
        add("dailies", """{"id":"g1","text":"Finish bio worksheet","date":"${d(0)}","done":true,"order":0,"u":1}""")
        add("dailies", """{"id":"g2","text":"Clean room","date":"${d(0)}","order":1,"u":1}""")
        add("habits", """{"id":"read","name":"Read","kind":"amount","target":20,"unit":"min","step":5,"created":"2026-12-01","u":1}""")
        add("habits", """{"id":"jour","name":"Journal & check in","kind":"daily","target":1,"created":"2026-12-01","u":1}""")
        add("habits", """{"id":"bio","name":"Study AP Biology","kind":"daily","target":1,"created":"2026-12-01","u":1}""")
        add("checks", """{"id":"read:${d(0)}","v":5,"u":1}""")
        for (i in 0..3) add("checks", """{"id":"jour:${d(-i.toLong())}","v":1,"u":1}""")
        add("checks", """{"id":"bio:${d(-1)}","v":1,"u":1}""")
        add("checks", """{"id":"bio:${d(-2)}","v":1,"u":1}""")
        add("treats", """{"id":"treat-${d(0)}","date":"${d(0)}","title":"Avengers: Doomsday","time":"19:00","u":1}""")
        Planner.mergeIn(ctx, doc)
    }

    @OptIn(ExperimentalGlanceApi::class)
    private fun render(w: GlanceAppWidget, name: String, wDp: Int, hDp: Int): String = runBlocking {
        val rv = w.compose(ctx, size = DpSize(wDp.dp, hDp.dp))
        val dens = ctx.resources.displayMetrics.density
        val pw = (wDp * dens).toInt()
        val ph = (hDp * dens).toInt()
        val parent = FrameLayout(ctx)
        val v = rv.apply(ctx, parent)
        parent.addView(v, FrameLayout.LayoutParams(pw, ph))
        parent.measure(View.MeasureSpec.makeMeasureSpec(pw, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(ph, View.MeasureSpec.EXACTLY))
        parent.layout(0, 0, pw, ph)
        val pad = (16 * dens).toInt()
        val bmp = Bitmap.createBitmap(pw + 2 * pad, ph + 2 * pad, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        c.drawColor(Color.parseColor("#7C8DA6")) // a wallpaper-ish backdrop
        c.translate(pad.toFloat(), pad.toFloat())
        parent.draw(c)
        val dir = File("build/widget-shots").apply { mkdirs() }
        File(dir, "$name.png").outputStream().use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
        texts(v).joinToString("\n")
    }

    private fun texts(v: View): List<String> = when (v) {
        is android.widget.TextView -> listOf(v.text.toString())
        is android.view.ViewGroup -> (0 until v.childCount).flatMap { texts(v.getChildAt(it)) }
        else -> emptyList()
    }

    private fun shots(suffix: String) {
        val today = render(StaticTodayWidget(), "today$suffix", 330, 330)
        listOf("Today", "Avengers: Doomsday", "Clean room", "Worksheet 5.2", "Return library book", "Gatsby essay draft").forEach { assertTrue("today widget missing $it\n$today", today.contains(it)) }
        assertTrue(today, today.contains("Overdue"))
        val small = render(StaticTodayWidget(), "today-small$suffix", 330, 170)
        assertTrue(small, small.contains("Worksheet 5.2"))
        val habits = render(HabitsWidget(), "habits$suffix", 330, 150)
        listOf("Read", "5/20 min", "Journal & check in", "Study AP Biology").forEach { assertTrue("habits widget missing $it\n$habits", habits.contains(it)) }
        val narrow = render(HabitsWidget(), "habits-narrow$suffix", 160, 160)
        assertTrue(narrow, narrow.contains("Read"))
        val test = render(TestWidget(), "test$suffix", 160, 160)
        listOf("NEXT TEST", "3", "days", "Unit 4 test: cell respiration").forEach { assertTrue("test widget missing $it\n$test", test.contains(it)) }
        val tall = render(TestWidget(), "test-tall$suffix", 170, 280)
        assertTrue(tall, tall.contains("Chem quiz"))
    }

    @Test fun light() = shots("")

    @Test @Config(qualifiers = "+night") fun dark() = shots("-dark")

    @Test fun emptyStateBeforeFirstSync() {
        Planner.resetForTest(File(ctx.filesDir, "planner.json"))
        val t = render(StaticTodayWidget(), "today-empty", 330, 200)
        assertTrue(t, t.contains("Open Daybook"))
        assertTrue(RuntimeEnvironment.getApplication() != null)
    }
}
