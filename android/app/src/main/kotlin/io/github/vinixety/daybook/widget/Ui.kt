package io.github.vinixety.daybook.widget

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.ColorFilter
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.action.Action
import androidx.glance.action.actionParametersOf
import androidx.glance.action.clickable
import androidx.glance.appwidget.action.actionRunCallback
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.appWidgetBackground
import androidx.glance.appwidget.cornerRadius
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
import androidx.glance.text.TextDecoration
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import io.github.vinixety.daybook.R
import io.github.vinixety.daybook.data.Model
import java.time.LocalTime
import java.time.format.DateTimeFormatter
import java.util.Locale

/** The rounded white card every widget sits on. */
@Composable
fun WidgetCard(modifier: GlanceModifier = GlanceModifier, content: @Composable () -> Unit) {
    Box(
        modifier = GlanceModifier.fillMaxSize().appWidgetBackground().background(Palette.card).cornerRadius(20.dp).then(modifier),
    ) { content() }
}

fun open(ctx: Context, route: String): Action = actionStartActivity(Widgets.openIntent(ctx, route))

inline fun <reified T : androidx.glance.appwidget.action.ActionCallback> run(id: String): Action =
    actionRunCallback<T>(actionParametersOf(Keys.id to id))

@Composable
fun Title(text: String, sub: String?) {
    Column {
        Text(text, style = TextStyle(color = Palette.ink, fontSize = 15.sp, fontWeight = FontWeight.Bold), maxLines = 1)
        if (!sub.isNullOrEmpty()) Text(sub, style = TextStyle(color = Palette.mute, fontSize = 12.sp), maxLines = 1)
    }
}

@Composable
fun SectionLabel(text: String, count: String? = null) {
    Row(GlanceModifier.fillMaxWidth().padding(top = 8.dp, bottom = 2.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(text, style = TextStyle(color = Palette.mute, fontSize = 11.sp, fontWeight = FontWeight.Medium), maxLines = 1)
        if (count != null) {
            Spacer(GlanceModifier.width(6.dp))
            Text(count, style = TextStyle(color = Palette.faint, fontSize = 11.sp), maxLines = 1)
        }
    }
}

/** A tick box with a generous touch area. Square for tests, round for everything else. */
@Composable
fun CheckBox(done: Boolean, square: Boolean, action: Action, label: String) {
    Box(GlanceModifier.size(36.dp).clickable(action), contentAlignment = Alignment.Center) {
        if (done) {
            Image(
                provider = ImageProvider(if (square) R.drawable.w_square_on else R.drawable.w_check_on),
                contentDescription = "Done: $label",
                modifier = GlanceModifier.size(21.dp),
            )
        } else {
            Image(
                provider = ImageProvider(if (square) R.drawable.w_square_off else R.drawable.w_check_off),
                contentDescription = "Mark done: $label",
                modifier = GlanceModifier.size(21.dp),
                colorFilter = ColorFilter.tint(Palette.faint),
            )
        }
    }
}

@Composable
fun RowText(title: String, meta: String?, done: Boolean, metaColor: ColorProvider = Palette.mute, modifier: GlanceModifier = GlanceModifier) {
    Column(modifier) {
        Text(
            title,
            style = TextStyle(
                color = if (done) Palette.mute else Palette.ink,
                fontSize = 14.sp,
                textDecoration = if (done) TextDecoration.LineThrough else TextDecoration.None,
            ),
            maxLines = 1,
        )
        if (!meta.isNullOrEmpty()) Text(meta, style = TextStyle(color = metaColor, fontSize = 12.sp), maxLines = 1)
    }
}

@Composable
fun Streak(n: Int) {
    if (n <= 0) return
    Row(verticalAlignment = Alignment.CenterVertically) {
        Image(ImageProvider(R.drawable.w_flame), contentDescription = null, modifier = GlanceModifier.size(12.dp), colorFilter = ColorFilter.tint(Palette.orange))
        Text("$n", style = TextStyle(color = Palette.orange, fontSize = 12.sp, fontWeight = FontWeight.Medium))
    }
}

/** A round "+" that opens the app on the new-task sheet. */
@Composable
fun AddButton(ctx: Context) {
    Box(
        GlanceModifier.size(34.dp).background(Palette.accent).cornerRadius(17.dp).clickable(open(ctx, "#new")),
        contentAlignment = Alignment.Center,
    ) {
        Image(ImageProvider(R.drawable.w_plus), contentDescription = "Add homework, a test or a to-do", modifier = GlanceModifier.size(18.dp), colorFilter = ColorFilter.tint(Palette.white))
    }
}

@Composable
fun Empty(text: String, sub: String? = null, action: Action? = null) {
    Column(
        GlanceModifier.fillMaxWidth().padding(vertical = 10.dp).let { if (action != null) it.clickable(action) else it },
    ) {
        Text(text, style = TextStyle(color = Palette.mute, fontSize = 13.sp))
        if (sub != null) {
            Spacer(GlanceModifier.height(2.dp))
            Text(sub, style = TextStyle(color = Palette.accentInk, fontSize = 13.sp, fontWeight = FontWeight.Medium))
        }
    }
}

fun timeFormatter(ctx: Context): (LocalTime) -> String {
    val p = if (android.text.format.DateFormat.is24HourFormat(ctx)) "H:mm" else "h:mm a"
    val f = DateTimeFormatter.ofPattern(p, Locale.getDefault())
    return { it.format(f) }
}

fun taskMeta(t: Model.Task): String = buildList {
    if (t.type != "todo") add(t.typeLabel)
    if (t.className.isNotEmpty()) add(t.className)
    if (t.whenLabel.isNotEmpty()) add(t.whenLabel)
}.joinToString(" · ")

/** Lays out its children across the width; Glance has no FlowRow, so rows are built by hand. */
@Composable
fun <T> Grid(items: List<T>, columns: Int, cell: @Composable (T, GlanceModifier) -> Unit) {
    Column(GlanceModifier.fillMaxWidth()) {
        items.chunked(columns).forEachIndexed { r, row ->
            if (r > 0) Spacer(GlanceModifier.height(6.dp))
            Row(GlanceModifier.fillMaxWidth()) {
                row.forEachIndexed { i, x ->
                    if (i > 0) Spacer(GlanceModifier.width(6.dp))
                    cell(x, GlanceModifier.defaultWeight())
                }
                repeat(columns - row.size) {
                    Spacer(GlanceModifier.width(6.dp))
                    Spacer(GlanceModifier.defaultWeight())
                }
            }
        }
    }
}
