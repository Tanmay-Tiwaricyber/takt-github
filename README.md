# TAKT — Universal Media Extraction Workbench

A Swiss / Braun-inspired universal video & audio downloader built with **Next.js (TypeScript + Tailwind CSS v4)** and **FastAPI + yt-dlp + FFmpeg**.

## Stack

- **Frontend (`frontend/`)**: Next.js App Router, React 19, Tailwind CSS v4, `Inter` + `JetBrains Mono` (`tabular-nums` telemetry), SSE live stream client.
- **Backend (`backend/`)**: FastAPI, Uvicorn, `yt-dlp`, `imageio-ffmpeg` (bundled FFmpeg binary fallback), `ThreadPoolExecutor` concurrent worker queue, Server-Sent Events (`/api/downloads/stream`).

## Quick Start

### 1. Start both servers (Windows PowerShell)

```powershell
.\start.ps1
```

Or run them manually in two terminals:

**Backend (Port 8000):**
```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
```

**Frontend (Port 3000):**
```powershell
cd frontend
npm run dev
```

Then open **http://localhost:3000**.

## Android debug APK

The Android app packages the web interface, **not** the Python media engine.
Run the backend on a computer reachable from your phone, and tap **Server** in
TAKT to enter its address (for example `http://192.168.1.10:8000`). Phone and
computer can be on the same trusted Wi-Fi. The backend saves files on the
computer; use **Save File** in the queue to copy a completed download to the
phone's Downloads folder. `127.0.0.1` on a phone refers to the phone itself.

To accept connections from the phone, start the backend on the computer with:

```sh
cd backend
python -m uvicorn main:app --host 0.0.0.0 --port 8000
```

The backend has no authentication and permissive CORS, so **do not expose it
to the public internet**. Use a trusted private network and firewall access to
trusted devices. HTTP traffic is unencrypted; use an authenticated HTTPS proxy
if connections must traverse an untrusted network.

To build `TAKT-debug.apk`, install Node.js 22, JDK 17, Android SDK platform 34,
Android build-tools 34.0.0 and `zip`, set `ANDROID_SDK_ROOT`, then run
`./android-native/build-apk.sh`. The package supports Android 10 and newer.
It is signed with a locally generated debug key and is not a Play Store release;
APKs signed by different keys cannot update one another.
