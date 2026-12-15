package org.tukutuku.jakeos.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.tukutuku.jakeos.data.*
import kotlinx.coroutines.launch
import kotlinx.coroutines.CancellationException
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

private fun briefTime(value: String?): String = runCatching {
    DateTimeFormatter.ofPattern("d MMM · HH:mm").withZone(ZoneId.of("Africa/Kampala")).format(Instant.parse(value))
}.getOrDefault("Time unavailable")

@Composable
fun BriefScreen(repo: JakeRepository, onBack: () -> Unit, onInbox: () -> Unit) {
    var brief by remember { mutableStateOf<PersonalBrief?>(null) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var completing by remember { mutableStateOf<String?>(null) }
    var actionError by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    suspend fun refresh() {
        loading=true; error=null
        try { brief=repo.brief() }
        catch(e: CancellationException){throw e}
        catch(e: Exception){brief=null;error="Brief unavailable."}
        finally {loading=false}
    }
    LaunchedEffect(Unit){refresh()}
    val b=brief
    LazyColumn(Modifier.fillMaxSize().statusBarsPadding(),contentPadding=PaddingValues(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
        item {
            Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween){
                TextButton(onClick=onBack){Text("Back")}
                TextButton(onClick={scope.launch{refresh()}},enabled=!loading){Text("Refresh")}
            }
            Text("Daily brief",style=MaterialTheme.typography.headlineSmall)
            b?.let{Text("Updated "+briefTime(it.generatedAt),style=MaterialTheme.typography.bodySmall)}
            if(loading)LinearProgressIndicator(Modifier.fillMaxWidth())
            error?.let{Text(it,color=MaterialTheme.colorScheme.error)}
        }
        if(b!=null){
            item {
                Text("Priorities",style=MaterialTheme.typography.titleMedium)
                if(!b.coverage.home)Text("Work information unavailable.")
                else b.home?.nextWork.orEmpty().take(3).forEach{Text(it.title)}
                Text("Estate attention: "+(b.home?.commandSummary?.count?.toString()?:"Unavailable"))
                Text("Overdue tasks: "+(b.home?.work?.overdue?.toString()?:"Unavailable"))
            }
            item {
                HorizontalDivider()
                Text("Calendar",style=MaterialTheme.typography.titleMedium)
                b.day?.upNext?.let{Text("Next: "+it.title+" · "+briefTime(it.startsAt))}
                val c=b.calendar
                if(c==null)Text("Calendar analysis unavailable.")
                else {
                    Text("Remaining free time: "+c.freeMinutes+" min in slots of at least 15 min")
                    Text("Potential conflicts: "+c.conflictCount)
                    c.conflicts.take(5).forEach{Text(it.first+" / "+it.second+" · "+briefTime(it.startsAt))}
                    c.freeSlots.take(5).forEach{Text(briefTime(it.startsAt)+" – "+briefTime(it.endsAt))}
                    Text("Timed JakeOS commitments only. Planning blocks excluded; verify external calendar.",style=MaterialTheme.typography.bodySmall)
                }
            }
            item {
                HorizontalDivider()
                Text("Email review",style=MaterialTheme.typography.titleMedium)
                if(!b.coverage.inbox)Text("Email coverage incomplete.")
                Text("Unread: "+(b.inbox?.unreadCount?.toString()?:"Unavailable"))
                val review=b.inbox?.messages.orEmpty().filter{it.needsReview}
                Text(review.size.toString()+" recent messages suggested for review")
                review.take(5).forEach{m->Text(m.subject);Text(m.reviewReasons.joinToString(" · "),style=MaterialTheme.typography.bodySmall)}
                TextButton(onClick=onInbox){Text("Open inbox")}
            }
            item {
                HorizontalDivider()
                Text("Possible deadlines",style=MaterialTheme.typography.titleMedium)
                val deadlines=b.inbox?.messages.orEmpty().filter{it.deadlineCandidate!=null}.sortedBy{it.deadlineCandidate}
                if(deadlines.isEmpty())Text("No explicit date candidates in available subjects.")
                deadlines.take(10).forEach{Text(it.deadlineCandidate+" · "+it.subject)}
                Text("Subject-based suggestions. Check the original email before acting.",style=MaterialTheme.typography.bodySmall)
            }
            item {
                HorizontalDivider()
                Text("Tracked follow-ups",style=MaterialTheme.typography.titleMedium)
                if(b.followups==null)Text("Follow-up tracker unavailable.")
                else if(b.followups.isEmpty())Text("No open tracked follow-ups.")
            }
            items(b.followups.orEmpty(),key={it.id}){task->
                Text(task.title)
                Text("Due "+briefTime(task.dueAt),style=MaterialTheme.typography.bodySmall)
                TextButton(enabled=completing==null&&!loading,onClick={
                    completing=task.id; actionError=null
                    scope.launch {
                        try {
                            repo.completeFollowup(task.id)
                            brief=brief?.copy(followups=brief?.followups.orEmpty().filter{it.id!=task.id})
                        }catch(e:CancellationException){throw e}
                        catch(e:Exception){actionError="Completion not confirmed. You can safely retry."}
                        finally{completing=null}
                    }
                }){Text("Mark complete")}
            }
            item {
                actionError?.let{Text(it,color=MaterialTheme.colorScheme.error)}
                Text("Private tracking. Does not detect sent replies or deliver notifications.",style=MaterialTheme.typography.bodySmall)
            }
        }
    }
}

@Composable
fun QuickCaptureScreen(repo: JakeRepository,onBack:()->Unit,onSchedule:()->Unit){
    var title by remember{mutableStateOf("")}
    var note by remember{mutableStateOf("")}
    var kind by remember{mutableStateOf("Task")}
    var saving by remember{mutableStateOf(false)}
    var message by remember{mutableStateOf<String?>(null)}
    val scope=rememberCoroutineScope()
    Column(Modifier.fillMaxSize().statusBarsPadding().padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
        TextButton(onClick=onBack){Text("Back")}
        Text("Quick capture",style=MaterialTheme.typography.headlineSmall)
        Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
            listOf("Task","Note").forEach{type->FilterChip(selected=kind==type,onClick={kind=type},label={Text(type)})}
            TextButton(onClick=onSchedule){Text("Event / reminder")}
        }
        if(kind=="Note")Text("Notes are saved in the Work inbox as tagged capture items.",style=MaterialTheme.typography.bodySmall)
        OutlinedTextField(value=title,onValueChange={title=it.take(240)},label={Text("Title")},modifier=Modifier.fillMaxWidth())
        OutlinedTextField(value=note,onValueChange={note=it.take(4000)},label={Text("Details")},modifier=Modifier.fillMaxWidth(),minLines=3)
        Button(enabled=title.isNotBlank()&&!saving,onClick={
            saving=true;message=null
            scope.launch{
                try{
                    repo.createTask(TaskCreateRequest(title=title.trim(),description=note, tags=listOf(if(kind=="Note")"quick-note" else "quick-capture")))
                    title="";note="";message="Saved to Work inbox."
                }catch(e:CancellationException){throw e}
                catch(e:Exception){message="Save not confirmed. Check Work before retrying."}
                finally{saving=false}
            }
        }){Text(if(saving)"Saving…" else "Save")}
        message?.let{Text(it)}
    }
}
