/** What is saved about Ear Training. It stands by itself, because the Trainer saves it together with its own progress. */
export type SkillId = 'intervals' | 'chords' | 'progressions' | 'scales' | 'play';

/** What is remembered about one sound. */
export interface Sound {
  /** Level: 0 is still in its first day, LOCKED and up is locked in. */
  lv: number;
  /** Times asked, times right. */
  n: number;
  k: number;
  /** Day it was first met. */
  born: string;
  /** Day the count below belongs to, and the right answers still needed on it. */
  d: string;
  need: number;
  /** 1 if it was missed on day `d`, or before and hasn't been made good since. */
  miss: number;
  /** Day it comes back. */
  due: string;
  /** When it last changed. */
  u: number;
  /** 1 if they already knew it. */
  kn?: number;
  /** Missed in Practice on this day, when it wasn't due: Learn asks for it on the next one. */
  late?: string;
}
/** What is saved about one exercise. */
export interface SkillProgress {
  /** When it was last erased. */
  rs: number;
  it: Record<string, Sound>;
  /** New ones a day. */
  set: { per: number; u: number };
  /** More that were asked for today. */
  x: { d: string; n: number } | null;
}
export type EarProgress = Record<SkillId, SkillProgress>;

/** All there is to learn, in the order to meet it. */
export const SOUNDS: Record<SkillId, readonly string[]> = {
  intervals: ['M2', 'P5', 'P8', 'M3', 'P4', 'm3', 'm2', 'M6', 'M7', 'TT', 'm7', 'm6'],
  chords: ['maj', 'm', '5', '7', 'm7', 'maj7', 'sus4', 'sus2', 'dim', 'aug', 'm7b5', 'dim7'],
  progressions: ['IV', 'V', 'vi', 'ii', 'iii', 'bVII', 'bVI', 'bIII', 'iv', 'v'],
  scales: ['major', 'minor', 'minor-pentatonic', 'major-pentatonic', 'minor-blues', 'mixolydian', 'dorian', 'harmonic-minor', 'lydian', 'phrygian', 'melodic-minor', 'locrian'],
  play: [1, 2, 3, 4, 5, 6].flatMap((count) => [`near-${count}`, `far-${count}`]),
};
export const SKILL_IDS = Object.keys(SOUNDS) as SkillId[];
/** How many new ones a day there can be. */
export const PER_DAY = [1, 2, 3];

const freshSkill = (): SkillProgress => ({ rs: 0, it: {}, set: { per: 1, u: 0 }, x: null });
export const eachSkill = <T>(make: (id: SkillId) => T): Record<SkillId, T> => Object.fromEntries(SKILL_IDS.map((id) => [id, make(id)])) as Record<SkillId, T>;
export const freshEar = (): EarProgress => eachSkill(freshSkill);
