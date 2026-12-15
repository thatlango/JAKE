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
import org.tukutuku.jakeos.focus.FocusController
import org.tukutuku.jakeos.data.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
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
        JakeWidget.stopIfUnused(context)
    }
}

object JakeWidget {
    const val REFRESH = "org.tukutuku.jakeos.widget.REFRESH"
    const val PERIODIC = "jake-widget-periodic"
    const val IMMEDIATE = "jake-widget-immediate"
    private fun ids(context: Context) = AppWidgetManager.getInstance(context)
        .getAppWidgetIds(ComponentName(context, JakeWidgetProvider::class.java))
    private fun attentionIds(context: Context) = AppWidgetManager.getInstance(context)
        .getAppWidgetIds(ComponentName(context, JakeAttentionProvider::class.java))
    fun stopIfUnused(context: Context) {
        if (ids(context).isNotEmpty() || attentionIds(context).isNotEmpty()) return
        WorkManager.getInstance(context).cancelUniqueWork(PERIODIC)
        WorkManager.getInstance(context).cancelUniqueWork(IMMEDIATE)
    }
    fun schedule(context: Context) {
        if (ids(context).isEmpty() && attentionIds(context).isEmpty()) return
        val work = WorkManager.getInstance(context)
        work.enqueueUniquePeriodicWork(PERIODIC, ExistingPeriodicWorkPolicy.KEEP,
            PeriodicWorkRequestBuilder<JakeWidgetWorker>(30, TimeUnit.MINUTES).build())
        work.enqueueUniqueWork(IMMEDIATE, ExistingWorkPolicy.KEEP,
            OneTimeWorkRequestBuilder<JakeWidgetWorker>().build())
    }
    fun clear(context: Context) {
        WorkManager.getInstance(context).cancelUniqueWork(IMMEDIATE)
        WorkManager.getInstance(context).cancelUniqueWork(PERIODIC)
        render(context, null, null, "Sign in to JakeOS")
    }
    fun hidePreviews(context: Context) {
        val manager = AppWidgetManager.getInstance(context)
        ids(context).forEach { id ->
            val views = RemoteViews(context.packageName, R.layout.jake_widget)
            listOf(R.id.widget_email_1, R.id.widget_email_2).forEach {
                views.setTextViewText(it, "")
                views.setViewVisibility(it, View.GONE)
            }
            manager.partiallyUpdateAppWidget(id, views)
        }
    }
    fun deferEmail(context:Context) {
        hidePreviews(context)
        val manager=AppWidgetManager.getInstance(context)
        ids(context).forEach { id ->
            val v=RemoteViews(context.packageName,R.layout.jake_widget)
            v.setTextViewText(R.id.widget_inbox,"Inbox held during Work Focus")
            manager.partiallyUpdateAppWidget(id,v)
        }
        attentionIds(context).forEach{id->
            val v=RemoteViews(context.packageName,R.layout.jake_attention_widget)
            v.setTextViewText(R.id.attention_mail,"Email held during Work Focus")
            v.setTextViewText(R.id.attention_followups,"Follow-ups held during Work Focus")
            manager.partiallyUpdateAppWidget(id,v)
        }
    }
    internal fun render(context: Context, day: DayResponse?, home: HomeResponse?, status: String, inbox: InboxSnapshot? = null, previews: Boolean = false, brief: PersonalBrief? = null) {
        val held=FocusController.isActive(context)
        val manager = AppWidgetManager.getInstance(context)
        val open = PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val openInbox = PendingIntent.getActivity(context, 2, Intent(context, MainActivity::class.java).putExtra("open_inbox", true),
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
            val summary = inbox?.accounts?.groupBy { it.source }?.map { (source, accounts) ->
                val label = if (source == "gmail") "Gmail" else "Tuku"
                if (accounts.all { it.status == "connected" && it.unreadCount != null })
                    label + " " + accounts.sumOf { it.unreadCount ?: 0 }
                else label + " —"
            }?.joinToString(" · ")
            views.setTextViewText(R.id.widget_inbox, if(held) "Inbox held during Work Focus" else summary?.takeIf { it.isNotBlank() } ?: "Inbox: unavailable")
            views.setOnClickPendingIntent(R.id.widget_inbox, openInbox)
            val recent = if (!held && previews && h >= 260) inbox?.messages.orEmpty().take(if (h >= 300) 2 else 1) else emptyList()
            listOf(R.id.widget_email_1, R.id.widget_email_2).forEachIndexed { i, view ->
                val m = recent.getOrNull(i)
                views.setTextViewText(view, m?.let { it.sender + " · " + it.subject }.orEmpty())
                views.setViewVisibility(view, if (m == null) View.GONE else View.VISIBLE)
                views.setOnClickPendingIntent(view, openInbox)
            }
            manager.updateAppWidget(id, views)
        }
        attentionIds(context).forEach { id ->
            val views = RemoteViews(context.packageName,R.layout.jake_attention_widget)
            val openBrief = PendingIntent.getActivity(context, 3, Intent(context,MainActivity::class.java).putExtra("jake_route","brief"),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
            views.setOnClickPendingIntent(R.id.attention_open,openBrief)
            views.setOnClickPendingIntent(R.id.attention_refresh,refresh)
            views.setTextViewText(R.id.attention_status,status)
            views.setTextViewText(R.id.attention_work,home?.let { "Overdue tasks: "+it.work.overdue+" · Estate: "+it.commandSummary.count } ?: "Work: unavailable")
            val count=inbox?.messages?.count{it.needsReview}
            val mailText=if(count==null) "Email: unavailable" else "Email review: "+count+if(brief?.coverage?.inbox==true) " recent" else " (partial)"
            views.setTextViewText(R.id.attention_mail,if(held)"Email held during Work Focus" else mailText)
            views.setTextViewText(R.id.attention_calendar,brief?.calendar?.let{"Potential conflicts: "+it.conflictCount} ?: "Calendar: unavailable")
            views.setTextViewText(R.id.attention_followups,if(held)"Follow-ups held during Work Focus" else brief?.followups?.let{"Tracked follow-ups: "+it.size+if(it.size>=100)"+" else ""} ?: "Follow-ups: unavailable")
            manager.updateAppWidget(id,views)
        }
    }
}

class JakeWidgetWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    companion object { private val workerLock = Mutex() }
    private suspend fun <T> safe(block: suspend () -> T): T? = try { block() }
        catch (e: CancellationException) { throw e } catch (e: Exception) { null }

