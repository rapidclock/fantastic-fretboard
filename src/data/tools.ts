/** Every tool on the site. The Tools menu, the Tools page, the home page and the footer read this list. */
export interface Tool {
  slug: string;
  name: string;
  summary: string;
  action: string;
  /** Shown under the summary, for a tool that not everyone can use yet. */
  note?: string;
}

export const tools: Tool[] = [
  {
    slug: 'guitar-fretboard',
    name: 'Guitar Fretboard',
    summary: 'All six strings and twelve frets in standard tuning. Press any note to hear it, and turn sharps and flats on when you want them.',
    action: 'Open the fretboard',
  },
  {
    slug: 'fretboard-trainer',
    name: 'Fretboard Trainer',
    summary: 'A few new spots a day, brought back over the following weeks until you can name each one in under three seconds. It asks, you answer, and it keeps track.',
    action: 'Start the trainer',
    note: 'In limited release, for approved Google accounts.',
  },
];
