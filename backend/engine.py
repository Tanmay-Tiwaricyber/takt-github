from __future__ import annotations

import asyncio
import html
import json
import os
import re
import shutil
import threading
import time
import urllib.parse
import urllib.request
import uuid
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict, dataclass, field
from html.parser import HTMLParser
from pathlib import Path
from typing import Any, Optional

import yt_dlp

try:
    import static_ffmpeg.run as _static_ffmpeg_run
except ImportError:
    _static_ffmpeg_run = None

try:
    import imageio_ffmpeg
except ImportError:
    imageio_ffmpeg = None


def _patch_mirror_extractors() -> None:
    """Register known official mirror domains on yt-dlp extractors."""
    try:
        from yt_dlp.extractor import xhamster as _xh

        extra_mirrors = "xhvid\\.com|xhaccess\\.com|xhopen\\.com|xhwide\\.com|xhchannel\\.com"
        for cls in (_xh.XHamsterIE,):
            if "xhaccess\\.com" not in cls._VALID_URL:
                cls._VALID_URL = cls._VALID_URL.replace("xhvid\\.com", extra_mirrors)
                cls._VALID_URL_RE = (re.compile(cls._VALID_URL),)
    except Exception:
        pass

    try:
        from yt_dlp.extractor import lazy_extractors as _lazy

        if hasattr(_lazy, "XHamsterIE"):
            cls = _lazy.XHamsterIE
            extra_mirrors = "xhvid\\.com|xhaccess\\.com|xhopen\\.com|xhwide\\.com|xhchannel\\.com"
            if "xhaccess\\.com" not in cls._VALID_URL:
                cls._VALID_URL = cls._VALID_URL.replace("xhvid\\.com", extra_mirrors)
                cls._VALID_URL_RE = (re.compile(cls._VALID_URL),)
    except Exception:
        pass


_patch_mirror_extractors()


DOWNLOADS_DIR = Path(__file__).resolve().parent / "downloads"
DOWNLOADS_DIR.mkdir(parents=True, exist_ok=True)


def resolve_ffmpeg_path() -> Optional[str]:
    """Return a directory or binary path for ffmpeg (preferring bundles with ffprobe)."""
    system_ffmpeg = shutil.which("ffmpeg")
    system_ffprobe = shutil.which("ffprobe")
    if system_ffmpeg and system_ffprobe:
        return str(Path(system_ffmpeg).parent)
    if _static_ffmpeg_run is not None:
        try:
            ff, fp = _static_ffmpeg_run.get_or_fetch_platform_executables_else_raise()
            if ff and fp and os.path.exists(ff) and os.path.exists(fp):
                return str(Path(ff).parent)
        except Exception:
            pass
    if system_ffmpeg:
        return system_ffmpeg
    if imageio_ffmpeg is not None:
        try:
            exe = imageio_ffmpeg.get_ffmpeg_exe()
            if exe and os.path.exists(exe):
                return exe
        except Exception:
            return None
    return None


def _has_ffprobe(ffmpeg_location: Optional[str]) -> bool:
    if shutil.which("ffprobe"):
        return True
    if not ffmpeg_location:
        return False
    loc = Path(ffmpeg_location)
    if loc.is_dir():
        return (loc / "ffprobe.exe").exists() or (loc / "ffprobe").exists()
    parent = loc.parent
    return (parent / "ffprobe.exe").exists() or (parent / "ffprobe").exists()


def _sanitize_filename(name: str) -> str:
    cleaned = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", name).strip()
    return cleaned[:140] or "media"


@dataclass
class FormatOption:
    format_id: str
    ext: str
    kind: str  # "video+audio" | "video" | "audio"
    resolution: str
    height: int
    fps: Optional[float]
    vcodec: Optional[str]
    acodec: Optional[str]
    tbr: Optional[float]
    filesize: Optional[int]
    filesize_approx: Optional[int]
    format_note: str
    requires_ffmpeg: bool


@dataclass
class InspectResult:
    id: str
    title: str
    uploader: str
    channel: str
    duration: Optional[int]
    thumbnail: Optional[str]
    extractor: str
    webpage_url: str
    upload_date: Optional[str]
    view_count: Optional[int]
    formats: list[FormatOption]
    ffmpeg_available: bool
    referer: Optional[str] = None
    subtitles_available: bool = False


@dataclass
class DownloadJob:
    job_id: str
    url: str
    title: str
    thumbnail: Optional[str]
    extractor: str
    format_id: str
    mode: str  # "video" | "audio"
    container: str  # "mp4" | "mkv" | "webm" | "mp3" | "m4a" | "flac"
    quality_label: str
    duration: Optional[int] = None
    uploader: Optional[str] = None
    embed_metadata: bool = True
    embed_thumbnail: bool = False
    download_subtitles: bool = False
    clip_start: Optional[str] = None
    clip_end: Optional[str] = None
    chunks: int = 8
    chunk_progress: list[float] = field(default_factory=list)
    chunk_states: list[str] = field(default_factory=list)  # pending | downloading | completed | failed
    chunks_completed: int = 0
    chunks_downloading: int = 0
    chunks_failed: int = 0
    reassemble_pct: float = 0.0
    cookies_browser: Optional[str] = None
    referer: Optional[str] = None
    status: str = "queued"  # queued | downloading | remuxing | completed | error | cancelled
    phase: str = "QUEUED"
    progress_pct: float = 0.0
    downloaded_bytes: int = 0
    total_bytes: Optional[int] = None
    speed_bps: Optional[float] = None
    eta_seconds: Optional[int] = None
    filename: Optional[str] = None
    filepath: Optional[str] = None
    error: Optional[str] = None
    created_at: float = field(default_factory=time.time)
    updated_at: float = field(default_factory=time.time)

    def to_public_dict(self) -> dict[str, Any]:
        data = asdict(self)
        data.pop("filepath", None)
        return data


