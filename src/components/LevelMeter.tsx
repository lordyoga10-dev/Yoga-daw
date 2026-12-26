import React from 'react';

interface LevelMeterProps {
  db: number;
  label?: string;
  orientation?: 'horizontal' | 'vertical';
  inverted?: boolean; // For gain reduction display (0 to -40dB)
}

export const LevelMeter: React.FC<LevelMeterProps> = ({
  db,
  label,
  orientation = 'horizontal',
  inverted = false,
}) => {
  if (inverted) {
    // Gain reduction meter: 0dB (no reduction) -> -48dB (full reduction bar)
    const gr = Math.max(0, Math.min(48, Math.abs(Math.min(0, db))));
    const pct = (gr / 48) * 100;
    return (
      <div className="space-y-1">
        {label && (
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>{label}</span>
            <span className="font-mono tabular-nums text-amber-300">
              {gr > 0.5 ? `-${gr.toFixed(1)} dB` : '0.0 dB'}
            </span>
          </div>
        )}
        <div className="h-2 w-full overflow-hidden rounded-full bg-[#242935]">
          <div
            className="ml-auto h-full rounded-full bg-amber-500 transition-[width] duration-75"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    );
  }

  // Standard -60dB to +3dB meter
  const pct = Math.max(0, Math.min(100, ((db + 60) / 63) * 100));
  const peakColor = db > -1 ? 'bg-red-500' : db > -9 ? 'bg-amber-400' : 'bg-emerald-500';

  if (orientation === 'vertical') {
    return (
      <div className="flex h-36 w-2.5 flex-col justify-end overflow-hidden rounded-full bg-[#222631]">
        <div
          className={`w-full rounded-full transition-[height] duration-75 ${peakColor}`}
          style={{ height: `${pct}%` }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-1">
      {label && (
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span>{label}</span>
          <span className="font-mono tabular-nums text-slate-200">
            {db <= -79 ? '-∞ dB' : `${db.toFixed(1)} dB`}
          </span>
        </div>
      )}
      <div className="h-2 w-full overflow-hidden rounded-full bg-[#222631]">
        <div
          className={`h-full rounded-full transition-[width] duration-75 ${peakColor}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
};
