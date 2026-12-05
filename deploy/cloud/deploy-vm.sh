#!/usr/bin/env bash
set -euo pipefail

# Cloud VM provisioning script for Ubuntu / Debian / RHEL servers (AWS EC2, GCP, Azure, DigitalOcean)
APP_DIR="/opt/servicepulse"

echo "[1/4] Preparing application directory at ${APP_DIR}..."
sudo mkdir -p "${APP_DIR}"
sudo cp package.json server.js health-metrics.js tiers.js "${APP_DIR}/"

if ! id -u servicepulse >/dev/null 2>&1; then
  sudo useradd --system --no-create-home --shell /usr/sbin/nologin servicepulse
fi
sudo chown -R servicepulse:servicepulse "${APP_DIR}"

echo "[2/4] Installing systemd unit..."
sudo cp deploy/cloud/servicepulse.service /etc/systemd/system/servicepulse.service
sudo systemctl daemon-reload
sudo systemctl enable servicepulse
sudo systemctl restart servicepulse

echo "[3/4] Optional Nginx reverse proxy..."
if command -v nginx >/dev/null 2>&1; then
  sudo cp deploy/cloud/nginx.conf /etc/nginx/sites-available/servicepulse
  sudo ln -sf /etc/nginx/sites-available/servicepulse /etc/nginx/sites-enabled/servicepulse
  sudo nginx -t && sudo systemctl reload nginx
fi

echo "[4/4] Verifying local health endpoint..."
sleep 2
curl -fsS http://127.0.0.1:3000/healthz
echo ""
echo "ServicePulse Cloud Server deployed successfully."