    override suspend fun doWork(): Result = workerLock.withLock {
        val context = applicationContext
        val repo = safe { JakeRepository(context) } ?: return@withLock Result.failure()
        val generation = synchronized(SessionStore::class.java) {
            if (!repo.session.isSignedIn()) {
                JakeWidget.render(context, null, null, "Sign in to JakeOS")
                null
            } else repo.session.generation
        } ?: return@withLock Result.success()
        FocusController.reconcile(context)
        JakeFocusWidget.render(context)
        val brief = if(FocusController.isActive(context)) null else safe { repo.brief() }
        val day = brief?.day ?: if(brief==null) safe { repo.widgetDay() } else null
        val home = brief?.home ?: if(brief==null) safe { repo.widgetHome() } else null
        val inbox = brief?.inbox ?: if(brief==null && !FocusController.isActive(context)) safe { repo.inbox() } else null
        val status = when {
            day == null && home == null -> "Unavailable · Open JakeOS"
            day == null || home == null -> "Partial data · Refresh"
            FocusController.isActive(context) -> "Work Focus active"
            inbox == null || brief?.coverage?.inbox != true -> "Email coverage incomplete"
            else -> "Updated " + DateTimeFormatter.ofPattern("HH:mm").withZone(ZoneId.of("Africa/Kampala")).format(Instant.now())
        }
        synchronized(SessionStore::class.java) {
            if (repo.session.isSignedIn() && repo.session.generation == generation) {
                JakeWidget.render(context, day, home, status, inbox, repo.session.showInboxPreviews, brief)
            } else if (!repo.session.isSignedIn()) {
                JakeWidget.render(context, null, null, "Sign in to JakeOS")
            }
        }
        Result.success()
    }
}
