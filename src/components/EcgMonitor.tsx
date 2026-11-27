import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import type { SuspectStatus } from '../engine/types';

interface EcgMonitorProps {
  bpm: number;
  stress: number;
  status: SuspectStatus;
  spikeKey: number;
}

function ecgShape(phase: number, amplitude: number, jitter: number): number {
  // Normalized QRS complex in [0, 1)
  if (phase > 0.12 && phase < 0.2) {
    return -0.14 * amplitude * Math.sin(((phase - 0.12) / 0.08) * Math.PI);
  }
  if (phase >= 0.28 && phase < 0.32) {
    return 0.18 * amplitude;
  }
  if (phase >= 0.32 && phase < 0.37) {
    return -1.0 * amplitude;
  }
  if (phase >= 0.37 && phase < 0.42) {
    return 0.42 * amplitude;
  }
  if (phase >= 0.52 && phase < 0.66) {
    return -0.22 * amplitude * Math.sin(((phase - 0.52) / 0.14) * Math.PI);
  }
  return jitter;
}

export function EcgMonitor({ bpm, stress, status, spikeKey }: EcgMonitorProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [paused, setPaused] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  const color =
    status === 'lawyered_up'
      ? '#94a3b8'
      : stress >= 70 || status === 'fractured'
        ? '#f43f5e'
        : stress >= 45
          ? '#f59e0b'
          : '#10b981';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let offset = 0;
    let spikeBoost = spikeKey > 0 ? 1 : 0;

    const render = (staticOnly: boolean) => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      // Subtle oscilloscope grid
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.11)';
      ctx.lineWidth = 1;
      for (let x = 0; x < w; x += 24) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();

      const cyclesAcross = Math.max(2.2, (bpm / 60) * 2.2);
      const amp = (h * 0.32) * (1 + spikeBoost * 0.25);

      ctx.strokeStyle = color;
      ctx.lineWidth = 2.2;
      ctx.shadowColor = color;
      ctx.shadowBlur = 8;
      ctx.beginPath();

      for (let x = 0; x < w; x += 2) {
        if (status === 'lawyered_up') {
          const y = h / 2 + Math.sin((x + offset) * 0.04) * 1.2;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
          continue;
        }
        const rawPhase = ((x / w) * cyclesAcross + offset) % 1;
        const phase = rawPhase < 0 ? rawPhase + 1 : rawPhase;
        const microNoise = stress > 65 ? Math.sin(x * 0.6 + offset * 20) * 1.8 : 0;
        const y = h / 2 + ecgShape(phase, amp, microNoise);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.shadowBlur = 0;

      if (!staticOnly) {
        offset += 0.008 + (bpm / 60) * 0.007;
        spikeBoost = Math.max(0, spikeBoost - 0.025);
        rafId = window.requestAnimationFrame(() => render(false));
      }
    };

    if (paused) {
      render(true);
      return;
    }

    rafId = window.requestAnimationFrame(() => render(false));
    return () => window.cancelAnimationFrame(rafId);
  }, [bpm, stress, status, color, paused, spikeKey]);

  return (
    <div className="rounded-xl border border-slate-700/60 bg-slate-950/90 p-2.5">
      <div className="mb-1.5 flex items-center justify-between gap-1.5 text-xs">
        <div className="flex min-w-0 items-center gap-1.5 whitespace-nowrap font-mono">
          <span
            className="inline-block h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: color }}
            aria-hidden="true"
          />
          <span className="text-slate-400">ECG 测谎</span>
          <span className="font-bold tabular-nums" style={{ color }}>
            {status === 'lawyered_up' ? 'LOCKED' : `${bpm} BPM`}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-slate-700/80 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-300 transition-colors hover:border-slate-500 hover:text-white"
        >
          {paused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
          {paused ? '恢复' : '暂停'}
        </button>
      </div>
      <canvas
        ref={canvasRef}
        width={340}
        height={64}
        className="h-16 w-full rounded-md bg-[#06090f]"
        aria-label={`当前心率 ${bpm} BPM，压力值 ${stress}`}
      />
    </div>
  );
}
