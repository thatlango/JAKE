package org.tukutuku.jakeos.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Apps
import androidx.compose.material.icons.outlined.ArrowBack
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Checklist
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.Logout
import androidx.compose.material.icons.outlined.MailOutline
import androidx.compose.material.icons.outlined.MonitorHeart
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Send
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.SmallFloatingActionButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import org.tukutuku.jakeos.focus.FocusController
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import java.text.NumberFormat
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import org.tukutuku.jakeos.data.AiHistory
import org.tukutuku.jakeos.data.AttentionCard
import org.tukutuku.jakeos.data.DayActivity
import org.tukutuku.jakeos.data.DayResponse
import org.tukutuku.jakeos.data.EstateProduct
import org.tukutuku.jakeos.data.EstateTelemetry
import org.tukutuku.jakeos.data.HomeResponse
import org.tukutuku.jakeos.data.JakeRepository
import org.tukutuku.jakeos.data.Loaded
import org.tukutuku.jakeos.data.ProductResponse
import org.tukutuku.jakeos.data.ProjectListResponse
import org.tukutuku.jakeos.data.ScheduleItemRequest
import org.tukutuku.jakeos.data.ServiceStatus
import org.tukutuku.jakeos.data.TodayResponse
import org.tukutuku.jakeos.data.WatchResponse
import org.tukutuku.jakeos.data.WorkItem

private val Kampala = ZoneId.of("Africa/Kampala")
private val TimeFormat = DateTimeFormatter.ofPattern("HH:mm")
private val DateFormat = DateTimeFormatter.ofPattern("EEE, d MMM")

data class ChatMessage(val role: String, val content: String)

class JakeViewModel(private val repo: JakeRepository) : ViewModel() {
    private val _signedIn = MutableStateFlow(repo.session.isSignedIn())
    val signedIn = _signedIn.asStateFlow()
    private val _busy = MutableStateFlow(false)
    val busy = _busy.asStateFlow()
    private val _message = MutableStateFlow<String?>(null)
    val message = _message.asStateFlow()
    private val _day = MutableStateFlow<Loaded<DayResponse>?>(null)
    val day = _day.asStateFlow()
    private val _home = MutableStateFlow<Loaded<HomeResponse>?>(null)
    val home = _home.asStateFlow()
    private val _today = MutableStateFlow<Loaded<TodayResponse>?>(null)
    val today = _today.asStateFlow()
    private val _projects = MutableStateFlow<Loaded<ProjectListResponse>?>(null)
    val projects = _projects.asStateFlow()
    private val _estate = MutableStateFlow<Loaded<org.tukutuku.jakeos.data.EstateResponse>?>(null)
    val estate = _estate.asStateFlow()
    private val _product = MutableStateFlow<Loaded<ProductResponse>?>(null)
    val product = _product.asStateFlow()
    private val _watch = MutableStateFlow<Loaded<WatchResponse>?>(null)
    val watch = _watch.asStateFlow()
    private val _chat = MutableStateFlow<List<ChatMessage>>(emptyList())
    val chat = _chat.asStateFlow()
    private val _aiError = MutableStateFlow<String?>(null)
    val aiError = _aiError.asStateFlow()
    private var retryPrompt: String? = null
    private val _scheduleSaving = MutableStateFlow(false)
    val scheduleSaving = _scheduleSaving.asStateFlow()
    private val _scheduleError = MutableStateFlow<String?>(null)
    val scheduleError = _scheduleError.asStateFlow()

    init { if (_signedIn.value) refreshAll() }

    fun login(email: String, password: String) = viewModelScope.launch {
        _busy.value = true
        runCatching { repo.login(email, password) }
            .onSuccess { _signedIn.value = true; _message.value = null; refreshAll() }
            .onFailure { _message.value = it.message ?: "Sign-in failed" }
        _busy.value = false
    }

    fun logout() {
        repo.logout()
        _signedIn.value = false
        _day.value = null; _home.value = null; _today.value = null; _projects.value = null; _estate.value = null; _watch.value = null
    }

    fun refreshAll() = viewModelScope.launch {
        _day.value = repo.day()
        _home.value = repo.home()
        _today.value = repo.today()
        _projects.value = repo.projects()
        _estate.value = repo.estate()
        _watch.value = repo.watch()
    }
    fun refreshHome() = viewModelScope.launch { _day.value = repo.day(); _home.value = repo.home() }
    fun refreshDay() = viewModelScope.launch { _day.value = repo.day() }
    fun refreshWork() = viewModelScope.launch { _day.value = repo.day(); _today.value = repo.today(); _projects.value = repo.projects() }
    fun refreshEstate(force: Boolean = false) = viewModelScope.launch { _estate.value = repo.estate(force) }
    fun refreshWatch() = viewModelScope.launch { _watch.value = repo.watch() }
    fun loadProduct(code: String, force: Boolean = false) = viewModelScope.launch { _product.value = repo.product(code, force) }

    fun complete(task: WorkItem) = completeTaskId(task.id)

    fun completeTaskId(id: String) = viewModelScope.launch {
        runCatching { repo.completeTask(id) }
            .onSuccess { refreshWork(); refreshHome(); refreshDay() }
            .onFailure { _message.value = it.message ?: "Task could not be completed" }
    }

    fun askJake(text: String) {
        val clean = text.trim()
        if (clean.isEmpty()) return
        askJakeInternal(clean, appendUser = true)
    }

