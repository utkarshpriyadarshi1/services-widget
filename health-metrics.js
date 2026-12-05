const os = require('os');
const { monitorEventLoopDelay } = require('perf_hooks');

const MAX_LATENCY_SAMPLES = 200;
const MAX_ERROR_LOG = 15;
const MAX_HISTORY_POINTS = 60;

class HealthMetricsCollector {
  constructor(appMeta = {}) {
    this.startedAt = new Date();
    this.startedAtMs = Date.now();
    this.appName = appMeta.name || 'ServicePulse';
    this.appVersion = appMeta.version || '1.0.1';
    this.runtimeMode = appMeta.mode || 'desktop';

    this.requests = {
      total: 0,
      errors: 0,
      byRoute: {}
    };

    this.actions = {
      total: 0,
      succeeded: 0,
      failed: 0,
      lastActionAt: null,
      lastActionName: null
    };

    this.services = {
      total: 0,
      running: 0,
      stopped: 0,
      lastPollMs: 0,
      lastPolledAt: null
    };

    this.latencySamples = [];
    this.recentErrors = [];
    this.history = [];
    this.lastCpuUsage = process.cpuUsage();

    this.loopMonitor = null;
    try {
      this.loopMonitor = monitorEventLoopDelay({ resolution: 20 });
      this.loopMonitor.enable();
    } catch (_) {
      this.loopMonitor = null;
    }
  }

  recordRequest(route, durationMs, isError = false) {
    this.requests.total += 1;
    if (isError) {
      this.requests.errors += 1;
    }
    if (route) {
      this.requests.byRoute[route] = (this.requests.byRoute[route] || 0) + 1;
    }
    if (typeof durationMs === 'number' && !Number.isNaN(durationMs)) {
      this.latencySamples.push(Math.max(0, Number(durationMs.toFixed(2))));
      if (this.latencySamples.length > MAX_LATENCY_SAMPLES) {
        this.latencySamples.shift();
      }
    }
  }

  recordAction(actionName, success, errorMessage) {
    this.actions.total += 1;
    this.actions.lastActionAt = new Date().toISOString();
    this.actions.lastActionName = actionName || 'unknown';
    if (success) {
      this.actions.succeeded += 1;
    } else {
      this.actions.failed += 1;
      if (errorMessage) {
        this.recordError(`Action '${actionName}' failed: ${errorMessage}`);
      }
    }
  }

  recordServicePoll(servicesList, durationMs) {
    const list = Array.isArray(servicesList) ? servicesList : [];
    const running = list.filter(s => s && (s.Status === 4 || s.Status === 'Running')).length;
    this.services = {
      total: list.length,
      running,
      stopped: Math.max(0, list.length - running),
      lastPollMs: typeof durationMs === 'number' ? Number(durationMs.toFixed(1)) : 0,
      lastPolledAt: new Date().toISOString()
    };
  }

  recordError(message) {
    const entry = {
      timestamp: new Date().toISOString(),
      message: String(message || 'Unknown error').slice(0, 300)
    };
    this.recentErrors.unshift(entry);
    if (this.recentErrors.length > MAX_ERROR_LOG) {
      this.recentErrors.pop();
    }
  }

  getEventLoopLagMs() {
    if (!this.loopMonitor) return 0;
    const meanNs = this.loopMonitor.mean || 0;
    const lagMs = meanNs / 1e6;
    if (!Number.isFinite(lagMs) || lagMs < 0) return 0;
    return Number(lagMs.toFixed(2));
  }

  getLatencyStats() {
    if (this.latencySamples.length === 0) {
      return { avgMs: 0, p95Ms: 0, maxMs: 0 };
    }
    const sorted = [...this.latencySamples].sort((a, b) => a - b);
    const sum = sorted.reduce((acc, v) => acc + v, 0);
    const avgMs = Number((sum / sorted.length).toFixed(2));
    const p95Idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
    const p95Ms = sorted[p95Idx];
    const maxMs = sorted[sorted.length - 1];
    return { avgMs, p95Ms, maxMs };
  }

  computeHealthStatus(memInfo, eventLoopLagMs, errorRatePercent) {
    const reasons = [];
    let status = 'healthy';

    if (eventLoopLagMs > 250 || errorRatePercent > 25) {
      status = 'unhealthy';
    } else if (eventLoopLagMs > 80 || errorRatePercent > 5 || memInfo.heapPercent > 90) {
      status = 'degraded';
    }

    if (eventLoopLagMs > 80) reasons.push(`High event loop lag (${eventLoopLagMs}ms)`);
    if (errorRatePercent > 5) reasons.push(`Elevated error rate (${errorRatePercent}%)`);
    if (memInfo.heapPercent > 90) reasons.push(`High V8 heap utilization (${memInfo.heapPercent}%)`);

    return { status, reasons };
  }

