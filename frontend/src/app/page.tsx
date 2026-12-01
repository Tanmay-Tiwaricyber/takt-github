"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Clipboard,
  Loader2,
  Search,
  X,
  AlertTriangle,
  Radio,
  Cpu,
  ImageDown,
  Copy,
  Check,
  History,
  ListPlus,
  Zap,
  Home,
  Layers,
  Globe,
  Settings,
} from "lucide-react";
import {
  DownloadJob,
  FormatOption,
  HealthStatus,
  InspectResult,
  PlaylistInspectResult,
  formatDuration,
} from "@/lib/types";
import { FormatMatrix } from "@/components/FormatMatrix";
import { TransferQueue } from "@/components/TransferQueue";
import { SupportedSites } from "@/components/SupportedSites";
import { AsciiBackground } from "@/components/AsciiBackground";

function resolveDefaultApiBase(): string {
  if (typeof window !== "undefined") {
    try {
      const custom = localStorage.getItem("takt_api_base");
      if (custom) return custom;
    } catch {
      // ignore
    }
    if (process.env.NEXT_PUBLIC_API_BASE) return process.env.NEXT_PUBLIC_API_BASE;
    if (window.location.hostname !== "takt.local" && window.location.port !== "3000" && window.location.protocol.startsWith("http")) {
      return window.location.origin;
    }
  }
  return "http://127.0.0.1:8000";
}

const API_BASE = resolveDefaultApiBase();

