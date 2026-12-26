export type NoteName =
  | 'C'
  | 'C#'
  | 'D'
  | 'D#'
  | 'E'
  | 'F'
  | 'F#'
  | 'G'
  | 'G#'
  | 'A'
  | 'A#'
  | 'B';

export type ScaleType =
  | 'chromatic'
  | 'major'
  | 'minor'
  | 'pentatonicMajor'
  | 'pentatonicMinor'
  | 'harmonicMinor'
  | 'dorian';

export type ReverbSpace = 'room' | 'plate' | 'hall' | 'cathedral';

export type DelayDivision = '1/4' | '1/8' | '1/8D' | '1/16' | '1/2';

export type StudioTab = 'studio' | 'fx' | 'youtube' | 'mixer';

export type FxModuleId = 'gate' | 'tuning' | 'harmony' | 'delay' | 'reverb';

export interface NoiseGateSettings {
  enabled: boolean;
  thresholdDb: number; // -80 to -10 dB
  attackMs: number; // 1 to 100 ms
  holdMs: number; // 10 to 400 ms
  releaseMs: number; // 20 to 800 ms
  reductionDb: number; // -80 to -6 dB (floor attenuation)
}

export interface VocalTuningSettings {
  enabled: boolean;
  key: NoteName;
  scale: ScaleType;
  retuneSpeed: number; // 0 (instant/robotic) to 100 (natural/slow)
  strength: number; // 0 to 100%
  humanize: number; // 0 to 100%
  referenceHz: number; // 432 to 446 Hz (default 440)
  shiftSemitones: number; // -12 to +12 formant/transpose shift
}

export interface HarmonyVoiceSettings {
  enabled: boolean;
  interval: number; // semitones or scale steps (-12 to +12)
  level: number; // 0 to 100%
  pan: number; // -1 to +1
}

export interface HarmonySettings {
  enabled: boolean;
  scaleLock: boolean;
  mix: number; // 0 to 100%
  spread: number; // 0 to 100%
  voice1: HarmonyVoiceSettings;
  voice2: HarmonyVoiceSettings;
}

export interface DelaySettings {
  enabled: boolean;
  syncBpm: boolean;
  division: DelayDivision;
  timeMs: number; // 40 to 1200 ms
  feedback: number; // 0 to 88%
  toneHz: number; // 800 to 9000 Hz
  pingPong: boolean;
  mix: number; // 0 to 100%
}

export interface ReverbSettings {
  enabled: boolean;
  space: ReverbSpace;
  decaySec: number; // 0.4 to 6.5 s
  preDelayMs: number; // 0 to 120 ms
  dampingHz: number; // 1200 to 12000 Hz
  mix: number; // 0 to 100%
}

export interface VocalFxChain {
  masterBypass: boolean;
  gate: NoiseGateSettings;
  tuning: VocalTuningSettings;
  harmony: HarmonySettings;
  delay: DelaySettings;
  reverb: ReverbSettings;
}

export interface AudioClip {
  id: string;
  name: string;
  startSec: number;
  durationSec: number;
  peaks: number[]; // Normalized 0..1 waveform preview
  sampleRate: number;
  color: string;
}

export interface DawTrack {
  id: string;
  name: string;
  role: 'vocal' | 'harmony' | 'backing';
  color: string;
  volume: number; // 0 to 1.25
  pan: number; // -1 to +1
  muted: boolean;
  solo: boolean;
  armed: boolean;
  useFx: boolean;
  clip: AudioClip | null;
}

export interface YouTubeTrackItem {
  id: string;
  videoId: string;
  title: string;
  channel?: string;
  keyHint?: string;
  bpmHint?: number;
  addedAt: number;
}

export interface VocalPreset {
  id: string;
  name: string;
  description: string;
  fx: VocalFxChain;
}

export interface LiveMeterSnapshot {
  inputLevelDb: number;
  outputLevelDb: number;
  gateGainReductionDb: number;
  gateOpen: boolean;
  detectedHz: number;
  detectedNote: string;
  targetNote: string;
  centsOff: number;
  correctionSemitones: number;
  confidence: number;
  spectrum: Float32Array;
  waveform: Float32Array;
  isMicActive: boolean;
  isDemoPlaying: boolean;
  isRecording: boolean;
  recordDurationSec: number;
  masterPeakDb: number;
}

export interface SavedProjectMeta {
  name: string;
  bpm: number;
  updatedAt: number;
  fx: VocalFxChain;
  youtubePlaylist: YouTubeTrackItem[];
  activeVideoId: string;
  activePresetId: string;
}
