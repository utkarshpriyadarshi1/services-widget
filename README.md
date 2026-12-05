# ServicePulse

[![License: MIT](https://img.shields.us/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Platform: Windows](https://img.shields.us/badge/Platform-Windows-blue.svg)](#)
[![Framework: Electron](https://img.shields.us/badge/Framework-Electron-brightgreen.svg)](https://www.electronjs.org/)

An elegant, glassmorphic Windows Taskbar Tray Widget and cross-platform monitoring backend that provides real-time system monitoring, application health telemetry, Windows services control, tiered plans, and optional multi-environment deployments.

Built with Electron (Node.js) and zero-dependency native Node HTTP/PowerShell modules, the desktop widget runs in a headless state when closed and reveals itself as a Fluent-design overlay panel from the system tray.

---

## ✨ Features

- **Real-Time System Monitoring**: Circular dashboard rings display CPU, RAM (Memory), and Disk C:\ usage percentages alongside active system uptime.
- **Service Control Center**: Start, Stop, Restart, and configure startup modes (`Automatic`, `Manual`, `Disabled`) for Windows services.
- **Application Health Metrics & Dashboard**: Tracks process RSS & V8 heap memory, event loop lag, IPC/HTTP request counts, latency, error rates, and recent error logs (plus Prometheus `/metrics` and web `/dashboard`).
- **Welcome Pages (Frontend & Backend)**: First-launch onboarding welcome guide in the Electron frontend (`Welcome` tab) and an HTML/JSON welcome portal on the HTTP backend (`GET /`, `/welcome`, `/api/welcome`).
- **Pricing Tiers (`Freemium`, `Basic`, `Pro`, `Max`)**: Interactive plan comparison and tier switching in both the desktop UI (`Plans` tab) and backend API (`/api/tiers`, `/api/tiers/select`).
- **WMI-Immunity & UAC Elevation**: Uses pure .NET (`[System.IO.DriveInfo]`) and `sc.exe queryex`, with automatic UAC elevation support.

---

## 🚀 Getting Started

### Prerequisites

- **OS**: Windows 10 or 11 (for Desktop/Services control) or Linux/macOS (for Backend/Container modes)
- **Node.js**: `v18.x` or higher (`v22.x` recommended)

### Local Development

```bash
npm install
npm test          # Run automated unit & integration tests
npm start         # Launch Electron Desktop Widget
npm run server    # Launch standalone HTTP Backend (port 3000)
```

Backend URLs when running `npm run server`:
- Welcome Page: `http://localhost:3000/welcome` (JSON at `/api/welcome`)
- Health Dashboard: `http://localhost:3000/dashboard`
- Health Probes: `/health`, `/healthz`, `/readyz`
- App Health JSON & Prometheus: `/api/health`, `/metrics`
- Pricing Tiers API: `/api/tiers`

---

## 📦 Optional Deployments

### 1. Native Desktop App Executable (Windows)
Builds NSIS installer and standalone Portable `.exe` in `dist/`:
```bash
npm run dist
# Or bump patch version, build, and open dist/
npm run build
```

### 2. Docker Container
```bash
docker compose up --build -d
# Or build directly
docker build -t servicepulse-backend:latest .
docker run -p 3000:3000 servicepulse-backend:latest
```

### 3. Kubernetes Pod / Deployment
- Standalone Pod (`deploy/k8s/pod.yaml`):
  ```bash
  kubectl apply -f deploy/k8s/pod.yaml
  ```
- Production Deployment + ConfigMap + ClusterIP Service (`deploy/k8s/deployment.yaml`):
  ```bash
  kubectl apply -f deploy/k8s/deployment.yaml
  ```

### 4. Cloud Server (Linux VM + systemd + Nginx)
Files in `deploy/cloud/`:
- `deploy/cloud/servicepulse.service`
- `deploy/cloud/nginx.conf`
- `deploy/cloud/deploy-vm.sh`
```bash
bash deploy/cloud/deploy-vm.sh
```

### 5. Serverless (AWS Lambda / Vercel)
Files in `deploy/serverless/`:
- `deploy/serverless/handler.js`
- `deploy/serverless/serverless.yml`
- `deploy/serverless/vercel.json`

### 6. Native Android App (Kotlin + Jetpack Compose)
Located in `deploy/android/` (see `deploy/android/README.md`). Connects to the ServicePulse backend to view Welcome, Health Metrics, Services, and Pricing Tiers.
```bash
cd deploy/android
gradle assembleDebug
```

---

## 🤝 Contributing

Contributions are welcome! Please review [CONTRIBUTING.md](CONTRIBUTING.md).

## 📄 License

This project is licensed under the MIT License - see [LICENSE](LICENSE).
