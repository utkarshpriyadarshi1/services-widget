package com.servicepulse.android

data class HealthSnapshot(
    val status: String,
    val version: String,
    val mode: String,
    val uptimeFormatted: String,
    val rssMB: Double,
    val heapUsedMB: Double,
    val heapTotalMB: Double,
    val eventLoopLagMs: Double,
    val requestsTotal: Int,
    val errorRatePercent: Double,
    val cpuPercent: Int,
    val ramUsedGB: String,
    val ramTotalGB: String,
    val ramPercent: Int,
    val servicesTotal: Int,
    val servicesRunning: Int
)

data class ServiceEntry(
    val name: String,
    val displayName: String,
    val isRunning: Boolean,
    val processId: Int,
    val memoryMB: Double
)

data class PriceTier(
    val id: String,
    val name: String,
    val tagline: String,
    val badge: String,
    val monthlyPrice: Int,
    val annualPrice: Int,
    val features: List<String>
)

data class TiersPayload(
    val activeTierId: String,
    val tiers: List<PriceTier>
)
