// Cache elements
const cpuRing = document.getElementById('cpu-ring');
const cpuValue = document.getElementById('cpu-value');
const ramRing = document.getElementById('ram-ring');
const ramValue = document.getElementById('ram-value');
const ramDetails = document.getElementById('ram-details');
const diskRing = document.getElementById('disk-ring');
const diskValue = document.getElementById('disk-value');
const diskDetails = document.getElementById('disk-details');
const uptimeText = document.getElementById('uptime-text');
const headerHealthDot = document.getElementById('header-health-dot');
const tierPillBtn = document.getElementById('tier-pill-btn');

const adminBanner = document.getElementById('admin-banner');
const elevateBtn = document.getElementById('elevate-btn');
const exitBtn = document.getElementById('exit-btn');
const minimizeBtn = document.getElementById('minimize-btn');
const refreshBtn = document.getElementById('refresh-btn');
const pinBtn = document.getElementById('pin-btn');
const logsBtn = document.getElementById('logs-btn');
const welcomeBtn = document.getElementById('welcome-btn');

const searchInput = document.getElementById('search-input');
const clearSearchBtn = document.getElementById('clear-search-btn');
const filterTabs = document.querySelectorAll('.filter-tab');
const servicesList = document.getElementById('services-list');

const viewTabs = document.querySelectorAll('.view-tab');
const viewPanels = document.querySelectorAll('.view-panel');

// Health Dashboard elements
const healthStatusBadge = document.getElementById('health-status-badge');
const healthAppVersion = document.getElementById('health-app-version');
const healthRuntimeMeta = document.getElementById('health-runtime-meta');
const hmRss = document.getElementById('hm-rss');
const hmHeap = document.getElementById('hm-heap');
const hmLag = document.getElementById('hm-lag');
const hmLatency = document.getElementById('hm-latency');
const hmRequests = document.getElementById('hm-requests');
const hmErrors = document.getElementById('hm-errors');
const hmServices = document.getElementById('hm-services');
const hmPoll = document.getElementById('hm-poll');
const hmActionsSummary = document.getElementById('hm-actions-summary');
const meterCpu = document.getElementById('meter-cpu');
const meterCpuVal = document.getElementById('meter-cpu-val');
const meterRam = document.getElementById('meter-ram');
const meterRamVal = document.getElementById('meter-ram-val');
const meterHeap = document.getElementById('meter-heap');
const meterHeapVal = document.getElementById('meter-heap-val');
const healthErrorsList = document.getElementById('health-errors-list');
const exportHealthBtn = document.getElementById('export-health-btn');
const refreshHealthBtn = document.getElementById('refresh-health-btn');

// Plans elements
const tiersListEl = document.getElementById('tiers-list');
const billMonthlyBtn = document.getElementById('bill-monthly-btn');
const billAnnualBtn = document.getElementById('bill-annual-btn');

// Welcome elements
const welcomeVersionPill = document.getElementById('welcome-version-pill');
const welcomeAdminPill = document.getElementById('welcome-admin-pill');
const welcomeTierPill = document.getElementById('welcome-tier-pill');
const welcomeStartBtn = document.getElementById('welcome-start-btn');
const welcomeHealthBtn = document.getElementById('welcome-health-btn');
const welcomePlansBtn = document.getElementById('welcome-plans-btn');

// Configuration
const RING_CIRCUMFERENCE = 145; // 2 * pi * r (2 * 3.14159 * 23)
const WELCOMED_STORAGE_KEY = 'servicepulse_welcomed';
const TIER_STORAGE_KEY = 'servicepulse_active_tier';

// In-Memory Cache
let servicesCache = [];
let activeFilter = 'all';
let searchKeyword = '';
let isAdmin = false;
let statsInterval = null;
let servicesInterval = null;
let healthInterval = null;
let isRefreshing = false;
let activeView = 'monitor';
let billingCycle = 'monthly';
let tiersCache = [];
let activeTier = null;
let lastHealthSnapshot = null;

// Show a glassmorphic toast notification
function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;

  const icon = document.createElement('i');
  icon.className = type === 'success'
    ? 'fa-solid fa-circle-check toast-icon'
    : 'fa-solid fa-circle-exclamation toast-icon';

  const msgSpan = document.createElement('span');
  msgSpan.className = 'toast-message';
  msgSpan.textContent = message;

  toast.appendChild(icon);
  toast.appendChild(msgSpan);
  container.appendChild(toast);

  // Remove toast after animation finishes (4s total)
  setTimeout(() => {
    toast.remove();
  }, 4000);
}