  snapshot(systemStats = null) {
    const mem = process.memoryUsage();
    const rssMB = Number((mem.rss / (1024 * 1024)).toFixed(1));
    const heapUsedMB = Number((mem.heapUsed / (1024 * 1024)).toFixed(1));
    const heapTotalMB = Number((mem.heapTotal / (1024 * 1024)).toFixed(1));
    const heapPercent = heapTotalMB > 0 ? Math.round((heapUsedMB / heapTotalMB) * 100) : 0;

    const uptimeSeconds = Math.floor((Date.now() - this.startedAtMs) / 1000);
    const eventLoopLagMs = this.getEventLoopLagMs();
    const latency = this.getLatencyStats();
    const errorRatePercent = this.requests.total > 0
      ? Number(((this.requests.errors / this.requests.total) * 100).toFixed(2))
      : 0;

    const cpuDelta = process.cpuUsage(this.lastCpuUsage);
    this.lastCpuUsage = process.cpuUsage();

    const health = this.computeHealthStatus({ heapPercent }, eventLoopLagMs, errorRatePercent);

    const osTotalMem = os.totalmem();
    const osFreeMem = os.freemem();
    const osUsedMem = osTotalMem - osFreeMem;

    const payload = {
      app: {
        name: this.appName,
        version: this.appVersion,
        mode: this.runtimeMode,
        startedAt: this.startedAt.toISOString(),
        uptimeSeconds,
        uptimeFormatted: formatDuration(uptimeSeconds)
      },
      status: health.status,
      reasons: health.reasons,
      timestamp: new Date().toISOString(),
      process: {
        pid: process.pid,
        platform: process.platform,
        arch: process.arch,
        nodeVersion: process.version,
        electronVersion: process.versions.electron || null,
        rssMB,
        heapUsedMB,
        heapTotalMB,
        heapPercent,
        eventLoopLagMs,
        cpuUserMs: Math.round(cpuDelta.user / 1000),
        cpuSystemMs: Math.round(cpuDelta.system / 1000)
      },
      requests: {
        total: this.requests.total,
        errors: this.requests.errors,
        errorRatePercent,
        latency,
        byRoute: { ...this.requests.byRoute }
      },
      actions: { ...this.actions },
      services: { ...this.services },
      system: systemStats || {
        hostname: os.hostname(),
        cpuCount: os.cpus().length,
        loadAvg: os.loadavg().map(v => Number(v.toFixed(2))),
        memory: {
          usedGB: (osUsedMem / (1024 * 1024 * 1024)).toFixed(1),
          totalGB: (osTotalMem / (1024 * 1024 * 1024)).toFixed(1),
          percent: Math.round((osUsedMem / osTotalMem) * 100)
        }
      },
      recentErrors: [...this.recentErrors],
      history: this.history
    };

    // Append compact trend point
    const point = {
      t: payload.timestamp,
      rssMB,
      heapUsedMB,
      lagMs: eventLoopLagMs,
      cpuPercent: systemStats && typeof systemStats.cpu === 'number' ? systemStats.cpu : 0
    };
    this.history.push(point);
    if (this.history.length > MAX_HISTORY_POINTS) {
      this.history.shift();
    }

    return payload;
  }

  toPrometheus(systemStats = null) {
    const snap = this.snapshot(systemStats);
    const lines = [
      '# HELP servicepulse_up Whether the ServicePulse application is up (1 = healthy/degraded, 0 = unhealthy)',
      '# TYPE servicepulse_up gauge',
      `servicepulse_up{mode="${snap.app.mode}",status="${snap.status}"} ${snap.status === 'unhealthy' ? 0 : 1}`,
      '# HELP servicepulse_uptime_seconds Application uptime in seconds',
      '# TYPE servicepulse_uptime_seconds counter',
      `servicepulse_uptime_seconds ${snap.app.uptimeSeconds}`,
      '# HELP servicepulse_process_resident_memory_bytes Process resident set size in bytes',
      '# TYPE servicepulse_process_resident_memory_bytes gauge',
      `servicepulse_process_resident_memory_bytes ${Math.round(snap.process.rssMB * 1024 * 1024)}`,
      '# HELP servicepulse_process_heap_used_bytes Process V8 heap used in bytes',
      '# TYPE servicepulse_process_heap_used_bytes gauge',
      `servicepulse_process_heap_used_bytes ${Math.round(snap.process.heapUsedMB * 1024 * 1024)}`,
      '# HELP servicepulse_event_loop_lag_ms Mean event loop delay in milliseconds',
      '# TYPE servicepulse_event_loop_lag_ms gauge',
      `servicepulse_event_loop_lag_ms ${snap.process.eventLoopLagMs}`,
      '# HELP servicepulse_requests_total Total tracked IPC/HTTP requests',
      '# TYPE servicepulse_requests_total counter',
      `servicepulse_requests_total ${snap.requests.total}`,
      '# HELP servicepulse_request_errors_total Total failed IPC/HTTP requests',
      '# TYPE servicepulse_request_errors_total counter',
      `servicepulse_request_errors_total ${snap.requests.errors}`,
      '# HELP servicepulse_request_latency_avg_ms Average request latency in milliseconds',
      '# TYPE servicepulse_request_latency_avg_ms gauge',
      `servicepulse_request_latency_avg_ms ${snap.requests.latency.avgMs}`,
      '# HELP servicepulse_services_total Number of discovered services',
      '# TYPE servicepulse_services_total gauge',
      `servicepulse_services_total ${snap.services.total}`,
      '# HELP servicepulse_services_running Number of running services',
      '# TYPE servicepulse_services_running gauge',
      `servicepulse_services_running ${snap.services.running}`
    ];
    return `${lines.join('\n')}\n`;
  }
}

function formatDuration(totalSeconds) {
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  const parts = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0 || days > 0) parts.push(`${hours}h`);
  if (minutes > 0 || hours > 0 || days > 0) parts.push(`${minutes}m`);
  parts.push(`${secs}s`);
  return parts.join(' ');
}

module.exports = {
  HealthMetricsCollector,
  formatDuration
};
