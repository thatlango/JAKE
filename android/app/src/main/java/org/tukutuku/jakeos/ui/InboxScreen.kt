package org.tukutuku.jakeos.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import org.tukutuku.jakeos.data.*
import kotlinx.coroutines.launch
import kotlinx.coroutines.CancellationException
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

@Composable
fun InboxScreen(repo: JakeRepository) {
    var data by remember { mutableStateOf<InboxSnapshot?>(null) }
    var filter by remember { mutableStateOf("All") }
    var previews by remember { mutableStateOf(repo.session.showInboxPreviews) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var confirm by remember { mutableStateOf<InboxMessage?>(null) }
    var taskMessage by remember { mutableStateOf<String?>(null) }
    var saving by remember { mutableStateOf(false) }
    var followupDays by remember { mutableStateOf(1) }
    val scope = rememberCoroutineScope()
    suspend fun refresh() {
        loading = true; error = null
        try { data = repo.inbox() }
        catch(e: CancellationException) { throw e }
        catch(e: Exception) { data = null; error = "Inbox unavailable or not connected." }
        finally { loading = false }
    }
    LaunchedEffect(Unit) { refresh() }
    val messages = data?.messages.orEmpty().filter {
        when(filter) {
            "Personal" -> it.source == "gmail"
            "Tuku" -> it.source == "tuku"
            "Unread" -> it.unread
            "Priority" -> it.priority
            "Review" -> it.needsReview
            "Deadlines" -> it.deadlineCandidate != null
            else -> true
        }
    }
    LazyColumn(modifier = Modifier.fillMaxSize().statusBarsPadding(), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        item {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text("Unified inbox", style = MaterialTheme.typography.headlineSmall)
                TextButton(onClick = { scope.launch { refresh() } }, enabled = !loading) { Text("Refresh") }
            }
            Text(data?.unreadCount?.let { "$it unread" } ?: "Combined unread count unavailable")
            data?.accounts.orEmpty().forEach { a ->
                Text((a.account ?: if(a.source=="gmail") "Gmail" else "Tuku Mail") + " · " + (a.unreadCount?.let { "$it unread" } ?: a.status.replace('_',' ')) + (a.transport?.let { " · "+if(it=="hostinger") "Hostinger" else "IMAP" } ?: ""), style=MaterialTheme.typography.bodySmall)
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text("Show subjects on home screen", modifier=Modifier.weight(1f))
                Switch(checked=previews, onCheckedChange={ previews=it; repo.setWidgetPreviews(it) })
            }
            Text("Off by default. Messages are visible to anyone who can see your home screen.", style=MaterialTheme.typography.bodySmall)
        }
        item {
            LazyRow(horizontalArrangement=Arrangement.spacedBy(6.dp)) {
                items(listOf("All","Personal","Tuku","Unread","Priority","Review","Deadlines")) { option ->
                    FilterChip(selected=filter==option,onClick={filter=option},label={Text(option)})
                }
            }
        }
        if(loading) item { LinearProgressIndicator(Modifier.fillMaxWidth()) }
        error?.let { item { Text(it,color=MaterialTheme.colorScheme.error) } }
        taskMessage?.let { item { Text(it) } }
        if(!loading && error==null && messages.isEmpty()) item { Text("No matching recent messages.") }
        items(messages,key={it.source+":"+it.account+":"+it.id}) { m ->
            Column(Modifier.fillMaxWidth().padding(vertical=8.dp)) {
                val time=runCatching { DateTimeFormatter.ofPattern("d MMM · HH:mm").withZone(ZoneId.of("Africa/Kampala")).format(Instant.parse(m.receivedAt)) }.getOrDefault("")
                Text(m.sender, fontWeight=if(m.unread) FontWeight.Bold else FontWeight.Normal, maxLines=1,overflow=TextOverflow.Ellipsis)
                Text(m.subject,maxLines=2,overflow=TextOverflow.Ellipsis)
                Text(m.account+" · "+time+if(m.priority) " · Priority" else "",style=MaterialTheme.typography.bodySmall)
                m.reviewReasons.forEach { Text(it,style=MaterialTheme.typography.bodySmall) }
                m.deadlineCandidate?.let { Text("Possible deadline: "+it+" · Verify in original email",style=MaterialTheme.typography.bodySmall) }
                TextButton(onClick={followupDays=1;confirm=m},enabled=!saving) { Text("Track follow-up") }
                HorizontalDivider()
            }
        }
    }
    confirm?.let { m ->
        AlertDialog(onDismissRequest={confirm=null},title={Text("Track private follow-up?")},text={Column { Text("Follow up: "+m.subject); Text("Due at 09:00 Kampala time in:"); Row { listOf(1,3,7).forEach { days -> FilterChip(selected=days==followupDays,onClick={followupDays=days},label={Text(days.toString()+"d")}) } } }},confirmButton={
            TextButton(enabled=!saving,onClick={
                confirm=null; saving=true
                scope.launch {
                    try {
                        repo.trackFollowup(FollowupRequest(m.source,m.account,m.id,m.subject,followupDays))
                        taskMessage="Follow-up saved or already tracked. See Brief."
                    } catch(e: CancellationException) { throw e }
                    catch(e: Exception) { taskMessage="Follow-up could not be saved. You can safely retry." }
                    finally { saving=false }
                }
            }){Text("Track")}
        },dismissButton={TextButton(onClick={confirm=null}){Text("Cancel")}})
    }
}
