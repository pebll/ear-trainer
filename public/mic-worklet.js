// Collects four 128-sample blocks and sends 512 samples to the main thread,
// with the context time of the first sample.
class Collector extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Float32Array(512);
    this.n = 0;
    this.start = 0;
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    if (this.n === 0) this.start = currentTime;
    this.buf.set(ch, this.n);
    this.n += ch.length;
    if (this.n >= 512) {
      this.port.postMessage({ samples: this.buf, time: this.start }, [this.buf.buffer]);
      this.buf = new Float32Array(512);
      this.n = 0;
    }
    return true;
  }
}
registerProcessor('nachklang-collector', Collector);
