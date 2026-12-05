// ServicePulse Pricing Tiers & Feature Catalog

const TIERS = [
  {
    id: 'freemium',
    name: 'Freemium',
    tagline: 'Essential local monitoring & service visibility',
    monthlyPrice: 0,
    annualPrice: 0,
    currency: 'USD',
    badge: 'Free Forever',
    highlighted: false,
    limits: {
      maxHosts: 1,
      pollIntervalMs: 2000,
      metricsRetentionHours: 1,
      apiAccess: false,
      prometheusExport: false,
      remoteDeployments: false
    },
    features: [
      'Real-time CPU, RAM & Disk C: rings',
      'Local Windows Services search & filter',
      'Basic Start / Stop / Restart controls',
      'Live App Health status check',
      'Community support'
    ]
  },
  {
    id: 'basic',
    name: 'Basic',
    tagline: 'Full local control & health history',
    monthlyPrice: 5,
    annualPrice: 49,
    currency: 'USD',
    badge: 'Starter',
    highlighted: false,
    limits: {
      maxHosts: 2,
      pollIntervalMs: 1500,
      metricsRetentionHours: 24,
      apiAccess: true,
      prometheusExport: false,
      remoteDeployments: false
    },
    features: [
      'Everything in Freemium',
      'Startup mode configuration (Auto / Manual / Disabled)',
      '24-hour Application Health Metrics history',
      'JSON health & diagnostics export',
      'Email support'
    ]
  },
  {
    id: 'pro',
    name: 'Pro',
    tagline: 'Remote API, Prometheus & multi-platform deployments',
    monthlyPrice: 15,
    annualPrice: 149,
    currency: 'USD',
    badge: 'Most Popular',
    highlighted: true,
    limits: {
      maxHosts: 10,
      pollIntervalMs: 1000,
      metricsRetentionHours: 168,
      apiAccess: true,
      prometheusExport: true,
      remoteDeployments: true
    },
    features: [
      'Everything in Basic',
      'Prometheus /metrics & REST API access',
      'Docker, Kubernetes & Cloud Server deployments',
      'Android Kotlin companion app sync',
      'Custom latency & memory alert thresholds'
    ]
  },
  {
    id: 'max',
    name: 'Max',
    tagline: 'Enterprise-grade fleet telemetry & SLA automation',
    monthlyPrice: 39,
    annualPrice: 389,
    currency: 'USD',
    badge: 'Enterprise',
    highlighted: false,
    limits: {
      maxHosts: -1, // Unlimited
      pollIntervalMs: 500,
      metricsRetentionHours: 720,
      apiAccess: true,
      prometheusExport: true,
      remoteDeployments: true
    },
    features: [
      'Everything in Pro',
      'Unlimited hosts & Serverless edge telemetry',
      'High-frequency 500ms telemetry polling',
      'Audit logs, RBAC & SLA webhook alerts',
      'Priority 24/7 support & custom builds'
    ]
  }
];

let activeTierId = process.env.SERVICEPULSE_TIER || 'freemium';
if (!TIERS.some(t => t.id === activeTierId)) {
  activeTierId = 'freemium';
}

function getAllTiers() {
  return TIERS;
}

function getTierById(tierId) {
  return TIERS.find(t => t.id === tierId) || null;
}

function getActiveTier() {
  return getTierById(activeTierId) || TIERS[0];
}

function setActiveTier(tierId) {
  const normalized = String(tierId || '').toLowerCase().trim();
  const found = getTierById(normalized);
  if (!found) {
    return { success: false, error: `Unknown tier '${tierId}'. Valid tiers: ${TIERS.map(t => t.id).join(', ')}` };
  }
  activeTierId = found.id;
  return { success: true, tier: found };
}

module.exports = {
  TIERS,
  getAllTiers,
  getTierById,
  getActiveTier,
  setActiveTier
};
