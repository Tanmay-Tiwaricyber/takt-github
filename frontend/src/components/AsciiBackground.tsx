"use client";

import React, { useEffect, useRef } from "react";

interface AsciiBackgroundProps {
  activeCount: number;
  inspecting: boolean;
}

const CHAR_RAMP = " .·:-=+*#%@";

export function AsciiBackground({
  activeCount,
  inspecting,
}: AsciiBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pointerRef = useRef<{ x: number; y: number }>({ x: 0.5, y: 0.35 });
  const stateRef = useRef({ activeCount, inspecting });

  useEffect(() => {
    stateRef.current = { activeCount, inspecting };
  }, [activeCount, inspecting]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      pointerRef.current = {
        x: e.clientX / Math.max(1, window.innerWidth),
        y: e.clientY / Math.max(1, window.innerHeight),
      };
    };
    window.addEventListener("mousemove", onMove, { passive: true });
    return () => window.removeEventListener("mousemove", onMove);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let lastFrame = 0;

    const cellW = 14;
    const cellH = 20;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener("resize", resize);

    const draw = (now: number) => {
      rafId = requestAnimationFrame(draw);
      if (now - lastFrame < 42) return; // ~24fps silky ASCII motion
      lastFrame = now;

      const w = window.innerWidth;
      const h = window.innerHeight;
      const cols = Math.ceil(w / cellW);
      const rows = Math.ceil(h / cellH);

      const { activeCount: active, inspecting: isInspecting } = stateRef.current;
      const speed = isInspecting ? 0.0028 : active > 0 ? 0.0019 : 0.00085;
      const t = now * speed;
      const px = pointerRef.current.x;
      const py = pointerRef.current.y;

      ctx.clearRect(0, 0, w, h);
      ctx.font = '12px "JetBrains Mono", "Cascadia Mono", ui-monospace, monospace';
      ctx.textBaseline = "top";

      for (let r = 0; r < rows; r++) {
        const ny = r / Math.max(1, rows - 1);
        for (let c = 0; c < cols; c++) {
          const nx = c / Math.max(1, cols - 1);

          const dx = nx - px;
          const dy = (ny - py) * (h / Math.max(1, w));
          const dist = Math.sqrt(dx * dx + dy * dy);

          // Multi-layered interference field + diagonal gradient
          const w1 = Math.sin(nx * 5.2 - t * 1.15 + ny * 2.8);
          const w2 = Math.cos(nx * 3.1 + t * 0.75 - ny * 4.1);
          const w3 = Math.sin((nx + ny) * 4.5 - t * 0.9);
          const ripple = Math.sin(dist * 16.0 - t * 2.4) * Math.exp(-dist * 3.4);

          const raw = w1 * 0.25 + w2 * 0.22 + w3 * 0.16 + ripple * 0.34 + nx * 0.22 + 0.32;
          const intensity = Math.max(0, Math.min(0.999, raw));

          const charIdx = Math.floor(intensity * CHAR_RAMP.length);
          const ch = CHAR_RAMP[charIdx];
          if (ch === " ") continue;

          // Warm matte charcoal -> stone -> Braun signal orange gradient
          if (intensity > 0.74) {
            const alpha = isInspecting || active > 0 ? 0.52 : 0.36;
            ctx.fillStyle = `rgba(255, 77, 0, ${alpha})`;
          } else if (intensity > 0.52) {
            ctx.fillStyle = "rgba(180, 120, 75, 0.24)";
          } else {
            ctx.fillStyle = "rgba(120, 118, 108, 0.16)";
          }

          ctx.fillText(ch, c * cellW, r * cellH);
        }
      }
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0"
    />
  );
}
