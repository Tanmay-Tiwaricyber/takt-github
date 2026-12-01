"use client";

import React from "react";
import {
  ArrowDownToLine,
  Film,
  Music,
  Layers,
  Check,
  Scissors,
  Captions,
} from "lucide-react";
import { FormatOption, formatBytes } from "@/lib/types";

interface FormatMatrixProps {
  formats: FormatOption[];
  ffmpegAvailable: boolean;
  subtitlesAvailable?: boolean;
  selectedFormatId: string;
  onSelectFormat: (fmt: FormatOption | "best") => void;
  mode: "video" | "audio";
  onModeChange: (mode: "video" | "audio") => void;
  container: string;
  onContainerChange: (container: string) => void;
  embedMetadata: boolean;
  onEmbedMetadataChange: (val: boolean) => void;
  embedThumbnail: boolean;
  onEmbedThumbnailChange: (val: boolean) => void;
  downloadSubtitles: boolean;
  onDownloadSubtitlesChange: (val: boolean) => void;
  clipEnabled: boolean;
  onClipEnabledChange: (val: boolean) => void;
  clipStart: string;
  onClipStartChange: (val: string) => void;
  clipEnd: string;
  onClipEndChange: (val: string) => void;
  onDispatch: () => void;
  dispatching: boolean;
}

const VIDEO_CONTAINERS = ["mp4", "mkv", "webm"];
const AUDIO_CONTAINERS = ["mp3", "m4a", "flac", "opus"];

function getOptionSize(fmt: FormatOption): { bytes: number | null; isApprox: boolean } {
  if (fmt.filesize && fmt.filesize > 0) {
    return { bytes: fmt.filesize, isApprox: false };
  }
  if (fmt.filesize_approx && fmt.filesize_approx > 0) {
    return { bytes: fmt.filesize_approx, isApprox: true };
  }
  return { bytes: null, isApprox: false };
}

