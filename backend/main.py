from __future__ import annotations

import asyncio
import json
import os
import sys
import urllib.request
from contextlib import asynccontextmanager
from dataclasses import asdict
from pathlib import Path
from typing import Literal, Optional

import yt_dlp
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from engine import (
    DEFAULT_HEADERS,
    DownloadManager,
    _sanitize_filename,
    get_supported_extractors,
    inspect_media,
    inspect_playlist,
    resolve_ffmpeg_path,
)


manager = DownloadManager(max_workers=3)


@asynccontextmanager
async def lifespan(_: FastAPI):
    manager.set_event_loop(asyncio.get_running_loop())
    yield


app = FastAPI(title="TAKT Media Engine", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


class InspectRequest(BaseModel):
    url: str = Field(..., min_length=4, max_length=2048)
    cookies_browser: Optional[Literal["none", "chrome", "edge", "firefox", "brave", "opera", "chromium"]] = "none"


class EnqueueDownloadRequest(BaseModel):
    url: str = Field(..., min_length=4, max_length=2048)
    title: str = Field(default="Untitled Media", max_length=300)
    thumbnail: Optional[str] = None
    extractor: str = Field(default="GENERIC", max_length=64)
    format_id: str = Field(default="best", max_length=128)
    mode: Literal["video", "audio"] = "video"
    container: Literal["mp4", "mkv", "webm", "mp3", "m4a", "flac", "opus"] = "mp4"
    quality_label: str = Field(default="Best Available", max_length=64)
    duration: Optional[int] = None
    uploader: Optional[str] = Field(default=None, max_length=200)
    embed_metadata: bool = True
    embed_thumbnail: bool = False
    download_subtitles: bool = False
    clip_start: Optional[str] = Field(default=None, max_length=16)
    clip_end: Optional[str] = Field(default=None, max_length=16)
    chunks: int = Field(default=8, ge=1, le=16)
    cookies_browser: Optional[Literal["none", "chrome", "edge", "firefox", "brave", "opera", "chromium"]] = "none"
    referer: Optional[str] = None


class BulkDownloadItem(BaseModel):
    url: str = Field(..., min_length=4, max_length=2048)
    title: Optional[str] = Field(default=None, max_length=300)
    thumbnail: Optional[str] = None
    duration: Optional[int] = None
    uploader: Optional[str] = Field(default=None, max_length=200)
    extractor: Optional[str] = Field(default=None, max_length=64)


class BulkDownloadRequest(BaseModel):
    items: list[BulkDownloadItem] = Field(..., min_length=1, max_length=100)
    mode: Literal["video", "audio"] = "video"
    container: Literal["mp4", "mkv", "webm", "mp3", "m4a", "flac", "opus"] = "mp4"
    quality_cap: Optional[Literal["2160", "1440", "1080", "720", "480", "best"]] = "best"
    chunks: int = Field(default=8, ge=1, le=16)
    embed_metadata: bool = True
    download_subtitles: bool = False
    cookies_browser: Optional[Literal["none", "chrome", "edge", "firefox", "brave", "opera", "chromium"]] = "none"


@app.get("/api/health")
def health() -> dict:
    ffmpeg_path = resolve_ffmpeg_path()
    return {
        "status": "ok",
        "yt_dlp_version": yt_dlp.version.__version__,
        "ffmpeg_available": ffmpeg_path is not None,
        "ffmpeg_path": ffmpeg_path,
    }


@app.get("/api/extractors")
def list_extractors(q: str = Query(default="", max_length=100)) -> dict:
    all_items = get_supported_extractors()
    query = q.strip().lower()
    if query:
        filtered = [
            item
            for item in all_items
            if query in item["name"].lower()
            or query in item["description"].lower()
            or query in item["domain"].lower()
        ]
    else:
        filtered = all_items
    return {
        "total": len(all_items),
        "count": len(filtered),
        "extractors": filtered[:120],
    }


@app.post("/api/inspect")
async def inspect_endpoint(payload: InspectRequest) -> dict:
    url = payload.url.strip()
    if not (url.startswith("http://") or url.startswith("https://")):
        raise HTTPException(status_code=400, detail="URL must start with http:// or https://")

    browser = None if payload.cookies_browser in (None, "none") else payload.cookies_browser
    try:
        result = await asyncio.to_thread(inspect_media, url, browser)
        return asdict(result)
    except yt_dlp.utils.DownloadError as exc:
        raise HTTPException(status_code=422, detail=f"Extraction failed: {exc}") from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/api/inspect/playlist")
async def inspect_playlist_endpoint(payload: InspectRequest) -> dict:
    url = payload.url.strip()
    if not (url.startswith("http://") or url.startswith("https://")):
        raise HTTPException(status_code=400, detail="URL must start with http:// or https://")

    browser = None if payload.cookies_browser in (None, "none") else payload.cookies_browser
    try:
        return await asyncio.to_thread(inspect_playlist, url, browser)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"Playlist inspection failed: {exc}") from exc


@app.get("/api/downloads")
def list_downloads() -> dict:
    return {"jobs": manager.list_jobs()}