class CancelledDownload(Exception):
    pass


def _short_codec(codec: Optional[str]) -> Optional[str]:
    if not codec or codec == "none":
        return None
    if codec.startswith("avc1"):
        return "H.264"
    if codec.startswith("hev1") or codec.startswith("hvc1"):
        return "H.265"
    if codec.startswith("vp09") or codec == "vp9":
        return "VP9"
    if codec.startswith("av01"):
        return "AV1"
    if codec.startswith("mp4a"):
        return "AAC"
    if codec == "opus":
        return "Opus"
    return codec.split(".")[0].upper()


SUPPORTED_COOKIE_BROWSERS = {"chrome", "edge", "firefox", "brave", "opera", "chromium"}

DEFAULT_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept-Language": "en-US,en;q=0.9",
}


def _build_base_ydl_opts(
    ffmpeg_path: Optional[str],
    cookies_browser: Optional[str] = None,
    referer: Optional[str] = None,
) -> dict[str, Any]:
    headers = dict(DEFAULT_HEADERS)
    if referer:
        headers["Referer"] = referer

    opts: dict[str, Any] = {
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "geo_bypass": True,
        "retries": 5,
        "fragment_retries": 5,
        "extractor_retries": 3,
        "concurrent_fragment_downloads": 4,
        "http_headers": headers,
    }
    if ffmpeg_path:
        opts["ffmpeg_location"] = ffmpeg_path
    if cookies_browser and cookies_browser.lower() in SUPPORTED_COOKIE_BROWSERS:
        opts["cookiesfrombrowser"] = (cookies_browser.lower(),)
    return opts


def _is_cookie_db_error(exc: Exception) -> bool:
    """Return True when yt-dlp fails because the browser cookie DB is locked/encrypted."""
    msg = str(exc).lower()
    return (
        "cookie database" in msg
        or "could not copy" in msg
        or "failed to decrypt" in msg
        or "dpapi" in msg
    )


class _MediaPageParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.in_title = False
        self.title_parts: list[str] = []
        self.og_title: Optional[str] = None
        self.og_image: Optional[str] = None
        self.candidates: list[str] = []
        self.iframes: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, Optional[str]]]) -> None:
        attr_map = {k.lower(): v for k, v in attrs if v}
        tag_l = tag.lower()
        if tag_l == "title":
            self.in_title = True
        elif tag_l == "meta":
            prop = (attr_map.get("property") or attr_map.get("name") or "").lower()
            content = attr_map.get("content", "").strip()
            if not content:
                return
            if prop in {"og:video", "og:video:url", "og:video:secure_url", "twitter:player:stream"}:
                self.candidates.append(content)
            elif prop == "og:title" and not self.og_title:
                self.og_title = content
            elif prop == "og:image" and not self.og_image:
                self.og_image = content
        elif tag_l in {"video", "source"}:
            src = attr_map.get("src") or attr_map.get("data-src")
            if src:
                self.candidates.append(src)
        elif tag_l == "iframe":
            src = attr_map.get("src") or attr_map.get("data-src")
            if src:
                self.iframes.append(src)

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() == "title":
            self.in_title = False

    def handle_data(self, data: str) -> None:
        if self.in_title:
            self.title_parts.append(data)


def _fallback_discover_media(page_url: str) -> Optional[dict[str, Optional[str]]]:
    """Scan arbitrary HTML pages for <video>, OpenGraph, JSON-LD, .m3u8/.mp4, or embed iframes."""
    req = urllib.request.Request(page_url, headers=DEFAULT_HEADERS)
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            ctype = resp.headers.get("Content-Type", "")
            if "text/html" not in ctype and "xhtml" not in ctype:
                return None
            raw = resp.read(2 * 1024 * 1024).decode("utf-8", errors="replace")
    except Exception:
        return None

    parser = _MediaPageParser()
    try:
        parser.feed(raw)
    except Exception:
        pass

    # Also scan inline JSON/scripts for direct stream URLs (.m3u8, .mpd, .mp4, .webm)
    stream_matches = re.findall(
        r'https?://[^\s"\'<>\\]+\.(?:m3u8|mpd|mp4|webm|mov)(?:\?[^\s"\'<>\\]*)?',
        raw,
        flags=re.IGNORECASE,
    )
    # JSON-LD contentUrl
    jsonld_matches = re.findall(
        r'"contentUrl"\s*:\s*"([^"]+)"',
        raw,
        flags=re.IGNORECASE,
    )

    ordered_targets: list[str] = []
    for item in parser.candidates + jsonld_matches + stream_matches + parser.iframes:
        cleaned = html.unescape(item).replace("\\/", "/").strip()
        if not cleaned or cleaned.startswith("data:") or cleaned.startswith("blob:"):
            continue
        absolute = urllib.parse.urljoin(page_url, cleaned)
        if absolute.startswith(("http://", "https://")) and absolute not in ordered_targets:
            ordered_targets.append(absolute)

    if not ordered_targets:
        return None

    page_title = (parser.og_title or "".join(parser.title_parts)).strip() or None
    thumb = urllib.parse.urljoin(page_url, parser.og_image) if parser.og_image else None
    return {
        "media_url": ordered_targets[0],
        "title": page_title,
        "thumbnail": thumb,
        "referer": page_url,
    }


