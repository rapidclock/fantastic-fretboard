/**
 * The decades in which a progression was at least twice as common in US hits as, on average, in the others counted.
 * Made by scripts/build-progression-decades.py, which explains the count, its sources and the whole rule.
 */
export const DECADES: Record<string, number[]> = {
  'I-V-vi-IV': [2000],
  'vi-IV-I-V': [2000, 2010],
  'IV-I-V-vi': [2010],
  'I-vi-IV-V': [1950, 1960],
  'I-iii-vi-IV': [2010],
  'i-bVI-bIII-bVII': [2000, 2010],
  'i-bVI-bVII': [1980],
  'i-bVII': [1980],
  '12-bar': [1950, 1960],
};
