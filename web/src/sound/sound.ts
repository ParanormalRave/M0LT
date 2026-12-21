/** Every sound is made in the browser, so there are no audio files to load. */

type Note = number;
/** One chord per four beats. Numbers are note frequencies in hertz. */
const BASS_LINE: Note[] = [55, 55, 65.4, 49];
const BEATS_PER_MINUTE = 104;
/** Overall loudness. A limiter keeps the loudest moments from distorting. */
const LOUDNESS = 1.5;
const MUTE_KEY = "m0lt-muted";

class Sound {
  private context: AudioContext | null = null;
  private output!: GainNode;
  private beatBus!: GainNode;
  private hissSource!: AudioBuffer;
  private beatTimer = 0;
  private nextStep = 0;
  private nextStepAt = 0;
  muted = readMuted();

  /** Must be called from a tap, because browsers block sound until then. */
  start() {
    if (this.context) return void this.context.resume();
    try {
      this.context = new AudioContext();
    } catch {
      return; // No sound on this device. Everything else still works.
    }
    const limiter = this.context.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.ratio.value = 8;
    this.output = this.context.createGain();
    this.output.gain.value = this.muted ? 0 : LOUDNESS;
    this.output.connect(limiter).connect(this.context.destination);
    this.beatBus = this.context.createGain();
    this.beatBus.gain.value = 0;
    this.beatBus.connect(this.output);
    this.hissSource = this.context.createBuffer(1, this.context.sampleRate * 2, this.context.sampleRate);
    const samples = this.hissSource.getChannelData(0);
    for (let index = 0; index < samples.length; index++) samples[index] = Math.random() * 2 - 1;
    void this.context.resume();
  }

  /** Turns sound on or off and remembers the choice. */
  setMuted(muted: boolean) {
    this.muted = muted;
    try {
      window.localStorage.setItem(MUTE_KEY, muted ? "yes" : "no");
    } catch {
      // Storage can be blocked. The choice then lasts for this visit only.
    }
    if (this.context) this.output.gain.setTargetAtTime(muted ? 0 : LOUDNESS, this.context.currentTime, 0.03);
  }

  /** Stops everything when the reader leaves the page. */
  setActive(active: boolean) {
    if (!this.context) return;
    void (active ? this.context.resume() : this.context.suspend());
  }

  /** A pitched sound that can glide from one note to another. */
  private tone(from: Note, to: Note, length: number, volume: number, shape: OscillatorType = "sine", delay = 0, bus = this.output) {
    if (!this.context) return;
    const at = this.context.currentTime + delay;
    const voice = this.context.createOscillator();
    const level = this.context.createGain();
    voice.type = shape;
    voice.frequency.setValueAtTime(from, at);
    voice.frequency.exponentialRampToValueAtTime(Math.max(1, to), at + length);
    level.gain.setValueAtTime(0.0001, at);
    level.gain.exponentialRampToValueAtTime(volume, at + 0.008);
    level.gain.exponentialRampToValueAtTime(0.0001, at + length);
    voice.connect(level).connect(bus);
    voice.start(at);
    voice.stop(at + length + 0.05);
  }

  /** Filtered noise: hisses, whooshes, hats and cracks. */
  private noise(from: number, to: number, length: number, volume: number, width = 1, delay = 0, swell = 0.01, bus = this.output) {
    if (!this.context) return;
    const at = this.context.currentTime + delay;
    const source = this.context.createBufferSource();
    const filter = this.context.createBiquadFilter();
    const level = this.context.createGain();
    source.buffer = this.hissSource;
    source.loop = true;
    filter.type = "bandpass";
    filter.Q.value = width;
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(to, at + length);
    level.gain.setValueAtTime(0.0001, at);
    level.gain.exponentialRampToValueAtTime(volume, at + swell);
    level.gain.exponentialRampToValueAtTime(0.0001, at + length);
    source.connect(filter).connect(level).connect(bus);
    source.start(at, Math.random());
    source.stop(at + length + 0.05);
  }

