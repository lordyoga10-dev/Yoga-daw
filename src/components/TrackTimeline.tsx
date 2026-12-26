import { Mic, Trash2, Upload } from 'lucide-react';
import React, { useRef } from 'react';
import { formatTimecode } from '../audio/musicTheory';
import { DawTrack } from '../types/daw';

interface TrackTimelineProps {
  tracks: DawTrack[];
  armedTrackId: string;
  playheadSec: number;
  totalTimelineSec: number;
  isRecording: boolean;
  onSelectArm: (id: string) => void;
  onToggleMute: (id: string) => void;
  onToggleSolo: (id: string) => void;
  onClearClip: (id: string) => void;
  onSeek: (sec: number) => void;
  onImportBacking: (trackId: string, file: File) => void;
}

export const TrackTimeline: React.FC<TrackTimelineProps> = ({
  tracks,
  armedTrackId,
  playheadSec,
  totalTimelineSec,
  isRecording,
  onSelectArm,
  onToggleMute,
  onToggleSolo,
  onClearClip,
  onSeek,
  onImportBacking,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const backingTrackIdRef = useRef<string | null>(null);

  const safeTotal = Math.max(20, totalTimelineSec);
  const playheadPct = Math.min(100, (playheadSec / safeTotal) * 100);

  const handleRulerClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeek(frac * safeTotal);
  };

  return (
    <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#14171E]">
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file && backingTrackIdRef.current) {
            onImportBacking(backingTrackIdRef.current, file);
          }
          e.target.value = '';
        }}
      />

      {/* Timeline Header / Ruler */}
      <div className="flex border-b border-white/[0.07] bg-[#171A21]">
        <div className="flex w-[124px] shrink-0 items-center px-3 py-2 text-[11px] font-medium text-slate-400 sm:w-[152px]">
          Track Multi-Layar
        </div>
        <div
          className="relative flex-1 cursor-pointer select-none px-2 py-2"
          onClick={handleRulerClick}
        >
          <div className="flex items-center justify-between font-mono text-[10px] text-slate-500 tabular-nums">
            <span>00:00</span>
            <span>{formatTimecode(safeTotal * 0.25).slice(0, 5)}</span>
            <span>{formatTimecode(safeTotal * 0.5).slice(0, 5)}</span>
            <span>{formatTimecode(safeTotal * 0.75).slice(0, 5)}</span>
            <span>{formatTimecode(safeTotal).slice(0, 5)}</span>
          </div>
        </div>
      </div>

      {/* Track Rows */}
      <div className="divide-y divide-white/[0.06]">
        {tracks.map((track) => {
          const isArmed = armedTrackId === track.id;
          const clipLeftPct = track.clip ? (track.clip.startSec / safeTotal) * 100 : 0;
          const clipWidthPct = track.clip
            ? Math.max(4, (track.clip.durationSec / safeTotal) * 100)
            : 0;

          return (
            <div key={track.id} className="flex min-h-[68px] items-stretch">
              {/* Track Control Header */}
              <div className="flex w-[124px] shrink-0 flex-col justify-between gap-1.5 border-r border-white/[0.06] bg-[#171A21] p-2 sm:w-[152px]">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-sm"
                    style={{ backgroundColor: track.color }}
                  />
                  <span className="truncate text-xs font-semibold text-slate-100">
                    {track.name}
                  </span>
                </div>

                <div className="flex items-center gap-1">
                  {track.role !== 'backing' ? (
                    <button
                      type="button"
                      onClick={() => onSelectArm(track.id)}
                      className={`flex h-7 w-7 items-center justify-center rounded border text-[10px] font-bold transition-colors cursor-pointer ${
                        isArmed
                          ? isRecording
                            ? 'border-red-500 bg-red-500 text-white'
                            : 'border-red-500/60 bg-red-500/20 text-red-300'
                          : 'border-white/10 bg-[#222631] text-slate-400 hover:text-white'
                      }`}
                      title="Siapkan rekam di track ini"
                      aria-label={`Pilih ${track.name} untuk merekam`}
                    >
                      <Mic className="h-3.5 w-3.5" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        backingTrackIdRef.current = track.id;
                        fileInputRef.current?.click();
                      }}
                      className="flex h-7 w-7 items-center justify-center rounded border border-white/10 bg-[#222631] text-amber-300 hover:bg-[#2A303E] cursor-pointer"
                      title="Impor file audio backing (MP3/WAV)"
                      aria-label="Impor file audio backing"
                    >
                      <Upload className="h-3.5 w-3.5" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onToggleMute(track.id)}
                    className={`h-7 w-7 rounded border text-[10px] font-bold cursor-pointer ${
                      track.muted
                        ? 'border-amber-500/60 bg-amber-500/20 text-amber-300'
                        : 'border-white/10 bg-[#222631] text-slate-400 hover:text-white'
                    }`}
                    aria-label={`Mute ${track.name}`}
                  >
                    M
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleSolo(track.id)}
                    className={`h-7 w-7 rounded border text-[10px] font-bold cursor-pointer ${
                      track.solo
                        ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-300'
                        : 'border-white/10 bg-[#222631] text-slate-400 hover:text-white'
                    }`}
                    aria-label={`Solo ${track.name}`}
                  >
                    S
                  </button>
                  {track.clip && (
                    <button
                      type="button"
                      onClick={() => onClearClip(track.id)}
                      className="ml-auto flex h-7 w-7 items-center justify-center rounded text-slate-500 hover:bg-red-500/15 hover:text-red-400 cursor-pointer"
                      aria-label={`Hapus rekaman ${track.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Waveform Lane */}
              <div
                className="relative flex-1 cursor-pointer overflow-hidden bg-[#101318]"
                onClick={handleRulerClick}
              >
                {/* Beat grid hairlines */}
                <div className="pointer-events-none absolute inset-0 flex justify-evenly opacity-20">
                  <div className="h-full w-px bg-white/20" />
                  <div className="h-full w-px bg-white/20" />
                  <div className="h-full w-px bg-white/20" />
                </div>

                {track.clip ? (
                  <div
                    className="absolute top-1.5 bottom-1.5 overflow-hidden rounded-md border border-white/15 px-1.5 py-1"
                    style={{
                      left: `${clipLeftPct}%`,
                      width: `${clipWidthPct}%`,
                      backgroundColor: `${track.color}24`,
                    }}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-[10px] font-medium text-white">
                        {track.clip.name}
                      </span>
                      <span className="shrink-0 font-mono text-[9px] text-slate-300 tabular-nums">
                        {track.clip.durationSec.toFixed(1)}s
                      </span>
                    </div>
                    <div className="mt-1 flex h-8 items-center gap-[1.5px]">
                      {track.clip.peaks.slice(0, 72).map((p, idx) => (
                        <span
                          key={idx}
                          className="flex-1 rounded-full"
                          style={{
                            height: `${Math.max(12, Math.round(p * 100))}%`,
                            backgroundColor: track.color,
                            opacity: track.muted ? 0.35 : 0.85,
                          }}
                        />
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="flex h-full items-center px-3 text-[11px] text-slate-600">
                    {track.role === 'backing'
                      ? 'Ketuk ikon unggah untuk impor MP3/WAV backing track'
                      : isArmed
                      ? 'Siap merekam — tekan tombol Rekam di bawah'
                      : 'Kosong'}
                  </div>
                )}

                {/* Playhead Line */}
                <div
                  className="pointer-events-none absolute top-0 bottom-0 w-px bg-amber-400"
                  style={{ left: `${playheadPct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
