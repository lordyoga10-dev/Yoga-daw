import React from 'react';
import { gainToDb } from '../audio/musicTheory';
import { DawTrack, LiveMeterSnapshot } from '../types/daw';
import { LevelMeter } from './LevelMeter';

interface MixerConsoleProps {
  tracks: DawTrack[];
  masterVolume: number;
  meters: LiveMeterSnapshot;
  onChangeTrack: (id: string, patch: Partial<DawTrack>) => void;
  onChangeMasterVolume: (val: number) => void;
}

export const MixerConsole: React.FC<MixerConsoleProps> = ({
  tracks,
  masterVolume,
  meters,
  onChangeTrack,
  onChangeMasterVolume,
}) => {
  return (
    <div className="space-y-4">
      <div className="daw-scroll flex gap-3 overflow-x-auto pb-2">
        {tracks.map((track) => {
          const db = gainToDb(track.volume);
          return (
            <div
              key={track.id}
              className="flex w-[112px] shrink-0 flex-col items-center rounded-xl border border-white/[0.08] bg-[#171A21] p-3"
            >
              <div className="flex w-full items-center justify-center gap-1.5">
                <span
                  className="h-2 w-2 rounded-sm"
                  style={{ backgroundColor: track.color }}
                />
                <span className="truncate text-xs font-semibold text-white">
                  {track.name}
                </span>
              </div>

              {/* Pan mini slider */}
              <div className="mt-3 w-full space-y-1">
                <div className="flex justify-between font-mono text-[10px] text-slate-400 tabular-nums">
                  <span>PAN</span>
                  <span>
                    {track.pan === 0
                      ? 'C'
                      : track.pan < 0
                      ? `L${Math.round(Math.abs(track.pan) * 100)}`
                      : `R${Math.round(track.pan * 100)}`}
                  </span>
                </div>
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.05}
                  value={track.pan}
                  onChange={(e) => onChangeTrack(track.id, { pan: parseFloat(e.target.value) })}
                  className="daw-slider"
                  aria-label={`Pan ${track.name}`}
                />
              </div>

              {/* Vertical fader */}
              <div className="my-2 flex h-[160px] w-full items-center justify-center">
                <input
                  type="range"
                  min={0}
                  max={1.25}
                  step={0.01}
                  value={track.volume}
                  onChange={(e) => onChangeTrack(track.id, { volume: parseFloat(e.target.value) })}
                  className="daw-fader-vertical"
                  aria-label={`Volume ${track.name}`}
                />
              </div>

              <span className="font-mono text-xs text-slate-200 tabular-nums">
                {db <= -79 ? '-∞ dB' : `${db > 0 ? '+' : ''}${db.toFixed(1)} dB`}
              </span>

              <div className="mt-2.5 flex w-full gap-1.5">
                <button
                  type="button"
                  onClick={() => onChangeTrack(track.id, { muted: !track.muted })}
                  className={`min-h-[36px] flex-1 rounded-lg border text-xs font-bold cursor-pointer ${
                    track.muted
                      ? 'border-amber-500/50 bg-amber-500/20 text-amber-300'
                      : 'border-white/10 bg-[#222631] text-slate-400'
                  }`}
                >
                  M
                </button>
                <button
                  type="button"
                  onClick={() => onChangeTrack(track.id, { solo: !track.solo })}
                  className={`min-h-[36px] flex-1 rounded-lg border text-xs font-bold cursor-pointer ${
                    track.solo
                      ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-300'
                      : 'border-white/10 bg-[#222631] text-slate-400'
                  }`}
                >
                  S
                </button>
              </div>
            </div>
          );
        })}

        {/* Master Strip */}
        <div className="flex w-[124px] shrink-0 flex-col items-center rounded-xl border border-amber-500/30 bg-[#1B1F28] p-3">
          <span className="text-xs font-semibold text-amber-300">Master Out</span>

          <div className="my-4 flex items-center gap-3">
            <div className="flex h-[156px] w-10 items-center justify-center">
              <input
                type="range"
                min={0}
                max={1.25}
                step={0.01}
                value={masterVolume}
                onChange={(e) => onChangeMasterVolume(parseFloat(e.target.value))}
                className="daw-fader-vertical"
                aria-label="Volume Master"
              />
            </div>
            <div className="flex gap-1.5">
              <LevelMeter db={meters.outputLevelDb} orientation="vertical" />
              <LevelMeter db={meters.masterPeakDb} orientation="vertical" />
            </div>
          </div>

          <span className="font-mono text-xs text-amber-200 tabular-nums">
            {gainToDb(masterVolume) <= -79
              ? '-∞ dB'
              : `${gainToDb(masterVolume) > 0 ? '+' : ''}${gainToDb(masterVolume).toFixed(1)} dB`}
          </span>
          <span className="mt-1 font-mono text-[10px] text-slate-400 tabular-nums">
            Peak {meters.masterPeakDb <= -79 ? '-∞' : meters.masterPeakDb.toFixed(1)} dB
          </span>
        </div>
      </div>
    </div>
  );
};
