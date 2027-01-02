/** The neck, and what someone plays on it: lead or rhythm, and where. */
import { play, wakeAudio } from '../audio';
import type { Position } from '../progressions/voicings';
import { isTall } from '../screen';
import { $ } from './dom';
import type { JamPage } from './page';
import { fretsFor, saidOf, sceneFor } from './scene';
import type { LeadPlace, Role } from './settings';
import { Stage } from './stage';

export class NeckPart {
  private readonly neck = $('neck') as unknown as SVGSVGElement;
  private readonly view = $('view');
  readonly stage: Stage;

  constructor(private readonly page: JamPage) {
    this.stage = new Stage(this.neck, (string, fret) => {
      wakeAudio();
      void play(string, fret);
    });
    this.view.addEventListener('change', (e) => {
      const { name, value } = e.target as HTMLInputElement;
      const { s } = page;
      page.arrive();
      if (name === 'role') s.role = value as Role;
      else if (s.role === 'rhythm') s.rhythm = value as Position;
      else if (isTall()) s.lead.tall = value as Position;
      else s.lead.wide = value as LeadPlace;
      page.refresh();
    });
  }

  show(): void {
    const { jam, band, root } = this.page;
    const { editing, tiles, at, s } = jam;
    root.dataset.role = s.role;
    const tall = isTall();
    const place = s.role === 'rhythm' ? s.rhythm : tall ? s.lead.tall : s.lead.wide;
    for (const el of this.view.querySelectorAll<HTMLInputElement>('[type="radio"]')) el.checked = el.value === (el.name === 'role' ? s.role : place);
    if (editing) return;
    const now: (typeof tiles)[number] | undefined = tiles[at];
    this.stage.show(sceneFor(jam, now, tall), band.playing && now ? sceneFor(jam, jam.nextOf(at), tall) : null, fretsFor(jam, tall));
    this.neck.setAttribute('aria-label', saidOf(now));
  }
}
