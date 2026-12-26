import { Power } from 'lucide-react';
import React from 'react';
import {
  DELAY_DIVISIONS,
  HARMONY_INTERVAL_OPTIONS,
  NOTE_NAMES,
  SCALE_DEFINITIONS,
  divisionToMs,
} from '../audio/musicTheory';
import { VOCAL_PRESETS } from '../audio/presets';
import {
  FxModuleId,
  LiveMeterSnapshot,
  NoteName,
  ReverbSpace,
  ScaleType,
  VocalFxChain,
} from '../types/daw';
import { ControlSlider } from './ControlSlider';
import { LevelMeter } from './LevelMeter';

interface FxRackPanelProps {
  fx: VocalFxChain;
  bpm: number;
  activeModule: FxModuleId;
  activePresetId: string;
  meters: LiveMeterSnapshot;
  onSelectModule: (mod: FxModuleId) => void;
  onChangeFx: (next: VocalFxChain) => void;
  onSelectPreset: (presetId: string) => void;
}

const FX_TABS: { id: FxModuleId; label: string }[] = [
  { id: 'gate', label: 'Noise Gate' },
  { id: 'tuning', label: 'Tuning' },
  { id: 'harmony', label: 'Harmony' },
  { id: 'delay', label: 'Delay' },
  { id: 'reverb', label: 'Reverb' },
];

const REVERB_SPACES: { id: ReverbSpace; label: string }[] = [
  { id: 'room', label: 'Room' },
  { id: 'plate', label: 'Plate' },
  { id: 'hall', label: 'Hall' },
  { id: 'cathedral', label: 'Cathedral' },
];

