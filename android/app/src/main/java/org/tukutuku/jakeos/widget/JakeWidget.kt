package org.tukutuku.jakeos.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.view.View
import android.widget.RemoteViews
import androidx.work.*
import org.tukutuku.jakeos.MainActivity
import org.tukutuku.jakeos.R
import org.tukutuku.jakeos.data.*
import kotlinx.coroutines.CancellationException
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.concurrent.TimeUnit

class JakeWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        JakeWidget.schedule(context)
    }
    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: android.os.Bundle) {
        JakeWidget.schedule(context)
    }
    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        if (intent.action == JakeWidget.REFRESH) JakeWidget.schedule(context)
    }
    override fun onDisabled(context: Context) {
        WorkManager.getInstance(context).cancelUniqueWork(JakeWidget.PERIODIC)
        WorkManager.getInstance(context).cancelUniqueWork(JakeWidget.IMMEDIATE)
    }
}

object JakeWidget {
    const val REFRESH = "org.tukutuku.jakeos.widget.REFRESH"
    const val PERIODIC = "jake-widget-periodic"
    const val IMMEDIATE = "jake-widget-immediate"
    private fun ids(context: Context) = AppWidgetManager.getInstance(context)
        .getAppWidgetIds(ComponentName(context, JakeWidgetProvider::class.java))
    fun schedule(context: Context) {
        if (ids(context).isEmpty()) return
        val work = WorkManager.getInstance(context)
        work.enqueueUniquePeriodicWork(PERIODIC, ExistingPeriodicWorkPolicy.KEEP,
            PeriodicWorkRequestBuilder<JakeWidgetWorker>(30, TimeUnit.MINUTES).build())
        work.enqueueUniqueWork(IMMEDIATE, ExistingWorkPolicy.KEEP,
            OneTimeWorkRequestBuilder<JakeWidgetWorker>().build())
    }
    fun clear(context: Context) {
        WorkManager.getInstance(context).cancelUniqueWork(IMMEDIATE)
        render(context, null, null, "Sign in to JakeOS")
    }
    internal fun render(context: Context, day: DayResponse?, home: HomeResponse?, status: String) {
        val manager = AppWidgetManager.getInstance(context)
        val open = PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val refresh = PendingIntent.getBroadcast(context, 1,
            Intent(context, JakeWidgetProvider::class.java).setAction(REFRESH),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val zone = runCatching { ZoneId.of(day?.timezone ?: "Africa/Kampala") }.getOrDefault(ZoneId.of("Africa/Kampala"))
        val now = Instant.now()
        val time = DateTimeFormatter.ofPattern("HH:mm").withZone(zone)
        val agenda = day?.timeline.orEmpty().filter {
            val end = runCatching { Instant.parse(it.endsAt ?: it.startsAt) }.getOrNull()
            end != null && end.isAfter(now)
        }.sortedBy { it.startsAt ?: "" }.take(3).map {
            val start = runCatching { time.format(Instant.parse(it.startsAt)) }.getOrDefault("—")
            start + "  " + it.title
        }
        ids(context).forEach { id ->
            val h = manager.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT)
            val maxRows = if (h >= 220) 3 else if (h >= 180) 2 else 1
            val views = RemoteViews(context.packageName, R.layout.jake_widget)
            views.setOnClickPendingIntent(R.id.widget_open, open)
            views.setOnClickPendingIntent(R.id.widget_refresh, refresh)
            views.setTextViewText(R.id.widget_status, status)
            views.setTextViewText(R.id.widget_metrics, home?.let {
                it.work.open.toString() + " open · " + it.work.overdue + " overdue"
            } ?: "")
            views.setViewVisibility(R.id.widget_metrics, if (home == null) View.GONE else View.VISIBLE)
            views.setViewVisibility(R.id.widget_agenda_label, if (day == null) View.GONE else View.VISIBLE)
            val lines = if (day != null && agenda.isEmpty()) listOf("No remaining timed items") else agenda
            listOf(R.id.widget_event_1, R.id.widget_event_2, R.id.widget_event_3).forEachIndexed { i, view ->
                views.setTextViewText(view, lines.getOrNull(i).orEmpty())
                views.setViewVisibility(view, if (i < maxRows && i < lines.size) View.VISIBLE else View.GONE)
            }
            views.setTextViewText(R.id.widget_inbox, "Inbox: connection required")
            manager.updateAppWidget(id, views)
        }
    }
}

class JakeWidgetWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    private suspend fun <T> safe(block: suspend () -> T): T? = try { block() }
        catch (e: CancellationException) { throw e } catch (e: Exception) { null }

    override suspend fun doWork(): Result {
        val context = applicationContext
        val repo = safe { JakeRepository(context) } ?: return Result.failure()
        if (!repo.session.isSignedIn()) {
            JakeWidget.render(context, null, null, "Sign in to JakeOS")
            return Result.success()
        }
        val account = repo.session.email
        val day = safe { repo.widgetDay() }
        val home = safe { repo.widgetHome() }
        val status = when {
            day == null && home == null -> "Unavailable · Open JakeOS"
            day == null || home == null -> "Partial data · Refresh"
            else -> "Updated " + DateTimeFormatter.ofPattern("HH:mm").withZone(ZoneId.of("Africa/Kampala")).format(Instant.now())
        }
        synchronized(SessionStore::class.java) {
            if (repo.session.isSignedIn() && repo.session.email == account && account != null) {
                JakeWidget.render(context, day, home, status)
            } else {
                JakeWidget.render(context, null, null, "Sign in to JakeOS")
            }
        }
        return Result.success()
    }
}