  /* The opening */
  rush() { this.noise(300, 5200, 1.5, 0.5, 0.8, 0, 0.75); this.tone(48, 34, 1.5, 0.5, "sawtooth"); }
  slither() { this.noise(5200, 7400, 1.1, 0.16, 2.5, 0, 0.4); this.noise(900, 1500, 1.1, 0.12, 2, 0, 0.3); }
  strain() {
    this.tone(70, 420, 0.7, 0.16, "sawtooth");
    this.noise(400, 6000, 0.7, 0.28, 1.5, 0, 0.65);
    [0, 0.2, 0.36, 0.48, 0.58].forEach((delay) => this.tone(95, 45, 0.14, 0.55, "sine", delay));
  }
  burst() {
    this.tone(180, 28, 0.9, 1);
    this.noise(5000, 200, 0.7, 0.9, 0.5);
    for (let shard = 0; shard < 14; shard++) this.noise(3000 + shard * 420, 6000, 0.05, 0.22, 6, 0.1 + shard * 0.055 * Math.random() * 2);
  }
  land() {
    this.tone(110, 40, 0.5, 0.9);
    [220, 277.2, 329.6, 440, 659.3].forEach((note, index) => this.tone(note, note, 1.8, 0.16, "triangle", index * 0.045));
  }

  /* The cards */
  wipe() { this.noise(700, 4200, 0.34, 0.22, 1, 0, 0.16); }
  hit(step = 0, delay = 0) { this.tone(150 + step * 22, 60, 0.16, 0.5, "sine", delay); this.noise(2600, 900, 0.05, 0.14, 1, delay); }
  tick(step = 0, delay = 0) { this.tone(1300 + step * 40, 1000, 0.035, 0.09, "square", delay); }
  pop(step = 0, delay = 0) { this.tone(330 * 2 ** (step / 12), 520 * 2 ** (step / 12), 0.11, 0.24, "sine", delay); }
  press() { this.tone(520, 260, 0.07, 0.2, "triangle"); }
  alarm(delay = 0) { [0, 0.17, 0.34].forEach((gap) => { this.tone(466, 466, 0.1, 0.17, "square", delay + gap); this.tone(349, 349, 0.08, 0.14, "square", delay + gap + 0.09); }); }
  punch(delay = 0) { this.tone(240, 36, 0.4, 0.9, "sine", delay); this.noise(1800, 160, 0.22, 0.5, 0.7, delay); }
  crumble(delay = 0) { for (let piece = 0; piece < 7; piece++) this.tone(260 - piece * 24, 70, 0.12, 0.28, "triangle", delay + piece * 0.07); }
  snap(delay = 0) { this.noise(4200, 2400, 0.05, 0.5, 3, delay); [392, 523.3, 784].forEach((note, index) => this.tone(note, note, 0.5, 0.18, "triangle", delay + 0.04 + index * 0.06)); }
  focus(delay = 0) { this.tone(180, 700, 0.8, 0.12, "sine", delay); this.tone(880, 880, 0.3, 0.14, "triangle", delay + 0.78); }
  right() { [523.3, 659.3, 784, 1046.5].forEach((note, index) => this.tone(note, note, 0.35, 0.2, "triangle", index * 0.08)); }
  wrong() { this.tone(220, 130, 0.35, 0.26, "sawtooth"); }
  finale() { [261.6, 329.6, 392, 523.3, 659.3].forEach((note, index) => this.tone(note, note, 1.4, 0.17, "triangle", index * 0.09)); }

  /** A quiet beat under the cards. */
  startBeat() {
    if (!this.context || this.beatTimer) return;
    this.beatBus.gain.setTargetAtTime(0.34, this.context.currentTime, 0.8);
    this.nextStepAt = this.context.currentTime + 0.1;
    this.beatTimer = window.setInterval(() => this.queueBeats(), 60);
  }

  /** Plans the next few beats ahead of time so they stay steady. */
  private queueBeats() {
    if (!this.context || this.context.state !== "running") return;
    const stepLength = 60 / BEATS_PER_MINUTE / 2;
    if (this.nextStepAt < this.context.currentTime) this.nextStepAt = this.context.currentTime + 0.05;
    while (this.nextStepAt < this.context.currentTime + 0.2) {
      const delay = this.nextStepAt - this.context.currentTime;
      const step = this.nextStep % 32;
      const note = BASS_LINE[Math.floor(step / 8)];
      if (step % 4 === 0) this.tone(120, 42, 0.2, 0.8, "sine", delay, this.beatBus);
      if (step % 2 === 1) this.noise(8000, 9000, 0.04, 0.16, 2, delay, 0.004, this.beatBus);
      if ([0, 3, 6].includes(step % 8)) this.tone(note * 2, note * 2, 0.24, 0.34, "triangle", delay, this.beatBus);
      this.nextStep++;
      this.nextStepAt += stepLength;
    }
  }
}

/** Reads the reader's last choice. Sound is on unless they turned it off. */
function readMuted(): boolean {
  try {
    return window.localStorage.getItem(MUTE_KEY) === "yes";
  } catch {
    return false;
  }
}

export const sound = new Sound();
