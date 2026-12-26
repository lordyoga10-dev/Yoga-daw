import { DawTrack, LiveMeterSnapshot, VocalFxChain } from '../types/daw';
import { divisionToMs, gainToDb } from './musicTheory';
import { DEFAULT_FX_CHAIN } from './presets';
import { DspTelemetry, VocalCoreDsp } from './pitchProcessor';
import { buildReverbImpulseResponse } from './reverbIR';
import { encodeAudioBufferToWav, extractWaveformPeaks } from './wavEncoder';

type MeterCallback = (snapshot: LiveMeterSnapshot) => void;
type RecordCompleteCallback = (trackId: string, buffer: AudioBuffer, peaks: number[]) => void;

/**
 * Complete real-time Web Audio vocal engine for Vokara Studio.
 * Graph:
 *   [Mic Input / Demo Vocal / Vocal Track Playback]
 *      -> vocalInputBus
 *      -> vocalDspProcessor (Noise Gate -> Pitch Detection -> Vocal Tuning -> 2-Voice Harmony)
 *      -> highPass (80 Hz rumble cut) -> presenceEQ (3.2 kHz vocal clarity)
 *      -> dryGain -------------------------------------------> masterBus
 *      -> delaySend -> Stereo Ping-Pong Delay + Tone LPF ----> masterBus
 *      -> reverbSend -> Pre-Delay -> Convolver Reverb + LPF -> masterBus
 *   [Backing Track (non-FX)] -------------------------------> masterBus
 *   masterBus -> masterCompressor -> masterGain -> analyser -> destination
 */
class VocalStudioEngine {
  private ctx: AudioContext | null = null;
  private fx: VocalFxChain = structuredClone(DEFAULT_FX_CHAIN);
  private bpm = 120;

  // Audio nodes
  private vocalInputBus: GainNode | null = null;
  private dspNode: ScriptProcessorNode | null = null;
  private dspCore: VocalCoreDsp | null = null;
  private hpfNode: BiquadFilterNode | null = null;
  private presenceNode: BiquadFilterNode | null = null;
  private dryGain: GainNode | null = null;

  // Delay nodes
  private delaySend: GainNode | null = null;
  private delayL: DelayNode | null = null;
  private delayR: DelayNode | null = null;
  private delayFbL: GainNode | null = null;
  private delayFbR: GainNode | null = null;
  private delayToneL: BiquadFilterNode | null = null;
  private delayToneR: BiquadFilterNode | null = null;
  private delayPanL: StereoPannerNode | null = null;
  private delayPanR: StereoPannerNode | null = null;
  private delayWet: GainNode | null = null;

  // Reverb nodes
  private reverbSend: GainNode | null = null;
  private reverbPreDelay: DelayNode | null = null;
  private convolver: ConvolverNode | null = null;
  private reverbTone: BiquadFilterNode | null = null;
  private reverbWet: GainNode | null = null;
  private lastReverbSignature = '';

  // Master nodes
  private masterBus: GainNode | null = null;
  private masterComp: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private masterAnalyser: AnalyserNode | null = null;
  private masterVolume = 0.88;

  // Live mic
  private micStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private micMonitorGain: GainNode | null = null;
  private isMicActive = false;
  private monitorEnabled = true;

  // Recording state
  private isRecording = false;
  private recordingTrackId: string | null = null;
  private recordChunks: Float32Array[] = [];
  private recordStartTime = 0;
  private onRecordComplete: RecordCompleteCallback | null = null;

  // Demo Vocal Synth state
  private isDemoPlaying = false;
  private demoTimer: number | null = null;
  private demoStep = 0;
  private demoOsc1: OscillatorNode | null = null;
  private demoOsc2: OscillatorNode | null = null;
  private demoFilter: BiquadFilterNode | null = null;
  private demoGain: GainNode | null = null;
  private demoBus: GainNode | null = null;

