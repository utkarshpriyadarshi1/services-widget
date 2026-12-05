const test = require('node:test');
const assert = require('node:assert/strict');
const { HealthMetricsCollector } = require('./health-metrics');
const tiers = require('./tiers');
const { createAppServer } = require('./server');
const serverless = require('./deploy/serverless/handler');

test('Pricing tiers include Freemium, Basic, Pro, and Max', () => {
  const all = tiers.getAllTiers();
  assert.deepEqual(all.map(t => t.id), ['freemium', 'basic', 'pro', 'max']);
  assert.equal(all[0].monthlyPrice, 0);
  assert.equal(all[1].monthlyPrice, 5);
  assert.equal(all[2].monthlyPrice, 15);
  assert.equal(all[3].monthlyPrice, 39);

  const res = tiers.setActiveTier('pro');
  assert.equal(res.success, true);
  assert.equal(tiers.getActiveTier().id, 'pro');

  const bad = tiers.setActiveTier('enterprise-unknown');
  assert.equal(bad.success, false);

  tiers.setActiveTier('freemium');
});

test('HealthMetricsCollector tracks requests, actions, services, and Prometheus output', () => {
  const collector = new HealthMetricsCollector({ name: 'ServicePulse', version: '1.0.1', mode: 'test' });
  collector.recordRequest('/api/health', 12.5, false);
  collector.recordRequest('/api/fail', 40.0, true);
  collector.recordAction('Start', true);
  collector.recordServicePoll([{ Name: 'wuauserv', Status: 4 }, { Name: 'spooler', Status: 1 }], 55);

  const snap = collector.snapshot({ cpu: 22, memory: { usedGB: '4.0', totalGB: '16.0', percent: 25 } });
  assert.equal(snap.app.mode, 'test');
  assert.equal(snap.requests.total, 2);
  assert.equal(snap.requests.errors, 1);
  assert.equal(snap.actions.succeeded, 1);
  assert.equal(snap.services.total, 2);
  assert.equal(snap.services.running, 1);
  assert.equal(snap.recentErrors.length, 0);
  assert.ok(['healthy', 'degraded', 'unhealthy'].includes(snap.status));

  const prom = collector.toPrometheus();
  assert.match(prom, /servicepulse_up\{mode="test"/);
  assert.match(prom, /servicepulse_requests_total 2/);
  assert.match(prom, /servicepulse_services_running 1/);
});

test('HTTP backend serves welcome pages, health dashboard, metrics, and tiers APIs', async () => {
  const server = createAppServer({ mode: 'test-http' });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // HTML Welcome page
    const htmlRes = await fetch(`${baseUrl}/welcome`, { headers: { Accept: 'text/html' } });
    assert.equal(htmlRes.status, 200);
    const htmlBody = await htmlRes.text();
    assert.match(htmlBody, /Welcome to ServicePulse Backend/);

    // JSON Welcome endpoint
    const jsonWelcome = await fetch(`${baseUrl}/api/welcome`).then(r => r.json());
    assert.equal(jsonWelcome.status, 'online');
    assert.equal(jsonWelcome.tiers.length, 4);

    // Health Dashboard HTML
    const dashRes = await fetch(`${baseUrl}/dashboard`);
    assert.equal(dashRes.status, 200);
    assert.match(await dashRes.text(), /Application Health Metrics Dashboard/);

    // Health probes
    const probe = await fetch(`${baseUrl}/healthz`).then(r => r.json());
    assert.ok(['healthy', 'degraded'].includes(probe.status));

    // App Health JSON
    const health = await fetch(`${baseUrl}/api/health`).then(r => r.json());
    assert.equal(health.app.mode, 'test-http');
    assert.ok(typeof health.process.rssMB === 'number');

    // Prometheus metrics
    const promRes = await fetch(`${baseUrl}/metrics`);
    assert.equal(promRes.status, 200);
    assert.match(await promRes.text(), /servicepulse_uptime_seconds/);

    // System stats
    const stats = await fetch(`${baseUrl}/api/stats`).then(r => r.json());
    assert.ok(typeof stats.cpu === 'number');
    assert.ok(stats.memory && stats.memory.totalGB);

    // Pricing tiers & selection
    const selectRes = await fetch(`${baseUrl}/api/tiers/select`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tierId: 'max' })
    }).then(r => r.json());
    assert.equal(selectRes.success, true);
    assert.equal(selectRes.tier.id, 'max');

    // 404 handling
    const notFound = await fetch(`${baseUrl}/non-existent-route`);
    assert.equal(notFound.status, 404);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('Serverless handler processes API Gateway events without binding a port', async () => {
  const resWelcome = await serverless.handler({
    requestContext: { http: { method: 'GET' } },
    rawPath: '/api/welcome'
  });
  assert.equal(resWelcome.statusCode, 200);
  const welcomeJson = JSON.parse(resWelcome.body);
  assert.equal(welcomeJson.mode, 'serverless');

  const resHealth = await serverless.handler({
    httpMethod: 'GET',
    path: '/healthz'
  });
  assert.equal(resHealth.statusCode, 200);

  const resTier = await serverless.handler({
    httpMethod: 'POST',
    path: '/api/tiers/select',
    body: JSON.stringify({ tierId: 'basic' })
  });
  assert.equal(resTier.statusCode, 200);
  assert.equal(JSON.parse(resTier.body).tier.id, 'basic');
});
