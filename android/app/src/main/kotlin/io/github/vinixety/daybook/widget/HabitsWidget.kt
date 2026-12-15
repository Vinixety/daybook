package io.github.vinixety.daybook.widget

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.ColorFilter
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalContext
import androidx.glance.LocalSize
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.cornerRadius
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
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import io.github.vinixety.daybook.R
import io.github.vinixety.daybook.data.Model
import io.github.vinixety.daybook.data.Planner
import java.time.LocalDate

/** Habit tiles: tap to check off today (amount habits add one step per tap). */
class HabitsWidget : GlanceAppWidget() {
    override val sizeMode = SizeMode.Exact

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        Planner.init(context)
        provideContent {
            val doc by Planner.doc.collectAsState()
            @Suppress("UNUSED_VARIABLE") val v by Planner.version.collectAsState()
            HabitsContent(Model.today(doc, LocalDate.now()))
        }
    }
}

class HabitsWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = HabitsWidget()
}

@Composable
fun HabitsContent(m: Model.Today) {
    val ctx = LocalContext.current
    val size = LocalSize.current
    val cols = when {
        size.width < 230.dp -> 1
        size.width < 340.dp -> 2
        else -> 3
    }
    // Leave room for the header; each tile row is about 50dp.
    val rows = ((size.height.value - 50f) / 50f).toInt().coerceAtLeast(1)
    WidgetCard(GlanceModifier.padding(12.dp)) {
        Column(GlanceModifier.fillMaxSize()) {
            Row(GlanceModifier.fillMaxWidth().clickable(open(ctx, "#goals/habits")).padding(start = 2.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("Habits", style = TextStyle(color = Palette.ink, fontSize = 15.sp, fontWeight = FontWeight.Bold), modifier = GlanceModifier.defaultWeight())
                if (m.habits.isNotEmpty()) Text("${m.habitsDone}/${m.habits.size} today", style = TextStyle(color = Palette.mute, fontSize = 12.sp))
            }
            when {
                !m.ready -> Empty("Open Daybook and sign in to see your habits.", "Open Daybook", open(ctx, "#goals/habits"))
                m.habits.isEmpty() -> Empty("No habits yet.", "Add one", open(ctx, "#goals/habits"))
                else -> Grid(m.habits.take(cols * rows), cols) { h, mod -> HabitTile(h, mod) }
            }
        }
    }
}

@Composable
fun HabitTile(h: Model.Habit, modifier: GlanceModifier) {
    val done = h.doneToday
    Row(
        modifier.height(44.dp).background(if (done) Palette.accentBg else Palette.soft).cornerRadius(12.dp)
            .clickable(run<TapHabitAction>(h.id)).padding(horizontal = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(GlanceModifier.size(22.dp), contentAlignment = Alignment.Center) {
            when {
                done -> Image(ImageProvider(R.drawable.w_check_on), contentDescription = "Done: ${h.name}", modifier = GlanceModifier.size(21.dp))
                h.kind == "amount" -> Text("+${Model.num(h.step)}", style = TextStyle(color = Palette.accentInk, fontSize = 10.sp, fontWeight = FontWeight.Bold), maxLines = 1)
                else -> Image(ImageProvider(R.drawable.w_check_off), contentDescription = "Check off ${h.name}", modifier = GlanceModifier.size(21.dp), colorFilter = ColorFilter.tint(Palette.faint))
            }
        }
        Spacer(GlanceModifier.width(7.dp))
        Column(GlanceModifier.defaultWeight()) {
            Text(h.name, style = TextStyle(color = Palette.ink, fontSize = 13.sp, fontWeight = FontWeight.Medium), maxLines = 1)
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    if (h.kind == "daily") (if (done) "Done" else "Today") else h.status,
                    style = TextStyle(color = Palette.mute, fontSize = 11.sp), maxLines = 1,
                )
                if (h.streak > 0) {
                    Spacer(GlanceModifier.width(5.dp))
                    Streak(h.streak)
                }
            }
        }
    }
}
