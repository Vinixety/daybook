package io.github.vinixety.daybook.sync

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import io.github.vinixety.daybook.AppState
import io.github.vinixety.daybook.widget.Widgets
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.concurrent.TimeUnit

/**
 * Keeps the phone's copy (and so the widgets) in step with Google Drive while the app is closed:
 * every 30 minutes, and a few seconds after a widget tap. While Daybook is open on screen, the page
 * does its own syncing, so this only nudges it.
 */
class SyncWorker(ctx: Context, params: WorkerParameters) : CoroutineWorker(ctx, params) {
    override suspend fun doWork(): Result {
        val ctx = applicationContext
        Widgets.scheduleMidnight(ctx)
        if (AppState.pageVisible) {
            AppState.notifyPage(ctx)
            Widgets.refresh(ctx)
            return Result.success()
        }
        if (!Auth.signedIn(ctx)) { Widgets.refresh(ctx); return Result.success() }
        return withContext(Dispatchers.IO) {
            val token = Auth.silentToken(ctx) ?: return@withContext Result.success().also { Widgets.refresh(ctx) }
            try {
                Drive.sync(ctx, token)
                Result.success()
            } catch (e: HttpError) {
                if (e.code == 401) { Auth.clear(ctx, token); Result.retry() } else if (e.code >= 500 || e.code == 429) Result.retry() else Result.success()
            } catch (_: java.io.IOException) {
                Result.retry()
            } catch (_: Exception) {
                Result.success()
            } finally {
                Widgets.refresh(ctx)
            }
        }
    }

    companion object {
        private val online = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

        fun schedulePeriodic(ctx: Context) {
            val req = PeriodicWorkRequestBuilder<SyncWorker>(30, TimeUnit.MINUTES).setConstraints(online).build()
            WorkManager.getInstance(ctx).enqueueUniquePeriodicWork("sync", ExistingPeriodicWorkPolicy.KEEP, req)
        }

        /** Soon after a widget edit, so his laptop sees it too. */
        fun soon(ctx: Context) {
            val req = OneTimeWorkRequestBuilder<SyncWorker>().setConstraints(online).setInitialDelay(3, TimeUnit.SECONDS).build()
            WorkManager.getInstance(ctx).enqueueUniqueWork("sync-now", ExistingWorkPolicy.REPLACE, req)
        }
    }
}