// Switch between Monitor, Health, Plans, and Welcome views
function switchView(viewName) {
  activeView = viewName;
  viewTabs.forEach(tab => {
    tab.classList.toggle('active', tab.getAttribute('data-view') === viewName);
  });
  viewPanels.forEach(panel => {
    panel.classList.toggle('active', panel.id === `view-${viewName}`);
  });

  if (viewName === 'health') {
    updateHealthDashboard();
  } else if (viewName === 'plans') {
    loadAndRenderTiers();
  } else if (viewName === 'monitor') {
    localStorage.setItem(WELCOMED_STORAGE_KEY, '1');
  }
}

// Initialize
async function init() {
  // Sync Always on Top state
  try {
    const isAlwaysTop = await window.api.isAlwaysOnTop();
    if (isAlwaysTop) {
      pinBtn.classList.add('active');
    } else {
      pinBtn.classList.remove('active');
    }
  } catch (err) {
    console.error('Failed to sync always on top:', err);
  }

  // Check admin rights
  isAdmin = await window.api.checkAdmin();
  if (!isAdmin) {
    adminBanner.classList.remove('hidden');
  }

  // Load app metadata & saved tier
  try {
    const savedTier = localStorage.getItem(TIER_STORAGE_KEY);
    if (savedTier) {
      await window.api.setActiveTier(savedTier);
    }
    const appInfo = await window.api.getAppInfo();
    if (appInfo) {
      if (welcomeVersionPill) welcomeVersionPill.textContent = `v${appInfo.version}`;
      if (welcomeAdminPill) {
        welcomeAdminPill.textContent = appInfo.isAdmin ? 'Admin Elevated' : 'Standard User';
      }
      if (appInfo.activeTier) {
        syncTierDisplay(appInfo.activeTier);
      }
    }
  } catch (err) {
    console.error('Failed to load app info:', err);
  }

  // Navigation & Welcome Listeners
  viewTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      switchView(tab.getAttribute('data-view'));
    });
  });

  tierPillBtn.addEventListener('click', () => switchView('plans'));
  welcomeBtn.addEventListener('click', () => switchView('welcome'));

  welcomeStartBtn.addEventListener('click', () => {
    localStorage.setItem(WELCOMED_STORAGE_KEY, '1');
    switchView('monitor');
  });
  welcomeHealthBtn.addEventListener('click', () => {
    localStorage.setItem(WELCOMED_STORAGE_KEY, '1');
    switchView('health');
  });
  welcomePlansBtn.addEventListener('click', () => {
    localStorage.setItem(WELCOMED_STORAGE_KEY, '1');
    switchView('plans');
  });

  // Billing Cycle Listeners
  [billMonthlyBtn, billAnnualBtn].forEach(btn => {
    btn.addEventListener('click', () => {
      billingCycle = btn.getAttribute('data-cycle');
      billMonthlyBtn.classList.toggle('active', billingCycle === 'monthly');
      billAnnualBtn.classList.toggle('active', billingCycle === 'annual');
      renderTiers();
    });
  });

  // Health Dashboard Listeners
  refreshHealthBtn.addEventListener('click', () => updateHealthDashboard());
  exportHealthBtn.addEventListener('click', async () => {
    try {
      const snap = lastHealthSnapshot || await window.api.getHealthMetrics();
      await navigator.clipboard.writeText(JSON.stringify(snap, null, 2));
      showToast('Health metrics JSON copied to clipboard.', 'success');
    } catch (err) {
      showToast('Failed to copy health metrics.', 'error');
    }
  });

  // Setup Header Event Listeners
  pinBtn.addEventListener('click', async () => {
    const isCurrentlyTop = pinBtn.classList.contains('active');
    const targetState = !isCurrentlyTop;
    const success = await window.api.setAlwaysOnTop(targetState);
    if (success) {
      if (targetState) {
        pinBtn.classList.add('active');
        showToast('Always on Top enabled.', 'success');
      } else {
        pinBtn.classList.remove('active');
        showToast('Always on Top disabled.', 'success');
      }
    } else {
      showToast('Failed to toggle Always on Top.', 'error');
    }
  });

  logsBtn.addEventListener('click', async () => {
    const success = await window.api.openLogFile();
    if (success) {
      showToast('Opened log file.', 'success');
    } else {
      showToast('Failed to open log file.', 'error');
    }
  });

  exitBtn.addEventListener('click', () => {
    window.api.closeApp();
  });

  minimizeBtn.addEventListener('click', () => {
    window.api.minimizeApp();
  });

  elevateBtn.addEventListener('click', () => {
    window.api.relaunchAsAdmin();
  });

  refreshBtn.addEventListener('click', async () => {
    if (isRefreshing) return;
    isRefreshing = true;
    refreshBtn.classList.add('spinning');

    await updateAllData();
    if (activeView === 'health') {
      await updateHealthDashboard();
    }

    // Smooth animation duration minimum of 500ms
    setTimeout(() => {
      refreshBtn.classList.remove('spinning');
      isRefreshing = false;
    }, 500);
  });

  searchInput.addEventListener('input', (e) => {
    searchKeyword = e.target.value.toLowerCase().trim();
    if (searchKeyword.length > 0) {
      clearSearchBtn.classList.remove('hidden');
    } else {
      clearSearchBtn.classList.add('hidden');
    }
    renderServicesList();
  });

  clearSearchBtn.addEventListener('click', () => {
    searchInput.value = '';
    searchKeyword = '';
    clearSearchBtn.classList.add('hidden');
    searchInput.focus();
    renderServicesList();
  });

  filterTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      filterTabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      activeFilter = tab.getAttribute('data-filter');
      renderServicesList();
    });
  });

  // Listen for window visibility changes from Main Process
  window.api.onVisibilityChange((isVisible) => {
    if (isVisible) {
      updateAllData();
      if (activeView === 'health') {
        updateHealthDashboard();
      }
      startPolling();
    } else {
      stopPolling();
    }
  });

  // Show Welcome on very first launch
  if (!localStorage.getItem(WELCOMED_STORAGE_KEY)) {
    switchView('welcome');
  }

  // Initial load
  await Promise.all([
    updateAllData(),
    loadAndRenderTiers(),
    updateHealthDashboard()
  ]);
}

