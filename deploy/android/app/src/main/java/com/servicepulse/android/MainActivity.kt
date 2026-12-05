package com.servicepulse.android

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme(
                colorScheme = darkColorScheme(
                    primary = Color(0xFF818CF8),
                    background = Color(0xFF0B1120),
                    surface = Color(0xFF111C33),
                    onBackground = Color(0xFFF8FAFC),
                    onSurface = Color(0xFFF8FAFC)
                )
            ) {
                ServicePulseApp()
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ServicePulseApp() {
    val scope = rememberCoroutineScope()
    var selectedTab by remember { mutableIntStateOf(0) }
    var serverUrl by remember { mutableStateOf("http://10.0.2.2:3000") }
    var welcomeMsg by remember { mutableStateOf("Connect to your ServicePulse Backend to monitor health, services & plans.") }
    var health by remember { mutableStateOf<HealthSnapshot?>(null) }
    var services by remember { mutableStateOf<List<ServiceEntry>>(emptyList()) }
    var tiersPayload by remember { mutableStateOf<TiersPayload?>(null) }
    var errorMsg by remember { mutableStateOf<String?>(null) }
    var search by remember { mutableStateOf("") }

    fun refreshAll() {
        scope.launch {
            errorMsg = null
            try {
                welcomeMsg = ApiClient.fetchWelcome(serverUrl)
                health = ApiClient.fetchHealth(serverUrl)
                services = ApiClient.fetchServices(serverUrl)
                tiersPayload = ApiClient.fetchTiers(serverUrl)
            } catch (e: Exception) {
                errorMsg = e.message ?: "Failed to connect to $serverUrl"
            }
        }
    }

    LaunchedEffect(Unit) { refreshAll() }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("ServicePulse", fontWeight = FontWeight.Bold) },
                actions = {
                    TextButton(onClick = { refreshAll() }) { Text("Sync") }
                }
            )
        },
        bottomBar = {
            NavigationBar {
                listOf("Welcome", "Health", "Services", "Plans").forEachIndexed { idx, label ->
                    NavigationBarItem(
                        selected = selectedTab == idx,
                        onClick = { selectedTab = idx },
                        label = { Text(label) },
                        icon = { Text(label.take(1), fontWeight = FontWeight.Bold) }
                    )
                }
            }
        }
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .padding(16.dp)
        ) {
            if (errorMsg != null) {
                Card(
                    colors = CardDefaults.cardColors(containerColor = Color(0xFF3F1D2B)),
                    modifier = Modifier.fillMaxWidth().padding(bottom = 12.dp)
                ) {
                    Text(errorMsg!!, color = Color(0xFFFDA4AF), modifier = Modifier.padding(12.dp))
                }
            }

            when (selectedTab) {
                0 -> WelcomeTab(serverUrl, { serverUrl = it }, welcomeMsg, health, onConnect = { refreshAll() })
                1 -> HealthTab(health)
                2 -> ServicesTab(services, search) { search = it }
                3 -> PlansTab(tiersPayload) { tierId ->
                    scope.launch {
                        if (ApiClient.selectTier(serverUrl, tierId)) {
                            tiersPayload = ApiClient.fetchTiers(serverUrl)
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun WelcomeTab(
    serverUrl: String,
    onUrlChange: (String) -> Unit,
    welcomeMsg: String,
    health: HealthSnapshot?,
    onConnect: () -> Unit
) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Card(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Welcome to ServicePulse Android", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                Text(welcomeMsg, style = MaterialTheme.typography.bodyMedium, color = Color(0xFF94A3B8))
                if (health != null) {
                    Text("Backend Status: ${health.status.uppercase()} · v${health.version} (${health.mode})", color = Color(0xFF10B981))
                }
            }
        }
        OutlinedTextField(
            value = serverUrl,
            onValueChange = onUrlChange,
            label = { Text("ServicePulse Backend URL") },
            modifier = Modifier.fillMaxWidth(),
            singleLine = true
        )
        Button(onClick = onConnect, modifier = Modifier.fillMaxWidth()) {
            Text("Connect & Sync Telemetry")
        }
    }
}

@Composable
fun HealthTab(health: HealthSnapshot?) {
    if (health == null) {
        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Text("No health telemetry loaded yet.")
        }
        return
    }
    LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        item {
            MetricCard("Application Health", health.status.uppercase(), "Uptime: ${health.uptimeFormatted} · Mode: ${health.mode}")
        }
        item {
            MetricCard("Process Memory (RSS)", "${health.rssMB} MB", "Heap: ${health.heapUsedMB} / ${health.heapTotalMB} MB")
        }
        item {
            MetricCard("Event Loop & Requests", "${health.eventLoopLagMs} ms lag", "${health.requestsTotal} requests · ${health.errorRatePercent}% errors")
        }
        item {
            MetricCard("Host CPU & RAM", "${health.cpuPercent}% CPU", "RAM: ${health.ramUsedGB}/${health.ramTotalGB} GB (${health.ramPercent}%)")
        }
        item {
            MetricCard("Tracked Services", "${health.servicesRunning} / ${health.servicesTotal} running", "Live count from backend")
        }
    }
}

@Composable
fun MetricCard(title: String, value: String, subtitle: String) {
    Card(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(14.dp)) {
            Text(title, style = MaterialTheme.typography.labelMedium, color = Color(0xFF94A3B8))
            Text(value, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
            Text(subtitle, style = MaterialTheme.typography.bodySmall, color = Color(0xFF94A3B8))
        }
    }
}

@Composable
fun ServicesTab(services: List<ServiceEntry>, search: String, onSearchChange: (String) -> Unit) {
    val filtered = services.filter {
        search.isBlank() || it.displayName.contains(search, ignoreCase = true) || it.name.contains(search, ignoreCase = true)
    }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        OutlinedTextField(
            value = search,
            onValueChange = onSearchChange,
            label = { Text("Search services...") },
            modifier = Modifier.fillMaxWidth(),
            singleLine = true
        )
        LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(filtered) { svc ->
                Card(modifier = Modifier.fillMaxWidth()) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(12.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(svc.displayName, fontWeight = FontWeight.SemiBold)
                            Text("${svc.name} · PID ${svc.processId}", style = MaterialTheme.typography.bodySmall, color = Color(0xFF94A3B8))
                        }
                        Text(
                            if (svc.isRunning) "Running" else "Stopped",
                            color = if (svc.isRunning) Color(0xFF10B981) else Color(0xFFF43F5E),
                            fontWeight = FontWeight.Bold
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun PlansTab(payload: TiersPayload?, onSelectTier: (String) -> Unit) {
    if (payload == null) {
        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Text("Loading pricing tiers...")
        }
        return
    }
    LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        items(payload.tiers) { tier ->
            val isActive = tier.id == payload.activeTierId
            Card(modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("${tier.name} (${tier.badge})", fontWeight = FontWeight.Bold, style = MaterialTheme.typography.titleMedium)
                        Text("$${tier.monthlyPrice}/mo", fontWeight = FontWeight.Bold)
                    }
                    Text(tier.tagline, style = MaterialTheme.typography.bodySmall, color = Color(0xFF94A3B8))
                    tier.features.forEach { feat ->
                        Text("✓ $feat", style = MaterialTheme.typography.bodySmall)
                    }
                    Button(
                        onClick = { onSelectTier(tier.id) },
                        enabled = !isActive,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(if (isActive) "Active Plan" else "Switch to ${tier.name}")
                    }
                }
            }
        }
    }
}