    fun retryJake() {
        retryPrompt?.let { askJakeInternal(it, appendUser = false) }
    }

    private fun askJakeInternal(clean: String, appendUser: Boolean) = viewModelScope.launch {
        val existing = _chat.value
        if (appendUser) _chat.value = existing + ChatMessage("user", clean)
        _aiError.value = null
        _busy.value = true
        runCatching {
            repo.askJake(clean, existing.takeLast(8).map { AiHistory(it.role, it.content) })
        }.onSuccess { reply ->
            _chat.value = _chat.value + ChatMessage("assistant", reply.reply)
            retryPrompt = null
            if (reply.actions.any { it.status == "executed" }) { refreshWork(); refreshHome() }
        }.onFailure {
            retryPrompt = clean
            _aiError.value = "Jake could not answer: ${it.message ?: "request failed"}"
        }
        _busy.value = false
    }

    fun clearScheduleError() { _scheduleError.value = null }

    fun addScheduleItem(request: ScheduleItemRequest, onSaved: () -> Unit) = viewModelScope.launch {
        _scheduleSaving.value = true
        _scheduleError.value = null
        runCatching { repo.createScheduleItem(request) }
            .onSuccess {
                refreshHome()
                refreshWork()
                onSaved()
            }
            .onFailure { _scheduleError.value = it.message ?: "Schedule item could not be saved" }
        _scheduleSaving.value = false
    }
}

@Suppress("UNCHECKED_CAST")
private fun factory(repo: JakeRepository) = object : ViewModelProvider.Factory {
    override fun <T : ViewModel> create(modelClass: Class<T>): T = JakeViewModel(repo) as T
}

private data class NavItem(val route: String, val label: String, val icon: ImageVector)
private val navItems = listOf(
    NavItem("home", "Home", Icons.Outlined.Home),
    NavItem("work", "Work", Icons.Outlined.Checklist),
    NavItem("inbox", "Inbox", Icons.Outlined.MailOutline),
    NavItem("estate", "Estate", Icons.Outlined.Apps),
    NavItem("watch", "Watch", Icons.Outlined.MonitorHeart)
)

@Composable
fun JakeApp(repo: JakeRepository, initialRoute: String = "home") {
    val vm: JakeViewModel = viewModel(factory = factory(repo))
    val signedIn by vm.signedIn.collectAsState()
    val busy by vm.busy.collectAsState()
    val message by vm.message.collectAsState()
    if (!signedIn) {
        LoginScreen(busy, message, vm::login)
        return
    }

    val focusContext=LocalContext.current.applicationContext
    var focusActive by remember { mutableStateOf(FocusController.isActive(focusContext)) }
    LaunchedEffect(Unit) {
        while (true) {
            val active=FocusController.isActive(focusContext)
            if(focusActive&&!active)FocusController.reconcile(focusContext)
            focusActive=active
            delay(1000)
        }
    }
    val nav = rememberNavController()
    LaunchedEffect(nav, initialRoute) { if (initialRoute != "home") nav.navigate(initialRoute) { launchSingleTop = true } }
    val entry by nav.currentBackStackEntryAsState()
    val route = entry?.destination?.route.orEmpty()
    val showBottom = route in navItems.map { it.route }

    Scaffold(
        modifier = Modifier.fillMaxSize(),
        containerColor = JakeCanvas,
        bottomBar = { if (showBottom) BottomNav(nav) },
        floatingActionButton = {
            if (showBottom) Column(
                horizontalAlignment = Alignment.End,
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                SmallFloatingActionButton(onClick = { nav.navigate("focus") }, containerColor = Color.White, contentColor = JakePurple) { Text("Focus", style=MaterialTheme.typography.labelMedium) }
                SmallFloatingActionButton(onClick = { nav.navigate("brief") }, containerColor = Color.White, contentColor = JakePurple) { Icon(Icons.Outlined.Checklist, "Daily brief") }
                SmallFloatingActionButton(onClick = { nav.navigate("capture") }, containerColor = Color.White, contentColor = JakePurple) { Text("+", style=MaterialTheme.typography.titleLarge) }
                SmallFloatingActionButton(
                    onClick = { nav.navigate("schedule/new") },
                    containerColor = Color.White,
                    contentColor = JakePurple
                ) { Icon(Icons.Outlined.CalendarMonth, "Add to schedule") }
                FloatingActionButton(
                    onClick = { nav.navigate("ai") },
                    content = { Icon(Icons.Outlined.AutoAwesome, "Open Jake AI") },
                    containerColor = JakePurple,
                    contentColor = Color.White
                )
            }
        }
    ) { padding ->
        NavHost(navController = nav, startDestination = "home", modifier = Modifier.padding(padding)) {
            composable("home") { HomeScreen(vm, onLogout = vm::logout) }
            composable("work") { WorkScreen(vm) }
            composable("inbox") { if(focusActive) FocusHeldScreen { nav.navigate("focus") } else InboxScreen(repo) }
            composable("focus") { FocusScreen(repo,onBack={nav.popBackStack()},onChanged={focusActive=FocusController.isActive(focusContext)}) }
            composable("brief") { if(focusActive) FocusHeldScreen { nav.navigate("focus") } else BriefScreen(repo, onBack={nav.popBackStack()}, onInbox={nav.navigate("inbox")}) }
            composable("capture") { QuickCaptureScreen(repo, onBack={nav.popBackStack()}, onSchedule={nav.navigate("schedule/new")}) }
            composable("estate") { EstateScreen(vm) { nav.navigate("estate/${it}") } }
            composable("estate/{code}") { back -> ProductScreen(vm, nav, back.arguments?.getString("code").orEmpty()) }
            composable("watch") { WatchScreen(vm) }
            composable("ai") { AiScreen(vm, nav, busy) }
            composable("schedule/new") { ScheduleItemScreen(vm, nav) }
        }
    }
}

