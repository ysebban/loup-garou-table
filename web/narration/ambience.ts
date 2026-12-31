import { storage } from '../shared/storage.ts';

// Sons entièrement synthétisés, sans fichier externe : nuit (basse, vent, grillons), jour (nappe, oiseaux), cloche.
const store = storage('localStorage');
const MUTE_KEY = 'lg.muteSound';
/** Assez bas pour rester derrière la voix. */
const VOLUME = 0.45;
let playing: keyof typeof SCENES | null = null;

let context: AudioContext | null = null;
let master: GainNode;
let stopCurrent: (() => void) | null = null;
let muted = store.get(MUTE_KEY) === '1';

/** Le contexte n'existe qu'après un geste, comme l'exigent les navigateurs. */
export function audioContext(): AudioContext | null {
  if (!context) {
    if (!window.AudioContext) return null;
    context = new AudioContext();
    master = context.createGain();
    master.gain.value = muted ? 0 : VOLUME;
    master.connect(context.destination);
  }
  if (context.state === 'suspended') void context.resume();
  return context;
}

/** À appeler dans un geste. iOS exige une première lecture muette. */
export function unlock(): void {
  const ctx = audioContext();
  if (!ctx) return;
  const silence = ctx.createBufferSource();
  silence.buffer = ctx.createBuffer(1, 1, 22050);
  silence.connect(ctx.destination);
  silence.start();
}

export const isMuted = (): boolean => muted;
export function setMuted(value: boolean, remember = true): void {
  muted = value;
  if (remember) store.set(MUTE_KEY, value ? '1' : '0');
  if (context) {
    master.gain.cancelScheduledValues(context.currentTime);
    master.gain.value = value ? 0 : VOLUME;
  }
}

type Tone = { type?: OscillatorType; frequency: number; gain: number };

function tone(ctx: AudioContext, out: AudioNode, { type = 'sine', frequency, gain }: Tone): OscillatorNode {
  const oscillator = ctx.createOscillator();
  const level = ctx.createGain();
  oscillator.type = type;
  oscillator.frequency.value = frequency;
  level.gain.value = gain;
  oscillator.connect(level).connect(out);
  oscillator.start();
  return oscillator;
}

/** Son bref dont le volume monte puis retombe. */
function chirp(ctx: AudioContext, out: AudioNode, at: number, seconds: number, peak: number): AudioParam {
  const oscillator = ctx.createOscillator();
  const level = ctx.createGain();
  level.gain.setValueAtTime(0, at);
  level.gain.linearRampToValueAtTime(peak, at + seconds / 6);
  level.gain.linearRampToValueAtTime(0, at + seconds);
  oscillator.connect(level).connect(out);
  oscillator.start(at);
  oscillator.stop(at + seconds + 0.02);
  return oscillator.frequency;
}

function wind(ctx: AudioContext, out: AudioNode): AudioScheduledSourceNode[] {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const noise = ctx.createBufferSource();
  noise.buffer = buffer;
  noise.loop = true;
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = 400;
  band.Q.value = 0.8;
  const level = ctx.createGain();
  level.gain.value = 0.25;
  noise.connect(band).connect(level).connect(out);
  noise.start();
  const sway = ctx.createOscillator();
  const depth = ctx.createGain();
  sway.frequency.value = 0.08;
  depth.gain.value = 250;
  sway.connect(depth).connect(band.frequency);
  sway.start();
  return [noise, sway];
}

interface Scene {
  volume: number;
  fadeIn: number;
  sources(ctx: AudioContext, out: AudioNode): AudioScheduledSourceNode[];
  every: number;
  detail(ctx: AudioContext, out: AudioNode): void;
}

const SCENES = {
  night: {
    volume: 0.35, fadeIn: 3, every: 700,
    sources: (ctx, out) => [
      tone(ctx, out, { frequency: 55, gain: 0.18 }), tone(ctx, out, { frequency: 82.4, gain: 0.18 }), ...wind(ctx, out),
    ],
    detail(ctx, out) {
      if (Math.random() < 0.4) return;
      for (let i = 0; i < 3; i++) chirp(ctx, out, ctx.currentTime + i * 0.07, 0.05, 0.03).value = 4200 + Math.random() * 300;
    },
  },
  day: {
    volume: 0.25, fadeIn: 2, every: 1100,
    sources: (ctx, out) => [261.6, 329.6, 392].map((frequency) => tone(ctx, out, { type: 'triangle', frequency, gain: 0.04 })),
    detail(ctx, out) {
      if (Math.random() < 0.5) return;
      const at = ctx.currentTime;
      const base = 2000 + Math.random() * 1500;
      const pitch = chirp(ctx, out, at, 0.18, 0.06);
      pitch.setValueAtTime(base, at);
      pitch.exponentialRampToValueAtTime(base * 1.5, at + 0.08);
      pitch.exponentialRampToValueAtTime(base * 0.9, at + 0.16);
    },
  },
} satisfies Record<string, Scene>;

export function stopAmbience(): void {
  playing = null;
  stopCurrent?.();
  stopCurrent = null;
}

export function playAmbience(name: keyof typeof SCENES): void {
  const ctx = audioContext();
  if (!ctx) return;
  if (playing === name) return;
  stopAmbience();
  playing = name;
  const scene: Scene = SCENES[name];
  const out = ctx.createGain();
  out.gain.setValueAtTime(0, ctx.currentTime);
  out.gain.linearRampToValueAtTime(scene.volume, ctx.currentTime + scene.fadeIn);
  out.connect(master);
  const sources = scene.sources(ctx, out);
  const details = setInterval(() => scene.detail(ctx, out), scene.every);
  stopCurrent = () => {
    clearInterval(details);
    out.gain.cancelScheduledValues(ctx.currentTime);
    out.gain.setValueAtTime(out.gain.value, ctx.currentTime);
    out.gain.linearRampToValueAtTime(0, ctx.currentTime + 1.5);
    setTimeout(() => { for (const source of sources) source.stop(); out.disconnect(); }, 1700);
  };
}

/** Un coup de cloche, aux partiels inharmoniques, confirme que le son est rétabli. */
export function bell(): void {
  const ctx = audioContext();
  if (!ctx) return;
  const at = ctx.currentTime;
  for (const [ratio, level] of [[1, 0.3], [2, 0.15], [2.4, 0.12], [3, 0.08], [4.2, 0.05], [0.5, 0.2]] as const) {
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.frequency.value = 220 * ratio;
    gain.gain.setValueAtTime(level * 0.6, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 2.5 / Math.sqrt(ratio));
    oscillator.connect(gain).connect(master);
    oscillator.start(at);
    oscillator.stop(at + 3);
  }
}
