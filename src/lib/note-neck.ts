/** A neck whose notes can be pressed and heard, used by Guitar Fretboard. */
import { play, preload, wakeAudio } from './audio';
import { noteMarks } from './neck';
import { mountNeck, type NeckContent } from './neck-view';
import { flatName, isNatural, pitchClassAt, placeName, sharpName } from './theory';

export interface NoteNeckState {
  sharps: boolean;
  flats: boolean;
}

export function mountNoteNeck(svg: SVGSVGElement, readout: HTMLElement | null) {
  const state: NoteNeckState = { sharps: false, flats: false };
  let on: { s: number; f: number } | null = null;

  const content = (): NeckContent => ({ marks: noteMarks(state.sharps, state.flats), press: 'marks' });
  const light = () => {
    svg.querySelector('.is-on')?.classList.remove('is-on');
    if (on) svg.querySelector(`.nk-mark[data-s="${on.s}"][data-f="${on.f}"]`)?.classList.add('is-on');
  };

  function press(s: number, f: number) {
    wakeAudio();
    void play(s, f);
    view.swing(s, f);
    on = { s, f };
    light();
    say();
  }
  /** Writes the note that was pressed last, by the name that the neck shows now. */
  const idle = readout?.textContent ?? '';
  function say() {
    if (!readout) return;
    if (!on) return void (readout.textContent = idle);
    const pc = pitchClassAt(on.s, on.f);
    const name = isNatural(pc) ? sharpName(pc) : state.sharps && state.flats ? `${sharpName(pc)} or ${flatName(pc)}` : state.sharps ? sharpName(pc) : flatName(pc);
    const place = placeName(on.s, on.f);
    readout.replaceChildren(Object.assign(document.createElement('strong'), { textContent: name }), ` ${place[0].toUpperCase()}${place.slice(1)}.`);
  }
  const view = mountNeck(svg, content(), {
    onPress: press,
    onReach: preload,
    onDraw: light,
    tallLength: () => Math.max(560, Math.min(760, innerHeight - (svg.getBoundingClientRect().top + scrollY) - (readout?.offsetHeight ?? 0) - 6)),
  });

  return {
    set(next: Partial<NoteNeckState>) {
      Object.assign(state, next);
      view.show(content());
      if (!on || isNatural(pitchClassAt(on.s, on.f))) return;
      if (!state.sharps && !state.flats) on = null;
      say();
    },
  };
}