@Composable
private fun BottomNav(nav: NavHostController) {
    val entry by nav.currentBackStackEntryAsState()
    val route = entry?.destination?.route
    NavigationBar(containerColor = Color.White, modifier = Modifier.navigationBarsPadding()) {
        navItems.forEach { item ->
            NavigationBarItem(
                selected = route == item.route,
                onClick = { nav.navigate(item.route) { launchSingleTop = true; restoreState = true; popUpTo("home") { saveState = true } } },
                icon = { Icon(item.icon, item.label) },
                label = { Text(item.label) }
            )
        }
    }
}

@Composable
private fun LoginScreen(busy: Boolean, error: String?, onLogin: (String, String) -> Unit) {
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    Column(
        modifier = Modifier.fillMaxSize().background(JakeCanvas).statusBarsPadding().padding(28.dp),
        verticalArrangement = Arrangement.Center
    ) {
        Surface(shape = CircleShape, color = JakeLavender, modifier = Modifier.size(54.dp)) {
            Box(contentAlignment = Alignment.Center) { Text("J", color = JakePurple, fontWeight = FontWeight.Bold) }
        }
        Spacer(Modifier.height(22.dp))
        Text("JakeOS", style = MaterialTheme.typography.headlineLarge, fontWeight = FontWeight.Bold)
        Text("Your pocket command centre", color = JakeMuted, style = MaterialTheme.typography.titleMedium)
        Spacer(Modifier.height(28.dp))
        OutlinedTextField(email, { email = it }, label = { Text("Tuku email") }, singleLine = true, modifier = Modifier.fillMaxWidth())
        Spacer(Modifier.height(12.dp))
        OutlinedTextField(password, { password = it }, label = { Text("Password") }, singleLine = true, visualTransformation = PasswordVisualTransformation(), modifier = Modifier.fillMaxWidth())
        error?.let { Spacer(Modifier.height(10.dp)); Text(it, color = JakeRed, style = MaterialTheme.typography.bodySmall) }
        Spacer(Modifier.height(18.dp))
        Button(onClick = { onLogin(email, password) }, enabled = email.isNotBlank() && password.isNotBlank() && !busy, modifier = Modifier.fillMaxWidth()) {
            if (busy) CircularProgressIndicator(modifier = Modifier.size(20.dp), strokeWidth = 2.dp) else Text("Continue with Tuku Auth")
        }
    }
}

@Composable
private fun HomeScreen(vm: JakeViewModel, onLogout: () -> Unit) {
    val loaded by vm.home.collectAsState()
    val dayLoaded by vm.day.collectAsState()
    val home = loaded?.data
    val day = dayLoaded?.data
    LaunchedEffect(Unit) {
        if (loaded == null || dayLoaded == null) vm.refreshHome()
        while (true) {
            delay(60_000)
            vm.refreshDay()
        }
    }
    ScreenShell("Command centre", loaded?.stale == true || dayLoaded?.stale == true, vm::refreshHome, onLogout) {
        if (home == null) item { LoadingOrError(loaded?.error) } else {
            item {
                Text(greeting(), style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
                Text(nowLabel(), color = JakeMuted)
            }
            item { DayNowNextCard(day, vm::completeTaskId) }
            item { CommandSummaryCard(home) }
            item {
                LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp), contentPadding = PaddingValues(vertical = 2.dp)) {
                    items(home.kpis) { KpiCard(it.label, it.value, it.unit, it.status) }
                }
            }
            if (home.attention.isNotEmpty()) {
                item { SectionTitle("Needs attention") }
                items(home.attention.take(5)) { AttentionCardUi(it) }
            }
            home.nextCommitment?.let { commitment ->
                item { SectionTitle("Next commitment") }
                item {
                    InfoCard(
                        title = commitment.title,
                        metric = commitment.startsAt?.let { formatTime(it) }.orEmpty(),
                        detail = commitment.project ?: "Calendar"
                    )
                }
            }
            if (home.nextWork.isNotEmpty()) {
                item { SectionTitle("What to work on next") }
                items(home.nextWork.take(4)) { WorkCard(it) { vm.complete(it) } }
            }
        }
    }
}

