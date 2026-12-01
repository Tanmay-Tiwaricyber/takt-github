"use client";

import React, { useEffect, useRef } from "react";

interface AsciiGradientProps {
  activeCount: number;
  inspecting: boolean;
}

const CHAR_RAMP = " .:-=+*#%@";

export function AsciiGradient({ activeCount, inspecting }: AsciiGradientProps) {
  const preRef = useRef<HTMLPreElement>(null);
  const pointerRef = useRef<{ x: number; y: number }>({ x: 0.5, y: 0.5 });

  useEffect(() => {
    let rafId = 0;
    let lastTick = 0;
    const cols = 112;
    const rows = 5;

    const render = (now: number) => {
      rafId = requestAnimationFrame(render);
      if (now - lastTick < 55) return; // ~18fps crisp mechanical cadence
      lastTick = now;

      const el = preRef.current;
      if (!el) return;

      const speed = inspecting ? 0.0042 : activeCount > 0 ? 0.0028 : 0.0011;
      const t = now * speed;
      const px = pointerRef.current.x;
      const py = pointerRef.current.y;

      const lines: string[] = [];
      for (let y = 0; y < rows; y++) {
        let rowStr = "";
        const ny = y / (rows - 1);
        for (let x = 0; x < cols; x++) {
          const nx = x / (cols - 1);
          // Smooth diagonal gradient + interference waves + pointer ripple
          const dx = nx - px;
          const dy = (ny - py) * 0.45;
          const dist = Math.sqrt(dx * dx + dy * dy);

          const wave1 = Math.sin(nx * 6.5 - t * 1.4 + ny * 2.2);
          const wave2 = Math.cos(nx * 3.8 + t * 0.9 - ny * 3.4);
          const ripple = Math.sin(dist * 14.0 - t * 2.6) * Math.exp(-dist * 3.0);
          const grad = nx * 0.38 + (1 - ny) * 0.14;

          let v = (wave1 * 0.28 + wave2 * 0.22 + ripple * 0.28 + grad + 0.38);
          v = Math.max(0, Math.min(0.999, v));
          const idx = Math.floor(v * CHAR_RAMP.length);
          rowStr += CHAR_RAMP[idx];
        }
        lines.push(rowStr);
      }
      el.textContent = lines.join("\n");
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [activeCount, inspecting]);

  return (
    <div
      onMouseMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        pointerRef.current = {
          x: (e.clientX - rect.left) / Math.max(1, rect.width),
          y: (e.clientY - rect.top) / Math.max(1, rect.height),
        };
      }}
      className="relative overflow-hidden border border-[#2B2B27] bg-[#141412] select-none"
    >
      {/* Subtle linear gradient mask over ASCII text for Braun Orange -> Warm Charcoal */}
      <pre
        ref={preRef}
        aria-hidden="true"
        className="font-mono-tech text-[10px] sm:text-[11px] leading-[1.15] tracking-[0.14em] px-3 py-2.5 whitespace-pre overflow-hidden bg-gradient-to-r from-[#3D3D37] via-[#9C9990] to-[#FF4D00] bg-clip-text text-transparent opacity-85"
      />

      <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-4 bg-gradient-to-l from-[#141412] via-[#141412]/80 to-transparent pl-10">
        <div className="text-right font-mono-tech">
          <div className="text-[10px] uppercase tracking-[0.2em] text-[#FF4D00]">
            {inspecting
              ? "SCANNING STREAM"
              : activeCount > 0
                ? `${activeCount} ACTIVE TRANSFER${activeCount > 1 ? "S" : ""}`
                : "ASCII SIGNAL FIELD"}
          </div>
          <div className="text-[10px] text-[#9C9990]">
            MULTI-CHUNK ENGINE · BATCH READY
          </div>
        </div>
      </div>
    </div>
  );
}
