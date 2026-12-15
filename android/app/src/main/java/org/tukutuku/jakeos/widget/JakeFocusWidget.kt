package org.tukutuku.jakeos.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.SystemClock
import android.view.View
import android.widget.RemoteViews
import org.tukutuku.jakeos.MainActivity
import org.tukutuku.jakeos.R
import org.tukutuku.jakeos.focus.FocusController

class JakeFocusProvider:AppWidgetProvider(){
    override fun onUpdate(context:Context,manager:AppWidgetManager,ids:IntArray){JakeFocusWidget.render(context)}
}
object JakeFocusWidget {
    fun render(c:Context){
        val manager=AppWidgetManager.getInstance(c)
        val state=FocusController.current(c)
        val open=PendingIntent.getActivity(c,41,Intent(c,MainActivity::class.java).putExtra("jake_route","focus"),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        manager.getAppWidgetIds(ComponentName(c,JakeFocusProvider::class.java)).forEach{id->
            val v=RemoteViews(c.packageName,R.layout.jake_focus_widget)
            v.setOnClickPendingIntent(R.id.focus_widget_open,open)
            v.setTextViewText(R.id.focus_widget_open,if(state==null)"Open Work Focus" else "Manage / end")
            v.setTextViewText(R.id.focus_widget_profile,state?.profile?.label?: "Work Focus")
            v.setTextViewText(R.id.focus_widget_status,if(state==null)FocusController.ruleStatus(c,null) else "Session active · Email held")
            v.setViewVisibility(R.id.focus_widget_timer,if(state==null)View.GONE else View.VISIBLE)
            v.setChronometerCountDown(R.id.focus_widget_timer,true)
            v.setChronometer(R.id.focus_widget_timer,SystemClock.elapsedRealtime()+(state?.let{FocusController.remaining(it)}?:0L),null,state!=null)
            manager.updateAppWidget(id,v)
        }
    }
}
