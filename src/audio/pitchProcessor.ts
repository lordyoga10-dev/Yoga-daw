import {
  NoiseGateSettings,
  VocalFxChain,
} from '../types/daw';
import {
  dbToGain,
  freqToMidi,
  gainToDb,
  getHarmonyTargetMidi,
  midiToFreq,
  midiToNoteName,
  snapMidiToScale,
} from './musicTheory';

/**
 * Dual-tap circular delay-line granular pitch shifter with raised-cosine crossfade.
 * Keeps latency compact (~28-36ms) for real-time vocal tuning & harmony.
 */
export class GrainPitchShifter {
  private buffer: Float32Array;
  private writeIdx = 0;
  private phase = 0;
  private windowSamples: number;
  private sampleRate: number;

  constructor(sampleRate: number, windowMs = 34) {
    this.sampleRate = sampleRate;
    this.windowSamples = Math.max(256, Math.floor((sampleRate * windowMs) / 1000));
    const size = Math.max(4096, this.windowSamples * 4);
    this.buffer = new Float32Array(size);
  }

  public reset() {
    this.buffer.fill(0);
    this.writeIdx = 0;
    this.phase = 0;
  }

  private readLinear(delaySamples: number): number {
    const len = this.buffer.length;
    let readPos = this.writeIdx - delaySamples;
    while (readPos < 0) readPos += len;
    while (readPos >= len) readPos -= len;
    const i0 = Math.floor(readPos);
    const i1 = (i0 + 1) % len;
    const frac = readPos - i0;
    return this.buffer[i0] + (this.buffer[i1] - this.buffer[i0]) * frac;
  }

  public process(input: number, pitchRatio: number): number {
    const clampedRatio = Math.max(0.45, Math.min(2.25, pitchRatio));
    this.buffer[this.writeIdx] = input;

    // Rate at which the read pointer drifts relative to write pointer
    const slope = 1 - clampedRatio;
    const phaseInc = slope / this.windowSamples;

    const p1 = this.phase;
    const p2 = (this.phase + 0.5) % 1;

    // Smooth Hann window crossfade prevents click artifacts
    const w1 = 0.5 - 0.5 * Math.cos(2 * Math.PI * p1);
    const w2 = 0.5 - 0.5 * Math.cos(2 * Math.PI * p2);

    const d1 = 4 + p1 * this.windowSamples;
    const d2 = 4 + p2 * this.windowSamples;

    const out = this.readLinear(d1) * w1 + this.readLinear(d2) * w2;

    this.phase += phaseInc;
    if (this.phase >= 1) this.phase -= 1;
    if (this.phase < 0) this.phase += 1;

    this.writeIdx = (this.writeIdx + 1) % this.buffer.length;
    return out;
  }
}

/**
 * Envelope-following Noise Gate with Attack, Hold, Release, and attenuation floor.
 */
export class NoiseGateProcessor {
  private sampleRate: number;
  private env = 0;
  private gain = 1;
  private holdCounter = 0;
  public isOpen = true;
  public gainReductionDb = 0;

  constructor(sampleRate: number) {
    this.sampleRate = sampleRate;
  }

  public reset() {
    this.env = 0;
    this.gain = 1;
    this.holdCounter = 0;
    this.isOpen = true;
    this.gainReductionDb = 0;
  }

  public processSample(input: number, cfg: NoiseGateSettings): number {
    if (!cfg.enabled) {
      this.isOpen = true;
      this.gainReductionDb = 0;
      return input;
    }

    const absIn = Math.abs(input);
    const envCoeff = absIn > this.env ? 0.08 : 0.0012;
    this.env += (absIn - this.env) * envCoeff;

    const thresholdGain = dbToGain(cfg.thresholdDb);
    // Slight hysteresis (3dB) prevents rapid chatter around threshold
    const closeThreshold = thresholdGain * 0.72;
    const floorGain = dbToGain(cfg.reductionDb);

    if (this.env >= thresholdGain) {
      this.isOpen = true;
      this.holdCounter = Math.floor((cfg.holdMs / 1000) * this.sampleRate);
    } else if (this.holdCounter > 0) {
      this.holdCounter--;
      this.isOpen = true;
    } else if (this.env < closeThreshold) {
      this.isOpen = false;
    }

    const targetGain = this.isOpen ? 1.0 : floorGain;
    const timeMs = this.isOpen ? cfg.attackMs : cfg.releaseMs;
    const coeff = 1 - Math.exp(-1 / Math.max(1, (timeMs / 1000) * this.sampleRate));
    this.gain += (targetGain - this.gain) * coeff;

    this.gainReductionDb = gainToDb(Math.max(0.0001, this.gain));
    return input * this.gain;
  }
}

