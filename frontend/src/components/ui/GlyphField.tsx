"use client";

import { useEffect, useRef } from "react";

const RAMP = " .·:-=+*%#";

export default function GlyphField({ className = "", intensity = 1, cell = 16, spotlight = true }: {
  className?: string; intensity?: number; cell?: number; spotlight?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const cw = cell, ch = Math.round(cell * 1.5);
    let w = 0, h = 0, cols = 0, rows = 0, raf = 0, last = 0, visible = true;
    const mouse = { x: -1e4, y: -1e4, tx: -1e4, ty: -1e4 };

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = r.width; h = r.height;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cols = Math.ceil(w / cw) + 1; rows = Math.ceil(h / ch) + 1;
      ctx.font = `${Math.round(cell * 0.75)}px ${getComputedStyle(document.body).getPropertyValue("--font-mono") || "monospace"}, monospace`;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
    };

    const draw = (t: number) => {
      ctx.clearRect(0, 0, w, h);
      mouse.x += (mouse.tx - mouse.x) * 0.12;
      mouse.y += (mouse.ty - mouse.y) * 0.12;
      const s = t / 1000;
      for (let j = 0; j < rows; j++) {
        const y = j * ch + ch / 2;
        for (let i = 0; i < cols; i++) {
          const x = i * cw + cw / 2;
          let v = (Math.sin(i * 0.11 + s * 0.6) + Math.sin(j * 0.17 - s * 0.45) + Math.sin((i + j) * 0.07 + s * 0.3)) / 3;
          v = (v + 1) / 2;
          v = Math.pow(v, 1.6) * 0.85;
          if (spotlight) {
            const dx = x - mouse.x, dy = y - mouse.y;
            v += Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy) / 220) * 0.6;
          }
          v = Math.min(1, v);
          const k = Math.floor(v * (RAMP.length - 1));
          if (k === 0) continue;
          ctx.fillStyle = `rgba(255,255,255,${(0.07 + v * 0.5) * intensity})`;
          ctx.fillText(RAMP[k], x, y);
        }
      }
    };

    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      if (!visible || document.hidden || t - last < 33) return;
      last = t;
      draw(t);
    };

    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      mouse.tx = e.clientX - r.left; mouse.ty = e.clientY - r.top;
    };

    resize();
    const ro = new ResizeObserver(() => { resize(); if (still) draw(0); });
    ro.observe(canvas);
    if (still) { draw(0); return () => ro.disconnect(); }

    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
    io.observe(canvas);
    if (spotlight && fine) window.addEventListener("pointermove", onMove, { passive: true });
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); io.disconnect();
      window.removeEventListener("pointermove", onMove);
    };
  }, [cell, intensity, spotlight]);

  return <canvas ref={ref} aria-hidden className={`pointer-events-none block w-full h-full ${className}`} />;
}
