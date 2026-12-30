/**
 * Procedural Web Audio API sound engine for ARCANUM.
 * Generates low atmospheric chamber drone, soft stone wind, organic candle crackles,
 * parchment hover rustle, card riffle/shuffle foley, Tibetan singing bowl chime,
 * and deep resonant reveal chord — with zero external audio asset dependencies.
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private muted = false;
  private initialized = false;
  private crackleTimer: number | null = null;

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.75;
    this.masterGain.connect(this.ctx.destination);

    this.ambientGain = this.ctx.createGain();
    this.ambientGain.gain.setValueAtTime(0.0001, this.ctx.currentTime);
    this.ambientGain.gain.exponentialRampToValueAtTime(0.28, this.ctx.currentTime + 2.8);
    this.ambientGain.connect(this.masterGain);

    this.startChamberDrone();
    this.startSoftWind();
    this.startCandleCrackles();

    this.initialized = true;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.75, now, 0.08);
    }
    return this.muted;
  }

  private startChamberDrone(): void {
    if (!this.ctx || !this.ambientGain) return;
    // Deep solemn D1 + A1 harmonic drone through a dark lowpass filter
    const freqs = [55.0, 82.41, 110.0];
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 190;
    filter.Q.value = 1.2;
    filter.connect(this.ambientGain);

    freqs.forEach((f, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.value = f;
      gain.gain.value = idx === 0 ? 0.24 : idx === 1 ? 0.1 : 0.05;

      // Subtle slow breathing LFO
      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      lfo.frequency.value = 0.07 + idx * 0.03;
      lfoGain.gain.value = 0.025;
      lfo.connect(lfoGain);
      lfoGain.connect(gain.gain);
      lfo.start();

      osc.connect(gain);
      gain.connect(filter);
      osc.start();
    });
  }

  private startSoftWind(): void {
    if (!this.ctx || !this.ambientGain) return;
    const bufferSize = this.ctx.sampleRate * 3;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = (lastOut + 0.02 * white) / 1.02;
      lastOut = data[i];
      data[i] *= 2.5;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 260;
    filter.Q.value = 2.4;

    const gain = this.ctx.createGain();
    gain.gain.value = 0.14;

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.ambientGain);
    noise.start();
  }

  private startCandleCrackles(): void {
    const scheduleNext = () => {
      this.crackleTimer = window.setTimeout(() => {
        if (this.ctx && !this.muted && this.ctx.state === 'running' && this.ambientGain) {
          const now = this.ctx.currentTime;
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(1600 + Math.random() * 1400, now);
          osc.frequency.exponentialRampToValueAtTime(240, now + 0.022);
          gain.gain.setValueAtTime(0.018 * Math.random(), now);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.025);
          osc.connect(gain);
          gain.connect(this.ambientGain);
          osc.start(now);
          osc.stop(now + 0.028);
        }
        scheduleNext();
      }, 900 + Math.random() * 2600);
    };
    scheduleNext();
  }

  private playFilteredNoiseBurst(
    duration: number,
    centerFreq: number,
    q: number,
    volume: number,
    delay = 0
  ): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = centerFreq;
    filter.Q.value = q;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
  }

  public playHoverRustle(): void {
    this.playFilteredNoiseBurst(0.065, 1900, 1.8, 0.075);
  }

  public playCardSlide(): void {
    this.playFilteredNoiseBurst(0.16, 1250, 1.4, 0.14);
  }

  public playRiffleShuffle(): void {
    for (let i = 0; i < 11; i++) {
      this.playFilteredNoiseBurst(0.036, 1450 + i * 70, 2.2, 0.11, i * 0.042);
    }
  }

  public playOverhandShuffle(): void {
    for (let i = 0; i < 4; i++) {
      this.playFilteredNoiseBurst(0.11, 1050 + i * 110, 1.5, 0.13, i * 0.14);
    }
  }

  public playWashShuffle(): void {
    this.playFilteredNoiseBurst(0.45, 780, 1.1, 0.14, 0);
    this.playFilteredNoiseBurst(0.42, 920, 1.2, 0.12, 0.35);
  }

  /**
   * Subtle Tibetan singing bowl chime when picking a card or completing intention.
   */
  public playBellChime(pitchHz = 432, volume = 0.14): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const partials = [1, 2.756, 5.404];

    partials.forEach((ratio, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(pitchHz * ratio, now);
      const peak = volume / (idx * 2.4 + 1);
      const decay = 2.4 / (idx + 1);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peak, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + decay);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + decay + 0.05);
    });
  }

  /**
   * Deep resonant Major Arcana reveal tone.
   */
  public playCardReveal(reversed: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    this.playCardSlide();
    const base = reversed ? 196.0 : 220.0; // G3 for reversed mystery, A3 for upright clarity
    const ratios = reversed ? [1, 1.189, 1.5] : [1, 1.5, 2.0];
    const now = this.ctx.currentTime + 0.12;

    ratios.forEach((r, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(base * r, now);

      const peak = (0.14 / (i + 1));
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peak, now + 0.12);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 3.2);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 3.3);
    });
  }

  public dispose(): void {
    if (this.crackleTimer !== null) {
      clearTimeout(this.crackleTimer);
    }
    if (this.ctx) {
      void this.ctx.close();
    }
  }
}
