package org.tukutuku.jakeos.focus

import android.app.AlarmManager
import android.app.AutomaticZenRule
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.service.notification.Condition
import android.service.notification.ZenPolicy
import androidx.annotation.RequiresApi
import androidx.work.*
import org.json.JSONArray
import org.json.JSONObject
import org.tukutuku.jakeos.MainActivity
import org.tukutuku.jakeos.data.SessionStore
import org.tukutuku.jakeos.widget.JakeFocusWidget
import org.tukutuku.jakeos.widget.JakeWidget
import java.util.UUID
import java.util.concurrent.TimeUnit

data class FocusState(
    val id:String, val owner:String, val profile:FocusProfile, val taskId:String?,
    val taskTitle:String?, val startWall:Long, val startElapsed:Long,
    val endWall:Long, val endElapsed:Long, val ruleId:String?,
    val silenceRequested:Boolean, val starredCalls:Boolean
)
data class FocusHistory(val profile:String,val startedAt:Long,val minutes:Int,val outcome:String)
data class FocusResult(val success:Boolean,val message:String)

object FocusController {
    private const val PREFS="jakeos_focus"
    private const val ACTIVE="active"
    private const val CLEANUP="cleanup"
    private const val PREFIX="condition://org.tukutuku.jakeos/focus/"
    private const val EXPIRY="org.tukutuku.jakeos.focus.EXPIRE"
    private const val WORK="jake-focus-expiry"
    private val lock=Any()
    private fun prefs(c:Context)=c.getSharedPreferences(PREFS,Context.MODE_PRIVATE)
    private fun nm(c:Context)=c.getSystemService(NotificationManager::class.java)
    private fun alarm(c:Context)=c.getSystemService(AlarmManager::class.java)
    private fun conditionUri(id:String)=Uri.parse(PREFIX+id)
    private fun session(c:Context)=runCatching { SessionStore(c) }.getOrNull()
    private fun save(c:Context,s:FocusState):Boolean=prefs(c).edit().putString(ACTIVE,JSONObject().apply{
        put("id",s.id);put("owner",s.owner);put("profile",s.profile.name)
        put("taskId",s.taskId?:JSONObject.NULL);put("taskTitle",s.taskTitle?:JSONObject.NULL)
        put("startWall",s.startWall);put("startElapsed",s.startElapsed)
        put("endWall",s.endWall);put("endElapsed",s.endElapsed)
        put("ruleId",s.ruleId?:JSONObject.NULL);put("silence",s.silenceRequested);put("starredCalls",s.starredCalls)
    }.toString()).commit()
    private fun raw(c:Context):FocusState?=runCatching{
        val j=JSONObject(prefs(c).getString(ACTIVE,null)?:return null)
        fun optional(key:String)=if(j.isNull(key))null else j.getString(key)
        FocusState(j.getString("id"),j.getString("owner"),FocusProfile.valueOf(j.getString("profile")),
            optional("taskId"),optional("taskTitle"),j.getLong("startWall"),j.getLong("startElapsed"),
            j.getLong("endWall"),j.getLong("endElapsed"),optional("ruleId"),j.getBoolean("silence"),j.optBoolean("starredCalls"))
    }.getOrNull()
    fun remaining(s:FocusState)=FocusPolicy.remainingMillis(s.endElapsed,s.endWall,SystemClock.elapsedRealtime(),System.currentTimeMillis())
    fun current(c:Context):FocusState?=synchronized(lock){
        val s=raw(c)?:return@synchronized null
        val owner=session(c)?.takeIf{it.isSignedIn()}?.coreUserId
        if(owner==null||owner!=s.owner||remaining(s)<=0||SystemClock.elapsedRealtime()<s.startElapsed)null else s
    }
    fun isActive(c:Context)=current(c)!=null
    fun hasPolicyAccess(c:Context)=nm(c).isNotificationPolicyAccessGranted
    fun exactAlarmAvailable(c:Context)=Build.VERSION.SDK_INT<31||alarm(c).canScheduleExactAlarms()
    fun cleanupPending(c:Context)=prefs(c).getBoolean(CLEANUP,false)
    fun ruleStatus(c:Context,s:FocusState?):String {
        if(s==null)return if(cleanupPending(c))"Release not confirmed — check Android Modes" else "Inactive"
        if(!s.silenceRequested)return "Timer only"
        if(Build.VERSION.SDK_INT<35||!hasPolicyAccess(c)||s.ruleId==null)return "Notification control unavailable"
        return runCatching {
            val manager=nm(c)
            val rule=manager.getAutomaticZenRule(s.ruleId)
            if(rule==null||!rule.isEnabled) "Rule disabled — check Android Modes"
            else if(manager.getAutomaticZenRuleState(s.ruleId)==Condition.STATE_TRUE&&
                manager.currentInterruptionFilter!=NotificationManager.INTERRUPTION_FILTER_ALL&&
                manager.currentInterruptionFilter!=NotificationManager.INTERRUPTION_FILTER_UNKNOWN)
                "JakeOS rule active"
            else "Rule not confirmed active — check Android Modes"
        }.getOrDefault("Notification control unavailable")
    }
    private fun expiryIntent(c:Context)=PendingIntent.getBroadcast(c,40,
        Intent(c,FocusExpiryReceiver::class.java).setAction(EXPIRY),PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    private fun schedule(c:Context,s:FocusState) {
        val delay=remaining(s).coerceAtLeast(1)
        WorkManager.getInstance(c).enqueueUniqueWork(WORK,ExistingWorkPolicy.REPLACE,
            OneTimeWorkRequestBuilder<FocusExpiryWorker>().setInitialDelay(delay,TimeUnit.MILLISECONDS).build())
        if(s.silenceRequested){
            if(!exactAlarmAvailable(c))throw IllegalStateException("Exact alarm access required")
            alarm(c).setExactAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP,s.endElapsed,expiryIntent(c))
        }
    }
    private fun cancelExact(c:Context){runCatching{alarm(c).cancel(expiryIntent(c))}}
    private fun releaseOwned(c:Context):Boolean{
        if(Build.VERSION.SDK_INT<35)return true
        val manager=nm(c)
        if(!manager.isNotificationPolicyAccessGranted)return false
        return runCatching{
            // Rules are owned by this package and use a unique JakeOS condition namespace.
            manager.automaticZenRules.filterValues{it.conditionId.toString().startsWith(PREFIX)}.forEach{(id,rule)->
                manager.setAutomaticZenRuleState(id,Condition(rule.conditionId,"Focus ended",Condition.STATE_FALSE))
                manager.removeAutomaticZenRule(id)
            }
            manager.automaticZenRules.values.none{it.conditionId.toString().startsWith(PREFIX)}
        }.getOrDefault(false)
    }
    @RequiresApi(35)
    private fun createRule(c:Context,s:FocusState):String {
        check(Build.VERSION.SDK_INT>=35)
        val policy=ZenPolicy.Builder()
            .allowCalls(if(s.starredCalls)ZenPolicy.PEOPLE_TYPE_STARRED else ZenPolicy.PEOPLE_TYPE_ANYONE)
            .allowRepeatCallers(true).allowAlarms(true)
            .allowMessages(ZenPolicy.PEOPLE_TYPE_NONE).allowConversations(ZenPolicy.CONVERSATION_SENDERS_NONE)
            .allowReminders(false).allowEvents(false).allowMedia(false).allowSystem(true)
            .hideAllVisualEffects().build()
        val rule=AutomaticZenRule.Builder("JakeOS Work Focus",conditionUri(s.id))
            .setConfigurationActivity(ComponentName(c,MainActivity::class.java))
            .setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_PRIORITY)
            .setZenPolicy(policy).setEnabled(true).build()
        return nm(c).addAutomaticZenRule(rule)
    }
    fun start(c:Context,profile:FocusProfile,minutes:Int,taskId:String?,taskTitle:String?,silence:Boolean,starredCalls:Boolean):FocusResult=synchronized(lock){
        val account=session(c)
        val owner=account?.coreUserId
        if(owner.isNullOrBlank()||account?.isSignedIn()!=true)return@synchronized FocusResult(false,"Sign in first.")
        if(!FocusPolicy.validMinutes(minutes))return@synchronized FocusResult(false,"Use 5–240 minutes.")
        if(raw(c)!=null)return@synchronized FocusResult(false,"End the existing session first.")
        if(cleanupPending(c))return@synchronized FocusResult(false,"Resolve the previous notification rule in Android Modes first.")
        if(silence&&(Build.VERSION.SDK_INT<35||!hasPolicyAccess(c)||!exactAlarmAvailable(c)))
            return@synchronized FocusResult(false,"Android 15+, Do Not Disturb access and exact alarm access are required. Or use timer only.")
        val wall=System.currentTimeMillis();val elapsed=SystemClock.elapsedRealtime()
        var s=FocusState(UUID.randomUUID().toString(),owner,profile,taskId?.take(160),taskTitle?.take(240),
            wall,elapsed,wall+minutes*60000L,elapsed+minutes*60000L,null,silence,starredCalls)
        try {
            check(save(c,s))
            // Establish expiry before activating any OS rule.
            schedule(c,s)
            if(silence){
                check(Build.VERSION.SDK_INT>=35)
                s=s.copy(ruleId=createRule(c,s))
                check(save(c,s))
                nm(c).setAutomaticZenRuleState(s.ruleId!!,Condition(conditionUri(s.id),"Work Focus",Condition.STATE_TRUE))
            }
            JakeWidget.deferEmail(c)
            JakeFocusWidget.render(c)
            FocusResult(true,if(silence)"Focus started. Check notification rule status." else "Timer started. System notifications are unchanged.")
        } catch(e:Exception){
            val released=!silence||releaseOwned(c)
            prefs(c).edit().remove(ACTIVE).putBoolean(CLEANUP,!released).commit()
            cancelExact(c)
            if(released){
            WorkManager.getInstance(c).cancelUniqueWork(WORK)
            WorkManager.getInstance(c).cancelUniqueWork(WORK+"-cleanup")
        }
            JakeFocusWidget.render(c)
            FocusResult(false,if(released)"Focus could not start." else "Check Android Modes: rule release not confirmed.")
        }
    }
    private fun record(c:Context,s:FocusState,outcome:String){
        val key="history_"+s.owner
        val old=runCatching{JSONArray(prefs(c).getString(key,"[]"))}.getOrDefault(JSONArray())
        val data=JSONArray().put(JSONObject().put("profile",s.profile.name).put("startedAt",s.startWall)
            .put("minutes",(FocusPolicy.focusedMillis(s.startElapsed,s.endElapsed,SystemClock.elapsedRealtime())/60000L).toInt())
            .put("outcome",outcome))
        for(i in 0 until minOf(old.length(),49))data.put(old.getJSONObject(i))
        prefs(c).edit().putString(key,data.toString()).commit()
    }
    fun history(c:Context):List<FocusHistory> = synchronized(lock){
        val owner=session(c)?.takeIf{it.isSignedIn()}?.coreUserId?:return@synchronized emptyList()
        runCatching{
            val a=JSONArray(prefs(c).getString("history_"+owner,"[]"))
            List(a.length()){i->val j=a.getJSONObject(i);FocusHistory(j.getString("profile"),j.getLong("startedAt"),j.getInt("minutes"),j.getString("outcome"))}
        }.getOrDefault(emptyList())
    }
    fun end(c:Context,outcome:String="ended"):FocusResult=synchronized(lock){
        val s=raw(c)
        val needsRelease=s?.silenceRequested==true||cleanupPending(c)
        val released=!needsRelease||releaseOwned(c)
        if(s!=null)runCatching{record(c,s,outcome)}
        prefs(c).edit().remove(ACTIVE).putBoolean(CLEANUP,!released).commit()
        cancelExact(c)
        if(released)WorkManager.getInstance(c).cancelUniqueWork(WORK)
        else WorkManager.getInstance(c).enqueueUniqueWork(WORK+"-cleanup",ExistingWorkPolicy.KEEP,
            OneTimeWorkRequestBuilder<FocusExpiryWorker>().setInitialDelay(1,TimeUnit.MINUTES).build())
        JakeFocusWidget.render(c)
        JakeWidget.schedule(c)
        FocusResult(released,if(released)"Focus ended." else "Focus ended in JakeOS. Turn off JakeOS Work Focus in Android Modes; rule release not confirmed.")
    }
    fun reconcile(c:Context,boot:Boolean=false):Boolean=synchronized(lock){
        val s=raw(c)
        if(s==null){
            if(cleanupPending(c))return@synchronized end(c,"cleanup").success
            return@synchronized true
        }
        val owner=session(c)?.takeIf{it.isSignedIn()}?.coreUserId
        if(boot||owner!=s.owner||SystemClock.elapsedRealtime()<s.startElapsed||remaining(s)<=0)
            return@synchronized end(c,if(boot)"reboot" else if(owner!=s.owner)"signed_out" else "elapsed").success
        if(s.silenceRequested&&(!hasPolicyAccess(c)||!exactAlarmAvailable(c)))return@synchronized end(c,"permission_changed").success
        true
    }
}
class FocusExpiryReceiver:BroadcastReceiver(){
    override fun onReceive(context:Context,intent:Intent){
        FocusController.reconcile(context, intent.action==Intent.ACTION_BOOT_COMPLETED)
    }
}
class FocusExpiryWorker(context:Context,params:WorkerParameters):CoroutineWorker(context,params){
    override suspend fun doWork():Result=if(FocusController.reconcile(applicationContext))Result.success() else Result.retry()
}