export const FxRackPanel: React.FC<FxRackPanelProps> = ({
  fx,
  bpm,
  activeModule,
  activePresetId,
  meters,
  onSelectModule,
  onChangeFx,
  onSelectPreset,
}) => {
  const isModuleEnabled = (id: FxModuleId): boolean => fx[id].enabled;

  const toggleModule = (id: FxModuleId) => {
    onChangeFx({
      ...fx,
      [id]: { ...fx[id], enabled: !fx[id].enabled },
    });
  };

  const activeDelayMs = fx.delay.syncBpm
    ? divisionToMs(fx.delay.division, bpm)
    : fx.delay.timeMs;

  return (
    <div className="space-y-4">
      {/* Presets & Master Bypass Strip */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="daw-scroll flex gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          {VOCAL_PRESETS.map((preset) => {
            const selected = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectPreset(preset.id)}
                className={`min-h-[38px] shrink-0 rounded-lg border px-3 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  selected
                    ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                    : 'border-white/[0.08] bg-[#171A21] text-slate-300 hover:border-white/20 hover:text-white'
                }`}
              >
                {preset.name}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => onChangeFx({ ...fx, masterBypass: !fx.masterBypass })}
          className={`inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
            fx.masterBypass
              ? 'border-red-500/40 bg-red-500/15 text-red-300'
              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
          }`}
          aria-pressed={fx.masterBypass}
        >
          <Power className="h-3.5 w-3.5" />
          {fx.masterBypass ? 'FX Bypass (Dry)' : 'FX Aktif'}
        </button>
      </div>

      {/* Signal Chain Selector Tabs */}
      <div className="grid grid-cols-5 gap-1 rounded-xl border border-white/[0.07] bg-[#14171E] p-1">
        {FX_TABS.map((tab) => {
          const isActive = activeModule === tab.id;
          const isOn = isModuleEnabled(tab.id) && !fx.masterBypass;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectModule(tab.id)}
              className={`flex min-h-[44px] flex-col items-center justify-center rounded-lg px-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                isActive
                  ? 'bg-[#252A36] text-white'
                  : 'text-slate-400 hover:bg-white/[0.03] hover:text-slate-200'
              }`}
            >
              <span className="truncate max-w-full">{tab.label}</span>
              <span className={`mt-0.5 text-[10px] ${isOn ? 'text-amber-400' : 'text-slate-600'}`}>
                {isOn ? 'Aktif' : 'Mati'}
              </span>
            </button>
          );
        })}
      </div>

      {/* Active FX Module Panel */}
      <div
        className={`rounded-xl border border-white/[0.08] bg-[#171A21] p-4 sm:p-5 transition-opacity ${
          fx.masterBypass ? 'opacity-65' : ''
        }`}
      >
        {/* Module Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
          <div>
            <h3 className="text-base font-semibold text-white">
              {activeModule === 'gate' && 'Noise Gate'}
              {activeModule === 'tuning' && 'Vocal Tuning & Auto-Tune'}
              {activeModule === 'harmony' && 'Vocal Harmony'}
              {activeModule === 'delay' && 'Stereo Delay'}
              {activeModule === 'reverb' && 'Convolution Reverb'}
            </h3>
            <p className="mt-0.5 text-xs text-slate-400">
              {activeModule === 'gate' && 'Menyaring noise ruangan, kipas, dan nafas di jeda vokal.'}
              {activeModule === 'tuning' && 'Mengunci tinggi nada vokal secara real-time sesuai tangga nada.'}
              {activeModule === 'harmony' && 'Menambahkan hingga 2 suara backing harmony stereo otomatis.'}
              {activeModule === 'delay' && 'Gema vokal sinkron tempo BPM dengan mode stereo ping-pong.'}
              {activeModule === 'reverb' && 'Simulasi ruang akustik realistis untuk kedalaman vokal.'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => toggleModule(activeModule)}
            className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              isModuleEnabled(activeModule)
                ? 'border-amber-500/40 bg-amber-500 text-[#0F1115]'
                : 'border-white/10 bg-[#222631] text-slate-300'
            }`}
            aria-pressed={isModuleEnabled(activeModule)}
          >
            <Power className="h-3.5 w-3.5" />
            {isModuleEnabled(activeModule) ? 'Hidup' : 'Mati'}
          </button>
        </div>

        {/* NOISE GATE */}
        {activeModule === 'gate' && (
          <div className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <LevelMeter db={meters.inputLevelDb} label="Sinyal Masuk" />
              <LevelMeter
                db={meters.gateGainReductionDb}
                label={`Reduksi Gate (${meters.gateOpen ? 'Terbuka' : 'Tertutup'})`}
                inverted
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <ControlSlider
                label="Threshold"
                value={fx.gate.thresholdDb}
                min={-80}
                max={-10}
                step={1}
                unit=" dB"
                defaultValue={-42}
                disabled={!fx.gate.enabled}
                onChange={(v) => onChangeFx({ ...fx, gate: { ...fx.gate, thresholdDb: v } })}
              />
              <ControlSlider
                label="Kedalaman Reduksi"
                value={fx.gate.reductionDb}
                min={-80}
                max={-6}
                step={1}
                unit=" dB"
                defaultValue={-46}
                disabled={!fx.gate.enabled}
                onChange={(v) => onChangeFx({ ...fx, gate: { ...fx.gate, reductionDb: v } })}
              />
              <ControlSlider
                label="Attack"
                value={fx.gate.attackMs}
                min={1}
                max={80}
                step={1}
                unit=" ms"
                defaultValue={6}
                disabled={!fx.gate.enabled}
                onChange={(v) => onChangeFx({ ...fx, gate: { ...fx.gate, attackMs: v } })}
              />
              <ControlSlider
                label="Hold"
                value={fx.gate.holdMs}
                min={10}
                max={350}
                step={5}
                unit=" ms"
                defaultValue={85}
                disabled={!fx.gate.enabled}
                onChange={(v) => onChangeFx({ ...fx, gate: { ...fx.gate, holdMs: v } })}
              />
              <ControlSlider
                label="Release"
                value={fx.gate.releaseMs}
                min={20}
                max={750}
                step={5}
                unit=" ms"
                defaultValue={180}
                disabled={!fx.gate.enabled}
                onChange={(v) => onChangeFx({ ...fx, gate: { ...fx.gate, releaseMs: v } })}
              />
            </div>
          </div>
        )}

        {/* VOCAL TUNING */}
        {activeModule === 'tuning' && (
          <div className="mt-4 space-y-4">
            {/* Key Selector */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-300">Kunci Dasar (Key)</span>
                <span className="font-mono text-amber-300 tabular-nums">
                  {fx.tuning.key} {SCALE_DEFINITIONS[fx.tuning.scale].shortLabel}
                </span>
              </div>
              <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-12">
                {NOTE_NAMES.map((note: NoteName) => {
                  const selected = fx.tuning.key === note;
                  return (
                    <button
                      key={note}
                      type="button"
                      onClick={() => onChangeFx({ ...fx, tuning: { ...fx.tuning, key: note } })}
                      className={`min-h-[40px] rounded-lg border font-mono text-xs font-semibold transition-colors cursor-pointer ${
                        selected
                          ? 'border-amber-500 bg-amber-500 text-[#0F1115]'
                          : 'border-white/[0.08] bg-[#1F232D] text-slate-200 hover:border-white/20'
                      }`}
                    >
                      {note}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Scale Select */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="scale-select" className="block text-xs font-medium text-slate-300">
                  Tangga Nada (Scale)
                </label>
                <select
                  id="scale-select"
                  value={fx.tuning.scale}
                  onChange={(e) =>
                    onChangeFx({
                      ...fx,
                      tuning: { ...fx.tuning, scale: e.target.value as ScaleType },
                    })
                  }
                  className="min-h-[44px] w-full rounded-xl border border-white/10 bg-[#14171E] px-3 text-sm text-white focus:border-amber-500/60 focus:outline-none"
                >
                  {(Object.keys(SCALE_DEFINITIONS) as ScaleType[]).map((s) => (
                    <option key={s} value={s} className="bg-[#14171E] text-white">
                      {SCALE_DEFINITIONS[s].label}
                    </option>
                  ))}
                </select>
              </div>

              <ControlSlider
                label="Referensi Nada A4"
                value={fx.tuning.referenceHz}
                min={432}
                max={446}
                step={1}
                unit=" Hz"
                defaultValue={440}
                disabled={!fx.tuning.enabled}
                onChange={(v) => onChangeFx({ ...fx, tuning: { ...fx.tuning, referenceHz: v } })}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <ControlSlider
                label="Kecepatan Retune"
                value={fx.tuning.retuneSpeed}
                min={0}
                max={100}
                step={1}
                defaultValue={28}
                disabled={!fx.tuning.enabled}
                formatValue={(v) => (v <= 12 ? `${v} (Tegas)` : v >= 65 ? `${v} (Alami)` : `${v} ms`)}
                onChange={(v) => onChangeFx({ ...fx, tuning: { ...fx.tuning, retuneSpeed: v } })}
              />
              <ControlSlider
                label="Kekuatan Koreksi"
                value={fx.tuning.strength}
                min={0}
                max={100}
                step={1}
                unit="%"
                defaultValue={85}
                disabled={!fx.tuning.enabled}
                onChange={(v) => onChangeFx({ ...fx, tuning: { ...fx.tuning, strength: v } })}
              />
              <ControlSlider
                label="Humanize (Vibrato)"
                value={fx.tuning.humanize}
                min={0}
                max={100}
                step={1}
                unit="%"
                defaultValue={20}
                disabled={!fx.tuning.enabled}
                onChange={(v) => onChangeFx({ ...fx, tuning: { ...fx.tuning, humanize: v } })}
              />
              <ControlSlider
                label="Geser Nada / Transpose"
                value={fx.tuning.shiftSemitones}
                min={-12}
                max={12}
                step={1}
                defaultValue={0}
                disabled={!fx.tuning.enabled}
                formatValue={(v) => `${v > 0 ? '+' : ''}${v} st`}
                onChange={(v) =>
                  onChangeFx({ ...fx, tuning: { ...fx.tuning, shiftSemitones: v } })
                }
              />
            </div>
          </div>
        )}

        {/* HARMONY */}
        {activeModule === 'harmony' && (
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-slate-400">
                Harmoni mengikuti kunci <strong className="text-slate-200">{fx.tuning.key} {SCALE_DEFINITIONS[fx.tuning.scale].shortLabel}</strong>
              </span>
              <button
                type="button"
                onClick={() =>
                  onChangeFx({
                    ...fx,
                    harmony: { ...fx.harmony, scaleLock: !fx.harmony.scaleLock },
                  })
                }
                className={`min-h-[36px] rounded-lg border px-3 text-xs font-medium cursor-pointer ${
                  fx.harmony.scaleLock
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : 'border-white/10 bg-[#1F232D] text-slate-400'
                }`}
              >
                {fx.harmony.scaleLock ? 'Kunci Diatonik: Aktif' : 'Interval Tetap'}
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <ControlSlider
                label="Harmony Mix"
                value={fx.harmony.mix}
                min={0}
                max={100}
                step={1}
                unit="%"
                defaultValue={32}
                disabled={!fx.harmony.enabled}
                onChange={(v) => onChangeFx({ ...fx, harmony: { ...fx.harmony, mix: v } })}
              />
              <ControlSlider
                label="Lebar Stereo (Spread)"
                value={fx.harmony.spread}
                min={0}
                max={100}
                step={1}
                unit="%"
                defaultValue={70}
                disabled={!fx.harmony.enabled}
                onChange={(v) => onChangeFx({ ...fx, harmony: { ...fx.harmony, spread: v } })}
              />
            </div>

            {/* Two harmony voices */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(['voice1', 'voice2'] as const).map((voiceKey, idx) => {
                const voice = fx.harmony[voiceKey];
                return (
                  <div
                    key={voiceKey}
                    className="space-y-3 rounded-xl border border-white/[0.07] bg-[#14171E] p-3.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-white">
                        Suara Harmoni {idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onChangeFx({
                            ...fx,
                            harmony: {
                              ...fx.harmony,
                              [voiceKey]: { ...voice, enabled: !voice.enabled },
                            },
                          })
                        }
                        className={`min-h-[34px] rounded-md px-2.5 text-xs font-medium cursor-pointer ${
                          voice.enabled
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-[#222631] text-slate-500'
                        }`}
                      >
                        {voice.enabled ? 'Aktif' : 'Mati'}
                      </button>
                    </div>

                    <select
                      aria-label={`Interval suara harmoni ${idx + 1}`}
                      value={voice.interval}
                      onChange={(e) =>
                        onChangeFx({
                          ...fx,
                          harmony: {
                            ...fx.harmony,
                            [voiceKey]: { ...voice, interval: parseInt(e.target.value, 10) },
                          },
                        })
                      }
                      className="min-h-[42px] w-full rounded-lg border border-white/10 bg-[#1A1E27] px-3 text-sm text-white focus:border-amber-500/60 focus:outline-none"
                    >
                      {HARMONY_INTERVAL_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value} className="bg-[#1A1E27]">
                          {opt.label}
                        </option>
                      ))}
                    </select>

                    <ControlSlider
                      label="Level"
                      value={voice.level}
                      min={0}
                      max={100}
                      step={1}
                      unit="%"
                      disabled={!fx.harmony.enabled || !voice.enabled}
                      onChange={(v) =>
                        onChangeFx({
                          ...fx,
                          harmony: { ...fx.harmony, [voiceKey]: { ...voice, level: v } },
                        })
                      }
                    />
                    <ControlSlider
                      label="Pan"
                      value={Math.round(voice.pan * 100)}
                      min={-100}
                      max={100}
                      step={5}
                      defaultValue={idx === 0 ? -65 : 65}
                      disabled={!fx.harmony.enabled || !voice.enabled}
                      formatValue={(v) => (v === 0 ? 'Tengah' : v < 0 ? `L ${Math.abs(v)}` : `R ${v}`)}
                      onChange={(v) =>
                        onChangeFx({
                          ...fx,
                          harmony: { ...fx.harmony, [voiceKey]: { ...voice, pan: v / 100 } },
                        })
                      }
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* DELAY */}
        {activeModule === 'delay' && (
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 rounded-lg bg-[#111319] p-1">
                <button
                  type="button"
                  onClick={() => onChangeFx({ ...fx, delay: { ...fx.delay, syncBpm: true } })}
                  className={`min-h-[34px] rounded-md px-3 text-xs font-medium cursor-pointer ${
                    fx.delay.syncBpm ? 'bg-[#282E3B] text-white' : 'text-slate-400'
                  }`}
                >
                  Sinkron BPM ({bpm})
                </button>
                <button
                  type="button"
                  onClick={() => onChangeFx({ ...fx, delay: { ...fx.delay, syncBpm: false } })}
                  className={`min-h-[34px] rounded-md px-3 text-xs font-medium cursor-pointer ${
                    !fx.delay.syncBpm ? 'bg-[#282E3B] text-white' : 'text-slate-400'
                  }`}
                >
                  Manual ms
                </button>
              </div>

              <button
                type="button"
                onClick={() =>
                  onChangeFx({ ...fx, delay: { ...fx.delay, pingPong: !fx.delay.pingPong } })
                }
                className={`min-h-[36px] rounded-lg border px-3 text-xs font-medium cursor-pointer ${
                  fx.delay.pingPong
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                    : 'border-white/10 bg-[#1F232D] text-slate-400'
                }`}
              >
                Ping-Pong: {fx.delay.pingPong ? 'Aktif' : 'Mono'}
              </button>
            </div>

            {fx.delay.syncBpm ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-300">
                  <span>Pembagian Tempo</span>
                  <span className="font-mono text-amber-300 tabular-nums">{activeDelayMs} ms</span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {DELAY_DIVISIONS.map((d) => (
                    <button
                      key={d.value}
                      type="button"
                      onClick={() =>
                        onChangeFx({ ...fx, delay: { ...fx.delay, division: d.value } })
                      }
                      className={`min-h-[40px] rounded-lg border font-mono text-xs font-medium cursor-pointer ${
                        fx.delay.division === d.value
                          ? 'border-amber-500 bg-amber-500 text-[#0F1115]'
                          : 'border-white/[0.08] bg-[#1F232D] text-slate-200'
                      }`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <ControlSlider
                label="Waktu Delay"
                value={fx.delay.timeMs}
                min={40}
                max={1200}
                step={5}
                unit=" ms"
                defaultValue={375}
                disabled={!fx.delay.enabled}
                onChange={(v) => onChangeFx({ ...fx, delay: { ...fx.delay, timeMs: v } })}
              />
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <ControlSlider
                label="Feedback"
                value={fx.delay.feedback}
                min={0}
                max={88}
                step={1}
                unit="%"
                defaultValue={28}
                disabled={!fx.delay.enabled}
                onChange={(v) => onChangeFx({ ...fx, delay: { ...fx.delay, feedback: v } })}
              />
              <ControlSlider
                label="Mix (Wet)"
                value={fx.delay.mix}
                min={0}
                max={100}
                step={1}
                unit="%"
                defaultValue={22}
                disabled={!fx.delay.enabled}
                onChange={(v) => onChangeFx({ ...fx, delay: { ...fx.delay, mix: v } })}
              />
              <ControlSlider
                label="Tone (Low-Pass)"
                value={fx.delay.toneHz}
                min={800}
                max={9000}
                step={100}
                defaultValue={3400}
                disabled={!fx.delay.enabled}
                formatValue={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)} kHz` : `${v} Hz`)}
                onChange={(v) => onChangeFx({ ...fx, delay: { ...fx.delay, toneHz: v } })}
              />
            </div>
          </div>
        )}

        {/* REVERB */}
        {activeModule === 'reverb' && (
          <div className="mt-4 space-y-4">
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-slate-300">Karakter Ruang</span>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {REVERB_SPACES.map((space) => (
                  <button
                    key={space.id}
                    type="button"
                    onClick={() =>
                      onChangeFx({ ...fx, reverb: { ...fx.reverb, space: space.id } })
                    }
                    className={`min-h-[42px] rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                      fx.reverb.space === space.id
                        ? 'border-amber-500 bg-amber-500 text-[#0F1115]'
                        : 'border-white/[0.08] bg-[#1F232D] text-slate-200 hover:border-white/20'
                    }`}
                  >
                    {space.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <ControlSlider
                label="Mix (Wet)"
                value={fx.reverb.mix}
                min={0}
                max={100}
                step={1}
                unit="%"
                defaultValue={26}
                disabled={!fx.reverb.enabled}
                onChange={(v) => onChangeFx({ ...fx, reverb: { ...fx.reverb, mix: v } })}
              />
              <ControlSlider
                label="Decay (Panjang Ekor)"
                value={fx.reverb.decaySec}
                min={0.4}
                max={6.5}
                step={0.1}
                unit=" s"
                defaultValue={1.9}
                disabled={!fx.reverb.enabled}
                onChange={(v) => onChangeFx({ ...fx, reverb: { ...fx.reverb, decaySec: v } })}
              />
              <ControlSlider
                label="Pre-Delay"
                value={fx.reverb.preDelayMs}
                min={0}
                max={120}
                step={2}
                unit=" ms"
                defaultValue={22}
                disabled={!fx.reverb.enabled}
                onChange={(v) => onChangeFx({ ...fx, reverb: { ...fx.reverb, preDelayMs: v } })}
              />
              <ControlSlider
                label="Damping (Kehangatan)"
                value={fx.reverb.dampingHz}
                min={1200}
                max={12000}
                step={200}
                defaultValue={5800}
                disabled={!fx.reverb.enabled}
                formatValue={(v) => `${(v / 1000).toFixed(1)} kHz`}
                onChange={(v) => onChangeFx({ ...fx, reverb: { ...fx.reverb, dampingHz: v } })}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
