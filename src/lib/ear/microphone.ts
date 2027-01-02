/**
 * Hears their own guitar. It goes by the Trainer's rule: the microphone is on
 * only while a question waits for a note, and never while the page plays or
 * nobody sees it. Once they have turned it on, it comes back by itself with
 * every question that can use it.
 */
import { silence, wakeAudio } from '../audio';
import { listen, type Heard, type Listener } from '../trainer/pitch';
import { rememberMicrophone, wantsMicrophone } from '../trainer/storage';

export interface Ear {
  /** The page plays something, or is about to. */
  plays(): boolean;
  /** The note that they probably played last, and that may ring on. Null while no note is waited for. */
  rings(): number | null;
  /** True once the note has been dealt with. `early`: it may have been meant for something before. */
  heard(note: Heard, early: boolean): boolean;
  /** `own` is for words that answer a press on one of the microphone's buttons. */
  say(what: 'later' | 'turning-on' | 'on' | 'off' | 'refused' | 'busy' | 'turned-off', own: boolean): void;
  /** The buttons have to change. */
  changed(): void;
}
const soundSession = (type: 'playback' | 'play-and-record'): void => {
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (session) session.type = type;
};

export class Microphone {
  /** They turned it on, so it comes back by itself. */
  wanted = false;
  private listener: Listener | null = null;
  private asking = false;
  private since = 0;
  /** Counts requests, so that one answered too late is turned off again. */
  private request = 0;
  /** They have just asked for it, and wait for an answer. */
  private pressed = false;
  /** Times in a row that it couldn't be turned on. */
  private failures = 0;

  constructor(private readonly place: string, private readonly ear: Ear) {
    // On a new visit it comes back only where the browser has the permission on record: a page shouldn't open with a question.
    if (!wantsMicrophone(place)) return;
    void navigator.permissions
      ?.query({ name: 'microphone' as PermissionName })
      .then(({ state }) => {
        if (state !== 'granted' || !wantsMicrophone(place)) return;
        this.wanted = true;
        this.ear.changed();
        this.back();
      })
      .catch(() => {}); // a browser that can't say
  }
  get isOn(): boolean {
    return !!this.listener;
  }
  /** Whether there is one to offer, and the browser isn't asking about it right now. */
  get canHear(): boolean {
    return !this.asking && !!navigator.mediaDevices?.getUserMedia;
  }
  private want(on: boolean): void {
    this.wanted = on;
    rememberMicrophone(this.place, on);
  }
  /** The button. Call it from a press. */
  start(): void {
    this.want(true);
    this.pressed = true;
    if (!this.ear.plays()) return void this.open();
    // back() is called when that is over
    this.ear.say('later', true);
    this.ear.changed();
  }
  /** The other button. */
  stop(): void {
    this.want(false);
    this.pressed = false;
    this.rest();
    this.ear.say('off', true);
    this.ear.changed();
  }
  /** A moment in which it can come back, once nothing sounds any more. */
  back(): void {
    if (this.wanted) void this.open();
  }
  private async open(): Promise<void> {
    if (this.listener || this.asking || document.hidden || this.ear.plays() || this.ear.rings() === null) return;
    const own = this.pressed;
    this.pressed = false;
    const context = wakeAudio();
    const mine = ++this.request;
    this.asking = true;
    // when it comes back by itself, that is only worth a word if it takes long
    if (own) this.ear.say('turning-on', own);
    else setTimeout(() => mine === this.request && this.asking && this.ear.say('turning-on', own), 300);
    this.ear.changed();
    try {
      if (!context) throw new Error('no audio');
      silence(); // or it would hear the page's own guitar
      soundSession('play-and-record');
      const turnedOff = () => {
        // by the browser or the device
        if (mine !== this.request) return;
        this.want(false);
        this.rest();
        this.ear.say('turned-off', true);
        this.ear.changed();
      };
      const listener = await listen(context, this.heard, turnedOff, this.ear.rings()!);
      // the browser's question can stay open for a while: they may have stopped or moved on since
      if (mine !== this.request) return listener.stop();
      this.asking = false;
      this.listener = listener;
      this.failures = 0;
      this.since = performance.now();
      this.ear.say('on', own);
    } catch (e) {
      if (mine !== this.request) return;
      this.asking = false;
      soundSession('playback');
      const isRefused = e instanceof DOMException && e.name === 'NotAllowedError';
      if (isRefused || ++this.failures > 1) this.want(false); // one that was only busy is tried again at the next question
      this.ear.say(isRefused ? 'refused' : 'busy', true);
    }
    this.ear.changed();
  }
  /** Turns it off for now, and calls off a request that hasn't been answered yet. */
  rest(): void {
    this.request++;
    if (!this.listener && !this.asking) return;
    this.listener?.stop();
    this.listener = null;
    this.asking = false;
    soundSession('playback');
    this.ear.changed();
  }
  private heard = (note: Heard): boolean => {
    if (this.ear.rings() === null || !this.ear.heard(note, performance.now() - this.since <= 500)) return false;
    if (this.ear.rings() === null) this.rest();
    else this.listener?.over(note.midi); // whichever it was, it may ring on under the next one
    return true;
  };
}