@app.post("/api/downloads")
def enqueue_download(payload: EnqueueDownloadRequest) -> dict:
    url = payload.url.strip()
    if not (url.startswith("http://") or url.startswith("https://")):
        raise HTTPException(status_code=400, detail="URL must start with http:// or https://")

    browser = None if payload.cookies_browser in (None, "none") else payload.cookies_browser
    job = manager.enqueue(
        url=url,
        title=payload.title,
        thumbnail=payload.thumbnail,
        extractor=payload.extractor,
        format_id=payload.format_id,
        mode=payload.mode,
        container=payload.container,
        quality_label=payload.quality_label,
        duration=payload.duration,
        uploader=payload.uploader,
        embed_metadata=payload.embed_metadata,
        embed_thumbnail=payload.embed_thumbnail,
        download_subtitles=payload.download_subtitles,
        clip_start=payload.clip_start,
        clip_end=payload.clip_end,
        chunks=payload.chunks,
        cookies_browser=browser,
        referer=payload.referer,
    )
    return {"job": job.to_public_dict()}


@app.post("/api/downloads/bulk")
def enqueue_bulk_downloads(payload: BulkDownloadRequest) -> dict:
    browser = None if payload.cookies_browser in (None, "none") else payload.cookies_browser
    cap = payload.quality_cap or "best"
    if payload.mode == "audio":
        fmt_id = "best"
        q_label = "Audio Best"
    elif cap == "best":
        fmt_id = "best"
        q_label = "Best Available"
    else:
        fmt_id = f"bestvideo[height<={cap}]+bestaudio/best[height<={cap}]/best"
        q_label = f"{cap}p"

    created = []
    for item in payload.items:
        url = item.url.strip()
        if not (url.startswith("http://") or url.startswith("https://")):
            continue
        job = manager.enqueue(
            url=url,
            title=item.title or url,
            thumbnail=item.thumbnail,
            extractor=item.extractor or "BATCH",
            format_id=fmt_id,
            mode=payload.mode,
            container=payload.container,
            quality_label=q_label,
            duration=item.duration,
            uploader=item.uploader,
            embed_metadata=payload.embed_metadata,
            embed_thumbnail=False,
            download_subtitles=payload.download_subtitles,
            chunks=payload.chunks,
            cookies_browser=browser,
        )
        created.append(job.to_public_dict())

    if not created:
        raise HTTPException(status_code=400, detail="No valid http(s) URLs provided")
    return {"count": len(created), "jobs": created}


@app.get("/api/thumbnail")
async def download_thumbnail(
    url: str = Query(..., min_length=4, max_length=2048),
    title: str = Query(default="cover", max_length=200),
):
    if not (url.startswith("http://") or url.startswith("https://")):
        raise HTTPException(status_code=400, detail="Invalid thumbnail URL")

    def _fetch():
        req = urllib.request.Request(url, headers=DEFAULT_HEADERS)
        with urllib.request.urlopen(req, timeout=12) as resp:
            ctype = resp.headers.get("Content-Type", "image/jpeg").split(";")[0].strip()
            data = resp.read(15 * 1024 * 1024)
            return ctype, data

    try:
        ctype, data = await asyncio.to_thread(_fetch)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Failed to fetch cover art: {exc}") from exc

    ext = "jpg"
    if "png" in ctype:
        ext = "png"
    elif "webp" in ctype:
        ext = "webp"

    safe_name = f"{_sanitize_filename(title)}_cover.{ext}"
    return Response(
        content=data,
        media_type=ctype,
        headers={"Content-Disposition": f'attachment; filename="{safe_name}"'},
    )


@app.post("/api/downloads/{job_id}/cancel")
def cancel_download(job_id: str) -> dict:
    job = manager.cancel(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return {"job": job.to_public_dict()}


@app.post("/api/downloads/{job_id}/retry")
def retry_download(job_id: str) -> dict:
    job = manager.retry_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return {"job": job.to_public_dict()}


@app.post("/api/downloads/clear")
def clear_finished_downloads() -> dict:
    removed = manager.clear_finished()
    return {"cleared": removed}


@app.delete("/api/downloads/{job_id}")
def delete_download(job_id: str) -> dict:
    removed = manager.delete_job(job_id)
    if not removed:
        raise HTTPException(status_code=404, detail="Job not found")
    return {"deleted": True, "job_id": job_id}


@app.get("/api/downloads/{job_id}/file")
def download_file(job_id: str):
    job = manager.get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    if job.status != "completed" or not job.filepath or not os.path.exists(job.filepath):
        raise HTTPException(status_code=409, detail="File is not ready for download")

    return FileResponse(
        path=job.filepath,
        filename=job.filename or "media",
        media_type="application/octet-stream",
    )


@app.get("/api/downloads/stream")
async def stream_downloads():
    queue = manager.subscribe()

    async def event_generator():
        try:
            initial = {"type": "snapshot", "jobs": manager.list_jobs()}
            yield f"data: {json.dumps(initial)}\n\n"
            while True:
                try:
                    event = await asyncio.wait_for(queue.get(), timeout=15.0)
                    yield f"data: {json.dumps(event)}\n\n"
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
        finally:
            manager.unsubscribe(queue)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


def _resolve_static_web_dir() -> Optional[Path]:
    candidates = []
    if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
        candidates.append(Path(sys._MEIPASS) / "web")
    candidates.append(Path(__file__).resolve().parent.parent / "frontend" / "out")
    for p in candidates:
        if p.is_dir() and (p / "index.html").is_file():
            return p
    return None


_static_web = _resolve_static_web_dir()
if _static_web is not None:
    app.mount("/", StaticFiles(directory=str(_static_web), html=True), name="web")
