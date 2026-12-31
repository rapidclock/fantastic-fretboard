import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Just enough of a browser to watch when notes start and when the sound sleeps. */
function pretend() {
  const node = () => ({ connect: (to: unknown) => to, disconnect() {} });
  const value = () => ({ value: 0, setValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} });
  const page = { hidden: false, listener: () => {} };
  const started: string[] = [];
  let context: Context;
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
    falling = false;
    stop(state: string) {
      this.falling = false;
      this.at = this.currentTime;
      this.state = state;
    }
    /** Goes on saying that it runs until the speakers have stopped, and does one thing after the other. */
    async suspend() {
      this.falling = true;
      this.stopping = new Promise((done) => setTimeout(done, 30)).then(() => this.stop('suspended'));
      await this.stopping;
    }
    stopping = Promise.resolve();
    /** How long it takes until it runs. */
    slow = 0;
    async resume() {
      await this.stopping;
      if (this.state === 'running') return;
      if (this.slow) await new Promise((done) => setTimeout(done, this.slow));
      this.from = Date.now();
      this.state = 'running';
    }
    createConstantSource = () => ({ ...node(), offset: value(), start() {}, stop() {} });
    createGain = () => ({ ...node(), gain: value() });
    createDynamicsCompressor = () => ({ ...node(), threshold: value(), ratio: value(), attack: value(), release: value() });
    createBuffer = (_: number, length: number, rate: number) => ({ duration: length / rate, copyToChannel() {} });
    createBufferSource = () => ({ ...node(), playbackRate: value(), stop() {}, start: () => started.push(context.state) });
  }
  vi.stubGlobal('navigator', { vendor: 'Apple Computer, Inc.' });
  vi.stubGlobal('AudioContext', Context);
  vi.stubGlobal('document', {
    get hidden() {
      return page.hidden;
    },
    addEventListener: (_: string, listener: () => void) => (page.listener = listener),
  });
  return {
    started,
    state: () => context.state,
    falling: () => context.falling,
    slow: (ms: number) => (context.slow = ms),
    interrupt: () => context.stop('interrupted'),
    show: (shown: boolean) => {
      page.hidden = !shown;
      page.listener();
    },
  };
}

describe('sound in Safari', () => {
  let browser: ReturnType<typeof pretend>;
  let audio: typeof import('../../src/lib/audio');
  const pluck = () => audio.play(0, 0, 'clean');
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

  it('waits with a note until the sound runs, but not for long', async () => {
    browser.interrupt();
    browser.slow(200);
    void pluck();
    await vi.advanceTimersByTimeAsync(190);
    expect(browser.started).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(20);
    expect(browser.started).toEqual(['running', 'running']);
    browser.interrupt();
    browser.slow(5_000);
    void pluck();
    await vi.advanceTimersByTimeAsync(410);
    expect(browser.started).toHaveLength(3);
  });

  it('stays awake while the page can be seen', async () => {
    await vi.advanceTimersByTimeAsync(600_000);
    expect(browser.state()).toBe('running');
  });

  it('lets the last note ring in a hidden page, and then sleeps until the page is back', async () => {
    browser.show(false);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(browser.state()).toBe('running');
    await vi.advanceTimersByTimeAsync(2_000);
    expect(browser.state()).toBe('suspended');
    browser.show(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(browser.state()).toBe('running');
    await pluck();
    expect(browser.started).toEqual(['running', 'running']);
  });

  it('wakes up when the page is back just as it falls asleep', async () => {
    browser.show(false);
    while (browser.state() === 'running' && !browser.falling()) await vi.advanceTimersByTimeAsync(5);
    expect(browser.state()).toBe('running');
    browser.show(true);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(browser.state()).toBe('running');
  });

  it('plays a note that a hidden page asks for by itself', async () => {
    browser.show(false);
    await vi.advanceTimersByTimeAsync(3_000);
    await pluck();
    expect(browser.started).toEqual(['running', 'running']);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(browser.state()).toBe('suspended');
  });

  it('keeps going in a hidden page for as long as the metronome plays', async () => {
    audio.keepAwake(true);
    browser.show(false);
    await vi.advanceTimersByTimeAsync(600_000);
    expect(browser.state()).toBe('running');
    audio.keepAwake(false);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(browser.state()).toBe('suspended');
  });

  it('sleeps in a hidden page when a phone has cut a note short', async () => {
    browser.interrupt();
    browser.show(false);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(browser.state()).toBe('suspended');
  });
});
