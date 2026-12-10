// Injected before the app loads: replaces the microphone with sampled guitar notes
// that the test "plays". The app's own audio does not reach this fake mic.
(() => {
  const NAMES = ['C', 'Cs', 'D', 'Ds', 'E', 'F', 'Fs', 'G', 'Gs', 'A', 'As', 'B'];
  let fake = null;
  const make = () => {
    if (fake) return fake;
    const ctx = new AudioContext();
    const dest = ctx.createMediaStreamDestination();
    const cache = new Map();
    const load = (midi) => {
      const m = midi > 74 ? 74 : midi;
      const key = m;
      if (!cache.has(key)) {
        const f = `/samples/guitar/${NAMES[m % 12]}${Math.floor(m / 12) - 1}.mp3`;
        cache.set(key, fetch(f).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b)));
      }
      return cache.get(key).then((buf) => ({ buf, rate: 2 ** ((midi - m) / 12) }));
    };
    let last = null;
    fake = {
      ctx,
      dest,
      async play(midis, gapMs = 600) {
        if (ctx.state !== 'running') await ctx.resume();
        const bufs = await Promise.all(midis.map(load));
        let t = ctx.currentTime + 0.05;
        for (const { buf, rate } of bufs) {
          if (last) {
            last.gain.setValueAtTime(last.gain.value, t);
            last.gain.linearRampToValueAtTime(0, t + 0.03); // the player damps the string
          }
          const src = ctx.createBufferSource();
          src.buffer = buf;
          src.playbackRate.value = rate;
          const g = ctx.createGain();
          g.gain.value = 0.6;
          src.connect(g).connect(dest);
          src.start(t);
          last = { gain: g.gain };
          t += gapMs / 1000;
        }
        await new Promise((r) => setTimeout(r, (t - ctx.currentTime) * 1000 + 300));
      },
    };
    window.__fake = fake;
    return fake;
  };
  window.__makeFake = make;
  navigator.mediaDevices.getUserMedia = async () => make().dest.stream;
  navigator.mediaDevices.enumerateDevices = async () => [{ kind: 'audioinput', deviceId: 'fake', label: 'Fake guitar mic', groupId: 'x', toJSON() {} }];
})();
