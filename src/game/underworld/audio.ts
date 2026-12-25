import type { VehicleDef } from './types';

export class UnderworldAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private engOsc: OscillatorNode | null = null;
  private engOsc2: OscillatorNode | null = null;
  private engFilter: BiquadFilterNode | null = null;
  private engGain: GainNode | null = null;
  private hornOsc1: OscillatorNode | null = null;
  private hornOsc2: OscillatorNode | null = null;
  private hornGain: GainNode | null = null;
  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  private ambNoise: AudioBufferSourceNode | null = null;
  private ambGain: GainNode | null = null;
  private rotorOsc: OscillatorNode | null = null;
  private rotorGain: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private started = false;
  private volume = 0.65;
  private muted = false;
  private sirenPhase = 0;

  public unlock(): void {
    if (this.started) {
      if (this.ctx?.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume;
      this.master.connect(this.ctx.destination);

      this.engOsc = this.ctx.createOscillator();
      this.engOsc2 = this.ctx.createOscillator();
      this.engFilter = this.ctx.createBiquadFilter();
      this.engGain = this.ctx.createGain();
      this.engOsc.type = 'sawtooth';
      this.engOsc2.type = 'triangle';
      this.engFilter.type = 'lowpass';
      this.engFilter.frequency.value = 280;
      this.engGain.gain.value = 0.0001;
      this.engOsc.connect(this.engFilter);
      this.engOsc2.connect(this.engFilter);
      this.engFilter.connect(this.engGain);
      this.engGain.connect(this.master);
      this.engOsc.start();
      this.engOsc2.start();

      this.hornOsc1 = this.ctx.createOscillator();
      this.hornOsc2 = this.ctx.createOscillator();
      this.hornGain = this.ctx.createGain();
      this.hornOsc1.type = 'sawtooth';
      this.hornOsc2.type = 'square';
      this.hornOsc1.frequency.value = 392;
      this.hornOsc2.frequency.value = 494;
      this.hornGain.gain.value = 0.0001;
      this.hornOsc1.connect(this.hornGain);
      this.hornOsc2.connect(this.hornGain);
      this.hornGain.connect(this.master);
      this.hornOsc1.start();
      this.hornOsc2.start();

      this.sirenOsc = this.ctx.createOscillator();
      this.sirenGain = this.ctx.createGain();
      this.sirenOsc.type = 'triangle';
      this.sirenGain.gain.value = 0.0001;
      this.sirenOsc.connect(this.sirenGain);
      this.sirenGain.connect(this.master);
      this.sirenOsc.start();

      // Subtle filtered wind/city ambient bed
      const bufSize = this.ctx.sampleRate * 2;
      const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < bufSize; i++) {
        const w = Math.random() * 2 - 1;
        data[i] = (last + 0.03 * w) / 1.03;
        last = data[i];
      }
      this.ambNoise = this.ctx.createBufferSource();
      this.ambNoise.buffer = buf;
      this.ambNoise.loop = true;
      const ambFilter = this.ctx.createBiquadFilter();
      ambFilter.type = 'lowpass';
      ambFilter.frequency.value = 260;
      this.ambGain = this.ctx.createGain();
      this.ambGain.gain.value = 0.028;
      this.ambNoise.connect(ambFilter);
      ambFilter.connect(this.ambGain);
      this.ambGain.connect(this.master);
      this.ambNoise.start();

      // White noise buffer for crisp synthesized gunshots & explosions
      const nSize = Math.floor(this.ctx.sampleRate * 0.8);
      this.noiseBuf = this.ctx.createBuffer(1, nSize, this.ctx.sampleRate);
      const nd = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < nSize; i++) nd[i] = Math.random() * 2 - 1;

      // Subtle low rotor thump for active police helicopters
      this.rotorOsc = this.ctx.createOscillator();
      this.rotorGain = this.ctx.createGain();
      this.rotorOsc.type = 'triangle';
      this.rotorOsc.frequency.value = 26;
      this.rotorGain.gain.value = 0.0001;
      this.rotorOsc.connect(this.rotorGain);
      this.rotorGain.connect(this.master);
      this.rotorOsc.start();

      this.started = true;
    } catch {
      // Audio unavailable
    }
  }

  public setSettings(volume: number, muted: boolean): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.04);
    }
  }

  public update(params: {
    inVehicle: boolean;
    engineOn?: boolean;
    engineStyle: VehicleDef['engineStyle'];
    speedRatio: number;
    throttle: boolean;
    horn: boolean;
    wantedLevel: number;
    heliNearby?: boolean;
    dt: number;
  }): void {
    if (!this.started || !this.ctx || !this.engOsc || !this.engOsc2 || !this.engGain || !this.engFilter) return;
    const now = this.ctx.currentTime;

    if (!params.inVehicle || params.engineOn === false) {
      this.engGain.gain.setTargetAtTime(0.0001, now, 0.06);
      this.hornGain?.gain.setTargetAtTime(params.inVehicle && params.horn ? 0.12 : 0.0001, now, 0.02);
    } else {
      const r = Math.max(0, Math.min(1.25, params.speedRatio));
      let f1 = 42;
      let f2 = 190;
      let filt = 240 + r * 920;
      if (params.engineStyle === 'bike') {
        f1 = 28;
        f2 = 120;
      } else if (params.engineStyle === 'super' || params.engineStyle === 'sport') {
        f1 = 72;
        f2 = 340;
      } else if (params.engineStyle === 'heavy' || params.engineStyle === 'tractor') {
        f1 = 22;
        f2 = 82;
        filt = 180 + r * 480;
      } else if (params.engineStyle === 'auto' || params.engineStyle === 'scooter') {
        f1 = 56;
        f2 = 195;
      } else if (params.engineStyle === 'heli') {
        f1 = 18 + Math.sin(now * 28) * 3;
        f2 = 34 + Math.sin(now * 28) * 5;
        filt = 160 + r * 380;
      } else if (params.engineStyle === 'plane') {
        f1 = 46;
        f2 = 155;
        filt = 220 + r * 640;
      }
      const f = f1 + r * (f2 - f1);
      this.engOsc.frequency.setTargetAtTime(f, now, 0.03);
      this.engOsc2.frequency.setTargetAtTime(f * (params.engineStyle === 'heli' ? 1.5 : 1.98), now, 0.03);
      this.engFilter.frequency.setTargetAtTime(filt + (params.throttle ? 220 : 0), now, 0.04);
      this.engGain.gain.setTargetAtTime(0.042 + (params.throttle ? 0.055 : 0) + r * 0.04, now, 0.04);
      this.hornGain?.gain.setTargetAtTime(params.horn ? 0.12 : 0.0001, now, 0.02);
    }

    if (this.sirenOsc && this.sirenGain) {
      if (params.wantedLevel >= 2) {
        this.sirenPhase += params.dt * (2.2 + params.wantedLevel * 0.42);
        const hi = params.wantedLevel >= 4 ? 720 : 660;
        const swing = params.wantedLevel >= 5 ? 360 : 280;
        this.sirenOsc.frequency.setTargetAtTime(hi + Math.sin(this.sirenPhase * Math.PI) * swing, now, 0.05);
        this.sirenGain.gain.setTargetAtTime(0.028 + params.wantedLevel * 0.007, now, 0.08);
      } else {
        this.sirenGain.gain.setTargetAtTime(0.0001, now, 0.08);
      }
    }

    if (this.rotorOsc && this.rotorGain) {
      if (params.heliNearby) {
        const mod = 24 + Math.sin(now * 26) * 8;
        this.rotorOsc.frequency.setTargetAtTime(mod, now, 0.02);
        this.rotorGain.gain.setTargetAtTime(0.045, now, 0.09);
      } else {
        this.rotorGain.gain.setTargetAtTime(0.0001, now, 0.12);
      }
    }
  }

  public playSfx(kind: 'punch' | 'hit' | 'door' | 'cash' | 'jump' | 'win' | 'alert' | 'click' | 'engine_start' | 'garage_door'): void {
    if (!this.started || !this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    const playTone = (freq: number, endFreq: number, dur: number, type: OscillatorType, vol: number, delay = 0) => {
      if (!this.ctx || !this.master) return;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, now + delay);
      o.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + delay + dur);
      g.gain.setValueAtTime(vol, now + delay);
      g.gain.exponentialRampToValueAtTime(0.001, now + delay + dur);
      o.connect(g);
      g.connect(this.master);
      o.start(now + delay);
      o.stop(now + delay + dur + 0.02);
    };

    switch (kind) {
      case 'punch':
        playTone(220, 75, 0.12, 'triangle', 0.12);
        break;
      case 'hit':
        playTone(130, 32, 0.18, 'sawtooth', 0.2);
        break;
      case 'door':
        playTone(160, 80, 0.1, 'square', 0.08);
        break;
      case 'engine_start':
        playTone(55, 110, 0.22, 'sawtooth', 0.11, 0);
        playTone(110, 145, 0.18, 'triangle', 0.1, 0.16);
        break;
      case 'garage_door':
        playTone(92, 68, 0.65, 'sawtooth', 0.08);
        break;
      case 'cash':
        playTone(660, 880, 0.12, 'sine', 0.1);
        playTone(880, 1320, 0.16, 'sine', 0.1, 0.07);
        break;
      case 'jump':
        playTone(150, 260, 0.14, 'triangle', 0.07);
        break;
      case 'alert':
        playTone(520, 390, 0.16, 'square', 0.08);
        playTone(520, 390, 0.16, 'square', 0.08, 0.18);
        break;
      case 'win':
        playTone(523, 523, 0.18, 'triangle', 0.12, 0);
        playTone(659, 659, 0.18, 'triangle', 0.12, 0.1);
        playTone(784, 784, 0.22, 'triangle', 0.12, 0.2);
        playTone(1046, 1046, 0.35, 'triangle', 0.13, 0.32);
        break;
      default:
        playTone(540, 480, 0.05, 'sine', 0.05);
    }
  }

  private playNoiseBurst(dur: number, filterFreq: number, endFreq: number, vol: number, filterType: BiquadFilterType = 'bandpass'): void {
    if (!this.started || !this.ctx || !this.master || !this.noiseBuf) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filt = this.ctx.createBiquadFilter();
    filt.type = filterType;
    filt.frequency.setValueAtTime(filterFreq, now);
    filt.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(filt);
    filt.connect(g);
    g.connect(this.master);
    src.start(now);
    src.stop(now + dur + 0.02);
  }

  public playWeaponSfx(weaponId: string): void {
    if (!this.started || !this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    const punch = (f1: number, f2: number, dur: number, type: OscillatorType, vol: number) => {
      if (!this.ctx || !this.master) return;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f1, now);
      o.frequency.exponentialRampToValueAtTime(Math.max(24, f2), now + dur);
      g.gain.setValueAtTime(vol, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      o.connect(g);
      g.connect(this.master);
      o.start(now);
      o.stop(now + dur + 0.02);
    };
    switch (weaponId) {
      case 'pistol':
        this.playNoiseBurst(0.1, 1800, 320, 0.22);
        punch(240, 58, 0.09, 'triangle', 0.16);
        break;
      case 'revolver':
        this.playNoiseBurst(0.2, 1300, 210, 0.3);
        punch(170, 38, 0.18, 'sawtooth', 0.22);
        break;
      case 'shotgun':
        this.playNoiseBurst(0.26, 980, 140, 0.36, 'lowpass');
        punch(145, 34, 0.22, 'sawtooth', 0.24);
        break;
      case 'smg':
        this.playNoiseBurst(0.065, 2200, 520, 0.16);
        punch(310, 95, 0.055, 'square', 0.08);
        break;
      case 'assault_rifle':
        this.playNoiseBurst(0.11, 1650, 300, 0.24);
        punch(210, 52, 0.09, 'sawtooth', 0.14);
        break;
      case 'sniper_rifle':
        this.playNoiseBurst(0.32, 1450, 190, 0.36, 'lowpass');
        punch(195, 36, 0.26, 'sawtooth', 0.22);
        break;
      case 'rpg':
        this.playNoiseBurst(0.45, 650, 180, 0.3, 'lowpass');
        punch(120, 48, 0.38, 'sawtooth', 0.2);
        break;
      case 'grenade':
      case 'sticky_bomb':
        punch(360, 160, 0.11, 'sine', 0.1);
        break;
      default:
        this.playSfx('punch');
    }
  }

  public playReloadSfx(): void {
    if (!this.started || !this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    const click = (f: number, delay: number) => {
      if (!this.ctx || !this.master) return;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'square';
      o.frequency.setValueAtTime(f, now + delay);
      g.gain.setValueAtTime(0.07, now + delay);
      g.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.06);
      o.connect(g);
      g.connect(this.master);
      o.start(now + delay);
      o.stop(now + delay + 0.08);
    };
    click(420, 0);
    click(620, 0.18);
  }

  public playExplosionSfx(intensity = 1): void {
    if (!this.started || !this.ctx || !this.master) return;
    const v = Math.min(1.4, Math.max(0.4, intensity));
    this.playNoiseBurst(0.65, 520, 58, 0.42 * v, 'lowpass');
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(105, now);
    o.frequency.exponentialRampToValueAtTime(22, now + 0.58);
    g.gain.setValueAtTime(0.36 * v, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
    o.connect(g);
    g.connect(this.master);
    o.start(now);
    o.stop(now + 0.65);
  }

  public playBeepSfx(): void {
    if (!this.started || !this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(1480, now);
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    o.connect(g);
    g.connect(this.master);
    o.start(now);
    o.stop(now + 0.08);
  }

  public playEmptySfx(): void {
    if (!this.started || !this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(920, now);
    o.frequency.exponentialRampToValueAtTime(380, now + 0.04);
    g.gain.setValueAtTime(0.06, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    o.connect(g);
    g.connect(this.master);
    o.start(now);
    o.stop(now + 0.06);
  }

  public playHitMarkerSfx(): void {
    if (!this.started || !this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(1250, now);
    o.frequency.exponentialRampToValueAtTime(1850, now + 0.05);
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    o.connect(g);
    g.connect(this.master);
    o.start(now);
    o.stop(now + 0.06);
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