function syncTierDisplay(tier) {
  if (!tier) return;
  activeTier = tier;
  tierPillBtn.textContent = tier.name;
  if (welcomeTierPill) {
    welcomeTierPill.textContent = `${tier.name} Tier`;
  }
}

// Update all stats and services
async function updateAllData() {
  await Promise.all([
    updateStats(),
    updateServices()
  ]);
}

// Start polling timers when widget is active
function startPolling() {
  stopPolling(); // Clear existing to prevent duplicates
  const pollMs = activeTier && activeTier.limits ? activeTier.limits.pollIntervalMs : 2000;
  statsInterval = setInterval(updateStats, Math.max(1000, pollMs));
  servicesInterval = setInterval(updateServices, 10000);
  healthInterval = setInterval(() => {
    if (activeView === 'health') {
      updateHealthDashboard();
    }
  }, 3000);
}

// Stop polling timers when widget is hidden to save CPU/resources
function stopPolling() {
  if (statsInterval) {
    clearInterval(statsInterval);
    statsInterval = null;
  }
  if (servicesInterval) {
    clearInterval(servicesInterval);
    servicesInterval = null;
  }
  if (healthInterval) {
    clearInterval(healthInterval);
    healthInterval = null;
  }
}

// Update stats dials
async function updateStats() {
  try {
    const stats = await window.api.getStats();

    // CPU
    setProgress(cpuRing, cpuValue, stats.cpu);

    // RAM
    setProgress(ramRing, ramValue, stats.memory.percent);
    ramDetails.textContent = `${stats.memory.usedGB}/${stats.memory.totalGB} GB`;

    // Disk
    setProgress(diskRing, diskValue, stats.disk.percent);
    diskDetails.textContent = `C: ${stats.disk.freeGB} GB Free`;

    // Uptime
    uptimeText.innerHTML = `<i class="fa-regular fa-clock"></i> Uptime: ${stats.uptime}`;
  } catch (error) {
    console.error('Error fetching stats:', error);
  }
}

// Helper to set progress on rings
function setProgress(circle, textElement, percent) {
  const offset = RING_CIRCUMFERENCE - (percent / 100) * RING_CIRCUMFERENCE;
  circle.style.strokeDashoffset = offset;
  textElement.textContent = `${percent}%`;
}

