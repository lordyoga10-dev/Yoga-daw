import { DelayDivision, NoteName, ScaleType } from '../types/daw';

export const NOTE_NAMES: NoteName[] = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
];

export const SCALE_DEFINITIONS: Record<
  ScaleType,
  { label: string; shortLabel: string; intervals: number[] }
> = {
  chromatic: {
    label: 'Kromatik (Semua Nada)',
    shortLabel: 'Kromatik',
    intervals: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  },
  major: {
    label: 'Mayor (Pop / Ceria)',
    shortLabel: 'Mayor',
    intervals: [0, 2, 4, 5, 7, 9, 11],
  },
  minor: {
    label: 'Minor (Ballad / Emosional)',
    shortLabel: 'Minor',
    intervals: [0, 2, 3, 5, 7, 8, 10],
  },
  pentatonicMajor: {
    label: 'Pentatonik Mayor',
    shortLabel: 'Pent. Mayor',
    intervals: [0, 2, 4, 7, 9],
  },
  pentatonicMinor: {
    label: 'Pentatonik Minor (R&B)',
    shortLabel: 'Pent. Minor',
    intervals: [0, 3, 5, 7, 10],
  },
  harmonicMinor: {
    label: 'Harmonik Minor (Dangdut / Klasik)',
    shortLabel: 'Harm. Minor',
    intervals: [0, 2, 3, 5, 7, 8, 11],
  },
  dorian: {
    label: 'Dorian (Jazz / Soul)',
    shortLabel: 'Dorian',
    intervals: [0, 2, 3, 5, 7, 9, 10],
  },
};

export const HARMONY_INTERVAL_OPTIONS: { value: number; label: string }[] = [
  { value: -12, label: '-1 Oktaf' },
  { value: -7, label: '-5th Bawah' },
  { value: -5, label: '-4th Bawah' },
  { value: -4, label: '-3rd Mayor' },
  { value: -3, label: '-3rd Minor' },
  { value: 3, label: '+3rd Minor' },
  { value: 4, label: '+3rd Mayor' },
  { value: 5, label: '+4th Atas' },
  { value: 7, label: '+5th Atas' },
  { value: 12, label: '+1 Oktaf' },
];

export const DELAY_DIVISIONS: { value: DelayDivision; label: string; beats: number }[] = [
  { value: '1/2', label: '1/2', beats: 2 },
  { value: '1/4', label: '1/4', beats: 1 },
  { value: '1/8D', label: '1/8 Dot', beats: 0.75 },
  { value: '1/8', label: '1/8', beats: 0.5 },
  { value: '1/16', label: '1/16', beats: 0.25 },
];

export function divisionToMs(division: DelayDivision, bpm: number): number {
  const safeBpm = Math.max(40, Math.min(240, bpm || 120));
  const match = DELAY_DIVISIONS.find((d) => d.value === division);
  const beats = match ? match.beats : 0.5;
  return Math.max(40, Math.min(1200, Math.round((60000 / safeBpm) * beats)));
}

export function freqToMidi(freq: number, referenceHz = 440): number {
  if (freq <= 0 || !Number.isFinite(freq)) return 0;
  return 69 + 12 * Math.log2(freq / referenceHz);
}

export function midiToFreq(midi: number, referenceHz = 440): number {
  return referenceHz * Math.pow(2, (midi - 69) / 12);
}

export function midiToNoteName(midi: number): string {
  const rounded = Math.round(midi);
  const noteIdx = ((rounded % 12) + 12) % 12;
  const octave = Math.floor(rounded / 12) - 1;
  return `${NOTE_NAMES[noteIdx]}${octave}`;
}

export function getScalePitchClasses(key: NoteName, scale: ScaleType): number[] {
  const root = NOTE_NAMES.indexOf(key);
  const intervals = SCALE_DEFINITIONS[scale].intervals;
  return intervals.map((i) => (root + i) % 12);
}

export function snapMidiToScale(
  midi: number,
  key: NoteName,
  scale: ScaleType
): number {
  const pitchClasses = getScalePitchClasses(key, scale);
  const baseOctave = Math.floor(midi / 12);
  let bestMidi = Math.round(midi);
  let bestDist = Infinity;

  for (let oct = baseOctave - 1; oct <= baseOctave + 1; oct++) {
    for (const pc of pitchClasses) {
      const candidate = oct * 12 + pc;
      const dist = Math.abs(candidate - midi);
      if (dist < bestDist) {
        bestDist = dist;
        bestMidi = candidate;
      }
    }
  }
  return bestMidi;
}

/**
 * Given a target MIDI note and a requested semitone interval (e.g. +4 or -3),
 * optionally snap the harmony note diatonically into the selected musical key/scale.
 */
export function getHarmonyTargetMidi(
  inputMidi: number,
  semitoneOffset: number,
  key: NoteName,
  scale: ScaleType,
  scaleLock: boolean
): number {
  const rawHarmony = inputMidi + semitoneOffset;
  if (!scaleLock || scale === 'chromatic') {
    return rawHarmony;
  }
  return snapMidiToScale(rawHarmony, key, scale);
}

export function dbToGain(db: number): number {
  if (db <= -80) return 0;
  return Math.pow(10, db / 20);
}

export function gainToDb(gain: number): number {
  if (gain <= 0.00001) return -80;
  return Math.max(-80, Math.min(12, 20 * Math.log10(gain)));
}

export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}