def inspect_media(url: str, cookies_browser: Optional[str] = None) -> InspectResult:
    ffmpeg_path = resolve_ffmpeg_path()
    ydl_opts = _build_base_ydl_opts(ffmpeg_path, cookies_browser=cookies_browser)
    ydl_opts.update({"skip_download": True, "extract_flat": False})

    info = None
    resolved_referer: Optional[str] = None
    fallback_meta: Optional[dict[str, Optional[str]]] = None

    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(url, download=False)
    except yt_dlp.utils.DownloadError as exc:
        if "cookiesfrombrowser" in ydl_opts and _is_cookie_db_error(exc):
            no_cookie_opts = dict(ydl_opts)
            no_cookie_opts.pop("cookiesfrombrowser", None)
            with yt_dlp.YoutubeDL(no_cookie_opts) as ydl:
                info = ydl.extract_info(url, download=False)
        else:
            fallback_meta = _fallback_discover_media(url)
            if not fallback_meta or not fallback_meta.get("media_url"):
                raise
            target_url = str(fallback_meta["media_url"])
            resolved_referer = url
            retry_opts = _build_base_ydl_opts(
                ffmpeg_path,
                cookies_browser=cookies_browser,
                referer=resolved_referer,
            )
            retry_opts.update({"skip_download": True, "extract_flat": False})
            with yt_dlp.YoutubeDL(retry_opts) as ydl:
                info = ydl.extract_info(target_url, download=False)

    if not info:
        raise ValueError("Unable to extract metadata from URL.")

    # Handle playlist-like wrapper if a single entry was returned inside entries
    if "entries" in info and isinstance(info["entries"], list) and info["entries"]:
        info = info["entries"][0]

    raw_formats = info.get("formats") or []
    if not raw_formats and info.get("url"):
        raw_formats = [info]
    curated: list[FormatOption] = []
    seen_keys: set[tuple[str, str, int, Optional[str]]] = set()

    for f in raw_formats:
        fmt_id = str(f.get("format_id") or "")
        if not fmt_id:
            continue
        ext = str(f.get("ext") or "mp4")
        if ext in {"mhtml", "none"}:
            continue

        vcodec_raw = f.get("vcodec")
        acodec_raw = f.get("acodec")
        has_video = bool(vcodec_raw and vcodec_raw != "none")
        has_audio = bool(acodec_raw and acodec_raw != "none")
        audio_only_exts = {"mp3", "m4a", "aac", "opus", "ogg", "wav", "flac"}

        # Generic/HTML5 extractors often omit vcodec/acodec (None) for direct MP4/HLS streams.
        if vcodec_raw is None and acodec_raw is None:
            if ext.lower() in audio_only_exts:
                has_audio = True
            else:
                has_video = True
                has_audio = True
        elif not has_video and not has_audio:
            continue

        height = int(f.get("height") or 0)
        fps = f.get("fps")
        tbr = f.get("tbr")
        filesize = f.get("filesize")
        filesize_approx = f.get("filesize_approx")
        duration_sec = info.get("duration")
        if not filesize and not filesize_approx and tbr and duration_sec:
            filesize_approx = int((float(tbr) * 1000.0 / 8.0) * float(duration_sec))

        if has_video and has_audio:
            kind = "video+audio"
            resolution = f"{height}p" if height else (f.get("resolution") or f"{ext.upper()} Stream")
            requires_ffmpeg = False
        elif has_video:
            kind = "video"
            if 0 < height < 240:
                continue
            resolution = f"{height}p" if height else (f.get("resolution") or f"{ext.upper()} Video")
            requires_ffmpeg = True
        else:
            kind = "audio"
            abr = f.get("abr") or tbr
            resolution = f"{int(round(abr))} kbps" if abr else "Audio"
            requires_ffmpeg = False

        vcodec = _short_codec(vcodec_raw)
        acodec = _short_codec(acodec_raw)
        dedupe_key = (kind, ext, height if has_video else int(round(tbr or 0)), vcodec)
        if dedupe_key in seen_keys:
            continue
        seen_keys.add(dedupe_key)

        curated.append(
            FormatOption(
                format_id=fmt_id,
                ext=ext,
                kind=kind,
                resolution=resolution,
                height=height if has_video else 0,
                fps=float(fps) if fps else None,
                vcodec=vcodec,
                acodec=acodec,
                tbr=round(float(tbr), 1) if tbr else None,
                filesize=int(filesize) if filesize else None,
                filesize_approx=int(filesize_approx) if filesize_approx else None,
                format_note=str(f.get("format_note") or ""),
                requires_ffmpeg=requires_ffmpeg,
            )
        )

    # Sort: video+audio and video by height desc, then tbr desc; audio by tbr desc
    def sort_key(opt: FormatOption) -> tuple[int, int, float]:
        kind_rank = {"video+audio": 0, "video": 1, "audio": 2}.get(opt.kind, 3)
        return (kind_rank, -opt.height, -(opt.tbr or 0.0))

    curated.sort(key=sort_key)

    return InspectResult(
        id=str(info.get("id") or uuid.uuid4().hex[:10]),
        title=str(
            (fallback_meta.get("title") if fallback_meta else None)
            or info.get("title")
            or "Untitled Media"
        ),
        uploader=str(info.get("uploader") or info.get("channel") or "Unknown Creator"),
        channel=str(info.get("channel") or info.get("uploader") or "Unknown"),
        duration=int(info["duration"]) if info.get("duration") is not None else None,
        thumbnail=info.get("thumbnail") or (fallback_meta.get("thumbnail") if fallback_meta else None),
        extractor=str(info.get("extractor_key") or info.get("extractor") or "Generic").upper(),
        webpage_url=str(info.get("webpage_url") or (fallback_meta.get("media_url") if fallback_meta else None) or url),
        upload_date=info.get("upload_date"),
        view_count=int(info["view_count"]) if info.get("view_count") is not None else None,
        formats=curated[:36],
        ffmpeg_available=ffmpeg_path is not None,
        referer=resolved_referer,
        subtitles_available=bool(info.get("subtitles") or info.get("automatic_captions")),
    )


_EXTRACTOR_CACHE: Optional[list[dict[str, str]]] = None


