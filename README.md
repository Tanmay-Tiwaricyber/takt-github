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
