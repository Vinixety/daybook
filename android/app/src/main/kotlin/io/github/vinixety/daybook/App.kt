package io.github.vinixety.daybook

import android.app.Application
import android.content.Context
import android.os.Handler
import android.os.Looper
import io.github.vinixety.daybook.data.Planner
import io.github.vinixety.daybook.sync.SyncWorker
import io.github.vinixety.daybook.widget.Widgets
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.Dispatchers

class App : Application() {
    override fun onCreate() {
        super.onCreate()
        Planner.init(this)
        SyncWorker.schedulePeriodic(this)
        Widgets.scheduleMidnight(this)
    }
}

/** Small bits of shared, in-memory state between the screen, the widgets and background sync. */
object AppState {
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val main = Handler(Looper.getMainLooper())

    /** True while the Daybook screen is in front of him; then the page syncs and we only nudge it. */
    @Volatile var pageVisible = false

    /** Set by the screen while it's alive: tells the page the phone's copy changed (a widget tap). */
    @Volatile var pageListener: (() -> Unit)? = null

    fun notifyPage(@Suppress("UNUSED_PARAMETER") ctx: Context) {
        val l = pageListener ?: return
        main.post { l() }
    }
}
