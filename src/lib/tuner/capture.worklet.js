/** Hands every sample of the microphone on to the page, without gaps, as one channel. */
const SIZE = 512;

class Capture extends AudioWorkletProcessor {
  block = new Float32Array(SIZE);
  filled = 0;

  process([input]) {
    const length = input[0]?.length ?? 0;
    for (let i = 0; i < length; i++) {
      let x = 0;
      // a guitar may be plugged into either side of a stereo input
      for (const channel of input) x += channel[i];
      this.block[this.filled++] = x;
      if (this.filled < SIZE) continue;
      this.port.postMessage(this.block, [this.block.buffer]);
      this.block = new Float32Array(SIZE);
      this.filled = 0;
    }
    return true;
  }
}
registerProcessor('capture', Capture);