// Fetch services from backend
async function updateServices() {
  try {
    const services = await window.api.getServices();
    if (services && services.length > 0) {
      servicesCache = services;
      renderServicesList();
    }
  } catch (error) {
    console.error('Error fetching services:', error);
  }
}

// Update Application Health Dashboard
async function updateHealthDashboard() {
  try {
    const snap = await window.api.getHealthMetrics();
    lastHealthSnapshot = snap;

    const status = snap.status || 'healthy';
    headerHealthDot.textContent = status.toUpperCase();
    headerHealthDot.className = `header-health-pill ${status}`;

    healthStatusBadge.textContent = status.toUpperCase();
    healthStatusBadge.className = `health-badge ${status}`;
    healthAppVersion.textContent = `v${snap.app.version}`;
    healthRuntimeMeta.textContent = `App Uptime: ${snap.app.uptimeFormatted} · Node ${snap.process.nodeVersion}`;

    hmRss.textContent = `${snap.process.rssMB} MB`;
    hmHeap.textContent = `Heap: ${snap.process.heapUsedMB}/${snap.process.heapTotalMB} MB`;
    hmLag.textContent = `${snap.process.eventLoopLagMs} ms`;
    hmLatency.textContent = `Avg IPC: ${snap.requests.latency.avgMs} ms`;
    hmRequests.textContent = String(snap.requests.total);
    hmErrors.textContent = `Errors: ${snap.requests.errors} (${snap.requests.errorRatePercent}%)`;
    hmServices.textContent = `${snap.services.running} / ${snap.services.total}`;
    hmPoll.textContent = `Last poll: ${snap.services.lastPollMs} ms`;
    hmActionsSummary.textContent = `${snap.actions.succeeded}/${snap.actions.total} actions OK`;

    const cpuPct = snap.system && typeof snap.system.cpu === 'number' ? snap.system.cpu : 0;
    const ramPct = snap.system && snap.system.memory ? snap.system.memory.percent : 0;
    const heapPct = snap.process.heapPercent || 0;

    meterCpu.style.width = `${cpuPct}%`;
    meterCpuVal.textContent = `${cpuPct}%`;
    meterRam.style.width = `${ramPct}%`;
    meterRamVal.textContent = `${ramPct}%`;
    meterHeap.style.width = `${heapPct}%`;
    meterHeapVal.textContent = `${heapPct}%`;

    if (snap.recentErrors && snap.recentErrors.length > 0) {
      healthErrorsList.innerHTML = '';
      snap.recentErrors.slice(0, 6).forEach(err => {
        const div = document.createElement('div');
        div.className = 'error-item';
        const time = err.timestamp ? err.timestamp.split('T')[1].slice(0, 8) : '';
        div.textContent = `[${time}] ${err.message}`;
        healthErrorsList.appendChild(div);
      });
    } else {
      healthErrorsList.innerHTML = '<div class="empty-inline">No errors recorded. Application running smoothly.</div>';
    }
  } catch (err) {
    console.error('Error updating health dashboard:', err);
  }
}

// Load and render Freemium / Basic / Pro / Max pricing tiers
async function loadAndRenderTiers() {
  try {
    const data = await window.api.getTiers();
    tiersCache = data.tiers || [];
    syncTierDisplay(data.activeTier);
    renderTiers();
  } catch (err) {
    console.error('Error loading pricing tiers:', err);
  }
}