def get_supported_extractors() -> list[dict[str, str]]:
    """Return a cached, deduplicated list of supported yt-dlp extractors."""
    global _EXTRACTOR_CACHE
    if _EXTRACTOR_CACHE is not None:
        return _EXTRACTOR_CACHE

    from yt_dlp.extractor import list_extractor_classes

    seen: set[str] = set()
    items: list[dict[str, str]] = []
    domain_re = re.compile(r"([a-z0-9-]+\.(?:com|org|net|tv|io|co|me|fm|gg|pro|one|desi|cc|ru|jp|de|fr|uk|in))", re.I)

    for cls in list_extractor_classes():
        raw_name = getattr(cls, "IE_NAME", None)
        if not raw_name or raw_name.startswith("_"):
            continue
        root_name = raw_name.split(":")[0].strip()
        key = root_name.lower()
        if key in seen or key in {"generic", "html5"}:
            continue
        seen.add(key)

        desc = getattr(cls, "IE_DESC", None)
        valid_url = getattr(cls, "_VALID_URL", "") or ""
        if isinstance(valid_url, (tuple, list)):
            valid_url = valid_url[0] if valid_url else ""
        cleaned_url = str(valid_url).replace("\\.", ".")
        m = domain_re.search(cleaned_url)
        domain = m.group(1).lower() if m else ""

        items.append(
            {
                "name": root_name,
                "description": str(desc) if desc else root_name,
                "domain": domain,
            }
        )

    items.sort(key=lambda x: x["name"].lower())
    _EXTRACTOR_CACHE = items
    return items


def inspect_playlist(url: str, cookies_browser: Optional[str] = None) -> dict[str, Any]:
    """Fast flat-extract of a playlist or channel URL."""
    ffmpeg_path = resolve_ffmpeg_path()
    ydl_opts = _build_base_ydl_opts(ffmpeg_path, cookies_browser=cookies_browser)
    ydl_opts.update(
        {
            "noplaylist": False,
            "extract_flat": "in_playlist",
            "skip_download": True,
        }
    )
    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
        info = ydl.extract_info(url, download=False)
    if not info:
        raise ValueError("Unable to inspect playlist.")

    raw_entries = info.get("entries") or []
    entries: list[dict[str, Any]] = []
    for entry in raw_entries[:100]:
        if not entry:
            continue
        entry_url = entry.get("url") or entry.get("webpage_url")
        if not entry_url:
            continue
        if not str(entry_url).startswith(("http://", "https://")):
            if info.get("extractor_key") == "YoutubeTab" or "youtube" in url.lower():
                entry_url = f"https://www.youtube.com/watch?v={entry_url}"
        thumbs = entry.get("thumbnails") or []
        thumb = entry.get("thumbnail") or (thumbs[-1].get("url") if thumbs and isinstance(thumbs[-1], dict) else None)
        entries.append(
            {
                "id": str(entry.get("id") or uuid.uuid4().hex[:8]),
                "title": str(entry.get("title") or entry_url),
                "url": str(entry_url),
                "duration": int(entry["duration"]) if entry.get("duration") else None,
                "thumbnail": thumb,
                "uploader": str(
                    entry.get("uploader")
                    or entry.get("channel")
                    or info.get("uploader")
                    or info.get("channel")
                    or ""
                ),
            }
        )
    return {
        "title": str(info.get("title") or "Playlist"),
        "extractor": str(info.get("extractor_key") or info.get("extractor") or "PLAYLIST").upper(),
        "entries": entries,
    }


