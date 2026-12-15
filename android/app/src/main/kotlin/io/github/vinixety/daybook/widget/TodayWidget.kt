package io.github.vinixety.daybook.widget

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.LocalContext
import androidx.glance.LocalSize
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.lazy.LazyColumn
import androidx.glance.appwidget.lazy.items
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import io.github.vinixety.daybook.data.Model
import io.github.vinixety.daybook.data.Planner
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale

/** Today at a glance: today's goals, what's due (overdue, today, tomorrow) and habits. Everything ticks off in place. */
class TodayWidget : GlanceAppWidget() {
    override val sizeMode = SizeMode.Exact

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        Planner.init(context)
        provideContent {
            val doc by Planner.doc.collectAsState()
            @Suppress("UNUSED_VARIABLE") val v by Planner.version.collectAsState()
            val ctx = LocalContext.current
            TodayContent(Model.today(doc, LocalDate.now(), timeFormatter(ctx)))
        }
    }
}

class TodayWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = TodayWidget()
}

/** One line of the Today list. */
sealed interface Entry {
    val key: Long
    data class Label(val text: String, val count: String?) : Entry { override val key get() = ("l$text").hashCode().toLong() }
    data class Daily(val d: Model.Daily) : Entry { override val key get() = ("d" + d.id).hashCode().toLong() }
    data class Task(val t: Model.Task) : Entry { override val key get() = ("t" + t.id).hashCode().toLong() }
    data class Habit(val h: Model.Habit) : Entry { override val key get() = ("h" + h.id).hashCode().toLong() }
    data object Nothing : Entry { override val key get() = 1L }
    data object End : Entry { override val key get() = 2L }
}

fun entries(m: Model.Today, showHabits: Boolean): List<Entry> = buildList {
    if (m.dailies.isEmpty() && m.tasks.isEmpty() && (!showHabits || m.habits.isEmpty())) add(Entry.Nothing)
    if (m.dailies.isNotEmpty()) {
        add(Entry.Label("TODAY'S GOALS", "${m.dailiesDone}/${m.dailies.size}"))
        m.dailies.forEach { add(Entry.Daily(it)) }
    }
    if (m.tasks.isNotEmpty()) {
        add(Entry.Label("DUE", null))
        m.tasks.forEach { add(Entry.Task(it)) }
    }
    if (showHabits && m.habits.isNotEmpty()) {
        add(Entry.Label("HABITS", "${m.habitsDone}/${m.habits.size}"))
        m.habits.forEach { add(Entry.Habit(it)) }
    }
    add(Entry.End)
}

