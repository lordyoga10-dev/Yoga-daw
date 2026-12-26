import {
  Maximize2,
  Pause,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  RotateCw,
  Trash2,
  Volume2,
  VolumeX,
  Youtube,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { formatTimecode } from '../audio/musicTheory';
import { NoteName, YouTubeTrackItem } from '../types/daw';
import { extractYouTubeId, fetchYouTubeMeta, getYouTubeThumb } from '../utils/youtube';

interface YTPlayerInstance {
  loadVideoById: (videoId: string) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  setVolume: (vol: number) => void;
  mute: () => void;
  unMute: () => void;
  setPlaybackRate: (rate: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        element: HTMLElement | string,
        config: {
          videoId: string;
          playerVars?: Record<string, number | string>;
          events?: {
            onReady?: (ev: { target: YTPlayerInstance }) => void;
            onStateChange?: (ev: { data: number; target: YTPlayerInstance }) => void;
            onError?: () => void;
          };
        }
      ) => YTPlayerInstance;
      PlayerState?: {
        PLAYING: number;
        PAUSED: number;
        ENDED: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface YouTubePlayerPanelProps {
  playlist: YouTubeTrackItem[];
  activeVideoId: string;
  onSelectVideo: (videoId: string) => void;
  onAddVideo: (item: YouTubeTrackItem) => void;
  onRemoveVideo: (id: string) => void;
  onApplyTrackSync?: (keyHint?: NoteName, bpmHint?: number) => void;
  onOpenFullTab?: () => void;
  miniMode?: boolean;
}

export const YouTubePlayerPanel: React.FC<YouTubePlayerPanelProps> = ({
  playlist,
  activeVideoId,
  onSelectVideo,
  onAddVideo,
  onRemoveVideo,
  onApplyTrackSync,
  onOpenFullTab,
  miniMode = false,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const loopRef = useRef(false);
  const [apiReady, setApiReady] = useState(false);
  const [playerReady, setPlayerReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(80);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [embedError, setEmbedError] = useState<string | null>(null);

  const [urlInput, setUrlInput] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);

  const activeItem = playlist.find((p) => p.videoId === activeVideoId);

  useEffect(() => {
    loopRef.current = loopEnabled;
  }, [loopEnabled]);

  // Load YouTube IFrame API once
  useEffect(() => {
    if (window.YT?.Player) {
      setApiReady(true);
      return;
    }

    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      setApiReady(true);
    };

    if (!document.getElementById('yt-iframe-api')) {
      const script = document.createElement('script');
      script.id = 'yt-iframe-api';
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      document.head.appendChild(script);
    }
  }, []);

  // Create player once API ready
  useEffect(() => {
    if (!apiReady || !hostRef.current || playerRef.current || !window.YT?.Player) return;

    const mount = document.createElement('div');
    mount.style.width = '100%';
    mount.style.height = '100%';
    hostRef.current.innerHTML = '';
    hostRef.current.appendChild(mount);

    playerRef.current = new window.YT.Player(mount, {
      videoId: activeVideoId,
      playerVars: {
        playsinline: 1,
        rel: 0,
        modestbranding: 1,
        controls: 1,
        origin: window.location.origin,
      },
      events: {
        onReady: (ev) => {
          setPlayerReady(true);
          ev.target.setVolume(volume);
          setDuration(ev.target.getDuration() || 0);
        },
        onStateChange: (ev) => {
          setEmbedError(null);
          const state = ev.data;
          if (state === 1) {
            setIsPlaying(true);
            setDuration(ev.target.getDuration() || 0);
          } else if (state === 2) {
            setIsPlaying(false);
          } else if (state === 0) {
            setIsPlaying(false);
            if (loopRef.current) {
              ev.target.seekTo(0, true);
              ev.target.playVideo();
            }
          }
        },
        onError: () => {
          setEmbedError('Video ini tidak mengizinkan pemutaran embed. Pilih video lain atau coba tautan instrumental berbeda.');
          setIsPlaying(false);
        },
      },
    });

    return () => {
      try {
        playerRef.current?.destroy();
      } catch {
        // Ignore teardown issues
      }
      playerRef.current = null;
      setPlayerReady(false);
    };
    // Intentionally initialize once and switch via loadVideoById
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiReady]);

  // Switch active video without destroying player
  useEffect(() => {
    if (playerReady && playerRef.current && activeVideoId) {
      setEmbedError(null);
      setCurrentTime(0);
      try {
        playerRef.current.loadVideoById(activeVideoId);
      } catch {
        setEmbedError('Gagal memuat video YouTube.');
      }
    }
  }, [activeVideoId, playerReady]);

  // Poll playback progress while playing
  useEffect(() => {
    if (!playerReady) return;
    const id = window.setInterval(() => {
      const p = playerRef.current;
      if (!p) return;
      try {
        const cur = p.getCurrentTime();
        const dur = p.getDuration();
        if (Number.isFinite(cur)) setCurrentTime(cur);
        if (Number.isFinite(dur) && dur > 0) setDuration(dur);
      } catch {
        // Ignore transient state errors
      }
    }, 350);
    return () => window.clearInterval(id);
  }, [playerReady]);

  const togglePlay = () => {
    const p = playerRef.current;
    if (!p || !playerReady) return;
    if (isPlaying) p.pauseVideo();
    else p.playVideo();
  };

  const skipBy = (delta: number) => {
    const p = playerRef.current;
    if (!p || !playerReady) return;
    const target = Math.max(0, Math.min(duration || 99999, currentTime + delta));
    p.seekTo(target, true);
    setCurrentTime(target);
  };

  const handleVolumeChange = (val: number) => {
    setVolume(val);
    const p = playerRef.current;
    if (!p || !playerReady) return;
    p.setVolume(val);
    if (val > 0 && isMuted) {
      p.unMute();
      setIsMuted(false);
    }
  };

  const toggleMute = () => {
    const p = playerRef.current;
    if (!p || !playerReady) return;
    if (isMuted) {
      p.unMute();
      setIsMuted(false);
    } else {
      p.mute();
      setIsMuted(true);
    }
  };

  const handleRateChange = (rate: number) => {
    setPlaybackRate(rate);
    if (playerReady && playerRef.current) {
      playerRef.current.setPlaybackRate(rate);
    }
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setUrlError(null);
    const vid = extractYouTubeId(urlInput);
    if (!vid) {
      setUrlError('Masukkan tautan YouTube atau ID video 11 karakter yang valid.');
      return;
    }

    setIsAdding(true);
    const existing = playlist.find((item) => item.videoId === vid);
    if (existing) {
      onSelectVideo(vid);
      setUrlInput('');
      setIsAdding(false);
      return;
    }

    const meta = await fetchYouTubeMeta(vid);
    const newItem: YouTubeTrackItem = {
      id: `yt-${Date.now()}`,
      videoId: vid,
      title: meta.title,
      channel: meta.channel,
      addedAt: Date.now(),
    };
    onAddVideo(newItem);
    onSelectVideo(vid);
    setUrlInput('');
    setIsAdding(false);
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div className={miniMode ? 'rounded-xl border border-white/10 bg-[#171A21] p-2.5' : 'space-y-4'}>
      {/* Persistent Video Host Container (never unmounts when switching mini/full!) */}
      <div className={miniMode ? 'flex items-center gap-3' : 'space-y-3'}>
        <div
          className={
            miniMode
              ? 'relative h-14 w-24 shrink-0 overflow-hidden rounded-lg bg-black'
              : 'relative aspect-video w-full overflow-hidden rounded-xl border border-white/10 bg-black'
          }
        >
          <div ref={hostRef} className="h-full w-full" />
          {!apiReady && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#111319] text-slate-400">
              <Youtube className={miniMode ? 'h-5 w-5 text-red-500' : 'h-8 w-8 text-red-500'} />
              {!miniMode && <span className="text-xs">Memuat pemutar YouTube...</span>}
            </div>
          )}
        </div>

        {miniMode ? (
          <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-white">
                {activeItem?.title || 'Pemutar YouTube'}
              </p>
              <p className="font-mono text-[11px] text-slate-400 tabular-nums">
                {formatTimecode(currentTime)} {duration > 0 ? `/ ${formatTimecode(duration)}` : ''}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={togglePlay}
                className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-500 text-[#0F1115] transition-colors hover:bg-amber-400 cursor-pointer"
                aria-label={isPlaying ? 'Jeda YouTube' : 'Putar YouTube'}
              >
                {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
              </button>
              {onOpenFullTab && (
                <button
                  type="button"
                  onClick={onOpenFullTab}
                  className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-[#1F232D] text-slate-200 hover:text-white cursor-pointer"
                  aria-label="Perbesar pemutar YouTube"
                >
                  <Maximize2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        ) : null}
      </div>

      {/* Full controls & playlist (hidden in miniMode while iframe stays mounted!) */}
      {!miniMode && (
        <>
          {embedError && (
            <p className="rounded-lg border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {embedError}
            </p>
          )}

          {/* Active Video Info + Transport Controls */}
          <div className="rounded-xl border border-white/[0.08] bg-[#171A21] p-3.5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="truncate text-sm font-semibold text-white">
                  {activeItem?.title || 'Backing Track YouTube'}
                </h3>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
                  <span>{activeItem?.channel || 'YouTube'}</span>
                  {activeItem?.keyHint && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>Nada {activeItem.keyHint}</span>
                    </>
                  )}
                  {activeItem?.bpmHint && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{activeItem.bpmHint} BPM</span>
                    </>
                  )}
                </div>
              </div>
              {activeItem && (activeItem.keyHint || activeItem.bpmHint) && onApplyTrackSync && (
                <button
                  type="button"
                  onClick={() => {
                    const baseKey = activeItem.keyHint?.replace('m', '') as NoteName | undefined;
                    onApplyTrackSync(baseKey, activeItem.bpmHint);
                  }}
                  className="shrink-0 min-h-[36px] rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 text-[11px] font-medium text-amber-300 hover:bg-amber-500/20 whitespace-nowrap cursor-pointer"
                >
                  Sinkron Key
                </button>
              )}
            </div>

            {/* Scrubber */}
            <div className="space-y-1">
              <div className="relative h-2 w-full overflow-hidden rounded-full bg-[#242935]">
                <div
                  className="h-full rounded-full bg-red-500 transition-[width] duration-150"
                  style={{ width: `${progressPct}%` }}
                />
                <input
                  type="range"
                  min={0}
                  max={Math.max(1, duration)}
                  step={0.5}
                  value={currentTime}
                  onChange={(e) => {
                    const t = parseFloat(e.target.value);
                    setCurrentTime(t);
                    if (playerReady) playerRef.current?.seekTo(t, true);
                  }}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  aria-label="Geser posisi video YouTube"
                />
              </div>
              <div className="flex items-center justify-between font-mono text-[11px] text-slate-400 tabular-nums">
                <span>{formatTimecode(currentTime)}</span>
                <span>{duration > 0 ? formatTimecode(duration) : '--:--.-'}</span>
              </div>
            </div>

            {/* Buttons Row */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => skipBy(-10)}
                  className="flex h-11 w-11 items-center justify-center rounded-lg border border-white/10 bg-[#1F232D] text-slate-200 hover:bg-[#272C38] cursor-pointer"
                  aria-label="Mundur 10 detik"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={togglePlay}
                  className="flex h-11 items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 text-xs font-semibold text-[#0F1115] transition-colors hover:bg-amber-400 cursor-pointer whitespace-nowrap"
                >
                  {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                  {isPlaying ? 'Jeda' : 'Putar'}
                </button>
                <button
                  type="button"
                  onClick={() => skipBy(10)}
                  className="flex h-11 w-11 items-center justify-center rounded-lg border border-white/10 bg-[#1F232D] text-slate-200 hover:bg-[#272C38] cursor-pointer"
                  aria-label="Maju 10 detik"
                >
                  <RotateCw className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setLoopEnabled((v) => !v)}
                  className={`flex h-11 w-11 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                    loopEnabled
                      ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                      : 'border-white/10 bg-[#1F232D] text-slate-400 hover:text-slate-200'
                  }`}
                  aria-label="Ulangi video otomatis"
                  aria-pressed={loopEnabled}
                >
                  <Repeat className="h-4 w-4" />
                </button>
              </div>

              <div className="flex items-center gap-1 rounded-lg bg-[#111319] p-1">
                {[0.75, 1, 1.25].map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => handleRateChange(rate)}
                    className={`min-h-[32px] rounded-md px-2 font-mono text-[11px] font-medium tabular-nums transition-colors cursor-pointer ${
                      playbackRate === rate
                        ? 'bg-[#282E3B] text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {rate}x
                  </button>
                ))}
              </div>
            </div>

            {/* Volume slider */}
            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={toggleMute}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-300 hover:bg-white/5 cursor-pointer"
                aria-label={isMuted ? 'Nyalakan suara YouTube' : 'Bisukan suara YouTube'}
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="h-4 w-4 text-slate-500" />
                ) : (
                  <Volume2 className="h-4 w-4 text-slate-200" />
                )}
              </button>
              <div className="relative flex flex-1 items-center">
                <div className="pointer-events-none absolute inset-x-0 h-[5px] rounded-full bg-[#282D38]">
                  <div
                    className="h-full rounded-full bg-slate-300"
                    style={{ width: `${isMuted ? 0 : volume}%` }}
                  />
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={isMuted ? 0 : volume}
                  onChange={(e) => handleVolumeChange(parseInt(e.target.value, 10))}
                  className="daw-slider relative z-10"
                  aria-label="Volume YouTube"
                />
              </div>
              <span className="w-10 text-right font-mono text-[11px] text-slate-400 tabular-nums">
                {isMuted ? 0 : volume}%
              </span>
            </div>
          </div>

          {/* Paste YouTube URL Form */}
          <form onSubmit={handleAddSubmit} className="space-y-2">
            <label htmlFor="yt-url-input" className="block text-xs font-medium text-slate-300">
              Tempel tautan YouTube karaoke atau instrumental
            </label>
            <div className="flex gap-2">
              <input
                id="yt-url-input"
                type="text"
                value={urlInput}
                onChange={(e) => {
                  setUrlInput(e.target.value);
                  if (urlError) setUrlError(null);
                }}
                placeholder="https://youtu.be/... atau ID video"
                className="min-h-[44px] flex-1 rounded-xl border border-white/10 bg-[#14171E] px-3 text-sm text-white placeholder:text-slate-500 focus:border-amber-500/60 focus:outline-none"
              />
              <button
                type="submit"
                disabled={isAdding}
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-4 text-xs font-semibold text-[#0F1115] transition-colors hover:bg-amber-400 disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                {isAdding ? 'Memuat...' : 'Muat'}
              </button>
            </div>
            {urlError && <p className="text-xs text-red-400">{urlError}</p>}
          </form>

          {/* Saved Backing Playlist */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-medium text-slate-300">Daftar Backing Track Tersimpan</span>
              <span className="font-mono tabular-nums">{playlist.length} track</span>
            </div>
            <div className="divide-y divide-white/[0.06] overflow-hidden rounded-xl border border-white/[0.08] bg-[#14171E]">
              {playlist.length === 0 ? (
                <p className="p-4 text-center text-xs text-slate-500">
                  Belum ada lagu YouTube. Tempel tautan di atas untuk menambahkan.
                </p>
              ) : (
                playlist.map((item) => {
                  const isActive = item.videoId === activeVideoId;
                  return (
                    <div
                      key={item.id}
                      className={`flex min-h-[60px] items-center gap-3 p-2.5 transition-colors ${
                        isActive ? 'bg-amber-500/10' : 'hover:bg-white/[0.03]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectVideo(item.videoId)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer"
                      >
                        <div className="relative h-11 w-[72px] shrink-0 overflow-hidden rounded-md bg-[#222631]">
                          <img
                            src={getYouTubeThumb(item.videoId)}
                            alt={item.title}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).style.display = 'none';
                            }}
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p
                            className={`truncate text-xs font-medium ${
                              isActive ? 'text-amber-300' : 'text-slate-100'
                            }`}
                          >
                            {item.title}
                          </p>
                          <p className="truncate text-[11px] text-slate-400">
                            {item.channel || 'YouTube'}
                            {item.keyHint ? ` · ${item.keyHint}` : ''}
                            {item.bpmHint ? ` · ${item.bpmHint} BPM` : ''}
                          </p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveVideo(item.id)}
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-red-500/10 hover:text-red-400 cursor-pointer"
                        aria-label={`Hapus ${item.title}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
