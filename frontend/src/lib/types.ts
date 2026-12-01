export interface FormatOption {
  format_id: string;
  ext: string;
  kind: "video+audio" | "video" | "audio";
  resolution: string;
  height: number;
  fps: number | null;
  vcodec: string | null;
  acodec: string | null;
  tbr: number | null;
  filesize: number | null;
  filesize_approx: number | null;
  format_note: string;
  requires_ffmpeg: boolean;
}

export interface InspectResult {
  id: string;
  title: string;
  uploader: string;
  channel: string;
  duration: number | null;
  thumbnail: string | null;
  extractor: string;
  webpage_url: string;
  upload_date: string | null;
  view_count: number | null;
  formats: FormatOption[];
  ffmpeg_available: boolean;
  referer?: string | null;
  subtitles_available?: boolean;
}

export interface DownloadJob {
  job_id: string;
  url: string;
  title: string;
  thumbnail: string | null;
  extractor: string;
  format_id: string;
  mode: "video" | "audio";
  container: string;
  quality_label: string;
  duration?: number | null;
  uploader?: string | null;
  embed_metadata: boolean;
  embed_thumbnail: boolean;
  download_subtitles?: boolean;
  clip_start?: string | null;
  clip_end?: string | null;
  chunks?: number;
  chunk_progress?: number[];
  chunk_states?: ("pending" | "downloading" | "completed" | "failed")[];
  chunks_completed?: number;
  chunks_downloading?: number;
  chunks_failed?: number;
  reassemble_pct?: number;
  status:
    | "queued"
    | "downloading"
    | "remuxing"
    | "completed"
    | "error"
    | "cancelled";
  phase: string;
  progress_pct: number;
  downloaded_bytes: number;
  total_bytes: number | null;
  speed_bps: number | null;
  eta_seconds: number | null;
  filename: string | null;
  error: string | null;
  created_at: number;
  updated_at: number;
}

export interface PlaylistEntry {
  id: string;
  title: string;
  url: string;
  duration: number | null;
  thumbnail: string | null;
  uploader: string;
}

export interface PlaylistInspectResult {
  title: string;
  extractor: string;
  entries: PlaylistEntry[];
}

export interface HealthStatus {
  status: string;
  yt_dlp_version: string;
  ffmpeg_available: boolean;
  ffmpeg_path: string | null;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null || bytes <= 0) return "—";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unitIdx = 0;
  while (value >= 1024 && unitIdx < units.length - 1) {
    value /= 1024;
    unitIdx += 1;
  }
  return `${value >= 100 ? value.toFixed(0) : value.toFixed(1)} ${units[unitIdx]}`;
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null || seconds < 0) return "--:--";
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function formatSpeed(bps: number | null | undefined): string {
  if (bps == null || bps <= 0) return "—";
  return `${formatBytes(bps)}/s`;
}

export function formatEta(seconds: number | null | undefined): string {
  if (seconds == null || seconds < 0) return "--:--";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}