@Composable
private fun WorkScreen(vm: JakeViewModel) {
    val todayLoaded by vm.today.collectAsState()
    val projectsLoaded by vm.projects.collectAsState()
    val today = todayLoaded?.data
    val projects = projectsLoaded?.data?.projects.orEmpty()
    LaunchedEffect(Unit) { if (todayLoaded == null) vm.refreshWork() }
    ScreenShell("Work", todayLoaded?.stale == true || projectsLoaded?.stale == true, vm::refreshWork) {
        if (today == null) item { LoadingOrError(todayLoaded?.error) } else {
            item {
                Text("Today", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
                Text("JakeOS-ranked work, not a generic task list.", color = JakeMuted)
            }
            today.nextCommitment?.let { event ->
                item {
                    InfoCard("Next commitment", formatTime(event.startsAt), event.title)
                }
            }
            item { SectionTitle("Priorities") }
            if (today.tasks.isEmpty()) {
                item { InfoCard("No ranked work yet", "Clear", "Nothing actionable is currently ranked for today.") }
            } else items(today.tasks) { WorkCard(it) { vm.complete(it) } }
            if (projects.isNotEmpty()) {
                item { SectionTitle("Projects") }
                items(projects.take(12)) { project ->
                    val activeTasks = project.openTasks + project.doingTasks + project.blockedTasks
                    InfoCard(
                        "${project.emoji.orEmpty()} ${project.name}".trim(),
                        if (activeTasks == 0) "No active tasks" else "${project.progress}%",
                        if (activeTasks == 0) "Project is currently clear" else "${project.openTasks} open · ${project.doingTasks} doing · ${project.blockedTasks} blocked"
                    )
                }
            }
        }
    }
}

@Composable
private fun EstateScreen(vm: JakeViewModel, onProduct: (String) -> Unit) {
    val loaded by vm.estate.collectAsState()
    val estate = loaded?.data
    LaunchedEffect(Unit) { if (loaded == null) vm.refreshEstate() }
    ScreenShell("Tuku Estate", loaded?.stale == true || estate?.stale == true, { vm.refreshEstate(true) }) {
        val snapshot = estate?.snapshot
        if (snapshot == null) item { LoadingOrError(loaded?.error ?: estate?.error) } else {
            item {
                Text("Estate", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
                Text("Usage, growth, orders and earnings across Tuku.", color = JakeMuted)
            }
            item {
                LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    item { KpiCard("Products", snapshot.totals.products.toDouble(), "tools", null) }
                    item { KpiCard("Active users", snapshot.totals.activeUsers7d.toDouble(), "7d", null) }
                    item { KpiCard("Rich telemetry", snapshot.totals.productsWithRichTelemetry.toDouble(), "products", null) }
                    item { KpiCard("Telemetry gaps", snapshot.totals.productsNeedingTelemetryReview.toDouble(), "products", if (snapshot.totals.productsNeedingTelemetryReview > 0) "attention" else "healthy") }
                    item { KpiCard("Live orders", snapshot.totals.ordersActive.toDouble(), "orders", null) }
                    item { KpiCard("Revenue", snapshot.totals.realizedRevenueUGX, "UGX", null) }
                }
            }
            item { SectionTitle("Products") }
            items(snapshot.products) { product ->
                val telemetry = snapshot.telemetry.firstOrNull { it.productCode.equals(product.code, ignoreCase = true) }
                ProductCard(product, telemetry) { onProduct(product.code) }
            }
        }
    }
}

@Composable
private fun ProductScreen(vm: JakeViewModel, nav: NavHostController, code: String) {
    val loaded by vm.product.collectAsState()
    LaunchedEffect(code) { vm.loadProduct(code) }
    val detail = loaded?.data?.detail
    Column(Modifier.fillMaxSize().background(JakeCanvas).statusBarsPadding()) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = { nav.popBackStack() }) { Icon(Icons.Outlined.ArrowBack, "Back") }
            Text(detail?.product?.name ?: code, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
            IconButton(onClick = { vm.loadProduct(code, true) }) { Icon(Icons.Outlined.Refresh, "Refresh") }
        }
        LazyColumn(contentPadding = PaddingValues(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (detail == null) item { LoadingOrError(loaded?.error ?: loaded?.data?.error) } else {
                item { InfoCard("Active users", "${detail.product.activeUsers7d} / 7d", "${growthSummary(detail.product)} · ${detail.product.newUsers7d} new") }
                item { InfoCard("Telemetry", detail.telemetry?.coverage ?: "Unobserved", detail.telemetry?.message ?: "No telemetry note") }
                if (detail.commerce.isNotEmpty()) {
                    item { SectionTitle("Orders & earnings") }
                    items(detail.commerce) { commerce ->
                        InfoCard(commerce.currency, "${commerce.orders.active} live · ${commerce.orders.completed} fulfilled", "${money(commerce.earnings.realized)} realized · ${money(commerce.earnings.pending)} pending")
                    }
                }
                if (detail.operations.eventTypes.isNotEmpty()) {
                    item { SectionTitle("Product activity") }
                    items(detail.operations.eventTypes.take(12)) { event ->
                        InfoCard(event.eventName.replace('_', ' '), "${event.events30d} events / 30d", "${event.users30d} users")
                    }
                }
            }
        }
    }
}

