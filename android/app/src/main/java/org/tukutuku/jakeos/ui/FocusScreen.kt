package org.tukutuku.jakeos.ui

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import org.tukutuku.jakeos.data.*
import org.tukutuku.jakeos.focus.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

@Composable
fun FocusHeldScreen(onFocus:()->Unit){
    Column(Modifier.fillMaxSize().statusBarsPadding().padding(20.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
        Text("Work Focus is active",style=MaterialTheme.typography.headlineSmall)
        Text("Email and the Daily Brief are held until your session ends. Your messages are not deleted.")
        Button(onClick=onFocus){Text("Manage / end focus")}
    }
}

@Composable
fun FocusScreen(repo:JakeRepository,onBack:()->Unit,onChanged:()->Unit){
    val c=LocalContext.current
    var profile by remember{mutableStateOf(FocusProfile.DEEP_WORK)}
    var minutes by remember{mutableStateOf("90")}
    var silence by remember{mutableStateOf(false)}
    var starred by remember{mutableStateOf(false)}
    var state by remember{mutableStateOf(FocusController.current(c))}
    var remaining by remember{mutableLongStateOf(state?.let{FocusController.remaining(it)}?:0L)}
    var policy by remember{mutableStateOf(FocusController.hasPolicyAccess(c))}
    var alarms by remember{mutableStateOf(FocusController.exactAlarmAvailable(c))}
    var rule by remember{mutableStateOf(FocusController.ruleStatus(c,state))}
    var cleanup by remember{mutableStateOf(FocusController.cleanupPending(c))}
    var tasks by remember{mutableStateOf<List<WorkItem>>(emptyList())}
    var selected by remember{mutableStateOf<WorkItem?>(null)}
    var history by remember{mutableStateOf(FocusController.history(c))}
    var message by remember{mutableStateOf<String?>(null)}
    var showEnd by remember{mutableStateOf(false)}
    fun update(){
        state=FocusController.current(c);remaining=state?.let{FocusController.remaining(it)}?:0L
        policy=FocusController.hasPolicyAccess(c);alarms=FocusController.exactAlarmAvailable(c)
        rule=FocusController.ruleStatus(c,state);cleanup=FocusController.cleanupPending(c)
        onChanged()
    }
    fun settings(action:String,uri:Uri?=null){
        try{c.startActivity(Intent(action).apply{if(uri!=null)data=uri})}
        catch(e:Exception){message="Open the relevant setting manually in Android Settings."}
    }
    LaunchedEffect(Unit){
        try{tasks=repo.today().takeIf{!it.stale}?.data?.tasks.orEmpty().take(7)}
        catch(e:CancellationException){throw e}catch(e:Exception){}
    }
    LaunchedEffect(Unit){
        while(true){
            val previous=state?.id
            if(state!=null&&FocusController.remaining(state!!)<=0)FocusController.reconcile(c)
            update()
            if(previous!=state?.id)history=FocusController.history(c)
            delay(1000)
        }
    }
    val active=state
    Column(Modifier.fillMaxSize().statusBarsPadding().verticalScroll(rememberScrollState()).padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
        TextButton(onClick=onBack){Text("Back")}
        Text("Work Focus",style=MaterialTheme.typography.headlineSmall)
        if(active!=null){
            Text(active.profile.label,style=MaterialTheme.typography.titleLarge)
            val seconds=(remaining+999)/1000
            Text(String.format(Locale.ROOT,"%02d:%02d:%02d",seconds/3600,(seconds%3600)/60,seconds%60),style=MaterialTheme.typography.displayMedium)
            active.taskTitle?.let{Text(it,style=MaterialTheme.typography.titleMedium)}
            Text(rule)
            Text("Email and Brief held in JakeOS. App and website restrictions require Android settings.")
            Button(onClick={showEnd=true},modifier=Modifier.fillMaxWidth()){Text("End focus")}
            TextButton(onClick={val r=FocusController.end(c,"emergency_exit");message=r.message;update();history=FocusController.history(c)}){Text("Immediate exit")}
        }else{
            if(cleanup){
                Text(rule,color=MaterialTheme.colorScheme.error)
                TextButton(onClick={settings(Settings.ACTION_ZEN_MODE_PRIORITY_SETTINGS)}){Text("Open Android Modes")}
                TextButton(onClick={message=FocusController.end(c,"cleanup").message;update()}){Text("Retry release")}
            }
            Text("Profile",style=MaterialTheme.typography.titleMedium)
            FocusProfile.entries.forEach{p->
                Row(verticalAlignment=Alignment.CenterVertically){
                    RadioButton(selected=profile==p,onClick={profile=p;minutes=p.defaultMinutes.toString()})
                    Text(p.label)
                }
            }
            Row(horizontalArrangement=Arrangement.spacedBy(6.dp)){
                FocusPolicy.presets.forEach{m->FilterChip(selected=minutes==m.toString(),onClick={minutes=m.toString()},label={Text(m.toString()+"m")})}
            }
            OutlinedTextField(value=minutes,onValueChange={minutes=it.filter(Char::isDigit).take(3)},label={Text("Minutes (5–240)")},singleLine=true,modifier=Modifier.fillMaxWidth())
            Text("Momentum task (optional)",style=MaterialTheme.typography.titleMedium)
            Row(verticalAlignment=Alignment.CenterVertically){RadioButton(selected=selected==null,onClick={selected=null});Text("No task")}
            tasks.forEach{task->Row(verticalAlignment=Alignment.CenterVertically){RadioButton(selected=selected?.id==task.id,onClick={selected=task});Text(task.title)}}
            HorizontalDivider()
            Row(verticalAlignment=Alignment.CenterVertically){
                Text("Silence routine notifications",Modifier.weight(1f));Switch(checked=silence,onCheckedChange={silence=it},enabled=Build.VERSION.SDK_INT>=35)
            }
            Text("Requires Android 15+, Do Not Disturb and exact alarm access. Timer only works without these permissions.",style=MaterialTheme.typography.bodySmall)
            if(silence){
                if(!policy)OutlinedButton(onClick={settings(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS)}){Text("Grant Do Not Disturb access")}
                if(!alarms&&Build.VERSION.SDK_INT>=31)OutlinedButton(onClick={settings(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,Uri.parse("package:"+c.packageName))}){Text("Allow timed release")}
                Row(verticalAlignment=Alignment.CenterVertically){Text("Only starred and repeat callers",Modifier.weight(1f));Switch(checked=starred,onCheckedChange={starred=it})}
                Text(if(starred)"Check starred contacts before starting. Alarms, repeat calls and system sounds are allowed by the JakeOS rule." else "All calls, alarms and system sounds allowed by the JakeOS rule. Other active modes may impose additional restrictions.",style=MaterialTheme.typography.bodySmall)
            }
            Button(enabled=!cleanup&&minutes.toIntOrNull()?.let{FocusPolicy.validMinutes(it)}==true&&(!silence||(policy&&alarms)),onClick={
                val r=FocusController.start(c,profile,minutes.toInt(),selected?.id,selected?.title,silence,starred)
                message=r.message;update()
            },modifier=Modifier.fillMaxWidth()){Text("Start focus")}
        }
        message?.let{Text(it)}
        HorizontalDivider()
        Text("Distraction controls",style=MaterialTheme.typography.titleMedium)
        Text("Configure Digital Wellbeing > Focus mode to pause selected apps. Use Android app pinning for single-app work. Website blocking is not enforced by JakeOS in this release.")
        OutlinedButton(onClick={settings(Settings.ACTION_SETTINGS)}){Text("Open Android settings")}
        Text("Recent sessions",style=MaterialTheme.typography.titleMedium)
        if(history.isEmpty())Text("No recorded sessions.")
        history.take(10).forEach{h->
            val date=runCatching{DateTimeFormatter.ofPattern("d MMM HH:mm").withZone(ZoneId.systemDefault()).format(Instant.ofEpochMilli(h.startedAt))}.getOrDefault("")
            Text(h.profile.replace('_',' ')+" · "+h.minutes+" min · "+h.outcome.replace('_',' '),style=MaterialTheme.typography.bodyMedium)
            Text(date,style=MaterialTheme.typography.bodySmall)
        }
    }
    if(showEnd)AlertDialog(onDismissRequest={showEnd=false},title={Text("End Work Focus?")},text={Text("JakeOS will release its own notification rule and resume inbox access.")},
        confirmButton={TextButton(onClick={showEnd=false;message=FocusController.end(c).message;update();history=FocusController.history(c)}){Text("End")}},
        dismissButton={TextButton(onClick={showEnd=false}){Text("Continue focus")}})
}
