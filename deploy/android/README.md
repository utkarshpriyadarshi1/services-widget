# ServicePulse Android Companion App (Kotlin + Jetpack Compose)

Native Android application built with Kotlin and Jetpack Compose (Material 3) that connects to the ServicePulse Backend API (`server.js`).

## Features
- **Welcome Screen**: Configure the ServicePulse backend endpoint (`http://10.0.2.2:3000` on Android Emulator or your LAN/Cloud URL) and verify connectivity.
- **Health Dashboard**: Live status, uptime, RSS/Heap memory, event loop lag, request error rate, host CPU/RAM, and tracked services count.
- **Services Inspector**: Search and view running/stopped services and process memory.
- **Pricing Tiers**: View and switch between **Freemium**, **Basic**, **Pro**, and **Max** tiers.

## Building an APK
1. Open `deploy/android` in **Android Studio** (or ensure Android SDK 35 + Gradle 8.9+ are installed).
2. Start the ServicePulse backend on your host:
   ```bash
   npm run server
   ```
3. Build the debug APK:
   ```bash
   gradle assembleDebug
   ```
   Output APK: `app/build/outputs/apk/debug/app-debug.apk`.
