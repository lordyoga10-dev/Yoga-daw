import { ReverbSpace } from '../types/daw';

export function buildReverbImpulseResponse(
  ctx: BaseAudioContext,
  space: ReverbSpace,
  decaySec: number,
  dampingHz: number
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const clampedDecay = Math.max(0.35, Math.min(7.0, decaySec));
  const length = Math.floor(sampleRate * clampedDecay);
  const ir = ctx.createBuffer(2, length, sampleRate);

  const spaceConfig: Record<
    ReverbSpace,
    { earlyMs: number[]; earlyGain: number; curve: number; width: number; brightness: number }
  > = {
    room: {
      earlyMs: [5, 11, 17, 23, 31, 41],
      earlyGain: 0.42,
      curve: 3.1,
      width: 0.75,
      brightness: 0.85,
    },
    plate: {
      earlyMs: [3, 7, 13, 19, 27],
      earlyGain: 0.28,
      curve: 2.35,
      width: 1.0,
      brightness: 1.0,
    },
    hall: {
      earlyMs: [12, 24, 38, 52, 68, 86],
      earlyGain: 0.36,
      curve: 2.6,
      width: 0.95,
      brightness: 0.78,
    },
    cathedral: {
      earlyMs: [18, 37, 61, 89, 121, 157],
      earlyGain: 0.32,
      curve: 1.95,
      width: 1.0,
      brightness: 0.65,
    },
  };

  const cfg = spaceConfig[space];
  // Simple one-pole lowpass damping coefficient based on dampingHz
  const normCut = Math.min(0.95, Math.max(0.08, (dampingHz * cfg.brightness) / (sampleRate * 0.5)));

  // Deterministic pseudo-random generator for clean repeatable room tone
  let seedL = 133791;
  let seedR = 918273;
  const rand = (side: 0 | 1) => {
    if (side === 0) {
      seedL = (seedL * 1664525 + 1013904223) >>> 0;
      return (seedL / 4294967295) * 2 - 1;
    }
    seedR = (seedR * 1664525 + 1013904223) >>> 0;
    return (seedR / 4294967295) * 2 - 1;
  };

  for (let ch = 0; ch < 2; ch++) {
    const data = ir.getChannelData(ch);
    let lpState = 0;

    // Diffuse tail
    for (let i = 0; i < length; i++) {
      const t = i / length;
      // Smooth onset over first ~12ms for velvet vocal reverb
      const onset = Math.min(1, i / (sampleRate * 0.012));
      const env = onset * Math.pow(1 - t, cfg.curve);
      const white = rand(ch as 0 | 1);
      // Gradually increase damping over time for natural air absorption
      const dynCut = Math.max(0.04, normCut * (1 - 0.6 * t));
      lpState = lpState + dynCut * (white - lpState);
      data[i] = lpState * env * 0.72;
    }

    // Early reflections
    for (let r = 0; r < cfg.earlyMs.length; r++) {
      const offsetMs = cfg.earlyMs[r] * (ch === 0 ? 1 : 1 + 0.14 * cfg.width);
      const idx = Math.floor((offsetMs / 1000) * sampleRate);
      if (idx > 0 && idx < length) {
        const refAmp = cfg.earlyGain * Math.pow(0.76, r);
        data[idx] += (ch === 0 ? 1 : -0.92) * refAmp;
        if (idx + 1 < length) data[idx + 1] += 0.5 * refAmp;
      }
    }
  }

  return ir;
}
