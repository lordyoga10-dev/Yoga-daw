import React, { useEffect, useRef } from 'react';
import { LiveMeterSnapshot } from '../types/daw';

interface PitchTunerCanvasProps {
  meters: LiveMeterSnapshot;
  tuningEnabled: boolean;
  scaleLabel: string;
  keyName: string;
  compact?: boolean;
}

export const PitchTunerCanvas: React.FC<PitchTunerCanvasProps> = ({
  meters,
  tuningEnabled,
  scaleLabel,
  keyName,
  compact = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = canvas.clientWidth || 320;
    const height = canvas.clientHeight || (compact ? 64 : 84);
    if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
      canvas.width = width * dpr;
      canvas.height = height * dpr;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    // Subtle horizontal reference grid
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, height / 2);
    ctx.lineTo(width, height / 2);
    ctx.stroke();

    // Draw subtle frequency spectrum bars behind waveform
    const bars = 40;
    const barW = width / bars;
    for (let i = 0; i < bars; i++) {
      const mag = meters.spectrum[i] || 0;
      const barH = Math.max(2, mag * (height * 0.78));
      ctx.fillStyle = mag > 0.75 ? 'rgba(245,158,11,0.28)' : 'rgba(255,255,255,0.07)';
      ctx.fillRect(i * barW + 1, height - barH, barW - 2, barH);
    }

    // Draw live waveform line
    const wave = meters.waveform;
    ctx.beginPath();
    ctx.lineWidth = 2;
    ctx.strokeStyle = meters.gateOpen
      ? meters.isRecording
        ? '#ef4444'
        : '#f59e0b'
      : '#64748b';

    for (let i = 0; i < wave.length; i++) {
      const x = (i / (wave.length - 1)) * width;
      const y = height / 2 + wave[i] * (height * 0.9);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }, [meters, compact]);

  const hasPitch = meters.detectedHz > 0;
  const clampedCents = Math.max(-50, Math.min(50, meters.centsOff));
  const indicatorLeft = 50 + (clampedCents / 50) * 46;
  const inTune = hasPitch && Math.abs(meters.centsOff) <= 8;

  return (
    <div className="rounded-xl border border-white/[0.08] bg-[#14171E] p-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-baseline gap-2.5">
          <span className="font-mono text-2xl font-semibold tracking-tight text-white tabular-nums">
            {hasPitch ? meters.targetNote : '--'}
          </span>
          {hasPitch && (
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              {meters.detectedHz.toFixed(1)} Hz
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span>
            {keyName} {scaleLabel}
          </span>
          <span aria-hidden="true">·</span>
          <span className={meters.gateOpen ? 'text-emerald-400' : 'text-slate-500'}>
            {meters.gateOpen ? 'Gate Terbuka' : 'Gate Senyap'}
          </span>
        </div>
      </div>

      {/* Cents tuning meter bar */}
      <div className="mt-2.5">
        <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-[#222631]">
          {/* Center target notch */}
          <div className="absolute left-1/2 top-0 bottom-0 w-0.5 -translate-x-1/2 bg-emerald-400/70" />
          {hasPitch && (
            <div
              className={`absolute top-0.5 bottom-0.5 w-3 -translate-x-1/2 rounded-full transition-[left] duration-75 ${
                inTune ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
              style={{ left: `${indicatorLeft}%` }}
            />
          )}
        </div>
        <div className="mt-1 flex items-center justify-between font-mono text-[11px] text-slate-500 tabular-nums">
          <span>-50¢</span>
          <span className={hasPitch ? (inTune ? 'text-emerald-400' : 'text-amber-300') : ''}>
            {hasPitch
              ? `${meters.centsOff > 0 ? '+' : ''}${meters.centsOff}¢${
                  tuningEnabled ? ' · Koreksi aktif' : ''
                }`
              : 'Menunggu sinyal vokal'}
          </span>
          <span>+50¢</span>
        </div>
      </div>

      <canvas
        ref={canvasRef}
        className={`mt-2.5 block w-full rounded-lg bg-[#0F1115] ${compact ? 'h-14' : 'h-20'}`}
      />
    </div>
  );
};