function renderTiers() {
  if (!tiersListEl || tiersCache.length === 0) return;
  tiersListEl.innerHTML = '';

  tiersCache.forEach(tier => {
    const isCurrent = activeTier && activeTier.id === tier.id;
    const price = billingCycle === 'annual' ? tier.annualPrice : tier.monthlyPrice;
    const suffix = billingCycle === 'annual' ? '/yr' : '/mo';

    const card = document.createElement('div');
    card.className = `tier-card ${tier.highlighted ? 'highlighted' : ''} ${isCurrent ? 'current' : ''}`;

    const top = document.createElement('div');
    top.className = 'tier-top';

    const titleRow = document.createElement('div');
    titleRow.className = 'tier-title-row';

    const nameEl = document.createElement('span');
    nameEl.className = 'tier-name';
    nameEl.textContent = tier.name;

    const badgeEl = document.createElement('span');
    badgeEl.className = 'tier-badge';
    badgeEl.textContent = isCurrent ? 'Active' : tier.badge;

    titleRow.appendChild(nameEl);
    titleRow.appendChild(badgeEl);

    const priceEl = document.createElement('div');
    priceEl.className = 'tier-price';
    priceEl.innerHTML = `$${price}<span>${suffix}</span>`;

    top.appendChild(titleRow);
    top.appendChild(priceEl);

    const taglineEl = document.createElement('div');
    taglineEl.className = 'tier-tagline';
    taglineEl.textContent = tier.tagline;

    const featList = document.createElement('ul');
    featList.className = 'tier-features';
    tier.features.forEach(f => {
      const li = document.createElement('li');
      li.innerHTML = `<i class="fa-solid fa-check"></i> ${f}`;
      featList.appendChild(li);
    });

    const selectBtn = document.createElement('button');
    selectBtn.className = `tier-select-btn ${isCurrent ? 'active' : ''}`;
    selectBtn.disabled = isCurrent;
    selectBtn.textContent = isCurrent ? 'Current Plan' : `Switch to ${tier.name}`;

    selectBtn.addEventListener('click', async () => {
      const res = await window.api.setActiveTier(tier.id);
      if (res && res.success) {
        localStorage.setItem(TIER_STORAGE_KEY, tier.id);
        syncTierDisplay(res.tier);
        renderTiers();
        startPolling();
        showToast(`Switched to ${res.tier.name} tier.`, 'success');
      } else {
        showToast((res && res.error) || 'Failed to update tier.', 'error');
      }
    });

    card.appendChild(top);
    card.appendChild(taglineEl);
    card.appendChild(featList);
    card.appendChild(selectBtn);
    tiersListEl.appendChild(card);
  });
}