  // Track buffers & active playback sources
  private trackBuffers = new Map<string, AudioBuffer>();
  private activeSources: AudioBufferSourceNode[] = [];
  private isPlayingTimeline = false;
  private playStartCtxTime = 0;
  private playOffsetSec = 0;

  // Metering
  private spectrumBuf = new Float32Array(64);
  private waveformBuf = new Float32Array(128);
  private freqRaw = new Uint8Array(128);
  private timeRaw = new Float32Array(256);
  private latestTelemetry: DspTelemetry = {
    detectedHz: 0,
    detectedNote: '--',
    targetNote: '--',
    centsOff: 0,
    correctionSemitones: 0,
    confidence: 0,
    gateGainReductionDb: 0,
    gateOpen: true,
    inputLevelDb: -80,
  };
  private meterListeners = new Set<MeterCallback>();
  private meterRaf: number | null = null;
  private masterPeak = 0;

  public ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });
      this.buildGraph(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    this.startMeterLoop();
    return this.ctx;
  }

  private buildGraph(ctx: AudioContext) {
    this.vocalInputBus = ctx.createGain();
    this.vocalInputBus.gain.value = 1;

    this.dspCore = new VocalCoreDsp(ctx.sampleRate);
    // 1024 sample buffer gives rock-solid pitch detection on Android & desktop
    this.dspNode = ctx.createScriptProcessor(1024, 1, 2);
    this.dspNode.onaudioprocess = (event) => {
      const input = event.inputBuffer.getChannelData(0);
      const outL = event.outputBuffer.getChannelData(0);
      const outR = event.outputBuffer.getChannelData(1);

      // Capture raw mono vocal audio when recording
      if (this.isRecording) {
        const copy = new Float32Array(input.length);
        copy.set(input);
        this.recordChunks.push(copy);
      }

      if (this.dspCore) {
        this.latestTelemetry = this.dspCore.processBlock(input, outL, outR, this.fx);
      }
    };

    // Keep graph active silently on input
    this.hpfNode = ctx.createBiquadFilter();
    this.hpfNode.type = 'highpass';
    this.hpfNode.frequency.value = 85;
    this.hpfNode.Q.value = 0.7;

    this.presenceNode = ctx.createBiquadFilter();
    this.presenceNode.type = 'peaking';
    this.presenceNode.frequency.value = 3100;
    this.presenceNode.gain.value = 2.4;
    this.presenceNode.Q.value = 1.1;

    this.dryGain = ctx.createGain();
    this.dryGain.gain.value = 1.0;

    // Delay network (stereo / ping-pong)
    this.delaySend = ctx.createGain();
    this.delayL = ctx.createDelay(2.0);
    this.delayR = ctx.createDelay(2.0);
    this.delayFbL = ctx.createGain();
    this.delayFbR = ctx.createGain();
    this.delayToneL = ctx.createBiquadFilter();
    this.delayToneR = ctx.createBiquadFilter();
    this.delayToneL.type = 'lowpass';
    this.delayToneR.type = 'lowpass';
    this.delayPanL = ctx.createStereoPanner();
    this.delayPanR = ctx.createStereoPanner();
    this.delayWet = ctx.createGain();

    // Reverb network (Convolution)
    this.reverbSend = ctx.createGain();
    this.reverbPreDelay = ctx.createDelay(0.25);
    this.convolver = ctx.createConvolver();
    this.reverbTone = ctx.createBiquadFilter();
    this.reverbTone.type = 'lowpass';
    this.reverbWet = ctx.createGain();

    // Master section
    this.masterBus = ctx.createGain();
    this.masterComp = ctx.createDynamicsCompressor();
    this.masterComp.threshold.value = -14;
    this.masterComp.knee.value = 16;
    this.masterComp.ratio.value = 3.2;
    this.masterComp.attack.value = 0.008;
    this.masterComp.release.value = 0.14;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.masterVolume;

    this.masterAnalyser = ctx.createAnalyser();
    this.masterAnalyser.fftSize = 256;
    this.masterAnalyser.smoothingTimeConstant = 0.78;

    // Wire vocal core chain
    this.vocalInputBus.connect(this.dspNode);
    this.dspNode.connect(this.hpfNode);
    this.hpfNode.connect(this.presenceNode);

    // Dry path
    this.presenceNode.connect(this.dryGain);
    this.dryGain.connect(this.masterBus);

    // Delay path
    this.presenceNode.connect(this.delaySend);
    this.delaySend.connect(this.delayL);
    this.delayL.connect(this.delayToneL);
    this.delayToneL.connect(this.delayPanL);
    this.delayPanL.connect(this.delayWet);

    this.delayToneL.connect(this.delayFbL);
    this.delayFbL.connect(this.delayR);
    this.delayR.connect(this.delayToneR);
    this.delayToneR.connect(this.delayPanR);
    this.delayPanR.connect(this.delayWet);

    this.delayToneR.connect(this.delayFbR);
    this.delayFbR.connect(this.delayL);
    this.delayWet.connect(this.masterBus);

    // Reverb path
    this.presenceNode.connect(this.reverbSend);
    this.reverbSend.connect(this.reverbPreDelay);
    this.reverbPreDelay.connect(this.convolver);
    this.convolver.connect(this.reverbTone);
    this.reverbTone.connect(this.reverbWet);
    this.reverbWet.connect(this.masterBus);

    // Master chain
    this.masterBus.connect(this.masterComp);
    this.masterComp.connect(this.masterGain);
    this.masterGain.connect(this.masterAnalyser);
    this.masterAnalyser.connect(ctx.destination);

    this.applyFxParams();
  }

  public updateFx(nextFx: VocalFxChain, bpm?: number) {
    this.fx = nextFx;
    if (typeof bpm === 'number') this.bpm = bpm;
    this.applyFxParams();
  }

  public setMasterVolume(vol: number) {
    this.masterVolume = Math.max(0, Math.min(1.25, vol));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.02);
    }
  }

  public setMonitorEnabled(enabled: boolean) {
    this.monitorEnabled = enabled;
    if (this.micMonitorGain && this.ctx) {
      this.micMonitorGain.gain.setTargetAtTime(enabled ? 1.0 : 0.0, this.ctx.currentTime, 0.02);
    }
  }

  private applyFxParams() {
    if (!this.ctx || !this.delayL || !this.delayR || !this.delayFbL || !this.delayFbR) return;
    const now = this.ctx.currentTime;
    const bypass = this.fx.masterBypass;

    // Delay
    const dCfg = this.fx.delay;
    const dTimeMs = dCfg.syncBpm ? divisionToMs(dCfg.division, this.bpm) : dCfg.timeMs;
    const dTimeSec = Math.max(0.03, Math.min(1.5, dTimeMs / 1000));
    this.delayL.delayTime.setTargetAtTime(dTimeSec, now, 0.04);
    this.delayR.delayTime.setTargetAtTime(dCfg.pingPong ? dTimeSec * 0.75 : dTimeSec, now, 0.04);

    const fb = dCfg.enabled && !bypass ? Math.min(0.84, (dCfg.feedback / 100) * 0.88) : 0;
    this.delayFbL.gain.setTargetAtTime(fb, now, 0.03);
    this.delayFbR.gain.setTargetAtTime(fb * 0.9, now, 0.03);

    if (this.delayToneL && this.delayToneR) {
      this.delayToneL.frequency.setTargetAtTime(dCfg.toneHz, now, 0.04);
      this.delayToneR.frequency.setTargetAtTime(dCfg.toneHz * 0.92, now, 0.04);
    }
    if (this.delayPanL && this.delayPanR) {
      this.delayPanL.pan.setTargetAtTime(dCfg.pingPong ? -0.78 : -0.15, now, 0.04);
      this.delayPanR.pan.setTargetAtTime(dCfg.pingPong ? 0.78 : 0.15, now, 0.04);
    }
    if (this.delayWet && this.delaySend) {
      const mix = dCfg.enabled && !bypass ? dCfg.mix / 100 : 0;
      this.delaySend.gain.setTargetAtTime(mix > 0 ? 0.9 : 0, now, 0.03);
      this.delayWet.gain.setTargetAtTime(mix * 0.78, now, 0.03);
    }

    // Reverb
    const rCfg = this.fx.reverb;
    if (this.reverbPreDelay && this.reverbTone && this.reverbWet && this.reverbSend && this.convolver) {
      this.reverbPreDelay.delayTime.setTargetAtTime(Math.max(0.001, rCfg.preDelayMs / 1000), now, 0.03);
      this.reverbTone.frequency.setTargetAtTime(rCfg.dampingHz, now, 0.04);
      const rMix = rCfg.enabled && !bypass ? rCfg.mix / 100 : 0;
      this.reverbSend.gain.setTargetAtTime(rMix > 0 ? 0.95 : 0, now, 0.03);
      this.reverbWet.gain.setTargetAtTime(rMix * 0.95, now, 0.03);

      const sig = `${rCfg.space}|${rCfg.decaySec.toFixed(1)}|${Math.round(rCfg.dampingHz / 200)}`;
      if (sig !== this.lastReverbSignature) {
        this.lastReverbSignature = sig;
        this.convolver.buffer = buildReverbImpulseResponse(
          this.ctx,
          rCfg.space,
          rCfg.decaySec,
          rCfg.dampingHz
        );
      }
    }
  }

  public async toggleMic(): Promise<{ active: boolean; error?: string }> {
    const ctx = this.ensureContext();
    if (this.isMicActive) {
      this.stopMic();
      return { active: false };
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      this.micStream = stream;
      this.micSource = ctx.createMediaStreamSource(stream);
      this.micMonitorGain = ctx.createGain();
      this.micMonitorGain.gain.value = this.monitorEnabled ? 1.0 : 0.0;
      this.micSource.connect(this.micMonitorGain);
      if (this.vocalInputBus) {
        this.micMonitorGain.connect(this.vocalInputBus);
      }
      this.isMicActive = true;
      return { active: true };
    } catch (err) {
      const message =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Izin mikrofon ditolak. Aktifkan izin mic atau gunakan tombol Tes Vokal.'
          : 'Mikrofon tidak terdeteksi. Gunakan tombol Tes Vokal untuk mencoba efek secara langsung.';
      return { active: false, error: message };
    }
  }

  public stopMic() {
    if (this.micSource) {
      this.micSource.disconnect();
      this.micSource = null;
    }
    if (this.micMonitorGain) {
      this.micMonitorGain.disconnect();
      this.micMonitorGain = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
    this.isMicActive = false;
  }

  /**
   * Plays a realistic melodic vocal-formant test phrase with slight natural pitch drift
   * so users can immediately hear Noise Gate, Vocal Tuning, Harmony, Delay, and Reverb!
   */
  public toggleDemoVocal(): boolean {
    const ctx = this.ensureContext();
    if (this.isDemoPlaying) {
      this.stopDemoVocal();
      return false;
    }

    this.demoOsc1 = ctx.createOscillator();
    this.demoOsc2 = ctx.createOscillator();
    this.demoOsc1.type = 'sawtooth';
    this.demoOsc2.type = 'triangle';

    // Formant filter approximates warm sung vowel sound
    this.demoFilter = ctx.createBiquadFilter();
    this.demoFilter.type = 'bandpass';
    this.demoFilter.frequency.value = 780;
    this.demoFilter.Q.value = 2.6;

    this.demoGain = ctx.createGain();
    this.demoGain.gain.value = 0.0;

    this.demoBus = ctx.createGain();
    this.demoBus.gain.value = 0.42;

    this.demoOsc1.connect(this.demoFilter);
    this.demoOsc2.connect(this.demoFilter);
    this.demoFilter.connect(this.demoGain);
    this.demoGain.connect(this.demoBus);
    if (this.vocalInputBus) {
      this.demoBus.connect(this.vocalInputBus);
    }

    this.demoOsc1.start();
    this.demoOsc2.start();
    this.isDemoPlaying = true;
    this.demoStep = 0;

    // Pop vocal phrase with deliberate slight detune (+24¢ / -18¢) & rests for Gate/Auto-Tune demo
    const phrase = [
      { hz: 266.2, vowel: 740, dur: 520, gap: false }, // Slightly sharp C4
      { hz: 291.5, vowel: 920, dur: 460, gap: false }, // Slightly flat D4
      { hz: 334.8, vowel: 1120, dur: 640, gap: false }, // Slightly sharp E4
      { hz: 0, vowel: 600, dur: 420, gap: true }, // Breath rest (Noise Gate closes!)
      { hz: 396.4, vowel: 860, dur: 560, gap: false }, // Slightly sharp G4
      { hz: 345.2, vowel: 680, dur: 480, gap: false }, // Slightly flat F4
      { hz: 325.1, vowel: 980, dur: 520, gap: false }, // Slightly flat E4
      { hz: 297.2, vowel: 760, dur: 420, gap: false }, // Slightly sharp D4
      { hz: 258.5, vowel: 620, dur: 720, gap: false }, // Slightly flat C4
      { hz: 0, vowel: 600, dur: 580, gap: true }, // Longer pause for Delay/Reverb tail!
    ];

    const runStep = () => {
      if (!this.isDemoPlaying || !this.ctx || !this.demoOsc1 || !this.demoOsc2 || !this.demoGain || !this.demoFilter) {
        return;
      }
      const step = phrase[this.demoStep % phrase.length];
      this.demoStep++;
      const now = this.ctx.currentTime;

      if (step.gap) {
        // Low room hiss during pause so Noise Gate can visibly & audibly close
        this.demoGain.gain.setTargetAtTime(0.0, now, 0.04);
      } else {
        this.demoOsc1.frequency.setTargetAtTime(step.hz, now, 0.035);
        this.demoOsc2.frequency.setTargetAtTime(step.hz * 0.5, now, 0.035);
        this.demoFilter.frequency.setTargetAtTime(step.vowel, now, 0.05);
        this.demoGain.gain.setTargetAtTime(0.65, now, 0.04);
      }
      this.demoTimer = window.setTimeout(runStep, step.dur);
    };
    runStep();
    return true;
  }

  public stopDemoVocal() {
    if (this.demoTimer !== null) {
      window.clearTimeout(this.demoTimer);
      this.demoTimer = null;
    }
    try {
      this.demoOsc1?.stop();
      this.demoOsc2?.stop();
    } catch {
      // Ignore already stopped oscillators
    }
    this.demoOsc1?.disconnect();
    this.demoOsc2?.disconnect();
    this.demoFilter?.disconnect();
    this.demoGain?.disconnect();
    this.demoBus?.disconnect();
    this.demoOsc1 = null;
    this.demoOsc2 = null;
    this.demoFilter = null;
    this.demoGain = null;
    this.demoBus = null;
    this.isDemoPlaying = false;
  }

  public async startRecording(
    trackId: string,
    onComplete: RecordCompleteCallback
  ): Promise<{ started: boolean; error?: string }> {
    const ctx = this.ensureContext();
    if (!this.isMicActive && !this.isDemoPlaying) {
      const micRes = await this.toggleMic();
      if (!micRes.active) {
        return { started: false, error: micRes.error };
      }
    }
    this.recordChunks = [];
    this.recordingTrackId = trackId;
    this.onRecordComplete = onComplete;
    this.recordStartTime = ctx.currentTime;
    this.isRecording = true;
    return { started: true };
  }

  public stopRecording() {
    if (!this.isRecording || !this.ctx || !this.recordingTrackId) {
      this.isRecording = false;
      return;
    }
    this.isRecording = false;
    const totalSamples = this.recordChunks.reduce((acc, c) => acc + c.length, 0);
    if (totalSamples < 512) {
      this.recordChunks = [];
      return;
    }
    const merged = new Float32Array(totalSamples);
    let offset = 0;
    for (const chunk of this.recordChunks) {
      merged.set(chunk, offset);
      offset += chunk.length;
    }
    const buffer = this.ctx.createBuffer(1, totalSamples, this.ctx.sampleRate);
    buffer.getChannelData(0).set(merged);
    this.trackBuffers.set(this.recordingTrackId, buffer);
    const peaks = extractWaveformPeaks(buffer, 120);
    this.onRecordComplete?.(this.recordingTrackId, buffer, peaks);
    this.recordChunks = [];
    this.recordingTrackId = null;
  }

  public async loadBackingAudioFile(
    trackId: string,
    file: File
  ): Promise<{ durationSec: number; peaks: number[]; sampleRate: number }> {
    const ctx = this.ensureContext();
    const arrayBuf = await file.arrayBuffer();
    const audioBuf = await ctx.decodeAudioData(arrayBuf);
    this.trackBuffers.set(trackId, audioBuf);
    return {
      durationSec: audioBuf.duration,
      peaks: extractWaveformPeaks(audioBuf, 140),
      sampleRate: audioBuf.sampleRate,
    };
  }

  public clearTrackBuffer(trackId: string) {
    this.trackBuffers.delete(trackId);
  }

  public hasTrackBuffer(trackId: string): boolean {
    return this.trackBuffers.has(trackId);
  }

  public getMaxDuration(tracks: DawTrack[]): number {
    let max = 0;
    for (const t of tracks) {
      const buf = this.trackBuffers.get(t.id);
      if (buf && t.clip) {
        max = Math.max(max, t.clip.startSec + buf.duration);
      }
    }
    return max;
  }

  public startPlayback(tracks: DawTrack[], startOffsetSec = 0) {
    const ctx = this.ensureContext();
    this.stopPlayback();

    const anySolo = tracks.some((t) => t.solo);
    this.playStartCtxTime = ctx.currentTime;
    this.playOffsetSec = Math.max(0, startOffsetSec);
    this.isPlayingTimeline = true;

    for (const track of tracks) {
      const buf = this.trackBuffers.get(track.id);
      if (!buf || !track.clip) continue;
      if (track.muted) continue;
      if (anySolo && !track.solo) continue;

      const offsetInClip = this.playOffsetSec - track.clip.startSec;
      if (offsetInClip >= buf.duration) continue;

      const source = ctx.createBufferSource();
      source.buffer = buf;

      const gainNode = ctx.createGain();
      gainNode.gain.value = track.volume;

      const panNode = ctx.createStereoPanner();
      panNode.pan.value = track.pan;

      source.connect(gainNode);
      gainNode.connect(panNode);

      if (track.useFx && this.vocalInputBus) {
        panNode.connect(this.vocalInputBus);
      } else if (this.masterBus) {
        panNode.connect(this.masterBus);
      }

      const delayStart = offsetInClip < 0 ? Math.abs(offsetInClip) : 0;
      const playFrom = Math.max(0, offsetInClip);
      source.start(ctx.currentTime + delayStart, playFrom);
      this.activeSources.push(source);
    }
  }

  public stopPlayback() {
    this.activeSources.forEach((s) => {
      try {
        s.stop();
      } catch {
        // Ignore already stopped
      }
      s.disconnect();
    });
    this.activeSources = [];
    this.isPlayingTimeline = false;
  }

  public getCurrentPlayheadSec(): number {
    if (!this.isPlayingTimeline || !this.ctx) return this.playOffsetSec;
    return this.playOffsetSec + (this.ctx.currentTime - this.playStartCtxTime);
  }

  /**
   * Exports all active tracks mixed down to a real 16-bit WAV file.
   * Vocal tracks are processed through the exact same Noise Gate, Vocal Tuning, Harmony, Delay, and Reverb DSP!
   */
  public async exportMixdownWav(tracks: DawTrack[], bpm: number): Promise<Blob | null> {
    const duration = this.getMaxDuration(tracks);
    if (duration <= 0.1) return null;

    const sampleRate = 44100;
    const tailSec = this.fx.reverb.enabled ? Math.min(3.5, this.fx.reverb.decaySec) : 0.8;
    const totalLength = Math.ceil((duration + tailSec) * sampleRate);
    const offline = new OfflineAudioContext(2, totalLength, sampleRate);

    const anySolo = tracks.some((t) => t.solo);
    const vocalSumMono = new Float32Array(totalLength);
    let hasVocal = false;

    for (const track of tracks) {
      const buf = this.trackBuffers.get(track.id);
      if (!buf || !track.clip || track.muted || (anySolo && !track.solo)) continue;
      if (track.useFx) {
        hasVocal = true;
        const startIdx = Math.floor(track.clip.startSec * sampleRate);
        const ch0 = buf.getChannelData(0);
        const ratio = buf.sampleRate / sampleRate;
        const dstLen = Math.floor(buf.duration * sampleRate);
        for (let i = 0; i < dstLen; i++) {
          const targetIdx = startIdx + i;
          if (targetIdx >= totalLength) break;
          const srcIdx = Math.min(ch0.length - 1, Math.floor(i * ratio));
          vocalSumMono[targetIdx] += ch0[srcIdx] * track.volume;
        }
      } else {
        const src = offline.createBufferSource();
        src.buffer = buf;
        const g = offline.createGain();
        g.gain.value = track.volume;
        const p = offline.createStereoPanner();
        p.pan.value = track.pan;
        src.connect(g);
        g.connect(p);
        p.connect(offline.destination);
        src.start(track.clip.startSec);
      }
    }

    if (hasVocal) {
      const dsp = new VocalCoreDsp(sampleRate);
      const outBuf = offline.createBuffer(2, totalLength, sampleRate);
      const outL = outBuf.getChannelData(0);
      const outR = outBuf.getChannelData(1);
      const blockSize = 512;
      const inBlk = new Float32Array(blockSize);
      const lBlk = new Float32Array(blockSize);
      const rBlk = new Float32Array(blockSize);

      for (let i = 0; i < totalLength; i += blockSize) {
        const count = Math.min(blockSize, totalLength - i);
        inBlk.fill(0);
        for (let j = 0; j < count; j++) inBlk[j] = vocalSumMono[i + j];
        dsp.processBlock(inBlk, lBlk, rBlk, this.fx);
        for (let j = 0; j < count; j++) {
          outL[i + j] = lBlk[j];
          outR[i + j] = rBlk[j];
        }
      }

      const vSrc = offline.createBufferSource();
      vSrc.buffer = outBuf;

      const hpf = offline.createBiquadFilter();
      hpf.type = 'highpass';
      hpf.frequency.value = 85;
      const pres = offline.createBiquadFilter();
      pres.type = 'peaking';
      pres.frequency.value = 3100;
      pres.gain.value = 2.4;

      vSrc.connect(hpf);
      hpf.connect(pres);
      pres.connect(offline.destination);

      if (this.fx.delay.enabled && !this.fx.masterBypass) {
        const dTimeSec =
          (this.fx.delay.syncBpm
            ? divisionToMs(this.fx.delay.division, bpm)
            : this.fx.delay.timeMs) / 1000;
        const dNode = offline.createDelay(2.0);
        dNode.delayTime.value = dTimeSec;
        const dFb = offline.createGain();
        dFb.gain.value = Math.min(0.8, (this.fx.delay.feedback / 100) * 0.85);
        const dWet = offline.createGain();
        dWet.gain.value = (this.fx.delay.mix / 100) * 0.72;
        const dTone = offline.createBiquadFilter();
        dTone.type = 'lowpass';
        dTone.frequency.value = this.fx.delay.toneHz;
        pres.connect(dNode);
        dNode.connect(dTone);
        dTone.connect(dFb);
        dFb.connect(dNode);
        dTone.connect(dWet);
        dWet.connect(offline.destination);
      }

      if (this.fx.reverb.enabled && !this.fx.masterBypass) {
        const pre = offline.createDelay(0.25);
        pre.delayTime.value = Math.max(0.001, this.fx.reverb.preDelayMs / 1000);
        const conv = offline.createConvolver();
        conv.buffer = buildReverbImpulseResponse(
          offline,
          this.fx.reverb.space,
          this.fx.reverb.decaySec,
          this.fx.reverb.dampingHz
        );
        const rTone = offline.createBiquadFilter();
        rTone.type = 'lowpass';
        rTone.frequency.value = this.fx.reverb.dampingHz;
        const rWet = offline.createGain();
        rWet.gain.value = (this.fx.reverb.mix / 100) * 0.88;
        pres.connect(pre);
        pre.connect(conv);
        conv.connect(rTone);
        rTone.connect(rWet);
        rWet.connect(offline.destination);
      }

      vSrc.start(0);
    }

    const rendered = await offline.startRendering();
    return encodeAudioBufferToWav(rendered);
  }

  public subscribeMeters(cb: MeterCallback): () => void {
    this.meterListeners.add(cb);
    this.startMeterLoop();
    return () => {
      this.meterListeners.delete(cb);
      if (this.meterListeners.size === 0 && this.meterRaf !== null) {
        cancelAnimationFrame(this.meterRaf);
        this.meterRaf = null;
      }
    };
  }

  private startMeterLoop() {
    if (this.meterRaf !== null) return;
    const tick = () => {
      if (this.meterListeners.size === 0) {
        this.meterRaf = null;
        return;
      }

      let outPeak = 0;
      if (this.masterAnalyser) {
        this.masterAnalyser.getByteFrequencyData(this.freqRaw);
        this.masterAnalyser.getFloatTimeDomainData(this.timeRaw);

        for (let i = 0; i < 64; i++) {
          this.spectrumBuf[i] = this.freqRaw[i] / 255;
        }
        for (let i = 0; i < 128; i++) {
          const v = this.timeRaw[i] || 0;
          this.waveformBuf[i] = v;
          if (Math.abs(v) > outPeak) outPeak = Math.abs(v);
        }
      }
      this.masterPeak = this.masterPeak * 0.72 + outPeak * 0.28;

      const snapshot: LiveMeterSnapshot = {
        inputLevelDb: this.latestTelemetry.inputLevelDb,
        outputLevelDb: gainToDb(this.masterPeak),
        gateGainReductionDb: this.latestTelemetry.gateGainReductionDb,
        gateOpen: this.latestTelemetry.gateOpen,
        detectedHz: this.latestTelemetry.detectedHz,
        detectedNote: this.latestTelemetry.detectedNote,
        targetNote: this.latestTelemetry.targetNote,
        centsOff: this.latestTelemetry.centsOff,
        correctionSemitones: this.latestTelemetry.correctionSemitones,
        confidence: this.latestTelemetry.confidence,
        spectrum: this.spectrumBuf,
        waveform: this.waveformBuf,
        isMicActive: this.isMicActive,
        isDemoPlaying: this.isDemoPlaying,
        isRecording: this.isRecording,
        recordDurationSec:
          this.isRecording && this.ctx ? this.ctx.currentTime - this.recordStartTime : 0,
        masterPeakDb: gainToDb(outPeak),
      };

      this.meterListeners.forEach((fn) => fn(snapshot));
      this.meterRaf = requestAnimationFrame(tick);
    };
    this.meterRaf = requestAnimationFrame(tick);
  }
}

export const vocalEngine = new VocalStudioEngine();
