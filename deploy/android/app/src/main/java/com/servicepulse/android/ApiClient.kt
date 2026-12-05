package com.servicepulse.android

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL

object ApiClient {
    private fun request(baseUrl: String, path: String, method: String = "GET", body: String? = null): JSONObject {
        val cleanBase = baseUrl.trimEnd('/')
        val url = URL("$cleanBase$path")
        val conn = (url.openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = 5000
            readTimeout = 5000
            setRequestProperty("Accept", "application/json")
            if (body != null) {
                doOutput = true
                setRequestProperty("Content-Type", "application/json")
            }
        }
        return try {
            if (body != null) {
                OutputStreamWriter(conn.outputStream).use { it.write(body) }
            }
            val stream = if (conn.responseCode in 200..299) conn.inputStream else conn.errorStream
            val text = stream.bufferedReader().use { it.readText() }
            JSONObject(text)
        } finally {
            conn.disconnect()
        }
    }

    suspend fun fetchWelcome(baseUrl: String): String = withContext(Dispatchers.IO) {
        val json = request(baseUrl, "/api/welcome")
        json.optString("message", "Connected to ServicePulse Backend")
    }

    suspend fun fetchHealth(baseUrl: String): HealthSnapshot = withContext(Dispatchers.IO) {
        val json = request(baseUrl, "/api/health")
        val app = json.getJSONObject("app")
        val proc = json.getJSONObject("process")
        val reqs = json.getJSONObject("requests")
        val sys = json.getJSONObject("system")
        val mem = sys.getJSONObject("memory")
        val svcs = json.getJSONObject("services")

        HealthSnapshot(
            status = json.optString("status", "healthy"),
            version = app.optString("version", "1.0.1"),
            mode = app.optString("mode", "backend"),
            uptimeFormatted = app.optString("uptimeFormatted", "0s"),
            rssMB = proc.optDouble("rssMB", 0.0),
            heapUsedMB = proc.optDouble("heapUsedMB", 0.0),
            heapTotalMB = proc.optDouble("heapTotalMB", 0.0),
            eventLoopLagMs = proc.optDouble("eventLoopLagMs", 0.0),
            requestsTotal = reqs.optInt("total", 0),
            errorRatePercent = reqs.optDouble("errorRatePercent", 0.0),
            cpuPercent = sys.optInt("cpu", 0),
            ramUsedGB = mem.optString("usedGB", "0.0"),
            ramTotalGB = mem.optString("totalGB", "0.0"),
            ramPercent = mem.optInt("percent", 0),
            servicesTotal = svcs.optInt("total", 0),
            servicesRunning = svcs.optInt("running", 0)
        )
    }

    suspend fun fetchServices(baseUrl: String): List<ServiceEntry> = withContext(Dispatchers.IO) {
        val json = request(baseUrl, "/api/services")
        val arr = json.optJSONArray("services") ?: return@withContext emptyList()
        buildList {
            for (i in 0 until arr.length()) {
                val item = arr.getJSONObject(i)
                val statusVal = item.opt("Status")
                val running = statusVal == 4 || statusVal.toString().equals("Running", ignoreCase = true)
                val memBytes = item.optLong("MemoryBytes", 0L)
                add(
                    ServiceEntry(
                        name = item.optString("Name", ""),
                        displayName = item.optString("DisplayName", item.optString("Name", "")),
                        isRunning = running,
                        processId = item.optInt("ProcessId", 0),
                        memoryMB = memBytes / (1024.0 * 1024.0)
                    )
                )
            }
        }
    }

    suspend fun fetchTiers(baseUrl: String): TiersPayload = withContext(Dispatchers.IO) {
        val json = request(baseUrl, "/api/tiers")
        val activeId = json.getJSONObject("activeTier").optString("id", "freemium")
        val arr = json.getJSONArray("tiers")
        val list = buildList {
            for (i in 0 until arr.length()) {
                val t = arr.getJSONObject(i)
                val featsArr = t.getJSONArray("features")
                val feats = buildList {
                    for (j in 0 until featsArr.length()) add(featsArr.getString(j))
                }
                add(
                    PriceTier(
                        id = t.getString("id"),
                        name = t.getString("name"),
                        tagline = t.getString("tagline"),
                        badge = t.getString("badge"),
                        monthlyPrice = t.getInt("monthlyPrice"),
                        annualPrice = t.getInt("annualPrice"),
                        features = feats
                    )
                )
            }
        }
        TiersPayload(activeTierId = activeId, tiers = list)
    }

    suspend fun selectTier(baseUrl: String, tierId: String): Boolean = withContext(Dispatchers.IO) {
        val res = request(baseUrl, "/api/tiers/select", method = "POST", body = """{"tierId":"$tierId"}""")
        res.optBoolean("success", false)
    }
}