@Composable
private fun WatchScreen(vm: JakeViewModel) {
    val loaded by vm.watch.collectAsState()
    val watch = loaded?.data
    LaunchedEffect(Unit) { if (loaded == null) vm.refreshWatch() }
    ScreenShell("Watch", loaded?.stale == true, vm::refreshWatch) {
        if (watch == null) item { LoadingOrError(loaded?.error) } else {
            item {
                Text("Operations", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
                Text("Infrastructure, services, domains and renewals.", color = JakeMuted)
            }
            item { HealthCard(watch) }
            if (watch.attention.isNotEmpty()) {
                item { SectionTitle("Infrastructure alerts") }
                items(watch.attention.take(8)) { signal ->
                    InfoCard(signal.title, signal.severity.uppercase(), signal.summary.orEmpty(), statusColor(signal.severity))
                }
            }
            item { SectionTitle("VPS") }
            items(watch.hosts) { host ->
                InfoCard(host.label ?: host.id, "Disk ${percent(host.diskPercent)} · RAM ${percent(host.memoryPercent)}", "CPU ${percent(host.cpuPercent)} · ${host.status ?: "unknown"}")
            }
            item { SectionTitle("Services") }
            items(watch.services.take(24)) { service ->
                val state = serviceState(service)
                InfoCard(service.name, state.first, "HTTP ${service.lastStatus ?: 0} · ${service.lastLatencyMs ?: 0} ms", state.second)
            }
            val importantDomains = watch.domains.filter { it.host == it.rootDomain || it.status != "healthy" }.take(16)
            if (importantDomains.isNotEmpty()) {
                item { SectionTitle("Domains & certificates") }
                items(importantDomains) { domain ->
                    InfoCard(domain.host, domain.status?.uppercase() ?: "UNKNOWN", "Registration ${dateCountdown(domain.expiresAt)} · TLS ${dateCountdown(domain.tlsExpiresAt)}", statusColor(domain.status))
                }
            }
            if (watch.subscriptions.isNotEmpty()) {
                item { SectionTitle("Subscriptions & renewals") }
                items(watch.subscriptions) { sub ->
                    InfoCard(sub.name, sub.planName ?: sub.provider.orEmpty(), renewalLabel(sub.expiresAt ?: sub.nextRenewalAt))
                }
            }
        }
    }
}

@Composable
private fun AiScreen(vm: JakeViewModel, nav: NavHostController, busy: Boolean) {
    val chat by vm.chat.collectAsState()
    val aiError by vm.aiError.collectAsState()
    var input by remember { mutableStateOf("") }
    Column(Modifier.fillMaxSize().background(JakeCanvas).statusBarsPadding()) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = { nav.popBackStack() }) { Icon(Icons.Outlined.ArrowBack, "Back") }
            Column(Modifier.weight(1f)) {
                Text("Jake AI", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                Text("Private estate intelligence", color = JakeMuted, style = MaterialTheme.typography.bodySmall)
            }
        }
        LazyColumn(modifier = Modifier.weight(1f), contentPadding = PaddingValues(20.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            if (chat.isEmpty()) item {
                InfoCard("Ask Jake", "What needs my attention?", "Try: How is the estate doing today? · What should I work on next? · Are any services or renewals at risk?")
            }
            items(chat) { msg ->
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = if (msg.role == "user") Arrangement.End else Arrangement.Start) {
                    Surface(shape = RoundedCornerShape(18.dp), color = if (msg.role == "user") JakePurple else Color.White) {
                        Text(msg.content, modifier = Modifier.padding(14.dp), color = if (msg.role == "user") Color.White else JakeNavy, style = MaterialTheme.typography.bodyMedium)
                    }
                }
            }
            if (busy) item {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    CircularProgressIndicator(modifier = Modifier.size(22.dp), strokeWidth = 2.dp)
                    Text("Jake is reasoning…", color = JakeMuted)
                }
            }
            aiError?.let { error ->
                item {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        InfoCard("Jake did not finish", "Retry available", error, JakeAmber)
                        Button(onClick = vm::retryJake, enabled = !busy) { Text("Retry") }
                    }
                }
            }
        }
        Row(Modifier.fillMaxWidth().background(Color.White).navigationBarsPadding().padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
            OutlinedTextField(input, { input = it }, placeholder = { Text("Ask Jake…") }, modifier = Modifier.weight(1f), maxLines = 4)
            Spacer(Modifier.width(8.dp))
            IconButton(onClick = { val text = input; input = ""; vm.askJake(text) }, enabled = input.isNotBlank() && !busy) { Icon(Icons.Outlined.Send, "Send", tint = JakePurple) }
        }
    }
}

