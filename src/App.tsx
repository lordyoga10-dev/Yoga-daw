import {
  AudioWaveform,
  Circle,
  Download,
  Headphones,
  LayoutGrid,
  Mic,
  MicOff,
  Pause,
  Play,
  SkipBack,
  SlidersHorizontal,
  Sparkles,
  Square,
  Volume2,
  X,
  Youtube,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SCALE_DEFINITIONS, formatTimecode } from './audio/musicTheory';
import {
  DEFAULT_FX_CHAIN,
  DEFAULT_YOUTUBE_PLAYLIST,
  VOCAL_PRESETS,
} from './audio/presets';
import { vocalEngine } from './audio/vocalEngine';
import { FxRackPanel } from './components/FxRackPanel';
import { MixerConsole } from './components/MixerConsole';
import { PitchTunerCanvas } from './components/PitchTunerCanvas';
import { PWAInstallButton } from './components/PWAInstallButton';
import { TrackTimeline } from './components/TrackTimeline';
import { YouTubePlayerPanel } from './components/YouTubePlayerPanel';
import {
  DawTrack,
  FxModuleId,
  LiveMeterSnapshot,
  NoteName,
  SavedProjectMeta,
  StudioTab,
  VocalFxChain,
  YouTubeTrackItem,
} from './types/daw';

const STORAGE_KEY = 'vokara_studio_state_v1';

const INITIAL_TRACKS: DawTrack[] = [
  {
    id: 'trk-vocal-1',
    name: 'Vokal Utama',
    role: 'vocal',
    color: '#F59E0B',
    volume: 0.95,
    pan: 0,
    muted: false,
    solo: false,
    armed: true,
    useFx: true,
    clip: null,
  },
  {
    id: 'trk-vocal-2',
    name: 'Layer Harmoni',
    role: 'harmony',
    color: '#10B981',
    volume: 0.82,
    pan: 0,
    muted: false,
    solo: false,
    armed: false,
    useFx: true,
    clip: null,
  },
  {
    id: 'trk-backing-1',
    name: 'Audio Backing',
    role: 'backing',
    color: '#60A5FA',
    volume: 0.78,
    pan: 0,
    muted: false,
    solo: false,
    armed: false,
    useFx: false,
    clip: null,
  },
];

const INITIAL_METERS: LiveMeterSnapshot = {
  inputLevelDb: -80,
  outputLevelDb: -80,
  gateGainReductionDb: 0,
  gateOpen: true,
  detectedHz: 0,
  detectedNote: '--',
  targetNote: '--',
  centsOff: 0,
  correctionSemitones: 0,
  confidence: 0,
  spectrum: new Float32Array(64),
  waveform: new Float32Array(128),
  isMicActive: false,
  isDemoPlaying: false,
  isRecording: false,
  recordDurationSec: 0,
  masterPeakDb: -80,
};

function loadSavedState(): Partial<SavedProjectMeta> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<SavedProjectMeta>;
  } catch {
    return {};
  }
}

