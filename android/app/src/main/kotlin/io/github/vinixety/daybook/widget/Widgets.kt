package io.github.vinixety.daybook.widget

import android.app.AlarmManager
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.ui.graphics.Color
import androidx.glance.GlanceId
import androidx.glance.action.ActionParameters
import androidx.glance.appwidget.action.ActionCallback
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetManager
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.color.ColorProvider
import io.github.vinixety.daybook.AppState
import io.github.vinixety.daybook.MainActivity
import io.github.vinixety.daybook.data.Planner
import io.github.vinixety.daybook.sync.SyncWorker
import kotlinx.coroutines.launch
import java.time.LocalDate
import java.time.ZoneId

/** Colours from the app (Notion-like neutrals, blue accent), in light and dark. */
object Palette {
    val card = ColorProvider(day = Color(0xFFFFFFFF), night = Color(0xFF232323))
    val soft = ColorProvider(day = Color(0xFFF4F4F2), night = Color(0xFF2E2E2E))
    val ink = ColorProvider(day = Color(0xFF37352F), night = Color(0xFFE6E6E4))
    val mute = ColorProvider(day = Color(0xFF787774), night = Color(0xFF9B9A97))
    val faint = ColorProvider(day = Color(0xFFC4C3BF), night = Color(0xFF5C5C5A))
    val line = ColorProvider(day = Color(0xFFEDEDEB), night = Color(0xFF333333))
    val accent = ColorProvider(day = Color(0xFF2383E2), night = Color(0xFF3D93EA))
    val accentInk = ColorProvider(day = Color(0xFF1F6FC2), night = Color(0xFF6EB0F3))
    val accentBg = ColorProvider(day = Color(0xFFE7F1FB), night = Color(0xFF1E3248))
    val red = ColorProvider(day = Color(0xFFD44C47), night = Color(0xFFFF7369))
    val orange = ColorProvider(day = Color(0xFFD9730D), night = Color(0xFFFFA344))
    val treatBg = ColorProvider(day = Color(0xFFFBF3DB), night = Color(0xFF413924))
    val white = ColorProvider(day = Color(0xFFFFFFFF), night = Color(0xFFFFFFFF))

    /** Soft tag colours for classes, as in the app (.t-* classes). */
    fun tagText(name: String) = when (name) {
        "green" -> ColorProvider(day = Color(0xFF448361), night = Color(0xFF6DBE8F))
        "orange" -> orange
        "purple" -> ColorProvider(day = Color(0xFF9065B0), night = Color(0xFFB48DD6))
        "pink" -> ColorProvider(day = Color(0xFFC14C8A), night = Color(0xFFE38BB8))
        "red" -> red
        "yellow" -> ColorProvider(day = Color(0xFFB08A16), night = Color(0xFFE5C45B))
        "brown" -> ColorProvider(day = Color(0xFF9F6B53), night = Color(0xFFC79B84))
        "gray" -> mute
        else -> accentInk
    }
}

object Widgets {
    /** Each kind of widget: the receiver the home screen knows it by, and the design it draws. */
    private val kinds: List<Pair<Class<out GlanceAppWidgetReceiver>, () -> GlanceAppWidget>> = listOf(
        TodayWidgetReceiver::class.java to ::TodayWidget,
        HabitsWidgetReceiver::class.java to ::HabitsWidget,
        TestWidgetReceiver::class.java to ::TestWidget,
    )

    /** Redraw every Daybook widget on the home screen. */
    fun refresh(ctx: Context) {
        val app = ctx.applicationContext
        Planner.bump()
        AppState.scope.launch { redraw(app) }
    }

    /**
     * Redraws each placed widget with its own design. Widgets are looked up through their receiver
     * rather than Glance's updateAll, which goes by class name and so drew every widget with every
     * design when R8 merged the classes (1.0.0–1.0.2).
     */
    suspend fun redraw(app: Context) {
        val awm = AppWidgetManager.getInstance(app)
        val glance = GlanceAppWidgetManager(app)
        for ((receiver, design) in kinds) {
            val ids = runCatching { awm.getAppWidgetIds(ComponentName(app, receiver)) }.getOrNull()
            if (ids == null || ids.isEmpty()) continue
            val widget = design()
            for (id in ids) runCatching { widget.update(app, glance.getGlanceIdBy(id)) }
        }
    }

    /** After a tap on a widget: redraw, tell the open app, and send it to Drive shortly. */
    fun afterEdit(ctx: Context) {
        refresh(ctx)
        AppState.notifyPage(ctx)
        SyncWorker.soon(ctx.applicationContext)
    }

    /** Open Daybook at a screen of the web app, e.g. "#tasks", "#new" or "#task/<id>". */
    fun openIntent(ctx: Context, route: String): Intent =
        Intent(ctx, MainActivity::class.java)
            .setAction(Intent.ACTION_VIEW)
            .setData(Uri.parse("daybook://open/" + Uri.encode(route)))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)

    /** Widgets show "today", so redraw them just after midnight. */
    fun scheduleMidnight(ctx: Context) {
        val am = ctx.getSystemService(AlarmManager::class.java) ?: return
        val pi = PendingIntent.getBroadcast(
            ctx, 1, Intent(ctx, MidnightReceiver::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val at = LocalDate.now().plusDays(1).atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli() + 20_000
        runCatching { am.set(AlarmManager.RTC, at, pi) }
    }
}

class MidnightReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        Widgets.refresh(context)
        Widgets.scheduleMidnight(context)
    }
}

/** The time zone, date or clock changed: today may be a different day. */
class TimeChangedReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        Widgets.refresh(context)
        Widgets.scheduleMidnight(context)
    }
}

object Keys {
    val id = ActionParameters.Key<String>("id")
}

class ToggleTaskAction : ActionCallback {
    override suspend fun onAction(context: Context, glanceId: GlanceId, parameters: ActionParameters) {
        val id = parameters[Keys.id] ?: return
        if (Planner.toggleItem(context, id)) Widgets.afterEdit(context)
    }
}

class ToggleDailyAction : ActionCallback {
    override suspend fun onAction(context: Context, glanceId: GlanceId, parameters: ActionParameters) {
        val id = parameters[Keys.id] ?: return
        if (Planner.toggleDaily(context, id)) Widgets.afterEdit(context)
    }
}

class TapHabitAction : ActionCallback {
    override suspend fun onAction(context: Context, glanceId: GlanceId, parameters: ActionParameters) {
        val id = parameters[Keys.id] ?: return
        if (Planner.tapHabit(context, id)) Widgets.afterEdit(context)
    }
}

class RefreshAction : ActionCallback {
    override suspend fun onAction(context: Context, glanceId: GlanceId, parameters: ActionParameters) {
        Widgets.refresh(context)
        SyncWorker.soon(context.applicationContext)
    }
}