@Composable
private fun ScheduleItemScreen(vm: JakeViewModel, nav: NavHostController) {
    val saving by vm.scheduleSaving.collectAsState()
    val serverError by vm.scheduleError.collectAsState()
    val initial = remember { java.time.ZonedDateTime.now(Kampala).plusMinutes(15).withSecond(0).withNano(0) }
    var type by remember { mutableStateOf("event") }
    var title by remember { mutableStateOf("") }
    var date by remember { mutableStateOf(initial.toLocalDate().toString()) }
    var time by remember { mutableStateOf(initial.toLocalTime().format(TimeFormat)) }
    var duration by remember { mutableStateOf("60") }
    var notes by remember { mutableStateOf("") }
    var localError by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(Unit) { vm.clearScheduleError() }
    Column(Modifier.fillMaxSize().background(JakeCanvas).statusBarsPadding()) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = { nav.popBackStack() }) { Icon(Icons.Outlined.ArrowBack, "Back") }
            Column(Modifier.weight(1f)) {
                Text("Add to schedule", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                Text("Event, reminder or focus block", color = JakeMuted, style = MaterialTheme.typography.bodySmall)
            }
        }
        LazyColumn(
            modifier = Modifier.weight(1f),
            contentPadding = PaddingValues(horizontal = 20.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf("event" to "Event", "reminder" to "Reminder", "focus" to "Focus").forEach { option ->
                        if (type == option.first) Button(onClick = { type = option.first }) { Text(option.second) }
                        else OutlinedButton(onClick = { type = option.first }) { Text(option.second) }
                    }
                }
            }
            item { OutlinedTextField(title, { title = it }, label = { Text("Title") }, singleLine = true, modifier = Modifier.fillMaxWidth()) }
            item { OutlinedTextField(date, { date = it }, label = { Text("Date · YYYY-MM-DD") }, singleLine = true, modifier = Modifier.fillMaxWidth()) }
            item { OutlinedTextField(time, { time = it }, label = { Text("Start time · HH:mm") }, singleLine = true, modifier = Modifier.fillMaxWidth()) }
            if (type != "reminder") {
                item { OutlinedTextField(duration, { duration = it.filter(Char::isDigit).take(4) }, label = { Text("Duration · minutes") }, singleLine = true, modifier = Modifier.fillMaxWidth()) }
            }
            item { OutlinedTextField(notes, { notes = it }, label = { Text("Notes · optional") }, modifier = Modifier.fillMaxWidth(), maxLines = 4) }
            item {
                Text(
                    if (type == "reminder") "Reminder is scheduled for this time. Google Calendar is updated automatically when connected."
                    else "Google Calendar is updated automatically when connected.",
                    color = JakeMuted,
                    style = MaterialTheme.typography.bodySmall
                )
            }
            (localError ?: serverError)?.let { error -> item { InfoCard("Could not add item", "Check details", error, JakeRed) } }
            item {
                Button(
                    enabled = title.isNotBlank() && !saving,
                    modifier = Modifier.fillMaxWidth(),
                    onClick = {
                        val start = runCatching {
                            val localDate = java.time.LocalDate.parse(date)
                            val localTime = java.time.LocalTime.parse(time, TimeFormat)
                            java.time.ZonedDateTime.of(localDate, localTime, Kampala)
                        }.getOrNull()
                        val minutes = if (type == "reminder") 5L else duration.toLongOrNull()?.coerceIn(5, 1440)
                        if (start == null) {
                            localError = "Use a valid date and 24-hour time, for example 2026-09-13 and 09:30."
                        } else if (minutes == null) {
                            localError = "Enter a duration between 5 and 1440 minutes."
                        } else {
                            localError = null
                            val end = start.plusMinutes(minutes)
                            vm.addScheduleItem(
                                ScheduleItemRequest(title.trim(), type, date, start.toOffsetDateTime().toString(), end.toOffsetDateTime().toString(), notes.trim())
                            ) { nav.navigate("work") { popUpTo("schedule/new") { inclusive = true } } }
                        }
                    }
                ) {
                    if (saving) CircularProgressIndicator(modifier = Modifier.size(20.dp), strokeWidth = 2.dp)
                    else Text("Add to schedule")
                }
            }
        }
    }
}

@Composable
private fun ScreenShell(
    title: String,
    stale: Boolean,
    onRefresh: () -> Unit,
    onLogout: (() -> Unit)? = null,
    content: androidx.compose.foundation.lazy.LazyListScope.() -> Unit
) {
    Column(Modifier.fillMaxSize().background(JakeCanvas).statusBarsPadding()) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(title, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
            if (stale) StatusPill("Cached", JakeAmber)
            IconButton(onClick = onRefresh) { Icon(Icons.Outlined.Refresh, "Refresh") }
            if (onLogout != null) IconButton(onClick = onLogout) { Icon(Icons.Outlined.Logout, "Sign out") }
        }
        LazyColumn(modifier = Modifier.weight(1f), contentPadding = PaddingValues(start = 20.dp, top = 12.dp, end = 20.dp, bottom = 96.dp), verticalArrangement = Arrangement.spacedBy(12.dp), content = content)
    }
}

