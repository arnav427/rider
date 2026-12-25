import type { EngineType } from './types';

export class BikeAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private hornOsc1: OscillatorNode | null = null;
  private hornOsc2: OscillatorNode | null = null;
  private hornGain: GainNode | null = null;
  private nitroNoise: AudioBufferSourceNode | null = null;
  private nitroGain: GainNode | null = null;
  private tireNoise: AudioBufferSourceNode | null = null;
  private tireGain: GainNode | null = null;
  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  private volume = 0.65;
  private muted = false;
  private engineType: EngineType = 'thumper';
  private started = false;
  private sirenPhase = 0;

  public unlock(): void {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);

      // Engine synth
      this.engineOsc1 = this.ctx.createOscillator();
      this.engineOsc2 = this.ctx.createOscillator();
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineGain = this.ctx.createGain();

      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 320;
      this.engineGain.gain.value = 0.0001;

      this.engineOsc1.connect(this.engineFilter);
      this.engineOsc2.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);

      this.engineOsc1.start();
      this.engineOsc2.start();

      // Dual-tone horn
      this.hornOsc1 = this.ctx.createOscillator();
      this.hornOsc2 = this.ctx.createOscillator();
      this.hornGain = this.ctx.createGain();
      this.hornOsc1.type = 'sawtooth';
      this.hornOsc2.type = 'square';
      this.hornOsc1.frequency.value = 392;
      this.hornOsc2.frequency.value = 494;
      const hornFilter = this.ctx.createBiquadFilter();
      hornFilter.type = 'bandpass';
      hornFilter.frequency.value = 1100;
      hornFilter.Q.value = 1.6;
      this.hornGain.gain.value = 0.0001;
      this.hornOsc1.connect(hornFilter);
      this.hornOsc2.connect(hornFilter);
      hornFilter.connect(this.hornGain);
      this.hornGain.connect(this.masterGain);
      this.hornOsc1.start();
      this.hornOsc2.start();

      // White noise buffer for nitro + tire screech
      const sampleRate = this.ctx.sampleRate;
      const buf = this.ctx.createBuffer(1, sampleRate * 2, sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

      this.nitroNoise = this.ctx.createBufferSource();
      this.nitroNoise.buffer = buf;
      this.nitroNoise.loop = true;
      const nitroFilter = this.ctx.createBiquadFilter();
      nitroFilter.type = 'bandpass';
      nitroFilter.frequency.value = 650;
      nitroFilter.Q.value = 0.8;
      this.nitroGain = this.ctx.createGain();
      this.nitroGain.gain.value = 0.0001;
      this.nitroNoise.connect(nitroFilter);
      nitroFilter.connect(this.nitroGain);
      this.nitroGain.connect(this.masterGain);
      this.nitroNoise.start();

      this.tireNoise = this.ctx.createBufferSource();
      this.tireNoise.buffer = buf;
      this.tireNoise.loop = true;
      const tireFilter = this.ctx.createBiquadFilter();
      tireFilter.type = 'bandpass';
      tireFilter.frequency.value = 1850;
      tireFilter.Q.value = 4.2;
      this.tireGain = this.ctx.createGain();
      this.tireGain.gain.value = 0.0001;
      this.tireNoise.connect(tireFilter);
      tireFilter.connect(this.tireGain);
      this.tireGain.connect(this.masterGain);
      this.tireNoise.start();

      // Police siren
      this.sirenOsc = this.ctx.createOscillator();
      this.sirenOsc.type = 'triangle';
      this.sirenGain = this.ctx.createGain();
      this.sirenGain.gain.value = 0.0001;
      this.sirenOsc.connect(this.sirenGain);
      this.sirenGain.connect(this.masterGain);
      this.sirenOsc.start();

      this.applyEngineVoice(this.engineType);
      this.started = true;
    } catch {
      // Web Audio unavailable
    }
  }

  public setSettings(volume: number, muted: boolean): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.04);
    }
  }

  public setEngineType(type: EngineType): void {
    this.engineType = type;
    if (this.started) this.applyEngineVoice(type);
  }

  private applyEngineVoice(type: EngineType): void {
    if (!this.engineOsc1 || !this.engineOsc2) return;
    switch (type) {
      case 'thumper':
        this.engineOsc1.type = 'sawtooth';
        this.engineOsc2.type = 'triangle';
        break;
      case 'inline4':
        this.engineOsc1.type = 'sawtooth';
        this.engineOsc2.type = 'sawtooth';
        break;
      case 'twin':
        this.engineOsc1.type = 'square';
        this.engineOsc2.type = 'sawtooth';
        break;
      case 'dirt':
        this.engineOsc1.type = 'square';
        this.engineOsc2.type = 'triangle';
        break;
      case 'cvt':
        this.engineOsc1.type = 'triangle';
        this.engineOsc2.type = 'sine';
        break;
      default:
        this.engineOsc1.type = 'sawtooth';
        this.engineOsc2.type = 'sine';
    }
  }

  public update(params: {
    active: boolean;
    rpmRatio: number;
    throttle: number;
    horn: boolean;
    nitro: boolean;
    drift: number;
    siren: boolean;
    dt: number;
  }): void {
    if (!this.started || !this.ctx || !this.engineOsc1 || !this.engineOsc2 || !this.engineGain || !this.engineFilter) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!params.active) {
      this.engineGain.gain.setTargetAtTime(0.0001, now, 0.08);
      this.hornGain?.gain.setTargetAtTime(0.0001, now, 0.04);
      this.nitroGain?.gain.setTargetAtTime(0.0001, now, 0.06);
      this.tireGain?.gain.setTargetAtTime(0.0001, now, 0.06);
      this.sirenGain?.gain.setTargetAtTime(0.0001, now, 0.08);
      return;
    }

    const r = Math.max(0, Math.min(1.15, params.rpmRatio));
    let baseFreq = 38;
    let maxFreq = 165;
    let mult2 = 2.0;
    let filterMax = 800;

    if (this.engineType === 'thumper') {
      baseFreq = 26;
      maxFreq = 98;
      mult2 = 1.5;
      filterMax = 520;
    } else if (this.engineType === 'inline4') {
      baseFreq = 68;
      maxFreq = 320;
      mult2 = 1.99;
      filterMax = 1400;
    } else if (this.engineType === 'twin') {
      baseFreq = 46;
      maxFreq = 215;
      mult2 = 1.52;
      filterMax = 960;
    } else if (this.engineType === 'dirt') {
      baseFreq = 42;
      maxFreq = 185;
      mult2 = 2.02;
      filterMax = 920;
    } else if (this.engineType === 'cvt') {
      baseFreq = 58;
      maxFreq = 190;
      mult2 = 2.5;
      filterMax = 680;
    }

    const freq = baseFreq + r * (maxFreq - baseFreq);
    this.engineOsc1.frequency.setTargetAtTime(freq, now, 0.03);
    this.engineOsc2.frequency.setTargetAtTime(freq * mult2, now, 0.03);
    this.engineFilter.frequency.setTargetAtTime(220 + r * filterMax + params.throttle * 180, now, 0.04);
    this.engineGain.gain.setTargetAtTime(0.045 + params.throttle * 0.065 + r * 0.04, now, 0.04);

    if (this.hornGain) {
      this.hornGain.gain.setTargetAtTime(params.horn ? 0.14 : 0.0001, now, 0.02);
    }
    if (this.nitroGain) {
      this.nitroGain.gain.setTargetAtTime(params.nitro ? 0.11 : 0.0001, now, 0.04);
    }
    if (this.tireGain) {
      this.tireGain.gain.setTargetAtTime(params.drift > 0.1 ? Math.min(0.09, params.drift * 0.09) : 0.0001, now, 0.04);
    }
    if (this.sirenOsc && this.sirenGain) {
      if (params.siren) {
        this.sirenPhase += params.dt * 2.6;
        const sf = 680 + Math.sin(this.sirenPhase * Math.PI) * 260;
        this.sirenOsc.frequency.setTargetAtTime(sf, now, 0.05);
        this.sirenGain.gain.setTargetAtTime(0.042, now, 0.08);
      } else {
        this.sirenGain.gain.setTargetAtTime(0.0001, now, 0.08);
      }
    }
  }

  public playImpact(strength = 0.7): void {
    if (!this.started || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(110 + strength * 40, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.18);
    g.gain.setValueAtTime(Math.min(0.28, 0.1 + strength * 0.16), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  public playChime(type: 'checkpoint' | 'stunt' | 'win' | 'buy' | 'click' | 'refuel'): void {
    if (!this.started || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const notes =
      type === 'win'
        ? [523.25, 659.25, 783.99, 1046.5]
        : type === 'checkpoint'
        ? [587.33, 880]
        : type === 'stunt'
        ? [493.88, 739.99]
        : type === 'buy'
        ? [440, 554.37, 659.25]
        : type === 'refuel'
        ? [392, 523.25, 659.25]
        : [520];
    notes.forEach((f, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type === 'win' ? 'triangle' : 'sine';
      const t0 = now + idx * (type === 'win' ? 0.08 : 0.045);
      osc.frequency.setValueAtTime(f, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(type === 'click' ? 0.04 : 0.09, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + (type === 'win' ? 0.38 : 0.16));
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + (type === 'win' ? 0.4 : 0.18));
    });
  }

  public dispose(): void {
    try {
      this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
    this.started = false;
  }
}