export default function WorkbenchPage() {
  const [showServerSettings, setShowServerSettings] = useState(false);
  const [serverUrl, setServerUrl] = useState("");
  const [serverError, setServerError] = useState("");
  const [url, setUrl] = useState("");
  const [inspecting, setInspecting] = useState(false);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [media, setMedia] = useState<InspectResult | null>(null);

  const [selectedFormatId, setSelectedFormatId] = useState<string>("best");
  const [selectedQualityLabel, setSelectedQualityLabel] =
    useState<string>("Best Available");
  const [mode, setMode] = useState<"video" | "audio">("video");
  const [container, setContainer] = useState<string>("mp4");
  const [embedMetadata, setEmbedMetadata] = useState<boolean>(true);
  const [embedThumbnail, setEmbedThumbnail] = useState<boolean>(false);
  const [downloadSubtitles, setDownloadSubtitles] = useState<boolean>(false);
  const [clipEnabled, setClipEnabled] = useState<boolean>(false);
  const [clipStart, setClipStart] = useState<string>("");
  const [clipEnd, setClipEnd] = useState<string>("");
  const [cookiesBrowser, setCookiesBrowser] = useState<string>("none");
  const [chunks, setChunks] = useState<number>(8);
  const [inputTab, setInputTab] = useState<"single" | "bulk">("single");
  const [bulkText, setBulkText] = useState<string>("");
  const [bulkQuality, setBulkQuality] = useState<string>("best");
  const [bulkMode, setBulkMode] = useState<"video" | "audio">("video");
  const [bulkContainer, setBulkContainer] = useState<string>("mp4");
  const [loadingPlaylist, setLoadingPlaylist] = useState<boolean>(false);
  const [playlistData, setPlaylistData] = useState<PlaylistInspectResult | null>(null);
  const [selectedPlaylistIds, setSelectedPlaylistIds] = useState<Record<string, boolean>>({});
  const [dispatching, setDispatching] = useState<boolean>(false);
  const [recentUrls, setRecentUrls] = useState<string[]>([]);
  const [copiedTitle, setCopiedTitle] = useState<boolean>(false);
  const [screen, setScreen] = useState<"home" | "queue" | "batch" | "sites">("home");

  const [jobs, setJobs] = useState<DownloadJob[]>([]);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [sseConnected, setSseConnected] = useState<boolean>(false);

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("takt_recent_urls");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) setRecentUrls(parsed.slice(0, 5));
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  // Fetch engine health
  useEffect(() => {
    let active = true;
    fetch(`${API_BASE}/api/health`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: HealthStatus | null) => {
        if (active && data) setHealth(data);
      })
      .catch(() => {
        if (active) setHealth(null);
      });
    return () => {
      active = false;
    };
  }, []);

  // Subscribe to SSE transfer stream
  useEffect(() => {
    const source = new EventSource(`${API_BASE}/api/downloads/stream`);

    source.onopen = () => setSseConnected(true);
    source.onerror = () => setSseConnected(false);

    source.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        if (payload.type === "snapshot" && Array.isArray(payload.jobs)) {
          setJobs(payload.jobs);
        } else if (payload.type === "job_update" && payload.job) {
          const updated: DownloadJob = payload.job;
          setJobs((prev) => {
            const idx = prev.findIndex((j) => j.job_id === updated.job_id);
            if (idx === -1) return [updated, ...prev];
            const copy = [...prev];
            copy[idx] = updated;
            return copy;
          });
        }
      } catch {
        // ignore malformed keepalive
      }
    };

    return () => {
      source.close();
    };
  }, []);

  const handleInspect = useCallback(
    async (targetUrl?: string) => {
      const value = (targetUrl ?? url).trim();
      if (!value) return;
      setInspecting(true);
      setInspectError(null);

      try {
        const res = await fetch(`${API_BASE}/api/inspect`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: value,
            cookies_browser: cookiesBrowser,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.detail || "Unable to inspect URL");
        }
        setMedia(data as InspectResult);
        setSelectedFormatId("best");
        setSelectedQualityLabel("Best Available");
        setRecentUrls((prev) => {
          const next = [value, ...prev.filter((u) => u !== value)].slice(0, 5);
          try {
            localStorage.setItem("takt_recent_urls", JSON.stringify(next));
          } catch {
            // ignore
          }
          return next;
        });
      } catch (err) {
        setInspectError(
          err instanceof Error ? err.message : "Failed to inspect media URL"
        );
      } finally {
        setInspecting(false);
      }
    },
    [url, cookiesBrowser]
  );

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setUrl(text);
        inputRef.current?.focus();
      }
    } catch {
      inputRef.current?.focus();
    }
  };

  const handleSelectFormat = (fmt: FormatOption | "best") => {
    if (fmt === "best") {
      setSelectedFormatId("best");
      setSelectedQualityLabel("Best Available");
    } else {
      setSelectedFormatId(fmt.format_id);
      setSelectedQualityLabel(fmt.resolution);
    }
  };

  const handleDispatch = async () => {
    if (!media) return;
    setDispatching(true);
    try {
      const res = await fetch(`${API_BASE}/api/downloads`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: media.webpage_url || url.trim(),
          title: media.title,
          thumbnail: media.thumbnail,
          extractor: media.extractor,
          format_id: selectedFormatId,
          mode,
          container,
          quality_label: selectedQualityLabel,
          duration: media.duration,
          uploader: media.uploader,
          embed_metadata: embedMetadata,
          embed_thumbnail: embedThumbnail,
          download_subtitles: downloadSubtitles,
          clip_start: clipEnabled && clipStart.trim() ? clipStart.trim() : null,
          clip_end: clipEnabled && clipEnd.trim() ? clipEnd.trim() : null,
          chunks,
          cookies_browser: cookiesBrowser,
          referer: media.referer ?? null,
        }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.detail || "Failed to enqueue download");
      }
    } catch (err) {
      setInspectError(
        err instanceof Error ? err.message : "Failed to dispatch download"
      );
    } finally {
      setDispatching(false);
    }
  };

  const handleCancelJob = async (jobId: string) => {
    await fetch(`${API_BASE}/api/downloads/${jobId}/cancel`, {
      method: "POST",
    });
  };

  const handleDeleteJob = async (jobId: string) => {
    await fetch(`${API_BASE}/api/downloads/${jobId}`, {
      method: "DELETE",
    });
    setJobs((prev) => prev.filter((j) => j.job_id !== jobId));
  };

  const handleRetryJob = async (jobId: string) => {
    await fetch(`${API_BASE}/api/downloads/${jobId}/retry`, {
      method: "POST",
    });
  };

  const handleClearFinished = async () => {
    await fetch(`${API_BASE}/api/downloads/clear`, {
      method: "POST",
    });
    setJobs((prev) =>
      prev.filter((j) => ["queued", "downloading", "remuxing"].includes(j.status))
    );
  };

  const parsedBulkUrls = bulkText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith("http://") || line.startsWith("https://"));

  const handleLoadPlaylist = async () => {
    const firstUrl = parsedBulkUrls[0] || url.trim();
    if (!firstUrl) return;
    setLoadingPlaylist(true);
    setInspectError(null);
    try {
      const res = await fetch(`${API_BASE}/api/inspect/playlist`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: firstUrl, cookies_browser: cookiesBrowser }),
      });
      const data: PlaylistInspectResult = await res.json();
      if (!res.ok) throw new Error((data as unknown as { detail?: string }).detail || "Failed to load playlist");
      const entries = data.entries || [];
      if (entries.length === 0) throw new Error("No video entries found in playlist");
      setPlaylistData(data);
      const selected: Record<string, boolean> = {};
      entries.forEach((e) => {
        selected[e.id] = true;
      });
      setSelectedPlaylistIds(selected);
      setBulkText(entries.map((e) => e.url).join("\n"));
    } catch (err) {
      setInspectError(err instanceof Error ? err.message : "Playlist load failed");
    } finally {
      setLoadingPlaylist(false);
    }
  };

  const selectedPlaylistEntries = playlistData
    ? playlistData.entries.filter((e) => selectedPlaylistIds[e.id])
    : [];

  const handleBulkDispatch = async () => {
    const bulkItems =
      selectedPlaylistEntries.length > 0
        ? selectedPlaylistEntries.map((e) => ({
            url: e.url,
            title: e.title,
            thumbnail: e.thumbnail,
            duration: e.duration,
            uploader: e.uploader,
            extractor: playlistData?.extractor || "PLAYLIST",
          }))
        : parsedBulkUrls.map((u) => ({ url: u }));

    if (bulkItems.length === 0) return;
    setDispatching(true);
    setInspectError(null);
    try {
      const res = await fetch(`${API_BASE}/api/downloads/bulk`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: bulkItems,
          mode: bulkMode,
          container: bulkContainer,
          quality_cap: bulkQuality,
          chunks,
          embed_metadata: embedMetadata,
          download_subtitles: false,
          cookies_browser: cookiesBrowser,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Bulk enqueue failed");
      setBulkText("");
      setPlaylistData(null);
      setSelectedPlaylistIds({});
    } catch (err) {
      setInspectError(err instanceof Error ? err.message : "Bulk enqueue failed");
    } finally {
      setDispatching(false);
    }
  };

  const activeCount = jobs.filter((j) =>
    ["queued", "downloading", "remuxing"].includes(j.status)
  ).length;

  return (
    <div className="relative min-h-screen flex flex-col bg-[#09090B] text-[#F4F4F5]">
      {/* Full-Viewport Interactive ASCII Art Web Background */}
      <AsciiBackground activeCount={activeCount} inspecting={inspecting} />

      {/* Subtle Atmospheric Top Aura (inspired by reference) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-0 h-[420px] bg-[radial-gradient(ellipse_75%_55%_at_50%_-10%,rgba(99,102,241,0.18),rgba(255,77,0,0.06)_45%,transparent_75%)]"
      />

      {/* Top Utility Bar */}
      <header className="sticky top-0 z-30 h-14 border-b border-white/[0.07] bg-[#09090B]/75 backdrop-blur-xl px-4 sm:px-8 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="h-2.5 w-2.5 rounded-full bg-[#FF4D00] shadow-[0_0_10px_rgba(255,77,0,0.6)]" />
          <span className="text-sm font-semibold tracking-tight text-[#F4F4F5]">
            TAKT<sup className="text-[9px] text-[#FF4D00] ml-0.5">®</sup>
          </span>
          <span className="hidden sm:inline-block rounded-full border border-white/[0.08] bg-[#141416] px-2.5 py-0.5 font-mono-tech text-[10px] text-[#A1A1AA]">
            Universal Media Engine
          </span>
        </div>

        <div className="flex items-center gap-2 font-mono-tech text-[11px]">
          <button type="button" onClick={() => { setServerUrl(API_BASE); setServerError(""); setShowServerSettings(true); }} className="flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#141416]/90 px-3 py-1 text-[#A1A1AA]" aria-label="Configure media engine">
            <Settings className="h-3 w-3" /> Server
          </button>
          <div className="hidden md:flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#141416]/90 px-3 py-1 text-[#A1A1AA]">
            <Cpu className="h-3 w-3 text-[#FF4D00]" />
            <span>yt-dlp {health?.yt_dlp_version ?? "—"}</span>
          </div>
          <div className="hidden sm:flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#141416]/90 px-3 py-1 text-[#A1A1AA]">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                health?.ffmpeg_available ? "bg-[#22C55E]" : "bg-[#EAB308]"
              }`}
            />
            <span>FFmpeg {health?.ffmpeg_available ? "Ready" : "Offline"}</span>
          </div>
          <div className="flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#141416]/90 px-3 py-1 text-[#A1A1AA]">
            <Radio
              className={`h-3 w-3 ${
                sseConnected ? "text-[#22C55E]" : "text-[#EF4444]"
              }`}
            />
            <span>{sseConnected ? "Live" : "Offline"}</span>
          </div>
        </div>
      </header>

      {showServerSettings && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" role="dialog" aria-modal="true" aria-labelledby="server-title">
          <form className="w-full max-w-md rounded-2xl border border-white/10 bg-[#141416] p-5" onSubmit={(event) => {
            event.preventDefault();
            try {
              const parsed = new URL(serverUrl.trim());
              if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password || parsed.pathname !== "/" || parsed.search || parsed.hash) throw new Error();
              localStorage.setItem("takt_api_base", parsed.origin);
              window.location.reload();
            } catch { setServerError("Enter a valid server address, for example http://192.168.1.10:8000"); }
          }}>
            <h2 id="server-title" className="text-lg font-semibold">Media engine server</h2>
            <p className="mt-2 text-sm text-[#A1A1AA]">TAKT needs a separately running backend. Enter its address reachable from this device. Use a trusted private network.</p>
            <input type="url" value={serverUrl} onChange={(e) => setServerUrl(e.target.value)} placeholder="http://192.168.1.10:8000" className="mt-4 w-full rounded-lg border border-white/10 bg-[#09090B] p-3 text-sm" required />
            {serverError && <p role="alert" className="mt-2 text-sm text-red-400">{serverError}</p>}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setShowServerSettings(false)} className="rounded-lg px-4 py-2 text-sm text-[#A1A1AA]">Cancel</button>
              <button type="submit" className="rounded-lg bg-[#FF4D00] px-4 py-2 text-sm font-semibold text-white">Save &amp; connect</button>
            </div>
          </form>
        </div>
      )}

      {/* Main Workbench Container */}
      <main className="relative z-10 mx-auto w-full max-w-[1440px] flex-1 px-4 sm:px-8 py-6 sm:py-8 flex flex-col gap-6">
        {/* Editorial Greeting & Quick Presets Strip */}
        <section className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-[#A1A1AA]">
              <span>
                {new Date().toLocaleDateString("en-US", {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                })}
              </span>
              <span className="h-1.5 w-1.5 rounded-full bg-[#FF4D00]" />
            </div>
            <h1 className="mt-1 text-2xl sm:text-3xl font-semibold tracking-tight text-[#F4F4F5]">
              Ready to extract any media?
            </h1>
          </div>

          {/* 1-Click Quality & Format Presets */}
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { label: "4K Master", m: "video", c: "mp4", q: "2160" },
                { label: "1080p Fast", m: "video", c: "mp4", q: "1080" },
                { label: "MP3 Audio", m: "audio", c: "mp3", q: "best" },
                { label: "FLAC Lossless", m: "audio", c: "flac", q: "best" },
              ] as const
            ).map((preset) => {
              const isActive =
                mode === preset.m && container === preset.c;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setMode(preset.m);
                    setContainer(preset.c);
                    setBulkMode(preset.m);
                    setBulkContainer(preset.c);
                    setBulkQuality(preset.q);
                  }}
                  className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-all cursor-pointer ${
                    isActive
                      ? "border-white/20 bg-[#232327] text-[#F4F4F5]"
                      : "border-white/[0.08] bg-[#141416]/80 text-[#A1A1AA] hover:border-white/15 hover:text-[#F4F4F5]"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* Command URL Input Bento Card */}
        <section className="relative overflow-hidden rounded-[22px] border border-white/[0.08] bg-[#141416]/88 backdrop-blur-xl p-4 sm:p-5">
          {inspecting && (
            <div className="pointer-events-none absolute top-0 left-0 h-[2px] w-1/3 bg-[#FF4D00] animate-takt-scan" />
          )}

          {/* Pill Mode Switcher & Chunk Control */}
          <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 rounded-full bg-[#0C0C0E] p-1 border border-white/[0.07]">
              <button
                type="button"
                onClick={() => setInputTab("single")}
                className={`rounded-full px-4 py-1.5 text-xs font-medium transition-all cursor-pointer ${
                  inputTab === "single"
                    ? "bg-[#232327] text-[#F4F4F5] border border-white/[0.1]"
                    : "text-[#A1A1AA] hover:text-[#F4F4F5] border border-transparent"
                }`}
              >
                Single Link
              </button>
              <button
                type="button"
                onClick={() => setInputTab("bulk")}
                className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium transition-all cursor-pointer ${
                  inputTab === "bulk"
                    ? "bg-[#232327] text-[#F4F4F5] border border-white/[0.1]"
                    : "text-[#A1A1AA] hover:text-[#F4F4F5] border border-transparent"
                }`}
              >
                <ListPlus className="h-3.5 w-3.5 text-[#FF4D00]" />
                Bulk &amp; Playlist
              </button>
            </div>

            <div className="flex items-center gap-2 font-mono-tech text-[11px]">
              <label className="flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#0C0C0E] px-3 py-1 text-[#A1A1AA]">
                <Zap className="h-3 w-3 text-[#FF4D00]" />
                <span className="text-[#71717A]">Chunks:</span>
                <select
                  value={chunks}
                  onChange={(e) => setChunks(Number(e.target.value))}
                  className="bg-transparent text-[11px] text-[#F4F4F5] focus:outline-none cursor-pointer"
                >
                  <option value={4} className="bg-[#141416]">4x Parallel</option>
                  <option value={8} className="bg-[#141416]">8x Parallel (IDM)</option>
                  <option value={16} className="bg-[#141416]">16x Turbo</option>
                </select>
              </label>
            </div>
          </div>

          {inputTab === "single" ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleInspect();
              }}
              className="flex flex-col sm:flex-row items-stretch gap-2.5"
            >
              <div className="relative flex-1 flex items-center rounded-full border border-white/[0.08] bg-[#0C0C0E] px-1.5 focus-within:border-white/25 transition-colors">
                <Search className="ml-3 h-4 w-4 text-[#71717A] shrink-0" />
                <input
                  ref={inputRef}
                  type="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      setUrl("");
                      setInspectError(null);
                    }
                  }}
                  placeholder="Paste any video, audio, or playlist URL..."
                  className="w-full bg-transparent px-3 py-2.5 text-sm text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none"
                  required
                />
                {url && (
                  <button
                    type="button"
                    onClick={() => {
                      setUrl("");
                      setInspectError(null);
                    }}
                    className="mr-1.5 rounded-full p-1 text-[#71717A] hover:text-[#F4F4F5] cursor-pointer"
                    title="Clear URL"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={handlePaste}
                  className="mr-1 inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#1C1C1F] px-3 py-1.5 text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F5] transition-colors cursor-pointer shrink-0"
                >
                  <Clipboard className="h-3 w-3" />
                  Paste
                </button>
              </div>

              <button
                type="submit"
                disabled={inspecting || !url.trim()}
                className="inline-flex items-center justify-center gap-2 rounded-full bg-[#F4F4F5] px-6 py-2.5 text-xs font-semibold text-[#09090B] transition-all hover:bg-white active:translate-y-[1px] disabled:opacity-40 cursor-pointer shrink-0"
              >
                {inspecting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Inspecting
                  </>
                ) : (
                  "Inspect"
                )}
              </button>
            </form>
          ) : (
            <div className="animate-takt-enter flex flex-col gap-3">
              <textarea
                rows={4}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder={"Paste multiple video URLs (one per line) OR paste a playlist URL and click 'Expand Playlist'..."}
                className="w-full border border-[#2B2B27] bg-[#111110] p-3 font-mono-tech text-xs text-[#F2F0EB] placeholder:text-[#615F58] focus:border-[#FF4D00] focus:outline-none"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 font-mono-tech text-[11px]">
                  <select
                    value={bulkMode}
                    onChange={(e) => {
                      const m = e.target.value as "video" | "audio";
                      setBulkMode(m);
                      setBulkContainer(m === "video" ? "mp4" : "mp3");
                    }}
                    className="border border-[#2B2B27] bg-[#111110] px-2.5 py-1.5 uppercase text-[#F2F0EB] focus:border-[#FF4D00] focus:outline-none cursor-pointer"
                  >
                    <option value="video">Video</option>
                    <option value="audio">Audio Extract</option>
                  </select>

                  <select
                    value={bulkContainer}
                    onChange={(e) => setBulkContainer(e.target.value)}
                    className="border border-[#2B2B27] bg-[#111110] px-2.5 py-1.5 uppercase text-[#F2F0EB] focus:border-[#FF4D00] focus:outline-none cursor-pointer"
                  >
                    {bulkMode === "video" ? (
                      <>
                        <option value="mp4">MP4</option>
                        <option value="mkv">MKV</option>
                        <option value="webm">WEBM</option>
                      </>
                    ) : (
                      <>
                        <option value="mp3">MP3</option>
                        <option value="m4a">M4A</option>
                        <option value="flac">FLAC</option>
                      </>
                    )}
                  </select>

                  {bulkMode === "video" && (
                    <select
                      value={bulkQuality}
                      onChange={(e) => setBulkQuality(e.target.value)}
                      className="border border-[#2B2B27] bg-[#111110] px-2.5 py-1.5 uppercase text-[#F2F0EB] focus:border-[#FF4D00] focus:outline-none cursor-pointer"
                    >
                      <option value="best">Best Quality</option>
                      <option value="2160">Up to 4K (2160p)</option>
                      <option value="1080">Up to 1080p</option>
                      <option value="720">Up to 720p</option>
                      <option value="480">Up to 480p</option>
                    </select>
                  )}

                  <button
                    type="button"
                    onClick={handleLoadPlaylist}
                    disabled={loadingPlaylist || (parsedBulkUrls.length === 0 && !url.trim())}
                    className="border border-[#2B2B27] bg-[#111110] px-3 py-1.5 uppercase text-[#9C9990] hover:border-[#3D3D37] hover:text-[#F2F0EB] disabled:opacity-40 cursor-pointer"
                  >
                    {loadingPlaylist ? "Expanding..." : "Expand Playlist"}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleBulkDispatch}
                  disabled={
                    dispatching ||
                    (selectedPlaylistEntries.length === 0 && parsedBulkUrls.length === 0)
                  }
                  className="inline-flex items-center gap-2 bg-[#FF4D00] px-5 py-2 text-xs font-semibold uppercase tracking-wider text-[#111110] transition-all hover:bg-[#E64500] active:translate-y-[1px] disabled:opacity-40 cursor-pointer"
                >
                  <ListPlus className="h-3.5 w-3.5" />
                  {dispatching
                    ? "Queuing..."
                    : `Queue All (${
                        selectedPlaylistEntries.length > 0
                          ? selectedPlaylistEntries.length
                          : parsedBulkUrls.length
                      })`}
                </button>
              </div>

              {/* Expanded Playlist Video Details List */}
              {playlistData && (
                <div className="animate-takt-enter border border-[#272723] bg-[#0F0F0E]">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#272723] px-3 py-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono-tech bg-[#FF4D00] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[#111110]">
                        {playlistData.extractor}
                      </span>
                      <span className="truncate text-xs font-medium text-[#F2F0EB]">
                        {playlistData.title}
                      </span>
                      <span className="font-mono-tech text-[10px] text-[#9C9990]">
                        ({selectedPlaylistEntries.length}/{playlistData.entries.length} SELECTED)
                      </span>
                    </div>

                    <div className="flex items-center gap-2 font-mono-tech text-[10px]">
                      <button
                        type="button"
                        onClick={() => {
                          const all: Record<string, boolean> = {};
                          playlistData.entries.forEach((e) => (all[e.id] = true));
                          setSelectedPlaylistIds(all);
                        }}
                        className="text-[#9C9990] hover:text-[#F2F0EB] uppercase cursor-pointer"
                      >
                        Select All
                      </button>
                      <span className="text-[#3D3D37]">|</span>
                      <button
                        type="button"
                        onClick={() => setSelectedPlaylistIds({})}
                        className="text-[#9C9990] hover:text-[#F2F0EB] uppercase cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                  </div>

                  <div className="max-h-[240px] divide-y divide-[#232320] overflow-y-auto">
                    {playlistData.entries.map((entry, idx) => {
                      const checked = Boolean(selectedPlaylistIds[entry.id]);
                      return (
                        <label
                          key={entry.id}
                          className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-[#181816] transition-colors"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setSelectedPlaylistIds((prev) => ({
                                ...prev,
                                [entry.id]: e.target.checked,
                              }))
                            }
                            className="accent-[#FF4D00] shrink-0"
                          />
                          <span className="font-mono-tech w-6 text-[10px] text-[#615F58] shrink-0">
                            {String(idx + 1).padStart(2, "0")}
                          </span>
                          {entry.thumbnail && (
                            <img
                              src={entry.thumbnail}
                              alt=""
                              className="h-8 w-14 shrink-0 object-cover border border-[#272723] bg-[#111110]"
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs text-[#F2F0EB]">
                              {entry.title}
                            </div>
                            <div className="font-mono-tech text-[10px] text-[#9C9990] truncate">
                              {entry.uploader || playlistData.extractor}
                            </div>
                          </div>
                          <span className="font-mono-tech text-[10px] text-[#9C9990] shrink-0">
                            {formatDuration(entry.duration)}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#9C9990]">
            <span className="font-mono-tech text-[#615F58]">
              ENGINE: YT-DLP + HTML5 / HLS / M3U8 FALLBACK SCANNER
            </span>
            <label className="flex items-center gap-2 font-mono-tech">
              <span className="uppercase tracking-wider text-[#615F58]">
                Session Cookies:
              </span>
              <select
                value={cookiesBrowser}
                onChange={(e) => setCookiesBrowser(e.target.value)}
                className="border border-[#2B2B27] bg-[#111110] px-2 py-1 text-[11px] uppercase text-[#F2F0EB] focus:border-[#FF4D00] focus:outline-none cursor-pointer"
              >
                <option value="none">None (Public)</option>
                <option value="chrome">Chrome</option>
                <option value="edge">Edge</option>
                <option value="firefox">Firefox</option>
                <option value="brave">Brave</option>
              </select>
            </label>
          </div>

          {recentUrls.length > 0 && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-[#232320] pt-2">
              <span className="inline-flex items-center gap-1 font-mono-tech text-[10px] uppercase tracking-wider text-[#615F58] mr-1">
                <History className="h-3 w-3" />
                Recent:
              </span>
              {recentUrls.map((item) => {
                let host = item;
                try {
                  host = new URL(item).hostname.replace(/^www\./, "");
                } catch {
                  // keep raw
                }
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => {
                      setUrl(item);
                      handleInspect(item);
                    }}
                    title={item}
                    className="font-mono-tech max-w-[180px] truncate border border-[#2B2B27] bg-[#111110] px-2 py-0.5 text-[10px] text-[#9C9990] hover:border-[#FF4D00] hover:text-[#F2F0EB] transition-colors cursor-pointer"
                  >
                    {host}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setRecentUrls([]);
                  try {
                    localStorage.removeItem("takt_recent_urls");
                  } catch {
                    // ignore
                  }
                }}
                className="ml-auto font-mono-tech border border-[#2B2B27] bg-[#111110] px-2 py-0.5 text-[10px] uppercase tracking-wider text-[#615F58] hover:border-[#EF4444]/60 hover:text-[#EF4444] transition-colors cursor-pointer"
              >
                Clear Recents
              </button>
            </div>
          )}

          {inspectError && (
            <div className="mt-3 flex items-start gap-2 border border-[#EF4444]/40 bg-[#EF4444]/10 px-3 py-2 text-xs text-[#FCA5A5]">
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#EF4444]" />
              <span className="font-mono-tech">{inspectError}</span>
            </div>
          )}
        </section>

        {/* Two-Column Asymmetric Workbench */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start flex-1">
          {/* Left Stage: Media Inspector & Format Matrix (7 cols) */}
          <section className="lg:col-span-7 flex flex-col gap-4">
            {!media ? (
              <div className="rounded-[22px] border border-white/[0.08] bg-[#141416]/85 backdrop-blur-xl p-7 sm:p-8">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 rounded-full border border-[#FF4D00]/30 bg-[#FF4D00]/10 px-3 py-1 text-[11px] font-medium text-[#FF4D00]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#FF4D00]" />
                    System Armed
                  </span>
                  <span className="font-mono-tech text-[11px] text-[#71717A]">
                    1,370+ EXTRACTORS
                  </span>
                </div>

                <h2 className="mt-4 text-xl font-semibold tracking-tight text-[#F4F4F5]">
                  Universal Extraction &amp; Parallel Chunk Engine
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[#A1A1AA]">
                  Inspect any public video, audio, or playlist URL. Remux 4K
                  adaptive streams, extract lossless audio, trim clips, download
                  cover art, or dispatch 16x multi-chunk batch transfers.
                </p>

                <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="rounded-2xl border border-white/[0.07] bg-[#0C0C0E]/90 p-4">
                    <div className="font-mono-tech text-[10px] uppercase tracking-widest text-[#FF4D00]">
                      01 / Universal
                    </div>
                    <div className="mt-1.5 text-xs font-semibold text-[#F4F4F5]">
                      1,370+ Platforms
                    </div>
                    <div className="mt-1 text-[11px] text-[#A1A1AA]">
                      YouTube, Vimeo, X, TikTok, Instagram, HTML5 &amp; HLS.
                    </div>
                  </div>
                  <div className="rounded-2xl border border-white/[0.07] bg-[#0C0C0E]/90 p-4">
                    <div className="font-mono-tech text-[10px] uppercase tracking-widest text-[#22C55E]">
                      02 / Accelerated
                    </div>
                    <div className="mt-1.5 text-xs font-semibold text-[#F4F4F5]">
                      16x Chunk Engine
                    </div>
                    <div className="mt-1 text-[11px] text-[#A1A1AA]">
                      Color-coded parallel chunks + live reassembly %.
                    </div>
                  </div>
                  <div className="rounded-2xl border border-white/[0.07] bg-[#0C0C0E]/90 p-4">
                    <div className="font-mono-tech text-[10px] uppercase tracking-widest text-[#FACC15]">
                      03 / Precision
                    </div>
                    <div className="mt-1.5 text-xs font-semibold text-[#F4F4F5]">
                      4K + Trim + Cover Art
                    </div>
                    <div className="mt-1 text-[11px] text-[#A1A1AA]">
                      FFmpeg remuxing, clip range, subtitles &amp; cover art.
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <>
                {/* Inspected Media Summary Bento Card */}
                <div className="animate-takt-enter relative rounded-[22px] border border-white/[0.08] bg-[#141416]/88 backdrop-blur-xl p-4 sm:p-5 flex flex-col sm:flex-row gap-4">
                  <div className="relative w-full sm:w-56 aspect-video shrink-0 bg-[#111110] border border-[#2B2B27] overflow-hidden group">
                    {media.thumbnail ? (
                      <img
                        src={media.thumbnail}
                        alt={media.title}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div className="h-full w-full flex items-center justify-center font-mono-tech text-[11px] text-[#615F58]">
                        NO PREVIEW
                      </div>
                    )}
                    <span className="font-mono-tech absolute bottom-1.5 right-1.5 bg-[#111110]/90 border border-[#2B2B27] px-1.5 py-0.5 text-[11px] text-[#F2F0EB]">
                      {formatDuration(media.duration)}
                    </span>
                  </div>

                  <div className="flex flex-col justify-between min-w-0 flex-1">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 font-mono-tech text-[10px] uppercase tracking-widest min-w-0">
                          <span className="bg-[#FF4D00] px-1.5 py-0.5 font-semibold text-[#111110] shrink-0">
                            {media.extractor}
                          </span>
                          <span className="text-[#9C9990] truncate">
                            {media.uploader}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(media.title);
                              setCopiedTitle(true);
                              setTimeout(() => setCopiedTitle(false), 1500);
                            }}
                            title="Copy title"
                            className="inline-flex items-center gap-1 border border-[#2B2B27] bg-[#111110] px-2 py-1 font-mono-tech text-[10px] uppercase tracking-wider text-[#9C9990] hover:border-[#3D3D37] hover:text-[#F2F0EB] transition-colors cursor-pointer"
                          >
                            {copiedTitle ? (
                              <Check className="h-3 w-3 text-[#22C55E]" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            {copiedTitle ? "Copied" : "Title"}
                          </button>

                          {media.thumbnail && (
                            <a
                              href={`${API_BASE}/api/thumbnail?url=${encodeURIComponent(
                                media.thumbnail
                              )}&title=${encodeURIComponent(media.title)}`}
                              download
                              title="Download cover art image"
                              className="inline-flex items-center gap-1 border border-[#2B2B27] bg-[#111110] px-2 py-1 font-mono-tech text-[10px] uppercase tracking-wider text-[#F2F0EB] hover:border-[#FF4D00] hover:text-[#FF4D00] transition-colors"
                            >
                              <ImageDown className="h-3 w-3" />
                              Cover Art
                            </a>
                          )}
                        </div>
                      </div>
                      <h2 className="mt-2 text-base font-medium leading-snug text-[#F2F0EB] line-clamp-2">
                        {media.title}
                      </h2>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-4 border-t border-[#2B2B27] pt-2.5 font-mono-tech text-[11px] text-[#9C9990]">
                      <span>STREAMS: {media.formats.length}</span>
                      {media.view_count != null && (
                        <span>
                          VIEWS: {media.view_count.toLocaleString()}
                        </span>
                      )}
                      <span>ID: {media.id}</span>
                    </div>
                  </div>
                </div>

                {/* Format Matrix */}
                <FormatMatrix
                  formats={media.formats}
                  ffmpegAvailable={media.ffmpeg_available}
                  subtitlesAvailable={media.subtitles_available}
                  selectedFormatId={selectedFormatId}
                  onSelectFormat={handleSelectFormat}
                  mode={mode}
                  onModeChange={setMode}
                  container={container}
                  onContainerChange={setContainer}
                  embedMetadata={embedMetadata}
                  onEmbedMetadataChange={setEmbedMetadata}
                  embedThumbnail={embedThumbnail}
                  onEmbedThumbnailChange={setEmbedThumbnail}
                  downloadSubtitles={downloadSubtitles}
                  onDownloadSubtitlesChange={setDownloadSubtitles}
                  clipEnabled={clipEnabled}
                  onClipEnabledChange={setClipEnabled}
                  clipStart={clipStart}
                  onClipStartChange={setClipStart}
                  clipEnd={clipEnd}
                  onClipEndChange={setClipEnd}
                  onDispatch={handleDispatch}
                  dispatching={dispatching}
                />
              </>
            )}
          </section>

          {/* Right Rail: Live Transfer Queue (5 cols) */}
          <section className={`lg:col-span-5 ${screen === "queue" ? "block" : "hidden lg:block"}`}>
            <TransferQueue
              jobs={jobs}
              apiBase={API_BASE}
              onCancel={handleCancelJob}
              onDelete={handleDeleteJob}
              onRetry={handleRetryJob}
              onClearFinished={handleClearFinished}
            />
          </section>
        </div>

        {/* Supported Websites & Extractor Directory */}
        <div className={screen === "sites" ? "block" : "hidden lg:block"}>
          <SupportedSites apiBase={API_BASE} />
        </div>
      </main>

      {/* Mobile / Android Multi-Screen Floating Bottom Navigation */}
      <nav className="fixed bottom-4 inset-x-4 z-40 lg:hidden flex items-center justify-around rounded-full border border-white/[0.12] bg-[#141416]/92 backdrop-blur-xl px-2 py-1.5 shadow-2xl">
        {(
          [
            { id: "home", label: "Home", icon: Home },
            { id: "queue", label: `Queue${activeCount > 0 ? ` (${activeCount})` : ""}`, icon: Layers },
            { id: "batch", label: "Batch", icon: ListPlus },
            { id: "sites", label: "Sites", icon: Globe },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = screen === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setScreen(item.id);
                if (item.id === "batch") setInputTab("bulk");
                if (item.id === "home") setInputTab("single");
              }}
              className={`flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium transition-all cursor-pointer ${
                active
                  ? "bg-[#F4F4F5] text-[#09090B]"
                  : "text-[#A1A1AA] hover:text-[#F4F4F5]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
