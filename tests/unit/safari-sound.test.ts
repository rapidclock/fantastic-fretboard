import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Just enough of a browser to watch when the sound is on its way and when it sleeps. */
function pretend() {
  const node = () => ({ connect: (to: unknown) => to, disconnect() {} });
  const value = () => ({ value: 0, setValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} });
  const page = { hidden: false, listener: () => {} };
  const started: string[] = [];
  let element: Element;
  let context: Context;
  class Element {
    paused = true;
    srcObject: unknown;
    constructor() {
      element = this;
    }
    onpause = () => {};
    addEventListener(_: string, listener: () => void) {
      this.onpause = listener;
    }
    /** How long it takes until it says that it plays. */
    slow = 0;
    async play() {
      this.paused = false;
      if (this.slow) await new Promise((done) => setTimeout(done, this.slow));
    }
    pause() {
      this.paused = true;
    }
  }
  class Context {
    state = 'running';
    sampleRate = 8000;
    destination = node();
    from = Date.now();
    at = 0;
    constructor() {
      context = this;
    }
    get currentTime() {
      return this.at + (this.state === 'running' ? (Date.now() - this.from) / 1000 : 0);
    }
    stop(state: string) {
      this.at = this.currentTime;
      this.state = state;
    }
    async suspend() {
      this.stop('suspended');
    }
    async resume() {
      if (this.state === 'running') return;
      this.from = Date.now();
      this.state = 'running';
    }
    createConstantSource = () => ({ ...node(), offset: value(), start() {}, stop() {} });
    createGain = () => ({ ...node(), gain: value() });
    createDynamicsCompressor = () => ({ ...node(), threshold: value(), ratio: value(), attack: value(), release: value() });
    createMediaStreamDestination = () => ({ ...node(), stream: {} });
    createBuffer = (_: number, length: number, rate: number) => ({ duration: length / rate, copyToChannel() {} });
    createBufferSource = () => ({ ...node(), playbackRate: value(), stop() {}, start: () => started.push(`${context.state} ${element.paused ? 'paused' : 'playing'}`) });
  }
  vi.stubGlobal('navigator', { vendor: 'Apple Computer, Inc.' });
  vi.stubGlobal('Audio', Element);
  vi.stubGlobal('AudioContext', Context);
  vi.stubGlobal('document', {
    get hidden() {
      return page.hidden;
    },
    addEventListener: (_: string, listener: () => void) => (page.listener = listener),
  });
  return {
    started,
    state: () => `${context.state} ${element.paused ? 'paused' : 'playing'}`,
    slow: (ms: number) => (element.slow = ms),
    interrupt: () => context.stop('interrupted'),
    pullOut: () => {
      element.pause();
      element.onpause();
    },
    show: (shown: boolean) => {
      page.hidden = !shown;
      page.listener();
    },
  };
}

describe('sound in Safari', () => {
  let browser: ReturnType<typeof pretend>;
  let audio: typeof import('../../src/lib/audio');
  /** One note, and the moment that it waits for the audio element. */
  const pluck = async () => {
    const played = audio.play(0, 0, 'clean');
    await vi.advanceTimersByTimeAsync(200);
    await played;
  };
  beforeEach(async () => {
    vi.useFakeTimers();
    browser = pretend();
    vi.resetModules();
    audio = await import('../../src/lib/audio');
    audio.wakeAudio();
    await pluck();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('waits a moment for the audio element: it says that it plays before any sound comes through', async () => {
    await vi.advanceTimersByTimeAsync(31_000);
    void audio.play(0, 0, 'clean');
    await vi.advanceTimersByTimeAsync(140);
    expect(browser.state()).toBe('running playing');
    expect(browser.started).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(20);
    expect(browser.started).toHaveLength(2);
  });

  it('waits that moment too when the audio element takes long to play', async () => {
    await vi.advanceTimersByTimeAsync(31_000);
    browser.slow(350);
    void audio.play(0, 0, 'clean');
    await vi.advanceTimersByTimeAsync(490);
    expect(browser.started).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(20);
    expect(browser.started).toHaveLength(2);
  });

  it('stops the audio element after half a minute without a note', async () => {
    expect(browser.started).toEqual(['running playing']);
    await vi.advanceTimersByTimeAsync(29_000);
    expect(browser.state()).toBe('running playing');
    await vi.advanceTimersByTimeAsync(2_000);
    expect(browser.state()).toBe('running paused');
  });

  it('lets the last note ring in a hidden page, and then sleeps until the page is back', async () => {
    browser.show(false);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(browser.state()).toBe('running playing');
    await vi.advanceTimersByTimeAsync(2_000);
    expect(browser.state()).toBe('suspended paused');
    browser.show(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(browser.state()).toBe('running paused');
    await pluck();
    expect(browser.started).toEqual(['running playing', 'running playing']);
  });

  it('plays a note that a hidden page asks for by itself', async () => {
    browser.show(false);
    await vi.advanceTimersByTimeAsync(3_000);
    await pluck();
    expect(browser.started).toEqual(['running playing', 'running playing']);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(browser.state()).toBe('suspended paused');
  });

  it('keeps going in a hidden page for as long as the metronome plays', async () => {
    const cut = vi.fn();
    audio.keepAwake(cut);
    browser.show(false);
    await vi.advanceTimersByTimeAsync(600_000);
    expect(browser.state()).toBe('running playing');
    browser.pullOut(); // the browser may pause the element of a hidden page: it goes on
    await vi.advanceTimersByTimeAsync(500);
    expect(browser.state()).toBe('running playing');
    browser.pullOut(); // and may do so again right after
    await vi.advanceTimersByTimeAsync(60);
    browser.pullOut();
    await vi.advanceTimersByTimeAsync(500);
    expect(browser.state()).toBe('running playing');
    expect(cut).not.toHaveBeenCalled();
    audio.keepAwake(null);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(browser.state()).toBe('suspended paused');
  });

  it('tells the metronome when the browser stops the sound in front of someone, for example without headphones', () => {
    const cut = vi.fn();
    audio.keepAwake(cut);
    browser.pullOut();
    expect(cut).toHaveBeenCalledOnce();
    audio.keepAwake(null);
    browser.pullOut();
    expect(cut).toHaveBeenCalledOnce();
  });

  it('stops the audio element when a phone cuts a note short', async () => {
    browser.interrupt();
    browser.show(false);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(browser.state()).toBe('suspended paused');
  });

  it('does not keep the audio element going with the sound off', async () => {
    await vi.advanceTimersByTimeAsync(31_000);
    audio.wakeAudio();
    await audio.play(0, 0, 'off');
    expect(browser.state()).toBe('running paused');
    expect(browser.started).toHaveLength(1);
  });
});
