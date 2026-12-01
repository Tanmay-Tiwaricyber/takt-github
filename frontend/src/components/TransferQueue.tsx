"use client";

import React, { useState } from "react";
import {
  Download,
  X,
  Trash2,
  AlertCircle,
  RotateCcw,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import {
  DownloadJob,
  formatBytes,
  formatDuration,
  formatEta,
  formatSpeed,
} from "@/lib/types";

interface TransferQueueProps {
  jobs: DownloadJob[];
  apiBase: string;
  onCancel: (jobId: string) => void;
  onDelete: (jobId: string) => void;
  onRetry: (jobId: string) => void;
  onClearFinished: () => void;
}

// Distinct colors for parallel downloading chunk lines
const CHUNK_THREAD_COLORS = [
  "#FF4D00",
  "#F59E0B",
  "#06B6D4",
  "#3B82F6",
  "#A855F7",
  "#EC4899",
  "#14B8A6",
  "#84CC16",
];

function getChunkColor(
  state: string | undefined,
  idx: number
): string {
  if (state === "completed") return "#22C55E";
  if (state === "failed") return "#EF4444";
  if (state === "downloading") {
    return CHUNK_THREAD_COLORS[idx % CHUNK_THREAD_COLORS.length];
  }
  return "#2B2B27";
}

export function TransferQueue({
  jobs,
  apiBase,
  onCancel,
  onDelete,
  onRetry,
  onClearFinished,
}: TransferQueueProps) {
  const [expandedChunks, setExpandedChunks] = useState<Record<string, boolean>>({});

  const activeJobs = jobs.filter((j) =>
    ["queued", "downloading", "remuxing"].includes(j.status)
  );
  const finishedCount = jobs.filter((j) =>
    ["completed", "error", "cancelled"].includes(j.status)
  ).length;
  const totalSpeedBps = activeJobs.reduce(
    (sum, j) => sum + (j.speed_bps ?? 0),
    0
  );

  const toggleExpand = (jobId: string) => {
    setExpandedChunks((prev) => ({ ...prev, [jobId]: !prev[jobId] }));
  };

  const completedCount = jobs.filter((j) => j.status === "completed").length;
  const overallPct =
    jobs.length > 0
      ? Math.round(
          jobs.reduce((sum, j) => sum + (j.status === "completed" ? 100 : j.progress_pct), 0) /
            jobs.length
        )
      : 0;
  const filledBars = Math.round((overallPct / 100) * 10);

  return (
    <aside className="flex h-full flex-col rounded-[22px] border border-white/[0.08] bg-[#141416]/88 backdrop-blur-xl overflow-hidden">
      {/* Queue Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
              activeJobs.length > 0
                ? "bg-[#22C55E]/15 text-[#22C55E] border border-[#22C55E]/30"
                : "bg-[#1F1F23] text-[#A1A1AA] border border-white/[0.07]"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                activeJobs.length > 0 ? "bg-[#22C55E] animate-pulse" : "bg-[#71717A]"
              }`}
            />
            {activeJobs.length > 0 ? "Active" : "Idle"}
          </span>
          <h2 className="text-sm font-medium text-[#F4F4F5]">
            Transfer Queue
          </h2>
          {totalSpeedBps > 0 && (
            <span className="font-mono-tech rounded-full bg-[#FF4D00]/15 border border-[#FF4D00]/30 px-2.5 py-0.5 text-[10px] text-[#FF4D00]">
              {formatSpeed(totalSpeedBps)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono-tech text-[11px] text-[#A1A1AA]">
            {completedCount}/{jobs.length}
          </span>
          {finishedCount > 0 && (
            <button
              type="button"
              onClick={onClearFinished}
              className="rounded-full border border-white/[0.08] bg-[#1F1F23] px-3 py-1 text-[11px] text-[#A1A1AA] hover:text-[#F4F4F5] transition-colors cursor-pointer"
            >
              Clear Done
            </button>
          )}
        </div>
      </div>

      {/* Progress in Motion & Momentum Bento Meter */}
      {jobs.length > 0 && (
        <div className="border-b border-white/[0.07] bg-[#101012]/80 px-5 py-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#F4F4F5]">
              Progress in motion
            </span>
            <span className="rounded-full bg-[#FACC15] px-2.5 py-0.5 text-[10px] font-semibold text-[#09090B]">
              {overallPct}% complete
            </span>
          </div>
          <div className="mt-2.5 flex items-center justify-between gap-3">
            <div className="text-[11px] text-[#71717A]">
              {activeJobs.length > 0
                ? `${activeJobs.length} transfer${activeJobs.length > 1 ? "s" : ""} streaming`
                : "All queued transfers settled"}
            </div>
            <div className="flex items-center gap-1" title={`Overall Momentum: ${overallPct}%`}>
              {Array.from({ length: 10 }).map((_, idx) => (
                <span
                  key={idx}
                  className={`h-3.5 w-1.5 rounded-full transition-colors duration-200 ${
                    idx < filledBars ? "bg-[#22C55E]" : "bg-[#27272A]"
                  }`}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Job List */}
      <div className="flex-1 divide-y divide-[#232320] overflow-y-auto max-h-[680px]">
        {jobs.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <div className="font-mono-tech text-[11px] uppercase tracking-widest text-[#615F58]">
              No Active Transfers
            </div>
            <p className="mt-2 max-w-[240px] text-xs leading-relaxed text-[#615F58]">
              Inspect a media link or queue a bulk batch on the left to monitor
              parallel chunk telemetry here.
            </p>
          </div>
        ) : (
          jobs.map((job) => {
            const isRunning = ["queued", "downloading", "remuxing"].includes(
              job.status
            );
            const isComplete = job.status === "completed";
            const isError = job.status === "error";
            const isCancelled = job.status === "cancelled";

            const ledColor = isComplete
              ? "bg-[#22C55E]"
              : isError
                ? "bg-[#EF4444]"
                : isRunning
                  ? "bg-[#FF4D00]"
                  : "bg-[#615F58]";

            const chunkArr = job.chunk_progress ?? [];
            const stateArr = job.chunk_states ?? [];
            const doneChunks =
              job.chunks_completed ??
              stateArr.filter((s) => s === "completed").length;
            const dlChunks =
              job.chunks_downloading ??
              stateArr.filter((s) => s === "downloading").length;
            const failChunks =
              job.chunks_failed ??
              stateArr.filter((s) => s === "failed").length;
            const isExpanded = Boolean(expandedChunks[job.job_id]);

            return (
              <div
                key={job.job_id}
                className="animate-takt-enter p-4 transition-colors hover:bg-[#1C1C19]"
              >
                {/* Top Row: Extractor + Quality + Phase + Actions */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${ledColor}`} />
                    <span className="font-mono-tech text-[10px] uppercase tracking-widest text-[#9C9990] truncate">
                      {job.extractor} · {job.quality_label} · {job.container.toUpperCase()}
                    </span>
                    <span className="font-mono-tech shrink-0 border border-[#2B2B27] bg-[#111110] px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-[#F2F0EB]">
                      {job.phase}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {(isError || isCancelled) && (
                      <button
                        type="button"
                        onClick={() => onRetry(job.job_id)}
                        title="Retry transfer"
                        className="p-1 text-[#9C9990] hover:text-[#FF4D00] transition-colors cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {isRunning ? (
                      <button
                        type="button"
                        onClick={() => onCancel(job.job_id)}
                        title="Cancel transfer"
                        className="p-1 text-[#9C9990] hover:text-[#EF4444] transition-colors cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onDelete(job.job_id)}
                        title="Remove from queue"
                        className="p-1 text-[#615F58] hover:text-[#F2F0EB] transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Video Details Row (Thumbnail + Title + Uploader + Duration) */}
                <div className="mt-2.5 flex items-center gap-3">
                  {job.thumbnail && (
                    <div className="relative h-10 w-[72px] shrink-0 overflow-hidden border border-[#2B2B27] bg-[#111110]">
                      <img
                        src={job.thumbnail}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                      {job.duration != null && (
                        <span className="font-mono-tech absolute bottom-0.5 right-0.5 bg-[#0C0C0B]/90 px-1 text-[9px] text-[#F2F0EB]">
                          {formatDuration(job.duration)}
                        </span>
                      )}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-medium text-[#F2F0EB]">
                      {job.title}
                    </div>
                    {(job.uploader || (!job.thumbnail && job.duration != null)) && (
                      <div className="mt-0.5 flex items-center gap-2 font-mono-tech text-[10px] text-[#9C9990] truncate">
                        {job.uploader && <span className="truncate">{job.uploader}</span>}
                        {!job.thumbnail && job.duration != null && (
                          <span>{formatDuration(job.duration)}</span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Color-Coded Multi-Chunk Segmented Progress Bar */}
                {chunkArr.length > 1 ? (
                  <div className="mt-2.5 flex items-center gap-[2px]">
                    {chunkArr.map((cp, idx) => {
                      const st = stateArr[idx];
                      const color = getChunkColor(st, idx);
                      return (
                        <div
                          key={idx}
                          title={`Chunk ${idx + 1}: ${cp.toFixed(0)}% (${st ?? "pending"})`}
                          className="h-[5px] flex-1 bg-[#2B2B27] overflow-hidden"
                        >
                          <div
                            className="h-full transition-all duration-150"
                            style={{
                              width: `${Math.min(100, Math.max(0, cp))}%`,
                              backgroundColor: color,
                            }}
                          />
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="mt-2.5 h-[3px] w-full bg-[#2B2B27] overflow-hidden">
                    <div
                      className={`h-full transition-all duration-200 ${
                        isComplete
                          ? "bg-[#22C55E]"
                          : isError
                            ? "bg-[#EF4444]"
                            : "takt-progress-active"
                      }`}
                      style={{ width: `${Math.min(100, Math.max(0, job.progress_pct))}%` }}
                    />
                  </div>
                )}

                {/* Chunk Counters Strip (Completed / Downloading / Failed) */}
                {chunkArr.length > 0 && (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 font-mono-tech text-[10px]">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="inline-flex items-center gap-1 text-[#22C55E]">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#22C55E]" />
                        DONE: {doneChunks}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[#FF4D00]">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#FF4D00]" />
                        DL: {dlChunks}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 ${
                          failChunks > 0 ? "text-[#EF4444]" : "text-[#615F58]"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            failChunks > 0 ? "bg-[#EF4444]" : "bg-[#3D3D37]"
                          }`}
                        />
                        FAILED: {failChunks}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleExpand(job.job_id)}
                      className="inline-flex items-center gap-1 text-[#9C9990] hover:text-[#F2F0EB] cursor-pointer"
                    >
                      <span>{chunkArr.length}x MAP</span>
                      {isExpanded ? (
                        <ChevronUp className="h-3 w-3" />
                      ) : (
                        <ChevronDown className="h-3 w-3" />
                      )}
                    </button>
                  </div>
                )}

                {/* Expandable Per-Chunk Mini-Map */}
                {isExpanded && chunkArr.length > 0 && (
                  <div className="animate-takt-enter mt-2 grid grid-cols-4 gap-1.5 border border-[#2B2B27] bg-[#111110] p-2">
                    {chunkArr.map((cp, idx) => {
                      const st = stateArr[idx] ?? "pending";
                      const color = getChunkColor(st, idx);
                      const tag =
                        st === "completed"
                          ? "OK"
                          : st === "downloading"
                            ? "DL"
                            : st === "failed"
                              ? "ERR"
                              : "WAIT";
                      return (
                        <div key={idx} className="border border-[#232320] bg-[#181816] p-1.5">
                          <div className="flex items-center justify-between font-mono-tech text-[9px]">
                            <span className="text-[#9C9990]">
                              C{String(idx + 1).padStart(2, "0")}
                            </span>
                            <span style={{ color }}>{tag}</span>
                          </div>
                          <div className="mt-1 h-[3px] w-full bg-[#2B2B27] overflow-hidden">
                            <div
                              className="h-full transition-all duration-150"
                              style={{
                                width: `${Math.min(100, Math.max(0, cp))}%`,
                                backgroundColor: color,
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Live Assembling / Remuxing Percentage Bar */}
                {job.status === "remuxing" && (
                  <div className="animate-takt-enter mt-2 border border-[#06B6D4]/30 bg-[#06B6D4]/10 px-2.5 py-1.5">
                    <div className="flex items-center justify-between font-mono-tech text-[10px]">
                      <span className="uppercase tracking-wider text-[#06B6D4]">
                        {job.phase === "REASSEMBLING"
                          ? "Assembling Chunks"
                          : "Remuxing Streams"}
                      </span>
                      <span className="font-semibold text-[#F2F0EB]">
                        {(job.reassemble_pct ?? 0).toFixed(1)}%
                      </span>
                    </div>
                    <div className="mt-1 h-[3px] w-full bg-[#2B2B27] overflow-hidden">
                      <div
                        className="h-full bg-[#06B6D4] transition-all duration-100"
                        style={{
                          width: `${Math.min(100, Math.max(4, job.reassemble_pct ?? 0))}%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* Telemetry Footer */}
                <div className="mt-2 flex items-center justify-between gap-2 font-mono-tech text-[11px] text-[#9C9990]">
                  <div>
                    {isComplete ? (
                      <span className="text-[#22C55E]">
                        {formatBytes(job.total_bytes)} · READY
                      </span>
                    ) : isError ? (
                      <span className="inline-flex items-center gap-1 text-[#EF4444]">
                        <AlertCircle className="h-3 w-3 shrink-0" />
                        <span className="truncate max-w-[200px]">
                          {job.error || "Transfer failed"}
                        </span>
                      </span>
                    ) : (
                      <span>
                        {job.progress_pct.toFixed(1)}% ·{" "}
                        {formatBytes(job.downloaded_bytes)}
                        {job.total_bytes ? ` / ${formatBytes(job.total_bytes)}` : ""}
                      </span>
                    )}
                  </div>

                  <div>
                    {isRunning ? (
                      <span>
                        {formatSpeed(job.speed_bps)} · ETA {formatEta(job.eta_seconds)}
                      </span>
                    ) : isComplete ? (
                      <a
                        href={`${apiBase}/api/downloads/${job.job_id}/file`}
                        download={job.filename || undefined}
                        className="inline-flex items-center gap-1.5 bg-[#282824] border border-[#3D3D37] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#F2F0EB] hover:border-[#FF4D00] hover:text-[#FF4D00] transition-colors"
                      >
                        <Download className="h-3 w-3" />
                        Save File
                      </a>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