@Composable
private fun DayNowNextCard(day: DayResponse?, onComplete: (String) -> Unit) {
    val now = day?.doNow
    val next = day?.upNext
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(24.dp),
        colors = CardDefaults.cardColors(containerColor = JakeNavy)
    ) {
        Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("DO NOW", color = JakeLavender, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold)
            if (now == null) {
                Text("No active block", color = Color.White, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                Text(
                    next?.let { "Prepare for ${it.title} at ${formatTime(it.startsAt)}" } ?: "Your schedule is clear right now.",
                    color = Color.White.copy(alpha = .74f),
                    style = MaterialTheme.typography.bodyMedium
                )
            } else {
                Text(now.title, color = Color.White, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold, maxLines = 3, overflow = TextOverflow.Ellipsis)
                val context = listOfNotNull(now.blockTitle, now.subtitle).distinct().joinToString(" · ")
                if (context.isNotBlank()) Text(context, color = Color.White.copy(alpha = .72f), style = MaterialTheme.typography.bodyMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Text("${formatTime(now.startsAt)}–${formatTime(now.endsAt)}", color = JakeLavender, fontWeight = FontWeight.SemiBold)
                    now.minutesRemaining?.let { Text("$it min left", color = JakeLavender, fontWeight = FontWeight.Bold) }
                }
                now.taskId?.let { id ->
                    Button(onClick = { onComplete(id) }, modifier = Modifier.fillMaxWidth()) {
                        Icon(Icons.Outlined.CheckCircle, null)
                        Spacer(Modifier.width(8.dp))
                        Text("Complete")
                    }
                }
            }
            if (next != null) {
                HorizontalDivider(color = Color.White.copy(alpha = .16f))
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.width(78.dp)) {
                        Text("UP NEXT", color = JakeLavender, style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold)
                        Text(formatTime(next.startsAt), color = Color.White, fontWeight = FontWeight.Bold)
                    }
                    Column(Modifier.weight(1f)) {
                        Text(next.title, color = Color.White, fontWeight = FontWeight.SemiBold, maxLines = 2, overflow = TextOverflow.Ellipsis)
                        val detail = next.blockTitle ?: next.subtitle ?: next.type?.replace('_', ' ')
                        if (!detail.isNullOrBlank()) Text(detail, color = Color.White.copy(alpha = .64f), style = MaterialTheme.typography.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
        }
    }
}

@Composable
private fun CommandSummaryCard(home: HomeResponse) {
    val color = statusColor(home.commandSummary.severity)
    Card(shape = RoundedCornerShape(24.dp), colors = CardDefaults.cardColors(containerColor = Color.White)) {
        Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            StatusPill(home.commandSummary.severity.uppercase(), color)
            Text(home.commandSummary.title, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
            if (home.commandSummary.detail.isNotBlank()) Text(home.commandSummary.detail, color = JakeMuted)
        }
    }
}

@Composable
private fun KpiCard(label: String, value: Double?, unit: String?, status: String?) {
    Card(modifier = Modifier.width(154.dp), shape = RoundedCornerShape(20.dp), colors = CardDefaults.cardColors(containerColor = Color.White)) {
        Column(Modifier.padding(16.dp)) {
            Text(label, color = JakeMuted, style = MaterialTheme.typography.labelMedium)
            Spacer(Modifier.height(8.dp))
            Text(kpiValue(value, unit), style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
            if (!status.isNullOrBlank() && status !in listOf("available", "health")) Text(status, color = statusColor(status), style = MaterialTheme.typography.labelSmall)
        }
    }
}

@Composable
private fun AttentionCardUi(card: AttentionCard) {
    InfoCard(card.title, card.severity.uppercase(), card.summary.orEmpty(), statusColor(card.severity))
}

@Composable
private fun WorkCard(task: WorkItem, onComplete: () -> Unit) {
    Card(shape = RoundedCornerShape(20.dp), colors = CardDefaults.cardColors(containerColor = Color.White)) {
        Row(Modifier.fillMaxWidth().padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    StatusPill(task.priority.uppercase(), statusColor(task.priority))
                    task.projectName?.let { Spacer(Modifier.width(8.dp)); Text(it, color = JakeMuted, style = MaterialTheme.typography.labelMedium) }
                }
                Spacer(Modifier.height(8.dp))
                Text(task.title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold, maxLines = 2, overflow = TextOverflow.Ellipsis)
                task.whyNow?.let { Text(it, color = JakeMuted, style = MaterialTheme.typography.bodySmall, maxLines = 2, overflow = TextOverflow.Ellipsis) }
                Text("${task.estimatedMinutes} min${task.dueAt?.let { " · due ${shortDate(it)}" }.orEmpty()}", color = JakeMuted, style = MaterialTheme.typography.labelSmall)
            }
            IconButton(onClick = onComplete) { Icon(Icons.Outlined.CheckCircle, "Complete", tint = JakeGreen) }
        }
    }
}

@Composable
private fun ProductCard(product: EstateProduct, telemetry: EstateTelemetry?, onClick: () -> Unit) {
    Card(modifier = Modifier.fillMaxWidth().clickable(onClick = onClick), shape = RoundedCornerShape(20.dp), colors = CardDefaults.cardColors(containerColor = Color.White)) {
        Row(Modifier.fillMaxWidth().padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Text(product.name, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                Text("${product.activeUsers7d} active · ${product.usageEvents7d} events / 7d · ${product.newUsers7d} new", color = JakeMuted)
                Text(telemetryRoadLabel(telemetry), color = statusColor(telemetry?.coverage), style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.SemiBold)
            }
            Text(growthBadge(product), color = growthColor(product), fontWeight = FontWeight.Bold)
        }
    }
}

@Composable
private fun HealthCard(watch: WatchResponse) {
    val color = statusColor(watch.status)
    Card(modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(24.dp), colors = CardDefaults.cardColors(containerColor = Color.White)) {
        Column(Modifier.padding(20.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("${watch.score}%", style = MaterialTheme.typography.displaySmall, fontWeight = FontWeight.Bold, color = color)
                Spacer(Modifier.width(12.dp))
                Column {
                    Text("Operations health", fontWeight = FontWeight.SemiBold)
                    Text("${watch.summary.servicesHealthy}/${watch.summary.servicesTotal} service checks healthy", color = JakeMuted)
                }
            }
            Spacer(Modifier.height(12.dp))
            HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = .45f))
            Spacer(Modifier.height(12.dp))
            Text("${watch.summary.domainsAttention} domain alerts · ${watch.summary.criticalSignals} critical · ${watch.summary.highSignals} high", color = JakeMuted)
        }
    }
}

@Composable
private fun InfoCard(title: String, metric: String, detail: String, metricColor: Color = JakePurple) {
    Card(modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(20.dp), colors = CardDefaults.cardColors(containerColor = Color.White)) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(title, fontWeight = FontWeight.SemiBold)
            if (metric.isNotBlank()) Text(metric, color = metricColor, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            if (detail.isNotBlank()) Text(detail, color = JakeMuted, style = MaterialTheme.typography.bodySmall)
        }
    }
}

