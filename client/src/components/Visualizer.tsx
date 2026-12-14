import { useEffect, useRef } from 'react';
import { BAND_COUNT, bands, startLevels } from '../audio/levels.ts';

/** Rounded frequency bars drawn on a canvas, coloured with the current accent. */
export function Visualizer({ className = '' }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const stop = startLevels();
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return stop;
    let raf = 0;
    let n = 0;
    let color = '';
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      // The accent changes per song; re-read it twice a second rather than every frame.
      if (n++ % 30 === 0) color = getComputedStyle(canvas).color;
      ctx.fillStyle = color;
      const gap = 3;
      const bw = (w - gap * (BAND_COUNT - 1)) / BAND_COUNT;
      // Not laid out yet (or mid-transition): nothing sensible to draw.
      if (bw <= 0 || h <= 0) return;
      for (let i = 0; i < BAND_COUNT; i++) {
        const v = Math.min(1, (bands[i] ?? 0) * 1.25);
        const bh = Math.max(bw, v * h);
        const x = i * (bw + gap);
        ctx.globalAlpha = 0.35 + v * 0.65;
        ctx.beginPath();
        ctx.roundRect(x, (h - bh) / 2, bw, bh, bw / 2);
        ctx.fill();
      }
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      stop();
    };
  }, []);

  return <canvas ref={canvasRef} className={`block text-accent ${className}`} aria-hidden="true" />;
}
