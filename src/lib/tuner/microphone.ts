import capture from './capture.worklet.js?url&no-inline';

/** Seconds without any sound data before the microphone counts as gone. */
const GONE = 3;

/**
 * Turns the microphone on and passes on every sample, until `off` is aborted.
 * Aborting works at any moment, also while the browser still asks. Call this
 * straight from a press, or the browser may not let the sound run. `onEnd` is
 * called when the browser or the device turns it off, not for our own stop.
 */
export async function openMicrophone(off: AbortSignal, onSound: (samples: Float32Array, rate: number) => void, onEnd: () => void): Promise<void> {
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (session) session.type = 'play-and-record';
  const context = new AudioContext();
  let stream: MediaStream | null = null;
  let watch: ReturnType<typeof setInterval> | undefined;
  let stopped = false;
  const stop = () => {
    stopped = true;
    clearInterval(watch);
    for (const track of stream?.getTracks() ?? []) track.stop();
    if (context.state !== 'closed') void context.close().catch(() => {});
    if (session) session.type = 'auto';
  };
  off.addEventListener('abort', stop);
  // what a call needs would bend the pitch or cut a quiet string off
  const asked = navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }).then((granted) => {
    stream = granted;
    // the answer can come after everything was called off
    if (stopped) stop();
    return granted;
  });
  asked.catch(() => {}); // dealt with below, but a refusal can come before that
  try {
    await context.audioWorklet.addModule(capture);
    const granted = await asked;
    if (stopped) return;
    const node = new AudioWorkletNode(context, 'capture');
    let quiet = 0;
    const end = () => {
      if (stopped) return;
      stop();
      onEnd();
    };
    node.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
      if (stopped) return;
      quiet = 0;
      onSound(data, context.sampleRate);
    };
    for (const track of granted.getTracks()) track.addEventListener('ended', end);
    context.createMediaStreamSource(granted).connect(node);
    node.connect(context.destination); // it plays nothing, but some browsers only run what leads somewhere
    if (context.state !== 'running') void context.resume().catch(() => {});
    // a phone call, for one, takes the sound away without a word
    watch = setInterval(() => ++quiet > GONE && end(), 1000);
  } catch (e) {
    if (stopped) return;
    stop();
    throw e;
  }
}
