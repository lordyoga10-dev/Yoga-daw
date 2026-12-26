import React from 'react';

interface ControlSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  formatValue?: (val: number) => string;
  onChange: (val: number) => void;
  defaultValue?: number;
  disabled?: boolean;
  accent?: 'amber' | 'emerald' | 'slate';
}

export const ControlSlider: React.FC<ControlSliderProps> = ({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  formatValue,
  onChange,
  defaultValue,
  disabled = false,
  accent = 'amber',
}) => {
  const displayValue = formatValue
    ? formatValue(value)
    : `${Number.isInteger(step) ? Math.round(value) : value.toFixed(1)}${unit}`;

  const percent = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
  const fillColor =
    disabled
      ? '#4b5563'
      : accent === 'emerald'
      ? '#10b981'
      : accent === 'slate'
      ? '#94a3b8'
      : '#f59e0b';

  return (
    <div className={`space-y-1 ${disabled ? 'opacity-50' : ''}`}>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span
          className="font-medium text-slate-300 select-none"
          onDoubleClick={() => {
            if (!disabled && typeof defaultValue === 'number') onChange(defaultValue);
          }}
        >
          {label}
        </span>
        <span className="font-mono text-[12px] font-medium text-slate-100 tabular-nums">
          {displayValue}
        </span>
      </div>
      <div className="relative flex min-h-[36px] items-center">
        <div className="pointer-events-none absolute inset-x-0 h-[6px] rounded-full bg-[#282d38]">
          <div
            className="h-full rounded-full transition-[width] duration-75"
            style={{ width: `${percent}%`, backgroundColor: fillColor }}
          />
        </div>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(parseFloat(e.target.value))}
          className="daw-slider relative z-10"
          aria-label={label}
        />
      </div>
    </div>
  );
};