/** [scroll] is false only in tests: the test renderer can't draw scrolling lists. */
@Composable
fun TodayContent(m: Model.Today, scroll: Boolean = true) {
    val ctx = LocalContext.current
    val size = LocalSize.current
    val showHabits = size.height >= 200.dp
    val dateLabel = m.date.format(DateTimeFormatter.ofPattern("EEEE, MMM d", Locale.getDefault()))
    WidgetCard(GlanceModifier.padding(start = 14.dp, end = 10.dp, top = 12.dp, bottom = 4.dp)) {
        Column(GlanceModifier.fillMaxSize()) {
            Row(GlanceModifier.fillMaxWidth().padding(end = 2.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(GlanceModifier.defaultWeight().clickable(open(ctx, "#today"))) {
                    val sub = if (!m.ready) dateLabel else buildList {
                        add(dateLabel)
                        if (m.openTasks > 0) add("${m.openTasks} due")
                    }.joinToString(" · ")
                    Title("Today", sub)
                }
                AddButton(ctx)
            }
            Spacer(GlanceModifier.height(4.dp))
            if (m.ready && m.treat != null && size.height >= 140.dp) {
                TreatStrip(m.treat)
                Spacer(GlanceModifier.height(2.dp))
            }
            if (!m.ready) {
                Empty("Open Daybook and sign in to see your day here.", "Open Daybook", open(ctx, "#today"))
                return@Column
            }
            val list = entries(m, showHabits)
            if (scroll) {
                LazyColumn(GlanceModifier.fillMaxSize()) {
                    items(list, itemId = { it.key }) { EntryRow(it) }
                }
            } else {
                Column(GlanceModifier.fillMaxSize()) { list.forEach { EntryRow(it) } }
            }
        }
    }
}

@Composable
fun EntryRow(e: Entry) {
    val ctx = LocalContext.current
    when (e) {
        is Entry.Label -> SectionLabel(e.text, e.count)
        is Entry.Nothing -> Empty("Nothing due today or tomorrow.", "Add something", open(ctx, "#new"))
        is Entry.End -> Spacer(GlanceModifier.height(8.dp))
        is Entry.Daily -> Row(GlanceModifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            CheckBox(e.d.done, square = false, action = run<ToggleDailyAction>(e.d.id), label = e.d.text)
            Spacer(GlanceModifier.width(4.dp))
            RowText(e.d.text, null, e.d.done, modifier = GlanceModifier.defaultWeight().clickable(open(ctx, "#today")))
        }
        is Entry.Task -> Row(GlanceModifier.fillMaxWidth().padding(vertical = 1.dp), verticalAlignment = Alignment.CenterVertically) {
            val t = e.t
            CheckBox(t.done, square = t.type == "test", action = run<ToggleTaskAction>(t.id), label = t.title)
            Spacer(GlanceModifier.width(4.dp))
            RowText(
                t.title, taskMeta(t), t.done,
                metaColor = if (t.overdue) Palette.red else Palette.mute,
                modifier = GlanceModifier.defaultWeight().clickable(open(ctx, "#task/${t.id}")),
            )
        }
        is Entry.Habit -> HabitLine(e.h)
    }
}

@Composable
fun HabitLine(h: Model.Habit) {
    val ctx = LocalContext.current
    Row(GlanceModifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        if (h.kind == "amount" && !h.doneToday) {
            // Amount habits: each tap adds one step, like "+5" in the app.
            Box(GlanceModifier.width(36.dp).height(36.dp).clickable(run<TapHabitAction>(h.id)), contentAlignment = Alignment.Center) {
                Box(GlanceModifier.background(Palette.accentBg).cornerRadius(11.dp).padding(horizontal = 5.dp, vertical = 3.dp), contentAlignment = Alignment.Center) {
                    Text("+${Model.num(h.step)}", style = TextStyle(color = Palette.accentInk, fontSize = 11.sp, fontWeight = FontWeight.Bold), maxLines = 1)
                }
            }
        } else {
            CheckBox(h.doneToday, square = false, action = run<TapHabitAction>(h.id), label = h.name)
        }
        Spacer(GlanceModifier.width(4.dp))
        Row(GlanceModifier.defaultWeight().clickable(open(ctx, "#goals/habits")), verticalAlignment = Alignment.CenterVertically) {
            RowText(h.name, h.status, false, modifier = GlanceModifier.defaultWeight())
            Streak(h.streak)
            Spacer(GlanceModifier.width(6.dp))
        }
    }
}

/** Something to look forward to, under the header. Opens the week of treats. */
@Composable
fun TreatStrip(t: Model.Treat) {
    val ctx = LocalContext.current
    Row(
        GlanceModifier.fillMaxWidth().padding(end = 4.dp, top = 2.dp, bottom = 2.dp).clickable(open(ctx, "#treats")),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Row(
            GlanceModifier.fillMaxWidth().background(Palette.treatBg).cornerRadius(10.dp).padding(horizontal = 10.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("🎉", style = TextStyle(fontSize = 16.sp))
            Spacer(GlanceModifier.width(8.dp))
            Column(GlanceModifier.defaultWeight()) {
                Text(t.title, style = TextStyle(color = Palette.ink, fontSize = 14.sp, fontWeight = FontWeight.Medium), maxLines = 1)
                if (t.label.isNotEmpty()) Text(t.label, style = TextStyle(color = Palette.mute, fontSize = 11.5.sp), maxLines = 1)
            }
        }
    }
}