@Composable
private fun SectionTitle(text: String) {
    Text(text, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, modifier = Modifier.padding(top = 6.dp))
}

@Composable
private fun StatusPill(text: String, color: Color) {
    Surface(shape = RoundedCornerShape(99.dp), color = color.copy(alpha = .12f)) {
        Text(text, color = color, modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp), style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun LoadingOrError(error: String?) {
    if (error.isNullOrBlank()) Box(Modifier.fillMaxWidth().padding(40.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
    else InfoCard("JakeOS could not load this view", "Unavailable", error, JakeRed)
}

private fun statusColor(value: String?): Color = when (value?.lowercase()) {
    "healthy", "low", "available", "high" -> if (value?.lowercase() == "high") JakeAmber else JakeGreen
    "attention", "medium", "stale", "degraded", "misconfigured" -> JakeAmber
    "critical", "error", "unavailable", "down" -> JakeRed
    else -> JakePurple
}

private fun serviceState(service: ServiceStatus): Pair<String, Color> {
    val status = service.lastStatus
    return when {
        service.consecutiveFailures == 0 && status != null && status in 200..399 -> "Healthy" to JakeGreen
        status != null && status in 400..499 -> "Misconfigured" to JakeAmber
        status != null && status >= 500 -> "Degraded" to JakeRed
        service.consecutiveFailures > 0 -> "Down" to JakeRed
        else -> "Unknown" to JakePurple
    }
}

private fun telemetryRoadLabel(telemetry: EstateTelemetry?): String = when (telemetry?.coverage?.lowercase()) {
    "rich" -> "Rich telemetry"
    "connected" -> "Connected · waiting for records"
    "basic" -> "SSO only · deeper telemetry needed"
    "unobserved" -> "No product telemetry"
    else -> "Telemetry state unknown"
}

private fun growthSummary(product: EstateProduct): String = when {
    product.activeUsers7d == 0 && product.growth7dPercent < 0 -> "No activity this week; down from last week"
    product.activeUsers7d == 0 -> "No activity this week"
    product.growth7dPercent == 0.0 -> "Flat vs last week"
    else -> "${signed(product.growth7dPercent)} vs last week"
}
private fun growthBadge(product: EstateProduct): String = when {
    product.activeUsers7d == 0 && product.growth7dPercent < 0 -> "Down to zero"
    product.activeUsers7d == 0 -> "No activity"
    product.growth7dPercent == 0.0 -> "Flat"
    else -> signed(product.growth7dPercent)
}
private fun growthColor(product: EstateProduct): Color =
    if (product.activeUsers7d == 0) JakeMuted
    else if (product.growth7dPercent > 0) JakeGreen
    else if (product.growth7dPercent < 0) JakeRed
    else JakeMuted

private fun greeting(): String {
    val hour = java.time.ZonedDateTime.now(Kampala).hour
    return when (hour) { in 5..11 -> "Good morning"; in 12..16 -> "Good afternoon"; else -> "Good evening" }
}
private fun nowLabel() = java.time.ZonedDateTime.now(Kampala).format(DateFormat)
private fun signed(value: Double) = if (value > 0) "+${String.format("%.1f", value)}%" else "${String.format("%.1f", value)}%"
private fun percent(value: Double?) = value?.let { "${String.format("%.0f", it)}%" } ?: "—"
private fun money(value: Double) = NumberFormat.getNumberInstance().format(value)
private fun shortDate(value: String) = value.take(10)
private fun dateCountdown(value: String?): String {
    if (value.isNullOrBlank()) return "unknown"
    val instant = runCatching { Instant.parse(value) }.getOrNull()
        ?: runCatching { OffsetDateTime.parse(value).toInstant() }.getOrNull()
        ?: return value.take(10)
    val days = java.time.Duration.between(Instant.now(), instant).toDays()
    return when { days < 0 -> "expired ${-days}d ago"; days == 0L -> "due today"; else -> "in ${days}d" }
}
private fun formatTime(value: String?): String {
    if (value.isNullOrBlank()) return ""
    return runCatching { OffsetDateTime.parse(value).atZoneSameInstant(Kampala).format(TimeFormat) }
        .recoverCatching { Instant.parse(value).atZone(Kampala).format(TimeFormat) }.getOrDefault(value.take(5))
}
private fun renewalLabel(value: String?): String {
    if (value.isNullOrBlank()) return "Renewal date not confirmed"
    val instant = runCatching { Instant.parse(value) }.getOrNull() ?: runCatching { OffsetDateTime.parse(value).toInstant() }.getOrNull()
    if (instant == null) return value.take(10)
    val days = java.time.Duration.between(Instant.now(), instant).toDays()
    return when { days < 0 -> "Expired ${-days}d ago"; days == 0L -> "Due today"; else -> "Due in ${days}d" }
}
private fun kpiValue(value: Double?, unit: String?): String {
    if (value == null) return "—"
    return when (unit) {
        "UGX" -> if (value >= 1_000_000) "UGX ${String.format("%.1f", value / 1_000_000)}m" else "UGX ${money(value)}"
        "health" -> "${String.format("%.0f", value)}%"
        else -> if (value % 1.0 == 0.0) value.toLong().toString() else String.format("%.1f", value)
    }
}