class DownloadManager:
    def __init__(self, max_workers: int = 4) -> None:
        self._executor = ThreadPoolExecutor(max_workers=max_workers)
        self._lock = threading.Lock()
        self._jobs: dict[str, DownloadJob] = {}
        self._cancel_flags: dict[str, threading.Event] = {}
        self._subscribers: set[asyncio.Queue[dict[str, Any]]] = set()
        self._loop: Optional[asyncio.AbstractEventLoop] = None

    def set_event_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    def subscribe(self) -> asyncio.Queue[dict[str, Any]]:
        q: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=200)
        with self._lock:
            self._subscribers.add(q)
        return q

    def unsubscribe(self, q: asyncio.Queue[dict[str, Any]]) -> None:
        with self._lock:
            self._subscribers.discard(q)

    def _broadcast(self, job: DownloadJob) -> None:
        payload = {"type": "job_update", "job": job.to_public_dict()}
        loop = self._loop
        if not loop or loop.is_closed():
            return
        with self._lock:
            subs = list(self._subscribers)
        for q in subs:
            try:
                loop.call_soon_threadsafe(self._put_nowait_safe, q, payload)
            except RuntimeError:
                pass

    @staticmethod
    def _put_nowait_safe(q: asyncio.Queue[dict[str, Any]], item: dict[str, Any]) -> None:
        if q.full():
            try:
                q.get_nowait()
            except asyncio.QueueEmpty:
                pass
        try:
            q.put_nowait(item)
        except asyncio.QueueFull:
            pass

    def list_jobs(self) -> list[dict[str, Any]]:
        with self._lock:
            jobs = sorted(self._jobs.values(), key=lambda j: j.created_at, reverse=True)
            return [j.to_public_dict() for j in jobs]

    def get_job(self, job_id: str) -> Optional[DownloadJob]:
        with self._lock:
            return self._jobs.get(job_id)

    def enqueue(
        self,
        *,
        url: str,
        title: str,
        thumbnail: Optional[str],
        extractor: str,
        format_id: str,
        mode: str,
        container: str,
        quality_label: str,
        duration: Optional[int] = None,
        uploader: Optional[str] = None,
        embed_metadata: bool = True,
        embed_thumbnail: bool,
        download_subtitles: bool = False,
        clip_start: Optional[str] = None,
        clip_end: Optional[str] = None,
        chunks: int = 8,
        cookies_browser: Optional[str] = None,
        referer: Optional[str] = None,
    ) -> DownloadJob:
        job_id = uuid.uuid4().hex[:12]
        clamped_chunks = max(1, min(16, int(chunks or 8)))
        job = DownloadJob(
            job_id=job_id,
            url=url,
            title=title,
            thumbnail=thumbnail,
            extractor=extractor,
            format_id=format_id,
            mode=mode,
            container=container,
            quality_label=quality_label,
            duration=duration,
            uploader=uploader,
            embed_metadata=embed_metadata,
            embed_thumbnail=embed_thumbnail,
            download_subtitles=download_subtitles,
            clip_start=clip_start,
            clip_end=clip_end,
            chunks=clamped_chunks,
            chunk_progress=[0.0] * clamped_chunks,
            chunk_states=["pending"] * clamped_chunks,
            cookies_browser=cookies_browser,
            referer=referer,
        )
        cancel_event = threading.Event()
        with self._lock:
            self._jobs[job_id] = job
            self._cancel_flags[job_id] = cancel_event
        self._broadcast(job)
        self._executor.submit(self._run_job, job_id)
        return job

    def cancel(self, job_id: str) -> Optional[DownloadJob]:
        with self._lock:
            job = self._jobs.get(job_id)
            flag = self._cancel_flags.get(job_id)
            if not job:
                return None
            if flag:
                flag.set()
            if job.status in {"queued", "downloading", "remuxing"}:
                job.status = "cancelled"
                job.phase = "CANCELLED"
                job.updated_at = time.time()
                self._broadcast(job)
            return job

    def delete_job(self, job_id: str) -> bool:
        with self._lock:
            job = self._jobs.pop(job_id, None)
            flag = self._cancel_flags.pop(job_id, None)
        if flag:
            flag.set()
        if not job:
            return False
        if job.filepath and os.path.exists(job.filepath):
            try:
                os.remove(job.filepath)
            except OSError:
                pass
        return True

    def retry_job(self, job_id: str) -> Optional[DownloadJob]:
        with self._lock:
            old = self._jobs.get(job_id)
            if not old:
                return None
        return self.enqueue(
            url=old.url,
            title=old.title,
            thumbnail=old.thumbnail,
            extractor=old.extractor,
            format_id=old.format_id,
            mode=old.mode,
            container=old.container,
            quality_label=old.quality_label,
            embed_metadata=old.embed_metadata,
            embed_thumbnail=old.embed_thumbnail,
            download_subtitles=old.download_subtitles,
            clip_start=old.clip_start,
            clip_end=old.clip_end,
            chunks=old.chunks,
            cookies_browser=old.cookies_browser,
            referer=old.referer,
        )

    def clear_finished(self) -> int:
        removed = 0
        with self._lock:
            done_ids = [
                jid
                for jid, j in self._jobs.items()
                if j.status in {"completed", "error", "cancelled"}
            ]
            for jid in done_ids:
                self._jobs.pop(jid, None)
                self._cancel_flags.pop(jid, None)
                removed += 1
        return removed

    def _try_parallel_chunked_download(
        self,
        *,
        job: DownloadJob,
        job_dir: Path,
        safe_title: str,
        ydl_opts: dict[str, Any],
        cancel_event: threading.Event,
    ) -> bool:
        """Download progressive HTTP streams in N parallel byte-range chunks, then reassemble."""
        try:
            import requests
        except ImportError:
            return False

        try:
            probe_opts = dict(ydl_opts)
            probe_opts["skip_download"] = True
            with yt_dlp.YoutubeDL(probe_opts) as ydl:
                info = ydl.extract_info(job.url, download=False)
        except Exception:
            return False

        if not info or info.get("requested_formats"):
            return False

        direct_url = info.get("url")
        protocol = str(info.get("protocol") or "").lower()
        if not direct_url or protocol not in {"http", "https"}:
            return False

        headers = dict(info.get("http_headers") or DEFAULT_HEADERS)
        try:
            head_resp = requests.head(
                direct_url, headers=headers, allow_redirects=True, timeout=8
            )
            accept_ranges = head_resp.headers.get("Accept-Ranges", "").lower()
            total_size = int(head_resp.headers.get("Content-Length") or 0)
        except Exception:
            return False

        if "bytes" not in accept_ranges or total_size < 1_048_576:
            return False

        if job.title == job.url or job.title == "Queued Media":
            if info.get("title"):
                job.title = str(info["title"])
                safe_title = _sanitize_filename(job.title)

        ext = str(info.get("ext") or job.container or "mp4")
        n_chunks = max(2, min(16, job.chunks))
        chunk_size = total_size // n_chunks
        ranges: list[tuple[int, int]] = []
        for i in range(n_chunks):
            start = i * chunk_size
            end = (total_size - 1) if i == n_chunks - 1 else ((i + 1) * chunk_size - 1)
            ranges.append((start, end))

        chunk_bytes = [0] * n_chunks
        chunk_totals = [e - s + 1 for s, e in ranges]
        chunk_states = ["pending"] * n_chunks
        chunk_lock = threading.Lock()
        start_time = time.time()
        last_broadcast = [0.0]

        job.total_bytes = total_size
        job.status = "downloading"
        job.phase = "FETCHING"
        job.chunk_progress = [0.0] * n_chunks
        job.chunk_states = list(chunk_states)
        self._broadcast(job)

        def download_one(idx: int, start: int, end: int) -> Path:
            part_path = job_dir / f"chunk_{idx}.part"
            req_headers = dict(headers)
            req_headers["Range"] = f"bytes={start}-{end}"

            for attempt in range(3):
                if cancel_event.is_set():
                    raise CancelledDownload("Download cancelled by user")
                try:
                    with chunk_lock:
                        chunk_states[idx] = "downloading"
                        chunk_bytes[idx] = 0
                    with requests.get(
                        direct_url,
                        headers=req_headers,
                        stream=True,
                        timeout=20,
                    ) as resp:
                        resp.raise_for_status()
                        with open(part_path, "wb") as f:
                            for buf in resp.iter_content(chunk_size=65536):
                                if cancel_event.is_set():
                                    raise CancelledDownload("Download cancelled by user")
                                if not buf:
                                    continue
                                f.write(buf)
                                with chunk_lock:
                                    chunk_bytes[idx] += len(buf)
                                    now = time.time()
                                    if now - last_broadcast[0] >= 0.12:
                                        last_broadcast[0] = now
                                        done_total = sum(chunk_bytes)
                                        elapsed = max(0.05, now - start_time)
                                        speed = done_total / elapsed
                                        eta = int((total_size - done_total) / speed) if speed > 0 else None
                                        job.downloaded_bytes = done_total
                                        job.progress_pct = round(min(99.5, done_total / total_size * 100.0), 1)
                                        job.speed_bps = speed
                                        job.eta_seconds = eta
                                        job.chunk_progress = [
                                            round(min(100.0, chunk_bytes[k] / chunk_totals[k] * 100.0), 1)
                                            for k in range(n_chunks)
                                        ]
                                        job.chunk_states = list(chunk_states)
                                        job.chunks_completed = sum(1 for s in chunk_states if s == "completed")
                                        job.chunks_downloading = sum(1 for s in chunk_states if s == "downloading")
                                        job.chunks_failed = sum(1 for s in chunk_states if s == "failed")
                                        job.updated_at = now
                                        self._broadcast(job)

                    with chunk_lock:
                        chunk_bytes[idx] = chunk_totals[idx]
                        chunk_states[idx] = "completed"
                    return part_path
                except CancelledDownload:
                    raise
                except Exception:
                    with chunk_lock:
                        chunk_states[idx] = "failed"
                        job.chunk_states = list(chunk_states)
                        job.chunks_failed = sum(1 for s in chunk_states if s == "failed")
                        self._broadcast(job)
                    if attempt == 2:
                        raise
                    time.sleep(0.5)
            return part_path

        with ThreadPoolExecutor(max_workers=n_chunks) as pool:
            part_paths = list(
                pool.map(lambda item: download_one(item[0], item[1][0], item[1][1]), enumerate(ranges))
            )

        if cancel_event.is_set():
            raise CancelledDownload("Download cancelled by user")

        # Reassemble all chunks sequentially into final file with live % progress
        job.status = "remuxing"
        job.phase = "REASSEMBLING"
        job.progress_pct = 99.9
        job.reassemble_pct = 0.0
        job.chunk_progress = [100.0] * n_chunks
        job.chunk_states = ["completed"] * n_chunks
        job.chunks_completed = n_chunks
        job.chunks_downloading = 0
        job.chunks_failed = 0
        job.speed_bps = None
        job.eta_seconds = 0
        job.updated_at = time.time()
        self._broadcast(job)

        out_path = job_dir / f"{safe_title}.{ext}"
        assembled_bytes = 0
        last_asm_broadcast = 0.0
        with open(out_path, "wb") as out_f:
            for p in part_paths:
                with open(p, "rb") as in_f:
                    while True:
                        if cancel_event.is_set():
                            raise CancelledDownload("Download cancelled by user")
                        buf = in_f.read(1024 * 1024)
                        if not buf:
                            break
                        out_f.write(buf)
                        assembled_bytes += len(buf)
                        now = time.time()
                        if now - last_asm_broadcast >= 0.08 or assembled_bytes >= total_size:
                            last_asm_broadcast = now
                            job.reassemble_pct = round(
                                min(100.0, assembled_bytes / max(1, total_size) * 100.0), 1
                            )
                            job.updated_at = now
                            self._broadcast(job)
                try:
                    p.unlink()
                except OSError:
                    pass

        job.reassemble_pct = 100.0
        return True

    def _run_job(self, job_id: str) -> None:
        with self._lock:
            job = self._jobs.get(job_id)
            cancel_event = self._cancel_flags.get(job_id)
        if not job or not cancel_event:
            return

        if cancel_event.is_set():
            return

        ffmpeg_path = resolve_ffmpeg_path()
        job_dir = DOWNLOADS_DIR / job_id
        job_dir.mkdir(parents=True, exist_ok=True)
        safe_title = _sanitize_filename(job.title)
        outtmpl = str(job_dir / f"{safe_title}.%(ext)s")

        failed_slots: set[int] = set()
        retry_counter = 0

        class _ChunkLogger:
            def debug(self, msg: str) -> None:
                pass

            def warning(self, msg: str) -> None:
                nonlocal retry_counter
                lower = str(msg).lower()
                if "retry" in lower or "fragment" in lower or "http error" in lower:
                    retry_counter += 1
                    slot = (retry_counter - 1) % max(1, job.chunks)
                    failed_slots.add(slot)
                    if slot < len(job.chunk_states):
                        job.chunk_states[slot] = "failed"
                        job.chunks_failed = len(failed_slots)
                        self._broadcast(job)

            def error(self, msg: str) -> None:
                self.warning(msg)

        def progress_hook(d: dict[str, Any]) -> None:
            if cancel_event.is_set():
                raise CancelledDownload("Download cancelled by user")

            status = d.get("status")
            now = time.time()
            if status == "downloading":
                info_dict = d.get("info_dict") or {}
                if info_dict:
                    if (job.title == job.url or job.title == "Queued Media") and info_dict.get("title"):
                        job.title = str(info_dict["title"])
                    if not job.thumbnail and info_dict.get("thumbnail"):
                        job.thumbnail = str(info_dict["thumbnail"])
                    if job.duration is None and info_dict.get("duration") is not None:
                        job.duration = int(info_dict["duration"])
                    if not job.uploader and (info_dict.get("uploader") or info_dict.get("channel")):
                        job.uploader = str(info_dict.get("uploader") or info_dict.get("channel"))
                    if job.extractor == "BATCH" and (info_dict.get("extractor_key") or info_dict.get("extractor")):
                        job.extractor = str(info_dict.get("extractor_key") or info_dict.get("extractor")).upper()

                downloaded = int(d.get("downloaded_bytes") or 0)
                total = d.get("total_bytes") or d.get("total_bytes_estimate")
                total_int = int(total) if total else None
                pct = (downloaded / total_int * 100.0) if total_int and total_int > 0 else 0.0
                job.status = "downloading"
                job.phase = "FETCHING"
                job.downloaded_bytes = downloaded
                job.total_bytes = total_int
                job.progress_pct = round(min(pct, 99.9), 1)
                job.speed_bps = float(d["speed"]) if d.get("speed") else None
                job.eta_seconds = int(d["eta"]) if d.get("eta") is not None else None
                # Update per-chunk progress bars & states for IDM/1DM-style telemetry
                n_chunks = max(1, job.chunks)
                frag_idx = d.get("fragment_index")
                frag_cnt = d.get("fragment_count")
                if frag_idx and frag_cnt and frag_cnt > 0:
                    overall = min(1.0, float(frag_idx) / float(frag_cnt))
                else:
                    overall = min(1.0, pct / 100.0)
                new_chunks: list[float] = []
                new_states: list[str] = []
                for idx in range(n_chunks):
                    slot = min(
                        100.0,
                        max(
                            0.0,
                            (overall * n_chunks - idx * 0.55)
                            / (1.0 - 0.55 * (n_chunks - 1) / n_chunks)
                            * 100.0,
                        ),
                    )
                    val = round(min(100.0, max(overall * 100.0 * 0.85, slot)), 1)
                    new_chunks.append(val)
                    if idx in failed_slots and val < 100.0:
                        new_states.append("failed")
                    elif val >= 99.9:
                        failed_slots.discard(idx)
                        new_states.append("completed")
                    elif val > 0.0:
                        new_states.append("downloading")
                    else:
                        new_states.append("pending")

                job.chunk_progress = new_chunks
                job.chunk_states = new_states
                job.chunks_completed = sum(1 for s in new_states if s == "completed")
                job.chunks_downloading = sum(1 for s in new_states if s == "downloading")
                job.chunks_failed = sum(1 for s in new_states if s == "failed")
                job.updated_at = now
                self._broadcast(job)
            elif status == "finished":
                n_chunks = max(1, job.chunks)
                job.status = "remuxing"
                job.phase = "REMUXING"
                job.progress_pct = 99.9
                job.chunk_progress = [100.0] * n_chunks
                job.chunk_states = ["completed"] * n_chunks
                job.chunks_completed = n_chunks
                job.chunks_downloading = 0
                job.chunks_failed = 0
                job.speed_bps = None
                job.eta_seconds = 0
                job.updated_at = now
                self._broadcast(job)

        def postprocessor_hook(d: dict[str, Any]) -> None:
            if cancel_event.is_set():
                raise CancelledDownload("Download cancelled by user")
            if d.get("status") == "started":
                job.status = "remuxing"
                job.phase = "REMUXING"
                job.updated_at = time.time()
                self._broadcast(job)

        ydl_opts = _build_base_ydl_opts(
            ffmpeg_path,
            cookies_browser=job.cookies_browser,
            referer=job.referer,
        )
        # If bulk-queued with URL as placeholder title, let yt-dlp name it from actual video title
        if job.title == job.url or job.title == "Queued Media":
            outtmpl = str(job_dir / "%(title).140B.%(ext)s")

        ydl_opts.update(
            {
                "outtmpl": outtmpl,
                "logger": _ChunkLogger(),
                "concurrent_fragment_downloads": max(1, job.chunks),
                "http_chunk_size": 4 * 1024 * 1024,
                "buffersize": 65536,
                "progress_hooks": [progress_hook],
                "postprocessor_hooks": [postprocessor_hook],
            }
        )

        postprocessors: list[dict[str, Any]] = []

        if job.mode == "audio":
            ydl_opts["format"] = (
                f"{job.format_id}/bestaudio/best"
                if job.format_id != "best"
                else "bestaudio/best"
            )
            if ffmpeg_path:
                audio_codec = job.container if job.container in {"mp3", "m4a", "flac", "opus", "wav"} else "mp3"
                postprocessors.append(
                    {
                        "key": "FFmpegExtractAudio",
                        "preferredcodec": audio_codec,
                        "preferredquality": "0",
                    }
                )
        else:
            if job.format_id == "best":
                ydl_opts["format"] = "bestvideo+bestaudio/best" if ffmpeg_path else "best"
            else:
                height_match = re.match(r"^(\d+)p$", job.quality_label.strip())
                height_cap = f"[height<={height_match.group(1)}]" if height_match else ""
                if ffmpeg_path:
                    ydl_opts["format"] = (
                        f"{job.format_id}+bestaudio/{job.format_id}/"
                        f"bestvideo{height_cap}+bestaudio/best{height_cap}/best"
                    )
                else:
                    ydl_opts["format"] = f"{job.format_id}/best{height_cap}/best"
            if ffmpeg_path and job.container in {"mp4", "mkv", "webm"}:
                ydl_opts["merge_output_format"] = job.container

        ffprobe_ok = _has_ffprobe(ffmpeg_path)
        if ffmpeg_path and ffprobe_ok and job.embed_metadata:
            postprocessors.append({"key": "FFmpegMetadata"})
        if ffmpeg_path and ffprobe_ok and job.embed_thumbnail and job.container in {"mp4", "m4a", "mp3", "mkv"}:
            ydl_opts["writethumbnail"] = True
            postprocessors.append({"key": "EmbedThumbnail"})
        if ffmpeg_path and ffprobe_ok and job.download_subtitles and job.mode == "video":
            ydl_opts["writesubtitles"] = True
            ydl_opts["writeautomaticsub"] = True
            ydl_opts["subtitleslangs"] = ["en", "en-US", "en-GB", "hi"]
            ydl_opts["subtitlesformat"] = "srt/vtt/best"
            if job.container in {"mp4", "mkv"}:
                postprocessors.append({"key": "FFmpegSubtitlesConvertor", "format": "srt"})
                postprocessors.append({"key": "FFmpegEmbedSubtitle"})
            elif job.container == "webm":
                postprocessors.append({"key": "FFmpegEmbedSubtitle"})

        if ffmpeg_path and (job.clip_start or job.clip_end):
            def _parse_ts(val: Optional[str], default: Optional[float]) -> Optional[float]:
                if not val or not val.strip():
                    return default
                parts = [float(p) for p in val.strip().split(":")]
                if len(parts) == 1:
                    return parts[0]
                if len(parts) == 2:
                    return parts[0] * 60 + parts[1]
                if len(parts) == 3:
                    return parts[0] * 3600 + parts[1] * 60 + parts[2]
                return default

            start_sec = _parse_ts(job.clip_start, 0.0) or 0.0
            end_sec = _parse_ts(job.clip_end, None)
            if end_sec is None or end_sec > start_sec:
                ydl_opts["download_ranges"] = yt_dlp.utils.download_range_func(
                    None, [(start_sec, end_sec if end_sec is not None else float("inf"))]
                )
                ydl_opts["force_keyframes_at_cuts"] = True

        if postprocessors:
            ydl_opts["postprocessors"] = postprocessors

        try:
            job.status = "downloading"
            job.phase = "INITIALIZING"
            job.updated_at = time.time()
            self._broadcast(job)

            used_parallel_chunks = False
            if (
                job.mode == "video"
                and not job.clip_start
                and not job.clip_end
                and not job.download_subtitles
                and not job.embed_thumbnail
            ):
                used_parallel_chunks = self._try_parallel_chunked_download(
                    job=job,
                    job_dir=job_dir,
                    safe_title=safe_title,
                    ydl_opts=ydl_opts,
                    cancel_event=cancel_event,
                )

            if not used_parallel_chunks:
                try:
                    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                        ydl.download([job.url])
                except Exception as exc:
                    if cancel_event.is_set():
                        raise
                    if "cookiesfrombrowser" in ydl_opts and _is_cookie_db_error(exc):
                        no_cookie_opts = dict(ydl_opts)
                        no_cookie_opts.pop("cookiesfrombrowser", None)
                        with yt_dlp.YoutubeDL(no_cookie_opts) as ydl:
                            ydl.download([job.url])
                    elif job.download_subtitles:
                        # Fallback: if subtitle fetch/mux fails (e.g. HTTP 429 on timedtext), retry without subtitles
                        fallback_opts = dict(ydl_opts)
                        fallback_opts.pop("writesubtitles", None)
                        fallback_opts.pop("writeautomaticsub", None)
                        fallback_opts.pop("subtitleslangs", None)
                        fallback_opts.pop("subtitlesformat", None)
                        fallback_opts["postprocessors"] = [
                            pp
                            for pp in postprocessors
                            if pp.get("key") not in {"FFmpegSubtitlesConvertor", "FFmpegEmbedSubtitle"}
                        ]
                        with yt_dlp.YoutubeDL(fallback_opts) as ydl:
                            ydl.download([job.url])
                    else:
                        raise

            if cancel_event.is_set():
                raise CancelledDownload("Download cancelled by user")

            # Locate the resulting media file inside job_dir
            files = [p for p in job_dir.iterdir() if p.is_file() and not p.name.endswith((".part", ".ytdl", ".webp", ".jpg", ".png"))]
            if not files:
                files = [p for p in job_dir.iterdir() if p.is_file()]
            if not files:
                raise FileNotFoundError("Output file was not produced by yt-dlp.")

            output_file = max(files, key=lambda p: p.stat().st_size)
            job.filepath = str(output_file)
            job.filename = output_file.name
            if job.title == job.url or job.title == "Queued Media":
                job.title = output_file.stem
            job.total_bytes = output_file.stat().st_size
            job.downloaded_bytes = job.total_bytes
            job.progress_pct = 100.0
            job.reassemble_pct = 100.0
            job.chunk_progress = [100.0] * max(1, job.chunks)
            job.speed_bps = None
            job.eta_seconds = 0
            job.status = "completed"
            job.phase = "READY"
            job.updated_at = time.time()
            self._broadcast(job)

        except CancelledDownload:
            job.status = "cancelled"
            job.phase = "CANCELLED"
            job.updated_at = time.time()
            self._broadcast(job)
            shutil.rmtree(job_dir, ignore_errors=True)
        except Exception as exc:
            if cancel_event.is_set():
                job.status = "cancelled"
                job.phase = "CANCELLED"
            else:
                job.status = "error"
                job.phase = "FAILED"
                job.error = str(exc)
                job.chunk_states = [
                    "failed" if s in {"downloading", "pending"} else s
                    for s in (job.chunk_states or ["failed"] * max(1, job.chunks))
                ]
                job.chunks_downloading = 0
                job.chunks_completed = sum(1 for s in job.chunk_states if s == "completed")
                job.chunks_failed = sum(1 for s in job.chunk_states if s == "failed")
            job.updated_at = time.time()
            self._broadcast(job)
