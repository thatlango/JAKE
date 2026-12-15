package org.tukutuku.jakeos.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.widget.RemoteViews
import org.tukutuku.jakeos.MainActivity
import org.tukutuku.jakeos.R

class JakeAttentionProvider : AppWidgetProvider() {
    override fun onUpdate(context:Context,manager:AppWidgetManager,ids:IntArray) = JakeWidget.schedule(context)
    override fun onAppWidgetOptionsChanged(context:Context,manager:AppWidgetManager,id:Int,options:Bundle) = JakeWidget.schedule(context)
    override fun onDisabled(context:Context) = JakeWidget.stopIfUnused(context)
}
class JakeQuickCaptureProvider : AppWidgetProvider() {
    override fun onUpdate(context:Context,manager:AppWidgetManager,ids:IntArray) {
        fun open(route:String,code:Int) = PendingIntent.getActivity(context,code,
            Intent(context,MainActivity::class.java).putExtra("jake_route",route),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        ids.forEach { id ->
            val views=RemoteViews(context.packageName,R.layout.jake_capture_widget)
            views.setOnClickPendingIntent(R.id.capture_task,open("capture",10))
            views.setOnClickPendingIntent(R.id.capture_schedule,open("schedule/new",11))
            views.setOnClickPendingIntent(R.id.capture_brief,open("brief",12))
            manager.updateAppWidget(id,views)
        }
    }
}
