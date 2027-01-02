/**
 * Every page of the site, by section. The menus in the top bar, the lists of
 * pages, the footer, the sitemap and the padlocks all read this. A section
 * without pages doesn't show anywhere.
 */
export interface SitePage {
  slug: string;
  name: string;
  summary: string;
  /** Only for approved people who sign in. The page itself has to use LockedPage. */
  locked?: boolean;
}
export interface Section {
  id: string;
  name: string;
  /** The last line of its menu, which leads to the page with all of them. */
  all: string;
  pages: readonly SitePage[];
}

export const tools: readonly SitePage[] = [
  {
    slug: 'guitar-fretboard',
    name: 'Guitar Fretboard',
    summary: 'All six strings and twelve frets in standard tuning. Press any note to hear it, and turn sharps and flats on when you want them.',
  },
  {
    slug: 'interval-map',
    name: 'Interval Map',
    summary: 'Pick a root and every note on the neck takes the color of its interval to it. Press any two notes to hear and name the interval between them.',
    locked: true,
  },
  {
    slug: 'chord-lookup',
    name: 'Chord Lookup',
    summary: 'Every common chord in every key, with the shapes that play it. Or put your fingers down first and find out what the chord is called.',
    locked: true,
  },
  {
    slug: 'fretboard-trainer',
    name: 'Fretboard Trainer',
    summary: 'Learn every note on the neck, or where each interval lies, a few at a time. It asks, you answer, and it brings each one back over the following weeks.',
    locked: true,
  },
  {
    slug: 'ear-training',
    name: 'Ear Training',
    summary: 'Know intervals, chord types, progressions and scales when you hear them, and find the notes you hear on the neck. A few at a time, and each one comes back on later days.',
    locked: true,
  },
  {
    slug: 'jam-mode',
    name: 'Jam Mode',
    summary: 'Drums, bass and guitar loop any chords in any key, and the neck shows the notes of each one and where they move next. Pick a progression or put your own together.',
    locked: true,
  },
  {
    slug: 'strobe-tuner',
    name: 'Strobe Tuner',
    summary: 'Play any note and the strobe shows how sharp or flat it is. Or pick a tuning, such as Drop D, and go string by string.',
    locked: true,
  },
  {
    slug: 'metronome',
    name: 'Metronome',
    summary: 'From 10 to 500 beats a minute, in every common time signature, with subdivisions, swing, drum grooves, claves and polyrhythms.',
    locked: true,
  },
];
export const theory: readonly SitePage[] = [
  {
    slug: 'intervals',
    name: 'Intervals',
    summary: 'The distance from one note to another: what each is called and why, how it sounds, a tune to know it by, and its shapes on the neck.',
    locked: true,
  },
  {
    slug: 'circle-of-fifths',
    name: 'Circle of Fifths',
    summary: 'Press any key to see its notes, its chords and its relative minor around the circle.',
    locked: true,
  },
  {
    slug: 'harmonizer',
    name: 'Harmonizer',
    summary: 'Put in the chords you know, or the notes of your tune, and see where the song can go next and how to play it.',
    locked: true,
  },
  {
    slug: 'scales',
    name: 'Scales',
    summary: '42 scales, from the modes and pentatonics to three symmetrical ones: the pattern on both sides of the root, in any key, with the chords that belong to each scale.',
    locked: true,
  },
  {
    slug: 'arpeggios',
    name: 'Arpeggios',
    summary: 'Ten arpeggios from a root on the low E, A or D string, as a pattern you can move or in any key.',
    locked: true,
  },
  {
    slug: 'chord-chart',
    name: 'Chord Chart',
    summary: 'The moveable shapes of every basic chord side by side, by the string that has the root.',
    locked: true,
  },
  {
    slug: 'chord-progressions',
    name: 'Chord Progressions',
    summary: 'Progressions for every kind of song, in any key, with songs that use them, others that go well with them, and ones to try instead.',
    locked: true,
  },
];

export const sections: readonly Section[] = [
  { id: 'theory', name: 'Theory', all: 'All theory', pages: theory },
  { id: 'tools', name: 'Tools', all: 'All tools', pages: tools },
].filter((s) => s.pages.length);

export function pageOf(section: readonly SitePage[], slug: string): SitePage {
  const page = section.find((p) => p.slug === slug);
  if (!page) throw new Error(`No page ${slug}`);
  return page;
}