export default function App() {
  const saved = useRef(loadSavedState()).current;

  const [activeTab, setActiveTab] = useState<StudioTab>('studio');
  const [activeFxModule, setActiveFxModule] = useState<FxModuleId>('tuning');
  const [bpm, setBpm] = useState<number>(saved.bpm || 120);
  const [fx, setFx] = useState<VocalFxChain>(saved.fx || structuredClone(DEFAULT_FX_CHAIN));
  const [activePresetId, setActivePresetId] = useState<string>(
    saved.activePresetId || 'pop-studio'
  );
  const [playlist, setPlaylist] = useState<YouTubeTrackItem[]>(
    saved.youtubePlaylist && saved.youtubePlaylist.length > 0
      ? saved.youtubePlaylist
      : DEFAULT_YOUTUBE_PLAYLIST
  );
  const [activeVideoId, setActiveVideoId] = useState<string>(
    saved.activeVideoId || DEFAULT_YOUTUBE_PLAYLIST[0].videoId
  );

  const [tracks, setTracks] = useState<DawTrack[]>(INITIAL_TRACKS);
  const [armedTrackId, setArmedTrackId] = useState<string>('trk-vocal-1');
  const [masterVolume, setMasterVolume] = useState<number>(0.88);
  const [monitorEnabled, setMonitorEnabled] = useState<boolean>(true);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playheadSec, setPlayheadSec] = useState<number>(0);
  const [meters, setMeters] = useState<LiveMeterSnapshot>(INITIAL_METERS);
  const [toast, setToast] = useState<{ message: string; tone: 'info' | 'error' } | null>(null);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : false
  );

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (ev: MediaQueryListEvent) => setIsDesktop(ev.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const playheadRafRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showNotice = useCallback((message: string, tone: 'info' | 'error' = 'info') => {
    setToast({ message, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4500);
  }, []);

  // Persist user studio settings & YouTube playlist
  useEffect(() => {
    const meta: SavedProjectMeta = {
      name: 'Sesi Vokal',
      bpm,
      updatedAt: Date.now(),
      fx,
      youtubePlaylist: playlist,
      activeVideoId,
      activePresetId,
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(meta));
    } catch {
      // Ignore quota errors
    }
  }, [bpm, fx, playlist, activeVideoId, activePresetId]);

  // Sync FX chain & BPM to live Web Audio engine
  useEffect(() => {
    vocalEngine.updateFx(fx, bpm);
  }, [fx, bpm]);

  // Subscribe to live audio meters
  useEffect(() => {
    return vocalEngine.subscribeMeters((snapshot) => {
      setMeters(snapshot);
    });
  }, []);

  // Playhead animation while playing timeline
  useEffect(() => {
    if (!isPlaying) {
      if (playheadRafRef.current) {
        cancelAnimationFrame(playheadRafRef.current);
        playheadRafRef.current = null;
      }
      return;
    }

    const totalDur = Math.max(vocalEngine.getMaxDuration(tracks), 0);
    const loop = () => {
      const cur = vocalEngine.getCurrentPlayheadSec();
      setPlayheadSec(cur);
      if (totalDur > 0 && cur >= totalDur + 0.15) {
        vocalEngine.stopPlayback();
        setIsPlaying(false);
        setPlayheadSec(0);
        return;
      }
      playheadRafRef.current = requestAnimationFrame(loop);
    };
    playheadRafRef.current = requestAnimationFrame(loop);

    return () => {
      if (playheadRafRef.current) {
        cancelAnimationFrame(playheadRafRef.current);
        playheadRafRef.current = null;
      }
    };
  }, [isPlaying, tracks]);

  const handleToggleMic = async () => {
    const res = await vocalEngine.toggleMic();
    if (res.error) {
      showNotice(res.error, 'error');
    } else if (res.active) {
      showNotice('Mikrofon aktif. Gunakan headset agar tidak terjadi feedback.');
    }
  };

  const handleToggleDemo = () => {
    const active = vocalEngine.toggleDemoVocal();
    if (active) {
      showNotice('Tes Vokal aktif. Coba ubah Tuning, Harmony, Delay, Reverb, dan Noise Gate.');
    }
  };

  const handleToggleMonitor = () => {
    const next = !monitorEnabled;
    setMonitorEnabled(next);
    vocalEngine.setMonitorEnabled(next);
  };

  const handleSelectPreset = (presetId: string) => {
    const found = VOCAL_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setActivePresetId(found.id);
    setFx(structuredClone(found.fx));
    showNotice(`Preset "${found.name}" diterapkan.`);
  };

  const handleChangeFx = (nextFx: VocalFxChain) => {
    setActivePresetId('custom');
    setFx(nextFx);
  };

  const handleTogglePlay = () => {
    if (isPlaying) {
      vocalEngine.stopPlayback();
      setIsPlaying(false);
      return;
    }

    const hasAnyClip = tracks.some((t) => t.clip && vocalEngine.hasTrackBuffer(t.id));
    if (!hasAnyClip) {
      showNotice('Belum ada rekaman atau audio backing. Tekan Rekam atau Tes Vokal terlebih dahulu.');
      return;
    }
    vocalEngine.startPlayback(tracks, playheadSec);
    setIsPlaying(true);
  };

  const handleToggleRecord = async () => {
    if (meters.isRecording) {
      vocalEngine.stopRecording();
      vocalEngine.stopPlayback();
      setIsPlaying(false);
      return;
    }

    const startOffset = playheadSec;
    const res = await vocalEngine.startRecording(armedTrackId, (trackId, buffer, peaks) => {
      setTracks((prev) =>
        prev.map((t) =>
          t.id === trackId
            ? {
                ...t,
                clip: {
                  id: `clip-${Date.now()}`,
                  name: `Take ${t.name}`,
                  startSec: startOffset,
                  durationSec: buffer.duration,
                  peaks,
                  sampleRate: buffer.sampleRate,
                  color: t.color,
                },
              }
            : t
        )
      );
      showNotice(`Rekaman tersimpan (${buffer.duration.toFixed(1)} detik). Efek bisa diubah kapan saja.`);
    });

    if (!res.started) {
      showNotice(res.error || 'Tidak dapat memulai rekaman mikrofon.', 'error');
      return;
    }

    // Play other tracks as backing while recording overdub
    const otherTracks = tracks.filter((t) => t.id !== armedTrackId);
    if (otherTracks.some((t) => t.clip)) {
      vocalEngine.startPlayback(otherTracks, startOffset);
      setIsPlaying(true);
    }
  };

  const handleRewind = () => {
    vocalEngine.stopPlayback();
    setIsPlaying(false);
    setPlayheadSec(0);
  };

  const handleSeek = (sec: number) => {
    setPlayheadSec(sec);
    if (isPlaying) {
      vocalEngine.startPlayback(tracks, sec);
    }
  };

  const handleChangeTrack = (id: string, patch: Partial<DawTrack>) => {
    setTracks((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  };

  const handleClearClip = (id: string) => {
    vocalEngine.clearTrackBuffer(id);
    setTracks((prev) => prev.map((t) => (t.id === id ? { ...t, clip: null } : t)));
  };

  const handleImportBacking = async (trackId: string, file: File) => {
    try {
      const info = await vocalEngine.loadBackingAudioFile(trackId, file);
      setTracks((prev) =>
        prev.map((t) =>
          t.id === trackId
            ? {
                ...t,
                clip: {
                  id: `backing-${Date.now()}`,
                  name: file.name.replace(/\.[^.]+$/, ''),
                  startSec: 0,
                  durationSec: info.durationSec,
                  peaks: info.peaks,
                  sampleRate: info.sampleRate,
                  color: t.color,
                },
              }
            : t
        )
      );
      showNotice(`Audio backing "${file.name}" siap diputar.`);
    } catch {
      showNotice('File audio gagal dibaca. Gunakan format MP3, WAV, atau M4A.', 'error');
    }
  };

  const handleExportWav = async () => {
    const hasAudio = tracks.some((t) => t.clip && vocalEngine.hasTrackBuffer(t.id));
    if (!hasAudio) {
      showNotice('Rekam vokal atau impor audio backing terlebih dahulu untuk mengekspor WAV.', 'error');
      return;
    }

    setIsExporting(true);
    try {
      const blob = await vocalEngine.exportMixdownWav(tracks, bpm);
      if (!blob) {
        showNotice('Tidak ada audio yang bisa diekspor.', 'error');
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `yoga99music-mix-${new Date().toISOString().slice(0, 10)}.wav`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showNotice('File WAV berhasil dirender dengan seluruh efek vokal aktif.');
    } catch {
      showNotice('Gagal mengekspor audio WAV.', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const handleApplyYouTubeSync = (keyHint?: NoteName, bpmHint?: number) => {
    if (keyHint) {
      setFx((prev) => ({
        ...prev,
        tuning: { ...prev.tuning, key: keyHint },
      }));
    }
    if (bpmHint) {
      setBpm(bpmHint);
    }
    showNotice(
      `Disinkronkan ke ${keyHint ? `nada ${keyHint}` : ''}${
        keyHint && bpmHint ? ' · ' : ''
      }${bpmHint ? `${bpmHint} BPM` : ''}.`
    );
  };

  const totalTimelineSec = Math.max(24, vocalEngine.getMaxDuration(tracks) + 4);
  const scaleShort = SCALE_DEFINITIONS[fx.tuning.scale].shortLabel;

  const navItems: { id: StudioTab; label: string; icon: typeof LayoutGrid }[] = [
    { id: 'studio', label: 'Studio', icon: LayoutGrid },
    { id: 'fx', label: 'Vokal FX', icon: SlidersHorizontal },
    { id: 'youtube', label: 'YouTube', icon: Youtube },
    { id: 'mixer', label: 'Mixer', icon: Volume2 },
  ];

  // Shared YouTube player instance (persistent across tabs so playback never drops!)
  const youtubeSlot = (miniMode: boolean) => (
    <YouTubePlayerPanel
      playlist={playlist}
      activeVideoId={activeVideoId}
      onSelectVideo={(vid) => setActiveVideoId(vid)}
      onAddVideo={(item) => setPlaylist((prev) => [item, ...prev])}
      onRemoveVideo={(id) => {
        setPlaylist((prev) => {
          const next = prev.filter((x) => x.id !== id);
          if (next.length > 0 && !next.some((x) => x.videoId === activeVideoId)) {
            setActiveVideoId(next[0].videoId);
          }
          return next;
        });
      }}
      onApplyTrackSync={handleApplyYouTubeSync}
      onOpenFullTab={() => setActiveTab('youtube')}
      miniMode={miniMode}
    />
  );

  return (
    <div className="flex min-h-screen flex-col bg-[#0F1115] text-[#F1F3F7]">
      {/* TOP BAR — Clean 3-Zone Contract (compact 48px on mobile) */}
      <header className="sticky top-0 z-30 flex h-12 shrink-0 items-center justify-between gap-4 border-b border-white/[0.07] bg-[#0F1115]/95 px-4 backdrop-blur-md sm:h-14 sm:px-6 lg:gap-8 pt-safe">
        <button
          type="button"
          onClick={() => setActiveTab('studio')}
          className="text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0 sm:text-lg cursor-pointer"
        >
          yoga99music
        </button>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeTab === item.id
                  ? 'text-amber-400'
                  : 'hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton compact />
        </div>
      </header>

      {/* INLINE NOTICE BANNER */}
      {toast && (
        <div className="fixed left-4 right-4 top-14 z-40 mx-auto flex max-w-xl items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#1B1F29] px-3.5 py-2.5 text-xs shadow-2xl sm:top-16">
          <span className={toast.tone === 'error' ? 'text-red-300' : 'text-slate-100'}>
            {toast.message}
          </span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-white/5 hover:text-white cursor-pointer"
            aria-label="Tutup pemberitahuan"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* MAIN STUDIO WORKSPACE */}
      <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-4 px-3 pb-24 pt-3 sm:px-6 sm:pt-4 lg:flex-row lg:gap-5 lg:pb-8">
        {/* PRIMARY WORKSPACE COLUMN */}
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          {/* STUDIO TRANSPORT & QUICK INPUT BAR */}
          <section
            aria-label="Kontrol transport dan mikrofon"
            className="flex flex-col gap-3 rounded-xl border border-white/[0.08] bg-[#171A21] p-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:p-3.5"
          >
            <div className="flex items-center justify-between gap-3 sm:justify-start">
              {/* Timecode */}
              <div className="flex items-baseline gap-2.5">
                <span className="font-mono text-xl font-semibold tracking-tight text-white tabular-nums sm:text-2xl">
                  {meters.isRecording
                    ? formatTimecode(playheadSec + meters.recordDurationSec)
                    : formatTimecode(playheadSec)}
                </span>
                {meters.isRecording && (
                  <span className="text-xs font-semibold text-red-400">REC</span>
                )}
              </div>

              {/* BPM Control */}
              <div className="flex items-center gap-1 rounded-lg border border-white/[0.07] bg-[#111319] px-1 py-0.5">
                <button
                  type="button"
                  onClick={() => setBpm((b) => Math.max(50, b - 1))}
                  className="flex h-8 w-8 items-center justify-center rounded text-slate-300 hover:bg-white/5 cursor-pointer"
                  aria-label="Kurangi BPM"
                >
                  −
                </button>
                <span className="min-w-[56px] text-center font-mono text-xs font-medium text-slate-100 tabular-nums">
                  {bpm} BPM
                </span>
                <button
                  type="button"
                  onClick={() => setBpm((b) => Math.min(220, b + 1))}
                  className="flex h-8 w-8 items-center justify-center rounded text-slate-300 hover:bg-white/5 cursor-pointer"
                  aria-label="Tambah BPM"
                >
                  +
                </button>
              </div>
            </div>

            {/* Transport Buttons */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleRewind}
                className="flex h-11 w-11 items-center justify-center rounded-lg border border-white/10 bg-[#1F232D] text-slate-200 hover:bg-[#272C38] cursor-pointer"
                aria-label="Kembali ke awal"
              >
                <SkipBack className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={handleTogglePlay}
                className={`flex h-11 items-center justify-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  isPlaying
                    ? 'bg-amber-500 text-[#0F1115]'
                    : 'border border-white/10 bg-[#1F232D] text-white hover:bg-[#282E3B]'
                }`}
              >
                {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                {isPlaying ? 'Berhenti' : 'Putar'}
              </button>

              <button
                type="button"
                onClick={handleToggleRecord}
                className={`flex h-11 items-center justify-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  meters.isRecording
                    ? 'bg-red-500 text-white'
                    : 'border border-red-500/40 bg-red-500/15 text-red-300 hover:bg-red-500/25'
                }`}
              >
                {meters.isRecording ? (
                  <Square className="h-3.5 w-3.5 fill-current" />
                ) : (
                  <Circle className="h-3.5 w-3.5 fill-current" />
                )}
                {meters.isRecording ? 'Selesai' : 'Rekam'}
              </button>

              <button
                type="button"
                onClick={handleToggleMic}
                className={`flex h-11 items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  meters.isMicActive
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : 'border-white/10 bg-[#1F232D] text-slate-200 hover:bg-[#272C38]'
                }`}
                aria-pressed={meters.isMicActive}
              >
                {meters.isMicActive ? (
                  <Mic className="h-4 w-4" />
                ) : (
                  <MicOff className="h-4 w-4" />
                )}
                <span>Mic</span>
              </button>

              <button
                type="button"
                onClick={handleToggleMonitor}
                className={`flex h-11 w-11 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                  monitorEnabled
                    ? 'border-amber-500/35 bg-amber-500/10 text-amber-300'
                    : 'border-white/10 bg-[#1F232D] text-slate-500'
                }`}
                title="Monitor suara langsung ke headset"
                aria-label="Toggle monitor headset"
                aria-pressed={monitorEnabled}
              >
                <Headphones className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={handleToggleDemo}
                className={`flex h-11 items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  meters.isDemoPlaying
                    ? 'border-amber-500 bg-amber-500 text-[#0F1115]'
                    : 'border-white/10 bg-[#1F232D] text-amber-300 hover:border-amber-500/40'
                }`}
                aria-pressed={meters.isDemoPlaying}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>{meters.isDemoPlaying ? 'Stop Tes' : 'Tes Vokal'}</span>
              </button>

              <button
                type="button"
                onClick={handleExportWav}
                disabled={isExporting}
                className="flex h-11 items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-[#1F232D] px-3 text-xs font-medium text-slate-200 hover:border-white/25 hover:text-white disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{isExporting ? 'Ekspor...' : 'WAV'}</span>
              </button>
            </div>
          </section>

          {/* LIVE VOCAL PITCH TUNER & SPECTRUM */}
          <PitchTunerCanvas
            meters={meters}
            tuningEnabled={fx.tuning.enabled && !fx.masterBypass}
            keyName={fx.tuning.key}
            scaleLabel={scaleShort}
            compact={activeTab === 'youtube'}
          />

          {/* ACTIVE TAB CONTENT */}
          {activeTab === 'studio' && (
            <div className="space-y-4">
              <TrackTimeline
                tracks={tracks}
                armedTrackId={armedTrackId}
                playheadSec={playheadSec}
                totalTimelineSec={totalTimelineSec}
                isRecording={meters.isRecording}
                onSelectArm={(id) => {
                  setArmedTrackId(id);
                  setTracks((prev) =>
                    prev.map((t) => ({ ...t, armed: t.id === id }))
                  );
                }}
                onToggleMute={(id) =>
                  handleChangeTrack(id, {
                    muted: !tracks.find((t) => t.id === id)?.muted,
                  })
                }
                onToggleSolo={(id) =>
                  handleChangeTrack(id, {
                    solo: !tracks.find((t) => t.id === id)?.solo,
                  })
                }
                onClearClip={handleClearClip}
                onSeek={handleSeek}
                onImportBacking={handleImportBacking}
              />

              {/* Quick FX Overview Cards (Desktop shows full rack right underneath) */}
              <div className="hidden lg:block">
                <FxRackPanel
                  fx={fx}
                  bpm={bpm}
                  activeModule={activeFxModule}
                  activePresetId={activePresetId}
                  meters={meters}
                  onSelectModule={setActiveFxModule}
                  onChangeFx={handleChangeFx}
                  onSelectPreset={handleSelectPreset}
                />
              </div>

              <div className="space-y-2 lg:hidden">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span className="font-medium text-slate-200">Rantai Efek Vokal</span>
                  <button
                    type="button"
                    onClick={() => setActiveTab('fx')}
                    className="font-medium text-amber-400 cursor-pointer"
                  >
                    Buka Semua Efek
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {(
                    [
                      {
                        id: 'gate' as FxModuleId,
                        name: 'Noise Gate',
                        info: `${fx.gate.thresholdDb} dB`,
                        on: fx.gate.enabled,
                      },
                      {
                        id: 'tuning' as FxModuleId,
                        name: 'Vocal Tuning',
                        info: `${fx.tuning.key} ${scaleShort}`,
                        on: fx.tuning.enabled,
                      },
                      {
                        id: 'harmony' as FxModuleId,
                        name: 'Harmony',
                        info: `Mix ${fx.harmony.mix}%`,
                        on: fx.harmony.enabled,
                      },
                      {
                        id: 'delay' as FxModuleId,
                        name: 'Delay',
                        info: fx.delay.syncBpm ? fx.delay.division : `${fx.delay.timeMs} ms`,
                        on: fx.delay.enabled,
                      },
                      {
                        id: 'reverb' as FxModuleId,
                        name: 'Reverb',
                        info: `${fx.reverb.space} · ${fx.reverb.mix}%`,
                        on: fx.reverb.enabled,
                      },
                    ]
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveFxModule(item.id);
                        setActiveTab('fx');
                      }}
                      className="flex min-h-[60px] flex-col items-start justify-between rounded-xl border border-white/[0.08] bg-[#171A21] p-3 text-left transition-colors hover:border-amber-500/40 cursor-pointer"
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-white">{item.name}</span>
                        <span
                          className={`text-[10px] font-medium ${
                            item.on && !fx.masterBypass ? 'text-amber-400' : 'text-slate-500'
                          }`}
                        >
                          {item.on && !fx.masterBypass ? 'Aktif' : 'Mati'}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-slate-400 tabular-nums capitalize">
                        {item.info}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'fx' && (
            <FxRackPanel
              fx={fx}
              bpm={bpm}
              activeModule={activeFxModule}
              activePresetId={activePresetId}
              meters={meters}
              onSelectModule={setActiveFxModule}
              onChangeFx={handleChangeFx}
              onSelectPreset={handleSelectPreset}
            />
          )}

          {activeTab === 'mixer' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-white">Mixer Multi-Track</h2>
                  <p className="text-xs text-slate-400">
                    Atur volume, pan stereo, mute, solo, dan level master output.
                  </p>
                </div>
                <AudioWaveform className="h-5 w-5 text-slate-500" />
              </div>
              <MixerConsole
                tracks={tracks}
                masterVolume={masterVolume}
                meters={meters}
                onChangeTrack={handleChangeTrack}
                onChangeMasterVolume={(val) => {
                  setMasterVolume(val);
                  vocalEngine.setMasterVolume(val);
                }}
              />
            </div>
          )}

          {/* Persistent Mobile YouTube Slot (single mounted instance on mobile/tablet) */}
          {!isDesktop && (
            <div className="block">
              {youtubeSlot(activeTab !== 'youtube')}
            </div>
          )}

          {isDesktop && activeTab === 'youtube' && (
            <div className="rounded-xl border border-white/[0.08] bg-[#171A21] p-4 text-sm text-slate-300">
              <p className="font-semibold text-white">Pemutar YouTube Aktif di Panel Kanan</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                Pada tampilan layar lebar, YouTube selalu terbuka di sisi kanan agar kamu bisa
                memutar instrumental sambil mengedit Tuning, Noise Gate, Harmony, Delay, dan
                Reverb secara bersamaan.
              </p>
            </div>
          )}
        </div>

        {/* DESKTOP RIGHT DOCK — Always-Accessible YouTube Backing Player (single mounted instance on desktop) */}
        {isDesktop && (
          <aside className="flex w-[372px] xl:w-[410px] shrink-0 flex-col gap-4">
            <div className="sticky top-[72px] space-y-3 rounded-xl border border-white/[0.08] bg-[#14171E] p-3.5">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Youtube className="h-4 w-4 text-red-500" />
                  YouTube Backing Player
                </h2>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {fx.tuning.key} · {bpm} BPM
                </span>
              </div>
              {youtubeSlot(false)}
            </div>
          </aside>
        )}
      </main>

      {/* MOBILE BOTTOM NAVIGATION (60px height; combined with 48px header = 108px < 15% cap) */}
      <nav
        aria-label="Navigasi utama"
        className="fixed bottom-0 left-0 right-0 z-30 grid h-[60px] grid-cols-4 border-t border-white/[0.08] bg-[#0F1115]/95 backdrop-blur-md md:hidden pb-safe"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                active ? 'text-amber-400' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span className="whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
