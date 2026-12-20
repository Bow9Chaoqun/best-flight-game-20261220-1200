// Aurora Thermal — every sound is synthesised with WebAudio, no assets.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.windGain = null;
    this.windFilter = null;
    this.padTimer = 0;
    this.varioTimer = 0;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.85;
    this.master.connect(this.ctx.destination);
    this.startWind();
    this.startPad();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.85;
    return this.muted;
  }

  startWind() {
    const ctx = this.ctx;
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.03 * white) / 1.03;
      data[i] = last * 3.2;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = "bandpass";
    this.windFilter.frequency.value = 520;
    this.windFilter.Q.value = 0.55;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.0;
    src.connect(this.windFilter).connect(this.windGain).connect(this.master);
    src.start();
  }

  startPad() {
    const chords = [[220, 261.63, 329.63], [174.61, 220, 261.63],
      [196, 246.94, 293.66], [164.81, 196, 246.94]];
    let step = 0;
    const play = () => {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      for (const freq of chords[step % chords.length]) {
        const osc = this.ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.value = freq;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.028, t + 2.4);
        g.gain.linearRampToValueAtTime(0, t + 7.6);
        osc.connect(g).connect(this.master);
        osc.start(t);
        osc.stop(t + 7.8);
      }
      step++;
      this.padTimer = setTimeout(play, 7200);
    };
    play();
  }

  setWind(speedKmh, flying) {
    if (!this.ctx || !this.windGain) return;
    const t = this.ctx.currentTime;
    const level = flying ? Math.min(0.34, 0.03 + (speedKmh / 190) ** 2 * 0.3) : 0.012;
    this.windGain.gain.setTargetAtTime(level, t, 0.25);
    this.windFilter.frequency.setTargetAtTime(340 + speedKmh * 4.4, t, 0.3);
  }

  tone(freq, dur = 0.16, type = "sine", vol = 0.16, when = 0, slideTo = null) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  noiseBurst(dur = 0.08, vol = 0.2, freq = 2400) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(filter).connect(g).connect(this.master);
    src.start();
  }

  click() { this.tone(880, 0.07, "triangle", 0.1); }
  shutter() { this.noiseBurst(0.05, 0.24, 3200); this.tone(1560, 0.09, "square", 0.05, 0.03); }
  photoGood(perfect) {
    const notes = perfect ? [784, 988, 1175, 1568] : [659, 880, 1047];
    notes.forEach((n, i) => this.tone(n, 0.34, "sine", 0.15, i * 0.09));
  }
  thermalTick(lift) {
    this.tone(620 + lift * 95, 0.09, "sine", 0.07);
  }
  stall() { this.tone(392, 0.22, "square", 0.07); this.tone(392, 0.22, "square", 0.07, 0.28); }
  scrape() { this.noiseBurst(0.4, 0.3, 300); this.tone(90, 0.45, "sawtooth", 0.14, 0, 48); }
  touchdown(soft) {
    this.noiseBurst(soft ? 0.35 : 0.7, soft ? 0.16 : 0.34, 220);
    this.tone(soft ? 523 : 220, 0.5, "triangle", 0.14, 0.08);
    if (soft) [659, 784, 1047].forEach((n, i) => this.tone(n, 0.5, "sine", 0.13, 0.2 + i * 0.13));
  }
  countBeep(final) { this.tone(final ? 1175 : 740, final ? 0.4 : 0.14, "sine", 0.13); }
}
