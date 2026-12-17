export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.ambientGain = null;
    this.droneA = null;
    this.droneB = null;
    this.droneFilter = null;
    this.windGain = null;
    this.phase = 1;
    this.muted = false;
    this.started = false;
    this.noteTimer = 6;
    this.heartTimer = 0;
    this.lastHeartbeat = 99;
  }

  init() {
    if (this.ctx) return;
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;

    this.ctx = new AudioContext();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.55;
    this.master.connect(this.ctx.destination);

    this.noiseBuffer = this.createNoiseBuffer(2.5);
    this.createAmbient();
  }

  start() {
    this.init();
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    this.started = true;
  }

  createNoiseBuffer(seconds) {
    const length = Math.floor(this.ctx.sampleRate * seconds);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.5;
    }
    return buffer;
  }

  createAmbient() {
    this.ambientGain = this.ctx.createGain();
    this.ambientGain.gain.value = 0.22;
    this.ambientGain.connect(this.master);

    this.droneFilter = this.ctx.createBiquadFilter();
    this.droneFilter.type = 'lowpass';
    this.droneFilter.frequency.value = 420;
    this.droneFilter.Q.value = 1.2;
    this.droneFilter.connect(this.ambientGain);

    this.droneA = this.ctx.createOscillator();
    this.droneA.type = 'sine';
    this.droneA.frequency.value = 55;
    this.droneB = this.ctx.createOscillator();
    this.droneB.type = 'triangle';
    this.droneB.frequency.value = 82.4;

    const gainA = this.ctx.createGain();
    gainA.gain.value = 0.2;
    const gainB = this.ctx.createGain();
    gainB.gain.value = 0.08;

    this.droneA.connect(gainA).connect(this.droneFilter);
    this.droneB.connect(gainB).connect(this.droneFilter);
    this.droneA.start();
    this.droneB.start();

    const wind = this.ctx.createBufferSource();
    wind.buffer = this.noiseBuffer;
    wind.loop = true;
    const windFilter = this.ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 700;
    windFilter.Q.value = 0.35;
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.08;
    wind.connect(windFilter).connect(this.windGain).connect(this.master);
    wind.start();
  }

  setPhase(phase) {
    this.phase = phase;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (phase === 2) {
      this.droneA.frequency.exponentialRampToValueAtTime(41.2, now + 2.5);
      this.droneB.frequency.exponentialRampToValueAtTime(61.7, now + 2.5);
      this.droneFilter.frequency.exponentialRampToValueAtTime(240, now + 2.5);
      this.ambientGain.gain.linearRampToValueAtTime(0.36, now + 2.5);
      this.windGain.gain.linearRampToValueAtTime(0.16, now + 2.5);
    } else {
      this.droneA.frequency.exponentialRampToValueAtTime(55, now + 1.5);
      this.droneB.frequency.exponentialRampToValueAtTime(82.4, now + 1.5);
      this.droneFilter.frequency.exponentialRampToValueAtTime(420, now + 1.5);
      this.ambientGain.gain.linearRampToValueAtTime(0.22, now + 1.5);
      this.windGain.gain.linearRampToValueAtTime(0.08, now + 1.5);
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) {
      this.master.gain.linearRampToValueAtTime(this.muted ? 0 : 0.55, this.ctx.currentTime + 0.15);
    }
    return this.muted;
  }

  tone(freq, duration, type = 'sine', volume = 0.12, slideTo = null, delay = 0) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain).connect(this.master);
    osc.start(now);
    osc.stop(now + duration + 0.05);
  }

  noise(duration, volume = 0.12, frequency = 900, type = 'lowpass', delay = 0) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const source = this.ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(frequency, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, frequency * 0.35), now + duration);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    source.connect(filter).connect(gain).connect(this.master);
    source.start(now);
    source.stop(now + duration + 0.05);
  }

  cast() {
    this.tone(880, 0.18, 'sawtooth', 0.055, 220);
    this.tone(1320, 0.1, 'sine', 0.035, 660);
    this.noise(0.12, 0.035, 2400, 'highpass');
  }

  nova() {
    this.tone(140, 0.65, 'sine', 0.18, 42);
    this.noise(0.55, 0.12, 1400, 'lowpass');
    this.tone(620, 0.4, 'triangle', 0.06, 150);
  }

  hit() {
    this.noise(0.09, 0.05, 1800, 'bandpass');
    this.tone(240, 0.08, 'square', 0.025, 110);
  }

  hurt() {
    this.tone(110, 0.35, 'sawtooth', 0.09, 48);
    this.noise(0.2, 0.07, 500, 'lowpass');
  }

  enemyDie() {
    this.tone(320, 0.35, 'triangle', 0.055, 70);
    this.noise(0.28, 0.06, 1200, 'lowpass');
  }

  pickup() {
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, index) => {
      this.tone(freq, 0.35, 'sine', 0.065, null, index * 0.08);
    });
    this.noise(0.45, 0.03, 3200, 'highpass');
  }

  essence(type) {
    if (type === 'health') {
      this.tone(392, 0.25, 'sine', 0.055, 523);
    } else {
      this.tone(659, 0.25, 'sine', 0.045, 880);
    }
  }

  denied() {
    this.tone(160, 0.12, 'square', 0.035, 120);
    this.tone(120, 0.18, 'square', 0.03, 90, 0.1);
  }

  portal() {
    this.tone(220, 1.6, 'sine', 0.1, 880);
    this.tone(330, 1.8, 'triangle', 0.06, 1320, 0.1);
    this.noise(1.5, 0.08, 900, 'bandpass');
  }

  victory() {
    [261.63, 329.63, 392, 523.25, 659.25].forEach((freq, index) => {
      this.tone(freq, 0.9, 'sine', 0.07, null, index * 0.12);
    });
    this.noise(1.2, 0.05, 1800, 'highpass');
  }

  death() {
    this.tone(130.81, 2.2, 'sawtooth', 0.12, 32);
    this.tone(196, 1.8, 'triangle', 0.07, 49);
    this.noise(1.6, 0.1, 400, 'lowpass');
  }

  tick() {
    this.tone(1200, 0.06, 'square', 0.025, 900);
  }

  heartbeat() {
    this.tone(58, 0.18, 'sine', 0.13, 36);
    this.tone(52, 0.2, 'sine', 0.08, 32, 0.18);
  }

  update(dt, timeLeft) {
    if (!this.ctx || !this.started) return;

    this.noteTimer -= dt;
    if (this.noteTimer <= 0) {
      const phase1 = [261.63, 293.66, 349.23, 392, 440, 523.25];
      const phase2 = [220, 233.08, 311.13, 349.23, 415.3, 466.16];
      const notes = this.phase === 2 ? phase2 : phase1;
      const note = notes[Math.floor(Math.random() * notes.length)];
      this.tone(note, 2.2, 'sine', this.phase === 2 ? 0.026 : 0.018);
      this.noteTimer = this.phase === 2 ? 4.5 + Math.random() * 4 : 7 + Math.random() * 6;
    }

    if (timeLeft <= 30 && timeLeft > 0) {
      this.heartTimer -= dt;
      if (this.heartTimer <= 0) {
        this.heartbeat();
        this.heartTimer = timeLeft < 10 ? 0.85 : 1.5;
      }
    }
  }
}
