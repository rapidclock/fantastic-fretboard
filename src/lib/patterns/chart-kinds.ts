/** What the Chord Chart shows, in its order. Each has a moveable shape with the root on the low E, A and D string. */
export const CHART: readonly { title: string; ids: readonly string[] }[] = [
  { title: 'Major', ids: ['maj', '6', 'maj7', 'add9', 'maj9'] },
  { title: 'Minor', ids: ['m', 'm6', 'm7', 'm9', 'mmaj7'] },
  { title: 'Dominant', ids: ['7', '9', '7b5', '7b9', '7s9'] },
  { title: 'Diminished', ids: ['dim', 'dim7', 'm7b5'] },
  { title: 'Augmented', ids: ['aug', '7s5', 'maj7s5'] },
  { title: 'Suspended and power', ids: ['sus2', 'sus4', '7sus4', '5'] },
];
export const CHART_IDS = CHART.flatMap((g) => g.ids);