export interface PitchResult {
  frequency: number;
  confidence: number;
}

/**
 * Normalized autocorrelation pitch estimator tuned for human vocal frequencies (75–950 Hz).
 */
export function detectPitchVocal(
  samples: Float32Array,
  sampleRate: number
): PitchResult {
  const n = samples.length;
  // RMS silence guard
  let rms = 0;
  for (let i = 0; i < n; i++) rms += samples[i] * samples[i];
  rms = Math.sqrt(rms / n);
  if (rms < 0.008) {
    return { frequency: 0, confidence: 0 };
  }

  const minLag = Math.floor(sampleRate / 950);
  const maxLag = Math.min(Math.floor(sampleRate / 75), Math.floor(n * 0.65));

  // Difference function (simplified YIN)
  let bestLag = -1;
  let bestVal = 1.0;
  let runningSum = 0;
  const cmndf = new Float32Array(maxLag + 1);
  cmndf[0] = 1;

  for (let lag = 1; lag <= maxLag; lag++) {
    let diff = 0;
    const limit = n - maxLag;
    for (let i = 0; i < limit; i++) {
      const d = samples[i] - samples[i + lag];
      diff += d * d;
    }
    runningSum += diff;
    cmndf[lag] = runningSum > 0 ? (diff * lag) / runningSum : 1;
  }

  const threshold = 0.22;
  for (let lag = minLag; lag < maxLag; lag++) {
    if (cmndf[lag] < threshold) {
      while (lag + 1 < maxLag && cmndf[lag + 1] < cmndf[lag]) {
        lag++;
      }
      bestLag = lag;
      bestVal = cmndf[lag];
      break;
    }
  }

  if (bestLag === -1) {
    for (let lag = minLag; lag < maxLag; lag++) {
      if (cmndf[lag] < bestVal) {
        bestVal = cmndf[lag];
        bestLag = lag;
      }
    }
  }

  if (bestLag <= 0 || bestVal > 0.45) {
    return { frequency: 0, confidence: 0 };
  }

  // Parabolic interpolation for sub-sample frequency precision
  const s0 = cmndf[Math.max(0, bestLag - 1)];
  const s1 = cmndf[bestLag];
  const s2 = cmndf[Math.min(maxLag, bestLag + 1)];
  const denom = 2 * (s0 - 2 * s1 + s2);
  const refinedLag = Math.abs(denom) > 1e-6 ? bestLag + (s0 - s2) / denom : bestLag;

  const freq = sampleRate / refinedLag;
  const confidence = Math.max(0, Math.min(1, 1 - bestVal));
  if (freq < 65 || freq > 1050) {
    return { frequency: 0, confidence: 0 };
  }
  return { frequency: freq, confidence };
}

export interface DspTelemetry {
  detectedHz: number;
  detectedNote: string;
  targetNote: string;
  centsOff: number;
  correctionSemitones: number;
  confidence: number;
  gateGainReductionDb: number;
  gateOpen: boolean;
  inputLevelDb: number;
}

/**
 * Combined real-time Vocal DSP core:
 * Noise Gate -> Pitch Detector -> Auto-Tune Pitch Shifter -> 2-Voice Diatonic Harmony (Stereo Out)
 */
export class VocalCoreDsp {
  private sampleRate: number;
  private gate: NoiseGateProcessor;
  private tuneShifter: GrainPitchShifter;
  private harmShifter1: GrainPitchShifter;
  private harmShifter2: GrainPitchShifter;
  private analysisBuf: Float32Array;
  private analysisWrite = 0;
  private hopCounter = 0;
  private hopSize = 256;

