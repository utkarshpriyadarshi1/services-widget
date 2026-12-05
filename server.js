const http = require('http');
const os = require('os');
const path = require('path');
const fs = require('fs');
const { exec } = require('child_process');
const { HealthMetricsCollector, formatDuration } = require('./health-metrics');
const tiers = require('./tiers');

const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));

function createSystemHelpers() {
  let lastDiskStats = { freeGB: '0', totalGB: '0', percent: 0 };

  function getCPUTimes() {
    const cpus = os.cpus();
    let idle = 0;
    let total = 0;
    for (const cpu of cpus) {
      for (const type in cpu.times) {
        total += cpu.times[type];
      }
      idle += cpu.times.idle;
    }
    return { idle, total };
  }

  function getCPUUsage() {
    return new Promise((resolve) => {
      const start = getCPUTimes();
      setTimeout(() => {
        const end = getCPUTimes();
        const idleDiff = end.idle - start.idle;
        const totalDiff = end.total - start.total;
        if (totalDiff === 0) return resolve(0);
        const usage = 1 - idleDiff / totalDiff;
        resolve(Math.max(0, Math.min(100, Math.round(usage * 100))));
      }, 150);
    });
  }

  function getMemoryUsage() {
    const total = os.totalmem();
    const free = os.freemem();
    const used = total - free;
    const percent = total > 0 ? Math.round((used / total) * 100) : 0;
    return {
      usedGB: (used / (1024 * 1024 * 1024)).toFixed(1),
      totalGB: (total / (1024 * 1024 * 1024)).toFixed(1),
      percent
    };
  }

  function refreshDiskStats() {
    if (process.platform === 'win32') {
      const cmd = "[System.IO.DriveInfo]::GetDrives() | Where-Object {$_.Name -eq 'C:\\'} | Select-Object TotalSize, TotalFreeSpace | ConvertTo-Json";
      exec(`powershell -NoProfile -ExecutionPolicy Bypass -Command "${cmd}"`, (err, stdout) => {
        if (err || !stdout) return;
        try {
          const parsed = JSON.parse(stdout.trim());
          const data = Array.isArray(parsed) ? parsed[0] : parsed;
          if (data && data.TotalSize && data.TotalFreeSpace) {
            const size = parseInt(data.TotalSize, 10);
            const free = parseInt(data.TotalFreeSpace, 10);
            const used = size - free;
            lastDiskStats = {
              freeGB: (free / (1024 * 1024 * 1024)).toFixed(0),
              totalGB: (size / (1024 * 1024 * 1024)).toFixed(0),
              percent: size > 0 ? Math.round((used / size) * 100) : 0
            };
          }
        } catch (_) {}
      });
    } else if (typeof fs.statfsSync === 'function') {
      try {
        const stat = fs.statfsSync('/');
        const total = stat.blocks * stat.bsize;
        const free = stat.bavail * stat.bsize;
        const used = total - free;
        lastDiskStats = {
          freeGB: (free / (1024 * 1024 * 1024)).toFixed(1),
          totalGB: (total / (1024 * 1024 * 1024)).toFixed(1),
          percent: total > 0 ? Math.round((used / total) * 100) : 0
        };
      } catch (_) {}
    }
  }

  refreshDiskStats();

  async function getStats() {
    refreshDiskStats();
    const cpu = await getCPUUsage();
    const memory = getMemoryUsage();
    const uptime = formatDuration(Math.floor(os.uptime()));
    return {
      cpu,
      memory,
      disk: lastDiskStats,
      uptime,
      hostname: os.hostname(),
      platform: process.platform
    };
  }

  function getServices() {
    return new Promise((resolve) => {
      if (process.platform === 'win32') {
        const cmd = 'Get-Service | Select-Object -First 60 Name, Status, DisplayName, StartType | ConvertTo-Json';
        exec(`powershell -NoProfile -ExecutionPolicy Bypass -Command "${cmd}"`, { maxBuffer: 1024 * 1024 * 5 }, (err, stdout) => {
          if (err || !stdout) return resolve([]);
          try {
            const data = JSON.parse(stdout.trim());
            const list = Array.isArray(data) ? data : [data];
            resolve(list.filter(Boolean).map(s => ({
              Name: s.Name,
              DisplayName: s.DisplayName || s.Name,
              Status: s.Status,
              StartType: s.StartType,
              ProcessId: 0,
              MemoryBytes: 0
            })));
          } catch (_) {
            resolve([]);
          }
        });
      } else {
        // Cross-platform container/cloud process & daemon inspection
        exec('ps -eo pid,comm,rss --no-headers | head -n 30', (err, stdout) => {
          if (err || !stdout) {
            return resolve([
              { Name: 'servicepulse-api', DisplayName: 'ServicePulse API Runtime', Status: 4, StartType: 2, ProcessId: process.pid, MemoryBytes: process.memoryUsage().rss }
            ]);
          }
          const rows = stdout.trim().split('\n').filter(Boolean).map(line => {
            const parts = line.trim().split(/\s+/);
            const pid = parseInt(parts[0], 10) || 0;
            const comm = parts[1] || 'process';
            const rssKB = parseInt(parts[2], 10) || 0;
            return {
              Name: comm,
              DisplayName: `${comm} (PID ${pid})`,
              Status: 4,
              StartType: 2,
              ProcessId: pid,
              MemoryBytes: rssKB * 1024
            };
          });
          resolve(rows);
        });
      }
    });
  }

  function executeServiceAction(name, action, param) {
    return new Promise((resolve) => {
      if (process.platform !== 'win32') {
        return resolve({
          success: false,
          error: `Service mutation (${action}) on '${name}' requires Windows host privileges.`
        });
      }
      const safeName = String(name || '').replace(/'/g, "''");
      let cmd = '';
      if (action === 'Start') cmd = `Start-Service -Name '${safeName}'`;
      else if (action === 'Stop') cmd = `Stop-Service -Name '${safeName}' -Force`;
      else if (action === 'Restart') cmd = `Restart-Service -Name '${safeName}' -Force`;
      else if (action === 'SetStartupType') cmd = `Set-Service -Name '${safeName}' -StartupType ${param}`;
      else return resolve({ success: false, error: `Unsupported action: ${action}` });

      exec(`powershell -NoProfile -ExecutionPolicy Bypass -Command "${cmd}"`, (err, _stdout, stderr) => {
        if (err) {
          resolve({ success: false, error: stderr ? stderr.trim() : err.message });
        } else {
          resolve({ success: true });
        }
      });
    });
  }

  return { getStats, getServices, executeServiceAction };
}

function sendJson(res, statusCode, data) {
  const body = JSON.stringify(data, null, 2);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization'
  });
  res.end(body);
}

