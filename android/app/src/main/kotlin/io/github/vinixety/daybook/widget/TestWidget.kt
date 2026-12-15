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
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.layout.Alignment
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
import io.github.vinixety.daybook.data.Doc
import io.github.vinixety.daybook.data.Model
import io.github.vinixety.daybook.data.Planner
import java.time.LocalDate

/** Countdown to the next test, plus the ones after it when there's room. */
class TestWidget : GlanceAppWidget() {
    override val sizeMode = SizeMode.Exact

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        Planner.init(context)
        provideContent {
            val doc by Planner.doc.collectAsState()
            @Suppress("UNUSED_VARIABLE") val v by Planner.version.collectAsState()
            TestContent(doc?.let { Doc.hasContent(it) } == true, Model.upcomingTests(doc, LocalDate.now(), max = 4))
        }
    }
}

class TestWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = TestWidget()
}

@Composable
fun TestContent(ready: Boolean, tests: List<Model.Test>) {
    val ctx = LocalContext.current
    val size = LocalSize.current
    val first = tests.firstOrNull()
    WidgetCard(GlanceModifier.padding(14.dp).clickable(open(ctx, if (first != null) "#task/${first.id}" else "#tasks"))) {
        Column(GlanceModifier.fillMaxSize()) {
            Text("NEXT TEST", style = TextStyle(color = Palette.mute, fontSize = 11.sp, fontWeight = FontWeight.Medium))
            Spacer(GlanceModifier.height(4.dp))
            if (!ready) {
                Text("Open Daybook to see your tests.", style = TextStyle(color = Palette.mute, fontSize = 13.sp))
                return@Column
            }
            if (first == null) {
                Text("No tests coming up", style = TextStyle(color = Palette.ink, fontSize = 15.sp, fontWeight = FontWeight.Medium))
                Text("Enjoy it.", style = TextStyle(color = Palette.mute, fontSize = 12.sp))
                return@Column
            }
            val soon = first.days <= 2
            Row(verticalAlignment = Alignment.Bottom) {
                Text(
                    if (first.days == 0L) "Today" else "${first.days}",
                    style = TextStyle(color = if (soon) Palette.red else Palette.accent, fontSize = if (first.days == 0L) 26.sp else 32.sp, fontWeight = FontWeight.Bold),
                )
                if (first.days > 0) {
                    Spacer(GlanceModifier.width(5.dp))
                    Text(if (first.days == 1L) "day" else "days", style = TextStyle(color = Palette.mute, fontSize = 13.sp), modifier = GlanceModifier.padding(bottom = 5.dp))
                }
            }
            Text(first.title, style = TextStyle(color = Palette.ink, fontSize = 14.sp, fontWeight = FontWeight.Medium), maxLines = 2)
            Text(listOf(first.className, first.dateLabel).filter { it.isNotEmpty() }.joinToString(" · "), style = TextStyle(color = Palette.mute, fontSize = 12.sp), maxLines = 1)
            val more = if (size.height >= 190.dp) tests.drop(1) else emptyList()
            if (more.isNotEmpty()) {
                Spacer(GlanceModifier.height(8.dp))
                Spacer(GlanceModifier.fillMaxWidth().height(1.dp).background(Palette.line))
                more.take(if (size.height >= 260.dp) 3 else 1).forEach { t ->
                    Row(GlanceModifier.fillMaxWidth().padding(top = 7.dp).clickable(open(ctx, "#task/${t.id}")), verticalAlignment = Alignment.CenterVertically) {
                        Text(if (t.days == 0L) "Today" else "${t.days}d", style = TextStyle(color = if (t.days <= 2) Palette.red else Palette.accentInk, fontSize = 13.sp, fontWeight = FontWeight.Bold), modifier = GlanceModifier.width(40.dp))
                        Text(t.title, style = TextStyle(color = Palette.ink, fontSize = 13.sp), maxLines = 1, modifier = GlanceModifier.defaultWeight())
                    }
                }
            }
        }
    }
}