export function FormatMatrix({
  formats,
  ffmpegAvailable,
  subtitlesAvailable,
  selectedFormatId,
  onSelectFormat,
  mode,
  onModeChange,
  container,
  onContainerChange,
  embedMetadata,
  onEmbedMetadataChange,
  embedThumbnail,
  onEmbedThumbnailChange,
  downloadSubtitles,
  onDownloadSubtitlesChange,
  clipEnabled,
  onClipEnabledChange,
  clipStart,
  onClipStartChange,
  clipEnd,
  onClipEndChange,
  onDispatch,
  dispatching,
}: FormatMatrixProps) {
  const [filterKind, setFilterKind] = React.useState<
    "all" | "video+audio" | "video" | "audio"
  >("all");

  const visibleFormats = React.useMemo(() => {
    if (mode === "audio") {
      return formats.filter((f) => f.kind === "audio");
    }
    if (filterKind === "all") {
      return formats;
    }
    return formats.filter((f) => f.kind === filterKind);
  }, [formats, mode, filterKind]);

  const bestEstimatedSize = React.useMemo(() => {
    const pool =
      mode === "audio"
        ? formats.filter((f) => f.kind === "audio")
        : formats.filter((f) => f.kind !== "audio");
    const top = pool[0] ?? formats[0];
    return top ? getOptionSize(top) : { bytes: null, isApprox: false };
  }, [formats, mode]);

  const selectedSize = React.useMemo(() => {
    if (selectedFormatId === "best") return bestEstimatedSize;
    const found = formats.find((f) => f.format_id === selectedFormatId);
    return found ? getOptionSize(found) : { bytes: null, isApprox: false };
  }, [selectedFormatId, formats, bestEstimatedSize]);

  const selectedLabel = React.useMemo(() => {
    if (selectedFormatId === "best") return "BEST";
    const found = formats.find((f) => f.format_id === selectedFormatId);
    return found ? found.resolution : `FMT #${selectedFormatId}`;
  }, [selectedFormatId, formats]);

  const containers = mode === "video" ? VIDEO_CONTAINERS : AUDIO_CONTAINERS;

  return (
    <div className="animate-takt-enter rounded-[22px] border border-white/[0.08] bg-[#141416]/88 backdrop-blur-xl overflow-hidden">
      {/* Control Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] px-5 py-3.5">
        {/* Mode Switch */}
        <div className="flex items-center gap-1 rounded-full bg-[#0C0C0E] p-1 border border-white/[0.07]">
          <button
            type="button"
            onClick={() => {
              onModeChange("video");
              onContainerChange("mp4");
              onSelectFormat("best");
            }}
            className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-all cursor-pointer ${
              mode === "video"
                ? "bg-[#232327] text-[#F4F4F5] border border-white/[0.1]"
                : "text-[#A1A1AA] hover:text-[#F4F4F5] border border-transparent"
            }`}
          >
            <Film className="h-3.5 w-3.5" />
            Video
          </button>
          <button
            type="button"
            onClick={() => {
              onModeChange("audio");
              onContainerChange("mp3");
              onSelectFormat("best");
            }}
            className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-all cursor-pointer ${
              mode === "audio"
                ? "bg-[#232327] text-[#F4F4F5] border border-white/[0.1]"
                : "text-[#A1A1AA] hover:text-[#F4F4F5] border border-transparent"
            }`}
          >
            <Music className="h-3.5 w-3.5" />
            Audio Extract
          </button>
        </div>

        {/* Container Pills */}
        <div className="flex items-center gap-2">
          <span className="font-mono-tech text-[11px] uppercase tracking-wider text-[#71717A]">
            Format
          </span>
          <div className="flex items-center rounded-full border border-white/[0.08] bg-[#0C0C0E] p-0.5">
            {containers.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => onContainerChange(c)}
                className={`font-mono-tech rounded-full px-3 py-1 text-[11px] uppercase tracking-wider transition-all cursor-pointer ${
                  container === c
                    ? "bg-[#F4F4F5] text-[#09090B] font-semibold"
                    : "text-[#A1A1AA] hover:text-[#F4F4F5]"
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Sub-filter & Options Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#2B2B27] bg-[#141412] px-4 py-2">
        {mode === "video" ? (
          <div className="flex items-center gap-1">
            {(
              [
                ["all", "All Streams"],
                ["video+audio", "Muxed"],
                ["video", "Video (Auto-Merge)"],
                ["audio", "Audio"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilterKind(key)}
                className={`px-2.5 py-1 text-[11px] font-medium tracking-wide transition-colors cursor-pointer ${
                  filterKind === key
                    ? "text-[#FF4D00] border-b border-[#FF4D00]"
                    : "text-[#9C9990] hover:text-[#F2F0EB]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        ) : (
          <div className="font-mono-tech text-[11px] uppercase tracking-wider text-[#9C9990]">
            Extracting &amp; transcoding best audio source → {container.toUpperCase()}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-4 text-xs text-[#9C9990]">
          <label className="flex cursor-pointer items-center gap-1.5 select-none hover:text-[#F2F0EB]">
            <input
              type="checkbox"
              checked={embedMetadata}
              onChange={(e) => onEmbedMetadataChange(e.target.checked)}
              className="accent-[#FF4D00]"
            />
            <span>Metadata</span>
          </label>
          <label className="flex cursor-pointer items-center gap-1.5 select-none hover:text-[#F2F0EB]">
            <input
              type="checkbox"
              checked={embedThumbnail}
              onChange={(e) => onEmbedThumbnailChange(e.target.checked)}
              className="accent-[#FF4D00]"
            />
            <span>Cover Art</span>
          </label>
          {mode === "video" && (
            <label
              className={`flex cursor-pointer items-center gap-1.5 select-none hover:text-[#F2F0EB] ${
                subtitlesAvailable ? "text-[#F2F0EB]" : ""
              }`}
            >
              <input
                type="checkbox"
                checked={downloadSubtitles}
                onChange={(e) => onDownloadSubtitlesChange(e.target.checked)}
                className="accent-[#FF4D00]"
              />
              <Captions className="h-3.5 w-3.5" />
              <span>Subtitles</span>
            </label>
          )}
          {ffmpegAvailable && (
            <button
              type="button"
              onClick={() => onClipEnabledChange(!clipEnabled)}
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 border text-[11px] font-mono-tech uppercase tracking-wider transition-colors cursor-pointer ${
                clipEnabled
                  ? "border-[#FF4D00] bg-[#FF4D00]/10 text-[#FF4D00]"
                  : "border-[#2B2B27] bg-[#111110] text-[#9C9990] hover:text-[#F2F0EB]"
              }`}
            >
              <Scissors className="h-3 w-3" />
              Trim
            </button>
          )}
        </div>
      </div>

      {/* Optional Clip / Trim Bar */}
      {clipEnabled && ffmpegAvailable && (
        <div className="animate-takt-enter flex flex-wrap items-center justify-between gap-3 border-b border-[#2B2B27] bg-[#111110] px-4 py-2.5">
          <span className="font-mono-tech text-[11px] uppercase tracking-wider text-[#FF4D00]">
            Clip Range (HH:MM:SS or MM:SS)
          </span>
          <div className="flex items-center gap-2 font-mono-tech text-xs">
            <input
              type="text"
              value={clipStart}
              onChange={(e) => onClipStartChange(e.target.value)}
              placeholder="00:00"
              className="w-24 border border-[#2B2B27] bg-[#181816] px-2.5 py-1 text-xs text-[#F2F0EB] placeholder:text-[#615F58] focus:border-[#FF4D00] focus:outline-none"
            />
            <span className="text-[#615F58]">→</span>
            <input
              type="text"
              value={clipEnd}
              onChange={(e) => onClipEndChange(e.target.value)}
              placeholder="End"
              className="w-24 border border-[#2B2B27] bg-[#181816] px-2.5 py-1 text-xs text-[#F2F0EB] placeholder:text-[#615F58] focus:border-[#FF4D00] focus:outline-none"
            />
          </div>
        </div>
      )}

      {/* Format Table */}
      <div className="max-h-[340px] overflow-y-auto">
        <table className="w-full border-collapse text-left">
          <thead className="sticky top-0 z-10 bg-[#181816] border-b border-[#2B2B27]">
            <tr className="font-mono-tech text-[10px] uppercase tracking-widest text-[#615F58]">
              <th className="py-2.5 pl-4 pr-2 w-8"></th>
              <th className="py-2.5 px-2">Quality / Bitrate</th>
              <th className="py-2.5 px-2">Type</th>
              <th className="py-2.5 px-2">Codec</th>
              <th className="py-2.5 px-2">FPS</th>
              <th className="py-2.5 px-4 text-right">Download Size</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#232320] text-xs">
            {/* Best Automatic Row */}
            <tr
              onClick={() => onSelectFormat("best")}
              className={`cursor-pointer transition-colors ${
                selectedFormatId === "best"
                  ? "bg-[#23211D]"
                  : "hover:bg-[#1E1E1B]"
              }`}
            >
              <td className="py-2.5 pl-4 pr-2">
                <span
                  className={`flex h-3.5 w-3.5 items-center justify-center border transition-colors ${
                    selectedFormatId === "best"
                      ? "border-[#FF4D00] bg-[#FF4D00] text-[#111110]"
                      : "border-[#3D3D37]"
                  }`}
                >
                  {selectedFormatId === "best" && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                </span>
              </td>
              <td className="py-2.5 px-2 font-medium text-[#F2F0EB]">
                <span className="inline-flex items-center gap-2">
                  <Layers className="h-3.5 w-3.5 text-[#FF4D00]" />
                  Best Available ({mode === "video" ? "Highest Res + Audio" : "Master Audio"})
                </span>
              </td>
              <td className="font-mono-tech py-2.5 px-2 text-[11px] uppercase text-[#FF4D00]">
                AUTO
              </td>
              <td className="font-mono-tech py-2.5 px-2 text-[#9C9990]">
                {ffmpegAvailable ? "REMUX" : "NATIVE"}
              </td>
              <td className="font-mono-tech py-2.5 px-2 text-[#9C9990]">—</td>
              <td className="font-mono-tech py-2.5 px-4 text-right text-[#F2F0EB]">
                {bestEstimatedSize.bytes
                  ? `${bestEstimatedSize.isApprox ? "~" : ""}${formatBytes(bestEstimatedSize.bytes)}`
                  : "AUTO"}
              </td>
            </tr>

            {visibleFormats.map((fmt) => {
              const isSelected = selectedFormatId === fmt.format_id;
              const { bytes, isApprox } = getOptionSize(fmt);
              return (
                <tr
                  key={`${fmt.format_id}-${fmt.ext}`}
                  onClick={() => onSelectFormat(fmt)}
                  className={`cursor-pointer transition-colors ${
                    isSelected ? "bg-[#23211D]" : "hover:bg-[#1E1E1B]"
                  }`}
                >
                  <td className="py-2.5 pl-4 pr-2">
                    <span
                      className={`flex h-3.5 w-3.5 items-center justify-center border transition-colors ${
                        isSelected
                          ? "border-[#FF4D00] bg-[#FF4D00] text-[#111110]"
                          : "border-[#3D3D37]"
                      }`}
                    >
                      {isSelected && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                    </span>
                  </td>
                  <td className="font-mono-tech py-2.5 px-2 font-medium text-[#F2F0EB]">
                    {fmt.resolution}
                    {fmt.tbr ? (
                      <span className="ml-2 text-[11px] text-[#615F58]">
                        {Math.round(fmt.tbr)}k
                      </span>
                    ) : null}
                  </td>
                  <td className="font-mono-tech py-2.5 px-2 text-[11px] uppercase text-[#9C9990]">
                    {fmt.kind === "video+audio"
                      ? "MUXED"
                      : fmt.kind === "video"
                        ? "VIDEO+MERGE"
                        : "AUDIO"}
                  </td>
                  <td className="font-mono-tech py-2.5 px-2 text-[#9C9990]">
                    {[fmt.vcodec, fmt.acodec].filter(Boolean).join(" / ") || fmt.ext.toUpperCase()}
                  </td>
                  <td className="font-mono-tech py-2.5 px-2 text-[#9C9990]">
                    {fmt.fps ? `${Math.round(fmt.fps)}` : "—"}
                  </td>
                  <td className="font-mono-tech py-2.5 px-4 text-right text-[#F2F0EB]">
                    {bytes ? `${isApprox ? "~" : ""}${formatBytes(bytes)}` : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Dispatch Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] bg-[#101012]/90 px-5 py-3.5">
        <div className="font-mono-tech text-[11px] text-[#A1A1AA] flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-white/[0.08] bg-[#1C1C1F] px-2.5 py-0.5 text-[#F4F4F5]">
            {selectedLabel}
          </span>
          {selectedSize.bytes ? (
            <span className="rounded-full border border-white/[0.08] bg-[#1C1C1F] px-2.5 py-0.5 text-[#F4F4F5]">
              {selectedSize.isApprox ? "~" : ""}
              {formatBytes(selectedSize.bytes)}
            </span>
          ) : null}
          <span className="rounded-full border border-white/[0.08] bg-[#1C1C1F] px-2.5 py-0.5 uppercase text-[#F4F4F5]">
            {container}
          </span>
          {!ffmpegAvailable && (
            <span className="ml-2 text-[#EAB308]">
              (FFmpeg missing: adaptive merge disabled)
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onDispatch}
          disabled={dispatching}
          className="inline-flex items-center gap-2 rounded-full bg-[#F4F4F5] px-5 py-2 text-xs font-semibold text-[#09090B] transition-all hover:bg-white active:translate-y-[1px] disabled:opacity-50 cursor-pointer"
        >
          <ArrowDownToLine className="h-3.5 w-3.5 stroke-[2.25]" />
          {dispatching ? "Dispatching..." : "Download"}
        </button>
      </div>
    </div>
  );
}