function sendHtml(res, statusCode, html) {
  res.writeHead(statusCode, {
    'Content-Type': 'text/html; charset=utf-8',
    'Access-Control-Allow-Origin': '*'
  });
  res.end(html);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', chunk => {
      raw += chunk;
      if (raw.length > 1024 * 64) {
        reject(new Error('Request body too large'));
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

function renderBackendWelcomeHtml(welcomeData) {
  const tierCards = welcomeData.tiers.map(t => `
    <div class="tier-card ${t.highlighted ? 'featured' : ''} ${t.id === welcomeData.activeTier.id ? 'active' : ''}">
      <div class="tier-head">
        <span class="tier-name">${t.name}</span>
        <span class="tier-badge">${t.badge}</span>
      </div>
      <div class="tier-price">$${t.monthlyPrice}<span>/mo</span></div>
      <p class="tier-tag">${t.tagline}</p>
      <ul>${t.features.map(f => `<li>${f}</li>`).join('')}</ul>
    </div>
  `).join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ServicePulse Backend — Welcome</title>
  <style>
    :root { --bg: #0b1120; --card: #111c33; --border: rgba(255,255,255,0.08); --text: #f8fafc; --sub: #94a3b8; --accent: #818cf8; --green: #10b981; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: system-ui, -apple-system, Segoe UI, sans-serif; background: radial-gradient(circle at top right, #1e1b4b, var(--bg) 55%); color: var(--text); min-height: 100vh; padding: 32px 20px; }
    .wrap { max-width: 1040px; margin: 0 auto; }
    .hero { background: var(--card); border: 1px solid var(--border); border-radius: 16px; padding: 32px; margin-bottom: 24px; }
    .pill { display: inline-flex; align-items: center; gap: 8px; padding: 4px 12px; border-radius: 999px; background: rgba(16,185,129,0.14); color: var(--green); font-size: 13px; font-weight: 600; margin-bottom: 14px; }
    h1 { font-size: 32px; margin-bottom: 10px; background: linear-gradient(135deg, #c7d2fe, #818cf8, #c084fc); -webkit-background-clip: text; -webkit-text-fill-color: transparent; }
    .subtitle { color: var(--sub); line-height: 1.6; max-width: 720px; margin-bottom: 22px; }
    .actions { display: flex; flex-wrap: wrap; gap: 12px; }
    .btn { text-decoration: none; padding: 10px 18px; border-radius: 10px; font-weight: 600; font-size: 14px; border: 1px solid var(--border); color: var(--text); background: rgba(255,255,255,0.04); }
    .btn.primary { background: #6366f1; border-color: #6366f1; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; margin-bottom: 24px; }
    .card, .tier-card { background: var(--card); border: 1px solid var(--border); border-radius: 14px; padding: 18px; }
    .card h3 { font-size: 14px; color: var(--sub); margin-bottom: 6px; }
    .card code { color: #a5b4fc; font-size: 13px; }
    h2 { font-size: 20px; margin: 24px 0 14px; }
    .tier-card.featured { border-color: rgba(129,140,248,0.55); }
    .tier-card.active { box-shadow: 0 0 0 1px var(--green); }
    .tier-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
    .tier-name { font-weight: 700; font-size: 18px; }
    .tier-badge { font-size: 11px; padding: 2px 8px; border-radius: 999px; background: rgba(129,140,248,0.16); color: #c7d2fe; }
    .tier-price { font-size: 26px; font-weight: 700; margin-bottom: 6px; }
    .tier-price span { font-size: 13px; color: var(--sub); font-weight: 400; }
    .tier-tag { font-size: 13px; color: var(--sub); margin-bottom: 12px; }
    .tier-card ul { list-style: none; display: flex; flex-direction: column; gap: 6px; font-size: 13px; color: #cbd5e1; }
    .tier-card li::before { content: "✓ "; color: var(--green); }
  </style>
</head>
<body>
  <div class="wrap">
    <section class="hero">
      <div class="pill">● Backend Online · v${welcomeData.version} · ${welcomeData.activeTier.name} Tier</div>
      <h1>Welcome to ServicePulse Backend</h1>
      <p class="subtitle">Real-time system telemetry, application health metrics, service control API, and multi-platform deployment gateway (Desktop, Docker, Kubernetes, Cloud VM, Serverless &amp; Kotlin Android).</p>
      <div class="actions">
        <a class="btn primary" href="/dashboard">Open Health Dashboard</a>
        <a class="btn" href="/api/health">Health Metrics JSON</a>
        <a class="btn" href="/metrics">Prometheus /metrics</a>
        <a class="btn" href="/api/tiers">Pricing Tiers API</a>
      </div>
    </section>

    <h2>Available API Endpoints</h2>
    <section class="grid">
      <div class="card"><h3>Welcome</h3><code>GET / · /welcome · /api/welcome</code></div>
      <div class="card"><h3>Health Probes</h3><code>GET /health · /healthz · /readyz</code></div>
      <div class="card"><h3>App Health &amp; Metrics</h3><code>GET /dashboard · /api/health · /metrics</code></div>
      <div class="card"><h3>System &amp; Services</h3><code>GET /api/stats · /api/services</code></div>
    </section>

    <h2>Pricing Tiers</h2>
    <section class="grid">${tierCards}</section>
  </div>
</body>
</html>`;
}

function renderDashboardHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ServicePulse — Application Health Dashboard</title>
  <style>
    :root { --bg: #0b1120; --card: #111c33; --border: rgba(255,255,255,0.08); --text: #f8fafc; --sub: #94a3b8; --green: #10b981; --amber: #f59e0b; --red: #f43f5e; --accent: #818cf8; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: system-ui, -apple-system, Segoe UI, sans-serif; background: var(--bg); color: var(--text); padding: 28px 20px; }
    .wrap { max-width: 1080px; margin: 0 auto; }
    header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 22px; }
    h1 { font-size: 24px; }
    .nav { display: flex; gap: 10px; align-items: center; }
    .nav a, button { color: var(--text); background: var(--card); border: 1px solid var(--border); padding: 8px 14px; border-radius: 8px; text-decoration: none; font-size: 13px; cursor: pointer; }
    .badge { padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; text-transform: uppercase; }
    .healthy { background: rgba(16,185,129,0.15); color: var(--green); }
    .degraded { background: rgba(245,158,11,0.15); color: var(--amber); }
    .unhealthy { background: rgba(244,63,94,0.15); color: var(--red); }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 14px; margin-bottom: 20px; }
    .card { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 16px; }
    .label { font-size: 12px; color: var(--sub); margin-bottom: 6px; }
    .val { font-size: 24px; font-weight: 700; }
    .subval { font-size: 12px; color: var(--sub); margin-top: 4px; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 13px; }
    th, td { text-align: left; padding: 10px 8px; border-bottom: 1px solid var(--border); }
    th { color: var(--sub); font-weight: 600; }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div>
        <h1>Application Health Metrics Dashboard</h1>
        <p id="meta" class="subval">Loading telemetry...</p>
      </div>
      <div class="nav">
        <span id="status-badge" class="badge healthy">HEALTHY</span>
        <a href="/welcome">Welcome</a>
        <a href="/metrics" target="_blank">Prometheus</a>
        <button onclick="refreshAll()">Refresh</button>
      </div>
    </header>

    <section class="grid">
      <div class="card"><div class="label">App Uptime</div><div id="uptime" class="val">--</div><div id="mode" class="subval">Mode: --</div></div>
      <div class="card"><div class="label">Process Memory (RSS)</div><div id="rss" class="val">--</div><div id="heap" class="subval">Heap: --</div></div>
      <div class="card"><div class="label">Event Loop Lag</div><div id="lag" class="val">--</div><div id="latency" class="subval">Avg Latency: --</div></div>
      <div class="card"><div class="label">Requests &amp; Error Rate</div><div id="reqs" class="val">--</div><div id="err-rate" class="subval">Error Rate: 0%</div></div>
      <div class="card"><div class="label">Host CPU / RAM</div><div id="sys-cpu" class="val">--</div><div id="sys-ram" class="subval">RAM: --</div></div>
      <div class="card"><div class="label">Services Tracked</div><div id="svc-count" class="val">--</div><div id="svc-running" class="subval">Running: --</div></div>
    </section>

    <section class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <h2 style="font-size:16px;">Active Services &amp; Processes</h2>
        <span id="tier-pill" class="subval">Active Tier: Freemium</span>
      </div>
      <table>
        <thead><tr><th>Name</th><th>Display Name</th><th>Status</th><th>PID</th><th>Memory</th></tr></thead>
        <tbody id="svc-rows"><tr><td colspan="5">Loading...</td></tr></tbody>
      </table>
    </section>
  </div>

  <script>
    async function refreshAll() {
      const [healthRes, statsRes, svcRes, tierRes] = await Promise.all([
        fetch('/api/health').then(r => r.json()),
        fetch('/api/stats').then(r => r.json()),
        fetch('/api/services').then(r => r.json()),
        fetch('/api/tiers').then(r => r.json())
      ]);

      const badge = document.getElementById('status-badge');
      badge.textContent = healthRes.status.toUpperCase();
      badge.className = 'badge ' + healthRes.status;

      document.getElementById('meta').textContent = healthRes.app.name + ' v' + healthRes.app.version + ' · Node ' + healthRes.process.nodeVersion + ' · PID ' + healthRes.process.pid;
      document.getElementById('uptime').textContent = healthRes.app.uptimeFormatted;
      document.getElementById('mode').textContent = 'Mode: ' + healthRes.app.mode + ' (' + healthRes.process.platform + ')';
      document.getElementById('rss').textContent = healthRes.process.rssMB + ' MB';
      document.getElementById('heap').textContent = 'Heap: ' + healthRes.process.heapUsedMB + ' / ' + healthRes.process.heapTotalMB + ' MB (' + healthRes.process.heapPercent + '%)';
      document.getElementById('lag').textContent = healthRes.process.eventLoopLagMs + ' ms';
      document.getElementById('latency').textContent = 'Avg: ' + healthRes.requests.latency.avgMs + ' ms · P95: ' + healthRes.requests.latency.p95Ms + ' ms';
      document.getElementById('reqs').textContent = String(healthRes.requests.total);
      document.getElementById('err-rate').textContent = 'Errors: ' + healthRes.requests.errors + ' (' + healthRes.requests.errorRatePercent + '%)';
      document.getElementById('sys-cpu').textContent = statsRes.cpu + '% CPU';
      document.getElementById('sys-ram').textContent = 'RAM: ' + statsRes.memory.usedGB + '/' + statsRes.memory.totalGB + ' GB (' + statsRes.memory.percent + '%)';

      const list = Array.isArray(svcRes.services) ? svcRes.services : [];
      const running = list.filter(s => s.Status === 4 || s.Status === 'Running').length;
      document.getElementById('svc-count').textContent = String(list.length);
      document.getElementById('svc-running').textContent = 'Running: ' + running;
      document.getElementById('tier-pill').textContent = 'Active Tier: ' + (tierRes.activeTier ? tierRes.activeTier.name : 'Freemium');

      const tbody = document.getElementById('svc-rows');
      tbody.innerHTML = list.slice(0, 25).map(s => {
        const isRun = s.Status === 4 || s.Status === 'Running';
        const mb = s.MemoryBytes ? (s.MemoryBytes / (1024 * 1024)).toFixed(1) + ' MB' : '--';
        return '<tr><td>' + (s.Name || '') + '</td><td>' + (s.DisplayName || '') + '</td><td>' + (isRun ? 'Running' : 'Stopped') + '</td><td>' + (s.ProcessId || '-') + '</td><td>' + mb + '</td></tr>';
      }).join('') || '<tr><td colspan="5">No services reported.</td></tr>';
    }
    refreshAll();
    setInterval(refreshAll, 5000);
  </script>
</body>
</html>`;
}

function createRequestHandler(options = {}) {
  const mode = options.mode || process.env.SERVICEPULSE_MODE || 'backend';
  const collector = options.collector || new HealthMetricsCollector({
    name: pkg.productName || 'ServicePulse',
    version: pkg.version,
    mode
  });
  const sys = options.systemHelpers || createSystemHelpers();

  return async function handleRequest(req, res) {
    const startNs = process.hrtime.bigint();
    const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = urlObj.pathname;
    let isError = false;

    try {
      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization'
        });
        return res.end();
      }

      if (req.method === 'GET' && (pathname === '/' || pathname === '/welcome' || pathname === '/api/welcome')) {
        const welcomeData = {
          service: 'ServicePulse Backend',
          version: pkg.version,
          mode,
          status: 'online',
          message: 'Welcome to ServicePulse! System monitoring, service control, health metrics & tiered plans API.',
          activeTier: tiers.getActiveTier(),
          tiers: tiers.getAllTiers(),
          endpoints: {
            welcomeHtml: '/welcome',
            welcomeJson: '/api/welcome',
            dashboard: '/dashboard',
            healthProbe: '/healthz',
            readinessProbe: '/readyz',
            healthMetrics: '/api/health',
            prometheusMetrics: '/metrics',
            systemStats: '/api/stats',
            services: '/api/services',
            pricingTiers: '/api/tiers'
          }
        };

        const accept = req.headers.accept || '';
        if (pathname !== '/api/welcome' && accept.includes('text/html')) {
          return sendHtml(res, 200, renderBackendWelcomeHtml(welcomeData));
        }
        return sendJson(res, 200, welcomeData);
      }

      if (req.method === 'GET' && pathname === '/dashboard') {
        return sendHtml(res, 200, renderDashboardHtml());
      }

      if (req.method === 'GET' && (pathname === '/health' || pathname === '/healthz' || pathname === '/readyz')) {
        const snap = collector.snapshot();
        const statusCode = snap.status === 'unhealthy' ? 503 : 200;
        return sendJson(res, statusCode, {
          status: snap.status,
          uptimeSeconds: snap.app.uptimeSeconds,
          timestamp: snap.timestamp,
          version: pkg.version
        });
      }

      if (req.method === 'GET' && pathname === '/api/health') {
        const stats = await sys.getStats();
        return sendJson(res, 200, collector.snapshot(stats));
      }

      if (req.method === 'GET' && pathname === '/metrics') {
        const stats = await sys.getStats();
        const prom = collector.toPrometheus(stats);
        res.writeHead(200, { 'Content-Type': 'text/plain; version=0.0.4; charset=utf-8' });
        return res.end(prom);
      }

      if (req.method === 'GET' && pathname === '/api/stats') {
        const stats = await sys.getStats();
        return sendJson(res, 200, stats);
      }

      if (req.method === 'GET' && pathname === '/api/services') {
        const t0 = Date.now();
        const services = await sys.getServices();
        collector.recordServicePoll(services, Date.now() - t0);
        return sendJson(res, 200, { count: services.length, services });
      }

      if (req.method === 'POST' && pathname.startsWith('/api/services/')) {
        const parts = pathname.split('/').filter(Boolean); // ['api', 'services', name, action]
        if (parts.length === 4) {
          const serviceName = decodeURIComponent(parts[2]);
          const action = decodeURIComponent(parts[3]);
          const body = await readJsonBody(req);
          const result = await sys.executeServiceAction(serviceName, action, body.param);
          collector.recordAction(action, result.success, result.error);
          return sendJson(res, result.success ? 200 : 400, result);
        }
      }

      if (req.method === 'GET' && pathname === '/api/tiers') {
        return sendJson(res, 200, {
          activeTier: tiers.getActiveTier(),
          tiers: tiers.getAllTiers()
        });
      }

      if (req.method === 'POST' && pathname === '/api/tiers/select') {
        const body = await readJsonBody(req);
        const result = tiers.setActiveTier(body.tierId);
        return sendJson(res, result.success ? 200 : 400, result);
      }

      isError = true;
      return sendJson(res, 404, { error: 'Not Found', path: pathname });
    } catch (err) {
      isError = true;
      collector.recordError(err.message);
      return sendJson(res, 500, { error: err.message || 'Internal Server Error' });
    } finally {
      const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
      collector.recordRequest(pathname, durationMs, isError);
    }
  };
}

function createAppServer(options = {}) {
  const handler = createRequestHandler(options);
  return http.createServer(handler);
}

if (require.main === module) {
  const port = parseInt(process.env.PORT || '3000', 10);
  const host = process.env.HOST || '0.0.0.0';
  const server = createAppServer({ mode: process.env.SERVICEPULSE_MODE || 'backend' });
  server.listen(port, host, () => {
    console.log(`ServicePulse Backend listening on http://${host}:${port}`);
    console.log(`Welcome Page: http://localhost:${port}/welcome`);
    console.log(`Health Dashboard: http://localhost:${port}/dashboard`);
  });
}

module.exports = {
  createAppServer,
  createRequestHandler,
  createSystemHelpers
};