// Render service cards in the GUI
function renderServicesList() {
  // Filter cache
  const filtered = servicesCache.filter(s => {
    const displayName = (s.DisplayName || '').toLowerCase();
    const realName = (s.Name || '').toLowerCase();
    const pidStr = s.ProcessId ? String(s.ProcessId) : '';
    const matchesSearch = displayName.includes(searchKeyword) ||
                          realName.includes(searchKeyword) ||
                          pidStr.includes(searchKeyword);

    if (!matchesSearch) return false;

    if (activeFilter === 'running') {
      return s.Status === 4;
    } else if (activeFilter === 'stopped') {
      return s.Status !== 4;
    }

    return true;
  });

  if (filtered.length === 0) {
    servicesList.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon"><i class="fa-solid fa-magnifying-glass"></i></div>
        <span>No services found matching your criteria.</span>
      </div>
    `;
    return;
  }

  // Build list HTML
  servicesList.innerHTML = '';
  filtered.forEach(s => {
    const isRunning = s.Status === 4;
    const startType = s.StartType; // 2=Auto, 3=Manual, 4=Disabled

    const card = document.createElement('div');
    card.className = 'service-card';

    // Header Row
    const header = document.createElement('div');
    header.className = 'service-card-header';

    const titleBlock = document.createElement('div');
    titleBlock.className = 'service-title-block';

    const dispName = document.createElement('span');
    dispName.className = 'service-display-name';
    dispName.textContent = s.DisplayName || s.Name;
    dispName.title = s.DisplayName || s.Name;

    const rName = document.createElement('span');
    rName.className = 'service-real-name';
    rName.textContent = s.Name;

    titleBlock.appendChild(dispName);
    titleBlock.appendChild(rName);

    // Status Badge & Usage Stats Container
    const badgeContainer = document.createElement('div');
    badgeContainer.style.display = 'flex';
    badgeContainer.style.alignItems = 'center';
    badgeContainer.style.gap = '6px';

    // Display Memory and PID if running and available
    if (isRunning && s.ProcessId > 0) {
      const pidLabel = document.createElement('span');
      pidLabel.className = 'pid-label';
      pidLabel.textContent = `PID: ${s.ProcessId}`;
      badgeContainer.appendChild(pidLabel);

      if (s.MemoryBytes > 0) {
        const memMB = (s.MemoryBytes / (1024 * 1024)).toFixed(1);
        const memBadge = document.createElement('span');
        memBadge.className = 'mem-badge';
        memBadge.textContent = `${memMB} MB`;
        badgeContainer.appendChild(memBadge);
      }
    }

    const badge = document.createElement('div');
    badge.className = `status-badge ${isRunning ? 'running' : 'stopped'}`;

    const dot = document.createElement('div');
    dot.className = 'status-dot';

    const stateText = document.createElement('span');
    stateText.textContent = isRunning ? 'Running' : 'Stopped';

    badge.appendChild(dot);
    badge.appendChild(stateText);

    badgeContainer.appendChild(badge);

    header.appendChild(titleBlock);
    header.appendChild(badgeContainer);

    // Actions Row
    const actions = document.createElement('div');
    actions.className = 'service-actions';

    // Startup dropdown
    const startupWrapper = document.createElement('div');
    startupWrapper.className = 'startup-wrapper';

    const select = document.createElement('select');
    select.className = 'startup-select';
    select.title = 'Startup Type';
    select.disabled = !isAdmin;

    const optAuto = document.createElement('option');
    optAuto.value = 'Automatic';
    optAuto.textContent = 'Automatic';
    optAuto.selected = startType === 2;

    const optManual = document.createElement('option');
    optManual.value = 'Manual';
    optManual.textContent = 'Manual';
    optManual.selected = startType === 3;

    const optDisabled = document.createElement('option');
    optDisabled.value = 'Disabled';
    optDisabled.textContent = 'Disabled';
    optDisabled.selected = startType === 4;

    select.appendChild(optAuto);
    select.appendChild(optManual);
    select.appendChild(optDisabled);
    startupWrapper.appendChild(select);

    // Start/Stop Button
    const toggleBtn = document.createElement('button');
    toggleBtn.className = `action-btn ${isRunning ? 'stop-btn' : 'start-btn'}`;
    toggleBtn.innerHTML = isRunning
      ? '<i class="fa-solid fa-circle-stop"></i> Stop'
      : '<i class="fa-solid fa-play"></i> Start';
    toggleBtn.disabled = !isAdmin;

    // Restart Button
    const restartBtn = document.createElement('button');
    restartBtn.className = 'action-btn restart-btn';
    restartBtn.innerHTML = '<i class="fa-solid fa-arrows-rotate"></i> Restart';
    restartBtn.disabled = !isAdmin || !isRunning;

    // Event handlers
    toggleBtn.addEventListener('click', async () => {
      setLoading(card, true);
      const action = isRunning ? 'Stop' : 'Start';
      const res = await window.api.executeAction(s.Name, s.DisplayName || s.Name, action);
      setLoading(card, false);
      if (res.success) {
        showToast(`${s.DisplayName || s.Name} has been ${action === 'Stop' ? 'stopped' : 'started'}.`, 'success');
        updateServices();
      } else {
        showToast(`Failed to ${action.toLowerCase()} service: ${res.error}`, 'error');
      }
    });

    restartBtn.addEventListener('click', async () => {
      setLoading(card, true);
      const res = await window.api.executeAction(s.Name, s.DisplayName || s.Name, 'Restart');
      setLoading(card, false);
      if (res.success) {
        showToast(`Restarted ${s.DisplayName || s.Name} successfully.`, 'success');
        updateServices();
      } else {
        showToast(`Failed to restart service: ${res.error}`, 'error');
      }
    });

    select.addEventListener('change', async () => {
      setLoading(card, true);
      const res = await window.api.executeAction(s.Name, s.DisplayName || s.Name, 'SetStartupType', select.value);
      setLoading(card, false);
      if (res.success) {
        showToast(`Startup type of ${s.DisplayName || s.Name} set to ${select.value}.`, 'success');
        updateServices();
      } else {
        showToast(`Failed to set startup type: ${res.error}`, 'error');
        // Revert selection if failed
        select.value = startType === 2 ? 'Automatic' : (startType === 3 ? 'Manual' : 'Disabled');
      }
    });

    actions.appendChild(startupWrapper);
    actions.appendChild(toggleBtn);
    actions.appendChild(restartBtn);

    card.appendChild(header);
    card.appendChild(actions);

    servicesList.appendChild(card);
  });
}

// Toggle loading spinner on action execution
function setLoading(cardElement, isLoading) {
  const buttons = cardElement.querySelectorAll('.action-btn');
  const select = cardElement.querySelector('.startup-select');

  if (isLoading) {
    buttons.forEach(btn => {
      btn.disabled = true;
    });
    if (select) select.disabled = true;
  }
}

// Run boot sequence
document.addEventListener('DOMContentLoaded', init);
