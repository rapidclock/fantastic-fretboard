/** The trainer's progress as a file to keep. */
import { realWorld, type Saved } from './engine';
import { toText } from './storage';

/** Hands the file to the browser, and says what it is called. */
export function downloadBackup(state: Saved, day = realWorld.day()): string {
  const file = new Blob([toText(state)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = `fretboard-trainer-${day}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000); // an iPhone asks before it downloads
  return a.download;
}