  private smoothTuneRatio = 1.0;
  private smoothHarm1Ratio = 1.0;
  private smoothHarm2Ratio = 1.0;
  private currentPitch: PitchResult = { frequency: 0, confidence: 0 };
  private lastMidi = 60;
  private lastTargetMidi = 60;
  private lastCents = 0;
  private lastCorrectionSt = 0;
  private inputPeak = 0;

  constructor(sampleRate: number) {
    this.sampleRate = sampleRate;
    this.gate = new NoiseGateProcessor(sampleRate);
    this.tuneShifter = new GrainPitchShifter(sampleRate, 32);
    this.harmShifter1 = new GrainPitchShifter(sampleRate, 38);
    this.harmShifter2 = new GrainPitchShifter(sampleRate, 42);
    this.analysisBuf = new Float32Array(1024);
  }

  public reset() {
    this.gate.reset();
    this.tuneShifter.reset();
    this.harmShifter1.reset();
    this.harmShifter2.reset();
    this.analysisBuf.fill(0);
    this.smoothTuneRatio = 1;
    this.smoothHarm1Ratio = 1;
    this.smoothHarm2Ratio = 1;
  }

  public processBlock(
    input: Float32Array,
    outL: Float32Array,
    outR: Float32Array,
    fx: VocalFxChain
  ): DspTelemetry {
    const bypass = fx.masterBypass;
    const len = input.length;
    let blockPeak = 0;

    // Retune speed: 0 = instant snap, 100 = very gentle glide
    const speedFactor = 1 - fx.tuning.retuneSpeed / 100;
    const ratioSmooth = 0.0005 + speedFactor * speedFactor * 0.028;
    const strengthNorm = fx.tuning.strength / 100;
    const transposeRatio = Math.pow(2, fx.tuning.shiftSemitones / 12);

    const harmMix = fx.harmony.enabled && !bypass ? fx.harmony.mix / 100 : 0;
    const spread = fx.harmony.spread / 100;
    const v1Gain = fx.harmony.voice1.enabled ? fx.harmony.voice1.level / 100 : 0;
    const v2Gain = fx.harmony.voice2.enabled ? fx.harmony.voice2.level / 100 : 0;
    const v1Pan = Math.max(-1, Math.min(1, fx.harmony.voice1.pan * spread));
    const v2Pan = Math.max(-1, Math.min(1, fx.harmony.voice2.pan * spread));
    // Equal power pan laws
    const v1L = Math.cos(((v1Pan + 1) * Math.PI) / 4) * v1Gain;
    const v1R = Math.sin(((v1Pan + 1) * Math.PI) / 4) * v1Gain;
    const v2L = Math.cos(((v2Pan + 1) * Math.PI) / 4) * v2Gain;
    const v2R = Math.sin(((v2Pan + 1) * Math.PI) / 4) * v2Gain;

    for (let i = 0; i < len; i++) {
      const raw = input[i];
      const absRaw = Math.abs(raw);
      if (absRaw > blockPeak) blockPeak = absRaw;

      // 1. Noise Gate
      const gated = bypass ? raw : this.gate.processSample(raw, fx.gate);

      // Push into pitch detection ring buffer
      this.analysisBuf[this.analysisWrite] = gated;
      this.analysisWrite = (this.analysisWrite + 1) % this.analysisBuf.length;
      this.hopCounter++;

      if (this.hopCounter >= this.hopSize) {
        this.hopCounter = 0;
        // Linearize ring buffer for pitch detection
        const ordered = new Float32Array(this.analysisBuf.length);
        for (let k = 0; k < this.analysisBuf.length; k++) {
          ordered[k] = this.analysisBuf[(this.analysisWrite + k) % this.analysisBuf.length];
        }
        this.currentPitch = detectPitchVocal(ordered, this.sampleRate);
      }

      // Compute target correction ratio
      let targetTuneRatio = transposeRatio;
      let targetH1Ratio = Math.pow(2, fx.harmony.voice1.interval / 12);
      let targetH2Ratio = Math.pow(2, fx.harmony.voice2.interval / 12);

      if (this.currentPitch.frequency > 0 && this.currentPitch.confidence > 0.52) {
        const midi = freqToMidi(this.currentPitch.frequency, fx.tuning.referenceHz);
        const snappedMidi = snapMidiToScale(midi, fx.tuning.key, fx.tuning.scale);
        const diffSemitones = snappedMidi - midi;
        this.lastMidi = midi;
        this.lastTargetMidi = snappedMidi;
        this.lastCents = Math.round((midi - snappedMidi) * 100);

        if (fx.tuning.enabled && !bypass) {
          // Humanize reduces aggressive snapping on small expressive vibratos
          const humanizeNorm = fx.tuning.humanize / 100;
          const smallDriftAtten =
            Math.abs(diffSemitones) < 0.22 ? 1 - humanizeNorm * 0.65 : 1;
          const appliedDiff = diffSemitones * strengthNorm * smallDriftAtten;
          this.lastCorrectionSt = appliedDiff;
          targetTuneRatio = Math.pow(2, appliedDiff / 12) * transposeRatio;
        } else {
          this.lastCorrectionSt = 0;
        }

        if (fx.harmony.enabled && !bypass) {
          const baseMidi = fx.tuning.enabled ? snappedMidi : midi;
          const h1Midi = getHarmonyTargetMidi(
            baseMidi,
            fx.harmony.voice1.interval,
            fx.tuning.key,
            fx.tuning.scale,
            fx.harmony.scaleLock
          );
          const h2Midi = getHarmonyTargetMidi(
            baseMidi,
            fx.harmony.voice2.interval,
            fx.tuning.key,
            fx.tuning.scale,
            fx.harmony.scaleLock
          );
          targetH1Ratio = midiToFreq(h1Midi, fx.tuning.referenceHz) / this.currentPitch.frequency;
          targetH2Ratio = midiToFreq(h2Midi, fx.tuning.referenceHz) / this.currentPitch.frequency;
        }
      } else if (!fx.tuning.enabled || bypass) {
        this.lastCorrectionSt = 0;
      }

      // Smooth ratios to avoid glitchy jumps
      this.smoothTuneRatio += (targetTuneRatio - this.smoothTuneRatio) * ratioSmooth;
      this.smoothHarm1Ratio += (targetH1Ratio - this.smoothHarm1Ratio) * 0.01;
      this.smoothHarm2Ratio += (targetH2Ratio - this.smoothHarm2Ratio) * 0.01;

      // 2. Vocal Tuning output
      let lead = gated;
      if (!bypass && fx.tuning.enabled && (strengthNorm > 0.02 || fx.tuning.shiftSemitones !== 0)) {
        const shifted = this.tuneShifter.process(gated, this.smoothTuneRatio);
        // Subtle dry/wet blend only when shifting strength is partial and no transpose
        const dryBlend = fx.tuning.shiftSemitones === 0 ? 1 - Math.min(1, strengthNorm * 1.15) : 0;
        lead = shifted * (1 - dryBlend) + gated * dryBlend;
      }

      // 3. Multi-voice Harmony
      let h1 = 0;
      let h2 = 0;
      if (harmMix > 0.005) {
        if (v1Gain > 0.005) {
          h1 = this.harmShifter1.process(lead, this.smoothHarm1Ratio);
        }
        if (v2Gain > 0.005) {
          h2 = this.harmShifter2.process(lead, this.smoothHarm2Ratio);
        }
      }

      const dryWeight = 1 - harmMix * 0.18;
      outL[i] = lead * dryWeight + (h1 * v1L + h2 * v2L) * harmMix * 0.85;
      outR[i] = lead * dryWeight + (h1 * v1R + h2 * v2R) * harmMix * 0.85;
    }

    this.inputPeak = this.inputPeak * 0.68 + blockPeak * 0.32;

    const detected = this.currentPitch.frequency > 0 && this.currentPitch.confidence > 0.52;
    return {
      detectedHz: detected ? this.currentPitch.frequency : 0,
      detectedNote: detected ? midiToNoteName(this.lastMidi) : '--',
      targetNote: detected ? midiToNoteName(this.lastTargetMidi) : '--',
      centsOff: detected ? this.lastCents : 0,
      correctionSemitones: detected ? this.lastCorrectionSt : 0,
      confidence: detected ? this.currentPitch.confidence : 0,
      gateGainReductionDb: bypass || !fx.gate.enabled ? 0 : this.gate.gainReductionDb,
      gateOpen: bypass || !fx.gate.enabled ? true : this.gate.isOpen,
      inputLevelDb: gainToDb(this.inputPeak),
    };
  }
}
